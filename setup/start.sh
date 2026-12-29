#!/bin/sh
set -eu
cd "$(dirname "$0")"
for tool in node npm uv curl ffmpeg sha256sum; do
    command -v "$tool" >/dev/null || { echo "Install $tool, then run sh start.sh again."; exit 1; }
done
node -e 'const [a,b]=process.versions.node.split(".").map(Number);if(a<22||a===22&&b<12)process.exit(1)' ||
    { echo 'Install Node.js 22.12 or later, then run sh start.sh again.'; exit 1; }
if [ ! -x .venv/bin/python ]; then
    uv venv --python 3.12 .venv
fi
if [ ! -f .venv/tracking-ready ]; then
    echo 'Installing gesture detection in this folder…'
    uv pip install --python .venv/bin/python -r app/setup/tracking.txt
    touch .venv/tracking-ready
fi
digest=64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff
check() { printf '%s  %s\n' "$digest" "$1" | sha256sum --check --status; }
if ! check face_landmarker.task; then
    curl -fSL --retry 3 -o face_landmarker.part https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task
    check face_landmarker.part || { echo 'Unexpected face model checksum'; exit 1; }
    mv face_landmarker.part face_landmarker.task
fi
cd app
if [ ! -x node_modules/.bin/vite ]; then
    npm ci --include=dev
fi
if [ ! -f .vision/lama_fp32.onnx ] || [ ! -d .vision/packages/onnxruntime ]; then
    echo 'Preparing the AI room model (208 MB)…'
    sh camera/setup-vision.sh || echo 'AI download unavailable. Use Capture room for Crimson Genjutsu.'
fi
if [ ! -f public/motion-shelf-linux.zip ]; then
    ../.venv/bin/python setup/package.py
fi
echo 'Keep this terminal open during calls. Press Ctrl+C here to quit.'
exec npm run dev -- --host 127.0.0.1 --open
