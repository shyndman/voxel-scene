/* ==========================================================================
   The moon's fragments.  When it bursts, its whole body comes apart: the
   crust flies fastest and the deep rock slowest, so the moon swells into a
   cloud of thousands of broken pieces and countless specks of dust too
   small to make out.  Pieces show grey outer crust and dark raw insides
   glowing molten along the breaks, cooling over minutes.  Each piece slows as
   it goes, so the debris settles into a field strewn across the sky that
   never clears.  A handful are flung our way and sweep past the asteroid,
   each bigger than the asteroid itself.  All of it in the far scene, at
   the moon's true scale.
   ========================================================================== */

const DEBRIS = {
  shapes: 3,                  // base rock shapes, each drawn as one instanced mesh
  perShape: 1400,
  cuts: 7,                    // planes each rock is broken along
  size: [0.015, 0.1],         // radius as a fraction of the moon's
  sizeBias: 2.5,              // higher keeps more of them small
  speed: 200,                 // world units per second at the burst, for the crust (≈370 km/s): deeper rock goes slower, so the moon swells apart over tens of seconds
  speedJitter: 0.35,          // each piece is this much faster or slower than its depth gives
  dust: 60000,                // specks too small to make out: the bulk of the moon, coming apart
  dustSize: 1.6,              // pixels
  dustColor: 0x8a8ea0,
  settle: 90,                 // seconds: each slows as it goes, travelling at most speed × settle
  spin: [0.02, 0.35],         // radians per second
  clearance: 6000,            // world units: no ordinary fragment passes nearer the asteroid than this
  rock: 0xa8b4d8,             // the moon's face
  inside: 0x4a3a34,
  molten: 0xff6a24,
  coolSeconds: 100,
  sunLight: 2.2,
  ambient: 0.35,
  // the ones that come for us: no bigger than the rest (radius up to size[1] of the moon's, 270), so at the burst
  // they are lost among them, and only swell as they close.  Closest approach and radius in world units,
  // seconds from the burst to passing.
  passers: [
    { miss: 800, radius: 270, arrival: 15 },
    { miss: 650, radius: 180, arrival: 19 },
    { miss: 1100, radius: 260, arrival: 22 },
    { miss: 550, radius: 130, arrival: 24 },
    { miss: 1400, radius: 270, arrival: 27 },
    { miss: 900, radius: 220, arrival: 30 },
  ],
};

const debris = {
  started: false,
  start: 0,
  heat: { value: 0 },
  travel: { value: 0 },       // travelled(age): how far each unit of starting speed has carried
  pieces: [],                 // { mesh, index | null, from, dir, speed, axis, spin, base, scale, passer | null }
  meshes: [],
};

/** A unit icosphere broken along random planes: the cut faces carry aHeat 1, the old crust 0. */
function rockGeometry(detail) {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const p = g.attributes.position;
  const heat = new Float32Array(p.count);
  const cuts = Array.from({ length: DEBRIS.cuts }, () => ({ n: new THREE.Vector3().randomDirection(), d: 0.35 + rnd() * 0.4 }));
  const v = new THREE.Vector3();

  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    for (const c of cuts) {
      const over = v.dot(c.n) - c.d;
      if (over <= 0) continue;
      v.addScaledVector(c.n, -over);
      heat[i] = 1;
    }
    p.setXYZ(i, v.x, v.y, v.z);
  }

  g.setAttribute('aHeat', new THREE.BufferAttribute(heat, 1));
  g.computeVertexNormals();
  return g;
}

/** Crust lit by the sun; the breaks dark inside and glowing as hot as the debris still is. */
function rockMaterial() {
  const material = new THREE.MeshLambertMaterial({ color: DEBRIS.rock, flatShading: true });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      uHeat: debris.heat, uInside: { value: new THREE.Color(DEBRIS.inside) }, uMolten: { value: new THREE.Color(DEBRIS.molten) },
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aHeat;\nvarying float vHeat;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvHeat = aHeat;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uHeat; uniform vec3 uInside; uniform vec3 uMolten;\nvarying float vHeat;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, uInside, vHeat);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += uMolten * vHeat * uHeat;');
  };
  return material;
}

