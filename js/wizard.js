/* ==========================================================================
   The wizard.  He paces the battlement walk.  At nightfall he stops, lifts
   his staff once, and lets loose a spell: motes of light that find their
   own way to every lamp, nearest first, each lamp catching as its mote
   lands.  He is already walking again while they fly.  Before that, from
   the morning on, he stands at the parapet facing the moon with his staff
   raised and channels all day long (see spiritbomb.js), until at dusk he
   unleashes what he has gathered.
   ========================================================================== */

const WIZARD = {
  startAngle: 0.85,      // where on the walk he starts: facing the default view
  radius: 10.6,          // voxels from the tower's axis
  shoulder: [2, 5, 0],   // voxel the staff arm pivots on
  walkSpeed: 0.16,       // radians of the walk per second
  walkSeconds: 7,        // how long he walks before stopping to look out
  pauseSeconds: 4,       // how long he stands at the parapet
  gesture: 1.8,          // seconds for one lift and lower of the staff
  gestureFires: 0.6,     // seconds into the gesture that the spell goes off
  interval: 0.12,        // seconds between motes leaving
  moteSpeed: 30,         // world units per second
  moteArc: 0.25,         // how high a mote arcs, as a fraction of its flight
  minFlight: 0.4,        // seconds: the shortest any mote is in the air
  orbIdle: 0.3,          // the orb's brightness when he is not casting
  orbColor: 0xc9a6ff,
  moteColor: 0xf0e2ff,
  channelColor: 0x8dff7a,   // the orb while he channels
  raiseRate: 1.5,           // how quickly the staff comes up to channel, per second
};

function buildWizardBody() {
  const cells = new Map();                       // later voxels overwrite earlier ones: details over the base
  const v = (x, y, z, color) => cells.set(key(x, y, z), { x, y, z, color });

  for (let y = 0; y <= 6; y++) {                 // the robe, flaring to the hem, a gold belt
    const r = 1.8 - y * 0.14;
    for (let x = -2; x <= 2; x++)
      for (let z = -2; z <= 2; z++)
        if (x * x + z * z <= r * r) v(x, y, z, y === 3 ? P.gold[0] : P.cloth[1]);
  }
  for (const x of [-2, 2]) v(x, 5, 0, P.cloth[1]);                 // shoulders
  v(-2, 4, 1, P.stoneWarm[0]);                                      // the free hand

  for (let x = -1; x <= 1; x++)                  // head
    for (let z = -1; z <= 1; z++)
      for (let y = 7; y <= 8; y++) v(x, y, z, P.stoneWarm[0]);
  for (const x of [-1, 1]) v(x, 8, 1, P.stoneDeep[1]);              // eyes

  for (let x = -1; x <= 1; x++)                  // a long white beard
    for (let y = 5; y <= 7; y++) v(x, y, 2, P.snow[0]);
  v(0, 4, 2, P.snow[1]);

  for (let x = -3; x <= 3; x++)                  // hat: a wide brim, then a crooked cone
    for (let z = -3; z <= 3; z++)
      if (x * x + z * z <= 6.8) v(x, 9, z, P.cloth[0]);
  for (let y = 10; y <= 14; y++) {
    const r = 1.6 - (y - 10) * 0.35;
    for (let x = -2; x <= 2; x++)
      for (let z = -2; z <= 2; z++)
        if (x * x + z * z <= r * r + 0.1) v(x, y, z, y === 10 ? P.gold[1] : P.cloth[0]);
  }
  v(0, 15, -1, P.cloth[0]);
  v(0, 16, -2, P.cloth[0]);

  return [...cells.values()];
}

function buildStaff() {
  const list = [{ x: 0, y: 0, z: 0, color: P.stoneWarm[0] }];      // the hand
  for (let y = -5; y <= 5; y++) list.push({ x: 0, y, z: 1, color: P.timberDark[0] });

  const staff = new THREE.Group();
  staff.add(new THREE.Mesh(bake(list, { occupied: nothingAt, ao: false }), structureMat));

  const orbMat = new THREE.MeshBasicMaterial({ color: WIZARD.orbColor, toneMapped: false });
  const orb = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 8), orbMat);
  orb.position.set(0, 6.2 * VOXEL, 1 * VOXEL);
  staff.add(orb);

  const orbLight = new THREE.PointLight(WIZARD.orbColor, 0, 16, 2);
  orbLight.position.copy(orb.position);
  staff.add(orbLight);

  return { staff, orb, orbMat, orbLight };
}

