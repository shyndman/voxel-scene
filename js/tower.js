/* ==========================================================================
   The tower. A coursed-stone drum with an arched gate, a corbelled balcony,
   a spiral stair, a half-timbered upper shaft with a hanging gallery, a
   machicolated battlement, a bannered keep and a shingled spire.
   ========================================================================== */

const BASE = COURT_Y + 1;                // first voxel above the courtyard
const SPIRE_TOP = 94;

const DRUM = { top: BASE + 13, rIn: 11, rOut: 14.8 };
const GATE = { halfWidth: 3, spring: BASE + 4, rise: 3.5 };
const DECK_Y = BASE + 14;

const STONE_WALL = ashlar(P.stone);
const WARM_WALL = ashlar(P.stoneWarm);

/** True when (x, y) lies inside the round-headed gate opening. */
function inGateArch(x, y) {
  if (Math.abs(x) > GATE.halfWidth) return false;
  if (y < GATE.spring) return y >= BASE;
  return (x / (GATE.halfWidth + 0.5)) ** 2 + ((y - GATE.spring) / GATE.rise) ** 2 <= 1;
}

function buildBaseDrum() {
  shell(BASE, DRUM.top, DRUM.rIn, DRUM.rOut, STONE_WALL);

  // stepped plinth, chamfered back to the wall
  ring(BASE - 2, 0, 16.6, WARM_WALL);
  ring(BASE - 1, 0, 15.8, WARM_WALL);

  // a string course between the ground storey and the window band
  ring(BASE + 10, DRUM.rOut - 1, DRUM.rOut + 0.8, P.stoneWarm);

  // gate: carve a round-headed opening through the wall and out past the plinth
  for (let x = -GATE.halfWidth; x <= GATE.halfWidth; x++)
    for (let y = BASE; y <= GATE.spring + GATE.rise; y++)
      if (inGateArch(x, y))
        for (let z = DRUM.rIn - 1; z <= DRUM.rOut + 2; z++) erase(x, y, z);

  // voussoirs: a band of warm stone tracing the arch on the wall face
  for (let x = -GATE.halfWidth - 1; x <= GATE.halfWidth + 1; x++)
    for (let y = BASE; y <= GATE.spring + GATE.rise + 1; y++)
      if (!inGateArch(x, y) && (inGateArch(x - 1, y) || inGateArch(x + 1, y) || inGateArch(x, y - 1)))
        for (let z = 14; z <= 15; z++) if (has(x, y, z)) paintOver(x, y, z, P.stoneWarm);
  put(0, GATE.spring + GATE.rise + 1, 16, P.gold);                 // keystone boss

  // a studded plank door set back in the opening, banded with iron
  for (let x = -GATE.halfWidth; x <= GATE.halfWidth; x++)
    for (let y = BASE; y <= GATE.spring + GATE.rise; y++)
      if (inGateArch(x, y)) {
        const band = y === BASE + 1 || y === GATE.spring + 1;
        put(x, y, 12, band ? P.iron : (x & 1 ? P.timberDark : P.timber));
      }
  put(1, BASE + 3, 13, P.gold);                                     // lock plate
  put(-1, BASE + 3, 13, P.iron);                                    // ring pull

  // lamps on iron brackets either side of the gate
  for (const side of [-1, 1]) {
    const x = side * (GATE.halfWidth + 2);
    put(x, BASE + 6, 16, P.iron);
    put(x, BASE + 6, 17, P.iron);
    glowBox(x, x, BASE + 4, BASE + 5, 17, 17, GLOW.lamp);
  }

  for (const deg of [30, 150, 210, 330]) wallWindow(deg, DRUM.rIn, DRUM.rOut, BASE + 3, 5, 2, GLOW.window);

  logStep('base drum raised: walls %d..%d, gate arch springs at y=%d', BASE, DRUM.top, GATE.spring);
}

/* ---- a spiral stair climbing clockwise from the gate to the balcony ----- */
const STAIR = { start: Math.PI / 2, sweep: 2.25, radius: 19.2, width: 1.5, rise: DECK_Y - BASE };

