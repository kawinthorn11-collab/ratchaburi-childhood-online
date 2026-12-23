import * as THREE from '../vendor/three.module.min.js';

export const JOURNAL_STORAGE_KEY='ratchaburi.community.journal.v8';
const point=(id,title,icon,x,z,story)=>Object.freeze({id,title,icon,x,z,story});
export const POSTCARDS=Object.freeze([
  point('clock','หอนาฬิกาวันวาน','◷',4,8,'เริ่มต้นเช้าวันใหม่ที่หอนาฬิกากลางเมือง'),
  point('marble','ลูกแก้วในลานเมือง','◉',-11,8,'ลานโล่งที่ชวนให้นึกถึงการเล่นสมัยเด็ก'),
  point('pavilion','ศาลารับลม','⌂',-15,15,'แวะพักใต้ชายคา ฟังเสียงลมริมแม่น้ำ'),
  point('ice','หวานเย็นริมทาง','❋',-5,15,'ความทรงจำของหวานเย็นหลังเลิกเรียน'),
  point('jar','ลายโอ่งมังกร','♙',16,13,'มองลายโอ่งที่เป็นหนึ่งในภาพจำของราชบุรี'),
  point('gate','ประตูตลาดเก่า','⌑',31,9,'เดินเข้าสู่ย่านตลาดเก่าริมน้ำ'),
  point('market','ของฝากโคยกี๊','▧',53,10,'แวะสำรวจร้านค้าและขนมของชาวตลาด'),
  point('pier','แสงที่ท่าน้ำ','≈',62,19,'ดูสายน้ำแม่กลองจากริมท่าน้ำอย่างสงบ'),
  point('shophouse','ตึกแถววันวาน','▤',7,-30,'เดินชมแนวตึกแถวเก่าและร้านค้าริมถนน'),
  point('street','ถนนศรีสุริยวงศ์','↟',-8,-100,'ตามแนวถนนเมืองราชบุรีไปทางตลาดสนามหญ้า'),
  point('bicycle','กระดิ่งจักรยาน','◌',-8,-150,'ปั่นช้า ๆ แล้วสังเกตสิ่งเล็ก ๆ รอบเมือง'),
  point('snamya','เย็นที่สนามหญ้า','✿',-8,-240,'ความทรงจำของร้านอาหารและผู้คนยามเย็น')
]);
const byId=new Map(POSTCARDS.map(p=>[p.id,p]));
export const JOURNAL_ROUTES=Object.freeze([
  Object.freeze({id:'plaza',title:'เช้าสบายที่หอนาฬิกา',description:'เดินเล่น ลานเมือง ศาลา และริมแม่น้ำ',icon:'☀',tone:'ochre',ids:Object.freeze(['clock','marble','pavilion','ice'])}),
  Object.freeze({id:'river',title:'เยี่ยมตลาดริมแม่กลอง',description:'โอ่งมังกร ประตูตลาด โคยกี๊ และท่าน้ำ',icon:'≈',tone:'blue',ids:Object.freeze(['jar','gate','market','pier'])}),
  Object.freeze({id:'town',title:'สุขใจไปตลาดสนามหญ้า',description:'สำรวจถนนสายเมืองเก่า สามารถปั่นจักรยานได้',icon:'⌂',tone:'green',ids:Object.freeze(['shophouse','street','bicycle','snamya'])})
]);
const routesById=new Map(JOURNAL_ROUTES.map(r=>[r.id,r]));
export const RIDE_CHECKPOINTS=Object.freeze([
  point('start','จุดเริ่ม ถนนศรีสุริยวงศ์','⚑',0,-18,''),
  point('one','ผ่านช่วงถนนแรก','①',0,-65,''),point('two','กลางย่านตึกแถว','②',0,-115,''),
  point('three','ทางสู่ตลาด','③',0,-165,''),point('four','ใกล้สนามหญ้า','④',0,-215,''),
  point('finish','เส้นชัยตลาดสนามหญ้า','⚐',0,-238,'')
]);
export const CLEANUP_POINTS=Object.freeze([
  point('pavilion','ศาลารับลม','⌂',-15,15,''),point('riverside','ทางเดินริมน้ำ','≈',-6,18,''),
  point('dragon-bank','ริมลานโอ่ง','♙',15,18,''),point('red-gate','ทางเลียบตลาด','⌑',32,18,''),
  point('pier-bank','ริมท่าน้ำ','⚑',62,19,'')
]);
const cleanupById=new Map(CLEANUP_POINTS.map(p=>[p.id,p]));
export const STAMP_RADIUS=2.5;
export const CLEANUP_RADIUS=2;
export const RIDE_RADIUS=3;
const validPos=p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.z);
const dist=(a,b)=>validPos(a)&&validPos(b)?Math.hypot(a.x-b.x,a.z-b.z):Infinity;
const near=(a,b,r)=>dist(a,b)<=r;
const onFoot=p=>validPos(p)&&!p.bike&&!p.seated&&!p.riding_on;
const onBike=p=>validPos(p)&&!!p.bike&&!p.riding_on&&!p.seated;
const uniqueIds=(list,map)=>Array.isArray(list)?[...new Set(list.filter(id=>map.has(id)))]:[];
const timeLabel=ms=>Number.isFinite(ms)?(ms/1000).toFixed(1)+' วิ':'—';
const secondsNow=()=>typeof performance!=='undefined'?performance.now():Date.now();

