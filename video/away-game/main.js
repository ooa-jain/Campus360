// "Away Game": the scene, the actors and render(t). The book, paper-card and lens code in engine/ is from Lemo-Opuscar (MIT).
import * as THREE from 'three';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clamp, lerp, seg, ss, eio, eo, back, spring, TAU, mulberry, track } from './engine/lib.js';
import { cv } from './engine/paper.js';
import { makeBook, texOf, BW, BD, PG } from './engine/book.js';
import { cutMesh, particles, blobShadow } from './engine/cutmesh.js';
import { makePost } from './engine/post.js';
import * as A from './art.js';
import { DUR, OPEN, TURNS, CLOSE, VO, HIT, subs } from './story.js';

const W = 1920, H = 1080, HP = Math.PI / 2, LIB = '/core/assets/polyhaven/';
const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
renderer.setSize(W, H); renderer.setPixelRatio(1); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.NeutralToneMapping; renderer.outputColorSpace = THREE.SRGBColorSpace;
document.getElementById('stage').appendChild(renderer.domElement);
const OX = document.getElementById('ov').getContext('2d');
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(30, W / H, .004, 30), post = makePost(renderer, scene, cam, W, H);
await Promise.all(['500 40px Fredoka', '600 40px Fredoka', '40px "Lilita One"', '40px "IM Fell English"'].map(f => document.fonts.load(f, 'Aa7')));
const D = await (await fetch('voices/dur.json')).json(), SUBS = subs(D); window.SUBS = SUBS;

// ---------- The real room ----------
const hdr = await new RGBELoader().loadAsync(LIB + 'lythwood_lounge_2k.hdr'); hdr.mapping = THREE.EquirectangularReflectionMapping;
scene.environment = scene.background = hdr; scene.backgroundBlurriness = .25; const YAW = +(new URLSearchParams(location.search).get('yaw') || 4.4); scene.backgroundRotation.set(0, YAW, 0); scene.environmentRotation.set(0, YAW, 0);
const tl = new THREE.TextureLoader(), wood = async (n, srgb) => { const t = await tl.loadAsync(`${LIB}walnut_${n}.jpg`); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2.2, 1.4); t.anisotropy = 12; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
const desk = new THREE.Mesh(new THREE.BoxGeometry(2.6, .04, 1.7), new THREE.MeshStandardMaterial({ map: await wood('diff', 1), normalMap: await wood('nor'), roughnessMap: await wood('rough'), color: '#c9a88a', envMapIntensity: .8 }));
desk.position.set(0, -.02, .25); desk.receiveShadow = true; scene.add(desk);
const lamp = (await new GLTFLoader().loadAsync(LIB + 'desk_lamp_arm_01/desk_lamp_arm_01.gltf')).scene; lamp.position.set(-.4, 0, .3); lamp.scale.setScalar(.55); lamp.rotation.y = -.3;
lamp.traverse(o => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; if (o.material.name.includes('light')) { o.material = o.material.clone(); o.material.emissive = new THREE.Color('#ffd9a0'); o.material.emissiveIntensity = 5; } } }); scene.add(lamp);
{ // a small real basketball and a pencil
  const c = cv(1024, 512), x = c.getContext('2d'); x.fillStyle = '#d56a22'; x.fillRect(0, 0, 1024, 512); const R = mulberry(5); for (let i = 0; i < 9000; i++) { x.fillStyle = `rgba(${R() < .5 ? '90,30,0' : '255,170,100'},.22)`; x.fillRect(R() * 1024, R() * 512, 2.5, 2.5); }
  x.strokeStyle = '#2a1a14'; x.lineWidth = 9; x.beginPath(); x.moveTo(0, 256); x.lineTo(1024, 256); for (const k of [0, 256, 512, 768]) { x.moveTo(k, 0); x.lineTo(k, 512); } x.stroke(); for (const k of [128, 640]) { x.beginPath(); x.ellipse(k, 256, 74, 170, 0, 0, TAU); x.stroke(); }
  const b = new THREE.Mesh(new THREE.SphereGeometry(.058, 48, 32), new THREE.MeshStandardMaterial({ map: texOf(c), roughness: .75 })); b.position.set(.36, .058, .12); b.rotation.set(.5, .7, .3); b.castShadow = b.receiveShadow = true; scene.add(b);
  const g = new THREE.Group(), cyl = (r0, r1, l, y, col, o = {}) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, l, o.n || 6), new THREE.MeshStandardMaterial({ color: col, roughness: o.r ?? .5, metalness: o.m || 0 })); m.position.y = y; m.castShadow = m.receiveShadow = true; g.add(m); };
  cyl(.0038, .0038, .15, 0, '#2c4fa0'); cyl(.0038, .0008, .018, -.084, '#e8c79a'); cyl(.0008, .0001, .004, -.095, '#333'); cyl(.004, .004, .012, .081, '#c9c2b0', { n: 14, m: 1, r: .3 }); cyl(.0039, .0039, .01, .092, '#e88a8a', { n: 14 });
  g.rotation.set(0, -.35, HP); g.position.set(.3, .0038, .36); scene.add(g);
}

