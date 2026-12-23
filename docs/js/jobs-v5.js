import * as THREE from '../vendor/three.module.min.js';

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

export function createJobsV5({scene,world,store,life,onNotice=()=>{},onOpen=()=>{},onClose=()=>{},onTask=()=>{},duration=MIN_DURATION,wage=JOB_WAGE_V5}={}) {
  const oldHUD=document.getElementById('jobs-v5-hud');
  oldHUD?.remove();
  const dialog=document.createElement('dialog');
  dialog.id='jobs-v5-list';dialog.setAttribute('aria-labelledby','jobs-v5-heading');
  Object.assign(dialog.style,{width:'min(92vw, 34rem)',maxHeight:'82dvh',overflow:'auto',background:'#17302d',color:'#fff3d5',padding:'1rem',border:'1px solid #bf955a',borderRadius:'15px',zIndex:50});
  const head=document.createElement('h2');head.id='jobs-v5-heading';head.textContent='งานในราชบุรี';
  const note=document.createElement('p');
  note.textContent='ครบทุกขั้นและรอครบกะ '+duration+' วินาที รับ '+money(wage)+' บาทในเกม • ไม่ใช่เงินจริง';
  const list=document.createElement('div');list.setAttribute('role','list');
  const closeButton=document.createElement('button');closeButton.type='button';closeButton.textContent='ปิดรายการงาน';
  closeButton.style.cssText='min-height:44px;margin-top:10px';
  dialog.append(head,note,list,closeButton);document.body.append(dialog);
  const hud=document.createElement('aside');hud.id='jobs-v5-hud';hud.setAttribute('aria-label','สถานะกะงาน');
  hud.style.cssText='position:fixed;top:max(68px,env(safe-area-inset-top));right:10px;width:min(45vw,265px);z-index:12;padding:8px;background:#152925ed;color:#fff5d9;border-radius:10px;font:600 12px/1.35 system-ui';
  const hudTitle=document.createElement('strong'), hudStep=document.createElement('div'), hudTime=document.createElement('div');
  const quitButton=document.createElement('button');quitButton.type='button';quitButton.textContent='ออกจากกะ';quitButton.style.cssText='min-height:44px;margin-top:4px';
  hudStep.setAttribute('aria-live','polite');hud.append(hudTitle,hudStep,hudTime,quitButton);hud.hidden=true;document.body.append(hud);
  let lastPlayer=null, lastSig='', currentPrompt='';
  const engine=createJobShiftV5({duration,wage,earn:n=>life.earnSatang(n),notify:onNotice,task:onTask});
  const starts=scene?JOBS_V5.map(j=>badge(scene,j.steps[0].x,j.steps[0].z,j.title,j.color)):[];
  const objective=scene?badge(scene,0,0,'จุดทำงาน',0xffcc77):null;
  if(objective)objective.visible=false;
  function render() {
    const state=engine.getState(), step=state?.step;
    if(objective) {
      objective.visible=!!step;
      if(step){objective.position.set(step.x,.23,step.z);objective.userData.label.visible=!near(lastPlayer,step,2.5);}
    }
    for(let i=0;i<starts.length;i++) {
      starts[i].visible=!state && near(lastPlayer,JOBS_V5[i].steps[0],44);
      starts[i].userData.label.visible=!near(lastPlayer,JOBS_V5[i].steps[0],2.5);
    }
    currentPrompt=engine.promptAt(lastPlayer);
    const ticks=state?Math.ceil(state.remaining):0;
    const sig=state ? state.id+':'+state.index+':'+ticks+':'+Math.floor(state.ridden) : '';
    if(sig===lastSig)return;
    lastSig=sig;hud.hidden=!state;
    if(!state)return;
    hudTitle.textContent=state.title;
    const detail=step?.rides?' • ปั่น '+Math.min(step.rides,Math.floor(state.ridden))+'/'+step.rides+' ม.':'';
    hudStep.textContent=step?(state.index+1)+'/'+state.total+' '+step.label+detail:'ทำครบแล้ว รอให้ครบเวลากะ';
    hudTime.textContent='เหลือเวลา '+ticks+' วินาที';
  }
  for(const job of JOBS_V5) {
    const row=document.createElement('div');row.setAttribute('role','listitem');row.style.marginBottom='8px';
    const b=document.createElement('button');b.type='button';b.style.cssText='min-height:44px;width:100%;text-align:left;padding:8px';
    b.textContent=job.title+' · '+job.where;
    b.addEventListener('click',()=>{
      if(engine.start(job.id,lastPlayer)) { close();render(); }
      else {onNotice(engine.getState()?'จบกะปัจจุบันก่อนเริ่มงานใหม่':'ไปที่ป้ายงานก่อน: '+job.where);close();}
    });
    row.append(b);list.append(row);
  }
  function open(){if(dialog.open)return;dialog.showModal();onOpen();}
  function close(){if(dialog.open)dialog.close();}
  dialog.addEventListener('close',onClose);
  closeButton.addEventListener('click',close);
  quitButton.addEventListener('click',()=>{engine.quit();render();});
  return {open,close,quit(){const did=engine.quit();render();return did;},interact(p){lastPlayer=p;const used=engine.interact(p);render();return used;},
    update(dt,p){lastPlayer=p;engine.update(dt,p);render();},get isOpen(){return dialog.open;},
    get active(){return engine.getState();},get prompt(){return currentPrompt;},getState:engine.getState};
}
