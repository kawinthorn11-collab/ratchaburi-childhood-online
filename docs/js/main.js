import * as THREE from '../vendor/three.module.min.js';
import { buildRatchaburiWorld, MEMORY_ITEMS_DEF, QUESTS_DEF } from './world.js';
import { PixelCharacter } from './player.js';
import { preloadAvatars, avatarGender } from './avatar-v7.js';
preloadAvatars();
import { MusicBoxPlayer } from './musicbox.js';
import { MultiplayerClient } from './net.js';
import { buildExtras, inPier, PIER } from './extras.js';
import { createCollisionWorld } from './collision.js';
import { menuFor, heldDish, dishKey, diningSeat } from './menus.js';
import { buildEldersV3 } from './elders-v3.js';
import { createNpcDialog } from './npc-dialog.js';
import { buildPlazaDetails } from './plaza-detail.js';
import { buildConvenienceV4 } from './convenience-v4.js';
import { buildNeighborhoodShopsV4 } from './neighborhood-shops-v4.js';
import { buildCommunityV4 } from './community-v4.js';
import { createShopV4 } from './shop-v4.js';
import { preloadSignFonts } from './signcraft.js';
import { createLifeModel,createLifeHud } from './life-v5.js';
import { buildBathroomsV5,createBathroomController } from './bathrooms-v5.js';
import { createJobsV5 } from './jobs-v5.js';
import { createWorkEffectsV6 } from './work-effects-v6.js';
import { buildRobinsonLobbyV5 } from './robinson-lobby-v5.js';
import { createLifeAudioV5 } from './life-audio-v5.js';
import { createOrbitCamera, createJoystickInput, orbitPosition } from './camera-v6.js';
import { restoreHeldMeal,persistHeldMeal,nutritionForDish,buyDish } from './food-life-v5.js';
import { createPerfMetrics,writeText,remoteCouldBeVisible } from './perf-v8.js';
import { createCommunityV8 } from './community-v8.js';

// --- DOM References ---
const canvas = document.getElementById('game-canvas');
const btnLockLandscape = document.getElementById('btn-lock-landscape');
const btnAllowPortrait = document.getElementById('btn-allow-portrait');
const portraitHint = document.getElementById('portrait-hint');
const titleOverlay = document.getElementById('title-overlay');
const hudTop = document.getElementById('hud-top');
const hudBottom = document.getElementById('hud-bottom');
const mobileControls = document.getElementById('mobile-controls');
const locationLabel = document.getElementById('location-label');
const onlineBadge = document.getElementById('online-badge');
const robinsonDistEl = document.getElementById('robinson-dist');
const memoryBadge = document.getElementById('memory-badge');
const fpsBadge = document.getElementById('fps-badge');
const toastBanner = document.getElementById('toast-banner');
const tandemPrompt = document.getElementById('tandem-prompt');
const interactPrompt = document.getElementById('interact-prompt');
const talkPrompt = document.getElementById('npc-talk-button');
const consumePrompt=document.getElementById('consume-button');
const jobActionButton=document.getElementById('job-action-button');
const genderPicker=document.getElementById('gender-picker');
const bathStatus=document.getElementById('bath-status'),bathStatusLabel=document.getElementById('bath-status-label'),bathStatusProgress=document.getElementById('bath-status-progress'),bathStatusPrivacy=document.getElementById('bath-status-privacy');
const shopGuideButton=document.getElementById('shop-guide');
const foodMenu = document.getElementById('food-menu');
const foodMenuTitle = document.getElementById('food-menu-title');
const foodMenuStory = document.getElementById('food-menu-story');
const foodMenuItems = document.getElementById('food-menu-items');
document.getElementById('food-menu-close').addEventListener('click', () => foodMenu.close());

const nicknameInput = document.getElementById('nickname-input');
const shirtPicker = document.getElementById('shirt-picker');
const musicStartCheck = document.getElementById('music-start-check');
const btnEnter = document.getElementById('btn-enter');

// Audio UI
const btnMusic = document.getElementById('btn-music');
const volumePopover = document.getElementById('volume-popover');
const trackNameLabel = document.getElementById('track-name-label');
const btnToggleMusic = document.getElementById('btn-toggle-music');
const btnNextTrack = document.getElementById('btn-next-track');
const volumeSlider = document.getElementById('volume-slider');
const volumeValue = document.getElementById('volume-value');
const ambienceCheck = document.getElementById('ambience-check');

// Quest UI
const btnTime = document.getElementById('btn-time');
const timePill = document.getElementById('time-pill');
const btnQuests = document.getElementById('btn-quests');
const questDonePill = document.getElementById('quest-done-pill');
const questTracker = document.getElementById('quest-tracker');
const questTrackerTitle = document.getElementById('quest-tracker-title');
const questTrackerDesc = document.getElementById('quest-tracker-desc');
const questModal = document.getElementById('quest-modal');
const btnCloseQuest = document.getElementById('btn-close-quest');
const questListEl = document.getElementById('quest-list');

// Notebook & Connection UI
const btnNotebook = document.getElementById('btn-notebook');
const notebookModal = document.getElementById('notebook-modal');
const btnCloseNotebook = document.getElementById('btn-close-notebook');
const memoryListEl = document.getElementById('memory-list');
const btnConn = document.getElementById('btn-conn');
const connDot = document.getElementById('conn-dot');
const connModal = document.getElementById('conn-modal');
const btnCloseConn = document.getElementById('btn-close-conn');
const connStatusText = document.getElementById('conn-status-text');
const wsUrlInput = document.getElementById('ws-url-input');
const btnConnectWs = document.getElementById('btn-connect-ws');
const chatForm = document.getElementById('chat-form');
const chatInput = document.getElementById('chat-input');

// Mobile Touch UI
const joystickZone = document.getElementById('joystick-zone');
const joystickKnob = document.getElementById('joystick-knob');
const touchJump = document.getElementById('touch-jump');
const touchBike = document.getElementById('touch-bike');
const touchTandem = document.getElementById('touch-tandem');
const touchEmote = document.getElementById('touch-emote');

// --- Rotate by choice, not by forcing unsupported browser APIs ---
let portraitAllowed=false;
try { portraitAllowed=sessionStorage.getItem('ratchaburi-portrait-ok')==='yes'; } catch (_) {}
function checkOrientation() {
  const isPortrait = window.innerHeight > window.innerWidth;
  document.body.classList.toggle('is-portrait', isPortrait);
  document.body.classList.toggle('portrait-allowed', portraitAllowed);
}
function allowPortrait() {
  portraitAllowed=true;
  try { sessionStorage.setItem('ratchaburi-portrait-ok','yes'); } catch (_) {}
  checkOrientation();
}
checkOrientation();
window.addEventListener('resize', checkOrientation);
window.addEventListener('orientationchange', checkOrientation);
btnAllowPortrait.addEventListener('click', allowPortrait);
async function tryLockLandscape() {
  // iPhone Safari does not support orientation lock; don't leave the
  // player stuck at a fullscreen prompt that cannot work on their device.
  if(typeof screen.orientation?.lock!=='function'){
    portraitHint.textContent='เปิดการหมุนหน้าจอในศูนย์ควบคุมมือถือ แล้วหมุนเครื่อง หรือลองเล่นแนวตั้งต่อได้เลย';
    return;
  }
  try {
    if (document.documentElement.requestFullscreen && !document.fullscreenElement) {
      await document.documentElement.requestFullscreen();
    }
    await screen.orientation.lock('landscape');
    portraitHint.textContent='หมุนโทรศัพท์เป็นแนวนอน หรือเลือกเล่นแนวตั้งต่อได้ทันที';
  } catch (_) {
    portraitHint.textContent='เบราว์เซอร์ล็อกแนวนอนไม่ได้ ปลดล็อกการหมุนหน้าจอในมือถือ หรือเลือกเล่นแนวตั้งต่อ';
  }
  checkOrientation();
}
btnLockLandscape.addEventListener('click', tryLockLandscape);

// --- Three.js Renderer (Tuned for High FPS + Crisp Bright Visuals) ---
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(52, window.innerWidth / window.innerHeight, 0.25, 340);
const sunLight = new THREE.DirectionalLight(0xfff4d6, 1.3);

let renderScale = Math.min(window.devicePixelRatio || 1, 2.0);
let slowReports = 0, fastReports = 0;
let renderWidth=0,renderHeight=0;
function resizeRenderer() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  // Keep adaptive render resolution at or below the current display DPR (cap 2).
  renderScale = Math.min(renderScale, Math.min(window.devicePixelRatio || 1, 2.0));
  if(renderer.getPixelRatio()!==renderScale)renderer.setPixelRatio(renderScale);
  if(renderWidth!==w||renderHeight!==h){
    renderWidth=w;renderHeight=h;
    renderer.setSize(w,h,false);
    camera.aspect=w/h;
    camera.updateProjectionMatrix();
  }
  checkOrientation();
}
resizeRenderer();
window.addEventListener('resize', resizeRenderer);

await preloadSignFonts();
let gameStorage=null;try{gameStorage=localStorage;}catch{}
const life=createLifeModel({storage:gameStorage});
let characterGender=life.getState().gender;
if(genderPicker)genderPicker.value=characterGender;
const world = buildRatchaburiWorld(scene, sunLight);
const extras = buildExtras(scene, world);
const elders = buildEldersV3(scene, world);
world.colliders.push(...elders.colliders);
const plazaDetails=buildPlazaDetails(scene,world);
world.colliders.push(...plazaDetails.colliders);
const baseStalls=[...world.marketStalls];
const convenience=buildConvenienceV4(scene,world);
world.colliders.push(...convenience.colliders);
const sideShops=buildNeighborhoodShopsV4(scene,{existingColliders:world.colliders});
world.colliders.push(...sideShops.colliders);
world.marketStalls.push(...sideShops.marketStalls);
const community=buildCommunityV4(scene,[...sideShops.npcSpots,...convenience.npcSpots]);
world.colliders.push(...community.colliders);
const dialogueNpcs = [...elders.npcs, ...community.npcs, ...baseStalls.map(stall=>({
  id:stall.id,name:stall.name,role:'เพื่อนบ้านและคนขายของในราชบุรี',
  x:stall.x,z:stall.z,radius:stall.reach ?? 3.2,
  greeting:'สวัสดีจ้า แวะพักคุยกันก่อนได้ วันนี้เป็นอย่างไรบ้าง',
}))];
const bathrooms=buildBathroomsV5(scene,world);
world.colliders.push(...bathrooms.colliders);
const mallLobby=buildRobinsonLobbyV5(scene,world);
world.colliders.push(...mallLobby.colliders);
const collision = createCollisionWorld(world.colliders, (x,z)=>(world.isInsidePlayableArea(x,z)||convenience.contains(x,z)||bathrooms.contains(x,z)||mallLobby.contains(x,z))&&bathrooms.canEnter(x,z,characterGender));
const musicBox = new MusicBoxPlayer((trackName) => {
  trackNameLabel.textContent = `เพลง: ${trackName}`;
});

