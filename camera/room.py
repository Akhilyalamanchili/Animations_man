"""Local person removal for a stationary camera. Keep one room per session."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from time import monotonic
import sys
from subprocess import Popen, PIPE

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[1] / '.vision'
MODEL = ROOT / 'lama_fp32.onnx'


def load_model():
    sys.path.insert(0, str(ROOT / 'packages'))
    import onnxruntime as ort
    opts = ort.SessionOptions()
    opts.graph_optimization_level = ort.GraphOptimizationLevel.ORT_DISABLE_ALL
    opts.intra_op_num_threads = 4
    opts.inter_op_num_threads = 1
    opts.add_session_config_entry('session.intra_op.allow_spinning', '0')
    return ort.InferenceSession(str(MODEL), opts, providers=['CPUExecutionProvider'])


def person_mask(matte):
    # Cover soft hair edges and extend to the frame boundary at the shoulders.
    person = (matte > .055).astype(np.uint8)
    person = cv2.morphologyEx(person, cv2.MORPH_CLOSE, np.ones((17,17),np.uint8))
    return cv2.dilate(person, cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(49,49)))


def coverage_mask(holes):
    # Fade only inside the padded reconstruction. The whole silhouette,
    # including fine hair and soft edges, must remain fully opaque.
    distance = cv2.distanceTransform(holes, cv2.DIST_L2, 5)
    t = np.clip(distance / 14, 0, 1)
    return np.rint(255 * t*t*(3-2*t)).astype(np.uint8)


def match_exposure(background, reference, current, excluded):
    # Auto-exposure can change between room preparation and the gesture.
    valid = excluded[::4,::4] == 0
    if not valid.any():
        return background
    delta = current[::4,::4][valid].astype(np.int16) - reference[::4,::4][valid]
    shift = np.median(delta, axis=0).astype(np.int16)
    return np.clip(background.astype(np.int16) + shift, 0, 255).astype(np.uint8)


def reconstruct(model, rgb, holes):
    # The exported LaMa model expects a binary mask. Interpolating its edges
    # leaves a visible outline of the missing person in the network output.
    image = cv2.resize(rgb, (512,512), interpolation=cv2.INTER_LINEAR)
    binary = cv2.resize(holes, (512,512), interpolation=cv2.INTER_NEAREST)
    output = model.run(None, {
        'image': image.transpose(2,0,1)[None].astype(np.float32) / 255,
        'mask': binary[None,None].astype(np.float32)
    })[0]
    filled = np.clip(output[0].transpose(1,2,0),0,255).astype(np.uint8)
    result = cv2.resize(filled,(rgb.shape[1],rgb.shape[0]), interpolation=cv2.INTER_CUBIC)
    result[holes == 0] = rgb[holes == 0]
    return result


def same_view(reference, current, excluded):
    # Ignore the foreground and small exposure shifts, but reject a moved camera.
    valid = cv2.resize(excluded,(64,36),interpolation=cv2.INTER_AREA)==0
    if valid.sum() < 110:
        return False
    def small(a):
        return cv2.resize(a,(64,36),interpolation=cv2.INTER_AREA)[valid].astype(np.float32)
    delta = small(current)-small(reference)
    offset = np.median(delta,axis=0)
    return np.max(np.abs(offset)) < 42 and np.mean(np.abs(delta-offset)) < 14


class RoomReference:
    """Register the user's mirrored preview against visible camera landmarks."""
    def __init__(self, path=ROOT / 'room-reference.png'):
        self.image = None
        if not path.exists():
            return
        screenshot = cv2.imread(str(path))
        if screenshot is None or screenshot.shape[:2] != (474,812):
            return
        crop = screenshot[18:444,25:781]
        valid = np.ones(crop.shape[:2],np.uint8)
        valid[:52,:100] = 0  # Live badge
        valid[:24,525:578] = 0  # cursor
        for rows in (slice(0,24),slice(-24,None)):
            valid[rows,:24] = valid[rows,-24:] = 0
        self.valid = cv2.resize(valid[:,::-1],(640,360),interpolation=cv2.INTER_NEAREST)
        self.image = cv2.resize(crop[:,::-1,::-1],(640,360),interpolation=cv2.INTER_AREA)
        self.gray = cv2.cvtColor(self.image,cv2.COLOR_RGB2GRAY)

    def align(self, rgb, holes):
        if self.image is None:
            return None
        visible = self.valid & (1-cv2.dilate(holes,np.ones((13,13),np.uint8)))
        gray = cv2.cvtColor(rgb,cv2.COLOR_RGB2GRAY)
        # Prefer the exact stationary view when the visible structural
        # edges already coincide. This avoids resampling thin window bars.
        edges = (cv2.Canny(self.gray,60,130)>0) & (visible>0)
        near = cv2.dilate(cv2.Canny(gray,60,130),np.ones((3,3),np.uint8))
        excluded = holes | (1-self.valid)
        if (edges.sum() >= 300 and np.mean(near[edges]>0) >= .72
                and same_view(self.image,rgb,excluded)):
            return match_exposure(self.image,self.image,rgb,excluded), self.valid
        points = cv2.goodFeaturesToTrack(self.gray,200,.015,9,mask=visible)
        if points is None or len(points)<10:
            return None
        moved, status, error = cv2.calcOpticalFlowPyrLK(
            self.gray,gray,points,None,winSize=(21,21),maxLevel=2)
        good = (status.ravel()>0) & (error.ravel()<32)
        if good.sum()<10:
            return None
        transform, inliers = cv2.estimateAffinePartial2D(
            points[good],moved[good],ransacReprojThreshold=2.5)
        if transform is None or inliers.sum()<max(9,.55*good.sum()):
            return None
        if (abs(transform[0,0]-1)>.06 or abs(transform[0,1])>.05
                or np.max(np.abs(transform[:,2]))>32):
            return None
        aligned = cv2.warpAffine(self.image,transform,(640,360))
        valid = cv2.warpAffine(self.valid,transform,(640,360))
        valid = cv2.erode(valid,np.ones((7,7),np.uint8))
        excluded = holes | (1-valid)
        if not same_view(aligned,rgb,excluded):
            return None
        return match_exposure(aligned,aligned,rgb,excluded), valid


