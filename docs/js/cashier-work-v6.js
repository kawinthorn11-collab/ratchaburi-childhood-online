import * as THREE from '../vendor/three.module.min.js';

// The old fixtures stay where they were built: these props sit on their existing
// worktops. NPC paths follow the open aisle, not the shelf rows or the walls.
export const CASHIER_SITES_V6 = Object.freeze({
  grocery: {
    counter: { x:-37.74, y:1.091, z:-135.05 },
    route: [[-33.4,-131.52],[-33.4,-133.30],[-34.1,-135.82],[-35.35,-136.06],[-36.38,-135.84]],
    customerYaw:-Math.PI/2, floorY:.045,
    incoming:[[-37.98,-136.02],[-37.53,-135.98],[-37.96,-135.68],[-37.50,-135.69]],
    scan:[-37.46,-135.45], outgoing:[[-37.96,-135.23],[-37.70,-135.12],[-37.96,-134.93],[-37.68,-134.91]],
    bag:[-37.98,-134.17], tender:[-37.35,-134.10], receipt:[-37.60,-134.18]
  },
  robinson: {
    counter: { x:6.77, y:1.214, z:-1188.88 },
    route: [[0,-1183.64],[0,-1185.22],[3.7,-1185.48],[6.69,-1185.85],[6.69,-1187.73]],
    customerYaw:Math.PI, floorY:.155,
    incoming:[[6.25,-1189.12],[6.50,-1189.11],[6.24,-1188.87],[6.49,-1188.86]],
    scan:[6.15,-1188.58], outgoing:[[7.36,-1189.12],[7.16,-1189.16],[7.39,-1188.93],[7.13,-1188.81]],
    bag:[7.25,-1188.55], tender:[6.66,-1188.55], receipt:[6.39,-1188.55]
  },
});
const COLORS = {
  'cha-yen':0xb56735,'mali-milk':0xf1d9b8,'blue-soda':0x55a3bc,'pond-water':0x90c6cd,
  'lime-fizz':0x7da645,'lotus-juice':0xf29b54,'roselle':0xb85e75,'coco':0x8ab17c,
  'banana-chip':0xedc55f,'rice-crunch':0xc28a63,'seaweed':0x55896c,'sesame':0xcf885c,
  'taro-puff':0xa187b4,'peanut':0xd7825f,'wafer':0xa97a63,'butter':0xdac583,
  'tom-yum':0xcc6052,'mushroom':0x7f9f75,'porridge':0xd7b674,'rice-jasmine':0xe1cfa2,
  'fish-sauce':0xa76a4f,'plum-sauce':0xc7946e,'sardine':0xad7465,'bean':0x8c9fad,
  'tissues':0xa1c4d3,'soap':0x7fa886,'brush':0xada3ba,'mint':0x73b1a7,
  'tea':0xd8bb77,'detergent':0xb39ec6,'paper':0xc68273,'matches':0xa58064
};
const CLOTHES=[0xbe827c,0x708d79,0x9a8fb8,0xc3a263,0x6b8ba5];
const SKINS=[0xe9bf94,0xc58e64,0xd9a679,0xf0ccb1];
const colorFallback=[0xc6a172,0x82b8a6,0x88b1c8,0xcf8291];
const finite = n => typeof n==='number' && Number.isFinite(n);
const clamp = THREE.MathUtils.clamp;
const wrap = (x,n)=>((x%n)+n)%n;
const normalizedId = item => String(item?.sku || item?.id || '').replace(/-\d+$/,'');
const flattenedItems = order => (Array.isArray(order?.items)?order.items:[]).flatMap(i=>Array.from({length:clamp(Math.floor(Number(i.qty)||1),1,4)},()=>i)).slice(0,8);

