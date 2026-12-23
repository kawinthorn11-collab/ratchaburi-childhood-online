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
import {createShopModel} from '../docs/js/shop-v4.js';
import {createLifeModel,LIFE_STORAGE_KEY} from '../docs/js/life-v5.js';
import {buyDish,nutritionForDish,persistHeldMeal,restoreHeldMeal} from '../docs/js/food-life-v5.js';
import {heldDish,menuFor} from '../docs/js/menus.js';
import {createJobShiftV5,JOBS_V5,JOB_WAGE_V5} from '../docs/js/jobs-v5.js';
import {buildBathroomsV5,createBathroomController} from '../docs/js/bathrooms-v5.js';
import {buildRobinsonLobbyV5,ROBINSON_LOBBY_V5} from '../docs/js/robinson-lobby-v5.js';

const ctx = new Proxy({}, {get(target,key){
  if(key==='measureText')return text=>({width:String(text).length*11});
  if(key==='getImageData'||key==='createImageData')return (w,h)=>({data:new Uint8ClampedArray((w||256)*(h||256)*4)});
  if(String(key).includes('Gradient'))return ()=>({addColorStop(){}});
  return target[key]||(()=>{});
}});
globalThis.document={createElement:()=>({width:512,height:512,getContext:()=>ctx})};

let fixture;
function makeWorld() {
  if(fixture) return fixture;
  const scene = new THREE.Scene();
  const world = buildRatchaburiWorld(scene,new THREE.DirectionalLight());
  buildExtras(scene,world);
  const elders=buildEldersV3(scene,world);
  world.colliders.push(...elders.colliders);
  const plaza= buildPlazaDetails(scene,world);
  world.colliders.push(...plaza.colliders);
  const store=buildConvenienceV4(scene,world);
  world.colliders.push(...store.colliders);
  const side=buildNeighborhoodShopsV4(scene,{existingColliders:world.colliders});
  world.colliders.push(...side.colliders);
  const community=buildCommunityV4(scene,[...side.npcSpots,...store.npcSpots]);
  world.colliders.push(...community.colliders);
  const baths=buildBathroomsV5(scene,world);
  world.colliders.push(...baths.colliders);
  const lobby=buildRobinsonLobbyV5(scene,world);
  world.colliders.push(...lobby.colliders);
  fixture={scene,world,store,side,baths,lobby};
  return fixture;
}

function checkPath(collision,waypoints,r=.45) {
  let [x,z]=waypoints[0];
  assert(!collision.isBlocked(x,z,r),`blocked start ${x},${z}`);
  for(const [nx,nz] of waypoints.slice(1)){
    const end=collision.move(x,z,nx-x,nz-z,r);
    assert(Math.hypot(end.x-nx,end.z-nz)<.001,`blocked route ${x},${z} → ${nx},${nz}; reached ${end.x},${end.z}`);
    [x,z]=[nx,nz];
  }
}

// Touch no live app, clock, provider, or browser. Renderer/FPS are a separate
// acceptance capture, not an inference from the synthetic canvas DOM below.


function memoryStorage() {
  const data=new Map();
  return {getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,String(value)),removeItem:key=>data.delete(key)};
}

