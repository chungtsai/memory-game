// 共用：玩家名稱、闖關進度、排行榜（存在瀏覽器 localStorage）
const Store = (() => {
  const KEY = 'memory-games-v1';
  const load = () => {
    try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; }
  };
  let data = Object.assign({ player: '', muted: false, progress: {}, boards: {} }, load());
  const PASS_STARS = 2;
  const save = () => localStorage.setItem(KEY, JSON.stringify(data));

  return {
    PASS_STARS,
    get player() { return data.player; },
    set player(name) { data.player = (name || '').trim().slice(0, 12); save(); },
    get muted() { return !!data.muted; },
    set muted(v) { data.muted = !!v; save(); },

    // progress[game][level] = 最佳星數
    stars(game, level) { return (data.progress[game] || {})[level] || 0; },
    setStars(game, level, stars) {
      data.progress[game] = data.progress[game] || {};
      if (stars > (data.progress[game][level] || 0)) { data.progress[game][level] = stars; save(); }
    },
    passed(game, level) { return this.stars(game, level) >= PASS_STARS; },
    unlocked(game, level) { return level === 1 || this.passed(game, level - 1); },

    // entry: { name, score, time, detail, date }；compare 決定排序（小者在前）
    board(game, level) { return ((data.boards[game] || {})[level]) || []; },
    addScore(game, level, entry, compare, keep = 10) {
      data.boards[game] = data.boards[game] || {};
      const mine = { ...entry, date: new Date().toISOString() };
      const list = [...this.board(game, level), mine].sort(compare).slice(0, keep);
      data.boards[game][level] = list;
      save();
      return { date: mine.date, rank: list.indexOf(mine) + 1 }; // rank 0 = 沒進榜
    },
    boardKeys(game) { return Object.keys(data.boards[game] || {}); },
    clearBoard(game) { delete data.boards[game]; delete data.progress[game]; save(); },
  };
})();

// 共用音效：成功、失敗、過關（Web Audio API 合成，無需外部音檔）
const Sfx = (() => {
  let ctx = null;
  function getCtx() {
    if (ctx) return ctx;
    if (typeof window === 'undefined') return null;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try { ctx = new AC(); } catch { return null; }
    return ctx;
  }
  function unlock() {
    const c = getCtx();
    if (c && c.state === 'suspended' && typeof c.resume === 'function') {
      try { c.resume(); } catch {}
    }
  }
  if (typeof document !== 'undefined') {
    ['pointerdown', 'touchstart', 'keydown'].forEach(ev => {
      document.addEventListener(ev, unlock, { once: true, passive: true });
    });
  }
  function tone(freq, startOffset, duration, type = 'triangle', peak = 0.18) {
    if (Store.muted) return;
    const c = getCtx();
    if (!c) return;
    if (c.state === 'suspended' && typeof c.resume === 'function') {
      try { c.resume(); } catch {}
    }
    const t0 = c.currentTime + startOffset;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(peak, t0 + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + duration);
    osc.connect(gain);
    gain.connect(c.destination);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }
  return {
    ok(streak = 1) {
      if (Store.muted) return;
      const mult = Math.pow(2, (Math.min(Math.max(1, streak), 3) - 1) * 2 / 12);
      tone(523.25 * mult, 0, 0.11, 'triangle', 0.18);
      tone(659.25 * mult, 0.08, 0.16, 'triangle', 0.2);
    },
    fail() {
      if (Store.muted) return;
      tone(329.63, 0, 0.13, 'triangle', 0.14);
      tone(261.63, 0.1, 0.2, 'triangle', 0.14);
    },
    win() {
      if (Store.muted) return;
      tone(523.25, 0, 0.12, 'triangle', 0.18);
      tone(659.25, 0.1, 0.12, 'triangle', 0.18);
      tone(783.99, 0.2, 0.14, 'triangle', 0.2);
      tone(1046.5, 0.31, 0.36, 'triangle', 0.22);
      tone(1318.51, 0.31, 0.32, 'sine', 0.09);
    },
  };
})();

function bindSoundToggle() {
  const btn = document.getElementById('soundToggle');
  if (!btn) return;
  const sync = () => {
    btn.textContent = Store.muted ? '🔇' : '🔊';
    btn.setAttribute('aria-pressed', String(!Store.muted));
    btn.title = Store.muted ? '開啟音效' : '靜音';
  };
  sync();
  btn.addEventListener('click', () => {
    Store.muted = !Store.muted;
    sync();
    if (!Store.muted) Sfx.ok();
  });
}

// 把頁面上的 <input id="playerName"> 綁定到玩家名稱
function bindPlayerInput() {
  const input = document.getElementById('playerName');
  if (!input) return;
  input.value = Store.player;
  input.addEventListener('change', () => { Store.player = input.value; input.value = Store.player; });
}
function playerName() { return Store.player || '小朋友'; }

