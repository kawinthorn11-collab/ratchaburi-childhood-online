import * as THREE from '../vendor/three.module.min.js';

// New public facilities are gameplay amenities, not a claim about surveyed real restrooms.
export const BATHROOM_SITES_V5 = Object.freeze([
  {id:'riverside',name:'ห้องน้ำริมแม่น้ำ',x:75,z:-15.8,accent:0x648a85,roof:0x758e7b},
  {id:'robinson',name:'ห้องน้ำใกล้โรบินสัน',x:18,z:-1158,accent:0x8098a1,roof:0x768990},
].map(Object.freeze));
const FRONT=4.20, BACK=-4.13, SPAN=7.09, WALL=.20, ROOM_X=3.49, DOOR_W=2.24;
const TYPES=Object.freeze([
  {gender:'male',th:'ชาย',en:'MEN',sign:0x365e82, door:0x618eb2, side:-1},
  {gender:'female',th:'หญิง',en:'WOMEN',sign:0x82506e, door:0xa4708c, side:1},
]);
const A=(minX,maxX,minZ,maxZ)=>({minX,maxX,minZ,maxZ});
const inside=(r,x,z)=>x>=r.minX&&x<=r.maxX&&z>=r.minZ&&z<=r.maxZ;
const dist=(a,x,z)=>Math.hypot(a.x-x,a.z-z);
export const normalizeBathroomGender=(a)=>{
  if(typeof a!=='string')return null;
  const v=a.toLowerCase().trim();
  return ['male','m','ชาย','ผู้ชาย','man','boy'].includes(v)?'male':
    ['female','f','หญิง','ผู้หญิง','woman','girl'].includes(v)?'female':null;
};