test('real world meals debit integer satang once, restore valid paid held food, and raise the matching needs',()=>{
  const {world,side}=makeWorld();
  const foods=[...world.marketStalls,...side.marketStalls].flatMap(menuFor);
  const drink=foods.find(d=>d.shape==='drink'), meal=foods.find(d=>d.shape==='rice'||d.shape==='basil');
  assert(drink&&meal);
  const storage=memoryStorage();
  const life=createLifeModel({storage,initial:{balanceSatang:100000,hunger:47,thirst:48,bladder:18,bowel:19}});
  const before=life.getState();
  life.tick(35,{exertion:0.8});
  const after=life.getState();
  assert(after.hunger<before.hunger&&after.thirst<before.thirst);
  assert(after.bladder>before.bladder&&after.bowel>before.bowel);
  const water=buyDish(life,'',drink);
  assert(water.ok);
  assert.equal(life.getState().balanceSatang, before.balanceSatang-Math.round(drink.price*100));
  assert.equal(heldDish(water.held),drink);
  assert.deepEqual(buyDish(life,water.held,meal),{ok:false,reason:'already-held'});
  assert.equal(life.getState().balanceSatang,before.balanceSatang-water.satang);
  persistHeldMeal(storage,water.held);
  assert.equal(restoreHeldMeal(storage),water.held);
  assert(life.consume(nutritionForDish(heldDish(restoreHeldMeal(storage)))));
  persistHeldMeal(storage,'');
  assert.equal(restoreHeldMeal(storage),'');
  const hydrated=life.getState();
  assert(hydrated.thirst>after.thirst&&hydrated.bladder>after.bladder);
  const food=buyDish(life,'',meal);
  assert(food.ok && life.consume(nutritionForDish(heldDish(food.held))));
  assert(life.getState().hunger>hydrated.hunger&&life.getState().bowel>hydrated.bowel);
  assert.deepEqual(createLifeModel({storage}).getState(),life.getState());
  const broke=createLifeModel({storage:null,initial:{balanceSatang:0}});
  assert.deepEqual(buyDish(broke,'',drink),{ok:false,reason:'insufficient'});
  assert.equal(broke.getState().balanceSatang,0);
});

test('needs recover and clamp, malformed wallet operations cannot create or lose money',()=>{
  const storage=memoryStorage();
  storage.setItem(LIFE_STORAGE_KEY,JSON.stringify({hunger:-99,thirst:150,balanceSatang:-1,gender:'bogus'}));
  const life=createLifeModel({storage});
  assert.equal(life.getState().hunger,0);
  assert.equal(life.getState().thirst,100);
  assert.equal(life.getState().gender,'male');
  assert.equal(life.setGender('f'),false);
  assert.equal(life.setGender('female'),true);
  const balance=life.getState().balanceSatang;
  for(const bad of [0,-1,NaN,Infinity,'500',1.25,Number.MAX_SAFE_INTEGER+1]){
    assert.equal(life.spendSatang(bad),false);
    assert.equal(life.earnSatang(bad),false);
  }
  assert.equal(life.getState().balanceSatang,balance);
  life.tick(100000,{exertion:1,working:true});
  assert.deepEqual([life.getState().hunger,life.getState().thirst,life.getState().bladder,life.getState().bowel],[0,0,100,100]);
  const urgent=life.speedMultiplier({sprint:true});
  assert(urgent>0&&urgent<1,'needs should slow, never paralyze');
  life.consume({food:100,water:100});
  life.relieve('both');
  assert.deepEqual([life.getState().hunger,life.getState().thirst,life.getState().bladder,life.getState().bowel],[100,100,0,0]);
  assert.equal(life.speedMultiplier({sprint:true}),1);
});


