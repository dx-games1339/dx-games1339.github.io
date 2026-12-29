/* Battlefield maps (spec 3.3, 9). Pure data: no DOM, no three.js, no logic. Loaded after catalog.js.

   MAP FORMAT
     id, name, description
     width, height     size in map units
     deployDepthFrac   each player deploys in a strip this share of the long side, on opposite short edges
     areas             logical areas (spec 9.1). They change visibility only; they never block movement, aim or shots.

   COORDINATES
     Map units. Origin = bottom-left corner, x to the right, y up. x runs 0..width, y runs 0..height.
     Headings are radians counter-clockwise from +x (0 = east, PI/2 = north).

   AREA FORMAT  (circles for now)
     id      unique inside the map
     type    a key of areaTypes below
     x, y, r centre and radius; the centre must lie inside the map
     count   optional, asteroids only: number of asteroids
     shape, h0, h1, dense, highPct, bigHigh, iceShare, mix [S, M, L, X], returns
             optional, asteroids only: see view/asteroids.js; missing ones take catalog.js view.asteroids
     puffs   optional, gas only: number of cloud puffs drawn
     seed    optional: seeds the scatter so a map always looks the same
     intensity optional, gas only: 0..1 (default 1), how dense the cloud is. Scales the visibility cut (rules.environment.gas) and the look.
   The visibility numbers of each type are in catalog.js rules.environment; sim/environment.js applies them. */
(function (root) {
  'use strict';
  const STS = root.STS = root.STS || {};
  const freeze = o => { for (const v of Object.values(o)) if (v && typeof v === 'object') freeze(v); return Object.freeze(o); };

  // Look of each area type (asteroid looks: catalog.js view.asteroids).
  const areaTypes = {
    asteroids: { name: 'Asteroid field', color: '#8b8174', outline: '#c2b59b' },
    gas: { name: 'Gas cloud', color: '#4fa89a', outline: '#7fd6c8' }
  };

  const list = [
    {
      id: 'open_space', name: 'Open Space', width: 4000, height: 3000, deployDepthFrac: 0.2, areas: [],
      description: 'Empty space with nowhere to hide. Diagonal 5,000: Firefly 16.7 u/s, Raptor 13.9 u/s.'
    },
    {
      id: 'close_quarters', name: 'Close Quarters', width: 3000, height: 2000, deployDepthFrac: 0.2, areas: [],
      description: 'A smaller field. Fleets start closer and every craft moves slower in absolute terms.'
    },
    {
      id: 'asteroid_field', name: 'Asteroid Field', width: 4000, height: 3000, deployDepthFrac: 0.2,
      description: 'Three asteroid fields and two gas clouds between the fleets. They change visibility, not movement or shots.',
      areas: [
        { id: 'rocks-west', type: 'asteroids', x: 1450, y: 1050, r: 520, count: 1049, seed: 11 },
        { id: 'rocks-east', type: 'asteroids', x: 2550, y: 1950, r: 560, count: 1216, seed: 12 },
        { id: 'rocks-north', type: 'asteroids', x: 1150, y: 2350, r: 340, count: 448, seed: 13 },
        { id: 'cloud-centre', type: 'gas', x: 2000, y: 1500, r: 430, puffs: 26, seed: 21, intensity: 0.8 },
        { id: 'cloud-south', type: 'gas', x: 2850, y: 800, r: 300, puffs: 18, seed: 22, intensity: 0.5 }
      ]
    }
  ];

  const maps = { list, byId: Object.fromEntries(list.map(m => [m.id, m])), defaultId: 'open_space', areaTypes };

  // STS.data is frozen by catalog.js, so publish a new frozen object that also carries the maps.
  STS.data = Object.freeze(Object.assign({}, STS.data, { maps: freeze(maps) }));
})(typeof globalThis !== 'undefined' ? globalThis : window);
