/*
 * PROVENANCE: ported from the team's earlier TAIVYN project (TAIVYN-AI/src/bops/sprite.ts, supplied by the team on
 * 2026-12-19 as TAIVYN-AI-BOPS.zip). The character, its shapes, moods, reactions and animation code are the original
 * BOPS; changes for TANIN are marked "TANIN:" (theme hook, colour tones, accessory layers). See docs/DEV_LOG.md.
 */
/*
 * BOPS, the TANENT companion: a procedural pixel-art creature.
 *
 * The body, ears, wings and accessories are signed-distance shapes whose parameters move on
 * springs. Every frame they are rasterised onto a small pixel grid (44 × 44) and scaled up with
 * nearest-neighbour sampling, so BOPS can shape-shift smoothly between animal-inspired forms
 * and still always look like crisp pixel art. The two tall line eyes never change identity;
 * expression comes from their height, spacing, gaze and timing.
 *
 * Cost: about 2,000 pixel tests a frame, a few tiny allocations, and the canvas is written only when a
 * pixel actually changed. The loop is capped (30 fps at rest, 60 fps while moving, lower in focus
 * and standby) and stops while the page is hidden or the canvas is detached.
 */

export const G = 44
const FEET = G - 4
export type Form = 'blob' | 'cat' | 'bunny' | 'owl' | 'bird' | 'curl'
export type Mood = 'idle' | 'happy' | 'curious' | 'thinking' | 'listening' | 'sleeping' | 'focusing' | 'surprised' | 'talking'
export type Variant = 'boy' | 'girl'
export type Reaction = 'boop' | 'hop' | 'spin' | 'nod' | 'shake' | 'wave' | 'heart' | 'sparkle' | 'peekaboo' | 'celebrate' | 'think' | 'note' | 'perk' | 'proud'

type Shape = { bw: number; bh: number; br: number; earLen: number; earW: number; earTip: number; earAng: number; earX: number; wingLen: number; wingW: number; wingAng: number }
const FORMS: Record<Form, Shape> = {
  blob: { bw: 11, bh: 19, br: 8.5, earLen: 0, earW: 2, earTip: 1, earAng: 0.3, earX: 5, wingLen: 0, wingW: 2, wingAng: -0.9 },
  cat: { bw: 11, bh: 18, br: 7, earLen: 6.5, earW: 3.2, earTip: 0.5, earAng: 0.34, earX: 6.2, wingLen: 0, wingW: 2, wingAng: -0.9 },
  bunny: { bw: 10.5, bh: 19, br: 8, earLen: 11.5, earW: 2.3, earTip: 1.9, earAng: 0.13, earX: 4.2, wingLen: 0, wingW: 2, wingAng: -0.9 },
  owl: { bw: 12.2, bh: 19, br: 9, earLen: 4.6, earW: 2.6, earTip: 0.45, earAng: 0.72, earX: 8.2, wingLen: 6, wingW: 3, wingAng: -1.25 },
  bird: { bw: 9.6, bh: 15.5, br: 7.5, earLen: 3, earW: 1.6, earTip: 0.5, earAng: -0.25, earX: 1.2, wingLen: 10.5, wingW: 3.4, wingAng: 0.15 },
  curl: { bw: 13.5, bh: 12, br: 6, earLen: 4.4, earW: 2.8, earTip: 0.5, earAng: 0.5, earX: 7, wingLen: 0, wingW: 2, wingAng: -0.9 },
}
// Eye targets per mood: [left height, right height, width, lift, gaze bias x, gaze bias y]
const EYES: Record<Mood, [number, number, number, number, number, number]> = {
  idle: [7, 7, 2, 0, 0, 0], happy: [4, 4, 2, 1, 0, 0], curious: [8, 6, 2, 0, 0.4, -0.1],
  thinking: [6, 6, 2, 0, -0.7, -0.9], listening: [8, 8, 2, 0, 0, 0], sleeping: [1, 1, 2, -2, 0, 0],
  focusing: [4, 4, 2, 0, 0, 0.35], surprised: [9, 9, 3, 1, 0, 0], talking: [7, 7, 2, 0, 0, 0],
}
const MOOD_FORM: Partial<Record<Mood, Form>> = { listening: 'bunny', focusing: 'owl', sleeping: 'curl', curious: 'cat' }

type Spring = { v: number; x: number; t: number; k: number; d: number }
const sp = (x: number, k = 170, d = 20): Spring => ({ v: 0, x, t: x, k, d })
function step(s: Spring, dt: number) { const a = s.k * (s.t - s.x) - s.d * s.v; s.v += a * dt; s.x += s.v * dt }
const moving = (s: Spring) => Math.abs(s.v) > 0.01 || Math.abs(s.t - s.x) > 0.01
type Particle = { x: number; y: number; vx: number; vy: number; life: number; max: number; kind: 'z' | 'heart' | 'spark' | 'dot' | 'note'; c: number }

