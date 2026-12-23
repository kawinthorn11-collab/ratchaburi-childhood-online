import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from '../docs/vendor/three.module.min.js';
import { createShopModel, createShopV4, nearbyShopProducts } from '../docs/js/shop-v4.js';

function fixture() {
  const stock=new Map();
  const store={
    contains:(x,z)=>x>-4 && x<5 && z>-5 && z<5,
    checkout:{x:3,z:0,radius:1.1},
    products:[
      {id:'drink-1',name:'ชาเย็น',price:20,x:0,y:1,z:1,bounds:{width:.2,height:.4,depth:.2}},
      {id:'drink-2',name:'ชาเย็น',price:20,x:.3,y:1,z:1,bounds:{width:.2,height:.4,depth:.2}},
      {id:'snack',name:'ขนม',price:15,x:0,y:.8,z:-1.3},
      {id:'soap',name:'สบู่',price:32,x:0,y:.8,z:3.2},
    ],
    markSelected:(id,value)=>stock.set(id,value),
  };
  return {store,stock};
}
test('physical picks are in-range and storefront-bound; shelf visual updates, restore and receipt stay deterministic', () => {
  const {store,stock}=fixture(), model=createShopModel(store);
  const player={x:0,z:0,rot:0};
  assert.equal(nearbyShopProducts(store,player)[0].id,'drink-1');
  assert(!nearbyShopProducts(store,player).some(p=>p.id==='soap'));
  assert.deepEqual(nearbyShopProducts(store,{x:5,z:0,rot:0}),[]);
  assert.deepEqual(nearbyShopProducts(store,{...player,bike:true}),[]);
  assert(model.add('drink-1') && model.add('drink-2'));
  assert(!model.add('drink-2'));
  assert.equal(stock.get('drink-1'),true);
  assert(!nearbyShopProducts(store,player,model.held).some(p=>p.id==='drink-1'));
  assert(model.remove('drink-2'));
  assert.equal(stock.get('drink-2'),false);
  model.add('drink-2');
  const receipt=model.checkout();
  assert.equal(receipt.total,40);
  assert.equal(receipt.items.length,2);
  assert.equal(model.snapshot().inventory[0].qty,2);
  assert.equal(stock.get('drink-1'),false);
  assert.equal(model.checkout(),null);
  model.add('snack');
  model.clear();
  assert.equal(stock.get('snack'),false);
});

class MockElement extends EventTarget {
  constructor(tag) {super();this.tag=tag;this.children=[];this.hidden=false;this.open=false;this.textContent='';}
  append(...items){for(const item of items){item.parent=this;this.children.push(item);}}
  replaceChildren(...items){this.children=[];this.append(...items);}
  setAttribute(k,v){this[k]=v;}
  focus(){}
  remove(){if(this.parent)this.parent.children=this.parent.children.filter(item=>item!==this);}
  showModal(){this.open=true;}
  close(){this.open=false;this.dispatchEvent(new Event('close'));}
  click(){this.dispatchEvent(new Event('click'));}
  getBoundingClientRect(){return {width:844,height:390,left:0,top:0};}
}
function find(root,test) {
  if (test(root)) return root;
  for (const child of root.children) {const match=find(child,test);if (match)return match;}
  return null;
}
const pointer=(elm,type,x,y,id=1)=>{
  const event=new Event(type);
  Object.assign(event,{clientX:x,clientY:y,pointerId:id,isPrimary:true,button:0});
  elm.dispatchEvent(event);
};

test('tap hits actual product bounds, E opens checkout only in reach and leaving restores unpaid picks', () => {
  const {store,stock}=fixture();
  const body=new MockElement('body'), canvas=new MockElement('canvas');
  globalThis.document={body,createElement:tag=>new MockElement(tag)};
  const camera=new THREE.PerspectiveCamera(60,844/390,.01,40);
  camera.position.set(0,1,-2);
  camera.lookAt(0,1,1);
  camera.updateMatrixWorld(true);
  const scene=new THREE.Scene();
  let enabled=true, opens=0, closes=0;
  const shop=createShopV4({store,camera,canvas,scene,canInteract:()=>enabled,onOpen:()=>opens++,onClose:()=>closes++});
  const player={x:0,z:0,rot:0};
  assert.equal(shop.update(player).product.id,'drink-1');
  enabled=false;
  pointer(canvas,'pointerdown',422,195);
  pointer(canvas,'pointerup',422,195);
  assert.equal(shop.getState().items.length,0);
  assert.equal(shop.interact(player),false);
  enabled=true;
  // Move the behind-camera-facing snack lower; the pointer must hit a physical drink AABB, not just pick nearest.
  pointer(canvas,'pointerdown',422,195);
  pointer(canvas,'pointerup',422,195);
  assert.equal(shop.getState().items.length,1);
  assert.equal(shop.getState().items[0].id,'drink-1');
  assert.equal(shop.update({x:3,z:.2,rot:0}).kind,'checkout');
  assert(shop.interact({x:3,z:.2,rot:0}));
  assert(shop.isOpen); assert.equal(opens,1);
  const buy=find(body,e=>e.tag==='button' && e.textContent==='ยืนยันซื้อในเกม');
  assert(buy); buy.click();
  assert.equal(shop.getState().receipt.total,20);
  assert.equal(shop.getState().inventory[0].qty,1);
  shop.close(); assert.equal(closes,1);
  assert(shop.interact(player));
  assert.equal(stock.get('drink-1'),true);
  shop.update({x:8,z:0,rot:0});
  assert.equal(stock.get('drink-1'),false);
  assert.equal(shop.getState().items.length,0);
  assert.equal(shop.getState().inventory[0].qty,1);
  shop.dispose();
});

