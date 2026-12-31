// "Raise the bar": every frame is a pure function of time, so draw(t) can be called in any order.
// World units: y is up-negative, the ground is y = 0. Classroom on the left, court on the right.
const W = 1920, H = 1080, TAU = Math.PI * 2
const C = { paper: '#f4f2ec', ink: '#121212', navy: '#121c3b', blue: '#1e4e8a', green: '#2f6b45', sun: '#f5bd1f', coral: '#f58f76', sky: '#9fd0ef', orange: '#e8772e' }
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x))
const lerp = (a, b, k) => a + (b - a) * k
const mix = (a, b, k) => Array.isArray(a) ? a.map((v, i) => lerp(v, b[i], k)) : lerp(a, b, k)
const E = {
  lin: x => x, io: x => x * x * (3 - 2 * x), in: x => x * x, out: x => 1 - (1 - x) ** 2, out3: x => 1 - (1 - x) ** 3, in3: x => x ** 3,
  back: x => 1 + 2.7 * (x - 1) ** 3 + 1.7 * (x - 1) ** 2, hold: () => 0,
}
const seg = (t, a, b, e = 'io') => E[e](clamp((t - a) / (b - a)))
const tr = (t, keys) => {
  if (t <= keys[0][0]) return keys[0][1]
  for (let i = 1; i < keys.length; i++) if (t < keys[i][0]) return mix(keys[i - 1][1], keys[i][1], E[keys[i][2] || 'io']((t - keys[i - 1][0]) / (keys[i][0] - keys[i - 1][0])))
  return keys.at(-1)[1]
}
const frac = x => x - Math.floor(x)
const rnd = n => frac(Math.sin(n * 127.1 + 11.7) * 43758.5453)
const arc = (a, b, k, top) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k) - top * 4 * k * (1 - k)]
let c

// ---------- world ----------
const step = (a, b, x) => E.io(clamp((x - a) / (b - a)))
const ground = x => -step(1750, 2150, x) * (1 - step(4250, 4750, x)) * (80 + 62 * Math.sin(x / 290))
const BOARD = [300, -640], CELL = 96, GAP = 10
const slot = (col, row) => [BOARD[0] + 34 + col * (CELL + GAP) + CELL / 2, BOARD[1] + 62 + row * (CELL + GAP) + CELL / 2]
const MISSED = [
  { col: 1, row: 1, name: 'FIN', color: '#f58f76', dark: '#d96c51', pop: 3.5, grab: 10, slap: 10.75, back: 21.5 },
  { col: 2, row: 0, name: 'MKT', color: '#4a90d9', dark: '#2e6fb5', pop: 4, grab: 11.5, slap: 12.25, back: 21.75 },
  { col: 3, row: 2, name: 'OB', color: '#8a63b8', dark: '#6b4699', pop: 4.5, grab: 13, slap: 13.75, back: 22 },
]
const WINDOW = 1240, RIM = [6290, -560], SHOT_X = 5740

// ---------- performance: the student ----------
function runPose(x, f, amt) {
  // Feet are driven by distance covered, so they never slide.
  const p = frac(f * x / 305), foot = q => {
    q = frac(q)
    if (q < 0.4) return [61 - 122 * q / 0.4, 0, 0]
    const k = (q - 0.4) / 0.6
    return [lerp(-61, 61, E.io(k)) - 40 * Math.sin(Math.PI * k) * (1 - k), -95 * Math.sin(Math.PI * Math.min(1, k * 1.05)) ** 0.8 * (1 - k * 0.45), lerp(0.9, -0.35, k) * Math.sin(Math.PI * k)]
  }
  const a = foot(p), b = foot(p + 0.5)
  return { a: [lerp(38, a[0], amt), a[1] * amt, a[2] * amt], b: [lerp(-42, b[0], amt), b[1] * amt, b[2] * amt], bob: 12 * Math.cos(p * TAU * 2 + 0.6) * amt, swing: Math.sin(p * TAU) * amt }
}

const girlX = t => {
  if (t < 3.15) return tr(t, [[2.05, 930], [2.42, 912], [2.85, 1250, 'lin'], [3.15, 1500, 'lin']])
  if (t < 8.5) return 1500 + 610 * (t - 3.15)
  if (t < 18.6) return tr(t, [[8.5, 4763.5], [9.6, 5130, 'out'], [10.9, 5150], [11.3, 5105], [12.6, 5120], [13, 5150], [14, 5130], [14.3, 5170], [14.95, 5690], [15.5, SHOT_X - 20, 'out'], [16.8, SHOT_X + 12], [17.5, SHOT_X + 24]])
  if (t < 21.6) return SHOT_X + 24 - 620 * (t - 18.6) ** 1.5
  return tr(t, [[21.6, 1560], [22, 1235, 'lin'], [22.4, 960, 'lin'], [22.5, 940]])
}

function dribble(t) {
  const b = frac(t / 0.5), x = girlX(t) + 74
  return [x, ground(x) - 30 - 168 * 4 * b * (1 - b)]
}

