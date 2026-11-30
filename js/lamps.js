/* ==========================================================================
   Lamps.  Every window, lamp, fire and lantern is a light source with a
   level from 0 (dark) to 1 (lit).  The level dims its glowing voxels and
   scales its point lights.  Levels ease toward a target; the wizard raises
   targets one source at a time, the blast drops them all.
   ========================================================================== */

const LAMPS = {
  staticLimit: 64,       // the glow shader's level array holds this many voxel sources
  darkGlass: 0.12,       // unlit glass keeps this much of its colour
  igniteRate: 2.5,       // level per second while catching
};

const lampSources = [];  // { id, glowing, at(out), level, target, rate, apply(level) | null }
const lampLights = [];   // { light, source, base(t) }
const glowLevels = { value: new Float32Array(LAMPS.staticLimit) };

/** One source per group of glow voxels, placed at the group's centre. */
function registerGlowSources() {
  if (glowSourceCount > LAMPS.staticLimit) {
    throw new Error(`${glowSourceCount} glow sources, but the glow shader holds ${LAMPS.staticLimit}`);
  }

  const sums = Array.from({ length: glowSourceCount }, () => new THREE.Vector4());
  for (const v of glowVoxels) sums[v.source].add(new THREE.Vector4(v.x, v.y, v.z, 1));

  for (const s of sums) {
    const centre = new THREE.Vector3(s.x / s.w, s.y / s.w, s.z / s.w).multiplyScalar(VOXEL);
    lampSources.push({
      id: lampSources.length, glowing: true, at: (out) => out.copy(centre),
      level: 0, target: 0, rate: LAMPS.igniteRate, apply: null,
    });
  }
  logStep('lamps: %d glowing sources registered', sums.length);
}

/** A source that moves (a lantern on a boat, a lantern in the sky) and shows its level itself. */
function addMovingSource(object, apply) {
  const source = {
    id: lampSources.length, glowing: false, at: (out) => object.getWorldPosition(out),
    level: 0, target: 0, rate: LAMPS.igniteRate, apply,
  };
  lampSources.push(source);
  return source;
}

const lampScratch = new THREE.Vector3();

function nearestGlowSource(position) {
  let best = null, bestDistance = Infinity;
  for (const s of lampSources) {
    if (!s.glowing) continue;
    const d = s.at(lampScratch).distanceTo(position);
    if (d < bestDistance) { best = s; bestDistance = d; }
  }
  return best;
}

/** A point light that is lit only as far as its source is; `base` gives its lit intensity over time. */
function addLampLight(light, base, source = nearestGlowSource(light.getWorldPosition(new THREE.Vector3()))) {
  lampLights.push({ light, source, base });
}

/** Dim glass by its source's level (core), or fade a halo out entirely. */
function glowLevelMaterial(material, halo) {
  const dark = LAMPS.darkGlass.toFixed(3);
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uGlowLevels = glowLevels;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float aSource;
        uniform float uGlowLevels[${LAMPS.staticLimit}];
        varying float vGlowLevel;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vGlowLevel = uGlowLevels[int(aSource + 0.5)];`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vGlowLevel;')
      .replace('#include <color_fragment>', halo
        ? '#include <color_fragment>\ndiffuseColor.a *= vGlowLevel;'
        : `#include <color_fragment>\ndiffuseColor.rgb *= mix(${dark}, 1.0, vGlowLevel);`);
  };
  return material;
}

function updateLamps(t, dt) {
  for (const s of lampSources) {
    const step = s.rate * dt;
    s.level = s.level < s.target ? Math.min(s.target, s.level + step) : Math.max(s.target, s.level - step);
    if (s.glowing) glowLevels.value[s.id] = s.level;
    else s.apply(s.level);
  }
  for (const l of lampLights) l.light.intensity = l.base(t) * l.source.level;
}

/** Light a source: it catches and brightens over a fraction of a second. */
function igniteSource(source) {
  source.target = 1;
  source.rate = LAMPS.igniteRate;
}

/** Put every source out together, each fading over `seconds`. */
function snuffAll(seconds) {
  for (const s of lampSources) {
    s.target = 0;
    s.rate = 1 / seconds;
  }
  logStep('the spell is lifted: %d lamps going out over %ss', lampSources.length, seconds);
}
