/* The rows of UI effects: one per effect, with a checkbox for each group of craft (STS.EFFECT_SCOPES). Used by the battle's panel
   and by Settings.

   STS.ui.effectHead() -> the line of column names
   STS.ui.effectRow({ id, label, value, describedby?, onchange(value) }) -> { el, set(value), disable(bool) }
     The boxes have the ids <id>-all, <id>-selected and <id>-favourite. */
(function () {
  'use strict';
  const { h } = STS.ui;
  const NAMES = { all: 'All', selected: 'Selected', favourite: 'Favourite' };

  STS.ui.effectHead = () => h('div', { class: 'fx-row fx-head', 'aria-hidden': 'true' }, h('span'), STS.EFFECT_SCOPES.map(s => h('span', null, NAMES[s])));

  STS.ui.effectRow = function ({ id, label, value, describedby, onchange }) {
    const changed = () => onchange(STS.effectValue(Object.fromEntries(boxes.map(([s, box]) => [s, box.checked]))));
    const boxes = STS.EFFECT_SCOPES.map(s => [s, h('input', { type: 'checkbox', id: id + '-' + s, 'aria-label': label + ': ' + NAMES[s], 'aria-describedby': describedby || null, onchange: changed })]);
    const el = h('div', { class: 'fx-row', role: 'group', 'aria-label': label }, h('span', { class: 'fx-name' }, label), boxes.map(([, box]) => h('label', { class: 'fx-box' }, box)));
    const set = v => { for (const [s, box] of boxes) box.checked = STS.effectHas(v, s); };
    set(value);
    return { el, set, disable(off) { for (const [, box] of boxes) box.disabled = off; el.classList.toggle('is-disabled', off); } };
  };
})();
