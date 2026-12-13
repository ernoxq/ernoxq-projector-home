// Projector Home for LG webOS — visionOS-style home at 1920x1080.
// Every tile, list item and button is focusable with the arrows and clickable with the Magic Remote.
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var SRV = 'http://127.0.0.1:8080';

  function fit() {
    var k = window.innerWidth / 1920;
    $('stage').style.transform = Math.abs(k - 1) < 0.01 ? '' : 'scale(' + k + ',' + (window.innerHeight / 1080) + ')';
  }
  window.addEventListener('resize', fit); fit();

  function luna(uri, params) {
    return new Promise(function (res) {
      try {
        var b = new PalmServiceBridge();
        b.onservicecallback = function (m) { try { res(JSON.parse(m)); } catch (e) { res({}); } };
        b.call(uri, JSON.stringify(params || {}));
      } catch (e) { res({ returnValue: false }); }
    });
  }
  function get(p) { return fetch(SRV + p).then(function (r) { return r.json(); }).catch(function () { return {}; }); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  // ---------- glyphs (vector, crisp at any size) ----------
  function svg(inner, w) { return '<svg width="' + (w || 30) + '" height="' + (w || 30) + '" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + inner + '</svg>'; }
  var G = {
    home: '<path d="M3.5 11L12 4l8.5 7v8.5h-5.5v-5h-6v5H3.5z"/>',
    search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L20 20"/>',
    grid: '<rect x="3.5" y="3.5" width="7" height="7" rx="2"/><rect x="13.5" y="3.5" width="7" height="7" rx="2"/><rect x="3.5" y="13.5" width="7" height="7" rx="2"/><rect x="13.5" y="13.5" width="7" height="7" rx="2"/>',
    hdmi: '<path d="M3 8h18v5l-3 3H6l-3-3z"/>',
    cast: '<path d="M5 17H4a1.5 1.5 0 0 1-1.5-1.5v-10A1.5 1.5 0 0 1 4 4h16a1.5 1.5 0 0 1 1.5 1.5v10A1.5 1.5 0 0 1 20 17h-1"/><path d="M12 13.5l5 6.5H7z"/>',
    play: '<rect x="2.5" y="5" width="19" height="14" rx="3.5"/><path d="M10 9v6l5.2-3z"/>',
    tv: '<rect x="2.5" y="4" width="19" height="13" rx="2.5"/><path d="M9 20.5h6"/>',
    phone: '<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M10.5 18.5h3"/>',
    gear: '<circle cx="12" cy="12" r="3.2"/><path d="M12,2.5v3M12,18.5v3M2.5,12h3M18.5,12h3M5.3,5.3l2.1,2.1M16.6,16.6l2.1,2.1M5.3,18.7l2.1,-2.1M16.6,7.4l2.1,-2.1"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.8 3 2.8 15 0 18M12 3c-2.8 3-2.8 15 0 18"/>',
    media: '<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M3 9h18M8 4v5M16 4v5"/>',
    app: '<rect x="4" y="4" width="16" height="16" rx="4"/>'
  };

  // ---------- apps ----------
  var KNOWN = {
    'youtube.leanback.v4': { name: 'YouTube', sub: 'Видео', c: ['#ff3b30', '#8e0e14'], g: 'play' },
    'com.apple.appletv': { name: 'Apple TV', sub: 'Фильмы', c: ['#2c2c30', '#0d0d10'], g: 'tv' },
    'netflix': { name: 'Netflix', sub: 'Сериалы', c: ['#1a1a1a', '#000'], g: 'play' },
    'airplay': { name: 'Трансляция', sub: 'AirPlay', c: ['#0a84ff', '#0a3d91'], g: 'cast' },
    'com.webos.app.hdmi1': { name: 'HDMI', sub: 'Вход', c: ['#5e5ce6', '#2a2880'], g: 'hdmi' },
    'com.webos.app.browser': { name: 'Браузер', sub: 'Сайты', c: ['#30b0c7', '#0b5563'], g: 'globe' },
    'com.webos.app.mediadiscovery': { name: 'Медиа', sub: 'Флешка', c: ['#ff9f0a', '#a3480a'], g: 'media' },
    'com.webos.app.discovery': { name: 'App Store', sub: 'LG', c: ['#34c759', '#0e6b2b'], g: 'grid' }
  };
  var FAV = ['youtube.leanback.v4', 'com.apple.appletv', 'netflix', 'airplay'];
  var HIDDEN = /^(md\.grin\.lghome|com\.webos\.app\.(homeconnect|sportsteamsettings|roomconnect|home)|org\.webosbrew\.hbchannel)$/;
  var apps = [], byId = {};

  function appInfo(id) {
    var k = KNOWN[id] || {}, a = byId[id] || {};
    return { id: id, name: k.name || a.title || id, sub: k.sub || 'Приложение', c: k.c || [a.bg || a.ic || '#3a3a44', '#15151a'], g: k.g || 'app', icon: a.icon, art: a.art, bg: a.bg || a.ic };
  }
  function art(t) {
    // Best picture the TV has: the app's full-HD launcher art, else its own icon on its colour, else our vector glyph.
    if (t.art) return { bg: '#111 url(' + t.art + ') center/cover no-repeat', inner: t.icon ? '<img class="mini" src="' + esc(t.icon) + '" alt="">' : '' };
    var bg = t.icon ? (t.bg || '#ffffff') : 'linear-gradient(135deg,' + t.c[0] + ',' + t.c[1] + ')';
    var inner = t.icon ? '<img src="' + esc(t.icon) + '" alt="">' : '<div class="big">' + svg(G[t.g], 90) + '</div>';
    return { bg: bg, inner: inner };
  }
  function tileHtml(t, n) {
    var a = art(t);
    return '<div class="tile" data-nav data-act="app" data-id="' + esc(t.id) + '"><div class="art" style="background:' + esc(a.bg) + '">' + a.inner +
      '</div><div class="cap"><b>' + n + '</b>' + esc(t.name) + '<i>' + esc(t.sub) + '</i></div></div>';
  }
  function sitem(act, label, icon, id) {
    return '<div class="sitem" data-nav data-act="' + act + '"' + (id ? ' data-id="' + esc(id) + '"' : '') + '><div class="ic">' + icon + '</div><div class="tx">' + esc(label) + '</div></div>';
  }
  function render() {
    $('fav').innerHTML = FAV.map(function (id, i) { return tileHtml(appInfo(id), i + 1); }).join('');
    var rest = apps.filter(function (a) { return !HIDDEN.test(a.id) && FAV.indexOf(a.id) < 0; }).map(function (a) { return appInfo(a.id); });
    if (!rest.length) rest = ['com.webos.app.browser', 'com.webos.app.mediadiscovery', 'com.webos.app.discovery', 'com.webos.app.hdmi1'].map(appInfo);
    $('all').innerHTML = rest.map(function (t, i) { return tileHtml(t, i + 1); }).join('');
    $('sideNav').innerHTML =
      sitem('home', 'Главная', svg(G.home, 24)) +
      sitem('ytsearch', 'Поиск', svg(G.search, 24)) +
      sitem('allapps', 'Все приложения', svg(G.grid, 24)) +
      sitem('app', 'HDMI', svg(G.hdmi, 24), 'com.webos.app.hdmi1');
    $('sideApps').innerHTML = ['youtube.leanback.v4', 'netflix', 'com.apple.appletv', 'com.webos.app.browser'].map(appInfo).map(function (t) {
      var ic = t.icon ? '<img src="' + esc(t.icon) + '" alt="" style="background:' + esc(t.bg || '#1c1c1e') + '">' : svg(G[t.g], 24);
      return sitem('app', t.name, ic, t.id);
    }).join('');
    $('tools').innerHTML = [['app', 'play', 'youtube.leanback.v4'], ['allapps', 'grid'], ['app', 'hdmi', 'com.webos.app.hdmi1'],
      ['app', 'cast', 'airplay'], ['remote', 'phone'], ['settings', 'gear']].map(function (b) {
      return '<div class="tb" data-nav data-act="' + b[0] + '"' + (b[2] ? ' data-id="' + b[2] + '"' : '') + '>' + svg(G[b[1]], 30) + '</div>';
    }).join('');
    $('chips').innerHTML = [
      ['settings', 'Яркость', 'и звук', '#ff9f0a', '#c93400'],
      ['warm', 'Комфорт для глаз', 'тёплый экран', '#ff6b6b', '#b3264a'],
      ['remote', 'Пульт на телефоне', 'адрес для iPhone', '#30d158', '#0a7a35'],
      ['lgsettings', 'Настройки LG', 'все параметры', '#64d2ff', '#0a5fa8'],
      ['update', 'Обновить', 'Projector Home', '#bf5af2', '#5e1fa0']
    ].map(function (c) {
      return '<div class="chip" data-nav data-act="' + c[0] + '" style="background:linear-gradient(135deg,' + c[3] + ',' + c[4] + ')">' + c[1] + '<span>' + c[2] + '</span></div>';
    }).join('');
  }

  function launch(id) {
    luna('luna://com.webos.applicationManager/launch', { id: id }).then(function (r) {
      if (r.returnValue === false) get('/api/launch?app=' + encodeURIComponent(id));
    });
  }

  // ---------- clock, greeting, weather ----------
  function now() {
    try {
      var p = {}, f = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Chisinau', hour12: false,
        year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' });
      f.formatToParts(new Date()).forEach(function (x) { p[x.type] = x.value; });
      return new Date(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute);
    } catch (e) { return new Date(); }
  }
  function tick() {
    var d = now(), h = d.getHours(), m = d.getMinutes();
    $('clock').textContent = (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m;
    var hello = h >= 5 && h < 12 ? 'Доброе утро' : h >= 12 && h < 18 ? 'Добрый день' : h >= 18 && h < 23 ? 'Добрый вечер' : 'Доброй ночи';
    $('greet').textContent = hello + ', Дмитрий и Эмма';
    $('hello').textContent = hello;
  }
  tick(); setInterval(tick, 10000);
  var WX = { 0: 'ясно', 1: 'ясно', 2: 'облачно', 3: 'пасмурно', 45: 'туман', 48: 'туман', 51: 'морось', 53: 'морось', 55: 'морось',
    61: 'дождь', 63: 'дождь', 65: 'ливень', 71: 'снег', 73: 'снег', 75: 'снегопад', 80: 'ливень', 81: 'ливень', 82: 'ливень', 95: 'гроза' };
  function weather() {
    fetch('https://api.open-meteo.com/v1/forecast?latitude=47.01&longitude=28.86&current=temperature_2m,weather_code')
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (!j.current) return;
        $('weather').textContent = 'Кишинёв · ' + Math.round(j.current.temperature_2m) + '°' + (WX[j.current.weather_code] ? ' · ' + WX[j.current.weather_code] : '');
      }).catch(function () {});
  }
  weather(); setInterval(weather, 30 * 60 * 1000);

  // ---------- live state (volume) ----------
  var st = {}, ip = '';
  function state() {
    get('/api/state').then(function (s) {
      if (!s) return; st = s;
      var v = s.volume == null ? 0 : s.volume;
      $('volBar').style.width = (s.muted ? 0 : v) + '%';
      $('volTxt').textContent = s.muted ? 'без звука' : (s.volume == null ? '' : 'громкость ' + v);
      if (inSettings) drawSettings();
    });
  }
  state(); setInterval(state, 3000);
  function address() {
    luna('luna://com.webos.service.connectionmanager/getStatus', {}).then(function (s) {
      ip = (s.wifi && s.wifi.ipAddress) || (s.wired && s.wired.ipAddress) || '';
    });
  }
  address(); setInterval(address, 30000);

  // ---------- actions ----------
  var popOpen = false;
  function act(el) {
    var a = el.getAttribute('data-act'), id = el.getAttribute('data-id');
    switch (a) {
      case 'app': return launch(id);
      case 'home': $('wc').style.transform = ''; return focus(document.querySelector('#fav .tile'));
      case 'allapps': return focus(document.querySelector('#all .tile'));
      case 'ytsearch': return launch('youtube.leanback.v4');
      case 'remote': $('popAddr').textContent = ip ? ip + ':8080' : 'нет сети'; $('pop').classList.add('show'); popOpen = true; return;
      case 'settings': return openSettings();
      case 'lgsettings': return launch('com.palm.app.settings');
      case 'warm': st.warm = !st.warm; return get('/api/warm?on=' + (st.warm ? 1 : 0));
      case 'update': return get('/api/update');
      case 'prev': return get('/api/media?c=prev');
      case 'next': return get('/api/media?c=next');
      case 'play': return get('/api/media?c=play');
      case 'volup': return get('/api/vol?d=up').then(function () { setTimeout(state, 300); });
      case 'voldown': return get('/api/vol?d=down').then(function () { setTimeout(state, 300); });
      case 'mute': return get('/api/vol?d=mute').then(function () { setTimeout(state, 300); });
    }
  }

  // ---------- focus with the remote's arrows ----------
  var cur = null, inSettings = false;
  function navs() {
    var list = inSettings ? document.querySelectorAll('#settings [data-nav]') : document.querySelectorAll('[data-nav]');
    return Array.prototype.filter.call(list, function (el) {
      return el.offsetParent !== null && (inSettings || !$('settings').contains(el));
    });
  }
  function reveal(el) {
    var row = el.parentNode;
    if (row && (row.classList.contains('tiles') || row.classList.contains('chips'))) {
      var idx = Array.prototype.indexOf.call(row.children, el);
      var chips = row.classList.contains('chips');
      var shift = Math.max(0, idx - (chips ? 4 : 3)) * (chips ? 224 : 278);
      row.style.transform = shift ? 'translateX(' + (-shift) + 'px)' : '';
    }
    if ($('wc').contains(el)) {
      var y = 0;
      for (var p = el; p && p !== $('wc'); p = p.offsetParent) y += p.offsetTop;
      var top = Math.max(0, Math.min(y - 240, $('wc').offsetHeight - 700));
      $('wc').style.transform = top > 0 ? 'translateY(' + (-top) + 'px)' : '';
    }
  }
  function focus(el) {
    if (!el) return;
    if (cur) cur.classList.remove('focus');
    cur = el; el.classList.add('focus');
    if (!inSettings) reveal(el);
  }
  function move(dx, dy) {
    var all = navs();
    if (!cur || cur.offsetParent === null || (!inSettings && $('settings').contains(cur))) return focus(all[0]);
    var a = cur.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2, best = null, bd = 1e9;
    all.forEach(function (el) {
      if (el === cur) return;
      var b = el.getBoundingClientRect(), bx = b.left + b.width / 2, by = b.top + b.height / 2;
      var px = (bx - ax) * dx, py = (by - ay) * dy;
      if (dx && px <= 6) return; if (dy && py <= 6) return;
      var d = dx ? px + Math.abs(by - ay) * 3 : py + Math.abs(bx - ax) * 2;
      if (d < bd) { bd = d; best = el; }
    });
    if (best) focus(best);
  }

  // ---------- settings (iOS-style list) ----------
  var cells = [];
  function model() {
    return [
      { g: 'Изображение' },
      { k: 'bright', l: 'Яркость', t: 'slider', v: st.brightness },
      { k: 'warm', l: 'Комфорт для глаз', t: 'toggle', v: !!st.warm },
      { g: 'Звук' },
      { k: 'vol', l: 'Громкость', t: 'slider', v: st.volume },
      { k: 'mute', l: 'Без звука', t: 'toggle', v: !!st.muted },
      { g: 'Пульт на телефоне' },
      { k: 'addr', l: 'Открой в Safari', t: 'value', v: ip ? ip + ':8080' : 'нет сети' },
      { k: 'paired', l: 'Управление', t: 'value', v: st.paired ? 'подключено' : 'не подключено' },
      { g: 'Система' },
      { k: 'update', l: 'Обновить Projector Home', t: 'action', v: st.updateStatus || ('Версия ' + (st.version || '')) },
      { k: 'lg', l: 'Все настройки LG', t: 'action', v: '' },
      { k: 'reload', l: 'Перезапустить главный экран', t: 'action', v: '' }
    ];
  }
  function cellHtml(c, i) {
    if (c.g) return '<div class="group">' + esc(c.g) + '</div>';
    var r = '';
    if (c.t === 'slider') r = '<span class="v">' + (c.v == null ? '—' : c.v) + '</span><div class="sbar"><b style="width:' + (c.v || 0) + '%"></b></div>';
    else if (c.t === 'toggle') r = '<div class="tog' + (c.v ? ' on' : '') + '"><i></i></div>';
    else if (c.t === 'value') r = '<span class="v">' + esc(c.v) + '</span>';
    else r = '<span class="v">' + esc(c.v) + '</span><svg class="chev" width="14" height="14" viewBox="0 0 24 24" fill="none"><path d="M9 5l7 7-7 7" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    return '<div class="cell" data-nav data-c="' + i + '"><span class="l">' + esc(c.l) + '</span>' + r + '</div>';
  }
  function drawSettings() {
    var keep = cur && cur.getAttribute('data-c');
    cells = model();
    $('slist').innerHTML = cells.map(cellHtml).join('');
    $('sver').textContent = 'Projector Home ' + (st.version || '');
    focusCell(document.querySelector('.cell[data-c="' + (keep || 1) + '"]') || document.querySelector('.cell'));
  }
  function focusCell(el) {
    focus(el);
    if (el) $('slist').style.transform = 'translateY(' + (-Math.max(0, el.offsetTop - 380)) + 'px)';
  }
  var sendT = null;
  function adjust(d) {
    var c = cur && cells[+cur.getAttribute('data-c')]; if (!c) return;
    if (c.t === 'slider') {
      var v = Math.max(0, Math.min(100, (c.v || 0) + d * 5));
      if (c.k === 'bright') st.brightness = v; else st.volume = v;
      drawSettings(); clearTimeout(sendT);
      sendT = setTimeout(function () { get(c.k === 'bright' ? '/api/brightness?v=' + v : '/api/vol?set=' + v); }, 120);
    } else if (c.t === 'toggle') activateCell();
  }
  function activateCell() {
    var c = cur && cells[+cur.getAttribute('data-c')]; if (!c) return;
    if (c.k === 'warm') { st.warm = !st.warm; drawSettings(); get('/api/warm?on=' + (st.warm ? 1 : 0)); }
    else if (c.k === 'mute') { st.muted = !st.muted; drawSettings(); get('/api/vol?d=mute'); }
    else if (c.k === 'update') { st.updateStatus = 'Проверяю…'; drawSettings(); get('/api/update'); }
    else if (c.k === 'lg') launch('com.palm.app.settings');
    else if (c.k === 'reload') location.reload();
  }
  function openSettings() { inSettings = true; document.body.classList.add('set'); $('settings').classList.add('show'); cur = null; drawSettings(); state(); }
  function closeSettings() {
    inSettings = false; document.body.classList.remove('set'); $('settings').classList.remove('show'); cur = null;
    focus(document.querySelector('.chip[data-act="settings"]') || document.querySelector('#fav .tile'));
  }

  // ---------- keys & pointer ----------
  document.addEventListener('keydown', function (e) {
    var k = e.keyCode;
    if (popOpen) { if (k === 13 || k === 461 || k === 8) { $('pop').classList.remove('show'); popOpen = false; e.preventDefault(); } return; }
    if (inSettings) {
      if (k === 38) move(0, -1); else if (k === 40) move(0, 1);
      else if (k === 37) adjust(-1); else if (k === 39) adjust(1);
      else if (k === 13) activateCell();
      else if (k === 461 || k === 8) { closeSettings(); e.preventDefault(); return; }
      else return;
      if (cur) focusCell(cur);
    } else {
      if (k === 37) move(-1, 0); else if (k === 39) move(1, 0);
      else if (k === 38) move(0, -1); else if (k === 40) move(0, 1);
      else if (k === 13) { if (cur) act(cur); }
      else if (k === 461 || k === 8) { $('wc').style.transform = ''; focus(document.querySelector('#fav .tile')); }
      else return;
    }
    e.preventDefault();
  });
  document.addEventListener('mouseover', function (e) {
    var el = e.target.closest && e.target.closest('[data-nav]');
    if (!el || el === cur) return;
    if (inSettings !== $('settings').contains(el)) return;
    if (cur) cur.classList.remove('focus');
    cur = el; el.classList.add('focus');
  });
  document.addEventListener('click', function (e) {
    if (popOpen) { $('pop').classList.remove('show'); popOpen = false; return; }
    var el = e.target.closest && e.target.closest('[data-nav]'); if (!el) return;
    if (inSettings) { if ($('settings').contains(el)) { focusCell(el); activateCell(); } }
    else { focus(el); act(el); }
  });

  // ---------- start ----------
  render(); focus(document.querySelector('#fav .tile'));
  function loadApps() {
    get('/api/apps').then(function (r) {
      if (!r.apps || !r.apps.length) return;
      apps = r.apps; byId = {}; apps.forEach(function (a) { byId[a.id] = a; });
      var keepId = cur && cur.getAttribute('data-id'), keepAct = cur && cur.getAttribute('data-act');
      var keepFav = cur && $('fav').contains(cur);
      render();
      if (inSettings) return;
      cur = null;
      focus((keepId && document.querySelector((keepFav ? '#fav' : '#all') + ' [data-id="' + keepId + '"]')) ||
        (keepId && document.querySelector('[data-id="' + keepId + '"]')) ||
        (keepAct && document.querySelector('[data-act="' + keepAct + '"]')) || document.querySelector('#fav .tile'));
    });
  }
  loadApps(); setTimeout(loadApps, 4000);
  function params() { try { return JSON.parse((window.PalmSystem && PalmSystem.launchParams) || '{}'); } catch (e) { return {}; } }
  function onLaunch() {
    var p = params();
    if (p.view === 'settings') openSettings();
    else if (inSettings) closeSettings();
    if (p.view === 'apps') focus(document.querySelector('#all .tile'));
    loadApps(); state();
  }
  document.addEventListener('webOSRelaunch', onLaunch);
  onLaunch();
})();
