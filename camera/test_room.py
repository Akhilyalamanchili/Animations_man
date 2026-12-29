import unittest
import numpy as np
import cv2
from room import MODEL, load_model, reconstruct, person_mask, same_view, coverage_mask, match_exposure, Room, Background, RoomReference


def bars():
    image = np.full((360,640,3),54,np.uint8)
    for y in range(20,360,40):
        cv2.line(image,(0,y),(639,y-4),(210,205,200),6,cv2.LINE_AA)
    return image


class TestRoom(unittest.TestCase):
    def test_reference_alignment_and_rejection(self):
        from tempfile import TemporaryDirectory
        from pathlib import Path
        with TemporaryDirectory() as directory:
            path = Path(directory)/'preview.png'
            screenshot = np.zeros((474,812,3),np.uint8)
            window = cv2.resize(bars(),(756,426))
            for x in (140,275,365,535):
                cv2.line(window,(x,55),(x+28,425),(245,240,230),8)
            screenshot[18:444,25:781] = window[:,::-1,::-1]
            cv2.imwrite(str(path),screenshot)
            ref = RoomReference(path)
        holes = np.zeros((360,640),np.uint8)
        holes[95:,240:395] = 1
        current = ref.image.copy()
        current[holes>0] = 0
        restored, valid = ref.align(current,holes)
        self.assertFalse(valid[25,600])
        self.assertFalse(valid[5,175])
        np.testing.assert_array_equal(restored,ref.image)
        self.assertIsNone(ref.align(np.full_like(current,130),holes))

    def test_background_recovers_bars_from_natural_motion(self):
        history = Background()
        expected = bars()
        for x in (130,130,240):
            holes = np.zeros((360,640),np.uint8)
            holes[100:,x:x+200] = 1
            frame = expected.copy()
            frame[holes>0] = 255
            history.observe(frame,holes)
        source, missing = history.restore(frame,holes)
        np.testing.assert_array_equal(source[:,340:440],expected[:,340:440])
        self.assertTrue(missing[200,280])
        self.assertFalse(missing[200,380])
        history.observe(np.roll(frame,18,axis=0),holes)
        self.assertFalse(history.known.any())

    def test_soft_outline_and_exposure(self):
        matte = np.zeros((360,640),np.float32)
        matte[150:,210:420] = .07
        matte[160:,220:410] = 1
        holes = person_mask(matte)
        alpha = coverage_mask(holes)
        self.assertTrue(np.all(alpha[matte>0] == 255))
        self.assertTrue(np.all(alpha[holes==0] == 0))
        reference = bars()
        current = reference + 18
        current[matte>0] = 0
        corrected = match_exposure(reference,reference,current,holes)
        np.testing.assert_array_equal(corrected, reference+18)

    def test_moved_subject_invalidates_old_fill(self):
        from unittest.mock import Mock
        room = Room.__new__(Room)
        room.worker = Mock()
        room.future = None
        room.failed = False
        room.image = room.reference = bars()
        room.mask = np.zeros((360,640),np.uint8)
        room.mask[100:,200:420] = 1
        self.assertTrue(room.ready(bars(),np.roll(room.mask,4,axis=1)))
        self.assertFalse(room.ready(bars(),np.roll(room.mask,70,axis=1)))
        room.worker.submit.assert_called_once()

    def test_view_change_ignores_person(self):
        frame = bars()
        excluded = np.zeros(frame.shape[:2],np.uint8)
        excluded[:,170:450] = 1
        current = frame.copy()
        current[:,170:450] = 240
        self.assertTrue(same_view(frame,current,excluded))
        self.assertFalse(same_view(frame,np.roll(current,18,axis=0),excluded))

    @unittest.skipUnless(MODEL.exists(), 'Install the local room model first')
    def test_reconstruct_window(self):
        expected = bars()
        matte = np.zeros(expected.shape[:2],np.float32)
        cv2.ellipse(matte,(320,135),(83,107),0,0,360,1,-1)
        cv2.ellipse(matte,(320,355),(148,152),0,0,360,1,-1)
        frame = expected.copy()
        frame[matte>0] = (175,100,95)
        hidden = person_mask(matte)
        result = reconstruct(load_model(),frame,hidden)
        np.testing.assert_array_equal(result[hidden==0],frame[hidden==0])
        # Check that bright slats continue over the center of the hole.
        column = result[:,300:340].mean(axis=(1,2))
        contrasts = [column[y-6:y+4].max()-column[y+12:y+25].mean()
                     for y in range(60,320,40)]
        self.assertGreaterEqual(sum(c>55 for c in contrasts),5,contrasts)


if __name__=='__main__':
    unittest.main()
