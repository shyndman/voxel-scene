/* ==========================================================================
   A shark, patrolling slow loops round the island at mid-water.  Built the
   same way as the fish (a smooth low-poly body and flat fins) and flexed by
   the same swimming shader, only slower and broader.
   ========================================================================== */

const SHARK = {
  length: 2.6,             // world units, nose to tail
  wagSpeed: 3.2,
  sway: 0.32,              // world units of side-to-side at the tail
  radius: 52,              // its loop round the island
  radiusSwing: 10,         // how far the loop wanders in and out
  pace: 0.03,              // radians of the loop per second
  depth: 0.45,             // fraction of the way from the bottom up to the surface
  lookAhead: 0.6,          // seconds ahead on the loop it aims its nose at
  settle: 0.8,             // how quickly it eases onto a new depth, per second
  turn: 2.0,               // how quickly it swings onto a new heading, per second
};

function buildSharkGeometry() {
  const L = SHARK.length;
  const body = new THREE.SphereGeometry(1, 14, 10);
  body.scale(L * 0.1, L * 0.12, L * 0.45);
  body.translate(0, 0, L * 0.05);
  body.deleteAttribute('uv');                              // the fins have none; merged attributes must match

  const fins = new THREE.BufferGeometry();
  fins.setAttribute('position', new THREE.Float32BufferAttribute([
    // dorsal fin, swept back
    0, L * 0.1, L * 0.08,     0, L * 0.3, -L * 0.14,    0, L * 0.1, -L * 0.12,
    // tail, a tall upper lobe and a short lower one
    0, 0, -L * 0.36,          0, L * 0.22, -L * 0.6,    0, 0, -L * 0.48,
    0, 0, -L * 0.36,          0, 0, -L * 0.48,          0, -L * 0.12, -L * 0.55,
    // pectoral fins, angled down and back
    L * 0.08, -L * 0.04, L * 0.14,    L * 0.3, -L * 0.12, -L * 0.02,    L * 0.08, -L * 0.04, -L * 0.02,
    -L * 0.08, -L * 0.04, L * 0.14,   -L * 0.08, -L * 0.04, -L * 0.02,  -L * 0.3, -L * 0.12, -L * 0.02,
  ], 3));
  fins.computeVertexNormals();

  return mergeGeometries([body.toNonIndexed(), fins], false);
}

function sharkPathPoint(t, out) {
  const a = 1.1 + SHARK.pace * t;
  const r = SHARK.radius + SHARK.radiusSwing * Math.sin(0.07 * t);
  out.x = Math.cos(a) * r;
  out.z = Math.sin(a) * r;
  const floor = groundTopWorld(out.x, out.z);
  out.y = floor + (SEA_SURFACE - floor) * SHARK.depth;
  return out;
}

function buildShark() {
  const geometry = buildSharkGeometry();
  geometry.setAttribute('aPhase', new THREE.InstancedBufferAttribute(new Float32Array([0]), 1));
  const material = swimMaterial({ color: 0x6d7a86, emissive: 0x1c2730, length: SHARK.length, wagSpeed: SHARK.wagSpeed, sway: SHARK.sway });

  const mesh = new THREE.InstancedMesh(geometry, material, 1);
  scene.add(mesh);

  const position = sharkPathPoint(0, new THREE.Vector3());
  logStep('shark loosed: %s long, looping at radius %d±%d', SHARK.length.toFixed(1), SHARK.radius, SHARK.radiusSwing);
  return {
    mesh,
    position,
    quaternion: new THREE.Quaternion(),
    target: new THREE.Vector3(),
    ahead: new THREE.Vector3(),
    facing: new THREE.Quaternion(),
    dummy: new THREE.Object3D(),
  };
}

const SHARK_FORWARD = new THREE.Vector3(0, 0, 1);

/** Glide along the loop, easing onto depth and heading so the stepped sea floor never shows in its path. */
function updateShark(shark, t, dt) {
  sharkPathPoint(t, shark.target);
  sharkPathPoint(t + SHARK.lookAhead, shark.ahead);

  shark.position.x = shark.target.x;
  shark.position.z = shark.target.z;
  shark.position.y += (shark.target.y - shark.position.y) * Math.min(1, dt * SHARK.settle);

  shark.ahead.y = shark.position.y;
  shark.facing.setFromUnitVectors(SHARK_FORWARD, shark.ahead.sub(shark.position).normalize());
  shark.quaternion.slerp(shark.facing, Math.min(1, dt * SHARK.turn));

  shark.dummy.position.copy(shark.position);
  shark.dummy.quaternion.copy(shark.quaternion);
  shark.dummy.updateMatrix();
  shark.mesh.setMatrixAt(0, shark.dummy.matrix);
  shark.mesh.instanceMatrix.needsUpdate = true;
  shark.mesh.computeBoundingSphere();
}
