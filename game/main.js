// Letterfall — falling-letter arcade word game. No network, no assets: CSS/SVG
// visuals only, WebAudio bleeps only. Words come from words.js (LETTERFALL_WORDS).
(function () {
  'use strict';
  var COLS = 5, TRAY_MAX = 7, MAX_LIVES = 3, COL_H = 404, TILE_H = 52;
  var LETTERS = 'ETAOINSHRDLUCMFWGYPBVKXJQZ';
  var RARE = { Q: 1, Z: 1, J: 1, X: 1, K: 1, V: 1 };
  var WORDS = window.LETTERFALL_WORDS || new Set();

  var board = document.getElementById('board');
  var overlay = document.getElementById('overlay');
  var trayEl = document.getElementById('tray');
  var msgEl = document.getElementById('msg');
  var scoreEl = document.getElementById('score');
  var levelEl = document.getElementById('level');
  var bestEl = document.getElementById('bestword');
  var livesEl = document.getElementById('lives');
  var muteBtn = document.getElementById('muteBtn');

  var state = 'menu'; // menu | playing | paused | over
  var tiles = [];     // {col, y, letter, el, speed}
  var landed = [[], [], [], [], []]; // letters that hit the floor, stacked per column
  var STACK_MAX = 6;  // a column stacked this high costs a life, then clears
  var tray = [];
  var score = 0, level = 1, lives = MAX_LIVES, bestWord = '', bestLen = 0;
  var spawnTimer = 0, lastTs = 0, raf = 0, muted = false;
  var audio = null;

  function beep(freq, dur, type, vol) {
    if (muted) return;
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      var o = audio.createOscillator(), g = audio.createGain();
      o.type = type || 'sine'; o.frequency.value = freq;
      g.gain.setValueAtTime(vol || 0.08, audio.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + dur);
      o.connect(g); g.connect(audio.destination);
      o.start(); o.stop(audio.currentTime + dur);
    } catch (e) { /* sound is decoration; never break the game */ }
  }
  var sfx = {
    catch: function () { beep(660, 0.09, 'triangle', 0.09); },
    good: function () { beep(523, 0.1, 'sine', 0.1); setTimeout(function () { beep(784, 0.16, 'sine', 0.1); }, 90); },
    bad: function () { beep(160, 0.25, 'sawtooth', 0.07); },
    over: function () { [392, 330, 262, 196].forEach(function (f, i) { setTimeout(function () { beep(f, 0.22, 'sine', 0.1); }, i * 170); }); }
  };

  function pickLetter() {
    var r = Math.random();
    if (r < 0.12) return 'QZJXKV'[Math.floor(Math.random() * 6)];
    return LETTERS[Math.floor(Math.random() * 18)];
  }
  function speed() { return 34 + level * 9 + Math.random() * 14; } // px per second

  function spawnTile() {
    var col = Math.floor(Math.random() * COLS);
    var colEl = board.querySelector('.col[data-col="' + col + '"]');
    var letter = pickLetter();
    var el = document.createElement('div');
    el.className = 'tile' + (RARE[letter] ? ' rare' : '');
    el.textContent = letter;
    el.setAttribute('role', 'button');
    el.addEventListener('click', function () { catchTile(tile); });
    colEl.appendChild(el);
    var tile = { col: col, y: -TILE_H, letter: letter, el: el, speed: speed() };
    tiles.push(tile);
    return tile;
  }

  function removeTile(tile) {
    var i = tiles.indexOf(tile);
    if (i >= 0) tiles.splice(i, 1);
    if (tile.el.parentNode) tile.el.parentNode.removeChild(tile.el);
  }

  // Render the landed stacks at the bottom of each column.
  function renderStacks() {
    for (var c = 0; c < COLS; c++) {
      var colEl = board.querySelector('.col[data-col="' + c + '"]');
      colEl.querySelectorAll('.landed').forEach(function (n) { n.remove(); });
      for (var i = 0; i < landed[c].length; i++) {
        var d = document.createElement('div');
        d.className = 'landed';
        d.textContent = landed[c][i];
        d.style.bottom = (i * 52) + 'px';
        colEl.appendChild(d);
      }
    }
  }

  function catchTile(tile) {
    if (state !== 'playing' || !tile || tiles.indexOf(tile) < 0) return;
    if (tray.length >= TRAY_MAX) { say('Tray is full — press Enter to submit!', true); sfx.bad(); return; }
    tray.push(tile.letter);
    removeTile(tile);
    if (landed[tile.col].length > 0) landed[tile.col].pop(); // catching digs the column out
    renderStacks();
    sfx.catch();
    renderTray();
  }
  // Keyboard catch: press the letter key to grab the lowest tile of that letter.
  function catchByKey(letter) {
    var best = null;
    for (var i = 0; i < tiles.length; i++) {
      if (tiles[i].letter === letter && (!best || tiles[i].y > best.y)) best = tiles[i];
    }
    if (best) catchTile(best);
  }

  function renderTray() {
    trayEl.innerHTML = '';
    for (var i = 0; i < TRAY_MAX; i++) {
      var s = document.createElement('div');
      s.className = 'slot';
      s.textContent = tray[i] || '';
      trayEl.appendChild(s);
    }
  }

  function renderHud() {
    scoreEl.textContent = score;
    levelEl.textContent = level;
    bestEl.textContent = bestWord || '—';
    livesEl.textContent = '♥'.repeat(lives) + '♡'.repeat(MAX_LIVES - lives);
  }

  var msgTimer = 0;
  function say(text, bad) {
    msgEl.textContent = text;
    msgEl.className = bad ? 'bad' : '';
    clearTimeout(msgTimer);
    msgTimer = setTimeout(function () { msgEl.textContent = ''; msgEl.className = ''; }, 2600);
  }

  function submitWord() {
    if (state !== 'playing') return;
    if (tray.length < 3) { say('Need at least 3 letters to make a word.', true); return; }
    var word = tray.join('').toLowerCase();
    if (WORDS.has(word)) {
      var pts = word.length * word.length * 10;
      score += pts;
      if (word.length > bestLen) { bestLen = word.length; bestWord = word.toUpperCase(); }
      say('+' + pts + ' — "' + word.toUpperCase() + '"! Nice word.');
      tray = [];
      trayEl.classList.remove('flash'); void trayEl.offsetWidth; trayEl.classList.add('flash');
      sfx.good();
      var nextLevel = 1 + Math.floor(score / 300);
      if (nextLevel > level) { level = nextLevel; say('Level ' + level + ' — the rain falls faster!'); }
      renderTray(); renderHud();
    } else {
      trayEl.classList.remove('shake'); void trayEl.offsetWidth; trayEl.classList.add('shake');
      say('"' + word.toUpperCase() + '" is not a word — you lose a life.', true);
      tray = [];
      sfx.bad();
      loseLife();
      renderTray();
    }
  }

  function loseLife() {
    lives--;
    renderHud();
    if (lives <= 0) gameOver();
  }

  function gameOver() {
    state = 'over';
    cancelAnimationFrame(raf);
    sfx.over();
    overlay.innerHTML = '<h2>Game over</h2>' +
      '<p class="big">Score: <b>' + score + '</b> &nbsp;·&nbsp; Best word: <b>' + (bestWord || '—') + '</b></p>' +
      '<p>You reached level ' + level + '. The sky wins this time — want a rematch?</p>' +
      '<button id="againBtn" type="button">Play again</button>';
    overlay.classList.remove('hidden');
    document.getElementById('againBtn').addEventListener('click', startGame);
  }

  function showMenu() {
    state = 'menu';
    overlay.innerHTML = '<h2>LETTERFALL</h2>' +
      '<p class="big">Catch falling letters. Spell real words before the sky fills up.</p>' +
      '<p>Click a letter or press its key to catch it · Enter submits your word · ' +
      'a wrong word or a full column costs a life · 3 lives · faster every level.</p>' +
      '<button id="startBtn" type="button">Start playing</button>';
    overlay.classList.remove('hidden');
    document.getElementById('startBtn').addEventListener('click', startGame);
  }

  function startGame() {
    tiles.slice().forEach(removeTile);
    landed = [[], [], [], [], []];
    renderStacks();
    tray = []; score = 0; level = 1; lives = MAX_LIVES; bestWord = ''; bestLen = 0;
    spawnTimer = 0;
    overlay.classList.add('hidden');
    overlay.innerHTML = '';
    state = 'playing';
    renderTray(); renderHud();
    say('Catch letters, then press Enter to submit a word!');
    lastTs = performance.now();
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(tick);
  }

  function tick(ts) {
    if (state !== 'playing') return;
    var dt = Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts;
    spawnTimer -= dt;
    if (spawnTimer <= 0) { spawnTile(); spawnTimer = Math.max(0.45, 1.15 - level * 0.07); }
    for (var i = tiles.length - 1; i >= 0; i--) {
      var t = tiles[i];
      t.y += t.speed * dt;
      t.el.style.top = t.y + 'px';
      if (t.y + TILE_H >= COL_H) { // letter lands and stacks in its column
        removeTile(t);
        landed[t.col].push(t.letter);
        renderStacks();
        if (landed[t.col].length >= STACK_MAX) {
          landed[t.col] = [];
          renderStacks();
          say('A column filled to the top — you lose a life.', true);
          sfx.bad();
          loseLife();
          if (state !== 'playing') return;
        }
      }
    }
    raf = requestAnimationFrame(tick);
  }

  function togglePause() {
    if (state === 'playing') {
      state = 'paused';
      cancelAnimationFrame(raf);
      overlay.innerHTML = '<h2>Paused</h2><p>Take a breath — the letters are waiting.</p>' +
        '<button id="resumeBtn" type="button">Resume (P)</button>';
      overlay.classList.remove('hidden');
      document.getElementById('resumeBtn').addEventListener('click', togglePause);
    } else if (state === 'paused') {
      overlay.classList.add('hidden');
      overlay.innerHTML = '';
      state = 'playing';
      lastTs = performance.now();
      raf = requestAnimationFrame(tick);
    }
  }

  document.getElementById('submitBtn').addEventListener('click', submitWord);
  document.getElementById('clearBtn').addEventListener('click', function () {
    if (state !== 'playing') return;
    tray = []; renderTray(); say('Tray cleared.');
  });
  document.getElementById('pauseBtn').addEventListener('click', togglePause);
  muteBtn.addEventListener('click', function () {
    muted = !muted;
    muteBtn.textContent = muted ? 'Sound: off (M)' : 'Sound: on (M)';
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'm' || e.key === 'M') { muteBtn.click(); return; }
    if (e.key === 'p' || e.key === 'P') {
      if (state === 'playing' || state === 'paused') togglePause();
      return;
    }
    if (state === 'menu' && (e.key === 'Enter' || e.key === ' ')) { startGame(); return; }
    if (state === 'over' && e.key === 'Enter') { startGame(); return; }
    if (state !== 'playing') return;
    if (e.key === 'Enter') { submitWord(); return; }
    if (e.key === 'Backspace') {
      tray = []; renderTray(); say('Tray cleared.');
      return;
    }
    if (/^[a-zA-Z]$/.test(e.key)) catchByKey(e.key.toUpperCase());
  });

  // Auto-pause when the tab is hidden, so the rain never kills you off-screen.
  document.addEventListener('visibilitychange', function () {
    if (document.hidden && state === 'playing') togglePause();
  });

  renderTray(); renderHud();
  showMenu();
})();
