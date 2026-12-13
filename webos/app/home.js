// Projector Home for LG webOS: the home screen. Same look as the projector, driven by the TV remote or the phone.
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var SRV = 'http://127.0.0.1:8080';
  var APPS = { youtube: 'youtube.leanback.v4', netflix: 'netflix', spotify: 'spotify-beehive', browser: 'com.webos.app.browser',
    settings: 'com.palm.app.settings', hdmi: 'com.webos.app.hdmi1', cast: 'airplay', games: 'org.webosbrew.retroarch' };

  // Scale the 1280x720 mockup to the real screen.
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

  // Start the phone-remote service (it keeps itself alive afterwards).
  // The server is started at boot by Homebrew Channel (init.d), as root.

  function launch(key) {
    if (key === 'home') { showApps(false); return; }
    if (key === 'apps') { showApps(true); return; }
    var id = APPS[key] || key;
    luna('luna://com.webos.applicationManager/launch', { id: id }).then(function (r) {
      if (r.returnValue === false) get('/api/launch?app=' + encodeURIComponent(key));
    });
  }

  // ---------- clock, greeting, weather ----------
  var DAYS = ['Воскресенье', 'Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота'];
  var MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
  function now() {
    // The TV clock's time zone may be off; always show Chișinău time.
    try {
      var p = {}, f = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Chisinau', hour12: false,
        year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' });
      f.formatToParts(new Date()).forEach(function (x) { p[x.type] = x.value; });
      return new Date(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute);
    } catch (e) { return new Date(); }
  }
  function tick() {
    var d = now(), h = d.getHours();
    $('clock').textContent = (h < 10 ? '0' : '') + h + ':' + (d.getMinutes() < 10 ? '0' : '') + d.getMinutes();
    $('date').textContent = DAYS[d.getDay()] + ', ' + d.getDate() + ' ' + MONTHS[d.getMonth()];
    var hello = h >= 5 && h < 12 ? 'Доброе утро' : h >= 12 && h < 18 ? 'Добрый день' : h >= 18 && h < 23 ? 'Добрый вечер' : 'Доброй ночи';
    $('greet').textContent = hello + ', Дмитрий и Эмма';
  }
  tick(); setInterval(tick, 5000);

  function weather() {
    fetch('https://api.open-meteo.com/v1/forecast?latitude=47.01&longitude=28.86&current=temperature_2m,weather_code')
      .then(function (r) { return r.json(); })
      .then(function (j) { if (j.current) $('temp').textContent = Math.round(j.current.temperature_2m) + '°'; })
      .catch(function () {});
  }
  weather(); setInterval(weather, 30 * 60 * 1000);

  // ---------- phone remote address ----------
  function address() {
    luna('luna://com.webos.service.connectionmanager/getStatus', {}).then(function (s) {
      var ip = (s.wifi && s.wifi.ipAddress) || (s.wired && s.wired.ipAddress) || '';
      $('ipurl').textContent = ip ? ip + ':8080' : 'Нет сети';
    });
    get('/api/state').then(function (s) {
      $('pairst').textContent = s.paired ? 'Управление подключено' : 'Если на экране вопрос о подключении — нажми «Да»';
    });
  }
  address(); setInterval(address, 15000);

  // ---------- all apps ----------
  var appsOpen = false;
  function showApps(on) {
    appsOpen = on;
    $('apps').classList.toggle('show', on);
    document.querySelector('.win').style.display = on ? 'none' : '';
    document.querySelectorAll('.side .sn').forEach(function (n) { n.classList.toggle('sel', n.dataset.app === (on ? 'apps' : 'home')); });
    if (on) {
      get('/api/apps').then(function (r) {
        var list = r.apps || [];
        $('grid').innerHTML = list.map(function (a) {
          return '<div class="app inner" data-nav data-app="' + a.id + '"><img src="' + (a.icon || '') + '" alt=""><b>' +
            String(a.title).replace(/</g, '&lt;') + '</b></div>';
        }).join('') || '<div class="t2" style="font-size:18px">Список приложений появится, когда подключится управление.</div>';
        var first = document.querySelector('#grid [data-nav]'); focus(first || document.querySelector('.side .sn[data-app="apps"]'));
      });
    } else focus(document.querySelector('.tile[data-nav]'));
  }

  // ---------- focus navigation with the remote ----------
  var cur = null;
  function visible(el) { return el.offsetParent !== null; }
  function focus(el) {
    if (!el) return;
    if (cur) cur.classList.remove('focus');
    cur = el; el.classList.add('focus');
  }
  function move(dx, dy) {
    var all = Array.prototype.filter.call(document.querySelectorAll('[data-nav]'), visible);
    if (!cur || !visible(cur)) return focus(all[0]);
    var a = cur.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2, best = null, bd = 1e9;
    all.forEach(function (el) {
      if (el === cur) return;
      var b = el.getBoundingClientRect(), bx = b.left + b.width / 2, by = b.top + b.height / 2;
      var px = (bx - ax) * dx, py = (by - ay) * dy;
      if (dx && px <= 4) return; if (dy && py <= 4) return;
      var d = dx ? px + Math.abs(by - ay) * 2.5 : py + Math.abs(bx - ax) * 2.5;
      if (d < bd) { bd = d; best = el; }
    });
    if (best) focus(best);
  }
  document.addEventListener('keydown', function (e) {
    switch (e.keyCode) {
      case 37: move(-1, 0); break;
      case 39: move(1, 0); break;
      case 38: move(0, -1); break;
      case 40: move(0, 1); break;
      case 13: if (cur) launch(cur.dataset.app); break;
      case 461: case 8: if (appsOpen) showApps(false); break; // Back: nothing to go back to on the home screen
      default: return;
    }
    e.preventDefault();
  });
  document.addEventListener('click', function (e) {
    var el = e.target.closest && e.target.closest('[data-nav]');
    if (el) { focus(el); launch(el.dataset.app); }
  });
  document.addEventListener('mouseover', function (e) {
    var el = e.target.closest && e.target.closest('[data-nav]');
    if (el) focus(el);
  });

  // Opened with {view:"apps"} (from the phone's "Все приложения").
  function params() {
    try { return JSON.parse(window.PalmSystem && PalmSystem.launchParams || '{}'); } catch (e) { return {}; }
  }
  document.addEventListener('webOSRelaunch', function () { showApps(params().view === 'apps'); });
  showApps(params().view === 'apps');
})();
