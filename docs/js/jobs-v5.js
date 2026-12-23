import * as THREE from '../vendor/three.module.min.js';
import { buildJobDefinitionsV6, createJobShiftV6 } from './service-jobs-v6.js';

const station = (label,x,z,rides=0) => Object.freeze({label,x,z,rides});
export const JOBS_V5 = Object.freeze([
  {id:'restaurant',title:'ผู้ช่วยร้านอาหาร',where:'ครัวป้าแจ่ม · ตลาดเก่าโคยกี๊',color:0xc74638,steps:[
    station('รับรายการที่หน้าเคาน์เตอร์',39.50,-7.30),station('เสิร์ฟบะหมี่ที่โต๊ะ',37.64,-8.23),station('เก็บชามที่จุดคืนภาชนะ',38,-4.6)]},
  {id:'skewers',title:'ผู้ช่วยร้านลูกชิ้นปิ้ง',where:'ทางเข้าตลาดเก่าโคยกี๊',color:0xb76b2e,steps:[
    station('กลับไม้ลูกชิ้นที่หน้าเตา',34,7),station('จัดชุดลูกชิ้นและน้ำจิ้ม',38,8),station('ส่งห่อให้ลูกค้า',42,11.8)]},
  {id:'grocery',title:'ผู้ช่วยร้านโชห่วย',where:'ร้านชุมชน ร่มไม้ · ซอยร่มไม้',color:0x427866,steps:[
    station('รับลังสินค้าที่จุดส่งของ',-33.4,-131.2),station('จัดของขึ้นชั้น',-34.85,-139.6),station('คิดเงินที่จุดรับลูกค้า',-36.55,-135.05)]},
  {id:'delivery',title:'ส่งของด้วยจักรยาน',where:'รับที่ลานหอนาฬิกา ส่งที่ตลาดโคยกี๊',color:0x4068a3,steps:[
    station('รับพัสดุที่ลานหอนาฬิกา',11.6,4.6),station('ปั่นถึงจุดตรวจหน้าตลาด',25,10,9),station('ปั่นส่งพัสดุจุดหมาย',53,9,15)]},
  {id:'cleaning',title:'ดูแลความสะอาดริมน้ำ',where:'ทางเดินริมแม่น้ำแม่กลอง',color:0x2f7e83,steps:[
    station('เก็บขยะที่ริมทางเดิน',48,19.4),station('แยกขยะที่จุดพักถุง',52,19.8),station('กวาดทางเดินก่อนถึงท่าน้ำ',57,19.5)]},
  {id:'robinson',title:'พาร์ตไทม์โรบินสัน',where:'โถงบริการในโรบินสัน · ทางเข้าใต้หลังคา',color:0x78518f,steps:[
    station('รับกล่องสินค้าที่จุดรับของ',-5.9,-1191.55),station('จัดของขึ้นชั้นในโถง',0,-1190.32),station('ช่วยบริการลูกค้าที่เคาน์เตอร์',5.45,-1187.97)]},
].map(job=>Object.freeze({...job,steps:Object.freeze(job.steps)})));

const near = (p,s,r) => !!p && Number.isFinite(p.x) && Number.isFinite(p.z) && Math.hypot(p.x-s.x,p.z-s.z)<=r && (!Number.isFinite(p.y) || Math.abs(p.y)<2.2);
const taskRadius = job => job.id==='restaurant' ? .94 : 1.42;
const MIN_DURATION = 45;
export const JOB_WAGE_V5 = 4338;
const isDriver = p => p?.bike === true && !p.riding_on;

