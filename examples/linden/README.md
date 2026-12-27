# Linden College routing lab

Run this isolated test with fictional data only. The website loads the real Statamic application, Aether Campus, and the wayfinding service provider. The bridge forwards only the two read-only actions. It does not generate route answers. The app uses its normal server mode.

## Start a fresh copy

On macOS use PHP with the extensions required by the add-on lockfile, Composer 2, Git, Python 3, Node 22 or newer, npm and Chrome. Tested on macOS with PHP 8.6.1 and Node 26. On Windows use a Linux environment with Chrome installed there (untested). Copy the lab scripts to a new empty folder outside any repository. Run from that folder.

```sh
sh setup.sh
(cd site && php -d display_errors=0 -S 127.0.0.1:4192 -t public public/index.php)
```

In a second terminal in the same folder run `node bridge.mjs`. Open http://127.0.0.1:4191/ on the same computer. Stop both processes with Ctrl+C. Keep the PHP development server on loopback.

The setup script pins the three source revisions and installs the add-on's locked dependencies. The pinned add-on is older than `v0.2.0`. It serves places and routes, but no QR codes, beacons, floors or closed walkways to draw. The Statamic skeleton uses that vendor directory. The local bootstrap registers the development add-on and uses its test fieldsets. Run `php register.php` again if the local add-on manifest is cleared. No live campus data, external account, or production key is needed. Never publish the generated local site or environment file.

## Test

The setup script builds the app revision it pins. The pinned revision predates the campus map. To test the map, run it as `APP_REV=b561850ba8e65ba31f9df6ca71a08593a501ce63 sh setup.sh`, the first commit on `main` with the map, or give the full hash of a later one. Then also check the map on each walk. When the stairs are closed, expect the line to go around them and no closed mark on them, since the pinned add-on does not send one.

- Run `node check.mjs` for directory, walk, entrance, failure and closure checks. Run `node retry.mjs` for a temporary rename and simulated connection failures. Run them one at a time without concurrent phone tests.
- Start at Garden Gate and select Library. The 180 m walk uses Library Stairs. The 240 m step-free walk uses East Ramp. Reverse both and check the entries and instructions.
- Run `python3 campus.py close`, then request the standard walk again without rebuilding. Expect a 300 m detour using Library Loop. Run `python3 campus.py open` and request it again. Expect 180 m. Existing directions change only on a new request.
- Bell Tower allows standard access only. Sun Terrace is disconnected. Check the distinct error messages.
- The seed script writes the test collection and a GeoJSON network with 5 m maximum snapping distance. Seeding replaces fictional content. Never point this script at another site.

## Optional phone checks

Each phone needs a debug build that is not in this repository.

- **Android, over USB.** Make it from `work/examples/walk` with the [Aether Walk guide](../walk/README.md), and sync with `AETHER_API='http://127.0.0.1:4188/!/aether-campus-wayfinding/' npm run sync`. Android refuses plain HTTP by default, so allow it for `127.0.0.1` in the generated Android project of the debug build only, never in a release. The sync also changes the files the bridge serves to the browser. Before you use the browser or the two check scripts again, run `AETHER_API='http://127.0.0.1:4191/!/aether-campus-wayfinding/' npm run build` in the same folder.
- **iPhone, over Wi-Fi.** This repository cannot make this build. The bridge serves the iPhone over plain HTTP, and the engine accepts plain HTTP only from the same device, so `npm run sync` stops with "Use an HTTPS action URL or local test server." The iPhone walk in [#14](https://github.com/UAMS-Web/aether-campus-wayfinding-app/issues/14) used a build made for that session. The bridge serves such a build only when its address is `http://<LINDEN_HOST>:4189/!/aether-campus-wayfinding/`, with the `LINDEN_HOST` set below.

On a trusted test LAN only, replace the browser-only bridge command with this one on the test Mac:

```sh
LINDEN_IP=$(ipconfig getifaddr en0) LINDEN_HOST=$(scutil --get LocalHostName).local node bridge.mjs --phones
```

Check that the address belongs to the correct interface. The bridge assumes a /24 test LAN. The Android device needs `adb reverse tcp:4188 tcp:4188`. Remove that mapping after the session. No phone should need new app code for path or name changes.

Tap Refresh places on each device. Select the stops explicitly since the live directory is alphabetical. Check both walks and the detour as above. Edit only the title in the generated Library entry, refresh both phones and verify the changed name. Restore the title. Stop and restart the bridge to verify retry.