// ---------- The book and its pieces ----------
const book = makeBook(A.cover()); scene.add(book.root);
for (const m of [book.root]) m.traverse(o => { if (o.isMesh && o.material.color?.getHexString() === '1f5566') o.material.color.set('#1d2a56'); });
const SP = A.SPREADS().map(s => ({ sky: texOf(s.sky), ground: texOf(s.ground) })), S = book.stage, K = book.sky, FOLD = [...TURNS.map(t => t[0]), 53.4];
const pops = [];
const pop = (parent, item, x, y, z, tin, sp, o = {}) => { const g = new THREE.Group(), m = item.isObject3D ? item : cutMesh(item, o); g.add(m); g.position.set(x, y, z); parent.add(g); const r = { g, m, tin, out: o.out ?? FOLD[sp] + (BD - z) * .6, dir: o.dir ?? 1, sway: o.sway || 0, ph: x * 40 }; pops.push(r); return r; };
const live = (name, n) => { const L = A.LIVE[name], s0 = Array(n).fill(0), draw = s => A.cut(L.w, L.h, (x, w, h) => L.draw(x, w, h, s)), it = draw(s0), g = cutMesh(it), x = it.c.getContext('2d'); let key = s0.join();
  g.set = s => { const k = s.map(v => Math.round(v * 24)).join(); if (k === key) return; key = k; const c = draw(s).c; x.clearRect(0, 0, c.width, c.height); x.drawImage(c, 0, 0); g.userData.tex.needsUpdate = true; }; return g; };
const R0 = OPEN[0] + 1.3, R = TURNS.map(t => t[1] - .75);
// 1. the clash
pop(S, A.board(), 0, .092, .014, R0, 0); pop(S, A.plant(), .195, 0, .06, R0 + .25, 0, { sway: .03 }); pop(S, A.plant(), -.2, 0, .04, R0 + .15, 0, { sway: .03 });
[['FINANCE', '9:00', '#3f78b8', 'fin'], ['MARKETING', '11:00', '#3f9e58', 'mkt'], ['BEHAVIOUR', '2:00', '#8a5fb0', 'ob']].forEach(([n, h, c, i], k) => pop(S, A.subject(n, h, c, A.icons[i]), -.155 + k * .081, 0, .095 + k * .006, HIT.subjects[k], 0));
pop(S, A.poster(), .15, 0, .085, HIT.poster, 0);
// 2. the plan
const form = live('form', 4), plan = live('plan', 4);
pop(S, A.windowCard(false), -.14, .11, .012, R[0], 1); pop(S, A.windowCard(false), .14, .11, .012, R[0] + .1, 1); pop(S, A.plant(), -.205, 0, .06, R[0] + .2, 1, { sway: .03 });
const pForm = pop(S, form, -.055, 0, .09, HIT.form, 1, { out: HIT.formOut }), pPlan = pop(S, plan, .055, 0, .09, HIT.plan, 1);
// 3. the match
const crowd = [pop(S, A.crowdRow(21, 13, ['#f5b62c', '#4a78c8', '#f4ead2']), 0, .052, .016, R[1], 2), pop(S, A.crowdRow(22, 12, ['#f5b62c', '#e8795a', '#f4ead2']), .006, .018, .034, R[1] + .1, 2)];
pop(S, A.hoopBack(), .16, 0, .075, R[1] + .3, 2); const net = pop(S, A.net(), .16, .083, .088, R[1] + .35, 2);
// 4. the study log
const log = live('log', 6); pop(S, A.windowCard(true), -.13, .1, .012, R[2], 3); pop(S, A.plant(), .2, 0, .05, R[2] + .2, 3, { sway: .02 });
pop(S, log, .095, 0, .085, HIT.log, 3); pop(S, A.deskCard(), -.085, 0, .14, R[2] + .25, 3); pop(S, A.bookStack(), -.135, .0445, .138, R[2] + .5, 3); pop(S, A.lampCard(), -.033, .0445, .138, R[2] + .6, 3);
// 5. four checks and the letter
const chk = [0, 1, 2, 3].map(i => { const c = live('chk' + i, 1); pop(S, c, -.1 + i * .084, 0, .07, R[3] + .15 + i * .13, 4); return c; });
pop(K, A.bunting(), 0, .168, .012, R[3], 4); const pLet = pop(S, A.letter(), -.02, 0, .16, HIT.letter, 4);