test('six world job stations exist and two different completed 45-second shifts fund a real purchase',()=>{
  const {world,store,baths,lobby}=makeWorld();
  const collision=createCollisionWorld(world.colliders,(x,z)=>(world.isInsidePlayableArea(x,z)||store.contains(x,z)||baths.contains(x,z)||lobby.contains(x,z))&&baths.canEnter(x,z,'male'));
  assert.deepEqual(JOBS_V5.map(j=>j.id).sort(),['cleaning','delivery','grocery','restaurant','robinson','skewers']);
  function nearestWalkable(step) {
    const points=[];
    for(let x=-7;x<=7;x++)for(let z=-7;z<=7;z++){
      if(Math.hypot(x,z)*.25<1.80)points.push({...step,x:step.x+x*.25,z:step.z+z*.25,d:x*x+z*z});
    }
    return points.sort((a,b)=>a.d-b.d).find(p=>!collision.isBlocked(p.x,p.z));
  }
  for(const job of JOBS_V5) {
    assert(job.steps.length>1,job.id);
    for(const step of job.steps)assert(nearestWalkable(step),job.id+' '+step.label);
  }
  const life=createLifeModel({storage:null,initial:{balanceSatang:0}});
  const calls=[],actions=[];
  const engine=createJobShiftV5({earn:n=>{calls.push(n);life.earnSatang(n);},task:a=>actions.push(a)});
  const food=world.marketStalls.flatMap(menuFor).find(d=>d.price>0&&d.price*100<=2*JOB_WAGE_V5);
  assert(food);
  assert.equal(buyDish(life,'',food).ok,false);
  for(const [i,id] of ['restaurant','grocery'].entries()){
    const job=JOBS_V5.find(j=>j.id===id);
    assert.equal(engine.start(id,{x:9999,z:9999}),false);
    assert(engine.start(id,nearestWalkable(job.steps[0])));
    assert.equal(engine.start(id,job.steps[0]),false,'shift cannot reenter');
    assert.equal(engine.interact({x:9999,z:9999}),false,'task must be in reach');
    let position=nearestWalkable(job.steps[0]);
    for(const [j,step] of job.steps.entries()) {
      const point=nearestWalkable(step);
      if (j) {
        const route=canReachStation(collision,position, p=>engine.promptAt(p)===step.label);
        assert(route,job.id+' path to '+step.label);
        position=route;
      } else position=point;
      assert(engine.interact(position),step.label);
      assert.equal(engine.getState().index,j+1);
    }
    for(let n=0;n<449;n++)engine.update(.1,position);
    engine.update(.09,position);
    assert.equal(engine.getState().awaitingTime,true);
    assert.equal(life.getState().balanceSatang,i*JOB_WAGE_V5,'no early payout');
    engine.update(.011,position);
    assert.equal(engine.getState(),null);
    assert.equal(life.getState().balanceSatang,(i+1)*JOB_WAGE_V5);
    engine.update(100,job.steps.at(-1));
    assert.equal(life.getState().balanceSatang,(i+1)*JOB_WAGE_V5,'no payout replay');
  }
  assert.deepEqual(calls,[JOB_WAGE_V5,JOB_WAGE_V5]);
  assert.equal(actions.length,6);
  const purchase=buyDish(life,'',food);
  assert(purchase.ok);
  assert.equal(life.getState().balanceSatang,2*JOB_WAGE_V5-purchase.satang);
  const shop=createShopModel(store,{life,storage:null});
  const drink=store.products.find(p=>p.category==='drinks'&&p.price*100<life.getState().balanceSatang);
  assert(drink&&shop.add(drink.id));
  assert(!shop.add(drink.id),'same physical item cannot be held twice');
  const beforeCheckout=life.getState().balanceSatang;
  assert.equal(shop.checkout().totalSatang,Math.round(drink.price*100));
  assert.equal(life.getState().balanceSatang,beforeCheckout-Math.round(drink.price*100));
  assert.equal(shop.checkout(),null);
  life.tick(30,{exertion:1});
  const thirsty=life.getState().thirst;
  assert(shop.consume(drink.sku));
  assert(life.getState().thirst>thirsty);
  assert.equal(shop.consume(drink.sku),null);
  const job=JOBS_V5.find(j=>j.id==='delivery');
  assert(engine.start(job.id,job.steps[0]));
  assert(engine.interact(job.steps[0]));
  const deniedByBike={...job.steps[1],bike:false};
  engine.update(44,deniedByBike); engine.interact(deniedByBike);
  assert.equal(engine.getState().index,1,'walking does not satisfy bike delivery');
  const teleported={...job.steps[1],bike:true};
  engine.update(.01,{...job.steps[0],bike:true});
  engine.update(.01,teleported);engine.interact(teleported);
  assert.equal(engine.getState().index,1,'teleport does not earn ride distance');
  assert(engine.quit());
  engine.update(100,job.steps.at(-1));
  assert.deepEqual(calls,[JOB_WAGE_V5,JOB_WAGE_V5],'quit pays nothing');
});

