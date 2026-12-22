import * as THREE from '../vendor/three.module.min.js';

// The route, collision boundaries and named landmarks belong to world.js. These
// blocks are an illustrative Thai townscape. TAT documents Koy Ki on Waradet
// Road beside the Mae Klong; it does not establish the invented plots or side alleys here.
// The following timber hoods, masonry party walls, balconies and parapets are
// plausible period details; the shops are not individually mapped real addresses.
// https://thai.tourismthailand.org/Attraction/ตลาดเก่าโคยกี๊
const SPAN = 154;
const VIEW = 285;
const DETAILS_VIEW = 148;
const CONVENIENCE_STORE = { minX: 11.45, maxX: 20.95, minZ: -906.1, maxZ: -893.9 };
const SHOP_PALETTES = [
  [0xe8cba1, 0xf7e5bd, 0x663f31, 0xa84e3f, 0x5a635c],
  [0x8cae9a, 0xd2dbc0, 0x46675a, 0xd89753, 0x586b63],
  [0xc89a88, 0xf1d5b4, 0x714752, 0xab554b, 0x626572],
  [0x9eb1c6, 0xdbe6e0, 0x456b76, 0x568281, 0x647681],
  [0xd2bd86, 0xf9e8b5, 0x745642, 0x7a9565, 0x65745b],
  [0xa8a5be, 0xe3ced2, 0x624d6a, 0x977080, 0x6c6772],
  [0xb3a38c, 0xe8d8bc, 0x675d55, 0x8e6a52, 0x58686a],
  [0xd7b39b, 0xf4dbc5, 0x786050, 0x487b78, 0x5b6d6b],
  [0xcfa66e, 0xf4dbac, 0x5a4638, 0x8e5041, 0x716956],
  [0x83a69b, 0xe6d7b8, 0x354e49, 0x466e66, 0x6d7367],
  [0xc3b2a7, 0xf3e0ca, 0x655054, 0x91644e, 0x6b6462],
];
const BACK_PALETTES = [0xd2ba9d, 0xb7c2be, 0xddceae, 0xc1abab, 0xa7bbae, 0xaab8bf, 0xe1d2bc, 0xbaae96];
const TERRA_ROOFS = [0x976952, 0x8b7668, 0x756c63, 0x8b8176, 0x6b7770, 0xa96f50];
const LEAF_COLORS = [0x778359, 0x63865e, 0x729568, 0x69906b, 0x97a278];
const SECONDARY_ROADS = [-126, -335, -560, -742, -1003];
const ARTERIAL_LANDMARKS = [[-277, -204], [-930, -873], [-1255, -1133]];
const sharedBox = new THREE.BoxGeometry(1, 1, 1);
const sharedRoof = (() => {
  // Wedge ridge goes along local Z. Lower face sits on Y=-.5.
  const profile = new THREE.Shape();
  profile.moveTo(-0.5, -0.5); profile.lineTo(0.5, -0.5);
  profile.lineTo(0, 0.5); profile.closePath();
  return new THREE.ExtrudeGeometry(profile, { depth: 1, bevelEnabled: false, steps: 1 }).translate(0, 0, -0.5);
})();
const sharedTree = new THREE.IcosahedronGeometry(0.5, 1);

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const between = (r, lo, hi) => lo + (hi - lo) * r();
const pick = (r, arr) => arr[Math.floor(r() * arr.length)];
const nearLandmark = (z, margin = 0) => ARTERIAL_LANDMARKS.some(([a, b]) => z >= a - margin && z <= b + margin);
const nearSideStreet = (z, margin = 0) => SECONDARY_ROADS.some((c) => Math.abs(c - z) <= 4.8 + margin);
const overlap = (a, b) => a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ;
const rectangle = (x, z, w, d) => ({minX:x-w/2,maxX:x+w/2,minZ:z-d/2,maxZ:z+d/2});
const intersects = (x, z, w, d, blocked) => blocked.some((b) => overlap(rectangle(x,z,w,d),b));

