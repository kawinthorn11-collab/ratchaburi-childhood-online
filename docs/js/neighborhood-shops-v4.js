import * as THREE from '../vendor/three.module.min.js';
import { NEIGHBORHOOD_LAYOUT, NEIGHBORHOOD_RESERVATIONS } from './neighborhood-v3.js';

// Fictional neighborhood stalls and menus. The local riverfront market and ceramics
// context comes from TAT's Koy Ki listing, not from a surveyed storefront inventory.
// https://thai.tourismthailand.org/Attraction/ตลาดเก่าโคยกี๊
const SHOPS = Object.freeze({
  homes:[
    {key:'noodle', name:'ก๋วยเตี๋ยวป้าน้อย', note:'เส้น · น้ำซุป · เกี๊ยว', menuId:'noodle', foodType:'noodle', style:'bowls', story:'ก๋วยเตี๋ยวน้ำซุปร้อนในตรอกบ้านเก่า แวะสั่งเส้นหรือบะหมี่เกี๊ยวได้จ้ะ', colors:[0xdcae89,0xaf4142,0xe8ba7b,0x63483d], owner:'ป้าน้อย'},
    {key:'fruit', name:'ผลไม้ลุงสม', note:'มะม่วง · ผลไม้สด', menuId:'fruit', foodType:'fruit', style:'fruit', story:'มีผลไม้หั่นพร้อมกินและมะม่วงน้ำปลาหวาน บ่าย ๆ คนในซอยชอบแวะซื้อ', colors:[0xd6c9a3,0x487e68,0xe7be75,0x725047], owner:'ลุงสม'}
  ],
  lane1:[
    {key:'milk', name:'น้ำเต้าหู้เจ๊อ้อย', note:'น้ำเต้าหู้ · ปาท่องโก๋', menuId:'soymilk', foodType:'soymilk', style:'drink', story:'น้ำเต้าหู้อุ่นกับปาท่องโก๋ทอดใหม่ ร้านเล็ก ๆ สำหรับคนเดินผ่านย่านนี้', colors:[0xbfcdb8,0x376b68,0xf3d693,0x5c4b3c], owner:'เจ๊อ้อย'},
    {key:'padthai', name:'ผัดไทยหน้าซอย', note:'ผัดไทย · หอยทอด', menuId:'padthai', foodType:'padthai', style:'pan', story:'กลิ่นกระทะร้อนลอยออกมาถึงหัวมุม สั่งผัดไทยหรือหอยทอดแล้วค่อยเดินต่อก็ได้', colors:[0xe4c5a5,0x676f9b,0xefcda2,0x63473f], owner:'ป้าแสง'}
  ],
  workshop:[
    {key:'coffee', name:'โอเลี้ยงช่างไม้', note:'กาแฟโบราณ · ขนมปังปิ้ง', menuId:'coffee', foodType:'coffee', style:'coffee', story:'มุมกาแฟเล็ก ๆ ใกล้บ้านช่างไม้ เทโอเลี้ยงใส่น้ำแข็งและปิ้งขนมปังให้ใหม่ทุกครั้ง', colors:[0xc1c7ac,0x88593f,0xebc38e,0x5e4940], owner:'ลุงเชิด'},
    {key:'sweets', name:'ขนมครกเตาดิน', note:'ขนมครก · กล้วยทอด', menuId:'snack', foodType:'snack', style:'sweets', story:'ขนมครกอบทีละหลุมกับกล้วยทอดร้อน ๆ ตกแต่งร้านด้วยกระถางดินเผาแบบบ้านเรา', colors:[0xe3b59d,0xb06750,0xf3d6a0,0x62443b], owner:'ยายบุญ'}
  ],
  sunset:[
    {key:'skewer', name:'ลูกชิ้นปิ้งหัวมุม', note:'ไม้ย่าง · น้ำจิ้ม', menuId:'skewer', foodType:'skewer', style:'skewer', story:'ร้านเล็กที่คนในย่านแวะซื้อก่อนกลับบ้าน เลือกไม้ย่างแล้วค่อยเดินชมซอยต่อ', colors:[0xdac8a1,0x9e5549,0xead092,0x694a3b], owner:'ลุงมนัส'},
    {key:'ice', name:'น้ำแข็งไสเย็นใจ', note:'น้ำแดง · นมข้น · ขนมไทย', menuId:'shaved_ice', foodType:'shaved_ice', style:'ice', story:'น้ำแข็งไสน้ำแดงกับนมข้นสำหรับพักตอนอากาศร้อน มีขนมไทยให้เลือกด้วย', colors:[0xc3ccd1,0x438392,0xf0d5b4,0x694d57], owner:'น้าแหม่ม'}
  ],
});