function girl(t) {
  const x = girlX(t), P = { x, y: -112, f: 1, lean: 0.04, head: 0, a: [50, 0, 0], b: [80, 0, 0], ha: [80, -190], hb: [60, -60], look: [0, 0], mouth: 'smile', show: true }
  const beat = Math.cos(t * TAU) * 0.5 + 0.5
  if (t < 3.15) {
    const up = seg(t, 2.05, 2.42), fly = seg(t, 2.5, 2.8)
    const heard = seg(t, 1.5, 1.62, 'back')
    P.y = tr(t, [[2.05, -112], [2.42, -92], [2.5, -105, 'in'], [2.82, -300, 'out'], [3.15, -100, 'in']])
    P.lean = tr(t, [[0, 0.02], [1.5, 0.02], [1.62, 0.1, 'out'], [2.05, 0.08], [2.42, 0.42], [2.8, 1.05, 'out'], [3.15, 0.5]])
    P.head = tr(t, [[0, -0.22], [1.5, -0.2], [1.62, 0.08, 'out'], [2.4, 0], [2.8, -0.6], [3.15, -0.2]]) + beat * 0.05 * (1 - up)
    P.look = mix([-1, -5], [5, 1], heard)
    P.mouth = t > 1.5 && t < 2 ? 'o' : t >= 2 ? 'grin' : 'smile'
    P.ha = tr(t, [[0, [92, -206]], [1.5, [92, -206]], [1.62, [92, -214], 'out'], [2.2, [80, -190]], [2.36, [40, -170]], [2.5, [120, -190], 'out'], [2.8, [140, -90]], [3.15, [70, -90]]])
    P.hb = tr(t, [[0, [88, -54]], [2.1, [88, -54]], [2.42, [-60, -60]], [2.75, [150, -60], 'out'], [3.15, [-40, -80]]])
    P.a = tr(t, [[2.1, [64, 112, 0]], [2.42, [40, 92, 0]], [2.5, [10, 105, 0.5]], [2.8, [-110, 60, 1]], [3.15, [40, 100, -0.2]]])
    P.b = tr(t, [[2.1, [92, 112, 0]], [2.42, [-40, 92, 0]], [2.5, [-55, 100, 0.7]], [2.8, [40, 70, 0]], [3.15, [-55, 60, 0.8]]])
    if (fly > 0 && fly < 1) P.mouth = 'grin'
    return P
  }
  if (t < 15.1 || (t > 18.6 && t < 21.6)) {
    const away = t > 18.6, f = away ? -1 : 1
    const v = Math.abs(girlX(t + 0.03) - girlX(t - 0.03)) / 0.06, amt = clamp(v / 420)
    const r = runPose(x, f, amt), g = ground(x)
    P.f = f
    const crouch = lerp(-112, -138, amt)
    P.y = g + crouch + r.bob + (t < 9.6 ? 0 : 5 * Math.cos(t * TAU * 2) * (1 - amt))
    P.lean = lerp(0.36, 0.3, amt)
    const gy = q => ground(x + f * q) - P.y
    P.a = [r.a[0], gy(r.a[0]) + r.a[1], r.a[2]]
    P.b = [r.b[0], gy(r.b[0]) + r.b[1], r.b[2]]
    P.head = -0.12
    P.look = [4, 0]
    P.hb = [lerp(62, -10 - r.swing * 70, amt), lerp(-86, -62 - Math.abs(r.swing) * 24, amt)]
    if (away) { P.ha = [10 + r.swing * 70, -64 - Math.abs(r.swing) * 24]; P.mouth = 'grin'; return P }
    const ball = ballAt(t).p
    P.ha = [ball[0] - x - 6, Math.min(ball[1] - 32, g - 180) - P.y]
    // Birds pester: glance back at them on the run, then snatch each one.
    const glance = Math.max(seg(t, 6.4, 6.6) * (1 - seg(t, 7.2, 7.4)), 0)
    P.head -= glance * 0.25
    P.look = mix(P.look, [-6, -4], glance)
    P.mouth = glance > 0.4 ? 'o' : 'smile'
    for (const m of MISSED) {
      const k = seg(t, m.grab - 0.22, m.grab, 'in') * (1 - seg(t, m.slap + 0.06, m.slap + 0.3))
      if (k <= 0) continue
      const catchAt = [m.grab === 13 ? 52 : 112, m.grab === 13 ? -268 : -236]
      const onBall = [ball[0] - x, ball[1] - P.y - 34]
      const hold = [122, -196]
      P.hb = mix(P.hb, tr(t, [[m.grab, catchAt], [m.grab + 0.2, hold, 'out'], [m.slap - 0.2, [112, -226]], [m.slap, onBall, 'in']]), k)
      if (t < m.grab + 0.45) { P.look = [4, -5]; P.head -= 0.14 * k; P.mouth = 'grin' }
      else P.look = [4, 5]
      if (m.grab === 13) P.y -= 70 * Math.sin(Math.PI * clamp((t - 12.78) / 0.44))
    }
    if (t > 14.25 && t < 14.85) {
      P.f = Math.cos(seg(t, 14.25, 14.85) * TAU) // the spin move
      P.mouth = 'grin'
    }
    if (t > 12.78 && t < 13.22) { P.a[1] = ground(x) - P.y - 70 * Math.sin(Math.PI * (t - 12.78) / 0.44); P.b[1] = P.a[1] - 22 }
    return P
  }
  if (t <= 18.6) {
    // Gather, rise, hang, release, watch, celebrate
    P.y = tr(t, [[15.1, -118], [15.42, -88], [15.55, -120, 'in'], [16, -318, 'out'], [16.75, -334], [17.25, -110, 'in'], [17.45, -92, 'out'], [17.8, -140], [18, -140], [18.12, -100, 'out'], [18.3, -190, 'out'], [18.5, -118, 'in'], [18.6, -118]])
    const air = clamp((-150 - P.y) / 120)
    P.lean = tr(t, [[15.1, 0.34], [15.42, 0.46], [16, -0.06], [16.5, -0.02], [17.45, 0.22], [17.9, -0.02]])
    P.head = tr(t, [[15.1, -0.1], [16, -0.3], [17.9, -0.34], [18.1, -0.2]])
    P.a = [tr(t, [[15.1, 48], [16, 14], [17.4, 40]]), Math.min(-P.y, 150), air * 0.7]
    P.b = [tr(t, [[15.1, -48], [16, -34], [17.4, -44]]), Math.min(-P.y, 132), air * 1.1]
    P.ha = tr(t, [[15.1, [70, -60]], [15.42, [52, -40]], [15.95, [44, -262], 'out'], [16.42, [34, -268]], [16.55, [84, -262], 'out3'], [17.3, [76, -230]], [17.9, [60, -190]], [18.12, [66, -262], 'out'], [18.6, [40, -240]]])
    P.hb = tr(t, [[15.1, [40, -70]], [15.42, [44, -52]], [15.95, [22, -250], 'out'], [16.5, [14, -240]], [17, [-40, -120]], [17.9, [-40, -70]], [18.12, [-46, -262], 'out'], [18.6, [-60, -220]]])
    P.look = [5, -5]
    P.mouth = t > 18 ? 'grin' : t > 16.5 ? 'o' : 'smile'
    if (t > 18.42) P.f = lerp(1, -1, seg(t, 18.42, 18.6))
    return P
  }
  // Back through the window, onto the stool, facing the timetable
  P.f = -1
  P.y = tr(t, [[21.6, -110], [21.72, -120], [22, -310, 'out'], [22.4, -112, 'in'], [22.5, -98, 'out'], [22.7, -112]])
  P.lean = tr(t, [[21.6, 0.5], [22, 0.95], [22.4, 0.1], [22.5, 0.22, 'out'], [22.75, 0.02]])
  P.head = tr(t, [[21.6, -0.2], [22, -0.5], [22.5, 0.05], [22.8, -0.16]]) + (t > 23 ? beat * 0.05 : 0)
  P.a = tr(t, [[21.6, [-50, 110, 0.5]], [22, [-90, 70, 1]], [22.4, [64, 110, 0]], [22.5, [64, 98, 0], 'out'], [22.7, [64, 112, 0]]])
  P.b = tr(t, [[21.6, [30, 110, 0]], [22, [50, 60, 0]], [22.4, [92, 110, 0]], [22.5, [92, 98, 0], 'out'], [22.7, [92, 112, 0]]])
  P.ha = tr(t, [[21.6, [60, -90]], [22, [130, -70]], [22.5, [96, -120]], [22.75, [92, -196], 'back'], [23, [92, -206]], [24.35, [92, -206]], [24.48, [92, -176]], [24.6, [100, -262], 'out']])
  P.hb = tr(t, [[21.6, [-40, -80]], [22, [110, -110]], [22.5, [30, -60]], [22.9, [88, -54]]])
  P.look = tr(t, [[22.5, [5, 0]], [22.9, [3, -5]], [23.7, [3, -5]], [23.8, [-3, 0]], [24.5, [-3, 0]], [24.6, [2, -6]]])
  P.mouth = 'grin'
  return P
}