function maker() {
  const geo={
    box:new THREE.BoxGeometry(1,1,1),
    sphere:new THREE.SphereGeometry(1,12,9),
    tube:new THREE.CylinderGeometry(.5,.5,1,12),
    taper:new THREE.CylinderGeometry(.42,.52,1,12),
    arc:new THREE.TorusGeometry(1,.08,5,16,Math.PI),
    disc:new THREE.CircleGeometry(.5,12)
  };
  const cache=new Map(), textures=new Set();
  function mat(color,flat=false) {
    const k=color+'/'+flat;
    if(!cache.has(k))cache.set(k,flat?new THREE.MeshBasicMaterial({color}):new THREE.MeshLambertMaterial({color}));
    return cache.get(k);
  }
  function part(parent,shape,color,x,y,z,w,h,d,rx=0,ry=0,rz=0,flat=false) {
    const mesh=new THREE.Mesh(geo[shape],mat(color,flat));
    mesh.position.set(x,y,z);mesh.scale.set(w,h,d);mesh.rotation.set(rx,ry,rz);parent.add(mesh);return mesh;
  }
  function textSprite(parent,text) {
    if(typeof document==='undefined')return null;
    const canvas=document.createElement('canvas');canvas.width=420;canvas.height=120;
    const ctx=canvas.getContext('2d');
    if(!ctx)return null;
    const tex=new THREE.CanvasTexture(canvas);tex.colorSpace=THREE.SRGBColorSpace;textures.add(tex);
    const m=new THREE.SpriteMaterial({map:tex,transparent:true,depthWrite:false});
    const sprite=new THREE.Sprite(m);sprite.position.set(0,2.24,0);sprite.scale.set(1.20,.34,1);parent.add(sprite);let previous='';
    function update(next) {
      if(next===previous)return;
      previous=next;ctx.clearRect(0,0,420,120);
      ctx.fillStyle='#fff9e9';ctx.strokeStyle='#6c775b';ctx.lineWidth=4;
      ctx.beginPath();ctx.roundRect(5,5,410,104,20);ctx.fill();ctx.stroke();
      ctx.font='700 35px SignBai, Tahoma, sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#3f5342';ctx.fillText(next,210,57,378);
      tex.needsUpdate=true;
    }
    update(text);
    return {sprite,update,dispose(){m.dispose();tex.dispose();textures.delete(tex);}};
  }
  function dispose(){Object.values(geo).forEach(g=>g.dispose());cache.forEach(m=>m.dispose());textures.forEach(t=>t.dispose());cache.clear();textures.clear();}
  return{part,mat,textSprite,dispose};
}