const WIDTH=8.20, DEPTH=4.18, FRONT=5.64, OFFSET=FRONT+DEPTH/2;
const intersect=(a,b,m=0)=>a.minX < b.maxX+m && a.maxX > b.minX-m && a.minZ < b.maxZ+m && a.maxZ > b.minZ-m;
const contains=(a,b,m=0)=>b.minX>=a.minX+m&&b.maxX<=a.maxX-m&&b.minZ>=a.minZ+m&&b.maxZ<=a.maxZ-m;
const at=(site,u,v)=>[site.x+site.tx*u+site.nx*v, site.z+site.tz*u+site.nz*v];
function bbox(site,centerU,centerV,w,d) {
  const corners=[[-w/2,-d/2],[w/2,-d/2],[w/2,d/2],[-w/2,d/2]].map(([u,v])=>at(site,centerU+u,centerV+v));
  return {minX:Math.min(...corners.map(r=>r[0])),maxX:Math.max(...corners.map(r=>r[0])),
    minZ:Math.min(...corners.map(r=>r[1])),maxZ:Math.max(...corners.map(r=>r[1]))};
}
const inWalk=(p,x,z)=>p.walks.some(r=>x>=r.minX&&x<=r.maxX&&z>=r.minZ&&z<=r.maxZ);
const farEnough=(x,z,r,a)=>x<=r.minX-a||x>=r.maxX+a||z<=r.minZ-a||z>=r.maxZ+a;

export function planNeighborhoodShopsV4(existingColliders=[]) {
  const selected=[];
  for (const p of NEIGHBORHOOD_LAYOUT) {
    const kinds=SHOPS[p.id];
    if(!kinds)continue;
    const reserve=NEIGHBORHOOD_RESERVATIONS.find(r=>r.id===p.id);
    if(!reserve)continue;
    const sites=[];
    for (let i=1;i<p.main.length;i++){
      const [ax,az]=p.main[i-1],[bx,bz]=p.main[i];
      const len=Math.hypot(bx-ax,bz-az);
      if(len<17)continue;
      const tx=(bx-ax)/len,tz=(bz-az)/len;
      for (const side of [1,-1]) for (let t=7.5;t<=len-7.5;t+=4.2){
        const x=ax+tx*t,z=az+tz*t;
        if(Math.abs(x)<35)continue;
        const site={x,z,tx:tx*side,tz:tz*side,nx:-tz*side,nz:tx*side};
        const body=bbox(site,0,OFFSET,WIDTH,DEPTH);
        const overhang=bbox(site,0,OFFSET+.17,WIDTH+.65,DEPTH+.78);
        if(!contains(reserve,overhang,.31)||p.walks.some(r=>intersect(r,body,.08)))continue;
        if(existingColliders.some(r=>intersect(r,overhang,.47)))continue;
        const interact=at(site,0,4.45);
        if(!inWalk(p,...interact))continue;
        if(existingColliders.some(r=>!farEnough(interact[0],interact[1],r,1.15)))continue;
        // Favor one storefront on each arrival leg, a few meters away from the bend.
        const nearFork=Math.min(t,len-t);
        sites.push({...site,body,overhang,interact,i,score:(i===1||i===p.main.length-1?13:0)+Math.min(13,nearFork)-Math.abs(Math.abs(x)-49)*.19});
      }
    }
    for(let k=0;k<kinds.length;k++){
      const inDistrict=selected.filter(s=>s.district===p.id);
      const possibles=sites.filter(s=>
        inDistrict.every(v=>!intersect(s.overhang,v.overhang,3.1)&&Math.hypot(s.x-v.x,s.z-v.z)>14.2));
      const best=possibles.sort((a,b)=>{
        const bonus=s=>k===1&&s.i!==inDistrict[0]?.i?18:0;
        return b.score+bonus(b)-a.score-bonus(a);
      })[0];
      if(best)selected.push({...best,district:p.id,definition:kinds[k]});
    }
  }
  return selected;
}

