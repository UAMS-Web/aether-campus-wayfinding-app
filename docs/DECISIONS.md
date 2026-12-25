# Decisions

## Framework spike (issue #4)

**Status on 2026-12-25: not finished. No framework is named yet.** Capacitor is the candidate under test. Its Android build works; nothing has run on a phone, no beacon has been ranged and there is no iOS build.

Issue #2 chose a cross-platform shell that uses web technology, bundled into the app.

### Candidates

| Candidate | State |
| --- | --- |
| Capacitor | Under test. Runs the web app in the system web view and reaches native features through plugins. |
| React Native, Flutter | Not tried. Neither renders web pages as its user interface, so a web map and web engine code would not carry over unchanged. Try one only if Capacitor fails on beacons. |

### What was built

The code is in [spike/capacitor](../spike/capacitor/README.md), with web assets bundled in the app and no remote address.

| Need | Package | Version |
| --- | --- | --- |
| Shell | `@capacitor/core`, `android`, `ios`, `cli` | 8.7.2 |
| QR scan | `@capacitor/barcode-scanner` | 3.2.0 |
| Location | `@capacitor/geolocation` | 8.2.7 |
| Beacon ranging | `@capgo/capacitor-ibeacon` (MPL-2.0; AltBeacon 2.21.2 on Android) | 8.1.53 |

- **Capacitor 8, not 9.** Capacitor 9 is the current major. It requires Node 24 and Xcode 27, and the machine used had Node 22. Decide on 8 or 9 before the engine is built on it.
- **QR plugin.** `@capacitor-mlkit/barcode-scanning` 8.2.2 was tried first and rejected: it has no Swift Package manifest, so a default iOS project leaves it out.
- **Beacon plugin.** It ranges through Core Location on iOS. A general Bluetooth LE plugin would not do, because iOS does not show iBeacon advertisements to Core Bluetooth. Only the iBeacon format is configured, not Eddystone.
- The Android minimum is API 26, which the QR plugin requires. Capacitor 8 defaults to 24.
- The beacon plugin adds background location, foreground service, notification and boot permissions. The app removes them, because ranging happens only while the app is open.

### Measured

Android debug build on Windows, with JDK 21, Gradle 8.14.3, Android Gradle plugin 8.13.0 and build tools 36.0.0. No release build was made.

- The build succeeds. The APK is 39 MB and holds four processor architectures.
- `aapt2 dump badging` reports `targetSdkVersion` 36.
- `zipalign -c -P 16 -v 4` reports `Verification successful`.
- Every native library for `arm64-v8a` and `x86_64` has `LOAD` segments aligned to 16 KB. `libbarhopper_v3.so`, from the barcode scanner, is aligned to 4 KB for the 32-bit `armeabi-v7a` and `x86`; the 16 KB requirement applies to 64-bit devices.

### Store requirements

| Requirement | Result |
| --- | --- |
| Android target API 36 | Met by the Android build. |
| 16 KB memory pages | Met by the Android build for 64-bit, by static check. Not run on a 16 KB device or emulator. |
| Android permissions | Camera, location and Bluetooth are declared. No background location. Runtime prompts not yet seen on a phone. |
| iOS 26 SDK (Xcode 26 or later) | **Not met.** No iOS build: it needs a Mac or a macOS runner. |
| iOS usage descriptions | Camera, location and Bluetooth texts are in `Info.plist`. Not checked in a build. |
| Apple guideline 4.2, minimum functionality | Not reviewed. The text asks for features "that elevate it beyond a repackaged website". Camera, location and beacon features are the kind of thing that does, but this test screen is not a product to judge. |

Sources, read on 2026-12-25: [Capacitor 9 upgrade guide](https://capacitorjs.com/docs/updating/9-0), [Google Play target API level](https://developer.android.com/google/play/requirements/target-sdk), [16 KB page sizes](https://developer.android.com/guide/practices/page-sizes), [Apple upcoming requirements](https://developer.apple.com/news/upcoming-requirements/), [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/).

### Still open

- Run both shells on a real iPhone and a real Android phone: QR scan, location and one ranged beacon, with device models and operating system versions.
- Build the iOS shell with Xcode 26 or later on a Mac.
- Name the framework from those results, then file the ticket for the first engine package slice.
