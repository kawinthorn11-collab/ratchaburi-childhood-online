import * as THREE from '../vendor/three.module.min.js';

const PRODUCT_REACH = 1.8;
const AMOUNT = new Intl.NumberFormat('th-TH',{maximumFractionDigits:2});
const money = value => AMOUNT.format(value) + ' บาท';
const productDistance = (player,product) => Math.hypot(product.x-player.x, product.z-player.z);
export function nearbyShopProducts(store, player, held = new Set()) {
  if (!player || player.bike || player.riding_on || player.seated
      || !Number.isFinite(player.x) || !Number.isFinite(player.z)
      || !store.contains(player.x,player.z)) return [];
  let list=store.products.filter(p => !held.has(p.id) && productDistance(player,p) <= (p.reach ?? PRODUCT_REACH)
    && (typeof store.canReach !== 'function' || store.canReach(player,p)));
  if (Number.isFinite(player.rot)) {
    const sx=Math.sin(player.rot), sz=Math.cos(player.rot);
    list=list.map(p=>{
      const dx=p.x-player.x, dz=p.z-player.z, d=Math.hypot(dx,dz);
      const aim=d<.3 ? 1 : (sx*dx+sz*dz)/d;
      return {p,aim,rank:d-.78*aim+.10*Math.abs((p.y??1)-1.15)};
    }).sort((a,b)=>a.rank-b.rank).map(entry=>entry.p);
  } else list.sort((a,b)=>productDistance(player,a)-productDistance(player,b));
  return list;
}