// --- Game & Quest State ---
let joined = false;
let communityV8=null;
let selectedShirt = '#f6f1e3';
const collectedIds = new Set();
const completedQuests = new Set();
let activeQuestId = null;
let nearbyBikeDriver = null; // { id, name, rp }
let nearbyStall = null,nearbyStallDist=Infinity;
let nearbyNpc = null;
let activeSeat = null;
let nearbyTable = null,nearbyTableDist=Infinity;
let shopGuideActive=false;
let lastGuideText='';
let lastGuideToast=0;
const vel = { x: 0, z: 0 };

const selfState = {
  gender:characterGender,
  name: 'น้องปั้น',
  shirt: selectedShirt,
  x: (Math.random() - 0.5) * 4.0,
  y: 0,
  z: 7.5 + (Math.random() - 0.5) * 1.5,
  vy: 0,
  rot: Math.PI,
  moving: false,
  bike: false,
  riding_on: 0,
  held: restoreHeldMeal(gameStorage),
  seated: false,
  emote: '',
  chat: '',
  collected: 0,
};

const selfAvatar = new PixelCharacter({ name: selfState.name, shirt: selfState.shirt, isSelf: true, gender:characterGender });
selfAvatar.group.position.set(selfState.x, 0, selfState.z);
selfAvatar.group.rotation.y = selfState.rot;
scene.add(selfAvatar.group);
selfAvatar.setHeldItem(selfState.held);

const remotePlayers = new Map(); // id -> { avatar, name, targetX, targetY, targetZ, targetRot, moving, bike, riding_on, lastEmote, lastChat }

// Camera state
const orbitCamera = createOrbitCamera();
let cameraDistance=orbitCamera.distance;

// Input state
const keys = {};
const joy = createJoystickInput();
let lifeAction=null;
let bathPhase=null;
let bathCurrent=null;
const lifeAudio=createLifeAudioV5({isMuted:()=>!musicBox.isPlaying});
function stopMovement(){
  if(selfState.riding_on) dismountTandem();
  if(selfState.bike){selfState.bike=false;selfAvatar.setBike(false);}
  selfState.moving=false;vel.x=vel.z=0;selfState.vy=0;selfState.y=0;
  for(const key of Object.keys(keys))keys[key]=false;
  resetJoystick();orbitCamera.cancel();
  if(joined)net.sendState(selfState,true);
}
function beginLifeAction(kind,duration=1.6,done){
  if(lifeAction)return false;stopMovement();lifeAction={kind,duration,elapsed:0,done};
  lifeAudio.play(kind);return true;
}
function setCharacterGender(gender){
  if(joined&&(bathrooms.contains(selfState.x,selfState.z)||bathroomController.isBusy)){showToast('เปลี่ยนเพศตัวละครเมื่อออกจากห้องน้ำแล้วนะ',3000);return false;}
  if(!life.setGender(gender))return false;characterGender=gender;selfState.gender=gender;selfAvatar.setGender(gender);if(genderPicker)genderPicker.value=gender;if(joined)net.sendState(selfState,true);return true;
}
if(genderPicker)genderPicker.addEventListener('change',()=>{if(!setCharacterGender(genderPicker.value))genderPicker.value=characterGender;});
function otherModal(){return foodMenu.open||npcDialog.isOpen||shop.isOpen||jobs.isOpen||bathroomController.isBusy||!!lifeAction||!!communityV8?.isOpen;}
function consumeHeldMeal(){
  if(!joined||otherModal()||selfState.bike||selfState.riding_on)return false;
  const item=heldDish(selfState.held),nutrition=nutritionForDish(item);if(!nutrition)return false;
  const expected=selfState.held;return beginLifeAction(nutrition.kind,1.5,()=>{
    if(selfState.held!==expected)return;life.consume(nutrition);selfState.held='';persistHeldMeal(gameStorage,'');selfAvatar.setHeldItem('');
    showToast((nutrition.kind==='drink'?'ดื่ม':'กิน')+item.label+'แล้ว · อิ่มขึ้นและสดชื่นขึ้น',2600);net.sendState(selfState,true);
  });
}
consumePrompt?.addEventListener('click',consumeHeldMeal);
const npcDialog = createNpcDialog({
  endpoint:location.hostname.endsWith('github.io') ? null : '/npc-chat',
  onOpen() {
    if(selfState.riding_on) dismountTandem();
    if(selfState.bike){selfState.bike=false;selfAvatar.setBike(false);}
    selfState.moving=false;
    vel.x=vel.z=0;
    for (const key of Object.keys(keys)) keys[key]=false;
    resetJoystick();orbitCamera.cancel();
    net.sendState(selfState,true);
  }
});
let shopPrompt=null;
const shop=createShopV4({
  store:convenience,camera,canvas,scene,
  life,
  canInteract:()=>joined&&!foodMenu.open&&!npcDialog.isOpen&&!jobs.isOpen&&!bathroomController.isBusy&&!lifeAction,
  onConsume(item,effect){
    const kind=item.category==='drinks'?'drink':'eat';
    shop.close();
    const previous=selfState.held;if(!previous){selfState.held=kind==='drink'?'f:water':'f:snack';selfAvatar.setHeldItem(selfState.held);}
    beginLifeAction(kind,1.5,()=>{if(!previous){selfState.held='';selfAvatar.setHeldItem('');net.sendState(selfState,true);}});
  },
  onNotice:text=>showToast(text,2500),
  onOpen(){
    if(selfState.riding_on) dismountTandem();
    if(selfState.bike){selfState.bike=false;selfAvatar.setBike(false);}
    selfState.moving=false;
    vel.x=vel.z=0;
    for(const key of Object.keys(keys)) keys[key]=false;
    resetJoystick();orbitCamera.cancel();
    net.sendState(selfState,true);
  }
});
const bathroomController=createBathroomController({bathrooms,life,
  onNotice:text=>showToast(text,3200),
  onPhase:(phase,payload)=>{
    if(phase==='idle'){bathPhase=null;selfAvatar.group.visible=true;return;}
    bathPhase={phase,progress:payload.progress,private:payload.private};
    const point=phase==='door-close'?payload.room.threshold:payload;
    if(Number.isFinite(point.x)&&Number.isFinite(point.z)){
      selfState.x=point.x;selfState.z=point.z;selfState.rot=point.rotationY??selfState.rot;selfState.y=0;
      net.sendState(selfState,true);
    }
    selfAvatar.group.visible=!payload.private;
  },
  onSound:action=>lifeAudio.play(action.startsWith('door-')?'door':action),onLock:stopMovement,
  onUnlock:point=>{bathPhase=null;selfAvatar.group.visible=true;selfState.x=point.x;selfState.z=point.z;selfState.rot=point.rotationY??0;net.sendState(selfState,true);},
});
const workEffects=createWorkEffectsV6({scene,world,avatar:selfAvatar,store:convenience,musicBox});
const jobs=createJobsV5({scene,world,store:convenience,life,
  onNotice:text=>showToast(text,3400),
  onOpen:info=>{
    if(info?.kind==='service'&&info.jobId==='delivery'){
      // A rider can confirm a delivery without being forcibly dismounted.
      selfState.moving=false;vel.x=vel.z=0;
      for(const key of Object.keys(keys))keys[key]=false;
      resetJoystick();orbitCamera.cancel();net.sendState(selfState,true);
    }else stopMovement();
  },
  onClose:()=>{},
  onServiceEvent:event=>{
    // Face the customer or equipment for deliberate work actions, never
    // change the independent camera orbit or the player's held inventory.
    const phase=event.phase;
    let point;
    if(event.jobId==='restaurant'){
      if(['order','serve','clear','wait-eat'].includes(phase))point=event.customer;
      if(['ticket','cook','collect'].includes(phase))point={x:39.58,z:-8.49};
      if(['wash','rack'].includes(phase))point={x:35.68,z:-6.14};
    }else if(event.jobId==='grocery'||event.jobId==='robinson'){
      if(['customer','cash','change','receipt'].includes(phase))point=event.customer;
      else if(['scan','bag','total'].includes(phase))point=event.jobId==='grocery'?{x:-37.9,z:-135.05}:{x:5.45,z:-1188.7};
    }else if(event.jobId==='skewers'){
      point=phase==='grill'?{x:44.4,z:15.90}:phase==='pack'?{x:43.28,z:15.9}:event.customer;
    }
    if(point&&event.kind!=='start'&&!selfState.moving&&!selfState.bike&&Math.hypot(point.x-selfState.x,point.z-selfState.z)>.08){
      selfState.rot=Math.atan2(point.x-selfState.x,point.z-selfState.z);
    }
    workEffects.event(event);
  },
});
jobActionButton?.addEventListener('click',()=>{if(joined&&!otherModal())jobs.interact(selfState);});
const lifeHud=createLifeHud({life,onNotice:text=>{showToast(text,3600);lifeAudio.play('warning');},onGender:setCharacterGender,
  onShowJobs:()=>{if(joined&&!otherModal())jobs.open();},onInventory:()=>{if(joined&&!otherModal())shop.openInventory();}});
