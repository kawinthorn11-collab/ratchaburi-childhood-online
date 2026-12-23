import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createPerfMetrics,writeText,remoteCouldBeVisible,remoteVisibilityRadius} from '../docs/js/perf-v8.js';
import {PixelCharacter} from '../docs/js/player.js';
import {loadAvatarTemplate} from '../docs/js/avatar-v7.js';

test('fixed foreground ring retains latest samples but session hitch counters survive wrap',()=>{
  const m=createPerfMetrics(4);
  for (const value of [16,51,101,251,17,18,19,20,NaN,-1,0]) m.recordFrame(value);
  for(let i=0;i<9;i++) m.recordWork(i,i/2,{render:{calls:i,triangles:100,points:0,lines:0},memory:{geometries:2,textures:4},programs:[{}]});
  m.contextLost();m.contextRestored();m.setRemoteCounts(3,2);
  const s=m.snapshot();
  assert.equal(s.frameSamples,4);
  assert.equal(s.foregroundFrames,8);
  assert.deepEqual(s.frameMs,{mean:18.5,p50:18,p95:20,p99:20,max:20});
  assert.deepEqual(s.hitchRecent,{over50Ms:0,over100Ms:0,over250Ms:0});
  assert.deepEqual(s.hitchSession,{over50Ms:3,over100Ms:2,over250Ms:1,maxMs:251});
  assert.deepEqual(s.cpuFrameMs,{mean:6.5,p50:6,p95:8,p99:8,max:8});
  assert.equal(s.resources.calls,8);assert.equal(s.resources.programs,1);
  assert.deepEqual([s.contextLost,s.contextRestored,s.remoteVisible,s.remoteCulled],[1,1,3,2]);
  // snapshots cannot change the recorded data
  s.resources.calls=999;assert.equal(m.snapshot().resources.calls,8);
});

test('same text avoids repeated DOM mutation and distant avatar check is conservative',()=>{
  let writes=0,current='เดิม';
  const e={get textContent(){return current;},set textContent(v){writes++;current=v;}};
  for(let i=0;i<100;i++)assert.equal(writeText(e,'เดิม'),false);
  assert.equal(writeText(e,'ใหม่'),true);assert.equal(writeText(e,'ใหม่'),false);assert.equal(writes,1);
  // Camera far=340, orbit up to 16; allow nearby, in-orbit-range and margin.
  assert.equal(remoteCouldBeVisible(0,0,0,0,340),true);
  assert.equal(remoteCouldBeVisible(355,0,0,0,340),true);
  assert.equal(remoteCouldBeVisible(364,0,0,0,340),true);
  assert.equal(remoteCouldBeVisible(500,0,0,0,340,2.25,52),true,
    'wide landscape frustum extends beyond radial far plane');
  const radius=remoteVisibilityRadius(340,2.25,52);
  assert.equal(remoteCouldBeVisible(radius+1,0,0,0,340,2.25,52),false);
});

test('real avatars suppress identical labels, preserve gender/poses, free only owned prop resources',async()=>{
  const oldDoc=globalThis.document,oldFetch=globalThis.fetch;
  const ctx={clearRect(){},measureText(s){return {width:s.length*8};},fillRect(){},strokeRect(){},
    beginPath(){},moveTo(){},lineTo(){},closePath(){},fill(){},stroke(){},fillText(){}};
  globalThis.document={createElement(){return {width:0,height:0,getContext:()=>ctx};}};
  globalThis.fetch=async url=>{
    const bytes=await readFile(url);
    return {ok:true,arrayBuffer:async()=>bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)};
  };
  let a,b;
  try{
    const male=loadAvatarTemplate('male'),female=loadAvatarTemplate('female');
    a=new PixelCharacter({name:'Tester',shirt:'#aa0000'});
    b=new PixelCharacter({name:'Friend'});
    const initialNameVersion=a.nameLabel.tex.version;
    for(let i=0;i<100;i++)a.setAppearance('Tester','#aa0000');
    assert.equal(a.nameLabel.tex.version,initialNameVersion);
    a.setAppearance('New','#aa0000');assert.equal(a.nameLabel.tex.version,initialNameVersion+1);
    a.showBubble('Hi',1);const bubbleVersion=a.bubbleLabel.tex.version;
    a.advanceHidden(.7,true);assert.equal(a.bubbleLabel.sprite.visible,true);
    a.showBubble('Hi',1);assert.equal(a.bubbleLabel.tex.version,bubbleVersion);
    a.advanceHidden(1.1,true);assert.equal(a.bubbleLabel.sprite.visible,false);
    assert.ok(a.walkPhase>0);
    const legacy=a.legacyRigChildren[0].geometry;
    let legacyDisposed=0;legacy.addEventListener('dispose',()=>legacyDisposed++);
    await Promise.all([male,female]);await Promise.resolve();
    assert.equal(a.softAvatar.gender,'male');assert.equal(legacyDisposed,1);
    assert.equal(a.leftLeg.children.length,0);
    const material=a.softAvatar.root.children.find(m=>m.isSkinnedMesh&&m.material.color.getHexString()==='aa0000').material;
    let tintWrites=0;const originalSet=material.color.set.bind(material.color);
    material.color.set=(...args)=>{tintWrites++;return originalSet(...args);};
    for(let i=0;i<100;i++)a.setAppearance('New','#aa0000');
    assert.equal(tintWrites,0);
    a.setAppearance('New','#00aa00');assert.equal(tintWrites,1);
    a.setHeldItem('jar');
    const jar=a.heldGroup.children[0];
    let gd=0,md=0;
    jar.geometry.addEventListener('dispose',()=>gd++);
    jar.material.addEventListener('dispose',()=>md++);
    for(let i=0;i<100;i++)a.setHeldItem('jar');
    assert.equal(a.heldGroup.children[0],jar);
    assert.equal(gd,0);assert.equal(md,0);
    a.setHeldItem('f:basil');assert.equal(gd,1);assert.equal(md,1);
    b.setHeldItem('f:basil');
    let sharedDisposed=0;
    const foodMesh=b.heldGroup.children[0].children[0];
    foodMesh.geometry.addEventListener('dispose',()=>sharedDisposed++);
    a.setSeated(true);assert.equal(a.mealGroup.visible,true);
    a.setSeated(true);a.setPassenger(true);a.setSeated(false);
    assert.equal(a.mealGroup.visible,false);assert.equal(a.heldGroup.visible,true);
    a.setPassenger(false);
    a.setGender('female');await Promise.resolve();await Promise.resolve();
    assert.equal(a.softAvatar.gender,'female');
    assert.equal(a.heldGroup.parent,a.softAvatar.handAnchor);
    a.setBike(true);a.animate(.016,true,1);
    assert.ok(a.softAvatar.bones[11].rotation.x>0);
    a.setBike(false);a.setSeated(true);a.animate(.016,false,1);
    assert.equal(a.mealGroup.visible,true);
    a.setHeldItem('');assert.equal(sharedDisposed,0);
    let spriteDisposed=0;
    b.nameLabel.sprite.geometry.addEventListener('dispose',()=>spriteDisposed++);
    a.dispose();a.dispose();
    assert.equal(spriteDisposed,0);assert.equal(sharedDisposed,0);
    b.dispose();assert.equal(spriteDisposed,0);assert.equal(sharedDisposed,0);
  }finally{
    a?.dispose();b?.dispose();
    globalThis.document=oldDoc;globalThis.fetch=oldFetch;
  }
});
