/* ==========================================================================
   The spirit bomb.  From the morning the wizard channels, and a ball of
   green energy gathers above the tower: streams of light spiral in from all
   round the asteroid, lightning crawls over its skin, and it swells until by
   dusk it is as big as the asteroid and the glare leaves nothing but the
   tower's silhouette.  At dusk he hurls it at the moon.  It leaves the
   near scene for the far one and truly flies there: up to speed in a few
   seconds, dwindling to a spark in the distance, and striking late in the
   night, at the same moment as the four neighbours' bombs (see neighbours.js).
   None of it is voxels: shader plasma, sprites, points and lines.
   ========================================================================== */

const SPIRIT = {
  chargeStart: 0.04,          // day phase: the lamps are out, he begins to channel
  impactPhase: 0.57,          // day phase: the blast reaches the moon
  minRadius: 0.25,            // world units: a fist-sized spark over the staff
  maxRadius: 86,              // world units: as big as the asteroid
  growth: 5,                  // radius follows charge to this power: barely there for half the day, then it balloons
  staffGap: 0.4,              // world units between the staff's orb and the spark's underside
  driftRadius: 14,            // world units of growth over which it moves from the staff to over the spire
  clearance: 6,               // world units between the spire's tip and the ball's underside
  pulseRate: 1.2,             // radians per second: one slow swell about every five seconds
  pulseDepth: 0.015,          // how far it swells, as a fraction of its radius
  pullFrom: 0.04,             // growth (0..1) at which streams and lightning first show: none while it is fist-sized
  pullFull: 0.3,              // growth at which they are at full strength
  glareFrom: 0.6,             // charge at which the glare starts to blind
  darken: 0.93,               // how far the glare pushes the scene's exposure down
  overlay: 0.55,              // the screen wash at full glare
  glareFade: 2.5,             // seconds for the glare to clear after the launch
  flashFade: 2.2,             // seconds for the launch flash to fade
  launchSeconds: 3,           // how long it takes to reach full speed once thrown
  light: 1.6,                 // the green light it throws on the world at full charge
  color: 0x6dff5a,
  core: 0xf2ffe4,
  glareSky: { top: 0xd9ffc8, mid: 0xeaffdc, low: 0xb8ff9a },
  streams: 1800,              // particles spiralling in while it charges
  streamShell: [100, 180],    // world radius they set out from
  streamPeriod: 5,            // seconds for one particle's trip in
  streamSize: 0.7,            // world units across
  bolts: 12,                  // lightning arcs crawling over its skin
  boltSegments: 10,
  boltEvery: 0.06,            // seconds between new lightning
  trail: 6,                   // ghost glows behind the blast in flight
  trailGap: 0.004,            // flight fraction between ghosts
};

const spirit = {
  state: 'idle',              // 'idle' | 'charging' | 'flying'
  charge: 0,
  radius: 0,
  centre: new THREE.Vector3(),
  launch: null,               // { t, phase, radius, from, to }
  flight: 0,                  // 0..1 of the way to the moon, while flying
  lampsLit: false,
};

/* ---- textures: soft radial glows drawn once on a canvas ----------------- */
function radialTexture(stops) {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d');
  const gradient = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [at, color] of stops) gradient.addColorStop(at, color);
  g.fillStyle = gradient;
  g.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(canvas);
}

const GLOW_TEXTURE = radialTexture([[0, 'rgba(255,255,255,1)'], [0.25, 'rgba(255,255,255,0.55)'], [0.6, 'rgba(255,255,255,0.12)'], [1, 'rgba(255,255,255,0)']]);
const RING_TEXTURE = radialTexture([[0, 'rgba(255,255,255,0)'], [0.72, 'rgba(255,255,255,0)'], [0.86, 'rgba(255,255,255,1)'], [1, 'rgba(255,255,255,0)']]);

/** An additive, camera-facing glow that ignores exposure, so the glare cannot dim it. */
function glowSprite(texture, color) {
  return new THREE.Sprite(new THREE.SpriteMaterial({
    map: texture, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
  }));
}

