/* The "arcs" travel effect: small electric arcs, either carried on the head or left on the flight path, where they flicker and die.
   Same calls as createWake in wakeFx.js, and lay(ctx, segment) for the stretch just flown. */
(function (root) {
  'use strict';
  const STS = root.STS = root.STS || {};
  const HEAD_N = 40, WAKE_N = 20, SLOTS = 48;

  function createArcs(T, scene, camera) {
    const { hash, noise, smooth } = STS.view.fxRibbon, kit = STS.view.fxRibbon(T, scene, camera);
    const time = { value: 0 }, col = new T.Color(), side = new T.Vector3(), up = new T.Vector3(), head = new T.Vector3(), view = new T.Vector3();
    const pts = Array.from({ length: HEAD_N }, () => new T.Vector3()), at = {}, slots = [];
    let E = null, key = '', ribbons = [], wake = null, next = 0, debt = 0, s0 = -1;
    const onPath = () => E.mode === 'path';

    function build() {
      ribbons = []; wake = null;
      if (onPath()) { wake = kit.make(WAKE_N, { time, c1: E.color, c2: E.glowColor, flow: 4, sharp: 2.5, grain: 0 }, SLOTS * 2); return; }
      for (let k = 0; k < E.count; k++) {
        const arc = { time, k, start: k * 0.3, span: E.length * Math.max(0.4, 1 - (k % 4) * 0.1538), shift: k % 2 ? -0.12 : 0.12, flow: 4, grain: 0, c2: E.glowColor };
        const strong = k % 4 < 2 ? 1 : 0.55, w = (k % 4 < 2 ? 0.085 : 0.05) * E.thickness;
        ribbons.push(kit.make(HEAD_N, Object.assign({}, arc, { c1: E.color, alpha: strong, half: w / 2, sharp: 2 })));
        ribbons.push(kit.make(HEAD_N, Object.assign({}, arc, { c1: E.glowColor, alpha: strong * 0.28, half: w * 2.2, sharp: 3 })));
      }
    }
    /** The shape of an arc now: it holds, then flows into the next one over the last `blend` share of its time. */
    function shape(seed, offset) {
      const phase = time.value * E.rate + offset, n = Math.floor(phase) + seed;
      const m = E.blend > 0 ? smooth(1 - Math.min(1, E.blend), 1, phase - Math.floor(phase)) : 0;
      return { n, at: (x, o) => noise(x, n + o) * (1 - m) + noise(x, n + o + 1) * m };
    }

    function carried(ctx) {
      const K = ctx.path.unit * E.scale, alpha = E.opacity * ctx.headAlpha, L = E.length;
      head.copy(ctx.core).addScaledVector(ctx.dir, E.offset * ctx.path.unit);
      side.crossVectors(view.subVectors(camera.position, head), ctx.dir);
      if (side.lengthSq() < 1e-8) side.set(0, 1, 0); else side.normalize();
      up.crossVectors(ctx.dir, side).normalize();
      const squeeze = Math.min(L, 2 + (ctx.path.flown - s0) / K) / L;      // grows out of the muzzle
      for (const r of ribbons) {
        if (!(alpha > 0)) { r.mesh.visible = false; continue; }
        const f = shape((r.k % 4) * 13 + r.k * 29, r.k * 0.37);
        for (let i = 0; i < r.n; i++) {
          const u = i / (r.n - 1), env = Math.sin(Math.PI * u), a = 0.7 * env * E.wave;
          const y = f.at(u * 6, 0) * a + r.shift * env * E.wave, z = f.at(u * 6, 17) * a;
          pts[i].copy(head).addScaledVector(ctx.dir, -(r.start + u * r.span) * squeeze * K).addScaledVector(side, y * K).addScaledVector(up, z * K);
        }
        for (let i = 0; i < r.n; i++) {
          const u = i / (r.n - 1);
          col.copy(r.a).lerp(r.b, smooth(0, 0.7, u));
          kit.vertex(r, i, pts[i], pts[Math.max(i - 1, 0)], pts[Math.min(i + 1, r.n - 1)], r.half * K, col, r.start + u * r.span,
            r.alpha * smooth(0, 0.04, u) * (1 - smooth(0.7, 1, u)) * alpha, 0);
        }
        kit.finish(r, r.n);
      }
      return !ctx.live && !(alpha > 0);
    }

    function lay(ctx, seg) {
      if (!onPath() || !(E.spacing > 0) || seg.t0 < E.delay) return;
      const path = ctx.path, K = path.unit * E.scale;
      debt += seg.moved / (K * E.spacing);
      for (let n = Math.min(SLOTS, Math.floor(debt)); n > 0; n--) {
        const f = Math.random();
        slots[next++ % SLOTS] = { s: seg.s0 + seg.moved * f, t: seg.t0 + (ctx.clock - seg.t0) * f, life: E.life * (0.5 + 0.5 * Math.random()),
          span: E.length * (2 / 3 + (2 / 3) * Math.random()) * K, seed: Math.floor(Math.random() * 997), a: ctx.alpha };
      }
      debt %= 1;
    }
    function left(ctx) {
      const path = ctx.path, K = path.unit * E.scale, shift = E.offset * path.unit;
      let used = 0, alive = false;
      if (path.count > 1) for (const arc of slots) {
        const age = ctx.clock - arc.t;
        if (age < 0 || age >= arc.life) continue;
        alive = true;
        const f = shape(arc.seed, arc.seed * 0.13);
        const fade = (1 - smooth(0.4, 1, age / arc.life)) * (0.6 + 0.4 * hash(f.n)) * arc.a * E.opacity;
        for (let i = 0; i < WAKE_N; i++) {
          const u = i / (WAKE_N - 1), env = Math.sin(Math.PI * u), x = u * 6 + arc.seed;
          path.sample(Math.max(path.first, arc.s - u * arc.span), at);
          const y = f.at(x, 0) * 0.7 * env * E.wave * K, z = f.at(x, 17) * 0.7 * env * E.wave * K;
          pts[i].set(at.x + at.dx * shift + at.sx * y + at.ux * z, at.y + at.dy * shift + at.sy * y + at.uy * z, at.z + at.dz * shift + at.sz * y + at.uz * z);
        }
        for (const [half, color, strength] of [[0.0425, wake.a, 1], [0.19, wake.b, 0.28]]) {
          for (let i = 0; i < WAKE_N; i++) {
            const u = i / (WAKE_N - 1);
            kit.vertex(wake, used * WAKE_N + i, pts[i], pts[Math.max(i - 1, 0)], pts[Math.min(i + 1, WAKE_N - 1)], half * E.thickness * K, color,
              arc.s / K - u * 6, fade * strength * smooth(0, 0.1, u) * (1 - smooth(0.7, 1, u)), 0, strength === 1 ? E.minWidth : 0);
          }
          used++;
        }
      }
      kit.finish(wake, used * WAKE_N);
      wake.geo.setDrawRange(0, used * (WAKE_N - 1) * 6);       // whole strips only
      wake.mesh.visible = used > 0;
      return !ctx.live && !alive;
    }

    function clear() { for (const m of kit.meshes) m.visible = false; slots.length = 0; next = 0; debt = 0; s0 = -1; }
    return Object.freeze({
      start(effect) {
        E = effect;
        const k = JSON.stringify(effect);
        if (k !== key) { key = k; kit.dispose(); build(); }
        clear();
      },
      life: () => (onPath() ? E.life : 0),
      step(ctx) {
        const t = ctx.clock - E.delay;
        if (t < 0 || (s0 < 0 && !ctx.live)) return !ctx.live;
        if (s0 < 0) s0 = ctx.path.flown;
        time.value = t;
        return onPath() ? left(ctx) : carried(ctx);
      },
      lay, clear,
      dispose() { kit.dispose(); ribbons = []; wake = null; key = ''; }
    });
  }
  STS.view.createArcs = createArcs;
})(typeof globalThis !== 'undefined' ? globalThis : window);
