/** Local, single-browser life state. Wallet amounts are integer satang. */
export const LIFE_STORAGE_KEY = 'ratchaburi.daily-life.v1';
export const LIFE_DEFAULTS = Object.freeze({
  hunger: 90, thirst: 90, bladder: 10, bowel: 10, balanceSatang: 10000, gender: 'male',
});
const FIELDS = ['hunger', 'thirst', 'bladder', 'bowel'];
const SAVE_INTERVAL = 12;
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const finite = (value, fallback) => typeof value === 'number' && Number.isFinite(value) ? value : fallback;
const validGender = (x) => x === 'male' || x === 'female';
const positiveSatang = (n) => Number.isSafeInteger(n) && n > 0;
const numberIn = (v, fallback, lo, hi) => clamp(finite(v, fallback), lo, hi);

function defaultStorage() {
  try { return globalThis.localStorage || null; } catch { return null; }
}

function restore(storage) {
  try {
    const raw = storage?.getItem(LIFE_STORAGE_KEY);
    const data = raw ? JSON.parse(raw) : null;
    return data && typeof data === 'object' && !Array.isArray(data) ? data : {};
  } catch { return {}; }
}

export function createLifeModel({ storage = defaultStorage(), initial = {} } = {}) {
  const seed = { ...LIFE_DEFAULTS, ...initial, ...restore(storage) };
  const state = {};
  for (const key of FIELDS) state[key] = numberIn(seed[key], LIFE_DEFAULTS[key], 0, 100);
  state.balanceSatang = Number.isSafeInteger(seed.balanceSatang) && seed.balanceSatang >= 0
    ? seed.balanceSatang : LIFE_DEFAULTS.balanceSatang;
  state.gender = validGender(seed.gender) ? seed.gender : LIFE_DEFAULTS.gender;

  let unsavedSeconds = 0;
  let dirty = false;

  function save() {
    try {
      if (!storage) return false;
      storage.setItem(LIFE_STORAGE_KEY, JSON.stringify(state));
      dirty = false;
      unsavedSeconds = 0;
      return true;
    } catch { return false; }
  }
  function updateNeeds(h, t, bladder, bowel) {
    const next = [h, t, bladder, bowel];
    for (let i = 0; i < FIELDS.length; i++) {
      const k = FIELDS[i], n = clamp(next[i], 0, 100);
      if (state[k] !== n) { state[k] = n; dirty = true; }
    }
  }
  function tick(dt, { exertion = 0, working = false } = {}) {
    if (typeof dt !== 'number' || !Number.isFinite(dt) || dt <= 0) return;
    // dt is elapsed game seconds. Exertion 0–1 scales hunger/thirst more
    // than bathroom needs. No offline progression, knockout, or death.
    const e = exertion === true ? 1 : numberIn(exertion, 0, 0, 1);
    const work = working === true ? 1 : 0;
    updateNeeds(
      state.hunger - dt * 0.075 * (1 + 0.62 * e + 0.30 * work),
      state.thirst - dt * 0.1 * (1 + 0.92 * e + 0.36 * work),
      state.bladder + dt * 0.045 * (1 + 0.12 * e + 0.10 * work),
      state.bowel + dt * 0.025 * (1 + 0.08 * e + 0.08 * work),
    );
    unsavedSeconds += dt;
    if (dirty && unsavedSeconds >= SAVE_INTERVAL) {
      if (!save()) unsavedSeconds = 0; // Storage may be blocked; keep the session playable.
    }
  }
  function consume({ food = 0, water = 0 } = {}) {
    const bite = numberIn(food, 0, 0, 100);
    const sip = numberIn(water, 0, 0, 100);
    if (!bite && !sip) return false;
    updateNeeds(
      state.hunger + bite, state.thirst + sip,
      state.bladder + sip * 0.54 + bite * 0.065,
      state.bowel + bite * 0.49 + sip * 0.035,
    );
    save();
    return true;
  }
  function relieve(kind) {
    if (kind !== 'urine' && kind !== 'bowel' && kind !== 'both') return false;
    updateNeeds(state.hunger, state.thirst,
      kind === 'urine' || kind === 'both' ? 0 : state.bladder,
      kind === 'bowel' || kind === 'both' ? 0 : state.bowel);
    save();
    return true;
  }
  function earnSatang(n) {
    if (!positiveSatang(n) || n > Number.MAX_SAFE_INTEGER - state.balanceSatang) return false;
    state.balanceSatang += n; dirty = true; save();
    return true;
  }
  function spendSatang(n) {
    if (!positiveSatang(n) || state.balanceSatang < n) return false;
    state.balanceSatang -= n; dirty = true; save();
    return true;
  }
  function setGender(gender) {
    if (!validGender(gender)) return false;
    if (state.gender !== gender) { state.gender = gender; dirty = true; save(); }
    return true;
  }
  function speedMultiplier({ sprint = false, bike = false } = {}) {
    const intensity = clamp(Math.max(
      (29 - state.hunger) / 29, (30 - state.thirst) / 30,
      (state.bladder - 74) / 26, (state.bowel - 74) / 26,
    ), 0, 1);
    return 1 - intensity * (bike ? (sprint ? 0.17 : 0.13) : (sprint ? 0.26 : 0.19));
  }

  return {
    tick, consume, relieve, earnSatang, spendSatang, setGender, speedMultiplier, save,
    getState: () => ({ ...state }),
  };
}