/* ---- the ball: churning plasma, white-hot inside, rim-lit at its edge ----- */
const SIMPLEX_GLSL = `
vec4 permute(vec4 x) { return mod(((x * 34.0) + 1.0) * x, 289.0); }
vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }
float snoise(vec3 v) {
  const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + 2.0 * C.xxx;
  vec3 x3 = x0 - 1.0 + 3.0 * C.xxx;
  i = mod(i, 289.0);
  vec4 p = permute(permute(permute(i.z + vec4(0.0, i1.z, i2.z, 1.0)) + i.y + vec4(0.0, i1.y, i2.y, 1.0)) + i.x + vec4(0.0, i1.x, i2.x, 1.0));
  float n_ = 1.0 / 7.0;
  vec3 ns = n_ * D.wyz - D.xzx;
  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);
  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0) * 2.0 + 1.0;
  vec4 s1 = floor(b1) * 2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);
  vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
  vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
  m = m * m;
  return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}`;

function buildBall() {
  return new THREE.Mesh(
    new THREE.SphereGeometry(1, 64, 48),
    new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uTime: shaderTime, uColor: { value: new THREE.Color(SPIRIT.color) }, uCore: { value: new THREE.Color(SPIRIT.core) } },
      vertexShader: `
        varying vec3 vDir; varying vec3 vNormal; varying vec3 vView;
        void main() {
          vDir = position;
          vNormal = normalize(normalMatrix * normal);
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vView = -mv.xyz;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        uniform float uTime; uniform vec3 uColor; uniform vec3 uCore;
        varying vec3 vDir; varying vec3 vNormal; varying vec3 vView;
        ${SIMPLEX_GLSL}
        void main() {
          float facing = abs(dot(normalize(vNormal), normalize(vView)));
          float rim = pow(1.0 - facing, 2.0);
          float heart = pow(facing, 3.0);
          float churn = snoise(vDir * 2.2 + vec3(0.0, uTime * 0.6, 0.0)) * 0.6 + snoise(vDir * 5.0 - uTime * 0.9) * 0.4;
          float plasma = smoothstep(-0.2, 0.8, churn);
          vec3 color = mix(uColor * (0.5 + 0.9 * plasma), uCore, heart * 0.8) + uColor * rim * 1.4;
          gl_FragColor = vec4(color, clamp(0.35 + rim + plasma * 0.35, 0.0, 1.0));
        }`,
    })
  );
}

/** Lightning arcs in the ball's unit space, re-struck every few frames. */
function buildBolts() {
  const positions = new Float32Array(SPIRIT.bolts * SPIRIT.boltSegments * 2 * 3);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const bolts = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({
    color: SPIRIT.core, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
  }));
  bolts.frustumCulled = false;
  return bolts;
}

function strikeBolts(bolts) {
  const p = bolts.geometry.attributes.position.array;
  const dir = new THREE.Vector3();
  const kink = new THREE.Vector3();
  let o = 0;

  for (let b = 0; b < SPIRIT.bolts; b++) {
    dir.randomDirection();
    let at = dir.clone().multiplyScalar(1.02);
    for (let s = 0; s < SPIRIT.boltSegments; s++) {
      p.set([at.x, at.y, at.z], o);
      dir.add(kink.randomDirection().multiplyScalar(0.22)).normalize();
      at = dir.clone().multiplyScalar(1.01 + Math.random() * 0.08);
      p.set([at.x, at.y, at.z], o + 3);
      o += 6;
    }
  }
  bolts.geometry.attributes.position.needsUpdate = true;
}

