/* ==========================================================================
   Torches, the campfire, the well, the yard clutter, fences, trees,
   boulders, grass and the scaffold.  Flickering lights are collected in
   `flickers` and added to the scene once it exists.
   ========================================================================== */

const flickers = [];

function flameLight(x, y, z, intensity, range) {
  const light = new THREE.PointLight(0xff9a44, intensity * 0.55, range, 2);
  light.position.set(x * VOXEL, y * VOXEL, z * VOXEL);
  flickers.push({ light, phase: rnd() * 7 });
}

/** Torch on a timber post standing on the ground: iron cup, a two-voxel flame. */
function groundTorch(x, z, height, lit) {
  const y0 = surfaceY(x, z) + 1;
  column(x, z, y0, y0 + height - 1, P.timberDark);
  const tip = y0 + height;
  put(x, tip, z, P.iron);
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) put(x + dx, tip + 1, z + dz, P.iron);
  glowBox(x, x, tip + 1, tip + 2, z, z, GLOW.flame);
  if (lit) flameLight(x, tip + 2, z, 26, 32);
}

/** Unlit iron torch bracketed onto the balcony deck. */
function deckTorch(x, z) {
  column(x, z, DECK_Y + 1, DECK_Y + 2, P.iron);
  glowBox(x, x, DECK_Y + 3, DECK_Y + 4, z, z, GLOW.flame);
}

function placeTorches() {
  const ground = [[6, 20], [-6, 20], [18, 24], [-18, 24], [24, 8]];
  for (const [x, z] of ground) groundTorch(x, z, 6, true);
  for (const [x, z] of [[16, 0], [-16, 0], [0, 16], [0, -16]]) deckTorch(x, z);
  logStep('torches placed: %d lit on the ground, 4 on the deck', ground.length);
}

/* ---- campfire: a ring of stones, crossed logs, flame and embers ---------- */
function buildCampfire() {
  const cx = 26, cz = -14, cy = surfaceY(cx, cz);

  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 6;
    const x = Math.round(cx + 4.6 * Math.cos(a)), z = Math.round(cz + 4.6 * Math.sin(a));
    put(x, cy + 1, z, P.rock);
    if (i % 3 === 0) put(x, cy + 2, z, P.rock);
  }
  for (let i = -3; i <= 3; i++) {                                // two logs, crossed
    put(cx + i, cy + 1, cz + i, P.timberDark);
    put(cx + i, cy + 1, cz - i, P.timber);
  }
  const fire = newGlowSource();
  glowBox(cx, cx + 1, cy + 2, cy + 3, cz, cz, GLOW.flame, fire);
  glowBox(cx, cx, cy + 4, cy + 4, cz, cz, GLOW.flame, fire);
  glowBox(cx - 1, cx - 1, cy + 2, cy + 2, cz + 1, cz + 1, GLOW.ember, fire);
  glowBox(cx + 2, cx + 2, cy + 2, cy + 2, cz - 1, cz - 1, GLOW.ember, fire);

  const fireLight = new THREE.PointLight(0xff8a3a, 15, 30, 2);
  fireLight.position.set(cx * VOXEL, (cy + 5) * VOXEL, cz * VOXEL);
  flickers.push({ light: fireLight, phase: 2.1 });
}

/* ---- well: a round stone curb with water inside, a gabled roof, a bucket */
function buildWell() {
  const wx = -22, wz = 16, wy = surfaceY(wx, wz);

  for (let x = wx - 5; x <= wx + 5; x++) {
    for (let z = wz - 5; z <= wz + 5; z++) {
      const d = Math.hypot(x - wx, z - wz);
      if (d < 2.6) {
        for (let y = wy + 1; y <= wy + 2; y++) stillWater.push({ x, y, z });
      } else if (d < 4.8) {
        for (let y = wy + 1; y <= wy + 3; y++) put(x, y, z, y === wy + 3 ? P.stoneWarm : P.stone);
      }
    }
  }

  // posts, crossbar, rope and bucket
  for (const side of [-1, 1]) column(wx + side * 4, wz, wy + 4, wy + 11, P.timber);
  fill(wx - 3, wx + 3, wy + 9, wy + 9, wz, wz, P.timberDark);
  column(wx, wz, wy + 6, wy + 8, P.iron);
  fill(wx, wx + 1, wy + 4, wy + 5, wz, wz + 1, P.plank);

  // gabled roof running along x
  for (let s = 0; s <= 3; s++)
    for (const side of [-1, 1])
      fill(wx - 5, wx + 5, wy + 12 + s, wy + 12 + s, wz + side * (3 - s), wz + side * (3 - s), s === 0 ? P.shingleRim : P.shingle);
  fill(wx - 5, wx + 5, wy + 15, wy + 15, wz, wz, P.shingleRim);

  glowBox(wx + 4, wx + 4, wy + 7, wy + 8, wz + 1, wz + 1, GLOW.lamp);
}