// ---------- the ball ----------
function ballAt(t) {
  const wear = MISSED.map(m => t >= m.slap && t < 21)
  let p, rot = t * 5, squash = 0, r = 30
  if (t < 2.36) { const g = girl(t); p = [g.x + g.ha[0], g.y + g.ha[1] - 38]; rot = t * 9 }
  else if (t < 3) p = arc([1000, -360], [1570, -30], seg(t, 2.36, 3, 'lin'), 130)
  else if (t < 15.1) {
    p = dribble(t)
    const k = 1 - seg(t, 3, 3.6)
    if (k > 0) p[0] = lerp(p[0], 1570 + 590 * (t - 3), k)
    const b = frac(t / 0.5)
    squash = Math.max(0, 1 - Math.min(b, 1 - b) / 0.07)
  } else if (t < 16.5) {
    const g = girlHands(t)
    p = t < 15.3 ? mix(dribble(15.1), g, seg(t, 15.1, 15.3)) : g
    rot = 75.5
  } else if (t < 18) { p = arc(girlHands(16.5), RIM, (t - 16.5) / 1.5, 330); rot = 75.5 - (t - 16.5) * 8 }
  else if (t < 18.5) { const k = (t - 18) / 0.5; p = [RIM[0] - 8 * k, lerp(RIM[1], -30, k * k * 0.7 + k * 0.3)]; squash = seg(t, 18.45, 18.5) }
  else if (t < 20.8) { const k = (t - 18.5) / 2.3; p = arc([RIM[0] - 8, -30], [WINDOW, -350], k, 980); rot = -t * 16; squash = 1 - seg(t, 18.5, 18.6) }
  else if (t < 21) { p = mix([WINDOW, -350], [560, -430], (t - 20.8) / 0.2); rot = -t * 16; squash = 0 }
  else if (t < 21.5) { p = arc([560, -430], [690, -30], (t - 21) / 0.5, 60); squash = Math.max(1 - seg(t, 21, 21.08), seg(t, 21.45, 21.5)) }
  else if (t < 22) { p = arc([690, -30], [780, -30], (t - 21.5) / 0.5, 190); squash = Math.max(1 - seg(t, 21.5, 21.56), seg(t, 21.95, 22)) }
  else if (t < 22.75) p = arc([780, -30], [940 - 92, -346], (t - 22) / 0.75, 130)
  else if (t < 24.5) { const g = girl(t); p = [g.x - g.ha[0], g.y + g.ha[1] - 38]; rot = t * 9 }
  else { const g = girl(24.5); p = arc([g.x - 92, g.y - 214], [g.x - 92, g.y - 330], seg(t, 24.5, 25.1, 'lin'), 60); rot = t * 9 }
  return { p, rot, squash, r, wear }
}
function girlHands(t) { const g = girl(t); return [g.x + (g.ha[0] + g.hb[0]) / 2 + 6, g.y + (g.ha[1] + g.hb[1]) / 2 - 20] }

// ---------- the rival ----------
function rival(t) {
  const fall = seg(t, 14.35, 14.8, 'in'), gx = girlX(t)
  const x = tr(t, [[9, 5520], [10.2, 5490], [11, 5450], [11.6, 5490], [12.6, 5470], [13.2, 5450], [14, 5430], [14.35, 5330], [14.8, 5360]]) + Math.sin(t * 5) * 8 * (1 - fall)
  const P = { x, y: -128, f: -1, lean: 0.36, head: -0.12, a: [54, 0, 0], b: [-50, 0, 0], ha: [112, -140 + Math.sin(t * 11) * 34], hb: [92, -60 + Math.cos(t * 9) * 34], look: [4, 2], mouth: 'flat', rival: true }
  P.y += 6 * Math.cos(t * TAU * 2) * (1 - fall)
  P.a[1] = P.b[1] = -P.y
  if (t > 14.2) {
    P.y = lerp(P.y, -34, fall) - 40 * Math.sin(Math.PI * fall)
    P.lean = lerp(0.36, -0.5, fall)
    P.a = mix(P.a, [120, 24, -0.9], fall); P.b = mix(P.b, [104, 30, -0.7], fall)
    P.ha = mix(P.ha, [-70, 24], fall); P.hb = mix(P.hb, [-50, 26], fall)
    P.mouth = 'o'
    P.look = gx > x ? [-5, -5] : [4, -4]
    if (t > 15) { P.f = lerp(-1, 1, seg(t, 15, 15.2)); P.look = [5, -6] }
  }
  return P
}

// ---------- figures ----------
function ik(a, b, l1, l2, dir) {
  let dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1e-3
  const m = (l1 + l2) * 0.998
  if (d > m) { dx *= m / d; dy *= m / d; d = m }
  const k = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - k * k))
  return [[a[0] + dx * k / d - dir * dy * h / d, a[1] + dy * k / d + dir * dx * h / d], [a[0] + dx, a[1] + dy]]
}
const line = (pts, w, col) => { c.strokeStyle = col; c.lineWidth = w; c.lineCap = c.lineJoin = 'round'; c.beginPath(); pts.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); c.stroke() }
const disc = (x, y, r, col) => { c.fillStyle = col; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill() }
const poly = (pts, col) => { c.fillStyle = col; c.beginPath(); pts.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); c.closePath(); c.fill() }
const rr = (x, y, w, h, r, col) => { c.fillStyle = col; c.beginPath(); c.roundRect(x, y, w, h, r); c.fill() }

