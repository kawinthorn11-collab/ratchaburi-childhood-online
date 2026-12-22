import * as THREE from '../vendor/three.module.min.js';

// Fictional neighbors. Keep IDs in sync with the conversation route.
// Coordinates are at the storefront edge of the pavement, outside the traffic lane.
const CAST = [
  {
    id: 'pa-sai', name: 'ป้าสาย', role: 'คนดูแลต้นไม้หน้าบ้าน',
    x: -9.9, z: -17, seat: false, hair: 'bun', glasses: false, prop: 'plant',
    skin: 0xc89973, shirt: 0x267d76, lower: 0x454355, style: 'skirt',
    greeting: 'แวะพักตรงนี้ก่อนได้นะ วันนี้เดินมาเป็นยังไงบ้าง',
    persona: 'ใจเย็น ตั้งใจฟัง ชวนพักหายใจหรือลองสังเกตเรื่องเล็ก ๆ รอบตัว ไม่รีบเสนอทางแก้',
  },
  {
    id: 'ta-ruang', name: 'ตาเรือง', role: 'ช่างซ่อมวิทยุเก่า',
    x: 10.1, z: -21, seat: true, hair: 'short', glasses: true, prop: 'radio',
    skin: 0xbb8966, shirt: 0x8192a6, lower: 0x605652, style: 'pants',
    greeting: 'เสียงวิทยุเบาหน่อยนะ มานั่งคุยกันได้',
    persona: 'พูดเรียบและตรงอย่างอ่อนโยน ถ้าอีกฝ่ายอยากลองแก้ปัญหา ช่วยหาก้าวเล็ก ๆ เพียงก้าวเดียว',
  },
  {
    id: 'yai-mali', name: 'ยายมะลิ', role: 'เพื่อนบ้านใต้ชายคา',
    x: 10.5, z: -45, seat: true, hair: 'bob', glasses: true, prop: 'cup',
    skin: 0xe6b490, shirt: 0xc46a7c, lower: 0x624656, style: 'skirt',
    greeting: 'ถ้ายังไม่อยากเล่า ก็นั่งรับลมกันสักพักได้นะ',
    persona: 'ให้พื้นที่ ไม่บังคับให้เล่า รับฟังโดยไม่ตัดสิน ใช้ภาษาไทยธรรมชาติและให้เวลาคู่สนทนา',
  },
  {
    id: 'loong-prasert', name: 'ลุงประเสริฐ', role: 'คนอ่านหนังสือพิมพ์ริมทาง',
    x: -10.55, z: -65, seat: true, hair: 'cap', glasses: false, prop: 'paper',
    skin: 0xb98666, shirt: 0xc7a360, lower: 0x4c5747, style: 'pants',
    greeting: 'เดินมาถึงนี่แล้ว ดีใจที่แวะมานะ',
    persona: 'มีอารมณ์ขันเบา ๆ เมื่อเข้ากับอารมณ์คู่สนทนา ชวนเห็นสิ่งเล็ก ๆ ที่ทำสำเร็จโดยไม่ลดทอนความรู้สึก',
  },
  {
    id: 'yai-lamai', name: 'ยายละไม', role: 'เพื่อนบ้านที่ชอบคุยเรื่องอาหารและตลาด',
    x: 10.25, z: -82.6, seat: false, hair: 'short', glasses: false, prop: 'basket',
    skin: 0xcf9d78, shirt: 0x825b99, lower: 0x433c49, style: 'skirt',
    greeting: 'กลิ่นกับข้าวบางทีก็ทำให้คิดถึงบ้าน วันนี้นึกถึงอะไรอยู่ไหม',
    persona: 'ชวนคุยเรื่องของกินและความทรงจำ ถ้าอีกฝ่ายคิดถึงบ้าน ให้ยอมรับความรู้สึกโดยไม่ตีความแทน',
  },
  {
    id: 'ta-chuen', name: 'ตาชื่น', role: 'เพื่อนบ้านริมถนน',
    x: -10.45, z: -107, seat: true, hair: 'short', glasses: true, prop: 'cup',
    skin: 0xdcb090, shirt: 0x5f8060, lower: 0x4c4750, style: 'pants',
    greeting: 'ตรงนี้ลมดี ถ้าอยากเล่าเรื่องดี ๆ สักเรื่อง ตาฟังนะ',
    persona: 'นิ่ง อบอุ่น ให้กำลังใจอย่างจริงใจ ชวนคุยความทรงจำดี ๆ แต่เคารพเมื่ออีกฝ่ายไม่อยากตอบ',
  },
];

