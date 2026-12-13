# Hayate Mobile

Remote-only React Native app for iOS and Android. Use Node 22.19+ and `npm ci --allow-remote=root` (the SDK tarball is pinned by commit and lockfile integrity). Run `npm start` for development or `npm run bundle` for JS exports. For native development use `npx expo run:android` or `npx expo run:ios` with the respective platform toolchains. Generated native projects are not checked in.

Use a trusted HTTPS Hayate server. In the authenticated WebUI choose Account → Connected devices → Pair phone. Check the displayed origin before confirming. The QR grants operator access; scan privately. You can also use server address and password. Refresh the browser's device list to revoke a phone. Local desktop loopback is not a mobile endpoint.

GitHub Actions test artifacts: Android test APK (development signing, not a production update key) and iOS Simulator app (not installable on an iPhone).
