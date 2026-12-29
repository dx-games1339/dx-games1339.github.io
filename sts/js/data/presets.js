/* Pre-equipped craft offered under Scenario settings > Add a ship. Roles are not carried here: a preset uses a role the game has (sts/roles/ or built in).
   An entry is a file from Ship loadout > Equip > Export JSON: { name, hull: id in STS.data.hulls, equipment: [equipment ids], weaponGroups?: one number per item, config: { role, ... } } */
(function (root) {
  'use strict';
  const STS = root.STS = root.STS || {};
  STS.presets = [
    {"name": "Scout RAPTOR", "hull": "raptor", "equipment": ["c1_medium_cannon", "c1_shield", "c1_battery", "c1_reactor", "c1_battery"], "weaponGroups": [1, 0, 0, 0, 0], "config": {"role": "scout", "intelligence": 25, "evaluationRadius": 2500}},
    {"name": "Intercepter RAPTOR", "hull": "raptor", "equipment": ["c1_medium_cannon", "c1_shield", "c1_battery", "c1_medium_cannon", "c1_reactor", "c1_reactor", "c1_medium_cannon"], "weaponGroups": [1, 0, 0, 2, 0, 0, 3], "config": {"role": "combatScreening", "evaluationRadius": 1500}},
    {"name": "Vanguard RAPTOR", "hull": "raptor", "equipment": ["c1_shield", "c1_battery", "c1_battery", "c1_cannon", "c1_cannon"], "weaponGroups": [0, 0, 0, 1, 1], "config": {"role": "combatVanguard", "evaluationRadius": 1500}},
    {"name": "Stupid Vanguard RAPTOR", "hull": "raptor", "equipment": ["c1_shield", "c1_battery", "c1_battery", "c1_cannon", "c1_cannon"], "weaponGroups": [0, 0, 0, 1, 1], "config": {"role": "combatVanguard", "evaluationRadius": 1000}},
    {"name": "Frontline Light RAPTOR", "hull": "raptor", "equipment": ["c1_medium_cannon", "c1_shield", "c1_battery", "c1_battery", "c1_battery", "c1_cannon", "c1_cannon"], "weaponGroups": [1, 0, 0, 0, 0, 1, 1], "config": {"role": "combatDetachment", "evaluationRadius": 1500}},
    {"name": "Frontline Heavy RAPTOR", "hull": "raptor", "equipment": ["c1_medium_cannon", "c1_medium_cannon", "c1_shield", "c1_shield", "c1_battery"], "weaponGroups": [1, 1, 0, 0, 0], "config": {"role": "combatDetachment", "evaluationRadius": 1500}},
    {"name": "Long-range RAPTOR", "hull": "raptor", "equipment": ["c1_shield", "c2_battery", "c1_large_cannon", "c1_large_cannon"], "weaponGroups": [0, 0, 1, 1], "config": {"role": "skirmisher"}},
    {"name": "Frontline Light Bastion", "hull": "bastion", "equipment": ["c1_medium_cannon", "c1_medium_cannon", "c1_shield", "c1_shield", "c1_large_cannon", "c2_battery", "c1_battery"], "weaponGroups": [1, 1, 0, 0, 1, 0, 0], "config": {"role": "combatDetachment", "evaluationRadius": 1900}},
    {"name": "Frontline Heavy Bastion", "hull": "bastion", "equipment": ["c2_shield", "c2_battery", "c1_medium_cannon", "c1_medium_cannon", "c1_medium_cannon", "c1_cannon", "c1_cannon"], "weaponGroups": [0, 0, 1, 1, 3, 1, 3], "config": {"role": "combatDetachment", "evaluationRadius": 1900}},
    {"name": "Skirmisher Bastion 910", "hull": "bastion", "equipment": ["c1_shield", "c1_reactor", "c1_reactor", "c1_battery", "c1_battery", "c1_large_cannon", "c1_large_cannon", "c1_large_cannon", "c1_reactor", "c1_battery"], "weaponGroups": [0, 0, 0, 0, 0, 1, 1, 1, 0, 0], "config": {"role": "skirmisher", "evaluationRadius": 1900}},
    {"name": "Battery type I", "hull": "bastion", "equipment": ["energy_converter", "c2_battery", "energy_converter", "c1_shield", "c1_reactor", "c1_battery", "c1_battery"], "weaponGroups": [0, 0, 0, 0, 0, 0, 0], "config": {"role": "supplyDelivery", "evaluationRadius": 2600}},
    {"name": "Generator", "hull": "bastion", "equipment": ["energy_converter", "energy_converter", "c2_reactor", "c2_battery", "c1_reactor"], "weaponGroups": [0, 0, 0, 0, 0], "config": {"role": "supplyGenerator", "evaluationRadius": 1500}}
  ];
})(typeof globalThis !== 'undefined' ? globalThis : window);
