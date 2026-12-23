// Same-origin Rust by default; static hosting is explicitly local unless a WS URL is set.
const MAX_ATTEMPTS = 5;
const WELCOME_TIMEOUT = 15000;
const LOCAL_STALE_MS = 15000;
const LOCAL_CHANNEL = 'ratchaburi-2014-local-sync-v2';
const STORAGE_KEY = 'ratchaburi_ws_url';
const STATE_INTERVAL_MS = 100;
const HEARTBEAT_MS = 5000;
const MAX_BUFFERED_BYTES = 64 * 1024;
const MAX_RELIABLE_QUEUE = 32;
const MAX_PACKET_BYTES = 4096;
const STATE_KEYS = ['name','shirt','gender','x','y','z','rot','moving','bike','riding_on','held','seated','collected'];

function movementState(state,protocol) {
  const result={};
  for (const key of STATE_KEYS) {
    const value=state[key];
    if (typeof value==='number' && Number.isFinite(value)) result[key]=Math.round(value*1000)/1000;
    else if (typeof value==='string'||typeof value==='boolean') result[key]=value;
  }
  if (protocol>=2) result.protocol=2;
  return result;
}

function wsAddress(value) {
  if (typeof value !== 'string' || !value.trim()) return '';
  try {
    const url = new URL(value.trim());
    if (!['ws:', 'wss:'].includes(url.protocol) || url.username || url.password || url.hash) return '';
    if (window.location.protocol === 'https:' && url.protocol !== 'wss:') return '';
    return url.href;
  } catch (_) { return ''; }
}
const validId = id => Number.isSafeInteger(id) && id > 0;

export class MultiplayerClient {
  constructor(callbacks = {}) {
    this.cb = callbacks;
    this.ws = null;
    this.bc = null;
    this.mode = 'connecting'; // connecting | ws (welcomed) | local (this browser only) | offline
    this.playerId = null;
    this.lastSentAt = -Infinity;
    this.lastStateKey = null;
    this.lastStateCheckAt=-Infinity;
    this.protocol = 0;
    this.globalOnline = null;
    this.pendingReliable=[];
    this.eventSerial=0;
    this.wsUrl = this._resolveWsUrl();
    this.localId = 100000 + Math.floor(Math.random() * 2100000000);
    this.localSelfState = null;
    this.peers = new Map();
    this.generation = 0;
    this.retryTimer = null;
    this.welcomeTimer = null;
    this.localTimer = null;
    this.listening = false;
    this.onNetworkOnline = () => {
      if (this.mode === 'offline' && this.wsUrl) this.connect();
    };
    this.onPageHide = (event) => {
      if (event.persisted) return;
      this._reset();
    };
  }

  get isOnline() { return this.mode === 'ws'; }
  get onlineCount() { return this.mode==='ws'&&this.globalOnline!==null ? this.globalOnline : 1+this.peers.size; }
  _presence(count) {
    if (!Number.isSafeInteger(count)||count<1) return;
    if (this.globalOnline===count) return;
    this.globalOnline=count;
    this.cb.onPresence?.(count);
    this.cb.onOnlineCount?.(count);
  }

  _defaultWsUrl() {
    const { protocol, hostname, host } = window.location;
    if (!['http:', 'https:'].includes(protocol)
        || hostname === 'github.io' || hostname.endsWith('.github.io')) return '';
    return `${protocol === 'https:' ? 'wss:' : 'ws:'}//${host}/ws`;
  }

  _resolveWsUrl() {
    const supplied = new URLSearchParams(window.location.search).get('ws');
    const override = wsAddress(supplied);
    if (override) return override;
    const sameOrigin = this._defaultWsUrl();
    if (sameOrigin) return sameOrigin;
    // A saved external server is useful on Pages but never overrides another hosted game's own backend.
    try { return wsAddress(window.localStorage.getItem(STORAGE_KEY)); } catch (_) { return ''; }
  }

  _listenOnce() {
    if (this.listening) return;
    this.listening = true;
    window.addEventListener('online',this.onNetworkOnline);
    window.addEventListener('pagehide',this.onPageHide);
  }

