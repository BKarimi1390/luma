# Luma platform builds

Build the player from the repository root with Node 22.12 or later using `npm ci && npm run build`. Asset paths are root-relative. Serve the web app from the origin root. No web server is required on a separate machine for the desktop or mobile bundles.

## Desktop x64

Install the Windows resource compiler with `go install github.com/akavel/rsrc@v0.10.2` and add the Go bin directory to PATH. The prepared ICO, PNG and Android adaptive resources are included. To regenerate platform sizes after changing public/icons/app.png, run `bash tools/platform-icons.sh` with ImageMagick installed. Run `bash tools/desktop.sh` on Linux with Go 1.24+, sed, zip and dpkg-deb. The Go launcher embeds dist and starts an HTTP server bound only to 127.0.0.1:48937. It prefers Chromium app mode with a default-browser fallback. The desktop builds include Luma.exe, a Debian amd64 package and portable ZIPs. Windows publisher signing requires a separate certificate. Set LUMA_HEADLESS=1 for automated testing without opening a browser.

## Android

Run `bash tools/android.sh` with JDK 21, Android SDK platform 35, build-tools 35.0.0, zip and openssl. Point ANDROID_HOME at the SDK, or set both BUILD_TOOLS and ANDROID_JAR to absolute paths. An optional ECJ environment variable can point at Eclipse Compiler 3.39.0. Preview 2.3.0 uses ir.metora.luma.preview230 so the previous preview can remain installed with its data. A new preview key is generated for each build unless LUMA_KEYSTORE and LUMA_KEY_PASS identify your own single-key signing store and password. Use a permanent signing key for production upgrades. The manifest requests no Internet or broad storage permissions. ACTION_OPEN_DOCUMENT grants access to chosen files. There is no native background playback service. OS power policies may suspend playback.

## iOS

The Xcode project uses Capacitor 7 with Swift Package Manager and the local web bundle. On macOS with Xcode 16+ and Node installed, run the web build above, then run the following from the root.

```sh
cd native/capacitor
npm ci
npm run sync
npm run open
```

Select your development team, register the bundle identifier or change it in the Xcode target and Capacitor config, and run on a device before distribution. Archive and sign with Apple credentials. The included GitHub workflow builds an unsigned archive for verification. A separate signed export is required for distribution. No signing material is bundled.

## Verification scope

The web app and Linux embedded server were exercised using headless Chromium with local MP3 and LRC import, playback, persistence, playlists, touch gestures and locale changes. The web app was reloaded offline. Windows PE format and Android packaging and signatures were checked. Real Windows, Android, iOS and background playback remain device tests. An Xcode project was generated and synchronized on Linux. No IPA was built.
