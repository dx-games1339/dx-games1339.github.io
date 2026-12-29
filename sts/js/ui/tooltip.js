/* The shared tooltip: one element on <body>, so one tooltip is open at a time.
   Mouse or pen over a trigger, or focus on it, opens it; a click, tap, Enter or Space pins it (again: closes it); Escape closes it;
   a press elsewhere or focus moving on closes a pinned one. It stays while the pointer is over it (unless passThrough), and it stays inside the window,
   above the trigger or under it. It holds text to read, nothing to press.

   STS.ui.tooltip.attach(trigger, content, opts) -> detach()   opts.beside: to the side of the trigger when there is room
                                                           opts.passThrough: until pinned the pointer goes through it, for a tooltip
                                                           that lies over other triggers; it closes when the pointer leaves the trigger
                                                           opts.action: pressing the trigger does something of its own, so it closes the tooltip instead of pinning it
                                                           trigger must be focusable (use a button); content: text, a node, or a function
                                                           returning either, called each time the tooltip opens
   STS.ui.tooltip.refresh(trigger)                         draws the content again if the tooltip of this trigger is open (live state)
   STS.ui.tooltip.pinnedOn(trigger)                        is the tooltip of this trigger open and pinned
   STS.ui.tooltip.hide() */
(function () {
  'use strict';
  const { h } = STS.ui;
  const OPEN_MS = 120, CLOSE_MS = 160, EDGE = 8, GAP = 6;                  // hover delay; a moment to move onto the tooltip; screen pixels
  const tip = h('div', { class: 'tip', role: 'tooltip', id: 'sts-tip' });
  tip.hidden = true;

  const contents = new WeakMap();                  // trigger -> content
  const sideways = new WeakSet();                  // triggers whose tooltip goes beside them
  const passing = new WeakSet();                   // triggers whose tooltip lets the pointer through
  let trigger = null, pinned = false, over = false, openTimer = 0, closeTimer = 0, frame = 0, placed = '';
  const gate = STS.createFrameGate();

  /** The part of the window that can be seen (smaller than the page when zoomed in, or with a phone keyboard up). */
  function view() {
    const v = window.visualViewport;
    return v ? { x: v.offsetLeft, y: v.offsetTop, w: v.width, h: v.height }
      : { x: 0, y: 0, w: document.documentElement.clientWidth, h: document.documentElement.clientHeight };
  }
  /** Is the trigger still to be seen: in the page, not hidden, not scrolled out of a box that clips it. */
  function visible(el) {
    if (!el.isConnected || !el.getClientRects().length) return false;
    const r = el.getBoundingClientRect();
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const s = getComputedStyle(p);
      if (s.overflowX === 'visible' && s.overflowY === 'visible') continue;
      const b = p.getBoundingClientRect();
      if (r.bottom <= b.top || r.top >= b.bottom || r.right <= b.left || r.left >= b.right) return false;
    }
    return true;
  }
  function place() {
    const v = view(), r = trigger.getBoundingClientRect();
    tip.style.maxHeight = '';
    tip.style.left = v.x + 'px'; tip.style.top = v.y + 'px';               // measured from the corner, so that no edge squeezes it
    const w = tip.offsetWidth, full = tip.offsetHeight;
    if (sideways.has(trigger)) {                                            // right, else left, level with the trigger's top
      const right = v.x + v.w - EDGE - r.right - GAP, left = r.left - GAP - v.x - EDGE;
      if (w <= Math.max(right, left) && full <= v.h - 2 * EDGE) {
        tip.style.left = (w <= right ? r.right + GAP : r.left - GAP - w) + 'px';
        tip.style.top = Math.max(v.y + EDGE, Math.min(r.top, v.y + v.h - EDGE - full)) + 'px';
        return;
      }
    }
    const above = r.top - v.y - GAP - EDGE, below = v.y + v.h - r.bottom - GAP - EDGE;
    const up = full <= above || (full > below && above >= below), room = Math.max(0, up ? above : below);
    const height = Math.min(full, room);
    if (full > room) tip.style.maxHeight = room + 'px';                    // it scrolls rather than cover what it describes
    tip.style.left = Math.max(v.x + EDGE, Math.min(r.left + r.width / 2 - w / 2, v.x + v.w - EDGE - w)) + 'px';
    tip.style.top = (up ? r.top - GAP - height : r.bottom + GAP) + 'px';
  }
  const stamp = () => { const v = view(), r = trigger.getBoundingClientRect(); return [r.left, r.top, r.width, r.height, v.x, v.y, v.w, v.h].join(); };
  // while open: follow the trigger (scrolling, resizing, the dock moving) and close when it is gone
  function follow(now) {
    frame = requestAnimationFrame(follow);
    if (!gate(now, STS.settings.get('maxFps'))) return;
    if (!visible(trigger)) { hide(); return; }
    const s = stamp();
    if (s !== placed) { placed = s; place(); }
  }
  function fill() {
    const c = contents.get(trigger), x = typeof c === 'function' ? c() : c;
    tip.replaceChildren(...[].concat(x));
  }

  function describe(el, on) {
    const ids = (el.getAttribute('aria-describedby') || '').split(' ').filter(id => id && id !== tip.id);
    if (on) ids.push(tip.id);
    if (ids.length) el.setAttribute('aria-describedby', ids.join(' ')); else el.removeAttribute('aria-describedby');
  }
  function clearTimers() { clearTimeout(openTimer); clearTimeout(closeTimer); }
  function show(el) {
    clearTimers();
    if (trigger === el) return;
    hide();
    if (!visible(el)) return;
    trigger = el;
    tip.classList.toggle('tip-pass', passing.has(el));
    if (!tip.isConnected) document.body.append(tip);
    fill();
    tip.hidden = false;
    tip.scrollTop = 0;
    describe(el, true);
    placed = stamp(); place();
    gate.reset(); frame = requestAnimationFrame(follow);
  }
  function hide() {
    clearTimers();
    cancelAnimationFrame(frame);
    if (trigger) describe(trigger, false);
    trigger = null; pinned = over = false;
    tip.hidden = true; tip.classList.remove('tip-pinned');
  }
  function pin(on) { pinned = on; tip.classList.toggle('tip-pinned', on); }
  /** Closes after a moment, unless pinned, under the pointer, or opened for a trigger that has the keyboard. */
  function closeSoon() {
    clearTimers();
    closeTimer = setTimeout(() => { if (!pinned && !over && trigger && !trigger.matches(':focus-visible')) hide(); }, CLOSE_MS);
  }

  function attach(el, content, opts) {
    contents.set(el, content);
    if (opts && opts.beside) sideways.add(el);
    if (opts && opts.passThrough) passing.add(el);
    const on = {
      pointerenter(e) {
        if (e.pointerType === 'touch') return;
        clearTimers();
        if (trigger === el) over = true;
        else if (!pinned) openTimer = setTimeout(() => { show(el); over = true; }, OPEN_MS);       // a pinned one is not replaced by passing over
      },
      pointerleave(e) {
        if (e.pointerType === 'touch') return;
        over = false;
        closeSoon();
      },
      focus() { show(el); },
      blur(e) {
        if (trigger !== el) return;
        const next = e.relatedTarget;
        if (next && !tip.contains(next)) hide();                    // focus moved on (Tab)
        else if (!next && !pinned && !over) closeSoon();
      },
      click() {
        if (opts && opts.action) { hide(); return; }
        if (trigger === el && pinned) { hide(); return; }
        show(el);
        if (trigger === el) pin(true);
      }
    };
    for (const [type, fn] of Object.entries(on)) el.addEventListener(type, fn);
    return () => {
      if (trigger === el) hide(); else clearTimeout(openTimer);
      contents.delete(el);
      for (const [type, fn] of Object.entries(on)) el.removeEventListener(type, fn);
    };
  }

  tip.addEventListener('pointerenter', e => { if (e.pointerType !== 'touch') { over = true; clearTimers(); } });
  tip.addEventListener('pointerleave', e => { if (e.pointerType !== 'touch') { over = false; closeSoon(); } });
  // on window and capturing: ahead of the screen's own Escape handlers, so that one press closes the tooltip and nothing else
  window.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    clearTimeout(openTimer);
    if (!trigger) return;
    e.preventDefault(); e.stopPropagation();
    hide();
  }, true);
  window.addEventListener('pointerdown', e => { if (trigger && !tip.contains(e.target) && !trigger.contains(e.target)) hide(); }, true);
  window.addEventListener('hashchange', hide);

  STS.ui.tooltip = { attach, hide, pinnedOn: el => pinned && trigger === el, refresh(el) { if (trigger && trigger === el) { fill(); place(); } } };
})();
