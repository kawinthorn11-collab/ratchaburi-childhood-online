import * as THREE from '../vendor/three.module.min.js';
import { makeCraftSignMaterial } from './signcraft.js';

// Fictional accessible lobby extension, not an exact floor plan of the real mall.
// Built between the active plaza and the existing Robinson glass entrance.
const FRONT=-1184.26, BACK=-1194.02, HALF=8.56, OPEN=2.38, TOP=4.00;
export const ROBINSON_LOBBY_V5 = Object.freeze({
  entrance:Object.freeze({x:0,z:FRONT+.62}),
  bounds:Object.freeze({minX:-HALF-.38,maxX:HALF+.38,minZ:BACK-.28,maxZ:FRONT+1.78}),
  indoor:Object.freeze({minX:-HALF+.11,maxX:HALF-.11,minZ:BACK+.11,maxZ:FRONT-.052}),
  stations:Object.freeze([
    Object.freeze({id:'receiving',x:-5.90,z:-1191.55,label:'รับกล่องที่จุดรับของในห้าง'}),
    Object.freeze({id:'display',x:0,z:-1190.32,label:'จัดของที่ชั้นจัดแสดงในห้าง'}),
    Object.freeze({id:'service',x:5.45,z:-1187.97,label:'แนะนำลูกค้าที่โต๊ะประชาสัมพันธ์'}),
  ]),
});
const bounds=(x,z,w,d)=>({minX:x-w/2,maxX:x+w/2,minZ:z-d/2,maxZ:z+d/2,kind:'robinsonLobby'});
const hit=(a,x,z)=>Number.isFinite(x)&&Number.isFinite(z)&&x>=a.minX&&x<=a.maxX&&z>=a.minZ&&z<=a.maxZ;
const box=new THREE.BoxGeometry(1,1,1), tube=new THREE.CylinderGeometry(.50,.50,1,10);
const scratch=new THREE.Object3D(), c1=new THREE.Color();
const pv=new THREE.Vector3();
function mat(color,opts={}){return new THREE.MeshLambertMaterial({color,...opts});}
function solid(parent,material,x,y,z,w,h,d,name='',angle=0) {
  const mesh=new THREE.Mesh(box,material);
  mesh.name=name;mesh.position.set(x,y,z);mesh.scale.set(w,h,d);mesh.rotation.y=angle;
  mesh.receiveShadow=true;parent.add(mesh);return mesh;
}
function batch(parent,items,geom,material,name){
  if(!items.length)return null;
  const m=new THREE.InstancedMesh(geom,material,items.length);
  m.name=name;m.receiveShadow=true;
  for(let i=0;i<items.length;i++){
    const a=items[i];scratch.position.set(a.x,a.y,a.z);
    scratch.scale.set(a.w,a.h,a.d);scratch.rotation.set(0,a.angle||0,0);scratch.updateMatrix();
    m.setMatrixAt(i,scratch.matrix);m.setColorAt(i,c1.setHex(a.color));
  }
  m.instanceMatrix.needsUpdate=true;m.instanceColor.needsUpdate=true;parent.add(m);return m;
}
function label(parent,title,subtitle,x,y,z,w,h,style='modern',angle=0) {
  const m=typeof document==='undefined'?mat(0x35594d):makeCraftSignMaterial(title,subtitle,undefined,undefined,style,[768,208]);
  const s=solid(parent,m,x,y,z,w,h,.059,title,angle);s.material.needsUpdate=true;return s;
}
function findLegacyCanopy(scene) {
  let hit=null;
  scene.updateMatrixWorld(true);
  scene.traverse(o=>{
    const p=o.geometry?.parameters;
    if(!o.isMesh||!p||Math.abs((p.width??1)-25)>.01||Math.abs((p.height??1)-.65)>.01||Math.abs((p.depth??1)-8.8)>.01)return;
    const pt=o.getWorldPosition(pv);
    if(Math.abs(pt.x)<.2&&Math.abs(pt.y-5.2)<.1&&Math.abs(pt.z+1192.2)<.19)hit=o;
  });
  return hit;
}
export function buildRobinsonLobbyV5(scene,world) {
  const root=new THREE.Group();root.name='Robinson shaded indoor service lobby V5';root.visible=false;
  const shell=new THREE.Group();shell.name='Roof and enclosed glass vestibule';root.add(shell);
  const interior=new THREE.Group();interior.name='Receiving, displays and customer service';root.add(interior);
  const glazing=new THREE.Group();glazing.name='Lobby glass panes';root.add(glazing);
  const colliders=[], stock=[], tileRows=[], frames=[], tubes=[], lights=[], awning=[];
  const cream=mat(0xe8e0ce), moss=mat(0x3f6f55), steel=mat(0xa3aba8), dark=mat(0x4e5e5e), floor=mat(0xd8ccb0);
  const glass=mat(0x92bdc5,{transparent:true,opacity:.26,depthWrite:false,side:THREE.DoubleSide});
  const signGlass=mat(0xacc5c3,{transparent:true,opacity:.18,depthWrite:false,side:THREE.DoubleSide});
  const emiss=mat(0xf8e2af,{emissive:0xf9dd9f,emissiveIntensity:.16});
  const c=(x,y,z,w,h,d,color,angle=0)=>({x,y,z,w,h,d,color,angle});
  const zz=(FRONT+BACK)/2;
  const wallFrame=(x,z,w,d)=>colliders.push(bounds(x,z,w,d));
  solid(interior,floor,0,.115,zz,HALF*2, .06, FRONT-BACK,'Mall nonslip slab');
  solid(interior,cream,0,.126,FRONT+.41,OPEN*2+.2,.048,.88,'Level accessible entrance apron');
  solid(interior,steel,0,.16,FRONT+.057,OPEN*2,.038,.17,'Metal entry threshold');
  for(let i=0;i<20;i++)for(let j=0;j<12;j++){
    const x=-HALF+i*.842+.41, z=BACK+j*.801+.42;
    tileRows.push(c(x,.15,z,.832,.004,.794,(i+j)%2?0xdfd4bd:0xe9dfca));
  }
  for (let i=0;i<11;i++){
    frames.push(c(-1.62+i*.321,.165,FRONT-.72,.052,.016,1.19,0x788d86));
  }
  frames.push(c(0,.164,FRONT-.72,3.62,.013,1.19,0x5d7670));
  solid(shell,moss,0,TOP,zz,HALF*2+.37,.15,FRONT-BACK+.19,'Atrium-connected opaque roof');
  solid(shell,cream,0,TOP-.18,zz,HALF*2+.27,.21,FRONT-BACK+.09,'Contemporary ceiling and soffit');
  for(const x of [-5.22,0,5.22]){
    for(const z of [-1192.21,-1187.41]) lights.push(c(x,TOP-.305,z,1.11,.053,.53,0xffeac8));
  }
  const rear=-1193.88;
  solid(interior,cream,0,1.90,rear,HALF*2,.3+3.64,.17,'Back wall against the existing atrium');
  solid(interior,moss,0,.41,rear+.11,HALF*2,.50,.053,'Green baseboard');
  wallFrame(0,rear,HALF*2,.17);
  for(const s of [-1,1]){
    const x=HALF*s;
    wallFrame(x,zz,.16,FRONT-BACK);
    solid(glazing,glass,x,1.79,zz,.058,3.01,FRONT-BACK-.12,'Side curtain glass');
    frames.push(c(x,.29,zz,.14,.29,FRONT-BACK,0x9caaa3));
    frames.push(c(x,3.43,zz,.16,.15,FRONT-BACK,0xe0e2d8));
    for(let zi=0;zi<=5;zi++)frames.push(c(x,1.92,BACK+(FRONT-BACK)*zi/5,.11,3.62,.105,0x82968e));
    const w=HALF-OPEN, xx=s*(OPEN+w/2);
    wallFrame(xx,FRONT,w,.16);
    solid(glazing,signGlass,xx,1.73,FRONT,w-.04,2.94,.046,'Patched front entrance glass');
    frames.push(c(xx,.27,FRONT,w,.29,.12,0x8c9a93));
    frames.push(c(xx,3.3,FRONT,w,.18,.12,0xc5cec0));
    for(let i=0;i<=4;i++)frames.push(c(s*(OPEN+w*i/4),1.89,FRONT,.106,3.62,.105,0x83988e));
    frames.push(c(s*OPEN,1.34,FRONT,.131,2.47,.15,0x586a65));
    awning.push(c(s*(OPEN+.82),2.60,FRONT,.70,.115,.39,0xadc4b8));
  }
  // Lintel remains visible at all times, even while the ceiling is cut away.
  solid(root,moss,0,3.59,FRONT,HALF*2,.77,.32,'Indoor lobby fascia');
  label(root,'โรบินสัน ไลฟ์สไตล์','โถงบริการ · ทางเข้า',0,3.60,FRONT+.212,10.7,.562);
  label(interior,'จุดรับสินค้า','งานพาร์ตไทม์',-5.40,2.65,rear+.155,4.02,.48,'lightbox');
  label(interior,'ชั้นจัดแสดง','ของใช้ประจำวัน',0,2.66,rear+.158,4.10,.48,'lightbox');
  label(interior,'ประชาสัมพันธ์','สอบถามเส้นทางในห้าง',5.60,2.67,rear+.157,4.17,.48,'lightbox');
  const doors=[];
  for(const s of [-1,1]) {
    const g=new THREE.Group();g.name=s<0?'Left sliding entrance leaf':'Right sliding entrance leaf';root.add(g);
    g.position.set(s*OPEN/2,.18,FRONT+.047);
    solid(g,signGlass,0,1.15,0,OPEN-.085,2.28,.042,'Clear sliding door');
    for(const y of [.08,2.29])solid(g,steel,0,y,0,OPEN,.079,.092,'Sliding door track');
    for(const x of [-OPEN/2+.024,OPEN/2-.024])solid(g,steel,x,1.16,0,.085,2.34,.09,'Sliding door frame');
    solid(g,moss,0,1.145,0,OPEN-.17,.044,.058,'Door visibility safety band');
    doors.push({g,s});
  }
  // Receiving bays and storage cartons. Small packaging is decorative, not collider spam.
  const receiving=0x8b7f67;
  frames.push(c(-7.40,.57,-1192.67,1.43,.90,1.49,receiving));
  frames.push(c(-7.40,1.05,-1192.67,1.51,.075,1.55,0xcbb58f));
  wallFrame(-7.40,-1192.67,1.51,1.55);
  for(let i=0;i<4;i++){
    const x=-7.77+i*.22;
    stock.push(c(x,1.245,-1192.54,.20,.31,.75,[0xceaa7a,0xba9167,0xd3b68d][i%3]));
    stock.push(c(x,1.406,-1192.54,.052,.013,.76,0xead7ae));
  }
  stock.push(c(-7.21,1.51,-1192.76,.44,.21,.38,0xc6a780));
  frames.push(c(-6.58,.31,-1193.15,.68,.46,.64,0xb18f65));
  wallFrame(-6.58,-1193.15,.68,.64);
  // Low glazed display shelving has two usable approaches from the entrance.
  const shelves=[{x:0,z:-1192.91,w:4.35,d:.85},{x:-7.52,z:-1188.28,w:1.11,d:2.09}];
  shelves.forEach((s,k)=>{
    wallFrame(s.x,s.z,s.w,s.d);
    for(const y of [.37,.78,1.20]) frames.push(c(s.x,y,s.z,s.w,.105,s.d,k?0x6f8d7f:0x98846b));
    for(const side of [-1,1])frames.push(c(s.x+side*(s.w*.5-.055),.778,s.z,.073,1.56,s.d,0x79877e));
    for(let row=0;row<3;row++)for(let j=0;j<(k?3:9);j++){
      const num=k?3:9, x=s.x+(j-(num-1)/2)*(s.w/(num+.85));
      const w=k?.238:.291, z=s.z-(k?.49:.056)+(j%2)*.09;
      const h=.14+((j+row*2)%4)*.048,y=.433+row*.417+h/2;
      const tones=[0xd39d7e,0x94b6a9,0xdac68b,0xa8b5be,0xcbb4ab];
      stock.push(c(x,y,z,w,h,.234,tones[(j+2*row)%tones.length]));
      stock.push(c(x,y+h*.04,z+.119,w*.72,h*.24,.014,0xe4dfcd));
      if((j+row)%4===0)tubes.push(c(x+.09,y-.02,z+.15,.095,.111,.095,0xb69270));
    }
  });
  // Information counter faces the working interaction point at its left-front corner.
  const deskX=6.77,deskZ=-1188.88;
  frames.push(c(deskX,.644,deskZ,1.42,1.04,.84,0x668978));
  frames.push(c(deskX,1.175,deskZ,1.54,.078,.94,0xe6d3af));
  frames.push(c(deskX,.891,deskZ+.438,1.26,.095,.048,0x9daf94));
  wallFrame(deskX,deskZ,1.54,.94);
  stock.push(c(6.92,1.325,-1188.99,.49,.30,.065,0x506568));
  stock.push(c(6.92,1.214,-1188.93,.226,.068,.23,0x657376));
  for(let j=0;j<4;j++)stock.push(c(6.28+j*.08,1.237+(j%2)*.025,-1188.69,.071,.027,.176,0xb49766));
  for(const [s,z] of [[1,-1186.01],[-1,-1185.60]]) {
    const px=s*7.91;
    tubes.push(c(px,.31,z,.51,.49,.51,0xbca274));
    stock.push(c(px,.70,z,.45,.40,.45,0x688973,.36));
    stock.push(c(px,.94,z,.32,.31,.35,0x8ba17e,.78));
    wallFrame(px,z,.51,.51);
  }
  batch(interior,tileRows,box,mat(0xffffff),'Commercial lobby floor checker');
  batch(root,frames,box,mat(0xffffff),'Aluminum frames and aisle fixtures');
  batch(root,stock,box,mat(0xffffff),'Labeled cartons and counter inventory');
  batch(root,tubes,tube,mat(0xffffff),'Containers in shelves');
  batch(root,awning,box,mat(0xffffff),'Sliding door safety indicator');
  batch(shell,lights,box,emiss,'Low-glare ceiling luminaires');
  const legacy=findLegacyCanopy(scene), wasVisible=legacy?.visible??true;
  let opening=0;
  function contains(x,z){return hit(ROBINSON_LOBBY_V5.bounds,x,z);}
  function interiorContains(x,z){return hit(ROBINSON_LOBBY_V5.indoor,x,z);}
  function update(dt,player,camera){
    if(!player||!Number.isFinite(player.x)||!Number.isFinite(player.z))return;
    const within=Math.hypot(player.x,player.z-FRONT)<=100;
    if(!within){
      if(root.parent===scene)scene.remove(root);
      if(legacy)legacy.visible=wasVisible;
      root.visible=false;
      return;
    }
    if(root.parent!==scene)scene.add(root);
    root.visible=true;
    const at=interiorContains(player.x,player.z);
    const near=Math.abs(player.x)<3.15&&Math.abs(player.z-FRONT)<3.20;
    opening+=(Number(near)-opening)*(1-Math.exp(-Math.min(.25,Math.max(0,Number(dt)||0))*9.2));
    for(const {g,s} of doors)g.position.x=s*(OPEN/2+opening*2.27);
    // The player's own exterior camera remains under the intact visible canopy.
    // Only being in the lobby reveals the room to the top-down controller.
    shell.visible=!at;
    glazing.visible=!at;
    if(legacy)legacy.visible=wasVisible&&!at;
    emiss.emissiveIntensity=world?.currentTimeMode==='night'?.55:world?.currentTimeMode==='evening'?.30:.16;
  }
  return {root,colliders,contains,interiorContains,update,stations:ROBINSON_LOBBY_V5.stations,entrance:ROBINSON_LOBBY_V5.entrance};
}
