/* The "neck" travel effect: one short wavy streak of plasma carried on the head. Same calls as createWake in wakeFx.js. */
(function (root) {
  'use strict';
  const STS = root.STS = root.STS || {};
  const N = 40;

  function createNeck(T, scene, camera) {
    const { noise, smooth } = STS.view.fxRibbon, kit = STS.view.fxRibbon(T, scene, camera);
    const time = { value: 0 }, col = new T.Color(), head = new T.Vector3(), side = new T.Vector3(), up = new T.Vector3(), view = new T.Vector3();
    const pts = Array.from({ length: N }, () => new T.Vector3());
    let E = null, key = '', r = null, s0 = -1;
    function clear() { if (r) r.mesh.visible = false; s0 = -1; }
    function step(ctx) {
      const t = ctx.clock - E.delay;
      if (t < 0 || (s0 < 0 && !ctx.live)) return !ctx.live;
      if (s0 < 0) s0 = ctx.path.flown;
      time.value = t;
      const K = ctx.path.unit * E.scale, L = E.length, alpha = E.opacity * ctx.headAlpha;
      if (!(alpha > 0)) { r.mesh.visible = false; return !ctx.live; }
      head.copy(ctx.core).addScaledVector(ctx.dir, E.offset * ctx.path.unit);
      side.crossVectors(view.subVectors(camera.position, head), ctx.dir);
      if (side.lengthSq() < 1e-8) side.set(0, 1, 0); else side.normalize();
      up.crossVectors(ctx.dir, side).normalize();
      const squeeze = Math.min(L, 2 + (ctx.path.flown - s0) / K) / L;      // grows out of the muzzle
      for (let i = 0; i < N; i++) {
        const x = (i / (N - 1)) * L, g = Math.min(x / 2.25, 1) * E.wave * K, q = (x - t * E.waveSpeed) / E.waveLength;
        pts[i].copy(head).addScaledVector(ctx.dir, -x * squeeze * K).addScaledVector(side, noise(q, E.seed) * g).addScaledVector(up, noise(q, E.seed + 9) * g);
      }
      for (let i = 0; i < N; i++) {
        const u = i / (N - 1);
        col.copy(r.a).lerp(r.b, smooth(0, 0.7, u));
        kit.vertex(r, i, pts[i], pts[Math.max(i - 1, 0)], pts[Math.min(i + 1, N - 1)], (E.width + (E.widthEnd - E.width) * u) * K / 2, col, u * L,
          smooth(0, 0.04, u) * (1 - smooth(0.4, 1, u)) * alpha, 0);
      }
      kit.finish(r, N);
      return false;
    }
    return Object.freeze({
      start(effect) {
        E = effect;
        const k = JSON.stringify(effect);
        if (k !== key) { key = k; kit.dispose(); r = kit.make(N, { time, c1: E.color, c2: E.colorEnd, flow: E.flow, sharp: E.sharp, grain: E.grain }); }
        clear();
      },
      life: () => 0, step, clear,
      dispose() { kit.dispose(); r = null; key = ''; }
    });
  }
  STS.view.createNeck = createNeck;
})(typeof globalThis !== 'undefined' ? globalThis : window);
