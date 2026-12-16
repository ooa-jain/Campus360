// The soundtrack, synthesized from nothing. 120 beats a minute: every half second is a beat, and film.js moves on the same beats.
const SR = 48000, TAU = Math.PI * 2
const hz = n => 440 * 2 ** ((n - 69) / 12)

export function score(length) {
  const N = Math.round(length * SR), L = new Float32Array(N), R = new Float32Array(N)
  let seed = 7
  const noise = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x3fffffff) - 1
  const add = (t, dur, gain, pan, fn) => {
    const s = Math.round(t * SR), n = Math.round(dur * SR), l = gain * Math.cos((pan + 1) * Math.PI / 4), r = gain * Math.sin((pan + 1) * Math.PI / 4)
    for (let i = 0; i < n; i++) { const v = fn(i / SR, i / n); if (s + i >= 0 && s + i < N) { L[s + i] += v * l; R[s + i] += v * r } }
  }
  // A two-pole band-pass whose centre can move while it runs
  const band = (f, q) => { let a = 0, b = 0; return (x, u) => { const w = 2 * Math.sin(Math.PI * Math.min(0.24, (typeof f === 'function' ? f(u) : f) / SR)), h = x - a - b / q; b += w * h; a += w * b; return b } }

  // Instruments
  const marimba = (t, n, g = 0.2, pan = 0) => { const f = hz(n); add(t, 0.7, g, pan, x => Math.min(1, x * 900) * (Math.sin(TAU * f * x) * Math.exp(-x * 7) + 0.35 * Math.sin(TAU * f * 3.93 * x) * Math.exp(-x * 22) + 0.1 * Math.sin(TAU * f * 9.2 * x) * Math.exp(-x * 45))) }
  const bass = (t, n, d, g = 0.3) => { const f = hz(n); add(t, d, g, 0, (x, u) => Math.min(1, x * 200) * Math.min(1, (1 - u) * 12) * Math.tanh(1.5 * Math.sin(TAU * f * x) + 0.45 * Math.sin(TAU * 2 * f * x)) * (0.55 + 0.45 * Math.exp(-x * 7))) }
  const pad = (t, ns, d, g = 0.05) => ns.forEach((n, i) => { const f = hz(n); add(t, d, g, i % 2 ? 0.5 : -0.5, (x, u) => Math.min(1, u * 6) * Math.min(1, (1 - u) * 5) * (Math.sin(TAU * f * x) + 0.5 * Math.sin(TAU * f * 1.004 * x) + 0.25 * Math.sin(TAU * 2 * f * x))) })
  const bell = (t, n, g = 0.2, pan = 0) => { const f = hz(n); add(t, 1.6, g, pan, x => Math.sin(TAU * f * x + 1.6 * Math.exp(-x * 6) * Math.sin(TAU * f * 3.5 * x)) * Math.exp(-x * 3.2) * Math.min(1, x * 1500)) }
  const brass = (t, ns, d, g = 0.09) => ns.forEach((n, i) => { const f = hz(n); add(t, d, g, (i / ns.length - 0.4) * 0.9, (x, u) => { let v = 0; const br = 1 + 5 * Math.min(1, x * 14) * Math.exp(-x * 2); for (let k = 1; k < 8; k++) v += Math.sin(TAU * f * k * x * (1 + 0.0008 * k)) / k * Math.exp(-k / br); return v * Math.min(1, x * 60) * Math.min(1, (1 - u) * 6) }) })
  const kick = (t, g = 0.5) => add(t, 0.3, g, 0, x => Math.sin(TAU * (48 * x + 4.2 * (1 - Math.exp(-x * 34)))) * Math.exp(-x * 13))
  const clap = (t, g = 0.22) => { const b = band(1500, 1.2); add(t, 0.2, g, 0.1, x => b(noise()) * (Math.exp(-x * 26) + (x < 0.03 ? 0.7 * Math.exp(-(x % 0.011) * 300) : 0))) }
  const hat = (t, g = 0.05) => { let p = 0; add(t, 0.06, g, 0.35, x => { const n = noise(), v = n - p; p = n; return v * Math.exp(-x * 70) }) }

  // Effects
  const bounce = (t, g = 0.42, pan = 0) => { const b = band(900, 1); add(t, 0.25, g, pan, x => Math.sin(TAU * (88 * x + 2.1 * (1 - Math.exp(-x * 46)))) * Math.exp(-x * 19) + 0.6 * b(noise()) * Math.exp(-x * 75) + 0.16 * Math.sin(TAU * 412 * x) * Math.exp(-x * 34)) }
  const whoosh = (t, d, g, f0, f1, p0 = -0.6, p1 = 0.6) => { const a = band(u => f0 + (f1 - f0) * u, 1.4), s = Math.round(t * SR), n = Math.round(d * SR); for (let i = 0; i < n; i++) { const u = i / n, v = a(noise(), u) * Math.sin(Math.PI * u) ** 1.6 * g, p = p0 + (p1 - p0) * u; if (s + i < N) { L[s + i] += v * Math.cos((p + 1) * Math.PI / 4); R[s + i] += v * Math.sin((p + 1) * Math.PI / 4) } } }
  const flutter = (t, d, g, pan = 0) => { const b = band(2600, 1.1); add(t, d, g, pan, (x, u) => b(noise()) * Math.max(0, Math.sin(TAU * 8.6 * x)) ** 3 * Math.sin(Math.PI * u)) }
  const snap = (t, g = 0.4) => { const b = band(2300, 1.6); add(t, 0.12, g, 0, x => b(noise()) * Math.exp(-x * 60) * 1.4 + 0.5 * Math.sin(TAU * 240 * x) * Math.exp(-x * 60)) }
  const thump = (t, g = 0.6) => { const b = band(420, 0.8); add(t, 0.4, g, 0, x => Math.sin(TAU * (44 * x + 3 * (1 - Math.exp(-x * 28)))) * Math.exp(-x * 10) + 0.7 * b(noise()) * Math.exp(-x * 30)) }
  const whistle = (t, d, g) => add(t, d, g, 0.75, (x, u) => { const trill = Math.sin(TAU * 27 * x); return (Math.sin(TAU * 2350 * x + 1.5 * trill) + 0.5 * Math.sin(TAU * 2490 * x) + 0.12 * noise()) * (0.65 + 0.35 * trill) * Math.min(1, x * 90) * Math.min(1, (1 - u) * 14) })
  const crowd = (t, d, g, shape) => [[620, -0.6], [980, 0.6], [1500, 0]].forEach(([f, p]) => { const b = band(f, 1.6); let w = 0; add(t, d, g, p, (x, u) => { w += (noise() - w) * 0.0006; return b(noise()) * shape(u) * (0.8 + 7 * w) }) })

  // ---- Classroom: a clock, a spinning ball, four lazy notes ----
  for (let t = 0; t < 5; t += 0.5) { const hi = (t * 2) % 2; add(t, 0.05, 0.1, 0.35, x => Math.sin(TAU * (hi ? 1900 : 2400) * x) * Math.exp(-x * 130)) }
  ;[[0, 72], [0.5, 76], [1, 79], [1.25, 76]].forEach(([t, n]) => marimba(t, n, 0.17, -0.2))
  whistle(1.5, 0.16, 0.09); whistle(1.7, 0.42, 0.1)
  crowd(1.5, 2, 0.05, u => Math.sin(Math.PI * u))
  whoosh(2.4, 0.6, 0.5, 400, 1900, -0.2, 0.8)
  bounce(3, 0.4, 0.6); thump(3.15, 0.25)
  // Three classes come loose: three falling notes, then wings
  ;[[3.5, 67], [4, 64], [4.5, 60]].forEach(([t, n], i) => { snap(t, 0.3); marimba(t, n, 0.24, -0.4 + i * 0.3); marimba(t + 0.12, n - 1, 0.13, 0); flutter(t + 0.2, 1.1, 0.5, -0.2 + i * 0.3) })

  // ---- The chase and the game: full band on I, vi, IV, V ----
  const chords = [[48, 60, 64, 67], [45, 60, 64, 69], [41, 60, 65, 69], [43, 59, 62, 67]]
  const tune = [[0, 79], [0.25, 76], [0.5, 79], [1, 84], [1.5, 81], [1.75, 79]]
  const tune2 = [[0, 76], [0.5, 79], [0.75, 81], [1, 79], [1.5, 76], [1.75, 74]]
  for (let bar = 0; bar < 5; bar++) {
    const t = 5 + bar * 2, ch = chords[bar % 4], last = bar === 4
    for (let b = 0; b < 4; b++) {
      const q = t + b * 0.5
      if (b % 2 === 0) kick(q); else clap(q)
      hat(q); hat(q + 0.25, 0.09); if (bar > 1) { hat(q + 0.125, 0.035); hat(q + 0.375, 0.035) }
      bass(q, ch[0] - 12, 0.2); bass(q + 0.25, ch[0] - (b === 3 ? 5 : 0), 0.18, 0.2)
      ch.slice(1).forEach((n, i) => marimba(q + 0.25, n, 0.07, (i - 1) * 0.5))
    }
    if (!last) (bar % 2 ? tune2 : tune).forEach(([o, n]) => marimba(t + o, n, 0.16, 0.15))
    if (bar > 0) pad(t, ch.slice(1), 2, 0.018)
  }
  for (let t = 3.5; t < 15; t += 0.5) bounce(t, t > 8.5 ? 0.4 : 0.3, t < 9 ? 0.15 : 0)
  for (let t = 6; t < 13; t += 1.2) flutter(t, 1.1, t > 11.5 ? 0.12 : 0.24, -0.4)
  // Caught, and onto the ball: each one a step higher
  ;[[10, 10.75, 72], [11.5, 12.25, 76], [13, 13.75, 79]].forEach(([a, b, n]) => { whoosh(a - 0.22, 0.26, 0.3, 900, 2600, -0.4, 0.2); snap(a, 0.6); thump(b, 0.3); snap(b, 0.4); bell(b, n + 12, 0.15) })
  whoosh(14.25, 0.6, 0.45, 500, 2200, 0.5, -0.5); thump(14.8, 0.5); crowd(14.6, 1.1, 0.13, u => Math.sin(Math.PI * u) ** 0.6)
  for (const [i, n] of [67, 69, 71, 74].entries()) marimba(15 + i * 0.125, n, 0.15, 0)
  whoosh(15.5, 0.5, 0.35, 300, 1400, 0, 0)

  // ---- The hang: a heartbeat and one held chord ----
  pad(15.75, [53, 60, 64, 67, 71], 2.4, 0.034)
  for (const t of [16, 16.22, 17, 17.22]) add(t, 0.22, 0.42, 0, x => Math.sin(TAU * (52 * x + 0.6 * (1 - Math.exp(-x * 30)))) * Math.exp(-x * 17))
  snap(16.5, 0.22)
  { const b = band(u => 500 + 3800 * u * u, 2); add(16.6, 1.38, 0.4, 0, (x, u) => b(noise(), u) * u ** 2.6) }
  // Swish
  { const b = band(u => 5200 - 2600 * u, 0.9); add(18, 0.34, 0.75, 0.1, (x, u) => b(noise(), u) * Math.min(1, x * 120) * (1 - u) ** 1.7) }
  brass(18, [60, 64, 67, 72], 0.42, 0.075); kick(18, 0.6)
  crowd(17.98, 2.4, 0.33, u => Math.min(1, u * 14) * (1 - u) ** 1.2)

  // ---- The long bounce home ----
  thump(18.5, 0.75); bounce(18.5, 0.6)
  for (let t = 18.5; t < 21; t += 0.25) { kick(t, t > 20 ? 0.36 : 0.26); hat(t + 0.125, 0.07) }
  ;[53, 53, 55, 55, 57, 57, 59, 59, 62, 65].forEach((n, i) => { bass(18.5 + i * 0.25, n - 12, 0.22, 0.2); marimba(18.5 + i * 0.25, n + 12, 0.13, 0.6 - i * 0.12) })
  whoosh(18.5, 2.45, 0.5, 300, 2600, 0.8, -0.5)
  thump(21, 0.95); snap(21, 0.55)
  // Stamp, stamp, stamp
  ;[[21.5, 72], [21.75, 76], [22, 79]].forEach(([t, n], i) => { thump(t, 0.5); snap(t, 0.45); bell(t, n, 0.2, i * 0.3 - 0.3); bell(t, n + 12, 0.1, 0.3 - i * 0.3) })
  bounce(21.5, 0.2, 0); bounce(22, 0.16, 0.1); whoosh(21.7, 0.6, 0.28, 1500, 500, 0.8, 0.1)
  thump(22.45, 0.35); snap(22.75, 0.24); bell(22.5, 84, 0.17)
  ;[[22.5, 72], [23, 76], [23.5, 79], [23.75, 76]].forEach(([t, n]) => marimba(t, n, 0.19, -0.1))
  for (let t = 22.5; t < 24.5; t += 0.5) bass(t, [36, 36, 41, 43][Math.round((t - 22.5) * 2)], 0.3, 0.2)
  pad(22.5, [60, 64, 67], 2, 0.022)

  // ---- The title ----
  whoosh(24.5, 1, 0.7, 250, 1900, 0, 0)
  ;[0, 0.125, 0.25, 0.375].forEach((o, i) => clap(25 + o, 0.1 + i * 0.035))
  thump(25.6, 0.85); brass(25.6, [53, 60, 65, 69], 0.4, 0.09)
  thump(26.1, 1); brass(26.1, [48, 60, 64, 67, 72], 1.5, 0.095); crowd(26.1, 2.6, 0.12, u => (1 - u) ** 1.5 * Math.min(1, u * 20))
  bounce(26.5, 0.4, 0.5); bounce(27, 0.34, 0.45); bounce(27.5, 0.2, 0.45); bounce(28, 0.09, 0.45)
  ;[[27, 79], [27.25, 84], [27.5, 88]].forEach(([t, n]) => marimba(t, n, 0.17, 0.2))
  bell(27.5, 84, 0.12)

  // A small room around everything, then gentle limiting
  const out = [L, R].map((x, ch) => {
    const y = Float32Array.from(x)
    for (const [ms, g] of [[31 + ch * 4, 0.2], [53 - ch * 6, 0.15], [89 + ch * 7, 0.11], [137 - ch * 9, 0.07]]) { const d = Math.round(ms * SR / 1000); let lp = 0; for (let i = d; i < N; i++) { lp += (x[i - d] - lp) * 0.35; y[i] += lp * g } }
    return y
  })
  let peak = 0
  for (const y of out) for (let i = 0; i < N; i++) { const t = i / SR; y[i] = Math.tanh(y[i] * 1.15) * Math.min(1, t * 200) * Math.min(1, (length - t) / 0.7); peak = Math.max(peak, Math.abs(y[i])) }
  const g = 0.74 / peak, buf = Buffer.alloc(44 + N * 4)
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + N * 4, 4); buf.write('WAVEfmt ', 8); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22)
  buf.writeUInt32LE(SR, 24); buf.writeUInt32LE(SR * 4, 28); buf.writeUInt16LE(4, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(N * 4, 40)
  for (let i = 0; i < N; i++) { buf.writeInt16LE(Math.round(out[0][i] * g * 32767), 44 + i * 4); buf.writeInt16LE(Math.round(out[1][i] * g * 32767), 46 + i * 4) }
  return buf
}