/* ---- barrels, crates and hay near the gate ------------------------------ */
function barrel(bx, bz, y0) {
  const height = 6;
  for (let y = y0; y < y0 + height; y++) {
    const hoop = y === y0 + 1 || y === y0 + height - 2;
    for (let x = -1; x <= 1; x++)
      for (let z = -1; z <= 1; z++) {
        const corner = x !== 0 && z !== 0;
        if (corner && !hoop) continue;
        put(bx + x, y, bz + z, hoop ? P.iron : P.timber);
      }
  }
  fill(bx - 1, bx + 1, y0 + height, y0 + height, bz, bz, P.timberDark);
  fill(bx, bx, y0 + height, y0 + height, bz - 1, bz + 1, P.timberDark);
}

function crate(cx, cz, y0) {
  const size = 4;
  for (let x = 0; x < size; x++)
    for (let y = 0; y < size; y++)
      for (let z = 0; z < size; z++) {
        const edges = (x === 0 || x === size - 1) + (y === 0 || y === size - 1) + (z === 0 || z === size - 1);
        put(cx + x, y0 + y, cz + z, edges >= 2 ? P.timberDark : P.plank);
      }
}

function hayBale(hx, hz, y0) {
  for (let x = 0; x < 4; x++)
    for (let y = 0; y < 3; y++)
      for (let z = 0; z < 4; z++) put(hx + x, y0 + y, hz + z, x === 1 ? [P.hay[1]] : P.hay);
}

function buildYard() {
  const yard = COURT_Y + 1;
  for (const [bx, bz] of [[10, 26], [13, 30], [-10, 26]]) barrel(bx, bz, yard);
  for (const [cx, cz] of [[-17, 27], [-19, 31], [17, 27]]) crate(cx, cz, yard);
  crate(-18, 29, yard + 4);
  for (const [hx, hz] of [[22, 18], [25, 21]]) hayBale(hx, hz, yard);
  hayBale(23, 19, yard + 3);
}

/* ---- fence along the approach: posts with two continuous rails ---------- */
function buildFence() {
  for (const side of [-6, 6]) {
    for (let z = 22; z < 52; z++) {
      const y0 = surfaceY(side, z) + 1;
      if (z % 4 === 2) column(side, z, y0, y0 + 5, P.timber);
      put(side, y0 + 2, z, P.timberDark);
      put(side, y0 + 4, z, P.timberDark);
    }
  }
}

/* ---- trees: tiered conifers and lumpy broadleaves ----------------------- */
function conifer(tx, tz, base) {
  const tiers = 4;
  for (let t = 0; t < tiers; t++) {
    const tierBase = base + t * 3;
    for (let L = 0; L < 4; L++) {
      const r = 6.4 - t * 1.4 - L * 1.0;
      if (r < 0.6) continue;
      const y = tierBase + L;
      for (let x = -7; x <= 7; x++)
        for (let z = -7; z <= 7; z++) {
          if ((x - 0.5) ** 2 + (z - 0.5) ** 2 > r * r) continue;
          const snowy = L === 0 && t > 0 && vnoise((tx + x) * 0.4, (tz + z) * 0.4) > 0.62;
          put(tx + x, y, tz + z, snowy ? P.snow : P.pine);
        }
    }
  }
  put(tx, base + tiers * 3 + 1, tz, P.pine);
}