const satangMoney = value => money(value/100);
const benefits = product => {
  if (product.category==='drinks') return {food:0,water:product.sku==='pond-water'?36:27};
  if (product.category==='snacks') return {food:24,water:0};
  return null;
};
function optionalStorage() {
  try { return globalThis.localStorage; } catch (_) { return null; }
}
export function createShopModel(store,{life=null,storage=life?optionalStorage():null}={}) {
  const stock=new Map(), catalog=new Map();
  for (const p of store.products) {
    if (!p || typeof p.id!=='string' || stock.has(p.id) || !Number.isFinite(p.price) || p.price<0) {
      throw new Error('Invalid or duplicate shop product metadata');
    }
    stock.set(p.id,p);
    catalog.set(p.sku||p.name,p);
  }
  const basket=new Set(), inventory=new Map();
  let serial=0, lastReceipt=null, busy=false, rejection='';
  const storageKey=typeof store.id==='string' && store.id ? 'ratchaburi.shop-inventory.v1:'+store.id : null;
  const view=p=>({id:p.id,sku:p.sku||p.name,name:p.name,price:p.price,category:p.category||''});
  const selectedItems=()=>[...basket].map(id=>stock.get(id));
  const totalSatang=items=>Math.round(items.reduce((sum,p)=>sum+p.price,0)*100);
  const copyReceipt=()=>lastReceipt && {...lastReceipt,items:lastReceipt.items.map(p=>({...p}))};
  const balance=()=>{
    if (!life || typeof life.getState!=='function') return null;
    try {
      const value=life.getState()?.balanceSatang;
      return Number.isSafeInteger(value)&&value>=0 ? value : null;
    } catch (_) { return null; }
  };
  function restore() {
    if (!storage||!storageKey) return;
    try {
      const data=JSON.parse(storage.getItem(storageKey)||'null');
      if (!data || typeof data!=='object') return;
      for (const row of Array.isArray(data.inventory)?data.inventory.slice(0,catalog.size):[]) {
        const p=catalog.get(row?.sku);
        if (p && Number.isSafeInteger(row.qty) && row.qty>0) inventory.set(row.sku,{...view(p),qty:Math.min(row.qty,100000)});
      }
      if (Number.isSafeInteger(data.serial)&&data.serial>=0) serial=data.serial;
      const r=data.receipt;
      if (r && Number.isSafeInteger(r.id) && r.id>0 && Number.isSafeInteger(r.totalSatang) && r.totalSatang>=0
        && Array.isArray(r.items) && r.items.length<=stock.size) {
        const lines=r.items.map(id=>stock.get(id)).filter(Boolean);
        if (lines.length===r.items.length && totalSatang(lines)===r.totalSatang) {
          lastReceipt={id:r.id,total:r.totalSatang/100,totalSatang:r.totalSatang,items:lines.map(view)};
          serial=Math.max(serial,r.id);
        }
      }
    } catch (_) { /* Storage is optional and never blocks play. */ }
  }
  function persist() {
    if (!storage||!storageKey) return;
    try {
      storage.setItem(storageKey,JSON.stringify({
        serial, inventory:[...inventory.values()].map(p=>({sku:p.sku,qty:p.qty})),
        receipt:lastReceipt&&{id:lastReceipt.id,totalSatang:lastReceipt.totalSatang,items:lastReceipt.items.map(p=>p.id)},
      }));
    } catch (_) { /* Keep current-session inventory if storage is denied. */ }
  }
  restore();
  const safeMark=(p,selected)=>{
    try {
      if (typeof store.markSelected==='function') store.markSelected(p.id,selected);
      else if (p.mesh) p.mesh.visible=!selected;
    } catch (_) { /* Geometry presentation does not control a transaction. */ }
  };
  const clear=()=>{
    const items=selectedItems();
    basket.clear(); rejection='';
    for (const p of items) safeMark(p,false);
  };
  function add(id) {
    if (busy || !stock.has(id) || basket.has(id)) return false;
    rejection=''; basket.add(id); safeMark(stock.get(id),true); return true;
  }
  function remove(id) {
    if (busy || !basket.delete(id)) return false;
    rejection=''; safeMark(stock.get(id),false); return true;
  }
  function checkout() {
    if (busy) return null;
    rejection='';
    const items=selectedItems();
    if (!items.length) return null;
    const charge=totalSatang(items);
    if (!Number.isSafeInteger(charge) || charge<0) { rejection='unavailable'; return null; }
    busy=true;
    try {
      if (life) {
        if (typeof life.spendSatang!=='function') { rejection='unavailable'; return null; }
        let paid=false;
        try { paid=life.spendSatang(charge)===true; } catch (_) { rejection='unavailable'; return null; }
        if (!paid) { rejection='funds'; return null; }
      }
      for (const p of items) {
        const key=p.sku || p.name;
        const row=inventory.get(key)||{...view(p),qty:0};
        row.qty++; inventory.set(key,row);
      }
      lastReceipt={id:++serial,total:charge/100,totalSatang:charge,items:items.map(view)};
      clear(); persist();
      return copyReceipt();
    } finally { busy=false; }
  }
  function consume(sku) {
    if (busy || typeof life?.consume!=='function') return null;
    const row=inventory.get(sku), effect=row && benefits(row);
    if (!row || row.qty<1 || !effect) return null;
    busy=true;
    try {
      try { life.consume({...effect}); } catch (_) { return null; }
      row.qty--;
      if (!row.qty) inventory.delete(sku);
      persist();
      return {item:{...row},effect};
    } finally { busy=false; }
  }
  function snapshot() {
    const items=selectedItems(), satang=totalSatang(items);
    return {items:items.map(view),total:satang/100,totalSatang:satang,balanceSatang:balance(),rejection,
      inventory:[...inventory.values()].map(p=>({...p,consumable:typeof life?.consume==='function'&&!!benefits(p)})),
      receipt:copyReceipt()};
  }
  return {add,remove,clear,checkout,consume,snapshot,held:basket};
}

