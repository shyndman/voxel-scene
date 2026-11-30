/* ==========================================================================
   Coral.  Colonies in four forms (branching heads, brain domes, sea fans
   and tube clusters), each in one bright colour, some tipped in another.
   Scattered thinly over the sand shelf and thickly across the reef.
   ========================================================================== */

const CORAL = {
  shelfChance: 0.0042,   // per seabed column on the shelf
  reefChance: 0.0155,    // per seabed column on the reef
  fade: 0.25,            // how far each colour is pulled toward `fadeToward`
  fadeToward: 0x8a7f74,  // a muted sandy grey
  palette: [
    0xff5a7a,            // hot pink
    0xff8c42,            // orange
    0xffd23f,            // yellow
    0x9b5de5,            // purple
    0x00bbf9,            // blue
    0x2ec4b6,            // teal
    0xf15bb5,            // magenta
    0xe63946,            // red
  ],
};

const CORAL_COLORS = CORAL.palette.map(hex =>
  new THREE.Color(hex).lerp(new THREE.Color(CORAL.fadeToward), CORAL.fade).getHex());

let coralColonies = 0;

/** Put a coral voxel only where the cell is free and below the sea's surface layer. */
function coralAt(x, y, z, color) {
  if (y < SEA) put(x, y, z, () => color);
}

function branchingCoral(x, y, z, body, tip) {
  const tall = 3 + Math.floor(rnd() * 4);
  for (let h = 1; h <= tall; h++) coralAt(x, y + h, z, h === tall ? tip : body);

  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    if (rnd() < 0.4) continue;
    const fork = 2 + Math.floor(rnd() * (tall - 1));
    const reach = 1 + Math.floor(rnd() * 3);
    for (let r = 1; r <= reach; r++) coralAt(x + dx * r, y + fork + r, z + dz * r, r === reach ? tip : body);
  }
}

function brainCoral(x, y, z, body, ridge) {
  const R = 2 + rnd() * 1.5;
  const span = Math.ceil(R);
  for (let dx = -span; dx <= span; dx++)
    for (let dz = -span; dz <= span; dz++)
      for (let h = 0; h <= span; h++) {
        if (dx * dx + dz * dz + (h * 1.3) ** 2 > R * R) continue;
        coralAt(x + dx, y + 1 + h, z + dz, (dx + dz + h) % 3 === 0 ? ridge : body);   // winding grooves
      }
}

function fanCoral(x, y, z, body, tip) {
  const alongX = rnd() < 0.5;
  const tall = 4 + Math.floor(rnd() * 4);
  for (let h = 1; h <= tall; h++) {
    const half = Math.round(Math.sin((h / tall) * Math.PI * 0.9) * 3);    // narrow foot, broad crown
    for (let w = -half; w <= half; w++) {
      if ((w + h) % 3 === 0 && h > 1 && Math.abs(w) < half) continue;      // the lattice's open cells
      const color = h === tall || Math.abs(w) === half ? tip : body;
      coralAt(x + (alongX ? w : 0), y + h, z + (alongX ? 0 : w), color);
    }
  }
}

function tubeCoral(x, y, z, body, tip) {
  const tubes = 3 + Math.floor(rnd() * 3);
  for (let i = 0; i < tubes; i++) {
    const tx = x + Math.floor(rnd() * 3) - 1, tz = z + Math.floor(rnd() * 3) - 1;
    const tall = 2 + Math.floor(rnd() * 5);
    for (let h = 1; h <= tall; h++) coralAt(tx, groundTop(tx, tz) + h, tz, h === tall ? tip : body);
  }
}

const CORAL_FORMS = [branchingCoral, brainCoral, fanCoral, tubeCoral];

/** A colony on the bottom at (x, z): a random form, a body colour, and often a contrasting tip. */
function growCoral(x, y, z) {
  const body = pick(CORAL_COLORS);
  const tip = rnd() < 0.6 ? pick(CORAL_COLORS) : body;
  pick(CORAL_FORMS)(x, y, z, body, tip);
  coralColonies++;
}
