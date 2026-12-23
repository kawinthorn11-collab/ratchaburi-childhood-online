import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from '../docs/vendor/three.module.min.js';
import {createJournalModel,POSTCARDS,JOURNAL_ROUTES,RIDE_CHECKPOINTS,CLEANUP_POINTS,JOURNAL_STORAGE_KEY} from '../docs/js/community-v8.js';
import {buildRatchaburiWorld} from '../docs/js/world.js';
import {buildExtras} from '../docs/js/extras.js';
import {buildEldersV3} from '../docs/js/elders-v3.js';
import {buildPlazaDetails} from '../docs/js/plaza-detail.js';
import {buildConvenienceV4} from '../docs/js/convenience-v4.js';
import {buildNeighborhoodShopsV4} from '../docs/js/neighborhood-shops-v4.js';
import {buildCommunityV4} from '../docs/js/community-v4.js';
import {buildBathroomsV5} from '../docs/js/bathrooms-v5.js';
import {buildRobinsonLobbyV5} from '../docs/js/robinson-lobby-v5.js';
import {createCollisionWorld} from '../docs/js/collision.js';

const storage=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,String(v))};};
const player=(p,extra={})=>({x:p.x,z:p.z,bike:false,seated:false,riding_on:0,...extra});
const stampMap=new Map(POSTCARDS.map(p=>[p.id,p]));
const cleanupMap=new Map(CLEANUP_POINTS.map(p=>[p.id,p]));
const event=(mine,total=mine.length,kind='cleanup_state',extra={})=>({type:'community_event',kind,eventId:'river-cleanup-v1:78',mine,total,goal:10,...extra});

test('three real routes contain 12 unique persistent stamps, require correct target and on-foot proximity',()=>{
  assert.equal(POSTCARDS.length,12);
  assert.equal(new Set(POSTCARDS.map(p=>p.id)).size,12);
  assert.deepEqual(JOURNAL_ROUTES.flatMap(r=>r.ids).sort(),POSTCARDS.map(p=>p.id).sort());
  const disk=storage(),m=createJournalModel({storage:disk});
  assert.equal(m.startRoute('bad-id'),false);
  for(const route of JOURNAL_ROUTES){
    assert(m.startRoute(route.id));const first=stampMap.get(route.ids[0]);
    assert.equal(m.perform(player({...first,x:first.x+20}),false),false,'far');
    assert.equal(m.perform(player(first,{bike:true}),false),false,'dismount');
    assert.equal(m.perform(player(first,{riding_on:1}),false),false,'passenger');
    assert.equal(m.perform(player(stampMap.get(route.ids.at(-1))),false),false,'out of order');
    for(const id of route.ids){
      const p=stampMap.get(id);
      assert.equal(m.getState(player(p)).target.id,id);
      assert(m.perform(player(p),false));
      assert.equal(m.perform(player(p),false),false,'same stamp cannot be repeated');
    }
    assert.equal(m.getState().routes.find(r=>r.id===route.id).complete,true);
    assert.equal(m.startRoute(route.id),false);
  }
  assert.equal(m.getState().stampCount,12);
  assert.equal(m.getState().badges.collector,true);
  assert.deepEqual(createJournalModel({storage:disk}).getState().stamps,m.getState().stamps);
  assert.equal(JSON.parse(disk.getItem(JOURNAL_STORAGE_KEY)).stamps.length,12);
});

test('corrupt saved journal sanitizes unknown IDs/duplicates/invalid or huge personal best',()=>{
  const disk=storage();disk.setItem(JOURNAL_STORAGE_KEY,JSON.stringify({stamps:['clock','clock','unknown',null,{}],bestMs:-3}));
  const m=createJournalModel({storage:disk});
  assert.deepEqual(m.getState().stamps,['clock']);assert.equal(m.getState().bestMs,null);
  disk.setItem(JOURNAL_STORAGE_KEY,'bad json');assert.equal(createJournalModel({storage:disk}).getState().stampCount,0);
});

