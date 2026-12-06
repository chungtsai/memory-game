// 共用：玩家名稱、闖關進度、排行榜（存在瀏覽器 localStorage）
const Store = (() => {
  const KEY = 'memory-games-v1';
  const load = () => {
    try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; }
  };
  let data = Object.assign({ player: '', progress: {}, boards: {} }, load());
  const save = () => localStorage.setItem(KEY, JSON.stringify(data));

  return {
    get player() { return data.player; },
    set player(name) { data.player = (name || '').trim().slice(0, 12); save(); },

    // progress[game][level] = 最佳星數
    stars(game, level) { return (data.progress[game] || {})[level] || 0; },
    setStars(game, level, stars) {
      data.progress[game] = data.progress[game] || {};
      if (stars > (data.progress[game][level] || 0)) { data.progress[game][level] = stars; save(); }
    },
    unlocked(game, level) { return level === 1 || this.stars(game, level - 1) > 0; },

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
