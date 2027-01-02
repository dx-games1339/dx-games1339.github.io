/* The projectile format: what a projectile is made of, the default of every setting and its limits, and the check every projectile passes before it is used.
   Pure data and functions; nothing here draws. The effect rows are those of Scaling Arena (docs/reference/scaling_arena_.html).

   A PROJECTILE
     { format: 'sts-projectile', version: 1, id, name, ...PROPERTIES, phases: { pre: [], launch: [], travel: [], contact: [], exit: [] } }
     A phase is an ordered list of effects { type, ...settings }. It carries no combat values: speed, cooldown, hit chance and range belong to weapons (P1).
     Optional: groups: { <phase>: { hue, sat, light, motion, frequency, particle, size, opacity, amount } }, adjustments of a whole phase (applyGroups).

   A ROW describes one setting: { key, label, def, sc } plus { unit, min, max, step } for a number, kind 'color', or kind 'select' with opts [value, label].
   `sc` is the phases in which the setting does something (p l t c x); the editor shows it there, the check accepts it anywhere (Arena exports write every key).
   Smoke speed is in u/s. A smoke effect given as "× projectile speed" (an Arena file) is converted with that file's `v`.

   STS.projectileFormat = { FORMAT, VERSION, PHASES, PROPERTIES, ASTEROID, TYPES, MAX_EFFECTS, IGNORED,
                            effect(type, phase, settings) -> a complete effect,
                            typesFor(phase), rowsFor(type, phase), editPhase(list, phase, op, i, arg) -> a new list,
                            GROUP_ROWS, bakeGroup(projectile, phase) -> the group written into the effects,
                            applyGroups(projectile) -> the projectile as drawn on the shot and on ships,
                            validate(projectile) -> { ok, errors, ignored, value } }
   validate never changes its argument. `value` is a complete copy (missing settings and phases filled in), or null when not ok. */
