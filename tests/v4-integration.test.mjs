import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from '../docs/vendor/three.module.min.js';
import {buildRatchaburiWorld} from '../docs/js/world.js';
import {buildExtras} from '../docs/js/extras.js';
import {buildEldersV3} from '../docs/js/elders-v3.js';
import {buildPlazaDetails} from '../docs/js/plaza-detail.js';
import {buildConvenienceV4} from '../docs/js/convenience-v4.js';
import {buildNeighborhoodShopsV4} from '../docs/js/neighborhood-shops-v4.js';
import {buildCommunityV4} from '../docs/js/community-v4.js';
import {createCollisionWorld} from '../docs/js/collision.js';
import {createShopModel,nearbyShopProducts} from '../docs/js/shop-v4.js';
import {menuFor,heldDish,dishKey} from '../docs/js/menus.js';

const ctx=new Proxy({}, {get(target,key){
 if(key==='measureText')return text=>({width:String(text).length*11});
 if(key==='getImageData'||key==='createImageData')return (w,h)=>({data:new Uint8ClampedArray((w||256)*(h||256)*4)});
 if(String(key).includes('Gradient'))return ()=>({addColorStop(){}});
 return target[key]||(()=>{});
}});
globalThis.document={createElement:()=>({width:512,height:512,getContext:()=>ctx})};
const scene=new THREE.Scene();
const world=buildRatchaburiWorld(scene,new THREE.DirectionalLight());
buildExtras(scene,world);
const elders=buildEldersV3(scene,world);
world.colliders.push(...elders.colliders);
const plaza=buildPlazaDetails(scene,world);
world.colliders.push(...plaza.colliders);
const store=buildConvenienceV4(scene,world);
world.colliders.push(...store.colliders);
const side=buildNeighborhoodShopsV4(scene,{existingColliders:world.colliders});
world.colliders.push(...side.colliders);
const community=buildCommunityV4(scene,[...side.npcSpots,...store.npcSpots]);
world.colliders.push(...community.colliders);
const collision=createCollisionWorld(world.colliders,(x,z)=>world.isInsidePlayableArea(x,z)||store.contains(x,z));
const checkPath=(waypoints,r=.45)=>{
 let [x,z]=waypoints[0]; assert(!collision.isBlocked(x,z,r),'blocked start')
 for(let [nx,nz] of waypoints.slice(1)){
  const end=collision.move(x,z,nx-x,nz-z,r);
  assert(Math.hypot(end.x-nx,end.z-nz)<.001,`blocked route at ${nx},${nz}, reached ${end.x},${end.z}`);
  [x,z]=[nx,nz];
 }
};

test('V4 side shops, NPCs, and route to store are physically reachable',()=>{
 assert(side.marketStalls.length>=8);
 assert(community.npcs.length>=side.marketStalls.length);
 assert(community.npcs.every(n=>n.localOnly&&n.fallback&&n.greeting));
 for(const stall of side.marketStalls){
  assert(!collision.isBlocked(stall.x,stall.z),stall.id);
  assert(menuFor(stall).length>0,stall.id);
  assert(menuFor(stall).every(it=>heldDish(dishKey(it))===it),stall.id);
 }
 checkPath([[0,7.5],[-5,7.5],[-5,-126],[-33.4,-126],[-33.4,-134]]);
 for(let z=-1180;z<0;z+=2)for(const x of [-5,0,5])assert(!collision.isBlocked(x,z,.6),`main road obstruction ${x},${z}`);
});

test('every individually displayed convenience product can be reached and bought',()=>{
 assert(store.products.length>=60,'too few products')
 const ids=new Set(store.products.map(p=>p.id));
 assert.equal(ids.size,store.products.length);
 const seen=new Set(), visits=new Set(), queue=[[-33.4,-134]];
 const inc=.25, key=(x,z)=>Math.round(x/inc)+':'+Math.round(z/inc);
 for(let i=0;i<queue.length;i++){
  const [x,z]=queue[i], k=key(x,z);
  if(visits.has(k)||collision.isBlocked(x,z)||!store.contains(x,z))continue;
  visits.add(k);
  for(const p of nearbyShopProducts(store,{x,z,rot:0}))seen.add(p.id);
  for(const [dx,dz] of [[inc,0],[-inc,0],[0,inc],[0,-inc]]){
   const nx=x+dx,nz=z+dz;
   if(!visits.has(key(nx,nz))&&store.contains(nx,nz)){
    const end=collision.move(x,z,dx,dz,.45);
    if(Math.hypot(end.x-nx,end.z-nz)<.001)queue.push([nx,nz]);
   }
  }
 }
 const blocked=[...ids].filter(id=>!seen.has(id));
 assert.equal(blocked.length,0,`unreachable products: ${blocked.slice(0,25).join(', ')}`);
 assert([...visits].some(k=>{const [x,z]=k.split(':').map(v=>Number(v)*inc);return Math.hypot(x-store.checkout.x,z-store.checkout.z)<1.5;}),'checkout unreachable');
 const model=createShopModel(store);
 for(const product of store.products){assert(model.add(product.id),product.id);assert(!model.add(product.id),product.id);}
 const receipt=model.checkout();
 assert.equal(receipt.items.length,ids.size);
 assert.equal(receipt.total,store.products.reduce((s,p)=>s+p.price,0));
 assert.equal(model.snapshot().items.length,0);
 console.log('Reachable physical product instances:',seen.size,'reachable interior samples:',visits.size,'receipt total:',receipt.total);
});
