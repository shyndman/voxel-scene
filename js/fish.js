/* ==========================================================================
   Schools of tiny fish: silversides in the open water, and lanternfish down
   over the reef whose flanks glow by night.  Each school flocks (separation, alignment,
   cohesion) while chasing a lead point that wanders round the island
   between the sea floor and the surface.  A school far from the camera is
   culled outright; nearer ones still dissolve into the underwater fog.
   ========================================================================== */

const FISH = {
  neighbour: 1.8,         // flockmates within this distance steer each other
  personalSpace: 0.6,     // closer than this, a fish moves away; grows while the school is loose
  minSpeed: 0.6,
  maxSpeed: 2.0,
  cruise: [0.8, 1.5],     // each fish settles toward its own preferred speed in this range
  maxTurn: 3.0,           // the most a fish's velocity can change per second
  weights: { separate: 2.2, align: 0.6, cohere: 0.5, lead: 0.5, depth: 4.0, wander: 0.9, cruise: 0.8 },
  breathRate: 0.35,       // radians per second: how fast a school swings between bunched and strung out
  wagSpeed: 16,
  floorClearance: 0.6,    // stay this far above the bottom
  surfaceClearance: 0.5,  // and this far below the calm surface
  cullDistance: 80,       // schools beyond this from the camera are not drawn; far enough to spot them from above
  maxStep: 0.05,          // the longest frame step the flock integrates at once
};

/**
 * Each kind of fish: its size and tail sway in world units, its material,
 * how deep its schools swim (a fraction of the
 * way from the bottom up to the surface, swinging by `depthSwing`), and each
 * school's lead point circuit: its radius, pace, and where it starts.
 */
const SPECIES = [
  {
    name: 'silverside', perSchool: 22, length: 0.3, sway: 0.045, depth: 0.4, depthSwing: 0.2,
    material: buildSilversideMaterial,
    paths: [
      { radius: 34, pace: 0.025, start: 0.4 },
      { radius: 46, pace: -0.02, start: 2.1 },
      { radius: 56, pace: 0.018, start: 3.9 },
      { radius: 64, pace: -0.015, start: 5.2 },
    ],
  },
  {
    name: 'lanternfish', perSchool: 14, length: 0.42, sway: 0.06, depth: 0.14, depthSwing: 0.08,   // deep, over the reef, a lit stripe down each flank
    material: buildLanternfishMaterial,
    paths: [
      { radius: 50, pace: 0.012, start: 1.2 },
      { radius: 60, pace: -0.01, start: 4.4 },
    ],
  },
];

const LANTERNFISH = {
  body: 0x1c2636,
  stripe: 0x52f6ff,
  stripeHalfWidth: [0.03, 0.055],   // fractions of the body length: the stripe's crisp core, then its soft edge
};

/** A smooth little fish: a low-poly spindle of a body and a flat forked tail, nose along +z. */
function buildFishGeometry(L) {
  const body = new THREE.SphereGeometry(1, 8, 6);
  body.scale(L * 0.16, L * 0.24, L * 0.45);
  body.translate(0, 0, L * 0.05);
  body.deleteAttribute('uv');                              // the tail has none; merged attributes must match

  const tail = new THREE.BufferGeometry();
  tail.setAttribute('position', new THREE.Float32BufferAttribute([
    0, 0, -L * 0.3,   0, L * 0.18, -L * 0.55,   0, 0, -L * 0.45,
    0, 0, -L * 0.3,   0, 0, -L * 0.45,          0, -L * 0.18, -L * 0.55,
  ], 3));
  tail.computeVertexNormals();

  return mergeGeometries([body.toNonIndexed(), tail], false);
}

/**
 * Swimming material: a travelling wave runs nose to tail, stiff at the head
 * and loosest at the tail, so the whole body flexes rather than only the fin.
 * Meshes using it need a per-instance `aPhase`.
 */
