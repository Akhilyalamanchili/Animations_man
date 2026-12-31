"""Consume one camera frame per request. No camera, audio or file capture."""
import sys
import json
from base64 import b64encode
from contextlib import ExitStack
from concurrent.futures import ThreadPoolExecutor
from math import dist
from pathlib import Path
from time import monotonic

# Keep MediaPipe's optional audio package from enumerating sound devices.
sys.modules['sounddevice'] = None
import cv2
import mediapipe as mp
import numpy as np
from signals import Signals
from room import person_mask, coverage_mask, match_exposure, Background, Room, RoomReference

cv2.setNumThreads(1)
model = Path(__file__).resolve().parents[2] / 'face_landmarker.task'


def points(landmarks):
    return [(p.x*640,p.y*360) for p in landmarks]


def live_mask(matte, palms, face):
    # Match this mask only to its own input frame. Pad uncertain edges,
    # including hands that the selfie model sometimes omits.
    mask = (cv2.resize(matte,(320,180),interpolation=cv2.INTER_AREA) > .045).astype(np.uint8)
    if face is not None:
        cv2.fillConvexPoly(mask,cv2.convexHull(np.int32(np.array(face)/2)),1)
    for hand in palms:
        cv2.fillConvexPoly(mask,cv2.convexHull(np.int32(np.array(hand)/2)),1)
    mask = cv2.morphologyEx(mask,cv2.MORPH_CLOSE,np.ones((11,11),np.uint8))
    mask = cv2.dilate(mask,np.ones((19,19),np.uint8))
    return cv2.GaussianBlur(mask*255,(11,11),2)


def encode_room(background, holes):
    return dict(holes=b64encode(coverage_mask(holes)).decode(),
                room=b64encode(background).decode())


def estimate(rgb, missing):
    # Preserve observed pixels at tracking resolution even during warmup.
    if not missing.any():
        return rgb
    small = cv2.resize(rgb, (320,180), interpolation=cv2.INTER_AREA)
    mask = missing.reshape(180,2,320,2).max(axis=(1,3))
    filled = cv2.inpaint(small, mask, 3, cv2.INPAINT_TELEA)
    result = rgb.copy()
    cv2.copyTo(cv2.resize(filled, (640,360)), missing, result)
    return result


def background_for(room, source, missing):
    if not missing.any():
        return source
    if not room.ready(source, missing):
        return None
    corrected = match_exposure(room.image, room.reference, source, room.mask | missing)
    result = source.copy()
    cv2.copyTo(corrected, missing, result)
    return result


def illusion(pts, matte, room, scene):
    if np.count_nonzero(matte > .55) < 2500:
        return 'no-mask', None
    data = dict(eyes=[[x*2,y*2] for x,y in (pts[468],pts[473])],
                mask=b64encode((matte*255).astype(np.uint8)).decode())
    pending = None
    if room is not None:
        source, missing, holes, registered = scene
        if registered is not None:
            aligned, valid = registered
            # A verified camera observation takes precedence over generated
            # detail. Preserve the current frame outside the padded mask.
            cv2.copyTo(aligned,valid & holes,source)
            missing = missing & (1-valid)
            data['registered'] = True
        if holes.mean() > .94:
            return 'no-mask', None
        background = background_for(room, source, missing)
        if background is None:
            background = estimate(source, missing)
            if not room.failed:
                pending = source, missing, holes
        data.update(encode_room(background, holes))
    return json.dumps(data), pending