class Background:
    """Keep only repeatedly visible background pixels for this camera view."""
    def __init__(self):
        self.reference = None

    def observe(self, rgb, holes):
        if self.reference is None or not same_view(self.reference, rgb, self.mask | holes):
            self.pixels = np.zeros_like(rgb)
            self.known = np.zeros_like(holes)
            self.previous = np.zeros_like(holes)
        else:
            self.pixels = match_exposure(self.pixels, self.reference, rgb, self.mask | holes)
        visible = 1 - holes
        stable = visible & self.previous
        cv2.copyTo(rgb, stable, self.pixels)
        self.known |= stable
        self.previous = visible
        self.reference = rgb.copy()
        self.mask = holes.copy()

    def restore(self, rgb, holes):
        # Avoid seams where previously visible detail meets generated pixels.
        known = holes & self.known
        source = rgb.copy()
        cv2.copyTo(self.pixels, known, source)
        missing = holes & (1-self.known)
        missing = cv2.dilate(missing, np.ones((7,7),np.uint8)) & holes
        return source, missing


class Room:
    def __init__(self):
        self.worker = ThreadPoolExecutor(max_workers=1)
        self.failed = not MODEL.exists()
        self.future = None
        # ONNX session initialization can hold Python's GIL for seconds.
        # An isolated worker keeps the gesture loop responsive and exits
        # on pipe EOF when the camera session ends.
        # Load the room model alongside gesture tracking, before the first face.
        self.process = None
        if not self.failed:
            try:
                self.process = Popen([sys.executable, __file__],stdin=PIPE,stdout=PIPE)
            except OSError:
                self.failed = True
        self.image = None
        self.check_at = 0

    def render(self, rgb, mask):
        self.process.stdin.write(rgb.tobytes())
        self.process.stdin.write(mask.tobytes())
        self.process.stdin.flush()
        result = self.process.stdout.read(rgb.nbytes)
        if len(result) != rgb.nbytes:
            raise RuntimeError('AI worker stopped')
        return np.frombuffer(result, np.uint8).reshape(rgb.shape)

    def close(self):
        self.worker.shutdown(wait=True)
        if self.process:
            self.process.stdin.close()
            self.process.stdout.close()
            self.process.wait()

    def poll(self):
        if self.future is not None and self.future.done():
            try:
                self.image = self.future.result()
            except Exception as error:
                print('Local room model unavailable:', error, file=sys.stderr)
                self.failed = True
            self.future = None

    def prepare(self, rgb, holes):
        if self.failed or self.future is not None:
            return
        self.check_at = monotonic()+2
        if holes.mean() > .94 or not holes.any():
            return
        # Allow small landmark jitter within the safety margin.
        if (self.image is not None
                and not np.any(cv2.erode(holes, np.ones((25,25),np.uint8)) & ~self.mask)
                and same_view(self.reference,rgb,self.mask | holes)):
            return
        self.image = None
        self.reference = rgb.copy()
        self.mask = holes.copy()
        self.future = self.worker.submit(self.render, self.reference, self.mask)

    def ready(self, rgb, holes):
        self.poll()
        self.prepare(rgb,holes)
        return self.image is not None


if __name__ == '__main__':
    # Leave capture and hand tracking first in line during reconstruction.
    import os
    import signal
    # The detector can close the pipe while an inpainting job finishes.
    signal.signal(signal.SIGPIPE, signal.SIG_DFL)
    os.nice(8)
    # Input is the detector's fixed 640 x 360 RGB image plus a byte mask.
    model = load_model()
    size = 360*640
    while payload := sys.stdin.buffer.read(size*4):
        if len(payload) != size*4:
            break
        data = np.frombuffer(payload, np.uint8)
        rgb = data[:size*3].reshape(360,640,3)
        holes = data[size*3:].reshape(360,640)
        result = reconstruct(model,rgb,holes)
        sys.stdout.buffer.write(result.tobytes())
        sys.stdout.buffer.flush()
