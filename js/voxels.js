/* ==========================================================================
   Emberfall Spire — voxel core.
   Classic script: every top-level name here is shared with the later scripts.
   All builder coordinates are in voxels; one voxel is VOXEL world units.
   ========================================================================== */

const VOXEL = 0.5;                       // world edge of one voxel: two per "human" unit

function logStep(message, ...args) {
  console.info('[emberfall] ' + message, ...args);
}

/* ---- deterministic randomness: the island is identical on every load --- */

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), 1 | t);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rnd = mulberry32(0x5eED17);

function pick(list) { return list[(rnd() * list.length) | 0]; }

function hash2(i, j) {
  const n = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi) * (1 - u) + hash2(xi + 1, yi) * u;
  const b = hash2(xi, yi + 1) * (1 - u) + hash2(xi + 1, yi + 1) * u;
  return a * (1 - v) + b * v;
}

function smoothstep01(t) {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
}

/* ---- palette: alpine dusk, cold slate stone, warm amber windows -------- */

const P = {
  grass:      [0x5d8c44, 0x69984f, 0x507c3b, 0x6f9a52],
  grassDry:   [0x7f9448, 0x8a9a52],
  dirt:       [0x7a5638, 0x6a4a30, 0x835f3f],
  rock:       [0x6f7481, 0x656a77, 0x7a7f8c],
  stone:      [0x8d929d, 0x828793, 0x989da9, 0x787d89],
  stoneDeep:  [0x4c505c, 0x414552],
  stoneWarm:  [0xa3907b, 0x96836f, 0xb0a08a],
  cobble:     [0x8a8579, 0x7c776c, 0x959086],
  timber:     [0x6d4b2e, 0x5e4128, 0x7a5636],
  timberDark: [0x43301e, 0x382818],
  plank:      [0x8b6a41, 0x99764b],
  shingle:    [0x3b4a66, 0x334059, 0x445473],
  shingleRim: [0x2b3549],
  banner:     [0x9b2c3e, 0x862434],
  bannerTrim: [0xd9a441],
  gold:       [0xd9a441, 0xe8b756],
  iron:       [0x3a3d46, 0x30333b],
  snow:       [0xdfe7f2, 0xd2dbe8],
  pine:       [0x2f5c3f, 0x37684a, 0x285236],
  leaf:       [0x557f3c, 0x618c45, 0x4a7033],
  hay:        [0xc39a4e, 0xb98f45],
  sand:       [0xd7c099, 0xcdb690, 0xe0c9a2, 0xc4ae88],
  sandDeep:   [0x8f7d5f, 0x7e6d52],
  sponge:     [0xcf9a4a, 0xb9863d],
  shell:      [0xe6dfe0, 0xd9cfd3, 0xe0cfd8],
  seaweed:    [0x3f6b4f, 0x35593f],
  cloth:      [0x56406e, 0x63497d],
  redRock:    [0x7a3a2c, 0x6c3226, 0x84422f, 0x733829],
  redRockDeep:[0x4e2219, 0x451d16, 0x57281d],
  cloud:      [0xf4f1f6, 0xebe7f0, 0xe0dbe6],
};

const GLOW = {
  window:  0xffc46b,
  flame:   0xffa542,
  ember:   0xff7a34,
  lantern: 0xffd28a,
  lamp:    0xffb968,
};

/* ---- occupancy: one map of solid voxels keyed by a packed integer ------ */

const KEY_HALF = 512;                    // x and z run from -512 to 511
const KEY_SPAN = 1024;
const KEY_Y_HALF = 256;                  // y runs from -256 to 255
const KEY_Y_SPAN = 512;

const key = (x, y, z) => ((x + KEY_HALF) * KEY_SPAN + (z + KEY_HALF)) * KEY_Y_SPAN + (y + KEY_Y_HALF);
const columnKey = (x, z) => (x + KEY_HALF) * KEY_SPAN + (z + KEY_HALF);

const voxels = new Map();
const glowVoxels = [];

const has = (x, y, z) => voxels.has(key(x, y, z));

/** A paint is either a palette to pick from or a function of the cell. */
function colorOf(paint, x, y, z) {
  return typeof paint === 'function' ? paint(x, y, z) : pick(paint);
}

/** Keys of the voxels the blast burns away: trees, grass, and everything built of wood. */
const flammable = new Set();
let buildingFlammable = false;

/** Run a builder whose every voxel burns away. */
function buildFlammable(build) {
  buildingFlammable = true;
  build();
  buildingFlammable = false;
}