// ---------- People ----------
function actor(kind, h = .078) {
  const c = cv(A.PW, A.PH); A.person(c.getContext('2d'), kind, {}); const it = { c, w: h * A.PW / A.PH, h, ax: .5, ay: A.FEET / A.PH }, m = cutMesh(it), hinge = new THREE.Group(), root = new THREE.Group(), sh = blobShadow(h * .3, .45); hinge.add(m); root.add(hinge); S.add(root, sh); let key = '';
  return { root, set(st) { root.visible = sh.visible = !!st && st.k > .01; if (!root.visible) return; root.position.set(st.x, st.y || 0, st.z); hinge.rotation.x = -HP * (1 - st.k); hinge.scale.set(1 + (st.sq || 0), 1 - (st.sq || 0), 1); sh.position.set(st.x, .0006, st.z + .002); sh.material.opacity = .45 * clamp(st.k) * (1 - clamp((st.y || 0) / .06) * .7);
    const k = JSON.stringify(st.p, (q, v) => typeof v === 'number' ? Math.round(v * 24) / 24 : v); if (k !== key) { key = k; A.person(c.getContext('2d'), kind, st.p); m.userData.tex.needsUpdate = true; } } };
}
const seven = actor('seven', .096), teacher = actor('teacher', .104), rival = actor('rival', .094);
const kOf = (t, a, b) => back(seg(t, a, a + .5), 1.7) * (1 - eio(seg(t, b, b + .4)));
const blink = (t, s) => ((t + s) % 3.1) < .12 ? 1 : 0;
const JUMP = t => { const u = seg(t, ...HIT.jump); return 4 * u * (1 - u) * .04; };
function sevenAt(t) {
  const b = blink(t, .7), br = Math.sin(t * 2.2) * .03;
  if (t < 11) { const see = seg(t, 5, 5.2) && t < 6.9, oh = t > 7.1; return { k: kOf(t, 3.55, 10), x: .05, z: .2, sq: -Math.sin(seg(t, 7.1, 7.5) * Math.PI) * .05, p: { blink: b, look: see ? 1 : oh ? -1 : 0, eyes: see ? 'happy' : oh ? 'wide' : 'open', mouth: see ? 'open' : oh ? (t > 8.4 ? 'worry' : 'o') : 'smile', aL: oh ? .5 + br : see ? 2.2 : .3 + br, bL: oh ? 2.1 : 0, aR: .35, bR: .5, ball: 'R' } }; }
  if (t < 25) { const ask = seg(t, 13.6, 13.9), got = t > 23.2, wave = Math.sin(t * 9) * .12; return { k: kOf(t, 11.2, 24.4), x: -.16, z: .135, y: got ? Math.abs(Math.sin((t - 23.2) * 8)) * .008 * (1 - seg(t, 24, 24.2)) : 0, p: { blink: b, look: 1, eyes: got ? 'happy' : 'open', mouth: got ? 'open' : t > 13.7 && t < 14.5 ? 'o' : 'smile', aL: got ? 2.2 : .3 + br, aR: got ? 2.2 : ask * (t < 16.3 ? 2.2 + wave : lerp(2.2, 1.5, seg(t, 16.3, 16.6))) * (1 - seg(t, 17.2, 17.6)) + .25 } }; }
  if (t < 34.8) {
    const r = seg(t, ...HIT.run), run = eio(r) * .5 + r * .5, j = seg(t, ...HIT.jump), x = -.175 + run * .115 + j * .03, air = t > HIT.jump[0] && t < HIT.jump[1], going = r > 0 && r < 1, won = t > HIT.swish + .15, wind = seg(t, HIT.jump[0] - .12, HIT.release);
    const ph = run * .115 / .03 * TAU;
    return { k: kOf(t, 25.7, 33.9), x, z: .15, y: JUMP(t) + (going ? Math.abs(Math.sin(ph)) * .002 : 0) + (won ? Math.abs(Math.sin((t - 31.75) * 7)) * .016 * (1 - seg(t, 33.2, 33.6)) : 0), sq: Math.sin(seg(t, 29.42, 29.64) * Math.PI) * .09 + Math.sin(seg(t, 30.9, 31.1) * Math.PI) * .09,
      p: { blink: b, look: 1, walk: ph, stride: going ? 1 : 0, tuck: air ? .5 : 0, lean: going ? .1 : 0, eyes: won ? 'happy' : 'open', mouth: won ? 'open' : going || air ? 'o' : 'smile', aL: won ? 2.2 : wind > 0 ? lerp(.4, 2.5, wind) : going ? .5 + Math.sin(ph) * .5 : .3, aR: won ? 2.2 : wind > 0 ? lerp(.5, 2.85, wind) : .55, bR: wind > 0 ? 0 : .35, ball: t < HIT.release && !dribble(t) ? 'R' : '' } };
  }
  if (t < 42.5) { const w = Math.sin(t * 14) * .08 * (t > 37.5 && t < 41 ? 1 : 0); return { k: kOf(t, 35.2, 41.5), x: -.085, z: .118, y: .018, p: { blink: b, eyes: t > 40.7 ? 'happy' : 'down', look: t > 40.7 ? .6 : .3, mouth: t > 40.7 ? 'open' : 'smile', aL: .5, bL: -.6, aR: .7 + w, bR: -1.1 } }; }
  const joy = t > HIT.letter + .2; return { k: kOf(t, 48.2, 53.45), x: .112, z: .165, y: joy ? Math.abs(Math.sin((t - HIT.letter - .2) * 6.5)) * .012 * (1 - seg(t, 52.4, 53)) : 0, p: { blink: b, look: -1, eyes: joy ? 'happy' : 'open', mouth: joy ? 'open' : 'smile', aL: joy ? 2.2 : .3, aR: joy ? 2.2 : .3 + br } };
}
const dribble = t => t > HIT.run[0] && t < HIT.run[1] - .1;
const bounceT = [27.35, 27.8, 28.25, 28.7, 29.15];
function teacherAt(t) {
  const b = blink(t, 2), br = Math.sin(t * 1.9) * .03;
  if (t < 25) { const read = t > 17.3 && t < 19, wr = t > 19.4 && t < 22.2; return { k: kOf(t, 11.4, 24.45), x: .165, z: .13, p: { blink: b, look: -1, eyes: read ? 'down' : t > 23 ? 'happy' : 'open', mouth: t > 22.3 ? 'open' : 'smile', aL: wr ? 1.5 + Math.sin(t * 13) * .16 : read ? .9 : .3 + br, bL: wr ? .2 : read ? .7 : 0, aR: .25 } }; }
  if (t < 42.5) return null;
  let a = 0; for (const h of HIT.checks) a = Math.max(a, seg(t, h - .28, h) * (1 - seg(t, h + .12, h + .42))); return { k: kOf(t, 42.9, 53.4), x: -.178, z: .12, p: { blink: b, look: 1, eyes: t > HIT.letter ? 'happy' : 'open', mouth: t > HIT.letter ? 'open' : 'smile', aL: .25 + br, aR: .4 + a * 1.35 + (t > HIT.letter ? .6 : 0), bR: .1 } };
}
function rivalAt(t) { if (t < 25.5 || t > 34.6) return null; const u = seg(t, 29.8, 30.8), sad = t > 31.7; return { k: kOf(t, 25.9, 33.95), x: .055, z: .118, y: 4 * u * (1 - u) * .022, p: { look: sad ? 1 : -1, blink: blink(t, 1.3), eyes: sad ? 'wide' : 'open', mouth: sad ? 'worry' : 'o', aL: sad ? .3 : 1.7 + seg(t, 29.6, 29.9) * .9 + Math.sin(t * 7) * .12, aR: sad ? .3 : 1.7 + seg(t, 29.6, 29.9) * .9 - Math.sin(t * 7) * .12 } }; }
const ball = cutMesh(A.ballCard(), { s: 1.22 }); S.add(ball); const ballSh = blobShadow(.006, .4); S.add(ballSh);
function ballAt(t) {
  const s = sevenAt(t);
  if (dribble(t)) { const ph = ((t - 27.35) / .45 % 1 + 1) % 1; return [s.x + .024, .007 + Math.abs(Math.sin(ph * Math.PI)) * .03, .153, t * 5]; }
  if (t >= HIT.release && t < HIT.swish) { const u = seg(t, HIT.release, HIT.swish), p0 = sevenAt(HIT.release), x0 = p0.x + .012, y0 = p0.y + .066, x1 = .16, y1 = .121; return [lerp(x0, x1, u), lerp(y0, y1, u) + 4 * u * (1 - u) * .05, lerp(.151, .082, u), -u * 9]; }
  if (t >= HIT.swish && t < 34) { const u = t - HIT.swish; let y = .121 - Math.min(u, .18) * .22 - Math.max(0, u - .18) ** 2 * 1.1; if (y < .006) { const v = u - .5; y = .006 + Math.abs(Math.sin(v * 6)) * .03 * Math.exp(-v * 1.8); } return [.16 + Math.max(0, u - .5) * .012, Math.max(.006, y), lerp(.082, .098, seg(u, .25, .5)), -9 - u * 2]; }
  return null;
}
const tickM = cutMesh(A.tickCard()), tickG = new THREE.Group(); tickG.add(tickM); scene.add(tickG);
const sign = cutMesh(A.signCard()), signG = new THREE.Group(); signG.add(sign); scene.add(signG);
const COL = ['#f5b62c', '#e4573d', '#4a78c8', '#3f9e58', '#fff8e6'].map(c => new THREE.Color(c)), rnd = mulberry(99), CF = [...Array(90)].map(() => [rnd(), rnd(), rnd(), rnd(), rnd()]);
const confetti = particles(new THREE.PlaneGeometry(.0045, .003), new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: .8 }), 90, (i, t) => {
  const [a, b, c, d, e] = CF[i]; for (const [t0, x, y, z, out] of [[HIT.swish + .05, .12, .1, .1, 34], [HIT.letter + .1, -.02, .1, .14, 53.6]]) { const u = t - t0 - e * .15; if (u < 0 || t > out) continue; const v = 1 - Math.exp(-u * 3.2); const py = y + (.03 + b * .09) * v - u * u * .018 * (1 + c) - u * .012; if (py < .001) return { x: x + (a - .5) * .34 * v, y: .001, z: z + (c - .4) * .14 * v, rx: -HP, rz: d * 6, s: 1, col: COL[i % 5] }; return { x: x + (a - .5) * .34 * v + Math.sin(u * 4 + d * 6) * .004, y: py, z: z + (c - .4) * .14 * v, rx: u * 5 + d * 6, ry: u * 4 + a * 6, s: 1, col: COL[i % 5] }; } return null; });
