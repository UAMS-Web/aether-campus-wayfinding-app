# Capacitor shell spike

Throwaway code for the framework spike (issues #4, #6 and #7). It is one screen with a button for each thing to test: scan a QR code, read the location, and range an iBeacon. Results and measurements are in [docs/DECISIONS.md](../../docs/DECISIONS.md).

## Needed

- Node 22 or later, for Capacitor 8.
- Android: JDK 21 and the Android SDK with platform 36 and build tools 36.0.0.
- iOS: a Mac with Xcode 26 or later.
- One iPhone, one Android phone and one iBeacon whose UUID you know.

## Run on an Android phone

Set `JAVA_HOME` and `ANDROID_HOME`, turn on USB debugging on the phone and connect it.

```sh
npm ci
npx cap sync
cd android
./gradlew installDebug
```

## Run on an iPhone

```sh
npm ci
npx cap sync
npx cap open ios
```

In Xcode, choose a signing team, select the phone and run. A free personal team can install on your own phone; no paid developer account or store submission is needed.

## Test on each phone

1. Tap **Scan a QR code** and scan any code. Its text appears in the log.
2. Tap **Read location**. Note the reported accuracy.
3. Enter the beacon's UUID and tap **Start ranging**. With the beacon powered, note the RSSI and the estimated distance at 1 m and at 5 m, then tap **Stop ranging**.
4. Record the phone model, the operating system version and the results in `docs/DECISIONS.md`.

The app ID `org.example.wayfindingspike` is a placeholder. Change it in Xcode if signing rejects it.
