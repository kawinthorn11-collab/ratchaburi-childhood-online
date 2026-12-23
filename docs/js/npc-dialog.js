const STARTERS = [
  'แถวนี้มีอะไรน่าเดินดูบ้าง?',
  'เล่าเรื่องราชบุรีให้ฟังหน่อย',
  'วันนี้เหนื่อยนิดหน่อย',
];
const FALLBACK = {
  place: 'ถ้าอยากเดินเรื่อย ๆ ลองแวะตลาดโคยกี๊แล้วค่อยไปดูแม่น้ำแม่กลองนะ แถวนี้มีมุมให้นั่งพักด้วย',
  story: 'ของที่ชวนให้นึกถึงราชบุรีอย่างหนึ่งคือโอ่งมังกร ลองสังเกตลายบนโอ่งตามตลาดดูนะ',
  tired: 'วันนี้เหนื่อยก็นั่งพักสักครู่ได้นะ ไม่ต้องรีบไปไหน จะเดินต่อเมื่อพร้อมก็ได้',
  general: 'ขอบคุณที่แวะมาคุยนะ วันนี้คุยยาว ๆ ไม่ได้ ลองเลือกหัวข้อด้านล่างหรือเดินชมเมืองต่อได้เลย',
};
const OFFLINE_STATUS = 'บทตอบสำรองในเกม · ตอนนี้ระบบ AI ไม่พร้อม';
const MESSAGE_LIMIT = 320;
const REPLY_LIMIT = 880;
const HISTORY_LIMIT = 6;
const HISTORY_TEXT_LIMIT = 600;
const REQUEST_MS = 33000;
const short = (value, cap) => typeof value === 'string' ? Array.from(value.trim()).slice(0,cap).join('') : '';
const fallback = (text, persona) => {
  const kind=/เหนื่อย|พัก|ล้า|เครียด|เศร้า|ท้อ/.test(text) ? 'tired'
    : /เล่า|เรื่อง|ความทรงจำ/.test(text) ? 'story'
      : /แถวนี้|ที่ไหน|ไปไหน|เดินดู|แวะ/.test(text) ? 'place'
        : /ขาย|ซื้อ|ราคา|สินค้า|ร้าน/.test(text) ? 'shop' : 'general';
  return short(persona?.[kind],REPLY_LIMIT) || FALLBACK[kind] || FALLBACK.general;
};
const urgentSupport=text=>/ฆ่าตัวตาย|ทำร้ายตัวเอง|อยากตาย|ไม่อยากมีชีวิต|suicid|kill myself|hurt myself/i.test(text);
const urgentReply='ขอบคุณที่บอกนะ ลองอยู่ใกล้คนที่ไว้ใจได้และขอความช่วยเหลือจากคนจริง ๆ ตอนนี้ หากเสี่ยงเกิดอันตราย ให้ติดต่อบริการฉุกเฉินใกล้ตัวทันที เกมนี้ไม่ใช่บริการดูแลสุขภาพจิต';

