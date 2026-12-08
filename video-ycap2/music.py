import numpy as np
from scipy.signal import butter, sosfilt, fftconvolve
SR = 44100
BPM = 126
B = 60 / BPM
BAR = 4 * B
NB = 26
DUR = NB * BAR + 2.0
N = int(DUR * SR)
rng = np.random.default_rng(7)

def buf(): return np.zeros(N)
def idx(t): return int(round(t * SR))
def add(dst, sig, t, g=1.0):
    i = idx(t)
    if i >= N: return
    n = min(len(sig), N - i)
    dst[i:i + n] += sig[:n] * g
def lp(x, f, o=2): return sosfilt(butter(o, f, 'low', fs=SR, output='sos'), x)
def hp(x, f, o=2): return sosfilt(butter(o, f, 'high', fs=SR, output='sos'), x)
def bp(x, lo, hi, o=2): return sosfilt(butter(o, [lo, hi], 'band', fs=SR, output='sos'), x)
def nfreq(n): return 440 * 2 ** ((n - 69) / 12)
def saw(f, T, ph=0):
    t = np.arange(int(T * SR)) / SR
    return 2 * ((t * f + ph) % 1) - 1

# ---------------- drums
def kick(hard=1.0):
    T = .5; t = np.arange(int(T * SR)) / SR
    f = 48 + 110 * np.exp(-t * 32)
    ph = 2 * np.pi * np.cumsum(f) / SR
    s = np.sin(ph) * np.exp(-t * 6.5)
    click = hp(rng.standard_normal(len(t)), 2500) * np.exp(-t * 300) * .35
    return np.tanh((s + click) * 1.8 * hard) * .95
def clap():
    T = .45; t = np.arange(int(T * SR)) / SR
    n = bp(rng.standard_normal(len(t)), 900, 3200)
    env = np.zeros(len(t))
    for d in (0, .011, .022):
        env += (t >= d) * np.exp(-np.clip(t - d, 0, None) * (180 if d < .02 else 22))
    return n * env * .55
def hat(open_=False):
    T = .3 if open_ else .06; t = np.arange(int(T * SR)) / SR
    n = hp(rng.standard_normal(len(t)), 7000, 4)
    return n * np.exp(-t * (14 if open_ else 70)) * (.22 if open_ else .18)
def snare():
    T = .25; t = np.arange(int(T * SR)) / SR
    n = bp(rng.standard_normal(len(t)), 1500, 7000) * np.exp(-t * 28)
    tone = np.sin(2 * np.pi * 190 * t) * np.exp(-t * 40) * .5
    return (n + tone) * .45
def impact():
    T = 3.0; t = np.arange(int(T * SR)) / SR
    f = 32 + 60 * np.exp(-t * 5)
    boom = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 1.6)
    crash = hp(rng.standard_normal(len(t)), 4000) * np.exp(-t * 2.2) * .25
    return np.tanh(boom * 1.6) * .9 + crash

# ---------------- synths
def supersaw(notes, T, cutoff=3000, att=.005, rel=.12, detune=.18):
    t = np.arange(int(T * SR)) / SR
    s = np.zeros(len(t))
    for n in notes:
        f = nfreq(n)
        for d in np.linspace(-detune, detune, 5):
            s += saw(f * 2 ** (d / 12), T, rng.random())[:len(t)]
    s /= (len(notes) * 5)
    env = np.minimum(1, t / att) * np.where(t > T - rel, np.clip((T - t) / rel, 0, 1), 1)
    return lp(s * env, cutoff)
def pluck(n, T=.22, cutoff=2600):
    t = np.arange(int(T * SR)) / SR
    s = saw(nfreq(n), T) * .6 + np.sign(np.sin(2 * np.pi * nfreq(n) * t)) * .4
    return lp(s * np.exp(-t * 16), cutoff) * .5
