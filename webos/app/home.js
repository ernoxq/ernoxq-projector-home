// Projector Home for LG webOS — tvOS-style home screen with iOS-style settings.
// Data comes from the local server (service.js on :8080), apps from the TV's own launch points.
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var SRV = 'http://127.0.0.1:8080';

  function fit() {
    var k = window.innerWidth / 1280;
    $('stage').style.transform = Math.abs(k - 1) < 0.01 ? '' : 'scale(' + k + ',' + (window.innerHeight / 720) + ')';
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

  // ---------- glyphs ----------
  var G = {
    play: '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"><rect x="2.5" y="5" width="19" height="14" rx="3.5"/><path fill="#fff" stroke="none" d="M10 9v6l5.2-3z"/></svg>',
    tv: '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round"><rect x="2.5" y="4" width="19" height="13" rx="2.5"/><path d="M9 20.5h6"/></svg>',
    cast: '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 17H4a1.5 1.5 0 0 1-1.5-1.5v-10A1.5 1.5 0 0 1 4 4h16a1.5 1.5 0 0 1 1.5 1.5v10A1.5 1.5 0 0 1 20 17h-1"/><path fill="#fff" stroke="none" d="M12 13.5l5 6.5H7z"/></svg>',
    hdmi: '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.8" stroke-linejoin="round"><path d="M3 8h18v5l-3 3H6l-3-3z"/></svg>',
    globe: '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.6"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.8 3 2.8 15 0 18M12 3c-2.8 3-2.8 15 0 18"/></svg>',
    gear: '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="3.2"/><path d="M12,2.5v3M12,18.5v3M2.5,12h3M18.5,12h3M5.3,5.3l2.1,2.1M16.6,16.6l2.1,2.1M5.3,18.7l2.1,-2.1M16.6,7.4l2.1,-2.1"/></svg>',
    media: '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M3 9h18M8 4v5M16 4v5"/></svg>',
    store: '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"><rect x="3.5" y="3.5" width="7" height="7" rx="2"/><rect x="13.5" y="3.5" width="7" height="7" rx="2"/><rect x="3.5" y="13.5" width="7" height="7" rx="2"/><rect x="13.5" y="13.5" width="7" height="7" rx="2"/></svg>',
    app: '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.6"><rect x="4" y="4" width="16" height="16" rx="4"/></svg>'
  };

  // ---------- tiles ----------
  // Pinned row. id = launch id on the TV (or an internal action), c = shelf colours.
  var PINNED = [
    { id: 'youtube.leanback.v4', name: 'YouTube', sub: 'Видео, музыка и подписки', c: ['#ff3b30', '#5b0d12'], g: 'play' },
    { id: 'com.apple.appletv', name: 'Apple TV', sub: 'Фильмы и сериалы Apple', c: ['#3a3a40', '#0e0e12'], g: 'tv' },
    { id: 'netflix', name: 'Netflix', sub: 'Фильмы и сериалы', c: ['#e50914', '#2a0306'], g: 'play' },
    { id: 'airplay', name: 'Трансляция', sub: 'AirPlay с iPhone и Mac', c: ['#0a84ff', '#06224d'], g: 'cast' },
    { id: 'com.webos.app.hdmi1', name: 'HDMI', sub: 'Ноутбук, приставка, ТВ-стик', c: ['#5e5ce6', '#17164a'], g: 'hdmi' },
    { id: ':settings', name: 'Настройки', sub: 'Изображение, звук, сеть и пульт на телефоне', c: ['#8e8e93', '#1d1d22'], g: 'gear' }
  ];
  // Never shown: system helpers that are not apps a person opens.
  var HIDDEN = /^(md\.grin\.lghome|com\.webos\.app\.(homeconnect|sportsteamsettings|roomconnect|home)|org\.webosbrew\.hbchannel)$/;
  var NAMES = { 'com.webos.app.discovery': ['App Store', 'Приложения LG', 'store'], 'com.webos.app.browser': ['Браузер', 'Сайты и поиск', 'globe'],
    'com.webos.app.mediadiscovery': ['Медиа', 'Фото и видео с флешки', 'media'] };

  var rows = [];      // [{title, tiles:[...]}]
  var appsById = {};

  function faceHtml(t) {
    var bg = t.bg || ('linear-gradient(135deg,' + t.c[0] + ',' + t.c[1] + ')');
    var inner = t.icon ? '<img src="' + esc(t.icon) + '" alt="">' : '<div style="width:64px;height:64px">' + G[t.g || 'app'] + '</div>';
    return '<div class="face" style="background:' + esc(bg) + '">' + inner + '</div>';
  }
  var DOCK_Y = 548, ROW_H = 150;
  function rowTop(r) { return r === 0 ? DOCK_Y : DOCK_Y + 10 + r * ROW_H; }
  function render() {
    var html = '';
    rows.forEach(function (r, ri) {
      html += '<div class="row' + (ri === 0 ? ' dock' : '') + '" style="top:' + rowTop(ri) + 'px">';
      r.tiles.forEach(function (t, ti) {
        html += '<div class="tile" data-r="' + ri + '" data-i="' + ti + '">' + faceHtml(t) + '<div class="name">' + esc(t.name) + '</div></div>';
      });
      html += '</div>';
    });
    $('rows').innerHTML = html;
  }

  function buildRows(apps) {
    appsById = {};
    (apps || []).forEach(function (a) { appsById[a.id] = a; });
    var pinned = PINNED.filter(function (p) { return p.id.charAt(0) === ':' || !apps || !apps.length || appsById[p.id] || /^(airplay|com\.webos\.app\.hdmi1)$/.test(p.id); })
      .map(function (p) {
        var a = appsById[p.id];
        return { id: p.id, name: p.name, sub: p.sub, c: p.c, g: p.g, icon: a && a.icon, bg: a && a.bg && a.icon ? a.bg : '' };
      });
    var rest = (apps || []).filter(function (a) {
      return !HIDDEN.test(a.id) && !PINNED.some(function (p) { return p.id === a.id; });
    }).map(function (a) {
      var n = NAMES[a.id];
      return { id: a.id, name: n ? n[0] : a.title, sub: n ? n[1] : 'Открыть', icon: n ? '' : a.icon, g: n ? n[2] : 'app',
        bg: n ? '' : (a.bg || '#2c2c34'), c: [a.bg || '#3a3a44', '#101014'] };
    });
    rows = [{ tiles: pinned.slice(0, 6) }];
    var more = pinned.slice(6).concat(rest);
    for (var k = 0; k < more.length; k += 6) rows.push({ tiles: more.slice(k, k + 6) });
    render();
  }

  // ---------- title over the photo ----------
  var shelfId = '';
  function shelf(t) {
    if (!t || t.id === shelfId) return;
    shelfId = t.id;
    $('kicker').textContent = t.id === ':settings' ? 'Projector Home' : 'Приложение';
    $('stitle').textContent = t.name;
    $('ssub').textContent = t.sub || '';
  }

  // Background: a calm landscape photo, a different one each day (free Unsplash photos via picsum.photos).
  var PHOTOS = [1018, 1015, 1036, 1039, 1043, 1044, 1050, 1016, 1019, 1035, 1041, 1047, 1057, 1069];
  (function photo() {
    var d = new Date(), day = Math.floor(d.getTime() / 86400000);
    var url = 'https://picsum.photos/id/' + PHOTOS[day % PHOTOS.length] + '/1280/720';
    var img = new Image();
    img.onload = function () { $('bg').style.backgroundImage = 'url(' + url + ')'; };
    img.src = url;
    setTimeout(photo, 6 * 60 * 60 * 1000);
  })();

  // ---------- focus on the home screen ----------
  var cr = 0, ci = 0, inSettings = false;
  function tileEl(r, i) { return document.querySelector('.tile[data-r="' + r + '"][data-i="' + i + '"]'); }
  function focusTile(r, i) {
    if (!rows.length) return;
    r = Math.max(0, Math.min(rows.length - 1, r));
    i = Math.max(0, Math.min(rows[r].tiles.length - 1, i));
    var old = document.querySelector('.tile.focus'); if (old) old.classList.remove('focus');
    var el = tileEl(r, i); if (!el) return;
    el.classList.add('focus'); cr = r; ci = i;
    $('rows').style.transform = r === 0 ? '' : 'translateY(' + (300 - rowTop(r)) + 'px)';
    document.body.classList.toggle('ingrid', r > 0);
    shelf(rows[r].tiles[i]);
  }
  function openTile(t) {
    if (!t) return;
    if (t.id === ':settings') return openSettings();
    luna('luna://com.webos.applicationManager/launch', { id: t.id }).then(function (r) {
      if (r.returnValue === false) get('/api/launch?app=' + encodeURIComponent(t.id));
    });
  }

  // ---------- greeting, clock, weather ----------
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
  }
  tick(); setInterval(tick, 10000);
  function weather() {
    fetch('https://api.open-meteo.com/v1/forecast?latitude=47.01&longitude=28.86&current=temperature_2m')
      .then(function (r) { return r.json(); })
      .then(function (j) { if (j.current) $('weather').textContent = 'Кишинёв ' + Math.round(j.current.temperature_2m) + '°'; })
      .catch(function () {});
  }
  weather(); setInterval(weather, 30 * 60 * 1000);

  // ---------- settings (iOS-style list) ----------
  var cells = [], sc = 0, st = {}, ip = '';
  function settingsModel() {
    var upd = st.updateStatus || ('Версия ' + (st.version || ''));
    return [
      { g: 'Изображение' },
      { k: 'bright', l: 'Яркость', type: 'slider', v: st.brightness },
      { k: 'warm', l: 'Комфорт для глаз', type: 'toggle', v: !!st.warm },
      { g: 'Звук' },
      { k: 'vol', l: 'Громкость', type: 'slider', v: st.volume },
      { k: 'mute', l: 'Без звука', type: 'toggle', v: !!st.muted },
      { g: 'Пульт на телефоне' },
      { k: 'addr', l: 'Открой в Safari', type: 'value', v: ip ? ip + ':8080' : 'нет сети' },
      { k: 'paired', l: 'Управление', type: 'value', v: st.paired ? 'подключено' : 'не подключено' },
      { g: 'Система' },
      { k: 'update', l: 'Обновить Projector Home', type: 'action', v: upd },
      { k: 'lg', l: 'Все настройки LG', type: 'action', v: '' },
      { k: 'reload', l: 'Перезапустить главный экран', type: 'action', v: '' }
    ];
  }
  function cellHtml(c, idx) {
    if (c.g) return '<div class="group">' + esc(c.g) + '</div>';
    var right = '';
    if (c.type === 'slider') { var p = c.v == null ? 0 : c.v; right = '<span class="v">' + (c.v == null ? '—' : p) + '</span><div class="bar"><b style="width:' + p + '%"></b></div>'; }
    else if (c.type === 'toggle') right = '<div class="tog' + (c.v ? ' on' : '') + '"><i></i></div>';
    else if (c.type === 'value') right = '<span class="v">' + esc(c.v) + '</span>';
    else right = '<span class="v">' + esc(c.v) + '</span><svg class="chev" width="14" height="14" viewBox="0 0 24 24" fill="none"><path d="M9 5l7 7-7 7" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    return '<div class="cell" data-c="' + idx + '"><span class="l">' + esc(c.l) + '</span>' + right + '</div>';
  }
  function drawSettings() {
    cells = settingsModel();
    $('slist').innerHTML = cells.map(cellHtml).join('');
    $('sver').textContent = 'Projector Home ' + (st.version || '');
    focusCell(sc);
  }
  function focusCell(i) {
    var idx = [];
    cells.forEach(function (c, n) { if (!c.g) idx.push(n); });
    if (!idx.length) return;
    if (idx.indexOf(i) < 0) i = idx[0];
    sc = i;
    var old = document.querySelector('.cell.focus'); if (old) old.classList.remove('focus');
    var el = document.querySelector('.cell[data-c="' + i + '"]');
    if (el) { el.classList.add('focus'); var y = el.offsetTop; $('slist').style.transform = 'translateY(' + (-Math.max(0, y - 380)) + 'px)'; }
  }
  function moveCell(d) {
    var idx = []; cells.forEach(function (c, n) { if (!c.g) idx.push(n); });
    var k = idx.indexOf(sc) + d; if (k < 0 || k >= idx.length) return;
    focusCell(idx[k]);
  }
  var sendT = null;
  function adjust(d) {
    var c = cells[sc]; if (!c) return;
    if (c.type === 'slider') {
      var v = Math.max(0, Math.min(100, (c.v || 0) + d * 5));
      if (c.k === 'bright') st.brightness = v; else st.volume = v;
      drawSettings();
      clearTimeout(sendT);
      sendT = setTimeout(function () { get(c.k === 'bright' ? '/api/brightness?v=' + v : '/api/vol?set=' + v); }, 120);
    } else if (c.type === 'toggle') activate();
  }
  function activate() {
    var c = cells[sc]; if (!c) return;
    if (c.k === 'warm') { st.warm = !st.warm; drawSettings(); get('/api/warm?on=' + (st.warm ? 1 : 0)); }
    else if (c.k === 'mute') { st.muted = !st.muted; drawSettings(); get('/api/vol?d=mute'); }
    else if (c.k === 'update') { st.updateStatus = 'Проверяю…'; drawSettings(); get('/api/update'); }
    else if (c.k === 'lg') luna('luna://com.webos.applicationManager/launch', { id: 'com.palm.app.settings' });
    else if (c.k === 'reload') location.reload();
  }
  var stT = null;
  function openSettings() {
    inSettings = true; $('settings').classList.add('show');
    get('/api/state').then(function (s) { st = s || {}; drawSettings(); });
    clearInterval(stT);
    stT = setInterval(function () { get('/api/state').then(function (s) { if (!inSettings || !s) return; var keep = sc; st = s; drawSettings(); focusCell(keep); }); }, 3000);
    drawSettings();
  }
  function closeSettings() { inSettings = false; clearInterval(stT); $('settings').classList.remove('show'); }

  function address() {
    luna('luna://com.webos.service.connectionmanager/getStatus', {}).then(function (s) {
      ip = (s.wifi && s.wifi.ipAddress) || (s.wired && s.wired.ipAddress) || '';
    });
  }
  address(); setInterval(address, 30000);

  // ---------- keys ----------
  document.addEventListener('keydown', function (e) {
    var k = e.keyCode;
    if (inSettings) {
      if (k === 38) moveCell(-1); else if (k === 40) moveCell(1);
      else if (k === 37) adjust(-1); else if (k === 39) adjust(1);
      else if (k === 13) activate();
      else if (k === 461 || k === 8) closeSettings();
      else return;
    } else {
      if (k === 37) focusTile(cr, ci - 1); else if (k === 39) focusTile(cr, ci + 1);
      else if (k === 38) focusTile(cr - 1, ci); else if (k === 40) focusTile(cr + 1, ci);
      else if (k === 13) openTile(rows[cr] && rows[cr].tiles[ci]);
      else if (k === 461 || k === 8) { /* home screen: nothing to go back to */ }
      else return;
    }
    e.preventDefault();
  });
  // Magic Remote pointer
  document.addEventListener('mouseover', function (e) {
    if (inSettings) { var c = e.target.closest && e.target.closest('.cell'); if (c) focusCell(+c.getAttribute('data-c')); return; }
    var t = e.target.closest && e.target.closest('.tile'); if (t) focusTile(+t.getAttribute('data-r'), +t.getAttribute('data-i'));
  });
  document.addEventListener('click', function (e) {
    if (inSettings) { var c = e.target.closest && e.target.closest('.cell'); if (c) { focusCell(+c.getAttribute('data-c')); activate(); } return; }
    var t = e.target.closest && e.target.closest('.tile'); if (t) openTile(rows[+t.getAttribute('data-r')].tiles[+t.getAttribute('data-i')]);
  });

  // ---------- start ----------
  buildRows([]); focusTile(0, 0);
  function loadApps() {
    get('/api/apps').then(function (r) {
      if (!r.apps || !r.apps.length) return;
      var keepId = rows[cr] && rows[cr].tiles[ci] && rows[cr].tiles[ci].id;
      buildRows(r.apps);
      var found = false;
      rows.forEach(function (row, ri) { row.tiles.forEach(function (t, ti) { if (!found && t.id === keepId) { found = true; cr = ri; ci = ti; } }); });
      shelfId = ''; focusTile(found ? cr : 0, found ? ci : 0);
    });
  }
  loadApps(); setTimeout(loadApps, 4000);

  function params() {
    try { return JSON.parse((window.PalmSystem && PalmSystem.launchParams) || '{}'); } catch (e) { return {}; }
  }
  function onLaunch() {
    var p = params();
    if (p.view === 'settings') openSettings();
    else { closeSettings(); if (p.view === 'apps' && rows.length > 1) focusTile(1, 0); }
    loadApps();
  }
  document.addEventListener('webOSRelaunch', onLaunch);
  onLaunch();
})();
