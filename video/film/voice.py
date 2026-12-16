"""Adds the commentator to "Keep the marks". Run after make.mjs, with the Lemo-Opuscar Python (see README).
Takes the music-only film beside this file, dips the music under each line and writes the voiced film for the site."""
import json, os, subprocess, sys
import numpy as np, soundfile as sf, soxr
HERE = os.path.dirname(os.path.abspath(__file__)); LIB = os.environ['LIB']; sys.path.insert(0, f'{LIB}/core/audio')
from sfx import SR, hp, compress, limit
MEDIA = f'{HERE}/../../frontend/public/media'; BASE = f'{HERE}/keep-the-marks-music.mp4'; ff = lambda *a: subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', *a], check=True)
L = json.load(open(f'{HERE}/lines.json', encoding='utf-8')); tmp = f'{HERE}/voices/mix.wav'
ff('-i', BASE, '-vn', '-ar', str(SR), '-ac', '2', tmp); m, _ = sf.read(tmp); N = len(m); talk, vo = np.zeros(N), np.zeros(N); ref = np.sqrt(np.mean(m ** 2))
cues = []
for l in L:
    x, sr = sf.read(f"{HERE}/voices/{l['id']}.wav"); x = soxr.resample(x, sr, SR); x = compress(hp(x, 90), .16, 3); x *= ref * 1.5 / np.sqrt(np.mean(x[np.abs(x) > .01] ** 2))
    s = int(l['at'] * SR); vo[s:s + len(x)] += x; talk[s - int(.08 * SR):s + len(x) + int(.08 * SR)] = 1; end = l['at'] + len(x) / SR; cues.append({'t0': l['at'], 't1': round(end + .5, 2), 'text': l['show']}); print(l['id'], l['at'], round(end, 2))
k = np.hanning(int(.12 * SR)); duck = 1 - .62 * np.convolve(talk, k / k.sum(), 'same'); out = m * duck[:, None] + vo[:, None]
sf.write(tmp, np.stack([limit(out[:, c], .84) for c in (0, 1)], 1), SR, subtype='PCM_24'); json.dump(cues, open(f'{HERE}/voices/cues.json', 'w'))
ff('-i', BASE, '-i', tmp, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-af', 'volume=3dB,aresample=192000,alimiter=limit=0.82:attack=5:release=100:level=disabled:latency=1,aresample=48000', '-c:a', 'aac', '-b:a', '224k', '-movflags', '+faststart', f'{MEDIA}/keep-the-marks.mp4'); os.remove(tmp)
