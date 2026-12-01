"""KOBA Rivals sound effects and background music, made from scratch (no samples, nothing downloaded, free to use).

    python3 scripts/make-sounds.py   -> assets/sounds/*.mp3   (needs numpy and ffmpeg)

Every sound is built from simple synth parts: oscillators, envelopes, a low-pass filter and a small reverb.
"""
import os, subprocess, tempfile, wave
import numpy as np

SR = 44100
OUT = os.path.join(os.path.dirname(__file__), "..", "assets", "sounds")
rng = np.random.default_rng(3)

def t(sec): return np.arange(int(sec * SR)) / SR
def hz(note):  # MIDI note -> Hz
    return 440.0 * 2 ** ((note - 69) / 12)

def env(n, a=0.005, d=0.1, s=0.6, r=0.2, length=None):
    """ADSR envelope over n samples (r = release at the end)."""
    a_, d_, r_ = int(a * SR), int(d * SR), int(r * SR)
    e = np.full(n, s, float)
    a_ = min(a_, n); e[:a_] = np.linspace(0, 1, a_, endpoint=False) if a_ else e[:a_]
    d_end = min(n, a_ + d_); e[a_:d_end] = np.linspace(1, s, d_end - a_, endpoint=False)
    if r_: e[-r_:] *= np.linspace(1, 0, r_)
    return e

def osc(freq, sec, kind="sine", detune=0.0):
    x = t(sec)
    f = freq * (1 + detune)
    ph = 2 * np.pi * np.cumsum(np.full(len(x), f) if np.isscalar(f) else f) / SR
    if kind == "sine": return np.sin(ph)
    if kind == "tri": return 2 / np.pi * np.arcsin(np.sin(ph))
    if kind == "saw":  # band-limited by adding harmonics
        out = np.zeros(len(x)); k = 1
        while k * (freq if np.isscalar(freq) else np.max(freq)) < SR / 2.5 and k < 30:
            out += np.sin(ph * k) / k; k += 1
        return out * 0.6
    if kind == "square":
        out = np.zeros(len(x)); k = 1
        while k * freq < SR / 2.5 and k < 25:
            out += np.sin(ph * k) / k; k += 2
        return out * 0.8
    raise ValueError(kind)

def lowpass(x, cutoff):
    a = np.exp(-2 * np.pi * cutoff / SR); y = np.zeros_like(x); prev = 0.0
    for i, v in enumerate(x):
        prev = (1 - a) * v + a * prev; y[i] = prev
    return y

def reverb(x, mix=0.25, room=0.55):
    out = x.copy()
    for delay, gain in [(0.0297, room), (0.0371, room * 0.95), (0.0411, room * 0.9), (0.0437, room * 0.85)]:
        d = int(delay * SR); buf = np.zeros(len(x) + d * 12)
        buf[: len(x)] = x
        for i in range(d, len(buf)):
            buf[i] += buf[i - d] * gain * 0.5
        out = out + buf[: len(x)] * mix / 4
    return out

def place(track, sound, at):
    i = int(at * SR); end = min(len(track), i + len(sound)); track[i:end] += sound[: end - i]

def note(n, sec, kind="tri", a=0.004, d=0.08, s=0.5, r=0.12, vol=1.0, detune=0.0):
    x = osc(hz(n), sec, kind, detune)
    return x * env(len(x), a, d, s, r) * vol

