/* ==========================================================================
   The husk.  The world is baked in three parts so the blast can take it
   apart: what stands (rock, ground, the tower's stump), the kindling
   (trees, grass and everything wooden) and the tower above the break.
   When the blast front breaks over the asteroid it sweeps across from the
   side facing where the moon was.  Every voxel it reaches catches, flares
   and chars black, a scattering left smouldering for good; the kindling
   flares and is gone.  The lamps die, the tower top tips over and is
   carried off with the boat, the lanterns and the clouds, the wizard is
   blown away as ash, and the sea boils off with all its life.  The smoke
   and the fire's own particles are in plumes.js.
   ========================================================================== */

const HUSK = {
  ruinRadius: 16,                 // voxels from the axis: the tower above the break goes
  breakY: WALK_Y - 9,             // voxel height of the break, give or take
  breakJag: 8,                    // voxels the break wanders up and down
  span: 90,                       // world units: the asteroid's reach, across which the front sweeps
  sweepSeconds: 2.7,              // for the front to cross the asteroid
  catchJitter: 2,                 // seconds: each voxel catches a little early or late
  charSeconds: 1.7,               // from catching to charred
  burnAway: [1, 3.3],             // seconds after charring that kindling glows on before it is gone
  char: 0x1a1410,
  ember: 0xff5a1a,
  smoulderCells: 0.01,            // the share of charred voxels that keep glowing
  smoulderSeconds: 160,           // they dim toward the floor over this long
  smoulderFloor: 0.3,
  snuffSeconds: 0.6,
  // things torn loose: world units per second, per second², the spin, and where they are lost to sight
  gust: { speed: 18, accel: 30, lift: 6, spin: 1.2, gone: 650 },
  topple: { speed: 2, accel: 9, lift: 3, spin: 0.35, gone: 650 },
  boilSeconds: 6,
  seaDrop: 3,                     // world units the surface sinks as it boils away
  lifeGone: 0.4,                  // how far through the boil the sea's life is dead and gone
};

const husk = {
  stage: 'standing',              // 'standing' | 'burning'
  start: 0,
  water: 1,                       // 1 with the sea full, 0 when it has boiled away
  wind: new THREE.Vector3(-MOON.x, 0, -MOON.z).normalize(),   // level, from where the moon was
  burn: { value: -1e6 },          // seconds since the front arrived, for the scorch shader
  smoulder: { value: 0 },
  blown: [],                      // { name, object, at, gust, axis, velocity, started }
  ashAt: Infinity,
  boilAt: Infinity,
  lifeGone: false,
  kindlingGone: false,
};

const UP = new THREE.Vector3(0, 1, 0);

/** Seconds after the front arrives that it reaches `at`, before each voxel's own jitter. */
function catchDelay(at) {
  return smoothstep01((at.dot(husk.wind) + HUSK.span) / (2 * HUSK.span)) * HUSK.sweepSeconds;
}

const SCORCH_GLSL = `
uniform float uBurn; uniform float uSmoulder; uniform float uTime; uniform vec3 uWind; uniform vec3 uChar; uniform vec3 uEmber;
varying vec3 vCell;
float cellHash(vec3 c, float salt) { return fract(sin(dot(c, vec3(12.9898, 78.233, 37.719)) + salt) * 43758.5453); }
float catchTime(vec3 cell, float h) {
  float lead = (dot(cell * ${VOXEL.toFixed(2)}, uWind) + ${HUSK.span.toFixed(1)}) / ${(2 * HUSK.span).toFixed(1)};
  return smoothstep(0.0, 1.0, lead) * ${HUSK.sweepSeconds.toFixed(2)} + h * ${HUSK.catchJitter.toFixed(2)};
}`;