export function createJobShiftV5({ jobs=JOBS_V5, duration=MIN_DURATION, wage=JOB_WAGE_V5, earn=()=>{}, notify=()=>{}, task=()=>{} }={}) {
  duration = Number.isFinite(duration) && duration > 0 ? duration : MIN_DURATION;
  let active=null, last=null;
  const stepOf = () => active?.job.steps[active.index];
  function start(id,p) {
    const job=jobs.find(j=>j.id===id);
    if(!job || active || !near(p,job.steps[0],2.45))return false;
    active={job,index:0,elapsed:0,ridden:0,away:0};
    last=null;
    notify('เริ่มกะ: '+job.title);
    return true;
  }
  function quit() {
    if(!active)return false;
    active=null;last=null;
    notify('ออกจากกะแล้ว รอบนี้ไม่ได้ค่าจ้าง');
    return true;
  }
  function payIfReady() {
    if(!active || stepOf() || active.elapsed < duration)return false;
    const job=active.job;
    // Clear the shift before calling out, preventing payout replay/reentrancy.
    active=null;last=null;
    earn(wage);
    notify('จบกะ '+job.title+' ได้ '+(wage/100).toFixed(2)+' บาทในเกม');
    return true;
  }
  function update(dt,p) {
    if(!active)return;
    const delta=Number.isFinite(dt)&&dt>0?dt:0;
    const points=active.job.steps;
    const xs=points.map(v=>v.x),zs=points.map(v=>v.z);
    const margin=active.job.id==='delivery'?15:8;
    const inZone=p&&p.x>=Math.min(...xs)-margin&&p.x<=Math.max(...xs)+margin&&p.z>=Math.min(...zs)-margin&&p.z<=Math.max(...zs)+margin;
    if(!inZone){
      if(active.away===0)notify('ออกจากพื้นที่งานแล้ว · หยุดนับเวลา กลับภายใน 10 วินาที');
      active.away+=delta;last=null;
      if(active.away>=10){active=null;notify('ออกจากกะกลางคัน รอบนี้ไม่ได้ค่าจ้าง');}
      return;
    }
    active.away=0;
    const target=stepOf();
    if(target) {
      if(isDriver(p) && Number.isFinite(p.x) && Number.isFinite(p.z)) {
        if(target.rides && last && delta>0) {
          const ridden=Math.hypot(p.x-last.x,p.z-last.z);
          if(ridden<=Math.max(0.8,Math.min(2.6,delta*22)))active.ridden+=ridden;
        }
        last={x:p.x,z:p.z};
      } else last=null;
    }
    active.elapsed=Math.min(duration,active.elapsed+delta);
    payIfReady();
  }
  function interact(p) {
    if(!active) {
      const job=jobs.find(j=>near(p,j.steps[0],2.2));
      return !!job&&start(job.id,p);
    }
    const step=stepOf();
    if(!step || !near(p,step,taskRadius(active.job)))return false;
    if(step.rides && (!isDriver(p)||active.ridden+0.001<step.rides)) {
      notify('ต้องปั่นจักรยานมาถึงจุดส่งก่อน');
      return true;
    }
    const job=active.job, done=active.index+1;
    active.index=done;active.ridden=0;last=null;
    task({jobId:job.id,stepIndex:done-1,label:step.label,completed:done,total:job.steps.length});
    payIfReady();
    return true;
  }
  function getState() {
    if(!active)return null;
    const {job,index,elapsed,ridden}=active;
    return {id:job.id,title:job.title,index,total:job.steps.length,step:stepOf()||null,
      elapsed,remaining:Math.max(0,duration-elapsed),ridden,awaitingTime:index===job.steps.length};
  }
  function promptAt(p) {
    if(active) {
      const s=stepOf();
      if(!s||!near(p,s,taskRadius(active.job)))return '';
      if(s.rides&&(!isDriver(p)||active.ridden+0.001<s.rides))return 'ปั่นจักรยานให้ครบระยะก่อนส่ง';
      return s.label;
    }
    const job=jobs.find(j=>near(p,j.steps[0],2.2));
    return job?'เริ่มงาน: '+job.title:'';
  }
  return {start,quit,interact,update,getState,promptAt};
}