confetti.castShadow = true; S.add(confetti);

// ---------- Light ----------
const sun = new THREE.DirectionalLight('#fff3e0', 0); sun.castShadow = true; sun.position.set(-.35, .55, .75); sun.target.position.set(0, .05, .12); sun.shadow.mapSize.set(4096, 4096); sun.shadow.bias = -.00008; sun.shadow.normalBias = .0003; sun.shadow.radius = 4; Object.assign(sun.shadow.camera, { left: -.34, right: .34, top: .34, bottom: -.34, near: .1, far: 3 });
const spot = new THREE.SpotLight('#fff6ea', 0, 3, .75, .55, 2); spot.position.set(-.3, .42, .5); spot.target.position.set(.02, 0, .2); spot.castShadow = true; spot.shadow.mapSize.set(2048, 2048); spot.shadow.bias = -.00006; spot.shadow.normalBias = .0004; spot.shadow.radius = 5; spot.shadow.camera.near = .05; spot.shadow.camera.far = 2;
const hemi = new THREE.HemisphereLight('#dcebff', '#d8c8b8', 0), glow = new THREE.PointLight('#ffc36b', 0, .3, 2); glow.position.set(-.05, .06, .165); scene.add(sun, sun.target, spot, spot.target, hemi); S.add(glow);

