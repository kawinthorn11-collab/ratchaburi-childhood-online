// Multiplayer Network Client
// Connects to Rust WebSocket server (/ws) by default.
// Gracefully falls back to BroadcastChannel when hosted statically on GitHub Pages without a WS backend.

export class MultiplayerClient {
  constructor(callbacks) {
    this.cb = callbacks;
    this.ws = null;
    this.bc = null;
    this.mode = 'connecting'; // 'ws' | 'local' | 'offline'
    this.playerId = null;
    this.lastSentAt = 0;
    this.wsUrl = this._resolveWsUrl();
    this.localId = Math.floor(1000 + Math.random() * 8999);
    this.localSelfState = null;
  }

  _resolveWsUrl() {
    const params = new URLSearchParams(window.location.search);
    const paramWs = params.get('ws');
    if (paramWs) return paramWs;

    const saved = window.localStorage.getItem('ratchaburi_ws_url');
    if (saved) return saved;

    if (window.location.protocol === 'http:' || window.location.protocol === 'https:') {
      const host = window.location.host;
      // Static GitHub Pages has no /ws endpoint unless user configures external Rust server
      if (host.endsWith('github.io')) {
        return '';
      }
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      return `${proto}//${host}/ws`;
    }
    return '';
  }

  connect(customUrl) {
    if (typeof customUrl === 'string') {
      this.wsUrl = customUrl.trim();
      if (this.wsUrl) {
        window.localStorage.setItem('ratchaburi_ws_url', this.wsUrl);
      } else {
        window.localStorage.removeItem('ratchaburi_ws_url');
      }
    }

    this._cleanup();

    if (!this.wsUrl) {
      this._startLocalBroadcastFallback('โหมดซิงก์หลายแท็บในเครื่อง (GitHub Pages Static)');
      return;
    }

    this.mode = 'connecting';
    this.cb.onStatus?.('connecting', `กำลังเชื่อมต่อ ${this.wsUrl} ...`);

    try {
      const ws = new WebSocket(this.wsUrl);
      this.ws = ws;
      let opened = false;

      const failTimer = window.setTimeout(() => {
        if (!opened) {
          try { ws.close(); } catch (_) {}
          this._startLocalBroadcastFallback('ไม่พบเซิร์ฟเวอร์ Rust ภายนอก — สลับเป็นโหมดซิงก์หลายแท็บในเครื่อง');
        }
      }, 2800);

      ws.addEventListener('open', () => {
        opened = true;
        window.clearTimeout(failTimer);
        this.mode = 'ws';
        this.cb.onStatus?.('online', `เชื่อมต่อเซิร์ฟเวอร์ Rust แล้ว (${this.wsUrl})`);
        if (this.localSelfState) {
          this.sendState(this.localSelfState, true);
        }
      });

      ws.addEventListener('message', (ev) => {
        try {
          const msg = JSON.parse(ev.data);
          if (msg.type === 'welcome') {
            this.playerId = msg.id;
            this.cb.onWelcome?.(msg.id, msg.players || []);
            if (this.localSelfState) {
              this.sendState(this.localSelfState, true);
            }
          } else if (msg.type === 'player_join' && msg.player) {
            this.cb.onPlayerUpdate?.(msg.player);
          } else if (msg.type === 'player_state' && msg.player) {
            this.cb.onPlayerUpdate?.(msg.player);
          } else if (msg.type === 'player_leave') {
            this.cb.onPlayerLeave?.(msg.id);
          }
        } catch (_) {}
      });

      ws.addEventListener('close', () => {
        if (opened) {
          this.mode = 'offline';
          this.cb.onStatus?.('offline', 'การเชื่อมต่อเซิร์ฟเวอร์ Rust ขาดหาย');
        }
      });

      ws.addEventListener('error', () => {
        if (!opened) {
          window.clearTimeout(failTimer);
          this._startLocalBroadcastFallback('ไม่สามารถเชื่อมเซิร์ฟเวอร์ Rust ได้ — ใช้โหมดซิงก์หลายแท็บในเครื่องแทน');
        }
      });
    } catch (_) {
      this._startLocalBroadcastFallback('สลับเป็นโหมดซิงก์หลายแท็บในเครื่อง');
    }
  }

  _startLocalBroadcastFallback(reason) {
    this.mode = 'local';
    this.playerId = this.localId;
    this.cb.onStatus?.('local', reason);
    this.cb.onWelcome?.(this.playerId, []);

    if ('BroadcastChannel' in window) {
      this.bc = new BroadcastChannel('ratchaburi-2014-local-sync');
      this.bc.onmessage = (ev) => {
        const msg = ev.data;
        if (!msg || msg.id === this.playerId) return;
        if (msg.type === 'hello') {
          this.cb.onPlayerUpdate?.(msg.player);
          if (this.localSelfState) {
            this.bc.postMessage({ type: 'state', id: this.playerId, player: { ...this.localSelfState, id: this.playerId } });
          }
        } else if (msg.type === 'state') {
          this.cb.onPlayerUpdate?.(msg.player);
        } else if (msg.type === 'leave') {
          this.cb.onPlayerLeave?.(msg.id);
        }
      };

      window.addEventListener('beforeunload', () => {
        try {
          this.bc?.postMessage({ type: 'leave', id: this.playerId });
        } catch (_) {}
      });

      if (this.localSelfState) {
        this.bc.postMessage({ type: 'hello', id: this.playerId, player: { ...this.localSelfState, id: this.playerId } });
      }
    }
  }

  sendState(state, force = false) {
    this.localSelfState = { ...state };
    const now = performance.now();
    if (!force && now - this.lastSentAt < 50) return;
    this.lastSentAt = now;

    if (this.mode === 'ws' && this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'state', ...state }));
    } else if (this.mode === 'local' && this.bc) {
      this.bc.postMessage({
        type: 'state',
        id: this.playerId,
        player: { ...state, id: this.playerId },
      });
    }
  }

  _cleanup() {
    if (this.ws) {
      try { this.ws.close(); } catch (_) {}
      this.ws = null;
    }
    if (this.bc) {
      try { this.bc.close(); } catch (_) {}
      this.bc = null;
    }
  }
}
