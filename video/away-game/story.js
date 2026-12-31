// The one timeline. Picture, sound and subtitles all read these numbers (seconds).
export const DUR = 61;
export const OPEN = [2.0, 3.8], TURNS = [[10.0, 11.6], [24.4, 26.0], [33.9, 35.5], [41.5, 43.1]], CLOSE = [54.3, 55.8];
export const VO = [
  ['l1', 3.9, 'Number Seven has a match next Friday.'],
  ['l2', 6.9, 'And three classes, on the very same day.'],
  ['l3', 11.8, 'So, a whole week before, Number Seven asks.'],
  ['l4', 17.3, 'The teacher reads the request, and writes back a plan.|What to study, and by when.', 3.3],
  ['l5', 26.3, 'Then Friday comes, and Number Seven plays.'],
  ['l6', 35.9, 'And the studying?|All done, and handed in, two days before the match.', 1.3],
  ['l7', 43.3, 'And every Friday, the teacher ticks four checks.'],
  ['l8', 48.5, 'A whole month of ticks,|and there is a letter to show for it.', 1.4],
  ['l9', 57.0, 'Perform the best. Raise the bar.'],
];
// subtitles: long lines are split where the voice pauses; each stays up until shortly after it is spoken
export const subs = D => { const out = []; VO.forEach(([id, t, s, cut], i) => { const end = t + D[id], nxt = VO[i + 1] ? VO[i + 1][1] : DUR, [a, b] = s.split('|');
  if (b) { out.push({ t0: t, t1: t + cut, text: a }); out.push({ t0: t + cut, t1: Math.min(nxt - .1, Math.max(end + .6, t + cut + 1.8)), text: b }); } else out.push({ t0: t, t1: Math.min(nxt - .1, Math.max(end + .6, t + 1.8)), text: a }); }); return out; };
export const HIT = { poster: 5.0, subjects: [7.2, 7.65, 8.1], form: 12.9, boxes: [14.6, 14.95, 15.3], sent: 15.9, pass: [16.4, 17.2], formOut: 18.8, plan: 19.4, lines: [20.0, 20.5, 21.0], due: 21.75, back: [22.5, 23.3],
  run: [27.2, 29.5], jump: [29.6, 30.9], release: 30.15, swish: 31.6, log: 35.7, hours: [37.7, 38.2, 38.7, 39.2, 39.7, 40.2], checks: [45.54, 46.15, 46.77, 47.39], letter: 50.5, hop1: [53.5, 54.3], sign: 56.45, hop2: [56.8, 57.4] };
