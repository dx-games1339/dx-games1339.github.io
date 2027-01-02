/* The phase player: draws the effects of one phase of a projectile (data/projectile-format.js), a port of Scaling Arena's effect engine
   (docs/reference/scaling_arena_.html: playFx, flashFx, emitOne). The player plays the timed effects and emitters, the charge part what stays for a whole
   charge, and the travel part what rides on a flying shot. createBolts (lightning) and createLensStore (lens spheres) are shared by the latter two of one engine.
   Needs three.js (T). The particles and lights are the effects engine's own, handed in.

   STS.view.createPhasePlayer({ T, spawn, Kat, Kp, rndVec, rmK, smoke, emit, smokeRand, smokeScale }) -> { play(effects, ctx), travel(effects, ctx), step(dt), reset(), pending() }
     smoke(owner, on), emit(handle, fn)   the engine's smoke slots (setting maxSmokes): one slot per smoke effect;  smokeRand(c0, c1, r)   random puff colour
     smokeScale      the size of a whole smoke emitter (view.smoke.scale), for start positions; the pools scale sizes and speeds themselves
     spawn, rndVec   the engine's particle pools
     Kat / Kp(pos, wp)   effect and particle scale at a point;  rmK() the share of particles to make (reduced motion)
     ctx = { dir: unit vector along the shot, pos(): where the effects are now (a fresh vector), speed: the shot's speed in u/s, wp: K limits, owner: the craft the smoke counts against }
     At a hit (Contact, Exit) also: normal(): the surface normal (halo offsets lie along it, particle distances are x K);  cap(capRef, k): the size factor of a halo with capRef;
     slot: the smoke slot to use instead of a new one;  alive(): false ends what has not played yet;  muted(): true holds particles and smoke back while the clock runs.
   An effect with a delay or a duration plays on the clock of step(dt), so a paused engine holds it.

   STS.view.createTravelFx({ T, sprite(), removeSprite(s), ribbon(cap), removeRibbon(r), ribVert, ribFinish, viewWidth(d) })
     -> { start(effects, shipColor), step(o, dt) -> the trails are gone, close(o, dt), stop(), clear(), dispose() }
   STS.view.createChargeFx({ T, sprite(), removeSprite(s), ribbon(cap), removeRibbon(r), ribVert, ribFinish, kat(pos), pixel(pos) = world units a screen pixel covers there })
     -> { start(effects, points), step(o), fade(o, since), hasLaser(), clear(), dispose() }: the halos and aiming lasers of one pre-launch phase.
   Its particles and smoke are emitters like those of a flying shot: play them with travel(), for preLead seconds.

   The travel phase of one shot slot; its sprites and ribbons are made when first needed and reused by later shots.
     o = { pos: the shot's nose, core: the centre of its core, dir, k: effect K, distance: camera to the path, alpha: the shot's strength }
     step moves the halos (hidden after stop) and lays and draws the trails, which outlive the shot; close lays the last point of a trail.

   As in the Arena: flashes sit at the effect K of their place, particles (size, and speed given as "u/s × κ") at the particle K, and the
   distance to a target is not scaled at launch. Smoke follows particle K in every phase (D45): puff
   size, speed (stored in u/s, P7), target distance, scatter, lift, drift and start scatter. STS.view.phaseMath holds the two pure parts, for the tests. */