/* ---- the streams: points spiralling in from all round the asteroid ------ */
function buildStreams() {
  const starts = new Float32Array(SPIRIT.streams * 3);
  const seeds = new Float32Array(SPIRIT.streams);
  const dir = new THREE.Vector3();

  for (let i = 0; i < SPIRIT.streams; i++) {
    dir.randomDirection();
    const r = SPIRIT.streamShell[0] + rnd() * (SPIRIT.streamShell[1] - SPIRIT.streamShell[0]);
    starts.set([dir.x * r, dir.y * r * 0.7, dir.z * r], i * 3);
    seeds[i] = rnd();
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(starts, 3));
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));

  const uniforms = {
    uTime: shaderTime, uCharge: { value: 0 }, uTarget: { value: new THREE.Vector3() }, uRadius: { value: 1 },
    uViewport: { value: renderer.getDrawingBufferSize(new THREE.Vector2()).y }, uColor: { value: new THREE.Color(SPIRIT.color) },
  };
  const points = new THREE.Points(geometry, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms,
    vertexShader: `
      attribute float aSeed;
      uniform float uTime; uniform float uCharge; uniform vec3 uTarget; uniform float uRadius; uniform float uViewport;
      varying float vAlpha;
      void main() {
        float life = fract(uTime / ${SPIRIT.streamPeriod.toFixed(1)} + aSeed);
        vec3 path = uTarget - position;
        vec3 axis = normalize(path);
        vec3 u = normalize(cross(axis, abs(axis.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
        vec3 v = cross(axis, u);
        float swirl = 24.0 * (1.0 - life);
        float turn = life * 12.0 + aSeed * 6.283;
        vec3 p = position + path * pow(life, 1.6) + (u * cos(turn) + v * sin(turn)) * swirl;
        float inside = smoothstep(uRadius * 1.1, uRadius * 0.7, distance(p, uTarget));
        vAlpha = uCharge * smoothstep(0.0, 0.1, life) * (1.0 - inside);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = max(1.5, ${SPIRIT.streamSize.toFixed(2)} * projectionMatrix[1][1] * 0.5 * uViewport / -mv.z);
      }`,
    fragmentShader: `
      uniform vec3 uColor; varying float vAlpha;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        gl_FragColor = vec4(mix(vec3(1.0), uColor, d * 2.0), vAlpha * smoothstep(0.5, 0.0, d));
      }`,
  }));
  points.frustumCulled = false;                     // they move in the shader
  return { points, uniforms };
}

/* ---- assembly -------------------------------------------------------------- */
const ENERGY_ORDER = 1;   // drawn after the near scene's other transparents, so the blast lights over them

function buildSpiritBomb() {
  const group = new THREE.Group();
  const ball = buildBall();
  const halo = glowSprite(GLOW_TEXTURE, SPIRIT.color);
  halo.scale.setScalar(3.2);
  const bolts = buildBolts();
  group.add(ball, halo, bolts);
  for (const part of [ball, halo, bolts]) part.renderOrder = ENERGY_ORDER;
  group.visible = false;
  scene.add(group);

  const streams = buildStreams();
  scene.add(streams.points);

  const trail = Array.from({ length: SPIRIT.trail }, () => {
    const ghost = glowSprite(GLOW_TEXTURE, SPIRIT.color);
    ghost.renderOrder = ENERGY_ORDER;
    ghost.visible = false;
    farScene.add(ghost);                            // it only shows in flight, out where the bomb is
    return ghost;
  });

  const shockwave = glowSprite(RING_TEXTURE, SPIRIT.core);
  shockwave.visible = false;
  scene.add(shockwave);

  const light = new THREE.DirectionalLight(SPIRIT.color, 0);
  light.position.set(0, 200, 0);
  scene.add(light);

  Object.assign(spirit, {
    group, ball, bolts, streams, trail, shockwave, light,
    overlay: document.getElementById('glare'), nextBolt: 0,
  });
  logStep('spirit bomb ready: grows to %d across, charging from phase %s, striking at %s',
    SPIRIT.maxRadius * 2, SPIRIT.chargeStart, SPIRIT.impactPhase);
}

