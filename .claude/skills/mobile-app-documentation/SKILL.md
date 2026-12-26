---
name: mobile-app-documentation
description: >-
  What a UAMS-Web mobile app repository writes down beyond its code, and how: the README build
  section (the toolchain versions a build was run with, and commands shown to run as printed), the
  decision record (the choice, the measurement behind it, each rejected option with its reason,
  and the scope of what was tested), the permission usage strings (where each is set, the exact
  wording shipped, and wording that says what the permission is used for), and evidence rows (what
  was shown, by which command or device, and what was not run). Code documentation stays with the
  `javascript-documentation` skill. Activate when writing or reviewing a mobile app's README build
  section, its `docs/DECISIONS.md`, a device or store-requirement test, or an `Info.plist` usage
  description or Android permission change.
---
<!--
  Synced from UAMS-Web/uams-claude-skills: shared/.claude/skills/mobile-app-documentation/SKILL.md
  Edit it there, not here; the next sync overwrites this copy.
  Delivered to this repository through the profile(s): mobile-app.
-->
<!-- cspell:ignore aapt gradlew Moto plutil wayfindingspike zipalign -->

# Mobile app documentation

A mobile app is built on toolchains that move every year and tested on devices the next builder does not have. What decided a build, and what it was tested on, is lost unless it is written down. This skill says what a mobile app repository records and in what shape. The JSDoc and comments in the code belong to the [`javascript-documentation`](../javascript-documentation/SKILL.md) skill.

The worked example throughout is the framework spike in `UAMS-Web/aether-campus-wayfinding-app`: its `docs/DECISIONS.md` and `spike/capacitor/README.md`, read at commit `cd8e421` on 2026-12-25. The figures below are quoted from those files, not measured again here.

## The README build section

The build section lets someone who has never built the app build it. It holds two things.

**The toolchain the build was run with, as versions, and where each came from.** Name every tool the build depends on, with the version a build actually used:

| Tool | Version in the spike | Where the version is read |
| --- | --- | --- |
| Xcode | 27.2 (27B52) | `xcodebuild -version` |
| macOS | 27.4 (26D5036l) | `sw_vers` |
| Node and npm | 26.15.1 and 11.21.3 | `node -v`, `npm -v` |
| JDK | 21 (Android Studio JDK 21.0.10 for the device build) | the JDK on `JAVA_HOME` |
| Gradle | 8.14.3 | `distributionUrl` in `android/gradle/wrapper/gradle-wrapper.properties` |
| Android Gradle plugin | 8.13.0 | the `com.android.tools.build:gradle` classpath in `android/build.gradle` |
| Android build tools | 36.0.0 | the Android SDK |
| Android SDK levels | min 26, compile 36, target 36 | `android/variables.gradle` |

State a minimum separately from the version tested. The spike README asks for "Node 22 or later" and "Xcode 26 or later" as minimums, while `docs/DECISIONS.md` records the versions that were run. A reader needs both: the minimum to know whether a machine can build at all, and the tested version to know what is known to work.

**The commands, each shown to run as printed.** Give the commands in the order they run, from the directory they run in, and run the block as written before it is committed. A command copied from memory, or edited after it was run, is not evidence that the build works. The spike's Android build is:

```sh
npm ci
npx cap sync
cd android
./gradlew installDebug
```

