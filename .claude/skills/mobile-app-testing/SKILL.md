---
name: mobile-app-testing
description: >-
  How to test a UAMS-Web mobile app built as web code in a Capacitor shell: which behavior the JavaScript
  suite proves and which only a phone can, the device check record (device and OS, plugin and Capacitor
  versions, result, failures and retries), a control for every device check, and what the iOS simulator and
  the Android emulator do not show. Complements the `javascript-tests` skill, which covers unit and DOM
  tests. Activate when planning or writing tests for the QR scan, location or iBeacon features, when
  recording a device run in a decision record or pull request, when a simulator or emulator result is
  offered as evidence of a device feature, or when upgrading Capacitor or a plugin.
---
<!--
  Synced from UAMS-Web/uams-claude-skills: shared/.claude/skills/mobile-app-testing/SKILL.md
  Edit it there, not here; the next sync overwrites this copy.
  Delivered to this repository through the profile(s): mobile-app.
-->
# Mobile app testing

The `javascript-tests` skill covers unit and DOM tests. The device features these apps depend on (QR scan, location, iBeacon ranging) run only on a phone, so a green JavaScript suite says nothing about them. The evidence below comes from the framework spike recorded in `docs/DECISIONS.md` of `UAMS-Web/aether-campus-wayfinding-app`, where two phones read the same separation and produced conflicting proximity labels.

## What each layer can show

| Behavior | Where it is tested |
| --- | --- |
| Route planning, place selection, step lists, arrival wording | The JavaScript suite |
| The manual path when sensor access is denied (a visitor can still choose a start and a destination) | The JavaScript suite, with the sensor modules replaced by a denied result; then once on a device with the permission refused |
| That the bundled files are the ones installed, with no `server.url` | The simulator or a device, by comparing the installed files with the sources |
| The usage description text in `Info.plist`, the declared Android permissions | The built app: read the installed `Info.plist`, and dump the APK badging with the Android build tools |
| QR scan, location read, foreground beacon ranging, stop ranging | A real phone |
| Whether a beacon estimate is good enough to act on | A real phone, at more than one separation, in both directions |

A device result is never inferred from a suite run, and a suite result is never replaced by a device run. Keep the sensor modules behind a small interface so the suite can feed them a match, a miss and a denial.

## The device check record

Every device run is written down in the shape the spike used, in the decision record or the pull request, so a later reader can repeat it or tell what changed:

- **Device and OS**: the model and the operating system version (for example, a phone and Android 16).
- **Build**: the app commit, the Capacitor version, and each plugin with its version.
- **Setup**: what transmitted or what was scanned (the beacon UUID, major and minor; the QR text), and the separation when distance matters.
- **Result per check**: PASS or FAIL for QR scan, location read, foreground ranging and stop ranging, with the evidence for each (a screenshot, an app log line, a reported accuracy).
- **Failures and retries**: each failed attempt and what changed before the next one, including a cause that was not established. The spike recorded two empty scans on one phone, then matches after a restart, and said the cause of the first misses was not established. That sentence is the right one when the cause is unknown.

A check that passed only after a retry is recorded as passed after a retry, not as passed.

## A control for every device check

A result that can only come out one way has been used, not tested. Pair each check with one that can differ:

- **Ranging:** a beacon with the right UUID that must match, and one with another UUID, major or minor that must not.
- **Stop:** readings must cease after stop. Confirm they ceased, not only that stop returned.
- **Permission:** a run with the permission denied, which must leave the manual path usable.
- **QR scan:** a code that must be read and an unknown one that must be refused or reported.
- **Distance:** at least two separations. The spike saw an estimate of 11.71 to 16.36 m classified far at about 16 ft on one phone, and 1.40 to 1.52 m classified near at the same separation on the other. The separation, the transmitter and the receiver all changed between runs, so the test could not isolate a platform effect. Do not advance a route, declare arrival or locate a person from a single beacon estimate.

Keep both apps in the foreground when reproducing a ranging result. A phone that went to sleep slowed its updates, and a restart of the transmitter was needed before matches resumed.

## What the simulator and the emulator do not show

State the limit beside any simulator or emulator result:

- **iOS simulator:** no Bluetooth and no camera, so no beacon ranging and no QR scan. It does show a build, an install, a launch, the bundled files, and the installed `Info.plist` strings. The spike's simulator run was labeled "not a network isolation test" and "PASS for simulator version check", and did not count as a device result.
- **Android emulator:** it is not evidence for Bluetooth beacon ranging or the camera on a phone. A static alignment check for 16 KB pages is not a run on a 16 KB device or emulator, and the record says so.
- **Both:** a debug build that launches is not a release build, and neither is a store submission.

## Upgrades

The record names the version tested ("Only Capacitor 8.7.2 was tested here"). A major Capacitor upgrade, or a plugin change that touches ranging, scanning or location, repeats the device checks and adds a new record. Check the plugin's older iOS ranging calls before choosing a release version.

## What this skill does not cover

- **The JavaScript tests themselves:** the `javascript-tests` skill.
- **The shell, plugins and generated native projects:** the `capacitor-app-conventions` skill.
- **A CI job for the suite and any device farm:** neither exists yet in these repositories.
