/* ==========================================================================
   The moon's fate.  It is vast and far off, and looks no bigger than it
   ever did.  Late in the night the five spirit bombs strike it at once,
   ours on the near side and each neighbour's on the side facing him.
   Glowing seams spread out from the five strikes until they meet, and
   then it bursts: a flash, a ring, and the fragments and the blast take
   over (see debris.js and blast.js).
   ========================================================================== */

const MOON_FATE = {
  crackSeconds: 2.7,                // from the strike to the burst
  strikeJitter: 0.25,               // how far our strike lands from the centre of the near side
  hotSpot: 0.5,                     // radians across the glow round each strike
  crackSpread: 3.4,                 // radians the seams reach from a strike by the time it bursts
  molten: 0xff8a3a,
  flashColor: 0xf6ffe0,
  ringColor: 0x9dff7a,
  strikeFlash: 0.9,                 // a strike's flash, as a multiple of the moon's radius
  strikeSeconds: 3,
  burstColor: 0xfff2d8,
  burstRingColor: 0xffa860,
  burstFlash: 7,                    // the burst's flash, as a multiple of the moon's radius
  burstSeconds: 8,
};

/**
 * The moon's face, drawn in its shader: dark maria, a fine grain, and old
 * pits each with a dark floor and a bright rim, all kept low in contrast.
 * It is lit by the sun, so it shows a phase; it is seen through our air,
 * so it fades toward the sky's colour (more by day) with a soft edge and a
 * faint glow round it.  Those are what make it read as far away.
 */
const MOON_LOOK = {
  pits: 40,
  pitSize: [0.04, 0.2],             // radians across
  mariaDark: 0.26,                  // how much darker the maria are than the highlands
  pitFloor: 0.08,                   // how much darker a pit's floor is
  pitRim: 0.08,                     // how much brighter its rim
  grain: 0.06,                      // how much the fine grain varies the surface
  earthshine: 0.1,                  // the light its dark side keeps
  terminator: 0.25,                 // how soft the line between its lit and dark sides is
  haze: [0.22, 0.5],                // how far it fades toward the sky's colour: by night, by day
  limb: 0.18,                       // its edge fades out over this much of the turn away from us
  haloColor: 0x9fb0d8,
  haloSize: 3.4,                    // the glow round it, as a multiple of its radius
  haloOpacity: 0.16,
};

const moonOpacity = { value: 1 };   // the day cycle keeps it current
const MOON_RADIUS = moon.geometry.parameters.radius;

const moonFate = {
  stage: 'whole',                   // 'whole' | 'cracking' | 'gone'
  crackStart: 0,
  crack: { value: 0 },              // 0..1 from the strike to the burst
  sunDir: { value: new THREE.Vector3() },   // from the moon toward the sun
  haze: { value: MOON_LOOK.haze[0] },
  strikes: [],                      // unit directions from the moon's centre: ours first, then the neighbours'
  effects: [],                      // { flash, ring, start, seconds, size }
};

function buildMoonFate() {
  const jitter = new THREE.Vector3().randomDirection().multiplyScalar(MOON_FATE.strikeJitter);
  moonFate.strikes.push(MOON_FAR.clone().negate().normalize().add(jitter).normalize());
  for (const n of neighbours) moonFate.strikes.push(n.strike.clone().sub(MOON_FAR).normalize());

  moon.material = buildMoonMaterial();

  moonFate.halo = glowSprite(GLOW_TEXTURE, MOON_LOOK.haloColor);
  moonFate.halo.position.copy(MOON_FAR);
  moonFate.halo.scale.setScalar(MOON_RADIUS * MOON_LOOK.haloSize);
  farScene.add(moonFate.halo);

  logStep('the moon stands, %d across and %d out; %d bombs will strike it together',
    Math.round(MOON_RADIUS * 2), Math.round(MOON_FAR.length()), moonFate.strikes.length);
}

