import * as THREE from '../vendor/three.module.min.js';

// The landmarks/main corridor are retained; side-street shapes and names are illustrative,
// not surveyed or georeferenced. TAT places Koy Ki on Waradet Road by the Mae Klong:
// https://thai.tourismthailand.org/Attraction/ตลาดเก่าโคยกี๊
// Stay inland and away from the existing riverfront, market and Robinson landmark anchors.
const DISTRICTS = Object.freeze([
  { id: 'garden', side: -1, a: -126, b: -167, outer: 73, reserve: 84, low: -177, high: -116,
    title: 'ซอยร่มไม้', subtitle: 'พักใต้ต้นไม้', plaster: [0xe2cbb1, 0xc4d5bf, 0xe0b6a0], tint: 0x7c9b73 },
  { id: 'homes', side: 1, a: -335, b: -377, outer: 76, reserve: 87, low: -388, high: -325,
    title: 'ซอยบ้านเก่า', subtitle: 'ลานหน้าบ้าน', plaster: [0xe3c9a7, 0xb6c8bd, 0xd3b0a9], tint: 0x809a73 },
  { id: 'lane1', side: -1, a: -546, b: -602, outer: 79, reserve: 90, low: -612, high: -536,
    title: 'ซอยศรีสุริยวงศ์', subtitle: 'ม้านั่งชุมชน', plaster: [0xc6d8cf, 0xddc8ad, 0xd8b3ad], tint: 0x789d75 },
  { id: 'workshop', side: 1, a: -742, b: -798, outer: 83, reserve: 94, low: -808, high: -732,
    title: 'ซอยโรงไม้', subtitle: 'มุมหน้าร้าน', plaster: [0xccb39a, 0xe7d1af, 0xb9c6bf], tint: 0x8d9f76 },
  { id: 'sunset', side: -1, a: -1003, b: -1057, outer: 75, reserve: 86, low: -1068, high: -993,
    title: 'ซอยตะวันเย็น', subtitle: 'ลานชมย่าน', plaster: [0xdbb49a, 0xe2ceb3, 0xadbfaf], tint: 0x819673 },
].map(Object.freeze));

const halfAsphalt = 3.06, halfPavement = 5.45;
const WEST_OR_EAST = 27.8;
const rectLocal = (d,u0,u1,z0,z1) => ({
  minX: Math.min(u0*d.side,u1*d.side), maxX: Math.max(u0*d.side,u1*d.side),
  minZ: Math.min(z0,z1), maxZ: Math.max(z0,z1),
});
export const NEIGHBORHOOD_RESERVATIONS = Object.freeze(DISTRICTS.map(d =>
  Object.freeze({...rectLocal(d,WEST_OR_EAST,d.reserve,d.low,d.high),id:d.id})));
export const NEIGHBORHOOD_PORTALS = Object.freeze(DISTRICTS.flatMap(d =>
  [d.a,d.b].map((z,i) => Object.freeze({...rectLocal(d,10.8,33,z-5.75,z+5.75),id:d.id+'-'+i}))));

