// Makes the three video guides:  cd video; npm install; npm run guides
// Needs Chrome, MongoDB running, and the voices from speak.py. Edit the words in guides.json.
// The screens come from a separate temporary database with made-up people, never your own data.
//   node guides.mjs          everything
//   node guides.mjs compose  keep the screens, redo the pictures and videos
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'

const here = path.dirname(fileURLToPath(import.meta.url))
const tmp = path.join(here, 'tmp-guides'), out = path.join(here, 'guides')   // kept here: the site does not show them
const backend = path.join(here, '..', 'backend'), py = path.join(backend, '.venv', 'Scripts', 'python.exe')
const DB = 'eaa_aol_video', PORT = 8013, BASE = `http://localhost:${PORT}`
const sleep = ms => new Promise(r => setTimeout(r, ms))
const ffmpeg = execFileSync(py, ['-c', 'import imageio_ffmpeg as f;print(f.get_ffmpeg_exe())']).toString().trim()
const ff = args => execFileSync(ffmpeg, ['-y', '-loglevel', 'error', ...args], { stdio: 'inherit' })
const guides = JSON.parse(fs.readFileSync(path.join(here, 'guides.json'), 'utf8'))
const browser = await chromium.launch({ channel: 'chrome' })
for (const dir of [tmp, out]) fs.mkdirSync(dir, { recursive: true })

