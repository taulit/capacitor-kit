/**
 * The taulit logo on its grid, the one source of the ident's shapes: the web markup (markup.ts), the Android splash
 * drawable and the iOS launch images (native/generate.ts) are built from it. Paths use only M, H, V, L and Z.
 *
 * Mark: 128 × 128 units (visible part x 8 to 120, y 14 to 114), stroke 8, cut ends at 45°, stem ending in a 12 unit tip.
 * Wordmark TAULIT: 48 units high (6 × 8), letters on the same 8 grid, 16 units apart.
 */

/** Fixed taulit colors, independent of the app's theme. */
export const colors = {
  background: '#121417',
  cream: '#EDE8DE',
  /** the "scored" mark of the first frame (native splash icon) */
  scored: '#2A2D31',
}

export const MARK =
  'M8,14 H120 L112,22 H68 V62 H100 L92,70 H68 V102 L64,114 L60,102 V70 H36 L28,62 H60 V22 H16 Z ' +
  'M28,46 H52 L44,54 H36 Z M76,46 H100 L92,54 H84 Z'

type Piece = {
  /** polygon in mark units */
  points: string
  /** bounding box x0, y0, x1, y1 */
  box: [number, number, number, number]
  /** x: cut from left to right, y: from top to bottom */
  dir: 'x' | 'y'
}

/** The strokes in the order they are cut. */
export const PIECES: Piece[] = [
  { points: '8,14 120,14 112,22 16,22', box: [8, 14, 120, 22], dir: 'x' }, // top bar
  { points: '28,46 52,46 44,54 36,54', box: [28, 46, 52, 54], dir: 'x' }, // left notch
  { points: '76,46 100,46 92,54 84,54', box: [76, 46, 100, 54], dir: 'x' }, // right notch
  { points: '28,62 100,62 92,70 36,70', box: [28, 62, 100, 70], dir: 'x' }, // crossbar
  // stem: starts at y 18 (inside the top bar), so no antialiasing seam shows where the two meet
  { points: '60,18 68,18 68,102 64,114 60,102', box: [60, 18, 68, 114], dir: 'y' },
]

/** Letters of TAULIT: x offset and width in wordmark units, path relative to the letter. */
export const LETTERS: [x: number, width: number, path: string][] = [
  [0, 40, 'M0,0 H40 L32,8 H24 V36 L20,48 L16,36 V8 H8 Z'],
  [56, 40, 'M8,0 H32 L40,8 V48 H32 V32 H8 V48 H0 V8 Z M8,8 V24 H32 V8 Z'],
  [112, 40, 'M0,0 H8 V40 H32 V0 H40 V40 L32,48 H8 L0,40 Z'],
  [168, 32, 'M0,0 H8 V40 H32 L24,48 H0 Z'],
  [216, 8, 'M0,0 H8 V48 H0 Z'],
  [240, 40, 'M0,0 H40 L32,8 H24 V36 L20,48 L16,36 V8 H8 Z'],
]
export const WORD = { width: 280, height: 48 }

/**
 * Layout in mark units: the mark's 128 box is centred on the screen, the wordmark sits below it.
 * NATIVE_UNIT is the size of one unit on the native splash (dp on Android, pt on iOS): the 128 box is 160 × 160,
 * inside Android's 192 dp icon circle (farthest mark corner at 94 dp from the centre).
 */
export const NATIVE_UNIT = 1.25
/** wordmark units per mark unit */
export const WORD_SCALE = 0.576
/** top of the wordmark below the screen centre */
export const WORD_TOP = 83.2

/** Polygons of a path (M, H, V, L, Z only) as point lists. */
export function polygons(path: string): [number, number][][] {
  const out: [number, number][][] = []
  let x = 0
  let y = 0
  let current: [number, number][] = []
  for (const [, cmd = '', args = ''] of path.matchAll(/([MHVLZ])([^MHVLZ]*)/g)) {
    const n = args
      .trim()
      .split(/[\s,]+/)
      .filter(Boolean)
      .map(Number)
    if (cmd === 'M') {
      current = []
      out.push(current)
    }
    if (cmd === 'M' || cmd === 'L') [x = x, y = y] = n
    else if (cmd === 'H') x = n[0] ?? x
    else if (cmd === 'V') y = n[0] ?? y
    else continue
    current.push([x, y])
  }
  return out
}