window.addEventListener('pagehide',()=>life.save());
function talkToNeighbor() {
  if(!joined || otherModal() || !nearbyNpc) return;
  npcDialog.open(nearbyNpc);
}
talkPrompt?.addEventListener('click',talkToNeighbor);
function shopGuideText(){
  if(convenience.interiorContains?.(selfState.x,selfState.z)) return 'ถึงร้านชุมชนแล้ว · เดินเข้าใกล้ชั้นสินค้าแล้วแตะหรือกด E';
  if(selfState.x < -20 && Math.abs(selfState.z+126)<9) return 'ร้านอยู่ด้านในซอยร่มไม้ · เลี้ยวเข้าประตูด้านถนน';
  if(Math.abs(selfState.z+126)<8 && selfState.x>=-20) return 'ถึงปากซอยร่มไม้แล้ว · เลี้ยวเข้าซอยฝั่งซ้ายของถนนหลัก';
  if(Math.abs(selfState.x)>28 && Math.abs(selfState.z+126)>9) return 'กลับถนนหลักก่อน แล้วมาที่ซอยร่มไม้ (ห่างหอนาฬิกา 126 ม.)';
  return `ซอยร่มไม้ · ไปตามถนนหลักอีก ${Math.round(Math.abs(selfState.z+126))} ม. ${selfState.z>-126?'ทางโรบินสัน':'ทางหอนาฬิกา'} แล้วเลี้ยวเข้าซอย`;
}
shopGuideButton?.addEventListener('click',()=>{
  shopGuideActive=!shopGuideActive;
  shopGuideButton.setAttribute('aria-pressed',String(shopGuideActive));
  lastGuideText=shopGuideActive?shopGuideText():'';
  lastGuideToast=performance.now();
  showToast(shopGuideActive?lastGuideText:'ปิดคำแนะนำเส้นทางร้านชุมชนแล้ว',4000);
});


// FPS & Frame-Time Telemetry
const perfMetrics=createPerfMetrics();
// Include every draw pass in each sample; r160 otherwise resets after shadows.
renderer.info.autoReset=false;
canvas.addEventListener('webglcontextlost',()=>perfMetrics.contextLost());
canvas.addEventListener('webglcontextrestored',()=>{
  perfMetrics.contextRestored();
  renderer.info.autoReset=false;
});
const perfStats = {
  samples: [],
  minFps: Infinity,
  maxFps: 0,
  lastReportAt: performance.now(),
  framesSinceReport: 0,
  currentFps: 0,
  avgFrameMs: 0,
};

// --- Open Shared Rust Server Multiplayer ---
const net = new MultiplayerClient({
  onStatus(status, message) {
    connDot.className = `conn-dot ${status}`;
    connStatusText.textContent = message;
    wsUrlInput.value = net.wsUrl || '';
    updateOnlineCount();
  },
  onWelcome(id, players) {
    for (const p of players) {
      if (p.id !== id) upsertRemotePlayer(p);
    }
    updateOnlineCount();
    if(net.protocol>=2)net.sendCommunityAction({kind:'status'});
  },
  onOnlineCount(){updateOnlineCount();},
  onPlayerEvent(event){
    const rp=remotePlayers.get(event.id);
    if(rp)rp.avatar.showBubble(event.text,event.kind==='chat'?4.5:3.6);
  },
  onCommunityEvent(event){communityV8?.onNetworkEvent(event);},
  onSendRejected(){showToast('การส่งข้อมูลยังไม่สำเร็จ · ลองอีกครั้งนะครับ',2400);},
  onPlayerUpdate(player) {
    if (!player || player.id === net.playerId) return;
    const isNew=!remotePlayers.has(player.id);
    upsertRemotePlayer(player);
    if(isNew)updateOnlineCount();
  },
  onPlayerLeave(id,detail) {
    const rp = remotePlayers.get(id);
    if (rp) {
      scene.remove(rp.avatar.group);rp.avatar.dispose();
      remotePlayers.delete(id);
      if (selfState.riding_on === id) {
        dismountTandem(detail?.reason==='range'?'เพื่อนอยู่นอกพื้นที่ใกล้เคียงแล้ว ลงจากเบาะซ้อนท้าย':'เพื่อนออกจากเซิร์ฟเวอร์แล้ว ลงจากเบาะซ้อนท้ายอัตโนมัติ');
      }
      updateOnlineCount();
    }
  },
});
communityV8=createCommunityV8({
  scene,getPlayer:()=>selfState,
  getOnline:()=>net.mode==='ws'&&net.protocol>=2,
  getNearbyPeers:()=>Array.from(remotePlayers.values(),rp=>({id:rp.id,name:rp.name,x:rp.targetX,z:rp.targetZ})).filter(p=>Math.hypot(p.x-selfState.x,p.z-selfState.z)<=40),
  sendAction:action=>{if(action.kind==='cleanup'||action.kind==='invite')net.sendState(selfState,true);return net.sendCommunityAction(action);},
  onToast:showToast,storage:gameStorage,
  canOpen:()=>joined&&!inputsBlocked(),
  onOpen:()=>{clearInput();closeHudDisclosures();},
});

function upsertRemotePlayer(p) {
  let rp = remotePlayers.get(p.id);
  if (!rp) {
    const avatar = new PixelCharacter({ name: p.name || `เพื่อน #${p.id}`, shirt: p.shirt || '#7dc2e8', gender:avatarGender(p.gender) });
    avatar.group.position.set(p.x || 0, p.y || 0, p.z || 6);
    avatar.group.rotation.y = p.rot || 0;
    scene.add(avatar.group);
    rp = {
      id: p.id,
      name: p.name || `เพื่อน #${p.id}`,
      avatar,
      targetX: p.x || 0,
      targetY: p.y || 0,
      targetZ: p.z || 6,
      targetRot: p.rot || 0,
      moving: !!p.moving,
      bike: !!p.bike,
      riding_on: p.riding_on || 0,
      lastEmote: '',
      lastChat: '',
    };
    remotePlayers.set(p.id, rp);
  }
  rp.name = p.name || rp.name;
  rp.avatar.setGender(avatarGender(p.gender));
  rp.avatar.setAppearance(rp.name, p.shirt);
  rp.bike = !!p.bike;
  rp.riding_on = p.riding_on || 0;
  rp.avatar.setBike(rp.bike);
  rp.avatar.setPassenger(rp.riding_on > 0);
  if (rp.avatar.heldItem === 'fishbucket' && !p.held && inPier(p.x, p.z)) extras.releaseFish(p.x);
  rp.avatar.setHeldItem(p.held || '');
  if(p.seated){
    if(!rp.avatar.seatedMode||!rp.avatar.dining||p.x!==rp.targetX||p.z!==rp.targetZ)
      rp.avatar.setDiningTable(diningSeat(world.diningTables,p.x,p.z));
  }else if(rp.avatar.dining)rp.avatar.setDiningTable(null);
  rp.avatar.setSeated(!!p.seated);

  rp.targetX = typeof p.x === 'number' ? p.x : rp.targetX;
  rp.targetY = typeof p.y === 'number' ? p.y : rp.targetY;
  rp.targetZ = typeof p.z === 'number' ? p.z : rp.targetZ;
  rp.targetRot = typeof p.rot === 'number' ? p.rot : rp.targetRot;
  rp.moving = !!p.moving;

  if (p.chat && p.chat !== rp.lastChat) {
    rp.lastChat = p.chat;
    rp.avatar.showBubble(p.chat, 4.5);
  } else if (p.emote && p.emote !== rp.lastEmote) {
    rp.lastEmote = p.emote;
    rp.avatar.showBubble(p.emote, 3.6);
  }
}

function updateOnlineCount() {
  const total = net.onlineCount;
  writeText(onlineBadge,net.isOnline ? `ออนไลน์ · ${total} คน` :
    net.mode==='local' ? `ในเครื่อง · ${total} คน` :
    net.mode==='connecting' ? 'กำลังเชื่อมต่อ…' : 'ออฟไลน์ · เล่นคนเดียว');
}

// --- Toast Helper ---
let toastTimer = null;
function showToast(text, ms = 3200) {
  toastBanner.textContent = text;
  toastBanner.classList.remove('hidden');
  if (toastTimer) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toastBanner.classList.add('hidden'), ms);
}


// --- Time of Day Cycle (เช้า -> เย็น -> ค่ำเปิดไฟตลาดริมน้ำ) ---
const TIME_MODES = [
  { id: 'morning', pill: 'เช้า', toast: 'เปลี่ยนเวลาเป็น: แดดเช้าสดใส ริมแม่น้ำแม่กลอง' },
  { id: 'evening', pill: 'เย็น', toast: 'เปลี่ยนเวลาเป็น: แสงเย็น Golden Hour เปิดไฟตลาดริมน้ำ' },
  { id: 'night', pill: 'ค่ำ', toast: 'เปลี่ยนเวลาเป็น: ค่ำคืนเปิดไฟตลาดเก่าโคยกี๊ & ดาวเต็มฟ้า' },
];
let timeModeIdx = 0;

function applyTimeOfDay(modeId, silent = false) {
  const idx = TIME_MODES.findIndex((m) => m.id === modeId);
  timeModeIdx = idx >= 0 ? idx : 0;
  const info = TIME_MODES[timeModeIdx];
  world.setTimeOfDay(info.id);
  sideShops.setTimeOfDay?.(info.id);
  bathrooms.setTimeOfDay?.(info.id);
  convenience.setTimeOfDay?.(info.id);
  if (timePill) timePill.textContent = info.pill;
  if (!silent) showToast(info.toast, 3000);
}

function cycleTimeOfDay() {
  timeModeIdx = (timeModeIdx + 1) % TIME_MODES.length;
  applyTimeOfDay(TIME_MODES[timeModeIdx].id, false);
}

if (btnTime) {
  btnTime.addEventListener('click', () => cycleTimeOfDay());
}

