/* Shader warm-up: compiles what a battle draws before it starts, so that no shader is compiled in the middle of it. A short made-up
   fight is played in a scene of its own (same kinds of lights, own craft, rocks and effects engine) and drawn; the battle's state is not
   touched. Then the battle's scene is drawn once with the lens and bloom passes. Nothing of this is seen: the screen is cleared in the
   same task.
   three.js r128 deletes a program when the last material that uses it is disposed, so every program drawn here gets one extra use and
   stays until the renderer goes.

   STS.view.warmUpShaders({ T, renderer, scene, camera, composer, bloomPass, lensPass })

   A new kind of effect needs a place in this fight: a projectile effect type gets one by itself (the format lists it). */
(function (root) {
  'use strict';
  const STS = root.STS = root.STS || {};
  STS.view = STS.view || {};

  const STEP = 0.1, END = 8;                              // the made-up fight, in simulated seconds
  const FIELD = { id: 'warm', type: 'asteroids', x: 0, y: -150, r: 60, count: 40, seed: 1, iceShare: 0.5 };

  /** A projectile with one of every effect in every phase that allows it. */
  function everyEffect() {
    const F = STS.projectileFormat, out = { preLead: 1, phases: {} };
    for (const row of F.PROPERTIES) if (row.key !== 'preLead') out[row.key] = row.def;
    for (const phase of F.PHASES) {
      const list = out.phases[phase.key] = F.typesFor(phase.key).map(type => F.effect(type, phase.key));
      if (F.typesFor(phase.key).includes('accum')) list.push(F.effect('accum', phase.key, { shape: 'core' }));   // the ball is the default shape
    }
    return out;
  }

  /** The events of the fight: craft a shoots craft b; b is consumed by its reactor, which removes c; a explodes. */
  function fight() {
    const weaponType = Object.keys(STS.data.weapons)[0], from = { x: -60, y: 0 }, to = { x: 60, y: 0 };
    const shot = { shooterId: 'a', targetId: 'b', weaponId: 'w', weaponType, projectileId: 'p' };
    const radii = { smallRadius: 80, largeRadius: 200 };
    return [
      Object.assign({ type: 'ChargeStarted', time: 0, chargeTime: 1 }, shot),
      Object.assign({ type: 'ShotFired', time: 1, hit: true, from, to, arrivesAt: 1.5 }, shot),
      Object.assign({ type: 'ShieldHit', time: 1.5, result: 'penetrated' }, shot),
      Object.assign({ type: 'ComponentHit', time: 1.5, component: 'hull', outcome: 'damaged', penetrates: true }, shot),
      { type: 'ConditionChanged', time: 3, craftId: 'b', from: 'damaged', to: 'bloom' },
      { type: 'ConditionChanged', time: 4, craftId: 'b', from: 'bloom', to: 'destroyed', cause: 'consumed' },
      Object.assign({ type: 'CraftExploded', time: 5, craftId: 'a', kind: 'explosion', x: from.x, y: from.y, damaged: ['c'], removed: [] }, radii),
      Object.assign({ type: 'CraftExploded', time: 6, craftId: 'b', kind: 'bloom', x: to.x, y: to.y, damaged: [], removed: ['c'] }, radii)
    ];
  }

  function warmUpShaders(ctx) {
    const T = ctx.T, renderer = ctx.renderer, VIEW = STS.data.view, HOVER = VIEW.hover;
    const pinned = new Set();
    const pin = () => { for (const p of renderer.info.programs) if (!pinned.has(p)) { pinned.add(p); p.usedTimes++; } };

    // ---- the scene of the fight. Its lights must match the battle's in kind and number: the effects add their own point lights
    const scene = new T.Scene(), camera = new T.PerspectiveCamera(VIEW.camera.fov.tactical, 1, VIEW.camera.near, VIEW.camera.far);
    scene.background = new T.Color(0x000000);
    camera.position.set(0, 300, 300); camera.lookAt(0, HOVER, 0); camera.updateMatrixWorld(true);
    scene.add(new T.AmbientLight(VIEW.light.ambient[0], VIEW.light.ambient[1]));
    const sun = new T.DirectionalLight(VIEW.light.sun[0], VIEW.light.sun[1]); sun.position.set(...VIEW.light.sunAt); scene.add(sun);
    const envGroup = new T.Group(); scene.add(envGroup);

    const look = STS.view.createShipLook({ T, scene, camera, viewHeight: () => 800, teamColor: i => STS.data.teamColors[i % STS.data.teamColors.length] });
    const ships = new Map();
    const fx = STS.view.createEffects({ T, scene, camera, look, ships, reducedMotion: () => false, lensPass: ctx.lensPass,
      projectile: everyEffect(), caps: { smoke: 600, sparks: 600, shots: 2, sprites: 8 } });
    const ast = STS.view.createAsteroids({ T, group: envGroup, soft: look.soft, hover: HOVER, ships, fx });
    const items = new T.Group(), timed = STS.view.createTimedFx({ T, scene, soft: look.soft, main: ast, mainGroup: envGroup, items, render() {} });

    const hull = Object.keys(STS.data.hulls)[0];
    for (const [id, x, y] of [['a', -60, 0], ['b', 60, 0], ['c', 60, 60]])
      ships.set(id, look.make({ id, hull, team: 0, x, y, heading: 0, state: 'intact', engines: true, label: id, shield: { up: true, frac: 1 } }));

    const scissor = renderer.getScissor(new T.Vector4()), scissorTest = renderer.getScissorTest();
    try {
      renderer.setScissor(0, 0, 1, 1); renderer.setScissorTest(true);        // one pixel is enough to make the driver build a shader
      ast.build([FIELD]);
      timed.load({ width: 400, height: 400, effects: [{ kind: 'explosion', x: 0, y: 0, level: HOVER, delay: 0, size: 20, radius: 50, accumulate: 1, charge: 1, blast: 1, force: 1 }] });
      ast.shatterSample();                                                   // the fragments' materials (rock and ice), before the rocks go
      ast.remove(FIELD.x, FIELD.y, FIELD.r * 2, 2);                          // the rocks dissolve at 2 s
      const events = fight();
      for (const ev of events) if (ev.type === 'CraftExploded') fx.event(ev); else fx.event(Object.assign({}, ev));

      const steps = Math.round(END / STEP);
      for (let i = 0; i <= steps; i++) {
        const now = i * STEP, dt = i ? STEP : 0;
        const a = ships.get('a'); if (!a.fxGone) { a.d.x = -60 + now; look.place(a); }      // a moving craft leaves a trail
        look.step(dt, ships.values(), dt, 'all');
        ast.frame(now, dt); timed.advance(now, dt); fx.frame(now, dt);
        fx.renderSmoke(renderer);
        renderer.render(scene, camera);
        pin();
      }

      // the battle itself: map, craft and the post-processing passes
      renderer.setScissorTest(false);
      if (ctx.composer) {
        const was = [ctx.lensPass && ctx.lensPass.enabled, ctx.bloomPass && ctx.bloomPass.enabled];
        if (ctx.lensPass) ctx.lensPass.enabled = true;
        if (ctx.bloomPass) ctx.bloomPass.enabled = true;
        ctx.composer.render();
        if (ctx.lensPass) ctx.lensPass.enabled = was[0];
        if (ctx.bloomPass) ctx.bloomPass.enabled = was[1];
      }
      renderer.render(ctx.scene, ctx.camera);
      pin();
    } finally {
      renderer.setRenderTarget(null); renderer.setScissorTest(scissorTest); renderer.setScissor(scissor);
      renderer.clear();
      fx.reset(); fx.dispose(); timed.dispose(); ast.dispose();
      for (const s of ships.values()) look.remove(s);
      ships.clear(); look.dispose();
    }
  }

  STS.view.warmUpShaders = warmUpShaders;
})(typeof globalThis !== 'undefined' ? globalThis : window);