function loadJournal(storage) {
  try {
    const parsed=JSON.parse(storage?.getItem(JOURNAL_STORAGE_KEY)||'{}')||{};
    return {stamps:new Set(uniqueIds(parsed.stamps,byId)),bestMs:Number.isFinite(parsed.bestMs)&&parsed.bestMs>=6000&&parsed.bestMs<=3600000?parsed.bestMs:null};
  } catch {return {stamps:new Set(),bestMs:null};}
}

export function createJournalModel({storage,now=secondsNow}={}) {
  const {stamps,bestMs:initialBest}=loadJournal(storage);
  let bestMs=initialBest, active=null, ride=null, offlineCleanup=new Set(), onlineCleanup=null;
  let pending=null, toastQueue=[];
  const emit=(text)=>toastQueue.push(text);
  const save=()=>{try{storage?.setItem(JOURNAL_STORAGE_KEY,JSON.stringify({stamps:[...stamps],bestMs}));}catch{}};
  const nextStamp=route=>route.ids.find(id=>!stamps.has(id));
  const routeProgress=route=>route.ids.filter(id=>stamps.has(id)).length;
  function startRoute(id) {
    const route=routesById.get(id);
    if(!route||!nextStamp(route))return false;
    active={kind:'route',id};ride=null;
    return true;
  }
  function startRide(){active={kind:'ride'};ride=null;return true;}
  function startCleanup(){active={kind:'cleanup'};ride=null;return true;}
  function stop(){active=null;ride=null;}
  function target(player,online=false){
    if(active?.kind==='route')return byId.get(nextStamp(routesById.get(active.id)))||null;
    if(active?.kind==='ride')return RIDE_CHECKPOINTS[ride?.index??0]||null;
    if(active?.kind==='cleanup'){
      if(online&&(!onlineCleanup||onlineCleanup.total>=onlineCleanup.goal))return null;
      let found=null,d=Infinity;
      const completed=online?onlineCleanup.mine:offlineCleanup;
      for(const p of CLEANUP_POINTS)if(!completed.has(p.id)){const nd=dist(p,player);if(nd<d){found=p;d=nd;}}
      return found;
    }
    return null;
  }
  function canAct(player,online=false){
    const p=target(player,online);
    if(!p)return false;
    if(active.kind==='route')return onFoot(player)&&near(player,p,STAMP_RADIUS);
    if(active.kind==='ride')return !ride&&onBike(player)&&near(player,p,RIDE_RADIUS);
    if(active.kind==='cleanup')return !pending&&onFoot(player)&&near(player,p,CLEANUP_RADIUS);
    return false;
  }
  function perform(player,online,sendAction){
    if(!canAct(player,online))return false;
    const p=target(player,online);
    if(active.kind==='route'){
      stamps.add(p.id);save();
      const route=routesById.get(active.id);
      if(nextStamp(route))emit('ประทับตรา '+p.title+' แล้ว · '+routeProgress(route)+'/4');
      else{emit('จบเส้นทาง '+route.title+' แล้ว! ได้ตราที่ระลึก');stop();}
      return true;
    }
    if(active.kind==='ride'){
      ride={index:1,started:now(),last:now(),previous:{x:player.x,z:player.z}};
      emit('เริ่มปั่น! ผ่านวงแหวนตามลำดับ');
      return true;
    }
    if(active.kind==='cleanup'){
      if(online){
        // Never award a speculative contribution. The server must acknowledge it.
        try{if(sendAction?.({kind:'cleanup',point:p.id})){pending={id:p.id,sent:now(),eventId:onlineCleanup.eventId};return true;}}catch{}
        emit('ยังส่งกิจกรรมไปยังเซิร์ฟเวอร์ไม่ได้ ลองใหม่อีกครั้ง');return false;
      }
      offlineCleanup.add(p.id);
      emit(offlineCleanup.size===CLEANUP_POINTS.length?'ฝึกเก็บขยะครบทุกจุดแล้ว (เฉพาะเครื่องนี้)':'เก็บขยะแล้ว · ฝึกเล่น '+offlineCleanup.size+'/5');
      if(offlineCleanup.size===CLEANUP_POINTS.length)stop();
      return true;
    }
    return false;
  }
  function update(player,online){
    if(pending&&(!online||now()-pending.sent>8000)){pending=null;emit(online?'ยังไม่ได้รับคำตอบจากเซิร์ฟเวอร์ ลองใหม่ได้':'ขาดการเชื่อมต่อ · ยังไม่ยืนยันผลงาน');}
    if(!online)onlineCleanup=null;
    if(!ride||active?.kind!=='ride')return;
    const t=now(),elapsed=t-ride.last;
    if(!onBike(player)||elapsed<0||elapsed>2500||dist(player,ride.previous)>(Math.max(0,elapsed)/1000)*30+2){
      ride=null;emit('พักการจับเวลา · กลับไปจุดเริ่มเพื่อปั่นใหม่');return;
    }
    ride.last=t;ride.previous={x:player.x,z:player.z};
    if(!near(player,RIDE_CHECKPOINTS[ride.index],RIDE_RADIUS))return;
    ride.index++;
    if(ride.index===RIDE_CHECKPOINTS.length){
      const duration=t-ride.started;
      if(duration>=6000&&duration<=3600000){
        const isBest=bestMs===null||duration<bestMs;
        if(isBest){bestMs=duration;save();}
        emit((isBest?'สถิติส่วนตัวใหม่! ':'ถึงเส้นชัยแล้ว! ')+timeLabel(duration));
      }
      stop();
    }
  }
  function onNetworkEvent(e){
    if(e?.kind!=='cleanup_state'&&e?.kind!=='cleanup_ack')return false;
    if(typeof e.eventId!=='string'||e.eventId.length>100||!Number.isInteger(e.total)||!Number.isInteger(e.goal)||e.goal<1||e.goal>500||e.total<0||e.total>e.goal||!Array.isArray(e.mine))return false;
    const mine=new Set(uniqueIds(e.mine,cleanupById));
    const changedRound=onlineCleanup&&onlineCleanup.eventId!==e.eventId;
    onlineCleanup={eventId:e.eventId,total:e.total,goal:e.goal,mine};
    if(changedRound)pending=null;
    if(pending&&mine.has(pending.id)){
      emit(e.total===e.goal?'ชุมชนช่วยกันเก็บขยะครบเป้าหมายแล้ว!':'ช่วยชุมชนแล้ว 1 จุด · '+e.total+'/'+e.goal);pending=null;
    }else if(e.kind==='cleanup_ack'&&pending&&(!e.point||e.point===pending.id)){
      if(!e.ok){emit(e.reason==='far'?'เข้าใกล้จุดเก็บขยะก่อนนะ':e.reason==='duplicate'?'จุดนี้คุณช่วยไปแล้ว':e.reason==='complete'?'ชุมชนทำเป้าหมายสำเร็จแล้ว':'ยังบันทึกผลงานไม่สำเร็จ ลองใหม่อีกครั้ง');}
      pending=null;
    }
    return true;
  }
  function getState(player,online=false){
    const collected=[...stamps];
    return {stamps:collected,stampCount:collected.length,routes:JOURNAL_ROUTES.map(r=>({id:r.id,count:routeProgress(r),complete:routeProgress(r)===r.ids.length})),
      bestMs,active:active?{...active}:null,target:target(player,online),canAct:canAct(player,online),
      ride:ride?{index:ride.index,ms:Math.max(0,now()-ride.started)}:null,
      cleanup:online?onlineCleanup&&{eventId:onlineCleanup.eventId,total:onlineCleanup.total,goal:onlineCleanup.goal,mine:[...onlineCleanup.mine],pending:pending?.id||null}:({total:offlineCleanup.size,goal:CLEANUP_POINTS.length,mine:[...offlineCleanup],pending:null}),
      badges:{collector:collected.length===POSTCARDS.length,cyclist:bestMs!==null}};
  }
  return {startRoute,startRide,startCleanup,stop,target,perform,update,onNetworkEvent,getState,drainToasts:()=>{const q=toastQueue;toastQueue=[];return q;}};
}

