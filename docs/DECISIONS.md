# Decisions

## Framework decision (issue #8)

**Accepted 2026-12-25. Use Capacitor for the bundled iOS and Android apps.** Under [#2](https://github.com/UAMS-Web/aether-campus-wayfinding-app/issues/2), Aether provides one reusable web package. The UAMS app supplies configuration and branding. The server plans routes from place IDs. Positioning stays on the phone.

### What decided it

The main uncertainty was whether the bundled web interface could receive real iBeacon readings on both platforms. Capacitor 8.7.2 did so with the app open. Both phones also read `TEST-6`, returned a location and stopped ranging on request. See the [device evidence](#real-phones-7-functional-tests-complete) for failures and retries.

| Receiver | Matching readings | At about 16 ft (4.88 m) |
| --- | --- | --- |
| iPhone 16 Pro Max, iOS 27.4 | Seven consecutive matches at first detection | Last estimate 53.7 ft, classified far |
| Moto G Power (2026), Android 16 | Nine consecutive matches at short range | Fourteen matches, 4.6 to 5.0 ft, all classified near |

The phones exchanged roles as transmitters. This establishes foreground detection on these devices. The same separation produced conflicting proximity labels. Do not advance a route, declare arrival or locate a user from a single beacon estimate. Keep manual place selection available. Recheck plugin compatibility, including the older iOS ranging calls, before choosing a release version. Only Capacitor 8.7.2 was tested here.

### Options considered

| Option | Decision and reason |
| --- | --- |
| Capacitor | Selected. It ran the bundled web interface and reached all three device features on both phones. |
| React Native | Declined. Reusing browser-based map views would require an embedded web view or rebuilding those views with native components. |
| Flutter | Declined. A Dart widget interface would add a second UI stack or require a web view to reuse the web interface. |
| Separate Swift and Kotlin apps | Declined. Two app implementations would duplicate integration and maintenance work without a demonstrated need for separate shells. |

Only Capacitor was evaluated on devices. The other decisions reflect fit with #2, without comparative benchmarks.

### Apple minimum functionality

**Current spike: does not meet our release bar under [App Review Guideline 4.2](https://developer.apple.com/app-store/review/guidelines/#minimum-functionality), checked 2026-12-25.** Apple looks for lasting usefulness and an experience beyond a website wrapper. This is an internal assessment. Apple has not reviewed the build.

The installed screen runs local files, scans codes, reads location and reports beacon signals. A visitor still has to interpret a diagnostic log. They cannot choose a destination or follow directions. Native access alone does not establish a useful wayfinding experience.

Before submission, demonstrate a complete trip in the bundled app. Let a visitor scan a known checkpoint or select a start manually, choose a destination, review access warnings, follow steps and recognize arrival. Verify that denying sensor access leaves a usable manual path. Check that the app works without installing a companion app (§4.2.3) and offers useful interaction beyond links (§4.2.2). Reassess the actual consumer build with realistic content. A sample route alone cannot establish App Store acceptance.

## Framework spike evidence (issues #4, #6 and #7)

### What was built

The code is in [spike/capacitor](../spike/capacitor/README.md), with web assets bundled in the app and no remote address.

| Need | Package | Version |
| --- | --- | --- |
| Shell | `@capacitor/core`, `android`, `ios`, `cli` | 8.7.2 |
| QR scan | `@capacitor/barcode-scanner` | 3.2.0 |
| Location | `@capacitor/geolocation` | 8.2.7 |
| Beacon ranging | `@capgo/capacitor-ibeacon` (MPL-2.0; AltBeacon 2.21.2 on Android) | 8.1.53 |

- **Version scope.** The spike used 8.7.2. A major version upgrade requires another device check.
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

### Android store requirements

The APK is `android/app/build/outputs/apk/debug/app-debug.apk`, from `./gradlew assembleDebug`.

| Requirement | Result | Shown by |
| --- | --- | --- |
| Target API 36 | Met. | `aapt2 dump badging <apk>` reports `targetSdkVersion:'36'`; set in `android/variables.gradle`. |
| 16 KB memory pages | Met for 64-bit, by static check. Not run on a 16 KB device or emulator. | `zipalign -c -P 16 -v 4 <apk>` reports `Verification successful`; the ELF program headers of each `.so` in the APK give the `LOAD` alignment. |
| Camera permission | Met: declared. | `aapt2 dump badging <apk>` lists `android.permission.CAMERA`. |
| Location permission | Met: declared. No background location. | The same command lists `ACCESS_FINE_LOCATION` and `ACCESS_COARSE_LOCATION`; `android/app/src/main/AndroidManifest.xml` removes `ACCESS_BACKGROUND_LOCATION`. |
| Bluetooth permissions | Met: declared. | The same command lists `BLUETOOTH_SCAN`, `BLUETOOTH_CONNECT`, and `BLUETOOTH` and `BLUETOOTH_ADMIN` up to API 30. |

Android has no permission description text in the manifest; the system writes the runtime prompt. The build check covers declarations. Device results follow below.

### iOS simulator and Apple requirements (issue #6)

2026-12-25 · macOS 27.4 (26D5036l), Xcode 27.2 (27B52), Node 26.15.1, npm 11.21.3. Tested the engine at `248067403dba7b460c8e80c3cb66ea6600a9a479`. The consumer at `30a1258c3648357372ad1735b3bc3388976bf85b` contains only README and license. It was reviewed separately and left untouched.

| Check | Result | Evidence |
| --- | --- | --- |
| Debug build and launch | PASS | Xcode reported BUILD SUCCEEDED. The installed app opened on a fresh iPhone 17 simulator running iOS 27.2. The screen showed QR, location, beacon ID and start/stop controls. A timestamped device entry created by app.js confirmed JavaScript ran. |
| Local web content | PASS | Static www files need no compiler. Both installed public files matched the sources byte for byte. The installed configuration uses www with no server.url. No web server was started. This was not a network isolation test. |
| [Apple build minimum since April 28, 2026](https://developer.apple.com/support/upcoming-requirements/requirement-20260428a/) | PASS for simulator version check | Xcode 26+ and iOS 26 SDK floor. Installed Info.plist shows DTXcodeBuild 27B52 and DTSDKName iphonesimulator27.2. The executable reports IOSSIMULATOR, SDK 27.2, deployment target 15.0. The installed device SDK also reports 27.2. No device archive or upload was tested. |
| [Camera](https://developer.apple.com/documentation/bundleresources/information-property-list/nscamerausagedescription) | PASS | Installed NSCameraUsageDescription says “The camera is used to scan a QR code that marks where you are.” |
| [Location during use](https://developer.apple.com/documentation/bundleresources/information-property-list/nslocationwheninuseusagedescription) | PASS | Installed NSLocationWhenInUseUsageDescription says “Your location is used on this device to guide you to a destination.” |
| [Bluetooth](https://developer.apple.com/documentation/bundleresources/information-property-list/nsbluetoothalwaysusagedescription) | PASS | Installed NSBluetoothAlwaysUsageDescription says “Bluetooth is used to detect nearby beacons and place you on the map.” The legacy peripheral key applies to targets below iOS 13. The plugin ranges via Core Location. A Bluetooth prompt was not observed or assumed. |

The simulator build required no app, dependency or project edits. Xcode generated an untracked Package.resolved with capacitor-swift-pm 8.7.2, ion-ios-geolocation 3.0.0 and OSBarcodeLib-iOS 3.1.0. Warnings include deprecated beacon start, stop and authorization calls and a possible future barcode Decodable conflict. No #6 check failed or remains blocked.

<details>
<summary>Commands from the engine root with both fresh clones side by side in a dedicated folder</summary>

```sh
sw_vers
xcodebuild -version
xcrun --sdk iphonesimulator --show-sdk-version
xcrun --sdk iphoneos --show-sdk-version
node -v
npm -v
set -e
git checkout --detach 248067403dba7b460c8e80c3cb66ea6600a9a479
git -C ../uams-wayfinding-app checkout --detach 30a1258c3648357372ad1735b3bc3388976bf85b
git status --porcelain
cd spike/capacitor
npm ci --ignore-scripts --no-audit --no-fund
npm ls --depth=0
CAPACITOR_TELEMETRY_DISABLED=1 npx cap sync ios
set -e
sim=$(xcrun simctl create "Wayfinding 6" com.apple.CoreSimulator.SimDeviceType.iPhone-17 com.apple.CoreSimulator.SimRuntime.iOS-27-2)
echo "$sim" | tee ../../../sim.id
xcrun simctl bootstatus "$sim" -b > ../../../boot.log
sim=$(cat ../../../sim.id)
xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Debug -sdk iphonesimulator -destination "platform=iOS Simulator,id=$sim" -derivedDataPath "$PWD/../../../DerivedData" build > ../../../build.log 2>&1
result=$?
tail -12 ../../../build.log
test "$result" -eq 0
set -e
sim=$(cat ../../../sim.id)
bid=org.example.wayfindingspike
xcrun simctl install "$sim" ../../../DerivedData/Build/Products/Debug-iphonesimulator/App.app
app=$(xcrun simctl get_app_container "$sim" "$bid" app)
plutil -p "$app/Info.plist" | grep -E 'UsageDescription|DTSDKName|DTXcode|MinimumOSVersion'
xcrun vtool -show-build "$app/App"
cat "$app/capacitor.config.json"
cmp www/index.html "$app/public/index.html"
cmp www/app.js "$app/public/app.js"
node -e 'const c=require(process.argv[1]); if (c.server?.url || c.webDir!=="www") process.exit(1)' "$app/capacitor.config.json"
xcrun simctl launch --stdout="$PWD/../../../stdout.log" --stderr="$PWD/../../../stderr.log" "$sim" "$bid"
sleep 8
xcrun simctl io "$sim" screenshot ../../../launch.png
sips -Z 780 ../../../launch.png --out ../../../preview.png
head -20 ../../../stdout.log ../../../stderr.log
xcrun simctl shutdown "$sim"
```

Inspect launch.png for the controls and a new timestamp beside device. Use the simulator runtime and Xcode output for the OS version. The web user agent displayed 18_7.

</details>

### Real phones (#7, functional tests complete)

Both phones ran Wayfinding Spike 1.0 (1) from engine commit `2480674` on 2026-12-25. Each phone received an iBeacon signal from the other with the app open. The test used UUID `77777777-7777-4777-8777-777777777777`, major 7 and minor 1. The phones served as test transmitters. No dedicated beacon was tested.

| Check | iPhone 16 Pro Max, iOS 27.4 | Moto G Power (2026), Android 16 |
| --- | --- | --- |
| QR scan | PASS, `TEST-6` twice | PASS, `TEST-6` |
| Location read | PASS, reported accuracy 9.23 m | PASS, reported accuracy 13.24 m then 9.57 m |
| Foreground ranging | PASS, seven consecutive matches after retry | PASS, nine consecutive matches after retry |
| Stop ranging | PASS, tester confirmed readings ceased | PASS, tester confirmed readings ceased |

Location accuracy came from the phones. Actual position error was not measured. The iPhone screenshots and Android app logs showed matching beacon identifiers, signal strength and distance estimates. The tester confirmed both stop results and stopped the iPhone broadcast.

#### Distance observations

| Receiver | Approximate separation | Signal (dBm) | Estimated distance | Classification |
| --- | --- | --- | --- | --- |
| iPhone | 3 ft (0.91 m) | -67 to -60 | 2.78 down to 1.26 m | 3 far, then 5 near |
| iPhone | 16 ft (4.88 m) | -85 to -80 | 11.71 up to 16.36 m | 8 far |
| Moto G | Short range, spacing unconfirmed | -62 to -53 | 0.57 to 0.81 m | 9 near |
| Moto G | 16 ft (4.88 m) | -94 to -72 | 1.40 to 1.52 m | 14 near |

The signal weakened at the greater separation on both devices. The distance estimates varied widely. The transmitter and receiver both changed between runs, so this test cannot isolate a platform effect.

#### Setup and retries

- **iPhone.** The first device install failed because a global bundle ID override also renamed the barcode framework. Scoping the ID and signing team to the app target in a local project copy fixed installation. The tester resolved a developer trust prompt. The Moto G used Beacon Broadcaster Pro. Two scans yielded empty lists. After checking the UUID and restarting, the app detected the beacon. The cause of the initial misses was not established.
- **Android.** Used Android Studio JDK 21.0.10, `npx cap sync android` and `./gradlew --no-daemon assembleDebug` in the Android project after sync. For this direction only, the local iPhone build added manual broadcast controls using the existing plugin with measured power set to -59 dBm. The Android receiver code was unchanged. The first scan returned empty lists and logged a Bluetooth permission exception. The main Bluetooth switch was off despite granted scan, connect and location permissions. After enabling Bluetooth and starting the iPhone broadcast, matches appeared.
- **Android at 16 ft.** The Moto G went to sleep and updates slowed. Waking it and restarting the scan still yielded empty lists. After the tester restarted the iPhone broadcast, the awake Moto G logged 14 consecutive matches. Keep both apps in the foreground for reproduction.

#### Third phone: Galaxy S21

A Samsung Galaxy S21 (SM-G991U, Android 15) ran the same spike code on 2026-12-26 (UTC), installed as a debug build with `./gradlew installDebug` and Temurin JDK 21. A Windows PC stood in for the beacon, advertising the UUID, major and minor above through `BluetoothLEAdvertisementPublisher`, on the Bluetooth radio of an MSI MPG Z590 Gaming Carbon WiFi motherboard. No dedicated beacon was tested.

| Check | Result |
| --- | --- |
| QR scan | PASS, read a web address |
| Location read | PASS twice, reported accuracy 12.24 m then 10.93 m |
| Foreground ranging | PASS, matches in every run |
| Stop ranging | PASS, no readings logged after each stop |

##### First runs, with no antenna connected

The motherboard's antenna was not connected, and the PC advertised a measured power of -59 dBm that had not been measured.

| Separation | Run length | Matches | Signal (dBm) | Estimated distance, median and range | Classification |
| --- | --- | --- | --- | --- | --- |
| 3 ft (0.91 m) | 20 s | 16 | -93 to -76, median -77.5 | 3.21 m (3.11 to 4.27) | 16 far |
| 16 ft (4.88 m) | 36 s | 12 | -95 to -89, median -92 | 9.61 m (8.46 to 12.07) | 12 far |

The estimates were about 3.5 times the true distance at 3 ft and twice at 16 ft. Two earlier runs at distances that were not measured also matched: 43 times in 72 s and once in 8 s.

##### Calibrated runs, with the antenna connected

The supplied antenna was attached and stood on a desk. The phone was held upright at the antenna's height, with its back to the antenna. Two runs at 1 m (18 s and 38 s) gave 45 readings with a median of -41 dBm, and the PC then advertised -41 dBm as its measured power. Earlier 1 m runs with the phone resting on the desk had medians from -37 to -51 dBm and were not used.

| Separation | Run length | Matches | Signal (dBm) | Estimated distance, median and range | Classification |
| --- | --- | --- | --- | --- | --- |
| 3 ft (0.91 m) | 36 s | 30 | -47 to -39, median -45 | 1.20 m (1.09 to 1.51) | 30 near |
| 16 ft (4.88 m) | 33 s | 29 | -63 to -55, median -59 | 5.27 m (4.95 to 6.18) | 29 far |

The median estimate was about 32% above the true distance at 3 ft and 8% above it at 16 ft. These are single runs at each distance, with one phone, position and room, and they do not establish how accurate ranging is elsewhere. Neither set of figures compares with the phone transmitters above. Unlike the Moto G, which labeled 16 ft as near, the S21 labeled it far. The spread within each run, and between positions at 1 m, supports the decision not to act on a single estimate.

### Campus map drawing

Aether Walk draws its campus map as inline SVG from data bundled in the app ([#17](https://github.com/UAMS-Web/aether-campus-wayfinding-app/issues/17)). The drawing code is in the shared engine and has no dependencies. A tiled or hosted mapping library was not used: the issue asks for bundled assets and no paid service, the fictional campus is a few shapes, and the app's content security policy allows no map or tile server. Roads, aerial imagery or a real campus of many buildings would call for this choice to be revisited. A step's part of the route comes from the server's `coordinate` index, not from distances.

### Follow-up

[Issue #10](https://github.com/UAMS-Web/aether-campus-wayfinding-app/issues/10) covers the first shared engine package and a sample trip from Garden Gate to Library. Use fictional places and the [route contract](CONTRACT.md). Keep manual directions usable without sensor permissions.

Sources, read on 2026-12-25: [Capacitor 9 upgrade guide](https://capacitorjs.com/docs/updating/9-0), [Google Play target API level](https://developer.android.com/google/play/requirements/target-sdk), [16 KB page sizes](https://developer.android.com/guide/practices/page-sizes), [Apple upcoming requirements](https://developer.apple.com/news/upcoming-requirements/), [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/).

## Closed paths on the campus map (issue #22)

**Accepted 2026-12-26.** The route response carries the name and geometry of each closure the route detours around, a note in `notes` names it, and the app marks it with a pattern, an icon, a label and words for a screen reader ([#22](https://github.com/UAMS-Web/aether-campus-wayfinding-app/issues/22)).

Before this decision the add-on left a feature flagged `closed` out of the graph it plans over, so no response named a closure and a detour read like any other route.

| Question | Decision | Rejected |
| --- | --- | --- |
| Where the app learns of a closure | A field on the route response, which stays current with the path data | A separate closures endpoint (another request and rate limit). Closures bundled in the app (stale until the next build). |
| What a detour says | A plain note naming the closed walkway, carried in `notes`, which the app already shows | A note listing every closure whatever the route (noisy). Saying nothing (the detour stays unexplained). |
| How a closed path is marked | Stripes or X marks on the path, a closed icon, a "Closed" label, a key entry and the closure named in the map's screen-reader description | An icon and label with no pattern. Text with no drawn mark. |

Naming a closure needs a second search over a graph that keeps closed features; its cost is to be measured when built. A closure has no reason or end date to show, because the add-on reads no such field. Whether to show a closure the current route does not avoid is not decided.

The work is tracked in [aether-campus-wayfinding#121](https://github.com/UAMS-Web/aether-campus-wayfinding/issues/121) (the note), [aether-campus-wayfinding#122](https://github.com/UAMS-Web/aether-campus-wayfinding/issues/122) (the response field) and [#23](https://github.com/UAMS-Web/aether-campus-wayfinding-app/issues/23) (the app and the route contract). None needs a wiki change.

## Installing the shared engine (issue #28)

**Accepted 2026-12-26.** Apps in other repositories install a released `@aether/wayfinding` from a file attached to a GitHub release of this repository ([#28](https://github.com/UAMS-Web/aether-campus-wayfinding-app/issues/28)).

One app outside this repository is known to need the engine. Changing the file's address by hand at each update costs it little, and there is no account, login or public name to manage.

| Rejected | Why |
| --- | --- |
| Public npm registry | It needs an account and a public name that lasts. |
| GitHub Packages | Every install needs a login, even though the package is public. |

With a file address, npm offers no version ranges and no update pull requests, so each app moves to a new version on purpose. npm 12 also refuses to install from an address unless the project's `.npmrc` allows it (`allow-remote=root`), so each app needs that one line. Look at the npm registry again if another organization starts using the engine; the move changes one line in each app.

The first release is tracked in [#29](https://github.com/UAMS-Web/aether-campus-wayfinding-app/issues/29). It needs no wiki change.

## Checks on the engine's code and on merges (issues #41 and #42)

**Accepted 2026-12-26.** The engine is type checked with TypeScript in strict mode, the repository's own JavaScript is linted with ESLint's recommended rules ([#42](https://github.com/UAMS-Web/aether-campus-wayfinding-app/issues/42)), and `main` takes only pull requests whose required checks pass ([#41](https://github.com/UAMS-Web/aether-campus-wayfinding-app/issues/41)).

Other apps rely on what the engine's functions take and return, which only the tests held before. The four packages (`typescript`, `eslint`, `@eslint/js`, `globals`) are development dependencies of `examples/walk`, so no app that installs the engine receives them.

| Rejected | Why |
| --- | --- |
| The full shared JavaScript standard | Its other tools mostly guard formatting, size and licenses, which matter little for two files with no dependencies, and its formatter would rewrite nearly every file. |
| Requiring pull requests but not passing checks | It leaves out what the checks were added for. |

The merge rules are the organization's shared ones, turned on by two properties of this repository (`ruleset_family` and `required_checks`). It needs no wiki change.
