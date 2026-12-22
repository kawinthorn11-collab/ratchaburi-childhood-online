import * as THREE from '../vendor/three.module.min.js';

const geo = new Map();
const mats = new Map();
function mesh(group, shape, color, x, y, z, sx, sy, sz) {
  if (!geo.has(shape)) geo.set(shape, shape === 'disk'
    ? new THREE.CylinderGeometry(1, 0.85, 1, 14) : shape === 'ball'
      ? new THREE.SphereGeometry(1, 10, 8) : new THREE.BoxGeometry(1, 1, 1));
  if (!mats.has(color)) mats.set(color, new THREE.MeshStandardMaterial({ color, roughness: 0.72 }));
  const object = new THREE.Mesh(geo.get(shape), mats.get(color));
  object.position.set(x, y, z); object.scale.set(sx, sy, sz); group.add(object);
  return object;
}
export function mealProp(item, takeaway) {
  const g = new THREE.Group();
  const disk = (...args) => mesh(g, 'disk', ...args);
  const ball = (...args) => mesh(g, 'ball', ...args);
  const box = (...args) => mesh(g, 'box', ...args);
  const style = item?.shape;
  if (style === 'drink' || style === 'ice') {
    disk(0xf5ead3, 0, 0.10, 0, 0.09, 0.20, 0.09);
    disk(style === 'ice' ? 0xe35768 : item.id === 'oliang' ? 0x5f3628 : 0xc98550, 0, 0.18, 0, 0.086, 0.074, 0.086);
    if (style === 'ice') ball(0xffa8bf, 0, 0.23, 0, 0.085, 0.06, 0.082);
    box(0x329293, 0.043, 0.24, 0.03, 0.015, 0.13, 0.016).rotation.z = -0.20;
  } else {
    const soup = style === 'soup';
    if (takeaway && !soup) {
      box(0xc79353, 0, 0.035, 0, 0.32, 0.07, 0.26);
      box(0xf6dfaa, 0, 0.068, 0, 0.31, 0.024, 0.25);
    } else disk(0xfff2dc, 0, 0.036, 0, 0.17, soup ? 0.105 : 0.05, 0.15);
    if (soup) {
      disk(0xd8a055, 0, .089, 0, .148, .018, .132);
      for (let j=0; j<6; j++) box(0xf1d18c, (j-2.5)*.024, .103, 0, .012,.012,.125).rotation.y=j*.37;
      box(0x845237, .1,.123,0,.016,.018,.34).rotation.y=.46;
    } else if (style === 'rice' || style === 'basil') {
      ball(0xfff0cc,-.07,.083,0,.08,.04,.087);
      ball(style === 'basil' ? 0x8a4c30 : 0xdc9b50,.065,.085,0,.074,.033,.074);
      ball(0xfff4de,.052,.12,.019,.055,.012,.043);
      ball(0xf5ad28,.052,.128,.019,.023,.012,.023);
      for (let j=0;j<4;j++) ball(0x51904c,.067+j*.011,.102,-.054+j*.016,.013,.011,.018);
    } else if (style === 'skewer') {
      box(0x986842, 0,.10,0,.015,.015,.30).rotation.y=.43;
      for (let j=0;j<4;j++) ball(0xba6946,.015+j*.019,.105,.09-j*.05,.038,.035,.038);
    } else {
      const colors = style === 'fruit' ? [0xf5b855,0x86b95c,0xef794a] : [0xf0bb64,0xc18a53,0xdf9a83];
      for (let j=0;j<5;j++) ball(colors[j%3],(j%3-1)*.07,.103,Math.floor(j/3)*.087-.052,.038,.033,.039);
    }
  }
  return g;
}