// ---------- Camera: [position, target, field of view, aperture] ----------
const CAM = track([
  [0, [.07, .66, .6, 0, 0, .16, 30, 1.6]], [2, [.0, .5, .66, 0, .02, .155, 30, 1.6]], [4.1, [-.03, .2, .72, 0, .088, .08, 30, 2]], [6.4, [.075, .125, .58, .055, .085, .08, 30, 2.3]], [8.9, [-.05, .115, .57, -.035, .078, .08, 30, 2.3]], [10.2, [0, .22, .74, 0, .085, .09, 30, 1.8]],
  [11.6, [-.06, .16, .66, -.04, .085, .08, 30, 2]], [13.6, [-.09, .115, .52, -.08, .082, .09, 30, 2.4]], [16.2, [-.075, .105, .48, -.065, .082, .09, 30, 2.4]], [16.8, [.0, .12, .6, 0, .082, .09, 30, 2.2]], [17.8, [.06, .11, .51, .06, .084, .09, 30, 2.4]], [21.9, [.07, .1, .45, .062, .085, .09, 30, 2.5]], [23.4, [-.05, .13, .57, -.045, .08, .09, 30, 2.2]], [24.6, [0, .22, .74, 0, .085, .09, 30, 1.8]],
  [26.1, [-.07, .075, .66, -.02, .085, .08, 30, 2]], [29.3, [-.02, .05, .55, .005, .085, .09, 30, 2.4]], [30.9, [.07, .09, .56, .06, .112, .09, 30, 2.3]], [31.7, [.08, .115, .54, .072, .1, .09, 30, 2.4]], [33.6, [.0, .19, .72, 0, .085, .09, 30, 1.8]],
  [35.6, [.05, .14, .64, .01, .08, .08, 30, 2]], [37.6, [.015, .12, .53, .005, .075, .1, 30, 2.3]], [40.9, [.05, .105, .47, .035, .075, .1, 30, 2.5]], [42, [0, .21, .74, 0, .085, .09, 30, 1.8]],
  [43.5, [-.05, .13, .64, -.02, .085, .08, 30, 2]], [45.2, [-.05, .105, .6, -.024, .08, .08, 30, 2.3]], [48.1, [.01, .1, .57, -.014, .078, .08, 30, 2.3]], [50.6, [.02, .115, .52, .01, .074, .13, 30, 2.2]], [52.8, [0, .108, .52, -.005, .07, .15, 30, 2.4]],
  [54.2, [.03, .27, .78, 0, .07, .2, 30, 1.6]], [55.9, [.05, .33, .9, 0, .05, .2, 30, 1.4]], [57.4, [.02, .19, .74, .01, .078, .17, 30, 2]], [61, [0, .165, .67, .012, .078, .17, 30, 2.2]]]);

