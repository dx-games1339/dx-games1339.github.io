/* Constructor, Roles tab: the factor editor. STS.ui.factorList(env, at, key, title, sync) draws one list of factors.
   key is the list's place on the screen; sync names the data, and differs only for an action drawn under several tasks.
   env: { doc, open (Set of open sections), redraw(), check() }; at: { list, have } (sim/role-draft.js); key: the list's stable address.
   Choosing from a list or adding and removing redraws; typing a number only updates the text, so a following click is not lost. */
(function () {
  'use strict';
  const { h } = STS.ui;
  const KIND_NAMES = {
    flat: 'Fixed score when true or false', curveOf: 'Curve over a number', valueFrom: 'The number is the score',
    perObject: 'Score for each one listed', countZero: 'Score when none are listed', curve: 'Curve over distance to each one',
    areaCurve: 'Curve over distance to marked areas', curveOfEach: 'Curve over a number, for each one', bestOf: 'Choose the best one listed'
  };
  const NEEDS = { point: 'a sample point', ship: 'a listed craft', part: 'a power part', group: 'a weapon group', groupTask: 'the group’s task', marker: 'a marker' };

  /** What a name means: its catalogue description, what it gives and what it reads. */
  function about(kind, id) {
    const e = STS.mind.describe(kind, id);
    if (!e) return '';
    const bits = [e.label + '.'];
    if (kind === 'inputs') bits.push(e.type === 'bool' ? 'True or false.' : 'A number.');
    if (e.needs.length) bits.push('Looks at ' + e.needs.map(n => NEEDS[n]).join(' and ') + '.');
    const reads = (e.settings || []).map(k => (STS.mind.data().roleParams.find(p => p.k === k) || { label: k }).label);
    if (reads.length) bits.push('Uses the role setting: ' + reads.join(', ') + '.');
    return bits.join(' ');
  }
  STS.ui.describeName = about;

  STS.ui.factorList = function factorList(env, at, key, title, sync = key) {
    const D = STS.mind.draft, doc = env.doc;
    const told = added => { env.redraw(); env.check(added && added.length ? 'Added the role setting it needs: ' + added.join(', ') + '.' : ''); };

    function row(f) {
      const id = key + '/' + f.id, same = sync + '/' + f.id, kind = STS.mind.factorKinds[f.kind], c = D.choices(at, f.kind, f.query);
      const name = h('strong', null, f.label), says = h('span', { class: 'rb-says' }, D.sentence(f));
      // a shared action is drawn under each of its tasks: the other copies follow what is typed here
      const changed = el => {
        for (const other of document.querySelectorAll('[data-s="' + el.dataset.s + '"]')) if (other !== el) other.value = el.value;
        for (const box of document.querySelectorAll('[data-f="' + same + '"]')) {
          box.querySelector('strong').textContent = f.label; box.querySelector('.rb-says').textContent = D.sentence(f);
        }
        env.check();
      };
      const tag = field => ({ 'data-k': id + ':' + field, 'data-s': same + ':' + field });
      const wrap = (label, control, note) => h('div', { class: 'rb-field' }, h('label', null, h('span', null, label), control), note ? h('p', { class: 'rb-note' }, note) : null);
      const pick = (field, value, pairs, onchange, missing) => {
        const s = h('select', Object.assign(tag(field), { onchange: () => onchange(s.value) }),
          (pairs.some(p => p[0] === value) ? pairs : [[value, missing || String(value)]].concat(pairs)).map(([v, t]) => h('option', { value: v }, t)));
        s.value = value;
        return s;
      };
      /** An optional number is removed when its box is emptied; a required one gets its old value back. */
      const number = (field, obj, prop, opts = {}) => {
        const i = h('input', Object.assign(tag(field), { type: 'number', step: 'any', value: obj[prop] === undefined ? '' : obj[prop],
          placeholder: opts.placeholder === undefined ? '' : String(opts.placeholder), 'aria-label': opts.label, onchange: () => {
            if (i.value !== '') obj[prop] = Number(i.value);
            else if (opts.optional) delete obj[prop];
            else { i.value = obj[prop]; return; }
            if (opts.after) opts.after();
            changed(i);
          } }));
        return i;
      };
      const named = (kindName, ids) => ids.map(v => [v, STS.mind.describe(kindName, v).label]);
      const fields = [];
      const labelIn = h('input', Object.assign(tag('label'), { value: f.label, maxLength: 80, onchange: () => { f.label = labelIn.value.trim() || f.id; labelIn.value = f.label; changed(labelIn); } }));
      fields.push(wrap('Name', labelIn), wrap('How it scores', pick('kind', f.kind, D.kinds(at).map(k => [k, KIND_NAMES[k]]), v => told(D.setKind(doc, at, f, v)))));
      if (kind.of) fields.push(wrap('List', pick('query', f.query, named('sets', c.sets), v => told(D.setSource(doc, at, f, 'query', v))), about('sets', f.query)));
      if (kind.input) {
        fields.push(wrap('Input', pick('input', f.input, named('inputs', c.inputs), v => told(D.setSource(doc, at, f, 'input', v))), about('inputs', f.input)));
        for (const [a, rule] of Object.entries(STS.mind.describe('inputs', f.input).args || {})) {
          const label = rule.label || { component: 'Order is on the', task: 'Task', window: 'Within the last seconds' }[a] || a;
          if (rule.oneOf || rule.task) {
            const pairs = rule.oneOf ? rule.oneOf.map(v => [v, v === 'weaponGroup' ? 'weapon group' : v]) : Object.values(doc.tasks).map(t => [t.id, t.name]);
            fields.push(wrap(label, pick('arg-' + a, (f.args || {})[a], pairs, v => { (f.args || (f.args = {}))[a] = v; told(); }, 'Not in this role: ' + (f.args || {})[a])));
          } else {
            const args = f.args || {};
            fields.push(wrap(label + (rule.unit ? ' (' + rule.unit + ')' : ''), number('arg-' + a, args, a, { optional: !!rule.optional, placeholder: rule.def,
              after: () => { if (Object.keys(args).length) f.args = args; else delete f.args; } }), rule.optional ? 'Empty uses ' + rule.def + '.' : null));
          }
        }
      }
      const check = (prop, label) => {
        const i = h('input', Object.assign(tag(prop), { type: 'checkbox', checked: !!f[prop], onchange: () => { if (i.checked) f[prop] = true; else delete f[prop]; told(); } }));
        return h('label', { class: 'rb-check' }, i, label);
      };
      if (f.value !== undefined) fields.push(wrap('Score', number('value', f, 'value')));
      if (f.kind === 'valueFrom') fields.push(wrap('Multiply by', number('scale', f, 'scale', { optional: true, placeholder: 1 })));
      if (f.kind === 'countZero') fields.push(wrap('Only count within (distance)', number('within', f, 'within', { optional: true, placeholder: 'any' })));
      if (f.kind === 'curveOf') fields.push(wrap('Score when there is no number', number('whenMissing', f, 'whenMissing', { optional: true, placeholder: 'none' })));
      if (kind.optional.includes('scaleBy')) fields.push(wrap('Also multiply by', pick('scaleBy', f.scaleBy || '', [['', 'Nothing']].concat(named('inputs', c.scales)),
        v => told(D.setScale(doc, f, v))), f.scaleBy ? about('inputs', f.scaleBy) : null));
      fields.push(wrap('Weight', number('weight', f, 'weight', { optional: true, placeholder: 1 })));

      const extra = [];
      if (f.kind === 'flat') extra.push(h('div', { class: 'rb-checks' }, check('not', 'Score when it is false instead')));
      if (f.points) {
        const step = () => { const p = f.points, span = p[p.length - 1][0] - p[0][0]; return p.length > 1 && span > 0 ? span / (p.length - 1) : 1; };
        extra.push(h('fieldset', { class: 'rb-points' }, h('legend', null, 'Curve: score at each value, in rising order'),
          f.points.map((p, i) => h('div', { class: 'rb-point' },
            h('span', null, 'At'), number('x' + i, p, 0, { label: 'Value of point ' + (i + 1) }),
            h('span', null, 'score'), number('y' + i, p, 1, { label: 'Score of point ' + (i + 1) }),
            f.points.length > 1 ? h('button', { type: 'button', class: 'btn btn-sm', 'aria-label': 'Remove point ' + (i + 1), onclick: () => { f.points.splice(i, 1); told(); } }, 'Remove') : null)),
          h('button', { type: 'button', class: 'btn btn-sm', 'data-k': id + ':addPoint', onclick: () => {
            const last = f.points[f.points.length - 1];
            f.points.push([Math.round((last[0] + step()) * 1000) / 1000, last[1]]); told();
          } }, 'Add point')));
      }
      if (f.factors) extra.push(factorList(env, D.nestedList(at, f), id, 'How each listed one is scored'));

      const d = h('details', { class: 'rb-factor', 'data-f': same, ontoggle: () => d.open ? env.open.add(id) : env.open.delete(id) },
        h('summary', { 'data-k': id }, name, says),
        h('div', { class: 'rb-grid' }, fields), extra,
        h('button', { type: 'button', class: 'btn btn-sm btn-danger', onclick: () => {
          D.removeFactor(at, f); told();
          const next = document.querySelector('[data-k="' + key + ':add"]');    // the button just used is gone
          if (next) next.focus({ preventScroll: true });
        } }, 'Remove factor'));
      d.open = env.open.has(id);
      return d;
    }

    return h('div', { class: 'rb-factors' }, h('h4', null, title),
      at.list.length ? at.list.map(row) : h('p', { class: 'rb-note' }, 'No factors: this list scores 0.'),
      h('button', { type: 'button', class: 'btn btn-sm', 'data-k': key + ':add', onclick: () => {
        const r = D.addFactor(doc, at);
        env.open.add(key + '/' + r.factor.id);
        told(r.added);
      } }, 'Add factor'));
  };
})();
