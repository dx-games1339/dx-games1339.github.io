/* The "wake" travel effect: one wavy strand left on the flight path. It starts hot and wide, then cools, thins (or widens) and breaks up.
   STS.view.createWake(T, scene, camera) -> { start(E), life(), step(ctx) -> nothing left, clear(), dispose() }
   ctx (from the travel player): { path, samples, n, clock, live, alpha, headAlpha, gone, core, dir } */
(function (root) {
  'use strict';
  const STS = root.STS = root.STS || {};
  const N = 1024, DEMO_LEN = 9;
  const pts = [];

  function createWake(T, scene, camera) {
    const { noise, smooth } = STS.view.fxRibbon, kit = STS.view.fxRibbon(T, scene, camera);
    const time = { value: 0 }, col = new T.Color(), mid = new T.Color(), end = new T.Color();
    let E = null, key = '', r = null, s0 = -1;

    function clear() { if (r) r.mesh.visible = false; s0 = -1; }
    function step(ctx) {
      const t = ctx.clock - E.delay, path = ctx.path, life = E.life;
      if (t < 0 || (s0 < 0 && !ctx.live)) return !ctx.live;
      if (s0 < 0) s0 = path.flown;
      time.value = t;
      // Which way the light runs, as seen from the shooter. Both animations run towards the end of the path, which on a beam is the muzzle.
      const run = (E.lightDir === 'shooter' ? -1 : 1) * (ctx.reversed ? -1 : 1);
      r.mesh.material.uniforms.flow.value = E.flow * run;
      const K = path.unit * E.scale, shift = E.offset * path.unit, cool = Math.max(0.05, E.coolTime);
      let n = 0;                                                          // samples this strand still shows
      while (n < ctx.n && ctx.samples[n].s >= s0) { const old = ctx.clock - ctx.samples[n].t > life; n++; if (old) break; }
      while (pts.length < n) pts.push(new T.Vector3());
      for (let i = 0; i < n; i++) {
        const q = ctx.samples[i], x = q.s / K, behind = (path.flown - q.s) / K, age = ctx.clock - q.t, k = Math.min(1, age / life);
        const grow = Math.max(ctx.gone, Math.min(1, behind / (DEMO_LEN / 4)));          // leaves the head on its axis
        const fine = Math.min(1, 2 / (1 + behind / 48) - 0.5 * k);                      // small waves die out where samples are sparse
        const g = E.wave * (1 + 0.8 * k) * grow * K, w = x / E.waveLength, seed = E.seed;
        const sway = Math.sin(age * E.writhe * 1.5 + x * 0.7 + seed) * 0.4;             // writhes in place
        const curl = 0.25 * smooth(0.1, 0.7, k) * E.curl * fine * K;
        let y = (noise(w * 0.3, seed) + (noise(w, seed + 3) * 0.7 + noise(w * 0.8, seed + 5) * sway) * Math.max(0, fine)) * g;
        let z = (noise(w * 0.3, seed + 9) + (noise(w, seed + 12) * 0.7 + noise(w * 0.8, seed + 14) * sway) * Math.max(0, fine)) * g;
        const phase = x * E.twist + E.turn + age * E.spin, coil = E.side * grow * (E.spin ? 1 + k : 1) * K;   // a turning coil also opens with age
        y += Math.sin(x * 2.4 + seed) * curl + Math.sin(phase) * coil;
        z += Math.cos(x * 2.4 + seed) * curl + Math.cos(phase) * coil;
        pts[i].set(q.x + q.dx * shift + q.sx * y + q.ux * z, q.y + q.dy * shift + q.sy * y + q.uy * z, q.z + q.dz * shift + q.sz * y + q.uz * z);
      }
      for (let i = 0; i < n; i++) {
        const q = ctx.samples[i], behind = (path.flown - q.s) / K, age = ctx.clock - q.t, k = Math.min(1, age / life), hot = 1 - smooth(0, cool, age);
        const shown = E.start > 0 ? Math.max(ctx.gone, smooth(E.start * 0.35, E.start, behind)) : 1;   // hidden under a carried neck while the head lives
        const beat = 1 + E.surge * (Math.pow(0.5 + 0.5 * Math.sin(q.s / K * E.pulseDensity - ctx.clock * E.pulseSpeed * run + E.turn), 4) * 2.2 - 0.6);
        const a = beat * (E.opacityCool + (E.opacity - E.opacityCool) * hot) * q.a * shown * (1 - smooth(0.6, 1, k)) * smooth(0, 1.5, (q.s - s0) / K);
        col.copy(r.a).lerp(mid, smooth(0, cool * 0.6, age)).lerp(end, smooth(cool, life * 0.5, age));
        const width = (E.widthCool + (E.width - E.widthCool) * hot) * (E.widthCool > E.width ? 1 + 0.5 * k : 1 - 0.4 * k);
        kit.vertex(r, i, pts[i], pts[Math.max(i - 1, 0)], pts[Math.min(i + 1, n - 1)], width * K / 2, col, q.s / K, a, E.breakup * smooth(0.15, 0.75, k), E.minWidth);
      }
      kit.finish(r, n);
      return !ctx.live && ctx.clock - path.lastTime > life;
    }
    return Object.freeze({
      start(effect) {
        E = effect;
        const k = JSON.stringify(effect);
        if (k !== key) {
          key = k; kit.dispose();
          r = kit.make(N, { time, c1: E.colorHot, c2: E.color, flow: E.flow, sharp: E.sharp, grain: E.grain });
          mid.set(E.color); end.set(E.colorEnd);
        }
        clear();
      },
      life: () => E.life, step, clear,
      dispose() { kit.dispose(); r = null; key = ''; }
    });
  }
  STS.view.createWake = createWake;
})(typeof globalThis !== 'undefined' ? globalThis : window);
