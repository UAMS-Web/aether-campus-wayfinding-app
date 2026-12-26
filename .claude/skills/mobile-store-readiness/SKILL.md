---
name: mobile-store-readiness
description: >-
  The Apple and Google store requirements a UAMS-Web mobile app build must meet before submission, each
  with the command that shows it: the Android target API, 16 KB page alignment (`zipalign` and the `LOAD`
  segment alignment of each native library), declared permissions, the iOS Xcode and SDK minimum, each
  usage description in the installed `Info.plist`, and the App Review Guideline 4.2 minimum-functionality
  check with a complete-trip demonstration. Every figure is re-read from the store's own page at release
  time. Activate before building a release candidate of a Capacitor app, when asked whether a build meets
  store requirements, when a store announces a new requirement, or when a spike result is offered as proof
  of readiness.
---
<!--
  Synced from UAMS-Web/uams-claude-skills: shared/.claude/skills/mobile-store-readiness/SKILL.md
  Edit it there, not here; the next sync overwrites this copy.
  Delivered to this repository through the profile(s): mobile-app.
-->
<!-- cspell:ignore zipalign badging gradlew armeabi DTSDK xcrun vtool plutil -->

# Mobile store readiness

A build is ready for a store only when each requirement below is shown on the built app, by the command given. The spike for the campus wayfinding apps (`docs/DECISIONS.md` in `UAMS-Web/aether-campus-wayfinding-app`) recorded these checks, and the figures here are what it recorded on 2026-12-25.

**Re-read every figure from the store's own page at release time.** Target API levels, page-size rules and the SDK floor change on a schedule the stores set. The spike read these pages, and each is the place to read again: Google Play's target API level requirements, Android's 16 KB page size guide, Apple's upcoming requirements, and the App Review Guidelines. A figure in this skill is a starting point, never the answer.

Submitting to a store needs accounts and signing credentials that belong to a person, so it is outside this skill.

## Android

Build the debug APK with `./gradlew assembleDebug` from the Android project after `cap sync`, and run each check on the APK it produces (`android/app/build/outputs/apk/debug/app-debug.apk`). A debug build shows the checks; it is not a release build.

| Requirement | Result in the spike | Command that shows it |
| --- | --- | --- |
| Target API 36 | Met | The Android build tools' badging dump of the APK reports `targetSdkVersion:'36'`; the value is set in `android/variables.gradle` |
| 16 KB memory pages | Met for 64-bit by static check; not run on a 16 KB device or emulator | `zipalign -c -P 16 -v 4 <apk>` reports `Verification successful`, and the ELF program headers of each `.so` in the APK give the `LOAD` alignment |
| Camera permission | Declared | The badging dump lists `android.permission.CAMERA` |
| Location permission | Fine and coarse declared, no background location | The same dump lists `ACCESS_FINE_LOCATION` and `ACCESS_COARSE_LOCATION`, and the manifest removes `ACCESS_BACKGROUND_LOCATION` |
| Bluetooth permissions | Declared | The same dump lists `BLUETOOTH_SCAN`, `BLUETOOTH_CONNECT`, and `BLUETOOTH` and `BLUETOOTH_ADMIN` up to API 30 |

Notes from the spike that change how a result is read:

- **Alignment applies to 64-bit libraries.** Every native library for `arm64-v8a` and `x86_64` had `LOAD` segments aligned to 16 KB. The barcode scanner's library was aligned to 4 KB for the 32-bit `armeabi-v7a` and `x86` builds, and the 16 KB requirement applies to 64-bit devices. State which architectures were checked.
- **A static check is not a device run.** Say so in the record when no 16 KB device or emulator was used.
- **Android writes the runtime prompt text itself.** The manifest holds declarations only, so the build check covers declarations and a device run covers what a person sees.

## iOS

| Requirement | Result in the spike | Where it is read |
| --- | --- | --- |
| Xcode 26 or later with the iOS 26 SDK, the floor in force since April 28, 2026 | Met for the simulator version check; no device archive or upload was tested | The installed `Info.plist` shows `DTXcodeBuild` and `DTSDKName`, and the executable's build information (`xcrun vtool -show-build`) shows the platform, SDK and deployment target |
| Camera usage description | Present | `NSCameraUsageDescription` in the installed `Info.plist` |
| Location during use | Present | `NSLocationWhenInUseUsageDescription` |
| Bluetooth | Present | `NSBluetoothAlwaysUsageDescription` |

- **Read the installed app, not the source file.** The spike installed the build on a simulator, then read the `Info.plist` inside the installed bundle with `plutil -p`.
- **Wording rule.** Each usage description says what the permission is used for, in a sentence a visitor can follow. The spike's camera string reads "The camera is used to scan a QR code that marks where you are."
- **Do not assume a prompt.** The spike's beacon plugin ranges through Core Location, and a Bluetooth prompt was not observed or assumed.
- **A simulator is not an archive.** Archiving and uploading for distribution is a separate check that the spike did not run.

## Apple minimum functionality (App Review Guideline 4.2)

The spike's internal reading, checked 2026-12-25, was that the spike build does not meet the release bar: Apple looks for lasting usefulness and an experience beyond a website wrapper, and the spike screen ran local files, scanned codes, read location and reported beacon signals, but a visitor could not choose a destination or follow directions. Apple has not reviewed the build, so this is an internal assessment, not a store result.

Before submission:

1. Read guideline 4.2 from Apple's page on the day, not from this skill.
2. Demonstrate a complete trip in the bundled app: scan a known checkpoint or select a start manually, choose a destination, review access warnings, follow the steps and recognize arrival. Record it in the device check format of the `mobile-app-testing` skill.
3. Verify that denying sensor access leaves a usable manual path.
4. Check that the app works without installing a companion app (section 4.2.3) and offers useful interaction beyond links (section 4.2.2).
5. Reassess the consumer build with realistic content. A sample route alone cannot establish acceptance.

## Recording the result

Write the result per requirement, with the command or device that showed it and what was not run, in the decision record (see the `mobile-app-documentation` skill). A requirement with no command output beside it is not met, it is unchecked.

## What this skill does not cover

- **Submitting to a store, accounts and signing.**
- **Permission audit and plugin review:** the `mobile-app-security-audit` skill.
- **How a device check is run and recorded:** the `mobile-app-testing` skill.
