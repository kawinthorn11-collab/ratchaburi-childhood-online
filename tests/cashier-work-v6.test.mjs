import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from '../docs/vendor/three.module.min.js';
import {createCashierWorkV6,CASHIER_SITES_V6} from '../docs/js/cashier-work-v6.js';
import {buildRatchaburiWorld} from '../docs/js/world.js';
import {buildExtras} from '../docs/js/extras.js';
import {buildEldersV3} from '../docs/js/elders-v3.js';
import {buildPlazaDetails} from '../docs/js/plaza-detail.js';
import {buildConvenienceV4} from '../docs/js/convenience-v4.js';
import {buildNeighborhoodShopsV4} from '../docs/js/neighborhood-shops-v4.js';
import {buildCommunityV4} from '../docs/js/community-v4.js';
import {buildRobinsonLobbyV5} from '../docs/js/robinson-lobby-v5.js';
import {createCollisionWorld} from '../docs/js/collision.js';

const order={items:[{id:'pond-water',name:'น้ำดื่มใสใจ',price:9,qty:1},{id:'banana-chip',name:'กล้วยกรอบ',price:19,qty:1}],total:28,cash:50,change:22};
function state(id,phase,scannedCount=0,baggedCount=0,customerIndex=0){return {id,phase,order,scannedCount,baggedCount,customerIndex,customer:{name:'ป้ามะลิ'}}}
const update=(c,state,player,n=1)=>{for(let i=0;i<n;i++)c.update(state,.10,player);};
test('cashier customer visibly approaches the counter, goods follow scan/bag/cash/receipt and customer leaves carrying bags',()=>{
 for(const id of ['grocery','robinson']){
  const scene=new THREE.Scene(),c=createCashierWorkV6({scene}),site=CASHIER_SITES_V6[id],player={x:site.counter.x+1,z:site.counter.z};
  update(c,null,player,20);assert.equal(scene.children.length,0);
  update(c,state(id,'customer'),player);assert.equal(c.debug.active,id+':0');
  const npc=c.debug.customer,start=npc.position.clone();update(c,state(id,'customer'),player,80);
  assert(npc.position.distanceTo(start)>3);
  const final=site.route.at(-1);assert(Math.hypot(npc.position.x-final[0],npc.position.z-final[1])<.03);
  const props=c.debug.counter,water=props.getObjectByName('น้ำดื่มใสใจ'),banana=props.getObjectByName('กล้วยกรอบ');
  assert(water&&banana);update(c,state(id,'scan'),player,3);assert(water.visible&&banana.visible);
  const original=water.position.clone();update(c,state(id,'scan',1),player,15);assert(water.position.distanceTo(original)>.3);
  update(c,state(id,'bag',2,1),player);assert(!water.visible&&banana.visible,'only bagged product disappears from counter');
  update(c,state(id,'cash',2,2),player);assert(!water.visible&&!banana.visible);
  const bag=props.getObjectByName('ถุงใส่สินค้าที่ส่งให้ลูกค้า');assert(bag?.visible);
  const tender=props.getObjectByName('เงินสดที่ลูกค้ายื่นให้'),change=props.getObjectByName('เงินทอนที่จัดเตรียม'),receipt=props.getObjectByName('ใบเสร็จรายการขาย');
  assert.equal(tender.userData.amount,50);assert(tender.visible&&!change.visible&&!receipt.visible);
  update(c,state(id,'change',2,2),player);assert.equal(change.userData.amount,22);assert(change.visible&&!receipt.visible);
  update(c,state(id,'receipt',2,2),player);assert(receipt.visible&&!change.visible&&!tender.visible);
  c.event({kind:'receipt',jobId:id,order});assert.equal(c.debug.active,null);assert.equal(c.debug.departing,1);
  assert.equal(npc.getObjectByName('ถุงใส่สินค้าที่ส่งให้ลูกค้า').visible,true);
  update(c,state(id,'waiting',2,2),player,2);assert.equal(c.debug.active,null,'paid order must not respawn customer');
  update(c,state(id,'waiting',2,2),player,120);assert.equal(scene.children.length,0,'departure leaves scene');
  update(c,state(id,'customer',0,0,1),player,3);assert.equal(c.debug.active,id+':1');
  update(c,state(id,'customer',0,0,1),{x:9999,z:9999});assert.equal(scene.children.length,0,'detach outside room');
  c.dispose();
 }
});
test('cashier approach and exit path avoid exact world/store/mall collision footprints with .30m NPC radius',()=>{
 const ctx=new Proxy({}, {get(target,key){
   if(key==='measureText')return text=>({width:String(text).length*11});
   if(key==='getImageData'||key==='createImageData')return (w,h)=>({data:new Uint8ClampedArray((w||256)*(h||256)*4)});
   if(String(key).includes('Gradient'))return ()=>({addColorStop(){}});
   return target[key]||(()=>{});
 }});
 globalThis.document={createElement:()=>({width:512,height:512,getContext:()=>ctx})};
 const scene=new THREE.Scene(),world=buildRatchaburiWorld(scene,new THREE.DirectionalLight());
 buildExtras(scene,world);
 const elders=buildEldersV3(scene,world);world.colliders.push(...elders.colliders);
 const plaza=buildPlazaDetails(scene,world);world.colliders.push(...plaza.colliders);
 const store=buildConvenienceV4(scene,world);world.colliders.push(...store.colliders);
 const side=buildNeighborhoodShopsV4(scene,{existingColliders:world.colliders});world.colliders.push(...side.colliders);
 const community=buildCommunityV4(scene,[...side.npcSpots,...store.npcSpots]);world.colliders.push(...community.colliders);
 const lobby=buildRobinsonLobbyV5(scene,world);world.colliders.push(...lobby.colliders);
 const collision=createCollisionWorld(world.colliders,(x,z)=>world.isInsidePlayableArea(x,z)||store.contains(x,z)||lobby.contains(x,z));
 for(const [id,site] of Object.entries(CASHIER_SITES_V6)){
   const route=site.route;for(let i=0;i<route.length;i++){
     const [x,z]=route[i];assert(!collision.isBlocked(x,z,.30),id+' blocked '+x+','+z);
     if(i===0)continue;const [px,pz]=route[i-1],end=collision.move(px,pz,x-px,z-pz,.30);
     assert(Math.hypot(end.x-x,end.z-z)<.001,id+' blocked segment '+JSON.stringify({from:route[i-1],to:route[i],end}));
   }
 }
 delete globalThis.document;
});
