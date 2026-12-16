"""Soundtrack for "Away Game": an original toy-box score, paper sound effects and the narration. Writes out/mix.wav."""
import json, os, sys
import numpy as np, soundfile as sf, soxr
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, os.path.join(os.environ['LIB'], 'core', 'audio'))
from sfx import SR, t_, env_exp, bp, lp, hp, noise, norm, add, whoosh, thump, creak, ding, compress, limit
E = json.load(open(f'{HERE}/events.json')); DUR = E['dur']; N = int(DUR * SR); rng = np.random.default_rng(4)
V = json.load(open(f'{HERE}/out/lines.json'))          # [[id, start]] from the film's own timeline
mus, fx, vo = (np.zeros((N, 2)) for _ in range(3))
hz = lambda m: 440 * 2 ** ((m - 69) / 12)

# ---- instruments ----
def box(m, v=1.0, d=1.8):
    f, t = hz(m), t_(d); return v * sum(a * np.sin(2 * np.pi * f * k * t) * np.exp(-t / tau) for k, a, tau in [(1, 1, .55), (2.0, .22, .4), (3.01, .3, .16), (5.43, .12, .07)] if f * k < 18000) * np.minimum(1, t / .0015)
def pizz(m, v=1.0, d=.7):
    f, n = hz(m), int(d * SR); P = int(SR / f); b = lp(rng.standard_normal(P * 4), 3200)[-P:]; b -= b.mean(); out = np.zeros(n)
    for i in range(0, n, P): k = min(P, n - i); out[i:i + k] = b[:k]; b = .5 * (b + np.roll(b, 1)) * .986
    return v * norm(out) * np.exp(-t_(d)[:n] / .22)
def bass(m, v=1.0, d=.9):
    t, f = t_(d), hz(m); return v * (np.sin(2 * np.pi * f * t) + .45 * np.sin(4 * np.pi * f * t) + .2 * np.sin(6 * np.pi * f * t)) * np.exp(-t / .3) * np.minimum(1, t / .006)
def reed(m, d, v=1.0):
    t, f = t_(d), hz(m) ; ph = 2 * np.pi * f * t + .012 * f / 100 * np.sin(2 * np.pi * 5 * t) * np.minimum(1, t / .4); x = sum(a * np.sin(k * ph) for k, a in [(1, 1), (3, .32), (5, .12), (2, .06)]); return v * x * np.minimum(1, t / .05) * np.minimum(1, (d - t) / .12)
def brush(v=1.0): return v * norm(hp(noise(.09), 5000) * env_exp(.09, .022))

CH = {'C': [60, 64, 67], 'F': [60, 65, 69], 'G': [59, 62, 67], 'Am': [60, 64, 69], 'Dm': [62, 65, 69], 'Em': [59, 64, 67]}; LO = {'C': 48, 'F': 53, 'G': 55, 'Am': 57, 'Dm': 50, 'Em': 52}
def section(t0, beat, chords, mel=(), drive=0, boxv=.5, pz=.5, bs=.6):
    """chords: one per two beats; mel: (beat, midi, beats)"""
    for i, c in enumerate(chords):
        b0 = t0 + i * 2 * beat; add(mus, bass(LO[c]), b0, bs)
        if drive: add(mus, bass(LO[c] + 7 if i % 2 else LO[c]), b0 + beat, bs * .7)
        for k, n in enumerate([0, 2, 1, 2]): add(mus, box(CH[c][n] + 12), b0 + k * beat / 2, boxv * (.8 if k else 1), [-.35, .3, 0, .35][k])
        for k in (1, 3) if not drive else (0, 1, 2, 3): [add(mus, pizz(n), b0 + k * beat / 2 + j * .006, pz * .5, .25 - .25 * j) for j, n in enumerate(CH[c])]
        if drive: [add(mus, brush(), b0 + k * beat / 2, .16 if k % 2 else .08, .2) for k in range(4)]
    for b, m, l in mel: add(mus, reed(m, l * beat * .95), t0 + b * beat, .16, -.12); add(mus, box(m + 12), t0 + b * beat, .28, .1)

