/* ==========================================================================
   Renderer, camera and controls, sky, lights, and the underwater look.
   The frame is drawn in two passes.  The far scene holds what lies out in
   space at its true scale (the sky, the moon tens of thousands of times the
   asteroid's size, its fragments, the neighbours' worlds), seen through a
   camera with a vast depth range.  Then the depth is cleared and the near
   scene, the asteroid and everything on it, is drawn over it.
   ========================================================================== */

const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.86;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.autoClear = false;                 // renderFrame clears once, then draws the far scene and the near one over it

const scene = new THREE.Scene();
const AIR = { fog: 0x402c3e, density: 0.0036 };
const UNDERWATER = { fog: 0x0b3442, density: 0.05 };
scene.fog = new THREE.FogExp2(AIR.fog, AIR.density);

const camera = new THREE.PerspectiveCamera(52, innerWidth / innerHeight, 0.2, 900);
const HOME = new THREE.Vector3(46, 34, 52);
const HOME_TARGET = new THREE.Vector3(0, 20, 0);
camera.position.copy(HOME);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.rotateSpeed = 0.75;
controls.zoomSpeed = 0.9;
controls.panSpeed = 0.8;
controls.screenSpacePanning = true;
controls.zoomToCursor = true;               // scroll heads where the pointer is, instead of crawling toward a fixed target
controls.minDistance = 2;                   // close enough to follow a school of fish
controls.maxDistance = 150;
controls.maxPolarAngle = Math.PI - 0.05;    // free to swing under the target, and under the sea
controls.target.copy(HOME_TARGET);
controls.update();

/* ---- the far scene: space at its true scale ------------------------------ */
const FAR = {
  near: 50,                 // world units: nothing out there comes closer than this
  far: 2e6,
  skyScale: 4000,           // the sky dome and stars sit behind everything, the sun included
};
const farScene = new THREE.Scene();
const farCamera = new THREE.PerspectiveCamera(camera.fov, camera.aspect, FAR.near, FAR.far);

/** Where the moon appears: its bearing, and how big it looks at this distance (the moonlight comes from here). */
const MOON = new THREE.Vector3(-134, 19, -77);               // 7° up, left of the tower from the opening view
const MOON_APPARENT_RADIUS = 10;
const MOON_SCALE = 270;                                       // the moon is truly this many times farther off, and bigger
const MOON_FAR = MOON.clone().multiplyScalar(MOON_SCALE);     // its true centre, in the far scene