function el(tag,cls,text){
  const node=document.createElement(tag);
  if(cls)node.className=cls;
  if(text!==undefined)node.textContent=text;
  return node;
}
function button(cls,text,action){
  const b=el('button',cls,text);b.type='button';b.addEventListener('click',action);return b;
}
function addText(parent,tag,cls,text){const node=el(tag,cls,text);parent.append(node);return node;}
function statusText(online,cleanup){return online ? (cleanup?'กิจกรรมรวมผู้เล่น · รอบ 20 นาที':'กำลังขอสถานะจากเซิร์ฟเวอร์…'):'โหมดฝึกคนเดียว · ไม่ส่งผลงานออนไลน์';}
function compass(p,t){
  if(!validPos(p)||!validPos(t))return '—';
  const dx=t.x-p.x,dz=t.z-p.z;
  if(Math.hypot(dx,dz)<1)return 'ถึงจุดหมายแล้ว';
  const a=Math.atan2(dx,-dz),names=['เหนือ','ตะวันออกเฉียงเหนือ','ตะวันออก','ตะวันออกเฉียงใต้','ใต้','ตะวันตกเฉียงใต้','ตะวันตก','ตะวันตกเฉียงเหนือ'];
  const i=(Math.round(a/(Math.PI/4))+8)%8;
  return names[i];
}

