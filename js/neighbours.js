/* ==========================================================================
   The neighbours.  Four other wizards share the asteroid's orbit round the
   moon, spaced evenly along it, each on a world of his own too far off to
   be more than a speck.  Each gathers a spirit bomb in step with ours: a
   small green glow beside his speck that swells through the day.  At dusk
   all five let fly together, and the five bombs close on the moon all
   night and strike it at once.  Sprites in the far scene, sized by the
   angle they cover rather than by their true size.
   ========================================================================== */

const NEIGHBOURS = {
  count: 4,
  worldColor: 0xc89a84,       // sunlit red rock, like ours
  worldSize: 0.02,            // radians across: a speck
  glowSize: 0.05,             // radians across the bomb's glow at full size; it grows in proportion with ours, so a fist-sized spark is too small to see
  lift: 0.006,                // radians: the glow hangs this far above its world
  recession: 10,              // how many times smaller the glow looks by the time it reaches the moon
  approach: 1.5,              // how the glow closes on the moon: higher reaches it sooner
};

/** The orbit: a circle round the moon's true centre through the asteroid, running level across the sky. */
const ORBIT = (() => {
  const toUs = MOON_FAR.clone().negate().normalize();
  const along = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), toUs).normalize();
  return { toUs, along, radius: MOON_FAR.length() };
})();

/** World k of the five on the orbit; the asteroid is world 0, at the origin. */
function orbitPosition(k, out) {
  const a = k / (NEIGHBOURS.count + 1) * Math.PI * 2;
  return out.copy(MOON_FAR)
    .addScaledVector(ORBIT.toUs, Math.cos(a) * ORBIT.radius)
    .addScaledVector(ORBIT.along, Math.sin(a) * ORBIT.radius);
}

const neighbours = [];        // { world, glow, above, strike }

function buildNeighbours() {
  for (let k = 1; k <= NEIGHBOURS.count; k++) {
    const home = orbitPosition(k, new THREE.Vector3());
    const distance = home.length();

    const world = new THREE.Sprite(new THREE.SpriteMaterial({
      map: GLOW_TEXTURE, color: NEIGHBOURS.worldColor, sizeAttenuation: false, depthWrite: false,
    }));
    world.position.copy(home);
    world.scale.setScalar(NEIGHBOURS.worldSize);

    const glow = glowSprite(GLOW_TEXTURE, SPIRIT.color);
    glow.material.sizeAttenuation = false;
    glow.visible = false;

    const above = home.clone().add(new THREE.Vector3(0, distance * NEIGHBOURS.lift, 0));
    const strike = home.clone().sub(MOON_FAR).setLength(MOON_APPARENT_RADIUS * MOON_SCALE).add(MOON_FAR);   // the side of the moon that faces him
    farScene.add(world, glow);
    neighbours.push({ world, glow, above, strike });

    const bearing = THREE.MathUtils.radToDeg(home.angleTo(MOON_FAR));
    logStep('neighbour %d keeps his world %d out, %d° from the moon', k, Math.round(distance), Math.round(bearing));
  }
}

/** Grow with our bomb by day; fly with it by night; gone once they strike. */
function updateNeighbours() {
  const charging = spirit.state === 'charging';
  const flying = spirit.state === 'flying';
  const size = NEIGHBOURS.glowSize * spirit.radius / SPIRIT.maxRadius;

  for (const n of neighbours) {
    n.glow.visible = charging || flying;
    if (!n.glow.visible) continue;

    if (charging) {
      n.glow.position.copy(n.above);
      n.glow.scale.setScalar(size);
      continue;
    }

    n.glow.position.lerpVectors(n.above, n.strike, 1 - (1 - spirit.flight) ** NEIGHBOURS.approach);
    n.glow.scale.setScalar(size * (1 / NEIGHBOURS.recession) ** Math.sqrt(spirit.flight));
  }
}