const positiveRect = r => r.maxX>r.minX && r.maxZ>r.minZ;
const includes = (r,x,z) => x>=r.minX && x<=r.maxX && z>=r.minZ && z<=r.maxZ;
const atSide = (d,u,z) => [d.side*u,z];
const MOUTH = 7.1;
function strokes(route,w) {
  return route.slice(1).map(([x,z],i) => {
    const [a,b]=route[i];return {minX:Math.min(x,a)-w,maxX:Math.max(x,a)+w,minZ:Math.min(z,b)-w,maxZ:Math.max(z,b)+w};
  });
}
function hardClip(rect, side, u = 6.49) {
  const r={...rect};
  if (side>0) r.minX=Math.max(r.minX,u);else r.maxX=Math.min(r.maxX,-u);
  return r;
}
function routesOf(d,i) {
  const jA=i%2 ? 49 : 53,jB=i%2 ? 57 : 51;
  const t=d.outer, shift=i%2 === 0 ? 8 : 10, c=(d.a+d.b)/2;
  const main=[
    [MOUTH,d.a],[jA,d.a],[jA,d.a-shift],[t,d.a-shift],
    [t,d.b+9],[jB,d.b+9],[jB,d.b],[MOUTH,d.b],
  ].map(([u,z])=>atSide(d,u,z));
  const plazas=[
    rectLocal(d,t-16,t+5.0,c-7.4,c+7.4),
    rectLocal(d,37,47,d.a-3.9,d.a+6.25),
  ];
  // Narrow, pedestrian-only shortcut through the deep half of the block.
  const paseo=i===0||i===2||i===4
    ? [[jA,d.a-shift],[jA,c+1],[t-10,c+1]].map(([u,z])=>atSide(d,u,z))
    : [[jB,d.b+9],[jB,c-1],[t-10,c-1]].map(([u,z])=>atSide(d,u,z));
  const walks=[...strokes(main,halfPavement),...strokes(paseo,2.12),...plazas].map(r=>hardClip(r,d.side)).filter(positiveRect);
  const roads=strokes(main,halfAsphalt).map(r=>hardClip(r,d.side)).filter(positiveRect);
  return {main,paseo,walks,roads,plazas,corner:[d.side*t,c],side:d.side,id:d.id};
}
export const NEIGHBORHOOD_LAYOUT = Object.freeze(DISTRICTS.map((d,i) => {
  const p=routesOf(d,i);
  for (const k of ['main','paseo','walks','roads','plazas']) p[k]=Object.freeze(p[k].map(Object.freeze));
  p.corner=Object.freeze(p.corner);
  return Object.freeze(p);
}));
export const insideNeighborhoodV3=(x,z)=>Number.isFinite(x)&&Number.isFinite(z)&&
  NEIGHBORHOOD_LAYOUT.some(p=>p.walks.some(r=>includes(r,x,z)));

