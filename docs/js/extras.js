import * as THREE from '../vendor/three.module.min.js';

export const PIER = { x: 62, z0: 20.5, z1: 26, half: 1.6 };
export const inPier = (x, z) => Math.abs(x - PIER.x) <= PIER.half && z > PIER.z0 - 0.3 && z <= PIER.z1;

function makeAlleyPaverTexture() {
  const cv = document.createElement('canvas');
  cv.width = 256;
  cv.height = 256;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#c4ae8f';
  ctx.fillRect(0, 0, 256, 256);
  const rows = 8, cols = 4;
  const rh = 256 / rows, cw = 256 / cols;
  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * (cw * 0.5);
    for (let c = -1; c <= cols; c++) {
      const shade = 182 + ((r * 19 + c * 31) & 15) - 8;
      ctx.fillStyle = `rgb(${shade}, ${Math.round(shade * 0.88)}, ${Math.round(shade * 0.72)})`;
      ctx.fillRect(c * cw + off + 2, r * rh + 2, cw - 4, rh - 4);
    }
  }
  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(65,50,35,0.08)' : 'rgba(255,250,238,0.08)';
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(14, 3);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeWarmHalo(hexColor = 0xffcf66, size = 1.15) {
  const cv = document.createElement('canvas');
  cv.width = 64;
  cv.height = 64;
  const ctx = cv.getContext('2d');
  const col = new THREE.Color(hexColor);
  const r = Math.round(col.r * 255), g = Math.round(col.g * 255), b = Math.round(col.b * 255);
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0.0, `rgba(${r},${g},${b},0.88)`);
  grad.addColorStop(0.45, `rgba(${r},${g},${b},0.34)`);
  grad.addColorStop(1.0, `rgba(${r},${g},${b},0.0)`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(cv);
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    opacity: 0.12,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const sp = new THREE.Sprite(mat);
  sp.scale.set(size, size, 1);
  return sp;
}

