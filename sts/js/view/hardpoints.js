/* Which hardpoint a shot leaves from (view, pure: no DOM, no three.js). The points themselves come with the hull model (shipModel.js, spec.mounts).
   createSequencer(refire) -> { next(shipId, count, time, charged) -> token { index, backup, charged }, release(token), clear() }
     Hardpoints are used in turn. backup: this one fired less than `refire` seconds ago, so this shot is to leave from its top point; the one after it not.
     charged: a weapon that charges always uses the top point; the next shot from that hardpoint does not, however soon.
     release: the shot never left (a lost charge).
   lines(mounts, lift, length) -> [{ from, to }]: where the firing points are, for the "Hardpoints" UI effect.
   pick(spec, token, target, keep) -> 'left' | 'right' | 'top'; target is in the ship's frame. keep: a point to stay on while it has line of sight. */
(function (root) {
  'use strict';
  const STS = root.STS = root.STS || {};
  STS.view = STS.view || {};
  const EPS = 1e-9;

  function createSequencer(refire) {
    const ships = new Map();                      // ship id -> { next, last: [{ time, backup }], latest }
    function next(shipId, count, time, charged = false) {
      let s = ships.get(shipId);
      if (!s) ships.set(shipId, s = { next: 0, last: [], latest: null });
      const index = s.next % count, prev = s.last[index];
      const backup = charged || (!!prev && !prev.backup && Math.abs(time - prev.time) < refire - EPS);
      const record = { time, backup };
      s.last[index] = record; s.next = (index + 1) % count;
      return (s.latest = { shipId, index, backup, charged, record, prev });
    }
    function release(token) {
      const s = ships.get(token.shipId); if (!s || s.last[token.index] !== token.record) return;
      s.last[token.index] = token.prev;
      if (s.latest === token) { s.next = token.index; s.latest = null; }   // nothing was handed out since: this one is next again
    }
    return { next, release, clear: () => ships.clear() };
  }

  /** Whether the straight line from p to the target runs into the ship's own hull or engine. */
  function blocked(spec, p, target) {
    const d = { x: target.x - p.x, y: target.y - p.y, z: target.z - p.z }, len = Math.hypot(d.x, d.y, d.z);
    if (len < EPS) return false;
    d.x /= len; d.y /= len; d.z /= len;
    const hit = STS.view.fxMath.rayBoxes(spec.thr ? spec.boxes.concat([spec.thr]) : spec.boxes, p, d);
    return !!hit && hit.tIn < len;
  }

  function pick(spec, token, target, keep) {
    if (token.charged) return 'top';              // whatever is in the way: its glow never has to move
    const m = spec.mounts[token.index], clear = name => !blocked(spec, m[name], target);
    if (keep && clear(keep)) return keep;
    // +X is the ship's left. The side facing the target is tried first; a target dead ahead or astern alternates by hardpoint
    const side = target.x - m.ref.x, left = Math.abs(side) > EPS ? side > 0 : token.index % 2 === 0;
    const sides = left ? ['left', 'right'] : ['right', 'left'];
    const order = token.backup ? ['top', ...sides] : [...sides, 'top'];
    return order.find(clear) || 'top';            // no line of sight from anywhere: through the own hull, from the top
  }

  /** The lines of the "Hardpoints" UI effect, in the ship's frame: one for each firing point, [{ from, to }]. It starts on the hull
      (the point less its lift) and runs `length` outward, through the point. */
  const OUTWARD = Object.freeze([['left', 'x', 1], ['right', 'x', -1], ['top', 'y', 1]]);
  function lines(mounts, lift, length) {
    const out = [];
    for (const m of mounts) for (const [name, axis, sign] of OUTWARD) {
      const p = m[name], from = { x: p.x, y: p.y, z: p.z }, to = { x: p.x, y: p.y, z: p.z };
      from[axis] -= sign * lift; to[axis] = from[axis] + sign * length;
      out.push({ from, to });
    }
    return out;
  }

  STS.view.hardpoints = { createSequencer, blocked, pick, lines };
})(typeof globalThis !== 'undefined' ? globalThis : window);
