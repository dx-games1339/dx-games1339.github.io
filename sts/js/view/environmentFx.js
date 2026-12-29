/* Gas cloud looks: puffs drifting with the wind. Visual only; the rules are in sim/environment.js. Asteroids are in asteroids.js.

   const env = STS.view.createEnvironmentFx()
   env.setMap(gasList)     after buildMap: the gas puff lists
   env.frame(dt)           advance the drift */
(function (root) {
  'use strict';
  const STS = root.STS = root.STS || {};
  STS.view = STS.view || {};

  function createEnvironmentFx() {
    const GS = STS.data.view.environment.gas;
    const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
    const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
    let gas = [];

    // ---- gas
    function respawn(g, i, pre) {
      const P = g.puffs[i], R = g.r, ang = GS.windDir * Math.PI / 180, wx = Math.cos(ang), wy = Math.sin(ang);
      const l = (g.rnd() * 2 - 1) * R * 0.98, chord = Math.sqrt(Math.max(0, R * R - l * l));
      P.x = -wx * chord - wy * l; P.y = -wy * chord + wx * l;               // on the upwind edge of the circle (area frame, map axes)
      P.travel = Math.max(R * 0.2, 2 * chord * (0.5 + g.rnd() * 0.9)); P.dist = 0; P.spd = 0.8 + 0.4 * g.rnd(); P.op = 0.7 + 0.3 * g.rnd();
      if (pre) { const d = g.rnd() * P.travel; P.x += wx * d; P.y += wy * d; P.dist = d; }
    }
    function stepGas(dt) {
      const ang = GS.windDir * Math.PI / 180, wx = Math.cos(ang), wy = Math.sin(ang), ws = Math.max(0, GS.windSpeed);
      for (const g of gas) for (let i = 0; i < g.puffs.length; i++) {
        const P = g.puffs[i];
        if (dt > 0) { const st = ws * P.spd * dt; P.x += wx * st; P.y += wy * st; P.dist += st; if (P.dist >= P.travel) respawn(g, i, false); }
        const p = Math.min(1, P.dist / P.travel), env = sstep(0, 0.18, p) * (1 - sstep(0.55, 1, p));
        P.mesh.position.set(g.x + P.x, P.h, -(g.y + P.y));
        const sz = P.size * (0.85 + 0.4 * p); P.mesh.scale.set(sz, sz, 1);
        P.mesh.material.opacity = GS.opacity * g.intensity * P.op * env * (P.veil ? 0.6 : 1);
      }
    }

    function setMap(gasAreas) {
      gas = gasAreas;
      for (const g of gas) { for (let i = 0; i < g.puffs.length; i++) respawn(g, i, true); }
      stepGas(0);
    }
    return { setMap, frame: stepGas };
  }
  STS.view.createEnvironmentFx = createEnvironmentFx;
})(typeof globalThis !== 'undefined' ? globalThis : window);