// Palette, read from the theme once per change. Colours are ABGR for the Uint32 pixel buffer.
const rgba = (hex: string, a = 255) => { const n = parseInt(hex.slice(1), 16); return ((a << 24) | ((n & 255) << 16) | (n & 0xff00) | (n >> 16)) >>> 0 }
type Pal = { body: number; rim: number; shade: number; eye: number; cheek: number; acc: number; lit: number; shadow: number; conf: number[] }
const LIGHT: Pal = { body: rgba('#0b0b0c'), rim: rgba('#34363c'), shade: rgba('#000000'), eye: rgba('#f5f5f5'), cheek: rgba('#f5f5f5', 90), acc: rgba('#a7adb8'), lit: rgba('#4f74c8'), shadow: rgba('#080808', 34), conf: [rgba('#080808'), rgba('#a7adb8'), rgba('#4f74c8'), rgba('#b2453f')] }
const DARK: Pal = { body: rgba('#ecedf0'), rim: rgba('#ffffff'), shade: rgba('#c3c7ce'), eye: rgba('#080808'), cheek: rgba('#080808', 70), acc: rgba('#6b717c'), lit: rgba('#86a3e6'), shadow: rgba('#000000', 90), conf: [rgba('#f5f5f5'), rgba('#a7adb8'), rgba('#86a3e6'), rgba('#e3847d')] }
// TANIN: the theme lives in <html data-theme>, and each sprite picks a body tone from BOPS settings.
export type Tone = 'ink' | 'graphite' | 'stone' | 'sage'
export type Accessory = 'none' | 'hat' | 'beanie' | 'glasses' | 'headphones' | 'scarf' | 'bowtie'
const TONES: Record<Tone, [string, string, string, string, string, string]> = {
  // light body, rim, shade | dark body, rim, shade
  ink: ['#0b0b0c', '#34363c', '#000000', '#ecedf0', '#ffffff', '#c3c7ce'],
  graphite: ['#3a3d43', '#5b5f67', '#24262a', '#b9bdc4', '#dfe2e6', '#8f949c'],
  stone: ['#6f747c', '#8f949c', '#50545a', '#8e949e', '#b4b9c1', '#6b717c'],
  sage: ['#55634f', '#76866f', '#3c4738', '#a3b39c', '#c6d3c0', '#7e8f77'],
}
// Shared immutable palettes. No permanent document observer or per-frame colour parsing.
const palettes = [new Map<Tone, Pal>(), new Map<Tone, Pal>()] as const
const palFor = (tone: Tone): Pal => {
  const dark = document.documentElement.dataset.theme === 'dark'
  const cache = palettes[dark ? 1 : 0]
  const cached = cache.get(tone)
  if (cached) return cached
  const base = dark ? DARK : LIGHT
  const t = TONES[tone]
  if (tone === 'ink') return base
  const palette = { ...base, body: rgba(dark ? t[3] : t[0]), rim: rgba(dark ? t[4] : t[1]), shade: rgba(dark ? t[5] : t[2]), eye: dark && tone !== 'stone' ? base.eye : rgba('#f5f5f5') }
  cache.set(tone, palette)
  return palette
}

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches

export class BopsSprite {
  readonly canvas: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D
  private img: ImageData
  private buf: Uint32Array
  private prev: Uint32Array
  // shape springs
  private s: Record<keyof Shape, Spring>
  private sx = sp(1, 260, 13); private sy = sp(1, 260, 13); private tilt = sp(0, 120, 16)
  private earLagL = sp(0, 90, 7); private earLagR = sp(0, 90, 7)
  private gx = sp(0, 140, 18); private gy = sp(0, 140, 18)
  private eh = [sp(7, 260, 22), sp(7, 260, 22)]; private ew = sp(2, 260, 22); private elift = sp(0, 200, 22)
  private lit = sp(0, 60, 14)
  // physics for small in-place hops
  private hy = 0; private hv = 0
  private blinkT = -1; private blinkQueue = 0; private nextBlink = 2
  private flap = 0; private flapSpeed = 0
  private t = Math.random() * 10
  private particles: Particle[] = []
  private timers: { at: number; fn: () => void }[] = []
  private raf = 0; private last = 0; private boostUntil = 0
  private lookUntil = 0; private nextGlance = 3
  private level = 0; private talkLevel = 0
  private spinT = -1
  private wiggleR = 0
  private alive = true
  private inFrame = false
  private portrait = false
  form: Form = 'blob'
  mood: Mood = 'idle'
  variant: Variant = 'boy'
  fps = 30
  shadow = 1
  /** When true, BOPS stays still apart from blinking (reduced motion, focus). */
  calm = false
  /** TANIN: body tone and accessory layer from BOPS settings. */
  tone: Tone = 'ink'
  accessory: Accessory = 'none'
  onFrame?: (t: number) => void

