// Projector Home for LG webOS: phone remote server.
// Serves the same remote.html as the projector on http://<TV IP>:8080 and turns its /api calls
// into the TV's own control protocol (SSAP over wss://127.0.0.1:3001, the one LG's ThinQ app uses).
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const url = require('url');
const WebSocket = require('ws');

const PORT = 8080;
const KEY_FILE = path.join(__dirname, 'client-key.txt');
const APP_ID = 'md.grin.lghome';
let VERSION = '1.0.0';
try { VERSION = JSON.parse(fs.readFileSync(path.join(__dirname, '../../applications/md.grin.lghome/appinfo.json'), 'utf8')).version; } catch (e) {}

// Keep the webOS JS service alive while it runs as a system service (no-op when started with plain node).
try {
  const Service = require('webos-service');
  const svc = new Service('md.grin.lghome.service');
  svc.activityManager.create('keepAlive', () => {});
  svc.register('start', m => m.respond({ returnValue: true, port: PORT }));
  svc.register('status', m => m.respond({ returnValue: true, paired: !!clientKey, port: PORT }));
} catch (e) { /* running outside webOS */ }

// ---------- SSAP client ----------
let clientKey = '';
try { clientKey = fs.readFileSync(KEY_FILE, 'utf8').trim(); } catch (e) {}
let ws = null, ready = false, seq = 0;
const pending = new Map();
const subs = new Map();
const cache = { volume: undefined, muted: false, fg: '' };
let pointer = null;

const MANIFEST = JSON.parse(fs.readFileSync(path.join(__dirname, 'pairing.json'), 'utf8')).manifest;

function connect() {
  ready = false;
  ws = new WebSocket('wss://127.0.0.1:3001', { rejectUnauthorized: false });
  ws.on('open', () => {
    const payload = { forcePairing: false, pairingType: 'PROMPT', manifest: MANIFEST };
    if (clientKey) payload['client-key'] = clientKey;
    ws.send(JSON.stringify({ type: 'register', id: 'reg0', payload }));
  });
  ws.on('message', raw => {
    let m; try { m = JSON.parse(raw); } catch (e) { return; }
    if (m.id === 'reg0') {
      if (m.type === 'registered') {
        ready = true;
        onReady();
        if (m.payload && m.payload['client-key'] && m.payload['client-key'] !== clientKey) {
          clientKey = m.payload['client-key'];
          try { fs.writeFileSync(KEY_FILE, clientKey); } catch (e) {}
        }
      }
      return;
    }
    const sub = subs.get(m.id);
    if (sub) { sub(m.payload || {}); return; }
    const p = pending.get(m.id);
    if (p) { pending.delete(m.id); clearTimeout(p.t); p.res(m.type === 'error' ? { returnValue: false, error: m.error } : (m.payload || {})); }
  });
  const retry = () => { ready = false; pointer = null; setTimeout(connect, 3000); };
  ws.on('close', retry);
  ws.on('error', () => { try { ws.close(); } catch (e) {} });
}
connect();

function subscribe(uri, cb) {
  const id = 's' + (++seq);
  subs.set(id, cb);
  ws.send(JSON.stringify({ type: 'subscribe', id, uri, payload: {} }));
}
const STOCK_HOME = /^com\.webos\.app\.(home|homeconnect)$/;
let lastPower = '', lastOpen = 0;
function openHome() {
  if (Date.now() - lastOpen < 1500) return;
  lastOpen = Date.now();
  ssap('ssap://system.launcher/launch', { id: APP_ID });
}
function onReady() {
  subs.clear();
  subscribe('ssap://audio/getVolume', p => {
    const vs = p.volumeStatus || p;
    if (vs.volume !== undefined) cache.volume = vs.volume;
    const m = vs.muteStatus !== undefined ? vs.muteStatus : vs.muted;
    if (m !== undefined) cache.muted = !!m;
  });
  subscribe('ssap://com.webos.applicationManager/getForegroundAppInfo', p => {
    if (p.appId === undefined) return;
    cache.fg = p.appId;
  });

  openPointer();
}

function ssap(uri, payload) {
  return new Promise(res => {
    if (!ready) return res({ returnValue: false, error: 'not paired' });
    const id = 'r' + (++seq);
    const t = setTimeout(() => { pending.delete(id); res({ returnValue: false, error: 'timeout' }); }, 5000);
    pending.set(id, { res, t });
    ws.send(JSON.stringify({ type: 'request', id, uri, payload: payload || {} }));
  });
}

