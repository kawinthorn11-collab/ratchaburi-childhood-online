import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from '../docs/vendor/three.module.min.js';
import { buildRatchaburiWorld } from '../docs/js/world.js';
import { buildExtras } from '../docs/js/extras.js';
import { menuFor, heldDish, dishKey, diningSeat } from '../docs/js/menus.js';
import { createCollisionWorld } from '../docs/js/collision.js';
import { PixelCharacter } from '../docs/js/player.js';

function createScene() {
  const ctx = new Proxy({}, {
    get(target, key) {
      if (key === 'measureText') return text => ({ width: text.length * 11 });
      if (key === 'createImageData' || key === 'getImageData') {
        return (w, h) => ({ data: new Uint8ClampedArray((w || 256) * (h || 256) * 4) });
      }
      if (String(key).includes('Gradient')) return () => ({ addColorStop() {} });
      return target[key] || (() => {});
    }
  });
  globalThis.document = { createElement: () => ({ width: 512, height: 512, getContext: () => ctx }) };
  const scene = new THREE.Scene();
  const world = buildRatchaburiWorld(scene, new THREE.DirectionalLight());
  buildExtras(scene, world);
  return world;
}

test('all registered food menus round-trip short held IDs and preserve nonfood stalls', () => {
  const world = createScene();
  const stall = id => world.marketStalls.find(item => item.id === id);
  assert.equal(menuFor(stall('x-food'))[0].id, 'basil');
  assert.equal(menuFor(stall('snamya_ducknoodle'))[0].id, 'duck');
  assert.equal(menuFor(stall('snamya_soymilk'))[0].id, 'soy');
  for (const entry of world.marketStalls) for (const item of menuFor(entry)) {
    assert(dishKey(item).length <= 16, dishKey(item));
    assert.equal(heldDish(dishKey(item)), item);
  }
  for (const id of ['x-cloth','x-fish','dragon_jars']) assert.equal(menuFor(stall(id)).length,0);
  assert.equal(heldDish('f:missing'),null);
});

test('restaurant doorway, order point and seating path are clear; held item drives eat/carry poses', () => {
  const world = createScene();
  const move = createCollisionWorld(world.colliders, world.isInsidePlayableArea.bind(world));
  const order = world.marketStalls.find(stall => stall.id === 'x-food');
  assert(move.move(38,-4.7,0,-4.9).z < -9.2);
  assert.equal(move.isBlocked(order.x,order.z), false);
  const seats = world.diningTables.filter(table => table.id?.startsWith('x-food-seat'));
  assert.equal(seats.length, 2);
  for (const seat of seats) {
    assert.equal(move.isBlocked(seat.x,seat.z), false);
    assert.equal(move.isBlocked(seat.exitX,seat.exitZ), false);
    const avatar = new PixelCharacter('test','#314272');
    avatar.group.position.set(seat.seatX,0,seat.seatZ);
    avatar.group.rotation.y = seat.seatRot;
    avatar.setHeldItem('f:basil');
    avatar.setDiningTable(diningSeat(world.diningTables,seat.seatX,seat.seatZ));
    avatar.setSeated(true); avatar.animate(.016,false,0); avatar.group.updateMatrixWorld(true);
    const position = avatar.mealGroup.getWorldPosition(new THREE.Vector3());
    assert(position.distanceTo(new THREE.Vector3(seat.mealX,seat.mealY,seat.mealZ)) < 1e-8);
    assert(avatar.mealGroup.visible && !avatar.heldGroup.visible && avatar.utensil.visible);
    avatar.setSeated(false);
    assert(!avatar.mealGroup.visible && avatar.heldGroup.visible && !avatar.utensil.visible);
    avatar.setHeldItem('fishbucket');
    assert.equal(avatar.heldGroup.children.length,2);
  }
});