const G={box:new THREE.BoxGeometry(1,1,1),cyl:new THREE.CylinderGeometry(.52,.52,1,14),sphere:new THREE.IcosahedronGeometry(.53,1)};
const scratch=new THREE.Object3D(),white=new THREE.Color();
const mat=(color,opts={})=>new THREE.MeshLambertMaterial({color,...opts});
function brick(group,m,x,y,z,sx,sy,sz,name='',axis=0){
  const v=new THREE.Mesh(G.box,m);v.name=name;v.position.set(x,y,z);v.scale.set(sx,sy,sz);v.rotation.y=axis;v.receiveShadow=true;group.add(v);return v;
}
function batch(group,rows,geometry,material,name){
  if(!rows.length)return;
  const m=new THREE.InstancedMesh(geometry,material,rows.length);
  m.name=name;m.receiveShadow=true;
  rows.forEach((r,i)=>{
    scratch.position.set(...r.pos);scratch.scale.set(...r.dims);scratch.rotation.set(...(r.rot||[0,0,0]));
    scratch.updateMatrix();m.setMatrixAt(i,scratch.matrix);m.setColorAt(i,white.setHex(r.color));
  });
  m.instanceMatrix.needsUpdate=true;m.instanceColor.needsUpdate=true;group.add(m);return m;
}
function makeSigns(root,site,roomSpecs){
  if(typeof document==='undefined')return;
  const cv=document.createElement('canvas');cv.width=1024;cv.height=512;
  const c=cv.getContext('2d');if(!c)return;
  const rr=(x,y,w,h,col)=>{
    c.fillStyle=col;c.beginPath();c.roundRect(x,y,w,h,21);c.fill();
    c.strokeStyle='#f1ead6';c.lineWidth=3.4;c.strokeRect(x+11,y+13,w-22,h-26);
  };
  c.textBaseline='middle';c.textAlign='center';
  rr(2,2,1020,158,'#47756e');c.fillStyle='#fff7dd';c.font='800 65px sans-serif';c.fillText(site.name,512,84,910);
  roomSpecs.forEach((r,i)=>{
    const x=i*512+2,y=175;
    rr(x,y,507,333,i===0?'#365b7f':'#81496a');
    c.fillStyle='#fcf3d9';
    const tx=x+128, ty=y+92;
    c.beginPath();c.arc(tx,ty,19,0,Math.PI*2);c.fill();
    c.fillRect(tx-9,ty+32,19,51);
    c.strokeStyle='#fcf3d9';c.lineWidth=12;c.lineCap='round';
    c.beginPath();c.moveTo(tx-6,ty+33);c.lineTo(tx-34,ty+76);c.moveTo(tx+6,ty+33);c.lineTo(tx+34,ty+76);c.stroke();
    if(i===1){c.beginPath();c.moveTo(tx,ty+35);c.lineTo(tx-32,ty+94);c.lineTo(tx+32,ty+94);c.closePath();c.fill();}
    c.beginPath();c.moveTo(tx-8,ty+81);c.lineTo(tx-9,ty+122);c.moveTo(tx+8,ty+81);c.lineTo(tx+9,ty+122);c.stroke();
    c.font='800 76px sans-serif';c.fillText(r.th,x+322,y+126,258);
    c.font='800 46px sans-serif';c.fillText(r.en,x+322,y+211,290);
  });
  const tex=new THREE.CanvasTexture(cv);tex.colorSpace=THREE.SRGBColorSpace;tex.anisotropy=4;
  const p=[],uv=[],ix=[];
  function panel(x,y,z,w,h,u0,u1,v0,v1){
    const a=p.length/3;
    p.push(x-w/2,y-h/2,z,x+w/2,y-h/2,z,x+w/2,y+h/2,z,x-w/2,y+h/2,z);
    uv.push(u0,1-v1,u1,1-v1,u1,1-v0,u0,1-v0);
    ix.push(a,a+1,a+2,a,a+2,a+3);
  }
  panel(site.x,3.405,site.z+4.60,10.4,.66,.003,.997,.005,.311);
  roomSpecs.forEach((r,i)=>panel(r.cx,2.62,site.z+4.336,1.50,.69,i*.5+.006,(i+1)*.5-.006,.349,.99));
  const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geo.setIndex(ix);
  const m=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({map:tex,side:THREE.DoubleSide}));m.name='Restroom and separate door signs';root.add(m);
}
function fixture(grid,m,x,z,rotation=0){
  const group=new THREE.Group();group.position.set(x,0,z);group.rotation.y=rotation;
  grid.add(group);const p=group;
  brick(p,m.cream,0,.84,0,1.09,.15,.62,'Ceramic sink');
  brick(p,m.wet,0,.922,-.015,.59,.03,.36,'Inlaid ceramic basin');
  brick(p,m.cream,0,.43,.107,.30,.73,.24,'Sink pedestal');
  brick(p,m.metal,0,1.005,.175,.055,.15,.057,'Faucet upright');
  brick(p,m.metal,0,1.08,.116,.062,.05,.20,'Faucet spout');
  brick(p,m.metal,0,1.58,.33,.73,.69,.08,'Mirror metal frame');
  brick(p,m.mirror,0,1.58,.280,.648,.612,.035,'Mirror');
  for(let i=0;i<2;i++)brick(p,m.cream,0,1.49+i*.18,.257,.29,.014,.024,'Mirror light reflection',Math.PI*.09);
  brick(p,m.wet,.48,1.086,.164,.201,.237,.115,'Soap dispenser');
  brick(p,m.cream,.48,1.016,.115,.095,.028,.096,'Soap press');
  brick(p,m.tile,-.67,.395,-.14,.38,.72,.38,'Lidded bin');
  brick(p,m.metal,-.67,.761,-.14,.42,.045,.42,'Bin lid');
  const water=brick(p,m.water,0,.987,.025,.043,.132,.043,'Running tap water');
  water.visible=false;
  return water;
}