  constructor(canvas: HTMLCanvasElement, variant: Variant = 'boy') {
    this.canvas = canvas
    canvas.width = G; canvas.height = G
    this.ctx = canvas.getContext('2d')!
    this.img = this.ctx.createImageData(G, G)
    this.buf = new Uint32Array(this.img.data.buffer)
    this.prev = new Uint32Array(G * G)
    this.variant = variant
    const f = FORMS.blob
    this.s = Object.fromEntries(Object.entries(f).map(([k, v]) => [k, sp(v, 150, 17)])) as Record<keyof Shape, Spring>
    this.calm = reduced()
    document.addEventListener('visibilitychange', this.vis)
    this.kick()
  }
  destroy() { this.alive = false; cancelAnimationFrame(this.raf); document.removeEventListener('visibilitychange', this.vis) }
  setPortrait(still: boolean) {
    this.portrait = still
    if (still) { cancelAnimationFrame(this.raf); this.raf = 0; this.draw() }
    else this.kick()
  }
  private vis = () => {
    if (document.hidden) { cancelAnimationFrame(this.raf); this.raf = 0 }
    else this.kick()
  }
  private kick() { if (!this.raf && !this.inFrame && !this.portrait && this.alive && !document.hidden) { this.last = performance.now(); this.raf = requestAnimationFrame(this.loop) } }
  /** Run at 60 fps for a while (during reactions), then drop back to the resting rate. */
  boost(ms = 1200) { this.boostUntil = performance.now() + ms; this.kick() }

