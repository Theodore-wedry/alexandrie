import numpy as np
from scipy.signal import butter, sosfilt, fftconvolve
from scipy.io import wavfile
SR = 44100
BPM = 128
B = 60 / BPM
BAR = 4 * B
NB = 30
N = int((NB * BAR + 2.5) * SR)
rng = np.random.default_rng(11)
SW = 0.09  # swing on 16ths

def bt(bar, beat=0.0):
    # swing odd 16ths
    q = beat * 4
    if abs(q - round(q)) < 1e-6 and int(round(q)) % 2 == 1:
        beat += SW * B / 4 * 4 / 4
    return bar * BAR + beat * B
def buf(): return np.zeros(N)
def idx(t): return int(round(t * SR))
def add(dst, sig, t, g=1.0):
    i = idx(t)
    if i >= N or i < 0: return
    n = min(len(sig), N - i); dst[i:i + n] += sig[:n] * g
def lp(x, f, o=2): return sosfilt(butter(o, min(f, 20000), 'low', fs=SR, output='sos'), x)
def hp(x, f, o=2): return sosfilt(butter(o, f, 'high', fs=SR, output='sos'), x)
def bp(x, lo, hi, o=2): return sosfilt(butter(o, [lo, hi], 'band', fs=SR, output='sos'), x)
def nf(n): return 440 * 2 ** ((n - 69) / 12)
def tt(T): return np.arange(int(T * SR)) / SR
def saw(f, T, ph=0.0):
    t = tt(T); return 2 * ((t * f + ph) % 1) - 1

# ---------------- drums
def kick(h=1.0):
    t = tt(.55); f = 46 + 130 * np.exp(-t * 34)
    s = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 6)
    click = hp(rng.standard_normal(len(t)), 3000) * np.exp(-t * 350) * .4
    return np.tanh((s + click) * 2.0 * h) * .95
def clap():
    t = tt(.5); n = bp(rng.standard_normal(len(t)), 900, 4000); env = np.zeros(len(t))
    for d in (0, .009, .019, .028): env += (t >= d) * np.exp(-np.clip(t - d, 0, None) * (200 if d < .025 else 18))
    return n * env * .6
def snare():
    t = tt(.3); n = bp(rng.standard_normal(len(t)), 1500, 8000) * np.exp(-t * 24)
    return (n + np.sin(2 * np.pi * 200 * t) * np.exp(-t * 35) * .5) * .5
def hat(o=False):
    t = tt(.35 if o else .05); n = hp(rng.standard_normal(len(t)), 7500, 4)
    return n * np.exp(-t * (12 if o else 80)) * (.24 if o else .2)
def shaker():
    t = tt(.07); n = bp(rng.standard_normal(len(t)), 5000, 12000)
    return n * np.minimum(1, t / .01) * np.exp(-t * 60) * .12
def rim():
    t = tt(.08); return (np.sin(2 * np.pi * 820 * t) + bp(rng.standard_normal(len(t)), 2000, 6000) * .6) * np.exp(-t * 70) * .25
def impact():
    t = tt(3.2); f = 30 + 70 * np.exp(-t * 4.5)
    boom = np.tanh(np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 1.4) * 1.8) * .95
    return boom + hp(rng.standard_normal(len(t)), 3500) * np.exp(-t * 2) * .28
def revcrash(T=1.8):
    t = tt(T); n = hp(rng.standard_normal(len(t)), 3000) * np.exp(-t * 2.2) * .4
    return n[::-1]
def subdrop():
    t = tt(1.6); f = 70 * np.exp(-t * 1.3) + 28
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 1.2) * .8

# ---------------- synths
def supersaw(notes, T, cutoff=3000, att=.005, rel=.1, det=.2, voices=7):
    t = tt(T); s = np.zeros(len(t))
    for n in notes:
        for d in np.linspace(-det, det, voices): s += saw(nf(n) * 2 ** (d / 12), T, rng.random())[:len(t)]
    s /= len(notes) * voices
    env = np.minimum(1, t / att) * np.clip((T - t) / rel, 0, 1)
    return lp(s * env, cutoff)