function footprintPieces(square, forbidden) {
  let pieces=[square];
  for (const cut of forbidden) {
    const next=[];
    for (const a of pieces) {
      if (!overlap(a,cut)) { next.push(a); continue; }
      const left=Math.max(a.minX,cut.minX), right=Math.min(a.maxX,cut.maxX);
      const far=Math.max(a.minZ,cut.minZ), near=Math.min(a.maxZ,cut.maxZ);
      next.push(
        {minX:a.minX,maxX:left,minZ:a.minZ,maxZ:a.maxZ},
        {minX:right,maxX:a.maxX,minZ:a.minZ,maxZ:a.maxZ},
        {minX:left,maxX:right,minZ:a.minZ,maxZ:far},
        {minX:left,maxX:right,minZ:near,maxZ:a.maxZ},
      );
    }
    pieces=next.filter((p)=>p.maxX-p.minX>.015 && p.maxZ-p.minZ>.015);
  }
  return pieces;
}
function pavement(bucket, x, y, z, w, h, d, color, forbidden) {
  for (const p of footprintPieces(rectangle(x,z,w,d),forbidden)) {
    put(bucket,'pavement',(p.minX+p.maxX)/2,y,(p.minZ+p.maxZ)/2,p.maxX-p.minX,h,p.maxZ-p.minZ,color);
  }
}
function district(z) {
  if (z>-185) return 'heritage';
  if (z>-316) return 'market';
  if (z>-685) return 'commercial';
  if (z>-947) return 'residential';
  return 'approach';
}

function materialSet() {
  let wallMap=null;
  if(typeof document!=='undefined'){
    const cv=document.createElement('canvas');cv.width=cv.height=256;
    const c=cv.getContext('2d');
    if(c){
      c.fillStyle='#f8f5ed';c.fillRect(0,0,256,256);
      const random=rng(108947);
      for(let i=0;i<2200;i++){const q=220+Math.floor(random()*35);c.fillStyle='rgba('+q+','+q+','+q+',0.23)';c.fillRect(random()*256,random()*256,1+random()*3,1+random()*3);}
      wallMap=new THREE.CanvasTexture(cv);wallMap.colorSpace=THREE.SRGBColorSpace;
    }
  }
  return {
    primary: new THREE.MeshLambertMaterial({ color: 0xffffff, map:wallMap }),
    service: new THREE.MeshLambertMaterial({ color: 0xffffff }),
    pavement: new THREE.MeshLambertMaterial({ color: 0xffffff }),
    window: new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x442411, emissiveIntensity: 0.02 }),
    roof: new THREE.MeshLambertMaterial({ color: 0xffffff }),
    tree: new THREE.MeshLambertMaterial({ color: 0xffffff }),
  };
}

function collection() {
  return { primary: [], service: [], window: [], roof: [], pavement: [], tree: [], signs: [] };
}

function put(bucket, kind, x, y, z, dx, dy, dz, color, ry = 0, rz = 0) {
  bucket[kind].push({ x, y, z, dx, dy, dz, color, ry, rz });
}