function buildDebris() {
  const material = rockMaterial();

  for (let s = 0; s < DEBRIS.shapes; s++) {
    const mesh = new THREE.InstancedMesh(rockGeometry(1), material, DEBRIS.perShape);
    mesh.frustumCulled = false;                       // the pieces fly far past the base shape's bounds
    mesh.visible = false;
    farScene.add(mesh);
    debris.meshes.push(mesh);
    for (let i = 0; i < DEBRIS.perShape; i++) debris.pieces.push({ mesh, index: i, passer: null });
  }

  for (const passer of DEBRIS.passers) {
    const mesh = new THREE.Mesh(rockGeometry(3), material);
    mesh.visible = false;
    farScene.add(mesh);
    debris.meshes.push(mesh);
    debris.pieces.push({ mesh, index: null, passer, passed: false });
  }

  debris.dust = buildDust();
  farScene.add(debris.dust);

  debris.sun = new THREE.DirectionalLight(0xfff1d6, DEBRIS.sunLight);
  farScene.add(debris.sun, new THREE.AmbientLight(0x8d86a8, DEBRIS.ambient));

  logStep('debris ready: %d pieces, %d of them to pass close', DEBRIS.shapes * DEBRIS.perShape + DEBRIS.passers.length, DEBRIS.passers.length);
}

/** The specks: each flung from its depth like the pieces, moved in the shader by how far the debris has travelled. */
function buildDust() {
  const from = new Float32Array(DEBRIS.dust * 3);
  const velocity = new Float32Array(DEBRIS.dust * 3);
  const heat = new Float32Array(DEBRIS.dust);
  const speck = {};

  for (let i = 0; i < DEBRIS.dust; i++) {
    flingFromDepth(speck);
    from.set([speck.from.x, speck.from.y, speck.from.z], i * 3);
    velocity.set([speck.dir.x * speck.speed, speck.dir.y * speck.speed, speck.dir.z * speck.speed], i * 3);
    heat[i] = rnd();
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(from, 3));
  geometry.setAttribute('aVelocity', new THREE.BufferAttribute(velocity, 3));
  geometry.setAttribute('aHeat', new THREE.BufferAttribute(heat, 1));

  const dust = new THREE.Points(geometry, new THREE.ShaderMaterial({
    uniforms: {
      uTravel: debris.travel, uHeat: debris.heat,
      uColor: { value: new THREE.Color(DEBRIS.dustColor) }, uMolten: { value: new THREE.Color(DEBRIS.molten) },
    },
    vertexShader: `
      attribute vec3 aVelocity; attribute float aHeat;
      uniform float uTravel; uniform float uHeat;
      varying float vHeat;
      void main() {
        vHeat = aHeat * uHeat;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position + aVelocity * uTravel, 1.0);
        gl_PointSize = ${(DEBRIS.dustSize * renderer.getPixelRatio()).toFixed(2)};
      }`,
    fragmentShader: `
      uniform vec3 uColor; uniform vec3 uMolten; varying float vHeat;
      void main() {
        gl_FragColor = vec4(mix(uColor, uMolten, vHeat), 1.0);
        #include <colorspace_fragment>
      }`,
  }));
  dust.frustumCulled = false;                       // the specks move in the shader
  dust.visible = false;
  return dust;
}

function spinOf(piece) {
  piece.axis = new THREE.Vector3().randomDirection();
  piece.spin = (DEBRIS.spin[0] + rnd() * (DEBRIS.spin[1] - DEBRIS.spin[0])) * (rnd() < 0.5 ? -1 : 1);
  piece.base = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3().randomDirection(), rnd() * Math.PI * 2);
}

/** How far a piece has gone `age` seconds after the burst, for each unit of its starting speed. */
function travelled(age) {
  return DEBRIS.settle * (1 - Math.exp(-age / DEBRIS.settle));
}

