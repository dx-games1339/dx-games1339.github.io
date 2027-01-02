/* The scenario that Launch Demo plays ("STEGADONS2"), in the Constructor's scenario file format. To change the demo, replace the
   object below with the contents of a downloaded scenario file. Read by sim/demo.js. */
(function (root) {
  'use strict';
  const STS = root.STS = root.STS || {};
  STS.demoScenario = {
  "format": "sts-construct",
  "version": 2,
  "type": "scenario",
  "name": "STEGADONS2",
  "map": {
    "format": "sts-construct",
    "version": 2,
    "type": "map",
    "name": "Open Space",
    "width": 4000,
    "height": 3000,
    "sides": 2,
    "zones": [
      {
        "side": "A",
        "x": 400,
        "y": 1500,
        "w": 800,
        "h": 3000
      },
      {
        "side": "B",
        "x": 3600,
        "y": 1500,
        "w": 800,
        "h": 3000
      }
    ],
    "items": [
      {
        "kind": "field",
        "x": 2000,
        "y": 1110,
        "size": 600,
        "count": 120,
        "level": 0,
        "shape": "round",
        "iceShare": 0,
        "h0": -35,
        "h1": 235,
        "highPct": 3,
        "bigHigh": 1,
        "small": 52.6,
        "medium": 31.6,
        "large": 15.8,
        "extra": 0,
        "returns": true
      },
      {
        "kind": "field",
        "x": 2342,
        "y": 2220,
        "size": 800,
        "count": 167,
        "level": 0,
        "shape": "round",
        "iceShare": 0,
        "h0": -45,
        "h1": 355,
        "highPct": 2,
        "bigHigh": 1,
        "small": 43.5,
        "medium": 39,
        "large": 13.1,
        "extra": 4.4,
        "returns": true
      }
    ]
  },
  "ships": [
    {
      "hull": "bastion",
      "team": 1,
      "x": 2498,
      "y": 1088,
      "heading": 180,
      "equipment": [
        "c1_cannon",
        "c1_shield",
        "c1_reactor",
        "c1_battery",
        "c2_battery",
        "c1_medium_cannon"
      ],
      "config": {
        "role": "combatDetachment",
        "evaluationRadius": 1200
      }
    },
    {
      "hull": "bastion",
      "team": 1,
      "x": 2519,
      "y": 1257,
      "heading": 180,
      "equipment": [
        "c1_cannon",
        "c1_shield",
        "c1_reactor",
        "c1_battery"
      ],
      "config": {
        "role": "combatDetachment",
        "evaluationRadius": 1200
      }
    },
    {
      "hull": "bastion",
      "team": 1,
      "x": 2498,
      "y": 2226,
      "heading": 180,
      "equipment": [
        "c1_cannon",
        "c1_shield",
        "c1_reactor",
        "c1_battery",
        "c2_medium_cannon",
        "c1_medium_cannon",
        "c1_medium_cannon",
        "c2_battery"
      ],
      "config": {
        "role": "frontline",
        "evaluationRadius": 1200
      }
    },
    {
      "hull": "bastion",
      "team": 1,
      "x": 3600,
      "y": 1740,
      "heading": 180,
      "equipment": [
        "c1_cannon",
        "c1_shield",
        "c1_reactor",
        "c1_battery",
        "c2_battery",
        "energy_converter",
        "energy_converter",
        "c1_reactor"
      ],
      "config": {
        "role": "supplyDelivery",
        "evaluationRadius": 3200,
        "defaultTaskDeadline": 160
      }
    },
    {
      "hull": "bastion",
      "team": 1,
      "x": 3600,
      "y": 1670,
      "heading": 180,
      "equipment": [
        "energy_converter",
        "energy_converter",
        "c2_reactor",
        "c2_battery",
        "c1_reactor"
      ],
      "config": {
        "role": "supplyGenerator",
        "evaluationRadius": 2000
      }
    },
    {
      "hull": "bastion",
      "team": 0,
      "x": 400,
      "y": 1500,
      "heading": 0,
      "equipment": [
        "c1_shield",
        "c1_reactor",
        "c2_battery",
        "c1_battery",
        "energy_converter",
        "energy_converter"
      ],
      "config": {
        "role": "supplyDelivery",
        "evaluationRadius": 3200,
        "defaultTaskDeadline": 160
      }
    },
    {
      "hull": "bastion",
      "team": 0,
      "x": 400,
      "y": 1620,
      "heading": 0,
      "equipment": [
        "c1_battery",
        "c2_reactor",
        "c1_battery",
        "c1_battery",
        "c1_battery",
        "energy_converter",
        "energy_converter"
      ],
      "config": {
        "role": "supplyGenerator"
      }
    },
    {
      "hull": "raptor",
      "team": 0,
      "x": 1452,
      "y": 1380,
      "heading": 0,
      "equipment": [
        "c1_shield",
        "c1_battery",
        "c1_large_cannon",
        "c1_battery",
        "c1_large_cannon",
        "c1_battery"
      ],
      "config": {
        "role": "skirmisher",
        "evaluationRadius": 1500,
        "defaultTaskDeadline": 260
      }
    },
    {
      "hull": "raptor",
      "team": 0,
      "x": 1416,
      "y": 1740,
      "heading": 0,
      "equipment": [
        "c1_shield",
        "c1_battery",
        "c1_medium_cannon",
        "c1_medium_cannon",
        "c1_battery",
        "c1_battery"
      ],
      "config": {
        "role": "combatDetachment"
      }
    },
    {
      "hull": "bastion",
      "team": 0,
      "x": 1467,
      "y": 1849,
      "heading": 0,
      "equipment": [
        "c1_shield",
        "c1_reactor",
        "c2_battery",
        "c1_shield",
        "c1_medium_cannon",
        "c1_medium_cannon",
        "c1_medium_cannon"
      ],
      "config": {
        "role": "combatDetachment"
      }
    },
    {
      "hull": "bastion",
      "team": 0,
      "x": 1342,
      "y": 837,
      "heading": 0,
      "equipment": [
        "c2_shield",
        "c2_battery",
        "c1_medium_cannon",
        "c1_medium_cannon",
        "c1_cannon",
        "c1_cannon"
      ],
      "config": {
        "role": "scout"
      }
    },
    {
      "hull": "bastion",
      "team": 0,
      "x": 1467,
      "y": 2559,
      "heading": 0,
      "equipment": [
        "c1_shield",
        "c1_reactor",
        "c2_battery",
        "c1_shield",
        "c1_medium_cannon",
        "c1_medium_cannon",
        "c1_medium_cannon"
      ],
      "config": {
        "role": "combatDetachment"
      }
    },
    {
      "hull": "bastion",
      "team": 1,
      "x": 2485,
      "y": 2586,
      "heading": 34,
      "equipment": [
        "c1_medium_cannon",
        "c1_medium_cannon",
        "c1_medium_cannon",
        "c2_shield",
        "c2_battery",
        "c1_medium_cannon",
        "c1_medium_cannon"
      ],
      "config": {
        "role": "skirmisher",
        "evaluationRadius": 1500,
        "defaultTaskDeadline": 560
      }
    },
    {
      "hull": "bastion",
      "team": 1,
      "x": 3537,
      "y": 1980,
      "heading": 0,
      "equipment": [
        "c2_battery",
        "c1_reactor",
        "c1_battery",
        "c2_battery",
        "c2_large_cannon"
      ],
      "weaponGroups": [
        0,
        0,
        0,
        0,
        1
      ],
      "config": {
        "role": "combatArtillery",
        "minFireEnergy": 1,
        "evaluationRadius": 2900
      }
    },
    {
      "hull": "bastion",
      "team": 0,
      "x": 383,
      "y": 1860,
      "heading": 0,
      "equipment": [
        "c2_battery",
        "c2_large_cannon",
        "c1_battery",
        "c1_battery",
        "c1_reactor",
        "c1_reactor",
        "c1_reactor"
      ],
      "weaponGroups": [
        0,
        1,
        0,
        0,
        0,
        0,
        0
      ],
      "config": {
        "role": "combatArtillery",
        "minFireEnergy": 1,
        "evaluationRadius": 2900
      }
    },
    {
      "hull": "stegadon",
      "team": 0,
      "equipment": [
        "c1_cannon",
        "c3_shield",
        "c3_reactor",
        "c3_battery",
        "c3_chaingun",
        "c3_chaingun",
        "c3_chaingun",
        "c1_large_cannon",
        "c1_large_cannon",
        "c1_large_cannon"
      ],
      "config": {
        "role": "skirmisher",
        "evaluationRadius": 1700,
        "intelligence": 30,
        "defaultTaskDeadline": 650
      },
      "x": 936,
      "y": 1553,
      "heading": 0,
      "placement": [
        "exterior",
        "interior",
        "interior",
        "interior",
        "exterior",
        "exterior",
        "exterior",
        "exterior",
        "exterior",
        "exterior"
      ],
      "weaponGroups": [
        2,
        0,
        0,
        0,
        3,
        3,
        3,
        1,
        1,
        1
      ]
    },
    {
      "hull": "stegadon",
      "team": 1,
      "equipment": [
        "c1_cannon",
        "c3_shield",
        "c3_reactor",
        "c3_battery",
        "c1_large_cannon",
        "c1_large_cannon",
        "c1_large_cannon",
        "c3_shield",
        "c3_reactor",
        "c1_large_cannon",
        "c1_large_cannon",
        "c1_large_cannon",
        "c3_large_cannon",
        "c3_large_cannon"
      ],
      "config": {
        "role": "combatDetachment",
        "evaluationRadius": 1700,
        "intelligence": 30,
        "defaultTaskDeadline": 650
      },
      "x": 3196,
      "y": 1623,
      "heading": 0,
      "placement": [
        "exterior",
        "interior",
        "interior",
        "interior",
        "exterior",
        "exterior",
        "exterior",
        "interior",
        "interior",
        "exterior",
        "exterior",
        "exterior",
        "interior",
        "interior"
      ],
      "weaponGroups": [
        1,
        0,
        0,
        0,
        1,
        1,
        1,
        0,
        0,
        3,
        3,
        3,
        4,
        4
      ]
    }
  ],
  "roles": [
    {
      "format": "sts-role",
      "version": 1,
      "role": {
        "id": "combatArtillery",
        "name": "Combat: Artillery",
        "tags": [
          "combat",
          "artillery"
        ],
        "goals": [
          "arSelfPreserve",
          "arPower",
          "arBombard",
          "arStandBy"
        ],
        "needs": [
          "weapon"
        ],
        "hint": "Fires from long range, keeps out of enemy reach and hunts enemy artillery."
      },
      "settings": {
        "preferredTargetCost": 300,
        "screenWidth": 250,
        "screenedRelief": 1.3,
        "concernEnergy": 0.5,
        "rivalRangeFraction": 0.8,
        "rivalCostRatio": 1.5,
        "direCostBalance": 3,
        "safeRangeFraction": 1.5,
        "fireRangeFraction": 0.85,
        "standoffFraction": 0.85
      },
      "goals": {
        "arSelfPreserve": {
          "id": "arSelfPreserve",
          "name": "Self preserving",
          "category": "maintenance",
          "tasks": [
            "arRetreat",
            "arDefend",
            "arAvoidExplosions"
          ],
          "factors": [
            {
              "id": "noEnemy",
              "label": "No enemy in the radius",
              "kind": "countZero",
              "query": "enemies",
              "value": -100,
              "waivedWhen": "craft.explosionThreat"
            },
            {
              "id": "threat",
              "label": "Enemy could soon fire on me",
              "kind": "curveOf",
              "input": "craft.artilleryThreat",
              "points": [
                [
                  1,
                  60
                ],
                [
                  1.5,
                  20
                ],
                [
                  1.7,
                  -100
                ]
              ],
              "whenMissing": -100,
              "waivedWhen": "craft.explosionThreat"
            },
            {
              "id": "caution",
              "label": "Caution",
              "kind": "curveOf",
              "input": "craft.caution",
              "points": [
                [
                  0,
                  -25
                ],
                [
                  1,
                  0
                ],
                [
                  3,
                  30
                ]
              ]
            },
            {
              "id": "aggression",
              "label": "Aggression",
              "kind": "curveOf",
              "input": "craft.aggression",
              "points": [
                [
                  0,
                  10
                ],
                [
                  1,
                  0
                ],
                [
                  3,
                  -30
                ]
              ]
            },
            {
              "id": "focus",
              "label": "Stays on its goal",
              "kind": "flat",
              "input": "craft.wasLastGoal",
              "value": 10,
              "scaleBy": "craft.focus"
            },
            {
              "id": "dangerZone",
              "label": "In danger zone",
              "kind": "flat",
              "input": "craft.inDangerZone",
              "value": 5
            },
            {
              "id": "bloomImminent",
              "label": "Reactor bloom imminent",
              "kind": "flat",
              "input": "craft.bloomImminent",
              "value": 120
            },
            {
              "id": "recharging",
              "label": "Currently recharging",
              "kind": "flat",
              "input": "craft.inPowerArea",
              "value": -25
            }
          ]
        },
        "arPower": {
          "id": "arPower",
          "name": "Power management",
          "category": "maintenance",
          "tasks": [
            "arRechargeAtSource",
            "arRecharge",
            "arRestore",
            "arPowerFire"
          ],
          "factors": [
            {
              "id": "energy",
              "label": "Energy concern",
              "kind": "curveOf",
              "input": "craft.energyConcern",
              "points": [
                [
                  1,
                  0
                ],
                [
                  2,
                  85
                ]
              ]
            },
            {
              "id": "recharging",
              "label": "Recharging",
              "kind": "flat",
              "input": "craft.recharging",
              "value": 20
            },
            {
              "id": "independence",
              "label": "Energy independence",
              "kind": "curveOf",
              "input": "craft.energyIndependence",
              "points": [
                [
                  0,
                  25
                ],
                [
                  1,
                  0
                ],
                [
                  3,
                  -20
                ]
              ]
            },
            {
              "id": "focus",
              "label": "Stays on its goal",
              "kind": "flat",
              "input": "craft.wasLastGoal",
              "value": 10,
              "scaleBy": "craft.focus"
            }
          ]
        },
        "arBombard": {
          "id": "arBombard",
          "name": "Bombard",
          "category": "aggression",
          "tasks": [
            "arHold",
            "arPosition",
            "arFire"
          ],
          "factors": [
            {
              "id": "noEnemy",
              "label": "No enemy in the radius",
              "kind": "countZero",
              "query": "enemies",
              "value": -100
            },
            {
              "id": "base",
              "label": "A target to bombard",
              "kind": "flat",
              "input": "always",
              "value": 30
            },
            {
              "id": "energy",
              "label": "Cannot fire",
              "kind": "curveOf",
              "input": "craft.energyConcern",
              "points": [
                [
                  1,
                  0
                ],
                [
                  2,
                  -100
                ]
              ]
            },
            {
              "id": "rival",
              "label": "Enemy artillery",
              "kind": "flat",
              "input": "craft.canHuntRival",
              "value": 20
            },
            {
              "id": "aggression",
              "label": "Aggression",
              "kind": "curveOf",
              "input": "craft.aggression",
              "points": [
                [
                  0,
                  -10
                ],
                [
                  1,
                  0
                ],
                [
                  3,
                  25
                ]
              ]
            },
            {
              "id": "opportunism",
              "label": "Opportunism",
              "kind": "curveOf",
              "input": "craft.opportunism",
              "points": [
                [
                  0,
                  -5
                ],
                [
                  1,
                  0
                ],
                [
                  3,
                  15
                ]
              ]
            },
            {
              "id": "focus",
              "label": "Stays on its goal",
              "kind": "flat",
              "input": "craft.wasLastGoal",
              "value": 10,
              "scaleBy": "craft.focus"
            }
          ]
        },
        "arStandBy": {
          "id": "arStandBy",
          "name": "Stand by",
          "category": "maintenance",
          "tasks": [
            "arStandBy"
          ],
          "factors": [
            {
              "id": "base",
              "label": "Wait for an engagement",
              "kind": "flat",
              "input": "always",
              "value": 15
            },
            {
              "id": "focus",
              "label": "Stays on its goal",
              "kind": "flat",
              "input": "craft.wasLastGoal",
              "value": 10,
              "scaleBy": "craft.focus"
            }
          ]
        }
      },
      "tasks": {
        "arRetreat": {
          "id": "arRetreat",
          "name": "Retreat",
          "category": "movement",
          "component": "hull",
          "deadline": "default",
          "replaces": true,
          "cancelWhen": [],
          "factors": [
            {
              "id": "base",
              "label": "Base",
              "kind": "flat",
              "input": "always",
              "value": 60
            },
            {
              "id": "already",
              "label": "Already doing it",
              "kind": "flat",
              "input": "craft.hasTask",
              "value": -100,
              "args": {
                "task": "arRetreat"
              }
            }
          ],
          "action": {
            "type": "moveToSampledPoint",
            "samples": {
              "input": "craft.intelligence"
            },
            "radius": "evaluation",
            "pointFactors": [
              {
                "id": "safety",
                "label": "Outside enemy range",
                "kind": "curveOf",
                "input": "point.safetyMargin",
                "points": [
                  [
                    -300,
                    -100
                  ],
                  [
                    -1,
                    -20
                  ],
                  [
                    0,
                    40
                  ],
                  [
                    100,
                    60
                  ]
                ],
                "whenMissing": 0
              },
              {
                "id": "behind",
                "label": "Allies in between",
                "kind": "flat",
                "input": "point.screened",
                "value": 30
              },
              {
                "id": "step",
                "label": "Short way",
                "kind": "curveOf",
                "input": "point.stepLength",
                "points": [
                  [
                    0,
                    10
                  ],
                  [
                    1000,
                    -10
                  ]
                ],
                "whenMissing": 0
              }
            ]
          }
        },
        "arDefend": {
          "id": "arDefend",
          "name": "Defensive fire",
          "category": "aggression",
          "component": "weaponGroup",
          "deadline": "default",
          "replaces": false,
          "cancelWhen": [
            {
              "id": "targetGone"
            },
            {
              "id": "targetOutsideRadius"
            }
          ],
          "factors": [
            {
              "id": "shootingDead",
              "label": "Currently shooting dead target",
              "kind": "flat",
              "input": "group.targetCountedDead",
              "value": 30
            },
            {
              "id": "base",
              "label": "Base",
              "kind": "flat",
              "input": "always",
              "value": 30
            },
            {
              "id": "ordered",
              "label": "Already on it",
              "kind": "flat",
              "input": "group.bestTargetOrdered",
              "value": -100
            }
          ],
          "action": {
            "type": "attackTarget",
            "candidates": "enemiesInRadius",
            "candidateFactors": [
              {
                "id": "deadTarget",
                "label": "Dead target",
                "kind": "flat",
                "input": "obj.countedDead",
                "value": -60
              },
              {
                "id": "near",
                "label": "Close enemy",
                "kind": "curveOf",
                "input": "obj.distance",
                "points": [
                  [
                    0,
                    60
                  ],
                  [
                    1500,
                    0
                  ]
                ]
              },
              {
                "id": "canHit",
                "label": "Its weapons reach me",
                "kind": "flat",
                "input": "obj.canHitMe",
                "value": 30
              },
              {
                "id": "hit",
                "label": "Hit chance",
                "kind": "curveOf",
                "input": "obj.hitChanceFromMe",
                "points": [
                  [
                    0,
                    0
                  ],
                  [
                    1,
                    25
                  ]
                ]
              },
              {
                "id": "aimLost",
                "label": "Throws away a finished aim",
                "kind": "curveOf",
                "input": "obj.discardedAimTime",
                "points": [
                  [
                    20,
                    0
                  ],
                  [
                    50,
                    -10
                  ]
                ],
                "whenMissing": 0
              }
            ]
          }
        },
        "arRecharge": {
          "id": "arRecharge",
          "name": "Go recharge",
          "category": "movement",
          "component": "hull",
          "deadline": "default",
          "replaces": true,
          "cancelWhen": [
            {
              "id": "recharged"
            }
          ],
          "factors": [
            {
              "id": "base",
              "label": "Base",
              "kind": "flat",
              "input": "always",
              "value": 20
            },
            {
              "id": "independence",
              "label": "Energy independence",
              "kind": "curveOf",
              "input": "craft.energyIndependence",
              "points": [
                [
                  0,
                  40
                ],
                [
                  1,
                  20
                ],
                [
                  3,
                  -30
                ]
              ]
            },
            {
              "id": "source",
              "label": "Power source known",
              "kind": "curveOf",
              "input": "craft.powerSourceRange",
              "points": [
                [
                  0,
                  10
                ],
                [
                  60,
                  0
                ]
              ],
              "whenMissing": -100
            },
            {
              "id": "already",
              "label": "Already doing it",
              "kind": "flat",
              "input": "craft.hasTask",
              "value": -100,
              "args": {
                "task": "arRecharge"
              }
            },
            {
              "id": "sourceThere",
              "label": "An energy source stands ready",
              "kind": "flat",
              "input": "craft.energySourceInArea",
              "value": -100
            }
          ],
          "action": {
            "type": "moveToSampledPoint",
            "samples": {
              "input": "craft.intelligence"
            },
            "radius": "evaluation",
            "pointFactors": [
              {
                "id": "source",
                "label": "Near a power source",
                "kind": "curveOf",
                "input": "point.rechargeDistance",
                "points": [
                  [
                    0,
                    100
                  ],
                  [
                    600,
                    0
                  ]
                ],
                "whenMissing": 0
              },
              {
                "id": "safety",
                "label": "Outside enemy range",
                "kind": "curveOf",
                "input": "point.safetyMargin",
                "points": [
                  [
                    -300,
                    -100
                  ],
                  [
                    -1,
                    -20
                  ],
                  [
                    0,
                    40
                  ],
                  [
                    100,
                    60
                  ]
                ],
                "whenMissing": 0
              },
              {
                "id": "behind",
                "label": "Allies in between",
                "kind": "flat",
                "input": "point.screened",
                "value": 30
              }
            ]
          },
          "countsAs": "drawEnergy"
        },
        "arRestore": {
          "id": "arRestore",
          "name": "Restore in place",
          "category": "movement",
          "component": "hull",
          "deadline": "default",
          "replaces": true,
          "cancelWhen": [
            {
              "id": "recharged"
            }
          ],
          "factors": [
            {
              "id": "base",
              "label": "Base",
              "kind": "flat",
              "input": "always",
              "value": 10
            },
            {
              "id": "generation",
              "label": "Has generation",
              "kind": "curveOf",
              "input": "craft.generation",
              "points": [
                [
                  0,
                  -100
                ],
                [
                  0.01,
                  0
                ]
              ]
            },
            {
              "id": "independence",
              "label": "Energy independence",
              "kind": "curveOf",
              "input": "craft.energyIndependence",
              "points": [
                [
                  0,
                  -10
                ],
                [
                  1,
                  15
                ],
                [
                  3,
                  50
                ]
              ]
            },
            {
              "id": "already",
              "label": "Already doing it",
              "kind": "flat",
              "input": "craft.hasTask",
              "value": -100,
              "args": {
                "task": "arRestore"
              }
            },
            {
              "id": "goingElsewhere",
              "label": "Already doing it",
              "kind": "flat",
              "input": "craft.hasTask",
              "value": -100,
              "args": {
                "task": "arRecharge"
              }
            },
            {
              "id": "goingToSource",
              "label": "Already doing it",
              "kind": "flat",
              "input": "craft.hasTask",
              "value": -100,
              "args": {
                "task": "arRechargeAtSource"
              }
            }
          ],
          "action": {
            "type": "moveToSampledPoint",
            "samples": {
              "input": "craft.intelligence"
            },
            "radius": "evaluation",
            "pointFactors": [
              {
                "id": "safety",
                "label": "Outside enemy range",
                "kind": "curveOf",
                "input": "point.safetyMargin",
                "points": [
                  [
                    -300,
                    -100
                  ],
                  [
                    -1,
                    -20
                  ],
                  [
                    0,
                    40
                  ],
                  [
                    100,
                    60
                  ]
                ],
                "whenMissing": 0
              },
              {
                "id": "behind",
                "label": "Allies in between",
                "kind": "flat",
                "input": "point.screened",
                "value": 30
              },
              {
                "id": "step",
                "label": "Short way",
                "kind": "curveOf",
                "input": "point.stepLength",
                "points": [
                  [
                    0,
                    10
                  ],
                  [
                    1000,
                    -10
                  ]
                ],
                "whenMissing": 0
              }
            ]
          }
        },
        "arPosition": {
          "id": "arPosition",
          "name": "Take firing position",
          "category": "movement",
          "component": "hull",
          "deadline": "default",
          "replaces": true,
          "cancelWhen": [],
          "factors": [
            {
              "id": "base",
              "label": "Base",
              "kind": "flat",
              "input": "always",
              "value": 30
            },
            {
              "id": "already",
              "label": "Already doing it",
              "kind": "flat",
              "input": "craft.hasTask",
              "value": -100,
              "args": {
                "task": "arPosition"
              }
            },
            {
              "id": "goodRange",
              "label": "At a good firing distance",
              "kind": "curveOf",
              "input": "craft.nearestEnemyStandoff",
              "points": [
                [
                  0.59,
                  0
                ],
                [
                  0.6,
                  -100
                ],
                [
                  1,
                  -100
                ],
                [
                  1.01,
                  0
                ]
              ],
              "whenMissing": 0
            }
          ],
          "action": {
            "type": "moveToSampledPoint",
            "samples": {
              "input": "craft.intelligence"
            },
            "radius": "evaluation",
            "pointFactors": [
              {
                "id": "range",
                "label": "Firing distance",
                "kind": "curveOf",
                "input": "point.ownRangeShare",
                "points": [
                  [
                    0,
                    -40
                  ],
                  [
                    0.5,
                    10
                  ],
                  [
                    0.85,
                    40
                  ],
                  [
                    1,
                    30
                  ],
                  [
                    1.2,
                    -40
                  ],
                  [
                    2,
                    -80
                  ]
                ],
                "whenMissing": 0
              },
              {
                "id": "far",
                "label": "Caution: farther",
                "kind": "curveOf",
                "input": "point.ownRangeShare",
                "points": [
                  [
                    0.5,
                    -15
                  ],
                  [
                    1,
                    10
                  ],
                  [
                    1.01,
                    0
                  ]
                ],
                "scaleBy": "craft.caution",
                "whenMissing": 0
              },
              {
                "id": "closer",
                "label": "Opportunism: better hit chance",
                "kind": "curveOf",
                "input": "point.ownRangeShare",
                "points": [
                  [
                    0.5,
                    20
                  ],
                  [
                    1,
                    0
                  ]
                ],
                "scaleBy": "craft.opportunism",
                "whenMissing": 0
              },
              {
                "id": "eager",
                "label": "Aggression: better hit chance",
                "kind": "curveOf",
                "input": "point.ownRangeShare",
                "points": [
                  [
                    0.5,
                    8
                  ],
                  [
                    1,
                    0
                  ]
                ],
                "scaleBy": "craft.aggression",
                "whenMissing": 0
              },
              {
                "id": "safety",
                "label": "Outside enemy range",
                "kind": "curveOf",
                "input": "point.safetyMargin",
                "points": [
                  [
                    -300,
                    -100
                  ],
                  [
                    100,
                    50
                  ]
                ],
                "whenMissing": 0,
                "scaleBy": "craft.caution"
              },
              {
                "id": "safetyAggression",
                "label": "Aggression: flat",
                "kind": "flat",
                "input": "always",
                "value": 5,
                "scaleBy": "craft.aggression"
              },
              {
                "id": "behind",
                "label": "Allies in between",
                "kind": "flat",
                "input": "point.screened",
                "value": 30
              },
              {
                "id": "allySource",
                "label": "Near an allied energy source",
                "kind": "curveOf",
                "input": "point.energySourceDistance",
                "points": [
                  [
                    0,
                    25
                  ],
                  [
                    600,
                    0
                  ]
                ],
                "whenMissing": 0
              },
              {
                "id": "step",
                "label": "Short way",
                "kind": "curveOf",
                "input": "point.stepLength",
                "points": [
                  [
                    0,
                    10
                  ],
                  [
                    1000,
                    -10
                  ]
                ],
                "whenMissing": 0
              }
            ]
          }
        },
        "arFire": {
          "id": "arFire",
          "name": "Fire",
          "category": "aggression",
          "component": "weaponGroup",
          "deadline": "default",
          "replaces": true,
          "cancelWhen": [
            {
              "id": "targetGone"
            },
            {
              "id": "targetOutsideRadius"
            }
          ],
          "factors": [
            {
              "id": "shootingDead",
              "label": "Currently shooting dead target",
              "kind": "flat",
              "input": "group.targetCountedDead",
              "value": 30
            },
            {
              "id": "base",
              "label": "Base",
              "kind": "flat",
              "input": "always",
              "value": 40
            },
            {
              "id": "ordered",
              "label": "Best target already ordered",
              "kind": "flat",
              "input": "group.bestTargetOrdered",
              "value": -100
            },
            {
              "id": "idle",
              "label": "No target yet",
              "kind": "flat",
              "input": "group.hasTarget",
              "value": 20,
              "not": true
            }
          ],
          "action": {
            "type": "attackTarget",
            "candidates": "enemiesInRadius",
            "candidateFactors": [
              {
                "id": "deadTarget",
                "label": "Dead target",
                "kind": "flat",
                "input": "obj.countedDead",
                "value": -60
              },
              {
                "id": "rival",
                "label": "Enemy artillery",
                "kind": "flat",
                "input": "obj.artilleryRival",
                "value": 80
              },
              {
                "id": "preferred",
                "label": "At or above preferred cost",
                "kind": "curveOf",
                "input": "obj.targetCostShare",
                "points": [
                  [
                    0.99,
                    0
                  ],
                  [
                    1,
                    20
                  ]
                ]
              },
              {
                "id": "cheap",
                "label": "Cheaper than preferred",
                "kind": "curveOf",
                "input": "obj.cheapness",
                "points": [
                  [
                    0,
                    0
                  ],
                  [
                    1,
                    -60
                  ]
                ]
              },
              {
                "id": "costly",
                "label": "Costlier",
                "kind": "curveOf",
                "input": "obj.targetCostShare",
                "points": [
                  [
                    1,
                    0
                  ],
                  [
                    3,
                    15
                  ]
                ],
                "scaleBy": "craft.opportunism"
              },
              {
                "id": "hit",
                "label": "Hit chance",
                "kind": "curveOf",
                "input": "obj.hitChanceFromMe",
                "points": [
                  [
                    0,
                    -100
                  ],
                  [
                    0.01,
                    0
                  ],
                  [
                    1,
                    30
                  ]
                ]
              },
              {
                "id": "aimLost",
                "label": "Throws away a finished aim",
                "kind": "curveOf",
                "input": "obj.discardedAimTime",
                "points": [
                  [
                    20,
                    0
                  ],
                  [
                    50,
                    -10
                  ]
                ],
                "whenMissing": 0
              }
            ]
          }
        },
        "arStandBy": {
          "id": "arStandBy",
          "name": "Go to standby spot",
          "category": "movement",
          "component": "hull",
          "deadline": "default",
          "replaces": false,
          "cancelWhen": [],
          "factors": [
            {
              "id": "base",
              "label": "Base",
              "kind": "flat",
              "input": "always",
              "value": 20
            },
            {
              "id": "already",
              "label": "Already doing it",
              "kind": "flat",
              "input": "craft.hasTask",
              "value": -100,
              "args": {
                "task": "arStandBy"
              }
            }
          ],
          "action": {
            "type": "moveToSampledPoint",
            "samples": {
              "input": "craft.intelligence"
            },
            "radius": "evaluation",
            "pointFactors": [
              {
                "id": "safety",
                "label": "Outside enemy range",
                "kind": "curveOf",
                "input": "point.safetyMargin",
                "points": [
                  [
                    -300,
                    -100
                  ],
                  [
                    -1,
                    -20
                  ],
                  [
                    0,
                    40
                  ],
                  [
                    100,
                    60
                  ]
                ],
                "whenMissing": 0
              },
              {
                "id": "source",
                "label": "Near a power source",
                "kind": "curveOf",
                "input": "point.rechargeDistance",
                "points": [
                  [
                    0,
                    30
                  ],
                  [
                    600,
                    0
                  ]
                ],
                "whenMissing": 0
              },
              {
                "id": "tether",
                "label": "Stays tied to power",
                "kind": "curveOf",
                "input": "point.rechargeDistance",
                "points": [
                  [
                    0,
                    30
                  ],
                  [
                    1500,
                    -30
                  ]
                ],
                "whenMissing": 0
              },
              {
                "id": "allies",
                "label": "Near allies",
                "kind": "curveOf",
                "input": "point.allyCentroidDistance",
                "points": [
                  [
                    0,
                    25
                  ],
                  [
                    800,
                    0
                  ]
                ],
                "whenMissing": 0
              },
              {
                "id": "behind",
                "label": "Allies in between",
                "kind": "flat",
                "input": "point.screened",
                "value": 30
              },
              {
                "id": "step",
                "label": "Short way",
                "kind": "curveOf",
                "input": "point.stepLength",
                "points": [
                  [
                    0,
                    10
                  ],
                  [
                    1000,
                    -10
                  ]
                ],
                "whenMissing": 0
              }
            ]
          }
        },
        "arAvoidExplosions": {
          "id": "arAvoidExplosions",
          "name": "Avoid explosions",
          "category": "maintenance",
          "component": "hull",
          "deadline": "default",
          "replaces": true,
          "cancelWhen": [],
          "factors": [
            {
              "id": "zone",
              "label": "In danger zone",
              "kind": "flat",
              "input": "craft.inDangerZone",
              "value": 40
            },
            {
              "id": "energyLow",
              "label": "Needs recharging",
              "kind": "flat",
              "input": "craft.energyLow",
              "value": -50
            },
            {
              "id": "bloomZone",
              "label": "In a reactor bloom zone",
              "kind": "flat",
              "input": "craft.inBloomZone",
              "value": 120
            },
            {
              "id": "bloomPath",
              "label": "Path leads into a reactor bloom",
              "kind": "flat",
              "input": "craft.pathIntoBloom",
              "value": 120
            }
          ],
          "action": {
            "type": "moveFromDangerZones",
            "samples": {
              "input": "craft.intelligence"
            },
            "pointFactors": [
              {
                "id": "zoneDistance",
                "label": "Distance from danger zone centres",
                "kind": "curve",
                "query": "dangerZonesAroundMe",
                "points": [
                  [
                    0,
                    0
                  ],
                  [
                    2000,
                    200
                  ]
                ]
              },
              {
                "id": "bloomDistance",
                "label": "Distance from reactor bloom centres",
                "kind": "curve",
                "query": "bloomZonesThreateningMe",
                "points": [
                  [
                    0,
                    0
                  ],
                  [
                    2000,
                    200
                  ]
                ],
                "weight": 100
              },
              {
                "id": "newZone",
                "label": "Would enter a new danger zone",
                "kind": "perObject",
                "query": "dangerZonesEnteredToPoint",
                "value": -200
              },
              {
                "id": "newBloom",
                "label": "Would enter a new reactor bloom zone",
                "kind": "perObject",
                "query": "bloomZonesEnteredToPoint",
                "value": -200,
                "weight": 100
              }
            ]
          }
        },
        "arPowerFire": {
          "id": "arPowerFire",
          "name": "Fire",
          "category": "aggression",
          "component": "weaponGroup",
          "deadline": "default",
          "replaces": true,
          "cancelWhen": [
            {
              "id": "targetGone"
            },
            {
              "id": "targetOutsideRadius"
            }
          ],
          "factors": [
            {
              "id": "shootingDead",
              "label": "Currently shooting dead target",
              "kind": "flat",
              "input": "group.targetCountedDead",
              "value": 30
            },
            {
              "id": "base",
              "label": "Base",
              "kind": "flat",
              "input": "always",
              "value": 40
            },
            {
              "id": "ordered",
              "label": "Best target already ordered",
              "kind": "flat",
              "input": "group.bestTargetOrdered",
              "value": -100
            },
            {
              "id": "idle",
              "label": "No target yet",
              "kind": "flat",
              "input": "group.hasTarget",
              "value": 20,
              "not": true
            }
          ],
          "action": {
            "type": "attackTarget",
            "candidates": "enemiesInRadius",
            "candidateFactors": [
              {
                "id": "deadTarget",
                "label": "Dead target",
                "kind": "flat",
                "input": "obj.countedDead",
                "value": -60
              },
              {
                "id": "rival",
                "label": "Enemy artillery",
                "kind": "flat",
                "input": "obj.artilleryRival",
                "value": 80
              },
              {
                "id": "preferred",
                "label": "At or above preferred cost",
                "kind": "curveOf",
                "input": "obj.targetCostShare",
                "points": [
                  [
                    0.99,
                    0
                  ],
                  [
                    1,
                    20
                  ]
                ]
              },
              {
                "id": "cheap",
                "label": "Cheaper than preferred",
                "kind": "curveOf",
                "input": "obj.cheapness",
                "points": [
                  [
                    0,
                    0
                  ],
                  [
                    1,
                    -60
                  ]
                ]
              },
              {
                "id": "costly",
                "label": "Costlier",
                "kind": "curveOf",
                "input": "obj.targetCostShare",
                "points": [
                  [
                    1,
                    0
                  ],
                  [
                    3,
                    15
                  ]
                ],
                "scaleBy": "craft.opportunism"
              },
              {
                "id": "hit",
                "label": "Hit chance",
                "kind": "curveOf",
                "input": "obj.hitChanceFromMe",
                "points": [
                  [
                    0,
                    -100
                  ],
                  [
                    0.01,
                    0
                  ],
                  [
                    1,
                    30
                  ]
                ]
              },
              {
                "id": "aimLost",
                "label": "Throws away a finished aim",
                "kind": "curveOf",
                "input": "obj.discardedAimTime",
                "points": [
                  [
                    20,
                    0
                  ],
                  [
                    50,
                    -10
                  ]
                ],
                "whenMissing": 0
              }
            ]
          }
        },
        "arHold": {
          "id": "arHold",
          "name": "Hold firing position",
          "category": "movement",
          "component": "hull",
          "deadline": "default",
          "replaces": true,
          "cancelWhen": [],
          "factors": [
            {
              "id": "goodRange",
              "label": "At a good firing distance",
              "kind": "curveOf",
              "input": "craft.nearestEnemyStandoff",
              "points": [
                [
                  0.59,
                  -100
                ],
                [
                  0.6,
                  50
                ],
                [
                  1,
                  50
                ],
                [
                  1.01,
                  -100
                ]
              ],
              "whenMissing": 0
            },
            {
              "id": "already",
              "label": "Already doing it",
              "kind": "flat",
              "input": "craft.hasTask",
              "value": -100,
              "args": {
                "task": "arHold"
              }
            }
          ],
          "action": {
            "type": "holdPosition"
          }
        },
        "arRechargeAtSource": {
          "id": "arRechargeAtSource",
          "name": "Go recharge at a source",
          "category": "movement",
          "component": "hull",
          "deadline": "default",
          "replaces": true,
          "cancelWhen": [
            {
              "id": "recharged"
            }
          ],
          "factors": [
            {
              "id": "base",
              "label": "Base",
              "kind": "flat",
              "input": "always",
              "value": 20
            },
            {
              "id": "independence",
              "label": "Energy independence",
              "kind": "curveOf",
              "input": "craft.energyIndependence",
              "points": [
                [
                  0,
                  40
                ],
                [
                  1,
                  20
                ],
                [
                  3,
                  -30
                ]
              ]
            },
            {
              "id": "source",
              "label": "An energy source stands ready",
              "kind": "flat",
              "input": "craft.energySourceInArea",
              "value": 10
            },
            {
              "id": "noSource",
              "label": "No energy source in a supply area",
              "kind": "flat",
              "input": "craft.energySourceInArea",
              "value": -100,
              "not": true
            },
            {
              "id": "already",
              "label": "Already doing it",
              "kind": "flat",
              "input": "craft.hasTask",
              "value": -100,
              "args": {
                "task": "arRechargeAtSource"
              }
            }
          ],
          "action": {
            "type": "keepDistanceFromEnergySource",
            "candidateFactors": [
              {
                "id": "near",
                "label": "Close source",
                "kind": "curveOf",
                "input": "obj.distance",
                "points": [
                  [
                    0,
                    100
                  ],
                  [
                    5000,
                    0
                  ]
                ]
              }
            ]
          },
          "countsAs": "drawEnergy"
        }
      }
    }
  ]
};
})(typeof globalThis !== 'undefined' ? globalThis : window);