for i, n in enumerate([72, 76, 79, 84]): add(mus, box(n), .45 + i * .34, .5, -.3 + i * .2)                       # the cover
section(2.0, .5312, ['C', 'C', 'F', 'C', 'Am', 'Dm', 'Am', 'G'], [(0, 79, 1), (1, 76, 1), (2, 79, 1), (3, 84, 1.8), (10, 81, 1), (11, 77, 1), (12, 76, 1.5), (14, 74, 1.8)])
section(10.45, .6, ['F', 'C', 'Dm', 'Am', 'F', 'G', 'C', 'F', 'Am', 'Dm', 'G', 'C'], [(1, 77, 1), (2, 79, 1), (3, 76, 2), (9, 74, 1), (10, 77, 1), (20, 79, 1), (21, 81, 1), (22, 84, 1.9)], boxv=.42, pz=.42)
section(24.85, .53, ['C', 'C', 'F', 'G', 'G'], [(0, 79, .5), (.5, 79, .5), (1, 84, 1), (4, 81, .5), (4.5, 81, .5), (5, 84, 1)], drive=1, boxv=.4, pz=.62, bs=.75)
add(mus, reed(91, 1.4, .5), 30.2, .1)                                                                            # held breath while the ball is in the air
section(31.6, .55, ['C', 'F', 'C'], [(0, 84, .5), (.5, 86, .5), (1, 88, 1.4), (3, 86, .5), (3.5, 88, .5), (4, 91, 1)], drive=1, boxv=.5, pz=.65, bs=.8)
section(34.62, .5, ['Am', 'Am', 'F', 'F', 'C', 'G', 'C'], [(0, 76, 2), (2, 72, 2), (4, 69, 2.5)], boxv=.4, pz=.22, bs=.5)
section(41.95, .6175, ['C', 'F', 'G', 'C', 'Am', 'F', 'G', 'C', 'F', 'C'], [(0, 79, 1), (1, 81, 1), (11, 77, 1), (12, 79, 1), (13, 83, .9), (14, 84, 1.5), (16, 88, 1), (17, 86, 1), (18, 84, 1.9)], boxv=.45, pz=.45)
for i, n in enumerate([67, 72, 76, 79]): add(mus, box(n + 12), 56.6 + i * .2, .4, -.3 + i * .2)
for n in (60, 64, 67, 72, 84): add(mus, box(n, d=3.4), 57.4, .42); add(mus, pizz(n), 57.4, .3)
add(mus, bass(48, d=2.4), 57.4, .7); [add(mus, box(n, d=2.6), 59.3 + i * .16, .32, .1 * i) for i, n in enumerate([84, 88, 91, 96])]

