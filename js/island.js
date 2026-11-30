/* ==========================================================================
   Island, sea floor, the asteroid that cups them, wreck, jetty and the
   sea surface cells.
   ========================================================================== */

const GRID = 60;                         // half-extent of the island grid
const SEA = -2;                          // the voxel layer the sea surface occupies
const SEA_SURFACE = (SEA + 0.5) * VOXEL; // world height of the calm sea's top face
const COURT_Y = 8;                       // top surface of the tower courtyard
const COURT_R = 24;                      // the courtyard is paved out to here

const POND = { x: -30, z: -22, r: 8, bottom: -3 };
const PATH = { halfWidth: 3, from: 16, to: 52 };

function islandRadius(angle) {
  return 44 + 11 * vnoise(Math.cos(angle) * 2.7 + 9.3, Math.sin(angle) * 2.7 + 4.1);
}

function onIsland(x, z) {
  return Math.hypot(x, z) <= islandRadius(Math.atan2(z, x));
}

function onPath(x, z) {
  return z > PATH.from && z < PATH.to && Math.abs(x) <= PATH.halfWidth;
}

function inPond(x, z) {
  return Math.hypot(x - POND.x, z - POND.z) < POND.r;
}

function surfaceY(x, z) {
  const d = Math.hypot(x, z);
  if (d < COURT_R) return COURT_Y;
  if (inPond(x, z)) return POND.bottom;

  const broad = vnoise(x * 0.05 + 31, z * 0.05 + 12);
  const grain = vnoise(x * 0.21 - 5, z * 0.21 + 17);
  return Math.round(4 + 6.8 * broad + 1.1 * grain - Math.max(0, d - 26) * 0.34);
}

/* ---- the sea floor: a sand shelf round the palace, a drop-off, a reef,
        and a deep channel beyond.  Each zone carries its own growth.     ---- */
const SHELF_R  = 68;     // pale sand shelf
const DROP_R   = 88;     // the bottom falls away between SHELF_R and DROP_R
const REEF_R   = 120;    // coral heads and sponges on the rock plain
const BOTTOM   = -60;    // the deepest the floor is cut
const SHELF_Y  = -16;    // depth of the sand shelf
const DROP_DEPTH = 20;   // how far the drop-off falls below the shelf
const SHORE_RAMP = 16;   // the bottom falls from the shoreline to the shelf over this many voxels
const CHANNEL_SLOPE = 0.5;

/* ---- the asteroid: past the kelp channel a wall of red rock rises into a
        crater rim that holds the sea; outside the rim the rock rounds over
        and down into a lumpy belly hanging beneath everything.            ---- */
const RIM = {
  foot: 140,             // the channel floor meets the crater wall here
  crest: 150,            // the rim's high line, give or take `wobble`
  wobble: 4,
  low: SEA + 2,          // the lowest the crest stands, so the sea never spills
  jag: 7,                // how much higher the crest climbs in places
};
const BODY = {
  radius: 176,           // the asteroid's outline, give or take `wobble`
  wobble: 10,
  flank: 142,            // how far the outer flank falls from the crest to the outline
  belly: 150,            // how far the underside hangs below the outline
  lumps: 18,             // broad bulges in the underside
  grain: 4,              // fine roughness on the underside
};

function rimCrest(angle) {
  return RIM.crest + RIM.wobble * (2 * vnoise(Math.cos(angle) * 3.1 - 2.4, Math.sin(angle) * 3.1 + 6.6) - 1);
}

function bodyRadius(angle) {
  return BODY.radius + BODY.wobble * (2 * vnoise(Math.cos(angle) * 2.2 + 14.1, Math.sin(angle) * 2.2 - 3.3) - 1);
}

function rimTop(x, z) {
  return RIM.low + RIM.jag * vnoise(x * 0.08 + 21.7, z * 0.08 - 4.2);
}

/** How far up the asteroid's ellipsoid a column at distance d stands, 0 at the outline, 1 at the centre. */
function bulge(d, radius) {
  return Math.sqrt(Math.max(0, 1 - (d / radius) ** 2));
}

/** Height of the asteroid's outline below a column: the flank falls to it, the belly hangs from it. */
function outlineY(x, z) {
  const angle = Math.atan2(z, x);
  return rimTop(x, z) - BODY.flank * bulge(rimCrest(angle), bodyRadius(angle));
}

