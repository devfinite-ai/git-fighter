// Minimal SignalR client: the JSON hub protocol over one WebSocket, with reconnect. It receives
// messages and can invoke hub methods (invoke returns a promise of the result). Written here
// instead of pulling in @microsoft/signalr (no Node/npm on this PC and no downloaded code in the
// stage). The bridge's tests speak the same protocol (BridgeTests).
//   const hub = new HubConnection('/hub'); hub.on('event', fn); hub.onStatus(fn); hub.start();
//   const r = await hub.invoke('Hit', key);   // rejects if the connection drops first
const RS = '\u001e';

export class HubConnection {
  constructor(path) {
    const u = new URL(path, window.location.href);
    u.protocol = u.protocol === 'https:' ? 'wss:' : 'ws:';
    this.url = u.toString();
    this.handlers = new Map();
    this.statusFns = [];
    this.ws = null;
    this.pinger = null;
    this.calls = new Map();
    this.nextId = 1;
  }

  invoke(target, ...args) {
    const ws = this.ws;
    if (!ws || ws.readyState !== 1 || !this.live) return Promise.reject(new Error('not connected'));
    const id = String(this.nextId++);
    return new Promise((resolve, reject) => {
      this.calls.set(id, { resolve, reject });
      ws.send(JSON.stringify({ type: 1, invocationId: id, target, arguments: args }) + RS);
    });
  }

  on(target, fn) { this.handlers.set(target, fn); }
  onStatus(fn) { this.statusFns.push(fn); }
  status(s) { for (const fn of this.statusFns) fn(s); }

  start() {
    this.status('connecting');
    const ws = new WebSocket(this.url);
    this.ws = ws;
    let buffer = '';
    let handshaken = false;
    this.live = false;
    ws.onopen = () => {
      ws.send(JSON.stringify({ protocol: 'json', version: 1 }) + RS);
      // The server drops clients it has not heard from in 30 s.
      this.pinger = setInterval(() => { if (ws.readyState === 1) ws.send(JSON.stringify({ type: 6 }) + RS); }, 15000);
    };
    ws.onmessage = (m) => {
      buffer += m.data;
      const last = buffer.lastIndexOf(RS);
      if (last < 0) return;
      const records = buffer.slice(0, last).split(RS);
      buffer = buffer.slice(last + 1);
      for (const rec of records) {
        if (!rec) continue;
        const msg = JSON.parse(rec);
        if (!handshaken) {
          handshaken = true;
          if (msg.error) { this.status('error: ' + msg.error); ws.close(); return; }
          this.live = true;
          this.status('live');
          continue;
        }
        if (msg.type === 1) {
          const fn = this.handlers.get(msg.target);
          if (fn) fn(...(msg.arguments || []));
        } else if (msg.type === 3) {
          const call = this.calls.get(msg.invocationId);
          this.calls.delete(msg.invocationId);
          if (call) { if (msg.error) call.reject(new Error(msg.error)); else call.resolve(msg.result); }
        } else if (msg.type === 7) {
          ws.close();
        }
      }
    };
    ws.onclose = () => {
      clearInterval(this.pinger);
      this.live = false;
      for (const call of this.calls.values()) call.reject(new Error('connection lost'));
      this.calls.clear();
      this.status('reconnecting');
      setTimeout(() => this.start(), 2000);
    };
    ws.onerror = () => { /* onclose follows and reconnects */ };
  }
}
