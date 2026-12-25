// The native bridge exposes every installed plugin here, so no bundler is needed.
const { CapacitorBarcodeScanner, Geolocation, CapacitorIbeacon } = window.Capacitor.Plugins;

const log = (label, value) => {
  const line = `${new Date().toISOString()} ${label} ${JSON.stringify(value)}\n`;
  document.getElementById('log').prepend(line);
  console.log(line);
};

const on = (id, action) => {
  document.getElementById(id).addEventListener('click', async () => {
    try {
      await action();
    } catch (error) {
      log(`${id} failed`, error.message ?? String(error));
    }
  });
};

const region = () => ({
  identifier: 'spike',
  uuid: document.getElementById('uuid').value.trim(),
});

log('device', navigator.userAgent);

on('qr', async () => {
  // The plugin's JavaScript wrapper normally fills these in; this calls the native method directly.
  const { ScanResult } = await CapacitorBarcodeScanner.scanBarcode({
    hint: 0, // QR_CODE
    scanInstructions: ' ',
    scanButton: false,
    scanText: ' ',
    cameraDirection: 1, // back
    scanOrientation: 3, // adaptive
  });
  log('qr', ScanResult);
});

on('location', async () => {
  const { coords } = await Geolocation.getCurrentPosition({ enableHighAccuracy: true });
  log('location', { latitude: coords.latitude, longitude: coords.longitude, accuracy: coords.accuracy });
});

CapacitorIbeacon.addListener('didRangeBeacons', ({ beacons }) => log('beacons', beacons));

on('start', async () => {
  log('authorization', await CapacitorIbeacon.requestWhenInUseAuthorization());
  await CapacitorIbeacon.startRangingBeaconsInRegion(region());
  log('ranging', 'started');
});

on('stop', async () => {
  await CapacitorIbeacon.stopRangingBeaconsInRegion(region());
  log('ranging', 'stopped');
});