function canReachStation(collision, origin, atTarget, radius=.45) {
  const offsets=[[.25,0],[0,.25],[-.25,0],[0,-.25]];
  const key=(x,z)=>Math.round((x-origin.x)*4)+','+Math.round((z-origin.z)*4);
  const queue=[origin], visited=new Set([key(origin.x,origin.z)]);
  for(let i=0;i<queue.length;i++) {
    const p=queue[i];
    if(atTarget(p))return p;
    for(const [dx,dz] of offsets) {
      const x=p.x+dx,z=p.z+dz,k=key(x,z);
      if(visited.has(k)||Math.abs(x-origin.x)>30||Math.abs(z-origin.z)>30||collision.isBlocked(x,z,radius))continue;
      const end=collision.move(p.x,p.z,dx,dz,radius);
      if(Math.hypot(end.x-x,end.z-z)>.001)continue;
      visited.add(k);queue.push({x,z});
    }
  }
  return null;
}


test('both public bathrooms have physically clear right doors, physically guarded wrong doors, and private reset sequences',()=>{
  const {world,store,baths,lobby}=makeWorld();
  assert.equal(baths.sites.length,2);
  assert.equal(baths.rooms.length,4);
  for(const room of baths.rooms){
    const other=room.gender==='male'?'female':'male';
    const base=(gender)=>createCollisionWorld(world.colliders,(x,z)=>
      (world.isInsidePlayableArea(x,z)||store.contains(x,z)||baths.contains(x,z)||lobby.contains(x,z))&&baths.canEnter(x,z,gender)
    );
    const right=base(room.gender), wrong=base(other);
    const {entrance,threshold,privacyPoint,washPoint,exitPoint}=room;
    const forecourt=[entrance.x,entrance.z+1.4], inside=[threshold.x,threshold.z-.85];
    checkPath(right,[forecourt,[entrance.x,entrance.z],inside]);
    assert.equal(wrong.isBlocked(...forecourt),false,room.id+' shared approach open');
    assert.equal(wrong.isBlocked(...inside),true,room.id+' wrong room blocked');
    const denied=wrong.move(entrance.x,entrance.z,inside[0]-entrance.x,inside[1]-entrance.z);
    assert(denied.blockedZ && denied.z>threshold.z,room.id+' wrong-room boundary stops movement');
    for(const p of [privacyPoint,washPoint,exitPoint])assert(!right.isBlocked(p.x,p.z),room.id+' phase target');
    const life=createLifeModel({storage:null,initial:{gender:room.gender,hunger:37,thirst:21,bladder:83,bowel:76}});
    const stages=[],notices=[],sounds=[],locks=[],unlocks=[];
    let resets=0;
    const ctrl=createBathroomController({bathrooms:baths,life:{...life,relieve:k=>{resets++;return life.relieve(k);}},
      onNotice:(m,e)=>notices.push(e),onPhase:(s,p)=>stages.push([s,p.private]),
      onLock:p=>locks.push(p),onUnlock:p=>unlocks.push(p),onSound:s=>sounds.push(s)});
    const p={...entrance,gender:other};
    assert(ctrl.onBlocked(p,...inside));
    assert(ctrl.interact(p));
    assert.equal(ctrl.isBusy,false);
    assert.deepEqual(notices.map(m=>m.kind),['wrong-door'],'repeated mismatches are throttled');
    assert.equal(life.getState().bladder,83);
    assert.equal(life.getState().bowel,76);
    p.gender=room.gender;
    assert(ctrl.interact({...p,bike:true}));
    assert.equal(ctrl.isBusy,false,'mounted rider cannot start the privacy sequence');
    assert(ctrl.interact(p));
    assert(ctrl.isBusy);
    assert(ctrl.interact(p),'E during active sequence is consumed rather than spawning another phase');
    assert.equal(locks.length,1);
    ctrl.update(1.07,p);
    assert.equal(ctrl.getState().phase,'relief');
    assert.equal(ctrl.getState().private,true);
    assert.equal(resets,0);
    ctrl.update(6,p);
    assert.equal(ctrl.getState().phase,'idle');
    assert.equal(ctrl.isBusy,false);
    assert.equal(resets,1);
    assert.equal(unlocks.length,1);
    assert.deepEqual(stages,[['door-close',false],['privacy',true],['relief',true],['flush',true],['wash',false],['door-open',false],['idle',false]]);
    assert.deepEqual(sounds,['door-close','flush','wash','door-open']);
    assert.deepEqual([life.getState().hunger,life.getState().thirst,life.getState().bladder,life.getState().bowel],[37,21,0,0]);
    ctrl.update(10,p);
    assert.equal(resets,1);
  }
});

