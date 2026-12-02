import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { cues, openSound } from './sound.ts'
import { impactAt, TIMELINES } from './timeline.ts'

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

type Fn = (...args: unknown[]) => void
const param = () => ({
  value: 1,
  setValueAtTime: vi.fn<Fn>(),
  linearRampToValueAtTime: vi.fn<Fn>(),
  exponentialRampToValueAtTime: vi.fn<Fn>(),
  cancelScheduledValues: vi.fn<Fn>(),
})
const node = () => {
  const n = {
    connect: (next: unknown) => next,
    start: vi.fn<Fn>(),
    stop: vi.fn<Fn>(),
    gain: param(),
    frequency: param(),
    Q: param(),
    threshold: param(),
    ratio: param(),
    buffer: null as unknown,
    type: '',
  }
  return n
}

/** A fake AudioContext in the given state; counts the nodes it creates. */
function fakeContext(state: 'running' | 'suspended', resume = async () => {}) {
  const made = { nodes: 0, closed: 0, gains: [] as ReturnType<typeof node>[] }
  class Fake {
    state = state
    currentTime = 0
    sampleRate = 8000
    outputLatency = 0.02
    baseLatency = 0
    destination = node()
    resume = resume
    close = async () => {
      made.closed++
    }
    addEventListener = vi.fn<Fn>()
    removeEventListener = vi.fn<Fn>()
    createBuffer = (channels: number, length: number) => ({
      getChannelData: () => new Float32Array(length * channels),
    })
    createGain = () => {
      made.nodes++
      const g = node()
      made.gains.push(g)
      return g
    }
    createDynamicsCompressor = () => (made.nodes++, node())
    createConvolver = () => (made.nodes++, node())
    createBiquadFilter = () => (made.nodes++, node())
    createBufferSource = () => (made.nodes++, node())
    createOscillator = () => (made.nodes++, node())
  }
  return { Context: Fake as unknown as new () => AudioContext, made }
}

/** An AudioContext constructor that fails (no audio device). */
function Broken() {
  throw new Error('no audio device')
}

test('no Web Audio, or a context that cannot be created: silent, no error', () => {
  expect(openSound(undefined)).toBeNull()
  expect(openSound(Broken as unknown as new () => AudioContext)).toBeNull()
})

test('a context that never starts (autoplay policy) stays silent, never blocks and is closed after the ident', () => {
  const { Context, made } = fakeContext('suspended', () => Promise.reject(new Error('gesture')))
  const sound = openSound(Context)!
  expect(() => sound.play(cues('full'))).not.toThrow()
  expect(made.nodes).toBe(0)
  sound.release()
  expect(made.closed).toBe(1)
  // replays open their own context; none is left open
  const again = openSound(Context)!
  again.play(cues('full'))
  again.release()
  expect(made.closed).toBe(2)
})

test('a running context schedules the cues and closes once they have rung out', () => {
  const { Context, made } = fakeContext('running')
  const sound = openSound(Context)!
  sound.play(cues('full'))
  expect(made.nodes).toBeGreaterThan(20)
  sound.release()
  expect(made.closed).toBe(0)
  vi.advanceTimersByTime(3000)
  expect(made.closed).toBe(1)
})

test('a tap skip or a cut-short ident ramps it down, then closes it', () => {
  const { Context, made } = fakeContext('running')
  const sound = openSound(Context)!
  sound.play(cues('full'))
  const master = made.gains[0]!
  sound.fade(140)
  expect(master.gain.linearRampToValueAtTime).toHaveBeenCalledWith(0, 0.14)
  vi.advanceTimersByTime(200)
  expect(made.closed).toBe(1)
})

test('a late start (Android ringer answer) drops the cues already past', () => {
  const { Context, made } = fakeContext('running')
  openSound(Context)!.play(cues('full'))
  const all = made.nodes
  const late = fakeContext('running')
  openSound(late.Context)!.play(cues('full'), 700)
  expect(late.made.nodes).toBeGreaterThan(0)
  expect(late.made.nodes).toBeLessThan(all)
})

test("WebKit's audio session is ambient only while an ident sound is open", () => {
  const session = { type: 'auto' }
  vi.stubGlobal('navigator', { audioSession: session })
  try {
    const { Context } = fakeContext('suspended')
    const a = openSound(Context)!
    const b = openSound(Context)!
    expect(session.type).toBe('ambient')
    a.release()
    expect(session.type).toBe('ambient')
    b.release()
    expect(session.type).toBe('auto')
  } finally {
    vi.unstubAllGlobals()
  }
})

test('cues follow the timeline; the short version keeps one tap and the impact; reduced motion none', () => {
  const full = cues('full')
  expect(full.find((c) => c.kind === 'impact')?.at).toBe(impactAt(TIMELINES.full))
  expect(full.filter((c) => c.kind === 'tap')).toHaveLength(5)
  expect(full.filter((c) => c.kind === 'tick')).toHaveLength(6)
  expect(cues('short').map((c) => c.kind)).toEqual(['tap', 'impact'])
  expect(cues('still')).toEqual([])
})