function makeBag(mk, color=0xc9a980) {
  const g=new THREE.Group();g.name='ถุงใส่สินค้าที่ส่งให้ลูกค้า';
  const {part:p}=mk;
  p(g,'box',color,0,.13,0,.27,.26,.20);
  p(g,'box',0xdcbc8e,0,.264,0,.27,.025,.20);
  p(g,'box',0xaa8c64,0,.278,0,.225,.008,.157);
  for(const z of [-.075,.075]) p(g,'arc',0xd0b587,0,.27,z,.083,.10,.065,0,0,0);
  return g;
}
function makeBasket(mk) {
  const g=new THREE.Group();g.name='ตะกร้าลูกค้าพร้อมสินค้าที่เลือก';
  const {part:p}=mk,green=0x659d86;
  p(g,'box',green,0,.02,0,.39,.045,.27);
  for(const x of [-.195,.195]) {
    p(g,'box',green,x,.125,0,.027,.21,.27);
    for(const z of [-.09,0,.09])p(g,'box',0x456e59,x+Math.sign(x)*.015,.13,z,.01,.118,.025);
  }
  for(const z of [-.135,.135]) {
    p(g,'box',green,0,.125,z,.39,.21,.027);
    for(let n=-2;n<=2;n++)p(g,'box',0x456e59,n*.062,.13,z+Math.sign(z)*.015,.025,.12,.01);
  }
  p(g,'arc',0x4a6b57,0,.23,0,.18,.18,.055);
  // A milk carton and a small snack bag reveal that the basket is not empty.
  p(g,'box',0xf4da9b,-.09,.19,-.02,.13,.24,.105);
  p(g,'tube',0x83bdd2,.08,.19,.015,.11,.25,.11);
  p(g,'tube',0xf4f2df,.08,.33,.015,.08,.04,.08);
  return g;
}
function makeCustomer(mk, name, index) {
  const root=new THREE.Group();root.name='ลูกค้ารอคิดเงิน · '+name;
  const {part:p}=mk;
  const i=wrap(index,CLOTHES.length), skin=SKINS[wrap(index,SKINS.length)], shirt=CLOTHES[i], hair=i===2?0x857366:0x45352d, cloth=i%2?0x505b66:0x746056;
  const rig=new THREE.Group();root.add(rig);
  const torso=new THREE.Group();torso.position.y=1.03;rig.add(torso);
  p(torso,'sphere',shirt,0,-.16,0,.23,.32,.152);
  p(torso,'tube',skin,0,.145,.01,.15,.15,.15);
  p(torso,'box',0xe5d9be,-.06,.055,.127,.065,.103,.027,0,0,.28);
  p(torso,'box',0xe5d9be,.06,.055,.127,.065,.103,.027,0,0,-.28);
  const head=new THREE.Group();head.position.set(0,.391,0);torso.add(head);
  p(head,'sphere',skin,0,0,0,.215,.230,.194);
  p(head,'sphere',hair,0,.112,-.055,.219,.139,.189);
  p(head,'sphere',hair,0,.165,.076,.193,.066,.126,0,0,.13);
  if(i%2){p(head,'sphere',hair,0,-.055,-.146,.15,.205,.079);p(head,'sphere',hair,0,-.012,-.215,.087,.079,.078);}
  for(const side of [-1,1]){
    p(head,'sphere',skin,side*.208,-.009,0,.035,.055,.035);
    p(head,'sphere',0x3b2924,side*.077,.015,.180,.020,.027,.018,0,0,0,true);
    p(head,'sphere',0xffefda,side*.077+.004,.024,.196,.006,.006,.005,0,0,0,true);
    const cheek=new THREE.Color(skin).lerp(new THREE.Color(0xce8173),.32).getHex();
    p(head,'sphere',cheek,side*.119,-.059,.173,.030,.018,.010);
    p(head,'sphere',hair,side*.082,.066,.176,.033,.006,.007,0,0,side*.14);
  }
  p(head,'sphere',skin,0,-.025,.190,.025,.025,.022);
  p(head,'arc',0x73483d,0,-.073,.179,.042,.023,.1,0,0,Math.PI);
  const legs=[],arms=[];
  for(const side of [-1,1]){
    const leg=new THREE.Group();leg.position.set(side*.104,.61,.004);rig.add(leg);legs.push(leg);
    p(leg,'taper',cloth,0,-.176,0,.176,.37,.182);
    p(leg,'tube',skin,0,-.408,0,.103,.12,.10);
    p(leg,'box',0x493f36,0,-.52,.056,.15,.093,.225);
    const arm=new THREE.Group();arm.position.set(side*.225,.028,.02);torso.add(arm);arms.push(arm);
    p(arm,'sphere',shirt,0,-.061,0,.073,.11,.075);
    p(arm,'tube',skin,0,-.205,0,.096,.25,.098);
    p(arm,'sphere',skin,0,-.344,.012,.056,.071,.052);
  }
  const basket=makeBasket(mk),carry=makeBag(mk);
  basket.position.set(.27,.58,.03);rig.add(basket);
  carry.position.set(.265,.45,.06);carry.visible=false;rig.add(carry);
  const label=mk.textSprite(root,name);
  return {root,rig,torso,head,legs,arms,basket,carry,label};
}

function makeProduct(mk,item,index) {
  const g=new THREE.Group();g.name=item?.name||'สินค้าของลูกค้า';
  const id=normalizedId(item), col=COLORS[id]??colorFallback[index%colorFallback.length];
  const drink=/water|soda|fizz|milk|juice|cha|roselle|coco/.test(id);
  const {part:p}=mk;
  if(drink && !/milk|juice|coco/.test(id)){
    const bottle=/water|cha|roselle/.test(id);
    p(g,'tube',col,0,.103,0,.115,.206,.115);
    p(g,'tube',0xf6eddb,0,.093,0,.12,.092,.12);
    p(g,'tube',bottle?0x537f83:0xc5c9c4,0,.217,0,bottle?.075:.105,.025,bottle?.075:.105);
  }else{
    const slender=/brush|mint/.test(id);
    const w=slender?.085:.145,h=slender?.239:.178,d=.092;
    p(g,'box',col,0,h/2,0,w,h,d);
    p(g,'box',0xf8e9ba,0,h*.49,d*.506,w*.78,h*.44,.004);
    p(g,'box',0x534f46,0,h*.53,d*.532,w*.52,.012,.004);
    p(g,'box',0xeedbb4,0,h*.85,0,w*.88,.018,d+.005);
  }
  // Tiny barcode on the near edge makes the scan position legible.
  for(let n=0;n<3;n++)p(g,'box',0x4a5145,(n-1)*.015,.044,.062,.006,.026,.004);
  return g;
}

