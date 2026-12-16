"""Find a double clap in a stream of microphone sound. Only loudness is looked at; nothing is kept or sent.

A clap is a short, sharp burst. Two of them, a fraction of a second apart, with quiet before and after, wake Jarvis.
Speech, music and long noises are too drawn out. A run of gunfire or a loud game has no quiet around it, so it is
ignored, though two lone shots with silence around them could still fool it. That is why the switch is off until
the owner turns it on.
"""
import numpy as np

RATE = 16000
FRAME = 160  # 10 ms
SHORTEST_GAP = .15  # seconds between the two claps
LONGEST_GAP = .65
QUIET_BEFORE = .8  # nothing loud this long before the first clap
QUIET_AFTER = .7  # and none this long after the second
LONGEST_CLAP = .12
MIN_LOUDNESS = .05  # of full scale; below this is never a clap


class ClapDetector:
    def __init__(self):
        self.rest = np.zeros(0, np.float32)
        self.odd = b""  # half a sample left over from the last piece
        self.now = 0.0
        self.floor = .004  # the room's usual loudness, followed slowly
        self.recent = [self.floor] * 5
        self.burst = None  # (start, peak) while a loud burst is going
        self.claps = []  # starts of short sharp bursts
        self.loud = []  # starts of every loud burst, clap-like or not

    def feed(self, pcm):
        """Sound as 16-bit mono bytes. True when a double clap has just been confirmed."""
        pcm = self.odd + pcm
        self.odd = pcm[len(pcm) // 2 * 2:]
        samples = np.concatenate([self.rest, np.frombuffer(pcm[:len(pcm) // 2 * 2], "<i2").astype(np.float32) / 32768])
        whole = len(samples) // FRAME * FRAME
        self.rest = samples[whole:]
        for frame in samples[:whole].reshape(-1, FRAME):
            if self._frame(float(np.sqrt(np.mean(frame * frame)))):
                return True
        return False

    def _frame(self, level):
        self.now += FRAME / RATE
        before = sum(self.recent) / len(self.recent)
        if self.burst is None:
            if level > max(MIN_LOUDNESS, 5 * before, 8 * self.floor):
                self.burst = (self.now, level)
                self.loud.append(self.now)
            else:
                self.floor += (min(level, .05) - self.floor) * .01
        else:
            start, peak = self.burst
            peak = max(peak, level)
            self.burst = (start, peak)
            if level < peak * .35:  # the burst has died away
                if self.now - start <= LONGEST_CLAP:
                    self.claps.append(start)
                self.burst = None
            elif self.now - start > LONGEST_CLAP * 2:  # a sustained noise: not a clap, wait for it to end
                self.claps = [c for c in self.claps if c != start]
        self.recent = [*self.recent[1:], level]
        return self._confirmed()

    def _confirmed(self):
        self.loud = [t for t in self.loud if self.now - t < 3]
        self.claps = [t for t in self.claps if self.now - t < 3]
        if len(self.claps) < 2 or self.burst is not None:
            return False
        first, second = self.claps[-2], self.claps[-1]
        if not SHORTEST_GAP <= second - first <= LONGEST_GAP:
            return False
        if self.now - second < QUIET_AFTER:
            return False
        extra = [t for t in self.loud if t not in (first, second)]
        busy = [t for t in extra if first - QUIET_BEFORE <= t <= self.now]
        self.claps, self.loud = [], []
        return not busy