export function createNpcDialog({endpoint = '/npc-chat', onOpen, onClose} = {}) {
  const get = id => document.getElementById(id);
  const dialog=get('npc-dialog'), title=get('npc-dialog-name'), role=get('npc-dialog-role'), privacy=get('npc-dialog-privacy');
  const log=get('npc-dialog-log'), status=get('npc-dialog-status'), starterGroup=get('npc-dialog-starters');
  const form=get('npc-dialog-form'), input=get('npc-dialog-text'), send=get('npc-dialog-send'), closeButton=get('npc-dialog-close');
  const viewport=window.visualViewport;
  let activeNpc=null, turns=[], pending=null, session=0, waitUntil=0;
  let url=null;
  if (endpoint) {
    try {
      const target = new URL(endpoint,window.location.href);
      if (target.origin===window.location.origin && /^https?:$/.test(target.protocol)) url=target.href;
    } catch (_) { /* An unavailable route uses the local script. */ }
  }

  function fitViewport() {
    if (!dialog.open || !viewport) return;
    dialog.style.setProperty('--npc-visible-height',`${Math.max(140, Math.round(viewport.height))}px`);
    dialog.dataset.keyboard=String(window.innerHeight - viewport.height > 95);
  }
  function setBusy(value) {
    send.disabled=value;
    for (const button of starterGroup.querySelectorAll('button')) button.disabled=value;
  }
  function append(speaker,text,mode) {
    const line=document.createElement('li');
    line.dataset.role=speaker;
    const name=document.createElement('strong');
    name.textContent=speaker==='user' ? 'คุณ' : activeNpc?.name || 'เพื่อนบ้าน';
    if (mode==='fallback') name.textContent += ' · บทตอบสำรอง';
    if (mode==='support') name.textContent += ' · ข้อความช่วยเหลือจากเกม';
    const body=document.createElement('span');
    body.textContent=text;
    line.append(name,body);
    log.append(line);
    log.scrollTop=log.scrollHeight;
  }
  function close() {
    if (!activeNpc && !dialog.open) return;
    session++;
    pending?.abort();
    pending=null;
    activeNpc=null;
    turns=[];
    log.replaceChildren();
    input.value='';
    status.textContent='';
    setBusy(false);
    viewport?.removeEventListener('resize',fitViewport);
    viewport?.removeEventListener('scroll',fitViewport);
    if (dialog.open) dialog.close();
    onClose?.();
  }
  async function submit(text) {
    const message=short(text,MESSAGE_LIMIT);
    if (!message || pending || !activeNpc || !dialog.open) return;
    if (Date.now()<waitUntil) {
      status.textContent='รออีก '+Math.ceil((waitUntil-Date.now())/1000)+' วินาที แล้วส่งใหม่ได้เลย';
      return;
    }
    const current=session;
    const npcId=activeNpc.id;
    const history=turns.slice(-HISTORY_LIMIT);
    append('user',message);
    input.value='';
    const controller=new AbortController();
    pending=controller;
    setBusy(true);
    status.textContent='รอสักครู่…';
    const timer=setTimeout(() => controller.abort(),REQUEST_MS);
    let reply='', mode='fallback', waitSeconds=0;
    try {
      if (activeNpc.localOnly && urgentSupport(message)) {
        reply=urgentReply; mode='support';
      } else if (url && !activeNpc.localOnly) {
        const response=await fetch(url,{
          method:'POST', credentials:'same-origin', redirect:'error', cache:'no-store',
          headers:{'Content-Type':'application/json'},
          body:JSON.stringify({npc_id:npcId,message,history}), signal:controller.signal,
        });
        if (response.status===429) {
          const retry=Number(response.headers?.get('Retry-After'));
          waitSeconds=retry>0 ? Math.min(120,Math.ceil(retry)) : 10;
        }
        if (!response.ok) throw new Error('Chat route unavailable');
        const data=await response.json();
        reply=short(data?.reply,REPLY_LIMIT);
        if (reply && (data?.mode==='ai' || data?.mode==='support')) mode=data.mode;
      }
    } catch (_) {
      // A route failure or timeout should not publish text or block usual game controls.
    } finally {
      clearTimeout(timer);
    }
    if (current!==session || !activeNpc || !dialog.open) return;
    reply=reply || fallback(message,activeNpc.fallback);
    append('assistant',reply,mode);
    turns.push({role:'user',content:message},{role:'assistant',content:short(reply,HISTORY_TEXT_LIMIT)});
    turns=turns.slice(-HISTORY_LIMIT);
    if (waitSeconds>0) waitUntil=Date.now()+waitSeconds*1000;
    status.textContent=mode==='ai' ? '' : mode==='support' ? 'ข้อความช่วยเหลือจากเกม · ไม่ใช่การดูแลจากเจ้าหน้าที่' :
      waitSeconds>0 ? 'บทตอบสำรอง · รอ '+waitSeconds+' วินาทีก่อนส่งใหม่' : OFFLINE_STATUS;
    pending=null;
    setBusy(false);
  }
  for (const starter of STARTERS) {
    const button=document.createElement('button');
    button.type='button';
    button.className='classic-btn small';
    button.textContent=starter;
    button.addEventListener('click',() => { void submit(starter); });
    starterGroup.append(button);
  }
  closeButton.addEventListener('click',close);
  dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
  dialog.addEventListener('close',() => { if (!dialog.open && activeNpc) close(); });
  dialog.addEventListener('keydown', event => event.stopPropagation());
  form.addEventListener('submit',event => {
    event.preventDefault();
    void submit(input.value);
  });
  function open(npc) {
    const id=short(npc?.id,80);
    if (!id) return;
    if (activeNpc) close();
    activeNpc={ id, name:short(npc.name,60) || 'เพื่อนบ้านในราชบุรี', localOnly:!!npc.localOnly, fallback:npc.fallback };
    turns=[];
    title.textContent=activeNpc.name;
    role.textContent=short(npc.role,80) || 'เพื่อนบ้านในเกม';
    if(privacy) privacy.textContent=activeNpc.localOnly ? 'ตัวละครสมมติ · ใช้บทตอบสำรองในเกม ไม่ส่งข้อความไปยังผู้เล่นอื่นหรือผู้ให้บริการ AI · ไม่ใช่ผู้เชี่ยวชาญ' : 'ตัวละคร AI สมมติ ไม่ใช่คนจริงหรือผู้เชี่ยวชาญ · ข้อความไม่แสดงในแชทผู้เล่น แต่อาจส่งไปยังผู้ให้บริการ AI โปรดอย่าใส่ข้อมูลส่วนตัว';
    dialog.showModal();
    append('assistant',short(npc.greeting,REPLY_LIMIT) || 'สวัสดี แวะคุยกันได้นะ');
    status.textContent=url && !activeNpc.localOnly ? '' : OFFLINE_STATUS;
    closeButton.focus();
    fitViewport();
    viewport?.addEventListener('resize',fitViewport);
    viewport?.addEventListener('scroll',fitViewport);
    onOpen?.();
  }
  return {open,close,get isOpen() { return dialog.open; }};
}