function buildWizard() {
  const body = buildWizardBody();
  const bodyCells = new Set(body.map(c => key(c.x, c.y, c.z)));

  const group = new THREE.Group();
  const figure = new THREE.Mesh(bake(body, { occupied: (x, y, z) => bodyCells.has(key(x, y, z)), ao: true }), structureMat);
  figure.castShadow = true;
  group.add(figure);

  const { staff, orb, orbMat, orbLight } = buildStaff();
  const shoulder = new THREE.Vector3(...WIZARD.shoulder).multiplyScalar(VOXEL);
  staff.position.copy(shoulder);
  group.add(staff);
  scene.add(group);

  const wizard = {
    group, staff, shoulder, orb, orbMat, orbLight,
    body,                  // his voxels in his own frame: what is left to blow away as ash
    moteGeometry: new THREE.SphereGeometry(0.16, 8, 6),
    moteMat: new THREE.MeshBasicMaterial({ color: WIZARD.moteColor, toneMapped: false }),
    angle: WIZARD.startAngle,
    mode: 'pausing',       // 'walking' | 'pausing' | 'gesturing' | 'heading' | 'channeling' | 'ash'
    heading: 1,            // which way round the walk he is going: 1 or -1
    modeUntil: WIZARD.pauseSeconds,
    gesture: null,         // { spell: 'cast' | 'unleash', start, fired }
    raise: 0,              // 0 at rest, 1 with the staff held high
    queue: [],             // { source, launch } waiting their turn
    flying: [],            // { source, mesh, from, start, duration }
    idleMotes: [],
    castOrigin: new THREE.Vector3(),
    castStarted: 0,
  };
  placeWizard(wizard, false);

  logStep('wizard takes the battlement walk at (%s, %s, %s)',
    group.position.x.toFixed(1), group.position.y.toFixed(1), group.position.z.toFixed(1));
  return wizard;
}

/** Stand him on the walk at his angle, facing along it when walking, out over the parapet otherwise. */
function placeWizard(wizard, walking) {
  const ca = Math.cos(wizard.angle), sa = Math.sin(wizard.angle);
  wizard.group.position.set(ca * WIZARD.radius * VOXEL, (WALK_Y + 1) * VOXEL, sa * WIZARD.radius * VOXEL);
  wizard.group.rotation.y = walking ? Math.atan2(-sa * wizard.heading, ca * wizard.heading) : Math.atan2(ca, sa);
}

const GESTURE_LOGS = {
  cast: 'nightfall: the wizard stops and lifts his staff',
  unleash: 'dusk: the wizard hurls what he has gathered at the moon',
};

/** Stop wherever he is and work a spell: 'cast' lights the lamps, 'unleash' throws the spirit bomb. */
function beginGesture(wizard, spell, t) {
  wizard.mode = 'gesturing';
  wizard.gesture = { spell, start: t, fired: false };
  logStep(GESTURE_LOGS[spell]);
}

const MOONWARD = Math.atan2(MOON.z, MOON.x);   // the point on the walk that looks out at the moon

/** Walk round to the parapet that faces the moon, the spark of the spirit bomb already over his staff, then channel there. */
function beginChanneling(wizard) {
  wizard.mode = 'heading';
  logStep('the wizard makes for the parapet that faces the moon');
}

/** One step along the walk toward MOONWARD, by the shorter way round; true once he is there. */
function headMoonward(wizard, dt) {
  const remaining = Math.atan2(Math.sin(MOONWARD - wizard.angle), Math.cos(MOONWARD - wizard.angle));
  const step = WIZARD.walkSpeed * dt;
  wizard.heading = Math.sign(remaining);

  if (Math.abs(remaining) <= step) {
    wizard.angle = MOONWARD;
    return true;
  }
  wizard.angle += step * wizard.heading;
  return false;
}

const wizardScratch = { target: new THREE.Vector3() };

/** The spell leaves the orb: one mote per lamp, nearest first, sent on their way without him. */
function releaseMotes(wizard, t) {
  const origin = wizard.orb.getWorldPosition(wizard.castOrigin);
  const order = lampSources
    .map(source => ({ source, distance: source.at(wizardScratch.target).distanceTo(origin) }))
    .sort((a, b) => a.distance - b.distance);

  wizard.queue = order.map((o, i) => ({ source: o.source, launch: t + i * WIZARD.interval }));
  wizard.castStarted = t;
  logStep('the spell is loose: %d motes setting out for the lamps', order.length);
}

