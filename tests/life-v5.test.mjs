import assert from 'node:assert/strict';
import { createLifeModel, createLifeHud, LIFE_STORAGE_KEY, LIFE_DEFAULTS } from '../docs/js/life-v5.js';

const stores = new Map();
let writes = 0;
const storage = {
  getItem: (k) => stores.get(k) ?? null,
  setItem: (k, v) => { ++writes; stores.set(k, v); },
};
const near = (actual, expected) => assert(Math.abs(actual - expected) < 1e-9, `${actual} differs from ${expected}`);
const life = createLifeModel({ storage });
assert.deepEqual(life.getState(), LIFE_DEFAULTS);
life.getState().balanceSatang = 0;
assert.equal(life.getState().balanceSatang, 10000);
life.tick(10);
const rest = life.getState();
near(rest.hunger, 89.25);
near(rest.thirst, 89);
near(rest.bladder, 10.45);
near(rest.bowel, 10.25);
assert.equal(writes, 0, 'sustained changes should not write every frame');
life.tick(2);
assert.equal(writes, 1);
assert.deepEqual(createLifeModel({ storage }).getState(), life.getState());

const exercised = createLifeModel({ storage: null });
exercised.tick(10, { exertion: 1, working: true });
for (const key of ['hunger','thirst']) assert(exercised.getState()[key] < rest[key]);
for (const key of ['bladder','bowel']) assert(exercised.getState()[key] > rest[key]);
const exact = createLifeModel({ storage: null });
exact.tick(1);
const millisecondTicks = createLifeModel({ storage: null });
for(let i=0;i<60;i++) millisecondTicks.tick(1/60);
for(const key of ['hunger','thirst','bladder','bowel']) near(exact.getState()[key], millisecondTicks.getState()[key]);

assert.equal(life.consume({ food: 8, water: 11 }), true);
let s = life.getState();
assert(s.hunger > rest.hunger && s.thirst > rest.thirst && s.bladder > rest.bladder && s.bowel > rest.bowel);
assert.equal(life.consume({ food: -20, water: NaN }), false);
assert.equal(life.relieve('bathroom'), false);
assert(life.relieve('urine'));
assert.equal(life.getState().bladder, 0);
assert.equal(life.getState().bowel, s.bowel);
assert(life.relieve('bowel'));
assert.equal(life.getState().bowel, 0);
life.tick(5);
assert(life.relieve('both'));
assert.equal(life.getState().bladder, 0);
assert.equal(life.getState().bowel, 0);

for(const bad of [0,-1,43.38,NaN,Infinity,'4388',Number.MAX_SAFE_INTEGER+1]) {
  assert.equal(life.earnSatang(bad), false);
  assert.equal(life.spendSatang(bad), false);
}
assert.equal(life.spendSatang(10001), false, 'no overdraft');
assert.equal(life.getState().balanceSatang, 10000);
assert(life.spendSatang(2537));
assert(life.earnSatang(4338));
assert.equal(life.getState().balanceSatang, 11801);
assert(life.setGender('female'));
assert.equal(life.setGender('unrecognized'), false);
assert.deepEqual(createLifeModel({ storage }).getState(), life.getState());

const healthy = createLifeModel({ storage: null });
assert.equal(healthy.speedMultiplier({ sprint: true, bike: true }), 1);
healthy.tick(1000000, { exertion: 1, working: true });
const extreme = healthy.getState();
assert.equal(extreme.hunger, 0);
assert.equal(extreme.thirst, 0);
assert.equal(extreme.bladder, 100);
assert.equal(extreme.bowel, 100);
const slowSprint = healthy.speedMultiplier({ sprint: true });
assert(slowSprint >= 0.74 && slowSprint < healthy.speedMultiplier({ bike: true }));
assert(healthy.speedMultiplier({ sprint: true, bike: true }) > slowSprint, 'bike penalty is gentler');
healthy.consume({food: 100, water: 100});
healthy.relieve('both');
assert.equal(healthy.speedMultiplier({ sprint: true }), 1);

