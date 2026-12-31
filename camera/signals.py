"""Classify visual cues in pixel coordinates, then debounce across frames."""
from collections import deque
from math import dist


def palm(hand):
    return max(1, dist(hand[0], hand[9]), dist(hand[5], hand[17]))


def heart(a, b):
    a, b = sorted((a, b), key=lambda h: h[5][0])
    size = (palm(a) + palm(b)) / 2
    if min(palm(a), palm(b)) < .66 * size:
        return False
    # Two separate hands curve inward to a notch above the touching thumbs.
    return (dist(a[8], b[8]) < .52 * size and dist(a[4], b[4]) < .55 * size
            and b[5][0] - a[5][0] > 1.12 * size
            and a[8][0] - a[6][0] > .22 * size
            and b[6][0] - b[8][0] > .22 * size
            and all(h[4][1] - h[8][1] > .42 * size
                    and abs(h[4][0] - h[8][0]) < .72 * size
                    and h[6][1] < h[8][1] + .14 * size for h in (a, b)))


def pose(h):
    size = palm(h)
    fingers = [dist(h[i], h[0]) > dist(h[i-2], h[0]) + .22 * size
               for i in (8, 12, 16, 20)]
    if fingers[1:] == [True]*3 and dist(h[4], h[8]) < .35 * size:
        return 'ok'
    if all(fingers) and dist(h[8], h[20]) > 1.12 * size:
        return 'spread'
    if fingers == [True, True, False, False] and dist(h[8], h[12]) > .42 * size:
        return 'v'
    if not any(fingers):
        if h[2][1] - h[4][1] > .52 * size:
            return 'up'
        if h[4][1] - h[2][1] > .52 * size:
            return 'down'
        return 'fist'
    return ''


PAIRS = {('spread','spread'):'snow', ('v','v'):'stars', ('ok','ok'):'petals',
         ('up','up'):'confetti', ('down','down'):'rain', ('ok','v'):'bubbles',
         ('fist','v'):'party', ('up','v'):'fireflies'}


def shush(hand, mouth, scale):
    x, y = mouth
    tip, base = hand[8], hand[5]
    if not (tip[1] < y+.06*scale and y < base[1] and base[1]-tip[1] > .32*scale
            and abs(tip[0]-base[0]) < .48*scale and hand[12][1] > tip[1]+.22*scale):
        return False
    crossing = tip[0]+(base[0]-tip[0])*(y-tip[1])/(base[1]-tip[1])
    return abs(x-crossing) < .22*scale


class Signals:
    def __init__(self):
        self.jaws = deque()
        self.last = self.last_pair = self.last_pose = self.last_smile = -100
        self.hits = 0
        self.candidate = self.latched = None
        self.reset_claps()
        self.released = None

    def laughing(self, face, now):
        if not face or min(face['mouthSmileLeft'],face['mouthSmileRight']) < .52:
            if now-self.last_smile > .12:
                self.jaws.clear()
            return False
        self.last_smile = now
        self.jaws.append((now,face['jawOpen']))
        while now-self.jaws[0][0] > 1.15:
            self.jaws.popleft()
        # Two open-mouth peaks with a distinct dip between them. A held
        # smile, a single yawn or a steady open mouth cannot qualify.
        if now-self.jaws[0][0] < .32:
            return False
        peak, dip = 0, 1
        for _, jaw in self.jaws:
            if peak >= .20:
                dip = min(dip, jaw)
                if peak-dip >= .075 and jaw-dip >= .075 and jaw >= .18:
                    return True
            if jaw > peak:
                peak, dip = jaw, 1
        return False

    def reset_claps(self):
        self.peak = 0
        self.low = float('inf')
        self.contact = -100
        self.peak_time = -100

    def clap(self, width, now):
        # Measure travel relative to palm size. If contact is occluded,
        # a rebound from a near-contact minimum also confirms a beat.
        rebound = self.low <= 1.28 and width-self.low >= .32
        closing = self.peak >= 1.48 and self.peak-min(width,self.low) >= .62
        if now-self.peak_time > .55 or not (closing and (width <= 1.05 or rebound)):
            if width >= self.peak or now-self.peak_time > .55:
                self.peak = self.low = width
                self.peak_time = now
            else:
                self.low = min(self.low, width)
            return False
        self.peak = self.low = width
        self.peak_time = now
        interval = now-self.contact
        if .12 <= interval <= 1.1:
            self.reset_claps()
            return True
        if interval > 1.1:
            self.contact = now
        return False

    def hands(self, hands, mouth, now):
        if now-self.last_pair > .32:
            self.reset_claps()
        if len(hands) == 2:
            self.last_pair = now
            a, b = hands
            if heart(a,b):
                self.reset_claps()
                return 'hearts'
            width = dist(a[9], b[9]) / ((palm(a)+palm(b))/2)
            if self.clap(width, now):
                return 'claps'
            if width > 1.4:
                pair = PAIRS.get(tuple(sorted(map(pose, hands))))
                if pair:
                    return pair
        if mouth and any(shush(hand, *mouth) for hand in hands):
            return 'genjutsu'

    def update(self, now, hands, face=None, mouth=None):
        if now-self.last > .42:
            self.jaws.clear()
            self.reset_claps()
            self.candidate = None
        self.last = now
        gesture = self.hands(hands, mouth, now)
        laugh = self.laughing(face, now)
        cue = gesture or ('laugh' if laugh else None)
        if self.latched:
            # Require a visible release before another burst, including
            # when a laugh continues with irregular pauses.
            if cue == self.latched or (self.latched == 'laugh' and self.jaws):
                self.released = None
            elif self.released is None:
                self.released = now
            elif now-self.released > .5:
                self.latched = None
        # Bridge short landmark dropouts during movement. Missing frames
        # cannot fire an event, and two isolated detections never suffice.
        if not cue:
            if now-self.last_pose > .13:
                self.candidate = None
            return None
        if cue != self.candidate or now-self.last_pose > .23:
            self.candidate, self.since, self.hits = cue, now, 0
        self.last_pose = now
        self.hits += 1
        held = self.hits >= 3 and now-self.since >= .26
        deliberate = cue == 'claps' or (held and cue != 'laugh')
        if (deliberate and cue != self.latched) or (cue == 'laugh' and not self.latched):
            self.latched = cue
            self.released = None
            return cue
