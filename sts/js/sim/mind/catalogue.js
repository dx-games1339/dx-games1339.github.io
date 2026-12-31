/* What every name in the decision data means (docs/ed/ROLE-BUILDER.md): the validator reads it, and so will the constructor's dropdowns.
   It covers the built names and the ones the unfinished roles still need; "built" is simply "registered" (core.js registries).
   A new input, set, planner or cancel rule gets its entry here first: a test fails for a registered name without one. Pure data.

   Contexts, the things a factor may look at besides the craft itself:
     point      a sample point is being scored          ship       a candidate or listed craft
     part       a candidate power part                  group      one weapon or converter group
     groupTask  the factors of a weapon group task (helpers that are not there while candidates are scored)
     marker     a listed marker */
(function (root) {
  'use strict';
  const STS = root.STS = root.STS || {}, mind = STS.mind;
  const inputs = {}, sets = {}, planners = {}, cancels = {};

  /** Lines of 'id|label'. extra(id) adds or overrides fields. */
  function add(type, needs, lines, extra = {}) {
    for (const line of lines.trim().split('\n')) {
      const [id, label] = line.trim().split('|');
      inputs[id] = Object.assign({ type, needs, label }, extra[id]);
    }
  }

  add('bool', [], `
    always|Always
    craft.recharging|The craft is recharging
    craft.rechargingWhileFiring|The craft is recharging while a weapon with an attack task is actually shooting
    craft.shootingDead|A weapon group is on a target its side has counted dead
    craft.inDanger|The craft is in imminent danger
    craft.inDangerZone|The craft is inside the danger zone of another craft that was recently shot at
    craft.bloomImminent|The craft is in, or heading into, a Reactor Bloom's danger zone
    craft.inBloomZone|The craft is inside a Reactor Bloom's danger zone
    craft.pathIntoBloom|The craft is outside, but its path leads into a Reactor Bloom's danger zone
    craft.explosionThreat|The craft is in a danger zone, or in or heading into a Reactor Bloom's
    craft.energyLow|Energy is below the recharge threshold
    craft.enemyNear|An enemy is too close to stand still
    craft.preservationNeeded|There is something to preserve against
    craft.hasOrder|The craft already has an order
    craft.hasTask|A given task is queued
    craft.chargingUp|The craft is charging up
    craft.hasOtherMove|A move other than drawing energy is queued
    craft.groups.allHaveTargets|Every weapon group has a target
    craft.inCover|The craft is under cover
    craft.depleting|Energy is running down
    craft.lingeringScouted|Staying in an area already scouted
    craft.referenceTarget.exists|There is a target being aimed or fired at
    craft.powerOffWhileRecharging|Idle parts drain the energy being recharged
    craft.inPowerArea|Inside a power draw area
    craft.gettingCharged|A generator is charging the craft
    craft.hasNoShield|The craft has no working shield
    craft.hasSupplyZone|A supply zone marker is placed
    craft.takingFire|Anyone fired at the craft recently
    craft.missionUnderFire|Taking fire with a supply zone marked or reached
    craft.inGeneratorTeam|The craft is in a Team with a generator
    craft.generatorAvailable|An intact ally tagged generator is in no Team
    craft.closeInNeeded|There is a visible ally group or a supply marker to close in on
    craft.closeInAllowed|Something to close in on, and no enemy, nearby ally, move, recharge or danger holds it
    craft.alliesNeedMeNearby|An ally close by is charging or low on energy
    craft.hasAnySupply|Any supply marker is placed
    craft.hasHomeMarker|A home marker is placed
    craft.homeWithoutSupplyZone|A home marker is placed and no supply zone marker is
    craft.hasArrivedZone|An arrived supply marker is placed
    craft.inArrivedZone|Inside the arrived supply zone
    craft.awayFromSupply|Not at the supply point
    craft.allyInDeliveredZone|The allies in need were recently supplied
    craft.energyLowNotReturning|Energy is low and the craft is not going home
    craft.enemyInRadius|An enemy is inside the radius
    craft.moving|The craft is under way
    craft.converterOff|An energy converter is switched off
    craft.lowGeneration|Energy generation is low
    craft.hasGuardTarget|There is a high value asset to guard
    craft.hasCoverZone|The craft has a cover zone
    craft.hasInterceptMarker|An interception marker exists for the asset
    craft.hasYoungInterceptMarker|The interception marker is recent
    craft.hasPositionMarker|A Take position marker is known
    craft.shieldHigh|The shield is high
    craft.wasLastGoal|Goal factors: this goal won the previous thinking cycle`, {
    'craft.closeInNeeded': { settings: ['clusterEnergyShare', 'closeInStart', 'closeInStop', 'closeInStartShare', 'closeInStopShare', 'closeInMinNeed'] },
    'craft.closeInAllowed': { settings: ['clusterEnergyShare', 'closeInStart', 'closeInStop', 'closeInStartShare', 'closeInStopShare', 'closeInMinNeed', 'closeInAlliesWithin', 'closeInEnemyClear'] },
    'craft.alliesNeedMeNearby': { settings: ['closeInAlliesWithin'] },
    'craft.hasOrder': { args: { component: { oneOf: ['hull', 'weaponGroup'] } } },
    'craft.hasTask': { args: { task: { task: true } } },
    'craft.allyInDeliveredZone': { settings: ['clusterEnergyShare'] },
    'craft.chargingUp': { tasks: ['chargeUp', 'restockChargeUp'] },     // task ids the code looks for
    'craft.hasOtherMove': { tasks: ['drawEnergy'] },
  });

  add('number', [], `
    craft.generatorJobScore|Distance to the closest free generator x its authority
    craft.closeChargeWorth|Worth of closing in on the best ally to charge
    craft.enemyThreatShare|Distance to a visible armed enemy, in its weapon ranges (the lowest)
    craft.closestEnemyRangeShare|Distance to the closest armed enemy, in its weapon ranges
    craft.energyFraction|Own energy share
    craft.intelligence|Intelligence
    craft.opportunism|Opportunism
    craft.caution|Caution
    craft.takingFireCaution|Caution, while taking fire
    craft.missionFireCaution|Caution, while taking fire on a supply mission
    craft.allyReachOpportunism|Opportunism, while the allies in need are in enemy weapon reach
    craft.zoneReachOpportunism|Opportunism, while the supply point is in enemy weapon reach
    craft.aggression|Aggression
    craft.focus|Focus
    craft.responsiveness|Responsiveness
    craft.energyIndependence|Energy independence
    craft.authority|Authority
    craft.markerRecency|Time since the last marker
    craft.odds|Odds of winning
    craft.shieldFraction|Own shield share
    craft.focusRange|Distance to the focus enemy, in preferred ranges
    craft.allyCentroidDistance|Distance to the centre of the allies
    craft.referenceTarget.relativeDistance|Distance to the aimed target, in preferred ranges
    craft.powerSourceRange|Travel time to an energy source
    craft.nearestEnemyStandoff|Distance to the nearest enemy, in standoff distances
    craft.allyNeed|How much the allies need charging
    craft.allyDeliveredBorderDistance|Distance of the allies in need from a recent delivery
    craft.generation|Energy generation
    craft.interceptThreat|Enemies approaching the asset
    craft.positionMarkerBorderDistance|Distance to the Take position marker border`, {
    'craft.closeChargeWorth': { settings: ['closeInEnemyClear'] },
    'craft.intelligence': { count: true },                              // may set the number of sample points
    'craft.nearestEnemyStandoff': { settings: ['standoffFraction'] },
    'craft.allyNeed': { settings: ['clusterEnergyShare'] },
    'craft.allyReachOpportunism': { settings: ['clusterEnergyShare'] },
    'craft.allyDeliveredBorderDistance': { settings: ['clusterEnergyShare'] },
  });

  add('number', [], `
    craft.costBalance|Enemy cost against allied cost
    craft.ownCostShare|Own share of the allied cost
    craft.distanceToSafety|Distance still to go to safety`, { 'craft.distanceToSafety': { settings: ['safeRangeFraction'] } });
  add('number', ['point'], `
    point.safetyMargin|Point: distance beyond the safe range
    point.rechargeDistance|Point: distance to the closest recharge marker`, { 'point.safetyMargin': { settings: ['safeRangeFraction'] } });
  add('number', [], `
    craft.artilleryThreat|Nearest threat, in its weapon ranges
    craft.energyConcern|Energy concern or critical level`, { 'craft.artilleryThreat': { settings: ['screenWidth', 'screenedRelief'] }, 'craft.energyConcern': { settings: ['concernEnergy'] } });
  add('bool', [], 'craft.energySourceInArea|A visible Generator or Delivery stands in a power draw area or supply zone');
  add('number', [], 'point.energySourceDistance|Point: distance to the closest visible Generator or Delivery');
  add('bool', [], 'craft.canHuntRival|Enemy artillery is worth hunting', { 'craft.canHuntRival': { settings: ['concernEnergy', 'rivalRangeFraction', 'rivalCostRatio', 'direCostBalance'] } });
  add('bool', ['ship'], 'obj.artilleryRival|Candidate: enemy artillery', { 'obj.artilleryRival': { settings: ['rivalRangeFraction', 'rivalCostRatio'] } });
  add('number', ['ship'], `
    obj.discardedAimTime|Candidate: aim time of a finished aim it would throw away
    obj.stationDistance|Candidate: distance from the craft’s station
    obj.targetCostShare|Candidate: cost against the preferred cost
    obj.cheapness|Candidate: shortfall from the preferred cost`, { 'obj.targetCostShare': { settings: ['preferredTargetCost'] }, 'obj.cheapness': { settings: ['preferredTargetCost'] } });
  add('number', ['point'], 'point.ownRangeShare|Point: distance to the nearest enemy, in own weapon ranges');
  add('bool', ['point'], 'point.screened|Point: an ally is between it and an enemy', { 'point.screened': { settings: ['screenWidth'] } });

  add('bool', ['ship'], `
    obj.canHitMe|Candidate: its weapons reach this craft
    obj.targetingMe|Candidate: aiming at this craft`);

  add('number', ['point'], `
    point.borderDistance|Point: distance to the map border
    point.dangerClearance|Point: distance outside the nearest danger zone
    point.relativeRange|Point: distance to the aimed target, in preferred ranges
    point.nearestEnemyDistance|Point: distance to the nearest enemy
    point.pathEnemyDistance|Point: how close the path passes an enemy
    point.allyCentroidDistance|Point: distance to the centre of the allies
    point.focusRange|Point: distance to the focus enemy, in preferred ranges
    point.nearestAllyDistance|Point: distance to the nearest ally
    point.rallyProgress|Point: progress toward the rally point
    point.enemyZoneDistance|Point: distance to the enemy deployment zone
    point.nearestEnemyStandoff|Point: distance to the nearest enemy, in standoff distances
    point.pathEnemyStandoff|Point: how close the path passes an enemy, in standoff distances
    point.enemyPressure|Point: pressure from nearby enemies
    point.needAllyDistance|Point: distance to the allies in need
    point.powerDrawDistance|Point: distance to the closest power draw marker
    point.teamSupplyDistance|Point: distance to the closest supply marker of a Team partner
    point.enemyReachShare|Point: distance to an enemy, as a share of its reach
    point.supplyProgress|Point: distance gained toward the ally group or supply marker
    point.deliveredBorderDistance|Point: distance to a recent delivery
    point.safeZoneDistance|Point: distance to a safe zone
    point.guardTargetDistance|Point: distance to the guarded asset
    point.ownGuardZoneDistance|Point: distance to the own guard zone
    point.interceptMarkerRange|Point: distance to the interception marker
    point.interceptAssetDistance|Point: distance to the asset to intercept for
    point.advanceProgress|Point: progress toward the assumed enemy
    point.stepLength|Point: length of the step`, {
    'point.nearestEnemyStandoff': { settings: ['standoffFraction'] },
    'point.pathEnemyStandoff': { settings: ['standoffFraction'] },
    'point.needAllyDistance': { settings: ['clusterEnergyShare'] },
    'point.supplyProgress': { settings: ['clusterEnergyShare', 'closeInStart', 'closeInStop', 'closeInStartShare', 'closeInStopShare', 'closeInMinNeed'] },
  });

  add('bool', ['point'], `
    point.inPositionZone|Point: inside a take position zone
    point.inPowerDrawZone|Point: inside a power draw zone
    point.inAsteroids|Point: inside an asteroid field
    point.inDeliveredZone|Point: inside a recent delivery
    point.inOwnGuardZone|Point: inside the own guard zone
    point.inOtherGuardZone|Point: inside another guard zone
    point.inDangerZone|Point: inside a danger zone`);

  add('number', ['ship'], `
    obj.distance|Candidate: distance
    obj.hullCost|Candidate: hull cost
    obj.shipCost|Candidate: ship cost with equipment
    obj.energyFraction|Candidate: energy share
    obj.energyMax|Candidate: battery capacity
    obj.shipCostRatio|Candidate: ship cost against own
    obj.reachOvershoot|Candidate: distance beyond own weapon reach
    obj.killChance|Candidate: chance to destroy it
    obj.danger|Candidate: danger around it
    obj.standoffRange|Candidate: distance, in standoff distances`, {
    'obj.standoffRange': { settings: ['standoffFraction'] },
    'obj.killChance': { settings: ['killEstimateSeconds'] },
    'obj.danger': { settings: ['dangerEnergyFloor', 'dangerLow', 'dangerHigh'] },
  });

  const window = { args: { window: { seconds: true } } };
  add('bool', ['ship'], `
    obj.shotMeWithin|Candidate: shot at this craft recently
    obj.shotAlliesWithin|Candidate: shot at an ally recently
    obj.shotByAllies|Candidate: allies shot at it recently`, { 'obj.shotMeWithin': window, 'obj.shotAlliesWithin': window, 'obj.shotByAllies': window });

  add('number', ['ship', 'group'], `
    obj.hitChanceFromMe|Candidate: hit chance of this group
    obj.interceptValue|Candidate: interception value`);
  add('bool', ['ship', 'group'], `
    obj.alreadyTargeted|Candidate: already targeted by this group
    obj.outOfConverterRange|Candidate: out of converter range`);
  add('bool', ['ship'], 'obj.countedDead|Candidate: counted dead');
  add('number', ['part'], 'obj.energyUpkeep|Part: energy it uses');
  add('number', ['part'], 'obj.transferRate|Part: energy it transfers per second');

  add('bool', ['group'], `
    group.hasTarget|Group: has a target
    group.targetCountedDead|Group: is on a target counted dead
    group.isShooting|Group: a weapon is actually shooting
    group.allFiring|Group: all weapons are firing
    group.hasPoweredWeapon|Group: a weapon is switched on
    group.hasConverter|Group: is an energy converter
    group.isArmed|Group: has a real weapon
    group.orderedOnGoalTarget|Group: already on the goal target
    group.slowerGroupNotOnTarget|Group: a slower group is not on the target yet`);
  add('number', ['group'], 'group.hitChance|Group: hit chance on its target');
  add('bool', ['groupTask'], 'group.bestTargetOrdered|Group: the best target is already ordered');
  add('number', ['groupTask'], 'group.betterTargetGap|Group: a better target is available');

  // ---------- sets: `of` is what the list holds, `needs` the context it can be asked in ----------
  const set = (id, of, label, needs = []) => { sets[id] = { of, label, needs }; };
  set('enemies', 'ship', 'Enemies in the radius');
  set('allies', 'ship', 'Allies in the radius');
  set('enemiesInRadius', 'ship', 'Enemies in the radius (targets)');
  set('markableEnemies', 'ship', 'Damaged or Disabled enemies not yet counted dead');
  set('chargeableAllies', 'ship', 'Allies that are not full and not Damaged or Disabled');
  set('enemiesShootingMe', 'ship', 'Enemies shooting at this craft');
  set('lowPowerAllies', 'ship', 'Allies low on power and not Damaged or Disabled');
  set('dangerZonesContainingPoint', 'ship', 'Craft whose danger zone holds the point', ['point']);
  set('dangerZonesAroundMe', 'ship', 'Recently shot crafts whose danger zone holds this craft');
  set('bloomZonesThreateningMe', 'ship', 'Reactor Blooms whose zone holds this craft or lies on its path');
  set('dangerZonesEnteredToPoint', 'ship', 'Danger zones the way to the point would newly enter', ['point']);
  set('bloomZonesEnteredToPoint', 'ship', 'Reactor Bloom zones the way to the point would newly enter', ['point']);
  set('distantMarkers', 'marker', 'Markers beyond the radius');
  set('distantSafeMarkers', 'marker', 'Scouted safe areas beyond the radius');
  set('distantPositionMarkers', 'marker', 'Take position markers beyond the radius');
  set('distantPowerDrawMarkers', 'marker', 'Power draw areas beyond the radius');
  set('safeMarkers', 'marker', 'Scouted safe areas');
  set('positionMarkers', 'marker', 'Take position markers');
  set('knownPowerDrawMarkers', 'marker', 'Known power draw areas');
  set('powerDrawMarkers', 'marker', 'Power draw areas assigned to this craft');

  // ---------- planners: the component they drive and the fields of their data besides `type` ----------
  const planner = (id, component, label, more) => { planners[id] = Object.assign({ component, label, fields: {} }, more); };
  const sampled = { samples: 'samples', radius: 'evaluation', pointFactors: 'points' };
  planner('moveToSampledPoint', 'hull', 'Move to the best sampled point', { fields: sampled, optional: { around: 'around', positiveOnly: 'flag', minPointScore: 'score' } });
  planner('moveAndClearPowerDraw', 'hull', 'Clear own power draw marks and move to the best sampled point', { fields: sampled, optional: { positiveOnly: 'flag' } });
  planner('pullAwayAndClearPowerDraw', 'hull', 'Clear own power draw marks and take a short step away', { fields: sampled });
  planner('hopTowardSupply', 'hull', 'Hop towards allies or a supply marker', { fields: sampled, optional: { positiveOnly: 'flag' } });
  planner('moveFromDangerZones', 'hull', 'Fly out of danger zones', { fields: { samples: 'samples', pointFactors: 'points' } });
  planner('holdPosition', 'hull', 'Stand still');
  planner('ceasefire', 'weaponGroup', 'Drop the target and end the group\u2019s tasks');
  planner('keepDistanceFromNearestEnemy', 'hull', 'Keep distance from the best scored enemy', { fields: { candidateFactors: 'crafts' } });
  planner('keepDistanceFromEnergySource', 'hull', 'Keep distance from an energy source in a supply area', { fields: { candidateFactors: 'crafts' } });
  planner('closeToAlly', 'hull', 'Close in on the best scored ally to charge it', { fields: { candidateFactors: 'crafts' } });
  planner('moveToPowerDraw', 'hull', 'Move into a power draw area');
  planner('moveToPreferredRange', 'hull', 'Move to the preferred range');
  planner('moveToSupplyZone', 'hull', 'Move to the supply point');
  planner('moveToHomeMarker', 'hull', 'Return to the home marker');
  planner('abortSupplyMission', 'hull', 'Abort the supply mission and go home');
  planner('attackTarget', 'weaponGroup', 'Attack or charge the best candidate', { fields: { candidates: 'candidates', candidateFactors: 'ships' } });
  planner('attackGoalTarget', 'weaponGroup', 'Attack the target of the goal', { goalTarget: true });
  planner('placeMarker', 'marker', 'Mark the area as scouted');
  planner('placeDeadMarker', 'marker', 'Mark a knocked out enemy as counted dead', { fields: { candidateFactors: 'crafts' } });
  planner('placeTeamUpMarker', 'marker', 'Team up with the best scored free generator', { fields: { candidateFactors: 'crafts' } });
  planner('placePowerDrawMark', 'marker', 'Place a power draw marker');
  planner('placeInterceptionMarker', 'marker', 'Place an interception marker', { fields: { candidateFactors: 'crafts' } });
  planner('placeSupplyZone', 'marker', 'Mark a supply zone', { fields: sampled, optional: { around: 'around' } });
  planner('placePositionMarker', 'marker', 'Place a Take position marker', { fields: sampled });
  planner('placeCoverMarker', 'marker', 'Place a cover marker', { fields: Object.assign({ candidateFactors: 'crafts' }, sampled) });
  planner('switchComponent', 'power', 'Switch parts on or off', { fields: { mode: 'mode', candidateFactors: 'parts' } });
  planner('switchBestConverter', 'power', 'Switch the best scored converter on', { fields: { candidateFactors: 'parts' } });

  // ---------- cancel rules: `component` limits where the rule can work (it reads the order's target) ----------
  const cancel = (id, label, more) => { cancels[id] = Object.assign({ label, args: {} }, more); };
  cancel('hitsByGroup', 'After a number of hits', { component: 'weaponGroup', args: { n: { count: true } } });
  cancel('targetGone', 'The target is destroyed, or is an ally that is Damaged or Disabled', { component: 'weaponGroup' });
  cancel('targetOutsideRadius', 'The target left the radius', { component: 'weaponGroup' });
  cancel('recharged', 'Recharged');
  cancel('chargedTo98', 'Charged up');
  cancel('chargeLost', 'The charge was lost');
  cancel('energyAtRetreat', 'Energy is down to the recharge threshold');

  const catalogue = { inputs, sets, planners, cancels };
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  /** The entry of one name, with `built` (there is code for it) and the number arguments of the data; null for an unknown name. */
  function describe(kind, id) {
    if (!has(catalogue, kind) || !has(catalogue[kind], id)) return null;
    const out = Object.assign({ id, built: has(mind.registries[kind], id) }, catalogue[kind][id]);
    const numeric = kind === 'inputs' && mind.data().inputArgs[id];
    if (numeric) out.args = Object.assign({}, out.args, ...numeric.map(p => ({ [p.k]: { number: [p.min, p.max], optional: true, def: p.def, label: p.label, unit: p.unit } })));
    return out;
  }

  Object.assign(mind, { catalogue, describe });
})(typeof globalThis !== 'undefined' ? globalThis : window);