  setForm(f: Form) { if (f === this.form) return; this.form = f; const sh = FORMS[f]; for (const k in sh) this.s[k as keyof Shape].t = sh[k as keyof Shape]; this.squash(0.12); this.boost(900) }
  setMood(m: Mood, opts: { keepForm?: boolean } = {}) {
    if (m === this.mood) return
    this.mood = m
    const e = EYES[m]
    this.eh[0]!.t = e[0]; this.eh[1]!.t = e[1]; this.ew.t = e[2]; this.elift.t = e[3]
    this.lit.t = m === 'thinking' || m === 'listening' ? 1 : 0
    if (!opts.keepForm) this.setForm(MOOD_FORM[m] || (this.form === 'bird' ? 'bird' : 'blob'))
    if (m === 'sleeping') this.blinkT = -1
    this.boost(900)
  }
  setVariant(v: Variant) { this.variant = v; this.boost(300) }
  /** TANIN: customisation layers. */
  setLook(tone: Tone, accessory: Accessory) { this.tone = tone; this.accessory = accessory; this.prev.fill(1); this.boost(300) }
  setFlap(speed: number) { this.flapSpeed = speed; this.kick() }
  setTilt(r: number) { this.tilt.t = r }
  /** Look toward a point on screen (client coordinates). */
  lookAt(x: number, y: number) {
    const r = this.canvas.getBoundingClientRect()
    const dx = x - (r.left + r.width / 2), dy = y - (r.top + r.height * 0.45)
    this.look(Math.max(-1, Math.min(1, dx / 260)), Math.max(-1, Math.min(1, dy / 260)), 2600)
  }
  look(x: number, y: number, hold = 1500) { this.gx.t = x; this.gy.t = y; this.lookUntil = this.t + hold / 1000; this.kick() }
  blink(n = 1) { if (this.mood === 'sleeping') return; this.blinkQueue += n; if (this.blinkT < 0) this.blinkT = 0; this.kick() }
  squash(a: number) { this.sy.v -= a * 14; this.sx.v += a * 12; this.boost(800) }
  stretch(a: number) { this.sy.v += a * 14; this.sx.v -= a * 10; this.boost(800) }
  /** Hold a squash or stretch (anticipation), released with release(). */
  hold(sx: number, sy: number) { this.sx.t = sx; this.sy.t = sy; this.boost(2000) }
  release() { this.sx.t = 1; this.sy.t = 1; this.boost(900) }
  hop(v = 60) { if (this.calm) return this.squash(0.1); this.hv = v; this.stretch(0.25); this.boost(1400) }
  /** Microphone or speech level, 0–1: ears and eyes respond while listening or talking. */
  setLevel(v: number) { this.level = v; if (this.mood === 'listening' || this.mood === 'talking') this.kick() }
  talk(on: boolean) { this.talkLevel = on ? 1 : 0; this.kick() }
  emit(kind: Particle['kind'], n = 1) {
    if (this.calm && kind !== 'z') n = Math.min(n, 1)
    const top = FEET - this.s.bh.x - 6
    for (let i = 0; i < n; i++) this.particles.push({ x: G / 2 + (Math.random() - 0.5) * (kind === 'dot' ? 6 : 14), y: top + Math.random() * 4, vx: (Math.random() - 0.5) * (kind === 'dot' ? 60 : 8), vy: kind === 'dot' ? -40 - Math.random() * 50 : -7 - Math.random() * 5, life: 0, max: kind === 'dot' ? 1.4 : 1.6 + Math.random() * 0.5, kind, c: (Math.random() * 4) | 0 })
    this.boost(1800)
  }
  private later(ms: number, fn: () => void) { this.timers.push({ at: this.t + ms / 1000, fn }) }
  react(r: Reaction) {
    const back = this.mood
    switch (r) {
      case 'boop': this.squash(0.35); this.setMood('happy', { keepForm: true }); if (Math.random() < 0.5) this.emit('heart'); this.later(900, () => { if (this.mood === 'happy') this.setMood(back === 'happy' ? 'idle' : back, { keepForm: true }) }); break
      case 'hop': this.hop(); break
      case 'spin': if (!this.calm) this.spinT = 0; this.later(100, () => this.blink()); break
      case 'nod': this.look(0, 0.9, 200); this.later(220, () => this.look(0, -0.3, 200)); this.later(440, () => this.look(0, 0.9, 200)); this.later(660, () => this.look(0, 0, 400)); this.boost(900); break
      case 'shake': for (let i = 0; i < 4; i++) this.later(i * 120, () => { this.tilt.t = i % 2 ? -0.12 : 0.12 }); this.later(500, () => { this.tilt.t = 0 }); this.boost(900); break
      case 'wave': this.wiggleR = 1.4; this.boost(1400); break
      case 'heart': this.emit('heart', 2); this.setMood('happy', { keepForm: true }); this.later(1200, () => this.setMood('idle', { keepForm: true })); break
      case 'sparkle': this.emit('spark', 4); break
      case 'peekaboo': this.eh[0]!.t = 0.4; this.eh[1]!.t = 0.4; this.later(650, () => { this.setMood('surprised', { keepForm: true }); this.squash(0.2) }); this.later(1250, () => this.setMood('happy', { keepForm: true })); this.later(2100, () => this.setMood('idle', { keepForm: true })); break
      case 'celebrate': this.hop(85); this.emit('dot', 22); this.later(250, () => { if (!this.calm) this.spinT = 0 }); this.setMood('happy', { keepForm: true }); break
      case 'think': this.setMood('thinking', { keepForm: true }); this.later(1100, () => { this.emit('spark', 3); this.setMood('happy', { keepForm: true }) }); this.later(1900, () => this.setMood('idle', { keepForm: true })); break
      case 'note': this.emit('note', 3); break
      case 'perk': this.setForm('bunny'); this.stretch(0.3); this.later(1300, () => { if (this.form === 'bunny' && this.mood !== 'listening') this.setForm('blob') }); break
      case 'proud': this.stretch(0.2); this.setMood('happy', { keepForm: true }); this.emit('spark', 2); this.later(1100, () => this.setMood('idle', { keepForm: true })); break
    }
    this.boost(1500)
  }

  private loop = (now: number) => {
    this.raf = 0
    if (this.portrait || !this.alive || document.hidden || !this.canvas.isConnected) return
    // Sleep's drifting z is slow enough for the resting rate; other particles and flapping need 60 fps.
    const boosted = now < this.boostUntil || this.flapSpeed > 0 || this.particles.some(p => p.kind !== 'z')
    const fps = boosted ? 60 : this.fps
    const dtMs = now - this.last
    if (dtMs >= 1000 / fps - 2) {
      const dt = Math.min(dtMs, 66) / 1000
      this.last = now
      // Timed reactions can boost() synchronously. Keep them on this same frame loop.
      this.inFrame = true
      this.update(dt)
      this.draw()
      this.onFrame?.(this.t)
      this.inFrame = false
    }
    if (this.alive && !this.portrait) this.raf = requestAnimationFrame(this.loop)
  }