function ride(m,advance,speed=12) {
  const start=RIDE_CHECKPOINTS[0],finish=RIDE_CHECKPOINTS.at(-1);
  m.startRide();assert(m.perform(player(start,{bike:true}),false));
  const step=speed*.1;
  for(let z=start.z;z>finish.z;z-=step){
    advance(100);m.update(player({x:0,z},{bike:true}),false);
    if(!m.getState().active)break;
  }
  if(m.getState().active){advance(100);m.update(player(finish,{bike:true}),false);}
}
test('bicycle checkpoints require ordered continuous riding; record personal best only, persist and reject teleport or dismount',()=>{
  let t=0;const advance=n=>{t+=n;};
  const disk=storage(),m=createJournalModel({storage:disk,now:()=>t}),start=RIDE_CHECKPOINTS[0];
  m.startRide();
  assert.equal(m.perform(player(start),false),false);
  assert(m.perform(player(start,{bike:true}),false));
  advance(100);m.update(player(RIDE_CHECKPOINTS.at(-1),{bike:true}),false);
  assert.equal(m.getState().ride,null,'teleport cancels');
  assert.equal(m.getState().bestMs,null);
  assert.equal(m.getState().target.id,'start');
  assert(m.perform(player(start,{bike:true}),false));
  advance(100);m.update(player(start,{bike:false}),false);
  assert.equal(m.getState().ride,null,'dismount cancels');
  ride(m,advance,12);
  assert(m.getState().bestMs>=17000&&m.getState().bestMs<=20000,m.getState().bestMs);
  const oldBest=m.getState().bestMs;
  assert.equal(m.getState().badges.cyclist,true);
  ride(m,advance,20);
  const best=m.getState().bestMs;
  assert(best<oldBest&&best>=10000);
  ride(m,advance,10);
  assert.equal(m.getState().bestMs,best,'worse ride not replacing best');
  assert.equal(createJournalModel({storage:disk}).getState().bestMs,best);
});

test('cleanup online waits for real ack and deduplicates; current server total and local practice never mix',()=>{
  let t=0;const m=createJournalModel({now:()=>t});
  const pavilion=cleanupMap.get('pavilion'),foot=player(pavilion);
  m.startCleanup();
  assert.equal(m.perform(foot,true),false,'unknown round');
  assert(m.onNetworkEvent(event([])));
  const sent=[];
  assert(m.perform(foot,true,a=>{sent.push(a);return true;}));
  assert.deepEqual(sent,[{kind:'cleanup',point:'pavilion'}]);
  assert.equal(m.getState(foot,true).cleanup.total,0,'no optimistic award');
  assert.equal(m.perform(foot,true,()=>true),false,'pending request');
  assert(m.onNetworkEvent(event(['pavilion'],1,'cleanup_ack',{point:'pavilion',ok:true})));
  assert.deepEqual(m.getState(foot,true).cleanup.mine,['pavilion']);
  assert.equal(m.getState(foot,true).cleanup.total,1);
  assert.equal(m.perform(foot,true,()=>true),false,'same point not repeated');
  assert(m.onNetworkEvent(event(['pavilion','pavilion','invalid'],7)));
  assert.deepEqual(m.getState(foot,true).cleanup.mine,['pavilion']);
  assert.equal(m.getState(foot,true).cleanup.total,7,'other players progress');
  m.update(foot,false);
  assert.equal(m.getState(foot,false).cleanup.total,0,'local practice is distinct');
  assert(m.perform(foot,false));
  assert.equal(m.getState(foot,false).cleanup.total,1);
  m.onNetworkEvent(event([],0,'cleanup_state',{eventId:'river-cleanup-v1:79'}));
  assert.equal(m.getState(foot,true).cleanup.total,0,'new round');
  assert.deepEqual(m.getState(foot,true).cleanup.mine,[]);
  assert.equal(m.getState(foot,false).cleanup.total,1);
  assert.equal(m.onNetworkEvent(event([],11)),false,'reject invalid progress');
  assert.equal(m.onNetworkEvent(event([],10)),true);
  assert.equal(m.getState(foot,true).target,null);
});

