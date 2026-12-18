# iPhone Lab

Static PWA that tests the hardware an iPhone exposes to Safari: camera, GPS, compass, microphone, speaker, motion sensors, touchscreen, display, network and storage. No build step, no backend, no Apple Developer account.

## Deploy on GitHub Pages
1. Create a repository (for example `iphone-lab`) and upload **everything in this folder** to the repository root: `index.html`, `styles.css`, `app.js`, `manifest.json`, `service-worker.js`, `icons/`.
2. Open **Settings > Pages**. Under *Build and deployment*, choose **Deploy from a branch**, branch `main`, folder `/ (root)`, then Save.
3. After about a minute the site is at `https://<user>.github.io/iphone-lab/`. GitHub Pages serves HTTPS, which camera, microphone, location and motion APIs require.

All asset paths are relative, so it works under a project sub-path.

## Test on iPhone XS Max (iOS 18)
1. Open the Pages URL in **Safari**.
2. Tap Share, then **Add to Home Screen**, and launch from the new icon (standalone mode).
3. Open each module and tap its button; allow the permission prompt. Motion/compass shows a permission dialog only after you tap *Enable*.
4. Mark PASS or FAIL from what you saw or heard, then open **Report** and export JSON.
5. After updating files, bump `CACHE_VERSION` in `service-worker.js` so the phone drops the old cache.

## Safari limitations
- No Face ID, NFC, battery, SIM, Bluetooth pairing, haptics or vibration API from web pages. Those show as NOT SUPPORTED on the dashboard.
- Web Audio obeys the ringer switch; flip it to ring before the speaker test.
- Dead pixels cannot be detected automatically; Display Lab only gives full-screen colours for you to inspect.
- The Network Information API is not exposed by Safari. Latency measures the route to the host, not cellular signal.
- Photos cannot be written silently to the camera roll; tap a thumbnail and choose *Save Image* in the share sheet.
- If a permission was denied, re-enable it in Settings > Safari (or the home-screen app) and reload. A denial is a permission issue, not a hardware fault.
- PASS/FAIL are entered by you. The app never invents a hardware verdict.
