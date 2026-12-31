/* Effect maths: the pure, three.js-free part of the combat effects, ported from the reference arena (scaling_arena_v12). No DOM, no THREE,
   so it runs in Node and is tested there. Vectors are plain { x, y, z } objects in the ship frame (+Z nose, +Y up) unless said otherwise.
     kappa(dist, particle)          the effect scale at a camera distance (reference kFormula): effects (Kat) and particles / smoke (Kp)
     shotKappa(dist, particle, wp, set)   the same for a shot, with the projectile's and the preview's own K and K max
     profDist / motionPlan / motOf  the particle speed profile (reference 2693-2716): distance flown after t seconds, and the plan for a target distance
     shieldRadius                   shield sphere radius (view.shield.radius x the craft radius)
     ringFactor(result, power)      how far a shield ring runs towards the equator (0 = no ring, 1 = the equator): absorbed hits show no ring below
                                    ringNone, ringMid below ringFull, else the equator; penetrations always ringPen
     rayBoxes(boxes, o, d)          a ray through the hull cuboids (reference shipRay): entry and exit points, faces and boxes, or null
     raySphere(o, d, c, r)          distance along the ray to the front of a sphere, or null
     faceCap(...)                   the largest mark that fits on a face (reference faceCap)
     weaponKey(type)                the projectile id of a weapon type
     weaponLook(type, projectile)   what outlasts a shot: core, light, scorch, holes, rock flash (from the projectile) and the weapon's K limits
     effectFor(ev)                  what an event looks like: the mapping from simulation events to effect descriptors (nothing is drawn here)
   Destruction (pure): sstep / eOut, bloomPhases / bloomState / explosionBall (the Reactor Bloom clock), blastLight, ringState / zoneRing (shock rings),
     wreckHeat / planWreck / flyerDist / flyerPlan (wreckage and flying pieces), lensRadius / lensStrength (the distortion spheres), shipRayWorld (a world ray in a craft's frame) */
