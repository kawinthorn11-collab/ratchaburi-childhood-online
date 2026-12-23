// Service shifts use actual orders, ticket/meal state, item ledgers and verified
// actions. Every monetary amount here is fictional game baht, never real money.
const DEFAULT_DURATION=45;
const DEFAULT_WAGE=4338; // satang; matches V5 wallet contract
const P=(x,z)=>({x,z});
const at=(p,s,r=1.3)=>p&&s&&Number.isFinite(p.x)&&Number.isFinite(p.z)&&Math.hypot(p.x-s.x,p.z-s.z)<=r&&Math.abs(p.y||0)<1.9;
const copy=x=>JSON.parse(JSON.stringify(x));
const cookMenu=[
  {id:'basil',name:'ข้าวกะเพราไข่ดาว',label:'ข้าวกะเพราไข่ดาว',price:45},
  {id:'friedrice',name:'ข้าวผัดหมู',label:'ข้าวผัดหมู',price:45},
  {id:'omelet',name:'ข้าวไข่เจียว',label:'ข้าวไข่เจียว',price:35},
];
const shopMenu=[
  {id:'pond-water',name:'น้ำดื่มใสใจ',price:9},
  {id:'banana-chip',name:'กล้วยกรอบ',price:19},
  {id:'mali-milk',name:'นมสดมะลิ',price:18},
  {id:'rice-crunch',name:'ข้าวแต๋น',price:22},
  {id:'cha-yen',name:'ชาเย็นร่มไม้',price:25},
  {id:'soap',name:'สบู่ใบมะกรูด',price:19},
];
const mallMenu=[
  {id:'notebook',name:'สมุดปกแดง',price:18},
  {id:'water',name:'น้ำดื่ม',price:12},
  {id:'tea',name:'ชาใบหอม',price:32},
  {id:'towel',name:'ผ้าเช็ดหน้า',price:35},
  {id:'soap',name:'สบู่',price:25},
  {id:'milk',name:'นมสด',price:22},
];
const people=['คุณป้าเดือน','น้องดา','คุณลุงชัย','พี่อ้อย','คุณน้าแก้ว','น้องฝน'];
const amount=n=>Number(n).toLocaleString('th-TH')+' บาท';
const choice=(id,label)=>({id,label});
const menuChoice=menu=>menu.map(d=>choice(d.id,d.name));
const pick=(arr,n)=>arr[((n%arr.length)+arr.length)%arr.length];
const driver=p=>p?.bike===true&&!p.riding_on;
const point=(phase,label,point,options)=>({phase,label,...point,...options});