function transferPose(obj,x,y,z,dt,speed=10){
  const w=1-Math.exp(-dt*speed);
  obj.position.x+=(x-obj.position.x)*w;
  obj.position.y+=(y-obj.position.y)*w;
  obj.position.z+=(z-obj.position.z)*w;
}
function makeCounter(mk,site,jobId) {
  const root=new THREE.Group();root.name='งานคิดเงิน V6 · '+jobId;
  const {part:p}=mk;
  const y=site.counter.y, [sx,sz]=site.scan;
  // Red bar over the existing scanner and a slight dark pad in Robinson, which
  // previously only had an information terminal.
  if(jobId==='robinson')p(root,'box',0x374845,sx,y+.025,sz,.29,.049,.20);
  const scanner=p(root,'box',0xff5045,sx,y+(jobId==='robinson'?.051:.086),sz,.23,.006,.013,0,0,0,true);scanner.name='แสงเครื่องสแกนบาร์โค้ด';scanner.visible=false;
  const bag=makeBag(mk);bag.position.set(site.bag[0],y+.006,site.bag[1]);bag.visible=false;root.add(bag);
  const cash=new THREE.Group();cash.name='เงินสดที่ลูกค้ายื่นให้';cash.position.set(site.tender[0],y+.012,site.tender[1]);root.add(cash);
  const change=new THREE.Group();change.name='เงินทอนที่จัดเตรียม';change.position.set(site.tender[0]-.10,y+.014,site.tender[1]+.02);root.add(change);
  const receipt=new THREE.Group();receipt.name='ใบเสร็จรายการขาย';receipt.position.set(site.receipt[0],y+.014,site.receipt[1]);root.add(receipt);
  const paperTone={1000:0xa89a76,500:0xb29acb,100:0xc98d87,50:0x7da9bd,20:0x91b79a};
  function setTender(group,value) {
    value=Math.max(0,Math.round(Number(value)||0));
    if(group.userData.amount===value)return;
    group.userData.amount=value;group.clear();
    let remain=value,n=0;
    for(const denomination of [1000,500,100,50,20,10,5,2,1]){
      const count=Math.floor(remain/denomination);
      remain-=count*denomination;
      for(let k=0;k<count&&n<8;k++,n++){
        if(denomination>=20){
          p(group,'box',paperTone[denomination],n*.011,n*.005,n*.010,.143,.004,.073,0,0,n*.10);
          p(group,'box',0xf2eacb,n*.011,n*.005+.003,n*.010,.046,.003,.039,0,0,n*.10);
        }else{
          const tone=denomination===10||denomination===2?0xc5ac6c:0xc4c9c2;
          p(group,'tube',tone,(n%3)*.034,.013+Math.floor(n/3)*.009,-.035+Math.floor(n/3)*.033,.036,.010,.036);
          if(denomination===10)p(group,'tube',0xc3c4af,(n%3)*.034,.019+Math.floor(n/3)*.009,-.035+Math.floor(n/3)*.033,.021,.003,.021);
        }
      }
    }
  }
  p(receipt,'box',0xf9f2da,0,.003,0,.085,.006,.19);
  for(let n=0;n<6;n++)p(receipt,'box',0x8b8a75,0,.007,-.075+n*.026,n===5?.045:.061,.002,.006);
  cash.visible=change.visible=receipt.visible=false;
  return {root,scanner,bag,cash,change,receipt,products:[],setTender};
}
function jobKey(state){return state?.id&&CASHIER_SITES_V6[state.id]?state.id+':'+(state.customerIndex??0):null;}
function stableOrderKey(order){return flattenedItems(order).map(i=>i.id+':'+i.price).join('|');}
function routeVisit(visit,dt) {
  const r=visit.customer.root;
  if(visit.mode==='depart') {
    if(visit.pathIndex<0)return false;
  }else if(visit.pathIndex>=visit.site.route.length) return false;
  const pt=visit.site.route[visit.pathIndex];
  const dx=pt[0]-r.position.x,dz=pt[1]-r.position.z,len=Math.hypot(dx,dz);
  const speed=visit.mode==='depart'?2.35:2.65,step=dt*speed;
  if(len<=Math.max(.025,step)){
    r.position.x=pt[0];r.position.z=pt[1];
    visit.pathIndex+=visit.mode==='depart'?-1:1;
    return true;
  }
  const yaw=Math.atan2(dx,dz),delta=Math.atan2(Math.sin(yaw-r.rotation.y),Math.cos(yaw-r.rotation.y));
  r.rotation.y+=delta*(1-Math.exp(-dt*12));
  r.position.x+=dx*step/len;r.position.z+=dz*step/len;
  return true;
}
function animateCustomer(visit,dt,moving,phase){
  const c=visit.customer;visit.time+=dt;
  const t=visit.time;
  const swing=moving?Math.sin(t*12)*.48:0;
  c.rig.position.y=moving?Math.abs(Math.sin(t*12))*.043:Math.sin(t*2.5)*.012;
  c.legs[0].rotation.x=swing;c.legs[1].rotation.x=-swing;
  c.arms[0].rotation.x=-swing*.65;
  c.arms[1].rotation.x=moving?-.31:phase==='cash'||phase==='change'||phase==='receipt'?-1.08:phase==='customer'?-.68:-.19;
  c.arms[1].rotation.z=phase==='cash'||phase==='change'?.12:0;
  c.head.rotation.z=moving?0:Math.sin(t*1.6)*.032;
  c.basket.position.y=.58+c.rig.position.y*.12;
  c.carry.position.y=.45+c.rig.position.y*.22;
}
const eventPhase = {
  customer:'ยื่นตะกร้าให้ครับ', scan:'สแกนสินค้า', bag:'รวมใส่ถุง', cash:'ชำระด้วยเงินสด',
  change:'รอเงินทอน', receipt:'ขอบคุณนะครับ'
};
function distance(s,p){
  const c=CASHIER_SITES_V6[s]?.counter;
  return c&&finite(p?.x)&&finite(p?.z)?Math.hypot(c.x-p.x,c.z-p.z):Infinity;
}