function figure(P, lag = [0, 0]) {
  const riv = P.rival, skin = riv ? '#e0a478' : '#a9683f', skinB = riv ? '#c98a5f' : '#8c5230'
  const top = riv ? C.blue : C.sun, topB = riv ? '#163b69' : '#dca40f', shorts = riv ? '#163b69' : C.navy, shortsB = riv ? '#0f2c50' : '#0b1229', hair = riv ? '#5a3220' : '#231513'
  const s = riv ? 1.12 : 1
  c.save()
  c.translate(P.x, P.y)
  const f = Math.abs(P.f) < 0.18 ? 0.18 * Math.sign(P.f || 1) : P.f
  c.scale(f, 1)
  const sh = [Math.sin(P.lean) * 104 * s, -Math.cos(P.lean) * 104 * s]
  const leg = (q, back) => {
    const ank = [q[0], q[1] - 16], [kn, an] = ik([back ? -8 : 8, 0], ank, 76 * s, 78 * s, -1)
    line([[back ? -8 : 8, 0], kn, an], 25 * s, back ? skinB : skin)
    line([[back ? -8 : 8, 0], mix([back ? -8 : 8, 0], kn, 0.8)], 43 * s, back ? shortsB : shorts)
    line([mix(kn, an, 0.72), an], 27 * s, back ? '#ddd8cb' : '#fff')
    c.save(); c.translate(an[0], an[1]); c.rotate(q[2])
    c.fillStyle = riv ? C.coral : back ? '#d96c51' : C.coral
    c.beginPath(); c.moveTo(-16, -9); c.lineTo(13, -9); c.quadraticCurveTo(21, 0, 37, 3); c.quadraticCurveTo(43, 12, 36, 14); c.lineTo(-16, 14); c.closePath(); c.fill()
    rr(-18, 10, 58, 7, 3, '#fff')
    c.restore()
  }
  const arm = (h, back) => {
    const a = [sh[0] + (back ? 4 : -2), sh[1] + 14], [el, ha] = ik(a, h, 62 * s, 62 * s, 1)
    line([a, el, ha], 21 * s, back ? skinB : skin)
    line([a, mix(a, el, 0.42)], 33 * s, back ? topB : top)
    disc(ha[0], ha[1], 14 * s, back ? skinB : skin)
  }
  arm(P.hb, true)
  leg(P.b, true)
  leg(P.a, false)
  // Torso
  c.save()
  c.rotate(P.lean)
  c.scale(s, s)
  c.fillStyle = top
  c.beginPath(); c.moveTo(-31, 12); c.quadraticCurveTo(-38, -50, -33, -96); c.quadraticCurveTo(0, -114, 33, -96); c.quadraticCurveTo(37, -50, 31, 12); c.closePath(); c.fill()
  rr(-32, 2, 64, 17, 7, shorts)
  c.fillStyle = riv ? '#fff' : C.navy
  c.font = '900 46px Archivo'; c.textAlign = 'center'
  if (P.f < 0) { c.save(); c.scale(-1, 1); c.fillText(riv ? '4' : '7', -2, -34); c.restore() } else c.fillText(riv ? '4' : '7', 2, -34)
  c.restore()
  // Head
  c.save()
  c.translate(sh[0], sh[1])
  c.rotate(P.lean * 0.45 + P.head)
  c.scale(s, s)
  line([[0, 4], [3, -22]], 24, skinB)
  c.translate(6, -58)
  if (!riv) {
    // Ponytail trails behind the movement
    const lx = clamp(-lag[0] * f * 0.05, -70, 26), ly = clamp(-lag[1] * 0.06, -55, 55)
    c.strokeStyle = hair; c.lineCap = 'round'
    c.lineWidth = 30; c.beginPath(); c.moveTo(-32, -22); c.quadraticCurveTo(-62, -26 + ly * 0.4, -66 + lx * 0.6, 8 + ly); c.stroke()
    c.lineWidth = 17; c.beginPath(); c.moveTo(-66 + lx * 0.6, 8 + ly); c.quadraticCurveTo(-74 + lx * 0.8, 26 + ly, -66 + lx, 46 + ly * 1.3); c.stroke()
  }
  disc(0, 0, 45, skin)
  c.fillStyle = hair
  c.beginPath(); c.arc(0, 0, 47, Math.PI * 0.86, Math.PI * 1.86); c.quadraticCurveTo(14, -30, -16, -20); c.quadraticCurveTo(-30, -8, -32, 12); c.closePath(); c.fill()
  if (riv) { c.beginPath(); c.arc(-4, -36, 24, 0, TAU); c.arc(18, -38, 16, 0, TAU); c.fill() }
  c.strokeStyle = riv ? '#fff' : C.coral; c.lineWidth = 10; c.beginPath(); c.arc(0, 2, 44, Math.PI * 1.12, Math.PI * 1.84); c.stroke()
  disc(-19, 6, 9, skinB)
  const [ex, ey] = P.look, wide = P.mouth === 'o' ? 1.25 : 1
  const blink = !riv && [0.9, 5.9, 9.2, 23.3].some(b => P.t > b && P.t < b + 0.1)
  for (const x of [9, 31]) {
    c.fillStyle = '#fff'; c.beginPath(); c.ellipse(x, -2, 8.500, blink ? 1.5 : 10.5 * wide, 0, 0, TAU); c.fill()
    if (!blink) disc(x + clamp(ex, -4, 4), -2 + clamp(ey, -5, 5), 5.2, '#1a1210')
  }
  const by = P.mouth === 'o' ? -23 : P.mouth === 'flat' ? -14 : -18
  line([[1, by + (P.mouth === 'flat' ? -3 : 1)], [14, by + (P.mouth === 'flat' ? 2 : -1)]], 5, hair)
  line([[26, by + (P.mouth === 'flat' ? 2 : -1)], [38, by + (P.mouth === 'flat' ? -2 : 1)]], 5, hair)
  c.fillStyle = '#6b1f1a'
  if (P.mouth === 'o') { c.beginPath(); c.ellipse(20, 23, 6, 8, 0, 0, TAU); c.fill() }
  else if (P.mouth === 'grin') { c.beginPath(); c.moveTo(4, 15); c.quadraticCurveTo(20, 19, 37, 13); c.quadraticCurveTo(32, 36, 18, 34); c.quadraticCurveTo(7, 31, 4, 15); c.fill(); rr(8, 15, 25, 6, 3, '#fff') }
  else if (P.mouth === 'flat') line([[12, 24], [29, 22]], 4.5, '#6b1f1a')
  else { c.strokeStyle = '#6b1f1a'; c.lineWidth = 4.5; c.beginPath(); c.moveTo(8, 18); c.quadraticCurveTo(20, 29, 33, 17); c.stroke() }
  c.restore()
  arm(P.ha, false)
  c.restore()
}

function drawBall(b, t) {
  const v = ballAt(t - 0.02).p, ang = Math.atan2(b.p[1] - v[1], b.p[0] - v[0])
  c.save()
  c.translate(b.p[0], b.p[1] + (b.squash ? b.squash * b.r * 0.25 : 0))
  if (b.squash) c.scale(1 + b.squash * 0.3, 1 - b.squash * 0.3)
  else { const sp = Math.hypot(b.p[0] - v[0], b.p[1] - v[1]) / 0.02, q = clamp((sp - 900) / 5000) * 0.35; c.rotate(ang); c.scale(1 + q, 1 - q * 0.6); c.rotate(-ang) }
  paintBall(b.r, b.rot, b.wear)
  c.restore()
}
function paintBall(r, rot, wear = []) {
  c.save()
  c.rotate(rot)
  disc(0, 0, r, C.orange)
  c.save(); c.beginPath(); c.arc(0, 0, r, 0, TAU); c.clip()
  MISSED.forEach((m, i) => {
    if (!wear[i]) return
    const a = i * TAU / 3 + 0.3
    poly([[0, 0], [Math.cos(a) * r * 1.5, Math.sin(a) * r * 1.5], [Math.cos(a + 1) * r * 1.8, Math.sin(a + 1) * r * 1.8], [Math.cos(a + 1.95) * r * 1.5, Math.sin(a + 1.95) * r * 1.5]], m.color)
  })
  c.strokeStyle = C.ink; c.lineWidth = Math.max(2.5, r * 0.075)
  c.beginPath(); c.moveTo(-r, 0); c.lineTo(r, 0); c.moveTo(0, -r); c.lineTo(0, r)
  c.moveTo(-r * 0.72, -r * 0.72); c.quadraticCurveTo(0, 0, -r * 0.72, r * 0.72)
  c.moveTo(r * 0.72, -r * 0.72); c.quadraticCurveTo(0, 0, r * 0.72, r * 0.72); c.stroke()
  c.restore()
  c.restore()
}

