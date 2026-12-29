/* Decision explanations on the combat screen: the popup of a sample point or candidate on the map (hover previews, a click or
   tap freezes it, Escape or its close button releases it), the ranked lists of the Mind block, and the "why" popover of a factor line.
   All text and numbers come from sim/mind/describe.js; this file only builds DOM. It reads the world and never changes it. */
(function () {
  'use strict';
  const { h } = STS.ui;
  const SVG = 'http://www.w3.org/2000/svg';
  const TOP = 5, NARROW = 700, EDGE = 6, HIDE_MS = 160;                   // list length; screen pixels; a moment to move onto the popover
  const num = v => String(Math.round(v * 100) / 100 || 0);
  const signed = v => (v > 0 ? '+' : '') + v.toFixed(2);
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const clock = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');

  const tone = v => v > 0 ? 'ex-pos' : v < 0 ? 'ex-neg' : '';
  const cat = id => id ? ' cat cat-' + id : '';
  const square = id => h('i', { class: 'catsq' + cat(id), title: id ? STS.mind.categoryName(id) : null, 'aria-hidden': 'true' });
  /** Label with its muted extras, and the signed, coloured value. */
  function parts(row) {
    const l = row.line;
    if (!l) return [h('span', null, row.label), h('span', { class: row.na ? 'ex-dim' : tone(parseFloat(row.value)) }, row.value)];
    const extra = [l.objectId != null && !String(l.label).includes(l.objectId) ? l.objectId + (l.dist != null ? ', ' + Math.round(l.dist) + ' u' : '') : '',
      typeof l.metric === 'number' ? '(' + l.metric.toFixed(3) + ')' : '', l.note ? '[' + l.note + ']' : ''].filter(Boolean).join(' ');
    return [h('span', null, l.label, extra ? h('span', { class: 'ex-dim' }, ' ' + extra) : null),
      h('span', { class: row.na ? 'ex-dim' : tone(l.value) }, row.na ? 'n/a' : signed(l.value))];
  }
  function svg(tag, attrs, ...children) {
    const el = document.createElementNS(SVG, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    el.append(...children);
    return el;
  }
  /** The curve of a factor, with the input of this decision marked. */
  function curveGraph(c) {
    const W = 260, H = 96, M = 8, FOOT = 14, p = c.points;
    const xs = p.map(q => q[0]).concat(c.x), ys = p.map(q => q[1]).concat(0);
    const pad = (Math.max(...xs) - Math.min(...xs)) * 0.06 || 1, x0 = Math.min(...xs) - pad, x1 = Math.max(...xs) + pad, y0 = Math.min(...ys), y1 = Math.max(...ys);
    const sx = v => (M + (W - 2 * M) * (v - x0) / (x1 - x0)).toFixed(1), sy = v => (M + (H - 2 * M - FOOT) * (y1 - v) / (y1 - y0 || 1)).toFixed(1);
    const line = [[x0, p[0][1]]].concat(p, [[x1, p[p.length - 1][1]]]).map(q => sx(q[0]) + ',' + sy(q[1])).join(' ');
    return svg('svg', { viewBox: '0 0 ' + W + ' ' + H, class: 'ex-curve', role: 'img', 'aria-label': 'Curve of this factor: input ' + num(c.x) + ' gives ' + num(c.y) },
      svg('line', { class: 'ex-axis', x1: M, x2: W - M, y1: sy(0), y2: sy(0) }),
      svg('line', { class: 'ex-mark', x1: sx(c.x), x2: sx(c.x), y1: M, y2: H - FOOT }),
      svg('polyline', { points: line }),
      ...p.map(q => svg('circle', { cx: sx(q[0]), cy: sy(q[1]), r: 2 })),
      svg('circle', { class: 'ex-here', cx: sx(c.x), cy: sy(c.y), r: 4 }),
      svg('text', { x: M, y: H - 2 }, num(p[0][0])),
      svg('text', { x: W - M, y: H - 2, 'text-anchor': 'end' }, num(p[p.length - 1][0])));
  }

  /** current() -> { world, craftId, trace (the shown one, or null), historical, on }. The factor lines and lists work at once; attach(bf, overlays) adds the
      map popup, once there is a renderer (bf) and overlays with hit(). Without a picture it is never called.
      Returns { attach, factorList, lists, showDecision, hideDecision, click, update, marks, release, reset, dispose }. */
  STS.ui.createExplain = function (stage, current) {
    let bf = null, overlays = null;
    const popup = h('div', { class: 'poi-pop', role: 'dialog', 'aria-label': 'Factors of a map object' });
    const why = h('div', { class: 'why-pop', role: 'tooltip', id: 'why-pop' });
    popup.hidden = why.hidden = true;
    const past = h('div', { class: 'why-pop dec-pop', role: 'tooltip', id: 'dec-pop' });
    past.hidden = true;
    stage.append(popup, why, past);

    // ---------- the "why" popover ----------
    let whyFor = null, hideTimer = 0;
    function hideWhy() {
      clearTimeout(hideTimer);
      if (whyFor) whyFor.removeAttribute('aria-describedby');
      whyFor = null; why.hidden = true;
    }
    const keepWhy = () => clearTimeout(hideTimer);
    const leaveWhy = () => { clearTimeout(hideTimer); hideTimer = setTimeout(hideWhy, HIDE_MS); };
    function showWhy(btn, row) {
      keepWhy();
      if (whyFor === btn) return;
      hideWhy();
      const e = STS.mind.explain(row.line);
      why.replaceChildren(...[h('div', { class: 'ex-title' }, h('span', null, row.label), h('span', { class: tone(parseFloat(row.value)) }, row.value)),
        h('div', { class: 'ex-dim' }, e.rule), h('div', null, e.here),
        e.list ? h('ul', { class: 'ex-lines' }, e.list.map(x => h('li', null, h('div', { class: 'ex-line' + (x.best ? ' ex-best' : '') }, h('span', null, x.label), h('span', { class: tone(parseFloat(x.value)) }, x.value))))) : null,
        e.curve ? curveGraph(e.curve) : null,
        row.key ? h('div', { class: 'ex-dim ex-key' }, 'Setting: ' + row.key) : null].filter(Boolean));
      whyFor = btn;
      btn.setAttribute('aria-describedby', 'why-pop');
      why.hidden = false;
      why.scrollTop = 0;
      placeWhy();
    }
    const placeWhy = () => beside(why, whyFor);
    function beside(why, btn) {
      // beside the panel it belongs to; on a narrow screen under or over the line
      const s = stage.getBoundingClientRect(), r = btn.getBoundingClientRect(), box = (btn.closest('.poi-pop, .dec-pop, .obs') || btn).getBoundingClientRect();
      const w = why.offsetWidth, ht = why.offsetHeight;
      let left = [box.left - s.left - w - 8, box.right - s.left + 8].find(x => x >= EDGE && x + w <= s.width - EDGE), top = r.top - s.top - 8;
      if (left === undefined) {
        left = clamp(r.left - s.left, EDGE, Math.max(EDGE, s.width - w - EDGE));
        top = r.bottom - s.top + 4;
        if (top + ht > s.height - EDGE) top = r.top - s.top - ht - 4;
      }
      why.style.left = left + 'px'; why.style.top = clamp(top, EDGE, Math.max(EDGE, s.height - ht - EDGE)) + 'px';
    }
    // ---------- the popup of a stored decision: hover previews, a click freezes it ----------
    let decFor = null, decPinned = null;
    function hideDecision(force) {
      if (decPinned && force !== true) return;
      if (decFor) decFor.removeAttribute('aria-describedby');
      if (decPinned) hideWhy();
      decFor = decPinned = null; past.hidden = true; past.classList.remove('ex-frozen');
    }
    /** Why that decision won, beside its row. pinned: it stays open and its lines explain themselves. */
    function showDecision(btn, trace, pinned) {
      if (decPinned && !pinned) return;
      hideWhy(); hideDecision(true);
      const s = STS.mind.decisionSummary(trace);
      const block = (category, title, x, value, about) => h('div', { class: 'pp' + cat(category) },
        h('div', { class: 'ex-title' }, h('span', null, square(category), title + x.name), h('span', { class: tone(value) }, value.toFixed(2))),
        h('div', { class: 'ex-dim' }, about), factorList(x.lines, value, 'dec' + title, pinned));
      const close = pinned ? h('button', { type: 'button', class: 'btn btn-sm ex-close', 'aria-label': 'Close', onclick: () => hideDecision(true) }, '\u00d7') : null;
      past.replaceChildren(...[h('div', { class: 'ex-title' }, h('span', null, s.title, ' ', h('span', { class: 'ex-dim' }, '(' + trace.time.toFixed(1) + ' s)')), close),
        h('div', { class: 'ex-dim ex-hint' }, pinned ? 'Point at a factor to see how it was computed. Esc closes.' : 'Click the decision to keep this open and examine its factors.'),
        s.goal ? block(STS.mind.goalCategory(s.goalId), 'Goal chosen: ', s.goal, s.goal.total, 'Highest-scoring eligible goal' + (s.beaten.length ? '; beaten: ' + s.beaten.join(', ') : '') + '.') : null,
        s.task ? block(STS.mind.taskCategory(s.taskId), 'Task placed: ', s.task, s.task.score, 'Best-scoring task of that goal' + (s.others.length ? '; not chosen: ' + s.others.join(', ') : '') + '.')
          : h('div', { class: 'ex-dim' }, 'No task was placed.' + (s.others.length ? ' ' + s.others.join(', ') : ''))].filter(Boolean));
      decFor = btn; decPinned = pinned ? trace : null;
      past.classList.toggle('ex-frozen', !!pinned);
      btn.setAttribute('aria-describedby', 'dec-pop');
      past.hidden = false; past.scrollTop = 0;
      beside(past, btn);
    }
    const pinnedDecision = () => decPinned;
    why.addEventListener('pointerenter', keepWhy);
    why.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') leaveWhy(); });

    /** The factor lines of one score, with their total. rows are view model rows. With `ask` each line is a button that explains itself
        (key makes its data-k, so that focus survives a rebuild). keys: also name the setting under the line. */
    function factorList(rows, total, key, ask, keys) {
      const items = rows.map((row, i) => {
        const content = parts(row);
        let el;
        if (ask) {
          el = h('button', { type: 'button', class: 'ex-line ex-ask', 'data-k': key + '#' + i }, content);
          el.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') showWhy(el, row); });
          el.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') leaveWhy(); });
          el.addEventListener('focus', () => showWhy(el, row));
          el.addEventListener('click', () => { el.focus({ preventScroll: true }); showWhy(el, row); });   // a tap does not focus everywhere
          el.addEventListener('blur', leaveWhy);
        } else el = h('div', { class: 'ex-line' }, content);
        return h('li', null, el, keys && row.key ? h('div', { class: 'hint' }, row.key) : null);
      });
      if (!rows.length) items.push(h('li', { class: 'ex-dim' }, 'No factor applies.'));
      if (total !== null) items.push(h('li', { class: 'ex-total' }, h('div', { class: 'ex-line' }, h('span', null, 'Total'), h('span', { class: tone(total) }, signed(total)))));
      return h('ul', { class: 'ex-lines' }, items);
    }

    // ---------- the map popup ----------
    let frozen = null, hover = null, pointer = null, shown = null, rowMark = null, returnKey = null;
    function release() {
      if (!frozen) return;
      const inside = popup.contains(document.activeElement);
      frozen = null; hideWhy(); popup.hidden = true; shown = null;
      if (inside) {
        const back = returnKey && [...(stage.closest('.combat-body') || stage.parentNode || stage).querySelectorAll('[data-k]')].find(x => x.dataset.k === returnKey);
        (back || bf.canvas).focus({ preventScroll: true });
      }
      returnKey = null;
    }
    function freeze(key) {
      const c = current();
      if (!c.on || !STS.mind.pointDetails(c.trace, key)) return false;
      hideWhy();
      hideDecision(true);                                           // one frozen popup at a time
      frozen = { key, trace: c.trace, world: c.world, craftId: c.craftId };
      hover = null; shown = null; returnKey = null;
      return true;
    }
    function fill(x, d, pinned, latest) {
      const points = d.kind === 'points', title = points ? 'Point (' + d.pos.map(v => Math.round(v)).join(', ') + ')' : 'Target ' + d.id;
      const goalCat = d.goal ? STS.mind.goalCategory(d.goal.id) : '';
      const close = pinned ? h('button', { type: 'button', class: 'btn btn-sm ex-close', 'aria-label': 'Close', onclick: release }, '\u00d7') : null;
      popup.replaceChildren(...[h('div', { class: 'ex-title' }, h('span', null, title, ' ',
        h('span', { class: 'ex-dim' }, 'tick ' + d.tick + ', decided at ' + clock(d.time) + (x.trace === latest && !current().historical ? '' : ', an earlier decision'))), close),
      ...d.entries.map((e, i) => h('div', { class: 'pp' + cat(STS.mind.taskCategory(e.taskId)) },
        h('div', { class: 'ex-title' }, h('span', null, e.name + ' \u00b7 ' + e.id, e.best ? h('span', { class: 'tag win' }, 'best') : null), h('span', { class: tone(e.score) }, e.score.toFixed(2))),
        factorList(e.lines, e.total, 'pop' + i, pinned),
        pinned ? [h('div', { class: 'ex-dim' }, 'Task score (decides whether the task is placed)'), factorList(e.task.lines, e.task.score, 'popt' + i, true)] : null)),
      pinned && d.goal ? h('div', { class: 'pp' + cat(goalCat) }, h('div', { class: 'ex-dim' }, 'Goal score: ' + d.goal.name + ' (chosen goal)'), factorList(d.goal.lines, d.goal.total, 'popg', true)) : null,
      h('div', { class: 'ex-dim' }, pinned ? 'Point at or select a line to see how it was computed.' : 'Click or tap to keep this open.')].filter(Boolean));
      popup.classList.toggle('ex-frozen', pinned);
      popup.scrollTop = 0;
    }
    function place(pos) {
      const p = bf.screenOf(pos[0], pos[1]), w = stage.clientWidth, ht = stage.clientHeight, narrow = w <= NARROW;
      // on a phone it takes the room above or below the object, at most half the picture
      popup.style.maxHeight = narrow ? clamp(p ? (p.y < ht / 2 ? ht - p.y : p.y) - 24 : ht, Math.min(150, ht / 2), ht / 2) + 'px' : '';
      const pw = popup.offsetWidth, ph = popup.offsetHeight;
      let left = EDGE, top = EDGE;
      if (p && narrow) { left = p.x - pw / 2; top = p.y < ht / 2 ? p.y + 18 : p.y - 18 - ph; }
      else if (p) { left = p.x + 14; if (left + pw > w - EDGE) left = p.x - pw - 14; top = p.y - 20; }
      popup.style.left = clamp(left, EDGE, Math.max(EDGE, w - pw - EDGE)) + 'px';
      popup.style.top = clamp(top, EDGE, Math.max(EDGE, ht - ph - EDGE)) + 'px';
    }
    /** Called after every drawn frame, so that the popup follows pan and zoom. */
    function update() {
      const c = current();
      if (frozen && (!c.on || c.world !== frozen.world || c.craftId !== frozen.craftId)) release();
      if (decPinned && !past.hidden && decFor.isConnected) beside(past, decFor);
      const key = !frozen && c.on && pointer ? overlays.hit(pointer.x, pointer.y) : null;
      hover = key ? { key, trace: c.trace } : null;
      bf.canvas.classList.toggle('ex-over', !!(c.on && pointer && overlays.hit(pointer.x, pointer.y, false, true)));
      const x = frozen || hover, d = x && STS.mind.pointDetails(x.trace, x.key);
      if (!d) { popup.hidden = true; shown = null; }
      else {
        const stamp = [x.key, !!frozen, x.trace === c.trace].join();
        if (!shown || shown.stamp !== stamp || shown.trace !== x.trace) {
          const focus = popup.contains(document.activeElement) && document.activeElement.dataset.k;
          fill(x, d, !!frozen, c.trace);
          shown = { stamp, trace: x.trace };
          if (focus) { const el = [...popup.querySelectorAll('[data-k]')].find(n => n.dataset.k === focus); if (el) el.focus({ preventScroll: true }); }
        }
        popup.hidden = false;
        place(d.pos);
      }
      if (whyFor && (!whyFor.isConnected || !whyFor.getClientRects().length)) hideWhy();
      if (decFor && (!decFor.isConnected || !decFor.getClientRects().length)) hideDecision(true);
    }
    /** A click or tap on the map. true: used here, the renderer must not change the selection. */
    function click(at, touch) {
      const key = overlays.hit(at.x, at.y, touch, true);
      if (key && freeze(key)) return true;
      if (!frozen) return false;
      release();
      return !bf.pick(at.x, at.y);                      // on empty space only the popup goes; on a ship the ship is chosen too
    }
    /** Map positions to ring: the frozen popup's object and the list row pointed at. */
    const marks = () => {
      const d = frozen && STS.mind.pointDetails(frozen.trace, frozen.key);
      return [d && d.pos, rowMark].filter(Boolean);
    };

    const onMove = e => { if (e.pointerType !== 'touch') pointer = e.buttons ? null : { x: e.offsetX, y: e.offsetY }; };
    const onAway = () => { pointer = null; };
    function attach(renderer, drawn) {
      bf = renderer; overlays = drawn;
      bf.canvas.addEventListener('pointermove', onMove);
      bf.canvas.addEventListener('pointerdown', onAway);
      bf.canvas.addEventListener('pointerleave', onAway);
    }
    function onKey(e) {
      if (e.key !== 'Escape') return;
      if (!why.hidden) hideWhy();
      else if (!past.hidden) hideDecision(true);
      else if (frozen) release();
      else if (!popup.hidden) { pointer = null; popup.hidden = true; }
      else return;                                                  // nothing of ours is open: Escape deselects the craft as before
      e.preventDefault(); e.stopPropagation();
    }
    const onDown = e => { if (decPinned && bf && e.target === bf.canvas) hideDecision(true); if (whyFor && !why.contains(e.target) && !(e.target.closest && e.target.closest('.ex-ask'))) hideWhy(); };
    // a panel that scrolls takes a pointed-at explanation away; a focused line keeps it (focusing a line is what scrolls to it)
    const onScroll = e => {
      if (decFor && e.target !== past && e.target !== why) { if (decPinned || decFor === document.activeElement) beside(past, decFor); else hideDecision(); }
      if (e.target === why || !whyFor) return; if (whyFor === document.activeElement) placeWhy(); else hideWhy(); };
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('pointerdown', onDown, true);
    (stage.closest('.combat-body') || stage.parentNode || stage).addEventListener('scroll', onScroll, true);       // the panel is beside the stage

    // ---------- the ranked lists of the Mind block ----------
    const open = new Set(), all = new Set();                        // expanded items and lists shown in full, kept between decisions
    const KIND = { points: 'sample points', candidates: 'candidate targets', parts: 'candidate parts' };
    /** Fills `box` with the lists of the winning goal's tasks. */
    function lists(box, trace, opts) {
      rowMark = null;
      const blocks = !trace ? [] : STS.mind.describeTrace(trace).tasks.map(task => {
        const key = trace.tasks.find(t => t.goalId === trace.winnerGoalId && t.id + '|' + (t.groupId || '') === task.key).key;
        const r = STS.mind.ranked(trace, key, opts);
        if (!r.items.length && !r.excluded.length) return null;
        const full = all.has(key), rerender = focusKey => {
          lists(box, trace, opts);
          const el = [...box.querySelectorAll('[data-k]')].find(n => n.dataset.k === focusKey);
          if (el) el.focus({ preventScroll: true });
        };
        const rows = (full ? r.items : r.items.slice(0, TOP)).map(it => {
          const k = 'i:' + it.key, isOpen = open.has(it.key), point = () => { rowMark = it.pos; }, unpoint = () => { rowMark = null; };
          const row = h('button', { type: 'button', class: 'ex-line ex-row' + (it.best ? ' ex-best' : ''), 'data-k': k, 'aria-expanded': String(isOpen),
            onclick: () => { if (isOpen) open.delete(it.key); else open.add(it.key); rerender(k); } },
          h('span', null, (isOpen ? '\u25be ' : '\u25b8 ') + it.id, it.pos ? h('span', { class: 'ex-dim' }, ' (' + it.pos.map(v => Math.round(v)).join(', ') + ')') : null,
            it.best ? h('span', { class: 'tag win' }, 'best') : null),
          h('span', { class: tone(it.score) }, it.score.toFixed(2)));
          const li = h('li', null, row, isOpen ? h('div', { class: 'ex-open' },
            factorList(it.lines, it.total, k, true),
            bf && it.pos ? h('button', { type: 'button', class: 'btn btn-sm', 'data-k': 'm:' + it.key, onclick: () => {
              if (!freeze(it.key)) return;
              returnKey = 'm:' + it.key; update();
              const x = popup.querySelector('.ex-close'); if (x) x.focus({ preventScroll: true });
            } }, 'Show on map') : null) : null);
          li.addEventListener('pointerenter', point); li.addEventListener('pointerleave', unpoint);
          li.addEventListener('focusin', point); li.addEventListener('focusout', unpoint);
          return li;
        });
        const more = 'all:' + key;
        return h('div', { class: 'card' + cat(STS.mind.taskCategory(task.id)) }, h('h4', null, task.name + ' ', h('span', { class: 'ex-dim' }, KIND[r.kind] + ' (' + r.items.length + ')')),
          h('ul', { class: 'ex-lines' }, rows),
          r.excluded.length ? h('div', { class: 'ex-dim' }, 'Not looked at (already targeted or busy): ' + r.excluded.join(', ')) : null,
          r.items.length > TOP ? h('button', { type: 'button', class: 'btn btn-sm', 'data-k': more, onclick: () => { if (full) all.delete(key); else all.add(key); rerender(more); } },
            full ? 'Show top ' + TOP + ' only' : 'Show all ' + r.items.length) : null);
      }).filter(Boolean);
      box.replaceChildren(...(blocks.length ? blocks : [h('div', { class: 'ex-dim' }, 'No task evaluated sample points or candidates in this decision.')]));
    }

    function reset() { frozen = hover = pointer = shown = rowMark = returnKey = null; hideWhy(); hideDecision(true); popup.hidden = true; open.clear(); all.clear(); }
    function dispose() {
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('pointerdown', onDown, true);
      clearTimeout(hideTimer);
      popup.remove(); why.remove(); past.remove();
    }
    return { attach, factorList, lists, showDecision, hideDecision, pinnedDecision, click, update, marks, release, reset, dispose };
  };
})();