def lead(n, T, cutoff=5200):
    t = tt(T); f = nf(n) * (1 + .03 * np.exp(-t * 40))
    ph = np.cumsum(f) / SR
    s = np.zeros(len(t))
    for d in (-.12, -.04, .04, .12): s += 2 * ((ph * 2 ** (d / 12) + rng.random()) % 1) - 1
    s = s / 4 * .7 + np.sign(np.sin(2 * np.pi * ph * .5)) * .2
    env = np.minimum(1, t / .004) * (0.55 + .45 * np.exp(-t * 6)) * np.clip((T - t) / .04, 0, 1)
    return lp(s * env, cutoff)
def pluck(n, T=.25, cutoff=3000):
    t = tt(T); s = saw(nf(n), T) * .6 + np.sign(np.sin(2 * np.pi * nf(n) * t)) * .4
    return lp(s * np.exp(-t * 14), cutoff) * .5
def vox(n, T, vowel='a'):
    # formant "vocal chop"
    t = tt(T); f = nf(n); src = saw(f, T) + .3 * saw(f * 1.004, T)
    F = {'a': [(800, 1.0), (1150, .5), (2900, .25)], 'o': [(450, 1.0), (800, .4), (2830, .15)], 'e': [(400, 1.0), (2000, .45), (2600, .2)]}[vowel]
    out = np.zeros(len(t))
    for fc, g in F: out += bp(src, fc * .92, fc * 1.08, 2) * g
    env = np.minimum(1, t / .01) * np.clip((T - t) / .05, 0, 1)
    vib = 1 + .004 * np.sin(2 * np.pi * 5.5 * t)
    return np.tanh(out * env * 3 * vib) * .5
def bassnote(n, T, cutoff, glide_from=None):
    t = tt(T); f0 = nf(n)
    f = f0 if glide_from is None else nf(glide_from) + (f0 - nf(glide_from)) * (1 - np.exp(-t * 30))
    ph = np.cumsum(np.ones(len(t)) * f) / SR if np.isscalar(f) else np.cumsum(f) / SR
    s = lp(2 * (ph % 1) - 1, cutoff); sub = np.sin(2 * np.pi * ph * .5) * .95
    env = np.minimum(1, t / .003) * np.exp(-t * 2.8) * np.clip((T - t) / .02, 0, 1)
    return np.tanh((s * .6 + sub) * env * 1.5)

ROOTS = [45, 41, 48, 43]
CHORDS = [[57, 60, 64], [53, 57, 60], [55, 60, 64], [55, 59, 62]]
# hook: (beat, note, len) per chord — catchy syncopated motif
HOOK = [
    [(0, 76, .5), (.75, 74, .25), (1, 72, .5), (1.5, 74, .5), (2.25, 76, .5), (3, 79, .25), (3.5, 76, .5)],
    [(0, 77, .5), (.75, 76, .25), (1, 72, .5), (1.5, 69, .5), (2.25, 72, .5), (3, 74, .25), (3.5, 72, .5)],
    [(0, 76, .5), (.75, 74, .25), (1, 72, .5), (1.5, 74, .5), (2.25, 76, .5), (3, 79, .5), (3.5, 81, .5)],
    [(0, 79, .75), (.75, 78, .25), (1, 74, .5), (1.5, 71, .5), (2.25, 74, .5), (3, 76, .25), (3.5, 74, .5)],
]
VOXP = [(.5, 69, 'a'), (1.5, 72, 'o'), (2.5, 76, 'a'), (3.25, 74, 'e')]

D, BS, KY, PD, LD, VX, FX = (buf() for _ in range(7))
kicks = []

# section map
def sec(b):
    if b < 2: return 'cold'
    if b < 4: return 'twist'
    if b < 12: return 'groove'
    if b < 14: return 'break'
    if b < 18: return 'drop'
    if b < 22: return 'groove2'
    if b < 25: return 'drop2'
    if b < 26: return 'gap'
    if b < 28: return 'final'
    return 'end'