// --- Quest System ---
function acceptQuest(questId) {
  if (completedQuests.has(questId)) return;
  activeQuestId = questId;
  world.setActiveQuestBeacon(questId);
  const q = QUESTS_DEF.find((item) => item.id === questId);
  musicBox.playEmotePop();
  renderQuests();
  questModal.classList.add('hidden');
  if (q) showToast(`รับเควสแล้ว: ${q.title}`);
}

function completeQuest(quest) {
  if (completedQuests.has(quest.id)) return;
  completedQuests.add(quest.id);
  if (activeQuestId === quest.id) {
    activeQuestId = null;
    world.setActiveQuestBeacon(null);
  }
  musicBox.playQuestComplete();
  renderQuests();
  showToast(`ผ่านเควสสำเร็จ! "${quest.title}" (${completedQuests.size}/${QUESTS_DEF.length})`, 4200);
}

function renderQuests() {
  questDonePill.textContent = `${completedQuests.size}/${QUESTS_DEF.length}`;
  questListEl.innerHTML = '';

  for (const q of QUESTS_DEF) {
    const isDone = completedQuests.has(q.id);
    const isActive = activeQuestId === q.id;
    const li = document.createElement('li');
    li.className = `memory-item ${isDone ? 'found' : isActive ? 'active-q' : ''}`;

    let actionHtml = '';
    if (isDone) {
      actionHtml = '<span class="memory-status">ผ่านแล้ว</span>';
    } else if (isActive) {
      actionHtml = '<span class="memory-status">กำลังทำ</span>';
    } else {
      actionHtml = `<button type="button" class="classic-btn small leaf accept-q-btn" data-qid="${q.id}">รับเควส</button>`;
    }

    li.innerHTML = `
      <div>
        <div class="memory-name">${q.title}</div>
        <div class="memory-place">${q.desc}</div>
      </div>
      ${actionHtml}
    `;
    questListEl.appendChild(li);
  }

  questListEl.querySelectorAll('.accept-q-btn').forEach((btn) => {
    btn.addEventListener('click', () => acceptQuest(btn.dataset.qid));
  });

  updateQuestTracker();
}

function updateQuestTracker() {
  if (!activeQuestId) {
    if (completedQuests.size === QUESTS_DEF.length) {
      questTracker.classList.remove('hidden');
      writeText(questTrackerTitle,'พิชิตครบทุกเควสเมืองราชบุรีแล้ว!');
      writeText(questTrackerDesc,'ปั่นเล่นชมเมืองหรือซ้อนท้ายเพื่อนต่อได้ตามสบาย');
    } else {
      questTracker.classList.add('hidden');
    }
    return;
  }
  const q = QUESTS_DEF.find((item) => item.id === activeQuestId);
  if (!q) return;
  questTracker.classList.remove('hidden');
  writeText(questTrackerTitle,q.title);
  if (q.type === 'reach') {
    const dist = Math.round(Math.hypot(selfState.x - q.target.x, selfState.z - q.target.z));
    writeText(questTrackerDesc,`เป้าหมาย: ${q.target.label} (เหลืออีก ${dist} ม.)`);
  } else if (q.type === 'collect') {
    writeText(questTrackerDesc,`เก็บของเล่นความทรงจำแล้ว ${collectedIds.size}/${q.goalCount} ชิ้น`);
  }
}

function checkQuestProgress() {
  if (!activeQuestId) return;
  const q = QUESTS_DEF.find((item) => item.id === activeQuestId);
  if (!q || completedQuests.has(q.id)) return;

  if (q.type === 'reach') {
    const dist = Math.hypot(selfState.x - q.target.x, selfState.z - q.target.z);
    if (dist <= q.target.radius) {
      completeQuest(q);
    }
  } else if (q.type === 'collect') {
    if (collectedIds.size >= q.goalCount) {
      completeQuest(q);
    }
  }
}

// --- Memory Notebook UI ---
function renderNotebook() {
  memoryListEl.innerHTML = '';
  for (const def of MEMORY_ITEMS_DEF) {
    const found = collectedIds.has(def.id);
    const li = document.createElement('li');
    li.className = `memory-item ${found ? 'found' : ''}`;
    li.innerHTML = `
      <div>
        <div class="memory-name">${def.name}</div>
        <div class="memory-place">${found ? def.desc : `พิกัด: ${def.place}`}</div>
      </div>
      <span class="memory-status">${found ? 'เก็บแล้ว' : 'ยังไม่พบ'}</span>
    `;
    memoryListEl.appendChild(li);
  }
  memoryBadge.textContent = `ความทรงจำ: ${collectedIds.size}/${MEMORY_ITEMS_DEF.length}`;
}
renderNotebook();
renderQuests();

// --- Tandem Bicycle Mount / Dismount ---
function mountTandem(driver) {
  if (!driver) return;
  selfState.bike = false;
  selfState.riding_on = driver.id;
  selfAvatar.setBike(false);
  selfAvatar.setPassenger(true);
  musicBox.playBikeBell();
  showToast(`นั่งซ้อนท้ายจักรยานของ ${driver.name} แล้ว! (กด F หรือ Space เพื่อลง)`, 3000);
  net.sendState(selfState, true);
}

function dismountTandem(customMsg) {
  if (!selfState.riding_on) return;
  selfState.riding_on = 0;
  selfState.x += 1.2;
  selfAvatar.setPassenger(false);
  musicBox.playEmotePop();
  showToast(customMsg || 'ลงจากเบาะซ้อนท้ายจักรยานแล้ว', 2000);
  net.sendState(selfState, true);
}

function toggleTandemAction() {
  if(otherModal()||bathrooms.contains(selfState.x,selfState.z))return;
  if (selfState.riding_on) {
    dismountTandem();
  } else if (nearbyBikeDriver) {
    mountTandem(nearbyBikeDriver);
  } else {
    showToast('เข้าใกล้เพื่อนที่กำลังปั่นจักรยานเพื่อซ้อนท้ายนะ!', 2000);
  }
}

function toggleBike() {
  if(otherModal() || ((convenience.interiorContains?.(selfState.x,selfState.z)||bathrooms.contains(selfState.x,selfState.z)||mallLobby.interiorContains(selfState.x,selfState.z)) && !selfState.bike)) { showToast('เดินเลือกของในร้านกันนะ',1800); return; }
  if (selfState.seated) leaveSeat();
  if (selfState.riding_on) {
    dismountTandem();
  }
  selfState.bike = !selfState.bike;
  selfAvatar.setBike(selfState.bike);
  musicBox.playBikeBell();
  showToast(
    selfState.bike
      ? 'ขึ้นจักรยานแล้ว! เพื่อนสามารถเดินมาใกล้แล้วกด F ซ้อนท้ายได้ (กด Shift ปั่นเร็ว)'
      : 'จอดจักรยานเรียบร้อย',
    2600
  );
  net.sendState(selfState, true);
}

// --- Title Screen & Join ---
shirtPicker.addEventListener('click', (e) => {
  const btn = e.target.closest('.shirt-swatch');
  if (!btn) return;
  shirtPicker.querySelectorAll('.shirt-swatch').forEach((b) => b.classList.remove('selected'));
  btn.classList.add('selected');
  selectedShirt = btn.dataset.shirt;
  selfState.shirt = selectedShirt;
  selfAvatar.setAppearance(selfState.name, selectedShirt);
});

function enterWorld() {
  const typed = nicknameInput.value.trim();
  selfState.name = typed || 'เด็กเมืองโอ่ง';
  selfState.shirt = selectedShirt;
  selfAvatar.setAppearance(selfState.name, selfState.shirt);

  if(joined)return;
  if(genderPicker)setCharacterGender(genderPicker.value);
  joined = true;
  lifeHud.setVisible(true);
  titleOverlay.classList.add('hidden');
  hudTop.classList.remove('hud-hidden');
  hudBottom.classList.remove('hud-hidden');
  mobileControls.classList.remove('hud-hidden');

  if (musicStartCheck.checked) {
    musicBox.start();
    btnMusic.classList.remove('muted');
    btnToggleMusic.textContent = 'พักเพลง';
  } else {
    btnMusic.classList.add('muted');
    btnToggleMusic.textContent = 'เล่นเพลง';
  }

  lifeAudio.unlock();
  net.connect();
  net.sendState(selfState, true);
  // Auto-accept first scenic quest if none active
  acceptQuest('q_snamya');
}

btnEnter.addEventListener('click', enterWorld);
nicknameInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') enterWorld();
});

// URL auto-join helper for automated verification
const urlParams = new URLSearchParams(window.location.search);
if (urlParams.get('name')) nicknameInput.value = urlParams.get('name');
if (urlParams.get('shirt')) selectedShirt = urlParams.get('shirt');
if (urlParams.get('autojoin') === '1') {
  window.setTimeout(() => enterWorld(), 120);
}

// --- Compact HUD disclosures ---
const hudDisclosures = [...document.querySelectorAll('.cozy-disclosure')];
function closeHudDisclosures(except) {
  for (const d of hudDisclosures) if (d !== except) d.open = false;
}
for (const d of hudDisclosures) d.addEventListener('toggle', () => {
  if (d.open) closeHudDisclosures(d);
  if (d.id === 'game-menu' && !d.open) volumePopover.classList.add('hidden');
});
window.addEventListener('pointerdown', (event) => {
  if (!event.target.closest('.cozy-disclosure')) closeHudDisclosures();
});
window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') closeHudDisclosures();
});
for (const btn of [btnQuests, btnNotebook, btnConn, questTracker]) {
  btn.addEventListener('click', () => closeHudDisclosures());
}
chatForm.addEventListener('submit', () => { if (chatInput.value.trim()) closeHudDisclosures(); });
document.querySelectorAll('.cozy-social .emote-btn').forEach(b => b.addEventListener('click', () => closeHudDisclosures()));