function buildSpiralStair() {
  const samples = 220;
  const posts = new Set();

  for (let i = 0; i <= samples; i++) {
    const f = i / samples;
    const a = STAIR.start + f * STAIR.sweep;
    const ca = Math.cos(a), sa = Math.sin(a);
    const y = BASE + Math.min(STAIR.rise - 1, Math.floor(f * STAIR.rise));
    const tread = Math.floor(f * STAIR.rise);

    // treads, with a darker nosing on every step's leading edge
    for (let r = STAIR.radius - STAIR.width; r <= STAIR.radius + STAIR.width; r += 0.5) {
      const x = Math.round(r * ca), z = Math.round(r * sa);
      const nosing = Math.floor((f + 0.6 / samples * 4) * STAIR.rise) !== tread;
      put(x, y, z, nosing ? P.timber : P.plank);
    }

    // balusters on the outer edge and a continuous hand rail above them
    const ox = Math.round((STAIR.radius + 2) * ca), oz = Math.round((STAIR.radius + 2) * sa);
    put(ox, y + 4, oz, P.timberDark);
    if (i % 6 === 0) column(ox, oz, y + 1, y + 3, P.timber);

    // support posts from every other tread down to the courtyard
    if (tread % 2 === 0 && !posts.has(tread)) {
      posts.add(tread);
      const px = Math.round(STAIR.radius * ca), pz = Math.round(STAIR.radius * sa);
      for (let yy = y - 1; yy >= BASE - 2; yy--) put(px, yy, pz, P.timberDark);
    }
  }

  // gatehouse where the stair meets the ground: two piers, a lintel, a little roof
  fill(2, 6, BASE, BASE + 7, 22, 23, STONE_WALL);
  fill(-6, -2, BASE, BASE + 7, 22, 23, STONE_WALL);
  fill(-7, 7, BASE + 8, BASE + 9, 21, 24, P.timber);
  for (let s = 0; s < 3; s++) fill(-7 + s * 2, 7 - s * 2, BASE + 10 + s, BASE + 10 + s, 20, 25, P.shingle);
  fill(-7, 7, BASE + 10, BASE + 10, 20, 20, P.shingleRim);
  fill(-7, 7, BASE + 10, BASE + 10, 25, 25, P.shingleRim);
  glowBox(0, 0, BASE + 6, BASE + 7, 24, 24, GLOW.lamp);

  logStep('spiral stair climbs %d voxels over %.2f rad', STAIR.rise, STAIR.sweep);
}

/* ---- the corbelled balcony on top of the drum -------------------------- */
const BALCONY = { rIn: 10.8, rOut: 18.6, rail: 18 };

function buildBalcony() {
  // stepped timber corbels every 45 degrees
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4;
    const ca = Math.cos(a), sa = Math.sin(a);
    for (const [r, drop] of [[15, 3], [16, 2], [17, 1]])
      for (let w = -0.5; w <= 0.5; w += 0.5)
        for (let y = DECK_Y - drop; y < DECK_Y; y++)
          put(Math.round(r * ca - w * sa), y, Math.round(r * sa + w * ca), P.timberDark);
  }

  // deck boards run radially; alternate boards in alternate timber
  ring(DECK_Y, BALCONY.rIn, BALCONY.rOut, (x, y, z) =>
    Math.floor((Math.atan2(z, x) + Math.PI) * 9) & 1 ? P.plank[0] : P.plank[1]);
  ring(DECK_Y - 1, BALCONY.rIn, DRUM.rOut, P.stoneWarm);                // corbel course

  // balustrade with a gap where the stair lands
  const stairTop = STAIR.start + STAIR.sweep;
  for (let i = 0; i < 160; i++) {
    const a = i * Math.PI * 2 / 160;
    const gap = Math.abs(Math.atan2(Math.sin(a - stairTop), Math.cos(a - stairTop))) < 0.16;
    if (gap) continue;
    const x = Math.round(BALCONY.rail * Math.cos(a)), z = Math.round(BALCONY.rail * Math.sin(a));
    if (i % 4 === 0) column(x, z, DECK_Y + 1, DECK_Y + 2, P.timber);
    put(x, DECK_Y + 3, z, P.timberDark);
  }

  // lamp posts at the four diagonals
  for (const [x, z] of [[12, 12], [12, -12], [-12, 12], [-12, -12]]) {
    column(x, z, DECK_Y + 1, DECK_Y + 4, P.iron);
    put(x, DECK_Y + 7, z, P.iron);
    glowBox(x, x, DECK_Y + 5, DECK_Y + 6, z, z, GLOW.lamp);
  }

  logStep('balcony decked at y=%d out to radius %.1f', DECK_Y, BALCONY.rOut);
}

/* ---- the half-timbered upper shaft and its seaward gallery ------------- */
const WALK_Y = BASE + 34;                // the battlement walkway
const SHAFT = { y0: DECK_Y + 1, y1: WALK_Y - 2, rIn: 7.8, rOut: 12 };
const GALLERY_Y = SHAFT.y0 + 10;

