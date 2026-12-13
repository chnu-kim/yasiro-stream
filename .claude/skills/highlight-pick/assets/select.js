// build_page.py --select: 후보를 골라 아티팩트 db(choices/<GAMES[n].doc>)에 저장한다. GAMES는 build_page.py가 앞에 넣는다.
(async () => {
  const note = document.getElementById('selnote');
  const say = (t) => { note.textContent = t; };
  const total = Object.keys(GAMES).length;
  let db = null;
  try { db = window.claude && window.claude.use ? await window.claude.use('db') : null; } catch (_) { db = null; }
  if (!db) { say('여기서는 고를 수 없어요. claude.ai에서 이 페이지를 열면 버튼이 보여요.'); return; }

  const byDoc = {};
  for (const n of Object.keys(GAMES)) byDoc[GAMES[n].doc] = n;
  const state = {};            // n -> 저장된 문서
  const queue = {};            // n -> 마지막 쓰기 promise (문서마다 한 번에 하나)
  let readOnly = false;
  const q = (sel) => Array.from(document.querySelectorAll(sel));

  function render() {
    let done = 0;
    for (const n of Object.keys(GAMES)) {
      const s = state[n];
      const pick = s && typeof s.pick === 'number' ? s.pick : null;
      if (pick !== null) done++;
      const redo = pick === -1;
      q(`article.cand[data-g="${n}"]`).forEach((a) => a.classList.toggle('chosen', pick !== null && pick > 0 && String(pick) === a.dataset.c));
      q(`button.pick[data-g="${n}"]`).forEach((b) => {
        const on = pick !== null && String(pick) === b.dataset.c;
        b.textContent = on ? '✓ 골랐어요' : '이걸로';
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      const skip = document.querySelector(`button.skip[data-g="${n}"]`);
      const rb = document.querySelector(`button.redo[data-g="${n}"]`);
      if (rb) { rb.textContent = redo ? '✓ 다시 골라 달라고 했어요 (되돌리기)' : '마음에 드는 게 없어요 · 다시 골라 줘'; rb.setAttribute('aria-pressed', redo ? 'true' : 'false'); }
      const rl = document.querySelector(`label.reason[data-g="${n}"]`);
      if (rl) rl.hidden = !redo;
      const rt = document.querySelector(`label.reason textarea[data-g="${n}"]`);
      if (rt && document.activeElement !== rt) rt.value = (s && s.reason) || '';
      if (skip) { skip.textContent = pick === 0 ? '✓ 뺐어요 (되돌리기)' : '이 게임 빼기'; skip.setAttribute('aria-pressed', pick === 0 ? 'true' : 'false'); }
      const chip = document.querySelector(`[data-st="${n}"]`);
      if (chip) {
        chip.className = 'chip ' + (pick === null || redo ? 'warn' : pick === 0 ? '' : 'good');
        chip.textContent = pick === null ? '고르는 중' : redo ? '다시 고르기' : pick === 0 ? '뺌' : `${pick}위 ${GAMES[n].starts[pick - 1]}`;
      }
      const memo = document.querySelector(`.memo input[data-g="${n}"]`);
      if (memo && document.activeElement !== memo) memo.value = (s && s.note) || '';
    }
    if (readOnly) say(`고른 값 ${done}/${total}개. 이 페이지 주인만 고를 수 있어요.`);
    else say(done === total
      ? `${total}개 모두 골랐어요. 대화창에 "골랐어"라고 알려 주시면 반영할게요.`
      : `${done}/${total}개 골랐어요. 고른 값은 바로 저장돼요. 다른 시각은 메모 칸에, 마음에 드는 후보가 없으면 '다시 골라 줘'와 이유를 적어 주세요.`);
  }

  function write(n, patch) {
    if (readOnly) return;
    const g = GAMES[n];
    const prev = state[n] || {};
    const next = { gameId: g.gameId, videoId: g.videoId, name: g.name,
      pick: 'pick' in patch ? patch.pick : (typeof prev.pick === 'number' ? prev.pick : null),
      note: 'note' in patch ? patch.note : (prev.note || ''),
      reason: 'reason' in patch ? patch.reason : (prev.reason || ''), at: new Date().toISOString() };
    next.start = typeof next.pick === 'number' && next.pick > 0 ? g.starts[next.pick - 1] : null;
    state[n] = next; render();
    const ref = db.collection('choices').doc(g.doc);
    const empty = next.pick === null && !next.note && !next.reason;
    queue[n] = (queue[n] || Promise.resolve()).then(() => (empty ? ref.delete() : ref.set(next))).catch((err) => {
      if (err && err.code === 'invalid_argument') { readOnly = true; q('button.pick, button.skip, button.redo, .memo input, .memo textarea').forEach((el) => { el.disabled = true; }); }
      say('저장하지 못했어요' + (err && err.code ? ` (${err.code})` : '') + '. 잠시 뒤 다시 눌러 주세요.');
    });
  }

  q('button.pick').forEach((b) => b.addEventListener('click', () => {
    const n = b.dataset.g, c = Number(b.dataset.c);
    write(n, { pick: state[n] && state[n].pick === c ? null : c });
  }));
  q('button.skip').forEach((b) => b.addEventListener('click', () => {
    const n = b.dataset.g;
    write(n, { pick: state[n] && state[n].pick === 0 ? null : 0 });
  }));
  q('button.redo').forEach((b) => b.addEventListener('click', () => {
    const n = b.dataset.g;
    const on = state[n] && state[n].pick === -1;
    write(n, { pick: on ? null : -1 });
    if (!on) { const t = document.querySelector(`label.reason textarea[data-g="${n}"]`); if (t) setTimeout(() => t.focus(), 0); }
  }));
  q('.memo textarea').forEach((inp) => inp.addEventListener('change', () => {
    const v = inp.value.trim();
    if (v !== ((state[inp.dataset.g] || {}).reason || '')) write(inp.dataset.g, { reason: v });
  }));
  q('.memo input').forEach((inp) => inp.addEventListener('change', () => {
    const v = inp.value.trim();
    if (v !== ((state[inp.dataset.g] || {}).note || '')) write(inp.dataset.g, { note: v });
  }));

  const timer = setTimeout(() => say('저장소에 아직 닿지 않았어요. 잠시 뒤에도 그대로면 대화창에 알려 주세요.'), 10000);
  db.collection('choices').onSnapshot((snap) => {
    for (const d of snap.docs) {
      const n = byDoc[d.id];
      if (n) state[n] = d.data();
    }
    for (const ch of snap.docChanges()) {
      const n = byDoc[ch.doc.id];
      if (n && ch.type === 'removed') delete state[n];
    }
    if (!snap.metadata.fromCache) clearTimeout(timer);
    q('button.pick, .selbar').forEach((el) => { el.hidden = false; });
    render();
  }, (err) => { clearTimeout(timer); say('고른 값을 불러오지 못했어요' + (err && err.code ? ` (${err.code})` : '') + '.'); });
})();
