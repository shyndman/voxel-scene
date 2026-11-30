/* ==========================================================================
   Day, then night for good.  The phase counts up from the morning at
   DAY.length seconds per unit: noon at 0.25, evening at 0.5 (the scene's
   original dusk), deep night from 0.62, and it never comes round to dawn
   again.  The look of the sky, fog and lights is keyframed against phase
   and holds at deep night once it gets there.  The sun does not move: it
   hangs low on the horizon opposite the moon, in the blue by day and in
   the black after.  At nightfall the wizard lights the lamps.  The sea's
   glowing life brightens with the dark.
   ========================================================================== */

const DAY = {
  length: 200,            // seconds per unit of phase
  startPhase: 0.08,       // load in the morning, lamps already out
  castPhase: 0.47,        // the spirit bomb is thrown, then the lamps are lit
  nightPhase: 0.62,       // deep night: the look holds here from now on
  sunDistance: 380,       // where the sunlight comes from, for the shadows
  sunScale: 1000,         // the sun is truly this many times farther off, and bigger: well beyond the moon
  sunSize: 0.35,          // and smaller than it was, for being so far
  sunHeight: 0.14,        // its height on the far horizon, as the sine of its elevation
};

const tone = (hex) => new THREE.Color(hex);

/** The scene's look at each keyframe phase.  Evening (0.5) is the original dusk. */
const LOOKS = [
  { phase: 0.0,  skyTop: tone(0x1d2448), skyMid: tone(0x6a5a7e), skyLow: tone(0xe39a6a), fog: tone(0x7d6470), fogDensity: 0.0034,
    fillSky: tone(0x9a86b8), fillGround: tone(0x4a3a2c), fill: 0.7, ambient: 0.3, keyColor: tone(0xffc9a0), key: 1.3,
    sunWeight: 0.7, stars: 0.15, moon: 0.6, hearth: 0.3, exposure: 0.9, biolume: 0.2 },
  { phase: 0.1,  skyTop: tone(0x3a6fb8), skyMid: tone(0x86b2dc), skyLow: tone(0xd6e2ea), fog: tone(0x9fbdd2), fogDensity: 0.0028,
    fillSky: tone(0xbcd4ff), fillGround: tone(0x6a5a40), fill: 1.0, ambient: 0.45, keyColor: tone(0xfff1d6), key: 2.4,
    sunWeight: 1, stars: 0, moon: 0.6, hearth: 0.15, exposure: 0.95, biolume: 0 },
  { phase: 0.4,  skyTop: tone(0x3a6fb8), skyMid: tone(0x86b2dc), skyLow: tone(0xd6e2ea), fog: tone(0x9fbdd2), fogDensity: 0.0028,
    fillSky: tone(0xbcd4ff), fillGround: tone(0x6a5a40), fill: 1.0, ambient: 0.45, keyColor: tone(0xfff1d6), key: 2.4,
    sunWeight: 1, stars: 0, moon: 0.6, hearth: 0.15, exposure: 0.95, biolume: 0 },
  { phase: 0.5,  skyTop: tone(0x07060f), skyMid: tone(0x2b2340), skyLow: tone(0x77402f), fog: tone(AIR.fog), fogDensity: AIR.density,
    fillSky: tone(0x7d68a8), fillGround: tone(0x3a2c22), fill: 0.55, ambient: 0.3, keyColor: tone(0x9fb6ff), key: 1.35,
    sunWeight: 0, stars: 1, moon: 1, hearth: 0.4, exposure: 0.86, biolume: 0.45 },
  { phase: 0.62, skyTop: tone(0x020208), skyMid: tone(0x0b0d1c), skyLow: tone(0x1a1626), fog: tone(0x15121f), fogDensity: 0.0036,
    fillSky: tone(0x3c3a68), fillGround: tone(0x1e1812), fill: 0.32, ambient: 0.22, keyColor: tone(0x9fb6ff), key: 0.8,
    sunWeight: 0, stars: 1.2, moon: 1, hearth: 0.25, exposure: 0.82, biolume: 1 },
];

