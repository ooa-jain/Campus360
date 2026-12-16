// Re-makes the walkthrough video:  cd video; npm install; npm run make
// Needs Chrome, MongoDB running, and once:  ..\backend\.venv\Scripts\python -m pip install imageio-ffmpeg
// Edit the words in script.json. It records a separate temporary database, never your own data.
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'

const here = path.dirname(fileURLToPath(import.meta.url))
const tmp = path.join(here, 'tmp')
const out = path.join(here, '..', 'frontend', 'public', 'media')
const backend = path.join(here, '..', 'backend')
const py = path.join(backend, '.venv', 'Scripts', 'python.exe')
const DB = 'eaa_aol_video'
const PORT = 8013
const BASE = `http://localhost:${PORT}`
const sleep = ms => new Promise(r => setTimeout(r, ms))
const ffmpeg = execFileSync(py, ['-c', 'import imageio_ffmpeg as f;print(f.get_ffmpeg_exe())']).toString().trim()
const ff = args => execFileSync(ffmpeg, ['-y', '-loglevel', 'error', ...args], { stdio: 'inherit' })
const dropDb = () => execFileSync(py, ['-c', `from pymongo import MongoClient;MongoClient('mongodb://localhost:27017').drop_database('${DB}')`])

fs.rmSync(tmp, { recursive: true, force: true })
fs.mkdirSync(path.join(tmp, 'f'), { recursive: true })
fs.mkdirSync(out, { recursive: true })

// 1. Narration
const script = JSON.parse(fs.readFileSync(path.join(here, 'script.json'), 'utf8'))
execFileSync('powershell', ['-ExecutionPolicy', 'Bypass', '-File', path.join(here, 'speak.ps1'), '-Out', path.join(tmp, 'a'), '-Rate', '1.1'], { stdio: 'inherit' })
const wavSeconds = f => {
  const b = fs.readFileSync(f)
  return (b.length - 44) / b.readUInt32LE(28)
}
for (const l of script) l.dur = wavSeconds(path.join(tmp, 'a', l.id + '.wav'))