for b in range(NB):
    s = sec(b); ch = CHORDS[b % 4]; root = ROOTS[b % 4]
    # pads
    if s in ('cold', 'break', 'end', 'twist', 'groove', 'groove2', 'final', 'drop', 'drop2'):
        g = {'cold': .45, 'break': .45, 'end': .5}.get(s, .16)
        add(PD, supersaw([n - 12 for n in ch] + ch, BAR + .25, cutoff=1100 if s in ('cold', 'break') else 1800, att=.3, rel=.35, det=.14), bt(b), g)
    # kick
    if s in ('twist', 'groove', 'drop', 'groove2', 'drop2', 'final'):
        for k in range(4):
            if s == 'twist' and b == 3 and k >= 2: continue
            add(D, kick(1.05 if 'drop' in s or s == 'final' else .95), bt(b, k)); kicks.append(bt(b, k))
    if s == 'cold' and b == 1:
        for k in range(4): add(D, lp(kick(.7), 300), bt(b, k), .8)
    if s == 'break' and b == 13:
        for k in range(3): pass
    # claps / snare
    if s in ('groove', 'drop', 'groove2', 'drop2', 'final'):
        for k in (1, 3): add(D, clap(), bt(b, k))
    # hats + shaker + rim
    if s in ('groove', 'drop', 'groove2', 'drop2', 'final', 'twist'):
        for q in range(16):
            tq = bt(b, q / 4)
            if q % 4 == 2: add(D, hat(True), tq, .9)
            elif q % 2 == 1 and s != 'twist': add(D, hat(), tq, .8)
            if s != 'twist': add(D, shaker(), tq, .7 + .3 * (q % 2))
        if s in ('groove2', 'drop', 'drop2', 'final'):
            for q in (3, 6, 11, 14): add(D, rim(), bt(b, q / 4), .8)
    # bass
    if s in ('groove', 'drop', 'groove2', 'drop2', 'final', 'twist'):
        cut = 900 if s == 'twist' else 1500 if s in ('groove',) else 2800
        if 'drop' in s or s == 'final':
            pat = [(0, 0), (.5, 0), (.75, 12), (1.5, 0), (2, 0), (2.5, 0), (2.75, 12), (3.5, 7)]
        else:
            pat = [(.5, 0), (1.5, 0), (2.5, 0), (3.5, 0), (3.75, 12)]
        for p, iv in pat:
            if s == 'twist' and b == 3 and p >= 2: continue
            add(BS, bassnote(root + iv, B * .42, cut, glide_from=(root if iv == 12 else None)), bt(b, p), .8)
    # arp plucks
    if s in ('groove', 'groove2', 'break', 'final', 'drop2'):
        a = ch + [ch[0] + 12]
        for q in range(16):
            n = a[[0, 2, 1, 3, 2, 0, 3, 1][q % 8]] + 12
            add(KY, pluck(n, .2, 2200 if s == 'break' else 3200), bt(b, q / 4), .22)
    # HOOK lead
    if s in ('cold', 'drop', 'drop2', 'final', 'break', 'groove2'):
        cut = {'cold': 900, 'break': 1600, 'groove2': 2600}.get(s, 6000)
        g = {'cold': .35, 'break': .35, 'groove2': .22}.get(s, .42)
        for (p, n, L) in HOOK[b % 4]:
            add(LD, lead(n, L * B, cut), bt(b, p), g)
    # vocal chops in drops
    if s in ('drop', 'drop2', 'final'):
        for (p, n, v) in VOXP:
            nn = n + {0: 0, 1: -4, 2: -2, 3: -2}[b % 4]
            add(VX, vox(nn, B * .4, v), bt(b, p), .5)
    # stabs in drops
    if s in ('drop', 'drop2', 'final'):
        for p in (0, .75, 1.5, 2.5, 3.25):
            add(KY, supersaw(ch + [ch[0] + 12], B * .35, cutoff=5000, rel=.06), bt(b, p), .35)

# snare roll in break (bars 12-13), fill bar 21 & 24
for b in (12, 13):
    div = 4 if b == 12 else 8
    steps = 16 if b == 12 else 24
    for q in range(steps): add(D, snare(), bt(b, q / div), .2 + .7 * ((b - 12) * 16 + q) / 40)
for q in range(8): add(D, snare(), bt(21, 2 + q / 4), .3 + .07 * q)
for q in range(8): add(D, snare(), bt(24, 2 + q / 4), .3 + .07 * q)
# fx
for b in (4, 14): add(FX, revcrash(1.6), bt(b) - 1.6, 1.0)
for b in (14, 22, 26): add(FX, impact(), bt(b), .85); add(FX, subdrop(), bt(b), .7)
add(FX, impact(), bt(28), .9)
# riser over break
T = 2 * BAR; t = tt(T); nz = rng.standard_normal(len(t)); out = np.zeros(len(t)); blk = 1024
for i in range(0, len(t), blk):
    fc = 400 * (25 ** (i / len(t))); seg = nz[max(0, i - 2048):i + blk]
    out[i:i + blk] = bp(seg, fc * .7, min(fc * 1.4, 18000))[-len(nz[i:i + blk]):]