test('online failed or stale action does not grant cleanup; local practice reaches exactly five points once',()=>{
  let t=0;const m=createJournalModel({now:()=>t}),p=player(CLEANUP_POINTS[0]);
  m.startCleanup();m.onNetworkEvent(event([]));
  assert.equal(m.perform(p,true,()=>false),false);
  assert.equal(m.getState(p,true).cleanup.pending,null);
  assert(m.perform(p,true,()=>true));
  t+=8100;m.update(p,true);
  assert.equal(m.getState(p,true).cleanup.pending,null);
  assert.equal(m.getState(p,true).cleanup.total,0);
  assert(m.perform(p,true,()=>true));
  m.onNetworkEvent(event([],0,'cleanup_ack',{point:'pavilion',ok:false,reason:'far'}));
  assert.equal(m.getState(p,true).cleanup.pending,null);
  assert.equal(m.getState(p,true).cleanup.total,0);
  for(const point of CLEANUP_POINTS){
    const foot=player(point);
    assert.equal(m.perform(player(point,{bike:true}),false),false);
    assert(m.perform(foot,false));
    assert.equal(m.perform(foot,false),false);
  }
  assert.equal(m.getState(p,false).cleanup.total,5);
  assert.equal(m.getState(p,false).active,null);
});

test('all new landmark, event and bicycle checkpoints reachable against actual assembled world collision',()=>{
  const ctx=new Proxy({}, {get(target,key){
    if(key==='measureText')return text=>({width:String(text).length*11});
    if(key==='getImageData'||key==='createImageData')return (w,h)=>({data:new Uint8ClampedArray((w||256)*(h||256)*4)});
    if(String(key).includes('Gradient'))return ()=>({addColorStop(){}});
    return target[key]||(()=>{});
  }});
  globalThis.document={createElement:()=>({width:512,height:512,getContext:()=>ctx})};
  const scene=new THREE.Scene(),world=buildRatchaburiWorld(scene,new THREE.DirectionalLight());
  buildExtras(scene,world);
  world.colliders.push(...buildEldersV3(scene,world).colliders);
  world.colliders.push(...buildPlazaDetails(scene,world).colliders);
  const store=buildConvenienceV4(scene,world);world.colliders.push(...store.colliders);
  const side=buildNeighborhoodShopsV4(scene,{existingColliders:world.colliders});world.colliders.push(...side.colliders);
  world.colliders.push(...buildCommunityV4(scene,[...side.npcSpots,...store.npcSpots]).colliders);
  const baths=buildBathroomsV5(scene,world);world.colliders.push(...baths.colliders);
  const lobby=buildRobinsonLobbyV5(scene,world);world.colliders.push(...lobby.colliders);
  const c=createCollisionWorld(world.colliders,(x,z)=>(world.isInsidePlayableArea(x,z)||store.contains(x,z)||baths.contains(x,z)||lobby.contains(x,z))&&baths.canEnter(x,z,'male'));
  const start=[4,8],q=[start],seen=new Set([start.join(',')]);
  for(let i=0;i<q.length;i++){
    const [x,z]=q[i];
    for(const [dx,dz] of [[0,1],[0,-1],[1,0],[-1,0]]){
      const a=x+dx,b=z+dz,key=a+','+b;
      if(a< -28||a>86||b< -255||b>20||seen.has(key)||c.isBlocked(a,b,.6))continue;
      // Sweep the whole one-meter segment, not just endpoints.
      const r=c.move(x,z,dx,dz,.6);if(Math.hypot(r.x-a,r.z-b)>.001)continue;
      seen.add(key);q.push([a,b]);
    }
  }
  for(const p of [...POSTCARDS,...RIDE_CHECKPOINTS,...CLEANUP_POINTS]){
    assert(!c.isBlocked(p.x,p.z,.6),p.id+' blocked');
    assert(seen.has(p.x+','+p.z),p.id+' unreachable');
  }
  for(let i=1;i<RIDE_CHECKPOINTS.length;i++){
    const a=RIDE_CHECKPOINTS[i-1],b=RIDE_CHECKPOINTS[i],r=c.move(a.x,a.z,b.x-a.x,b.z-a.z,.6);
    assert(Math.hypot(r.x-b.x,r.z-b.z)<.001,b.id+' direct bicycle road blocked');
  }
});
