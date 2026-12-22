import * as THREE from '../vendor/three.module.min.js';

// The original central plaza stays walkable; embellish its edges, not the
// clock tower, collectible positions, entry road or riverfront destinations.
export function buildPlazaDetails(scene,world) {
  const root=new THREE.Group(); root.name='Clock plaza rest gardens';scene.add(root);
  const rows={box:[],pot:[],leaf:[],flower:[]}, colliders=[];
  const mats={box:new THREE.MeshLambertMaterial({color:0xffffff}),pot:new THREE.MeshStandardMaterial({color:0xffffff,roughness:.8}),leaf:new THREE.MeshLambertMaterial({color:0xffffff}),flower:new THREE.MeshLambertMaterial({color:0xffffff})};
  const shapes={box:new THREE.BoxGeometry(1,1,1),pot:new THREE.CylinderGeometry(.5,.43,1,12),leaf:new THREE.IcosahedronGeometry(.5,1),flower:new THREE.IcosahedronGeometry(.5,0)};
  const add=(kind,x,y,z,wx,h,d,c,rot=0)=>rows[kind].push({x,y,z,wx,h,d,c,rot});
  const safe=(x,z,w,d)=>{
    const r={minX:x-w/2,maxX:x+w/2,minZ:z-d/2,maxZ:z+d/2};
    if(!world.isInsidePlayableArea(x,z)||[...world.colliders,...colliders].some(a=>r.minX<a.maxX&&r.maxX>a.minX&&r.minZ<a.maxZ&&r.maxZ>a.minZ))return false;
    colliders.push(r);return true;
  };
  const gardens=[[-23,-5],[-23,5],[-23,13],[-13,-7],[13,-7],[23,-5],[23,5],[23,14]];
  for(const [i,[x,z]] of gardens.entries()){
    if(!safe(x,z,2.15,2.15))continue;
    add('box',x,.22,z,2.15,.25,2.15,0xe0c8a6);
    add('box',x,.38,z,1.96,.15,1.96,0xa17651);
    add('pot',x,.44,z,1.7,.35,1.7,0x795844);
    add('pot',x,1.55,z,.27,2.14,.27,0x775437);
    add('leaf',x,3.11,z,2.45,2.2,2.35,i%3===0?0x638955:0x77945a,i*.31);
    add('leaf',x-.61,2.65,z+.27,1.5,1.48,1.6,0x84a866,i*.7);
    add('leaf',x+.62,2.55,z-.3,1.55,1.4,1.6,0x657c49,i*.2);
    for(let j=0;j<10;j++){
      const a=j*Math.PI*.2; const px=x+Math.cos(a)*.7,pz=z+Math.sin(a)*.7;
      add('leaf',px,.63,pz,.46,.46,.46,0x618f46);
      add('flower',px,.86,pz,.19,.19,.19,[0xe97b46,0xe2a841,0xd96685][(i+j)%3]);
    }
  }
  const benches=[[-18,-4],[-18,9],[18,-4],[18,10],[-11,15]];
  for(const [x,z] of benches){
    if(!safe(x,z,2,.8))continue;
    add('box',x,.48,z,2,.12,.72,0x8e5934);
    add('box',x,.86,z+.31,2,.49,.10,0x96633f);
    for(const dx of [-.78,.78])add('box',x+dx,.25,z,.12,.45,.63,0x494138);
  }
  const dummy=new THREE.Object3D(),color=new THREE.Color();
  for(const [k,items] of Object.entries(rows)){
    if(!items.length)continue;
    const mesh=new THREE.InstancedMesh(shapes[k],mats[k],items.length);
    items.forEach((a,i)=>{dummy.position.set(a.x,a.y,a.z);dummy.scale.set(a.wx,a.h,a.d);dummy.rotation.set(0,a.rot,0);dummy.updateMatrix();mesh.setMatrixAt(i,dummy.matrix);mesh.setColorAt(i,color.setHex(a.c));});
    mesh.castShadow=k==='box'||k==='pot'||k==='leaf';mesh.receiveShadow=true;root.add(mesh);
  }
  return {root,colliders};
}