/** Stone infill with timber studs and diagonal braces on the outer face. */
function halfTimber(x, y, z) {
  if (Math.hypot(x, z) < SHAFT.rOut - 1) return pick(P.stone);
  const around = Math.round((Math.atan2(z, x) + Math.PI) * SHAFT.rOut);
  const storey = (y - SHAFT.y0) % 8;
  if (around % 6 === 0) return pick(P.timber);                           // studs
  if ((around + storey) % 6 === 0 && Math.floor(around / 6) & 1) return pick(P.timberDark);   // braces
  return pick(P.stoneWarm);
}

function buildUpperShaft() {
  shell(SHAFT.y0, SHAFT.y1, SHAFT.rIn, SHAFT.rOut, halfTimber);

  // timber bands at each floor, standing proud of the wall
  for (const y of [SHAFT.y0, SHAFT.y0 + 8, SHAFT.y1])
    ring(y, SHAFT.rOut - 1, SHAFT.rOut + 0.6, P.timber);

  for (const deg of [0, 90, 180, 270]) wallWindow(deg, SHAFT.rIn, SHAFT.rOut, SHAFT.y0 + 2, 4, 2, GLOW.window);
  for (const deg of [45, 135, 225, 315]) wallWindow(deg, SHAFT.rIn, SHAFT.rOut, GALLERY_Y + 1, 4, 2, GLOW.window);

  // the gallery, bracketed off the seaward face
  const front = (x, z) => z > 3;
  ring(GALLERY_Y - 2, 12.6, 14.5, P.timberDark, 0, 0, front);
  ring(GALLERY_Y - 1, 12.6, 16, P.timberDark, 0, 0, front);
  ring(GALLERY_Y, 11.2, 17.2, P.plank, 0, 0, front);

  for (let i = 0; i <= 96; i++) {
    const a = (15 + i * 1.875) * Math.PI / 180;            // 15deg..195deg arc
    const x = Math.round(16.8 * Math.cos(a)), z = Math.round(16.8 * Math.sin(a));
    if (z <= 3) continue;
    if (i % 4 === 0) column(x, z, GALLERY_Y + 1, GALLERY_Y + 2, P.timber);
    put(x, GALLERY_Y + 3, z, P.timberDark);
    if (i % 32 === 16) glowBox(x, x, GALLERY_Y + 4, GALLERY_Y + 5, z, z, GLOW.lamp);
  }

  // a ladder from the balcony deck up to the gallery
  const la = 0.8;
  const lr = SHAFT.rOut + 1;
  for (let y = DECK_Y + 1; y <= GALLERY_Y; y++) {
    for (const w of [-1.5, 1.5]) {
      put(Math.round(lr * Math.cos(la) - w * Math.sin(la)), y, Math.round(lr * Math.sin(la) + w * Math.cos(la)), P.timberDark);
    }
    if (y % 2 === 0)
      for (const w of [-0.5, 0.5])
        put(Math.round(lr * Math.cos(la) - w * Math.sin(la)), y, Math.round(lr * Math.sin(la) + w * Math.cos(la)), P.timber);
  }

  logStep('upper shaft framed %d..%d, gallery at y=%d', SHAFT.y0, SHAFT.y1, GALLERY_Y);
}

