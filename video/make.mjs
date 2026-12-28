// Re-makes the walkthrough video:  cd video; npm install; npm run make
// Edit the words in script.json. It records made-up people kept in memory, never your own data. Needs:
//   ffmpeg, and Chrome (or PLAYWRIGHT_CHROME = the path of a Chromium)
//   backend/.venv (or PY = a Python with the backend requirements), and a fresh `npm run build` in frontend
//   the Lemo-Opuscar library with its voice, in ~/lemo-opuscar (or LIB = its folder)
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'

const here = path.dirname(fileURLToPath(import.meta.url))
const tmp = path.join(here, 'tmp')
const out = path.join(here, '..', 'frontend', 'public', 'media')
const venv = dir => [path.join(dir, '.venv', 'bin', 'python'), path.join(dir, '.venv', 'Scripts', 'python.exe')].find(fs.existsSync)
const lib = process.env.LIB || path.join(os.homedir(), 'lemo-opuscar')
const py = process.env.PY || venv(path.join(here, '..', 'backend'))
const PORT = 8013
const BASE = `http://localhost:${PORT}`
const sleep = ms => new Promise(r => setTimeout(r, ms))
const ff = args => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...args], { stdio: 'inherit' })

fs.rmSync(tmp, { recursive: true, force: true })
fs.mkdirSync(path.join(tmp, 'f'), { recursive: true })
fs.mkdirSync(out, { recursive: true })

// 1. Narration
const script = JSON.parse(fs.readFileSync(path.join(here, 'script.json'), 'utf8'))
const spoken = path.join(tmp, 'spoken.json')
fs.writeFileSync(spoken, JSON.stringify(script.map(l => ({ id: l.id, text: l.speak ?? l.text, voice: 'bf_emma', speed: 0.95, lang: 'en-gb' }))))
execFileSync(venv(lib), [path.join(lib, 'core', 'tts', 'tts.py'), spoken, path.join(tmp, 'a')], { stdio: 'inherit', cwd: lib })
const wavSeconds = f => {
  const b = fs.readFileSync(f)
  return (b.length - 44) / b.readUInt32LE(28)
}
for (const l of script) l.dur = wavSeconds(path.join(tmp, 'a', l.id + '.wav'))