  connect(customUrl) {
    this._listenOnce();
    const generation = this._reset();
    if (typeof customUrl === 'string') {
      const custom = customUrl.trim();
      this.wsUrl = custom ? wsAddress(custom) : this._defaultWsUrl();
      try {
        if (this.wsUrl && custom) window.localStorage.setItem(STORAGE_KEY, this.wsUrl);
        else window.localStorage.removeItem(STORAGE_KEY);
      } catch (_) { /* Local storage is optional. */ }
      if (custom && !this.wsUrl) {
        this._status('offline','ที่อยู่เซิร์ฟเวอร์ไม่ถูกต้อง · ใช้ wss:// สำหรับหน้าเกม HTTPS');
        return;
      }
    }
    if (!this.wsUrl) {
      this._startLocal(generation);
      return;
    }
    this._openSocket(generation,1);
  }

  _status(mode,message) {
    this.mode = mode;
    this.cb.onStatus?.(mode === 'ws' ? 'online' : mode,message);
  }

  _retireSocket() {
    window.clearTimeout(this.welcomeTimer);
    this.welcomeTimer=null;
    const socket=this.ws;
    this.ws=null;
    try { socket?.close(); } catch (_) { /* Already closed. */ }
  }

  _dropRoster(previousMode) {
    const peerIds=[...this.peers.keys()];
    const hadSession=this.playerId!==null;
    this.peers.clear();
    this.playerId=null;
    this.protocol=0;
    this.globalOnline=null;
    this.lastStateKey=null;
    this.lastStateCheckAt=-Infinity;
    this.lastSentAt=-Infinity;
    if(this.pendingReliable.length){
      this.cb.onSendRejected?.({reason:'disconnect',count:this.pendingReliable.length});
      this.pendingReliable.length=0;
    }
    if (this.localSelfState?.riding_on) this.localSelfState={...this.localSelfState,riding_on:0};
    for (const id of peerIds) this.cb.onPlayerLeave?.(id);
    if (hadSession || peerIds.length) this.cb.onDisconnect?.({mode:previousMode,peerIds});
  }

  _reset() {
    const generation=++this.generation;
    window.clearTimeout(this.retryTimer);
    window.clearInterval(this.localTimer);
    this.retryTimer=this.localTimer=null;
    const previous=this.mode;
    if (this.bc) {
      try { this.bc.postMessage({type:'leave', id:this.playerId}); } catch (_) {}
      this.bc.onmessage=null;
      try { this.bc.close(); } catch (_) {}
      this.bc=null;
    }
    this._retireSocket();
    // Roster callbacks may ask for current status or send state; nothing should reach the retired connection.
    this.mode='connecting';
    this._dropRoster(previous);
    this.lastSentAt=-Infinity;
    return generation;
  }

  disconnect() {
    this._reset();
    if (this.listening) {
      window.removeEventListener('online',this.onNetworkOnline);
      window.removeEventListener('pagehide',this.onPageHide);
      this.listening=false;
    }
    this._status('offline','ยังไม่ได้เชื่อมต่อเซิร์ฟเวอร์รวม');
  }

