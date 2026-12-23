import * as THREE from '../vendor/three.module.min.js';

// The chosen, locally sculpted Option C assets are loaded unchanged. They contain
// indexed POSITION/NORMAL meshes, opaque PBR materials, and no external resources.
// Batch by source material and add anatomical weights without changing rest shape.
export const avatarGender = value => value === 'female' ? 'female' : 'male';
const cache = new Map();
const BONE = Object.freeze({root:0,pelvis:1,spine:2,head:3,leftUpper:4,leftFore:5,leftHand:6,rightUpper:7,rightFore:8,rightHand:9,leftThigh:10,leftShin:11,leftFoot:12,rightThigh:13,rightShin:14,rightFoot:15});
const joints=[
  ['root',-1,0,0,0],['pelvis',0,0,.83,0],['spine',1,0,1.06,0],['head',2,0,1.39,0],
  ['leftUpper',2,-.145,1.268,0],['leftFore',4,-.235,1.073,-.006],['leftHand',5,-.262,.932,.018],
  ['rightUpper',2,.145,1.268,0],['rightFore',7,.235,1.073,-.006],['rightHand',8,.262,.932,.018],
  ['leftThigh',1,-.073,.81,-.012],['leftShin',10,-.082,.53,.003],['leftFoot',11,-.096,.135,-.015],
  ['rightThigh',1,.073,.81,-.012],['rightShin',13,.082,.53,.003],['rightFoot',14,.096,.135,-.015]
];
const smooth=(a,b,y)=>{const t=THREE.MathUtils.clamp((y-a)/(b-a),0,1);return t*t*(3-2*t);};
const blend=(a,b,t)=>[[a,1-t],[b,t]];
const sides=['left','right'];
const gripBones=[BONE.root,BONE.pelvis,BONE.spine,BONE.rightUpper,BONE.rightFore,BONE.rightHand];
export function skinWeights(name,x,y,z) {
  const arm=x<0?[BONE.leftUpper,BONE.leftFore,BONE.leftHand]:[BONE.rightUpper,BONE.rightFore,BONE.rightHand];
  const leg=x<0?[BONE.leftThigh,BONE.leftShin,BONE.leftFoot]:[BONE.rightThigh,BONE.rightShin,BONE.rightFoot];
  if(/face and cranium|hair|fringe|bob|temple|Brow|Ear|Iris|Pupil|Eye catchlight|sclera|lash|Nose|smile|Gold stud/i.test(name))return [[BONE.head,1]];
  if(/Hand|Thumb/.test(name))return [[arm[2],1]];
  if(/Arm and wrist|Sleeve|Rolled cuff/.test(name)){
    if(y<.97)return blend(arm[2],arm[1],smooth(.91,.97,y));
    if(y<1.15)return blend(arm[1],arm[0],smooth(1.02,1.15,y));
    return blend(arm[0],BONE.spine,(1-smooth(.125,.178,Math.abs(x)))*smooth(1.23,1.31,y)*.6);
  }
  if(/trousers|trouser stitching/i.test(name)){
    if(y<.21)return blend(leg[2],leg[1],smooth(.115,.21,y));
    if(y<.68)return blend(leg[1],leg[0],smooth(.44,.62,y));
    return blend(leg[0],BONE.pelvis,smooth(.71,.87,y));
  }
  if(/Ankle and sock/.test(name))return blend(leg[2],leg[1],smooth(.12,.21,y));
  if(/Sneaker|Lace|Midsole/i.test(name))return [[leg[2],1]];
  if(/satchel/i.test(name))return [[BONE.pelvis,1]];
  if(/Neck/.test(name))return blend(BONE.spine,BONE.head,smooth(1.35,1.43,y));
  return blend(BONE.pelvis,BONE.spine,smooth(.84,1.14,y));
}

