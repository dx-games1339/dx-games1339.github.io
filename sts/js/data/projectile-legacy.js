/* Old flat projectile settings -> phases: a port of Scaling Arena's migrateLegacy (docs/reference/scaling_arena_.html), with the same numbers.
   Import does not use it: old files are not read (M6). Only the tests call it. Pure; the argument is not changed.

   STS.projectileLegacy.convert(flat, id, name) -> a projectile with complete effects. It is not checked: pass it to STS.projectileFormat.validate.
   An effect the format does not have yet (the Riptide's ball and lenses) is kept as it is, so that validate names it instead of it being lost.
   Left out: combat values, miss rays, scale limits and asteroid profiles (P1, A4), and vRef. Smoke speeds become u/s: a multiple of the
   projectile speed is multiplied by the file's v (an old Arena file) or vRef (a game look). Particle speeds keep their unit. */
(function (root) {
  'use strict';
  const STS = root.STS = root.STS || {};
  // Values of settings that an old projectile may not have: the second launch particle group (off), and the launch particle settings added later.
  const LN2 = { Count: 0, Spread: 6, Dist: 80, Speed: 1, Fade: 3, Size: 0.35, Bright: 1.2, Color: '#ff2a1a', RandSpeed: 0.2, RandDist: 0.15, RandSize: 0.3, RandLife: 0.3, RandPos: 0.1 };
  const LNX = { VT: 0, Hold: 0, Acc: 0, Cap: 0, Type: 'target', Glow: 0, GlowOp: 0.35, StartOp: 1, Rise: 0, Flicker: 0, FlickerAmt: 0.5, SizeEnd: 0.6 };
  const hexMix = (a, b, t) => {
    const rgb = h => { h = String(h).replace('#', ''); if (h.length === 3) h = h.replace(/./g, '$&$&'); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)); };
    const B = rgb(b);
    return '#' + rgb(a).map((x, i) => Math.round(x + (B[i] - x) * t).toString(16).padStart(2, '0')).join('');
  };

  function convert(flat, id, name) {
    const F = STS.projectileFormat, w = flat;
    const g = (k, d) => (w[k] === undefined ? d : w[k]);
    const phases = { pre: [], launch: [], travel: [], contact: [], exit: [] };
    const add = (phase, type, o) => phases[phase].push(F.TYPES[type] ? F.effect(type, phase, o) : Object.assign({ type }, o));
    const out = { format: F.FORMAT, version: F.VERSION, id, name };
    const fixed = { plRadius: Math.round(Math.max(6, (w.haloSize || 3) * 5)), plColor: w.halo || '#ffffff' };
    const rip = !!w.riptide, tint = g('tint', '#ff6a4d');
    for (const row of F.PROPERTIES) out[row.key] = g(row.key, fixed[row.key] === undefined ? row.def : fixed[row.key]);
    out.preLead = rip ? g('rtPreTime', 0) : 0;

    const motion = P => ({ hold: g(P + 'Hold', 0), vt: g(P + 'VT', 0), acc: g(P + 'Acc', 0), cap: g(P + 'Cap', 0) });   // speed profile after the target distance
    const v = g('v', g('vRef', 275));                                                                                   // projectile speed: smoke multiples become u/s
    const count = P => (w[P + 'Count'] === undefined ? (P === 'l2' ? LN2.Count : 0) : w[P + 'Count']);
    const group = (P, lifeMul) => {                                                                                     // a launch particle group: ln or l2
      const v = q => w[P + q] ?? (P === 'l2' ? LN2[q] : undefined) ?? LNX[q];
      return Object.assign({ count: v('Count'), motion: v('Type'), speedMode: 'rel', cone: v('Spread'), dist: v('Dist'), speed: v('Speed'), fade: v('Fade') * lifeMul, size: v('Size'), sizeEnd: v('SizeEnd'),
        bright: v('Bright'), color: v('Color'), glow: v('Glow'), glowOp: v('GlowOp'), startOp: v('StartOp'), rise: v('Rise'), flicker: v('Flicker'), flickerAmt: v('FlickerAmt'),
        randSpeed: v('RandSpeed'), randDist: v('RandDist'), randSize: v('RandSize'), randLife: v('RandLife'), randPos: v('RandPos'), dir: 'shot' }, motion(P));
    };

    // Pre-launch (Riptide Accelerator only)
    if (rip) {
      add('pre', 'accum', { shape: w.rtShape === 'core' ? 'core' : 'ball', radius: w.rtCoreR, from: 0.08, color: w.rtColA, colorEnd: w.rtColB });
      add('pre', 'halo', { color: w.rtColA, colorEnd: w.rtColB, size: w.rtHaloMax, sizeFrom: 0.06, opacity: w.rtHaloOp, opFrom: 0.25 });
      add('pre', 'halo', { color: hexMix(w.rtColA, '#ffffff', 0.55), colorEnd: hexMix(w.rtColB, '#ffffff', 0.55), size: w.rtHaloMax * 0.38, sizeFrom: 0.06, opacity: 1, opFrom: 0.3 });
      add('pre', 'lens', { interval: w.rtLensInterval, life: w.rtLensLife, radius: w.rtLensRadius, fade: w.rtLensFade, strength: w.rtLensStrength, accel: w.rtLensAccel });
    }

    // Launch: muzzle halo, flash, particles, smoke
    if (g('muzzle', 1) > 0) add('launch', 'halo', { color: tint, size: 1.1 * g('muzzle', 1), sizeFrom: 0.9 / 1.1, opacity: 0.5, time: 1, inner: 0 });
    if (w.lnFlash > 0) add('launch', 'halo', { color: w.lnFlashColor || '#ffffff', size: w.lnFlashDisc || 0, sizeFrom: 0.5, opacity: 1, offset: g('lnFlashOffset', 0.8), time: g('lnFlashTime', 0.3),
      inner: 0.5, innerFrom: 0.5, innerTime: 0.7, light: w.lnFlash, lightSize: g('lnFlashSize', 30), lightCurve: g('lnFlashCurve', 1.6), lightColor: w.lnFlashColor || '#ffffff' });
    for (const P of ['ln', 'l2']) if (count(P) > 0) add('launch', 'particles', group(P, 1));
    const smokeColor = g('lnSmokeColor', '#aab0b8'), smokeColor2 = g('lnSmokeColor2', '#6c717a'), smokeColRand = g('lnSmokeColRand', 0.3);
    if (g('lnSmokeKind', 'single') === 'multi') add('launch', 'multismoke', { delay: g('msDelay', 0), rays: g('msRays', 4), layout: g('msLayout', 'ring'), angle: g('msAngle', 30), roll: g('msRoll', 'random'),
      puffs: g('msPuffs', 10), dist: g('msDist', 60), near: g('msNear', 0.1), dur: g('msDur', 0), size: g('msSize', 3), sizeFar: g('msSizeFar', 1.5), grow: g('msGrow', 1.5), opacity: g('msOpacity', 0.4),
      fadeIn: g('msFadeIn', 0.1), fade: g('msFade', 5), drift: g('msDrift', 3), drag: g('msDrag', 0.2), side: g('msSide', 1.5), color: smokeColor, color2: smokeColor2, colRand: smokeColRand,
      randDist: g('msRandDist', 1), randSize: g('msRandSize', 0.25), randLife: g('msRandLife', 0.25), randDrift: g('msRandDrift', 0.4), randPos: g('msRandPos', 0.3), dir: 'shot' });
    else if (w.lnSmokeCount > 0) add('launch', 'smoke', Object.assign({ count: w.lnSmokeCount, dur: g('lnSmokeDur', 0), delay: g('lnSmokeDelay', 0), motion: g('lnSmokeSpreadType', 'target'),
      speed: Math.round(w.lnSmokeSpeed * v * 1000) / 1000, cone: w.lnSmokeSpread, dist: w.lnSmokeDist, fade: w.lnSmokeFade, size: w.lnSmokeSize, grow: w.lnSmokeGrow, opacity: w.lnSmokeOpacity, randSpeed: w.lnSmokeRandSpeed,
      randDist: w.lnSmokeRandDist, randSize: w.lnSmokeRandSize, randLife: w.lnSmokeRandLife, randPos: w.lnSmokeRandPos, color: smokeColor, color2: smokeColor2, colRand: smokeColRand, dir: 'shot' }, motion('lnSmoke')));

    // Travel
    const halo = g('halo', '#ffffff');
    add('travel', 'halo', { color: halo, size: g('haloSize', 3), offset: g('haloOffset', 0.3), opacity: g('haloOpacity', 0.6), tint: 0.2 });
    if (rip) add('travel', 'halo', { color: w.rtDynColor, size: w.rtDynMax, pulse: w.rtDynRate, pulseMin: w.rtDynMin / Math.max(1e-3, w.rtDynMax), opacity: w.rtDynOp, offset: g('haloOffset', 0.3) });
    add('travel', 'ribbon', { tail: g('ribTail', 0.2), width: g('ribWidth', 0.5), taper: g('ribTaper', 0.3), opacity: g('ribOpacity', 0.24), curve: g('ribCurve', 1.2), maxLen: g('ribL', 10), fade: g('ribFade', 8),
      color: hexMix(halo, '#ffffff', 0.5) });

    // Contact: smoke, flash disc with the quick impact light, the projectile's own contact flash, heating, hole
    if (g('contactCount', 0) > 0) {
      const d = g('contactDist', 0), color = g('contactColor', '#959ba5');
      add('contact', 'smoke', Object.assign({ count: w.contactCount, size: w.contactSize, speed: w.contactForce, scatter: w.contactSpread, motion: d > 0 ? 'target' : 'drag', dist: d > 0 ? d : 80,
        randDist: 0, drag: w.contactDrag, lift: w.contactLift, fade: w.contactLife, grow: 1.8, opacity: 0.5, color, color2: color, colRand: g('contactColRand', 0.3), dir: 'normal', randSpeed: 0.6,
        randSize: 0.28, randLife: 0.33, randPos: 0 }, motion('contact')));
    }
    add('contact', 'halo', { color: '#fff3d6', size: g('contactSize', 2) * 3.4, sizeFrom: 1 / 3.4, opacity: 1, offset: 0.08, time: 0.2, light: g('contactFlash', 0), lightSize: 10, lightCurve: 1,
      lightColor: tint, lightMode: 'quick', lightShift: 0.62 });
    const flash = g('ctFlash', rip ? g('lnFlash', 0) : 0);
    if (flash > 0) {
      const color = g('ctFlashColor', g('lnFlashColor', '#ffffff'));
      add('contact', 'halo', { color, size: g('ctFlashDisc', g('lnFlashDisc', 0)), sizeFrom: 0.5, opacity: 1, offset: g('ctFlashOffset', g('lnFlashOffset', 0.8)), time: g('ctFlashTime', g('lnFlashTime', 0.3)),
        inner: 0.5, innerFrom: 0.5, innerTime: 0.7, light: flash, lightSize: g('ctFlashSize', g('lnFlashSize', 30)), lightCurve: g('ctFlashCurve', g('lnFlashCurve', 1.6)), lightColor: color });
    }
    const heat = { dmgSize: g('dmgSize', 0.7), heatSize: g('heatSize', 0.9), heatTime: g('heatTime', 16), color: g('heat', '#ff2a00') };
    add('contact', 'heat', heat);
    add('contact', 'hole', {});

    // Exit: sparks (the Riptide: its launch particles flying on), flash, smoke that fades out, heating, hole
    if (rip && w.exLife > 0) { for (const P of ['ln', 'l2']) if (count(P) > 0) add('exit', 'particles', group(P, w.exLife)); }
    else for (const [P, color] of [['b1', tint], ['b2', g('b2', '#ffe0d4')]]) if (g(P + 'Count', 0) > 0) add('exit', 'particles', { count: w[P + 'Count'], motion: 'drag', speedMode: 'abs',
      speed: w[P + 'Speed'] * 0.775, randSpeed: 0.29, cone: w[P + 'Spread'], drag: 0.5, fade: w[P + 'Life'] * 0.8, randLife: 0.25, size: w[P + 'Size'], sizeEnd: 0.3, bright: w[P + 'Bright'], color,
      lighten: 0, lightenRand: 0.5, dim: 0, randSize: 0, randDist: 0, randPos: 0.1, dir: 'shot' });
    add('exit', 'halo', { color: heat.color, size: 2 * heat.heatSize * g('exitFlash', 4), sizeFrom: 0.6, opacity: 1, offset: 0.06, time: 1.5, inner: 0.55, innerFrom: 0.3 / 0.55, innerTime: 0.4,
      capRef: heat.heatSize });
    if (g('exitRate', 0) > 0) {
      const d = g('exitDist', 0), speed = g('exitSpeed', 1), color = g('exitColor', '#9aa0a8');
      add('exit', 'smoke', Object.assign({ count: Math.round(w.exitRate * w.exitDur * 0.5), dur: w.exitDur, taper: 'fade', size: w.exitSmokeSize, grow: 1.9, fade: w.exitLife * 0.85, opacity: w.exitOpacity,
        drag: w.exitDrag, lift: w.exitLift, speed, scatter: 0.35 * speed, motion: d > 0 ? 'target' : 'drag', dist: d > 0 ? d : 80, randDist: 0, color, color2: color,
        colRand: g('exitColRand', 0.3), dir: 'normal', randSpeed: 0.45, randSize: 0.265, randLife: 0.15 / 0.85, randPos: 0.1 }, motion('exit')));
    }
    add('exit', 'heat', heat);
    add('exit', 'hole', {});

    out.phases = phases;
    return out;
  }

  STS.projectileLegacy = Object.freeze({ convert });
})(typeof globalThis !== 'undefined' ? globalThis : window);
