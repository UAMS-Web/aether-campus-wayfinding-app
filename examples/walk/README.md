# Aether Walk

A campus walk for testing [the shared engine](../../packages/engine) on both phones. By default it shows a fictional campus whose responses come from local files. It can also read [a campus server](#connect-a-campus-server). The app uses no map or positioning. It requests no camera, location or Bluetooth access.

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
- After changing source files run `npm run sync` before rebuilding. The native projects and www are generated locally.

## Try these checks on each phone

1. Open Aether Walk offline. Expect the plan screen with no permission prompts.
2. Choose Garden Gate to Library and tap Show directions. Expect 180 m, 3 min, four steps and a warning about six stairs at the south entrance.
3. Tap Start walk, Next and Back. Check that Back from the first step returns to the overview. Walk through to Finish and confirm the planner returns.
4. Turn on Step-free route. Expect 240 m, 4 min, five steps, the east ramp and blue awning. Read the entrance notes before starting.
5. Swap places. Confirm the walk now ends at Garden Gate.
6. Choose Sun Terrace. Expect a helpful failure. Choose the same place twice and check the message. Switch back to two connected places and confirm the warning clears.

## Connect a campus server

Set the server's address when you build. It is the part before `/places` and `/route`.

```sh
AETHER_SERVER='https://example.org/!/aether-campus-wayfinding' AETHER_CAMPUS='Example Campus' npm run sync
```

`AETHER_SITE` names the site on a host that serves more than one campus. Build without `AETHER_SERVER` to return to the sample. The app reads the place list when it opens and when you tap **Refresh places**, so directory changes need no new build.

## Test against a fictional server

`npm run serve:test` serves the sample campus on port 8787 of this computer. For a USB-connected Android phone, forward the port and build for it.

```sh
adb reverse tcp:8787 tcp:8787
AETHER_SERVER=http://localhost:8787 AETHER_CAMPUS='Test Campus' npm run sync
```

Android blocks plain `http`. For this test only, allow it in debug builds by creating `android/app/src/debug/AndroidManifest.xml`:

```xml
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
  <application android:usesCleartextTraffic="true" />
</manifest>
```

An iPhone cannot forward the port. Give it an `https` address that reaches the test server.

Then check on each phone:

1. Open the app. The places load and no permission prompt appears.
2. Search for a place, choose two places and read the standard and step-free directions, with their warnings.
3. Stop the server and tap **Show directions**. Expect a message and **Try again**. Start the server and try again.
4. Rename a place in `src/campus.js`, restart the server and tap **Refresh places**.

## Change the sample

Edit the campus name, place list and matching route responses in src/campus.js. Keep place IDs consistent in both directions. The example simulates the [route contract](../../docs/CONTRACT.md) with fixed responses. Coordinates are illustrative only. The sample build blocks outbound web requests. Step changes are manual because the contract gives no position for individual steps.