// --- HUD Buttons ---
btnMusic.addEventListener('click', () => volumePopover.classList.toggle('hidden'));
btnToggleMusic.addEventListener('click', () => {
  const playing = musicBox.toggle();
  if(playing)lifeAudio.unlock();
  btnMusic.classList.toggle('muted', !playing);
  btnToggleMusic.textContent = playing ? 'พักเพลง' : 'เล่นเพลง';
});
btnNextTrack.addEventListener('click', () => {
  musicBox.nextTrack(false);lifeAudio.unlock();
  btnMusic.classList.remove('muted');
  btnToggleMusic.textContent = 'พักเพลง';
});
volumeSlider.addEventListener('input', () => {
  const val = Number(volumeSlider.value);
  volumeValue.textContent = `${val}%`;
  musicBox.setVolume(val / 100);
});
ambienceCheck.addEventListener('change', () => {
  musicBox.setAmbienceEnabled(ambienceCheck.checked);
});

btnQuests.addEventListener('click', () => {
  renderQuests();
  questModal.classList.remove('hidden');
});
questTracker.addEventListener('click', () => {
  renderQuests();
  questModal.classList.remove('hidden');
});
btnCloseQuest.addEventListener('click', () => questModal.classList.add('hidden'));

btnNotebook.addEventListener('click', () => {
  renderNotebook();
  notebookModal.classList.remove('hidden');
});
btnCloseNotebook.addEventListener('click', () => notebookModal.classList.add('hidden'));

btnConn.addEventListener('click', () => connModal.classList.remove('hidden'));
btnCloseConn.addEventListener('click', () => connModal.classList.add('hidden'));
btnConnectWs.addEventListener('click', () => {
  net.connect(wsUrlInput.value);
  connModal.classList.add('hidden');
});

// Emotes & Chat
function triggerEmote(text) {
  selfState.emote = text;
  selfState.chat = '';
  selfAvatar.showBubble(text, 3.6);
  if (text.includes('กริ๊ง')) musicBox.playBikeBell();
  else musicBox.playEmotePop();
  if(!net.sendSocial('emote',text)&&net.isOnline)showToast('ส่งท่าทางไม่สำเร็จ · ลองใหม่อีกครั้ง',2400);
}

document.querySelectorAll('.emote-btn').forEach((btn) => {
  btn.addEventListener('click', () => triggerEmote(btn.dataset.emote));
});

chatForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const msg = chatInput.value.trim();
  if (!msg) return;
  selfState.chat = msg;
  selfAvatar.showBubble(msg, 4.5);
  musicBox.playEmotePop();
  if(!net.sendSocial('chat',msg)&&net.isOnline){showToast('ส่งข้อความไม่สำเร็จ · ลองอีกครั้งนะครับ',2400);return;}
  chatInput.value = '';
  chatInput.blur();
});

// --- Keyboard Controls ---
window.addEventListener('keydown', (e) => {
  if (inputsBlocked()) return;
  if (document.activeElement?.matches('select, input, textarea') || (document.activeElement?.matches('button, summary') && (e.code === 'Space' || e.code === 'Enter'))) return;
  if (document.activeElement === chatInput || document.activeElement === nicknameInput || document.activeElement === wsUrlInput) {
    return;
  }
  keys[e.code] = true;
  if (!joined) return;

  if (e.code === 'Space') {
    if (selfState.seated) leaveSeat();
    if (selfState.riding_on) dismountTandem();
    else if (selfState.y <= 0.02) selfState.vy = 6.6;
  } else if (e.code === 'KeyB') {
    toggleBike();
  } else if (e.code === 'KeyF') {
    toggleTandemAction();
  } else if (e.code === 'KeyE') {
    performInteract();
  } else if (e.code === 'KeyC') {
    talkToNeighbor();
  } else if (e.code === 'KeyG') {
    consumeHeldMeal();
  } else if(e.code==='KeyJ'){
    if(!jobs.prompt||!jobs.interact(selfState))jobs.open();
  } else if (e.code === 'KeyR') {
    shop.cycle();
  } else if (e.code === 'KeyT') {
    cycleTimeOfDay();
  } else if (e.code === 'Digit1') triggerEmote('สวัสดี!');
  else if (e.code === 'Digit2') triggerEmote('ซ้อนท้ายมั้ย?');
  else if (e.code === 'Digit3') triggerEmote('ไปโรบินสันกัน!');
  else if (e.code === 'Digit4') triggerEmote('ชิวมาก~');
  else if (e.code === 'Digit5') triggerEmote('กริ๊งๆ!');
});

window.addEventListener('keyup', (e) => {
  keys[e.code] = false;
});

// Independent camera and joystick pointers, including multitouch on iOS.
function inputsBlocked() {
  return otherModal() || document.body.classList.contains('is-portrait') && !portraitAllowed
    || !questModal.classList.contains('hidden') || !notebookModal.classList.contains('hidden')
    || !connModal.classList.contains('hidden');
}
const capturePointer=(element,id)=>{try{element.setPointerCapture(id);}catch(_){}};
canvas.addEventListener('pointerdown', (e) => {
  if (!joined||inputsBlocked()||e.button>0||e.pointerId===joy.id) return;
  if(orbitCamera.begin(e.pointerId,e.clientX,e.clientY,e.pointerType))capturePointer(canvas,e.pointerId);
});
window.addEventListener('pointermove', (e) => {
  if(inputsBlocked()) { orbitCamera.cancel(); return; }
  orbitCamera.move(e.pointerId,e.clientX,e.clientY);
});
const endCamera=e=>orbitCamera.end(e.pointerId);
window.addEventListener('pointerup',endCamera);
window.addEventListener('pointercancel',endCamera);
canvas.addEventListener('lostpointercapture',endCamera);
canvas.addEventListener('wheel',e=>{
  if(!joined||inputsBlocked())return;
  e.preventDefault();
  orbitCamera.zoomBy(Math.sign(e.deltaY)*.45);
},{passive:false});

function resetCamera(){orbitCamera.reset(selfState.rot);}
document.getElementById('btn-camera-reset').addEventListener('click',resetCamera);
document.getElementById('btn-camera-near').addEventListener('click',()=>orbitCamera.zoomBy(-1.5));
document.getElementById('btn-camera-far').addEventListener('click',()=>orbitCamera.zoomBy(1.5));

// Mobile Touch Joystick: the active finger owns its own movement.
function joystickGeometry(){
  const rect=joystickZone.getBoundingClientRect();
  return [rect.left+rect.width/2,rect.top+rect.height/2,Math.max(22,Math.min(34,rect.width*.34))];
}
function paintJoystick(){
  const [, , maxR]=joystickGeometry();
  joystickKnob.style.transform=`translate(${joy.dx*maxR}px, ${joy.dy*maxR}px)`;
}
joystickZone.addEventListener('pointerdown', e=>{
  if(!joined||inputsBlocked()||e.button>0||e.pointerId===orbitCamera.pointerId)return;
  if(!joy.begin(e.pointerId,e.clientX,e.clientY,...joystickGeometry()))return;
  e.preventDefault();
  capturePointer(joystickZone,e.pointerId);
  paintJoystick();
});
window.addEventListener('pointermove',e=>{
  if(!joy.active||e.pointerId!==joy.id)return;
  if(inputsBlocked()){resetJoystick();return;}
  if(joy.move(e.pointerId,e.clientX,e.clientY,...joystickGeometry()))paintJoystick();
});
function resetJoystick(){
  joy.cancel();joystickKnob.style.transform='translate(0px, 0px)';
}
function endJoystick(e){if(joy.end(e.pointerId))paintJoystick();}
window.addEventListener('pointerup',endJoystick);
window.addEventListener('pointercancel',endJoystick);
joystickZone.addEventListener('lostpointercapture',endJoystick);
function clearInput(){
  orbitCamera.cancel();resetJoystick();
  for(const key of Object.keys(keys))keys[key]=false;
}
window.addEventListener('blur',clearInput);
document.addEventListener('visibilitychange',()=>{if(document.hidden)clearInput();});
window.addEventListener('orientationchange',clearInput);
let viewportW=window.innerWidth,viewportH=window.innerHeight;
window.addEventListener('resize',()=>{
  const w=window.innerWidth,h=window.innerHeight;
  if(Math.abs(w-viewportW)>24||Math.abs(h-viewportH)>24) clearInput();
  viewportW=w;viewportH=h;
});
touchJump.addEventListener('pointerdown', (e) => {
  if(inputsBlocked())return;
  e.preventDefault();
  if (selfState.seated) leaveSeat();
  if (selfState.riding_on) dismountTandem();
  else if (selfState.y <= 0.02) selfState.vy = 6.6;
});
touchBike.addEventListener('pointerdown', (e) => { e.preventDefault(); toggleBike(); });
touchTandem.addEventListener('pointerdown', (e) => { e.preventDefault(); toggleTandemAction(); });
const mobileEmotes = ['สวัสดี!', 'ซ้อนท้ายมั้ย?', 'ไปโรบินสันกัน!', 'ชิวมาก~', 'กริ๊งๆ!'];
let mobileEmoteIdx = 0;
touchEmote.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  triggerEmote(mobileEmotes[mobileEmoteIdx++ % mobileEmotes.length]);
});


function leaveSeat() {
  if (!selfState.seated) return;
  selfState.seated = false;
  selfAvatar.setDiningTable(null);
  selfAvatar.setSeated(false);
  if (activeSeat && Number.isFinite(activeSeat.exitX) && Number.isFinite(activeSeat.exitZ)
    && !isBlocked(activeSeat.exitX, activeSeat.exitZ)) {
    selfState.x = activeSeat.exitX;
    selfState.z = activeSeat.exitZ;
    selfAvatar.group.position.set(selfState.x, selfState.y, selfState.z);
  }
  activeSeat = null;
  net.sendState(selfState,true);
}