const GEOMETRY={
  box:new THREE.BoxGeometry(1,1,1),
  pot:new THREE.CylinderGeometry(.56,.39,1,10),
  cup:new THREE.CylinderGeometry(.46,.39,1,10),
  bowl:new THREE.CylinderGeometry(.54,.30,1,12),
  sphere:new THREE.IcosahedronGeometry(.55,1),
  torus:new THREE.TorusGeometry(.43,.085,5,12),
};
const d=new THREE.Object3D(), q=new THREE.Quaternion(), c=new THREE.Color();
function batches(group,entries,materials) {
  for(const [tag,items] of Object.entries(entries)){
    if(!items.length)continue;
    const [shape,kind]=tag.split(':');
    const m=new THREE.InstancedMesh(GEOMETRY[shape],materials[kind],items.length);
    m.name='Shop batch '+tag;m.castShadow=kind==='large';m.receiveShadow=true;
    items.forEach((v,i)=>{
      d.position.set(v.x,v.y,v.z);d.scale.set(v.w,v.h,v.d);
      d.rotation.set(0,v.yaw,0);
      if(v.pitch)d.quaternion.multiply(q.setFromAxisAngle(new THREE.Vector3(1,0,0),v.pitch));
      d.updateMatrix();m.setMatrixAt(i,d.matrix);m.setColorAt(i,c.setHex(v.color));
    });
    m.instanceMatrix.needsUpdate=true;m.instanceColor.needsUpdate=true;
    group.add(m);
  }
}
function fixture(site, entries) {
  const yaw=Math.atan2(-site.tz,site.tx);
  return (shape,kind,u,y,v,w,h,depth,color,pitch=0)=>{
    const [x,z]=at(site,u,v);const key=shape+':'+kind;
    (entries[key] ||= []).push({x,y,z,w,h,d:depth,color,pitch,yaw});
  };
}
function stock(site, draw) {
  const style=site.definition.style, rgb={metal:0xa9a8a1,wood:0xa4714f,brick:0xc07c5d,cream:0xece3cf,ice:0xe3eff3,leaf:0x648857,tan:0xd0a375};
  const b=(u,y,v,w,h,d,col)=>draw('box','detail',u,y,v,w,h,d,col);
  const p=(kind,u,y,v,w,h,d,col)=>draw(kind,'detail',u,y,v,w,h,d,col);
  const dot=(u,y,v,s,col)=>p('sphere',u,y,v,s,s,s,col);
  const trays=(n,colors)=>{
    for(let k=0;k<n;k++){
      const x=(k-(n-1)/2)*1.04;
      b(x,1.055,FRONT+.49,.93,.085,.74,rgb.wood);
      for(let ix=0;ix<3;ix++)for(let iy=0;iy<2;iy++) dot(x+(ix-1)*.23,1.20,FRONT+.33+iy*.22,.21+((k+ix+iy)%2)*.10,colors[(k+ix+iy)%colors.length]);
    }
  };
  if(style==='fruit'){
    trays(5,[0xc2c254,0x829854,0xf4a746,0xeb785e,0x84a360]);
    for(let i=0;i<4;i++)dot(-1.4+i*.52,1.59,FRONT+3.37,.47,i%2?0x72976a:0x507948);
  }else if(style==='bowls'){
    p('pot',-2.21,1.32,FRONT+.49,1.24,.56,1.04,rgb.metal);
    p('cup',-2.21,1.64,FRONT+.49,1.19,.08,1.02,0x777f83);
    for(let i=0;i<4;i++){
      const u=-.9+i*.72;
      p('bowl',u,1.18,FRONT+.38,.58,.28,.58,rgb.cream);
      p('cup',u,1.32,FRONT+.38,.47,.025,.47,0xb68443);
      for(let j=0;j<3;j++)dot(u-.1+j*.10,1.357,FRONT+.41,.056,j%2?0xf4e4a4:rgb.leaf);
    }
  }else if(style==='drink'||style==='coffee'){
    const iced=style==='coffee';
    p('pot',-1.76,1.34,FRONT+.43,1.07,.65,.89,rgb.metal);
    p('cup',-1.76,1.72,FRONT+.43,.85,.075,.81,0x879391);
    p('cup',-1.76,1.80,FRONT+.43,.30,.10,.30,0x775e4e);
    for(let i=0;i<5;i++){
      p('cup',-.9+i*.47,1.25,FRONT+.37,.34,.40,.34,iced?(i%2?0x78483c:0xc78c52):0xe4cda4);
      b(-.92+i*.47,1.48,FRONT+.37,.184,.043,.18,0xede2ca);
      if(iced)b(-.88+i*.47,1.515,FRONT+.37,.036,.25,.036,i%2?0xdc8a7b:0x647d8b);
    }
    b(1.93,1.18,FRONT+.42,.6,.27,.82,0xb08a64);
  }else if(style==='pan'){
    p('pot',-.62,1.20,FRONT+.45,1.14,.27,.90,0x56606a);
    p('bowl',-.62,1.40,FRONT+.45,1.05,.19,.88,0x56606a);
    p('cup',-.62,1.46,FRONT+.46,.70,.038,.60,0xe2bc83);
    b(.35,1.44,FRONT+.46,.69,.066,.079,rgb.metal);
    trays(3,[0xdcc182,0xb67e63,0x759a59]);
  }else if(style==='sweets'){
    p('cup',-1.69,1.13,FRONT+.48,1.25,.16,1.17,0x5f5c61);
    for(let j=0;j<7;j++){
      const t=j*2*Math.PI/7,u=-1.69+Math.cos(t)*.37,v=FRONT+.48+Math.sin(t)*.34;
      p('cup',u,1.225,v,.17,.054,.17,j%2?0xdfaa78:0xe9d0ab);
    }
    for(let i=0;i<6;i++)dot(.05+i*.33,1.20,FRONT+.41,.23,i%2?0xf1bd67:0xd89d6e);
    b(.93,1.061,FRONT+.41,1.89,.087,.68,rgb.wood);
  }else if(style==='skewer'){
    b(-.8,1.12,FRONT+.54,1.68,.19,.85,0x6e7074);
    for(let j=0;j<7;j++){
      b(-1.48+j*.22,1.22,FRONT+.55,.033,.037,.88,0xc3af88);
      for(let x=0;x<4;x++)dot(-1.48+j*.22,1.30,FRONT+.32+x*.144,.14,[0xddad89,0xb87c59,0xdfb48c][(j+x)%3]);
    }
    for(let i=0;i<3;i++)p('cup',1.64+i*.34,1.16,FRONT+.37,.21,.27,.21,i%2?0x984a49:0xc37a51);
  }else if(style==='ice'){
    for(let i=0;i<4;i++){
      p('bowl',-1.42+i*.94,1.15,FRONT+.38,.77,.28,.68,i%2?0xeac4ac:0xb6d6d1);
      p('sphere',-1.42+i*.94,1.38,FRONT+.38,.68,.55,.62,i%2?0xe3b4bc:rgb.ice);
      p('sphere',-1.42+i*.94,1.55,FRONT+.38,.33,.18,.34,i%2?0xdc6586:0xc477a0);
    }
  }
  for(let i=0;i<5;i++){
    const u=(i-2)*1.13;
    p('pot',u,1.43,FRONT+3.37,.47,.26,.43,[0xc49b76,0xe2d7b9,0xc4d7c6,0xd3bb87,0xc8ac9f][i]);
    p('cup',u,1.96,FRONT+3.37,.28,.23,.29,[0xc3ab8d,0xd8cbb2,0x8ca594,0xd89173,0x9193ad][i]);
  }
  // Terracotta jars honor the local pottery tradition without borrowing a real fixture.
  for (const [u,s] of [[-3.35,1.08],[3.38,.78]]) {
    const v=FRONT+.73;
    p('sphere',u,.41*s,v,.70*s,.74*s,.68*s,0xaa694e);
    p('pot',u,.72*s,v,.45*s,.31*s,.44*s,0xb47657);
    p('cup',u,.89*s,v,.48*s,.099*s,.47*s,0xc68562);
    for(let j=0;j<5;j++) b(u-.24*s+j*.12*s,.45*s+.06*s*(j%2),v-.31*s,.106*s,.042*s,.04,0xd6a777);
  }
}
function shopShell(site,entries,hasSeat=false) {
  const r=fixture(site,entries), v=FRONT, [wall,paint,cream,wood]=site.definition.colors;
  const add=(u,y,d,w,h,l,col,kind='large',pitch=0)=>r('box',kind,u,y,d,w,h,l,col,pitch);
  // Ground-story open display bay, top floor shutter, bracketed striped awning.
  add(0,.054,v+2.12,8.01,.10,4.17,0xc4ae90);
  add(0,2.35,v+4.08,8.03,4.70,.17,wall);
  for(const u of [-3.95,3.95]){
    add(u,2.34,v+2.07,.16,4.67,4.11,wall);
    add(u,1.55,v+.05,.27,3.03,.29,cream);
    add(u,.18,v+.01,.43,.31,.44,wood);
    add(u,3.08,v+.03,.39,.28,.40,wood);
  }
  add(0,3.82,v+.046,8.10,1.52,.18,wall);
  add(0,4.61,v+2.04,8.41,.30,4.43,wood);
  add(0,4.76,v+2.04,8.42,.13,4.43,cream);
  add(0,3.37,v-.062,7.45,.66,.12,paint);
  add(0,3.00,v-.075,7.48,.086,.127,cream);
  add(0,3.76,v-.077,7.48,.085,.125,cream);
  add(0,.49,v+.42,5.85,.91,.91,wood);
  add(0,.96,v+.39,6.17,.14,1.14,cream);
  for(let i=0;i<12;i++)add(-2.71+i*.49,.46,v-.055,.28,.74,.07,i%2?wood:wall,'detail');
  add(0,.13,v-.071,5.87,.23,.12,wood,'detail');
  for(const y of [1.26,1.82]) add(0,y,v+3.57,5.68,.14,.57,wood);
  for(const u of [-.26,2.58]) add(u,1.46,v+3.63,.12,1.53,.28,cream,'detail');
  for(const u of [-2.27,2.21]){
    add(u,4.11,v-.062,1.66,.62,.13,wood);
    add(u,4.12,v-.144,1.48,.49,.04,paint,'detail');
    for(let i=0;i<7;i++)add(u-.56+i*.18,4.11,v-.169,.056,.42,.055,cream,'detail');
  }
  for(let i=0;i<13;i++){
    const u=-3.82+i*.635, hue=i%2?cream:paint;
    add(u,2.785,v-.55,.653,.13,1.31,hue,'detail',-.22);
    add(u,2.649,v-1.184,.651,.222,.101,hue,'detail');
  }
  for(const u of [-3.66,3.66])add(u,2.61,v-.478,.13,.13,1.32,wood,'detail');
  for(const u of [-3.48,3.48]){
    add(u,3.08,v-.236,.13,.17,.37,wood,'detail');
    r('cup','glow',u,2.929,v-.42,.21,.24,.21,0xf2a560);
  }
  add(-3.28,1.61,v-.155,.68,.35,.066,paint,'detail');
  add(3.29,1.61,v-.155,.68,.35,.066,paint,'detail');
  stock(site,r);
  if(hasSeat){
    add(-3.56,.405,4.89,.61,.105,.64,wood,'detail');
    add(-3.56,.70,5.18,.61,.51,.09,wood,'detail');
    for(const u of [-3.76,-3.36])
      for(const v0 of [4.65,5.10])add(u,.19,v0,.09,.37,.085,0x665349,'detail');
  }
}