// ---------- timetable cards and paper birds ----------
function card(x, y, name, col, k = 1, rot = 0, sx = 1) {
  c.save(); c.translate(x, y); c.rotate(rot); c.scale(k * sx, k)
  rr(-CELL / 2, -CELL / 2, CELL, CELL, 12, col)
  c.fillStyle = '#fff'; c.font = '900 27px Archivo'; c.textAlign = 'left'
  c.fillText(name, -36, -12)
  c.globalAlpha *= 0.65
  rr(-36, 4, 52, 6, 3, '#fff'); rr(-36, 17, 36, 6, 3, '#fff')
  c.restore()
}
function tick(x, y, k, r = 17) {
  if (k <= 0) return
  c.save(); c.translate(x, y); c.scale(k, k)
  disc(0, 0, r + 4, '#fff'); disc(0, 0, r, C.green)
  line([[-r * 0.45, 0], [-r * 0.1, r * 0.38], [r * 0.5, -r * 0.38]], r * 0.28, '#fff')
  c.restore()
}
function birdPos(m, i, t) {
  const s = slot(m.col, m.row)
  const exit = tr(t, [[m.pop, s], [m.pop + 0.35, [s[0] + 60, s[1] - 60 + i * 20], 'out'], [m.pop + 0.75, [1000, -470 - i * 18]], [m.pop + 1, [WINDOW + 60, -370 - i * 20], 'lin'], [m.pop + 1.3, [WINDOW + 520, -420], 'lin']])
  const gx = girlX(t), gy = ground(gx)
  const chase = [gx - 190 - i * 105 + 100 * seg(t, 6, 7.5) + Math.sin(t * 3.1 + i * 2) * 34, gy - 330 - i * 38 + Math.sin(t * 5.3 + i * 1.7) * 34]
  const a = t * 2.6 + i * TAU / 3
  const swarm = [gx + 10 + Math.cos(a) * 170, -390 + Math.sin(a * 1.3) * 62]
  let p = mix(exit, chase, seg(t, m.pop + 0.9, m.pop + 1.9))
  p = mix(p, swarm, seg(t, 8.6, 9.5))
  const g = girl(m.grab), hand = [g.x + g.hb[0] + 6, g.y + g.hb[1] - 14]
  return mix(p, hand, seg(t, m.grab - 0.4, m.grab, 'in'))
}
function bird(m, i, t) {
  const p = birdPos(m, i, t), q = birdPos(m, i, t - 0.03)
  const dir = t < 9.4 ? 1 : (p[0] - q[0]) >= 0 ? 1 : -1
  const open = seg(t, m.pop + 0.2, m.pop + 0.4, 'back'), flat = 1 - seg(t, m.pop + 0.06, m.pop + 0.2, 'in')
  if (flat > 0.02) return card(p[0], p[1], m.name, m.color, 1 + 0.12 * Math.sin(Math.PI * seg(t, m.pop, m.pop + 0.2)), (1 - flat) * 0.5, flat)
  const flap = Math.sin(t * 27 + i * 2), vy = clamp((p[1] - q[1]) / 0.03 / 900, -0.5, 0.5)
  c.save(); c.translate(p[0], p[1]); c.scale(dir * open * 1.15, open * 1.15); c.rotate(vy)
  poly([[-6, -4], [-44, -40 * flap - 22], [26, -8]], m.dark)
  poly([[-52, -14], [-30, 8], [8, 18], [34, -4], [10, -8], [-26, -4]], m.color)
  poly([[26, -10], [52, -24], [62, -14], [38, 2]], m.color)
  poly([[52, -24], [76, -12], [58, -12]], C.sun)
  disc(51, -17, 3, '#fff')
  poly([[-14, 0], [-34, -62 * flap - 8], [22, -2]], mixCol(m.color))
  c.restore()
}
const mixCol = col => ({ '#f58f76': '#ffab95', '#4a90d9': '#6eabea', '#8a63b8': '#a683cf' })[col]

// ---------- sets ----------
const RAND_CARDS = ['ACC', 'LAW', 'ENG', 'ECO', 'MIS', 'STAT', 'HR', 'OPS', 'TAX', 'CSR', 'IT', 'PR']
const CARD_COLS = ['#8f98ae', '#a59c8a', '#7f9e8c', '#9aa7b8']
function classroom(t) {
  // Cutaway room
  rr(96, -812, 1184, 812, 10, C.navy)
  c.fillStyle = '#fdebb9'; c.fillRect(136, -772, WINDOW - 136 - 20, 712)
  c.fillStyle = '#f7dd98'; c.fillRect(136, -210, WINDOW - 156, 150)
  c.fillStyle = '#c98d55'; c.fillRect(136, -60, WINDOW - 156, 60)
  c.fillStyle = '#b57a45'; for (let x = 236; x < 1200; x += 150) c.fillRect(x, -60, 4, 60)
  poly([[60, -800], [690, -985], [1316, -800]], C.coral)
  poly([[60, -800], [690, -985], [690, -800]], '#e87e64')
  // Window: a gap in the right wall
  c.fillStyle = '#d3ecfa'; c.fillRect(WINDOW - 24, -600, 70, 450)
  rr(WINDOW - 44, -158, 104, 18, 6, '#fff')
  rr(WINDOW - 34, -612, 84, 16, 6, '#fff')
  // Floor light from the window
  c.fillStyle = 'rgba(255,255,255,.28)'; poly([[1214, -590], [1214, -160], [900, -60], [560, -60]], 'rgba(255,255,255,.22)')
  // Clock
  disc(1010, -640, 50, C.navy); disc(1010, -640, 42, '#fff')
  const sec = Math.floor(t * 2) / 2 + seg(frac(t * 2), 0, 0.15, 'back') * 0.5
  line([[1010, -640], [1010 + Math.sin(sec * 0.6) * 30, -640 - Math.cos(sec * 0.6) * 30]], 5, C.coral)
  line([[1010, -640], [1024, -656]], 7, C.navy)
  // Timetable
  const bw = 68 + 5 * CELL + 4 * GAP, bh = 90 + 3 * CELL + 2 * GAP
  const jolt = t > 21 ? Math.sin((t - 21) * 60) * 7 * Math.exp(-(t - 21) * 9) : 0
  c.save(); c.translate(BOARD[0] + bw / 2, BOARD[1]); c.rotate(jolt / 160); c.translate(-BOARD[0] - bw / 2, -BOARD[1])
  rr(BOARD[0] + 8, BOARD[1] + 10, bw, bh, 18, 'rgba(120,80,20,.25)')
  rr(BOARD[0], BOARD[1], bw, bh, 18, '#fff')
  rr(BOARD[0], BOARD[1], bw, 50, [18, 18, 0, 0], C.navy)
  c.fillStyle = '#fff'; c.font = '800 23px Archivo'; c.textAlign = 'center'
  ;['MON', 'TUE', 'WED', 'THU', 'FRI'].forEach((d, i) => c.fillText(d, slot(i, 0)[0], BOARD[1] + 34))
  let n = 0
  for (let row = 0; row < 3; row++) for (let col = 0; col < 5; col++) {
    const [x, y] = slot(col, row), m = MISSED.find(v => v.col === col && v.row === row)
    if (!m) { card(x, y, RAND_CARDS[n], CARD_COLS[n % 4]); tick(x + 30, y + 30, 1, 14); n++; continue }
    if (t < m.pop) {
      const w = seg(t, 3.05, 3.3) * Math.sin(t * 46 + col) * 0.07
      card(x, y, m.name, m.color, 1, w)
    } else if (t < m.back) {
      c.strokeStyle = '#b9b2a2'; c.lineWidth = 4; c.setLineDash([12, 9]); c.lineCap = 'butt'
      c.beginPath(); c.roundRect(x - CELL / 2 + 3, y - CELL / 2 + 3, CELL - 6, CELL - 6, 12); c.stroke(); c.setLineDash([])
    } else {
      card(x, y, m.name, m.color, 1 + 0.16 * Math.exp(-(t - m.back) * 9) * Math.cos((t - m.back) * 26))
      tick(x + 26, y + 26, lerp(2.8, 1, seg(t, m.back + 0.02, m.back + 0.16, 'in')) * (t > m.back + 0.02 ? 1 : 0), 23)
    }
  }
  c.restore()
  // Desk and stool
  rr(905, -84, 66, 14, 6, C.blue); line([[918, -72], [908, -4]], 9, C.blue); line([[958, -72], [968, -4]], 9, C.blue)
  rr(1030, -150, 160, 16, 6, '#a96b3a'); line([[1048, -136], [1042, -4]], 11, '#8f5830'); line([[1172, -136], [1178, -4]], 11, '#8f5830')
  rr(1070, -164, 84, 14, 3, C.green); rr(1076, -177, 72, 13, 3, C.sun)
}