function broadleaf(tx, tz, cy) {
  for (let x = -7; x <= 7; x++)
    for (let z = -7; z <= 7; z++)
      for (let y = 0; y <= 9; y++) {
        const lump = 1 + 0.25 * vnoise((tx + x) * 0.35 + y * 0.2, (tz + z) * 0.35);
        if ((x - 0.5) ** 2 + (z - 0.5) ** 2 + (y - 4.5) ** 2 * 1.9 <= 36 * lump) put(tx + x, cy + y, tz + z, P.leaf);
      }
}

function buildTrees() {
  const spots = [[-34, 6], [-26, -38], [32, -28], [38, 12], [-38, -8], [18, 42], [-12, 44], [42, -6]];
  let planted = 0;

  for (const [tx, tz] of spots) {
    if (!onIsland(tx, tz) || onPath(tx, tz)) continue;
    const ty = surfaceY(tx, tz);
    if (ty < 0) continue;

    const tall = 10 + ((rnd() * 7) | 0);
    for (let x = 0; x <= 1; x++)
      for (let z = 0; z <= 1; z++) column(tx + x, tz + z, ty + 1, ty + tall, P.timberDark);
    for (const [dx, dz] of [[2, 0], [-1, 1], [1, 2], [0, -1]]) put(tx + dx, ty + 1, tz + dz, P.timberDark);   // root flare

    if (rnd() < 0.55) conifer(tx, tz, ty + tall - 2);
    else broadleaf(tx, tz, ty + tall - 1);
    planted++;
  }
  logStep('trees planted: %d of %d spots', planted, spots.length);
}

/* ---- boulders, grass and the scaffold ------------------------------------ */
function buildBoulders() {
  for (let i = 0; i < 16; i++) {
    const a = rnd() * Math.PI * 2;
    const r = 28 + rnd() * 24;
    const bx = Math.round(Math.cos(a) * r), bz = Math.round(Math.sin(a) * r);
    if (!onIsland(bx, bz) || onPath(bx, bz)) continue;
    const by = surfaceY(bx, bz);
    if (by < 0) continue;

    const s = 1.6 + rnd() * 1.8;
    const R = Math.ceil(s);
    for (let x = -R; x <= R; x++)
      for (let z = -R; z <= R; z++)
        for (let y = 0; y <= R; y++) {
          if (x * x + z * z + (y * 1.4) ** 2 > s * s) continue;
          const cap = y >= R - 1 && rnd() < 0.5;
          put(bx + x, by + 1 + y, bz + z, cap ? P.snow : P.rock);
        }
  }
}

function buildGrass() {
  for (let i = 0; i < 900; i++) {
    const a = rnd() * Math.PI * 2, r = 25 + rnd() * 24;
    const gx = Math.round(Math.cos(a) * r), gz = Math.round(Math.sin(a) * r);
    if (!onIsland(gx, gz) || onPath(gx, gz)) continue;
    const gy = surfaceY(gx, gz);
    if (gy <= SEA + 1 || Math.hypot(gx - POND.x, gz - POND.z) < POND.r + 2) continue;

    const blade = rnd() < 0.62 ? P.grass : P.grassDry;
    const tall = 1 + ((rnd() * 2.4) | 0);
    for (let h = 1; h <= tall; h++) put(gx, gy + h, gz, blade);
    if (rnd() < 0.18) put(gx, gy + tall + 1, gz, P.hay);
  }
}

function buildScaffold() {
  const sx = -18, sz = -16, top = 30;
  for (const [x, z] of [[sx - 2, sz], [sx + 2, sz], [sx, sz - 2]])
    column(x, z, surfaceY(x, z) + 1, top, P.timberDark);

  for (const py of [18, 26]) fill(sx - 2, sx + 2, py, py, sz - 2, sz, P.plank);

  // diagonal bracing between the two front posts
  for (let i = 0; i <= 8; i++) put(sx - 2 + Math.round(i / 2), 10 + i, sz, P.timber);

  glowBox(sx, sx, top + 1, top + 2, sz, sz, GLOW.lamp);
}

function buildProps() {
  buildCampfire();
  buildWell();
  buildFlammable(buildYard);
  buildFlammable(buildFence);
  buildFlammable(buildTrees);
  buildBoulders();
  buildFlammable(buildGrass);
  buildFlammable(buildScaffold);
  logStep('props placed: %d voxels so far, %d glowing, %d that will burn', voxels.size, glowVoxels.length, flammable.size);
}