function seabedTop(x, z) {
  const d = Math.hypot(x, z);
  const angle = Math.atan2(z, x);
  const crest = rimCrest(angle);
  const grain = vnoise(x * 0.3 + 2.1, z * 0.3 - 8.4);

  if (d > crest) return Math.round(outlineY(x, z) + BODY.flank * bulge(d, bodyRadius(angle)) + grain);

  const n = vnoise(x * 0.075 - 7.2, z * 0.075 + 3.9);
  const offshore = d - islandRadius(angle);

  let y = SEA - 1 + (SHELF_Y + n * 2.8 - SEA + 1) * smoothstep01(offshore / SHORE_RAMP);
  if (d > SHELF_R) y -= DROP_DEPTH * smoothstep01((d - SHELF_R) / (DROP_R - SHELF_R));
  if (d > REEF_R) y -= (d - REEF_R) * CHANNEL_SLOPE;
  if (d > RIM.foot) y += (rimTop(x, z) - y) * smoothstep01((d - RIM.foot) / (crest - RIM.foot));

  return Math.max(BOTTOM, Math.round(y + grain));
}

function bodyBottom(x, z) {
  const d = Math.hypot(x, z);
  const lumps = BODY.lumps * vnoise(x * 0.04 + 5.5, z * 0.04 - 12.8) + BODY.grain * vnoise(x * 0.25 - 3.1, z * 0.25 + 9.9);
  return Math.round(outlineY(x, z) - BODY.belly * bulge(d, bodyRadius(Math.atan2(z, x))) - lumps);
}

function insideCrater(x, z) {
  return Math.hypot(x, z) <= rimCrest(Math.atan2(z, x));
}

/* ---- ground heights, cached once for every column the terrain covers -- */
const TERRAIN_SPAN = BODY.radius + BODY.wobble + 1;
const TERRAIN_SIDE = TERRAIN_SPAN * 2 + 1;
const NO_GROUND = -32768;
const groundTops = new Int16Array(TERRAIN_SIDE * TERRAIN_SIDE).fill(NO_GROUND);
const groundBottoms = new Int16Array(TERRAIN_SIDE * TERRAIN_SIDE).fill(NO_GROUND);

const terrainIndex = (x, z) => (x + TERRAIN_SPAN) * TERRAIN_SIDE + (z + TERRAIN_SPAN);

function groundTop(x, z) {
  if (Math.abs(x) > TERRAIN_SPAN || Math.abs(z) > TERRAIN_SPAN) return NO_GROUND;
  return groundTops[terrainIndex(x, z)];
}

function groundBottom(x, z) {
  if (Math.abs(x) > TERRAIN_SPAN || Math.abs(z) > TERRAIN_SPAN) return NO_GROUND;
  return groundBottoms[terrainIndex(x, z)];
}

/** World height of the top face of the ground under a world-space point. */
function groundTopWorld(wx, wz) {
  return (groundTop(Math.round(wx / VOXEL), Math.round(wz / VOXEL)) + 0.5) * VOXEL;
}

function measureGround() {
  let columns = 0;
  let deepest = 0;

  for (let x = -TERRAIN_SPAN; x <= TERRAIN_SPAN; x++) {
    for (let z = -TERRAIN_SPAN; z <= TERRAIN_SPAN; z++) {
      if (Math.hypot(x, z) > bodyRadius(Math.atan2(z, x))) continue;

      const i = terrainIndex(x, z);
      groundTops[i] = onIsland(x, z) ? surfaceY(x, z) : seabedTop(x, z);
      groundBottoms[i] = bodyBottom(x, z);
      deepest = Math.min(deepest, groundBottoms[i]);
      columns++;
    }
  }

  logStep('asteroid measured: %d columns, rim crest near %d, outline near %d, belly down to y=%d',
    columns, RIM.crest, BODY.radius, deepest);
}

/* ---- paints for the island surface ------------------------------------- */
const FLAG = { size: 4, mortar: P.stone[3] };

function flagstone(x, y, z) {
  const row = Math.floor(z / FLAG.size);
  const shifted = x + (row & 1) * (FLAG.size / 2);
  if (z % FLAG.size === 0 || shifted % FLAG.size === 0) return FLAG.mortar;
  const tile = Math.floor(shifted / FLAG.size);
  return P.stoneWarm[Math.floor(hash2(tile, row) * P.stoneWarm.length)];
}

