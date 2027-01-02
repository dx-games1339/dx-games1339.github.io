/* Tests of the energy and decision systems. Test rules: docs/TESTING.md. Loaded after tests.js; run() calls STS.tests.extra. */
(function (root) {
  'use strict';
  const STS = root.STS;
  const node = typeof require === 'function' && typeof module !== 'undefined';

  // Hand-placed craft. spec: { id, team, x, y, hull?, eq?, role?, cfg? }. The role defaults to scout.
  const RADIUS = { scout: 1000, frontline: 1200, skirmisher: 1500, combatDetachment: 1200, supplyGenerator: 2750, supplyDelivery: 2750, combatScreening: 2200 };
  const ED = {
    battle(specs, mapId = 'open_space') {
      const m = STS.data.maps.byId[mapId];
      return { mapId, width: m.width, height: m.height, diagonal: Math.hypot(m.width, m.height), players: [{ id: 'p1', team: 0 }, { id: 'p2', team: 1 }],
        crafts: specs.map((s, i) => ({ id: s.id, craftId: s.id, owner: s.team ? 'p2' : 'p1', team: s.team, hull: s.hull || 'firefly', equipment: s.eq || [],
          config: Object.assign({ role: s.role || 'scout', evaluationRadius: RADIUS[s.role] || RADIUS.scout }, s.cfg), x: s.x, y: s.y, heading: 0 })) };
    },
    world: (specs, opts = {}) => STS.sim.createWorld(ED.battle(specs, opts.map), opts.seed || 1, { autonomy: opts.autonomy !== false }),
    run(world, seconds) {
      const events = [];
      for (let i = Math.round(seconds / world.dt); i > 0; i--) { STS.sim.step(world); events.push(...world.events.drain()); }
      return events;
    },
    ofType: (events, type) => events.filter(e => e.type === type)
  };

  const groups = [];
  /** Groups written before the old hull and parts were retired run on the test fixture; the never-split rule needs its 2-slot weapon. */
  const onLegacy = fn => h => { STS.tests.legacyData(); try { fn(h); } finally { STS.tests.productData(); } };

  groups.push(({ g, t, eq, ED }) => {
    g('ED S01 bootstrap');
    const two = () => ED.world([{ id: 'p1-a', team: 0, x: 500, y: 500 }, { id: 'p2-a', team: 1, x: 3000, y: 500 }]);
    t('ED.world builds a world with 2 craft', () => eq(two().crafts.length, 2));
    t('ED.run advances the tick count and returns the events', () => { const w = two(), ev = ED.run(w, 2); return (w.tick === 20 && Array.isArray(ev)) || w.tick; });
    t('groups registered in STS.tests.extra are run', () => STS.tests.extra.length >= 1);
    if (!node) return;
    const fs = require('fs'), path = require('path'), repo = path.join(__dirname, '..', '..', '..');
    t('every sim and data file that index.html loads is also loaded by tools/load.js', () => {
      const html = fs.readFileSync(path.join(repo, 'sts', 'index.html'), 'utf8'), loader = fs.readFileSync(path.join(repo, 'tools', 'load.js'), 'utf8');
      const miss = [...html.matchAll(/<script src="js\/((?:sim|data)\/[^"]+\.js)"/g)].map(m => m[1]).filter(f => !loader.includes("'" + f + "'"));
      return miss.length === 0 || 'missing: ' + miss.join(', ');
    });
  });

  groups.push(onLegacy(({ g, t, eq, ED }) => {
    g('ED S02 craft without autonomy, think clock and jump');
    const SIM = STS.sim, specs = [{ id: 'p1-a', team: 0, x: 500, y: 500, eq: ['small_cannon'] }, { id: 'p2-a', team: 1, x: 900, y: 500, eq: ['small_cannon'] }];
    const cycle = () => Math.round(STS.data.decisions.craftValues.thinkCycle.def / STS.data.rules.sim.tick);
    t('without autonomy craft do nothing by themselves: no target, no shot, no movement in 60 s', () => {
      const w = ED.world(specs, { autonomy: false }), ev = ED.run(w, 60);
      return (!ED.ofType(ev, 'ShotFired').length && !ED.ofType(ev, 'MoveOrdered').length && w.crafts.every(c => c.weapons[0].target === null) && w.crafts[0].x === 500) || 'a craft acted';
    });
    t('the offset draw is unchanged: one per craft in battle order, first thinking tick 1 + offset', () => {
      const w = ED.world(specs, { seed: 7 }), ref = STS.mapdef.rng(7);
      return (w.crafts.every(c => { const o = Math.floor(ref() * cycle()); return c.think.offsetTicks === o && c.think.nextTick === o + 1; }) && w.random() === ref()) || 'the stream moved';
    });
    t('the clock calls onThink every cycle, skipping a craft that cannot think', () => {
      const w = ED.world(specs), at = []; SIM.setCondition(w, 'p2-a', 'disabled');
      for (w.tick = 1; w.tick <= 3 * cycle(); w.tick++) SIM.stepThinkClock(w, (_, c) => at.push([c.id, w.tick]));
      const first = w.crafts[0].think.offsetTicks + 1;
      return eq(JSON.stringify(at), JSON.stringify([0, 1, 2].map(i => ['p1-a', first + i * cycle()])));
    });
    t('jumps are kept: beginJump flies the craft to its destination', () => {
      const w = ED.world(specs, { autonomy: false }), c = w.crafts[0]; SIM.beginJump(w, c, { x: 1400, y: 500 }, 900);
      const ev = ED.run(w, 60);
      return (ED.ofType(ev, 'JumpEnded').length === 1 && c.x === 1400 && c.jump === null) || c.x;
    });
  }));

  groups.push(onLegacy(({ g, t, eq, ED }) => {
    g('ED S03 craft config is a role');
    const FL = STS.fleet, buy = () => FL.buyHull([], 'firefly', 1000, 'a').crafts;
    t('a new craft has the config { role: scout }', () => eq(JSON.stringify(buy()[0].config), '{"role":"scout"}'));
    t('a role must be a non-empty string', () => [undefined, {}, { role: '' }, { role: 3 }].every(c => !FL.validateConfig(c).ok) && !FL.validateConfig({ role: 'x' }).ok);
    t('setConfig changes the role, ignores other keys and refuses an empty role', () => {
      const cs = buy(), ok = FL.setConfig(cs, 'a', { role: 'scout', other: 1 }), bad = FL.setConfig(cs, 'a', { role: '' });
      return (ok.ok && JSON.stringify(ok.crafts[0].config) === '{"role":"scout"}' && !bad.ok && bad.crafts === cs && cs[0].config.role === 'scout') || 'bad';
    });
    t('the world copies the config to the craft', () => {
      const w = ED.world([{ id: 'p1-a', team: 0, x: 500, y: 500, role: 'skirmisher' }]);
      return (w.crafts[0].config.role === 'skirmisher' && w.crafts[0].orders === undefined) || 'not copied';
    });
    t('parseFleet accepts role= and refuses other settings', () => {
      const a = STS.runner.parseFleet('2 firefly small_cannon role=scout'), b = STS.runner.parseFleet('firefly speed=3');
      return (a.ok && a.roster.every(c => c.config.role === 'scout') && !b.ok && /unknown setting/.test(b.errors.join())) || JSON.stringify([a, b]);
    });
  }));

  groups.push(onLegacy(({ g, t, eq }) => {
    g('ED S04 hulls and slot zones');
    const H = () => STS.data.hulls, E = () => STS.data.equipment, R = STS.rules, FL = STS.fleet;
    const D8 = { firefly: [2, 4, 100, 100, 1000, 16.7, 100, 0, 100, 250], raptor: [4, 5, 200, 200, 1700, 13, 130, 0.15, 150, 300], bastion: [7, 8, 600, 300, 5200, 10, 140, 0.2, 200, 350] };
    for (const [id, row] of Object.entries(D8)) t(id + ' matches the D8 table', () => { const h = H()[id];
      return eq(JSON.stringify([h.slots.exterior, h.slots.interior, h.cost, h.integrity, h.visibility, h.speed, h.energyMax, h.moveUpkeep, h.dangerZone.small, h.dangerZone.large]), JSON.stringify(row)); });
    t('hit-location composition: Raptor 300 / 50, Bastion 500 / 80', () => eq([H().raptor, H().bastion].map(h => h.composition.hull + '/' + h.composition.internals[0].size).join(), '300/50,500/80'));
    t('weapons go in either kind, shields only inside', () => Object.values(E()).filter(e => e.type === 'weapon' || e.type === 'shield').every(e => e.zone === (e.type === 'weapon' ? 'any' : 'interior')));
    const used = (hull, ids) => JSON.stringify(R.placeSlots(hull, ids).used);
    t('weapons fill the exterior first, then the interior', () => eq(used('firefly', ['small_cannon', 'small_cannon', 'medium_cannon']), '{"exterior":2,"interior":2}'));
    t('a 2-slot weapon is never split: 1 free of each kind refuses it', () => {
      const ids = ['small_cannon', 'medium_shield'], r = R.validateCraft({ hull: 'firefly', equipment: ids.concat('medium_cannon', 'medium_cannon') });
      return (!r.ok && /cannot be split/.test(r.errors.join())) || r.errors.join(); });
    t('the order of buying does not matter: a 1-slot weapon moves inside to make room outside', () =>
      eq(JSON.stringify(R.placeSlots('raptor', ['small_cannon', 'medium_cannon', 'medium_cannon']).zones), '["interior","exterior","exterior"]'));
    t('placement agrees with trying every arrangement', () => {
      const ids = ['small_cannon', 'medium_cannon', 'small_shield', 'medium_shield'];
      for (const hull of Object.keys(H())) for (let n = 0; n < 4 ** 7; n += 7) {
        const list = []; for (let x = n; x > 0; x = Math.floor(x / 4)) list.push(ids[x % 4]);
        const cap = H()[hull].slots; let any = false;
        for (let mask = 0; mask < 1 << list.length && !any; mask++) {
          let out = 0, inn = 0, legal = true;
          list.forEach((id, i) => { const e = E()[id]; if (mask >> i & 1) { out += e.slots; if (e.zone !== 'any') legal = false; } else inn += e.slots; });
          any = legal && out <= cap.exterior && inn <= cap.interior;
        }
        if (R.placeSlots(hull, list).fits !== any) return hull + ': ' + list.join();
      }
      return true; });
    t('interior-only equipment over the interior is refused by name', () => {
      const v = R.validateCraft({ hull: 'firefly', equipment: ['medium_shield', 'medium_shield'] });
      return (!v.ok && /4 interior slots but the interior-only equipment needs 6/.test(v.errors.join())) || v.errors.join(); });
    t('canAddEquipment names the free slots of both kinds', () => {
      let cs = FL.buyHull([], 'firefly', 1000, 'a').crafts;
      for (const id of ['small_cannon', 'medium_shield']) cs = FL.addEquipment(cs, 'a', id, 1000).crafts;
      const r = FL.canAddEquipment(FL.addEquipment(cs, 'a', 'medium_cannon', 1000).crafts, 'a', 'medium_cannon', 1000);
      return (!r.ok && /needs 2 slots of one kind: 0 exterior and 0 interior free/.test(r.reason)) || r.reason; });
    t('cost is hull plus listed part costs', () => eq(R.validateCraft({ hull: 'bastion', equipment: ['medium_cannon', 'small_shield'] }).cost, H().bastion.cost + E().medium_cannon.cost + E().small_shield.cost));
    for (const id of Object.keys(D8)) t(id + ' validates with every slot filled', () => {
      const n = H()[id].slots, eqs = Array(n.exterior + n.interior - 3).fill('small_cannon').concat('medium_shield'), v = R.validateCraft({ hull: id, equipment: eqs });
      return (v.ok && v.slots.exterior === n.exterior && v.slots.interior === n.interior) || v.errors.join(); });
    t('the balance file refuses a fraction of a slot and a changed zone', () => {
      const f = JSON.parse(JSON.stringify(STS.balance ? STS.balance.defaults : null)); if (!f) return true;
      f.sections.combat.hulls.raptor.slots.interior = 2.5; f.sections.combat.weapons.c1_cannon.zone = 'interior'; // shape of the zone is locked
      const e = STS.balance.validate(f).errors.join(); return (/whole number/.test(e) && /cannot be changed/.test(e)) || e; });
  }));

  groups.push(onLegacy(({ g, t, eq }) => {
    g('ED S05 slot zones in lobby and AI');
    const FL = STS.fleet, H = () => STS.data.hulls, V = STS.rules.validateCraft;
    t('slotCounts gives used, total and free per zone', () => eq(JSON.stringify(FL.slotCounts({ hull: 'raptor', equipment: ['medium_cannon', 'small_shield'] })),
      '[{"zone":"exterior","used":2,"total":4,"free":2},{"zone":"interior","used":1,"total":5,"free":4}]'));
    const fleets = () => Array.from({ length: 20 }, (_, i) => STS.ai.buildFleet(i + 1, 3000));
    t('AI fleets for 20 seeds validate', () => fleets().every(f => f.length > 0 && STS.rules.validateFleet(f, 3000).ok));
    t('AI fleets for 20 seeds use each hull', () => eq([...new Set(fleets().flat().map(c => c.hull))].sort().join(), Object.keys(H()).sort().join()));
    t('AI loadouts put something in both zones and never overfill one', () => { const cs = fleets().flat();
      return (cs.every(c => V(c).ok) && cs.some(c => V(c).slots.exterior > 0 && V(c).slots.interior > 0)) || 'bad'; });
    t('the preview mix names existing hulls', () => STS.data.deploy.previewHulls.every(id => H()[id]));
  }));

  groups.push(onLegacy(({ g, t, eq, ED }) => {
    g('ED S06 c1/c2 weapons, shields and range accuracy');
    const W = () => STS.data.weapons, S = () => STS.data.shields, R = STS.rules;
    // slots, cost, preferred, maximum, aim, cooldown, impact, preferred visibility, visibility gain, look
    const D9 = {
      c1_cannon: [1, 30, 200, 450, 10, 20, 25, 2000, 100, 'small_cannon'], c1_medium_cannon: [1, 60, 150, 600, 10, 25, 90, 3400, 200, 'medium_cannon'],
      c1_large_cannon: [1, 50, 350, 700, 20, 50, 110, 3400, 350, 'large_cannon'], c2_small_cannon: [1, 60, 150, 350, 3, 10, 100, 3100, 200, 'small_cannon'],
      c2_medium_cannon: [1, 80, 350, 750, 20, 50, 560, 8700, 500, 'medium_cannon'], c2_large_cannon: [1, 250, 500, 1700, 20, 70, 700, 11000, 3500, 'c2_pulse_laser_copy']
    };
    for (const [id, row] of Object.entries(D9)) t(id + ' equals the D9 table', () => { const w = W()[id];
      return eq(JSON.stringify([w.slots, w.cost, w.preferredRange, w.maxRange, w.aimTime, w.cooldown, w.impact, w.preferredVisibility, w.visibilityGain, w.look]), JSON.stringify(row)) === true && w.aimVariation === 0.25; });
    t('the two shields equal the D9 table', () => eq(JSON.stringify(['c1_shield', 'c2_shield'].map(i => [S()[i].slots, S()[i].cost, S()[i].integrity])), '[[2,40,120],[5,300,600]]'));
    for (const id of Object.keys(D9)) t(id + ': 100% at preferred range, 50% halfway, 0 at maximum', () => { const w = W()[id];
      const got = [w.preferredRange, (w.preferredRange + w.maxRange) / 2, w.maxRange].map(d => R.rangeAccuracy(d, w)); return eq(got.join(), '100,50,0'); });
    t('the visibility cap still applies inside the preferred range', () => eq(R.hitChance(100, 1000, W().c1_cannon), 50));
    for (const id of Object.keys(D9)) t(id + ': its shot event maps to a weapon look', () => {
      const w = ED.world([{ id: 'p1-a', team: 0, x: 500, y: 500, eq: [id] }, { id: 'p2-b', team: 1, x: 500 + W()[id].preferredRange, y: 500 }], { autonomy: false });
      Object.assign(w.byId.get('p1-a'), { energy: 2000, energyMax: 2000 });   // the big cannons cost more than a bare Firefly holds
      STS.sim.assignTarget(w, 'p1-a', 0, 'p2-b');
      const shot = ED.ofType(ED.run(w, 40), 'ShotFired')[0];
      if (!shot) return 'no shot';
      const fx = STS.view && STS.view.fxMath; if (!fx) return true;
      const e = fx.effectFor(shot); return (e.weapon === W()[id].look && !!STS.projectiles.get(e.weapon)) || e.weapon; });
  }));

  groups.push(({ g, t, eq, ED }) => {
    g('ED S07 old hull and parts retired');
    const D = () => STS.data, ids = o => Object.keys(o).sort().join();
    const HULLS = 'bastion,firefly,raptor,stegadon';
    const PARTS = 'c1_cannon,c1_large_cannon,c1_medium_cannon,c1_shield,c2_large_cannon,c2_medium_cannon,c2_pulse_laser,c2_shield,c2_small_cannon,c3_chaingun,c3_large_cannon,c3_medium_cannon,c3_shield';
    t('the product data holds exactly the four hulls', () => eq(ids(D().hulls), HULLS));
    t('the product data holds exactly the D9 weapons and shields', () => eq(ids(Object.assign({}, D().weapons, D().shields)), PARTS));
    t('the deploy data names only parts and hulls that exist', () => { const d = D().deploy, hulls = d.aiPlaceholder.craft.map(c => c.hull).concat(d.previewHulls, Object.keys(d.ai.hullWeights));
      const parts = d.aiPlaceholder.craft.flatMap(c => c.equipment);
      return (hulls.every(h => D().hulls[h]) && parts.every(p => D().equipment[p])) || 'unknown id'; });
    t('AI fleets for 20 seeds are legal and use all four hulls', () => { const fs = Array.from({ length: 20 }, (_, i) => STS.ai.buildFleet(i + 1, 3000));
      return (fs.every(f => STS.rules.validateFleet(f, 3000).ok) && [...new Set(fs.flat().map(c => c.hull))].sort().join() === HULLS) || 'bad fleets'; });
    t('the test fixture adds the old ids and takes them away again', () => { STS.tests.legacyData(); const on = !!(D().hulls.mole && D().equipment.small_cannon); STS.tests.productData(); return on && !D().hulls.mole && !D().equipment.small_cannon; });

    g('ED S08 Raptor and Bastion models');
    const SM = STS.shipModel, spec = id => SM.shipSpec(id), gen = id => { const m = STS.data.hulls[id].model; return JSON.stringify(SM.makeSpec(m.formula, m.cls, STS.data.hulls[id].cuboids, m.seed)); };
    const NEW = ['raptor', 'bastion'], HS = ['firefly', 'raptor', 'bastion'];
    const corners = b => [-1, 1].flatMap(x => [-1, 1].flatMap(y => [-1, 1].map(z => [b.c.x + x * b.h.x, b.c.y + y * b.h.y, b.c.z + z * b.h.z])));
    const diag = s => { const p = s.boxes.concat([s.thr]).flatMap(corners); return Math.hypot(...[0, 1, 2].map(i => Math.max(...p.map(q => q[i])) - Math.min(...p.map(q => q[i])))); };
    t('Raptor is a Frigate of 9 cuboids', () => eq([spec('raptor').className, spec('raptor').diameter, spec('raptor').boxes.length].join(), 'Frigate,11.2,9'));
    t('Bastion is a Cruiser of 13 cuboids', () => eq([spec('bastion').className, spec('bastion').diameter, spec('bastion').boxes.length].join(), 'Cruiser,35.36,13'));
    t('Bastion has visibility 5200', () => eq(STS.data.hulls.bastion.visibility, 5200));
    t('the Raptor model is deterministic', () => eq(gen('raptor'), gen('raptor')));
    t('the Bastion model is deterministic', () => eq(gen('bastion'), gen('bastion')));
    t('both models are generated from their own seed, without retries', () => NEW.every(id => spec(id).attempts === 1 && spec(id).seedUsed === STS.data.hulls[id].model.seed) || 'retried');
    t('boxes and thruster fill exactly the class diameter', () => NEW.every(id => Math.abs(diag(spec(id)) - spec(id).diameter) < 1e-6) || 'wrong size');
    t('the three hulls differ and grow in footprint', () => (new Set(HS.map(gen)).size === 3 && spec('firefly').radius < spec('raptor').radius && spec('raptor').radius < spec('bastion').radius) || 'same or wrong order');
    t('the Bastion is a bulky hull, at least 5 units wide and high', () => spec('bastion').width > 5 && spec('bastion').height > 5);

    g('ED S09 energy data');
    // captured before energy data was added; a deliberate change of prices or AI settings changes these
    const D9 = () => STS.data, B = STS.balance, ER = STS.rules;
    const num = (list, keys) => Object.values(list).every(o => keys.every(k => Number.isFinite(o[k]) && o[k] >= 0)) || 'bad ' + keys;
    const near9 = (a, b) => Math.abs(a - b) < 1e-9;
    t('every hull has capacity and move upkeep, and no generation', () => num(D9().hulls, ['energyMax', 'moveUpkeep']) === true && Object.values(D9().hulls).every(h => !('generation' in h)));
    t('every weapon has a shot cost and an upkeep', () => num(D9().weapons, ['shotEnergy', 'energyUpkeep']));
    t('every shield has an upkeep and a recharge cost', () => num(D9().shields, ['energyUpkeep', 'regenEnergy']));
    t('every module has capacity, generation, slots and a cost', () => num(D9().modules, ['energyMax', 'generation', 'slots', 'cost']) === true && Object.values(D9().modules).every(m => m.type === 'module' && m.zone === 'interior'));
    t('the Energy Converter is a device that fits either slot kind', () => { const c = D9().devices.energy_converter; return eq([c.type, c.kind, c.zone].join(), 'device,converter,any') && num(Object.values(D9().devices).filter(d => d.kind === 'converter'), ['transferRate', 'range', 'aimTime', 'slots', 'cost']) === true; });
    t('equipment holds every module and device', () => Object.keys(D9().modules).concat(Object.keys(D9().devices)).every(id => D9().equipment[id] === (D9().modules[id] || D9().devices[id])));
    t('the energy rules are positive numbers', () => ['offlineSeconds', 'presetCount', 'presetSeconds', 'upkeepPeriod', 'shotLogSeconds'].every(k => D9().rules.energy[k] > 0));
    t('modules and devices cost their price and take slots like any part', () => { const ids = ['c1_reactor', 'energy_converter'], v = ER.validateCraft({ hull: 'firefly', equipment: ids });
      return (v.ok && v.cost === D9().hulls.firefly.cost + ids.reduce((s, id) => s + D9().equipment[id].cost, 0) && v.slotsUsed === ids.reduce((s, id) => s + D9().equipment[id].slots, 0)) || JSON.stringify(v); });
    t('interior modules do not spill into exterior slots', () => !ER.validateCraft({ hull: 'firefly', equipment: Array(D9().hulls.firefly.slots.interior + 1).fill('c1_battery') }).ok);
    t('energyStats sums the data for a Firefly with a c1 cannon and shield', () => { const h = D9().hulls.firefly, w = D9().weapons.c1_cannon, s = D9().shields.c1_shield, e = ER.energyStats('firefly', ['c1_cannon', 'c1_shield']);
      return (near9(e.energyMax, h.energyMax) && e.generation === 0 && near9(e.upkeepStill, w.energyUpkeep + s.energyUpkeep) && near9(e.upkeepMoving, w.energyUpkeep + s.energyUpkeep + h.moveUpkeep) && eq(e.shotCosts.join(), String(w.shotEnergy))) || JSON.stringify(e); });
    t('energyStats adds module capacity and generation, shot costs in equipment order', () => { const h = D9().hulls.raptor, r = D9().modules.c1_reactor, b = D9().modules.c1_battery, e = ER.energyStats('raptor', ['c1_medium_cannon', 'c1_reactor', 'c1_cannon', 'c1_battery']);
      return (near9(e.energyMax, h.energyMax + r.energyMax + b.energyMax) && near9(e.generation, r.generation + b.generation) && eq(e.shotCosts.join(), [D9().weapons.c1_medium_cannon.shotEnergy, D9().weapons.c1_cannon.shotEnergy].join())) || JSON.stringify(e); });
    const file = sections => ({ format: B.FORMAT, version: B.VERSION, name: 'x', sections });
    t('the balance file carries modules, devices and energy rules', () => { const c = B.exportFile(D9(), 'x').sections.combat; return !!(c.modules.c1_reactor && c.devices.energy_converter && c.rules.energy && B.validate(B.exportFile(D9(), 'x')).ok); });
    t('changed module and device values are built into equipment', () => { const d = B.build(file({ combat: { modules: { c1_reactor: { generation: 0.5 } }, devices: { energy_converter: { range: 200 } } } }), D9());
      return d.equipment.c1_reactor.generation === 0.5 && d.equipment.energy_converter.range === 200; });
    t('a negative value, an unknown key and a changed kind are refused', () => [{ modules: { c1_reactor: { generation: -1 } } }, { modules: { c1_reactor: { colour: 1 } } }, { devices: { energy_converter: { kind: 'laser' } } }]
      .every(combat => !B.validate(file({ combat })).ok));

    g('ED S10 energy core');
    const EN = STS.sim, H10 = () => STS.data.hulls, W10 = () => STS.data.weapons, S10 = () => STS.data.shields, OFF = () => STS.data.rules.energy.offlineSeconds;
    const near10 = (a, b) => Math.abs(a - b) < 1e-9 || 'got ' + a + ', expected ' + b;
    const solo = (eqp, hull) => { const w = ED.world([{ id: 'p1-a', team: 0, x: 500, y: 500, hull, eq: eqp }], { autonomy: false }); return { w, c: w.crafts[0] }; };
    const BASIC = ['c1_cannon', 'c1_shield', 'c1_reactor'];
    const HUNGRY = Array(4).fill('c2_large_cannon');                                     // a Raptor that uses more than it makes
    const starve = () => { const x = solo(HUNGRY, 'raptor'); x.c.energy = 0.5; return x; };
    t('a craft starts full, online, with its capacity and generation', () => { const { w, c } = solo(BASIC), e = STS.rules.energyStats('firefly', BASIC);
      return eq([c.energy, c.energyMax, c.generation, c.offlineUntil, c.partsOff.length, EN.isOffline(w, c), EN.energyFraction(c)].join(), [e.energyMax, e.energyMax, e.generation, 0, 0, false, 1].join()); });
    t('generation above upkeep keeps a craft full', () => { const { w, c } = solo(BASIC); ED.run(w, 5); return near10(c.energy, c.energyMax); });
    t('one second changes energy by exactly generation minus upkeep', () => { const { w, c } = solo(BASIC); c.energy = 50; ED.run(w, 1);
      return near10(c.energy, 50 + STS.data.modules.c1_reactor.generation - W10().c1_cannon.energyUpkeep - S10().c1_shield.energyUpkeep); });
    t('energy changes only on whole seconds', () => { const { w, c } = solo(BASIC); c.energy = 50; ED.run(w, 0.9); return eq(c.energy, 50); });
    t('moving adds the hull move upkeep', () => { const { w, c } = solo(['c1_cannon'], 'raptor'), still = EN.energyUse(w, c); EN.orderMove(w, c.id, 3000, 500);
      return near10(EN.energyUse(w, c), still + H10().raptor.moveUpkeep); });
    t('a recharging shield costs its recharge energy, from the end of the delay', () => { const { w, c } = solo(['c1_shield']), s = S10().c1_shield, delay = STS.data.rules.shield.regenDelay;
      c.shield = Object.assign({}, c.shield, { integrity: 1 }); c.lastHitTick = 0;
      w.tick = Math.round(delay / w.dt) - 1; const before = EN.energyUse(w, c); w.tick += 2; const after = EN.energyUse(w, c);
      return (near10(before, s.energyUpkeep) === true && near10(after, s.energyUpkeep + s.regenEnergy)) || [before, after].join(); });
    t('a switched-off weapon and shield cost nothing', () => { const { w, c } = solo(BASIC); c.partsOff = [c.weapons[0].id, c.id + '-s0']; return eq(EN.energyUse(w, c), 0); });
    t('a craft that cannot pay goes offline at the next whole second', () => { const { w, c } = starve(), before = ED.run(w, 0.9), ev = ED.run(w, 0.1), off = ED.ofType(ev, 'CraftOffline');
      return (!ED.ofType(before, 'CraftOffline').length && off.length === 1 && off[0].until === w.tick + Math.round(OFF() / w.dt) && EN.isOffline(w, c)) || JSON.stringify(off); });
    t('the unpaid upkeep is skipped and generation is still added', () => { const { w, c } = starve(); c.generation = 0.25; ED.run(w, 1); return near10(c.energy, 0.75); });
    t('it stays offline for exactly the offline time, then comes online once', () => { const { w, c } = starve(); c.generation = 0.25; ED.run(w, 1);
      const early = ED.run(w, OFF() - 0.1), still = EN.isOffline(w, c), back = ED.run(w, 0.1), later = ED.run(w, 2);
      return (still && !ED.ofType(early, 'CraftOnline').length && ED.ofType(back, 'CraftOnline').length === 1 && !EN.isOffline(w, c) && !ED.ofType(later, 'CraftOnline').length) || 'wrong timing'; });
    t('an offline craft stands still, keeps its destination and then flies on', () => { const { w, c } = starve(); EN.orderMove(w, c.id, 3000, 500); ED.run(w, 1); c.generation = 5; const x = c.x;
      ED.run(w, OFF() - 0.1); const held = c.x === x && c.speed === 0 && !!c.dest; ED.run(w, 0.5); return (held && c.x > x) || 'moved or lost its order'; });
    t('an offline craft pays nothing and keeps generating', () => { const { w, c } = starve(); c.generation = 0.25; ED.run(w, 1); const at = c.energy, use = EN.energyUse(w, c); ED.run(w, 10);
      return (use === 0 && near10(c.energy, at + 2.5)) || [use, c.energy].join(); });
    t('going offline during a cooldown loses the aim too', () => { const { w, c } = starve(); Object.assign(c.weapons[0], { state: 'cooldown', cooldown: 5, aimed: true, target: 'x' });
      EN.stepCraftEnergy(Object.assign(w, { tick: Math.round(1 / w.dt) }), c); return eq([c.weapons[0].state, c.weapons[0].aimed, c.weapons[0].target].join(), 'cooldown,false,x'); });
    t('going offline loses the aim and keeps the target', () => { const { w, c } = starve(); Object.assign(c.weapons[0], { state: 'aiming', aimRemaining: 5, target: 'x' });
      EN.stepCraftEnergy(Object.assign(w, { tick: Math.round(1 / w.dt) }), c); return eq([c.weapons[0].state, c.weapons[0].aimRemaining, c.weapons[0].target].join(), 'idle,0,x'); });
    t('energy stays between 0 and the capacity', () => { const { w, c } = solo(HUNGRY, 'raptor'); c.energy = 3;
      for (let i = 0; i < 120; i++) { ED.run(w, 1); if (c.energy < 0 || c.energy > c.energyMax) return 'energy ' + c.energy; }
      c.generation = 1000; ED.run(w, 1); return eq(c.energy, c.energyMax); });
    t('a destroyed craft no longer uses energy', () => { const { w, c } = starve(); EN.setCondition(w, c.id, 'destroyed'); const ev = ED.run(w, 3); return c.energy === 0.5 && !ED.ofType(ev, 'CraftOffline').length; });
    t('the step hooks run in order: before all craft, per craft, after the weapons', () => { const { w } = solo([]), seen = [];
      const hooks = [[EN.preSteps, () => seen.push('pre')], [EN.craftSteps, (wd, c) => seen.push(c.id)], [EN.postSteps, () => seen.push('post')]];
      hooks.forEach(([list, f]) => list.push(f)); try { ED.run(w, w.dt); } finally { hooks.forEach(([list, f]) => list.splice(list.indexOf(f), 1)); }
      return eq(seen.join(), 'pre,p1-a,post'); });
    t('two runs with the same seed are identical', () => { const run = () => { const { w, c } = starve(); EN.orderMove(w, c.id, 900, 500); ED.run(w, 45); return EN.snapshot(w); }; return eq(run(), run()); });

    g('ED S11 energy in combat');
    const C11 = () => STS.data.weapons.c1_cannon;
    const duel = (dist, eqp) => { const w = ED.world([{ id: 'a', team: 0, x: 500, y: 500, eq: ['c1_cannon'] }, { id: 'b', team: 1, x: 500 + (dist || 200), y: 500, eq: eqp }], { autonomy: false });
      return { w, a: w.byId.get('a'), b: w.byId.get('b'), gun: w.byId.get('a').weapons[0] }; };
    const fire = (w, secs) => ED.ofType(ED.run(w, secs), 'ShotFired');
    const aimed = () => C11().aimTime * (1 + C11().aimVariation) + 1;                     // long enough for any first aim
    const offline = (w, c, secs) => { c.offlineUntil = w.tick + Math.round(secs / w.dt); };
    const arrive = (w, target) => EN.resolveArrival(w, { hit: true, targetId: target.id, shooterId: 'a', weaponId: 'a-w0', weaponType: 'c1_cannon', impact: C11().impact, prefRange: C11().preferredRange, dist: 200 });
    t('a shot costs exactly its shot energy', () => { const { w, a } = duel(); EN.assignTarget(w, 'a', 0, 'b'); a.energy = 50; a.generation = C11().energyUpkeep;   // generation cancels the upkeep
     
      const n = fire(w, aimed()).length; return (n === 1 && near10(a.energy, 50 - C11().shotEnergy) === true) || [n, a.energy].join(); });
    t('without the energy the weapon stays ready, then fires at once with no new aim', () => { const { w, a, gun } = duel(); EN.assignTarget(w, 'a', 0, 'b'); a.energy = C11().shotEnergy - 1; a.generation = C11().energyUpkeep;
      const none = fire(w, aimed()).length, held = [gun.state, gun.cooldown].join(); a.energy = C11().shotEnergy + a.minFireEnergy / 100 * a.energyMax; const ev = ED.run(w, w.dt);
      return (none === 0 && held === 'ready,0' && ED.ofType(ev, 'ShotFired').length === 1 && !ED.ofType(ev, 'AimStarted').length) || [none, held].join(); });
    t('shooting alone cannot take a craft offline', () => { const { w, a, gun } = duel(); EN.assignTarget(w, 'a', 0, 'b'); a.energy = 1; a.generation = C11().energyUpkeep;
      const ev = ED.run(w, 60); return (!ED.ofType(ev, 'ShotFired').length && !ED.ofType(ev, 'CraftOffline').length && a.energy === 1) || a.energy; });
    t('an offline craft neither aims nor fires, keeps its target and fires again later', () => { const { w, a, gun } = duel(); EN.assignTarget(w, 'a', 0, 'b'); offline(w, a, 40);
      const ev = ED.run(w, 39), quiet = !ED.ofType(ev, 'ShotFired').length && !ED.ofType(ev, 'AimStarted').length && gun.target === 'b'; return (quiet && fire(w, aimed() + 1).length === 1) || 'wrong'; });
    t('assignTarget and orderMove refuse an offline craft', () => { const { w, a } = duel(); offline(w, a, 10);
      return eq([EN.assignTarget(w, 'a', 0, 'b').reason, EN.orderMove(w, 'a', 900, 900).reason, a.dest].join(), 'offline,offline,'); });
    t('a hit on an offline shielded craft passes the shield and leaves its charge', () => { const { w, b } = duel(200, ['c1_shield']), before = b.shield.integrity; offline(w, b, 10); w.events.drain(); arrive(w, b);
      const ev = w.events.drain(); return (!ED.ofType(ev, 'ShieldHit').length && ED.ofType(ev, 'ComponentHit').length === 1 && b.shield.integrity === before) || JSON.stringify(ev); });
    t('an offline shield does not recharge', () => { const { w, b } = duel(200, ['c1_shield']); b.shield = Object.assign({}, b.shield, { integrity: 10 }); offline(w, b, 10); ED.run(w, 5); const held = b.shield.integrity; ED.run(w, 10);
      return (held === 10 && b.shield.integrity > 10) || [held, b.shield.integrity].join(); });
    t('shield upkeep and recharge energy are taken from the store', () => { const { w, b } = duel(200, ['c1_shield']), s = STS.data.shields.c1_shield; b.energy = 50; ED.run(w, 1); const full = 50 - b.energy;
      b.shield = Object.assign({}, b.shield, { integrity: 10 }); b.energy = 50; ED.run(w, 1); return (near10(full, s.energyUpkeep) === true && near10(50 - b.energy, s.energyUpkeep + s.regenEnergy)) || [full, 50 - b.energy].join(); });
    t('the hold range blocks a shot at 400 with range 300 and allows it at 250', () => [[400, 0], [250, 1]].every(([d, want]) => { const { w } = duel(d); EN.assignTarget(w, 'a', 0, 'b', { range: 300 }); return fire(w, aimed()).length === want; }) || 'wrong');
    t('the hold range never goes past the maximum range', () => { const { w } = duel(C11().maxRange + 10); EN.assignTarget(w, 'a', 0, 'b', { range: 5000 }); return fire(w, aimed()).length === 0; });
    t('a new target, a call without range and clearTarget reset the hold range', () => { const { w, gun } = duel(); const seen = [];
      EN.assignTarget(w, 'a', 0, 'b', { range: 300 }); seen.push(gun.holdRange); EN.assignTarget(w, 'a', 0, 'b'); seen.push(gun.holdRange);
      EN.assignTarget(w, 'a', 0, 'b', { range: 300 }); EN.clearTarget(w, 'a', 0); seen.push(gun.holdRange); return eq(seen.join(), '300,,'); });
    t('the shot log gets one record per shot and drops it after its time', () => { const { w, a } = duel(); EN.assignTarget(w, 'a', 0, 'b');
      for (let i = 0; i < 400 && !w.shotLog.length; i++) ED.run(w, w.dt);
      const r = Object.assign({}, w.shotLog[0]), one = w.shotLog.length; EN.clearTarget(w, 'a', 0); ED.run(w, STS.data.rules.energy.shotLogSeconds); const kept = w.shotLog.length; ED.run(w, w.dt);
      return (one === 1 && kept === 1 && !w.shotLog.length && eq([r.shooterId, r.targetId, r.shooterTeam].join(), 'a,b,0') === true) || [one, kept, w.shotLog.length].join(); });

    g('Power presets');
    const PS = () => STS.data.rules.energy.presetSeconds;
    /** Two small cannons, a medium one and a shield on a Bastion; preset 1 as it starts, preset 2 with the cannons turned round. */
    const bastion = presets => {
      const gear = ['c1_cannon', 'c1_cannon', 'c1_medium_cannon', 'c1_shield', 'c1_battery'];
      const w = ED.world([{ id: 'p1-a', team: 0, x: 500, y: 500, hull: 'bastion', eq: gear }], { autonomy: false }), c = w.crafts[0];
      c.powerPresets = presets || [[true, true, false, true, null], [false, false, true, true, null], null, null];
      const guns = c.weapons.map(x => x.id);
      return { w, c, guns, apply: n => STS.sim.actions.set(w, c.id, { type: 'switchPreset', params: { preset: n } }),
        usable: () => c.weapons.map(x => STS.sim.weaponUsable(c, x)).join() };
    };
    t('applying an empty preset is refused', () => { const s = bastion([null, null, null, null]), r = s.apply(1);
      return (!r.ok && !s.c.presetRun && !s.c.actions.length) || JSON.stringify(r); });
    const started = powerPresets => { const b = ED.battle([{ id: 'p1-a', team: 0, x: 500, y: 500, hull: 'bastion', eq: ['c1_cannon', 'c1_shield', 'c1_battery'] }]);
      b.crafts[0].powerPresets = powerPresets; return STS.sim.createWorld(b, 1, { autonomy: false }).crafts[0]; };
    t('a craft starts in its first preset', () => { const c = started([[false, false, null]]);
      return eq([c.partsOff.length, STS.sim.shieldOn(c), c.shield.max, c.shield.integrity].join(), '2,false,0,0'); });
    t('an empty first preset becomes everything on', () => { const c = started(undefined);
      return eq(JSON.stringify([c.partsOff, c.powerPresets]), '[[],[[true,true,null],null,null,null]]'); });
    t('only the parts that change are unusable during the countdown', () => { const s = bastion(); s.c.partsOff = [s.guns[2]]; s.apply(1); ED.run(s.w, PS() - 1);
      return eq([s.usable(), s.c.presetRun.parts.length, s.c.partsOff.join(), STS.sim.shieldOn(s.c)].join('|'), ['false,false,false', 3, s.guns[2], true].join('|')); });
    t('after the countdown each part switches in its own time', () => { const s = bastion(); s.c.partsOff = [s.guns[2]]; s.apply(1);
      const off = STS.data.equipment.c1_cannon.powerOffTime, on = STS.data.equipment.c1_medium_cannon.powerOnTime;
      ED.run(s.w, PS() + off + 0.1); const mid = s.c.partsOff.slice().sort().join(); ED.run(s.w, on - off);
      return eq([mid, s.c.partsOff.slice().sort().join(), s.usable(), s.c.presetRun, s.c.actions.length].join('|'),
        [s.guns.join(), s.guns.slice(0, 2).join(), 'false,false,true', null, 0].join('|')); });
    t('a shield that is going off gives nothing during the countdown but still draws upkeep', () => { const s = bastion([[true, true, true, false, null], null, null, null]);
      const use = STS.sim.energyUse(s.w, s.c); s.apply(0);
      return eq([STS.sim.shieldOn(s.c), s.c.shield.max, s.c.partsOff.length, near10(STS.sim.energyUse(s.w, s.c), use)].join(), 'false,0,0,true'); });
    t('while a preset is applied the other parts can be switched by hand, the changing ones cannot', () => { const s = bastion(), sh = s.c.id + '-s0'; s.apply(1);
      const cells = STS.sim.selfMenu(s.w, s.c.id, true).cells, held = STS.sim.switchParts(s.w, s.c.id, [s.guns[0]], 'off').ok;
      const free = STS.sim.actions.set(s.w, s.c.id, { type: 'switchOff', params: { partIds: [sh] } }).ok; ED.run(s.w, PS() + 20);
      return eq([cells[s.guns[0]].switchOff.available, cells[sh].switchOff.available, held, free, s.c.partsOff.includes(sh), s.c.presetRun].join('|'), 'false|true|false|true|true|'); });
    t('cancelling the order during the countdown changes nothing', () => { const s = bastion(), r = s.apply(1); ED.run(s.w, 5);
      STS.sim.actions.cancel(s.w, s.c.id, r.action.uid); ED.run(s.w, PS() + 20);
      return eq([s.c.presetRun, s.c.partsOff.length, s.usable()].join('|'), '|0|true,true,true'); });
    t('a preset that changes nothing is done at once', () => { const s = bastion([[true, true, true, true, null], null, null, null]), r = s.apply(0);
      return eq([r.ok, s.c.presetRun, s.c.actions.length].join('|'), 'true||0'); });
    t('presets are kept in a ship file, and wrong ones are refused', () => {
      const body = p => ({ hull: 'firefly', equipment: ['c1_cannon', 'c1_battery'], powerPresets: p, config: STS.fleet.defaultConfig() });
      const read = p => STS.blueprint.parse(JSON.stringify(Object.assign({ format: 'sts-construct', version: 2, type: 'preset', name: 'x' }, body(p))));
      const good = read([null, [false, null]]);
      return eq([good.ok, JSON.stringify(good.doc.powerPresets), read([[true, true]]).ok, read([[true]]).ok].join('|'), 'true|[null,[false,null],null,null]|false|false'); });

    g('ED S12 power switching');
    const SW = () => STS.data.equipment.c1_cannon.powerOnTime, SWOFF = () => STS.data.equipment.c1_cannon.powerOffTime;   // SW is the longer
    const rig = () => { const x = duel(200, ['c1_shield']), a = x.w.byId.get('a'); return Object.assign(x, { a, id: a.weapons[0].id }); };
    const armed = () => { const x = solo(BASIC); return Object.assign(x, { gun: x.c.weapons[0].id, sh: x.c.id + '-s0' }); };
    t('the parts of a craft are its weapons and shield with their upkeep', () => { const { c, gun, sh } = armed(), p = EN.powerParts(c);
      return eq(JSON.stringify(p.map(q => [q.id, q.kind, q.upkeep, q.converter, q.off, q.busy])), JSON.stringify([[gun, 'weapon', W10().c1_cannon.energyUpkeep, false, false, false], [sh, 'shield', S10().c1_shield.energyUpkeep, false, false, false]])); });
    t('a switch applies at its end, not before', () => { const { w, c, gun } = armed(); EN.switchParts(w, c.id, [gun], 'off'); ED.run(w, SWOFF() - 0.1); const before = c.partsOff.length, busy = EN.powerParts(c)[0].busy; ED.run(w, 0.1);
      return (before === 0 && busy && eq(c.partsOff.join(), gun) === true && c.power === null) || [before, c.partsOff].join(); });
    t('PowerSwitched is fired once', () => { const { w, c, gun } = armed(); w.events.drain(); EN.switchParts(w, c.id, [gun], 'off'); const ev = w.events.drain().concat(ED.run(w, SW() * 2));
      return eq([ED.ofType(ev, 'PowerSwitchStarted').length, ED.ofType(ev, 'PowerSwitched').length].join(), '1,1'); });
    t('upkeep drops by exactly the weapon upkeep, and switching on restores it', () => { const { w, c, gun } = armed(), full = EN.energyUse(w, c); EN.switchParts(w, c.id, [gun], 'off'); ED.run(w, SW()); const low = EN.energyUse(w, c);
      EN.switchParts(w, c.id, [gun], 'on'); ED.run(w, SW()); return (near10(full - low, W10().c1_cannon.energyUpkeep) === true && near10(EN.energyUse(w, c), full) === true && !c.partsOff.length) || [full, low].join(); });
    t('a weapon does not fire while it is being switched, or after it is off', () => { const { w, gun } = duel(); EN.assignTarget(w, 'a', 0, 'b'); EN.switchParts(w, 'a', [gun.id], 'off');
      const n = fire(w, SW() + aimed()).length; return (n === 0 && gun.state === 'idle' && gun.target === 'b') || [n, gun.state].join(); });
    t('a weapon switched on again aims anew and fires', () => { const { w, a, gun } = duel(); a.partsOff = [gun.id]; EN.assignTarget(w, 'a', 0, 'b'); EN.switchParts(w, 'a', [gun.id], 'on');
      const early = fire(w, SW() - 0.1).length; return (early === 0 && fire(w, aimed()).length === 1) || 'wrong'; });
    t('a cooldown keeps running while the weapon is switched off', () => { const { w, a, gun } = duel(); Object.assign(gun, { state: 'cooldown', cooldown: 5 }); a.partsOff = [gun.id]; ED.run(w, 6); return eq([gun.state, gun.cooldown].join(), 'idle,0'); });
    const shields = (n, id) => { const x = solo(Array(n).fill(id || 'c1_shield'), 'raptor'); return Object.assign(x, { off: i => { EN.switchParts(x.w, x.c.id, [x.c.id + '-s' + i], 'off'); ED.run(x.w, SW()); }, on: i => { EN.switchParts(x.w, x.c.id, [x.c.id + '-s' + i], 'on'); ED.run(x.w, SW()); } }); };
    const pool = c => [c.shield.integrity, c.shield.max].join('/');
    const full = () => S10().c1_shield.integrity, two = () => Math.round(2 * full() * (1 - STS.data.rules.shield.stackPenalty));
    t('switching the only shield off empties the shield at the end of the switch', () => { const { w, c } = shields(1); EN.switchParts(w, c.id, [c.id + '-s0'], 'off'); ED.run(w, SWOFF() - 0.1); const before = pool(c); ED.run(w, 0.1);
      return eq([before, pool(c)].join(), [full() + '/' + full(), '0/0'].join()); });
    t('switched on again it starts empty and has to recharge', () => { const x = shields(1); x.off(0); x.on(0); const start = x.c.shield.integrity; ED.run(x.w, 5);
      return (x.c.shield.max === full() && start < 1 && x.c.shield.integrity > start && x.c.shield.integrity < full()) || pool(x.c); });
    t('it recharges only after the usual wait since the last hit', () => { const x = shields(1); x.off(0); x.c.lastHitTick = x.w.tick + Math.round(SW() / x.w.dt); x.on(0); ED.run(x.w, 5); return eq(x.c.shield.integrity, 0); });
    t('a hit on a craft with its shield switched off draws no shield roll', () => { const { w, b } = rig(); EN.switchParts(w, 'b', ['b-s0'], 'off'); ED.run(w, SW()); w.events.drain(); arrive(w, b); const ev = w.events.drain();
      return (!ED.ofType(ev, 'ShieldHit').length && ED.ofType(ev, 'ComponentHit').length === 1 && EN.energyUse(w, b) === 0) || JSON.stringify(ev); });
    t('two shields give less than twice one', () => { const { c } = shields(2); return eq(pool(c), two() + '/' + two()) === true && two() < 2 * full() && two() > full(); });
    t('with one of two off, the other counts in full and charge above that is lost', () => { const x = shields(2); x.off(1); return eq(pool(x.c), full() + '/' + full()); });
    t('charge below the new capacity is kept', () => { const x = shields(2); x.c.shield = Object.assign({}, x.c.shield, { integrity: 60 }); x.c.lastHitTick = x.w.tick + 1000; x.off(0); return eq(pool(x.c), '60/' + full()); });
    t('switching the second on raises the capacity but not the charge', () => { const x = shields(2); x.off(1); x.c.lastHitTick = x.w.tick + 1000; x.on(1); return eq(pool(x.c), full() + '/' + two()); });
    t('both off leaves no shield', () => { const x = shields(2); x.off(0); x.off(1); return eq(pool(x.c), '0/0') === true && !EN.shieldOn(x.c); });
    t('two shields recharge with the same diminishing return and both pay upkeep', () => { const x = shields(2), s = S10().c1_shield, p = STS.data.rules.shield; x.c.shield = Object.assign({}, x.c.shield, { integrity: 0 });
      const use = EN.energyUse(x.w, x.c); ED.run(x.w, 10); return (near10(use, 2 * (s.energyUpkeep + s.regenEnergy)) === true && Math.abs(x.c.shield.integrity - 10 * p.regenRate * 2 * (1 - p.stackPenalty)) < 1e-6) || [use, x.c.shield.integrity].join(); });
    t('any number of shields is allowed while the slots last', () => { const v = STS.rules.validateCraft({ hull: 'bastion', equipment: Array(4).fill('c1_shield') });
      let cs = [{ id: 'a', hull: 'bastion', equipment: [] }]; for (let i = 0; i < 4; i++) cs = STS.fleet.addEquipment(cs, 'a', 'c1_shield', 5000).crafts;
      return (v.ok && cs[0].equipment.length === 4) || JSON.stringify([v.errors, cs]); });
    t('three shields of 120 make a pool of 216', () => eq(STS.rules.stackShields(Array(3).fill(S10().c1_shield)).max, 216));
    t('six shields give nothing: the shield is bypassed without a roll and does not recharge', () => { const R = STS.rules, p = R.stackShields(Array(6).fill(S10().c1_shield)), s = R.newShieldState({ integrity: p.max }),
      hit = R.resolveShieldHit(s, { impact: 25, roll: 99 }); return (p.max === 0 && p.regen === 0 && hit.result === 'bypass' && R.stepShieldRegen(s, 100, 1).integrity === 0) || JSON.stringify([p, hit]); });
    t('each further shield takes another 20 points off integrity and recharge, whatever its quality', () => {
      const a = S10().c1_shield, b = S10().c2_shield, bad = [];
      for (let n = 1; n <= 8; n++) { const defs = Array(n - 1).fill(a).concat(b), p = STS.rules.stackShields(defs), k = Math.max(0, 6 - n) / 5;
        if (p.max !== Math.round(((n - 1) * a.integrity + b.integrity) * k) || Math.abs(p.regen - n * k) > 1e-9) bad.push(n); }
      return !bad.length || 'wrong for ' + bad.join(); });
    t('a call for other parts replaces the running switch', () => { const { w, c, gun, sh } = armed(); EN.switchParts(w, c.id, [gun], 'off'); ED.run(w, 5); const r = EN.switchParts(w, c.id, [sh], 'off'); ED.run(w, SWOFF() - 0.1); const mid = c.partsOff.length; ED.run(w, 0.1);
      return (r.ok && mid === 0 && eq(c.partsOff.join(), sh) === true) || c.partsOff.join(); });
    t('a part already being switched is refused and its timer goes on', () => { const { w, c, gun } = armed(); EN.switchParts(w, c.id, [gun], 'off'); const end = c.power.endTick; ED.run(w, 3);
      return eq([EN.switchParts(w, c.id, [gun], 'on').reason, c.power.endTick, c.power.mode].join(), ['busy', end, 'off'].join()); });
    t('offline craft, unknown ids and unknown modes are refused', () => { const { w, c, gun } = armed(), bad = [EN.switchParts(w, c.id, ['nope'], 'off').reason, EN.switchParts(w, c.id, [gun], 'half').reason]; offline(w, c, 10);
      return eq(bad.concat(EN.switchParts(w, c.id, [gun], 'off').reason, c.power).join(), 'unknown part,unknown mode,offline,'); });
    t('parts to switch off are the free, switched-on parts that cost upkeep', () => { const { w, c, gun, sh } = armed(), all = EN.partsToSwitchOff(w, c).join(); c.partsOff = [sh];
      return eq([all, EN.partsToSwitchOff(w, c).join(), EN.hasPoweredWeapon(c, c.weapons[0])].join('|'), [gun + ',' + sh, gun, true].join('|')); });

    g('ED S15 energy ui');
    const fight = () => ED.world([{ id: 'a', team: 0, x: 500, y: 500, eq: ['c1_cannon', 'c1_reactor'] }, { id: 'b', team: 1, x: 700, y: 500, eq: ['c1_cannon', 'c1_shield'] }], { autonomy: false });
    t('the energy events have log lines', () => { const L = STS.sim.logLine, got = [L({ type: 'CraftOffline', craftId: 'a' }), L({ type: 'CraftOnline', craftId: 'a' }), L({ type: 'ConverterBeamStarted', craftId: 'a', targetId: 'b' }),
      L({ type: 'ConverterHalted', craftId: 'a', targetId: 'b', reason: 'full' }), L({ type: 'PowerSwitched', craftId: 'a', mode: 'off', ids: ['x'] })];
      return got.every(x => /^a /.test(x)) && /offline/.test(got[0]) && /receiver full/.test(got[3]) && /1 part off/.test(got[4]) || JSON.stringify(got); });
    t('craft that are only offline do not make a stalemate', () => { const w = fight(); w.crafts.forEach(c => { c.offlineUntil = 1e9; }); return STS.sim.outcome(w) === null; });
    t('two craft fire at each other for 60 s and energy stays within 0 and the capacity', () => { const w = fight(); STS.sim.assignTarget(w, 'a', 0, 'b'); STS.sim.assignTarget(w, 'b', 0, 'a');
      for (let i = 0; i < 60; i++) { ED.run(w, 1); if (w.crafts.some(c => c.energy < 0 || c.energy > c.energyMax)) return 'out of range at ' + i; } return true; });

    g('ED S16 energy budget sheet');
    t('a Firefly with a cannon, shield, reactor and battery, worked by hand', () => { const r = STS.rules.energySheet('firefly', ['c1_cannon', 'c1_shield', 'c1_reactor', 'c1_battery']);
      // capacity 100+5+100; generation 0.35, surplus 0.35 - 0.2; one shot of 16 every 30 s
      const want = [205, 0.35, 0.15 * 60 / 16, 0.7 * 205 / (16 / 30 - 0.15), 0.35 * 205 / 0.15], got = [r.energyMax, r.generation, r.paidShotsPerMinute, r.secondsToLow, r.rechargeSeconds];
      return (want.every((x, i) => Math.abs(x - got[i]) < 1e-6) && r.fullShotsPerMinute === 2) || JSON.stringify(r); });
    if (typeof process !== 'undefined' && process.versions && process.versions.node) t('budget --json prints one row per reference loadout', () => {
      const out = require('child_process').execFileSync(process.execPath, [require('path').join(__dirname, '..', '..', '..', 'tools', 'balance.js'), 'budget', '--json'], { encoding: 'utf8' });
      return JSON.parse(out).length === STS.data.sheetLoadouts.length; });

    g('ED S17 decision data');
    const DD = () => STS.data.decisions, keys = o => Object.keys(o).length, copy = () => JSON.parse(JSON.stringify(DD()));
    t('the data is deeply frozen', () => { const frozen = o => !o || typeof o !== 'object' || (Object.isFrozen(o) && Object.values(o).every(frozen)); return frozen(DD()); });
    t('the lint finds no problem', () => STS.mind.lint().length === 0 || STS.mind.lint().join('; '));
    t('the lint catches an unknown task, an unsorted curve and a bad kind', () => { const d = copy(), goals = Object.values(d.goals), f = goals.flatMap(x => x.factors).find(x => x.points && x.points.length > 1);
      goals[0].tasks.push('nope'); f.points.reverse(); goals.flatMap(x => x.factors).find(x => x !== f).kind = 'bad'; const got = STS.mind.lint(d).join('; ');
      return (/unknown task nope/.test(got) && /not sorted/.test(got) && /unknown factor kind bad/.test(got)) || got; });

    g('ED decision panel view models');
    t('goals, tasks and components have a category', () => eq([STS.mind.goalCategory('supplyMarking'), STS.mind.taskCategory('energyDeliveryMark'), STS.mind.componentCategory('weaponGroup:G1'), STS.mind.goalCategory('nope')].join(), 'maintenance,ordering,aggression,'));
    t('criteria give the direction of a factor and its value in the decision', () => { const got = STS.mind.criteria([{ id: 'a', label: 'A', value: 5 }, { id: 'b', label: 'B', points: [[0, -5], [1, 0]] }], [{ id: 'a', value: 5 }]);
      return eq(got.map(r => r.sign + ' ' + r.now).join(), '1 now +5.00,-1 not now'); });
    t('the decision sentence of a trace with no eligible goal says so', () => { const d = STS.mind.decisionLine({ time: 0, winnerGoalId: null, goals: [], tasks: [], placed: null });
      return eq(d.text + '|' + d.taskCategory, 'nothing placed: no goal is eligible|'); });
    t('a decision gives goal, task, weapon group, target and the tasks not chosen', () => { const task = (id, status, score) => ({ id, goalId: 'g', groupId: 'G1', score, status, lines: [] });
      const d = STS.mind.decisionLine({ time: 0, winnerGoalId: 'g', goals: [{ id: 'g', total: 2, eligible: true, lines: [] }], tasks: [task('a', 'placed', 3), task('b', 'rejected', 1)],
        placed: { groupId: 'G1', payload: { targetId: 'p2-c2' } } });
      return eq([d.goal.score, d.task.score, d.task.groupId, d.what.text, d.others.length, /G1.*p2-c2/.test(d.text)].join(), '2,3,G1,p2-c2,1,true'); });
    t('a weapon queue is labelled with its group and weapon', () => { const w = ED.world([{ id: 'me', team: 0, x: 1000, y: 1000, eq: ['c1_cannon'] }, { id: 'e', team: 1, x: 1500, y: 1000 }]), c = w.byId.get('me');
      const name = STS.data.weapons[c.weapons[0].type].name, label = STS.mind.queueCards(w, c).map(q => q.label).find(x => x.startsWith('G1'));
      return (!!label && label.includes(name)) || String(label); });

    g('ED S18 role constants');
    const M = () => STS.mind, roles = () => Object.keys(STS.data.decisions.roles), rowsFor = r => M().schema(r).flatMap(x => x.rows);
    const scout = roleConst => ({ config: { role: 'scout', roleConst } });
    const factorRow = () => rowsFor('scout').find(r => /^g:[^/]+\/factors\/[^/]+\/value$/.test(r.key));
    t('every role has a non-empty schema with unique keys and defaults in range', () => roles().every(r => { const rows = rowsFor(r); return rows.length > 20 && new Set(rows.map(x => x.key)).size === rows.length && rows.every(x => x.def >= x.min && x.def <= x.max); }));
    t('guard: every number of the goals and tasks of a role is in its schema', () => { const count = o => typeof o === 'number' ? 1 : o && typeof o === 'object' ? Object.values(o).reduce((s, v) => s + count(v), 0) : 0, d = STS.data.decisions;
      return roles().every(r => { const have = rowsFor(r); return d.roleGoals[r].every(gid => { const g = d.goals[gid];
        return have.filter(x => x.key.startsWith('g:' + gid + '/') && !/\/args\//.test(x.key)).length >= count(g) - count(g.factors.map(f => f.args || 0)) &&
          g.tasks.every(tid => { const own = d.actionOwners[tid], mine = Object.assign({}, d.tasks[tid], { action: null }), act = own ? d.tasks[own].action : null;
            const n = p => have.filter(x => x.key.startsWith(p)).length; return n('t:' + tid + '/') >= count(mine) && (!act || n('t:' + own + '/action/') >= count(act)); }); }); }); });
    if (typeof process !== 'undefined' && process.versions && process.versions.node) t('guard: the mind code holds no number but 0 and 1', () => { const fs = require('fs'), path = require('path'), dir = path.join(__dirname, '..', 'sim', 'mind'), bad = [];
      for (const f of fs.readdirSync(dir)) fs.readFileSync(path.join(dir, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').split('\n').forEach((line, i) => { if (/\/\/ math\s*$/.test(line)) return;
        const code = line.replace(/'(\\.|[^'\\])*'|\/(\\.|[^\/\\\n])+\/[gimu]*|\/\/.*$/g, ''); if ((code.match(/(?<![\w$.])\d+(\.\d+)?/g) || []).some(n => n !== '0' && n !== '1')) bad.push(f + ':' + (i + 1)); });
      return !bad.length || bad.join(); });
    t('a number is the default unless this craft overrides it for its current role', () => { const r = factorRow(), c = scout({ scout: { [r.key]: r.def + 1 } }), other = scout({ frontline: { [r.key]: r.def + 1 } });
      return eq([M().num(c, r.key), M().num(other, r.key), M().num(scout(), r.key)].join(), [r.def + 1, r.def, r.def].join()); });
    t('defOf patches a private copy and leaves the shared data alone', () => { const r = factorRow(), [, gid, , fid] = r.key.split(/[:\/]/), shared = STS.data.decisions.goals[gid];
      const got = M().defOf(scout({ scout: { [r.key]: r.def + 1 } }), 'g', gid);
      return got !== shared && got.factors.find(f => f.id === fid).value === r.def + 1 && shared.factors.find(f => f.id === fid).value === r.def && M().defOf(scout(), 'g', gid) === shared; });
    t('a bad key or a value out of range is refused', () => { const r = factorRow(), V = M().validateOverrides; let threw = false; try { M().num(scout(), 'c:nope'); } catch (e) { threw = true; }
      return threw && V('scout', { 'c:nope': 1 }).length === 1 && V('scout', { [r.key]: r.max + 1 }).length === 1 && V('scout', { [r.key]: r.def }).length === 0; });
    t('main behaviour constants come first, at most ten, and are listed nowhere else', () => roles().every(r => {
      const groups = M().schema(r), list = (STS.data.decisions.mainConstants || {})[r], keys = groups.flatMap(g => g.rows.map(x => x.key));
      if (!list) return r === 'idle' || r + ': no list';
      return (groups[0].id === 'main' && list.length <= 10 && eq(groups[0].rows.map(x => x.key).join(), list.map(x => x[0]).join()) === true
        && new Set(keys).size === keys.length) || r; }));
    t('strength points are not a role constant', () => eq(M().schema('scout').flatMap(g => g.rows).some(r => r.key.startsWith('h:')), false));

    g('ED S13 converter');
    const pair = (dist, extra) => { const w = ED.world([{ id: 'a', team: 0, x: 500, y: 500, eq: ['energy_converter', 'energy_converter'] }, { id: 'b', team: 0, x: 500 + dist, y: 500, eq: [] },
      { id: 'e', team: 1, x: 3000, y: 500, eq: [] }], { autonomy: false }), a = w.byId.get('a'), b = w.byId.get('b');
      Object.assign(a, { energy: 140, energyMax: 140, generation: 0 }); Object.assign(b, { energy: 0, energyMax: 130, generation: 0 }); return { w, a, b }; };
    const feed = (x, i) => STS.sim.assignAllyTarget(x.w, 'a', i || 0, 'b');
    t('after a 20 s aim, 10 energy/s move with no loss', () => { const x = pair(100); feed(x); ED.run(x.w, 19.8); const before = x.b.energy; ED.run(x.w, 20.2);
      return (before === 0 && Math.abs(x.a.energy + x.b.energy - 140) < 1e-6 && x.b.energy === 130 && x.a.converters[0].halted === 'full') || [before, x.a.energy, x.b.energy].join(); });
    t('out of range it waits; a beam that loses range halts until a new target', () => { const x = pair(200); feed(x); ED.run(x.w, 30); const waited = x.b.energy === 0 && x.a.converters[0].state === 'aiming';
      x.b.x = 600; ED.run(x.w, 1); x.b.x = 900; ED.run(x.w, 1); x.b.x = 600; const got = x.b.energy; ED.run(x.w, 5); feed(x);
      return (waited && got > 0 && x.b.energy === got && x.a.converters[0].halted === 'outOfRange') || [waited, got, x.b.energy].join(); });
    t('itself or an unknown craft is refused', () => { const x = pair(100); return ['a', 'zz'].every(id => !STS.sim.assignAllyTarget(x.w, 'a', 0, id).ok); });
    t('two converters move twice as much; both are listed as feeding', () => { const x = pair(100); feed(x, 0); feed(x, 1); const n = STS.sim.convertersTargeting(x.w, 'b').length; ED.run(x.w, 25);
      return (n === 2 && Math.abs(x.b.energy - 100) <= 2.001) || [n, x.b.energy].join(); });
    t('a giver gives no more than it has; offline or switched off it gives nothing', () => { const x = pair(100); x.a.energy = 5; feed(x); ED.run(x.w, 30); const all = x.b.energy;
      const y = pair(100); feed(y); y.a.offlineUntil = 1e9; ED.run(y.w, 30); const z = pair(100); feed(z); z.a.partsOff = ['a-cv0']; ED.run(z.w, 30);
      return (Math.abs(all - 5) < 1e-6 && y.b.energy === 0 && z.b.energy === 0 && STS.sim.powerParts(z.a).filter(p => p.converter).length === 2) || [all, y.b.energy, z.b.energy].join(); });

    g('ED S14 fleet and lobby');
    t('reactors, batteries and converters can be bought within the slots', () => { let cs = [{ id: 'a', hull: 'firefly', equipment: [] }];
      for (const id of ['c1_reactor', 'c1_battery', 'energy_converter']) cs = STS.fleet.addEquipment(cs, 'a', id, 1000).crafts;
      const no = STS.fleet.canAddEquipment(cs, 'a', 'c2_reactor', 5000);
      return (cs[0].equipment.length === 3 && !no.ok && /slot/.test(no.reason) && STS.rules.validateFleet(cs).cost === STS.data.hulls.firefly.cost + 80) || JSON.stringify([cs, no]); });
    t('the energy line shows capacity, generation and upkeep', () => /^Energy: capacity 205, generation 0.35\/s, upkeep 0\/s still/.test(STS.fleet.energyText({ hull: 'firefly', equipment: ['c1_reactor', 'c1_battery'] })));
    t('over 20 seeds every AI craft generates energy and the fleet is legal', () => Array.from({ length: 20 }, (_, i) => STS.ai.buildFleet(i + 1, 1000)).every(f => STS.rules.validateFleet(f, 1000).ok && f.every(c => STS.rules.energyStats(c.hull, c.equipment).generation > 0)));
  });

  groups.push(({ g, t, eq }) => {
    g('Hangar slots');
    const D = () => STS.data, R = STS.rules, FL = STS.fleet;
    const split = () => D().equipment.hangar.split, cap = hull => D().hulls[hull].slots;
    const fits = (hull, ids) => R.validateCraft({ hull, equipment: ids }).ok;
    const hangars = n => Array(n).fill('hangar');
    t('a hangar takes 3 exterior and 4 interior slots', () => { const p = R.placeSlots('raptor', ['hangar']);
      return eq(JSON.stringify([p.zones, p.used, D().equipment.hangar.slots]), '[["split"],{"exterior":3,"interior":4},7]'); });
    t('fits Raptor once, Bastion twice, Firefly not at all', () =>
      eq([fits('firefly', hangars(1)), fits('raptor', hangars(1)), fits('raptor', hangars(2)), fits('bastion', hangars(2)), fits('bastion', hangars(3))].join(), 'false,true,false,true,false'));
    t('its slots are not substituted: free slots of one kind do not stand in for the other', () => {
      const full = id => Array(cap('raptor').interior - split().interior + 1).fill(id);
      return !R.equipmentFits({ exterior: split().exterior - 1, interior: 20 }, ['hangar']) && !R.equipmentFits({ exterior: 20, interior: split().interior - 1 }, ['hangar'])
        && !fits('raptor', ['hangar'].concat(full('c1_battery'))); });
    t('weapons beside a hangar use the exterior left, then the interior', () => {
      const p = R.placeSlots('raptor', ['c1_cannon', 'hangar', 'c1_cannon']);
      return eq(JSON.stringify([p.zones, p.used, p.fits]), '[["exterior","split","interior"],{"exterior":4,"interior":5},true]'); });
    t('a Firefly is refused for the exterior slots', () => { const e = R.validateCraft({ hull: 'firefly', equipment: ['hangar'] }).errors.join();
      return (/2 exterior slots but the equipment needs 3/.test(e)) || e; });
    t('interior slots taken by a hangar count in the refusal', () => { const e = R.validateCraft({ hull: 'raptor', equipment: ['hangar', 'c1_battery', 'c1_battery'] }).errors.join();
      return (/5 interior slots but the equipment needs 6/.test(e)) || e; });
    t('the lobby rule names both kinds when a hangar cannot be added', () => {
      const cs = FL.addEquipment(FL.buyHull([], 'raptor', 1000, 'a').crafts, 'a', 'hangar', 1000).crafts, r = FL.canAddEquipment(cs, 'a', 'hangar', 1000);
      return (!r.ok && /needs 3 exterior and 4 interior slots: 1 exterior and 1 interior free/.test(r.reason)) || r.reason; });
    t('a hangar costs its price', () => eq(R.validateCraft({ hull: 'raptor', equipment: ['hangar'] }).cost, D().hulls.raptor.cost + D().equipment.hangar.cost));
    t('its energy is used while it works and is part of neither upkeep', () => { const one = R.energyStats('bastion', ['hangar']), two = R.energyStats('bastion', hangars(2)), rate = D().equipment.hangar.energyRate;
      return eq([one.workingUse, two.workingUse, two.upkeepStill, two.upkeepMoving - D().hulls.bastion.moveUpkeep, R.energyStats('raptor', ['energy_converter']).workingUse].join(), [rate, 2 * rate, 0, 0, 0].join()); });
    t('the energy line names the hangar use only with a hangar', () => /hangars/.test(FL.energyText({ hull: 'raptor', equipment: ['hangar'] })) && !/hangars/.test(FL.energyText({ hull: 'raptor', equipment: [] })));

    g('Hangar files');
    const B = () => STS.blueprint, gear = ['hangar', 'c1_cannon'];
    const again = doc => B().parse(JSON.stringify(doc));
    const same = (doc, what) => { const r = again(doc); return (r.ok && what(r.doc).includes('hangar') && JSON.stringify(r.doc) === JSON.stringify(doc)) || r.error || JSON.stringify(r.doc); };
    const loadout = () => B().make('loadout', 'Carrier', Object.assign({}, B().fromHull('raptor'), { equipment: gear }));
    const ship = (team, extra) => Object.assign({ hull: 'raptor', team, x: 1000 + 1000 * team, y: 1000, heading: 0, equipment: gear, weaponGroups: [0, 1] }, extra);
    const scenario = ships => B().make('scenario', 'Hangars', { map: B().newMap(), ships });
    t('a loadout with a hangar saves and loads', () => same(loadout(), d => d.equipment));
    t('a preset with a hangar saves and loads; the hangar has no weapon group', () => {
      const doc = B().make('preset', 'Carrier', { hull: 'raptor', equipment: gear, config: FL.defaultConfig() });
      return (doc.weaponGroups[0] === 0 && same(doc, d => d.equipment)) || JSON.stringify(doc); });
    t('a scenario with a hangar, on a hull and on a loadout, saves and loads', () =>
      same(scenario([ship(0), ship(1, { hull: 'custom', loadout: loadout() })]), d => d.ships[1].loadout.equipment.concat(d.ships[0].equipment)));
    t('a scenario with a hangar becomes a battle that runs', () => {
      const r = STS.scenario.toBattle(scenario([ship(0), ship(1)]));
      if (!r.ok) return r.error;
      const w = STS.sim.createWorld(r.battle);
      for (let i = 0; i < 100; i++) STS.sim.step(w);
      return w.crafts.every(c => c.equipment.includes('hangar')) || JSON.stringify(w.crafts.map(c => c.equipment)); });
    t('a file whose hull cannot hold the hangar is refused', () => {
      const bad = Object.assign({}, loadout(), { slots: { exterior: 2, interior: 20 } });
      const preset = { format: 'sts-construct', version: 2, type: 'preset', name: 'x', hull: 'firefly', equipment: ['hangar'], config: FL.defaultConfig() };
      return eq([again(bad).ok, again(preset).ok].join(), 'false,false'); });

    g('Hangar balance');
    const BAL = () => STS.balance, file = hangar => ({ format: 'sts-balance', version: 1, sections: { combat: { devices: { hangar } } } });
    t('the balance file holds every hangar number', () => { const h = BAL().defaults.sections.combat.devices.hangar;
      return ['range', 'deploySpeed', 'space', 'cycle', 'energyRate', 'cost', 'split'].every(k => h[k] !== undefined) || JSON.stringify(h); });
    t('a file changes them, and the slots follow the split', () => {
      const h = BAL().build(file({ space: 500, energyRate: 2.5, split: { exterior: 2, interior: 5 }, slots: 99 })).equipment.hangar;
      return eq([h.space, h.energyRate, h.split.exterior, h.split.interior, h.slots].join(), '500,2.5,2,5,7'); });
    t('a part of a slot and a cycle of no time are refused', () => eq([file({ split: { exterior: 2.5 } }), file({ cycle: 0 })].map(f => BAL().validate(f).ok).join(), 'false,false'));
  });

  groups.push(({ g, t, eq, ED }) => {
    g('Hangar storage');
    const S = STS.sim;
    const spec = (id, x, eq) => ({ id, team: 0, x, y: 1000, hull: 'bastion', eq: eq || [] });
    const make = opts => ED.world([spec('a', 1000), spec('b', 2000, ['hangar']), spec('c', 3000, ['hangar', 'hangar'])], Object.assign({ autonomy: false }, opts));
    const ids = list => list.map(c => c.id).join();
    const state = w => ids(w.crafts) + '|' + ids(w.aboard) + '|' + w.crafts.concat(w.aboard).map(c => c.hangars.map(h => h.stored.join('+')).join('/')).join();
    t('a world starts with empty hangars, nobody aboard and craft in battle order', () => { const w = make(), c = w.byId.get('c');
      return eq(JSON.stringify([c.hangars.map(h => [h.id, h.mode, h.stored.length]), c.aboard, w.aboard, w.crafts.map(x => x.order)]), '[[["c-h0",null,0],["c-h1",null,0]],null,[],[0,1,2]]'); });
    t('a stored craft leaves the map, stays known and keeps its state', () => { const w = make(), a = w.byId.get('a');
      a.energy = 3; S.setCondition(w, 'a', 'damaged'); const before = JSON.stringify(Object.assign({}, a, { aboard: null }));
      const r = S.store(w, 'a', 'b', 'b-h0');
      return eq([r.ok, state(w), w.byId.get('a') === a, JSON.stringify(Object.assign({}, a, { aboard: null })) === before, a.aboard.carrierId].join(), 'true,b,c|a|a,/,,true,true,b'); });
    t('a round trip keeps the order, whichever craft comes back first', () => { const w = make(), start = state(w);
      S.store(w, 'b', 'c', 'c-h1'); S.store(w, 'a', 'c', 'c-h0'); const held = ids(w.aboard);
      S.release(w, 'b'); const half = ids(w.crafts); S.release(w, 'a');
      return eq([held, half, state(w) === start].join(), 'a,b,b,c,true'); });
    t('release puts the craft at the position, at rest, with the carrier heading', () => { const w = make(), a = w.byId.get('a');
      S.orderMove(w, 'a', 1500, 1000); ED.run(w, 2); S.store(w, 'a', 'b', 'b-h0'); w.byId.get('b').heading = 1;
      const r = S.release(w, 'a', { x: 2040, y: 1010 });
      return eq([r.ok, a.x, a.y, a.prevX, a.prevY, a.heading, a.speed, a.vx, a.vy, a.dest, a.aboard].join(), 'true,2040,1010,2040,1010,1,0,0,0,,'); });
    t('a loaded carrier can be taken in and comes out with its cargo', () => { const w = make(), start = state(w);
      S.store(w, 'a', 'b', 'b-h0'); S.store(w, 'b', 'c', 'c-h0'); const nested = state(w), inner = S.release(w, 'a').ok;
      const outer = S.release(w, 'b').ok, still = w.byId.get('a').aboard.carrierId, last = S.release(w, 'a').ok;
      return eq([nested, inner, outer, still, last, state(w) === start].join(), 'c|a,b|b/,,a,false,true,b,true,true'); });
    t('refused moves change nothing', () => { const w = make();
      S.store(w, 'a', 'b', 'b-h0'); const before = S.snapshot(w);
      const got = [S.store(w, 'a', 'c', 'c-h0'), S.store(w, 'c', 'b', 'b-h0'.replace('0', '9')), S.store(w, 'c', 'c', 'c-h0'), S.store(w, 'c', 'a', 'a-h0'),
        S.store(w, 'x', 'b', 'b-h0'), S.release(w, 'c'), S.release(w, 'a', { x: -1, y: 0 })].map(r => r.ok);
      return eq([got.some(Boolean), S.snapshot(w) === before].join(), 'false,true'); });
    t('a wreck, a removed and a consumed craft cannot be taken in; a wreck cannot take in', () => { const w = make();
      S.setCondition(w, 'a', 'destroyed'); const wreck = S.store(w, 'a', 'b', 'b-h0').reason; const by = S.store(w, 'b', 'a', 'a-h0').ok; w.byId.get('a').removed = true;
      const gone = S.store(w, 'a', 'b', 'b-h0').ok; w.byId.get('a').removed = false; w.byId.get('a').condition = 'intact'; w.byId.get('a').bloom = { consumed: true };
      return eq([wreck, by, gone, S.store(w, 'a', 'b', 'b-h0').ok].join(), 'it is a wreck,false,false,false'); });
    t('a thinking cycle that passed aboard is not made up', () => { const w = make({ autonomy: true }), a = w.byId.get('a'), cycle = S.cycleTicks(w, a), first = a.think.nextTick;
      S.store(w, 'a', 'b', 'b-h0'); w.tick = first + 3 * cycle; S.release(w, 'a');
      return eq(a.think.nextTick, first + 4 * cycle); });
    t('storing and releasing are events with log lines', () => { const w = make(); w.events.drain();
      S.store(w, 'a', 'b', 'b-h0'); S.release(w, 'a'); const ev = w.events.drain();
      return eq([ev.map(e => e.type).join(), ev.map(S.logLine).every(l => /a .*b/.test(l))].join(), 'CraftStored,CraftReleased,true'); });
  });

  groups.push(({ g, t, eq, ED }) => {
    g('Hangar take in');
    const S = STS.sim;
    const RULES = { range: 500, deploySpeed: 100, space: 1000, cycle: 10, energyRate: 1 };
    /** Runs fn with these hangar numbers, then puts the data back. */
    const rules = (over, fn) => () => {
      const D = STS.data;
      STS.data = Object.assign({}, D, { devices: Object.assign({}, D.devices, { hangar: Object.assign({}, D.devices.hangar, RULES, over) }) });
      try { return fn(); } finally { STS.data = D; }
    };
    // carriers a and b, then craft x, y, z of the given sizes, all 100 apart on a line
    const make = (sizes = [300, 300, 100]) => {
      const spec = (id, i, eq) => ({ id, team: 0, x: 1000 + 100 * i, y: 1000, hull: 'bastion', eq });
      const w = ED.world([spec('a', 0, ['hangar']), spec('b', 1, ['hangar'])].concat(sizes.map((_, i) => spec('xyz'[i], i + 2, []))), { autonomy: false });
      sizes.forEach((n, i) => { const c = w.byId.get('xyz'[i]); c.hullDef = Object.assign({}, c.hullDef, { integrity: n }); });
      for (const id of ['a', 'b']) Object.assign(w.byId.get(id), { energy: 1000, energyMax: 1000, generation: 0 });
      return w;
    };
    const hangar = (w, id = 'a') => w.byId.get(id).hangars[0];
    const order = (w, targets, id) => Object.assign(hangar(w, id), { mode: 'takeIn', targets: targets.slice() });
    const got = (w, id) => hangar(w, id).stored.join('');
    const points = (w, id) => JSON.stringify(hangar(w, id).points);

    t('speed 100 moves a 300 point craft at the end of the third cycle', rules({}, () => { const w = make(), h = order(w, ['x']);
      ED.run(w, 9.9); const none = points(w); ED.run(w, 0.1); const first = points(w); ED.run(w, 19.9); const before = got(w); ED.run(w, 0.1);
      return eq([none, first, before, got(w), h.mode, h.state, h.cycleLeft, points(w)].join(), '{},{"x":100},,x,,idle,0,{}'); }));
    t('speed 700 moves 300, 300 and 100 in one cycle, in list order', rules({ deploySpeed: 700 }, () => { const w = make(); order(w, ['x', 'y', 'z']);
      ED.run(w, 10); return eq(got(w), 'xyz'); }));
    t('what one craft does not need passes to the next', rules({ deploySpeed: 400 }, () => { const w = make(); order(w, ['x', 'y']);
      ED.run(w, 10); const first = got(w) + points(w); ED.run(w, 10); return eq([first, got(w)].join(), 'x{"y":100},xy'); }));
    t('a craft too big for the free space is skipped and stays listed', rules({ deploySpeed: 700, space: 450 }, () => { const w = make(), h = order(w, ['x', 'y', 'z']);
      ED.run(w, 10); const first = [got(w), h.targets.join(''), points(w), h.mode].join(); ED.run(w, 10);
      return eq([first, h.state, h.cycleLeft].join(), 'xz,y,{},takeIn,waiting,0'); }));
    t('cargo uses its own size, whatever it carries', rules({ deploySpeed: 700, space: 300 }, () => { const w = make([100, 300, 300]);
      w.byId.get('x').hangars = [{ id: 'x-h0', type: 'hangar', mode: null, targets: [], points: {}, at: null, cycleLeft: 0, state: 'idle', stored: [] }];
      S.store(w, 'y', 'x', 'x-h0'); order(w, ['x']); ED.run(w, 10); return eq([got(w), w.byId.get('y').aboard.carrierId].join(), 'x,x'); }));
    t('range reaches the target radius; out of it the points are lost', rules({ range: 50 }, () => { const w = make([300]), x = w.byId.get('x'), a = w.byId.get('a'), h = order(w, ['x']);
      a.radius = 0; x.radius = 20; x.x = a.x; x.y = a.y + 70;
      ED.run(w, 10); const near = points(w); x.y += 1; ED.run(w, 0.1);
      return eq([near, points(w), h.state, h.cycleLeft, h.targets.join('')].join(), '{"x":100},{},waiting,0,x'); }));
    t('a full cycle starts when a craft comes into range', rules({}, () => { const w = make([100]), x = w.byId.get('x'); order(w, ['x']); x.y = 3000;
      ED.run(w, 25); const idle = w.byId.get('a').energy; x.y = 1000; ED.run(w, 9.9); const before = got(w); ED.run(w, 0.1);
      return eq([idle, before, got(w)].join(), '1000,,x'); }));
    t('it pays its energy rate for every second it works', rules({ energyRate: 2 }, () => { const w = make([100]); order(w, ['x']); ED.run(w, 30);
      return eq([got(w), Math.round((1000 - w.byId.get('a').energy) * 1e6) / 1e6].join(), 'x,20'); }));
    t('without energy the points are reset, and the order stays', rules({}, () => { const w = make(), a = w.byId.get('a'), h = order(w, ['x']);
      ED.run(w, 10); a.energy = 0; ED.run(w, 0.1); const out = [points(w), h.state, h.cycleLeft, h.mode].join(); a.energy = 100; ED.run(w, 10);
      return eq([out, points(w)].join(), '{},noEnergy,0,takeIn,{"x":100}'); }));
    t('an offline carrier resets its points', rules({}, () => { const w = make(), h = order(w, ['x']); ED.run(w, 10);
      w.byId.get('a').offlineUntil = w.tick + 100; ED.run(w, 0.1); return eq([points(w), h.state].join(), '{},noEnergy'); }));
    t('a wreck does not work', rules({}, () => { const w = make(); order(w, ['x']); S.setCondition(w, 'a', 'destroyed'); ED.run(w, 40);
      return eq([got(w), w.byId.get('a').energy].join(), ',1000'); }));
    t('the first hangar to complete a craft gets it; the other drops the entry', rules({}, () => { const w = make([200, 100]), b = order(w, ['x', 'y'], 'b');
      ED.run(w, 5); order(w, ['x']); hangar(w).points = { x: 100 }; ED.run(w, 10);       // b has 100 of 200; a, started later, completes first
      return eq([got(w), got(w, 'b'), b.targets.join(''), points(w, 'b')].join(), 'x,,y,{}'); }));
    t('a listed craft taken elsewhere is dropped, also with its points', rules({}, () => { const w = make(), h = order(w, ['x', 'y']); ED.run(w, 10);
      S.store(w, 'x', 'b', 'b-h0'); const now = [h.targets.join(''), points(w)].join(); S.release(w, 'x'); ED.run(w, 0.1);
      return eq([now, h.targets.join('')].join(), 'y,{},y'); }));
    t('a carrier taken in during the tick stops working', rules({}, () => { const w = make([100]); order(w, ['b']); order(w, ['x'], 'b');
      w.byId.get('b').hullDef = Object.assign({}, w.byId.get('b').hullDef, { integrity: 100 }); ED.run(w, 10);
      return eq([got(w), got(w, 'b'), hangar(w, 'b').mode, !!w.byId.get('x').aboard, w.crafts.map(c => c.id).join('')].join(), 'b,,,false,ax'); }));
  });

  groups.push(({ g, t, eq, ED }) => {
    g('Hangar deploy');
    const S = STS.sim;
    const RULES = { range: 500, deploySpeed: 100, space: 1000, cycle: 10, energyRate: 1 };
    /** Runs fn with these hangar numbers, then puts the data back. */
    const rules = (over, fn) => () => {
      const D = STS.data;
      STS.data = Object.assign({}, D, { devices: Object.assign({}, D.devices, { hangar: Object.assign({}, D.devices.hangar, RULES, over) }) });
      try { return fn(); } finally { STS.data = D; }
    };
    // carrier a with two hangars; craft x, y, z of the given sizes aboard its first one
    const make = (sizes = [300, 300, 100]) => {
      const spec = (id, i, eq) => ({ id, team: 0, x: 1000 + 200 * i, y: 1000, hull: 'bastion', eq });
      const w = ED.world([spec('a', 0, ['hangar', 'hangar'])].concat(sizes.map((_, i) => spec('xyz'[i], i + 1, []))), { autonomy: false });
      sizes.forEach((n, i) => { const c = w.byId.get('xyz'[i]); c.hullDef = Object.assign({}, c.hullDef, { integrity: n }); S.store(w, c.id, 'a', 'a-h0'); });
      Object.assign(w.byId.get('a'), { energy: 1000, energyMax: 1000, generation: 0 });
      w.events.drain();
      return w;
    };
    const hangar = (w, i = 0) => w.byId.get('a').hangars[i];
    const order = (w, targets, at = { x: 1100, y: 1000 }, i = 0) => Object.assign(hangar(w, i), { mode: 'deploy', targets: targets.slice(), at });
    const aboard = w => hangar(w).stored.join('');
    const points = (w, i) => JSON.stringify(hangar(w, i).points);
    const out = events => ED.ofType(events, 'CraftReleased').map(e => e.craftId).join('');
    const overlap = w => w.crafts.some((p, i) => w.crafts.slice(i + 1).some(q => Math.hypot(p.x - q.x, p.y - q.y) < p.radius + q.radius - 1e-6));

    t('speed 100 releases a 300 point craft at the position at the end of the third cycle', rules({}, () => { const w = make([300]), h = order(w, ['x']), x = w.byId.get('x');
      ED.run(w, 10); const first = points(w); ED.run(w, 19.9); const before = aboard(w); ED.run(w, 0.1);
      return eq([first, before, aboard(w), x.x, x.y, !!x.aboard, h.mode, h.at, h.state, h.cycleLeft, h.targets.length, points(w)].join(),
        '{"x":100},x,,1100,1000,false,,,idle,0,0,{}'); }));
    t('speed 700 releases 300, 300 and 100 in one cycle, in list order', rules({ deploySpeed: 700 }, () => { const w = make(); order(w, ['z', 'x', 'y']);
      return eq(out(ED.run(w, 10)), 'zxy'); }));
    t('points pour along the list in its order, and only listed craft leave', rules({ deploySpeed: 200 }, () => { const w = make(), h = order(w, ['y', 'x']);
      const run = () => out(ED.run(w, 10)) + points(w);
      return eq([run(), run(), run(), aboard(w), h.mode].join(), '{"y":200},y{"x":100},x{},z,'); }));
    t('the position reaches the range plus the craft radius; beyond it the points are lost', rules({ range: 50 }, () => { const w = make([300]), a = w.byId.get('a'), x = w.byId.get('x');
      x.radius = 20; const h = order(w, ['x'], { x: a.x, y: a.y + 70 });
      ED.run(w, 10); const near = points(w); h.at.y += 1; const energy = a.energy; ED.run(w, 5);
      return eq([near, points(w), h.state, h.cycleLeft, h.mode, a.energy === energy].join(), '{"x":100},{},waiting,0,deploy,true'); }));
    t('a position at exactly the furthest distance counts, whatever rounding does to it', rules({ range: 50 }, () => { const w = make([100]), a = w.byId.get('a');
      w.byId.get('x').radius = 5.199085249489938; order(w, ['x'], { x: a.x + 55.199085249489938, y: a.y }); ED.run(w, 10); return eq(aboard(w), ''); }));
    t('a position outside the map releases nobody', rules({}, () => { const w = make([100]), h = order(w, ['x'], { x: -1, y: 1000 }); ED.run(w, 20);
      return eq([aboard(w), h.state, w.byId.get('a').energy].join(), 'x,waiting,1000'); }));
    t('craft released at one position push apart', rules({ deploySpeed: 700 }, () => { const w = make(); order(w, ['x', 'y', 'z'], { x: 1200, y: 1200 });
      ED.run(w, 30); return eq([w.crafts.length, overlap(w)].join(), '4,false'); }));
    t('at every corner of the map they push apart and stay on it', rules({ deploySpeed: 700, range: 1e6 }, () => {
      const bad = [];
      for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        const w = make(); order(w, ['x', 'y', 'z'], { x: i * w.width, y: j * w.height }); ED.run(w, 30);
        if (w.crafts.length !== 4 || overlap(w) || !w.crafts.every(c => S.insideMap(w, c.x, c.y))) bad.push([i, j].join());
      }
      return eq(bad.join(' '), ''); }));
    t('it pays while it works; without energy the points are reset', rules({ energyRate: 2 }, () => { const w = make([300]), a = w.byId.get('a'), h = order(w, ['x']);
      ED.run(w, 10); const paid = Math.round((1000 - a.energy) * 1e6) / 1e6; a.energy = 0; ED.run(w, 0.1);
      return eq([paid, points(w), h.state, h.mode, aboard(w)].join(), '20,{},noEnergy,deploy,x'); }));
    t('only craft in this hangar stay on the list', rules({}, () => { const w = make(); S.release(w, 'z'); S.release(w, 'y'); S.store(w, 'y', 'a', 'a-h1');
      const h = order(w, ['z', 'y', 'x']); ED.run(w, 0.1); return eq(h.targets.join(''), 'x'); }));
    t('a craft released some other way leaves the list with its points', rules({}, () => { const w = make(), h = order(w, ['x', 'y']); ED.run(w, 10); S.release(w, 'x');
      return eq([h.targets.join(''), points(w)].join(), 'y,{}'); }));
    t('each hangar keeps its own list and points', rules({}, () => { const w = make(); S.release(w, 'y'); S.store(w, 'y', 'a', 'a-h1');
      order(w, ['x']); order(w, ['y'], { x: 1100, y: 1000 }, 1); ED.run(w, 10); return eq([points(w, 0), points(w, 1)].join(), '{"x":100},{"y":100}'); }));
    t('leaving needs no free space', rules({ space: 0 }, () => { const w = make([100]); order(w, ['x']);
      ED.run(w, 10); return eq(aboard(w), ''); }));
  });

  groups.push(({ g, t, eq, ED }) => {
    g('Hangar list editing');
    const S = STS.sim;
    const RULES = { range: 500, deploySpeed: 100, space: 1000, cycle: 10, energyRate: 1 };
    /** Runs fn with these hangar numbers, then puts the data back. */
    const rules = (over, fn) => () => {
      const D = STS.data;
      STS.data = Object.assign({}, D, { devices: Object.assign({}, D.devices, { hangar: Object.assign({}, D.devices.hangar, RULES, over) }) });
      try { return fn(); } finally { STS.data = D; }
    };
    // carrier a; craft x, y, z of 300 points each
    const make = () => {
      const spec = (id, i, eq) => ({ id, team: 0, x: 1000 + 100 * i, y: 1000, hull: 'bastion', eq });
      const w = ED.world([spec('a', 0, ['hangar']), spec('x', 1, []), spec('y', 2, []), spec('z', 3, [])], { autonomy: false });
      Object.assign(w.byId.get('a'), { energy: 1000, energyMax: 1000, generation: 0 });
      return w;
    };
    const hangar = w => w.byId.get('a').hangars[0];
    const order = (w, targets, mode = 'takeIn') => Object.assign(hangar(w), { mode, targets: targets.slice(), at: mode === 'deploy' ? { x: 1100, y: 1000 } : null });
    const list = w => hangar(w).targets.join('');
    const points = w => Object.keys(hangar(w).points).sort().map(id => id + hangar(w).points[id]).join(' ');
    const add = (w, id) => S.hangarAppend(w, 'a', 'a-h0', id), move = (w, id, to) => S.hangarMove(w, 'a', 'a-h0', id, to), remove = (w, id) => S.hangarRemove(w, 'a', 'a-h0', id);

    t('an appended craft goes last, and the running cycle goes on', rules({ deploySpeed: 700 }, () => { const w = make(), h = order(w, ['x']);
      ED.run(w, 6); const r = add(w, 'y'), left = h.cycleLeft; ED.run(w, 4);
      return eq([r.ok, left, h.stored.join(''), h.mode].join(), 'true,4,xy,'); }));
    t('moving keeps every entry its points and leaves the cycle running', rules({}, () => { const w = make(), h = order(w, ['x', 'y', 'z']);
      ED.run(w, 14); const r = move(w, 'y', 0), now = [list(w), points(w), h.cycleLeft].join(); ED.run(w, 6); const served = points(w); move(w, 'y', 2);
      return eq([r.ok, now, served, list(w), points(w)].join(), 'true,yxz,x100,6,x100 y100,xzy,x100 y100'); }));
    t('removing loses that entry its points only, and the cycle goes on', rules({}, () => { const w = make(), h = order(w, ['x', 'y', 'z']);
      ED.run(w, 10); move(w, 'y', 0); ED.run(w, 13); const before = points(w), r = remove(w, 'x');
      return eq([before, r.ok, points(w), list(w), h.cycleLeft].join(), 'x100 y100,true,y100,yz,7'); }));
    t('a craft removed and appended again starts from nothing', rules({}, () => { const w = make(); order(w, ['x', 'y']);
      ED.run(w, 10); remove(w, 'x'); add(w, 'x'); return eq([list(w), points(w)].join(), 'yx,'); }));
    t('removing the last entry ends the order', rules({}, () => { const w = make(), h = order(w, ['x']); ED.run(w, 15); remove(w, 'x'); const energy = w.byId.get('a').energy; ED.run(w, 10);
      return eq([h.mode, h.state, h.cycleLeft, list(w), points(w), w.byId.get('a').energy === energy].join(), ',idle,0,,,true'); }));
    t('a deploy list is edited the same way, with craft from this hangar only', rules({}, () => { const w = make(); S.store(w, 'x', 'a', 'a-h0'); S.store(w, 'y', 'a', 'a-h0');
      const h = order(w, ['x'], 'deploy'); ED.run(w, 10);
      const got = [add(w, 'z').ok, add(w, 'y').ok, move(w, 'y', 0).ok, list(w), points(w), remove(w, 'x').ok, list(w), points(w), h.stored.join(''), h.at.x];
      return eq(got.join(), 'false,true,true,yx,x100,true,y,,xy,1100'); }));
    t('refused edits change nothing', rules({}, () => { const w = make(); S.store(w, 'z', 'a', 'a-h0'); order(w, ['x', 'y']); ED.run(w, 1); const before = S.snapshot(w);
      const got = [add(w, 'x'), add(w, 'a'), add(w, 'z'), add(w, 'nobody'), move(w, 'z', 0), move(w, 'x', 2), move(w, 'x', -1), move(w, 'x', 0.5), remove(w, 'z'),
        S.hangarRemove(w, 'a', 'a-h9', 'x'), S.hangarRemove(w, 'nobody', 'a-h0', 'x')].map(r => r.ok);
      return eq([got.some(Boolean), S.snapshot(w) === before].join(), 'false,true'); }));
    t('a hangar without an order, on a wreck or aboard is not edited', rules({}, () => { const w = make(), h = hangar(w);
      const idle = add(w, 'x').ok; order(w, ['x']); S.setCondition(w, 'a', 'destroyed'); const wreck = remove(w, 'x').ok;
      const v = make(); order(v, ['x']); v.byId.get('a').aboard = { carrierId: 'y', hangarId: 'y-h0' }; const inside = remove(v, 'x').ok;
      return eq([idle, wreck, inside, h.targets.join(''), list(v)].join(), 'false,false,false,,x'); }));
  });

  groups.push(({ g, t, eq, ED }) => {
    g('Hangar orders');
    const S = STS.sim;
    const RULES = { range: 500, deploySpeed: 100, space: 1000, cycle: 10, energyRate: 1 };
    /** Runs fn with these hangar numbers, then puts the data back. */
    const rules = (over, fn) => () => {
      const D = STS.data;
      STS.data = Object.assign({}, D, { devices: Object.assign({}, D.devices, { hangar: Object.assign({}, D.devices.hangar, RULES, over) }) });
      try { return fn(); } finally { STS.data = D; }
    };
    // carrier a with two hangars; craft x, y, z of 300 points each
    const make = () => {
      const spec = (id, i, eq) => ({ id, team: 0, x: 1000 + 100 * i, y: 1000, hull: 'bastion', eq });
      const w = ED.world([spec('a', 0, ['hangar', 'hangar']), spec('x', 1, []), spec('y', 2, []), spec('z', 3, [])], { autonomy: false });
      Object.assign(w.byId.get('a'), { energy: 1000, energyMax: 1000, generation: 0 });
      return w;
    };
    const craft = (w, id) => w.byId.get(id);
    const hangar = (w, i = 0) => craft(w, 'a').hangars[i];
    const set = (w, type, params, i = 0, id = 'a') => S.actions.set(w, id, { type, slot: 'hangar:a-h' + i, params });
    const takeIn = (w, targetIds, i) => set(w, 'takeIn', { targetIds }, i);
    const deploy = (w, targetIds, x = 1100, i) => set(w, 'deploy', { targetIds, x, y: 1000 }, i);
    const orders = w => craft(w, 'a').actions.map(a => a.type + ':' + a.state).join(' ');
    const read = (w, i) => { const h = hangar(w, i); return [h.mode, h.targets.join(''), JSON.stringify(h.points), h.cycleLeft].join(); };
    const ended = events => ED.ofType(events, 'ActionEnded').map(e => e.actionType + ':' + e.reason).join(' ');

    t('a take in order starts the hangar, runs, and completes with the list', rules({ deploySpeed: 700 }, () => { const w = make();
      const r = takeIn(w, ['y', 'x', 'y']), set1 = [r.ok, read(w), orders(w)].join(); ED.run(w, 0.2); const running = orders(w);
      w.events.drain(); const events = ED.run(w, 10);
      return eq([set1, running, hangar(w).stored.join(''), read(w), orders(w), ended(events)].join(),
        'true,takeIn,yx,{},0,takeIn:waiting,takeIn:running,yx,,,{},0,,takeIn:completed'); }));
    t('a deploy order releases at its position and completes', rules({ deploySpeed: 700 }, () => { const w = make(); S.store(w, 'x', 'a', 'a-h0');
      const r = deploy(w, ['x'], 1200); w.events.drain(); const events = ED.run(w, 10);
      return eq([r.ok, craft(w, 'x').x, hangar(w).stored.length, orders(w), ended(events)].join(), 'true,1200,0,,deploy:completed'); }));
    t('the same order again adds to the list and leaves the cycle and points', rules({}, () => { const w = make(), first = takeIn(w, ['x', 'y']).action; ED.run(w, 14);
      const r = takeIn(w, ['y', 'z']);
      return eq([r.ok, r.action === first, read(w), craft(w, 'a').actions.length].join(), 'true,true,takeIn,xyz,{\"x\":100},6,1'); }));
    t('a second deploy order adds its craft and moves the position for the whole list', rules({}, () => { const w = make();
      S.store(w, 'x', 'a', 'a-h0'); S.store(w, 'y', 'a', 'a-h0'); deploy(w, ['x'], 1100); ED.run(w, 14); const r = deploy(w, ['y'], 1300);
      return eq([r.ok, read(w), hangar(w).at.x, r.action.params.x].join(), 'true,deploy,xy,{\"x\":100},6,1300,1300'); }));
    t('the other order replaces it, and every point is lost', rules({}, () => { const w = make(); S.store(w, 'z', 'a', 'a-h0'); takeIn(w, ['x']); ED.run(w, 15);
      w.events.drain(); const r = deploy(w, ['z']), events = w.events.drain();
      return eq([r.ok, read(w), orders(w), ended(events)].join(), 'true,deploy,z,{},0,deploy:waiting,takeIn:replaced'); }));
    t('cancelling ends the order with its list, points and cycle', rules({}, () => { const w = make(), a = takeIn(w, ['x', 'y']).action; ED.run(w, 15);
      const r = S.actions.cancel(w, 'a', a.uid), energy = craft(w, 'a').energy; ED.run(w, 20);
      return eq([r.ok, read(w), hangar(w).state, orders(w), craft(w, 'a').energy === energy].join(), 'true,,,{},0,idle,,true'); }));
    t('each hangar has its own order', rules({}, () => { const w = make(); takeIn(w, ['x']); takeIn(w, ['y'], 1);
      return eq([read(w, 0), read(w, 1), craft(w, 'a').actions.length].join(), 'takeIn,x,{},0,takeIn,y,{},0,2'); }));
    t('refused orders give a reason and change nothing', rules({}, () => { const w = make(); S.store(w, 'z', 'a', 'a-h0'); takeIn(w, ['x']); ED.run(w, 1);
      const before = S.snapshot(w);
      const got = [takeIn(w, []), takeIn(w, ['y', 'nobody']), takeIn(w, ['y', 'a']), takeIn(w, ['z']), takeIn(w, ['y'], 9),
        deploy(w, []), deploy(w, ['y']), deploy(w, ['z'], -1), deploy(w, ['z'], NaN), deploy(w, ['z'], 1100, 1),
        set(w, 'takeIn', { targetIds: ['y'] }, 0, 'x'), set(w, 'takeIn', { targetIds: ['y'] }, 0, 'z')];
      return eq([got.map(r => r.reason).join('|'), got.some(r => r.ok), S.snapshot(w) === before].join(), [
        'no craft chosen|unknown target|it cannot take itself in|target is aboard|no such hangar',
        'no craft chosen|it is not in this hangar|position is outside the map|position is outside the map|it is not in this hangar',
        'it has no hangar|it is aboard'].join('|') + ',false,true'); }));
    t('a craft of which nothing is left and a wreck are refused; an enemy is not', rules({}, () => { const w = make();
      craft(w, 'x').removed = true; S.setCondition(w, 'y', 'destroyed'); craft(w, 'z').team = 1;
      return eq([takeIn(w, ['x']).reason, takeIn(w, ['y']).reason, takeIn(w, ['z']).ok].join(), 'nothing of it is left,it is a wreck,true'); }));
    t('a listed craft that is destroyed leaves the list, and the empty order ends', rules({}, () => { const w = make(); takeIn(w, ['x']);
      S.setCondition(w, 'x', 'destroyed'); ED.run(w, 0.2); const a = craft(w, 'a'); return eq([a.hangars[0].mode, a.actions.length].join(), ',0'); }));
    t('a carrier that cannot use its hangar refuses both orders', rules({}, () => ['damaged', 'disabled', 'destroyed'].every(level => {
      const w = make(); S.store(w, 'z', 'a', 'a-h0'); S.setCondition(w, 'a', level);
      return !takeIn(w, ['x']).ok && !deploy(w, ['z']).ok; }) || 'accepted'));
    t('damage to the carrier cancels its order at once', rules({}, () => { const w = make(); takeIn(w, ['x']); w.events.drain();
      S.setCondition(w, 'a', 'damaged');
      return eq([orders(w), ended(w.events.drain()), hangar(w).mode].join(), ',takeIn:cancelled,'); }));
    t('a carrier taken aboard loses its order', rules({}, () => { const w = make(); takeIn(w, ['x']);
      craft(w, 'y').hangars = [{ id: 'y-h0', type: 'hangar', mode: null, targets: [], points: {}, at: null, cycleLeft: 0, state: 'idle', stored: [] }];
      const r = S.store(w, 'a', 'y', 'y-h0');
      return eq([r.ok, orders(w), hangar(w).mode, takeIn(w, ['x']).reason].join(), 'true,,,it is aboard'); }));
    t('removing the last listed craft cancels the order', rules({}, () => { const w = make(); takeIn(w, ['x']); w.events.drain();
      S.hangarRemove(w, 'a', 'a-h0', 'x');
      return eq([orders(w), ended(w.events.drain())].join(), ',takeIn:cancelled'); }));
    t('switched off or offline the order is paused and stays', rules({}, () => { const w = make(), a = craft(w, 'a'); takeIn(w, ['x']);
      a.partsOff = ['a-h0']; ED.run(w, 0.2); const off = orders(w); a.partsOff = []; a.offlineUntil = w.tick + 10; ED.run(w, 0.2);
      const offline = orders(w); ED.run(w, 2);
      return eq([off, offline, orders(w), hangar(w).mode].join(), 'takeIn:paused,takeIn:paused,takeIn:running,takeIn'); }));
    t('the order rows are one per hangar, a switched off one with its reason', rules({}, () => { const w = make(); craft(w, 'a').partsOff = ['a-h1'];
      const rows = S.actions.assignees(w, craft(w, 'a'), 'takeIn');
      return eq(rows.map(r => [r.slot, r.available, r.reason].join()).join(';'), 'hangar:a-h0,true,;hangar:a-h1,false,switched off'); }));
  });

  groups.push(({ g, t, eq, ED }) => {
    g('Hangar command table');
    const S = STS.sim;
    // carrier a with two hangars and a gun; ally x, enemy e
    const make = () => {
      const spec = (id, i, team, eq) => ({ id, team, x: 1000 + 40 * i, y: 1000, hull: 'bastion', eq });
      const w = ED.world([spec('a', 0, 0, ['c1_cannon', 'hangar', 'hangar']), spec('x', 1, 0, []), spec('e', 2, 1, [])], { autonomy: false });
      Object.assign(w.byId.get('a'), { energy: 1000, energyMax: 1000, generation: 0 });
      return w;
    };
    const craft = (w, id) => w.byId.get(id);
    const menu = (w, on) => S.targetMenu(w, 'a', on, true);
    const cell = (w, on, i = 0) => menu(w, on).cells['hangar:a-h' + i].takeIn;
    const take = (w, on, i = 0) => S.chooseTarget(w, 'a', on, 'hangar:a-h' + i, 'takeIn', null, true);
    const list = (w, i = 0) => craft(w, 'a').hangars[i].targets.join('');
    const rows = m => m.rows.map(r => r.slot).filter(s => s.startsWith('hangar:')).join();
    const row = w => S.describeActions(w, craft(w, 'a'), true)[0];

    t('on an ally and on an enemy there is one Take in row per hangar', () => { const w = make();
      return eq(['x', 'e'].map(id => { const m = menu(w, id); return rows(m) + ' ' + m.columns.filter(c => c.type === 'takeIn').length
        + ' ' + cell(w, id).available; }).join('|'), Array(2).fill('hangar:a-h0,hangar:a-h1 1 true').join('|')); });
    t('a craft without a hangar has neither the column nor the rows', () => { const w = make(), m = S.targetMenu(w, 'x', 'e', true);
      return eq([rows(m), m.columns.some(c => c.type === 'takeIn')].join(), ',false'); });
    t('each choice adds to the list of that hangar only', () => { const w = make(), r = [take(w, 'x'), take(w, 'e')].map(o => o.ok);
      return eq([r.join(), list(w), list(w, 1), craft(w, 'a').actions.length, cell(w, 'x').reason, cell(w, 'x', 1).available].join(),
        'true,true,xe,,1,already listed,true'); });
    t('the cell tells the range, and a craft out of range can still be listed', () => { const w = make(); craft(w, 'x').x = 3000;
      const c = cell(w, 'x'); return eq([c.available, c.info.inRange, take(w, 'x').ok, list(w)].join(), 'true,false,true,x'); });
    t('a wreck gets no table, so it cannot be taken in', () => { const w = make(); S.setCondition(w, 'x', 'destroyed');
      return eq([menu(w, 'x'), take(w, 'x').ok].join(), ',false'); });
    t('nothing is offered on a removed wreck or a craft aboard', () => { const w = make(); S.setCondition(w, 'x', 'destroyed'); craft(w, 'x').removed = true;
      S.store(w, 'e', 'a', 'a-h0'); return eq([menu(w, 'x'), menu(w, 'e')].join(), ','); });
    t('a switched off hangar and a damaged carrier give their reason', () => { const w = make(); craft(w, 'a').partsOff = ['a-h1'];
      const off = [cell(w, 'x', 1).reason, cell(w, 'x').available].join(); S.setCondition(w, 'a', 'damaged'); const c = cell(w, 'x');
      return eq([off, c.available, /damaged/.test(c.reason), take(w, 'x').ok].join(), 'switched off,true,false,true,false'); });
    t('looking changes nothing', () => { const w = make(); take(w, 'x'); w.events.drain(); const before = S.snapshot(w);
      menu(w, 'e'); S.selfMenu(w, 'a', true); row(w);
      return eq([S.snapshot(w) === before, w.events.drain().length].join(), 'true,0'); });
    t('own ship: a hangar row cancels its order, and only that one', () => { const w = make(); take(w, 'x'); take(w, 'e', 1);
      const m = S.selfMenu(w, 'a', true), had = m.cells['a-h0'].cancelHangar.available, gun = m.cells['a-w0'].cancelHangar;
      const r = S.chooseSelf(w, 'a', 'a-h0', 'cancelHangar', true), after = S.selfMenu(w, 'a', true).cells['a-h0'].cancelHangar;
      return eq([had, gun, r.ok, list(w), list(w, 1), after.available, after.reason, S.chooseSelf(w, 'a', 'a-h0', 'cancelHangar', true).ok].join(),
        'true,,true,,e,false,no order,false'); });
    t('own ship: an order can be cancelled while a power switch runs', () => { const w = make(); take(w, 'x');
      S.chooseSelf(w, 'a', 'a-w0', 'switchOff', true);
      return eq([!!craft(w, 'a').power, S.chooseSelf(w, 'a', 'a-h0', 'cancelHangar', true).ok, list(w)].join(), 'true,true,'); });
    t('the task list names the hangar, the list and the progress, with a Cancel button', () => { const w = make(); take(w, 'x'); take(w, 'e'); ED.run(w, 4);
      const r = row(w), idle = r.progress; ED.run(w, 6.1); const later = row(w);
      return eq([r.type, r.assignee, r.target, r.state, /cycle 6 s/.test(idle), /x 100\/300/.test(later.progress), r.cancel,
        S.cancelListed(w, 'a', r.kind, r.uid).ok, list(w)].join('|'), 'Take in|Hangar 1|x, e|running|true|true|true|true|'); });
    t('the task list names the deploy position', () => { const w = make(); S.store(w, 'x', 'a', 'a-h1');
      S.actions.set(w, 'a', { type: 'deploy', slot: 'hangar:a-h1', params: { targetIds: ['x'], x: 1100, y: 1000 } });
      const r = row(w); return eq([r.type, r.assignee, /^x .*1100.*1000/.test(r.target)].join(), 'Deploy,Hangar 2,true'); });
  });

  groups.push(({ g, t, eq, ED }) => {
    g('Hangar deploy here table');
    const S = STS.sim;
    // carrier a with two hangars; x, y aboard the first; z outside
    const make = (aboard = ['x', 'y']) => {
      const spec = (id, i, eq) => ({ id, team: 0, x: 1000 + 100 * i, y: 1000, hull: 'bastion', eq });
      const w = ED.world([spec('a', 0, ['hangar', 'hangar']), spec('x', 1, []), spec('y', 2, []), spec('z', 3, [])], { autonomy: false });
      STS.mind.initCraft(w, w.byId.get('a'), 'scout');
      Object.assign(w.byId.get('a'), { energy: 1000, energyMax: 1000, generation: 0 });
      for (const id of aboard) S.store(w, id, 'a', 'a-h0');
      return w;
    };
    const NEAR = { x: 1050, y: 1000 }, FAR = { x: 2000, y: 1000 };
    const craft = (w, id) => w.byId.get(id);
    const hangar = (w, i = 0) => craft(w, 'a').hangars[i];
    const menu = (w, at = NEAR) => S.spaceMenu(w, 'a', at, true);
    const cell = (w, i = 0, at) => menu(w, at).cells['hangar:a-h' + i].deploy;
    const pick = (w, value, at = NEAR, i = 0) => S.chooseSpace(w, 'a', at, 'deploy', value, true, 'hangar:a-h' + i);
    const values = c => c.options.map(o => o.value).join('');
    const read = (w, i) => { const h = hangar(w, i); return [h.mode, h.targets.join(''), h.at && h.at.x].join(); };

    t('one Deploy here row per hangar, beside the craft row', () => { const m = menu(make());
      return eq([m.rows.map(r => r.slot).join(), m.columns.map(c => c.type).join(), !!m.cells.space.deploy, Object.keys(m.cells['hangar:a-h0']).join()].join('|'),
        'space,hangar:a-h0,hangar:a-h1|move,jump,placeMarker,deploy|false|deploy'); });
    t('a craft without a hangar has neither the column nor the rows', () => { const w = make(), m = S.spaceMenu(w, 'z', NEAR, true);
      return eq([m.rows.length, m.columns.some(c => c.type === 'deploy')].join(), '1,false'); });
    t('the choice is the cargo of that hangar, and All when there are several', () => { const w = make();
      return eq([values(cell(w)), cell(w, 1).available, cell(w, 1).reason, values(cell(make(['x'])))].join('|'), 'xy*|false|nothing aboard|x'); });
    t('one craft is ordered to the clicked point', () => { const w = make(), r = pick(w, 'y');
      return eq([r.ok, read(w), craft(w, 'a').actions.map(a => a.type).join()].join(), 'true,deploy,y,1050,deploy'); });
    t('All orders the cargo in the order it was taken in', () => { const w = make(['y', 'x']); pick(w, '*'); return eq(read(w), 'deploy,yx,1050'); });
    t('further choices add to the list; All adds only what is missing', () => { const w = make(); pick(w, 'y'); const marked = cell(w).options.filter(o => /listed/.test(o.label)).map(o => o.value).join();
      pick(w, '*'); return eq([marked, read(w)].join(), 'y,deploy,yx,1050'); });
    t('a point out of range can be chosen, and says so', () => { const w = make(), c = cell(w, 0, FAR);
      return eq([c.available, /out of range/.test(c.lines[0]), c.options.filter(o => /out of range/.test(o.label)).length, pick(w, 'x', FAR).ok, read(w)].join(),
        'true,true,2,true,deploy,x,2000'); });
    t('it replaces a Take in', () => { const w = make(); S.chooseTarget(w, 'a', 'z', 'hangar:a-h0', 'takeIn', null, true);
      const told = cell(w).lines[1]; pick(w, 'x'); return eq([/Take in/.test(told), read(w), craft(w, 'a').actions.length].join(), 'true,deploy,x,1050,1'); });
    t('refused: craft not aboard, a hangar without cargo, switched off, a damaged carrier, debug off', () => { const w = make();
      const got = [pick(w, 'z'), pick(w, 'x', NEAR, 1), pick(w, 'x', NEAR, 9), S.chooseSpace(w, 'a', NEAR, 'deploy', 'x', false, 'hangar:a-h0'),
        S.chooseSpace(w, 'a', NEAR, 'deploy', 'x', true)];
      craft(w, 'a').partsOff = ['a-h0']; const off = cell(w).reason; got.push(pick(w, 'x'));
      craft(w, 'a').partsOff = []; S.setCondition(w, 'a', 'damaged'); got.push(pick(w, 'x'));
      return eq([got.some(r => r.ok), off, hangar(w).mode, craft(w, 'a').actions.length].join(), 'false,switched off,,0'); });
    t('a clicked point outside the map is clamped', () => { const w = make(); pick(w, 'x', { x: -50, y: 1000 }); return eq(read(w), 'deploy,x,0'); });
    t('looking changes nothing', () => { const w = make(); w.events.drain(); const before = S.snapshot(w); menu(w);
      return eq([S.snapshot(w) === before, w.events.drain().length].join(), 'true,0'); });
  });

  groups.push(({ g, t, eq, ED }) => {
    g('Hangar carrier');
    const S = STS.sim;
    const RULES = { range: 500, deploySpeed: 100, space: 1000, cycle: 10, energyRate: 1 };
    /** Runs fn with these hangar numbers, then puts the data back. */
    const rules = (over, fn) => () => {
      const D = STS.data;
      STS.data = Object.assign({}, D, { devices: Object.assign({}, D.devices, { hangar: Object.assign({}, D.devices.hangar, RULES, over) }) });
      try { return fn(); } finally { STS.data = D; }
    };
    // carriers a and b, then craft x and y of 300 points; x is aboard a, and y is listed to be taken in
    const make = () => {
      const spec = (id, i, eq) => ({ id, team: 0, x: 1000 + 100 * i, y: 1000, hull: 'bastion', eq });
      const w = ED.world([spec('a', 0, ['hangar']), spec('b', 1, ['hangar']), spec('x', 2, []), spec('y', 3, [])], { autonomy: false });
      for (const id of ['a', 'b']) Object.assign(w.byId.get(id), { energy: 1000, energyMax: 1000, generation: 0 });
      S.store(w, 'x', 'a', 'a-h0');
      Object.assign(w.byId.get('a').hangars[0], { mode: 'takeIn', targets: ['y'] });
      ED.run(w, 15);
      w.events.drain();
      return w;
    };
    const craft = (w, id) => w.byId.get(id);
    const hangar = (w, id = 'a') => craft(w, id).hangars[0];
    const read = w => { const h = hangar(w); return [h.mode, h.state, h.cycleLeft, h.targets.join(''), JSON.stringify(h.points), h.stored.join('')].join(); };
    const lost = (w, id) => craft(w, id).condition + ' ' + craft(w, id).removed;
    const locked = level => rules({}, () => { const w = make(); S.setCondition(w, 'a', level); const energy = craft(w, 'a').energy; ED.run(w, 20);
      return eq([read(w), S.release(w, 'x').ok, S.store(w, 'y', 'a', 'a-h0').ok, lost(w, 'x'), craft(w, 'a').energy === energy].join(),
        ',idle,0,,{},x,false,false,intact false,true'); });

    t('the case starts with a craft aboard and a cycle half run', rules({}, () => eq(read(make()), 'takeIn,working,5,y,{"y":100},x')));
    t('a damaged carrier ends its order and keeps its cargo locked in', locked('damaged'));
    t('a disabled carrier ends its order and keeps its cargo locked in', locked('disabled'));
    t('a carrier damaged while in bloom does the same', rules({}, () => { const w = make(); S.setCondition(w, 'a', 'bloom'); const fine = !!hangar(w).mode;
      S.harmInBloom(w, 'a', 'damaged'); return eq([fine, hangar(w).mode, S.release(w, 'x').ok].join(), 'true,,false'); }));
    t('a destroyed carrier takes its cargo with it', rules({}, () => { const w = make(); S.setCondition(w, 'a', 'destroyed'); const events = w.events.drain();
      const told = ED.ofType(events, 'ConditionChanged').filter(e => e.craftId === 'x').map(S.logLine).join();
      return eq([read(w), lost(w, 'x'), lost(w, 'a'), /x .*carrier/.test(told), S.release(w, 'x').ok, w.aboard.length].join(),
        ',idle,0,,{},x,destroyed true,destroyed false,true,false,1'); }));
    t('cargo is lost at any depth, also inside a damaged carrier and a wreck', rules({}, () => { const w = make();
      S.store(w, 'a', 'b', 'b-h0'); const x = craft(w, 'x'); S.setCondition(w, 'x', 'damaged'); S.setCondition(w, 'b', 'destroyed');
      const v = make(); S.setCondition(v, 'x', 'destroyed'); S.setCondition(v, 'a', 'destroyed');
      return eq([lost(w, 'a'), lost(w, 'x'), lost(v, 'x'), x.aboard.carrierId].join(), 'destroyed true,destroyed true,destroyed true,a'); }));
    t('a reactor that consumes the carrier takes the cargo too', rules({}, () => { const w = make(); S.setCondition(w, 'a', 'bloom'); ED.run(w, STS.data.rules.reactorBloom.active);
      return eq([craft(w, 'a').condition, lost(w, 'x')].join(), 'destroyed,destroyed true'); }));
    t('a damaged craft that is taken in can still be deployed', rules({}, () => { const w = make(); S.release(w, 'x'); S.setCondition(w, 'x', 'damaged');
      return eq([S.store(w, 'x', 'b', 'b-h0').ok, S.release(w, 'x').ok].join(), 'true,true'); }));
    t('an offline carrier resets the points, also with nothing to serve, and keeps the order', rules({}, () => { const w = make(); craft(w, 'y').x = 3000;
      hangar(w).points = { y: 100 }; craft(w, 'a').offlineUntil = w.tick + 20; ED.run(w, 0.1); const off = read(w); craft(w, 'y').x = 1300; ED.run(w, 12);
      return eq([off, hangar(w).stored.join(''), hangar(w).points.y].join(), 'takeIn,noEnergy,0,y,{},x,x,100'); }));
    t('switching the hangar off resets the points and stops it until it is on again', rules({}, () => { const w = make(), a = craft(w, 'a');
      const r = S.switchParts(w, 'a', ['a-h0'], 'off'); ED.run(w, 0.1); const busy = read(w), energy = a.energy; ED.run(w, 20); const off = [hangar(w).state, a.energy === energy].join();
      S.switchParts(w, 'a', ['a-h0'], 'on'); ED.run(w, STS.data.equipment.c1_cannon.powerOnTime + 9); const before = hangar(w).points.y; ED.run(w, 2);
      return eq([r.ok, busy, off, before, hangar(w).points.y].join(), 'true,takeIn,off,0,y,{},x,off,true,,100'); }));
    t('the power parts and the console list a hangar as a part', rules({}, () => { const w = make(), a = craft(w, 'a');
      const row = S.powerParts(a).filter(p => p.kind === 'hangar').map(p => p.id).join();
      a.partsOff = ['a-h0']; const tile = S.combatView.components(w, a).parts.find(p => p.partId === 'a-h0');
      return eq([row, tile && tile.state].join(), 'a-h0,off'); }));
    t('a hangar is not among the parts switched off to save energy', () => { const w = make();
      return eq(S.partsToSwitchOff(w, craft(w, 'a')).includes('a-h0'), false); });
  });

  groups.push(({ g, t, eq, ED }) => {
    g('Hangar bloom');
    const S = STS.sim;
    const ACTIVE = () => STS.data.rules.reactorBloom.active, FUSE = () => STS.data.rules.reactorBloom.fuse;
    // carriers a (inside b when nested), cargo x and y aboard a; e is an enemy far off
    const make = () => {
      const spec = (id, x, eq, hull, team) => ({ id, team: team || 0, x, y: 1000, hull: hull || 'bastion', eq });
      const w = ED.world([spec('a', 1000, ['hangar']), spec('b', 1500, ['hangar']), spec('x', 2000, ['hangar'], 'raptor'), spec('y', 2500, []),
        spec('z', 2800, [], 'firefly'), spec('e', 3900, [], 'bastion', 1)], { autonomy: false });
      S.store(w, 'x', 'a', 'a-h0'); S.store(w, 'y', 'a', 'a-h0'); w.events.drain();
      return w;
    };
    const craft = (w, id) => w.byId.get(id);
    const state = (w, ids) => ids.split('').map(id => craft(w, id).condition[0] + (craft(w, id).removed ? '-' : '+')).join(' ');
    const bloom = (w, id) => S.setCondition(w, id, 'bloom');
    const balls = events => ED.ofType(events, 'CraftExploded');

    t('at consumption the carrier disintegrates with everything inside', () => { const w = make(); bloom(w, 'x');
      ED.run(w, ACTIVE() - 0.1); const before = state(w, 'axy'), events = ED.run(w, 0.1);
      const told = ED.ofType(events, 'ConditionChanged').map(S.logLine);
      return eq([before, state(w, 'axy'), craft(w, 'x').bloom.consumed, told.some(l => /a .*reactor of x/.test(l)), balls(events).length].join(),
        'i+ b+ i+,d- d- d-,true,true,0'); });
    t('the ball explodes where the carrier was, with the carried craft danger zones', () => { const w = make(), a = craft(w, 'a'); bloom(w, 'x'); a.x = 1100; a.y = 1200;
      craft(w, 'z').x = 1100; craft(w, 'z').y = 1200; craft(w, 'z').radius = 0;
      ED.run(w, ACTIVE()); const at = [a.x, a.y], events = ED.run(w, FUSE() - ACTIVE()), ball = balls(events)[0], x = craft(w, 'x'), dz = x.hullDef.dangerZone;
      return eq([balls(events).length, ball.craftId, ball.kind, ball.x === at[0] && ball.y === at[1], Math.hypot(at[0] - 1100, at[1] - 1200) < 30,
        ball.smallRadius === dz.small, ball.largeRadius === dz.large, ball.removed.join(), x.bloom.exploded].join(), '1,x,bloom,true,true,true,true,z,true'); });
    t('two carriers deep, the outermost carrier and everything inside go', () => { const w = make(); S.store(w, 'a', 'b', 'b-h0'); bloom(w, 'x');
      const events = ED.run(w, FUSE()), ball = balls(events)[0];
      return eq([state(w, 'baxy'), balls(events).length, ball.craftId, ball.x].join(), 'd- d- d- d-,1,x,1500'); });
    t('a carried carrier that blooms takes its own cargo too', () => { const w = make(); S.release(w, 'y'); S.release(w, 'x'); S.store(w, 'y', 'x', 'x-h0'); S.store(w, 'x', 'a', 'a-h0'); bloom(w, 'x');
      ED.run(w, ACTIVE()); return eq(state(w, 'axy'), 'd- d- d-'); });
    t('the first bloom to be consumed wins: an earlier cargo over its carrier and other cargo', () => { const w = make(); bloom(w, 'y'); ED.run(w, 2); bloom(w, 'a'); bloom(w, 'x');
      const events = ED.run(w, FUSE() + 5); return eq([balls(events).map(e => e.craftId).join(), craft(w, 'a').bloom, craft(w, 'x').bloom].join(), 'y,,'); });
    t('the first bloom to be consumed wins: an earlier carrier over its cargo', () => { const w = make(); bloom(w, 'a'); ED.run(w, 2); bloom(w, 'x');
      const events = ED.run(w, FUSE() + 5); return eq([balls(events).map(e => e.craftId).join(), craft(w, 'x').bloom, state(w, 'x')].join(), 'a,,d-'); });
    t('consumed on the same tick, the carrier wins over its cargo', () => { const w = make(); bloom(w, 'x'); bloom(w, 'a');
      return eq(balls(ED.run(w, FUSE())).map(e => e.craftId).join(), 'a'); });
    t('a blooming craft deployed in time saves the carrier', () => { const w = make(), h = craft(w, 'a').hangars[0]; bloom(w, 'x'); ED.run(w, ACTIVE() - 0.1);
      const r = S.release(w, 'x', { x: 1000, y: w.height - 100 }); ED.run(w, FUSE());
      return eq([r.ok, state(w, 'ay'), state(w, 'x'), h.stored.join('')].join(), 'true,i+ i+,d+,y'); });
    t('a damaged or disabled carrier changes nothing inside: the craft carry on and the bloom runs its course', () => {
      const bad = [];
      for (const level of ['damaged', 'disabled']) {
        const w = make(), y = craft(w, 'y'); bloom(w, 'x'); S.setCondition(w, 'a', level);
        y.energy = 0; y.generation = 1; y.energyMax = 100; const sw = S.switchParts(w, 'x', ['x-h0'], 'off').ok;
        ED.run(w, ACTIVE() - 0.1); const before = [state(w, 'xy'), y.energy > 0, craft(w, 'x').partsOff.join()].join();
        const events = ED.run(w, FUSE() - ACTIVE() + 0.1), got = [sw, before, state(w, 'axy'), balls(events).map(e => e.craftId + e.kind).join()].join();
        if (got !== 'true,b+ i+,true,x-h0,d- d- d-,xbloom') bad.push(level + ': ' + got);
      }
      return eq(bad.join('; '), ''); });
    t('a carrier destroyed with an ordinary explosion takes a blooming craft before it blooms', () => { const w = make(); bloom(w, 'x'); ED.run(w, 5);
      S.debugHull(w, craft(w, 'a'), 'explode'); const events = w.events.drain().concat(ED.run(w, FUSE()));
      return eq([balls(events).map(e => e.craftId + ' ' + e.kind).join(), state(w, 'x'), craft(w, 'x').bloom].join(), 'a explosion,d-,'); });
    t('a battle is not decided while a carried bloom or its ball is pending', () => { const w = make(); bloom(w, 'x');
      for (const id of 'byz') S.setCondition(w, id === 'y' ? 'b' : id, 'destroyed');
      const before = S.outcome(w); ED.run(w, ACTIVE()); const ball = S.outcome(w); ED.run(w, FUSE() - ACTIVE());
      return eq([before, ball, S.outcome(w).winner].join(), ',,1'); });
  });

  groups.push(({ g, t, eq, ED }) => {
    g('Hangar victory');
    const S = STS.sim;
    // team 0: carriers a and b (no weapons) and the armed craft x. team 1: the unarmed carrier c and craft d.
    const make = () => {
      const spec = (id, i, team, eq) => ({ id, team, x: 500 + 300 * i, y: 1000, hull: 'bastion', eq });
      return ED.world([spec('a', 0, 0, ['hangar']), spec('b', 1, 0, ['hangar']), spec('x', 2, 0, ['c1_cannon', 'hangar']), spec('c', 3, 1, ['hangar']), spec('d', 4, 1, [])], { autonomy: false });
    };
    const put = (w, id, into) => S.store(w, id, into, into + '-h0');
    const alive = w => S.survivors(w).map(c => c.id).sort().join('');
    const result = w => { const r = S.outcome(w); return r ? r.winner + ' ' + r.reason : 'undecided'; };
    const kill = (w, ids) => ids.split('').forEach(id => S.setCondition(w, id, 'destroyed'));

    t('a craft aboard a working carrier of its own team counts, at any depth', () => { const w = make(); put(w, 'x', 'a'); put(w, 'a', 'b');
      return eq([alive(w), result(w)].join(), 'abcdx,undecided'); });
    t('a craft aboard an enemy does not count, so its side can be eliminated', () => { const w = make(); put(w, 'd', 'a'); const one = [alive(w), result(w)].join();
      put(w, 'c', 'b'); return eq([one, alive(w), result(w)].join(), 'abcx,undecided,abx,0 eliminated'); });
    t('every carrier around it must be its own: one enemy layer is enough', () => { const out = [];
      const w = make(); put(w, 'x', 'a'); put(w, 'a', 'c'); out.push(alive(w));              // own carrier inside an enemy
      const v = make(); put(v, 'x', 'c'); put(v, 'c', 'a'); out.push(alive(v));              // enemy carrier inside an own one
      return eq(out.join(), 'bcd,abd'); });
    t('locked in a damaged or disabled carrier it does not count, also deeper in', () => {
      const got = ['damaged', 'disabled'].map(level => { const w = make(); put(w, 'x', 'a'); put(w, 'a', 'b'); S.setCondition(w, 'b', level); return alive(w); });
      return eq(got.join(), 'bcd,bcd'); });
    t('a carrier in bloom still works until a hull hit damages it', () => { const w = make(); put(w, 'x', 'a'); S.setCondition(w, 'a', 'bloom'); const before = alive(w);
      S.harmInBloom(w, 'a', 'damaged'); return eq([before, alive(w)].join(), 'abcdx,abcd'); });
    t('an offline carrier and a switched off hangar can work again', () => { const w = make(); put(w, 'x', 'a'); const a = w.byId.get('a');
      a.offlineUntil = w.tick + 100; a.partsOff = ['a-h0']; return eq(alive(w), 'abcdx'); });
    t('a carried armed craft that counts keeps a battle from being a stalemate', () => { const w = make(); put(w, 'x', 'a'); const before = result(w);
      S.setCondition(w, 'a', 'damaged'); return eq([before, result(w)].join(), 'undecided,null stalemate'); });
    t('a destroyed carrier ends its side with everything inside', () => { const w = make(); put(w, 'x', 'a'); put(w, 'a', 'b'); kill(w, 'b');
      return eq([alive(w), result(w)].join(), 'cd,1 eliminated'); });
    t('the runner counts carried craft by the same rule, in battle order', () => { const w = make(); put(w, 'x', 'a'); put(w, 'd', 'b');
      const value = new Map('abxcd'.split('').map(id => [id, 10]));
      const teams = [0, 1].map(() => ({ alive: 0, armed: 0, destroyed: 0, valueLeft: 0, byHull: { bastion: { alive: 0 } } }));
      const every = STS.runner.countCraft(w, teams, value).map(c => c.id).join('');
      const row = r => [r.alive, r.armed, r.destroyed, r.valueLeft, r.byHull.bastion.alive].join(' ');
      return eq([every, row(teams[0]), row(teams[1])].join(), 'abxcd,3 1 0 30 3,1 0 0 10 1'); });
  });

  groups.push(({ g, t, eq, ED }) => {
    g('Hangar retargeting');
    const S = STS.sim;
    const gear = ['c1_cannon', 'energy_converter'];
    // a is taken into b, then b into c; e is an enemy, f a friend of a
    const make = opts => ED.world([{ id: 'a', team: 0, x: 1000, y: 1000, hull: 'bastion', eq: gear },
      { id: 'b', team: 0, x: 1050, y: 1000, hull: 'bastion', eq: gear.concat('hangar') },
      { id: 'c', team: 0, x: 1100, y: 1000, hull: 'bastion', eq: ['hangar'] },
      { id: 'e', team: 1, x: 1300, y: 1000, hull: 'bastion', eq: gear.concat('c1_cannon') },
      { id: 'f', team: 0, x: 1000, y: 1100, hull: 'bastion', eq: gear }], Object.assign({ autonomy: false }, opts));
    const order = (w, id, type, params, slot) => S.actions.set(w, id, { type, params, slot });
    const take = w => S.store(w, 'a', 'b', 'b-h0');
    const task = (w, id, component, payload, action) => STS.mind.placeTask(w, w.byId.get(id),
      { id: 'x', action: { type: action || 'none' }, deadline: 60 }, component, payload).inst;

    t('a 32 s aim taken at 22 s needs 10 s more', () => { const w = make(), gun = w.byId.get('e').weapons[0];
      S.assignTarget(w, 'e', 0, 'a'); Object.assign(gun, { state: 'aiming', aimRemaining: 32, aimTotal: 32 }); ED.run(w, 22); take(w);
      const kept = [gun.target, gun.state, Math.round(gun.aimRemaining), gun.aimTotal].join(); ED.run(w, 9.8); const late = gun.state; ED.run(w, 0.4);
      return eq([kept, late, gun.state !== 'aiming'].join(), 'b,aiming,10,32,aiming,true'); });
    t('a running charge, a cooldown, a kept aim and the limits go on', () => { const w = make(), [g0, g1] = w.byId.get('e').weapons;
      Object.assign(g0, { target: 'a', state: 'charging', chargeRemaining: 1.5, holdRange: 700, minChance: 5 });
      Object.assign(g1, { target: 'a', state: 'cooldown', cooldown: 4, aimed: true }); w.events.drain(); take(w);
      const lost = ED.ofType(w.events.drain(), 'ChargeCancelled').length;
      return eq([lost, g0.target, g0.state, g0.chargeRemaining, g0.holdRange, g0.minChance, g1.target, g1.state, g1.cooldown, g1.aimed].join(),
        '0,b,charging,1.5,700,5,b,cooldown,4,true'); });
    t('a shooting order follows with its counts', () => { const w = make(), e = w.byId.get('e');
      order(w, 'e', 'shootTimes', { targetId: 'a', times: 3 }, 'weapon:e-w0'); const act = e.actions[0]; act.progress.shots = 2; take(w); ED.run(w, 1);
      return eq([e.actions[0] === act, act.params.targetId, act.progress.shots, e.weapons[0].target].join(), 'true,b,2,b'); });
    t('a transfer follows with its aim and the amount already given', () => { const w = make(), f = w.byId.get('f'), v = f.converters[0];
      w.byId.get('a').energy = 0; w.byId.get('b').energy = 0; order(w, 'f', 'transferAmount', { targetId: 'a', amount: 1000 }, 'converter:f-cv0');
      const act = f.actions[0]; act.progress.given = 40; Object.assign(v, { state: 'aiming', aimRemaining: 1.5 }); take(w);
      return eq([v.target, v.state, v.aimRemaining, act.params.targetId, act.progress.given].join(), 'b,aiming,1.5,b,40'); });
    t('a finished transfer ends and does not start on the carrier', () => { const w = make(), f = w.byId.get('f'), v = f.converters[0];
      w.byId.get('a').energy = 0; order(w, 'f', 'transfer', { targetId: 'a' }, 'converter:f-cv0'); Object.assign(v, { state: 'halted', halted: 'full' }); take(w);
      return eq([f.actions.length, v.target].join(), '0,'); });
    t('Keep distance follows the carrier', () => { const w = make(), e = w.byId.get('e');
      order(w, 'e', 'keepDistance', { targetId: 'a', distance: 200 }); take(w); ED.run(w, 1);
      return eq(e.actions.map(x => x.type + ' ' + x.params.targetId).join(), 'keepDistance b'); });
    t('nested: everything follows to the outer carrier', () => { const w = make(), e = w.byId.get('e');
      order(w, 'e', 'shoot', { targetId: 'a' }, 'weapon:e-w0'); e.weapons[0].aimRemaining = 7; take(w); const r = S.store(w, 'b', 'c', 'c-h0');
      return eq([r.ok, e.weapons[0].target, e.actions[0].params.targetId, e.weapons[0].aimRemaining].join(), 'true,c,c,7'); });
    t('the carrier drops what it had on the craft', () => { const w = make(), b = w.byId.get('b');
      w.byId.get('a').energy = 0; order(w, 'b', 'shoot', { targetId: 'a' }, 'weapon:b-w0'); order(w, 'b', 'transfer', { targetId: 'a' }, 'converter:b-cv0');
      order(w, 'b', 'keepDistance', { targetId: 'a', distance: 200 }); take(w);
      const first = [b.actions.length, b.weapons[0].target, b.converters[0].target].join();
      b.weapons[0].target = 'e'; S.assignTarget(w, 'b', 0, 'c'); S.store(w, 'c', 'b', 'b-h0');   // without an order
      return eq([first, b.weapons[0].target].join(), '0,,,'); });
    t('a wreck is not taken in: what still names it stays as it was', () => { const w = make(), gun = w.byId.get('e').weapons[0];
      S.assignTarget(w, 'e', 0, 'a'); S.setCondition(w, 'a', 'destroyed'); const r = take(w); return eq([r.ok, gun.target].join(), 'false,a'); });
    t('AI tasks follow, and the carrier ends those on the craft', () => { const w = make({ autonomy: true }), e = w.byId.get('e'), b = w.byId.get('b');
      const mine = task(w, 'e', 'weaponGroup:G1', { kind: 'attack', targetId: 'a' }, 'attackTarget'); mine.hits = 2;
      const own = task(w, 'b', 'hull', { kind: 'keepDistance', targetId: 'a', distance: 200 }); take(w);
      return eq([e.mind.tasks['weaponGroup:G1'][0] === mine, mine.payload.targetId, mine.hits, e.weapons[0].target,
        b.mind.tasks.hull.includes(own), b.actions.length].join(), 'true,b,2,b,false,0'); });
    t('markers stay with the craft taken in: Team, Counted dead and markers about it', () => { const w = make({ autonomy: true }), M = STS.mind, f = w.byId.get('f');
      const team = M.addMarker(w, f, 'team', null, { targetId: 'a' });
      const dead = M.addMarker(w, f, 'countedDead', null, { targetId: 'a' });
      const cover = M.addMarker(w, f, 'cover', [900, 900], { targetId: 'a', assignees: ['f', 'a'] }); take(w); S.step(w);
      return eq([team.assignees.join(' '), dead.assignees.join(' '), cover.targetId, cover.assignees.join(' '),
        M.countedDead(w, f.team, 'a'), M.countedDead(w, f.team, 'b'), STS.view.fxMath.teamLinks(w, STS.view.fxMath.overlayMarkers(w, null)).length].join(), 'f a,a,a,f a,true,false,0'); });
    t('a marker task about the craft is not passed to the carrier', () => { const w = make({ autonomy: true }), e = w.byId.get('e');
      const mark = task(w, 'e', 'marker', { kind: 'marker', markerType: 'countedDead', targetId: 'a' }, 'markDead'); take(w);
      return eq(mark.payload.targetId, 'a'); });
  });

  groups.push(({ g, t, eq, ED }) => {
    g('Hangar ticking');
    const S = STS.sim;
    const make = () => ED.world([{ id: 'a', team: 0, x: 1000, y: 1000, hull: 'bastion', eq: ['c1_cannon', 'c1_shield'] },
      { id: 'b', team: 0, x: 1200, y: 1000, hull: 'bastion', eq: ['hangar'] },
      { id: 'c', team: 0, x: 1400, y: 1000, hull: 'bastion', eq: ['hangar'] }], { autonomy: false });
    // a is taken into b, then b into c: two carriers deep
    const nest = w => { S.store(w, 'a', 'b', 'b-h0'); S.store(w, 'b', 'c', 'c-h0'); return w.byId.get('a'); };
    const close = (x, y) => Math.abs(x - y) < 1e-9;

    t('a craft aboard generates energy and pays its upkeep', () => { const w = make(), a = nest(w);
      a.energy = 10; a.generation = 3; const use = S.energyUse(w, a); ED.run(w, 1);
      return (use > 0 && close(a.energy, 10 + 3 - use)) || JSON.stringify([use, a.energy]); });
    t('it goes offline when it cannot pay and comes back', () => { const w = make(), a = nest(w);
      a.energy = 0; a.generation = 0; w.events.drain(); const ev = ED.run(w, 2 + STS.data.rules.energy.offlineSeconds);
      return eq([ED.ofType(ev, 'CraftOffline')[0].craftId, ED.ofType(ev, 'CraftOnline')[0].craftId].join(), 'a,a'); });
    t('power switching ordered aboard finishes, one switch after the other', () => { const w = make(), a = nest(w);
      S.actions.set(w, 'a', { type: 'switchOff', params: { partIds: ['a-w0'] } });
      S.actions.set(w, 'a', { type: 'switchOff', params: { partIds: ['a-s0'] }, slot: 'power:second' });
      ED.run(w, 2 * STS.data.equipment.c1_cannon.powerOnTime + 1);
      return eq([a.partsOff.slice().sort().join(' '), a.actions.length, a.shield.max].join(), 'a-s0 a-w0,0,0'); });
    t('a cooldown runs out', () => { const w = make(), gun = w.byId.get('a').weapons[0];
      Object.assign(gun, { state: 'cooldown', cooldown: 4 }); nest(w); ED.run(w, 3.9); const before = gun.state; ED.run(w, 0.2);
      return eq([before, gun.state, gun.cooldown].join(), 'cooldown,idle,0'); });
    t('a shield recharges after the wait since the last hit, and is paid for', () => { const w = make(), a = w.byId.get('a');
      a.shield = Object.assign({}, a.shield, { integrity: 1 }); a.lastHitTick = 0; nest(w);
      const delay = STS.data.rules.shield.regenDelay; ED.run(w, delay - 1); const waiting = a.shield.integrity, idle = S.energyUse(w, a);
      ED.run(w, 3);
      return (waiting === 1 && a.shield.integrity > 1 && S.energyUse(w, a) > idle) || JSON.stringify([waiting, a.shield.integrity, idle, S.energyUse(w, a)]); });
    t('a craft taken aboard while moving pays no movement energy', () => { const w = make(), a = w.byId.get('a');
      a.hullDef = Object.assign({}, a.hullDef, { moveUpkeep: 2 }); const still = S.energyUse(w, a);
      S.orderMove(w, 'a', 3000, 1000); const moving = S.energyUse(w, a); nest(w); a.energy = 10; a.generation = 3; ED.run(w, 1);
      return (close(moving, still + 2) && close(a.energy, 10 + 3 - still)) || JSON.stringify([still, moving, a.energy]); });
  });

  groups.push(({ g, t, eq, ED }) => {
    g('Hangar storing');
    const S = STS.sim;
    const gear = ['c1_cannon', 'energy_converter'];
    const make = opts => ED.world([{ id: 'a', team: 0, x: 1000, y: 1000, hull: 'bastion', eq: gear.concat('hangar') },
      { id: 'b', team: 0, x: 1200, y: 1000, hull: 'bastion', eq: ['hangar'] },
      { id: 'e', team: 1, x: 1600, y: 1000, hull: 'bastion', eq: gear }], Object.assign({ autonomy: false }, opts));
    const order = (w, id, type, params, slot) => S.actions.set(w, id, { type, params, slot });
    const busy = () => { const w = make(), a = w.byId.get('a'); w.byId.get('b').energy = 0;
      order(w, 'a', 'move', { x: 3000, y: 1000 }); order(w, 'a', 'shoot', { targetId: 'e' }, 'weapon:a-w0');
      order(w, 'a', 'transfer', { targetId: 'b' }, 'converter:a-cv0');
      Object.assign(a.hangars[0], { mode: 'takeIn', targets: ['b'], points: { b: 5 }, cycleLeft: 3, state: 'working' }); ED.run(w, 2); return w; };
    t('a stored craft drops its orders, targets, movement and hangar jobs', () => { const w = busy(), a = w.byId.get('a'), h = a.hangars[0];
      const was = [a.actions.length, !!a.dest, a.weapons[0].target, a.converters[0].target].join(); S.store(w, 'a', 'b', 'b-h0');
      return eq([was, a.actions.length, a.dest, a.speed, a.vx, a.weapons[0].target, a.weapons[0].state, a.converters[0].target, h.mode, h.targets.length, JSON.stringify(h.points), h.cycleLeft, h.state].join(),
        '3,true,e,b,0,,0,0,,idle,,,0,{},0,idle'); });
    t('it stays where it was, does nothing and orders no move while the orders end', () => { const w = busy(), a = w.byId.get('a'); w.events.drain();
      S.store(w, 'a', 'b', 'b-h0'); const x = a.x, ev = w.events.drain(); const later = ED.run(w, 30).filter(e => e.shooterId === 'a' || e.craftId === 'a');
      return eq([ED.ofType(ev, 'MoveOrdered').length, ED.ofType(ev, 'MoveCancelled')[0].reason, a.x === x, later.length].join(), '0,stored,true,0'); });
    t('a running charge is lost and a cooldown is kept', () => { const w = make(), a = w.byId.get('a'), gun = a.weapons[0];
      Object.assign(gun, { target: 'e', state: 'charging', chargeRemaining: 1 }); w.events.drain(); S.store(w, 'a', 'b', 'b-h0');
      const lost = ED.ofType(w.events.drain(), 'ChargeCancelled')[0]; S.release(w, 'a'); Object.assign(gun, { target: 'e', state: 'cooldown', cooldown: 4 }); S.store(w, 'a', 'b', 'b-h0');
      return eq([lost.reason, /taken aboard/.test(S.logLine(lost)), gun.state, gun.cooldown, gun.target].join(), 'stored,true,cooldown,4,'); });
    t('tasks end without starting the next', () => { const w = make({ autonomy: true }), a = w.byId.get('a'), def = { id: 'x', action: { type: 'none' }, deadline: 60 };
      STS.mind.placeTask(w, a, def, 'hull', { kind: 'move', point: [3000, 1000] }); STS.mind.placeTask(w, a, def, 'hull', { kind: 'move', point: [100, 100] });
      const was = a.mind.tasks.hull.length; S.store(w, 'a', 'b', 'b-h0');
      return eq([was, Object.values(a.mind.tasks).flat().length, a.actions.length, a.dest].join(), '2,0,0,'); });
    t('shots in flight at it miss; misses and other shots are left alone', () => { const w = make(), shot = (id, targetId, hit) =>
        ({ id, targetId, hit, shooterId: 'e', weaponId: 'e-w0', from: { x: 1600, y: 1000 }, to: { x: 1000, y: 1000 }, speed: 100, firedAt: 0, arrivesAt: 6 });
      w.projectiles.push(shot('p1', 'a', true), shot('p2', 'a', false), shot('p3', 'b', true)); S.store(w, 'a', 'b', 'b-h0');
      return eq(w.projectiles.map(p => [p.hit, !!p.huge].join(':')).join(), 'false:true,false:false,true:false'); });
    t('it takes no order but switching its parts', () => { const w = make(); S.store(w, 'a', 'b', 'b-h0');
      const no = [order(w, 'a', 'move', { x: 500, y: 500 }), order(w, 'a', 'shoot', { targetId: 'e' }, 'weapon:a-w0'), order(w, 'a', 'transfer', { targetId: 'b' }, 'converter:a-cv0'),
        S.orderMove(w, 'a', 500, 500), S.assignTarget(w, 'a', 0, 'e'), S.assignAllyTarget(w, 'a', 0, 'b'), STS.mind.changeRole(w, 'a', 'frontline')];
      const power = order(w, 'a', 'switchOff', { partIds: ['a-w0'] }).ok, menu = S.selfMenu(w, 'a', true);
      return eq([no.map(r => r.reason === 'it is aboard').join(), power, menu.cells['a-w0'].switchOn !== undefined, menu.cells.hull.explode.available,
        S.actions.assignees(w, w.byId.get('a'), 'move')[0].reason].join(), 'true,true,true,true,true,true,true,true,true,false,it is aboard'); });
    t('a running power switch ordered by the player goes on', () => { const w = make(), a = w.byId.get('a');
      order(w, 'a', 'switchOff', { partIds: ['a-w0'] }); const running = !!a.power; S.store(w, 'a', 'b', 'b-h0');
      return eq([running, !!a.power, a.actions.map(x => x.type).join()].join(), 'true,true,switchOff'); });
    t('it cannot be targeted', () => { const w = make(); S.store(w, 'a', 'b', 'b-h0');
      const got = [order(w, 'e', 'shoot', { targetId: 'a' }, 'weapon:e-w0'), order(w, 'e', 'keepDistance', { targetId: 'a', distance: 100 }),
        order(w, 'e', 'transfer', { targetId: 'a' }, 'converter:e-cv0'), S.assignTarget(w, 'e', 0, 'a'), S.assignAllyTarget(w, 'e', 0, 'a')];
      return eq([got.map(r => r.reason).join(), S.targetMenu(w, 'e', 'a', true)].join(), Array(5).fill('target is aboard').join() + ','); });
  });

  groups.push(({ g, t, eq, ED }) => {
    const M = () => STS.mind, near9 = (a, b) => Math.abs(a - b) < 1e-9;
    g('ED S19 evaluator');
    t('curve: clamped at both ends, linear between, and a step at equal x', () => { const p = [[0, 10], [10, 20]], s = [[0, 0], [5, 0], [5, 10], [9, 10]];
      return eq([M().curve(p, -3), M().curve(p, 5), M().curve(p, 30), M().curve(s, 5), M().curve(s, 6)].join(), '10,15,20,0,10'); });

    const me = { config: { role: 'scout' } };
    const objs = [{ id: 'o1', pos: [100, 0] }, { id: 'o2', pos: [300, 0] }];
    const marks = [{ id: 'm1', pos: [100, 0], range: 50, value: 1 }, { id: 'm2', pos: [0, 0], range: 50, value: 2 }];
    /** Runs fn with test.* inputs and sets registered, then takes them out again. */
    const withTest = fn => () => {
      const inputs = M().registerInputs({ 'test.yes': { type: 'bool', read: () => true }, 'test.x': { type: 'number', read: c => c.x }, 'test.by': { type: 'number', read: () => 2 },
        'test.none': { type: 'number', read: () => null }, 'test.obj': { type: 'number', read: c => c.candidate.pos[0] } });
      const sets = M().registerSets({ 'test.objs': () => objs, 'test.empty': () => [], 'test.marks': () => marks });
      try { return fn(); } finally { inputs(); sets(); }
    };
    const run = (f, extra) => M().evaluate([Object.assign({ id: 'f', label: 'F' }, f)], Object.assign({ craft: { pos: [0, 0] }, me }, extra));
    const values = r => r.lines.map(l => l.value).join();

    t('flat: value when true, a zero line when false, not inverts', withTest(() => eq([
      values(run({ kind: 'flat', input: 'test.yes', value: 15 })), run({ kind: 'flat', input: 'test.yes', not: true, value: 15 }).lines.length,
      values(run({ kind: 'flat', input: 'test.yes', not: true, value: 15, showNa: true }))].join('|'), '15|1|0')));
    t('perObject gives one line per object, countZero only when none is within', withTest(() => eq([
      values(run({ kind: 'perObject', query: 'test.objs', value: 15 })), values(run({ kind: 'countZero', query: 'test.empty', value: -100 })),
      values(run({ kind: 'countZero', query: 'test.objs', within: 200, value: 50 })), values(run({ kind: 'countZero', query: 'test.objs', within: 50, value: 50 }))].join('|'), '15,15|-100|0|50')));
    t('curve: per object by distance from the craft, or from the point; zero lines are left out', withTest(() => {
      const f = { kind: 'curve', query: 'test.objs', points: [[0, -30], [300, 0]] };
      return eq([values(run(f)), values(run(f, { point: [300, 0] }))].join('|'), '-20|-10,-30'); }));
    t('areaCurve: signed border distance times value, only the strongest marker counts', withTest(() => {
      const r = run({ kind: 'areaCurve', query: 'test.marks', points: [[-100, -40], [100, 0]] });
      return eq([values(r), r.lines[0].objectId, r.lines[0].why.x].join(), '-60,m2,-50'); }));
    t('curveOf scales by a second input; a missing reading gives whenMissing, else a zero line', withTest(() => eq([
      values(run({ kind: 'curveOf', input: 'test.x', points: [[0, 0], [10, 20]], scaleBy: 'test.by' }, { x: 5 })),
      values(run({ kind: 'curveOf', input: 'test.none', points: [[0, 0], [1, 1]], whenMissing: -7 })),
      run({ kind: 'curveOf', input: 'test.none', points: [[0, 0], [1, 1]] }).lines[0].na].join(), '20,-7,true')));
    t('valueFrom multiplies input, scale and scaleBy', withTest(() => eq(run({ kind: 'valueFrom', input: 'test.x', scale: 0.5, scaleBy: 'test.by' }, { x: 30 }).total, 30)));
    t('curveOfEach gives one line per object from an obj input', withTest(() => eq(values(run({ kind: 'curveOfEach', query: 'test.objs', input: 'test.obj', points: [[0, 0], [1000, 100]] })), '10,30')));
    t('one factor is capped at +-100, per factor sum, and the cap is recorded', withTest(() => {
      const a = run({ kind: 'flat', input: 'test.yes', value: -200 }), b = run({ kind: 'perObject', query: 'test.objs', value: 80 });
      return eq([a.total, b.total, b.lines[2].why.raw, b.lines[2].why.limit].join(), '-100,100,160,100'); }));
    t('debugReasons, custom tasks and a raised maxFactor are not held at 100', withTest(() => {
      const f = { kind: 'flat', input: 'test.yes', value: -200 }, raised = { config: { role: 'scout', roleConst: { scout: { 'c:maxFactor': 150 } } } };
      return eq([run(Object.assign({}, f, { id: 'debugReasons' })).total, run(f, { custom: true }).total, run(f, { me: raised }).total].join(), '-200,-200,-150'); }));
    t('weight multiplies the lines after the cap, and why carries kind, input and key', withTest(() => {
      const r = run({ kind: 'flat', input: 'test.yes', value: 200, weight: 0.5 }, { keyBase: 'g:x/factors' }), w = r.lines[0].why;
      return eq([r.total, w.kind, w.input, w.weight, w.key].join(), '50,flat,test.yes,0.5,g:x/factors/f'); }));
    const best = { kind: 'bestOf', query: 'test.objs', factors: [{ id: 'far', label: 'Far', kind: 'curveOf', input: 'test.obj', points: [[0, 0], [1000, 100]] }] };
    t('bestOf adds only the best object\u2019s lines, remembers it and lists every total', withTest(() => {
      const ctx = { craft: { pos: [0, 0] }, me, collect: [] }, r = M().evaluate([Object.assign({ id: 'f', label: 'F' }, best)], ctx);
      return eq([r.total, r.lines.map(l => l.id).join(' '), ctx.bestObject.id, ctx.collect[0].candidates.map(c => c.total).join(' ')].join(), '30,f f.far,o2,10 30'); }));
    t('bestOf: a tie goes to the first, no object leaves a zero line', withTest(() => { const ctx = { craft: { pos: [0, 0] }, me };
      M().evaluate([Object.assign({ id: 'f', label: 'F' }, best, { factors: [] })], ctx);
      return ctx.bestObject.id === 'o1' && values(run(Object.assign({}, best, { query: 'test.empty', factors: [{ id: 'n', label: 'N', kind: 'flat', input: 'test.yes', value: 5 }] }))) === '0'; }));
    const message = fn => { try { fn(); } catch (e) { return e.message; } return 'no error'; };
    t('an unknown name or factor kind throws with the name', withTest(() => eq([message(() => run({ kind: 'flat', input: 'craft.foo', value: 1 })),
      message(() => run({ kind: 'perObject', query: 'nobody', value: 1 })), message(() => M().lookup('planners', 'fly')), message(() => M().lookup('cancels', 'never')), message(() => run({ kind: 'odd' }))].map((m, i) => m.includes(['craft.foo', 'nobody', 'fly', 'never', 'odd'][i])).join(),
      'true,true,true,true,true')));
    t('a name cannot be registered twice', withTest(() => eq(message(() => M().registerSets({ 'test.objs': () => [] })).includes('test.objs'), true)));
    t('roleStatus lists what a role names and no registry has', () => { const reg = M().registries.inputs, id = 'craft.energyFraction', had = reg[id];
      delete reg[id];
      try { const s = M().roleStatus('scout'); return (!s.ready && s.missing.inputs.includes(id) && ['inputs', 'sets', 'planners', 'cancels'].every(k => Array.isArray(s.missing[k]))) || JSON.stringify(s); }
      finally { if (had) reg[id] = had; } });
  });

  groups.push(({ g, t, eq, ED }) => {
    const M = () => STS.mind;
    const setup = (others = [], seed) => {
      const w = ED.world([{ id: 'me', team: 0, x: 1000, y: 1000, eq: ['c1_cannon', 'c1_cannon'] }].concat(others), { autonomy: false, seed });
      for (const c of w.crafts) M().initCraft(w, c);
      return { w, me: w.crafts[0], snap: () => M().snapshot(w, w.crafts[0]) };
    };
    const foe = (id, x) => ({ id, team: 1, x, y: 1000 });
    g('ED S20 snapshot');
    t('settings come from the role data; overrides apply without touching the shared config', () => { const { w, me } = setup(), before = me.config;
      const a = me.mind.settings; M().initCraft(w, me, 'scout', { 'c:overguarding': 2 });
      return eq([a.evaluationRadius, a.intelligence, a.preferredRange, a.overguarding, me.mind.settings.overguarding, JSON.stringify(before.roleConst)].join(), '1000,20,500,1,2,{}'); });
    t('groups are numbered in equipment order and each has a task queue', () => { const { me } = setup();
      return eq(M().groupsOf(me).map(x => x.id).join() + '|' + Object.keys(me.mind.tasks).join(), 'G1,G2|hull,marker,power,weaponGroup:G1,weaponGroup:G2'); });
    t('strength follows energy and is 0 offline', () => { const { w, me } = setup(), p = me.equipment.reduce((n, id) => n + STS.data.equipment[id].cost, me.hullDef.cost);
      const at = f => { me.energy = f * me.energyMax; return M().strengthOf(w, me, me); };
      const got = [at(0.2), at(0.35), at(0.5)]; me.offlineUntil = 10; got.push(at(1));
      return eq(got.map(v => v.toFixed(3)).join(), [0, Math.sqrt(p / 2), Math.sqrt(p), 0].map(v => v.toFixed(3)).join()); });
    t('odds weigh by distance; no enemy gives no odds', () => { const a = setup(), b = setup([Object.assign(foe('e', 1300), { eq: ['c1_cannon', 'c1_cannon'] })]);
      b.me.mind.settings.evaluationRadius = 2000; const near = b.snap().odds; b.w.crafts[1].x = 2200;
      return eq([a.snap().odds === undefined, near.toFixed(2), b.snap().odds.toFixed(2)].join(), 'true,0.50,0.80'); });
    t('the radius filters ships; destroyed ships are left out', () => { const { w, snap } = setup([foe('e', 1900), foe('f', 2100)]);
      const a = snap().enemies.map(e => e.id).join(); w.crafts[1].condition = 'destroyed'; return eq(a + '|' + snap().enemies.length, 'e|0'); });
    t('inDanger needs a near enemy and a low shield; no shield is never in danger', () => { const { w, me, snap } = setup([foe('e', 1500)]);
      const got = [snap().inDanger, snap().enemyNear]; me.shield = { max: 100, integrity: 20 }; got.push(snap().inDanger);
      w.crafts[1].x = 1800; got.push(snap().inDanger, snap().enemyNear); return eq(got.join(), 'false,true,true,false,false'); });
    t('shot queries read the shot log relative to the thinking craft', () => { const { w, snap } = setup([foe('e', 1300)]);
      w.tick = 500; w.shotLog.push({ tick: 250, shooterId: 'e', targetId: 'me', shooterTeam: 1 });
      const e = snap().enemies[0]; return eq([e.shotUsWithin(30), e.shotUsWithin(20), e.shotAlliesWithin(30), e.shotByAllies(30)].join(), 'true,false,false,false'); });
    t('the snapshot changes nothing and draws no random number', () => { const a = setup([foe('e', 1300)], 7), b = setup([foe('e', 1300)], 7), before = STS.sim.snapshot(a.w);
      a.snap(); return STS.sim.snapshot(a.w) === before && a.w.random() === b.w.random(); });

    g('ED S21 markers');
    t('a marker is stored, numbered and announced', () => { const { w, me } = setup(); w.events.drain();
      const m = M().addMarker(w, me, 'scoutedSafe', [1000, 1000]);
      return eq([m.id, w.markers.length, m.range, m.deadlineTick, w.events.drain()[0].type].join(), 'mk1,1,400,1200,MarkerPlaced'); });
    t('it expires at the deadline tick with an event', () => { const { w, me } = setup(); M().addMarker(w, me, 'scoutedSafe', [0, 0], { lifetime: 1 });
      const early = ED.run(w, 0.9), n = w.markers.length, late = ED.run(w, 0.1);
      return eq([ED.ofType(early, 'MarkerExpired').length, n, ED.ofType(late, 'MarkerExpired').length, w.markers.length].join(), '0,1,1,0'); });
    t('only the own team knows it, when its area reaches the radius', () => { const { w, me } = setup([foe('e', 1000)]);
      M().addMarker(w, me, 'scoutedSafe', [2100, 1000], { range: 200 }); M().addMarker(w, me, 'scoutedSafe', [2100, 1000], { range: 50 });
      return eq([M().knownMarkers(w, me, 1000).map(m => m.id).join(), M().knownMarkers(w, w.crafts[1], 1000).length, M().snapshot(w, me).markers.length].join(), 'mk1,0,1'); });
    t('borderDistance is negative inside the area', () => eq([M().borderDistance([0, 0], { pos: [100, 0], range: 150 }), M().borderDistance([0, 0], { pos: [100, 0], range: 40 })].join(), '-50,60'));
    t('each marker set filters by type and assignee', () => { const { w, me, snap } = setup();
      for (const [type, assignees] of [['scoutedSafe'], ['takePosition'], ['powerDraw', ['me']], ['powerDraw', ['other']]]) M().addMarker(w, me, type, [1000, 1000], { assignees });
      const ctx = snap(); return eq(['safeMarkers', 'positionMarkers', 'knownPowerDrawMarkers', 'powerDrawMarkers'].map(s => M().queryObjects(s, ctx).map(m => m.id).join(' ')).join(), 'mk1,mk2,mk3 mk4,mk3'); });
    t('an unknown or unimplemented type throws', () => { const { w, me } = setup();
      return ['nothing', 'rally'].every(type => { try { M().addMarker(w, me, type, [0, 0]); return false; } catch (e) { return true; } }); });
  });

  groups.push(({ g, t, eq, ED }) => {
    const M = () => STS.mind;
    const setup = (foeX, eqp = ['c1_cannon', 'c1_cannon']) => {
      const w = ED.world([{ id: 'me', team: 0, x: 1000, y: 1000, eq: eqp }].concat(foeX ? [{ id: 'e', team: 1, x: foeX, y: 1000 }] : []), { autonomy: false });
      for (const c of w.crafts) M().initCraft(w, c);
      const me = w.crafts[0];
      return { w, me, read: (id, args) => M().readInput(id, args, M().snapshot(w, me)) };
    };
    const task = taskId => ({ taskId });
    g('ED S22 craft inputs');
    t('always is true and inCover is false in open space', () => { const { read } = setup(); return eq([read('always'), read('craft.inCover')].join(), 'true,false'); });
    t('energyFraction and recharging read the craft', () => { const { me, read } = setup(); me.energy = me.energyMax / 4;
      const a = [read('craft.energyFraction'), read('craft.recharging')]; me.mind.recharging = true; return eq(a.concat(read('craft.recharging')).join(), '0.25,false,true'); });
    t('inDanger and enemyNear agree with the snapshot', () => { const { w, me, read } = setup(1500); me.shield = { max: 100, integrity: 20 };
      const ctx = M().snapshot(w, me); return eq([read('craft.inDanger'), ctx.inDanger, read('craft.enemyNear'), ctx.enemyNear].join(), 'true,true,true,true'); });
    t('preservationNeeded: the recharge latch or danger, not a near enemy alone', () => { const { me, read } = setup(1500);
      const a = [read('craft.preservationNeeded')]; me.mind.recharging = true; a.push(read('craft.preservationNeeded')); me.mind.recharging = false;
      me.shield = { max: 100, integrity: 20 }; a.push(read('craft.preservationNeeded')); return eq(a.join(), 'false,true,true'); });
    t('hasOrder per component; any weapon group counts', () => { const { me, read } = setup(), both = () => [read('craft.hasOrder', { component: 'hull' }), read('craft.hasOrder', { component: 'weaponGroup' })].join();
      const a = both(); me.mind.tasks['weaponGroup:G2'].push(task('x')); const b = both(); me.mind.tasks.hull.push(task('y'));
      return eq([a, b, both()].join(' '), 'false,false false,true true,true'); });
    t('hasTask looks in every queue', () => { const { me, read } = setup(); me.mind.tasks.power.push(task('p'));
      return eq([read('craft.hasTask', { task: 'p' }), read('craft.hasTask', { task: 'q' })].join(), 'true,false'); });
    t('chargingUp for either charge task', () => { const { me, read } = setup(), a = [read('craft.chargingUp')];
      for (const id of ['chargeUp', 'restockChargeUp']) { me.mind.tasks.hull = [task(id)]; a.push(read('craft.chargingUp')); }
      return eq(a.join(), 'false,true,true'); });
    t('hasOtherMove ignores drawing energy', () => { const { me, read } = setup(); me.mind.tasks.hull = [task('drawEnergy')];
      const a = read('craft.hasOtherMove'); me.mind.tasks.hull.push(task('y')); return eq([a, read('craft.hasOtherMove')].join(), 'false,true'); });
    t('the four settings are read from the craft', () => { const { me, read } = setup(); Object.assign(me.mind.settings, { intelligence: 11, opportunism: 2, caution: 3, aggression: 4 });
      return eq(['intelligence', 'opportunism', 'caution', 'aggression'].map(k => read('craft.' + k)).join(), '11,2,3,4'); });
    t('authority is the mind setting', () => { const { me, read } = setup(); me.mind.settings.authority = 3; return eq(read('craft.authority'), 3); });
    t('A1: a craft has authority 1 unless the player set it, and no role setting for it', () => eq([ED.world([{ id: 'a', team: 0, x: 500, y: 500 }]).byId.get('a').authority,
      ED.world([{ id: 'a', team: 0, x: 500, y: 500, cfg: { authority: 2.5 } }]).byId.get('a').authority, STS.data.decisions.roleParams.some(p => p.k === 'authority')].join(), '1,2.5,false'));
    t('A1: authority survives a role change', () => { const w = ED.world([{ id: 'a', team: 0, x: 500, y: 500, cfg: { authority: 3 } }]), c = w.byId.get('a');
      STS.mind.initCraft(w, c, 'frontline'); return eq([c.config.role, c.mind.settings.authority, c.config.authority].join(), 'frontline,3,3'); });
    t('A1: authority from 0 to 3 is accepted and kept; anything else is refused', () => { const F = STS.fleet, fleet = F.buyHull([], 'firefly', 1000, 'a').crafts;
      const got = [0, 1.05, 3, -0.1, 3.1, NaN, '2', null].map(v => F.setConfig(fleet, 'a', { authority: v }).ok);
      const set = F.setConfig(fleet, 'a', { authority: 2 }).crafts;
      return eq([got.join(), F.setConfig(set, 'a', { role: 'frontline' }).crafts[0].config.authority, F.cloneCraft(set, 'a', 1000, 'b').crafts[1].config.authority, F.readConfig(set[0].config).authority].join(';'),
        'true,true,true,false,false,false,false,false;2;2;2'); });
    t('A1: loadout files keep authority and refuse a bad one', () => { const B = STS.blueprint, doc = B.fromHull(Object.keys(STS.data.hulls)[0]);
      const read = v => B.parse(JSON.stringify(Object.assign({}, doc, { config: { role: 'scout', authority: v } })));
      return eq([read(2.5).ok && read(2.5).doc.config.authority, read(4).ok].join(), '2.5,false'); });
    t('A1: authority scales flat and per-object factors', () => { const w = ED.world([{ id: 'a', team: 0, x: 500, y: 500, cfg: { authority: 3 } }, { id: 'e', team: 1, x: 700, y: 500 }], { autonomy: false }), me = w.byId.get('a'); STS.mind.initCraft(w, me);
      const factors = [{ id: 'f', label: 'f', kind: 'flat', input: 'always', value: 10, scaleBy: 'craft.authority' }, { id: 'p', label: 'p', kind: 'perObject', query: 'enemies', value: -5, scaleBy: 'craft.authority' }];
      const got = STS.mind.evaluate(factors, Object.assign(STS.mind.snapshot(w, me), { me, custom: true }));
      return eq(got.lines.map(l => l.value).join(), '30,-15'); });
    const TRAITS = ['caution', 'aggression', 'opportunism'];
    t('A2: a craft has caution, aggression and opportunism 1 unless the player set them; they are not role constants', () => { const d = STS.data.decisions;
      const got = cfg => { const c = ED.world([{ id: 'a', team: 0, x: 500, y: 500, cfg }]).byId.get('a'); return TRAITS.map(k => c[k]).join(); };
      return eq([got({}), got({ caution: 0, aggression: 2.5, opportunism: 3 }), TRAITS.filter(k => k in d.numbers || d.roleConstants.includes(k)).length,
        STS.mind.validateOverrides('scout', { 'c:caution': 2 }).length].join(';'), '1,1,1;0,2.5,3;0;1'); });
    t('A2: the three values are read in battle and survive a role change', () => { const w = ED.world([{ id: 'a', team: 0, x: 500, y: 500, cfg: { caution: 2, aggression: 0.5, opportunism: 3 } }]), c = w.byId.get('a');
      STS.mind.initCraft(w, c, 'frontline'); const read = k => c.mind.settings[k];
      return eq(TRAITS.map(read).concat(TRAITS.map(k => c.config[k])).join(), '2,0.5,3,2,0.5,3'); });
    t('A2: values from 0 to 3 are accepted, kept and copied; anything else is refused', () => { const F = STS.fleet, fleet = F.buyHull([], 'firefly', 1000, 'a').crafts;
      return eq(TRAITS.map(k => { const set = F.setConfig(fleet, 'a', { [k]: 2 }).crafts;
        return [[0, 3, -0.1, 3.1, NaN, '2', null].map(v => F.setConfig(fleet, 'a', { [k]: v }).ok ? 1 : 0).join(''),
          F.cloneCraft(set, 'a', 1000, 'b').crafts[1].config[k], F.readConfig(set[0].config)[k], F.canLaunch([Object.assign({}, fleet[0], { config: { role: 'scout', [k]: 4 } })], 1000).errors.length].join(); }).join(';'),
        Array(3).fill('1100000,2,2,1').join(';')); });
    t('A2: loadout and scenario files keep the three values and refuse a bad one', () => { const B = STS.blueprint, doc = B.fromHull(Object.keys(STS.data.hulls)[0]);
      const load = config => B.parse(JSON.stringify(Object.assign({}, doc, { config })));
      const ship = config => B.parse(JSON.stringify(B.make('scenario', 's', { map: B.newMap(), ships: [{ hull: 'firefly', team: 0, x: 500, y: 500, heading: 0, config }] })));
      return eq(TRAITS.map(k => { const ok = { role: 'scout', [k]: 2.5 }; return [load(ok).doc.config[k], load({ role: 'scout', [k]: 4 }).ok, ship(ok).doc.ships[0].config[k]].join(); }).join(';'),
        Array(3).fill('2.5,false,2.5').join(';')); });
    t('A2: opportunism scales target value by the craft that thinks', () => { const value = opportunism => { const w = ED.world([{ id: 'a', team: 0, x: 500, y: 500, cfg: { opportunism } }, { id: 'e', team: 1, x: 700, y: 500 }], { autonomy: false }), me = w.byId.get('a');
        STS.mind.initCraft(w, me); const f = STS.data.decisions.tasks.attackTarget.action.candidateFactors.find(x => x.scaleBy === 'craft.opportunism');
        return STS.mind.evaluate([f], Object.assign(STS.mind.snapshot(w, me), { me, custom: true, candidate: STS.mind.snapshot(w, me).enemies[0] })).lines[0].value; };
      return eq([value(0), value(2) / value(1)].join(), '0,2'); });
    // ---------- stats: Aggression, Caution, Focus (docs/ai/AI.md 3.4) ----------
    const statScore = (goalId, cfg, state = {}) => { const w = ED.world([{ id: 'a', team: 0, x: 500, y: 500, cfg }, { id: 'e', team: 1, x: 700, y: 500 }], { autonomy: false }), me = w.byId.get('a');
      STS.mind.initCraft(w, me); me.mind.recharging = !!state.recharging;
      const ctx = Object.assign(STS.mind.snapshot(w, me), { me, goalId }); if (state.inDanger) ctx.inDanger = true;
      return STS.mind.evaluate(STS.data.decisions.goals[goalId].factors, ctx).lines; };
    const lineOf = (lines, id) => lines.filter(l => l.id === id).reduce((n, l) => n + l.value, 0);
    t('S1: Aggression moves the attack goals and adds nothing at 1', () => eq(['engage', 'basicAttack', 'skirmish', 'detachmentFire']
      .map(g => [0, 1, 3].map(aggression => Math.sign(lineOf(statScore(g, { aggression }), 'aggression'))).join()).join(';'), Array(4).fill('-1,0,1').join(';')));
    t('S2: Aggression applies the same while recharging or in danger', () => eq([{}, { recharging: true }, { inDanger: true }]
      .map(st => lineOf(statScore('engage', { aggression: 3 }, st), 'aggression')).join(), '30,30,30'));
    t('S3: Caution scales the danger line of Self preserving and never the shut-off', () => { const at = (caution, id) => lineOf(statScore('selfPreserve', { caution }, { inDanger: true }), id);
      const base = at(1, 'danger');
      return eq([at(0, 'danger'), at(0.3, 'danger') / base, at(0, 'noNeed') === at(3, 'noNeed')].map(v => typeof v === 'number' ? Math.round(v * 10) / 10 : v).join(), '0,0.3,true'); });
    t('S4: Focus is 0 unless set, and is read from the craft', () => { const { me, read } = setup(); const c = ED.world([{ id: 'a', team: 0, x: 500, y: 500 }]).byId.get('a');
      me.mind.settings.focus = 2; return eq([c.focus, read('craft.focus')].join(), '0,2'); });
    t('S5: the winner of a thinking cycle is remembered for a factor to read, until the role changes', () => {
      const w = ED.world([{ id: 'a', team: 0, x: 500, y: 500 }], { autonomy: false }), me = w.byId.get('a'); STS.mind.initCraft(w, me);
      const goal = { id: 'g', factors: [{ id: 'base', label: 'base', kind: 'flat', input: 'always', value: 50 }, { id: 'f', label: 'f', kind: 'flat', input: 'craft.wasLastGoal', value: 10, scaleBy: 'craft.focus' }], tasks: [] };
      me.mind.settings.focus = 3;
      const bonus = () => lineOf(STS.mind.think(w, me, { goals: [goal], tasks: {} }).goals[0].lines, 'f');
      const got = [bonus(), bonus()];
      me.mind.nextRole = { roleId: 'frontline', byId: 'a' }; STS.mind.applyNextRole(w, me); got.push(me.mind.lastGoalId);
      return eq(got.join(), '0,30,'); });
    // ---------- distant markers, clearing and changing markers, Responsiveness and Energy independence ----------
    const markerSetup = () => { const w = ED.world([{ id: 'a', team: 0, x: 500, y: 500 }, { id: 'b', team: 0, x: 600, y: 500 }], { autonomy: false }), a = w.byId.get('a'), b = w.byId.get('b');
      STS.mind.initCraft(w, a); STS.mind.initCraft(w, b); a.mind.settings.evaluationRadius = 100;
      return { w, a, b, add: (pos, opts) => STS.mind.addMarker(w, a, 'scoutedSafe', pos, Object.assign({ range: 50 }, opts)),
        act: (id, type, params) => STS.sim.actions.set(w, id, { type, params }) }; };
    t('K1: a marker beyond the radius is sensed only as a point on the border toward it', () => { const s = markerSetup(); s.add([900, 500]); s.add([620, 500]);
      const c = STS.mind.snapshot(s.w, s.a);
      return eq([c.markers.length, c.distantMarkers.length, c.distantMarkers[0].pos.join(), c.distantMarkers[0].range].join('|'), '1|1|600,500|0'); });
    t('K2: only an assigned craft clears or changes a marker; the creator gets no right by placing it', () => { const s = markerSetup(), m = s.add([900, 500], { assignees: ['b'] });
      const got = [s.act('a', 'clearMarker', { markerId: m.id }).ok, s.act('a', 'modifyMarker', { markerId: m.id, value: 2 }).ok,
        s.act('b', 'modifyMarker', { markerId: m.id, value: 2, data: { stage: 1 } }).ok, m.value, m.data.stage, s.act('b', 'clearMarker', { markerId: m.id }).ok, s.w.markers.length];
      return eq(got.join(), 'false,false,true,2,1,true,0'); });
    t('K3: several markers are cleared in one go and a placing task is left alone', () => { const s = markerSetup(), ids = [1, 2, 3].map(() => s.add([900, 500], { assignees: ['a'] }).id);
      s.a.mind.tasks.marker.push({ uid: 99, taskId: 'placeMarker' });
      for (const markerId of ids) s.act('a', 'clearMarker', { markerId });
      return eq([s.w.markers.length, s.a.mind.tasks.marker.length].join(), '0,1'); });
    t('K4: Responsiveness and Energy independence are 1 unless set, and are read from the craft', () => { const c = ED.world([{ id: 'a', team: 0, x: 500, y: 500 }]).byId.get('a'), { me, read } = setup();
      Object.assign(me.mind.settings, { responsiveness: 2, energyIndependence: 3 });
      return eq([c.responsiveness, c.energyIndependence, read('craft.responsiveness'), read('craft.energyIndependence')].join(), '1,1,2,3'); });
    t('markerRecency at 0, 30, 60 s and never', () => { const { w, me, read } = setup(), a = [read('craft.markerRecency')]; w.tick = 600;
      for (const at of [600, 300, 0]) { me.mind.lastMarkAt = at; a.push(read('craft.markerRecency')); }
      return eq(a.concat(read('craft.markerRecency', { cooldown: 120 })).join(), '1,0,0.5,1,0.5'); });
    t('allHaveTargets needs a target on every weapon, and a weapon', () => { const { me, read } = setup(), a = [read('craft.groups.allHaveTargets')];
      me.weapons[0].target = 'e'; a.push(read('craft.groups.allHaveTargets')); me.weapons[1].target = 'e'; a.push(read('craft.groups.allHaveTargets'));
      return eq(a.concat(setup(0, []).read('craft.groups.allHaveTargets')).join(), 'false,false,true,false'); });
    t('depleting while generation does not exceed upkeep', () => { const { me, read } = setup(), a = [read('craft.depleting')];
      me.generation = 100; a.push(read('craft.depleting')); me.generation = STS.sim.energyUse({ tick: 0, dt: 0.1 }, me); a.push(read('craft.depleting'));
      return eq(a.join(), 'true,false,true'); });
  });

  groups.push(({ g, t, eq, ED }) => {
    const M = () => STS.mind;
    const setup = (foeX) => {
      const w = ED.world([{ id: 'me', team: 0, x: 1000, y: 1000, eq: ['c1_cannon'] }, { id: 'gen', team: 0, x: 1100, y: 1000, eq: ['energy_converter'] }]
        .concat(foeX ? [{ id: 'e', team: 1, x: foeX, y: 1000 }] : []), { autonomy: false });
      for (const c of w.crafts) M().initCraft(w, c);
      const me = w.crafts[0], gen = w.crafts[1];
      return { w, me, gen, read: (id, args) => M().readInput(id, args, M().snapshot(w, me)),
        mark: (type, x, range, assignees) => M().addMarker(w, gen, type, [x, 1000], { range, assignees }) };
    };
    g('ED S23 power inputs');
    t('lingeringScouted needs no enemy, and craft and destination in scouted areas', () => { const a = setup(), b = setup(1500), got = [a.read('craft.lingeringScouted')];
      for (const x of [a, b]) x.mark('scoutedSafe', 1000, 100);
      got.push(a.read('craft.lingeringScouted'), b.read('craft.lingeringScouted'));
      a.me.mind.tasks.hull.push({ taskId: 'x', payload: { point: [2000, 1000] } }); got.push(a.read('craft.lingeringScouted'));
      return eq(got.join(), 'false,true,false,false'); });
    t('the reference target and its distance in preferred ranges', () => { const a = setup(1750), got = [a.read('craft.referenceTarget.exists'), a.read('craft.referenceTarget.relativeDistance')];
      a.me.weapons[0].target = 'e'; got.push(a.read('craft.referenceTarget.exists'), a.read('craft.referenceTarget.relativeDistance'));
      return eq(got.map(String).join(), 'false,null,true,1.5'); });
    t('powerOffWhileRecharging: recharging, parts to switch off and no enemy near', () => { const a = setup(), b = setup(1500), got = [a.read('craft.powerOffWhileRecharging')];
      a.me.mind.recharging = b.me.mind.recharging = true; got.push(a.read('craft.powerOffWhileRecharging'), b.read('craft.powerOffWhileRecharging'));
      a.me.partsOff = M().groupsOf(a.me).map(x => x.weapon.id); got.push(a.read('craft.powerOffWhileRecharging'));
      return eq(got.join(), 'false,true,false,false'); });
    t('powerSourceRange: 400 u to the border at speed 8.33', () => { const a = setup(); a.me.maxSpeed = 8.33;
      const none = a.read('craft.powerSourceRange'); a.mark('powerDraw', 1500, 100);
      return eq([none, a.read('craft.powerSourceRange').toFixed(3), a.read('craft.powerSourceRange', { seconds: 40 }).toFixed(3)].map(String).join(), 'null,0.600,1.200'); });
    t('nearestPowerSource takes the closest border among power area types', () => { const a = setup();
      a.mark('scoutedSafe', 1000, 100); a.mark('powerDraw', 1600, 100); a.mark('supplyZone', 1500, 100);
      return eq(M().nearestPowerSource(M().snapshot(a.w, a.me)).id, 'mk3'); });
    t('inPowerArea only inside an own power area', () => { const a = setup(), got = [a.read('craft.inPowerArea')]; a.mark('powerDraw', 1200, 100);
      got.push(a.read('craft.inPowerArea')); a.mark('supplyArrived', 1050, 100); got.push(a.read('craft.inPowerArea'));
      return eq(got.join(), 'false,false,true'); });
    t('gettingCharged: an assigned converter aimed at the craft inside the area, also while aiming', () => { const a = setup();
      a.mark('powerDraw', 1000, 100, ['gen']); const got = [a.read('craft.gettingCharged')];
      STS.sim.assignAllyTarget(a.w, 'gen', 0, 'me'); got.push(a.read('craft.gettingCharged'), a.gen.converters[0].state !== 'beam');
      a.me.x = 800; got.push(a.read('craft.gettingCharged'), M().fedByGenerator(a.w, a.me, false));
      return eq(got.join(), 'false,true,true,false,true'); });
    t('gettingCharged ignores a converter whose craft the marker does not name', () => { const a = setup();
      a.mark('powerDraw', 1000, 100, ['other']); STS.sim.assignAllyTarget(a.w, 'gen', 0, 'me'); return eq(a.read('craft.gettingCharged'), false); });
  });

  groups.push(({ g, t, eq, ED }) => {
    const M = () => STS.mind;
    const setup = () => {
      const w = ED.world([{ id: 'me', team: 0, x: 1000, y: 1000, eq: ['c1_cannon'] }, { id: 'e', team: 1, x: 1300, y: 1000 }, { id: 'a', team: 0, x: 1000, y: 1400 }], { autonomy: false });
      for (const c of w.crafts) M().initCraft(w, c);
      const me = w.crafts[0], base = () => M().snapshot(w, me), read = (id, ctx, args) => M().readInput(id, args, ctx);
      const at = p => M().pointContext(base(), p);
      const on = () => M().candidateContext(base(), base().enemies[0], M().groupsOf(me)[0]);
      const grp = () => M().groupContext(base(), M().groupsOf(me)[0]);
      return { w, me, base, read, at, on, grp };
    };
    g('ED S24 spatial inputs');
    t('point.borderDistance near each of the four edges', () => { const { w, read, at } = setup();
      return eq([[30, 500], [w.width - 40, 500], [500, 50], [500, w.height - 60], [-5, 500]].map(p => read('point.borderDistance', at(p))).join(), '30,40,50,60,0'); });
    t('point distances: enemy, path (100 u past it) and ally centre', () => { const { read, at } = setup(), ctx = at([1600, 1000]);
      return eq([read('point.nearestEnemyDistance', ctx), read('point.pathEnemyDistance', at([1600, 1000])), read('point.pathEnemyDistance', at([1600, 1200])).toFixed(0),
        read('point.allyCentroidDistance', at([1000, 1100]))].join(), '300,0,' + M().segmentDist([1000, 1000], [1600, 1200], [1300, 1000]).toFixed(0) + ',300'); });
    t('a path passing 100 u from an enemy', () => { const { w, read, at } = setup(); w.crafts[1].y = 1100;
      return eq(read('point.pathEnemyDistance', at([1600, 1000])), 100); });
    t('relativeRange is in preferred ranges, with no reading without a reference target', () => { const { me, read, at } = setup(), a = [read('point.relativeRange', at([1300, 1250]))];
      me.weapons[0].target = 'e'; a.push(read('point.relativeRange', at([1300, 1250]))); return eq(a.map(String).join(), 'null,0.5'); });
    t('candidate distance, hull cost and upkeep', () => { const { read, on, base } = setup();
      return eq([read('obj.distance', on()), read('obj.hullCost', on()), read('obj.energyUpkeep', M().candidateContext(base(), { id: 'p', upkeep: 0.05 }))].join(), '300,100,0.05'); });
    t('hit chance on a candidate and on the target equals shotOdds / 100', () => { const { w, me, read, on, grp } = setup(), want = STS.sim.shotOdds(w, me, me.weapons[0], w.crafts[1]).chance / 100;
      const a = [read('obj.hitChanceFromMe', on()) === want, read('group.hitChance', grp())]; me.weapons[0].target = 'e'; a.push(read('group.hitChance', grp()) === want);
      return eq(a.join(), 'true,0,true'); });
    t('shot windows end after the window', () => { const { w, read, on } = setup(); w.tick = 600;
      w.shotLog.push({ tick: 300, shooterId: 'e', targetId: 'me' }, { tick: 300, shooterId: 'e', targetId: 'a' });
      const both = () => ['obj.shotMeWithin', 'obj.shotAlliesWithin'].map(i => read(i, on(), { window: 30 })).join(), a = [both()]; w.tick = 601; a.push(both());
      return eq(a.join(), 'true,true,false,false'); });
    t('alreadyTargeted and hasTarget: the current or a queued target', () => { const { me, read, on, grp } = setup(), a = [read('obj.alreadyTargeted', on()), read('group.hasTarget', grp())];
      me.mind.tasks['weaponGroup:G1'].push({ payload: { targetId: 'e' } }); a.push(read('obj.alreadyTargeted', on()));
      me.mind.tasks['weaponGroup:G1'] = []; me.weapons[0].target = 'e'; a.push(read('obj.alreadyTargeted', on()), read('group.hasTarget', grp()));
      return eq(a.join(), 'false,false,true,true,true'); });
    t('allFiring while aiming, charging or cooling down at a target', () => { const { me, read, grp } = setup(), v = me.weapons[0], a = [];
      for (const [target, state] of [[null, 'cooldown'], ['e', 'idle'], ['e', 'aiming'], ['e', 'charging'], ['e', 'cooldown']]) { Object.assign(v, { target, state }); a.push(read('group.allFiring', grp())); }
      return eq(a.join(), 'false,false,true,true,true'); });
    t('hasPoweredWeapon and bestTargetOrdered', () => { const { me, read, grp } = setup(), a = [read('group.hasPoweredWeapon', grp()), read('group.bestTargetOrdered', grp())];
      me.partsOff = [me.weapons[0].id]; a.push(read('group.hasPoweredWeapon', grp()), read('group.bestTargetOrdered', Object.assign(grp(), { bestTargetOrdered: true })));
      return eq(a.join(), 'true,false,false,true'); });
    t('danger zones holding a point: other ships of either side, not the own zone', () => { const { at } = setup(), ids = p => M().queryObjects('dangerZonesContainingPoint', at(p)).map(o => o.id).join(' ');
      return eq([ids([1300, 1000]), ids([1000, 1150]), ids([1000, 1000])].join(), 'e,a,'); });
    t('derived contexts leave the base ctx unchanged', () => { const { me, base } = setup(), ctx = base(), keys = Object.keys(ctx).join();
      M().pointContext(ctx, [0, 0]); M().candidateContext(ctx, ctx.enemies[0], M().groupsOf(me)[0]); return Object.keys(ctx).join() === keys; });
  });

  groups.push(({ g, t, eq, ED }) => {
    const M = () => STS.mind;
    const flat = (value, input = 'always') => [{ id: 'f' + value, label: 'F', kind: 'flat', input, value }];
    const goal = (id, value, tasks = ['move']) => ({ id, factors: flat(value), tasks });
    const task = (value, type = 'test.go', component = 'hull') => ({ component, factors: flat(value), action: { type } });
    const plan = over => Object.assign({ kind: 'points', items: [{ id: 'p1', pos: [1, 2], score: 3, lines: [] }], bestId: 'p1', score: 3, instant: false, vetoed: false, payload: { point: [1, 2] } }, over);
    /** Runs fn with fake actions and a fake placement; impulse off unless asked. */
    const run = (fn, impulse = 0, seed = 1) => {
      const w = ED.world([{ id: 'me', team: 0, x: 1000, y: 1000 }], { autonomy: false, seed }), me = w.crafts[0], placed = [], old = M().hooks.place;
      M().initCraft(w, me, 'scout', { 'c:impulsive': impulse });
      const undo = M().registerPlanners({ 'test.go': { plan: () => plan() }, 'test.none': { plan: () => plan({ items: [], bestId: null }) } });
      M().hooks.place = (...a) => { placed.push(a[2].id); return { inst: { uid: placed.length, deadlineTick: 600 }, ended: [] }; };
      try { return fn({ w, me, placed, think: (goals, tasks) => M().think(w, me, { goals, tasks }) }); }
      finally { undo(); M().hooks.place = old; }
    };
    g('ED S25 thinking cycle');
    t('the highest goal wins and one task is placed', () => run(({ think, placed }) => {
      const r = think([goal('low', 10, ['b']), goal('high', 20, ['a', 'c'])], { a: task(30), b: task(99), c: task(40) });
      return eq([r.winnerGoalId, placed.join(), r.tasks.map(x => x.status).join(' '), r.placed.taskId, r.draws].join(), 'high,c,rejected placed,c,0'); }));
    t('a tie costs one draw and is recorded', () => run(({ think }) => {
      const r = think([goal('a', 10), goal('b', 10)], { move: task(5) });
      return eq([r.draws, r.events[0].type, r.events[0].ids.join(' ')].join(), '1,TieDraw,a b'); }));
    t('a goal at 0 is not eligible; a task at 0 is rejected without a plan', () => run(({ think, placed }) => {
      const a = think([goal('a', 0)], { move: task(5) }), b = think([goal('a', 1)], { move: task(0) });
      return eq([a.winnerGoalId, a.tasks.length, b.tasks[0].status, b.tasks[0].plan, placed.length].map(String).join(), 'null,0,rejected,null,0'); }));
    t('nothing found: -100, rejected, and no fallback to the next goal', () => run(({ think, placed }) => {
      const r = think([goal('a', 20, ['x']), goal('b', 10)], { x: task(30, 'test.none'), move: task(5) });
      return eq([r.tasks.length, r.tasks[0].score, r.tasks[0].status, placed.length].join(), '1,-70,rejected,0'); }));
    t('a weapon task on a craft without weapon groups gets -100', () => run(({ think }) => {
      const x = think([goal('a', 1, ['x'])], { x: task(30, 'test.go', 'weaponGroup') }).tasks[0];
      return eq([x.score, x.reason].join(), '-100,no weapon group'); }));
    t('the trace holds goals, lines and every plan item as copies', () => run(({ think, me }) => {
      const r = think([goal('a', 20)], { move: task(30) }); me.x = 1;
      return eq([r.pos.join(' '), r.radius, r.goals[0].total, r.goals[0].lines[0].value, r.tasks[0].plan.items[0].score, r.tasks[0].plan.items[0].pos.join(' '), me.mind.traceSeq].join(), '1000 1000,1000,20,20,3,1 2,1'); }));
    t('only the last 20 traces are kept', () => run(({ think, me }) => { for (let i = 0; i < 22; i++) think([], {});
      return eq([me.mind.traces.length, me.mind.traceSeq].join(), '20,22'); }));
    t('the recharge latch sets at 30 % and clears at 65 %, only when thinking', () => run(({ think, me }) => {
      const got = [], at = f => { me.energy = f * me.energyMax; think([], {}); got.push(me.mind.recharging); };
      at(0.31); at(0.3); at(0.64); me.energy = me.energyMax; got.push(me.mind.recharging); at(0.65);
      return eq(got.join(), 'false,true,true,true,false'); }));
    t('impulse stays in range, one draw per goal and task, the same on a second run', () => {
      const once = () => run(({ think }) => think([goal('a', 50)], { move: task(50) }), 5, 9), a = once(), b = once();
      const v = [a.goals[0].total - 50, a.tasks[0].score - 50];
      return eq([v.every(x => Math.abs(x) <= 5 && x !== 0), a.draws, JSON.stringify(a) === JSON.stringify(b)].join(), 'true,2,true'); });
    t('the preview stream leaves the world\u2019s randomness alone', () => { const a = ED.world([{ id: 'me', team: 0, x: 0, y: 0 }], { seed: 4 }), b = ED.world([{ id: 'me', team: 0, x: 0, y: 0 }], { seed: 4 });
      const s = M().previewStream(a, a.crafts[0]), x = s.random(); return x === M().previewStream(a, a.crafts[0]).random() && a.random() === b.random(); });
  });

  groups.push(({ g, t, eq, ED }) => {
    const M = () => STS.mind;
    const setup = (eqp = ['c1_cannon', 'c1_cannon'], extra = []) => {
      const w = ED.world([{ id: 'me', team: 0, x: 1000, y: 1000, eq: eqp }, { id: 'e', team: 1, x: 1300, y: 1000 }].concat(extra), { autonomy: false });
      for (const c of w.crafts) M().initCraft(w, c);
      const me = w.crafts[0], q = c => me.mind.tasks[c];
      const def = (over) => Object.assign({ id: 't', deadline: 'default', replaces: false, cancelWhen: [] }, over);
      const hold = over => M().placeTask(w, me, def(over), 'hull', { kind: 'hold' }).inst;
      const attack = (over, gid = 'G1', targetId = 'e', range = 500) => M().placeTask(w, me, def(over), 'weaponGroup:' + gid, { kind: 'attack', targetId, range }).inst;
      const ends = evs => ED.ofType(evs, 'TaskEnded').map(x => x.reason).join();
      return { w, me, q, hold, attack, ends };
    };
    g('ED S26 task queues');
    t('tasks queue unless the task replaces them', () => { const { w, hold, q, ends } = setup(); w.events.drain();
      hold(); hold(); const a = q('hull').length + ':' + q('hull').map(x => x.started).join(); hold({ replaces: true });
      return eq([a, q('hull').length, ends(w.events.drain())].join(' '), '2:true,false 1 replaced,replaced'); });
    t('the deadline is 450 s by default, explicit otherwise, and counts waiting time', () => { const { w, hold, q, ends } = setup();
      const a = hold().deadlineTick, b = hold({ deadline: 1 }).deadlineTick; w.events.drain(); const evs = ED.run(w, 1);
      return eq([a, b, ends(evs), q('hull').length].join(), '4500,10,deadline,1'); });
    t('ending a task starts the next one', () => { const { w, me, hold, q } = setup(); const a = hold(); hold(); M().endTask(w, me, a, 'completed'); return eq(q('hull')[0].started, true); });
    t('offline craft keep their deadlines', () => { const { w, me, hold, q } = setup(); hold({ deadline: 1 }); me.offlineUntil = 100; ED.run(w, 1); return eq(q('hull').length, 0); });
    t('a move task orders the craft and completes on arrival', () => { const { w, me, ends } = setup(); w.events.drain(); me.heading = Math.PI / 2;
      M().placeTask(w, me, { id: 't', deadline: 60, cancelWhen: [] }, 'hull', { kind: 'move', point: [1000, 1020] });
      const going = !!me.dest, evs = ED.run(w, 30); return eq([going, ends(evs), me.y.toFixed(0)].join(), 'true,completed,1020'); });
    t('an attack order sets target and range; its end clears them; groups are independent', () => { const { w, me, attack, q } = setup();
      const a = attack(); attack({}, 'G2'); const set = [me.weapons[0].target, me.weapons[0].holdRange]; M().endTask(w, me, a, 'cancelled');
      return eq(set.concat(String(me.weapons[0].target), me.weapons[1].target, q('weaponGroup:G2').length).join(), 'e,500,null,e,1'); });
    t('targetGone and targetOutsideRadius cancel', () => {
      return eq([w => { w.crafts[1].condition = 'destroyed'; }, w => { w.crafts[1].x = 2500; }].map(change => { const s = setup();
        s.attack({ cancelWhen: [{ id: 'targetGone' }, { id: 'targetOutsideRadius' }] }); s.w.events.drain(); change(s.w); return s.ends(ED.run(s.w, 0.1)) + ':' + s.me.weapons[0].target; }).join(), 'cancelled:null,cancelled:null'); });
    t('hitsByGroup completes after n hits on the ordered target', () => { const { w, me, attack, q, ends } = setup(); attack({ cancelWhen: [{ id: 'hitsByGroup', n: 2 }] }); w.events.drain();
      const hit = (targetId, ok) => w.events.emit('ProjectileArrived', { shooterId: 'me', weaponId: me.weapons[0].id, targetId, hit: ok });
      hit('e', true); hit('e', false); hit('x', true); const a = q('weaponGroup:G1')[0].hits; hit('e', true); const evs = ED.run(w, 0.1); return eq([a, ends(evs)].join(), '1,completed'); });
    t('recharged and chargedTo98 complete at their energy levels', () => { const run = (id, f) => { const s = setup(); s.hold({ cancelWhen: [{ id }] }); s.me.energy = f * s.me.energyMax; s.w.events.drain(); ED.run(s.w, 0.1); return s.q('hull').length; };
      return eq([run('recharged', 0.5), run('recharged', 0.9), run('chargedTo98', 0.9), run('chargedTo98', 1)].join(), '1,0,1,0'); });
    t('chargeLost cancels when nothing feeds the craft', () => { const { w, hold, ends } = setup(); hold({ cancelWhen: [{ id: 'chargeLost' }] }); w.events.drain(); return eq(ends(ED.run(w, 0.1)), 'cancelled'); });

    g('ED S27 movement actions');
    t('take position points: inside scores +60 and no distance; outside and on the border only the distance counts', () => {
      const { w, me } = setup(); M().addMarker(w, me, 'takePosition', [1000, 1000], { range: 200 });
      const list = STS.data.decisions.tasks.moveToPositionMarker.action.pointFactors.filter(f => f.id === 'markerArea' || f.id === 'insidePosition');
      const at = x => M().evaluate(list, Object.assign(M().pointContext(Object.assign(M().snapshot(w, me), { me }), [x, 1000]))).total;
      const value = w.markers[0].value;
      return eq([at(1000), at(1199), at(1200), at(1300)].join(), [60, 60, 30 * value, 0].join()); });
    const sampled = (factors, extra) => ({ id: 'x', action: Object.assign({ type: 'moveToSampledPoint', samples: { input: 'craft.intelligence' }, pointFactors: factors }, extra) });
    const east = [{ id: 'd', label: 'D', kind: 'curveOf', input: 'point.nearestEnemyDistance', points: [[0, 100], [3000, 0]] }];
    const plan = (s, task, name = 'moveToSampledPoint') => M().lookup('planners', name).plan(task, Object.assign(M().snapshot(s.w, s.me), { me: s.me }), s.w);
    t('one point per intelligence, inside the disk and the map, the same for the same seed', () => { const a = plan(setup(), sampled(east)), b = plan(setup(), sampled(east));
      return eq([a.items.length, a.items.every(i => Math.hypot(i.pos[0] - 1000, i.pos[1] - 1000) <= 1000 && i.pos[0] >= 0 && i.pos[1] >= 0), JSON.stringify(a) === JSON.stringify(b)].join(), '20,true,true'); });
    t('the best point by its factors is chosen', () => { const p = plan(setup(), sampled(east)), top = Math.max(...p.items.map(i => i.score));
      return eq([p.items.find(i => i.id === p.bestId).score === top, p.payload.kind, p.items[0].lines.length].join(), 'true,move,1'); });
    t('minPointScore leaves nothing to choose', () => { const p = plan(setup(), sampled(east, { minPointScore: 1000 })); return eq([p.vetoed, p.bestId, p.items.length].map(String).join(), 'true,null,20'); });
    t('power draw: stops at 0.8 of the range on the line; vetoed without a source', () => { const s = setup(), none = plan(s, {}, 'moveToPowerDraw').vetoed;
      M().addMarker(s.w, s.me, 'powerDraw', [1000, 1500], { range: 100 }); const p = plan(s, {}, 'moveToPowerDraw'); return eq([none, p.payload.point.join(' ')].join(), 'true,1000 1420'); });
    t('a move the craft cannot carry out yet stays queued and starts when it can', () => { const { w, me, q } = setup(); me.offlineUntil = 100;
      M().placeTask(w, me, { id: 't', deadline: 60 }, 'hull', { kind: 'move', point: [0, 0] });
      const waiting = [q('hull').length, q('hull')[0].started, me.dest].map(String).join(); ED.run(w, 11);
      return eq([waiting, q('hull')[0].started, !!me.dest].join(), '1,false,null,true,true'); });
    t('a queued move on a craft without engines stays until its deadline', () => { const { w, me, q } = setup(); STS.sim.setCondition(w, 'me', 'damaged');
      M().placeTask(w, me, { id: 't', deadline: 5 }, 'hull', { kind: 'move', point: [0, 0] }); ED.run(w, 4);
      const waiting = q('hull').length; ED.run(w, 2); return eq([waiting, q('hull').length, me.dest].map(String).join(), '1,0,null'); });
    t('an attack on a craft without weapons stays queued and aims at nothing', () => { const { w, me, attack, q } = setup(); STS.sim.setCondition(w, 'me', 'damaged');
      attack(); ED.run(w, 1); return eq([q('weaponGroup:G1').length, me.weapons[0].target].map(String).join(), '1,null'); });

    g('ED S28 attack actions');
    const near = { id: 'd', label: 'D', kind: 'curveOf', input: 'obj.distance', points: [[0, -10], [1000, -100]] };
    const attackTask = { id: 'x', action: { type: 'attackTarget', candidates: 'enemiesInRadius', candidateFactors: [near] } };
    const two = () => setup(['c1_cannon'], [{ id: 'f', team: 1, x: 1600, y: 1000 }]);
    const groupCtx = s => M().groupContext(Object.assign(M().snapshot(s.w, s.me), { me: s.me }), M().groupsOf(s.me)[0]);
    t('the best candidate is taken even when its score is negative', () => { const s = two(), p = M().lookup('planners', 'attackTarget').plan(attackTask, groupCtx(s), s.w);
      return eq([p.bestId, p.score < 0, p.payload.range, p.items.length].join(), 'e,true,500,2'); });
    t('bestTargetOrdered turns true once the best is ordered', () => { const s = two(), read = () => { const c = groupCtx(s); M().prepareGroup(c, null, attackTask); return c.bestTargetOrdered; };
      const a = read(); s.attack(); return eq([a, read()].join(), 'false,true'); });
    t('betterTargetGap measures how much another target is better', () => { const s = two(); s.me.weapons[0].target = 'f';
      return eq(M().betterTargetGap(attackTask, groupCtx(s)) > 0, true); });
    t('a weapon holds fire beyond the ordered range', () => { const fired = range => { const s = setup(['c1_cannon']); s.attack({}, 'G1', 'e', range); return ED.ofType(ED.run(s.w, 40), 'ShotFired').length > 0; };
      return eq([fired(200), fired(500)].join(), 'false,true'); });
    t('chargeableAllies lists allies below full energy', () => { const s = setup([], [{ id: 'a', team: 0, x: 1100, y: 1000 }, { id: 'b', team: 0, x: 1200, y: 1000 }]);
      s.w.byId.get('a').energy = 1; return eq(M().queryObjects('chargeableAllies', M().snapshot(s.w, s.me)).map(o => o.id).join(), 'a'); });
    t('a converter group gets an ally target; an impossible target ends the task', () => { const s = setup(['energy_converter'], [{ id: 'a', team: 0, x: 1100, y: 1000 }]);
      s.w.byId.get('a').energy = 1; s.attack({}, 'G1', 'a'); const got = s.me.converters[0].target; s.attack({ replaces: true }, 'G1', 'zz'); return eq([got, s.q('weaponGroup:G1').length].join(), 'a,0'); });
  });

  groups.push(({ g, t, eq, ED }) => {
    const M = () => STS.mind;
    const setup = (eqp = ['c1_cannon', 'c1_shield'], extra = []) => {
      const w = ED.world([{ id: 'me', team: 0, x: 1000, y: 1000, eq: eqp }].concat(extra), { autonomy: false });
      for (const c of w.crafts) M().initCraft(w, c, 'scout', { 'c:impulsive': 0 });
      const me = w.crafts[0], place = (id, plan) => M().placeTask(w, me, Object.assign({ id }, M().defOf(me, 't', id)), M().defOf(me, 't', id).component, plan.payload);
      const plan = (id, mode) => { const def = Object.assign({ id }, M().defOf(me, 't', id)); if (mode) def.action = Object.assign({}, def.action, { mode });
        return M().lookup('planners', def.action.type).plan(def, Object.assign(M().snapshot(w, me), { me }), w); };
      return { w, me, place, plan };
    };
    g('ED S29 marker and power actions');
    t('placing a marker sets type, range, lifetime, authority and recency', () => { const s = setup(); s.w.tick = 50; s.place('placeMarker', s.plan('placeMarker'));
      const m = s.w.markers[0]; return eq([m.type, m.range, m.deadlineTick - 50, m.value, m.creatorAuthority, s.me.mind.lastMarkAt, s.me.mind.tasks.marker.length].join(), 'scoutedSafe,400,1200,1,1,50,0'); });
    t('switching off scores each part by its upkeep and takes all above 0', () => { const p = setup().plan('powerOff');
      return eq(p.items.map(i => i.score.toFixed(1)).join() + '|' + p.payload.componentIds.length, '0.5,1.5|2'); });
    t('no part to switch: vetoed', () => eq(setup(['c1_cannon']).plan('powerOff', 'on').vetoed, true));
    t('the placed task switches the parts after their power off time', () => { const s = setup(); s.place('powerOff', s.plan('powerOff')); ED.run(s.w, STS.data.equipment.c1_cannon.powerOffTime - 0.2);
      const before = s.me.partsOff.length; ED.run(s.w, 0.3); return eq([before, s.me.partsOff.length].join(), '0,2'); });
    t('DEMO-QUIRK 9.1: powerOff never scores above 0 as generated', () => { const s = setup(); s.me.mind.recharging = true;
      return M().evaluate(M().defOf(s.me, 't', 'powerOff').factors, Object.assign(M().snapshot(s.w, s.me), { me: s.me })).total < 0; });

    g('ED S30 Scout integration');
    const recharging = (f, eqp = []) => { const s = setup(eqp); s.me.mind.recharging = true; s.me.energy = f * s.me.energyMax; return { s, r: M().think(s.w, s.me) }; };
    const goal = (r, id) => r.goals.find(x => x.id === id).total;
    t('spec 10 row 1: at 70 % scoutMovement 24.1 wins and moveScout 5 is placed', () => { const { s, r } = recharging(0.7);
      return eq([s.me.mind.recharging, r.winnerGoalId, goal(r, 'scoutMovement').toFixed(1), r.placed.taskId, r.placed.score].join(), 'false,scoutMovement,24.1,moveScout,5'); });
    t('spec 10 row 2: at 60 % still recharging, powerManagement 50 and nothing placed', () => { const { r } = recharging(0.6, ['c1_cannon']);                       // it has a part that drains energy
      return eq([r.winnerGoalId, goal(r, 'powerManagement'), r.placed].map(String).join(), 'powerManagement,50,null'); });
    t('a changed role constant changes what a craft decides', () => { const s = setup([]); s.me.energy = s.me.energyMax * 0.6; const a = M().think(s.w, s.me);
      M().initCraft(s.w, s.me, 'scout', { 'c:impulsive': 0, 'c:energyRetreat': 0.7 }); const b = M().think(s.w, s.me); return eq(a.winnerGoalId !== b.winnerGoalId, true); });
    t('validateCraft refuses a role that is not ready', () => eq([{ role: 'scout' }, { role: 'combatAdvanced' }, { role: 'x' }].map(config => STS.rules.validateCraft({ hull: 'firefly', equipment: [], config }).ok).join(), 'true,false,false'));
    t('a 3 v 3 Scout battle of 20 min is deterministic and lively', () => {
      const fight = () => { const list = [];
        for (let i = 0; i < 6; i++) list.push({ id: 'c' + i, team: i < 3 ? 0 : 1, x: i < 3 ? 150 : 1850, y: 700 + (i % 3) * 300, eq: ['c1_cannon', 'c1_shield'], cfg: { defaultTaskDeadline: 60 } });
        const w = ED.world(list, { seed: 3 }), seen = {}; let bad = false;
        for (let i = 0; i < 12000; i++) { STS.sim.step(w); for (const e of w.events.drain()) seen[e.type] = (seen[e.type] || 0) + 1;
          if (w.crafts.some(c => !(c.energy >= 0 && c.energy <= c.energyMax))) bad = true; }
        return { seen, bad, end: STS.sim.snapshot(w) }; };
      const a = fight(), b = fight(), missing = ['MindDecided', 'TaskPlaced', 'TaskEnded', 'ShotFired', 'MarkerPlaced'].filter(k => !a.seen[k]);
      return eq([a.end === b.end, a.bad, missing.join(' ')].join(), 'true,false,'); });
  });

  groups.push(({ g, t, eq }) => {
    const FL = () => STS.fleet;
    const craft = (id, role = 'scout', equipment = ['c1_cannon']) => ({ id, hull: 'firefly', equipment, config: { role } });
    g('ED S31 role picker');
    t('exactly the playable roles are offered, each with a name and a hint', () => { const r = FL().readyRoles(), ready = Object.keys(STS.data.decisions.roles).filter(id => STS.mind.roleStatus(id).ready);
      const ids = r.map(x => x.id);   // roles added by a role file or a scenario are offered too
      return (ready.every(id => ids.includes(id)) && r.every(x => STS.mind.roleStatus(x.id).ready && x.name && x.hint)) || ids.join(); });
    t('a role that is not ready is refused and nothing changes', () => { const cs = [craft('a')], r = FL().setConfig(cs, 'a', { role: 'combatAdvanced' });
      return eq([r.ok, r.errors.role, r.crafts === cs].join(), 'false,That role is not playable.,true'); });
    t('set for all sets every craft, or none', () => { const cs = [craft('a', 'x'), craft('b', 'y')], ok = FL().setConfigAll(cs, { role: 'scout' }), bad = FL().setConfigAll(cs, { role: 'x' });
      return eq([ok.crafts.map(c => c.config.role).join(' '), bad.ok, bad.crafts === cs].join(), 'scout scout,false,true'); });
    t('a copy carries role and roleConst, independent of the original', () => { const a = craft('a'); a.config.roleConst = { scout: { 'c:overguarding': 2 } };
      const copy = FL().cloneCraft([a], 'a', 1000, 'b').craft; copy.config.roleConst.scout['c:overguarding'] = 3;
      return eq([copy.config.role, a.config.roleConst.scout['c:overguarding']].join(), 'scout,2'); });
    t('deployment carries the settings', () => { const c = FL().copyConfig({ role: 'scout', roleConst: { scout: { 'c:overguarding': 2 } } }); return eq(c.roleConst.scout['c:overguarding'], 2); });
    t('supply without converter, combat without weapon', () => { const w = (role, eqp) => FL().roleWarnings(craft('a', role, eqp)).join(';');
      return eq([/Energy Converter/.test(w('supplyDelivery', [])), w('supplyDelivery', ['energy_converter']), /no weapon/.test(w('combatScreening', []))].join(), 'true,,true'); });
    t('the shield warning only for roles that weigh it', () => { const has = role => FL().roleWarnings(craft('a', role)).some(x => /no shield/.test(x));
      return eq([has('frontline'), has('scout')].join(), 'true,false'); });
    t('the review warnings include the role warnings', () => eq(FL().fleetWarnings([craft('a', 'frontline')]).some(w => /no shield/.test(w.text)), true));
  });

  groups.push(({ g, t, eq, ED }) => {
    const MD = () => STS.mapdef;
    // A flying field (Constructor item) that crosses the middle of the map from left to right: 10 s delay, 100 u/s.
    const item = over => Object.assign({ kind: 'flyby', x: 0, y: 1500, toX: 4000, toY: 1500, delay: 10, speed: 100, size: 400, through: true, shape: 'round', count: 20, level: 0 }, over);
    const size = { width: 4000, height: 3000 };
    g('ED MG1 asteroids and ice');
    t('the environment look data is complete and sane (wind, asteroid classes, ice share)', () => { const V = STS.data.view.environment, A = STS.data.view.asteroids;
      return V.gas.windSpeed >= 0 && V.gas.windDir >= 0 && V.gas.windDir <= 360 && V.gas.sizeMin > 0 && V.gas.sizeMax >= V.gas.sizeMin && V.gas.veil >= 0 && V.gas.veil <= 1
        && A.density > 0 && A.classes.reduce((n, c) => n + c.share, 0) === 100 && A.iceShare >= 0 && A.iceShare <= 1 && A.h0 < A.h1 && V.rocks === undefined && STS.data.maps.areaTypes.asteroids.rock === undefined || 'bad'; });
    t('a flying field: nothing before its delay', () => eq(MD().flybyArea(item(), 0, size, 9.9), null));
    t('a flying field moves towards its target as a round asteroid area', () => { const a = MD().flybyArea(item(), 2, size, 25);
      return eq([a.id, a.type, a.x, a.y, a.r].join(), 'flyby-2,asteroids,1500,1500,200'); });
    t('a flying field that passes through is gone once it has left the map', () => eq([MD().flybyArea(item(), 0, size, 51) !== null, MD().flybyArea(item(), 0, size, 53)].join(), 'true,'));
    t('a flying field that does not pass through stops at its target', () => eq(MD().flybyArea(item({ through: false }), 0, size, 500).x, 4000));
    t('a craft in a flying field is harder to see, only while the field is over it', () => {
      const D = STS.data, map = Object.assign({}, D.maps.byId.open_space, { id: 'mg1_flyby', effects: [item()] });
      STS.data = Object.assign({}, D, { maps: Object.assign({}, D.maps, { byId: Object.assign({}, D.maps.byId, { mg1_flyby: map }) }) });
      try {
        const w = ED.world([{ id: 'p1-a', team: 0, x: 1500, y: 1500 }, { id: 'p2-a', team: 1, x: 3900, y: 100 }], { autonomy: false }), c = w.crafts[0];
        w.mapId = 'mg1_flyby';
        const seen = time => { w.time = time; return STS.sim.visibilityOf(w, c); };
        const before = seen(5), inside = seen(25), after = seen(45);
        return eq([Math.round(inside / before * 1000) / 1000, after === before].join(), [D.rules.environment.asteroids.visibility, true].join());
      } finally { STS.data = D; }
    });
  });

  groups.push(({ g, t, eq }) => {
    const file = asteroids => ({ format: 'sts-balance', version: 1, name: 'Rocks', sections: { effects: { view: { asteroids } } } });
    g('ED MG1b asteroid settings in the balance');
    t('the balance file holds every asteroid setting', () => eq(JSON.stringify(STS.balance.defaults.sections.effects.view.asteroids), JSON.stringify(STS.data.view.asteroids)));
    t('a file changes the asteroid settings and leaves the rest', () => { const f = file({ iceShare: 0.5, rock: { colorA: '#ff0000' } }), v = STS.balance.validate(f), A = STS.balance.build(f).view.asteroids;
      return eq([v.ok, v.changed, A.iceShare, A.rock.colorA, A.density === STS.data.view.asteroids.density].join(), 'true,2,0.5,#ff0000,true'); });
    t('a size class cannot be renamed', () => { const classes = STS.data.view.asteroids.classes.map(c => Object.assign({}, c)); classes[0].key = 'Q';
      const v = STS.balance.validate(file({ classes })); return (!v.ok && /key: cannot be changed/.test(v.errors.join())) || JSON.stringify(v); });
  });

  groups.push(({ g, t, eq }) => {
    const B = () => STS.blueprint, load = doc => B().parse(JSON.stringify(doc));
    const field = { kind: 'field', shape: 'round', x: 100, y: 100, size: 200, count: 10, level: 5 };
    g('ED MG2 constructor ships, objects and maps');
    t('field settings: missing ones take the game values, changed ones are kept, an upside-down height range is refused', () => {
      const get = extra => load(Object.assign(B().newMap(), { items: [Object.assign({}, field, extra)] }));
      const a = get({}), b = get({ returns: false, iceShare: 1, extra: 40 }), c = get({ h0: 10, h1: 0 }), i = a.ok && a.doc.items[0], j = b.ok && b.doc.items[0];
      return eq([i.returns, i.iceShare, j.returns, j.iceShare, j.extra, c.ok].join(), [true, STS.data.view.asteroids.iceShare, false, 1, 40, false].join());
    });
    t('a map with a field, gas cloud, object and each effect survives save and load', () => {
      const at = { x: 1000, y: 900, level: 0 }, fx = Object.assign({ delay: 5 }, at);
      const items = [field, Object.assign({ kind: 'gas', size: 300, intensity: 0.5 }, at), Object.assign({ kind: 'object', size: 100, look: 'ice' }, at),
        Object.assign({ kind: 'flyby', size: 400, count: 20, toX: 3000, toY: 900, speed: 100, through: true }, fx),
        Object.assign({ kind: 'explosion', size: 200, accumulate: 5, charge: 3, blast: 2, radius: 400, force: 100 }, fx),
        Object.assign({ kind: 'wave', radius: 500, duration: 4, force: 100 }, fx)];
      const made = B().make('map', 'All', Object.assign(B().newMap(), { items })), back = load(made);
      return eq([back.ok, back.ok && back.doc.items.map(o => o.kind).join(' '), JSON.stringify(back.doc) === JSON.stringify(made)].join(), 'true,field gas object flyby explosion wave,true');
    });
    t('each hull can be copied, saved and loaded', () => eq(['firefly', 'raptor', 'bastion'].map(id => {
      const spec = STS.shipModel.shipSpec(id), r = load(B().fromSpec(id, spec));
      return r.ok && r.doc.blocks.length === spec.boxes.length + 1 ? 'ok' : r.error || r.doc.blocks.length;
    }).join(), 'ok,ok,ok'));
    t('each preset asteroid survives save and load', () => eq(B().LOOKS.every(look => load(B().asteroid(look)).ok), true));
  });

  groups.push(({ g, t, eq }) => {
    const B = () => STS.blueprint, load = doc => B().parse(JSON.stringify(doc));
    const change = (id, patch) => load(Object.assign(B().fromHull(id), patch));
    g('ED MG3 constructor ship loadout');
    const same = (a, b) => eq(JSON.stringify(a), JSON.stringify(b));
    t('each hull gives a loadout that survives save and load', () => eq(Object.keys(STS.data.hulls).every(id => {
      const d = B().fromHull(id), r = load(d); return r.ok && JSON.stringify(r.doc) === JSON.stringify(d) && d.config.role === 'scout'; }), true));
    t('equipment must fit the exterior and interior slots', () => {
      const s = STS.data.equipment.c1_shield, n = Math.floor(STS.data.hulls.firefly.slots.interior / s.slots);
      const fill = k => change('firefly', { equipment: Array(k).fill('c1_shield') }).ok;
      return same([fill(n), fill(n + 1), change('firefly', { equipment: ['nothing'] }).ok], [true, false, false]); });
    t('there is no shield limit and a long equipment list is not cut short', () => {
      const r = change('bastion', { slots: { exterior: 0, interior: 20 }, equipment: Array(20).fill('c1_battery') });
      return same([r.ok, r.ok && r.doc.equipment.length, change('bastion', { equipment: Array(3).fill('c1_shield') }).ok], [true, 20, true]); });
    t('only a playable role is accepted and unknown settings are dropped', () => {
      const r = change('firefly', { config: { role: 'scout', firing: 'x' } });
      return same([r.ok && Object.keys(r.doc.config).join(), change('firefly', { config: {} }).ok, change('firefly', { config: { role: 'none' } }).ok], ['role', false, false]); });
    t('a file with the old single slot number is refused', () => eq(change('firefly', { slots: 3 }).ok, false));
  });

  groups.push(({ g, t, eq }) => {
    const B = () => STS.blueprint, load = doc => B().parse(JSON.stringify(doc));
    const at = { team: 0, x: 500, y: 600, heading: 0 };
    const file = ships => ({ format: 'sts-construct', version: 2, type: 'scenario', name: 'S', map: B().newMap(), ships });
    const one = patch => load(file([Object.assign({ hull: 'firefly' }, at, patch)]));
    g('ED MG4 constructor scenario files');
    const same = (a, b) => eq(JSON.stringify(a), JSON.stringify(b));
    t('a scenario with every hull and a custom ship survives save and load', () => {
      const ships = Object.keys(STS.data.hulls).map(hull => Object.assign({ hull }, at, { equipment: ['c1_cannon'], config: { role: 'scout' } }))
        .concat(Object.assign({ hull: 'custom', loadout: B().fromHull('raptor') }, at, { team: 1, equipment: [], config: { role: 'scout' } }));
      const a = load(file(ships)), b = a.ok && load(Object.assign({}, a.doc));
      return same([a.ok || a.error, b.ok, b.ok && JSON.stringify(b.doc) === JSON.stringify(a.doc), a.ok && a.doc.ships.length], [true, true, true, ships.length]); });
    t('left-out equipment and role get the defaults', () => {
      const r = one({});
      return same(r.ok && [r.doc.ships[0].equipment, r.doc.ships[0].config], [['c1_cannon', 'c1_shield', 'c1_reactor', 'c1_battery'], { role: 'scout' }]); });
    t('retired hulls, parts and settings are refused and the ship is named', () => {
      const bad = [one({ hull: 'mole' }), one({ hull: 'toString' }), one({ equipment: ['small_cannon'] }), one({ equipment: 'c1_cannon' }), one({ config: { targeting: 'random' } }), one({ config: null })];
      return same(bad.map(r => !r.ok && /^Ship 1: /.test(r.error)), bad.map(() => true)); });
    t('equipment must fit the ship and a long list is not cut short', () => {
      const big = Object.assign(B().fromHull('bastion'), { slots: { exterior: 0, interior: 20 } });
      const r = one({ hull: 'custom', loadout: big, equipment: Array(20).fill('c1_battery') });
      return same([r.ok && r.doc.ships[0].equipment.length, one({ equipment: Array(20).fill('c1_battery') }).ok, one({ equipment: Array(41).fill('c1_battery') }).ok], [20, false, false]); });
  });

  groups.push(({ g, t, eq }) => {
    const B = () => STS.blueprint, R = () => STS.rules, S = () => STS.scenario, same = (a, b) => eq(JSON.stringify(a), JSON.stringify(b));
    const ship = (team, x, extra) => Object.assign({ hull: 'firefly', team, x, y: 1500, heading: team ? 180 : 0 }, extra);
    const custom = (patch) => ({ hull: 'custom', loadout: Object.assign(B().fromHull('raptor'), { name: 'Mine' }, patch), equipment: ['c1_cannon'] });
    const items = () => [{ kind: 'field', shape: 'round', x: 2000, y: 1500, level: 0, size: 800, count: 50 }, { kind: 'gas', x: 1000, y: 500, level: 0, size: 600, intensity: 0.5 },
      { kind: 'object', look: 'rock', x: 100, y: 100, level: 0, size: 150 }, { kind: 'flyby', x: -600, y: 1500, level: 0, delay: 10, size: 700, count: 20, toX: 2000, toY: 1500, speed: 150, through: false },
      { kind: 'wave', x: 2000, y: 1500, level: 0, delay: 5, radius: 500, duration: 3, force: 100 }];
    const doc = (ships, list) => B().make('scenario', 'S', { map: Object.assign(B().newMap(), { items: list || [] }), ships });
    const make = (ships, list) => S().toBattle(doc(ships, list));
    g('ED MG5 playing a scenario');
    t('ships become crafts: ids, roster order per side, heading in radians', () => {
      const r = make([ship(0, 400), ship(1, 3600), ship(0, 500)]);
      return same(r.ok && r.battle.crafts.map(c => [c.id, c.team, c.rosterIndex, Math.round(c.heading * 100) / 100]), [['p1-c1', 0, 0, 0], ['p2-c1', 1, 0, 3.14], ['p1-c2', 0, 1, 0]]); });
    t('a scenario with an empty side cannot be played', () => same([make([]).ok, make([ship(0, 400)]).ok], [false, false]));
    t('a ship outside the map is refused and named', () => /\b2\b/.test(make([ship(0, 400), ship(1, 9000)]).error));
    t('fields and gas are areas, moving items are effects, placed objects are counted and left out', () => {
      const r = make([ship(0, 400), ship(1, 3600)], items()), m = r.battle.map;
      return same([m.areas.map(a => a.type), m.effects.map(e => e.kind), r.objects], [['asteroids', 'gas'], ['flyby', 'wave'], 1]); });
    t('deployment zones are those of the scenario map', () => same(STS.mapdef.deploymentZones(make([ship(0, 400), ship(1, 3600)]).battle.map),
      [{ player: 0, x: 0, y: 0, w: 800, h: 3000 }, { player: 1, x: 3200, y: 0, w: 800, h: 3000 }]));
    t('the world sees the areas of its own map, a flying field once it arrives', () => {
      const w = STS.sim.createWorld(make([ship(0, 400), ship(1, 3600)], items()).battle, 1);
      const at = () => STS.sim.areasAt(w, 2000, 1500).map(a => a.id).join(); const before = at(); w.time = 100;
      return same([before, at()], ['field-0', 'field-0,flyby-0']); });
    t('a loadout ship fights with its own numbers', () => {
      const r = make([ship(0, 400), ship(1, 3600, custom({ integrity: 333, speed: 10, energyMax: 777 }))]);
      const w = STS.sim.createWorld(r.battle, 1), c = w.byId.get('p2-c1');
      return same([c.hullDef.name, c.integrity, c.energyMax, Math.round(c.maxSpeed * 500), c.radius > 0], ['Mine', 333, 777, 5000, true]); });
    t('a loadout ship\'s strength points are its hull cost plus every installed part', () => {
      const equipment = ['c1_cannon', 'c1_shield', 'c1_reactor', 'c1_battery'], cost = 150 + equipment.reduce((n, id) => n + STS.data.equipment[id].cost, 0);
      const r = make([ship(0, 400), ship(1, 3600, Object.assign(custom({ cost: 150, integrity: 333 }), { equipment }))]);
      const w = STS.sim.createWorld(r.battle, 1, { autonomy: true }), me = w.byId.get('p1-c1'), it = w.byId.get('p2-c1');
      it.energy = it.energyMax;
      return eq(Math.round(STS.mind.strengthOf(w, me, it) ** 2 * 1000) / 1000, cost); });
    t('a built-in hull follows the same rule, from what it carries at the moment of asking', () => {
      const w = STS.sim.createWorld(make([ship(0, 400, { equipment: ['c1_cannon', 'c1_reactor'] }), ship(1, 3600)]).battle, 1, { autonomy: true }), c = w.byId.get('p1-c1');
      const points = () => Math.round(STS.mind.strengthOf(w, c, c) ** 2 * 1000) / 1000, sum = () => c.equipment.reduce((n, id) => n + STS.data.equipment[id].cost, STS.data.hulls.firefly.cost);
      c.energy = c.energyMax; const before = [points(), sum()]; c.equipment.push('c1_battery');
      return same([points(), points() - before[0]], [sum(), STS.data.equipment.c1_battery.cost]) === true && before[0] === before[1]; });
    t('the decision input cost is the same full total, reactors and batteries included', () => {
      const equipment = ['c1_cannon', 'c1_reactor', 'c1_battery'];
      const w = STS.sim.createWorld(make([ship(0, 400), ship(1, 600, { equipment })]).battle, 1, { autonomy: true });
      const seen = STS.mind.snapshot(w, w.byId.get('p1-c1')).enemies[0];
      return eq(seen.cost, equipment.reduce((n, id) => n + STS.data.equipment[id].cost, STS.data.hulls.firefly.cost)); });
    for (const reactorSize of [50, 0]) t('a battle with a loadout ship runs for 10 minutes, reactor size ' + reactorSize, () => {
      const r = make([ship(0, 1500), ship(0, 1500, custom({ reactorSize, moveUpkeep: 0.2 })), ship(1, 2500), ship(1, 2500, custom({ reactorSize }))], items());
      const w = STS.sim.createWorld(r.battle, 7, { autonomy: true }); let shots = 0;
      for (let i = 0; i < 6000; i++) { STS.sim.step(w); shots += w.events.drain().filter(e => e.type === 'ShotFired').length; }
      if (!w.crafts.every(c => [c.x, c.y, c.energy].every(Number.isFinite))) return 'a position or energy is not a number';
      return shots > 0 || 'nobody fired'; });
    t('the same seed gives the same scenario battle', () => {
      const battle = make([ship(0, 1500), ship(1, 2500, custom({}))], items()).battle;
      const run = () => { const w = STS.sim.createWorld(battle, 11, { autonomy: true }); for (let i = 0; i < 3000; i++) { STS.sim.step(w); w.events.drain(); } return STS.sim.snapshot(w); };
      return eq(run() === run(), true); });
    t('equipment must be known and fit the slots', () => { const slots = STS.data.hulls.firefly.slots;
      return same([R().equipmentFits(slots, ['c1_cannon']), R().equipmentFits(slots, ['nothing']), R().equipmentFits(slots, Array(20).fill('c1_battery'))], [true, false, false]); });
  });

  groups.push(({ g, t, eq }) => {
    g('ED MG6 default equipment');
    const B = () => STS.blueprint;
    t('every hull preset and a scenario ship without an equipment list carry gun, shield, reactor and battery', () => {
      const at = { x: 100, y: 100, heading: 0 }, ids = Object.keys(STS.data.hulls);
      const doc = B().make('scenario', 't', { map: B().newMap(), ships: ids.map(hull => Object.assign({ hull, team: 0 }, at)) });
      const all = ids.map(id => B().fromHull(id).equipment).concat(doc.ships.map(s => s.equipment));
      return eq(all.every(list => list.join() === 'c1_cannon,c1_shield,c1_reactor,c1_battery'), true); });
    t('the default equipment generates energy on every hull', () => eq(Object.values(STS.data.hulls).every(h => STS.rules.energyStats(h, B().DEFAULT_GEAR).generation > 0), true));
  });

  groups.push(({ g, t, eq }) => {
    g('ED MG6 custom ship look');
    const blocks = [{ shape: 'cube', x: 0, y: 0, z: 0, w: 1, h: 1, l: 2, color: '#c0392b', light: 0.5 },
      { shape: 'triangle', x: 0, y: 0, z: 1.5, w: 1, h: 1, l: 1, opacity: 0.4 }];
    t('a battle model keeps the colour, light, transparency and triangle shape of each block', () =>
      eq(JSON.stringify(STS.shipModel.fromBlocks(blocks, 1).boxes.map(b => [b.color, b.light, b.opacity, b.shape])), '[["#c0392b",0.5,null,null],[null,null,0.4,"triangle"]]'));
  });

  groups.push(({ g, t, eq, ED }) => {
    g('ED S32 role constants editor');
    const FL = () => STS.fleet, KEY = 'c:maxFactor';
    const rows = id => STS.mind.schema(id).flatMap(x => x.rows);
    const craft = (id, role = 'scout') => ({ id, hull: 'firefly', equipment: [], config: { role } });
    const rowOf = (id = 'scout') => rows(id).find(r => r.key === KEY);
    const other = () => { const r = rowOf(); return r.def === r.max ? r.def - 1 : r.def + 1; };
    const edited = () => FL().setRoleConst({ role: 'scout' }, 'scout', KEY, other()).config;
    t('the view lists every schema row of every role exactly once', () => Object.keys(STS.data.decisions.roles).every(id => {
      const shown = FL().roleView({ role: id }, id).flatMap(x => x.items).flatMap(i => i.rows.map(r => r.key));
      return eq(shown.slice().sort().join(), rows(id).map(r => r.key).sort().join()) === true;
    }));
    t('the x and y of a curve point share one item', () => { const p = FL().roleView({}, 'scout').flatMap(x => x.items).filter(i => i.point);
      return (p.length > 0 && p.every(i => i.rows.length === 2 && / point \d+$/.test(i.label))) || p.length; });
    t('an edit is stored, marked and counted; the input is not changed', () => { const before = { role: 'scout' }, c = FL().setRoleConst(before, 'scout', KEY, other()).config;
      const group = FL().roleView(c, 'scout').find(x => x.id === 'constants');
      return eq([c.roleConst.scout[KEY] === other(), group.changed, before.roleConst === undefined].join(), 'true,1,true'); });
    t('out of range, unknown key and not a number are refused', () => eq([[KEY, rowOf().max + 1], ['c:nothing', 1], [KEY, NaN]]
      .map(([k, v]) => FL().setRoleConst({ role: 'scout' }, 'scout', k, v).ok).join(), 'false,false,false'));
    t('curve points must stay in order', () => eq(FL().setRoleConst({}, 'scout', 'g:scoutMovement/factors/energyHigh/points/0/0', 5).ok, false));
    t('reset of a row, the default value and reset of the role remove the override', () => eq([FL().setRoleConst(edited(), 'scout', KEY, null).config,
      FL().setRoleConst(edited(), 'scout', KEY, rowOf().def).config, FL().resetRole(edited(), 'scout')].map(c => 'roleConst' in c).join(), 'false,false,false'));
    t('a role the craft does not have can be edited', () => { const c = FL().setRoleConst({ role: 'scout' }, 'frontline', KEY, other()).config;
      return eq([c.role, Object.keys(c.roleConst).join()].join(), 'scout,frontline'); });
    t('apply to all reaches only craft with that role, as copies', () => { const source = edited(), r = FL().applyRoleConst([craft('a'), craft('b', 'frontline'), craft('c')], source, 'scout');
      r.crafts[0].config.roleConst.scout[KEY] = 0;
      return eq([r.count, 'roleConst' in r.crafts[1].config, r.crafts[2].config.roleConst.scout[KEY] === other(), source.roleConst.scout[KEY] === other()].join(), '2,false,true,true'); });
    t('export then import restores the constants by position', () => { const a = craft('a'); a.config = edited();
      const r = FL().importRoleConst([craft('x'), craft('y')], FL().exportRoleConst([a, craft('b')]));
      return eq([r.ok, r.count, r.crafts[0].config.roleConst.scout[KEY] === other(), 'roleConst' in r.crafts[1].config].join(), 'true,2,true,false'); });
    t('a bad import changes nothing', () => { const cs = [craft('a')], file = list => JSON.stringify({ format: 'sts-role-constants', version: 1, crafts: list });
      return eq(['{', '{}', file([{}, {}]), file([{ nobody: {} }]), file([{ scout: { 'c:nothing': 1 } }]), file([{ scout: { [KEY]: 'high' } }]), file([null])]
        .every(text => { const r = FL().importRoleConst(cs, text); return !r.ok && !!r.error && r.crafts === cs; }), true); });
    t('a fleet with invalid constants cannot launch', () => { const c = craft('a'); c.config.roleConst = { scout: { 'c:nothing': 1 } };
      return eq(FL().canLaunch([c], 10000).errors.some(e => /Role constants/.test(e)), true); });
    t('an override reaches the world and changes num', () => { const w = ED.world([{ id: 'p1-a', team: 0, x: 500, y: 500, cfg: { roleConst: edited().roleConst } }, { id: 'p2-a', team: 1, x: 3000, y: 500 }]);
      return eq([STS.mind.num(w.crafts[0], KEY) === other(), STS.mind.num(w.crafts[1], KEY) === rowOf().def].join(), 'true,true'); });
    const saved = cfg => { const B = STS.blueprint, map = B.newMap(), ship = team => ({ hull: 'firefly', team, x: 500, y: 500, heading: 0, config: cfg });
      return B.parse(JSON.stringify({ format: 'sts-construct', version: 2, type: 'scenario', name: 's', map, ships: [ship(0), ship(1)] })); };
    t('scenario files keep valid constants and they reach the battle', () => { const r = saved(edited()), b = r.ok && STS.scenario.toBattle(r.doc);
      return eq(b && b.ok && b.battle.crafts[0].config.roleConst.scout[KEY] === other(), true); });
    t('scenario files with invalid constants are refused', () => eq(saved({ role: 'scout', roleConst: { scout: { 'c:nothing': 1 } } }).ok, false));
    t('loadout files keep the constants', () => { const B = STS.blueprint, doc = B.make('loadout', 'x', Object.assign(B.fromHull('firefly'), { config: edited() }));
      return eq(B.parse(JSON.stringify(doc)).doc.config.roleConst.scout[KEY] === other(), true); });
  });

  groups.push(({ g, t, eq, ED }) => {
    g('ED S33 combat basic');
    const M = () => STS.mind, D = () => STS.data.decisions;
    const GEAR = ['c1_cannon', 'c1_shield', 'c1_reactor', 'c1_battery'];
    const setup = (eqp = GEAR, x = 1400, extra = []) => {
      const w = ED.world([{ id: 'me', team: 0, x: 500, y: 500, eq: eqp, role: 'frontline' }, { id: 'e', team: 1, x, y: 500, eq: GEAR }].concat(extra));
      return { w, me: w.byId.get('me') };
    };
    const ctxOf = (s, over, craftOver) => { const c = Object.assign(M().snapshot(s.w, s.me), { me: s.me }, over); c.craft = Object.assign({}, c.craft, craftOver); return c; };
    const score = (id, ctx) => M().evaluate(D().goals[id].factors, ctx).total;
    /** [engage, withdraw] with full energy, nothing shooting and the enemy outside the safe distance. */
    const both = (odds, shield) => { const c = ctxOf(setup(), { odds }, { shieldFraction: shield, energyFraction: 1 }); return [score('engage', c), score('withdraw', c)].map(Math.round).join(); };
    const read = (id, ctx) => M().registries.inputs[id].read(ctx, {});

    t('the role is ready, offered and valid for a craft', () => eq([M().roleStatus('frontline').ready, STS.fleet.validateConfig({ role: 'frontline' }).ok].join(), 'true,true'));
    t('odds 0.8: engage 90 beats withdraw -60', () => eq(both(0.8, 1), '90,-60'));
    t('odds 0.3: withdraw 100 beats engage -60', () => eq(both(0.3, 1), '-60,100'));
    t('own shield at 30 %', () => eq(both(0.5, 0.3), '-30,80'));
    t('own shield at 50 %', () => eq(both(0.5, 0.5), '-5,55'));
    t('own shield at 70 %', () => eq(both(0.5, 0.7), '20,30'));
    t('no shield counts -25 / +25', () => eq(both(0.5, null), '-5,55'));
    t('a craft without a shield has no shield reading', () => { const c = ctxOf(setup(['c1_cannon']));
      return eq([read('craft.shieldFraction', c), read('craft.hasNoShield', c)].join(), ',true'); });
    t('rallyProgress is how much closer the point is; none without a rally point', () => {
      const c = ctxOf(setup(), { rally: [1000, 500] }), at = p => read('point.rallyProgress', Object.assign({}, c, { point: p }));
      return eq([at([800, 500]), at([200, 500]), at([500, 500]), read('point.rallyProgress', Object.assign({}, c, { rally: null, point: [0, 0] }))].join(), '300,-300,0,'); });
    t('focusRange counts preferred ranges, for the craft and for a point', () => { const c = ctxOf(setup());
      return eq([read('craft.focusRange', c), read('point.focusRange', Object.assign({}, c, { point: [900, 500] }))].join(), '1.8,1'); });
    t('no enemy: no odds and no focus', () => { const c = ctxOf(setup(GEAR, 3900));
      return eq([read('craft.odds', c), read('craft.focusRange', c)].join(), ','); });
    t('ally distances', () => { const c = ctxOf(setup(GEAR, 1400, [{ id: 'a', team: 0, x: 500, y: 900 }]));
      return eq([read('craft.allyCentroidDistance', c), read('point.nearestAllyDistance', Object.assign({}, c, { point: [500, 800] }))].join(), '400,100'); });
    t('enemiesShootingMe and shotByAllies read the shot log; the window is a role constant', () => {
      const s = setup(GEAR, 1400, [{ id: 'a', team: 0, x: 500, y: 900 }]); ED.run(s.w, 0.1); s.w.shotLog.length = 0;
      s.w.shotLog.push({ tick: s.w.tick, shooterId: 'e', targetId: 'me', shooterTeam: 1 }, { tick: s.w.tick, shooterId: 'a', targetId: 'e', shooterTeam: 0 });
      s.w.tick += Math.round(20 / s.w.dt);
      const count = () => M().registries.sets.enemiesShootingMe(ctxOf(s)).length, before = count(), c = ctxOf(s);
      const allies = read('obj.shotByAllies', Object.assign({}, c, { candidate: c.enemies[0] })), shot = c.enemies[0].shotByAllies(30);
      M().initCraft(s.w, s.me, 'frontline', { 'c:underFireSeconds': 10 });
      return eq([before, count(), shot, allies].join(), '1,0,true,false'); });
    t('every role schema lists the under-fire window', () => Object.keys(D().roles).every(id => M().schema(id).some(x => x.rows.some(r => r.key === 'c:underFireSeconds'))));
    t('an override changes the engage score', () => { const s = setup(); M().initCraft(s.w, s.me, 'frontline', { 'g:engage/factors/enemyPresent/value': 40 });
      const c = ctxOf(s, { odds: 0.5 }, { shieldFraction: 1, energyFraction: 1 });
      return eq(M().evaluate(M().defOf(s.me, 'g', 'engage').factors, c).total, 40); });

    const fight = () => {
      const list = [];
      for (let i = 0; i < 8; i++) list.push({ id: 'c' + i, team: i < 4 ? 0 : 1, x: i < 4 ? 300 : 2300, y: 700 + (i % 4) * 250, eq: GEAR, role: 'frontline' });
      const w = ED.world(list, { seed: 5 }), seen = {}; let bad = '';
      for (let i = 0; i < 9000; i++) {
        STS.sim.step(w);
        for (const e of w.events.drain()) {
          seen[e.type] = (seen[e.type] || 0) + 1;
          if (e.type === 'TaskPlaced' && e.taskId === 'fallBack') seen.fallBack = true;
          if (e.type === 'MindDecided' && STS.sim.isOffline(w, w.byId.get(e.craftId))) bad = 'an offline craft thought';
                  }
        if (w.crafts.some(c => !(c.energy >= 0 && c.energy <= c.energyMax))) bad = 'energy out of range';
      }
      return { seen, bad, end: STS.sim.snapshot(w) };
    };
    t('a 4 v 4 battle of 15 min is deterministic, fires, falls back and runs cleanly', () => { const a = fight(), b = fight();
      return eq([a.end === b.end, a.bad, !!a.seen.ShotFired, !!a.seen.fallBack].join(), 'true,,true,true'); });
    t('an offline craft does not think', () => { const s = setup(); s.me.energy = 0; s.me.generation = 0;
      return eq(ED.ofType(ED.run(s.w, 40), 'MindDecided').filter(e => e.craftId === 'me').length, 0); });
  });

  groups.push(({ g, t, eq, ED }) => {
    g('ED S34 skirmisher');
    const M = () => STS.mind, D = () => STS.data.decisions;
    const REST = ['c1_shield', 'c1_reactor', 'c1_battery'];
    const setup = (weapons = ['c1_cannon'], x = 1500, cfg) => {
      const w = ED.world([{ id: 'me', team: 0, x: 500, y: 500, eq: weapons.concat(REST), role: 'skirmisher', cfg }, { id: 'e', team: 1, x, y: 500, eq: ['c1_cannon'].concat(REST) }]);
      return { w, me: w.byId.get('me') };
    };
    const ctxOf = s => Object.assign(M().snapshot(s.w, s.me), { me: s.me });
    const share = () => D().roleParams.find(p => p.k === 'standoffFraction').byRole.skirmisher;
    const reach = id => STS.data.weapons[id].maxRange;

    t('the role is ready, offered and valid for a craft', () => eq([M().roleStatus('skirmisher').ready, STS.fleet.validateConfig({ role: 'skirmisher' }).ok].join(), 'true,true'));
    t('standoff is the role share of the weapon maximum range', () => ['c1_cannon', 'c1_medium_cannon', 'c2_small_cannon'].every(id =>
      eq(M().standoffOf(setup([id]).me).toFixed(3), (share() * reach(id)).toFixed(3)) === true));
    t('the longest mounted weapon counts', () => eq(M().standoffOf(setup(['c1_medium_cannon', 'c1_cannon']).me).toFixed(3), (share() * Math.max(reach('c1_cannon'), reach('c1_medium_cannon'))).toFixed(3)));
    t('fire range is 0.92 of the longest weapon range, the kept distance 0.87', () => { const { me } = setup(['c1_cannon', 'c1_medium_cannon']),
      long = Math.max(reach('c1_cannon'), reach('c1_medium_cannon'));
      return eq([M().taskRange(me).toFixed(3), M().standoffOf(me).toFixed(3)].join(), [(0.92 * long).toFixed(3), (0.87 * long).toFixed(3)].join()); });
    t('the task queue shows the ordered action with its distance, not the task name', () => { const s = setup(['c1_cannon']);
      M().placeTask(s.w, s.me, Object.assign({ id: 'holdStandoff' }, D().tasks.holdStandoff), 'hull', { kind: 'keepDistance', targetId: 'e', distance: 391.5 });
      const hull = () => M().queueCards(s.w, s.me).find(q => q.label === 'hull');
      const live = hull().live[0].action; M().endTask(s.w, s.me, s.me.mind.tasks.hull[0], 'cancelled');
      return eq([live, hull().ended[0].action].join('; '), 'Keep distance (392) \u2192 e; Keep distance (392) \u2192 e'); });
    t('without a weapon the preferred range stands in', () => { const s = setup([]); return eq(M().standoffOf(s.me), share() * s.me.mind.settings.preferredRange); });
    t('the share is a role constant in the schema', () => { const s = setup(['c1_cannon'], 1500, { roleConst: { skirmisher: { 'p:standoffFraction': 0.5 } } });
      return eq([M().standoffOf(s.me), M().schema('skirmisher').some(x => x.rows.some(r => r.key === 'p:standoffFraction'))].join(), 0.5 * reach('c1_cannon') + ',true'); });
    t('holdStandoff scores 100, 0 and 60 at ratios 0.7, 0.95 and 1.25', () => eq([0.7, 0.95, 1.25].map(ratio => {
      const s = setup(), c = ctxOf(s); c.enemies = [{ pos: [500 + ratio * M().standoffOf(s.me), 500] }];
      return Math.round(M().evaluate(D().tasks.holdStandoff.factors, c).total); }).join(), '100,0,60'));
    const holdPlan = s => M().lookup('planners', D().tasks.holdStandoff.action.type).plan(D().tasks.holdStandoff, ctxOf(s), s.w);
    t('Hold long range keeps the role share of the longest weapon range', () => {
      const d = holdPlan(setup(['c1_cannon', 'c1_medium_cannon'], 1300)).payload;
      return eq([d.kind, d.distance.toFixed(3)].join(), 'keepDistance,' + (share() * Math.max(reach('c1_cannon'), reach('c1_medium_cannon'))).toFixed(3)); });
    t('Hold long range points at the nearest enemy inside the radius, and places nothing without one', () => {
      const w = ED.world([{ id: 'me', team: 0, x: 500, y: 500, eq: ['c1_cannon'].concat(REST), role: 'skirmisher' },
        { id: 'far', team: 1, x: 1400, y: 500 }, { id: 'near', team: 1, x: 500, y: 1100 }, { id: 'friend', team: 0, x: 600, y: 500 }]);
      const none = holdPlan(setup(['c1_cannon'], 3900));
      return eq([holdPlan({ w, me: w.byId.get('me') }).payload.targetId, none.payload, none.vetoed].join(), 'near,,true'); });
    t('a thinking skirmisher backs off to that distance from a still enemy', () => {
      const w = ED.world([{ id: 'me', team: 0, x: 1000, y: 1500, eq: ['c1_cannon'].concat(REST), role: 'skirmisher', cfg: { roleConst: { skirmisher: { 'c:impulsive': 0 } } } },
        { id: 'e', team: 1, x: 1200, y: 1500, eq: [], role: 'idle' }]), me = w.byId.get('me'), e = w.byId.get('e');
      ED.run(w, 90);
      const a = me.actions.find(x => x.type === 'keepDistance'), gap = Math.hypot(me.x - e.x, me.y - e.y);
      return (!!a && a.params.targetId === 'e' && Math.abs(gap - share() * reach('c1_cannon')) < 25) || [a && a.params.targetId, gap].join(); });
    t('no enemy: no standoff readings', () => { const c = ctxOf(setup(['c1_cannon'], 3900)); return eq(M().registries.inputs['craft.nearestEnemyStandoff'].read(c, {}), null); });
    t('an attack order carries the fire range; other roles carry the preferred range', () => {
      const order = role => { const s = setup(), c = ctxOf(s); if (role) M().initCraft(s.w, s.me, role);
        const id = role ? 'attackTarget' : 'longShot', group = M().groupsOf(s.me)[0];                // each role's own attack task
        return M().lookup('planners', 'attackTarget').plan(Object.assign({ id }, D().tasks[id]), M().groupContext(ctxOf(s), group), s.w).payload.range; };
      return eq([order().toFixed(1), order('scout')].join(), (0.92 * reach('c1_cannon')).toFixed(1) + ',500'); });
    t('a thinking skirmisher gives its weapon that hold range', () => { const s = setup(['c1_cannon'], 1500, { roleConst: { skirmisher: { 'c:impulsive': 0 } } });
      ED.run(s.w, 31); return eq(Math.round(s.me.weapons[0].holdRange), Math.round(0.92 * reach('c1_cannon'))); });
    t('3 v 3 skirmisher against frontline for 15 min is deterministic and runs cleanly', () => {
      const fight = () => { const list = [];
        for (let i = 0; i < 6; i++) list.push({ id: 'c' + i, team: i < 3 ? 0 : 1, x: i < 3 ? 300 : 2300, y: 800 + (i % 3) * 300, eq: ['c1_cannon'].concat(REST), role: i < 3 ? 'skirmisher' : 'frontline' });
        const w = ED.world(list, { seed: 7 }), seen = {}; let bad = false;
        for (let i = 0; i < 9000; i++) { STS.sim.step(w); for (const e of w.events.drain()) seen[e.type === 'TaskPlaced' ? e.taskId : e.type] = true;
          if (w.crafts.some(c => !(c.energy >= 0 && c.energy <= c.energyMax))) bad = true; }
        return { seen, bad, end: STS.sim.snapshot(w) }; };
      const a = fight(), b = fight();
      return eq([a.end === b.end, a.bad, ['holdStandoff', 'longShot', 'ShotFired'].filter(k => !a.seen[k]).join(' ')].join(), 'true,false,'); });
  });

  groups.push(({ g, t, eq, ED }) => {
    g('ED F1 role descriptions and validator');
    const M = () => STS.mind, D = () => STS.data.decisions, copy = o => JSON.parse(JSON.stringify(o));
    const KINDS = ['inputs', 'sets', 'planners', 'cancels'];
    const BASE = ['engage', 'withdraw', 'stayTogether', 'powerManagement'];
    /** A data set with one more role, 'custom', built the way an import would add it: the goals of Combat: Basic. */
    const custom = (mutate, goals = BASE) => { const d = copy(D());
      d.roles.custom = { id: 'custom', name: 'Custom', goals: goals.slice() }; d.roleGoals.custom = goals.slice();
      for (const p of d.roleParams) if ('frontline' in p.byRole) p.byRole.custom = p.byRole.frontline;
      if (mutate) mutate(d);
      return d; };
    const problems = mutate => M().validateRole('custom', custom(mutate));
    const factor = (d, f) => d.goals.engage.factors.push(Object.assign({ id: 'x', label: 'x' }, f));
    /** Refused, and the reason says `text`. */
    const refused = (mutate, text) => { const got = problems(mutate); return got.some(p => p.includes(text)) || 'got: ' + (got.join('; ') || 'nothing'); };

    t('every registered name is described, with the same type and component', () => {
      const off = [];
      for (const kind of KINDS) for (const [id, entry] of Object.entries(M().registries[kind])) {
        const about = M().describe(kind, id);
        if (/^test\./.test(id)) continue;                                     // names other tests register for a moment
        if (!about) off.push(id + ' not described');
        else if (kind === 'inputs' && about.type !== entry.type) off.push(id + ' type');
        else if (kind === 'planners' && about.component !== entry.component) off.push(id + ' component');
      }
      return !off.length || off.join(', '); });
    t('each built input and set works with only the contexts its description asks for', () => {
      const w = ED.world([{ id: 'a', team: 0, x: 800, y: 800, eq: ['c1_cannon', 'c1_shield', 'c1_reactor', 'c1_battery'], role: 'skirmisher' }, { id: 'b', team: 0, x: 900, y: 900 },
        { id: 'c', team: 1, x: 1400, y: 800, eq: ['c1_cannon', 'c1_reactor', 'c1_battery'] }]), me = w.byId.get('a'), off = [];
      ED.run(w, 1);
      const context = needs => { let c = Object.assign(M().snapshot(w, me), { me });
        const group = M().groupsOf(me)[0];
        if (needs.includes('group') || needs.includes('groupTask')) c = M().groupContext(c, group);
        if (needs.includes('groupTask')) M().prepareGroup(c, group, Object.assign({ id: 'engageTarget' }, D().tasks.engageTarget));
        if (needs.includes('point')) c = M().pointContext(c, [1000, 1000]);
        if (needs.includes('ship')) c = M().candidateContext(c, c.enemies[0]);
        if (needs.includes('part')) c = M().candidateContext(c, STS.sim.powerParts(me)[0]);
        return c; };
      const sample = { component: 'hull', task: 'fallBack', window: 30 };
      for (const id of Object.keys(M().catalogue.inputs)) {
        const about = M().describe('inputs', id);
        if (!about.built) continue;
        const args = {}; for (const [k, rule] of Object.entries(about.args || {})) if (!rule.optional) args[k] = sample[k];
        const role = about.settings ? Object.keys(D().roleParams.find(r => r.k === about.settings[0]).byRole)[0] : null;
        try {
          if (role && me.mind.role !== role) M().initCraft(w, me, role);
          const v = M().readInput(id, args, context(about.needs));
          if (!(v === null || (about.type === 'bool' ? typeof v === 'boolean' : Number.isFinite(v)))) off.push(id + ' gave ' + v);
        } catch (e) { off.push(id + ': ' + e.message); }
      }
      for (const id of Object.keys(M().catalogue.sets)) { const about = M().describe('sets', id);
        if (about.built) try { if (!Array.isArray(M().queryObjects(id, context(about.needs)))) off.push(id); } catch (e) { off.push(id + ': ' + e.message); } }
      return !off.length || off.join('; '); });
    t('the whole shipped data passes, unfinished roles included', () => { const got = M().lint(); return !got.length || got.slice(0, 5).join('; '); });
    t('the three playable roles pass the strict check', () => eq(['scout', 'frontline', 'skirmisher'].flatMap(id => M().validateRole(id)).join('; '), ''));
    t('an unfinished role fails the strict check only for names without code', () => Object.keys(D().roles).filter(id => !M().roleStatus(id).ready).every(id => {
      const got = M().validateRole(id); return got.length > 0 && got.every(p => p.endsWith('has no code yet')); }));
    t('a well formed made-up role passes', () => eq(problems().join('; '), ''));

    // the six mistakes of the feasibility report
    t('refused: a point input scoring a goal', () => refused(d => factor(d, { kind: 'curveOf', input: 'point.borderDistance', points: [[0, 1]] }), 'it needs a point'));
    t('refused: a curve with no points', () => refused(d => factor(d, { kind: 'curveOf', input: 'craft.energyFraction', points: [] }), 'at least one'));
    t('refused: an attack action on a movement task', () => refused(d => { d.tasks.takePosition.action = copy(d.tasks.engageTarget.action); }, 'drives the weaponGroup'));
    t('refused: a flat factor without a value', () => refused(d => factor(d, { kind: 'flat', input: 'always' }), 'no value'));
    t('refused: a misspelled input name', () => refused(d => factor(d, { kind: 'flat', input: 'alwayz', value: 1 }), 'unknown input alwayz'));

    const one = f => d => factor(d, f), flat = more => Object.assign({ kind: 'flat', input: 'always', value: 1 }, more);
    const table = [
      ['a misspelled field', one(flat({ valeu: 2 })), 'unknown field valeu'],
      ['a value that is text', one(flat({ value: '5' })), 'must be a number'],
      ['a value out of range', one(flat({ value: 1e9 })), 'must be from'],
      ['a number input in a flat factor', one(flat({ input: 'craft.odds' })), 'a bool is needed'],
      ['an argument left out', one(flat({ input: 'craft.hasOrder' })), 'argument component: is missing'],
      ['a task that does not exist', one(flat({ input: 'craft.hasTask', args: { task: 'fallBak' } })), 'unknown task fallBak'],
      ['a ship list in an area curve', one({ kind: 'areaCurve', query: 'enemies', points: [[0, 1]] }), 'cannot use enemies'],
      ['unsorted curve points', one({ kind: 'curveOf', input: 'craft.odds', points: [[1, 0], [0, 1]] }), 'not sorted'],
      ['a gap in a factor list', d => { d.goals.engage.factors.length++; }, 'must be an object'],
      ['a factor id with a slash', one(flat({ id: 'a/b' })), 'needs an id'],
      ['a role with no goals', d => { d.roleGoals.custom = []; d.roles.custom.goals = []; }, 'no goals'],
      ['a setting an input needs', one({ kind: 'curveOf', input: 'craft.nearestEnemyStandoff', points: [[0, 1]] }), 'needs the setting standoffFraction'],
      ['a cancel rule that needs a target on a movement task', d => { d.tasks.fallBack.cancelWhen.push({ id: 'targetGone' }); }, 'only works on a weaponGroup'],
      ['a cancel rule without its number', d => { d.tasks.engageTarget.cancelWhen = [{ id: 'hitsByGroup' }]; }, 'no n'],
      ['an action without its owner entry', d => { delete d.actionOwners.fallBack; }, 'no action owner'],
      ['an action without its candidate factors', d => { delete d.tasks.engageTarget.action.candidateFactors; }, 'no candidateFactors'],
      ['a huge number of sample points', d => { d.tasks.fallBack.action.samples = 1e7; }, 'samples must be'],
      ['a fixed number of sample points, however small', d => { d.tasks.fallBack.action.samples = 5; }, 'not a fixed number'],
    ];
    for (const [name, mutate, text] of table) t('refused: ' + name, () => refused(mutate, text));

    t('junk in any field of a role never makes the validator throw', () => {
      const junk = [undefined, null, 0, -1, NaN, '', 'x', true, [], [null], {}, 'constructor', '__proto__'];
      const d = custom(), owners = [d.roles.custom, d.goals.engage, d.goals.engage.factors[0], d.tasks.engageTarget, d.tasks.engageTarget.action,
        d.tasks.engageTarget.action.candidateFactors[0], d.tasks.takePosition.action, d.tasks.takePosition.action.pointFactors[0], d.tasks.engageTarget.cancelWhen[0], d.roleGoals, d.actionOwners];
      let runs = 0;
      for (const o of owners) for (const k of Object.keys(o)) { const keep = o[k];
        for (const v of junk) { o[k] = v; try { M().validateRole('custom', d); M().validate(d); runs++; } catch (e) { return k + ' = ' + String(v) + ': ' + e.message; } }
        o[k] = keep; }
      return runs > 500 || runs; });
    t('a data set that is not one is reported, not thrown', () => eq([null, 5, {}, { roles: {} }].every(x => M().validate(x).length === 1), true));
    t('a role that passes is ready and fights without an error', () => {
      const d = custom(x => factor(x, flat({ id: 'extra', value: 5 }))), keep = STS.data;
      if (M().validateRole('custom', d).length) return 'refused';
      STS.data = Object.freeze(Object.assign({}, keep, { decisions: d }));
      try { const w = ED.world([0, 1, 2, 3].map(i => ({ id: 'c' + i, team: i < 2 ? 0 : 1, x: i < 2 ? 1500 : 2300, y: 1000 + 200 * (i % 2), eq: ['c1_cannon', 'c1_reactor', 'c1_battery'], role: 'custom' })));
        const events = ED.run(w, 90);
        return (M().roleStatus('custom').ready && ED.ofType(events, 'MindDecided').length > 0) || 'no decisions';
      } finally { STS.data = keep; } });
  });

  groups.push(({ g, t, eq, ED }) => {
    g('ED F2 role library and sts-role files');
    const M = () => STS.mind, L = () => STS.mind.library, F = () => STS.fleet, shipped = () => STS.data.decisions;
    /** Runs fn with an empty library and empties it again, also when fn throws. */
    const clean = fn => () => { L().clear(); try { return fn(); } finally { L().clear(); } };
    const doc = (from = 'frontline', id = 'mine') => L().copy(from, id, 'My role');
    const added = d => { const r = L().add(d); if (!r.ok) throw new Error(r.errors.join('; ')); return r.id; };
    const refused = (mutate, text, from) => { const d = doc(from); mutate(d); const r = L().add(d);
      return (!r.ok && r.errors.join('; ').includes(text) && !L().ids().length) || (r.ok ? 'accepted' : r.errors.join('; ')); };

    t('with nothing added the game reads the shipped data itself', clean(() => M().data() === shipped()));
    t('an added role is playable and listed with its hint; removing it takes it away', clean(() => {
      added(doc());
      const r = F().readyRoles().find(x => x.id === 'mine');
      if (!r || r.name !== 'My role' || !r.hint || !F().validateConfig({ role: 'mine' }).ok) return 'not offered';
      L().remove('mine');
      return M().data() === shipped() && !F().validateConfig({ role: 'mine' }).ok; }));
    t('adding leaves the shipped data alone and the merged data cannot be changed', clean(() => {
      const before = JSON.stringify(shipped()); added(doc());
      return JSON.stringify(shipped()) === before && Object.isFrozen(M().data().goals.mine_engage.factors) && !M().validate(M().data(), { planned: true }).length; }));
    t('every goal and task of a copy is its own, with the references moved', clean(() => {
      const d = doc(), s = JSON.stringify(d);
      return Object.keys(d.goals).concat(Object.keys(d.tasks)).every(id => id.startsWith('mine_') && !shipped().goals[id] && !shipped().tasks[id])
        && !/"task":"(?!mine_)/.test(s) && /"task":"mine_/.test(s); }));
    t('a copy of an added role does not stack prefixes', clean(() => {
      added(doc()); return Object.keys(L().copy('mine', 'two', 'Two').goals).includes('two_engage'); }));
    t('export then import gives the same file', clean(() => {
      added(doc()); const text = L().text('mine'), read = L().parse(text);
      L().clear(); return read.ok && L().add(read.doc).ok && L().text('mine') === text; }));

    // the point of countsAs and the retargeting: a copy behaves exactly like its original
    const fight = (role, as = role) => {
      const w = ED.world([0, 1, 2, 3].map(i => ({ id: 'c' + i, team: i < 2 ? 0 : 1, x: i < 2 ? 1500 : 2300, y: 1000 + 200 * (i % 2), eq: ['c1_cannon', 'c1_reactor', 'c1_battery'], role: i < 2 ? role : 'scout', cfg: i < 2 ? { evaluationRadius: RADIUS[as] } : {} })), { seed: 5 });
      const events = ED.run(w, 600);
      return JSON.stringify([w.crafts.map(c => [c.x, c.y, c.energy, c.condition]), events.map(e => [e.type, e.tick, e.craftId])]); };
    for (const from of ['scout', 'frontline', 'skirmisher']) t('a copy of ' + from + ' fights exactly like it', clean(() => { const was = fight(from); added(doc(from)); return fight('mine', from) === was; }));
    t('a copied energy task still counts as drawing energy and charging up', clean(() => {
      added(doc()); const tasks = M().data().tasks;
      return eq([tasks.mine_drawEnergy.countsAs, tasks.mine_chargeUp.countsAs].join(), 'drawEnergy,chargeUp'); }));

    t('an edit reaches the settings schema, overrides and craft numbers at once', clean(() => {
      const d = doc(), craft = { config: { role: 'mine' } }; added(d);
      const KEY = 'p:contactMemorySeconds', def = () => M().schema('mine').flatMap(x => x.rows).find(r => r.key === KEY).def;
      if (M().num(craft, KEY) !== 90 || def() !== 90) return 'start';
      d.settings.contactMemorySeconds = 120; if (!L().add(d, { replace: true }).ok) return 'refused';
      return eq([M().num(craft, KEY), def()].join(), '120,120'); }));
    t('a factor removed by an edit is no longer a setting', clean(() => {
      const d = doc(); added(d);
      const { key, def } = M().schema('mine').flatMap(x => x.rows).find(r => r.key.startsWith('g:mine_engage/factors/odds/'));
      if (M().validateOverrides('mine', { [key]: def }).length) return 'no such row before';
      d.goals.mine_engage.factors = d.goals.mine_engage.factors.filter(f => f.id !== 'odds'); L().add(d, { replace: true });
      return M().validateOverrides('mine', { [key]: def }).length === 1; }));
    t('a craft can override a number of an added role', clean(() => {
      added(doc()); const r = F().setRoleConst({ role: 'mine' }, 'mine', 'c:underFireSeconds', 12);
      return r.ok && M().num({ config: r.config }, 'c:underFireSeconds') === 12; }));
    t('a role file can carry its own defaults for constants', clean(() => {
      const d = doc(); d.defaults = { 'c:underFireSeconds': 45 }; added(d);
      return eq([M().num({ config: { role: 'mine' } }, 'c:underFireSeconds'), M().num({ config: { role: 'frontline' } }, 'c:underFireSeconds'), L().copy('mine', 'two', 'Two').defaults['c:underFireSeconds']].join(), '45,30,45'); }));

    t('the equipment warnings follow what the role says it needs', clean(() => {
      const d = doc(); d.role.needs = ['converter']; added(d);
      const say = F().roleWarnings({ equipment: [], config: { role: 'mine' } }).join(';');
      return /Energy Converter/.test(say) && !/no weapon/.test(say) && /no shield/.test(say); }));
    t('a loadout file with an added role is read while the role is in the library', clean(() => {
      added(doc()); const config = F().readConfig({ role: 'mine' });
      return F().validateConfig(config).ok; }));

    t('refused: an id the game already has', clean(() => refused(d => { d.role.id = 'scout'; }, 'already has a role')));
    t('refused: a shipped goal id', clean(() => refused(d => { d.goals.engage = d.goals.mine_engage; }, 'already has a goal')));
    t('refused: a task the file does not hold', clean(() => refused(d => { delete d.tasks.mine_fallBack; }, 'no task mine_fallBack')));
    t('refused: a task nothing uses', clean(() => refused(d => { d.tasks.extra = d.tasks.mine_fallBack; }, 'no goal uses it')));
    t('refused: an unknown setting', clean(() => refused(d => { d.settings.radios = 5; }, 'unknown setting radios')));
    t('refused: an unknown field', clean(() => refused(d => { d.script = 'x'; }, 'unknown field script')));
    t('refused: another version', clean(() => refused(d => { d.version = 2; }, 'version 2')));
    t('refused: a default that is not a number of the role', clean(() => refused(d => { d.defaults = { 'c:nothing': 1 }; }, 'unknown setting')));
    t('refused: a default out of range', clean(() => refused(d => { d.defaults = { 'c:underFireSeconds': 1e9 }; }, 'must be from')));
    t('refused: countsAs with a task no rule looks for', clean(() => refused(d => { d.tasks.mine_fallBack.countsAs = 'fallBack'; }, 'countsAs')));
    t('refused: a behaviour with no code', clean(() => { let r; try { r = L().add(L().copy('combatAdvanced', 'mine', 'X')); } catch (e) { return e.message; } return !r.ok && /no code yet/.test(r.errors.join()); }));
    t('refused: the same id twice, unless replacing', clean(() => { added(doc()); return !L().add(doc()).ok && L().add(doc(), { replace: true }).ok; }));
    t('enemy deployment zone distance: to the other side, 0 inside it', () => {
      const read = p => M().registries.inputs['point.enemyZoneDistance'].read({ me: { team: 0 }, point: p,
        world: { map: { zones: [{ player: 0, x: 0, y: 0, w: 100, h: 100 }, { player: 1, x: 900, y: 0, w: 100, h: 100 }] } } });
      return eq([read([950, 50]), read([600, 50]), read([600, 500])].join(), '0,300,500');
    });
    t('weapon figures for the balance screen', () => eq(JSON.stringify(STS.rules.weaponFigures({ impact: 90, shotEnergy: 24, cooldown: 25, slots: 1, cost: 60 })),
      JSON.stringify({ ipE: 3.75, ipSe: 3.6, ipSl: 90, ipC: 3.6 / 60, score: 72.9 })));
    t('ipE counts the charge energy with the shot energy, and the score follows', () => {
      const f = STS.rules.weaponFigures({ impact: 90, shotEnergy: 24, chargeTime: 3, chargeRate: 2, cooldown: 25, slots: 1, cost: 60 });
      return eq([f.ipE, f.score].join(), [3, 3 * 3.6 * 90 * (3.6 / 60)].join());
    });
    t('weapon score: none when a figure has no value', () => eq(STS.rules.weaponFigures({ impact: 90, shotEnergy: 0, cooldown: 25, slots: 1, cost: 60 }).score, null));
    t('a built-in role is added and offered; a file with another version of it is refused', clean(() => {
      const problems = L().loadBuiltIn([doc()]), other = doc(); other.role.name = 'Changed';
      const r = L().include([other]);
      return !problems.length && !!F().readyRoles().find(x => x.id === 'mine') && !r.ok && /than the game has/.test(r.error) && L().include([doc()]).ok;
    }));
    t('a built-in role that cannot be used is reported, not thrown', clean(() => { const p = L().loadBuiltIn([{}]); return p.length === 1 && /was not loaded/.test(p[0]) && !L().ids().length; }));
    t('refused: goal ids another added role has', clean(() => { added(doc()); const d = doc(); d.role.id = 'other'; const r = L().add(d); return !r.ok && /the role mine already has/.test(r.error); }));
    t('refused: not JSON, not a role file, too large', clean(() => eq([L().parse('{'), L().parse('[]'), L().parse(' '.repeat(L().MAX_BYTES + 1))].map(r => r.error).join('|'),
      'The file is not valid JSON.|This is not a role file.|The file is too large (limit 256 KB).')));
    t('junk in any field of a file never makes the reader throw', clean(() => {
      const junk = [null, 0, -1, '', 'x', 'constructor', true, [], [null], {}, { a: 1 }];
      const d = doc(), owners = [d, d.role, d.settings, d.goals, d.goals.mine_engage, d.tasks, d.tasks.mine_fallBack, d.tasks.mine_fallBack.action];
      let runs = 0;
      for (const o of owners) for (const k of Object.keys(o).concat('__proto__')) { const had = Object.prototype.hasOwnProperty.call(o, k), keep = had ? o[k] : undefined;
        for (const v of junk) { Object.defineProperty(o, k, { value: v, enumerable: true, writable: true, configurable: true });
          const r = L().parse(JSON.stringify(d)); if (/could not be checked/.test(r.error)) return k + ' = ' + JSON.stringify(v) + ': ' + r.error; runs++; }
        if (had) o[k] = keep; else delete o[k]; }
      return runs > 400 || runs; }));
  });

  groups.push(({ g, t, eq, ED }) => {
    g('ED F3 files and battles carry their roles');
    const M = () => STS.mind, L = () => STS.mind.library, B = () => STS.blueprint;
    const clean = fn => () => { L().clear(); try { return fn(); } finally { L().clear(); } };
    const addMine = (id = 'mine', from = 'frontline') => { const r = L().add(L().copy(from, id, 'My role')); if (!r.ok) throw new Error(r.error); };
    const loadout = config => B().make('loadout', 'L', Object.assign({}, B().fromHull('firefly'), { config }));
    const scenario = ships => B().make('scenario', 'S', { map: B().newMap(), ships });
    const ship = (team, config, extra) => Object.assign({ hull: 'firefly', team, x: team ? 3600 : 400, y: 1500, heading: team ? 180 : 0, config }, extra);
    /** The file text of a document, read again with an empty library. */
    const reload = d => { const text = JSON.stringify(d); L().clear(); return B().parse(text); };

    t('files with shipped roles only have no roles field', clean(() => {
      addMine(); return !('roles' in loadout({ role: 'scout' })) && !('roles' in scenario([ship(0, { role: 'scout' })])); }));
    t('a loadout file carries its role and is read with an empty library', clean(() => {
      addMine(); const r = reload(loadout({ role: 'mine' }));
      return r.ok && r.doc.config.role === 'mine' && L().ids().join() === 'mine' || r.error; }));
    t('a role that only holds constants is carried too', clean(() => {
      addMine(); const r = reload(loadout({ role: 'scout', roleConst: { mine: { 'c:underFireSeconds': 45 } } }));
      return r.ok && L().ids().join() === 'mine' || r.error; }));
    t('a scenario carries each role once, also those of its loadouts', clean(() => {
      addMine(); addMine('other');
      const d = scenario([ship(0, { role: 'mine' }), ship(1, { role: 'mine' }, { hull: 'custom', loadout: loadout({ role: 'other' }) })]);
      if (d.roles.map(r => r.role.id).join() !== 'mine,other' || d.ships[1].loadout.roles) return JSON.stringify(Object.keys(d));
      const r = reload(d);
      return r.ok && L().ids().sort().join() === 'mine,other' || r.error; }));
    t('the same role already loaded is accepted, also with its fields in another order', clean(() => {
      addMine(); const d = JSON.parse(JSON.stringify(loadout({ role: 'mine' })));
      d.roles[0] = Object.fromEntries(Object.entries(d.roles[0]).reverse());
      return B().parse(JSON.stringify(d)).ok; }));
    t('a different role with a loaded id is refused and nothing is replaced', clean(() => {
      addMine(); const d = JSON.parse(JSON.stringify(loadout({ role: 'mine' })));
      d.roles[0].role.name = 'Changed';
      const r = B().parse(JSON.stringify(d));
      return !r.ok && /already loaded/.test(r.error) && L().get('mine').role.name === 'My role' || r.error; }));
    t('a refused file adds no role', clean(() => {
      addMine(); const d = JSON.parse(JSON.stringify(loadout({ role: 'mine' }))); d.integrity = -1;
      const r = reload(d); return !r.ok && !L().ids().length; }));
    t('one bad role refuses the file and leaves the library empty', clean(() => {
      addMine(); addMine('other');
      const d = JSON.parse(JSON.stringify(scenario([ship(0, { role: 'mine' }), ship(1, { role: 'other' })]))); d.roles[1].script = 'x';
      const r = reload(d); return !r.ok && /unknown field script/.test(r.error) && !L().ids().length || r.error; }));
    t('a role nothing in the file uses is not kept', clean(() => {
      addMine(); const d = JSON.parse(JSON.stringify(loadout({ role: 'mine' }))); d.config = { role: 'scout' };
      const r = reload(d); return r.ok && !r.doc.roles && !L().ids().length; }));
    t('a file without its role is still refused', clean(() => {
      addMine(); const d = JSON.parse(JSON.stringify(loadout({ role: 'mine' }))); delete d.roles;
      return !reload(d).ok; }));
    t('junk in the roles field is refused without a throw', clean(() => [null, 0, 'x', {}, [null], [1], [{}], [{ role: null }]].every(junk => {
      const d = Object.assign({}, loadout({ role: 'scout' }), { roles: junk }); return B().parse(JSON.stringify(d)).ok === false && !L().ids().length; })));
    t('a scenario battle carries its roles and fights like the original role', clean(() => {
      const fight = role => {
        const read = reload(scenario([ship(0, { role }), ship(1, { role: 'frontline' })]));
        const made = STS.scenario.toBattle(read.doc), battle = JSON.parse(JSON.stringify(made.battle));
        L().clear();                                      // the battle alone is enough
        const w = STS.sim.createWorld(battle, 7, { autonomy: true });
        for (let i = 0; i < 1200; i++) { STS.sim.step(w); w.events.drain(); }
        return JSON.stringify(w.crafts.map(c => [c.x, c.y, c.condition, c.energy]));
      };
      addMine(); const a = fight('mine'); L().clear(); const b = fight('frontline');
      return a === b || 'differs'; }));
  });

  groups.push(({ g, t, eq, ED }) => {
    g('ED S35 detachment');
    const M = () => STS.mind, D = () => STS.data.decisions;
    const GEAR = ['c1_cannon', 'c1_shield', 'c1_reactor', 'c1_battery'];
    /** 'me' near the left edge, so its assumed enemy is on the right edge; one enemy at x. */
    const setup = (x = 3900, cfg) => {
      const w = ED.world([{ id: 'me', team: 0, x: 1500, y: 1500, eq: GEAR, role: 'combatDetachment', cfg }, { id: 'e', team: 1, x, y: 1500, eq: GEAR }]);
      return { w, me: w.byId.get('me') };
    };
    const ctxOf = s => Object.assign(M().snapshot(s.w, s.me), { me: s.me });
    const read = (id, ctx, args) => M().registries.inputs[id].read(ctx, args || {});
    const task = id => Object.assign({ id }, D().tasks[id]);
    const plan = (s, id) => M().lookup('planners', D().tasks[id].action.type).plan(task(id), ctxOf(s), s.w, () => {});
    const mark = (s, x, y = 1500, opts = { range: 300 }) => M().addMarker(s.w, s.me, 'takePosition', [x, y], opts);
    const from = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

    t('the role is ready, offered and valid for a craft', () => eq([M().roleStatus('combatDetachment').ready, STS.fleet.validateConfig({ role: 'combatDetachment' }).ok, STS.fleet.readyRoles().some(r => (r.id || r) === 'combatDetachment')].join(), 'true,true,true'));
    t('advanceProgress is positive toward the assumed enemy, negative away, 0 sideways at the start', () => { const s = setup(), c = ctxOf(s);
      const at = p => read('point.advanceProgress', M().pointContext(c, p)), to = s.me.mind.assumedEnemyPos;
      const toward = [0, 1].map(i => c.craft.pos[i] + (to[i] - c.craft.pos[i]) * 100 / from(to, c.craft.pos)), away = [0, 1].map(i => 2 * c.craft.pos[i] - toward[i]);
      return eq([Math.round(at(toward)), Math.round(at(away)), at(c.craft.pos)].join(), '100,-100,0'); });
    t('stepLength is the distance from the craft', () => eq(read('point.stepLength', M().pointContext(ctxOf(setup()), [1800, 1900])), 500));
    t('enemyPressure is 0 at 600 u, 1 at 175 u, 200/425 at 400 u', () => { const c = ctxOf(setup(1600));
      return eq([600, 175, 400, 50, 900].map(d => read('point.enemyPressure', M().pointContext(c, [1600 - d, 1500])).toFixed(4)).join(), '0.0000,1.0000,0.4706,1.0000,0.0000'); });
    t('enemyPressure sums over enemies and reads its arguments', () => { const c = M().pointContext(ctxOf(setup()), [1000, 1000]);
      c.enemies = [{ pos: [1175, 1000] }, { pos: [1000, 1175] }];
      return eq([read('point.enemyPressure', c), read('point.enemyPressure', c, { zeroAt: 275, span: 200 })].join(), '2,1'); });
    t('no marker: none known and no border reading', () => { const c = ctxOf(setup());
      return eq([read('craft.hasPositionMarker', c), read('craft.positionMarkerBorderDistance', c)].join(), 'false,'); });
    t('the nearest border counts, negative inside', () => { const s = setup(); mark(s, 2100); mark(s, 1500, 2500, { range: 900 });
      const outside = read('craft.positionMarkerBorderDistance', ctxOf(s)); mark(s, 1600);
      return eq([read('craft.hasPositionMarker', ctxOf(s)), outside, read('craft.positionMarkerBorderDistance', ctxOf(s))].join(), 'true,100,-200'); });
    t('a marker is placed at a positive point with range 300 and lifetime 90', () => { const s = setup(), p = plan(s, 'placeAdvanceMarker'), best = p.items.find(i => i.id === p.bestId);
      return eq([p.vetoed, best.score > 0, p.payload.markerType, p.payload.range, p.payload.lifetime, from(p.payload.point, best.pos)].join(), 'false,true,takePosition,300,90,0'); });
    t('the carried out task leaves a marker that ends after 90 s', () => { const s = setup(), p = plan(s, 'placeAdvanceMarker');
      M().placeTask(s.w, s.me, task('placeAdvanceMarker'), 'marker', p.payload);
      const m = s.w.markers[0];
      return eq([s.w.markers.length, m.type, m.range, (m.deadlineTick - m.placedTick) * s.w.dt, m.value].join(), '1,takePosition,300,90,1'); });
    t('no point above 0: nothing is placed', () => { const s = setup(), def = task('placeAdvanceMarker');
      def.action = Object.assign({}, def.action, { pointFactors: [{ id: 'z', label: 'z', kind: 'flat', input: 'always', value: 0 }] });
      const p = M().lookup('planners', 'placePositionMarker').plan(def, ctxOf(s), s.w, () => {});
      return eq([p.vetoed, p.payload, p.bestId].join(), 'true,,'); });
    t('range and lifetime are role constants', () => { const s = setup(3900, { roleConst: { combatDetachment: { 'a:placePositionMarker/markerRange': 150, 'a:placePositionMarker/markerLifetime': 40 } } });
      const p = plan(s, 'placeAdvanceMarker'); return eq([p.payload.range, p.payload.lifetime].join(), '150,40'); });
    t('every number of the role is in the schema', () => { const keys = M().schema('combatDetachment').flatMap(x => x.rows.map(r => r.key));
      return ['a:placePositionMarker/markerRange', 'a:placePositionMarker/markerLifetime', '/args/zeroAt', '/args/span'].filter(k => !keys.some(x => x.endsWith(k))).join() === ''; });
    t('each known position marker takes 80 off the goal and both placing tasks', () => { const s = setup(2500);
      const scores = () => { const c = Object.assign(ctxOf(s), { odds: 0.5 });
        return [D().goals.detachmentMarking, D().tasks.placeAdvanceMarker, D().tasks.placeStandoffMarker].map(d => M().evaluate(d.factors, c).total); };
      const free = scores(); mark(s, 1700);
      return eq(scores().map((v, i) => Math.round(free[i] - v)).join(), '80,80,80'); });
    t('around the marker: points lie inside its radius', () => { const s = setup(); mark(s, 2200);
      const p = plan(s, 'moveToPositionMarker');
      return eq([p.items.length, p.items.every(i => from(i.pos, [2200, 1500]) <= 300), p.items.some(i => from(i.pos, [2200, 1500]) > 100)].join(), '20,true,true'); });
    t('around a marker beyond the evaluation radius: one point on the radius edge toward it', () => { const s = setup(); mark(s, 2900);   // reaches in, centre 1400 u away
      const p = plan(s, 'moveToPositionMarker');
      return eq([p.items.length, p.items[0].pos.map(Math.round).join(' ')].join(), '1,2700 1500'); });
    t('around a marker that is not known: the craft own disk', () => { const p = plan(setup(), 'moveToPositionMarker');
      return eq([p.items.length, p.items.every(i => from(i.pos, [1500, 1500]) <= 1200)].join(), '20,true'); });
    t('4 v 4 detachment battle places markers and moves into them, the same way twice', () => {
      const fight = () => { const list = [];
        for (let i = 0; i < 8; i++) list.push({ id: 'c' + i, team: i < 4 ? 0 : 1, x: i < 4 ? 300 : 3300, y: 800 + (i % 4) * 300, eq: GEAR, role: 'combatDetachment' });
        const w = ED.world(list, { seed: 11 }), seen = {}, inside = new Set(); let bad = false;
        for (let i = 0; i < 9000; i++) { STS.sim.step(w); for (const e of w.events.drain()) seen[e.type === 'TaskPlaced' ? e.taskId : e.type === 'MarkerPlaced' ? e.markerType : e.type] = true;
          for (const c of w.crafts) if (w.markers.some(m => m.side === c.team && m.craftId !== c.id && from([c.x, c.y], m.pos) <= m.range)) inside.add(c.id);
          if (w.crafts.some(c => !(c.energy >= 0 && c.energy <= c.energyMax))) bad = true; }
        return { seen, inside: inside.size, bad, end: STS.sim.snapshot(w) }; };
      const a = fight(), b = fight();
      const missing = ['takePosition', 'moveToPositionMarker', 'detachmentAttack', 'ShotFired'].filter(k => !a.seen[k]).join(' ');
      return eq([a.end === b.end, a.bad, missing, a.inside > 0].join(), 'true,false,,true'); });
  });

  groups.push(({ g, t, eq, ED }) => {
    g('ED S36 supply generator');
    const M = () => STS.mind, D = () => STS.data.decisions;
    const GEN = ['energy_converter', 'c2_reactor'], quiet = { roleConst: { supplyGenerator: { 'c:impulsive': 0 } } };
    /** A generator and Scout allies at the given distances to its right. */
    const setup = (dists = [], opts = {}) => {
      const w = ED.world([{ id: 'gen', team: 0, x: 1500, y: 1500, hull: 'bastion', eq: opts.eq || GEN, role: 'supplyGenerator', cfg: opts.cfg || quiet }]
        .concat(dists.map((d, i) => ({ id: 'a' + i, team: 0, x: 1500 + d, y: 1500 }))), { seed: opts.seed || 1 });
      return { w, me: w.byId.get('gen'), ally: i => w.byId.get('a' + i) };
    };
    const ctxOf = s => Object.assign(M().snapshot(s.w, s.me), { me: s.me });
    const read = (id, ctx, args) => M().registries.inputs[id].read(ctx, args || {});
    const task = id => Object.assign({ id }, D().tasks[id]);
    const plan = (s, id, ctx = ctxOf(s)) => M().lookup('planners', D().tasks[id].action.type).plan(task(id), ctx, s.w, () => {});
    const convGroup = s => M().groupsOf(s.me).find(x => x.kind === 'converter');
    const off = (s, ids) => { STS.sim.switchParts(s.w, 'gen', ids, 'off'); ED.run(s.w, D().numbers.powerSwitchSeconds + 1); };

    t('the role is ready, offered, and asks for a converter', () => eq([M().roleStatus('supplyGenerator').ready, STS.fleet.validateConfig({ role: 'supplyGenerator' }).ok,
      D().roles.supplyGenerator.needs.join()].join(), 'true,true,converter'));
    t('generation and low generation, with its argument', () => { const c = ctxOf(setup());
      return eq([read('craft.generation', c), read('craft.lowGeneration', c), read('craft.lowGeneration', c, { below: 4 })].join(), '4,true,false'); });
    t('group.hasConverter is true only for a converter group', () => { const s = setup([], { eq: ['c1_cannon'].concat(GEN) });
      return eq(M().groupsOf(s.me).map(x => read('group.hasConverter', M().groupContext(ctxOf(s), x))).join(), 'false,true'); });
    t('out of converter range beyond 130 u, and always for a weapon group', () => { const s = setup([129, 131], { eq: ['c1_cannon'].concat(GEN) }), c = ctxOf(s);
      const at = (x, i) => read('obj.outOfConverterRange', M().candidateContext(c, c.allies[i], x));
      const [weapon, conv] = M().groupsOf(s.me);
      return eq([at(conv, 0), at(conv, 1), at(weapon, 0)].join(), 'false,true,true'); });
    t('lowPowerAllies are those below 70 % energy, a role constant', () => { const s = setup([100, 200]); s.ally(0).energy = 69; s.ally(1).energy = 70;
      const low = () => M().queryObjects('lowPowerAllies', ctxOf(s)).map(a => a.id).join();
      const before = low(); s.me.config.roleConst.supplyGenerator['c:lowPowerAlly'] = 0.75;
      return eq(before + ' ' + low(), 'a0 a0,a1'); });
    t('the marker is placed once: +40 with none, range 100, 120 s, assigned to itself', () => { const s = setup();
      const tr = M().think(s.w, s.me), m = s.w.markers[0];
      return eq([tr.goals[0].total, tr.placed.taskId, s.w.markers.length, m.type, m.range, (m.deadlineTick - m.placedTick) * s.w.dt, m.value, m.assignees.join()].join(),
        '40,powerDrawMark,1,powerDraw,100,120,1,gen'); });
    t('no second marker while the first lives, again after it ends', () => { const s = setup(); M().think(s.w, s.me);
      const second = M().think(s.w, s.me).goals[0].total, during = s.w.markers.length;
      ED.run(s.w, 119); const one = s.w.markers.filter(m => m.type === 'powerDraw').length;
      ED.run(s.w, 40); const later = s.w.markers.filter(m => m.type === 'powerDraw');
      return eq([second, during, one, later.length, later[0] && later[0].id !== 'mk1'].join(), '0,1,1,1,true'); });
    t('marker range and lifetime are role constants', () => { const s = setup([], { cfg: { roleConst: { supplyGenerator: { 'a:placePowerDrawMark/markerRange': 150, 'a:placePowerDrawMark/markerLifetime': 40 } } } });
      const p = plan(s, 'powerDrawMark').payload; return eq([p.range, p.lifetime].join(), '150,40'); });
    t('a switched-off converter is seen and switched on again after the switching time', () => { const s = setup(), id = s.me.converters[0].id;
      const before = read('craft.converterOff', ctxOf(s)); off(s, [id]);
      const seen = read('craft.converterOff', ctxOf(s)), p = plan(s, 'enableConverters');
      M().placeTask(s.w, s.me, task('enableConverters'), 'power', p.payload);
      const secs = D().numbers.powerSwitchSeconds, on = () => !STS.sim.powerParts(s.me).find(x => x.id === id).off;
      ED.run(s.w, secs - 0.2); const early = on(); ED.run(s.w, 0.4);
      return eq([before, seen, p.payload.mode, secs, early, on()].join(), 'false,true,on,10,false,true'); });
    t('of equal converters the first in weapon group order is switched on, without a draw', () => {
      const s = setup([], { eq: ['energy_converter', 'energy_converter', 'c2_reactor'] }); off(s, s.me.converters.map(v => v.id));
      let draws = 0; const w = Object.create(s.w); w.random = () => { draws++; return s.w.random(); };
      const p = M().lookup('planners', 'switchBestConverter').plan(task('enableConverters'), ctxOf(s), w, () => {});
      return eq([p.payload.componentIds.join() === s.me.converters[0].id, draws].join(), 'true,0'); });
    t('no switched-off converter: the action is vetoed', () => { const p = plan(setup(), 'enableConverters'); return eq([p.vetoed, p.payload].join(), 'true,'); });
    t('chargeUpAlly scores by distance, capacity, charge and hull value', () => { const s = setup([100]); s.ally(0).energy = 20;
      const p = plan(s, 'chargeUpAlly', M().groupContext(ctxOf(s), convGroup(s)));
      return eq(p.items[0].score.toFixed(3), (1 + 10 + 50 * 0.5 / 0.7).toFixed(3)); });
    t('chargeUpAlly targets the best low ally and skips full and far ones', () => { const s = setup([60, 100, 125, 180]);
      s.ally(0).energy = 100; s.ally(1).energy = 50; s.ally(2).energy = 10; s.ally(3).energy = 0;
      const p = plan(s, 'chargeUpAlly', M().groupContext(ctxOf(s), convGroup(s)));
      return eq([p.items.map(i => i.id).join(' '), p.bestId].join(), 'a1 a2 a3,a2'); });
    t('every number of the role is in the schema', () => { const keys = M().schema('supplyGenerator').flatMap(x => x.rows.map(r => r.key));
      return eq(['a:placePowerDrawMark/markerRange', 'a:placePowerDrawMark/markerLifetime', 'a:placePowerDrawMark/markerValue', 'c:lowPowerAlly', '/args/below']
        .filter(k => !keys.some(x => x.endsWith(k))).join(), ''); });
    t('a low Scout draws energy from the generator and charges up to 98 %', () => {
      const s = setup([300], { cfg: {} }), a = s.ally(0); a.energy = 10;
      const seen = new Set(); let done = null, beam = false;
      for (let i = 0; i < 1800 && done === null; i++) { STS.sim.step(s.w);
        for (const e of s.w.events.drain()) {
          if (e.type === 'TaskPlaced') seen.add(e.craftId + ':' + e.taskId);
          if (e.type === 'ConverterBeamStarted' && e.targetId === 'a0') beam = true;
          if (e.type === 'TaskEnded' && e.taskId === 'chargeUp' && e.reason === 'completed') done = a.energy / a.energyMax;
        } }
      const missing = ['gen:powerDrawMark', 'a0:drawEnergy', 'gen:chargeUpAlly', 'a0:chargeUp'].filter(k => !seen.has(k)).join(' ');
      return eq([missing, beam, done !== null && done >= 0.98].join(), ',true,true'); });
  });

  groups.push(({ g, t, eq, ED }) => {
    g('ED S37 delivery marking');
    const M = () => STS.mind, D = () => STS.data.decisions;
    const task = () => Object.assign({ id: 'energyDeliveryMark' }, D().tasks.energyDeliveryMark);
    /** A tanker (energyMax 1000, preferred range 200) and allies [dx, missing of 100] to its right. */
    const setup = (list = [[300, 80], [350, 40], [1100, 100]], roleConst = {}) => {
      const w = ED.world([{ id: 'sup', team: 0, x: 1500, y: 1500, hull: 'bastion', eq: ['energy_converter'], role: 'supplyDelivery',
        cfg: { roleConst: { supplyDelivery: Object.assign({ 'c:impulsive': 0 }, roleConst) } } }]
        .concat(list.map(([dx], i) => ({ id: 'a' + i, team: 0, x: 1500 + dx, y: 1500 }))), { seed: 3 });
      const me = w.byId.get('sup'); me.energyMax = me.energy = 1000; me.mind.settings.preferredRange = 200;
      list.forEach(([, missing], i) => { const a = w.byId.get('a' + i); a.energyMax = 100; a.energy = 100 - missing; });
      return { w, me };
    };
    const ctxOf = s => Object.assign(M().snapshot(s.w, s.me), { me: s.me });
    const read = (id, ctx, args) => M().registries.inputs[id].read(ctx, args || {});
    const delivered = (s, x, range) => M().addMarker(s.w, s.me, 'supplyDelivered', [x, 1500], { range, lifetime: 300 });
    const plan = s => M().lookup('planners', 'placeSupplyZone').plan(task(), ctxOf(s), s.w, () => {});
    const think = s => M().think(s.w, s.me, { goals: [Object.assign({ id: 'supplyMarking' }, M().defOf(s.me, 'g', 'supplyMarking'))],
      tasks: { energyDeliveryMark: task() } });
    const zones = s => s.w.markers.filter(m => m.type === 'supplyZone');
    const chosen = s => M().needAlly(ctxOf(s));

    t('cluster missing energy, ratio and score for three allies', () => { const s = setup(), l = M().allyClusters(s.w, s.me);
      return eq(l.map(c => [c.id, c.members.length, c.missing, c.ratio, +c.score.toFixed(3)].join(' ')).join(), 'a0 2 120 0.15 -25,a1 2 120 0.15 -25,a2 1 100 0.125 -27.5'); });
    t('a full tie goes to the first', () => eq(chosen(setup()).id, 'a0'));
    t('an equal score goes to more missing energy', () => { const s = setup([[300, 900], [1100, 1000]]);
      s.w.byId.get('a0').energyMax = 900; s.w.byId.get('a0').energy = 0; s.w.byId.get('a1').energyMax = 1000; s.w.byId.get('a1').energy = 0;
      return eq(chosen(s).id, 'a1'); });
    t('allies beyond the radius are not considered', () => { const s = setup([[300, 80], [2800, 100]]); return eq(M().allyClusters(s.w, s.me).length, 1); });
    // a copy has its own goal id; `edit` changes its factors before it is added
    const asCopy = (s, edit) => {
      const L = M().library, doc = L.copy('supplyDelivery', 'mine', 'Mine');
      L.clear(); edit(doc.goals.mine_supplyMarking.factors);
      eq(L.add(doc).error, undefined);
      s.me.config = { role: 'mine' };
      try { return M().allyClusters(s.w, s.me).map(c => +c.score.toFixed(3)); } finally { L.clear(); }
    };
    t('a copy of the role chooses by its own numbers', () => eq(asCopy(setup(), f => { f.find(x => x.id === 'alliesNeed').points = [[0, 0], [1, -60]]; }).join(' '), '-9 -9 -7.5'));
    t('its delivery penalty too, also under a new id and with a weight', () => { const s = setup(); delivered(s, 1800, 100);
      return eq(asCopy(s, f => { Object.assign(f.find(x => x.id === 'recentDelivery'), { id: 'mine', value: -10, weight: 2 }); }).join(' '), '-45 -45 -27.5'); });
    t('a removed factor no longer counts', () => { const s = setup(); delivered(s, 1800, 100);
      return eq(asCopy(s, f => { f.splice(f.findIndex(x => x.id === 'recentDelivery'), 1); }).join(' '), '-25 -25 -27.5'); });
    t('an unchanged copy chooses as the original', () => { const s = setup(); delivered(s, 2100, 100);
      const own = M().allyClusters(s.w, s.me).map(c => +c.score.toFixed(3)).join(' ');
      return eq(asCopy(s, () => {}).join(' '), own); });
    t('inside a delivered zone costs 35 and moves the choice', () => { const s = setup(); delivered(s, 1800, 100);
      const l = M().allyClusters(s.w, s.me);
      return eq([l.map(c => +c.score.toFixed(3)).join(' '), chosen(s).id, read('craft.allyInDeliveredZone', ctxOf(s))].join(), '-60 -60 -27.5,a2,false'); });
    t('near a delivered zone follows the curve of the border distance', () => { const s = setup([[300, 80]]); delivered(s, 2100, 100);
      const c = ctxOf(s);
      return eq([read('craft.allyDeliveredBorderDistance', c), M().needAlly(c).delivered.near.toFixed(3)].join(), '200,' + (-35 * 200 / 399).toFixed(3)); });
    t('craft inputs: need, delivered flag and no border inside', () => { const s = setup([[300, 80]]); delivered(s, 1800, 100); const c = ctxOf(s);
      return eq([read('craft.allyNeed', c), read('craft.allyInDeliveredZone', c), read('craft.allyDeliveredBorderDistance', c)].join(), '0.1,true,'); });
    t('point inputs: ally distance and the delivered marker', () => { const s = setup(); delivered(s, 1500, 100);
      const at = x => { const p = M().pointContext(ctxOf(s), [x, 1500]); return ['needAllyDistance', 'inDeliveredZone', 'deliveredBorderDistance'].map(k => read('point.' + k, p)).join(' '); };
      return eq([at(1550), at(1850)].join(), '1050 true ,750 false 250'); });
    t('safe zone distance is to the border, capped at 300', () => { const s = setup(); M().addMarker(s.w, s.me, 'scoutedSafe', [1500, 1500], { range: 100 });
      const at = (x, args) => read('point.safeZoneDistance', M().pointContext(ctxOf(s), [x, 1500]), args);
      return eq([at(1550), at(1700), at(2500), at(2500, { cap: 120 })].join(), '0,100,300,120'); });
    // a small cluster share makes the need large enough for the goal to be worth acting on
    const NEEDY = { 'p:clusterEnergyShare': 0.2 };
    t('the zone is placed near the needy ally: range 110, 900 s, linked to the craft', () => { const s = setup(undefined, NEEDY); const tr = think(s), m = zones(s)[0];
      return eq([tr.placed.taskId, zones(s).length, m.range, Math.round((m.deadlineTick - m.placedTick) * s.w.dt), m.assignees.join(),
        Math.hypot(m.pos[0] - 1800, m.pos[1] - 1500) <= 900, s.me.mind.supplyZoneId === m.id].join(), 'energyDeliveryMark,1,110,900,sup,true,true'); });
    t('the trace lists the clusters with the chosen one', () => { const rows = think(setup()).goals[0].clusters;
      return eq([rows.map(r => r.id).join(' '), rows.filter(r => r.chosen).map(r => r.id).join(), rows[2].chosenId, rows[0].value].join(), 'a0 a1 a2,a0,a0,-25'); });
    t('no zone when all allies are full', () => { const s = setup([[300, 0], [400, 0]]), p = plan(s); think(s);
      return eq([chosen(s), p.items.length, p.vetoed, zones(s).length].join(), ',0,true,0'); });
    t('no zone when no point scores above 0', () => { const s = setup();
      const def = task(); def.action = Object.assign({}, def.action, { pointFactors: [{ id: 'no', label: 'no', kind: 'flat', input: 'always', value: -1 }] });
      const p = M().lookup('planners', 'placeSupplyZone').plan(def, ctxOf(s), s.w, () => {}); return eq([p.vetoed, p.payload].join(), 'true,'); });
    t('no second zone while one exists, again after it ends', () => { const s = setup(undefined, NEEDY); think(s);
      const second = think(s).placed, during = zones(s).length; zones(s)[0].deadlineTick = s.w.tick;
      return eq([second, during, read('craft.hasSupplyZone', ctxOf(s))].join(), ',1,false'); });
    t('marker range, lifetime and cluster share are role constants', () => { const s = setup(undefined, { 'a:placeSupplyZone/markerRange': 150, 'a:placeSupplyZone/markerLifetime': 40, 'p:clusterEnergyShare': 0.4 });
      const p = plan(s).payload; return eq([p.range, p.lifetime, chosen(s).ratio].join(), '150,40,0.3'); });
    t('every number of the marking is in the schema', () => { const keys = M().schema('supplyDelivery').flatMap(x => x.rows.map(r => r.key));
      return eq(['a:placeSupplyZone/markerRange', 'a:placeSupplyZone/markerLifetime', 'p:clusterEnergyShare', '/around/radius', '/args/cap', 'recentDelivery/value']
        .filter(k => !keys.some(x => x.endsWith(k))).join(), ''); });
  });

  groups.push(({ g, t, eq, ED }) => {
    g('ED S38 delivery mission');
    const M = () => STS.mind, D = () => STS.data.decisions;
    const task = id => Object.assign({ id }, D().tasks[id]);
    const setup = (roleConst = {}) => {
      const w = ED.world([{ id: 'sup', team: 0, x: 1000, y: 1500, hull: 'bastion', eq: ['energy_converter'], role: 'supplyDelivery',
        cfg: { roleConst: { supplyDelivery: Object.assign({ 'c:impulsive': 0 }, roleConst) } } }, { id: 'a0', team: 0, x: 1400, y: 1500 }]);
      const me = w.byId.get('sup'); me.energyMax = me.energy = 1000;
      return { w, me };
    };
    const ctxOf = s => Object.assign(M().snapshot(s.w, s.me), { me: s.me });
    const read = (s, id, args) => M().registries.inputs[id].read(ctxOf(s), args || {});
    const at = (s, x) => { s.me.x = x; s.me.dest = null; };
    const mark = (s, type, x = 1200, opts = {}) => M().addMarker(s.w, s.me, type, [x, 1500], Object.assign({ range: 110, lifetime: 900, assignees: ['sup'] }, opts));
    const zone = (s, x) => { const m = mark(s, 'supplyZone', x); s.me.mind.supplyZoneId = m.id; return m; };
    const of = (s, type) => s.w.markers.filter(m => m.type === type);
    const secs = (s, m) => Math.round((m.deadlineTick - m.placedTick) * s.w.dt);
    const place = (s, id) => { const def = task(id), p = M().lookup('planners', def.action.type).plan(def, ctxOf(s), s.w, () => {});
      return M().placeTask(s.w, s.me, def, 'hull', p.payload).inst; };
    const reach = s => { const i = s.me.mind.tasks.hull[0]; at(s, i.payload.point[0]); M().endTask(s.w, s.me, i, 'completed'); };
    const marks = s => ['craft.hasAnySupply', 'craft.hasSupplyZone', 'craft.hasArrivedZone', 'craft.hasHomeMarker'].map(k => +read(s, k)).join('');
    const score = (s, id) => M().evaluate(M().defOf(s.me, 'g', id).factors, Object.assign(ctxOf(s), { keyBase: 'g:' + id + '/factors' })).total;
    const arrived = (roleConst) => { const s = setup(roleConst); zone(s); place(s, 'moveToSupply'); reach(s); return s; };

    t('the role is ready', () => eq(M().roleStatus('supplyDelivery').ready, true));
    t('setting off drops the Home marker at the departure point: 120 u, 900 s', () => { const s = setup(); zone(s); place(s, 'moveToSupply');
      const h = of(s, 'supplyHome')[0]; return eq([h.pos.join(' '), h.range, secs(s, h), h.assignees.join(), s.me.dest.x].join(), '1000 1500,120,900,sup,1200'); });
    t('the Home marker counts only while no Supply zone is placed, so the two never add up', () => {
      const line = (s, id) => M().evaluate(M().defOf(s.me, 'g', 'supplyMission').factors, ctxOf(s)).lines.find(l => l.id === id).value;
      const s = setup(); zone(s); place(s, 'moveToSupply');
      const before = [line(s, 'placed'), line(s, 'home')];
      s.w.markers.splice(s.w.markers.indexOf(of(s, 'supplyZone')[0]), 1);
      return eq(before.concat(line(s, 'placed'), line(s, 'home')).join(), '80,0,0,80'); });
    t('a second departure keeps the first Home marker', () => { const s = setup(); zone(s); place(s, 'moveToSupply'); at(s, 1100); place(s, 'moveToSupply');
      return eq([of(s, 'supplyHome').length, of(s, 'supplyHome')[0].pos[0]].join(), '1,1000'); });
    t('arrival replaces the zone by Supply arrived: 120 u, 70 s', () => { const s = arrived(), m = of(s, 'supplyArrived')[0];
      return eq([of(s, 'supplyZone').length, m.pos.join(' '), m.range, secs(s, m), marks(s)].join(), '0,1200 1500,120,70,1011'); });
    t('a flight that ends short of the zone does not count as arriving', () => { const s = setup(); zone(s); const i = place(s, 'moveToSupply');
      at(s, 1150); M().endTask(s.w, s.me, i, 'completed'); return eq([of(s, 'supplyZone').length, of(s, 'supplyArrived').length].join(), '1,0'); });
    t('returning home marks the delivery: 300 u, 300 s, value = energy given', () => { const s = arrived(); s.me.mind.mission.given = 123.4;
      at(s, 1250); place(s, 'returnHome'); const m = of(s, 'supplyDelivered')[0];
      return eq([m.pos[0], m.range, secs(s, m), m.value].join(), '1200,300,300,123'); });
    t('the delivery is marked once', () => { const s = arrived(); at(s, 1200); place(s, 'returnHome'); place(s, 'returnHome');
      return eq(of(s, 'supplyDelivered').length, 1); });
    t('arriving home removes the Home marker and ends the mission', () => { const s = arrived(); place(s, 'returnHome'); reach(s);
      return eq([of(s, 'supplyHome').length, s.me.mind.mission, s.me.x].join(), '0,,1000'); });
    t('the converter adds what it gives to the mission', () => { const s = arrived(), a = s.w.byId.get('a0'); a.x = 1100; a.energyMax = 100; a.energy = 10;
      STS.sim.assignAllyTarget(s.w, 'sup', 0, 'a0'); ED.run(s.w, 25); return eq([a.energy > 10, Math.abs(s.me.mind.mission.given - (a.energy - 10)) < 1e-6].join(), 'true,true'); });
    t('a move to a missing marker is vetoed', () => { const s = setup();
      return eq(['moveToSupply', 'returnHome'].map(id => { const d = task(id); return M().lookup('planners', d.action.type).plan(d, ctxOf(s), s.w).vetoed; }).join(), 'true,true'); });
    t('away from supply only while the zone centre is not reached', () => { const s = setup(); const none = read(s, 'craft.awayFromSupply'); zone(s);
      const far = read(s, 'craft.awayFromSupply'); at(s, 1200); return eq([none, far, read(s, 'craft.awayFromSupply')].join(), 'false,true,false'); });
    t('inside the arrived zone by its 120 u range', () => { const s = arrived(); at(s, 1320); const edge = read(s, 'craft.inArrivedZone'); at(s, 1321);
      return eq([edge, read(s, 'craft.inArrivedZone')].join(), 'true,false'); });
    t('mission goal: -80 without supply, +80 for each marker stage', () => { const s = setup(), l = [score(s, 'supplyMission')];
      zone(s); l.push(score(s, 'supplyMission')); mark(s, 'supplyHome', 1000); l.push(score(s, 'supplyMission'));
      mark(s, 'supplyArrived'); l.push(score(s, 'supplyMission')); return eq(l.join(), '-80,80,80,160'); });
    t('energy below 25 % cancels the mission score unless returning', () => { const s = setup(); s.me.energy = 249; const none = read(s, 'craft.energyLowNotReturning');
      mark(s, 'supplyHome', 1000); const home = read(s, 'craft.energyLowNotReturning'), back = score(s, 'supplyMission');
      zone(s); return eq([none, home, back, read(s, 'craft.energyLowNotReturning'), score(s, 'supplyMission')].join(), 'true,false,80,true,-20'); });
    t('at 25 % energy is not low', () => { const s = setup(); s.me.energy = 250; return eq(read(s, 'craft.energyLowNotReturning'), false); });
    t('power draw inputs: distance to the closest centre and inside its range', () => { const s = setup();
      const p = x => M().pointContext(ctxOf(s), [x, 1500]), r = (k, x) => M().registries.inputs['point.' + k].read(p(x), {});
      const none = r('powerDrawDistance', 1000); mark(s, 'powerDraw', 1500, { range: 100 });
      return eq([none, r('powerDrawDistance', 1350), r('inPowerDrawZone', 1400), r('inPowerDrawZone', 1399)].join(), ',150,true,false'); });
    t('seek recharging picks a point inside the power draw zone', () => { const s = setup(); mark(s, 'powerDraw', 2000, { range: 300 });
      const d = task('seekRecharging'), p = M().lookup('planners', d.action.type).plan(d, ctxOf(s), s.w, () => {});
      return eq([p.vetoed, p.score >= 0, Math.hypot(p.payload.point[0] - 2000, p.payload.point[1] - 1500) <= 500].join(), 'false,true,true'); });
    t('mission marker numbers are role constants', () => { const s = arrived({ 'a:moveToSupplyZone/arrivedRange': 200, 'a:moveToHomeMarker/deliveredLifetime': 50 });
      place(s, 'returnHome'); return eq([of(s, 'supplyArrived')[0].range, secs(s, of(s, 'supplyDelivered')[0])].join(), '200,50'); });

    /** A tanker, two drained allies and a generator as the one power draw source; only the tanker and the generator think. */
    const trip = () => {
      const bat = ['c2_battery', 'c2_battery'], quiet = role => ({ defaultTaskDeadline: 60, roleConst: { [role]: { 'c:impulsive': 0 } } });
      const w = ED.world([{ id: 'sup', team: 0, x: 1000, y: 1500, hull: 'bastion', eq: bat.concat('energy_converter'), role: 'supplyDelivery', cfg: quiet('supplyDelivery') },
        { id: 'gen', team: 0, x: 1060, y: 1500, hull: 'bastion', eq: ['energy_converter', 'c2_reactor'], role: 'supplyGenerator', cfg: quiet('supplyGenerator') },
        { id: 'a0', team: 0, x: 2200, y: 1500, hull: 'bastion', eq: bat }, { id: 'a1', team: 0, x: 2250, y: 1500, hull: 'bastion', eq: bat }], { seed: 3 });
      for (const c of w.crafts) c.think = null;
      const [me, gen, ...allies] = ['sup', 'gen', 'a0', 'a1'].map(id => w.byId.get(id));
      me.energy = 0.3 * me.energyMax; for (const a of allies) a.energy = 0.2 * a.energyMax;
      const start = allies.map(a => a.energy), steps = [], out = { delivered: null, gained: null, home: false };
      for (let i = 0; i < 6000 && !out.home; i++) {
        if (i % 150 === 0) for (const c of [gen, me]) {
          const placed = M().think(w, c).placed;
          if (c === me && placed && steps[steps.length - 1] !== placed.taskId) steps.push(placed.taskId);
          const m = w.markers.find(x => x.type === 'supplyDelivered');
          if (m && !out.delivered) { out.delivered = m.value; out.gained = Math.round(allies.reduce((n, a, k) => n + a.energy - start[k], 0)); }
        }
        STS.sim.step(w); w.events.drain();
        out.home = !!out.delivered && !w.markers.some(x => x.type === 'supplyHome');
      }
      return Object.assign(out, { steps: steps.join(' '), both: allies.every((a, k) => a.energy > start[k]), x: Math.round(me.x), allies: allies.map(a => a.energy) });
    };
    let first;
    const run = () => first || (first = trip());
    /** An armed tanker in its arrived zone beside one drained ally. */
    const armed = (cond, harm) => {
      const w = ED.world([{ id: 'sup', team: 0, x: 1500, y: 1500, hull: 'bastion', eq: ['c1_cannon', 'energy_converter'], role: 'supplyDelivery' },
        { id: 'a', team: 0, x: 1600, y: 1500, hull: 'bastion' }], { seed: 3 });
      const me = w.byId.get('sup'), a = w.byId.get('a'); a.energy = 0.2 * a.energyMax;
      if (cond) STS.sim.setCondition(w, 'a', cond);
      if (harm) STS.sim.harmInBloom(w, 'a', harm);
      M().addMarker(w, me, 'supplyArrived', [1500, 1500], { range: 120, lifetime: 900, assignees: ['sup'] });
      return { w, me, a };
    };
    const supplyCtx = s => Object.assign(M().snapshot(s.w, s.me), { me: s.me });
    t('a weapon is never ordered onto an ally, the converter still is', () => {
      const s = armed(); let weapon = 0, converter = 0;
      for (let i = 0; i < 60; i++) { M().think(s.w, s.me);
        for (const a of s.me.actions) { if (a.slot.startsWith('weapon:')) weapon++; if (a.slot.startsWith('converter:')) converter++; } }
      return eq([weapon, converter > 0].join(), '0,true'); });
    t('a Damaged or Disabled ally does not exist for need, candidates and low power allies', () =>
      [['damaged'], ['disabled'], ['bloom', 'damaged'], ['bloom', 'disabled']].every(([cond, harm]) => {
        const s = armed(cond, harm), c = supplyCtx(s);
        return M().needAlly(c) === null && M().allyClusters(s.w, s.me).length === 0
          && M().queryObjects('chargeableAllies', c).length === 0 && M().queryObjects('lowPowerAllies', c).length === 0; }));
    t('such an ally adds nothing to a cluster', () => { const missing = cond => {
      const w = ED.world([{ id: 'sup', team: 0, x: 1500, y: 1500, hull: 'bastion', eq: ['energy_converter'], role: 'supplyDelivery' },
        { id: 'a0', team: 0, x: 1800, y: 1500, hull: 'bastion' }, { id: 'a1', team: 0, x: 1850, y: 1500, hull: 'bastion' }], { seed: 3 });
      w.byId.get('sup').mind.settings.preferredRange = 200;
      for (const [id, less] of [['a0', 80], ['a1', 40]]) w.byId.get(id).energy = w.byId.get(id).energyMax - less;
      if (cond) STS.sim.setCondition(w, 'a1', cond);
      return M().allyClusters(w, w.byId.get('sup')).map(c => c.id + ':' + c.missing).join(' '); };
      return eq([missing(), missing('damaged'), missing('disabled')].join(), 'a0:120 a1:120,a0:80,a0:80'); });
    t('a transfer under way ends when the ally becomes Damaged', () => { const s = armed();
      const def = task('resupplyAllies'), group = M().groupsOf(s.me).find(x => x.kind === 'converter');
      M().placeTask(s.w, s.me, def, 'weaponGroup:' + group.id, { kind: 'attack', groupId: group.id, targetId: 'a', range: null });
      const before = s.me.actions.length; STS.sim.setCondition(s.w, 'a', 'damaged'); ED.run(s.w, 0.2);
      return eq([before, s.me.actions.length, s.me.converters[0].target].map(String).join(), '1,0,null'); });
    t('end to end: restock, fly out, resupply, fly home', () => eq(run().steps, 'restockChargeUp jobAssignment restockChargeUp energyDeliveryMark moveToSupply resupplyAllies returnHome'));
    t('end to end: both allies are charged and the tanker is back', () => eq([run().both, run().home, run().x].join(), 'true,true,1000'));
    t('end to end: the delivered marker value equals the energy transferred', () => eq([run().delivered > 0, run().delivered === run().gained].join(), 'true,true'));
    t('end to end: the same seed gives the same run', () => eq(JSON.stringify(trip()), JSON.stringify(run())));
  });

  groups.push(({ g, t, eq, ED }) => {
    g('ED S39 screening cover');
    const M = () => STS.mind;
    const task = id => Object.assign({ id }, M().data().tasks[id]);
    const setup = (roleConst = {}, more = []) => {
      const w = ED.world([{ id: 'scr', team: 0, x: 2000, y: 1500, role: 'combatScreening',
        cfg: { roleConst: { combatScreening: Object.assign({ 'c:impulsive': 0, 'c:highValueThreshold': 1 }, roleConst) } } },
        { id: 'big', team: 0, x: 2400, y: 1500, hull: 'bastion' }, ...more]);
      return { w, me: w.byId.get('scr') };
    };
    const ctxOf = s => Object.assign(M().snapshot(s.w, s.me), { me: s.me });
    const at = (s, p) => M().pointContext(ctxOf(s), p);
    const read = (ctx, id) => M().registries.inputs[id].read(ctx, {});
    const cover = (s, pos, opts = {}) => M().addMarker(s.w, s.me, 'cover', pos,
      Object.assign({ range: 400, lifetime: 240, assignees: ['scr', 'big'], targetId: 'big', value: 100 }, opts));
    const other = (s, pos, opts = {}) => { const m = cover(s, pos, Object.assign({ assignees: ['x', 'y'], targetId: 'y' }, opts)); m.craftId = 'x'; return m; };
    const plan = (s, id) => { const def = task(id); return M().lookup('planners', def.action.type).plan(def, ctxOf(s), s.w, () => {}); };
    const allies = [{ id: 'b', pos: [0, 0], cost: 400 }, { id: 'a', pos: [0, 0], cost: 600 }, { id: 'c', pos: [0, 0], cost: 500 }];
    const pick = (s, list = allies) => { const w = M().guardEvaluation(s.w, s.me, list).winner; return w ? w.id : null; };
    const over = { 'c:highValueThreshold': 500 };

    t('guard target: costs 600 and 400 against a threshold of 500; the threshold itself does not qualify', () => {
      const s = setup(over), r = M().guardEvaluation(s.w, s.me, allies);
      return eq([r.winner.id, r.candidates.map(c => c.id).join(' ')].join(), 'a,a'); });
    t('guard target: the most expensive candidate wins, the first on a tie', () => {
      const s = setup(), tie = [{ id: 'p', pos: [0, 0], cost: 600 }, { id: 'q', pos: [0, 0], cost: 600 }];
      return eq([pick(s), pick(s, tie)].join(), 'a,p'); });
    t('over-guarding: open at cost x 1 exactly, closed above it, then the next asset', () => {
      const s = setup(over), m = other(s, [100, 100], { targetId: 'a', value: 600 }), first = pick(s);
      m.value = 601; return eq([first, pick(s)].join(), 'a,'); });
    t('over-guarding: the limit follows the setting', () => {
      const s = setup(Object.assign({ 'c:overguarding': 2 }, over)); other(s, [100, 100], { targetId: 'a', value: 1200 }); return eq(pick(s), 'a'); });
    t('no new target while the craft has a Cover marker of its own; an ended one does not count', () => {
      const s = setup(), m = cover(s, [2000, 1500]), held = pick(s);
      m.deadlineTick = s.w.tick; return eq([held, pick(s)].join(), ',a'); });
    t('craft.hasGuardTarget reads the allies in the radius', () => eq([read(ctxOf(setup()), 'craft.hasGuardTarget'),
      read(ctxOf(setup({ 'c:highValueThreshold': 100000 })), 'craft.hasGuardTarget')].join(), 'true,false'));
    t('craft.enemyInRadius', () => eq([read(ctxOf(setup()), 'craft.enemyInRadius'),
      read(ctxOf(setup({}, [{ id: 'foe', team: 1, x: 2000, y: 2000 }])), 'craft.enemyInRadius')].join(), 'false,true'));
    t('own guard zone: hasCoverZone, inside, and the distance to the border', () => {
      const s = setup(), none = read(ctxOf(s), 'craft.hasCoverZone'); cover(s, [2000, 1500]);
      const near = at(s, [2100, 1500]), far = at(s, [2700, 1500]);
      return eq([none, read(ctxOf(s), 'craft.hasCoverZone'), read(near, 'point.inOwnGuardZone'), read(near, 'point.ownGuardZoneDistance'),
        read(far, 'point.inOwnGuardZone'), Math.round(read(far, 'point.ownGuardZoneDistance'))].map(String).join(), 'false,true,true,null,false,300'); });
    t('another craft\'s zone is not the own zone; it counts as another guard zone, not as cover', () => {
      const s = setup(); other(s, [2000, 1500]); const p = at(s, [2100, 1500]);
      return eq([read(ctxOf(s), 'craft.hasCoverZone'), read(p, 'point.inOtherGuardZone'), read(ctxOf(s), 'craft.inCover')].join(), 'false,true,false'); });
    t('under cover in an asteroid field (edge included), not outside it and not in a gas cloud', () => {
      const w = ED.world([{ id: 's', team: 0, x: 100, y: 100 }], { map: 'asteroid_field' }), me = w.byId.get('s'), areas = STS.data.maps.byId.asteroid_field.areas;
      const rocks = areas.find(a => a.type === 'asteroids'), gas = areas.find(a => a.type === 'gas');
      const under = (x, y) => { me.x = x; me.y = y; return M().registries.inputs['craft.inCover'].read(M().snapshot(w, me), {}); };
      return eq([under(rocks.x, rocks.y), under(rocks.x - rocks.r, rocks.y), under(rocks.x - rocks.r - 1, rocks.y), under(gas.x, gas.y)].join(), 'true,true,false,false'); });
    t('a flying asteroid field is cover while it is there', () => {
      const s = setup(), map = Object.assign({}, STS.data.maps.byId.open_space, { areas: [],
        effects: [{ kind: 'flyby', delay: 10, x: 2000, y: 1500, toX: 3000, toY: 1500, speed: 0, size: 400, count: 10 }] });
      s.w.map = map; const before = read(ctxOf(s), 'craft.inCover'); s.w.time = 11;
      return eq([before, read(ctxOf(s), 'craft.inCover')].join(), 'false,true'); });
    t('a point in the large danger zone of a craft', () => {
      const s = setup(), r = s.w.byId.get('big').hullDef.dangerZone.large;
      return eq([read(at(s, [2400 + r, 1500]), 'point.inDangerZone'), read(at(s, [2401 + r, 1500]), 'point.inDangerZone')].join(), 'true,false'); });
    t('placeCoverMarker: range 400, lifetime 240, value = guard cost, for the guard and the asset', () => {
      const s = setup(), p = plan(s, 'placeCoverMarker').payload, cost = ctxOf(s).craft.cost;
      M().placeTask(s.w, s.me, task('placeCoverMarker'), 'marker', p);
      const m = s.w.markers[0];
      return eq([m.type, m.range, Math.round((m.deadlineTick - m.placedTick) * s.w.dt), m.value === cost && cost > 0, m.targetId, m.assignees.join(' ')].join(),
        'cover,400,240,true,big,scr big'); });
    t('placeCoverMarker goes to the point with the best score', () => {
      const s = setup(), r = plan(s, 'placeCoverMarker'), best = Math.max(...r.items.map(i => i.score));
      return eq([r.items.length, r.score === best, best > 0, r.items.find(i => i.id === r.bestId).pos.join() === r.payload.point.join()].join(),
        [s.me.mind.settings.intelligence, true, true, true].join()); });
    t('placeCoverMarker places nothing when no point scores above 0', () => {
      const s = setup(); other(s, [2000, 1500], { range: 5000 }); const r = plan(s, 'placeCoverMarker');
      return eq([r.items.length > 0, r.vetoed, r.payload].map(String).join(), 'true,true,null'); });
    t('placeCoverMarker without an asset draws no random numbers', () => {
      const s = setup({ 'c:highValueThreshold': 100000 }); let draws = 0; const real = s.w.random; s.w.random = () => (draws++, real());
      const r = plan(s, 'placeCoverMarker'); return eq([r.vetoed, r.items.length, draws].join(), 'true,0,0'); });
    t('guard position: a point inside the zone scores +100', () => {
      const s = setup(); cover(s, [2000, 1500]);
      return eq(M().evaluate(task('guardPosition').action.pointFactors, Object.assign(at(s, [2100, 1500]), { keyBase: 't:guardPosition/action/pointFactors' })).total, 100); });
    t('guard position: positiveOnly leaves the craft still when no point is positive', () => {
      const s = setup(), r = plan(s, 'guardPosition');
      return eq([r.items.length > 0, r.items.every(i => i.score <= 0), r.vetoed, r.payload].map(String).join(), 'true,true,true,null'); });
  });

  groups.push(({ g, t, eq }) => {
    g('ED F4 role drafts');
    const L = STS.mind.library, D = STS.mind.draft, make = () => L.copy('scout', 'mine', 'Mine');
    const ok = d => { const r = L.parse(JSON.stringify(d)); eq(r.error, undefined); };
    t('remove a goal and its tasks', () => { const d = make(), id = d.role.goals[0]; D.removeGoal(d, id); eq(id in d.goals, false); ok(d); });
    t('add the goal back', () => { const d = make(), shipped = L.data().roleGoals.scout[0]; D.removeGoal(d, d.role.goals[0]); eq(D.addGoal(d, 'scout', shipped), true); eq(D.addGoal(d, 'scout', shipped), false); ok(d); });
    t('a goal from another role', () => { const d = make(); eq(D.addGoal(d, 'frontline', 'engage'), true); ok(d); });
    t('numbers are editable in place', () => { const d = D.share(L.copy('skirmisher', 'mine', 'Mine')), n = D.numbers(d.settings)[0]; n.obj[n.key] = 7; eq(Object.values(d.settings).includes(7), true); });
    const roles = ['scout', 'frontline', 'skirmisher', 'combatDetachment', 'supplyGenerator', 'supplyDelivery', 'combatScreening'];
    const copyOf = r => D.share(L.copy(r, 'mine', 'Mine'));
    const problems = d => L.parse(JSON.stringify(d)).errors || [];
    const listsOf = d => d.role.goals.flatMap(g => [D.goalList(d, g)].concat(d.goals[g].tasks.flatMap(id => [D.taskList(d, id)].concat(D.actionLists(d, id)))));
    t('a new factor of every offered kind is valid and has a free id', () => {
      for (const r of roles) { const d = copyOf(r);
        for (const at of listsOf(d)) for (const kind of D.kinds(at)) { const f = D.addFactor(d, at, kind).factor; eq(at.list.filter(x => x.id === f.id).length, 1); }
        eq(problems(d), []); }
    });
    t('every factor can change to every offered kind', () => {
      for (const r of roles) { const d = copyOf(r);
        for (const at of listsOf(d)) for (const f of at.list.slice()) for (const kind of D.kinds(at)) {
          const before = JSON.stringify(f);
          D.setKind(d, at, f, kind);
          // losing the bestOf that picks the goal target is refused, and should be
          eq(problems(d).filter(e => !e.includes('attacks the goal target')), []);
          for (const k of Object.keys(f)) delete f[k];
          Object.assign(f, JSON.parse(before));
        } }
    });
    t('another input brings the role setting it needs', () => {
      const d = make(), at = D.goalList(d, d.role.goals[0]), f = D.addFactor(d, at, 'curveOf').factor;
      eq('standoffFraction' in d.settings, false);
      eq(D.setSource(d, at, f, 'input', 'craft.nearestEnemyStandoff').length, 1);
      eq('standoffFraction' in d.settings, true); eq(problems(d), []);
    });
    t('so does the input multiplied by', () => {
      const d = make(), f = D.addFactor(d, D.goalList(d, d.role.goals[0])).factor;
      D.setScale(d, f, 'craft.allyNeed'); eq('clusterEnergyShare' in d.settings, true); eq(problems(d), []);
      D.setScale(d, f, ''); eq('scaleBy' in f, false);
    });
    t('a shared action stays equal under both tasks, also after loading', () => {
      const d = D.share(JSON.parse(JSON.stringify(make()))), a = 'mine_moveScout', b = 'mine_leaveScouted';
      eq(D.sharedWith(d, a), [b]);
      const at = D.actionLists(d, b)[0];
      at.list[0].weight = 2; D.addFactor(d, at);
      eq(d.tasks[a].action, d.tasks[b].action); eq(problems(d), []);
    });
    t('an added factor changes the score in the saved role, not in the shipped one', () => {
      const d = make(), id = d.role.goals[0], shipped = JSON.stringify(STS.data.decisions);
      const f = D.addFactor(d, D.goalList(d, id)).factor; f.value = 37;
      L.clear();
      try { eq(L.add(d).ok, true); eq(L.data().goals[id].factors.some(x => x.value === 37), true); eq(JSON.stringify(STS.data.decisions), shipped); }
      finally { L.clear(); }
    });
    t('removing a factor, and the words for one', () => {
      const d = make(), at = D.goalList(d, d.role.goals[0]), n = at.list.length, f = D.addFactor(d, at).factor;
      f.value = 5; eq(D.sentence(f), '+5 when: Always');
      D.removeFactor(at, f); eq(at.list.length, n); eq(problems(d), []);
    });
  });

  groups.push(({ g, t, eq, ED }) => {
    g('ED S40 screening intercept');
    const M = () => STS.mind;
    const task = id => Object.assign({ id }, M().data().tasks[id]);
    const ARMED = ['c1_cannon'];
    // screen at (1000,1500), asset at (1200,1500), one enemy `d` u east of the asset; the radius is 2200
    const setup = (d, opts = {}) => {
      const w = ED.world([{ id: 'scr', team: 0, x: 1000, y: 1500, role: 'combatScreening', eq: ARMED,
        cfg: { roleConst: { combatScreening: Object.assign({ 'c:impulsive': 0, 'c:highValueThreshold': 500 }, opts.roleConst) } } },
        { id: 'big', team: 0, x: 1200, y: 1500, hull: 'bastion' },
        ...(d == null ? [] : [{ id: 'foe', team: 1, x: 1200 + d, y: 1500, eq: opts.eq || ARMED }])]);
      return { w, me: w.byId.get('scr') };
    };
    const ctxOf = s => Object.assign(M().snapshot(s.w, s.me), { me: s.me });
    const read = (ctx, id, args = {}) => M().registries.inputs[id].read(ctx, args);
    const reach = () => STS.data.weapons.c1_cannon.maxRange;
    const mark = (s, pos, assignee = 'big') => M().addMarker(s.w, s.me, 'interception', pos,
      { range: 100, lifetime: 180, assignees: [assignee], targetId: assignee, value: 600 });
    const state = (s, asset, enemies) => M().interceptState(s.w, s.me, asset, enemies, 2200);
    const asset = { id: 'big', pos: [1200, 1500], cost: 600 };
    const foeAt = (d, range) => ({ id: 'e' + d, pos: [1200 + d, 1500], weaponMaxRange: range });
    const plan = s => M().lookup('planners', 'placeInterceptionMarker').plan(task('interceptionMarker'), ctxOf(s), s.w, () => {});

    t('the role is ready, offered with a hint, and needs a weapon', () => {
      const r = STS.fleet.readyRoles().find(x => x.id === 'combatScreening');
      return eq([M().roleStatus('combatScreening').ready, !!r && r.hint.length > 0].join(), 'true,true'); });
    t('threat: 0 at the radius edge when the enemy cannot reach from there, 1 at W', () => {
      const s = setup(), W = 700;
      return eq([state(s, asset, [foeAt(2200, W)]).threat, state(s, asset, [foeAt((2200 + W) / 2, W)]).threat,
        state(s, asset, [foeAt(W, W)]).threat].join(), '0,0.5,1'); });
    t('threat: 1 at once when the enemy range covers the radius edge', () =>
      eq([state(setup(), asset, [foeAt(2200, 2200)]).threat, state(setup(), asset, [foeAt(2500, 2200)]).threat].join(), '1,1'));
    t('threat: one enemy that can reach is enough; star and W are the longest range', () => {
      const r = state(setup(), asset, [foeAt(2100, 900), foeAt(300, 400)]);
      return eq([r.threat, r.W, r.star.id].join(), '1,900,e2100'); });
    t('threat: no asset or no enemy gives no reading, unarmed enemies give 0', () =>
      eq([state(setup(), null, [foeAt(100, 500)]).threat, state(setup(), asset, []).threat,
        state(setup(), asset, [foeAt(100, 0)]).threat].map(String).join(), 'null,null,0'));
    t('the asset is the target of the own Cover marker, even below the threshold', () => {
      const s = setup(900, { roleConst: { 'c:highValueThreshold': 100000 } }), none = read(ctxOf(s), 'craft.interceptThreat');
      M().addMarker(s.w, s.me, 'cover', [1100, 1500], { range: 400, lifetime: 240, assignees: ['scr', 'big'], targetId: 'big', value: 100 });
      return eq([none, read(M().pointContext(ctxOf(s), [1200, 1800]), 'point.interceptAssetDistance')].map(String).join(), 'null,300'); });
    t('marker: on the line asset -> enemy at 1.3 x its range', () => {
      const p = plan(setup(1500)).payload;
      return eq([Math.round(p.point[0]), Math.round(p.point[1])].join(), [Math.round(1200 + 1.3 * reach()), 1500].join()); });
    t('marker: interception, range 100, lifetime 180, value = asset cost, assigned to the asset', () => {
      const s = setup(1500), p = plan(s).payload, cost = ctxOf(s).crafts.find(c => c.id === 'big').cost;
      M().placeTask(s.w, s.me, task('interceptionMarker'), 'marker', p);
      const m = s.w.markers[0];
      return eq([m.type, m.range, Math.round((m.deadlineTick - m.placedTick) * s.w.dt), m.value === cost, m.targetId, m.assignees.join()].join(),
        'interception,100,180,true,big,big'); });
    t('marker: kept on the map, and the distance factor is a role constant', () => {
      const far = plan(setup(1500, { roleConst: { 'a:placeInterceptionMarker/distanceFactor': 10 } })).payload.point;
      return eq(far[0], setup(1500).w.width); });
    t('marker: nothing without an armed enemy, and no random numbers either way', () => {
      let draws = 0; const run = s => { const real = s.w.random; s.w.random = () => (draws++, real()); return plan(s); };
      const bare = run(setup(1500, { eq: [] })), good = run(setup(1500));
      return eq([bare.vetoed, bare.payload, good.instant, draws].map(String).join(), 'true,null,true,0'); });
    t('renew: a marker blocks a new one at 89 s and not at 91 s', () => {
      const s = setup(1500), m = mark(s, [1800, 1500]);
      const at = seconds => { m.placedTick = s.w.tick - Math.round(seconds / s.w.dt);
        const c = ctxOf(s); return [read(c, 'craft.hasInterceptMarker'), read(c, 'craft.hasYoungInterceptMarker'),
          M().evaluate(task('interceptionMarker').factors, c).total]; };
      return eq([...at(89), ...at(91)].join(), 'true,true,-50,true,false,40'); });
    t('only a marker assigned to the asset counts, the newest one is used', () => {
      const s = setup(1500); mark(s, [1800, 1500], 'other'); const none = read(ctxOf(s), 'craft.hasInterceptMarker');
      mark(s, [1800, 1500]).placedTick = -100; mark(s, [1000, 1500]);
      return eq([none, read(M().pointContext(ctxOf(s), [1000, 1500]), 'point.interceptMarkerRange')].join(), 'false,0'); });
    t('course point: distance to the marker in own maximum ranges; +100 and the asset share at the centre', () => {
      const s = setup(1500); mark(s, [1800, 1500]);
      const half = M().pointContext(ctxOf(s), [1800 + reach() / 2, 1500]);
      const centre = Object.assign(M().pointContext(ctxOf(s), [1800, 1500]), { keyBase: 't:interceptionCourse/action/pointFactors' });
      const want = 100 + 60 * (2200 - 600) / 2199;
      return eq([read(half, 'point.interceptMarkerRange'), M().evaluate(task('interceptionCourse').action.pointFactors, centre).total.toFixed(3)].join(),
        [0.5, want.toFixed(3)].join()); });
    t('interceptValue: hit chance x cost x range - distance to the asset, not capped', () => {
      const s = setup(100), c = ctxOf(s), foe = c.enemies[0], group = M().groupsOf(s.me)[0];
      const gctx = Object.assign(M().candidateContext(c, foe, group), { keyBase: 't:attackInterception/action/candidateFactors' });
      const chance = STS.sim.shotOdds(s.w, s.me, group.weapon, s.w.byId.get('foe')).chance / 100;
      const want = chance * foe.cost * reach() - 100, got = read(gctx, 'obj.interceptValue');
      const total = M().evaluate(task('attackInterception').action.candidateFactors, gctx).total;
      return eq([chance > 0, want > 1000, got.toFixed(3), total.toFixed(3)].join(), [true, true, want.toFixed(3), want.toFixed(3)].join()); });
    t('3 v 3 with a screen guarding a Bastion runs cleanly and places an interception marker', () => {
      const side = (team, x, roles) => roles.map((role, i) => ({ id: team + '-' + i, team, x, y: 1300 + 200 * i, role,
        hull: !team && i === 1 ? 'bastion' : 'firefly', eq: ['c1_cannon', 'c1_reactor', 'c1_battery'] }));
      const w = ED.world([...side(0, 900, ['combatScreening', 'frontline', 'frontline']), ...side(1, 3200, ['frontline', 'frontline', 'scout'])],
        { seed: 3, autonomy: true });
      const ev = ED.run(w, 600), placed = ED.ofType(ev, 'MarkerPlaced');
      const screen = w.byId.get('0-0');
      return eq([w.tick, placed.some(e => e.markerType === 'interception' && e.craftId === '0-0'), screen.mind.traceSeq > 0,
        w.crafts.every(c => Number.isFinite(c.x) && Number.isFinite(c.y))].join(), '6000,true,true,true'); });
  });

  groups.push(({ g, t, eq, ED }) => {
    g('ED S43 role change mechanism');
    const M = () => STS.mind, S = STS.sim;
    const kit = ['c1_cannon', 'c1_reactor', 'c1_battery'];
    const setup = (lead = {}, mate = {}) => {
      const w = ED.world([
        { id: 'lead', team: 0, x: 1000, y: 1500, eq: kit, role: 'frontline', cfg: { authority: 2 }, ...lead },
        { id: 'mate', team: 0, x: 1200, y: 1500, eq: kit, ...mate },
        { id: 'foe', team: 1, x: 3000, y: 1500, eq: kit }], { autonomy: false });
      w.crafts.forEach(c => M().initCraft(w, c));
      w.events.drain();
      return { w, lead: w.byId.get('lead'), mate: w.byId.get('mate') };
    };
    const why = s => M().canOrder(s.w, s.lead, s.mate).reason || 'ok';
    const busy = s => {
      M().placeTask(s.w, s.mate, { id: 'go', deadline: 60, replaces: false, action: { type: 'x' } }, 'hull', { kind: 'move', point: [2000, 1500] });
      M().placeTask(s.w, s.mate, { id: 'fire', deadline: 60, replaces: false, action: { type: 'x' } }, 'weaponGroup:G1', { kind: 'attack', targetId: 'foe' });
      S.assignTarget(s.w, 'mate', 0, 'foe');
      s.w.events.drain();
    };

    t('an ally with enough authority in range may give an order', () => eq(why(setup()), 'ok'));
    t('refused: itself, an enemy, a missing craft', () => { const s = setup(), c = (a, b) => M().canOrder(s.w, a, b).reason;
      return eq([c(s.lead, s.lead), c(s.lead, s.w.byId.get('foe')), c(s.lead, undefined)].join(), 'itself,not an ally,unknown craft'); });
    t('refused: a destroyed issuer or target', () => { const a = setup(), b = setup();
      S.setCondition(a.w, 'lead', 'destroyed'); S.setCondition(b.w, 'mate', 'destroyed'); return eq([why(a), why(b)].join(), 'destroyed,destroyed'); });
    t('refused: an offline issuer', () => { const s = setup(); s.lead.energy = 0; s.lead.offlineUntil = 1e9;
      const off = S.isOffline(s.w, s.lead); return eq([off, why(s)].join(), 'true,offline'); });
    t('authority: 0.5 above the target is enough, 0.45 is not, and the margin is a role constant', () =>
      eq([why(setup({ cfg: { authority: 1.5 } })), why(setup({ cfg: { authority: 1.45 } })),
        why(setup({ cfg: { authority: 1.45, roleConst: { frontline: { 'c:orderAuthorityMargin': 0.4 } } } }))].join(), 'ok,not enough authority,ok'));
    t('range: the edge of the issuer\'s radius is inside, one unit more is not', () => { const s = setup(), r = s.lead.mind.settings.evaluationRadius;
      s.mate.x = s.lead.x + r; const at = why(s); s.mate.x += 1; return eq([at, why(s)].join(), 'ok,out of range'); });
    t('changeRole refuses an unknown craft, unknown, unready and same role, and a destroyed craft; nothing changes', () => {
      const s = setup(), c = (id, role) => M().changeRole(s.w, id, role).reason;
      const got = [c('nobody', 'scout'), c('mate', 'nothing'), c('mate', 'combatAdvanced'), c('mate', 'scout')];
      const events = s.w.events.drain().length;
      S.setCondition(s.w, 'mate', 'destroyed'); got.push(c('mate', 'frontline'));
      return eq([...got, events, s.mate.config.role].join(), 'unknown craft,unknown role,role not playable,same role,destroyed,0,scout'); });
    const think = (s, id = 'mate') => M().applyNextRole(s.w, s.w.byId.get(id));
    t('an order changes nothing in the craft until it next thinks', () => {
      const s = setup({}, { eq: [...kit, 'energy_converter'] });
      S.assignTarget(s.w, 'mate', 0, 'foe'); S.assignAllyTarget(s.w, 'mate', 0, 'lead'); busy(s);
      M().addMarker(s.w, s.mate, 'supplyZone', [1500, 1500], { assignees: ['mate'] }); s.w.events.drain();
      const state = () => { const m = Object.assign({}, s.mate.mind); delete m.nextRole; return JSON.stringify([s.mate, s.w.markers], (k, v) => k === 'mind' ? m : v); };
      const before = state(), r = M().changeRole(s.w, 'mate', 'frontline');
      return eq([r.ok, state() === before, s.mate.config.role, s.mate.mind.nextRole.roleId, s.w.events.drain().length].join(), 'true,true,scout,frontline,0'); });
    t('when it thinks, only the role and its settings change: tasks, targets, markers, energy and memory stay', () => {
      const s = setup({}, { eq: [...kit, 'energy_converter'] }), m = s.mate.mind;
      S.assignTarget(s.w, 'mate', 0, 'foe'); S.assignAllyTarget(s.w, 'mate', 0, 'lead'); busy(s);
      M().addMarker(s.w, s.mate, 'supplyZone', [1500, 1500], { assignees: ['mate'] });
      s.mate.energy = 12; Object.assign(m, { recharging: true, supplyZoneId: 'mk1', mission: { given: 5 } }); m.traces.push({ role: 'scout' });
      const kept = () => JSON.stringify([s.mate.dest, s.mate.energy, s.mate.weapons, s.mate.converters, s.w.markers, m.tasks, m.recharging, m.uid, m.traces, m.traceSeq, m.supplyZoneId, m.mission, m.assumedEnemyPos]);
      const before = kept(); M().changeRole(s.w, 'mate', 'frontline'); s.w.events.drain(); think(s);
      return eq([kept() === before, s.mate.mind === m, s.mate.config.role, m.role, m.nextRole, s.w.events.drain().map(e => e.type).join()].map(String).join(), 'true,true,frontline,frontline,undefined,RoleChanged'); });
    t('the last order wins, and ordering the current role withdraws it', () => {
      const s = setup(), c = role => M().changeRole(s.w, 'mate', role);
      const got = [c('frontline').ok, c('frontline').reason, c('scout').ok, s.mate.mind.nextRole]; think(s);
      return eq([...got, s.mate.config.role, s.w.events.drain().length].map(String).join(), 'true,same role,true,undefined,scout,0'); });
    t('craft stats do not change with the role', () => {
      const s = setup({}, { cfg: { evaluationRadius: 900, intelligence: 7 } });
      M().changeRole(s.w, 'mate', 'frontline'); think(s);
      return eq([s.mate.config.role, s.mate.mind.settings.evaluationRadius, s.mate.mind.settings.intelligence].join(), 'frontline,900,7'); });
    t('a task placed before the switch is still judged by the role and radius it was decided with', () => {
      const s = setup({}, { cfg: { evaluationRadius: 900 } });
      M().placeTask(s.w, s.mate, { id: 'fire', deadline: 60, replaces: false, action: { type: 'x' }, cancelWhen: [{ id: 'targetOutsideRadius' }] }, 'hull', { kind: 'probe', targetId: 'lead' });
      s.lead.x = s.mate.x + 500; M().changeRole(s.w, 'mate', 'frontline'); think(s); S.step(s.w);
      const inst = s.mate.mind.tasks.hull[0];
      return eq([s.mate.mind.settings.evaluationRadius, inst && inst.role, inst && inst.radius].map(String).join(), '900,scout,900'); });
    t('running tasks of any old role survive a switch to any other role in a battle', () => {
      const roles = Object.keys(STS.data.decisions.roles).filter(r => M().roleStatus(r).ready), bad = [];
      const eqAll = ['c1_cannon', 'c1_reactor', 'c1_battery', 'energy_converter'];
      for (const from of roles) for (const to of roles) if (from !== to) {
        try {
          const w = ED.world([{ id: 'a', team: 0, x: 900, y: 1500, eq: eqAll, role: from }, { id: 'c', team: 0, x: 1000, y: 1600, eq: eqAll, role: 'supplyGenerator' },
            { id: 'b', team: 1, x: 2000, y: 1500, eq: eqAll }], { seed: 3 });
          w.byId.get('c').energy = 5;
          ED.run(w, 60); M().changeRole(w, 'a', to); ED.run(w, 90);
        } catch (e) { bad.push(from + ' to ' + to + ': ' + e.message); }
      }
      return bad.length === 0 || bad.slice(0, 3).join('; '); });
    t('in a running battle the craft thinks with the new role at its next cycle, and runs are identical', () => {
      const run = () => {
        const w = ED.world([{ id: 'a', team: 0, x: 900, y: 1500, eq: kit }, { id: 'b', team: 1, x: 2600, y: 1500, eq: kit }], { seed: 5 });
        ED.run(w, 40);
        const c = w.byId.get('a'), seen = c.mind.traceSeq;
        M().changeRole(w, 'a', 'frontline');
        const waited = c.mind.traceSeq === seen;
        ED.run(w, STS.data.decisions.craftValues.thinkCycle.def);
        return { snap: S.snapshot(w), got: [waited, c.mind.traceSeq > seen, c.mind.traces[c.mind.traces.length - 1].role].join() };
      };
      const x = run(), y = run();
      return eq([x.got, x.snap === y.snap].join(), 'true,true,frontline,true'); });
  });

  groups.push(({ g, t, eq }) => {
    g('ED DBG settings');
    const mem = (start) => { const m = new Map(start === undefined ? [] : [['sts-settings', start]]); return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)) }; };
    const all = s => [s.get('debug'), s.get('maxFps'), s.get('mapGrid')].join();
    t('defaults: debug on, map grid off, 45 fps with a mouse and 30 on touch', () => eq([all(STS.createSettings(mem(), () => false)), all(STS.createSettings(mem(), () => true))].join(' '), 'true,45,false true,30,false'));
    t('choices are remembered, no cap included', () => { const st = mem(), s = STS.createSettings(st, () => true); s.set('debug', false); s.set('maxFps', 0); s.set('mapGrid', true); return eq(all(STS.createSettings(st, () => true)), 'false,0,true'); });
    t('saving another setting does not fix the device default fps', () => { const st = mem(); STS.createSettings(st, () => false).set('mapGrid', true); return eq(STS.createSettings(st, () => true).get('maxFps'), 30); });
    t('options under construction: off by default, the choice is remembered', () => { const st = mem(), s = STS.createSettings(st, () => false), before = s.get('underConstruction'); s.set('underConstruction', true); return eq([before, STS.createSettings(st, () => false).get('underConstruction')].join(), 'false,true'); });
    t('bad values and unknown keys are refused', () => { const s = STS.createSettings(mem(), () => false); return eq([s.set('maxFps', 31), s.set('maxFps', '30'), s.set('debug', 1), s.set('x', true), s.set('toString', true), all(s)].join(), 'false,false,false,false,false,true,45,false'); });
    t('damaged, blocked or missing storage: defaults, and a choice still holds for the visit', () => {
      const blocked = { getItem() { throw new Error('no'); }, setItem() { throw new Error('no'); } };
      const got = [mem('{oops'), mem('null'), mem('{"debug":"no","maxFps":7}'), blocked, null].map(st => { const s = STS.createSettings(st, () => false), before = all(s); s.set('mapGrid', true); return before + '/' + s.get('mapGrid'); });
      return eq([...new Set(got)].join(' '), 'true,45,false/true'); });
    t('the frame gate keeps the cap on a 120 Hz display, and 0 means no cap', () => {
      const count = fps => { const gate = STS.createFrameGate(); let n = 0; for (let i = 0; i < 1200; i++) if (gate(1000 + i * 1000 / 120, fps)) n++; return n / 10; };
      const got = [30, 45, 60, 0].map(count), want = [30, 45, 60, 120];
      return got.every((n, i) => Math.abs(n - want[i]) <= 1) || got.join(); });
  });

  groups.push(({ g, t, eq }) => {
    g('ED S44 manual role switch in debug mode');
    const S = STS.sim, M = () => STS.mind;
    const kit = ['c1_cannon', 'c1_reactor', 'c1_battery'];
    const setup = (cfg = { authority: 1.5 }) => {
      const w = ED.world([{ id: 'a', team: 0, x: 1000, y: 1500, eq: kit, cfg }, { id: 'b', team: 1, x: 2600, y: 1500, eq: kit }], { seed: 5 });
      ED.run(w, 40); w.events.drain();
      return { w, c: w.byId.get('a') };
    };
    const menu = s => M().roleMenu(s.w, s.c, true);

    t('the dropdown offers every playable role and shows the current one', () => { const s = setup(), m = menu(s);
      const ready = Object.keys(STS.data.decisions.roles).filter(r => M().roleStatus(r).ready);
      return eq([m.options.map(o => o.id).join(), m.value, m.disabled, m.note].join('|'), [ready.join(), 'scout', false, ''].join('|')); });
    t('every offered role can be chosen and is used by the next decision', () => {
      const bad = [];
      for (const { id } of menu(setup()).options) {
        const s = setup();
        if (id === 'scout') continue;
        const r = M().changeRole(s.w, 'a', id);
        const shown = menu(s).value;
        ED.run(s.w, STS.data.decisions.craftValues.thinkCycle.def);
        const last = s.c.mind.traces[s.c.mind.traces.length - 1];
        if (!r.ok || shown !== id || s.c.config.role !== id || last.role !== id) bad.push(id);
      }
      return eq(bad.join(), ''); });
    t('the choice changes nothing in the craft until it thinks, and authority is never changed', () => {
      const s = setup(), snap = () => S.snapshot(s.w);
      const before = snap(); M().changeRole(s.w, 'a', 'frontline');
      const nextRole = s.c.mind.nextRole; delete s.c.mind.nextRole; const same = snap() === before; s.c.mind.nextRole = nextRole;
      ED.run(s.w, STS.data.decisions.craftValues.thinkCycle.def);
      return eq([same, s.c.config.role, s.c.authority, s.c.mind.settings.authority].join(), 'true,frontline,1.5,1.5'); });
    t('a waiting order is shown with the role still in force, and choosing that one again withdraws it', () => {
      const s = setup(); M().changeRole(s.w, 'a', 'frontline'); const m = menu(s);
      const r = M().changeRole(s.w, 'a', 'scout'), after = menu(s);
      return eq([m.value, m.note.includes(STS.fleet.roleName('scout')), r.ok, after.value, after.note].join('|'), 'frontline|true|true|scout|'); });
    t('the warnings are those of the role shown', () => { const s = setup(), before = menu(s).warnings.join();
      M().changeRole(s.w, 'a', 'supplyDelivery'); const got = menu(s).warnings;
      return got.length > 0 && got.join() === STS.fleet.roleWarnings({ config: { role: 'supplyDelivery' }, equipment: s.c.equipment }).join() && got.join() !== before || [before, got.join()].join(' / '); });
    t('a destroyed craft: disabled, with the reason', () => { const s = setup(); S.setCondition(s.w, 'a', 'destroyed'); const m = menu(s);
      return eq([m.disabled, !!m.note].join('|'), 'true|true'); });
    t('a craft that no longer thinks: the note says the order will not take over', () => { const s = setup(); S.setCondition(s.w, 'a', 'disabled');
      M().changeRole(s.w, 'a', 'frontline');
      const stuck = menu(s).note, live = setup(); M().changeRole(live.w, 'a', 'frontline');
      return eq([!!stuck, stuck !== menu(live).note].join(), 'true,true'); });
    t('a damaged craft keeps thinking and takes the ordered role', () => { const s = setup(); S.setCondition(s.w, 'a', 'damaged');
      M().changeRole(s.w, 'a', 'frontline'); const n = s.c.mind.traceSeq;
      ED.run(s.w, 2 * STS.data.decisions.craftValues.thinkCycle.def);
      return eq([s.c.config.role, s.c.mind.traceSeq - n].join('|'), 'frontline|2'); });
    t('only disabled and destroyed stop thinking; a bloom countdown does not, unless the craft was disabled', () => {
      const can = (...conds) => { const s = setup(); conds.forEach(c => S.setCondition(s.w, 'a', c)); return S.canThink(s.c); };
      return eq([can(), can('damaged'), can('bloom'), can('damaged', 'bloom'), can('disabled'), can('disabled', 'bloom'), can('destroyed')].join(), 'true,true,true,true,false,false,false'); });
    t('no dropdown outside debug mode, or without a craft', () => { const s = setup();
      return eq([M().roleMenu(s.w, s.c, false), M().roleMenu(s.w, undefined, true)].map(String).join(), 'null,null'); });
  });

  groups.push(({ g, t, eq, ED }) => {
    g('ED S44a planners and the Idle role');
    const S = STS.sim, M = () => STS.mind, D = () => STS.data.decisions;
    const kit = ['c1_cannon', 'c1_reactor', 'c1_battery'];
    const setup = role => {
      const w = ED.world([{ id: 'a', team: 0, x: 1000, y: 1500, eq: kit, cfg: { role } }, { id: 'b', team: 1, x: 1600, y: 1500, eq: kit }], { seed: 5 });
      return { w, c: w.byId.get('a') };
    };
    const tasksOf = c => Object.values(c.mind.tasks).flat();

    t('Idle is ready, valid, and offered with a hint', () => { const r = STS.fleet.readyRoles().find(x => x.id === 'idle');
      return eq([M().roleStatus('idle').ready, M().validateRole('idle').length, STS.fleet.validateConfig({ role: 'idle' }).ok, !!(r && r.name && r.hint),
        D().roleGoals.idle.length].join('|'), ['true', 0, 'true', 'true', 0].join('|')); });
    t('any other role with no goals is still refused', () => {
      const bad = Object.keys(D().roles).filter(id => id !== 'idle').filter(id => {
        const d = JSON.parse(JSON.stringify(D())); d.roles[id].goals = []; d.roleGoals[id] = [];
        return !M().validateRole(id, d, { planned: true }).some(e => /no goals/.test(e)); });
      const copy = M().library.parse(JSON.stringify(M().library.copy('idle', 'mine', 'Mine')));
      return eq([bad.join(), copy.ok, /no goals/.test(copy.error)].join('|'), '|false|true'); });
    t('20 s: an idle craft thinks and places no task', () => { const s = setup('idle'), ev = ED.run(s.w, 20);
      const decided = ED.ofType(ev, 'MindDecided').filter(e => e.craftId === 'a');
      return eq([decided.length > 0, decided.every(e => !e.goalId && !e.taskId), tasksOf(s.c).length, s.c.mind.traces.every(x => x.draws === 0 && !x.tasks.length)].join(), 'true,true,0,true'); });
    t('thinking as Idle draws no random number', () => { const s = setup('idle'); ED.run(s.w, 20);
      let draws = 0; const random = s.w.random; s.w.random = () => { draws++; return random(); };
      M().think(s.w, s.c); s.w.random = random;
      return eq(draws, 0); });
    t('a switch to Idle leaves the running tasks, targets and movement alone', () => { const s = setup('scout'); ED.run(s.w, 20);
      const state = () => JSON.stringify([s.c.mind.tasks, s.c.weapons.map(w => w.target), s.c.dest]);
      const before = state(), had = tasksOf(s.c).length, r = M().changeRole(s.w, 'a', 'idle');
      M().applyNextRole(s.w, s.c); M().think(s.w, s.c);
      return eq([had > 0, r.ok, s.c.config.role, state() === before].join(), 'true,true,idle,true'); });
    t('the match dropdown offers Idle, and an idle craft can be given a role again', () => { const s = setup('scout');
      const offered = M().roleMenu(s.w, s.c, true).options.some(o => o.id === 'idle');
      M().changeRole(s.w, 'a', 'idle'); ED.run(s.w, 2 * STS.data.decisions.craftValues.thinkCycle.def);
      const idle = s.c.config.role; M().changeRole(s.w, 'a', 'scout'); ED.run(s.w, 2 * STS.data.decisions.craftValues.thinkCycle.def);
      return eq([offered, idle, s.c.config.role, s.c.mind.traces[s.c.mind.traces.length - 1].goals.length > 0].join(), 'true,idle,scout,true'); });
    t('a copy of Idle becomes a valid role once a goal is added', () => { const doc = M().library.copy('idle', 'mine', 'Mine');
      const added = M().draft.addGoal(doc, 'scout', D().roleGoals.scout[0]), r = M().library.parse(JSON.stringify(doc));
      return eq([added, r.ok ? 'ok' : r.error].join(), 'true,ok'); });
  });

  groups.push(({ g, t, eq, ED }) => {
    g('ED S44b action store');
    const S = STS.sim, A = () => S.actions, kit = ['c1_cannon', 'c1_shield', 'c1_reactor'];
    const setup = () => {
      const w = ED.world([{ id: 'a', team: 0, x: 500, y: 500, eq: kit }, { id: 'b', team: 1, x: 3000, y: 500, eq: kit }], { autonomy: false });
      const c = w.byId.get('a'); STS.mind.initCraft(w, c, 'scout');          // markers need a mind; without autonomy it never thinks
      w.events.drain();
      return { w, c };
    };
    const set = (s, type, params, opts) => A().set(s.w, 'a', { type, params }, opts);
    const ends = ev => ED.ofType(ev, 'ActionEnded').map(e => e.actionType + ':' + e.reason).join();
    const move = (s, x = 1500, y = 500) => set(s, 'move', { x, y });
    const gun = s => s.c.weapons[0].id;

    t('move: starts at once, and ends completed on arrival', () => { const s = setup(), r = move(s, 700), started = !!s.c.dest && r.action.state === 'running';
      const ev = ED.run(s.w, 120);
      return eq([r.ok, started, s.c.x, s.c.actions.length, ends(ev)].join('|'), 'true|true|700|0|move:completed'); });
    t('move: a destination outside the map is refused and changes nothing', () => { const s = setup(), r = move(s, -5);
      return eq([r.ok, s.c.actions.length, s.c.dest, s.w.events.drain().length].join('|'), 'false|0||0'); });
    t('switchOff and switchOn: each ends completed when the switch finishes', () => { const s = setup(), secs = STS.data.equipment.c1_cannon.powerOnTime, off_ = STS.data.equipment.c1_cannon.powerOffTime;
      set(s, 'switchOff', { partIds: [gun(s)] }); const early = ends(ED.run(s.w, off_ - 0.1)), off = ends(ED.run(s.w, 0.2)), wasOff = s.c.partsOff.includes(gun(s));
      set(s, 'switchOn', { partIds: [gun(s)] }); const on = ends(ED.run(s.w, secs + 0.1));
      return eq([early, off, wasOff, on, s.c.partsOff.length].join('|'), '|switchOff:completed|true|switchOn:completed|0'); });
    t('switch: waits while another switch runs, then does its own', () => { const s = setup(); S.switchParts(s.w, 'a', ['a-s0'], 'off');
      const r = set(s, 'switchOff', { partIds: [gun(s)] }), first = r.action.state;
      ED.run(s.w, 2 * STS.data.equipment.c1_cannon.powerOnTime + 0.2);
      return eq([first, s.c.partsOff.slice().sort().join(), s.c.actions.length].join('|'), 'waiting|' + ['a-s0', gun(s)].sort().join() + '|0'); });
    t('switch: cancelling it drops the unfinished switch', () => { const s = setup(), r = set(s, 'switchOff', { partIds: [gun(s)] });
      A().cancel(s.w, 'a', r.action.uid); ED.run(s.w, STS.data.equipment.c1_cannon.powerOnTime + 1);
      return eq([s.c.power, s.c.partsOff.length].join('|'), '|0'); });
    t('placeMarker: places the marker and ends at once', () => { const s = setup(), r = set(s, 'placeMarker', { markerType: 'scoutedSafe', x: 900, y: 900 });
      const m = s.w.markers[0];
      return eq([r.ok, s.w.markers.length, m && m.pos.join(), s.c.actions.length, ends(s.w.events.drain())].join('|'), 'true|1|900,900|0|placeMarker:completed'); });
    t('placeMarker: an unimplemented type and a craft without a mind are refused', () => { const s = setup();
      const a = set(s, 'placeMarker', { markerType: 'rally', x: 900, y: 900 }); delete s.c.mind;
      const b = set(s, 'placeMarker', { markerType: 'scoutedSafe', x: 900, y: 900 });
      return eq([a.ok, /implemented/.test(a.reason), b.ok, s.w.markers.length].join(), 'false,true,false,0'); });
    t('jump is refused with the reason, and the move in the slot stays', () => { const s = setup(); move(s); const r = set(s, 'jump', { x: 900, y: 500 });
      return eq([r.ok, r.reason, s.c.actions.map(a => a.type).join(), s.c.jump].join('|'), 'false|jump is not implemented|move|'); });
    t('a new action replaces the one in its slot, without halting; other slots are left alone', () => { const s = setup(); move(s);
      set(s, 'switchOff', { partIds: [gun(s)] }); ED.run(s.w, 5); s.w.events.drain(); move(s, 500, 1500);
      const ev = s.w.events.drain();
      return eq([s.c.actions.map(a => a.type).sort().join(), s.c.dest.y, ends(ev), ED.ofType(ev, 'MoveCancelled').length].join('|'), 'move,switchOff|1500|move:replaced|0'); });
    t('an identical order is kept: same uid, new owner, progress restarts, no events', () => { const s = setup(), first = move(s).action;
      first.progress.shots = 3; s.w.events.drain(); const again = set(s, 'move', { x: 1500, y: 500 }, { owner: 7 });
      return eq([again.action === first, first.owner, first.progress.shots, s.w.events.drain().length].join(), 'true,7,0,0'); });
    t('an identical switch order does not restart the running switch', () => { const s = setup(); set(s, 'switchOff', { partIds: [gun(s), 'a-s0'] });
      const end = s.c.power.endTick; ED.run(s.w, 2); set(s, 'switchOff', { partIds: ['a-s0', gun(s)] });
      return eq([s.c.power.endTick, s.c.actions.length].join(), end + ',1'); });
    t('offline: a move pauses, keeps its destination and resumes', () => { const s = setup(); move(s); ED.run(s.w, 5);
      s.c.offlineUntil = s.w.tick + 100; ED.run(s.w, 1); const x = s.c.x, paused = s.c.actions[0].state; ED.run(s.w, 5); const still = s.c.x === x;
      ED.run(s.w, 10);
      return eq([paused, still, s.c.actions[0].state, s.c.x > x].join(), 'paused,true,running,true'); });
    t('offline: a move ordered then is accepted and starts when the craft is back', () => { const s = setup(); s.c.offlineUntil = 50;
      const r = move(s), before = [r.ok, r.action.state, s.c.dest].join('|'); ED.run(s.w, 8);
      return eq([before, !!s.c.dest, s.c.x > 500].join('|'), 'true|paused||true|true'); });
    t('offline: a marker and a switch wait for the craft to come back', () => { const s = setup(); s.c.offlineUntil = 50;
      set(s, 'placeMarker', { markerType: 'scoutedSafe', x: 900, y: 900 }); set(s, 'switchOff', { partIds: [gun(s)] });
      const before = [s.w.markers.length, s.c.power, s.c.actions.map(a => a.state).join()].join('|');
      ED.run(s.w, 6 + STS.data.equipment.c1_cannon.powerOnTime);
      return eq([before, s.w.markers.length, s.c.partsOff.length, s.c.actions.length].join('|'), '0||paused,paused|1|1|0'); });
    t('Damaged removes a move and refuses a new one', () => { const s = setup(); move(s); s.w.events.drain(); S.setCondition(s.w, 'a', 'damaged');
      const ev = ED.run(s.w, 0.1);
      return eq([ends(ev), s.c.actions.length, move(s).ok].join('|'), 'move:cancelled|0|false'); });
    t('a destroyed craft loses every action and takes no new one', () => { const s = setup(); move(s); set(s, 'switchOff', { partIds: [gun(s)] });
      S.setCondition(s.w, 'a', 'destroyed'); ED.run(s.w, 0.1);
      return eq([s.c.actions.length, move(s).ok].join(), '0,false'); });
    t('an action ends when its owning task is gone', () => { const s = setup(); set(s, 'move', { x: 1500, y: 500 }, { owner: 999 });
      return eq(ends(ED.run(s.w, 0.1)), 'move:cancelled'); });
    t('cancel halts the craft', () => { const s = setup(), uid = move(s).action.uid; ED.run(s.w, 10);
      const r = A().cancel(s.w, 'a', uid); ED.run(s.w, 60);
      return eq([r.ok, s.c.actions.length, s.c.dest, s.c.speed, s.c.x < 1500, A().cancel(s.w, 'a', uid).ok].join('|'), 'true|0||0|true|false'); });
    t('assignees gives the slot and why it cannot be used', () => { const s = setup(), at = type => A().assignees(s.w, s.c, type)[0];
      const ok = at('move').available, jump = at('jump'); S.setCondition(s.w, 'a', 'damaged');
      return eq([ok, jump.slot, jump.available, at('move').available, !!at('move').reason, A().assignees(s.w, s.c, 'nothing').length].join(), 'true,move,false,false,true,0'); });
    t('the events have log lines and the snapshot holds the actions', () => { const s = setup(); move(s);
      const lines = s.w.events.drain().filter(e => e.type === 'ActionSet').map(S.logLine);
      return eq([/a.*move/.test(lines[0]), JSON.parse(S.snapshot(s.w)).crafts[0].actions[0].type].join(), 'true,move'); });
    t('determinism: the same orders give the same run, and actions draw no random number', () => {
      const run = () => { const s = setup(); let draws = 0; const random = s.w.random; s.w.random = () => { draws++; return random(); };
        move(s); set(s, 'switchOff', { partIds: [gun(s)] }); set(s, 'placeMarker', { markerType: 'scoutedSafe', x: 900, y: 900 }); ED.run(s.w, 30);
        return [S.snapshot(s.w), draws]; };
      const a = run(), b = run();
      return eq([a[0] === b[0], a[1]].join(), 'true,0'); });
  });

  groups.push(({ g, t, eq, ED }) => {
    g('ED S44c shoot actions');
    const S = STS.sim, A = () => S.actions, kit = ['c1_cannon', 'c1_shield', 'c1_reactor'];
    // a shoots; b is an enemy 300 away, m an ally 300 away. roll: the fixed random number (0 hits, 0.999 misses)
    const setup = (roll = 0.999, eq2 = kit) => {
      const w = ED.world([{ id: 'a', team: 0, x: 500, y: 500, eq: eq2 }, { id: 'b', team: 1, x: 800, y: 500, eq: kit },
        { id: 'm', team: 0, x: 500, y: 800, eq: kit }], { autonomy: false });
      w.random = () => roll; w.events.drain();
      return { w, c: w.byId.get('a'), b: w.byId.get('b'), m: w.byId.get('m') };
    };
    const set = (s, type, params = {}, i = 0, opts) => A().set(s.w, 'a', { type, slot: 'weapon:' + s.c.weapons[i].id, params: Object.assign({ targetId: 'b' }, params) }, opts);
    const run = (s, sec) => { const ev = []; for (let i = Math.round(sec / s.w.dt); i > 0; i--) { s.c.energy = s.c.energyMax; ev.push(...ED.run(s.w, s.w.dt)); } return ev; };
    const fired = ev => ED.ofType(ev, 'ShotFired').length;
    const ends = ev => ED.ofType(ev, 'ActionEnded').map(e => e.actionType + ':' + e.reason).join();
    const harmless = fn => { const real = S.resolveArrival; S.resolveArrival = () => {}; try { return fn(); } finally { S.resolveArrival = real; } };

    t('shoot: fires again and again and stays', () => { const s = setup(), r = set(s, 'shoot'), n = fired(run(s, 90));
      return (r.ok && n > 1 && s.c.actions.length === 1) || JSON.stringify([r, n]); });
    t('shootAtDistance: at 200 it aims and holds at 300, then fires at 200', () => { const s = setup(), r = set(s, 'shootAtDistance', { distance: 200 });
      const held = fired(run(s, 60)), state = r.action.state, w = s.c.weapons[0], aim = w.state; s.b.x = 700;
      return eq([held, state, aim, fired(run(s, 1)) > 0].join(), '0,waiting,ready,true'); });
    t('shootAtHitChance: holds just above the present chance, fires at exactly it', () => { const s = setup(), w = s.c.weapons[0];
      const now = S.shotOdds(s.w, s.c, w, s.b).chance, r = set(s, 'shootAtHitChance', { hitChance: now + 1 }), held = fired(run(s, 60)), state = r.action.state;
      set(s, 'shootAtHitChance', { hitChance: now });
      return eq([held, state, fired(run(s, 1)) > 0].join(), '0,waiting,true'); });
    t('shootTimes 3: exactly 3 shots, then completed and the target cleared', () => { const s = setup(); set(s, 'shootTimes', { times: 3 });
      const ev = run(s, 200);
      return eq([fired(ev), ends(ev), s.c.weapons[0].target, s.c.actions.length].join('|'), '3|shootTimes:completed||0'); });
    t('shootUntilHits 2: misses do not count; ends on the second hit arriving', () => harmless(() => { const s = setup(); set(s, 'shootUntilHits', { hits: 2 });
      const missed = run(s, 60), before = s.c.actions[0].progress.hits; s.w.random = () => 0; const ev = run(s, 200);
      const hits = ED.ofType(ev, 'ProjectileArrived').filter(e => e.hit);
      return eq([fired(missed) > 0, before, ends(ev), hits.length >= 2, ED.ofType(ev, 'ActionEnded')[0].tick === hits[1].tick].join(), 'true,0,shootUntilHits:completed,true,true'); }));
    t('a projectile in flight stays when the action is cancelled', () => { const s = setup(), uid = set(s, 'shoot').action.uid;
      while (!s.w.projectiles.length) run(s, 0.1);
      A().cancel(s.w, 'a', uid);
      return eq([s.w.projectiles.length, s.c.weapons[0].target, ED.ofType(run(s, 30), 'ProjectileArrived').length].join('|'), '1||1'); });
    t('the gates go with the action, and with a replacing one', () => { const s = setup(), w = s.c.weapons[0];
      set(s, 'shootAtDistance', { distance: 200 }); const a = w.holdRange; set(s, 'shootAtHitChance', { hitChance: 40 });
      const b = [w.holdRange, w.minChance].join('/'), uid = set(s, 'shootAtHitChance', { hitChance: 40 }).action.uid; A().cancel(s.w, 'a', uid);
      return eq([a, b, w.holdRange, w.minChance].join('|'), '200|/40||'); });
    t('another shoot type on the same target keeps the aim', () => { const s = setup(); set(s, 'shoot'); run(s, 0.5);
      const w = s.c.weapons[0], left = w.aimRemaining; set(s, 'shootTimes', { times: 2 });
      return (w.state === 'aiming' && left > 0 && w.aimRemaining === left) || w.state + ' ' + left + ' ' + w.aimRemaining; });
    t('two weapons shoot at two different targets', () => { const s = setup(0.999, ['c1_cannon', 'c1_cannon', 'c1_reactor']);
      set(s, 'shoot'); set(s, 'shoot', { targetId: 'm' }, 1);
      const shots = ED.ofType(run(s, 30), 'ShotFired');
      return eq([...new Set(shots.map(e => e.weaponId + '>' + e.targetId))].sort().join(), s.c.weapons[0].id + '>b,' + s.c.weapons[1].id + '>m'); });
    t('a destroyed target removes the action; a damaged shooter loses it', () => { const s = setup(); set(s, 'shoot'); S.setCondition(s.w, 'b', 'destroyed');
      const gone = ends(run(s, 0.2)); set(s, 'shoot', { targetId: 'm' }); s.w.events.drain(); S.setCondition(s.w, 'a', 'damaged');
      return eq([gone, ends(run(s, 0.2)), set(s, 'shoot', { targetId: 'm' }).ok].join(), 'shoot:cancelled,shoot:cancelled,false'); });
    t('offline: pauses, keeps the target and resumes', () => { const s = setup(); set(s, 'shoot'); s.c.offlineUntil = s.w.tick + 100;
      const quiet = fired(run(s, 8)), mid = [s.c.actions[0].state, s.c.weapons[0].target].join(), after = fired(run(s, 30));
      return eq([quiet, mid, after > 0].join(), '0,paused,b,true'); });
    t('a switched-off weapon pauses the order, keeps the target, and resumes', () => { const s = setup(), id = s.c.weapons[0].id;
      s.c.partsOff.push(id); const r = set(s, 'shoot'), quiet = fired(run(s, 30)), state = r.action.state; s.c.partsOff.length = 0;
      return eq([r.ok, state, quiet, s.c.weapons[0].target, fired(run(s, 30)) > 0].join(), 'true,paused,0,b,true'); });
    t('an ally can be hit and damaged', () => { const s = setup(0), before = JSON.stringify([s.m.shield, s.m.integrity, s.m.condition]);
      const r = set(s, 'shoot', { targetId: 'm' }), ev = run(s, 60);
      return (r.ok && ED.ofType(ev, 'ProjectileArrived').some(e => e.targetId === 'm' && e.hit)
        && JSON.stringify([s.m.shield, s.m.integrity, s.m.condition]) !== before) || JSON.stringify([r, fired(ev)]); });
    t('refused: itself, unknown, no weapon slot, and limits out of range', () => { const s = setup();
      const bad = [set(s, 'shoot', { targetId: 'a' }), set(s, 'shoot', { targetId: 'zz' }), A().set(s.w, 'a', { type: 'shoot', params: { targetId: 'b' } })]
        .concat([0, -1, NaN].map(distance => set(s, 'shootAtDistance', { distance })), [-1, 101, undefined].map(hitChance => set(s, 'shootAtHitChance', { hitChance })),
          [0, 1.5].map(times => set(s, 'shootTimes', { times })), [0, '2'].map(hits => set(s, 'shootUntilHits', { hits })));
      return eq([bad.some(r => r.ok), s.c.actions.length, s.c.weapons[0].target].join('|'), 'false|0|'); });
    t('hit chance 0 and 100 are accepted', () => { const s = setup();
      return eq([0, 100].map(hitChance => set(s, 'shootAtHitChance', { hitChance }).ok).join(), 'true,true'); });
    t('assignees: every weapon; switched off or weapons off unavailable; range and energy are not', () => { const s = setup(0, ['c1_cannon', 'c1_cannon']);
      const at = () => A().assignees(s.w, s.c, 'shoot'); s.c.energy = 0; s.b.x = 9000;
      const free = at().map(r => r.available).join(); s.c.partsOff.push(s.c.weapons[1].id); const one = at().map(r => r.available).join();
      S.setCondition(s.w, 'a', 'damaged');
      return eq([free, one, at().every(r => !r.available && !!r.reason), at()[0].slot].join(), 'true,true,true,false,true,weapon:' + s.c.weapons[0].id); });
    t('AI never picks an ally: a fight between roles fires at enemies only', () => {
      const w = ED.world([0, 1, 2, 3].map(i => ({ id: 'c' + i, team: i % 2, x: i % 2 ? 1100 : 700, y: i < 2 ? 500 : 650, eq: kit, role: 'frontline' })));
      const shots = ED.ofType(ED.run(w, 120), 'ShotFired'), friendly = shots.filter(e => w.byId.get(e.shooterId).team === w.byId.get(e.targetId).team);
      return (shots.length > 0 && !friendly.length) || shots.length + ' shots, ' + friendly.length + ' friendly'; });
    // inputs: friendly fire is not enemy fire
    const viewed = (s, id) => STS.mind.snapshot(s.w, s.c).crafts.find(o => o.id === id);
    const logged = (s, from, to) => s.w.shotLog.push({ tick: s.w.tick, shooterId: from, targetId: to, shooterTeam: s.w.byId.get(from).team });
    const minded = () => { const s = setup(); STS.mind.initCraft(s.w, s.c, 'scout'); return s; };
    t('shotUsWithin: an ally shooting me is not counted, an enemy is', () => { const s = minded(); logged(s, 'm', 'a'); logged(s, 'b', 'a');
      return eq([viewed(s, 'm').shotUsWithin(30), viewed(s, 'b').shotUsWithin(30)].join(), 'false,true'); });
    t('shotAlliesWithin: an ally shooting an ally is not counted', () => { const s = setup(); STS.mind.initCraft(s.w, s.c, 'scout');
      s.w.byId.set('n', Object.assign({}, s.m, { id: 'n' })); logged(s, 'm', 'n'); logged(s, 'b', 'm');
      return eq([viewed(s, 'm').shotAlliesWithin(30), viewed(s, 'b').shotAlliesWithin(30)].join(), 'false,true'); });
    t('shotByAllies: allies shooting an ally do not mark it, an enemy they shoot is marked', () => { const s = minded();
      s.w.byId.set('n', Object.assign({}, s.m, { id: 'n' })); logged(s, 'n', 'm'); logged(s, 'm', 'b');
      return eq([viewed(s, 'm').shotByAllies(30), viewed(s, 'b').shotByAllies(30)].join(), 'false,true'); });
    t('weapon inputs: a weapon on an ally has no target for the AI', () => { const s = minded(), get = () => {
        const ctx = STS.mind.snapshot(s.w, s.c); ctx.me = s.c;
        const group = STS.mind.groupContext(ctx, STS.mind.groupsOf(s.c)[0]).group;
        return [group.target, group.hitChance > 0, STS.mind.registries.inputs['craft.groups.allHaveTargets'].read(ctx)].join('/'); };
      set(s, 'shoot', { targetId: 'm' }); const ally = get(); set(s, 'shoot');
      return eq([ally, get()].join(' '), '/false/false b/true/true'); });
  });

  groups.push(({ g, t, eq, ED }) => {
    g('ED S44d transfer actions');
    const S = STS.sim, A = () => S.actions;
    // a gives (two converters, range 130); b is an ally `dist` away, e an enemy 100 away; nobody generates or pays upkeep in these runs
    const setup = (dist = 100) => {
      const w = ED.world([{ id: 'a', team: 0, x: 500, y: 500, eq: ['energy_converter', 'energy_converter'] },
        { id: 'b', team: 0, x: 500 + dist, y: 500, eq: [] }, { id: 'e', team: 1, x: 500, y: 600, eq: [] }], { autonomy: false });
      const [a, b, e] = ['a', 'b', 'e'].map(id => w.byId.get(id));
      for (const c of [a, b, e]) Object.assign(c, { energy: 0, energyMax: 100, generation: 0 });
      Object.assign(a, { energy: 1000, energyMax: 1000 }); w.events.drain();
      return { w, a, b, e };
    };
    const set = (s, type, params = {}, i = 0) => A().set(s.w, 'a', { type, slot: 'converter:' + s.a.converters[i].id, params: Object.assign({ targetId: 'b' }, params) });
    const ends = ev => ED.ofType(ev, 'ActionEnded').map(e => e.actionType + ':' + e.reason).join();
    const near = (x, y) => Math.abs(x - y) < 1e-6;

    t('transfer: completed when the target is full, and the converter is cleared', () => { const s = setup(); set(s, 'transfer');
      const ev = ED.run(s.w, 40);
      return eq([s.b.energy, ends(ev), s.a.converters[0].target, s.a.actions.length].join('|'), '100|transfer:completed||0'); });
    t('transfer: an already full target completes at once', () => { const s = setup(); s.b.energy = 100;
      const r = set(s, 'transfer');
      return eq([r.ok, s.a.actions.length, ends(s.w.events.drain()), s.a.converters[0].target].join('|'), 'true|0|transfer:completed|'); });
    t('transfer: leaving range ends it, while giving and while still aiming', () => [25, 5].every(sec => { const s = setup(); set(s, 'transfer');
      ED.run(s.w, sec); const had = s.b.energy; s.b.x = 900; const ev = ED.run(s.w, 0.2);
      return ends(ev) === 'transfer:completed' && s.b.energy === had && (had > 0) === (sec > 20) && !s.a.converters[0].target; }));
    t('transfer: out of range from the start it waits, and runs once in range', () => { const s = setup(300), r = set(s, 'transfer');
      ED.run(s.w, 30); const waited = [r.action.state, s.b.energy, s.a.actions.length].join(); s.b.x = 600; ED.run(s.w, 1);
      return eq([waited, r.action.state, s.b.energy > 0].join('|'), 'waiting,0,1|running|true'); });
    t('transfer: a giver without energy waits, then gives', () => { const s = setup(); s.a.energy = 0; const r = set(s, 'transfer');
      ED.run(s.w, 30); const state = r.action.state; s.a.energy = 50; ED.run(s.w, 1);
      return eq([state, s.b.energy > 0, s.a.actions.length].join(), 'waiting,true,1'); });
    t('transferAmount: exactly the amount, with a last partial tick', () => { const s = setup(); set(s, 'transferAmount', { amount: 10.5 });
      const ev = ED.run(s.w, 40);
      return (near(s.b.energy, 10.5) && near(s.a.energy, 989.5) && ends(ev) === 'transferAmount:completed' && !s.a.converters[0].target)
        || [s.b.energy, s.a.energy, ends(ev)].join(); });
    t('two converters on one target: each counts its own amount', () => { const s = setup();
      set(s, 'transferAmount', { amount: 12.5 }); set(s, 'transferAmount', { amount: 30.5 }, 1);
      ED.run(s.w, 21); const first = s.a.actions.map(a => a.progress.given); ED.run(s.w, 20);
      return (first.length === 2 && near(first[0], first[1]) && near(s.b.energy, 43) && !s.a.actions.length) || [first.join('/'), s.b.energy].join(); });
    t('transfer: an identical order keeps the aim; another amount type on the target too', () => { const s = setup(); set(s, 'transfer'); ED.run(s.w, 5);
      const v = s.a.converters[0], left = v.aimRemaining; set(s, 'transfer'); const same = v.aimRemaining === left; set(s, 'transferAmount', { amount: 5 });
      return eq([left > 0, same, v.aimRemaining === left].join(), 'true,true,true'); });
    t('an enemy can be fed; itself, unknown, bad slot and bad amounts are refused', () => { const s = setup();
      const bad = [set(s, 'transfer', { targetId: 'a' }), set(s, 'transfer', { targetId: 'zz' }), A().set(s.w, 'a', { type: 'transfer', params: { targetId: 'b' } })]
        .concat([0, -1, NaN, undefined].map(amount => set(s, 'transferAmount', { amount })));
      const ok = set(s, 'transfer', { targetId: 'e' }).ok; ED.run(s.w, 25);
      return eq([bad.some(r => r.ok), ok, s.e.energy > 0].join(), 'false,true,true'); });
    t('offline or switched off pauses it; cancel clears the converter; a damaged giver loses it', () => { const s = setup(), v = s.a.converters[0];
      s.a.partsOff.push(v.id); const r = set(s, 'transfer'); ED.run(s.w, 30); const off = [r.action.state, s.b.energy].join(); s.a.partsOff.length = 0;
      s.a.offlineUntil = s.w.tick + 100; ED.run(s.w, 5); const down = [r.action.state, s.b.energy].join(); ED.run(s.w, 30); const fed = s.b.energy > 0;
      A().cancel(s.w, 'a', r.action.uid); const cleared = v.target; set(s, 'transfer'); s.w.events.drain(); S.setCondition(s.w, 'a', 'damaged');
      return eq([off, down, fed, cleared, ends(ED.run(s.w, 0.2))].join('|'), 'paused,0|paused,0|true||transfer:cancelled'); });
    t('a new target while offline: nothing more goes to the old one', () => { const s = setup(); set(s, 'transfer'); ED.run(s.w, 25);
      const had = s.b.energy; s.a.offlineUntil = s.w.tick + 20; set(s, 'transfer', { targetId: 'e' }); ED.run(s.w, 3);
      return eq([s.b.energy === had, s.a.converters[0].target].join(), 'true,e'); });
    t('assignees: every converter; switched off or weapons off unavailable; range and energy are not', () => { const s = setup(900);
      const at = () => A().assignees(s.w, s.a, 'transfer'); s.a.energy = 0;
      const free = at().map(r => r.available).join(); s.a.partsOff.push(s.a.converters[1].id); const one = at().map(r => r.available).join();
      S.setCondition(s.w, 'a', 'damaged');
      return eq([free, one, at().every(r => !r.available && !!r.reason), at()[0].slot].join(), 'true,true,true,false,true,converter:' + s.a.converters[0].id); });
    t('the supply mission tally counts an ordered transfer as before', () => { const s = setup(); s.a.mind = { mission: { given: 0 }, tasks: {} };
      set(s, 'transferAmount', { amount: 7 }); const run = () => { for (let i = 0; i < 400; i++) S.stepConverters(s.w, s.a); };
      run(); return near(s.a.mind.mission.given, 7) || s.a.mind.mission.given; });
  });

  groups.push(({ g, t, eq, ED }) => {
    g('ED S44e tasks run through actions');
    const S = STS.sim, M = () => STS.mind;
    const setup = (eqp = ['c1_cannon', 'c1_cannon'], cfg) => {
      const w = ED.world([{ id: 'me', team: 0, x: 1000, y: 1000, eq: eqp, cfg }, { id: 'e', team: 1, x: 1400, y: 1000 }, { id: 'a', team: 0, x: 1100, y: 1000 }],
        { autonomy: false });
      const [me, e, a] = ['me', 'e', 'a'].map(id => w.byId.get(id));
      M().initCraft(w, me, 'scout'); Object.assign(a, { energy: 1, energyMax: 100, generation: 0 }); w.events.drain();
      const place = (component, payload, over) => M().placeTask(w, me, Object.assign({ id: 't', deadline: 60, cancelWhen: [] }, over), component, payload).inst;
      const move = (x = 2000, over) => place('hull', { kind: 'move', point: [x, 1000] }, over);
      const hold = over => place('hull', { kind: 'hold' }, over);
      const attack = (targetId = 'e', over, gid = 'G1', range = 500) => place('weaponGroup:' + gid, { kind: 'attack', targetId, range }, over);
      const power = (mode, componentIds, over) => place('power', { kind: 'power', mode, componentIds }, over);
      const marker = () => place('marker', { kind: 'marker', markerType: 'cover', point: [900, 900], range: 150, lifetime: 40, value: 7, assignees: ['me', 'a'], targetId: 'a' });
      const order = (type, params, slot) => S.actions.set(w, 'me', { type, params, slot });
      const q = c => me.mind.tasks[c] || [];
      return { w, me, e, a, place, move, hold, attack, power, marker, order, q };
    };
    const types = s => s.me.actions.map(x => x.type).join();
    const ends = ev => ED.ofType(ev, 'TaskEnded').map(x => x.reason).join();
    const replaces = { replaces: true };

    t('move: a move action owned by the task; arrival completes it in the same tick', () => { const s = setup(), i = s.move(1020), a = s.me.actions[0];
      const got = [a.type, a.owner === i.uid, a.params.x], ev = ED.run(s.w, 30), at = type => ED.ofType(ev, type)[0].tick;
      return eq(got.concat(ends(ev), at('TaskEnded') === at('DestinationReached'), s.me.actions.length).join(), 'move,true,1020,completed,true,0'); });
    t('hold: no action, the move action is removed and the craft stops', () => { const s = setup(); s.move(); ED.run(s.w, 10); s.hold(replaces); ED.run(s.w, 30);
      return eq([s.me.actions.length, s.me.speed, s.me.x < 2000, s.q('hull').length].join(), '0,0,true,1'); });
    t('holding tasks do not complete at once', () => { const s = setup(); s.hold(); const ev = ED.run(s.w, 5);
      return eq([s.q('hull').length, ends(ev)].join(), '1,'); });
    t('attack on a weapon: shootAtDistance with the order range, else shoot', () => { const s = setup(); s.attack(); s.attack('e', {}, 'G2', null);
      return eq(s.me.actions.map(a => [a.type, a.slot, a.params.distance].join(' ')).join(), 'shootAtDistance weapon:' + s.me.weapons[0].id + ' 500,shoot weapon:' + s.me.weapons[1].id + ' '); });
    t('attack on a converter: transfer', () => { const s = setup(['energy_converter']); s.attack('a');
      return eq([types(s), s.me.actions[0].slot].join(), 'transfer,converter:' + s.me.converters[0].id); });
    t('power: switchOff and switchOn, each completing its task when the switch ends', () => { const s = setup(), id = s.me.weapons[0].id, secs = STS.data.equipment.c1_cannon.powerOnTime;
      s.power('off', [id]); const off = types(s), a = ends(ED.run(s.w, secs + 0.1)); s.power('on', [id]); const on = types(s), b = ends(ED.run(s.w, secs + 0.1));
      return eq([off, a, on, b, s.me.partsOff.length].join(), 'switchOff,completed,switchOn,completed,0'); });
    t('marker: placeMarker with the size, value and assignees of the task; the task completes', () => { const s = setup(); s.marker();
      const ev = s.w.events.drain(), m = s.w.markers[0];
      return eq([ED.ofType(ev, 'ActionSet')[0].actionType, m.range, m.value, m.deadlineTick * s.w.dt, m.assignees.join(' '), m.targetId, ends(ev), s.me.actions.length].join(),
        'placeMarker,150,7,40,me a,a,completed,0'); });

    t('the same target chosen again keeps the aim', () => { const s = setup(); s.attack(); ED.run(s.w, 0.5);
      const w = s.me.weapons[0], left = w.aimRemaining, uid = s.me.actions[0].uid, i = s.attack('e', replaces), a = s.me.actions[0];
      return eq([left > 0, w.aimRemaining === left, a.uid === uid, a.owner === i.uid, ends(s.w.events.drain())].join(), 'true,true,true,true,replaced'); });
    t('a queued task with the same order takes the action over, aim included', () => { const s = setup(); const first = s.attack(), second = s.attack(); ED.run(s.w, 0.5);
      const w = s.me.weapons[0], left = w.aimRemaining; M().endTask(s.w, s.me, first, 'completed');
      return eq([left > 0, w.aimRemaining === left, s.me.actions[0].owner === second.uid].join(), 'true,true,true'); });
    t('another target replaces the action and aims anew', () => { const s = setup(); s.attack(); ED.run(s.w, 0.5); s.attack('a', replaces);
      return eq([s.me.weapons[0].target, s.me.weapons[0].aimRemaining, s.me.actions.length].join(), 'a,0,1'); });
    t('a task replaced by one that cannot start yet releases its action', () => { const s = setup(); s.move(); ED.run(s.w, 5); s.me.offlineUntil = s.w.tick + 50; s.move(500, replaces);
      return eq([s.me.actions.length, s.q('hull')[0].started].join(), '0,false'); });
    t('an action cancelled by the world cancels the task', () => { const s = setup(); s.move(); s.attack(); s.w.events.drain(); S.setCondition(s.w, 'me', 'damaged');
      return eq([ends(ED.run(s.w, 0.1)), s.me.actions.length].join(), 'cancelled,cancelled,0'); });
    t('a transfer task ends when the target is full, or left range after being in it', () => ['full', 'gone'].every(how => { const s = setup(['energy_converter']); s.attack('a');
      ED.run(s.w, 1); if (how === 'full') s.a.energy = s.a.energyMax; else s.a.x = 2500; s.w.events.drain();
      return ends(ED.run(s.w, 0.1)) === 'completed' && !s.me.converters[0].target && !s.me.actions.length; }));
    t('a transfer out of range from the start keeps its task', () => { const s = setup(['energy_converter']); s.a.x = 2500; s.attack('a'); ED.run(s.w, 5);
      return eq([s.q('weaponGroup:G1').length, s.me.actions[0].state].join(), '1,waiting'); });
    t('the done hook runs on completed only', () => { const s = setup(), real = M().registries.planners.holdPosition; let n = 0;
      M().registries.planners.probe = { done: () => n++ };
      try { const seen = ['cancelled', 'deadline', 'replaced', 'completed'].map(reason => {
        const i = s.hold({ action: { type: 'probe' } }); M().endTask(s.w, s.me, i, reason); return n; });
        return eq(seen.join() + String(!!real), '0,0,0,1true'); } finally { delete M().registries.planners.probe; } });
    t('ending a task leaves an action it no longer owns', () => { const s = setup(), first = s.move(); s.me.actions[0].owner = null; M().endTask(s.w, s.me, first, 'cancelled');
      return eq([types(s), !!s.me.dest].join(), 'move,true'); });

    t('manual move: ends every hull task, head and queued, and starts none', () => { const s = setup(); s.move(); s.hold(); s.attack(); s.w.events.drain();
      s.order('move', { x: 500, y: 500 }); const ev = s.w.events.drain();
      return eq([ends(ev), ED.ofType(ev, 'TaskPlaced').length, s.q('hull').length, s.q('weaponGroup:G1').length, s.me.dest.x, s.me.actions.find(a => a.type === 'move').owner].join(),
        'replaced,replaced,0,0,1,500,'); });
    t('manual order identical to the task action takes it over', () => { const s = setup(); s.attack(); ED.run(s.w, 0.5);
      const w = s.me.weapons[0], left = w.aimRemaining; s.order('shootAtDistance', { targetId: 'e', distance: 500 }, 'weapon:' + w.id);
      return eq([s.q('weaponGroup:G1').length, s.me.actions.length, s.me.actions[0].owner, w.aimRemaining === left].join(), '0,1,,true'); });
    t('manual shoot, transfer, switch and marker end the tasks of their own slot only', () => { const s = setup(['c1_cannon', 'energy_converter']), id = s.me.weapons[0].id;
      const n = () => ['weaponGroup:G1', 'weaponGroup:G2', 'power', 'hull'].map(c => s.q(c).length).join('');
      s.attack(); s.attack('a', {}, 'G2'); s.power('off', [id]); s.hold();
      s.order('shoot', { targetId: 'a' }, 'weapon:' + id); const a = n();
      s.order('transfer', { targetId: 'e' }, 'converter:' + s.me.converters[0].id); const b = n();
      s.order('switchOn', { partIds: [id] }); const c = n();
      return eq([a, b, c].join(), '0111,0011,0001'); });
    t('a manual order that is refused ends nothing', () => { const s = setup(); s.move(); s.order('move', { x: -5, y: 0 });
      return eq([s.q('hull').length, types(s)].join(), '1,move'); });
    t('a task set later replaces a manual action; a holding one removes it', () => { const s = setup(); s.order('move', { x: 500, y: 500 }); const i = s.move(2000);
      const a = s.me.actions[0].owner === i.uid && s.me.dest.x; s.order('move', { x: 500, y: 500 }); s.hold();
      return eq([a, s.me.actions.length, s.q('hull').length].join(), '2000,0,1'); });

    t('a supply run completes end to end through actions', () => {
      const w = ED.world([{ id: 'sup', team: 0, x: 500, y: 1500, hull: 'bastion', eq: ['energy_converter'], role: 'supplyDelivery',
        cfg: { roleConst: { supplyDelivery: { 'c:impulsive': 0 } } } }, { id: 'a0', team: 0, x: 1300, y: 1500 }]);
      const me = w.byId.get('sup'), a = w.byId.get('a0'); me.energyMax = me.energy = 1000; me.generation = 20;
      Object.assign(a, { energyMax: 400, energy: 10, generation: 0 });
      const seen = [], done = new Set();
      w.events.on('MarkerPlaced', e => seen.push(e.markerType));
      w.events.on('ActionSet', e => done.add(e.actionType));
      for (let i = 0; i < 600 && !(seen.includes('supplyDelivered') && !w.markers.some(m => m.type === 'supplyHome')); i++) ED.run(w, 1);
      const stages = ['supplyZone', 'supplyHome', 'supplyArrived', 'supplyDelivered'].filter(x => seen.includes(x)).length;
      return eq([stages, a.energy > 10, done.has('move'), done.has('transfer'), done.has('placeMarker'), w.markers.some(m => m.type === 'supplyHome')].join(), '4,true,true,true,true,false'); });
  });

  groups.push(({ g, t, eq, ED }) => {
    g('ED S44f active tasks and actions, with Cancel');
    const S = STS.sim, M = () => STS.mind;
    const setup = () => {
      const w = ED.world([{ id: 'me', team: 0, x: 1000, y: 1000, eq: ['c1_cannon', 'c1_cannon'] }, { id: 'e', team: 1, x: 1400, y: 1000 }], { autonomy: false });
      const me = w.byId.get('me');
      M().initCraft(w, me, 'scout');
      const place = (component, payload, over) => M().placeTask(w, me, Object.assign({ id: 't', deadline: 60, cancelWhen: [] }, over), component, payload).inst;
      const move = x => place('hull', { kind: 'move', point: [x, 1000] });
      const attack = over => place('weaponGroup:G1', { kind: 'attack', targetId: 'e', range: null }, over);
      const manual = (type, params, slot) => S.actions.set(w, 'me', { type, params, slot }).action;
      const gun = i => 'weapon:' + me.weapons[i].id;
      const rows = () => S.describeActions(w, me, true);
      return { w, me, place, move, attack, manual, gun, rows };
    };
    const brief = rows => rows.map(r => [r.kind, r.state, r.cancel].join(' ')).join();

    t('rows: each task followed by its actions, the queued one after the head, then manual actions', () => { const s = setup();
      s.move(2000); s.move(2500); s.manual('shoot', { targetId: 'e' }, s.gun(1));
      return eq(brief(s.rows()), 'task running true,action running false,task queued true,action ' + s.me.actions[1].state + ' true'); });
    t('rows: type, assignee, target and progress', () => { const s = setup();
      s.attack({ cancelWhen: [{ id: 'hitsByGroup', n: 5 }] }).hits = 2;
      s.manual('shootUntilHits', { targetId: 'e', hits: 3 }, s.gun(1));
      const [task, , action] = s.rows();
      return eq([task.progress, task.target, action.progress, action.target, task.assignee !== action.assignee, !!action.type && !!action.assignee].join(),
        '2/5 hits,e,0/3 hits,e,true,true'); });
    t('a task the craft cannot carry out yet is shown as waiting', () => { const s = setup(); s.me.systems.engines = false; s.move(2000);
      return eq(brief(s.rows()), 'task waiting true'); });
    t('cancel a task: its actions go and the next queued one starts', () => { const s = setup(), first = s.move(2000), next = s.move(2500);
      const r = S.cancelListed(s.w, 'me', 'task', first.uid);
      return eq([r.ok, s.rows().map(x => x.kind).join(' '), s.me.actions[0].owner === next.uid, s.me.dest.x].join(), 'true,task action,true,2500'); });
    t('cancel the only task: no action is left and the craft stops', () => { const s = setup(), i = s.move(2000); ED.run(s.w, 5);
      S.cancelListed(s.w, 'me', 'task', i.uid); ED.run(s.w, 30);
      return eq([s.rows().length, s.me.speed, s.me.x < 2000].join(), '0,0,true'); });
    t('cancel a queued task: the head goes on', () => { const s = setup(); s.move(2000); const next = s.move(2500);
      S.cancelListed(s.w, 'me', 'task', next.uid);
      return eq([brief(s.rows()), s.me.dest.x].join('|'), 'task running true,action running false|2000'); });
    t('cancel a manual action; an unknown row is refused', () => { const s = setup(), a = s.manual('shoot', { targetId: 'e' }, s.gun(0));
      const r = S.cancelListed(s.w, 'me', 'action', a.uid);
      return eq([r.ok, s.me.weapons[0].target, s.rows().length, S.cancelListed(s.w, 'me', 'action', a.uid).ok, S.cancelListed(s.w, 'me', 'task', 99).ok].join(), 'true,,0,false,false'); });
    t('no list and no buttons outside debug mode', () => { const s = setup(); s.move(2000);
      return eq([S.describeActions(s.w, s.me, false), S.describeActions(s.w, undefined, true)].map(String).join(), 'null,null'); });
    t('looking changes nothing', () => { const s = setup(); s.move(2000); s.attack(); s.manual('shoot', { targetId: 'e' }, s.gun(1)); s.w.events.drain();
      const state = () => S.snapshot(s.w) + JSON.stringify([s.me.actions, s.me.mind.tasks]), before = state(); s.rows();
      return eq([state() === before, s.w.events.drain().length].join(), 'true,0'); });
  });

  groups.push(({ g, t, eq, ED }) => {
    g('ED Team marker');
    const S = STS.sim;
    const setup = () => {
      const w = ED.world([{ id: 'a', team: 0, x: 1000, y: 1000 }, { id: 'b', team: 0, x: 3000, y: 1000 }, { id: 'c', team: 0, x: 2000, y: 1600 },
        { id: 'e', team: 1, x: 1400, y: 1000 }]);
      const [a, b, c, e] = ['a', 'b', 'c', 'e'].map(id => w.byId.get(id));
      const order = (by = 'a', targetId = 'b') => S.actions.set(w, by, { type: 'placeTeamMarker', params: { targetId } });
      const assign = (by, assigneeId, markerId = w.markers[0].id) => S.actions.set(w, by, { type: 'assignMarker', params: { markerId, assigneeId } });
      return { w, a, b, c, e, order, assign };
    };
    const links = w => STS.view.fxMath.teamLinks(w, STS.view.fxMath.overlayMarkers(w, null)).map(l => [l.from, l.to].sort().join('-')).sort().join(' ');
    const teams = w => w.markers.map(m => STS.mind.markerName(m) + ':' + m.assignees.join('+')).join(' ');

    t('Team 1 is carried by the placer and the craft it is put on, for 1200 s', () => { const s = setup(), r = s.order(), m = s.w.markers[0];
      return eq([r.ok, teams(s.w), Math.round((m.deadlineTick - s.w.tick) * s.w.dt), s.a.actions.length].join(), 'true,Team 1:a+b,1200,0'); });
    t('refused on an enemy, on itself and as a marker on a point', () => { const s = setup();
      const r = [s.order('a', 'e'), s.order('a', 'a'), S.actions.set(s.w, 'a', { type: 'placeMarker', params: { markerType: 'team', x: 1, y: 1 } })];
      return eq([r.some(x => x.ok), s.w.markers.length].join(), 'false,0'); });
    t('either member can assign a third craft, and all members are linked', () => {
      return eq(['a', 'b'].map(by => { const s = setup(); s.order(); s.assign(by, 'c'); return teams(s.w) + ' ' + links(s.w); }).join('|'),
        'Team 1:a+b+c a-b a-c b-c|Team 1:a+b+c a-b a-c b-c'); });
    t('a craft outside the team cannot assign, and an enemy cannot be assigned', () => { const s = setup(); s.order();
      return eq([s.assign('c', 'c').ok, s.assign('a', 'e').ok, s.assign('a', 'b').ok, teams(s.w)].join(), 'false,false,false,Team 1:a+b'); });
    t('a second marker is a team of its own', () => { const s = setup(); s.order(); s.order('b', 'c');
      return eq([teams(s.w), links(s.w)].join('|'), 'Team 1:a+b Team 2:b+c|a-b b-c'); });
    t('a destroyed member leaves; the marker stays until nobody carries it', () => { const s = setup(); s.order(); s.assign('a', 'c');
      const m = s.w.markers[0], deadline = m.deadlineTick;
      S.setCondition(s.w, 'b', 'destroyed'); S.step(s.w);
      const after = [teams(s.w), links(s.w), m.deadlineTick === deadline].join('|');
      S.setCondition(s.w, 'a', 'destroyed'); S.setCondition(s.w, 'c', 'destroyed'); S.step(s.w);
      return eq(after + '|' + s.w.markers.length, 'Team 1:a+c|a-c|true|0'); });
    t('a marker on a point takes new assignees the same way', () => { const s = setup();
      S.actions.set(s.w, 'a', { type: 'placeMarker', params: { markerType: 'cover', x: 1000, y: 1000, assignees: ['a'] } });
      s.assign('a', 'c'); return eq(s.w.markers[0].assignees.join('+'), 'a+c'); });
    t('it has no position, and none can be given to it', () => { const s = setup(); s.order(); const m = s.w.markers[0];
      const r = S.actions.set(s.w, 'a', { type: 'modifyMarker', params: { markerId: m.id, x: 5, y: 5 } }); S.step(s.w);
      return eq([r.ok, m.pos].join(), 'false,'); });
    t('allies read it at any distance; enemies cannot read or change it', () => { const s = setup(); s.order(); const M = STS.mind;
      const n = c => M.knownMarkers(s.w, c, 100).length + M.distantMarkers(s.w, c, 100).length;
      return eq([n(s.a), n(s.c), n(s.e), !!M.editableMarker(s.w, s.e, s.w.markers[0].id)].join(), '1,1,0,false'); });
    t('placing it ends no marker task and does not count as the last marking', () => { const s = setup();
      s.a.mind.tasks.marker = [{ uid: 999, component: 'marker', started: false, deadlineTick: 1e9, cancelWhen: [], payload: { kind: 'marker' } }];
      s.order(); return eq([s.a.mind.tasks.marker.length, s.a.mind.lastMarkAt].join(), '1,'); });
    t('the command table places a team, then offers to assign another ally to it', () => { const s = setup();
      S.chooseTarget(s.w, 'a', 'b', 'teamMarker', 'placeTeamMarker', null, true);
      const slot = 'assign:' + s.w.markers[0].id, cell = on => S.targetMenu(s.w, 'a', on, true).cells[slot].assignMarker.available;
      const offered = [cell('c'), cell('b'), cell('e')].join();
      const r = S.chooseTarget(s.w, 'a', 'c', slot, 'assignMarker', null, true);
      return eq([offered, r.ok, teams(s.w)].join(), 'true,false,false,true,Team 1:a+b+c'); });
  });

  groups.push(({ g, t, eq, ED }) => {
    g('ED Keep distance');
    const S = STS.sim, rule = () => STS.data.rules.keepDistance;
    const setup = (tx = 1600, over) => {
      const w = ED.world([{ id: 'me', team: 0, x: 1000, y: 1000 }, Object.assign({ id: 'e', team: 1, x: tx, y: 1000 }, over)], { autonomy: false });
      const me = w.byId.get('me'), e = w.byId.get('e');
      const order = distance => S.actions.set(w, 'me', { type: 'keepDistance', params: { targetId: 'e', distance } });
      const run = seconds => { for (let n = Math.round(seconds / w.dt); n > 0; n--) S.step(w); };
      const gap = () => Math.hypot(e.x - me.x, e.y - me.y);
      return { w, me, e, order, run, gap };
    };
    const near = (v, want, tol = 1) => Math.abs(v - want) <= tol;

    t('closes in along the straight line, stops at the distance, and the order stays', () => { const s = setup(); s.order(200); s.run(90);
      return eq([near(s.gap(), 200), near(s.me.x, 1400), !s.me.dest, s.me.actions[0].type, s.me.actions[0].state].join(), 'true,true,true,keepDistance,waiting'); });
    t('backs off when too close', () => { const s = setup(1100); s.order(300); s.run(120); return near(s.gap(), 300) || s.gap(); });
    t('an ally can be the target', () => { const s = setup(1600, { team: 0 }); s.order(200); s.run(90); return near(s.gap(), 200) || s.gap(); });
    t('a new point closer than minMove is not taken', () => { const s = setup(); s.order(600 - rule().minMove / 2); s.run(10);
      return eq([s.me.x, !s.me.dest].join(), '1000,true'); });
    t('a stopped craft follows a moved target at the next check, not before', () => { const s = setup(1100);
      s.order(100); s.run(rule().interval / 3); s.e.x = 1600;
      s.run(rule().interval / 3); const early = !s.me.dest;
      s.run(rule().interval / 2); return eq([early, !!s.me.dest].join(), 'true,true'); });
    t('under way, a moving target gets a new point at the next check', () => { const s = setup(2600); s.order(200); s.run(1);
      s.e.y = 1600; const old = s.me.dest.y; s.run(rule().interval);
      return eq([!!s.me.dest, s.me.dest.y > old + rule().minMove].join(), 'true,true'); });
    t('a target that comes closer in mid-flight stops the craft at the distance', () => { const s = setup(2600); s.order(200); s.run(20);
      s.e.x = s.me.x + 500; const x = s.e.x; s.run(60); return near(s.gap(), 200, 3) || [s.gap(), x]; });
    t('a point off the map is swapped for the nearest one on the circle and on the map', () => { const s = setup(50);
      s.me.x = 20; s.order(300); const p = s.me.dest;
      return eq([!!p, p.x >= 0 && p.y >= 0, near(Math.hypot(p.x - s.e.x, p.y - s.e.y), 300, 1e-6)].join(), 'true,true,true'); });
    t('the target destroyed ends the order and stops the craft', () => { const s = setup(); s.order(200); s.run(20);
      S.setCondition(s.w, 'e', 'destroyed'); s.run(30); return eq([s.me.actions.length, !s.me.dest, s.me.speed].join(), '0,true,0'); });
    t('a new distance takes effect at once', () => { const s = setup(); s.order(200); s.run(1); s.order(400);
      return near(s.me.dest.x, 1200) || JSON.stringify(s.me.dest); });
    t('refused: no distance, itself, an unknown target', () => { const s = setup();
      const r = [s.order(0), s.order(NaN), S.actions.set(s.w, 'me', { type: 'keepDistance', params: { targetId: 'me', distance: 100 } }),
        S.actions.set(s.w, 'me', { type: 'keepDistance', params: { targetId: 'zz', distance: 100 } })];
      return eq([r.some(x => x.ok), s.me.actions.length].join(), 'false,0'); });
    t('the command table orders it from the Hull cell, and the list shows it', () => { const s = setup();
      const r = S.chooseTarget(s.w, 'me', 'e', 'move', 'keepDistance', 250, true), row = S.describeActions(s.w, s.me, true)[0];
      return eq([r.ok, s.me.actions[0].params.distance, row.target, row.type.includes('250')].join(), 'true,250,e,true'); });
    t('a hull task orders it with its distance', () => { const s = setup(); STS.mind.initCraft(s.w, s.me);
      STS.mind.placeTask(s.w, s.me, { id: 'keep', deadline: 30, action: { type: 'keepDistance' } }, 'hull', { kind: 'keepDistance', targetId: 'e', distance: 200 });
      const a = s.me.actions[0];
      return eq([a && a.type, a && a.params.distance, a && a.owner != null].join(), 'keepDistance,200,true'); });
  });

  groups.push(({ g, t, eq, ED }) => {
    g('ED S44g command table on a target ship');
    const S = STS.sim;
    const setup = over => {
      const w = ED.world([{ id: 'me', team: 0, x: 1000, y: 1000, eq: ['c1_cannon', 'c1_cannon', 'energy_converter'] },
        { id: 'f', team: 0, x: 1000, y: 1300 }, Object.assign({ id: 'e', team: 1, x: 1400, y: 1000 }, over)], { autonomy: false });
      const me = w.byId.get('me'), e = w.byId.get('e');
      const guns = me.weapons.map(x => 'weapon:' + x.id), conv = 'converter:' + me.converters[0].id;
      const menu = (on = 'e') => S.targetMenu(w, 'me', on, true);
      const pick = (slot, type, value, on = 'e') => S.chooseTarget(w, 'me', on, slot, type, value, true);
      return { w, me, e, guns, conv, menu, pick };
    };
    const types = m => m.columns.map(c => c.type).join();
    const applies = (m, slot) => m.columns.filter(c => m.cells[slot][c.type]).map(c => c.type);

    t('columns are Keep distance, Team marker, the shoot actions, then the transfers, in the fixed order', () => { const s = setup();
      return eq(types(s.menu()), 'keepDistance,placeTeamMarker,shoot,shootAtDistance,shootAtHitChance,shootTimes,shootUntilHits,transfer,transferAmount'); });
    t('one row for the hull, one for the marker, then one per weapon and converter', () => { const s = setup();
      return eq(s.menu().rows.map(r => r.slot).join(), ['move', 'teamMarker', ...s.guns, s.conv].join()); });
    t('a cell that does not apply is empty', () => { const s = setup(), m = s.menu();
      return eq([applies(m, s.guns[1]).join(), applies(m, s.conv).join()].join('|'),
        'shoot,shootAtDistance,shootAtHitChance,shootTimes,shootUntilHits|transfer,transferAmount'); });
    t('a switched-off part is disabled with its reason, and cannot be chosen', () => { const s = setup();
      s.me.partsOff.push(s.me.weapons[0].id);
      const c = s.menu().cells[s.guns[0]].shoot, r = s.pick(s.guns[0], 'shoot');
      return eq([c.available, !!c.reason, s.menu().cells[s.guns[1]].shoot.available, r.ok, r.reason === c.reason, s.me.actions.length].join(), 'false,true,true,false,true,0'); });
    t('a Damaged craft has every engine, weapon and converter cell disabled with a reason', () => { const s = setup(); s.me.systems.weapons = false; s.me.systems.engines = false; s.me.condition = 'damaged';
      const all = Object.entries(s.menu().cells).filter(([slot]) => slot !== 'teamMarker').flatMap(([, row]) => Object.values(row));
      return eq([all.length > 0, all.every(c => !c.available && !!c.reason)].join(), 'true,true'); });
    t('ally and enemy get the same columns, rows and cells', () => { const s = setup(), a = s.menu('f'), b = s.menu('e');
      const shape = m => JSON.stringify([m.columns, m.rows, m.rows.map(r => applies(m, r.slot))]);
      return eq([shape(a) === shape(b), s.pick(s.guns[0], 'shoot', null, 'f').ok].join(), 'true,true'); });
    t('info: hit chance and distance for shooting; distance, range and target energy for transfer', () => { const s = setup();
      s.e.energy = s.e.energyMax / 4;
      const m = s.menu(), gun = m.cells[s.guns[0]].shoot.info, give = m.cells[s.conv].transfer.info;
      const odds = S.shotOdds(s.w, s.me, s.me.weapons[0], s.e);
      return eq([gun.distance, gun.chance === odds.chance, gun.inRange === odds.inRange, give.distance, give.range, give.energy].join(),
        [400, true, true, 400, STS.data.devices[s.me.converters[0].type].range, 25].join()); });
    t('number defaults: current distance and chance, once, one hit, the missing energy', () => { const s = setup({ x: 1400.4 });
      s.e.energy = s.e.energyMax - 30;
      const m = s.menu(), v = type => m.cells[s.guns[0]][type].value, chance = m.cells[s.guns[0]].shootAtHitChance.info.chance;
      return eq([v('shootAtDistance'), v('shootAtHitChance'), v('shootTimes'), v('shootUntilHits'), m.cells[s.conv].transferAmount.value].join(),
        [401, Math.floor(chance), 1, 1, 30].join()); });
    t('choosing a cell orders that component only, as a manual action', () => { const s = setup();
      const r = s.pick(s.guns[1], 'shootTimes', 3), a = s.me.actions;
      return eq([r.ok, a.length, a[0].slot, a[0].type, a[0].params.targetId, a[0].params.times, a[0].owner, s.me.weapons[0].target].join(),
        [true, 1, s.guns[1], 'shootTimes', 'e', 3, '', ''].join()); });
    t('choosing on the converter creates a transfer of the typed amount', () => { const s = setup(); s.e.energy = 0;
      const r = s.pick(s.conv, 'transferAmount', 25), a = s.me.actions[0];
      return eq([r.ok, a.slot, a.params.amount, a.params.targetId].join(), [true, s.conv, 25, 'e'].join()); });
    t('a bad number, or a cell that does not apply, is refused and changes nothing', () => { const s = setup();
      const bad = [s.pick(s.guns[0], 'shootTimes', NaN), s.pick(s.guns[0], 'shootAtHitChance', 101), s.pick(s.conv, 'shoot')];
      return eq([bad.map(r => r.ok && 'ok').join(''), bad.every(r => !!r.reason), s.me.actions.length].join(), 'falsefalsefalse,true,0'); });
    t('no table on itself, or when either ship is destroyed', () => { const s = setup();
      const self = s.menu('me'); s.e.condition = 'destroyed'; const gone = s.menu(); s.e.condition = 'intact'; s.me.condition = 'destroyed';
      return eq([self, gone, s.menu()].map(String).join(), 'null,null,null'); });
    t('nothing outside debug mode', () => { const s = setup();
      const r = S.chooseTarget(s.w, 'me', 'e', s.guns[0], 'shoot', null, false);
      return eq([S.targetMenu(s.w, 'me', 'e', false), r.ok, s.me.actions.length].join(), ',false,0'); });
    t('looking changes nothing', () => { const s = setup(); s.w.events.drain();
      const before = S.snapshot(s.w); s.menu(); s.menu('f');
      return eq([S.snapshot(s.w) === before, s.w.events.drain().length, s.me.actions.length].join(), 'true,0,0'); });
  });

  groups.push(({ g, t, eq, ED }) => {
    g('ED S44h menus on empty space and on the own ship');
    const S = STS.sim;
    const setup = () => {
      const w = ED.world([{ id: 'me', team: 0, x: 1000, y: 1000, eq: ['c1_cannon', 'energy_converter'], cfg: { role: 'scout' } },
        { id: 'e', team: 1, x: 1400, y: 1000 }], { autonomy: false });
      const me = w.byId.get('me'); STS.mind.initCraft(w, me, 'scout'); w.events.drain();
      const gun = me.weapons[0].id, conv = me.converters[0].id;
      const space = (at = { x: 1200, y: 900 }) => S.spaceMenu(w, 'me', at, true);
      const go = (type, value, at = { x: 1200, y: 900 }) => S.chooseSpace(w, 'me', at, type, value, true);
      const self = () => S.selfMenu(w, 'me', true);
      const flip = (part, type) => S.chooseSelf(w, 'me', part, type, true);
      return { w, me, gun, conv, space, go, self, flip };
    };
    const implemented = () => Object.entries(STS.mind.data().markerTypes).filter(([, m]) => m.implemented && !m.onCraft).map(([id]) => id).join();

    t('empty space: one row, three columns; jump is disabled; only implemented markers', () => { const m = setup().space();
      return eq([m.rows.length, m.columns.map(c => c.type).join(), m.cells.space.move.available, m.cells.space.jump.available,
        /not implemented/.test(m.cells.space.jump.reason), m.columns[2].options.map(o => o.value).join() === implemented()].join('|'),
        '1|move,jump,placeMarker|true|false|true|true'); });
    t('empty space: a point outside the map is clamped, in the table and in the order', () => { const s = setup(), far = { x: -50, y: s.w.height + 50 };
      const p = s.space(far).point, r = s.go('move', null, far), a = s.me.actions[0];
      return eq([p.x, p.y, r.ok, a.params.x, a.params.y].join(), [0, s.w.height, true, 0, s.w.height].join()); });
    t('move and marker cells create manual actions; jump is refused', () => { const s = setup();
      const mv = s.go('move'), a = s.me.actions[0], before = s.w.events.drain().length;
      const jump = s.go('jump'), mark = s.go('placeMarker', 'cover');
      const set = s.w.events.drain().find(e => e.type === 'ActionSet' && e.actionType === 'placeMarker');
      return eq([mv.ok, a.type, a.owner, a.params.x, a.params.y, before > 0, jump.ok, mark.ok, !!set, s.me.actions.length].join(),
        [true, 'move', '', 1200, 900, true, false, true, true, 1].join()); });
    t('a move ends the hull tasks, running and queued', () => { const s = setup();
      for (let i = 0; i < 2; i++) STS.mind.placeTask(s.w, s.me, { id: 't', deadline: 60, cancelWhen: [] }, 'hull', { kind: 'move', point: [2000, 1000 + i] });
      const had = s.me.mind.tasks.hull.length; s.go('move');
      return eq([had > 0, (s.me.mind.tasks.hull || []).length, s.me.actions.length, s.me.actions[0].owner].join(), 'true,0,1,'); });
    t('own ship: one row per switchable part, with state and upkeep', () => { const s = setup(), m = s.self();
      return eq([m.rows.filter(r => r.slot !== 'hull').map(r => r.slot).join() === S.powerParts(s.me).map(p => p.id).join(), m.columns.map(c => c.type).join(';'),
        m.cells[s.gun].switchOff.available, m.cells[s.gun].switchOn.reason, /^upkeep /.test(m.cells[s.gun].switchOff.lines[1])].join(),
        'true,switchOn;switchOff;switchPreset;explode;bloom,true,already on,true'); });
    t('own ship: a cell switches that part only', () => { const s = setup(), r = s.flip(s.gun, 'switchOff'), a = s.me.actions[0];
      return eq([r.ok, a.type, a.owner, a.params.partIds.join(';'), s.me.power.ids.join(';')].join(), [true, 'switchOff', '', s.gun, s.gun].join()); });
    t('one switch at a time: while it runs every cell is disabled, busy', () => { const s = setup(); s.flip(s.gun, 'switchOff');
      const all = Object.entries(s.self().cells).filter(([k]) => k !== 'hull').map(([, v]) => v).flatMap(row => Object.values(row)), r = s.flip(s.conv, 'switchOff');
      return eq([all.every(c => !c.available && c.reason === 'busy'), r.ok, r.reason, s.me.actions.length].join(), 'true,false,busy,1'); });
    t('debug Explode destroys the craft with an ordinary explosion, even out of a running bloom', () => { const s = setup(); s.flip('hull', 'bloom'); s.w.events.drain();
      const r = s.flip('hull', 'explode'), ev = s.w.events.drain().find(x => x.type === 'CraftExploded');
      return eq([r.ok, s.me.condition, s.me.bloom, ev.kind].join(), [true, 'destroyed', null, 'explosion'].join()); });
    t('debug Bloom starts the countdown once, and needs debug mode', () => { const s = setup(), no = S.chooseSelf(s.w, 'me', 'hull', 'bloom', false), r = s.flip('hull', 'bloom');
      return eq([no.ok, r.ok, s.me.condition, !!s.me.bloom, s.flip('hull', 'bloom').ok].join(), 'false,true,bloom,true,false'); });
    t('no table outside debug mode or for a destroyed craft, and looking changes nothing', () => { const s = setup(); s.w.events.drain();
      const before = S.snapshot(s.w); s.space(); s.self();
      const same = S.snapshot(s.w) === before && !s.w.events.drain().length;
      const off = [S.spaceMenu(s.w, 'me', { x: 1, y: 1 }, false), S.selfMenu(s.w, 'me', false), S.chooseSpace(s.w, 'me', { x: 1, y: 1 }, 'move', null, false).ok];
      s.me.condition = 'destroyed';
      return eq([same, ...off.map(String), String(s.space()), String(s.self())].join(), 'true,null,null,false,null,null'); });
  });

  groups.push(({ g, t, eq }) => {
    g('ED S45 ai roles');
    const D = () => STS.data, A = () => D().deploy.ai, R = () => STS.rules;
    const SEEDS = Array.from({ length: 20 }, (_, i) => i + 1), BUDGET = 2000;
    const fleets = SEEDS.map(s => STS.ai.buildFleet(s, BUDGET));
    const all = fleets.flat(), cost = c => R().validateCraft(c).cost;
    const has = (c, test) => c.equipment.some(id => test(D().equipment[id]));
    const armed = c => has(c, e => e.type === 'weapon'), converter = c => has(c, e => e.kind === 'converter');
    const needs = (c, n) => (STS.mind.data().roles[c.config.role].needs || []).includes(n);
    t('every fleet for 20 seeds validates, with a valid config on every craft', () => fleets.every(f => R().validateFleet(f, BUDGET).ok && f.every(c => STS.fleet.validateConfig(c.config).ok)));
    t('every supply craft has a converter', () => all.some(c => needs(c, 'converter')) && all.every(c => !needs(c, 'converter') || converter(c)));
    t('every fleet has an armed craft', () => fleets.every(f => f.some(armed)));
    t('a craft whose role needs a weapon has one', () => all.every(c => !needs(c, 'weapon') || armed(c)));
    t('several roles appear, all from the weights (never idle or Combat: Advanced)', () => { const ids = new Set(all.map(c => c.config.role));
      return (ids.size > 3 && [...ids].every(id => A().roleWeights[id] > 0) && !ids.has('idle') && !ids.has('combatAdvanced')) || [...ids].join(); });
    t('only the leader and the extra share leave the rest role (plus craft that took the lead later)', () => fleets.every(f => {
      const other = f.filter(c => c.config.role !== A().restRole).length;
      return other <= 2 + Math.round(f.length * A().extraRoleShare) || other + ' of ' + f.length; }));
    t('authority follows cost: cheapest 1, most expensive 3, in proportion, in steps of 0.05', () => fleets.every(f => {
      const lo = Math.min(...f.map(cost)), hi = Math.max(...f.map(cost));
      return f.every(c => Math.abs(c.config.authority - (hi === lo ? 3 : 1 + 2 * (cost(c) - lo) / (hi - lo))) <= 0.025 + 1e-9); }));
    t('a fleet of one has authority 3', () => eq(STS.ai.buildFleet(1, 200).map(c => c.config.authority).join(), '3'));
    t('default role constants', () => all.every(c => c.config.roleConst === undefined));
    t('deterministic', () => SEEDS.every(s => JSON.stringify(STS.ai.buildFleet(s, BUDGET)) === JSON.stringify(fleets[s - 1])));
    t('a generator takes reactors into its free interior slots', () => { const eqs = STS.ai.loadout(STS.mapdef.rng(1), 'bastion', 400, 'supplyGenerator');
      return (D().equipment[eqs[0]].kind === 'converter' && eqs.filter(id => D().equipment[id].generation > 0).length > 1) || eqs.join(); });
    t('parseFleet takes role=<id> and refuses an unknown one', () => { const ok = STS.runner.parseFleet('2 raptor energy_converter role=supplyDelivery');
      return eq([ok.ok, ok.ok && ok.roster.map(c => c.config.role).join(';'), STS.runner.parseFleet('firefly role=nothing').ok].join(), 'true,supplyDelivery;supplyDelivery,false'); });
    t('headless battles of AI fleets finish without errors for 5 seeds', () => [1, 2, 3, 4, 5].every(s => {
      const b = STS.runner.makeBattle('open_space', 1000, [STS.ai.buildFleet(s, 1000), STS.ai.buildFleet(s + 100, 1000)], s);
      return !!STS.runner.runBattle(b, s, { maxSeconds: 600 }).reason; }));
  });

  groups.push(({ g, t, eq, ED }) => {
    g('ED S46 describe');
    const M = () => STS.mind;
    const line = (value, over) => Object.assign({ id: 'f', label: 'F', value, why: { key: 'g:x/factors/f' } }, over);
    const hand = () => ({ time: 75, winnerGoalId: 'b', goals: [{ id: 'a', total: 1, eligible: true, lines: [line(1)] }, { id: 'b', total: 5, eligible: true, lines: [line(5)] }],
      tasks: [{ id: 'no', goalId: 'b', groupId: 'G1', base: -2, score: -2, status: 'rejected', reason: 'task score too low', lines: [] },
        { id: 'yes', goalId: 'b', groupId: null, base: 3, score: 3, status: 'placed', reason: '', lines: [] }] });
    t('headline has the time, goal and placed task', () => /^1:15 b .* yes$/.test(M().describeTrace(hand()).headline));
    t('goals sorted by score, winner marked', () => eq(M().describeTrace(hand()).goals.map(x => x.id + x.winner).join(), 'btrue,afalse'));
    t('placed task first, rejected one listed with its reason, keyed task|item', () => eq(M().describeTrace(hand()).tasks.map(x => [x.key, x.reason].join(':')).join(), 'yes|:,no|G1:task score too low'));
    t('no trace and no eligible goal both describe', () => eq([M().describeTrace(null).goals.length, M().describeTrace(Object.assign(hand(), { winnerGoalId: null })).tasks.length].join(), '0,0'));
    t('a factor gives its label, signed value and constant key', () => eq(Object.values(M().explainFactor(line(2, { objectId: 'e' }))).join(), 'F \u00b7 e,+2.00,g:x/factors/f'));
    t('impulse names its constant', () => eq(M().explainFactor({ id: 'impulse', label: 'I', value: 0, why: { kind: 'impulse' } }).key, 'c:impulsive'));
    t('queue text lists the running task first', () => { const out = M().describeQueues({ mind: { tasks: { hull: [{ taskId: 'one' }, { taskId: 'two' }], power: [] } } });
      return eq(out.join(), 'Hull: one, then two'); });
    t('a role change between decisions is reported', () => { const r = M().describeRole({ mind: { role: 'idle', recharging: false, traces: [{ role: 'scout', time: 0 }, { role: 'idle', time: 15 }] } });
      return /0:15/.test(r.changed) || String(r.changed); });
    t('describing does not change the trace', () => { const tr = hand(), before = JSON.stringify(tr); M().describeTrace(tr); return eq(JSON.stringify(tr), before); });
    t('a real Scout battle describes and stays unchanged', () => { const w = ED.world([{ id: 'me', team: 0, x: 1000, y: 1000 }, { id: 'e', team: 1, x: 1500, y: 1000 }]);
      ED.run(w, 20); const c = w.byId.get('me'), before = STS.sim.snapshot(w) + JSON.stringify(c.mind);
      const v = M().describeTrace(c.mind.traces[c.mind.traces.length - 1]); M().describeRole(c); M().describeQueues(c); M().describeMarkers(w, c);
      return eq([v.goals.length > 0, STS.sim.snapshot(w) + JSON.stringify(c.mind) === before].join(), 'true,true'); });
  });

  groups.push(({ g, t, eq, ED }) => {
    g('ED S47 overlays');
    const FX = () => STS.view.fxMath;
    const pair = () => ED.world([{ id: 'a', team: 0, x: 500, y: 500, eq: ['energy_converter'] }, { id: 'b', team: 0, x: 600, y: 500 }, { id: 'e', team: 1, x: 3000, y: 500 }], { autonomy: false });
    t('a circle is a closed polyline with every point at its radius', () => { const p = FX().circlePoints(100, 50, 30, 12), last = p[p.length - 1];
      return (p.length === 13 && last.x === p[0].x && last.y === p[0].y && p.every(q => Math.abs(Math.hypot(q.x - 100, q.y - 50) - 30) < 1e-9)) || JSON.stringify(p); });
    t('a line keeps its two ends', () => { const p = FX().linePoints({ x: 0, y: 0 }, { x: 40, y: 80 }, 4); return eq(JSON.stringify([p.length, p[0], p[2], p[4]]), '[5,{"x":0,"y":0},{"x":20,"y":40},{"x":40,"y":80}]'); });
    t('a ring label goes above the highest point in view and stays inside it', () => { const at = pts => JSON.stringify(FX().labelSpot(pts, 800, 600, 40));
      return eq([at([{ x: 300, y: 200 }, { x: 320, y: 100 }, null, { x: 400, y: -50 }]), at([{ x: 5, y: 2 }]), at([null, { x: 900, y: 10 }])].join(' '), '{"x":320,"y":96} {"x":40,"y":14} null'); });
    t('the marker list is one team\u2019s, or every team\u2019s for a spectator; expired ones are left out', () => { const w = ED.world([{ id: 'a', team: 0, x: 500, y: 500 }, { id: 'e', team: 1, x: 3000, y: 500 }]), M = STS.mind;
      M.addMarker(w, w.byId.get('a'), 'scoutedSafe', [100, 200], { range: 50, lifetime: 20 }); M.addMarker(w, w.byId.get('e'), 'scoutedSafe', [900, 200], { lifetime: 5 });
      const own = FX().overlayMarkers(w, 0), all = FX().overlayMarkers(w, null).length; w.tick += Math.round(6 / w.dt);
      return eq([own.length, own[0].x, own[0].y, own[0].range, own[0].secondsLeft, all, FX().overlayMarkers(w, null).length].join(), '1,100,200,50,20,2,1'); });
    t('a beam is listed while aiming (not solid) and while transferring (solid)', () => { const w = pair(), list = () => JSON.stringify(FX().overlayBeams(w)), idle = list();
      w.byId.get('b').energy = 1; STS.sim.assignAllyTarget(w, 'a', 0, 'b'); const aiming = list(); ED.run(w, STS.data.devices.energy_converter.aimTime + 0.5);
      return eq([idle, aiming, list()].join(' '), '[] [{"from":"a","to":"b","solid":false}] [{"from":"a","to":"b","solid":true}]'); });
    t('no beam from an offline craft or a halted converter', () => { const w = pair(), a = w.byId.get('a'); w.byId.get('b').energy = 1; STS.sim.assignAllyTarget(w, 'a', 0, 'b');
      a.offlineUntil = w.tick + 100; const off = FX().overlayBeams(w).length; a.offlineUntil = 0; a.converters[0].state = 'halted';
      return eq([off, FX().overlayBeams(w).length].join(), '0,0'); });
  });

  groups.push(({ g, t, eq, ED }) => {
    g('ED S46a map evaluation');
    const M = () => STS.mind;
    const item = (id, score, pos) => ({ id, score, pos, lines: [] });
    const task = (key, kind, bestId, items) => ({ id: key.split(':')[0], key, groupId: key.split(':')[1] || null, plan: { kind, bestId, items } });
    const hand = () => ({ pos: [10, 20], radius: 300, refTarget: { id: 'e', pos: [500, 20] }, tasks: [
      task('go', 'points', 'P2', [item('P1', 1, [1, 1]), item('P2', 2, [2, 2])]),
      task('shoot:G1', 'candidates', 'e', [item('e', 5, [500, 20])]),
      task('power', 'parts', 'x', [{ id: 'x', score: 1, lines: [] }]),
      { id: 'none', key: 'none', groupId: null, plan: null }] });
    t('points and candidates are listed, keyed task|item', () => eq(M().mapItems(hand()).items.map(i => i.key + ':' + i.kind).join(), 'go|P1:points,go|P2:points,shoot:G1|e:candidates'));
    t('an item carries its task, group, position and score', () => { const i = M().mapItems(hand()).items[2];
      return eq(JSON.stringify([i.taskId, i.groupId, i.id, i.pos, i.score]), '["shoot","G1","e",[500,20],5]'); });
    t('the best item of each plan is flagged', () => eq(M().mapItems(hand()).items.map(i => i.best).join(), 'false,true,true'));
    t('the place, radius and reference target of the decision are given', () => { const v = M().mapItems(hand()); return eq(JSON.stringify([v.at, v.radius, v.refTarget.id]), '[[10,20],300,"e"]'); });
    t('parts and items without a position are left out', () => eq(M().mapItems({ pos: [0, 0], radius: 1, tasks: [task('a', 'points', null, [{ id: 'P1', score: 0, lines: [] }])] }).items.length, 0));
    t('a historical decision shows no enemy positions', () => { const v = M().mapItems(hand(), { historical: true });
      return eq([v.items.map(i => i.kind).join('+'), v.refTarget].join(), 'points+points,'); });
    t('the trace is not changed, also through the result', () => { const tr = hand(), before = JSON.stringify(tr), v = M().mapItems(tr);
      v.at[0] = v.items[0].pos[0] = v.refTarget.pos[0] = -1; return eq(JSON.stringify(tr), before); });
    t('no decision gives an empty view', () => eq(M().mapItems(null).items.length, 0));
    t('a real Scout decision yields a map point for every sample', () => { const w = ED.world([{ id: 'me', team: 0, x: 1000, y: 1000 }, { id: 'e', team: 1, x: 3000, y: 1000 }]);
      ED.run(w, 20); const tr = w.byId.get('me').mind.traces.slice(-1)[0];
      const sampled = tr.tasks.filter(x => x.plan && x.plan.kind === 'points').reduce((n, x) => n + x.plan.items.length, 0);
      const got = M().mapItems(tr).items.filter(i => i.kind === 'points').length;
      return (sampled > 0 && got === sampled) || JSON.stringify([sampled, got]); });
  });

  groups.push(({ g, t, eq }) => {
    g('ED S46a border near craft and camera');
    const near = { craft: 100, camera: 250 }, far = { x: 500, y: 500, height: 5000 };
    const run = (crafts, camera) => STS.view.fxMath.nearEdges(1000, 800, crafts, camera || far, near).map(Number).join('');
    t('no line when nothing is near', () => eq(run([{ x: 500, y: 400 }]), '0000'));
    t('a craft brings up only the line it is near, at the limit too', () => eq([run([{ x: 500, y: 100 }]), run([{ x: 901, y: 400 }]), run([{ x: 500, y: 699 }])].join(), '1000,0100,0000'));
    t('a craft in a corner brings up both lines', () => eq(run([{ x: 20, y: 780 }]), '0011'));
    t('a craft outside the map counts from the end of the line', () => eq(run([{ x: -200, y: -200 }]), '0000'));
    t('camera height counts in its distance', () => eq([run([], { x: 500, y: 150, height: 200 }), run([], { x: 500, y: 150, height: 201 })].join(), '1000,0000'));
  });

  groups.push(({ g, t, eq, ED }) => {
    g('ED S46b explanations');
    const M = () => STS.mind;
    const line = (value, why) => ({ id: 'f', label: 'F', value, why: why || { kind: 'impulse', range: 1 } });
    const item = (id, score, pos, lines) => ({ id, score, pos, lines: lines || [line(score)] });
    const task = (key, kind, bestId, items, excluded) => ({ id: key.split(':')[0], key, groupId: key.split(':')[1] || null, goalId: 'g', score: 1, status: 'placed', reason: '',
      lines: [line(1)], plan: { kind, bestId, items, excluded } });
    const hand = () => ({ tick: 5, time: 0.5, winnerGoalId: 'g', goals: [{ id: 'g', total: 2, lines: [line(2)] }], tasks: [
      task('go', 'points', 'P3', [item('P1', 1, [1, 1]), item('P2', 4, [2, 2]), item('P3', 4, [3, 3]), item('P4', 1, [4, 4])]),
      task('shoot:G1', 'candidates', 'e', [item('e', 5, [500, 20]), item('f', 1, [9, 9])], ['x']),
      task('shoot:G2', 'candidates', 'f', [item('e', 3, [500, 20])]),
      task('power', 'parts', 'm', [{ id: 'm', score: 2, lines: [line(2)] }])] });
    t('ranked is best first; a tie puts the chosen item first, else keeps the plan order', () => eq(M().ranked(hand(), 'go').items.map(i => i.id).join(), 'P3,P2,P1,P4'));
    t('ranked lists what was excluded and keys items task|item', () => { const r = M().ranked(hand(), 'shoot:G1');
      return eq(JSON.stringify([r.excluded, r.items[0].key]), '[["x"],"shoot:G1|e"]'); });
    t('a part has no position, an unknown task has no items', () => eq([M().ranked(hand(), 'power').items[0].pos, M().ranked(hand(), 'none').items.length].join(), ',0'));
    t('two weapon groups that scored one target are merged', () => { const d = M().pointDetails(hand(), 'shoot:G2|e');
      return eq(d.entries.map(e => e.groupId + ':' + e.score).join(), 'G1:5,G2:3'); });
    t('a point lists only what scored that spot, with the task and the winning goal', () => { const d = M().pointDetails(hand(), 'go|P2');
      return eq([d.entries.length, d.entries[0].task.status, d.goal.total].join(), '1,placed,2'); });
    t('no details for an unknown item, a part or no decision', () => eq([M().pointDetails(hand(), 'go|P9'), M().pointDetails(hand(), 'power|m'), M().pointDetails(null, 'go|P1')].join(), ',,'));
    // one line of every kind the evaluator knows, made by the evaluator itself from the sample data below
    const pts = [[0, 10], [100, 30], [200, 0]];
    t('a rule is given for every factor kind, and for impulse, cap, fixed and weights', () => {
      const why = { input: 'craft.odds', query: 'enemies', points: pts, x: 50, from: 'the craft', rule: 2, who: 'e', totals: [{ id: 'e', total: 1 }], scale: 1, raw: 200, limit: 100, range: 3 };
      const kinds = Object.keys(M().factorKinds).concat('cap', 'impulse', 'fixed');
      const bad = kinds.filter(kind => { const x = M().explain(line(1, Object.assign({ kind, weight: 2 }, why))); return x.unknown || !x.rule || !x.here || !/weight.*2\.$/.test(x.rule); });
      return bad.length ? bad.join() : true; });
    t('an unknown kind says so', () => !!M().explain(line(1, { kind: 'nope' })).unknown);
    t('the curve value is the value of STS.mind.curve, below, between and beyond the points', () => [-5, 50, 150, 999].every(x => {
      const c = M().explain(line(0, { kind: 'curveOf', input: 'craft.odds', points: pts, x })).curve;
      return c.y === M().curve(pts, x) && c.x === x && c.points.length === 3; }));
    t('a factor without a value to read has no curve', () => !M().explain(line(0, { kind: 'curveOf', input: 'craft.odds', points: pts, x: null })).curve);
    t('real decisions: totals are the sum of the lines, every line is explained, nothing changes', () => {
      const roles = Object.keys(RADIUS), bad = [];
      const w = ED.world(roles.map((role, i) => ({ id: role, team: 0, x: 800 + 90 * i, y: 1000, role, eq: ['c1_cannon', 'c2_small_cannon', 'energy_converter'] }))
        .concat(roles.map((role, i) => ({ id: 'e' + i, team: 1, x: 1700 + 90 * i, y: 1100, role, eq: ['c1_cannon'] }))));
      let lines = 0;
      const near = (a, b) => Math.abs(a - b) < 1e-6;
      for (let step = 0; step < 6; step++) {
        ED.run(w, 15);
        const before = STS.sim.snapshot(w) + JSON.stringify(w.crafts.map(c => c.mind.traces));
        for (const c of w.crafts) {
          const tr = c.mind.traces[c.mind.traces.length - 1];
          if (!tr) continue;
          const check = (rows, total, where) => { if (!near(rows.reduce((s, r) => s + r.line.value, 0), total)) bad.push('sum ' + where);
            for (const r of rows) { lines++; const x = M().explain(r.line); if (x.unknown) bad.push('kind ' + r.line.why.kind + ' ' + where); } };
          for (const t of tr.tasks) for (const it of M().ranked(tr, t.key).items) {
            check(it.lines, it.score, it.key);
            const d = it.pos && M().pointDetails(tr, it.key);
            if (d) for (const e of d.entries) { check(e.lines, e.total, e.key); check(e.task.lines, e.task.score, e.key + ' task'); }
          }
          for (const goal of tr.goals) check(goal.lines.map(l => ({ line: l })), goal.total, goal.id);
        }
        if (STS.sim.snapshot(w) + JSON.stringify(w.crafts.map(c => c.mind.traces)) !== before) bad.push('changed');
      }
      return (lines > 500 && !bad.length) || lines + ' ' + bad.slice(0, 5).join('; '); });
  });

  groups.push(({ g, t, eq, ED }) => {
    g('ED S46c history');
    const M = () => STS.mind;
    const trace = tick => ({ tick, time: tick / 10, winnerGoalId: null, goals: [], tasks: [], pos: [0, 0], radius: 1 });
    const hand = (ticks, ended) => ({ mind: { traces: ticks.map(trace), ended: ended.map(([tick, reason]) => ({ tick, taskId: 'x', component: 'hull', reason })) } });
    const order = craft => M().historyRows(craft, { dt: 0.1 }).map(r => r.tick + (r.record ? r.record.reason[0] : 'D')).join();
    t('rows are newest first, with decisions and task endings', () => eq(order(hand([10, 30], [[20, 'deadline'], [40, 'completed']])), '40c,30D,20d,10D'));
    t('within a tick a replaced task is above the decision, another ending below it', () => eq(order(hand([10], [[10, 'deadline'], [10, 'replaced']])), '10r,10D,10d'));
    t('a decision row carries its own trace', () => { const c = hand([1, 2], []); return M().historyRows(c, { dt: 0.1 })[0].trace === c.mind.traces[1]; });
    const craft = () => ({ condition: 'intact', systems: { engines: true, weapons: true, shield: true }, offlineUntil: 0, thinkCycle: 10, think: { nextTick: 75 }, mind: {} });
    t('the countdown gives the seconds and the part of the cycle left', () => { const n = M().nextThink(craft(), { tick: 50, dt: 0.1 });
      return eq([n.seconds, n.fraction].join(), '2.5,0.25'); });
    t('destroyed, disabled and offline craft give the reason', () => { const world = { tick: 50, dt: 0.1 }, why = change => M().nextThink(Object.assign(craft(), change), world).reason;
      return eq([why({ condition: 'destroyed' }), why({ systems: {} }), why({ offlineUntil: 60 }), why({ think: undefined })].join(), 'destroyed,disabled,offline,not scheduled'); });
    t('a damaged craft still counts down', () => M().nextThink(Object.assign(craft(), { condition: 'damaged', systems: { shield: true } }), { tick: 50, dt: 0.1 }).seconds > 0);
    t('a chosen trace is held through newer ones until the craft drops it', () => { const c = hand([1], []), first = c.mind.traces[0];
      c.mind.traces.push(trace(2)); const held = M().heldTrace(c, first); c.mind.traces.shift();
      return held === first && M().heldTrace(c, first) === null; });
    t('a historical ranked list keeps point positions and leaves out enemy ones', () => {
      const of = kind => ({ winnerGoalId: 'g', tasks: [{ key: 'a', goalId: 'g', plan: { kind, items: [{ id: 'i', score: 1, pos: [3, 4], lines: [] }] } }] });
      const pos = kind => M().ranked(of(kind), 'a', { historical: true }).items[0].pos;
      return eq(JSON.stringify([pos('points'), pos('candidates')]), '[[3,4],null]'); });
    // a real battle: craft think by themselves
    const specs = [{ id: 'p1-a', team: 0, x: 900, y: 500 }, { id: 'p1-b', team: 0, x: 900, y: 900 }, { id: 'p2-a', team: 1, x: 1500, y: 600 }, { id: 'p2-b', team: 1, x: 1500, y: 1000 }];
    const run = look => { const world = ED.world(specs, { seed: 7 });
      for (let i = 0; i < 1500; i++) { STS.sim.step(world); if (look) look(world); }
      return world; };
    const viewAll = world => { for (const c of world.crafts) { if (!c.mind) continue;
      M().nextThink(c, world);
      for (const r of M().historyRows(c, world)) if (r.trace) { M().decisionSummary(r.trace); M().mapItems(r.trace, { historical: true }); M().describeTrace(r.trace);
        for (const task of r.trace.tasks) M().ranked(r.trace, task.key, { historical: true }); } } };
    t('looking every tick leaves the battle as it is', () => eq(STS.sim.snapshot(run(viewAll)), STS.sim.snapshot(run())));
    t('a real battle records decisions and task endings, no more than are stored', () => {
      const world = run(), limit = M().data().traceLimit, crafts = world.crafts.filter(c => c.mind);
      return crafts.some(c => c.mind.ended.length) && crafts.some(c => c.mind.traces.length) && crafts.every(c => c.mind.ended.length <= limit); });
  });

  groups.push(({ g, t, ED }) => {
    g('ED S48 balance report');
    const R = () => STS.runner;
    const out = () => R().batch({ mapId: 'open_space', budget: 1000, matches: 2, seed: 3, maxSeconds: 240, sides: ['ai', 'ai'] });
    let cached; const get = () => cached || (cached = out());
    const unit = x => Number.isFinite(x) && x >= 0 && x <= 1;
    t('the report has every field for 2 matches', () => { const p = R().report(get().results), h = p.hits;
      return (p.matches === 2 && unit(p.capShare) && unit(p.offlineShare) && unit(p.cycles.wastedShare) && p.cycles.total > 0 && p.simMinutes > 0 &&
        ['damaged', 'disabled', 'destroyed', 'bloom'].every(k => unit(h[k].ofPenetrating) && unit(h[k].ofAll)) && h.reached === h.deflected + h.penetrating &&
        Number.isFinite(p.energyDelivered.total) && Object.keys(p.byHull).length > 0 && Object.keys(p.byRole).length > 0) || JSON.stringify(p); });
    t('every starting craft is counted once by hull and once by role', () => { const rs = get().results, p = R().report(rs), n = rs.reduce((s, r) => s + r.crafts.length, 0);
      const sum = m => Object.values(m).reduce((s, x) => s + x.craft, 0);
      return (sum(p.byHull) === n && sum(p.byRole) === n) || [sum(p.byHull), sum(p.byRole), n].join(); });
    t('no goal and no task add up to the wasted share', () => { const c = R().report(get().results).cycles; return Math.abs(c.noGoalShare + c.noTaskShare - c.wastedShare) < 1e-9; });
    t('a converter transfer is counted for its team', () => {
      const w = ED.world([{ id: 'a', team: 1, x: 500, y: 500, hull: 'raptor', eq: ['energy_converter'] }, { id: 'b', team: 1, x: 540, y: 500 }, { id: 'c', team: 0, x: 1500, y: 500 }]);
      const a = w.byId.get('a'), b = w.byId.get('b'); a.energy = a.energyMax; b.energy = 0;
      STS.sim.assignAllyTarget(w, 'a', 0, 'b'); ED.run(w, 20);
      return ((w.delivered || {})[1] > 0 && !(w.delivered || {})[0]) || JSON.stringify(w.delivered || null); });
    t('a match stopped at the cap is a draw at 25 minutes by default', () => R().DEFAULT_MAX_SECONDS === 1500);
  });

  // ---- ED GROUPS END (append new steps above this line) ----

  groups.push(({ g, t, eq, ED }) => {
    g('ED S44e2 craft stats');
    const M = () => STS.mind, FL = () => STS.fleet;
    const one = cfg => ED.world([{ id: 'a', team: 0, x: 500, y: 500, eq: ['c1_cannon'], cfg }, { id: 'b', team: 1, x: 900, y: 500 }]);
    t('counts must be whole numbers', () => eq(['decisionsPerCycle', 'intelligence'].map(k => FL().validateConfig({ role: 'scout', [k]: 1.5 }).ok).join(), 'false,false'));
    t('a craft thinks once per its own cycle', () => { const w = one({ thinkCycle: 5 }), c = w.byId.get('a');
      const first = c.think.nextTick; w.tick = first; STS.sim.stepThinkClock(w, () => {});
      return eq([first <= 50, c.think.nextTick - first].join(), 'true,50'); });
    const decide = n => { const w = one({ role: 'frontline', decisionsPerCycle: n }), ev = ED.run(w, 15);
      return ED.ofType(ev, 'TaskPlaced').filter(e => e.craftId === 'a'); };
    t('decisions per cycle: one by default, more in a row on request, never the same one twice', () => {
      const few = decide(1), many = decide(3), keys = many.map(e => e.taskId + '|' + e.component);
      return (few.length === 1 && many.length > 1 && many.length <= 3 && new Set(keys).size === keys.length) || JSON.stringify([few, many]); });
    t('the sample count and the radius come from the craft', () => { const c = one({ intelligence: 3, evaluationRadius: 200 }).byId.get('a');
      return eq([c.mind.settings.intelligence, c.mind.settings.evaluationRadius, M().schema('scout').flatMap(x => x.rows).some(r => /^p:(radius|intelligence|defaultTaskDeadline)$/.test(r.key))].join(), '3,200,false'); });
  });

  groups.push(({ g, t, ED }) => {
    g('ED S44e2 intelligence limits sample points');
    // every task that samples, of every role the game has, run through the real planner at a low and a middle intelligence
    t('no task places more sample points than the craft has intelligence', () => {
      const M = STS.mind, L = M.library, bad = [], seen = new Set();
      if (!STS.roleFiles && typeof require === 'function') require('../data/role-files.js');
      if (!STS.roleFiles) return 'the role files are not loaded';
      L.clear(); L.loadBuiltIn(STS.roleFiles);                           // the roles from sts/roles/ too
      const d = M.data();
      for (const [role, goals] of Object.entries(d.roleGoals)) for (const goal of goals) for (const id of d.goals[goal].tasks) {
        const task = d.tasks[id];
        if (task.action.samples === undefined) continue;
        for (const intelligence of [1, 7]) {
          const w = ED.world([{ id: 'a', team: 0, x: 500, y: 500, eq: ['c1_cannon'], cfg: { role, intelligence } }, { id: 'b', team: 1, x: 900, y: 500 }]);
          const craft = w.byId.get('a'), n = M.planSampled(task, Object.assign(M.snapshot(w, craft), { me: craft }), w).items.length;
          seen.add(role);
          if (n > intelligence) bad.push(role + ' ' + id + ': ' + n + ' points at intelligence ' + intelligence);
        }
      }
      const missing = Object.keys(d.roles).filter(r => (d.roleGoals[r] || []).some(x => d.goals[x].tasks.some(k => d.tasks[k].action.samples !== undefined)) && !seen.has(r));
      const ok = seen.has('combatArtillery') && seen.has('combatVanguard') && !missing.length && !bad.length;
      L.clear();                                                         // the other tests run on the shipped data
      return ok || bad.concat(missing).join('; ') || 'the role files were not checked';
    });
  });

  groups.push(({ g, t, eq, ED }) => {
    g('ED S45 danger zones and converter reach');
    const M = () => STS.mind;
    const fireAt = (w, shooter, target) => STS.sim.recordShot(w, shooter, { id: shooter.id + '-w0', type: 'c1_cannon' },
      STS.data.weapons.c1_cannon, target, { chance: 50, dist: 100 });
    // own craft at (2000, 2000); a second one `gap` u to its right
    const setup = (gap, { eq: gear = ['c1_cannon'], team = 0, role = 'scout', shot = true } = {}) => {
      const w = ED.world([{ id: 'me', team: 0, x: 2000, y: 2000, eq: gear }, { id: 'o', team, x: 2000 + gap, y: 2000 }], { autonomy: false });
      for (const c of w.crafts) M().initCraft(w, c, c.id === 'me' ? role : 'scout', { 'c:impulsive': 0 });
      const me = w.byId.get('me'), o = w.byId.get('o');
      const ctx = () => Object.assign(M().snapshot(w, me), { me });
      const reads = id => M().readInput(id, {}, ctx());
      if (shot) fireAt(w, me, o);
      return { w, me, o, ctx, reads, reach: o.hullDef.dangerZone.large + me.radius };
    };
    const avoid = s => { const def = M().defOf(s.me, 't', 'avoidExplosions'); return M().lookup('planners', def.action.type).plan(def, s.ctx(), s.w); };

    t('a craft of either side within its large danger zone puts the craft in a danger zone, and gives something to preserve against', () => {
      const probe = setup(100), near = probe.reach - 1, far = probe.reach + 1;
      const got = [[near, 0], [near, 1], [far, 0]].map(([gap, team]) => { const s = setup(gap, { team }); return s.reads('craft.inDangerZone') + ':' + s.reads('craft.preservationNeeded'); });
      return eq(got.join(), 'true:true,true:true,false:false'); });
    t('without a shot at it a craft has no danger zone', () => { const s = setup(100, { shot: false });
      return eq([s.reads('craft.inDangerZone'), s.reads('craft.preservationNeeded'), avoid(s).vetoed].join(), 'false,false,true'); });
    t('a shot counts for dangerShotSeconds, to the tick', () => { const s = setup(100), ticks = Math.round(M().num(s.me, 'c:dangerShotSeconds') / s.w.dt);
      const at = n => { s.w.tick = n; return s.reads('craft.inDangerZone'); };
      return eq([at(ticks), at(ticks + 1)].join(), 'true,false'); });
    t('a shot at the craft itself gives it no danger zone of its own', () => { const s = setup(100, { shot: false });
      fireAt(s.w, s.o, s.me); return eq(s.reads('craft.inDangerZone'), false); });
    t('a fired shot is remembered on its target, hit or miss, with weapon, stats and chance; one record per weapon', () => {
      const w = ED.world([{ id: 'a', team: 0, x: 500, y: 500, eq: ['c1_cannon'] }, { id: 'b', team: 1, x: 800, y: 500 }], { autonomy: false });
      const a = w.byId.get('a'), b = w.byId.get('b'), def = STS.data.weapons.c1_cannon;
      const chance = STS.sim.shotOdds(w, a, a.weapons[0], b).chance;
      STS.sim.assignTarget(w, 'a', 0, 'b');
      const ev = ED.run(w, 3 * (def.aimTime * 2 + def.cooldown)), fired = ED.ofType(ev, 'ShotFired'), rec = b.status.shots;
      const last = fired.length && fired[fired.length - 1];
      return (fired.length > 0 && rec.length === 1 && rec[0].shooterId === 'a' && rec[0].weaponType === 'c1_cannon' && rec[0].stats.impact === def.impact
        && rec[0].chance === last.chance && chance > 0 && a.status.shots.length === 0) || JSON.stringify([fired.length, rec]); });
    t('a newer shot of the same weapon replaces its record; another weapon adds one', () => { const s = setup(100, { shot: false });
      const shoot = id => STS.sim.recordShot(s.w, s.me, { id, type: 'c1_cannon' }, STS.data.weapons.c1_cannon, s.o, { chance: 50, dist: 100 });
      shoot('me-w0'); shoot('me-w1'); s.w.tick = 7; shoot('me-w0');
      return eq(s.o.status.shots.map(x => x.weaponId + '@' + x.tick).join(), 'me-w1@0,me-w0@7'); });
    t('an escape point scores by its distance from the centre of each zone that holds the craft, and of no other', () => {
      const w = ED.world([{ id: 'me', team: 0, x: 2000, y: 2000 }, { id: 'l', team: 0, x: 1900, y: 2000 }, { id: 'r', team: 1, x: 2100, y: 2000 },
        { id: 'far', team: 1, x: 3500, y: 2000 }, { id: 'calm', team: 1, x: 2000, y: 2100 }], { autonomy: false });
      for (const c of w.crafts) M().initCraft(w, c, 'scout', { 'c:impulsive': 0 });
      const me = w.byId.get('me');
      for (const id of ['l', 'r', 'far']) fireAt(w, me, w.byId.get(id));
      const factors = M().defOf(me, 't', 'avoidExplosions').action.pointFactors;
      const r = M().evaluate(factors, M().pointContext(Object.assign(M().snapshot(w, me), { me }), [2000, 2800]));
      return eq([r.lines.filter(l => l.value).map(l => l.objectId).join('+'), Math.round(r.total * 10) / 10].join(), 'l+r,' + Math.round(2 * Math.hypot(100, 800)) / 10); });
    // a bloom 'gap' u to the right that nobody fired at
    const bloomSetup = (gap, opts) => { const s = setup(gap, Object.assign({ shot: false }, opts));
      STS.sim.setCondition(s.w, 'o', 'bloom', { cause: 'debug' }); return s; };
    const goalLine = (s, goal = 'selfPreserve') => M().evaluate(M().defOf(s.me, 'g', goal).factors, s.ctx()).lines.find(l => l.id === 'bloomImminent').value;
    const taskTotal = s => M().evaluate(M().defOf(s.me, 't', 'avoidExplosions').factors, s.ctx()).total;
    t('a bloom nobody fired at: +120 on Self preserving and on Avoid explosions, countdown and ball alike, until it explodes', () => {
      const s = bloomSetup(100), read = () => [goalLine(s), taskTotal(s), avoid(s).vetoed].join(':');
      const got = [read()]; ED.run(s.w, STS.data.rules.reactorBloom.active + 0.5); got.push(s.o.condition, read());
      ED.run(s.w, STS.data.rules.reactorBloom.fuse); got.push(read());
      return eq(got.join(), '120:120:false,destroyed,120:120:false,0:0:true'); });
    t('a path that leads into a bloom zone counts, one that passes clear does not', () => { const s = bloomSetup(1000);
      const read = dest => { s.me.dest = dest; return [goalLine(s), taskTotal(s), avoid(s).vetoed].join(':'); };
      return eq([read(null), read({ x: 3000, y: 2000 }), read({ x: 2000, y: 3000 })].join(), '0:0:true,120:120:false,0:0:true'); });
    t('the own bloom does not count', () => { const s = setup(1500, { shot: false });
      STS.sim.setCondition(s.w, 'me', 'bloom', { cause: 'debug' }); return eq([goalLine(s), taskTotal(s), avoid(s).vetoed].join(), '0,0,true'); });
    const scorePoint = (s, p) => M().evaluate(M().defOf(s.me, 't', 'avoidExplosions').action.pointFactors, M().pointContext(s.ctx(), p));
    t('distance from a bloom centre weighs 100 times that from an ordinary zone', () => {
      const p = [2000, 2800], value = (s, id) => scorePoint(s, p).lines.filter(l => l.id === id).reduce((n, l) => n + l.value, 0);
      const a = value(setup(100), 'zoneDistance'), b = value(bloomSetup(100), 'bloomDistance');
      return (a > 0 && Math.abs(b - 100 * a) < 1e-6) || JSON.stringify([a, b]); });
    t('a point is penalised for a new zone on the way to it, not for one the craft is already in', () => {
      const out = setup(1000), into = scorePoint(out, [3000, 2000]).total, past = scorePoint(out, [3800, 2000]).total,
        clear = scorePoint(out, [2000, 2800]).total, held = scorePoint(setup(100), [2200, 2000]).lines.filter(l => l.id === 'newZone' && l.value).length;
      return eq([into, past, clear, held].join(), '-200,-200,0,0'); });
    t('the custom roles leave a bloom that only their path leads into, shut-offs or not', () => {
      const L = M().library;
      if (!STS.roleFiles && typeof require === 'function') require('../data/role-files.js');
      L.clear(); L.loadBuiltIn(STS.roleFiles);
      const out = [['combatVanguard', 'vgSelfPreserve'], ['combatArtillery', 'arSelfPreserve']].map(([role, goal]) => {
        const s = bloomSetup(1000, { role }); s.me.dest = { x: 3000, y: 2000 };
        return M().evaluate(M().defOf(s.me, 'g', goal).factors, s.ctx()).total >= 120; });
      L.clear();
      return eq(out.join(), 'true,true'); });
    t('a consumed Reactor Bloom ball still has its danger zone until it explodes', () => { const s = setup(100);
      STS.sim.setCondition(s.w, 'o', 'bloom', { cause: 'debug' }); ED.run(s.w, STS.data.rules.reactorBloom.active + 0.5);
      const before = [s.o.condition, s.reads('craft.inDangerZone')];
      ED.run(s.w, STS.data.rules.reactorBloom.fuse);
      return eq(before.concat(s.reads('craft.inDangerZone')).join(), 'destroyed,true,false'); });
    t('Self preserving: +5 in a danger zone, -25 while recharging in a supply or power draw zone', () => { const s = setup(100);
      const total = () => M().evaluate(M().defOf(s.me, 'g', 'selfPreserve').factors, s.ctx()).total;
      const out = [total()];
      for (const type of ['powerDraw', 'supplyZone', 'supplyArrived']) { s.w.markers.length = 0; M().addMarker(s.w, s.me, type, [s.me.x, s.me.y], { range: 50, lifetime: 100 }); out.push(total()); }
      return eq(out.join(), '5,-20,-20,-20'); });
    t('Avoid explosions scores +40 in a danger zone and -50 below the recharge threshold', () => { const s = setup(100);
      const score = () => M().evaluate(M().defOf(s.me, 't', 'avoidExplosions').factors, s.ctx()).total;
      const full = score(); s.me.energy = 0.1 * s.me.energyMax; return eq([full, score()].join(), '40,-10'); });
    t('Avoid explosions samples intelligence points within cycle x speed and takes the one furthest from the zone centre', () => { const s = setup(100), p = avoid(s);
      const reach = s.me.thinkCycle * s.me.maxSpeed, from = q => Math.hypot(q[0] - s.o.x, q[1] - s.o.y);
      const best = p.items.find(i => i.id === p.bestId);
      return eq([p.items.length === s.me.mind.settings.intelligence, p.items.every(i => Math.hypot(i.pos[0] - s.me.x, i.pos[1] - s.me.y) <= reach + 1e-6),
        p.items.every(i => from(i.pos) <= from(best.pos) + 1e-6), p.payload.kind].join(), 'true,true,true,move'); });
    t('Avoid explosions has nothing to do outside every danger zone', () => eq(avoid(setup(1500)).vetoed, true));
    t('a craft in a danger zone decides to leave it and ends up farther away', () => { const s = setup(100); const before = s.o.x - s.me.x;
      const only = { goals: [Object.assign({ id: 'selfPreserve' }, M().defOf(s.me, 'g', 'selfPreserve'))], tasks: M().data().tasks };   // no other goal competes
      const r = M().think(s.w, s.me, only); ED.run(s.w, 30);
      return eq([r.winnerGoalId, r.placed && r.placed.taskId, Math.hypot(s.me.x - s.o.x, s.me.y - s.o.y) > before].join(), 'selfPreserve,avoidExplosions,true'); });
    t('the custom roles have the same: their shut-offs do not count in a danger zone', () => {
      const L = M().library;
      if (!STS.roleFiles && typeof require === 'function') require('../data/role-files.js');
      L.clear(); L.loadBuiltIn(STS.roleFiles);
      // no enemy anywhere: eligible beside an ally, shut off far from it
      const out = [['combatVanguard', 'vgSelfPreserve'], ['combatArtillery', 'arSelfPreserve']].map(([role, goal]) =>
        [100, 1500].map(gap => { const s = setup(gap, { role }); return M().evaluate(M().defOf(s.me, 'g', goal).factors, s.ctx()).total > 0; }).join(':'));
      L.clear();
      return eq(out.join(), 'true:false,true:false'); });
    t('a converter picks no ally farther than 3 x its range', () => { const range = STS.data.devices.energy_converter.range;
      const picks = gap => { const s = setup(gap, { eq: ['energy_converter'] }); s.o.energy = 0;
        const def = Object.assign({ id: 'chargeUpAlly' }, M().defOf(s.me, 't', 'chargeUpAlly')), group = M().groupsOf(s.me)[0];
        return M().lookup('planners', 'attackTarget').plan(def, M().groupContext(s.ctx(), group), s.w).bestId; };
      return eq([picks(3 * range), picks(3 * range + 1)].join(), 'o,'); });
  });

  groups.push(({ g, t, eq, ED }) => {
    g('ED S60 role tags');
    const M = () => STS.mind;
    const one = (role, opts) => ED.world([{ id: 'c', team: 0, x: 500, y: 500, role }], opts).byId.get('c');
    const tags = c => M().tagsOf(c).join(' ');
    t('a craft has the tags of its role, with or without autonomy', () => eq([tags(one('scout')), tags(one('supplyGenerator', { autonomy: false }))].join(), 'scout combat,resource generator'));
    t('a role change replaces the role tags and keeps the others', () => {
      const w = ED.world([{ id: 'c', team: 0, x: 500, y: 500 }]), c = w.byId.get('c');
      M().addTag(c, 'mine', 'player'); M().addTag(c, 'combat', 'player');
      M().changeRole(w, 'c', 'supplyDelivery');
      const pending = tags(c);
      M().applyNextRole(w, c);
      return eq([pending, tags(c)].join(), 'scout combat mine,mine combat supply'); });
    t('a removed tag is gone, whoever gave it', () => { const c = one('scout'); M().addTag(c, 'combat', 'player'); M().removeTag(c, 'combat');
      return eq(tags(c), 'scout'); });
    t('a role file keeps its tags when copied', () => { const doc = M().library.copy('supplyGenerator', 'mine', 'Mine'); return eq(doc.role.tags.join(), 'resource,generator'); });
  });

  groups.push(({ g, t, eq, ED }) => {
    g('ED S61 team up');
    const M = () => STS.mind;
    const setup = (more = [], cfg) => {
      const w = ED.world([{ id: 'sup', team: 0, x: 1000, y: 1500, role: 'supplyDelivery', eq: ['energy_converter'], cfg },
        { id: 'near', team: 0, x: 1300, y: 1500, role: 'supplyGenerator', cfg: { authority: 2 } },
        { id: 'far', team: 0, x: 3900, y: 1500, role: 'supplyGenerator' }, ...more]);
      return { w, me: w.byId.get('sup') };
    };
    const ctxOf = s => Object.assign(M().snapshot(s.w, s.me), { me: s.me });
    const read = (s, id) => M().registries.inputs[id].read(ctxOf(s), {});
    const score = s => M().evaluate(M().defOf(s.me, 'g', 'teamUp').factors, ctxOf(s)).total;
    const only = s => ({ goals: [Object.assign({ id: 'teamUp' }, M().defOf(s.me, 'g', 'teamUp'))], tasks: M().data().tasks });
    const teams = s => s.w.markers.filter(m => m.type === 'team').map(m => m.assignees.join('+')).join(' ');
    const hurt = (s, condition) => { STS.sim.setCondition(s.w, 'near', condition); STS.sim.setCondition(s.w, 'far', condition); return score(s); };

    t('+35 while a free generator exists, at any distance', () => { const s = setup(); s.w.byId.get('near').x = 4900; return eq(score(s), 35); });
    t('a Team counts while its generator is not destroyed; then the next generator can be taken', () => {
      const s = setup(); M().think(s.w, s.me, only(s));
      s.w.autonomy = false;                        // only the tick's cleanup, no thinking of their own
      const counts = c => { STS.sim.setCondition(s.w, 'near', c); ED.run(s.w, 0.1); return read(s, 'craft.inGeneratorTeam'); };
      const alive = ['damaged', 'disabled'].map(counts), dead = counts('destroyed'), free = score(s);
      M().think(s.w, s.me, only(s));
      return eq([...alive, dead, free, teams(s).includes('sup+far')].join(), 'true,true,false,35,true'); });
    t('already in a team: -50, so no second team even with a free generator and the highest roll', () => {
      const s = setup(); M().think(s.w, s.me, only(s));
      s.w.random = () => 0.999999;
      const again = M().think(s.w, s.me, only(s));
      return eq([read(s, 'craft.inGeneratorTeam'), read(s, 'craft.generatorAvailable'), score(s), !!again.placed, teams(s)].join(), 'true,true,-15,false,sup+near'); });
    t('a Damaged, Disabled or blooming generator does not count', () => eq(['damaged', 'disabled', 'bloom'].map(c => hurt(setup(), c)).join(), '-100,-100,-100'));
    t('an enemy generator does not count', () => { const s = setup(); s.w.byId.get('near').team = s.w.byId.get('far').team = 1; return eq(score(s), -100); });
    t('the score is the distance to the closest generator x its authority', () => eq(read(setup(), 'craft.generatorJobScore'), 600));
    t('the closest generator gets a Team marker with both assigned', () => {
      const s = setup(), first = M().think(s.w, s.me, only(s));
      return eq([first.placed.taskId, first.placed.score > 500, teams(s)].join(), 'jobAssignment,true,sup+near'); });
  });

  groups.push(({ g, t, eq, ED }) => {
    g('ED S62 generator assess position');
    const M = () => STS.mind, D = () => STS.data.decisions;
    const setup = ({ foe, ally, energy = 0, radius = 2750, mate = 'mate', team = true } = {}) => {
      const w = ED.world([{ id: 'gen', team: 0, x: 1000, y: 1500, role: 'supplyGenerator', eq: ['energy_converter'],
        cfg: { evaluationRadius: radius, roleConst: { supplyGenerator: { 'c:impulsive': 0 } } } }, { id: mate, team: 0, x: 1000, y: 2400, role: 'supplyDelivery' },
        ...(ally ? [{ id: 'ally', team: 0, x: 1000 + ally, y: 1500 }] : []),
        ...(foe ? [{ id: 'foe', team: 1, x: 1000 + foe, y: 1500, eq: ['c1_cannon'] }] : [])]);
      const me = w.byId.get('gen');
      if (ally) w.byId.get('ally').energy = energy;
      if (team) M().addMarker(w, w.byId.get(mate), 'team', [0, 0], { targetId: 'gen' });
      return { w, me, mark: (x, type = 'supplyDelivered') => M().addMarker(w, w.byId.get(mate), type, [1000 + x, 1500], { range: 100, lifetime: 900, assignees: [mate] }) };
    };
    const ctxOf = s => Object.assign(M().snapshot(s.w, s.me), { me: s.me });
    const goal = (s, id) => M().evaluate(M().defOf(s.me, 'g', id).factors, ctxOf(s)).total;
    const think = (s, id) => M().think(s.w, s.me, { goals: [Object.assign({ id }, M().defOf(s.me, 'g', id))], tasks: M().data().tasks });
    const reach = () => STS.data.weapons.c1_cannon.maxRange;
    const closing = s => s.w.markers.filter(m => m.type === 'closingIn').length;
    const hopOf = s => s.me.mind.tasks.hull[0];
    t('one yellow Ordering goal with the two movement tasks', () => { const d = D(), x = d.goals.assessPosition;
      return eq([x.category, x.tasks.join(), ...x.tasks.map(id => d.tasks[id].category)].join(), 'ordering,pullAway,closeInHop,movement,movement'); });
    t('pull away: full at 1.3 weapon ranges, nothing from 1.6', () => eq([1.3, 1.6, 3].map(k => Math.round(goal(setup({ foe: k * reach() }), 'assessPosition'))).join(), '40,-20,-20'));
    t('pull away: one short step, away from the enemy, clearing the power draw mark', () => { const s = setup({ foe: 400 });
      M().addMarker(s.w, s.me, 'powerDraw', [1000, 1500], { assignees: ['gen'] });
      think(s, 'assessPosition'); const p = hopOf(s).payload.point, step = Math.hypot(p[0] - 1000, p[1] - 1500);
      return eq([hopOf(s).taskId, p[0] < 1000, step <= s.me.thinkCycle * s.me.maxSpeed + 1e-6, s.w.markers.some(m => m.type === 'powerDraw')].join(), 'pullAway,true,true,false'); });
    t('closing in: a visible group in need counts beyond 2000 u, not below', () =>
      eq([goal(setup({ ally: 2500 }), 'assessPosition'), goal(setup({ ally: 1800 }), 'assessPosition')].join(), '30,-20'));
    t('closing in: an ally that misses no energy does not count', () => eq(goal(setup({ ally: 2500, energy: 1000 }), 'assessPosition'), -20));
    t('closing in: marks and hops at once,  400 to 600 u towards the group', () => { const s = setup({ ally: 2500 });
      think(s, 'assessPosition'); const marks = closing(s);
      const p = hopOf(s).payload.point, step = Math.hypot(p[0] - 1000, p[1] - 1500);
      return eq([marks, hopOf(s).taskId, p[0] > 1000, step >= 400 - 1e-6 && step <= 600 + 1e-6].join(), '1,closeInHop,true,true'); });
    t('closing in: once marked it goes on between 1500 and 2000 u, and stops at 1500', () => {
      const s = setup({ ally: 1800 }); M().addMarker(s.w, s.me, 'closingIn', [1000, 1500], { assignees: ['gen'] });
      const on = goal(s, 'assessPosition'); s.w.byId.get('ally').x = 2500; return eq([on, goal(s, 'assessPosition')].join(), '30,-20'); });
    t('closing in: the hop that gets within 1500 u removes the Closing in mark', () => { const s = setup({ ally: 1800 });
      M().addMarker(s.w, s.me, 'closingIn', [1000, 1500], { assignees: ['gen'] }); think(s, 'assessPosition'); return eq(closing(s), 0); });
    t('closing in: an enemy threat or a low ally nearby holds it', () => { const near = setup({ ally: 2500 }); near.w.byId.get('mate').y = 1600; near.w.byId.get('mate').energy = 1;
      return eq([M().readInput('craft.closeInAllowed', {}, ctxOf(setup({ ally: 2500, foe: -1.5 * reach() }))), goal(near, 'assessPosition')].join(), 'false,-20'); });
    t('closing in: a low-radius generator heads for a supply marker it cannot see to', () => { const s = setup({ radius: 800 }); s.mark(3000);
      think(s, 'assessPosition'); return eq([hopOf(s).taskId, hopOf(s).payload.point[0] > 1000].join(), 'closeInHop,true'); });
    t('closing in: a marker beyond the radius is only a direction: the aim is on the border and the craft goes on', () => { const s = setup({ radius: 800 }); s.mark(3000);
      think(s, 'assessPosition'); const view = M().snapshot(s.w, s.me), sensed = view.distantMarkers.find(m => m.type === 'supplyDelivered');
      return eq([Math.round(sensed.pos[0]), closing(s), M().readInput('craft.closeInNeeded', {}, ctxOf(s))].join(), '1800,1,true'); });
    t('closing in: a low-radius generator closes in on a visible ally beyond 0.75 of its radius', () =>
      eq([goal(setup({ radius: 800, ally: 700 }), 'assessPosition'), goal(setup({ radius: 800, ally: 500 }), 'assessPosition')].join(), '30,-20'));
    t('closing in: the marker is ignored with an enemy in sight, or without a Team', () => {
      const a = setup({ radius: 800, foe: -790 }), b = setup({ radius: 800, team: false }); a.mark(3000); b.mark(3000);
      return eq([M().readInput('craft.closeInNeeded', {}, ctxOf(a)), M().readInput('craft.closeInNeeded', {}, ctxOf(b))].join(), 'false,false'); });
    t('closing in: an asteroid point beats a slightly closer open one, not a much closer one', () => {
      const s = setup({ ally: 2500 }), f = D().tasks.closeInHop.action.pointFactors;
      const field = { type: 'asteroids', x: 1400, y: 1500, r: 50 }, map = STS.data.maps.byId[s.w.mapId];
      s.w.map = Object.assign({}, map, { areas: map.areas.concat(field) });
      const score = x => M().evaluate(f, M().pointContext(ctxOf(s), [x, 1500])).total;
      return eq([score(1400) > score(1550), score(1400) > score(1650)].join(), 'true,false'); });
    const marking = (s, id) => M().evaluate(M().defOf(s.me, 'g', 'supplyGeneratorMarking').factors, ctxOf(s)).lines.find(l => l.id === id).value;
    t('marking: -60 within the closest enemy\u2019s weapon range, 0 from 1.3 times that', () => {
      const reach = STS.data.weapons.c1_cannon.maxRange;
      const at = d => { const s = setup({ foe: d }); s.me.mind.settings.evaluationRadius = 2000; return Math.round(marking(s, 'enemyClose')); };
      return eq([at(reach), at(1.15 * reach), at(1.3 * reach)].join(), '-60,-30,0'); });
    t('marking: -25 while under way', () => { const s = setup(), still = marking(s, 'moving'); STS.sim.orderMove(s.w, 'gen', 1500, 1500);
      return eq([still, marking(s, 'moving')].join(), '0,-25'); });

  });

  groups.push(({ g, t, eq, ED }) => {
    g('ED S63 delivery under threat');
    const M = () => STS.mind;
    // Delivery at 600, the ally at 1800 with no energy, one enemy with a C1 Large Cannon `gap` u beyond the ally
    const setup = (opportunism, caution, gap = 400, seed = 1) => {
      const w = ED.world([{ id: 'sup', team: 0, x: 600, y: 1500, hull: 'bastion', eq: ['energy_converter'], role: 'supplyDelivery',
        cfg: { opportunism, caution, roleConst: { supplyDelivery: { 'c:impulsive': 0 } } } }, { id: 'a0', team: 0, x: 1800, y: 1500 },
        { id: 'e0', team: 1, x: 1800 + gap, y: 1500, eq: ['c1_large_cannon'] }], { seed });
      const me = w.byId.get('sup'); me.energyMax = me.energy = 1000; w.byId.get('a0').energy = 0;
      return { w, me };
    };
    const ctxOf = s => Object.assign(M().snapshot(s.w, s.me), { me: s.me });
    const fire = s => { s.me.status.shots = [{ weaponId: 'x', tick: s.w.tick }]; };
    const def = id => Object.assign({ id }, STS.data.decisions.tasks[id]);
    const zone = s => { const p = M().lookup('planners', 'placeSupplyZone').plan(def('energyDeliveryMark'), ctxOf(s), s.w, () => {}); return p.vetoed ? null : p.payload.point; };
    const total = (s, factors) => M().evaluate(factors, ctxOf(s)).total;
    const start = s => total(s, STS.data.decisions.goals.supplyMarking.factors);
    const mark = s => { const m = M().addMarker(s.w, s.me, 'supplyZone', [1800, 1500], { range: 110, lifetime: 900, assignees: ['sup'] }); s.me.mind.supplyZoneId = m.id; };
    const abort = s => total(s, def('abortSupply').factors), move = s => total(s, def('moveToSupply').factors);

    t('low Caution marks inside enemy weapon reach, default Caution never does', () => {
      const reached = caution => Array.from({ length: 20 }, (_, i) => zone(setup(1, caution, 400, i + 1)))
        .filter(p => p && Math.hypot(p[0] - 2200, p[1] - 1500) <= 700).length;
      return eq([reached(0.3) > 0, reached(1)].join(), 'true,0'); });
    t('when nothing near the ally will do, the zone goes farther out', () => {
      const p = zone(setup(1, 1, 200)); return eq(!!p && Math.hypot(p[0] - 1800, p[1] - 1500) > 500, true); });
    t('one search: a point per intelligence, within 900 u of the ally', () => { const s = setup(1, 1, 200);
      const l = M().lookup('planners', 'placeSupplyZone').plan(def('energyDeliveryMark'), ctxOf(s), s.w, () => {}).items;
      return eq([l.length, l.every(i => Math.hypot(i.pos[0] - 1800, i.pos[1] - 1500) <= 900)].join(), s.me.mind.settings.intelligence + ',true'); });
    t('Opportunism decides how willing the start is with the ally in enemy reach', () => {
      const v = [0.3, 1, 2.5].map(o => start(setup(o, 1))); return eq(v[0] < v[1] && v[1] < v[2], true); });
    t('no abort without fire', () => { const s = setup(0, 3); mark(s); return eq(abort(s) < 0, true); });
    t('under fire high Caution aborts and low Caution goes on', () => {
      const r = [0.3, 2.5].map(c => { const s = setup(1, c); mark(s); fire(s); return abort(s) > move(s); }); return eq(r.join(), 'false,true'); });
    t('arrived and under fire, a low Caution craft stays', () => { const s = setup(1, 0.3); mark(s);
      s.w.markers.find(m => m.type === 'supplyZone').type = 'supplyArrived'; fire(s); return eq(abort(s) <= 0, true); });
    t('fire older than 45 s is forgotten', () => { const s = setup(1, 2.5); mark(s); fire(s); s.w.tick += Math.round(46 / s.w.dt); return eq(abort(s) < 0, true); });
    t('the abort drops the supply zone and records no empty delivery', () => { const s = setup(1, 2.5); mark(s); fire(s);
      const d = def('abortSupply'), p = M().lookup('planners', 'abortSupplyMission').plan(d, ctxOf(s), s.w, () => {});
      M().placeTask(s.w, s.me, d, 'hull', p.payload);
      return eq(s.w.markers.filter(m => m.type === 'supplyZone' || m.type === 'supplyDelivered').length, 0); });
  });

  groups.push(({ g, t, eq, ED }) => {
    g('ED S64 sample points only for tasks in line to win');
    const M = () => STS.mind;
    const flat = v => [{ id: 'v', label: 'v', kind: 'flat', input: 'always', value: v }];
    const task = (score, pointScore) => ({ component: 'hull', deadline: 100, replaces: true, cancelWhen: [], factors: flat(score),
      action: { type: 'moveToSampledPoint', samples: 5, minPointScore: 0, pointFactors: flat(pointScore) } });
    const think = (tasks, earlier) => {
      const w = ED.world([{ id: 'a', team: 0, x: 1000, y: 1000, role: 'scout', cfg: { roleConst: { scout: { 'c:impulsive': 0 } } } }]);
      const tr = M().think(w, w.byId.get('a'), { goals: [{ id: 'g', factors: flat(50), tasks: Object.keys(tasks) }], tasks }, earlier);
      return tr.tasks.map(k => [k.id, k.plan ? k.plan.items.length : 0, k.status].join(':')).join(' ');
    };
    t('only the winner places points', () => eq(think({ low: task(40, 1), top: task(90, 1) }), 'low:0:rejected top:5:placed'));
    t('a winner with nowhere to go hands over to the next, and no further', () =>
      eq(think({ a: task(90, -1), b: task(70, 1), c: task(40, 1) }), 'a:5:rejected b:5:placed c:0:rejected'));
    t('a task already decided this cycle places no points', () =>
      eq(think({ a: task(90, 1), b: task(70, 1) }, [{ taskId: 'a', component: 'hull' }]), 'a:0:rejected b:0:rejected'));
  });

  groups.push(({ g, t, eq, ED }) => {
    g('ED S65 choices are scored by candidate factors');
    const M = () => STS.mind;
    const pick = (role, taskId, farther) => {
      const w = ED.world([{ id: 'me', team: 0, x: 1000, y: 1000, eq: ['c1_cannon'], role }, { id: 'near', team: 1, x: 1300, y: 1000 }, { id: 'far', team: 1, x: 1700, y: 1000 }]);
      const me = w.byId.get('me'), def = Object.assign({ id: taskId }, STS.data.decisions.tasks[taskId]);
      if (farther) def.action = Object.assign({}, def.action, { candidateFactors: def.action.candidateFactors.map(f => Object.assign({}, f, { scale: -f.scale })) });
      return M().lookup('planners', def.action.type).plan(def, Object.assign(M().snapshot(w, me), { me }), w, () => {}).bestId;
    };
    t('the kept-off enemy follows the factor: closer as shipped, farther when it is turned round', () =>
      eq([pick('skirmisher', 'holdStandoff'), pick('skirmisher', 'holdStandoff', true)].join(), 'near,far'));
  });

  groups.push(({ g, t, eq, ED }) => {
    g('ED closing in to charge and firing on the way (D73, D74)');
    const M = () => STS.mind;
    const setup = (role, dx, extra = []) => {
      const w = ED.world([{ id: 'sup', team: 0, x: 1500, y: 1500, hull: 'bastion', eq: ['energy_converter'], role },
        { id: 'a0', team: 0, x: 1500 + dx, y: 1500, hull: 'bastion', role: 'idle' }].concat(extra), { seed: 3 });
      for (const c of w.crafts) c.think = null;
      const me = w.byId.get('sup'), a = w.byId.get('a0'); a.energy = 0.3 * a.energyMax;
      return { w, me, ctx: () => Object.assign(M().snapshot(w, me), { me }) };
    };
    const worth = s => M().registries.inputs['craft.closeChargeWorth'].read(s.ctx(), {});
    t('an ally just out of converter range is worth closing in on, a far one and one in range are not', () =>
      eq([200, 900, 100].map(dx => worth(setup('supplyGenerator', dx)) > 0).join(), 'true,false,false'));
    t('higher opportunism makes the same ally worth more', () => { const s = setup('supplyGenerator', 250), low = worth(s);
      s.me.mind.settings.opportunism = 3; return worth(setup('supplyGenerator', 250)) <= low && worth(s) > low; });
    t('both supply roles can judge it with an armed enemy in the radius, and hold when it is close', () =>
      eq(['supplyGenerator', 'supplyDelivery'].flatMap(role => [2500, 250].map(x =>
        worth(setup(role, 200, [{ id: 'foe', team: 1, x: 1500 - x, y: 1500, eq: ['c1_cannon'] }])) > 0)).join(), 'true,false,true,false'));
    t('the closing task orders keep distance inside converter range', () => {
      const s = setup('supplyGenerator', 200), d = Object.assign({ id: 'closeToCharge' }, STS.data.decisions.tasks.closeToCharge);
      const p = M().lookup('planners', 'closeToAlly').plan(d, s.ctx(), s.w);
      return eq([p.payload.kind, p.payload.targetId, p.payload.distance < STS.data.devices.energy_converter.range].join(), 'keepDistance,a0,true'); });
    t('Detachment fires on the way from inside its movement goal', () => STS.data.decisions.goals.detachmentMovement.tasks.includes('detachmentMoveFire'));
  });

  groups.push(({ g, t, eq, ED }) => {
    g('ED S66 Artillery recognises enemy artillery');
    const M = () => STS.mind;
    const rival = caution => {
      const L = M().library;
      if (!STS.roleFiles && typeof require === 'function') require('../data/role-files.js');
      L.clear(); L.loadBuiltIn(STS.roleFiles);
      try {
        const w = ED.world([{ id: 'a', team: 0, x: 1000, y: 1000, eq: ['c1_large_cannon'], role: 'combatArtillery', cfg: caution === undefined ? {} : { caution } },
          { id: 'e', team: 1, x: 2000, y: 1000, eq: ['c1_large_cannon'] }]);
        const me = w.byId.get('a'), ctx = Object.assign(M().snapshot(w, me), { me });
        return M().registries.inputs['obj.artilleryRival'].read(Object.assign({}, ctx, { candidate: ctx.enemies[0] }), {});
      } finally { L.clear(); }
    };
    t('with Caution left at its default, as with it set to 1', () => eq([rival(), rival(1)].join(), 'true,true'));
    t('high Caution rules out an enemy that costs too much', () => eq(rival(3), false));
  });

  groups.push(({ g, t, eq, ED }) => {
    g('ED S67 Artillery and energy sources');
    const M = () => STS.mind;
    /** An Artillery, one ally of `role` 300u away, and its Power draw marker `off` u from that ally. */
    const run = (role, off, fn) => {
      const L = M().library;
      if (!STS.roleFiles && typeof require === 'function') require('../data/role-files.js');
      L.clear(); L.loadBuiltIn(STS.roleFiles);
      try {
        const w = ED.world([{ id: 'a', team: 0, x: 1000, y: 1000, eq: ['c1_large_cannon'], role: 'combatArtillery' },
          { id: 's', team: 0, x: 1300, y: 1000, eq: ['energy_converter'], role }]);
        const me = w.byId.get('a'), s = w.byId.get('s');
        if (off !== null) M().addMarker(w, s, 'powerDraw', [1300 + off, 1000], { range: 100, assignees: ['s'] });
        const ctx = () => { const c = M().snapshot(w, me); return Object.assign(c, { me }); };
        const input = (name, extra) => M().registries.inputs[name].read(Object.assign(ctx(), extra), {});
        const plan = () => M().lookup('planners', 'keepDistanceFromEnergySource').plan(
          Object.assign({ id: 'arRechargeAtSource' }, M().data().tasks.arRechargeAtSource), ctx());
        return fn({ w, me, s, input, plan });
      } finally { L.clear(); }
    };
    t('a Generator or Delivery standing in a supply area is a source; another role is not', () => eq(['supplyGenerator', 'supplyDelivery', 'idle']
      .map(role => run(role, 0, x => x.input('craft.energySourceInArea'))).join(), 'true,true,false'));
    t('a source outside every area, or with no area known, is not one to fly to', () => eq([200, null]
      .map(off => run('supplyGenerator', off, x => x.input('craft.energySourceInArea'))).join(), 'false,false'));
    t('a Disabled source is left out', () => run('supplyGenerator', 0, x => { x.s.condition = 'disabled'; return eq(x.input('craft.energySourceInArea'), false); }));
    t('the point measurement is the distance to the source, with or without an area', () => run('supplyGenerator', null,
      x => eq(x.input('point.energySourceDistance', { point: [1300, 1400] }), 400)));
    t('the task orders Keep distance on the source, inside converter range', () => run('supplyGenerator', 0, x => { const p = x.plan().payload;
      return eq([p.kind, p.targetId, p.distance < STS.data.devices.energy_converter.range].join(), 'keepDistance,s,true'); }));
    t('Power management picks it over the sampled move when a source stands ready, and not otherwise', () => eq([0, 200].map(off =>
      run('supplyGenerator', off, x => { x.me.energy = 0; const r = M().think(x.w, x.me);
        return r.tasks.filter(k => /^arRecharge/.test(k.taskId || k.id) && k.score > 0).map(k => k.taskId || k.id).join('+'); })).join(), 'arRechargeAtSource,arRecharge'));
    t('Take firing position scores points near an allied source higher', () => run('supplyGenerator', null, x => {
      const f = M().data().tasks.arPosition.action.pointFactors.filter(k => k.id === 'allySource');
      const at = point => M().evaluate(f, Object.assign(M().pointContext(Object.assign(M().snapshot(x.w, x.me), { me: x.me }), point), { keyBase: 'k' })).total;
      return eq(at([1300, 1000]) > at([1300, 1500]), true); }));
  });

  groups.push(({ g, t, eq, ED }) => {
    g('Hangar console view');
    const S = STS.sim;
    // carrier a: a cannon and two hangars; x (with its own hangar) and y start outside, near it
    const make = () => {
      const spec = (id, x, eq, hull) => ({ id, team: 0, x, y: 1000, hull: hull || 'bastion', eq });
      const w = ED.world([spec('a', 1000, ['c1_cannon', 'hangar', 'hangar']), spec('x', 1040, ['hangar'], 'raptor'), spec('y', 1060, []), spec('z', 2000, [])], { autonomy: false });
      Object.assign(w.byId.get('a'), { energy: 1000, energyMax: 1000, generation: 0 });
      return w;
    };
    const craft = (w, id) => w.byId.get(id);
    const card = (w, i = 0, id = 'a') => S.combatView.hangars(w, craft(w, id))[i];
    const order = (w, type, params) => S.actions.set(w, 'a', { type, params, slot: 'hangar:a-h0' });
    const now = c => [c.phase, c.reason].join(' ');

    t('a hangar has an exterior and an interior tile with one part id', () => { const w = make(), v = S.combatView.components(w, craft(w, 'a'));
      const tiles = v.parts.filter(p => p.partId === 'a-h0'), used = z => v.parts.filter(p => p.zone === z).reduce((n, p) => n + p.width, 0);
      return eq([tiles.map(p => p.zone + ':' + p.width + ':' + p.linked).join(), used('exterior') === v.slots.exterior.used,
        used('interior') === v.slots.interior.used].join(), 'exterior:3:true,interior:4:true,true,true'); });
    t('one card per hangar, numbered after the weapon groups; idle without an order', () => { const w = make(), v = S.combatView.hangars(w, craft(w, 'a'));
      return eq(v.map(c => [c.id, c.group, c.number, c.phase, c.uid, c.space.used].join(' ')).join(), 'a-h0 G2 1 idle  0,a-h1 G3 2 idle  0'); });
    t('a running order shows its cycle, list order and points', () => { const w = make(); order(w, 'takeIn', { targetIds: ['y', 'x'] });
      const before = card(w).phase; ED.run(w, 5); const c = card(w);
      return eq([before, c.mode, c.phase, c.fraction, c.seconds, c.manual, c.uid !== null, c.list.map(e => e.id + e.points).join(' ')].join(),
        'ready,takeIn,working,0.5,5,true,true,y0 x0'); });
    t('list edits show in the new order', () => { const w = make(); order(w, 'takeIn', { targetIds: ['y', 'x'] }); S.hangarMove(w, 'a', 'a-h0', 'x', 0);
      return eq(card(w).list.map(e => e.id).join(), 'x,y'); });
    t('a waiting hangar says whether range or room holds it', () => { const w = make(); order(w, 'takeIn', { targetIds: ['z'] }); ED.run(w, 0.1);
      const far = card(w), v = make(); craft(v, 'y').hullDef = Object.assign({}, craft(v, 'y').hullDef, { integrity: 5000 });
      order(v, 'takeIn', { targetIds: ['y'] }); ED.run(v, 0.1);
      return eq([now(far), far.list[0].reason, now(card(v)), card(v).list[0].reason].join(), 'hold range,range,hold room,room'); });
    t('offline, switched off and switching come first', () => { const w = make(), a = craft(w, 'a'); order(w, 'takeIn', { targetIds: ['y'] });
      a.offlineUntil = w.tick + 20; const off = card(w); a.offlineUntil = 0; a.partsOff = ['a-h0']; const dark = card(w).phase;
      a.partsOff = []; S.switchParts(w, 'a', ['a-h0'], 'off'); const busy = card(w);
      return eq([off.phase, off.seconds > 0, dark, busy.phase, busy.seconds > 0].join(), 'offline,true,off,switching,true'); });
    t('the cargo is a tree, with the space it uses and the places in a deploy list', () => { const w = make();
      S.store(w, 'y', 'x', 'x-h0'); S.store(w, 'x', 'a', 'a-h0'); order(w, 'deploy', { targetIds: ['x'], x: 1050, y: 1000 });
      const c = card(w), x = c.cargo[0], inner = x.hangars[0];
      return eq([c.space.used, x.id, x.place, x.size, inner.cargo.map(e => e.id).join(), inner.space.used, c.list.map(e => e.id).join(), c.at.x].join(),
        '200,x,0,200,y,300,x,1050'); });
    t('cargo and list entries carry the name of their own hull, also a custom one', () => { const w = make(), y = craft(w, 'y');
      y.hullDef = Object.assign({}, y.hullDef, { name: 'Custom 7' }); order(w, 'takeIn', { targetIds: ['y'] });
      const listed = card(w).list[0].name; S.store(w, 'y', 'a', 'a-h0'); return eq([listed, card(w).cargo[0].name].join(), 'Custom 7,Custom 7'); });
    t('the carriers of a craft, outermost first; a craft aboard does not think', () => { const w = make();
      const none = S.combatView.carriers(w, craft(w, 'y')).length; S.store(w, 'y', 'x', 'x-h0'); S.store(w, 'x', 'a', 'a-h0');
      return eq([none, S.combatView.carriers(w, craft(w, 'y')).join('>'), STS.mind.nextThink(craft(w, 'y'), w).reason].join(), '0,a>x,aboard'); });
    t('a carrier counts what it carries at any depth, not what was lost with a carrier', () => { const w = make(), n = () => S.combatView.aboardCount(w, craft(w, 'a'));
      const none = n(); S.store(w, 'y', 'x', 'x-h0'); S.store(w, 'x', 'a', 'a-h0'); const two = n(); S.setCondition(w, 'a', 'destroyed');
      return eq([none, two, n()].join(), '0,2,0'); });
    t('a carried carrier shows its cargo, and that its hangar cannot work', () => { const w = make(); S.store(w, 'y', 'x', 'x-h0'); S.store(w, 'x', 'a', 'a-h0');
      const c = card(w, 0, 'x'); return eq([c.phase, c.cargo.map(e => e.id).join()].join(), 'aboard,y'); });
    t('cargo lost with its carrier is not shown', () => { const w = make(); S.store(w, 'y', 'a', 'a-h0'); S.setCondition(w, 'a', 'destroyed');
      const c = card(w); return eq([c.phase, c.cargo.length, c.space.used, craft(w, 'y').aboard.carrierId].join(), 'lost,0,0,a'); });
    t('a damaged carrier still shows what is locked in', () => { const w = make(); S.store(w, 'y', 'a', 'a-h0'); S.setCondition(w, 'a', 'damaged');
      const c = card(w); return eq([c.phase, c.cargo.map(e => e.id).join()].join(), 'lost,y'); });
    t('looking changes nothing', () => { const w = make(); order(w, 'takeIn', { targetIds: ['y', 'z'] }); ED.run(w, 2); w.events.drain();
      const before = S.snapshot(w); card(w).list.length; return eq([S.snapshot(w) === before, w.events.drain().length].join(), 'true,0'); });
  });

  groups.push(({ g, t, eq, ED }) => {
    g('Shared Home marker, counted dead and Ceasefire');
    const M = () => STS.mind;
    const task = id => Object.assign({ id }, STS.data.decisions.tasks[id]);
    const homes = w => w.markers.filter(m => m.type === 'supplyHome');
    const ctxOf = (w, c) => Object.assign(M().snapshot(w, c), { me: c });
    const run = (w, c, def, component) => { const ctx = ctxOf(w, c);
      return M().placeTask(w, c, def, component, M().lookup('planners', def.action.type).plan(def, ctx, w, () => {}).payload).inst; };
    const attack = (w, c) => M().placeTask(w, c, task('attackTarget'), 'weaponGroup:G1', { kind: 'attack', groupId: 'G1', targetId: 'e', range: null });
    const cease = (w, c) => M().placeTask(w, c, task('ceasefire'), 'weaponGroup:G1', { kind: 'ceasefire' });
    /** A Delivery that sets off from beside its Team generator. */
    const supply = (genX = 1060) => {
      const w = ED.world([{ id: 'sup', team: 0, x: 1000, y: 1500, hull: 'bastion', eq: ['energy_converter'], role: 'supplyDelivery' },
        { id: 'gen', team: 0, x: genX, y: 1500, hull: 'bastion', eq: ['energy_converter'], role: 'supplyGenerator' }]);
      const sup = w.byId.get('sup'), gen = w.byId.get('gen');
      M().addMarker(w, sup, 'team', [0, 0], { targetId: 'gen' });
      sup.mind.supplyZoneId = M().addMarker(w, sup, 'supplyZone', [2200, 1500], { range: 120, lifetime: 900, assignees: ['sup'] }).id;
      run(w, sup, task('moveToSupply'), 'hull');
      return { w, sup, gen };
    };
    const hop = (s, x) => M().placeTask(s.w, s.gen, task('closeInHop'), 'hull', { kind: 'move', point: [x, 1500] });

    t('a Team generator standing at the Home marker is assigned to it, a distant one is not', () =>
      eq([supply(), supply(1500)].map(s => homes(s.w)[0].assignees.join(' ')).join(), 'sup gen,sup'));
    t('a generator that hops away clears the Home marker; the mission goes on and no new one appears', () => { const s = supply(); hop(s, 1600);
      const gone = homes(s.w).length; run(s.w, s.sup, task('moveToSupply'), 'hull');
      return eq([gone, homes(s.w).length, !!s.sup.mind.mission].join(), '0,0,true'); });
    t('a delivery whose Home marker was cleared is still marked once the supply markers are over', () => { const s = supply(); hop(s, 1600);
      s.w.markers = s.w.markers.filter(m => m.type !== 'supplyZone'); s.sup.mind.mission.delivery = [2200, 1500]; s.sup.mind.mission.given = 50; ED.run(s.w, 1);
      return eq([s.sup.mind.mission, s.w.markers.filter(m => m.type === 'supplyDelivered').map(m => m.value).join()].join(), ',50'); });

    const fight = (eq0 = ['c1_cannon']) => {
      const w = ED.world([{ id: 'a', team: 0, x: 1000, y: 1500, eq: eq0, role: 'frontline' }, { id: 'b', team: 0, x: 1000, y: 1700, eq: ['c1_cannon'], role: 'frontline' },
        { id: 'e', team: 1, x: 1400, y: 1500 }]);
      return { w, a: w.byId.get('a'), b: w.byId.get('b'), e: w.byId.get('e') };
    };
    const marks = s => s.w.markers.filter(m => m.type === 'countedDead');
    const markDead = (s, c) => { const def = task('markDead'), plan = M().lookup('planners', def.action.type).plan(def, ctxOf(s.w, c), s.w, () => {});
      if (!plan.vetoed) M().placeTask(s.w, c, def, 'marker', plan.payload);       // a marker order is carried out at once
      return plan; };
    t('hits never mark an enemy, whatever its condition', () => { const s = fight(); STS.sim.setCondition(s.w, 'e', 'disabled');
      for (let i = 0; i < 20; i++) STS.sim.resolveArrival(s.w, { id: 'p' + i, shooterId: 'a', weaponId: s.a.weapons[0].id, weaponType: 'c1_cannon', targetId: 'e', hit: true, impact: 0, dist: 400, prefRange: 200 });
      return eq(marks(s).length, 0); });
    t('Mark dead takes a damaged or a disabled enemy, never an intact one', () =>
      eq(['intact', 'damaged', 'disabled'].map(cond => { const s = fight(); if (cond !== 'intact') STS.sim.setCondition(s.w, 'e', cond);
        const vetoed = markDead(s, s.a).vetoed; return vetoed + ' ' + marks(s).length; }).join(), 'true 0,false 1,false 1'));
    t('an enemy already marked by the side is not marked again', () => { const s = fight(); STS.sim.setCondition(s.w, 'e', 'disabled');
      markDead(s, s.a); return eq([markDead(s, s.b).vetoed, marks(s).length].join(), 'true,1'); });
    t('a decision places the mark, and only roles that were given the task have it', () => { const s = fight(); STS.sim.setCondition(s.w, 'e', 'disabled');
      attack(s.w, s.a); const tr = M().think(s.w, s.a), d = M().data();
      const roles = Object.keys(d.roleGoals).filter(r => d.roleGoals[r].some(g => d.goals[g] && d.goals[g].tasks.includes('markDead')));
      return eq([tr.placed && tr.placed.taskId, roles.sort().join(' ')].join(), 'markDead,combatDetachment frontline scout skirmisher'); });
    const dead = s => { STS.sim.setCondition(s.w, 'e', 'damaged'); markDead(s, s.a); };
    t('the mark is carried by the dead craft: no position, and the craft that placed it is not assigned', () => { const s = fight(); dead(s);
      const m = marks(s)[0];
      return eq([m.onCraft, m.pos, m.assignees.join(), !!M().editableMarker(s.w, s.a, m.id), m.number].join(), 'true,,e,false,'); });
    t('the mark goes when its craft is destroyed', () => { const s = fight(); dead(s); STS.sim.setCondition(s.w, 'e', 'destroyed'); STS.sim.step(s.w);
      return eq(marks(s).length, 0); });
    t('a marked enemy is no enemy to its allies and still counts for danger zones', () => { const s = fight(); dead(s);
      const ctx = ctxOf(s.w, s.b); return eq([ctx.enemies.length, ctx.crafts.some(c => c.id === 'e')].join(), '0,true'); });
    t('an attack task on a marked enemy goes on, with no new decision', () => { const s = fight(); attack(s.w, s.b); ED.run(s.w, 1); dead(s); const n = s.b.mind.traces.length; STS.sim.stepWeapons(s.w); M().think(s.w, s.a);
      return eq([s.b.mind.tasks['weaponGroup:G1'].length, s.b.weapons[0].target, s.b.mind.traces.length - n].join(), '1,e,0'); });
    t('the same order survives the ticks that follow the mark', () => { const s = fight(); attack(s.w, s.b); ED.run(s.w, 1);
      const uid = s.b.mind.tasks['weaponGroup:G1'][0].uid; dead(s); ED.run(s.w, 0.3);
      return eq([s.b.mind.tasks['weaponGroup:G1'].some(i => i.uid === uid), s.b.weapons[0].target].join(), 'true,e'); });
    /** b shoots e, which a has marked; e2 is a living enemy as far away. */
    const ROLE = { attackTarget: 'frontline', engageTarget: 'frontline', longShot: 'skirmisher', detachmentAttack: 'combatDetachment', detachmentMoveFire: 'combatDetachment' };
    const retarget = def => { const w = ED.world([{ id: 'a', team: 0, x: 1000, y: 1500, eq: ['c1_cannon'], role: 'frontline' },
        { id: 'b', team: 0, x: 1000, y: 1700, eq: ['c1_cannon'], role: ROLE[def] }, { id: 'e', team: 1, x: 1400, y: 1700 }, { id: 'e2', team: 1, x: 1400, y: 1900 }], { autonomy: false });
      w.crafts.forEach(c => M().initCraft(w, c));
      const s = { w, a: w.byId.get('a'), b: w.byId.get('b') };
      M().placeTask(w, s.b, task(def), 'weaponGroup:G1', { kind: 'attack', groupId: 'G1', targetId: 'e', range: null });
      STS.sim.setCondition(w, 'e', 'disabled'); markDead(s, s.a); return s; };
    const scored = (s, def) => { const d = task(def), ctx = ctxOf(s.w, s.b), tctx = M().groupContext(ctx, M().groupsOf(s.b)[0]);
      M().prepareGroup(tctx, M().groupsOf(s.b)[0], d);
      return { lines: M().evaluate(d.factors, tctx).lines, plan: M().lookup('planners', d.action.type).plan(d, tctx, s.w, () => {}) }; };
    const line = (lines, id) => lines.filter(l => l.id === id).reduce((n, l) => n + l.value, 0);
    t('every enemy attack task: +30 while shooting a dead target, -60 on choosing one', () => ['attackTarget', 'engageTarget', 'longShot', 'detachmentAttack', 'detachmentMoveFire'].every(def => {
      const r = scored(retarget(def), def), of = id => line(r.plan.items.find(i => i.id === id).lines, 'deadTarget');
      return (line(r.lines, 'shootingDead') === 30 && of('e') === -60 && of('e2') === 0 && r.plan.bestId === 'e2' && line(r.lines, 'allHaveTargets') === 0) || def; }));
    t('a new order on a living target takes the place of one on a dead target, also for a task that queues', () => ['attackTarget', 'detachmentAttack', 'engageTarget'].every(def => {
      const s = retarget(def); M().placeTask(s.w, s.b, task(def), 'weaponGroup:G1', scored(s, def).plan.payload);
      const q = s.b.mind.tasks['weaponGroup:G1'];
      return (q.length === 1 && q[0].payload.targetId === 'e2' && s.b.weapons[0].target === 'e2') || def; }));
    t('Ceasefire ends the attack task and drops the target', () => { const s = fight(); attack(s.w, s.a);
      const before = s.a.weapons[0].target; cease(s.w, s.a);
      return eq([before, s.a.weapons[0].target, s.a.mind.tasks['weaponGroup:G1'].length].join(), 'e,,0'); });
    /** A recharging craft with an attack task, at this share of its energy. */
    const low = share => { const s = fight(['c1_cannon', 'c2_battery']); attack(s.w, s.a); s.a.energy = share * s.a.energyMax; s.a.mind.recharging = true; return s; };
    t('a recharging craft with a weapon that shoots chooses Ceasefire', () => { const s = low(0.25), tr = M().think(s.w, s.a);
      return eq([tr.winnerGoalId, tr.placed && tr.placed.taskId].join(), 'powerManagement,ceasefire'); });
    t('Ceasefire is not placed while no weapon can pay for a shot', () => { const s = low(0.01), tr = M().think(s.w, s.a);
      return eq([!!tr.placed && tr.placed.taskId === 'ceasefire', s.a.mind.tasks['weaponGroup:G1'].length].join(), 'false,1'); });
  });

  groups.push(({ g, t, eq, ED }) => {
    g('Aiming beside cooling, finished aims, hits taken, Artillery safety');
    const M = () => STS.mind;
    /** The Artillery comes from sts/roles/: load the role files, and leave the library as it was found. */
    const withRoles = body => () => {
      const L = M().library;
      if (!STS.roleFiles && typeof require === 'function') require('../data/role-files.js');
      L.clear(); L.loadBuiltIn(STS.roleFiles);
      try { return body(); } finally { L.clear(); L.loadBuiltIn(STS.roleFiles); }
    };
    const make = (gun = 'c1_cannon') => {
      const w = ED.world([{ id: 'a', team: 0, x: 1000, y: 1500, eq: [gun], role: 'idle' }, { id: 'e', team: 1, x: 1300, y: 1500, role: 'idle' },
        { id: 'f', team: 1, x: 1300, y: 1700, role: 'idle' }]);                 // idle crafts have a mind and no goals
      const a = w.byId.get('a');
      return { w, a, gun: a.weapons[0] };
    };
    /** A weapon just after its shot at e: 30 s of cooldown, the aim kept. */
    const cooling = () => { const s = make(); STS.sim.assignTarget(s.w, 'a', 0, 'e'); Object.assign(s.gun, { state: 'cooldown', cooldown: 30, aimed: true }); return s; };
    const retarget = () => { const s = cooling(); STS.sim.assignTarget(s.w, 'a', 0, 'f'); ED.run(s.w, 0.1); return s; };

    t('a new target during a cooldown is aimed at while the cooldown runs on', () => { const s = retarget();
      const aim = s.gun.aimRemaining, cool = s.gun.cooldown; ED.run(s.w, 1);
      return eq([s.gun.state, aim > 0, Math.round((aim - s.gun.aimRemaining) * 10), Math.round((cool - s.gun.cooldown) * 10)].join(), 'cooldown,true,10,10'); });
    t('an aim finished during the cooldown is kept until the cooldown ends', () => { const s = retarget(); s.gun.aimRemaining = 2; ED.run(s.w, 3);
      return eq([s.gun.state, s.gun.aimRemaining, s.gun.aimed].join(), 'cooldown,0,true'); });
    t('an aim longer than the cooldown goes on after it', () => { const s = retarget(); Object.assign(s.gun, { aimRemaining: 20, aimTotal: 20, cooldown: 2 }); ED.run(s.w, 3);
      return eq([s.gun.state, s.gun.cooldown, Math.round(s.gun.aimRemaining)].join(), 'aiming,0,17'); });
    t('a switched off weapon loses the aim that runs beside its cooldown', () => { const s = retarget(); s.a.partsOff = [s.gun.id]; ED.run(s.w, 1);
      return eq([s.gun.aimRemaining, s.gun.aimed].join(), '0,false'); });
    t('the weapon row carries both the cooldown and the aim, and only the cooldown once the aim is done', () => { const s = retarget();
      const row = () => STS.sim.combatView.weaponRows(s.w, s.a)[0], both = row(); s.gun.aimRemaining = 0; const one = row();
      return eq([both.phase, both.aim.seconds > 0, one.phase, one.aim === undefined].join(), 'cooling,true,cooling,true'); });

    /** What the finished-aim factor of an Artillery attack task adds to e (the current target) and to f.
        aimTime replaces the weapon's own, to read the curve at any point. */
    const penalty = (task, gun, aimed, aimTime) => {
      const s = make(gun); Object.assign(s.gun, { target: 'e', aimed, state: aimed ? 'ready' : 'aiming' });
      const ctx = Object.assign(M().snapshot(s.w, s.a), { me: s.a }), group = M().groupsOf(s.a)[0];
      const factor = M().data().tasks[task].action.candidateFactors.filter(f => f.input === 'obj.discardedAimTime');
      return ['e', 'f'].map(id => {
        const c = M().candidateContext(ctx, ctx.enemies.find(o => o.id === id), group);
        if (aimTime !== undefined) c.group.aimed = c.group.aimed.map(x => Object.assign({}, x, { aimTime }));
        return Math.round(M().evaluate(factor, c).total);
      }).join(' ');
    };
    t('switching from a finished aim costs nothing up to 20 s and grows to -10 at 50 s and more, in every Artillery attack task', withRoles(() =>
      eq(['arFire', 'arPowerFire', 'arDefend'].map(id => [10, 20, 35, 50, 80].map(s => penalty(id, 'c1_cannon', true, s)).join()).join('|'),
        Array(3).fill('0 0,0 0,0 -5,0 -10,0 -10').join('|'))));
    t('the aim time is the base one of the weapon that holds the aim', withRoles(() =>
      eq(['c1_cannon', 'c2_large_cannon'].map(gun => penalty('arFire', gun, true)).join(),
        ['c1_cannon', 'c2_large_cannon'].map(gun => '0 ' + Math.round(-10 * Math.max(0, STS.data.weapons[gun].aimTime - 20) / 30)).join())));
    t('an aim that is not finished costs nothing to leave', withRoles(() => eq(penalty('arFire', 'c2_large_cannon', false), '0 0')));

    const arrive = (s, hit) => STS.sim.resolveArrival(s.w, { id: 'p', shooterId: 'a', weaponId: s.gun.id, weaponType: s.gun.type, targetId: 'e', hit, impact: 1, dist: 300, prefRange: 200 });
    t('a craft records the hits it takes, one record per weapon with a count; a miss is not one', () => { const s = make(), e = s.w.byId.get('e');
      arrive(s, false); const none = e.status.hits.length; arrive(s, true); arrive(s, true);
      const h = e.status.hits[0];
      return eq([none, e.status.hits.length, h.shooterId, h.weaponType, h.count, typeof h.result].join(), '0,1,a,c1_cannon,2,string'); });

    const safety = (margin, caution, aggression) => {
      const factors = M().data().tasks.arPosition.action.pointFactors.filter(f => f.id === 'safety' || f.id === 'safetyAggression');
      const s = make(), ctx = Object.assign(M().snapshot(s.w, s.a), { me: s.a });
      ctx.craft = Object.assign({}, ctx.craft);
      Object.assign(s.a.mind.settings, { caution, aggression });
      ctx.enemies = [{ pos: [0, 0], weaponMaxRange: 400 }];
      s.a.config.role = 'combatArtillery';                   // the safe range setting is the Artillery's
      return Math.round(M().evaluate(factors, M().pointContext(ctx, [400 * 1.5 + margin, 0])).total);
    };
    t('Take firing position: the enemy range score is a gradient times caution, plus 5 x aggression', withRoles(() =>
      eq([safety(-500, 1, 0), safety(-300, 1, 0), safety(-100, 1, 0), safety(100, 1, 0), safety(400, 1, 0), safety(-100, 2, 0), safety(-100, 0, 3), safety(-100, 1, 1)].join(),
        '-100,-100,-25,50,50,-50,15,-20')));
  });

  STS.tests.ed = ED;
  STS.tests.extra = (STS.tests.extra || []).concat(groups.map(fn => h => fn(Object.assign({ ED }, h))));

})(typeof globalThis !== 'undefined' ? globalThis : window);
