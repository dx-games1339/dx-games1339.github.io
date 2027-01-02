/* Tests of projectiles (docs/PROJECTILE-PLAN.md). Loaded after tests.js; run() calls STS.tests.extra. */
(function (root) {
  'use strict';
  const STS = root.STS;
  if (typeof require === 'function' && typeof module !== 'undefined' && !STS.projectileFormat) require('../data/projectile-format.js');
  if (typeof require === 'function' && typeof module !== 'undefined' && !STS.projectileLegacy) require('../data/projectile-legacy.js');
  if (typeof require === 'function' && typeof module !== 'undefined' && !STS.projectileFiles) require('../data/projectile-files.js');
  if (typeof require === 'function' && typeof module !== 'undefined' && !STS.projectiles) require('../data/projectile-library.js');
  if (typeof require === 'function' && typeof module !== 'undefined' && !(STS.view && STS.view.projectileShot)) require('../view/projectileStage.js');
  if (typeof require === 'function' && typeof module !== 'undefined' && !(STS.view && STS.view.createPhasePlayer)) require('../view/phaseFx.js');
  const F = () => STS.projectileFormat, L = () => STS.projectileLegacy;
  // The weapon looks the game held before the projectiles replaced them: input of the converter and the reference for the playback tests.
  const OLD_LOOKS = {"small_cannon":{"vRef":275,"coreRadius":0.1,"coreLen":0.9,"haloSize":3,"haloOffset":0.5,"haloOpacity":0.6,"muzzle":1,"ribTail":0.1,"ribWidth":0.9,"ribTaper":0.5,"ribOpacity":0.35,"ribCurve":1.2,"ribL":10,"ribFade":5,"contactCount":26,"contactSize":4.8,"contactForce":1.5,"contactSpread":0.9,"contactLift":0.35,"contactDrag":1.2,"contactLife":1.35,"contactFlash":1.2,"b1Count":70,"b1Spread":12,"b1Speed":8.8,"b1Life":2.76,"b1Size":0.4,"b1Bright":0.9,"b2Count":30,"b2Spread":28,"b2Speed":28,"b2Life":1.2,"b2Size":0.4,"b2Bright":1.2,"exitRate":18,"exitDur":4,"exitSmokeSize":3.6,"exitLife":2.5,"exitOpacity":0.35,"exitDrag":0.9,"exitLift":0.3,"dmgSize":1.08,"heatSize":1.44,"heatTime":16,"exitFlash":4,"core":"#e4f0ff","halo":"#4d9dff","tint":"#b7c8fb","b2":"#cfe4ff","heat":"#ff0000","lnCount":0,"lnSpread":6,"lnDist":80,"lnFade":3,"lnSize":0.35,"lnBright":1.2,"lnColor":"#ff2a1a","lnFlash":4.4,"lnFlashColor":"#471c9c","lnSmokeCount":75,"lnSmokeSpread":7,"lnSmokeSize":2,"lnSmokeFade":5,"lnSmokeOpacity":0.45,"lnSmokeDist":18,"lnRandDist":0.15,"lnSmokeRandDist":0.75,"lnSpeed":1,"lnRandSpeed":0.2,"lnRandSize":0.3,"lnRandLife":0.3,"lnRandPos":0.1,"lnFlashSize":41,"lnFlashTime":0.25,"lnFlashCurve":1.5,"lnFlashOffset":0.8,"lnFlashDisc":7.6,"lnSmokeSpeed":1.09,"lnSmokeGrow":2.25,"lnSmokeRandSpeed":0.55,"lnSmokeRandSize":0.9,"lnSmokeRandLife":0.7,"lnSmokeRandPos":0.2,"power":2.3,"lnType":"target","lnGlow":0,"lnGlowOp":0.35,"lnStartOp":1,"lnRise":0,"lnFlicker":0,"lnFlickerAmt":0.5,"lnSizeEnd":0.6,"l2Count":0,"l2Spread":6,"l2Dist":80,"l2Speed":1,"l2Fade":3,"l2Size":0.35,"l2Bright":1.2,"l2Color":"#ff2a1a","l2RandSpeed":0.2,"l2RandDist":0.15,"l2RandSize":0.3,"l2RandLife":0.3,"l2RandPos":0.1,"l2Type":"target","l2Glow":0,"l2GlowOp":0.35,"l2StartOp":1,"l2Rise":0,"l2Flicker":0,"l2FlickerAmt":0.5,"l2SizeEnd":0.6,"lnSmokeDur":0,"lnSmokeDelay":0,"lnSmokeSpreadType":"target","plLight":1,"plRadius":15,"plColor":"#4d9dff","plFlicker":0.15,"plFlickerRate":12,"ctFlash":0,"ctFlashSize":11,"ctFlashTime":0.66,"ctFlashCurve":1.5,"ctFlashOffset":0.8,"ctFlashDisc":5.22,"ctFlashColor":"#ffffff","lnVT":0,"lnHold":0,"lnAcc":0,"lnCap":0,"l2VT":0,"l2Hold":0,"l2Acc":0,"l2Cap":0,"lnSmokeColor":"#aab0b8","lnSmokeColor2":"#6c717a","lnSmokeVT":0,"lnSmokeHold":0,"lnSmokeAcc":0,"lnSmokeCap":0,"contactVT":0,"contactHold":0,"contactAcc":0,"contactCap":0,"contactDist":0,"exitVT":0,"exitHold":0,"exitAcc":0,"exitCap":0,"exitDist":0,"exitSpeed":1,"lnSmokeColRand":0,"contactColor":"#959ba5","contactColRand":0,"exitColor":"#9aa0a8","exitColRand":0},"medium_cannon":{"vRef":275,"coreRadius":0.1,"coreLen":0.9,"haloSize":4,"haloOffset":0.5,"haloOpacity":0.75,"muzzle":1,"ribTail":0.1,"ribWidth":0.9,"ribTaper":0.5,"ribOpacity":0.35,"ribCurve":1.2,"ribL":10,"ribFade":6,"contactCount":26,"contactSize":4.8,"contactForce":1.5,"contactSpread":0.9,"contactLift":0.35,"contactDrag":1.2,"contactLife":1.35,"contactFlash":1.2,"b1Count":70,"b1Spread":12,"b1Speed":8.8,"b1Life":7.6,"b1Size":0.4,"b1Bright":0.9,"b2Count":30,"b2Spread":14,"b2Speed":22.2,"b2Life":2.9,"b2Size":0.4,"b2Bright":1.2,"exitRate":24,"exitDur":8,"exitSmokeSize":2.05,"exitLife":10,"exitOpacity":0.65,"exitDrag":0,"exitLift":0.05,"dmgSize":1.08,"heatSize":1.44,"heatTime":16,"exitFlash":4,"core":"#ffffff","halo":"#94ff30","tint":"#ffff00","b2":"#cfe4ff","heat":"#ff0000","lnCount":0,"lnSpread":6,"lnDist":80,"lnFade":3,"lnSize":0.35,"lnBright":1.2,"lnColor":"#ff2a1a","lnFlash":2.8,"lnFlashColor":"#ffffff","lnSmokeCount":78,"lnSmokeSpread":25,"lnSmokeSize":6.15,"lnSmokeFade":5,"lnSmokeOpacity":0.1,"lnSmokeDist":20,"lnRandDist":0.15,"lnSmokeRandDist":0.7,"lnSpeed":1,"lnRandSpeed":0.2,"lnRandSize":0.3,"lnRandLife":0.3,"lnRandPos":0.1,"lnFlashSize":11,"lnFlashTime":0.66,"lnFlashCurve":1.5,"lnFlashOffset":0.8,"lnFlashDisc":5.22,"lnSmokeSpeed":0.4,"lnSmokeGrow":1.33,"lnSmokeRandSpeed":0.5,"lnSmokeRandSize":0.2,"lnSmokeRandLife":0.05,"lnSmokeRandPos":0.2,"power":2.3,"lnType":"target","lnGlow":0,"lnGlowOp":0.35,"lnStartOp":1,"lnRise":0,"lnFlicker":0,"lnFlickerAmt":0.5,"lnSizeEnd":0.6,"l2Count":0,"l2Spread":6,"l2Dist":80,"l2Speed":1,"l2Fade":3,"l2Size":0.35,"l2Bright":1.2,"l2Color":"#ff2a1a","l2RandSpeed":0.2,"l2RandDist":0.15,"l2RandSize":0.3,"l2RandLife":0.3,"l2RandPos":0.1,"l2Type":"target","l2Glow":0,"l2GlowOp":0.35,"l2StartOp":1,"l2Rise":0,"l2Flicker":0,"l2FlickerAmt":0.5,"l2SizeEnd":0.6,"lnSmokeDur":0,"lnSmokeDelay":0,"lnSmokeSpreadType":"target","plLight":1,"plRadius":15,"plColor":"#4d9dff","plFlicker":0.15,"plFlickerRate":12,"ctFlash":0,"ctFlashSize":11,"ctFlashTime":0.66,"ctFlashCurve":1.5,"ctFlashOffset":0.8,"ctFlashDisc":5.22,"ctFlashColor":"#ffffff","lnVT":0,"lnHold":0,"lnAcc":0,"lnCap":0,"l2VT":0,"l2Hold":0,"l2Acc":0,"l2Cap":0,"lnSmokeColor":"#ffffff","lnSmokeColor2":"#8c8c8c","lnSmokeVT":0.066,"lnSmokeHold":0,"lnSmokeAcc":0,"lnSmokeCap":0,"contactVT":0,"contactHold":0,"contactAcc":0,"contactCap":0,"contactDist":0,"exitVT":0,"exitHold":0,"exitAcc":0,"exitCap":0,"exitDist":0,"exitSpeed":1,"lnSmokeColRand":0,"contactColor":"#959ba5","contactColRand":0,"exitColor":"#9aa0a8","exitColRand":0}};

  const sample = () => ({ id: 'test_shot', name: 'Test shot', coreRadius: 0.1, core: '#e4f0ff', phases: {
    launch: [{ type: 'halo', size: 2 }, { type: 'particles', count: 10 }, { type: 'smoke' }, { type: 'multismoke' }],
    travel: [{ type: 'halo' }, { type: 'ribbon' }], contact: [{ type: 'smoke' }, { type: 'heat' }, { type: 'hole' }], exit: [{ type: 'particles' }] } });

  (STS.tests.extra = STS.tests.extra || []).push(({ g, t }) => {
    g('Old Neon bolt projectiles');
    const neon = settings => F().validate({ id: 'a', name: 'A', phases: { travel: [Object.assign({ type: 'neonbolt' }, settings), { type: 'smokelight' }] } });
    t('a neonbolt effect becomes the effects it was made of, keeping what was tuned', () => {
      const r = neon({ color: '#112233', neck: 5, trailFade: 4, trailSparks: 1, length: 20, warmWave: 3 });
      if (!r.ok) return r.errors.join('; ');
      const list = r.value.phases.travel, of = type => list.filter(e => e.type === type);
      return (!of('neonbolt').length && of('neck').every(e => e.length === 5) && of('wake').every(e => e.life === 4 && e.start === 5) && of('wake').some(e => e.color === '#112233')
        && of('wakesparks')[0].perUnit === 1 && list[list.length - 1].type === 'smokelight') || JSON.stringify(list);
    });
    t('a converted projectile reads back the same, even from settings at their limits', () => {
      const r = neon({ scale: 5, offset: -10, trailWave: 8, minPx: 16, neck: 12 }), again = r.ok && F().validate(r.value);
      return (again && again.ok && JSON.stringify(again.value) === JSON.stringify(r.value)) || r.errors.concat(again ? again.errors : []).join('; ');
    });
    t('a neonbolt with a setting it never had is still refused', () => !neon({ nonsense: 1 }).ok);
    g('Flight path');
    const along = () => { const p = STS.view.createFlightPath(64), d = { x: 1, y: 0, z: 0 }; return { p, to: (x, time) => p.add({ x, y: 0, z: 0 }, d, time, 1, 1) }; };
    t('a sample is where the shot was, when it was there', () => { const f = along(); for (let i = 0; i <= 10; i++) f.to(i * 2, i); const q = f.p.sample(7, {});
      return (Math.abs(q.x - 7) < 1e-9 && Math.abs(q.t - 3.5) < 0.31 && q.s === 7) || JSON.stringify(q); });
    t('points older than the lifetime are dropped', () => { const f = along(); for (let i = 0; i <= 10; i++) f.to(i * 2, i); f.p.expire(10, 3); return (f.p.first > 10 && f.p.first <= 16) || f.p.first; });
    t('a full path is thinned and still spans the whole flight', () => { const f = along(); for (let i = 0; i <= 400; i++) f.to(i * 3, i);
      return (f.p.count <= 64 && f.p.first === 0 && Math.abs(f.p.sample(600, {}).x - 600) < 1e-6) || f.p.count + ' ' + f.p.first; });
    t('strand samples stay at their places as the shot flies on', () => { const f = along(), out = [], places = () => out.slice(1, f.p.strands(out, 200)).map(q => q.s);
      for (let i = 0; i <= 10; i++) f.to(i, i); const before = places(); f.to(10.7, 11); const after = places();
      return before.every(s => after.some(x => Math.abs(x - s) < 1e-9)) || JSON.stringify([before.slice(0, 4), after.slice(0, 4)]); });
    g('Projectile format');
    const good = change => { const p = sample(); if (change) change(p); const r = F().validate(p); return r.ok || r.errors.join('; '); };
    // The projectile is refused and one of the reasons holds `reason`.
    const bad = (change, reason) => { const p = sample(); change(p); const r = F().validate(p);
      return (!r.ok && r.value === null && r.errors.some(e => e.includes(reason))) || 'ok=' + r.ok + ': ' + r.errors.join('; '); };

    t('the effect types of the cannons are defined', () => Object.keys(F().TYPES).sort().join() === 'accpart,accum,arcs,bowwave,comet,distortion,distwave,forcewave,forks,halo,heat,hole,laser,lens,lightning,multismoke,neck,particles,plasmacore,rays,ribbon,ring,smoke,smokelight,wake,wakesparks' || Object.keys(F().TYPES).join());
    t('every default is within its own limits, in every phase the effect may be used in', () => {
      const out = [];
      for (const [type, T] of Object.entries(F().TYPES)) for (const phase of F().PHASES) {
        if (!T.ph.includes(phase.letter)) continue;
        const r = F().validate({ id: 'a', name: 'A', phases: { [phase.key]: [F().effect(type, phase.key)] } });
        if (!r.ok) out.push(...r.errors);
      }
      return out.join('; ') || true;
    });
    t('a valid projectile is accepted', () => good());
    t('a valid projectile is still accepted after being written to JSON and read back', () => {
      const a = F().validate(sample()).value, r = F().validate(JSON.parse(JSON.stringify(a)));
      return (r.ok && JSON.stringify(r.value) === JSON.stringify(a)) || r.errors.join('; ');
    });
    t('missing settings and phases are filled in, and the given object is not changed', () => {
      const p = sample(), before = JSON.stringify(p), v = F().validate(p).value;
      return (v.phases.pre.length === 0 && v.phases.launch[0].opacity === 0.6 && v.phases.launch[0].size === 2 && JSON.stringify(p) === before) || JSON.stringify(v);
    });
    t('the default direction of an emitter follows its phase', () => {
      const d = k => F().effect('smoke', k).dir;
      return [d('launch'), d('travel'), d('contact'), d('exit')].join() === 'shot,back,normal,shot' || 'bad';
    });
    t('combat values, miss rays, scale limits and the asteroid profile of an Arena projectile are dropped and listed', () => {
      const p = Object.assign(sample(), { v: 275, cd: 4, band: [30, 600], hit: 0.3, missRays: 12, kMax: 3, ast: {} }), r = F().validate(p);
      return (r.ok && r.ignored.join() === 'cd,band,hit,missRays,ast' && r.value.v === undefined && r.value.ast === undefined) || r.errors.concat(r.ignored).join('; ');
    });
    t('refused: not an object', () => [null, 5, 'x', []].every(x => !F().validate(x).ok));
    t('refused: a bad or missing id', () => bad(p => { p.id = 'Bad id'; }, 'id:'));
    t('refused: no name', () => bad(p => { p.name = ' '; }, 'name:'));
    t('refused: another format version', () => bad(p => { p.version = 2; }, 'version:'));
    t('refused: a beam', () => bad(p => { p.beam = true; }, 'beams'));
    t('refused: no phases', () => bad(p => { delete p.phases; }, 'phases: missing'));
    t('refused: an unknown property or phase', () => bad(p => { p.velocity = 1; }, 'velocity: unknown property') === true && bad(p => { p.phases.later = []; }, 'phases.later'));
    t('refused: an unknown effect type, also a name every object has', () => bad(p => { p.phases.launch[0].type = 'toString'; }, 'unknown effect type'));
    t('lightning is pre-launch and travel only, lens spheres pre-launch only, both with limits', () => {
      const v = phases => F().validate({ id: 'a', name: 'A', phases }).ok;
      return (v({ pre: [{ type: 'lightning' }, { type: 'lens' }], travel: [{ type: 'lightning' }] }) && !v({ launch: [{ type: 'lightning' }] }) && !v({ travel: [{ type: 'lens' }] }) &&
        !v({ pre: [{ type: 'lightning', strands: -1 }] }) && !v({ pre: [{ type: 'lens', interval: 0 }] })) || 'bad';
    });
    t('refused: an effect in a phase it cannot be used in', () => bad(p => { p.phases.contact.push({ type: 'ribbon' }); }, 'cannot be used'));
    t('refused: an unknown setting', () => bad(p => { p.phases.launch[0].sise = 2; }, 'phases.launch[0].sise'));
    t('refused: text for a number, and a number that is not finite', () => bad(p => { p.phases.launch[0].size = '2'; }, 'expected a number') === true && bad(p => { p.coreLen = Infinity; }, 'expected a number'));
    t('refused: a negative number where the slider does not go below zero', () => bad(p => { p.phases.launch[1].count = -1; }, 'must be 0 or above'));
    t('a value past the end of its slider is kept', () => { const p = F().validate(Object.assign(JSON.parse(JSON.stringify(STS.projectileFiles.find(x => x.id === 'c3_artillery'))), { fragForce: 9000 })); return p.ok && p.value.fragForce === 9000 || p.errors.join(); });
    t('refused: a bad colour or choice', () => bad(p => { p.core = 'blue'; }, '#rrggbb') === true && bad(p => { p.phases.launch[1].motion = 'teleport'; }, 'expected one of'));
    t('refused: more effects in a phase than the limit', () => bad(p => { p.phases.travel = Array.from({ length: F().MAX_EFFECTS + 1 }, () => ({ type: 'halo' })); }, 'the limit is'));

    t('smoke speed is stored in u/s: an Arena multiple of the projectile speed is converted with its v', () => {
      const p = sample(); p.v = 200; p.phases.launch[2] = { type: 'smoke', speedMode: 'rel', speed: 0.5 };
      const e = F().validate(p).value.phases.launch[2];
      return (e.speed === 100 && !('speedMode' in e) && p.phases.launch[2].speed === 0.5) || JSON.stringify(e);
    });
    t('refused: a smoke speed multiple without the projectile speed', () => bad(p => { p.phases.launch[2] = { type: 'smoke', speedMode: 'rel', speed: 0.5 }; }, 'needs the projectile speed'));

    g('Projectile conversion (old flat settings to phases)');
    const flat = () => ({ haloSize: 2, halo: '#204060', tint: '#112233', lnSmokeCount: 5, lnSmokeSpeed: 0.5, lnSmokeSpread: 10, lnSmokeDist: 20, lnSmokeFade: 3, lnSmokeSize: 1, lnSmokeGrow: 2,
      lnSmokeOpacity: 0.4, lnSmokeRandSpeed: 0.1, lnSmokeRandDist: 0.1, lnSmokeRandSize: 0.1, lnSmokeRandLife: 0.1, lnSmokeRandPos: 0.1, vRef: 275, v: 275, cd: 4 });
    const types = (p, k) => p.phases[k].map(e => e.type).join();
    t('an old projectile without optional settings converts to a valid one, and is not changed', () => {
      const w = flat(), before = JSON.stringify(w), r = F().validate(L().convert(w, 'old', 'Old'));
      return (r.ok && !r.ignored.length && r.value.phases.travel.some(e => e.type === 'smokelight' && e.radius === 10 && e.color === '#204060') && r.value.vRef === undefined && JSON.stringify(w) === before) || r.errors.join('; ');
    });
    t('effects that are switched off are left out', () => {
      const p = L().convert(Object.assign(flat(), { muzzle: 0, lnSmokeCount: 0 }), 'old', 'Old');
      return [types(p, 'launch'), types(p, 'contact'), types(p, 'exit')].join(';') === ';halo,heat,hole;halo,heat,hole' || JSON.stringify(p.phases);
    });
    t('the Riptide\'s ball is read and its lenses are kept', () => {
      const w = Object.assign(flat(), { riptide: true, rtPreTime: 4, rtCoreR: 0.3, rtColA: '#00ffff', rtColB: '#ffffff', rtHaloMax: 10, rtHaloOp: 0.5, rtDynColor: '#ffffff', rtDynMax: 4, rtDynMin: 2, rtDynRate: 3, rtDynOp: 0.5,
        rtLensInterval: 0.4, rtLensLife: 1.4, rtLensRadius: 9, rtLensFade: 0.7, rtLensStrength: 0.3, rtLensAccel: 0.3 });
      const r = F().validate(L().convert(w, 'old', 'Old'));
      return (r.ok && r.value.phases.pre.some(e => e.type === 'lens')) || r.errors.join('; ');
    });

    t('accumulation: the ball is pre-launch only, the inflow not at launch', () => {
      const v = phases => F().validate({ id: 'x', name: 'X', phases });
      return v({ pre: [{ type: 'accum', shape: 'core' }, { type: 'accpart' }], travel: [{ type: 'accpart', follow: false }], contact: [{ type: 'accpart', dur: 2 }] }).ok
        && !v({ launch: [{ type: 'accpart' }] }).ok && !v({ travel: [{ type: 'accum' }] }).ok && !v({ pre: [{ type: 'accpart', rate: -1 }] }).ok;
    });
    t('rays and rings: phases, the contact direction, the tick setting', () => {
      const v = phases => F().validate({ id: 'a', name: 'A', phases });
      return F().effect('ring', 'contact').dir === 'normal' && F().effect('rays', 'launch').dir === 'shot'
        && !v({ travel: [{ type: 'rays' }] }).ok && !v({ pre: [{ type: 'ring' }] }).ok
        && v({ launch: [{ type: 'ring', face: true }] }).ok && !v({ launch: [{ type: 'ring', face: 1 }] }).ok
        && !v({ launch: [{ type: 'rays', rays: -1 }] }).ok;
    });

    g('Ice asteroid break-up');
    const ICE = { impact: [100, 3500], count: [3, 9], countMax: 30, cone: [38, 4], force: [70, 400], volume: [1.5, 2.5], volumeAt: [10, 30] };
    const br = (impact, roll) => STS.view.fxMath.iceBreak(ICE, impact, roll || 0), is = (r, want) => Object.keys(want).every(k => Math.abs(r[k] - want[k]) < 1e-9) || JSON.stringify(r);
    t('a weak weapon gives the fewest pieces, the widest cone and the least force', () => [0, 25, 100].every(i => is(br(i), { count: 3, cone: 38, force: 70, volume: 1.5 }) === true && br(i, 0.999).count === 9));
    t('at the top impact and above it: 30 pieces, a narrow cone, the most force and volume', () => [3500, 9000].every(i => [0, 0.999].every(roll => is(br(i, roll), { count: 30, cone: 4, force: 400, volume: 2.5 }) === true)));
    t('a heavier weapon never gives fewer pieces, less force or a wider cone', () => {
      let was = br(0);
      for (let i = 100; i <= 3500; i += 100) { const r = br(i); if (r.count < was.count || r.force < was.force || r.cone > was.cone || r.volume < was.volume) return JSON.stringify([i, was, r]); was = r; }
      return true;
    });
    t('the pieces\u2019 total volume grows with their number', () => {
      const vol = n => STS.view.fxMath.iceBreak(Object.assign({}, ICE, { count: [n, n], countMax: n }), 0, 0).volume;
      return [[3, 1.5], [10, 1.5], [20, 2], [30, 2.5]].every(([n, v]) => Math.abs(vol(n) - v) < 1e-9) || [3, 10, 20, 30].map(vol).join();
    });

    g('Projectile library');
    const memory = text => { const m = { text: text || null, getItem: () => m.text, setItem: (k, v) => { m.text = v; } }; return m; };
    const lib = store => STS.projectileLibrary.create({ files: () => STS.projectileFiles, storage: () => store });
    const stored = (...list) => JSON.stringify({ format: 'sts-projectiles', version: 1, projectiles: list });
    const ids = l => l.list().map(x => x.id).join();
    t('the standard projectiles come from the library', () => (ids(STS.projectiles) === 'c2_large_cannon,c2_pulse_laser_copy,c3_artillery,c3_chaingun,c3_medium_cannon,hydra,large_cannon,medium_cannon,neon_5,neon_6,neon_projectile_1,neon_projectile_2,neon_projectile_3,neon_projectile_4,riptide,small_cannon' && STS.projectiles.get('small_cannon').name === 'Small Cannon') || ids(STS.projectiles));
    t('asteroid impact: C3 artillery breaks rocks into fragments, the C2 Large Cannon disintegrates them, every other projectile gets contact and exit; the weapon and the Force Wave are its defaults', () => {
      const list = STS.projectiles.list().map(x => STS.projectiles.get(x.id)), c3 = list.find(p => p.id === 'c3_artillery');
      const wave = c3.phases.launch.find(e => e.type === 'forcewave');
      return (list.every(p => p.asteroidImpact === (p.id === 'c3_artillery' ? 'fragment' : p.id === 'c2_large_cannon' || p.id.startsWith('c2_pulse_laser') ? 'disintegrate' : 'contact')) && c3.fragTight === 3 && c3.fragAngle === 24 && c3.fragAberrant === 30 && c3.fragForce === 133 && c3.fragRandom === 32 && c3.fragImpulse === 80
        && c3.fragToward === 'target' && wave && wave.radius === 45 && wave.force === 75 && STS.data.weapons.c2_large_cannon.look === 'c2_pulse_laser_copy') || JSON.stringify([c3.asteroidImpact, wave]);
    });
    t('asteroid impact: an unknown kind or a number outside its limits is refused, and a Force Wave is launch only', () => {
      const bad = change => { const p = STS.projectiles.get('c3_artillery'); change(p); return !STS.projectileFormat.validate(p).ok; };
      return bad(p => { p.asteroidImpact = 'melt'; }) && bad(p => { p.fragAngle = -1; }) && bad(p => { p.phases.exit.push({ type: 'forcewave' }); });
    });
    t('a saved projectile is there for a library loaded later from the same storage', () => {
      const store = memory(), r = lib(store).save(sample()), after = lib(store);
      return (r.ok && ids(after) === 'c2_large_cannon,c2_pulse_laser_copy,c3_artillery,c3_chaingun,c3_medium_cannon,hydra,large_cannon,medium_cannon,neon_5,neon_6,neon_projectile_1,neon_projectile_2,neon_projectile_3,neon_projectile_4,riptide,small_cannon,test_shot' && after.get('test_shot').name === 'Test shot') || r.errors.join('; ') || ids(after);
    });
    t('Riptide and Hydra are standard projectiles with their Arena effects', () => {
      const got = ['riptide', 'hydra'].map(id => { const p = STS.projectiles.get(id);
        return [p.preLead, p.speed, p.speedMin, p.speedMax].concat(['pre', 'launch', 'travel', 'contact', 'exit'].map(k => p.phases[k].map(e => e.type).join())).join(';'); });
      const hit = ';halo,halo,ribbon,smokelight;smoke,halo,halo,heat,hole;particles,particles,halo,smoke,heat,hole';
      return (got[0] === '11;855;200;900;accum,halo,halo,lens;halo,halo,particles,particles,smoke' + hit &&
        got[1] === '11;855;200;900;accum,accpart,accpart,lightning;ring,ring,ring,ring,rays,smoke,rays' + hit) || got.join(' | ');
    });
    t('what get returns is a copy', () => { const l = lib(memory()); l.get('small_cannon').phases.launch.length = 0; return l.get('small_cannon').phases.launch.length === 3; });
    t('a tuned standard projectile replaces the standard one, and removing it resets it', () => {
      const l = lib(memory()), p = l.get('small_cannon'); p.coreLen = 2; l.save(p);
      const tuned = l.get('small_cannon').coreLen, listed = l.list().length, r = l.remove('small_cannon');
      return (tuned === 2 && listed === 16 && r.ok && l.get('small_cannon').coreLen === 0.9) || tuned + ' ' + listed + ' ' + r.errors.join();
    });
    t('a stored projectile that fails the check is skipped, named and kept', () => {
      const store = memory(stored({ id: 'broken_one' }, sample())), l = lib(store), before = ids(l), why = l.problems().join();
      l.save(Object.assign(sample(), { id: 'second' }));
      return (before === 'c2_large_cannon,c2_pulse_laser_copy,c3_artillery,c3_chaingun,c3_medium_cannon,hydra,large_cannon,medium_cannon,neon_5,neon_6,neon_projectile_1,neon_projectile_2,neon_projectile_3,neon_projectile_4,riptide,small_cannon,test_shot' && why.includes('broken_one') && store.text.includes('broken_one')) || before + ' | ' + why;
    });
    t('storage that cannot be read as a list is not written over', () => {
      const store = memory('{not json'), l = lib(store), r = l.save(sample());
      return (!r.ok && store.text === '{not json' && l.problems().length === 1 && ids(l) === 'c2_large_cannon,c2_pulse_laser_copy,c3_artillery,c3_chaingun,c3_medium_cannon,hydra,large_cannon,medium_cannon,neon_5,neon_6,neon_projectile_1,neon_projectile_2,neon_projectile_3,neon_projectile_4,riptide,small_cannon') || store.text;
    });
    t('a save the browser refuses says so', () => {
      const r = lib({ getItem: () => null, setItem() { throw new Error('quota'); } }).save(sample());
      return (!r.ok && r.errors[0].includes('refused to save')) || r.errors.join();
    });
    t('blocked storage leaves the standard projectiles', () => {
      const l = STS.projectileLibrary.create({ files: () => STS.projectileFiles, storage: () => { throw new Error('blocked'); } });
      return (ids(l) === 'c2_large_cannon,c2_pulse_laser_copy,c3_artillery,c3_chaingun,c3_medium_cannon,hydra,large_cannon,medium_cannon,neon_5,neon_6,neon_projectile_1,neon_projectile_2,neon_projectile_3,neon_projectile_4,riptide,small_cannon' && !l.save(sample()).ok) || ids(l);
    });

    t('a beam\u2019s size scales the widths of its travel effects, least widths on screen too, and changes nothing else', () => {
      const p = STS.projectiles.get('c2_pulse_laser_copy');
      delete p.groups;
      const as = JSON.stringify(p);
      p.laserSize = 0.5;
      const drawn = F().applyGroups(p), wake = list => list.phases.travel.find(e => e.type === 'wake');
      return (wake(drawn).width === wake(p).width * 0.5 && wake(drawn).minWidth === wake(p).minWidth * 0.5 && wake(drawn).start === wake(p).start
        && JSON.stringify(drawn.phases.contact) === JSON.stringify(p.phases.contact) && wake(p).width === wake(JSON.parse(as)).width
        && F().applyGroups(Object.assign(p, { coreType: 'cylinder' })) === p) || JSON.stringify(wake(drawn));
    });

    g('Managing projectiles');
    const addTo = (l, name, from) => { const r = l.add(name, from); if (!r.ok) throw new Error(r.errors.join('; ')); return r.id; };
    t('a new projectile is complete, stored, and has effects from launch to exit', () => {
      const store = memory(), id = addTo(lib(store), 'New projectile'), p = lib(store).get(id);
      return (id === 'new_projectile' && ['launch', 'travel', 'contact', 'exit'].every(k => p.phases[k].length > 0)) || id;
    });
    t('a duplicate has the values of its source under a new id and name', () => {
      const l = lib(memory()), id = addTo(l, 'Small Cannon copy', 'small_cannon'), a = l.get('small_cannon'), b = l.get(id);
      delete a.id; delete a.name; const name = b.name; delete b.id; delete b.name;
      return (id === 'small_cannon_copy' && name === 'Small Cannon copy' && JSON.stringify(a) === JSON.stringify(b)) || id + ' ' + name;
    });
    t('a name or id already in use gets a number, and a standard id is never taken', () => {
      const l = lib(memory()), a = addTo(l, 'Shot'), b = addTo(l, 'Shot'), c = addTo(l, 'Small Cannon');
      return (a === 'shot' && b === 'shot_2' && l.get(b).name === 'Shot 2' && c === 'small_cannon_2' && l.get(c).name === 'Small Cannon 2') || [a, b, c].join();
    });
    t('a name without letters or digits still gives a valid id', () => addTo(lib(memory()), '\u2605\u2605') === 'projectile');
    t('a new projectile does not take the id of a stored entry that cannot be read', () => {
      const store = memory(stored({ id: 'new_projectile' })), id = addTo(lib(store), 'New projectile');
      return (id === 'new_projectile_2' && JSON.parse(store.text).projectiles.length === 2) || id;
    });
    t('renaming keeps the id', () => {
      const l = lib(memory()), id = addTo(l, 'One'), p = l.get(id); p.name = 'Two'; l.save(p);
      return (l.get(id).name === 'Two' && l.list().length === 17) || ids(l);
    });
    t('a standard projectile cannot be renamed', () => {
      const l = lib(memory()), p = l.get('small_cannon'); p.name = 'Mine'; l.save(p);
      return l.get('small_cannon').name === 'Small Cannon';
    });
    t('an unreadable tuned standard projectile is kept until it is removed', () => {
      const store = memory(stored({ id: 'small_cannon' })), l = lib(store), before = store.text;
      const entry = l.list().find(x => x.id === 'small_cannon'), refused = !l.save(l.get('small_cannon')).ok && store.text === before;
      return (entry.skipped && refused && l.remove('small_cannon').ok && l.save(l.get('small_cannon')).ok) || JSON.stringify(entry) + refused;
    });

    // The files themselves are read in Node only: the game reads them through data/projectile-files.js.
    if (typeof require !== 'function' || typeof module === 'undefined') return;
    g('Standard projectiles (sts/projectiles)');
    const file = id => require('../../projectiles/' + id + '.json');
    const NAMES = { small_cannon: 'Small Cannon', medium_cannon: 'Medium Cannon' };
    for (const [id, name] of Object.entries(NAMES)) {
      t(id + '.json is valid and complete, with its id and name', () => {
        const p = file(id), r = F().validate(p), filled = r.ok && JSON.parse(JSON.stringify(r.value));
        // The settings that came with the laser are left out of the older files: they read as their defaults, which change nothing there.
        if (filled) {
          for (const k of ['coreType', 'laserSize', 'laserWidth', 'laserGlow', 'laserColor', 'laserFade', 'laserFar', 'laserTravel']) if (!(k in p)) delete filled[k];
          for (const list of Object.values(filled.phases)) for (const e of list) if (e.type === 'halo' && e.opEnd === 0) delete e.opEnd;
        }
        return (r.ok && !r.ignored.length && p.id === id && p.name === name && JSON.stringify(filled) === JSON.stringify(p)) || r.errors.concat(r.ignored).join('; ') || 'not complete';
      });
    }
    // Numbers worked out by hand from the weaponFx values, so that a slip in the conversion does not pass by being in both.
    const holds = (id, want) => {
      const p = file(id), out = [];
      for (const [path, v] of Object.entries(want)) {
        const got = path.split('.').reduce((o, k) => o && o[k], p);
        if (typeof v === 'number' ? !(Math.abs(got - v) < 1e-9) : got !== v) out.push(path + ': ' + got + ', expected ' + v);
      }
      return out.join('; ') || true;
    };
    const order = id => F().PHASES.map(f => types(file(id), f.key)).join(';');
    t('both cannons have the same effects in the same order', () => ['small_cannon', 'medium_cannon'].every(id => order(id).replace(',smokelight', '') === ';halo,halo,smoke;halo,ribbon;smoke,halo,heat,hole;particles,particles,halo,smoke,heat,hole') || order('small_cannon'));
    t('small cannon: the converted numbers', () => holds('small_cannon', {
      core: '#e4f0ff', coreRadius: 0.1, coreLen: 0.9, power: 2.3, preLead: 0,
      'phases.launch.0.size': 1.1, 'phases.launch.0.color': '#b7c8fb', 'phases.launch.1.size': 7.6, 'phases.launch.1.time': 0.25,
      'phases.launch.2.count': 75, 'phases.launch.2.speed': 299.75, 'phases.launch.2.speedMode': undefined, 'phases.launch.2.grow': 2.25, 'phases.launch.2.colRand': 0,
      'phases.travel.0.size': 3, 'phases.travel.0.color': '#4d9dff', 'phases.travel.1.color': '#a6ceff', 'phases.travel.1.fade': 5,
      'phases.contact.0.count': 26, 'phases.contact.0.speed': 1.5, 'phases.contact.0.scatter': 0.9, 'phases.contact.1.size': 16.32, 'phases.contact.2.color': '#ff0000',
      'phases.exit.0.count': 70, 'phases.exit.0.speed': 6.82, 'phases.exit.0.fade': 2.208, 'phases.exit.1.speed': 21.7, 'phases.exit.2.size': 11.52,
      'phases.exit.3.count': 36, 'phases.exit.3.dur': 4, 'phases.exit.3.fade': 2.125, 'phases.exit.3.scatter': 0.35 }));
    t('medium cannon: the converted numbers', () => holds('medium_cannon', {
      core: '#ffffff', coreRadius: 0.1, coreLen: 0.9, power: 2.3, preLead: 0,
      'phases.launch.0.color': '#ffff00', 'phases.launch.1.size': 5.22, 'phases.launch.1.time': 0.66,
      'phases.launch.2.count': 78, 'phases.launch.2.speed': 110, 'phases.launch.2.vt': 0.066, 'phases.launch.2.size': 6.15, 'phases.launch.2.color2': '#8c8c8c',
      'phases.travel.0.size': 4, 'phases.travel.0.color': '#94ff30', 'phases.travel.0.opacity': 0.75, 'phases.travel.1.color': '#caff98', 'phases.travel.1.fade': 6,
      'phases.exit.0.fade': 6.08, 'phases.exit.1.speed': 17.205, 'phases.exit.3.count': 96, 'phases.exit.3.dur': 8, 'phases.exit.3.fade': 8.5, 'phases.exit.3.opacity': 0.65 }));
  });
  (STS.tests.extra = STS.tests.extra || []).push(({ g, t }) => {
    g('Projectile preview stage');
    const V = () => STS.view, W = () => Object.keys(STS.data.weapons);
    const shot = (outcome, weaponType) => V().projectileShot({ weaponType: weaponType || W()[0], projectile: 'medium_cannon', outcome, distance: 250 });
    const types = s => s.events.map(e => e.type);
    t('every outcome sends the events a battle would send, in time order', () => V().projectileOutcomes.every(([id]) => {
      const s = shot(id), n = types(s);
      return n[0] === 'ShotFired' && n[1] === 'ProjectileArrived' && s.events[0].hit === (id !== 'miss') && n.includes('ShieldHit') === (id === 'shield') &&
        n.includes('ComponentHit') === (id === 'entry' || id === 'through') && s.events.every((e, i) => !i || e.time >= s.events[i - 1].time);
    }) || 'bad events');
    t('the preview\u2019s K and K max come before the projectile\u2019s, separately for effects and particles', () => {
      const M = V().fxMath, far = 100000, G = STS.data.view.kappa, k = (particle, wp, set) => M.shotKappa(far, particle, wp, set);
      const got = [k(false), k(true), k(false, { kMax: 2 }), k(false, { kMax: 2 }, { k: 0, max: 9 }), k(true, {}, { k: 0, max: 8 }),
        k(false, { kOverride: 4 }), k(false, { kOverride: 4 }, { k: 0, max: 2 }), k(true, { kOverride: 4 }, { k: 1.5, max: 0 }), k(false, {}, { k: 0, max: 0 })];
      const want = [G.max, G.maxP, 2, 9, 8, 4, 4, 1.5, G.max];
      return got.join() === want.join() || got.join();
    });
    t('only "entry and exit" passes through', () => (!shot('entry').events[2].penetrates && shot('through').events[2].penetrates) || 'bad');
    t('with the target shield up, a shot gets through it before it reaches the hull', () => ['shield', 'entry', 'through', 'miss'].every(outcome => {
      const hits = V().projectileShot({ weaponType: W()[0], outcome, distance: 250, shield: true }).events.filter(e => e.type === 'ShieldHit' || e.type === 'ComponentHit');
      const got = hits.map(e => e.result || e.type).join();
      return got === { shield: 'deflected', entry: 'penetrated,ComponentHit', through: 'penetrated,ComponentHit', miss: '' }[outcome];
    }) || 'bad shield events');
    t('there are four columns: 250, 800 and 2000 u, and the shoulder view', () => {
      const v = V().projectileViews();
      return (v.map(x => x.distance).join() === '250,800,2000,800' && v.map(x => x.shoulder).join() === 'false,false,false,true') || JSON.stringify(v);
    });
    t('a column can show any offered distance, the shoulder view or a free camera', () => {
      const v = V().projectileViews(['100', '2500', 'shoulder', { view: 'free', distance: 1500 }], 500);
      return (V().projectileDistances.join() === '100,250,500,800,1500,2000,2500' && v.map(x => x.distance).join() === '100,2500,500,1500' &&
        v.map(x => x.free).join() === 'false,false,false,true') || JSON.stringify(v);
    });
    t('the shoulder view takes any offered distance, else 800 u', () =>
      [[100, 100], [1500, 1500], [333, 800], [undefined, 800]].every(([a, b]) => V().projectileViews(null, a)[3].distance === b) || 'bad');
    t('weapon stats of no weapon of the game set the flight time and the effect scale limits', () => {
      const own = { speedBase: 100 };
      const shot = V().projectileShot({ weaponType: 'preview_custom', weapon: own, outcome: 'miss', distance: 250 }), arrives = shot.events.find(e => e.type === 'ProjectileArrived').time - shot.events[0].time;
      return (Math.abs(arrives - 2.5) < 1e-9 && !STS.data.weapons.preview_custom) || JSON.stringify([arrives]);
    });
    t('a shot can start at any time and carries its own id, so that shots can overlap', () => {
      const s = V().projectileShot({ weaponType: W()[0], outcome: 'entry', distance: 800, start: 12, id: 'stage7' });
      return (s.events[0].time === 12 && Math.abs(s.events[1].time - 12 - 800 / STS.data.weapons[W()[0]].speedBase) < 1e-9 && s.events.every(e => e.projectileId === 'stage7')) || 'bad';
    });
    t('the "fire as" weapon sets the hit time', () => W().every(id => { const e = shot('miss', id).events; return Math.abs(e[1].time - e[0].time - 250 / STS.rules.shotSpeed(STS.data.weapons[id])) < 1e-9; }) || 'bad');
    t('the chosen look is used in place of the weapon\'s own', () => {
      const id = W()[0], M = V().fxMath;
      return (M.weaponLook(id, STS.projectiles.get('medium_cannon')).plColor === STS.projectiles.get('medium_cannon').plColor && M.weaponLook(id).core === STS.projectiles.get(M.weaponKey(id)).core) || 'bad';
    });

    g('Projectile pre-launch');
    t('a charge comes first and delays the shot by its length; without one nothing changes', () => {
      const id = W()[0], of = charge => V().projectileShot({ weaponType: id, outcome: 'entry', distance: 250, start: 1, charge }).events;
      const none = of(0), two = of(2), at = (list, type) => list.find(e => e.type === type);
      return (!at(none, 'ChargeStarted') && two[0].type === 'ChargeStarted' && two[0].time === 1 && two[0].chargeTime === 2 && at(two, 'ShotFired').time === 3 &&
        Math.abs(at(two, 'ProjectileArrived').time - at(none, 'ProjectileArrived').time - 2) < 1e-9 && two[0].weaponId === at(two, 'ShotFired').weaponId) || JSON.stringify(two);
    });
    t('the charge events reach the effects', () => ['ChargeStarted', 'ChargeCancelled'].map(type => V().fxMath.effectFor({ type, weaponType: W()[0] }).kind).join() === 'charge,chargeEnd' || 'bad');
    t('a charge halo waits for its stretched delay, grows with the charge and goes on clear', () => {
      let size = 0; const made = [];
      class Hue { set() { return this; } lerp() { return this; } }
      const sprite = () => { const s = { visible: false, position: { copy() { return this; }, addScaledVector() { return this; } }, scale: { setScalar: v => { size = v; } }, material: { color: new Hue(), opacity: 0 } }; made.push(s); return s; };
      const fx = V().createChargeFx({ T: { Color: Hue }, sprite, removeSprite() {} });
      fx.start([F().effect('halo', 'pre', { delay: 1, size: 4, sizeFrom: 0.5, opacity: 0.8, opFrom: 0 }), F().effect('smoke', 'pre')]);
      const at = (t, share) => fx.step({ pos: {}, dir: {}, k: 2, t, share, scale: 2 });
      at(1.9, 0.4); const early = made[0].visible;
      at(4, 1); const full = [made[0].visible, size, made[0].material.opacity];
      fx.clear();
      return (made.length === 1 && !early && full.join() === 'true,8,0.8' && !made[0].visible) || [made.length, early, full].join();
    });

    t('an inflow spawns at its rate, inside its spawn shell, and a timed one ends', () => {
      class Vec { constructor(x = 0, y = 0, z = 0) { Object.assign(this, { x, y, z }); } clone() { return new Vec(this.x, this.y, this.z); }
        addScaledVector(v, s) { this.x += v.x * s; this.y += v.y * s; this.z += v.z * s; return this; } add(v) { return this.addScaledVector(v, 1); }
        multiplyScalar(s) { this.x *= s; this.y *= s; this.z *= s; return this; } crossVectors() { return this; } normalize() { return this; } }
      class Hue { lerp() { return this; } }
      const born = [], kit = { T: { Vector3: Vec, Color: Hue }, spawn: p => born.push(Math.hypot(p.x, p.y, p.z)), rndVec: () => new Vec(1, 0, 0), rmK: () => 1, Kat: () => 1 };
      const player = V().createPhasePlayer(kit);
      player.play([F().effect('accpart', 'contact', { rate: 100, dur: 1, radius: 1, reach: 2, randReach: 0, randTarget: 0 })], { pos: () => new Vec(), wp: null });
      for (let i = 0; i < 30; i++) player.step(0.05);
      return (Math.abs(born.length - 100) <= 1 && born.every(d => Math.abs(d - 3) < 1e-9) && player.pending() === 0) || [born.length, born[0], player.pending()].join();
    });

    t('a speed ramp makes inflow particles born later faster, speeds up those in flight, and leaves the way they go unchanged', () => {
      class Vec { constructor(x = 0, y = 0, z = 0) { Object.assign(this, { x, y, z }); } clone() { return new Vec(this.x, this.y, this.z); }
        addScaledVector(v, s) { this.x += v.x * s; this.y += v.y * s; this.z += v.z * s; return this; } add(v) { return this.addScaledVector(v, 1); }
        multiplyScalar(s) { this.x *= s; this.y *= s; this.z *= s; return this; } crossVectors() { return this; } normalize() { return this; } }
      class Hue { set() { return this; } lerp() { return this; } }
      const born = [], kit = { T: { Vector3: Vec, Color: Hue }, rndVec: () => new Vec(1, 0, 0), rmK: () => 1, kat: () => 1,
        spawn: (...a) => born.push({ v: Math.abs(a[1].x), life: a[4], mo: a[19] }) };
      const E = F().effect('accpart', 'pre', { rate: 100, ramp: 0, radius: 0, reach: 10, speed: 10, swirl: 0, randReach: 0, randSpeed: 0, randTarget: 0, speedRamp: 3 });
      const fx = V().createChargeFx(kit);
      fx.start([E]);
      for (let i = 1; i <= 100; i++) fx.step({ pos: new Vec(), k: 1, t: i * 0.1, share: i / 100, time: 10, scale: 1, stop: Infinity });
      const first = born[0], last = born[born.length - 1], near = (a, b) => Math.abs(a - b) < 1e-6;
      // the way each covers in its life, by the profile the pool moves it with
      const way = p => V().fxMath.profDist(p.life, 1e-6, p.mo.t1, p.v, p.mo.vT, p.mo.acc, p.mo.cap);
      return (near(first.v, 10.2) && near(last.v, 30) && first.mo.acc > 0 && near(first.mo.cap, 30) && born.every(p => Math.abs(way(p) - 10) < 1e-3)
        && first.life < 1 && near(last.life, 1 / 3)) || JSON.stringify([first, last]);
    });

    t('the aiming laser searches inside the miss cone, never on a refused place', () => {
      let i = 0; const rand = () => (i = (i * 0.618 + 0.377) % 1), pts = V().phaseMath.seekPoints(5, 8, rand), r = pts.map(p => Math.atan(Math.hypot(p.a, p.b)) * 180 / Math.PI);
      const clear = V().phaseMath.seekPoints(5, 8, Math.random, (a) => a > 0);
      return (pts.length === 5 && r.every(x => x > 3 && x <= 8) && clear.every(p => p.a > 0)) || r.join();
    });
    t('the laser starts off the target, is on it when the seek ends, is on it again at the shot', () => {
      const E = F().effect('laser', 'pre'), pts = [1, 2, 3, 4, 5].map(a => ({ a, b: 0 })), at = x => V().phaseMath.laserState(E, pts, x, 4, 1);
      return (at(0).a === 1 && Math.abs(at(0.44).a - 2) < 1e-9 && at(2.199).a < 0.1 && Math.abs(at(2.2).a) < 1e-9 &&
        Math.abs(at(4).a) < 1e-9) || [at(0.44).a, at(2.199).a, at(4).a].join();
    });
    t('the aiming laser never stops moving, in the seek, the aim adjustment or the fade', () => {
      const E = F().effect('laser', 'pre'), pts = [{ a: 0.1, b: 0 }, { a: -0.1, b: 0.05 }, { a: 0, b: -0.1 }, { a: 0.08, b: 0.08 }, { a: -0.09, b: -0.03 }];
      for (const n of [1, 5]) {
        let was = V().phaseMath.laserState(E, pts.slice(0, n), 0, 4, 1);
        for (let t = 0.02; t < 4.75; t += 0.02) {
          const now = V().phaseMath.laserState(E, pts.slice(0, n), t, 4, 1);
          if (!(Math.hypot(now.a - was.a, now.b - was.b) > 1e-5)) return n + ' points: still at ' + t.toFixed(2);
          was = now;
        }
      }
      return true;
    });
    t('lasers on one target do not add up: each gives way to the earlier ones of its target only', () => {
      const got = V().phaseMath.earlierRays([['a', 'b', 'c'], ['d']]).map(([r, o]) => r + ':' + o.join('')).join();
      return got === 'a:,b:a,c:ab,d:' || got;
    });
    t('a laser saved with the old pulse settings is still read, without them', () => {
      const p = JSON.parse(JSON.stringify(STS.projectiles.get('large_cannon')));
      Object.assign(p.phases.pre[0], { peak: 0.85, halo: 1.6, pulseTime: 0.7 });
      const r = F().validate(p);
      return (r.ok && !('peak' in r.value.phases.pre[0]) && !('halo' in r.value.phases.pre[0]) && !('pulseTime' in r.value.phases.pre[0])) || r.errors.join('; ');
    });
    t('the C1 Large Cannon charges for 4 s without using energy, and draws with its own projectile', () => {
      const w = STS.data.weapons.c1_large_cannon, p = STS.projectiles.get(w.look);
      return (w.look === 'large_cannon' && w.chargeTime === 4 && w.chargeRate === 0 && [w.speedBase, p.speed, p.speedMin, p.speedMax].join() === '500,500,300,800' &&
        p.preLead === 4 && p.phases.pre[0].type === 'laser' && p.phases.travel[0].color === '#ff1a1a') || JSON.stringify(w);
    });

    t('a far aiming laser is never thinner on screen than 1.5 px to each side', () => {
      const widths = [];
      class Hue { set() { return this; } lerp() { return this; } }
      class Spot { copy() { return this; } lerp() { return this; } }
      const spr = () => ({ position: new Spot(), scale: { setScalar() {} }, material: { color: new Hue() } });
      const fx = V().createChargeFx({ T: { Color: Hue, Vector3: Spot }, sprite: spr, ribbon: () => ({ geo: { setDrawRange() {} }, mesh: {} }),
        kat: () => 1, pixel: () => 2, ribVert: (r, i, p, a, b, w) => widths.push(w), ribFinish() {} });
      fx.start([F().effect('laser', 'pre', { width: 0.12 })], () => []);
      fx.step({ pos: {}, k: 1, t: 0, scale: 1, time: 4, aim: () => ({}) });
      return (widths.length === 24 && widths.every(w => w === 3)) || widths.slice(0, 3).join();
    });

    g('Projectile phase player');
    // Just enough of three.js for the halo effect; what the player asks of the engine is written down.
    class Vec {
      constructor(x = 0, y = 0, z = 0) { Object.assign(this, { x, y, z }); }
      clone() { return new Vec(this.x, this.y, this.z); }
      multiplyScalar(k) { this.x *= k; this.y *= k; this.z *= k; return this; }
      dot(v) { return this.x * v.x + this.y * v.y + this.z * v.z; }
      length() { return Math.sqrt(this.dot(this)); }
      lengthSq() { return this.dot(this); }
      normalize() { return this.multiplyScalar(1 / (this.length() || 1)); }
      crossVectors(a, b) { this.x = a.y * b.z - a.z * b.y; this.y = a.z * b.x - a.x * b.z; this.z = a.x * b.y - a.y * b.x; return this; }
      negate() { return this.multiplyScalar(-1); }
      addScaledVector(v, k) { this.x += v.x * k; this.y += v.y * k; this.z += v.z * k; return this; }
    }
    const rig = (K = 2, Color = class {}) => {
      const discs = [], lights = [], slots = [];
      const player = V().createPhasePlayer({ T: { Vector3: Vec, Color }, Kat: () => K, Kp: () => K, rmK: () => 1, rndVec: () => new Vec(0, 1, 0), smokeScale: 1,
        smoke: () => { slots.push({ dead: false }); return slots[slots.length - 1]; }, emit: (h, fn) => fn(), smokeRand: (a, b) => [a, b],
        spawn: (pos, vel, s0, s1, life, color, additive, op, drag, rise, c1, wait) => discs.push({ x: pos.x, speed: vel.length(), s0, s1, life, color, op, wait }),
        flash: (pos, color, amt, distance, dur, curve, quick) => lights.push({ x: pos.x, color, amt, distance, dur, curve, quick }) });
      return { player, discs, lights, slots, ctx: { dir: new Vec(1, 0, 0), pos: () => new Vec(), speed: 100, wp: {} } };
    };
    const close = (a, b) => (typeof a === 'number' ? Math.abs(a - b) < 1e-9 : a === b);
    const same = (got, want) => (got.length === want.length && got.every((o, i) => Object.keys(want[i]).every(k => close(o[k], want[i][k])))) || JSON.stringify(got);

    t('the launch halos of each cannon are the flash and the ring of its view.weaponFx look', () => Object.entries(OLD_LOOKS).every(([id, w]) => {
      const r = rig(), k = 2, d = w.lnFlashDisc * k, x = w.lnFlashOffset * k;
      r.player.play(STS.projectiles.get(id).phases.launch.filter(e => e.type === 'halo'), r.ctx);
      return same(r.discs, [
        { x: 0, s0: 0.9 * k * w.muzzle, s1: 1.1 * k * w.muzzle, life: 1, color: w.tint, op: 0.5 },
        { x, s0: d * 0.5, s1: d, life: w.lnFlashTime, color: w.lnFlashColor, op: 1 },
        { x, s0: d * 0.25, s1: d * 0.5, life: w.lnFlashTime * 0.7, color: '#fff2dc', op: 1 }]) === true &&
        r.lights.length === 0;
    }) || 'differs');
    t('a delayed effect waits on the player\'s clock, stands still with it, and is dropped by reset', () => {
      const r = rig(), late = F().effect('halo', 'launch', { delay: 1 });
      r.player.play([late], r.ctx); r.player.step(0); r.player.step(0.6);
      const before = r.discs.length; r.player.step(0.6); const after = r.discs.length;
      r.player.play([late], r.ctx); r.player.reset(); r.player.step(5);
      return (before === 0 && after === 1 && r.discs.length === 1 && r.player.pending() === 0) || [before, after, r.discs.length].join();
    });
    t('travel emitters give their rate a second after the delay, until the shot is gone', () => {
      const r = rig(); let alive = true; r.ctx.alive = () => alive;
      r.player.travel([F().effect('halo', 'travel'), F().effect('ribbon', 'travel')], r.ctx);        // drawn elsewhere, not emitters
      const skipped = r.player.pending();
      r.player.travel([F().effect('smoke', 'travel', { rate: 10, delay: 0.5 })], r.ctx);
      r.player.step(0.5); const early = r.discs.length;
      r.player.step(0.5); const due = r.discs.length;
      alive = false; r.player.step(1);
      return (skipped === 0 && early === 0 && due === 5 && r.discs.length === 5 && r.slots.length === 1 && r.player.pending() === 0) || [skipped, early, due, r.discs.length, r.slots.length].join();
    });
    // a shot flying along x, stepped `n` times over `time` seconds
    const flown = (settings, n, time, speed = 100) => {
      class Tint { clone() { return new Tint(); } lerp() { return this; } multiplyScalar() { return this; } }
      const r = rig(2, Tint); let x = 0; r.ctx.pos = () => new Vec(x, 0, 0);
      r.player.travel([F().effect('particles', 'travel', Object.assign({ randPos: 0, cone: 0 }, settings))], r.ctx);
      for (let i = 0; i < n; i++) { x += speed * time / n; r.player.step(time / n); }
      return r.discs.map(d => d.x);
    };
    t('a per-distance emitter gives its number per unit flown (\u00f7 the effect scale), at any frame rate', () => {
      const a = flown({ per: 'distance', perUnit: 1 }, 10, 1), b = flown({ per: 'distance', perUnit: 1 }, 97, 1), c = flown({ per: 'distance', perUnit: 1 }, 97, 2, 50);
      return (a.length === 50 && b.length === 50 && c.length === 50) || [a.length, b.length, c.length].join();
    });
    t('per-distance particles are spread along the way flown, not heaped where the frames end', () => {
      const xs = flown({ per: 'distance', perUnit: 1 }, 2, 1).sort((p, q) => p - q);
      return (xs.length === 50 && xs.every((x, i) => x >= 2 * i - 1e-9 && x <= 2 * i + 2 + 1e-9)) || JSON.stringify(xs);
    });
    t('a per-distance emitter leaves nothing behind for the start delay', () => {
      const xs = flown({ per: 'distance', perUnit: 1, delay: 0.25 }, 2, 1);
      return (xs.length === 37 && xs.every(x => x >= 25 - 1e-9)) || xs.length + ' ' + Math.min(...xs);
    });
    t('particle emitters count per second unless told otherwise', () => F().effect('particles', 'travel').per === 'time' && flown({ rate: 20 }, 10, 1).length === 20);
    t('effect types of later steps are left out', () => { const r = rig(); r.player.play(['ribbon', 'heat', 'hole'].map(k => ({ type: k, delay: 0 })), r.ctx); r.player.step(1); return (!r.discs.length && !r.lights.length && !r.player.pending()) || 'drawn'; });
    const still = { cone: 0, randSpeed: 0, randDist: 0, randSize: 0, randLife: 0, randPos: 0 };
    t('a smoke speed is in u/s times the particle K, whatever the shot speed', () => [1, 4].every(k => {
      const r = rig(k); r.player.play([F().effect('smoke', 'launch', Object.assign({ count: 3, speed: 40, motion: 'drag' }, still))], r.ctx);
      return r.discs.length === 3 && r.discs.every(d => close(d.speed, 40 * k) && d.color !== undefined && close(d.s1, d.s0 / 0.4 * 1.8));
    }) || 'differs');
    t('smoke over a duration comes out in time, inside one smoke slot', () => {
      const r = rig(); r.player.play([F().effect('smoke', 'launch', { count: 8, dur: 2 })], r.ctx);
      const at0 = r.discs.length; r.player.step(1); const at1 = r.discs.length; r.player.step(5);
      return (at0 === 0 && at1 === 4 && r.discs.length === 8 && r.slots.length === 1 && r.player.pending() === 0) || [at0, at1, r.discs.length, r.slots.length].join();
    });
    t('a smoke emitter whose slot was taken stops emitting', () => {
      const r = rig(); r.player.play([F().effect('smoke', 'launch', { count: 8, dur: 2 })], r.ctx);
      r.player.step(1); r.slots[0].dead = true; r.player.step(1);
      return (r.discs.length === 4 && r.player.pending() === 0) || r.discs.length;
    });
    t('the smoke multi-emitter lays all its puffs at once, to the target distance, later ones revealed by their delay', () => {
      const r = rig(); r.player.play([F().effect('multismoke', 'launch', { rays: 3, puffs: 5, dist: 50, angle: 0, delay: 1, dur: 2, randDist: 0, randPos: 0 })], r.ctx);
      const far = Math.max(...r.discs.map(d => d.x)), waits = r.discs.map(d => d.wait);
      return (r.discs.length === 15 && r.slots.length === 1 && r.player.pending() === 0 && far > 80 && far <= 100 && Math.min(...waits) > 1 && Math.max(...waits) <= 3) || [r.discs.length, far].join();
    });
    const hit = (r, more) => Object.assign(r.ctx, { normal: () => new Vec(1, 0, 0) }, more);
    const flashes = (id, phase) => STS.projectiles.get(id).phases[phase].filter(e => e.type === 'halo');
    t('the contact flash of each cannon is that of its view.weaponFx look', () => Object.entries(OLD_LOOKS).every(([id, w]) => {
      const r = rig(), k = 2; r.player.play(flashes(id, 'contact'), hit(r));
      return same(r.discs, [{ x: 0.08 * k, s0: w.contactSize * k, s1: w.contactSize * k * 3.4, life: 0.2, color: '#fff3d6', op: 1 }]) === true &&
        r.lights.length === 0;
    }) || 'differs');
    t('the exit flash of each cannon fits the hull face', () => Object.entries(OLD_LOOKS).every(([id, w]) => {
      const r = rig(), k = 2, rh = 1.7, d = 2 * rh * w.exitFlash; r.player.play(flashes(id, 'exit'), hit(r, { cap: ref => rh / (ref * k) }));
      return same(r.discs, [{ x: 0.06 * k, s0: d * 0.6, s1: d, life: 1.5, color: w.heat }, { x: 0.06 * k, s0: d * 0.3, s1: d * 0.55, life: 0.6, color: '#fff2dc' }]);
    }) || 'differs');
    t('smoke on a surface leaves along its normal, and muted or gone holds it back', () => {
      const r = rig(), E = F().effect('smoke', 'exit', Object.assign({ count: 8, dur: 2, speed: 3, motion: 'drag' }, still)), slot = { dead: false };
      let muted = false, alive = true;
      r.player.play([E], hit(r, { dir: new Vec(0, 0, 1), slot, muted: () => muted, alive: () => alive }));
      r.player.step(0.5); const first = r.discs.length; muted = true; r.player.step(0.5); const held = r.discs.length;
      alive = false; r.player.step(0.5);
      return (first === 2 && held === 2 && r.slots.length === 0 && r.player.pending() === 0) || [first, held, r.slots.length].join();
    });
    t('only smoke effects count as exit smoke', () => ['smoke', 'multismoke', 'halo', 'particles'].map(type => V().phaseMath.isSmoke({ type })).join() === 'true,true,false,false' || 'bad');
    t('an emitter gives out its whole count over its time, evenly or falling to zero', () => {
      const P = V().phaseMath, at = (taper, t) => P.emitted({ taper }, 40, t, 4);
      return (at('even', 2) === 20 && at('fade', 2) === 30 && at('even', 9) === 40 && at('fade', 4) === 40) || 'bad';
    });
    // The travel part, with a stand-in for the sprites and ribbons.
    const travel = () => {
      const sprites = [], ribbons = [], verts = [];
      class Spot extends Vec {
        set(x, y, z) { return Object.assign(this, { x, y, z }); }
        copy(v) { return this.set(v.x, v.y || 0, v.z || 0); }
        fromArray(a, i) { return this.set(a[i], a[i + 1], a[i + 2]); }
        add(v) { return this.set(this.x + v.x, (this.y || 0) + (v.y || 0), (this.z || 0) + (v.z || 0)); }
        sub(v) { return this.set(this.x - v.x, (this.y || 0) - (v.y || 0), (this.z || 0) - (v.z || 0)); }
        length() { return Math.hypot(this.x, this.y || 0, this.z || 0); }
        multiplyScalar(k) { return this.set(this.x * k, (this.y || 0) * k, (this.z || 0) * k); }
        distanceTo(v) { return Math.hypot(this.x - v.x, this.y - v.y, this.z - v.z); }
      }
      class Col { set(c) { this.hex = c; this.mix = 0; return this; } lerp(c, a) { this.mix = a; return this; } }
      const fx = V().createTravelFx({ T: { Vector3: Spot, Color: Col }, viewWidth: () => 100, removeSprite: () => {}, removeRibbon: () => {}, ribFinish: () => {},
        sprite: () => { const s = { position: new Spot(), scale: { setScalar(v) { this.v = v; } }, material: { color: new Col() }, visible: false }; sprites.push(s); return s; },
        ribbon: () => { const r = { mesh: {}, geo: { setDrawRange() {} } }; ribbons.push(r); return r; },
        ribVert: (r, i, p, prev, next, w, c, a) => verts.push({ i, x: p.x, z: p.z || 0, w, a }) });
      const at = (x, alpha = 1) => ({ pos: new Spot(x), core: new Spot(x - 1), dir: new Spot(1), k: 2, distance: 50, alpha });
      return { fx, sprites, ribbons, verts, at };
    };
    t('a travel halo rides on the core at its offset, at effect K, tinted with the shooter colour', () => {
      const r = travel(); r.fx.start([F().effect('halo', 'travel', { size: 3, offset: 0.5, opacity: 0.6, tint: 0.2 })], '#ff0000'); r.fx.step(r.at(10, 0.5), 0.1);
      const s = r.sprites[0];
      return (s.visible && close(s.position.x, 10) && close(s.scale.v, 6) && close(s.material.opacity, 0.3) && close(s.material.color.mix, 0.2)) || JSON.stringify(s);
    });
    t('a delayed travel halo appears in time, and a pulsing one runs between its smallest and full size', () => {
      const r = travel(), P = V().phaseMath.pulseOf, E = { pulse: 2, pulseMin: 0.4 };
      r.fx.start([F().effect('halo', 'travel', { delay: 1 })]); r.fx.step(r.at(0), 0.5);
      const before = r.sprites[0].visible; r.fx.step(r.at(0), 0.6);
      return (!before && r.sprites[0].visible && close(P(E, 0), 0.4) && close(Math.round(P(E, 0.25) * 1000) / 1000, 1) && P({ pulse: 0 }, 3) === 1) || 'bad';
    });
    t('a ribbon starts behind the nose, outlives the shot and is gone after its fade time', () => {
      const r = travel(); r.fx.start([F().effect('ribbon', 'travel', { tail: 1, width: 1, taper: 0.5, fade: 2 })]);
      r.fx.step(r.at(10), 0.1); r.fx.step(r.at(20), 0.1);
      const head = r.verts[r.verts.length - 1]; r.fx.stop();
      const kept = r.fx.step(r.at(20), 1), gone = r.fx.step(r.at(20), 1.5);
      return (close(head.x, 18) && close(head.w, 1) && kept === false && gone === true) || JSON.stringify([head, kept, gone]);
    });
    t('a dissipating ribbon is laid straight, then moves apart sideways as it ages; a plain one stays put', () => {
      const spread = zigzag => {
        const r = travel(); r.fx.start([F().effect('ribbon', 'travel', { zigzag, kink: 5, fade: 20 })]);
        const sideways = (x, dt) => { r.verts.length = 0; r.fx.step(r.at(x), dt); return Math.max(...r.verts.map(v => Math.abs(v.z))); };
        sideways(0, 0.2); const young = sideways(40, 0.2); r.fx.stop();
        return [young, sideways(40, 8)];
      };
      const plain = spread(0), jag = spread(60);
      return (plain[0] === 0 && plain[1] === 0 && jag[1] > 5 && jag[1] > 3 * jag[0]) || JSON.stringify([plain, jag]);
    });
    t('a longer time to the full zig-zag keeps a dissipating ribbon straighter at the same age', () => {
      const at8 = zigTime => { const r = travel(); r.fx.start([F().effect('ribbon', 'travel', { zigzag: 60, zigTime, kink: 5, fade: 20 })]);
        r.fx.step(r.at(0), 0.2); r.fx.step(r.at(40), 0.2); r.fx.stop(); r.verts.length = 0; r.fx.step(r.at(40), 8);
        return Math.max(...r.verts.map(v => Math.abs(v.z))); };
      const quick = at8(10), slow = at8(80);
      return (quick > 5 && slow < quick / 4) || [quick, slow].join();
    });
    t('a later shot reuses the sprites and ribbons of its slot, and every travel effect gets its own', () => {
      const r = travel(), list = [F().effect('halo', 'travel'), F().effect('halo', 'travel'), F().effect('ribbon', 'travel')];
      r.fx.start(list); r.fx.step(r.at(0), 0.1); r.fx.start(list.slice(1)); r.fx.step(r.at(0), 0.1);
      return (r.sprites.length === 2 && r.ribbons.length === 1 && r.sprites[0].visible && !r.sprites[1].visible) || [r.sprites.length, r.ribbons.length].join();
    });
    t('lightning arcs are limited per engine, follow the quality share and give their ribbons back', () => {
      class Pt extends Vec {
        clone() { return new Pt(this.x, this.y, this.z); }
        copy(v) { return Object.assign(this, { x: v.x, y: v.y, z: v.z }); }
        add(v) { return this.addScaledVector(v, 1); }
        sub(v) { return this.addScaledVector(v, -1); }
        cross(v) { return this.crossVectors(this.clone(), v); }
        lerp(v, k) { return this.addScaledVector(v.clone().sub(this), k); }
        distanceTo(v) { return this.clone().sub(v).length(); }
      }
      class Col { set() { return this; } multiplyScalar() { return this; } }
      let share = 1, made = 0;
      const bolts = V().createBolts({ T: { Color: Col }, rndVec: () => new Pt(0.6, 0.8, 0), rmK: () => 1, quality: () => share, ribVert() {}, ribFinish() {}, removeRibbon() {}, removeSprite() {},
        ribbon: () => { made++; return { mesh: {}, geo: { setDrawRange() {} } }; },
        sprite: () => ({ position: new Pt(), scale: { setScalar() {} }, material: { color: new Col() } }) });
      const o = { pos: new Pt(), k: 1, dt: 0.1, pre: false, share: 1 }, E = F().effect('lightning', 'travel', { strands: 12, tendrils: 16 });
      const list = Array.from({ length: 6 }, () => bolts.make(E));
      list.forEach(a => a.step(o));
      const full = bolts.used(); list.forEach(a => a.stop());
      const empty = bolts.used(), ribbons = made; share = 0.5; list.forEach(a => a.step(o));
      return (full === 84 && empty === 0 && bolts.used() === 42 && made === ribbons) || [full, empty, bolts.used(), made, ribbons].join();
    });
    t('C3 Artillery\u2019s launch smoke is placed at once and only drifts', () => {
      const l = STS.projectiles.get('c3_artillery').phases.launch, a = l.find(e => e.type === 'smoke'), b = l.find(e => e.type === 'multismoke');
      return (a.motion === 'placed' && b.dur === 0 && b.fadeIn === 0) || JSON.stringify([a, b]);
    });
    t('expanding distortion spheres can be used at launch, contact and exit; the static one cannot', () => {
      const ok = (phase, type) => F().validate({ id: 'a', name: 'A', phases: { [phase]: [{ type }] } }).ok;
      return ['launch', 'travel', 'contact', 'exit'].every(p => ok(p, 'distwave')) && !ok('launch', 'distortion');
    });
    t('a held distortion sphere keeps its radius and follows the shot until dropped', () => {
      const lens = V().createLensStore({ kat: () => 2, rmK: () => 1, quality: () => 1 }), owner = {};
      class Pt extends Vec { clone() { return new Pt(this.x, this.y, this.z); } copy(v) { this.x = v.x; return this; } }
      lens.spawn(F().effect('distortion', 'travel', { radius: 4, strength: 0.4 }), new Pt(1), owner, null, true);
      lens.step(100); lens.follow(owner, new Pt(7)); lens.shade(owner, 0.5);
      const s = lens.list()[0]; lens.drop(owner);
      return (close(s.R, 8) && close(s.center.x, 7) && close(s.strength, 0.2) && s.k === 0 && lens.list().length === 0) || JSON.stringify(s);
    });
    t('preview asteroid fields: only field 1 is on, 550 rocks without ice, placed from the target', () => {
      const f = V().defaultPreviewFields(), near = V().previewAreas(f, 800);
      f[0].fromTarget = -300;
      const behind = V().previewAreas(f, 800);
      return (f.map(x => x.enabled).join() === 'true,false,false' && near.length === 1 && near[0].count === 550 && near[0].iceShare === 0 && near[0].x === 400 && behind[0].x === 1100) || JSON.stringify(near);
    });
    t('every standard projectile but the Small Cannon has smoke lighting in its halo colour', () => STS.projectiles.list().every(x => {
      const travel = STS.projectiles.get(x.id).phases.travel, light = travel.find(e => e.type === 'smokelight');
      if (x.id.startsWith('c3_') || x.id === 'c2_large_cannon' || x.id.startsWith('c2_pulse_laser') || x.id.startsWith('neon_')) return !!light;   // c3, c2 large and pulse laser: the owner's colour; neon: no halo sprite, 3D only
      return x.id === 'small_cannon' ? !light : !!light && light.color === travel.find(e => e.type === 'halo').color;
    }));
    t('old light properties become smoke lighting in the halo colour', () => {
      const r = F().validate({ id: 'a', name: 'A', plLight: 2, plColor: '#111111', plRadius: 20, phases: { travel: [{ type: 'halo', color: '#ff0000' }] } });
      const l = r.ok && r.value.phases.travel[1];
      return (l && l.type === 'smokelight' && l.color === '#ff0000' && l.intensity === 2 && l.radius === 20) || r.errors.join('; ');
    });
    t('a distortion sphere hands its edge softness to the lens pass; other spheres keep a hard rim', () => {
      const lens = V().createLensStore({ kat: () => 1, rmK: () => 1, quality: () => 1 });
      class Pt extends Vec { clone() { return new Pt(this.x, this.y, this.z); } }
      lens.spawn(F().effect('distortion', 'travel', { softness: 0.35 }), new Pt(), {}, null, true);
      lens.spawn(F().effect('lens', 'pre'), new Pt(), {});
      return lens.list().map(x => x.softness).join() === '0.35,0' || JSON.stringify(lens.list());
    });
    t('lens spheres grow to their radius, follow their charge until released, die after their life and are limited', () => {
      const lens = V().createLensStore({ kat: () => 2, rmK: () => 1, quality: () => 1 });
      class Pt extends Vec { clone() { return new Pt(this.x, this.y, this.z); } copy(v) { this.x = v.x; return this; } }
      const E = F().effect('lens', 'pre', { life: 2, radius: 10, accel: 0 }), owner = {};
      lens.spawn(E, new Pt(1), owner); lens.follow(owner, new Pt(5)); lens.release(owner); lens.follow(owner, new Pt(9)); lens.step(1);
      const half = lens.list()[0];
      lens.step(1.5); const gone = lens.list().length === 0;
      for (let i = 0; i < 100; i++) lens.spawn(E, new Pt(), owner);
      return (close(half.center.x, 5) && close(half.R, 10.4) && gone && lens.list().length === 24) || JSON.stringify([half, gone, lens.list().length]);
    });
    t('particles on a path need a time span: 1 s when none is set', () => { const f = V().phaseMath.emitTime; return (f({ dur: 0, motion: 'path' }) === 1 && f({ dur: 0, motion: 'drag' }) === 0 && f({ dur: 3, motion: 'path' }) === 3) || 'bad'; });
  });

  (STS.tests.extra = STS.tests.extra || []).push(({ g, t }) => {
    g('Projectiles: export and import');
    const memory = () => { const m = { text: null, getItem: () => m.text, setItem: (k, v) => { m.text = v; } }; return m; };
    const lib = store => STS.projectileLibrary.create({ files: () => STS.projectileFiles, storage: () => store });
    const all = l => JSON.stringify(l.list().map(p => l.get(p.id)));
    /** A library with two custom projectiles and a tuned standard one. */
    const filled = () => {
      const l = lib(memory()); l.add('Mine'); l.add('Mine');
      const p = l.get('small_cannon'); p.coreLen = 2; l.save(p); return l;
    };
    const file = l => JSON.stringify(l.exportAll().doc);
    const take = (l, text) => { const plan = l.readImport(text); return Object.assign(plan, { result: l.applyImport(plan) }); };
    t('export holds custom and tuned standard projectiles only', () => {
      const got = filled().exportAll().doc.projectiles.map(p => p.id).join();
      return (got === 'mine,mine_2,small_cannon' && lib(memory()).exportAll().count === 0) || got;
    });
    t('export then import on an empty browser restores every projectile with the same values', () => {
      const a = filled(), b = lib(memory()), plan = take(b, file(a));
      return (plan.result.ok && plan.add.length === 3 && !plan.replace.length && all(a) === all(b)) || JSON.stringify(plan.bad);
    });
    t('the same file again changes nothing and asks nothing', () => {
      const a = filled(), plan = a.readImport(file(a));
      return (plan.same.length === 3 && !plan.add.length && !plan.replace.length) || JSON.stringify(plan);
    });
    t('a different saved one is listed to be asked about, and reading alone changes nothing', () => {
      const a = filled(), text = file(a), p = a.get('mine'); p.coreLen = 3; a.save(p);
      const before = all(a), plan = a.readImport(text);
      return (plan.replace.map(x => x.id).join() === 'mine' && all(a) === before) || JSON.stringify(plan.replace);
    });
    t('import deletes nothing', () => { const a = filled(), text = file(a); a.add('Other'); take(a, text); return a.get('other') !== null; });
    t('a bad entry is named and the good ones are imported', () => {
      const doc = filled().exportAll().doc; doc.projectiles[0].coreLen = -1; doc.projectiles.push(null);
      const b = lib(memory()), plan = take(b, JSON.stringify(doc));
      return (plan.add.length === 2 && plan.bad.map(x => x.name).join() === 'Mine,Entry 4' && b.get('mine_2') !== null && b.get('mine') === null) || JSON.stringify(plan.bad);
    });
    t('an Arena export is read: new ids from the names, smoke in u/s, unsupported ones named', () => {
      const smoke = { type: 'smoke', speedMode: 'rel', speed: 0.5 }, phases = e => ({ launch: [e] });
      const text = JSON.stringify({ selectedWeapon: 'C1', weapons: { C1: { name: 'Cannon 1', v: 200, cd: 6, phases: phases(smoke) },
        R: { name: 'Riptide', phases: { pre: [{ type: 'beamlet' }] } }, B: { name: 'Beam', beam: true }, OLD: { name: 'Flat one', haloSize: 3 } } });
      const l = lib(memory()), plan = take(l, text), got = l.get('cannon_1');
      return (got && got.phases.launch[0].speed === 100 && plan.bad.map(x => x.name).join() === 'Riptide,Beam,Flat one' &&
        l.readImport(text).same.join() === 'Cannon 1') || JSON.stringify(plan);
    });
    t('a standard projectile equal to the one in the game is not stored as changed', () => {
      const l = filled(), doc = { format: 'sts-projectiles', version: 1, projectiles: [STS.projectileFiles.find(p => p.id === 'small_cannon')] };
      take(l, JSON.stringify(doc));
      return !l.list().find(p => p.id === 'small_cannon').stored;
    });
    t('other files and damaged storage are refused with a reason', () => {
      const l = lib(memory()), broken = memory(); broken.text = '{not json';
      return ['{x', '[]', '{"format":"sts-balance","version":1}', '{"format":"sts-projectiles","version":2,"projectiles":[]}'].every(x => l.readImport(x).error) &&
        !!lib(broken).readImport(file(filled())).error && broken.text === '{not json';
    });
    t('a refused save imports nothing', () => {
      const l = lib({ getItem: () => null, setItem: () => { throw new Error('full'); } });
      return take(l, file(filled())).result.ok === false;
    });
  });

  (STS.tests.extra = STS.tests.extra || []).push(({ g, t }) => {
    g('Projectiles: phase editor');
    const F = () => STS.projectileFormat;
    const list = () => [F().effect('halo', 'launch', { size: 1 }), F().effect('halo', 'launch', { size: 2 })];
    const sizes = l => l.map(e => e.size).join();
    const edit = (op, i, arg, from) => F().editPhase(from || list(), 'launch', op, i, arg);
    t('add, remove, duplicate, reorder and set give a new list and leave the old one', () => {
      const a = list(), got = [edit('add', 0, 'smoke', a).length, sizes(edit('remove', 0, null, a)), sizes(edit('duplicate', 0, null, a)), sizes(edit('down', 0, null, a)), sizes(edit('up', 1, null, a)), sizes(edit('set', 1, { size: 5 }, a))].join(' ');
      return (got === '3 2 1,1,2 2,1 2,1 1,5' && sizes(a) === '1,2') || got;
    });
    t('nothing changes past the ends, past the limit or with a type of another phase', () => {
      const full = Array.from({ length: F().MAX_EFFECTS }, () => F().effect('halo', 'launch'));
      return (sizes(edit('up', 0)) === '1,2' && sizes(edit('down', 1)) === '1,2' && edit('add', 0, 'ribbon').length === 2 &&
        edit('add', 0, 'halo', full).length === full.length && edit('duplicate', 0, null, full).length === full.length) || 'changed';
    });
    t('every type a phase offers can be added to it and saved', () => F().PHASES.every(p => F().typesFor(p.key).every(type =>
      F().validate({ id: 'a', name: 'A', phases: { [p.key]: F().editPhase([], p.key, 'add', 0, type) } }).ok)) || 'refused');
    t('the settings offered are those that do something in the phase', () => {
      const keys = phase => F().rowsFor('particles', phase).map(r => r.key);
      return (keys('travel').includes('rate') && !keys('travel').includes('count') && keys('launch').includes('count') && !keys('launch').includes('rate')) || 'bad';
    });
  });
})(typeof globalThis !== 'undefined' ? globalThis : window);