export function buildBathroomsV5(scene,world) {
  const root=new THREE.Group();root.name='V5 public bathrooms';scene.add(root);
  const rooms=[], sites=[], colliders=[];
  const wall=mat(0xf0e1c4), cream=mat(0xf8f1dc), base=mat(0xc6b391), wet=mat(0x84aaa6);
  const metal=mat(0xa8aba1), tile=mat(0x75958f), mirror=mat(0xb9d4d3);
  const water=mat(0x8bc2db,{transparent:true,opacity:.69});
  const lampMat=mat(0xedca9b,{emissive:0xf6bd78,emissiveIntensity:.13});
  const fs={cream,wet,metal,mirror,tile,water};
  function addWall(g,x,z,w,d,kind='wall',height=3.0,material=wall){
    brick(g,material,x,.12+height/2,z,w,height,d,kind);
    colliders.push({...A(x-w/2,x+w/2,z-d/2,z+d/2),kind:'restroomWall'});
  }
  function lamp(g,x,y,z){brick(g,lampMat,x,y,z,.25,.19,.14,'Diffused warm lamp');}
  BATHROOM_SITES_V5.forEach(rect=>{
    const {x,z}=rect, front=z+FRONT, back=z+BACK;
    const siteGroup=new THREE.Group();siteGroup.name=rect.id+' toilets';siteGroup.visible=false;
    const roof=mat(rect.roof), accent=mat(rect.accent);
    const area=A(x-SPAN-.56,x+SPAN+.56,back-.45,front+3.75);
    const site={...rect,front,back,area,group:siteGroup,rooms:[]};sites.push(site);
    brick(siteGroup,base,x,.020,z+1.63,SPAN*2+1.0,.19,11.61,'Continuous entry forecourt');
    brick(siteGroup,cream,x,.125,z,SPAN*2-.25,.09,8.24,'Interior nonslip slab');
    addWall(siteGroup,x,back,SPAN*2,WALL,'Exterior opaque back wall');
    for(const s of [-1,1])addWall(siteGroup,x+s*SPAN,z,WALL,8.46,'Exterior opaque side wall');
    addWall(siteGroup,x,z,WALL,8.46,'Opaque gender divider');
    // Split cover: the back cubicles always retain a tall opaque roof for privacy.
    // The front roof temporarily steps aside locally so the wash bay is visible in the overhead camera.
    brick(siteGroup,roof,x,3.22,z-1.86,SPAN*2+.63,.15,4.93,'Permanent opaque privacy cover');
    brick(siteGroup,accent,x,3.28,front+.37,SPAN*2+.77,.21,.22,'Colored fascia and canopy');
    for(const s of [-1,1]){
      brick(siteGroup,accent,x+s*(SPAN+.135),.46,z,.13,.63,8.53,'Lower tile cove');
      for(let j=0;j<4;j++)brick(siteGroup,base,x+s*(SPAN+.117),2.75,z+(j-1.5)*1.7,.032,.27,.95,'Opaque ventilation louver');
    }
    const tileRows=[];
    for(let xi=0;xi<24;xi++)for(let zi=0;zi<13;zi++){
      const tx=x-SPAN+.50+xi*.576,tz=back+.44+zi*.612;
      tileRows.push({pos:[tx,.173,tz],dims:[.566,.008,.604],color:(xi+zi)%2?0xe6d7bd:0xf2e5ca});
    }
    batch(siteGroup,tileRows,G.box,mat(0xffffff),'Nonslip ceramic checker tile');
    for(const spec of TYPES){
      const cx=x+spec.side*ROOM_X;
      const left=spec.side<0?x-SPAN:x, right=spec.side<0?x:x+SPAN;
      const gateL=cx-DOOR_W/2,gateR=cx+DOOR_W/2;
      const genderWall=mat(spec.sign);
      const spanL=gateL-left, spanR=right-gateR;
      addWall(siteGroup,(left+gateL)/2,front,spanL,WALL,'Painted entrance wing');
      addWall(siteGroup,(right+gateR)/2,front,spanR,WALL,'Painted entrance wing');
      for(const dx of [-1,1])brick(siteGroup,genderWall,cx+dx*DOOR_W/2,1.22,front+.031,.15,2.32,.28,'Door jamb');
      brick(siteGroup,genderWall,cx,2.405,front+.031,DOOR_W+.25,.15,.28,'Door lintel');
      lamp(siteGroup,cx+.98,2.78,front+.235);
      const hinge=new THREE.Group();hinge.position.set(gateL+.041,.19,front-.026);
      hinge.name=spec.en+' swinging door';siteGroup.add(hinge);
      brick(hinge,mat(spec.door),DOOR_W/2-.038,1.073,0,DOOR_W-.081,2.15,.115,'Opaque main door');
      for(let slat=0;slat<5;slat++)brick(hinge,genderWall,DOOR_W/2-.04,.22+slat*.344,-.062,1.96,.013,.018,'Solid door panel moulding');
      brick(hinge,metal,DOOR_W-.31,1.02,.11,.19,.045,.105,'Door handle');
      addWall(siteGroup,(left+cx+1.11)/2,z-.88,cx+1.11-left,.16,'Opaque cubicle privacy screen',2.63,wall);
      brick(siteGroup,accent,(left+cx+1.11)/2,1.23,z-.781,cx+1.11-left,.22,.032,'Bathroom interior tile trim');
      // A private wash bay is visible near the entrance; the inner cubicle is never shown.
      const wash=fixture(siteGroup,fs,cx-1.58,z+1.28,-Math.PI/2);
      colliders.push({...A(cx-1.92,cx-1.24,z+.70,z+1.86),kind:'restroomSink'});
      const fixtureX=cx-2.12, fixtureZ=z-2.78;
      brick(siteGroup,cream,fixtureX,.36,fixtureZ,.47,.49,.66,'Closed porcelain fixture base');
      brick(siteGroup,cream,fixtureX,.653,fixtureZ,.51,.097,.69,'Opaque closed lid');
      brick(siteGroup,cream,fixtureX,.81,fixtureZ-.285,.55,.48,.20,'Porcelain cistern');
      colliders.push({...A(fixtureX-.27,fixtureX+.27,fixtureZ-.40,fixtureZ+.35),kind:'restroomFixture'});
      const cover=brick(siteGroup,roof,cx,3.22,z+2.32,(right-left)+.08,.15,3.44,'Lobby roof panel');
      const p0={x:cx,z:front+.99,rotationY:Math.PI};
      const privateP={x:cx-1.22,z:z-2.15,rotationY:Math.PI};
      const washP={x:cx-.64,z:z+1.31,rotationY:-Math.PI/2};
      const path=Object.freeze([
        p0,{x:cx,z:front-1.14},{x:cx+2.14,z:front-1.14},
        {x:cx+2.14,z:z-2.15},privateP,
      ].map(Object.freeze));
      const roomArea=A(left+.05,right-.05,back+.06,front+.025);
      const room={
        id:rect.id+'-'+spec.gender,siteId:rect.id,gender:spec.gender,label:spec.th,en:spec.en,th:spec.th,cx,
        entrance:p0, threshold:{x:cx,z:front,rotationY:Math.PI},
        privacyPoint:privateP,washPoint:washP,path,exitPoint:{...p0,z:front+1.25,rotationY:0},
        area:roomArea,hinge,cover,water:wash,angle:0,scriptPhase:null,
      };
      rooms.push(room);site.rooms.push(room);
    }
    makeSigns(siteGroup,rect,site.rooms);
  });
  function contains(x,z){return sites.some(c=>inside(c.area,x,z));}
  function roomAt(x,z){return rooms.find(r=>inside(r.area,x,z))||null;}
  function nearestDoor(x,z,radius=2.7){
    let best=null,min=radius;
    for(const r of rooms){const q=dist(r.entrance,x,z);if(q<min){best=r;min=q;}}
    return best;
  }
  function canEnter(x,z,gender){
    const room=roomAt(x,z);
    return !room||room.gender===normalizeBathroomGender(gender);
  }
  function setTimeOfDay(mode){lampMat.emissiveIntensity=mode==='night'?.72:mode==='evening'?.44:.13;}
  function update(dt,player){
    if(!player||!Number.isFinite(player.x)||!Number.isFinite(player.z))return;
    const factor=1-Math.exp(-Math.max(0,Math.min(.25,dt))*9.4);
    const who=normalizeBathroomGender(player.gender);
    for(const site of sites){
      const close=dist(site,player.x,player.z)<54||site.rooms.some(r=>r.scriptPhase);
      if(close){if(site.group.parent!==root)root.add(site.group);site.group.visible=true;}
      else if(site.group.parent===root){root.remove(site.group);site.group.visible=false;}
    }
    for(const r of rooms){
      if(dist(r.entrance,player.x,player.z)>58&&!r.scriptPhase)continue;
      const allowed=r.gender===who;
      const near=allowed && (dist(r.entrance,player.x,player.z)<2.5||dist(r.threshold,player.x,player.z)<2.15);
      const phase=r.scriptPhase;
      const open=phase==='door-open'||(near&&!phase);
      r.angle+=((open?1.36:0)-r.angle)*factor;
      r.hinge.rotation.y=r.angle;
      r.cover.visible=!inside(r.area,player.x,player.z)||phase==='privacy'||phase==='relief'||phase==='flush';
      r.water.visible=phase==='wash';
    }
  }
  return {root,rooms,sites,colliders,contains,canEnter,roomAt,nearestDoor,update,setTimeOfDay};
}

