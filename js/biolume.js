/* ==========================================================================
   Bioluminescence.  Glowing growth on the reef and at the crater wall's
   foot, drifting plankton, and slow pulsing jellyfish.  By day they are
   plain sea life; as the light goes they wake, all following one level
   that the day cycle sets (0 by day, 1 at full night).
   ========================================================================== */

const bioLevel = { value: 0 };   // shared with every glowing shader; daylight.js keeps it current

const BIO = {
  colors: [0x3cf2ff, 0x6dff9e, 0xb77bff, 0xff6ad5],   // cyan, green, violet, pink
  stalkShade: 0.45,      // a growth's stalk glows this much as brightly as its tip
  growthChance: 0.004,   // per floor column past the drop-off
  coreGlow: 1.4,         // how brightly a growth's own colour shines at full night
  haloOpacity: 0.3,
  haloSize: 1.7,         // voxels: the halo box round each glowing voxel
};

const bioVoxels = [];
const bioCells = new Set();

function bioAt(x, y, z, color) {
  if (y >= SEA || has(x, y, z) || bioCells.has(key(x, y, z))) return;
  bioVoxels.push({ x, y, z, color });
  bioCells.add(key(x, y, z));
}

/** A stalk with a glowing bulb on top. */
function glowStalk(x, y, z, color) {
  const stalk = new THREE.Color(color).multiplyScalar(BIO.stalkShade).getHex();
  const tall = 2 + Math.floor(rnd() * 4);
  for (let h = 1; h < tall; h++) bioAt(x, y + h, z, stalk);
  bioAt(x, y + tall, z, color);
}

/** A cluster of short tubes, each tipped with light. */
function glowTubes(x, y, z, color) {
  const stalk = new THREE.Color(color).multiplyScalar(BIO.stalkShade).getHex();
  const tubes = 3 + Math.floor(rnd() * 4);
  for (let i = 0; i < tubes; i++) {
    const tx = x + Math.floor(rnd() * 3) - 1, tz = z + Math.floor(rnd() * 3) - 1;
    const ty = groundTop(tx, tz);
    const tall = 1 + Math.floor(rnd() * 3);
    for (let h = 1; h < tall; h++) bioAt(tx, ty + h, tz, stalk);
    bioAt(tx, ty + tall, tz, color);
  }
}

/** Scatter glowing growth over the reef, the kelp channel and the foot of the crater wall. */
function buildGlowingGrowth() {
  let growths = 0;

  for (let x = -TERRAIN_SPAN; x <= TERRAIN_SPAN; x++) {
    for (let z = -TERRAIN_SPAN; z <= TERRAIN_SPAN; z++) {
      if (Math.hypot(x, z) <= DROP_R || !insideCrater(x, z)) continue;
      const y = groundTop(x, z);
      if (y >= SEA - 3 || rnd() >= BIO.growthChance) continue;

      (rnd() < 0.5 ? glowStalk : glowTubes)(x, y, z, pick(BIO.colors));
      growths++;
    }
  }

  logStep('glowing growth: %d colonies, %d voxels', growths, bioVoxels.length);
}