  private update(dt: number) {
    this.t += dt
    const t = this.t, calm = this.calm
    for (let i = this.timers.length - 1; i >= 0; i--) if (this.timers[i]!.at <= t) { const f = this.timers[i]!.fn; this.timers.splice(i, 1); f() }
    for (const k in this.s) step(this.s[k as keyof Shape], dt)
    // Breathing: a slow rise of the body (a pixel every couple of seconds), deeper when asleep.
    const sleeping = this.mood === 'sleeping'
    const breathe = calm && !sleeping ? 0 : Math.sin(t * (sleeping ? 1.3 : 2.1)) * (sleeping ? 0.9 : 0.5)
    // Squash and stretch springs; a spin is a horizontal turn faked by scaling x through zero.
    if (this.spinT >= 0) { this.spinT += dt; const p = Math.min(1, this.spinT / 0.55); this.sx.t = Math.cos(p * Math.PI * 2); if (p >= 1) { this.spinT = -1; this.sx.t = 1 } }
    step(this.sx, dt); step(this.sy, dt); step(this.tilt, dt)
    // Small hops: gravity, then a squash on landing.
    if (this.hy > 0 || this.hv > 0) {
      this.hv -= 420 * dt; this.hy += this.hv * dt
      if (this.hy <= 0) { this.hy = 0; if (this.hv < -30) this.squash(Math.min(0.45, -this.hv / 260)); this.hv = 0 }
    }
    // Follow-through: ears lag behind vertical motion, and twitch with sound while listening.
    const vy = this.hv * 0.01 + (this.sy.v * 0.04)
    this.earLagL.t = this.earLagR.t = Math.max(-0.5, Math.min(0.5, vy))
    if (this.mood === 'listening' && this.level > 0.08 && !calm) { this.earLagL.t -= this.level * 0.35; this.earLagR.t += this.level * 0.25 * Math.sin(t * 19) }
    if (this.wiggleR > 0) { this.wiggleR = Math.max(0, this.wiggleR - dt); this.earLagR.t += Math.sin(t * 22) * 0.45 * Math.min(1, this.wiggleR) }
    step(this.earLagL, dt); step(this.earLagR, dt)
    // Gaze: follows the pointer when told, otherwise the occasional glance around.
    if (t > this.lookUntil) {
      const bias = EYES[this.mood]
      if (!calm && this.mood === 'idle' && t > this.nextGlance) { this.gx.t = (Math.random() - 0.5) * 1.6; this.gy.t = (Math.random() - 0.6) * 0.8; this.nextGlance = t + 2.5 + Math.random() * 5; this.lookUntil = t + 0.9 + Math.random() }
      else if (t > this.lookUntil + 0.01) { this.gx.t = bias[4]; this.gy.t = bias[5] }
    }
    step(this.gx, dt); step(this.gy, dt)
    // Eyes: mood shape, talking bob, blink.
    const talkBob = this.mood === 'talking' || this.talkLevel ? Math.max(0, Math.sin(t * 13)) * 1.2 * (0.4 + this.level) : 0
    for (const e of this.eh) step(e, dt)
    step(this.ew, dt); step(this.elift, dt); step(this.lit, dt)
    if (this.mood !== 'sleeping') {
      if (this.blinkT < 0 && t > this.nextBlink) { this.blinkQueue = Math.random() < 0.18 ? 2 : 1; this.blinkT = 0 }
      if (this.blinkT >= 0) { this.blinkT += dt; if (this.blinkT > 0.16) { this.blinkQueue--; this.blinkT = this.blinkQueue > 0 ? -0.12 : -1; if (this.blinkQueue > 0) { this.blinkT = 0; this.nextBlink = t } else this.nextBlink = t + 2.6 + Math.random() * 4.2 } }
    }
    this.flap += dt * this.flapSpeed
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i]!; p.life += dt
      if (p.kind === 'dot') p.vy += 90 * dt
      p.x += p.vx * dt + (p.kind === 'z' ? Math.sin(p.life * 3) * 0.08 : 0); p.y += p.vy * dt
      if (p.life > p.max) this.particles.splice(i, 1)
    }
    if (sleeping && !this.particles.some(p => p.kind === 'z') && Math.random() < dt * 0.6) this.emit('z')
    this.breath = breathe + this.hy
    this.blinkAmt = this.blinkT >= 0 ? Math.sin(Math.min(1, this.blinkT / 0.16) * Math.PI) : 0
    this.bob = talkBob
  }
  private breath = 0; private blinkAmt = 0; private bob = 0

  private draw() {
    const b = this.buf, P = palFor(this.tone)
    b.fill(0)
    const s = this.s, sx = this.sx.x, sy = this.sy.x, tilt = this.tilt.x
    const bw = s.bw.x, bh = s.bh.x, br = s.br.x
    const lift = this.breath // pixels above ground (breathing plus hops)
    const cx = G / 2, fy = FEET - lift
    const ct = Math.cos(tilt), st = Math.sin(tilt)
    const asx = Math.max(0.08, Math.abs(sx))
    // Shadow on the ground, smaller as BOPS rises.
    if (this.shadow > 0) {
      const w = (bw * 1.25 * asx) / (1 + this.hy * 0.05)
      for (let x = Math.ceil(cx - w); x < cx + w; x++) for (const y of [FEET, FEET + 1]) {
        const dx = (x + 0.5 - cx) / w, dy = (y - FEET) / 1.2
        if (dx * dx + dy * dy <= 1 && y < G) b[y * G + x] = P.shadow
      }
    }
    // Ears and wings in body space (origin at the feet, y up negative).
    const ears: [number, number, number, number, number, number][] = []
    if (s.earLen.x > 0.6) for (const side of [-1, 1]) {
      const ang = s.earAng.x + (side < 0 ? this.earLagL.x : this.earLagR.x)
      const bx = side * s.earX.x, by = -bh + 1.5
      ears.push([bx, by, bx + side * Math.sin(ang) * s.earLen.x, by - Math.cos(ang) * s.earLen.x, s.earW.x, s.earTip.x])
    }
    const wings: [number, number, number, number, number][] = []
    if (s.wingLen.x > 0.8) {
      const flap = this.flapSpeed > 0 ? Math.sin(this.flap) * 0.85 : 0
      for (const side of [-1, 1]) {
        const ang = s.wingAng.x + flap
        const bx = side * (bw * 0.78), by = -bh * 0.55
        wings.push([bx, by, bx + side * Math.cos(ang) * s.wingLen.x, by - Math.sin(ang) * s.wingLen.x, s.wingW.x])
      }
    }
    // Rasterise: each pixel centre mapped back into body space (undo tilt and squash).
    const minY = Math.max(0, Math.floor(fy - (bh + s.earLen.x + 4) * Math.max(1, sy) - 2))
    for (let y = minY; y < G; y++) {
      for (let x = 0; x < G; x++) {
        let px = x + 0.5 - cx, py = y + 0.5 - fy
        const rx = px * ct + py * st, ry = -px * st + py * ct
        px = rx / asx; py = ry / sy
        const inside = this.inside(px, py, bw, bh, br, ears, wings)
        if (inside) {
          // Rim light on the upper-left edge, a darker lower-right edge: a little volume.
          const dl = this.inside(px - 1.1 / asx, py - 1.1 / sy, bw, bh, br, ears, wings)
          const dr = dl && this.inside(px + 1.1 / asx, py + 1.1 / sy, bw, bh, br, ears, wings)
          b[y * G + x] = !dl ? P.rim : !dr ? P.shade : P.body
        }
      }
    }
    // Accessories: the TANENT spark on a short stalk (everyone), a tuft (boy) or a bow (girl).
    const top = (lx: number, ly: number): [number, number] => { const X = lx * asx, Y = ly * sy; return [Math.round(cx + X * ct - Y * st - 0.5), Math.round(fy + X * st + Y * ct - 0.5)] }
    const put = (x: number, y: number, c: number) => { if (x >= 0 && y >= 0 && x < G && y < G) b[y * G + x] = c }
    const headY = -bh - 0.2
    const hat = this.accessory === 'hat'
    const beanie = this.accessory === 'beanie'
    const inBody = (x: number, y: number) => { if (x < 0 || y < 0 || x >= G || y >= G) return false; const c = b[y * G + x]; return c === P.body || c === P.rim || c === P.shade }
    if (this.form !== 'bird' || s.earLen.x < 3.5) {
      // TANIN: a hat or beanie lifts the spark onto its crown.
      const base = hat ? headY - 3.6 : beanie ? headY - 3.2 : headY
      const stalkTop = base - 3
      const glow = this.lit.x > 0.5 ? P.lit : P.acc
      for (let k = 0; k < 2; k++) { const [x, y] = top(0, base - k - 0.5); put(x, y, P.body) }
      const [scx, scy] = top(0, stalkTop - 1)
      const twinkle = this.mood === 'thinking' && Math.sin(this.t * 6) > 0
      if (twinkle) { put(scx - 1, scy - 1, glow); put(scx + 1, scy - 1, glow); put(scx - 1, scy + 1, glow); put(scx + 1, scy + 1, glow); put(scx, scy, glow) }
      else { put(scx, scy, glow); put(scx - 1, scy, glow); put(scx + 1, scy, glow); put(scx, scy - 1, glow); put(scx, scy + 1, glow) }
    }
    if (hat) {
      // TANIN: a small flat cap, brim wider than the crown, in the accent tone with a dark band.
      for (let lx = -7; lx <= 7; lx++) { const [x, y] = top(lx, headY + 0.4); put(x, y, P.acc) }
      for (let ly = 0; ly < 4; ly++) for (let lx = -4; lx <= 4; lx++) { const [x, y] = top(lx, headY - 0.6 - ly); put(x, y, ly === 0 ? P.shade : P.acc) }
    } else if (beanie) {
      // TANIN: a knitted dome with a ribbed band; the spark sits on top like a pom.
      // It pulls down over the crown: a ribbed band just above the eyes, then a dome.
      const R = bw + 0.8
      for (let ly = 0; ly < 7; ly++) {
        const half = Math.round(R * Math.sqrt(Math.max(0, 1 - (Math.max(0, ly - 1) / 6.4) ** 2)))
        for (let lx = -half; lx <= half; lx++) { const [x, y] = top(lx, headY + 3 - ly); put(x, y, ly <= 1 ? (lx & 1 ? P.shade : P.acc) : ly === 2 ? P.shade : P.acc) }
      }
    } else if (this.accessory === 'none' && this.variant === 'boy') {
      // A cowlick that grows out of the head and flicks to the side.
      const surf = (lx: number) => { const o = Math.abs(lx) - (bw - br); return -bh + (o > 0 ? br - Math.sqrt(Math.max(0, br * br - o * o)) : 0) }
      for (const [lx, dy] of [[-2.5, -0.4], [-2.5, -1.4], [-3.5, -2.3], [-4.5, -2.3]] as const) { const [x, y] = top(lx, surf(lx) + dy); put(x, y, P.body) }
    } else if (this.accessory === 'none') {
      const [x, y] = top(bw * 0.55, headY + 2.6)
      for (const [dx, dy] of [[-2, -1], [-2, 0], [-2, 1], [-1, 0], [0, 0], [1, 0], [2, -1], [2, 0], [2, 1]] as const) put(x + dx, y + dy, P.acc)
    }
    if (this.accessory === 'scarf') {
      // TANIN: a band wrapped below the face, inside the silhouette, with one tail hanging over the side.
      for (let ly = 0; ly < 3; ly++) for (let lx = -bw - 1; lx <= bw + 1; lx += 0.5) { const [x, y] = top(lx, -bh * 0.36 + ly); if (inBody(x, y)) put(x, y, ly === 1 ? P.shade : P.acc) }
      for (let ly = 0; ly < 6; ly++) for (let lx = 0; lx < 3; lx++) { const [x, y] = top(bw * 0.38 + lx + (ly > 3 ? 1 : 0), -bh * 0.36 + 2 + ly); put(x, y, lx === 2 && ly === 5 ? P.shade : P.acc) }
    }
    if (this.accessory === 'bowtie') {
      // TANIN: two small wings and a knot, centred under the face.
      const yy = -bh * 0.2
      for (const [dx, dy] of [[-4, -1], [-4, 0], [-4, 1], [-3, -1], [-3, 0], [-3, 1], [-2, 0], [4, -1], [4, 0], [4, 1], [3, -1], [3, 0], [3, 1], [2, 0]] as const) { const [x, y] = top(dx, yy + dy); put(x, y, P.acc) }
      for (const [dx, dy] of [[-1, 0], [0, 0], [1, 0], [0, -1], [0, 1]] as const) { const [x, y] = top(dx, yy + dy); put(x, y, P.eye) }
    }
    if (this.accessory === 'headphones') {
      // TANIN: a band over the head and a cup on each side.
      for (let lx = -bw; lx <= bw; lx += 0.5) { const k = lx / bw; const [x, y] = top(lx, headY - 1.4 - (1 - k * k) * 1.6); put(x, y, P.acc) }
      for (const side of [-1, 1]) for (let ly = 0; ly < 5; ly++) for (let lx = 0; lx < 3; lx++) { const [x, y] = top(side * (bw - 0.5 + lx), -bh * 0.62 + ly); put(x, y, ly === 0 || ly === 4 ? P.acc : P.rim) }
    }
    // Eyes: two tall lines. Height, width and lift come from the mood; gaze moves them as a pair.
    const blink = this.blinkAmt
    const gap = this.form === 'owl' ? 8 : this.form === 'bird' ? 6 : 7
    const eyeY = -bh * 0.56 + this.elift.x * -1
    const w = Math.round(this.ew.x)
    const gxp = this.gx.x * 2.2, gyp = this.gy.x * 1.6
    for (let i = 0; i < 2; i++) {
      const side = i ? 1 : -1
      const h = Math.max(1, Math.round((this.eh[i]!.x + this.bob * (i ? 0.7 : 1)) * (1 - blink) * Math.min(1.25, sy)))
      const [ex, ey] = top(side * gap / 2 + gxp, eyeY + gyp)
      const x0 = ex - (w >> 1) + (i ? 1 : 0), y0 = ey - (h >> 1)
      if (this.mood === 'happy' && h <= 5 && blink < 0.5) {
        // Happy: the lines fold into little arcs, with a soft cheek pixel underneath.
        for (let xx = 0; xx < w; xx++) put(x0 + xx, y0, P.eye)
        for (let yy = 1; yy < 3; yy++) { put(x0 - 1, y0 + yy, P.eye); put(x0 + w, y0 + yy, P.eye) }
        put(x0 + (i ? w + 1 : -2), y0 + 4, P.cheek)
      } else for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) put(x0 + xx, y0 + yy, P.eye)
    }
    if (this.accessory === 'glasses') {
      // TANIN: square frames that sit still while the eyes move behind them, with a bridge.
      for (let i = 0; i < 2; i++) {
        const side = i ? 1 : -1
        const [fx, fy0] = top(side * gap / 2, eyeY)
        const x0 = fx - 3 + (i ? 1 : 0), y0 = fy0 - 4
        for (let xx = 0; xx < 7; xx++) { put(x0 + xx, y0, P.acc); put(x0 + xx, y0 + 8, P.acc) }
        for (let yy = 0; yy <= 8; yy++) { put(x0, y0 + yy, P.acc); put(x0 + 6, y0 + yy, P.acc) }
      }
      const [bx, by] = top(0, eyeY - 2)
      put(bx, by, P.acc); put(bx - 1, by, P.acc); put(bx + 1, by, P.acc)
    }
    // Particles: tiny pixel glyphs.
    for (const p of this.particles) {
      const a = 1 - p.life / p.max, x = Math.round(p.x), y = Math.round(p.y)
      const c = p.kind === 'dot' ? P.conf[p.c]! : p.kind === 'heart' ? P.body : p.kind === 'spark' ? P.lit : P.acc
      if (a < 0.25 && ((p.life * 20) | 0) % 2) continue
      const g = GLYPHS[p.kind]
      for (let yy = 0; yy < g.length; yy++) for (let xx = 0; xx < g[yy]!.length; xx++) if (g[yy]![xx] === '#') put(x + xx, y + yy, c)
    }
    // Write only if something changed.
    let same = true
    for (let i = 0; i < b.length; i++) if (b[i] !== this.prev[i]) { same = false; break }
    if (same) return
    this.prev.set(b)
    this.ctx.putImageData(this.img, 0, 0)
  }

  private inside(px: number, py: number, bw: number, bh: number, br: number, ears: number[][], wings: number[][]) {
    // Body: a rounded box standing on the feet.
    // A slight egg taper (narrower at the top) gives a friendlier, less generic silhouette.
    const tk = 1 - 0.07 * Math.max(0, Math.min(1, -py / bh))
    const qx = Math.abs(px) / tk - (bw - br), qy = Math.abs(py + bh / 2) - (bh / 2 - br)
    // Only the sign of the signed distance is used. Compare squared distances
    // and short circuit the union as soon as a shape contains the pixel.
    const x = Math.max(qx, 0), y = Math.max(qy, 0)
    if (x*x + y*y <= br*br) return true
    for (const e of ears) if (taper(px, py, e[0]!, e[1]!, e[2]!, e[3]!, e[4]!, e[5]!)) return true
    for (const w of wings) if (taper(px, py, w[0]!, w[1]!, w[2]!, w[3]!, w[4]!, 1.1)) return true
    return false
  }
}

// Tapered capsule: radius r0 at (ax, ay) narrowing to r1 at (bx, by).
function taper(px: number, py: number, ax: number, ay: number, bx: number, by: number, r0: number, r1: number) {
  const pax = px - ax, pay = py - ay, bax = bx - ax, bay = by - ay
  const h = Math.max(0, Math.min(1, (pax * bax + pay * bay) / (bax * bax + bay * bay || 1)))
  const x = pax - bax * h, y = pay - bay * h, r = r0 + (r1 - r0) * h
  return r >= 0 && x*x + y*y <= r*r
}

const GLYPHS: Record<Particle['kind'], string[]> = {
  z: ['###', '..#', '.#.', '#..', '###'].map(r => r.slice(0, 3)),
  heart: ['#.#', '###', '.#.'],
  spark: ['.#.', '###', '.#.'],
  dot: ['#'],
  note: ['.##', '.#.', '##.'],
}
