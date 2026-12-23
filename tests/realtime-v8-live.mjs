// Run explicitly against a disposable, loopback-only V8 Rust server:
// node tests/realtime-v8-live.mjs http://127.0.0.1:18776
import assert from 'node:assert/strict';
const origin=new URL(process.argv[2]||'http://127.0.0.1:18776');
assert.equal(origin.hostname,'127.0.0.1','Never load test a live host');
const url=`ws://127.0.0.1:${origin.port}/ws`;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const peers=[];
async function until(fn,label,timeout=3000){
 const start=Date.now();
 while(Date.now()-start<timeout){const value=fn();if(value)return value;await sleep(15);}
 throw Error('Timed out: '+label);
}
async function peer(){
 const messages=[];const ws=new WebSocket(url);
 ws.addEventListener('message',e=>messages.push(JSON.parse(e.data)));
 const p={ws,messages,send:o=>ws.send(JSON.stringify(o)),clear:()=>messages.splice(0)};
 peers.push(p);
 const welcome=await until(()=>messages.find(m=>m.type==='welcome'),'welcome');
 p.id=welcome.id;p.welcome=welcome;
 return p;
}
function containsState(p,id,fn=()=>true){
 return p.messages.some(m=>(m.type==='snapshot'?m.players:m.player?[m.player]:[]).some(x=>x.id===id&&fn(x)));
}
try{
 const a=await peer(),b=await peer(),c=await peer();
 await until(()=>b.messages.some(m=>m.type==='player_join'&&m.player.id===c.id),'initial nearby join');
 for(const [p,x] of [[a,0],[b,8],[c,500]])p.send({type:'state',protocol:2,x,z:0,name:'P'+p.id});
 await until(()=>b.messages.some(m=>m.type==='player_leave'&&m.id===c.id&&m.reason==='range'),'range leave');
 await until(()=>a.messages.some(m=>m.type==='online_count'&&m.online===3),'global count remains 3');
 a.clear();b.clear();c.clear();
 a.send({type:'state',protocol:2,x:1,z:0,bike:true,held:'fishbucket',gender:'female',shirt:'#112233'});
 await until(()=>containsState(b,a.id,p=>p.gender==='female'&&p.bike&&p.held==='fishbucket'),'snapshot data');
 await sleep(200);assert(!containsState(c,a.id),'distant movement leaked');
 const sent=b.messages.filter(m=>m.type==='snapshot').length;
 await sleep(350);assert.equal(b.messages.filter(m=>m.type==='snapshot').length,sent,'unchanged idle snapshots');
 b.clear();
 a.send({type:'chat',text:'สวัสดี'});a.send({type:'chat',text:'สวัสดี'});
 await until(()=>b.messages.filter(m=>m.type==='player_event').length===2,'two repeated chat events');
 assert.notEqual(b.messages[0].eventId,b.messages[1].eventId);
 assert(!c.messages.some(m=>m.type==='player_event'),'out of range chat leaked');
 a.clear();b.clear();
 c.send({type:'state',protocol:2,x:124,z:0});
 await until(()=>a.messages.some(m=>m.type==='player_join'&&m.player.id===c.id),'AOI enter');
 c.send({type:'state',protocol:2,x:150,z:0});
 await sleep(250);
 assert(!a.messages.some(m=>m.type==='player_leave'&&m.id===c.id),'hysteresis failed');
 c.send({type:'state',protocol:2,x:160,z:0});
 await until(()=>a.messages.some(m=>m.type==='player_leave'&&m.id===c.id&&m.reason==='range'),'AOI leave');
 a.clear();
 c.ws.close();
 await until(()=>a.messages.some(m=>m.type==='online_count'&&m.online===2),'global count disconnect');
 // Malformed JSON cannot smuggle a position from an escaped chat string.
 b.clear();a.send({type:'chat',text:'"x":999'});a.ws.send('{"type":"state","x":9,"x":777}');
 await until(()=>b.messages.some(m=>m.type==='player_event'&&m.text==='"x":999'),'quoted chat literal');
 await sleep(250);assert(!containsState(b,a.id,p=>p.x===777||p.x===999));
 // A V7-shaped client never advertises protocol=2 and still receives
 // individual player_state packets and can send legacy embedded chat.
 const legacy=await peer();legacy.send({type:'state',x:3,z:0,name:'Legacy',gender:'male',held:'fishbucket'});
 await until(()=>containsState(a,legacy.id,p=>p.name==='Legacy'&&p.held==='fishbucket'),'legacy state enters v8');
 legacy.clear();a.clear();
 a.send({type:'state',protocol:2,x:2,z:0});
 await until(()=>legacy.messages.some(m=>m.type==='player_state'&&m.player.id===a.id&&m.player.x===2),'legacy receives individual state');
 legacy.send({type:'state',x:3,z:0,chat:'legacy hello'});
 legacy.send({type:'state',x:3,z:0,chat:'legacy hello'});
 await until(()=>a.messages.some(m=>m.type==='player_event'&&m.id===legacy.id&&m.text==='legacy hello'),'legacy chat enters v8');
 await sleep(200);assert.equal(a.messages.filter(m=>m.type==='player_event'&&m.id===legacy.id).length,1);
 legacy.clear();a.send({type:'emote',text:'bell'});
 await until(()=>legacy.messages.some(m=>m.type==='player_state'&&m.player.id===a.id&&m.player.emote==='bell'),'v8 emote enters legacy');
 legacy.ws.close();
 await until(()=>a.messages.some(m=>m.type==='online_count'&&m.online===2),'legacy disconnect');
 const health=await (await fetch(new URL('/health',origin))).json();
 assert.equal(health.online,2);assert.equal(health.net.tickMs,100);
 assert(health.net.ticks>0&&health.net.bytesOutWs>0&&health.net.rejectedFrames>0);
 console.log(JSON.stringify({pass:true,checks:['3 real clients','global presence vs AOI','hysteresis','movement fields','no unchanged snapshots','duplicate chat reliable','distant chat excluded','malformed JSON rejected','legacy V7 state/chat compatibility'],health},null,2));
}finally{for(const {ws} of peers)ws.close();}