(function (root) {
  'use strict';
  const STS = root.STS = root.STS || {};
  STS.view = STS.view || {};
  const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

  // ---------------------------------------------------------------- kappa (reference 2830-2865)
  /** The effect scale at distance `dist` from the camera. particle = false: effects (halos, cores, ribbons, flashes); true: the size of particles and smoke.
      How far and fast particles travel is an effect: it takes particle = false.
      cap > 0 limits the result (a weapon's kMax). auto = false: the fixed value. */
  function kappa(dist, particle, cap, cfg) {
    const K = cfg || STS.data.view.kappa;
    const pw = particle ? K.powerP : K.power, ref = particle ? K.refP : K.ref, mn = particle ? K.minP : K.min, mx = particle ? K.maxP : K.max;
    const lo = Math.max(0.01, Math.min(mn, mx)), hi = Math.max(lo, mx);
    const k = K.auto ? clamp(Math.pow(Math.max(K.minDist || 5, dist) / Math.max(1e-3, ref), pw), lo, hi) : Math.max(0.01, K.fixed);
    return cap > 0 ? Math.min(k, cap) : k;
  }
  /** kappa for what a shot shows. wp: the projectile's look (kOverride, kMax) or nothing. set: { k, max } of this scale, 0 = not set
      (the preview's Fire tab). A set value comes before the projectile's; a set max also replaces the global maximum, so it can raise it. */
  function shotKappa(dist, particle, wp, set) {
    const fixed = (set && set.k) || (wp && wp.kOverride) || 0;
    if (fixed > 0) return fixed;
    if (set && set.max > 0) return kappa(dist, particle, 0, Object.assign({}, STS.data.view.kappa, particle ? { maxP: set.max } : { max: set.max }));
    return kappa(dist, particle, wp ? wp.kMax : 0);
  }
  /** Reference Lview: the width of the reference view at distance d (limits the length of a projectile ribbon). */
  const viewWidth = d => 2 * Math.max(5, d) * Math.tan(45 * Math.PI / 360) * (16 / 9);

  /** The speed a shot is seen to fly over `dist`: the projectile's own, changed so that the flight stays within minFlight..maxFlight
      seconds, but never outside the projectile's speedMin..speedMax (0 = no limit). The simulation does not know it. */
  function visualSpeed(look, dist) {
    const P = STS.data.rules.projectile, base = Math.max(1, look.speed), t = dist / base;
    let v = t < P.minFlight ? dist / P.minFlight : t > P.maxFlight ? dist / P.maxFlight : base;
    if (look.speedMin > 0) v = Math.max(v, look.speedMin);
    if (look.speedMax > 0) v = Math.min(v, look.speedMax);
    return Math.max(1, v);
  }

  // ---------------------------------------------------------------- particle speed profile (reference 2693-2716)
  /** Distance flown after t seconds. A puff keeps v0 for the first t1 seconds, then eases to the speed vT so it arrives at the target distance at time T;
      after T the speed changes by `a` (negative: slows to a stop; positive: speeds up to `cap`). */
  function profDist(t, T, t1, v0, vT, a, cap) {
    if (t <= t1) return v0 * t;
    const tau = T - t1; let S = v0 * t1;
    if (t <= T) { const x = t - t1, q = 1 - x / tau; return S + vT * x + (v0 - vT) * tau / 3 * (1 - q * q * q); }
    S += vT * tau + (v0 - vT) * tau / 3;
    const x = t - T;
    if (a < 0) { const xs = vT / -a; return S + (x <= xs ? vT * x + a * x * x / 2 : vT * xs / 2); }
    if (a > 0 && cap > vT) { const xc = (cap - vT) / a; return S + (x <= xc ? vT * x + a * x * x / 2 : vT * xc + a * xc * xc / 2 + cap * (x - xc)); }
    return S + vT * x + a * x * x / 2;
  }
  const nz = (v, d) => (v === undefined || v === null ? d : v);
  const motOf = (wp, P) => ({ f: Math.max(0, nz(wp[P + 'VT'], 0)), h: Math.min(0.95, Math.max(0, nz(wp[P + 'Hold'], 0))), a: nz(wp[P + 'Acc'], 0), cap: Math.max(0, nz(wp[P + 'Cap'], 0)) });
  const motG = m => m.h + 3 * (1 - m.h) / (1 + 2 * m.f);                       // phase A lasts G x D / v0
  function motionPlan(v0, D, m) { const T = motG(m) * D / v0; return { T, mo: { t1: m.h * D / v0, vT: m.f * v0, acc: m.a * v0, cap: m.cap * v0 } }; }

  // ---------------------------------------------------------------- shields (reference 2961-2966)
  /** Radius of a craft's shield sphere: the same multiple of the craft (model) radius on every craft. */
  const shieldRadius = (Rb, SH) => (SH || STS.data.view.shield).radius * Rb;
  /** Breathing of a shield's opacity, -1 to 1, at `phase` radians. The cube of a sine: the same peaks, but most of the time near the average. */
  const shieldBreath = phase => Math.pow(Math.sin(phase), 3);
  /** Part of the way from the hit to the equator that a shield ring travels (0 = no ring). result: 'deflected' | 'penetrated' | 'bypass' (a bypass shows nothing). */
  function ringFactor(result, power, SH) {
    SH = SH || STS.data.view.shield;
    if (result === 'penetrated') return SH.ringPen;
    if (result !== 'deflected') return 0;
    return power < SH.ringNone ? 0 : power < SH.ringFull ? SH.ringMid : 1;
  }
  /** Reaction strength and sizes of a shield hit (reference shieldHit): wave strength, impact glow width, ring thickness, and the size factor for a weak shot on a big craft. */
  function shieldReaction(power, Rb, SH) {
    SH = SH || STS.data.view.shield;
    const fx = SH.scaleOn ? clamp(power * SH.scaleRef / Rb, SH.scaleMin, 1) : 1;
    const str = clamp(0.5 + 0.25 * power, 0.6, 2.4) * SH.wave * fx, sf = 0.4 + 0.3 * power;
    return { fx, str, glow: Math.max(0.5, 5 * sf * fx), ringW: Math.max(0.3, 2.4 * sf * fx) };
  }

  // ---------------------------------------------------------------- rays through the hull (reference shipRay 3149-3171)
  /** A ray (origin o, direction d, both in the ship frame) through the cuboids { c, h } (centre, half sizes). Returns null when it misses every box. */
  function rayBoxes(boxes, o, d) {
    const keys = ['x', 'y', 'z'], hits = [];
    boxes.forEach((b, i) => {
      let tmin = -Infinity, tmax = Infinity, ax = 0, oax = 0, ok = true;
      for (let k = 0; k < 3; k++) {
        const kk = keys[k], oc = o[kk] - b.c[kk], hk = b.h[kk];
        if (Math.abs(d[kk]) < 1e-9) { if (Math.abs(oc) > hk) { ok = false; break; } continue; }
        let a = (-hk - oc) / d[kk], c = (hk - oc) / d[kk]; if (a > c) { const t = a; a = c; c = t; }
        if (a > tmin) { tmin = a; ax = k; } if (c < tmax) { tmax = c; oax = k; }
      }
      if (ok && tmax >= tmin && tmax > 0) hits.push({ tIn: Math.max(tmin, 0), tOut: tmax, ax, oax, i });
    });
    if (!hits.length) return null;
    hits.sort((a, b) => a.tIn - b.tIn);
    let last = hits[0]; for (const h of hits) if (h.tOut > last.tOut) last = h;
    const f = hits[0], nIn = { x: 0, y: 0, z: 0 }, nOut = { x: 0, y: 0, z: 0 };
    nIn[keys[f.ax]] = -Math.sign(d[keys[f.ax]]) || 1; nOut[keys[last.oax]] = Math.sign(d[keys[last.oax]]) || 1;
    const at = t => ({ x: o.x + d.x * t, y: o.y + d.y * t, z: o.z + d.z * t });
    return { tIn: f.tIn, tOut: last.tOut, pIn: at(f.tIn), pOut: at(last.tOut), nIn, nOut, aIn: f.ax, aOut: last.oax, bIn: f.i, bOut: last.i };
  }
  /** Distance along the ray (o, unit d) to the front of the sphere (centre c, radius r), or null when it never gets there (or the origin is already inside). */
  function raySphere(o, d, c, r) {
    const ox = o.x - c.x, oy = o.y - c.y, oz = o.z - c.z, b = ox * d.x + oy * d.y + oz * d.z, q = ox * ox + oy * oy + oz * oz - r * r;
    if (q <= 0) return null;
    const disc = b * b - q; if (disc < 0) return null;
    const t = -b - Math.sqrt(disc); return t < 0 ? null : t;
  }
  /** Hull marks never exceed 15 % of the craft diameter nor the face they sit on (reference faceCap). */
  function faceCap(boxes, OD, bi, ax, r) {
    const h = boxes[bi].h, dims = ['x', 'y', 'z'].filter((_, i) => i !== ax).map(k => h[k] * 2);
    return Math.min(r, 0.15 * OD, 0.45 * Math.min(...dims));
  }
  /** A point inside a box picked by the roll u in [0, 1): boxes are chosen by volume (reference pickAimBox); r1..r3 in [0, 1) place the point inside the middle 60 % of the box. */
  function aimPoint(boxes, u, r1, r2, r3) {
    let tot = 0; for (const b of boxes) tot += b.h.x * b.h.y * b.h.z;
    let r = u * tot, pick = boxes[0]; for (const b of boxes) { r -= b.h.x * b.h.y * b.h.z; if (r <= 0) { pick = b; break; } }
    return { x: pick.c.x + (r1 * 2 - 1) * pick.h.x * 0.6, y: pick.c.y + (r2 * 2 - 1) * pick.h.y * 0.6, z: pick.c.z + (r3 * 2 - 1) * pick.h.z * 0.6 };
  }
  /** How far along a shot's flight it is at time t (0 at firedAt, 1 at arrivesAt; past 1 for a shot that flies on after a miss). */
  const flightFraction = (t, firedAt, arrivesAt) => (arrivesAt > firedAt ? (t - firedAt) / (arrivesAt - firedAt) : 1);


  // ---------------------------------------------------------------- Destruction (reference 3958-4124, 4944-5243, 5529-5695)
  const sstep = (a, b, x) => { const k = clamp((x - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
  const eOut = k => 1 - Math.pow(1 - clamp(k, 0, 1), 3);

  /** The three phases of a Reactor Bloom scaled so that they add up to the fuse (the data has 25 + 11 + 4 = 40 s = rules.reactorBloom.fuse, scale 1).
      active = the simulation's rules.reactorBloom.active: the moment the reactor consumes the craft (elimination); the phase after it (consume + charge) is split by the data's ratio.
      Without `active` all three are scaled by the same factor. */
  function bloomPhases(fuse, B, active) {
    B = B || STS.data.view.bloom;
    if (active > 0 && active < fuse) { const rest = fuse - active, sum = B.consumeTime + B.chargeTime; return { bloom: active, consume: rest * B.consumeTime / sum, charge: rest * B.chargeTime / sum, total: fuse }; }
    const sum = B.bloomTime + B.consumeTime + B.chargeTime, f = fuse / sum;
    return { bloom: B.bloomTime * f, consume: B.consumeTime * f, charge: B.chargeTime * f, total: fuse };
  }
  /** The bloom at time t after it started (reference stepBloom, before the explosion): k build-up 0..1, L intensity (starts at B.start and keeps climbing), C consumption 0..1
      (begins when the build-up is done, which is when the simulation eliminates the craft), hull = how much of the hull is left (1 solid, 0 gone), hold = seconds the formed ball has held, ballR its radius (craft radius Rb,
      su = Rb / refShip), ballA its opacity, exploding = the fuse is over. */
  function bloomState(t, P, B, Rb, su) {
    const k = clamp(t / (P.bloom || 1e-9), 0, 1), L = B.start + (1 - B.start) * Math.pow(k, 1.5), C = clamp((t - P.bloom) / (P.consume || 1e-9), 0, 1);
    const hull = Math.pow(1 - sstep(0, 1, Math.min(1, C / B.hullGone)), 1.6), hold = Math.max(0, Math.min(t, P.total) - P.bloom - P.consume);
    const ballR = B.ballSize * Rb * (0.8 * C + 0.2 * sstep(0, 1, C)) + B.ballGrow * su * hold * sstep(0, 2, hold);
    return { k, L, C, hull, hold, ballR, ballA: sstep(0.1, 0.7, C), exploding: t >= P.total };
  }
  /** The ball after the fuse, t seconds into the explosion: radius (only grows, from r0 to maxR), opacity factor, halo factor, blueness, softness, the flash light and its reach, done. */
  function explosionBall(t, r0, maxR, B) {
    const u = Math.min(1, t / B.blastTime), eo = 1 - Math.pow(1 - u, 3), fu = sstep(0, 1, (t - B.blastTime * 0.35) / B.fadeTime), fade = 1 - fu;
    return { u, r: r0 + (maxR - r0) * (eo * eo * (3 - 2 * eo)), fade, haloK: fade * (1 + 1.2 * sstep(0, 0.2, u) * (1 - u)), blue: 0.85 * sstep(0, 0.5, u), soft: sstep(0, 0.4, u),
      flash: 70 * sstep(0, 0.25, t) * Math.pow(Math.max(0, 1 - t / 1.3), 2), reach: 14 + 56 * sstep(0, 0.4, t), done: fu >= 1 };
  }
  /** The light of a blast t seconds after it went off: a hard flash that drops into a flickering fire glow that cools from white-yellow to deep red. intensity is for destruction.light = 1. */
  function blastLight(t, light) {
    const li = (0.6 * Math.exp(-t * 9) + 0.4 * Math.exp(-t * 1.6)) * (0.85 + 0.15 * Math.sin(t * 47) * Math.sin(t * 31 + 1)), c = eOut(t / 2);
    return { intensity: light * 14 * li, r: 1, g: 0.94 - 0.5 * c, b: 0.78 - 0.68 * c };
  }
  /** A shock ring t seconds after the blast: cfg { on, size, time, delay, width, bright }, R the blast radius. scale: the plane's half size (the ring peaks at 0.96 of it). */
  function ringState(t, cfg, R) {
    const k = (t - cfg.delay) / cfg.time, on = !!cfg.on && k >= 0 && k < 1;
    if (!on) return { on: false };
    return { on: true, scale: R * cfg.size, uR: 0.96 * eOut(k), uW: 0.012 + cfg.width * (1 - k) * (1 - 0.6 * k), uA: cfg.bright * Math.pow(1 - k, 1.6) };
  }
  /** The ring that runs out to a danger zone radius (from the simulation's event): t seconds after the blast, zone { time, width, bright }. */
  function zoneRing(t, radius, zone) {
    const k = t / zone.time; if (!(k >= 0 && k < 1)) return { on: false };
    return { on: true, scale: radius / 0.96, uR: 0.96 * eOut(k), uW: 0.01 + zone.width * (1 - k), uA: zone.bright * Math.pow(1 - k, 1.4) };
  }
  /** How hot a wreck piece is t seconds after the blast: 1 = white hot, settling at `resting` (reference WRECK_RES) with the cooling time `cool`. */
  const wreckHeat = (t, cool, resting) => resting + (1 - resting) * Math.exp(-3 * t / cool);
  /** A quaternion for a uniformly random orientation (Shoemake) from three numbers in [0, 1). */
  function randomQuat(a, b, c) {
    const u1 = a, u2 = b * 2 * Math.PI, u3 = c * 2 * Math.PI;
    return { x: Math.sqrt(1 - u1) * Math.sin(u2), y: Math.sqrt(1 - u1) * Math.cos(u2), z: Math.sqrt(u1) * Math.sin(u3), w: Math.sqrt(u1) * Math.cos(u3) };
  }
  /** Half extents of the bounding box of a box with half sizes h turned by q. */
  function rotatedHalf(h, q) {
    const { x, y, z, w } = q, m = [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)];
    return { x: Math.abs(m[0]) * h.x + Math.abs(m[3]) * h.y + Math.abs(m[6]) * h.z, y: Math.abs(m[1]) * h.x + Math.abs(m[4]) * h.y + Math.abs(m[7]) * h.z, z: Math.abs(m[2]) * h.x + Math.abs(m[5]) * h.y + Math.abs(m[8]) * h.z };
  }
  /** Static wreckage (reference spawnWreck): one piece per source cuboid ({ c, h, kind }) and 20 % more (rounded up), made by splitting pieces in halves along their longest side
      (bigger pieces are picked more often), each ending up 50 to 100 % of its size, placed once at a random orientation inside a box `spread` times the craft's own, never inside
      each other (60 tries, then an overlap is accepted), never below the floor (hover = the height of the craft's origin over the battle plane). rnd() gives numbers in [0, 1).
      Returns pieces { h, kind, q, hb, p } in the craft's frame, biggest first. */
  function planWreck(src, rnd, spread, extra, hover) {
    const lo = { x: Infinity, y: Infinity, z: Infinity }, hi = { x: -Infinity, y: -Infinity, z: -Infinity };
    for (const b of src) for (const k of ['x', 'y', 'z']) { lo[k] = Math.min(lo[k], b.c[k] - b.h[k]); hi[k] = Math.max(hi[k], b.c[k] + b.h[k]); }
    const ctr = {}, half = {}; for (const k of ['x', 'y', 'z']) { ctr[k] = (lo[k] + hi[k]) / 2; half[k] = (hi[k] - lo[k]) / 2 * spread; }
    const vol = p => p.h.x * p.h.y * p.h.z, pieces = src.map(b => ({ h: { x: b.h.x, y: b.h.y, z: b.h.z }, kind: b.kind || 'hull' })), total = Math.ceil(src.length * (extra || 1.2));
    while (pieces.length < total) {
      let r = rnd() * pieces.reduce((a, p) => a + vol(p), 0), pick = pieces[pieces.length - 1];
      for (const p of pieces) { r -= vol(p); if (r <= 0) { pick = p; break; } }
      const ax = pick.h.x >= pick.h.y && pick.h.x >= pick.h.z ? 'x' : pick.h.y >= pick.h.z ? 'y' : 'z';
      pick.h[ax] *= 0.5; pieces.push({ h: { x: pick.h.x, y: pick.h.y, z: pick.h.z }, kind: pick.kind });
    }
    for (const p of pieces) { const m = 0.5 + 0.5 * rnd(); p.h.x *= m; p.h.y *= m; p.h.z *= m; }
    pieces.sort((a, b) => vol(b) - vol(a));
    const placed = [];
    for (const pc of pieces) {
      pc.q = randomQuat(rnd(), rnd(), rnd()); pc.hb = rotatedHalf(pc.h, pc.q);
      const floorY = pc.hb.y - hover + 0.02;
      const at = () => ({ x: ctr.x + (rnd() * 2 - 1) * half.x, y: Math.max(floorY, ctr.y + (rnd() * 2 - 1) * half.y), z: ctr.z + (rnd() * 2 - 1) * half.z });
      let pos = null;
      for (let tries = 0; tries < 60 && !pos; tries++) { const q = at(); if (!placed.some(o => Math.abs(o.p.x - q.x) < o.hb.x + pc.hb.x && Math.abs(o.p.y - q.y) < o.hb.y + pc.hb.y && Math.abs(o.p.z - q.z) < o.hb.z + pc.hb.z)) pos = q; }
      pc.p = pos || at(); placed.push(pc);
    }
    return pieces;
  }
  /** Distance a thrown piece has flown after t seconds: its speed falls with (1 - t / T)^2, so it starts fast and eases to a full stop after T seconds (v0 T / 3 in all). */
  function flyerDist(t, v0, T) { const k = Math.min(1, t / T); return v0 * T / 3 * (1 - Math.pow(1 - k, 3)); }
  /** The thrown pieces of one blast (reference spawnFlyers): how many and each piece's size, speed and stop time. rnd() in [0, 1); Rb = craft radius. jitter(r) is in [1 / sqrt(r), sqrt(r)]. */
  function flyerPlan(F, Rb, rnd) {
    const jitter = r => Math.pow(r, rnd() - 0.5), n = F.count + Math.floor(rnd() * (F.countRand + 1)), su = Rb / STS.data.view.destruction.refShip, v0 = F.speed * STS.data.view.destruction.refSpeed * su;
    const base = Math.max(0.03, Rb * F.size), out = [];
    for (let i = 0; i < n; i++) out.push({ hs: base * jitter(F.sizeRand), v: v0 * jitter(F.speedRand), stopK: 1 + rnd() * (F.stopRand - 1) });
    return out;
  }
  /** The distortion sphere i of a blast, k = 0..1 through its life: its radius in world units (grows fast, ease out). Bloom blasts: the main sphere ends at lensRadius x the ball's max radius. */
  function lensRadius(k, R, cfg, bloomMax, B) {
    if (bloomMax > 0 && cfg.main) return R * 0.12 + (B.lensRadius * bloomMax - R * 0.12) * eOut(k);
    return R * (0.12 + (cfg.radius - 0.12) * eOut(k));
  }
  /** How strongly a lens bends the picture: full at the start, gone at the end; none when the camera is inside the sphere (D / R < 1) or the centre is behind the camera. */
  const lensStrength = (k, strength, D, R, inFront, fadePow) => strength * Math.pow(1 - clamp(k, 0, 1), fadePow || 1.6) * sstep(1.0, 1.4, D / Math.max(1e-6, R)) * (inFront ? 1 : 0);
  /** A world ray (origin o, unit direction d) in a craft's own frame: the craft sits at pos and is turned about the vertical axis by yaw (three.js rotation.y). */
  function shipRayWorld(pos, yaw, o, d) {
    const c = Math.cos(yaw), s = Math.sin(yaw), rot = v => ({ x: c * v.x - s * v.z, y: v.y, z: s * v.x + c * v.z });   // inverse of rotation about Y by yaw
    return { o: rot({ x: o.x - pos.x, y: o.y - pos.y, z: o.z - pos.z }), d: rot(d) };
  }

  // ---------------------------------------------------------------- danger zone highlight (reference scaling_arena_.html, stepDangerViz)
  /** A flat disc and a ring at each of the two blast radii: small zone strong, large zone soft. */
  const DANGER_VIZ = Object.freeze({ circle: 96, disc: 64, order: 5,
    zones: Object.freeze([Object.freeze({ key: 'small', ring: 0.9, fill: 0.14 }), Object.freeze({ key: 'large', ring: 0.5, fill: 0.06 })]) });
  /** Which point a craft's zones are drawn around: 'hull', 'ball' (a Reactor Bloom keeps them on its light ball until the blast) or
      null for none. drawn: the craft is on screen; dissolving: a bloom is disintegrating it; destroyed: as drawn. */
  const dangerZoneCentre = ({ drawn, dissolving, destroyed, blooming }) => (dissolving || (!blooming && (!drawn || destroyed)) ? null : blooming ? 'ball' : 'hull');

  // ---------------------------------------------------------------- Tactical info ray
  /** Height above the ship (u), and the least opacity of the ray and of its far end, so that the tip its texts stand on is seen. */
  const TACTICAL_RAY = Object.freeze({ up: 450, minOpacity: 0.35, tipAlpha: 0.35 });
  /** The world point at the upper end of an identification ray of height `up` that starts at `pos`, seen from `camPos`;
      camUp = the camera's up axis in the world. The same as the ray's vertex shader (shipFx.js): beyond 3000 u the ray grows
      with the distance, and looking steeply down it leans towards screen-up. */
  function rayTip(pos, camPos, camUp, up) {
    const flat = Math.hypot(camUp.x, camUp.z), t = clamp((flat - 0.87) / (0.99 - 0.87), 0, 1), lean = t * t * (3 - 2 * t);
    const k = Math.max(flat, 1e-4), x = camUp.x / k * lean, y = 1 - lean, z = camUp.z / k * lean, n = Math.hypot(x, y, z);
    const len = up * Math.max(1, Math.hypot(camPos.x - pos.x, camPos.y - pos.y, camPos.z - pos.z) / 3000);
    return { x: pos.x + x / n * len, y: pos.y + y / n * len, z: pos.z + z / n * len };
  }

  // ---------------------------------------------------------------- the end of a free flight (a miss, or a shot that overpenetrated)
  /** The share of the maximum range one shot flies on while it fades out: between the projectile's passMin and passMax (percent),
      by a roll in [0, 1). look = weaponLook's result; without one, the format's defaults. */
  const fadeShare = (roll, look) => {
    const of = key => (look && look[key] !== undefined ? look[key] : STS.projectileFormat.PROPERTIES.find(r => r.key === key).def) / 100;
    const a = of('passMin'), b = of('passMax');
    return Math.min(a, b) + clamp(roll, 0, 1) * Math.abs(b - a);
  };
  /** Distances from the muzzle: the shot is at full strength up to `from` and gone at `to`. `passed` = where an overpenetrating shot
      went through its target: one that hit beyond the maximum range starts to fade there. `share` = this shot's fadeShare. */
  const freeFlight = (maxRange, share, passed = 0) => { const from = Math.max(maxRange, passed); return { from, to: from + share * maxRange }; };
  /** Opacity share (1 to 0) of a free-flying shot that has flown `dist`. */
  const rangeFade = (dist, flight) => clamp((flight.to - dist) / (flight.to - flight.from), 0, 1);

  // ---------------------------------------------------------------- missed shots (reference pickCollateralMiss)
  /** Does the segment (o, unit d, length L) touch the target? t = { pos, yaw, cy, boxes (craft frame), shieldR (0 = no shield up) }. */
  function touchesTarget(o, d, L, t) {
    if (t.shieldR > 0) {
      const x = t.pos.x - o.x, y = t.pos.y + t.cy - o.y, z = t.pos.z - o.z, u = clamp(x * d.x + y * d.y + z * d.z, 0, L);
      if (Math.hypot(x - d.x * u, y - d.y * u, z - d.z * u) <= t.shieldR) return true;
    }
    const r = shipRayWorld(t.pos, t.yaw, o, d), hit = rayBoxes(t.boxes, r.o, r.d);
    return !!hit && hit.tIn < L;
  }
  /** Cast `rays` rays in a cone of half-angle `spreadDeg` round the unit vector `axis`. blocked(d) drops a ray, score(d) counts what it crosses.
      Returns { dir, count } of the best ray (ties at random), or null when rays is 0 or every ray is blocked. */
  function pickMissRay({ axis, rays, spreadDeg, blocked, score, rand }) {
    const N = Math.min(256, Math.round(rays || 0)); if (N < 1) return null;
    const norm = v => { const l = Math.hypot(v.x, v.y, v.z) || 1; return { x: v.x / l, y: v.y / l, z: v.z / l }; };
    const cross = (a, b) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
    const e1 = norm(cross(axis, Math.abs(axis.y) < 0.9 ? { x: 0, y: 1, z: 0 } : { x: 1, y: 0, z: 0 })), e2 = cross(axis, e1);
    const spread = clamp(spreadDeg || 0, 0.1, 89) * Math.PI / 180, phase = rand() * 2 * Math.PI;
    let best = -1, pool = [];
    for (let i = 0; i < N; i++) {
      const th = spread * Math.sqrt((i + 0.5) / N), ph = phase + i * 2.39996;           // golden angle: the rays cover the cone evenly
      const c = Math.cos(th), a = Math.sin(th) * Math.cos(ph), b = Math.sin(th) * Math.sin(ph);
      const d = norm({ x: axis.x * c + e1.x * a + e2.x * b, y: axis.y * c + e1.y * a + e2.y * b, z: axis.z * c + e1.z * a + e2.z * b });
      if (blocked(d)) continue;
      const n = score(d);
      if (n > best) { best = n; pool = [d]; } else if (n === best) pool.push(d);
    }
    return pool.length ? { dir: pool[Math.floor(rand() * pool.length)], count: best } : null;
  }

  // ---------------------------------------------------------------- events to effects
  const weaponKey = type => { const w = STS.data.weapons[type]; return (w && w.look) || 'small_cannon'; };
  const weaponProjectile = type => STS.projectiles.get(weaponKey(type)) || STS.projectiles.get('small_cannon');
  // The flash on a small or medium rock, when a projectile has no contact halo of its own.
  const ROCK_FLASH = { size: 6.8, sizeFrom: 1 / 3.4, light: 1.2 };
  /** What outlasts a shot, read from its projectile (the weapon's own when none is given): the fixed properties, and per surface (entry = contact phase, exit) the first
      heating effect (null without one: no scorch) and hole effect (else the standard one: the damage ray is always there). rockFlash = the first contact halo. K override and K max are the projectile's. */
  function weaponLook(type, projectile) {
    const F = STS.projectileFormat, p = projectile || weaponProjectile(type) || {}, phases = p.phases || {};
    const out = {};
    for (const row of F.PROPERTIES) out[row.key] = p[row.key] === undefined ? row.def : p[row.key];
    const first = (phase, kind) => (phases[phase] || []).find(e => e.type === kind);
    const surface = phase => ({ heat: first(phase, 'heat') || null, hole: first(phase, 'hole') || F.effect('hole', phase) });
    out.entry = surface('contact'); out.exit = surface('exit'); out.rockFlash = first('contact', 'halo') || ROCK_FLASH;
    return out;
  }
  /** What an event looks like. Returns null for events with no effect. Pure: nothing is drawn.
      ShotFired       a projectile with launch fx; a miss that is a huge miss flies wide of the craft (the simulation's own miss point)
      ProjectileRedirected   the shot restarts from where it is and ends at the new miss point
      ProjectileArrived      the shot has reached its end (a miss flies on a little; a hit waits for its shield and hull events)
      ShieldHit       absorbed: a flash (and a ring by the weapon's power) at the sphere, the shot ends there; penetrated: the shot goes on, with the penetration flashes;
                      bypass (depleted shield): nothing on the sphere, the shot goes on
      ComponentHit    entry fx where the shot enters the hull, hull or reactor (also with outcome null: a craft already burning). A shot that overpenetrates
                      (ev.penetrates) also gets exit fx where it leaves and flies on; otherwise it stops inside. Scorch and heat marks at those points (not for a craft that is destroyed by the hit), glowing holes with smoke when the hit leaves the craft Damaged or
                      Disabled (hull), the blue ray of the shot that starts a Reactor Bloom (the damage ray in blue)
      ConditionChanged  the craft's drawn condition (grey hull for Damaged / Disabled, the bloom for `bloom`, the blast for `destroyed`: see CraftExploded); bloom -> destroyed with
                      cause 'consumed' is the reactor eliminating the craft (its hull dissolves into the ball, no blast)
      CraftExploded   the blast of a destroyed craft with its wreckage and thrown pieces (kind 'explosion'), or the explosion of a Reactor Bloom's ball (kind 'bloom': blue, no wreckage);
                      craft in `damaged` get penetration rays through their hull; craft in `removed` disintegrate; the zone radii give the danger zone rings */
  function effectFor(ev) {
    switch (ev.type) {
      case 'ShotFired': return { kind: 'shot', id: ev.projectileId, weapon: weaponKey(ev.weaponType), hit: !!ev.hit, wide: !!ev.hugeMiss };
      case 'ChargeStarted': return { kind: 'charge', weapon: weaponKey(ev.weaponType) };
      case 'ChargeCancelled': return { kind: 'chargeEnd' };
      case 'CraftStored': return { kind: 'stored', craftId: ev.craftId, carrierId: ev.carrierId };
      case 'ProjectileRedirected': return { kind: 'redirect', id: ev.projectileId };
      case 'ProjectileArrived': return { kind: 'arrive', id: ev.projectileId, hit: !!ev.hit };
      case 'ShieldHit': {
        const mode = ev.result === 'deflected' ? 'absorb' : ev.result === 'penetrated' ? 'pen' : 'none';
        return { kind: 'shield', id: ev.projectileId, targetId: ev.targetId, mode, weapon: weaponKey(ev.weaponType), type: ev.weaponType, result: ev.result, depleted: !!ev.depleted, integrity: ev.integrity, max: ev.max };
      }
      case 'ComponentHit': return { kind: 'hull', id: ev.projectileId, targetId: ev.targetId, component: ev.component, entry: true, exit: !!ev.penetrates, visualOnly: ev.outcome === null,
        reactor: ev.component === 'reactor', outcome: ev.outcome, marks: ev.outcome !== 'destroyed', holes: ev.component === 'hull' && (ev.outcome === 'damaged' || ev.outcome === 'disabled') };
      case 'ConditionChanged': return { kind: 'condition', craftId: ev.craftId, from: ev.from, to: ev.to, cause: ev.cause || null };
      case 'CraftExploded': return { kind: 'explode', craftId: ev.craftId, bloom: ev.kind === 'bloom', x: ev.x, y: ev.y, smallRadius: ev.smallRadius, largeRadius: ev.largeRadius, damaged: ev.damaged || [], removed: ev.removed || [] };
      default: return null;
    }
  }

  // ---------------------------------------------------------------- battlefield overlays
  // Map points are { x, y } in map units; screen points are { x, y } in pixels, or null when the camera cannot see the point (behind it).
  /** A circle on the map as a closed polyline: the last point repeats the first. */
  const circlePoints = (cx, cy, r, n = 64) => Array.from({ length: n + 1 }, (_, i) => {
    const a = (i % n) / n * 2 * Math.PI; return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) }; });
  /** A straight map line cut into n pieces, so that the part in front of the camera is drawn when an end is behind it. */
  const linePoints = (a, b, n = 16) => Array.from({ length: n + 1 }, (_, i) => ({ x: a.x + (b.x - a.x) * i / n, y: a.y + (b.y - a.y) * i / n }));
  /** Where the label of a projected ring goes: just above its highest point on screen, kept `pad` pixels inside the view. null: the ring is out of view. */
  function labelSpot(points, w, h, pad = 40) {
    let top = null;
    for (const p of points) if (p && p.x >= 0 && p.x <= w && p.y >= 0 && p.y <= h && (!top || p.y < top.y)) top = p;
    return top && { x: clamp(top.x, pad, w - pad), y: clamp(top.y - 4, 14, h - 4) };
  }
  /** The live markers of one team, or of every team when `team` is null. */
  const overlayMarkers = (world, team) => world.markers.filter(m => world.tick < m.deadlineTick && (team === null || m.side === team))
    .map(m => ({ id: m.id, team: m.side, onCraft: !!m.onCraft, assignees: m.assignees, ...(m.pos && { x: m.pos[0], y: m.pos[1] }), range: m.range, name: STS.mind.markerName(m),
      secondsLeft: Math.ceil((m.deadlineTick - world.tick) * world.dt - 1e-9) }));
  /** The lines of the Team markers among `markers` (from overlayMarkers): between every two living members of a marker that are on the map,
      each pair once however many markers join it. [{ from, to, ids (those markers) }] */
  function teamLinks(world, markers) {
    const out = new Map(), onMap = id => { const c = world.byId.get(id); return !!c && c.condition !== 'destroyed' && !c.aboard; };
    for (const m of markers) {
      if (!m.onCraft) continue;
      const members = m.assignees.filter(onMap);
      members.forEach((from, i) => {
        for (const to of members.slice(i + 1)) {
          const key = [from, to].sort().join(' '), link = out.get(key) || { from, to, ids: [] };
          link.ids.push(m.id); out.set(key, link);
        }
      });
    }
    return [...out.values()];
  }
  /** The targeting arrows of every craft of both sides. One per craft under way ('move', or 'supply' when the move belongs to a task of a resupply mission),
      and at most one 'attack': the most expensive (points) usable weapon that is aimed at a living enemy; of equally expensive ones, the best hit chance. */
  function overlayArrows(world) {
    const out = [];
    for (const c of world.crafts) {
      if (c.condition === 'destroyed') continue;
      if (c.dest && c.systems.engines && !c.jump) {
        const move = c.actions.find(a => a.slot === 'move'), owner = move && move.owner;
        const task = owner != null && c.mind && Object.values(c.mind.tasks).flat().find(t => t.uid === owner);
        const supply = !!task && STS.mind.data().goals.supplyMission.tasks.includes(task.taskId);
        out.push({ kind: supply ? 'supply' : 'move', from: c.id, dest: { x: c.dest.x, y: c.dest.y } });
      }
      if (!c.systems.weapons || c.jump || STS.sim.isOffline(world, c)) continue;
      let best = null;
      for (const w of c.weapons) {
        const t = w.target != null && world.byId.get(w.target);
        if (!t || t.team === c.team || t.condition === 'destroyed' || !STS.sim.weaponUsable(c, w)) continue;
        const cost = STS.data.weapons[w.type].cost, o = STS.sim.shotOdds(world, c, w, t);
        if (!best || cost > best.cost || (cost === best.cost && o.chance > best.chance)) best = { kind: 'attack', from: c.id, to: t.id, cost, chance: o.chance, inRange: o.inRange };
      }
      if (best) out.push(best);
    }
    return out;
  }
  /** The converter beams to draw: solid while energy transfers, not solid while the converter is aiming (or waits for range).
      A converter that is idle or halted, or whose craft cannot run it (see sim.stepConverters), has none. */
  function overlayBeams(world) {
    const out = [];
    for (const c of world.crafts) {
      if (c.condition === 'destroyed' || !c.systems.weapons || STS.sim.isOffline(world, c)) continue;
      for (const v of c.converters) {
        const t = v.target && v.state !== 'halted' && STS.sim.weaponUsable(c, v) && world.byId.get(v.target);
        if (t && t.condition !== 'destroyed') out.push({ from: c.id, to: t.id, solid: v.state === 'beam' });
      }
    }
    return out;
  }

  /** Which border lines of a width x height map are to be drawn when the grid is off: [bottom, right, top, left]. A line is drawn while a
      craft ({x, y}) is within near.craft of it, or the camera ({x, y, height}, height above the map) is within near.camera of it. */
  function nearEdges(width, height, crafts, camera, near) {
    const corners = [[0, 0], [width, 0], [width, height], [0, height]];
    return corners.map((a, i) => {
      const b = corners[(i + 1) % 4], dx = b[0] - a[0], dy = b[1] - a[1];
      const gap = (p, up) => { const k = Math.max(0, Math.min(1, ((p.x - a[0]) * dx + (p.y - a[1]) * dy) / (dx * dx + dy * dy)));
        return Math.hypot(p.x - a[0] - k * dx, p.y - a[1] - k * dy, up); };
      return gap(camera, camera.height) <= near.camera || crafts.some(c => gap(c, 0) <= near.craft);
    });
  }

  // ---- status text ----
  const LOW_ENERGY = 0.35;
  const CONDITION_WORD = { damaged: 'Damaged', disabled: 'Disabled' };
  /** The two status texts of a craft, '' where there is none: its condition, and its energy while below 35%. */
  const statusTexts = (condition, energy, max) => ({ condition: CONDITION_WORD[condition] || '',
    energy: max > 0 && energy / max < LOW_ENERGY ? 'Energy ' + Math.floor(100 * energy / max) + '%' : '' });

  // ---- team colours ----
  function toHsl(hex) {
    const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, l = (max + min) / 2;
    const h = d === 0 ? 0 : 60 * (max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4);
    return { h, s: d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1)), l };
  }
  function toHex({ h, s, l }) {
    const a = s * Math.min(l, 1 - l);
    const channel = n => { const k = (n + h / 30) % 12; return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0'); };
    return '#' + channel(0) + channel(8) + channel(4);
  }
  /** The four colours of the team whose main colour is `main`: each other one differs from it in hue, saturation and lightness
      as the reference colour of the same name differs from the reference main (STS.data.teamShades). Saturation and lightness stop at 0 and 1. */
  function teamPalette(main) {
    const ref = STS.data.teamShades, from = toHsl(ref.main), base = toHsl(main), unit = v => Math.max(0, Math.min(1, v));
    const shade = name => { const to = toHsl(ref[name]); return toHex({ h: (base.h + to.h - from.h + 360) % 360, s: unit(base.s + to.s - from.s), l: unit(base.l + to.l - from.l) }); };
    return { main, offset1: shade('offset1'), offset2: shade('offset2'), secondary: shade('secondary') };
  }
  const SUPPLY_ROLES = ['supplyGenerator', 'supplyDelivery'];
  /** Which of the four colours a craft's engine trail takes; roll is 0 to 1. Supply craft: secondary. All others: main 50%, each offset 25%. */
  const trailShade = (roleId, roll) => SUPPLY_ROLES.includes(roleId) ? 'secondary' : roll < 0.5 ? 'main' : roll < 0.75 ? 'offset1' : 'offset2';

  /** How an ice rock breaks under a weapon of impact `impact` (C = view.asteroids.iceBreak, roll in [0, 1)): pieces, cone (degrees), force, volume share. */
  function iceBreak(C, impact, roll) {
    const share = (x, [a, b]) => clamp((x - a) / (b - a), 0, 1), mix = ([a, b], t) => a + (b - a) * t, t = share(impact, C.impact);
    const lo = Math.round(mix([C.count[0], C.countMax], t)), hi = Math.round(mix([C.count[1], C.countMax], t)), count = lo + Math.floor(roll * (hi - lo + 1));
    return { count, cone: mix(C.cone, t), force: mix(C.force, t), volume: mix(C.volume, share(count, C.volumeAt)) };
  }
  /** Opacity of a dynamic-opacity line at a time in ms: 0.25 up to 0.65 and back, every 2.6 s (css/main.css has the same). */
  const LINE_PULSE = { min: 0.25, max: 0.65, period: 2600 };
  const linePulse = ms => LINE_PULSE.min + (LINE_PULSE.max - LINE_PULSE.min) * (1 - Math.cos(2 * Math.PI * ms / LINE_PULSE.period)) / 2;
  STS.view.fxMath = { LINE_PULSE, linePulse, iceBreak, statusTexts, teamPalette, trailShade, nearEdges, circlePoints, linePoints, labelSpot, overlayMarkers, teamLinks, overlayArrows, overlayBeams, kappa, shotKappa, viewWidth, profDist, motOf, motG, motionPlan, shieldRadius, ringFactor, shieldReaction, touchesTarget, pickMissRay, weaponLook, visualSpeed, rayBoxes, raySphere, faceCap, aimPoint, flightFraction, weaponKey, effectFor, clamp,
    sstep, eOut, bloomPhases, bloomState, explosionBall, blastLight, ringState, zoneRing, wreckHeat, randomQuat, rotatedHalf, planWreck, flyerDist, flyerPlan, lensRadius, lensStrength, shipRayWorld,
    DANGER_VIZ, dangerZoneCentre, TACTICAL_RAY, rayTip, fadeShare, freeFlight, rangeFade, shieldBreath };
  /** The smoke emitter limit per game object (setting maxSmokes, 0 = no limit). add(owner, on) makes an emitter for `owner`; on() says whether it still emits,
      has(id) whether any of its puffs are left. Above the limit the oldest one is marked dead and drop(id) removes its puffs. */
  STS.view.createSmokeSlots = function (limit, has, drop) {
    const owners = new WeakMap(); let next = 0;
    return {
      add(owner, on) {
        const h = { id: ++next, dead: false, on: on || null }, max = limit();
        if (!owner) return h;
        const list = (owners.get(owner) || []).filter(e => (e.on && e.on()) || has(e.id));     // finished ones free their place
        while (max > 0 && list.length >= max) { const old = list.shift(); old.dead = true; drop(old.id); }
        list.push(h); owners.set(owner, list);
        return h;
      }
    };
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
