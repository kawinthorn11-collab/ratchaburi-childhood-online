// Soft diegetic work sounds on the existing music-box SFX bus. No new audio context.
const HISS = (at,duration,frequency,volume=.08,end=frequency) => ({type:'noise',at,duration,frequency,end,volume});
const TONE = (at,duration,frequency,volume=.06,end=frequency,wave='sine') => ({type:wave,at,duration,frequency,end,volume});
export const WORK_FOLEY = Object.freeze({
  order: [HISS(0,.12,2800,.05),HISS(.14,.08,3200,.04),TONE(.23,.08,740,.035)],
  ticket: [HISS(0,.20,2300,.07),TONE(.19,.07,540,.045)],
  prep: [HISS(0,.11,1200,.05),TONE(.03,.08,140,.045,90),HISS(.20,.12,1300,.05)],
  cook: [HISS(0,1.55,3150,.13,4900),HISS(.06,.11,7000,.07),HISS(.30,.18,5400,.07),HISS(.68,.21,6100,.07),HISS(1.10,.18,5300,.06),HISS(1.55,1.4,3750,.105,5400),HISS(2.12,.17,6600,.065),HISS(3.02,1.22,3250,.09,4700),HISS(3.53,.16,5800,.07)],
  grill: [HISS(0,1.4,2900,.10,3900),HISS(.16,.11,7700,.095),HISS(.65,.18,6500,.07),HISS(1.45,1.4,3200,.09,4400),HISS(2.12,.12,6500,.07),HISS(2.95,1.28,2800,.085,4100)],
  flip: [HISS(0,.55,4400,.1,3300),TONE(.10,.09,410,.045,200,'triangle')],
  plate: [TONE(0,.20,1420,.045,1190,'triangle'),TONE(.18,.15,960,.05,860,'triangle'),HISS(.2,.17,1200,.035)],
  serve: [TONE(0,.17,1200,.045,1050,'triangle'),TONE(.14,.12,820,.04),TONE(.28,.19,690,.045)],
  clear: [TONE(0,.18,1720,.04,1600,'triangle'),TONE(.16,.22,1170,.04,950,'triangle')],
  wash: [HISS(0,1.30,3800,.12,6800),HISS(.25,.35,1500,.08),HISS(.80,.25,2600,.07),TONE(1.18,.13,800,.035),HISS(1.42,1.25,4700,.10,5600),HISS(2.02,.32,2200,.06),HISS(2.83,1.20,4100,.1,6300),TONE(4.1,.15,970,.04)],
  scan: [TONE(0,.085,1420,.08,1420),TONE(.09,.10,1850,.065)],
  bag: [HISS(0,.21,2300,.08,4200),HISS(.22,.18,1500,.07,3100),HISS(.41,.17,2800,.07)],
  cash: [HISS(0,.17,1200,.07,500),TONE(.14,.12,1500,.05),TONE(.26,.18,1030,.04)],
  change: [TONE(0,.16,2150,.055,1700,'triangle'),TONE(.15,.19,1980,.05,1440,'triangle'),TONE(.28,.19,1430,.04,1100,'triangle')],
  receipt: [HISS(0,.33,1450,.07,2300),HISS(.39,.18,3200,.05),TONE(.54,.14,910,.035)],
  stock: [HISS(0,.22,1040,.07,400),TONE(.21,.09,160,.045,96)],
  pickup: [HISS(0,.24,1600,.07),TONE(.21,.13,410,.05,520)],
  deliver: [HISS(0,.19,2300,.06),TONE(.18,.13,740,.045),TONE(.32,.18,940,.045)],
  sweep: [HISS(0,.25,1050,.085,1850),HISS(.32,.26,1300,.07,850),HISS(.64,.26,1450,.08,2000),HISS(1.14,.25,1100,.07,1850),HISS(1.64,.25,1300,.07,850),HISS(2.14,.25,1450,.07,1900),HISS(2.64,.25,1100,.07,1850),HISS(3.14,.25,1300,.05,850),HISS(3.64,.25,1600,.06,1900)],
  trash: [HISS(0,.21,2000,.08,1400),HISS(.24,.18,2600,.07),TONE(.42,.11,220,.045)],
  success: [TONE(0,.14,660,.045),TONE(.14,.20,880,.05),TONE(.28,.27,1047,.035)],
  mistake: [TONE(0,.18,310,.04,240),TONE(.18,.16,200,.035)],
});
const aliases = {
  'take-order':'order','take_order':'order','order-taken':'order','order_taken':'order','customer-order':'order',
  'send-ticket':'ticket','send_ticket':'ticket','chop':'prep','prepare':'prep','cooking':'cook','start-cook':'cook','wash-start':'wash','sweep-start':'sweep','pack':'bag','rack':'clear','collect':'pickup','customer':'order','check':'scan','sort':'trash','eat':'serve',
  'cook-start':'cook','cook_start':'cook','grill-start':'grill','grill_start':'grill','grilling':'grill','turn':'flip',
  'serve-food':'serve','serve_food':'serve','served':'serve','collect-dishes':'clear','collect_dishes':'clear',
  'clear-table':'clear','clear_table':'clear','dirty-dishes':'clear','wash-dishes':'wash','wash_dishes':'wash',
  'dishwashing':'wash','washing':'wash','scan-item':'scan','scan_item':'scan','barcode':'scan','bag-item':'bag','bag_item':'bag',
  'receive-cash':'cash','receive_cash':'cash','payment':'cash','accept-payment':'cash','give-change':'change','give_change':'change',
  'cash-change':'change','checkout':'receipt','print-receipt':'receipt','print_receipt':'receipt','restock':'stock',
  'pick-up':'pickup','parcel':'pickup','hand-off':'deliver','handoff':'deliver','delivery':'deliver',
  'clean':'sweep','sweeping':'sweep','collect-trash':'trash','collect_trash':'trash','sort-trash':'trash','sort_trash':'trash',
  'completed':'success','complete':'success','paid':'success','payout':'success','wrong':'mistake','error':'mistake',
};
export const resolveWorkSound = name => Object.hasOwn(WORK_FOLEY,name) ? name : aliases[name] || null;