function badge(scene,x,z,label,color) {
  const group=new THREE.Group();
  group.name='V5 งาน: '+label;group.position.set(x,.20,z);
  const mat=new THREE.MeshBasicMaterial({color,transparent:true,opacity:.82,side:THREE.DoubleSide,depthWrite:false});
  const ring=new THREE.Mesh(new THREE.RingGeometry(.46,.54,24),mat);ring.rotation.x=-Math.PI/2;
  const canvas=document.createElement('canvas');canvas.width=512;canvas.height=132;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#14232a';ctx.fillRect(0,10,512,109);
  ctx.fillStyle='#f9e2af';ctx.fillRect(20,103,472,8);
  ctx.fillStyle='#fff8df';ctx.font='bold 37px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(label,256,61,470);
  const tex=new THREE.CanvasTexture(canvas);tex.colorSpace=THREE.SRGBColorSpace;
  const spr=new THREE.Sprite(new THREE.SpriteMaterial({map:tex,depthWrite:false}));
  spr.position.y=2.05;spr.scale.set(2.15,.56,1);group.userData.label=spr;
  group.add(ring,spr);scene.add(group);return group;
}
const money = x => (x/100).toFixed(2);

// The public controller name is kept so V5 saves/other gameplay modules do not
// need migrating; the live controller now exclusively runs service-work V6.
export function createJobsV5({scene,world,store,life,onNotice=()=>{},onOpen=()=>{},onClose=()=>{},onTask=()=>{},onServiceEvent=()=>{},onServiceState=()=>{},duration=MIN_DURATION,wage=JOB_WAGE_V5}={}) {
  for(const id of ['jobs-v5-hud','jobs-v5-list','jobs-v6-task','jobs-v6-style'])document.getElementById(id)?.remove();
  const jobs=buildJobDefinitionsV6(JOBS_V5);
  const el=(tag,cls,text)=>{const node=document.createElement(tag);if(cls)node.className=cls;if(text!=null)node.textContent=text;return node;};
  const button=(text,cls='work-button')=>{const b=el('button',cls,text);b.type='button';return b;};
  const style=el('style');style.id='jobs-v6-style';style.textContent=`
  .work-dialog{width:min(91vw,35rem);max-height:min(88dvh,35rem);overflow:auto;color:#35483d;background:#fff8e9;border:1px solid #d0be94;border-radius:18px;padding:14px 16px;box-shadow:0 12px 45px #182d3255;font:600 14px/1.45 system-ui;margin:auto}
  .work-dialog::backdrop{background:rgba(28,45,40,.25)}
  #jobs-v6-task{position:fixed;inset:auto auto auto 12px;top:50%;transform:translateY(-50%);margin:0;width:min(390px,43vw);max-height:82dvh}
  #jobs-v6-task::backdrop{background:rgba(28,45,40,.12)}
  @media(orientation:portrait){#jobs-v6-task{inset:auto 8px 115px;transform:none;width:auto;max-height:62dvh}.work-hud{top:132px!important;width:min(68vw,240px)!important}}
  .work-dialog h2{font-size:20px;color:#415f46;margin:0 0 4px;font-weight:800}
  .work-dialog p{margin:4px 0 9px}
  .work-kicker{font-size:12px;letter-spacing:.02em;color:#887649}
  .work-head{display:flex;align-items:flex-start;justify-content:space-between;gap:8px;margin-bottom:8px}
  .work-button{font:700 13px/1.35 system-ui;color:#30493d;background:#e3ecd7;border:1px solid #b2cba0;min-height:40px;border-radius:12px;padding:7px 12px;margin:2px 0;cursor:pointer;text-align:left}
  .work-button:hover,.work-button:focus-visible{background:#d4e8c6;outline:2px solid #91b374;outline-offset:1px}
  .work-button.secondary{background:#f9efcf;border-color:#d3c196;color:#73572c}
  .work-button:disabled{opacity:.55;cursor:default}
  .work-list,.work-choices{display:grid;grid-template-columns:1fr;gap:4px}
  .work-choices{grid-template-columns:repeat(2,minmax(0,1fr))}
  .work-receipt{background:#fffdf7;border:1px dashed #bcaa83;padding:7px 10px;border-radius:10px;font-size:13px;margin:6px 0;white-space:pre-wrap}
  .work-feedback{font-size:12px;color:#985638;min-height:1.2em;margin:3px 0}
  .work-meter{height:11px;accent-color:#769c70;width:100%;display:block}
  .work-hud{position:fixed;top:max(68px,env(safe-area-inset-top));right:max(10px,env(safe-area-inset-right));width:min(38vw,255px);z-index:12;padding:8px 10px;border:1px solid #becba2;background:#fff7e8ed;color:#3d5548;border-radius:14px;font:600 12px/1.3 system-ui;box-shadow:0 4px 10px #2b44232a}
  .work-hud[hidden],.work-meter[hidden],.work-button[hidden]{display:none!important}
  .work-hud strong{color:#486843;font-weight:800}
  .work-hud button{font-size:11px;min-height:30px;margin:4px 4px 0 0;padding:4px 7px}
  @media(max-height:490px) and (orientation:landscape){.work-dialog{width:min(76vw,35rem);max-height:88dvh;padding:9px 13px;font-size:12px}.work-dialog h2{font-size:17px}.work-dialog .work-button{min-height:36px;font-size:12px}.work-list{grid-template-columns:repeat(2,minmax(0,1fr))}.work-hud{width:min(31vw,225px);font-size:11px;top:max(53px,env(safe-area-inset-top));padding:5px 7px}.work-hud button{min-height:29px}}
  `;document.head.append(style);
  const dialog=el('dialog','work-dialog');dialog.id='jobs-v5-list';dialog.setAttribute('aria-labelledby','jobs-v5-heading');
  const head=el('div','work-head'),title=el('h2',null,'งานในราชบุรี');title.id='jobs-v5-heading';
  const closeButton=button('ปิดรายการงาน','work-button secondary');head.append(title,closeButton);
  const note=el('p',null,'รับลูกค้าและทำงานให้ครบกะ '+duration+' วินาที • ค่าจ้าง '+money(wage)+' บาทในเกม ไม่ใช่เงินจริง');
  const list=el('div','work-list');list.setAttribute('role','list');
  dialog.append(head,note,list);document.body.append(dialog);
  const actionDialog=el('dialog','work-dialog');actionDialog.id='jobs-v6-task';actionDialog.setAttribute('aria-labelledby','jobs-v6-task-title');
  const actionHead=el('div','work-head'),titleBox=el('div'),kicker=el('div','work-kicker'),taskTitle=el('h2');taskTitle.id='jobs-v6-task-title';
  titleBox.append(kicker,taskTitle);
  const actionClose=button('กลับไปเดิน','work-button secondary');
  actionHead.append(titleBox,actionClose);
  const details=el('p'),ledger=el('div','work-receipt'),choices=el('div','work-choices'),progress=el('progress','work-meter'),feedback=el('div','work-feedback');
  progress.max=1;progress.value=0;progress.hidden=true;progress.setAttribute('aria-label','ความคืบหน้างาน');
  feedback.setAttribute('role','status');feedback.setAttribute('aria-live','polite');
  actionDialog.append(actionHead,details,ledger,choices,progress,feedback);document.body.append(actionDialog);
  const hud=el('aside','work-hud');hud.id='jobs-v5-hud';hud.setAttribute('aria-label','สถานะกะงาน');hud.hidden=true;
  const hudTitle=el('strong'),hudStep=el('div'),hudTime=el('div'),hudProgress=el('progress','work-meter');
  hudProgress.max=1;hudProgress.hidden=true;
  const quitButton=button('ออกจากกะ','work-button secondary'),nextButton=button('รับรอบถัดไป');
  nextButton.hidden=true;
  hudStep.setAttribute('aria-live','polite');hud.append(hudTitle,hudStep,hudTime,hudProgress,quitButton,nextButton);document.body.append(hud);
  let lastPlayer=null,lastSig='',actionSig='',currentPrompt='',wasActive=false;
  const engine=createJobShiftV6({jobs,duration,wage,earn:n=>life.earnSatang(n),notify:onNotice,task:onTask,onServiceEvent});
  const starts=scene?jobs.map(j=>badge(scene,j.start.x,j.start.z,j.title,j.color)):[];
  const objective=scene?badge(scene,0,0,'จุดบริการ',0xffcc77):null;
  if(objective)objective.visible=false;
  function closeAction(){if(actionDialog.open)actionDialog.close();actionSig='';}
  function openAction(){
    const s=engine.getState();if(!s?.step||s.step.automatic)return false;
    if(!actionDialog.open){actionDialog.showModal();onOpen({kind:'service',jobId:s.id,phase:s.phase});}
    actionSig='';feedback.textContent='';renderAction(s);return true;
  }
  function receiptText(s) {
    const o=s.order,shop=s.id==='grocery'||s.id==='robinson';
    if(shop) {
      const rows=o.items.map((item,i)=>(i<s.scannedCount?'✓ ': '○ ')+item.name+' ×'+item.qty+'  '+item.price+' บ.').join('\n');
      return 'ตะกร้าลูกค้า · '+s.customer.name+'\n'+rows+'\nยอดสแกน '+(o.scannedTotal||0)+' บ. • ใส่ถุง '+s.baggedCount+'/'+o.items.length+
        (s.received?'\nเงินรับ '+s.received+' บ.':'')+(s.phase==='receipt'?' • เงินทอน '+s.changeGiven+' บ.':'');
    }
    if(s.id==='restaurant')return 'ใบสั่งอาหาร · '+s.customer.table+'\n'+s.customer.name+' : '+(s.phase==='order'?'ฟังคำสั่งลูกค้า':o.label)+'\n'+(s.carried?'สถานะ: '+({'ticket':'ถือใบสั่ง','meal':'ถือจานอาหาร','dishes':'ถือจานใช้แล้ว','clean-dishes':'ถือจานล้างสะอาด'}[s.carried]||s.carried):'');
    if(s.id==='skewers')return 'ออเดอร์ '+o.label+' · '+o.total+' บ.\n'+(s.received?'เงินรับ '+s.received+' บ.':'ราคาไม้ละ 5 บ.');
    if(s.id==='delivery')return 'ฉลากพัสดุ · '+o.label+'\nผู้รับ '+o.recipient+' • รหัส '+o.code+(s.step?.rides?'\nระยะปั่น '+Math.min(s.step.rides,Math.floor(s.ridden))+'/'+s.step.rides+' ม.':'');
    return 'ขยะเก็บแล้ว '+s.collectCount+'/'+o.items.length+' • แยกแล้ว '+s.placedCount+'/'+o.items.length;
  }
  function renderAction(s){
    if(!actionDialog.open)return;
    if(!s?.step||s.step.automatic||(!s.actionRunning&&!near(lastPlayer,s.step,1.36))){closeAction();return;}
    const st=s.step,sig=s.customerIndex+':'+s.index+':'+s.actionRunning;
    if(sig!==actionSig){
      actionSig=sig;kicker.textContent=s.title+' · ขั้นตอน '+(s.index+1)+'/'+s.total;taskTitle.textContent=st.label;
      details.textContent=s.actionRunning?(st.progressLabel||'กำลังทำงาน…'):st.detail;
      ledger.textContent=receiptText(s);choices.replaceChildren();feedback.textContent='';
      for(const opt of st.choices||[]) {
        const b=button(opt.label);b.disabled=s.actionRunning;
        b.addEventListener('click',()=>{
          if(engine.getState()?.index!==s.index||engine.getState()?.customerIndex!==s.customerIndex)return;
          const result=engine.perform(opt.id,lastPlayer);
          if(!result.ok){feedback.textContent=result.message;b.focus();return;}
          const after=engine.getState();
          if(result.running){closeAction();render();return;}
          if(!after||after.step?.automatic||!after.step||!near(lastPlayer,after.step,1.36))closeAction();
          render();
        });
        choices.append(b);
      }
    }
    progress.hidden=!s.actionRunning;progress.value=s.actionProgress;
  }
  function render(){
    const state=engine.getState(),step=state?.step;
    if(objective) {
      objective.visible=!!step&&!step.automatic;
      if(step){objective.position.set(step.x,.23,step.z);objective.userData.label.visible=!near(lastPlayer,step,2.5);}
    }
    for(let i=0;i<starts.length;i++){
      starts[i].visible=!state&&near(lastPlayer,jobs[i].start,44);
      starts[i].userData.label.visible=!near(lastPlayer,jobs[i].start,2.5);
    }
    currentPrompt=engine.promptAt(lastPlayer);
    renderAction(state);
    const ticks=state?Math.ceil(state.remaining):0;
    const sig=state?state.id+':'+state.index+':'+ticks+':'+Math.floor(state.ridden)+':'+state.actionRunning+':'+state.customerIndex:'';
    hudProgress.hidden=!(state?.actionRunning||step?.automatic);
    if(state)hudProgress.value=state.actionProgress;
    if(sig===lastSig)return;lastSig=sig;hud.hidden=!state;
    if(!state)return;
    hudTitle.textContent=state.title+' · '+state.completedOrders+' รายการสำเร็จ';
    const detail=step?.rides?' • ปั่น '+Math.min(step.rides,Math.floor(state.ridden))+'/'+step.rides+' ม.':'';
    hudStep.textContent=step?(state.index+1)+'/'+state.total+' '+step.label+detail:'ลูกค้าได้รับบริการแล้ว • รอครบกะหรือรับรอบใหม่';
    hudTime.textContent='เหลือเวลากะ '+ticks+' วินาที | '+money(wage)+' บ.';
    nextButton.hidden=!state.waiting;
  }
  const descriptions={restaurant:'จดออเดอร์ → ทำอาหาร → เสิร์ฟ → ล้างจาน',skewers:'รับจำนวนไม้ → ปิ้ง → แพ็ก → รับเงินและทอน',grocery:'รับตะกร้า → สแกน → ใส่ถุง → คิดเงินและทอน',robinson:'รับลูกค้า → คิดเงินสินค้า → ใบเสร็จ',delivery:'ตรวจฉลาก → ปั่นจักรยาน → ส่งให้ผู้รับ',cleaning:'เก็บขยะ → แยกประเภท → กวาดทางเดิน'};
  for(const job of jobs){
    const row=el('div');row.setAttribute('role','listitem');const b=button(job.title+' · '+job.where);
    b.style.width='100%';b.append(el('div','work-kicker',descriptions[job.id]));
    b.addEventListener('click',()=>{
      if(engine.start(job.id,lastPlayer)){close();render();if(near(lastPlayer,engine.getState()?.step,1.36))openAction();}
      else{onNotice(engine.getState()?'จบกะปัจจุบันก่อนเริ่มงานใหม่':'ไปที่ป้ายงานก่อน: '+job.where);close();}
    });
    row.append(b);list.append(row);
  }
  function open(){
    if(actionDialog.open||dialog.open)return;
    const s=engine.getState();
    if(s?.actionRunning){onNotice('กำลังทำงานอยู่ • อยู่ใกล้อุปกรณ์จนแถบเสร็จ');return;}
    if(s?.step&&near(lastPlayer,s.step,1.36)&&!s.step.automatic){if(s.step.rides&&(!isDriver(lastPlayer)||s.ridden+.001<s.step.rides)){onNotice('ต้องปั่นจักรยานให้ครบระยะก่อนส่ง');return;}openAction();return;}
    if(s){onNotice(s.waiting?'บริการครบแล้ว รอจบกะหรือรับรอบใหม่':'ทำงานปัจจุบันให้เสร็จก่อน: '+s.step.label);return;}
    dialog.showModal();onOpen({kind:'list'});
  }
  function close(){if(dialog.open)dialog.close();}
  dialog.addEventListener('close',onClose);actionDialog.addEventListener('close',onClose);closeButton.addEventListener('click',close);actionClose.addEventListener('click',closeAction);
  quitButton.addEventListener('click',()=>{engine.quit();closeAction();render();});
  nextButton.addEventListener('click',()=>{const result=engine.perform('next-customer',lastPlayer);if(!result.ok)onNotice(result.message);render();});
  return {
    open,close(){close();closeAction();},
    quit(){const did=engine.quit();closeAction();render();return did;},
    interact(p){lastPlayer=p;const result=engine.interact(p);render();if(result==='action')openAction();if(result==='started'&&near(p,engine.getState()?.step,1.36))openAction();return !!result;},
    update(dt,p){lastPlayer=p;engine.update(dt,p);const state=engine.getState();if(state||wasActive)onServiceState(state,dt,p);wasActive=!!state;render();},
    get isOpen(){return dialog.open||actionDialog.open;},
    get active(){return engine.getState();},get prompt(){return currentPrompt;},getState:engine.getState,
  };
}
