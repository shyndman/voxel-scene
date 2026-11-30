/* ==========================================================================
   The blast.  The burst's light reaches us at once: a flash.  The blast
   itself comes after, a shell of fire swelling out of where the moon was,
   slower than the fragments that run ahead of it.  It fills more and more
   of the sky until it breaks over the asteroid, turns the sky to fire and
   sets the world burning (see husk.js).  It thins as it moves on, leaving
   the sky smoke-brown for good.
   ========================================================================== */

const BLAST = {
  arrival: 25,                // seconds from the burst until the front reaches the asteroid
  linger: 17,                 // seconds for the fire round us to thin after the front passes
  flashSeconds: 2.5,          // the burst's light, fading
  flashOverlay: 0.45,
  stormOverlay: 0.8,
  approachGlow: 0.5,          // how far the sky has turned by the moment the front arrives
  fire: 0xff6a1a,
  core: 0xffc890,
  deep: 0x8a200a,
  stormSky: { top: 0xff8a40, mid: 0xffb870, low: 0xffe0b0 },
  ashSky: { top: 0x24191a, mid: 0x5a3a2c, low: 0x8a5a3c },
  ash: 0.55,                  // how far the sky stays smoke-brown, for good
  ashFog: 0x3a2a24,
  ashFogDensity: 1.8,         // the haze thickens by this much
  ashStars: 0.35,             // the stars that still show through the smoke
  keyColor: 0xff8a4a,
  key: 4,                     // extra key light while the fire passes
};

const blast = {
  started: false,
  start: 0,
  arrived: false,
};

function buildBlast() {
  const uniforms = {
    uTime: shaderTime, uFade: { value: 1 },
    uFire: { value: new THREE.Color(BLAST.fire) }, uCore: { value: new THREE.Color(BLAST.core) }, uDeep: { value: new THREE.Color(BLAST.deep) },
  };
  const shell = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 48), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms,
    vertexShader: `
      varying vec3 vDir; varying vec3 vNormal; varying vec3 vWorld;
      void main() {
        vDir = position;
        vNormal = normalize(mat3(modelMatrix) * normal);
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorld = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: `
      uniform float uTime; uniform float uFade; uniform vec3 uFire; uniform vec3 uCore; uniform vec3 uDeep;
      varying vec3 vDir; varying vec3 vNormal; varying vec3 vWorld;
      ${SIMPLEX_GLSL}
      void main() {
        float facing = abs(dot(normalize(vNormal), normalize(cameraPosition - vWorld)));
        float edge = pow(1.0 - facing, 2.0);
        float billow = snoise(vDir * 5.0 + uTime * 0.08) * 0.5 + 0.5;
        float lick = snoise(vDir * 17.0 - uTime * 0.25) * 0.5 + 0.5;
        float glow = (0.1 + 0.9 * edge) * (0.4 + 0.6 * billow) * (0.7 + 0.3 * lick);
        vec3 color = mix(mix(uDeep, uFire, billow), uCore, edge * 0.6);
        gl_FragColor = vec4(color, glow * uFade);
        #include <colorspace_fragment>
      }`,
  }));
  shell.position.copy(MOON_FAR);
  shell.frustumCulled = false;
  shell.visible = false;
  farScene.add(shell);

  Object.assign(blast, { shell, uniforms, overlay: document.getElementById('blastGlare') });
  logStep('blast ready: it will reach us %ds after the burst', BLAST.arrival);
}

function startBlast(t) {
  blast.started = true;
  blast.start = t;
  blast.shell.visible = true;
  logStep('the blast front sets out from where the moon was: %ds out to us', BLAST.arrival);
}

/** Swell the shell outward at its steady pace; break over the asteroid when it gets here. */
function updateBlast(t) {
  if (!blast.started) return;

  const age = t - blast.start;
  const distance = MOON_FAR.length();
  blast.shell.scale.setScalar(MOON_RADIUS + (distance - MOON_RADIUS) * age / BLAST.arrival);

  const after = Math.max(0, age - BLAST.arrival);
  blast.uniforms.uFade.value = Math.exp(-after / BLAST.linger);
  blast.shell.visible = blast.uniforms.uFade.value > 0.01;

  if (!blast.arrived && age >= BLAST.arrival) {
    blast.arrived = true;
    logStep('the blast front breaks over the asteroid');
    beginHusk(t);
  }
}

const blastLook = {
  stormSky: Object.fromEntries(Object.entries(BLAST.stormSky).map(([k, v]) => [k, new THREE.Color(v)])),
  ashSky: Object.fromEntries(Object.entries(BLAST.ashSky).map(([k, v]) => [k, new THREE.Color(v)])),
  ashFog: new THREE.Color(BLAST.ashFog),
  key: new THREE.Color(BLAST.keyColor),
};

/** After the day cycle has set the scene's look: the burst's flash, the fire's approach and passing, and the smoke for ever after. */
function applyBlastLook(t) {
  if (!blast.started) return;

  const age = t - blast.start;
  const flash = Math.exp(-age / BLAST.flashSeconds * 3);
  const approach = BLAST.approachGlow * smoothstep01((age / BLAST.arrival - 0.75) / 0.25);
  const storm = age < BLAST.arrival ? 0 : Math.exp(-(age - BLAST.arrival) / BLAST.linger);
  const wash = Math.max(approach, storm);
  const ruin = BLAST.ash * smoothstep01((age - BLAST.arrival) / BLAST.linger);

  const u = sky.material.uniforms;
  for (const k of ['top', 'mid', 'low']) u[k].value.lerp(blastLook.stormSky[k], wash).lerp(blastLook.ashSky[k], ruin);

  airFog.color.lerp(blastLook.ashFog, ruin);
  airFog.density *= 1 + (BLAST.ashFogDensity - 1) * ruin;
  if (!submerged) {
    scene.fog.color.copy(airFog.color);
    scene.fog.density = airFog.density;
  }

  skyLight.color.lerp(blastLook.key, wash);
  skyLight.intensity += BLAST.key * wash;
  stars.material.opacity *= 1 - (1 - BLAST.ashStars) * ruin / BLAST.ash;

  blast.overlay.style.opacity = Math.max(BLAST.flashOverlay * flash, BLAST.stormOverlay * storm).toFixed(3);
}