/** The growth's meshes: lit like any coral by day, shining its own colour by night, with a soft halo. */
function buildGrowthMeshes() {
  const occupied = (x, y, z) => has(x, y, z) || bioCells.has(key(x, y, z));

  const coreMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  coreMat.onBeforeCompile = (shader) => {
    shader.uniforms.uBio = bioLevel;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uBio;')
      .replace('#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>\ntotalEmissiveRadiance += vColor * uBio * ${BIO.coreGlow.toFixed(2)};`);
  };
  const core = new THREE.Mesh(bake(bioVoxels, { occupied, ao: true }), coreMat);

  const haloMat = new THREE.MeshBasicMaterial({
    vertexColors: true, transparent: true, opacity: 0, depthWrite: false, toneMapped: false,
  });
  const halo = new THREE.Mesh(bake(bioVoxels, { occupied: nothingAt, ao: false, size: BIO.haloSize }), haloMat);

  scene.add(core, halo);
  return { core, halo, haloMat };
}

/* ---- plankton: specks of light hanging in the crater's water ------------- */
const PLANKTON = {
  count: 2400,
  size: 0.09,            // world units across
  minPixels: 1.5,        // never smaller than this on screen
  drift: 0.35,           // world units each speck wanders from its home
  colors: [0x3cf2ff, 0x52b8ff, 0x6dff9e],
  surfaceClearance: 0.35,
};

function buildPlankton() {
  const positions = new Float32Array(PLANKTON.count * 3);
  const colors = new Float32Array(PLANKTON.count * 3);
  const phases = new Float32Array(PLANKTON.count);
  const color = new THREE.Color();

  let placed = 0;
  while (placed < PLANKTON.count) {
    const { x, z } = seaCells[Math.floor(rnd() * seaCells.length)];
    const floor = (groundTop(x, z) + 0.5) * VOXEL;
    const ceiling = SEA_SURFACE - PLANKTON.surfaceClearance;
    if (floor >= ceiling) continue;                    // the shallows at the waterline have no room

    positions.set([(x + rnd() - 0.5) * VOXEL, floor + rnd() * (ceiling - floor), (z + rnd() - 0.5) * VOXEL], placed * 3);
    color.set(pick(PLANKTON.colors));
    colors.set([color.r, color.g, color.b], placed * 3);
    phases[placed] = rnd() * Math.PI * 2;
    placed++;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

  const viewport = { value: renderer.getDrawingBufferSize(new THREE.Vector2()).y };
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uTime: shaderTime, uLevel: bioLevel, uViewport: viewport },
    vertexShader: `
      attribute vec3 aColor; attribute float aPhase;
      uniform float uTime; uniform float uLevel; uniform float uViewport;
      varying vec3 vColor; varying float vAlpha;
      void main() {
        vec3 p = position;
        p.x += sin(uTime * 0.23 + aPhase * 3.1) * ${PLANKTON.drift.toFixed(3)};
        p.y += sin(uTime * 0.31 + aPhase * 1.7) * ${(PLANKTON.surfaceClearance * 0.5).toFixed(3)};
        p.z += cos(uTime * 0.19 + aPhase * 2.3) * ${PLANKTON.drift.toFixed(3)};
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = max(${PLANKTON.minPixels.toFixed(2)}, ${PLANKTON.size.toFixed(3)} * projectionMatrix[1][1] * 0.5 * uViewport / -mv.z);
        float twinkle = 0.3 + 0.7 * pow(0.5 + 0.5 * sin(uTime * (0.8 + fract(aPhase * 7.0) * 1.6) + aPhase * 6.0), 3.0);
        vAlpha = uLevel * twinkle;
        vColor = aColor;
      }`,
    fragmentShader: `
      varying vec3 vColor; varying float vAlpha;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        gl_FragColor = vec4(vColor, vAlpha * smoothstep(0.5, 0.0, d));
      }`,
  });

  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;                         // the specks drift in the shader, past the computed bounds
  scene.add(points);

  logStep('plankton: %d specks in the crater water', PLANKTON.count);
  return { points, viewport };
}

/* ---- jellyfish: translucent bells pulsing slowly through mid-water ------- */
const JELLY = {
  count: 9,
  bell: 0.55,            // world radius of the bell
  squash: 0.75,          // the bell's height against its width at rest
  tentacles: 7,
  tentacleLength: 1.8,
  segments: 8,
  pulseRate: [1.1, 1.7], // radians per second, each jelly its own
  thrust: 1.1,           // world units per second at the height of a pulse
  sink: 0.22,            // world units per second it sinks between pulses
  roam: [16, 66],        // world radius band the jellies keep to
  wander: 4,             // world units each drifts from its home
  floorClearance: 2.4,   // tentacles and all, above the bottom
  surfaceClearance: 1.2,
  colors: [0xb77bff, 0xff6ad5, 0x3cf2ff],
  dayOpacity: 0.35,
  nightOpacity: 0.75,
  glow: 1.2,             // emissive strength at full night
};

/** A home for a jelly: open water, deep enough for it to rise and fall. */
function jellyHome() {
  for (;;) {
    const a = rnd() * Math.PI * 2;
    const r = JELLY.roam[0] + rnd() * (JELLY.roam[1] - JELLY.roam[0]);
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    const room = SEA_SURFACE - groundTopWorld(x, z) - JELLY.floorClearance - JELLY.surfaceClearance;
    if (room > JELLY.tentacleLength) return new THREE.Vector2(x, z);
  }
}

