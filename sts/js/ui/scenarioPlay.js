/* "Play scenario" (#/play-scenario, main menu): load a scenario file saved on the Constructor's Scenario tab and watch it. */
(function () {
  'use strict';
  const { h } = STS.ui;
  STS.registerScreen('play-scenario', {
    title: 'Play scenario',
    className: 'ctor',
    mount(el) {
      const msg = h('p', { class: 'ctor-msg bad', role: 'alert' });
      const file = h('input', { type: 'file', accept: 'application/json,.json', hidden: true, onchange: () => {
        const f = file.files[0]; file.value = ''; msg.textContent = '';
        if (!f) return;
        if (f.size > 1024 * 1024) { msg.textContent = 'The file is too large (limit 1 MB).'; return; }
        f.text().then(text => {
          const read = STS.blueprint.parse(text);
          const r = read.ok ? STS.scenario.toBattle(read.doc) : read;
          if (!r.ok) { msg.textContent = r.error; return; }
          r.battle.back = { href: '#/play-scenario', label: 'Choose another scenario' };
          STS.resetSession(); STS.state.battle = r.battle; STS.navigate('/combat');
        }, () => { msg.textContent = 'The file could not be read.'; });
      } });
      el.append(h('header', { class: 'ctor-head' }, h('a', { class: 'btn btn-link', href: '#/menu' }, 'Back to menu'), h('h1', null, 'Play scenario')),
        h('div', { class: 'ctor-body' }, h('div', { class: 'ctor-panel ctor-pick' },
          h('p', null, 'Load a scenario file to watch its battle. Scenarios are made on the Scenario tab of the Constructor.'),
          h('button', { type: 'button', class: 'btn btn-primary', onclick: () => file.click() }, 'Load scenario JSON'), file, msg,
          h('a', { class: 'btn btn-link', href: '#/constructor/scenario' }, 'Make a scenario'))));
    }
  });
})();
