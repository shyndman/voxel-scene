/* ==========================================================================
   A rowboat on a slow circuit of the island, riding the same swell the
   sea surface shows: its height, pitch and roll all come from waveHeight.
   ========================================================================== */

const BOAT = {
  pathRadius: 40,        // world units from the tower
  speed: 0.052,          // radians of the circuit per second
  scale: 0.85,
  float: 0.1,            // how far the keel's centre rides above the calm surface
  probe: 0.8,            // world distance fore/aft and abeam to sample the slope
  halfLength: 7,
  beam: 2.6,
};

function boatHalfWidth(z) {
  return Math.round(BOAT.beam * Math.sqrt(Math.max(0, 1 - (z / (BOAT.halfLength + 0.6)) ** 2)));
}

function buildBoatHull() {
  const list = [];
  const b = (x, y, z, palette) => list.push({ x, y, z, color: pick(palette) });

  for (let z = -BOAT.halfLength; z <= BOAT.halfLength; z++) {
    const w = boatHalfWidth(z);
    for (let x = -Math.max(0, w - 1); x <= Math.max(0, w - 1); x++) b(x, 0, z, P.timber);   // the bottom
    for (let x = -w; x <= w; x++) {
      const side = Math.abs(x) === w;
      if (side) {
        b(x, 1, z, P.timber);
        b(x, 2, z, P.plank);
        b(x, 3, z, P.timberDark);                                                      // gunwale cap
      } else {
        b(x, 1, z, P.plank);                                                           // floorboards
      }
    }
  }
  for (const z of [-BOAT.halfLength, BOAT.halfLength]) b(0, 4, z, P.timberDark);      // stem and stern posts

  for (const z of [2, -2])                                                              // thwarts
    for (let x = -boatHalfWidth(z) + 1; x <= boatHalfWidth(z) - 1; x++) b(x, 2, z, P.timberDark);

  for (let x = -1; x <= 0; x++)                                                         // a crate in the bow, hay on top
    for (let z = 4; z <= 5; z++) {
      b(x, 2, z, P.plank);
      b(x, 3, z, P.plank);
      b(x, 4, z, P.hay);
    }

  // the rower, sat on the aft thwart facing the bow
  for (let x = -1; x <= 1; x++)
    for (let z = -3; z <= -2; z++)
      for (let y = 3; y <= 6; y++) b(x, y, z, P.cloth);
  for (const x of [-2, 2]) b(x, 5, -2, P.cloth);
  for (let y = 7; y <= 8; y++) b(0, y, -2, P.bannerTrim);

  for (let y = 2; y <= 5; y++) b(0, y, 6, P.timberDark);                              // lantern post
  return list;
}

function buildOar(side) {
  const list = [];
  for (let i = 1; i <= 7; i++) list.push({ x: side * i, y: 0, z: 0, color: i >= 6 ? P.bannerTrim[0] : P.plank[0] });
  list.push({ x: side * 6, y: -1, z: 0, color: P.bannerTrim[0] });
  list.push({ x: side * 7, y: -1, z: 0, color: P.bannerTrim[0] });

  const g = new THREE.Group();
  g.add(new THREE.Mesh(bake(list, { occupied: nothingAt, ao: false }), structureMat));
  g.position.set(side * 1.25, 1.5, -1);                    // pivots on the gunwale
  return g;
}

const BOAT_LANTERN = { x: 0, y: 6, z: 6 };

function buildBoat() {
  const hullList = buildBoatHull();
  const hullCells = new Set(hullList.map(v => key(v.x, v.y, v.z)));
  const inHull = (x, y, z) => hullCells.has(key(x, y, z));

  const group = new THREE.Group();
  group.rotation.order = 'YXZ';                            // yaw, then pitch and roll about the boat itself
  group.scale.setScalar(BOAT.scale);

  const hull = new THREE.Mesh(bake(hullList, { occupied: inHull, ao: true }), structureMat);
  hull.castShadow = true;
  group.add(hull);

  // the lantern's glass gets its own material so it can go dark by day
  const glassMat = new THREE.MeshBasicMaterial({ vertexColors: true });
  const glass = new THREE.Mesh(bake([{ ...BOAT_LANTERN, color: GLOW.lantern }], { occupied: nothingAt, ao: false }), glassMat);
  group.add(glass);

  const oars = [buildOar(1), buildOar(-1)];
  group.add(...oars);

  const lantern = new THREE.PointLight(0xffb06a, 0, 22, 2);
  lantern.position.set(BOAT_LANTERN.x * VOXEL, (BOAT_LANTERN.y + 0.5) * VOXEL, BOAT_LANTERN.z * VOXEL);
  group.add(lantern);

  logStep('rowboat built: %d hull voxels, circling at radius %d', hullList.length, BOAT.pathRadius);
  return { group, oars, glass, glassMat, lantern };
}

/** Place the boat on the swell at time t: circuit position, then height, pitch and roll from the waves. */
function updateBoat(boat, t) {
  const a = t * BOAT.speed;
  const x = Math.cos(a) * BOAT.pathRadius, z = Math.sin(a) * BOAT.pathRadius;
  const fx = -Math.sin(a), fz = Math.cos(a);               // heading: the tangent of the circuit
  const rx = Math.cos(a), rz = Math.sin(a);                // starboard: outward from the island
  const p = BOAT.probe;

  const along = (waveHeight(x + fx * p, z + fz * p, t) - waveHeight(x - fx * p, z - fz * p, t)) / (2 * p);
  const across = (waveHeight(x + rx * p, z + rz * p, t) - waveHeight(x - rx * p, z - rz * p, t)) / (2 * p);

  boat.group.position.set(x, SEA_SURFACE + waveHeight(x, z, t) + BOAT.float, z);
  boat.group.rotation.set(-Math.atan(along), -a, Math.atan(across));

  const row = Math.sin(t * 1.5);
  boat.oars[0].rotation.set(0, 0.55 * row, -0.16 * row);
  boat.oars[1].rotation.set(0, -0.55 * row, 0.16 * row);
}
