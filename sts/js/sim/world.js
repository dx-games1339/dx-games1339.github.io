/* Simulation core: the world state, the event bus, one fixed step, and direct movement with acceleration (spec 9.2).
   Pure: no DOM, no three.js, no Math.random, no Date. All randomness comes from world.rng (a seeded stream, STS.mapdef.rng).
   The view only listens to events and reads state; it never decides outcomes (spec 8.1).
   Coordinates: map units, origin bottom-left, y up; heading in radians counter-clockwise from +x. */
(function (root) {
  'use strict';
  const STS = root.STS = root.STS || {};
  const sim = STS.sim = STS.sim || {};
  const EPS = 1e-9;                                   // arrival tolerance, map units

  /** Every event type, in one place. ShotFired, ShieldHit, ComponentHit and so on. */
  const events = Object.freeze({
    WorldCreated: 'WorldCreated',                     // { seed, crafts }
    MoveOrdered: 'MoveOrdered',                       // { craftId, x, y }
    DestinationReached: 'DestinationReached',         // { craftId, x, y }
    MoveCancelled: 'MoveCancelled',                   // { craftId, reason: 'immobilized' | 'jump' | 'idle' | 'stored' }
    ConditionChanged: 'ConditionChanged',             // { craftId, from, to }
    AimStarted: 'AimStarted',                         // { shooterId, weaponId, targetId, aimTime }
    ChargeStarted: 'ChargeStarted',                   // { shooterId, weaponId, weaponType, targetId, chargeTime }: a weapon with a charge time starts to charge
    ChargeCancelled: 'ChargeCancelled',               // { shooterId, weaponId, weaponType, targetId, reason }: a charge ended without a shot (weapons.js cancelCharge)
    ShotFired: 'ShotFired',                           // { projectileId, shooterId, weaponId, weaponType, targetId, hit, chance, visibility, dist, from, to, arrivesAt }
    ProjectileArrived: 'ProjectileArrived',           // { projectileId, shooterId, weaponId, targetId, hit, x, y, targetAlive }
    TargetLost: 'TargetLost',                         // { shooterId, weaponId, targetId }: the target was destroyed
    ShieldHit: 'ShieldHit',                           // { projectileId, shooterId, targetId, weaponType, result, chance, loss, integrity, max, depleted }
    ComponentHit: 'ComponentHit',                     // { projectileId, targetId, shooterId, weaponId, component ('hull'|'reactor'), roll, total, chance, outcome ('damaged'|'disabled'|'destroyed'|'reactor_bloom'|null), chances|null, targetCondition }  (outcome null: craft already in Reactor Bloom, visual only)
    CraftOffline: 'CraftOffline',                     // { craftId, until }: it could not pay its upkeep (energy.js); until = the tick it comes back
    CraftOnline: 'CraftOnline',                       // { craftId }
    CraftStored: 'CraftStored',                       // { craftId, carrierId, hangarId }: a craft was taken into a hangar (hangar.js)
    CraftReleased: 'CraftReleased',                   // { craftId, carrierId, hangarId, x, y }: a craft left a hangar
    PowerPresetStarted: 'PowerPresetStarted',         // { craftId, preset (0-based), ids, endTick }
    PowerSwitchStarted: 'PowerSwitchStarted',         // { craftId, mode ('on'|'off'), ids, endTick }
    PowerSwitched: 'PowerSwitched',                   // { craftId, mode, ids }
    ConverterBeamStarted: 'ConverterBeamStarted',     // { craftId, converterId, targetId }
    ActionSet: 'ActionSet',                           // { craftId, uid, actionType, slot }
    ActionEnded: 'ActionEnded',                       // { craftId, uid, actionType, slot, reason ('completed'|'cancelled'|'replaced') }
    RoleChanged: 'RoleChanged',                       // { craftId, from, to, byId (null: the player) }
    MindDecided: 'MindDecided',                       // { craftId, goalId, taskId } (null when nothing was chosen)
    TaskPlaced: 'TaskPlaced',                         // { craftId, taskId, uid, component }
    TaskEnded: 'TaskEnded',                           // { craftId, taskId, uid, component, reason: 'deadline' | 'completed' | 'cancelled' | 'replaced' | 'roleChanged' }
    MarkerPlaced: 'MarkerPlaced',                     // { markerId, markerType, craftId, team, x, y, range }; a marker on a craft has no x, y
    MarkerModified: 'MarkerModified',                 // { markerId, markerType, craftId, team }
    MarkerExpired: 'MarkerExpired',                   // { markerId, markerType, team }
    ConverterHalted: 'ConverterHalted',               // { craftId, converterId, targetId, reason ('full'|'outOfRange') }
    HarmedInBloom: 'HarmedInBloom',                   // { craftId, harm ('damaged'|'disabled') }: a craft in Reactor Bloom lost systems to a hull hit
    CraftExploded: 'CraftExploded',                   // { craftId, kind ('explosion'|'bloom'), x, y, smallRadius, largeRadius, damaged: [craftId], removed: [craftId], affected: [craftId] }
    TasksSelected: 'TasksSelected',                   // { craftId, targets: [targetId|null per weapon], move: { how ('direct'|'jump'), x, y }|null }
    JumpStarted: 'JumpStarted',                       // { craftId, from, to, dist, prepTime, flightAt }: the craft stops, drops its targets and idles
    JumpFlightStarted: 'JumpFlightStarted',           // { craftId, from, to }: preparation over, the craft starts to move at jump speed
    JumpEnded: 'JumpEnded',                           // { craftId, x, y, cancelled }: landed (cancelled: a Damaged, Disabled or destroyed craft stopped where it was)
    ProjectileRedirected: 'ProjectileRedirected'      // { projectileId, targetId, from, to, arrivesAt }: a shot in flight at a craft that started to jump, or was taken aboard, becomes a huge miss
  });
  const eventTypes = new Set(Object.values(events));
  /** Condition order: a craft only ever gets worse (spec 8.10.5): intact < damaged < disabled < bloom < destroyed. A Disabled craft can go into bloom, never back. */
  const CONDITION_RANK = Object.freeze({ intact: 0, damaged: 1, disabled: 2, bloom: 3, destroyed: 4 });

  /** Event bus. emit() calls the listeners at once and also appends to a queue; drain() hands the queue to the view and empties it. */
  function createEventBus(world) {
    const listeners = new Map();
    let queue = [];
    return {
      emit(type, data) {
        if (!eventTypes.has(type)) throw new Error('Unknown event type: ' + type);
        const ev = Object.assign({ type, tick: world.tick, time: world.time }, data);
        queue.push(ev);
        for (const fn of listeners.get(type) || []) fn(ev);
        return ev;
      },
      /** Returns an unsubscribe function. */
      on(type, fn) {
        if (!eventTypes.has(type)) throw new Error('Unknown event type: ' + type);
        if (!listeners.has(type)) listeners.set(type, []);
        listeners.get(type).push(fn);
        return () => { const l = listeners.get(type), i = l.indexOf(fn); if (i >= 0) l.splice(i, 1); };
      },
      drain() { const q = queue; queue = []; return q; },
      get pending() { return queue.length; }
    };
  }

  function makeCraft(src, world) {
    const hull = src.hullDef || STS.data.hulls[src.hull], eq = (src.equipment || []).map(id => STS.data.equipment[id]);
    const shieldDefs = eq.filter(e => e && e.type === 'shield'), pool = STS.rules.stackShields(shieldDefs);
    const power = STS.rules.energyStats(hull, src.equipment, src.placement);
    const socks = STS.rules.placeSlots(hull, src.equipment || [], src.placement).socks.filter((s, i) => eq[i] && eq[i].type === 'weapon');
    // the scenario's weapon groups, in the order of the weapons; without them no weapon carries a number
    const groups = src.weaponGroups && STS.rules.weaponGroups(src.equipment, src.weaponGroups).filter(n => n);
    const craft = {
      id: src.id, craftId: src.craftId, owner: src.owner, team: src.team, ...STS.fleet.craftValuesOf(src.config), placeholder: !!src.placeholder,
      hull: src.hull, hullDef: hull, integrity: hull.integrity,
      equipment: (src.equipment || []).slice(),       // every installed part, also those with no state of their own (reactors, batteries)
      ...(src.placement ? { placement: src.placement.slice() } : {}),
      baseVisibility: hull.visibility,
      x: src.x, y: src.y, heading: src.heading, prevX: src.x, prevY: src.y,
      speed: 0, vx: 0, vy: 0,
      maxSpeed: STS.rules.directSpeed(hull),
      accel: STS.data.rules.movement.accel,
      dest: null,                                    // { x, y } or null
      condition: 'intact',
      energy: power.energyMax, energyMax: power.energyMax, generation: power.generation,   // energy.js
      offlineUntil: 0, wasOffline: false,             // offline while world.tick < offlineUntil
      partsOff: [],                                   // ids of switched-off parts (energy.js)
      power: null,                                    // the running power switch { mode, ids, endTick }
      powerPresets: STS.rules.readPresets(src.equipment || [], src.powerPresets) || Array(STS.data.rules.energy.presetCount).fill(null),
      presetRun: null,                                // a power preset being applied { uid, preset, endTick, parts: [{ id, mode, endTick }] }
      shieldIds: shieldDefs.map(d => d.id),          // installed shields; part ids '<craft id>-s<index>'
      shield: shieldDefs.length ? STS.rules.newShieldState({ integrity: pool.max }) : null,   // their one pool
      weapons: eq.filter(e => e && e.type === 'weapon').map((e, i) => ({
        id: src.id + '-w' + i, type: e.id, ...(socks[i] ? { socket: socks[i] } : {}), state: 'idle', target: null, aimRemaining: 0, aimTotal: 0, cooldown: 0, chargeRemaining: 0, aimed: false, holdRange: null, minChance: null, ...(groups ? { group: groups[i] } : {})
      })),
      status: { shots: [], hits: [], tags: [] },                // what evaluations may remember about the craft; shots: who fired at it, with what (weapons.js recordShot); tags: role tags (mind/state.js)
      converters: eq.filter(e => e && e.kind === 'converter').map((e, i) => ({ id: src.id + '-cv' + i, type: e.id, state: 'idle', target: null, aimRemaining: 0, halted: null })),
      hangars: eq.filter(e => e && e.kind === 'hangar').map((e, i) => ({   // hangar.js; docs/HANGAR-PLAN.md
        id: src.id + '-h' + i, type: e.id, mode: null, targets: [], points: {}, at: null, cycleLeft: 0, state: 'idle', stored: []
      })),
      aboard: null,                                   // { carrierId, hangarId } while in a hangar (the craft is then in world.aboard)
      exposure: null,                                 // { amount, at }: extra visibility points and when the last were gained (8.8.2)
      composition: STS.rules.buildComposition(hull),  // the parts a hit can land on (8.10.8): hull first, then the reactor
      radius: (src.hullDef ? STS.shipModel.fromBlocks(hull.model.blocks, hull.model.cls) : STS.shipModel.shipSpec(src.hull)).radius, // model radius: a danger zone that touches the craft reaches it (8.10.9)
      removed: false,                                 // true once a Reactor Bloom's small zone has removed the craft (it is also 'destroyed')
      // Which systems work. Set only by setCondition; everything that asks "can this craft move / fire / deflect" reads these flags, not the condition name.
      systems: { engines: true, weapons: true, shield: true },
      lastHitTick: null,                             // tick of the last hit that reached the craft (shield regeneration waits 30 s after it)
      harm: null,                                    // 'damaged' | 'disabled' | null: what a craft in Reactor Bloom has also suffered (its condition stays 'bloom')
      bloom: null,                                   // { startedTick, consumeTick, explodesTick, startedAt, consumesAt, explodesAt, consumed, exploded } from a Reactor Bloom's start until its explosion
      bloomEndsAt: null,                             // simulated time at which the countdown ends (= bloom.explodesAt)
      blast: [],                                     // marks left by nearby explosions: { at, visUntil, aimUntil }
      config: Object.assign({}, src.config),
      actions: [],                                    // persistent orders (actions.js), one per slot
      think: null,                                   // { offsetTicks, nextTick } (only in a world created with { autonomy: true })
      task: null,                                    // what the craft chose at its last thinking cycle
      jump: null                                     // { phase ('prep'|'flight'), from, to, dist, speed, startedTick, flightTick, ... } while jumping
    };
    STS.sim.startInPresetOne(craft);
    return craft;
  }

  /** Build the world from STS.state.battle. Crafts keep the battle's order everywhere (this is what makes runs reproducible). */
  function createWorld(battle, seed, opts) {
    if (battle.roles) {                                // the added roles the battle carries (role-library.js)
      const carried = STS.mind.library.include(battle.roles);
      if (!carried.ok) throw new Error(carried.error);
    }
    const world = {
      seed, tick: 0, time: 0, dt: STS.data.rules.sim.tick,
      mapId: battle.mapId, map: battle.map || null, width: battle.width, height: battle.height, diagonal: battle.diagonal,
      players: battle.players.map(p => Object.assign({}, p)),
      crafts: [], byId: new Map(),                    // crafts: those on the map, in battle order; byId: every craft
      aboard: [],                                     // craft in a hangar, in battle order (hangar.js)
      projectiles: [], projectileCount: 0,
      markers: [], markerSeq: 0,                      // team markers (mind/markers.js)
      shotLog: [],                                    // recent shots (weapons.js), DECISIONS D15
      actionSeq: 0,                                   // last action uid (actions.js)
      rng: STS.mapdef.rng(seed),
      events: null,
      autonomy: !!(opts && opts.autonomy),            // craft think for themselves (thinking cycles; what they decide comes from mind/run.js)
    };
    world.random = () => world.rng();
    world.events = createEventBus(world);
    /** Crafts that are not destroyed; of one team when given (win detection). */
    world.alive = team => world.crafts.filter(c => c.condition !== 'destroyed' && (team === undefined || c.team === team));
    for (const src of battle.crafts) { const c = makeCraft(src, world); c.order = world.crafts.length; world.crafts.push(c); world.byId.set(c.id, c); }
    if (STS.mind && STS.mind.assignRoleTags) for (const c of world.crafts) STS.mind.assignRoleTags(c, c.config.role || 'scout');
    if (world.autonomy) for (const c of world.crafts) sim.initBehaviour(world, c);   // one draw per craft, in battle order: the offset of its thinking cycle
    if (world.autonomy && STS.mind && STS.mind.initCraft) for (const c of world.crafts) STS.mind.initCraft(world, c, c.config.role || 'scout');
    world.events.emit('WorldCreated', { seed, crafts: world.crafts.length });
    return world;
  }

  const insideMap = (world, x, y) => Number.isFinite(x) && Number.isFinite(y) && x >= 0 && x <= world.width && y >= 0 && y <= world.height;

  /** Give a craft a destination. Returns { ok, reason? }; invalid orders change nothing.
      The heading does not change here: the craft turns while it flies (moveCraft). If it was already moving, it keeps its speed only up to
      what lets it stop within the straight distance to the new destination. */
  function orderMove(world, craftId, x, y) {
    const c = world.byId.get(craftId);
    if (!c) return { ok: false, reason: 'unknown craft' };
    if (c.aboard) return { ok: false, reason: 'it is aboard' };
    if (world.tick < c.offlineUntil) return { ok: false, reason: 'offline' };
    if (c.jump) return { ok: false, reason: 'it is jumping' };
    if (!c.systems.engines) return { ok: false, reason: 'its engines are off (craft is ' + c.condition + ')' };
    if (!insideMap(world, x, y)) return { ok: false, reason: 'destination is outside the map' };
    const dx = x - c.x, dy = y - c.y, d = Math.hypot(dx, dy);
    c.dest = { x, y };
    c.speed = d > EPS ? Math.min(c.speed, Math.sqrt(2 * c.accel * d)) : 0;
    c.vx = c.speed * Math.cos(c.heading); c.vy = c.speed * Math.sin(c.heading);
    world.events.emit('MoveOrdered', { craftId, x, y });
    return { ok: true };
  }

  /** The one way a condition changes. A craft only gets worse (intact, damaged, disabled, bloom, destroyed). Returns true when the condition changed.
      What it does to the systems (spec 8.10.5):
        damaged    engines and weapons off (the shield keeps working); the craft stops, forgets its destination and its targets
        disabled   engines, weapons and shield off, likewise stops and disarms
        bloom      NO system changes: no disarm, no stop, the destination stays; it only starts the 40 s countdown. After rules.reactorBloom.active (25 s) damage.js stepBloom
                   consumes the craft (setCondition destroyed, cause 'consumed'); the ball explodes when the 40 s are over
        destroyed  everything off, stops, disarms (a craft destroyed in mid-flight, also a craft the reactor consumes, loses its destination)
      A craft that was already Damaged or Disabled keeps its systems off when it goes into bloom: bloom gives nothing back. */
  function setCondition(world, craftId, condition, extra) {
    const c = world.byId.get(craftId);
    if (!c || !(condition in CONDITION_RANK) || CONDITION_RANK[condition] <= CONDITION_RANK[c.condition]) return false;
    const from = c.condition;
    if (condition === 'bloom' && (from === 'damaged' || from === 'disabled')) c.harm = from;
    c.condition = condition;
    // a destroyed craft has no bloom: a running countdown ends without an explosion. Only the reactor consuming the craft leaves it running (the ball).
    if (condition === 'destroyed' && !(extra && extra.cause === 'consumed')) { c.bloom = null; c.bloomEndsAt = null; }
    world.events.emit('ConditionChanged', Object.assign({ craftId, from, to: condition }, extra || null, world.shotId ? { shot: world.shotId } : null));   // extra: { cause: 'consumed' } for a craft the reactor has consumed
    if (condition === 'bloom') {                                               // the countdown is counted in whole ticks: exactly rules.reactorBloom.fuse seconds
      const ticks = Math.round(STS.data.rules.reactorBloom.fuse / world.dt);
      const act = Math.min(ticks, Math.round(STS.data.rules.reactorBloom.active / world.dt));     // the craft is consumed this many ticks after the hit
      c.bloom = { startedTick: world.tick, consumeTick: world.tick + act, explodesTick: world.tick + ticks, startedAt: world.time, consumesAt: (world.tick + act) * world.dt, explodesAt: (world.tick + ticks) * world.dt, consumed: false, exploded: false };
      c.bloomEndsAt = c.bloom.explodesAt;
      return true;                                                             // nothing else changes: the craft keeps flying, firing and deflecting until it is consumed
    }
    immobilise(world, c, condition);
    return true;
  }

  /** A hull hit on a craft in Reactor Bloom: it can still be Damaged or Disabled. The condition stays 'bloom' and the countdown is not touched;
      the systems go as for that condition. It only gets worse. Returns true when something changed. */
  function harmInBloom(world, craftId, harm) {
    const c = world.byId.get(craftId);
    if (!c || c.condition !== 'bloom' || (harm !== 'damaged' && harm !== 'disabled') || CONDITION_RANK[harm] <= CONDITION_RANK[c.harm || 'intact']) return false;
    c.harm = harm;
    world.events.emit('HarmedInBloom', { craftId, harm });
    immobilise(world, c, harm);
    return true;
  }

  function immobilise(world, c, level) {
    const craftId = c.id;
    if (level === 'disabled' || level === 'destroyed') c.systems.shield = false;
    c.systems.engines = false; c.systems.weapons = false;                      // damaged, disabled, destroyed
    if (c.dest) { c.dest = null; world.events.emit('MoveCancelled', { craftId, reason: 'immobilized' }); }
    c.speed = 0; c.vx = 0; c.vy = 0;
    sim.disarm(world, c, 'disarmed');
    sim.breakHangars(world, c);                                                // hangar.js: orders end; a destroyed craft's cargo goes with it
    sim.cancelJump(world, c);                                                  // a craft that gets worse in the middle of a jump stops where it is
    return true;
  }

  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

  /** One tick of direct movement for one craft (spec 9.2).
      The craft flies along its heading and turns towards the destination at its hull's turn rate. It turns only while it moves. While the
      destination is off the nose, the craft slows to turnSpeedFrac of its speed, and further where needed so that the turning circle still reaches it (otherwise the craft could circle it for ever).
      Speed follows a constant acceleration up to the direct speed and brakes in time to stop exactly on the destination:
      the new speed is the highest one that still leaves enough distance to stop after this tick's move. */
  function moveCraft(world, c) {
    c.prevX = c.x; c.prevY = c.y;
    if (world.tick < c.offlineUntil) { c.speed = 0; c.vx = 0; c.vy = 0; return; }   // offline: stands still, keeps its destination (D14)
    if (c.jump) return sim.stepJump(world, c);        // a jumping craft idles, then flies straight at jump speed (jump.js)
    if (!c.dest || !c.systems.engines) return;
    const dx = c.dest.x - c.x, dy = c.dest.y - c.y, d = Math.hypot(dx, dy);
    const a = c.accel, dt = world.dt, v = c.speed;
    if (d <= EPS) return arrive(world, c);
    // largest end-of-tick speed vn with vn^2 / (2a) + (v + vn) dt / 2 <= d: the craft can still stop after moving
    const brake = (-a * dt + Math.sqrt(Math.max(0, a * a * dt * dt - 4 * a * dt * v + 8 * a * d))) / 2;
    const bearing = Math.atan2(dy, dx), off = Math.atan2(Math.sin(bearing - c.heading), Math.cos(bearing - c.heading));
    const rate = STS.rules.turnRate(c.hullDef);
    // the arc that leaves along the heading and passes through the destination has radius d / (2 sin off); at speed v the radius flown is v / rate
    const turnLimit = off === 0 ? Infinity : rate * d / (2 * Math.sin(Math.min(Math.abs(off), Math.PI / 2)));
    const turn = clamp(off, -rate * dt, rate * dt), facing = turn === off;   // facing: on a straight line to the destination this tick
    const top = facing ? c.maxSpeed : c.maxSpeed * STS.data.rules.movement.turnSpeedFrac;
    const vn = Math.max(0, v - a * dt, Math.min(top, v + a * dt, brake, turnLimit));
    const s = (v + vn) * dt / 2;                      // exact distance for a constant acceleration over the tick
    const h = facing ? bearing : c.heading + turn;
    c.heading = Math.atan2(Math.sin(h), Math.cos(h));
    if (facing && s >= d - EPS) return arrive(world, c);
    const ux = facing ? dx / d : Math.cos(c.heading), uy = facing ? dy / d : Math.sin(c.heading);
    c.x = clamp(c.x + ux * s, 0, world.width); c.y = clamp(c.y + uy * s, 0, world.height);   // a turn near the edge slides along it
    c.speed = vn; c.vx = vn * ux; c.vy = vn * uy;
  }
  function arrive(world, c) {
    c.x = c.dest.x; c.y = c.dest.y;
    c.speed = 0; c.vx = 0; c.vy = 0;
    const at = c.dest; c.dest = null;
    world.events.emit('DestinationReached', { craftId: c.id, x: at.x, y: at.y });
  }

  /** Craft that touch push each other apart, so they cannot pass through one another. Each takes half of the overlap, at most PUSH_SPEED, with a
      sideways part (the same hand for both) so that two craft meeting head-on slide round each other. A craft in jump flight is left alone. */
  const PUSH_SPEED = 24, PUSH_SIDE = 0.6;             // map units per second (above the fastest hull's speed); sideways share of the push
  function separateCrafts(world) {
    const solid = world.crafts.filter(c => !c.removed && !(c.jump && c.jump.phase === 'flight'));
    const most = PUSH_SPEED * world.dt;
    for (let i = 0; i < solid.length; i++) for (let j = i + 1; j < solid.length; j++) {
      const a = solid[i], b = solid[j], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy), over = a.radius + b.radius - d;
      if (over <= EPS) continue;
      const nx = d > EPS ? dx / d : 1, ny = d > EPS ? dy / d : 0, s = Math.min(over / 2, most);
      const px = (nx - ny * PUSH_SIDE) * s, py = (ny + nx * PUSH_SIDE) * s;
      a.x = clamp(a.x - px, 0, world.width); a.y = clamp(a.y - py, 0, world.height);
      b.x = clamp(b.x + px, 0, world.width); b.y = clamp(b.y + py, 0, world.height);
    }
  }

  /** Seconds until a moving craft reaches its destination, by flying a copy of it with the same movement rule (turning, braking, time offline).
      null when it is not under way. Only reads: nothing of the world or the craft changes and no random number is drawn. */
  function travelTime(world, craft) {
    if (!craft.dest || !craft.systems.engines || craft.jump || craft.condition === 'destroyed') return null;
    const c = Object.assign({}, craft);
    const sky = { tick: world.tick, dt: world.dt, width: world.width, height: world.height, events: { emit() {} } };
    const limit = 36000;                              // one simulated hour: a destination that is never reached gives null
    for (let n = 1; n <= limit; n++) { sky.tick++; moveCraft(sky, c); if (!c.dest) return n * world.dt; }
    return null;
  }

  // Later systems hook into the tick here instead of editing step(): preSteps(world), craftSteps(world, craft) just before that craft moves, postSteps(world).
  // aboardSteps(world, craft): the craft steps that also run for a craft in a hangar, at any depth (world.aboard holds them all).
  sim.preSteps = []; sim.craftSteps = []; sim.aboardSteps = []; sim.postSteps = [];

  /** Advance exactly one tick. Crafts are processed in battle order, those on the map first, then those aboard.
      A craft aboard only runs its energy, power switching and orders, its cooldowns and its shield; it does not move.
      Order: thinking clock (autonomous worlds only), movement, shield regeneration (state at the start of the tick, so a hit this tick interrupts it), arrivals (shield and hull
      outcomes), Reactor Bloom countdowns (an exploding craft does not fire in its last tick), then weapons. */
  function step(world) {
    world.tick++;
    world.time = world.tick * world.dt;               // from the count, so no rounding drift builds up
    for (const f of sim.preSteps) f(world);
    if (world.autonomy) sim.stepThinkClock(world, sim.think);   // craft whose thinking cycle starts now think (sim.think: mind/run.js)
    for (const c of world.crafts) {
      for (const f of sim.craftSteps) f(world, c);
      moveCraft(world, c);
    }
    for (const c of world.aboard) for (const f of sim.aboardSteps) f(world, c);
    separateCrafts(world);
    sim.stepShields(world);
    sim.stepProjectiles(world);                       // arrivals first, so a shot fired this tick is never processed in the tick it leaves
    sim.stepBloom(world);
    sim.stepWeapons(world);
    for (const f of sim.postSteps) f(world);
  }

  /** Text copy of everything that decides the future (not the RNG, which hides its state), for comparing runs. */
  const snapshot = world => JSON.stringify({ tick: world.tick, time: world.time, crafts: world.crafts, aboard: world.aboard, projectiles: world.projectiles, shotLog: world.shotLog, markers: world.markers });

  sim.events = events;
  sim.conditions = CONDITION_RANK;
  sim.createWorld = createWorld;
  sim.insideMap = insideMap;
  sim.orderMove = orderMove;
  sim.travelTime = travelTime;
  sim.setCondition = setCondition;
  sim.harmInBloom = harmInBloom;
  sim.step = step;
  sim.snapshot = snapshot;
})(typeof globalThis !== 'undefined' ? globalThis : window);