const HUD_CSS = `
[data-life-hud][hidden] {display:none!important}
[data-life-hud] {box-sizing:border-box;width:min(262px,100%);margin-top:1px;padding:7px 8px 7px;
  color:#22332c;background:#fff4dceF;border:2px solid #6d503a;border-radius:8px;
  box-shadow:2px 3px 0 #35281959;pointer-events:auto;font-family:inherit;font-weight:700;line-height:1.25}
[data-life-hud] .life-top {display:flex;align-items:center;gap:5px;justify-content:space-between;margin-bottom:4px}
[data-life-hud] .life-wallet {font-size:13px;min-width:0;overflow:hidden;text-overflow:ellipsis;
  font-variant-numeric:tabular-nums;color:#174b35;white-space:nowrap}
[data-life-hud] .life-quick {display:flex;gap:4px;align-items:center}
[data-life-hud] :is(button,select) {font:inherit;font-size:11px;height:25px;box-sizing:border-box;background:#f9e9c6;
  color:#3d3126;border:1px solid #a07b59;border-radius:4px;padding:0 5px;cursor:pointer}
[data-life-hud] button {padding:0 7px}
[data-life-hud] :is(button,select):focus-visible {outline:2px solid #1b6864;outline-offset:2px}
[data-life-hud] .life-grid {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px 9px}
[data-life-hud] .life-gauge {display:grid;grid-template-rows:auto 5px;gap:2px;min-width:0}
[data-life-hud] .life-caption {display:flex;justify-content:space-between;align-items:center;gap:2px;font-size:10.5px;white-space:nowrap}
[data-life-hud] .life-value {color:#495951;font-variant-numeric:tabular-nums}
[data-life-hud] .life-track {height:5px;background:#dce2cb;border-radius:3px;overflow:hidden}
[data-life-hud] .life-fill {height:100%;width:0;background:#3c8a63;border-radius:3px;transition:width .14s linear}
[data-life-hud] .life-gauge[data-need=thirst] .life-fill {background:#497f99}
[data-life-hud] .life-gauge[data-need=bladder] .life-fill {background:#b19a66}
[data-life-hud] .life-gauge[data-need=bowel] .life-fill {background:#a47765}
[data-life-hud] .life-gauge[data-warning="1"] .life-fill {background:#c27d27}
[data-life-hud] .life-gauge[data-warning="2"] .life-fill {background:#a94737}
[data-life-hud] .life-gauge:not([data-warning="0"]) .life-value {color:#883b27}
[data-life-hud].life-floating {position:fixed;top:86px;left:max(10px,env(safe-area-inset-left));z-index:21}
@media (max-height:440px) and (orientation:landscape) {
  [data-life-hud] {width:min(237px,100%);padding:5px 6px}
  [data-life-hud] :is(button,select) {height:27px}
}
`;
const HUD_TEXT = {
  hunger: { title: 'ความอิ่ม', caution: 'เริ่มหิวแล้ว หาอะไรรองท้องได้ที่ร้านหรือแผงขายอาหาร', urgent: 'หิวมาก ลองหาอะไรกินก่อนเดินทางต่อ' },
  thirst: { title: 'ความชุ่มน้ำ', caution: 'เริ่มคอแห้ง อย่าลืมหาน้ำดื่ม', urgent: 'กระหายน้ำมาก ลองแวะหาน้ำดื่มก่อน' },
  bladder: { title: 'ปวดฉี่', caution: 'เริ่มปวดฉี่ ลองมองหาป้ายห้องน้ำ', urgent: 'ปวดฉี่มากแล้ว แวะเข้าห้องน้ำได้เลย' },
  bowel: { title: 'ปวดอึ', caution: 'เริ่มปวดอึ ลองมองหาป้ายห้องน้ำ', urgent: 'ปวดอึมากแล้ว แวะเข้าห้องน้ำได้เลย' },
};
const baht = new Intl.NumberFormat('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const urgentLevel = (key, n) => key === 'bladder' || key === 'bowel'
  ? n >= 90 ? 2 : n >= 74 ? 1 : 0
  : n <= 13 ? 2 : n <= 28 ? 1 : 0;

export function createLifeHud({ life, onNotice, onGender, onShowJobs, onInventory } = {}) {
  if (!life || typeof document === 'undefined') return { root: null, setVisible() {}, update() {}, destroy() {} };
  const root = document.createElement('section');
  root.setAttribute('data-life-hud', '');
  root.setAttribute('aria-label', 'ความต้องการประจำวันและเงินในกระเป๋า');
  root.hidden = true;
  const style = document.createElement('style');
  style.textContent = HUD_CSS;
  document.head.append(style);
  root.innerHTML = `
    <div class="life-top">
      <span class="life-wallet" aria-label="เงินในกระเป๋า"></span>
      <div class="life-quick">
        <label><select aria-label="เลือกเพศตัวละคร"><option value="male">ชาย</option><option value="female">หญิง</option></select></label>
        <button type="button" data-life-jobs aria-label="เปิดกระดานงานพาร์ตไทม์">หางาน</button>
        <button type="button" data-life-inventory aria-label="เปิดของที่ซื้อ">ของที่ซื้อ</button>
      </div>
    </div><div class="life-grid"></div>
  `;
  const wallet = root.querySelector('.life-wallet');
  const grid = root.querySelector('.life-grid');
  const gender = root.querySelector('select');
  const jobs = root.querySelector('[data-life-jobs]');
  const inventory = root.querySelector('[data-life-inventory]');
  jobs.hidden = typeof onShowJobs !== 'function';
  inventory.hidden = typeof onInventory !== 'function';

  const rows = {};
  const previous = Object.fromEntries(FIELDS.map((key) => [key, 0]));
  let lastWallet = -1;
  let displayWait = 0;
  let noticeWait = 0;

  for (const key of FIELDS) {
    const row = document.createElement('div');
    row.className = 'life-gauge';
    row.dataset.need = key; row.dataset.warning = '0';
    row.innerHTML = `
      <div class="life-caption"><span>${HUD_TEXT[key].title}</span><span class="life-value" aria-hidden="true"></span></div>
      <div class="life-track" role="meter" aria-label="${HUD_TEXT[key].title}" aria-valuemin="0" aria-valuemax="100"><div class="life-fill"></div></div>
    `;
    grid.append(row);
    rows[key] = { row, value: row.querySelector('.life-value'), track: row.querySelector('.life-track'),
      fill: row.querySelector('.life-fill'), last: -1 };
  }

  gender.addEventListener('change', () => {
    const selected = gender.value;
    if (!validGender(selected) || onGender?.(selected) === false) {
      gender.value = life.getState().gender;
      return;
    }
    life.setGender(selected);
  });
  jobs.addEventListener('click', () => onShowJobs?.());
  inventory.addEventListener('click', () => onInventory?.());
  const mount = document.querySelector('#hud-top .hud-left-stack');
  if (!mount) root.classList.add('life-floating');
  (mount || document.body).append(root);
  const pageHide = () => life.save();
  globalThis.addEventListener?.('pagehide', pageHide);

  function update(dt = 0, force = false) {
    if (root.hidden && !force) return;
    displayWait += finite(dt, 0);
    noticeWait = Math.max(0, noticeWait - finite(dt, 0));
    if (!force && displayWait < 0.16) return;
    displayWait = 0;
    const state = life.getState();
    let warn = null;
    for (const key of FIELDS) {
      const value = Math.round(state[key]);
      const meter = rows[key];
      const level = urgentLevel(key, state[key]);
      const reset = key === 'bladder' || key === 'bowel' ? state[key] < 65 : state[key] > 35;
      if (reset) previous[key] = 0;
      if (!force && !noticeWait && level > previous[key] && (!warn || level > warn.level)) warn = { key, level };
      if (meter.last === value && meter.row.dataset.warning === String(level)) continue;
      meter.last = value;
      meter.value.textContent = value + '%';
      meter.fill.style.width = value + '%';
      meter.row.dataset.warning = String(level);
      meter.track.setAttribute('aria-valuenow', String(value));
    }
    if (lastWallet !== state.balanceSatang) {
      lastWallet = state.balanceSatang;
      wallet.textContent = '฿' + baht.format(lastWallet / 100);
      wallet.setAttribute('aria-label', 'เงินในกระเป๋า ' + baht.format(lastWallet / 100) + ' บาท');
    }
    if (gender.value !== state.gender) gender.value = state.gender;
    if (warn) {
      previous[warn.key] = warn.level;
      noticeWait = warn.level === 2 ? 7 : 11;
      onNotice?.(HUD_TEXT[warn.key][warn.level === 2 ? 'urgent' : 'caution']);
    }
  }
  function setVisible(show) {
    root.hidden = !show;
    if (show) update(0, true);
  }
  function destroy() {
    globalThis.removeEventListener?.('pagehide', pageHide);
    life.save();
    root.remove(); style.remove();
  }
  update(0, true);
  return { root, setVisible, update, destroy };
}
