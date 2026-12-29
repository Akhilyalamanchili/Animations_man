# Motion Shelf

A searchable gallery of twelve meeting effects with a live preview. The local Linux app starts the webcam automatically. Open /#camera-setup to browse without starting capture. Live overlays use the local webcam. Audio is never captured.

## Run locally

Use Node 22.12+ and run `npm ci` followed by `npm run dev`. Run `npm run build` for a static site in `dist/`. Serve that folder at the site root. Local OBS links only work on the same machine while the server is running.

## Camera setup

Choose **Camera setup** in the header or below the preview. The local setup screen checks for a webcam, FFmpeg, CrowCam and the tracking files. Opening setup does not start the camera. Choose a webcam, start the preview and follow the instructions for your meeting app. Closing setup leaves a running camera on. Use **Stop camera** when finished.

For another Linux computer, download **Set up CrowCam on Linux** from this screen. Extract the ZIP, open the Motion-Shelf folder in a terminal and run `sh start.sh`. The launcher requires Linux, Node 22.12+, npm, uv, curl, FFmpeg and v4l2loopback for the running kernel. It installs project dependencies locally, downloads the face and AI room models and opens Motion Shelf on loopback. If the AI download fails, local OpenCV filling remains available.

To refresh the download after changing the project, run `python3 setup/package.py` before building. The ZIP contains an allowlist of source files and public demo assets. It excludes local camera data, installed dependencies and private configuration.

## Direct camera on Linux

1. Open the local site. CrowCam and gesture detection start automatically in the visible tab. If needed, approve the system prompt to enable the driver for this boot.
2. Choose **CrowCam** in your meeting and keep the tab open. All cues are active at once. Thumbnails show instructions and never trigger the live feed. **Webcam only** stops detection and clears any effect.
3. Click **Stop camera** when done. Turning off video inside the meeting does not stop the local camera. Other applications with access to CrowCam can see the output.

The local Node server runs the camera pipeline for both `npm run dev` and `npm run preview`. Static hosting supports the gallery and OBS downloads only. The direct controls use a loopback WebSocket and native FFmpeg, so there is no browser webcam prompt. The preview stays on this computer. Use only a trusted local installation.

Setup remembers the selected camera and meeting app in this browser. Quick start defaults to the first accessible physical input. CrowCam uses `/dev/video10`. It requires FFmpeg and v4l2loopback for the current kernel. If the driver is unloaded the app requests activation with pkexec. It leaves existing devices alone. Stop the Python CrowCam app before starting direct output. Run `node camera/pipeline.test.js` to test with a synthetic video source.

An optional private preview at `.vision/room-reference.png` is used only when the visible room matches. The importer expects the supplied 812 × 474 mirrored preview layout. Delete that file and restart tracking to forget the reference. It is excluded from the Linux download and the site build.

## Local room model

This installation includes the AI model in the ignored `.vision/` directory. On a fresh checkout run `sh camera/setup-vision.sh` with uv, curl and the CrowCam Python environment available. It installs ONNX Runtime and checks the downloaded model digest. Without the model, OpenCV estimates the unseen areas. No camera data is sent to the download host. Run `../.venv/bin/python camera/test_room.py` for the window reconstruction tests.

## Visual triggers

The local worker uses the existing CrowCam environment at `../.venv/bin/python` and model at `../face_landmarker.task`. Without them the camera stays unfiltered. Run `../.venv/bin/python camera/test_signals.py` for landmark tests. Camera images are processed in memory. The detector uses the first tracked face and up to two hands.

Hold a pose for about a third of a second. Release it before repeating. Reactions last three seconds. Crimson Genjutsu dissolves your silhouette into crows over 3.25 seconds and keeps the visible room live until you repeat the sign. Each tracked frame uses its own person mask. The previous composite stays on screen during brief tracking losses. Fast motion or missed segmentation can reveal parts of you, so this effect is not a privacy control. Webcam only immediately shows your camera again.

Keep the camera stationary. Motion Shelf automatically remembers background details seen across consecutive frames as you move. While hidden, the compositor learns full-resolution details after three clear samples and adjusts the repair to match lighting and color changes in the visible room. MediaPipe masks your body and hands. The local [LaMa model](https://huggingface.co/Carve/LaMa-ONNX) fills unseen areas in a separate process. If it is still working when you gesture, OpenCV supplies an immediate estimate that fades into the AI result when ready. Details that were never visible can be inaccurate. Background history stays in memory for the tracking session. **Capture room** remains optional. The physical camera stays on while hidden so the return gesture works.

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

## Optional OBS setup

Standalone downloads and OBS links loop without gesture detection.

1. Add your physical camera to an OBS scene.
2. Choose an effect. Under Camera setup → Use OBS Studio instead, copy its overlay URL into an OBS Browser source above the camera. Alternatively, download the standalone HTML and select Local file. Set 960 × 540 and fit to the canvas. Emoji appearance depends on system fonts.
3. For the Crimson Genjutsu demo, use the MP4 as a looping Media Source instead. It covers the whole frame. Toggle source visibility to switch back to the webcam.
4. Start Virtual Camera and choose the OBS camera in your meeting. Keep OBS open. On Linux install v4l2loopback. On macOS allow the camera extension when prompted.

See [Browser Source](https://obsproject.com/kb/browser-source) and [Virtual Camera troubleshooting](https://obsproject.com/kb/virtual-camera-troubleshooting).

## Layout

- `src/camera.js` controls the local session. `camera/server.js` activates the driver and `camera/pipeline.js` handles capture, compositing and output.
- `src/effects.js` defines the categories, thumbnail art and preview backgrounds.
- `src/main.js` handles search, playback, OBS setup and downloads.
- `src/draw.js` contains the self-contained animation renderer shared by previews, offline HTML and `overlay.html`.
- `camera/genjutsu.js` adapts the flock, flash and ink dissolve from [Crowfall](https://github.com/dark7462/gayabhogaya) (`Flight.swift` and `Bridge.m`) for Linux with MediaPipe segmentation. The camera outputs 1280 × 720 at a target of 30 fps. On supported webcams the app selects MJPEG and temporarily disables dynamic frame rate to reduce motion blur. Low-light video may look darker. The setting is restored when capture ends. The stationary room capture and repeat gesture replace the Mac app’s room scan and recorded signs.
- `camera/dissolve.c` performs the ink transition in WebAssembly. The compiled module ships with the app. To rebuild it after editing, run `npm run build:dissolve` with clang and wasm-ld installed.
- `node camera/preview.js` runs the detector on the generated meeting photo in `camera/demo-plate.png` and renders the gallery video and poster with the same animation code as the virtual camera. The source prompt is in `camera/demo-prompt.txt`.
- `node camera/genjutsu.test.js` tests the full transition using a simulated webcam and the local MediaPipe worker, without accessing the physical camera.
