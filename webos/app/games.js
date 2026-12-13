// Built-in games, ported from Projector Home (MiniGames.kt): Змейка, Блоки, Кирпичи, Космос, Прыгун.
// Each draws on a 320x180 pixel screen that is scaled up crisply. Input is a bit mask, the same as the
// phone gamepad sends; the TV remote's arrows and OK are mapped onto it too.
(function () {
  'use strict';
  var X = 0, O = 1, SQ = 3, TR = 4, SELECT = 10, START = 11, UP = 13, DOWN = 14, RIGHT = 15, LEFT = 16;
  var W = 320, H = 180, BG = '#0e1018';
  function rnd(n) { return Math.floor(Math.random() * n); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function Input() { this.cur = 0; this.prev = 0; }
  Input.prototype.down = function (b) { return (this.cur & (1 << b)) !== 0; };
  Input.prototype.pressed = function (b) { return this.down(b) && (this.prev & (1 << b)) === 0; };
  function rect(c, x, y, w, h, col) { c.fillStyle = col; c.fillRect(x, y, w, h); }

  // ---------------------------------------------------------------- Змейка
  function Snake() { this.key = 'snake'; this.title = 'Змейка'; this.hint = 'Ешь яблоки и не врезайся'; this.color = '#2fa36b'; }
  Snake.prototype.reset = function () {
    this.cols = 32; this.rows = 17; this.cell = 10; this.top = 10;
    this.body = []; for (var i = 0; i < 4; i++) this.body.unshift(8 * this.cols + 5 + i);
    this.dir = 1; this.next = 1; this.t = 0; this.step = 0.13; this.score = 0; this.over = false; this.started = false;
    this.placeFood();
  };
  Snake.prototype.message = function () { return this.started ? null : 'Стрелки — повернуть'; };
  Snake.prototype.placeFood = function () { do { this.food = rnd(this.cols * this.rows); } while (this.body.indexOf(this.food) >= 0); };
  Snake.prototype.update = function (dt, i) {
    if (i.pressed(UP) && this.dir !== 2) this.next = 0;
    if (i.pressed(RIGHT) && this.dir !== 3) this.next = 1;
    if (i.pressed(DOWN) && this.dir !== 0) this.next = 2;
    if (i.pressed(LEFT) && this.dir !== 1) this.next = 3;
    if (i.cur !== 0) this.started = true;
    if (!this.started) return;
    this.t += dt;
    while (this.t >= this.step && !this.over) {
      this.t -= this.step; this.dir = this.next;
      var h = this.body[0], x = h % this.cols, y = Math.floor(h / this.cols);
      if (this.dir === 0) y--; else if (this.dir === 1) x++; else if (this.dir === 2) y++; else x--;
      var n = y * this.cols + x, eating = n === this.food;
      var hitsBody = this.body.indexOf(n) >= 0 && !(n === this.body[this.body.length - 1] && !eating);
      if (x < 0 || x >= this.cols || y < 0 || y >= this.rows || hitsBody) { this.over = true; return; }
      this.body.unshift(n);
      if (eating) { this.score += 10; this.step = Math.max(0.06, this.step * 0.97); this.placeFood(); } else this.body.pop();
    }
  };
  Snake.prototype.draw = function (c) {
    rect(c, 0, 0, W, H, BG);
    rect(c, 0, this.top, W, this.rows * this.cell, '#151a26');
    var s = this, cell = this.cell;
    rect(c, (this.food % this.cols) * cell + 1, this.top + Math.floor(this.food / this.cols) * cell + 1, cell - 2, cell - 2, '#ff5a5a');
    this.body.forEach(function (v, k) {
      rect(c, (v % s.cols) * cell + 1, s.top + Math.floor(v / s.cols) * cell + 1, cell - 2, cell - 2, k === 0 ? '#b8f5a0' : '#3cc46a');
    });
  };

  // ---------------------------------------------------------------- Блоки
  var SHAPES = [
    [4, [[0, 1], [1, 1], [2, 1], [3, 1]]], [2, [[0, 0], [1, 0], [0, 1], [1, 1]]], [3, [[1, 0], [0, 1], [1, 1], [2, 1]]],
    [3, [[1, 0], [2, 0], [0, 1], [1, 1]]], [3, [[0, 0], [1, 0], [1, 1], [2, 1]]], [3, [[0, 0], [0, 1], [1, 1], [2, 1]]],
    [3, [[2, 0], [0, 1], [1, 1], [2, 1]]]];
  var BCOL = ['#4fd1e8', '#f5d547', '#b57bf2', '#5edb7a', '#f2626b', '#5b8def', '#f59d47'];
  function Blocks() { this.key = 'blocks'; this.title = 'Блоки'; this.hint = 'Собирай полные линии'; this.color = '#7d5bd6'; }
  Blocks.prototype.reset = function () {
    this.bw = 10; this.bh = 20; this.cell = 8; this.ox = 120; this.oy = 10;
    this.board = []; for (var i = 0; i < this.bw * this.bh; i++) this.board.push(0);
    this.bag = []; this.score = 0; this.lines = 0; this.over = false; this.fall = 0; this.dasT = 0; this.dasDir = 0; this.soft = 0;
    this.nextType = this.draw7(); this.spawn();
  };
  Blocks.prototype.message = function () { return null; };
  Blocks.prototype.extra = function () { return 'Линии ' + this.lines; };
  Blocks.prototype.draw7 = function () {
    if (!this.bag.length) { this.bag = [0, 1, 2, 3, 4, 5, 6]; for (var i = 6; i > 0; i--) { var j = rnd(i + 1), t = this.bag[i]; this.bag[i] = this.bag[j]; this.bag[j] = t; } }
    return this.bag.pop();
  };
  Blocks.prototype.spawn = function () {
    this.type = this.nextType; this.nextType = this.draw7();
    this.n = SHAPES[this.type][0]; this.cells = SHAPES[this.type][1].map(function (p) { return [p[0], p[1]]; });
    this.px = this.n === 2 ? 4 : 3; this.py = 0;
    if (!this.fits(this.cells, this.px, this.py)) this.over = true;
  };
  Blocks.prototype.fits = function (cs, x, y) {
    var s = this;
    return cs.every(function (p) { var bx = x + p[0], by = y + p[1]; return bx >= 0 && bx < s.bw && by < s.bh && (by < 0 || s.board[by * s.bw + bx] === 0); });
  };
  Blocks.prototype.rotate = function (cw) {
    if (this.n === 2) return;
    var n = this.n, r = this.cells.map(function (p) { return cw ? [n - 1 - p[1], p[0]] : [p[1], n - 1 - p[0]]; });
    var kicks = [0, -1, 1, -2, 2];
    for (var k = 0; k < kicks.length; k++) if (this.fits(r, this.px + kicks[k], this.py)) { this.cells = r; this.px += kicks[k]; return; }
  };
  Blocks.prototype.level = function () { return 1 + Math.floor(this.lines / 10); };
  Blocks.prototype.lock = function () {
    for (var k = 0; k < this.cells.length; k++) {
      var by = this.py + this.cells[k][1];
      if (by < 0) { this.over = true; return; }
      this.board[by * this.bw + this.px + this.cells[k][0]] = this.type + 1;
    }
    var cleared = 0, y = this.bh - 1;
    while (y >= 0) {
      var full = true; for (var x = 0; x < this.bw; x++) if (!this.board[y * this.bw + x]) { full = false; break; }
      if (full) {
        for (var yy = y; yy >= 1; yy--) for (x = 0; x < this.bw; x++) this.board[yy * this.bw + x] = this.board[(yy - 1) * this.bw + x];
        for (x = 0; x < this.bw; x++) this.board[x] = 0;
        cleared++;
      } else y--;
    }
    this.lines += cleared;
    this.score += [0, 100, 300, 500, 800][cleared] * this.level();
    this.spawn();
  };
  Blocks.prototype.update = function (dt, i) {
    if (i.pressed(X) || i.pressed(UP)) this.rotate(true);
    if (i.pressed(O) || i.pressed(SQ)) this.rotate(false);
    if (i.pressed(TR)) { while (this.fits(this.cells, this.px, this.py + 1)) { this.py++; this.score += 2; } this.lock(); return; }
    var d = i.down(LEFT) ? -1 : i.down(RIGHT) ? 1 : 0;
    if (d !== 0 && d !== this.dasDir) { this.dasDir = d; this.dasT = 0; if (this.fits(this.cells, this.px + d, this.py)) this.px += d; }
    else if (d !== 0) { this.dasT += dt; if (this.dasT > 0.17) { this.dasT -= 0.05; if (this.fits(this.cells, this.px + d, this.py)) this.px += d; } }
    else this.dasDir = 0;
    if (i.down(DOWN)) {
      this.soft += dt;
      while (this.soft > 0.04) { this.soft -= 0.04; if (this.fits(this.cells, this.px, this.py + 1)) { this.py++; this.score += 1; } else { this.lock(); return; } }
    } else this.soft = 0;
    this.fall += dt;
    var g = Math.max(0.08, 0.8 - (this.level() - 1) * 0.07);
    while (this.fall >= g) { this.fall -= g; if (this.fits(this.cells, this.px, this.py + 1)) this.py++; else { this.lock(); return; } }
  };
  Blocks.prototype.block = function (c, x, y, col) { rect(c, x, y, this.cell - 1, this.cell - 1, col); rect(c, x, y, this.cell - 1, 1, 'rgba(255,255,255,.33)'); };
  Blocks.prototype.draw = function (c) {
    var s = this, cell = this.cell;
    rect(c, 0, 0, W, H, BG);
    rect(c, this.ox - 2, this.oy - 2, this.bw * cell + 4, this.bh * cell + 4, '#2a3042');
    rect(c, this.ox, this.oy, this.bw * cell, this.bh * cell, '#141824');
    for (var y = 0; y < this.bh; y++) for (var x = 0; x < this.bw; x++) { var v = this.board[y * this.bw + x]; if (v) this.block(c, this.ox + x * cell, this.oy + y * cell, BCOL[v - 1]); }
    var gy = this.py; while (this.fits(this.cells, this.px, gy + 1)) gy++;
    this.cells.forEach(function (p) { if (gy + p[1] >= 0) rect(c, s.ox + (s.px + p[0]) * cell + 1, s.oy + (gy + p[1]) * cell + 1, cell - 2, cell - 2, 'rgba(255,255,255,.2)'); });
    this.cells.forEach(function (p) { if (s.py + p[1] >= 0) s.block(c, s.ox + (s.px + p[0]) * cell, s.oy + (s.py + p[1]) * cell, BCOL[s.type]); });
    rect(c, 222, 20, 44, 36, '#141824');
    var nn = SHAPES[this.nextType][0], off = nn === 4 ? 228 : nn === 2 ? 236 : 232;
    SHAPES[this.nextType][1].forEach(function (p) { s.block(c, off + p[0] * cell, 28 + p[1] * cell, BCOL[s.nextType]); });
  };

  // ---------------------------------------------------------------- Кирпичи
  var RCOL = ['#f2626b', '#f59d47', '#f5d547', '#5edb7a', '#4fd1e8', '#b57bf2'];
  function Bricks() { this.key = 'bricks'; this.title = 'Кирпичи'; this.hint = 'Отбивай мяч и ломай стену'; this.color = '#e08a1e'; }
  Bricks.prototype.reset = function () {
    this.cols = 10; this.rows = 6; this.bricks = []; for (var i = 0; i < 60; i++) this.bricks.push(true);
    this.padW = 40; this.padY = 166; this.padX = 140; this.lives = 3; this.score = 0; this.over = false; this.level = 1; this.speed = 140; this.stuck = true;
  };
  Bricks.prototype.message = function () { return this.stuck ? 'OK — запустить мяч' : null; };
  Bricks.prototype.extra = function () { return 'Жизни ' + this.lives; };
  Bricks.prototype.update = function (dt, i) {
    if (i.down(LEFT)) this.padX -= 230 * dt;
    if (i.down(RIGHT)) this.padX += 230 * dt;
    this.padX = clamp(this.padX, 0, W - this.padW);
    if (this.stuck) {
      this.bx = this.padX + this.padW / 2; this.by = this.padY - 4;
      if (i.pressed(X) || i.pressed(UP)) { this.stuck = false; this.vx = this.speed * 0.5; this.vy = -this.speed * 0.87; }
      return;
    }
    for (var k = 0; k < 4; k++) {
      var sx = this.bx;
      this.bx += this.vx * dt / 4; this.by += this.vy * dt / 4;
      if (this.bx < 2) { this.bx = 2; this.vx = Math.abs(this.vx); }
      if (this.bx > W - 2) { this.bx = W - 2; this.vx = -Math.abs(this.vx); }
      if (this.by < 12) { this.by = 12; this.vy = Math.abs(this.vy); }
      if (this.vy > 0 && this.by + 2 >= this.padY && this.by - 2 <= this.padY + 4 && this.bx >= this.padX - 2 && this.bx <= this.padX + this.padW + 2) {
        var hit = clamp((this.bx - this.padX) / this.padW - 0.5, -0.5, 0.5);
        this.vx = this.speed * hit * 1.6;
        this.vy = -Math.sqrt(Math.max(this.speed * this.speed - this.vx * this.vx, this.speed * this.speed * 0.2));
      }
      var cc = Math.floor((this.bx - 1) / 32), r = Math.floor((this.by - 24) / 10);
      if (this.by >= 24 && r >= 0 && r < this.rows && cc >= 0 && cc < this.cols && this.bricks[r * this.cols + cc]) {
        this.bricks[r * this.cols + cc] = false;
        this.score += 10 * (this.rows - r);
        if (Math.floor((sx - 1) / 32) !== cc) this.vx = -this.vx; else this.vy = -this.vy;
        this.speed += 1.5;
      }
      if (this.by > H + 4) { this.lives--; if (this.lives <= 0) { this.over = true; return; } this.stuck = true; return; }
    }
    if (this.bricks.every(function (b) { return !b; })) {
      this.level++; for (var j = 0; j < 60; j++) this.bricks[j] = true; this.speed = 140 + this.level * 15; this.stuck = true;
    }
  };
  Bricks.prototype.draw = function (c) {
    rect(c, 0, 0, W, H, BG);
    for (var r = 0; r < this.rows; r++) for (var k = 0; k < this.cols; k++) if (this.bricks[r * this.cols + k]) {
      rect(c, 2 + k * 32, 24 + r * 10, 30, 8, RCOL[r]); rect(c, 2 + k * 32, 24 + r * 10, 30, 1, 'rgba(255,255,255,.33)');
    }
    rect(c, this.padX, this.padY, this.padW, 4, '#e8ecf5');
    rect(c, this.bx - 2, this.by - 2, 4, 4, '#fff');
  };

  // ---------------------------------------------------------------- Космос
  function Space() { this.key = 'space'; this.title = 'Космос'; this.hint = 'Стреляй, уворачивайся'; this.color = '#3a6fd8'; }
  Space.prototype.reset = function () {
    this.enemies = []; this.shots = []; this.sx = 160; this.sy = 160; this.lives = 3; this.score = 0; this.over = false; this.time = 0; this.hurt = 0; this.cool = 0; this.spawnT = 0;
    this.stars = []; for (var i = 0; i < 40; i++) this.stars.push([Math.random() * W, Math.random() * H, 10 + Math.random() * 40]);
  };
  Space.prototype.message = function () { return null; };
  Space.prototype.extra = function () { return 'Жизни ' + this.lives; };
  Space.prototype.damage = function () { this.lives--; this.hurt = 1.2; if (this.lives <= 0) this.over = true; };
  Space.prototype.update = function (dt, i) {
    var s = this; this.time += dt;
    this.stars.forEach(function (st) { st[1] += st[2] * dt; if (st[1] > H) { st[1] = 0; st[0] = Math.random() * W; } });
    if (i.down(LEFT)) this.sx -= 150 * dt; if (i.down(RIGHT)) this.sx += 150 * dt;
    if (i.down(UP)) this.sy -= 110 * dt; if (i.down(DOWN)) this.sy += 110 * dt;
    this.sx = clamp(this.sx, 8, W - 8); this.sy = clamp(this.sy, 110, H - 10);
    this.cool -= dt; this.hurt -= dt;
    if ((i.down(X) || i.down(SQ)) && this.cool <= 0) { this.cool = 0.2; this.shots.push([this.sx, this.sy - 8]); }
    this.shots.forEach(function (sh) { sh[1] -= 260 * dt; });
    this.shots = this.shots.filter(function (sh) { return sh[1] >= 8; });
    this.spawnT -= dt;
    var lvl = 1 + Math.floor(this.time / 20);
    if (this.spawnT <= 0) {
      this.spawnT = Math.max(0.35, 1.3 - lvl * 0.12);
      this.enemies.push({ x: 16 + Math.random() * (W - 32), y: 8, ph: Math.random() * 6, vy: 22 + lvl * 4 + Math.random() * 10, kind: rnd(3) });
    }
    this.enemies = this.enemies.filter(function (e) {
      e.y += e.vy * dt; e.x += Math.sin(s.time * 2 + e.ph) * 30 * dt;
      for (var k = 0; k < s.shots.length; k++) if (Math.abs(s.shots[k][0] - e.x) < 7 && Math.abs(s.shots[k][1] - e.y) < 6) { s.shots.splice(k, 1); s.score += 10; return false; }
      if (Math.abs(e.x - s.sx) < 10 && Math.abs(e.y - s.sy) < 8 && s.hurt <= 0) { s.damage(); return false; }
      if (e.y > H + 6) { s.damage(); return false; }
      return true;
    });
  };
  Space.prototype.draw = function (c) {
    rect(c, 0, 0, W, H, '#05060c');
    this.stars.forEach(function (st) { rect(c, st[0], st[1], 1, 1, st[2] > 35 ? '#fff' : '#6b7390'); });
    this.shots.forEach(function (sh) { rect(c, sh[0] - 1, sh[1] - 3, 2, 6, '#f5d547'); });
    this.enemies.forEach(function (e) {
      var col = ['#f2626b', '#b57bf2', '#5edb7a'][e.kind];
      rect(c, e.x - 6, e.y - 3, 12, 6, col); rect(c, e.x - 3, e.y - 6, 6, 3, col);
      rect(c, e.x - 6, e.y + 3, 2, 3, col); rect(c, e.x + 4, e.y + 3, 2, 3, col);
    });
    if (this.hurt <= 0 || Math.floor(this.hurt * 10) % 2 === 0) {
      rect(c, this.sx - 7, this.sy, 14, 5, '#7fa8ff'); rect(c, this.sx - 2, this.sy - 7, 4, 7, '#e8ecf5'); rect(c, this.sx - 1, this.sy + 5, 2, 2, '#f59d47');
    }
  };

  // ---------------------------------------------------------------- Прыгун
  function Runner() { this.key = 'runner'; this.title = 'Прыгун'; this.hint = 'Прыжок через препятствия'; this.color = '#f2626b'; }
  Runner.prototype.reset = function () { this.ground = 150; this.y = 0; this.vy = 0; this.dist = 0; this.speed = 120; this.obs = []; this.gap = 200; this.score = 0; this.over = false; this.started = false; };
  Runner.prototype.message = function () { return this.started ? null : 'OK — прыжок'; };
  Runner.prototype.update = function (dt, i) {
    var jump = i.pressed(X) || i.pressed(UP);
    if (!this.started) { if (jump) this.started = true; else return; }
    if (jump && this.y === 0) this.vy = 250;
    if (this.y > 0 || this.vy > 0) {
      this.vy -= ((i.down(X) || i.down(UP)) ? 560 : 900) * dt;
      this.y = Math.max(0, this.y + this.vy * dt);
      if (this.y === 0) this.vy = 0;
    }
    this.speed = Math.min(260, this.speed + 4 * dt);
    this.dist += this.speed * dt; this.score = Math.floor(this.dist / 10);
    var sp = this.speed;
    this.obs.forEach(function (o) { o[0] -= sp * dt; });
    this.obs = this.obs.filter(function (o) { return o[0] + o[1] >= 0; });
    this.gap -= this.speed * dt;
    if (this.gap <= 0) { this.obs.push([W, 8 + rnd(3) * 6, 10 + rnd(4) * 5]); this.gap = 110 + Math.random() * 120 + this.speed * 0.3; }
    for (var k = 0; k < this.obs.length; k++) { var o = this.obs[k]; if (60 > o[0] + 1 && 50 < o[0] + o[1] - 1 && this.y < o[2] - 1) this.over = true; }
  };
  Runner.prototype.draw = function (c) {
    var g = this.ground;
    rect(c, 0, 0, W, H, '#141a2b'); rect(c, 0, g, W, H - g, '#2a3350'); rect(c, 0, g, W, 1, '#6b7390');
    for (var gx = -(this.dist % 40); gx < W; gx += 40) rect(c, gx, g + 8, 12, 1, '#3c4668');
    this.obs.forEach(function (o) { rect(c, o[0], g - o[2], o[1], o[2], '#5edb7a'); rect(c, o[0], g - o[2], o[1], 2, '#a8f0b8'); });
    var top = g - 14 - this.y;
    rect(c, 50, top, 10, 14, '#f2626b'); rect(c, 55, top + 3, 3, 3, '#fff');
  };

  // ---------------------------------------------------------------- runner of the games
  var LIST = [Snake, Blocks, Bricks, Space, Runner].map(function (G) { return new G(); });
  var game = null, input = new Input(), remoteBits = 0, phoneBits = 0, raf = 0, last = 0, best = {};
  try { best = JSON.parse(localStorage.getItem('grinBest') || '{}'); } catch (e) { best = {}; }
  var cv, ctx, ui = {}, paused = false, onExit = null;

  function el(id) { return document.getElementById(id); }
  function loop(t) {
    raf = requestAnimationFrame(loop);
    var dt = Math.min(0.05, (t - last) / 1000 || 0); last = t;
    input.prev = input.cur; input.cur = remoteBits | phoneBits;
    if (input.pressed(START) || input.pressed(SELECT)) paused = !paused;
    if (game.over) {
      if (input.pressed(X) || input.pressed(START)) { game.reset(); paused = false; }
    } else if (!paused) game.update(dt, input);
    game.draw(ctx);
    if (game.score > (best[game.key] || 0)) { best[game.key] = game.score; }
    ui.score.textContent = 'Очки ' + game.score;
    ui.best.textContent = 'Рекорд ' + (best[game.key] || 0);
    ui.extra.textContent = game.extra ? game.extra() : '';
    var msg = game.over ? 'Игра окончена · OK — ещё раз' : paused ? 'Пауза' : game.message();
    ui.msg.textContent = msg || ''; ui.msg.style.opacity = msg ? 1 : 0;
  }
  function start(key) {
    var g = LIST.filter(function (x) { return x.key === key; })[0]; if (!g) return false;
    cv = el('gcv'); ctx = cv.getContext('2d');
    ui = { score: el('gscore'), best: el('gbest'), extra: el('gextra'), msg: el('gmsg'), title: el('gtitle') };
    ui.title.textContent = g.title;
    game = g; game.reset(); paused = false; remoteBits = 0; input.cur = input.prev = 0;
    el('game').classList.add('show');
    cancelAnimationFrame(raf); last = 0; raf = requestAnimationFrame(loop);
    return true;
  }
  function stop() {
    if (!game) return;
    try { localStorage.setItem('grinBest', JSON.stringify(best)); } catch (e) {}
    cancelAnimationFrame(raf); game = null; el('game').classList.remove('show');
    if (onExit) onExit();
  }
  var KEYMAP = { 37: LEFT, 38: UP, 39: RIGHT, 40: DOWN, 13: X, 415: START, 19: START, 32: X };
  function key(e, down) {
    if (!game) return false;
    if (down && (e.keyCode === 461 || e.keyCode === 8)) { stop(); return true; }
    var b = KEYMAP[e.keyCode]; if (b === undefined) return true;
    if (down) remoteBits |= (1 << b); else remoteBits &= ~(1 << b);
    return true;
  }
  window.GrinGames = {
    list: LIST.map(function (g) { return { key: g.key, title: g.title, hint: g.hint, color: g.color }; }),
    start: start, stop: stop, key: key,
    phone: function (bits) { phoneBits = bits | 0; },
    playing: function () { return game ? game.key : ''; },
    onExit: function (f) { onExit = f; }
  };
})();