export function createCommunityV8({scene,getPlayer,getOnline=()=>false,getNearbyPeers=()=>[],sendAction,onToast=()=>{},storage,canOpen=()=>true,onOpen=()=>{}}={}){
  if(!scene||typeof getPlayer!=='function')throw new TypeError('Community requires a scene and player getter');
  const journal=createJournalModel({storage});
  const root=el('section','v8-journal-root');
  root.setAttribute('aria-label','กิจกรรมชุมชน');
  document.querySelector('#game-root').append(root);
  const menu=document.querySelector('#game-menu'),menuPanel=menu?.querySelector('.cozy-menu-panel');
  const entry=button('classic-icon-btn v8-journal-entry','สมุดตราเมือง',()=>open());
  if(menuPanel)menuPanel.prepend(entry);else root.append(entry);
  entry.setAttribute('aria-label','เปิดสมุดตราเมืองและกิจกรรมชุมชน');
  const tracker=el('aside','v8-tracker');tracker.hidden=true;root.append(tracker);
  const trackerHead=el('div','v8-tracker-head');tracker.append(trackerHead);
  const trackerTitle=addText(trackerHead,'strong','v8-track-title','');
  trackerHead.append(button('v8-x','×',()=>{journal.stop();refresh(true);}));
  const trackerText=addText(tracker,'div','v8-track-detail','');
  const actionBtn=button('v8-primary v8-activity-action','ประทับตรา',()=>{journal.perform(getPlayer(),getOnline(),sendAction);flushToasts();refresh(true);});
  tracker.append(actionBtn);actionBtn.hidden=true;
  const map=el('div','v8-map');tracker.append(map);
  const mapArrow=addText(map,'span','v8-map-arrow','↑');
  const mapText=addText(map,'span','v8-map-label','');

  const dialog=el('dialog','v8-journal-dialog');dialog.setAttribute('aria-labelledby','v8-journal-title');root.append(dialog);
  const head=el('header','v8-header');dialog.append(head);
  const headCopy=el('div','v8-heading');head.append(headCopy);
  addText(headCopy,'div','v8-kicker','วันวานริมแม่กลอง · ราชบุรี');
  const title=addText(headCopy,'h2','','สมุดตราเมือง');title.id='v8-journal-title';
  const summary=addText(headCopy,'p','v8-summary','');
  head.append(button('v8-close','ปิด',()=>close()));
  const tabs=el('nav','v8-tabs');tabs.setAttribute('aria-label','หน้าสมุด');dialog.append(tabs);
  const panel=el('main','v8-panel');dialog.append(panel);
  addText(dialog,'footer','v8-note','ตราและสถิติส่วนตัวบันทึกในเบราว์เซอร์นี้เท่านั้น · ไม่ใช่เงินหรือไอเทมแลกเปลี่ยน');
  let tab='routes',activeRouteKey='',lastPanelSig='',lastMapSig='',lastTrackerSig='',lastPeerSig='',lastStatusRequest=0,onlineWas=false,invite=null,party=[],peerNotice='';
  const tabDefs=[['routes','เส้นทาง'],['collection','ของสะสม'],['cleanup','ช่วยชุมชน'],['party','เพื่อนในห้อง']];
  const tabButtons=[];
  for(const [id,label] of tabDefs){
    const b=button('v8-tab',label,()=>{tab=id;lastPanelSig='';refresh(true);});
    tabs.append(b);tabButtons.push([id,b]);
  }
  const inviteBubble=el('aside','v8-invite');inviteBubble.hidden=true;root.append(inviteBubble);
  const invText=addText(inviteBubble,'p','','');
  const invButtons=el('div','v8-invite-actions');inviteBubble.append(invButtons);
  const accept=button('v8-primary','รับคำชวน',()=>replyInvite(true));
  const decline=button('v8-secondary','ปฏิเสธ',()=>replyInvite(false));
  invButtons.append(accept,decline);

  const markerGeometry=new THREE.RingGeometry(1.16,1.35,32);
  const markerMaterial=new THREE.MeshBasicMaterial({color:0x82b39d,side:THREE.DoubleSide,transparent:true,opacity:.92,depthWrite:false});
  const marker=new THREE.Group();marker.name='CommunityV8 active waypoint';marker.visible=false;
  const ring=new THREE.Mesh(markerGeometry,markerMaterial);ring.rotation.x=-Math.PI/2;ring.position.y=.17;marker.add(ring);
  const pinGeometry=new THREE.OctahedronGeometry(.3);
  const pinMaterial=new THREE.MeshBasicMaterial({color:0xecc788});
  const pin=new THREE.Mesh(pinGeometry,pinMaterial);pin.position.y=.78;marker.add(pin);
  // A tiny visible bottle and flattened paper at the active cleanup point.
  const litter=new THREE.Group();litter.visible=false;
  const bottleGeo=new THREE.CylinderGeometry(.09,.12,.32,7),paperGeo=new THREE.BoxGeometry(.27,.035,.19);
  const litterMat=new THREE.MeshBasicMaterial({color:0xb4d0bd}),paperMat=new THREE.MeshBasicMaterial({color:0xf0e2bc});
  const bottle=new THREE.Mesh(bottleGeo,litterMat);bottle.position.set(-.16,.24,0);bottle.rotation.z=1.38;
  const paper=new THREE.Mesh(paperGeo,paperMat);paper.position.set(.16,.14,.2);paper.rotation.y=.3;
  litter.add(bottle,paper);marker.add(litter);
  scene.add(marker);

  function open(nextTab){
    if(!canOpen())return;
    if(nextTab)tab=nextTab;
    if(menu)menu.open=false;
    refresh(true);
    if(!dialog.open){onOpen();if(typeof dialog.showModal==='function')dialog.showModal();else dialog.setAttribute('open','');}
    requestStatus();
  }
  function close(){
    if(dialog.open){if(typeof dialog.close==='function')dialog.close();else dialog.removeAttribute('open');}
    document.activeElement?.blur?.();
  }
  dialog.addEventListener('cancel',e=>{e.preventDefault();close();});
  function safeSend(a){
    try{return getOnline()&&sendAction?.(a)===true;}catch{return false;}
  }
  function requestStatus(){if(getOnline()){safeSend({kind:'status'});lastStatusRequest=secondsNow();}}
  function replyInvite(yes){
    if(!invite)return;
    if(!safeSend({kind:yes?'invite_accept':'invite_decline',target:invite.from}))onToast('ไม่ได้เชื่อมต่อ จึงส่งคำตอบไม่สำเร็จ');
    invite=null;inviteBubble.hidden=true;lastPanelSig='';refresh(true);
  }
  function flushToasts(){for(const msg of journal.drainToasts())onToast(msg);}
  function choose(kind,id){
    if(kind==='route')journal.startRoute(id);
    if(kind==='ride')journal.startRide();
    if(kind==='cleanup'){journal.startCleanup();requestStatus();}
    close();refresh(true);
  }
  function routeCard(r,s){
    const card=el('article','v8-route v8-tone-'+r.tone);
    const icon=addText(card,'span','v8-route-icon',r.icon);icon.setAttribute('aria-hidden','true');
    const copy=el('div','v8-route-copy');card.append(copy);
    addText(copy,'h3','',r.title);addText(copy,'p','',r.description);
    const current=s.routes.find(x=>x.id===r.id);
    const labels=el('div','v8-stampdots');copy.append(labels);
    for(const id of r.ids){const p=byId.get(id),dot=addText(labels,'span',s.stamps.includes(id)?'is-found':'',p.icon);dot.title=p.title;}
    addText(labels,'span','v8-count',current.count+'/4');
    const b=button('v8-primary',current.complete?'ครบแล้ว':s.active?.id===r.id?'กำลังไป':'เริ่มเดิน',()=>choose('route',r.id));
    b.disabled=current.complete;card.append(b);return card;
  }
  function renderRoutes(s){
    addText(panel,'p','v8-intro','เลือกหนึ่งเส้นทาง เดินเข้าใกล้สัญลักษณ์ในเมือง แล้วกดประทับตรา');
    for(const r of JOURNAL_ROUTES)panel.append(routeCard(r,s));
    const rideCard=el('article','v8-route v8-tone-rose');
    addText(rideCard,'span','v8-route-icon','⚑');
    const copy=el('div','v8-route-copy');rideCard.append(copy);
    addText(copy,'h3','','ปั่นสั้นสู่สนามหญ้า');
    addText(copy,'p','','220 ม. · ผ่าน 6 จุด (รวมเริ่ม/เส้นชัย) · สถิติส่วนตัว '+timeLabel(s.bestMs));
    rideCard.append(button('v8-primary','ไปจุดเริ่ม',()=>choose('ride')));panel.append(rideCard);
  }
  function renderCollection(s){
    addText(panel,'p','v8-intro','สะสมตราท้องถิ่น '+s.stampCount+'/'+POSTCARDS.length+' แบบ · เก็บได้ฟรี ไม่มีการสุ่ม');
    const grid=el('div','v8-collection-grid');panel.append(grid);
    for(const p of POSTCARDS){const found=s.stamps.includes(p.id);
      const item=el('article','v8-card-stamp'+(found?' is-found':''));
      const icon=addText(item,'span','v8-big-stamp',found?p.icon:'?');icon.setAttribute('aria-hidden','true');
      addText(item,'strong','',p.title);addText(item,'small','',found?p.story:'ยังไม่พบ · ดูเส้นทางในสมุด');
      grid.append(item);
    }
    const badges=el('section','v8-badges');panel.append(badges);
    addText(badges,'h3','','ตราที่ระลึก');
    addText(badges,'p','',s.badges.collector?'✓ นักเก็บความทรงจำ · ครบ 12 ตรา':'○ นักเก็บความทรงจำ · ครบ 12 ตราเพื่อปลดล็อก');
    addText(badges,'p','',s.badges.cyclist?'✓ นักปั่นริมแม่กลอง · ดีที่สุด '+timeLabel(s.bestMs):'○ นักปั่นริมแม่กลอง · ถึงเส้นชัยครั้งแรก');
  }
  function renderCleanup(s,online){
    const c=s.cleanup;
    addText(panel,'p','v8-intro',statusText(online,c));
    const event=el('article','v8-event');panel.append(event);
    addText(event,'span','v8-event-mark','≈');
    addText(event,'h3','','ช่วยกันดูแลริมแม่กลอง');
    addText(event,'p','','เดินไปยังจุดริมน้ำ แล้วเก็บขยะในพื้นที่ที่กำหนด ไม่มีเงินรางวัล');
    const progress=el('progress','v8-progress');progress.max=c?.goal||10;progress.value=c?.total||0;
    progress.setAttribute('aria-label','ความคืบหน้ากิจกรรม');event.append(progress);
    addText(event,'p','v8-event-count',c?(online?'ชุมชนรวม ':'ฝึกเก็บ ')+c.total+'/'+c.goal+' จุด · คุณ '+c.mine.length+'/5 จุด':'ยังไม่ทราบความคืบหน้า');
    const action=button('v8-primary',online?'ร่วมดูแลริมน้ำ':'ฝึกเก็บขยะคนเดียว',()=>choose('cleanup'));
    action.disabled=!c||c.total>=c.goal||c.mine.length>=CLEANUP_POINTS.length;event.append(action);
    if(c&&c.total===c.goal)addText(event,'p','v8-done','✓ เป้าหมายสำเร็จแล้ว'+(online?' · รอรอบถัดไป':' · ผลฝึกในครั้งนี้'));
    if(online&&c&&c.mine.length===CLEANUP_POINTS.length&&c.total<c.goal)addText(event,'p','v8-done','✓ คุณช่วยครบแล้ว · ชวนเพื่อนมาช่วยต่อได้');
    const list=el('ul','v8-clean-points');panel.append(list);
    for(const p of CLEANUP_POINTS)addText(list,'li','',((c?.mine||[]).includes(p.id)?'✓ ':'○ ')+p.title);
  }
  function peers(){
    if(!getOnline())return [];
    const self=getPlayer();
    const list=getNearbyPeers()||[];
    return list.filter(x=>Number.isSafeInteger(x.id)&&x.id>0&&(!validPos(x)||dist(x,self)<=40)).slice(0,12);
  }
  function renderParty(online,visiblePeers){
    addText(panel,'p','v8-intro',online?'ชวนผู้เล่นใกล้ ๆ เข้ากลุ่มชั่วคราวในห้องเดียวกัน ต้องตอบรับก่อน':'ไม่มีผู้เล่นออนไลน์ให้ชวนในโหมดนี้');
    if(party.length){const box=el('article','v8-party');panel.append(box);
      addText(box,'h3','','กลุ่มเดินเล่น · '+party.length+' คน');
      for(const member of party)addText(box,'p','',member.name||'เพื่อนร่วมกลุ่ม');
      box.append(button('v8-secondary','ออกจากกลุ่ม',()=>{if(!safeSend({kind:'party_leave'}))onToast('ออกจากกลุ่มไม่สำเร็จ');}));
    }
    if(invite&&online){const box=el('article','v8-party');panel.append(box);
      addText(box,'h3','',invite.name+' ชวนคุณเดินเล่น');
      const row=el('div','v8-invite-actions');box.append(row);
      row.append(button('v8-primary','รับคำชวน',()=>replyInvite(true)),button('v8-secondary','ปฏิเสธ',()=>replyInvite(false)));
    }
    if(peerNotice)addText(panel,'p','v8-peer-notice',peerNotice);
    if(online&&!visiblePeers.length)addText(panel,'p','v8-empty','ยังไม่มีเพื่อนอยู่ใกล้ ๆ ลองเดินไปลานหอนาฬิกา');
    for(const peer of visiblePeers){
      const row=el('article','v8-peer-row');panel.append(row);
      addText(row,'span','v8-peer-avatar','☺');addText(row,'strong','',peer.name||'เพื่อนในเมือง');
      if(party.some(m=>m.id===peer.id)){addText(row,'span','v8-done','อยู่ในกลุ่ม');continue;}
      row.append(button('v8-primary','ชวน',()=>{if(safeSend({kind:'invite',target:peer.id})){peerNotice='ส่งคำชวนแล้ว · รอการตอบรับ';}else peerNotice='ส่งคำชวนไม่สำเร็จ';lastPanelSig='';refresh(true);}));
    }
    addText(panel,'p','v8-note','กลุ่มนี้อยู่เฉพาะเซสชันปัจจุบัน ไม่ใช่ระบบเพื่อนที่บันทึกบัญชีถาวร');
  }
  function refresh(force=false){
    const player=getPlayer(),online=getOnline(),s=journal.getState(player,online),p=s.target;
    const routeKey=s.active?.kind;
    const entryText='สมุดตราเมือง '+s.stampCount+'/12';if(entry.textContent!==entryText)entry.textContent=entryText;
    tracker.hidden=!s.active;
    if(s.active){
      const d=p?dist(player,p):null,c=s.cleanup;
      let titleText='',detail='',act='',mapLabel='';
      if(routeKey==='route'){
        const r=routesById.get(s.active.id);
        titleText=r.title;detail='ตรา '+(s.routes.find(x=>x.id===r.id)?.count||0)+'/4 · '+(p?.title||'จบเส้นทาง');
        act='ประทับตรา '+(p?.title||'');
      }else if(routeKey==='ride'){
        titleText=s.ride?'ปั่น '+(s.ride.index-1)+'/5 · '+timeLabel(s.ride.ms):'ปั่นสั้นสู่สนามหญ้า';
        detail=p?(s.ride?'จุดถัดไป ':'เริ่มเมื่อขี่จักรยานถึง ') + p.title:'';
        act='เริ่มจับเวลา';
      }else{
        titleText=online?'ดูแลริมแม่กลอง':'ฝึกเก็บขยะคนเดียว';
        detail=c?('รวม '+c.total+'/'+c.goal+' · คุณ '+c.mine.length+'/5'+(p?' · '+p.title:' · ครบจุดแล้ว')):'รอสถานะเซิร์ฟเวอร์';
        act=c?.pending?'กำลังบันทึก…':'เก็บขยะ '+(p?.title||'');
      }
      if(p){mapLabel=(s.canAct?'ถึงจุดแล้ว':Math.round(d)+' ม. · '+compass(player,p));if(!s.canAct&&d<=3&&routeKey!=='ride')mapLabel='ลงจักรยานและเข้าใกล้จุด';}
      const sig=JSON.stringify([titleText,detail,act,s.canAct,mapLabel]);
      if(sig!==lastTrackerSig){
        trackerTitle.textContent=titleText;trackerText.textContent=detail;actionBtn.textContent=act;actionBtn.hidden=!s.canAct;
        mapText.textContent=mapLabel;map.hidden=!p;lastTrackerSig=sig;
      }
      if(p){const angle=Math.atan2(p.x-player.x,-(p.z-player.z));const mapSig=Math.round(angle*180/Math.PI);
        if(mapSig!==lastMapSig){mapArrow.style.transform='rotate('+mapSig+'deg)';lastMapSig=mapSig;}}
    }
    const markerKey=p?routeKey+':'+p.id:'';
    if(markerKey!==activeRouteKey){
      activeRouteKey=markerKey;
      if(p){marker.position.set(p.x,0,p.z);markerMaterial.color.set(routeKey==='ride'?0xf1cd67:routeKey==='cleanup'?0x9cc9a5:0x82b39d);litter.visible=routeKey==='cleanup';pin.visible=routeKey!=='cleanup';
      pinMaterial.color.set(routeKey==='cleanup'?0x92cda6:0xecc788);}
    }
    marker.visible=!!p&&dist(player,p)<220;
    if(dialog.open||force){
      for(const [id,b] of tabButtons){b.classList.toggle('active',id===tab);b.setAttribute('aria-pressed',String(id===tab));if(id==='party')b.textContent=invite?'เพื่อน · 1 คำชวน':'เพื่อนในห้อง';}
      summary.textContent=s.stampCount+'/12 ตรา · สถิติปั่น '+timeLabel(s.bestMs);
      const visiblePeers=tab==='party'?peers():[];
      const panelSig=JSON.stringify([tab,s.stamps,s.bestMs,s.active?.kind,s.active?.id,s.cleanup,online,party,invite,peerNotice,visiblePeers.map(p=>[p.id,p.name])]);
      if(force||panelSig!==lastPanelSig){
        lastPanelSig=panelSig;panel.replaceChildren();
        if(tab==='routes')renderRoutes(s);else if(tab==='collection')renderCollection(s);else if(tab==='cleanup')renderCleanup(s,online);else renderParty(online,visiblePeers);
      }
    }
    const iSig=JSON.stringify([invite,online,dialog.open]);
    if(iSig!==lastPeerSig){inviteBubble.hidden=!online||!invite||dialog.open;invText.textContent=invite?invite.name+' ชวนคุณเข้ากลุ่ม':'';lastPeerSig=iSig;}
  }
  let timer=0;
  function update(dt=0){
    const online=getOnline();
    if(online&&!onlineWas){requestStatus();lastPanelSig='';}
    if(!online&&onlineWas){invite=null;party=[];peerNotice='';lastPanelSig='';}
    if(invite&&secondsNow()>invite.expires){invite=null;lastPanelSig='';}
    onlineWas=online;
    journal.update(getPlayer(),online);flushToasts();
    timer+=Math.max(0,Math.min(.25,Number(dt)||0));
    if(timer>=.20){timer=0;refresh();
      // A status refresh after idle keeps session-only events from displaying stale rounds.
      if(online&&secondsNow()-lastStatusRequest>30000)requestStatus();
    }
  }
  function onNetworkEvent(evt){
    if(!evt||typeof evt!=='object')return;
    if(journal.onNetworkEvent(evt)){flushToasts();refresh(true);return;}
    if(evt.kind==='invite'&&Number.isSafeInteger(evt.from)&&evt.from>0&&typeof evt.name==='string'){
      invite={from:evt.from,name:evt.name.slice(0,40),expires:secondsNow()+60000};peerNotice='';onToast('ได้รับคำชวนจากเพื่อน · ดูในสมุดตราเมือง');refresh(true);
    }else if(evt.kind==='invite_result'){
      if(evt.ok){peerNotice=evt.reason==='sent'?'ส่งคำชวนแล้ว · รอการตอบรับ':'อัปเดตกลุ่มเดินเล่นแล้ว';}
      else{peerNotice='คำชวนไม่สำเร็จหรือถูกปฏิเสธ';}
      refresh(true);
    }else if(evt.kind==='party_state'&&Array.isArray(evt.members)){
      party=evt.members.filter(m=>m&&Number.isSafeInteger(m.id)&&m.id>0&&typeof m.name==='string').slice(0,8).map(m=>({id:m.id,name:m.name.slice(0,40)}));
      if(party.length)invite=null;peerNotice='';refresh(true);
    }
  }
  function dispose(){close();root.remove();entry.remove();scene.remove(marker);markerGeometry.dispose();markerMaterial.dispose();pinGeometry.dispose();pinMaterial.dispose();bottleGeo.dispose();paperGeo.dispose();litterMat.dispose();paperMat.dispose();}
  return {update,onNetworkEvent,getState:()=>({...journal.getState(getPlayer(),getOnline()),party:[...party],invite:invite?{...invite}:null}),close,open,dispose,get isOpen(){return !!dialog.open;}};
}