const CSS = `
#shop-v4-hud {position:fixed;z-index:15;top:max(57px,env(safe-area-inset-top));left:50%;transform:translateX(-50%);
 display:flex;gap:5px;flex-wrap:wrap;justify-content:center;width:max-content;max-width:calc(100vw - 24px);
 padding:4px 6px;border:1px solid #a17654;border-radius:9px;background:#fff4df;color:#4a382a;box-shadow:0 3px 10px #38271655;}
#shop-v4-hud[hidden]{display:none;}
#shop-v4-hud button {min-height:39px;min-width:44px;font:inherit;font-size:12px;}
#shop-v4-dialog {width:min(485px,calc(100vw - 22px));max-height:calc(100dvh - 15px);overflow:auto;padding:12px;
 background:#fff4df;color:#392b20;border:2px solid #80593e;border-radius:12px;box-shadow:0 12px 30px #30201899;font:inherit;}
#shop-v4-dialog::backdrop {background:#2b2119aa;}
.shop-v4-head,.shop-v4-actions,.shop-v4-row {display:flex;align-items:center;justify-content:space-between;gap:8px;}
.shop-v4-head h2 {font-size:20px;margin:0;}
.shop-v4-tip {font-size:12px;color:#655140;margin:7px 0;}
.shop-v4-list {list-style:none;padding:0;margin:8px 0;display:grid;gap:5px;}
.shop-v4-row {padding:5px 7px;border:1px solid #d0aa82;border-radius:7px;background:#fffaf0;}
.shop-v4-row strong {overflow-wrap:anywhere;}
.shop-v4-amount {white-space:nowrap;color:#5b4030;font-size:12px;}
.shop-v4-actions {flex-wrap:wrap;margin-top:10px;}
#shop-v4-dialog button {min-height:40px;min-width:44px;}
#shop-v4-dialog button:disabled,#shop-v4-hud button:disabled {opacity:.54;cursor:not-allowed;}
#shop-v4-dialog :focus-visible,#shop-v4-hud :focus-visible {outline:2px solid #17665b;outline-offset:2px;}
.shop-v4-warning {padding:7px;border-left:3px solid #a54f2f;background:#f9e0d1;margin:8px 0;font-size:13px;color:#722f23;}
.shop-v4-success {padding:7px;border-left:3px solid #73a76f;background:#e6f1de;margin:8px 0;font-size:13px;color:#334a25;}
@media(max-height:390px){#shop-v4-hud{top:42px} #shop-v4-dialog{padding:8px}.shop-v4-row{padding:3px 6px}}
`;
function buildUI(mount) {
  const create=(tag,className,text)=>{
    const n=document.createElement(tag);
    if (className) n.className=className;
    if (text) n.textContent=text;
    return n;
  };
  const style=create('style'); style.textContent=CSS; mount.append(style);
  const button=(text)=>{const n=create('button','classic-btn small',text); n.type='button'; return n;};
  const hud=create('div'); hud.id='shop-v4-hud'; hud.hidden=true; hud.setAttribute('aria-label','ร้านร่มไม้');
  const basketBtn=button('ตะกร้า'), invBtn=button('ของที่ซื้อ'), cycleBtn=button('เลือกชิ้นถัดไป');
  hud.append(basketBtn,invBtn,cycleBtn);
  const dialog=create('dialog'); dialog.id='shop-v4-dialog'; dialog.setAttribute('aria-labelledby','shop-v4-title');
  const head=create('div','shop-v4-head'), title=create('h2'); title.id='shop-v4-title';
  const close=button('ปิด'); head.append(title,close);
  const body=create('div'); dialog.append(head,body); mount.append(hud,dialog);
  return {style,hud,dialog,title,body,close,basketBtn,invBtn,cycleBtn,create,button};
}

function productBox(product) {
  const center=new THREE.Vector3(product.x,product.y??1,product.z);
  const dims=product.bounds||{};
  const size=new THREE.Vector3(dims.width??.25,dims.height??.32,dims.depth??.25);
  return new THREE.Box3().setFromCenterAndSize(center,size);
}

