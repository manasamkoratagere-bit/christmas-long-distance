/* Connects friends directly to each other, browser to browser (WebRTC, through PeerJS).
   One open page acts as the hub for a party. If it closes, another guest's page takes over.
   Every guest's browser keeps a copy of the party, so the keepsake page still opens later.
   To use your own PeerJS server, set window.PARTY_PEER_SERVER = {host, port, path, secure} before this file. */
(() => {
  if (window.claude?.use) return;
  const PREFIX = 'christmas-long-distance-', OPTS = window.PARTY_PEER_SERVER || {};
  const parties = new Map(), wait = ms => new Promise(r => setTimeout(r, ms));
  const offline = () => ({ code: 'unavailable', message: 'offline' });
  let current = null;

  /* ---- copy kept in this browser ---- */
  const idb = new Promise(res => { try { const q = indexedDB.open('christmas-long-distance', 1); q.onupgradeneeded = () => q.result.createObjectStore('p'); q.onsuccess = () => res(q.result); q.onerror = () => res(null); } catch { res(null); } });
  const read = async code => { const d = await idb; return d && new Promise(r => { const q = d.transaction('p').objectStore('p').get(code); q.onsuccess = () => r(q.result || null); q.onerror = () => r(null); }); };
  const keep = p => { clearTimeout(p.saver); p.saver = setTimeout(async () => { const d = await idb; try { d?.transaction('p', 'readwrite').objectStore('p').put({ docs: p.docs, hub: p.hub }, p.code); } catch {} }, 250); };

  function party(code) {
    let p = parties.get(code);
    if (!p) {
      p = { code, docs: {}, subs: new Set(), hub: false, wasHub: false, conns: new Map(), up: null, seen: 0, people: {}, mine: null, onPeers: new Set(), self: Math.random().toString(36).slice(2) };
      p.loaded = read(code).then(s => { if (s) { p.docs = { ...s.docs, ...p.docs }; p.wasHub = !!s.hub; } });
      parties.set(code, p);
    }
    return p;
  }
  const codeOf = path => path.split('/')[1];
  const root = p => 'parties/' + p.code;
  const valid = (p, path) => typeof path === 'string' && (path === root(p) || path.startsWith(root(p) + '/')) && path.length < 200;
  const alive = (p, path) => p.docs[path] && !p.docs[path].x;

  /* ---- documents: newest change wins ---- */
  const merge = (a, b) => { const o = { ...a }; for (const k in b) { if (k === '__proto__') continue; o[k] = b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && o[k] && typeof o[k] === 'object' && !Array.isArray(o[k]) ? merge(o[k], b[k]) : b[k]; } return o; };
  const freeze = o => { if (o && typeof o === 'object') { Object.values(o).forEach(freeze); Object.freeze(o); } return o; };
  function apply(p, m) {
    if (!valid(p, m.path)) return;
    const old = p.docs[m.path], t = Number(m.t) || Date.now();
    if (m.op === 'delete') p.docs[m.path] = { x: 1, t };
    else if (m.op === 'update') { if (old && !old.x) p.docs[m.path] = { v: merge(old.v, m.data), t }; }
    else p.docs[m.path] = { v: m.data, t };
    keep(p); fire(p);
  }
  function mergeAll(p, docs) { for (const k in docs || {}) if (valid(p, k) && docs[k] && (!p.docs[k] || docs[k].t > p.docs[k].t)) p.docs[k] = docs[k]; keep(p); fire(p); }
  const fire = p => { if (p.q) return; p.q = 1; setTimeout(() => { p.q = 0; p.subs.forEach(f => f()); }); };
  const snap = (p, path) => ({ id: path.split('/').pop(), exists: !!alive(p, path), data: () => alive(p, path) ? freeze(structuredClone(p.docs[path].v)) : undefined, metadata: { fromCache: false, hasPendingWrites: false } });
  const list = (p, col) => { const n = col.split('/').length + 1, docs = Object.keys(p.docs).filter(k => k.startsWith(col + '/') && k.split('/').length === n && !p.docs[k].x).sort().map(k => snap(p, k)); return { docs, size: docs.length, empty: !docs.length, metadata: { fromCache: false } }; };

  /* ---- connections ---- */
  const sendAll = (p, m, not) => p.conns.forEach((c, id) => { if (id !== not && c.open) c.send(m); });
  const tell = p => { const peers = Object.entries({ ...p.people, [p.self]: p.mine || {} }).map(([id, pr]) => ({ peer: id, by: null, isMe: id === p.self, sameTab: id === p.self, kind: 'viewer', guest: false, presence: pr })); p.onPeers.forEach(f => f({ peers, joined: [], left: [], updated: [] })); };
  const watch = (c, dead) => { let last = Date.now(); c.on('data', () => last = Date.now()); const t = setInterval(() => { if (Date.now() - last > 20000) { clearInterval(t); try { c.close(); } catch {} dead(); } else if (c.open) c.send({ k: 'ping' }); }, 5000); c.on('close', () => { clearInterval(t); dead(); }); c.on('error', () => { clearInterval(t); dead(); }); };

  const beHub = p => new Promise((res, rej) => {
    const peer = new Peer(PREFIX + p.code, OPTS); let done = false;
    const t = setTimeout(() => { if (!done) { done = true; peer.destroy(); rej(offline()); } }, 12000);
    peer.on('open', () => { if (done) return; done = true; clearTimeout(t); p.peer = peer; p.hub = true; p.up = null; keep(p); tell(p); res(true); });
    peer.on('error', e => { if (!done) { done = true; clearTimeout(t); peer.destroy(); e.type === 'unavailable-id' ? res(false) : rej(offline()); } });
    peer.on('disconnected', () => { if (!peer.destroyed && p.hub) setTimeout(() => { try { peer.reconnect(); } catch {} }, 1500); });
    peer.on('connection', c => {
      let who = null;
      const gone = () => { if (p.conns.get(c.connectionId) === c) { p.conns.delete(c.connectionId); if (who) { delete p.people[who]; sendAll(p, { k: 'gone', id: who }); tell(p); } } };
      c.on('open', () => p.conns.set(c.connectionId, c)); watch(c, gone);
      c.on('data', m => {
        if (!m || typeof m !== 'object') return;
        if (m.k === 'hello') { mergeAll(p, m.docs); c.send({ k: 'state', docs: p.docs, people: { ...p.people, [p.self]: p.mine || {} } }); }
        if (m.k === 'op') { m.t = Math.max(Date.now(), (p.docs[m.path]?.t || 0) + 1); apply(p, m); sendAll(p, m); }
        if (m.k === 'here' && typeof m.id === 'string') { who = m.id; p.people[who] = m.pr || {}; sendAll(p, m, c.connectionId); tell(p); }
      });
    });
  });

  /* resolves true when joined, false when nobody is hosting that code */
  const joinHub = p => new Promise((res, rej) => {
    const peer = new Peer(OPTS); let done = false;
    const end = (f, v) => { if (!done) { done = true; clearTimeout(t); if (v !== true) peer.destroy(); f(v); } };
    const t = setTimeout(() => end(rej, offline()), 15000);
    peer.on('error', e => end(e.type === 'peer-unavailable' ? res : rej, e.type === 'peer-unavailable' ? false : offline()));
    peer.on('open', () => {
      const c = peer.connect(PREFIX + p.code, { reliable: true });
      const lost = () => { if (p.up === c) { p.up = null; p.people = {}; tell(p); peer.destroy(); if (p.subs.size) open(p); } };
      c.on('open', () => c.send({ k: 'hello', docs: p.docs })); watch(c, lost);
      c.on('data', m => {
        if (!m || typeof m !== 'object') return;
        if (m.k === 'state') { p.up = c; p.peer = peer; p.hub = false; mergeAll(p, m.docs); p.people = { ...m.people }; delete p.people[p.self]; if (p.mine) c.send({ k: 'here', id: p.self, pr: p.mine }); (p.waiting || []).splice(0).forEach(o => c.send(o)); tell(p); end(res, true); }
        if (m.k === 'op') apply(p, m);
        if (m.k === 'here' && m.id !== p.self) { p.people[m.id] = m.pr || {}; tell(p); }
        if (m.k === 'gone') { delete p.people[m.id]; tell(p); }
      });
    });
  });

  /* keep trying until connected, or take over as the hub */
  function open(p) {
    return p.opening ||= (async () => {
      await p.loaded; let misses = 0;
      while (!p.hub && !p.up) {
        try {
          if (p.wasHub && !misses) { if (await beHub(p)) break; }
          if (await joinHub(p)) break;
          misses++;
          if (alive(p, root(p)) && misses > 1) { await wait(Math.random() * 1500); if (await beHub(p)) break; }
        } catch {}
        p.wasHub = false; await wait(1200);
      }
      p.opening = null;
    })();
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) parties.forEach(p => p.subs.size && !p.hub && !p.up && open(p)); });
  addEventListener('pagehide', () => parties.forEach(p => p.peer?.destroy()));

  async function write(path, op, data) {
    const p = party(codeOf(path)); await p.loaded;
    if (path === root(p) && op === 'set' && !p.hub && !p.up) { if (!await beHub(p)) throw offline(); }
    if (op === 'update' && !alive(p, path)) throw { code: 'invalid_argument' };
    const m = { k: 'op', path, op, data: data && JSON.parse(JSON.stringify(data)), t: Math.max(Date.now(), (p.docs[path]?.t || 0) + 1) };
    apply(p, m);
    if (p.hub) sendAll(p, m); else if (p.up?.open) p.up.send(m); else { (p.waiting ||= []).push(m); open(p); }
  }
  const listen = (p, make, cb) => { current = p.code; let last; const f = () => { const s = make(), k = JSON.stringify(s.docs ? s.docs.map(d => [d.id, d.data()]) : [s.exists, s.data()]); if (k !== last) { last = k; cb(s); } }; p.subs.add(f); p.loaded.then(() => { fire(p); open(p); }); return () => p.subs.delete(f); };
  const db = {
    doc: path => { const p = party(codeOf(path)); return {
      id: path.split('/').pop(), path,
      async get() { await p.loaded; if (!alive(p, root(p)) && !p.hub && !p.up) await joinHub(p); return snap(p, path); },
      set: d => write(path, 'set', d), update: d => write(path, 'update', d), delete: () => write(path, 'delete'),
      onSnapshot: cb => listen(p, () => snap(p, path), cb) }; },
    collection: path => { const p = party(codeOf(path)); return { async get() { await p.loaded; return list(p, path); }, onSnapshot: cb => listen(p, () => list(p, path), cb) }; }
  };
  const room = { async join(name) {
    const p = party(name.replace('party-', '').toUpperCase());
    return {
      async presence(patch) { p.mine = { ...p.mine }; for (const k in patch) patch[k] === null ? delete p.mine[k] : p.mine[k] = patch[k]; const m = { k: 'here', id: p.self, pr: p.mine }; p.hub ? sendAll(p, m) : p.up?.open && p.up.send(m); tell(p); },
      onPeers(f) { p.onPeers.add(f); setTimeout(() => tell(p)); return () => p.onPeers.delete(f); },
      async leave() { p.onPeers.clear(); p.mine = null; const m = { k: 'here', id: p.self, pr: {} }; p.hub ? sendAll(p, m) : p.up?.open && p.up.send(m); }
    }; } };
  const assets = { async upload(blob) {
    const bm = await createImageBitmap(blob), k = Math.min(1, 1100 / Math.max(bm.width, bm.height)), c = document.createElement('canvas');
    c.width = bm.width * k; c.height = bm.height * k; c.getContext('2d').drawImage(bm, 0, 0, c.width, c.height);
    const id = 'photo-' + Array.from(crypto.getRandomValues(new Uint8Array(8)), b => b.toString(16).padStart(2, '0')).join('');
    await write(`parties/${current}/photos/${id}`, 'set', { src: c.toDataURL('image/jpeg', .8) });
    return { id, url: window.partyPhoto(id) };
  } };
  window.partyPhoto = id => { const p = parties.get(current), s = p && alive(p, `parties/${current}/photos/${id}`) && p.docs[`parties/${current}/photos/${id}`].v.src; return typeof s === 'string' && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(s) ? s : 'data:,'; };
  window.claude = { direct: true, use: async n => ({ db, room, assets })[n] || null };
})();
