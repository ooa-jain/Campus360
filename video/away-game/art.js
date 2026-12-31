// Every drawing in "Away Game": the people, the props and the book's pages. Written for this film.
import { mulberry, TAU, clamp } from './engine/lib.js';
import { cv, finishCut, sh, crescent, paperFill, INK, GRAIN, rr } from './engine/paper.js';
import { BW, BD } from './engine/book.js';

export const NAVY = '#22315f', GOLD = '#f5b62c', GREEN = '#3f9e58', RED = '#d9513c', CREAM = '#fff8e6';
const PPM = 5200;

// ---------- People ----------
export const PW = 900, PH = 1240, FEET = 1170;
export const LOOKS = {
  seven: { skin: '#a9693f', skinS: '#8c5230', hair: '#2c1d1a', top: GOLD, topS: '#d8942a', trim: NAVY, legs: NAVY, shoe: '#e4573d', number: '7', hairdo: 'curls' },
  teacher: { skin: '#c68a5c', skinS: '#a86e44', hair: '#3a3038', top: '#2f8f8a', topS: '#22706d', trim: '#f2d06b', legs: '#f4ead2', shoe: '#7a4630', hairdo: 'bun', glasses: true, long: true, scarf: '#e8795a' },
  rival: { skin: '#d49a6b', skinS: '#b67d50', hair: '#5a3522', top: '#4a78c8', topS: '#365ea6', trim: '#ffffff', legs: '#2f4f8f', shoe: '#f4efe2', number: '4', hairdo: 'crop' },
};
function limb(a, x0, y0, ang, bend, l1, l2, w, col, hand) {
  const x1 = x0 + Math.sin(ang) * l1, y1 = y0 + Math.cos(ang) * l1, x2 = x1 + Math.sin(ang + bend) * l2, y2 = y1 + Math.cos(ang + bend) * l2;
  for (const [lw, c] of [[w + 14, INK], [w, col]]) { a.beginPath(); a.moveTo(x0, y0); a.lineTo(x1, y1); a.lineTo(x2, y2); a.lineWidth = lw; a.strokeStyle = c; a.lineCap = a.lineJoin = 'round'; a.stroke(); }
  if (hand) { a.beginPath(); a.arc(x2, y2, w * .62, 0, TAU); sh(a, hand, 7); }
  return [x2, y2];
}
export function ballAt(a, x, y, r, spin = 0) {
  a.save(); a.translate(x, y); a.rotate(spin);
  a.beginPath(); a.arc(0, 0, r, 0, TAU); sh(a, '#e8822e', 9);
  a.beginPath(); a.moveTo(-r, 0); a.lineTo(r, 0); a.moveTo(0, -r); a.lineTo(0, r); a.moveTo(-r * .72, -r * .7); a.quadraticCurveTo(-r * .2, 0, -r * .72, r * .7); a.moveTo(r * .72, -r * .7); a.quadraticCurveTo(r * .2, 0, r * .72, r * .7);
  a.lineWidth = 6; a.strokeStyle = INK; a.stroke(); a.restore();
}
// pose: walk, stride, aL/aR (arm angle from hanging, + = outwards), bL/bR (elbow), eyes, mouth, look, lean, ball ('R' | 'both'), sit
export function person(x, kind, p = {}) {
  const S = LOOKS[kind], { walk = 0, stride = 0, aL = .25, aR = .25, bL = 0, bR = 0, mouth = 'smile', eyes = 'open', look = 0, blink = 0, lean = 0, ball = '', tuck = 0 } = p;
  x.clearRect(0, 0, PW, PH);
  const W = cv(PW, PH), a = W.getContext('2d');
  a.save(); a.translate(450, FEET); a.rotate(lean); a.translate(-450, -FEET);
  // legs
  const s = Math.sin(walk) * stride * .62;
  for (const [hx, an, kn] of [[408, s, Math.max(0, -Math.cos(walk)) * stride * .9 + tuck], [492, -s, Math.max(0, Math.cos(walk)) * stride * .9 + tuck]]) {
    const [fx, fy] = limb(a, hx, 905, an + tuck * .35, -kn, 110, 112, 46, S.long ? S.legs : S.skin);
    a.beginPath(); a.ellipse(fx + 16, fy + 12, 52, 28, -kn * .4, 0, TAU); sh(a, S.shoe, 8);
  }
  const hands = [];
  // arm behind the body
  hands[0] = limb(a, 368, 655, -aL, -bL, 98, 92, 40, S.long ? S.top : S.skin, S.skin);
  if (ball !== 'both') hands[1] = limb(a, 532, 655, aR, bR, 98, 92, 40, S.long ? S.top : S.skin, S.skin);
  // shorts or long shirt, then the top
  if (!S.long) { a.beginPath(); a.moveTo(352, 810); a.lineTo(548, 810); a.lineTo(566, 962); a.lineTo(464, 962); a.lineTo(450, 900); a.lineTo(436, 962); a.lineTo(334, 962); a.closePath(); sh(a, S.legs, 9); }
  const hem = S.long ? 985 : 845, fl = S.long ? 46 : 8;
  const top = () => { a.beginPath(); a.moveTo(372, 600); a.quadraticCurveTo(450, 632, 528, 600); a.quadraticCurveTo(560, 620, 556, 690); a.lineTo(552 + fl, hem); a.quadraticCurveTo(450, hem + 26, 348 - fl, hem); a.lineTo(344, 690); a.quadraticCurveTo(340, 620, 372, 600); a.closePath(); };
  crescent(a, top, S.topS, -26, 0, S.top); top(); sh(a, null, 9);
  a.save(); top(); a.clip();
  a.strokeStyle = S.trim; a.lineWidth = 15;
  if (S.long) { a.beginPath(); a.moveTo(300, hem - 18); a.quadraticCurveTo(450, hem + 8, 620, hem - 18); a.stroke(); a.beginPath(); a.moveTo(380, 590); a.quadraticCurveTo(460, 760, 590, 840); a.lineWidth = 74; a.strokeStyle = S.scarf; a.stroke(); }
  else { a.beginPath(); a.moveTo(362, 590); a.lineTo(362, 860); a.moveTo(538, 590); a.lineTo(538, 860); a.stroke(); a.fillStyle = S.trim; a.font = '190px "Lilita One"'; a.textAlign = 'center'; a.textBaseline = 'middle'; a.fillText(S.number, 450, 744); }
  a.restore();
  // head
  if (S.hairdo === 'bun') { a.beginPath(); a.arc(450, 196, 74, 0, TAU); sh(a, S.hair, 9); }
  const head = () => { a.beginPath(); a.ellipse(450, 420, 190, 186, 0, 0, TAU); };
  for (const e of [-1, 1]) { a.beginPath(); a.ellipse(450 + e * 188, 440, 30, 38, 0, 0, TAU); sh(a, S.skin, 8); }
  crescent(a, head, S.skinS, -24, -18, S.skin); head(); sh(a, null, 10);
  const hair = () => {
    a.beginPath();
    if (S.hairdo === 'curls') { const n = 9; for (let i = 0; i <= n; i++) { const an = Math.PI * (1.02 + i / n * .96), cx = 450 + Math.cos(an) * 184, cy = 398 + Math.sin(an) * 176; a.moveTo(cx + 66, cy); a.arc(cx, cy, 66, 0, TAU); } a.moveTo(590, 318); a.ellipse(450, 296, 160, 78, 0, 0, TAU); }
    else { a.moveTo(258, 430); a.bezierCurveTo(240, 180, 660, 180, 642, 430); a.bezierCurveTo(620, 330, 540, 300, S.hairdo === 'bun' ? 470 : 420, 296); a.bezierCurveTo(380, 330, 290, 340, 258, 430); a.closePath(); }
  };
  if (S.hairdo === 'curls') { hair(); a.lineWidth = 18; a.strokeStyle = INK; a.stroke(); hair(); a.fillStyle = S.hair; a.fill(); a.beginPath(); a.moveTo(270, 372); a.quadraticCurveTo(450, 300, 630, 372); a.lineWidth = 26; a.strokeStyle = '#e4573d'; a.stroke(); }
  else { hair(); sh(a, S.hair, 9); }
  // face
  const lx = look * 26;
  a.fillStyle = 'rgba(220,80,60,.28)'; for (const e of [-1, 1]) { a.beginPath(); a.ellipse(450 + lx + e * 112, 500, 34, 20, 0, 0, TAU); a.fill(); }
  a.strokeStyle = INK; a.lineCap = 'round';
  for (const e of [-1, 1]) {
    const ex = 450 + lx + e * 66, ey = 436;
    if (eyes === 'happy') { a.beginPath(); a.moveTo(ex - 26, ey + 8); a.quadraticCurveTo(ex, ey - 34, ex + 26, ey + 8); a.lineWidth = 12; a.stroke(); }
    else if (blink > .5) { a.beginPath(); a.moveTo(ex - 24, ey); a.lineTo(ex + 24, ey); a.lineWidth = 11; a.stroke(); }
    else { const w = eyes === 'wide' ? 1.2 : 1; a.beginPath(); a.ellipse(ex + look * 5, ey + (eyes === 'down' ? 10 : 0), 18 * w, 29 * w, 0, 0, TAU); a.fillStyle = INK; a.fill(); a.beginPath(); a.arc(ex + look * 5 - 5, ey - 12 * w + (eyes === 'down' ? 12 : 0), 7, 0, TAU); a.fillStyle = '#fff'; a.fill(); }
    if (S.glasses) { a.beginPath(); a.arc(ex, ey + 2, 50, 0, TAU); a.lineWidth = 9; a.strokeStyle = '#4a2f28'; a.stroke(); }
    if (eyes === 'wide') { a.beginPath(); a.moveTo(ex - e * 26, ey - 66); a.lineTo(ex + e * 24, ey - 52); a.lineWidth = 11; a.strokeStyle = INK; a.stroke(); }
  }
  if (S.glasses) { a.beginPath(); a.moveTo(450 + lx - 16, 434); a.lineTo(450 + lx + 16, 434); a.lineWidth = 9; a.stroke(); }
  const mx = 450 + lx, my = 530; a.lineWidth = 10; a.strokeStyle = INK;
  a.beginPath();
  if (mouth === 'smile') { a.moveTo(mx - 38, my - 6); a.quadraticCurveTo(mx, my + 30, mx + 38, my - 6); a.stroke(); }
  else if (mouth === 'open') { a.moveTo(mx - 46, my - 14); a.quadraticCurveTo(mx, my + 74, mx + 46, my - 14); a.closePath(); sh(a, '#7c2626', 8); }
  else if (mouth === 'o') { a.ellipse(mx, my + 4, 17, 21, 0, 0, TAU); sh(a, '#7c2626', 8); }
  else { a.moveTo(mx - 34, my + 10); a.quadraticCurveTo(mx, my - 14, mx + 34, my + 10); a.stroke(); }
  if (ball === 'both') { hands[1] = limb(a, 532, 655, aR, bR, 98, 92, 40, S.long ? S.top : S.skin, S.skin); }
  if (ball) { const h = ball === 'both' ? [(hands[0][0] + hands[1][0]) / 2, (hands[0][1] + hands[1][1]) / 2 - 34] : [hands[1][0] + 8, hands[1][1] - 66]; ballAt(a, h[0], h[1], 74, p.spin || 0); }
  a.restore();
  x.drawImage(finishCut(W, 15, { grainA: .7 }), 0, 0);
}