function buildMoonMaterial() {
  const pits = Array.from({ length: MOON_LOOK.pits }, () => {
    const at = new THREE.Vector3().randomDirection();
    return new THREE.Vector4(at.x, at.y, at.z, MOON_LOOK.pitSize[0] + rnd() * (MOON_LOOK.pitSize[1] - MOON_LOOK.pitSize[0]));
  });
  const strikes = moonFate.strikes.length;
  const skyHeight = MOON.clone().normalize().y;                // where the moon sits on the sky's gradient

  return new THREE.ShaderMaterial({
    transparent: true,
    uniforms: {
      uPits: { value: pits },
      uColor: { value: moon.material.color.clone() },
      uOpacity: moonOpacity,
      uCrack: moonFate.crack,
      uStrikes: { value: moonFate.strikes },
      uMolten: { value: new THREE.Color(MOON_FATE.molten) },
      uSunDir: moonFate.sunDir,
      uHaze: moonFate.haze,
      uSkyTop: sky.material.uniforms.top,
      uSkyMid: sky.material.uniforms.mid,
    },
    vertexShader: `
      varying vec3 vDir; varying float vFacing;
      void main() {
        vDir = normalize(position);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vFacing = dot(normalize(normalMatrix * normal), normalize(-mv.xyz));
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform vec3 uColor; uniform float uOpacity; uniform float uCrack; uniform vec3 uMolten;
      uniform vec3 uSunDir; uniform float uHaze; uniform vec3 uSkyTop; uniform vec3 uSkyMid;
      uniform vec4 uPits[${MOON_LOOK.pits}];
      uniform vec3 uStrikes[${strikes}];
      varying vec3 vDir; varying float vFacing;
      ${SIMPLEX_GLSL}

      vec3 moonFace(vec3 dir) {
        float maria = smoothstep(0.0, 0.5, snoise(dir * 1.4 + 3.0) * 0.65 + snoise(dir * 3.1 - 5.0) * 0.35);
        float grain = snoise(dir * 24.0) * 0.5 + 0.5;
        float shade = (1.0 - ${MOON_LOOK.mariaDark.toFixed(2)} * maria) * (1.0 - ${MOON_LOOK.grain.toFixed(2)} * grain);

        for (int i = 0; i < ${MOON_LOOK.pits}; i++) {
          float a = acos(clamp(dot(dir, uPits[i].xyz), -1.0, 1.0)) / uPits[i].w;   // 1.0 at the pit's rim
          if (a > 1.4) continue;
          shade *= 1.0 - ${MOON_LOOK.pitFloor.toFixed(2)} * (1.0 - smoothstep(0.5, 0.95, a));    // the floor
          shade *= 1.0 + ${MOON_LOOK.pitRim.toFixed(2)} * (1.0 - smoothstep(0.0, 0.35, abs(a - 1.0)));   // the rim
        }

        float sunlit = smoothstep(-${MOON_LOOK.terminator.toFixed(2)}, ${MOON_LOOK.terminator.toFixed(2)}, dot(dir, uSunDir));
        return uColor * shade * mix(${MOON_LOOK.earthshine.toFixed(2)}, 1.0, sunlit);
      }

      void main() {
        vec3 dir = normalize(vDir);                                 // per pixel: the sphere is too coarse to interpolate across
        vec3 air = mix(uSkyMid, uSkyTop, ${skyHeight.toFixed(3)});    // the sky's colour where the moon hangs
        vec3 color = mix(moonFace(dir), air, uHaze);

        float nearest = 3.1416;
        for (int i = 0; i < ${strikes}; i++) nearest = min(nearest, acos(clamp(dot(dir, uStrikes[i]), -1.0, 1.0)));

        float reach = uCrack * ${MOON_FATE.crackSpread.toFixed(2)};
        float spread = smoothstep(reach, reach - 0.3, nearest);   // the seams creep out from the strikes
        float seam = smoothstep(0.94, 0.99, 1.0 - abs(snoise(dir * 3.2))) + 0.6 * smoothstep(0.95, 0.995, 1.0 - abs(snoise(dir * 9.0 + 7.0)));
        float spot = smoothstep(${(MOON_FATE.hotSpot / 2).toFixed(3)}, 0.0, nearest) * step(0.0001, uCrack);

        color *= 1.0 - 0.5 * uCrack;                                // the face goes dark round the light breaking through
        color += uMolten * (seam * spread * 2.2 + spot * (1.0 + 2.0 * uCrack));
        float limb = smoothstep(0.0, ${MOON_LOOK.limb.toFixed(2)}, vFacing);
        gl_FragColor = vec4(color, max(uOpacity, step(0.0001, uCrack)) * limb);
        #include <colorspace_fragment>
      }`,
  });
}

