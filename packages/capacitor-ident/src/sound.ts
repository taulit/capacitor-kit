import { impactAt, TIMELINES, type Mode } from './timeline.ts'

/**
 * The ident's sounds, synthesised with Web Audio (no files): filtered noise bursts with short envelopes and a little
 * resonant body, through a small generated room. Stone, not arcade: quiet, dry, short.
 *
 * - scratch: the guide hairlines being scored (soft high noise, rising)
 * - tap + scrape: a chisel strike when a stroke starts, then the edge running along it
 * - impact: the stem lands (low thump, crack, grit) with the stone chips ticking away
 * - tick: one per letter
 * - tail: a low stone resonance after the impact
 *
 * Never blocks the ident: when the AudioContext cannot run (autoplay policy, no audio device), it stays silent.
 */

type Kind = 'scratch' | 'tap' | 'scrape' | 'impact' | 'tick' | 'tail'
type Cue = { at: number; kind: Kind; i: number; d: number }

/** The cues of a mode, at the times of the timeline. */
export function cues(mode: Mode): Cue[] {
  if (mode === 'still') return []
  const tl = TIMELINES[mode]
  const impact = impactAt(tl)
  const strikes = tl.cuts.slice(0, 4)
  if (mode === 'short') {
    // a single strike and the impact
    return [
      { at: tl.cuts[0]!.t, kind: 'tap', i: 0, d: 0 },
      { at: impact, kind: 'impact', i: 0, d: 0 },
    ]
  }
  const out: Cue[] = [{ at: 0, kind: 'scratch', i: 0, d: 320 }]
  strikes.forEach(({ t, d }, i) => {
    out.push({ at: t, kind: 'tap', i, d: 0 }, { at: t + 8, kind: 'scrape', i, d })
  })
  // the stem: struck, driven down, lands
  out.push({ at: tl.cuts[4]!.t, kind: 'tap', i: 4, d: 0 })
  out.push(
    { at: impact, kind: 'impact', i: 0, d: 0 },
    { at: impact + 20, kind: 'tail', i: 0, d: 0 },
  )
  for (let i = 0; i < 6; i++)
    out.push({ at: tl.letters.t + i * tl.letters.step, kind: 'tick', i, d: 0 })
  return out
}

type Ctor = new () => AudioContext

export type Sound = {
  /** schedule the cues; `elapsed` ms of the ident have passed already (late cues are dropped) */
  play(list: Cue[], elapsed?: number): void
  /** ramp down to silence within `ms`, then close (any end but the natural one) */
  fade(ms: number): void
  /** the ident is over: close once the scheduled sounds have rung out, at once when nothing was scheduled */
  release(): void
}

const VOLUME = 0.42
/** the scheduled sounds ring out this long after the last cue */
const RING_OUT = 1500

type Session = { type: string }
/** open contexts that set WebKit's audio session to ambient; the last one to close resets it */
let ambient = 0

/** Opens an AudioContext and asks it to run; null when Web Audio is missing or fails. */
export function openSound(
  Context: Ctor | undefined = globalThis.AudioContext ??
    (globalThis as { webkitAudioContext?: Ctor }).webkitAudioContext,
): Sound | null {
  let ctx: AudioContext
  // WebKit's Audio Session API: mix with other audio and follow the silent switch (the iOS shell sets the same)
  const session = (navigator as { audioSession?: Session }).audioSession
  try {
    if (!Context) return null
    ctx = new Context()
    void ctx.resume?.().catch(() => {})
  } catch {
    return null
  }
  if (session && ambient++ === 0) session.type = 'ambient'
  /** when play() was called: a context that starts running later skips what is past by then */
  let playedAt = 0
  let master: GainNode | undefined
  let stopped = false
  let closed = false
  let closeTimer: ReturnType<typeof setTimeout> | undefined
  /** cues waiting for the context to run */
  let pending: [Cue[], number] | undefined
  const onState = () => {
    if (ctx.state !== 'running' || !pending) return
    const [list, elapsed] = pending
    pending = undefined
    try {
      schedule(list, elapsed + performance.now() - playedAt)
    } catch {}
  }

  const close = () => {
    if (closed) return
    closed = true
    stopped = true
    clearTimeout(closeTimer)
    ctx.removeEventListener?.('statechange', onState)
    void ctx.close?.().catch(() => {})
    // later media in the page (the app's own) gets WebKit's default session back
    if (session && --ambient === 0) session.type = 'auto'
  }

  function schedule(list: Cue[], elapsed: number) {
    // output latency: sound starts a little earlier so it is heard with the frame (capped, Android can be high)
    const latency = Math.min(0.08, ctx.outputLatency || ctx.baseLatency || 0)
    const now = ctx.currentTime
    master = ctx.createGain()
    master.gain.value = VOLUME
    const comp = ctx.createDynamicsCompressor()
    comp.threshold.value = -14
    comp.ratio.value = 4
    master.connect(comp).connect(ctx.destination)
    const room = ctx.createConvolver()
    room.buffer = impulse(ctx)
    const wet = ctx.createGain()
    wet.gain.value = 0.16
    room.connect(wet).connect(master)
    const bus = ctx.createGain()
    bus.connect(master)
    bus.connect(room)
    const v = voices(ctx, bus, noiseBuffer(ctx))
    let last = 0
    for (const cue of list) {
      const at = now + (cue.at - elapsed) / 1000 - latency
      if (at < now - 0.02) continue
      v[cue.kind](Math.max(at, now), cue)
      last = Math.max(last, cue.at - elapsed)
    }
    // free the audio hardware when the last sound has rung out
    clearTimeout(closeTimer)
    closeTimer = setTimeout(close, last + RING_OUT)
  }

  return {
    play(list, elapsed = 0) {
      if (stopped || list.length === 0) return
      playedAt = performance.now()
      try {
        if (ctx.state === 'running') {
          schedule(list, elapsed)
          return
        }
        // not running yet: start when it does, with whatever cues are still ahead; never wait for it
        pending = [list, elapsed]
        ctx.addEventListener?.('statechange', onState)
      } catch {}
    },
    fade(ms) {
      if (stopped) return
      stopped = true
      pending = undefined
      clearTimeout(closeTimer)
      try {
        if (master) {
          const t = ctx.currentTime
          master.gain.cancelScheduledValues(t)
          master.gain.setValueAtTime(master.gain.value, t)
          master.gain.linearRampToValueAtTime(0, t + ms / 1000)
        }
      } catch {}
      closeTimer = setTimeout(close, master ? ms + 30 : 0)
    },
    release() {
      pending = undefined
      // a context that never ran (autoplay policy, no device) or had nothing to play
      if (!master) close()
    },
  }
}