function islandColor(x, z, top, depth) {
  const d = Math.hypot(x, z);

  if (inPond(x, z)) return depth === 0 ? pick(P.stoneDeep) : pick(P.dirt);
  if (onPath(x, z)) return depth === 0 ? pick(P.cobble) : pick(P.dirt);
  if (d < COURT_R) return depth === 0 ? flagstone(x, top, z) : pick(P.stone);
  if (depth === 0) {
    if (top <= SEA + 1) return pick(P.sand);           // the waterline
    return top >= 8 ? pick(P.grassDry) : pick(P.grass);
  }
  if (depth <= 4) return pick(P.dirt);
  if (depth <= 10) return pick(P.rock);
  return pick(P.stoneDeep);
}

/** Past the reef the floor turns to red rock, patchily at first, wholly by the crater wall's foot. */
function seabedColor(x, z, d, top, depth) {
  const reddening = smoothstep01((d - REEF_R) / (RIM.foot - REEF_R));
  if (hash2(x, z) < reddening) return depth === 0 ? pick(P.redRock) : pick(P.redRockDeep);

  const deepFloor = d > DROP_R;
  if (depth > 0) return deepFloor ? pick(P.stoneDeep) : pick(depth <= 3 ? P.sandDeep : P.dirt);
  if (d > SHELF_R && d <= DROP_R) return top >= -24 ? pick(P.sandDeep) : pick(P.stoneWarm);   // the cliff itself
  if (deepFloor) return pick(top < -40 ? P.stoneDeep : P.stoneWarm);
  return pick(P.sand);
}

/**
 * Lay every ground column, island and sea floor alike, from its top down to
 * the lowest neighbouring top so no gaps open between columns.
 */
const GROUND_SKIN = 2;   // every column is at least this thick

function buildGround() {
  let columns = 0;

  for (let x = -TERRAIN_SPAN; x <= TERRAIN_SPAN; x++) {
    for (let z = -TERRAIN_SPAN; z <= TERRAIN_SPAN; z++) {
      const top = groundTop(x, z);
      if (top === NO_GROUND) continue;

      let low = top - GROUND_SKIN;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const n = groundTop(x + dx, z + dz);
        if (n !== NO_GROUND) low = Math.min(low, n);
      }

      const island = onIsland(x, z);
      const d = Math.hypot(x, z);
      for (let y = top; y >= low; y--) {
        const depth = top - y;
        const color = island ? islandColor(x, z, top, depth) : seabedColor(x, z, d, top, depth);
        put(x, y, z, () => color);
      }
      columns++;
    }
  }

  // snow lies in drifts on the high ground, never on the paving
  for (let x = -GRID; x <= GRID; x++) {
    for (let z = -GRID; z <= GRID; z++) {
      if (!onIsland(x, z) || Math.hypot(x, z) < COURT_R) continue;
      const top = groundTop(x, z);
      if (top >= 10 && vnoise(x * 0.12 + 3.3, z * 0.12 - 1.7) > 0.42) put(x, top + 1, z, P.snow);
    }
  }

  logStep('ground laid: %d columns, %d voxels so far', columns, voxels.size);
}

/**
 * The asteroid's underside: each column's bottom laid up to the highest
 * neighbouring bottom so the belly stays closed.  Columns on the outline
 * are filled solid to their tops, walling in the hollow between the ground
 * above and the belly below, which nothing ever sees.
 */
function buildUnderside() {
  const before = voxels.size;

  for (let x = -TERRAIN_SPAN; x <= TERRAIN_SPAN; x++) {
    for (let z = -TERRAIN_SPAN; z <= TERRAIN_SPAN; z++) {
      const bottom = groundBottom(x, z);
      if (bottom === NO_GROUND) continue;

      const top = groundTop(x, z);
      let high = bottom + GROUND_SKIN;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const n = groundBottom(x + dx, z + dz);
        high = n === NO_GROUND ? top : Math.max(high, n);
      }

      for (let y = bottom; y <= Math.min(high, top); y++) {
        const banded = vnoise(x * 0.06 + y * 0.11, z * 0.06 - y * 0.07) > 0.62;   // paler seams through the dark rock
        put(x, y, z, banded ? P.redRock : P.redRockDeep);
      }
    }
  }

  logStep('underside laid: %d voxels of red rock', voxels.size - before);
}

/* ---- the pond: still water filling the basin to one voxel under its rim */
const stillWater = [];

