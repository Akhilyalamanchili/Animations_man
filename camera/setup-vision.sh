#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
mkdir -p .vision
uv pip install --python ../.venv/bin/python --target .vision/packages --no-deps onnxruntime==1.22.1
model=.vision/lama_fp32.onnx
digest=1faef5301d78db7dda502fe59966957ec4b79dd64e16f03ed96913c7a4eb68d6
check() { printf '%s  %s\n' "$digest" "$1" | sha256sum --check --status; }
if ! check "$model"; then
    curl -fSL --retry 3 -o "$model.part" https://huggingface.co/Carve/LaMa-ONNX/resolve/main/lama_fp32.onnx
    check "$model.part" || { echo "Unexpected LaMa model checksum" >&2; exit 1; }
    mv "$model.part" "$model"
fi