// 2. A throwaway copy of the site
const server = spawn(py, [path.join(here, 'server.py'), String(PORT)], { stdio: 'inherit' })
let browser
try {
  for (let i = 0; ; i++) {
    if (await fetch(BASE + '/api/health').then(r => r.ok, () => false)) break
    if (i > 60) throw new Error('The site did not start')
    await sleep(500)
  }
  browser = await chromium.launch({ ...(process.env.PLAYWRIGHT_CHROME ? { executablePath: process.env.PLAYWRIGHT_CHROME } : { channel: 'chrome' }), args: ['--force-device-scale-factor=1.5'] })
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
  const email = name => ({ G: 'student.g', A: 'faculty.a', B: 'faculty.b', n: 'admin' })[name.at(-1)] + '@example.com'
  const signInAs = async (name, slow) => {
    if (await page.getByRole('button', { name: 'Sign out' }).count()) await click(page.getByRole('button', { name: 'Sign out' }))
    await click(link('Sign in'))
    const who = page.getByLabel('Email or register number'), pw = page.getByLabel('Password')
    if (slow) await type(who, email(name))
    else await who.fill(email(name))
    await pw.fill('sample-pass-2026')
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

  // Load once on another page so fonts and pictures are ready, then record the home page opening with the logo.
  await page.goto(BASE + '/verify', { waitUntil: 'networkidle' })
  await page.evaluate(() => document.fonts.ready)

  // 3. Record
  const frames = []
  let paused = false, skipped = 0   // the recording leaves out signing in again and again
  const cdp = await ctx.newCDPSession(page)
  cdp.on('Page.screencastFrame', f => {
    cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {})
    if (paused) return
    const file = path.join(tmp, 'f', String(frames.length).padStart(6, '0') + '.jpg')
    frames.push({ file, t: f.metadata.timestamp - skipped })
    fs.writeFileSync(file, Buffer.from(f.data, 'base64'))
  })
  const record = () => cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: 1920, maxHeight: 960 })
  await record()
  await page.goto(BASE, { waitUntil: 'commit' })
  await sleep(250)
  frames.length = 0   // forget the page before it
  await page.waitForFunction(() => document.querySelector('nav path'))
  while (!frames.length) await sleep(20)

  /** Continue as someone else, on another page, without showing the sign-in. */
  const swap = async (name, url) => {
    const from = Date.now() / 1000
    paused = true
    await cdp.send('Page.stopScreencast')
    const res = await ctx.request.post(BASE + '/api/auth/login', { data: { identifier: email(name), password: 'sample-pass-2026' } })
    if (!res.ok()) throw new Error(`Could not sign in ${name}: ${await res.text()}`)
    await page.goto(BASE + url, { waitUntil: 'networkidle' })
    await sleep(url === '/room' ? 1500 : 300)
    skipped += Date.now() / 1000 - from
    paused = false
    await record()
  }
  const now = () => Date.now() / 1000 - skipped
  const say = async (id, act) => {
    const l = script.find(x => x.id === id)
    l.at = now()
    await act?.()
    const left = l.dur * 1000 + 450 - (now() - l.at) * 1000
    if (left > 0) await sleep(left)
    console.log(id.padEnd(9), `voice ${l.dur.toFixed(1)}s`, `scene ${(now() - l.at).toFixed(1)}s`)
  }

  const card = () => page.locator('article', { hasText: 'Annual management fest' }).first()
  const top = async () => { await page.evaluate(() => scrollTo({ top: 0, behavior: 'smooth' })); await sleep(600) }
  await say('home1')
  await say('home2', async () => {
    await scrollTo(page.locator('.stop').first())
    for (const i of [3, 5]) await click(page.locator('.stop').nth(i))
  })
  await say('signin', async () => { await top(); await signInAs('Student G', true) })
  await say('room', async () => {
    await page.locator('.book').first().waitFor()
    await sleep(3200)
    await point(page.getByRole('link', { name: 'Student G' }))
    await sleep(500)
    await openBook('Student Events')
  })
  await say('events', async () => {
    await sleep(2600)
    await point(page.getByRole('link', { name: 'Sports', exact: true }))
    await click(link('Fest'))
  })
  await say('pick', async () => {
    await sleep(500)
    await point(btn(/My event is not here/))
    await sleep(500)
    await click(btn(/Annual management fest/))
  })
  await say('classes', async () => {
    await click(page.locator('.opt', { hasText: 'Marketing Strategy' }).locator('label'))
    await sleep(700)
    await click(btn('Send to my teachers'))
  })
  await say('plans', async () => { await page.waitForURL('**/plans'); await card().waitFor(); await sleep(900); await point(card().getByText('Waiting for teacher')) })
  await swap('Course in-charge B', '/room')
  await say('fac1', async () => {
    await sleep(400)
    await click(btn(/Notifications/))
    await sleep(1300)
    await page.keyboard.press('Escape')
    await openBook('The Faculty Desk')
  })
  await say('fac2', async () => {
    await click(btn(/Annual management fest/))
    await type(modal().locator('textarea'), 'Audit one brand using STP\nWrite a one-page positioning note')
    await point(modal().getByLabel(/Student submits by/))
    await sleep(500)
    await click(btn('Approve and send', modal()))
    await sleep(900)
    await closeModal()
  })
  await swap('Student G', '/room')
  await say('bell', async () => {
    await sleep(400)
    await click(btn(/Notifications/))
    await sleep(900)
    await click(page.locator('button', { hasText: /Annual management fest/ }).first())
    await page.waitForURL('**/plans')
    await sleep(900)
  })
  await say('lib1', async () => {
    await click(card().getByRole('link', { name: 'Do the activities' }))
    await page.locator('.spread').waitFor()
    await sleep(900)
    await scrollTo(page.locator('.spread'))
    await sleep(1500)
    await point(page.locator('.spread .left ul').first())
  })
  await say('lib2', async () => {
    for (const hours of ['2', '1.5']) {
      await click(btn('Done', page.locator('.spread')))
      await modal().getByLabel('Hours it took').fill(hours)
      await click(btn('Mark as done', modal()))
      await modal().waitFor({ state: 'detached' })
      await sleep(300)
    }
  })
  await say('submit', async () => { await click(btn('Submit to my teacher')); await sleep(1500) })
  await swap('Course in-charge B', '/faculty')
  await say('rev', async () => {
    await sleep(500)
    await click(btn(/Annual management fest/))
    await type(modal().locator('textarea'), 'Clear positioning. Well done.')
    await click(btn('Work is complete', modal()))
    await sleep(700)
    await closeModal()
  })
  await swap('Student G', '/library')
  await say('calc', async () => {
    await sleep(2500)
    await click(page.locator('.tome').first())
    await page.locator('.spread').waitFor()
    await sleep(1200)
  })
  await say('po', async () => {
    await click(btn('Write what I learned'))
    await click(modal().locator('.opt').nth(1))
    await click(modal().locator('.opt').nth(2))
    await type(modal().locator('textarea'), 'Led our team and pitched the brand to the judges.')
    await click(btn('Save', modal()))
    await sleep(700)
  })
  await swap('Course in-charge A', '/register')
  await say('reg1', async () => {
    await page.locator('.tick').first().waitFor()
    const empty = page.locator('.tick[aria-pressed=false]')
    for (let i = 0; i < 2; i++) { await click(empty.first()); await sleep(350) }
  })
  await say('reg2', async () => {
    await click(btn('Previous month'))
    await sleep(700)
    await click(btn('Recognise'))
  })
  await say('letter', async () => {
    await click(btn('Letter of appreciation', modal()))
    await page.locator('.letter').waitFor()
    await sleep(2200)
    await point(btn(/Print or save/))
    await sleep(1200)
    await closeModal()
  })
  await say('insights', async () => {
    await top()
    await click(link('Insights'))
    await page.locator('figure').first().waitFor()
    await sleep(1500)
    await scrollTo(page.locator('figure').last())
  })
  await swap('Office Admin', '/admin')
  await say('admin', async () => {
    await sleep(1800)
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
  const endAt = now() + 0.8
  await sleep(800)
  await cdp.send('Page.stopScreencast')
  console.log(frames.length, 'frames')

  // 4. Caption strips, drawn by the browser so they use the site's fonts
  const strip = await (await browser.newContext({ viewport: { width: 1920, height: 120 } })).newPage()
  await strip.goto(BASE + '/verify', { waitUntil: 'networkidle' })   // for the site's fonts
  for (const l of script) {
    await strip.evaluate(html => { document.body.innerHTML = html }, `<div style="width:1920px;height:120px;background:#121c3b;color:#fff;display:flex;align-items:center;gap:34px;padding:0 48px;box-sizing:border-box;font-family:Figtree,sans-serif">
      <b style="flex:none;min-width:210px;color:#f5bd1f;font-weight:700;font-size:25px">${l.label}</b>
      <span style="font-size:31px;line-height:1.3;font-weight:500;text-wrap:balance">${l.text}</span></div>`)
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
  const full = path.join(out, 'how-it-works-1080p.mp4')
  const encode = crf => ['-c:v', 'libx264', '-preset', 'slow', '-crf', String(crf), '-pix_fmt', 'yuv420p', '-movflags', '+faststart']
  ff(['-f', 'concat', '-safe', '0', '-i', path.join(tmp, 'list.txt'),
    ...script.flatMap(l => ['-loop', '1', '-framerate', '30', '-i', path.join(tmp, l.id + '.png')]),
    ...script.flatMap(l => ['-i', path.join(tmp, 'a', l.id + '.wav')]),
    '-filter_complex', filter, '-map', `[v${n}]`, '-map', '[a]', '-t', total,
    ...encode(21), '-c:a', 'aac', '-b:a', '128k', full])
  ff(['-i', full, '-vf', 'scale=1280:-2', ...encode(26), '-c:a', 'aac', '-b:a', '96k', path.join(out, 'how-it-works-720p.mp4')])
  ff(['-ss', String(script.find(l => l.id === 'room').at - t0 + 3), '-i', full, '-frames:v', '1', '-vf', 'crop=1920:960:0:0,scale=1280:-2', '-q:v', '3', path.join(out, 'how-it-works.jpg')])

  const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
  fs.writeFileSync(path.join(out, 'how-it-works-transcript.txt'), '﻿' + ['Campus 360: how it works', '', ...script.map(l => `${clock(l.at - t0)}  [${l.label}] ${l.text}`), ''].join('\r\n'))
  fs.writeFileSync(path.join(here, '..', 'frontend', 'src', 'lib', 'video.json'), JSON.stringify({
    seconds: Math.round(total), full: fs.statSync(full).size, small: fs.statSync(path.join(out, 'how-it-works-720p.mp4')).size,
    lines: script.map(l => ({ at: +(l.at - t0).toFixed(1), label: l.label, text: l.text })),
  }, null, 1))
  console.log('done', clock(total))
} finally {
  await browser?.close()
  server.kill()
}
