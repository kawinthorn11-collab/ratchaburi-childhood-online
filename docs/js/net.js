// Same-origin Rust by default; static hosting is explicitly local unless a WS URL is set.
const MAX_ATTEMPTS = 5;
const WELCOME_TIMEOUT = 15000;
const LOCAL_STALE_MS = 15000;
const LOCAL_CHANNEL = 'ratchaburi-2014-local-sync-v2';
const STORAGE_KEY = 'ratchaburi_ws_url';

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
        const roster = data.players.filter(player => validId(player?.id) && player.id!==this.playerId);
        for (const player of roster) this.peers.set(player.id,0);
        this._status('ws','เชื่อมต่อเซิร์ฟเวอร์รวมแล้ว · เล่นกับผู้เล่นจากเครื่องอื่นได้');
        this.cb.onWelcome?.(this.playerId,roster);
        if (this.localSelfState) this.sendState(this.localSelfState,true);
        return;
      }
      if (data.type==='player_state' || data.type==='player_join') this._peer(data.player);
      else if (data.type==='player_leave') this._leave(data.id);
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
    this.peers.set(player.id,performance.now());
    this.cb.onPlayerUpdate?.(player);
  }

  _leave(id) {
    if (this.peers.delete(id)) this.cb.onPlayerLeave?.(id);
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
    this.cb.onWelcome?.(this.playerId,[]);
    if (this.localSelfState) this._sendLocal('hello',this.localSelfState);
  }

  _sendLocal(type,state) {
    try { this.bc?.postMessage({type,id:this.playerId,player:{...state,id:this.playerId}}); }
    catch (_) { /* Closed tab or unsupported state. */ }
  }

  sendState(state,force = false) {
    this.localSelfState={...state};
    if (this.mode!=='ws' && this.mode!=='local') return;
    const now=performance.now();
    if (!force && now-this.lastSentAt<50) return;
    this.lastSentAt=now;
    if (this.mode==='ws' && this.ws?.readyState===WebSocket.OPEN) {
      try { this.ws.send(JSON.stringify({...state,type:'state'})); } catch (_) {}
    } else if (this.mode==='local' && this.bc) this._sendLocal('state',state);
  }
}