/** Dusk, when the day's events reach it: throw the bomb if one is gathered, then light the lamps; otherwise just light them. */
function nightfall(wizard, t) {
  beginGesture(wizard, spirit.state === 'charging' ? 'unleash' : 'cast', t);
}

/** The spell leaves the staff: the gathered ball sets off for the moon. */
function unleashSpiritBomb(t) {
  spirit.state = 'flying';
  spirit.lampsLit = false;
  spirit.launch = {
    t, phase: daylight.phase, radius: spirit.radius,
    seconds: (SPIRIT.impactPhase - daylight.phase) * DAY.length,
    from: spirit.centre.clone(), to: moonImpactPoint(new THREE.Vector3()),
  };
  farScene.add(spirit.group);                        // from here on it is out in space, at the moon's scale
  spirit.shockwave.position.copy(spirit.centre);
  logStep('the spirit bomb is loosed: %s across, %s to the moon',
    (spirit.radius * 2).toFixed(0), spirit.launch.from.distanceTo(spirit.launch.to).toFixed(0));
}

/** How much the bomb has gathered at this point of the day, 0..1. */
function chargeAt(phase) {
  return Math.min(1, Math.max(0, (phase - SPIRIT.chargeStart) / (DAY.castPhase - SPIRIT.chargeStart)));
}

function updateSpiritBomb(wizard, t, dt) {
  const phase = daylight.phase;

  if (spirit.state === 'idle' && moonStanding() && phase >= SPIRIT.chargeStart && phase < DAY.castPhase && wizard.mode !== 'gesturing') {
    spirit.state = 'charging';
    beginChanneling(wizard);
    logStep('the spirit bomb begins to gather (phase %s)', phase.toFixed(2));
  }

  let glare = 0;
  if (spirit.state === 'charging') glare = updateCharging(wizard, t, phase);
  else if (spirit.state === 'flying') glare = updateFlight(wizard, t, phase);

  spirit.group.visible = spirit.state !== 'idle';
  spirit.streams.points.visible = spirit.state === 'charging' && spirit.streams.uniforms.uCharge.value > 0;
  applyGlare(glare, t);
  updateShockwave(t);

  if (spirit.state !== 'idle' && t >= spirit.nextBolt) {
    strikeBolts(spirit.bolts);
    spirit.nextBolt = t + SPIRIT.boltEvery;
  }
}

const chargeScratch = { above: new THREE.Vector3() };

/**
 * Swell from a fist-sized spark over the wizard's staff to a ball the size of
 * the asteroid over the tower: it rises first, then drifts in over the spire
 * as it grows.  Returns how blinding it is.
 */
function updateCharging(wizard, t, phase) {
  spirit.charge = chargeAt(phase);
  const grown = spirit.charge ** SPIRIT.growth;
  spirit.radius = SPIRIT.minRadius + (SPIRIT.maxRadius - SPIRIT.minRadius) * grown;

  const above = wizard.orb.getWorldPosition(chargeScratch.above);
  above.y += SPIRIT.minRadius + SPIRIT.staffGap;
  const towerY = SPIRE_TOP * VOXEL + SPIRIT.clearance + spirit.radius;
  const drift = smoothstep01((spirit.radius - SPIRIT.minRadius) / SPIRIT.driftRadius);
  spirit.centre.set(above.x * (1 - drift ** 2), above.y + (towerY - above.y) * Math.sqrt(drift), above.z * (1 - drift ** 2));

  spirit.group.position.copy(spirit.centre);
  spirit.group.scale.setScalar(spirit.radius * (1 + SPIRIT.pulseDepth * Math.sin(t * SPIRIT.pulseRate)));   // it breathes with what it holds

  const pull = smoothstep01((grown - SPIRIT.pullFrom) / (SPIRIT.pullFull - SPIRIT.pullFrom));
  spirit.bolts.material.opacity = pull * (0.6 + 0.4 * Math.random());
  spirit.light.intensity = SPIRIT.light * grown;

  const s = spirit.streams.uniforms;
  s.uCharge.value = pull;
  s.uTarget.value.copy(spirit.centre);
  s.uRadius.value = spirit.radius;

  return smoothstep01((spirit.charge - SPIRIT.glareFrom) / (1 - SPIRIT.glareFrom));
}

