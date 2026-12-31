# Motion Shelf

Choose an effect to see its sign, then press **Start demo camera** and allow webcam access. Hold a sign for about a third of a second and lower your hands before repeating. All twelve effects are active. **Stop demo** releases the webcam and returns to the gallery.

The demo processes video in the visitor’s browser. It requests no audio and sends no frames to the server. For Crimson Genjutsu, optionally click **Capture room** and step away for five seconds. The room image stays in memory during the session. The webcam continues tracking while hidden so you can repeat the sign to return.

## Run locally

Use Node 22.12+ and run `npm ci` followed by `npm run dev`. Run `npm run build` for a static site in `dist/`. Serve that folder at the site root. Local OBS links only work on the same machine while the server is running.

### Local HTTPS

Run `npm run https` on Linux with OpenSSL 3 or newer. This builds the app and serves it on port 8443. To specify the certificate addresses manually, use `npm run https -- 192.168.1.5` with your own IP.

Transfer only `.motion-tls/motion-root.crt` to the other PC using a trusted channel. Verify the SHA-256 fingerprint against the terminal before trusting it. On Windows use Install Certificate → Current User → Trusted Root Certification Authorities. Restart the browser and open the printed HTTPS network address without certificate warnings. Choose **Start demo camera** and allow camera access. Never share server.key. Remove the trusted root when finished. A new IP or certificate renewal requires trusting the replacement root.

## Visual triggers

| Effect | Cue |
| --- | --- |
| Laugh | Broad smile with repeated jaw movement. Visual estimates can miss laughs or confuse animated speech with laughter. |
| Hearts | Both index tips meet above the touching thumbs to make a heart. |
| Crimson Genjutsu | Hold an upright index finger across your lips. Lower it and repeat to return. |
| Applause | Clap twice within about a second, separating your hands between claps. |
| Snow | Spread both hands. |
| Starlight | Two peace signs. |
| Petals | Two OK signs. |
| Confetti | Both thumbs up. |
| Rain | Both thumbs down. |
| Bubbles | OK sign and peace sign. |
| Party | Fist and peace sign. |
| Fireflies | Thumbs-up and peace sign. |

## Downloads and tests

Open **CrowCam setup** on the Linux computer running your meeting. Download and extract the helper, install the listed prerequisites, and enable the v4l2loopback driver as shown in the guide. Stop the browser demo before starting the helper. Use the exact start command displayed for your site. The helper opens a mirrored ffplay window showing the processed CrowCam output. Press Q to close only the preview. Type p and press Enter in the helper terminal to reopen it. Press Ctrl+C there to stop the webcam and preview.

**Download** enables the selected effect in the running helper. The animation code ships in the ZIP. Only its identifier is sent to the loopback listener on port 47831, which accepts requests from the configured site origin. The helper stores enabled signs in `CrowCam/app/installed-effects.json`. Select CrowCam in your meeting app and make the sign to play the effect. This does not switch your meeting app’s selected camera automatically.

Run `python3 setup/package.py` before building after helper changes. Run `node camera/library.test.js` to test the installation endpoint. Standalone HTML and MP4 downloads remain available in the setup guide for looping overlays without gesture recognition.

Run `node camera/browser-camera.test.js` for the camera lifecycle and gesture tests. The browser uses MediaPipe models in `public/vision` and the runtime from `@mediapipe/tasks-vision`. The flock and ink transition in `src/flock.js` and `camera/dissolve.c` are adapted from [Crowfall](https://github.com/dark7462/gayabhogaya). Run `npm run build:dissolve` with clang and wasm-ld to rebuild the WebAssembly module.