test('Robinson shift has three connected indoor stations beyond the existing plaza without opening up the old facade',()=>{
  const {world,store,baths,lobby}=makeWorld();
  const grid=createCollisionWorld(world.colliders,(x,z)=>
    (world.isInsidePlayableArea(x,z)||store.contains(x,z)||baths.contains(x,z)||lobby.contains(x,z))&&baths.canEnter(x,z,'male'));
  const entrance=lobby.entrance;
  const job=JOBS_V5.find(j=>j.id==='robinson');
  assert.deepEqual(job.steps.map(p=>[p.x,p.z]),ROBINSON_LOBBY_V5.stations.map(p=>[p.x,p.z]));
  assert.equal(lobby.root.visible,false,'distant lobby is hidden before the first movement frame');
  lobby.update(.1,{x:0,z:0});
  assert.equal(lobby.root.visible,false,'not rendered at spawn');
  assert.equal(lobby.root.parent,null,'distant lobby is detached from scene graph');
  lobby.update(.1,{...entrance});
  assert(lobby.root.visible);
  assert(lobby.root.parent,'near lobby mounts in the scene graph');
  const roof=lobby.root.getObjectByName('Roof and enclosed glass vestibule');
  assert(roof.visible,'outer approach shows roof');
  checkPath(grid,[[0,-1176.5],[0,-1181.3],[entrance.x,entrance.z],[0,-1186.2]]);
  let here={x:0,z:-1186.2};
  for(const p of job.steps){
    assert(lobby.interiorContains(p.x,p.z));
    assert(!grid.isBlocked(p.x,p.z),p.label);
    const next=canReachStation(grid,here,q=>lobby.interiorContains(q.x,q.z)&&Math.hypot(q.x-p.x,q.z-p.z)<.32);
    assert(next,p.label+' accessible from previous station');here=next;
  }
  lobby.update(.1,here);
  assert.equal(roof.visible,false,'indoor view cuts away roof only inside');
  lobby.update(.1,entrance);
  assert(roof.visible,'exit restores roof');
  assert(grid.isBlocked(0,-1195.2),'old solid mall facade remains collision guarded');
  assert(!lobby.interiorContains(0,-1176.5),'original plaza is still outdoors');
  lobby.update(.1,{x:0,z:0});
  assert.equal(lobby.root.parent,null,'moving far again removes all lobby descendants from scene traversal');
});

test('V6 service customers, work counters, kitchen sink and delivery stations have reachable interaction points',async()=>{
  const {buildJobDefinitionsV6}=await import('../docs/js/service-jobs-v6.js');
  const {world,store,baths,lobby}=makeWorld();
  const collision=createCollisionWorld(world.colliders,(x,z)=>(world.isInsidePlayableArea(x,z)||store.contains(x,z)||baths.contains(x,z)||lobby.contains(x,z))&&baths.canEnter(x,z,'male'));
  for(const job of buildJobDefinitionsV6(JOBS_V5)){
    const entries=[['start',job.start],...Object.entries(job.servicePoints)];
    for(const [key,pt] of entries){
      let candidates=0;
      const r=job.id==='delivery'&&['check','handoff'].includes(key)?.60:.45;
      for(let ix=-5;ix<=5;ix++)for(let iz=-5;iz<=5;iz++){
        const dx=ix*.24,dz=iz*.24;
        if(Math.hypot(dx,dz)<=1.34&&!collision.isBlocked(pt.x+dx,pt.z+dz,r))candidates++;
      }
      assert.ok(candidates>=3,job.id+' '+key+' '+JSON.stringify(pt)+' needs several accessible positions');
    }
  }
});