// ---------- Sound events ----------
const EV = [], ev = (t, type, x = {}) => EV.push({ t, type, ...x });
ev(OPEN[0], 'creak'); ev(OPEN[1] - .05, 'thump', { v: .5 }); for (const [a] of TURNS) ev(a + .45, 'page'); for (const r of pops) if (r.tin < 60) ev(r.tin + .16, 'pop', { p: r.ph / 8, v: [HIT.poster, HIT.form, HIT.plan, HIT.letter, HIT.log, ...HIT.subjects].includes(r.tin) ? 1 : .45 });
for (const t of [3.55, 11.2, 11.4, 25.7, 25.9, 35.2, 42.9, 48.2]) ev(t + .15, 'pop', { v: .7, p: .2 }); HIT.boxes.forEach((t, i) => ev(t + .1, 'pen', { i })); ev(HIT.sent + .12, 'stamp'); ev(HIT.pass[0], 'slide'); ev(HIT.back[0], 'slide'); HIT.lines.forEach(t => ev(t, 'write')); ev(HIT.due + .12, 'stamp');
bounceT.forEach(t => ev(t, 'bounce')); for (let t = 27.3; t < 29.4; t += .225) ev(t, 'step'); ev(HIT.jump[0], 'whoosh'); ev(HIT.swish, 'swish'); ev(HIT.swish + .12, 'cheer'); ev(HIT.swish + .5, 'bounce'); ev(HIT.jump[1], 'step'); HIT.hours.forEach((t, i) => ev(t + .42, 'bell', { i })); HIT.checks.forEach((t, i) => ev(t + .12, 'tick', { i }));
ev(HIT.letter + .2, 'shine'); ev(FOLD[4], 'fold'); ev(HIT.hop1[0], 'hop'); ev(HIT.hop1[1], 'step'); ev(CLOSE[0], 'creak'); ev(CLOSE[1], 'thump', { v: 1 }); ev(HIT.sign + .16, 'pop', { v: 1, p: 0 }); ev(HIT.hop2[0], 'hop'); ev(HIT.hop2[1], 'shine');
EV.sort((a, b) => a.t - b.t); window.EV = EV; window.DUR = DUR;

