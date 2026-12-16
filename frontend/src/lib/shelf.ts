/** Places the books in neat rows and opens one at a time. Every value is a spring, stepped in one animation loop. */
export type Scene = { active: number[]; focus: number; cracked: boolean }
type Hooks = { open: (i: number) => void; close: () => void; flip: () => void; hover: (i: number, x: number, y: number) => void }

//            x    y    z   rx   ry    s    o  open
const STIFF = [120, 120, 140, 160, 160, 170, 90, 110]
const DAMP = [21, 21, 23, 22, 22, 24, 19, 20]
const [X, Y, Z, RX, RY, S, O, OPEN] = [0, 1, 2, 3, 4, 5, 6, 7]
const TALL = 1.327   // height of a book for a width of 1
const GAP_X = 1.2, GAP_Y = 1.13
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))

/** `head` is the block above the books; the rows fill the space below it. */
export function createShelf(stage: HTMLElement, head: HTMLElement, hooks: Hooks) {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches
  const shades = stage.querySelectorAll<HTMLElement>('.shade')
  const begun = performance.now() / 1000
  const books = [...stage.querySelectorAll<HTMLElement>('.book')].map((el, i) => ({
    el, shade: shades[i], from: begun + 0.15 + i * 0.035, p: [0, 0, 0, 0, 0, 0.92, 0, 0], v: Array(8).fill(0) as number[], big: 1,
  }))
  let scene: Scene = { active: books.map((_, i) => i), focus: -1, cracked: false }
  let W = 1, H = 1, BW = 1, BH = 1, top = 0, mx = 0.5, my = 0.5, over = -1, keyed = -1, opened = 0
  const phone = () => W < 760

  // The number of columns that gives the biggest books for this screen.
  const fit = (count: number) => {
    let best = { cols: 1, width: 0 }
    for (let cols = 1; cols <= count; cols++) {
      const width = Math.min((W * 0.94) / cols / GAP_X, (H - top - 12) / Math.ceil(count / cols) / GAP_Y / TALL)
      if (width > best.width) best = { cols, width }
    }
    return best
  }
  let all = fit(1), some = all
  const measure = () => {
    W = stage.clientWidth
    H = stage.clientHeight
    top = head.offsetTop + head.offsetHeight + 4
    all = fit(books.length)
    some = fit(scene.active.length)
    BW = Math.min(all.width, 190)
    BH = BW * TALL
    stage.style.setProperty('--w', `${BW}px`)
    size()
  }

  const openSize = () => (phone() ? Math.min(1.9, (H * 0.36) / BH) : Math.min(2.6, (H * 0.56) / BH))
  // The open book is laid out at its real size, because enlarging a small one would blur its text.
  const size = () => books.forEach((b, i) => {
    b.big = i === scene.focus ? openSize() : 1
    b.el.style.setProperty('--w', `${BW * b.big}px`)
  })

  const place = (i: number): number[] => {
    const k = scene.active.indexOf(i), count = scene.active.length
    const s = Math.min(1.25, some.width / BW), cols = some.cols, rows = Math.ceil(count / cols), row = Math.floor(k / cols)
    const inRow = row === rows - 1 ? count - row * cols : cols
    return [W / 2 + ((k % cols) - (inRow - 1) / 2) * BW * s * GAP_X, (top + H - 12) / 2 + (row - (rows - 1) / 2) * BH * s * GAP_Y, s]
  }
  const target = (i: number, now: number): number[] => {
    const b = books[i], shown = scene.active.includes(i)
    if (scene.focus === i) {
      const s = openSize()
      const x = phone() ? W / 2 + BW * s * 0.42 : Math.max(BW * s * 1.5 + 30, W * 0.53 - BW * s / 2 - 24)
      const ax = still ? 0 : mx - 0.5, ay = still ? 0 : my - 0.5
      return [x, H * (phone() ? 0.34 : 0.5), 120, ay * -6, -12 + ax * 10, s, 1, scene.cracked && now > opened ? 0.92 : 0.04]
    }
    if (!shown) return [b.p[X], b.p[Y], 0, 0, 0, 0.85, 0, 0]
    const [x, y, s] = place(i)
    if (scene.focus >= 0) return [x, y, 0, 0, 0, s * 0.92, 0, 0]
    const on = over === i || keyed === i
    return [x, y - (on ? 6 : 0), on ? 50 : 0, 0, on ? -14 : 0, s * (on ? 1.05 : 1), 1, on ? 0.1 : 0]
  }

  let last = performance.now(), frame = 0
  const tick = (ms: number) => {
    const dt = Math.min(0.033, (ms - last) / 1000), now = ms / 1000
    last = ms
    books.forEach((b, i) => {
      if (still) b.p = target(i, now)
      else if (now > b.from) {
        const t = target(i, now), h = dt / 4
        for (let step = 0; step < 4; step++) for (let k = 0; k < 8; k++) {
          b.v[k] += ((t[k] - b.p[k]) * STIFF[k] - b.v[k] * DAMP[k]) * h
          b.p[k] += b.v[k] * h
        }
      }
      const p = b.p, seen = clamp(p[O], 0, 1)
      b.el.style.transform = `translate3d(${(p[X] - (BW * b.big) / 2).toFixed(2)}px,${(p[Y] - (BH * b.big) / 2).toFixed(2)}px,${p[Z].toFixed(2)}px) rotateX(${p[RX].toFixed(2)}deg) rotateY(${p[RY].toFixed(2)}deg) scale(${(p[S] / b.big).toFixed(4)})`
      b.el.style.opacity = seen.toFixed(3)
      b.el.style.visibility = seen < 0.01 ? 'hidden' : 'visible'
      b.el.style.zIndex = String(100 + Math.round(p[Z] * 10) + (scene.focus === i ? 2000 : 0))
      b.el.style.setProperty('--open', clamp(p[OPEN], 0, 1).toFixed(3))
      b.el.style.setProperty('--gx', `${(p[RY] * 2.4).toFixed(1)}%`)
      b.shade.style.transform = `translate3d(${(p[X] - BW / 2 + 4 + p[Z] * 0.1).toFixed(1)}px,${(p[Y] - BH / 2 + BH * 0.05 + p[Z] * 0.28).toFixed(1)}px,0) scale(${(p[S] * 0.96).toFixed(3)})`
      b.shade.style.opacity = (seen * clamp(0.8 - p[Z] / 300, 0.35, 1)).toFixed(3)
      b.shade.style.visibility = b.el.style.visibility
    })
    frame = requestAnimationFrame(tick)
  }

  const which = (e: Event) => books.findIndex(b => b.el === (e.target as HTMLElement).closest?.('.book'))
  const click = (e: MouseEvent) => {
    const i = which(e)
    if (scene.focus < 0) { if (i >= 0) hooks.open(i) }
    else if (i === scene.focus) hooks.flip()
    else hooks.close()
  }
  const move = (e: PointerEvent) => {
    mx = e.clientX / W
    my = e.clientY / H
    over = e.pointerType === 'touch' || scene.focus >= 0 ? -1 : which(e)
    hooks.hover(over, e.clientX, e.clientY)
  }
  const leave = () => { over = -1; hooks.hover(-1, 0, 0) }
  const focusIn = (e: FocusEvent) => { const i = which(e); keyed = i >= 0 && books[i].el.matches(':focus-visible') ? i : -1 }
  const focusOut = () => { keyed = -1 }

  measure()
  books.forEach((b, i) => { const [x, y] = place(i); b.p[X] = x; b.p[Y] = y + 40 })
  const ro = new ResizeObserver(measure)
  ro.observe(stage)
  ro.observe(head)
  stage.addEventListener('click', click)
  stage.addEventListener('pointermove', move)
  stage.addEventListener('pointerleave', leave)
  stage.addEventListener('focusin', focusIn)
  stage.addEventListener('focusout', focusOut)
  frame = requestAnimationFrame(tick)

  return {
    set(next: Scene) {
      if (next.focus !== scene.focus) { opened = performance.now() / 1000 + (still ? 0 : 0.55); over = -1 }
      scene = next
      some = fit(scene.active.length)
      size()
    },
    stop() {
      cancelAnimationFrame(frame)
      ro.disconnect()
      stage.removeEventListener('click', click)
      stage.removeEventListener('pointermove', move)
      stage.removeEventListener('pointerleave', leave)
      stage.removeEventListener('focusin', focusIn)
      stage.removeEventListener('focusout', focusOut)
    },
  }
}