function fillPond() {
  let rim = Infinity;
  for (let i = 0; i < 48; i++) {
    const a = i * Math.PI * 2 / 48;
    rim = Math.min(rim, surfaceY(Math.round(POND.x + Math.cos(a) * (POND.r + 1)),
                                 Math.round(POND.z + Math.sin(a) * (POND.r + 1))));
  }

  const level = rim - 1;
  for (let x = POND.x - POND.r; x <= POND.x + POND.r; x++)
    for (let z = POND.z - POND.r; z <= POND.z + POND.r; z++)
      if (inPond(x, z))
        for (let y = POND.bottom + 1; y <= level; y++) stillWater.push({ x, y, z });

  logStep('pond filled to y=%d over a bottom at y=%d', level, POND.bottom);
}

/* ---- what grows on the bottom, zone by zone ----------------------------- */
function buildSeabedLife() {
  const grow = (x, y, z, paint) => { if (y < SEA) put(x, y, z, paint); };

  for (let x = -TERRAIN_SPAN; x <= TERRAIN_SPAN; x++) {
    for (let z = -TERRAIN_SPAN; z <= TERRAIN_SPAN; z++) {
      if (onIsland(x, z) || !insideCrater(x, z)) continue;
      const y = groundTop(x, z);
      if (y === NO_GROUND || y >= SEA - 1) continue;
      const d = Math.hypot(x, z);

      if (d <= SHELF_R) {
        if (rnd() < 0.02) {                                                         // weed in the sand
          const tall = 1 + Math.floor(rnd() * 4);
          for (let h = 1; h <= tall; h++) grow(x, y + h, z, P.seaweed);
        }
        if (rnd() < 0.006) grow(x, y + 1, z, P.shell);                              // shells on the bar
        if (rnd() < 0.005) grow(x, y + 1, z, P.rock);                               // a stray stone
        if (rnd() < CORAL.shelfChance) growCoral(x, y, z);
      } else if (d <= DROP_R) {
        if (rnd() < 0.0015) {                                                       // a sea stack
          const tall = 6 + Math.floor(rnd() * 9);
          for (let h = 1; h <= tall; h++)
            for (const [dx, dz] of [[0, 0], [1, 0], [0, 1], [1, 1]]) grow(x + dx, y + h, z + dz, P.rock);
        }
      } else if (d <= REEF_R) {
        if (rnd() < CORAL.reefChance) growCoral(x, y, z);
        if (rnd() < 0.0035) {                                                       // a sponge tube, open at the top
          const s = pick(P.sponge);
          const tall = 5 + Math.floor(rnd() * 5);
          for (let h = 1; h <= tall; h++)
            for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) grow(x + dx, y + h, z + dz, () => s);
        }
        if (rnd() < 0.005) grow(x, y + 1, z, P.rock);
      } else {
        if (rnd() < 0.006) {                                                        // kelp reaching for the light
          const tall = 12 + Math.floor(rnd() * 28);
          for (let h = 1; h <= tall && y + h < SEA - 1; h++) {
            grow(x, y + h, z, P.seaweed);
            if (h % 3 === 0) grow(x + (h % 6 === 0 ? 1 : -1), y + h, z, P.seaweed);   // a frond
          }
        }
        if (rnd() < 0.004) grow(x, y + 1, z, P.rock);
        if (rnd() < 0.004) grow(x + 1, y + 1, z, P.rock);
      }
    }
  }

  logStep('seabed life grown: %d coral colonies, %d voxels so far', coralColonies, voxels.size);
}

/* ---- a wreck on the sand shelf, listing, her side stove in ------------- */
const WRECK = { angle: 2.35, r: 60, halfLength: 9, beam: 3.5 };

