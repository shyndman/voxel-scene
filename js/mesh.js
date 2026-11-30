/* ==========================================================================
   Mesh construction.  Only faces that look into empty cells are emitted;
   each vertex carries baked ambient occlusion in its colour.  The sea is a
   grid of cells displaced per cell by a shared wave function.
   ========================================================================== */

/** Each face: outward normal, two in-plane axes (u x v = n), and its shade. */
const FACES = [
  { n: [1, 0, 0],  u: [0, 1, 0], v: [0, 0, 1], shade: 0.87 },
  { n: [-1, 0, 0], u: [0, 0, 1], v: [0, 1, 0], shade: 0.83 },
  { n: [0, 1, 0],  u: [0, 0, 1], v: [1, 0, 0], shade: 1.0 },
  { n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1], shade: 0.52 },
  { n: [0, 0, 1],  u: [1, 0, 0], v: [0, 1, 0], shade: 0.80 },
  { n: [0, 0, -1], u: [0, 1, 0], v: [1, 0, 0], shade: 0.76 },
];
const CORNERS = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
const AO_LEVELS = [0.55, 0.7, 0.85, 1.0];    // brightness by how open a vertex corner is

/** Corner occlusion: 0 when boxed in by both sides, 3 when fully open. */
function cornerOpenness(occupied, x, y, z, f, su, sv) {
  const fx = x + f.n[0], fy = y + f.n[1], fz = z + f.n[2];
  const s1 = occupied(fx + su * f.u[0], fy + su * f.u[1], fz + su * f.u[2]);
  const s2 = occupied(fx + sv * f.v[0], fy + sv * f.v[1], fz + sv * f.v[2]);
  if (s1 && s2) return 0;
  const c = occupied(fx + su * f.u[0] + sv * f.v[0], fy + su * f.u[1] + sv * f.v[1], fz + su * f.u[2] + sv * f.v[2]);
  return 3 - s1 - s2 - c;
}

/**
 * Bake voxels into one indexed geometry in world units.
 * `occupied` decides which faces are hidden (and, with `ao`, the occlusion);
 * `size` is the box edge in voxels, for the oversized glow halos;
 * `sources` writes each voxel's light source into an `aSource` attribute.
 */
