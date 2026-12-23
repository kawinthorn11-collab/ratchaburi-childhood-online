import * as THREE from '../vendor/three.module.min.js';
import { heldDish } from './menus.js';

// Positions share the actual existing restaurant table, cooktop and market
// stall footprint. Props are added only while the player's shift is active.
export const RESTAURANT_WORK_V6 = Object.freeze({
  seat: Object.freeze({x:36.51,z:-9.0,rot:0}), table:Object.freeze({x:36.51,z:-8.44,y:.97}),
  counter:Object.freeze({x:39.58,z:-8.49,y:1.22}), sink:Object.freeze({x:35.68,z:-6.14,y:.94}),
  skewer:Object.freeze({x:44.4,z:15.90,y:1.19}), skewerPack:Object.freeze({x:43.28,z:15.9,y:1.10}),
  skewerCustomer:Object.freeze({x:42.2,z:12.8,rot:0}),
});
const R = RESTAURANT_WORK_V6;
const COLORS = { cream:0xffeed0, ceramic:0xe8e9de, glaze:0x689e98, red:0xa94c3c, steel:0xc8d1cc,
  dark:0x303734, wood:0xab7952, brown:0x775044, skin:0xe7ad85, hair:0x453023, green:0x527a58,
  rice:0xffeac4, pork:0xab6748, egg:0xf6b237, coal:0x92523b, water:0xa8d9e0, leaf:0x558a52 };
