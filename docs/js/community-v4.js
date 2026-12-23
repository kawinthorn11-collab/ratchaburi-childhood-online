import * as THREE from '../vendor/three.module.min.js';

const STYLES = {
  granny: ['ยายผ่อง','เพื่อนบ้านใต้ชายคา',0x9d786f,0x514353,0xc29272,0xb3b0a6,0x63847b,'bun','sinh',true,'จ้ะ'],
  grandpa: ['ตาสมาน','เพื่อนบ้านใต้ชายคา',0x65817e,0x53585b,0xb98966,0xa7a397,0x898467,'crop','pants',true,'ครับ'],
  aunt: ['ป้าบัว','แม่ค้าหน้าร้าน',0xcc9e64,0x44545d,0xcd9b78,0x453d3b,0x5a7668,'bob','sinh',false,'จ้ะ'],
  uncle: ['ลุงเฉลิม','คนช่วยจัดของหน้าร้าน',0x697c94,0x5b5046,0xc38e65,0x655d54,0x71584c,'crop','pants',false,'ครับ'],
  youngerAunt: ['น้าสาวดา','ช่วยจัดอาหารและรับรายการ',0xc28b74,0x4b5d64,0xd6a286,0x433b38,0x6b6e8b,'bob','sinh',false,'ค่ะ'],
  youngerUncle: ['น้าชายเอก','ช่วยจัดถุงและยื่นให้ลูกค้า',0x688b86,0x585752,0xc48e6f,0x393937,0x826345,'crop','pants',false,'ครับ'],
  cashier: ['ป้าอ้อย','แคชเชียร์ร้านร่มไม้',0xc28680,0x504758,0xe0ad88,0x514744,0x546d65,'bun','pants',true,'ค่ะ'],
  stocker: ['ลุงมนัส','คนช่วยเติมของบนชั้น',0x9da171,0x545a56,0xab785d,0x5b5552,0x74705f,'crop','pants',false,'ครับ'],
};
const GEO = {
  box: new THREE.BoxGeometry(1, 1, 1), round: new THREE.SphereGeometry(1, 10, 7),
  tube: new THREE.CylinderGeometry(1, 1, 1, 10), cloth: new THREE.CylinderGeometry(.80, 1, 1, 10),
  lens: new THREE.TorusGeometry(.045, .007, 5, 10),
  smile: new THREE.TorusGeometry(.041, .008, 5, 10, Math.PI),
};
const clamp = THREE.MathUtils.clamp;
const ease = (value, target, dt, speed) => value + (target - value) * (1 - Math.exp(-dt * speed));
const angle = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

function partMaker() {
  const materials = new Map();
  return (group, shape, color, x,y,z, sx,sy,sz, rx=0,ry=0,rz=0) => {
    if (!materials.has(color)) materials.set(color, new THREE.MeshLambertMaterial({ color }));
    const mesh = new THREE.Mesh(GEO[shape], materials.get(color));
    mesh.position.set(x,y,z); mesh.scale.set(sx,sy,sz); mesh.rotation.set(rx,ry,rz);
    group.add(mesh);
    return mesh;
  };
}