Name what a command needs that the block cannot set: the spike says to set `JAVA_HOME` and `ANDROID_HOME`, turn on USB debugging and connect the phone. Name the manual steps too, such as choosing a signing team in Xcode. Where a build needs a placeholder value to be changed (the spike's app ID `org.example.wayfindingspike`), say so beside it.

## The decision record

A decision goes in `docs/DECISIONS.md`, in the shape the [`decision-log`](../decision-log/SKILL.md) skill sets out. A mobile decision adds four things to it, because a framework, a plugin or a platform version is chosen on device behavior that a later reader cannot rerun.

1. **The choice**, in one sentence, with its date. The spike's reads: "Accepted 2026-12-25. Use Capacitor for the bundled iOS and Android apps."
2. **The measurement behind it**: what was run, on which devices and versions, and the numbers it produced. The spike's framework decision rests on a table of beacon readings from two named phones (an iPhone 16 Pro Max on iOS 27.4 and a Moto G Power (2026) on Android 16), not on the framework's documentation.
3. **Each rejected option, with its reason.** The spike lists React Native, Flutter, and separate Swift and Kotlin apps, each declined with the reason it did not fit. Without the reason, the next reader proposes the same option again.
4. **The scope of what was tested.** Say what the evidence does not cover. The spike states that only Capacitor was evaluated on devices, that the other options were judged on fit rather than benchmarked, and that only Capacitor 8.7.2 was tested, so a major upgrade needs another device check.

Record a limit the evidence shows as a rule for the builders who come next. The spike found that the same separation produced conflicting proximity labels, and wrote the consequence down: do not advance a route, declare arrival or locate a user from a single beacon estimate.

## Permission usage strings

Every permission the app asks for is documented in three parts.

**Where it is set.** On iOS the user-facing text is an `Info.plist` usage description key; on Android the permission is a `<uses-permission>` line in `AndroidManifest.xml`, and Android has no description text in the manifest (the system writes the runtime prompt). Name the file and the key:

| Permission | Set in | Key |
| --- | --- | --- |
| Camera | `ios/App/App/Info.plist` | `NSCameraUsageDescription` |
| Location while in use | `ios/App/App/Info.plist` | `NSLocationWhenInUseUsageDescription` |
| Bluetooth | `ios/App/App/Info.plist` | `NSBluetoothAlwaysUsageDescription` |
| Camera, location, Bluetooth | `android/app/src/main/AndroidManifest.xml` and the plugins' merged manifests | `android.permission.*` |

**The exact wording shipped.** Quote the string the installed app carries, read from the built app rather than from the source file. The spike read each one from the installed `Info.plist` with `plutil -p "$app/Info.plist"` and recorded it verbatim:

- Camera: "The camera is used to scan a QR code that marks where you are."
- Location: "Your location is used on this device to guide you to a destination."
- Bluetooth: "Bluetooth is used to detect nearby beacons and place you on the map."

**Wording that says what the permission is used for.** Each string names the feature the person gets in return, in plain words, not the API or the plugin. "Used to scan a QR code that marks where you are" passes; a string that only says the app needs the camera does not tell the person why to allow it.

**A permission removed is documented too.** A plugin can add permissions the app does not use. The spike's beacon plugin adds background location, foreground service, notification and boot permissions; the app removes each with `tools:node="remove"` in `AndroidManifest.xml`, and the decision record says why (ranging happens only while the app is open). Record the removal and its reason, so the next plugin upgrade is checked against it.

## Evidence rows

A device or store-requirement result is a row with three parts: what was shown, how it was shown, and what was not run. The spike's Android store requirements are written this way:

| Requirement | Result | Shown by |
| --- | --- | --- |
| Target API 36 | Met. | `aapt2 dump badging <apk>` reports `targetSdkVersion:'36'`; set in `android/variables.gradle`. |
| 16 KB memory pages | Met for 64-bit, by static check. Not run on a 16 KB device or emulator. | `zipalign -c -P 16 -v 4 <apk>` reports `Verification successful`. |

- **What was shown** is the result in words, scoped to what the check covers: "Met for 64-bit, by static check", not "Met".
- **How it was shown** is the command and the output it printed, or the device, its operating system version and the build tested. A device row names the phone model and version, as the spike's real-phone table does for every check.
- **What was not run** is stated in the row, not left out. The spike's rows say "Not run on a 16 KB device or emulator", "No release build was made", "No device archive or upload was tested", and "A Bluetooth prompt was not observed or assumed."

Record a failure and its retry with the row, not only the passing result. The spike lists each first attempt that returned nothing and what was changed before the match appeared, and says where the cause was not established. A run that passed only after a retry is a different result from one that passed first time.

Put the date, the commit tested and the toolchain versions above the rows they apply to, and keep the commands that produced them beside the table, as the spike does in a collapsed block under its iOS results.

## The DRY line

This skill owns what a mobile app repository documents outside its code. Code comments and JSDoc are [`javascript-documentation`](../javascript-documentation/SKILL.md)'s; the decision log's file format and order check are [`decision-log`](../decision-log/SKILL.md)'s; the Capacitor shell itself (plugins, `cap sync`, the generated native projects) is the `capacitor-app-conventions` skill's.