const namedColors=[0x7a9c9d,0xa55e59,0x687a9c,0xc98d54,0x789f72];
const hash=s=>Array.from(String(s||'')).reduce((n,c)=>(n*31+c.charCodeAt(0))>>>0,1);
const PA = (obj,a,b) => { obj.position.set(a.x,a.y??0,a.z); obj.rotation.y=b??0; return obj; };
function activeId(state){return state?.id==='restaurant'||state?.id==='skewers'?state.id:null;}
function getPhase(s){return String(s?.phase??s?.step?.action??'order');}
function dishId(s){const o=s?.order||{};const first=o.items?.[0];const c=s?.customer||{};
  const candidates=[o.dishId,o.menuId,o.id,o.key,o.dish?.id,first?.dishId,first?.id,first?.key,c.dishId,c.orderId,c.itemId];
  const q=candidates.find(v=>typeof v==='string'&&heldDish('f:'+v));
  if(q)return q;
  const label=String(o.label??o.orderLabel??c.orderLabel??s?.orderLabel??'');
  if(/ไข่เจียว/.test(label))return'omelet';if(/ข้าวผัด/.test(label))return'friedrice';if(/ไก่|กะเพรา/.test(label))return'basil';
  return s?.id==='skewers'?'meatball':'basil';
}
function labelTexture(text,sub=''){
  // Readable ticket/customer labels on a textured little sign, not screen HUD.
  if(typeof document==='undefined')return null;
  const c=document.createElement('canvas');c.width=384;c.height=144;const ctx=c.getContext('2d');if(!ctx)return null;
  ctx.clearRect(0,0,c.width,c.height);ctx.fillStyle='#fff6e3';ctx.strokeStyle='#9a815d';ctx.lineWidth=5;
  ctx.beginPath();ctx.roundRect(9,9,366,126,18);ctx.fill();ctx.stroke();ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.fillStyle='#425f49';ctx.font='700 28px SignBai, Thonburi, sans-serif';ctx.fillText(String(text),192,sub?48:72,351);
  if(sub){ctx.font='600 21px SignBai, Thonburi, sans-serif';ctx.fillStyle='#816c50';ctx.fillText(String(sub),192,100,350);}
  const tex=new THREE.CanvasTexture(c);tex.colorSpace=THREE.SRGBColorSpace;return tex;
}
export function createRestaurantWorkV6({scene,avatar,world}={}) {
  if(!scene)throw new Error('restaurant work requires a Three scene');
  const root=new THREE.Group();root.name='V6 active food-service detail';
  // Groups are lazily built and destroyed at shift boundaries, so idle scenes
  // have no added draws or objects traversed every frame.
  let job=null, props=null, phase='', stageTime=0, timer=0, arriving=0, customerKey='', customerIndex=null, visualDish='', carrying=null, lastEvent=null;
  const geom=new Map(), mats=new Map(), ownedTextures=new Set(), ownedMaterials=new Set();
  const shape=(key)=>{if(!geom.has(key))geom.set(key,key==='box'?new THREE.BoxGeometry(1,1,1):key==='disc'?new THREE.CylinderGeometry(1,.86,1,16):key==='rod'?new THREE.CylinderGeometry(1,1,1,8):key==='ring'?new THREE.TorusGeometry(1,.12,7,18):new THREE.SphereGeometry(1,10,7));return geom.get(key);};
  const material=(color,metal=0,rough=.72)=>{const k=color+':'+metal+':'+rough;if(!mats.has(k))mats.set(k,new THREE.MeshStandardMaterial({color,metalness:metal,roughness:rough}));return mats.get(k);};
  const m=(g,s,c,x,y,z,sx=1,sy=sx,sz=sx,opts={})=>{const o=new THREE.Mesh(shape(s),opts.material||material(c,opts.metal||0,opts.rough??.72));o.position.set(x,y,z);o.scale.set(sx,sy,sz);o.castShadow=!!opts.shadow;g.add(o);return o;};
  const box=(g,c,x,y,z,sx,sy,sz,opt)=>m(g,'box',c,x,y,z,sx,sy,sz,opt);
  const ball=(g,c,x,y,z,sx,sy,sz,opt)=>m(g,'ball',c,x,y,z,sx,sy,sz,opt);
  const disc=(g,c,x,y,z,sx,sy,sz,opt)=>m(g,'disc',c,x,y,z,sx,sy,sz,opt);
  const rod=(g,c,x,y,z,sx,sy,sz,opt)=>m(g,'rod',c,x,y,z,sx,sy,sz,opt);
  const group=(parent,name)=>{const g=new THREE.Group();g.name=name;parent.add(g);return g;};
  const sprite=(g,title,sub,y)=>{
    const t=labelTexture(title,sub);if(!t)return null;ownedTextures.add(t);
    const mat=new THREE.SpriteMaterial({map:t,transparent:true,depthWrite:false});ownedMaterials.add(mat);
    const o=new THREE.Sprite(mat);o.scale.set(1.25,.47,1);o.position.y=y+.18;g.add(o);return o;
  };
  function text(s,title,sub=''){
    if(!s)return;const t=labelTexture(title,sub);if(!t)return;
    if(s.material.map){ownedTextures.delete(s.material.map);s.material.map.dispose();}s.material.map=t;ownedTextures.add(t);s.material.needsUpdate=true;
  }
  function plate(g,food=true,foodId='basil',a=1){const p=group(g,food?'plated dish':'ceramic plate');
    disc(p,COLORS.ceramic,0,.03,0,.20,.045,.20);disc(p,0x7b9da0,0,.058,0,.18,.008,.18);disc(p,0xfff5e7,0,.064,0,.162,.013,.162);
    if(food){const f=group(p,'actual meal contents');f.scale.set(a,1,a);
      const riceColor=foodId==='friedrice'?0xd5ad64:COLORS.rice;ball(f,riceColor,foodId==='friedrice'?0:-.072,.097,.02,foodId==='friedrice'?.145:.087,.055,.096);
      if(foodId==='omelet'){ball(f,0xd59b49,.045,.127,-.002,.125,.026,.106);for(let i=0;i<6;i++)ball(f,0xedb963,.03+Math.cos(i*2.4)*.08,.139,.005+Math.sin(i*2.4)*.065,.041,.018,.035);}
      else {for(let i=0;i<8;i++){const r=.05+((i*19)%7)*.005,ang=i*2.4;ball(f,i%3===0&&foodId==='friedrice'?0xe7c26a:COLORS.pork,.064+Math.cos(ang)*r,.088+i%3*.012,-.01+Math.sin(ang)*r,.026,.019,.026);}if(foodId==='basil'){ball(f,0xfff3d8,.07,.126,.02,.062,.017,.05);ball(f,COLORS.egg,.072,.142,.023,.028,.017,.027);}}
      for(let i=0;i<4;i++)ball(f,COLORS.leaf,.06+i*.014,.103,-.054+i*.014,.018,.008,.011).rotation.y=i*.45;
      p.userData.food=f;
    }
    return p;
  }
  function dirty(g){const d=plate(g,false);disc(d,0xae6e47,.048,.08,.025,.07,.011,.045);ball(d,0xd2ac65,-.062,.082,.02,.022,.007,.012);box(d,COLORS.steel,-.083,.075,-.03,.019,.019,.23).rotation.y=.36;return d;}
  function ticket(g){const o=group(g,'ใบสั่งอาหาร');box(o,0x5c8d74,0,0,0,.25,.02,.33);box(o,0xfff4da,0,.017,0,.209,.008,.29);
    for(let i=0;i<4;i++)box(o,0x92674f,-.008,.024,-.087+i*.048,.152-(i%2)*.035,.004,.01);
    box(o,COLORS.red,0,.028,.133,.18,.016,.025);return o;}
  function makeSteam(parent){const g=group(parent,'ไอร้อนจากเตา');const a=[];for(let i=0;i<6;i++){const mat=new THREE.MeshBasicMaterial({color:0xe9e8df,transparent:true,opacity:.16,depthWrite:false});ownedMaterials.add(mat);const o=m(g,'ball',0,0,0,0,.09,.14,.09,{material:mat});a.push(o);}g.userData.parts=a;g.visible=false;return g;}
  function steamTick(g,elapsed,visible){g.visible=visible;if(!visible)return;for(const [i,o] of g.userData.parts.entries()) {const t=(elapsed*.75+i*.161)%1;o.position.set(Math.sin(i*1.5+t*2)*(.025+t*.095),t*.65,Math.cos(i+t*2)*(.04+t*.10));o.scale.setScalar(.06+t*.08);o.scale.y*=1.65;o.material.opacity=.20*Math.sin(Math.PI*t);}}
  function customer(parent,name,seat){const c=group(parent,'ลูกค้า '+name);const body=group(c,'ตัวละคร');const shirt=namedColors[hash(name)%namedColors.length];
    const leg=[];for(const i of [-1,1]){const q=group(body,'leg');q.position.set(i*.11,.50,0);rod(q,0x485562,0,-.20,0,.085,.4,.085);box(q,0x463e35,0,-.43,.052,.18,.105,.25);leg.push(q);}
    const torso=disc(body,shirt,0,.80,0,.225,.56,.20);torso.castShadow=true;
    box(body,0xf1d8a8,0,1.02,.17,.16,.065,.02);ball(body,COLORS.skin,0,1.11,0,.12,.10,.12);
    const head=group(body,'head');head.position.set(0,1.36,0);ball(head,COLORS.skin,0,0,0,.235,.25,.225,{shadow:true});
    ball(head,COLORS.hair,0,.09,-.04,.246,.205,.22);ball(head,COLORS.hair,0,.15,.13,.20,.08,.12);
    for(const i of [-1,1]){ball(head,COLORS.skin,i*.226,-.016,0,.049,.063,.046);ball(head,0x362b28,i*.083,-.011,.209,.032,.040,.018);ball(head,0xfff8e6,i*.081,.004,.223,.008,.010,.006);ball(head,0xc27a64,i*.145,-.079,.186,.044,.023,.014);}
    ball(head,0xd89671,0,-.057,.218,.035,.028,.027);box(head,0x8b4640,0,-.114,.198,.068,.014,.018);
    const arms=[];for(const i of [-1,1]){const q=group(body,'arm');q.position.set(i*.233,1.00,0);rod(q,shirt,0,-.090,0,.073,.20,.073);rod(q,COLORS.skin,0,-.275,0,.059,.24,.059);ball(q,COLORS.skin,0,-.411,.01,.067,.08,.064);arms.push(q);}
    const bag=box(body,0x90633e,.19,.62,-.13,.20,.24,.15);bag.rotation.z=.1;
    const bubble=sprite(c,name,'รอรับบริการ',1.93);c.userData={body,head,arms,leg,bubble,seat};return c;
  }
  function animateNpc(c,time,moving,sitting,eating,waving=false){if(!c)return;const {body,head,arms,leg}=c.userData;const walk=Math.sin(time*9);
    body.position.y=sitting?-.03:moving?Math.abs(walk)*.035:Math.sin(time*2)*.008;
    if(sitting){leg.forEach(q=>q.rotation.x=-1.3);arms[0].rotation.x=-.55;arms[1].rotation.x=eating?-.85-Math.pow(Math.max(0,Math.sin(time*2.5)),3)*1.0:-.46;head.rotation.x=eating?.08*Math.sin(time*2.5):0;}
    else {leg[0].rotation.x=moving?walk*.42:0;leg[1].rotation.x=moving?-walk*.42:0;arms[0].rotation.x=moving?-walk*.40:0;arms[1].rotation.x=waving?-1.2-Math.sin(time*5)*.15:moving?walk*.40:0;head.rotation.x=0;} }
  function prepareRestaurant(){const p=group(root,'ครัวป้าแจ่ม');const counter=group(p,'เตาผัดอาหาร');PA(counter,R.counter);
    // Existing stove and vendor are still in the room. The new geometry is
    // an animated cooking insert on the existing pan, not another counter.
    const wok=group(counter,'กระทะเหล็กผัดข้าว');disc(wok,0x353835,0,.0,0,.25,.075,.25);disc(wok,0x564a37,0,.04,0,.20,.013,.20);box(wok,0x3e423d,.235,.01,0,.24,.045,.06).rotation.y=.25;
    const ingredient=group(wok,'ชิ้นอาหารในกระทะ');for(let i=0;i<14;i++){const a=i*2.399,r=.06+(i%5)*.024;ball(ingredient,[0xffe1a5,COLORS.pork,COLORS.leaf,0xdb6752][i%4],Math.cos(a)*r,.06+i%3*.014,Math.sin(a)*r,.03,.018,.025);}
    const spatula=group(wok,'ตะหลิว');box(spatula,COLORS.steel,0,.06,0,.09,.017,.13);box(spatula,0x6d4435,0,.09,.15,.035,.04,.24);spatula.position.set(-.04,.035,.013);
    const steam=makeSteam(wok);steam.position.y=.14;
    const t=group(p,'ตั๋วสั่งอาหารบนเคาน์เตอร์');PA(t,{x:39.68,y:1.15,z:-8.01});ticket(t);
    const ready=group(p,'อาหารพร้อมเสิร์ฟ');PA(ready,{x:39.72,y:1.15,z:-8.05});
    const table=group(p,'โต๊ะลูกค้าร้านอาหาร');PA(table,R.table);const served=group(table,'จานอาหารลูกค้า');const soiled=dirty(table);soiled.visible=false;
    const tumbler=group(table,'แก้วน้ำ');disc(tumbler,0x9fc4ca,.32,.11,.07,.055,.22,.055);disc(tumbler,0xc8e8ec,.32,.23,.07,.051,.02,.051);box(tumbler,0xd68463,.33,.255,.07,.009,.11,.009).rotation.z=.14;
    const wash=group(p,'อ่างล้างจานติดผนัง');PA(wash,R.sink);box(wash,0x9d7655,-.04,-.49,0,.35,.84,.78);box(wash,COLORS.steel,0,0,0,.43,.055,.83,{metal:.6});box(wash,0x7b9392,.025,.03,-.05,.29,.022,.52,{metal:.35});
    for(const k of [-1,1]){box(wash,COLORS.steel,.025,.045,-.05+k*.268,.33,.034,.028,{metal:.6});box(wash,COLORS.steel,.025+k*.16,.045,-.05,.028,.034,.54,{metal:.6});}
    rod(wash,COLORS.steel,-.125,.15,-.25,.027,.25,.027,{metal:.65});box(wash,COLORS.steel,-.04,.271,-.25,.20,.035,.04,{metal:.65});rod(wash,COLORS.steel,.057,.23,-.25,.027,.13,.027,{metal:.65});
    const water=group(wash,'น้ำไหลและฟองล้างจาน');const waterMat=new THREE.MeshBasicMaterial({color:0x94cddd,transparent:true,opacity:.70,depthWrite:false});ownedMaterials.add(waterMat);rod(water,COLORS.water,.057,.13,-.25,.012,.19,.012,{material:waterMat});const bubbles=[];for(let i=0;i<7;i++)bubbles.push(ball(water,0xf3f3e9,.02+(i%3)*.05,.053+(i%2)*.015,-.22+i*.050,.035,.026,.035));water.visible=false;
    const sinkPlate=dirty(wash);sinkPlate.position.set(.035,.055,-.06);sinkPlate.scale.set(.68,.68,.68);sinkPlate.rotation.z=.08;sinkPlate.visible=false;
    const clean=plate(wash,false);clean.position.set(.035,.06,-.06);clean.scale.set(.68,.68,.68);clean.visible=false;
    const rack=group(wash,'ชั้นคว่ำจาน');rack.position.set(.015,.47,.26);box(rack,0x8b9e91,0,0,0,.34,.045,.25);for(let i=0;i<4;i++){let o=disc(rack,COLORS.ceramic,-.09+i*.058,.113,0,.105,.022,.105);o.rotation.z=Math.PI/2;}
    const npc=customer(p,'ลูกค้า',R.seat);t.visible=false;ready.visible=false;served.visible=false;
    return {p,npc,wok,ingredient,spatula,steam,t,ready,served,soiled,wash,water,bubbles,sinkPlate,clean,rack};
  }
  function prepareSkewers(){const p=group(root,'ร้านรถเข็นไม้ย่าง');const grill=group(p,'เตาถ่านและไม้ย่าง');PA(grill,R.skewer);
    box(grill,0x3c413b,0,0,0,1.24,.10,.58);box(grill,COLORS.coal,0,.06,0,1.1,.023,.49);
    const coal=[];for(let i=0;i<9;i++){const mat=new THREE.MeshBasicMaterial({color:0xe67a3b});ownedMaterials.add(mat);coal.push(box(grill,0,-.48+i*.12,.081,(i%2-.5)*.14,.075,.013,.075,{material:mat}));}
    for(let i=0;i<8;i++)box(grill,0x696660,-.50+i*.14,.10,0,.022,.028,.55);
    const skewers=group(grill,'ไม้ลูกชิ้น');const balls=[];for(let i=0;i<5;i++){const sk=group(skewers,'ไม้ลูกชิ้น '+(i+1));sk.position.set(-.42+i*.2,.14,0);box(sk,0xae8251,0,0,0,.022,.022,.65);for(let j=0;j<4;j++)balls.push(ball(sk,0xcb956c,0,.03,-.18+j*.11,.048,.046,.048));}
    const steam=makeSteam(grill);steam.position.y=.19;
    const area=group(p,'จุดจัดถุงไม้ย่าง');PA(area,R.skewerPack);box(area,0x9f7c4e,0,.015,0,.62,.035,.47);disc(area,0x8f4b3a,.23,.12,-.11,.057,.21,.057);disc(area,0xf4db84,.23,.242,-.11,.06,.028,.06);
    const bag=group(area,'ถุงกระดาษไม้ย่าง');box(bag,0xcfac72,0,.14,0,.24,.27,.16);box(bag,0xe3c18a,0,.265,0,.25,.035,.17);for(let i=0;i<3;i++)box(bag,0xa17648,-.065+i*.065,.335,.012,.012,.18,.012).rotation.z=(i-1)*.12;bag.visible=false;
    const npc=customer(p,'ลูกค้า',R.skewerCustomer);const customerBag=group(npc.userData.body,'ลูกค้ารับถุงไม้ย่าง');customerBag.position.set(.28,.73,.30);box(customerBag,0xd6b273,0,0,0,.23,.25,.16);for(let i=0;i<3;i++)box(customerBag,0x9e7145,-.06+i*.06,.19,.01,.012,.16,.012);customerBag.visible=false;const payment=group(npc.userData.body,'เงินสดและเงินทอน');payment.position.set(-.255,.72,.32);for(let i=0;i<3;i++)box(payment,[0x82a66d,0xaa8156,0xd49a93][i],-.08+i*.075,.053+i*.006,.11,.11,.006,.052).rotation.y=i*.13;payment.visible=false;
    return {p,npc,grill,coal,skewers,balls,steam,area,bag,customerBag,payment};}
  function clearCarry(){if(carrying){carrying.removeFromParent();carrying=null;}}
  function carry(kind,id){if(!avatar?.rig){clearCarry();return;}if(carrying?.userData.kind===kind&&carrying?.userData.dish===id)return;clearCarry();if(!['ticket','meal','dishes','clean-dishes','skewers'].includes(kind))return;
    carrying=group(avatar.rig,'V6 service prop');carrying.userData={kind,dish:id};carrying.position.set(-.18,.81,.42);
    if(kind==='ticket')ticket(carrying);
    else if(kind==='meal'){box(carrying,0x93664b,0,0,0,.48,.03,.45);const o=plate(carrying,true,id);o.position.y=.021;}
    else if(kind==='dishes'||kind==='clean-dishes'){box(carrying,0x93664b,0,0,0,.48,.03,.45);(kind==='dishes'?dirty(carrying):plate(carrying,false)).position.y=.022;}
    else if(kind==='skewers'){box(carrying,0xe4bf83,0,.08,0,.25,.22,.16);for(let i=0;i<3;i++)box(carrying,0xa57d4d,-.06+i*.06,.22,0,.014,.20,.014);}
  }
  function renewDish(id){if(!props||job!=='restaurant'||id===visualDish)return;visualDish=id;props.ready.clear();props.served.clear();plate(props.ready,true,id);plate(props.served,true,id);}
  function clearShift(){clearCarry();root.removeFromParent();root.clear();for(const t of ownedTextures)t.dispose();ownedTextures.clear();for(const mat of ownedMaterials)mat.dispose();ownedMaterials.clear();for(const g of geom.values())g.dispose();geom.clear();for(const mat of mats.values())mat.dispose();mats.clear();props=null;job=null;phase='';visualDish='';customerKey='';customerIndex=null;lastEvent=null;stageTime=0;arriving=0;timer=0;}
  function begin(id,s){clearShift();job=id;props=id==='restaurant'?prepareRestaurant():prepareSkewers();props.npc.position.set(id==='restaurant'?38.0:40.0,0,id==='restaurant'?-4.65:11.8);scene.add(root);renewDish(dishId(s));}
  function setStage(s){phase=getPhase(s);stageTime=0;const name=String(s?.customer?.name??'ลูกค้า');const desc=String(s?.customer?.orderLabel??s?.order?.label??s?.orderLabel??heldDish('f:'+dishId(s))?.label??'');
    // Texture changes happen on stage boundaries, not every frame.
    const labels={order:desc?'ขอ '+desc:'ขอสั่งอาหารหน่อยค่ะ',ticket:'รอป้าแจ่มรับใบสั่ง',cook:'กำลังรออาหาร',collect:'อาหารใกล้พร้อมแล้ว',serve:'รอจานอาหาร', 'wait-eat':'อร่อยจังเลย!',clear:'ขอบคุณนะคะ',wash:'ขอบคุณค่ะ',rack:'แล้วพบกันใหม่ค่ะ',grill:'ขอไม้ย่างร้อน ๆ',pack:'รอใส่ถุงค่ะ',handoff:'หอมจังเลย',cash:'นี่ค่ะ เงินสด',change:'ขอบคุณสำหรับเงินทอนค่ะ'};
    text(props.npc.userData.bubble,name,labels[phase]||'ขอบคุณที่บริการ'); }
  function positionNpc(s,dt){const n=props.npc;arriving+=dt;let sitting=false,moving=false,eating=phase==='wait-eat';let x,z;
    if(job==='restaurant'){
      // Enter via open front and walk clear of table/furniture to the back stool.
      const path=[[38,-4.65],[38,-8.99],[36.51,-9.0]];const lengths=[4.34,1.49];const distance=Math.min(5.83,arriving*2.5);
      if(distance<lengths[0]){x=38;z=path[0][1]-distance;n.rotation.y=Math.PI;moving=true;}
      else if(distance<5.83){x=38-(distance-4.34);z=-9;n.rotation.y=-Math.PI/2;moving=true;}
      else{x=R.seat.x;z=R.seat.z;sitting=true;n.rotation.y=R.seat.rot;}
      if(['clear','wash','rack'].includes(phase)){
        const leave=Math.min(5.83,stageTime*2.5);if(phase!=='clear'||leave>0){const d=phase==='clear'?leave:5.83;if(d<1.49){x=R.seat.x+d;z=-9;n.rotation.y=Math.PI/2;}else{x=38;z=-9+(d-1.49);n.rotation.y=0;}moving=d<5.83;sitting=false;n.visible=d<5.83;}
      }else n.visible=true;
    }else {const d=Math.min(1,arriving/1.35);x=40+(R.skewerCustomer.x-40)*d;z=11.8+(R.skewerCustomer.z-11.8)*d;n.rotation.y=d<1?1.12:0;moving=d<1;n.visible=true;if(phase==='change'&&stageTime>.5){n.rotation.y=Math.PI;}}
    n.visible=n.visible&&phase!=='waiting';n.position.set(x,sitting?.095:0,z);animateNpc(n,timer,moving,sitting,eating,phase==='order'&&!moving);}
  function update(state,dt=0,player){const id=activeId(state);if(!id){if(job)clearShift();return;}
    dt=Math.max(0,Math.min(.1,Number(dt)||0));if(job!==id || (customerIndex!==null && customerIndex!==state.customerIndex))begin(id,state);customerIndex=state.customerIndex??null;timer+=dt;stageTime+=dt;
    renewDish(dishId(state));const name=String(state?.customer?.name??'ลูกค้า');const nextPhase=getPhase(state);if(phase!==nextPhase||customerKey!==name){customerKey=name;setStage(state);}
    positionNpc(state,dt);
    if(job==='restaurant'){
      const cooking=phase==='cook'&&state.actionRunning, cookingOrReady=phase==='cook'||phase==='collect';props.wok.visible=cookingOrReady;props.ingredient.rotation.y=cooking?timer*1.8:0;props.spatula.rotation.z=cooking?.22*Math.sin(timer*5):0;props.spatula.rotation.y=cooking?timer*2.0:0;props.ingredient.position.y=cooking?.012*Math.sin(timer*8):0;
      steamTick(props.steam,timer,cooking);props.t.visible=phase==='cook'||phase==='collect';props.ready.visible=phase==='collect';props.served.visible=phase==='wait-eat';props.soiled.visible=phase==='clear';props.sinkPlate.visible=phase==='wash'&&!!state.actionRunning;props.clean.visible=phase==='rack'&&state.carried!=='clean-dishes';props.water.visible=phase==='wash'&&!!state.actionRunning;
      if(phase==='wait-eat'&&props.served.children[0]?.userData.food){const f=props.served.children[0].userData.food;const ratio=Math.max(.04,1-(Number(state.actionProgress)||0)*.96);f.scale.set(ratio,ratio,ratio);}
      if(props.water.visible)for(let i=0;i<props.bubbles.length;i++){const b=props.bubbles[i];b.position.y=.045+.026*(1+Math.sin(timer*5+i));b.scale.setScalar(.018+.022*(.5+.5*Math.sin(timer*5+i)));}
      carry(phase==='wash'&&state.actionRunning?null:state.carried,visualDish);
    }else{
      const grilling=phase==='grill'&&state.actionRunning, packing=phase==='pack';props.grill.visible=['grill','pack','order'].includes(phase);props.bag.visible=packing;props.customerBag.visible=['cash','change'].includes(phase);props.payment.visible=['cash','change'].includes(phase);if(props.customerBag.visible){props.npc.userData.arms[1].rotation.x=-.85;props.npc.userData.arms[0].rotation.x=-.85;}
      const cookingProgress=Math.max(0,Math.min(1,Number(state.actionProgress??state.progress??stageTime/5)||0));for(const [i,sk] of props.skewers.children.entries()){sk.visible=i<(state.order?.qty??3);sk.rotation.z=grilling?Math.sin(timer*3+i*.18)*.7:0;}
      steamTick(props.steam,timer,grilling);for(const [i,c] of props.coal.entries())c.material.color.setHex(Math.sin(timer*2.4+i)>.2?0xf89143:0xc0502c);
      // food browned after timed preparation. Color is shared with no other props.
      for(const ball of props.balls)ball.material.color.setHex(packing||cookingProgress>.8?0x9f6144:0xcb956c);
      carry(state.carried==='skewer'?'skewers':null,'meatball');
    }
  }
  function onServiceEvent(event){if(!event||!['restaurant','skewers'].includes(event.jobId))return;lastEvent=event.kind; if(['cancel','complete'].includes(lastEvent)){if(job===event.jobId)clearShift();}}
  return {root,update,onServiceEvent,dispose:clearShift,get active(){return job;},get lastEvent(){return lastEvent;}};
}