const cloud = (x, y, s) => { c.fillStyle = '#fff'; c.beginPath(); c.arc(x, y, 46 * s, 0, TAU); c.arc(x + 54 * s, y - 20 * s, 58 * s, 0, TAU); c.arc(x + 112 * s, y, 42 * s, 0, TAU); c.rect(x, y, 112 * s, 46 * s); c.fill() }
const tree = (x, s, col) => {
  const y = ground(x)
  line([[x, y + 6], [x, y - 110 * s]], 15 * s, '#7a4b2a')
  c.fillStyle = col; c.beginPath(); c.ellipse(x, y - 190 * s, 74 * s, 112 * s, 0, 0, TAU); c.fill()
  c.fillStyle = 'rgba(0,0,0,.09)'; c.beginPath(); c.ellipse(x + 20 * s, y - 180 * s, 50 * s, 100 * s, 0, 0, TAU); c.fill()
}
function layer(cam, depth, fn) {
  c.save()
  const z = lerp(1, cam[2], depth)
  c.translate(W / 2, H / 2); c.scale(z, z); c.translate(-cam[0] * depth, -cam[1] * depth)
  fn()
  c.restore()
}
function backdrop(cam, t) {
  const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#8ecbf0'); g.addColorStop(1, '#dff2fb')
  c.fillStyle = g; c.fillRect(0, 0, W, H)
  layer(cam, 0.1, () => {
    c.save(); c.translate(330, -230); c.rotate(t * 0.15)
    const pts = []; for (let i = 0; i < 24; i++) { const r = i % 2 ? 112 : 158; pts.push([Math.cos(i * TAU / 24) * r, Math.sin(i * TAU / 24) * r]) }
    poly(pts, C.sun); disc(0, 0, 88, '#ffd45c'); c.restore()
  })
  layer(cam, 0.22, () => { for (let i = 0; i < 12; i++) cloud(-900 + i * 420 + rnd(i) * 160 + t * 8, -330 - rnd(i + 40) * 260, 0.7 + rnd(i + 9) * 0.7) })
  const hills = (amp, base, len, col) => { c.fillStyle = col; c.beginPath(); c.moveTo(-3000, 3000); for (let x = -3000; x <= 8000; x += 40) c.lineTo(x, base - amp * (0.5 + 0.5 * Math.sin(x / len)) - amp * 0.3 * Math.sin(x / len * 2.3)); c.lineTo(8000, 3000); c.fill() }
  layer(cam, 0.35, () => hills(170, 90, 310, '#a9d8b4'))
  layer(cam, 0.6, () => hills(120, 60, 260, '#79b98b'))
}
function land(t) {
  for (let i = 0; i < 15; i++) { const x = 1480 + i * 235 + rnd(i + 70) * 90; if (x < 4700) tree(x, 0.75 + rnd(i + 3) * 0.7, ['#3f8458', '#4c9566', '#347349'][i % 3]) }
  c.fillStyle = C.green; c.beginPath(); c.moveTo(-3000, 2000)
  for (let x = -3000; x <= 9000; x += 20) c.lineTo(x, ground(x) + (x > 4900 || x < 1700 ? 0 : 0))
  c.lineTo(9000, 2000); c.fill()
  c.fillStyle = '#3c7d53'; c.beginPath(); c.moveTo(-3000, 2000)
  for (let x = -3000; x <= 9000; x += 20) c.lineTo(x, ground(x) + 34 + 8 * Math.sin(x / 60))
  c.lineTo(9000, 2000); c.fill()
  for (let i = 0; i < 46; i++) {
    const x = 1560 + i * 72 + rnd(i) * 40
    if (x > 4850) break
    const y = ground(x), sway = Math.sin(t * 2 + i) * 3, col = ['#fff', C.coral, C.sun][i % 3]
    line([[x, y + 14], [x + sway, y - 18]], 4, '#245536')
    for (let k = 0; k < 5; k++) disc(x + sway + Math.cos(k * TAU / 5) * 9, y - 22 + Math.sin(k * TAU / 5) * 9, 7, col)
    disc(x + sway, y - 22, 5, C.orange)
  }
}
function court(t) {
  // Stands, bunting, floor
  const joy = t > 18 ? 1 : t > 13.9 ? 0.45 : 0.14
  for (let row = 1; row >= 0; row--) {
    for (let i = 0; i < 20; i++) {
      const x = 4960 + i * 92 + row * 44, n = i + row * 31, hop = Math.abs(Math.sin(t * TAU + rnd(n) * 2.4)) * 46 * joy, y = -70 - row * 88 - hop
      const col = [C.coral, C.sun, C.blue, '#fff', '#8a63b8', '#4a90d9'][Math.floor(rnd(n + 5) * 6)], sk = ['#a9683f', '#e0a478', '#8c5230', '#c98a5f'][Math.floor(rnd(n + 8) * 4)]
      if (joy === 1) { line([[x - 24, y - 4], [x - 34, y - 74]], 13, sk); line([[x + 24, y - 4], [x + 34, y - 74]], 13, sk) }
      rr(x - 30, y - 22, 60, 110, 24, col); disc(x, y - 48, 25, sk)
      c.fillStyle = '#231513'; c.beginPath(); c.arc(x, y - 52, 26, Math.PI, TAU); c.fill()
    }
    rr(4900, -64 - row * 88, 1960, 40, 6, row ? '#cfc7b4' : '#e2dbc9')
  }
  c.strokeStyle = C.navy; c.lineWidth = 3; c.beginPath(); c.moveTo(4880, -560); c.quadraticCurveTo(5300, -430, 5720, -560); c.quadraticCurveTo(6120, -430, 6560, -600); c.stroke()
  for (let i = 1; i < 18; i++) {
    const k = i / 9, s = k < 1 ? k : k - 1; if (i === 9) continue
    const x = k < 1 ? lerp(4880, 5720, s) : lerp(5720, 6560, s), y = -560 + 260 * s * (1 - s) - (k < 1 ? 0 : 40 * s)
    const w = Math.sin(t * 4 + i) * 5
    poly([[x - 17, y], [x + 17, y], [x + w, y + 42]], [C.coral, C.sun, C.green, '#fff'][i % 4])
  }
  c.fillStyle = '#e2a868'; c.fillRect(4900, -24, 1980, 60)
  c.fillStyle = '#d0914f'; c.fillRect(4900, 36, 1980, 30)
  c.fillStyle = '#fff'; c.fillRect(5560, -24, 8, 60); c.fillRect(4900, -24, 1980, 5)
}
function hoop(t, front) {
  const [x, y] = RIM, hit = clamp(t - 17.95, 0, 9), w = hit ? Math.exp(-hit * 5) * Math.sin(hit * 26) : 0
  if (!front) {
    line([[6470, -10], [6470, -640], [6390, -640]], 20, C.navy)
    rr(6366, -750, 18, 220, 6, '#fff'); rr(6362, -690, 8, 84, 3, C.coral)
    c.strokeStyle = '#b8452f'; c.lineWidth = 9; c.beginPath(); c.ellipse(x, y, 62, 13, 0, Math.PI, TAU); c.stroke()
    return
  }
  c.strokeStyle = '#fff'; c.lineWidth = 4.5; c.lineCap = 'round'
  const bot = y + 92 + w * 26, bulge = 34 + Math.abs(w) * 16
  c.beginPath()
  for (let i = 0; i <= 5; i++) {
    const a = lerp(-60, 60, i / 5), b1 = lerp(-bulge, bulge, clamp((i + 1) / 5)), b0 = lerp(-bulge, bulge, clamp((i - 1) / 5))
    c.moveTo(x + a, y + 4); c.quadraticCurveTo(x + lerp(a, b1, 0.5), y + 52, x + b1, bot)
    c.moveTo(x + a, y + 4); c.quadraticCurveTo(x + lerp(a, b0, 0.5), y + 52, x + b0, bot)
  }
  c.stroke()
  c.strokeStyle = C.orange; c.lineWidth = 10; c.beginPath(); c.ellipse(x, y, 62, 13, 0, 0, Math.PI); c.stroke()
  line([[x + 62, y], [6370, y]], 10, C.orange)
}