function buildWreck() {
  const bx = Math.round(Math.cos(WRECK.angle) * WRECK.r);
  const bz = Math.round(Math.sin(WRECK.angle) * WRECK.r);
  const y0 = groundTop(bx, bz);

  for (let u = -WRECK.halfLength; u <= WRECK.halfLength; u++) {
    const half = Math.round(WRECK.beam * Math.sqrt(1 - (u / (WRECK.halfLength + 0.5)) ** 2));
    const breach = u >= 1 && u <= 5;                                  // starboard side stove in

    for (let w = -half; w <= half; w++) put(bx + u, y0 + 1, bz + w, P.timberDark);   // the bottom
    for (let h = 2; h <= 4; h++) {
      put(bx + u, y0 + h, bz - half, P.timberDark);                   // port side, whole
      if (!breach || h === 2) put(bx + u, y0 + h, bz + half, P.timberDark);
    }
    if (breach && u % 2 === 1) column(bx + u, bz + half, y0 + 3, y0 + 5, P.timber);   // bare ribs
  }

  // a scrap of deck aft, the stump of the mast, and the rest of it lying alongside
  for (let u = -8; u <= -4; u++)
    for (let w = -2; w <= 2; w++) put(bx + u, y0 + 4, bz + w, (u + w) & 1 ? P.plank : P.timber);
  column(bx - 1, bz, y0 + 2, y0 + 8, P.timberDark);
  for (let u = -2; u <= 10; u++) put(bx + u, groundTop(bx + u, bz + 7) + 1, bz + 7, P.timberDark);
  for (let u = 3; u <= 8; u++)
    for (let w = 8; w <= 10; w++) put(bx + u, groundTop(bx + u, bz + w) + 1, bz + w, P.cloth);

  // drifted cargo and planks
  fill(bx + 6, bx + 7, y0 + 1, y0 + 2, bz + 5, bz + 6, P.timber);
  fill(bx - 7, bx - 6, y0 + 1, y0 + 1, bz - 7, bz - 6, P.plank);
  for (let i = 0; i < 8; i++) {
    const px = bx + Math.round(rnd() * 20 - 10), pz = bz + Math.round(rnd() * 20 - 10);
    put(px, groundTop(px, pz) + 1, pz, P.plank);
    put(px + 1, groundTop(px + 1, pz) + 1, pz, P.plank);
  }

  logStep('wreck settled on the shelf at (%d, %d), keel at y=%d', bx, bz, y0);
}

/* ---- a timber jetty reaching out where the rowboat passes ------------- */
const JETTY = { angle: 0.32, from: 48, to: 74, y: SEA + 4, piling: 8 };

function buildJetty() {
  const ca = Math.cos(JETTY.angle), sa = Math.sin(JETTY.angle);
  const across = [-2, -1, 0, 1];
  const at = (r, w) => [Math.round(ca * r - sa * w), Math.round(sa * r + ca * w)];

  for (let r = JETTY.from; r <= JETTY.to; r += 0.5) {
    const board = Math.floor(r) & 1 ? P.plank : P.timber;
    for (const w of across) {
      const [x, z] = at(r, w);
      put(x, JETTY.y, z, board);
    }

    // stringers under the deck edges, pilings down to the bottom
    for (const w of [-2, 1]) {
      const [x, z] = at(r, w);
      put(x, JETTY.y - 1, z, P.timberDark);
      if (r % JETTY.piling === 0) for (let y = JETTY.y - 2; y > groundTop(x, z); y--) put(x, y, z, P.timberDark);
    }
  }

  // the lamp post at the far end
  const [ex, ez] = at(JETTY.to, -2);
  column(ex, ez, JETTY.y + 1, JETTY.y + 6, P.timberDark);
  put(ex, JETTY.y + 7, ez, P.iron);
  const [lx, lz] = at(JETTY.to, -1);
  put(lx, JETTY.y + 7, lz, P.iron);
  glowBox(lx, lx, JETTY.y + 5, JETTY.y + 6, lz, lz, GLOW.lamp);

  const lampLight = new THREE.PointLight(0xffb968, 15, 26, 2);
  lampLight.position.set(lx * VOXEL, (JETTY.y + 5.5) * VOXEL, lz * VOXEL);
  flickers.push({ light: lampLight, phase: rnd() * 6.3 });

  logStep('jetty runs %d voxels out at %.2f rad, lamp at (%d, %d)', JETTY.to - JETTY.from, JETTY.angle, lx, lz);
}

/* ---- the sea: one cell per voxel over everything the land does not fill,
        out to the crater rim that holds it ------------------------------- */
const seaCells = [];
const seaColumns = new Set();

function laySea() {
  for (let x = -TERRAIN_SPAN; x <= TERRAIN_SPAN; x++) {
    for (let z = -TERRAIN_SPAN; z <= TERRAIN_SPAN; z++) {
      if (!insideCrater(x, z)) continue;
      if (groundTop(x, z) >= SEA || has(x, SEA, z)) continue;   // land, or something standing through the sea
      seaCells.push({ x, z });
      seaColumns.add(columnKey(x, z));
    }
  }

  logStep('sea laid: %d cells inside the crater rim', seaCells.length);
}