/* ---- the battlement: machicolations, merlons and four braziers --------- */
function buildBattlement() {
  ring(WALK_Y, 0, 14.4, WARM_WALL);                       // walkway floor, roofing the shaft
  ring(WALK_Y - 1, 9.2, 13.2, STONE_WALL);                // support course

  // machicolations: corbels with murder holes between them
  for (let i = 0; i < 48; i++) {
    if (i % 3 === 2) continue;
    const a = i * Math.PI * 2 / 48;
    const x = Math.round(13.8 * Math.cos(a)), z = Math.round(13.8 * Math.sin(a));
    put(x, WALK_Y - 1, z, P.stoneWarm);
    if (i % 3 === 0) put(Math.round(13 * Math.cos(a)), WALK_Y - 2, Math.round(13 * Math.sin(a)), P.stoneWarm);
  }

  // a low parapet all round, merlons rising out of it
  ring(WALK_Y + 1, 12.8, 14.4, STONE_WALL);
  const merlons = 20;
  for (let x = -15; x <= 15; x++) {
    for (let z = -15; z <= 15; z++) {
      const d = Math.hypot(x, z);
      if (d < 12.8 || d > 14.4) continue;
      const slot = ((Math.atan2(z, x) + Math.PI) / (Math.PI * 2)) * merlons * 2;
      if (Math.floor(slot) & 1) continue;                 // crenel
      for (let y = WALK_Y + 2; y <= WALK_Y + 5; y++) put(x, y, z, STONE_WALL);
      put(x, WALK_Y + 6, z, P.stoneWarm);
    }
  }

  // braziers set into the parapet at the four compass points
  for (const [cx, cz] of [[14, 0], [-14, 0], [0, 14], [0, -14]]) {
    for (let x = cx - 1; x <= cx + 1; x++)
      for (let z = cz - 1; z <= cz + 1; z++)
        for (let y = WALK_Y + 1; y <= WALK_Y + 6; y++) erase(x, y, z);
    fill(cx - 1, cx + 1, WALK_Y + 1, WALK_Y + 1, cz - 1, cz + 1, P.iron);
    for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) put(cx + dx, WALK_Y + 2, cz + dz, P.iron);
    glowBox(cx, cx, WALK_Y + 2, WALK_Y + 3, cz, cz, GLOW.ember);
  }

  logStep('battlement walk at y=%d with %d merlons', WALK_Y, merlons);
}

/* ---- the keep, its banners, and the spire ----------------------------- */
const EAVE_Y = BASE + 54;
const KEEP = { y0: WALK_Y + 1, y1: EAVE_Y - 2, rIn: 4, rOut: 8.4 };

function buildKeep() {
  shell(KEEP.y0, KEEP.y1, KEEP.rIn, KEEP.rOut, STONE_WALL);
  for (const deg of [45, 135, 225, 315]) wallWindow(deg, KEEP.rIn, KEEP.rOut, KEEP.y0 + 4, 4, 2, GLOW.window);
  ring(KEEP.y1, 7.6, 9.2, P.stoneWarm);

  // swallow-tailed banners on the four faces, gold-trimmed, a diamond device on each
  for (const [dx, dz] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
    const out = 9;
    const top = KEEP.y1 - 2;
    const bottom = KEEP.y0 + 2;
    for (let w = -2; w <= 2; w++) {
      const x = dx * out + dz * w, z = dz * out + dx * w;
      put(x, top + 1, z, P.timberDark);                                          // hanging rod
      for (let y = top; y >= bottom; y--) {
        if (y <= bottom + 1 && Math.abs(w) <= 1 - (y - bottom)) continue;        // the swallow tail
        const fromTop = top - y;
        const device = Math.abs(w) + Math.abs(y - (top - 6)) <= 1;
        put(x, y, z, fromTop === 0 || Math.abs(w) === 2 ? P.bannerTrim : device ? P.gold : P.banner);
      }
    }
    put(dx * out + dz * 3, top + 1, dz * out + dx * 3, P.gold);
    put(dx * out - dz * 3, top + 1, dz * out - dx * 3, P.gold);
  }

  logStep('keep raised %d..%d with four banners', KEEP.y0, KEEP.y1);
}

function buildSpire() {
  ring(EAVE_Y, 6, 11.2, P.shingleRim);                    // deep overhang
  ring(EAVE_Y - 1, 6, 9.6, P.timberDark);                 // eave supports
  for (let i = 0; i < 16; i++) {                          // rafter ends under the overhang
    const a = i * Math.PI / 8;
    put(Math.round(10.4 * Math.cos(a)), EAVE_Y - 1, Math.round(10.4 * Math.sin(a)), P.timber);
  }

  // stepped cone, shingle courses in alternating tones, gold bands every six rows
  const rows = 22;
  for (let i = 0; i < rows; i++) {
    const y = EAVE_Y + 1 + i;
    const r = 10 - i * 0.42;
    ring(y, Math.max(0, r - 2.2), r, i % 4 === 3 ? P.shingleRim : P.shingle);
    if (i % 6 === 0) ring(y, r - 0.4, r + 0.2, P.gold);
  }

  // finial: a gilded knop, then the flagstaff
  const crown = EAVE_Y + rows + 1;
  column(0, 0, crown, crown + 3, P.gold);
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) put(dx, crown + 1, dz, P.gold);
  column(0, 0, crown + 4, SPIRE_TOP, P.timberDark);
  put(0, SPIRE_TOP + 1, 0, P.gold);

  logStep('spire capped: eave y=%d, cone %d rows, staff to y=%d', EAVE_Y, rows, SPIRE_TOP);
}