// ---------- Cards and props ----------
export function cut(wm, hm, draw, o = {}) {
  const pad = 30, w = Math.ceil(wm * PPM) + pad * 2, h = Math.ceil(hm * PPM) + pad * 2, c = cv(w, h), x = c.getContext('2d'); x.translate(pad, pad);
  draw(x, w - pad * 2, h - pad * 2);
  return { c: finishCut(c, o.border ?? 13, o), w: w / PPM, h: h / PPM, ax: .5, ay: 1 - pad / h };
}
const txt = (x, s, px, py, size, col, o = {}) => { x.fillStyle = col; x.font = `${o.w || ''} ${size}px "${o.f || 'Lilita One'}"`; x.textAlign = o.al || 'center'; x.textBaseline = 'middle'; x.fillText(s, px, py, o.max); };
export const tick = (x, cx, cy, r, col, k = 1, lw = r * .42) => {   // drawn on as k goes 0→1
  const P = [[-.62, .05], [-.16, .52], [.7, -.55]], A = .32, pts = k < A ? [P[0], [P[0][0] + (P[1][0] - P[0][0]) * k / A, P[0][1] + (P[1][1] - P[0][1]) * k / A]] : [P[0], P[1], [P[1][0] + (P[2][0] - P[1][0]) * (k - A) / (1 - A), P[1][1] + (P[2][1] - P[1][1]) * (k - A) / (1 - A)]];
  if (k <= 0) return; x.beginPath(); pts.forEach((q, i) => x[i ? 'lineTo' : 'moveTo'](cx + q[0] * r, cy + q[1] * r)); x.lineWidth = lw; x.strokeStyle = col; x.lineCap = x.lineJoin = 'round'; x.stroke();
};
export const subject = (name, time, col, icon) => cut(.074, .074, (x, W, H) => {
  rr(x, 0, 0, W, H, 26); sh(x, col, 9); rr(x, 22, 22, W - 44, H * .56, 14); sh(x, CREAM, 6);
  x.save(); x.translate(W / 2, 22 + H * .28); icon(x); x.restore();
  txt(x, name, W / 2, H * .73, 52, '#fff', { max: W - 40 }); txt(x, time, W / 2, H * .89, 36, '#fff', { f: 'Fredoka', w: 600 });
});
export const icons = {
  fin: x => { [40, 74, 110].forEach((h, i) => { x.beginPath(); x.rect(-84 + i * 60, 62 - h, 44, h); sh(x, ['#f5b62c', '#e8822e', '#3f9e58'][i], 7); }); },
  mkt: x => { x.beginPath(); x.moveTo(-70, -18); x.lineTo(20, -60); x.lineTo(20, 56); x.lineTo(-70, 22); x.closePath(); sh(x, '#e4573d', 8); for (const r of [34, 62]) { x.beginPath(); x.arc(28, 0, r, -.6, .6); x.lineWidth = 9; x.strokeStyle = INK; x.stroke(); } },
  ob: x => { for (const [px, c] of [[-58, '#4a78c8'], [58, '#f5b62c'], [0, '#3f9e58']]) { x.beginPath(); x.arc(px, 66, 44, Math.PI, 0); x.closePath(); sh(x, c, 7); x.beginPath(); x.arc(px, -2, 28, 0, TAU); sh(x, '#c68a5c', 7); } },
};
export const board = () => cut(.21, .1, (x, W, H) => {
  rr(x, 0, 0, W, H, 16); sh(x, '#9a6a3c', 9); rr(x, 26, 26, W - 52, H - 52, 8); sh(x, '#2f5d4c', 6);
  x.globalAlpha = .92; txt(x, 'NEXT FRIDAY', W / 2, H * .5, 118, '#f3f6ea'); x.globalAlpha = 1;
});
export const poster = () => cut(.1, .135, (x, W, H) => {
  rr(x, 0, 0, W, H, 18); sh(x, RED, 9);
  x.save(); rr(x, 0, 0, W, H, 18); x.clip(); x.fillStyle = 'rgba(255,255,255,.14)'; for (let i = 0; i < 18; i += 2) { x.beginPath(); x.moveTo(W / 2, H * .56); x.arc(W / 2, H * .56, W * 1.2, i / 18 * TAU, (i + 1) / 18 * TAU); x.fill(); } x.restore();
  txt(x, 'MATCH', W / 2, H * .14, 118, CREAM, { max: W - 50 }); txt(x, 'DAY', W / 2, H * .285, 96, GOLD);
  ballAt(x, W / 2, H * .6, W * .26, .3); txt(x, 'FRIDAY', W / 2, H * .9, 72, CREAM);
});
export const windowCard = night => cut(.1, .11, (x, W, H) => {
  rr(x, 0, 0, W, H, 14); sh(x, night ? '#6b4f8f' : '#fff3d6', 9); rr(x, 30, 30, W - 60, H - 60, 8); sh(x, night ? '#26305f' : '#a8dcf0', 7);
  if (night) { x.beginPath(); x.arc(W * .66, H * .33, 52, 0, TAU); x.fillStyle = '#ffeeb4'; x.fill(); x.beginPath(); x.arc(W * .66 - 22, H * .33 - 12, 44, 0, TAU); x.fillStyle = '#26305f'; x.fill(); for (const [a, b] of [[.25, .25], [.35, .6], [.75, .7], [.2, .8]]) { x.beginPath(); x.arc(W * a, H * b, 7, 0, TAU); x.fillStyle = '#fff'; x.fill(); } }
  else { x.fillStyle = '#fff'; for (const [a, b, r] of [[.3, .35, 30], [.38, .32, 40], [.48, .36, 30], [.66, .62, 26], [.74, .6, 34]]) { x.beginPath(); x.arc(W * a, H * b, r, 0, TAU); x.fill(); } }
  x.beginPath(); x.moveTo(W / 2, 30); x.lineTo(W / 2, H - 30); x.moveTo(30, H / 2); x.lineTo(W - 30, H / 2); x.lineWidth = 18; x.strokeStyle = night ? '#6b4f8f' : '#fff3d6'; x.stroke();
});
export const plant = () => cut(.05, .075, (x, W, H) => {
  for (const [an, l] of [[-.8, .5], [-.4, .62], [0, .68], [.4, .62], [.8, .5]]) { x.save(); x.translate(W / 2, H * .66); x.rotate(an); x.beginPath(); x.moveTo(0, 0); x.quadraticCurveTo(44, -H * l * .5, 0, -H * l * .92); x.quadraticCurveTo(-44, -H * l * .5, 0, 0); sh(x, '#5aa860', 7); x.restore(); }
  x.beginPath(); x.moveTo(W * .22, H * .62); x.lineTo(W * .78, H * .62); x.lineTo(W * .68, H); x.lineTo(W * .32, H); x.closePath(); sh(x, '#d9713c', 8);
});
export const crowdRow = (seed, n, cols) => cut(.4, .05, (x, W, H) => {
  const R = mulberry(seed), sk = ['#a9693f', '#c68a5c', '#8c5230', '#d9a377'];
  for (let i = 0; i < n; i++) { const px = (i + .5) / n * W, y = H * .42 + R() * 22, c = cols[(R() * cols.length) | 0]; if (R() < .45) for (const e of [-1, 1]) { x.beginPath(); x.moveTo(px + e * 40, y + 90); x.lineTo(px + e * 62, y - 50); x.lineWidth = 30; x.strokeStyle = INK; x.lineCap = 'round'; x.stroke(); x.lineWidth = 18; x.strokeStyle = c; x.stroke(); }
    x.beginPath(); x.arc(px, y + 120, 66, Math.PI, 0); x.lineTo(px + 66, H + 10); x.lineTo(px - 66, H + 10); x.closePath(); sh(x, c, 7); x.beginPath(); x.arc(px, y, 46, 0, TAU); sh(x, sk[(R() * 4) | 0], 7); x.beginPath(); x.arc(px, y - 8, 46, Math.PI * 1.02, -.06); x.closePath(); x.fillStyle = INK; x.fill(); x.beginPath(); x.arc(px, y + 12, 15, 0, Math.PI); x.fillStyle = '#7c2626'; x.fill(); }
});
// the hoop in two layers, so the ball passes between the board and the net
export const hoopBack = () => cut(.085, .185, (x, W, H) => {
  x.beginPath(); x.rect(W * .5 - 17, H * .3, 34, H * .7); sh(x, '#8b95a8', 8);
  rr(x, 0, 0, W, H * .33, 14); sh(x, CREAM, 9); x.beginPath(); x.rect(W * .33, H * .13, W * .34, H * .13); x.lineWidth = 12; x.strokeStyle = RED; x.stroke();
});
export const net = () => cut(.044, .038, (x, W, H) => {
  x.strokeStyle = '#fffdf4'; x.lineWidth = 9; for (let i = 0; i <= 5; i++) { x.beginPath(); x.moveTo(W * i / 5, 14); x.lineTo(W * (.2 + .6 * (i + (i < 5 ? 1 : 0)) / 5), H); x.moveTo(W * i / 5, 14); x.lineTo(W * (.2 + .6 * (i - (i ? 1 : 0)) / 5), H); x.stroke(); }
  x.beginPath(); x.moveTo(6, 12); x.lineTo(W - 6, 12); x.lineWidth = 26; x.strokeStyle = INK; x.lineCap = 'round'; x.stroke(); x.lineWidth = 14; x.strokeStyle = '#e4573d'; x.stroke();
}, { border: 5 });
export const ballCard = () => cut(.0082, .0082, () => {}, {}) && (() => { const c = cv(220, 220), x = c.getContext('2d'); ballAt(x, 110, 110, 88); return { c: finishCut(c, 13), w: .0117, h: .0117, ax: .5, ay: .5 }; })();
export const deskCard = () => cut(.15, .045, (x, W, H) => {
  x.beginPath(); x.rect(W * .06 + 30, 40, W * .88 - 60, H * .66); sh(x, '#b8744a', 8);
  x.beginPath(); x.rect(W * .06, 40, 46, H - 40); sh(x, '#a8643c', 8); x.beginPath(); x.rect(W * .94 - 46, 40, 46, H - 40); sh(x, '#a8643c', 8); rr(x, 0, 0, W, 64, 14); sh(x, '#cf8850', 9);
});
export const bookStack = () => cut(.05, .03, (x, W, H) => { [['#e4573d', 0, 1], ['#f5b62c', .08, .86], ['#4a78c8', .03, .9]].forEach(([c, o, w], i) => { rr(x, W * o, H - (i + 1) * H / 3, W * w, H / 3 - 4, 8); sh(x, c, 7); x.beginPath(); x.rect(W * o + 26, H - (i + 1) * H / 3 + 14, W * w * .2, 10); x.fillStyle = CREAM; x.fill(); }); });
export const lampCard = () => cut(.045, .07, (x, W, H) => {
  x.beginPath(); x.moveTo(W * .5, H * .96); x.lineTo(W * .7, H * .55); x.lineTo(W * .4, H * .22); x.lineWidth = 26; x.strokeStyle = INK; x.lineJoin = x.lineCap = 'round'; x.stroke(); x.lineWidth = 13; x.strokeStyle = GOLD; x.stroke();
  x.save(); x.translate(W * .4, H * .22); x.rotate(.5); x.beginPath(); x.moveTo(-26, -34); x.lineTo(26, -34); x.lineTo(70, 46); x.lineTo(-70, 46); x.closePath(); sh(x, RED, 8); x.restore(); x.beginPath(); x.ellipse(W * .5, H * .97, 62, 16, 0, 0, TAU); sh(x, GOLD, 7);
});
export const bunting = () => cut(.38, .05, (x, W, H) => {
  const L = 'FRIDAY', n = 10; x.beginPath(); x.moveTo(0, 8); x.quadraticCurveTo(W / 2, 62, W, 8); x.lineWidth = 10; x.strokeStyle = INK; x.stroke();
  for (let i = 0; i < n; i++) { const u = (i + .5) / n, px = u * W, py = 8 + 4 * 27 * u * (1 - u), c = [RED, GOLD, '#4a78c8', '#e8822e'][i % 4]; x.beginPath(); x.moveTo(px - 84, py); x.lineTo(px + 84, py); x.lineTo(px, py + 190); x.closePath(); sh(x, c, 8); if (i > 1 && i < 8) txt(x, L[i - 2], px, py + 62, 88, CREAM); }
});
export const tickCard = () => cut(.056, .05, (x, W, H) => { tick(x, W / 2, H / 2, W * .44, INK, 1, 92); tick(x, W / 2, H / 2, W * .44, GREEN, 1, 70); }, { border: 15 });
export const letter = () => cut(.15, .108, (x, W, H) => {
  rr(x, 0, 0, W, H, 10); sh(x, '#fffaf0', 9); x.strokeStyle = '#c99a2e'; x.lineWidth = 7; x.strokeRect(26, 26, W - 52, H - 52); x.lineWidth = 3; x.strokeRect(40, 40, W - 80, H - 80);
  txt(x, 'Letter of', W / 2, H * .2, 54, NAVY, { f: 'IM Fell English' }); txt(x, 'RECOGNITION', W / 2, H * .37, 84, NAVY);
  txt(x, 'Number Seven', W / 2, H * .57, 66, INK, { f: 'IM Fell English' });
  x.strokeStyle = '#c8bda6'; x.lineWidth = 6; for (const [y, a, b] of [[.71, .17, .7], [.8, .17, .62]]) { x.beginPath(); x.moveTo(W * a, H * y); x.lineTo(W * b, H * y); x.stroke(); }
  x.beginPath(); for (let i = 0; i < 32; i++) { const an = i / 32 * TAU, r = i % 2 ? 60 : 72; x.lineTo(W * .83 + Math.cos(an) * r, H * .76 + Math.sin(an) * r); } x.closePath(); sh(x, GOLD, 7); tick(x, W * .83, H * .76, 40, '#fff', 1, 17);
});
export const signCard = () => cut(.34, .098, (x, W, H) => {
  rr(x, 0, 0, W, H, 30); sh(x, NAVY, 10); x.lineWidth = 6; x.strokeStyle = GOLD; rr(x, 24, 24, W - 48, H - 48, 18); x.stroke();
  txt(x, 'PERFORM THE BEST.', W / 2, H * .25, 122, CREAM); txt(x, 'RAISE THE BAR.', W / 2, H * .52, 122, GOLD); txt(x, 'EAA & AoL portal  ·  Center for Management Studies', W / 2, H * .78, 56, CREAM, { f: 'Fredoka', w: 500, max: W - 120 });
});