/** Distance covered `s` seconds after the throw, per unit of full speed: it gets up to speed over SPIRIT.launchSeconds. */
function launchRun(s) {
  return s - SPIRIT.launchSeconds * (1 - Math.exp(-s / SPIRIT.launchSeconds));
}

/** Where the blast truly is at flight fraction f: up to speed, then straight on at a steady pace to the moon. */
function flightAt(f, out) {
  const L = spirit.launch;
  return out.lerpVectors(L.from, L.to, launchRun(f * L.seconds) / launchRun(L.seconds));
}

/** Recede toward the moon all night; returns the glare still clearing from the launch. */
function updateFlight(wizard, t, phase) {
  const L = spirit.launch;
  const f = Math.min(1, (phase - L.phase) / (SPIRIT.impactPhase - L.phase));
  const since = t - L.t;
  spirit.flight = f;

  flightAt(f, spirit.group.position);
  spirit.group.scale.setScalar(L.radius);             // it stays its size; the distance shrinks it
  spirit.bolts.material.opacity = 0.5 * Math.random();
  spirit.light.intensity = SPIRIT.light * Math.max(0, 1 - since / SPIRIT.glareFade);

  spirit.trail.forEach((ghost, i) => {
    const back = f - (i + 1) * SPIRIT.trailGap;
    ghost.visible = back > 0;
    if (!ghost.visible) return;
    flightAt(back, ghost.position);
    ghost.scale.setScalar(L.radius * 2.6);
    ghost.material.opacity = 0.5 * (1 - i / SPIRIT.trail);
  });

  if (!spirit.lampsLit && since > SPIRIT.glareFade && wizard.mode !== 'gesturing') {
    spirit.lampsLit = true;
    beginGesture(wizard, 'cast', t);
  }

  if (f >= 1) {
    spirit.state = 'idle';
    for (const ghost of spirit.trail) ghost.visible = false;
    logStep('the spirit bomb strikes the moon');
    impactMoon(t);
  }

  return Math.max(0, 1 - since / SPIRIT.glareFade);
}

const glareSky = {
  top: new THREE.Color(SPIRIT.glareSky.top), mid: new THREE.Color(SPIRIT.glareSky.mid), low: new THREE.Color(SPIRIT.glareSky.low),
};

/** Wash the sky toward the glare and push the exposure down, so all that stands in front goes dark. */
function applyGlare(glare, t) {
  const flash = spirit.launch ? Math.exp(-(t - spirit.launch.t) / SPIRIT.flashFade * 3) : 0;
  const wash = Math.min(1, Math.max(glare, flash));

  const u = sky.material.uniforms;
  u.top.value.lerp(glareSky.top, wash);
  u.mid.value.lerp(glareSky.mid, wash);
  u.low.value.lerp(glareSky.low, wash);
  stars.material.opacity *= 1 - wash;
  renderer.toneMappingExposure *= 1 - SPIRIT.darken * wash;
  spirit.overlay.style.opacity = (SPIRIT.overlay * glare + (1 - SPIRIT.overlay) * flash).toFixed(3);
}

/** A ring of light thrown off the ball at the moment of the launch. */
function updateShockwave(t) {
  const since = spirit.launch ? t - spirit.launch.t : Infinity;
  spirit.shockwave.visible = since < SPIRIT.flashFade;
  if (!spirit.shockwave.visible) return;

  const f = since / SPIRIT.flashFade;
  spirit.shockwave.scale.setScalar(spirit.launch.radius * (2 + 6 * f));
  spirit.shockwave.material.opacity = 1 - f;
}

function resizeSpiritBomb() {
  spirit.streams.uniforms.uViewport.value = renderer.getDrawingBufferSize(new THREE.Vector2()).y;
}
