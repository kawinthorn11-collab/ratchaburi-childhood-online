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