// ---------- Cards that change while you watch: draw(canvasContext, W, H, state) ----------
export const LIVE = {
  form: { w: .108, h: .14, draw(x, W, H, s) {
    rr(x, 0, 0, W, H, 16); sh(x, '#fffaf0', 9); x.save(); rr(x, 0, 0, W, H, 16); x.clip(); x.fillStyle = '#4a78c8'; x.fillRect(0, 0, W, 118); x.restore(); rr(x, 0, 0, W, H, 16); sh(x, null, 9);
    txt(x, 'REQUEST', W / 2, 62, 80, '#fff'); txt(x, 'Basketball match', 34, 176, 52, NAVY, { f: 'Fredoka', w: 600, al: 'left' }); txt(x, 'Next Friday', 34, 238, 44, '#6b5a50', { f: 'Fredoka', w: 500, al: 'left' });
    x.fillStyle = '#e6dcc6'; x.fillRect(34, 280, W - 68, 6); txt(x, 'Classes missed', 34, 324, 42, '#6b5a50', { f: 'Fredoka', w: 500, al: 'left' });
    ['Finance', 'Marketing', 'Org. Behaviour'].forEach((n, i) => { const y = 402 + i * 88; rr(x, 36, y - 30, 60, 60, 10); sh(x, '#fff', 7); tick(x, 68, y - 2, 38, RED, s[i], 16); txt(x, n, 120, y + 2, 52, INK, { f: 'Fredoka', w: 600, al: 'left', max: W - 150 }); });
    if (s[3] > 0) { x.save(); x.translate(W * .68, H * .915); x.rotate(-.1); x.globalAlpha = clamp(s[3] * 2); const k = 1.7 - .7 * s[3]; x.scale(k, k); rr(x, -112, -38, 224, 76, 14); x.lineWidth = 9; x.strokeStyle = GREEN; x.stroke(); txt(x, 'SENT', 0, 2, 64, GREEN); x.restore(); }
  } },
  plan: { w: .108, h: .14, draw(x, W, H, s) {
    rr(x, 0, 0, W, H, 16); sh(x, '#fffaf0', 9); x.save(); rr(x, 0, 0, W, H, 16); x.clip(); x.fillStyle = '#2f8f8a'; x.fillRect(0, 0, W, 118); x.restore(); rr(x, 0, 0, W, H, 16); sh(x, null, 9);
    txt(x, 'THE PLAN', W / 2, 62, 80, '#fff');
    [['Finance', 'Read chapter 4'], ['Marketing', 'One case note'], ['Org. Behaviour', 'Worksheet 3']].forEach(([a, b], i) => { const y = 178 + i * 134; x.save(); x.beginPath(); x.rect(0, y - 40, 34 + (W - 40) * s[i], 120); x.clip(); txt(x, a, 34, y, 52, NAVY, { f: 'Fredoka', w: 600, al: 'left' }); txt(x, b, 34, y + 54, 46, '#6b5a50', { f: 'Fredoka', w: 500, al: 'left' }); x.restore(); });
    if (s[3] > 0) { x.save(); x.globalAlpha = clamp(s[3] * 2); x.translate(W / 2, H - 92); const k = 1.4 - .4 * s[3]; x.scale(k, k); rr(x, -W / 2 + 34, -44, W - 68, 88, 18); sh(x, GOLD, 8); txt(x, 'DUE WEDNESDAY', 0, 2, 56, NAVY); x.restore(); }
  } },
  log: { w: .13, h: .12, draw(x, W, H, s) {
    rr(x, 0, 0, W, H, 16); sh(x, '#fffaf0', 9); txt(x, 'STUDY LOG', W / 2, 74, 88, NAVY);
    for (let i = 0; i < 6; i++) { const cx = W * (.2 + (i % 3) * .3), cy = 220 + ((i / 3) | 0) * 190, r = 74; x.beginPath(); x.arc(cx, cy, r, 0, TAU); sh(x, '#efe6d2', 8); if (s[i] > 0) { x.beginPath(); x.moveTo(cx, cy); x.arc(cx, cy, r - 4, -Math.PI / 2, -Math.PI / 2 + TAU * s[i]); x.closePath(); x.fillStyle = GOLD; x.fill(); } if (s[i] >= 1) tick(x, cx, cy, 44, NAVY, 1, 18); x.beginPath(); x.arc(cx, cy, r, 0, TAU); sh(x, null, 8); }
    txt(x, `${s.filter(v => v >= 1).length} of 6 hours`, W / 2, H - 58, 58, '#6b5a50', { f: 'Fredoka', w: 600 });
  } },
};
['Learning|loss', 'Attendance|', 'Class|performance', 'Continuous|assessment'].forEach((n, i) => { const [a, b] = n.split('|');
  LIVE['chk' + i] = { w: .078, h: .107, draw(x, W, H, s) {
    const on = s[0] > 0; rr(x, 0, 0, W, H, 20); sh(x, ['#f5b62c', '#e8795a', '#4a78c8', '#b07cc6'][i], 9); rr(x, 22, 22, W - 44, W - 44, 16); sh(x, CREAM, 7);
    if (on) tick(x, W / 2, W / 2, W * .33, GREEN, s[0], 56);
    const c = i === 0 ? NAVY : '#fff'; if (b) { txt(x, a, W / 2, W + 26, 48, c, { f: 'Fredoka', w: 600, max: W - 24 }); txt(x, b, W / 2, W + 76, 48, c, { f: 'Fredoka', w: 600, max: W - 24 }); } else txt(x, a, W / 2, W + 50, 54, c, { f: 'Fredoka', w: 600, max: W - 24 });
  } }; });

