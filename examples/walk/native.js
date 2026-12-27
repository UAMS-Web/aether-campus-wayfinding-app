// Give the generated phone projects what the QR scanner needs. Runs after each sync; does nothing to a missing project.
import {existsSync, readFileSync, writeFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'

export const camera = 'The camera scans a posted QR code to set where your walk starts.'

/** Android 8, the oldest version the scanner plugin supports. */
export function androidVersions(gradle) {
  const found = gradle.match(/minSdkVersion = (\d+)/)
  if (!found) throw Error('No minSdkVersion in android/variables.gradle')
  return Number(found[1]) >= 26 ? gradle : gradle.replace(found[0],'minSdkVersion = 26')
}

/** Without this, the scanner's camera permission hides the app from Android devices that have no camera. */
export function androidManifest(manifest) {
  if (manifest.includes('android.hardware.camera"')) return manifest
  const end = manifest.lastIndexOf('</manifest>')
  if (end < 0) throw Error('No manifest in android/app/src/main/AndroidManifest.xml')
  return manifest.slice(0,end)+'    <uses-feature android:name="android.hardware.camera" android:required="false" />\n'+manifest.slice(end)
}

/** The words iOS shows when it asks for the camera. Without them the app closes when the scanner opens. */
export function iosPlist(plist) {
  if (plist.includes('<key>NSCameraUsageDescription</key>')) return plist
  const end = plist.lastIndexOf('</dict>')
  if (end < 0) throw Error('No dictionary in ios/App/App/Info.plist')
  return plist.slice(0,end)+'\t<key>NSCameraUsageDescription</key>\n\t<string>'+camera+'</string>\n'+plist.slice(end)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  for (const [path,change] of [['android/variables.gradle',androidVersions],['android/app/src/main/AndroidManifest.xml',androidManifest],
    ['ios/App/App/Info.plist',iosPlist]]) {
    const file = new URL(path,import.meta.url)
    if (existsSync(file)) writeFileSync(file,change(readFileSync(file,'utf8')))
  }
