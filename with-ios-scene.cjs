const { withAppDelegate, withInfoPlist } = require('expo/config-plugins');

// Expo SDK 54 creates a UIWindow before UIKit connects a scene. iOS 27
// terminates apps built with its SDK unless they adopt the scene lifecycle.
module.exports = function withIOSScene(config) {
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