function openFoodMenu(stall, menu) {
  foodMenuTitle.textContent = stall.name;
  foodMenuStory.textContent = (stall.story || '')+' · กระเป๋า ฿'+(life.getState().balanceSatang/100).toFixed(2);
  foodMenuItems.replaceChildren();
  for (const item of menu) {
    const row = document.createElement('li');
    const text = document.createElement('div');
    const name = document.createElement('strong');
    const detail = document.createElement('small');
    name.textContent = item.label; detail.textContent = item.detail || '';
    text.append(name,detail);
    const buy = document.createElement('button');
    buy.type = 'button'; buy.className = 'classic-btn small';
    buy.textContent = Number.isFinite(item.price) ? `ซื้อ ฿${item.price}` : 'เลือก';
    buy.setAttribute('aria-label',`ซื้อ ${item.label}`);
    buy.addEventListener('click', () => {
      const purchase=buyDish(life,selfState.held,item);
      if(!purchase.ok){const msg=purchase.reason==='already-held'?'กินหรือดื่มของที่ถืออยู่ก่อนนะ':'เงินในกระเป๋าไม่พอ ลองรับงานหาเงินก่อน';showToast(msg,3000);foodMenuStory.textContent=msg+' · กระเป๋า ฿'+(life.getState().balanceSatang/100).toFixed(2);return;}
      selfState.held=purchase.held;persistHeldMeal(gameStorage,selfState.held);
      selfAvatar.setHeldItem(selfState.held);
      foodMenu.close();
      musicBox.playCollectChime();
      showToast(`รับ${item.label}แล้ว · ถือไปนั่งโต๊ะหรือเดินต่อได้เลย`,3000);
      net.sendState(selfState,true);
    });
    row.append(text,buy); foodMenuItems.append(row);
  }
  if (selfState.riding_on) dismountTandem();
  if (selfState.bike) { selfState.bike=false; selfAvatar.setBike(false); }
  selfState.moving = false;
  vel.x = 0; vel.z = 0;
  for (const key of Object.keys(keys)) keys[key] = false;
  resetJoystick();orbitCamera.cancel();
  foodMenu.showModal();
  foodMenuItems.querySelector('button')?.focus();
}

function tablePreferred(table, stall) {
  // Only prefer dining when the table is genuinely in reach and nearby;
  // don't let a carried meal steal interaction focus from the fish vendor.
  return !!table && (!stall || nearbyTableDist < nearbyStallDist + (heldDish(selfState.held) ? .35 : -.12));
}

function performInteract() {
  if (!joined || otherModal()) return;
  if(bathroomController.interact(selfState)) return;
  if(shop.interact(selfState)) return;
  if (selfState.held === 'fishbucket' && inPier(selfState.x, selfState.z) && selfState.z > PIER.z1 - 2.2) {
    selfState.held = '';
    selfAvatar.setHeldItem('');
    extras.releaseFish(selfState.x);
    musicBox.playCollectChime();
    showToast('ปล่อยปลาลงแม่น้ำแม่กลองแล้ว ขอให้สุขใจนะ', 3400);
    net.sendState(selfState, true);
    return;
  }
  if (selfState.seated) {
    if(heldDish(selfState.held)){consumeHeldMeal();return;}
    leaveSeat();
    showToast(heldDish(selfState.held) ? 'ถืออาหารไปเดินต่อได้เลย' : 'ลุกออกจากโต๊ะแล้ว',2200);
    return;
  }
  if (tablePreferred(nearbyTable, nearbyStall)) {
    if (selfState.riding_on) dismountTandem();
    if (selfState.bike) {
      selfState.bike = false;
      selfAvatar.setBike(false);
    }
    selfState.x = nearbyTable.seatX;
    selfState.z = nearbyTable.seatZ;
    selfState.y = 0; selfState.vy = 0;
    vel.x = 0; vel.z = 0;
    selfState.rot = nearbyTable.seatRot;
    selfState.moving = false;
    selfState.seated = true;
    activeSeat = nearbyTable;
    selfAvatar.setDiningTable(activeSeat);
    selfAvatar.setSeated(true);
    selfAvatar.group.position.set(selfState.x, 0, selfState.z);
    selfAvatar.group.rotation.y = selfState.rot;
    showToast(heldDish(selfState.held)
      ? `วางอาหารบนโต๊ะที่${nearbyTable.label}แล้ว · กด E หรือเดินเพื่อลุก`
      : `นั่งพักที่${nearbyTable.label} · กด E หรือเดินเพื่อลุก`,3400);
    net.sendState(selfState, true);
    return;
  }
  if (nearbyStall) {
    const menu = menuFor(nearbyStall);
    if (menu.length) { openFoodMenu(nearbyStall,menu); return; }
    if(heldDish(selfState.held)){showToast('กินหรือดื่มของที่ถืออยู่ก่อนนะ',2600);return;}
    selfState.held = nearbyStall.foodType || 'snack';
    selfAvatar.setHeldItem(selfState.held);
    musicBox.playCollectChime();
    showToast(`ซื้อ ${nearbyStall.foodLabel} จาก${nearbyStall.name}แล้ว! ถือเดินกินหรือไปนั่งโต๊ะข้างร้านได้เลย`, 4200);
    triggerEmote('อร่อยจัง~ ขอบคุณครับ!');
    net.sendState(selfState, true);
  }
}
if (interactPrompt) {
  interactPrompt.addEventListener('click', (e) => {
    e.preventDefault();
    performInteract();
  });
}

// Collision Check
function isBlocked(nx, nz) {
  return collision.isBlocked(nx,nz,selfState.bike ? .60 : .45);
}

function moveWithCollision(dx,dz) {
  const nx=selfState.x+dx,nz=selfState.z+dz;
  const result=collision.move(selfState.x,selfState.z,dx,dz,selfState.bike ? .60 : .45);
  if(result.blockedX||result.blockedZ)bathroomController.onBlocked?.(selfState,nx,nz);
  selfState.x=result.x; selfState.z=result.z;
  if(result.blockedX) vel.x=0;
  if(result.blockedZ) vel.z=0;
}

// This diagnostic is read-only and contains no player names, IDs or chat.
function getPerf(){
  return {
    currentFps:perfStats.currentFps,
    avgFrameMs:Number(perfStats.avgFrameMs.toFixed(2)),
    renderScale,minFps:perfStats.minFps===Infinity?0:perfStats.minFps,maxFps:perfStats.maxFps,
    samples:perfStats.samples.slice(-20),
    viewport:{width:renderWidth,height:renderHeight,dpr:window.devicePixelRatio||1,
      drawingWidth:canvas.width,drawingHeight:canvas.height},
    ...perfMetrics.snapshot(),
  };
}
// Expose safe debug/telemetry handle for automated FPS & route verification
window.__GAME_DEBUG__ = {
  getPerf,
  getState: () => ({
    selfState: { ...selfState },
    camera: {...orbitCamera.getState(),actualDistance:cameraDistance,position:{x:camera.position.x,y:camera.position.y,z:camera.position.z},joystick:{active:joy.active,dx:joy.dx,dy:joy.dy}},
    remoteCount: remotePlayers.size,
    avatar:selfAvatar.avatarDetails(),remoteAvatars:[...remotePlayers.values()].map(rp=>rp.avatar.avatarDetails()),
    netMode:net.mode,onlineCount:net.onlineCount,community:communityV8?.getState()??null,
    nearbyNpc:nearbyNpc?.id??null,
    npcCount:dialogueNpcs.length,
    shop:shop.getState(),
    life:life.getState(),bathroom:((b)=>({busy:b.busy,phase:b.phase,label:b.label,private:b.private,progress:b.progress,roomId:b.roomId,nearId:b.nearRoom?.id??null}))(bathroomController.getState()),jobs:jobs.getState(),
    bathroomRooms:bathrooms.rooms.map(r=>({id:r.id,gender:r.gender,entrance:r.entrance,threshold:r.threshold,washPoint:r.washPoint,privacyPoint:r.privacyPoint,exitPoint:r.exitPoint})),
    nearbyShopProduct:shopPrompt?.product?.id??null,
    insideConvenience:!!convenience.interiorContains?.(selfState.x,selfState.z),
    activeQuestId,
    completedQuests: Array.from(completedQuests),
    collectedCount: collectedIds.size,
    trackName: musicBox.getCurrentTrackName(),
    musicPlaying: musicBox.isPlaying,
    perf:getPerf(),
  }),
  collisionBlocked: (x,z,bike=false) => collision.isBlocked(x,z,bike ? .60 : .45),
  teleportTo: (x, z) => {
    if(!bathrooms.canEnter(x,z,characterGender)){bathroomController.onBlocked?.(selfState,x,z);return false;}
    selfState.x = x;
    selfState.z = z;
    selfState.y = 0;
    net.sendState(selfState, true);
  },
  acceptQuest,
  mountNearest: () => toggleTandemAction(),
  interact: () => performInteract(),
  setTimeOfDay: (m) => applyTimeOfDay(m, false),
};

// --- Main Loop ---
const clock = new THREE.Clock();
let lastZone = '';
let lastFrameTime = null;
let lastDistanceRob=NaN;
let lastQuestHudAt=-Infinity;
document.addEventListener('visibilitychange',()=>{
  // Sleeping tabs are not gameplay hitches, nor inputs to resolution control.
  lastFrameTime=null;
  perfStats.framesSinceReport=0;perfStats.lastReportAt=performance.now();
  slowReports=0;fastReports=0;
});
function renderFrame(start){
  renderer.info.reset();
  const before=performance.now();
  renderer.render(scene,camera);
  const after=performance.now();
  if(!document.hidden)perfMetrics.recordWork(after-start,after-before,renderer.info);
}