function addSignAtlas(group,sites,materialCollector) {
  if(typeof document==='undefined'||!sites.length)return;
  const cv=document.createElement('canvas');cv.width=1024;cv.height=384*sites.length;
  const g=cv.getContext('2d');if(!g)return;
  g.textAlign='center';g.textBaseline='middle';
  const pos=[], uv=[], ix=[];
  function write(text,ybase,height,bg,fg,sz){
    g.fillStyle=bg;g.fillRect(0,ybase,1024,height);
    g.strokeStyle=fg;g.lineWidth=4;
    g.strokeRect(18,ybase+12,988,height-24);
    g.strokeStyle='rgba(255,255,255,.36)';g.lineWidth=1.5;
    g.strokeRect(29,ybase+20,966,height-40);
    g.font='800 '+sz+'px sans-serif';
    g.fillStyle=fg;g.fillText(text,512,ybase+height/2+1,905);
  }
  function rectangle(site,u,y,v,w,h,bot,top){
    const [x0,z0]=at(site,u-w/2,v),[x1,z1]=at(site,u+w/2,v);
    const q=pos.length/3;pos.push(x0,y-h/2,z0,x1,y-h/2,z1,x1,y+h/2,z1,x0,y+h/2,z0);
    const lo=1-(bot+1)/cv.height,hi=1-(top+1)/cv.height;
    // Viewed from the street, the local tangent points to the viewer's left.
    uv.push(1,hi,0,hi,0,lo,1,lo);ix.push(q,q+2,q+1,q,q+3,q+2);
  }
  sites.forEach((site,i)=>{
    const top=i*384, hex=n=>'#'+n.toString(16).padStart(6,'0');
    write(site.definition.name,top,160,hex(site.definition.colors[1]),'#fff0ca',93);
    write(site.definition.note,top+160,112,hex(site.definition.colors[3]),'#f8dfab',58);
    write('เปิด',top+272,112,'#477568','#fff1d5',72);
    rectangle(site,0,3.43,FRONT-.134,6.93,.516,top,top+157);
    rectangle(site,0,3.09,FRONT-.157,5.04,.238,top+160,top+269);
    rectangle(site,-3.28,1.61,FRONT-.207,.63,.30,top+272,top+381);
  });
  const geom=new THREE.BufferGeometry();
  geom.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geom.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geom.setIndex(ix);
  const tex=new THREE.CanvasTexture(cv);tex.colorSpace=THREE.SRGBColorSpace;tex.anisotropy=4;
  const mat=new THREE.MeshBasicMaterial({map:tex,side:THREE.DoubleSide});
  materialCollector.push(mat);
  const mesh=new THREE.Mesh(geom,mat);mesh.name='Painted Thai shopboards';group.add(mesh);
}