function buildJellyfish() {
  const bellGeometry = new THREE.SphereGeometry(JELLY.bell, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2);
  const jellies = [];

  for (let i = 0; i < JELLY.count; i++) {
    const color = pick(JELLY.colors);
    const bellMat = new THREE.MeshLambertMaterial({
      color, emissive: color, emissiveIntensity: 0,
      transparent: true, opacity: JELLY.dayOpacity, depthWrite: false, side: THREE.DoubleSide,
    });
    const bell = new THREE.Mesh(bellGeometry, bellMat);

    const tentaclePositions = new Float32Array(JELLY.tentacles * JELLY.segments * 2 * 3);
    const tentacleGeometry = new THREE.BufferGeometry();
    tentacleGeometry.setAttribute('position', new THREE.BufferAttribute(tentaclePositions, 3));
    const tentacleMat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: JELLY.dayOpacity, depthWrite: false });
    const tentacles = new THREE.LineSegments(tentacleGeometry, tentacleMat);
    tentacles.frustumCulled = false;                    // rewritten every frame

    const group = new THREE.Group();
    group.add(bell, tentacles);
    scene.add(group);

    const home = jellyHome();
    const floor = groundTopWorld(home.x, home.y);
    group.position.set(home.x, floor + JELLY.floorClearance + rnd() * (SEA_SURFACE - floor - JELLY.floorClearance - JELLY.surfaceClearance), home.y);

    jellies.push({
      group, bell, bellMat, tentacles, tentacleMat, home,
      rate: JELLY.pulseRate[0] + rnd() * (JELLY.pulseRate[1] - JELLY.pulseRate[0]),
      seed: rnd() * 100,
    });
  }

  logStep('jellyfish: %d drifting between %d and %d out', JELLY.count, JELLY.roam[0], JELLY.roam[1]);
  return jellies;
}

/** One frame of a jelly: pulse, rise on the pulse, sink between, sway its tentacles. */
function updateJelly(j, t, dt) {
  const level = bioLevel.value;
  const contraction = Math.max(0, Math.sin(t * j.rate + j.seed)) ** 2;

  const g = j.group.position;
  g.x = j.home.x + JELLY.wander * Math.sin(t * 0.05 + j.seed);
  g.z = j.home.y + JELLY.wander * Math.cos(t * 0.04 + j.seed * 1.3);

  // each jelly drifts toward a height that wanders slowly between the bottom and the surface
  const floor = groundTopWorld(g.x, g.z) + JELLY.floorClearance;
  const ceiling = SEA_SURFACE - JELLY.surfaceClearance;
  const wanted = floor + (ceiling - floor) * (0.5 + 0.4 * Math.sin(t * 0.017 + j.seed));
  const push = g.y < wanted ? 1.4 : 0.6;
  g.y = Math.min(ceiling, Math.max(floor, g.y + (JELLY.thrust * push * contraction - JELLY.sink) * dt));

  j.bell.scale.set(1 - 0.14 * contraction, JELLY.squash * (1 + 0.22 * contraction), 1 - 0.14 * contraction);

  const p = j.tentacles.geometry.attributes.position;
  const step = JELLY.tentacleLength / JELLY.segments;
  let o = 0;
  for (let k = 0; k < JELLY.tentacles; k++) {
    const a = k / JELLY.tentacles * Math.PI * 2;
    let x = Math.cos(a) * JELLY.bell * 0.8, y = 0, z = Math.sin(a) * JELLY.bell * 0.8;
    for (let s = 0; s < JELLY.segments; s++) {
      p.array[o++] = x; p.array[o++] = y; p.array[o++] = z;
      const loose = (s + 1) / JELLY.segments;
      x += Math.sin(t * 1.3 + s * 0.6 + k + j.seed) * 0.05 * loose - Math.cos(a) * 0.02 * contraction;
      z += Math.cos(t * 1.1 + s * 0.5 + k + j.seed) * 0.05 * loose - Math.sin(a) * 0.02 * contraction;
      y -= step;
      p.array[o++] = x; p.array[o++] = y; p.array[o++] = z;
    }
  }
  p.needsUpdate = true;

  const opacity = JELLY.dayOpacity + (JELLY.nightOpacity - JELLY.dayOpacity) * level;
  j.bellMat.opacity = j.tentacleMat.opacity = opacity;
  j.bellMat.emissiveIntensity = level * JELLY.glow * (0.75 + 0.25 * contraction);
}

/* ---- everything that glows, together ----------------------------------- */
function buildBiolume() {
  const growth = buildGrowthMeshes();
  const plankton = buildPlankton();
  const jellies = buildJellyfish();

  plankton.points.visible = growth.halo.visible = false;   // asleep until the light goes
  return { growth, plankton, jellies, awake: false };
}

function updateBiolume(bio, t, dt) {
  const level = bioLevel.value;

  const awake = level > 0;
  if (awake !== bio.awake) {
    bio.awake = awake;
    bio.plankton.points.visible = bio.growth.halo.visible = awake;
    logStep(awake ? 'the sea begins to glow' : 'the sea\'s glow has faded for the day');
  }

  bio.growth.haloMat.opacity = BIO.haloOpacity * level;
  for (const j of bio.jellies) updateJelly(j, t, dt);
}

function resizeBiolume(bio) {
  bio.plankton.viewport.value = renderer.getDrawingBufferSize(new THREE.Vector2()).y;
}
