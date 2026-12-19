const { withAppDelegate, withInfoPlist, withAppBuildGradle, withMainActivity, withMainApplication } = require('expo/config-plugins');

// Keep generated Expo projects disposable. Sign the unsigned release outputs outside Gradle.
function withAndroidWorkspace(config) {
  config = withAppBuildGradle(config, mod => {
    let source = mod.modResults.contents;
    const code = process.env.ANDROID_VERSION_CODE;
    if (code) {
      if (!/^[1-9][0-9]{0,8}$/.test(code) || !/versionCode \d+/.test(source)) throw Error('Invalid Android version code');
      source = source.replace(/versionCode \d+/, 'versionCode ' + code);
    }
    if (!source.includes('androidx.window:window:')) {
      source = source.replace('dependencies {', 'dependencies {\n    implementation "androidx.window:window:1.4.0"');
    }
    source = source.replace(/(\n        release \{[^{}]*?)signingConfig signingConfigs.debug/, '$1signingConfig null');
    if (!source.includes('signingConfig null') || !source.includes('androidx.window:window:')) throw Error('Review Android build template');
    mod.modResults.contents = source;
    return mod;
  });
  config = withMainApplication(config, mod => {
    const marker = 'PackageList(this).packages.apply {';
    if (!mod.modResults.contents.includes(marker)) throw Error('Review Android package registration');
    if (!mod.modResults.contents.includes('add(HayateWindowPackage())')) {
      mod.modResults.contents = mod.modResults.contents.replace(marker, marker+'\n              add(HayateWindowPackage())');
    }
    return mod;
  });
  return withMainActivity(config, mod => {
    let source = mod.modResults.contents;
    if (source.includes('class HayateWindowPackage : ReactPackage') && source.includes('fun emitFold()')) return mod;
    if (source.includes('fun observeFolds')) {
      // Remove only the previous generated observer; retain the Expo activity body.
      const marker = 'class MainActivity : ReactActivity() {';
      const start = source.indexOf(marker+'\n  private var foldJob: Job? = null');
      const end = source.indexOf('  override fun onCreate(', start);
      if (start < 0 || end < 0) throw Error('Run expo prebuild --clean --platform android to migrate the window observer');
      source = (source.slice(0,start)+marker+'\n'+source.slice(end)).replace(/^import (androidx\.lifecycle\.lifecycleScope|kotlinx\.coroutines\.(Job|launch)|androidx\.window\.layout\.(FoldingFeature|WindowInfoTracker)|com\.facebook\.react\.bridge\.Arguments)\n/gm,'');
    }
    if (!source.includes('super.onCreate(null)') || !source.includes('class MainActivity : ReactActivity() {')) throw Error('Review Android activity template');
    mod.modResults.contents = source.replace('import android.os.Build', `import android.os.Build
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.Job
import androidx.window.layout.FoldingFeature
import androidx.window.layout.WindowInfoTracker
import com.facebook.react.bridge.*
import com.facebook.react.ReactPackage
import com.facebook.react.uimanager.ViewManager
import kotlinx.coroutines.launch`).replace('class MainActivity : ReactActivity() {', `class HayateWindowPackage : ReactPackage {
  override fun createNativeModules(context: ReactApplicationContext): List<NativeModule> = listOf(HayateWindow(context))
  override fun createViewManagers(context: ReactApplicationContext): List<ViewManager<*, *>> = emptyList()
}

class HayateWindow(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
  override fun getName() = "HayateWindow"
  @ReactMethod fun replay() {
    UiThreadUtil.runOnUiThread { (context.currentActivity as? MainActivity)?.emitFold() }
  }
}

class MainActivity : ReactActivity() {
  private var lastGeometry: WritableMap? = null
  fun emitFold() {
    val latest = lastGeometry ?: return
    reactHost?.currentReactContext?.emitDeviceEvent("HayateWindowLayout", latest.copy())
  }
  private var foldJob: Job? = null
  override fun onStart() {
    super.onStart()
    observeFolds()
  }
  override fun onStop() {
    foldJob?.cancel()
    super.onStop()
  }
  private fun observeFolds() {
    foldJob = lifecycleScope.launch {
        WindowInfoTracker.getOrCreate(this@MainActivity).windowLayoutInfo(this@MainActivity).collect { layout ->
          val feature = layout.displayFeatures.filterIsInstance<FoldingFeature>().firstOrNull { it.isSeparating || it.state == FoldingFeature.State.HALF_OPENED }
          val geometry = Arguments.createMap()
          feature?.let {
            val density = resources.displayMetrics.density.toDouble()
            geometry.putBoolean("vertical", it.orientation == FoldingFeature.Orientation.VERTICAL)
            geometry.putDouble("left", it.bounds.left / density)
            geometry.putDouble("right", it.bounds.right / density)
            geometry.putDouble("top", it.bounds.top / density)
            geometry.putDouble("bottom", it.bounds.bottom / density)
          }
          lastGeometry = geometry
          emitFold()
        }
    }
  }`);
    return mod;
  });
}

// Expo SDK 54 creates a UIWindow before UIKit connects a scene. iOS 27
// terminates apps built with its SDK unless they adopt the scene lifecycle.
module.exports = function withIOSScene(config) {
  config = withAndroidWorkspace(config);
  config = withInfoPlist(config, mod => {
    mod.modResults.UIApplicationSceneManifest = {
      UIApplicationSupportsMultipleScenes: false,
      UISceneConfigurations: { UIWindowSceneSessionRoleApplication: [{
        UISceneConfigurationName: 'Hayate',
        UISceneDelegateClassName: '$(PRODUCT_MODULE_NAME).HayateSceneDelegate',
      }] },
    };
    return mod;
  });
  return withAppDelegate(config, mod => {
    const swift = mod.modResults.contents;
    if (swift.includes('class HayateSceneDelegate:')) return mod;
    const start = swift.indexOf('    window = UIWindow(frame: UIScreen.main.bounds)');
    const end = swift.indexOf('#endif', start);
    if (start < 0 || end < 0 || !swift.slice(start,end).includes('factory.startReactNative(')) {
      throw Error('Review the Expo AppDelegate template before enabling Hayate UIScene');
    }
    mod.modResults.contents = swift.slice(0,start) + '    self.initialOptions = launchOptions\n' + swift.slice(end).replace('  // Linking API', `  var initialOptions: [UIApplication.LaunchOptionsKey: Any]?

  // Linking API`) + `

class HayateWindow: UIWindow, UIDropInteractionDelegate {
  override var keyCommands: [UIKeyCommand]? {
    return ["n", "k", "b", ","].map { key in
      UIKeyCommand(input: key, modifierFlags: .command, action: #selector(handleShortcut(_:)))
    }
  }

  @objc private func handleShortcut(_ command: UIKeyCommand) {
    if let key = command.input { notify(key) }
  }

  private func notify(_ key: String) {
    NotificationCenter.default.post(name: Notification.Name("RCTOpenURLNotification"), object: self,
      userInfo: ["url": "hayate-key://local/" + key])
  }

  func dropInteraction(_ interaction: UIDropInteraction, canHandle session: UIDropSession) -> Bool {
    session.canLoadObjects(ofClass: NSString.self) && session.localDragSession == nil
  }

  func dropInteraction(_ interaction: UIDropInteraction, sessionDidUpdate session: UIDropSession) -> UIDropProposal {
    UIDropProposal(operation: .copy)
  }

  func dropInteraction(_ interaction: UIDropInteraction, performDrop session: UIDropSession) {
    session.loadObjects(ofClass: NSString.self) { [weak self] items in
      let text = items.compactMap { $0 as? String }.joined(separator: "\\n")
      guard !text.isEmpty, text.utf8.count <= 64000,
            let encoded = text.addingPercentEncoding(withAllowedCharacters: .alphanumerics) else { return }
      self?.notify("drop/" + encoded)
      UISelectionFeedbackGenerator().selectionChanged()
    }
  }
}

class HayateSceneDelegate: UIResponder, UIWindowSceneDelegate {
  var window: UIWindow?

  func scene(_ scene: UIScene, willConnectTo session: UISceneSession,
             options connectionOptions: UIScene.ConnectionOptions) {
    guard let scene = scene as? UIWindowScene,
          let app = UIApplication.shared.delegate as? AppDelegate,
          let factory = app.reactNativeFactory else { return }
    let window = HayateWindow(windowScene: scene)
    window.addInteraction(UIDropInteraction(delegate: window))
    self.window = window
    app.window = window
    factory.startReactNative(withModuleName: "main", in: window, launchOptions: app.initialOptions)
    app.initialOptions = nil
    window.makeKeyAndVisible()
  }
}
`;
    return mod;
  });
};