function starText(n, max = 3) { return '★'.repeat(n) + '☆'.repeat(max - n); }

function fmtTime(sec) {
  const m = Math.floor(sec / 60), s = Math.round(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function boardTable(list, highlightDate, cols) {
  if (!list.length) return '<p class="hint">還沒有紀錄，快來搶第一名！</p>';
  const medals = ['🥇', '🥈', '🥉'];
  const head = cols.map(c => `<th>${c.label}</th>`).join('');
  const rows = list.map((e, i) => {
    const cls = e.date === highlightDate ? ' class="me"' : '';
    return `<tr${cls}><td>${medals[i] || i + 1}</td><td>${escapeHtml(e.name)}</td>` +
      cols.map(c => `<td>${c.get(e)}</td>`).join('') + '</tr>';
  }).join('');
  return `<table class="rank"><thead><tr><th>名次</th><th>玩家</th>${head}</tr></thead><tbody>${rows}</tbody></table>`;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// 依目前舞台寬高自動計算最適合的行列數（直立／橫放皆可完整放入單一畫面）
function bestGrid(total, stageW, stageH, cardRatio = 0.75, gap = 8) {
  const w = Math.max(120, stageW || 360);
  const h = Math.max(120, stageH || 360);
  const targetRatio = Math.min(1.5, Math.max(0.65, w / h));
  let best = { cols: 1, rows: total, cardW: 0, score: -1 };
  for (let cols = 1; cols <= total; cols++) {
    const rows = Math.ceil(total / cols);
    const maxW = (w - 4 - (cols - 1) * gap) / cols;
    const maxH = (h - 4 - (rows - 1) * gap) / rows;
    if (maxW <= 0 || maxH <= 0) continue;
    const cardW = Math.min(132, maxW, maxH * cardRatio);
    const eff = Math.min(cardW, 88);
    const empty = cols * rows - total;
    const gridRatio = cols / rows;
    const ratioFit = Math.min(gridRatio / targetRatio, targetRatio / gridRatio);
    const score = eff * (1 - empty * 0.035) + ratioFit * 20;
    if (score > best.score) best = { cols, rows, cardW, score };
  }
  return best;
}

function stageSize(el) {
  const rect = el && typeof el.getBoundingClientRect === 'function' ? el.getBoundingClientRect() : null;
  const w = (rect && rect.width) || (el && el.clientWidth) || (typeof window !== 'undefined' ? window.innerWidth - 24 : 360);
  const h = (rect && rect.height) || (el && el.clientHeight) || (typeof window !== 'undefined' ? Math.max(160, window.innerHeight - 180) : 360);
  return { w, h };
}

function fitBoardGrid(stageEl, boardEl, total) {
  if (!stageEl || !boardEl || !total) return;
  const gap = (typeof getComputedStyle === 'function' ? parseFloat(getComputedStyle(boardEl).gap) : 0) || 8;
  const { w, h } = stageSize(stageEl);
  const { cols, rows, cardW } = bestGrid(total, w, h, 0.75, gap);
  const cw = Math.max(28, Math.floor(cardW));
  const ch = Math.max(37, Math.floor(cw / 0.75));
  boardEl.style.setProperty('--cols', cols);
  boardEl.style.setProperty('--rows', rows);
  boardEl.style.setProperty('--card-w', cw + 'px');
  boardEl.style.setProperty('--card-h', ch + 'px');
}

function fitDualGrid(wrapEl, gridsEl) {
  if (!wrapEl || !gridsEl) return;
  const { w, h } = stageSize(wrapEl);
  const stacked = h > w;
  gridsEl.classList.toggle('stacked', stacked);
  const size = stacked
    ? Math.min(320, w - 12, (h - 68) / 2)
    : Math.min(320, (w - 28) / 2, h - 32);
  gridsEl.style.setProperty('--grid-size', Math.max(96, Math.floor(size)) + 'px');
}

function watchViewport(el, cb) {
  const syncHeight = () => {
    if (typeof window !== 'undefined' && window.visualViewport && typeof document !== 'undefined' && document.body && document.body.classList.contains('game-page')) {
      document.body.style.height = Math.round(window.visualViewport.height) + 'px';
    }
  };
  const run = () => { syncHeight(); cb(); };
  if (typeof ResizeObserver !== 'undefined' && el) new ResizeObserver(run).observe(el);
  if (typeof window !== 'undefined') {
    window.addEventListener('resize', run);
    window.addEventListener('orientationchange', () => setTimeout(run, 120));
    window.addEventListener('load', run);
    if (window.visualViewport) window.visualViewport.addEventListener('resize', run);
  }
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run);
  setTimeout(run, 80);
}