  _openSocket(generation,attempt) {
    if (generation!==this.generation) return;
    this._status('connecting',attempt===1
      ? 'กำลังเชื่อมต่อเซิร์ฟเวอร์รวม… ถ้าเพิ่งเริ่มระบบอาจใช้เวลาครู่หนึ่ง'
      : `กำลังลองเชื่อมต่อเซิร์ฟเวอร์อีกครั้ง (${attempt}/${MAX_ATTEMPTS})…`);
    let ws;
    try { ws = new WebSocket(this.wsUrl); }
    catch (_) { this._scheduleRetry(generation,attempt); return; }
    this.ws=ws;
    let welcomed=false;
    const current=() => generation===this.generation && this.ws===ws;
    const fail=() => {
      if (!current()) return;
      const previous=this.mode;
      this._retireSocket();
      this.mode='connecting';
      this._dropRoster(previous);
      this._scheduleRetry(generation,welcomed ? 0 : attempt);
    };
    this.welcomeTimer=window.setTimeout(fail,WELCOME_TIMEOUT);
    ws.addEventListener('message', (event) => {
      if (!current() || typeof event.data !== 'string') return;
      let data;
      try { data=JSON.parse(event.data); } catch (_) { return; }
      if (!data || typeof data !== 'object') return;
      if (!welcomed) {
        if (data.type!=='welcome' || !validId(data.id) || !Array.isArray(data.players)) return;
        welcomed=true;
        window.clearTimeout(this.welcomeTimer);
        this.welcomeTimer=null;
        this.playerId=data.id;
        this.protocol=data.protocol===2?2:1;
        this.globalOnline=null;
        const roster = data.players.filter(player => validId(player?.id) && player.id!==this.playerId);
        for (const player of roster) this.peers.set(player.id,0);
        this._status('ws','เชื่อมต่อเซิร์ฟเวอร์รวมแล้ว · เล่นกับผู้เล่นจากเครื่องอื่นได้');
        this._presence(validId(data.online)?data.online:1+roster.length);
        // Negotiate v2 before callbacks may issue community or social commands.
        if(this.protocol>=2)this.sendState(this.localSelfState||{},true);
        this.cb.onWelcome?.(this.playerId,roster);
        if (this.protocol<2&&this.localSelfState) this.sendState(this.localSelfState,true);
        return;
      }
      if (data.type==='player_state' || data.type==='player_join') this._peer(data.player);
      else if (data.type==='player_leave') this._leave(data.id,data.reason);
      else if (data.type==='snapshot' && Array.isArray(data.players)) {
        for (const player of data.players) this._peer(player);
      }
      else if (data.type==='online_count') this._presence(data.online);
      else if (data.type==='player_event') this._playerEvent(data);
      else if (data.type==='community_event') this.cb.onCommunityEvent?.(data);
      else if (data.type==='event_rejected') this.cb.onSendRejected?.({reason:data.reason||'server_rejected'});
    });
    ws.addEventListener('close',fail);
    ws.addEventListener('error',fail);
  }

  _scheduleRetry(generation,attempt) {
    if (generation!==this.generation) return;
    if (attempt>=MAX_ATTEMPTS) {
      this._status('offline','เชื่อมต่อเซิร์ฟเวอร์รวมไม่ได้ · ยังเล่นคนเดียวได้ กดเชื่อมต่อใหม่เมื่อต้องการ');
      return;
    }
    const retryIn=Math.min(12000, 1000*(2**Math.max(0,attempt-1)));
    this._status('connecting','ยังไม่ได้เข้าเซิร์ฟเวอร์รวม · ระบบจะลองเชื่อมต่อใหม่');
    this.retryTimer=window.setTimeout(() => {
      this.retryTimer=null;
      this._openSocket(generation,attempt+1);
    },retryIn);
  }

  _peer(player) {
    if (!validId(player?.id) || player.id===this.playerId) return;
    const fresh=!this.peers.has(player.id);
    this.peers.set(player.id,performance.now());
    this.cb.onPlayerUpdate?.(player);
    if(fresh&&(this.mode==='local'||this.protocol<2)) this._presence(1+this.peers.size);
  }

  _leave(id,reason) {
    if (this.peers.delete(id)){
      this.cb.onPlayerLeave?.(id,reason?{reason}:undefined);
      if(this.mode==='local'||this.protocol<2)this._presence(1+this.peers.size);
    }
  }

  _playerEvent(data){
    if(!validId(data?.id)||data.id===this.playerId||!this.peers.has(data.id)||!['chat','emote'].includes(data.kind)||typeof data.text!=='string')return;
    this.cb.onPlayerEvent?.({id:data.id,kind:data.kind,text:data.text,eventId:data.eventId});
  }

  _startLocal(generation) {
    if (generation!==this.generation) return;
    if (!('BroadcastChannel' in window)) {
      this._status('offline','ไม่มีเซิร์ฟเวอร์รวม · เล่นคนเดียวบนเครื่องนี้');
      return;
    }
    let channel;
    try { channel=new BroadcastChannel(LOCAL_CHANNEL); }
    catch (_) {
      this._status('offline','ไม่สามารถซิงก์ระหว่างแท็บได้ · เล่นคนเดียวบนเครื่องนี้');
      return;
    }
    this.bc=channel;
    this.playerId=this.localId;
    channel.onmessage=(event) => {
      if (this.bc!==channel || generation!==this.generation) return;
      const data=event.data;
      if (!data || !validId(data.id) || data.id===this.playerId) return;
      if (data.type==='leave') this._leave(data.id);
      else if(data.type==='social')this._playerEvent(data);
      else if ((data.type==='hello' || data.type==='state') && data.player?.id===data.id) {
        this._peer(data.player);
        if (data.type==='hello' && this.localSelfState) this.sendState(this.localSelfState,true);
      }
    };
    this.localTimer=window.setInterval(() => {
      if (this.bc!==channel) return;
      for (const [id,seen] of this.peers) if (performance.now()-seen>LOCAL_STALE_MS) this._leave(id);
    },4000);
    this._status('local','โหมดในเครื่อง · เห็นเฉพาะแท็บเบราว์เซอร์นี้ ไม่ใช่เซิร์ฟเวอร์รวม');
    this._presence(1);
    this.cb.onWelcome?.(this.playerId,[]);
    if (this.localSelfState) this._sendLocal('hello',movementState(this.localSelfState,0));
  }