const SHAPES = {
  box: new THREE.BoxGeometry(1, 1, 1),
  sphere: new THREE.SphereGeometry(1, 12, 8),
  tube: new THREE.CylinderGeometry(1, 1, 1, 10, 1),
  skirt: new THREE.CylinderGeometry(0.83, 1, 1, 12, 1),
  smile: new THREE.TorusGeometry(0.044, 0.010, 5, 14, Math.PI),
  glasses: new THREE.TorusGeometry(0.051, 0.009, 5, 14),
};

function materialCache() {
  const result = new Map();
  return (color, flat = false) => {
    const key = `${color}/${flat}`;
    if (!result.has(key)) {
      result.set(key, flat
        ? new THREE.MeshBasicMaterial({ color })
        : new THREE.MeshLambertMaterial({ color }));
    }
    return result.get(key);
  };
}

// Batch the static shapes by material within each animated joint. This keeps the
// facial features, clothes and props inexpensive without tying limbs together.
function batch(parent, material) {
  const parts = [];
  return {
    add(shape, materialColor, at, size, euler = [0, 0, 0], flat = false) {
      parts.push({ shape, materialColor, at, size, euler, flat });
    },
    finish(shadows = false) {
      const picks = new Map();
      const position = new THREE.Vector3();
      const normal = new THREE.Vector3();
      const dummy = new THREE.Object3D();
      const nMatrix = new THREE.Matrix3();
      for (const part of parts) {
        const meshMaterial = material(part.materialColor, part.flat);
        if (!picks.has(meshMaterial)) picks.set(meshMaterial, { pos: [], norm: [] });
        const out = picks.get(meshMaterial);
        const geometry = SHAPES[part.shape];
        const p = geometry.getAttribute('position');
        const n = geometry.getAttribute('normal');
        const index = geometry.getIndex();
        dummy.position.set(...part.at);
        dummy.rotation.set(...part.euler);
        dummy.scale.set(...part.size);
        dummy.updateMatrix();
        nMatrix.getNormalMatrix(dummy.matrix);
        for (let i = 0; i < (index ? index.count : p.count); i++) {
          const j = index ? index.getX(i) : i;
          position.fromBufferAttribute(p, j).applyMatrix4(dummy.matrix);
          normal.fromBufferAttribute(n, j).applyNormalMatrix(nMatrix);
          out.pos.push(position.x, position.y, position.z);
          out.norm.push(normal.x, normal.y, normal.z);
        }
      }
      for (const [mat, attributes] of picks) {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(attributes.pos, 3));
        g.setAttribute('normal', new THREE.Float32BufferAttribute(attributes.norm, 3));
        g.computeBoundingSphere();
        const m = new THREE.Mesh(g, mat);
        m.castShadow = shadows;
        parent.add(m);
      }
    },
  };
}

function placeProp(base, type) {
  const bx = 0.58;
  const brown = 0x815b42;
  if (type === 'plant') {
    base.add('tube', 0xb76d50, [bx, 0.13, -0.08], [0.16, 0.26, 0.16]);
    base.add('tube', 0x623c31, [bx, 0.249, -0.08], [0.15, 0.025, 0.15]);
    for (const i of [-1, 0, 1]) {
      base.add('sphere', i === 0 ? 0x66964c : 0x4b783d, [bx + i * 0.08, 0.37, -0.08],
        [0.05, 0.15, 0.047], [0, i * 0.6, -i * 0.64]);
    }
    return;
  }
  // A short side shelf beside the figure; the prop never takes the walkway.
  base.add('box', brown, [bx, 0.36, -0.02], [0.34, 0.05, 0.29]);
  for (const dx of [-0.12, 0.12]) {
    for (const dz of [-0.11, 0.07]) {
      base.add('box', brown, [bx + dx, 0.17, dz], [0.036, 0.34, 0.036]);
    }
  }
  if (type === 'radio') {
    base.add('box', 0x584035, [bx, 0.47, -0.02], [0.27, 0.16, 0.13]);
    base.add('box', 0xf0d7b2, [bx, 0.50, 0.047], [0.226, 0.043, 0.009]);
    base.add('sphere', 0x251e19, [bx + 0.08, 0.443, 0.05], [0.022, 0.022, 0.009]);
  } else if (type === 'paper') {
    base.add('box', 0xf3e9d8, [bx, 0.395, -0.027], [0.22, 0.026, 0.19], [0, -0.2, 0]);
    for (const dz of [-0.04, 0, 0.039]) {
      base.add('box', 0x888172, [bx, 0.41, -0.025 + dz], [0.15, 0.006, 0.008]);
    }
  } else if (type === 'basket') {
    base.add('tube', 0xa87645, [bx, 0.46, -0.02], [0.145, 0.15, 0.112]);
    base.add('tube', 0xcb9e63, [bx, 0.535, -0.02], [0.155, 0.029, 0.121]);
    base.add('sphere', 0xe2ae5c, [bx - 0.048, 0.53, 0], [0.056, 0.056, 0.056]);
    base.add('sphere', 0xa4a864, [bx + 0.051, 0.53, -0.024], [0.058, 0.058, 0.058]);
  } else {
    base.add('tube', 0x4a6d93, [bx, 0.455, -0.02], [0.052, 0.13, 0.052]);
    base.add('tube', 0xf2e0ba, [bx, 0.518, -0.02], [0.044, 0.007, 0.044]);
  }
}

