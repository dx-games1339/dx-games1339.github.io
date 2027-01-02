/* The parts of Constructor > Projectiles that are laid out as in Scaling Arena.
   STS.ui.projectileRows: one setting per line, label | slider | number box. A label's explanation (the part of it in parentheses, and
   the longer texts of select options) is not printed: it is the label's tooltip.
     tip(label, text) -> a label that opens a tooltip      info(name, content) -> an "i" button with a tooltip
     row(row, id, get, set) -> { el, input, show }         row: as in STS.projectileFormat (no kind = a number); with a `note`,
                                                          the label is printed whole and the note is its tooltip
   STS.ui.phaseEditor({ get() -> the chosen projectile, save(projectile) -> saved? }) -> { el, show(fresh) }
   The five phases one below another, each a collapsible list of effects: add, remove, reorder, duplicate, and one row for every setting
   that does something in that phase (STS.projectileFormat.rowsFor). It holds no projectile of its own.
   Above the effects of each phase is its Group settings block (projectileFormat.GROUP_ROWS), with a reset.
   show(fresh) draws it again from get(); fresh: another projectile, so every effect is folded. */
(function () {
  'use strict';
  const { h } = STS.ui;

  function tip(text, content, cls) {
    const el = h('button', { type: 'button', class: cls || 'proj-tip' }, text);
    STS.ui.tooltip.attach(el, content);
    return el;
  }
  const info = (name, content) => {
    const el = tip('i', content, 'proj-info');
    el.setAttribute('aria-label', 'About ' + name);
    // inside a <summary> a press must not fold the section
    el.addEventListener('click', e => e.preventDefault());
    return el;
  };

  /** 'Start delay (0 = none)' -> ['Start delay', '0 = none']. */
  function split(label) {
    const notes = [];
    const name = label.replace(/\s*\(([^()]*(?:\([^()]*\))?[^()]*)\)/g, (m, note) => { notes.push(note); return ''; });
    return [name, notes.join('. ')];
  }

  function row(r, id, get, set) {
    const [name, note] = r.note ? [r.label, r.note] : split(r.label), unit = r.unit ? ' (' + r.unit + ')' : '';
    const explain = [note].concat((r.opts || []).filter(o => split(o[1])[1]).map(o => o[1])).filter(Boolean);
    const label = explain.length ? tip(name + unit, () => explain.map(text => h('p', null, text))) : h('label', { for: id }, name + unit);
    const aria = explain.length ? name + unit : null;
    let input, range = null, show;
    if (r.kind === 'select') {
      input = h('select', { id, class: 'proj-wide', 'aria-label': aria }, r.opts.map(([value, text]) => h('option', { value }, split(text)[0])));
      show = () => { input.value = get(); };
      input.addEventListener('change', () => { set(input.value); show(); });
    } else if (r.kind === 'check' || r.kind === 'color') {
      input = h('input', { type: r.kind === 'check' ? 'checkbox' : 'color', id, 'aria-label': aria });
      const key = r.kind === 'check' ? 'checked' : 'value';
      show = () => { input[key] = get(); };
      input.addEventListener('change', () => { set(input[key]); show(); });
    } else {
      input = h('input', { type: 'number', id, class: 'proj-num', step: r.step, 'aria-label': aria });
      range = h('input', { type: 'range', min: r.min, max: r.max, step: r.step, 'aria-label': name + unit + ', slider' });
      show = () => { input.value = range.value = get(); };
      const keep = text => {
        const n = parseFloat(text);
        // typed values may lie past the slider's ends; below the floor, the slider's lowest value is taken
        if (Number.isFinite(n)) set(STS.projectileFormat.allows(r, n) ? n : r.min);
        show();                                                    // what is shown is what is stored
      };
      range.addEventListener('input', () => { input.value = range.value; });
      range.addEventListener('change', () => keep(range.value));
      input.addEventListener('change', () => keep(input.value));
    }
    return { el: h('div', { class: 'proj-row' }, label, range, input), input, show: () => { if (get() !== undefined) show(); } };
  }

  STS.ui.projectileRows = { tip, info, row };

  const phaseOpen = {};                                            // survives leaving the tab, until reload
  const NOTES = {
    pre: 'Played at the muzzle. It starts this long before the shot (but not before the charge starts) and lasts this long; delays count from its start.',
    launch: 'Played at the muzzle when the shot leaves.',
    travel: 'Drawn while the shot flies. With a Laser beam core it is all laid along the beam at once, strongest at the muzzle; halos, particles and smoke of this phase are not drawn then (use Launch).',
    contact: 'Played where the shot gets into a hull or a rock. To see it, set Outcome (Fire tab) to Hull entry or Entry and exit.',
    exit: 'Played where the shot comes out. To see it, set Outcome (Fire tab) to Entry and exit.'
  };

  STS.ui.phaseEditor = ({ get, save }) => {
    const F = STS.projectileFormat;

    /** One set of adjustments for every effect of a phase. The effects' own rows keep showing their own values. */
    function groupBlock(phase, redraw) {
      const key = phase.key;
      const value = r => { const g = (get().groups || {})[key]; return g && g[r.key] !== undefined ? g[r.key] : r.def; };
      const rows = F.GROUP_ROWS.map(r => row(r, 'proj-g-' + key + '-' + r.key, () => value(r), v => {
        const p = get();
        p.groups = Object.assign({}, p.groups);
        p.groups[key] = Object.assign({}, p.groups[key], { [r.key]: v });
        save(p);
      }));
      const show = () => rows.forEach(c => c.show());
      const reset = h('button', { type: 'button', class: 'btn btn-sm', 'aria-label': 'Reset group settings of ' + phase.name, onclick: () => {
        const p = get();
        if (!p.groups || !p.groups[key]) return;
        delete p.groups[key];
        if (save(p)) show();
      } }, 'Reset group settings');
      const apply = h('button', { type: 'button', class: 'btn btn-sm', 'aria-label': 'Apply to effects: ' + phase.name, onclick: () => {
        const p = get();
        if (!p.groups || !p.groups[key]) return;
        if (save(F.bakeGroup(p, key))) redraw();
      } }, 'Apply to effects');
      const about = 'Adjusts every effect of this phase at once, on top of each effect\u2019s own settings, which stay as they are until you press Apply to effects: that writes the result into them and sets these back to neutral, with no way back. Damage marks keep their colour and size. Asteroid impacts change only after Apply to effects.';
      const el = h('details', { class: 'proj-effect', 'data-group': key, ontoggle: () => { phaseOpen['group-' + key] = el.open; } },
        h('summary', null, h('span', { class: 'proj-name' }, 'Group settings'), info('group settings', about)),
        h('div', { class: 'proj-rows' }, rows.map(c => c.el), h('div', { class: 'proj-actions' }, apply, reset)));
      el.open = !!phaseOpen['group-' + key];
      return { el, show };
    }

    function section(phase) {
      const key = phase.key;
      let open = new Set();                                        // the unfolded effects, by place
      const listOf = () => get().phases[key];
      function apply(op, i, arg) {
        const p = get();
        p.phases[key] = F.editPhase(p.phases[key], key, op, i, arg);
        return save(p);
      }

      function item(effect, i, list) {
        const name = F.TYPES[effect.type].name, label = (i + 1) + '. ' + name, [short, note] = split(name);
        const unused = (effect.type === 'heat' || effect.type === 'hole') && list.findIndex(e => e.type === effect.type) < i;
        const body = h('div', { class: 'proj-rows' });
        const fill = () => {
          if (body.childNodes.length) return;
          for (const r of F.rowsFor(effect.type, key)) {
            const c = row(r, 'proj-e-' + key + '-' + i + '-' + r.key, () => { const e = listOf()[i]; return e && e[r.key]; }, value => apply('set', i, { [r.key]: value }));
            c.show(); body.append(c.el);
          }
        };
        const act = (op, icon, text, disabled) => h('button', { type: 'button', class: 'proj-op' + (op === 'remove' ? ' proj-op-remove' : ''), 'data-op': op,
          'aria-label': text + ' ' + label, title: text, 'aria-disabled': String(!!disabled),
          onclick: e => { e.preventDefault(); e.stopPropagation(); if (!disabled) change(op, i); } }, icon);
        const about = [note, unused ? 'Not used: only the first of its kind counts.' : ''].filter(Boolean).join(' ');
        const el = h('details', { class: 'proj-effect' + (unused ? ' proj-unused' : ''), ontoggle: () => { if (el.open) { open.add(i); fill(); } else open.delete(i); } },
          h('summary', null, h('span', { class: 'proj-name' }, (i + 1) + '. ' + short), about ? info(label, about) : null,
            act('up', '\u2191', 'Move up', i === 0), act('down', '\u2193', 'Move down', i === list.length - 1),
            act('duplicate', '\u29c9', 'Duplicate', list.length >= F.MAX_EFFECTS), act('remove', '\u2715', 'Remove')),
          body);
        if (open.has(i)) { el.open = true; fill(); }
        return el;
      }

      /** A change of the list itself: keep the same effects unfolded and put the keyboard back where the effect went. */
      function change(op, i, type) {
        const before = listOf().length;
        const places = Array.from({ length: before }, (_, n) => open.has(n));
        if (!apply(op, i, type)) return;
        let at = i;
        if (op === 'add') { at = before; places.push(true); }
        else if (op === 'remove') { places.splice(i, 1); at = Math.min(i, before - 2); }
        else if (op === 'duplicate') { places.splice(i + 1, 0, places[i]); at = i + 1; }
        else { at = i + (op === 'up' ? -1 : 1); [places[i], places[at]] = [places[at], places[i]]; }
        open = new Set(places.map((is, n) => (is ? n : -1)).filter(n => n >= 0));
        draw();
        const target = effects.children[at];
        (target ? target.querySelector(op === 'add' || op === 'remove' ? 'summary' : '[data-op="' + op + '"]') : typeSelect).focus();
      }

      const groups = groupBlock(phase, () => draw());
      const count = h('span', { class: 'proj-count' });
      const effects = h('div', { class: 'proj-effects' });
      const types = F.typesFor(key);
      const typeSelect = h('select', { id: 'proj-add-' + key, 'aria-label': 'Effect to add to ' + phase.name },
        types.map(type => h('option', { value: type }, split(F.TYPES[type].name)[0])));
      const addButton = h('button', { type: 'button', class: 'btn btn-sm', 'aria-label': 'Add effect to ' + phase.name, onclick: () => {
        if (addButton.getAttribute('aria-disabled') !== 'true') change('add', 0, typeSelect.value);
      } }, 'Add');
      const about = () => {
        const list = listOf();
        let text = NOTES[key];
        if ((key === 'contact' || key === 'exit') && !list.some(e => e.type === 'hole')) text += ' Holes are the standard ones until a hole effect is added.';
        if (list.length >= F.MAX_EFFECTS) text += ' This phase is full (' + F.MAX_EFFECTS + ' effects).';
        return text;
      };

      const lead = key === 'pre' ? row(F.PROPERTIES.find(r => r.key === 'preLead'), 'proj-p-preLead', () => get().preLead, value => { const p = get(); p.preLead = value; save(p); }) : null;

      function draw() {
        const list = listOf();
        if (lead) lead.show();
        groups.show();
        count.textContent = '(' + list.length + ')';
        addButton.setAttribute('aria-disabled', String(list.length >= F.MAX_EFFECTS));
        effects.replaceChildren(...list.map(item));
      }

      const el = h('details', { class: 'proj-section', 'data-phase': key, ontoggle: () => { phaseOpen[key] = el.open; } },
        h('summary', null, h('span', { class: 'proj-name' }, phase.name), count, info(phase.name, about)),
        lead && lead.el, groups.el, effects, h('div', { class: 'proj-add' }, typeSelect, addButton));
      el.open = !!phaseOpen[key];
      return { el, show(fresh) { if (fresh) open = new Set(); draw(); } };
    }

    /** Below the phases: what the shot does to an asteroid. The fragment settings show only when it breaks them. */
    function impactSection() {
      const set = (key, value) => { const p = get(); p[key] = value; if (save(p)) show(); };
      const rows = F.ASTEROID.map(r => Object.assign({ key: r.key }, row(r, 'proj-a-' + r.key, () => get()[r.key], value => set(r.key, value))));
      const show = () => {
        const fragment = get().asteroidImpact === 'fragment';
        rows.forEach(c => { c.show(); c.el.hidden = c.key !== 'asteroidImpact' && !fragment; });
      };
      const el = h('details', { class: 'proj-section', 'data-phase': 'asteroid', ontoggle: () => { phaseOpen.asteroid = el.open; } },
        h('summary', null, h('span', { class: 'proj-name' }, 'Asteroid impact'),
          info('Asteroid impact', () => 'What the shot does to an asteroid it flies into. It changes the picture only, never a hit or damage. The shot itself flies on.')),
        h('div', { class: 'proj-rows' }, rows.map(c => c.el)));
      el.open = !!phaseOpen.asteroid;
      return { el, show };
    }

    const sections = F.PHASES.map(section).concat(impactSection());
    return { el: h('div', { class: 'proj-phases' }, sections.map(s => s.el)), show(fresh) { sections.forEach(s => s.show(fresh)); } };
  };
})();