/** Blend the two keyframes around `phase` into `out`, easing between them. */
function sampleLook(phase, out) {
  let i = LOOKS.length - 1;
  while (LOOKS[i].phase > phase) i--;
  const a = LOOKS[i];
  const b = LOOKS[(i + 1) % LOOKS.length];
  const span = ((b.phase - a.phase + 1) % 1) || 1;
  const f = smoothstep01(((phase - a.phase + 1) % 1) / span);

  for (const k of Object.keys(a)) {
    if (k === 'phase') continue;
    if (a[k] instanceof THREE.Color) out[k].copy(a[k]).lerp(b[k], f);
    else out[k] = a[k] + (b[k] - a[k]) * f;
  }
  return out;
}

const sun = new THREE.Mesh(
  new THREE.SphereGeometry(14, 22, 18),
  new THREE.MeshBasicMaterial({ color: 0xffe8b0, fog: false })
);
// low on the far horizon, straight across the sky from the moon: it lights the moon full on
const SUN_AT = new THREE.Vector3(-MOON.x, 0, -MOON.z).normalize()
  .multiplyScalar(Math.sqrt(1 - DAY.sunHeight ** 2)).setY(DAY.sunHeight).multiplyScalar(DAY.sunDistance);
sun.scale.setScalar(DAY.sunScale * DAY.sunSize);
sun.position.copy(SUN_AT).multiplyScalar(DAY.sunScale);
farScene.add(sun);

const daylight = {
  phase: DAY.startPhase,
  look: sampleLook(DAY.startPhase, structuredLook()),
  sunAt: SUN_AT,
  keyAt: new THREE.Vector3(),
  lastPart: '',
};

function structuredLook() {
  const out = {};
  for (const [k, v] of Object.entries(LOOKS[0])) out[k] = v instanceof THREE.Color ? v.clone() : v;
  return out;
}

function partOfDay(phase) {
  if (phase < 0.45) return 'day';
  if (phase < 0.58) return 'evening';
  if (phase < DAY.nightPhase) return 'night';
  return 'deep night, for good';
}

/** Advance the phase; at nightfall the wizard throws the bomb or lights the lamps. */
function updateDaylight(t, wizard) {
  const previous = daylight.phase;
  daylight.phase = DAY.startPhase + t / DAY.length;
  const p = daylight.phase;

  if (wizard.mode !== 'ash' && previous < DAY.castPhase && p >= DAY.castPhase) nightfall(wizard, t);

  const part = partOfDay(p);
  if (part !== daylight.lastPart) {
    daylight.lastPart = part;
    logStep('%s (phase %s)', part, p.toFixed(2));
  }

  const look = sampleLook(Math.min(p, DAY.nightPhase), daylight.look);

  const u = sky.material.uniforms;
  u.top.value.copy(look.skyTop);
  u.mid.value.copy(look.skyMid);
  u.low.value.copy(look.skyLow);

  airFog.color.copy(look.fog);
  airFog.density = look.fogDensity;
  if (!submerged) {
    scene.fog.color.copy(airFog.color);
    scene.fog.density = airFog.density;
  }

  // the key light is the sun by day, and swings to the moon at night
  daylight.keyAt.copy(MOON).lerp(daylight.sunAt, look.sunWeight);
  skyLight.position.copy(daylight.keyAt);
  skyLight.color.copy(look.keyColor);
  skyLight.intensity = look.key;
  u.sunDir.value.copy(daylight.keyAt).normalize();

  skyFill.color.copy(look.fillSky);
  skyFill.groundColor.copy(look.fillGround);
  skyFill.intensity = look.fill;
  ambient.intensity = look.ambient;
  hearth.intensity = look.hearth;
  renderer.toneMappingExposure = look.exposure;

  stars.material.opacity = look.stars * (0.62 + 0.2 * Math.sin(t * 0.45));
  moonOpacity.value = look.moon;
  bioLevel.value = look.biolume;
}
