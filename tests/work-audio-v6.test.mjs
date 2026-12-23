import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorkAudioV6, WORK_FOLEY, resolveWorkSound} from '../docs/js/work-audio-v6.js';
test('distinct kitchen, dishwash, cashier and cleaning sounds route through current bus',()=>{
  let nodes=0,starts=0,stops=0,connected=0,enabled=true;
  const param={setValueAtTime(){},exponentialRampToValueAtTime(v){assert.ok(v>0)}};
  const node=()=>({gain:param,frequency:param,Q:{value:0},connect(){connected++;return this},disconnect(){},start(){starts++},stop(){stops++}});
  const context={state:'running',currentTime:1,sampleRate:8000,createBuffer(){nodes++;return{getChannelData:()=>new Float32Array(16000)}},createGain:node,createOscillator:node,createBufferSource:node,createBiquadFilter:node};
  const player=createWorkAudioV6({getContext:()=>context,getBus:()=>node(),enabled:()=>enabled});
  for(const cue of ['cooking','wash-dishes','scan-item','bag-item','give-change','sweep'])assert.equal(player.play(cue),true,cue);
  assert.equal(nodes,1,'reuse noise buffer');assert.equal(starts,stops);assert.ok(connected>starts);
  assert.notDeepEqual(WORK_FOLEY.cook,WORK_FOLEY.scan);
  assert.equal(resolveWorkSound('unknown'),null);assert.equal(player.play('unknown'),false);
  enabled=false;assert.equal(player.play('cook'),false);enabled=true;context.state='suspended';assert.equal(player.play('cook'),false);
});
