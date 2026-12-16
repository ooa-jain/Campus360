#!/bin/sh
# Builds "Away Game". Needs the Lemo-Opuscar library (LIB) with its core and voice packages installed.
#   sh make.sh            everything
#   sh make.sh sound      keep the picture, redo sound, subtitles and the final file
set -e
HERE=$(cd "$(dirname "$0")" && (pwd -W 2>/dev/null || pwd)); export LIB=${LIB:-$HOME/lemo-opuscar} PYTHONUTF8=1 PATH="$HOME/lemo-opuscar/.bin:$PATH"; PY="$LIB/.venv/bin/python"
cd "$LIB"; mkdir -p "$HERE/out"
[ -f "$HERE/voices/l9.wav" ] || "$PY" core/tts/tts.py "$HERE/lines.json" "$HERE/voices"
node core/render/events.mjs "$HERE"
node --input-type=module -e "
import fs from 'fs'; import { pathToFileURL } from 'url'; const H = process.argv[1], S = await import('data:text/javascript;base64,' + fs.readFileSync(H + '/story.js').toString('base64'));
fs.writeFileSync(H + '/out/lines.json', JSON.stringify(S.VO.map(v => [v[0], v[1]]))); fs.writeFileSync(H + '/out/cues.json', JSON.stringify(S.subs(JSON.parse(fs.readFileSync(H + '/voices/dur.json')))));" "$HERE"
"$PY" core/render/srt.py "$HERE/out/cues.json" "$HERE/out/away-game.srt"
[ "$1" = sound ] || node core/render/video.mjs "$HERE" --fps 24 --workers 3 --out "$HERE/out/video.mp4"
"$PY" "$HERE/mix.py"
cd "$HERE/out"
M=$(ffmpeg -hide_banner -nostats -i mix.wav -af loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json -f null - 2>&1); g() { echo "$M" | grep "\"$1\"" | sed 's/.*: "\(.*\)".*/\1/'; }
ffmpeg -y -loglevel error -i video.mp4 -i mix.wav -map 0:v -map 1:a -vf "scale=in_range=pc:out_range=tv:out_color_matrix=bt709,format=yuv420p" -color_range tv -colorspace bt709 -color_primaries bt709 -color_trc bt709 -c:v libx264 -preset slow -crf 26 -tune animation -af "loudnorm=I=-14:TP=-1.5:LRA=11:measured_I=$(g input_i):measured_TP=$(g input_tp):measured_LRA=$(g input_lra):measured_thresh=$(g input_thresh):offset=$(g target_offset):linear=true,aresample=192000,alimiter=limit=0.82:attack=5:release=120:level=disabled:latency=1,aresample=48000" -c:a aac -b:a 224k -movflags +faststart -shortest away-game.mp4
ffmpeg -hide_banner -nostats -i away-game.mp4 -vn -af ebur128=peak=true -f null - 2>&1 | grep -E "^ +(I|LRA|Peak):"; ls -l away-game.mp4