// dusk dome: indigo zenith into a burnt horizon behind the spire
const sky = new THREE.Mesh(
  new THREE.SphereGeometry(420, 32, 20),
  new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      top: { value: new THREE.Color(0x07060f) },
      mid: { value: new THREE.Color(0x2b2340) },
      low: { value: new THREE.Color(0x77402f) },
      sunDir: { value: MOON.clone().normalize() },
    },
    vertexShader: `varying float h; varying vec3 dir;
      void main(){ dir = normalize(position); h = dir.y;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `uniform vec3 top; uniform vec3 mid; uniform vec3 low;
      uniform vec3 sunDir; varying float h; varying vec3 dir;
      void main(){ float t = clamp(h*0.5+0.5, 0.0, 1.0);
        vec3 c = t < 0.5 ? mix(low, mid, t*2.0) : mix(mid, top, (t-0.5)*2.0);
        float d = max(dot(dir, normalize(sunDir)), 0.0);
        c += low * pow(d, 3.0) * 0.30 * pow(1.0 - t, 2.0);
        gl_FragColor = vec4(c, 1.0); }`,
  })
);
sky.frustumCulled = false;
sky.scale.setScalar(FAR.skyScale);
farScene.add(sky);

const stars = new THREE.Points(
  (() => {
    const n = 1400, p = new Float32Array(n * 3);
    const r = mulberry32(0x57A5);
    for (let i = 0; i < n; i++) {
      const a = r() * Math.PI * 2, b = Math.acos(1 - r() * 1.15), d = 330;
      p[i * 3] = Math.cos(a) * Math.sin(b) * d;
      p[i * 3 + 1] = Math.cos(b) * d * 0.95 + 40;
      p[i * 3 + 2] = Math.sin(a) * Math.sin(b) * d;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    return g;
  })(),
  new THREE.PointsMaterial({ color: 0xd8dcff, size: 1.7, sizeAttenuation: false, transparent: true, opacity: 0.8, fog: false, depthWrite: false })
);
stars.frustumCulled = false;
stars.scale.setScalar(FAR.skyScale);
farScene.add(stars);

const moon = new THREE.Mesh(
  new THREE.SphereGeometry(MOON_APPARENT_RADIUS * MOON_SCALE, 22, 18),
  new THREE.MeshBasicMaterial({ color: 0xa8b4d8, fog: false, transparent: true })
);
moon.position.copy(MOON_FAR);
farScene.add(moon);

// the shadow-casting light: the moon by night, the sun by day
const skyLight = new THREE.DirectionalLight(0x9fb6ff, 1.35);
skyLight.position.copy(MOON);
skyLight.target.position.set(0, 18, 0);
skyLight.castShadow = true;
skyLight.shadow.mapSize.set(2048, 2048);
skyLight.shadow.camera.near = 20;
skyLight.shadow.camera.far = 340;
skyLight.shadow.camera.left = -62;
skyLight.shadow.camera.right = 62;
skyLight.shadow.camera.top = 70;
skyLight.shadow.camera.bottom = -22;
skyLight.shadow.bias = -0.0007;
skyLight.shadow.normalBias = 0.35;
scene.add(skyLight, skyLight.target);

const skyFill = new THREE.HemisphereLight(0x7d68a8, 0x3a2c22, 0.55);
const ambient = new THREE.AmbientLight(0x2e2644, 0.3);
scene.add(skyFill, ambient);

// warm counter-light so the firelit side keeps its colour in the blue dark
const hearth = new THREE.DirectionalLight(0xff8a4e, 0.4);
hearth.position.set(34, 16, 40);
scene.add(hearth);

// interior glow spilling out of the punched windows; lamps.js sets their intensity
const hallLight = new THREE.PointLight(0xffb45c, 0, 34, 2);
hallLight.position.set(0, (BASE + 8) * VOXEL, 0);
const upperLight = new THREE.PointLight(0xffb45c, 0, 28, 2);
upperLight.position.set(0, (SHAFT.y0 + SHAFT.y1) / 2 * VOXEL, 0);
const keepLight = new THREE.PointLight(0xffc070, 0, 24, 2);
keepLight.position.set(0, (KEEP.y0 + 8) * VOXEL, 0);
scene.add(hallLight, upperLight, keepLight);

/* ---- underwater: when the camera sinks below the swell, the dusk gives
        way to a close blue-green murk and the sky is hidden ------------- */
let submerged = false;
const underwaterBackground = new THREE.Color(UNDERWATER.fog);
const airFog = { color: new THREE.Color(AIR.fog), density: AIR.density };   // the day cycle keeps this current

function updateSubmerged(t) {
  const { x, y, z } = camera.position;
  const surface = SEA_SURFACE + waveHeight(x, z, t);
  const inCrater = insideCrater(Math.round(x / VOXEL), Math.round(z / VOXEL));
  const below = husk.water > 0 && inCrater && y < surface && y > groundTopWorld(x, z);   // under the asteroid is open sky, not sea
  if (below === submerged) return;

  submerged = below;
  scene.fog.color.copy(below ? underwaterBackground : airFog.color);
  scene.fog.density = below ? UNDERWATER.density : airFog.density;
  farScene.background = below ? underwaterBackground : null;   // the far pass clears to the murk and draws nothing else
  farScene.visible = !below;

  logStep(below ? 'camera submerged at (%s, %s, %s)' : 'camera surfaced at (%s, %s, %s)',
    camera.position.x.toFixed(1), camera.position.y.toFixed(1), camera.position.z.toFixed(1));
}

/** Draw space first, at its true scale, then the asteroid over it. */
function renderFrame() {
  farCamera.position.copy(camera.position);
  farCamera.quaternion.copy(camera.quaternion);

  renderer.clear();
  renderer.render(farScene, farCamera);
  renderer.clearDepth();
  renderer.render(scene, camera);
}

function resizeFarCamera() {
  farCamera.aspect = camera.aspect;
  farCamera.updateProjectionMatrix();
}
