/* ==========================================================================
   Plumes: what the burning gives off.  A storm of embers driven across
   the asteroid while the fire passes, steam off the boiling sea, the
   wizard's ash, and columns of black smoke that rise from the tower's
   stump and wherever the trees stood, and never stop.  Soft points, moved
   on the CPU.
   ========================================================================== */

const PLUMES = {
  // seconds: it dies down over about this long; rise: seconds to full; reach and height in world units round the asteroid
  storm: { count: 1600, seconds: 9.5, rise: 0.5, speed: [50, 110], reach: 140, height: [-20, 70], size: [0.3, 0.8], color: 0xff8a3a },
  // linger: how far past the end of the boil the last of it hangs
  steam: { count: 900, life: 5, rise: 5, drift: 2, linger: 0.25, size: [1.5, 8], alpha: 0.35, color: 0xe8e4e0 },
  ash: { seconds: 6, speed: [6, 16], lift: [1, 4], accel: 9, size: 0.28, color: 0x2a2624 },
  smoke: { columns: 7, perColumn: 50, life: 20, rise: 2.4, drift: 0.9, size: [2, 16], alpha: 0.5, color: 0x161210, spacing: 24 },
};

const puffViewport = { value: renderer.getDrawingBufferSize(new THREE.Vector2()).y };

/** A cloud of soft points whose positions, sizes and alphas are written each frame. */
function buildPuffs(count, color, additive) {
  const positions = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const alphas = new Float32Array(count);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geometry.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));

  const points = new THREE.Points(geometry, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    uniforms: { uColor: { value: new THREE.Color(color) }, uViewport: puffViewport },
    vertexShader: `
      attribute float aSize; attribute float aAlpha; uniform float uViewport; varying float vAlpha;
      void main() {
        vAlpha = aAlpha;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = max(1.0, aSize * projectionMatrix[1][1] * 0.5 * uViewport / -mv.z);
      }`,
    fragmentShader: `
      uniform vec3 uColor; varying float vAlpha;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        gl_FragColor = vec4(uColor, vAlpha * smoothstep(0.5, 0.1, d));
        #include <colorspace_fragment>
      }`,
  }));
  points.frustumCulled = false;                     // rewritten every frame
  points.visible = false;
  scene.add(points);
  return { points, positions, sizes, alphas, count };
}

function flushPuffs(p) {
  const a = p.points.geometry.attributes;
  a.position.needsUpdate = a.aSize.needsUpdate = a.aAlpha.needsUpdate = true;
}

const plumes = {};
const SIDE = new THREE.Vector3();

function buildPlumes() {
  const { storm, steam, ash, smoke } = PLUMES;

  plumes.storm = buildPuffs(storm.count, storm.color, true);
  plumes.storm.seeds = Array.from({ length: storm.count }, () => ({
    along: (rnd() * 2 - 1) * storm.reach, side: (rnd() * 2 - 1) * storm.reach,
    height: storm.height[0] + rnd() * (storm.height[1] - storm.height[0]),
    speed: storm.speed[0] + rnd() * (storm.speed[1] - storm.speed[0]), glow: 0.5 + rnd() * 0.5,
  }));
  for (let i = 0; i < storm.count; i++) plumes.storm.sizes[i] = storm.size[0] + rnd() * (storm.size[1] - storm.size[0]);

  plumes.steam = buildPuffs(steam.count, steam.color, false);
  plumes.steam.seeds = Array.from({ length: steam.count }, () => {
    const { x, z } = seaCells[Math.floor(rnd() * seaCells.length)];
    return { x: x * VOXEL, z: z * VOXEL, phase: rnd() };
  });

  plumes.ash = buildPuffs(wizard.body.length, ash.color, false);
  plumes.ash.sizes.fill(ash.size);

  plumes.smoke = buildPuffs(smoke.columns * smoke.perColumn, smoke.color, false);
  plumes.smoke.columns = smokeColumns();
  plumes.smoke.phases = Array.from({ length: smoke.columns * smoke.perColumn }, () => rnd());

  logStep('plumes ready: %d embers, %d steam, %d ash, %d smoke columns', storm.count, steam.count, wizard.body.length, plumes.smoke.columns.length);
}

/** Where the smoke rises: out of the tower's stump, and off the ground where clumps of kindling burnt, well apart from each other. */
function smokeColumns() {
  const columns = [{ at: new THREE.Vector3(0, (HUSK.breakY - HUSK.breakJag) * VOXEL, 0) }];
  const kindling = [...flammable].map(k => voxels.get(k)).filter(v => v.y > SEA);
  const spacing = PLUMES.smoke.spacing;

  while (columns.length < PLUMES.smoke.columns) {
    const v = kindling[Math.floor(rnd() * kindling.length)];
    const at = new THREE.Vector3(v.x, groundTop(v.x, v.z) + 1, v.z).multiplyScalar(VOXEL);
    if (columns.every(c => c.at.distanceTo(at) > spacing * VOXEL)) columns.push({ at });
  }
  return columns;
}