/** Nearest the line from `from` along `dir` comes to the asteroid. */
function closestApproach(from, dir) {
  const ahead = Math.max(0, -from.dot(dir));
  return from.clone().addScaledVector(dir, ahead).length();
}

/** Anywhere in the moon's body, and how fast it leaves: the deeper it starts, the slower. */
function flingFromDepth(piece) {
  const depth = Math.cbrt(rnd());
  piece.dir = new THREE.Vector3().randomDirection();
  piece.from = piece.dir.clone().multiplyScalar(MOON_RADIUS * depth).add(MOON_FAR);
  piece.speed = DEBRIS.speed * depth * (1 + (rnd() * 2 - 1) * DEBRIS.speedJitter);
}

/** One ordinary piece, never close to us. */
function flingPiece(piece) {
  const size = MOON_RADIUS * (DEBRIS.size[0] + (DEBRIS.size[1] - DEBRIS.size[0]) * rnd() ** DEBRIS.sizeBias);
  piece.scale = new THREE.Vector3(0.7 + rnd() * 0.6, 0.7 + rnd() * 0.6, 0.7 + rnd() * 0.6).multiplyScalar(size);

  do flingFromDepth(piece);
  while (closestApproach(piece.from, piece.dir) < DEBRIS.clearance);
}

/** One of the few that come for us: off the near side, aimed to pass `miss` from the asteroid `arrival` seconds on. */
function aimPasser(piece) {
  const { miss, radius, arrival } = piece.passer;
  const side = new THREE.Vector3().randomDirection().projectOnPlane(ORBIT.toUs).normalize();
  if (side.y < 0) side.negate();                          // over our heads or alongside, never under the asteroid

  const pass = side.multiplyScalar(miss);
  piece.from = pass.clone().sub(MOON_FAR).setLength(MOON_RADIUS * 0.6).add(MOON_FAR);
  piece.dir = pass.clone().sub(piece.from).normalize();
  piece.speed = pass.distanceTo(piece.from) / travelled(arrival);
  piece.scale = new THREE.Vector3(1.2 + rnd() * 0.3, 0.8 + rnd() * 0.3, 1).multiplyScalar(radius);
}

function burstDebris(t) {
  debris.started = true;
  debris.start = t;

  for (const mesh of debris.meshes) mesh.visible = true;

  for (const piece of debris.pieces) {
    if (piece.passer) aimPasser(piece);
    else flingPiece(piece);
    spinOf(piece);
  }

  debris.dust.visible = true;
  logStep('the moon comes apart: %d pieces and %d specks of dust, the crust flying at %d a second', debris.pieces.length, DEBRIS.dust, DEBRIS.speed);
}

const debrisScratch = { at: new THREE.Vector3(), turn: new THREE.Quaternion(), matrix: new THREE.Matrix4() };

function updateDebris(t) {
  if (!debris.started) return;

  const age = t - debris.start;
  const travel = travelled(age);
  debris.travel.value = travel;
  debris.heat.value = Math.exp(-age / DEBRIS.coolSeconds);
  debris.sun.position.copy(daylight.sunAt);

  const { at, turn, matrix } = debrisScratch;
  for (const piece of debris.pieces) {
    at.copy(piece.from).addScaledVector(piece.dir, piece.speed * travel);
    turn.setFromAxisAngle(piece.axis, piece.spin * age).multiply(piece.base);

    if (piece.index === null) {
      piece.mesh.position.copy(at);
      piece.mesh.quaternion.copy(turn);
      piece.mesh.scale.copy(piece.scale);
    } else {
      piece.mesh.setMatrixAt(piece.index, matrix.compose(at, turn, piece.scale));
    }

    if (piece.passer && !piece.passed && at.dot(piece.dir) > 0) {
      piece.passed = true;
      logStep('a fragment %d across sweeps past, %d out', Math.round(piece.passer.radius * 2), Math.round(at.length()));
    }
  }

  for (const mesh of debris.meshes) if (mesh.isInstancedMesh) mesh.instanceMatrix.needsUpdate = true;
}