let pointerOpening = null;
function openPointer() {
  if (pointerOpening) return pointerOpening;
  pointerOpening = (async () => {
    const r = await ssap('ssap://com.webos.service.networkinput/getPointerInputSocket');
    if (!r.socketPath) return null;
    const p = new WebSocket(r.socketPath, { rejectUnauthorized: false });
    await new Promise(ok => { p.once('open', ok); p.once('error', ok); });
    if (p.readyState !== WebSocket.OPEN) return null;
    p.on('close', () => { if (pointer === p) pointer = null; });
    p.on('error', () => {});
    pointer = p;
    return p;
  })().then(p => { pointerOpening = null; return p; }, () => { pointerOpening = null; return null; });
  return pointerOpening;
}
async function button(name) {
  let p = pointer && pointer.readyState === WebSocket.OPEN ? pointer : await openPointer();
  if (!p) return false;
  p.send('type:button\nname:' + name + '\n\n');
  return true;
}


// ---------- picture settings (needs root: the server runs from Homebrew Channel's startup) ----------
const picture = { backlight: undefined, warm: undefined };
function luna(uri, payload) {
  return new Promise(res => {
    require('child_process').execFile('luna-send', ['-n', '1', '-f', uri, JSON.stringify(payload || {})], { timeout: 5000 }, (err, out) => {
      if (err) return res(false);
      res(/"returnValue"\s*:\s*true/.test(out) ? (out || true) : false);
    });
  });
}
let blBusy = false, blApplied = null;
async function applyBacklight() {
  if (blBusy) return;
  blBusy = true;
  while (picture.backlight !== blApplied) {
    const v = picture.backlight;
    await luna('luna://com.webos.settingsservice/setSystemSettings', { category: 'picture', settings: { backlight: String(v) } });
    blApplied = v;
  }
  blBusy = false;
}
async function readPicture() {
  const out = await luna('luna://com.webos.settingsservice/getSystemSettings', { category: 'picture', keys: ['backlight', 'eyeComfortMode'] });
  if (typeof out !== 'string') return;
  try {
    const j = JSON.parse(out).settings || {};
    if (j.backlight !== undefined && !blBusy) { picture.backlight = +j.backlight; blApplied = picture.backlight; }
    if (j.eyeComfortMode !== undefined) picture.warm = j.eyeComfortMode === 'on';
  } catch (e) {}
}
readPicture(); setInterval(readPicture, 60 * 1000);
// Our own screen is retired: make sure it is never left open.
luna('luna://com.webos.applicationManager/closeByAppId', { id: APP_ID });


// ---------- startup scripts (Homebrew Channel init.d) ship with the app ----------
// Copies initd/* next to this file into /var/lib/webosbrew/init.d when they changed, and runs the
// ad-blocking one right away so it works without a reboot.
(function syncInitd() {
  const src = path.join(__dirname, 'initd'), dst = '/var/lib/webosbrew/init.d';
  try {
    if (!fs.existsSync(dst)) return;
    fs.readdirSync(src).forEach(n => {
      const a = fs.readFileSync(path.join(src, n));
      let b = null; try { b = fs.readFileSync(path.join(dst, n)); } catch (e) {}
      if (!b || !a.equals(b)) { fs.writeFileSync(path.join(dst, n), a); fs.chmodSync(path.join(dst, n), 0o755); }
    });
    ['40grinnoads', '45grinhome'].forEach(n => require('child_process').execFile('sh', [path.join(dst, n)], () => {}));
  } catch (e) { console.error('initd: ' + e.message); }
})();

// ---------- remote API (same paths as the projector's RemoteServer) ----------
const KEYS = { up: 'UP', down: 'DOWN', left: 'LEFT', right: 'RIGHT', ok: 'ENTER', enter: 'ENTER', back: 'BACK',
  home: 'HOME', menu: 'MENU', playpause: 'PLAY', exit: 'EXIT', info: 'INFO' };
const APPS = { youtube: 'youtube.leanback.v4', netflix: 'netflix', spotify: 'spotify-beehive', browser: 'com.webos.app.browser',
  settings: 'com.palm.app.settings', hdmi: 'com.webos.app.hdmi1', cast: 'airplay', home: APP_ID };
