import test from 'node:test';
import assert from 'node:assert/strict';
import {JOBS_V5,JOB_WAGE_V5} from '../docs/js/jobs-v5.js';
import {buildJobDefinitionsV6,createJobShiftV6} from '../docs/js/service-jobs-v6.js';

const jobs=buildJobDefinitionsV6(JOBS_V5);
const player=(point,props={})=>({x:point.x,z:point.z,y:0,bike:false,...props});
function fixture(id,{duration=45}={}){
  const earned=[],events=[],tasks=[],notices=[];
  const engine=createJobShiftV6({jobs,duration,earn:n=>earned.push(n),onServiceEvent:e=>events.push(e),task:e=>tasks.push(e),notify:n=>notices.push(n)});
  const job=jobs.find(j=>j.id===id);
  assert.ok(engine.start(id,player(job.start)));
  const state=()=>engine.getState();
  const step=()=>state().step;
  const perform=(id,p=player(step()))=>engine.perform(id,p);
  return {job,engine,earned,events,tasks,notices,state,step,perform};
}
function timed(f,id,seconds=4.5){
  const p=player(f.step());
  const result=f.perform(id,p);
  assert.equal(result.running,true);
  assert.equal(f.state().actionRunning,true);
  f.engine.update(seconds-.2,p);
  assert.ok(f.state().actionProgress>.9);
  f.engine.update(.21,p);
  assert.equal(f.state()?.actionRunning??false,false);
}
function restaurant(f){
  const o=f.state().order;
  assert.equal(f.engine.interact(player(f.step())),'action');
  assert.equal(f.state().phase,'order','opening interaction is not a completed action');
  assert.equal(f.perform('wrong').ok,false);
  assert.equal(f.state().phase,'order');
  assert.equal(f.perform(o.id).ok,true);assert.equal(f.state().carried,'ticket');
  assert.equal(f.perform('ticket').ok,true);assert.equal(f.state().carried,null);
  timed(f,o.id);assert.equal(f.state().phase,'collect');
  assert.equal(f.perform(o.id).ok,true);assert.equal(f.state().carried,'meal');
  assert.equal(f.perform('table2').ok,false);assert.equal(f.perform('table1').ok,true);assert.equal(f.state().carried,null);
  assert.equal(f.state().phase,'wait-eat');assert.equal(f.perform('clear').ok,false,'cannot clear while eating');
  f.engine.update(4.5,player(f.step()));assert.equal(f.state().phase,'clear');
  assert.equal(f.perform('clear').ok,true);assert.equal(f.state().carried,'dishes');
  assert.equal(f.perform('skip').ok,false);timed(f,'wash');assert.equal(f.state().carried,'clean-dishes');
  assert.equal(f.perform('rack').ok,true);
}
function cashier(f){
  const o=f.state().order;
  assert.ok(f.perform('customer').ok);
  for(let i=0;i<o.items.length;i++){
    const item=o.items[i],other=o.items[(i+1)%o.items.length];
    assert.equal(f.perform('scan:'+other.id).ok,false);
    assert.ok(f.perform('scan:'+item.id).ok);
    assert.equal(f.state().scannedCount,i+1);
  }
  assert.equal(f.state().order.scannedTotal,o.total);
  assert.equal(f.perform('scan:'+o.items[0].id).ok,false,'scan cannot be replayed');
  for(let i=0;i<o.items.length;i++){
    assert.ok(f.perform('bag:'+o.items[i].id).ok);
    assert.equal(f.state().baggedCount,i+1);
  }
  assert.equal(f.perform('amount:'+(o.total+1)).ok,false);
  assert.equal(f.state().received,0);
  assert.ok(f.perform('amount:'+o.total).ok);
  assert.equal(f.state().received,0);
  assert.equal(f.perform('cash:999').ok,false);
  assert.ok(f.perform('cash:'+o.cash).ok);
  assert.equal(f.state().received,o.cash);
  assert.equal(f.perform('amount:'+(o.change+1)).ok,false);
  assert.ok(f.perform('amount:'+o.change).ok);
  assert.equal(f.state().changeGiven,o.cash-o.total);
  assert.ok(f.perform('receipt').ok);
  const receipt=f.engine.lastReceipt();
  assert.equal(receipt.returned,o.cash-o.total);
  assert.equal(receipt.received,o.cash);
  assert.equal(receipt.items.length,3);
}

