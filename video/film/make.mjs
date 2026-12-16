// Re-makes "Keep the marks":  cd video; npm install; node film/make.mjs
//   node film/make.mjs --draft            quick half-size version in video/film/tmp
//   node film/make.mjs --at 1,9.5,21      stills of single moments
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, '..', '..'), tmp = path.join(here, 'tmp')
const py = path.join(root, 'backend', '.venv', 'Scripts', 'python.exe')
const ffmpeg = execFileSync(py, ['-c', 'import imageio_ffmpeg as f;print(f.get_ffmpeg_exe())']).toString().trim()
const arg = n => { const i = process.argv.indexOf(n); return i < 0 ? null : process.argv[i + 1] ?? '' }
const draft = arg('--draft') !== null, at = arg('--at')
const LENGTH = 29, fps = draft ? 15 : 30, scale = draft || at ? 0.5 : 1, samples = draft ? 1 : at ? 2 : 8
fs.mkdirSync(tmp, { recursive: true })

const browser = await chromium.launch({ channel: 'chrome' })
const page = await browser.newPage()
page.on('pageerror', e => console.log('PAGE ERROR', e.message))
await page.setContent('<link href="https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@62..125,100..900&family=Figtree:wght@400;600&display=block" rel="stylesheet"><p style="font:900 40px Archivo;font-stretch:125%">KEEP THE MARKS 7</p><p style="font:600 20px Figtree">EAA</p>', { waitUntil: 'networkidle' })
await page.evaluate(() => document.fonts.ready)
await page.addScriptTag({ path: path.join(here, 'film.js') })
await page.evaluate(s => setup(s), scale)
const shot = async t => Buffer.from((await page.evaluate(([t, f, s]) => frame(t, f, s), [t, fps, samples])).split(',')[1], 'base64')

if (at) {
  for (const f of fs.readdirSync(tmp)) if (f.startsWith('at-')) fs.unlinkSync(path.join(tmp, f))
  const times = at.split(',').map(Number)
  for (const [i, t] of times.entries()) fs.writeFileSync(path.join(tmp, `at-${String(i).padStart(2, '0')}.jpg`), await shot(t))
  const cols = Math.min(4, times.length)
  execFileSync(ffmpeg, ['-y', '-loglevel', 'error', '-i', path.join(tmp, 'at-%02d.jpg'), '-frames:v', '1', '-vf', `scale=${times.length > 4 ? 560 : 900}:-1,tile=${cols}x${Math.ceil(times.length / cols)}:padding=4`, path.join(tmp, 'sheet.png')])
} else {
  const { score } = await import('./score.mjs')
  const wav = path.join(tmp, 'score.wav')
  fs.writeFileSync(wav, score(LENGTH))
  const target = draft ? path.join(tmp, 'draft.mp4') : path.join(root, 'frontend', 'public', 'media', 'keep-the-marks.mp4')
  const enc = spawn(ffmpeg, ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(fps), '-i', '-', '-i', wav,
    '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-c:v', 'libx264', '-preset', 'slow', '-crf', '25', '-tune', 'animation', '-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
    '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', '-t', String(LENGTH), target], { stdio: ['pipe', 'inherit', 'inherit'] })
  const started = Date.now()
  for (let i = 0; i < LENGTH * fps; i++) if (!enc.stdin.write(await shot(i / fps))) await new Promise(r => enc.stdin.once('drain', r))
  enc.stdin.end()
  const code = await new Promise(r => enc.on('close', r))
  if (code) throw new Error('ffmpeg failed')
  if (!draft) execFileSync(ffmpeg, ['-y', '-loglevel', 'error', '-ss', '16.42', '-i', target, '-frames:v', '1', '-vf', 'scale=1280:-1', '-q:v', '4', target.replace('.mp4', '.jpg')])
  console.log('saved', target, `${((Date.now() - started) / 1000).toFixed(0)}s`)
}
await browser.close()
