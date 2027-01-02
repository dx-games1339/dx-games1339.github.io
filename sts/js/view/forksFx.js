/* The "forks" travel effect: jagged, branching lightning, carried behind the head or left on the flight path.
   A left fork crackles for a moment, then freezes where it is and fades over its lifetime, so it marks the trajectory.
   Same calls as createWake in wakeFx.js, and lay(ctx, segment). */
(function (root) {
  'use strict';
  const STS = root.STS = root.STS || {};
  const N = 10, PARTS = 3, SLOTS = 256;   // points per line, main line + two branches, forks kept

  function createForks(T, scene, camera) {
    const { hash, smooth } = STS.view.fxRibbon, kit = STS.view.fxRibbon(T, scene, camera);
    const time = { value: 0 }, slots = [];
    let E = null, key = '', r = null, next = 0, debt = 0, s0 = -1;
    const onPath = () => E.mode === 'path';
    const newFork = () => ({ pts: Array.from({ length: N * PARTS }, () => new T.Vector3()), at: {}, shape: -1 });

    /** The fork f, rooted at f.at and leaning out at f.angle and back along the flight. */
    function shape(f, n, K, shift) {
      const at = f.at, c = Math.cos(f.angle), s = Math.sin(f.angle), span = E.length * f.size, reach = E.reach * f.size;
      let j = 0;
      const rnd = () => hash(f.seed + n * 17.3 + (j++) * 3.1) * 2 - 1;
      const put = (p, back, out, across) => {
        const y = (c * out - s * across) * K, z = (s * out + c * across) * K, x = shift - back * K;
        p.set(at.x + at.dx * x + at.sx * y + at.ux * z, at.y + at.dy * x + at.sy * y + at.uy * z, at.z + at.dz * x + at.sz * y + at.uz * z);
      };
      const main = [];
      for (let i = 0; i < N; i++) {
        const u = i / (N - 1), j1 = i ? E.jag : 0;
        const q = [u * span + rnd() * j1 * 0.6, reach * Math.pow(u, 0.8) + rnd() * j1, rnd() * j1];
        main.push(q); put(f.pts[i], ...q);
      }
      for (let b = 1; b < PARTS; b++) {
        const from = main[b * 3], lean = b === 1 ? 0.7 : -0.5;
        for (let i = 0; i < N; i++) {
          const u = i / (N - 1), j1 = i ? E.jag * 0.6 : 0;
          put(f.pts[b * N + i], from[0] + u * span * 0.4 + rnd() * j1, from[1] + u * reach * lean + rnd() * j1, from[2] + rnd() * j1);
        }
      }
    }
    function draw(f, used, alpha, K) {
      for (const [wide, color, strength, px] of [[1, r.a, 1, E.minWidth], [4, r.b, 0.25, E.minWidth * 3]]) {
        for (let part = 0; part < PARTS; part++, used++) {
          for (let i = 0; i < N; i++) {
            const u = i / (N - 1), k = part * N, half = 0.04 * E.thickness * wide * K * (1 - 0.7 * u) * (part ? 0.6 : 1);
            kit.vertex(r, used * N + i, f.pts[k + i], f.pts[k + Math.max(i - 1, 0)], f.pts[k + Math.min(i + 1, N - 1)], half, color, u * 6,
              alpha * strength * (1 - smooth(0.6, 1, u)), 0, px);
          }
        }
      }
      return used;
    }
    function make(f, seed) { f.seed = seed; f.angle = Math.random() * 6.2832; f.size = 0.6 + 0.6 * Math.random(); f.shape = -1; }

    function lay(ctx, seg) {
      if (!onPath() || !(E.spacing > 0) || seg.t0 < E.delay) return;
      const K = ctx.path.unit * E.scale;
      debt += seg.moved / (K * E.spacing) * (ctx.density === undefined ? 1 : ctx.density);      // a beam is sparser further out
      for (let n = Math.min(SLOTS, Math.floor(debt)); n > 0; n--) {
        const part = Math.random(), i = next++ % SLOTS, f = slots[i] || (slots[i] = newFork());
        make(f, Math.floor(Math.random() * 997));
        ctx.path.sample(seg.s0 + seg.moved * part, f.at);
        f.born = seg.t0 + (ctx.clock - seg.t0) * part; f.a = ctx.alpha;
      }
      debt %= 1;
    }
    function step(ctx) {
      const t = ctx.clock - E.delay;
      if (t < 0 || (s0 < 0 && !ctx.live)) return !ctx.live;
      if (s0 < 0) s0 = ctx.path.flown;
      time.value = t;
      const K = ctx.path.unit * E.scale, shift = E.offset * ctx.path.unit;
      let used = 0, alive = false;
      if (onPath()) {
        for (const f of slots) {
          const age = ctx.clock - f.born;
          if (age < 0 || age >= E.life) continue;
          alive = true;
          // now and then a frozen fork strikes again, in a new shape, each at its own times
          const beat = age * E.restrike + f.seed * 0.137, again = E.restrike > 0 && age > E.crackle && beat % 1 < E.strike * E.restrike;
          const n = again ? Math.floor(age * E.rate) : Math.floor(E.crackle * E.rate) + Math.floor(E.restrike > 0 ? Math.max(0, beat) : 0) * 31;
          const crackling = age < E.crackle ? Math.floor(age * E.rate) : n;
          if (crackling !== f.shape) { f.shape = crackling; shape(f, crackling, K, shift); }
          const bright = again ? 1 : 1 - (1 - E.settle) * smooth(0, E.crackle, age);
          used = draw(f, used, bright * (1 - smooth(0.5, 1, age / E.life)) * f.a * E.opacity, K);
        }
      } else if (ctx.headAlpha > 0) {
        alive = true;
        const n = Math.floor(t * E.rate);
        for (let i = 0; i < E.count; i++) {
          const f = slots[i] || (slots[i] = newFork());
          if (f.shape !== n) { make(f, i * 131 + n * 7); f.angle = i * 2.4 + hash(f.seed) * 1.5; f.shape = n; f.back = (0.5 + hash(f.seed + 2)) * E.length * 0.4; }
          Object.assign(f.at, ctx.path.sample(Math.max(s0, ctx.path.flown - f.back * K), f.at));
          shape(f, n, K, shift);
          used = draw(f, used, ctx.headAlpha * E.opacity * Math.min(1, (ctx.path.flown - s0) / K / E.length), K);
        }
      }
      kit.finish(r, used * N);
      r.geo.setDrawRange(0, used * (N - 1) * 6);
      r.mesh.visible = used > 0;
      return !ctx.live && !alive;
    }
    function clear() { if (r) r.mesh.visible = false; slots.length = 0; next = 0; debt = 0; s0 = -1; }
    return Object.freeze({
      start(effect) {
        E = effect;
        const k = JSON.stringify(effect);
        if (k !== key) {
          key = k; kit.dispose();
          r = kit.make(N, { time, c1: E.color, c2: E.glowColor, flow: 4, sharp: 2, grain: 0 }, (onPath() ? SLOTS : E.count) * PARTS * 2);
        }
        clear();
      },
      life: () => (onPath() ? E.life : 0), lay, step, clear,
      dispose() { kit.dispose(); r = null; key = ''; }
    });
  }
  STS.view.createForks = createForks;
})(typeof globalThis !== 'undefined' ? globalThis : window);