const tgt = new THREE.Vector3();
window.render = t => {
  // book and pages
  const closing = eio(seg(t, ...CLOSE)); book.setOpen(HP * eio(seg(t, ...OPEN)) * (1 - closing) + Math.sin(seg(t, OPEN[1] - .2, OPEN[1] + .5) * Math.PI) * -.03);
  let sp = 0, tn = -1; TURNS.forEach(([a, b], i) => { if (t >= a + .45) sp = i + 1; if (t >= a + .45 && t < b - .3 && eio(seg(t, a + .45, b - .3)) < .985) tn = i; });
  book.groundMat.map = SP[sp].ground; book.backMat.map = SP[tn >= 0 ? tn : sp].sky; book.groundMat.needsUpdate = book.backMat.needsUpdate = true;
  if (tn >= 0) { const F = book.leafFront.material, B = book.leafBack.material; F.map = F.emissiveMap = SP[tn].ground; B.map = B.emissiveMap = SP[tn + 1].sky; F.needsUpdate = B.needsUpdate = true; book.setLeaf(eio(seg(t, TURNS[tn][0] + .45, TURNS[tn][1] - .3))); } else book.setLeaf(0);
  for (const r of pops) { const k = back(seg(t, r.tin, r.tin + .5), 1.7) * (1 - eio(seg(t, r.out, r.out + .42))); r.g.visible = k > .004; r.g.rotation.x = -HP * (1 - k) * r.dir; if (r.sway) r.m.rotation.z = Math.sin(t * 1.6 + r.ph) * r.sway; }
  // cards that fill in
  form.set([...HIT.boxes.map(h => seg(t, h, h + .22)), seg(t, HIT.sent, HIT.sent + .14)]); const fm = eio(seg(t, ...HIT.pass)); pForm.g.position.x = lerp(-.055, .055, fm); pForm.g.position.y = Math.abs(Math.sin(fm * Math.PI * 2)) * .012; pForm.m.rotation.z = Math.sin(fm * Math.PI * 2) * -.06;
  plan.set([...HIT.lines.map(h => seg(t, h, h + .42)), seg(t, HIT.due, HIT.due + .14)]); const pm = eio(seg(t, ...HIT.back)); pPlan.g.position.x = lerp(.055, -.055, pm); pPlan.g.position.y = Math.abs(Math.sin(pm * Math.PI * 2)) * .012; pPlan.m.rotation.z = Math.sin(pm * Math.PI * 2) * .06;
  log.set(HIT.hours.map(h => seg(t, h, h + .42))); chk.forEach((c, i) => { c.set([seg(t, HIT.checks[i], HIT.checks[i] + .18)]); c.scale.setScalar(1 + Math.sin(seg(t, HIT.checks[i] + .08, HIT.checks[i] + .4) * Math.PI) * .07); });
  // crowd and net
  const ch = t > HIT.swish ? 1 - seg(t, 33, 33.8) : .22; crowd.forEach((r, i) => { r.m.position.y = Math.abs(Math.sin(t * (t > HIT.swish ? 8 : 3) + i * 1.4)) * .009 * ch; }); const nt = t - HIT.swish; net.m.scale.set(1 - (nt > 0 ? Math.sin(Math.min(nt, .3) / .3 * Math.PI) * .16 : 0), 1, 1); net.m.position.y = nt > 0 ? -Math.sin(nt * 16) * .004 * Math.exp(-nt * 4) : 0;
  // people and the ball
  seven.set(sevenAt(t)); teacher.set(teacherAt(t)); rival.set(rivalAt(t)); const bp = ballAt(t); ball.visible = ballSh.visible = !!bp; if (bp) { ball.position.set(bp[0], bp[1], bp[2]); ball.rotation.z = bp[3]; ballSh.position.set(bp[0], .0008, bp[2]); ballSh.material.opacity = .4 * (1 - clamp(bp[1] / .1)); }
  if (bp && t > 33.9) { ball.visible = ballSh.visible = false; } confetti.userData.update(t);
  // one tick leaves the book, waits while it closes, then takes its place beside the last line
  const h1 = seg(t, ...HIT.hop1), h2 = seg(t, ...HIT.hop2); tickG.visible = t > HIT.hop1[0]; const e1 = ss(h1), e2 = ss(h2);
  tickG.position.set(lerp(lerp(.147, .15, e1), .188, e2), lerp(lerp(PG + .05, .001, e1), PG * 2 + .001, e2) + 4 * h1 * (1 - h1) * .1 + 4 * h2 * (1 - h2) * .07, lerp(lerp(.08, .35, e1), .215, e2)); tickG.rotation.z = (1 - h1) * h1 * 4 * -.5 + Math.sin(h2 * Math.PI) * -.4 + (h2 >= 1 ? Math.sin((t - HIT.hop2[1]) * 9) * .12 * Math.exp(-(t - HIT.hop2[1]) * 3) : 0); tickG.scale.setScalar(lerp(.55, .9, e1));
  const sk = back(seg(t, HIT.sign, HIT.sign + .55), 1.6); signG.visible = sk > .004; signG.position.set(-.012, PG * 2 + .001, .19); signG.rotation.x = -HP * (1 - sk);
  // light: warm room outside the story, clear daylight inside it, evening for the study page
  const st = seg(t, OPEN[0] + .4, OPEN[1] + .8) * (1 - seg(t, CLOSE[0] + .2, CLOSE[1] + .6)), eve = seg(t, TURNS[2][0] + .6, TURNS[2][1]) * (1 - seg(t, TURNS[3][0] + .6, TURNS[3][1])), end = seg(t, 55.9, 57);
  sun.intensity = st * (2.8 - eve * 1.55) + end * .55; sun.color.set('#fffaf4').lerp(new THREE.Color('#b9a6ff'), eve * .8); spot.intensity = (1 - st) * (3.2 - end * 1.5) + st * .12 + eve * .55; hemi.intensity = .15 + st * (.5 - eve * .22) + end * .3; glow.intensity = eve * .035 * seg(t, 35.6, 36);
  scene.environmentIntensity = .42 - st * .07 - eve * .12; scene.backgroundIntensity = .3 - eve * .1;
  // camera and lens
  const c = CAM(t); cam.position.set(c[0], c[1], c[2]); tgt.set(c[3], c[4], c[5]); cam.fov = c[6]; cam.lookAt(tgt); cam.updateProjectionMatrix(); post.dof.focus = cam.position.distanceTo(tgt); post.dof.aper = c[7]; post.dof.maxCoc = 14; post.vig.uniforms.warm.value = .02; post.vig.uniforms.fade.value = seg(t, 0, .35) * (1 - seg(t, DUR - .45, DUR - .05)); post.bloom.strength = .2;
  scene.updateMatrixWorld(true); post.composer.render();
  // subtitles
  OX.clearRect(0, 0, W, H); const s = SUBS.find(s => t >= s.t0 && t < s.t1); if (s && s.t0 < 56) { OX.globalAlpha = Math.min(seg(t, s.t0, s.t0 + .12), 1 - seg(t, s.t1 - .12, s.t1)); OX.font = '500 46px Fredoka'; OX.textAlign = 'center'; OX.textBaseline = 'middle'; OX.lineJoin = 'round'; OX.lineWidth = 13; OX.strokeStyle = '#2c1e1a'; OX.shadowColor = 'rgba(0,0,0,.35)'; OX.shadowBlur = 12; OX.strokeText(s.text, W / 2, 1002); OX.shadowBlur = 0; OX.fillStyle = '#fff8e6'; OX.fillText(s.text, W / 2, 1002); OX.globalAlpha = 1; }
};
window.render(0); window.READY = true;