export function buildExtras(scene, world) {
  const mats = new Map(), geo = new THREE.BoxGeometry(1, 1, 1), ball = new THREE.SphereGeometry(1, 10, 8);
  const mat = (c, rough = 0.78, metal = 0.04) => {
    const key = `${c}_${rough}_${metal}`;
    if (!mats.has(key)) mats.set(key, new THREE.MeshStandardMaterial({ color: c, roughness: rough, metalness: metal }));
    return mats.get(key);
  };
  const add = (p, g, c, x, y, z, sx, sy, sz, rough = 0.78, metal = 0.04) => {
    const m = new THREE.Mesh(g, mat(c, rough, metal));
    m.position.set(x, y, z);
    m.scale.set(sx, sy, sz);
    m.castShadow = m.receiveShadow = true;
    p.add(m);
    return m;
  };
  const box = (p, c, ...a) => add(p, geo, c, ...a);
  const orb = (p, c, x, y, z, r) => add(p, ball, c, x, y, z, r, r, r);
  const swingers = [], swimming = [], rings = [], tubFish = [];

  const sign = (p, text, color) => {
    const cv = document.createElement('canvas'); cv.width = 512; cv.height = 96;
    const c = cv.getContext('2d');
    c.fillStyle = color; c.fillRect(0, 0, 512, 96);
    c.strokeStyle = '#f5dfb3'; c.lineWidth = 5; c.strokeRect(5, 5, 502, 86);
    c.fillStyle = '#fff6df'; c.font = 'bold 42px Sarabun, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(text, 256, 50);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 0.68), new THREE.MeshBasicMaterial({ map: t, side: THREE.DoubleSide }));
    m.position.set(0, 2.85, 0.95); p.add(m);
  };

  // หน้าร้านทุกร้านหันไป +z พร้อมคุณตาคุณยายโมเดลอบอุ่นเฉพาะทาง (ไม่ใช่โมเดลผู้เล่น)
  function shop(id, x, z, name, awning, foodType, foodLabel, story, elderCfg) {
    const g = new THREE.Group(); g.position.set(x, 0.1, z); scene.add(g);
    for (const px of [-1.8, 1.8]) box(g, 0x6b3e26, px, 1.4, 0.8, 0.12, 2.8, 0.12);
    box(g, awning, 0, 2.6, 0.2, 4, 0.12, 1.8).rotation.x = 0.16;
    box(g, 0x8a5a36, 0, 0.45, 0.6, 3.4, 0.9, 0.8);
    sign(g, name, '#7a2e22');

    // Hanging warm lamp with glow halo + wind sway
    const lamp = new THREE.Group(); lamp.position.set(1.5, 2.45, 1.05); g.add(lamp);
    const l = orb(lamp, 0xffcf66, 0, -0.35, 0, 0.18);
    l.material = new THREE.MeshBasicMaterial({ color: 0xffdf80 });
    const halo = makeWarmHalo(0xffcf66, 1.15);
    halo.position.set(0, -0.35, 0);
    lamp.add(halo);
    if (world.animated && world.animated.porchHalos) world.animated.porchHalos.push(halo);
    swingers.push({ o: lamp, phase: x });

    // Dedicated warm elderly grandpa/grandma character (with correct gender, hairstyle, Thai clothes & greeting)
    if (world.createElderVendor) {
      const ev = world.createElderVendor({
        hairStyle: elderCfg.hairStyle,
        glasses: elderCfg.glasses,
        holdsFan: elderCfg.holdsFan,
        holdsLadle: elderCfg.holdsLadle,
        shirtColor: elderCfg.shirtColor,
        apronColor: elderCfg.apronColor,
        lowerColor: elderCfg.lowerColor,
        greeting: elderCfg.greeting,
        phase: x * 0.4,
      });
      ev.root.position.set(0, 0, -0.25);
      g.add(ev.root);
    }

    world.colliders.push({ minX: x - 1.8, maxX: x + 1.8, minZ: z - 0.5, maxZ: z + 1.05 });
    world.marketStalls.push({ id, name, x, z: z + 1.8, foodType, foodLabel, story });
    return g;
  }

  // Bump-mapped stone/brick market alley floor behind Koikee Old Market
  const z = -7.5;
  const alleyTex = makeAlleyPaverTexture();
  const alleyFloor = new THREE.Mesh(
    new THREE.BoxGeometry(56, 0.1, 11),
    new THREE.MeshStandardMaterial({ map: alleyTex, bumpMap: alleyTex, bumpScale: 0.08, roughness: 0.88 })
  );
  alleyFloor.position.set(58, 0.04, -6);
  alleyFloor.receiveShadow = true;
  scene.add(alleyFloor);

  // Pan-fried rice shop: slab, three walls and a genuine doorway open to +z.
  const foodX = 38;
  const food = new THREE.Group();
  const roomOccluders = [];
  const inDiningRoom = (x,z0) => Math.abs(x-foodX)<2.65 && z0>z-3.1 && z0<z+2.16;
  food.position.set(foodX, 0.1, z);
  scene.add(food);
  const solid = (color, x, y, dz, w, h, d) => {
    const mesh=box(food, color, x, y, dz, w, h, d);
    world.colliders.push({ minX: foodX+x-w/2, maxX: foodX+x+w/2, minZ: z+dz-d/2, maxZ: z+dz+d/2 });
    return mesh;
  };
  box(food, 0xb08756, 0, -0.05, -.35, 5.35, .15, 5.1);
  for (let iz=0; iz<7; iz++) for (let ix=0; ix<8; ix++) {
    box(food, (ix+iz)%2 ? 0xb27b54 : 0xe0ad76, (ix-3.5)*.645,.031, (iz-3)*.70-.35, .636,.018,.69);
  }
  for (const sx of [-1,1]) {
    roomOccluders.push(solid(0xd0a776, sx*2.62,1.53,-.38,.18,3.1,5.2));
    roomOccluders.push(solid(0xb58159, sx*1.97,1.48,2.16,1.38,2.96,.16));
    roomOccluders.push(box(food, 0x704133,sx*1.26,1.42,2.24,.12,2.84,.17));
  }
  solid(0xc79967,0,1.53,-2.95,5.34,3.10,.17);
  roomOccluders.push(box(food,0x82382c,0,3.32,-.38,5.76,.22,5.58));
  for (let j=0;j<7;j++) roomOccluders.push(box(food, j%2 ? 0xbe653e : 0xb6593b, 0,3.48,-2.75+j*.79,5.90,.13,.77));
  roomOccluders.push(box(food,0x6d3e2b,0,2.96,2.21,5.46,.26,.18));
  sign(food, 'ครัวป้าแจ่ม ตามสั่ง', '#7a2e22');
  food.children.at(-1).position.set(0,3.01,2.36);
  roomOccluders.push(food.children.at(-1));
  for (const x of [-1.48,1.48]) {
    const bulb=orb(food,0xffc567,x,2.48,.55,.11); bulb.material=new THREE.MeshBasicMaterial({color:0xffd986});
    const halo=makeWarmHalo(0xffcc77,.85); halo.position.copy(bulb.position); food.add(halo);
    const light=new THREE.PointLight(0xffbe77,.68,5.4,1.8); light.position.copy(bulb.position); food.add(light);
    world.registerNightLight?.(light,.25,.80,1.45);
  }
  solid(0x865038,1.58,.47,-.87,1.33,.92,1.18);
  box(food,0xbf8351,1.58,.99,-.87,1.45,.12,1.28);
  orb(food,0x343036,1.57,1.10,-.99,.27).scale.y=.13;
  orb(food,0x3b8350,1.93,1.08,-.61,.10);
  if (world.createElderVendor) {
    const vendor=world.createElderVendor({ hairStyle:'bun', glasses:true, holdsLadle:true, shirtColor:0xf2b39b,
      apronColor:0xfff5e0, lowerColor:0x5c3e4c, greeting:'กะเพราไข่ดาวร้อน ๆ จ้า~', phase:foodX*.4 });
    vendor.root.position.set(1.65,0,-1.90); food.add(vendor.root);
  }
  world.marketStalls.push({id:'x-food',name:'ครัวป้าแจ่ม ตามสั่ง',x:foodX+1.50,z:z+.20,reach:1.50,menuId:'restaurant',
    story:'เดินเข้าร้าน เลือกอาหารร้อน ๆ แล้วนั่งที่โต๊ะไม้'});
  const tableX=-1.49, tableZ=-.73;
  solid(0x865038,tableX,.78,tableZ,1.22,.12,.84);
  for (const dx of [-.48,.48]) for (const dz of [-.29,.29]) {
    box(food,0x71432e,tableX+dx,.39,tableZ+dz,.095,.76,.10);
  }
  box(food,0x9d4639,tableX,.852,tableZ,.39,.025,.78);
  for (const direction of [-1,1]) {
    const seatZ=tableZ+direction*.77, seatRot=direction===1 ? Math.PI : 0;
    solid(0x987052,tableX,.42,seatZ,.44,.085,.42);
    for (const dx of [-.15,.15]) for (const dz of [-.14,.14]) {
      box(food,0x845539,tableX+dx,.215,seatZ+dz,.066,.43,.067);
    }
    world.diningTables.push({id:'x-food-seat-'+direction,label:'ครัวป้าแจ่ม', x:foodX+tableX+1.27,z:z+seatZ,
      seatX:foodX+tableX,seatZ:z+seatZ,seatRot,reach:.95,mealX:foodX+tableX,mealY:.95,
      mealZ:z+tableZ+direction*.21,exitX:foodX+tableX+1.49,exitZ:z+seatZ});
  }

  const cloth = shop('x-cloth', 45, z, 'ร้านผ้ายายศรี', 0x3f7f8f, 'bag', 'ถุงผ้าลายดอก', 'เสื้อคอกระเช้าและผ้าถุงหลากสี', {
    hairStyle: 'bob', glasses: true, holdsFan: true, shirtColor: 0x9cd4d9, apronColor: 0xfcf6e8, lowerColor: 0x3f546b, greeting: 'เสื้อคอกระเช้า ผ้าถุงสวย ๆ จ้า',
  });
  box(cloth, 0x555555, -0.8, 2.15, 0.75, 1.8, 0.05, 0.05, 0.4, 0.5);
  [0xe66f7c, 0xf2b84b, 0x5b9bd5, 0x7ab87a, 0xa678b8].forEach((c, i) => {
    const s = new THREE.Group(); s.position.set(-1.55 + i * 0.37, 2.12, 0.75); cloth.add(s);
    box(s, c, 0, -0.38, 0, 0.3, 0.65, 0.12); swingers.push({ o: s, phase: i });
    box(cloth, c, 0.4 + (i % 3) * 0.4, 0.98 + Math.floor(i / 3) * 0.12, 0.65, 0.35, 0.11, 0.45);
  });
  add(cloth, new THREE.ConeGeometry(1, 1, 12), 0xc44f6a, 2.25, 0.8, 0.7, 0.35, 1.2, 0.35);
  orb(cloth, 0xe8cfae, 2.25, 1.6, 0.7, 0.18);

  const freshSpecs = [
    ['x-pork1', 52, 'เขียงหมูลุงชัย', true, {
      hairStyle: 'hat', glasses: true, holdsFan: false, shirtColor: 0xe3d6bd, apronColor: 0x586b7d, lowerColor: 0x3b3834, greeting: 'หมูสามชั้นสด ๆ เลยหลาน!',
    }],
    ['x-veg1', 59, 'ผักสดป้าน้อย', false, {
      hairStyle: 'bun', glasses: false, holdsFan: true, shirtColor: 0xb4deb4, apronColor: 0xfff8eb, lowerColor: 0x3d5442, greeting: 'ผักสวนครัวเก็บใหม่ ๆ จ้า',
    }],
    ['x-pork2', 66, 'หมูสดเจ๊หงส์', true, {
      hairStyle: 'bob', glasses: true, holdsFan: false, shirtColor: 0xf0c2cb, apronColor: 0xf7eee0, lowerColor: 0x523945, greeting: 'ซี่โครงหมูคัดอย่างดีเลยจ้า',
    }],
    ['x-veg2', 73, 'สวนผักตาบุญ', false, {
      hairStyle: 'hat', glasses: false, holdsFan: true, shirtColor: 0xd9e0c5, apronColor: 0x7d5d3b, lowerColor: 0x424035, greeting: 'มะเขือ กะเพรา สดจากสวนตาเอง',
    }],
  ];

  freshSpecs.forEach(([id, x, name, pork, elderCfg]) => {
    const g = shop(id, x, z, name, pork ? 0xb23a3a : 0x4f8a3d, 'bag', pork ? 'หมูสด' : 'ผักสด', 'ของสดจากตลาดเช้าริมแม่กลอง', elderCfg);
    if (pork) {
      box(g, 0xc99a62, -0.6, 0.98, 0.7, 1.1, 0.14, 0.6);
      for (let i = 0; i < 3; i++) {
        box(g, 0xd9757a, -0.95 + i * 0.35, 1.14, 0.7, 0.28, 0.18, 0.4, 0.45);
        box(g, 0xf3dcc8, -0.95 + i * 0.35, 1.25, 0.7, 0.28, 0.05, 0.4, 0.5);
      }
      for (let i = 0; i < 4; i++) box(g, 0xc4565c, 0.35 + i * 0.3, 2.05, 0.8, 0.18, 0.7, 0.1, 0.45);
      box(g, 0x9fd0df, 1.2, 1.08, 0.65, 0.6, 0.35, 0.45, 0.35);
    } else {
      [0x4f9a3a, 0xd94b35, 0xef8a2b, 0x7b4a8c, 0xa8cf5a].forEach((c, i) => {
        box(g, 0xb8864b, -1.35 + i * 0.6, 0.98, 0.65, 0.52, 0.14, 0.6);
        for (let j = 0; j < 6; j++) orb(g, c, -1.5 + i * 0.6 + (j % 3) * 0.15, 1.12, 0.52 + Math.floor(j / 3) * 0.22, 0.1);
      });
    }
    const scale = new THREE.Group(); scale.position.set(-1.45, 2.45, 0.9); g.add(scale);
    box(scale, 0x888888, 0, -0.3, 0, 0.03, 0.6, 0.03, 0.35, 0.6);
    orb(scale, 0xc9c9c9, 0, -0.65, 0, 0.17).scale.y = 0.06;
    swingers.push({ o: scale, phase: x });
  });

  // Warm evening/night PointLights illuminating the new market alley & pier
  if (world.registerNightLight) {
    for (const [lx, lz] of [[42, -4.5], [58, -4.5], [71, -4.5], [62, 23.5]]) {
      const pl = new THREE.PointLight(0xffbe66, 0, 20, 1.65);
      pl.position.set(lx, 3.4, lz);
      scene.add(pl);
      world.registerNightLight(pl, 0.0, 0.75, 1.65);
    }
  }

  // ท่าน้ำไม้ บันได ราวจับเชือก และโคมหัวเสา
  for (let pz = 20.6; pz < PIER.z1; pz += 0.45) box(scene, 0x9a6a42, PIER.x, 0.04, pz, 3.4, 0.12, 0.4);
  for (const px of [-1.6, 1.6]) {
    for (const pz of [21.0, 23.4, 25.8]) {
      box(scene, 0x5c3a22, PIER.x + px, 0.18, pz, 0.18, 2.1, 0.18);
    }
    // Rope handrail between pier posts
    box(scene, 0xc9a876, PIER.x + px, 1.02, 23.4, 0.055, 0.055, 4.8);
    // Warm glowing lantern on the front pier posts
    const pBulb = orb(scene, 0xffe49c, PIER.x + px, 1.32, 25.8, 0.13);
    pBulb.material = new THREE.MeshBasicMaterial({ color: 0xffe9a8 });
    const pHalo = makeWarmHalo(0xffd275, 1.25);
    pHalo.position.set(PIER.x + px, 1.32, 25.8);
    scene.add(pHalo);
    if (world.animated && world.animated.porchHalos) world.animated.porchHalos.push(pHalo);
  }
  for (let i = 1; i <= 4; i++) box(scene, 0x84572f, PIER.x, 0.02 - i * 0.16, PIER.z1 + i * 0.35, 3, 0.1, 0.34);

  const fish = (c) => {
    const f = new THREE.Group();
    orb(f, c, 0, 0, 0, 0.1).scale.set(0.08, 0.07, 0.2);
    const tail = add(f, new THREE.ConeGeometry(1, 1, 4), c, 0, 0, -0.26, 0.09, 0.16, 0.03);
    tail.rotation.x = Math.PI / 2; f.userData.tail = tail; return f;
  };

  // ร้านปลาปล่อยข้างท่าน้ำ (ตาสม หมวกสาน เสื้อผ้าฝ้ายสีฟ้า ผ้าขาวม้า)
  const stall = shop('x-fish', 56.5, 17.2, 'ปลาปล่อย ตาสม', 0x2f6f9f, 'fishbucket', 'ถังปลาปล่อย', 'ซื้อแล้วเดินไปปล่อยที่ท่าน้ำได้เลย', {
    hairStyle: 'hat', glasses: true, holdsFan: true, shirtColor: 0xb8d8eb, apronColor: 0xf6efe0, lowerColor: 0x3b4a59, greeting: 'ปล่อยปลาทำบุญริมแม่กลองนะหลาน',
  });
  for (const bx of [-0.9, 0.9]) {
    box(stall, 0x2e86ab, bx, 0.97, 0.65, 1.1, 0.14, 0.7, 0.35);
    for (let i = 0; i < 4; i++) {
      const f = fish(i % 2 ? 0xf08a3c : 0x55606a);
      stall.add(f);
      tubFish.push({ f, cx: bx, phase: i * 1.6 });
    }
  }

  const ringGeo = new THREE.RingGeometry(0.86, 1, 32);
  const ripple = (x, zz) => {
    const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xe8fbff, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.position.set(x, -0.46, zz); scene.add(m); rings.push({ m, t: 0 });
  };

  // วัสดุ PBR: เปลี่ยน Lambert เป็น Standard และใช้ลายผิวเป็น bump
  const upgraded = new Map();
  scene.traverse((o) => {
    const old = o.material;
    if (!o.isMesh || !old?.isMeshLambertMaterial) return;
    if (!upgraded.has(old)) upgraded.set(old, new THREE.MeshStandardMaterial({
      color: old.color, map: old.map, bumpMap: old.map, bumpScale: 0.06, roughness: 0.84, metalness: 0,
      transparent: old.transparent, opacity: old.opacity, side: old.side, emissive: old.emissive, emissiveMap: old.emissiveMap, emissiveIntensity: old.emissiveIntensity,
    }));
    o.material = upgraded.get(old);
  });

  // Time-of-day aware warm fill HemisphereLight (dims cleanly at night!)
  const extraHemi = new THREE.HemisphereLight(0xffe6c2, 0x6f7f55, 0.22);
  scene.add(extraHemi);
  if (world.registerNightLight) world.registerNightLight(extraHemi, 0.22, 0.14, 0.03);

  // ผิวน้ำเป็นคลื่นจริงแบบเบาแรง CPU (84x22 segments ~4x lighter on mobile)
  let river = null;
  scene.traverse((o) => { if (o.geometry?.type === 'PlaneGeometry' && o.geometry.parameters.width === 280) river = o; });
  if (river) {
    river.geometry = new THREE.PlaneGeometry(280, 56, 84, 22);
    if (river.material) {
      river.material.roughness = 0.14;
      river.material.metalness = 0.30;
    }
  }

  // ตลิ่งหิน เสาไม้กันตลิ่ง กอกก และกระสอบ–ตะกร้าหน้าตลาดเก่า
  const rnd = (i) => (Math.sin(i * 91.7) * 43758.5) % 1;
  for (let i = 0, x = -28; x < 88; x += 0.9, i++) {
    if (Math.abs(x - PIER.x) < 2.4) continue;
    orb(scene, [0x8d8578, 0x756d62, 0x9c9283][i % 3], x, -0.5, 22.9 + rnd(i) * 0.3, 0.28 + Math.abs(rnd(i + 3)) * 0.22).scale.y *= 0.6;
    if (i % 5 === 0) {
      // Classic wooden river pilings along the Mae Klong bank
      add(scene, new THREE.CylinderGeometry(0.11, 0.13, 1.35, 8), 0x5c3e26, x, -0.22, 23.1, 1, 1, 1, 0.88);
    }
    if (i % 4 === 0) for (let k = 0; k < 4; k++) {
      const reed = new THREE.Group(); reed.position.set(x + k * 0.12, -0.55, 23.4 + (k % 2) * 0.15); scene.add(reed);
      box(reed, k % 2 ? 0x5f8f3e : 0x7aa348, 0, 0.45, 0, 0.04, 0.9 + k * 0.1, 0.04);
      swingers.push({ o: reed, phase: x + k });
    }
  }
  for (let x = 34; x <= 84; x += 10) {
    orb(scene, 0xc2a577, x, 0.4, 20, 0.35).scale.y = 0.42;
    add(scene, new THREE.CylinderGeometry(1, 0.75, 1, 10, 1, true), 0xa9783f, x + 0.8, 0.32, 20, 0.3, 0.45, 0.3);
  }

  let frameCounter = 0;

  return {
    inDiningRoom,
    releaseFish(x = PIER.x) {
      for (let i = 0; i < 6; i++) {
        const f = fish(i % 2 ? 0xf08a3c : 0x44505c); f.scale.setScalar(1.4); scene.add(f);
        f.position.set(x + (Math.random() - 0.5) * 1.5, 0.5, PIER.z1 + 0.3);
        swimming.push({ f, t: 0, ring: 0, splashed: false, v: new THREE.Vector3((Math.random() - 0.5) * 2, 0.5 + Math.random(), 1.2 + Math.random()), turn: (Math.random() - 0.5) * 1.2 });
      }
    },
    update(dt, t, playerX, playerZ) {
      const interior = inDiningRoom(playerX,playerZ);
      // Local camera cutaway: preserve physical wall collisions while allowing
      // players to see the seated avatar and meal inside the room.
      for (const mesh of roomOccluders) mesh.visible = !interior;
      frameCounter++;
      for (const s of swingers) s.o.rotation.z = Math.sin(t * 1.7 + s.phase) * 0.07 + Math.sin(t * 3.1 + s.phase) * 0.025;
      // Natural 2-axis wind pendulum sway on all original Koikee Market lanterns!
      for (const l of world.animated.lanterns || []) {
        const swayZ = Math.sin(t * 1.45 + l.phase) * 0.13 + Math.sin(t * 2.6 + l.phase) * 0.045;
        const swayX = Math.cos(t * 1.15 + l.phase * 0.7) * 0.065;
        const arcY = (l.y ?? 5.4) + Math.abs(swayZ) * 0.08;
        for (const m of l.parts) {
          m.position.x = l.x + swayX;
          m.position.y = arcY;
          m.position.z = l.z + swayZ;
        }
      }
      if (river) {
        const pos = river.geometry.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          pos.setZ(i, Math.sin(pos.getX(i) * 0.45 + t * 1.3) * 0.055 + Math.sin(pos.getY(i) * 0.85 + t * 1.8) * 0.04);
        }
        pos.needsUpdate = true;
        if (frameCounter % 2 === 0) river.geometry.computeVertexNormals();
      }
      for (const { f, cx, phase } of tubFish) {
        const a = t * 1.4 + phase;
        f.position.set(cx + Math.cos(a) * 0.36, 1.07, 0.65 + Math.sin(a) * 0.22); f.rotation.y = -a; f.scale.setScalar(0.7);
      }
      for (let i = swimming.length - 1; i >= 0; i--) {
        const s = swimming[i], p = s.f.position; s.t += dt;
        if (!s.splashed) {
          s.v.y -= 9.8 * dt;
          if (p.y <= -0.5) { s.splashed = true; s.v.y = 0; p.y = -0.5; ripple(p.x, p.z); }
        } else {
          s.v.applyAxisAngle(THREE.Object3D.DEFAULT_UP, s.turn * Math.sin(s.t * 1.3) * dt);
          s.ring += dt; if (s.ring > 0.8) { s.ring = 0; ripple(p.x, p.z); }
          p.y = -0.49 - Math.max(0, s.t - 4) * 0.12;
        }
        p.addScaledVector(s.v, dt);
        s.f.rotation.y = Math.atan2(s.v.x, s.v.z); s.f.userData.tail.rotation.y = Math.sin(s.t * 14) * 0.5;
        if (s.t > 7) { scene.remove(s.f); swimming.splice(i, 1); }
      }
      for (let i = rings.length - 1; i >= 0; i--) {
        const r = rings[i]; r.t += dt; r.m.scale.setScalar(0.15 + r.t * 0.9); r.m.material.opacity = Math.max(0, 0.75 - r.t * 0.5);
        if (r.t > 1.5) { scene.remove(r.m); r.m.material.dispose(); rings.splice(i, 1); }
      }
    },
  };
}