// ---- 1. Screens ----
async function screens() {
  const dropDb = () => execFileSync(py, ['-c', `from pymongo import MongoClient;MongoClient('mongodb://localhost:27017').drop_database('${DB}')`])
  dropDb()
  const env = { ...process.env, MONGO_URL: 'mongodb://localhost:27017', MONGO_DB: DB, DEMO_MODE: 'false' }
  execFileSync(py, ['-c', 'from app.db import ensure_indexes, db; from app.seed import seed_demo; ensure_indexes(); seed_demo(); db.users.update_many({}, {"$set": {"guide_seen": True}})'], { cwd: backend, env, stdio: 'inherit' })
  const { pw, email } = JSON.parse(execFileSync(py, ['-c', 'import json; from app.db import db; from app.config import settings; print(json.dumps({"pw": settings.demo_password, "email": {u["_id"]: u["email"] for u in db.users.find()}}))'], { cwd: backend, env }).toString())
  const server = spawn(py, ['-m', 'uvicorn', 'app.main:app', '--app-dir', backend, '--port', String(PORT), '--log-level', 'warning'], { env, stdio: 'inherit' })
  const marks = {}
  try {
    for (let i = 0; !(await fetch(BASE + '/api/health').then(r => r.ok, () => false)); i++) { if (i > 60) throw new Error('The site did not start'); await sleep(500) }
    const open = async phone => {
      const ctx = await browser.newContext({ viewport: phone ? { width: 390, height: 760 } : { width: 1280, height: 720 }, deviceScaleFactor: 2, reducedMotion: 'reduce' })
      await ctx.addInitScript(() => addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = '[data-sonner-toaster]{display:none!important}html{scrollbar-width:none}'; document.head.append(s) }))
      const page = await ctx.newPage()
      page.on('pageerror', e => console.log('PAGE ERROR', e.message))
      page.setDefaultTimeout(9000)
      return page
    }
    const page = await open(false)
    const go = async (url, p = page) => { await p.goto(BASE + url, { waitUntil: 'networkidle' }); await p.evaluate(() => document.fonts.ready); await sleep(700) }
    const enter = async (id, p = page) => {
      if (p.url() === 'about:blank') await p.goto(BASE + '/verify')
      const status = await p.evaluate(b => fetch('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }).then(r => r.status), { identifier: email[id], password: pw })
      if (status !== 200) throw new Error(`Sign-in for ${id}: ${status}`)
    }
    const call = (url, method, body) => page.evaluate(async ([u, m, b]) => { const r = await fetch('/api' + u, { method: m, headers: { 'Content-Type': 'application/json' }, body: b && JSON.stringify(b) }); if (!r.ok) throw new Error(u + ' ' + r.status + ' ' + await r.text()); return r.status === 204 ? null : r.json() }, [url, method, body])
    const shot = async (name, parts = {}, p = page) => {
      marks[name] = {}
      for (const [k, loc] of Object.entries(parts)) {
        const all = []
        for (const l of [].concat(loc)) all.push(await l.boundingBox())
        const x = Math.min(...all.map(b => b.x)), y = Math.min(...all.map(b => b.y))
        marks[name][k] = { x, y, w: Math.max(...all.map(b => b.x + b.width)) - x, h: Math.max(...all.map(b => b.y + b.height)) - y }
      }
      // No text cursor, and the real address on the sample letter
      await p.evaluate(b => { document.activeElement?.blur(); const w = document.createTreeWalker(document.body, 4); while (w.nextNode()) if (w.currentNode.data.includes(b)) w.currentNode.data = w.currentNode.data.replace(b, 'https://campus360.juooa.cloud') }, BASE)
      await sleep(250)
      await p.screenshot({ path: path.join(tmp, name + '.png') })
      console.log('screen', name)
    }
    // The gap leaves room for the menu bar, which stays at the top of the screen.
    const top = async (loc, gap = 112) => { await loc.evaluate((e, g) => scrollTo(0, e.getBoundingClientRect().top + scrollY - g), gap); await sleep(400) }
    const btn = (name, root = page) => root.getByRole('button', { name }).first()
    const iso = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10)
    const modal = page.locator('.modal')

    // Made-up photos and an ID card, drawn here
    const drawn = kind => page.evaluate(k => {
      const c = document.createElement('canvas'), d = c.getContext('2d')
      const person = (x, y, s, a, b) => { d.fillStyle = a; d.fillRect(x, y, s, s); d.save(); d.beginPath(); d.rect(x, y, s, s); d.clip(); d.fillStyle = b; d.beginPath(); d.arc(x + s / 2, y + s * .4, s * .18, 0, 7); d.fill(); d.beginPath(); d.ellipse(x + s / 2, y + s, s * .34, s * .36, 0, 0, 7); d.fill(); d.restore() }
      if (k === 'card') {
        c.width = 860; c.height = 540; d.fillStyle = '#fff'; d.fillRect(0, 0, 860, 540); d.fillStyle = '#121c3b'; d.fillRect(0, 0, 860, 110)
        d.fillStyle = '#fff'; d.font = '700 40px Figtree, sans-serif'; d.fillText('STUDENT ID CARD · SAMPLE', 40, 70)
        person(40, 160, 260, '#9fd0ef', '#121c3b'); d.fillStyle = '#121212'; d.font = '700 44px Figtree, sans-serif'; d.fillText('Student G', 350, 220)
        d.font = '400 32px Figtree, sans-serif'; ['SAMPLE-007', 'BBA · Section B', 'Center for Management Studies'].forEach((t, i) => d.fillText(t, 350, 285 + i * 52))
      } else { c.width = c.height = 400; person(0, 0, 400, k === 'student' ? '#f5bd1f' : '#9fd0ef', '#121c3b') }
      return c.toDataURL('image/jpeg', .9).split(',')[1]
    }, kind)

    // Everyone
    await go('/'); await sleep(2500); await shot('home')
    await go('/login'); await sleep(900)
    await shot('login', { form: page.locator('form'), demo: page.locator('.bg-sun') })

    // Student: first sign-in, with a person the office has just added
    await enter('admin-a')
    const made = await call('/admin/users', 'POST', { users: [{ role: 'student', name: 'Student I', email: 'student.i@example.com', usn: 'SAMPLE-009' }] })
    await page.evaluate(b => fetch('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }), { identifier: 'student.i@example.com', password: made.created[0].temporary_password })
    await go('/account'); await shot('s-password', { form: page.locator('form') })

    await enter('student-g')
    await call('/profile/photo', 'PUT', { image: await drawn('student') })
    await go('/room'); await sleep(2500); await shot('s-room')
    const phone = await open(true)
    await enter('student-g', phone); await go('/room', phone); await sleep(2500)
    await shot('s-phone', { menu: phone.getByRole('button', { name: 'Open menu' }) }, phone)

    await go('/account')
    await top(page.locator('.kicker').first())
    await shot('s-account', { photo: page.locator('.card').first(), form: page.locator('form').first() })
    await call('/profile/id_card', 'PUT', { image: await drawn('card') })
    await go('/account')
    const card = page.locator('.card', { hasText: 'ID card (optional)' })
    await top(card); await shot('s-card', { card })

    await go('/student#plan')
    const plan = page.locator('#plan form')
    await plan.getByLabel('Event or activity').fill('Inter-university debate')
    await plan.getByLabel('From').fill(iso(6)); await plan.getByLabel('To', { exact: true }).fill(iso(7))
    await top(plan)
    await shot('s-plan1', { event: [plan.locator('h3').first(), plan.getByLabel('Event or activity'), plan.getByLabel('To', { exact: true })] })
    await plan.locator('.opt').nth(1).click()
    await plan.locator('textarea').fill('I will finish LMS module 4 and use peer notes.')
    const courses = plan.locator('fieldset')
    await courses.evaluate(e => scrollTo(0, e.getBoundingClientRect().top + scrollY - 150)); await sleep(400)
    await shot('s-plan2', { courses, hours: page.locator('#plan form > *').nth(1) })
    await plan.locator('textarea').evaluate(e => scrollTo(0, e.getBoundingClientRect().top + scrollY - 260)); await sleep(400)
    await shot('s-plan3', { sdl: [plan.locator('h3', { hasText: 'How you will cover it' }), plan.locator('textarea')] })
    await btn(/Send request/).click(); await sleep(900)
    const asked = (await call('/requests', 'GET')).find(r => r.event === 'Inter-university debate')

    // Faculty
    await enter('faculty-b')
    await call('/profile/photo', 'PUT', { image: await drawn('faculty') })
    await go('/room'); await sleep(2500); await shot('f-room')
    await go('/account'); await top(page.locator('.kicker').first())
    await shot('f-account', { photo: page.locator('.card').first(), form: page.locator('form').first() })
    await go(`/faculty?open=${asked.id}`)
    await modal.locator('textarea').fill('Audit one brand using STP and submit a two-page note.')
    await modal.getByLabel(/Due date/).fill(iso(12))
    await shot('f-plan', { plan: [modal.locator('textarea'), modal.getByLabel(/Due date/)], buttons: [btn('Prescribe plan', modal), btn('Decline instead', modal)] })
    await btn('Prescribe plan', modal).click(); await sleep(900)

    // Student studies
    await enter('student-g')
    await go('/student#mine')
    const mine = page.locator('article', { hasText: 'Inter-university debate' })
    await top(mine, 150); await shot('s-mine', { card: mine })
    await btn(/Log hours/, mine).click()
    await modal.getByLabel('Hours', { exact: true }).fill('3')
    await modal.locator('textarea').fill('Finished the brand audit note.')
    await shot('s-log', { form: modal })
    await btn('Log hours', modal).click(); await modal.waitFor({ state: 'detached' }); await sleep(700)
    const left = asked.hours_required - 3
    if (left > 0) await call(`/requests/${asked.id}/work`, 'POST', { date: iso(0), hours: left, note: 'Finished the positioning map.' })
    await go('/student#mine'); await top(mine, 150)
    await shot('s-submit', { button: btn(/review/i, mine) })
    await btn(/review/i, mine).click(); await sleep(900)

    // Faculty reviews. Find the buttons by name so the arrow points at both.
    await enter('faculty-b')
    await go(`/faculty?open=${asked.id}`)
    await modal.locator('textarea').fill('Clear positioning. Good use of evidence.')
    await shot('f-review', { decide: modal.locator('textarea'), buttons: [btn('Approve', modal), btn('Send back', modal)] })
    await btn('Approve', modal).click(); await sleep(900)

    await enter('student-g')
    await go('/student#report')
    const report = page.locator('#report form')
    await report.locator('.opt').nth(1).click(); await report.locator('.opt').nth(2).click()
    await report.locator('textarea').fill('Led our team and negotiated the final motion.')
    await top(report, 100); await shot('s-report', { form: report })

    await enter('faculty-a')
    await go('/faculty')
    const boardTop = page.locator('h3', { hasText: / · \d/ }).first()
    await top(boardTop, 110)
    await shot('f-desk', { board: page.locator('section').first().locator('.grid').filter({ has: boardTop }).last() })
    await go('/faculty#calendar')
    const cal = page.locator('#calendar')
    await top(cal, 60); await shot('f-calendar', { calendar: cal.locator('.wrap > *').nth(1) })
    await go('/register'); await page.locator('.tick').first().waitFor()
    for (let i = 0; i < 2; i++) { await page.locator('.tick[aria-pressed=false]').first().click(); await sleep(350) }
    await top(page.locator('.kicker').first())
    await shot('f-register', { table: page.locator('.card').last() })
    await btn('Previous month').click(); await sleep(900)
    const award = btn('Recognise')
    await award.evaluate(e => scrollTo(0, e.getBoundingClientRect().top + scrollY - 330)); await sleep(400)
    await shot('f-award', { button: award })
    const month = (await call('/register', 'GET')).latest_month
    await award.click(); await btn('Letter of appreciation', modal).click()
    await page.locator('.letter').waitFor(); await sleep(600)
    await shot('f-letter')
    const code = (await page.locator('.letter').innerText()).match(/verify\/(\w+)/)[1]
    const person = (await call('/recognitions', 'GET'))[0]
    await go('/insights'); await page.locator('figure').first().waitFor(); await sleep(1800)
    await shot('f-insights')
    await call('/auth/logout', 'POST')
    await go(`/verify/${code}`); await page.locator('.letter').waitFor()
    await shot('verify', { code: [page.getByLabel('Letter code'), btn('Check')] })

    // The student who received the letter
    const who = Object.keys(email).find(id => id.startsWith('student-') && person.name.endsWith(id.at(-1).toUpperCase()))
    await enter(who)
    await go('/register'); await shot('s-record')
    await go('/student'); await shot('s-letters', { letters: btn(/Letter of appreciation/) })
    console.log('latest month', month)
    fs.writeFileSync(path.join(tmp, 'marks.json'), JSON.stringify(marks, null, 1))
  } finally {
    server.kill(); await sleep(800); dropDb()
  }
}

// ---- 2. Pictures: one calm page per line ----
const W = 1920, H = 1080, BOX = { x: 372, y: 112, w: 1500, h: 843.75 }
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')
const logo = pathToFileURL(path.join(here, '..', 'frontend', 'public', 'art', 'logo.png')).href
function frame(g, who, i, marks) {
  const l = g.lines[i], steps = [...new Set(g.lines.map(x => x.label))], at = steps.indexOf(l.label)
  const css = `<link href="https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@100..125,600..800&family=Figtree:wght@400;500;600;700&display=swap" rel="stylesheet"><style>
    *{box-sizing:border-box;margin:0}body{width:${W}px;height:${H}px;background:#f4f2ec;font-family:Figtree,sans-serif;color:#121c3b;overflow:hidden;position:relative}
    .bar{position:absolute;left:0;top:0;height:6px;background:#1e4e8a;width:${(100 * (i + 1) / g.lines.length).toFixed(2)}%}
    .say{position:absolute;left:0;right:0;bottom:26px;height:74px;display:flex;justify-content:center;align-items:center}.say span{background:#121c3b;color:#fff;border-radius:14px;padding:14px 30px;font-size:30px;font-weight:500;line-height:1.25;max-width:1780px;text-align:center;border-left:6px solid #f5bd1f}
    .head{position:absolute;left:48px;right:48px;top:24px;height:70px;display:flex;align-items:center;justify-content:space-between}.head img{height:62px}.head b{font-size:25px;font-weight:600;color:#55534c}
    ol{position:absolute;left:48px;top:128px;width:290px;list-style:none;padding:0}li{display:flex;align-items:center;gap:13px;font-size:23px;font-weight:500;color:#8a887f;padding:9px 12px;border-radius:12px;margin-bottom:4px}
    li i{flex:none;width:32px;height:32px;border-radius:50%;border:2px solid #cfccc2;display:grid;place-items:center;font-style:normal;font-size:16px;font-weight:700}li.done i{background:#2f6b45;border-color:#2f6b45;color:#fff}li.on{background:#fff;color:#121c3b;font-weight:700}li.on i{background:#1e4e8a;border-color:#1e4e8a;color:#fff}
    .box{position:absolute;left:${BOX.x}px;top:${BOX.y}px;width:${BOX.w}px;height:${BOX.h}px;border-radius:18px;overflow:hidden;background:#fff;box-shadow:0 0 0 1.5px #d9d5c9,0 14px 40px #121c3b1f}.box img{position:absolute}
    .mark{position:absolute;border:5px solid #1e4e8a;border-radius:16px;box-shadow:0 0 0 3000px #f4f2ec99}.arrow{position:absolute}
    .mid{position:absolute;inset:0 0 110px;display:grid;place-content:center;justify-items:center;text-align:center}.mid h1{font:800 78px/1.1 Archivo,sans-serif;font-stretch:112%;margin:46px 0 16px}.mid p{font-size:33px;color:#55534c}.rule{width:520px;height:4px;background:#1e4e8a;margin-top:40px;border-radius:2px}
    .way{display:flex;flex-wrap:wrap;justify-content:center;gap:18px 46px;margin-top:62px;max-width:1500px}.way span{position:relative;background:#fff;border:2px solid #c8d3e4;border-radius:12px;padding:13px 24px;font-size:24px;font-weight:600}.way span+span:before{content:'→';position:absolute;left:-39px;color:#1e4e8a;font-weight:700}
  </style><div class="bar"></div>`
  const say = `<div class="say"><span>${esc(l.text)}</span></div>`
  if (l.shot === 'title' || l.shot === 'end') return css + `<div class="mid"><img src="${logo}" height="150"><div class="rule"></div><h1>${l.shot === 'end' ? 'Thank you' : esc(g.title)}</h1><p>${l.shot === 'end' ? 'EAA &amp; AoL · Center for Management Studies' : esc(g.sub)}</p>${l.shot === 'title' ? `<div class="way">${steps.slice(1, -1).map(s => `<span>${esc(s)}</span>`).join('')}</div>` : ''}</div>` + say
  // Crop towards the marked part so the words on it are easy to read
  const page = l.phone ? { w: 390, h: 760 } : { w: 1280, h: 720 }, m = l.mark && marks[l.shot][l.mark]
  if (l.mark && !m) throw new Error(`No mark ${l.mark} on ${l.shot}`)
  let cw = page.w, ch = page.h, cx = 0, cy = 0, k, left = 0
  if (l.phone) { k = BOX.h / page.h; left = (BOX.w - page.w * k) / 2 } else {
    if (m) cw = Math.min(1280, Math.max(820, (m.w + 130) * 1.06, (m.h + 50) * 16 / 9))
    ch = cw * 9 / 16; k = BOX.w / cw
    if (m) { cx = Math.min(Math.max(m.x + m.w / 2 - cw / 2 - 30, 0), page.w - cw); cy = Math.min(Math.max(m.y + m.h / 2 - ch / 2, 0), page.h - ch) }
  }
  let over = ''
  if (m) {
    const pad = 9, x0 = Math.max(left + (m.x - cx) * k - pad, 6), y0 = Math.max((m.y - cy) * k - pad, 6)
    const x1 = Math.min(left + (m.x + m.w - cx) * k + pad, BOX.w - 6), y1 = Math.min((m.y + m.h - cy) * k + pad, BOX.h - 6)
    // Beside a large part; below a small one, so it does not cover what is next to it.
    const below = y1 - y0 < 130 && y1 < BOX.h - 110, inside = x0 < 92
    const ax = below ? (x0 + x1) / 2 - 40 : inside ? 4 : x0 - 88, ay = below ? y1 + 48 : Math.min(Math.max((y0 + y1) / 2, 40), BOX.h - 40)
    over = `<div class="mark" style="left:${x0}px;top:${y0}px;width:${x1 - x0}px;height:${y1 - y0}px"></div>
      <svg class="arrow" style="left:${ax}px;top:${ay - 26}px${below ? ';transform:rotate(-90deg)' : ''}" width="80" height="52" viewBox="0 0 80 52"><path d="M4 18h42V4l30 22-30 22V34H4Z" fill="#1e4e8a" stroke="#fff" stroke-width="3" stroke-linejoin="round"/></svg>`
  }
  const src = pathToFileURL(path.join(tmp, l.shot + '.png')).href
  return css + `<div class="head"><img src="${logo}"><b>EAA &amp; AoL portal · ${esc(g.title)}</b></div><ol>${steps.map((s, n) => `<li class="${n === at ? 'on' : n < at ? 'done' : ''}"><i>${n < at ? '✓' : n + 1}</i>${esc(s)}</li>`).join('')}</ol>
    <div class="box"><img src="${src}" style="width:${page.w * k}px;height:${page.h * k}px;left:${left - cx * k}px;top:${-cy * k}px">${over}</div>` + say
}

async function compose() {
  const marks = JSON.parse(fs.readFileSync(path.join(tmp, 'marks.json'))), names = JSON.parse(fs.readFileSync(path.join(here, 'voices', 'names.json')))
  const page = await (await browser.newContext({ viewport: { width: W, height: H } })).newPage()
  const site = {}, words = ['EAA & AoL portal: video guides']
  const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
  for (const [who, g] of Object.entries(guides)) {
    const dir = path.join(tmp, who); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir)
    let at = 0.6
    for (const [i, l] of g.lines.entries()) {
      const html = path.join(dir, `${i}.html`)
      fs.writeFileSync(html, '<!doctype html><meta charset="utf-8">' + frame(g, who, i, marks))
      await page.goto(pathToFileURL(html).href, { waitUntil: 'networkidle' }); await page.evaluate(() => document.fonts.ready)
      await page.screenshot({ path: path.join(dir, `${i}.png`) })
      l.wav = path.join(dir, `${i}.wav`)
      // Trim the silence the voice service adds at both ends, so the pauses are ours.
      ff(['-i', path.join(here, 'voices', names[who + i]), '-af', 'silenceremove=start_periods=1:start_threshold=-50dB,areverse,silenceremove=start_periods=1:start_threshold=-50dB,areverse', '-ar', '48000', '-ac', '1', l.wav])
      const b = fs.readFileSync(l.wav); l.dur = (b.length - 78) / (48000 * 2)
      l.at = at; at += l.dur + 0.95
    }
    const FADE = 0.4, total = at + 0.8, n = g.lines.length
    // Each picture starts 0.35 s before its sentence and fades into the next.
    const start = g.lines.map((l, i) => i ? l.at - 0.35 : 0), v = []
    for (let i = 0; i < n; i++) v.push(`[${i}:v]format=yuv420p,setsar=1[p${i}]`)
    let last = 'p0'
    for (let i = 1; i < n; i++) { v.push(`[${last}][p${i}]xfade=transition=fade:duration=${FADE}:offset=${(start[i]).toFixed(3)}[x${i}]`); last = `x${i}` }
    g.lines.forEach((l, i) => v.push(`[${n + i}:a]adelay=${Math.round(l.at * 1000)}:all=1[a${i}]`))
    // Soft: gentle top end, even level, a little quieter than the films.
    v.push(`${g.lines.map((_, i) => `[a${i}]`).join('')}amix=inputs=${n}:normalize=0,highpass=f=70,treble=g=-2:f=6500,loudnorm=I=-18:TP=-2:LRA=7,aresample=48000[a]`)
    fs.writeFileSync(path.join(dir, 'filter.txt'), v.join(';\n'))
    const mp4 = path.join(out, `guide-${who}.mp4`)
    ff([...g.lines.flatMap((_, i) => ['-loop', '1', '-framerate', '25', '-t', ((i < n - 1 ? start[i + 1] + FADE : total) - start[i]).toFixed(3), '-i', path.join(dir, `${i}.png`)]),
      ...g.lines.flatMap(l => ['-i', l.wav]), '-/filter_complex', path.join(dir, 'filter.txt'), '-map', `[${last}]`, '-map', '[a]', '-t', total.toFixed(3),
      '-c:v', 'libx264', '-preset', 'slow', '-crf', '20', '-tune', 'stillimage', '-g', '100', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', mp4])
    ff(['-i', path.join(dir, '0.png'), '-vf', 'scale=1280:-2', '-q:v', '3', path.join(out, `guide-${who}.jpg`)])
    site[who] = { seconds: Math.round(total), bytes: fs.statSync(mp4).size, lines: g.lines.map(l => ({ at: +Math.max(0, l.at - 0.35).toFixed(1), label: l.label, text: l.text })) }
    words.push('', `${g.title} (${clock(total)})`, ...g.lines.map(l => `${clock(l.at)}  [${l.label}] ${l.text}`))
    console.log('made', who, clock(total), (site[who].bytes / 1048576).toFixed(1) + ' MB')
  }
  fs.writeFileSync(path.join(out, 'guides-transcript.txt'), '﻿' + words.join('\r\n') + '\r\n')
  fs.writeFileSync(path.join(out, 'chapters.json'), JSON.stringify(site, null, 1))
}

try {
  if (process.argv[2] !== 'compose') await screens()
  if (process.argv[2] !== 'screens') await compose()
} finally { await browser.close() }