export function createShopV4({store,camera,canvas,scene,mount=document.body,onNotice,onOpen,onClose,canInteract=()=>true,life=null,onConsume,storage}) {
  const model=createShopModel(store,{life,storage});
  const ui=buildUI(mount);
  let player=null, wasInside=false, phase='', focusId=null, forcedFocus=false, target=null, box=null, dialogVersion=0;
  const ray = new THREE.Raycaster(), cursor = new THREE.Vector2();
  const boundsById=new Map(store.products.map(product=>[product.id, productBox(product)]));
  const intersectPoint=new THREE.Vector3();
  let down=null;
  const inside=() => !!player && store.contains(player.x,player.z);
  const atCheckout=() => inside() && !player.bike && !player.riding_on && !player.seated
    && Math.hypot(player.x-store.checkout.x,player.z-store.checkout.z) <= (store.checkout.radius || 1.45);
  const eligible=()=>nearbyShopProducts(store,player,model.held);
  const notify=text=>onNotice?.(text);
  function highlight(product) {
    const bounds=product&&boundsById.get(product.id);
    if (!bounds || !scene) { if (box) box.visible=false; return; }
    if (!box) {
      box=new THREE.Box3Helper(bounds,0xf7cb68);
      box.material.depthTest=true; box.renderOrder=3;
      scene.add(box);
    } else box.box=bounds;
    box.visible=true;
  }
  function setTarget(candidate) {
    const old=target?.product?.id, next=candidate?.product?.id;
    target=candidate;
    if (old!==next) highlight(candidate?.product);
  }
  function cycle() {
    if (!canInteract() || ui.dialog.open) return;
    const choices=eligible();
    if (!choices.length) return;
    const i=choices.findIndex(p=>p.id===(focusId||target?.product?.id));
    const product=choices[(i+1)%choices.length];
    focusId=product.id; forcedFocus=true;
    setTarget({kind:'pick',product,text:'กด [E] หยิบ '+product.name+' · '+money(product.price)});
    notify(product.name+' · '+money(product.price));
  }
  function open(kind) {
    if ((!inside() && kind!=='inventory' && kind!=='receipt') || (!canInteract() && !ui.dialog.open)) return false;
    phase=kind;
    drawDialog();
    if (!ui.dialog.open) { ui.dialog.showModal(); ui.close.focus(); onOpen?.(); }
    return true;
  }
  function close() {
    if (!ui.dialog.open) return;
    ui.dialog.close();
  }
  function showBasket() { open(atCheckout() && model.held.size ? 'checkout' : 'basket'); }
  function buy() {
    if (!ui.dialog.open || phase!=='checkout') return;
    if (!atCheckout() || !model.held.size) { notify('นำตะกร้าไปที่เคาน์เตอร์ก่อนคิดเงิน'); return; }
    const receipt=model.checkout();
    if (receipt) {
      phase='receipt'; drawDialog();
      notify('ซื้อในเกมแล้ว '+receipt.items.length+' ชิ้น · '+satangMoney(receipt.totalSatang));
    } else if (model.snapshot().rejection) {
      drawDialog();
    }
  }
  function useItem(key) {
    if (phase!=='inventory' || !ui.dialog.open) return;
    const used=model.consume(key);
    if (!used) return;
    const {item,effect}=used;
    drawDialog(); ui.close.focus();
    notify((item.category==='drinks'?'ดื่ม ':'กิน ')+item.name+' แล้ว');
    onConsume?.(item,effect);
  }
  function drawDialog() {
    const version=++dialogVersion;
    const v=model.snapshot(), {create,button,body}=ui;
    ui.title.textContent=phase==='receipt' ? 'ใบเสร็จในเกม' : phase==='inventory' ? 'ของที่ซื้อ' :
      phase==='checkout' ? 'เคาน์เตอร์คิดเงิน' : 'ตะกร้าร่มไม้';
    body.replaceChildren();
    const list=create('ul','shop-v4-list');
    let lines=v.items, empty='ตะกร้ายังว่างอยู่ เดินไปหยิบสินค้าจากชั้นก่อน';
    if (phase==='receipt') { lines=v.receipt?.items||[]; empty='ยังไม่มีใบเสร็จ'; }
    if (phase==='inventory') { lines=v.inventory; empty='ยังไม่มีสินค้าที่ซื้อ'; }
    const shopping=phase==='basket'||phase==='checkout';
    if (phase==='receipt') body.append(create('p','shop-v4-success','ซื้อสำเร็จ · ยอดรวม '+satangMoney(v.receipt?.totalSatang||0)+' (เงินในเกม)'));
    if (shopping) body.append(create('p','shop-v4-tip',phase==='checkout'
      ? 'จำลองการซื้อ · ไม่มีเงินจริง ตะกร้าและสต็อกนี้เป็นของผู้เล่นคนนี้'
      : 'ตะกร้าส่วนตัว · หยิบสินค้าจากชั้น แล้วเดินไปจ่ายที่เคาน์เตอร์'));
    if (life && (shopping || phase==='receipt' || phase==='inventory') && v.balanceSatang!==null) {
      body.append(create('p','shop-v4-tip','กระเป๋าเงินในเกม: '+satangMoney(v.balanceSatang)));
    }
    const shortOfFunds=v.balanceSatang!==null && v.totalSatang>v.balanceSatang;
    if (phase==='checkout' && (shortOfFunds || v.rejection)) {
      const warning=create('p','shop-v4-warning',shortOfFunds||v.rejection==='funds'
        ? 'เงินในเกมไม่พอ · สินค้ายังอยู่ในตะกร้า คืนบางชิ้นหรือมาใหม่ได้'
        : 'ยังตัดเงินในเกมไม่ได้ · สินค้ายังอยู่ในตะกร้า');
      warning.setAttribute('role','alert'); body.append(warning);
    }
    for (const p of lines) {
      const row=create('li','shop-v4-row'), name=create('strong','',p.name+(p.qty ? ' ×'+p.qty : ''));
      const amount=create('span','shop-v4-amount',money(p.price));
      row.append(name,amount);
      if (shopping) {
        const remove=button('คืนชั้น');
        remove.setAttribute('aria-label','คืน '+p.name+' เข้าชั้น');
        remove.addEventListener('click',()=>{model.remove(p.id);drawDialog();ui.close.focus();});
        row.append(remove);
      } else if (phase==='inventory' && p.consumable) {
        const verb=p.category==='drinks'?'ดื่ม':'กิน';
        const use=button(verb+' 1 ชิ้น');
        use.setAttribute('aria-label',verb+' '+p.name+' 1 ชิ้น');
        use.addEventListener('click',()=>{if (version===dialogVersion) useItem(p.sku);});
        row.append(use);
      } else if (phase==='inventory' && (p.category==='pantry' || p.category==='home')) {
        row.append(create('span','shop-v4-amount',p.category==='pantry'?'ของแห้ง/วัตถุดิบ':'ของใช้'));
      }
      list.append(row);
    }
    if (lines.length) body.append(list);
    else body.append(create('p','shop-v4-tip',empty));
    const actions=create('div','shop-v4-actions');
    if (shopping) {
      const summary=create('strong','','รวม '+satangMoney(v.totalSatang));
      const clear=button('คืนทั้งหมด'); clear.disabled=!v.items.length;
      clear.addEventListener('click',()=>{model.clear();drawDialog();ui.close.focus();});
      actions.append(summary,clear);
      if (phase==='checkout') {
        const confirm=button('ยืนยันซื้อในเกม'); confirm.disabled=!v.items.length || shortOfFunds;
        confirm.addEventListener('click',()=>{if (version===dialogVersion) buy();}); actions.append(confirm);
      }
    } else {
      const next=button(phase==='receipt' ? 'ดูของที่ซื้อ' : 'ดูใบเสร็จล่าสุด');
      next.disabled=phase==='inventory' && !v.receipt;
      next.addEventListener('click',()=>open(phase==='receipt' ? 'inventory':'receipt'));
      actions.append(next);
    }
    body.append(actions);
  }
  function pick(product) {
    if (!canInteract() || ui.dialog.open || !eligible().some(p=>p.id===product.id) || !model.add(product.id)) return false;
    focusId=null; forcedFocus=false;
    setTarget(null);
    notify('ใส่ตะกร้า: '+product.name);
    return true;
  }
  function update(nextPlayer) {
    player=nextPlayer;
    const here=inside();
    if (!here && wasInside) {
      const count=model.held.size;
      if (phase==='checkout'||phase==='basket') close();
      model.clear();
      if (count) notify('คืนสินค้า '+count+' ชิ้นเข้าชั้นแล้ว เพราะยังไม่ได้คิดเงิน');
    }
    wasInside=here;
    ui.hud.hidden=!here||!canInteract();
    if (!here || !canInteract() || ui.dialog.open) {setTarget(null); return null;}
    const choices=eligible();
    if (!choices.some(o=>o.id===focusId)) {focusId=null;forcedFocus=false;}
    ui.cycleBtn.hidden=choices.length<2;
    const countLabel='ตะกร้า ('+model.held.size+')';
    if (ui.basketBtn.textContent!==countLabel) ui.basketBtn.textContent=countLabel;
    const available=forcedFocus ? choices.find(p=>p.id===focusId) : choices[0];
    if (atCheckout() && model.held.size) {
      setTarget({kind:'checkout',text:'กด [E] คิดเงินที่เคาน์เตอร์ · '+model.held.size+' ชิ้น'});
    } else if (available) {
      setTarget({kind:'pick',product:available,text:'กด [E] หยิบ '+available.name+' · '+money(available.price)});
    } else setTarget(null);
    return target;
  }
  function interact(nextPlayer=player) {
    if (ui.dialog.open || !canInteract()) return false;
    const candidate=update(nextPlayer);
    if (!candidate) return false;
    if (candidate.kind==='checkout') {open('checkout');return true;}
    return pick(candidate.product);
  }
  function onPointerDown(event) {
    if (!canInteract() || event.isPrimary===false || event.button>0 || !inside() || ui.dialog.open) return;
    down={x:event.clientX,y:event.clientY,id:event.pointerId};
  }
  function onPointerUp(event) {
    const start=down; down=null;
    if (!canInteract() || !start || start.id!==event.pointerId || Math.hypot(event.clientX-start.x,event.clientY-start.y)>10 || !camera || !inside() || ui.dialog.open) return;
    const rect=canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const products=eligible();
    if (!products.length) return;
    cursor.set((event.clientX-rect.left)/rect.width*2-1,1-(event.clientY-rect.top)/rect.height*2);
    ray.setFromCamera(cursor,camera);
    let chosen=null, best=Infinity;
    for (const product of products) {
      const point=ray.ray.intersectBox(boundsById.get(product.id),intersectPoint);
      if (!point) continue;
      const distance=ray.ray.origin.distanceToSquared(point);
      if (distance<best) {chosen=product;best=distance;}
    }
    if (chosen) pick(chosen);
  }
  const onCancel=()=>{down=null;};
  ui.basketBtn.addEventListener('click',showBasket);
  ui.invBtn.addEventListener('click',()=>open('inventory'));
  ui.cycleBtn.addEventListener('click',cycle);
  ui.close.addEventListener('click',close);
  ui.dialog.addEventListener('cancel',event=>{event.preventDefault();close();});
  ui.dialog.addEventListener('keydown',event=>event.stopPropagation());
  ui.dialog.addEventListener('close',()=>{onClose?.();});
  canvas?.addEventListener('pointerdown',onPointerDown);
  canvas?.addEventListener('pointerup',onPointerUp);
  canvas?.addEventListener('pointercancel',onCancel);
  return {
    update,interact,cycle,close,
    openInventory:()=>open('inventory'),
    get isOpen() {return ui.dialog.open;},
    getState:()=>({...model.snapshot(),inside:inside(),focus:target?.product?.id??null,nearby:eligible().map(p=>p.id),atCheckout:atCheckout()}),
    dispose() {
      model.clear(); close();
      canvas?.removeEventListener('pointerdown',onPointerDown);
      canvas?.removeEventListener('pointerup',onPointerUp);
      canvas?.removeEventListener('pointercancel',onCancel);
      if (box) {box.removeFromParent();box.geometry.dispose();box.material.dispose();}
      ui.hud.remove();ui.dialog.remove();ui.style.remove();
    }
  };
}