function figure(data, material) {
  const root = new THREE.Group();
  root.name = `Thai street neighbor: ${data.name}`;
  const facing = data.x < 0 ? Math.PI / 2 : -Math.PI / 2;
  root.position.set(data.x, 0.12, data.z);
  root.rotation.y = facing;

  const body = new THREE.Group();
  body.name = 'ElderBody';
  root.add(body);
  const chest = new THREE.Group();
  chest.name = 'Breathing torso';
  const shouldersY = data.seat ? 0.89 : 1.19;
  chest.position.y = shouldersY;
  body.add(chest);
  const head = new THREE.Group();
  head.name = 'Look and blink';
  head.position.set(0, 0.34, 0.02);
  chest.add(head);

  const base = batch(root, material);
  const shoe = 0x594539;
  const wood = 0x845c42;
  const seatColor = data.id === 'ta-ruang' ? 0x3d6579 : wood;
  if (data.seat) {
    base.add('box', seatColor, [0, 0.405, -0.045], [0.51, 0.066, 0.39]);
    for (const x of [-0.18, 0.18]) {
      for (const z of [-0.17, 0.08]) base.add('tube', seatColor, [x, 0.20, z], [0.033, 0.4, 0.033]);
    }
    if (data.id === 'yai-mali' || data.id === 'ta-chuen') {
      for (const x of [-0.20, 0.20]) base.add('box', wood, [x, 0.53, -0.22], [0.045, 0.64, 0.05]);
      base.add('box', wood, [0, 0.72, -0.23], [0.47, 0.09, 0.042]);
    }
  }
  if (data.style === 'skirt' && !data.seat) {
    base.add('skirt', data.lower, [0, 0.43, 0.018], [0.255, 0.7, 0.15]);
    base.add('tube', 0x938062, [0, 0.10, 0.018], [0.254, 0.028, 0.151]);
  } else {
    for (const x of [-0.105, 0.105]) {
      if (data.seat) {
        base.add('sphere', data.lower, [x, 0.49, 0.13], [0.12, 0.10, 0.28]);
        base.add('tube', data.lower, [x, 0.23, 0.355], [0.085, 0.41, 0.087]);
      } else {
        base.add('tube', data.lower, [x, 0.44, 0.015], [0.092, 0.75, 0.1]);
      }
    }
  }
  for (const x of [-0.11, 0.11]) {
    const footZ = data.seat ? 0.40 : 0.09;
    base.add('box', shoe, [x, 0.037, footZ], [0.135, 0.064, 0.23]);
    base.add('sphere', data.skin, [x, 0.077, footZ + 0.022], [0.060, 0.033, 0.075]);
    base.add('box', shoe, [x, 0.101, footZ - 0.003], [0.13, 0.031, 0.065]);
  }
  placeProp(base, data.prop);
  base.finish(true);

  const top = batch(chest, material);
  top.add('sphere', data.shirt, [0, -0.16, 0], [0.248, 0.287, 0.161]);
  top.add('tube', data.skin, [0, 0.093, 0.018], [0.081, 0.14, 0.076]);
  top.add('box', 0xeff0d7, [-0.084, -0.137, 0.158], [0.078, 0.058, 0.017], [0, 0, -0.06]);
  top.add('box', data.shirt, [-0.081, -0.145, 0.164], [0.078, 0.047, 0.01], [0, 0, -0.06]);
  for (const side of [-1, 1]) {
    top.add('box', 0xede2cd, [side * 0.046, 0.026, 0.123], [0.071, 0.07, 0.018],
      [-0.10, 0, side * 0.32]);
  }
  top.finish(true);

  const face = batch(head, material);
  const hair = data.hair === 'short' ? 0x999b9a : 0xc6c3bc;
  const mouth = 0x723e35;
  const tint = new THREE.Color(data.skin).lerp(new THREE.Color(0xce695c), 0.35).getHex();
  face.add('sphere', data.skin, [0, 0, 0], [0.225, 0.234, 0.19]);
  face.add('sphere', hair, [0, 0.132, -0.059], [0.219, 0.137, 0.163]);
  for (const side of [-1, 1]) {
    face.add('sphere', data.skin, [side * 0.215, -0.006, -0.002], [0.038, 0.066, 0.047]);
    face.add('sphere', hair, [side * 0.18, 0.078, -0.035], [0.052, 0.123, 0.118]);
    face.add('sphere', tint, [side * 0.121, -0.052, 0.150], [0.045, 0.029, 0.027]);
    face.add('sphere', 0x766a65, [side * 0.079, 0.088, 0.182], [0.029, 0.009, 0.009],
      [0, 0, -side * 0.10]);
    if (data.glasses) face.add('glasses', 0x61483f, [side * 0.081, 0.03, 0.198], [1, 0.90, 1]);
  }
  if (data.glasses) face.add('box', 0x61483f, [0, 0.031, 0.20], [0.063, 0.012, 0.012]);
  face.add('sphere', data.skin, [0, -0.006, 0.193], [0.028, 0.023, 0.025]);
  face.add('smile', mouth, [0, -0.072, 0.177], [1.01, 0.78, 1], [0, 0, Math.PI]);
  if (data.hair === 'bun') {
    face.add('sphere', hair, [0, 0.111, -0.198], [0.108, 0.092, 0.093]);
    face.add('sphere', 0xa26f43, [0.076, 0.101, -0.19], [0.027, 0.026, 0.028]);
  } else if (data.hair === 'bob') {
    for (const side of [-1, 1]) {
      face.add('sphere', hair, [side * 0.172, -0.018, -0.061], [0.065, 0.147, 0.129]);
    }
  } else if (data.hair === 'cap') {
    face.add('sphere', 0x647b64, [0, 0.174, -0.015], [0.225, 0.113, 0.176]);
    face.add('sphere', 0x526951, [0, 0.141, 0.162], [0.192, 0.031, 0.125],
      [-0.1, 0, 0]);
  }
  face.finish(false);
  const eyes = new THREE.Group();
  eyes.name = 'Blink eyes';
  eyes.position.y = 0.035;
  head.add(eyes);
  const eyeMeshes = batch(eyes, material);
  for (const side of [-1, 1]) {
    eyeMeshes.add('sphere', 0x2e231f, [side * 0.081, 0, 0.182], [0.022, 0.026, 0.014]);
    eyeMeshes.add('sphere', 0xf6ebd9, [side * 0.081 + 0.005, 0.008, 0.194], [0.007, 0.007, 0.006], [0, 0, 0], true);
  }
  eyeMeshes.finish(false);

  function arm(side) {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.209, -0.055, 0.016);
    chest.add(shoulder);
    const bicep = batch(shoulder, material);
    bicep.add('sphere', data.shirt, [0, -0.065, 0], [0.074, 0.13, 0.076]);
    bicep.add('sphere', data.skin, [0, -0.169, 0.002], [0.055, 0.094, 0.057]);
    bicep.finish(false);
    const elbow = new THREE.Group();
    elbow.position.set(0, -0.213, 0.011);
    shoulder.add(elbow);
    const forearm = batch(elbow, material);
    forearm.add('sphere', data.skin, [0, -0.084, 0], [0.046, 0.107, 0.052]);
    forearm.add('sphere', data.skin, [0, -0.181, 0.004], [0.054, 0.062, 0.034]);
    forearm.add('sphere', data.skin, [-side * 0.042, -0.167, 0.016], [0.022, 0.041, 0.017], [0, 0, side * 0.36]);
    forearm.finish(false);
    return { shoulder, elbow };
  }
  const left = arm(-1);
  const right = arm(1);
  return { root, body, chest, head, eyes, left, right, facing };
}