def bassnote(n, T, cutoff):
    t = np.arange(int(T * SR)) / SR
    s = saw(nfreq(n), T)
    s = lp(s, cutoff, 2)
    sub = np.sin(2 * np.pi * nfreq(n - 12) * t) * .9
    env = np.minimum(1, t / .004) * np.exp(-t * 3.5) * np.clip((T - t) / .02, 0, 1)
    return np.tanh((s * .55 + sub) * env * 1.3)

# Am F C G  (bass roots / chords)
ROOTS = [45, 41, 48, 43]            # A2 F2 C3 G2
CHORDS = [[57, 60, 64, 69], [53, 57, 60, 65], [55, 60, 64, 67], [55, 59, 62, 67]]
ARP = [[69, 72, 76, 81], [65, 69, 72, 77], [67, 72, 76, 79], [67, 71, 74, 79]]

drums, bass, keys, pads, fx = buf(), buf(), buf(), buf(), buf()
kicks = []

def bt(bar, beat=0): return bar * BAR + beat * B

# --- PAD throughout (lowpassed, swells)
for b in range(NB):
    ch = CHORDS[b % 4]
    sec = 'intro' if b < 2 else 'build' if 10 <= b < 14 else 'out' if b >= 22 else 'main'
    g = {'intro': .5, 'main': .22, 'build': .3, 'out': .45}[sec]
    cut = {'intro': 900, 'main': 1400, 'build': 1800, 'out': 1200}[sec]
    p = supersaw([n - 12 for n in ch] + ch[:2], BAR + .3, cutoff=cut, att=.35, rel=.4, detune=.12)
    add(pads, p, bt(b), g)

# --- intro heartbeat (bar 1)
for k in range(4):
    add(drums, lp(kick(.7), 400), bt(1, k), .7)

# --- main kick bars 2..13 (except last beat of 13), drop 14..23
for b in range(2, 24):
    for k in range(4):
        if b == 13 and k == 3: continue
        if b == 13 and k >= 2: pass
        add(drums, kick(1.0 if b >= 14 else .9), bt(b, k), 1.0)
        kicks.append(bt(b, k))
# hats
for b in range(2, 24):
    if b == 13: continue
    for s in range(16):
        t = bt(b, s / 4)
        if s % 4 == 2: add(drums, hat(True), t, 1.0 if b >= 6 else .6)
        elif b >= 6 and s % 2 == 1: add(drums, hat(), t, .9)
        elif b >= 14: add(drums, hat(), t, .5)
# claps
for b in range(6, 24):
    if b == 13: continue
    for k in (1, 3): add(drums, clap(), bt(b, k), 1.0)
# snare roll bars 12-13
for b in (12, 13):
    div = 4 if b == 12 else 8
    for s in range(div * 4 if b == 12 else div * 3):
        t = bt(b, s / div)
        g = .25 + .75 * ((b - 12) * 4 + s / div) / 7
        add(drums, snare(), t, g * .8)
# fill bar 21
for s in range(8): add(drums, snare(), bt(21, 2 + s / 4), .3 + .08 * s)
# impacts
for b in (14, 22): add(fx, impact(), bt(b), .8)
add(fx, impact(), bt(24), .9)

# --- bass: offbeat rolling 8ths
for b in range(2, 24):
    if b == 13: continue
    root = ROOTS[b % 4]
    if b < 6: cut = 250 + (b - 2) / 4 * 900
    elif b < 10: cut = 1200
    elif b < 14: cut = 1200 + (b - 10) / 3 * 1500
    else: cut = 2600
    pattern = [.5, 1.5, 2.5, 3.5] if b < 14 else [.5, 1.5, 1.75, 2.5, 3.5, 3.75]
    for p_ in pattern:
        n = root + (12 if (b >= 14 and p_ in (1.75, 3.75)) else 0)
        add(bass, bassnote(n, B * .45, cut), bt(b, p_), .75)