// ---------- Book pages ----------
const PX = 2048, PY = Math.round(2048 * BD / BW);
function page(fn) { const c = cv(PX, PY), x = c.getContext('2d'); fn(x); x.save(); x.globalAlpha = .7; x.fillStyle = x.createPattern(GRAIN, 'repeat'); x.fillRect(0, 0, PX, PY); x.restore(); return c; }
const planks = (x, a, b, n, seed) => { paperFill(x, PX, PY, a, seed); const R = mulberry(seed); for (let i = 0; i < n; i++) { const y = i / n * PY; x.fillStyle = b; x.globalAlpha = .12 + R() * .3; x.fillRect(0, y, PX, PY / n); x.globalAlpha = .55; x.fillRect(0, y, PX, 4); for (let k = 0; k < 3; k++) x.fillRect(R() * PX, y, 4, PY / n); } x.globalAlpha = 1; };
const wall = (x, a, b, line, seed) => { paperFill(x, PX, PY, a, seed); x.fillStyle = b; x.fillRect(0, PY * .74, PX, PY * .26); x.fillStyle = line; x.fillRect(0, PY * .73, PX, 14); };
export const SPREADS = () => [
  { sky: page(x => { wall(x, '#f8dc8e', '#eebf5f', '#c98f35', 3); x.fillStyle = 'rgba(255,255,255,.22)'; for (let i = 0; i < 16; i++) x.fillRect(i * 128, 0, 46, PY * .73); }), ground: page(x => planks(x, '#e9b866', '#b97f35', 9, 4)) },
  { sky: page(x => { paperFill(x, PX, PY, '#a9d4ee', 5); x.strokeStyle = 'rgba(255,255,255,.5)'; x.lineWidth = 5; for (let i = 0; i < PX; i += 92) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, PY); x.stroke(); } for (let i = 0; i < PY; i += 92) { x.beginPath(); x.moveTo(0, i); x.lineTo(PX, i); x.stroke(); } }),
    ground: page(x => { paperFill(x, PX, PY, '#6fa9d8', 6); x.strokeStyle = 'rgba(255,255,255,.75)'; x.lineWidth = 14; x.setLineDash([46, 34]); x.lineCap = 'round'; x.beginPath(); x.moveTo(330, PY * .62); x.bezierCurveTo(800, PY * .74, 1250, PY * .74, 1720, PY * .62); x.stroke(); }) },
  { sky: page(x => { paperFill(x, PX, PY, '#c2452f', 7); for (let r = 0; r < 4; r++) { x.fillStyle = ['#a83826', '#b94029', '#cc5333', '#dd6a3d'][r]; x.fillRect(0, PY * (.3 + r * .15), PX, PY * .16); } const R = mulberry(8); for (let i = 0; i < 260; i++) { const r = (R() * 4) | 0; x.beginPath(); x.arc(R() * PX, PY * (.34 + r * .15) + R() * 60, 24, 0, TAU); x.fillStyle = ['#f5b62c', '#f6d9a8', '#7c2b22', '#f08a4a'][(R() * 4) | 0]; x.globalAlpha = .5; x.fill(); } x.globalAlpha = 1;
      for (const px of [.2, .5, .8]) { const g = x.createRadialGradient(PX * px, 60, 10, PX * px, 60, 520); g.addColorStop(0, 'rgba(255,240,190,.75)'); g.addColorStop(1, 'rgba(255,240,190,0)'); x.fillStyle = g; x.fillRect(0, 0, PX, PY); } }),
    ground: page(x => { planks(x, '#eda55c', '#c9743a', 12, 9); x.strokeStyle = '#fff5e0'; x.lineWidth = 16; x.strokeRect(70, 70, PX - 140, PY - 140); x.beginPath(); x.moveTo(PX * .42, 70); x.lineTo(PX * .42, PY - 70); x.stroke(); x.beginPath(); x.arc(PX * .42, PY / 2, 210, 0, TAU); x.stroke(); x.beginPath(); x.arc(PX - 70, PY / 2, 470, Math.PI / 2, Math.PI * 1.5); x.stroke(); }) },
  { sky: page(x => { wall(x, '#8f78bd', '#6f579c', '#553f80', 11); x.fillStyle = 'rgba(255,255,255,.10)'; for (let j = 0; j < 6; j++) for (let i = 0; i < 14; i++) { x.beginPath(); x.arc(i * 150 + (j % 2) * 75 + 40, j * 160 + 70, 15, 0, TAU); x.fill(); } }), ground: page(x => { planks(x, '#a8875e', '#7a5a3c', 9, 12); x.beginPath(); x.ellipse(PX / 2, PY * .55, 820, 420, 0, 0, TAU); x.fillStyle = '#c35a6e'; x.fill(); x.lineWidth = 26; x.strokeStyle = '#f3cf9a'; x.beginPath(); x.ellipse(PX / 2, PY * .55, 760, 370, 0, 0, TAU); x.stroke(); }) },
  { sky: page(x => { paperFill(x, PX, PY, '#bfe3c0', 13); x.fillStyle = 'rgba(255,255,255,.35)'; for (let i = 0; i < 24; i += 2) { x.beginPath(); x.moveTo(PX / 2, PY); x.arc(PX / 2, PY, 2200, Math.PI + i / 24 * Math.PI, Math.PI + (i + 1) / 24 * Math.PI); x.fill(); } }), ground: page(x => { paperFill(x, PX, PY, '#86c48c', 14); const R = mulberry(15); for (let i = 0; i < 90; i++) { x.save(); x.translate(R() * PX, R() * PY); x.rotate(R() * 6); x.fillStyle = [GOLD, '#fff', '#e8795a', '#4a78c8'][(R() * 4) | 0]; x.globalAlpha = .75; x.fillRect(-16, -7, 32, 14); x.restore(); } }) },
];