stores.set(LIFE_STORAGE_KEY, '{ malformed');
assert.deepEqual(createLifeModel({ storage }).getState(), LIFE_DEFAULTS);
stores.set(LIFE_STORAGE_KEY, JSON.stringify({
  hunger: -102, thirst: 104, bladder: '98', bowel: 200, balanceSatang: -4, gender: 'unknown',
}));
assert.deepEqual(createLifeModel({ storage }).getState(), {
  hunger:0,thirst:100,bladder:10,bowel:100,balanceSatang:10000,gender:'male',
});
const deniedStorage = {getItem(){throw Error('denied');}, setItem(){throw Error('denied');}};
const denied = createLifeModel({storage:deniedStorage});
assert(denied.earnSatang(1));
assert(!denied.save());
assert.equal(denied.getState().balanceSatang, 10001);
assert.equal(createLifeHud({ life }).root, null, 'UI does not need a DOM for model tests');
console.log('PASS daily life: rates, dt invariance, bounded needs/speed, consumption, relief, integer wallet, storage/gender rollback');

// Fake only the tiny DOM surface the HUD needs; integrated browser testing
// owns layout, fonts and screenshots. This smoke checks live callbacks and meter state.
class Widget {
  constructor() {
    this.items = new Map(); this.events = new Map(); this.data = new Map();
    this.childNodes = []; this.dataset = {}; this.style = {}; this.hidden = false;
    this.classList = { add() {} };
  }
  querySelector(sel) { if (!this.items.has(sel)) this.items.set(sel, new Widget()); return this.items.get(sel); }
  setAttribute(key, value) { this.data.set(key, value); }
  append(node) { this.childNodes.push(node); }
  addEventListener(type, fn) { this.events.set(type, fn); }
  interact(type) { this.events.get(type)?.(); }
  remove() { this.removed = true; }
}
const mount = new Widget();
globalThis.document = { head: new Widget(), body: new Widget(), createElement: () => new Widget(), querySelector: () => mount };
const hudLife = createLifeModel({ storage: null, initial: { hunger: 10 } });
const alerts = [], requested = [];
let hasJobs = false, inventoryOpened = false, allowed = false;
const hud = createLifeHud({
  life: hudLife,
  onNotice: (message) => alerts.push(message),
  onGender: (g) => { requested.push([g, hudLife.getState().gender]); return allowed; },
  onShowJobs: () => { hasJobs = true; },
  onInventory: () => { inventoryOpened = true; },
});
assert.equal(hud.root.hidden, true);
assert.equal(mount.childNodes[0], hud.root);
hud.setVisible(true);
assert.equal(hud.root.hidden, false);
assert.equal(alerts.length, 0);
hud.update(0.2);
assert.equal(alerts.length, 1, 'urgent warning first appears only after becoming visible');
hud.update(1);
assert.equal(alerts.length, 1, 'warning should not flood on every frame');
const selection = hud.root.querySelector('select');
selection.value = 'female';
selection.interact('change');
assert.deepEqual(requested, [['female','male']]);
assert.equal(hudLife.getState().gender, 'male');
assert.equal(selection.value, 'male');
allowed = true; selection.value = 'female'; selection.interact('change');
assert.equal(hudLife.getState().gender, 'female');
hud.root.querySelector('[data-life-jobs]').interact('click');
hud.root.querySelector('[data-life-inventory]').interact('click');
assert(hasJobs && inventoryOpened);
const firstWallet = hud.root.querySelector('.life-wallet').textContent;
hudLife.earnSatang(25);
hud.update(0.2);
assert.notEqual(hud.root.querySelector('.life-wallet').textContent, firstWallet);
hud.destroy();
assert(hud.root.removed && document.head.childNodes[0].removed);
delete globalThis.document;
console.log('PASS life HUD smoke: hidden-before-join, warnings, gender veto, jobs/inventory, live wallet');