# --- arp 16ths from bar 6
for b in range(6, 24):
    if b == 13: continue
    a = ARP[b % 4]
    cut = 1800 if b < 10 else 1800 + (b - 10) * 500 if b < 14 else 3500
    for s in range(16):
        n = a[[0, 1, 2, 3, 2, 1, 3, 0][s % 8]] + (12 if b >= 14 and s % 8 == 6 else 0)
        add(keys, pluck(n, .2, cut), bt(b, s / 4), .28 if b < 14 else .32)
# --- drop stabs (syncopated) 14..23
STAB = [0, .75, 1.5, 2.5, 3.25]
for b in range(14, 24):
    ch = CHORDS[b % 4]
    for p_ in STAB:
        add(keys, supersaw(ch + [ch[0] + 12], B * .42, cutoff=4200, rel=.08), bt(b, p_), .55)

# --- riser bars 10-14 (noise sweep) + pitch riser
T = 4 * BAR; t = np.arange(int(T * SR)) / SR
noise = rng.standard_normal(len(t))
out = np.zeros(len(t)); blk = 1024
for i in range(0, len(t), blk):
    fc = 300 * (30 ** (i / len(t)))
    seg = noise[max(0, i - 2048):i + blk]
    out[i:i + blk] = bp(seg, fc * .7, min(fc * 1.4, 18000))[-len(noise[i:i + blk]):]
out *= (t / T) ** 2 * .35
gap = (t < T - B)
add(fx, out * gap, bt(10))
f = 200 * (8 ** (t / T)); pr = np.sin(2 * np.pi * np.cumsum(f) / SR) * (t / T) ** 3 * .12 * gap
add(fx, pr, bt(10))

# ---------------- sidechain
side = np.ones(N)
tt = np.arange(int(.35 * SR)) / SR
duck = 1 - .75 * np.exp(-tt * 9) * np.minimum(1, tt / .003 + .2)
for k in kicks:
    i = idx(k); n = min(len(duck), N - i)
    side[i:i + n] = np.minimum(side[i:i + n], duck[:n])

# ---------------- reverb send
ir_t = np.arange(int(2.2 * SR)) / SR
ir = rng.standard_normal(len(ir_t)) * np.exp(-ir_t * 3)
ir = lp(ir, 6000)
def verb(x, mix): return fftconvolve(x, ir)[:N] * mix / np.sqrt(np.sum(ir ** 2))

music = (bass * side * .9 + keys * side * .75 + pads * side * .8)
wet = verb(keys * .5 + pads * .6 + drums * .08, .22)
mix = drums * 1.0 + music + fx + wet
mix = hp(mix, 28)
# master filter automation: bars 2-6 lowpass opening, bars 10-14 highpass rising (tension)
def automate(x, t0, t1, kind, f0, f1):
    i0, i1 = idx(t0), idx(t1); blk = 512; y = x.copy()
    from scipy.signal import sosfilt_zi
    zi = None
    for i in range(i0, i1, blk):
        u = (i - i0) / (i1 - i0); fc = f0 * (f1 / f0) ** u
        sos = butter(2, fc, kind, fs=SR, output='sos')
        if zi is None: zi = np.zeros((sos.shape[0], 2))
        seg, zi = sosfilt(sos, x[i:i + blk], zi=zi)
        y[i:i + blk] = seg
    return y
mix = automate(mix, bt(2), bt(6), 'low', 500, 16000)
mix = automate(mix, bt(10), bt(13, 3), 'high', 30, 900)
# stereo widening via short delay on keys/pads
L = mix + np.roll(keys * side + pads * side, 300) * .15
R = mix + np.roll(keys * side + pads * side, -300) * .15
st = np.stack([L, R], 1)
st = np.tanh(st * 1.15) / np.tanh(1.15)
st /= np.max(np.abs(st)) / 0.93
# fade out end
fo = idx(NB * BAR - .5); st[fo:] *= np.linspace(1, 0, N - fo)[:, None] ** 1.5
from scipy.io import wavfile
wavfile.write('music.wav', SR, (st * 32767).astype(np.int16))
print('ok', DUR, len(kicks))