function launchMote(wizard, source, t) {
  const mesh = wizard.idleMotes.pop() ?? new THREE.Mesh(wizard.moteGeometry, wizard.moteMat);
  scene.add(mesh);

  const from = wizard.castOrigin.clone();
  const distance = source.at(wizardScratch.target).distanceTo(from);
  wizard.flying.push({ source, mesh, from, start: t, duration: Math.max(WIZARD.minFlight, distance / WIZARD.moteSpeed) });
}

function updateMotes(wizard, t) {
  while (wizard.queue.length && wizard.queue[0].launch <= t) launchMote(wizard, wizard.queue.shift().source, t);

  for (let i = wizard.flying.length - 1; i >= 0; i--) {
    const m = wizard.flying[i];
    const f = (t - m.start) / m.duration;
    const to = m.source.at(wizardScratch.target);

    if (f >= 1) {
      igniteSource(m.source);
      scene.remove(m.mesh);
      wizard.idleMotes.push(m.mesh);
      wizard.flying.splice(i, 1);
      if (!wizard.queue.length && !wizard.flying.length) {
        logStep('every lamp lit, %ss after the spell left the staff', (t - wizard.castStarted).toFixed(1));
      }
      continue;
    }

    m.mesh.position.lerpVectors(m.from, to, f);
    m.mesh.position.y += Math.sin(Math.PI * f) * m.from.distanceTo(to) * WIZARD.moteArc;
  }
}

/** Lift, hold, lower: the staff's height through one gesture, 0..1. */
function gestureLift(elapsed) {
  const edge = WIZARD.gesture * 0.25;
  if (elapsed < edge) return elapsed / edge;
  if (elapsed > WIZARD.gesture - edge) return Math.max(0, (WIZARD.gesture - elapsed) / edge);
  return 1;
}

function updateWizard(wizard, t, dt) {
  updateMotes(wizard, t);

  if (wizard.mode === 'heading') {
    if (headMoonward(wizard, dt)) {
      wizard.mode = 'channeling';
      logStep('the wizard faces the moon, raises his staff and begins to channel');
    }
  } else if (wizard.mode === 'channeling') {
    wizard.raise = Math.min(1, wizard.raise + WIZARD.raiseRate * dt);
  } else if (wizard.mode === 'gesturing') {
    const g = wizard.gesture;
    const elapsed = t - g.start;
    const unleashing = g.spell === 'unleash' && elapsed < WIZARD.gestureFires;   // the staff is already high from channeling
    wizard.raise = unleashing ? 1 : gestureLift(elapsed);

    if (!g.fired && elapsed >= WIZARD.gestureFires) {
      g.fired = true;
      if (g.spell === 'cast') releaseMotes(wizard, t);
      else unleashSpiritBomb(t);
    }
    if (elapsed >= WIZARD.gesture) {
      wizard.gesture = null;
      wizard.mode = 'walking';
      wizard.modeUntil = t + WIZARD.walkSeconds;
      logStep('the wizard lowers his staff and walks on');
    }
  } else if (t >= wizard.modeUntil) {
    const walking = wizard.mode !== 'walking';
    wizard.mode = walking ? 'walking' : 'pausing';
    wizard.modeUntil = t + (walking ? WIZARD.walkSeconds : WIZARD.pauseSeconds);
  }

  if (wizard.mode === 'walking') {
    wizard.angle += WIZARD.walkSpeed * dt;
    wizard.heading = 1;
  }
  placeWizard(wizard, wizard.mode === 'walking' || wizard.mode === 'heading');

  wizard.staff.position.set(wizard.shoulder.x, wizard.shoulder.y + wizard.raise * 0.6, wizard.shoulder.z);
  wizard.staff.rotation.x = wizard.raise * 0.5;

  const glow = WIZARD.orbIdle + (1 - WIZARD.orbIdle) * wizard.raise;
  const orbColor = wizard.mode === 'channeling' || wizard.gesture?.spell === 'unleash' ? WIZARD.channelColor : WIZARD.orbColor;
  wizard.orbMat.color.set(orbColor).multiplyScalar(glow);
  wizard.orbLight.color.set(orbColor);
  wizard.orbLight.intensity = 10 * wizard.raise * (0.85 + 0.15 * Math.sin(t * 9));
}
