/* ==========================================================================
   Assemble the world, bake it, and run the frame loop.
   ========================================================================== */

const buildStarted = performance.now();

measureGround();
buildGround();
buildUnderside();
fillPond();
buildSeabedLife();
buildGlowingGrowth();
buildWreck();
buildBaseDrum();
buildSpiralStair();
buildBalcony();
buildUpperShaft();
buildBattlement();
buildKeep();
buildSpire();
buildProps();
buildFlammable(buildJetty);
placeTorches();
laySea();                                   // last: the sea fills whatever nothing else stands in

logStep('world carved in %d ms: %d solid voxels, %d glowing, %d still water',
  Math.round(performance.now() - buildStarted), voxels.size, glowVoxels.length, stillWater.length);

/* ---- materials and meshes ----------------------------------------------- */
const structureMat = new THREE.MeshLambertMaterial({ vertexColors: true });
const glowMat = new THREE.MeshBasicMaterial({ vertexColors: true });
const WATER_OPACITY = 0.55;
const WATER_LOOK = {
  color: 0x3f6f86, specular: 0x2c4256, shininess: 46,
  transparent: true, opacity: WATER_OPACITY, depthWrite: false, flatShading: true,
  side: THREE.DoubleSide,                   // the surface is seen from below as well
};
const seaMat = new THREE.MeshPhongMaterial(WATER_LOOK);
addWaves(seaMat);
const stillMat = new THREE.MeshPhongMaterial(WATER_LOOK);

const world = bakeWorld();

const sea = new THREE.Mesh(buildSeaGeometry(), seaMat);
sea.receiveShadow = true;
scene.add(sea);

const stillCells = new Set(stillWater.map(v => key(v.x, v.y, v.z)));
const stillOrSolid = (x, y, z) => has(x, y, z) || stillCells.has(key(x, y, z));
const still = new THREE.Mesh(bake(stillWater, { occupied: stillOrSolid, ao: false }), stillMat);
scene.add(still);

// emissive windows, flames and lamps: a solid core wrapped in a slightly
// larger translucent shell so the lights read as bloom; each dims with its source
registerGlowSources();
const glowCore = new THREE.Mesh(bake(glowVoxels, { occupied: nothingAt, ao: false, sources: true }), glowLevelMaterial(glowMat, false));
const glowHalo = new THREE.Mesh(
  bake(glowVoxels, { occupied: nothingAt, ao: false, size: 1.7, sources: true }),
  glowLevelMaterial(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.22, toneMapped: false }), true)
);
scene.add(glowCore, glowHalo);

// every point light burns only as brightly as the lamp it belongs to
for (const f of flickers) {
  scene.add(f.light);
  const lit = f.light.intensity;
  addLampLight(f.light, (t) => lit * (0.72 + 0.28 * Math.sin(t * 7.3 + f.phase) * Math.sin(t * 3.1 + f.phase * 1.7)));
}
addLampLight(hallLight, (t) => 55 + 6 * Math.sin(t * 1.1));
addLampLight(upperLight, () => 38);
addLampLight(keepLight, () => 28);

const boat = buildBoat();
scene.add(boat.group);
const boatLamp = addMovingSource(boat.glass, (level) => boat.glassMat.color.setScalar(LAMPS.darkGlass + (1 - LAMPS.darkGlass) * level));
addLampLight(boat.lantern, (t) => 18 + 3 * Math.sin(t * 4.1), boatLamp);

const schools = buildSchools();
const shark = buildShark();
const wizard = buildWizard();
const biolume = buildBiolume();
const clouds = buildClouds();
buildSpiritBomb();
buildNeighbours();
buildMoonFate();
buildDebris();
buildBlast();

/* ---- flag on the staff: a cloth quad that keeps waving ------------------ */
const flagGeo = new THREE.PlaneGeometry(6, 3.2, 12, 6);
flagGeo.translate(3, 0, 0);                       // hoist at the staff, fly out over +z
const flagPos = flagGeo.attributes.position;
const flagBase = flagPos.array.slice();
const flag = new THREE.Mesh(flagGeo, new THREE.MeshLambertMaterial({ color: 0x9b2c3e, side: THREE.DoubleSide }));
flag.position.set(0.1, (SPIRE_TOP - 2) * VOXEL, 0);
flag.rotation.y = -Math.PI / 2;
scene.add(flag);