let playing = true;
let ytBuffer = '';
async function inYouTube() { return /youtube/i.test(cache.fg || ''); }
async function ytSearch(text) {
  if (!text) return false;
  const r = await ssap('ssap://system.launcher/launch', { id: APPS.youtube,
    params: { contentTarget: 'https://www.youtube.com/tv?launch=voice&vq=' + encodeURIComponent(text) } });
  return r.returnValue !== false;
}

async function route(p, q) {
  switch (p) {
    case '/api/state':
      return { volume: cache.volume, muted: cache.muted, adb: ready, paired: ready, fg: cache.fg,
        version: VERSION, updateStatus: update.status,
        brightness: picture.backlight, warm: picture.warm };
    case '/api/key':
      if (q.k === 'power') return { ok: (await ssap('ssap://system/turnOff')).returnValue !== false };
      if (q.k === 'home') { await ssap('ssap://system.launcher/launch', { id: APP_ID }); return { ok: true }; }
      if (KEYS[q.k]) { button(KEYS[q.k]); return { ok: true }; }
      return { ok: false };
    case '/api/vol': {
      if (q.set) return { ok: (await ssap('ssap://audio/setVolume', { volume: +q.set })).returnValue !== false };
      // Same as the buttons on the LG remote: works with the TV speakers and with sound bars.
      button(q.d === 'mute' ? 'MUTE' : q.d === 'down' ? 'VOLUMEDOWN' : 'VOLUMEUP');
      return { ok: true };
    }
    case '/api/brightness': {
      // Sliders send many values; only the newest one is applied, one luna call at a time.
      picture.backlight = Math.max(0, Math.min(100, Math.round(+q.v || 0)));
      applyBacklight();
      return { ok: true };
    }
    case '/api/warm': {
      const on = q.on === '1';
      picture.warm = on;
      return { ok: await luna('luna://com.webos.settingsservice/setSystemSettings', { category: 'picture', settings: { eyeComfortMode: on ? 'on' : 'off' } }) };
    }
    case '/api/media':
      if (q.c === 'next') return { ok: await button('FASTFORWARD') };
      if (q.c === 'prev') return { ok: await button('REWIND') };
      playing = !playing;
      return { ok: (await ssap(playing ? 'ssap://media.controls/play' : 'ssap://media.controls/pause')).returnValue !== false };
    case '/api/launch': {
      const id = APPS[q.app] || q.app;
      if (q.app === 'apps') return { ok: (await ssap('ssap://system.launcher/launch', { id: APP_ID, params: { view: 'apps' } })).returnValue !== false };
      return { ok: (await ssap('ssap://system.launcher/launch', { id })).returnValue !== false };
    }
    case '/api/ytsearch': return { ok: await ytSearch(q.q || '') };
    // YouTube draws its own keyboard and ignores the system one, so text typed while it is open
    // is collected here and sent as a YouTube search on "Готово".
    case '/api/text':
      if (await inYouTube()) { ytBuffer += q.t || ''; return { ok: await ytSearch(ytBuffer) }; }
      return { ok: (await ssap('ssap://com.webos.service.ime/insertText', { text: q.t || '', replace: 0 })).returnValue !== false };
    case '/api/settext':
      if (await inYouTube()) { ytBuffer = q.t || ''; return { ok: true }; }
      return { ok: (await ssap('ssap://com.webos.service.ime/insertText', { text: q.t || '', replace: 1 })).returnValue !== false };
    case '/api/submit':
      if (await inYouTube()) { const t = ytBuffer; ytBuffer = ''; return { ok: t ? await ytSearch(t) : await button('ENTER') }; }
      return { ok: (await ssap('ssap://com.webos.service.ime/sendEnterKey')).returnValue !== false };
    case '/api/apps': {
      const r = await ssap('ssap://com.webos.applicationManager/listLaunchPoints');
      // icon: the app's own icon (130 px); art: its full-HD launcher picture (1920x1080) when it has one.
      return { apps: (r.launchPoints || []).filter(a => a.id !== APP_ID).map(a => ({ id: a.id, title: a.title,
        icon: a.largeIcon || a.icon, art: a.bgImage || a.imageForRecents || '', bg: a.bgColor || '', ic: a.iconColor || '' })) };
    }
    case '/api/update': checkUpdate(true); return { ok: true, version: VERSION };
    case '/api/setup': connect(); return { ok: true };
    default: return { ok: false };
  }
}