(function (root) {
  'use strict';
  const STS = root.STS = root.STS || {};
  const FORMAT = 'sts-projectile', VERSION = 1, MAX_EFFECTS = 48;   // MAX_EFFECTS: per phase
  const ALLP = 'pltcx';
  const nR = (key, label, unit, min, max, step, def, sc = ALLP) => ({ key, label, unit, min, max, step, def, sc });
  const sR = (key, label, opts, def, sc = ALLP) => ({ key, label, kind: 'select', opts, def, sc });
  const cR = (key, label, def, sc = ALLP) => ({ key, label, kind: 'color', def, sc });
  const DIR_OPTS = [['shot', 'Along the shot'], ['normal', 'Surface normal (the shot direction where there is no surface)'], ['back', 'Against the shot']];
  const DIRDEF = { p: 'shot', l: 'shot', t: 'back', c: 'normal', x: 'shot' };
  const MOTION_OPTS = [['drag', 'Free flight with air drag'], ['target', 'Travel to a target distance (speed profile below; default: brake to a stop there)'], ['path', 'Constant speed / evenly spread along the path']];
  const PART_ROWS = smoke => [
    nR('delay', 'Start delay', 's', 0, 30, 0.05, 0),
    nR('count', smoke ? 'Puffs (all at once, or in total over the duration)' : 'Particles (all at once, or in total over the duration)', '', 0, 300, 1, 20, 'lcx'),
    nR('dur', 'Emission duration (0 = all at once; smoke on a path: 0 = 1 s)', 's', 0, 30, 0.1, 0, 'lcx'),
    sR('taper', 'Emission over the duration', [['even', 'Even'], ['fade', 'Falling linearly to zero']], 'even', 'lcx'),
    nR('rate', smoke ? 'Puffs per second' : 'Particles per second', '/s', 0, 400, 1, 30, 'pt'),
    ...(smoke ? [] : [sR('per', 'In flight: emit', [['time', 'Per second'], ['distance', 'Per distance flown']], 'time', 't'),
      nR('perUnit', 'Per distance flown: particles per unit (\u00f7 \u03ba)', '', 0, 8, 0.05, 2, 't')]),
    sR('dir', 'Direction', DIR_OPTS, 'shot'),
    sR('motion', 'Motion', smoke ? MOTION_OPTS.concat([['placed', 'Appear where free flight would end, then drift away from the start']]) : MOTION_OPTS, 'drag'),
    ...(smoke ? [nR('drift', 'Placed motion: drift speed away from the start', 'u/s', 0, 40, 0.1, 3), nR('fadeIn', 'Fade-in when the puff appears (0 = the motion\u2019s usual)', 's', 0, 30, 0.05, 0)] : []),
    // Smoke speed is always a flat value in u/s (P7); particles also allow a multiple of the projectile speed.
    ...(smoke ? [nR('speed', 'Speed', 'u/s', 0.02, 2000, 0.01, 10)]
      : [sR('speedMode', 'Speed unit', [['abs', 'Absolute (u/s × κ)'], ['rel', '× projectile speed']], 'abs'), nR('speed', 'Speed (in the unit above)', '', 0.02, 300, 0.02, 10)]),
    nR('cone', 'Cone spread', '°', 0, 90, 0.5, 30),
    nR('scatter', 'Sideways scatter instead of the cone (× κ, around the direction; 0 = use the cone)', '×', 0, 5, 0.05, 0),
    nR('dist', 'Distance (target / path motion; × κ in Contact and Exit)', 'u', 1, 800, 1, 80),
    nR('hold', 'Target motion: constant-speed share of the way (0 = braking starts at once)', '', 0, 0.95, 0.05, 0),
    nR('vt', 'Target motion: speed at the target distance (× launch speed; 0 = brake to a stop there)', '×', 0, 3, 0.05, 0),
    nR('acc', 'Target motion: acceleration after the target (× launch speed per second: − slows down, + speeds up, 0 = constant speed)', '×/s', -2, 2, 0.05, 0),
    nR('cap', 'Target motion: speed limit when accelerating after the target (× launch speed, 0 = none)', '×', 0, 5, 0.1, 0),
    nR('drag', 'Air drag (free flight)', '', 0, 3, 0.05, 0.5),
    nR('lift', 'Lift, negative sinks (free flight)', 'u/s²', -3, 3, 0.05, 0),
    nR('fade', 'Fade-out time', 's', 0.1, 30, 0.1, smoke ? 2 : 1.5),
    nR('size', smoke ? 'Puff size' : 'Particle size', 'u', 0.02, 12, 0.01, smoke ? 1 : 0.4),
    ...(smoke ? [nR('grow', 'Size at the end (× size)', '×', 0.5, 8, 0.1, 1.8), nR('opacity', 'Opacity', '', 0, 1, 0.05, 0.5), cR('color', 'Colour', '#aab0b8'), cR('color2', 'End colour', '#6c717a'),
        nR('colRand', 'Colour randomization range (± fraction of the colour)', '', 0, 1, 0.05, 0)]
      : [nR('sizeEnd', 'Size at the end (× start size)', '×', 0.1, 3, 0.05, 0.3), nR('bright', 'Brightness', '', 0, 2, 0.05, 1), cR('color', 'Colour', '#ffffff'),
        nR('lighten', 'Start colour: mix with white', '', 0, 1, 0.05, 0.3), nR('lightenRand', 'Start colour: extra random mix with white (up to)', '', 0, 1, 0.05, 0),
        nR('dim', 'End colour: darkening (0 = the start colour all the way)', '', 0, 1, 0.05, 0.6),
        nR('glow', 'Light halo size (× particle size, 0 = none)', '×', 0, 8, 0.1, 0), nR('glowOp', 'Light halo brightness (× particle)', '', 0, 2, 0.05, 0.35),
        nR('startOp', 'Opacity at the start (share of full, needs a rise time)', '', 0, 1, 0.01, 1), nR('rise', 'Rise time from start opacity to full (0 = off)', 's', 0, 10, 0.1, 0),
        nR('flicker', 'Flicker rate (0 = none)', 'Hz', 0, 10, 0.1, 0), nR('flickerAmt', 'Flicker depth', '', 0, 1, 0.05, 0.5)]),
    nR('randSpeed', 'Random speed (± fraction)', '', 0, 0.9, 0.05, 0.2), nR('randDist', 'Random distance (± fraction, target motion)', '', 0, 1, 0.05, 0.15),
    nR('randSize', 'Random size (± fraction)', '', 0, 0.9, 0.05, 0.3), nR('randLife', 'Random fade time (± fraction)', '', 0, 0.9, 0.05, 0.3), nR('randPos', 'Start position scatter', 'u', 0, 3, 0.05, 0.1)];
  const MS_ROWS = [
    nR('delay', 'Delay after the shot', 's', 0, 30, 0.1, 0, 'lcx'),
    nR('rays', 'Emitters (one ray each)', '', 1, 16, 1, 4, 'lcx'), sR('layout', 'Ray layout', [['ring', 'Ring: all rays on the cone surface'], ['centre', 'Centre ray along the direction + ring']], 'ring', 'lcx'),
    sR('dir', 'Direction (cone axis)', DIR_OPTS, 'shot', 'lcx'),
    nR('angle', 'Cone angle (full opening)', '°', 0, 120, 1, 30, 'lcx'), sR('roll', 'Ring rotation', [['random', 'Random for every shot'], ['fixed', 'Fixed']], 'random', 'lcx'),
    nR('puffs', 'Puffs per emitter', '', 1, 60, 1, 10, 'lcx'), nR('dist', 'Target distance (farthest puff)', 'u', 1, 500, 1, 60, 'lcx'), nR('near', 'Nearest puff (share of the distance)', '', 0, 0.9, 0.05, 0.1, 'lcx'),
    nR('dur', 'Reveal time (0 = the whole cloud at once; otherwise puffs appear near to far)', 's', 0, 10, 0.05, 0, 'lcx'),
    nR('size', 'Puff size', 'u', 0.05, 12, 0.05, 3, 'lcx'), nR('sizeFar', 'Size at the far end (× size at the near end)', '×', 0.2, 4, 0.05, 1.5, 'lcx'), nR('grow', 'Growth until the end (× size)', '×', 1, 6, 0.1, 1.5, 'lcx'),
    nR('opacity', 'Opacity', '', 0, 1, 0.05, 0.4, 'lcx'), nR('fadeIn', 'Fade-in when the puff appears', 's', 0, 2, 0.01, 0.1, 'lcx'), nR('fade', 'Drift and fade-out time', 's', 0.5, 30, 0.1, 5, 'lcx'),
    nR('drift', 'Drift speed along the ray', 'u/s', 0, 40, 0.1, 3, 'lcx'), nR('drag', 'Drift slowdown (air drag)', '', 0, 3, 0.05, 0.2, 'lcx'), nR('side', 'Random sideways drift (max per puff)', 'u/s', 0, 20, 0.1, 1.5, 'lcx'),
    cR('color', 'Colour', '#aab0b8', 'lcx'), cR('color2', 'End colour', '#6c717a', 'lcx'), nR('colRand', 'Colour randomization range (± fraction of the colour)', '', 0, 1, 0.05, 0.3, 'lcx'),
    nR('randDist', 'Random position along the ray (share of the puff spacing)', '', 0, 1, 0.05, 1, 'lcx'), nR('randSize', 'Random size (± fraction)', '', 0, 0.9, 0.05, 0.25, 'lcx'),
    nR('randLife', 'Random fade time (± fraction)', '', 0, 0.9, 0.05, 0.25, 'lcx'), nR('randDrift', 'Random drift speed (± fraction)', '', 0, 0.9, 0.05, 0.4, 'lcx'), nR('randPos', 'Start position scatter', 'u', 0, 5, 0.05, 0.3, 'lcx')];
  const TYPES = {
    comet: { name: 'Neon comet (3D: streams, lightning, corona)', ph: 't', rows: [
      nR('delay', 'Delay after the shot', 's', 0, 30, 0.1, 0),
      nR('scale', 'Size (× κ)', '', 0.1, 5, 0.05, 1),
      nR('length', 'Tail length', 'u', 4, 40, 0.5, 15),
      nR('offset', 'Head position ahead of the core', 'u', -10, 10, 0.05, 0.45),
      nR('opacity', 'Opacity', '', 0, 1, 0.05, 1),
      nR('rate', 'Lightning evolution speed', '', 0, 30, 1, 14),
      nR('spin', 'Roll around the flight axis', '', -8, 8, 0.1, 0.8),
      cR('color', 'Energy colour', '#4fa8ff'),
      cR('headColor', 'Head colour', '#8f7bff'),
      cR('boltColor', 'Lightning colour', '#ffffff'),
      nR('streams', 'Wavy streams', '', 0, 10, 1, 4),
      nR('wave', 'Wave radius', 'u', 0, 4, 0.05, 0.8),
      nR('beam', 'Hot beam strength', '', 0, 1, 0.05, 0.6),
      nR('forks', 'Forked lightning', '', 0, 16, 1, 0),
      nR('bolts', 'Wrapping arcs', '', 0, 16, 1, 0),
      nR('sparks', 'Sparks', '', 0, 200, 1, 40),
      nR('mist', 'Mist density (volume)', '', 0, 20, 0.5, 0),
      nR('corona', 'Corona dome strength', '', 0, 3, 0.05, 1),
      nR('seed', 'Shape variant', '', 0, 99, 1, 1)] },
    wake: { name: 'Wake strand (3D: left on the path, cools and breaks up)', ph: 't', rows: [
      nR('delay', 'Delay after the shot', 's', 0, 30, 0.1, 0), nR('scale', 'Size (× κ)', '', 0.1, 5, 0.05, 1), nR('offset', 'Position ahead of the core', 'u', -10, 10, 0.05, 0),
      cR('colorHot', 'Colour when new', '#ffffff'), cR('color', 'Colour while cooling', '#d0489f'), cR('colorEnd', 'Colour when old', '#7b3bd0'),
      nR('width', 'Width when hot', 'u', 0.05, 8, 0.05, 1.15), nR('widthCool', 'Width when cooled', 'u', 0.05, 8, 0.05, 0.3),
      nR('opacity', 'Opacity when hot', '', 0, 1, 0.01, 1), nR('opacityCool', 'Opacity when cooled', '', 0, 1, 0.01, 0.55),
      nR('coolTime', 'Time it stays hot', 's', 0.05, 5, 0.05, 0.5), nR('life', 'Lifetime', 's', 1, 30, 0.5, 8),
      nR('wave', 'Wave size', '×', 0, 8, 0.05, 0.3), nR('waveLength', 'Wave length', '×', 0.2, 6, 0.1, 1.5), nR('writhe', 'Writhe in place', '×', 0, 20, 0.1, 2),
      nR('curl', 'Curl of the old trail', '×', 0, 8, 0.1, 1), nR('side', 'Side offset (twists round the path)', 'u', -5, 5, 0.01, 0),
      nR('grain', 'Grain', '', 0, 1, 0.05, 0.4), nR('sharp', 'Edge sharpness', '', 1, 8, 0.5, 3.5),
      nR('spin', 'Side offset: turns round the path', 'rad/s', -10, 10, 0.1, 0), nR('twist', 'Side offset: coil tightness', 'rad/u', 0, 2, 0.05, 0.35),
      nR('turn', 'Side offset: starting angle', 'rad', 0, 6.3, 0.1, 0), nR('surge', 'Light pulses running along it', '', 0, 1, 0.05, 0),
      sR('lightDir', 'Light movement (pulses and grain)', [['target', 'Shooter to target'], ['shooter', 'Target to shooter']], 'target', 't'),
      nR('pulseSpeed', 'Light pulses: speed', 'rad/s', 0, 40, 0.5, 11),
      nR('pulseDensity', 'Light pulses: waves per distance (higher = closer together)', 'rad/u', 0, 2, 0.01, 0.45),
      nR('flow', 'Grain flow speed (seen only with grain above 0)', '', 0, 3, 0.05, 0.2),
      nR('breakup', 'Breaks into pieces with age (0 = stays smooth)', '', 0, 1, 0.05, 1),
      nR('start', 'Starts behind the head (under a neck)', 'u', 0, 40, 0.5, 0),
      nR('minWidth', 'Least width on screen (0 = off)', 'px', 0, 60, 0.5, 4), nR('seed', 'Shape variant', '', 0, 99, 1, 2)] },
    bowwave: { name: 'Bow wave (3D: a dome ahead of the shot)', ph: 't', rows: [
      nR('delay', 'Delay after the shot', 's', 0, 30, 0.1, 0), nR('scale', 'Size (× κ)', '', 0.1, 5, 0.05, 1), nR('offset', 'Position ahead of the core', 'u', -10, 10, 0.05, 0),
      nR('radius', 'Sphere radius', 'u', 0.2, 12, 0.05, 1.9), nR('ahead', 'Front of the dome ahead', 'u', -10, 10, 0.05, 1.1),
      nR('strength', 'Strength', '', 0, 3, 0.05, 0.9), nR('opacity', 'Opacity', '', 0, 1, 0.05, 1), cR('color', 'Colour', '#d0a0f0'),
      nR('pulse', 'Sway back and forth', 'u', 0, 2, 0.01, 0.15), nR('swayRate', 'Sway speed', 'rad/s', 0, 30, 0.5, 9), nR('phase', 'Sway phase', '', -6.3, 6.3, 0.1, 0)] },
    arcs: { name: 'Electric arcs (3D: on the head or left on the path)', ph: 't', rows: [
      nR('delay', 'Delay after the shot', 's', 0, 30, 0.1, 0), nR('scale', 'Size (× κ)', '', 0.1, 5, 0.05, 1), nR('offset', 'Position ahead of the core', 'u', -10, 10, 0.05, 0),
      sR('mode', 'Where', [['head', 'Carried on the head'], ['path', 'Left on the path']], 'head'),
      nR('count', 'On the head: how many', '', 1, 12, 1, 3), nR('spacing', 'On the path: one per distance (0 = none)', 'u', 0, 60, 0.5, 6),
      nR('length', 'Length', 'u', 1, 20, 0.05, 4.55), nR('life', 'On the path: longest life', 's', 0.1, 3, 0.1, 0.9),
      nR('rate', 'Changes per second', '/s', 0, 30, 1, 14), nR('wave', 'Waviness', '×', 0, 10, 0.1, 3), nR('blend', 'Blending (0 = jumps, 1 = always flowing)', '', 0, 1, 0.05, 1),
      nR('thickness', 'Thickness', '×', 0.2, 5, 0.1, 1), nR('minWidth', 'On the path: least width on screen (0 = off)', 'px', 0, 16, 0.2, 2.4),
      nR('opacity', 'Opacity', '', 0, 1, 0.05, 1), cR('color', 'Core colour', '#ffffff'), cR('glowColor', 'Glow colour', '#e070ff')] },
    plasmacore: { name: 'Plasma core (3D: a glowing spheroid)', ph: 't', rows: [
      nR('delay', 'Delay after the shot', 's', 0, 30, 0.1, 0), nR('scale', 'Size (× κ)', '', 0.1, 5, 0.05, 1), nR('offset', 'Position ahead of the core', 'u', -10, 10, 0.05, 0),
      nR('radius', 'Radius', 'u', 0.05, 8, 0.01, 0.5), nR('stretch', 'Length (× radius)', '×', 0.2, 8, 0.1, 2.3), nR('ahead', 'Centre ahead of the position', 'u', -10, 10, 0.05, -0.35),
      nR('power', 'Edge falloff', '', 0.1, 6, 0.1, 0.6), nR('strength', 'Strength', '', 0, 3, 0.05, 1), nR('opacity', 'Opacity', '', 0, 1, 0.05, 1), cR('color', 'Colour', '#e58cff')] },
    neck: { name: 'Hot neck (3D: a short streak carried on the head)', ph: 't', rows: [
      nR('delay', 'Delay after the shot', 's', 0, 30, 0.1, 0), nR('scale', 'Size (× κ)', '', 0.1, 5, 0.05, 1), nR('offset', 'Position ahead of the core', 'u', -10, 10, 0.05, 0),
      nR('length', 'Length', 'u', 1, 20, 0.5, 3.5), nR('width', 'Width at the head', 'u', 0.05, 8, 0.05, 1.15), nR('widthEnd', 'Width at the end', 'u', 0.05, 8, 0.05, 0.55),
      cR('color', 'Colour at the head', '#ffffff'), cR('colorEnd', 'Colour at the end', '#d0489f'), nR('opacity', 'Opacity', '', 0, 1, 0.01, 1),
      nR('wave', 'Wave size', '×', 0, 8, 0.01, 0.48), nR('waveSpeed', 'Wave flow speed', 'u/s', 0, 60, 0.5, 14), nR('waveLength', 'Wave length', '×', 0.2, 6, 0.1, 1.5),
      nR('flow', 'Grain flow speed', '', 0, 30, 0.5, 9), nR('grain', 'Grain', '', 0, 1, 0.05, 0.35), nR('sharp', 'Edge sharpness', '', 1, 8, 0.5, 4), nR('seed', 'Shape variant', '', 0, 99, 1, 2)] },
    wakesparks: { name: 'Wake sparks (3D: left along the path)', ph: 't', rows: [
      nR('delay', 'Delay after the shot', 's', 0, 30, 0.1, 0), nR('scale', 'Size (× κ)', '', 0.1, 5, 0.05, 1), nR('offset', 'Position ahead of the core', 'u', -10, 10, 0.05, 0),
      nR('perUnit', 'Sparks per unit flown', '', 0, 8, 0.05, 2), nR('spread', 'Spread', '×', 0, 6, 0.1, 1.5), nR('life', 'Lifetime', 's', 1, 30, 0.5, 10),
      nR('drift', 'Drift speed', 'u/s', 0, 5, 0.05, 0.15), nR('size', 'Spark size', '×', 0.1, 5, 0.1, 1.2), nR('opacity', 'Opacity', '', 0, 1, 0.05, 1),
      cR('color', 'Colour', '#ff8a3c'), cR('color2', 'Second colour', '#ff9bd8'),
      nR('around', 'Hollow ring round the path (0 = off)', 'u', 0, 12, 0.1, 0), nR('ignite', 'Flare when lit (0 = none)', 's', 0, 3, 0.05, 0),
      nR('twinkle', 'Twinkle speed', 'rad/s', 0, 30, 0.5, 9)] },
    forks: { name: 'Forked lightning (3D: branching, on the head or left on the path)', ph: 't', rows: [
      nR('delay', 'Delay after the shot', 's', 0, 30, 0.1, 0), nR('scale', 'Size (× κ)', '', 0.1, 5, 0.05, 1), nR('offset', 'Position ahead of the core', 'u', -10, 10, 0.05, 0),
      sR('mode', 'Where', [['head', 'Carried on the head'], ['path', 'Left on the path']], 'head'),
      nR('count', 'On the head: how many', '', 1, 12, 1, 4), nR('spacing', 'On the path: one per distance (0 = none)', 'u', 0, 60, 0.5, 9),
      nR('length', 'Length along the path', 'u', 0.5, 20, 0.1, 3.5), nR('reach', 'Reach outward', 'u', 0, 12, 0.1, 1.5), nR('jag', 'Jaggedness', 'u', 0, 3, 0.05, 0.25),
      nR('rate', 'Changes per second', '/s', 0, 30, 1, 14), nR('life', 'On the path: lifetime', 's', 0.5, 30, 0.5, 10),
      nR('settle', 'On the path: brightness once frozen', '', 0, 1, 0.05, 0.45),
      nR('thickness', 'Thickness', '×', 0.2, 5, 0.1, 1), nR('minWidth', 'Least width on screen (0 = off)', 'px', 0, 16, 0.2, 1.6),
      nR('restrike', 'On the path: strikes again', '/s', 0, 5, 0.1, 0),
      nR('crackle', 'On the path: flickers this long before it freezes', 's', 0.05, 3, 0.05, 0.4),
      nR('strike', 'On the path: length of a later strike', 's', 0.01, 1, 0.01, 0.18),
      nR('opacity', 'Opacity', '', 0, 1, 0.05, 1), cR('color', 'Core colour', '#eafff2'), cR('glowColor', 'Glow colour', '#3fe08a')] },
    forcewave: { name: 'Force Wave (pushes asteroids away from the shooter)', ph: 'l', rows: [
      nR('delay', 'Start delay', 's', 0, 30, 0.05, 0, 'l'), nR('radius', 'Radius (map units around the shooter)', 'u', 1, 500, 1, 45, 'l'),
      nR('force', 'Force (about how far an asteroid is pushed)', '', 0, 500, 1, 75, 'l')] },
    particles: { name: 'Particle emitter', ph: 'plcxt', rows: PART_ROWS(false) },
    smoke: { name: 'Smoke emitter', ph: 'plcxt', rows: PART_ROWS(true) },
    multismoke: { name: 'Smoke multi-emitter (rays in a cone)', ph: 'lcx', rows: MS_ROWS },
    // Effects cast no point light. The settings they once had for it are still accepted in a file, and dropped.
    halo: { name: 'Halo / flash', ph: 'plcxt', retired: ['light', 'lightSize', 'lightCurve', 'lightColor', 'lightMode', 'lightShift'], rows: [
      nR('delay', 'Start delay', 's', 0, 30, 0.05, 0), cR('color', 'Colour', '#ffffff'), cR('colorEnd', 'Colour at the end of the phase', '#ffffff', 'p'),
      nR('size', 'Size (at full progress)', 'u', 0, 60, 0.05, 3), nR('sizeFrom', 'Start size (× size)', '×', 0, 2, 0.01, 1, 'plcx'),
      nR('opacity', 'Opacity', '', 0, 1, 0.05, 0.6), nR('opFrom', 'Opacity at the start (× opacity)', '', 0, 1, 0.05, 1, 'p'),
      nR('offset', 'Offset (× κ; toward the head / along the shot or the surface normal)', 'u', -10, 10, 0.05, 0),
      nR('time', 'Duration', 's', 0.02, 10, 0.01, 0.2, 'lcx'), nR('opEnd', 'Opacity at the end (\u00d7 opacity; 0 = fades out completely)', '', 0, 1, 0.05, 0, 'lcx'), nR('inner', 'Inner white flash (× size, 0 = none)', '', 0, 1, 0.05, 0, 'lcx'),
      nR('innerFrom', 'Inner flash: start size (× its end size)', '×', 0, 2, 0.01, 0.5, 'lcx'), nR('innerTime', 'Inner flash: duration (× duration)', '×', 0.1, 2, 0.05, 0.6, 'lcx'),
      nR('capRef', 'Fit to the hull face: reference heat-spot size (0 = no limit)', 'u', 0, 12, 0.05, 0, 'x'),
      nR('pulse', 'Pulse rate (0 = steady)', '/s', 0, 10, 0.05, 0, 'pt'),
      nR('jitter', 'Size flicker (± share of the size)', '', 0, 1, 0.01, 0, 't'), sR('shape', 'Glow shape', [['soft', 'Soft'], ['tight', 'Small bright middle']], 'soft', 't'), nR('pulseMin', 'Smallest pulse size (× size)', '×', 0.05, 1, 0.05, 0.5, 'pt'),
      nR('tint', 'Mix with the shooter colour', '', 0, 1, 0.05, 0, 't')] },
    laser: { name: 'Aiming laser (seeks, then settles on the target)', ph: 'p', retired: ['peak', 'halo', 'pulseTime'], rows: [
      nR('seek', 'Seek phase (s of the pre-launch length; the rest is aim adjustment)', 's', 0, 30, 0.1, 2.2, 'p'), nR('points', 'Points searched in the miss cone', '', 0, 12, 1, 5, 'p'),
      cR('color', 'Colour', '#ff2a2a', 'p'), nR('width', 'Ray width', 'u', 0.01, 2, 0.01, 0.25, 'p'), nR('opacity', 'Opacity', '', 0, 1, 0.001, 0.245, 'p'),
      nR('fadeOut', 'Fade-out after the shot', 's', 0, 5, 0.05, 0.75, 'p')] },
accum: { name: 'Accumulation (forming ball)', ph: 'p', rows: [
      nR('delay', 'Start delay', 's', 0, 30, 0.05, 0), sR('shape', 'Shape', [['ball', 'Ball'], ['core', 'Core (the projectile core, scaled up to its real size)']], 'ball', 'p'),
      nR('radius', 'Ball radius when fully formed (ball shape)', 'u', 0.05, 3, 0.01, 0.25, 'p'), nR('from', 'Start size (× final)', '', 0.01, 1, 0.01, 0.08, 'p'),
      cR('color', 'Cold colour (start)', '#00ffff', 'p'), cR('colorEnd', 'Hot colour (end)', '#ffffff', 'p')] },
    accpart: { name: 'Accumulation particles (inflow)', ph: 'ptcx', rows: [
      nR('delay', 'Start delay', 's', 0, 30, 0.05, 0), nR('dur', 'Duration', 's', 0.05, 30, 0.05, 1, 'cx'), nR('rate', 'Particles per second', '/s', 0, 600, 5, 120), nR('ramp', 'Rate ramp-up (share of the pre-launch phase, 0 = full at once)', '', 0, 1, 0.05, 0.5),
      nR('radius', 'Absorb radius (× κ)', 'u', 0, 5, 0.05, 0.4), nR('reach', 'Spawn distance beyond the radius (× κ)', 'u', 0.2, 30, 0.1, 2.5), nR('speed', 'Inward speed (× κ)', 'u/s', 0.5, 40, 0.5, 4.5),
      nR('speedRamp', 'Speed ramp-up: inward speed at the end of the phase (× start; particles in flight speed up too, 1 = off)', '×', 1, 5, 0.1, 1, 'p'),
      nR('swirl', 'Swirl (× inward speed)', '×', 0, 2, 0.05, 0.5), nR('size', 'Particle size (× κ)', 'u', 0.02, 3, 0.01, 0.22), nR('sizeEnd', 'Size on arrival (× start size)', '×', 0.05, 2, 0.05, 0.23),
      nR('opacity', 'Opacity', '', 0, 1, 0.05, 0.85), cR('color', 'Colour', '#4da6ff'), { key: 'follow', label: 'Move with the projectile (off: particles converge on where it was)', kind: 'check', def: true, sc: 't' },
      nR('randReach', 'Random spawn distance (share)', '', 0, 1, 0.05, 0.75), nR('randSpeed', 'Random speed (± fraction)', '', 0, 0.9, 0.05, 0.3), nR('randSize', 'Random size (± fraction)', '', 0, 0.9, 0.05, 0),
      nR('randSwirl', 'Random swirl (± fraction)', '', 0, 1, 0.05, 0), nR('randOpacity', 'Random opacity (± fraction)', '', 0, 0.9, 0.05, 0), nR('randWhite', 'Random mix with white (up to)', '', 0, 1, 0.05, 0), nR('randTarget', 'Random arrival point scatter (× κ)', 'u', 0, 3, 0.05, 0),
      nR('curve', 'Over time: change curve (1 = even, higher = mostly near the end)', '', 0.2, 5, 0.1, 1), nR('endRate', 'At the end: rate (× base)', '×', 0, 5, 0.05, 1), nR('endReach', 'At the end: spawn distance (× base)', '×', 0, 5, 0.05, 1),
      nR('endRadius', 'At the end: absorb radius (× base)', '×', 0, 5, 0.05, 1), nR('endSpeed', 'At the end: speed (× base)', '×', 0.1, 5, 0.05, 1), nR('endSwirl', 'At the end: swirl (× base)', '×', 0, 5, 0.05, 1),
      nR('endPSize', 'At the end: particle size (× base)', '×', 0.05, 5, 0.05, 1), nR('endOpacity', 'At the end: opacity (× base)', '×', 0, 3, 0.05, 1), cR('colorEnd', 'At the end: colour', '#4da6ff'),
      nR('glow', 'Halo size (× particle size, 0 = none)', '×', 0, 10, 0.1, 0), nR('glowOp', 'Halo brightness (× particle)', '', 0, 2, 0.05, 0.35), cR('glowColor', 'Halo colour', '#4da6ff'), nR('endGlow', 'At the end: halo size (× base)', '×', 0, 5, 0.05, 1)] },
  rays: { name: 'Light rays', ph: 'plcx', rows: [
    nR('delay', 'Start delay', 's', 0, 30, 0.05, 0), nR('rays', 'Rays', '', 1, 32, 1, 6), sR('layout', 'Ray layout (a single ray always follows the direction)', [['ring', 'Ring: all rays on the cone surface'], ['centre', 'Centre ray + ring'], ['fill', 'Random inside the cone']], 'ring'),
    sR('dir', 'Direction (cone axis)', DIR_OPTS, 'shot'), nR('angle', 'Spread (full cone opening)', '°', 0, 360, 1, 60), sR('roll', 'Ring rotation', [['random', 'Random for every shot'], ['fixed', 'Fixed']], 'random'),
    nR('offset', 'Offset from the hull point along the direction (× κ)', 'u', -10, 30, 0.05, 0), nR('gap', 'Offset along each ray (× κ)', 'u', 0, 20, 0.05, 0),
    nR('length', 'Length (× κ)', 'u', 0.2, 60, 0.1, 6), nR('width', 'Width at the root (× κ)', 'u', 0.02, 8, 0.01, 0.45), nR('flare', 'Width at the tip (× root width)', '×', 0, 8, 0.1, 3.6),
    nR('grow', 'Expansion time', 's', 0, 10, 0.05, 0.3), nR('time', 'Start fading after (0 = pre-launch: at its end; otherwise: once expanded)', 's', 0, 30, 0.05, 0), nR('fade', 'Fade-out time', 's', 0.02, 10, 0.02, 0.4),
    cR('color', 'Ray colour', '#ff8a2a'), nR('bright', 'Brightness', '', 0, 3, 0.05, 1.1), nR('opacity', 'Opacity (rays and root glare)', '', 0, 1, 0.05, 1), cR('glareColor', 'Root glare colour', '#ffb25c'), nR('glare', 'Root glare size (× κ, 0 = none)', 'u', 0, 10, 0.05, 0.7),
    nR('pulse', 'Initial brightness burst', '', 0, 4, 0.1, 1.2), nR('flicker', 'Flicker depth', '', 0, 1, 0.05, 0.25),
    nR('randAngle', 'Random direction', '°', 0, 90, 1, 8), nR('randLen', 'Random length (± fraction)', '', 0, 0.9, 0.05, 0.35), nR('randWidth', 'Random width (± fraction)', '', 0, 0.9, 0.05, 0.25),
    nR('randBright', 'Random brightness (± fraction)', '', 0, 0.9, 0.05, 0.2), nR('randDelay', 'Random start delay (up to)', 's', 0, 5, 0.05, 0.1)] },
  ring: { name: 'Expanding ring', ph: 'ltcx', retired: ['light', 'lightSize'], rows: [
    nR('delay', 'Start delay', 's', 0, 30, 0.05, 0), sR('dir', 'Direction (ring axis and offset)', DIR_OPTS, 'shot', 'cx'), nR('offset', 'Offset from the spawn point (+ forward along the direction, − backward)', 'u', -500, 500, 0.5, 0),
    { key: 'face', label: 'Always face the camera (off: the ring is square to the shot)', kind: 'check', def: false, sc: ALLP },
    nR('every', 'Repeat every (distance flown, 0 = one ring)', 'u', 0, 500, 1, 0, 't'), nR('max', 'Most rings per shot', '', 1, 40, 1, 8, 't'), { key: 'follow', label: 'Rings move with the projectile', kind: 'check', def: false, sc: 't' },
    nR('radius', 'Final radius (× κ)', 'u', 0.2, 80, 0.1, 6), nR('time', 'Expansion time', 's', 0.05, 10, 0.05, 0.8), nR('width', 'Ring thickness (share of the radius)', '', 0.01, 0.5, 0.01, 0.12),
    nR('bright', 'Brightness', '', 0, 4, 0.05, 1.4), cR('color', 'Colour', '#8fd0ff'),
    sR('ease', 'Expansion motion', [['out', 'Slows down'], ['linear', 'Constant speed'], ['in', 'Accelerates'], ['inout', 'Accelerates, then slows down']], 'out'), nR('easePow', 'Acceleration / slowdown strength', '', 1, 6, 0.1, 3),
    nR('op0', 'Opacity at the start', '', 0, 1, 0.05, 1), nR('op1', 'Opacity at the end of the expansion', '', 0, 1, 0.05, 0), nR('opHold', 'Opacity change begins after (share of the expansion)', '', 0, 0.95, 0.05, 0),
    nR('opCurve', 'Opacity change curve', '', 0.2, 5, 0.1, 1.6), nR('tail', 'Fade-out after the expansion (used when the end opacity is above 0)', 's', 0, 10, 0.05, 0.2),
    nR('brightEnd', 'Brightness at the end (× start)', '×', 0, 5, 0.05, 1), cR('colorEnd', 'Colour at the end', '#8fd0ff'), nR('colorCurve', 'Colour change curve', '', 0.2, 5, 0.1, 1),
    nR('emit', 'Emission: soft glow around the ring', '', 0, 3, 0.05, 0), nR('hot', 'Emission: white-hot core', '', 0, 1, 0.05, 0)] },
    lightning: { name: 'Lightning arcs (flickering)', ph: 'pt', rows: [
      nR('delay', 'Start delay', 's', 0, 30, 0.05, 0), nR('strands', 'Arcs per burst', '', 1, 12, 1, 5), nR('tendrils', 'Thin side tendrils per burst', '', 0, 16, 1, 5),
      nR('radius', 'Reach from the centre (× κ)', 'u', 0.1, 20, 0.05, 1.6), nR('width', 'Arc thickness (× κ)', 'u', 0.01, 3, 0.01, 0.16), nR('lumps', 'Uneven thickness (bright clumps)', '', 0, 1, 0.05, 0.7),
      nR('jag', 'Jaggedness', '', 0, 1, 0.05, 0.45), nR('curl', 'Curl (0 = straight bolts, 1 = hooks and loops)', '', 0, 1, 0.05, 0.6),
      nR('life', 'Burst duration', 's', 0.02, 1, 0.01, 0.08), nR('gap', 'Pause between bursts', 's', 0, 2, 0.01, 0.16), nR('randTime', 'Random timing (± fraction)', '', 0, 1, 0.05, 0.6),
      nR('crawl', 'Writhing during a burst', '', 0, 1, 0.05, 0.25), nR('after', 'Faint afterimage', 's', 0, 1, 0.01, 0.07),
      cR('color', 'Core colour', '#e8ffff'), cR('glowColor', 'Glow colour', '#3fd8f0'), nR('glow', 'Glow width (× thickness)', '×', 1, 8, 0.1, 3.2),
      nR('bright', 'Brightness', '', 0, 3, 0.05, 1.3), nR('opacity', 'Opacity', '', 0, 1, 0.05, 1), nR('flash', 'Centre flash on each burst (× reach, 0 = none)', '×', 0, 5, 0.1, 1.8),
      nR('from', 'Reach at the start of pre-launch (× reach)', '×', 0.05, 2, 0.05, 0.5, 'p'), nR('endRate', 'Burst frequency at the end of pre-launch (×)', '×', 0.2, 5, 0.1, 2, 'p')] },
    lens: { name: 'Heat-wave lens spheres', ph: 'p', rows: [
      nR('delay', 'Start delay', 's', 0, 30, 0.05, 0), nR('interval', 'Spawn interval (below half the lifetime = 3+ spheres nested at once)', 's', 0.1, 10, 0.1, 0.4, 'p'),
      nR('life', 'Time to grow to max radius and fade out', 's', 0.5, 20, 0.1, 1.4, 'p'), nR('radius', 'Max radius', 'u', 1, 80, 0.5, 9, 'p'),
      nR('fade', 'Transparency curve (lower = visible until a larger radius)', '', 0.2, 4, 0.1, 0.7, 'p'), nR('strength', 'Distortion strength', '', 0, 1.5, 0.05, 0.3, 'p'),
      nR('accel', 'Growth acceleration (0 none, − fast at the start, + fast at the end)', '', -1, 1, 0.05, 0.3, 'p')] },
    distortion: { name: 'Distortion sphere (static)', ph: 't', rows: [
      nR('delay', 'Start delay', 's', 0, 30, 0.05, 0, 't'), nR('offset', 'Offset (× κ; toward the head)', 'u', -10, 10, 0.05, 0.5, 't'),
      nR('radius', 'Radius', 'u', 0.5, 80, 0.5, 4, 't'), nR('strength', 'Distortion strength', '', 0, 1.5, 0.05, 0.3, 't'),
      nR('softness', 'Edge softness (share of the radius over which the bending fades out; 0 = hard rim)', '', 0, 1, 0.05, 0, 't')] },
    distwave: { name: 'Distortion sphere (expanding)', ph: 'ltcx', rows: [
      nR('delay', 'Start delay', 's', 0, 30, 0.05, 0, 'ltcx'), nR('offset', 'Offset (× κ; toward the head, or along the shot / surface normal)', 'u', -10, 10, 0.05, 0.5, 'ltcx'),
      nR('interval', 'Spawn interval (below the lifetime = nested spheres)', 's', 0.1, 10, 0.01, 0.37, 'ltcx'),
      nR('count', 'Spheres, one per spawn interval', '', 1, 12, 1, 1, 'lcx'),
      nR('life', 'Time to grow to max radius and fade out', 's', 0.1, 20, 0.1, 1.4, 'ltcx'), nR('radius', 'Max radius', 'u', 1, 80, 0.5, 9, 'ltcx'),
      nR('fade', 'Transparency curve (lower = visible until a larger radius)', '', 0.2, 4, 0.1, 0.7, 'ltcx'), nR('strength', 'Distortion strength', '', 0, 1.5, 0.05, 0.3, 'ltcx'),
      nR('accel', 'Growth acceleration (0 none, − fast at the start, + fast at the end)', '', -1, 1, 0.01, 0.33, 'ltcx'),
      nR('softness', 'Edge softness (share of the radius over which the bending fades out; 0 = hard rim)', '', 0, 1, 0.05, 0, 'ltcx')] },
    smokelight: { name: 'Smoke lighting (shader: brightens nearby smoke only)', ph: 'ltcx', rows: [
      nR('delay', 'Start delay', 's', 0, 30, 0.05, 0, 'ltcx'), cR('color', 'Colour', '#ffffff', 'ltcx'), nR('intensity', 'Intensity', '', 0, 6, 0.1, 1, 'ltcx'),
      nR('radius', 'Radius (× κ)', 'u', 0, 100, 0.5, 15, 'ltcx'), nR('flicker', 'Flicker depth', '', 0, 1, 0.05, 0.15, 'ltcx'), nR('rate', 'Flicker rate', 'Hz', 0, 60, 1, 12, 'ltcx')] },
    ribbon: { name: 'Ribbon trail', ph: 't', rows: [
      nR('tail', 'Head offset behind the nose', 'u', 0, 20, 0.1, 0.2, 't'), nR('width', 'Width', 'u', 0.05, 4, 0.01, 0.5, 't'), nR('taper', 'Tail width (fraction of head)', '', 0, 1, 0.05, 0.3, 't'),
      nR('opacity', 'Opacity', '', 0, 1, 0.01, 0.24, 't'), nR('curve', 'Fade curve', '', 0.3, 4, 0.1, 1.2, 't'), nR('maxLen', 'Max length (view widths)', '', 0.2, 10, 0.1, 10, 't'),
      nR('fade', 'Fade time', 's', 1, 20, 0.5, 8, 't'), cR('color', 'Colour', '#ffd0b0', 't'),
      // the trail coming apart as it ages; all at their defaults = the plain ribbon
      nR('zigzag', 'Dissipation: sideways zig-zag reached by the end of the fade (× κ, 0 = stays straight)', 'u', 0, 200, 1, 0, 't'),
      nR('zigTime', 'Dissipation: time to the full zig-zag, slow at first (0 = the fade time)', 's', 0, 120, 0.5, 0, 't'),
      nR('kink', 'Dissipation: length of one zig or zag (× κ)', 'u', 5, 300, 1, 30, 't'),
      nR('spread', 'Dissipation: width at the end of the fade', '×', 1, 8, 0.1, 1, 't'),
      nR('breakup', 'Dissipation: how unevenly the trail thins out (0 = evenly)', '', 0, 1, 0.05, 0, 't')] },
    heat: { name: 'Surface heating (scorch + heat spot)', ph: 'cx', rows: [
      nR('delay', 'Start delay', 's', 0, 30, 0.05, 0, 'cx'), nR('dmgSize', 'Black scorch size', 'u', 0.1, 12, 0.05, 0.7, 'cx'), nR('heatSize', 'Heat spot size', 'u', 0.1, 12, 0.05, 0.9, 'cx'),
      nR('heatTime', 'Heat fading time', 's', 1, 60, 0.5, 16, 'cx'), cR('color', 'Heat colour', '#ff2a00', 'cx')] },
    hole: { name: 'Glowing hole (ships only)', ph: 'cx', rows: [nR('delay', 'Start delay', 's', 0, 30, 0.05, 0, 'cx'), nR('size', 'Size (× normal)', '×', 0.2, 4, 0.05, 1, 'cx')] }
  };

  // What the shot does to an asteroid it flies into. Looks only, as asteroids are drawn and not simulated. The frag settings are read for 'fragment'.
  const ASTEROID = [
    sR('asteroidImpact', 'Rock asteroid impact', [['none', 'None'], ['contact', 'Contact and exit'], ['disintegrate', 'Disintegrate'], ['fragment', 'Fragmentation']], 'contact'),
    sR('fragToward', 'Fragments fly', [['target', 'Towards the target'], ['back', 'Back towards the shooter']], 'target'),
    nR('fragTight', 'Main stream angle (most that its fragments stray from the flight line)', '\u00b0', 0, 90, 0.5, 3),
    nR('fragAngle', 'Aberrant angle (most that an aberrant fragment strays)', '\u00b0', 0, 90, 1, 30),
    nR('fragAberrant', 'Aberrant chance (per fragment; one is always aberrant)', '%', 0, 100, 1, 30),
    nR('fragForce', 'Fragment force (about how far a fragment flies)', '', 0, 500, 1, 67),
    nR('fragRandom', 'Force randomization (\u00b1 share of the force)', '%', 0, 100, 1, 50),
    nR('fragImpulse', 'Per-fragment force randomization (a second random impulse, \u00b1 share)', '%', 0, 100, 1, 80)];
  const PHASES = [{ key: 'pre', letter: 'p', name: 'Pre-launch' }, { key: 'launch', letter: 'l', name: 'Launch' }, { key: 'travel', letter: 't', name: 'Projectile travel' },
    { key: 'contact', letter: 'c', name: 'Contact' }, { key: 'exit', letter: 'x', name: 'Exit' }];
  // The fixed properties. `power` is the visual strength used by the shield reactions; `preLead` is how long before the shot the pre-launch phase starts, and how long it lasts.
  const PROPERTIES = [
    // 'beam': no flying core. The whole ray is there when the shot leaves (view/beamFx.js) and the travel phase is laid along it.
    sR('coreType', 'Core type', [['cylinder', 'Cylinder (flies)'], ['beam', 'Laser beam (there at once)']], 'cylinder'),
    nR('coreRadius', 'Core radius', 'u', 0.005, 3, 0.001, 0.06), nR('coreLen', 'Core length', 'u', 0.01, 30, 0.01, 0.6), cR('core', 'Core colour', '#ffffff'),
    nR('power', 'Visual strength', '', 0, 20, 0.1, 1), nR('preLead', 'Start before the shot', 's', 0, 60, 0.1, 1),
    // The flight as it is seen. The simulation's hit time comes from the weapon alone.
    nR('speed', 'Flight speed (visual; the hit time of the game comes from the weapon)', 'u/s', 5, 3000, 5, 500),
    nR('speedMin', 'Min flight speed (0 = none)', 'u/s', 0, 3000, 5, 0), nR('speedMax', 'Max flight speed (0 = none)', 'u/s', 0, 3000, 5, 0),
    nR('kOverride', 'K override (above 0: the effect scale of everything this projectile shows, at any camera distance. 0 = global)', '', 0, 30, 0.1, 0),
    nR('kMax', 'K max (caps the enlargement of everything this projectile shows. 0 = global)', '', 0, 30, 0.1, 0),
    // A shot that misses or goes through flies on past the weapon's maximum range while it fades; each shot picks a share between the two.
    nR('passMin', 'Fly-past, shortest (share of the weapon\u2019s maximum range)', '%', 0, 200, 1, 10),
    nR('passMax', 'Fly-past, longest (share of the weapon\u2019s maximum range)', '%', 0, 200, 1, 40),
    // the laser beam (core type 'beam'); its own colour is the core colour
    nR('laserSize', 'Beam size (scales the whole beam and the travel effects laid along it, thinnest widths on screen too; muzzle and impact effects stay as they are)', '\u00d7', 0.05, 3, 0.05, 1),
    nR('laserWidth', 'Beam width (\u00d7 \u03ba)', 'u', 0.05, 5, 0.05, 0.5), nR('laserGlow', 'Glow halo width (\u00d7 beam width)', '\u00d7', 1, 20, 0.5, 7),
    cR('laserColor', 'Glow colour', '#ff3a6e'), nR('laserFade', 'Beam fade-out time', 's', 0.1, 10, 0.1, 2.2),
    nR('laserFar', 'Effects at the far end (share of their strength at the muzzle)', '', 0, 1, 0.05, 0.15),
    nR('laserTravel', 'Travel effects length (share of the distance to the target where they end; 0 = the whole beam)', '\u00d7', 0, 2, 0.05, 0)];
  // Scaling Arena's names for properties that are named differently here; read only from files without a format mark.
  const ARENA = { preTime: 'preLead', v: 'speed', vMin: 'speedMin', vMax: 'speedMax' };
  // Arena fields that are not part of a projectile here: combat values (P1), miss rays (they stay on weapons),
  // and the small-asteroid profile (asteroid effects are read from the phases).
  const IGNORED = ['cd', 'volley', 'band', 'hit', 'missRays', 'missSpread', 'ast'];

  const OLD_LIGHT = { plLight: 'intensity', plRadius: 'radius', plColor: 'color', plFlicker: 'flicker', plFlickerRate: 'rate' };
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const isObject = v => !!v && typeof v === 'object' && !Array.isArray(v);
  const show = v => typeof v === 'string' ? '"' + v.slice(0, 40) + '"' : Array.isArray(v) ? 'a list' : String(v);
  const DIRECTED = ['particles', 'smoke', 'multismoke'];
  const DIRECTION = { p: 'shot', l: 'shot', t: 'back', c: 'normal', x: 'shot' };

  /** A row's min and max are the ends of its slider, not limits of the value. The one floor: a setting whose slider does not go
      below zero stays at zero or above, and one whose slider starts above zero stays above zero (they are divided by). */
  const allows = (row, v) => row.min < 0 || (row.min > 0 ? v > 0 : v >= 0);

  /** Why `v` does not fit the row, or ''. */
  function fault(row, v) {
    if (row.kind === 'color') return typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? '' : 'expected a colour as #rrggbb, got ' + show(v);
    if (row.kind === 'check') return typeof v === 'boolean' ? '' : 'expected true or false, got ' + show(v);
    if (row.kind === 'select') return row.opts.some(o => o[0] === v) ? '' : 'expected one of ' + row.opts.map(o => o[0]).join(', ') + ', got ' + show(v);
    if (typeof v !== 'number' || !Number.isFinite(v)) return 'expected a number, got ' + show(v);
    return allows(row, v) ? '' : v + (row.min > 0 ? ' must be above 0' : ' must be 0 or above');
  }

  function fill(rows, given, path, errors, out) {
    for (const row of rows) {
      if (!own(given, row.key)) continue;
      const why = fault(row, given[row.key]);
      if (why) errors.push(path + row.key + ': ' + why); else out[row.key] = given[row.key];
    }
    return out;
  }

  function defaults(type, letter) {
    const out = { type };
    for (const row of TYPES[type].rows) out[row.key] = row.def;
    if (DIRECTED.includes(type)) out.dir = DIRECTION[letter];
    else if ((type === 'rays' || type === 'ring') && letter === 'c') out.dir = 'normal';
    return out;
  }

  function effect(type, phase, settings) {
    return Object.assign(defaults(type, PHASES.find(p => p.key === phase).letter), settings || {}, { type });
  }

  const flat = speed => Math.round(speed * 1000) / 1000;

  /** Scaling Arena writes a speed unit for smoke too. It is taken out here, and "× projectile speed" becomes u/s with the file's own speed `v`. */
  function flatSmoke(e, v, path, errors) {
    const out = Object.assign({}, e);
    delete out.speedMode;
    if (e.speedMode === 'rel') {
      if (!(Number.isFinite(v) && v > 0)) errors.push(path + '.speedMode: smoke speed is stored in u/s; "rel" needs the projectile speed "v" to convert it');
      else if (Number.isFinite(e.speed)) out.speed = flat(e.speed * v);
    } else if (e.speedMode !== undefined && e.speedMode !== 'abs') errors.push(path + '.speedMode: smoke speed is stored in u/s, got ' + show(e.speedMode));
    return out;
  }

  function checkEffect(e, phase, path, errors, v) {
    if (!isObject(e)) { errors.push(path + ': expected an effect'); return null; }
    if (typeof e.type !== 'string' || !own(TYPES, e.type)) { errors.push(path + ': unknown effect type ' + show(e.type)); return null; }
    const T = TYPES[e.type];
    if (!T.ph.includes(phase.letter)) { errors.push(path + ': "' + e.type + '" cannot be used in the ' + phase.name + ' phase'); return null; }
    if (e.type === 'smoke') e = flatSmoke(e, v, path, errors);
    for (const k of Object.keys(e)) if (k !== 'type' && !(T.retired || []).includes(k) && !T.rows.some(r => r.key === k)) errors.push(path + '.' + k + ': unknown setting of "' + e.type + '"');
    return fill(T.rows, e, path + '.', errors, defaults(e.type, phase.letter));
  }

  // Saved and imported projectiles may still hold the "neonbolt" effect. Its settings are checked as before and it becomes the effects it was made of.
  const NEON_RETIRED = ['length', 'trailStart', 'warmWave'];
  const NEON_ROWS = [
      nR('delay', 'Delay after the shot', 's', 0, 30, 0.1, 0),
      nR('scale', 'Size (× κ)', '', 0.1, 5, 0.05, 1),
      nR('neck', 'Hot neck carried on the head', 'u', 1, 12, 0.5, 3.5),
      nR('offset', 'Head position ahead of the core', 'u', -10, 10, 0.05, 0.45),
      nR('opacity', 'Opacity', '', 0, 1, 0.05, 1),
      nR('rate', 'Lightning changes per second', '/s', 0, 30, 1, 14),
      nR('bow', 'Bow wave strength', '', 0, 3, 0.05, 1),
      nR('domeInner', 'Inner dome: sphere radius', 'u', 0.2, 12, 0.05, 1.9),
      nR('domeOuter', 'Outer dome: sphere radius', 'u', 0.2, 12, 0.05, 2.4),
      nR('tailWave', 'Neck waviness', '×', 0, 10, 0.1, 3),
      nR('arcWave', 'Arc waviness', '×', 0, 10, 0.1, 3),
      nR('arcSmooth', 'Arc blending (0 = jumps, 1 = always flowing)', '', 0, 1, 0.05, 1),
      nR('waveSpeed', 'Wave flow speed', 'u/s', 0, 60, 0.5, 14),
      nR('waveLength', 'Wave length', '×', 0.2, 6, 0.1, 1.5),
      nR('sparkSpread', 'Particle spread', '×', 0, 6, 0.1, 1.5),
      nR('trailWave', 'Lasting trail waviness', '×', 0, 8, 0.1, 1),
      nR('trailDrift', 'Lasting trail writhe in place', '×', 0, 20, 0.1, 2),
      nR('coolTime', 'Time the trail stays hot', 's', 0.05, 5, 0.05, 0.5),
      nR('minPx', 'Least trail width on screen (0 = off)', 'px', 0, 16, 0.5, 4),
      nR('arcEvery', 'Arcs left behind: one per distance (0 = none)', 'u', 0, 60, 0.5, 6),
      nR('arcLife', 'Arc left behind: longest life', 's', 0.1, 3, 0.1, 0.9),
      nR('trailFade', 'Trail and spark lifetime', 's', 1, 30, 0.5, 10),
      nR('trailSparks', 'Sparks left per unit flown', '', 0, 8, 0.05, 2),
      nR('sparkSize', 'Spark size', '×', 0.1, 5, 0.1, 1.2),
      nR('sparkDrift', 'Spark drift speed after it is left', 'u/s', 0, 5, 0.05, 0.15),
      cR('color', 'Energy colour', '#d0489f'),
      cR('headColor', 'Head colour', '#e58cff'),
      cR('glowColor', 'Glow colour', '#7b3bd0'),
      cR('hazeColor', 'Haze colour', '#8c2448'),
      cR('warm', 'Warm streak colour', '#ff8a3c')];
  // strands: colours (hot, cooling, old: keys of the effect or fixed), width and opacity hot and cooled, least width × minPx, edge, grain, wave, seed, side
  const NEON_STRANDS = [
    ['glowColor', 'hazeColor', 'hazeColor', 2.2, 3, 0.16, 0.11, 2.5, 2, 0.5, 0.2, 1, 0],
    ['#f3b6ff', 'glowColor', 'glowColor', 1.7, 0.7, 0.55, 0.3, 2, 3, 0.75, 0.4, 3, 0],
    ['#ffffff', 'color', 'glowColor', 1.15, 0.3, 1, 0.55, 1, 3.5, 0.4, 0.3, 2, 0],
    ['#ffe0a0', 'warm', 'hazeColor', 0.38, 0.18, 0.6, 0.25, 0.6, 3, 0.7, 0.5, 4, 0.28],
    ['#ffe0a0', 'warm', 'hazeColor', 0.38, 0.18, 0.6, 0.25, 0.6, 3, 0.7, 0.5, 5, -0.28]];

  function neonParts(E) {
    const colour = c => (c[0] === '#' ? c : E[c]);
    const part = (type, settings) => {
      const out = Object.assign(defaults(type, 't'), { delay: E.delay }, type === 'halo' ? null : { offset: E.offset, scale: E.scale }, settings);
      for (const row of TYPES[type].rows) if (!row.kind) out[row.key] = Math.max(row.min, Math.min(row.max, Math.round(out[row.key] * 1e4) / 1e4));
      return out;
    };
    const arcs = { rate: E.rate, wave: E.arcWave, blend: E.arcSmooth, opacity: E.opacity };
    return [
      ...[[0.5, E.headColor, 0.6, 1], [0.74, '#b45cf0', 2, 0.8]].map(([radius, color, power, strength]) => part('plasmacore', { radius, color, power, strength, opacity: E.opacity })),
      ...[['#d0a0f0', E.domeInner, 0.9], ['#b04a90', E.domeOuter, 0.6]].map(([color, radius, strength], i) =>
        part('bowwave', { color, radius, strength: strength * E.bow, ahead: 1.1 + i * 0.75, pulse: 0.15, phase: -1.5 * i, opacity: E.opacity })),
      ...[['#ffffff', 'color', 1.15, 0.55, 1, 9, 4, 0.35, 0.16, 2], ['#f3b6ff', 'glowColor', 1.7, 0.9, 0.55, 6, 3, 0.8, 0.2, 3]].map(([hot, end, width, widthEnd, a, flow, sharp, grain, amp, seed]) =>
        part('neck', { color: hot, colorEnd: E[end], length: E.neck, width, widthEnd, opacity: a * E.opacity, flow, sharp, grain, seed, wave: amp * E.tailWave, waveSpeed: E.waveSpeed, waveLength: E.waveLength })),
      part('wakesparks', { perUnit: E.trailSparks, spread: E.sparkSpread, life: E.trailFade, drift: E.sparkDrift, size: E.sparkSize, color: E.warm }),
      ...NEON_STRANDS.map(([hot, color, old, width, widthCool, a0, a1, px, sharp, grain, amp, seed, side]) => part('wake', {
        colorHot: colour(hot), color: colour(color), colorEnd: colour(old), width, widthCool, opacity: a0 * E.opacity, opacityCool: a1 * E.opacity,
        coolTime: E.coolTime, life: E.trailFade, wave: amp * E.trailWave, waveLength: E.waveLength, writhe: E.trailDrift, curl: E.trailWave,
        side, sharp, grain, minWidth: px * E.minPx, seed, start: E.neck })),
      part('arcs', Object.assign({ mode: 'head', count: 3, length: E.neck * 1.3 }, arcs)),
      part('arcs', Object.assign({ mode: 'path', length: 6, spacing: E.arcEvery, life: E.arcLife, minWidth: E.minPx * 0.6 }, arcs)),
      // halos ride 0.2 behind the head; they are sized by the shot alone, so the effect's scale goes into them
      ...[['#e8a8ff', 3.1, 0.95], ['#9a58e0', 6, 0.55], ['#ffffff', 1.9, 0.85], ['#7b3bd0', 11, 0.2]].map(([color, size, opacity]) =>
        part('halo', { color, colorEnd: color, size: size * E.scale, opacity: opacity * E.opacity, offset: E.offset - 0.2 * E.scale, jitter: 0.1, shape: 'tight' }))];
  }

  /** A travel list with each neonbolt replaced -> [effect, its place in the list as given]. */
  function expandNeon(list, path, errors) {
    return list.reduce((out, e, i) => {
      if (!isObject(e) || e.type !== 'neonbolt') return out.concat([[e, i]]);
      const at = path + '[' + i + ']';
      for (const k of Object.keys(e)) if (k !== 'type' && !NEON_RETIRED.includes(k) && !NEON_ROWS.some(r => r.key === k)) errors.push(at + '.' + k + ': unknown setting of "neonbolt"');
      const full = {};
      for (const r of NEON_ROWS) full[r.key] = r.def;
      return out.concat(neonParts(fill(NEON_ROWS, e, at + '.', errors, full)).map(x => [x, i]));
    }, []);
  }

  function validate(p) {
    const errors = [], ignored = [];
    const done = value => ({ ok: !errors.length, errors, ignored, value: errors.length ? null : value });
    if (!isObject(p)) { errors.push('expected a projectile object'); return done(null); }
    const smokeV = p.v;
    if (p.format === undefined) {
      p = Object.assign({}, p);
      for (const [from, to] of Object.entries(ARENA)) if (own(p, from)) { p[to] = p[from]; delete p[from]; }
    }
    // Saved and exported projectiles may still hold the old light properties.
    let old = null;
    if (Object.keys(OLD_LIGHT).some(k => own(p, k))) {
      p = Object.assign({}, p); old = {};
      for (const [k, to] of Object.entries(OLD_LIGHT)) if (own(p, k)) { old[to] = p[k]; delete p[k]; }
    }
    if (p.beam) { errors.push('beams are not built from phases and are not supported'); return done(null); }
    if (p.format !== undefined && p.format !== FORMAT) errors.push('format: expected "' + FORMAT + '", got ' + show(p.format));
    if (p.version !== undefined && p.version !== VERSION) errors.push('version: this game reads version ' + VERSION + ', got ' + show(p.version));
    if (typeof p.id !== 'string' || !/^[a-z0-9_]{1,40}$/.test(p.id)) errors.push('id: use 1 to 40 of a-z, 0-9 and _, got ' + show(p.id));
    if (typeof p.name !== 'string' || !p.name.trim() || p.name.length > 60) errors.push('name: expected 1 to 60 characters, got ' + show(p.name));

    for (const k of Object.keys(p)) {
      if (IGNORED.includes(k)) ignored.push(k);
      else if (!['format', 'version', 'id', 'name', 'phases', 'groups'].includes(k) && !PROPERTIES.concat(ASTEROID).some(r => r.key === k)) errors.push(k + ': unknown property');
    }
    const value = { format: FORMAT, version: VERSION, id: p.id, name: p.name };
    for (const row of PROPERTIES.concat(ASTEROID)) value[row.key] = row.def;
    fill(PROPERTIES.concat(ASTEROID), p, '', errors, value);

    value.phases = {};
    if (!isObject(p.phases)) errors.push('phases: missing');
    const given = isObject(p.phases) ? p.phases : {};
    for (const k of Object.keys(given)) if (!PHASES.some(f => f.key === k)) errors.push('phases.' + k + ': unknown phase');
    for (const phase of PHASES) {
      const list = own(given, phase.key) ? given[phase.key] : [], path = 'phases.' + phase.key;
      if (!Array.isArray(list)) { errors.push(path + ': expected a list'); continue; }
      if (list.length > MAX_EFFECTS) { errors.push(path + ': ' + list.length + ' effects, the limit is ' + MAX_EFFECTS); continue; }
      value.phases[phase.key] = (phase.key === 'travel' ? expandNeon(list, path, errors) : list.map((e, i) => [e, i]))
        .map(([e, i]) => checkEffect(e, phase, path + '[' + i + ']', errors, smokeV));
    }
    const travel = value.phases.travel;
    if (old && old.intensity !== 0 && p.id !== 'small_cannon' && travel && travel.length < MAX_EFFECTS && !travel.some(e => e && e.type === 'smokelight')) {
      const halo = travel.find(e => e && e.type === 'halo');
      travel.push(checkEffect(Object.assign({ type: 'smokelight', color: halo ? halo.color : old.color || '#ffffff' }, old, halo ? { color: halo.color } : null), PHASES[2], 'light', errors));
    }
    const groups = checkGroups(p.groups, errors);
    if (groups) value.groups = groups;
    return done(value);
  }

  // ---- group settings: one set of adjustments per phase, laid over the effects' own values when they are drawn on the shot and on ships.
  // The stored values are never changed, and asteroid impacts are drawn without them. Every control at its default changes nothing.
  const GROUP_ROWS = [
    nR('hue', 'Hue shift (all colours; green to blue is about +70)', '\u00b0', -180, 180, 1, 0),
    nR('sat', 'Saturation (all colours)', '\u00d7', 0, 2, 0.05, 1),
    nR('light', 'Brightness (all colours; above 1 they turn towards white)', '\u00d7', 0, 2, 0.05, 1),
    nR('motion', 'Motion speed (how fast things move, turn or flow)', '\u00d7', 0, 3, 0.05, 1),
    nR('frequency', 'Frequency (how often things happen or repeat)', '\u00d7', 0.1, 3, 0.05, 1),
    nR('particle', 'Particle and smoke speed (also changes how far they spread)', '\u00d7', 0.1, 3, 0.05, 1),
    nR('size', 'Size (sizes and widths; least widths on screen stay)', '\u00d7', 0.1, 3, 0.05, 1),
    nR('opacity', 'Opacity (no setting goes above 1 by this)', '\u00d7', 0, 2, 0.05, 1),
    nR('amount', 'Amount (how many forks, sparks and particles)', '\u00d7', 0.1, 3, 0.05, 1)];

  // Which settings each control moves, by effect type. Colours need no list: every colour setting, except those of damage marks (heat, hole).
  //   count: a whole number, at least 1 where it was above 0      spacing: a distance per item, so more items means a smaller one
  //   period: a time or distance between repeats, so a higher frequency means a smaller one
  const PARTICLE_TAGS = { size: 'size', speed: 'particle', count: 'count', rate: 'amount' };
  const tags = lists => Object.entries(lists).reduce((out, [tag, keys]) => { for (const k of keys.split(' ')) out[k] = tag; return out; }, {});
  const TAGS = {
    comet: tags({ frequency: 'rate', motion: 'spin', size: 'scale', opacity: 'opacity', count: 'streams forks bolts sparks', amount: 'mist' }),
    wake: tags({ motion: 'spin writhe pulseSpeed flow', size: 'width widthCool start', opacity: 'opacity opacityCool' }),
    bowwave: tags({ frequency: 'swayRate', size: 'radius', opacity: 'opacity' }),
    arcs: tags({ frequency: 'rate', size: 'length thickness', opacity: 'opacity', count: 'count', spacing: 'spacing' }),
    plasmacore: tags({ size: 'radius', opacity: 'opacity' }),
    neck: tags({ motion: 'waveSpeed flow', size: 'length width widthEnd', opacity: 'opacity' }),
    wakesparks: tags({ frequency: 'twinkle', particle: 'drift', size: 'size', opacity: 'opacity', amount: 'perUnit' }),
    forks: tags({ frequency: 'rate restrike', size: 'length reach jag thickness', opacity: 'opacity', count: 'count', spacing: 'spacing' }),
    particles: Object.assign(tags({ frequency: 'flicker', opacity: 'bright', amount: 'perUnit' }), PARTICLE_TAGS),
    smoke: Object.assign(tags({ particle: 'drift', opacity: 'opacity' }), PARTICLE_TAGS),
    multismoke: tags({ size: 'size', particle: 'drift side', opacity: 'opacity', count: 'puffs' }),
    halo: tags({ frequency: 'pulse', size: 'size', opacity: 'opacity' }),
    laser: tags({ size: 'width', opacity: 'opacity' }),
    accum: tags({ size: 'radius' }),
    accpart: tags({ particle: 'speed', size: 'size', opacity: 'opacity', amount: 'rate' }),
    rays: tags({ size: 'length width glare', opacity: 'opacity', count: 'rays' }),
    ring: tags({ period: 'every', size: 'radius', opacity: 'op0 op1' }),
    lightning: tags({ motion: 'crawl', period: 'gap', size: 'radius width', opacity: 'opacity', count: 'strands tendrils' }),
    lens: tags({ period: 'interval', size: 'radius' }),
    distortion: tags({ size: 'radius' }),
    distwave: tags({ period: 'interval', size: 'radius' }),
    smokelight: tags({ frequency: 'rate' }),
    ribbon: tags({ size: 'width', opacity: 'opacity' })
  };
  const UNCOLOURED = ['heat', 'hole'];
  for (const [type, T] of Object.entries(TYPES)) {
    const own = TAGS[type] || {};
    for (const key of Object.keys(own)) if (!T.rows.some(r => r.key === key)) throw new Error('group tag without a setting: ' + type + '.' + key);
    for (const row of T.rows) {
      if (row.kind === 'color') { if (!UNCOLOURED.includes(type)) row.group = 'colour'; }
      else if (own[row.key]) row.group = own[row.key];
    }
  }

  const changes = g => !!g && GROUP_ROWS.some(r => g[r.key] !== undefined && g[r.key] !== r.def);

  /** A colour turned by g.hue degrees, with its saturation and brightness scaled. Brightness above 1 mixes towards white. */
  function recolour(hex, g) {
    const [r, gr, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
    const max = Math.max(r, gr, b), d = max - Math.min(r, gr, b);
    let hue = !d ? 0 : max === r ? (gr - b) / d : max === gr ? (b - r) / d + 2 : (r - gr) / d + 4;
    hue = (((hue * 60 + g.hue) % 360) + 360) % 360;
    const sat = Math.min(1, (max ? d / max : 0) * g.sat), val = max * Math.min(1, g.light), white = g.light > 1 ? 1 - 1 / g.light : 0;
    return '#' + [5, 3, 1].map(n => {
      const k = (n + hue / 60) % 6, c = val * (1 - sat * Math.max(0, Math.min(k, 4 - k, 1)));
      return Math.round(255 * (c + (1 - c) * white)).toString(16).padStart(2, '0');
    }).join('');
  }

  function adjusted(e, g) {
    const out = Object.assign({}, e), recoloured = g.hue !== 0 || g.sat !== 1 || g.light !== 1;
    for (const row of TYPES[e.type].rows) {
      const tag = row.group, v = e[row.key];
      if (!tag || v === undefined) continue;
      if (tag === 'colour') { if (recoloured) out[row.key] = recolour(v, g); }
      else if (tag === 'count') { if (g.amount !== 1 && v > 0) out[row.key] = Math.max(1, Math.round(v * g.amount)); }
      else if (tag === 'spacing') out[row.key] = v / g.amount;
      else if (tag === 'period') out[row.key] = v / g.frequency;
      else if (tag === 'opacity') { if (g.opacity !== 1) out[row.key] = Math.min(v * g.opacity, Math.max(1, v)); }
      else out[row.key] = v * g[tag];
    }
    return out;
  }

  /** The projectile as it is drawn on the shot and on ships: a copy with a beam's size and each phase's group settings applied,
      without `groups`. A projectile with neither gives itself. The argument (a validated projectile) is never changed. */
  // What a beam's size moves in its travel effects: every size and width (not `start`, a distance along the way), and these.
  const BEAM_ALSO = { wake: ['minWidth', 'wave', 'side', 'curl'], forks: ['minWidth'], arcs: ['minWidth'] };
  function beamSized(e, size) {
    const out = Object.assign({}, e), also = BEAM_ALSO[e.type] || [];
    for (const row of TYPES[e.type].rows) {
      if (typeof out[row.key] === 'number' && ((row.group === 'size' && row.key !== 'start') || also.includes(row.key))) out[row.key] *= size;
    }
    return out;
  }

  /** A group's settings with every one it leaves out at its neutral value. */
  const filled = g => GROUP_ROWS.reduce((out, row) => { out[row.key] = g[row.key] === undefined ? row.def : g[row.key]; return out; }, {});

  /** "Apply to effects": a copy with one phase's group settings written into its effects and that group gone. The projectile
      is then drawn the same everywhere without them, asteroid impacts included. No group for the phase: gives itself. */
  function bakeGroup(original, key) {
    const g = original.groups && original.groups[key];
    if (!g) return original;
    const tidy = e => { for (const k in e) if (typeof e[k] === 'number') e[k] = Math.round(e[k] * 1e6) / 1e6; return e; };
    const out = Object.assign({}, original, { phases: Object.assign({}, original.phases), groups: Object.assign({}, original.groups) });
    if (changes(g)) out.phases[key] = original.phases[key].map(e => tidy(adjusted(e, filled(g))));
    delete out.groups[key];
    if (!Object.keys(out.groups).length) delete out.groups;
    return out;
  }

  function applyGroups(original) {
    let p = original;
    if (p && p.coreType === 'beam' && p.laserSize > 0 && p.laserSize !== 1) {
      p = Object.assign({}, p, { phases: Object.assign({}, p.phases, { travel: p.phases.travel.map(e => beamSized(e, p.laserSize)) }) });
    }
    if (!p || !p.groups) return p;
    const out = Object.assign({}, p, { phases: Object.assign({}, p.phases) });
    delete out.groups;
    for (const phase of PHASES) {
      const g = p.groups[phase.key];
      if (!changes(g)) continue;
      out.phases[phase.key] = p.phases[phase.key].map(e => adjusted(e, filled(g)));
    }
    return out;
  }

  /** The stored form of `groups`: only what differs from neutral; undefined when nothing does. */
  function checkGroups(given, errors) {
    if (given === undefined) return undefined;
    if (!isObject(given)) { errors.push('groups: expected an object'); return undefined; }
    const out = {};
    for (const [phase, g] of Object.entries(given)) {
      const path = 'groups.' + phase;
      if (!PHASES.some(f => f.key === phase)) { errors.push(path + ': unknown phase'); continue; }
      if (!isObject(g)) { errors.push(path + ': expected an object'); continue; }
      for (const k of Object.keys(g)) if (!GROUP_ROWS.some(r => r.key === k)) errors.push(path + '.' + k + ': unknown group setting');
      const set = fill(GROUP_ROWS, g, path + '.', errors, {});
      for (const row of GROUP_ROWS) if (set[row.key] === row.def) delete set[row.key];
      if (Object.keys(set).length) out[phase] = set;
    }
    return Object.keys(out).length ? out : undefined;
  }

  // ---- for the editor. A phase is a list of effects; every change gives a new list.
  const letterOf = key => PHASES.find(p => p.key === key).letter;
  /** The effect types that can be used in a phase. */
  const typesFor = phase => Object.keys(TYPES).filter(type => TYPES[type].ph.includes(letterOf(phase)));
  /** The settings of an effect type that do something in a phase. */
  const rowsFor = (type, phase) => TYPES[type].rows.filter(row => row.sc.includes(letterOf(phase)));
  /** op: 'add' (arg: the type; goes to the end), 'remove', 'duplicate' (the copy follows), 'up', 'down', 'set' (arg: { key: value }).
      A change that cannot be made (full phase, end of the list, type not of this phase) gives an equal copy. */
  function editPhase(list, phase, op, i, arg) {
    const out = list.map(e => Object.assign({}, e)), room = out.length < MAX_EFFECTS;
    if (op === 'add') { if (room && typesFor(phase).includes(arg)) out.push(effect(arg, phase)); return out; }
    if (!out[i]) return out;
    if (op === 'remove') out.splice(i, 1);
    else if (op === 'duplicate') { if (room) out.splice(i + 1, 0, Object.assign({}, out[i])); }
    else if (op === 'set') Object.assign(out[i], arg);
    else {
      const j = i + (op === 'up' ? -1 : 1);
      if (out[j]) [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  STS.projectileFormat = Object.freeze({ allows, GROUP_ROWS, bakeGroup, applyGroups, FORMAT, VERSION, PHASES, PROPERTIES, ASTEROID, TYPES, MAX_EFFECTS, IGNORED, effect, validate, typesFor, rowsFor, editPhase });
})(typeof globalThis !== 'undefined' ? globalThis : window);
