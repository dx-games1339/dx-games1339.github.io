/* Timed effects of the Constructor map view: flying asteroid field, Reactor Bloom (from its accumulation phase), force wave.
   Coordinates inside `mainGroup`: x = map x, y = height, z = -map y. Looks only; the flying field's logical area is STS.mapdef.flybyArea. */
(function (root) {
  'use strict';
  const STS = root.STS;
  STS.view.createTimedFx = ({ T, scene, soft, main, mainGroup, items, render }) => {
    const movers = new Map(), effects = new Set(), layer = new T.Group(), sphere = new T.SphereGeometry(1, 32, 20), ring = new T.RingGeometry(0.93, 1, 72);
    ring.rotateX(-Math.PI / 2);
    scene.add(layer);
    const fired = new Set();
    let plan = null, doc = null, frameId = 0, last = 0, settle = 0, shoved = [];
    const offset = () => layer.position.copy(mainGroup.position);
    const glow = color => new T.Mesh(sphere, new T.MeshBasicMaterial({ color, transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide }));
    const drop = m => { layer.remove(m); m.material.dispose(); };
    const stopEffects = () => { for (const e of effects) e.meshes.forEach(drop); effects.clear(); };
    const removeMover = i => { const m = movers.get(i); m.ast.dispose(); scene.remove(m.group); movers.delete(i); };
    /** After every redraw: keep one rock set per flying field, at its start; an edit ends what was playing. */
    function sync(next) {
      const changed = JSON.stringify(next) !== doc;
      doc = JSON.stringify(next); offset(); shoved = [];
      for (const [i, m] of movers) if (!next.items[i] || next.items[i].kind !== 'flyby' || m.key !== JSON.stringify(STS.mapdef.fieldArea(next.items[i], i))) removeMover(i);
      next.items.forEach((o, i) => {
        if (o.kind !== 'flyby' || movers.has(i)) return;
        const group = new T.Group(), ast = STS.view.createAsteroids({ T, group, soft, hover: STS.data.view.hover, ships: new Map(), fx: null }), area = STS.mapdef.fieldArea(o, i);
        ast.build([area]); scene.add(group); movers.set(i, { group, ast, key: JSON.stringify(area), t: null });
      });
      if (changed) { stopEffects(); for (const m of movers.values()) m.t = null; }
      for (const [i, m] of movers) place(i, m, next);
    }
    function place(i, m, map) {
      const o = map.items[i], a = m.t === null ? null : STS.mapdef.flybyArea(Object.assign({}, o, { delay: 0 }), i, map, m.t);
      m.group.visible = m.t === null || !!a;
      m.group.position.copy(mainGroup.position);
      if (a) { m.group.position.x += a.x - o.x; m.group.position.z -= a.y - o.y; }
      const disc = items.children.find(c => c.userData.flyby === i);
      if (disc) { disc.visible = m.group.visible; disc.position.x = (a || o).x - map.width / 2; disc.position.z = map.height / 2 - (a || o).y; }
    }
    /** Push every rock (and placed object) in the shell r0..r1 around c. */
    function push(c, r0, r1, force) {
      main.wave(c, r0, r1, force);
      for (const m of movers.values()) main !== m.ast && m.ast.wave(c.clone().add(mainGroup.position).sub(m.group.position), r0, r1, force);
      const at = c.clone().add(mainGroup.position);
      for (const o of items.children) {
        if (!o.userData.rock) continue;
        const v = o.position.clone().sub(at), d = v.length();
        if (d >= r0 && d < r1) shoved.push({ o, v: v.setLength(force), t: 1.4 });
      }
    }
    function play(map, i) {
      const o = map.items[i], m = movers.get(i);
      if (m) { m.t = 0; return run(); }
      stopEffects();                                                // one burst at a time
      burst(o);
      run();
    }
    function burst(o) {
      const c = new T.Vector3(o.x, o.level, -o.y), boom = o.kind === 'explosion';
      const colour = boom ? STS.data.view.bloom.color : 0xbcd4ff;
      const meshes = [glow(colour), glow(colour), new T.Mesh(ring, new T.MeshBasicMaterial({ color: colour, transparent: true, depthWrite: false, side: T.DoubleSide }))];
      meshes.forEach(x => { x.position.copy(c); layer.add(x); });
      effects.add({ o, c, meshes, t: 0, r: 0 });
    }
    /** In a battle the simulated clock drives the effects: each starts when its activation timer runs out. load() also rewinds. */
    function load(map) {
      stopEffects(); [...movers.keys()].forEach(removeMover); fired.clear(); doc = null;
      plan = { items: map.effects, width: map.width, height: map.height };
      sync(plan);
      for (const m of movers.values()) m.group.visible = false;
    }
    function advance(time, dt) {
      plan.items.forEach((o, i) => {
        const m = movers.get(i);
        if (time < o.delay) return;
        if (m) { m.t = time - o.delay; place(i, m, plan); if (dt > 0) m.ast.frame(null, dt); }
        else if (!fired.has(i)) { fired.add(i); burst(o); }
      });
      if (dt > 0) for (const e of effects) if (!step(e, dt)) { e.meshes.forEach(drop); effects.delete(e); }
    }
    function step(e, dt) {
      const o = e.o, [ball, shell, flat] = e.meshes, boom = o.kind === 'explosion';
      e.t += dt;
      const fuse = boom ? o.accumulate + o.charge : 0, length = boom ? o.blast : o.duration, k = (e.t - fuse) / length;
      ball.visible = boom; shell.visible = flat.visible = k >= 0;
      if (k < 0) {
        const grow = Math.min(1, e.t / o.accumulate), charge = Math.max(0, (e.t - o.accumulate) / o.charge);
        ball.scale.setScalar(o.size / 2 * (0.15 + 0.85 * grow) * (1 - 0.3 * charge) * (1 + 0.04 * Math.sin(e.t * (8 + 30 * charge))));
        ball.material.opacity = 0.45 + 0.5 * charge;
        return true;
      }
      const u = Math.min(1, k), r = o.radius * u;
      ball.scale.setScalar(o.size / 2 * (0.7 + 1.3 * u)); ball.material.opacity = Math.pow(1 - u, 2);
      shell.scale.setScalar(Math.max(1, r)); shell.material.opacity = 0.22 * (1 - u);
      flat.scale.setScalar(Math.max(1, r * 1.1)); flat.material.opacity = 1 - u;
      push(e.c, e.r, r + 0.001, o.force); e.r = r + 0.001;
      return k < 1;
    }
    const gate = STS.createFrameGate();
    function tick(now) {
      if (!gate(now, STS.settings.get('maxFps'))) { frameId = requestAnimationFrame(tick); return; }
      const dt = Math.min(0.05, (now - last) / 1000), map = JSON.parse(doc);
      last = now; let busy = false;
      for (const e of effects) if (!step(e, dt)) { e.meshes.forEach(drop); effects.delete(e); }
      for (const [i, m] of movers) {
        if (m.t === null) continue;
        const before = STS.mapdef.flybyArea(Object.assign({}, map.items[i], { delay: 0 }), i, map, m.t);
        m.t += dt; place(i, m, map);
        const after = STS.mapdef.flybyArea(Object.assign({}, map.items[i], { delay: 0 }), i, map, m.t);
        if (before && after && (before.x !== after.x || before.y !== after.y)) busy = true;
      }
      shoved = shoved.filter(s => s.t > 0);
      for (const s of shoved) { s.o.position.addScaledVector(s.v, dt * s.t / 1.4); s.t -= dt; }
      if (dt > 0) { main.frame(null, dt); for (const m of movers.values()) m.ast.frame(null, dt); }
      settle = busy || effects.size ? 12 : settle - dt;            // then let pushed rocks drift back
      render();
      frameId = settle > 0 ? requestAnimationFrame(tick) : 0;
    }
    function run() { settle = 12; if (!frameId) { last = performance.now(); frameId = requestAnimationFrame(tick); } }
    function reset(map, i) {
      if (movers.has(i)) { removeMover(i); sync(map); } else main.restoreField('field-' + i);
      render();
    }
    return { load, advance, reset, sync, play, dispose() { cancelAnimationFrame(frameId); stopEffects(); [...movers.keys()].forEach(removeMover); sphere.dispose(); ring.dispose(); } };
  };
})(window);