/* Plan step 11: what outlasts a shot comes from its projectile. */
(function (root) {
  'use strict';
  const STS = root.STS;
  (STS.tests.extra = STS.tests.extra || []).push(({ g, t }) => {
    g('Projectiles: lasting effects and Game Balance');
    const M = () => STS.view.fxMath, F = () => STS.projectileFormat;
    const proj = phases => F().validate({ id: 'x', name: 'X', core: '#123456', phases }).value;
    t('the look list is gone from the data and from the balance', () => (!STS.data.view.weaponFx && !STS.balance.defaults.sections.projectiles.view) || 'still there');
    t('heating, holes and the rock flash come from the first matching effect of the surface', () => {
      const w = M().weaponLook('c1_cannon', proj({ contact: [{ type: 'halo', size: 10 }, { type: 'heat', color: '#00ff00' }, { type: 'heat', color: '#0000ff' }], exit: [{ type: 'hole', size: 2 }] }));
      return (w.core === '#123456' && w.entry.heat.color === '#00ff00' && w.exit.hole.size === 2 && w.entry.hole.size === 1 && w.rockFlash.size === 10) || JSON.stringify(w);
    });
    t('without them there is no scorch, and the damage ray keeps the standard size', () => {
      const w = M().weaponLook('c1_cannon', proj({}));
      return (w.entry.heat === null && w.exit.heat === null && w.entry.hole.size === 1 && w.exit.hole.size === 1 && w.rockFlash.light === undefined) || JSON.stringify(w);
    });
    t('the two cannons leave the same scorch, heat and rock flash as their old looks', () => ['small_cannon', 'medium_cannon'].every(id => {
      const w = M().weaponLook(null, STS.projectiles.get(id));
      return ['entry', 'exit'].every(s => w[s].heat.dmgSize === 1.08 && w[s].heat.heatSize === 1.44 && w[s].heat.heatTime === 16 && w[s].heat.color === '#ff0000') &&
        Math.abs(w.rockFlash.size - 4.8 * 3.4) < 1e-9 && w.rockFlash.light === undefined;
    }) || 'differs');
    t('no projectile has a point light setting, and a file that still holds one loads without it', () => {
      const keys = ['light', 'lightSize', 'lightCurve', 'lightColor', 'lightMode', 'lightShift'];
      const lit = p => Object.values(p.phases).some(list => list.some(e => (e.type === 'halo' || e.type === 'ring') && keys.some(k => k in e)));
      const old = JSON.parse(JSON.stringify(STS.projectiles.get('small_cannon')));
      Object.assign(old.phases.contact.find(e => e.type === 'halo'), { light: 4, lightSize: 40, lightCurve: 1, lightColor: '#ff0000', lightMode: 'quick', lightShift: 1 });
      old.phases.launch.push({ type: 'ring', light: 2, lightSize: 20 });
      const r = STS.projectileFormat.validate(old);
      return (r.ok && !lit(r.value) && !STS.projectileFiles.some(lit)) || r.errors.join('; ') || 'a light setting is left';
    });
    t('an unknown projectile id is drawn as Small Cannon', () => {
      const real = STS.projectiles.get('small_cannon'), B = STS.balance, f = { format: 'sts-balance', version: 1, sections: { combat: { weapons: { c1_cannon: { look: 'gone_one' } } } } };
      const data = B.build(f), keep = STS.data;
      try { STS.data = data; return M().weaponLook('c1_cannon').core === real.core || 'bad'; } finally { STS.data = keep; }
    });
    t('a balance file with look values is refused', () => {
      const f = { format: 'sts-balance', version: 1, sections: { projectiles: { view: { weaponFx: { small_cannon: { halo: '#ff0000' } } } } } };
      const v = STS.balance.validate(f);
      return (!v.ok && v.errors[0] === 'projectiles.view: unknown setting') || JSON.stringify(v);
    });
  });

})(typeof globalThis !== 'undefined' ? globalThis : window);

