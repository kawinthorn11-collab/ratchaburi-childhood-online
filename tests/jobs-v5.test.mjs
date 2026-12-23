import test from 'node:test';
import assert from 'node:assert/strict';
import { createJobShiftV5, JOBS_V5, JOB_WAGE_V5 } from '../docs/js/jobs-v5.js';

function at(step, {bike=false}={}) { return {x:step.x,z:step.z,bike,y:0}; }
function fixture(options={}) {
  const earned=[], events=[];
  const shift=createJobShiftV5({...options,earn:amount=>earned.push(amount),task:event=>events.push(event)});
  return {shift,earned,events};
}
test('all six jobs have distinct, finite stations',()=>{
  assert.equal(new Set(JOBS_V5.map(j=>j.id)).size,6);
  for(const job of JOBS_V5) {
    assert.equal(job.steps.length,3);
    assert.equal(new Set(job.steps.map(({x,z})=>x+','+z)).size,3);
    assert.ok(job.steps.every(({x,z})=>Number.isFinite(x)&&Number.isFinite(z)));
  }
});
test('restaurant requires sequential interactions and 45 seconds, pays once',()=>{
  const {shift,earned,events}=fixture();
  const job=JOBS_V5[0], [a,b,c]=job.steps;
  assert.equal(shift.start(job.id,at(c)),false);
  assert.equal(shift.interact(at(a)),true); // start job
  assert.equal(shift.interact(at(c)),false);
  assert.equal(shift.getState().index,0);
  for(const step of [a,b,c])assert.equal(shift.interact(at(step)),true);
  assert.equal(shift.getState().awaitingTime,true);
  assert.equal(events.length,3);
  shift.update(44,at(c));assert.deepEqual(earned,[]);
  shift.update(1,at(c));assert.deepEqual(earned,[JOB_WAGE_V5]);
  shift.update(90,at(c));assert.deepEqual(earned,[4338]);
});
test('grocery does not pay for AFK during an unfinished shift',()=>{
  const {shift,earned}=fixture();
  const job=JOBS_V5[2], [a,b,c]=job.steps;
  assert.ok(shift.start(job.id,at(a)));
  shift.update(100,at(a));assert.deepEqual(earned,[]);
  for(const step of [a,b,c])assert.ok(shift.interact(at(step)));
  assert.deepEqual(earned,[4338]);
  assert.equal(shift.getState(),null);
});
test('voluntary exit forfeits payment even when steps already complete',()=>{
  const {shift,earned}=fixture({duration:12});
  const job=JOBS_V5[4];
  assert.ok(shift.start(job.id,at(job.steps[0])));
  for(const step of job.steps)assert.ok(shift.interact(at(step)));
  shift.update(11,at(job.steps[2]));
  assert.ok(shift.quit());shift.update(2,at(job.steps[2]));
  assert.deepEqual(earned,[]);
});
test('delivery rejects walking, teleport and bike passengers; accepts accumulated travelled distance',()=>{
  const {shift,earned}=fixture();
  const job=JOBS_V5[3], [a,b,c]=job.steps;
  assert.ok(shift.start(job.id,at(a)));
  assert.ok(shift.interact(at(a)));
  shift.update(45,at(a));assert.deepEqual(earned,[]);
  assert.ok(shift.interact(at(b)));assert.equal(shift.getState().index,1);
  shift.update(.05,at(a,{bike:true}));
  shift.update(.05,at(b,{bike:true}));
  assert.ok(shift.interact(at(b,{bike:true})));assert.equal(shift.getState().index,1);
  function ride(p,q,extra={}) {
    for(let i=0;i<=50;i++){const f=i/50;shift.update(.1,{x:p.x+(q.x-p.x)*f,z:p.z+(q.z-p.z)*f,bike:true,...extra});}
  }
  ride(a,b,{riding_on:42});assert.equal(shift.getState().ridden,0);
  ride(a,b);assert.ok(shift.interact(at(b,{bike:true})));assert.equal(shift.getState().index,2);
  ride(b,c);assert.ok(shift.interact(at(c,{bike:true})));assert.deepEqual(earned,[4338]);
});

test('leaving a work area pauses the clock and cancels the shift after 10 seconds without pay',()=>{
 const paid=[];const notices=[];const shift=createJobShiftV5({earn:n=>paid.push(n),notify:t=>notices.push(t)});
 const job=JOBS_V5.find(j=>j.id==='restaurant');
 assert(shift.start(job.id,job.steps[0]));
 shift.update(3,job.steps[0]);
 shift.update(5,{x:1000,z:1000});
 assert.equal(shift.getState().elapsed,3);
 shift.update(5,{x:1000,z:1000});
 assert.equal(shift.getState(),null);assert.deepEqual(paid,[]);
 assert(notices.some(t=>t.includes('ไม่ได้ค่าจ้าง')));
});