function swimMaterial({ color, emissive, length, wagSpeed, sway }) {
  const material = new THREE.MeshLambertMaterial({ color, emissive, side: THREE.DoubleSide });
  const waveK = (Math.PI * 2 * 0.8 / length).toFixed(4);

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = shaderTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aPhase;\nuniform float uTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float along = clamp((${(length * 0.5).toFixed(4)} - transformed.z) / ${length.toFixed(4)}, 0.0, 1.0);
        transformed.x += sin(uTime * ${wagSpeed.toFixed(2)} + aPhase + transformed.z * ${waveK}) * ${sway.toFixed(4)} * along * along;`);
  };
  return material;
}

function buildSilversideMaterial(species) {
  // pale silver with a faint glow of its own, so a school still reads at night through the surface
  return swimMaterial({ color: 0xd6e6ee, emissive: 0x4f7a8c, length: species.length, wagSpeed: FISH.wagSpeed, sway: species.sway });
}

/** Dark by day; by night a stripe of light runs down each flank, as bright as the sea's glow. */
function buildLanternfishMaterial(species) {
  const material = swimMaterial({ color: LANTERNFISH.body, emissive: LANTERNFISH.stripe, length: species.length, wagSpeed: FISH.wagSpeed, sway: species.sway });
  const swim = material.onBeforeCompile;
  const [core, edge] = LANTERNFISH.stripeHalfWidth.map(f => (f * species.length).toFixed(4));

  material.onBeforeCompile = (shader) => {
    swim(shader);
    shader.uniforms.uBio = bioLevel;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vHeight;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvHeight = position.y;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vHeight;\nuniform float uBio;')
      .replace('#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>\ntotalEmissiveRadiance *= uBio * (1.0 - smoothstep(${core}, ${edge}, abs(vHeight)));`);
  };
  return material;
}

function leadPoint(species, path, t, out) {
  const a = path.start + path.pace * t;
  const r = path.radius + 5 * Math.sin(0.13 * t + path.start);
  out.x = Math.cos(a) * r;
  out.z = Math.sin(a) * r;
  const floor = groundTopWorld(out.x, out.z);
  out.y = floor + (SEA_SURFACE - floor) * (species.depth + species.depthSwing * Math.sin(0.21 * t + path.start));
  return out;
}

function buildSchools() {
  const schools = [];

  for (const species of SPECIES) {
    const geometry = buildFishGeometry(species.length);
    const material = species.material(species);

    for (const path of species.paths) schools.push(buildSchool(species, path, geometry, material, schools.length));

    logStep('fish: %d %s schools of %d, each %s long', species.paths.length, species.name, species.perSchool, species.length.toFixed(2));
  }

  logStep('fish: %d schools in all, culled beyond %d', schools.length, FISH.cullDistance);
  return schools;
}

function buildSchool(species, path, geometry, material, index) {
  const lead = leadPoint(species, path, 0, new THREE.Vector3());

  const phases = new Float32Array(species.perSchool);
  const fish = [];
  for (let i = 0; i < species.perSchool; i++) {
    phases[i] = rnd() * Math.PI * 2;
    fish.push({
      p: new THREE.Vector3(lead.x + (rnd() - 0.5) * 3, lead.y + (rnd() - 0.5) * 1, lead.z + (rnd() - 0.5) * 3),
      v: new THREE.Vector3(rnd() - 0.5, 0, rnd() - 0.5).setLength(FISH.minSpeed),
      cruise: FISH.cruise[0] + rnd() * (FISH.cruise[1] - FISH.cruise[0]),
      seed: rnd() * 100,
    });
  }

  const fishGeometry = geometry.clone();
  fishGeometry.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phases, 1));
  const mesh = new THREE.InstancedMesh(fishGeometry, material, species.perSchool);
  scene.add(mesh);

  return { index, species, path, lead, fish, mesh, centre: new THREE.Vector3(), drawn: true };
}