(function (root) {
  'use strict';
  const STS = root.STS = root.STS || {};
  STS.view = STS.view || {};

  /** How long an emitter emits: path motion needs a time span to spread over. */
  const TRAIL_MOST = 600;                             // particles of one per-distance emitter in one frame, so that a long frame cannot flood the pool
  const emitTime = E => (E.dur > 0 ? E.dur : E.motion === 'path' ? 1 : 0);
  /** Particles or puffs due by the time t of an emitter lasting dur. 'fade': the rate falls linearly to zero, with the same total. */
  function emitted(E, count, t, dur) {
    const x = Math.min(Math.max(0, t), dur);
    return E.taper === 'fade' ? count * (2 * x / dur - x * x / (dur * dur)) : count * x / dur;
  }

  /** Size factor of a pulsing halo, t s after it appeared (1 without a pulse): from pulseMin up to 1 and back, `pulse` times a second. */
  const pulseOf = (E, t) => (E.pulse > 0 ? E.pulseMin + (1 - E.pulseMin) * (0.5 - 0.5 * Math.cos(6.2832 * E.pulse * t)) : 1);
  const TRAIL_POINTS = 160;
  const HALO_TAIL = 0.35;                               // s a halo with an end opacity takes to go out after its duration
  const SWEEP_STEPS = 64;                              // pieces a beam's path is laid in, each with its own strength
  const DRIFT_POINTS = 6;
  const JAGGED_POINTS = 1280;                          // a dissipating trail lays a point every kink, so it needs far more
  /** n places the aiming laser searches, as offsets { a, b } (tangents) across the line to the target, inside a cone of half-angle spreadDeg.
      Each lies well off the line and about across from the one before, so that every move shows. clear(a, b) refuses a place on the target. */
  function seekPoints(n, spreadDeg, rand, clear) {
    const out = [];
    let turn = rand() * 6.2832;
    for (let i = 0; i < n; i++) {
      let p;
      for (let tries = 0; tries < 16; tries++) {
        const r = Math.tan(spreadDeg * Math.PI / 180 * (0.45 + 0.55 * rand())), at = tries < 8 ? turn + Math.PI / 2 + Math.PI * rand() : 6.2832 * rand();      // across first, then anywhere
        p = { a: r * Math.cos(at), b: r * Math.sin(at), at };
        if (!clear || clear(p.a, p.b)) break;
      }
      turn = p.at; out.push({ a: p.a, b: p.b });
    }
    return out;
  }
  // The aiming laser's speed as it reaches a point, as a share of the average speed of the move: above 0, so it never stops.
  const LASER_END_SPEED = 0.15;
  // How far the ray keeps moving about the target after the seek (share of the offsets of the searched points).
  const LASER_SWAY = 0.06;
  const ON_TARGET = Object.freeze({ a: 0, b: 0 });
  /** Way done (0 to 1) after the share x of a move: fast at first, then slowing to LASER_END_SPEED. */
  const laserEase = x => LASER_END_SPEED * x + (1 - LASER_END_SPEED) * (1 - Math.pow(1 - x, 3));
  const between = (from, to, m) => ({ a: from.a + (to.a - from.a) * m, b: from.b + (to.b - from.b) * m });
  /** The aiming laser t s into a charge of `time` s: { a, b } where it points (0, 0 = the target).
      Seeking: it moves from point to point without a rest, arriving on the target as the seek ends. Then it makes small moves about the target,
      is on it again at the shot, and goes on moving while it fades (t past time). */
  function laserState(E, points, t, time, scale) {
    const seek = Math.min(E.seek * scale, time), n = points.length, adjust = time - seek;
    if (!n || !(seek > 0)) return { a: 0, b: 0 };
    const hop = seek / n;
    if (t < seek) {
      const at = t / hop, i = Math.min(n - 1, Math.floor(at));
      return between(points[i], points[i + 1] || ON_TARGET, laserEase(Math.min(1, at - i)));
    }
    // Whole moves only between the seek and the shot, so that the last one ends on the target.
    const moves = adjust > 0 ? Math.max(2, Math.round(adjust / hop)) : 0, len = moves ? adjust / moves : hop;
    const spot = k => {
      if (k === 0 || k === moves) return ON_TARGET;
      const p = points[(k - 1) % n], s = n === 1 && k % 2 === 0 ? -LASER_SWAY : LASER_SWAY;
      return { a: p.a * s, b: p.b * s };
    };
    const at = (t - seek) / len, k = Math.floor(at);
    return between(spot(k), spot(k + 1), laserEase(at - k));
  }
  // ---- lasers on one target do not add up. The ribbons are drawn additively, so each one gives only what it has above the earlier
  // rays of its target at that pixel: the sum is then the strongest of them. The earlier rays are handed to its shader as screen lines.
  const MAX_OTHERS = 12;
  /** groups: for each target the list of its rays. Gives [ray, earlier rays] pairs. */
  const earlierRays = groups => [].concat(...groups.map(rays => rays.map((r, i) => [r, rays.slice(Math.max(0, i - MAX_OTHERS), i)])));
  function createLaserBlend(T) {
    const HEAD = `
uniform float uAspect; uniform int uOthers; uniform vec4 uLine[${MAX_OTHERS}]; uniform vec3 uSize[${MAX_OTHERS}]; varying vec4 vClip;
float othersAlpha() {
  vec2 p = vClip.xy / vClip.w * vec2(uAspect, 1.0); float most = 0.0;
  for (int i = 0; i < ${MAX_OTHERS}; i++) {
    if (i >= uOthers) break;
    vec2 a = uLine[i].xy, d = uLine[i].zw - a; float t = dot(p - a, d) / max(dot(d, d), 1e-12);
    if (t < 0.0 || t > 1.0) continue;
    float f = clamp(1.0 - length(p - a - d * t) / max(mix(uSize[i].x, uSize[i].y, t), 1e-6), 0.0, 1.0);
    most = max(most, f * f * (3.0 - 2.0 * f) * uSize[i].z);
  }
  return most;
}
`;
    /** Changes the material of a ribbon that is to be a laser ray. */
    function patch(mat) {
      Object.assign(mat.uniforms, { uAspect: { value: 1 }, uOthers: { value: 0 },
        uLine: { value: Array.from({ length: MAX_OTHERS }, () => new T.Vector4()) }, uSize: { value: Array.from({ length: MAX_OTHERS }, () => new T.Vector3()) } });
      mat.vertexShader = 'varying vec4 vClip;\n' + mat.vertexShader.replace(/\}\s*$/, ' vClip = gl_Position; }');
      mat.fragmentShader = HEAD + mat.fragmentShader.replace('f * vA);', 'max(0.0, f * vA - othersAlpha()));');
      return mat;
    }
    const a = new T.Vector3(), b = new T.Vector3();
    /** A ray { from, to, w0, w1 (half widths, world), alpha } as the camera sees it, or null when it is wholly behind the camera. */
    function onScreen(camera, r) {
      a.copy(r.from).applyMatrix4(camera.matrixWorldInverse); b.copy(r.to).applyMatrix4(camera.matrixWorldInverse);
      const near = -camera.near, za = a.z, zb = b.z;
      if (za > near && zb > near) return null;
      let w0 = r.w0, w1 = r.w1;
      if (za > near) { const k = (near - za) / (zb - za); a.lerp(b, k); w0 += (w1 - w0) * k; }
      else if (zb > near) { const k = (near - zb) / (za - zb); b.lerp(a, k); w1 += (w0 - w1) * k; }
      const half = camera.projectionMatrix.elements[5];                  // screen heights of half a picture per world unit at distance 1
      w0 *= half / -a.z; w1 *= half / -b.z;
      a.applyMatrix4(camera.projectionMatrix); b.applyMatrix4(camera.projectionMatrix);
      return { line: [a.x * camera.aspect, a.y, b.x * camera.aspect, b.y], w0, w1, alpha: r.alpha };
    }
    /** Every frame, after the rays are placed. groups: for each target its rays, each with its ribbon material in `mat`. */
    function link(camera, groups) {
      camera.updateMatrixWorld();
      camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
      for (const [ray, others] of earlierRays(groups)) {
        const u = ray.mat.uniforms;
        let n = 0;
        for (const o of others) {
          const s = onScreen(camera, o);
          if (!s) continue;
          u.uLine.value[n].set(...s.line); u.uSize.value[n].set(s.w0, s.w1, s.alpha); n++;
        }
        u.uOthers.value = n; u.uAspect.value = camera.aspect;
      }
    }
    return Object.freeze({ patch, link });
  }

  const RAY_POINTS = 24;
  // The ribbon shader fades to nothing towards both edges, so a ray about a pixel wide breaks into dashes: never narrower than this, to each side.
  const RAY_MIN_PX = 1.5;

  /** Energy streaming in towards `centre` and spiralling into it (port of the Arena's accumInflow).
      it = { E, acc }; o = { centre, k: effect K, raw: 0 to 1 of the effect's own duration, ramp: share of the full rate, vel: added to every particle,
      span: the duration in s, given before launch only: E.speedRamp then raises the speed of every particle, new and in flight, over it }.
      kit needs T, spawn, rndVec, rmK. */
  const INFLOW_MOST = 120;                            // particles of one effect in one frame, so that a long frame cannot flood the pool
  const AT_ONCE = 1e-6;                               // s: a speed profile that only accelerates (fxMath.profDist) has no first leg to speak of
  /** The speed-up of a particle born at share `s` of a phase of `span` s, whose speed grows evenly from 1x to `top` x over the phase.
      way: s the particle would need at 1x -> { now: the factor at birth, life: s it needs, gain: factor per s, top }. */
  function speedUp(top, s, span, way) {
    const now = 1 + (top - 1) * s, gain = (top - 1) / span, left = span * (1 - s), ramped = now * left + 0.5 * gain * left * left;
    const life = way < ramped ? (Math.sqrt(now * now + 2 * gain * way) - now) / gain : left + (way - ramped) / top;
    return { now, life, gain, top };
  }
  function inflow(kit, it, o, dt) {
    const E = it.E, T = kit.T, k = o.k, p = Math.pow(Math.min(1, Math.max(0, o.raw)), E.curve), at = end => 1 + (end - 1) * p;
    const rnd = r => 1 + r * (Math.random() * 2 - 1);
    const ramped = o.span > 0 && E.speedRamp > 1, done = Math.min(1, Math.max(0, o.raw));
    it.acc = Math.min(INFLOW_MOST, it.acc + E.rate * at(E.endRate) * o.ramp * kit.rmK() * dt);
    while (it.acc >= 1) {
      it.acc -= 1;
      const R = E.radius * at(E.endRadius) * k, dir = kit.rndVec(), d = R + E.reach * at(E.endReach) * k * (1 - E.randReach * Math.random());
      const sp = Math.max(0.05, E.speed * at(E.endSpeed) * k * rnd(E.randSpeed));
      const swirl = new T.Vector3().crossVectors(dir, kit.rndVec()).normalize().multiplyScalar(sp * E.swirl * at(E.endSwirl) * rnd(E.randSwirl));
      const pos = o.centre.clone().addScaledVector(dir, d).addScaledVector(kit.rndVec(), E.randTarget * k), vel = dir.clone().multiplyScalar(-sp).add(swirl);
      if (o.vel) vel.add(o.vel);
      const way = (d - R * 0.85) / sp, up = ramped ? speedUp(E.speedRamp, done, o.span, way) : null;
      if (up) vel.multiplyScalar(up.now);
      const size = E.size * at(E.endPSize) * k * rnd(E.randSize), life = Math.max(0.15, up ? up.life : way), op = E.opacity * at(E.endOpacity) * rnd(E.randOpacity);
      const color = new T.Color(E.color).lerp(new T.Color(E.colorEnd), p).lerp(new T.Color('#ffffff'), Math.random() * E.randWhite);
      // a ramped particle keeps its path and runs along it ever faster: the pool's speed profile, from the speed it is born with
      let profile = [];
      if (up) {
        const v = Math.hypot(vel.x, vel.y, vel.z), per = v / up.now;
        // born at top speed it must not accelerate: profDist ignores a cap that is not above the speed
        const acc = up.top - up.now > 1e-3 ? per * up.gain : 0;
        profile = [undefined, 0, 0, AT_ONCE, 0, 0, 0, 0, undefined, { t1: 0, vT: v, acc, cap: per * up.top }];
      }
      kit.spawn(pos, vel, size, size * E.sizeEnd, life, color, true, op, 0, 0, ...profile);
      const g = E.glow * at(E.endGlow);
      if (g > 0) kit.spawn(pos, vel, size * g, size * E.sizeEnd * g, life, E.glowColor, true, op * E.glowOp, 0, 0, ...profile);
    }
  }
  const smooth = (a, b, x) => { const s = Math.min(1, Math.max(0, (x - a) / (b - a))); return s * s * (3 - 2 * s); };

  // ---- lightning arcs (reference boltPath, boltBurst, stepBolts) and heat-wave lens spheres (reference rtGrow, stepCharges)
  const ARC_CAP = 84;                                // arcs alive at once in one engine, before the quality share: each is two ribbons
  const LENS_CAP = 24;                               // lens spheres alive at once, likewise; the lens pass has 40 slots, blasts first
  const ARC_POINTS = 33;                             // 5 control points, subdivided 3 times
  const CALM_PERIOD = 0.34;                          // reduced motion: s between new shapes at least, with no dark pause
  /** A jagged path from a to b (unit reach), bowed sideways by the share `bow` of its length. */
  function boltPath(a, b, jag, bow, rndVec) {
    const side = rndVec().cross(b.clone().sub(a)).normalize(), h = a.distanceTo(b) * bow;
    let pts = [0, 1, 2, 3, 4].map(i => a.clone().lerp(b, i / 4).addScaledVector(side, Math.sin(Math.PI * i / 4) * h).addScaledVector(rndVec(), i % 4 ? jag * 0.3 : 0));
    for (let level = 0; level < 3; level++) {
      const out = [pts[0]];
      for (let i = 1; i < pts.length; i++) {
        const p = pts[i - 1], q = pts[i];
        out.push(p.clone().lerp(q, 0.5).addScaledVector(rndVec(), p.distanceTo(q) * jag * 0.6), q);
      }
      pts = out;
    }
    return pts;
  }

  /** The arcs of one engine, shared by its charges and shots. kit = { T, sprite(), removeSprite(s), ribbon(cap), removeRibbon(r), ribVert, ribFinish, rndVec, rmK(), quality() }.
      make(E) -> { step(o), stop() }; o = { pos: the centre, k: effect K, dt, pre, share: 0 to 1 of the charge }. Arcs and flashes are pooled. */
  function createBolts(kit) {
    const idle = [], idleFlash = [];
    let used = 0;
    const rnd = r => 1 + r * (Math.random() * 2 - 1);
    const hide = arc => arc.ribs.forEach(r => { r.geo.setDrawRange(0, 0); r.mesh.visible = false; });
    function take() {
      const arc = idle.pop() || { ribs: [0, 1].map(() => { const r = kit.ribbon(ARC_POINTS); r.mesh.renderOrder = 21; return r; }) };
      used++; arc.pts = null; return arc;
    }
    function make(E) {
      const arcs = [];
      let flash = null, t = 0, wait = 0, life = 0, col = null, at = null;
      /** New shapes: the main arcs chain into each other, the tendrils fork off them. */
      function burst() {
        const main = Math.min(arcs.length, Math.round(E.strands)), pick = () => kit.rndVec().multiplyScalar(0.35 + 0.65 * Math.random()), paths = [];
        let end = pick();
        arcs.forEach((arc, i) => {
          let a, b, w = 1;
          if (i < main) { a = i && Math.random() < 0.7 ? end : pick(); b = pick(); end = b; w = 0.6 + 0.6 * Math.random(); }
          else {
            const src = paths[Math.floor(Math.random() * main)];
            a = src[Math.floor(Math.random() * ARC_POINTS)]; b = a.clone().addScaledVector(a.clone().normalize().add(kit.rndVec()), 0.35 + 0.3 * Math.random()); w = 0.3;
          }
          arc.pts = boltPath(a, b, E.jag, i < main ? E.curl * (Math.random() * 1.4 - 0.7) : 0, kit.rndVec); arc.w = w; arc.ph = Math.random() * 6.28;
          paths.push(arc.pts);
        });
      }
      function step(o) {
        if (!flash) {                                      // first step: take what the limit still allows
          flash = idleFlash.pop() || kit.sprite(); flash.material.color.set(E.glowColor); col = new kit.T.Color(); at = [];
          const want = Math.max(1, Math.round((Math.round(E.strands) + Math.round(E.tendrils)) * kit.rmK()));
          const room = Math.max(0, Math.floor(ARC_CAP * kit.quality()) - used);
          for (let i = 0; i < Math.min(want, room); i++) arcs.push(take());
        }
        t += o.dt; wait -= o.dt;
        if (wait <= 0) {
          burst(); t = 0; life = E.life * rnd(E.randTime);
          wait = life + E.gap * rnd(E.randTime) / (o.pre ? 1 + (E.endRate - 1) * o.share : 1);
          if (kit.rmK() < 1) life = wait = Math.max(CALM_PERIOD, wait);
        }
        const live = t < life, fade = live ? 1 : t < life + E.after ? 0.22 * (1 - (t - life) / E.after) : 0;
        const R = E.radius * o.k * (o.pre ? E.from + (1 - E.from) * o.share : 1);
        flash.visible = E.flash > 0 && fade > 0;
        flash.position.copy(o.pos); flash.scale.setScalar(Math.max(1e-3, R * E.flash)); flash.material.opacity = 0.45 * fade * E.opacity * kit.rmK();
        for (const arc of arcs) {
          if (!arc.pts || !fade) { hide(arc); continue; }
          for (let i = 0; i < ARC_POINTS; i++) {
            if (live && o.dt > 0) arc.pts[i].addScaledVector(kit.rndVec(), E.crawl * o.dt * 1.5);
            (at[i] || (at[i] = arc.pts[i].clone())).copy(arc.pts[i]).multiplyScalar(R).add(o.pos);
          }
          arc.ribs.forEach((r, layer) => {                 // the wide glow, then the core on it
            col.set(layer ? E.color : E.glowColor).multiplyScalar(E.bright);
            r.mesh.visible = true;
            for (let i = 0; i < ARC_POINTS; i++) {
              const u = i / (ARC_POINTS - 1), taper = Math.min(1, 4 * Math.sin(Math.PI * u) + 0.15), lump = 1 + E.lumps * (0.7 * Math.sin(u * 17 + arc.ph) + 0.5 * Math.sin(u * 41 + arc.ph * 3));
              const w = E.width * o.k * arc.w * taper * Math.max(0.15, lump) * (layer ? 0.5 : 0.5 * E.glow);
              kit.ribVert(r, i, at[i], at[Math.max(0, i - 1)], at[Math.min(ARC_POINTS - 1, i + 1)], w, col, E.opacity * fade * (layer ? 1 : 0.45));
            }
            kit.ribFinish(r, ARC_POINTS);
          });
        }
      }
      function stop() {
        for (const arc of arcs.splice(0)) { hide(arc); idle.push(arc); used--; }
        if (flash) { flash.visible = false; idleFlash.push(flash); flash = null; }
        t = 0; wait = 0;
      }
      return { step, stop };
    }
    function dispose() {
      for (const arc of idle.splice(0)) arc.ribs.forEach(kit.removeRibbon);
      for (const f of idleFlash.splice(0)) kit.removeSprite(f);
    }
    return Object.freeze({ make, dispose, used: () => used });
  }

  /** Radius share of a lens sphere at the share k of its life: a = 0 linear, a < 0 fast start, a > 0 fast end. */
  const lensGrow = (k, a) => Math.pow(k, a >= 0 ? 1 + 3 * a : 1 / (1 - 3 * a));
  /** The lens spheres of one engine. They follow their charge's centre while it lasts, then stay put until they have faded out.
      kit = { kat(pos), rmK(), quality() }. list() -> what the lens pass draws: { center, R, k, strength, fade }. */
  function createLensStore(kit) {
    const live = [];
    return Object.freeze({
      /** held: the sphere does not age or grow; it stays at its radius until dropped. -> the sphere, or null when the limit is reached. */
      spawn(E, at, owner, wp, held) {
        if (live.length >= Math.floor(LENS_CAP * kit.quality())) return null;
        const l = { E, owner, wp, held: !!held, center: at.clone(), t: 0, share: 1, strength: E.strength * kit.rmK() };
        live.push(l); return l;
      },
      shade(owner, share) { for (const l of live) if (l.owner === owner) l.share = share; },
      drop(owner) { for (let i = live.length - 1; i >= 0; i--) if (live[i].owner === owner) live.splice(i, 1); },
      follow(owner, at) { for (const l of live) if (l.owner === owner) l.center.copy(at); },
      release(owner) { for (const l of live) if (l.owner === owner) l.owner = null; },
      step(dt) { for (let i = live.length - 1; i >= 0; i--) { if (live[i].held) continue; live[i].t += dt; if (live[i].t >= live[i].E.life) live.splice(i, 1); } },
      list: () => live.map(l => {
        const k = l.held ? 0 : l.t / l.E.life, size = l.held ? 1 : 0.04 + 0.96 * lensGrow(k, l.E.accel);
        return { center: l.center, R: Math.max(1e-3, l.E.radius * kit.kat(l.center, l.wp) * size), k, strength: l.strength * l.share, fade: l.E.fade, softness: l.E.softness || 0 };
      }),
      reset() { live.length = 0; }
    });
  }

  /** The effects of a pre-launch phase. Unlike a timed flash they stay for the whole charge, and grow, brighten and change colour with it. */
  function createChargeFx(kit) {
    const storms = [], waves = [], owner = {};           // lightning and lens effects of the running charge
    const stopStorms = () => { for (const s of storms) s.arcs.stop(); if (kit.lens) kit.lens.release(owner); };
    const halos = [], end = new kit.T.Color();          // pooled; the first n are in use
    const lasers = [];                                   // pooled too; the first m are in use
    const balls = { ball: [], core: [] }, used = [], flows = [];   // forming balls and cores (pooled by shape), and the inflows
    let n = 0, m = 0, last = 0;
    let up = null, core = null;                          // made when a core first forms
    function hideBalls() { for (const b of used) b.mesh.visible = false; }
    function hideLaser(l) { l.shown = false; l.rb.geo.setDrawRange(0, 0); l.rb.mesh.visible = false; }
    function clear() { stopStorms(); storms.length = 0; waves.length = 0; for (const h of halos) h.spr.visible = false; lasers.forEach(hideLaser); hideBalls(); used.length = 0; flows.length = 0; n = 0; m = 0; last = 0; }
    /** points(E) -> where a laser searches (phaseMath.seekPoints) */
    function start(effects, points) {
      clear();
      const taken = { ball: 0, core: 0 };
      for (const E of effects) {
        if (E.type === 'accpart') flows.push({ E, acc: 0 });
        if (E.type === 'lightning') storms.push({ E, arcs: kit.bolts.make(E) });
        if (E.type === 'lens') waves.push({ E, acc: E.interval });          // the first sphere appears as the delay ends
        if (E.type === 'accum') {
          const pool = balls[E.shape], i = taken[E.shape]++;
          const b = pool[i] || (pool[i] = { mesh: kit.ball(E.shape) });
          b.E = E; used.push(b);
        }
        if (E.type === 'laser') {
          const l = lasers[m] || (lasers[m] = { rb: kit.ribbon(RAY_POINTS), col: new kit.T.Color(),
            p: new kit.T.Vector3(), prv: new kit.T.Vector3(), nxt: new kit.T.Vector3() });
          m++; l.E = E; l.col.set(E.color); l.points = points(E);
        }
        if (E.type !== 'halo') continue;
        const h = halos[n] || (halos[n] = { spr: kit.sprite() }); n++; h.E = E;
      }
    }
    /** The ray from the muzzle to `to`, of even width on screen (effect K along it). */
    function ray(l, o, to, alpha) {
      const E = l.E, at = (i, out) => out.copy(o.pos).lerp(to, Math.pow(i / (RAY_POINTS - 1), 1.5));
      l.rb.mesh.visible = true;
      for (let i = 0; i < RAY_POINTS; i++) {
        at(i, l.p); at(Math.max(0, i - 1), l.prv); at(Math.min(RAY_POINTS - 1, i + 1), l.nxt);
        const w = Math.max(0.5 * E.width * kit.kat(l.p, o.wp), RAY_MIN_PX * kit.pixel(l.p));
        kit.ribVert(l.rb, i, l.p, l.prv, l.nxt, w, l.col, alpha);
        if (i === 0) l.w0 = w;
        if (i === RAY_POINTS - 1) l.w1 = w;
      }
      l.from = o.pos; l.to = to; l.alpha = alpha; l.shown = true;
      kit.ribFinish(l.rb, RAY_POINTS);
    }
    /** After the shot: the lasers fade, still moving about the target, and the halos go. since = seconds after the shot; false when nothing is left. */
    function fade(o, since) {
      for (let i = 0; i < n; i++) halos[i].spr.visible = false;
      hideBalls(); stopStorms();
      let left = false;
      for (let i = 0; i < m; i++) {
        const l = lasers[i], share = l.E.fadeOut > 0 ? 1 - since / l.E.fadeOut : 0;
        if (share > 0) { left = true; const s = laserState(l.E, l.points, o.time + since, o.time, o.scale); ray(l, o, o.aim(s.a, s.b), l.E.opacity * share); } else hideLaser(l);
      }
      return left;
    }
    /** o = { pos: the muzzle, dir: to the target, k: effect K, t: seconds charged, share: 0 to 1 of the charge, scale: 1,
        time: the charge's length, wp: the look (core size), and for a laser aim(a, b) -> where the ray ends when offset that much from the target } */
    function step(o) {
      for (let i = 0; i < m; i++) {
        const l = lasers[i], s = laserState(l.E, l.points, o.t, o.time, o.scale);
        ray(l, o, o.aim(s.a, s.b), l.E.opacity);
      }
      // A forming core sits behind the muzzle and moves the effect centre with it: halos and the inflow follow.
      let centre = o.pos;
      for (const b of used) {
        const E = b.E, mesh = b.mesh, t = o.t - E.delay * o.scale;
        mesh.visible = t >= 0 && !(E.delay > o.stop);      // o.stop: effects not started by then never start (a lost charge)
        if (!mesh.visible) continue;
        const g = E.from + (1 - E.from) * o.share;
        mesh.position.copy(o.pos);
        if (E.shape === 'core') {
          const r = o.wp.coreRadius * o.k * g, len = o.wp.coreLen * o.k * g;
          if (!up) { up = new kit.T.Vector3(0, 1, 0); core = new kit.T.Vector3(); }
          mesh.quaternion.setFromUnitVectors(up, o.dir); mesh.scale.set(r, len, r);
          mesh.position.addScaledVector(o.dir, -0.5 * len); centre = core.copy(mesh.position);
        } else mesh.scale.setScalar(Math.max(1e-3, E.radius * o.k * g));
        mesh.material.color.set(E.color).lerp(end.set(E.colorEnd), o.share);
      }
      const dt = Math.max(0, o.t - last); last = o.t;
      for (const f of flows) {
        const from = f.E.delay * o.scale, since = o.t - from;
        if (since < 0 || f.E.delay > o.stop) continue;
        const span = Math.max(0.05, o.time - from);
        inflow(kit, f, { centre, k: o.k, raw: since / span, span, ramp: f.E.ramp > 0 ? smooth(0, f.E.ramp, o.share) : 1 }, Math.min(dt, since));
      }
      for (const s of storms) if (o.t >= s.E.delay * o.scale && !(s.E.delay > o.stop)) s.arcs.step({ pos: centre, k: o.k, dt, pre: true, share: o.share });
      if (waves.length) {
        kit.lens.follow(owner, centre);
        for (const w of waves) {
          const since = o.t - w.E.delay * o.scale;
          if (since < 0 || w.E.delay > o.stop) continue;
          w.acc = Math.min(w.acc + Math.min(dt, since), 3 * w.E.interval);          // a long frame does not flood the view
          while (w.acc >= w.E.interval) { w.acc -= w.E.interval; kit.lens.spawn(w.E, centre, owner, o.wp); }
        }
      }
      for (let i = 0; i < n; i++) {
        const { E, spr } = halos[i], since = o.t - E.delay * o.scale;
        spr.visible = since >= 0 && !(E.delay > o.stop);
        if (!spr.visible) continue;
        spr.position.copy(centre).addScaledVector(o.dir, E.offset * o.k);
        spr.scale.setScalar(Math.max(1e-3, E.size * o.k * (E.sizeFrom + (1 - E.sizeFrom) * o.share) * pulseOf(E, since)));
        spr.material.color.set(E.color).lerp(end.set(E.colorEnd), o.share);
        spr.material.opacity = E.opacity * (E.opFrom + (1 - E.opFrom) * o.share);
      }
    }
    function dispose() {
      clear();
      for (const h of halos) kit.removeSprite(h.spr);
      for (const l of lasers) kit.removeRibbon(l.rb);
      for (const pool of [balls.ball, balls.core]) { for (const b of pool) kit.removeBall(b.mesh); pool.length = 0; }
      halos.length = 0; lasers.length = 0;
    }
    /** The rays now drawn, for createLaserBlend.link. */
    const rays = () => lasers.slice(0, m).filter(l => l.shown).map(l => ({ mat: l.rb.mat, from: l.from, to: l.to, w0: l.w0, w1: l.w1, alpha: l.alpha }));
    return Object.freeze({ start, step, fade, clear, dispose, rays, hasLaser: () => m > 0 });
  }

  function createTravelFx(kit) {
    const T = kit.T, halos = [], ribs = [];              // pools; the first nH / nR are in use
    const tail = new T.Vector3(), cur = new T.Vector3(), prv = new T.Vector3(), nxt = new T.Vector3(), tint = new T.Color();
    const storms = [];                                    // lightning arcs of the flying shot
    const spheres = [], lensAt = new T.Vector3();         // distortion spheres of the flying shot; each effect owns its own
    let nH = 0, nR = 0, nC = 0, clock = 0, live = false;
    const comets = [];
    // effects that follow the flight (wake, bowwave, arcs, neck, plasmacore, wakesparks): pools by type, those in use, and the path they share
    const MAKE = { wake: 'createWake', bowwave: 'createBowWave', arcs: 'createArcs', neck: 'createNeck', plasmacore: 'createPlasmaCore', wakesparks: 'createWakeSparks', forks: 'createForks' };
    const pools = {}, flyers = [], counts = {}, HEAD_FADE = 0.25;
    let path = null, ctx = null, deadAt = -1;
    function flyer(E) {
      const pool = pools[E.type] || (pools[E.type] = []), i = counts[E.type] || 0;
      counts[E.type] = i + 1;
      const f = pool[i] || (pool[i] = STS.view[MAKE[E.type]](T, kit.scene, kit.camera));
      f.start(E); flyers.push(f);
      if (!path) { path = STS.view.createFlightPath(); ctx = { path, samples: [], n: 0, core: new T.Vector3(), dir: new T.Vector3(1, 0, 0), clock: 0, live: true, alpha: 1, headAlpha: 1, gone: 0 }; }
    }
    /** Record where the shot is; the effects leave their things along the new stretch. */
    function follow(o) {
      ctx.core.copy(o.core); ctx.dir.copy(o.dir); ctx.clock = clock; ctx.alpha = o.alpha; ctx.density = o.density === undefined ? 1 : o.density;
      ctx.reversed = !!o.reversed;               // a beam's path is laid from its far end back to the muzzle
      const seg = path.add(o.core, o.dir, clock, o.alpha, o.k);
      if (seg) for (const f of flyers) if (f.lay) f.lay(ctx, seg);
    }
    /** -> true when nothing of any of them is left */
    function fly(o) {
      if (!flyers.length) return true;
      if (live) follow(o); else if (deadAt < 0) deadAt = clock;
      ctx.clock = clock; ctx.live = live; ctx.alpha = o.alpha;
      ctx.gone = deadAt < 0 ? 0 : Math.min(1, (clock - deadAt) / HEAD_FADE);
      ctx.headAlpha = o.alpha * (1 - ctx.gone);
      let life = 0, gone = true;
      for (const f of flyers) life = Math.max(life, f.life());
      path.expire(clock, life);
      ctx.n = path.strands(ctx.samples, 1024);
      for (const f of flyers) if (!f.step(ctx)) gone = false;
      return gone;
    }
    let tightTex = null;                                  // a halo with a small bright middle and a wide faint skirt
    function tight() {
      if (tightTex) return tightTex;
      const cv = document.createElement('canvas'); cv.width = cv.height = 128;
      const cx = cv.getContext('2d'), gr = cx.createRadialGradient(64, 64, 0, 64, 64, 64);
      gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,.4)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      cx.fillStyle = gr; cx.fillRect(0, 0, 128, 128);
      return (tightTex = new T.CanvasTexture(cv));
    }
    const jagged = E => E.zigzag > 0 || E.breakup > 0 || E.spread > 1;
    // off: each point's own sideways offsets (a sharp one and a slow one) and how fast it thins, drawn when it is laid
    function newRib(cap) {
      return { cap, rb: kit.ribbon(cap), E: null, col: new T.Color(), pos: new Float32Array(cap * 3), t: new Float32Array(cap), a: new Float32Array(cap),
        off: new Float32Array(cap * 6), laid: 0, drift: new Float32Array(4), at: new T.Vector3(), head: 0, n: 0, last: -1 };
    }
    function start(effects, shipColor) {
      clear(); live = true;
      for (const E of effects) {
        if (E.type === 'halo') {
          const h = halos[nH] || (halos[nH] = { spr: kit.sprite() }); nH++;
          if (h.soft === undefined) h.soft = h.spr.material.map;
          h.spr.material.map = E.shape === 'tight' ? tight() : h.soft;
          h.E = E; h.spr.material.color.set(E.color);
          if (E.tint > 0 && shipColor) h.spr.material.color.lerp(tint.set(shipColor), E.tint);
        } else if (E.type === 'comet') (comets[nC] || (comets[nC] = STS.view.createComet(T, kit.scene, kit.camera))), comets[nC++].start(E);
        else if (MAKE[E.type]) flyer(E);
        else if (E.type === 'lightning') storms.push({ E, arcs: kit.bolts.make(E) });
        else if (E.type === 'distortion' || E.type === 'distwave') spheres.push({ E, acc: E.interval || 0, held: null });
        else if (E.type === 'ribbon') {
          const cap = jagged(E) ? JAGGED_POINTS : TRAIL_POINTS;
          if (ribs[nR] && ribs[nR].cap < cap) { kit.removeRibbon(ribs[nR].rb); ribs[nR] = null; }
          const r = ribs[nR] || (ribs[nR] = newRib(cap)); nR++;
          r.E = E; r.col.set(E.color); r.rb.mesh.visible = true;
        }
      }
    }
    const tailOf = (E, o) => tail.copy(o.pos).addScaledVector(o.dir, -E.tail * o.k);
    /** Lay a trail point. It keeps the strength the shot has here, so the trail outlives the shot's fade. */
    function lay(r, p, time, alpha) {
      if (r.n >= r.cap) { r.head = (r.head + 1) % r.cap; r.n--; }
      const j = (r.head + r.n) % r.cap; r.pos[j * 3] = p.x; r.pos[j * 3 + 1] = p.y; r.pos[j * 3 + 2] = p.z; r.t[j] = time; r.a[j] = alpha; r.n++; r.last = time;
      r.at.copy(p);
      if (!jagged(r.E)) return;
      const f = j * 6, rnd = () => Math.random() * 2 - 1, m = r.laid % DRIFT_POINTS, d = r.drift;
      if (!m) { d[0] = d[1]; d[1] = rnd(); d[2] = d[3]; d[3] = 0.4 * rnd(); }        // a new bend of the slow drift every few points
      const t = m / DRIFT_POINTS, side = r.laid++ % 2 ? -1 : 1;
      // the zig-zag, uneven in size and spacing (across the map, a little up and down, and along the way)
      r.off[f] = 0.7 * side * Math.random() + 0.6 * rnd(); r.off[f + 1] = 0.4 * rnd(); r.off[f + 5] = 0.6 * rnd();
      // the slow drift that bends it over longer stretches, and thinning
      r.off[f + 2] = d[0] + (d[1] - d[0]) * t; r.off[f + 3] = d[2] + (d[3] - d[2]) * t; r.off[f + 4] = Math.random();
    }
    /** A dissipating trail is laid by distance: a point every kink along the way, each with its share of the frame's time. */
    const gap = new T.Vector3(), mid = new T.Vector3();
    function layAlong(r, at, alpha, k) {
      if (!r.n) { lay(r, at, clock, alpha); return; }
      const step = r.E.kink * Math.max(1, k), from = r.last, dist = gap.copy(at).sub(r.at).length(), count = Math.min(r.cap, Math.floor(dist / step));
      if (!count) return;
      gap.multiplyScalar(step / dist);
      for (let i = 1; i <= count; i++) lay(r, mid.copy(r.at).add(gap), from + (clock - from) * (i * step / dist), alpha);
    }
    /** Point i of a trail as it is drawn: where it was laid, moved sideways (across the trail's direction) the more the older it is. */
    function point(r, i, out, o) {
      const j = (r.head + i) % r.cap, E = r.E;
      out.set(r.pos[j * 3], r.pos[j * 3 + 1], r.pos[j * 3 + 2]);
      if (!(E.zigzag > 0)) return out;
      // stays a line at first and bends more and more: the square of the age's share of zigTime
      const age = Math.min(1, (clock - r.t[j]) / (E.zigTime || E.fade)), sharp = age * age, slow = sharp * sharp, amp = E.zigzag * o.k, f = j * 6;
      const flat = Math.hypot(o.dir.x, o.dir.z) || 1, x = -o.dir.z / flat, z = o.dir.x / flat;
      const across = amp * (r.off[f] * sharp + r.off[f + 2] * slow), up = amp * (r.off[f + 1] * sharp + r.off[f + 3] * slow);
      const along = amp * r.off[f + 5] * sharp;
      out.x += x * across + z * along; out.y += up; out.z += z * across - x * along;
      return out;
    }
    /** One trail: true when nothing of it is left. */
    function trail(r, o) {
      const E = r.E, fade = E.fade, at = tailOf(E, o);
      if (live) {
        if (jagged(E)) layAlong(r, at, o.alpha, o.k);
        else if (clock - r.last >= Math.max(0.03, fade / 120)) lay(r, at, clock, o.alpha);
      }
      const lim = E.maxLen * kit.viewWidth(o.distance);
      while (r.n > 0) {
        const far = live && cur.fromArray(r.pos, r.head * 3).distanceTo(at) > lim;
        if (clock - r.t[r.head] > fade || far) { r.head = (r.head + 1) % r.cap; r.n--; } else break;
      }
      const n = r.n + (live ? 1 : 0);
      if (n < 2) { r.rb.geo.setDrawRange(0, 0); return !live && r.n === 0; }
      const w = E.width * o.k;
      for (let i = 0; i < n; i++) {
        const laid = i < r.n, idx = (r.head + i) % r.cap;
        if (laid) point(r, i, cur, o); else cur.copy(at);
        const age = laid ? clock - r.t[idx] : 0, kk = Math.min(1, age / fade), u = i / (n - 1);
        if (i > 0) point(r, i - 1, prv, o); else prv.copy(cur);
        if (i + 1 < r.n) point(r, i + 1, nxt, o); else nxt.copy(at);
        const s = laid ? r.a[idx] : o.alpha;                  // where the shot was fading, the trail narrows to a point and thins out
        const wide = 1 + ((E.spread || 1) - 1) * kk, thin = laid && E.breakup > 0 ? 1 - E.breakup * r.off[idx * 6 + 4] * Math.min(1, 3 * kk) : 1;
        kit.ribVert(r.rb, i, cur, prv, nxt, 0.5 * w * wide * (E.taper + (1 - E.taper) * u) * s, r.col, E.opacity * Math.pow(1 - kk, E.curve) * s * s * (3 - 2 * s) * thin);
      }
      kit.ribFinish(r.rb, n); return false;
    }
    function step(o, dt) {
      clock += dt;
      for (let i = 0; i < nH; i++) {
        const { E, spr } = halos[i];
        spr.visible = live && clock >= E.delay;
        if (!spr.visible) continue;
        spr.position.copy(o.core).addScaledVector(o.dir, E.offset * o.k);
        const jitter = E.jitter > 0 ? 1 + E.jitter * STS.view.fxRibbon.noise((clock - E.delay) * 18, i) : 1;
        spr.scale.setScalar(Math.max(1e-3, E.size * o.k * pulseOf(E, clock - E.delay) * jitter));
        spr.material.opacity = E.opacity * o.alpha;
      }
      if (live) for (let i = 0; i < nC; i++) comets[i].step(o, clock);
      if (live) for (const s of storms) if (clock >= s.E.delay) s.arcs.step({ pos: o.core, k: o.k, dt, pre: false, share: 1 });
      if (live && kit.lens) for (const s of spheres) {
        const E = s.E, since = clock - E.delay;
        if (since < 0) continue;
        lensAt.copy(o.core).addScaledVector(o.dir, E.offset * o.k);       // placed as the halo is
        if (E.type === 'distortion') { if (!s.held) s.held = kit.lens.spawn(E, lensAt, s, o.wp, true); }
        else {
          s.acc = Math.min(s.acc + Math.min(dt, since), 3 * E.interval);
          while (s.acc >= E.interval) { s.acc -= E.interval; kit.lens.spawn(E, lensAt, s, o.wp); }
        }
        kit.lens.follow(s, lensAt); kit.lens.shade(s, o.alpha);
      }
      let gone = fly(o);
      for (let i = 0; i < nR; i++) if (!trail(ribs[i], o)) gone = false;
      return gone;
    }
    /** A beam: the whole way at once, so that everything is there, and of one age, when the shot leaves. It is laid from the far end
        `to` back to the muzzle `from`: the effects' head is then at the muzzle, so their near-head shapes are there too.
        strength(u), u = 0 at the muzzle to 1 at the far end: how strong, and how dense, what is left at that place is. Call stop() after. */
    function sweep(o, from, to, strength) {
      const at = new T.Vector3(), here = Object.assign({}, o, { pos: at, core: at, dir: from.clone().sub(to).normalize(), reversed: true });
      for (let i = 0; i <= SWEEP_STEPS; i++) {
        const u = 1 - i / SWEEP_STEPS;
        at.lerpVectors(from, to, u); here.alpha = here.density = strength(u);
        if (!i) { step(here, 0); continue; }             // the effects start here
        if (flyers.length) follow(here);
        for (let j = 0; j < nR; j++) lay(ribs[j], tailOf(ribs[j].E, here), clock, here.alpha);
      }
      step(here, 0);
    }
    function close(o, dt) { if (flyers.length) follow(o); for (let i = 0; i < nR; i++) lay(ribs[i], tailOf(ribs[i].E, o), clock + dt, o.alpha); }
    function stop() {
      live = false; for (let i = 0; i < nH; i++) halos[i].spr.visible = false; for (const s of storms) s.arcs.stop();
      for (const c of comets) c.hide();
      if (kit.lens) for (const s of spheres) { kit.lens.drop(s); s.held = null; }
    }
    function clear() {
      stop(); storms.length = 0; spheres.length = 0;
      for (let i = 0; i < nR; i++) { const r = ribs[i]; r.n = 0; r.head = 0; r.laid = 0; r.last = -1; r.rb.geo.setDrawRange(0, 0); r.rb.mesh.visible = false; }
      for (const f of flyers) f.clear();
      flyers.length = 0; for (const k in counts) counts[k] = 0; if (path) path.reset(); deadAt = -1;
      nH = 0; nR = 0; nC = 0; clock = 0;
    }
    function dispose() {
      clear();
      for (const h of halos) kit.removeSprite(h.spr);
      for (const r of ribs) kit.removeRibbon(r.rb);
      for (const c of comets) c.dispose();
      if (tightTex) { tightTex.dispose(); tightTex = null; }
      for (const k in pools) { for (const f of pools[k]) f.dispose(); pools[k].length = 0; }
      halos.length = 0; ribs.length = 0; comets.length = 0;
    }
    return Object.freeze({ start, step, close, sweep, stop, clear, dispose });
  }

  // ---- light rays and expanding rings (reference rayFx, ringFx)
  const SHAPE_CAP = { ray: 160, ring: 60 };          // alive at once in one engine, before the quality share
  const RING_PEAK = 0.7;                             // peak radius on the ring's plane, leaving room for the glow
  const easeOf = (E, x) => {
    const n = E.easePow;
    if (E.ease === 'linear') return x;
    if (E.ease === 'in') return Math.pow(x, n);
    if (E.ease === 'inout') return x < 0.5 ? Math.pow(2 * x, n) / 2 : 1 - Math.pow(2 - 2 * x, n) / 2;
    return 1 - Math.pow(1 - x, n);
  };
  const RING_VS = '#include <common>\n#include <logdepthbuf_pars_vertex>\nvarying vec2 vUv;\nvoid main() { vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);\n#include <logdepthbuf_vertex>\n}';
  const RING_FS = `#include <logdepthbuf_pars_fragment>
uniform float uR, uW, uA, uG, uHot; uniform vec3 uColor; varying vec2 vUv;
void main() {
#include <logdepthbuf_fragment>
  float d = length(vUv), a = smoothstep(uW, 0.0, abs(d - uR)); a *= a;
  float lead = smoothstep(uR - uW * 2.0, uR, d);
  float g = uG * pow(max(0.0, 1.0 - abs(d - uR) / (uW * 4.0)), 2.0) * smoothstep(1.0, 0.85, d);
  gl_FragColor = vec4((mix(uColor, vec3(1.0), uHot * a) * a * (0.3 + 0.7 * lead) + uColor * g * 0.5) * uA, 1.0);
}`;

  /** kit = { T, scene, camera, soft, rayTex(), Kat, rndVec, rmK, quality() } */
  function createShapeFx(kit) {
    const T = kit.T, live = [], Z = new T.Vector3(0, 0, 1);
    let plane = null;
    const count = { ray: 0, ring: 0 };
    const room = kind => Math.max(0, Math.floor(SHAPE_CAP[kind] * kit.quality()) - count[kind]);
    const spread = r => 1 + r * (Math.random() * 2 - 1);
    const glow = extra => Object.assign({ transparent: true, blending: T.AdditiveBlending, depthWrite: false }, extra);
    const add = fx => { if (!fx.step(0)) live.push(fx); else fx.free(); };

    function rays(E, ctx, axis) {
      const n = Math.min(room('ray'), Math.max(1, Math.round(E.rays * kit.rmK() * kit.quality())));
      if (n < 1) return;
      const k = kit.Kat(ctx.pos(), ctx.wp), list = [], centre = E.layout === 'centre';
      const U = new T.Vector3().crossVectors(axis, Math.abs(axis.y) > 0.99 ? new T.Vector3(1, 0, 0) : new T.Vector3(0, 1, 0)).normalize();
      const W = new T.Vector3().crossVectors(axis, U);
      const half = E.angle * Math.PI / 360, roll = E.roll === 'fixed' ? 0 : Math.random() * 2 * Math.PI;   // math
      const geo = new T.BufferGeometry(), f = E.flare;                    // root half-width 1, length 1; each ray scales it
      geo.setAttribute('position', new T.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, f, 0, 1, -f, 0, 1]), 3));
      geo.setAttribute('uv', new T.BufferAttribute(new Float32Array([0, 1, 1, 1, 1, 0, 0, 0]), 2));
      geo.setIndex([0, 1, 2, 0, 2, 3]);
      for (let i = 0; i < n; i++) {
        let a = half, phi = roll + 2 * Math.PI * (centre ? i - 1 : i) / Math.max(1, centre ? n - 1 : n);
        if (n === 1 || (centre && i === 0)) a = 0;
        else if (E.layout === 'fill') { a = Math.acos(1 - Math.random() * (1 - Math.cos(half))); phi = Math.random() * 2 * Math.PI; }
        const d = axis.clone().multiplyScalar(Math.cos(a)).addScaledVector(U, Math.sin(a) * Math.cos(phi)).addScaledVector(W, Math.sin(a) * Math.sin(phi));
        if (E.randAngle > 0) d.addScaledVector(kit.rndVec(), Math.tan(Math.min(80, E.randAngle) * Math.PI / 180) * Math.random()).normalize();
        const g = new T.Group(), mat = new T.MeshBasicMaterial(glow({ map: kit.rayTex(), opacity: E.opacity, side: T.DoubleSide }));
        const len = E.length * k * spread(E.randLen), w = E.width * k * spread(E.randWidth) / 2;
        for (let j = 0; j < 3; j++) { const m = new T.Mesh(geo, mat); m.rotation.z = j * Math.PI / 3; m.frustumCulled = false; g.add(m); }
        g.quaternion.setFromUnitVectors(Z, d); g.visible = false; kit.scene.add(g);
        const glare = new T.Sprite(new T.SpriteMaterial(glow({ map: kit.soft, opacity: E.opacity })));
        glare.scale.setScalar(Math.max(1e-3, E.glare * k)); glare.visible = false; kit.scene.add(glare);
        list.push({ g, mat, glare, d, len, w, wait: Math.random() * E.randDelay, bright: E.bright * spread(E.randBright), ph: Math.random() * 6 });
      }
      count.ray += n;
      let t = 0, end = E.time > 0 ? E.time : ctx.span !== undefined ? ctx.span : ctx.hold ? Infinity : E.grow + E.randDelay;
      const col = new T.Color(E.color), gcol = new T.Color(E.glareColor);
      add({
        step(dt) {
          t += dt;
          if (ctx.alive && !ctx.alive()) end = Math.min(end, t);
          const fade = t > end ? 1 - (t - end) / Math.max(0.02, E.fade) : 1;
          if (fade <= 0) return true;
          const at = ctx.pos().addScaledVector(axis, E.offset * k);
          for (const r of list) {
            const age = t - r.wait;
            r.g.visible = age >= 0; r.glare.visible = age >= 0 && E.glare > 0;
            if (age < 0) continue;
            const grown = 1 - Math.pow(1 - (E.grow > 0 ? Math.min(1, age / E.grow) : 1), 3);
            const flicker = 1 - E.flicker * (0.5 + 0.5 * Math.sin(t * 11 + r.ph) * Math.sin(t * 4.3 + r.ph * 2));
            const a = r.bright * flicker * (1 + E.pulse * Math.pow(0.25, age)) * fade;
            r.g.position.copy(at).addScaledVector(r.d, E.gap * k);
            r.g.scale.set(r.w, r.w, Math.max(1e-3, r.len * grown));
            r.mat.color.copy(col).multiplyScalar(a * 0.55);
            r.glare.position.copy(r.g.position);
            r.glare.material.color.copy(gcol).multiplyScalar(Math.min(1.5, a * 0.5));
          }
          return false;
        },
        free() {
          count.ray -= n; geo.dispose();
          for (const r of list) { kit.scene.remove(r.g); kit.scene.remove(r.glare); r.mat.dispose(); r.glare.material.dispose(); }
        }
      });
    }

    /** One ring about ctx.pos(); follow() -> where it is now, or null to stay. */
    function ring(E, ctx, axis, follow) {
      if (room('ring') < 1) return;
      const at = ctx.pos().addScaledVector(axis, E.offset), k = kit.Kat(at, ctx.wp);
      const u = { uR: { value: 0 }, uW: { value: 0.1 }, uA: { value: 0 }, uColor: { value: new T.Color() }, uG: { value: E.emit }, uHot: { value: E.hot } };
      const mat = new T.ShaderMaterial(glow({ uniforms: u, vertexShader: RING_VS, fragmentShader: RING_FS, side: T.DoubleSide, depthTest: !E.face }));
      const mesh = new T.Mesh(plane || (plane = new T.PlaneGeometry(2, 2)), mat);
      mesh.position.copy(at); mesh.scale.setScalar(E.radius * k / RING_PEAK); mesh.quaternion.setFromUnitVectors(Z, axis);
      mesh.frustumCulled = false; kit.scene.add(mesh); count.ring++;
      const time = Math.max(0.05, E.time), tail = E.op1 > 0 ? E.tail : 0, from = new T.Color(E.color), to = new T.Color(E.colorEnd);
      let t = 0;
      add({
        step(dt) {
          t += dt;
          if (t >= time + tail) return true;
          const x = Math.min(1, t / time), s = Math.max(0, Math.min(1, (x - E.opHold) / (1 - E.opHold)));
          const op = E.op1 + (E.op0 - E.op1) * Math.pow(1 - s, E.opCurve), head = follow && follow();
          if (head) mesh.position.copy(head).addScaledVector(axis, E.offset);
          if (E.face) mesh.quaternion.copy(kit.camera.quaternion);
          u.uR.value = RING_PEAK * easeOf(E, x);
          u.uW.value = (0.012 + E.width * (1 - x) * (1 - 0.6 * x)) * RING_PEAK / 0.96;
          u.uA.value = E.bright * (1 + (E.brightEnd - 1) * x) * op * (t > time ? 1 - (t - time) / tail : 1);
          u.uColor.value.copy(from).lerp(to, Math.pow(x, E.colorCurve));
          return false;
        },
        free() { count.ring--; kit.scene.remove(mesh); mat.dispose(); }
      });
    }

    function step(dt) { for (let i = live.length - 1; i >= 0; i--) if (live[i].step(dt)) live.splice(i, 1)[0].free(); }
    function reset() { for (const fx of live.splice(0)) fx.free(); }
    function dispose() { reset(); if (plane) { plane.dispose(); plane = null; } }
    return Object.freeze({ rays, ring, step, reset, dispose, pending: () => live.length });
  }

  function createPhasePlayer(kit) {
    const T = kit.T, M = STS.view.fxMath, ZERO = new T.Vector3(), WHITE = new T.Color(1, 1, 1);
    const later = [], emitters = [], flying = [], ringing = [], inflows = [];      // ringing: travel-phase rings, dropped by distance flown
    const rndF = r => 1 + r * (Math.random() * 2 - 1);
    // At a hit there is a surface (ctx.normal); without one, 'normal' is along the shot.
    const axisOf = ctx => (ctx.normal ? ctx.normal() : ctx.dir);
    const dirOf = (E, ctx) => (E.dir === 'back' ? ctx.dir.clone().negate() : E.dir === 'normal' ? axisOf(ctx).clone() : ctx.dir.clone());
    function cone(dir, spread) {
      const perp = kit.rndVec(); perp.addScaledVector(dir, -perp.dot(dir)).normalize();
      const a = spread * Math.PI / 180 * Math.random();
      return dir.clone().multiplyScalar(Math.cos(a)).addScaledVector(perp, Math.sin(a));
    }

    /** A timed halo: a glow disc, an optional inner white flash (no effect of a projectile casts a point light). */
    function halo(E, ctx) {
      const at = ctx.pos(), k = kit.Kat(at, ctx.wp), time = Math.max(0.02, E.time), axis = axisOf(ctx);
      const d = E.size * k * (E.capRef > 0 && ctx.cap ? ctx.cap(E.capRef, k) : 1);      // capRef: shrunk to fit the hull face
      const pos = at.clone().addScaledVector(axis, E.offset * k);
      if (d > 0) {
        const end = Math.min(1, E.opEnd || 0), from = d * E.sizeFrom;
        kit.spawn(pos, ZERO, from, d, time, E.color, true, E.opacity * (1 - end), 0, 0);
        // An end opacity: a second disc of that strength, steady for the duration. The two add up, so the fade is straight from full to it;
        // then a short tail, so that the halo does not vanish with a pop. Its size follows the first one's.
        if (end > 0) kit.spawn(pos, ZERO, from, from + (d - from) * (time + HALO_TAIL) / time, time + HALO_TAIL, E.color, true, E.opacity * end, 0, 0, undefined, 0, 0, 0, time / (time + HALO_TAIL));
        if (E.inner > 0) kit.spawn(pos, ZERO, d * E.inner * E.innerFrom, d * E.inner, time * E.innerTime, '#fff2dc', true, E.opacity, 0, 0);
      }
    }

    /** One particle of an emitter: number i of n, born at `at`, with the particle scale k. */
    function particle(E, ctx, at, dir, k, i, n) {
      const rel = E.speedMode === 'rel', unit = rel ? Math.max(1, ctx.speed) : k, path = E.motion === 'path', target = E.motion === 'target';
      const mot = M.motOf({ VT: E.vt, Hold: E.hold, Acc: E.acc, Cap: E.cap }, '');
      let v0, D = 0;
      if (path) {                                   // spread evenly over the whole distance, all travelling for the same time
        D = Math.max(0.5, E.dist * (i + Math.random()) / n);
        const time = Math.max(0.05, M.motG(mot) * E.dist / Math.max(1, unit * E.speed) * rndF(E.randSpeed));
        v0 = M.motG(mot) * D / time;
      } else v0 = Math.max(rel ? 1 : 0.02, unit * E.speed * rndF(E.randSpeed));
      if (target) D = E.dist * rndF(E.randDist);
      if (ctx.normal) D *= k;                      // Contact and Exit: distances are × κ
      const pos = at.clone().addScaledVector(kit.rndVec(), E.randPos * k);
      let vel;
      if (E.scatter > 0) {                          // a random push to the side (never backwards) on top of the speed along the direction
        vel = kit.rndVec().multiplyScalar(E.scatter * k);
        if (vel.dot(dir) < 0) vel.addScaledVector(dir, -2 * vel.dot(dir));
        vel.addScaledVector(dir, v0); pos.addScaledVector(dir, 0.05 * k);
        if (target) v0 = Math.max(1e-3, vel.length());
      } else vel = cone(dir, E.cone).multiplyScalar(v0);
      const plan = target || path ? M.motionPlan(v0, D, mot) : null, stop = plan ? plan.T : 0, mo = plan ? plan.mo : undefined;
      const base = new T.Color(E.color), c0 = base.clone().lerp(WHITE, E.lighten + E.lightenRand * Math.random()), c1 = E.dim > 0 ? base.multiplyScalar(1 - E.dim) : c0.clone();
      const size = E.size * k * rndF(E.randSize), fade = Math.max(0.1, E.fade * rndF(E.randLife)), life = stop + fade;
      const rise = E.rise > 0 ? Math.min(1, E.rise / life) : 0, phase = Math.random() * 6.2832, hold = stop / life;
      const drag = plan ? 0 : E.drag, lift = plan ? 0 : E.lift * k;
      const add = (scale, op) => kit.spawn(pos, vel, size * scale, size * E.sizeEnd * scale, life, c0, true, op, drag, lift, c1, 0, rise, stop, hold, E.startOp, E.flicker, E.flickerAmt, phase, mo);
      add(1, E.bright);
      if (E.glow > 0) add(E.glow, E.bright * E.glowOp);                  // a soft halo: the particle seems to give light
    }

    /** One puff of a smoke emitter, born at `at`, with the particle scale k. The order of the random draws is that of the old launch smoke. */
    function puff(E, at, dir, k) {
      const [c0, c1] = kit.smokeRand(E.color, E.color2, E.colRand);
      const v0 = Math.max(0.02, E.speed * rndF(E.randSpeed)) * k, size = E.size * k * rndF(E.randSize), fade = Math.max(0.1, E.fade * rndF(E.randLife));
      const pos = at.clone().addScaledVector(kit.rndVec(), E.randPos * kit.smokeScale * k);
      const fi = usual => (E.fadeIn > 0 ? Math.min(1, E.fadeIn / fade) : usual);
      if (E.motion === 'placed') {                 // no flight: born where air drag would have brought it, then a steady drift outwards
        const way = cone(dir, E.cone), far = E.drag > 0 ? v0 * kit.smokeScale * (kit.smokePace || 1) / E.drag : E.dist * kit.smokeScale * k;
        pos.addScaledVector(way, far);
        kit.spawn(pos, way.multiplyScalar(E.drift * k), size, size * E.grow * rndF(E.randSize), fade, c0, false, E.opacity, 0, 0, c1, 0, fi(0));
        return;
      }
      let vel, speed = v0;
      if (E.scatter > 0) {                          // as for particles: a random push to the side on top of the speed along the direction
        vel = kit.rndVec().multiplyScalar(E.scatter * k);
        if (vel.dot(dir) < 0) vel.addScaledVector(dir, -2 * vel.dot(dir));
        vel.addScaledVector(dir, v0); pos.addScaledVector(dir, 0.05 * kit.smokeScale * k); speed = Math.max(1e-3, vel.length());
      } else vel = cone(dir, E.cone).multiplyScalar(v0);
      const end = size * E.grow * rndF(E.randSize);
      if (E.motion === 'target') {                  // reaches the distance after `stop`, then spreads and fades
        const plan = M.motionPlan(speed, E.dist * k * rndF(E.randDist), M.motOf({ VT: E.vt, Hold: E.hold, Acc: E.acc, Cap: E.cap }, ''));
        kit.spawn(pos, vel, size * 0.4, end, plan.T + fade, c0, false, E.opacity, 0, 0, c1, 0, fi(0.05), plan.T, plan.T / (plan.T + fade), 0, 0, 0, undefined, plan.mo);
      } else if (E.motion === 'path') kit.spawn(pos, vel, size * 0.4, end, fade, c0, false, E.opacity, 0, 0, c1, 0, fi(0.1), 0, 0);    // keeps its speed all its life
      else kit.spawn(pos, vel, size * 0.4, end, fade, c0, false, E.opacity, E.drag, E.lift * k, c1, 0, fi(0));
    }

    /** The smoke multi-emitter: puffs laid along several rays of a cone, all made at once (with a reveal time they appear near to far), then drifting. */
    function cloud(E, ctx) {
      const count = Math.round(E.puffs * kit.rmK()), rays = Math.round(E.rays);
      if (count < 1 || rays < 1) return;
      const at = ctx.pos(), k = kit.Kp(at, ctx.wp), dir = dirOf(E, ctx).normalize(), dist = E.dist * kit.smokeScale * k;
      const u = new T.Vector3().crossVectors(dir, new T.Vector3(0, 1, 0));
      if (u.lengthSq() < 1e-6) u.crossVectors(dir, new T.Vector3(1, 0, 0));
      u.normalize();
      const v = new T.Vector3().crossVectors(dir, u), half = E.angle * Math.PI / 360, centre = E.layout === 'centre';
      const ring = Math.max(1, centre ? rays - 1 : rays), roll = E.roll === 'fixed' ? 0 : Math.random() * 6.2832;
      kit.emit(ctx.slot || kit.smoke(ctx.owner), () => {
        for (let r = 0; r < rays; r++) {
          const a = centre && r === 0 ? 0 : half, phi = roll + 6.2832 * (centre ? r - 1 : r) / ring;
          const ray = dir.clone().multiplyScalar(Math.cos(a)).addScaledVector(u, Math.sin(a) * Math.cos(phi)).addScaledVector(v, Math.sin(a) * Math.sin(phi));
          for (let j = 0; j < count; j++) {
            const f = Math.min(1, Math.max(0, (j + 0.5 + (Math.random() - 0.5) * E.randDist) / count)), share = E.near + (1 - E.near) * f;
            const [c0, c1] = kit.smokeRand(E.color, E.color2, E.colRand);
            const size = Math.max(0.01, E.size * k * (1 + (E.sizeFar - 1) * share) * rndF(E.randSize)), life = Math.max(0.3, E.fade * rndF(E.randLife));
            const pos = at.clone().addScaledVector(ray, dist * share).addScaledVector(kit.rndVec(), E.randPos * kit.smokeScale * k);
            const side = kit.rndVec(); side.addScaledVector(ray, -side.dot(ray));
            if (side.lengthSq() < 1e-6) side.copy(u);
            const vel = side.normalize().multiplyScalar(E.side * k * Math.random()).addScaledVector(ray, E.drift * k * rndF(E.randDrift));
            kit.spawn(pos, vel, size, size * E.grow, life, c0, false, E.opacity, E.drag, 0, c1, E.delay + E.dur * f, Math.min(1, E.fadeIn / life), 0, 0, 0);
          }
        }
      });
    }

    /** Numbers from..to (of n) of a particle or smoke emitter. */
    function burst(E, ctx, from, to, n) {
      if (ctx.muted && ctx.muted()) return;
      const at = ctx.pos(), k = kit.Kp(at, ctx.wp), dir = dirOf(E, ctx);
      for (let i = from; i < to; i++) if (E.type === 'smoke') puff(E, at, dir, k); else particle(E, ctx, at, dir, k, i % n, n);
    }
    /** The same, for smoke inside its smoke slot. */
    function give(e, from, to) {
      if (e.slot) kit.emit(e.slot, () => burst(e.E, e.ctx, from, to, e.n)); else burst(e.E, e.ctx, from, to, e.n);
    }

    const gone = ctx => !!ctx.alive && !ctx.alive();      // what the effect sits on is no longer there
    /** Expanding distortion spheres at a timed phase: `count` of them, one per interval, each staying where it appeared. */
    function wave(E, ctx) {
      if (!kit.lens) return;
      const at = ctx.pos(), k = kit.Kat(at, ctx.wp);
      kit.lens.spawn(E, at.clone().addScaledVector(axisOf(ctx), E.offset * k), {}, ctx.wp);
      for (let i = 1; i < E.count; i++) later.push({ t: i * E.interval, E: Object.assign({}, E, { count: 1, delay: 0 }), ctx });
    }

    function start(E, ctx) {
      if (gone(ctx)) return;
      if (E.type === 'halo') halo(E, ctx);
      else if (E.type === 'forcewave') { if (ctx.force) ctx.force(E); }   // asteroids only: the engine that owns them does the pushing
      else if (E.type === 'distwave') wave(E, ctx);
      else if (E.type === 'multismoke') cloud(E, ctx);
      else if (E.type === 'rays') kit.shapes.rays(E, ctx, dirOf(E, ctx).normalize());
      else if (E.type === 'ring') kit.shapes.ring(E, ctx, dirOf(E, ctx).normalize());
      else if (E.type === 'accpart') inflows.push({ E, ctx, t: 0, acc: 0, dur: Math.max(0.05, E.dur), wait: 0, shot: false });
      else if (E.type === 'particles' || E.type === 'smoke') {
        const count = E.count * kit.rmK(), n = Math.round(count), dur = emitTime(E);
        if (n < 1) return;
        const e = { E, ctx, count, n, dur, t: 0, made: 0, slot: null };
        if (E.type === 'smoke') e.slot = ctx.slot || kit.smoke(ctx.owner, () => emitters.includes(e));
        if (dur > 0) emitters.push(e); else give(e, 0, n);
      }
    }

    function play(effects, ctx) {
      for (const E of effects) if (E.delay > 0 && E.type !== 'multismoke') later.push({ t: E.delay, E, ctx }); else start(E, ctx);
    }

    /** A per-distance emitter: perUnit particles for every effect-scale unit flown, spread evenly along the way covered since the last step. */
    function trailing(e, dt) {
      const E = e.E, at = e.ctx.pos(), last = e.last, share = Math.max(0, Math.min(dt, e.t - E.delay)) / dt;   // share of this step after the start delay
      e.last = at;
      if (!last || !(share > 0)) return;
      const way = at.clone().addScaledVector(last, -1), moved = way.length() * share;
      if (!(moved > 0)) return;
      e.acc += moved / kit.Kat(at, e.ctx.wp) * E.perUnit * kit.rmK();
      const due = Math.floor(e.acc + 1e-6);
      if (due < 1) return;
      e.acc -= due;
      const n = Math.min(due, TRAIL_MOST);
      let spot = at;
      const here = Object.assign({}, e.ctx, { pos: () => spot.clone() });
      for (let i = 0; i < n; i++) {
        spot = at.clone().addScaledVector(way, -share * (i + Math.random()) / n);
        burst(E, here, 0, 1, 1);
      }
    }

    /** The particle and smoke emitters of the travel phase, from the start delay on and for as long as ctx.alive(): `rate` a second at ctx.pos(),
        or for particles `per: 'distance'`, along the path flown. */
    function travel(effects, ctx) {
      for (const E of effects) {
        if (E.type === 'accpart') inflows.push({ E, ctx, t: 0, acc: 0, dur: Math.max(0.05, (ctx.life || 0) - E.delay), wait: E.delay, shot: true });
        if (E.type === 'ring') ringing.push({ E, ctx, t: 0, made: 0, next: null, start: ctx.pos().clone() });
        if (E.type !== 'particles' && E.type !== 'smoke') continue;
        const e = { E, ctx, t: 0, acc: 0, slot: null, last: E.per === 'distance' ? ctx.pos() : null };
        if (E.type === 'smoke') e.slot = kit.smoke(ctx.owner, () => flying.includes(e));
        flying.push(e);
      }
    }

    function dropRings(e) {
      const { E, ctx } = e;
      if (e.t < E.delay) return false;
      const flown = ctx.pos().distanceTo(e.start), most = E.every > 0 ? E.max : 1;
      if (e.next === null) e.next = Math.min(flown, E.delay * ctx.speed);
      while (e.made < most && flown >= e.next) {
        const at = e.start.clone().addScaledVector(ctx.dir, e.next);
        kit.shapes.ring(E, { wp: ctx.wp, pos: () => at.clone() }, dirOf(E, ctx).normalize(),
          E.follow ? () => (gone(ctx) ? null : ctx.pos()) : null);
        e.made++; e.next += E.every;
      }
      return e.made >= most;
    }

    /** An inflow into a hit point for its duration, or into the flying shot until it ends. */
    function flow(e, dt) {
      const before = e.t; e.t += dt;
      const since = e.t - e.wait;
      if (since <= 0) return false;
      const share = since / e.dur, use = since - Math.max(0, before - e.wait), at = e.ctx.pos();
      inflow(kit, e, { centre: at, k: kit.Kat(at, e.ctx.wp), raw: share, ramp: e.shot && e.E.ramp > 0 ? smooth(0, e.E.ramp, Math.min(1, share)) : 1,
        vel: e.shot && e.E.follow ? e.ctx.dir.clone().multiplyScalar(e.ctx.speed) : null }, e.shot ? use : Math.min(use, e.dur - Math.max(0, before - e.wait)));
      return !e.shot && since >= e.dur;
    }

    function step(dt) {
      if (!(dt > 0)) return;
      for (let i = inflows.length - 1; i >= 0; i--) if (gone(inflows[i].ctx) || flow(inflows[i], dt)) inflows.splice(i, 1);
      if (kit.shapes) kit.shapes.step(dt);        // first, so that a shape made below is not stepped twice
      for (let i = ringing.length - 1; i >= 0; i--) {
        const e = ringing[i]; e.t += dt;
        if (gone(e.ctx) || dropRings(e)) ringing.splice(i, 1);
      }
      for (let i = flying.length - 1; i >= 0; i--) {
        const e = flying[i]; e.t += dt;
        if ((e.slot && e.slot.dead) || gone(e.ctx)) { flying.splice(i, 1); continue; }
        if (e.E.per === 'distance') { trailing(e, dt); continue; }
        e.acc += e.E.rate * kit.rmK() * Math.max(0, Math.min(dt, e.t - e.E.delay));
        const due = Math.floor(e.acc + 1e-6);
        if (due < 1) continue;
        e.acc -= due;
        const one = () => { for (let j = 0; j < due; j++) burst(e.E, e.ctx, 0, 1, 1); };
        if (e.slot) kit.emit(e.slot, one); else one();
      }
      for (let i = emitters.length - 1; i >= 0; i--) {
        const e = emitters[i]; e.t += dt;
        if ((e.slot && e.slot.dead) || gone(e.ctx)) { emitters.splice(i, 1); continue; }     // above the smoke limit a newer emitter takes its place
        const due = Math.floor(emitted(e.E, e.count, e.t, e.dur) + 1e-6);
        if (due > e.made) { give(e, e.made, due); e.made = due; }
        if (e.t >= e.dur) emitters.splice(i, 1);
      }
      for (let i = later.length - 1; i >= 0; i--) {            // after the emitters, so that one starting now is not stepped twice
        const l = later[i]; l.t -= dt;
        if (l.t <= 0) { later.splice(i, 1); start(l.E, l.ctx); }
      }
    }

    return Object.freeze({ play, travel, step, reset() { later.length = 0; emitters.length = 0; flying.length = 0; ringing.length = 0; inflows.length = 0; if (kit.shapes) kit.shapes.reset(); },
      pending: () => later.length + emitters.length + flying.length + ringing.length + inflows.length + (kit.shapes ? kit.shapes.pending() : 0) });
  }

  const isSmoke = E => E.type === 'smoke' || E.type === 'multismoke';
  STS.view.phaseMath = Object.freeze({ emitTime, emitted, pulseOf, isSmoke, seekPoints, laserState, earlierRays, boltPath, lensGrow });
  STS.view.createBolts = createBolts;
  STS.view.createLensStore = createLensStore;
  STS.view.createLaserBlend = createLaserBlend;
  STS.view.createChargeFx = createChargeFx;
  STS.view.createTravelFx = createTravelFx;
  STS.view.createPhasePlayer = createPhasePlayer;
  STS.view.createShapeFx = createShapeFx;
})(typeof globalThis !== 'undefined' ? globalThis : window);