const scratch=new THREE.Object3D(), color=new THREE.Color();
const G={
  cuboid: new THREE.BoxGeometry(1,1,1),
  crown: new THREE.IcosahedronGeometry(.58, 1),
  pole: new THREE.CylinderGeometry(.44,.52,1,8),
};
function lambert(color, opts={}) { return new THREE.MeshLambertMaterial({color,...opts}); }
function seeded(s) { return ()=> { s=(Math.imul(1664525,s)+1013904223)>>>0; return s/4294967296; }; }
function canvas(size=128) {
  if (typeof document==='undefined') return null;
  const el=document.createElement('canvas');el.width=size;el.height=size;return el;
}
function roadTexture(isWalk) {
  const cv=canvas(256);
  if (!cv) return null;
  const ctx=cv.getContext('2d');
  if (!ctx) return null;
  const rand=seeded(isWalk?57912:74221);
  ctx.fillStyle=isWalk?'#c8ba9e':'#60666a';
  ctx.fillRect(0,0,256,256);
  if(isWalk) {
    ctx.fillStyle='rgba(100,89,71,.25)';
    for (let y=0;y<256;y+=32) ctx.fillRect(0,y,256,1);
    for (let row=0;row<8;row++) for(let x=(row%2)*16;x<256;x+=32) ctx.fillRect(x,row*32,1,32);
  }
  for (let n=0;n<(isWalk?520:2100);n++){
    const v=rand(); ctx.fillStyle=v>.60?'rgba(255,248,218,.10)':'rgba(33,26,22,.10)';
    ctx.fillRect(rand()*256,rand()*256,1+rand()*(isWalk?4:1),1+rand()*2);
  }
  const tx=new THREE.CanvasTexture(cv);
  tx.wrapS=tx.wrapT=THREE.RepeatWrapping;
  tx.colorSpace=THREE.SRGBColorSpace;
  tx.anisotropy=4;
  return tx;
}
function facetedSurface(rects, y, name, mat, uvScale, holes=[]) {
  // A rectilinear union avoids accidental coplanar overlaps at corners and forks.
  const grid=[...rects,...holes];
  const xs=[...new Set(grid.flatMap(v=>[v.minX,v.maxX]))].sort((a,b)=>a-b);
  const zs=[...new Set(grid.flatMap(v=>[v.minZ,v.maxZ]))].sort((a,b)=>a-b);
  const pos=[], uvs=[], cells=new Set();
  const key=(i,j)=>i+':'+j;
  for(let i=0;i<xs.length-1;i++)for(let j=0;j<zs.length-1;j++){
    const x=xs[i],x1=xs[i+1],z=zs[j],z1=zs[j+1];
    const sx=(x+x1)*.5, sz=(z+z1)*.5;
    if(!rects.some(v=>includes(v,sx,sz))||holes.some(v=>includes(v,sx,sz))) continue;
    cells.add(key(i,j));
    for (const [a,b] of [[x,z],[x,z1],[x1,z1],[x,z],[x1,z1],[x1,z]]) {
      pos.push(a,y,b);uvs.push(a*uvScale,b*uvScale);
    }
  }
  const traces=[];
  for (let i=0;i<xs.length-1;i++)for(let j=0;j<zs.length-1;j++){
    if(!cells.has(key(i,j)))continue;
    const x=xs[i],x1=xs[i+1],z=zs[j],z1=zs[j+1];
    if(!cells.has(key(i-1,j))) traces.push([x,z,x,z1]);
    if(!cells.has(key(i+1,j))) traces.push([x1,z,x1,z1]);
    if(!cells.has(key(i,j-1))) traces.push([x,z,x1,z]);
    if(!cells.has(key(i,j+1))) traces.push([x,z1,x1,z1]);
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
  geo.computeVertexNormals();
  const mesh=new THREE.Mesh(geo,mat);mesh.name=name;mesh.receiveShadow=true;
  return {mesh,traces};
}
function row(x,y,z,w,h,d,c,turn=0){return {x,y,z,w,h,d,c,turn};}
function batch(group,name,rows,geometry,material,shadow) {
  if(!rows.length)return null;
  const m=new THREE.InstancedMesh(geometry,material,rows.length);
  m.name=name;m.castShadow=shadow;m.receiveShadow=true;
  rows.forEach((r,i)=>{
    scratch.position.set(r.x,r.y,r.z);scratch.rotation.set(0,r.turn,0);
    scratch.scale.set(r.w,r.h,r.d);scratch.updateMatrix();m.setMatrixAt(i,scratch.matrix);
    m.setColorAt(i,color.setHex(r.c));
  });
  m.instanceMatrix.needsUpdate=true;m.instanceColor.needsUpdate=true;
  group.add(m);return m;
}
function signs(group,entries) {
  const atlas=canvas(512);
  if(!atlas||!entries.length)return;
  const ctx=atlas.getContext('2d');
  if (!ctx) return;
  ctx.textAlign='center';ctx.textBaseline='middle';
  entries.forEach((a,i)=>{
    const y=128*i;
    ctx.fillStyle=i<2?'#395a56':'#654c37'; ctx.fillRect(0,y,512,128);
    ctx.strokeStyle='#f0deb5';ctx.lineWidth=7;
    ctx.strokeRect(14,y+11,484,106);
    ctx.font='700 49px sans-serif';ctx.fillStyle='#fff1d6';
    ctx.fillText(a.text,256,y+62,446);
  });
  const tex=new THREE.CanvasTexture(atlas);tex.colorSpace=THREE.SRGBColorSpace;
  const pos=[],uv=[],indices=[];
  entries.forEach((a,i)=>{
    const w=a.w*.5,h=a.h*.5;
    const [x,z]=a.pos, y=a.y, read=a.read??1;
    const u=(i+1)/4,l=i/4;
    const points=a.frontZ
      ? [[x-w,y-h,z],[x+w,y-h,z],[x+w,y+h,z],[x-w,y+h,z]]
      : [[x,y-h,z+w*read],[x,y-h,z-w*read],[x,y+h,z-w*read],[x,y+h,z+w*read]];
    // Each double-sided card's local front faces the incoming neighborhood route.
    for(const p of points)pos.push(...p);
    uv.push(0,1-u,1,1-u,1,1-l,0,1-l);
    const j=i*4;indices.push(j,j+1,j+2,j,j+2,j+3);
  });
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setIndex(indices);
  const m=new THREE.Mesh(g,new THREE.MeshBasicMaterial({map:tex,side:THREE.DoubleSide}));
  m.name='Small Thai neighborhood signs';group.add(m);
}
function kit(d,p,i,colliders,architecture,poles,leaves,details,markings) {
  const random=seeded((i+11)*8231), cx=d.side, a=d.a,b=d.b, outer=d.outer;
  const zmid=(a+b)/2;
  const propsafe=(x,z,rx,rz)=>p.roads.every(r=>r.maxX+rx<x||r.minX-rx>x||r.maxZ+rz<z||r.minZ-rz>z);
  const block=(x,z,w,depth)=>colliders.push({...rectLocal(d,x-w/2,x+w/2,z-depth/2,z+depth/2),kind:'neighborhood'});
  for(const [s,e] of [[a,1],[b,-1]]) {
    for (let j=0;j<5;j++) markings.push(row(cx*(8.85+j*.62),.156,s,.29,.019,4.65,0xe7dac1));
    const [x,z]=atSide(d,12.8,s+e*4.9);
    poles.push(row(x,1.18,z,.13,2.22,.13,0x6e6657));
  }
  // Corner block frontage; never overlaps asphalt or player sidewalk.
  const available=(u0,z,w,depth)=>p.walks.every(r=>r.maxX<cx*u0-w*.5-.3||r.minX>cx*u0+w*.5+.3||r.maxZ<z-depth*.5-.3||r.minZ>z+depth*.5+.3);
  for (const [u0,z] of [[35,zmid-4.8],[44,zmid+5.8],[60,a+1.5],[60,b-1.8],[outer-1,a-3.3],[outer+4,b-2.2],[outer+.2,zmid+13],[outer+.4,zmid-12]]) {
    const w=5.85+random()*2.0,dep=5.4+random()*1.6,h=3.8+random()*2.75;
    if(!available(u0,z,w,dep) || u0+w/2 > d.reserve-.25 || z-dep/2 < d.low || z+dep/2>d.high) continue;
    architecture.push(row(cx*u0,h/2,z,w,h,dep,d.plaster[architecture.length%3]));
    architecture.push(row(cx*u0,h+.19,z,w+.47,.38,dep+.53,0x777871));
    architecture.push(row(cx*u0,h*.48,z-dep*.5-.044,w*.69,.18,.096,0xe8dbc5));
    for(const k of [-1,1]) architecture.push(row(cx*u0+k*w*.22,h*.73,z-dep*.5-.062,w*.22,h*.23,.13,0x526c68));
    const awn=architecture.length%2===0?0xaf7462:0x768979;
    details.push(row(cx*u0,h*.45,z-dep*.5-.33,w*.86,.19,.91,awn));
    block(u0,z,w,dep);
  }
  // A tree-lined sitting court, with the table/bench pads fully to one side of the lane.
  const gardenU=outer-10;
  for(const [ix,dz] of [[0,-4.2],[1,4.0]]) {
    const x=cx*(gardenU+(ix===1?2.7:0)),z=zmid+dz;
    if(!propsafe(x,z,1.2,1.2))continue;
    poles.push(row(x,.20,z,1.24,.4,1.22,0xa47d60));
    poles.push(row(x,1.46,z,.39,2.34,.38,0x806a4e));
    for (let k=0;k<3;k++) {
      const t=k*2.1+i;const hue=k===0?d.tint:k===1?0x8f9f76:0x9ca77b;
      leaves.push(row(x+Math.sin(t)*.65,3.0+k*.34,z+Math.cos(t)*.69,2.27,1.97,2.14,hue,t));
    }
    block(Math.abs(x),z,1.2,1.2);
  }
  for(const [u0,z] of [[gardenU-1.3,zmid-2.0],[gardenU+2.1,zmid+5.15]]) {
    const x=cx*u0;
    if(!propsafe(x,z,.78,.77))continue;
    details.push(row(x,.46,z,1.95,.14,.65,0xad815c));
    details.push(row(x,.79,z+.28,1.95,.36,.10,0xbc9470));
    details.push(row(x-.74,.25,z,.14,.46,.56,0x6d655b),row(x+.74,.25,z,.14,.46,.56,0x6d655b));
    block(u0,z,1.94,.63);
  }
  for (const [x0,z0] of [[outer-6,a-7],[outer-7,b+7],[outer-3,zmid+9],[32,a-5.04],[32,b+4.68]]) {
    const x=cx*x0;
    if(!propsafe(x,z0,.22,.22))continue;
    poles.push(row(x,1.5,z0,.105,2.9,.105,0x6b6d63));
    details.push(row(x,3.02,z0,.44,.17,.45,0xf2d9a5));
  }
  for (const [x0,z0] of [[jogPortal(i,0),a-4.75],[jogPortal(i,1),b+4.75]]) {
    const x=cx*x0;
    if(!propsafe(x,z0,.6,.6))continue;
    details.push(row(x,.11,z0,.67,.19,.67,0x8b7668));
    poles.push(row(x,.65,z0,.50,1.20,.50,0xb3a397));
    details.push(row(x,1.27,z0,.53,.09,.54,0x8f7365));
  }
  poles.push(row(cx*(outer-2.1),1.10,b+6.49,.092,2.06,.092,0x6e6657));
  poles.push(row(cx*(gardenU-1.6),.86,zmid+4.23,.092,1.54,.092,0x6e6657));
  return [
    {text:d.title,pos:[cx*12.8,a+4.9],frontZ:false,read:-cx,y:2.12,w:3.10,h:.61},
    {text:'ทางย้อนถนนใหญ่',pos:[cx*(outer-2.1),b+6.5],frontZ:true,y:2.12,w:3.12,h:.61},
    {text:d.subtitle,pos:[cx*(gardenU-1.6),zmid+4.23],frontZ:true,y:1.71,w:2.87,h:.54},
  ];
}
function jogPortal(i,n){return n? 39+i%2*3 : 34+i%2*3;}

export function buildNeighborhoodV3(scene) {
  const root=new THREE.Group();root.name='V3 playable side-street neighborhoods';scene.add(root);
  const walkTex=roadTexture(true), asphTex=roadTexture(false);
  const M={
    ground:lambert(0xacaf94), walk:lambert(walkTex?0xffffff:0xc3b59d,{map:walkTex}),
    street:lambert(asphTex?0xffffff:0x666b6d,{map:asphTex}),
    coded:lambert(0xffffff),
  };
  const colliders=[], chunks=[];
  NEIGHBORHOOD_LAYOUT.forEach((p,i)=>{
    const d=DISTRICTS[i], group=new THREE.Group(), ground=NEIGHBORHOOD_RESERVATIONS[i];
    group.name='Explore '+d.id;root.add(group);
    chunks.push({group,ground});
    group.add(facetedSurface([ground],-.027,'Neighborhood plot ground',M.ground,.25).mesh);
    const walking=facetedSurface(p.walks,.131,'Continuous sidewalk and courts',M.walk,.31,p.roads);
    const roadway=facetedSurface(p.roads,.051,'Connected local side streets',M.street,.22);
    group.add(walking.mesh,roadway.mesh);
    const edging=[], architecture=[], poles=[], leaves=[], details=[], marks=[];
    for (const [a,b,c,e] of roadway.traces) {
      // Leave the crossing over the old sidewalk flat at the junctions.
      if(Math.abs(a)<12 && Math.abs(c)<12) continue;
      edging.push(row((a+c)*.5,.091,(b+e)*.5,Math.max(.12,Math.abs(c-a)),.098,Math.max(.12,Math.abs(e-b)),0xc3b7a0));
    }
    const labels=kit(d,p,i,colliders,architecture,poles,leaves,details,marks);
    batch(group,'Road seams, curb, and lamps',edging.concat(details,marks),G.cuboid,M.coded,false);
    batch(group,'Low neighborhood buildings',architecture,G.cuboid,M.coded,true);
    batch(group,'Garden pots and street posts',poles,G.pole,M.coded,true);
    batch(group,'Courtyard trees',leaves,G.crown,M.coded,false);
    signs(group,labels);
  });
  function update(x,z) {
    if (!Number.isFinite(x)||!Number.isFinite(z)) return;
    for(const {group,ground} of chunks) group.visible=z>ground.minZ-178&&z<ground.maxZ+178&&x>ground.minX-135&&x<ground.maxX+135;
  }
  update(0,0);
  return {root,colliders,insideExtension:insideNeighborhoodV3,update,reservations:NEIGHBORHOOD_RESERVATIONS,portals:NEIGHBORHOOD_PORTALS,layout:NEIGHBORHOOD_LAYOUT};
}