function noiseBuffer(ctx: AudioContext) {
  const buffer = ctx.createBuffer(1, Math.round(ctx.sampleRate * 0.5), ctx.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  return buffer
}

/** A small, dry stone room: decaying noise, a little longer on the right. */
function impulse(ctx: AudioContext) {
  const length = Math.round(ctx.sampleRate * 0.45)
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate)
  for (let c = 0; c < 2; c++) {
    const data = buffer.getChannelData(c)
    for (let i = 0; i < length; i++)
      data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** (3.2 - c * 0.4)
  }
  return buffer
}

function voices(ctx: AudioContext, out: AudioNode, noise: AudioBuffer) {
  /** gain envelope: rise in `attack`, exponential fall over `decay` (seconds) */
  const env = (at: number, peak: number, attack: number, decay: number) => {
    const g = ctx.createGain()
    g.gain.setValueAtTime(0, at)
    g.gain.linearRampToValueAtTime(peak, at + attack)
    g.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay)
    g.connect(out)
    return g
  }
  const filter = (type: BiquadFilterType, freq: number, q: number) => {
    const f = ctx.createBiquadFilter()
    f.type = type
    f.frequency.value = freq
    f.Q.value = q
    return f
  }
  /** noise through filters into an envelope */
  const burst = (at: number, length: number, gain: GainNode, ...chain: BiquadFilterNode[]) => {
    const src = ctx.createBufferSource()
    src.buffer = noise
    // a different stretch of the noise each time
    const offset = Math.random() * 0.3
    let node: AudioNode = src
    for (const f of chain) node = node.connect(f)
    node.connect(gain)
    src.start(at, offset, length + 0.05)
    return chain
  }
  const tone = (at: number, from: number, to: number, glide: number, gain: GainNode) => {
    const osc = ctx.createOscillator()
    osc.frequency.setValueAtTime(from, at)
    osc.frequency.exponentialRampToValueAtTime(to, at + glide)
    osc.connect(gain)
    osc.start(at)
    osc.stop(at + glide + 0.4)
  }

  return {
    scratch(at: number, { d }: Cue) {
      const s = d / 1000
      const [band] = burst(
        at,
        s,
        env(at, 0.05, 0.07, s),
        filter('bandpass', 3200, 0.8),
        filter('highpass', 1800, 0.5),
      )
      band!.frequency.exponentialRampToValueAtTime(6000, at + s)
    },
    tap(at: number, { i }: Cue) {
      // bright strike, slightly lower with every stroke
      burst(
        at,
        0.03,
        env(at, 0.55, 0.0008, 0.022),
        filter('highpass', 2200, 0.7),
        filter('bandpass', 4300 - i * 180, 1.4),
      )
      // the stone's body under the chisel
      burst(at, 0.06, env(at, 0.32, 0.001, 0.045), filter('lowpass', 950 - i * 40, 0.9))
      // a faint ring
      tone(at, 2650 - i * 110, 2500 - i * 110, 0.05, env(at, 0.035, 0.001, 0.06))
    },
    scrape(at: number, { d, i }: Cue) {
      const s = Math.max(0.05, d / 1000)
      const [band] = burst(at, s, env(at, 0.06, 0.012, s), filter('bandpass', 1700 + i * 120, 2.2))
      band!.frequency.exponentialRampToValueAtTime(2600 + i * 120, at + s)
    },
    impact(at: number) {
      // low thump
      tone(at, 120, 46, 0.16, env(at, 0.6, 0.002, 0.26))
      // crack and grit
      burst(at, 0.09, env(at, 0.36, 0.001, 0.07), filter('bandpass', 1350, 0.9))
      burst(at, 0.2, env(at, 0.12, 0.003, 0.16), filter('lowpass', 3000, 0.7))
      // chips flying off
      for (const [dt, f] of [
        [0.035, 5600],
        [0.07, 6800],
        [0.11, 6100],
      ] as const)
        burst(at + dt, 0.02, env(at + dt, 0.07, 0.0005, 0.012), filter('bandpass', f, 6))
    },
    tick(at: number, { i }: Cue) {
      burst(at, 0.02, env(at, 0.13, 0.0005, 0.014), filter('bandpass', 6200 + (i % 2) * 700, 5))
    },
    tail(at: number) {
      burst(at, 0.9, env(at, 0.32, 0.01, 0.85), filter('bandpass', 190, 14))
      tone(at, 98, 96, 0.7, env(at, 0.04, 0.02, 0.7))
    },
  } satisfies Record<Kind, (at: number, cue: Cue) => void>
}