export function buildJobDefinitionsV6(legacy){
  // Original job positions remain useful for navigation. The food vendor actually
  // has a griddle and a counter at the positions below, and service occurs there.
  return legacy.map(j=>({
    ...j,start:j.id==='skewers'?P(42,13.2):P(j.steps[0].x,j.steps[0].z),
    servicePoints:({
      restaurant:{table:P(37.64,-8.23),counter:P(39.5,-7.3),sink:P(37.1,-6.05)},
      skewers:{customer:P(42,13.2),grill:P(44.4,14.42),pack:P(43.3,14.42)},
      grocery:{counter:P(-36.55,-135.05)},
      robinson:{counter:P(5.45,-1187.97)},
      delivery:{pickup:P(11.6,4.6),check:P(25,10),handoff:P(53,9)},
      cleaning:{collect:P(48,19.4),sort:P(52,19.8),sweep:P(57,19.5)},
    })[j.id]
  }));
}
function basketFor(menu,n){
  return [pick(menu,n),pick(menu,n+2),pick(menu,n+4)].map(item=>({...item,qty:1}));
}
function orderFor(job,n){
  if(job.id==='restaurant'){
    const d=pick(cookMenu,n);
    return {label:d.name,id:d.id,name:d.name,qty:1,price:d.price,items:[{...d,qty:1}],total:d.price,table:'โต๊ะไม้ 1'};
  }
  if(job.id==='skewers'){
    const qty=2+n%3,total=qty*5;
    return {label:'ลูกชิ้นปิ้ง '+qty+' ไม้',id:'meatball',name:'ลูกชิ้นปิ้ง',qty,price:5,total,cash:20,change:20-total,items:[{id:'meatball',name:'ลูกชิ้นปิ้ง',qty,price:5}]};
  }
  if(job.id==='grocery'||job.id==='robinson'){
    const items=basketFor(job.id==='grocery'?shopMenu:mallMenu,n),total=items.reduce((sum,item)=>sum+item.price*item.qty,0);
    const cash=[50,100,200,500].find(x=>x>total)||500;
    return {label:'ตะกร้าลูกค้า '+items.length+' ชิ้น',items,total,cash,change:cash-total,scannedTotal:0};
  }
  if(job.id==='delivery')return {label:'พัสดุผ้าฝ้าย',recipient:pick(['ป้าสาย','ลุงสมชาย','น้าอ้อย'],n),code:pick(['R17','M24','K63'],n),items:[{id:'parcel',name:'กล่องพัสดุผ้าฝ้าย'}]};
  return {label:'ทำความสะอาดทางเดิน',items:[{id:'bottle',name:'ขวดพลาสติก',category:'recycle'},{id:'leaf',name:'ใบไม้',category:'organic'},{id:'wrapper',name:'ซองพลาสติก',category:'general'}]};
}
function customerFor(job,n,order){
  const loc=({
    restaurant:{x:36.51,z:-9,seatRot:0,table:'โต๊ะไม้ 1'},
    skewers:P(42.2,12.8),grocery:P(-36.4,-135.92),robinson:P(6.75,-1187.73),
    delivery:P(53,9.9),cleaning:P(57,19.5)
  })[job.id];
  return {name:job.id==='delivery'?order.recipient:pick(people,n),...loc,orderLabel:order.label};
}
const addMoneyChoices=n=>[n+5,n,n-5>=0?n-5:n+10].sort((a,b)=>a-b).map(v=>choice('amount:'+v,amount(v)));
const recipeLabel={
  basil:'ผัดหมูกับพริกกระเทียม ใส่ใบกะเพรา ทอดไข่ดาว',
  friedrice:'ผัดข้าวกับไข่ หมูและต้นหอม',
  omelet:'ตีไข่ ปรุงรส เทลงกระทะให้ฟู',
};
const acceptedMessage={
  order:'จดออเดอร์ถูกต้องแล้ว',ticket:'ส่งใบสั่งให้แม่ครัวแล้ว',cook:'อาหารสุกพร้อมเสิร์ฟ',collect:'หยิบของเรียบร้อย',serve:'เสิร์ฟถูกโต๊ะและถูกเมนู',eat:'ลูกค้ารับประทานเสร็จแล้ว',clear:'เก็บจานใช้แล้ว',wash:'ล้างจานสะอาด',rack:'คว่ำจานเข้าชั้นแล้ว',
  grill:'ลูกชิ้นสุกทั่วถึง',pack:'จัดชุดพร้อมน้ำจิ้ม',handoff:'ส่งของให้ผู้รับถูกคน',cash:'รับเงินจากลูกค้าแล้ว',change:'ทอนเงินถูกต้อง',total:'ยืนยันยอดซื้อเรียบร้อย',customer:'รับตะกร้าและทักทายลูกค้า',scan:'สแกนสินค้าสำเร็จ',bag:'ใส่ถุงแล้ว',receipt:'ออกใบเสร็จและส่งสินค้าแล้ว',pickup:'ตรวจฉลากและรับพัสดุแล้ว',check:'ตรวจเลขเส้นทางแล้ว',sort:'แยกขยะถูกถัง',sweep:'กวาดทางเดินเรียบร้อย',
};
function phasesFor(s){
  const {job,order,customer}=s, loc=job.servicePoints;
  switch(job.id){
    case 'restaurant':return [
      point('order','ฟังลูกค้าและจดออเดอร์',loc.table,{detail:customer.name+' พูดว่า “ขอ'+order.label+' หนึ่งจานค่ะ/ครับ”',choices:menuChoice(cookMenu),correct:order.id}),
      point('ticket','ส่งใบสั่งให้แม่ครัว',loc.counter,{detail:'ใบสั่งโต๊ะ 1: '+order.label+' ×1',choices:[choice('ticket','ส่งใบสั่งโต๊ะ 1 ให้แม่ครัว')],correct:'ticket'}),
      point('cook','ช่วยแม่ครัวเตรียมอาหาร',loc.counter,{detail:'เลือกวิธีทำตามใบสั่ง แล้วรอให้ผัดหรือทอดสุก',choices: cookMenu.map(x=>choice(x.id,recipeLabel[x.id])), correct:order.id,timed:4.5,progressLabel:'กำลังปรุงอาหารในกระทะ…'}),
      point('collect','รับจานอาหารจากแม่ครัว',loc.counter,{detail:'แม่ครัวส่ง '+order.label+' มาให้ หยิบตามใบสั่ง',choices:menuChoice(cookMenu),correct:order.id}),
      point('serve','ยกอาหารไปส่งให้ลูกค้า',loc.table,{detail:'ลูกค้ารออาหารที่โต๊ะ 1 • บนถาดมี '+order.label,choices:[choice('table1','เสิร์ฟโต๊ะไม้ 1'),choice('table2','ส่งโต๊ะอื่น')],correct:'table1'}),
      point('wait-eat','รอลูกค้าทานอาหารให้เสร็จ',loc.table,{automatic:4.5,detail:'ลูกค้ากำลังทานอาหาร กรุณาอย่าเพิ่งเก็บจาน'}),
      point('clear','เก็บจานที่ลูกค้าทานเสร็จ',loc.table,{detail:'จานใช้แล้ววางอยู่บนโต๊ะ ลองกล่าวขอบคุณลูกค้าก่อนเก็บ',choices:[choice('clear','ขอบคุณค่ะ/ครับ แล้วเก็บจาน')],correct:'clear'}),
      point('wash','ล้างจานที่อ่างน้ำ',loc.sink,{detail:'เปิดน้ำ ถูคราบอาหารด้วยฟองน้ำและล้างออก',choices:[choice('wash','เปิดน้ำและฟอกจาน'),choice('skip','วางจานเปื้อนกลับเข้าชั้น')],correct:'wash',timed:4.5,progressLabel:'กำลังขัดและล้างจาน…'}),
      point('rack','เก็บภาชนะสะอาดเข้าชั้น',loc.sink,{detail:'ภาชนะล้างสะอาดแล้ว คว่ำให้สะเด็ดน้ำ',choices:[choice('rack','คว่ำจานไว้บนชั้นพัก')],correct:'rack'})
    ];
    case 'skewers':return [
      point('order','รับออเดอร์ลูกชิ้นปิ้ง',loc.customer,{detail:customer.name+' สั่งลูกชิ้น '+order.qty+' ไม้ พร้อมน้ำจิ้ม',choices:[2,3,4].map(n=>choice('qty:'+n,n+' ไม้')),correct:'qty:'+order.qty}),
      point('grill','ปิ้งลูกชิ้นตามจำนวนที่สั่ง',loc.grill,{detail:'กลับไม้บนเตาถ่านจนสุกทั่ว',choices:[choice('grill','กลับไม้ '+order.qty+' ไม้บนเตา'),choice('raw','ยกออกทั้งที่ยังไม่สุก')],correct:'grill',timed:4.5,progressLabel:'กลับไม้และปิ้งลูกชิ้น…'}),
      point('pack','จัดลูกชิ้นใส่ถุง',loc.pack,{detail:'ลูกค้าขอน้ำจิ้มด้วย',choices:[choice('pack','ใส่ถุง '+order.qty+' ไม้และน้ำจิ้ม'),choice('wrong','ใส่ถุงหนึ่งไม้ ไม่ใส่น้ำจิ้ม')],correct:'pack'}),
      point('handoff','ส่งถุงลูกชิ้นให้ลูกค้า',loc.customer,{detail:'ส่งให้ '+customer.name+' ที่หน้าเตา',choices:[choice('handoff','ส่งลูกชิ้นให้ '+customer.name)],correct:'handoff'}),
      point('cash','รับเงินจากลูกค้า',loc.customer,{detail:'ราคา '+amount(order.total)+' ลูกค้ายื่น '+amount(order.cash),choices:[choice('cash:'+order.cash,'รับแบงก์ '+amount(order.cash)),choice('cash:50','รับแบงก์ 50 บาท')],correct:'cash:'+order.cash}),
      point('change','ทอนเงินลูกค้า',loc.customer,{detail:amount(order.cash)+' − '+amount(order.total)+' = ?',choices:addMoneyChoices(order.change),correct:'amount:'+order.change})
    ];
    case 'grocery':
    case 'robinson': {
      const p=loc.counter;
      return [
        point('customer','รับตะกร้าจากลูกค้า',p,{detail:customer.name+' นำ '+order.items.length+' รายการมาที่เคาน์เตอร์ “คิดเงินด้วยค่ะ/ครับ”',choices:[choice('customer','รับตะกร้าและกล่าวสวัสดี')],correct:'customer'}),
        ...order.items.map((item,i)=>point('scan','สแกนบาร์โค้ดสินค้า '+(i+1)+'/'+order.items.length,p,{detail:'สินค้าอยู่หน้าเครื่องสแกน: '+item.name+' • '+amount(item.price),choices:[...order.items.map(x=>choice('scan:'+x.id,'สแกน '+x.name))],correct:'scan:'+item.id,item})),
        ...order.items.map((item,i)=>point('bag','ใส่ถุงสินค้า '+(i+1)+'/'+order.items.length,p,{detail:'หยิบ '+item.name+' ที่สแกนแล้วลงถุง',choices:order.items.map(x=>choice('bag:'+x.id,'ใส่ถุง '+x.name)),correct:'bag:'+item.id,item})),
        point('total','ยืนยันยอดซื้อจากเครื่องคิดเงิน',p,{detail:'รวมราคาสินค้าทั้งตะกร้าแล้วแจ้งยอดให้ '+customer.name,choices:addMoneyChoices(order.total),correct:'amount:'+order.total}),
        point('cash','รับธนบัตรจากลูกค้า',p,{detail:customer.name+' ยื่นธนบัตร '+amount(order.cash)+' รับเงินตามธนบัตรที่เห็น',choices:[...new Set([50,100,200,500])].map(v=>choice('cash:'+v,'รับเงิน '+amount(v))),correct:'cash:'+order.cash}),
        point('change','คำนวณและทอนเงิน',p,{detail:'รับเงิน '+amount(order.cash)+' − ยอด '+amount(order.total)+' = ?',choices:addMoneyChoices(order.change),correct:'amount:'+order.change}),
        point('receipt','พิมพ์ใบเสร็จและส่งถุง',p,{detail:'ยอด '+amount(order.total)+' • เงินรับ '+amount(order.cash)+' • เงินทอน '+amount(order.change),choices:[choice('receipt','ออกใบเสร็จ ส่งถุงและกล่าวขอบคุณ')],correct:'receipt'})
      ];
    }
    case 'delivery':return [
      point('pickup','รับพัสดุและตรวจฉลาก',loc.pickup,{detail:'กล่องจ่าหน้าถึง '+order.recipient+' รหัส '+order.code,choices:['R17','M24','K63'].map(c=>choice('code:'+c,'รับพัสดุรหัส '+c)),correct:'code:'+order.code}),
      point('check','ปั่นผ่านจุดตรวจเส้นทาง',loc.check,{detail:'ตรวจรหัสบนกล่อง '+order.code+' ก่อนส่งต่อ',rides:9,choices:['R17','M24','K63'].map(c=>choice('code:'+c,'ตรวจรหัส '+c)),correct:'code:'+order.code}),
      point('handoff','ส่งพัสดุให้ผู้รับปลายทาง',loc.handoff,{detail:'ตรวจชื่อบนกล่องก่อนมอบพัสดุ',rides:15,choices:['ป้าสาย','ลุงสมชาย','น้าอ้อย'].map(c=>choice(c,'ส่งให้ '+c)),correct:order.recipient}),
      point('receipt','ลงบันทึกส่งของสำเร็จ',loc.handoff,{detail:order.recipient+' รับกล่องรหัส '+order.code+' แล้ว',choices:[choice('receipt','ให้ผู้รับเซ็นรับพัสดุ')],correct:'receipt'})
    ];
    case 'cleaning':return [
      ...order.items.map((item,i)=>point('collect','หยิบขยะ '+(i+1)+'/'+order.items.length,loc.collect,{detail:'พบ '+item.name+' บนทางเดินริมแม่กลอง',choices:order.items.map(x=>choice('pick:'+x.id,'หยิบ '+x.name)),correct:'pick:'+item.id,item})),
      ...order.items.map((item,i)=>point('sort','แยกขยะ '+(i+1)+'/'+order.items.length,loc.sort,{detail:'เลือกถังให้เหมาะกับ '+item.name,choices:[choice('recycle','ถังรีไซเคิล'),choice('organic','ถังขยะเปียก'),choice('general','ถังขยะทั่วไป')],correct:item.category,item})),
      point('sweep','กวาดทางเดินและลาน',loc.sweep,{detail:'ถือไม้กวาดกวาดเศษฝุ่นจนสะอาด',choices:[choice('sweep','เริ่มกวาดทางเดิน')],correct:'sweep',timed:4.5,progressLabel:'กำลังกวาดพื้น…'})
    ];
    default:return [];
  }
}
export function createJobShiftV6({jobs,duration=DEFAULT_DURATION,wage=DEFAULT_WAGE,earn=()=>{},notify=()=>{},task=()=>{},onServiceEvent=()=>{}}={}){
  duration=Number.isFinite(duration)&&duration>0?duration:DEFAULT_DURATION;
  let active=null,last=null,serial=0,lastReceipt=null,cached=null;
  const invalidate=()=>{cached=null;};
  function beginCycle(s){
    invalidate();
    s.customerIndex=serial++;s.order=orderFor(s.job,s.customerIndex);s.customer=customerFor(s.job,s.customerIndex,s.order);
    s.steps=phasesFor(s);s.index=0;s.carried=null;s.scanned=[];s.bagged=[];s.received=0;s.changeGiven=0;s.collectCount=0;s.placedCount=0;s.ridden=0;s.timed=null;s.autoElapsed=0;s.waiting=false;
    last=null;
  }
  const stepOf=()=>active?.steps[active.index];
  function getState(){
    if(!active)return null;
    if(cached)return cached;
    const s=active,step=stepOf();
    const current=step?{...step,choices:step.choices?.map(x=>({...x}))??[],action:step.phase}:null;
    if(current)delete current.correct;
    return cached=copy({id:s.job.id,jobId:s.job.id,title:s.job.title,index:s.index,total:s.steps.length,completed:s.index,completedOrders:s.completedOrders,step:current,
      phase:step?.phase??'waiting',customer:s.customer,customerIndex:s.customerIndex,order:s.order,items:s.order.items,carried:s.carried,
      scannedCount:s.scanned.length,baggedCount:s.bagged.length,collectCount:s.collectCount,placedCount:s.placedCount,
      received:s.received,changeGiven:s.changeGiven,receipt:s.receipt??null,actionProgress:s.timed?s.timed.elapsed/s.timed.seconds:step?.automatic?s.autoElapsed/step.automatic:0,
      actionRunning:!!s.timed,waiting:s.waiting,elapsed:s.elapsed,remaining:Math.max(0,duration-s.elapsed),ridden:s.ridden,awaitingTime:!step});
  }
  function emit(kind,phase,p,previous){
    const state=getState(),source=previous||state;
    if(!source)return;
    onServiceEvent({jobId:source.id,phase:phase??source.phase,kind,customer:source.customer,order:source.order,items:source.order.items,total:source.order.total,cash:source.order.cash,change:source.order.change,step:source.step,progress:source.actionProgress,player:p?{x:p.x,z:p.z,y:p.y,bike:p.bike}:null,state});
  }
  function start(id,p){
    const job=jobs.find(j=>j.id===id);
    if(!job||active||!at(p,job.start,2.45))return false;
    active={job,elapsed:0,away:0,completedOrders:0,receipt:null};
    beginCycle(active);notify('เริ่มกะ: '+job.title+' • รับลูกค้าและทำงานตามรายการ');emit('start',null,p);
    return true;
  }
  function finish(reason,p){
    const old=getState();active=null;last=null;invalidate();
    if(reason==='complete'){earn(wage);notify('จบกะ '+old.title+' ได้ '+(wage/100).toFixed(2)+' บาทในเกม');}
    else notify('ออกจากกะแล้ว รอบนี้ไม่ได้ค่าจ้าง');
    emit(reason,null,p,old);
    return true;
  }
  const quit=()=>active?finish('cancel',null):false;
  function payIfReady(p){return active?.waiting&&active.elapsed>=duration?finish('complete',p):false;}
  function applyPhase(s,step){
    switch(step.phase){
      case 'order':s.carried=s.job.id==='restaurant'?'ticket':null;break;
      case 'ticket':s.carried=null;break;
      case 'collect':
        if(s.job.id==='restaurant')s.carried='meal';
        else {s.collectCount++;s.carried='trashbag';}
        break;
      case 'serve':s.carried=null;break;
      case 'clear':s.carried='dishes';break;
      case 'wash':s.carried='clean-dishes';break;
      case 'rack':s.carried=null;break;
      case 'pack':s.carried='skewer';break;
      case 'pickup':s.carried='parcel';break;
      case 'handoff':s.carried=null;break;
      case 'scan':
        s.scanned.push(step.item.id);
        s.order.scannedTotal=(s.order.scannedTotal||0)+step.item.price;break;
      case 'bag':s.bagged.push(step.item.id);break;
      case 'cash':s.received=s.order.cash;break;
      case 'change':s.changeGiven=s.order.change;break;
      case 'sort':s.placedCount++;if(s.placedCount===s.order.items.length)s.carried=null;break;
      case 'receipt':
        s.receipt={...copy(s.order),customer:s.customer.name,received:s.received,returned:s.changeGiven};
        lastReceipt=copy(s.receipt);break;
    }
  }
  function advance(step,p){
    if(!active||step!==stepOf())return false;
    const s=active,before=getState(),kind=step.phase==='wait-eat'?'eat':step.phase;
    applyPhase(s,step);
    invalidate();
    s.index++;s.ridden=0;s.timed=null;s.autoElapsed=0;last=null;
    if(!stepOf()){s.completedOrders++;s.waiting=true;}
    notify(acceptedMessage[kind]||'ทำรายการสำเร็จ');
    emit(kind,step.phase,p,before);
    task({jobId:s.job.id,phase:step.phase,kind,stepIndex:s.index-1,label:step.label,completed:s.index,total:s.steps.length});
    payIfReady(p);
    return true;
  }
  function perform(id,p){
    if(!active)return {ok:false,message:'ยังไม่ได้เริ่มกะ'};
    if(active.waiting){
      if(id!=='next-customer'||!at(p,active.job.start,3)&&!at(p,active.customer,3))return {ok:false,message:'กลับไปจุดเริ่มงานเพื่อรับรอบถัดไป'};
      beginCycle(active);emit('start',null,p);return {ok:true};
    }
    const step=stepOf();
    if(!step||step.automatic||active.timed)return {ok:false,message:'รอให้รายการนี้เสร็จก่อน'};
    if(!at(p,step,1.36))return {ok:false,message:'เดินเข้าใกล้ลูกค้าหรืออุปกรณ์ก่อน'};
    if(step.rides&&(!driver(p)||active.ridden+0.001<step.rides))return {ok:false,message:'ปั่นจักรยานให้ครบระยะก่อนส่งของ'};
    if(id!==step.correct)return {ok:false,message:'ยังไม่ตรงรายการ ลองอ่านออเดอร์หรือคิดเงินอีกครั้ง'};
    if(step.timed){active.timed={elapsed:0,seconds:step.timed};invalidate();emit(step.phase+'-start',step.phase,p);return {ok:true,running:true};}
    return {ok:advance(step,p)};
  }
  function update(dt,p){
    if(!active)return;
    invalidate();
    const delta=Number.isFinite(dt)&&dt>0?dt:0;
    const points=[active.job.start,...Object.values(active.job.servicePoints),active.customer];
    const xs=points.map(v=>v.x),zs=points.map(v=>v.z),margin=active.job.id==='delivery'?15:8;
    const inZone=p&&p.x>=Math.min(...xs)-margin&&p.x<=Math.max(...xs)+margin&&p.z>=Math.min(...zs)-margin&&p.z<=Math.max(...zs)+margin;
    if(!inZone){if(active.away===0)notify('ออกจากพื้นที่งานแล้ว · กลับภายใน 10 วินาที');active.away+=delta;last=null;if(active.away>=10)finish('cancel',p);return;}
    active.away=0;
    const step=stepOf();
    active.elapsed=Math.min(duration,active.elapsed+delta);
    if(step?.rides&&driver(p)){
      if(last&&delta>0){const dist=Math.hypot(p.x-last.x,p.z-last.z);if(dist<=Math.max(.8,Math.min(2.6,delta*22)))active.ridden+=dist;}
      last={x:p.x,z:p.z};
    }else last=null;
    if(active.timed&&at(p,step,1.36)){
      active.timed.elapsed=Math.min(active.timed.seconds,active.timed.elapsed+delta);
      if(active.timed.elapsed>=active.timed.seconds){advance(step,p);return;}
    }
    if(step?.automatic){
      active.autoElapsed=Math.min(step.automatic,active.autoElapsed+delta);
      if(active.autoElapsed>=step.automatic){advance(step,p);return;}
    }
    payIfReady(p);
  }
  function promptAt(p){
    if(!active){const job=jobs.find(j=>at(p,j.start,2.2));return job?'เริ่มงาน: '+job.title:'';}
    const step=stepOf();
    if(active.waiting)return '';
    if(!step||!at(p,step,1.36)||step.automatic||active.timed)return '';
    if(step.rides&&(!driver(p)||active.ridden+0.001<step.rides))return 'ปั่นจักรยานให้ครบระยะก่อนส่ง';
    return step.label;
  }
  function interact(p){
    if(!active){const j=jobs.find(x=>at(p,x.start,2.2));return j&&start(j.id,p)?'started':false;}
    const step=stepOf();
    if(!step||!at(p,step,1.36)||step.automatic||active.timed)return false;
    if(step.rides&&(!driver(p)||active.ridden+0.001<step.rides)){notify('ต้องปั่นจักรยานมาถึงจุดส่งก่อน');return 'notice';}
    return 'action';
  }
  return {start,quit,interact,perform,update,getState,promptAt,lastReceipt:()=>lastReceipt?copy(lastReceipt):null};
}
