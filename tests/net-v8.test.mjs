import assert from 'node:assert/strict';
import test from 'node:test';
import {MultiplayerClient} from '../docs/js/net.js';

function setup(){
 let now=0; const sockets=[],channels=[],events=new EventTarget();
 Object.defineProperty(globalThis,'performance',{configurable:true,value:{now:()=>now}});
 class Socket extends EventTarget {
   static OPEN=1;
   constructor(){super();this.readyState=1;this.sent=[];this.bufferedAmount=0;sockets.push(this);}
   send(data){this.sent.push(JSON.parse(data));}
   message(data){this.dispatchEvent(new MessageEvent('message',{data:JSON.stringify(data)}));}
   close(){this.readyState=3;this.dispatchEvent(new Event('close'));}
 }
 class Channel{constructor(){this.sent=[];channels.push(this);}postMessage(data){this.sent.push(data);}close(){}}
 globalThis.WebSocket=Socket;globalThis.BroadcastChannel=Channel;
 globalThis.window={location:new URL('https://example.test/'),BroadcastChannel:Channel,
   localStorage:{getItem:()=>null,setItem:()=>{},removeItem:()=>{}},
   setTimeout:()=>1,clearTimeout:()=>{},setInterval:()=>2,clearInterval:()=>{},
   addEventListener:events.addEventListener.bind(events),removeEventListener:events.removeEventListener.bind(events)};
 return {sockets,channels,advance:ms=>{now+=ms;}};
}
test('v8 movement is 10Hz change-only with heartbeat, explicit social repeats and stale social stripped',()=>{
 const t=setup();const events=[];const n=new MultiplayerClient({onPlayerEvent:e=>events.push(e)});
 const state={x:0,z:1,moving:false,name:'P',chat:'stale',emote:'stale'};
 n.connect();n.sendState(state,true);
 const ws=t.sockets[0];ws.message({type:'welcome',protocol:2,id:1,online:5,players:[{id:2}]});
 assert.equal(n.protocol,2);assert.equal(n.onlineCount,5);
 assert.equal(ws.sent.length,1);assert.equal(ws.sent[0].protocol,2);assert.equal(ws.sent[0].chat,undefined);
 for(let i=0;i<60;i++){t.advance(16);n.sendState(state);}
 assert.equal(ws.sent.length,1);
 state.x=1;t.advance(100);n.sendState(state);assert.equal(ws.sent.length,2);
 state.x=2;t.advance(50);n.sendState(state);assert.equal(ws.sent.length,2);
 t.advance(50);n.sendState(state);assert.equal(ws.sent.at(-1).x,2);
 assert(n.sendSocial('chat','สวัสดี'));assert(n.sendSocial('chat','สวัสดี'));
 assert.deepEqual(ws.sent.slice(-2),[{type:'chat',text:'สวัสดี'},{type:'chat',text:'สวัสดี'}]);
 ws.message({type:'player_event',kind:'chat',id:2,text:'hello',eventId:1});
 ws.message({type:'player_event',kind:'chat',id:2,text:'hello',eventId:2});
 assert.deepEqual(events.map(e=>e.eventId),[1,2]);
 t.advance(5000);n.sendState(state);assert.equal(ws.sent.at(-1).type,'state');
});

test('congested movement is discarded, bounded reliable events queue and flush before latest state',()=>{
 const t=setup(),reject=[];const n=new MultiplayerClient({onSendRejected:e=>reject.push(e)});
 n.connect();const ws=t.sockets[0];ws.message({type:'welcome',protocol:2,id:1,online:1,players:[]});ws.sent.length=0;
 ws.bufferedAmount=65536;
 assert(n.sendSocial('chat','one'));assert(n.sendCommunityAction({kind:'status'}));
 for(let i=0;i<20;i++){t.advance(100);n.sendState({x:i});}
 assert.equal(ws.sent.length,0);assert.equal(n.pendingReliable.length,2);
 ws.bufferedAmount=0;t.advance(100);n.sendState({x:40});
 assert.deepEqual(ws.sent,[{type:'chat',text:'one'},{kind:'status',type:'community_action'},{x:40,protocol:2,type:'state'}]);
 ws.bufferedAmount=99999;
 for(let i=0;i<32;i++)assert(n.sendSocial('emote','bell'));
 assert.equal(n.sendSocial('chat','overflow'),false);
 ws.close();assert.equal(n.pendingReliable.length,0);assert.deepEqual(reject,[{reason:'disconnect',count:32}]);
});

test('AOI snapshots and leaves preserve global presence and community callback',()=>{
 const t=setup(),presence=[],updates=[],leaves=[],community=[];
 const n=new MultiplayerClient({onPresence:n=>presence.push(n),onPlayerUpdate:p=>updates.push(p.id),onPlayerLeave:(id,meta)=>leaves.push([id,meta]),onCommunityEvent:e=>community.push(e)});
 n.connect();const ws=t.sockets[0];ws.message({type:'welcome',protocol:2,id:1,online:7,players:[{id:2}]});
 ws.message({type:'snapshot',players:[{id:2},{id:3}]});
 ws.message({type:'player_leave',id:2,reason:'range'});
 assert.equal(n.onlineCount,7);assert.deepEqual(updates,[2,3]);assert.deepEqual(leaves,[[2,{reason:'range'}]]);
 ws.message({type:'online_count',online:6});assert.deepEqual(presence,[7,6]);
 ws.message({type:'community_event',kind:'status',parties:[]});assert.equal(community.length,1);
});

test('local broadcast preserves idle heartbeat and explicit event delivery without global online claim',()=>{
 const t=setup(),received=[];window.location=new URL('https://pete.github.io/game');
 const n=new MultiplayerClient({onPlayerEvent:e=>received.push(e)});
 n.connect();const ch=t.channels[0];
 n.sendState({x:1},true);ch.onmessage({data:{type:'hello',id:91,player:{id:91,x:2}}});
 assert.equal(n.mode,'local');assert.equal(n.isOnline,false);
 assert(n.sendSocial('chat','test'));assert.equal(ch.sent.at(-1).type,'social');
 ch.onmessage({data:{type:'social',id:91,kind:'chat',text:'hi',eventId:1}});
 assert.equal(received[0].text,'hi');assert.equal(n.sendCommunityAction({kind:'status'}),false);
 const count=ch.sent.length;t.advance(5000);n.sendState({x:1});assert.equal(ch.sent.length,count+1);
});
