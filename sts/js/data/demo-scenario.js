/* The scenario that Launch Demo plays ("Demo Candidate 2"), in the Constructor's scenario file format. To change the demo, replace the
   object below with the contents of a downloaded scenario file. Read by sim/demo.js. */
(function (root) {
  'use strict';
  const STS = root.STS = root.STS || {};
  STS.demoScenario = {
  "format": "sts-construct",
  "version": 2,
  "type": "scenario",
  "name": "Demo Candidate 2",
  "map": {
    "format": "sts-construct",
    "version": 2,
    "type": "map",
    "name": "Open Space",
    "width": 4000,
    "height": 3000,
    "sides": 2,
    "zones": [{"side": "A", "x": 400, "y": 1500, "w": 800, "h": 3000}, {"side": "B", "x": 3600, "y": 1500, "w": 800, "h": 3000}],
    "items": [
      {"kind": "field", "x": 2000, "y": 1110, "size": 600, "count": 120, "level": 0, "shape": "round", "iceShare": 0, "h0": -35, "h1": 235, "highPct": 3, "bigHigh": 1, "small": 52.6, "medium": 31.6, "large": 15.8, "extra": 0, "returns": true},
      {"kind": "field", "x": 2342, "y": 2220, "size": 800, "count": 167, "level": 0, "shape": "round", "iceShare": 0, "h0": -45, "h1": 355, "highPct": 2, "bigHigh": 1, "small": 43.5, "medium": 39, "large": 13.1, "extra": 4.4, "returns": true}
    ]
  },
  "ships": [
    {"hull": "bastion", "team": 1, "x": 2498, "y": 1088, "heading": 180, "equipment": ["c1_cannon", "c1_shield", "c1_reactor", "c1_battery", "c2_battery", "c1_medium_cannon"], "config": {"role": "combatDetachment", "evaluationRadius": 1200}},
    {"hull": "bastion", "team": 1, "x": 2519, "y": 1257, "heading": 180, "equipment": ["c1_cannon", "c1_shield", "c1_reactor", "c1_battery"], "config": {"role": "combatDetachment", "evaluationRadius": 1200}},
    {"hull": "bastion", "team": 1, "x": 2498, "y": 2226, "heading": 180, "equipment": ["c1_cannon", "c1_shield", "c1_reactor", "c1_battery", "c2_medium_cannon", "c1_medium_cannon", "c1_medium_cannon", "c2_battery"], "config": {"role": "frontline", "evaluationRadius": 1200}},
    {"hull": "bastion", "team": 1, "x": 3600, "y": 1740, "heading": 180, "equipment": ["c1_cannon", "c1_shield", "c1_reactor", "c1_battery", "c2_battery", "energy_converter", "energy_converter", "c1_reactor"], "config": {"role": "supplyDelivery", "evaluationRadius": 3200, "defaultTaskDeadline": 160}},
    {"hull": "bastion", "team": 1, "x": 3600, "y": 1670, "heading": 180, "equipment": ["energy_converter", "energy_converter", "c2_reactor", "c2_battery", "c1_reactor"], "config": {"role": "supplyGenerator", "evaluationRadius": 2000}},
    {"hull": "bastion", "team": 0, "x": 400, "y": 1500, "heading": 0, "equipment": ["c1_shield", "c1_reactor", "c2_battery", "c1_battery", "energy_converter", "energy_converter"], "config": {"role": "supplyDelivery", "evaluationRadius": 3200, "defaultTaskDeadline": 160}},
    {"hull": "bastion", "team": 0, "x": 400, "y": 1620, "heading": 0, "equipment": ["c1_battery", "c2_reactor", "c1_battery", "c1_battery", "c1_battery", "energy_converter", "energy_converter"], "config": {"role": "supplyGenerator"}},
    {"hull": "raptor", "team": 0, "x": 1452, "y": 1380, "heading": 0, "equipment": ["c1_shield", "c1_battery", "c1_large_cannon", "c1_battery", "c1_large_cannon", "c1_battery"], "config": {"role": "skirmisher", "evaluationRadius": 1500, "defaultTaskDeadline": 260}},
    {"hull": "raptor", "team": 0, "x": 1416, "y": 1740, "heading": 0, "equipment": ["c1_shield", "c1_battery", "c1_medium_cannon", "c1_medium_cannon", "c1_battery", "c1_battery"], "config": {"role": "combatDetachment"}},
    {"hull": "bastion", "team": 0, "x": 1467, "y": 1849, "heading": 0, "equipment": ["c1_shield", "c1_reactor", "c2_battery", "c1_shield", "c1_medium_cannon", "c1_medium_cannon", "c1_medium_cannon"], "config": {"role": "combatDetachment"}},
    {"hull": "bastion", "team": 0, "x": 1342, "y": 837, "heading": 0, "equipment": ["c2_shield", "c2_battery", "c1_medium_cannon", "c1_medium_cannon", "c1_cannon", "c1_cannon"], "config": {"role": "scout"}},
    {"hull": "bastion", "team": 0, "x": 1467, "y": 2559, "heading": 0, "equipment": ["c1_shield", "c1_reactor", "c2_battery", "c1_shield", "c1_medium_cannon", "c1_medium_cannon", "c1_medium_cannon"], "config": {"role": "combatDetachment"}},
    {"hull": "bastion", "team": 1, "x": 2485, "y": 2586, "heading": 34, "equipment": ["c1_medium_cannon", "c1_medium_cannon", "c1_medium_cannon", "c2_shield", "c2_battery", "c1_medium_cannon", "c1_medium_cannon"], "config": {"role": "skirmisher", "evaluationRadius": 1500, "defaultTaskDeadline": 560}}
  ]
};
})(typeof globalThis !== 'undefined' ? globalThis : window);