# ---- sound effects, each placed on its picture event ----
paper = lambda d, lo=900, hi=6000: bp(noise(d), lo, hi) * np.sin(np.pi * t_(d) / d) ** 1.5 * (.6 + .4 * np.repeat(rng.random(int(d * SR) // 300 + 1), 300)[:int(round(d * SR))])
def psnap(): d = .2; t = t_(d); return norm(.7 * np.sin(2 * np.pi * (180 * t + 900 * t * t)) * env_exp(d, .035) + .5 * norm(paper(d)) * env_exp(d, .05))
def swoosh_net(): return norm(bp(noise(.34), 1800, 8000) * np.sin(np.pi * t_(.34) / .34) ** 2)
def cheer():
    d = 2.2; t = t_(d); x = sum(bp(noise(d), f, f * 1.35) * (.5 + .5 * np.sin(2 * np.pi * r * t + p)) for f, r, p in [(480, 3.1, 0), (760, 4.3, 1), (1150, 3.7, 2), (1700, 5.1, 3)]); return norm(x * np.minimum(1, t / .12) * np.exp(-t / .75))
def pen(): d = .2; return norm(bp(noise(d), 1500, 5000) * (np.sin(np.pi * t_(d) / d) ** .7) * (.5 + .5 * np.sin(2 * np.pi * 17 * t_(d))))
for e in E['ev']:
    t, k, v, p = e['t'], e['type'], e.get('v', 1), max(-.7, min(.7, e.get('p', 0))); i = e.get('i', 0)
    if k == 'creak': add(fx, creak(), t, .16); add(fx, norm(paper(1.2, 400, 3000)), t + .1, .14)
    elif k == 'thump': add(fx, thump(1, 78), t, .75 * v); add(fx, norm(paper(.16)), t, .2 * v)
    elif k == 'page': add(fx, norm(paper(.85)), t, .4, .1); add(fx, psnap(), t + .8, .2)
    elif k == 'pop': add(fx, psnap(), t, .34 * v, p)
    elif k in ('pen', 'write'): add(fx, pen(), t, .22); k == 'pen' and add(fx, box(84 + 2 * i, d=.6), t, .12)
    elif k == 'stamp': add(fx, thump(1, 120), t, .42); add(fx, norm(hp(noise(.04), 1500) * env_exp(.04, .008)), t, .22)
    elif k == 'slide': add(fx, norm(paper(.7, 1200, 5000)), t, .24)
    elif k == 'bounce': add(fx, thump(1, 105), t, .36, -.2)
    elif k == 'step': add(fx, norm(bp(noise(.05), 900, 4000) * env_exp(.05, .009)), t, .1, -.2)
    elif k in ('whoosh', 'hop'): add(fx, whoosh(.38), t, .2); k == 'hop' and add(fx, norm(np.sin(2 * np.pi * (320 * t_(.22) + 1300 * t_(.22) ** 2)) * env_exp(.22, .08)), t, .13)
    elif k == 'swish': add(fx, swoosh_net(), t - .04, .5, .3)
    elif k == 'cheer': add(fx, cheer(), t, .3); add(fx, np.roll(cheer(), 900), t, .16, .5)
    elif k == 'bell': add(fx, box([72, 74, 76, 79, 81, 84][i] + 12), t, .34, .3)
    elif k == 'tick': add(fx, thump(1, 130), t, .4); add(fx, box([76, 79, 81, 84][i] + 12), t, .42, -.3 + .2 * i)
    elif k == 'shine': [add(fx, box(n), t + j * .055, .2, -.4 + .2 * j) for j, n in enumerate([84, 88, 91, 96, 100])]
    elif k == 'fold': [add(fx, psnap(), t + j * .07, .16, .3 - .15 * j) for j in range(5)]
add(fx, lp(noise(DUR), 420) * .004, 0, 1)                                                                          # quiet room

# ---- voice, with the music dipping under it ----
talk = np.zeros(N)
for i, t in V:
    x, sr = sf.read(f'{HERE}/voices/{i}.wav'); x = x if x.ndim == 1 else x.mean(1); x = soxr.resample(x, sr, SR); x = compress(hp(x, 85), .16, 3); x *= .115 / np.sqrt(np.mean(x[np.abs(x) > .01] ** 2)); add(vo, x, t, 1.0)
    a, b = int(t * SR), int(t * SR) + len(x); talk[max(0, a - int(.12 * SR)):b + int(.1 * SR)] = 1
def room(x, d=.5, g=.12):                                                                                         # a small wooden room for the toys
    from scipy.signal import fftconvolve
    return np.stack([x[:, c] + g * fftconvolve(x[:, c], (lambda r: r / np.sqrt((r ** 2).sum()))(lp(noise(d), 5000) * env_exp(d, .13)))[:N] for c in (0, 1)], 1)
k = int(.16 * SR); duck = 1 - .56 * np.convolve(talk, np.hanning(k) / np.hanning(k).sum(), 'same')
mus, fx = room(mus), room(fx, .35, .09); rms = lambda x: np.sqrt(np.mean(x ** 2)); mus *= .062 / rms(mus)
mix = mus * duck[:, None] + fx * .6 * (1 - .25 * (1 - duck) / .56)[:, None] + vo; mix[-int(.5 * SR):] *= np.linspace(1, 0, int(.5 * SR))[:, None]
mix = np.stack([limit(mix[:, c], .9) for c in (0, 1)], 1); sf.write(f'{HERE}/out/mix.wav', mix, SR, subtype='PCM_24')
m = talk > 0; db = lambda x: 20 * np.log10(rms(x) + 1e-9); print(f'under speech: voice {db(vo[m]):.1f} dB, music {db((mus * duck[:, None])[m]):.1f} dB, effects {db(fx[m] * .6):.1f} dB')
