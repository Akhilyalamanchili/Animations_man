"""Build the local Linux helper without user data, keys or installed effects."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

root = Path(__file__).resolve().parents[1]
target = root / 'public/crowcam-linux.zip'
with ZipFile(target.with_suffix('.part'), 'w', ZIP_DEFLATED) as bundle:
    for name in ['start.sh', 'tracking.txt']:
        bundle.write(root / 'setup' / name, 'CrowCam/' + name)
    bundle.write(root / 'public/vision/face.task', 'CrowCam/face_landmarker.task')
    for folder, names in {
        '': 'package.json package-lock.json',
        'src': 'draw.js effects.js flock.js',
        'camera': '''background.js capture.js crowcam.js detect.py devices.js dissolve.wasm
                     frame-rate.sh genjutsu.js library.js pipeline.js reactions.js room.py signals.py'''
    }.items():
        for name in names.split():
            path = Path(folder) / name
            bundle.write(root / path, 'CrowCam/app/' + str(path))
target.with_suffix('.part').replace(target)
