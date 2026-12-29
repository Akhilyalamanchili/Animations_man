import unittest
from signals import Signals, heart, PAIRS


def expression(jaw, smile=.85):
    return dict(mouthSmileLeft=smile, mouthSmileRight=smile, jawOpen=jaw)


def hand(offset, direction):
    points = [(offset,200)]*21
    for i,x,y in [(9,0,100),(5,5,100),(6,42,72),(8,85,82),(4,85,164)]:
        points[i] = offset+direction*x,y
    return points


class Tests(unittest.TestCase):
    def test_all_paired_signs_in_sequence(self):
        def shape(name, x):
            h = [(x,250)]*21
            h[9] = (x,150)
            for i,dx in zip((8,12,16,20),(-65,-10,25,65)):
                h[i-2] = (x+dx,140)
                if name in ('spread','ok') or (name=='v' and i<=12):
                    h[i] = (x+dx,75)
            if name=='ok':
                h[4] = h[8]
            if name in ('up','down'):
                h[4] = (x,160 if name=='up' else 320)
            return h
        detector = Signals()
        events = []
        for i,(left,right) in enumerate(PAIRS):
            pair = [shape(right,480),shape(left,150)]
            for j in range(5):
                events.append(detector.update((i*5+j)/10,pair))
        self.assertEqual([x for x in events if x],list(PAIRS.values()))

    def test_heart_needs_two_contacts(self):
        a,b = hand(200,1), hand(370,-1)
        self.assertTrue(heart(b,a))
        self.assertFalse(heart(a,hand(500,-1)))
        for i in [4,8]:
            other=b.copy()
            other[i]=(380,125)
            self.assertFalse(heart(a,other))
        self.assertFalse(heart(a,a))

    def test_hold_release_and_rearm(self):
        detector=Signals()
        hands=[hand(200,1), hand(370,-1)]
        def watch(frames):
            return [cue for i,h in enumerate(frames) if (cue:=detector.update(i/10,h))]
        self.assertEqual(watch([hands]*3+[[]]*6+[hands]*60+[[]]*9+[hands]*8),
                         ['hearts','hearts'])

    def test_laughter(self):
        for jaws,smile,expected in [
            ([.03]*10,.85,[]), ([.32]*10,.85,[]),
            ([.05,.2,.3,.19,.12,.05,.02],.85,[]),
            ([.1,.35,.14,.10,.37,.25,.1]*4,.18,[]),
            ([.15,.35,.14,.10,.37,.25,.1]*10,.85,['laugh'])]:
            detector=Signals()
            results=[detector.update(i/10,[],expression(jaw,smile)) for i,jaw in enumerate(jaws)]
            self.assertEqual([r for r in results if r],expected)

    def test_clap_and_shush(self):
        detector=Signals()
        frames=[[hand(100,1),hand(x,-1)] for x in (350,170,350,160)]
        self.assertEqual([detector.update(i/10,h) for i,h in enumerate(frames)],
                         [None,None,None,'claps'])
        detector=Signals()
        h=hand(200,1)
        h[8]=(205,40)
        self.assertEqual([detector.update(i/10,[h],mouth=((205,80),80)) for i in range(6)],
                         [None,None,None,'genjutsu',None,None])


    def test_brief_tracking_losses_while_moving(self):
        detector=Signals()
        results=[]
        for i in range(11):
            pair=[hand(150+i*4,1),hand(320+i*4,-1)]
            results.append(detector.update(i/30,pair if i not in (4,5) else []))
        self.assertEqual([x for x in results if x], ['hearts'])
        detector=Signals()
        # A short occlusion when the palms pass each other is common.
        frames=[[hand(100,1),hand(x,-1)] if x else [] for x in (350,170,None,350,160)]
        self.assertEqual([detector.update(i/20,h) for i,h in enumerate(frames)][-1],'claps')

    def test_clap_motion(self):
        for widths, expected in [
                ([165, 98, 170, 100], ['claps']),
                ([200, 119, None, None, 205, 115, None, 190], ['claps']),
                ([190, 95, 190, 185, 180], []),
                ([190, 95, None, None, None, 190, 95], []),
                ([140, 99, 145, 101], []),
                ([210, 95] + [190]*12 + [95], [])]:
            detector = Signals()
            cues = []
            for i, width in enumerate(widths):
                hands = [hand(100,1), hand(100+width,1)] if width else []
                cues.append(detector.update(i/10, hands))
            self.assertEqual([c for c in cues if c], expected, widths)

    def test_slow_spurious_detections_do_not_trigger(self):
        detector=Signals()
        pair=[hand(150,1),hand(320,-1)]
        self.assertFalse(any(detector.update(i/4,pair) for i in range(8)))


if __name__=='__main__':
    unittest.main()