function makeRig(parent, spot, style, seated, serves, part) {
  const [,,shirt,cloth,skin,hair,apron,hairStyle,garment,glasses] = style;
  const root = new THREE.Group();
  root.name = 'V4 neighbor: ' + spot.id;
  const groundY = Number.isFinite(spot.y) ? spot.y : spot.shopId ? 0.03 : serves ? 0.105 : 0.055;
  const facing = Number.isFinite(spot.rotationY) ? spot.rotationY : 0;
  root.position.set(spot.x, groundY, spot.z); root.rotation.y = facing; parent.add(root);
  const torso = new THREE.Group(), head = new THREE.Group(), eyes = new THREE.Group();
  torso.name='Breathing torso'; head.name='Head and expression'; eyes.name='Blink eyelids';
  torso.position.y = seated ? .91 : 1.22; head.position.set(0,.308,.02); eyes.position.y=.03;
  root.add(torso); torso.add(head); head.add(eyes);
  const p=(...v)=>part(root,...v), t=(...v)=>part(torso,...v), f=(...v)=>part(head,...v);

  const skirt = garment === 'sinh';
  const sandal=0x4e443d, dark=0x3c3027;
  if(seated){
    if(!Number.isFinite(spot.seatY)){
      const chair=skirt ? 0x835941 : 0x5d7774;
      p('box',chair,0,.43,-.045,.47,.07,.38);
      for(const x of [-.16,.16]) for(const z of [-.156,.09]) p('box',chair,x,.21,z,.046,.42,.045);
    }
    if(skirt){
      p('round',cloth,0,.47,.14,.212,.135,.28);
      p('box',0x997264,0,.437,.355,.33,.029,.12);
    }
  } else if(skirt){
    p('cloth',cloth,0,.46,.015,.245,.77,.168);
    for(const [y,c] of [[.126,0xb18e69],[.167,0x806853],[.209,0x9a7f6e]])
      p('tube',c,0,y,.016,.241-(y-.126)*.07,.022,.163);
  }
  for(const side of [-1,1]){
    const x=side*.105;
    if(seated){
      if(!skirt) p('round',cloth,x,.5,.14,.113,.098,.256);
      p('tube',skirt ? skin : cloth,x,.233,.34,.067,.415,.068,-.105);
    }else if(!skirt)p('cloth',cloth,x,.43,.005,.094,.75,.109);
    p('box',sandal,x,.045,seated?.38:.093,.126,.069,.233);
    p('round',skin,x,.086,seated?.405:.119,.055,.029,.072);
    p('box',sandal,x,.105,seated?.385:.101,.118,.027,.056);
  }
  // Contemporary collared shirts, ordinary aprons and a checked shoulder cloth.
  t('round',shirt,0,-.175,0,.232,.29,.161);
  t('tube',skin,0,.056,.012,.072,.138,.078);
  for(const side of [-1,1]) t('box',0xe2d5bc,side*.042,.001,.137,.058,.077,.021,-.15,0,side*.32);
  if(serves){
    t('box',apron,0,-.23,.159,.32,.317,.029,-.095);
    t('box',0xc6ae89,0,-.238,.178,.306,.016,.01,-.095);
    for(const side of [-1,1])t('box',apron,side*.08,-.055,.146,.026,.14,.02,-.11);
    t('box',0xcbc4a5,.077,-.189,.186,.065,.044,.012,-.09);
  }else if(seated&&!skirt){
    t('box',0xa67e5e,-.128,-.126,.13,.071,.372,.042,-.12,0,-.10);
    for(const h of [-.269,-.181,-.093,-.005])t('box',0xd2b292,-.128,h,.155,.071,.015,.015,-.12,0,-.10);
  }
  f('round',skin,0,0,0,.208,.217,.183);
  f('round',hair,0,.128,-.058,.205,.11,.159);
  const blush=new THREE.Color(skin).lerp(new THREE.Color(0xc57063),.28).getHex();
  for(const side of [-1,1]){
    f('round',skin,side*.196,-.007,-.006,.038,.053,.043);
    f('round',blush,side*.114,-.048,.151,.039,.026,.021);
    f('round',hair,side*.167,.072,-.03,.045,hairStyle==='bob'?.124:.077,.113);
    f('round',dark,side*.079,.074,.166,.027,.006,.009,0,0,side*-.14);
    part(eyes,'round',dark,side*.077,0,.174,.016,.021,.015);
    part(eyes,'round',0xffebd2,side*.077+.004,.005,.188,.0045,.005,.004);
    if(glasses)f('lens',0x604934,side*.077,.03,.196,1,.93,1);
  }
  if(glasses)f('box',0x604934,0,.034,.197,.062,.012,.014);
  f('round',skin,0,-.007,.189,.024,.027,.027);
  f('smile',0x774438,0,-.064,.171,1.12,.73,1,0,0,Math.PI);
  if(hairStyle==='bun')f('round',hair,-.022,.106,-.186,.09,.087,.091);
  const arms = [-1,1].map(side=>{
    const shoulder=new THREE.Group(), elbow=new THREE.Group();
    shoulder.name=side>0?'Serving shoulder':'Resting shoulder';
    shoulder.position.set(side*.205,-.057,.019); elbow.position.set(0,-.205,.006);
    torso.add(shoulder); shoulder.add(elbow);
    part(shoulder,'round',shirt,0,-.064,0,.071,.117,.074);
    part(shoulder,'round',skin,0,-.156,0,.053,.087,.055);
    part(elbow,'round',skin,0,-.086,0,.041,.107,.049);
    part(elbow,'round',skin,0,-.178,.013,.051,.061,.032);
    part(elbow,'round',skin,-side*.038,-.168,.024,.022,.034,.021,0,0,side*.3);
    if(side>0&&style===STYLES.youngerAunt){
      // A shallow ceramic plate, turned toward the front in the serving pose.
      part(elbow,'tube',0xe3cda5,0,-.202,.083,.106,.024,.104,Math.PI/2);
      part(elbow,'tube',0x426e5b,0,-.202,.096,.097,.006,.095,Math.PI/2);
      part(elbow,'tube',0xf1e3be,0,-.202,.101,.083,.007,.081,Math.PI/2);
    }else if(side>0&&style===STYLES.youngerUncle){
      // Small kraft bag hanging from the hand while the cashier serves.
      part(elbow,'box',0xc9a875,.002,-.271,.052,.107,.126,.076,0,0,-.09);
      part(elbow,'box',0xa98056,.002,-.210,.049,.096,.018,.073,0,0,-.09);
    }
    return {shoulder,elbow};
  });
  return {root,torso,head,eyes,arms,facing};
}

