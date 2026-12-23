// Keep job audiovisual effects separate from gameplay, wallet and network-owned state.
import { createRestaurantWorkV6 } from './restaurant-work-v6.js';
import { createCashierWorkV6 } from './cashier-work-v6.js';
import { createFieldWorkV6 } from './field-work-v6.js';
import { createWorkAudioV6 } from './work-audio-v6.js';

const POSE = Object.freeze({
  order:'order',ticket:'ticket','cook-start':'cook',cook:'cook',collect:'pickup',
  serve:'serve',clear:'clear','wash-start':'wash',wash:'wash',rack:'clear',
  'grill-start':'grill',grill:'grill',pack:'bag',handoff:'serve',cash:'cash',change:'change',
  scan:'scan',bag:'bag',receipt:'ticket',pickup:'pickup',sort:'pickup',
  'sweep-start':'sweep',sweep:'sweep'
});
const DURATION = Object.freeze({'cook-start':4.5,'grill-start':4.5,'wash-start':4.5,'sweep-start':4.5});
const asGroup = (maybe) => maybe && typeof maybe.update==='function' ? maybe : null;

export function createWorkEffectsV6({scene,world,avatar,musicBox,store}={}) {
  const controllers=[createRestaurantWorkV6({scene,world,avatar}),createCashierWorkV6({scene,world,avatar,store}),createFieldWorkV6({scene,world,avatar})].map(asGroup).filter(Boolean);
  const audio=createWorkAudioV6({getContext:()=>musicBox.ctx,getBus:()=>musicBox.sfxGain,enabled:()=>musicBox.isPlaying && musicBox.volume>.01});
  let pose=null;
  function event(e) {
    if(!e||!e.kind)return;
    for(const c of controllers)(c.onServiceEvent||c.event||c.handleEvent)?.call(c,e);
    let sound=e.kind;
    if(e.jobId==='cleaning'&&e.kind==='collect')sound='trash';
    if(e.kind==='complete')sound='success';
    if(e.kind==='cook'||e.kind==='grill'||e.kind==='wash'||e.kind==='sweep')sound='plate';
    audio.play(sound);
    if(e.kind==='cancel'||e.kind==='complete'){pose=null;return;}
    const action=POSE[e.kind];
    if(action&&e.jobId!=='delivery'){
      pose={action,elapsed:0,duration:DURATION[e.kind]??.75};
    }
  }
  function update(state,dt,player) {
    for(const c of controllers)c.update(state,dt,player);
    if(!state||player?.moving||player?.bike||player?.riding_on){pose=null;return;}
    if(pose){pose.elapsed+=Math.min(.1,Math.max(0,dt));if(pose.elapsed>=pose.duration)pose=null;}
  }
  function getPose(){return pose?{action:pose.action,progress:pose.elapsed/pose.duration}:{}}
  function dispose(){pose=null;for(const c of controllers)c.dispose?.()}
  return {event,update,getPose,dispose};
}
