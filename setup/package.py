"""Package only the application files. Never include local models or camera data."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

root = Path(__file__).resolve().parents[1]
target = root / 'public/motion-shelf-linux.zip'
files = {
    '': 'README.md index.html overlay.html package.json package-lock.json vite.config.js',
    'public': 'crimson-genjutsu.jpg crimson-genjutsu.mp4',
    'setup': 'package.py start.sh tracking.txt',
    'src': 'camera.js draw.js effects.js main.js setup.js style.css',
    'camera': '''background.js capture.js detect.py devices.js dissolve.c dissolve.wasm frame-rate.sh
                 genjutsu.js pipeline.js reactions.js room.py server.js setup-vision.sh signals.py'''
}
with ZipFile(target.with_suffix('.part'), 'w', ZIP_DEFLATED) as bundle:
    bundle.write(root / 'setup/start.sh', 'Motion-Shelf/start.sh')
    for folder, names in files.items():
        for name in names.split():
            file = Path(folder) / name
            bundle.write(root / file, 'Motion-Shelf/app/' + str(file))
target.with_suffix('.part').replace(target)
