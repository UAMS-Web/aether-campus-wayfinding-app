# Aether Walk

A fictional campus walk for testing [the shared engine](../../packages/engine) on both phones. The default build reads bundled files. It draws a fictional campus map from bundled data and uses no live campus service, map service or positioning. It asks for the camera only when you scan a code, and never for location or Bluetooth.

## Set up

Use Node 22 or newer, npm, Xcode for iOS and Android Studio with JDK 21 and the Android SDK for Android. From the repository root run the following. Skip the add command for a platform you don't need. Run each add command only once per checkout.

```sh
cd examples/walk
npm ci
npm test
npm run test:ui
npm run build
npx cap add ios
npx cap add android
npm run sync
```

The optional UI test uses an installed copy of Chrome. It intercepts requests locally and exercises the built app with touch input at 320 pixels wide.

- For iOS run `npx cap open ios`. Select the App scheme and run on a simulator or choose your signing team and connected iPhone. Use your own unique app ID in capacitor.config.json before generating projects for another team.
- For Android run `npx cap open android` and run on a phone or emulator. To build just the debug installer run `(cd android && ./gradlew assembleDebug)`.
- `npm run sync` also gives the generated projects what the QR scanner needs: Android 8 as the oldest version, a camera that is optional, and the words iOS shows when it asks for the camera.
- After changing source files run `npm run sync` before rebuilding. The native projects and www are generated locally.

## Try these checks on each phone

1. Open Aether Walk offline. Expect the plan screen with no permission prompts.
2. Choose Garden Gate to Library and tap Show directions. Expect 180 m, 3 min, four steps and a warning about six stairs at the south entrance.
3. Tap Start walk, Next and Back. Check that Back from the first step returns to the overview. Walk through to Finish and confirm the planner returns.
4. Turn on Step-free route. Expect 240 m, 4 min, five steps, the east ramp and blue awning. Read the entrance notes before starting.
5. Swap places. Confirm the walk now ends at Garden Gate.
6. On each route, check that the map shows the start (A), the destination (B) and the named entrance. Tap Next and Back and check that the dashed section matches the written step. Try +, −, the arrows, This step and Full route, then drag with one finger and pinch with two.
7. With VoiceOver or TalkBack on, complete a walk using the written directions and the map buttons. No arrow is read aloud. Then choose a larger text size in the phone’s settings: the app’s text grows, and only the lists and search fields, which hold one line, cut long names.
8. Under Start, search for part of a name, a category and a floor (`gate`, `outdoors`, `level 1`), then choose a category and clear it. Check that each list and its count are right, that a word nothing matches says so, and that a screen reader speaks the count.
9. Make a QR code holding `https://example.invalid/campus/at/gate2345` and tap Scan a code where you are. Expect the start to become Garden Gate, and check that you can still change it. `read2345` in place of `gate2345` is the Library. Then try a code ending in `cafe2345` (not in use) and any code from another website. Expect a message each time and the same start as before. Refuse the camera once and check that the list still works. Repeat with a screen reader.
10. Choose Sun Terrace. Expect a helpful failure. Choose the same place twice and check the message. Switch back to two connected places and confirm the warning clears.

## Change the sample

Edit the campus name, place list and matching route responses in src/campus.js. Keep place IDs consistent in both directions. The example simulates the [route contract](../../docs/CONTRACT.md) with fixed responses. Coordinates are illustrative only. Edit src/campus-map.js to change what the map shows, or set `AETHER_MAP` to the path of another module with the same default export when building. A route from another campus is drawn without the sample's features. The offline build blocks outbound web requests. Step changes are manual because the app does not locate the person walking.

## Server mode

Run `npm ci` and `npm run serve` in `examples/walk` on macOS or Windows. Open http://127.0.0.1:4177 on the same computer. The server only listens on loopback. It serves fictional version 1 responses over HTTP using fixed walks. It does not run the Statamic planner. No campus account, production data or sensor permissions are needed.

1. Search for Garden Gate and Library. Try both walks and the Sun Terrace failure.
2. Change the text in `library.txt` to Oak Library. Tap Refresh places, search for Oak, then request directions. Restore the original name and refresh again. No rebuild is needed.
3. Stop the server while the planner is open. Request a walk, restart the server and tap Try again. Repeat with Refresh places and Retry loading places. Expect `Finding directions…` or `Loading places…` while the app waits.

The default build stays offline. To bundle a server connection, set `AETHER_API` for the build to the full action base ending in `/!/aether-campus-wayfinding/`. For a booted iOS simulator on the server Mac, use this command after adding iOS.

```sh
AETHER_API=http://127.0.0.1:4177/!/aether-campus-wayfinding/ npm run sync
```

A physical phone's loopback address points to the phone itself. Use a reachable HTTPS test origin that allows the app's origin for device tests. Do not expose the loopback server publicly. The build permits requests only to the configured origin. Keep the server URL free of credentials. Run `npm run sync` without the variable to restore the offline build.

Run `npm test` and `npm run test:ui` without the variable. These tests use temporary local ports. The browser checks require Chrome.