/* Group settings (projectileFormat.applyGroups) and the settings that were fixed numbers before. */
(function (root) {
  'use strict';
  const STS = root.STS;
  if (typeof require === 'function' && typeof module !== 'undefined' && !(STS.view && STS.view.createEffects)) { require('../view/fxMath.js'); require('../view/effects.js'); }
  (STS.tests.extra = STS.tests.extra || []).push(({ g, t }) => {
    const F = () => STS.projectileFormat, J = v => JSON.stringify(v);
    const make = (phases, groups) => {
      const r = F().validate(Object.assign({ id: 'x', name: 'X', phases }, groups ? { groups } : null));
      if (!r.ok) throw new Error(r.errors.join('; '));
      return r.value;
    };
    const travel = (list, g) => F().applyGroups(make({ travel: list }, { travel: g })).phases.travel;
    const mixed = () => [{ type: 'wake', spin: 2, writhe: 3 }, { type: 'neck' }, { type: 'forks', rate: 10, restrike: 1, mode: 'path', spacing: 8, count: 3 },
      { type: 'halo', pulse: 2 }, { type: 'smokelight', rate: 12 }, { type: 'bowwave' }, { type: 'wakesparks' }];

    g('Group settings');
    t('neutral group settings change nothing and are not stored', () => {
      const neutral = {}; for (const r of F().GROUP_ROWS) neutral[r.key] = r.def;
      const p = make({ travel: mixed() }, { travel: neutral });
      return (p.groups === undefined && F().applyGroups(p) === p) || J(p.groups);
    });
    t('every neutral control leaves its settings exactly as they were, in every effect type', () => Object.keys(F().TYPES).every(type => {
      const phase = F().PHASES.find(f => F().TYPES[type].ph.includes(f.letter)).key;
      const p = make({ [phase]: [F().effect(type, phase)] });
      // a hue of a full turn goes through the colour arithmetic, every other control is neutral
      return F().GROUP_ROWS.filter(r => r.key !== 'hue').every(r => J(F().applyGroups(Object.assign({}, p, { groups: { [phase]: { [r.key]: r.def } } })).phases) === J(p.phases));
    }));
    t('a group changes its own phase only, and never the stored values', () => {
      const phases = { travel: [{ type: 'halo', size: 4 }], contact: [{ type: 'halo', size: 4 }] };
      const p = make(phases, { travel: { size: 2 } }), before = J(p), a = F().applyGroups(p);
      return (a.phases.travel[0].size === 8 && a.phases.contact[0].size === 4 && a.groups === undefined && J(p) === before) || J(a.phases);
    });
    t('motion speed leaves frequencies unchanged', () => {
      const [wake, neck, forks, halo, light] = travel(mixed(), { motion: 2 });
      return (wake.spin === 4 && wake.writhe === 6 && neck.waveSpeed === 28 && forks.rate === 10 && forks.restrike === 1 && halo.pulse === 2 && light.rate === 12) || J([wake, neck, forks]);
    });
    t('frequency leaves motion unchanged', () => {
      const [wake, neck, forks, halo, light, bow, sparks] = travel(mixed(), { frequency: 2 });
      return (wake.spin === 2 && wake.writhe === 3 && neck.waveSpeed === 14 && forks.rate === 20 && forks.restrike === 2 && forks.strike === 0.18 && forks.spacing === 8
        && halo.pulse === 4 && light.rate === 24 && bow.swayRate === 18 && sparks.twinkle === 18) || J([wake, forks, bow]);
    });
    t('amount: more items mean a smaller spacing, whole counts stay whole and at least 1, and none stays none', () => {
      const list = [{ type: 'forks', spacing: 8, count: 3 }, { type: 'forks', spacing: 0, count: 1 }, { type: 'wakesparks', perUnit: 0.5 }];
      const [a, b, c] = travel(list, { amount: 2 }), [d, e] = travel(list, { amount: 0.1 });
      return (a.spacing === 4 && a.count === 6 && b.spacing === 0 && c.perUnit === 1 && d.count === 1 && e.count === 1 && d.spacing === 80) || J([a, b, c, d, e]);
    });
    t('particle and smoke speed moves emitter speed and drift, not motion', () => {
      const p = F().applyGroups(make({ contact: [{ type: 'smoke', speed: 4, drift: 2 }] }, { contact: { particle: 1.5 } })).phases.contact[0];
      return (p.speed === 6 && p.drift === 3) || J(p);
    });
    t('colours: the hue turns green to blue, white stays white, brightness above 1 whitens', () => {
      const of = (color, g2) => travel([{ type: 'halo', color }], g2)[0].color;
      return (of('#00ff00', { hue: 120 }) === '#0000ff' && of('#ffffff', { hue: 120 }) === '#ffffff' && of('#804020', { light: 0.5 }) === '#402010'
        && of('#000000', { light: 2 }) === '#808080' && of('#ff0000', { sat: 0 }) === '#ffffff') || [of('#00ff00', { hue: 120 }), of('#000000', { light: 2 })].join();
    });
    t('damage marks keep their colour and size, and least widths on screen stay', () => {
      const p = make({ contact: [{ type: 'heat' }, { type: 'hole' }] }, { contact: { hue: 90, size: 3, amount: 3, opacity: 0 } });
      const w = travel([{ type: 'wake', width: 2, minWidth: 18 }], { size: 0.5 })[0];
      return (J(F().applyGroups(p).phases.contact) === J(p.phases.contact) && w.width === 1 && w.minWidth === 18) || J(w);
    });
    t('value floors hold: the adjusted projectile passes the check, at both ends of every control', () => {
      const all = ['min', 'max'].every(end => {
        const g2 = {}; for (const r of F().GROUP_ROWS) g2[r.key] = r[end];
        return F().PHASES.every(phase => {
          const list = F().typesFor(phase.key).map(type => F().effect(type, phase.key));
          const a = F().applyGroups(make({ [phase.key]: list }, { [phase.key]: g2 })), r = F().validate(a);
          return r.ok && list.every(e => F().TYPES[e.type].rows.every(row => row.group !== 'opacity' || a.phases[phase.key].every(x => x.type !== e.type || x[row.key] <= Math.max(1, e[row.key]))));
        });
      });
      return all || 'a value fell through its floor';
    });
    t('a balance file that names the removed C2 Pulse Laser projectile gets C2 Laser Blue', () => {
      const file = { format: 'sts-balance', version: 1, sections: { combat: { weapons: { c2_pulse_laser: { look: 'c2_pulse_laser' } } } } };
      const r = STS.balance.validate(file);
      return r.ok && r.changed === 0 || J(r);
    });
    t('Apply to effects: the effects take the group\u2019s values, the group is gone, and the shot is drawn the same', () => {
      const p = make({ travel: [{ type: 'halo', color: '#ff0000', size: 4 }], contact: [{ type: 'halo', color: '#ff0000', size: 4 }] }, { travel: { size: 2 }, contact: { hue: -141 } });
      const before = J(p), one = F().bakeGroup(p, 'contact'), both = F().bakeGroup(one, 'travel');
      return (J(p) === before && !one.groups.contact && one.groups.travel.size === 2 && one.phases.contact[0].color !== '#ff0000' && one.phases.travel[0].size === 4
        && both.groups === undefined && F().validate(both).ok && J(both.phases) === J(F().applyGroups(p).phases)) || J(both);
    });
    t('a setting that is not a group setting is refused', () => !F().validate({ id: 'x', name: 'X', phases: {}, groups: { travel: { wobble: 2 } } }).ok
      && !F().validate({ id: 'x', name: 'X', phases: {}, groups: { later: { size: 2 } } }).ok
      && !F().validate({ id: 'x', name: 'X', phases: {}, groups: { travel: { size: 0 } } }).ok);
    t('group settings survive saving, export and import', () => {
      const held = {}, lib = () => STS.projectileLibrary.create({ files: () => STS.projectileFiles, storage: () => ({ getItem: k => held[k] || null, setItem: (k, v) => { held[k] = v; } }) });
      const p = lib().get('neon_6'); p.groups = { travel: { hue: 70, size: 1.5 } };
      const saved = lib().save(p), text = J(lib().exportAll().doc);
      lib().remove('neon_6');
      const l = lib(), done = l.applyImport(l.readImport(text));
      return (saved.ok && done.ok && J(lib().get('neon_6').groups) === J(p.groups) && J(lib().get('neon_6').phases) === J(p.phases)) || J(saved.errors.concat(done.errors));
    });

    t('the settings that were fixed numbers start at those numbers', () => {
      const of = type => F().effect(type, 'travel'), w = of('wake'), f = of('forks');
      return (w.pulseSpeed === 11 && w.pulseDensity === 0.45 && w.flow === 0.2 && f.crackle === 0.4 && f.strike === 0.18 && of('bowwave').swayRate === 9 && of('wakesparks').twinkle === 9) || J([w, f]);
    });

    // The engine itself, with stand-ins for everything that draws: what matters is which projectile each part of it is given.
    t('the asteroids react to an explosion when it is shown, not when its event arrives', () => {
        const anything = () => new Proxy(function () {}, { get: (o, k) => (k === Symbol.toPrimitive ? () => 1 : k in o && k !== 'length' && k !== 'name' ? o[k] : (o[k] = anything())), apply: () => anything(), construct: () => anything() });
        class V3 {
          constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
          set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
          copy(v) { return this.set(v.x, v.y, v.z); }
          clone() { return new V3(this.x, this.y, this.z); }
          add(v) { return this.set(this.x + v.x, this.y + v.y, this.z + v.z); }
          sub(v) { return this.set(this.x - v.x, this.y - v.y, this.z - v.z); }
          addScaledVector(v, s) { return this.set(this.x + v.x * s, this.y + v.y * s, this.z + v.z * s); }
          multiplyScalar(s) { return this.set(this.x * s, this.y * s, this.z * s); }
          length() { return Math.hypot(this.x, this.y, this.z); }
          lengthSq() { return this.length() ** 2; }
          normalize() { return this.multiplyScalar(1 / (this.length() || 1)); }
          distanceTo(v) { return this.clone().sub(v).length(); }
          setY(y) { this.y = y; return this; }
          applyQuaternion() { return this; }
        }
        const T = new Proxy({ Vector3: V3 }, { get: (o, k) => (k in o ? o[k] : (o[k] = anything())) });
        const keep = {}, view = STS.view, seen = [];
        for (const name of ['createPhasePlayer', 'createTravelFx', 'createShapeFx', 'createBolts', 'createLensStore', 'createDamageFx', 'createDestructionFx', 'createSmokeSlots', 'createChargeFx', 'createLaserBlend']) { keep[name] = view[name]; view[name] = () => anything(); }
        try {
          const ship = { d: { id: 'a', heading: 0 }, OD: 10, cy: 0, col: '#ffffff', group: { position: new V3() } };
          const fx = view.createEffects({ T, scene: anything(), camera: Object.assign(anything(), { position: new V3(0, 500, 0) }),
            look: Object.assign(anything(), { LOGD: {} }), ships: new Map([['a', ship]]), projectile: STS.projectiles.get('neon_6'), caps: { shots: 1, sprites: 0, smoke: 1, sparks: 1 } });
          fx.setObstacles({ addShot: () => {}, cancel: () => {}, explode: ev => seen.push(ev.craftId) });
          // 500 units that the simulation covers in 0.1 s, far sooner than the shot is seen to
          fx.event({ type: 'ShotFired', time: 0, projectileId: 'p', shooterId: 'a', targetId: 'b', weaponId: 'w', weaponType: 'c1_cannon', hit: true, from: { x: 0, y: 0 }, to: { x: 500, y: 0 }, arrivesAt: 0.1 });
          fx.event({ type: 'CraftExploded', time: 0.1, shot: 'p', craftId: 'b', kind: 'explosion', x: 500, y: 0, smallRadius: 20, largeRadius: 80, damaged: [], removed: [], affected: [] });
          fx.frame(0, 0); fx.frame(0.1, 0.1);
          const early = seen.length;
          for (let k = 2; k <= 40; k++) fx.frame(k / 10, 0.1);
          return (early === 0 && seen.join() === 'b') || 'at arrival ' + early + ', in all ' + seen.join();
        } finally { for (const name in keep) view[name] = keep[name]; }
    });
    t('asteroid impacts are the same with and without group settings, while the shot and a ship hit are not', () => {
      const run = groups => {
        const got = { travel: [], rocks: [], played: [] };
        const anything = () => new Proxy(function () {}, { get: (o, k) => (k === Symbol.toPrimitive ? () => 1 : k in o && k !== 'length' && k !== 'name' ? o[k] : (o[k] = anything())), apply: () => anything(), construct: () => anything() });
        class V3 {
          constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
          set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
          copy(v) { return this.set(v.x, v.y, v.z); }
          clone() { return new V3(this.x, this.y, this.z); }
          add(v) { return this.set(this.x + v.x, this.y + v.y, this.z + v.z); }
          sub(v) { return this.set(this.x - v.x, this.y - v.y, this.z - v.z); }
          addScaledVector(v, s) { return this.set(this.x + v.x * s, this.y + v.y * s, this.z + v.z * s); }
          multiplyScalar(s) { return this.set(this.x * s, this.y * s, this.z * s); }
          length() { return Math.hypot(this.x, this.y, this.z); }
          lengthSq() { return this.length() ** 2; }
          normalize() { return this.multiplyScalar(1 / (this.length() || 1)); }
          distanceTo(v) { return this.clone().sub(v).length(); }
          setY(y) { this.y = y; return this; }
          applyQuaternion() { return this; }
        }
        const T = new Proxy({ Vector3: V3 }, { get: (o, k) => (k in o ? o[k] : (o[k] = anything())) });
        const keep = {}, view = STS.view, stub = (name, fn) => { keep[name] = view[name]; view[name] = fn; };
        stub('createPhasePlayer', () => Object.assign(anything(), { play: list => got.played.push(J(list)), travel: () => {} }));
        stub('createTravelFx', () => Object.assign(anything(), { start: list => got.travel.push(J(list)) }));
        for (const name of ['createShapeFx', 'createBolts', 'createLensStore', 'createDamageFx', 'createDestructionFx', 'createSmokeSlots', 'createChargeFx', 'createLaserBlend']) stub(name, () => anything());
        try {
          const projectile = STS.projectiles.get('neon_6'); if (groups) projectile.groups = { travel: groups, contact: groups, exit: groups, launch: groups };
          const fx = STS.view.createEffects({ T, scene: anything(), camera: Object.assign(anything(), { position: new V3(0, 500, 0) }),
            look: Object.assign(anything(), { LOGD: {} }), ships: new Map(), projectile, caps: { shots: 1, sprites: 0, smoke: 1, sparks: 1 } });
          const ship = { d: { id: 'a', heading: 0 }, OD: 10, cy: 0, col: '#ffffff', group: { position: new V3() } };
          const ships = new Map([['a', ship]]);
          const fx2 = STS.view.createEffects({ T, scene: anything(), camera: Object.assign(anything(), { position: new V3(0, 500, 0) }),
            look: Object.assign(anything(), { LOGD: {} }), ships, projectile, caps: { shots: 1, sprites: 0, smoke: 1, sparks: 1 } });
          fx2.setObstacles({ addShot: s => { got.rocks.push(J(s.projectile.phases)); fx.rockImpact('c1_cannon', new V3(), new V3(1, 0, 0), new V3(), new V3(1, 0, 0), new V3(1, 0, 0), true, true, 'f', s.projectile); }, cancel: () => {} });
          fx2.event({ type: 'ShotFired', time: 0, projectileId: 'p', shooterId: 'a', targetId: 'b', weaponId: 'w', weaponType: 'c1_cannon', hit: false, from: { x: 0, y: 0 }, to: { x: 500, y: 0 }, arrivesAt: 1 });
          fx2.frame(0, 0);
        } finally { for (const name in keep) view[name] = keep[name]; }
        return got;
      };
      const plain = run(null), tuned = run({ hue: 120, size: 2, amount: 2, motion: 2 });
      if (!plain.rocks.length || !plain.travel.length) return 'the shot was not played: ' + J(plain).slice(0, 200);
      const rockPlayed = r => r.played.filter(x => x.includes('"heat"') || x.includes('"particles"'));
      return (J(tuned.rocks) === J(plain.rocks) && J(rockPlayed(tuned)) === J(rockPlayed(plain)) && J(tuned.travel) !== J(plain.travel)) || 'differs';
    });
  });
})(typeof globalThis !== 'undefined' ? globalThis : window);