test('wallet charges cents once, keeps unpaid stock reserved and persists only eligible consumables', () => {
  const {store,stock}=fixture();
  store.id='test-store';
  store.products[0]={...store.products[0],sku:'tea',category:'drinks',price:20.11};
  store.products[1]={...store.products[1],sku:'tea',category:'drinks',price:20.11};
  store.products[2]={...store.products[2],sku:'cracker',category:'snacks',price:15.66};
  store.products[3]={...store.products[3],sku:'soap',category:'home',price:32.18};
  store.products.push({id:'raw',sku:'rice',name:'ข้าวสาร',price:38.20,category:'pantry',x:0,z:0});
  let balance=100;
  const spending=[], intake=[], saves=new Map();
  const life={
    getState:()=>({balanceSatang:balance}),
    spendSatang:n=>{spending.push(n); if (balance<n)return false; balance-=n;return true;},
    consume:effects=>intake.push(effects),
  };
  const storage={getItem:k=>saves.get(k),setItem:(k,v)=>saves.set(k,v)};
  const shop=createShopModel(store,{life,storage});
  for (const p of store.products) assert(shop.add(p.id));
  assert.equal(shop.snapshot().totalSatang,12626);
  assert.equal(shop.checkout(),null);
  assert.equal(shop.snapshot().rejection,'funds');
  assert.equal(shop.snapshot().items.length,5);
  assert.equal(stock.get('drink-1'),true);
  assert.equal(balance,100);
  balance=13000;
  assert.equal(shop.checkout().totalSatang,12626);
  assert.deepEqual(spending,[12626,12626]);
  assert.equal(balance,374);
  assert.equal(shop.checkout(),null);
  assert.equal(spending.length,2);
  assert.equal(stock.get('drink-1'),false);
  const restored=createShopModel(store,{life,storage});
  assert.equal(restored.snapshot().inventory.find(i=>i.sku==='tea').qty,2);
  assert.equal(restored.snapshot().receipt.totalSatang,12626);
  assert.equal(restored.consume('soap'),null);
  assert.equal(restored.consume('rice'),null);
  assert.equal(restored.consume('tea').item.qty,1);
  assert.equal(restored.consume('cracker').item.qty,0);
  assert.equal(restored.consume('cracker'),null);
  assert.deepEqual(intake,[{food:0,water:27},{food:24,water:0}]);
  assert.equal(createShopModel(store,{life,storage}).snapshot().inventory.find(i=>i.sku==='tea').qty,1);
});

test('outside-store inventory permits one consumption per click, and stale checkout or eat buttons cannot replay', () => {
  const {store}=fixture();
  store.products[0].sku='tea';
  store.products[0].category='drinks';
  const body=new MockElement('body');
  globalThis.document={body,createElement:tag=>new MockElement(tag)};
  let balance=3000, paid=0, visual=0, water=0;
  const life={getState:()=>({balanceSatang:balance}),
    spendSatang:n=>{paid++; if (balance<n)return false;balance-=n;return true;},
    consume:x=>{water+=x.water;}};
  const shop=createShopV4({store,life,onConsume:()=>{visual++;}});
  assert(shop.interact({x:0,z:0,rot:0}));
  assert(shop.interact({x:3,z:0,rot:0}));
  let buy=find(body,e=>e.tag==='button'&&e.textContent==='ยืนยันซื้อในเกม');
  assert(buy); assert.equal(buy.disabled,false);
  balance=0;
  buy.click(); buy.click();
  assert.equal(paid,1);assert.equal(shop.getState().items.length,1);
  assert(find(body,e=>e.role==='alert'));
  shop.close();
  balance=3000;
  assert(shop.interact({x:3,z:0,rot:0}));
  buy=find(body,e=>e.tag==='button'&&e.textContent==='ยืนยันซื้อในเกม');
  buy.click(); buy.click();
  assert.equal(paid,2);
  assert.equal(balance,1000);
  shop.close();
  shop.update({x:6,z:0,rot:0});
  assert(!shop.getState().inside);
  assert(shop.openInventory());
  const drink=find(body,e=>e.tag==='button'&&e.textContent==='ดื่ม 1 ชิ้น');
  assert(drink);drink.click();drink.click();
  assert.equal(visual,1);assert.equal(water,27);
  assert.equal(shop.getState().inventory.length,0);
  shop.dispose();
});