def main():
    vision = mp.tasks.vision
    options = vision.FaceLandmarkerOptions(
        base_options=mp.tasks.BaseOptions(model_asset_path=str(model)),
        running_mode=vision.RunningMode.VIDEO, output_face_blendshapes=True)
    with ExitStack() as stack:
        face = stack.enter_context(vision.FaceLandmarker.create_from_options(options))
        hands = stack.enter_context(mp.solutions.hands.Hands(
            max_num_hands=2, min_detection_confidence=.42, min_tracking_confidence=.4))
        segment = stack.enter_context(mp.solutions.selfie_segmentation.SelfieSegmentation(model_selection=1))
        # Run independent native inference calls on the same frame. Never
        # queue a second frame while either detector is still processing.
        hand_worker = stack.enter_context(ThreadPoolExecutor(max_workers=1))
        signals = Signals()
        room = Room()
        history = Background()
        reference = RoomReference()
        next_report = next_sample = 0
        pending = None
        stack.callback(room.close)
        previous_alpha = None
        empty_frames = clear_frames = 0
        print('ready',flush=True)
        stream = sys.stdin.buffer
        while header := stream.read(4):
            # Raw RGBA for real-time tracking. JPEG is used by offline previews.
            mode = header[0] & 127
            use_ai = mode == 0
            check_room = mode == 2
            frame = stream.read(int.from_bytes(header[1:],'big'))
            raw = np.frombuffer(frame,np.uint8)
            if header[0] & 128:
                rgb = cv2.cvtColor(raw.reshape(360,640,4), cv2.COLOR_RGBA2RGB)
            else:
                rgb = cv2.cvtColor(cv2.imdecode(raw,cv2.IMREAD_COLOR),cv2.COLOR_BGR2RGB)
            now = monotonic()
            rgb.flags.writeable = False
            hand_result = hand_worker.submit(hands.process, rgb)
            result = face.detect_for_video(mp.Image(image_format=mp.ImageFormat.SRGB,
                data=rgb),int(now*1000))
            mouth = scores = None
            if result.face_landmarks:
                pts = points(result.face_landmarks[0])
                mouth = (tuple((a+b)/2 for a,b in zip(pts[13],pts[14])),dist(pts[33],pts[263]))
            if result.face_blendshapes:
                scores = {c.category_name:c.score for c in result.face_blendshapes[0]}
            palms = [points(h.landmark) for h in hand_result.result().multi_hand_landmarks or []]
            room.poll()
            if check_room:
                mask = segment.process(rgb).segmentation_mask
                clear = not mouth and not palms and np.count_nonzero(mask > .4) < 900
                empty_frames = empty_frames+1 if clear else 0
                print('empty' if empty_frames>=3 else 'checking',flush=True)
                continue
            empty_frames = 0
            cue = signals.update(now,palms,scores,mouth)
            requested = cue == 'genjutsu'
            # While hidden, refine the original repair and track the moving subject.
            if mode != 3:
                pending = None
            elif pending and not cue and room.future is None:
                source, missing, holes = pending
                refined = background_for(room, source, missing)
                if refined is not None:
                    pending = None
                    print(json.dumps(dict(refine=True, **encode_room(refined, holes))),flush=True)
                    continue
                if room.failed:
                    pending = None
            if mode == 3 and not requested:
                matte = segment.process(rgb).segmentation_mask
                visible = np.count_nonzero(matte > .4) >= 900
                clear_frames = 0 if visible or mouth or palms else clear_frames+1
                if visible or clear_frames >= 5:
                    alpha = live_mask(matte, palms, pts if mouth else None)
                    # Cover new motion immediately. Release uncertain edges
                    # over a few frames to suppress flicker around hair.
                    if previous_alpha is not None:
                        alpha = cv2.max(alpha,cv2.subtract(previous_alpha,70))
                    previous_alpha = alpha
                    print(json.dumps(dict(liveMask=b64encode(alpha).decode())),flush=True)
                else:
                    # Hold the last safe composite during brief tracking losses.
                    print('-',flush=True)
                continue
            previous_alpha = None
            clear_frames = 0
            if requested or (use_ai and now >= next_sample):
                matte = cv2.bilateralFilter(segment.process(rgb).segmentation_mask,5,.12,2)
                scene = None
                if use_ai:
                    next_sample = now + .32
                    holes = person_mask(matte)
                    # Include hands that selfie segmentation can miss.
                    for hand in palms:
                        hull = cv2.convexHull(np.int32(hand))
                        cv2.fillConvexPoly(holes,hull,1)
                        cv2.polylines(holes,[hull],True,1,32)
                    history.observe(rgb, holes)
                    source, missing = history.restore(rgb, holes)
                    registered = reference.align(rgb,holes) if requested else None
                    scene = source, missing, holes, registered
                    if not requested and now >= room.check_at:
                        room.prepare(source, missing)
                if requested:
                    reply, pending = illusion(pts,matte,room if use_ai else None,scene)
                    print(reply,flush=True)
                    continue
            if not cue and now >= next_report:
                next_report = now + .5
                print(f'seen:{int(mouth is not None)}:{len(palms)}',flush=True)
            else:
                print(cue or '-',flush=True)


if __name__ == '__main__':
    main()