// ---------- small effects ----------
function puff(x, y, t, t0, n = 7, s = 1) {
  const a = (t - t0) / 0.55
  if (a <= 0 || a >= 1) return
  for (let i = 0; i < n; i++) { const d = (i / (n - 1) - 0.5) * 2; disc(x + d * 120 * s * E.out(a), y - Math.abs(rnd(i + t0)) * 44 * s * E.out(a) - 6, 17 * s * (1 - a) * (0.6 + rnd(i * 3 + t0)), '#fffaf0') }
}
function burst(x, y, t, t0, r0, r1, col, n = 10, w = 9) {
  const a = (t - t0) / 0.3
  if (a <= 0 || a >= 1) return
  for (let i = 0; i < n; i++) { const g = i * TAU / n + 0.2, p = lerp(r0, r1, E.out(a)), q = lerp(r0, r1, E.out(clamp(a * 1.5 - 0.5))); line([[x + Math.cos(g) * p, y + Math.sin(g) * p], [x + Math.cos(g) * q, y + Math.sin(g) * q]], w * (1 - a), col) }
}
function shadow(x, y, h, w) { const k = clamp(1 - h / 700, 0.15, 1); c.fillStyle = `rgba(10,30,20,${0.24 * k})`; c.beginPath(); c.ellipse(x, y, w * (0.6 + 0.4 * k), 9, 0, 0, TAU); c.fill() }

// ---------- camera ----------
function camera(t) {
  const gx = girlX(Math.min(t, 18.6)), b = ballAt(t).p
  const room = tr(t, [[0, [838, -370, 1.7]], [1.5, [858, -366, 1.66]], [1.75, [890, -366, 1.6]], [2.35, [900, -350, 1.56]], [2.9, [960, -360, 1.42]], [3.45, [690, -430, 1.6]], [4.7, [730, -430, 1.52]], [5.1, [900, -420, 1.4]]])
  const follow = [girlX(t) + lerp(-60, 190, seg(t, 6.3, 8)), -300 + ground(gx) * 0.7, tr(t, [[4.8, 1.12], [6.5, 1.25], [8.3, 1.1]])]
  const play = tr(t, [[8.8, [5270, -270, 1.45]], [9.7, [5290, -236, 1.66]], [13.9, [5300, -240, 1.82]], [14.9, [5540, -230, 1.62]], [15.5, [5720, -260, 1.6]], [16.1, [5790, -470, 1.62], 'out'], [16.45, [5800, -476, 1.66]], [16.95, [5930, -650, 1.2], 'out'], [17.5, [6090, -620, 1.2]], [18, [6210, -480, 1.4]], [18.5, [6200, -330, 1.3]]])
  const chase = [b[0] - 260, lerp(b[1], -420, 0.42), 1.12]
  const home = tr(t, [[20.6, [800, -420, 1.25]], [21, [640, -440, 1.55], 'out'], [22, [650, -430, 1.6]], [22.6, [740, -390, 1.5]], [24.5, [750, -396, 1.62]], [25.2, [800, -400, 1.75]]])
  let cam = mix(room, follow, seg(t, 4.95, 5.85))
  cam = mix(cam, play, seg(t, 8.2, 9.4))
  cam = mix(cam, chase, seg(t, 18.5, 19))
  cam = mix(cam, home, seg(t, 20.25, 20.95))
  const shake = [[18.5, 10], [21, 20], [21.5, 8], [21.75, 8], [22, 10], [14.8, 9], [3.15, 6]].reduce((s, [a, n]) => t > a ? s + n * Math.exp(-(t - a) * 11) : s, 0)
  return [cam[0] + Math.sin(t * 91) * shake, cam[1] + Math.cos(t * 77) * shake, cam[2]]
}

// ---------- the last card ----------
function title(t) {
  const b = ballAt(Math.min(t, 24.95)), cam = camera(t)
  const sx = W / 2 + (b.p[0] - cam[0]) * cam[2], sy = H / 2 + (b.p[1] - cam[1]) * cam[2]
  const k = seg(t, 24.6, 25.25, 'in3'), r = lerp(b.r * cam[2], 2300, k)
  c.save(); c.translate(lerp(sx, W / 2, k), lerp(sy, H / 2, k)); paintBall(r, 24.6 * 9 + (t - 24.6) * 2.4); c.restore()
  const y = seg(t, 25, 25.4, 'in')
  if (y > 0) disc(W / 2, H / 2, y * 1300, C.sun)
  if (t < 25.45) return
  const word = (s, py, t0) => {
    if (t < t0) return
    const z = lerp(1.35, 1, seg(t, t0, t0 + 0.12, 'in')), j = Math.exp(-(t - t0) * 12) * Math.sin((t - t0) * 70) * 9
    c.save(); c.translate(W / 2, py + (t > t0 + 0.12 ? j : 0)); c.scale(z, z); c.globalAlpha = seg(t, t0, t0 + 0.06)
    c.fillStyle = C.ink; c.font = '900 122px Archivo'; c.fontStretch = 'expanded'; c.textAlign = 'center'; c.letterSpacing = '-2px'
    c.fillText(s, 0, 0); const w = c.measureText(s).width; c.restore(); return w
  }
  word('PERFORM THE BEST.', 490, 25.5)
  const w = word('RAISE THE BAR', 640, 26)
  if (t > 26.2 && w) {
    // The full stop is the ball
    const ex = W / 2 + w / 2 + 28, p = t < 26.5 ? arc([ex + 420, 100], [ex + 120, 617], (t - 26.2) / 0.3, 0) : t < 27 ? arc([ex + 120, 617], [ex, 617], (t - 26.5) / 0.5, 170) : [ex, 617 - 34 * Math.abs(Math.sin((t - 27) * TAU)) * Math.exp(-(t - 27) * 3.4)]
    c.save(); c.translate(p[0], p[1]); paintBall(24, t < 27.6 ? (27.6 - t) * 7 : 0); c.restore()
  }
  const f = seg(t, 27, 27.4)
  c.globalAlpha = f; c.fillStyle = C.ink; c.font = '600 38px Figtree'; c.textAlign = 'center'; c.letterSpacing = '0px'
  c.fillText('EAA & AoL · Center for Management Studies', W / 2, 790 + (1 - f) * 16); c.globalAlpha = 1
}

