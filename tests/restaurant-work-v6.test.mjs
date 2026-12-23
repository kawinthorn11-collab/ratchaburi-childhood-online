import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../docs/vendor/three.module.min.js';
import { createRestaurantWorkV6, RESTAURANT_WORK_V6 } from '../docs/js/restaurant-work-v6.js';
import { buildRatchaburiWorld } from '../docs/js/world.js';
import { buildExtras } from '../docs/js/extras.js';
import { buildEldersV3 } from '../docs/js/elders-v3.js';
import { buildPlazaDetails } from '../docs/js/plaza-detail.js';
import { buildConvenienceV4 } from '../docs/js/convenience-v4.js';
import { buildNeighborhoodShopsV4 } from '../docs/js/neighborhood-shops-v4.js';
import { buildCommunityV4 } from '../docs/js/community-v4.js';
import { createCollisionWorld } from '../docs/js/collision.js';
import { buildBathroomsV5 } from '../docs/js/bathrooms-v5.js';
import { buildRobinsonLobbyV5 } from '../docs/js/robinson-lobby-v5.js';
const ctx = new Proxy({}, {get(target,key){if(key==='measureText')return text=>({width:String(text).length*11});if(key==='getImageData'||key==='createImageData')return (w,h)=>({data:new Uint8ClampedArray((w||256)*(h||256)*4)});if(String(key).includes('Gradient'))return ()=>({addColorStop(){}});return target[key]||(()=>{});}});
globalThis.document={createElement:()=>({width:512,height:512,getContext:()=>ctx})};
function fixture(){const scene=new THREE.Scene(), avatar={rig:new THREE.Group()};scene.add(avatar.rig);return {scene,avatar,visual:createRestaurantWorkV6({scene,avatar})};}
function state(id,phase,carried=null,actionRunning=false,actionProgress=0,customerIndex=0,qty=3){return {id,phase,customer:{name:'ป้าน้อย',orderLabel:id==='restaurant'?'ข้าวกะเพราไข่ดาว':'ลูกชิ้นปิ้ง'},order:{id:id==='restaurant'?'basil':'meatball',qty},carried,actionRunning,actionProgress,customerIndex};}
function object(v,name){const o=v.root.getObjectByName(name);assert(o,name);return o;}
function advance(v,s,t=.2){for(let n=0;n<Math.ceil(t/.1);n++)v.update(s,.1,{x:38,z:-8});}

test('restaurant creates a walking customer on demand, then seats them, carries ticket and meal, cooks, eats, clears/washes and fully disposes',()=>{
 const {scene,avatar,visual:v}=fixture();assert.equal(v.root.parent,null);assert.equal(v.root.children.length,0);
 advance(v,state('restaurant','order'),.3);assert.equal(v.root.parent,scene);const npc=object(v,'ลูกค้า ลูกค้า');assert(npc.position.z>-9);
 advance(v,state('restaurant','order'),3);assert(Math.abs(npc.position.x-36.51)<.001);assert.equal(npc.position.z,-9);
 advance(v,state('restaurant','ticket','ticket'));assert(avatar.rig.getObjectByName('V6 service prop'));assert(avatar.rig.getObjectByName('ใบสั่งอาหาร'));
 advance(v,state('restaurant','cook',null,false));assert.equal(object(v,'ไอร้อนจากเตา').visible,false);
 advance(v,state('restaurant','cook',null,true,.5),1);assert.equal(object(v,'ไอร้อนจากเตา').visible,true);assert.equal(avatar.rig.getObjectByName('V6 service prop'),undefined);
 advance(v,state('restaurant','collect'));assert(object(v,'อาหารพร้อมเสิร์ฟ').visible);
 advance(v,state('restaurant','serve','meal'));assert(avatar.rig.getObjectByName('actual meal contents'));
 advance(v,state('restaurant','wait-eat',null,false,.65));assert(object(v,'จานอาหารลูกค้า').visible);assert(object(v,'จานอาหารลูกค้า').getObjectByName('actual meal contents').scale.x<.4);
 advance(v,state('restaurant','clear'));assert(!object(v,'จานอาหารลูกค้า').visible);
 advance(v,state('restaurant','wash','dishes'));assert(avatar.rig.getObjectByName('V6 service prop'));assert(!object(v,'น้ำไหลและฟองล้างจาน').visible);
 advance(v,state('restaurant','wash','dishes',true,.4));assert(object(v,'น้ำไหลและฟองล้างจาน').visible);assert.equal(avatar.rig.getObjectByName('V6 service prop'),undefined);
 advance(v,state('restaurant','rack','clean-dishes'));assert(avatar.rig.getObjectByName('V6 service prop'));assert(!object(v,'น้ำไหลและฟองล้างจาน').visible);
 advance(v,state('restaurant','waiting'));assert.equal(npc.visible,false);
 advance(v,state('restaurant','order',null,false,0,1),.2);assert(object(v,'ลูกค้า ลูกค้า').position.z>-9);
 v.onServiceEvent({jobId:'restaurant',kind:'cancel'});assert.equal(v.root.parent,null);assert.equal(v.root.children.length,0);assert.equal(avatar.rig.children.length,0);
});

