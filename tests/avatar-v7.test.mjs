import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as THREE from '../docs/vendor/three.module.min.js';
import {avatarGender,skinWeights,readGLB,createSoftAnimeAvatar} from '../docs/js/avatar-v7.js';

const neutral={leftArm:{x:0,z:0},rightArm:{x:0,z:0},leftLeg:{x:0},rightLeg:{x:0}};
test('wire compatibility and anatomical skin weights',()=>{
  assert.equal(avatarGender('female'),'female');assert.equal(avatarGender('male'),'male');assert.equal(avatarGender(undefined),'male');assert.equal(avatarGender('invalid'),'male');
  for(const name of ['Continuous sculpted trousers','Sleeve','Arm and wrist','Neck','Nose bridge','Cotton tee','Sneaker outsole'])for(const x of [-.22,.22])for(let y=0;y<1.75;y+=.03){const w=skinWeights(name,x,y,0);assert.ok(w.every(([j,v])=>j>=0&&j<16&&v>=0&&v<=1));assert.ok(Math.abs(w.reduce((n,[,v])=>n+v,0)-1)<1e-6);}
});
for(const [gender,triangles] of [['male',17039],['female',19027]])test('chosen '+gender+' exact geometry, rest skin, and articulated poses',async()=>{
  const data=await readFile(new URL('../docs/assets/avatars/C-'+gender+'.glb',import.meta.url));
  const groups=readGLB(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength));
  const a=createSoftAnimeAvatar(groups,gender),other=createSoftAnimeAvatar(groups,gender);
  assert.equal(a.triangles,triangles);assert.ok(a.drawCalls<=20);assert.notEqual(a.bones[0],other.bones[0]);
  a.root.updateMatrixWorld(true);a.skeleton.update();
  const v=new THREE.Vector3(),p=new THREE.Vector3();
  for(const m of a.root.children.filter(o=>o.isSkinnedMesh)){
    const pos=m.geometry.attributes.position;
    for(let i=0;i<pos.count;i+=Math.max(1,Math.floor(pos.count/150))){
      v.fromBufferAttribute(pos,i);p.copy(v);m.applyBoneTransform(i,p);assert.ok(p.distanceTo(v)<1e-6);
    }
  }
  const rest=a.handAnchor.getWorldPosition(new THREE.Vector3());
  a.pose({...neutral,rightArm:{x:-1.5,z:.3},held:true,action:'eat'});a.root.updateMatrixWorld(true);a.skeleton.update();
  assert.ok(a.handAnchor.getWorldPosition(new THREE.Vector3()).distanceTo(rest)>.15);
  assert.equal(other.bones[7].rotation.x,0);
  a.pose({...neutral,seated:true});a.root.updateMatrixWorld(true);assert.ok(a.bones[10].rotation.x< -1.2&&a.bones[11].rotation.x>1.2);
  a.pose({...neutral,bike:true,moving:true,phase:1});assert.notEqual(a.bones[10].rotation.x,a.bones[13].rotation.x);
  for(let phase=0;phase<Math.PI*2;phase+=.3){
    a.pose({...neutral,bike:true,moving:true,phase});a.root.updateMatrixWorld(true);
    const grip=a.handAnchor.getWorldPosition(new THREE.Vector3());
    assert.ok(Math.hypot(grip.y+.28-1.09,grip.z-.54)<.04);
    for(const [idx,angle] of [[12,phase],[15,phase+Math.PI]]){
      const foot=a.bones[idx].getWorldPosition(new THREE.Vector3());
      assert.ok(Math.hypot(foot.y+.28-.115-(.38+.105*Math.sin(angle)),foot.z+.035-.105*Math.cos(angle))<.04);
    }
  }
  a.dispose();other.dispose();
});