const flockScratch = {
  steer: new THREE.Vector3(),
  separate: new THREE.Vector3(),
  align: new THREE.Vector3(),
  cohere: new THREE.Vector3(),
  offset: new THREE.Vector3(),
  dummy: new THREE.Object3D(),
  forward: new THREE.Vector3(0, 0, 1),
  heading: new THREE.Vector3(),
};

function flock(school, t, dt) {
  const { steer, separate, align, cohere, offset } = flockScratch;
  const w = FISH.weights;

  // the school breathes: bunched tight, then strung out loose, never in step with the others
  const tight = 0.5 + 0.5 * Math.sin(t * FISH.breathRate + school.index * 1.7);
  const cohesion = w.cohere * (0.25 + 0.75 * tight);
  const space = FISH.personalSpace * (1 + 0.8 * (1 - tight));

  for (const f of school.fish) {
    separate.set(0, 0, 0);
    align.set(0, 0, 0);
    cohere.set(0, 0, 0);
    let neighbours = 0;

    for (const o of school.fish) {
      if (o === f) continue;
      offset.subVectors(f.p, o.p);
      const d = offset.length();
      if (d > FISH.neighbour) continue;
      neighbours++;
      align.add(o.v);
      cohere.add(o.p);
      if (d < space) separate.addScaledVector(offset, 1 / Math.max(d * d, 1e-4));
    }

    steer.set(0, 0, 0);
    if (neighbours) {
      steer.addScaledVector(separate, w.separate * 0.05);
      steer.addScaledVector(align.divideScalar(neighbours).sub(f.v), w.align);
      steer.addScaledVector(cohere.divideScalar(neighbours).sub(f.p), cohesion);
    }
    steer.addScaledVector(offset.subVectors(school.lead, f.p), w.lead);

    // each fish's own slow meander, and a pull toward its own preferred pace
    const s = f.seed;
    steer.x += Math.sin(t * 0.7 + s) * w.wander;
    steer.y += Math.sin(t * 0.5 + s * 2) * w.wander * 0.3;
    steer.z += Math.cos(t * 0.6 + s * 3) * w.wander;
    const speed = f.v.length();
    steer.addScaledVector(f.v, (f.cruise - speed) / speed * w.cruise);

    // keep between the bottom and the surface
    const floor = groundTopWorld(f.p.x, f.p.z) + FISH.floorClearance;
    const ceiling = SEA_SURFACE - FISH.surfaceClearance;
    if (f.p.y < floor) steer.y += (floor - f.p.y) * w.depth;
    if (f.p.y > ceiling) steer.y -= (f.p.y - ceiling) * w.depth;

    steer.clampLength(0, FISH.maxTurn);
    f.v.addScaledVector(steer, dt).clampLength(FISH.minSpeed, FISH.maxSpeed);
  }

  for (const f of school.fish) f.p.addScaledVector(f.v, dt);
}

function updateSchools(schools, t, dt) {
  const step = Math.min(dt, FISH.maxStep);
  const { dummy, forward, heading } = flockScratch;

  for (const school of schools) {
    leadPoint(school.species, school.path, t, school.lead);
    flock(school, t, step);

    school.centre.set(0, 0, 0);
    for (const f of school.fish) school.centre.add(f.p);
    school.centre.divideScalar(school.fish.length);

    const distance = camera.position.distanceTo(school.centre);
    const drawn = distance < FISH.cullDistance;
    if (drawn !== school.drawn) {
      school.drawn = drawn;
      school.mesh.visible = drawn;
      logStep(drawn ? 'fish school %d in view (camera %s away)' : 'fish school %d culled (camera %s away)',
        school.index, distance.toFixed(1));
    }
    if (!drawn) continue;

    school.fish.forEach((f, i) => {
      dummy.position.copy(f.p);
      dummy.quaternion.setFromUnitVectors(forward, heading.copy(f.v).normalize());
      dummy.updateMatrix();
      school.mesh.setMatrixAt(i, dummy.matrix);
    });
    school.mesh.instanceMatrix.needsUpdate = true;
    school.mesh.computeBoundingSphere();
  }
}