function moonStanding() {
  return moonFate.stage === 'whole';
}

/** Where our bomb strikes, on the moon's true surface. */
function moonImpactPoint(out) {
  return out.copy(moonFate.strikes[0]).multiplyScalar(MOON_RADIUS).add(MOON_FAR);
}

/* ---- flashes and rings, at the moon's true scale --------------------------- */
function spawnFlash(at, t, size, seconds, flashColor, ringColor) {
  const flash = glowSprite(GLOW_TEXTURE, flashColor);
  const ring = glowSprite(RING_TEXTURE, ringColor);
  flash.position.copy(at);
  ring.position.copy(at);
  farScene.add(flash, ring);
  moonFate.effects.push({ flash, ring, start: t, seconds, size });
}

function updateFlashes(t) {
  for (let i = moonFate.effects.length - 1; i >= 0; i--) {
    const e = moonFate.effects[i];
    const f = (t - e.start) / e.seconds;

    if (f >= 1) {
      farScene.remove(e.flash, e.ring);
      moonFate.effects.splice(i, 1);
      continue;
    }

    e.flash.scale.setScalar(e.size * Math.min(1, f * 8));
    e.flash.material.opacity = 1 - f;
    e.ring.scale.setScalar(e.size * 1.8 * Math.sqrt(f));
    e.ring.material.opacity = (1 - f) * 0.8;
  }
}

/* ---- the strike, the seams, the burst -------------------------------------- */
function impactMoon(t) {
  moonFate.stage = 'cracking';
  moonFate.crackStart = t;

  for (const dir of moonFate.strikes) {
    const at = dir.clone().multiplyScalar(MOON_RADIUS).add(MOON_FAR);
    spawnFlash(at, t, MOON_RADIUS * MOON_FATE.strikeFlash, MOON_FATE.strikeSeconds, MOON_FATE.flashColor, MOON_FATE.ringColor);
  }
  logStep('all %d bombs strike the moon at once; seams of fire open across it', moonFate.strikes.length);
}

function burstMoon(t) {
  moonFate.stage = 'gone';
  moon.visible = moonFate.halo.visible = false;
  spawnFlash(MOON_FAR, t, MOON_RADIUS * MOON_FATE.burstFlash, MOON_FATE.burstSeconds, MOON_FATE.burstColor, MOON_FATE.burstRingColor);
  logStep('the moon bursts');

  burstDebris(t);
  startBlast(t);
}

function updateMoon(t) {
  updateFlashes(t);

  moonFate.sunDir.value.copy(sun.position).sub(MOON_FAR).normalize();
  moonFate.haze.value = MOON_LOOK.haze[0] + (MOON_LOOK.haze[1] - MOON_LOOK.haze[0]) * daylight.look.sunWeight;
  moonFate.halo.material.opacity = MOON_LOOK.haloOpacity * moonOpacity.value;
  if (moonFate.stage !== 'cracking') return;

  moonFate.crack.value = Math.min(1, (t - moonFate.crackStart) / MOON_FATE.crackSeconds);
  if (moonFate.crack.value >= 1) burstMoon(t);
}
