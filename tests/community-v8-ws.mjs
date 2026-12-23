// Run only on an isolated LOCAL candidate. Node >=22 (native WebSocket).
// Exercises real WebSocket messages, not mocks, and is never a production load driver.
import assert from 'node:assert/strict';
const base=new URL(process.argv[2]||'http://127.0.0.1:18771');
assert(['127.0.0.1','localhost','[::1]'].includes(base.hostname)&&base.protocol==='http:','Local test server required');
const url=new URL('/ws',base);url.protocol='ws:';
const clients=[];
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function client(){
  const ws=new WebSocket(url), messages=[];
  clients.push(ws);
  ws.addEventListener('message',e=>{messages.push(JSON.parse(e.data));});
  return {ws,messages,send(data){ws.send(JSON.stringify(data));},
    action(kind,extra={}){this.send({type:'community_action',kind,...extra})},
    async wait(pred,after=0){for(let i=0;i<80;i++){const x=messages.slice(after).find(pred);if(x)return x;await sleep(75);}
      throw Error('Timeout; last messages '+JSON.stringify(messages.slice(-3)))}
  };
}
const kind=(k,extra=()=>true)=>m=>m.type==='community_event'&&m.kind===k&&extra(m);
const points=[['pavilion',-15,15],['riverside',-6,18],['dragon-bank',15,18],['red-gate',32,18],['pier-bank',62,19]];
async function move(c,x,z){c.send({type:'state',x,z,rot:0,moving:false,bike:false});await sleep(140);}
async function status(c){const n=c.messages.length;c.action('status');return c.wait(kind('cleanup_state'),n);}
async function cleanup(c,point,expected){
  const n=c.messages.length;c.action('cleanup',{point}); const m=await c.wait(kind('cleanup_ack'),n);
  assert.equal(m.ok,expected);return m;
}
try {
  const a=client(), aw=await a.wait(m=>m.type==='welcome');
  const b=client(), bw=await b.wait(m=>m.type==='welcome');
  assert.notEqual(aw.id,bw.id);
  const sa=await status(a);assert.equal(sa.goal,10);assert.equal(sa.total,0);
  await status(b);
  assert.equal((await cleanup(a,'pavilion',false)).reason,'far');
  await move(a,-15,15);await move(b,-15,15);
  let mark=a.messages.length, bm=b.messages.length;
  a.action('invite',{target:bw.id});
  assert.equal((await a.wait(kind('invite_result',e=>e.target===bw.id),mark)).reason,'sent');
  const invite=await b.wait(kind('invite',e=>e.from===aw.id),bm);
  assert.equal(invite.from,aw.id);
  mark=a.messages.length;bm=b.messages.length;
  b.action('invite_accept',{target:aw.id});
  const party=await a.wait(kind('party_state',m=>m.members.length===2),mark);
  assert(party.members.some(m=>m.id===bw.id));await b.wait(kind('party_state',m=>m.members.length===2),bm);
  bm=b.messages.length;
  const first=await cleanup(a,'pavilion',true);
  assert.deepEqual(first.mine,['pavilion']);
  const other=await b.wait(kind('cleanup_state',m=>m.total===1),bm);
  assert.deepEqual(other.mine,[]);
  assert.equal((await cleanup(a,'pavilion',false)).reason,'duplicate');
  for(const [point,x,z] of points.slice(1)){await move(a,x,z);await cleanup(a,point,true);}
  const afterA=await status(a);assert.equal(afterA.total,5);
  for(const [point,x,z] of points){await move(b,x,z);await cleanup(b,point,true);}
  const end=await status(a);assert.equal(end.total,10);assert.equal(end.mine.length,5);
  assert.equal((await cleanup(b,'pier-bank',false)).reason,'complete');
  mark=a.messages.length;b.action('party_leave');
  await a.wait(kind('party_state',m=>m.members.length===0),mark);
  console.log('PASS two real WS clients: proximity, consent, shared cleanup progress, duplicate protection, complete at two players, party leave');
} finally {for(const ws of clients)ws.close();}
