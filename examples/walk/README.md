# Aether Walk

A fictional campus walk for testing [the shared engine](../../packages/engine) on both phones. All responses come from local files. The app uses no live campus service, map or positioning. It requests no camera, location or Bluetooth access.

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

## Change the sample

Edit the campus name, place list and matching route responses in src/campus.js. Keep place IDs consistent in both directions. The example simulates the [route contract](../../docs/CONTRACT.md) with fixed responses. Coordinates are illustrative only. The sample blocks outbound web requests. Step changes are manual because the contract gives no position for individual steps.