/**
 * Active-shift service presentation. This never changes money, item state or
 * job progress: the authoritative local V6 shift model owns every transaction.
 */
export function createCashierWorkV6({scene}={}) {
  if(!scene)throw new TypeError('Cashier scene is required');
  const mk=maker();
  let active=null,departing=[],lastEvent=null,servedKey=null;
  const mount=visit=>{if(visit.customer.root.parent!==scene)scene.add(visit.customer.root);};
  function destroyVisit(visit){if(!visit)return;visit.customer.root.removeFromParent();visit.counter?.root.removeFromParent();visit.customer.label?.dispose();visit.counter=null;}
  function start(state) {
    const site=CASHIER_SITES_V6[state.id], index=Number(state.customerIndex)||0;
    const name=String(state.customer?.name||['ลูกค้าคนแรก','ลูกค้าคนถัดไป'][index%2]);
    const customer=makeCustomer(mk,name,index),counter=makeCounter(mk,site,state.id);
    customer.root.position.set(site.route[0][0],site.floorY,site.route[0][1]);customer.root.rotation.y=0;
    const visit={key:jobKey(state),job:state.id,site,customer,counter,orderKey:'',pathIndex:1,mode:'approach',time:0,scanned:0,bagged:0,pulse:0,phase:'',handed:false,lastEvent:null};
    active=visit;mount(visit);scene.add(counter.root);return visit;
  }
  function depart(visit,served) {
    if(!visit||visit.mode==='depart')return;
    visit.mode='depart';visit.pathIndex=visit.site.route.length-2;
    // If the player left early, walk back from the last actually reached point.
    if(visit.pathIndex>=0){
      const here=visit.customer.root.position;
      let closest=0,min=Infinity;
      for(let i=0;i<visit.site.route.length;i++){const pt=visit.site.route[i],d=Math.hypot(here.x-pt[0],here.z-pt[1]);if(d<min){closest=i;min=d;}}
      visit.pathIndex=Math.max(0,closest-1);
    }
    visit.customer.basket.visible=!served;visit.customer.carry.visible=served;
    visit.customer.label?.update(served?'ขอบคุณนะครับ ♥':'ไว้มาใหม่นะ');
    visit.counter?.root.removeFromParent();
    visit.counter=null;
    departing.push(visit);
    if(departing.length>2)destroyVisit(departing.shift());
    if(active===visit)active=null;
  }
  function event(e) {
    if(!e||!CASHIER_SITES_V6[e.jobId])return;
    lastEvent=e;
    if(!active||active.job!==e.jobId)return;
    if(e.kind==='scan')active.pulse=.48;
    if(e.kind==='receipt'){active.handed=true;servedKey=active.key;depart(active,true);}
    if(e.kind==='cancel')depart(active,false);
  }
  function update(state,dt=0,player) {
    dt=clamp(Number(dt)||0,0,.14);
    const key=jobKey(state);
    if(active&&(!key||active.key!==key)){
      const served=active.handed||active.phase==='receipt'&&lastEvent?.kind==='receipt'||(key&&active.job===state.id);
      if(distance(active.job,player)<28)depart(active,!!served);else{destroyVisit(active);active=null;}
    }
    if(!key||servedKey&&servedKey!==key)servedKey=null;
    if(key&&servedKey!==key&&distance(state.id,player)<25&&!active)start(state);
    if(active&&distance(active.job,player)>28){destroyVisit(active);active=null;}
    for(let i=departing.length-1;i>=0;i--){
      const v=departing[i];
      if(distance(v.job,player)>28||!routeVisit(v,dt)){
        destroyVisit(v);departing.splice(i,1);continue;
      }
      animateCustomer(v,dt,true,'leave');
    }
    if(!active||!state||!key)return;
    const v=active,c=v.customer,ct=v.counter,site=v.site;
    const was=v.phase;v.phase=state.phase??'customer';
    const moving=routeVisit(v,dt);
    if(!moving){const d=Math.atan2(Math.sin(site.customerYaw-c.root.rotation.y),Math.cos(site.customerYaw-c.root.rotation.y));c.root.rotation.y+=d*(1-Math.exp(-dt*10));}
    c.basket.visible=moving||v.phase==='customer';c.carry.visible=false;
    if(v.phase!==was)c.label?.update(v.phase==='customer'?String(state.customer?.name||'ลูกค้า')+' · ชำระเงิน':v.phase==='cash'?'จ่าย '+(Number(state.order?.cash)||0)+' บาท':v.phase==='change'?'ทอน '+(Number(state.order?.change)||0)+' บาท':eventPhase[v.phase]||String(state.customer?.name||'ลูกค้า'));
    animateCustomer(v,dt,moving,v.phase);
    const items=flattenedItems(state.order),orderKey=stableOrderKey(state.order);
    if(orderKey!==v.orderKey){
      for(const obj of ct.products)obj.removeFromParent();
      ct.products=items.map((item,i)=>{
        const obj=makeProduct(mk,item,i),pt=site.incoming[i%site.incoming.length];
        obj.position.set(pt[0],site.counter.y+.004+Math.floor(i/4)*.19,pt[1]);ct.root.add(obj);return obj;
      });
      v.orderKey=orderKey;v.scanned=0;v.bagged=0;
    }
    const scanned=clamp(Math.floor(state.scannedCount??0),0,items.length);
    const bagged=clamp(Math.floor(state.baggedCount??0),0,items.length);
    if(scanned>v.scanned)v.pulse=.45;
    v.scanned=scanned;v.bagged=bagged;v.pulse=Math.max(0,v.pulse-dt);
    ct.scanner.visible=v.phase==='scan'&&(v.pulse>0||Number(state.actionProgress)>0);
    const showItems=!moving&&v.phase!=='customer'||v.phase!=='customer'&&scanned>0;
    for(let i=0;i<ct.products.length;i++){
      const obj=ct.products[i];
      const inBag=i<bagged;
      obj.visible=!!showItems&&!inBag;
      if(!obj.visible)continue;
      const scannedItem=i<scanned;
      const pts=scannedItem?site.outgoing:site.incoming;
      let pt=pts[i%pts.length],h=site.counter.y+.004+Math.floor(i/4)*.19;
      if(i===scanned-1&&v.pulse>.22){pt=site.scan;h+=.049;}
      transferPose(obj,pt[0],h,pt[1],dt,15);
      obj.rotation.y=THREE.MathUtils.lerp(obj.rotation.y,scannedItem?.3:0,Math.min(1,dt*7));
    }
    ct.bag.visible=['bag','cash','change','receipt'].includes(v.phase)||bagged>0;
    ct.setTender(ct.cash,state.order?.cash);ct.setTender(ct.change,state.order?.change);
    ct.cash.visible=['cash','change'].includes(v.phase);
    ct.change.visible=v.phase==='change'&&Number(state.order?.change)>0;
    ct.receipt.visible=v.phase==='receipt';
  }
  function dispose(){destroyVisit(active);for(const v of departing)destroyVisit(v);active=null;departing=[];mk.dispose();}
  return {update,event,dispose,get debug(){return {active:active?.key||null,customer:active?.customer.root||null,counter:active?.counter?.root||null,departing:departing.length};}};
}