/** World voxels that catch, char and (kindling) burn away as the front passes. */
function scorchMaterial(burnsAway) {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  if (burnsAway) material.defines = { BURNS_AWAY: '' };

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      uBurn: husk.burn, uSmoulder: husk.smoulder, uTime: shaderTime, uWind: { value: husk.wind },
      uChar: { value: new THREE.Color(HUSK.char) }, uEmber: { value: new THREE.Color(HUSK.ember) },
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCell;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvCell = position / ${VOXEL.toFixed(2)} - normal * 0.5;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + SCORCH_GLSL)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        vec3 cell = floor(vCell + 0.5);                        // the voxel this fragment's face belongs to
        float h = cellHash(cell, 0.0);
        float since = uBurn - catchTime(cell, h);
        float charred = clamp(since / ${HUSK.charSeconds.toFixed(2)}, 0.0, 1.0);
        float flare = 0.0;
        #ifdef BURNS_AWAY
          float lasts = ${HUSK.charSeconds.toFixed(2)} + mix(${HUSK.burnAway[0].toFixed(2)}, ${HUSK.burnAway[1].toFixed(2)}, cellHash(cell, 1.7));
          if (since > lasts) discard;
          flare = smoothstep(${(HUSK.charSeconds / 2).toFixed(2)}, lasts, since);
        #endif`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        diffuseColor.rgb = mix(diffuseColor.rgb, uChar * (0.6 + 0.8 * h), charred);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float catching = since > 0.0 ? sin(3.1416 * charred) : 0.0;
        float smoulder = charred >= 1.0 && cellHash(cell, 3.1) < ${HUSK.smoulderCells.toFixed(3)}
          ? uSmoulder * (0.65 + 0.35 * sin(uTime * 2.0 + h * 40.0)) : 0.0;
        totalEmissiveRadiance += uEmber * (catching * 1.2 + flare * 1.5 + smoulder);`);
  };
  return material;
}

function inRuin(v) {
  if (Math.hypot(v.x, v.z) > HUSK.ruinRadius) return false;
  return v.y > HUSK.breakY + Math.round((vnoise(v.x * 0.35, v.z * 0.35) - 0.5) * 2 * HUSK.breakJag);
}

/** Bake the world in its three parts; each is closed on its own, so whatever is taken away leaves no hole. */
function bakeWorld() {
  const standing = [], kindling = [], ruin = [];
  const ruinKeys = new Set();
  for (const [k, v] of voxels) {
    if (flammable.has(k)) kindling.push(v);
    else if (inRuin(v)) {
      ruin.push(v);
      ruinKeys.add(k);
    } else standing.push(v);
  }

  const standingAt = (x, y, z) => {
    const k = key(x, y, z);
    return voxels.has(k) && !flammable.has(k) && !ruinKeys.has(k);
  };
  const kindlingAt = (x, y, z) => flammable.has(key(x, y, z));
  const ruinAt = (x, y, z) => ruinKeys.has(key(x, y, z));

  const standingMesh = new THREE.Mesh(bake(standing, { occupied: standingAt, ao: true }), scorchMaterial(false));
  const kindlingMesh = new THREE.Mesh(bake(kindling, { occupied: kindlingAt, ao: true }), scorchMaterial(true));
  const ruinMesh = new THREE.Mesh(bake(ruin, { occupied: ruinAt, ao: true }), scorchMaterial(false));
  for (const mesh of [standingMesh, kindlingMesh, ruinMesh]) mesh.castShadow = mesh.receiveShadow = true;

  // the top tips over its downwind foot, so it hangs from a pivot there
  const top = new THREE.Group();
  top.position.set(0, HUSK.breakY * VOXEL, 0).addScaledVector(husk.wind, HUSK.ruinRadius * VOXEL);
  ruinMesh.position.copy(top.position).negate();
  top.add(ruinMesh);
  scene.add(standingMesh, kindlingMesh, top);

  logStep('world baked in three parts: %d standing, %d kindling, %d in the tower top above y≈%d',
    standing.length, kindling.length, ruin.length, HUSK.breakY);
  return { standing: standingMesh, kindling: kindlingMesh, top };
}

/* ---- the front arrives ------------------------------------------------------ */
function tearLoose(name, object, at, gust, axis) {
  husk.blown.push({ name, object, at, gust, axis, velocity: new THREE.Vector3(), started: false });
}

function beginHusk(t) {
  husk.stage = 'burning';
  husk.start = t;
  world.kindling.castShadow = false;                 // its shadow pass cannot see it burn away
  snuffAll(HUSK.snuffSeconds);

  const at = new THREE.Vector3();
  world.top.attach(flag);
  tearLoose('the tower top', world.top, t + catchDelay(world.top.position), HUSK.topple, new THREE.Vector3().crossVectors(UP, husk.wind));
  tearLoose('the boat', boat.group, t + catchDelay(boat.group.position), HUSK.gust, new THREE.Vector3().randomDirection());
  tearLoose('the sky lanterns', lanterns, t + catchDelay(lanterns.position), HUSK.gust, new THREE.Vector3().randomDirection());
  for (const c of clouds) tearLoose('a cloud', c.mesh, t + catchDelay(c.mesh.position), HUSK.gust, new THREE.Vector3().randomDirection());

  husk.ashAt = t + catchDelay(wizard.group.getWorldPosition(at));
  husk.boilAt = t + catchDelay(at.set(0, 0, 0));
  startPlumes(t);

  logStep('the world catches fire from the side that faced the moon; the front crosses it in %ss', HUSK.sweepSeconds);
}

/* ---- each frame, once it burns ---------------------------------------------- */
function updateBlown(t, dt) {
  for (let i = husk.blown.length - 1; i >= 0; i--) {
    const b = husk.blown[i];
    if (t < b.at) continue;

    if (!b.started) {
      b.started = true;
      b.velocity.copy(husk.wind).multiplyScalar(b.gust.speed).addScaledVector(UP, b.gust.lift);
      logStep('%s is torn loose and carried off', b.name);
    }

    const s = t - b.at;
    b.velocity.addScaledVector(husk.wind, b.gust.accel * dt);
    b.object.position.addScaledVector(b.velocity, dt);
    b.object.rotateOnWorldAxis(b.axis, b.gust.spin * Math.min(s, 3) * dt);

    if (b.object.position.length() > b.gust.gone) {
      b.object.visible = false;
      husk.blown.splice(i, 1);
    }
  }
}

function hideLife() {
  husk.lifeGone = true;
  for (const school of schools) school.mesh.visible = false;
  shark.mesh.visible = false;
  biolume.growth.core.visible = biolume.growth.halo.visible = biolume.plankton.points.visible = false;
  for (const j of biolume.jellies) j.group.visible = false;
  logStep('the sea\'s life is dead: fish, shark, jellies and glow');
}

function updateWater(t) {
  const boil = (t - husk.boilAt) / HUSK.boilSeconds;
  if (boil < 0 || !sea.visible) return;

  husk.water = 1 - smoothstep01(boil);
  sea.position.y = still.position.y = -HUSK.seaDrop * (1 - husk.water);
  stillMat.opacity = WATER_OPACITY * husk.water;
  if (!husk.lifeGone && boil >= HUSK.lifeGone) hideLife();

  if (husk.water === 0) {
    sea.visible = still.visible = false;
    logStep('the sea has boiled away, leaving the crater bare');
  }
}

function updateHusk(t, dt) {
  if (husk.stage === 'standing') return;

  const s = t - husk.start;
  husk.burn.value = s;
  husk.smoulder.value = HUSK.smoulderFloor + (1 - HUSK.smoulderFloor) * Math.exp(-s / HUSK.smoulderSeconds);

  if (glowCore.visible && s > HUSK.snuffSeconds) {
    glowCore.visible = glowHalo.visible = false;
    logStep('every lamp, window and fire is out');
  }

  if (!husk.kindlingGone && s > HUSK.sweepSeconds + HUSK.catchJitter + HUSK.charSeconds + HUSK.burnAway[1]) {
    husk.kindlingGone = true;
    world.kindling.visible = false;
    logStep('the trees, the grass and everything wooden have burnt away');
  }

  if (wizard.mode !== 'ash' && t >= husk.ashAt) {
    wizard.mode = 'ash';
    wizard.group.visible = false;
    scatterAsh(t);
    logStep('the wizard is ash on the wind');
  }

  updateBlown(t, dt);
  updateWater(t);
  updatePlumes(t, dt);
}
