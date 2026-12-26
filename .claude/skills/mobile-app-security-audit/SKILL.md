---
name: mobile-app-security-audit
description: >-
  A security audit of a UAMS-Web mobile app built as web code in a Capacitor shell, covering what the
  `javascript-security-audit` skill does not: the permission inventory read from the built Android
  manifest and the installed iOS `Info.plist`, on-device storage and where location stays, the bundled
  web content (no `server.url`, no remote scripts, a content security policy), and the plugin supply
  chain (pinned versions, licenses, and the native permissions each plugin adds). Activate when auditing
  a Capacitor app, when adding or upgrading a plugin, when reviewing a change to `AndroidManifest.xml`,
  `Info.plist` or `capacitor.config.json`, or when asked what a built app requests from the phone.
---
<!--
  Synced from UAMS-Web/uams-claude-skills: shared/.claude/skills/mobile-app-security-audit/SKILL.md
  Edit it there, not here; the next sync overwrites this copy.
  Delivered to this repository through the profile(s): mobile-app.
-->
# Mobile app security audit

The `javascript-security-audit` skill covers the JavaScript. A mobile app adds platform permissions, on-device storage and plugins that carry native code. The framework spike for the campus wayfinding apps (`docs/DECISIONS.md` in `UAMS-Web/aether-campus-wayfinding-app`) already found plugin-added permissions that the app removes, and the examples below come from it.

Audit the built app, not the sources alone: a plugin's manifest merges into the app's, so the source manifest can be clean while the built one is not.

## 1. Permission inventory

List every permission the built app requests, the feature that needs it, and each one removed.

- **Android:** read the built manifest. Dump the badging of the built APK with the Android build tools, and read `android/app/src/main/AndroidManifest.xml` for the `tools:node="remove"` lines. The spike's built app declared the camera, fine and coarse location, and the Bluetooth permissions (`BLUETOOTH_SCAN`, `BLUETOOTH_CONNECT`, and `BLUETOOTH` and `BLUETOOTH_ADMIN` up to API 30).
- **iOS:** read the installed `Info.plist` of the built app, not the source copy. The spike's installed file carried `NSCameraUsageDescription`, `NSLocationWhenInUseUsageDescription` and `NSBluetoothAlwaysUsageDescription`.
- **Removed on purpose:** the beacon plugin adds `ACCESS_BACKGROUND_LOCATION`, `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_LOCATION`, `POST_NOTIFICATIONS` and `RECEIVE_BOOT_COMPLETED` for background scanning. The spike removes all five with `tools:node="remove"`, because ranging happens only while the app is open. A removal needs a reason beside it, and the audit confirms each one is absent from the built manifest, not only listed in the source.
- **Findings to raise:** a permission with no feature that needs it; a background permission in an app that ranges only in the foreground; a usage description that does not say what the permission is used for.

Each row of the inventory names the permission, the feature, and whether the built app has it. A permission found in the built manifest that the inventory does not name is a finding.

## 2. On-device storage

- **What the app stores and where.** Search the web code for `localStorage`, `sessionStorage`, `indexedDB` and cookies, and the native side for files and preferences. Record each use.
- **Nothing sensitive in web storage.** Web storage in a webview is not protected storage. A token, an identifier tied to a person, or a track of where someone was does not belong there.
- **Location stays on the phone.** The decision record states that positioning stays on the phone and the server plans routes from place IDs. Confirm that no request body, query string or log line carries a coordinate, a beacon reading or a device identifier. A route request carries place IDs only.
- **Backups.** The spike's `AndroidManifest.xml` sets `android:allowBackup="true"`, the Capacitor default. Decide it on purpose for each app and record the decision: an app that stores nothing sensitive can leave it on, and one that does should turn it off.

## 3. Bundled content

- **No `server.url`.** `capacitor.config.json` sets `webDir` only. Confirm against the installed app, not only the source: the spike compared the installed public files with the sources byte for byte and read the installed configuration.
- **No remote scripts.** The spike's page loads one local script (`app.js`). Search the bundled HTML for `src` and `href` attributes with an `http` address, and the scripts for `fetch`, `XMLHttpRequest` and dynamic `import` of a remote address. Each remote address needs a reason and a listed destination.
- **A content security policy.** The spike's `index.html` has no policy. Add one as a `meta` tag that allows the app's own origin for scripts and styles, forbids inline script, and lists the one server the app calls in `connect-src`. A policy tighter than the code needs breaks the app, so test it on a device, and record the policy beside the permission inventory.
- **The `INTERNET` permission.** The spike's manifest requests it. It is needed for the route server, so the audit ties it to that call.

## 4. Plugin supply chain

- **Pinned versions.** Each plugin and each `@capacitor/*` package is at an exact version in `package.json`, and the lock file is committed. The spike pinned the four Capacitor packages at 8.7.2, the QR scanner plugin at 3.2.0, the location plugin at 8.2.7 and the beacon plugin at 8.1.53.
- **License of each plugin.** The beacon plugin is MPL-2.0, and its Android side uses AltBeacon 2.21.2. Record each license and each license that a plugin pulls in, and raise any that the app cannot ship under.
- **Native permissions each plugin adds.** Diff the built manifest and `Info.plist` against the app's own, plugin by plugin, as in section 1. A plugin update re-runs this diff.
- **Maintenance.** Note who maintains each plugin and when it last released. A plugin that is not maintained and carries native code is a finding.
- **Install scripts.** Install with scripts disabled where the project allows it (the spike used `npm ci --ignore-scripts`), and list any plugin that needs one.

## Reporting

Report findings by severity with the evidence beside each (the command run, the file and line, the built-app output). A finding with no evidence does not go in. File an exploitable, unfixed vulnerability in a public repository as a draft repository security advisory, never as an issue; the `javascript-security-audit` skill describes the route.

## What this skill does not cover

- **The JavaScript itself:** the `javascript-security-audit` skill.
- **Store submission requirements:** the `mobile-store-readiness` skill.
- **The shell and plugin choice:** the `capacitor-app-conventions` skill.
