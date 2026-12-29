/* Constructor, Roles tab. STS.ui.roleBuilder(body, saved): saved.doc is the draft and survives leaving the tab. */
(function () {
  'use strict';
  const { h } = STS.ui;
  STS.ui.roleBuilder = function (body, saved) {
    const L = STS.mind.library, D = STS.mind.draft, open = new Set();
    const msg = h('p', { class: 'ctor-msg', role: 'status' }), main = h('div');
    const say = (t, bad) => { msg.textContent = t; msg.className = bad ? 'ctor-msg bad' : 'ctor-msg'; };
    const btn = (label, onclick) => h('button', { type: 'button', class: 'btn btn-sm', onclick }, label);
    const select = (label, pairs) => h('select', { 'aria-label': label }, pairs.map(([v, t]) => h('option', { value: v }, t)));
    const show = doc => { saved.doc = D.share(doc); open.clear(); say(''); draw(); };

    function check(note) {
      const r = L.parse(JSON.stringify(saved.doc));
      say((typeof note === 'string' && note ? note + ' ' : '') + (r.ok ? 'The role is valid.' : r.errors.slice(0, 5).join('; ')), !r.ok);
    }
    /** Redraw, keeping the keyboard where it was. */
    function redraw() {
      const at = document.activeElement && document.activeElement.dataset.k, top = window.scrollY;
      draw();
      const el = at && main.querySelector('[data-k="' + at + '"]');
      if (el) el.focus({ preventScroll: true });
      window.scrollTo(window.scrollX, top);
    }
    const fields = node => D.numbers(node).map(n => {
      const i = h('input', { type: 'number', step: 'any', value: n.obj[n.key], onchange: () => {
        if (i.value === '') { i.value = n.obj[n.key]; return; }
        n.obj[n.key] = Number(i.value); check(); } });
      return h('label', { class: 'rb-number' }, h('span', null, n.label), i);
    });
    function section(id, title, ...kids) {
      const d = h('details', { class: 'rb-section', ontoggle: () => d.open ? open.add(id) : open.delete(id) }, h('summary', { 'data-k': id }, title), ...kids);
      d.open = open.has(id);
      return d;
    }
    const edit = fn => { fn(); redraw(); check(); };
    const env = () => ({ doc: saved.doc, open, redraw, check });
    function taskNode(g, id) {
      const doc = saved.doc, t = doc.tasks[id], a = STS.mind.describe('planners', t.action.type);
      const others = D.sharedWith(doc, id), owner = (doc.actionOwners || {})[id] || id;
      const samples = t.action.samples;
      return section(g + '/' + id, 'Task: ' + (t.name || id),
        a ? h('p', { class: 'rb-note' }, 'Plan: ' + a.label + '.') : null,
        samples && typeof samples === 'object' ? h('p', { class: 'rb-note' }, 'The number of sample points comes from: ' + STS.ui.describeName('inputs', samples.input)) : null,
        h('div', { class: 'rb-grid' }, fields(t)),
        STS.ui.factorList(env(), D.taskList(doc, id), 't/' + id, 'When to do this task'),
        others.length && D.actionLists(doc, id).length ? h('p', { class: 'rb-note' }, 'The plan is shared with ' + others.map(o => doc.tasks[o].name).join(', ') + '. A change below applies to all of them.') : null,
        D.actionLists(doc, id).map(l => STS.ui.factorList(env(), l, 'a/' + id + '/' + l.field,
          { pointFactors: 'Where to go: how each sampled point is scored', candidateFactors: 'What to choose: how each candidate is scored' }[l.field], 'a/' + owner + '/' + l.field)),
        h('button', { type: 'button', class: 'btn btn-sm btn-danger', onclick: () => edit(() => D.removeTask(saved.doc, g, id)) }, 'Remove task'));
    }

    function draw() {
      const doc = saved.doc, data = L.data();
      main.textContent = '';
      if (!doc) return;
      const name = h('input', { value: doc.role.name, maxLength: 60, onchange: () => { doc.role.name = name.value; check(); } });
      const donors = Object.values(data.roles).flatMap(r => (data.roleGoals[r.id] || [])
        .filter(g => data.goals[g]).map(g => [r.id + ' ' + g, r.name + ': ' + (data.goals[g].name || g)]));
      const goal = select('Goal to add', donors);
      main.append(h('label', { class: 'ctor-row' }, 'Name ', name),
        section('settings', 'Role settings', h('div', { class: 'rb-grid' }, fields(doc.settings), fields(doc.defaults || {}))),
        ...doc.role.goals.map(g => section(g, 'Goal: ' + (doc.goals[g].name || g),
          STS.ui.factorList(env(), D.goalList(doc, g), 'g/' + g, 'How much the craft wants this goal'),
          ...doc.goals[g].tasks.map(t => taskNode(g, t)),
          btn('Remove goal', () => edit(() => D.removeGoal(doc, g))))),
        h('div', { class: 'ctor-row' }, goal, btn('Add goal', () => {
          try {
            const [r, g] = goal.value.split(' ');
            if (D.addGoal(doc, r, g)) { draw(); check(); } else say('The role already has that goal.', true);
          } catch (e) { say(e.message, true); }
        })),
        h('div', { class: 'ctor-row' }, btn('Save to game', () => {
          const r = L.add(doc, { replace: true });
          say(r.ok ? 'Saved. Choose it in a role list. Download it to keep it after a reload.' : r.errors.slice(0, 5).join('; '), !r.ok);
          if (r.ok) listRoles();
        }), btn('Download JSON', () => {
          const url = URL.createObjectURL(new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' }));
          h('a', { href: url, download: doc.role.id + '.json' }).click();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
        })));
    }
    const from = h('select', { 'aria-label': 'Role to start from' });
    function listRoles() {
      from.textContent = '';
      from.append(...Object.values(L.data().roles).filter(r => STS.mind.roleStatus(r.id).ready)
        .map(r => h('option', { value: r.id }, r.name)));
    }
    const newName = h('input', { placeholder: 'New role name', maxLength: 60, 'aria-label': 'New role name' });
    const file = h('input', { type: 'file', accept: '.json', hidden: true, onchange: async () => {
      const f = file.files[0]; file.value = '';
      if (!f) return;
      if (f.size > L.MAX_BYTES) return say('The file is too large.', true);
      const r = L.parse(await f.text());
      if (r.ok) show(r.doc); else say(r.error, true);
    } });
    listRoles();
    const page = h('div', { class: 'rb' }, h('div', { class: 'ctor-row' }, from, newName, btn('Copy role', () => {
      const n = newName.value.trim(), id = n.replace(/[^a-z0-9]+(.)?/gi, (m, c) => c ? c.toUpperCase() : '').replace(/^./, c => c.toLowerCase());
      if (!/^[a-z]/i.test(id) || L.data().roles[id]) return say('Enter a new name that starts with a letter.', true);
      show(L.copy(from.value, id, n));
    }), btn('Open saved', () => { const d = L.get(from.value); if (d) show(d); else say('Only roles you added can be opened. Copy this one.', true); }),
      btn('Load JSON', () => file.click()), file), msg, main);
    body.append(page);
    if (saved.doc) D.share(saved.doc);
    draw();
    return () => {};
  };
})();
