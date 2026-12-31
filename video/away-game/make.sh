#!/bin/sh
# Builds "Away Game", a silent film with its subtitles in the picture. Needs the Lemo-Opuscar library (LIB) with its core and voice packages installed.
#   sh make.sh            everything
#   sh make.sh final      keep the picture, redo the subtitles file and the final film
set -e
HERE=$(cd "$(dirname "$0")" && (pwd -W 2>/dev/null || pwd)); export LIB=${LIB:-$HOME/lemo-opuscar} PYTHONUTF8=1 PATH="$HOME/lemo-opuscar/.bin:$PATH"; PY="$LIB/.venv/bin/python"
cd "$LIB"; mkdir -p "$HERE/out"
[ -f "$HERE/voices/l9.wav" ] || "$PY" core/tts/tts.py "$HERE/lines.json" "$HERE/voices"
node core/render/events.mjs "$HERE"
node --input-type=module -e "
import fs from 'fs'; import { pathToFileURL } from 'url'; const H = process.argv[1], S = await import('data:text/javascript;base64,' + fs.readFileSync(H + '/story.js').toString('base64'));
fs.writeFileSync(H + '/out/lines.json', JSON.stringify(S.VO.map(v => [v[0], v[1]]))); fs.writeFileSync(H + '/out/cues.json', JSON.stringify(S.subs(JSON.parse(fs.readFileSync(H + '/voices/dur.json')))));" "$HERE"
"$PY" core/render/srt.py "$HERE/out/cues.json" "$HERE/out/away-game.srt"
[ "$1" = final ] || node core/render/video.mjs "$HERE" --fps 24 --workers 3 --out "$HERE/out/video.mp4"
cd "$HERE/out"
ffmpeg -y -loglevel error -i video.mp4 -map 0:v -vf "scale=in_range=pc:out_range=tv:out_color_matrix=bt709,format=yuv420p" -color_range tv -colorspace bt709 -color_primaries bt709 -color_trc bt709 -c:v libx264 -preset slow -crf 26 -tune animation -an -movflags +faststart -shortest away-game.mp4
ls -l away-game.mp4