export function readGLB(buffer) {
  const d=new DataView(buffer);
  if(d.byteLength<20||d.getUint32(0,true)!==0x46546c67||d.getUint32(4,true)!==2||d.getUint32(8,true)!==buffer.byteLength)throw Error('Invalid avatar GLB');
  let json,bin;
  for(let i=12;i+8<=d.byteLength;){
    const n=d.getUint32(i,true),type=d.getUint32(i+4,true);i+=8;
    if(i+n>d.byteLength)throw Error('Truncated avatar asset');
    if(type===0x4e4f534a)json=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,i,n)));
    else if(type===0x004e4942)bin=buffer.slice(i,i+n);i+=n;
  }
  if(!json||!bin)throw Error('Missing embedded avatar geometry');
  const ct={5121:Uint8Array,5123:Uint16Array,5125:Uint32Array,5126:Float32Array};
  const dim={SCALAR:1,VEC3:3};
  function access(i){
    const a=json.accessors[i],v=json.bufferViews[a.bufferView],T=ct[a.componentType],size=dim[a.type];
    if(!T||!size||v.byteStride||a.sparse||v.buffer!==0)throw Error('Unexpected avatar accessor');
    return new T(bin,(v.byteOffset||0)+(a.byteOffset||0),a.count*size);
  }
  const buckets=new Map();
  for(const node of json.nodes){
    if(node.mesh===undefined)continue;
    if(node.matrix||node.translation||node.rotation||node.scale)throw Error('Avatar transform must be baked');
    for(const p of json.meshes[node.mesh].primitives){
      if(p.mode!==undefined&&p.mode!==4)throw Error('Nontriangle avatar');
      const key=/Cotton tee|Knitted crew neck/.test(node.name)?'shirt:'+p.material:String(p.material);
      if(!buckets.has(key))buckets.set(key,{material:p.material,tint:key.startsWith('shirt:'),pieces:[],vertices:0,indices:0});
      const b=buckets.get(key),positions=access(p.attributes.POSITION),normals=access(p.attributes.NORMAL),indices=access(p.indices);
      b.pieces.push({name:node.name,positions,normals,indices});b.vertices+=positions.length/3;b.indices+=indices.length;
    }
  }
  const groups=[];
  for(const b of buckets.values()){
    const positions=new Float32Array(b.vertices*3),normals=new Float32Array(b.vertices*3),indices=new (b.vertices>65535?Uint32Array:Uint16Array)(b.indices),weights=new Float32Array(b.vertices*4),skin=new Uint16Array(b.vertices*4);
    let v=0,i=0;
    for(const p of b.pieces){
      positions.set(p.positions,v*3);normals.set(p.normals,v*3);
      for(let k=0;k<p.indices.length;k++)indices[i+k]=p.indices[k]+v;
      for(let k=0;k<p.positions.length/3;k++){
        const j=k*3;const ws=skinWeights(p.name,p.positions[j],p.positions[j+1],p.positions[j+2]);
        for(let w=0;w<ws.length;w++){skin[(v+k)*4+w]=ws[w][0];weights[(v+k)*4+w]=ws[w][1];}
      }
      v+=p.positions.length/3;i+=p.indices.length;
    }
    const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.BufferAttribute(positions,3));geometry.setAttribute('normal',new THREE.BufferAttribute(normals,3));geometry.setAttribute('skinIndex',new THREE.BufferAttribute(skin,4));geometry.setAttribute('skinWeight',new THREE.BufferAttribute(weights,4));geometry.setIndex(new THREE.BufferAttribute(indices,1));geometry.computeBoundingSphere();
    const m=json.materials[b.material],p=m.pbrMetallicRoughness||{},c=p.baseColorFactor||[1,1,1,1];
    const material=new THREE.MeshStandardMaterial({name:m.name,color:new THREE.Color().setRGB(c[0],c[1],c[2]),metalness:p.metallicFactor??0,roughness:p.roughnessFactor??1,side:m.doubleSided?THREE.DoubleSide:THREE.FrontSide});
    groups.push({geometry,material,tint:b.tint,triangles:b.indices/3});
  }
  return groups;
}
export function loadAvatarTemplate(gender){
  gender=avatarGender(gender);
  if(!cache.has(gender)){
    const url=new URL('../assets/avatars/C-'+gender+'.glb',import.meta.url);
    cache.set(gender,fetch(url).then(r=>{if(!r.ok)throw Error('avatar HTTP '+r.status);return r.arrayBuffer();}).then(readGLB).catch(e=>{cache.delete(gender);throw e;}));
  }
  return cache.get(gender);
}
export function createSoftAnimeAvatar(groups,gender) {
  const root=new THREE.Group();root.name='Option C · '+gender;
  const bones=joints.map(([name,parent,x,y,z],i)=>{
    const bone=new THREE.Bone();bone.name=name;
    const p=parent<0?[0,0,0]:joints[parent].slice(2);
    bone.position.set(x-p[0],y-p[1],z-p[2]);return bone;
  });
  joints.forEach((j,i)=>{if(j[1]>=0)bones[j[1]].add(bones[i]);});
  root.add(bones[0]);root.updateMatrixWorld(true);
  const skeleton=new THREE.Skeleton(bones);const meshes=[],tints=[];
  for(const g of groups){
    const material=g.tint?g.material.clone():g.material;
    if(g.tint)tints.push({material,original:g.material.color.clone()});
    const m=new THREE.SkinnedMesh(g.geometry,material);m.castShadow=true;m.receiveShadow=true;
    // Animated extremities can exceed the rest sphere; conservative static bound.
    m.boundingSphere=new THREE.Sphere(new THREE.Vector3(0,.87,0),1.45);
    root.add(m);m.bind(skeleton);meshes.push(m);
  }
  const handAnchor=new THREE.Group();handAnchor.position.set(.009,-.048,.018);bones[BONE.rightHand].add(handAnchor);
  const gripRotation=new THREE.Quaternion();
  const rest=bones.map(b=>b.position.clone());
  let lastShirt;
  return {root,bones,skeleton,handAnchor,utensilAnchor:bones[BONE.rightHand],gender,triangles:groups.reduce((n,g)=>n+g.triangles,0),drawCalls:groups.length,
    setShirt(shirt){if(shirt===lastShirt)return;lastShirt=shirt;for(const {material,original} of tints){if(!shirt||shirt==='#f6f1e3'||shirt==='#f4f0e6')material.color.copy(original);else material.color.set(shirt);}},
    dispose(){skeleton.dispose();for(const {material} of tints)material.dispose();root.removeFromParent();},
    pose({leftArm,rightArm,leftLeg,rightLeg,moving=false,bike=false,passenger=false,seated=false,held=false,eating=false,action=null,phase=0,elapsed=0,progress=0}){
      for(let i=0;i<bones.length;i++){bones[i].rotation.set(0,0,0);bones[i].position.copy(rest[i]);}
      bones[BONE.head].rotation.y=Math.sin(elapsed*.7)*.018;
      for(const side of sides){
        const l=side==='left',u=bones[l?BONE.leftUpper:BONE.rightUpper],f=bones[l?BONE.leftFore:BONE.rightFore],h=bones[l?BONE.leftHand:BONE.rightHand],th=bones[l?BONE.leftThigh:BONE.rightThigh],sh=bones[l?BONE.leftShin:BONE.rightShin],ft=bones[l?BONE.leftFoot:BONE.rightFoot];
        const a=l?leftArm:rightArm,k=l?leftLeg:rightLeg;
        u.rotation.x=THREE.MathUtils.clamp(a.x,-1.5,1.1);u.rotation.z=a.z*.75;
        th.rotation.x=k.x*.7;
        if(bike||passenger){
          // hips rest on saddle; knees flex, feet follow opposing pedal phases.
          if(bike){
            // Two-bone sagittal IK: exact opposite crank positions and level soles.
            const a=phase+(l?0:Math.PI),pedalY=.38+.105*Math.sin(a),pedalZ=.105*Math.cos(a);
            const dy=.89-(pedalY+.09),dz=pedalZ-.025+.012,L1=.28,L2=.395;
            const d=THREE.MathUtils.clamp(Math.hypot(dy,dz),Math.abs(L1-L2)+.001,L1+L2-.001);
            const angle=Math.atan2(dz,dy);
            th.rotation.x=-(angle+Math.acos(THREE.MathUtils.clamp((L1*L1+d*d-L2*L2)/(2*L1*d),-1,1)));
            sh.rotation.x=Math.acos(THREE.MathUtils.clamp((d*d-L1*L1-L2*L2)/(2*L1*L2),-1,1));
            ft.rotation.x=-(th.rotation.x+sh.rotation.x);
            u.rotation.x=-.97;f.rotation.x=-.63;u.rotation.z=l?.11:-.11;
          } else {
            th.rotation.x=-1.35;sh.rotation.x=1.5;ft.rotation.x=-.15;
            u.rotation.x=-.43;f.rotation.x=-.68;
          }
        } else if(seated){
          th.rotation.x=-1.5;sh.rotation.x=1.49;ft.rotation.x=.02;
          u.rotation.x=-.35;f.rotation.x=-.55;
          if(!l&&eating){const bite=Math.pow(Math.max(0,Math.cos(elapsed*1.9)),4);u.rotation.x=-.48-bite*.57;f.rotation.x=-.85-bite*.60;}
        } else {
          sh.rotation.x=moving?Math.max(0,Math.sin(phase+(l?Math.PI:0)))*.55:.04;
          f.rotation.x=-.06-Math.max(0,-u.rotation.x)*.45;
          if(!l&&held){u.rotation.x=-.35;f.rotation.x=-.9;h.rotation.x=.12;}
          if(action&&action!=='relief'){
            u.rotation.x=THREE.MathUtils.clamp(a.x*.65,-1.28,.4);f.rotation.x=THREE.MathUtils.clamp(a.x*.72,-1.65,-.05);
          }
        }
      }
      // The wrist drives position, but takeaway food stays upright rather than rotating
      // ninety degrees with the bent forearm. During eating give it a slight tilt.
      gripRotation.identity();
      for(const n of gripBones)gripRotation.multiply(bones[n].quaternion);
      handAnchor.quaternion.copy(gripRotation.invert());
      if(action==='eat'||action==='drink')handAnchor.rotateX(Math.sin(Math.PI*progress)*.22);
      if(seated)root.position.y=-.16;else if(bike){root.position.y=-.20;bones[BONE.spine].rotation.x=.30;bones[BONE.spine].position.z+=.155;bones[BONE.spine].position.y-=.075;}else if(passenger)root.position.y=-.25;else root.position.y=0;
    }};
}

export function preloadAvatars(){return Promise.allSettled(['male','female'].map(loadAvatarTemplate));}
