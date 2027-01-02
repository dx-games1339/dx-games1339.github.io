/* Game data (spec sections 4, 5, 8, 9, 12). Pure data: no DOM, no three.js, no logic.
   Change numbers here, never inside the rules. Everything is deep-frozen. */
(function (root) {
  'use strict';
  const STS = root.STS = root.STS || {};
  const freeze = o => { for (const v of Object.values(o)) if (v && typeof v === 'object') freeze(v); return Object.freeze(o); };

  // Prices (DECISIONS D8 / D9): every hull and part costs its listed `cost`. There is no price per slot.
  // Slots come in two kinds, exterior and interior. zone 'any' (weapons) = either kind, but all of one item's slots are of one kind; 'interior' (shields) = interior only.
  // docs/balance/prices-spec-6.3.json is an older price list, kept for the record: it names retired parts, so the game refuses it.
  const hulls = {
    firefly: {
      id: 'firefly', name: 'Firefly', explosionScaling: 4, modelScale: 1, cuboids: 6, slots: { exterior: 2, interior: 4 }, cost: 100, integrity: 100, visibility: 1000,
      speed: 16.7,                              // flat movement speed, map units per second; the same on every map
      turnTime: 12,                              // seconds for a 180 degree turn (only while moving)
      energyMax: 100, moveUpkeep: 0,            // energy: capacity, and use per second while moving (hulls generate nothing)
      jump: { rangeFrac: 0.20, prepTime: 45 },  // range as a share of the diagonal D; seconds of preparation (jumps are unused, D12)
      // Visual only: generator formula (1 standard, 2 tornado), size class (see view.classes) and seed of the generated model.
      // modelScale (size of every cuboid, so of the whole craft; 1 = class diameter) and cuboids (their number) are editable on the Game balance screen.
      // hardpoints (in model, optional): how many mount hardpoints the generator places for shots to leave from; none = shots leave ahead of the nose.
      model: { formula: 1, cls: 0, seed: 20240607 },      // Corvette class (reference sizes): bounding diameter 6
      // Hit location (spec 8.10.8): how often each part is the one that is hit. composition.hull is the HULL SIZE, not the hull integrity above.
      composition: { hull: 200, internals: [{ id: 'reactor', size: 50 }] },
      dangerZone: { small: 100, large: 250 }   // 8.10.9: radii in map units around this hull when it explodes
    },
    raptor: {
      id: 'raptor', name: 'Raptor', explosionScaling: 4, modelScale: 1, cuboids: 9, slots: { exterior: 4, interior: 5 }, cost: 200, integrity: 200, visibility: 1700,
      speed: 13,
      turnTime: 12,                                // seconds for a 180 degree turn
      energyMax: 130, moveUpkeep: 0.15,
      jump: { rangeFrac: 0.30, prepTime: 80 },
      model: { formula: 1, cls: 1, seed: 40417, hardpoints: 2 },         // Frigate class
      composition: { hull: 300, internals: [{ id: 'reactor', size: 50 }] },
      dangerZone: { small: 150, large: 300 }
    },
    bastion: {
      id: 'bastion', name: 'Bastion', explosionScaling: 4, modelScale: 1.7, cuboids: 13, slots: { exterior: 7, interior: 8 }, cost: 600, integrity: 300, visibility: 5200,
      speed: 10,
      turnTime: 12,
      energyMax: 140, moveUpkeep: 0.2,
      jump: { rangeFrac: 0.40, prepTime: 120 },
      model: { formula: 1, cls: 2, seed: 1028, hardpoints: 3 },         // Cruiser class
      composition: { hull: 500, internals: [{ id: 'reactor', size: 80 }] },
      dangerZone: { small: 200, large: 350 }
    },
    // C3. Integrity is the number outcome rolls use; composition.hull is the hull's size in the hit location roll.
    stegadon: {
      id: 'stegadon', name: 'Stegadon', explosionScaling: 4, modelScale: 65 / 38.7, cuboids: 17, slots: { exterior: 12, interior: 46 }, cost: 1000, integrity: 520, visibility: 15000,
      speed: 7,
      turnTime: 15,
      energyMax: 1000, moveUpkeep: 1.2,
      jump: { rangeFrac: 0.50, prepTime: 160 },
      model: { formula: 1, cls: 3, seed: 3052, hardpoints: 4 },          // Battleship class, scaled to a bounding diameter of 65
      composition: { hull: 800, internals: [{ id: 'reactor', size: 100 }] },
      dangerZone: { small: 250, large: 400 }
    }
  };

  const weapons = {
    // chargeTime (s): charging between the end of the aim and the shot, 0 = none. chargeRate: energy per second used while charging (D44).
    // The c1 and c2 tiers (DECISIONS D9). look = the id of the projectile it is drawn with (STS.projectiles).
    // Visual only, read by the view (the simulation ignores them), from the reference arena:
    //   missRays, missSpread  a miss casts this many rays in a cone of this half-angle (degrees) and flies the one crossing the most rocks and wreckage (0 = plain miss)
    c1_cannon: { id: 'c1_cannon', type: 'weapon', zone: 'any', name: 'C1 Small Cannon', slots: 1, cost: 30, look: 'small_cannon',
      impact: 25, aimTime: 10, aimVariation: 0.25, cooldown: 20, chargeTime: 0, chargeRate: 0, preferredRange: 200, maxRange: 450, preferredVisibility: 2000, visibilityGain: 100, shotEnergy: 16, energyUpkeep: 0.05, speedBase: 200,
      missRays: 12, missSpread: 7 },
    c1_medium_cannon: { id: 'c1_medium_cannon', type: 'weapon', zone: 'any', name: 'C1 Medium Cannon', slots: 1, cost: 60, look: 'medium_cannon',
      impact: 90, aimTime: 10, aimVariation: 0.25, cooldown: 25, chargeTime: 0, chargeRate: 0, preferredRange: 150, maxRange: 600, preferredVisibility: 3400, visibilityGain: 200, shotEnergy: 24, energyUpkeep: 0.05, speedBase: 260,
      missRays: 19, missSpread: 8 },
    c1_large_cannon: { id: 'c1_large_cannon', type: 'weapon', zone: 'any', name: 'C1 Large Cannon', slots: 1, cost: 50, look: 'large_cannon',
      impact: 110, aimTime: 20, aimVariation: 0.25, cooldown: 50, chargeTime: 4, chargeRate: 0, preferredRange: 350, maxRange: 700, preferredVisibility: 3400, visibilityGain: 350, shotEnergy: 90, energyUpkeep: 0.05, speedBase: 500,
      missRays: 19, missSpread: 8 },
    c2_small_cannon: { id: 'c2_small_cannon', type: 'weapon', zone: 'any', name: 'C2 Small Cannon', slots: 1, cost: 60, look: 'small_cannon',
      impact: 100, aimTime: 3, aimVariation: 0.25, cooldown: 10, chargeTime: 0, chargeRate: 0, preferredRange: 150, maxRange: 350, preferredVisibility: 3100, visibilityGain: 200, shotEnergy: 70, energyUpkeep: 0.1, speedBase: 200,
      missRays: 12, missSpread: 7 },
    c2_medium_cannon: { id: 'c2_medium_cannon', type: 'weapon', zone: 'any', name: 'C2 Medium Cannon', slots: 1, cost: 80, look: 'medium_cannon',
      impact: 560, aimTime: 20, aimVariation: 0.25, cooldown: 50, chargeTime: 0, chargeRate: 0, preferredRange: 350, maxRange: 750, preferredVisibility: 8700, visibilityGain: 500, shotEnergy: 400, energyUpkeep: 0.2, speedBase: 200,
      missRays: 19, missSpread: 8 },
    c2_large_cannon: { id: 'c2_large_cannon', type: 'weapon', zone: 'any', name: 'C2 Large Cannon', slots: 1, cost: 250, look: 'c2_pulse_laser_copy',
      impact: 700, aimTime: 20, aimVariation: 0.25, cooldown: 70, chargeTime: 12, chargeRate: 10, preferredRange: 500, maxRange: 1700, preferredVisibility: 11000, visibilityGain: 3500, shotEnergy: 480, energyUpkeep: 0.2, speedBase: 0,
      missRays: 19, missSpread: 7 },
    // A laser: speedBase 0 = the shot hits the moment it leaves.
    c2_pulse_laser: { id: 'c2_pulse_laser', type: 'weapon', zone: 'any', name: 'C2 Pulse Laser', slots: 1, cost: 250, look: 'c2_pulse_laser_copy',
      impact: 700, aimTime: 32, aimVariation: 0.25, cooldown: 90, chargeTime: 4, chargeRate: 0, preferredRange: 500, maxRange: 1900, preferredVisibility: 11000, visibilityGain: 3500, shotEnergy: 900, energyUpkeep: 0.2, speedBase: 0,
      missRays: 19, missSpread: 7 },
    c3_chaingun: { id: 'c3_chaingun', type: 'weapon', zone: 'any', name: 'C3 Small Chaingun', slots: 1, cost: 100, look: 'c3_chaingun',
      impact: 20, aimTime: 30, aimVariation: 0.25, cooldown: 2, chargeTime: 0, chargeRate: 0, preferredRange: 750, maxRange: 900, preferredVisibility: 6100, visibilityGain: 100, shotEnergy: 70, energyUpkeep: 0.25, speedBase: 200,
      missRays: 12, missSpread: 7 },
    c3_medium_cannon: { id: 'c3_medium_cannon', type: 'weapon', zone: 'any', name: 'C3 Medium Cannon', slots: 1, cost: 200, look: 'c3_medium_cannon',
      impact: 1400, aimTime: 20, aimVariation: 0.25, cooldown: 60, chargeTime: 0, chargeRate: 0, preferredRange: 1000, maxRange: 1400, preferredVisibility: 20000, visibilityGain: 500, shotEnergy: 400, energyUpkeep: 0.4, speedBase: 800,
      missRays: 19, missSpread: 8 },
    c3_large_cannon: { id: 'c3_large_cannon', type: 'weapon', zone: 'any', name: 'C3 Large Cannon', slots: 1, cost: 330, look: 'c3_artillery',
      impact: 3500, aimTime: 35, aimVariation: 0.25, cooldown: 100, chargeTime: 4, chargeRate: 0, preferredRange: 500, maxRange: 1600, preferredVisibility: 20000, visibilityGain: 4000, shotEnergy: 750, energyUpkeep: 0.6, speedBase: 1200,
      missRays: 19, missSpread: 7 }
  };

  const shields = {
    c1_shield: { id: 'c1_shield', type: 'shield', zone: 'interior', name: 'C1 Shield', slots: 2, cost: 40, integrity: 120, energyUpkeep: 0.15, regenEnergy: 0.1 },
    c2_shield: { id: 'c2_shield', type: 'shield', zone: 'interior', name: 'C2 Shield', slots: 5, cost: 300, integrity: 600, energyUpkeep: 0.1, regenEnergy: 0.1 },
    c3_shield: { id: 'c3_shield', type: 'shield', zone: 'interior', name: 'C3 Shield', slots: 10, cost: 900, integrity: 3700, energyUpkeep: 0.3, regenEnergy: 0.3 }
  };

  // Reactors and batteries (D9), interior only. energyMax adds capacity, generation is energy per second.
  const module = (id, name, slots, cost, energyMax, generation) => ({ id, type: 'module', zone: 'interior', name, slots, cost, energyMax, generation });
  const modules = {
    c1_reactor: module('c1_reactor', 'C1 Reactor', 1, 20, 5, 0.35),
    c1_battery: module('c1_battery', 'C1 Battery', 1, 20, 100, 0),
    c2_reactor: module('c2_reactor', 'C2 Reactor', 4, 800, 10, 4),
    c2_battery: module('c2_battery', 'C2 Battery', 3, 40, 600, 0),
    c3_reactor: module('c3_reactor', 'C3 Generator', 8, 1600, 10, 12),
    c3_battery: module('c3_battery', 'C3 Battery', 4, 120, 1150, 0)
  };
  // Devices take slots like weapons. The converter moves transferRate energy per second to an ally within range, after aimTime seconds.
  // zone 'split' = the item takes `split` slots of each kind, never of the other; `slots` is their sum (the hangar, docs/HANGAR-PLAN.md).
  // Hangar: range (map units), deploySpeed (points handed out per cycle), space (hull points it holds), cycle (s), energyRate (energy/s while working).
  const devices = {
    energy_converter: { id: 'energy_converter', type: 'device', kind: 'converter', zone: 'any', name: 'Energy Converter', slots: 2, cost: 40, transferRate: 10, range: 130, aimTime: 20 },
    hangar: { id: 'hangar', type: 'device', kind: 'hangar', zone: 'split', name: 'Hangar', slots: 7, split: { exterior: 3, interior: 4 }, cost: 150,
      range: 50, deploySpeed: 100, space: 1000, cycle: 10, energyRate: 1 }
  };

  // Sockets: take interior slots and give exterior ones. Without an effect the slots add to the hull's own; with one they are a separate pool per effect.
  const socket = (id, name, cost, gives, energyUpkeep) => ({ id, type: 'socket', zone: 'interior', name, slots: 2, cost, gives, energyUpkeep });
  const sockets = {
    mount_socket: socket('mount_socket', 'Mount Socket', 50, { slots: 3 }, 0),
    rapidfire_socket: socket('rapidfire_socket', 'Rapidfire Socket', 100, { slots: 2, effect: 'rapidfire' }, 0.01),
    sniper_socket: socket('sniper_socket', 'Sniper Socket', 100, { slots: 2, effect: 'sniper' }, 0.2)
  };
  // what a socket's slots do to a weapon in them: a stat is multiplied by `times` or raised by `plus`
  const socketEffects = {
    rapidfire: { name: 'Rapidfire socket', times: { aimTime: 0.4, cooldown: 0.7 }, plus: { energyUpkeep: 0.2 }, text: 'Weapons: aim time -60%, cooldown -30%, +0.2 energy/s upkeep. Socket upkeep 0.01/s.' },
    sniper: { name: 'Sniper socket', times: { aimTime: 1.2, preferredRange: 1.25, maxRange: 1.5 }, plus: {}, text: 'Weapons: aim time +20%, preferred range +25%, maximum range +50%. Socket upkeep 0.2/s.' }
  };

  const rules = {
    budget: 1000,
    matchBudget: { min: 100, max: 5000, step: 100 },   // limits for the Match Configuration screen (spec 3.3); step is only the spinner increment
    maxFleet: 10,
    // Energy (spec 8.11): how long a craft that cannot pay its upkeep stays offline, how long switching a part takes, how often upkeep is paid, how long shots are remembered
    energy: { offlineSeconds: 30, presetCount: 4, presetSeconds: 60, upkeepPeriod: 1, shotLogSeconds: 30 },

    // 8.8.2 extra visibility: every shot adds the weapon's visibilityGain points. After `first` s without a gain the extra is multiplied
    // by `keep`, again `second` s later and `third` s after that; `reset` s later it is gone
    visibilityDecay: { keep: 0.5, first: 90, second: 45, third: 20, reset: 20 },

    // 8.9 shields
    shield: {
      safeFraction: 0.7,                        // a shot that leaves the shield at or above this share of its capacity is always deflected
      chanceFactor: 3,                          // below it: chance = impact left over / (charge x this)
      cutoffPercent: 1,                         // a chance under this counts as 0
      stackPenalty: 0.2,                        // no shield limit; every switched-on shield beyond the first takes this much off the stats of every shield (0 from 6 on)
      regenDelay: 30, regenRate: 1
    },

    // 8.10.4 hull outcome chances for a HULL hit, in percent, by impact ratio = weapon impact / hull integrity.
    // Hull integrity is static (8.10.2): it is only used for this ratio and never reduced by hits.
    // Between two rows every chance changes in a straight line; above the last row the last row applies. Each row adds up to 100.
    hullOutcome: [
      { ratio: 0, damaged: 100, disabled: 0, destroyed: 0 },
      { ratio: 1.1, damaged: 70, disabled: 20, destroyed: 10 },      // Firefly hit by a Small Cannon (110 / 100)
      { ratio: 2.4, damaged: 45, disabled: 30, destroyed: 25 },      // Firefly hit by a Medium Cannon (240 / 100)
      { ratio: 4, damaged: 20, disabled: 35, destroyed: 45 }         // placeholder for future weapons: no current weapon and hull reach it
    ],

    // 8.10.10 overpenetration: a shot that reaches the hull with impact / hull integrity ABOVE this passes through the craft and flies on; at or below it, it stops inside.
    // It decides where the shot ends up, not the damage (the outcome table above does that).
    overpenetrationRatio: 0.12,

    // 8.10.8: what a hit on each part of a craft's composition does. A part with no row here is an error (rules.componentOutcome throws).
    //   table:  one outcome roll on rules.hullOutcome (impact ratio), outcomes damaged / disabled / destroyed
    //   always: a fixed outcome, no roll
    componentOutcomes: {
      hull: { kind: 'table' },
      reactor: { kind: 'always', outcome: 'reactor_bloom' }
    },

    // Reactor Bloom timing (rules.reactorBloom = { fuse, active }) is not written here: it follows from the three phase times in view.bloom (see bloomRule below).

    // 8.10.9 danger zones of every explosion (a craft destroyed by a hull hit, or the end of a Reactor Bloom). The radii belong to the exploding
    // craft's hull (hulls.*.dangerZone). Small zone: ordinary explosion = Damaged, Reactor Bloom = removed. Large zone: the debuffs.
    dangerZones: {
      visibilityIncrease: 0.50, visibilityDuration: 15,
      aimIncrease: 0.25, aimDuration: 10
    },

    // 9.4 / 9.5 environments (simple multipliers on a craft's visibility, kept here). A craft is "inside" an area while its centre is within the circle
    // (distance <= r). Every area the craft is inside gives one multiplier and they stack by multiplication (spec 9.7). A multiplier below 1 is cover: the hit chance is
    // capped by visibility / preferredVisibility, so less visibility means fewer hits. Areas never block movement, aim or shots.
    //   asteroids.visibility  fixed multiplier of an asteroid field
    //   gas.maxReduction      a gas cloud with intensity i (0..1, per area, default 1) gives 1 - i x maxReduction
    // Rocks removed by a Reactor Bloom change the look only: the logical area keeps its multiplier (the spec removes no area).
    environment: {
      asteroids: { visibility: 0.75 },
      gas: { maxReduction: 0.5 }
    },

    // 9.2 movement
    movement: {
      jumpSpeed: 2500,                          // map units per second
      accel: 1.67,                              // one constant acceleration for every hull, map units per second squared
      turnTime: 12,                              // seconds for a 180 degree turn of a hull that names none
      turnSpeedFrac: 0.5                        // while turning, a craft slows to this share of its hull's speed
    },

    // The Keep distance order (docs/ed/ACTIONS.md)
    keepDistance: {
      interval: 3,                              // seconds between two checks of the point to fly to
      minMove: 10                               // a new point closer than this to the current one is not assigned
    },

    // Projectiles. A weapon's speedBase (map units per second, 0 = instant) alone decides when a shot hits. minFlight / maxFlight only steer the drawn flight,
    // within the projectile's own speedMin / speedMax. A shot that misses ends at a random point
    // between min and max map units from where the target was when the shot was fired.
    // hugeMiss: a shot at a craft that is jumping (9.2) always misses by a lot; no hit roll is made, only the offset (this range) is drawn.
    projectile: { minFlight: 0.6, maxFlight: 3.5, miss: { min: 40, max: 120 }, hugeMiss: { min: 300, max: 700 } },

    // Simulation clock. The simulation advances in fixed ticks; the view asks the clock how many to run each frame.
    sim: {
      tick: 0.1,                                // seconds of simulated time per step
      timeScales: [0.5, 1, 2, 5],               // simulated seconds per real second the player can pick (the top speed is 5x)
      defaultScale: 1,
      maxStepsPerFrame: 40,                     // a slow frame never runs more than this many ticks (the rest is dropped, so there is no spiral)
      maxFrameSeconds: 0.25                     // a real frame longer than this (a sleeping tab, say) counts as this long
    }
  };

  // Who the player faces (spec 3.3). Each entry becomes one extra player in the match; more local players can be added later.
  const opponents = {
    human: { id: 'human', kind: 'human', label: 'Player 2', name: 'Player 2', hint: 'A second person on this device. You take turns building and deploying.' },
    ai: { id: 'ai', kind: 'ai', label: 'AI opponent', name: 'AI opponent', hint: 'The computer builds and deploys its own fleet.' }
  };

  // Team (main) colours for up to four local players (markers also differ in shape by hull).
  const teamColors = ['#4fb8ff', '#26d99c', '#ffa63d', '#c58bff'];
  // Every team has four colours: main, offset1, offset2, secondary. The last three are derived from the main one by the hue, saturation
  // and lightness differences between these four reference colours (view/fxMath.js teamPalette).
  const teamShades = { main: '#26d99c', offset1: '#46b99c', offset2: '#07f88f', secondary: '#15ea54' };

  // Battlefield view, all visual. Lengths in map units, sizes in screen pixels.
  // Visual settings. Taken from the reference arena (scaling_arena_v12), which has authority over the earlier look.
  const view = {
    // Mount hardpoints (view/shipModel.js places them, view/hardpoints.js uses them). lift: distance off the hull, map units.
    // refire: a second shot from one hardpoint sooner than this (simulated seconds) leaves from its top point.
    hardpoints: { lift: 0.05, refire: 0.3, line: 30 },   // line: length of the "Hardpoints" UI effect's lines, from the hull outward
    // Ship classes of the reference: bounding diameters in map units, names, and the default cuboid count of each class.
    classes: { od: [6, 11.2, 20.8, 38.7, 72], names: ['Corvette', 'Frigate', 'Cruiser', 'Battleship', 'Dreadnought'], defaultN: [6, 9, 13, 18, 26] },
    hover: 2,                                                         // ships float this far above the map plane
    ringDrop: 22,                                                     // ship circles lie this far under the plane the ships are on
    // Performance budget (js/view/perf.js). The battle screen asks for 45 frames a second (30 on a touch screen). When the measured average frame interval
    // stays above `slowFactor` times the wanted one for a whole window, the quality drops one level (never up again by itself: that would flicker); a level lowers the
    // drawing resolution (a ceiling on the pixel ratio), the share of the particle pools that may be used, and switches the lens distortion off from level 2.
    perf: {
      warmupFrames: 90,                                               // frames ignored at the start and after a change (shader compiles, resizing)
      windowFrames: 90,                                               // frames averaged for one decision
      slowFactor: 1.6, spikeMs: 250,                                  // an interval longer than spikeMs (tab switch, a pause in the browser) is not counted,
      stallFrames: 8,                                                 // unless this many come in a row: then the quality drops one level
      levels: [
        { name: 'High',    pixelRatio: 1.5,  fx: 1,    lens: true },
        { name: 'Medium',  pixelRatio: 1,    fx: 0.6,  lens: true },
        { name: 'Low',     pixelRatio: 0.75, fx: 0.35, lens: false },
        { name: 'Minimum', pixelRatio: 0.5,  fx: 0.2,  lens: false }
      ],
      touchFps: 30, desktopFps: 45                                    // frame rate cap a battle starts with (a coarse pointer = a phone or tablet)
    },
    camera: {
      near: 0.1, far: 60000, pixelRatioMax: 1.5,
      fov: { free: 45, tactical: 40, engage: 45 },                    // degrees, per view
      // tactical: the camera looks at a focus point from `dist` away at `tilt` degrees above the horizon (90 = straight down).
      // The reference limits dist to 3000 on an 8000 map; here the limit is large enough to see a whole map.
      tactical: { dist: 200, min: 20, max: 8000, tilt: 45 },
      presets: { top: { tilt: 90 }, angled: { tilt: 38 } },           // whole-map views (reference: from above / angled)
      fitMargin: 0.9,                                                 // a fitted map keeps its corners inside this share of the screen
      engageDefault: 'C',
      engage: {                                                       // engagement camera variants (reference ENG_VARS): pitch, yaw in degrees, focus bias towards the target
        A: { name: 'Tactical top', pitch: 60, yaw: 90, bias: 0.5 }, B: { name: 'Cinematic side', pitch: 18, yaw: 90, bias: 0.5 },
        C: { name: 'Three-quarter (sway)', pitch: 35, yaw: 55, bias: 0.55, sway: 1 }, D: { name: 'Shooter shoulder', pitch: 25, yaw: 0, bias: 0.65 },
        E: { name: 'Impact flank', pitch: 30, yaw: 155, bias: 0.8, dm: 0.7 }
      },
      dragSpeed: 0.005, wheelSensitivity: 0.001, keyZoom: 1.25, slide: 0.8,   // radians per pixel; zoom per wheel unit; zoom per key press; slide speed in distances per second
      padding: 0.15                                                   // how far past the map edge the focus may go, as a share of the map size
    },
    light: { ambient: [0x8a9bb8, 0.65], sun: [0xffffff, 0.9], sunAt: [6, 10, 8] },
    floor: 0x0b111c, border: 0x8caae0,
    // grid off: a border line is drawn, this faint, only while a craft or the camera is this close to it (map units)
    borderOff: { opacity: 0.5, craft: 100, camera: 250 },
    // grids: spacing, colour, opacity, and the camera heights between which the grid fades out completely (null = never)
    grids: [{ step: 1000, color: 0x7896c8, opacity: 0.4, fade: null }, { step: 100, color: 0x7896c8, opacity: 0.2, fade: [2500, 6000] }, { step: 10, color: 0x7896c8, opacity: 0.12, fade: [150, 700] }],
    // light line sweeping head to tail over every hull (reference HL; minPx / bloomMinPx keep it visible on small craft)
    highlight: { on: true, interval: 12.5, dur: 3.8, width: 0.1, trail: 0.5, strength: 0.75, rim: 1, color: '#ffffff', minPx: 3, bloom: 0.65, bloomSize: 0.5, bloomMinPx: 23, xray: 0.45, xrayLine: 1 },
    // effect scale (reference KCFG, v12): every effect is scaled by ITS OWN distance to the camera: k = clamp((d / ref) ^ power, min, max).
    // Effects (flashes, halos, projectile cores, ribbons, impacts) use ref / power / min / max; particles and smoke use refP / powerP / minP / maxP.
    kappa: { auto: true, fixed: 1, ref: 100, power: 0.7, min: 0.8, max: 6, refP: 41.76, powerP: 0.4425, minP: 2, maxP: 3, minDist: 5 },
    // Smoke look (reference SMOKE_FX), used by every smoke puff: scale = size multiplier of every smoke emitter (puff sizes and distances); speed = movement multiplier of every puff; puffSize = a further multiplier of the puff size alone; opacity = multiplier of every smoke puff's opacity; life = lifetime multiplier; noise = ragged edges and holes that erode with age; rot = random angle and spin (rad/s);
    // warp = flow inside a puff (needs noise); vortex = swirling motion (strength in puff sizes per second); dense = more, smaller puffs; tone = thick parts darker, thin parts
    // lighter; curve = fade-in time (s), fade-out and growth curves.
    smoke: {
      scale: 1.6,
      puffSize: 3.3,
      speed: 0.4,                 // how fast puffs move (drift, rise, swirl); 1 = the projectile's own speeds

      // cap: a particle is drawn at most `max` x its distance to the camera wide (0.25 = about a third of the screen height), and fades
      // out between fadeTo and fadeFrom units from the camera. halfRes: smoke is drawn into a picture `scale` times the screen size.
      cap: { max: 0.25, fadeFrom: 5, fadeTo: 20 },
      halfRes: { on: true, scale: 0.5 },
      opacity: 0.6,
      life: 2,
      noise: { on: true, scale: 8, amount: 1, hard: 0, erode: 0.65, octaves: 2 },
      rot: { on: true, spin: 0.6 },
      warp: { on: true, amount: 0.15, scale: 0.4, flow: 1.95 },
      vortex: { on: true, strength: 0.05, scale: 3.5, speed: 2.6 },
      dense: { on: true, split: 1.5, size: 0.85, opacity: 0.8, scatter: 0.2 },
      tone: { on: true, amount: 0.3, color: '#252728', thin: 0.05 },
      curve: { on: true, fadeIn: 0.01, fade: 0.3, grow: 1.4 }
    },
    // Shield look (reference SH): colour, breathing, the ring reactions (ringNone / ringFull / ringMid / ringPen), flashes, particles, and the radius by craft size.
    shield: {
      on: true, color: "#4da6ff", opacity: 0.075, pulse: 0.325, pulseTime: 10, strong: 2.5, hitDrop: 0.5, recover: 15, wave: 3, waveTime: 1.4, ringNone: 1.1, ringFull: 2.5,
      ringMid: 0.6667, ringPen: 0.75, ringOpacity: 0.5, flashColor: "#3d8bff", flashSize: 1.6, flashTime: 1.7, flashBright: 2.5, ppDrift: 0.3, ppDrag: 0.25,
      rpColor: "#c9fe67", rpCount: 8, rpSize: 2.6, rpLife: 6, rpHalo: 2.3, rpHaloOp: 0.35, rpFlicker: 0.7, rpFlickerAmt: 0.6, pCount: 20, pSize: 1.25, pSpeed: 4,
      pLife: 5.1, pColor: "#5aa8ff", ppColor: "#eeff00", ppLife: 10, pf1Time: 0.77, pf1Curve: 0.9, pf1Offset: -0.1, pf1Disc: 0.6, pf1Color: "#46ff5a", pf1Delay: 0,
      pf1RandDelay: 0.03, pf1RandSize: 0.25, pf1RandTime: 0.2, pf1RandPos: 0.3, pf2Time: 0.5, pf2Curve: 1.5, pf2Offset: 0.6, pf2Disc: 1.25, pf2Color: "#ffffff",
      pf2Delay: 0.08, pf2RandDelay: 0.1, pf2RandSize: 0.55, pf2RandTime: 0.2, pf2RandPos: 0.35, pf3Time: 1.7, pf3Curve: 3.2, pf3Offset: 0.3, pf3Disc: 0.85,
      pf3Color: "#ffff00", pf3Delay: 0.26, pf3RandDelay: 0.22, pf3RandSize: 0.25, pf3RandTime: 0.2, pf3RandPos: 0.2, scaleOn: true, scaleRef: 10, scaleMin: 0.1,
      ppCount: 12, radius: 1.8, ppSize: 0.7
    },
    // Destruction and damage looks, from the reference arena's destruction settings (DSPEC) and Reactor Bloom settings (RSPEC) at their defaults.
    // Visual only: which craft is destroyed, damaged, removed or burning, and when, is decided by the simulation; the zone radii come from the CraftExploded event.
    // Lengths of the reference are for a craft of radius refShip and scale with each craft's own radius.
    destruction: {
      // The blast starts from one base size for every craft (size x refShip = refRadius, as in the reference), whatever its class or model size.
      // explosionScale x the hull's explosionScaling scales every destruction and Reactor Bloom explosion of a craft (fireball, flash, rings, distortion, thrown pieces, the bloom ball
      // and its blue blast) and nothing else: the danger zones (rules.dangerZones, hull dangerZone) are simulation data and stay as they are. 1 = the reference look.
      explosionScale: 1,
      refRadius: 4.88, refShip: 3.05, refSpeed: 2,
      size: 1.6, light: 1, kappaFloor: 2.4,                           // blast radius = max(size x refShip, kappaFloor x kappa at the blast): the floor keeps a blast readable from far away
      lens: [                                                         // distortion spheres: the main one at the centre, two more at random points of the main cuboid (offset x half size)
        { on: true, offset: 0, radius: 1.5, strength: 0.8, time: 1.2, delay: 0 },
        { on: true, offset: 1.5, radius: 1, strength: 1.1, time: 1, delay: 0.1 },
        { on: true, offset: 2, radius: 1.5, strength: 1.5, time: 1.1, delay: 0.2 }
      ],
      rings: [                                                        // 1 faces the screen (off), 2 lies flat on the battle plane
        { on: false, size: 3.6, time: 0.9, delay: 0, width: 0.1, bright: 1.3, color: '#ffe6b8' },
        { on: true, size: 10.1, time: 0.65, delay: 0, width: 0.05, bright: 0.35, color: '#ff9a50' }
      ],
      wreck: { spread: 1.6, heat: 1.7, halo: 2.5, cool: 15, resting: 0.3, extra: 1.2 },
      flyers: { on: true, count: 4, countRand: 6, speed: 1.6, speedRand: 10, stop: 3, stopRand: 5.5, size: 0.03, sizeRand: 7, trail: 3, trailWidth: 0.64 },
      // The real danger zones (radii from the event, not the reference's): a flat ring runs out to each radius so the player can see how far a blast reaches.
      zoneRings: { small: { time: 0.9, width: 0.035, bright: 0.55 }, large: { time: 1.6, width: 0.02, bright: 0.22 }, color: '#ff9a50' },
      // Damage ray (orange, and the blue one of a Reactor Bloom): one size on every hull, in map units at effect scale K = 1. The default is the Bastion's ray.
      damageRay: { entryLength: 8.04, entryWidth: 1.12, exitLength: 19.28, exitWidth: 1.45, entryGlow: 1.61, exitGlow: 1.61 },
      holeGlow: '#ff8a2a', maxDecals: 40, maxHoles: 12, zoneRays: 4
    },
    // Reactor Bloom. The three times (seconds) are the real timing, in the simulation too: bloomTime the craft is still a craft (moves, fires, can be shot at), then
    // the reactor consumes it and it is eliminated; consumeTime its hull turns into a ball of light; chargeTime the ball charges, then explodes. The rest is looks.
    bloom: {
      color: '#7fd8ff', rayFade: 3, start: 0.2, bloomTime: 25, consumeTime: 11, chargeTime: 4,
      glowBright: 2.6, flicker: 0.2, light: 5.8,
      hullGone: 1, ballSize: 1.69, ballGrow: 1.75, haloBright: 1.95, inRate: 120,
      blastRadius: 24, lensRadius: 1.5, lensTime: 2.2, ringRadius: 3.1, blastTime: 8, fadeTime: 12,
      disFade: 5, disEdge: 2.2, disCells: 8, disPieces: 1, disDust: 1, disSpeed: 0.35, disTravel: 4, disGlow: 3.5, disGlowShare: 0.18, disDustColRand: 0.3
    },
    // Environments (looks only; the visibility numbers are rules.environment). Reference ideas: scaling_arena_v12.html asteroid fields and gas clouds.
    //   gas: puffs drift along ONE shared wind (windDir degrees counter-clockwise from +x on the map, windSpeed map units per second), fade in at the upwind edge, fade out
    //        before the far edge and are re-launched upwind. opacity x area intensity. veil = share of puffs drawn above the craft level, in front of the ships.
    environment: {
      gas: { windDir: 40, windSpeed: 6, opacity: 0.2, veil: 0.25, sizeMin: 0.35, sizeMax: 0.6, countMul: 1.6, color: '#8fd9cc' }
    },
    // Asteroid fields, looks only (js/view/asteroids.js).
    //   density = asteroids per square unit of a field whose map gives no count. Heights are asteroid centres above the map plate.
    asteroids: {
      density: 560 / (Math.PI * 380 * 380), h0: -25, h1: 131, bigHigh: 1, iceShare: 0.2, highPct: 2, highMin: 25, highMax: 100, holeCap: 1,
      classes: [{ key: 'S', min: 2, max: 4, share: 50 }, { key: 'M', min: 4, max: 7, share: 30 }, { key: 'L', min: 7, max: 11, share: 15 }, { key: 'X', min: 11, max: 16, share: 5 }],
      // ambInt is all the light a rock face turned away from the sun gets. The map is black (no floor unless the map grid is on), so it must show on black.
      light: { sunColor: '#e5f6ff', sunInt: 3, azimuth: 150, elevation: 8, ambColor: '#5685d2', ambInt: 0.6 },
      // Seen from the unlit side (both can be turned off in Settings). rim: light along rock edges, width in map units, minPx = least width in pixels,
      // inner = brightness of inner edges as a share of the outline. fill: weak light on rock faces from opposite the sun.
      // Edge opacity and fade, halo opacity and size are player settings (core/settings.js).
      rim: { color: '#334d75', width: 0.22, minPx: 1.6, inner: 0.3 }, fill: { color: '#5973a6' }, halo: { color: '#4061a6' },
      rock: { colorA: '#787e82', colorB: '#383d42', bright: 0.5, roughness: 0.3 },
      ice: { bright: 0.7, glow: 0.16, reflect: 1 },
      heat: { glow: '#ff6a10', flash: '#ffd84a', haloLo: '#b01204', haloHi: '#ff2a0a', shot: { peak: 1.6, rise: 0.12, fade: 40 }, blast: { peak: 1.8, rise: 0.4, fade: 40 } },
      push: { speedMul: 7.5, maxMul: 10, delay: 3, rate: 0.35, minSpd: 0.3, side: 40, climb: 35 },
      blast: { speed: 0.4, edge: 0.3, time: 15 },
      // Ice rocks ignore asteroidImpact: every hit breaks them up, by the impact of the weapon that hit. From impact[0] (and below) to impact[1] (and above), linearly:
      // count[0]..count[1] pieces up to countMax..countMax, all within cone[0] to cone[1] degrees of the shot's line, pushed by force[0] to force[1] (+- forceRand).
      // `volume` x the broken rock's volume in all, from volume[0] at volumeAt[0] pieces or fewer to volume[1] at volumeAt[1]. The pieces fade from `fade` s after
      // the hit and are removed at `gone` s. Trails go from `hot` to `tail`; the halos are white (strength `halo`); `glow` = how much the pieces themselves shine.
      iceBreak: { impact: [100, 3500], count: [3, 9], countMax: 30, cone: [38, 4], force: [70, 400], forceRand: 0.3, volume: [1.5, 2.5], volumeAt: [10, 30],
        fade: 45, gone: 50, hot: '#f2feff', tail: '#8fe6ff', halo: 0.6, glow: 0.35 },
      // Fragmentation (a rock's, by the projectile's asteroidImpact): min..max pieces, their sizes 1 +- sizeRand apart, `volume` x the broken rock's volume in all;
      // they stop after `stop` s, cool from white to the plain rock in `cool` s and tumble at spin[0]..spin[1] rad/s. pushTime: a Force Wave's push, s.
      fragments: { min: 3, max: 8, sizeRand: 0.65, volume: 1.5, stop: 3, cool: 45, white: 3.5, drift: 45, driftSpeed: 0.05, spin: [0.6, 2.5], pushTime: 2 }
    },
    beacon: 0.035, labelScale: [0.2, 0.03],                           // ring size and label size, as a share of the screen height
    axisLabels: 1000
  };

  // Deployment (spec 3.5). Positions move in these steps (map units); the placeholder fleet is used when STS.ai is not loaded.
  const deploy = {
    nudgeSteps: [1, 10, 50, 100], defaultStep: 10,
    previewHulls: ['firefly', 'firefly', 'raptor'],   // battlefield preview: the sample fleet repeats this list
    aiPlaceholder: {
      maxCount: 5,                                                   // the placeholder fleet is cut short when the budget runs out
      craft: [
        { hull: 'firefly', equipment: ['c1_cannon', 'c1_shield'] },
        { hull: 'raptor', equipment: ['c1_cannon', 'c1_shield'] },
        { hull: 'firefly', equipment: ['c1_cannon', 'c1_shield'] },
        { hull: 'firefly', equipment: ['c1_cannon', 'c1_shield'] },
        { hull: 'firefly', equipment: ['c1_cannon', 'c1_shield'] }
      ]
    },
    // The AI opponent (js/sim/ai.js). Behaviour of the fleet builder and the auto-deployment; not game balance (prices and stats live in hulls / weapons / shields).
    ai: {
      idPrefix: 'ai',                                                // craft ids "ai1", "ai2", ...
      hullWeights: { firefly: 1, raptor: 1, bastion: 1, stegadon: 1 },                          // relative chance of each hull for the next craft (a hull missing here counts 1)
      countShare: [0.3, 1],                                          // the fleet aims at this share of the most craft the budget could pay for (lowest, highest)
      shieldChance: 0.7,                                             // chance a new craft takes a shield after its first weapon
      extraWeaponChance: 0.6,                                        // chance that each slot still free takes another weapon
      spendTarget: 0.9,                                              // share of the budget the AI tries to spend (equipment is added to its craft, then more craft are bought)
      deployJitter: 0.25,                                            // how far a craft may leave its grid point in the deployment zone, as a share of the grid spacing
      // roles: the most expensive craft and extraRoleShare of the fleet more draw a role by weight; the others get restRole
      roleWeights: { frontline: 3, skirmisher: 2, scout: 1, combatDetachment: 1, combatScreening: 1, supplyGenerator: 0.5, supplyDelivery: 0.5 },
      extraRoleShare: 1 / 3,
      restRole: 'frontline'
    }
  };

  // how long a part takes to switch (spec 8.11); reactors, batteries and sockets cannot be switched
  for (const e of [weapons, shields, devices].flatMap(Object.values)) Object.assign(e, { powerOnTime: 10, powerOffTime: 8 });
  const equipment = Object.assign({}, weapons, shields, modules, devices, sockets);   // one lookup by id

  // Loadouts of the energy budget sheet (tools/balance.js budget). Reporting only, not game balance.
  const sheetLoadouts = [
    { hull: 'firefly', equipment: ['c1_cannon', 'c1_shield'] },
    { hull: 'firefly', equipment: ['c1_cannon', 'c1_shield', 'c1_reactor', 'c1_battery'] },
    { hull: 'firefly', equipment: ['c1_cannon', 'c1_cannon', 'c1_shield', 'c1_reactor', 'c1_battery'] },
    { hull: 'firefly', equipment: ['c2_medium_cannon', 'c1_shield', 'c1_reactor', 'c1_battery'] },
    { hull: 'raptor', equipment: ['c1_cannon', 'c1_cannon', 'c1_cannon', 'c1_cannon', 'c1_shield', 'c1_reactor', 'c1_battery'] },
    { hull: 'raptor', equipment: ['c2_medium_cannon', 'c2_reactor', 'c1_battery'] },
    { hull: 'raptor', equipment: ['c2_large_cannon', 'c2_battery', 'c1_reactor', 'c1_battery'] },
    { hull: 'bastion', equipment: ['c1_cannon', 'c1_cannon', 'c1_shield', 'c1_shield', 'c1_reactor', 'c1_reactor', 'c1_battery', 'c1_battery'] },
    { hull: 'bastion', equipment: ['c2_small_cannon', 'c2_small_cannon', 'c2_small_cannon', 'c2_small_cannon', 'c2_reactor', 'c2_battery', 'c1_reactor'] },
    { hull: 'bastion', equipment: ['c2_large_cannon', 'c2_large_cannon', 'c2_reactor', 'c2_battery'] }
  ];

  // the simulation's bloom timing: consumed after bloomTime, exploding when all three phases are over (balance.js runs this again for a balance file)
  STS.bloomRule = b => ({ fuse: b.bloomTime + b.consumeTime + b.chargeTime, active: b.bloomTime });
  rules.reactorBloom = STS.bloomRule(view.bloom);
  STS.data = freeze({ sheetLoadouts, hulls, weapons, shields, modules, devices, sockets, socketEffects, equipment, rules, opponents, teamColors, teamShades, view, deploy });
})(typeof globalThis !== 'undefined' ? globalThis : window);