// ---------- Cover ----------
export function cover() {
  const w = 2048, h = Math.round(2048 * BD / BW), c = cv(w, h), x = c.getContext('2d'), m = cv(w, h), y = m.getContext('2d'), R = mulberry(3);
  x.fillStyle = NAVY; x.fillRect(0, 0, w, h);
  for (let i = 0; i < h; i += 3) { x.fillStyle = `rgba(0,0,0,${.05 + R() * .08})`; x.fillRect(0, i, w, 1.2); } for (let i = 0; i < w; i += 3) { x.fillStyle = `rgba(255,255,255,${.02 + R() * .05})`; x.fillRect(i, 0, 1.2, h); }
  y.fillStyle = 'rgb(0,235,0)'; y.fillRect(0, 0, w, h);
  const both = f => { f(x, '#f0bd4c'); f(y, 'rgb(0,110,200)'); };
  both((k, col) => { k.strokeStyle = k.fillStyle = col; k.lineWidth = 12; rr(k, 84, 84, w - 168, h - 168, 40); k.stroke(); k.lineWidth = 4; rr(k, 114, 114, w - 228, h - 228, 26); k.stroke();
    k.textAlign = 'center'; k.textBaseline = 'middle'; k.font = '330px "Lilita One"'; k.fillText('AWAY', w * .66, h * .37); k.fillText('GAME', w * .66, h * .6); k.font = '74px "Fredoka"'; k.fillText('a story about not missing class', w * .66, h * .78, 1080); });
  const cx = w * .25, cy = h * .5, r = 350;
  both((k, col) => { k.beginPath(); k.arc(cx, cy, r + 24, 0, TAU); k.lineWidth = 14; k.strokeStyle = col; k.stroke(); });
  x.save(); x.beginPath(); x.arc(cx, cy, r, 0, TAU); x.clip(); x.fillStyle = '#e8822e'; x.fillRect(cx - r, cy - r, 2 * r, 2 * r); x.fillStyle = 'rgba(255,255,255,.18)'; for (let i = 0; i < 20; i += 2) { x.beginPath(); x.moveTo(cx, cy); x.arc(cx, cy, r * 1.1, i / 20 * TAU, (i + 1) / 20 * TAU); x.fill(); }
  const k = cv(PW, PH); person(k.getContext('2d'), 'seven', { mouth: 'open', eyes: 'happy', aR: 2.5, aL: .5, bL: 1.2, ball: 'R' }); x.drawImage(k, cx - 330, cy - 320, 660, 660 * PH / PW); x.restore();
  y.beginPath(); y.arc(cx, cy, r, 0, TAU); y.fillStyle = 'rgb(0,200,0)'; y.fill();
  return { c, m };
}