function startPlumes(t) {
  plumes.storm.points.visible = plumes.steam.points.visible = plumes.smoke.points.visible = true;
  for (const c of plumes.smoke.columns) c.from = t + catchDelay(c.at) + HUSK.charSeconds;
}

/** The wizard's voxels, where he stood, each set off on the wind. */
function scatterAsh(t) {
  const { ash } = PLUMES;
  const at = new THREE.Vector3();
  plumes.ash.start = t;
  plumes.ash.velocities = wizard.body.map((c, i) => {
    wizard.group.localToWorld(at.set(c.x, c.y, c.z).multiplyScalar(VOXEL));
    plumes.ash.positions.set([at.x, at.y, at.z], i * 3);
    return husk.wind.clone().multiplyScalar(ash.speed[0] + rnd() * (ash.speed[1] - ash.speed[0]))
      .add(new THREE.Vector3(rnd() - 0.5, ash.lift[0] + rnd() * (ash.lift[1] - ash.lift[0]), rnd() - 0.5));
  });
  plumes.ash.points.visible = true;
}

function updateStorm(s) {
  const { storm } = PLUMES;
  const p = plumes.storm;
  const level = Math.min(1, s / storm.rise) * Math.exp(-2 * s / storm.seconds);
  p.points.visible = s < storm.seconds * 3;
  if (!p.points.visible) return;

  SIDE.crossVectors(UP, husk.wind);
  p.seeds.forEach((e, i) => {
    const along = ((e.along + e.speed * s + storm.reach) % (2 * storm.reach)) - storm.reach;
    p.positions[i * 3] = husk.wind.x * along + SIDE.x * e.side;
    p.positions[i * 3 + 1] = e.height + Math.sin(s * 3 + e.side) * 2;
    p.positions[i * 3 + 2] = husk.wind.z * along + SIDE.z * e.side;
    p.alphas[i] = level * e.glow;
  });
  flushPuffs(p);
}

function updateSteam(t) {
  const { steam } = PLUMES;
  const p = plumes.steam;
  const boil = (t - husk.boilAt) / HUSK.boilSeconds;
  const level = boil < 0 ? 0 : Math.sin(Math.PI * Math.min(1, boil / (1 + steam.linger)));
  p.points.visible = boil < 1 + steam.linger;
  if (!p.points.visible) return;

  const surface = SEA_SURFACE + sea.position.y;
  p.seeds.forEach((e, i) => {
    const age = (t / steam.life + e.phase) % 1;
    const s = age * steam.life;
    p.positions[i * 3] = e.x + husk.wind.x * steam.drift * s;
    p.positions[i * 3 + 1] = surface + steam.rise * s;
    p.positions[i * 3 + 2] = e.z + husk.wind.z * steam.drift * s;
    p.sizes[i] = steam.size[0] + (steam.size[1] - steam.size[0]) * age;
    p.alphas[i] = steam.alpha * level * (1 - age) * smoothstep01(age / 0.15);
  });
  flushPuffs(p);
}

function updateAsh(t, dt) {
  const p = plumes.ash;
  if (!p.points.visible) return;

  const fade = 1 - (t - p.start) / PLUMES.ash.seconds;
  if (fade <= 0) {
    p.points.visible = false;
    return;
  }

  p.velocities.forEach((v, i) => {
    v.addScaledVector(husk.wind, PLUMES.ash.accel * dt);
    p.positions[i * 3] += v.x * dt;
    p.positions[i * 3 + 1] += v.y * dt;
    p.positions[i * 3 + 2] += v.z * dt;
    p.alphas[i] = fade;
  });
  flushPuffs(p);
}

function updateSmoke(t) {
  const { smoke } = PLUMES;
  const p = plumes.smoke;

  p.phases.forEach((phase, i) => {
    const column = p.columns[i % p.columns.length];
    const burning = t - column.from;
    const age = (t / smoke.life + phase) % 1;
    const s = age * smoke.life;
    const born = burning >= s;                       // only puffs released since this column caught

    p.positions[i * 3] = column.at.x + husk.wind.x * smoke.drift * s ** 1.4 + Math.sin(s * 0.7 + phase * 9) * 0.6;
    p.positions[i * 3 + 1] = column.at.y + smoke.rise * s;
    p.positions[i * 3 + 2] = column.at.z + husk.wind.z * smoke.drift * s ** 1.4 + Math.cos(s * 0.6 + phase * 7) * 0.6;
    p.sizes[i] = smoke.size[0] + (smoke.size[1] - smoke.size[0]) * age;
    p.alphas[i] = born ? smoke.alpha * (1 - age) * smoothstep01(age / 0.08) : 0;
  });
  flushPuffs(p);
}

function updatePlumes(t, dt) {
  updateStorm(t - husk.start);
  updateSteam(t);
  updateAsh(t, dt);
  updateSmoke(t);
}

function resizePlumes() {
  puffViewport.value = renderer.getDrawingBufferSize(new THREE.Vector2()).y;
}