function pickStyle(spot,index,seated){
  const tag=[spot.kind,spot.name,spot.role].filter(Boolean).join(' ').toLowerCase();
  if(/น้าสาว|younger-aunt/.test(tag))return STYLES.youngerAunt;
  if(/น้าชาย|younger-uncle/.test(tag))return STYLES.youngerUncle;
  if(/stock|เติมของ|จัดชั้น/.test(tag))return STYLES.stocker;
  if(/cashier|แคชเชียร์/.test(tag))return STYLES.cashier;
  const name=typeof spot.name==='string'?spot.name:'';
  if(/^(ยาย|ย่า)|grandma/.test(name))return STYLES.granny;
  if(/^(คุณตา|ตา|ปู่)|grandpa/.test(name))return STYLES.grandpa;
  if(seated)return index%2?STYLES.grandpa:STYLES.granny;
  if(/ป้า|เจ๊|น้า|aunt/.test(tag))return STYLES.aunt;
  if(/ลุง|อา|uncle|helper/.test(tag))return STYLES.uncle;
  return index%2?STYLES.uncle:STYLES.aunt;
}

function wordsFor(spot,style,seated,serves){
  const context=[spot.kind,spot.role,spot.stallId,spot.shopId].filter(Boolean).join(' ').toLowerCase();
  const end=style[10];
  if(seated&&!serves)return {
    greeting:'สวัสดี แวะนั่งพักใต้ชายคาตรงนี้ก่อนได้นะ'+end,
    place:'ตรงหัวมุมมีร้านของกินกับร้านของชำ ลองเดินตามทางเท้าไปดูได้เลย'+end,
    story:'ตอนเย็นเพื่อนบ้านชอบมานั่งรับลมกันหน้าร้าน คุยเรื่องเล็ก ๆ กันแล้วก็กลับบ้าน'+end,
    tired:'ไม่ต้องรีบ'+end+' นั่งพักสักครู่ แล้วค่อยเดินต่อเมื่อพร้อมนะ',
    general:'ดีใจที่แวะมาคุย'+end+' หรือจะนั่งเงียบ ๆ รับลมด้วยกันก็ได้',
  };
  if(/stocker|stock|เติม/.test(context))return {
    greeting:'ขอจัดชั้นอีกนิดเดียวครับ ดูของได้เลยนะ',
    place:'ด้านในแบ่งของเป็นชั้น ๆ ครับ ถ้าจะจ่ายเงินให้กลับไปที่เคาน์เตอร์ใกล้ทางเข้า',
    story:'เวลาจัดของต้องหันฉลากออกด้านหน้า คนมาซื้อจะได้หาเจอง่ายครับ',
    tired:'เดินมานานแล้วพักก่อนก็ได้ครับ ไม่ต้องรีบเลือกของ',
    general:'ถ้าหาของไม่เจอ บอกได้ครับ เดี๋ยวช่วยบอกว่าอยู่ชั้นไหน',
  };
  if(style===STYLES.youngerAunt)return {
    greeting:'สวัสดีค่ะ น้าคอยช่วยรับรายการกับจัดจานอยู่ตรงนี้',
    place:'รายการอยู่หน้าร้านค่ะ เลือกตรงเคาน์เตอร์ได้เลย',
    story:'เราแบ่งกันทำค่ะ คนหนึ่งดูรายการ อีกคนเตรียมถุง ของจะได้ถึงมือถูกคน',
    tired:'แวะพักก่อนก็ได้นะคะ ไม่ต้องรีบสั่ง',
    general:'ถ้าอยากดูรายการ กดปุ่มของร้านหน้าร้านได้เลยค่ะ',
  };
  if(style===STYLES.youngerUncle)return {
    greeting:'สวัสดีครับ น้าช่วยเตรียมถุงกับส่งของอยู่ข้าง ๆ',
    place:'ถ้าจะสั่ง ให้เลือกจากป้ายด้านหน้าเคาน์เตอร์นะครับ',
    story:'เวลาคนมาพร้อมกัน เราจัดเป็นทีละรายการแล้วทวนก่อนส่ง จะได้ไม่หยิบของสลับกันครับ',
    tired:'เหนื่อยก็นั่งพักก่อนได้ครับ ค่อยกลับมาดูเมื่อพร้อม',
    general:'มองดูของตามสบายครับ หรือจะแวะทักกันเฉย ๆ ก็ได้',
  };
  if(spot.shopId||/cashier|แคชเชียร์/.test(context))return {
    greeting:'ยินดีต้อนรับ'+end+' เดินดูของได้ตามสบาย',
    place:'ของกินกับเครื่องดื่มอยู่ตามชั้น เลือกเสร็จแล้วกลับมาที่เคาน์เตอร์ได้เลย'+end,
    story:'ร้านเล็ก ๆ ในซอยมักวางขนมกับของใช้ใกล้กัน เผื่อเพื่อนบ้านแวะมาทีเดียวได้ครบ'+end,
    tired:'แวะพักสักครู่ได้'+end+' เดินดูของช้า ๆ ไม่เป็นไร',
    general:'ถ้าจะคิดเงินใช้ปุ่มของร้านที่เคาน์เตอร์นะ'+end+' ส่วนตรงนี้แวะคุยกันได้',
  };
  const goods=[
    [/noodle|ก๋วยเตี๋ยว|บะหมี่/,'เมนูก๋วยเตี๋ยว','บางคนชอบเส้นเล็ก บางคนชอบบะหมี่ เวลารับรายการเลยต้องฟังชื่อเส้นให้ดี'],
    [/fruit|ผลไม้/,'ผลไม้สด','ผลไม้แต่ละช่วงมีรสไม่เหมือนกัน มะม่วงเปรี้ยวหน่อยหลายคนชอบกินกับน้ำปลาหวาน'],
    [/milk|น้ำเต้าหู้/,'น้ำเต้าหู้กับปาท่องโก๋','กลิ่นน้ำเต้าหู้อุ่น ๆ มักลอยออกมาพร้อมกลิ่นแป้งทอดในตอนเช้า'],
    [/padthai|ผัดไทย/,'เมนูผัดไทย','คนสั่งผัดไทยชอบปรุงต่างกัน บางคนบีบมะนาวก่อนแล้วค่อยเติมถั่ว'],
    [/coffee|กาแฟ/,'กาแฟกับขนมปังปิ้ง','โอเลี้ยงใส่น้ำแข็งกับขนมปังปิ้งเป็นของว่างง่าย ๆ เวลาหยุดพัก'],
    [/sweet|ขนมครก/,'ขนมครกกับกล้วยทอด','ขนมครกค่อย ๆ สุกทีละหลุม ตอนแคะขึ้นมาขอบจะกรอบกว่าตรงกลาง'],
    [/skewer|ลูกชิ้น/,'เมนูไม้ย่าง','กลิ่นไม้ย่างชวนให้คนที่กำลังเดินกลับบ้านหยุดทักกันตรงหัวมุม'],
    [/ice|น้ำแข็งไส/,'เมนูน้ำแข็งไส','บ่ายอากาศร้อน ๆ น้ำแข็งไสละลายเร็ว หลายคนเลยชอบนั่งกินให้หมดก่อนเดินต่อ'],
  ].find(([match])=>match.test(context));
  const [,main='ของ',story='เวลาเปิดร้านตอนเช้า คนขายค่อย ๆ จัดของให้เดินเลือกสะดวก แล้วมักได้ทักทายเพื่อนบ้านที่เดินผ่าน']=goods||[];
  return {
    greeting:'สวัสดี'+end+' แวะดู'+main+'หน้าร้านได้ตามสบาย',
    place:'ดูป้ายรายการตรงเคาน์เตอร์ได้เลย'+end+' ทางเท้าด้านข้างเดินต่อได้',
    story:story+end,
    tired:'ค่อย ๆ เลือกก็ได้'+end+' ถ้าเหนื่อยแวะพักก่อนสักครู่ก็ได้',
    general:'แวะคุยหรือดูรายการก่อนได้'+end+' ไม่ต้องซื้อก็ได้',
  };
}