function tick() {
  requestAnimationFrame(tick);
  const nowPerf = performance.now();
  const rawFrameMs=lastFrameTime===null?0:nowPerf-lastFrameTime;
  lastFrameTime=document.hidden?null:nowPerf;
  if(!document.hidden)perfMetrics.recordFrame(rawFrameMs);
  const dt = Math.min(0.05, clock.getDelta());
  const lifeDt=document.hidden?0:Math.min(.25,Math.max(0,rawFrameMs*.001));
  const elapsed = clock.elapsedTime;

  // Update FPS & frame time telemetry every 500ms
  if(!document.hidden)perfStats.framesSinceReport++;
  if (!document.hidden && nowPerf - perfStats.lastReportAt >= 500) {
    const spanMs = nowPerf - perfStats.lastReportAt;
    const fps = Math.round((perfStats.framesSinceReport * 1000) / spanMs);
    const frameMs = spanMs / Math.max(1, perfStats.framesSinceReport);
    perfStats.currentFps = fps;
    perfStats.avgFrameMs = frameMs;
    if (fps > 0) {
      perfStats.minFps = Math.min(perfStats.minFps, fps);
      perfStats.maxFps = Math.max(perfStats.maxFps, fps);
      perfStats.samples.push(fps);
      if(perfStats.samples.length>120)perfStats.samples.shift();
    }
    writeText(fpsBadge,`FPS: ${fps} (${frameMs.toFixed(1)} ms)`);
    // Use a sustained signal rather than reacting to one cold shader frame.
    // Only WebGL resolution changes, never the UI or game simulation.
    if (joined && !document.hidden) {
      if (fps < 28) { slowReports++; fastReports=0; }
      else if (fps >= 43) { fastReports++; slowReports=0; }
      else { slowReports=0; fastReports=0; }
      const maxScale=Math.min(window.devicePixelRatio||1,2);
      const minScale=Math.min(maxScale,1);
      const next=slowReports>=4 ? Math.max(minScale,renderScale-.25) :
        fastReports>=20 ? Math.min(maxScale,renderScale+.25) : renderScale;
      if(next !== renderScale) { renderScale=next; slowReports=fastReports=0; resizeRenderer(); }
    }
    perfStats.framesSinceReport = 0;
    perfStats.lastReportAt = nowPerf;
  }

  world.update(dt, elapsed, selfState.x, selfState.z);
  elders.update(dt,elapsed,selfState.x,selfState.z);
  community.update(dt,elapsed,selfState.x,selfState.z);
  sideShops.update?.(selfState.x,selfState.z);
  extras.update(dt, elapsed, selfState.x, selfState.z);

  if (!joined) {
    // Leave the join postcard on a still city view rather than a forced orbit.
    camera.position.set(10, 9.5, 20);
    camera.lookAt(0, 3.6, 1.5);
    renderFrame(nowPerf);
    return;
  }

  const working=!!jobs.active;
  const sprinting=!!(keys.ShiftLeft||keys.ShiftRight);
  const exertion=selfState.moving?(selfState.bike?(sprinting?1:.62):(sprinting?.82:.22)):0;
  life.tick(lifeDt,{exertion,working});lifeHud.update(lifeDt);
  if(lifeAction){lifeAction.elapsed+=lifeDt;if(lifeAction.elapsed>=lifeAction.duration){const done=lifeAction.done;lifeAction=null;done?.();}}
  // Rotation only follows deliberate camera input, never avatar heading or other fingers.
  if(!inputsBlocked()){
    if (keys.KeyQ) orbitCamera.rotate(dt*1.8);
    if (keys.BracketRight) orbitCamera.rotate(-dt*1.8);
  }

  // Tandem passenger logic: follow the driver's bicycle rear rack!
  if (selfState.riding_on) {
    const driver = remotePlayers.get(selfState.riding_on);
    if (!driver || !driver.bike) {
      dismountTandem('เพื่อนจอดจักรยานแล้ว ลงจากเบาะซ้อนท้ายเรียบร้อย');
    } else {
      const dr = driver.avatar.group.rotation.y;
      // Place passenger neatly on the rear rack (-0.68m behind driver)
      const nextX=driver.avatar.group.position.x-Math.sin(dr)*.68,nextZ=driver.avatar.group.position.z-Math.cos(dr)*.68;
      if(!bathrooms.canEnter(nextX,nextZ,characterGender)||bathrooms.contains(nextX,nextZ)){dismountTandem('ลงจากจักรยานก่อนเข้าห้องน้ำนะ');}
      else{selfState.x=nextX;selfState.y=driver.avatar.group.position.y;selfState.z=nextZ;}
      selfState.rot = dr;
      selfState.moving = driver.moving;
    }
  } else {
    // Normal movement (walking or solo bicycling)
    let inX = 0;
    let inZ = 0;
    if (keys.KeyW || keys.ArrowUp) inZ -= 1;
    if (keys.KeyS || keys.ArrowDown) inZ += 1;
    if (keys.KeyA || keys.ArrowLeft) inX -= 1;
    if (keys.KeyD || keys.ArrowRight) inX += 1;
    if (joy.active) { inX += joy.dx; inZ += joy.dy; }
    if (inputsBlocked()) { inX=0;inZ=0; }

    const len = Math.hypot(inX, inZ);
    if (selfState.seated && len > 0.12) leaveSeat();
    selfState.moving = len > 0.12;

    if (selfState.moving) {
      const nx = inX / Math.max(1, len);
      const nz = inZ / Math.max(1, len);
      const sinY = Math.sin(orbitCamera.yaw);
      const cosY = Math.cos(orbitCamera.yaw);
      const worldDx = nx * cosY + nz * sinY;
      const worldDz = -nx * sinY + nz * cosY;

      const sprint = keys.ShiftLeft || keys.ShiftRight;
      const speed = (selfState.bike ? (sprint ? 22.0 : 12.5) : (sprint ? 7.8 : 5.5))*life.speedMultiplier({sprint,bike:selfState.bike});
      const k = 1 - Math.exp(-dt * (selfState.bike ? 3.5 : 10));
      vel.x += (worldDx * speed - vel.x) * k;
      vel.z += (worldDz * speed - vel.z) * k;
      moveWithCollision(vel.x*dt,vel.z*dt);

      const targetRot = Math.atan2(worldDx, worldDz);
      let diff = targetRot - selfState.rot;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      selfState.rot += diff * Math.min(1, dt * 12);
    }

    if (!selfState.moving && !selfState.seated && !selfState.riding_on) {
      const drag = Math.exp(-dt * (selfState.bike ? 2.1 : 8.5));
      vel.x *= drag; vel.z *= drag;
      if (Math.hypot(vel.x, vel.z) < 0.04) { vel.x = 0; vel.z = 0; }
      moveWithCollision(vel.x*dt,vel.z*dt);
    } else if (selfState.seated) { vel.x = 0; vel.z = 0; }

    if (selfState.y > 0 || selfState.vy !== 0) {
      selfState.vy -= 17.5 * dt;
      selfState.y += selfState.vy * dt;
      if (selfState.y <= 0) { selfState.y = 0; selfState.vy = 0; }
    }
  }

  if(convenience.interiorContains?.(selfState.x,selfState.z)||bathrooms.contains(selfState.x,selfState.z)||mallLobby.interiorContains(selfState.x,selfState.z)){
    if(selfState.riding_on) dismountTandem();
    if(selfState.bike){selfState.bike=false;selfAvatar.setBike(false);vel.x=vel.z=0;}
  }
  bathCurrent=bathroomController.update(lifeDt,selfState);
  if(bathStatus){bathStatus.classList.toggle('hidden',!bathCurrent.busy);if(bathCurrent.busy){if(bathStatusLabel.textContent!==bathCurrent.label)bathStatusLabel.textContent=bathCurrent.label;bathStatusProgress.value=bathCurrent.progress;writeText(bathStatusPrivacy,bathCurrent.private?'มีฉากกั้นและประตูปิดเพื่อความเป็นส่วนตัว':'ทำความสะอาดและออกจากห้องน้ำ');}}
  jobs.update(lifeDt,selfState);
  workEffects.update(jobs.active,lifeDt,selfState);
  const need=life.getState(),urge=Math.max(0,(Math.max(need.bladder,need.bowel)-74)/26);
  const activePose=lifeAction?{action:lifeAction.kind,progress:lifeAction.elapsed/lifeAction.duration}:bathPhase?{action:bathPhase.phase.startsWith('door-')?'door':bathPhase.phase==='privacy'?'relief':bathPhase.phase,progress:bathCurrent?.progress??0}:workEffects.getPose();
  selfAvatar.setLifePose({urge,...activePose});
  selfAvatar.group.position.set(selfState.x, selfState.y, selfState.z);
  selfAvatar.group.rotation.y = selfState.rot;
  const curSpeed = Math.hypot(vel.x, vel.z);
  const forwardAccel = (curSpeed - (selfAvatar._prevSpeed ?? curSpeed)) / Math.max(dt, 0.016);
  selfAvatar._prevSpeed = curSpeed;
  selfAvatar.animate(dt, (selfState.moving || curSpeed > 0.35) && !selfState.riding_on, elapsed, forwardAccel);

  // Environmental & bicycle SFX update
  musicBox.updateEnvironment(
    dt,
    selfState.z,
    selfState.moving,
    selfState.bike || selfState.riding_on > 0,
    keys.ShiftLeft || keys.ShiftRight ? 1.6 : 1.0
  );

  // Check Vendor Stall & Dining Table proximity for E / tap interaction
  if (world.marketStalls && joined) {
    let closestStall = null;
    let bestStallD = 4.6;
    for (const st of world.marketStalls) {
      const d = Math.hypot(selfState.x - st.x, selfState.z - st.z);
      if (d < bestStallD && d < (st.reach ?? 4.6)) {
        bestStallD = d;
        closestStall = st;
      }
    }
    nearbyStall = closestStall;nearbyStallDist=bestStallD;
    shopPrompt=shop.update(selfState);
    nearbyNpc = null;
    let npcDistance=Infinity;
    for(const npc of dialogueNpcs) {
      const distance=Math.hypot(selfState.x-npc.x,selfState.z-npc.z);
      if(distance<npcDistance && distance<(npc.radius??3.2)){nearbyNpc=npc;npcDistance=distance;}
    }
    if(talkPrompt) {
      const show=!!nearbyNpc&&!otherModal();
      const label=show?`คุยกับ ${nearbyNpc.name} [C]`:'';
      if(talkPrompt.textContent!==label)talkPrompt.textContent=label;
      talkPrompt.classList.toggle('hidden',!show);
    }

    let closestTable = null;
    let bestTableD = 2.8;
    if (world.diningTables) {
      for (const tb of world.diningTables) {
        const d = Math.hypot(selfState.x - tb.x, selfState.z - tb.z);
        if(d>=bestTableD||d>=(tb.reach??2.8))continue;
        let occupied=false;
        for(const rp of remotePlayers.values()){
          if(rp.avatar.seatedMode&&Math.hypot(rp.targetX-tb.seatX,rp.targetZ-tb.seatZ)<.30){occupied=true;break;}
        }
        if(!occupied){bestTableD=d;closestTable=tb;}
      }
    }
    nearbyTable = closestTable;nearbyTableDist=bestTableD;

    if(jobActionButton){const visible=!!jobs.prompt&&!otherModal();jobActionButton.classList.toggle('hidden',!visible);if(visible){const label=jobs.prompt+' [J]';if(jobActionButton.textContent!==label)jobActionButton.textContent=label;}}
    if(consumePrompt){const dish=heldDish(selfState.held);const show=!!dish&&!otherModal()&&!selfState.bike&&!selfState.riding_on;consumePrompt.classList.toggle('hidden',!show);if(show){const text=(nutritionForDish(dish).kind==='drink'?'ดื่ม ':'กิน ')+dish.label+' [G]';if(consumePrompt.textContent!==text)consumePrompt.textContent=text;}}
    if (interactPrompt) {
      if (otherModal()) {
        interactPrompt.classList.add('hidden');
      } else if(bathroomController.prompt){
        writeText(interactPrompt,(bathroomController.prompt.startsWith('ใช้')?'กด [E] ':'')+bathroomController.prompt);interactPrompt.classList.remove('hidden');
      } else if (shopPrompt) {
        writeText(interactPrompt,shopPrompt.text);
        interactPrompt.classList.remove('hidden');
      } else if (selfState.held === 'fishbucket' && inPier(selfState.x, selfState.z) && selfState.z > PIER.z1 - 2.2) {
        writeText(interactPrompt,'กด [E] ปล่อยปลาลงแม่น้ำแม่กลอง');
        interactPrompt.classList.remove('hidden');
      } else if (selfState.seated) {
        writeText(interactPrompt,heldDish(selfState.held)
          ? 'กด [E] กิน/ดื่ม หรือเดินเพื่อลุก'
          : 'กำลังนั่งพัก · กด [E] หรือเดินเพื่อลุก');
        interactPrompt.classList.remove('hidden');
      } else if (tablePreferred(nearbyTable, nearbyStall)) {
        writeText(interactPrompt,`กด [E] ${heldDish(selfState.held) ? 'นั่งกินอาหาร' : 'นั่งพัก'}ที่${nearbyTable.label}`);
        interactPrompt.classList.remove('hidden');
      } else if (nearbyStall) {
        writeText(interactPrompt,menuFor(nearbyStall).length
          ? `กด [E] เปิดเมนู ${nearbyStall.name}`
          : `กด [E] ซื้อ ${nearbyStall.foodLabel} จาก${nearbyStall.name}`);
        interactPrompt.classList.remove('hidden');
      } else {
        interactPrompt.classList.add('hidden');
      }
    }

    if (closestStall && window.__lastMarketStallId !== closestStall.id) {
      window.__lastMarketStallId = closestStall.id;
      showToast(`${closestStall.name} — ${closestStall.story}`, 3600);
    } else if (!closestStall && window.__lastMarketStallId) {
      window.__lastMarketStallId = null;
    }
  }

  communityV8?.update(dt);

  // Check childhood memory collectibles
  for (const item of world.animated.collectibles) {
    if (item.collected) continue;
    const d = Math.hypot(selfState.x - item.def.pos[0], selfState.z - item.def.pos[2]);
    if (d < 1.6) {
      item.collected = true;
      item.group.visible = false;
      collectedIds.add(item.def.id);
      selfState.collected = collectedIds.size;
      musicBox.playCollectChime();
      renderNotebook();
      showToast(`เก็บความทรงจำได้แล้ว: ${item.def.name} (${collectedIds.size}/${MEMORY_ITEMS_DEF.length})`);
      net.sendState(selfState, true);
    }
  }

  if(shopGuideActive && nowPerf-lastGuideToast>6500 && !shop.isOpen && !npcDialog.isOpen && !foodMenu.open){
    const message=shopGuideText();
    if(message!==lastGuideText){lastGuideText=message;lastGuideToast=nowPerf;showToast(message,3200);}
    if(convenience.interiorContains?.(selfState.x,selfState.z)){shopGuideActive=false;shopGuideButton?.setAttribute('aria-pressed','false');}
  }
  // Update zone, distance to Robinson, & quest progress
  const zone = mallLobby.interiorContains(selfState.x,selfState.z) ? 'โรบินสัน ราชบุรี · โถงบริการด้านหน้า' : convenience.interiorContains?.(selfState.x,selfState.z) ? 'ร้านสะดวกซื้อชุมชน · ซอยร่มไม้' : world.getZoneName(selfState.x, selfState.z);
  if (zone !== lastZone) {
    lastZone = zone;
    locationLabel.textContent = zone;
  }
  const distRob = world.getDistanceToRobinson(selfState.z);
  if(distRob!==lastDistanceRob){
    lastDistanceRob=distRob;
    writeText(robinsonDistEl,distRob<=15?'ถึงโรบินสัน ราชบุรีแล้ว!':`ถึงโรบินสัน: ${distRob.toLocaleString('th-TH')} ม.`);
  }
  checkQuestProgress();
  // Quest completion still checks every frame. Only the informational HUD
  // refresh is throttled (event-driven renderQuests still updates immediately).
  if(nowPerf-lastQuestHudAt>=100){lastQuestHudAt=nowPerf;updateQuestTracker();}

  // Broadcast state to open Rust server
  net.sendState(selfState, false);

  // Interpolate remote players & detect nearby bicycle driver for tandem prompt
  nearbyBikeDriver = null;
  let nearestDriverDist = 3.8;
  let visibleRemotes=0,culledRemotes=0;
  for (const [id, rp] of remotePlayers) {
    if (rp.riding_on && rp.riding_on === net.playerId && selfState.bike) {
      // Remote friend is sitting on OUR bicycle rear rack!
      rp.avatar.group.position.set(
        selfState.x - Math.sin(selfState.rot) * 0.68,
        selfState.y,
        selfState.z - Math.cos(selfState.rot) * 0.68
      );
      rp.avatar.group.rotation.y = selfState.rot;
      rp.avatar.group.visible=true;
      rp.avatar.animate(dt, selfState.moving, elapsed);
      visibleRemotes++;
      continue;
    }

    rp.avatar.group.position.x += (rp.targetX - rp.avatar.group.position.x) * Math.min(1, dt * 12);
    rp.avatar.group.position.y += (rp.targetY - rp.avatar.group.position.y) * Math.min(1, dt * 12);
    rp.avatar.group.position.z += (rp.targetZ - rp.avatar.group.position.z) * Math.min(1, dt * 12);

    let rDiff = rp.targetRot - rp.avatar.group.rotation.y;
    while (rDiff > Math.PI) rDiff -= Math.PI * 2;
    while (rDiff < -Math.PI) rDiff += Math.PI * 2;
    rp.avatar.group.rotation.y += rDiff * Math.min(1, dt * 12);
    const visible=remoteCouldBeVisible(rp.avatar.group.position.x,rp.avatar.group.position.z,selfState.x,selfState.z,camera.far,camera.aspect,camera.fov);
    rp.avatar.group.visible=visible;
    if(visible){rp.avatar.animate(dt,rp.moving,elapsed);visibleRemotes++;}
    else{rp.avatar.advanceHidden(dt,rp.moving);culledRemotes++;}

    if (rp.bike && !selfState.riding_on) {
      const dist = Math.hypot(selfState.x - rp.avatar.group.position.x, selfState.z - rp.avatar.group.position.z);
      if (dist < nearestDriverDist) {
        nearestDriverDist = dist;
        nearbyBikeDriver = rp;
      }
    }
  }

  perfMetrics.setRemoteCounts(visibleRemotes,culledRemotes);
  // Update Tandem Prompt & Mobile Button highlight
  if (selfState.riding_on) {
    const dr = remotePlayers.get(selfState.riding_on);
    writeText(tandemPrompt,`กำลังนั่งซ้อนท้าย ${dr ? dr.name : 'เพื่อน'} · กด F หรือ Space เพื่อลง`);
    tandemPrompt.classList.remove('hidden');
    touchTandem.classList.add('highlight');
    writeText(touchTandem,'ลงรถ');
  } else if (nearbyBikeDriver) {
    writeText(tandemPrompt,`กด F หรือแตะ "ซ้อนท้าย" เพื่อนั่งซ้อนท้าย ${nearbyBikeDriver.name}`);
    tandemPrompt.classList.remove('hidden');
    touchTandem.classList.add('highlight');
    writeText(touchTandem,'ซ้อนท้าย');
  } else {
    tandemPrompt.classList.add('hidden');
    touchTandem.classList.remove('highlight');
    writeText(touchTandem,'ซ้อนท้าย');
  }

  // Anchor the orbit to the avatar each frame. Ease only distance when
  // entering/exiting an interior: easing XYZ previously made yaw lag and drift.
  const inShop=convenience.interiorContains?.(selfState.x,selfState.z);
  const roomLimit = mallLobby.interiorContains(selfState.x,selfState.z) ? 4.2 : bathrooms.contains(selfState.x,selfState.z) ? 3.8 : inShop ? 3.6 : extras.inDiningRoom(selfState.x,selfState.z) ? 4.6 : Infinity;
  const followDistance = Math.min(orbitCamera.distance,roomLimit);
  cameraDistance+=(followDistance-cameraDistance)*Math.min(1,dt*13);
  const position=orbitPosition(selfState.x,selfState.y,selfState.z,orbitCamera.yaw,orbitCamera.pitch,cameraDistance);
  camera.position.set(position.x,position.y,position.z);
  camera.lookAt(selfState.x, selfState.y + 1.45, selfState.z);
  convenience.update(dt,camera,selfState);
  mallLobby.update(dt,selfState,camera);

  renderFrame(nowPerf);
}

tick();
