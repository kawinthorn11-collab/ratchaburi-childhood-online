import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as THREE from '../docs/vendor/three.module.min.js';
import { buildRatchaburiWorld, MEMORY_ITEMS_DEF, QUESTS_DEF } from '../docs/js/world.js';
import { buildExtras } from '../docs/js/extras.js';

const collisionSource = await readFile(new URL('../docs/js/collision.js', import.meta.url), 'utf8');
const collisionURL = 'data:text/javascript;base64,' + Buffer.from(collisionSource).toString('base64');
const { createCollisionWorld } = await import(collisionURL);

// Compile the real world and extras with inert textures; no WebGL/browser or own positional stubs.
const gradient = { addColorStop() {} };
const fakeContext = new Proxy(
  { createLinearGradient: () => gradient, createRadialGradient: () => gradient },
  { get: (target, name) => Reflect.has(target, name) ? Reflect.get(target, name) : () => {} }
);
globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => fakeContext }) };
const scene = new THREE.Scene();
const world = buildRatchaburiWorld(scene, new THREE.DirectionalLight());
buildExtras(scene, world);
const city = world.cityUpgrade;
const collision = createCollisionWorld(world.colliders, (x, z) => world.isInsidePlayableArea(x, z));

const overlap = (a, b) => a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ;
const protectedLandmark = {
  convenienceStore: { minX: 11.25, maxX: 20.95, minZ: -906.1, maxZ: -893.9 },
  snamYaPad: { minX: -24.75, maxX: -7.25, minZ: -262, maxZ: -218 },
  robinsonPlaza: { minX: -42, maxX: 42, minZ: -1213, maxZ: -1155 },
  crosswalk: { minX: -8, maxX: 8, minZ: -564.5, maxZ: -558 },
  riversidePlaza: { minX: -29, maxX: 29, minZ: -14, maxZ: 22 },
};
for (const [name, footprint] of Object.entries(protectedLandmark)) {
  assert.equal(city.colliders.filter((c) => overlap(c, footprint)).length, 0, name);
}
assert(city.colliders.every((c) => world.colliders.includes(c)), 'all city colliders registered');

const bodies = [];
const matrix = new THREE.Matrix4();
city.root.traverse((mesh) => {
  if (!mesh.isInstancedMesh || mesh.name !== 'Batch: primary') return;
  mesh.geometry.computeBoundingBox();
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, matrix);
    const { min, max } = mesh.geometry.boundingBox.clone().applyMatrix4(matrix);
    const footprint = { minX: min.x, maxX: max.x, minZ: min.z, maxZ: max.z };
    if (mesh.parent.name === 'Corridor shophouses') {
      bodies.push(footprint);
    } else {
      const samples = [min.x, (min.x + max.x) / 2, max.x].flatMap((x) =>
        [min.z, (min.z + max.z) / 2, max.z].map((z) => [x, z]));
      assert(samples.every(([x, z]) => !world.isInsidePlayableArea(x, z)), 'scenic massing outside playable area');
    }
  }
});
assert.equal(city.colliders.length, bodies.length, 'one collider per storefront body');
for (const footprint of bodies) {
  assert(city.colliders.some((c) =>
    ['minX', 'maxX', 'minZ', 'maxZ'].every((k) => Math.abs(c[k] - footprint[k]) < 0.00009)),
  `body collider matches ${JSON.stringify(footprint)}`);
}

let roadSamples = 0;
for (let z = -1189; z <= -16; z++) for (const x of [-5, 0, 5]) {
  const bicycle = { minX: x - 0.6, maxX: x + 0.6, minZ: z - 0.6, maxZ: z + 0.6 };
  assert(!city.colliders.some((c) => overlap(c, bicycle)), `new city blocks road at ${x}, ${z}`);
  roadSamples++;
}

const objectives = [
  ...MEMORY_ITEMS_DEF.map(({ id, pos: [x, , z] }) => ({ id, x, z, radius: 1.6 })),
  ...QUESTS_DEF.filter(({ type }) => type === 'reach').map(({ id, target }) => ({ id, ...target })),
];
const collectQuest = QUESTS_DEF.find(({ type }) => type === 'collect');
assert.equal(MEMORY_ITEMS_DEF.length, 7);
assert.equal(QUESTS_DEF.length, 4);

/**
 * A concrete path through game movement, not just target-point availability.
 * Flood bounded half-meter cardinal steps from the center of the spawn range.
 * Each traversed edge uses the same swept collider as main.js.
 */
function reachable(radius) {
  const minX = -28, minZ = -1190, step = 0.5;
  const cols = 1 + (86 - minX) / step;
  const rows = 1 + (26 - minZ) / step;
  const state = new Int8Array(cols * rows);
  const queue = new Int32Array(state.length);
  const getIndex = (x, z) => ((z - minZ) / step) * cols + (x - minX) / step;
  const covered = new Map();
  const start = getIndex(0, 7.5);
  assert(!collision.isBlocked(0, 7.5, radius), 'spawn must be clear');
  state[start] = 1;
  queue[0] = start;
  let head = 0, count = 1;
  while (head < count && covered.size < objectives.length) {
    const id = queue[head++];
    const ix = id % cols, iz = Math.floor(id / cols);
    const x = minX + ix * step, z = minZ + iz * step;
    for (const o of objectives) {
      if (!covered.has(o.id) && Math.hypot(x - o.x, z - o.z) < o.radius) covered.set(o.id, [x, z]);
    }
    for (const [dx, dz] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      if (ix + dx < 0 || ix + dx >= cols || iz + dz < 0 || iz + dz >= rows) continue;
      const next = id + dz * cols + dx;
      if (state[next]) continue;
      const nx = x + dx * step, nz = z + dz * step;
      if (collision.isBlocked(nx, nz, radius)) {
        state[next] = -1; // Position itself is blocked regardless of route.
        continue;
      }
      const end = collision.move(x, z, nx - x, nz - z, radius);
      if (Math.hypot(nx - end.x, nz - end.z) > 1e-6) continue;
      state[next] = 1;
      queue[count++] = next;
    }
  }
  return covered;
}

const walk = reachable(0.45);
for (const o of objectives) assert(walk.has(o.id), `walk route blocked: ${o.id}`);
assert(MEMORY_ITEMS_DEF.filter((o) => walk.has(o.id)).length >= collectQuest.goalCount,
  'memory collection quest must be completable');
const bike = reachable(0.60);
for (const q of QUESTS_DEF.filter((q) => q.type === 'reach')) assert(bike.has(q.id), `bike route blocked: ${q.id}`);
console.log('PASS City geometry and reachable objectives', {
  storefronts: bodies.length, roadSamples, landmarkChecks: Object.keys(protectedLandmark).length,
  walk: Object.fromEntries(walk), bikeReach: QUESTS_DEF.filter((q) => q.type === 'reach').map((q) => q.id),
  memoryQuest: collectQuest.id,
});
