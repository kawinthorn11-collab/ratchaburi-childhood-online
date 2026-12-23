import * as THREE from '../vendor/three.module.min.js';

// Work-only props and clients. All objects belong to a detached group until a
// delivery or cleaning shift is active; no permanent obstacles are introduced.
const LOC = Object.freeze({
  dispatch: [11.6, 4.6], check: [25, 10], recipient: [53, 9],
  collect: [48, 19.4], sort: [52, 19.8], sweep: [57, 19.5],
});
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const safeDt = t => Number.isFinite(t) && t > 0 ? Math.min(t, .15) : 0;
const cleanPhases = ['collect', 'sort', 'sweep'];
const deliveryPhases = ['pickup', 'check', 'handoff', 'receipt'];
const baseY = .13;

export function createFieldWorkV6({ scene } = {}) {
  if (!scene) return { update() {}, handleEvent() {}, dispose() {} };
  const geometry = {
    box: new THREE.BoxGeometry(1, 1, 1),
    ball: new THREE.SphereGeometry(1, 12, 8),
    tube: new THREE.CylinderGeometry(1, 1, 1, 12),
    cone: new THREE.CylinderGeometry(.48, 1, 1, 10),
    shadow: new THREE.CircleGeometry(1, 16),
  };
  const mats = new Map(), labels = [];
  const material = (color, flat=false, opacity=1) => {
    const key = [color,flat,opacity].join('/');
    if(!mats.has(key)) mats.set(key, flat
      ? new THREE.MeshBasicMaterial({color, transparent:opacity<1, opacity, depthWrite:opacity===1})
      : new THREE.MeshStandardMaterial({color,roughness:.86, transparent:opacity<1, opacity, depthWrite:opacity===1}));
    return mats.get(key);
  };
  const root = new THREE.Group(); root.name='V6 field work (local shift)';
  const courier = new THREE.Group(), sanitation = new THREE.Group();
  root.add(courier,sanitation);
  function part(group, kind, col, pos, size, rot=[0,0,0], flat=false, opacity=1) {
    const m=new THREE.Mesh(geometry[kind],material(col,flat,opacity));
    m.position.set(...pos);m.scale.set(...size);m.rotation.set(...rot);group.add(m);
    return m;
  }
  const box=(g,c,x,y,z,sx,sy,sz,ry=0)=>part(g,'box',c,[x,y,z],[sx,sy,sz],[0,ry,0]);
  const ball=(g,c,x,y,z,sx,sy,sz)=>part(g,'ball',c,[x,y,z],[sx,sy,sz]);
  function station(g, name, x, z, ground=baseY) {
    const n=new THREE.Group();n.name=name;n.position.set(x,ground,z);g.add(n);return n;
  }
  function tag(group,text,w=1.7,y=2.08,height=.40) {
    if(typeof document==='undefined') return {set(){}};
    const c=document.createElement('canvas');c.width=384;c.height=92;
    const ctx=c.getContext('2d');
    if(!ctx)return {set(){}};
    const tex=new THREE.CanvasTexture(c);tex.colorSpace=THREE.SRGBColorSpace;
    const mat=new THREE.SpriteMaterial({map:tex,transparent:true,depthTest:true,depthWrite:false});
    const sprite=new THREE.Sprite(mat); sprite.position.y=y;sprite.scale.set(w,height,1);group.add(sprite);
    let prev;
    function set(value) {
      if(value===prev)return;prev=value;
      ctx.clearRect(0,0,c.width,c.height);
      ctx.fillStyle='#fff4d9';ctx.fillRect(3,4,378,84);
      ctx.strokeStyle='#8b6744';ctx.lineWidth=5;ctx.strokeRect(6,7,372,78);
      ctx.fillStyle='#3a4433';ctx.font='bold 28px Tahoma, sans-serif';
      ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(String(value||''),192,48,352);
      tex.needsUpdate=true;
    }
    labels.push({tex,mat});set(text);return {set};
  }
  function parcel(parent, color=0xb28758, scale=1) {
    const g=new THREE.Group();g.name='กล่องพัสดุ';g.scale.setScalar(scale);parent.add(g);
    box(g,color,0,.16,0,.48,.32,.37);
    box(g,0xe8cc95,0,.324,0,.085,.008,.375);
    box(g,0xe8cc95,0,.17,.189,.085,.33,.009);
    box(g,0xeee9ce,.115,.33,.035,.16,.008,.17);
    for(let i=0;i<4;i++)box(g,0x513c32,.078+i*.019,.336,.04,.009,.006,.098);
    box(g,0x845d41,0,.041,0,.489,.018,.379);
    return g;
  }
  function desk(g) {
    box(g,0x9f7950,0,.82,0,1.14,.095,.60);
    for(const x of [-.46,.46])for(const z of [-.22,.22])
      box(g,0x625644,x,.405,z,.075,.75,.075);
    box(g,0xddc499,0,.69,-.24,.97,.16,.06);
    box(g,0xcfbd89,0,.43,.08,.98,.052,.46);
  }
  function client(parent, color) {
    const g=new THREE.Group();parent.add(g);
    const rig=new THREE.Group();g.add(rig);
    part(g,'shadow',0x342d22,[0,.012,0],[.35,.29,1],[-Math.PI/2,0,0],true,.19);
    const legs=[];
    for(const s of [-1,1]) {
      const lg=new THREE.Group();lg.position.set(s*.11,.53,0);rig.add(lg);legs.push(lg);
      box(lg,0x4d5549,0,-.19,0,.16,.36,.18);
      box(lg,0x46392d,0,-.435,.047,.17,.09,.25);
    }
    part(rig,'cone',color,[0,.82,0],[.245,.57,.20]);
    box(rig,0xf8ead2,0,1.10,.04,.22,.045,.21);
    ball(rig,0xd9a47c,0,1.43,.007,.265,.28,.253);
    ball(rig,0x4b3a2e,0,1.54,-.043,.274,.20,.232);
    // Hair sides, spectacles and a gentle smile.
    ball(rig,0x49382c,-.218,1.445,-.055,.075,.17,.16);
    ball(rig,0x49382c,.218,1.445,-.055,.075,.17,.16);
    for(const x of [-.085,.085]) {
      ball(rig,0x34291c,x,1.443,.232,.026,.036,.018);
      ball(rig,0xf5e4bf,x+.009,1.457,.245,.009,.01,.006);
    }
    box(rig,0x78513e,0,1.354,.244,.085,.017,.013);
    const hands=[];
    for(const s of [-1,1]) {
      const a=new THREE.Group();a.position.set(.245*s,1.02,0);rig.add(a);hands.push(a);
      part(a,'tube',color,[0,-.10,0],[.076,.19,.078]);
      part(a,'tube',0xd9a47c,[0,-.23,0],[.062,.15,.062]);
      ball(a,0xd9a47c,0,-.33,0,.072,.08,.067);
    }
    return {group:g,rig,legs,hands};
  }
  const pickupSpot=station(courier,'จุดรับพัสดุ',LOC.dispatch[0]-.69,LOC.dispatch[1]+.79);
  desk(pickupSpot);
  const dispatcher=client(pickupSpot,0x799786);dispatcher.group.position.set(0,0,.62);dispatcher.group.rotation.y=Math.PI;
  const dispatchLabel=tag(dispatcher.group,'พี่สมชาย · รับพัสดุ',2.15);
  const parcels=[parcel(pickupSpot,0xc7a775,.9),parcel(pickupSpot,0xb78252,.84),parcel(pickupSpot,0xcaab80,.69)];
  const parcelCodes=['R17','M24','K63'];
  for(let i=0;i<parcels.length;i++){parcels[i].position.set(-.35+.35*i,.875,0);tag(parcels[i],parcelCodes[i],.34,.46,.12);}
  const midSpot=station(courier,'จุดตรวจพัสดุ',LOC.check[0]+.7,LOC.check[1]-.69);
  const checkpoint=client(midSpot,0x63827c);checkpoint.group.rotation.y=-.8;
  const checkLabel=tag(checkpoint.group,'ลุงวิทย์ · ตรวจพัสดุ',2.2);
  const clip=box(checkpoint.rig,0xa58d66,-.18,.94,.27,.22,.30,.035);clip.rotation.x=-.3;
  box(checkpoint.rig,0xf5ecd6,-.18,.965,.29,.175,.21,.013);
  const receiveSpot=station(courier,'ลูกค้ารับพัสดุ',LOC.recipient[0]+.88,LOC.recipient[1]+.42);
  const receiver=client(receiveSpot,0xd2a16a);receiver.group.rotation.y=-Math.PI/2;
  const recipientLabel=tag(receiver.group,'ลูกค้ารอรับพัสดุ',2.18);
  const receiveParcel=parcel(receiver.rig,0xc7a775,.95); receiveParcel.position.set(0,.71,.31);receiveParcel.visible=false;
  const receipt=box(receiver.rig,0xece4bd,.08,.97,.36,.13,.195,.008);receipt.rotation.x=-.2;receipt.visible=false;
  for(let j=0;j<3;j++)box(receipt,0x9e9070,0,.23-j*.15,1,.62,.035,.035);
  const carriedParcel=parcel(courier,0xc7a775,1.06);carriedParcel.name='พัสดุที่ถือระหว่างส่ง';
  const carriedCode=tag(carriedParcel,'',.35,.43,.13);

  // Cans, empty bottles, wrappers and wilted leaves can be clearly identified.
  function litter(parent,category,i) {
    const g=new THREE.Group();g.name='ขยะ '+category;g.rotation.y=i*1.72;parent.add(g);
    if(category==='plastic') {
      part(g,'tube',0x6da6bc,[0,.08,0],[.065,.24,.065],[0,0,Math.PI/2]);
      part(g,'tube',0xe1e3c0,[.137,.08,0],[.046,.04,.046],[0,0,Math.PI/2]);
      box(g,0xe5e9d2,-.02,.11,0,.088,.012,.13);
    } else if(category==='metal') {
      part(g,'tube',0xd78b55,[0,.068,0],[.082,.17,.082],[0,0,Math.PI/2]);
      part(g,'tube',0xbcbfbc,[.084,.068,0],[.080,.014,.08],[0,0,Math.PI/2]);
      box(g,0x5c6460,.096,.088,0,.012,.032,.047);
    } else if(category==='organic') {
      ball(g,0x9a8548,0,.033,0,.15,.026,.066);
      box(g,0x715d3e,.035,.058,0,.16,.012,.013);
    } else {
      box(g,0xe3d8b5,0,.022,0,.22,.033,.15).rotation.z=.11;
      box(g,0xbaad86,.06,.04,-.035,.12,.016,.08).rotation.y=.36;
    }
    return g;
  }
  const collection=station(sanitation,'จุดเก็บขยะ',...LOC.collect);
  const kinds=['plastic','organic','paper'];
  const trash=kinds.map((c,i)=>{ const g=litter(collection,c,i);g.position.set((i%3-1)*.59+.35,0,Math.floor(i/3)*.56-.27);return g;});
  tag(collection,'ขยะบนทางเดิน',1.75,.73);
  const sorting=station(sanitation,'จุดคัดแยกขยะ',LOC.sort[0]+.19,LOC.sort[1]+.70);
  const bins=[];
  for(const [i,col,label] of [[0,0x619078,'รีไซเคิล'],[1,0xcea957,'ขยะทั่วไป'],[2,0x8e704e,'เศษอาหาร']]) {
    const bin=new THREE.Group();sorting.add(bin);bin.position.x=(i-1)*.59;
    part(bin,'cone',col,[0,.35,0],[.23,.62,.23]);
    part(bin,'tube',0x3d4b3e,[0,.65,0],[.24,.06,.24]);
    box(bin,0xece3c5,0,.41,-.198,.235,.18,.014);
    // Label faces the main promenade (toward decreasing Z).
    tag(bin,label,.63,.84);
    bins.push(bin);
  }
  const bag=station(sanitation,'ถุงขยะที่เก็บแล้ว',LOC.sort[0]-.6,LOC.sort[1]+.55);
  ball(bag,0x495547,0,.25,0,.23,.26,.22);
  part(bag,'cone',0x435142,[0,.50,0],[.085,.12,.085]);
  box(bag,0xe4c87b,0,.518,0,.11,.022,.12);
  const carriedBag=new THREE.Group();sanitation.add(carriedBag);
  ball(carriedBag,0x495547,0,.24,0,.21,.25,.19);ball(carriedBag,0x454c40,0,.48,0,.074,.083,.073);
  box(carriedBag,0xe4c87b,0,.463,0,.105,.022,.10);
  const sweep=station(sanitation,'ทางเดินต้องกวาด',...LOC.sweep);
  const dirt=[];
  for(let i=0;i<10;i++) {
    const n=new THREE.Group();sweep.add(n); n.rotation.y=i*.83;
    n.position.set((i%5-2)*.36,.008,Math.floor(i/5)*.42-.26);
    for(let j=0;j<3;j++)
      ball(n,j%2?0xbcaa83:0xa08b64,(j-1)*.051,.011,j*.022,.053,.015,.03);
    dirt.push(n);
  }
  const broom=new THREE.Group();sanitation.add(broom);
  part(broom,'tube',0x906a44,[0,.61,0],[.026,1.13,.026]);
  box(broom,0xd6b274,0,.095,0,.35,.19,.10);
  for(let i=0;i<7;i++)box(broom,i%2?0xb89961:0xe0c287,(i-3)*.044,.055,0,.034,.10,.11);
  box(broom,0x8b6743,0,.183,0,.32,.055,.11);
  // A handful of tiny muted dust particles that only animate during sweeping.
  const dust=[];
  for(let i=0;i<5;i++){const n=ball(sweep,0xcdbb92,0,.1,0,.04,.04,.04);n.visible=false;dust.push(n);}

  let activeId=null, lastPhase=null, phaseTime=0, t=0, collected=0, sorted=0, progress=0, hasParcel=false, delivered=false, hasReceipt=false, disposed=false;
  function reset(id) {
    activeId=id;lastPhase=null;phaseTime=0;collected=sorted=progress=0;
    hasParcel=delivered=hasReceipt=false;
    receiver.group.position.set(0,0,0);receiver.group.rotation.y=-Math.PI/2;
  }
  function putNextToPlayer(g,p,handSide=0) {
    const yaw=Number.isFinite(p?.rot)?p.rot:0, y=Number.isFinite(p?.y)?p.y:0;
    const front=p?.bike? .38: .43;
    g.position.set(p.x+Math.sin(yaw)*front+Math.cos(yaw)*handSide,y+(p.bike ? .76 : .67),p.z+Math.cos(yaw)*front-Math.sin(yaw)*handSide);
    g.rotation.set(0,yaw,0);
  }
  function face(client, anchor, p) {
    if(p && Math.hypot(p.x-anchor.position.x,p.z-anchor.position.z)<3)
      client.group.rotation.y=Math.atan2(p.x-anchor.position.x,p.z-anchor.position.z);
  }
  function idlePerson(person,phase,animated) {
    person.rig.position.y=Math.sin(t*2+phase)*.008;
    person.hands[0].rotation.x=Math.sin(t*1.6+phase)*.06;
    person.hands[1].rotation.x=animated ? -Math.PI*.48+Math.sin(t*7)*.26 : Math.sin(t*1.6+phase+1)*.06;
  }
  function handleEvent(event) {
    const id=event?.jobId??event?.id;
    if(id!=='delivery'&&id!=='cleaning')return;
    if(event.kind==='start'){reset(id);return;}
    if(id!==activeId)return;
    if(id==='delivery'){
      if(event.kind==='pickup')hasParcel=true;
      if(event.kind==='handoff'){hasParcel=false;delivered=true;}
      if(event.kind==='receipt')hasReceipt=true;
    } else {
      if(event.kind==='collect')collected=Math.max(collected+1,Number(event.progress)||0);
      if(event.kind==='sort')sorted=Math.max(sorted+1,Number(event.progress)||0);
      if(event.kind==='sweep')progress=1;
    }
    if(event.kind==='cancel'||event.kind==='complete') {
      root.removeFromParent();reset(null);
    }
  }
  function update(state,dt,player) {
    if(disposed)return;
    const id=state?.jobId??state?.id;
    if(id!=='delivery'&&id!=='cleaning'){if(root.parent)root.removeFromParent();if(activeId!==null)reset(null);return;}
    if(activeId!==id)reset(id);
    const step=typeof state.step==='object'?state.step:null;
    const phase=state.phase??step?.action??(id==='delivery'?deliveryPhases[state.index] : cleanPhases[state.index]);
    if(phase!==lastPhase){phaseTime=0;lastPhase=phase;}
    const delta=safeDt(dt);phaseTime+=delta;t+=delta;
    if(!root.parent)scene.add(root);
    courier.visible=id==='delivery';sanitation.visible=id==='cleaning';
    const live=Number.isFinite(player?.x)&&Number.isFinite(player?.z);
    const placed=Number.isFinite(state.placedCount)?state.placedCount:0;
    if(id==='delivery') {
      const stage=deliveryPhases.indexOf(phase);
      const isFinished=state.awaitingTime===true||stage<0&&state.step===null;
      if(stage>=1)hasParcel=!delivered;
      if(stage>=3||isFinished){delivered=true;hasParcel=false;}
      if(isFinished)hasReceipt=true;
      if(state.carried==='parcel')hasParcel=true;
      const selected=parcelCodes.indexOf(state.order?.code);
      for(let i=0;i<parcels.length;i++)parcels[i].visible=i!==(selected<0?0:selected)||!hasParcel&&!delivered;
      carriedCode.set(state.order?.code||'พัสดุ');
      carriedParcel.visible=hasParcel&&live;
      if(carriedParcel.visible)putNextToPlayer(carriedParcel,player);
      receiveParcel.visible=delivered;
      receipt.visible=phase==='receipt'&&!hasReceipt;
      const name=typeof state.order?.recipient==='string'?state.order.recipient:state.order?.recipient?.name;
      recipientLabel.set(delivered?(name?name+' · รับแล้ว':'รับพัสดุเรียบร้อย'):name?name+' · รอรับพัสดุ':'ลูกค้ารอรับพัสดุ');
      dispatchLabel.set(stage===0?'รับพัสดุไปส่ง':'พี่สมชาย · ส่งพัสดุแล้ว');
      checkLabel.set(stage===1?'ตรวจรหัสพัสดุ':'จุดตรวจพัสดุ');
      idlePerson(dispatcher,.5,phase==='pickup');
      idlePerson(checkpoint,1.2,phase==='check');
      idlePerson(receiver,1.6,phase==='handoff'||phase==='receipt');
      if(delivered) {receiver.hands[0].rotation.x=-.95; receiver.hands[1].rotation.x=-.95;}
      if(hasReceipt){
        const away=Math.min(1.9,phaseTime*.75);
        receiver.group.position.set(away,0,-away*.31);
        receiver.group.rotation.y=Math.PI*.59;
        receiver.legs[0].rotation.x=Math.sin(t*6.2)*.29;
        receiver.legs[1].rotation.x=-receiver.legs[0].rotation.x;
      } else {
        receiver.legs[0].rotation.x=receiver.legs[1].rotation.x=0;
        face(receiver,receiveSpot,player);
      }
    } else {
      const stage=cleanPhases.indexOf(phase);
      const isFinished=state.awaitingTime===true||stage<0&&state.step===null;
      const items=state.items??[];
      // The visual pile follows accepted collection count (not mere movement).
      const goal=Math.max(1,items.length||trash.length);
      if(stage===0)collected=Math.max(collected,Number(state.collectCount)||0);
      if(stage>=1||isFinished)collected=goal;
      if(stage===1)sorted=Math.max(sorted,placed);
      if(stage>=2||isFinished)sorted=goal;
      const n=stage>=1||isFinished?trash.length:Math.floor(clamp(collected/goal)*trash.length);
      for(let i=0;i<trash.length;i++)trash[i].visible=i>=n;
      bag.visible=collected>0&&sorted<goal&&state.carried!=='trashbag';
      carriedBag.visible=live&&state.carried==='trashbag';
      if(carriedBag.visible)putNextToPlayer(carriedBag,player,.26);
      const sweeping=phase==='sweep'||phase==='sweep-start';
      if(sweeping)progress=Math.max(progress,clamp(Number(state.actionProgress)||0));
      if(isFinished)progress=1;
      for(let i=0;i<dirt.length;i++)dirt[i].visible=i>=Math.floor(progress*dirt.length);
      broom.visible=progress<1;
      if(sweeping&&live) {
        const yaw=Number.isFinite(player.rot)?player.rot:0, sway=Math.sin(t*8)*.27;
        broom.position.set(player.x+Math.sin(yaw)*.62+Math.cos(yaw)*sway,baseY,player.z+Math.cos(yaw)*.62-Math.sin(yaw)*sway);
        broom.rotation.set(.17,yaw,sway);
      }else{broom.position.set(57.75,baseY,19.96);broom.rotation.set(.10,.1,.19);}
      for(let i=0;i<dust.length;i++){
        const n=dust[i];n.visible=sweeping&&progress>0&&progress<1;
        if(n.visible){
          const a=(t*.9+i*.19)%1;
          n.position.set(Math.sin(i*2.3+t)*(.13+a*.39),.04+a*.09,Math.cos(i+t)*(.12+a*.33));
          n.scale.setScalar(.017+.035*(1-a));
        }
      }
    }
  }
  function dispose() {
    if(disposed)return;disposed=true;root.removeFromParent();
    for(const geo of Object.values(geometry))geo.dispose();
    for(const mat of mats.values())mat.dispose();
    for(const label of labels){label.tex.dispose();label.mat.dispose();}
  }
  return {update,handleEvent,dispose,root};
}