// Spots are world-space records from the lane and minimart builders. Obstacles
// stay owned by those builders: people use the pockets they mark, not new walls.
export function buildCommunityV4(scene, spots=[]){
  const group=new THREE.Group(); group.name='V4 neighborhood community'; scene.add(group);
  const p=partMaker(), npcs=[], colliders=[], actors=[], ids=new Set();
  const roster=Array.isArray(spots)?spots.slice():[];
  // The existing noodle arcade provides a 6m counter pocket. Offset two
  // helpers along that counter's tangent, never forward into the sidewalk.
  // Explicit map records take precedence should that site include its own pair.
  const noodle=roster.find(s=>s?.stallId==='v4_homes_noodle'&&s.kind==='vendor'
    &&Number.isFinite(s.x)&&Number.isFinite(s.z)&&Number.isFinite(s.rotationY));
  if(noodle){
    const helpers=[
      {key:'younger_aunt',offset:-1.72,name:'น้าสาวดา',prefix:'น้าสาว',role:'ช่วยรับรายการและจัดจาน'},
      {key:'younger_uncle',offset:1.72,name:'น้าชายเอก',prefix:'น้าชาย',role:'ช่วยจัดถุงและส่งของให้ลูกค้า'},
    ];
    for(const h of helpers){
      if(roster.some(s=>s?.stallId===noodle.stallId&&s.name?.startsWith(h.prefix)))continue;
      roster.push({...noodle,id:noodle.stallId+'_'+h.key,kind:'helper',name:h.name,role:h.role,
        x:noodle.x+Math.cos(noodle.rotationY)*h.offset,
        z:noodle.z-Math.sin(noodle.rotationY)*h.offset,radius:3.3});
    }
  }
  for(const spot of roster){
    if(!spot||typeof spot.id!=='string'||!spot.id||ids.has(spot.id)
      ||!Number.isFinite(spot.x)||!Number.isFinite(spot.z))continue;
    ids.add(spot.id);
    const kind=typeof spot.kind==='string'?spot.kind.toLowerCase():'';
    const seated=spot.seated===true||/seated|elder/.test(kind);
    const serves=Boolean(spot.shopId||spot.stallId||/seller|vendor|helper|cashier|stock/.test(kind));
    const style=pickStyle(spot,actors.length,seated);
    const words=wordsFor(spot,style,seated,serves);
    const rig=makeRig(group,spot,style,seated,serves,p);
    const name=typeof spot.name==='string'&&spot.name.trim()?spot.name.trim():style[0];
    const role=typeof spot.role==='string'&&spot.role.trim()&&!/^(cashier|stocker|vendor|helper)$/i.test(spot.role.trim())?spot.role.trim():style[1];
    const radius=Number.isFinite(spot.radius)?clamp(spot.radius,1,5):2.75;
    npcs.push({id:spot.id,name,role,x:spot.x,z:spot.z,radius,greeting:words.greeting,
      localOnly:true,fallback:{tired:words.tired,place:words.place,story:words.story,general:words.general}});
    actors.push({...rig,x:spot.x,z:spot.z,seated,serves,phase:1.13+actors.length*.71,wave:0,last:-10,near:false});
  }
  function update(dt,elapsed,playerX,playerZ){
    const step=clamp(Number.isFinite(dt)?dt:0,0,.08);
    const time=Number.isFinite(elapsed)?elapsed:0;
    if(!Number.isFinite(playerX)||!Number.isFinite(playerZ))return;
    for(const a of actors){
      const dx=playerX-a.x,dz=playerZ-a.z,d2=dx*dx+dz*dz;
      a.root.visible=d2<95*95;
      if(d2>42*42){a.near=false;a.wave=0;continue;}
      const close=d2<(a.near?5.4*5.4:4.5*4.5);
      if(close&&!a.near&&time-a.last>6){a.wave=a.serves?1.45:1.8;a.last=time;}
      a.near=close;
      a.head.rotation.y=ease(a.head.rotation.y,close?clamp(angle(a.facing,Math.atan2(dx,dz)),-.6,.6):0,step,6);
      a.head.rotation.z=Math.sin(time*1.25+a.phase)*(close?.029:.014);
      a.head.rotation.x=close?-.040:Math.sin(time*.94+a.phase)*.025;
      a.torso.scale.y=1+Math.sin(time*1.65+a.phase)*.012;
      const blink=((time+a.phase)%4.9+4.9)%4.9;
      a.eyes.scale.y=blink<.13?1-.88*Math.sin(blink/.13*Math.PI):1;
      const [left,right]=a.arms;
      left.shoulder.rotation.z=-.14;
      left.shoulder.rotation.x=a.seated?-.55:-.12;
      left.elbow.rotation.x=a.seated?-.60:-.13;
      const duration=a.serves?1.45:1.8;
      a.wave=close?Math.max(0,a.wave-step):0;
      const t=duration-a.wave;
      const greet=a.wave>0?Math.min(1,t/.32,a.wave/.43):0;
      const arranging=a.serves?(1-greet)*.12*Math.sin(time*2.1+a.phase):0;
      right.shoulder.rotation.x=(a.seated?-.58:-.14)-(a.serves?.71:.08)*greet+arranging;
      right.shoulder.rotation.z=.17+greet*(a.serves?.15:1.35);
      right.elbow.rotation.x=(a.seated?-.42:-.10)-(a.serves?.37:.60)*greet;
      right.elbow.rotation.z=greet*(a.serves?.12:.61+Math.sin(t*10.5)*.23);
    }
  }
  return {npcs,colliders,update};
}
