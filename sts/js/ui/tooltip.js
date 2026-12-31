/* The shared tooltip: one element on <body>, so one tooltip is open at a time.
   Mouse or pen over a trigger, or focus on it, opens it; a click, tap, Enter or Space pins it (again: closes it); Escape closes it;
   a press elsewhere or focus moving on closes a pinned one. It stays while the pointer is over it (unless passThrough), and it stays inside the window,
   above the trigger or under it. It holds text to read, nothing to press, unless opts.interactive.

   An interactive tooltip can hold buttons. It is a dialog (not modal) with a Close button. Hover keeps it open as above; a click, tap,
   Enter or Space on the trigger, or a press inside it, freezes it. Enter and Space also move focus into it; Tab enters a frozen one from
   its trigger and leaves it again. Escape and Close give focus back to the trigger. refresh() keeps focus on the control with the same
   data-key, and the scroll position; a node the content
   function returns again is not taken out of the page.

   STS.ui.tooltip.attach(trigger, content, opts) -> detach()   opts.beside: to the side of the trigger when there is room
                                                           opts.passThrough: until pinned the pointer goes through it, for a tooltip
                                                           that lies over other triggers; it closes when the pointer leaves the trigger
                                                           opts.interactive: see above (not with passThrough or action)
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
  const active = new WeakSet();                    // triggers with an interactive tooltip
  const CONTROLS = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';
  const shut = h('button', { type: 'button', class: 'tip-close', 'aria-label': 'Close', onclick: () => dismiss() }, '\u00d7');
  let returning = false;                           // focus is being given back to a trigger: that must not open it again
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
    if (!active.has(trigger)) { tip.replaceChildren(...[].concat(x)); return; }
    const focused = tip.contains(document.activeElement) ? document.activeElement : null, key = focused && focused.dataset.key, top = tip.scrollTop;
    // a node that is handed over again stays where it is, so that the pointer and focus in it are not disturbed
    const next = [shut, ...[].concat(x)].map(n => typeof n === 'string' ? document.createTextNode(n) : n);
    for (const node of [...tip.childNodes]) if (!next.includes(node)) node.remove();
    next.forEach((node, i) => { if (tip.childNodes[i] !== node) tip.insertBefore(node, tip.childNodes[i] || null); });
    tip.scrollTop = top;
    if (focused && document.activeElement !== focused) ((key && tip.querySelector('[data-key="' + CSS.escape(key) + '"]')) || shut).focus({ preventScroll: true });
    const title = tip.querySelector('b');
    tip.setAttribute('aria-label', title ? title.textContent : 'Details');
  }
  const controls = () => [...tip.querySelectorAll(CONTROLS)];
  const focusIn = () => (controls().find(x => x !== shut) || shut).focus({ preventScroll: true });
  function giveBack(el) {
    returning = true;
    el.focus({ preventScroll: true });
    returning = false;
  }
  /** Closed by the player from inside (Close, Escape): focus that was in it goes back to the trigger. */
  function dismiss() {
    const el = trigger, inside = tip.contains(document.activeElement);
    hide();
    if (el && inside && el.isConnected) giveBack(el);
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
    tip.classList.toggle('tip-active', active.has(el));
    tip.setAttribute('role', active.has(el) ? 'dialog' : 'tooltip');
    tip.removeAttribute('aria-label');
    if (!tip.isConnected) document.body.append(tip);
    fill();
    tip.hidden = false;
    tip.scrollTop = 0;
    if (active.has(el)) el.setAttribute('aria-expanded', 'true'); else describe(el, true);
    placed = stamp(); place();
    gate.reset(); frame = requestAnimationFrame(follow);
  }
  function hide() {
    clearTimers();
    cancelAnimationFrame(frame);
    if (trigger && active.has(trigger)) trigger.setAttribute('aria-expanded', 'false'); else if (trigger) describe(trigger, false);
    trigger = null; pinned = over = false;
    tip.hidden = true; tip.classList.remove('tip-pinned');
  }
  function pin(on) { pinned = on; tip.classList.toggle('tip-pinned', on); }
  /** Closes after a moment, unless pinned, under the pointer, or opened for a trigger that has the keyboard. */
  function closeSoon() {
    clearTimers();
    closeTimer = setTimeout(() => { if (!pinned && !over && trigger && !trigger.matches(':focus-visible') && !tip.contains(document.activeElement)) hide(); }, CLOSE_MS);
  }

  function attach(el, content, opts) {
    contents.set(el, content);
    if (opts && opts.beside) sideways.add(el);
    if (opts && opts.passThrough) passing.add(el);
    if (opts && opts.interactive) { active.add(el); el.setAttribute('aria-haspopup', 'dialog'); el.setAttribute('aria-expanded', 'false'); }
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
      focus() { if (!returning) show(el); },
      blur(e) {
        if (trigger !== el) return;
        const next = e.relatedTarget;
        if (next && !tip.contains(next)) hide();                    // focus moved on (Tab)
        else if (!next && !pinned && !over) closeSoon();
      },
      click(e) {
        if (opts && opts.action) { hide(); return; }
        if (trigger === el && pinned) { hide(); return; }
        show(el);
        if (trigger !== el) return;
        pin(true);
        if (active.has(el) && e.detail === 0) focusIn();                // pressed by key
      },
      keydown(e) {
        if (!active.has(el) || e.target !== el) return;                 // a button inside the trigger keeps its own keys
        if (e.key === 'Tab' && !e.shiftKey && trigger === el && pinned) { e.preventDefault(); controls()[0].focus(); }
        else if ((e.key === 'Enter' || e.key === ' ') && el.tagName !== 'BUTTON') { e.preventDefault(); el.click(); }
      }
    };
    for (const [type, fn] of Object.entries(on)) el.addEventListener(type, fn);
    return () => {
      if (trigger === el) hide(); else clearTimeout(openTimer);
      contents.delete(el);
      if (active.delete(el)) { el.removeAttribute('aria-haspopup'); el.removeAttribute('aria-expanded'); }
      for (const [type, fn] of Object.entries(on)) el.removeEventListener(type, fn);
    };
  }

  tip.addEventListener('pointerenter', e => { if (e.pointerType !== 'touch') { over = true; clearTimers(); } });
  tip.addEventListener('pointerleave', e => { if (e.pointerType !== 'touch') { over = false; closeSoon(); } });
  const interactive = () => !!trigger && active.has(trigger);
  tip.addEventListener('pointerdown', () => { if (interactive()) pin(true); });
  tip.addEventListener('focusout', e => {
    const next = e.relatedTarget;
    if (interactive() && next && next !== trigger && !tip.contains(next)) hide();
  });
  tip.addEventListener('keydown', e => {
    if (e.key !== 'Tab' || !interactive()) return;
    const list = controls(), at = list.indexOf(document.activeElement);
    // the tooltip lies at the end of the page, so leaving it goes by way of its trigger; forwards, the browser then moves on from there
    if (e.shiftKey && at === 0) { e.preventDefault(); giveBack(trigger); }
    else if (!e.shiftKey && at === list.length - 1) giveBack(trigger);
  });
  // on window and capturing: ahead of the screen's own Escape handlers, so that one press closes the tooltip and nothing else
  window.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    clearTimeout(openTimer);
    if (!trigger) return;
    e.preventDefault(); e.stopPropagation();
    dismiss();
  }, true);
  window.addEventListener('pointerdown', e => { if (trigger && !tip.contains(e.target) && !trigger.contains(e.target)) hide(); }, true);
  window.addEventListener('hashchange', hide);

  STS.ui.tooltip = { attach, hide, pinnedOn: el => pinned && trigger === el, refresh(el) {
    if (!trigger || trigger !== el) return;
    const top = tip.scrollTop;                                     // place() lifts the height limit for a moment
    fill(); place(); tip.scrollTop = top;
  } };
})();