// 2. A throwaway copy of the site
dropDb()
const env = { ...process.env, MONGO_URL: 'mongodb://localhost:27017', MONGO_DB: DB, DEMO_MODE: 'false' }
// Load the made-up people, then run with demo mode off so the video shows the same screens as the real site.
execFileSync(py, ['-c', 'from app.db import ensure_indexes; from app.seed import seed_demo; ensure_indexes(); seed_demo()'], { cwd: backend, env, stdio: 'inherit' })
const people = JSON.parse(execFileSync(py, ['-c', 'import json; from app.db import db; from app.config import settings; print(json.dumps({"pw": settings.demo_password, "email": {u["name"]: u["email"] for u in db.users.find()}}))'], { cwd: backend, env }).toString())
const server = spawn(py, ['-m', 'uvicorn', 'app.main:app', '--app-dir', backend, '--port', String(PORT), '--log-level', 'warning'], {
  env, stdio: 'inherit',
})
let browser
try {
  for (let i = 0; ; i++) {
    if (await fetch(BASE + '/api/health').then(r => r.ok, () => false)) break
    if (i > 60) throw new Error('The site did not start')
    await sleep(500)
  }
  browser = await chromium.launch({ channel: 'chrome', args: ['--force-device-scale-factor=1.5'] })
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 640 }, deviceScaleFactor: 1.5 })
  await ctx.addInitScript(() => {
    const add = () => {
      const c = document.createElement('div')
      c.id = 'vcursor'
      c.innerHTML = '<svg width="30" height="30" viewBox="0 0 24 24"><path d="M4 2l15 11-7 1 4 7-3 1.500-4-7-5 5z" fill="#121c3b" stroke="#fff" stroke-width="1.600"/></svg>'
      c.style.cssText = 'position:fixed;left:0;top:0;z-index:99999;pointer-events:none;transition:transform .65s cubic-bezier(.4,0,.2,1);transform:translate(900px,420px)'
      document.documentElement.append(c)
      const s = document.createElement('style')
      s.textContent = '@keyframes vring{from{transform:scale(.3);opacity:.9}to{transform:scale(1.6);opacity:0}}.vring{position:fixed;width:44px;height:44px;margin:-22px;border-radius:50%;border:3px solid #f58f76;z-index:99998;pointer-events:none;animation:vring .6s forwards}html{scrollbar-width:none}'
      document.head.append(s)
    }
    document.readyState === 'loading' ? addEventListener('DOMContentLoaded', add) : add()
  })
  const page = await ctx.newPage()
  page.on('pageerror', e => console.log('PAGE ERROR', e.message))
  page.setDefaultTimeout(8000)

  // Small helpers that move like a person
  const settle = async loc => {
    await loc.waitFor()
    await loc.evaluate(e => e.scrollIntoView({ behavior: 'smooth', block: 'center' }))
    let last
    for (let i = 0; i < 25; i++) {
      const b = await loc.boundingBox()
      if (last && Math.abs(b.y - last.y) < 0.5) return b
      last = b
      await sleep(110)
    }
    return last
  }
  const point = async loc => {
    await settle(loc)
    // The page can still shift under the cursor (sticky menu, new content), so aim again until it stays put.
    for (let last, i = 0; i < 4; i++) {
      const b = await loc.boundingBox()
      const at = [b.x + Math.min(b.width / 2, 220), b.y + b.height / 2]
      if (last && Math.hypot(at[0] - last[0], at[1] - last[1]) < 2) break
      last = at
      await page.evaluate(([x, y]) => { document.getElementById('vcursor').style.transform = `translate(${x - 5}px,${y - 3}px)` }, at)
      await sleep(700)
    }
    const b = await loc.boundingBox()
    return [b.x + Math.min(b.width / 2, 220), b.y + b.height / 2]
  }
  const click = async loc => {
    const [x, y] = await point(loc)
    await page.evaluate(([x, y]) => {
      const r = document.createElement('div')
      r.className = 'vring'
      r.style.left = x + 'px'
      r.style.top = y + 'px'
      document.documentElement.append(r)
      setTimeout(() => r.remove(), 650)
    }, [x, y])
    await page.mouse.click(x, y)
    await sleep(350)
  }
  const type = async (loc, text) => { await click(loc); await loc.pressSequentially(text, { delay: 28 }) }
  const scrollTo = loc => settle(loc)
  const btn = (name, root = page) => root.getByRole('button', { name }).first()
  const link = name => page.getByRole('link', { name, exact: true }).first()
  const modal = () => page.locator('.modal')
  const closeModal = () => click(page.getByRole('button', { name: 'Close' }))
  const signInAs = async (name, slow) => {
    if (await page.getByRole('button', { name: 'Sign out' }).count()) await click(page.getByRole('button', { name: 'Sign out' }))
    await click(link('Sign in'))
    const who = page.getByLabel('Email or register number'), pw = page.getByLabel('Password')
    if (slow) await type(who, people.email[name])
    else await who.fill(people.email[name])
    await pw.fill(people.pw)
    await click(page.locator('form').getByRole('button', { name: 'Sign in' }))
    await page.getByRole('button', { name: 'Sign out' }).waitFor()
    await sleep(500)
  }
  // Opens a book in the study room, then follows its main button.
  const openBook = async title => {
    const book = page.getByRole('button', { name: new RegExp('^' + title) })
    await book.waitFor()
    await sleep(1800)   // the books fly into place first
    // Books move and overlap, so look for a spot where this one is on top.
    const spot = () => book.evaluate(el => {
      const b = el.getBoundingClientRect()
      for (const fy of [0.5, 0.35, 0.65, 0.2, 0.8]) for (const fx of [0.5, 0.3, 0.7]) {
        const x = b.x + b.width * fx, y = b.y + b.height * fy
        if (document.elementFromPoint(x, y)?.closest('.book') === el) return [x, y]
      }
    })
    const aim = async () => {
      const at = await spot()
      if (at) await page.evaluate(([x, y]) => { document.getElementById('vcursor').style.transform = `translate(${x - 5}px,${y - 3}px)` }, at)
      return at
    }
    await aim()
    await sleep(700)
    const at = await aim()
    if (at) { await page.mouse.move(...at); await sleep(350); await page.mouse.click(...((await aim()) ?? at)) } else await book.press('Enter')
    await page.locator('.panel').waitFor()
    await sleep(2100)
    await click(page.locator('.panel .cta'))
    await page.locator('main.room').waitFor({ state: 'detached' })
    await sleep(600)
  }
  const iso = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10)

  // Load once on another page so fonts and pictures are ready, then record the home page opening with the logo.
  await page.goto(BASE + '/verify', { waitUntil: 'networkidle' })
  await page.evaluate(() => document.fonts.ready)

  // 3. Record
  const frames = []
  const cdp = await ctx.newCDPSession(page)
  cdp.on('Page.screencastFrame', f => {
    const file = path.join(tmp, 'f', String(frames.length).padStart(6, '0') + '.jpg')
    frames.push({ file, t: f.metadata.timestamp })
    fs.writeFileSync(file, Buffer.from(f.data, 'base64'))
    cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {})
  })
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: 1920, maxHeight: 960 })
  await page.goto(BASE, { waitUntil: 'commit' })
  await sleep(250)
  frames.length = 0   // forget the page before it
  await page.waitForFunction(() => document.querySelector('nav path'))
  while (!frames.length) await sleep(20)

  const say = async (id, act) => {
    const l = script.find(x => x.id === id)
    l.at = Date.now() / 1000
    await act?.()
    const left = l.dur * 1000 + 450 - (Date.now() - l.at * 1000)
    if (left > 0) await sleep(left)
    console.log(id.padEnd(9), `voice ${l.dur.toFixed(1)}s`, `scene ${(Date.now() / 1000 - l.at).toFixed(1)}s`)
  }

  const form = page.locator('form').first()
  await say('home1')
  await say('home2', () => scrollTo(page.getByText('Incubation and paid learning roles.')))
  await say('home3', async () => {
    for (const i of [1, 3, 5]) await click(page.locator('.stop').nth(i))
  })
  await say('signin', async () => {
    await page.evaluate(() => scrollTo({ top: 0, behavior: 'smooth' }))
    await sleep(700)
    await signInAs('Student G', true)
  })
  await say('room', () => openBook('Plan an Absence'))
  await say('plan1', async () => {
    await type(form.getByLabel('Event or activity'), 'Inter-university debate')
    await point(form.getByLabel('From'))
    await form.getByLabel('From').fill(iso(6))
    await form.getByLabel('To', { exact: true }).fill(iso(7))
  })
  await say('plan2', async () => {
    await click(form.locator('.opt').nth(1))
    await sleep(600)
  })
  await say('plan3', async () => {
    await type(form.locator('textarea'), 'I will finish LMS module 4 and use peer notes.')
    await click(btn('Send request'))
  })
  await say('plan4', async () => {
    await page.locator('article').first().waitFor()
    await sleep(1500)
    await scrollTo(page.locator('#mine .card').last())
  })
  await say('fac1', async () => {
    await signInAs('Course in-charge B')
    await click(btn(/Notifications/))
    await sleep(1100)
    await page.keyboard.press('Escape')
    await openBook('The Faculty Desk')
  })
  await say('fac2', async () => {
    await click(btn(/Inter-university debate/))
    await type(modal().locator('textarea'), 'Audit one brand using STP and submit a two-page note.')
    await point(modal().getByLabel(/Due date/))
    await modal().getByLabel(/Due date/).fill(iso(12))
    await click(btn('Prescribe plan', modal()))
    await sleep(900)
    await closeModal()
  })
  await say('log1', async () => {
    await signInAs('Student G')
    await openBook('My Plans')
    await click(btn('Log hours', page.locator('article').first()))
    await modal().getByLabel('Hours', { exact: true }).fill('3')
    await type(modal().locator('textarea'), 'Finished the brand audit note.')
    await click(btn('Log hours', modal()))
  })
  await say('log2', async () => {
    await modal().waitFor({ state: 'detached' })
    await click(btn('Send for review'))
    await sleep(900)
  })
  await say('rev', async () => {
    await signInAs('Course in-charge B')
    await openBook('Inter-university debate')
    await type(modal().locator('textarea'), 'Clear positioning. Good use of evidence.')
    await click(btn('Approve', modal()))
    await sleep(900)
    await closeModal()
  })
  await say('po', async () => {
    await signInAs('Student G')
    await openBook('Outcome Report')
    const report = page.locator('#report form')
    await click(report.locator('.opt').nth(1))
    await click(report.locator('.opt').nth(2))
    await type(report.locator('textarea'), 'Led our team and negotiated the final motion.')
    await click(btn('Submit report', report))
    await sleep(700)
  })
  await say('reg1', async () => {
    await signInAs('Course in-charge A')
    await openBook('AoL Register')
    await page.locator('.tick').first().waitFor()
    const empty = page.locator('.tick[aria-pressed=false]')
    for (let i = 0; i < 2; i++) { await click(empty.first()); await sleep(350) }
  })
  await say('reg2', async () => {
    await click(btn('Previous month'))
    await sleep(700)
    await click(btn('Recognise'))
  })
  let code
  await say('letter', async () => {
    await click(btn('Letter of appreciation', modal()))
    await page.locator('.letter').waitFor()
    code = (await page.locator('.letter').innerText()).match(/verify\/(\w+)/)[1]
    await sleep(1500)
    await point(btn(/Print or save/))
  })
  await say('verify', async () => {
    await closeModal()
    await click(link('Verify a letter'))
    await type(page.getByLabel('Letter code'), code)
    await click(btn('Check'))
    await scrollTo(page.locator('.letter'))
  })
  await say('insights', async () => {
    await page.evaluate(() => scrollTo({ top: 0, behavior: 'smooth' }))
    await sleep(500)
    await click(link('Insights'))
    await page.locator('figure').first().waitFor()
    await sleep(1600)
    await scrollTo(page.locator('figure').nth(2))
    await sleep(1400)
    await scrollTo(page.locator('figure').last())
  })
  await say('admin', async () => {
    await page.evaluate(() => scrollTo({ top: 0, behavior: 'smooth' }))
    await sleep(500)
    await signInAs('Office Admin')
    await openBook('People & Courses')
    await click(btn('Paste a class list'))
    await type(modal().locator('textarea'), 'New Student, new.student@example.com, BBA-101, A, IV')
    await sleep(500)
    await closeModal()
    await scrollTo(page.getByRole('heading', { name: /^Courses/ }))
  })
  await say('end', async () => {
    await page.evaluate(() => {
      const d = document.createElement('div')
      d.style.cssText = 'position:fixed;inset:0;z-index:100000;background:#f4f2ec;display:grid;place-content:center;text-align:center;opacity:0;transition:opacity .5s'
      d.innerHTML = '<div class="big" style="font-size:96px;color:#121c3b">Play the match.<br>Keep the marks.</div><p style="margin-top:22px;font-size:22px;color:#55534c">EAA &amp; AoL · Center for Management Studies</p>'
      document.documentElement.append(d)
      requestAnimationFrame(() => requestAnimationFrame(() => { d.style.opacity = 1 }))
    })
    await sleep(1800)
  })
  const endAt = Date.now() / 1000 + 0.8
  await sleep(800)
  await cdp.send('Page.stopScreencast')
  console.log(frames.length, 'frames')

  // 4. Caption strips, drawn by the browser so they use the site's fonts
  const strip = await (await browser.newContext({ viewport: { width: 1920, height: 120 } })).newPage()
  for (const l of script) {
    await strip.setContent(`<link href="https://fonts.googleapis.com/css2?family=Figtree:wght@500;600;700&display=swap" rel="stylesheet">
      <body style="margin:0;height:120px;background:#121c3b;color:#fff;display:flex;align-items:center;gap:34px;padding:0 48px;box-sizing:border-box;font-family:Figtree,sans-serif">
      <b style="flex:none;min-width:210px;color:#f5bd1f;font-weight:700;font-size:25px">${l.label}</b>
      <span style="font-size:31px;line-height:1.3;font-weight:500;text-wrap:balance">${l.text}</span>`, { waitUntil: 'networkidle' })
    await strip.evaluate(() => document.fonts.ready)
    await strip.screenshot({ path: path.join(tmp, l.id + '.png') })
  }

  // 5. Join everything
  const t0 = frames[0].t
  const list = frames.map((f, i) => `file '${f.file.replace(/\\/g, '/')}'\nduration ${Math.max(0.001, (frames[i + 1]?.t ?? endAt) - f.t).toFixed(4)}`)
  fs.writeFileSync(path.join(tmp, 'list.txt'), list.join('\n') + `\nfile '${frames.at(-1).file.replace(/\\/g, '/')}'\n`)
  const n = script.length
  const strips = script.map((l, i) => {
    const from = i ? l.at - t0 : 0
    const to = i < n - 1 ? script[i + 1].at - t0 : 9999
    return `[v${i}][${i + 1}:v]overlay=0:960:enable='gte(t,${from.toFixed(3)})*lt(t,${to.toFixed(3)})'[v${i + 1}]`
  })
  const voice = script.map((l, i) => `[${n + 1 + i}:a]aresample=48000,adelay=${Math.round((l.at - t0) * 1000)}:all=1[a${i}]`)
  const total = (endAt - t0).toFixed(3)
  const filter = [
    '[0:v]fps=30,scale=1920:960:flags=lanczos,pad=1920:1080:0:0:color=0x121c3b,setsar=1[v0]',
    ...strips, ...voice,
    `${script.map((_, i) => `[a${i}]`).join('')}amix=inputs=${n}:normalize=0,loudnorm=I=-16:TP=-1.5,aresample=48000[a]`,
  ].join(';')
  fs.writeFileSync(path.join(tmp, 'filter.txt'), filter)
  const full = path.join(out, 'how-it-works-1080p.mp4')
  const encode = crf => ['-c:v', 'libx264', '-preset', 'slow', '-crf', String(crf), '-pix_fmt', 'yuv420p', '-movflags', '+faststart']
  ff(['-f', 'concat', '-safe', '0', '-i', path.join(tmp, 'list.txt'),
    ...script.flatMap(l => ['-loop', '1', '-framerate', '30', '-i', path.join(tmp, l.id + '.png')]),
    ...script.flatMap(l => ['-i', path.join(tmp, 'a', l.id + '.wav')]),
    '-/filter_complex', path.join(tmp, 'filter.txt'), '-map', `[v${n}]`, '-map', '[a]', '-t', total,
    ...encode(21), '-c:a', 'aac', '-b:a', '128k', full])
  ff(['-i', full, '-vf', 'scale=1280:-2', ...encode(26), '-c:a', 'aac', '-b:a', '96k', path.join(out, 'how-it-works-720p.mp4')])
  ff(['-ss', '9', '-i', full, '-frames:v', '1', '-vf', 'crop=1920:960:0:0,scale=1280:-2', '-q:v', '3', path.join(out, 'how-it-works.jpg')])

  const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
  fs.writeFileSync(path.join(out, 'how-it-works-transcript.txt'), '﻿' + ['EAA & AoL portal: how it works', '', ...script.map(l => `${clock(l.at - t0)}  [${l.label}] ${l.text}`), ''].join('\r\n'))
  fs.writeFileSync(path.join(here, '..', 'frontend', 'src', 'lib', 'video.json'), JSON.stringify({
    seconds: Math.round(total), full: fs.statSync(full).size, small: fs.statSync(path.join(out, 'how-it-works-720p.mp4')).size,
    lines: script.map(l => ({ at: +(l.at - t0).toFixed(1), label: l.label, text: l.text })),
  }, null, 1))
  console.log('done', clock(total))
} finally {
  await browser?.close()
  server.kill()
  await sleep(800)
  dropDb()
}