test('skewer visuals follow exact order quantity, real grill progress, handoff and clean teardown',()=>{
 const {scene,avatar,visual:v}=fixture();advance(v,state('skewers','order',null,false,0,0,2),2);
 assert.equal(v.root.parent,scene);assert.equal(object(v,'ไม้ลูกชิ้น').children.filter(s=>s.visible).length,2);
 advance(v,state('skewers','grill',null,false,0,0,2));assert.equal(object(v,'ไอร้อนจากเตา').visible,false);
 advance(v,state('skewers','grill',null,true,.45,0,2));assert.equal(object(v,'ไอร้อนจากเตา').visible,true);
 advance(v,state('skewers','pack',null,false,0,0,2));assert(object(v,'ถุงกระดาษไม้ย่าง').visible);
 advance(v,state('skewers','handoff','skewer',false,0,0,2));assert(avatar.rig.getObjectByName('V6 service prop'));
 advance(v,state('skewers','cash',null,false,0,0,2));assert(object(v,'เงินสดและเงินทอน').visible);assert.equal(avatar.rig.children.length,0);
 advance(v,null);assert.equal(v.root.parent,null);assert.equal(v.root.children.length,0);
});

test('all new kitchen, sink and skewer service approaches stay walkable in the full map',()=>{
 const scene=new THREE.Scene(),world=buildRatchaburiWorld(scene,new THREE.DirectionalLight());buildExtras(scene,world);
 const elders=buildEldersV3(scene,world);world.colliders.push(...elders.colliders);
 const plaza=buildPlazaDetails(scene,world);world.colliders.push(...plaza.colliders);
 const store=buildConvenienceV4(scene,world);world.colliders.push(...store.colliders);
 const side=buildNeighborhoodShopsV4(scene,{existingColliders:world.colliders});world.colliders.push(...side.colliders);
 world.colliders.push(...buildCommunityV4(scene,[...side.npcSpots,...store.npcSpots]).colliders);
 const baths=buildBathroomsV5(scene,world);world.colliders.push(...baths.colliders);const lobby=buildRobinsonLobbyV5(scene,world);world.colliders.push(...lobby.colliders);
 const collision=createCollisionWorld(world.colliders,(x,z)=>(world.isInsidePlayableArea(x,z)||store.contains(x,z)||baths.contains(x,z)||lobby.contains(x,z))&&baths.canEnter(x,z,'male'));
 const positions=[[37.64,-8.23],[39.5,-7.3],[37.1,-6.05],[42,13.2],[44.4,14.42],[43.3,14.42]];
 for(const [x,z] of positions)assert(!collision.isBlocked(x,z),`blocked station ${x},${z}`);
 const r=RESTAURANT_WORK_V6;
 assert(world.diningTables.some(t=>Math.hypot(t.seatX-r.seat.x,t.seatZ-r.seat.z)<.01),'customer has actual existing seat');
 for(const i of [0,1,3,4]){
   const [sx,sz]=positions[i], [ex,ez]=positions[i+1], visited=new Set(), queue=[[sx,sz]];
   const key=(x,z)=>Math.round(x*4)+','+Math.round(z*4);visited.add(key(sx,sz));let found=false;
   for(let j=0;j<queue.length;j++){const [x,z]=queue[j];if(Math.hypot(x-ex,z-ez)<.45){found=true;break;}
    for(const [dx,dz] of [[.25,0],[-.25,0],[0,.25],[0,-.25]]){const nx=x+dx,nz=z+dz,k=key(nx,nz);
      if(visited.has(k)||Math.abs(nx-sx)>8||Math.abs(nz-sz)>8||collision.isBlocked(nx,nz))continue;
      const end=collision.move(x,z,dx,dz);if(Math.hypot(end.x-nx,end.z-nz)>.01)continue;visited.add(k);queue.push([nx,nz]);}
   }assert(found,`route ${sx},${sz} to ${ex},${ez}`);
 }
});
