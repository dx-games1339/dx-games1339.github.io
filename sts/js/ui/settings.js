/* Settings (#/settings, main menu): debug mode, frame rate cap, map grid, clearing the storage. A change applies and is saved at once (js/core/settings.js). */
(function () {
  'use strict';
  const { h } = STS.ui;

  STS.registerScreen('settings', {
    title: 'Settings',
    className: 'ctor',
    mount(el) {
      const S = STS.settings;
      const hint = (id, text) => h('p', { class: 'hint', id }, text);
      const check = (key, label) => h('label', { class: 'chk' },
        h('input', { type: 'checkbox', id: 'set-' + key, checked: S.get(key), 'aria-describedby': 'set-' + key + '-hint', onchange: e => S.set(key, e.target.checked) }), label);
      // the effects of the battle's "UI effects" panel: the same checkboxes, saved in the same place
      const effect = (key, label, hintId) => h('div', { class: 'fx-set' }, STS.ui.effectHead(),
        STS.ui.effectRow({ id: 'set-' + key, label, value: S.get(key), describedby: hintId, onchange: v => S.set(key, v) }).el);
      const trail = h('select', { id: 'set-idleTrailFade', 'aria-describedby': 'set-idleTrailFade-hint', onchange: e => S.set('idleTrailFade', +e.target.value) },
        STS.TRAIL_FADE_CHOICES.map(v => h('option', { value: v, selected: v === S.get('idleTrailFade') }, v === 1 ? 'Normal' : v + 'x faster')));
      const fps = h('select', { id: 'set-maxFps', 'aria-describedby': 'set-maxFps-hint', onchange: e => S.set('maxFps', +e.target.value) },
        STS.FPS_CHOICES.map(v => h('option', { value: v, selected: v === S.get('maxFps') }, v ? v + ' fps' : 'No cap')));

      const percent = v => Math.round(v * 100) + '%';
      const opacityOut = h('output', { for: 'set-targetArrowOpacity' }, percent(S.get('targetArrowOpacity')));
      const opacity = h('input', { type: 'range', id: 'set-targetArrowOpacity', min: 0, max: 1, step: 0.05, 'aria-describedby': 'set-targetArrows-hint',
        oninput: e => { S.set('targetArrowOpacity', +e.target.value); opacityOut.textContent = percent(+e.target.value); } });
      opacity.value = S.get('targetArrowOpacity');

      const ringOut = h('output', { for: 'set-ringOpacity' }, percent(S.get('ringOpacity')));
      const ring = h('input', { type: 'range', id: 'set-ringOpacity', min: 0, max: 1, step: 0.05, 'aria-describedby': 'set-ringOpacity-hint',
        oninput: e => { S.set('ringOpacity', +e.target.value); ringOut.textContent = percent(+e.target.value); } });
      ring.value = S.get('ringOpacity');

      // asteroid looks: sliders and distances
      const row = (key, label, control, text) => h('div', null, h('div', { class: 'ctl' }, h('label', { for: 'set-' + key }, label), control), hint('set-' + key + '-hint', text));
      const slider = (key, label, min, max, show, text) => {
        const out = h('output', { for: 'set-' + key }, show(S.get(key)));
        const input = h('input', { type: 'range', id: 'set-' + key, min, max, step: 0.05, 'aria-describedby': 'set-' + key + '-hint',
          oninput: e => { S.set(key, +e.target.value); out.textContent = show(+e.target.value); } });
        input.value = S.get(key);
        return row(key, label, h('div', null, input, ' ', out), text);
      };
      const distance = (key, label, text) => row(key, label, h('input', { type: 'number', id: 'set-' + key, min: 0, max: 10000, step: 10, value: S.get(key), 'aria-describedby': 'set-' + key + '-hint',
        onchange: e => { if (e.target.value === '' || !S.set(key, +e.target.value)) e.target.value = S.get(key); } }), text);

      // ray and ship outline controls, as in the arena; saved as they change
      const tuneGroup = (title, list, reset) => {
        const tune = () => Object.assign({}, S.get('fxTune'));
        const store = (key, value) => { const next = tune(); if (value === null) delete next[key]; else next[key] = value; S.set('fxTune', next); };
        const rows = list.map(([key, label, def, max, top, step]) => {
          const range = h('input', { type: 'range', min: 0, max, step, 'aria-label': label });
          const num = h('input', { type: 'number', min: 0, max: top, step: 'any', 'aria-label': label });
          const show = () => { const saved = tune()[key]; range.value = num.value = saved === undefined ? def : saved; };
          range.addEventListener('input', () => { num.value = range.value; store(key, +range.value); });
          num.addEventListener('input', () => { const v = parseFloat(num.value); if (Number.isFinite(v) && v >= 0) { range.value = Math.min(v, top); store(key, Math.min(v, top)); } });
          show();
          return { key, show, el: h('div', { class: 'ui-fx-row' }, h('span', null, label), range, num) };
        });
        return h('details', null, h('summary', null, title), rows.map(r => r.el),
          h('button', { type: 'button', class: 'btn', onclick: () => rows.forEach(r => { store(r.key, null); r.show(); }) }, reset));
      };

      // Everything saved goes, and the reload drops what is only in memory.
      const clearAll = () => {
        if (!window.confirm('Clear storage? Settings, the chosen game balance and all unsaved work are lost, and the game reloads as on a first visit. This cannot be undone.')) return;
        if (!STS.clearStorage()) { window.alert('The browser did not allow the storage to be cleared.'); return; }
        location.hash = '#/menu';
        location.reload();
      };

      el.append(h('header', { class: 'ctor-head' }, h('a', { class: 'btn btn-link', href: '#/menu' }, 'Back'), h('h1', null, 'Settings')),
        h('div', { class: 'ctor-body' }, h('div', { class: 'ctor-panel settings-list' },
          h('div', null, check('underConstruction', 'Options under construction'), hint('set-underConstruction-hint', 'Enables the unfinished main menu options: Launch Match, Glossary and 3D Testing Scene.')),
          h('div', null, check('debug', 'Debug'), hint('set-debug-hint', 'Lets you affect craft behaviour during a match. No such controls exist yet.')),
          h('div', null, h('div', { class: 'ctl' }, h('label', { for: 'set-maxFps' }, 'Max FPS'), fps), hint('set-maxFps-hint', 'The highest frame rate of every animated view in the game.')),
          h('div', null, h('div', { class: 'ctl' }, h('label', { for: 'set-idleTrailFade' }, 'Idle engine trail fade'), trail), hint('set-idleTrailFade-hint', 'How fast the trail disappears behind a craft that is standing, damaged, disabled or destroyed.')),
          h('div', null, h('div', { class: 'ctl' }, h('label', { for: 'set-maxSmokes' }, 'Max smokes per body'),
            h('input', { type: 'number', id: 'set-maxSmokes', min: 0, max: 20, step: 1, value: S.get('maxSmokes'), 'aria-describedby': 'set-maxSmokes-hint',
              onchange: e => { if (e.target.value === '' || !S.set('maxSmokes', +e.target.value)) e.target.value = S.get('maxSmokes'); } })),
            hint('set-maxSmokes-hint', 'Smoke emitters one object can have at once; a new one replaces the oldest. Each asteroid field counts as one object. 0 turns the limit off.')),
          h('div', null, check('randomHullSeed', 'Randomized hull seed'), hint('set-randomHullSeed-hint', 'Every craft in a battle gets a hull shape from a random seed instead of the standard one. Looks only. Ships from loadout files keep their own shape.')),
          h('div', null, check('smoothDistortion', 'Smooth edges during effects'), hint('set-smoothDistortion-hint', 'Keeps anti-aliasing while distortion or bloom is drawn, so the picture does not change when an effect ends. Turn off on slower devices.')),
          h('div', null, check('mapGrid', 'Display map grid'), hint('set-mapGrid-hint', 'Floor, border, grid and distance labels on the battle map. When off, craft are shown on black, and the border appears only near a craft or the camera.')),
          h('div', null, check('asteroidRim', 'Asteroid edge light'), hint('set-asteroidRim-hint', 'Lit edges and a weak fill light on rock asteroids, so they stay visible from their unlit side. Looks only.')),
          slider('asteroidRimOpacity', 'Edge light opacity', 0, 1, percent, 'Opacity of the asteroid outlines at the fade distance and beyond. The fill light is not affected.'),
          distance('asteroidRimFadeDist', 'Edge fade distance', 'Camera distance, in map units, from which the outlines have their full opacity. Closer than this they fade.'),
          distance('asteroidRimFadeMinDist', 'Edge fade minimum distance', 'Camera distance at which the outlines reach their minimum. Keep it below the fade distance; if it is not, the change is a sharp step.'),
          slider('asteroidRimFadeMin', 'Edge fade minimum opacity', 0, 1, percent, 'Opacity of the outlines at the minimum distance and closer. It never exceeds the edge light opacity.'),
          h('div', null, check('asteroidHalo', 'Asteroid halos'), hint('set-asteroidHalo-hint', 'A soft glow behind rock asteroids when the camera looks towards their sun. Looks only.')),
          slider('asteroidHaloOpacity', 'Halo opacity', 0, 1, percent, 'Lower it if dense fields look milky from far away. 0% draws no halos.'),
          slider('asteroidHaloSize', 'Halo size', 0.5, 2, v => v.toFixed(2) + 'x', 'Size of a halo against its rock. Smaller halos are cheaper to draw.'),
          h('div', null, effect('targetArrows', 'Targeting arrows', 'set-targetArrows-hint'), hint('set-targetArrows-hint', 'Arrows on the battle map from each craft to where it is moving and to the enemy it is attacking.')),
          h('div', null, h('div', { class: 'ctl' }, h('label', { for: 'set-targetArrowOpacity' }, 'Targeting arrows opacity'), h('div', null, opacity, ' ', opacityOut))),
          h('div', null, h('div', { class: 'ctl' }, h('label', { for: 'set-ringOpacity' }, 'Ship circle opacity'), h('div', null, ring, ' ', ringOut)), hint('set-ringOpacity-hint', 'The flat circle around every ship. 0% hides it; the circle of the chosen ship stays.')),
          h('div', null, effect('idRays', 'Identification rays', 'set-idRays-hint'), hint('set-idRays-hint', 'A vertical team-coloured ray on the ticked craft.')),
          h('div', null, effect('halos', 'Ship halos', 'set-halos-hint'), hint('set-halos-hint', 'A soft team-coloured glow around the ticked craft.')),
          tuneGroup('Identification ray settings', STS.view.fxControls.rays, 'Reset ray settings'),
          tuneGroup('Ship outline settings', STS.view.fxControls.halos, 'Reset outline settings'),
          h('div', null, h('button', { type: 'button', class: 'btn btn-danger', id: 'set-clearStorage', 'aria-describedby': 'set-clearStorage-hint', onclick: clearAll }, 'Clear storage'),
            hint('set-clearStorage-hint', 'Erases everything this game has saved in the browser and reloads it. Files you downloaded are not touched.')))));
    }
  });
})();