export function createWorkAudioV6({getContext,getBus,enabled=()=>true}={}) {
  let noiseContext=null, noise=null;
  function play(name) {
    const cue=resolveWorkSound(name);
    const context=getContext?.(), bus=getBus?.();
    if(!cue||!enabled()||!bus||context?.state!=='running')return false;
    if(noiseContext!==context){
      noiseContext=context;
      noise=context.createBuffer(1,Math.ceil(context.sampleRate*2),context.sampleRate);
      const dst=noise.getChannelData(0);
      for(let i=0;i<dst.length;i++)dst[i]=Math.random()*2-1;
    }
    for(const note of WORK_FOLEY[cue]){
      const start=context.currentTime+note.at,stop=start+note.duration;
      const env=context.createGain();
      env.gain.setValueAtTime(.0001,start);
      env.gain.exponentialRampToValueAtTime(note.volume,start+Math.min(.035,note.duration*.2));
      env.gain.exponentialRampToValueAtTime(.0001,stop);
      let source,filter;
      if(note.type==='noise'){
        source=context.createBufferSource();source.buffer=noise;
        filter=context.createBiquadFilter();filter.type='bandpass';filter.Q.value=.75;
        filter.frequency.setValueAtTime(note.frequency,start);
        filter.frequency.exponentialRampToValueAtTime(Number(note.end),stop);
        source.connect(filter);filter.connect(env);
      } else {
        source=context.createOscillator();source.type=note.type;
        source.frequency.setValueAtTime(note.frequency,start);
        source.frequency.exponentialRampToValueAtTime(Number(note.end),stop);
        source.connect(env);
      }
      env.connect(bus);
      source.onended=()=>{source.disconnect();filter?.disconnect();env.disconnect();};
      source.start(start);source.stop(stop);
    }
    return true;
  }
  return {play};
}