const STEPS=Object.freeze([
  {id:'door-close',secs:.54}, {id:'privacy',secs:.48},
  {id:'relief',secs:2.05}, {id:'flush',secs:.82},
  {id:'wash',secs:1.65}, {id:'door-open',secs:.60},
].map(Object.freeze));
const LABELS={
  'door-close':'กำลังปิดประตู',privacy:'เตรียมใช้ห้องน้ำ',relief:'กำลังใช้ห้องน้ำ',
  flush:'กำลังกดชักโครก',wash:'กำลังล้างมือ', 'door-open':'กำลังเปิดประตู',
};
const privatePhases=new Set(['privacy','relief','flush']);
function mismatch(r,gender){
  if(!gender)return 'กรุณาเลือกเพศตัวละครก่อนใช้ห้องน้ำ';
  return 'ทางเข้านี้เป็นห้องน้ำ'+r.label+' กรุณาไปที่ห้องน้ำ'+(gender==='male'?'ชาย':'หญิง');
}
export function createBathroomController({bathrooms,life,onNotice,onPhase,onSound,onLock,onUnlock}={}){
  if(!bathrooms||!life||typeof life.relieve!=='function')throw new TypeError('Bathrooms and life.relieve are required');
  let active=null, lastPlayer=null, clock=0, lastWarning=-100, lastWarningId='';
  const noop=()=>{};
  const notice=onNotice||noop,phaseCb=onPhase||noop,sound=onSound||noop,lock=onLock||noop,unlock=onUnlock||noop;
  function warn(room,gender){
    if(lastWarningId===room.id&&clock-lastWarning<2.35)return;
    lastWarningId=room.id;lastWarning=clock;
    notice(mismatch(room,gender),{kind:'wrong-door',roomId:room.id,expectedGender:room.gender});
  }
  const identify=player=>bathrooms.roomAt(player.x,player.z)||bathrooms.nearestDoor(player.x,player.z);
  const genderOf=player=>normalizeBathroomGender(player?.gender)||normalizeBathroomGender(life.getState?.()?.gender);
  function getPrompt(player=lastPlayer){
    if(active||!player)return null;
    const room=identify(player);
    if(!room)return null;
    const who=genderOf(player);
    return who===room.gender?'ใช้ห้องน้ำ'+room.label:mismatch(room,who);
  }
  function describeRoom(r){
    if(!r)return null;
    // Keep public diagnostics serializable; animation meshes remain on bathrooms.rooms.
    const {id,siteId,gender,label,entrance,threshold,privacyPoint,washPoint,exitPoint,area,path}=r;
    return {id,siteId,gender,label,entrance,threshold,privacyPoint,washPoint,exitPoint,area,path};
  }
  function publicState(){
    const step=active&&STEPS[active.index], room=active?.room||null;
    const phase=step?.id||'idle';
    return {
      busy:!!active,isBusy:!!active,phase,label:LABELS[phase]||'',room:describeRoom(room),roomId:room?.id||null,
      private:privatePhases.has(phase),progress:step?Math.min(1,active.elapsed/step.secs):0,
      nearRoom:lastPlayer?describeRoom(identify(lastPlayer)):null,
    };
  }
  function payload(room,phase){
    const position=phase==='door-close'?room.threshold:phase==='wash'?room.washPoint:phase==='door-open'?room.exitPoint:room.privacyPoint;
    const state=publicState();
    return {...position,room,path:room.path,phase,label:LABELS[phase]||'',progress:state.progress,private:privatePhases.has(phase)};
  }
  function atStart(){
    const {room,index}=active;
    const phase=STEPS[index].id;
    room.scriptPhase=phase;
    phaseCb(phase,payload(room,phase));
    if(phase==='door-close')sound('door-close',room);
    if(phase==='flush')sound('flush',room);
    if(phase==='wash')sound('wash',room);
    if(phase==='door-open')sound('door-open',room);
  }
  function interact(player){
    if(!player||!Number.isFinite(player.x)||!Number.isFinite(player.z))return false;
    lastPlayer=player;
    if(active)return true;
    const room=identify(player);
    if(!room)return false;
    const who=genderOf(player);
    if(who!==room.gender){warn(room,who);return true;}
    if(player.bike||player.seated){
      notice('ลงจากจักรยานหรือลุกจากที่นั่งก่อนนะ',{kind:'blocked',roomId:room.id});
      return true;
    }
    active={room,index:0,elapsed:0,relieved:false};
    lock(payload(room,'door-close'));
    atStart();
    return true;
  }
  function onBlocked(player,nextX,nextZ){
    if(!player||!Number.isFinite(nextX)||!Number.isFinite(nextZ))return false;
    const room=bathrooms.roomAt(nextX,nextZ);
    if(!room||dist(room.threshold,player.x,player.z)>3.1)return false;
    const who=genderOf(player);
    if(who===room.gender)return false;
    warn(room,who);return true;
  }
  function update(dt,player){
    if(player)lastPlayer=player;
    const elapsed=Number.isFinite(dt)?Math.max(0,dt):0;
    clock+=elapsed;
    if(active){
      active.elapsed+=elapsed;
      while(active&&active.elapsed>=STEPS[active.index].secs){
        const step=STEPS[active.index];
        active.elapsed-=step.secs;
        if(step.id==='relief'&&!active.relieved){
          active.relieved=true;
          life.relieve('both');
        }
        const room=active.room;
        active.index++;
        if(active.index===STEPS.length){
          room.scriptPhase=null;
          active=null;
          unlock({...room.exitPoint,room,phase:'idle'});
          phaseCb('idle',{...room.exitPoint,room,phase:'idle',private:false,progress:1,label:''});
          notice('เรียบร้อยแล้ว',{kind:'success',roomId:room.id});
        }else atStart();
      }
    }
    bathrooms.update(elapsed,lastPlayer?{...lastPlayer,gender:genderOf(lastPlayer)}:null);
    return publicState();
  }
  return {interact,onBlocked,update,getState:publicState,getPrompt,get prompt(){return getPrompt();},get isBusy(){return !!active;}};
}
