/* The flight of one shot, kept by distance flown, shared by every travel effect of that shot that leaves something behind. No three.js.
   STS.view.createFlightPath(max) -> { reset(), add(pos, dir, time, strength, unit) -> segment | null, expire(now, life),
   sample(s, out) , strands(out, cap) -> how many, flown, unit, count, first, lastTime } */
(function (root) {
  'use strict';
  const STS = root.STS = root.STS || {};
  STS.view = STS.view || {};
  const FINE = 0.4, NEAR = 48;              // strand sample spacing near the head (× unit), and how far (× unit) that spacing holds

  function createFlightPath(max = 768) {
    let points = [], flown = 0, mark = 0, step = 0, unit = 1, tip = false;
    const last = { x: 0, y: 0, z: 0, s: 0, t: 0, a: 1, dx: 1, dy: 0, dz: 0 };
    const node = i => (i < points.length ? points[i] : last);
    const nodes = () => points.length + (tip ? 1 : 0);
    const first = () => (points.length ? points[0].s : flown);

    function reset() { points = []; flown = mark = 0; step = 0; tip = false; }
    /** Where the shot is now. -> the stretch flown since the last call, or null. */
    function add(p, d, time, strength, k) {
      if (!step) {
        unit = k; step = 1.2 * k;
        Object.assign(last, { x: p.x, y: p.y, z: p.z, s: 0, t: time, a: strength, dx: d.x, dy: d.y, dz: d.z });
        points.push(Object.assign({}, last));
        return null;
      }
      const vx = p.x - last.x, vy = p.y - last.y, vz = p.z - last.z, moved = Math.hypot(vx, vy, vz);
      if (moved < 1e-4) return null;
      const seg = { x: last.x, y: last.y, z: last.z, vx, vy, vz, moved, s0: flown, t0: last.t };
      while (flown + moved - mark >= step) {
        mark += step;
        const f = (mark - flown) / moved;
        if (points.length >= max - 1) { for (let i = points.length - 2; i > 0; i -= 2) points.splice(i, 1); step *= 2; }     // full: every other point
        points.push({ x: seg.x + vx * f, y: seg.y + vy * f, z: seg.z + vz * f, s: mark, t: seg.t0 + (time - seg.t0) * f, a: strength, dx: d.x, dy: d.y, dz: d.z });
      }
      flown += moved;
      Object.assign(last, { x: p.x, y: p.y, z: p.z, s: flown, t: time, a: strength, dx: d.x, dy: d.y, dz: d.z });
      tip = true;
      return seg;
    }
    function expire(now, life) {
      while (points.length && now - points[0].t > life) points.shift();
      if (now - last.t > life) tip = false;
    }
    /** The path at distance s (held within what is kept), with axes across it that are fixed in the world. */
    function sample(s, out) {
      let lo = 0, hi = nodes() - 1;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (node(m).s <= s) lo = m; else hi = m; }
      const a = node(lo), b = node(Math.max(0, hi)), f = b.s > a.s ? Math.max(0, Math.min(1, (s - a.s) / (b.s - a.s))) : 0;
      out.x = a.x + (b.x - a.x) * f; out.y = a.y + (b.y - a.y) * f; out.z = a.z + (b.z - a.z) * f;
      out.s = s; out.t = a.t + (b.t - a.t) * f; out.a = a.a + (b.a - a.a) * f;
      out.dx = b.dx; out.dy = b.dy; out.dz = b.dz;
      let sx = b.dz, sz = -b.dx; const l = Math.hypot(sx, sz);
      if (l < 1e-4) { sx = 1; sz = 0; } else { sx /= l; sz /= l; }
      out.sx = sx; out.sy = 0; out.sz = sz;
      out.ux = b.dy * sz; out.uy = b.dz * sx - b.dx * sz; out.uz = -b.dy * sx;
      return out;
    }
    /** Samples from the head back, at fixed places along the path so that nothing slides; coarser further back. */
    function strands(out, cap) {
      if (nodes() < 2) return 0;
      let n = 0;
      const end = first();
      for (let s = node(nodes() - 1).s; n < cap;) {
        sample(s, out[n] || (out[n] = {})); n++;
        if (s <= end) break;
        const gap = FINE * unit * Math.pow(2, Math.max(0, Math.floor(Math.log2((flown - s) / unit / NEAR + 1))));
        s = Math.max(end, (Math.ceil(s / gap - 1e-6) - 1) * gap);
      }
      return n;
    }
    return { reset, add, expire, sample, strands,
      get flown() { return flown; }, get unit() { return unit; }, get count() { return nodes(); }, get first() { return first(); }, get lastTime() { return last.t; } };
  }
  STS.view.createFlightPath = createFlightPath;
})(typeof globalThis !== 'undefined' ? globalThis : window);