// ---------- one instant ----------
function scene(t) {
  c.setTransform(SCALE, 0, 0, SCALE, 0, 0); c.globalAlpha = 1; c.fontStretch = 'normal'; c.letterSpacing = '0px'
  if (t > 25.45) return title(t)
  const cam = camera(t)
  backdrop(cam, t)
  layer(cam, 1, () => {
    land(t)
    if (cam[0] > 4000) { court(t); hoop(t, false) }
    if (cam[0] < 3200) classroom(t)
    const P = girl(t), Q = girl(Math.max(0, t - 0.09)); P.t = t
    const same = Math.abs(P.x - Q.x) < 300
    const lag = same ? [(P.x - Q.x) / 0.09, (P.y - Q.y) / 0.09] : [0, 0]
    const b = ballAt(t), indoors = x => x < WINDOW ? 0 : ground(x)
    const R = t > 7 && t < 19.5 && rival(t)
    if (R) { R.t = t; shadow(R.x, -2, 0, 76); figure(R) }
    shadow(P.x, indoors(P.x) - 2, -P.y - 120, 70)
    if (t < 24.6) shadow(b.p[0], indoors(b.p[0]) - 2, -b.p[1], 34)
    const front = t > 18 && t < 18.5
    MISSED.forEach((m, i) => { if (t >= m.pop && t < m.grab - 0.05 && i % 2) bird(m, i, t) })
    if (t < 2.36 || !front && t >= 15.1 && t < 16.5) drawBall(b, t)
    figure(P, lag)
    if (t > 18.5 && t < 21) MISSED.forEach((m, i) => { // the three classes stream behind the ball on the way home
      for (let k = 0; k < 14; k++) {
        const at = q => { const u = Math.max(18.5, t - q * 0.016), v = ballAt(u).p; return [v[0], v[1] + (i - 1) * 15 + Math.sin(u * 22 + i * 2) * 7 * q / 14] }
        line([at(k), at(k + 1)], 13 * (1 - k / 14), m.color)
      }
    })
    if (!(t < 2.36 || t >= 15.1 && t < 16.5) && t < 24.6) drawBall(b, t)
    if (cam[0] > 4000) hoop(t, true)
    MISSED.forEach((m, i) => {
      if (t >= m.pop && t < m.grab - 0.05 && !(i % 2)) bird(m, i, t)
      if (t >= m.grab - 0.05 && t < m.slap) { // caught: folds flat in the hand
        const k = seg(t, m.grab, m.grab + 0.12)
        card(P.x + P.f * P.hb[0] + 8, P.y + P.hb[1] - 18, m.name, m.color, lerp(0.95, 0.62, k), 0.18 * Math.sin(t * 20) * (1 - k) - 0.1)
        line([[P.x + P.f * P.hb[0] - 8, P.y + P.hb[1] + 4], [P.x + P.f * P.hb[0] + 12, P.y + P.hb[1] - 2]], 15, '#8c5230')
      }
      const g = birdPos(m, i, m.grab)
      burst(g[0], g[1], t, m.grab, 46, 108, '#fff')
      if (t > m.slap && t < m.slap + 0.3) burst(b.p[0], b.p[1], t, m.slap, 36, 92, m.color)
      if (t >= 21 && t < m.back) { // off the ball, back to its slot
        const s = slot(m.col, m.row), k = seg(t, 21, m.back), a = (1 - k) * (5 + i * 2)
        card(lerp(560, s[0], k) + Math.sin(a) * 150 * Math.sin(Math.PI * k), lerp(-430, s[1], k) - Math.cos(a) * 110 * Math.sin(Math.PI * k), m.name, m.color, lerp(0.5, 1, k) + 0.35 * Math.sin(Math.PI * k), a, Math.max(0.12, Math.abs(Math.cos(a * 1.5))))
      }
      const s = slot(m.col, m.row)
      burst(s[0], s[1], t, m.back, 64, 124, C.green, 12)
    })
    burst(560, -430, t, 21, 50, 210, '#fff', 14, 14)
    burst(RIM[0], RIM[1] + 20, t, 18, 80, 170, '#fff', 12, 10)
    puff(1500, ground(1500), t, 3.12); puff(5340, -20, t, 14.78, 9, 1.4); puff(SHOT_X - 10, -20, t, 15.52); puff(SHOT_X + 20, -20, t, 17.28)
    puff(RIM[0], -20, t, 18.5, 11, 1.8); puff(690, -4, t, 21.5, 5, 0.6); puff(950, -4, t, 22.42, 7, 0.8)
  })
  // Speed lines while the ball crosses the valley
  const sp = seg(t, 18.6, 18.9) * (1 - seg(t, 20.3, 20.7))
  if (sp > 0) for (let i = 0; i < 16; i++) { const x = frac(rnd(i) + t * (2.2 + rnd(i + 5))) * (W + 800) - 400, y = rnd(i + 20) * H; c.globalAlpha = 0.5 * sp; line([[x, y], [x + 240 + rnd(i) * 240, y]], 4, '#fff'); c.globalAlpha = 1 }
  // Slow motion: the edges of the world step back
  const slow = seg(t, 15.9, 16.2) * (1 - seg(t, 16.7, 17.1))
  if (slow > 0) { const g = c.createRadialGradient(W / 2, H / 2, 380, W / 2, H / 2, 1100); g.addColorStop(0, 'rgba(18,28,59,0)'); g.addColorStop(1, `rgba(18,28,59,${0.62 * slow})`); c.fillStyle = g; c.fillRect(0, 0, W, H) }
  if (t > 24.6) title(t)
}

// ---------- output ----------
let SCALE = 1, out, octx, sub, grain
function setup(scale) {
  SCALE = scale
  out = document.createElement('canvas'); out.width = W * scale; out.height = H * scale; octx = out.getContext('2d', { willReadFrequently: true })
  sub = document.createElement('canvas'); sub.width = out.width; sub.height = out.height; c = sub.getContext('2d')
  // A little paper tooth, fixed to the screen
  const g = document.createElement('canvas'); g.width = g.height = 256
  const x = g.getContext('2d'), d = x.createImageData(256, 256)
  for (let i = 0; i < 65536; i++) { const v = 236 + rnd(i * 0.731) * 19; d.data[i * 4] = d.data[i * 4 + 1] = d.data[i * 4 + 2] = v; d.data[i * 4 + 3] = 255 }
  x.putImageData(d, 0, 0); grain = octx.createPattern(g, 'repeat')
}
// The film has no sound, so its words are in the picture
const CAPTIONS = [[5.15, 7.98, 'One match. Three missed classes.'], [10.1, 11.6, 'Finance!'], [11.6, 12.95, 'Marketing!'], [12.95, 15.35, 'Organisational behaviour!'], [22.5, 24.6, 'All done, two days early.']]
function caption(t) {
  const now = CAPTIONS.find(([a, b]) => t >= a && t < b)
  if (!now) return
  octx.save(); octx.scale(SCALE, SCALE); octx.font = '600 44px Figtree'; octx.textAlign = 'center'; octx.textBaseline = 'middle'
  const w = octx.measureText(now[2]).width + 60
  octx.fillStyle = 'rgba(18,28,59,.9)'; octx.beginPath(); octx.roundRect(W / 2 - w / 2, 949, w, 82, 16); octx.fill()
  octx.fillStyle = '#fff'; octx.fillText(now[2], W / 2, 990); octx.restore()
}
function frame(t, fps, samples) {
  // Motion blur: average several instants across half the frame's duration
  octx.globalCompositeOperation = 'source-over'
  for (let i = 0; i < samples; i++) { scene(t + i / samples / fps * 0.5); octx.globalAlpha = 1 / (i + 1); octx.drawImage(sub, 0, 0) }
  octx.globalAlpha = 1; caption(t); octx.globalCompositeOperation = 'multiply'; octx.fillStyle = grain; octx.fillRect(0, 0, out.width, out.height)
  return out.toDataURL('image/jpeg', 0.95)
}
