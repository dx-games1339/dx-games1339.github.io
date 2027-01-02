/* The laser beam of a projectile with core type 'beam': a hot core inside two soft glows from the muzzle to where the ray ends, and a
   glare at both ends. It is there in full at once and fades as a whole. Its effects (the travel phase) are phaseFx.js's (sweep).
   STS.view.createBeam(kit) -> { draw(o), hide(), dispose() }
     kit: T, ribbon(cap), removeRibbon(r), ribVert, ribFinish, sprite(), removeSprite(s), pixel(pos) = world units a screen pixel covers there
     o:   { from, dir, len, k, alpha, wp: the projectile's look, free: null, or the flight (fxMath.freeFlight) the end of a free ray fades over,
            stopped: the ray ends on something (a glare there) } */
(function (root) {
  'use strict';
  const STS = root.STS = root.STS || {};
  STS.view = STS.view || {};
  const POINTS = 48;
  // from this beam width and glow width up, the least widths on screen are the full ones; none goes under HAIRLINE px to each side
  const FULL_WIDTH = 0.5, FULL_GLOW = 7, HAIRLINE = 0.4;
  // width (x the beam width; null = the glow width), opacity, least half width on screen (px)
  const LAYERS = [{ wide: null, op: 0.45, px: 6 }, { wide: 2.4, op: 0.85, px: 2.5 }, { wide: 1, op: 1, px: 1.2 }];
  // the glare at an end: size (x the glow width), opacity
  const GLARE = [{ size: 1.6, op: 0.9 }, { size: 1.1, op: 0.7 }];

  function createBeam(kit) {
    const T = kit.T, p = new T.Vector3(), prev = new T.Vector3(), next = new T.Vector3(), core = new T.Color(), glow = new T.Color();
    let ribs = null, glares = null;
    function make() {
      ribs = LAYERS.map((l, i) => { const r = kit.ribbon(POINTS); r.mesh.renderOrder = 21 + i; r.mesh.frustumCulled = false; return r; });
      glares = GLARE.map(() => kit.sprite());
    }
    function draw(o) {
      if (!ribs) make();
      const wp = o.wp, M = STS.view.fxMath, size = wp.laserSize || 1, half = wp.laserWidth * size * o.k / 2;
      // The least widths on screen keep a beam visible from far away. They shrink with a thin beam, or its sliders would show nothing.
      const thin = Math.min(1, Math.sqrt(wp.laserWidth / FULL_WIDTH)) * size, halo = thin * Math.min(1, Math.sqrt(wp.laserGlow / FULL_GLOW));
      core.set(wp.core); glow.set(wp.laserColor);
      const at = (i, out) => out.copy(o.from).addScaledVector(o.dir, o.len * i / (POINTS - 1));
      LAYERS.forEach((l, n) => {
        const r = ribs[n], wide = l.wide === null ? wp.laserGlow : l.wide, col = n === LAYERS.length - 1 ? core : glow;
        for (let i = 0; i < POINTS; i++) {
          at(i, p); at(i - 1, prev); at(i + 1, next);
          const a = o.alpha * l.op * (o.free ? M.rangeFade(o.len * i / (POINTS - 1), o.free) : 1);
          kit.ribVert(r, i, p, prev, next, Math.max(half * wide, Math.max(HAIRLINE, l.px * (l.wide === null ? halo : thin)) * kit.pixel(p)), col, a);
        }
        kit.ribFinish(r, POINTS); r.mesh.visible = o.alpha > 0;
      });
      GLARE.forEach((g, i) => {
        const spr = glares[i];
        spr.visible = o.alpha > 0 && (i === 0 || o.stopped);
        if (!spr.visible) return;
        at(i ? POINTS - 1 : 0, spr.position);
        spr.material.color.copy(glow); spr.material.opacity = g.op * o.alpha;
        spr.scale.setScalar(Math.max(g.size * wp.laserGlow * half * 2, 14 * halo * kit.pixel(spr.position)));
      });
    }
    function hide() { if (ribs) { for (const r of ribs) r.mesh.visible = false; for (const s of glares) s.visible = false; } }
    function dispose() {
      if (!ribs) return;
      for (const r of ribs) kit.removeRibbon(r);
      for (const s of glares) kit.removeSprite(s);
      ribs = glares = null;
    }
    return Object.freeze({ draw, hide, dispose });
  }
  STS.view.createBeam = createBeam;
})(typeof globalThis !== 'undefined' ? globalThis : window);