function angleDiff(a, b) {
  return Math.atan2(Math.sin(a - b), Math.cos(a - b));
}
const clamp = THREE.MathUtils.clamp;
const lerp = THREE.MathUtils.lerp;
const approach = (from, to, dt, rate) => lerp(from, to, 1 - Math.exp(-dt * rate));

export function buildEldersV3(scene, world) {
  const group = new THREE.Group();
  group.name = 'V3 front-porch neighbors';
  scene.add(group);
  const material = materialCache();
  const npcs = [];
  const actors = [];
  const colliders = [];

  for (const [index, data] of CAST.entries()) {
    if (world?.isInsidePlayableArea && !world.isInsidePlayableArea(data.x, data.z)) continue;
    const c = {
      minX: data.x - 0.45, maxX: data.x + 0.45,
      minZ: data.z - 0.53, maxZ: data.z + 0.53,
    };
    if (world?.colliders?.some((old) => (
      c.minX < old.maxX && c.maxX > old.minX && c.minZ < old.maxZ && c.maxZ > old.minZ
    ))) continue;
    const actor = figure(data, material);
    group.add(actor.root);
    colliders.push(c);
    const { id, name, role, x, z, greeting, persona } = data;
    npcs.push({ id, name, role, x, z, greeting, persona, radius: 3 });
    actors.push({
      ...actor, x, z, seated: data.seat, phase: 1.17 + index * 0.86,
      near: false, lastWave: -20, wave: 0, idleOnly: false,
    });
  }

  function update(dt, elapsed, playerX, playerZ) {
    const step = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.08);
    const time = Number.isFinite(elapsed) ? elapsed : 0;
    const validPlayer = Number.isFinite(playerX) && Number.isFinite(playerZ);
    for (const a of actors) {
      const dx = validPlayer ? playerX - a.x : Infinity;
      const dz = validPlayer ? playerZ - a.z : Infinity;
      const dist2 = dx * dx + dz * dz;
      const near = dist2 < (a.near ? 6 * 6 : 4.8 * 4.8);
      // Skip remote animation on the long route instead of updating all joints every frame.
      if (dist2 > 36 * 36 && a.idleOnly) continue;
      a.idleOnly = dist2 > 36 * 36;
      if (near && !a.near && time - a.lastWave > 8) {
        a.lastWave = time;
        a.wave = 2.1;
      }
      a.near = near;
      const look = near ? angleDiff(Math.atan2(dx, dz), a.facing) : 0;
      a.body.rotation.y = approach(a.body.rotation.y, clamp(look, -0.36, 0.36), step, 5);
      a.head.rotation.y = approach(a.head.rotation.y,
        clamp(look - a.body.rotation.y, -0.38, 0.38), step, 7);
      a.head.rotation.z = Math.sin(time * 1.025 + a.phase) * (near ? 0.033 : 0.023);
      a.head.rotation.x = near ? -0.033 : Math.sin(time * 1.26 + a.phase) * 0.027;
      a.chest.scale.y = 1 + Math.sin(time * 1.9 + a.phase) * 0.018;
      const blink = ((time + a.phase) % 4.64 + 4.64) % 4.64;
      a.eyes.scale.y = blink < 0.145 ? 1 - Math.sin(blink / 0.145 * Math.PI) * 0.90 : 1;

      const leftRest = a.seated ? -0.65 : -0.06;
      a.left.shoulder.rotation.x = leftRest + Math.sin(time * 1.24 + a.phase) * 0.034;
      a.left.shoulder.rotation.z = -0.13;
      a.left.elbow.rotation.x = a.seated ? -0.53 : -0.10;

      a.wave = Math.max(0, a.wave - step);
      const waveTime = 2.1 - a.wave;
      const pose = a.wave > 0 && !a.idleOnly ? Math.min(1, waveTime / 0.34, a.wave / 0.52) : 0;
      a.right.shoulder.rotation.z = 0.19 + pose * (1.57 + 0.10 * Math.sin(waveTime * 11));
      a.right.shoulder.rotation.x = lerp(a.seated ? -0.55 : -0.13, -0.35, pose);
      a.right.elbow.rotation.z = pose * (0.75 + 0.28 * Math.sin(waveTime * 11 + a.phase));
      a.right.elbow.rotation.x = lerp(a.seated ? -0.51 : -0.08, -0.50, pose);
    }
  }

  return { npcs, update, colliders };
}