function put(x, y, z, paint) {
  const k = key(x, y, z);
  if (voxels.has(k)) return false;
  voxels.set(k, { x, y, z, color: colorOf(paint, x, y, z) });
  if (buildingFlammable) flammable.add(k);
  return true;
}

/** Overwrite whatever is in the cell. */
function paintOver(x, y, z, paint) {
  voxels.set(key(x, y, z), { x, y, z, color: colorOf(paint, x, y, z) });
}

function erase(x, y, z) { voxels.delete(key(x, y, z)); }

/** Solid rectangular prism, inclusive on all six bounds. */
function fill(x0, x1, y0, y1, z0, z1, paint) {
  for (let x = x0; x <= x1; x++)
    for (let y = y0; y <= y1; y++)
      for (let z = z0; z <= z1; z++) put(x, y, z, paint);
}

/** Ring of voxels at height y whose planar radius lies in [rIn, rOut]. */
function ring(y, rIn, rOut, paint, cx = 0, cz = 0, span = null) {
  const R = Math.ceil(rOut) + 1;
  for (let x = -R; x <= R; x++) {
    for (let z = -R; z <= R; z++) {
      const d = Math.hypot(x, z);
      if (d < rIn || d > rOut) continue;
      if (span && !span(x, z)) continue;
      put(x + cx, y, z + cz, paint);
    }
  }
}

/** Hollow cylindrical wall between two radii, over a height range. */
function shell(y0, y1, rIn, rOut, paint) {
  for (let y = y0; y <= y1; y++) ring(y, rIn, rOut, paint);
}

/** Vertical column of voxels. */
function column(x, z, y0, y1, paint) {
  for (let y = y0; y <= y1; y++) put(x, y, z, paint);
}

/**
 * Every glowing thing belongs to a light source: one window, one lamp, one
 * fire.  Sources are what the wizard lights one by one and the blast puts out.
 */
let glowSourceCount = 0;
function newGlowSource() { return glowSourceCount++; }

/** Emissive block, inclusive bounds. Glow voxels live outside the occupancy map. */
function glowBox(x0, x1, y0, y1, z0, z1, color, source = newGlowSource()) {
  for (let x = x0; x <= x1; x++)
    for (let y = y0; y <= y1; y++)
      for (let z = z0; z <= z1; z++) glowVoxels.push({ x, y, z, color, source });
}

/** Turn an existing solid voxel into glow (a lit pane set into a wall). */
function punchGlow(x, y, z, color, source) {
  if (!has(x, y, z)) return;
  erase(x, y, z);
  glowVoxels.push({ x, y, z, color, source });
}

/**
 * Ashlar paint for round walls: blocks BLOCK_W voxels long and BLOCK_H high,
 * every second course offset by half a block, each block one palette colour.
 */
const ASHLAR = { blockW: 3, blockH: 2 };

function ashlar(palette) {
  return (x, y, z) => {
    const course = Math.floor(y / ASHLAR.blockH);
    const around = (Math.atan2(z, x) + Math.PI) * Math.hypot(x, z);
    const block = Math.floor(around / ASHLAR.blockW + (course & 1) * 0.5);
    return palette[Math.floor(hash2(block, course) * palette.length)];
  };
}

/**
 * Recessed window in a round wall at compass angle `deg`: the outer wall is
 * cut away, the innermost layers become glowing glass, a stone sill juts out
 * below and a lintel caps it.
 */
function wallWindow(deg, rIn, rOut, y0, height, width, color) {
  const a = deg * Math.PI / 180;
  const ca = Math.cos(a), sa = Math.sin(a);
  const R = Math.ceil(rOut) + 2;
  const halfW = width / 2;
  const source = newGlowSource();

  for (let x = -R; x <= R; x++) {
    for (let z = -R; z <= R; z++) {
      const radial = x * ca + z * sa;
      const across = -x * sa + z * ca;
      if (radial < rIn - 1 || Math.abs(across) > halfW) continue;

      if (radial <= rOut + 1) {
        for (let y = y0; y < y0 + height; y++) {
          if (!has(x, y, z)) continue;
          if (radial < rIn + 1) punchGlow(x, y, z, color, source);
          else erase(x, y, z);
        }
      }

      if (radial > rOut - 1 && radial <= rOut + 1) {
        put(x, y0 - 1, z, P.stoneWarm);               // sill
        put(x, y0 + height, z, P.stoneWarm);          // lintel
      }
    }
  }
}