function bake(list, { occupied, ao, size = 1, sources = false }) {
  const started = performance.now();
  const jitter = mulberry32(0xB17E);

  let faces = 0;
  for (const v of list)
    for (const f of FACES)
      if (!occupied(v.x + f.n[0], v.y + f.n[1], v.z + f.n[2])) faces++;

  const positions = new Float32Array(faces * 12);
  const normals = new Float32Array(faces * 12);
  const colors = new Float32Array(faces * 12);
  const indices = new Uint32Array(faces * 6);
  const sourceIds = sources ? new Float32Array(faces * 4) : null;
  const color = new THREE.Color();
  const half = size / 2;
  const light = [0, 0, 0, 0];

  let q = 0;
  for (const v of list) {
    color.set(v.color);
    const shade = 0.94 + jitter() * 0.12;
    const at = [v.x, v.y, v.z];

    for (const f of FACES) {
      if (occupied(v.x + f.n[0], v.y + f.n[1], v.z + f.n[2])) continue;

      for (let c = 0; c < 4; c++) {
        const [su, sv] = CORNERS[c];
        light[c] = ao ? AO_LEVELS[cornerOpenness(occupied, v.x, v.y, v.z, f, su, sv)] : 1;

        const o = (q * 4 + c) * 3;
        for (let axis = 0; axis < 3; axis++) {
          positions[o + axis] = (at[axis] + half * (f.n[axis] + su * f.u[axis] + sv * f.v[axis])) * VOXEL;
          normals[o + axis] = f.n[axis];
        }
        const k = f.shade * light[c] * shade;
        colors[o] = color.r * k;
        colors[o + 1] = color.g * k;
        colors[o + 2] = color.b * k;
        if (sourceIds) sourceIds[q * 4 + c] = v.source;
      }

      // split the quad along the brighter diagonal so occlusion shades evenly
      const base = q * 4, i = q * 6;
      const flip = light[0] + light[2] < light[1] + light[3];
      const order = flip ? [1, 2, 3, 1, 3, 0] : [0, 1, 2, 0, 2, 3];
      for (let j = 0; j < 6; j++) indices[i + j] = base + order[j];
      q++;
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  if (sourceIds) g.setAttribute('aSource', new THREE.BufferAttribute(sourceIds, 1));
  g.setIndex(new THREE.BufferAttribute(indices, 1));
  g.computeBoundingSphere();

  logStep('baked %d voxels into %d faces in %d ms', list.length, faces, Math.round(performance.now() - started));
  return g;
}

const nothingAt = () => false;

/* ---- waves: one definition, evaluated in JS for the boat and fish, and
        compiled into GLSL for the sea surface ---------------------------- */
const WAVES = [
  { dir: [0.9, 0.44],   length: 26, speed: 1.6, amp: 0.11 },
  { dir: [-0.35, 0.94], length: 17, speed: 1.2, amp: 0.07 },
  { dir: [0.6, -0.8],   length: 9,  speed: 1.9, amp: 0.04 },
];
for (const w of WAVES) {
  w.k = Math.PI * 2 / w.length;
  w.omega = w.k * w.speed;
}

/** Sea height offset at a world-space point and time. */
function waveHeight(x, z, t) {
  let h = 0;
  for (const w of WAVES) h += w.amp * Math.sin(w.k * (w.dir[0] * x + w.dir[1] * z) - w.omega * t);
  return h;
}

const WAVE_GLSL = `
float seaWave(vec2 p, float t) {
  float h = 0.0;
${WAVES.map(w => `  h += ${w.amp.toFixed(4)} * sin(${w.k.toFixed(5)} * dot(vec2(${w.dir[0].toFixed(3)}, ${w.dir[1].toFixed(3)}), p) - ${w.omega.toFixed(5)} * t);`).join('\n')}
  return h;
}
`;

const shaderTime = { value: 0 };

/**
 * The sea surface: a top quad per cell, a riser between neighbouring cells
 * (so the step between two wave heights stays closed), and a one-voxel skirt
 * wherever the sea meets land or its circular edge.  Every vertex carries the
 * centre of the cell it moves with.
 */
function buildSeaGeometry() {
  const positions = [];
  const cells = [];
  const indices = [];
  const top = SEA_SURFACE;
  const skirt = top - VOXEL;
  const h = VOXEL / 2;

  const quad = (verts) => {
    const base = positions.length / 3;
    for (const [x, y, z, cx, cz] of verts) {
      positions.push(x, y, z);
      cells.push(cx, cz);
    }
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };

  for (const { x, z } of seaCells) {
    const wx = x * VOXEL, wz = z * VOXEL;
    quad([[wx - h, top, wz - h, wx, wz], [wx - h, top, wz + h, wx, wz],
          [wx + h, top, wz + h, wx, wz], [wx + h, top, wz - h, wx, wz]]);

    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ex = wx + dx * h, ez = wz + dz * h;              // the shared edge's midpoint
      const ax = dz * h, az = dx * h;                        // half the edge, along it
      const neighbour = seaColumns.has(columnKey(x + dx, z + dz));

      if (neighbour) {
        if (dx < 0 || dz < 0) continue;                      // the neighbour lays this riser
        const nx = wx + dx * VOXEL, nz = wz + dz * VOXEL;
        quad([[ex - ax, top, ez - az, wx, wz], [ex + ax, top, ez + az, wx, wz],
              [ex + ax, top, ez + az, nx, nz], [ex - ax, top, ez - az, nx, nz]]);
      } else {
        quad([[ex - ax, top, ez - az, wx, wz], [ex + ax, top, ez + az, wx, wz],
              [ex + ax, skirt, ez + az, wx, wz], [ex - ax, skirt, ez - az, wx, wz]]);
      }
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('aCell', new THREE.Float32BufferAttribute(cells, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  g.computeBoundingSphere();

  logStep('sea surface: %d cells, %d triangles', seaCells.length, indices.length / 3);
  return g;
}

/** Teach a material to lift each sea vertex by the wave under its cell. */
function addWaves(material) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = shaderTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aCell;\nuniform float uTime;\n' + WAVE_GLSL)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.y += seaWave(aCell, uTime);');
  };
  logStep('waves compiled into the sea shader: %d components', WAVES.length);
}