def save(name, x, peak=0.85, tail=0.0):
    if tail: x = np.concatenate([x, np.zeros(int(tail * SR))])
    x = x / (np.max(np.abs(x)) + 1e-9) * peak
    fade = min(len(x), int(0.004 * SR)); x[-fade:] *= np.linspace(1, 0, fade)
    pcm = (x * 32767).astype(np.int16)
    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as f:
        path = f.name
    with wave.open(path, "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())
    out = os.path.join(OUT, f"{name}.mp3")
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", path, "-codec:a", "libmp3lame", "-b:a", "128k", out], check=True)
    os.remove(path)
    print(name, f"{len(x) / SR:.2f}s", os.path.getsize(out) // 1024, "KB")

os.makedirs(OUT, exist_ok=True)

# Tap: a soft rounded pop for buttons.
x = t(0.07); pop = np.sin(2 * np.pi * (900 - 5000 * x) * x) * np.exp(-x * 60)
save("tap", pop, peak=0.6)

# Tick: the wheel's peg hitting the pointer, short and woody.
x = t(0.05); click = (np.sin(2 * np.pi * 1800 * x) * 0.6 + rng.normal(0, 1, len(x)) * 0.4) * np.exp(-x * 140)
save("tick", lowpass(click, 5000), peak=0.7)

# Spin start: a rising whoosh.
x = t(0.6); noise = rng.normal(0, 1, len(x))
sweep = np.zeros(len(x)); prev = 0.0
for i, v in enumerate(noise):  # filter that opens up as it rises
    c = 400 + 4000 * (i / len(x)) ** 1.5; a = np.exp(-2 * np.pi * c / SR); prev = (1 - a) * v + a * prev; sweep[i] = prev
save("spin", sweep * np.sin(np.pi * np.linspace(0, 1, len(x))) ** 1.5, peak=0.55)

# Win: a quick bright arpeggio with a sparkle on top.
tr = np.zeros(int(1.2 * SR))
for i, n in enumerate([72, 76, 79, 84]):
    place(tr, note(n, 0.35, "tri", vol=0.9) + note(n + 12, 0.35, "sine", vol=0.25), i * 0.085)
for i in range(6):
    place(tr, note(96 + (i % 3) * 3, 0.12, "sine", r=0.1, vol=0.25), 0.36 + i * 0.05)
save("win", reverb(tr, 0.3))

# Big win: a short fanfare (rising run, then a held major chord) with shimmer.
tr = np.zeros(int(2.4 * SR))
for i, n in enumerate([67, 71, 74, 79]):
    place(tr, note(n, 0.16, "square", vol=0.45) + note(n, 0.16, "tri", vol=0.5), i * 0.09)
for n in [72, 76, 79, 84]:
    place(tr, lowpass(note(n, 1.5, "saw", a=0.01, d=0.3, s=0.7, r=0.8, vol=0.35, detune=0.003), 3500), 0.4)
    place(tr, note(n, 1.5, "tri", a=0.01, d=0.3, s=0.6, r=0.8, vol=0.4), 0.4)
for i in range(14):
    place(tr, note(91 + int(rng.integers(0, 4)) * 2, 0.15, "sine", vol=0.18), 0.45 + i * 0.07)
save("big-win", reverb(tr, 0.35))

# Lose: a two-step "womp womp" sliding down.
tr = np.zeros(int(1.3 * SR))
for i, (a, b) in enumerate([(62, 60), (59, 55)]):
    x = t(0.45); f = hz(a) * (hz(b) / hz(a)) ** (x / x[-1])
    s = np.sin(2 * np.pi * np.cumsum(f) / SR) + 0.4 * np.sin(4 * np.pi * np.cumsum(f) / SR)
    place(tr, lowpass(s * env(len(x), 0.01, 0.1, 0.7, 0.2), 1800) * 0.8, i * 0.42)
save("lose", reverb(tr, 0.2))

# Claim: a coin pickup, two quick high notes.
tr = np.zeros(int(0.5 * SR))
place(tr, note(83, 0.08, "square", vol=0.5, r=0.03), 0)
place(tr, note(88, 0.35, "square", vol=0.5, d=0.05, s=0.4, r=0.25), 0.07)
save("claim", reverb(lowpass(tr, 6000), 0.2))

# Match: "it's a match" - a fast upward sweep into a bright chord.
tr = np.zeros(int(1.8 * SR))
x = t(0.35); f = 300 * (1600 / 300) ** (x / x[-1]); sw = np.sin(2 * np.pi * np.cumsum(f) / SR) * env(len(x), 0.01, 0.1, 0.8, 0.1) * 0.35
place(tr, sw, 0)
for n in [69, 73, 76, 81]:
    place(tr, note(n, 1.2, "tri", a=0.005, d=0.2, s=0.5, r=0.7, vol=0.5) + note(n, 1.2, "saw", a=0.005, d=0.2, s=0.3, r=0.7, vol=0.12), 0.3)
save("match", reverb(lowpass(tr, 7000), 0.35))

# Message: a soft two-tone bubble.
tr = np.zeros(int(0.35 * SR))
place(tr, note(79, 0.12, "sine", r=0.08, vol=0.8), 0)
place(tr, note(86, 0.18, "sine", r=0.14, vol=0.7), 0.07)
save("message", reverb(tr, 0.15), peak=0.6)

# Streak: a warm rising "level up" for check-ins and badges.
tr = np.zeros(int(1.4 * SR))
for i, n in enumerate([60, 64, 67, 72, 76]):
    place(tr, note(n, 0.5, "tri", vol=0.6) + note(n - 12, 0.5, "sine", vol=0.3), i * 0.07)
save("streak", reverb(tr, 0.3))

# Background music: a calm 32-second loop (120 BPM, 16 bars): soft pads, a plucked arpeggio, light drums.
BEAT = 0.5; BARS = 16; LEN = BARS * 4 * BEAT
mus = np.zeros(int(LEN * SR) + int(2 * SR))
chords = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]]  # Am F C G
for bar in range(BARS):
    ch = chords[bar % 4]; start = bar * 4 * BEAT
    for n in ch:
        pad = osc(hz(n), 4 * BEAT + 0.6, "saw", 0.002) + osc(hz(n), 4 * BEAT + 0.6, "saw", -0.002)
        pad = lowpass(pad, 900) * env(len(pad), 0.4, 0.5, 0.8, 0.7) * 0.12
        place(mus, pad, start)
    place(mus, note(ch[0] - 12, 4 * BEAT, "sine", a=0.02, d=0.3, s=0.7, r=0.3, vol=0.35), start)
    pattern = [0, 1, 2, 1, 0, 2, 1, 2]
    for k, idx in enumerate(pattern):
        n = ch[idx] + 12 + (12 if bar % 8 >= 4 and k % 4 == 3 else 0)
        place(mus, lowpass(note(n, 0.3, "tri", a=0.003, d=0.12, s=0.2, r=0.15, vol=0.22), 3000), start + k * BEAT / 2)
    for beat in range(4):
        bt = start + beat * BEAT
        if beat in (0, 2):  # soft kick
            x = t(0.25); kick = np.sin(2 * np.pi * (50 + 90 * np.exp(-x * 30)) * x) * np.exp(-x * 14) * 0.45
            place(mus, kick, bt)
        else:  # light snare / clap
            x = t(0.18); snare = lowpass(rng.normal(0, 1, len(x)), 4000) * np.exp(-x * 26) * 0.12
            place(mus, snare, bt)
        x = t(0.05); hat = rng.normal(0, 1, len(x)) * np.exp(-x * 90) * 0.04
        place(mus, hat - lowpass(hat, 6000), bt + BEAT / 2)
mus = reverb(mus, 0.3, 0.6)
# Wrap the reverb tail onto the start so the loop is seamless.
loop = mus[: int(LEN * SR)].copy(); tail = mus[int(LEN * SR):]; loop[: len(tail)] += tail
save("music", loop, peak=0.6)