// ---------- updates from GitHub ----------
// The TV checks webos/dist/latest.json in the repo, and installs a newer ipk through Homebrew Channel.
const https = require('https');
const { exec, spawn } = require('child_process');
const UPDATE_BASE = 'https://raw.githubusercontent.com/ernoxq/ernoxq-projector-home/main/webos/dist/';
const update = { status: '', busy: false };
function newer(a, b) {
  const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); }
  return false;
}
function getJson(u) {
  return new Promise((res, rej) => {
    https.get(u + '?t=' + Date.now(), r => {
      let b = ''; r.on('data', d => { b += d; });
      r.on('end', () => { try { res(JSON.parse(b)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}
async function checkUpdate(manual) {
  if (update.busy) return;
  update.busy = true;
  try {
    if (manual) update.status = 'Проверяю…';
    const j = await getJson(UPDATE_BASE + 'latest.json');
    if (!newer(j.version, VERSION)) { update.status = 'Версия ' + VERSION + ' · последняя'; update.busy = false; return; }
    update.status = 'Ставлю ' + j.version + '…';
    const req = JSON.stringify({ ipkUrl: UPDATE_BASE + j.file, ipkHash: j.sha256, subscribe: true });
    const child = spawn('luna-send', ['-i', 'luna://org.webosbrew.hbchannel.service/install', req]);
    let out = '';
    const done = ok => {
      try { child.kill(); } catch (e) {}
      if (!ok) { update.status = 'Не удалось обновить'; update.busy = false; return; }
      update.status = 'Обновлено до ' + j.version + ', перезапускаю…';
      // The startup script's supervisor loop restarts this server from the new files;
      // reopen the home screen a moment later so it loads the new page too.
      spawn('sh', ['-c', 'sleep 6; luna-send -n 1 luna://com.webos.applicationManager/closeByAppId \'{"id":"' + APP_ID + '"}\'; sleep 1; ' +
        'luna-send -n 1 luna://com.webos.applicationManager/launch \'{"id":"' + APP_ID + '"}\''], { detached: true, stdio: 'ignore' }).unref();
      setTimeout(() => process.exit(0), 500);
    };
    const t = setTimeout(() => done(false), 120000);
    child.stdout.on('data', d => {
      out += d;
      if (/"finished":true/.test(out)) { clearTimeout(t); done(true); }
      else if (/"returnValue":false/.test(out)) { clearTimeout(t); done(false); }
    });
  } catch (e) { update.status = manual ? 'Нет связи с сервером обновлений' : ''; update.busy = false; }
}
setTimeout(() => checkUpdate(false), 60 * 1000);
setInterval(() => checkUpdate(false), 3 * 60 * 60 * 1000);

const APP_DIRS = [path.join(__dirname, '../../applications', APP_ID), path.join(__dirname, '../app')];
function asset(name) {
  for (const d of APP_DIRS) { const f = path.join(d, name); if (fs.existsSync(f)) return f; }
  return null;
}

http.createServer(async (req, res) => {
  const u = url.parse(req.url, true);
  res.setHeader('Access-Control-Allow-Origin', '*');
  if (u.pathname.startsWith('/api/')) {
    let body;
    try { body = await route(u.pathname, u.query); } catch (e) { body = { ok: false, error: String(e) }; }
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    return res.end(JSON.stringify(body));
  }
  const name = (u.pathname === '/' || u.pathname === '/index.html') ? 'remote.html'
    : (u.pathname === '/apple-touch-icon.png' ? 'icon.png' : u.pathname.replace(/^\/+/, ''));
  const f = /^[\w.-]+$/.test(name) ? asset(name) : null;
  if (!f) { res.writeHead(404); return res.end('not found'); }
  const type = name.endsWith('.html') ? 'text/html; charset=utf-8' : name.endsWith('.png') ? 'image/png' : 'application/octet-stream';
  res.writeHead(200, { 'Content-Type': type });
  fs.createReadStream(f).pipe(res);
}).on('error', e => { console.error('http: ' + e.message); if (e.code === 'EADDRINUSE') process.exit(0); }).listen(PORT, '0.0.0.0');