function buildBatch(group, bucket, materials, shadows) {
  let count = 0;
  const temp = new THREE.Object3D();
  const color = new THREE.Color();
  for (const [kind, records] of Object.entries(bucket)) {
    if (!records.length || kind === 'signs') continue;
    const geometry = kind === 'roof' ? sharedRoof : kind === 'tree' ? sharedTree : sharedBox;
    const mesh = new THREE.InstancedMesh(geometry, materials[kind], records.length);
    mesh.name = `Batch: ${kind}`;
    records.forEach((a, i) => {
      temp.position.set(a.x, a.y, a.z);
      temp.rotation.set(0, a.ry, a.rz);
      temp.scale.set(a.dx, a.dy, a.dz);
      temp.updateMatrix();
      mesh.setMatrixAt(i, temp.matrix);
      mesh.setColorAt(i, color.setHex(a.color));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingBox();
    mesh.computeBoundingSphere();
    mesh.castShadow = shadows && kind === 'primary';
    mesh.receiveShadow = shadows && (kind === 'primary' || kind === 'service' || kind === 'pavement');
    group.add(mesh);
    count += records.length;
  }
  return count;
}

function storefront(bucket, shop, index, colliders, portals) {
  const side = Math.sign(shop.x) || 1;
  // Seed from position, not traversal order; rebuilding a block is stable.
  const r = rng((Math.round(shop.z * 23) ^ (side < 0 ? 0x14c297 : 0x3c6ef3)) >>> 0);
  const legacyStyle = Math.floor(r() * 5);
  const place = district(shop.z);
  const mark = rng((Math.round(shop.z*313) ^ (side===1 ? 0x3382d : 0xb641f)) >>> 0);
  const style = place === 'heritage' && mark()<.58 ? (mark()<.52 ? 0 : 1) :
    ((place === 'commercial' || place === 'approach') && mark()<.49 ? 5 : legacyStyle);
  const [wall, trim, metal, cloth, dullRoof] = pick(r, SHOP_PALETTES);
  const frontage = between(r, 8.9, 11.4);
  const depth = between(r, 10.1, 12.8);
  // Keep the exact V2 random stream before the z footprint so the bodies
  // retain their established horizontal colliders; the new vertical scale is independent.
  const legacyFloors = legacyStyle >= 2 ? 3 : (r() < 0.28 ? 3 : 2);
  const ground = between(r, 3.4, 3.9);
  const shortStory = between(r, 2.65, 3.15);
  const floorCount = style===5 && mark()<.83 ? 4 : style===0 && place==='heritage' && mark()<.84 ? 2 : legacyFloors;
  const story = shortStory + (floorCount>2 ? .22 : .12);
  const pedimentTrim = floorCount===4 ? .45 : .18;
  const h = ground + (floorCount - 1) * story;
  const front = side * 11.12;
  const centerX = front + side * depth / 2;
  const zz = shop.z + between(r, -0.52, 0.52);
  const bounds = {
    minX: centerX - depth / 2, maxX: centerX + depth / 2,
    minZ: zz - frontage / 2, maxZ: zz + frontage / 2,
  };
  if (overlap(bounds,CONVENIENCE_STORE) ||
      intersects(centerX,zz,depth+.72,frontage+.72,portals)) return;
  colliders.push(bounds);
  const windowCount = style === 4 ? 3 : 2;
  const face = (kind, y, z, dx, dy, dz, col, offset = 0.025, rz = 0) => {
    put(bucket, kind, front - side * offset, y, zz + z, dx, dy, dz, col, 0, rz);
  };

  put(bucket, 'primary', centerX, h / 2, zz, depth, h, frontage, wall);
  put(bucket, 'service', centerX, h + 0.15, zz, depth + 0.43, 0.29, frontage + 0.43, trim);
  put(bucket, 'service', centerX, h + 0.36, zz, depth + 0.54, 0.12, frontage + 0.61, metal);
  if (style === 0 || style === 3) {
    const rise = style === 0 ? between(mark,1.68,2.14) : between(mark,1.24,1.69);
    put(bucket, 'roof', centerX + side * 0.17, h + .47 + rise/2, zz, depth + 0.51, rise, frontage + 0.65, dullRoof);
    put(bucket, 'service', centerX + side * 0.17, h + .48 + rise, zz,
      .26, .15, frontage + .61, style===0?0x845642:0x5b615e);
  } else {
    face('service', h + 0.64, 0, 0.17, 0.74 + pedimentTrim, frontage + 0.12, wall, .034);
    face('service', h + 1.03 + pedimentTrim/2, 0, .28, .12, frontage + .28, trim, .044);
    put(bucket, 'service', centerX + side * 1.6, h + 0.92, zz - frontage * 0.23, 3.1, 1.56, 2.15, dullRoof);
    if (style===1) {
      face('service',h+1.12,0,.18,.41,frontage*.42,trim,.084);
      face('service',h+1.43,0,.25,.27,frontage*.28,wall,.072);
      face('service',h+1.59,0,.24,.10,frontage*.30,metal,.07);
    } else if (style===5) {
      const floorRail = (h+0.65);
      face('service',floorRail,0,.28,.14,frontage*.66,trim,.31);
      for (const k of [-1,0,1]) face('service',floorRail+.23,k*frontage*.23,.20,.41,.10,metal,.30);
    }
    if (((Math.abs(Math.round(shop.z/14))+(side===1 ? 1:0))%4)===0) put(bucket, 'service', centerX - side * 0.9, h + 0.64, zz + frontage * 0.21, 0.9, 1.17, 1.15, 0x7a827f);
  }

  for (const p of [-1, 1]) {
    face('service', h * 0.51, p * (frontage * 0.5 - 0.19), .29, h - .22, style===5?.19:.29, trim, .08);
    if (style===0 || style===1) {
      face('service', 3.21, p * (frontage*.5-.24), .39, .24, .45, wall, .12);
      face('service', h-.17, p * (frontage*.5-.24), .41, .26, .45, trim, .13);
    }
  }
  face('service',.27,0,.19,.51,frontage-.14,style===4?trim:metal,.12);
  const doorW = frontage * (style === 2 ? 0.37 : 0.42);
  const shutter = style===0 || style===4 || r()<0.31;
  const oldTownTimber = style===0 || (style===1 && mark()<.62);
  for (const p of [-1, 1]) {
    const columnZ = p * (frontage * 0.235);
    face('service', 1.5, columnZ, 0.19, 2.98, doorW + 0.16, trim, 0.105);
    face('window', 1.55, columnZ, 0.16, 2.74, doorW - 0.20, shutter ? 0x786f60 : 0x526e71, 0.18);
    if (shutter) {
      for (let k = 0; k < 4; k++) {
        if (oldTownTimber) face('service',1.58,columnZ+(k-1.5)*doorW*.19,.075,2.73,.085,metal,.30);
        else face('service',.50+k*.58,columnZ,.05,.035,doorW-.29,0xa49881,.29);
      }
      if (oldTownTimber) face('service',2.56,columnZ,.10,.23,doorW-.25,trim,.29);
    } else {
      face('service', 1.02, columnZ, 0.08, 1.02, doorW - 0.28, metal, 0.31);
      face('service', 1.61, columnZ, 0.08, 2.68, 0.10, trim, 0.31);
    }
  }
  face('service', 3.52, 0, 0.20, 0.56, frontage * (style === 4 ? 0.64 : 0.82), cloth, 0.245);
  bucket.signs.push({x:front-side*.46,y:3.52,z:zz,width:frontage*.63,side,row:(Math.abs(Math.round(shop.z/14))+(side<0?2:5))%8});
  for (let i = 0; i < 3; i++) {
    face('service', 3.515, (i - 1) * frontage * 0.155, 0.07, 0.055, frontage * between(r, 0.10, 0.17), trim, 0.39);
  }
  if (style !== 4) {
    const acount = style === 1 ? 7 : 1;
    for (let i = 0; i < acount; i++) {
      const awDepth = style === 2 ? 1.30 : 1.88;
      face('service', 3.10, ((i + 0.5) / acount - 0.5) * frontage * 0.89,
        awDepth, style === 2 ? 0.24 : 0.14, frontage * 0.89 / acount + 0.013,
        acount > 1 && i % 2 ? trim : cloth, awDepth * 0.44, side * 0.12);
    }
  }

  if (shop.z >= -63) {
    // The view from the clock plaza looks onto the gable-side walls before
    // players reach the storefronts. Dress only the first three blocks.
    const end = zz + frontage / 2;
    const edge = (kind, y, x, dx, dy, dz, color, bump = 0.06) =>
      put(bucket, kind, centerX + side * x, y, end + bump, dx, dy, dz, color);
    edge('service', 0.28, 0, depth + 0.05, 0.50, 0.10, metal);
    edge('service', ground + 0.08, 0, depth + 0.07, 0.17, 0.14, trim);
    edge('service', h - 0.30, 0, depth + 0.13, 0.13, 0.11, trim);
    edge('service', ground * 0.50, depth * 0.37, 0.09, ground + 0.10, 0.14, dullRoof, 0.16);
    edge('service', 1.22, depth * 0.15, 1.06, 0.82, 0.18, dullRoof, 0.08);
    edge('service', 1.50, depth * 0.15, 0.75, 0.09, 0.04, trim, 0.18);
    for (let level = 1; level < floorCount; level++) {
      const wy = ground + (level - 0.48) * story;
      for (const a of [-0.27, 0.03, 0.29]) {
        const xpos = depth * a;
        edge('service', wy, xpos, 1.19, 1.56, 0.18, trim, 0.11);
        edge('window', wy, xpos, 0.95, 1.30, 0.11, 0x547177, 0.235);
        edge('service', wy, xpos, 0.055, 1.30, 0.065, trim, 0.315);
        edge('service', wy - 0.75, xpos, 1.29, 0.095, 0.20, trim, 0.225);
      }
    }
  }

  for (let level = 1; level < floorCount; level++) {
    const bottom = ground + (level - 1) * story;
    const wy = bottom + story * 0.51;
    const ww = frontage * (windowCount === 3 ? 0.22 : 0.29);
    face('service', bottom + 0.12, 0, 0.27, 0.13, frontage + 0.1, trim, 0.08);
    for (let j = 0; j < windowCount; j++) {
      const wz = ((j + 0.5) / windowCount - 0.5) * frontage * 0.88;
      face('service', wy, wz, 0.20, story * 0.68, ww + 0.25, trim, 0.12);
      face('window', wy, wz, 0.14, story * 0.53, ww, j === 1 && r() < 0.40 ? 0x736e56 : 0x48606a, 0.245);
      if (style === 0 || style === 1) {
        for (const p of [-1, 1]) face('service', wy, wz + p * (ww * 0.54), 0.10, story * 0.56, 0.21, metal, 0.32);
        face('service', wy - story * 0.29, wz, 0.30, 0.12, ww + 0.42, trim, 0.21);
      } else {
        face('service', wy, wz, 0.10, story * 0.56, 0.11, trim, 0.32);
      }
    }
    if (style === 1 || style === 3 || (style===5 && level===1)) {
      face('service', bottom + .29, 0, 1.08, .18, frontage * .76, trim, .52);
      face('service', bottom + 1.09, 0, .10, .09, frontage * .76, metal, 1.05);
      for (let j = -2; j <= 2; j++) face('service', bottom + .67, j * frontage * .16, .075, .75, .075, metal, 1.05);
      if ((style===1 || style===3) && level===1 && mark()<.69) {
        const zPlanter=(mark()<.5?-1:1)*frontage*.27;
        face('service',bottom+.48,zPlanter,.41,.22,1.15,dullRoof,.70);
        put(bucket,'tree',front-side*.74,bottom+.76,zz+zPlanter,.67,.66,1.25,pick(mark,LEAF_COLORS));
      }
    } else if (style===2 && level===1) {
      // Exterior utility box below the upper sill.
      face('service',bottom+.72,frontage*.31,.49,.53,.89,trim,.32);
      face('service',bottom+.72,frontage*.31,.13,.33,.51,metal,.62);
    }
  }
}

function backBuildings(bucket, x, z, which, r, floorY = 0, forbidden = []) {
  const frontage = between(r, 8.7, 19.8);
  const depth = between(r, 8.5, 13.9);
  const form = Math.floor(r()*4);
  const h = form===0 ? between(r,4.7,7.6) : form===1 ? between(r,7.1,10.6) :
    form===2 ? between(r,9.2,13.8) : between(r,11.3,16.9);
  const roofColor = pick(r, TERRA_ROOFS);
  const bodyColor = pick(r, BACK_PALETTES);
  // Include planted terraces and eaves in the scenery clearance, not just the body.
  if (intersects(x,z,depth+3.2,frontage+2.0,forbidden)) return;
  const side = Math.sign(x || 1);
  const face = x-side*(depth/2+.09);
  const crownY=floorY+h;
  const againstStreet=z+frontage/2;
  put(bucket, 'primary', x, floorY + h / 2, z, depth, h, frontage, bodyColor);
  put(bucket, 'service', x, crownY + .10, z, depth + .37, .20, frontage + .36, 0xd4c7ad);
  if (form===0 || form===2) {
    const rise = form===0 ? 2.17 : 1.45;
    put(bucket, 'roof', x, crownY + .2 + rise*.5, z, depth + .57, rise, frontage + .77, roofColor);
    put(bucket, 'service', x, crownY + .24 + rise, z, .22, .15, frontage+.59, roofColor);
    if(form===0) put(bucket,'service',face-.36*side,floorY+3.31,z,.95,.17,frontage*.84,roofColor);
  } else if (form===1) {
    // Stepped plaster parapet, no second full skyscraper block.
    put(bucket,'service',face,crownY+.46,z,.28,.75,frontage+.26,bodyColor);
    put(bucket,'service',face-side*.03,crownY+.84,z,.37,.13,frontage+.32,roofColor);
    put(bucket,'service',face,crownY+.96,z-1.1,.35,.48,frontage*.42,bodyColor);
  } else {
    put(bucket, 'service', x, crownY + .21, z, depth + .44, .28, frontage + .43, roofColor);
    if (which!==0 || r() < .7) put(bucket, 'service', x + .35, crownY + .68, z - 2.07, 2.63, 1.15, 2.51, 0x7d8579);
    put(bucket,'service',face,crownY-.34,z,.23,.26,frontage+.36,0xb2a692);
  }
  // Existing materials are reused to break up blank elevations and ends.
  for (let y = floorY + 2.75; y < crownY - 1.18; y += 2.84) {
    put(bucket, 'service', face, y + .64, z, .17, .095, frontage * .82, 0xe4d7bb);
    for (const k of [-1, 0, 1]) put(bucket, 'window', face-side*.15, y, z + k * frontage * .24,
      .12, .91, frontage * (form===3 ? .19 : .134), form===0?0x61706a:0x56697a);
    if (form===1 || form===3) {
      put(bucket,'window',x-depth*.23,y,againstStreet+.10,depth*.14,.78,.13,0x667778);
      put(bucket,'window',x+depth*.22,y,againstStreet+.10,depth*.14,.78,.13,0x667778);
    }
  }
}

function canopy(bucket, x, z, r, floorY = 0, forbidden = []) {
  const h = between(r, 2.7, 4.8);
  const dx=between(r,3.2,5.2),dy=between(r,3.4,5.2),dz=between(r,3.3,5.1);
  const tint=pick(r,LEAF_COLORS),turn=r()*Math.PI;
  const diameter=Math.hypot(dx,dz);
  if (intersects(x,z,diameter,diameter,forbidden)) return;
  put(bucket, 'service', x, floorY + h / 2, z, .30, h, .33, 0x7b6b4d);
  put(bucket, 'tree', x, floorY + h, z, dx,dy,dz,tint,turn);
}

function neighborhood(bucket, low, high, id, forbidden) {
  for (const side of [-1, 1]) {
    const r = rng((id * 10139 + 883) ^ (side === 1 ? 0x79e : 0x34a26));
    const start = Math.max(low, -1234);
    const stop = Math.min(high, -25);
    if (stop <= start) continue;
    for (const xx of [51, 83, 111]) {
      pavement(bucket, side * xx, -.015, (start + stop) / 2, xx === 51 ? 36 : 28, .10,
        stop - start, xx === 111 ? 0x96a075 : 0xa7a897, forbidden);
    }
    for (const z of SECONDARY_ROADS) {
      if (z < start || z >= stop) continue;
      pavement(bucket, side * 63.4, .075, z, 62.7, .1, 8.8, 0x646d72, forbidden);
      for (const k of [-1, 1]) pavement(bucket, side * 63.4, .122, z + k * 4.95, 62.7, .09, .65, 0xc4c0a8, forbidden);
      for (const xx of [44, 61, 78, 90]) pavement(bucket, side * xx, .134, z, 2.8, .022, .12, 0xa9a68a, forbidden);
    }
    for (let z = Math.ceil((start + 5) / 22) * 22; z < stop - 6; z += 22) {
      if (nearLandmark(z, 5) || nearSideStreet(z, 10)) continue;
      if (side > 0 && z > -45) continue;
      backBuildings(bucket, side * between(r, 38, 45), z + between(r, -1.4, 1.4), 0, r, 0, forbidden);
      if (r() < .79) backBuildings(bucket, side * between(r, 69, 79), z+between(r,-1.7,1.7),1,r,0,forbidden);
      if (r() < .52) backBuildings(bucket, side * between(r,100,112),z+between(r,-1.5,1.5),1,r,0,forbidden);
      if (r() < .60) canopy(bucket, side * between(r,53,59), z+6,r,0,forbidden);
    }
  }
}

function townEdge(bucket) {
  // Near the plaza camera, outside the west playable edge. The promenade and
  // riverward east side remain clear of new building collision or silhouettes.
  const r = rng(0x16d491);
  put(bucket, 'pavement', -58.5, -0.007, -1.5, 56.2, 0.085, 47, 0xb0ad98);
  for (const side of [-1, 1]) {
    // Level forecourts beside, not on, the established sidewalks/vendors.
    put(bucket, 'pavement', side * 18.3, -0.003, -34.4, 14.28, 0.080, 39.9, 0xbbad90);
    put(bucket, 'pavement', side * 25.89, -0.001, -36.1, 1.36, 0.086, 39.7, 0xa3a683);
    put(bucket, 'pavement', side * 26.55, 0.023, -36.1, 0.35, 0.060, 39.7, 0xc2bc9d);
    for (const z of [-22.5, -29.8, -39.1, -47.8]) {
      put(bucket, 'pavement', side * 16.85, 0.043, z, 10.38, 0.015, 0.071, 0xa69d81);
    }
  }
  for (const [x,z] of [[-39,-15],[-40,4],[-63,-17],[-65,-1],[-85,8]]) {
    backBuildings(bucket, x, z, 0, r);
  }
  for (const [x,z] of [[-36,15],[-48,-5],[-75,1],[-90,-10]]) canopy(bucket,x,z,r);
}

function farBank(bucket) {
  const r = rng(0xda627f11);
  put(bucket, 'pavement', 25, -0.11, 138.9, 269, 0.42, 82, 0x9ba485);
  put(bucket, 'pavement', 25, 0.020, 105, 255, 0.17, 6.3, 0xb8b6a1);
  for (let x = -96; x < 143; x += 15.8) {
    // Deliberate breaks prevent a wall-like horizon.
    if (Math.abs(x - 20) < 8 || Math.abs(x - 67) < 8 || r() < 0.12) {
      canopy(bucket, x, between(r, 115, 126), r, 0.12);
      continue;
    }
    // Swap orientation so the detailed service side looks toward the water.
    const alternate = r() < 0.44;
    const width = between(r, 10, 14);
    const dz = between(r, 9, 14.5);
    const h = between(r, 4.4, alternate ? 13.1 : 8.3);
    const z = between(r, 117, 124);
    put(bucket, 'primary', x, h / 2, z, width, h, dz, pick(r, BACK_PALETTES));
    if (alternate) put(bucket, 'service', x, h + 0.13, z, width + 0.32, 0.29, dz + 0.32, pick(r, TERRA_ROOFS));
    else put(bucket, 'roof', x, h + 1.02, z, width + 0.52, 2.0, dz + 0.76, pick(r, TERRA_ROOFS));
    for (const k of [-1, 0, 1]) put(bucket, 'window', x + k * width * 0.24, Math.min(4.2, h * 0.61),
      z - dz / 2 - 0.10, width * 0.15, 0.88, 0.18, 0x72827e);
    if (r() < 0.73) canopy(bucket, x + 8.3, z - 8, r, 0.12);
  }
}

// One atlas and one quad batch per street chunk: readable Thai shop signs
// without adding a separate material or draw call for every storefront.
function signMaterial() {
  const labels = ['ร้านขายยา','กาแฟโบราณ','ตัดผมชาย','ร้านโชห่วย','ซ่อมจักรยาน','เครื่องเขียน','ข้าวแกง','ร้านผ้า'];
  const colors = ['#245b47','#603c2b','#305d79','#913f30','#446c68','#805037','#85442e','#6c496d'];
  const canvas=document.createElement('canvas'); canvas.width=512; canvas.height=512;
  const c=canvas.getContext('2d');
  c.textAlign='center'; c.textBaseline='middle'; c.font='bold 39px sans-serif';
  labels.forEach((label,i)=>{
    c.fillStyle=colors[i]; c.fillRect(0,i*64,512,64);
    c.strokeStyle='#f8d8a5'; c.lineWidth=3; c.strokeRect(4,i*64+4,504,56);
    c.fillStyle='#fff5d8'; c.fillText(label,256,i*64+32,486);
  });
  const map=new THREE.CanvasTexture(canvas); map.colorSpace=THREE.SRGBColorSpace;
  return new THREE.MeshBasicMaterial({map,side:THREE.DoubleSide});
}
function buildSigns(group,signs,material) {
  if(!signs.length) return null;
  const positions=[],uv=[];
  for(const a of signs) {
    const left=a.z-a.side*a.width/2, right=a.z+a.side*a.width/2;
    const lo=a.y-.235,hi=a.y+.235, v0=1-(a.row+1)/8+.003,v1=1-a.row/8-.003;
    positions.push(a.x,lo,left,a.x,lo,right,a.x,hi,right,a.x,lo,left,a.x,hi,right,a.x,hi,left);
    uv.push(.01,v0,.99,v0,.99,v1,.01,v0,.99,v1,.01,v1);
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geo.computeBoundingSphere();
  const mesh=new THREE.Mesh(geo,material);mesh.name='Thai shop signs';group.add(mesh);return mesh;
}

/**
 * Call in place of the original batched corridor shophouse meshes. Supply the
 * old shopPositions array to keep its deliberate landmark gaps. Existing
 * frontage props, dining meshes, poles, and landmarks should remain mounted.
 * Colliders match the frontage building bodies; backdrop is outside playable bounds.
 * Optional V3 neighborhood reservations and portal openings are world-space AABBs.
 */
export function buildCityUpgrade(scene, { shopPositions = [], reservations = [], portals = [] } = {}) {
  const forbidden = [...reservations, ...portals];
  const root = new THREE.Group();
  root.name = 'City surroundings and varied frontage';
  scene.add(root);
  const materials = materialSet();
  const signMat=signMaterial();
  const chunks = [];
  const colliders = [];
  const buckets = new Map();
  const key = (z) => Math.floor(-z / SPAN);
  const bucketFor = (id) => {
    if (!buckets.has(id)) buckets.set(id, { frontage: collection(), scenery: collection() });
    return buckets.get(id);
  };
  shopPositions.forEach((s, index) => storefront(bucketFor(key(s.z)).frontage, s, index, colliders, portals));
  townEdge(bucketFor(0).scenery);
  for (let i = 0; i < 9; i++) {
    const high = -i * SPAN;
    neighborhood(bucketFor(i).scenery, high - SPAN, high, i, forbidden);
  }
  let instances = 0;
  for (const [id, layers] of buckets.entries()) {
    const group = new THREE.Group();
    group.name = `Street backdrop ${id}`;
    root.add(group);
    const facade = new THREE.Group();
    facade.name = 'Corridor shophouses';
    const backdrop = new THREE.Group();
    backdrop.name = 'Lanes behind the corridor';
    group.add(facade, backdrop);
    instances += buildBatch(facade, layers.frontage, materials, true);
    instances += buildBatch(backdrop, layers.scenery, materials, false);
    const signBatch=buildSigns(facade,layers.frontage.signs,signMat);
    const detail = [facade.getObjectByName('Batch: service'), facade.getObjectByName('Batch: tree'),
      backdrop.getObjectByName('Batch: window'), signBatch].filter(Boolean);
    chunks.push({ group, detail, low: -(id + 1) * SPAN, high: id === 0 ? 20 : -id * SPAN, view: VIEW });
  }
  const shore = new THREE.Group();
  shore.name = 'Illustrative opposite bank';
  root.add(shore);
  const lumps = collection();
  farBank(lumps);
  instances += buildBatch(shore, lumps, materials, false);
  chunks.push({ group: shore, low: 99, high: 178, view: 265 });

  function update(_x, playerZ) {
    if (!Number.isFinite(playerZ)) return;
    for (const c of chunks) {
      c.group.visible = playerZ >= c.low - c.view && playerZ <= c.high + c.view;
      const detailVisible = playerZ >= c.low - DETAILS_VIEW && playerZ <= c.high + DETAILS_VIEW;
      if (c.detail) for (const item of c.detail) item.visible = detailVisible;
    }
  }
  function setTimeOfDay(mode) {
    materials.window.emissiveIntensity = mode === 'night' ? 0.40 : mode === 'evening' ? 0.19 : 0.02;
  }
  update(0, 0);
  return { root, chunks, instances, update, setTimeOfDay, colliders };
}
