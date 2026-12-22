import test from 'node:test';
import assert from 'node:assert/strict';
import { MultiplayerClient } from '../docs/js/net.js';

function setup(href, seed = {}) {
  let serial=0;
  const scheduled=new Map(), intervals=new Map(), sockets=[], channels=[];
  const events=new EventTarget();
  const storage=new Map(Object.entries(seed));
  class Socket extends EventTarget {
    static OPEN=1;
    constructor(url) {
      super(); this.url=url; this.readyState=0; this.sent=[]; sockets.push(this);
    }
    open() { this.readyState=1; this.dispatchEvent(new Event('open')); }
    message(body) { this.dispatchEvent(new MessageEvent('message',{data:JSON.stringify(body)})); }
    close() { this.readyState=3; this.dispatchEvent(new Event('close')); }
    send(text) { this.sent.push(JSON.parse(text)); }
  }
  class Channel {
    constructor(name) { this.name=name; this.sent=[]; channels.push(this); }
    postMessage(data) { this.sent.push(data); }
    close() { this.closed=true; }
  }
  globalThis.window={
    location:new URL(href), BroadcastChannel:Channel,
    localStorage:{getItem:key=>storage.get(key),setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)},
    setTimeout(fn,ms){const id=++serial;scheduled.set(id,{fn,ms});return id;},
    clearTimeout(id){scheduled.delete(id);},
    setInterval(fn,ms){const id=++serial;intervals.set(id,{fn,ms});return id;},
    clearInterval(id){intervals.delete(id);},
    addEventListener:events.addEventListener.bind(events),
    removeEventListener:events.removeEventListener.bind(events),
  };
  globalThis.WebSocket=Socket;
  globalThis.BroadcastChannel=Channel;
  const runTimer=()=>{
    const first=scheduled.entries().next().value;
    assert(first,'missing expected timeout');
    scheduled.delete(first[0]);
    first[1].fn();
    return first[1].ms;
  };
  return {scheduled,intervals,sockets,channels,runTimer,storage,events};
}

test('hosted game chooses its own WSS, gates online on welcome and sends latest offline state', () => {
  const t=setup('https://stage.example.test/game', {ratchaburi_ws_url:'wss://old.example.test/ws'});
  const states=[], welcomes=[];
  const net=new MultiplayerClient({onStatus:mode=>states.push(mode),onWelcome:(...data)=>welcomes.push(data)});
  net.connect();
  const first=t.sockets[0];
  assert.equal(first.url,'wss://stage.example.test/ws');
  first.open();
  net.sendState({x:7,z:9},true);
  assert.equal(net.mode,'connecting'); assert.deepEqual(first.sent,[]);
  first.message({type:'welcome',id:0,players:[]});
  assert.equal(net.mode,'connecting');
  first.message({type:'welcome',id:17,players:[{id:18}]});
  assert.equal(net.mode,'ws');
  assert.deepEqual(welcomes,[[17,[{id:18}]]]);
  assert.deepEqual(first.sent,[{x:7,z:9,type:'state'}]);
  assert.deepEqual(states,['connecting','online']);
  assert.equal(t.scheduled.size,0);
});

test('network errors and stale sockets coalesce; reconnect clears and replaces previous roster', () => {
  const t=setup('https://stage.example.test/');
  const updates=[], leaves=[], resets=[];
  const net=new MultiplayerClient({
    onPlayerUpdate:p=>updates.push(p.id),
    onPlayerLeave:id=>leaves.push(id),
    onDisconnect:info=>resets.push(info),
  });
  net.connect();
  const first=t.sockets[0];
  first.open(); first.message({type:'welcome',id:17,players:[{id:18}]});
  first.message({type:'player_join',player:{id:19}});
  first.dispatchEvent(new Event('error')); first.close();
  assert.equal(t.scheduled.size,1);
  assert.deepEqual(leaves,[18,19]);
  assert.deepEqual(resets,[{mode:'ws',peerIds:[18,19]}]);
  assert.equal(net.playerId,null);
  net.sendState({x:12},true);
  assert.equal(t.runTimer(),1000);
  const second=t.sockets[1];
  first.message({type:'player_state',player:{id:400}});
  second.open(); second.message({type:'welcome',id:21,players:[{id:22}]});
  assert.deepEqual(updates,[19]);
  assert.deepEqual(second.sent,[{x:12,type:'state'}]);
  assert.deepEqual([...net.peers.keys()],[22]);
});

test('missing welcomes retry a bounded five attempts without any online or local claim', () => {
  const t=setup('https://stage.example.test/');
  const modes=[];
  const net=new MultiplayerClient({onStatus:mode=>modes.push(mode)});
  net.connect();
  const delays=[];
  while (t.scheduled.size) {
    assert(t.sockets.length<=5);
    delays.push(t.runTimer());
  }
  assert.deepEqual(delays,[15000,1000,15000,2000,15000,4000,15000,8000,15000]);
  assert.equal(t.sockets.length,5);
  assert.equal(t.channels.length,0);
  assert(!modes.includes('online')&&!modes.includes('local'));
  assert.equal(net.mode,'offline');
});

test('GitHub Pages access is local and changing server retires local rooms and deadlines', () => {
  const t=setup('https://pete.github.io/ratchaburi/');
  const leaves=[];
  const net=new MultiplayerClient({onPlayerLeave:id=>leaves.push(id)});
  net.connect();
  assert.equal(net.mode,'local'); assert.equal(t.sockets.length,0);
  const room=t.channels[0];
  const oldHandler=room.onmessage;
  room.onmessage({data:{type:'hello',id:23,player:{id:23}}});
  net.connect('wss://bridge.example.test/ws');
  assert(room.closed);
  assert.equal(room.sent.at(-1).type,'leave');
  assert.equal(t.intervals.size,0);
  assert.deepEqual(leaves,[23]);
  oldHandler({data:{type:'state',id:24,player:{id:24}}});
  assert.equal(net.peers.size,0);
  assert.equal(t.sockets.length,1);
  net.connect('https://invalid.example.test');
  assert.equal(net.mode,'offline');
  assert.equal(t.scheduled.size,0);
});