/* ---- sky lanterns drifting off the battlements --------------------------- */
const lanterns = new THREE.Group();
const lanternFrame = new THREE.MeshLambertMaterial({ color: P.timberDark[0] });
const lanternsList = [];
const lanternSources = [];
for (let i = 0; i < 7; i++) {
  const g = new THREE.Group();
  const paper = new THREE.MeshBasicMaterial({ color: GLOW.lantern });
  g.add(new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.6, 1.3), paper));
  lanternSources.push(addMovingSource(g, (level) =>
    paper.color.set(GLOW.lantern).multiplyScalar(LAMPS.darkGlass + (1 - LAMPS.darkGlass) * level)));
  const frameBar = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.3, 1.5), lanternFrame);
  frameBar.position.y = -1;
  g.add(frameBar);
  const a = rnd() * Math.PI * 2, r = 13 + rnd() * 9;
  g.position.set(Math.cos(a) * r, 18 + rnd() * 13, Math.sin(a) * r);
  lanterns.add(g);
  lanternsList.push({ g, phase: rnd() * 6.3, drift: 0.28 + rnd() * 0.4, base: g.position.y });
}
const lanternLight = new THREE.PointLight(0xffc173, 0, 60, 2);
lanternLight.position.set(0, 30, 0);
lanterns.add(lanternLight);
scene.add(lanterns);
addLampLight(lanternLight, (t) => 22 + 5 * Math.sin(t * 1.6), lanternSources[0]);

buildPlumes();

/* ---- frame loop ------------------------------------------------------------ */
const clock = new THREE.Clock();
const TITLE_SECONDS = 10;                     // the title shows over the opening view this long, then fades
let painted = false;

function frame() {
  const dt = clock.getDelta();
  const t = clock.elapsedTime;
  shaderTime.value = t;

  // flag ripple, fixed at the hoist and loose at the fly
  for (let i = 0; i < flagPos.count; i++) {
    const x = flagBase[i * 3], y = flagBase[i * 3 + 1];
    flagPos.setZ(i, Math.sin(x * 1.35 + t * 3.4) * 0.45 * (x / 6) + Math.sin(y * 0.9 - t * 2.1) * 0.16 * (x / 6));
  }
  flagPos.needsUpdate = true;
  flagGeo.computeVertexNormals();

  seaMat.opacity = (WATER_OPACITY + 0.05 * Math.sin(t * 0.9)) * husk.water;

  updateDaylight(t, wizard);
  updateSpiritBomb(wizard, t, dt);
  updateNeighbours();
  updateMoon(t);
  updateDebris(t);
  updateBlast(t);
  applyBlastLook(t);
  updateLamps(t, dt);

  // the living world goes about its day until the blast breaks over it; then husk.js has what is left
  if (husk.stage === 'standing') {
    for (const l of lanternsList) {                  // lanterns rise and sway
      l.base += l.drift * 0.016;
      if (l.base > 62) l.base = 16;                  // a fresh lantern released from the yard
      l.g.position.y = l.base + Math.sin(t * 0.8 + l.phase) * 1.1;
      l.g.position.x += Math.sin(t * 0.35 + l.phase) * 0.012;
      l.g.rotation.y = Math.sin(t * 0.4 + l.phase) * 0.25;
    }
    updateWizard(wizard, t, dt);
    updateBoat(boat, t);
    updateSchools(schools, t, dt);
    updateShark(shark, t, dt);
    updateBiolume(biolume, t, dt);
    updateClouds(clouds, t);
  }
  updateHusk(t, dt);

  controls.update();
  updateSubmerged(t);
  renderFrame();

  if (!painted) {
    painted = true;
    document.getElementById('loading').classList.add('gone');
    logStep('first frame painted, %d ms after the build began', Math.round(performance.now() - buildStarted));

    setTimeout(() => {
      document.getElementById('title').classList.add('gone');
      logStep('the title fades, %ds after the first frame', TITLE_SECONDS);
    }, TITLE_SECONDS * 1000);
  }
  requestAnimationFrame(frame);
}

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  resizeFarCamera();
  renderer.setSize(innerWidth, innerHeight);
  resizeBiolume(biolume);
  resizeSpiritBomb();
  resizePlumes();
});

logStep('palette %d hues, tower base y=%d, spire top y=%d (voxel %s world units)',
  Object.keys(P).length, BASE, SPIRE_TOP, VOXEL);
requestAnimationFrame(frame);