gate = t < T - B
add(FX, out * (t / T) ** 2 * .4 * gate, bt(12))
add(FX, np.sin(2 * np.pi * np.cumsum(220 * 8 ** (t / T)) / SR) * (t / T) ** 3 * .1 * gate, bt(12))

# sidechain
side = np.ones(N); du = tt(.32); duck = 1 - .8 * np.exp(-du * 10)
for k in kicks:
    i = idx(k); n = min(len(duck), N - i); side[i:i + n] = np.minimum(side[i:i + n], duck[:n])
# delay on lead (dotted 8th) + reverb
def delay(x, d, fb=.35, mix=.3):
    y = x.copy(); dn = int(d * SR)
    for k in range(1, 5): y[dn * k:] += x[:-dn * k] * (fb ** k) * mix
    return y
LD = delay(LD, B * .75)
ir_t = tt(2.4); ir = lp(rng.standard_normal(len(ir_t)) * np.exp(-ir_t * 2.6), 7000); ir /= np.sqrt(np.sum(ir ** 2))
def verb(x, m): return fftconvolve(x, ir)[:N] * m

music = BS * side * .85 + KY * side * .7 + PD * side * .75 + LD * side * .8 + VX * side * .6
wet = verb(KY * .4 + PD * .5 + LD * .6 + VX * .5 + D * .06, .28)
mix = D + music + FX + wet
mix = hp(mix, 25)

# filter automation
def automate(x, t0, t1, kind, f0, f1):
    i0, i1 = idx(t0), idx(t1); y = x.copy(); zi = None; blk = 512
    for i in range(i0, i1, blk):
        u = (i - i0) / max(1, i1 - i0); fc = f0 * (f1 / f0) ** u
        sos = butter(2, fc, kind, fs=SR, output='sos')
        if zi is None: zi = np.zeros((sos.shape[0], 2))
        seg, zi = sosfilt(sos, x[i:i + blk], zi=zi); y[i:i + blk] = seg
    return y
mix = automate(mix, bt(0), bt(2), 'low', 700, 2500)
mix = automate(mix, bt(12), bt(13, 3), 'high', 30, 700)

# tape stop at bar 3 beat 2 -> bar 4
def tapestop(x, t0, t1):
    i0, i1 = idx(t0), idx(t1); L = i1 - i0; y = x.copy()
    dur = int(.45 * SR); pos = float(i0); seg = np.zeros(L)
    for k in range(L):
        r = max(0.0, 1 - k / dur)
        if r <= 0: break
        j = int(pos); seg[k] = x[j] if j < N else 0; pos += r
    y[i0:i1] = seg; return y
mix = tapestop(mix, bt(3, 2), bt(4) - .02)
# gap bar 25: silence except reverse crash already in FX → rebuild gap
g0, g1 = idx(bt(25)), idx(bt(26))
fade = np.zeros(g1 - g0); fl = int(.25 * SR); fade[:fl] = np.linspace(1, 0, fl) ** 2
mix[g0:g1] *= fade
mix[idx(bt(13, 3)):idx(bt(14)) - 200] *= 0.05
rc = np.zeros(N); add(rc, revcrash(1.5), bt(26) - 1.5, .9); mix[g0:g1] += rc[g0:g1]
L = mix + np.roll(KY * side + LD * side * .6 + PD * side, 330) * .18
R = mix + np.roll(KY * side + LD * side * .6 + PD * side, -330) * .18
st = np.stack([L, R], 1)
st = np.tanh(st * 1.3) / np.tanh(1.3)
st /= np.max(np.abs(st)) / .95
fo = idx(NB * BAR - .3); st[fo:] *= np.linspace(1, 0, N - fo)[:, None] ** 1.5
wavfile.write('music2.wav', SR, (st * 32767).astype(np.int16))
print('ok', NB * BAR)