test('restaurant: authentic ticket, preparation, meal handoff, customer eats, dishes and timed washing; no early or double wage',()=>{
  const f=fixture('restaurant');
  assert.equal(f.perform(f.state().order.id,player({x:0,z:0})).ok,false);
  restaurant(f);
  assert.equal(f.state().awaitingTime,true);
  assert.equal(f.state().completedOrders,1);
  assert.equal(f.earned.length,0);
  assert.deepEqual(f.events.map(e=>e.kind),['start','order','ticket','cook-start','cook','collect','serve','eat','clear','wash-start','wash','rack']);
  assert.ok(f.events.every(e=>e.jobId==='restaurant'&&e.customer.name));
  assert.ok(f.tasks.length>=9);
  f.engine.update(60,player(f.job.servicePoints.sink));
  assert.deepEqual(f.earned,[JOB_WAGE_V5]);assert.equal(f.state(),null);
  f.engine.update(60,player(f.job.servicePoints.sink));
  assert.deepEqual(f.earned,[JOB_WAGE_V5]);
  assert.equal(f.events.at(-1).kind,'complete');
});
for(const id of ['grocery','robinson'])test(id+': actual customer, item-by-item scan, bag, money receipt and exact change',()=>{
  const f=fixture(id);cashier(f);
  assert.equal(f.state().completedOrders,1);assert.equal(f.earned.length,0);
  f.engine.update(45,player(f.job.servicePoints.counter));assert.deepEqual(f.earned,[JOB_WAGE_V5]);
  assert.equal(f.engine.lastReceipt().total,f.engine.lastReceipt().received-f.engine.lastReceipt().returned);
});
test('skewers: quantities, cook timer, packing, receiving money and change',()=>{
  const f=fixture('skewers'),o=f.state().order;
  assert.equal(f.perform('qty:99').ok,false);
  assert.ok(f.perform('qty:'+o.qty).ok);
  assert.equal(f.perform('raw').ok,false);
  timed(f,'grill');
  assert.equal(f.perform('wrong').ok,false);
  assert.ok(f.perform('pack').ok);assert.equal(f.state().carried,'skewer');
  assert.ok(f.perform('handoff').ok);assert.equal(f.state().carried,null);
  assert.ok(f.perform('cash:'+o.cash).ok);
  assert.equal(f.perform('amount:99').ok,false);
  assert.ok(f.perform('amount:'+o.change).ok);
  assert.equal(f.state().changeGiven,o.change);
  f.engine.update(45,player(f.job.servicePoints.customer));assert.deepEqual(f.earned,[JOB_WAGE_V5]);
});
test('cleaning: pick specific litter, sort according to type and sweep with timer',()=>{
 const f=fixture('cleaning'),items=f.state().order.items;
 for(const item of items)assert.ok(f.perform('pick:'+item.id).ok);
 assert.equal(f.state().collectCount,3);assert.equal(f.state().carried,'trashbag');
 assert.equal(f.perform('organic').ok,false);
 for(const item of items)assert.ok(f.perform(item.category).ok);
 assert.equal(f.state().placedCount,3);
 assert.equal(f.state().carried,null);
 timed(f,'sweep');f.engine.update(45,player(f.job.servicePoints.sweep));assert.deepEqual(f.earned,[JOB_WAGE_V5]);
});
test('delivery: check label, bike distance required, named recipient, signing; cannot teleport or get paid for riding as passenger',()=>{
 const f=fixture('delivery'),o=f.state().order, {pickup,check,handoff}=f.job.servicePoints;
 assert.ok(f.perform('code:'+o.code).ok);assert.equal(f.state().carried,'parcel');
 assert.equal(f.perform('code:'+o.code,player(check)).ok,false);
 f.engine.update(.1,player(pickup,{bike:true}));
 f.engine.update(.1,player(check,{bike:true}));
 assert.equal(f.perform('code:'+o.code,player(check,{bike:true})).ok,false);
 function ride(a,b,extra={}){
   for(let i=0;i<=60;i++){const t=i/60;f.engine.update(.1,player({x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t},{bike:true,...extra}));}
 }
 ride(pickup,check,{riding_on:42});assert.equal(f.state().ridden,0);
 ride(pickup,check);assert.ok(f.perform('code:'+o.code,player(check,{bike:true})).ok);
 ride(check,handoff);assert.equal(f.perform('wrong-recipient',player(handoff,{bike:true})).ok,false);
 assert.ok(f.perform(o.recipient,player(handoff,{bike:true})).ok);assert.equal(f.state().carried,null);
 assert.ok(f.perform('receipt',player(handoff)).ok);
 f.engine.update(45,player(handoff));assert.deepEqual(f.earned,[JOB_WAGE_V5]);
});
test('AFK cannot complete an unfinished shift; leaving area and quitting cancel without pay',()=>{
 const f=fixture('grocery');f.engine.update(100,player(f.job.start));assert.deepEqual(f.earned,[]);
 f.engine.update(5,player({x:9999,z:9999}));assert.equal(f.state().elapsed,45);
 f.engine.update(5,player({x:9999,z:9999}));assert.equal(f.state(),null);assert.equal(f.events.at(-1).kind,'cancel');
 const g=fixture('restaurant');restaurant(g);assert.ok(g.engine.quit());assert.equal(g.state(),null);assert.deepEqual(g.earned,[]);
});
test('customer shifts can continue with next customer before clock expires, and payout only after another full service',()=>{
 const f=fixture('grocery');cashier(f);
 const prev=f.state().customerIndex;
 assert.ok(f.engine.perform('next-customer',player(f.job.servicePoints.counter)).ok);
 assert.equal(f.state().customerIndex,prev+1);
 assert.equal(f.state().completedOrders,1);assert.equal(f.state().scannedCount,0);assert.equal(f.state().received,0);
 f.engine.update(45,player(f.job.servicePoints.counter));assert.deepEqual(f.earned,[]);
 cashier(f);assert.deepEqual(f.earned,[JOB_WAGE_V5]);
});