// Compose before constructing the game's collision index and dialogueNpc list.
export function buildNeighborhoodShopsV4(scene, options={}) {
  const points=planNeighborhoodShopsV4(options.existingColliders||[]);
  const root=new THREE.Group();root.name='V4 neighborhood food shops';scene.add(root);
  const materials={
    large:new THREE.MeshLambertMaterial({color:0xffffff}),
    detail:new THREE.MeshLambertMaterial({color:0xffffff}),
    glow:new THREE.MeshLambertMaterial({color:0xffffff,emissive:0xf6ab69,emissiveIntensity:.12}),
  };
  const labels=[], byDistrict=new Map(), colliders=[], marketStalls=[], npcSpots=[], chunks=[], seats=new Set();
  for(const s of points){
    const rec=s.definition,id='v4_'+s.district+'_'+rec.key;
    const [x,z]=s.interact,[nx,nz]=at(s,0,FRONT+1.3);
    colliders.push({...s.body,kind:'sideShop',id});
    marketStalls.push({id,name:rec.name,x,z,foodType:rec.foodType,menuId:rec.menuId,foodLabel:rec.note,story:rec.story,reach:3.1});
    npcSpots.push({id:id+'_owner',kind:'vendor',stallId:id,name:rec.owner,role:'เพื่อนบ้านและคนขายของในราชบุรี',
      x:nx,z:nz,rotationY:Math.atan2(-s.nx,-s.nz),radius:3.2,district:s.district});
    if((s.district==='homes'&&rec.key==='fruit')||(s.district==='sunset'&&rec.key==='ice')) {
      const [sx,sz]=at(s,-3.56,4.89);
      if(!(options.existingColliders||[]).some(c=>!farEnough(sx,sz,c,.62))) {
        seats.add(s);
        npcSpots.push({id:'v4_'+s.district+'_neighbor',kind:'seated',
          name:s.district==='homes'?'ยายแจง':'ตาวิเชียร',role:'คนในซอย',
          x:sx,z:sz,seatY:.455,rotationY:Math.atan2(-s.nx,-s.nz),radius:2.55,district:s.district});
      }
    }
    if(!byDistrict.has(s.district))byDistrict.set(s.district,[]);
    byDistrict.get(s.district).push(s);
  }
  for(const [district,sites] of byDistrict){
    const group=new THREE.Group();group.name='Side-turn shops · '+district;root.add(group);
    const entries={};sites.forEach(s=>shopShell(s,entries,seats.has(s)));
    batches(group,entries,materials);addSignAtlas(group,sites,labels);
    chunks.push({group,sites});
  }
  function update(x,z){
    if(!Number.isFinite(x)||!Number.isFinite(z))return;
    for(const {group,sites} of chunks)group.visible=sites.some(s=>Math.abs(s.z-z)<178&&Math.abs(s.x-x)<120);
  }
  function setTimeOfDay(mode){
    materials.glow.emissiveIntensity=mode==='night'?.53:mode==='evening'?.30:.12;
    for(const m of labels)m.color.setHex(mode==='night'?0xe0d6c5:0xffffff);
  }
  update(0,0);
  return {root,colliders,marketStalls,npcSpots,update,setTimeOfDay,sites:points};
}
