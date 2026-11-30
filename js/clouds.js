/* ==========================================================================
   Clouds.  A few chunky voxel clouds, each a cluster of flat-bottomed puffs,
   drifting slowly round the tower at about the spire's height.
   ========================================================================== */

const CLOUDS = {
  count: 5,
  puffs: [3, 5],              // puffs per cloud
  puffRadius: [4, 7],         // voxels
  spread: 9,                  // voxels: how far a puff sits from its cloud's middle
  squash: 0.6,                // a puff's height against its width
  orbit: [32, 56],            // world radius band round the tower
  height: [SPIRE_TOP - 16, SPIRE_TOP + 6],   // voxels
  pace: 0.012,                // radians per second round the tower, give or take half
  bob: 0.4,                   // world units of slow rise and fall
};

/** One cloud's voxels in its own frame: overlapping half-ellipsoids sat on a flat base. */
function cloudVoxels() {
  const cells = new Map();
  const puffs = CLOUDS.puffs[0] + Math.floor(rnd() * (CLOUDS.puffs[1] - CLOUDS.puffs[0] + 1));

  for (let i = 0; i < puffs; i++) {
    const r = CLOUDS.puffRadius[0] + rnd() * (CLOUDS.puffRadius[1] - CLOUDS.puffRadius[0]);
    const cx = Math.round((rnd() * 2 - 1) * CLOUDS.spread);
    const cz = Math.round((rnd() * 2 - 1) * CLOUDS.spread * 0.5);
    const span = Math.ceil(r);

    for (let x = -span; x <= span; x++)
      for (let z = -span; z <= span; z++)
        for (let y = 0; y <= span; y++) {
          if (x * x + z * z + (y / CLOUDS.squash) ** 2 > r * r) continue;
          const k = key(cx + x, y, cz + z);
          if (!cells.has(k)) cells.set(k, { x: cx + x, y, z: cz + z, color: pick(P.cloud) });
        }
  }
  return cells;
}

function buildClouds() {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  const clouds = [];

  for (let i = 0; i < CLOUDS.count; i++) {
    const cells = cloudVoxels();
    const mesh = new THREE.Mesh(bake([...cells.values()], { occupied: (x, y, z) => cells.has(key(x, y, z)), ao: true }), material);
    scene.add(mesh);

    clouds.push({
      mesh,
      angle: (i / CLOUDS.count) * Math.PI * 2 + rnd() * 0.8,
      radius: CLOUDS.orbit[0] + rnd() * (CLOUDS.orbit[1] - CLOUDS.orbit[0]),
      height: (CLOUDS.height[0] + rnd() * (CLOUDS.height[1] - CLOUDS.height[0])) * VOXEL,
      pace: CLOUDS.pace * (0.5 + rnd()),
      seed: rnd() * 100,
    });
  }

  logStep('clouds: %d drifting %d–%d out at spire height', clouds.length, CLOUDS.orbit[0], CLOUDS.orbit[1]);
  return clouds;
}

function updateClouds(clouds, t) {
  for (const c of clouds) {
    const a = c.angle + c.pace * t;
    c.mesh.position.set(Math.cos(a) * c.radius, c.height + CLOUDS.bob * Math.sin(t * 0.2 + c.seed), Math.sin(a) * c.radius);
    c.mesh.rotation.y = -a;                     // keep each cloud's long side along its path
  }
}