  _sendLocal(type,state) {
    try { this.bc?.postMessage({type,id:this.playerId,player:{...state,id:this.playerId}}); }
    catch (_) { /* Closed tab or unsupported state. */ }
  }

  _flushReliable() {
    if(this.mode!=='ws'||this.ws?.readyState!==WebSocket.OPEN)return;
    while(this.pendingReliable.length&&(this.ws.bufferedAmount||0)<MAX_BUFFERED_BYTES){
      try {this.ws.send(this.pendingReliable[0]);this.pendingReliable.shift();}
      catch (_) {break;}
    }
  }

  _queueReliable(payload){
    let wire;
    try{wire=JSON.stringify(payload);}catch(_){return false;}
    if(new TextEncoder().encode(wire).byteLength>MAX_PACKET_BYTES)return false;
    this._flushReliable();
    if(this.mode!=='ws'||this.ws?.readyState!==WebSocket.OPEN||this.pendingReliable.length>=MAX_RELIABLE_QUEUE)return false;
    this.pendingReliable.push(wire);
    this._flushReliable();
    return true;
  }

  sendCommunityAction(action) {
    if(this.protocol<2||this.mode!=='ws'||!action||typeof action!=='object'||Array.isArray(action))return false;
    if(Object.keys(action).length>32||Object.values(action).some(v=>v!==null&&!['string','number','boolean'].includes(typeof v)))return false;
    return this._queueReliable({...action,type:'community_action'});
  }

  sendSocial(kind,text) {
    if(!['chat','emote'].includes(kind)||typeof text!=='string')return false;
    const message=Array.from(text.trim()).slice(0,kind==='chat'?48:16).join('');
    if(!message)return false;
    if(this.mode==='local'&&this.bc){
      try{
        if(this.localSelfState)this._sendLocal('state',movementState(this.localSelfState,0));
        this.bc.postMessage({type:'social',id:this.playerId,kind,text:message,eventId:++this.eventSerial});
        return true;
      }catch(_){return false;}
    }
    if(this.mode!=='ws')return false;
    // Previous Rust servers only understood chat as part of player state.
    if(this.protocol<2)return this._queueReliable({...movementState(this.localSelfState||{},0),chat:kind==='chat'?message:'',emote:kind==='emote'?message:'',type:'state'});
    return this._queueReliable({type:kind,text:message});
  }

  sendState(state,force = false) {
    this.localSelfState=state; // Always keep the latest live state, even while connecting.
    if (this.mode!=='ws' && this.mode!=='local') return;
    this._flushReliable();
    const now=performance.now(), since=now-this.lastSentAt;
    if (!force && now-this.lastStateCheckAt<STATE_INTERVAL_MS) return;
    this.lastStateCheckAt=now;
    // A movement snapshot is disposable; do not grow the socket's native queue.
    if(this.mode==='ws'&&(this.ws?.readyState!==WebSocket.OPEN||this.pendingReliable.length||(this.ws.bufferedAmount||0)>=MAX_BUFFERED_BYTES))return;
    const payload=movementState(state,this.protocol);
    const key=JSON.stringify(payload);
    if(!force&&since<HEARTBEAT_MS&&key===this.lastStateKey)return;
    if(this.mode==='ws'){
      try {this.ws.send(JSON.stringify({...payload,type:'state'}));}catch(_){return;}
    }else if(this.bc)this._sendLocal('state',payload);
    this.lastSentAt=now;
    this.lastStateKey=key;
  }
}
