#!/bin/sh
set -eu
cd "$(dirname "$0")"
if [ "$#" -ne 1 ]; then echo 'Copy the command from Motion Shelf → CrowCam setup.'; exit 1; fi
for tool in node npm uv ffmpeg; do
  command -v "$tool" >/dev/null || { echo "Install $tool and run the command again."; exit 1; }
done
node -e 'const [a,b]=process.versions.node.split(".").map(Number);if(a<22||a===22&&b<12)process.exit(1)' ||
  { echo 'Install Node.js 22.12 or later.'; exit 1; }
if [ ! -x .venv/bin/python ]; then uv venv --python 3.12 .venv; fi
if [ ! -f .venv/tracking-ready ]; then
  uv pip install --python .venv/bin/python -r tracking.txt
  touch .venv/tracking-ready
fi
cd app
if [ ! -d node_modules/@napi-rs/canvas ]; then npm ci --omit=dev; fi
exec node camera/crowcam.js "$1"
