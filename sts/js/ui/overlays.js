/* Battlefield overlays: a 2D canvas over the 3D view with craft markers, converter beams, a dim ring on offline craft
   (their "OFFLINE" tag is part of the craft label), and the chosen craft's evaluation radius and move line. With "Evaluation" on it also shows the chosen craft's last decision: the sample
   points and candidate enemies with their scores, where it decided and its reference target. It only reads the world.
   hit() finds what was drawn under a screen point, for the popups of ui/explain.js.
   highlight({ from, to, anchor } | null) shows who a weapon group of the craft console is after: a red line from a top corner of the
   element `anchor` to craft `to`, or to the edge of the visible map towards it; the other targeting arrows fade. It shows with
   "Overlays" and the arrows switched off too: it is asked for by pointing at a card.
   point(id | null) rings one craft, for the row of the fleet roster that is pointed at.
   What is listed and the map geometry are in view/fxMath.js. */
(function () {
  'use strict';
  const BEAM = '#39e6ff', OFFLINE_RING = 'rgba(150, 160, 176, .6)', OWN = 'rgba(255, 255, 255, .45)';
  const INK = '#e6eae6', DECIDED = '#e6b422';
  const STATUS_INK = 'rgba(160, 160, 160, .5)', STATUS_SIZE = 9, STATUS_GAP = 1;       // the status text under a craft; screen pixels
  const ARROW_SIZE = 11, TACTICAL_SIZE = ARROW_SIZE * .75, TACTICAL_LINE = TACTICAL_SIZE + 2, TACTICAL_GAP = 3;   // Tactical info: 75% of an arrow's distance text
  const DOT = 4, BEST_RING = 8, CANDIDATE_RING = 10, CROSS = 13, DIAMOND = 10, MOVED = 8;          // screen pixels
  const MARK_RING = 14, SHIP_SPOT = 16, POINT_RING = 22;
  const TACTICAL_ALPHA = 0.8, ENERGY_BAR = 'rgba(190,165,40,0.45)';   // Tactical info: text opacity; the dim yellow bar behind "Energy"
  const ARROW = { attack: '#ff4d4d', move: '#4d9dff', supply: '#4ddc6e' };
  const MARK = '#ffffff', CASING = 'rgba(0, 0, 0, .75)';
  const DIMMED = .2, EDGE = 3;                             // DIMMED: share of an arrow's opacity; EDGE: screen pixels inside the map's border
  const HEAD = 10, GAP_FROM = 14, GAP_TO = 12, PAIR_SHIFT = 16, ETA_REFRESH = 10;    // screen pixels; ticks
  // -100 red, 0 yellow, +100 green
  const scoreColour = s => 'hsl(' + Math.round(60 + 60 * Math.max(-1, Math.min(1, s / 100))) + ',75%,45%)';

  /** covered(), coveredRight(): pixels at the bottom and right side of the stage that the craft console or sheet lies over.
      beside(): { width, height } of what lies over the top left corner of the stage (the fleet roster).
      bf: the renderer (screenOf, teamColor, getShip). Returns { draw(world, pickedId, show), hit(x, y, touch, forClick), dispose() }.
      show: { selected, overlays, evaluation, markers, arrows, status, tactical, arrowOpacity, marks, past }. The effects are 'off' | 'all' |
      'selected' | 'favourite', or several joined by '+' (STS.effectShown); `selected` is the craft selected on the map (the carrier of a chosen craft that is aboard).
      marks: map positions [x, y] to ring. hit gives the 'task|item' key of the map object there, or null. */
  const TEAM_LINE = '#ffffff', TEAM_LABEL_DROP = 30;
  STS.ui.createOverlays = function (stage, bf, { covered = () => 0, coveredRight = () => 0, beside = () => ({ width: 0, height: 0 }) } = {}) {
    const M = STS.view.fxMath, canvas = STS.ui.h('canvas', { class: 'bf-overlay', 'aria-hidden': 'true' }), g = canvas.getContext('2d');
    stage.append(canvas);
    // the line from the console to the target: its own layer beside the stage (same corner), above the console
    const SVG = 'http://www.w3.org/2000/svg', link = document.createElementNS(SVG, 'svg'), linkLine = document.createElementNS(SVG, 'line');
    link.setAttribute('class', 'bf-link'); link.setAttribute('aria-hidden', 'true'); link.append(linkLine); link.style.display = 'none';
    stage.parentElement.append(link);
    let w = 0, ht = 0, spots = [];              // what can be pointed at, rebuilt with every drawing
    let markerSpots = [], chosenMarker = '', pointedMarker = '';    // marker labels, which can be clicked; the chosen marker
    function fit() {
      const ratio = window.devicePixelRatio || 1;
      w = stage.clientWidth; ht = stage.clientHeight;
      const pw = Math.round(w * ratio), ph = Math.round(ht * ratio);
      if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; }
      g.setTransform(ratio, 0, 0, ratio, 0, 0);
      g.clearRect(0, 0, w, ht);
      spots = []; markerSpots = [];
    }
    /** The id of the marker whose label is at a screen point, or ''. */
    const lit = id => id === chosenMarker || id === pointedMarker;
    function markerAt(x, y, touch) {
      const pad = touch ? 12 : 3;
      const s = markerSpots.find(s => x >= s.x0 - pad && x <= s.x1 + pad && y >= s.y0 - pad && y <= s.y1 + pad);
      return s ? s.id : '';
    }
    /** A label's box as a spot; the text is drawn left aligned with its baseline at y. */
    const labelBox = (key, label, x, y) => spots.push({ key, click: true, x0: x, y0: y - 10, x1: x + g.measureText(label).width, y1: y + 3 });
    function hit(x, y, touch, forClick) {
      let best = null, bd = Infinity;
      for (const s of spots) {
        if (forClick && !s.click) continue;
        // a dot or ship is measured from its centre; a label from its box, and loses against a dot right there
        const circle = s.r !== undefined, d = circle ? Math.hypot(x - s.x, y - s.y) : Math.hypot(Math.max(s.x0 - x, 0, x - s.x1), Math.max(s.y0 - y, 0, y - s.y1));
        const reach = circle ? (s.click ? (touch ? 18 : 8) : s.r) : (touch ? 14 : 2), rank = circle && s.click ? d : d + 4;
        if (d <= reach && rank < bd) { bd = rank; best = s.key; }
      }
      return best;
    }
    // Numbers on the map are read, so they are renewed once a second (of real time), not with every tick.
    const NUMBERS_MS = 1000, kept = new Map();
    let keptAt = 0, keptFor = null;
    function renew(world) {
      const now = performance.now();
      if (world === keptFor && now - keptAt < NUMBERS_MS) return;
      kept.clear(); keptAt = now; keptFor = world;                  // a new world (Restart) starts fresh
    }
    const steady = (key, make) => { if (!kept.has(key)) kept.set(key, make()); return kept.get(key); };
    /** A destroyed or consumed craft carries nothing on the map. */
    const stripped = id => !!(bf.drawn(id) || {}).stripped;
    const project = points => points.map(p => bf.screenOf(p.x, p.y));
    const still = window.matchMedia('(prefers-reduced-motion: reduce)');
    /** pulse: a dynamic-opacity line; with reduced motion it holds the middle opacity. */
    function stroke(points, colour, width, pulse) {
      g.save();
      if (pulse) g.globalAlpha = M.linePulse(still.matches ? M.LINE_PULSE.period / 4 : performance.now());
      g.strokeStyle = colour; g.lineWidth = width; g.setLineDash([]);
      g.beginPath();
      let pen = false;
      for (const p of points) {
        if (!p) { pen = false; continue; }
        if (pen) g.lineTo(p.x, p.y); else g.moveTo(p.x, p.y);
        pen = true;
      }
      g.stroke();
      g.restore();
    }
    function ring(p, radius, colour, width) {
      g.strokeStyle = colour; g.lineWidth = width; g.setLineDash([]);
      g.beginPath(); g.arc(p.x, p.y, radius, 0, 2 * Math.PI); g.stroke();
    }
    function text(label, x, y, colour) {
      g.lineWidth = 3; g.strokeStyle = 'rgba(0, 0, 0, .75)'; g.setLineDash([]); g.strokeText(label, x, y);
      g.fillStyle = colour; g.fillText(label, x, y);
    }
    const arrivals = new Map();                  // craft id -> { world, key, at (tick), tick (when worked out) }
    /** Seconds left of a craft's flight; worked out again for a new destination and every ETA_REFRESH ticks. */
    function arrivalIn(world, c) {
      const key = c.dest.x + ',' + c.dest.y;
      let e = arrivals.get(c.id);
      if (!e || e.world !== world || e.key !== key || world.tick - e.tick >= ETA_REFRESH) {
        const left = STS.sim.travelTime(world, c);
        e = { world, key, tick: world.tick, at: left === null ? null : world.tick + Math.round(left / world.dt) };
        arrivals.set(c.id, e);
      }
      return e.at === null ? null : Math.max(0, Math.ceil((e.at - world.tick) * world.dt - 1e-9));
    }
    /** One arrow with its two lines of text along it: `above` and `below` the line, upright whichever way it points. */
    function arrow(a, b, colour, above, below, shift) {
      const angle = Math.atan2(b.y - a.y, b.x - a.x), full = Math.hypot(b.x - a.x, b.y - a.y), len = full - GAP_FROM - GAP_TO;
      if (len < HEAD) return;
      g.save();
      g.translate(a.x, a.y); g.rotate(angle); g.translate(GAP_FROM, shift);      // x now runs along the arrow
      g.lineCap = 'butt'; stroke([{ x: 0, y: 0 }, { x: len - HEAD, y: 0 }], colour, 2);
      g.fillStyle = colour; g.beginPath(); g.moveTo(len, 0); g.lineTo(len - HEAD, -HEAD / 2); g.lineTo(len - HEAD, HEAD / 2); g.closePath(); g.fill();
      g.translate(len / 2, 0);
      if (Math.abs(angle) > Math.PI / 2) g.rotate(Math.PI);
      const line = g.globalAlpha; g.fillStyle = colour; g.textBaseline = 'bottom'; g.fillText(above, 0, -3);      // no dark backing
      g.textBaseline = 'top'; g.globalAlpha = Math.min(1, line + 0.5); g.fillText(below, 0, 4);
      g.restore();
    }
    function drawArrows(world, opacity, mode, selected) {      // Selected: the arrows that start at the selected craft
      const M2 = STS.view.fxMath, list = M2.overlayArrows(world).filter(x => STS.effectShown(mode, x.from, selected)), at = id => bf.getShip(id) || world.byId.get(id);
      const attacks = new Set(list.filter(x => x.kind === 'attack').map(x => x.from + '>' + x.to));
      g.save(); g.globalAlpha = opacity; g.font = ARROW_SIZE + 'px system-ui, sans-serif'; g.textAlign = 'center';
      for (const x of list) {
        if (stripped(x.from) || (x.kind === 'attack' && stripped(x.to))) continue;
        g.globalAlpha = !marked || (x.kind === 'attack' && x.from === marked.from && x.to === marked.to) ? opacity : opacity * DIMMED;
        const from = at(x.from), to = x.kind === 'attack' ? at(x.to) : x.dest;
        let a = bf.screenOf(from.x, from.y), b = bf.screenOf(to.x, to.y);
        if (!a || !b) {                          // an end is behind the camera: draw the part in front of it
          const seen = project(M2.linePoints(from, to, 32)).filter(Boolean);
          a = a || seen[0]; b = b || seen[seen.length - 1];
          if (!a || !b) continue;
        }
        const [above, distance] = steady(x.kind + '|' + x.from + '|' + (x.to || ''), () => {
          let head;
          if (x.kind === 'attack') head = Math.round(x.chance) + '%' + (x.inRange ? '' : ' (out of range)');
          else { const left = arrivalIn(world, world.byId.get(x.from)); head = left === null ? '\u2013' : left + ' s'; }
          return [head, Math.round(Math.hypot(to.x - from.x, to.y - from.y)) + ' u'];
        });
        // two craft aiming at each other: each arrow moves to its own side, so the texts do not lie on each other
        arrow(a, b, ARROW[x.kind], above, distance, x.kind === 'attack' && attacks.has(x.to + '>' + x.from) ? PAIR_SHIFT : 0);
      }
      g.restore();
    }
    let marked = null;                           // { from, to, anchor }: the highlighted group
    /** A point under the roster is moved out to its right edge, so that it stays in sight. */
    function clear(p) {
      const box = beside();
      return p.x < box.width && p.y < box.height ? { x: box.width + EDGE, y: p.y } : p;
    }
    /** Craft `to` in stage pixels, or the point on the visible map's border towards it (seen from `from`); null without one. */
    function towardsCraft(from, to) {
      const s = bf.getShip(from.id) || from, t = bf.getShip(to.id) || to, seenH = ht - covered(), seenW = w - coveredRight();
      const seen = (p, q) => project(M.linePoints(p, q, 64)).filter(Boolean);    // the part of a line that is before the camera
      const b = bf.screenOf(t.x, t.y);
      if (b && b.x >= 0 && b.x <= seenW && b.y >= 0 && b.y <= seenH) return clear(b);
      // a target behind the camera has no screen point: head for it from what is looked at, else from the shooter
      const look = bf.groundAt(seenW / 2, seenH / 2), towards = b || (look && seen(look, t).pop()) || seen(s, t).pop();
      if (!towards) return null;
      const dx = towards.x - seenW / 2, dy = towards.y - seenH / 2;
      const k = Math.min((seenW / 2 - EDGE) / Math.abs(dx || 1e-9), (seenH / 2 - EDGE) / Math.abs(dy || 1e-9));
      return clear({ x: seenW / 2 + dx * k, y: seenH / 2 + dy * k });
    }
    /** The end of the highlighted group's line; null without a living target. */
    function markEnd(world) {
      const from = world.byId.get(marked.from), to = world.byId.get(marked.to);
      return !from || !to || from.aboard || to.aboard || to.removed || to.condition === 'destroyed' ? null : towardsCraft(from, to);
    }
    let pointed = null;                          // the craft whose roster row is pointed at
    function drawPointed(world) {
      const c = pointed && world.byId.get(pointed), p = c && !c.removed && !stripped(c.id) ? towardsCraft(c, c) : null;
      if (!p) return;
      ring(p, POINT_RING, CASING, 5);
      ring(p, POINT_RING, MARK, 2);
    }
    function drawLink(world) {
      const end = marked && world && marked.anchor.isConnected ? markEnd(world) : null;
      link.style.display = end ? '' : 'none';
      if (!end) return;
      const base = stage.getBoundingClientRect(), r = marked.anchor.getBoundingClientRect();
      const left = r.left - base.left, right = r.right - base.left;
      linkLine.setAttribute('x1', Math.abs(end.x - left) <= Math.abs(end.x - right) ? left : right);
      linkLine.setAttribute('y1', r.top - base.top);
      linkLine.setAttribute('x2', end.x);
      linkLine.setAttribute('y2', end.y);
    }
    /** A craft's decision, at the positions it was made with. Only the chosen craft's can be pointed at (the popups explain its trace). */
    function drawEvaluation(view, craftNow, chosen) {
      const screen = pos => bf.screenOf(pos[0], pos[1]), rows = new Map();
      stroke(project(M.circlePoints(view.at[0], view.at[1], view.radius, 96)), DECIDED, 1.5, true);
      g.font = '11px system-ui, sans-serif'; g.textAlign = 'left';
      for (const it of view.items) {
        const p = screen(it.pos);
        if (!p || (it.kind !== 'points' && stripped(it.id))) continue;
        if (it.kind === 'points') {
          g.fillStyle = scoreColour(it.score); g.beginPath(); g.arc(p.x, p.y, DOT, 0, 2 * Math.PI); g.fill();
          if (it.best) ring(p, BEST_RING, INK, 2);
          if (chosen) { spots.push({ key: it.key, click: true, x: p.x, y: p.y, r: DOT }); labelBox(it.key, it.score.toFixed(2), p.x + 7, p.y - 6); }
          text(it.score.toFixed(2), p.x + 7, p.y - 6, INK);
        } else {                                  // several weapon groups can score one enemy: a line for each different score
          if (it.best) ring(p, CANDIDATE_RING, scoreColour(it.score), 2);
          const shown = rows.get(it.id) || new Set(), label = 'cand ' + it.score.toFixed(2);
          rows.set(it.id, shown);
          if (chosen) spots.push({ key: it.key, click: false, x: p.x, y: p.y, r: SHIP_SPOT });     // hover only: a click on the ship chooses it
          if (shown.has(label)) continue;
          const y = p.y + 28 + 13 * shown.size;
          if (chosen) labelBox(it.key, label, p.x - 20, y);
          text(label, p.x - 20, y, scoreColour(it.score));
          shown.add(label);
        }
      }
      const at = screen(view.at), now = screen([craftNow.x, craftNow.y]);
      if (at && now && Math.hypot(at.x - now.x, at.y - now.y) > MOVED) {
        ring(at, BEST_RING, DECIDED, 2);
        stroke([{ x: at.x - CROSS, y: at.y }, { x: at.x + CROSS, y: at.y }, null, { x: at.x, y: at.y - CROSS }, { x: at.x, y: at.y + CROSS }], DECIDED, 2);
        text('decided here', at.x + 10, at.y + 18, DECIDED);
      }
      const ref = view.refTarget && !stripped(view.refTarget.id) && screen(view.refTarget.pos);
      if (ref) {
        const d = DIAMOND;
        stroke([{ x: ref.x, y: ref.y - d }, { x: ref.x + d, y: ref.y }, { x: ref.x, y: ref.y + d }, { x: ref.x - d, y: ref.y }, { x: ref.x, y: ref.y - d }], INK, 1.5);
        text('ref', ref.x - d - 16, ref.y - d, INK);
      }
    }
    const latestTrace = c => c && c.mind && c.condition !== 'destroyed' && !c.removed ? c.mind.traces[c.mind.traces.length - 1] : null;
    const mapped = new WeakMap();                // trace -> its map items, for the craft that are not chosen
    /** past: the chosen earlier decision, drawn instead of the chosen craft's latest and without enemy positions. */
    function draw(world, pickedId, { selected, overlays, evaluation, markers, arrows, status, tactical, arrowOpacity, marks, past }) {
      fit(); renew(world);
      const picked = world.byId.get(pickedId);
      const trace = STS.effectShown(evaluation, pickedId, selected) && picked && !stripped(picked.id) ? past || latestTrace(picked) : null;
      if (arrowOpacity > 0) drawArrows(world, arrowOpacity, arrows, selected);      // below the markers and their labels
      drawMarkers(world, picked, markers);
      const traced = new Set(trace ? [pickedId] : []);
      for (const c of world.crafts) {           // All and Favourite: other craft, under the chosen craft's, which is drawn last
        const own = c.id !== pickedId && STS.effectShown(evaluation, c.id, '') && !stripped(c.id) && latestTrace(c);
        if (!own) continue;
        if (!mapped.has(own)) mapped.set(own, STS.mind.mapItems(own, { historical: false }));
        traced.add(c.id);
        drawEvaluation(mapped.get(own), bf.getShip(c.id) || c, false);
      }
      drawWorld(world, overlays, selected, traced);
      if (trace) drawEvaluation(STS.mind.mapItems(trace, { historical: !!past }), bf.getShip(picked.id) || picked, true);
      for (const pos of marks || []) {
        const p = bf.screenOf(pos[0], pos[1]);
        if (p) ring(p, MARK_RING, DECIDED, 3);
      }
      drawStatus(world, status, selected);
      drawTactical(world, tactical, selected);
      drawPointed(world);
      drawLink(world);
    }
    /** "Damaged" / "Disabled", "Energy X%" and "Carrying N" (craft aboard) right under every craft that has them, chosen or not. One thin, half-transparent grey. */
    function drawStatus(world, mode, selected) {
      g.font = '300 ' + STATUS_SIZE + 'px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'top'; g.fillStyle = STATUS_INK;
      for (const c of world.crafts) {
        const d = STS.effectShown(mode, c.id, selected) && bf.drawn(c.id);
        if (!d || d.stripped || c.removed) continue;
        const at = bf.getShip(c.id) || c, p = bf.screenOf(at.x, at.y), bottom = p && bf.hullBottom(c.id);
        if (!p || bottom === null) continue;
        const energy = steady('energy|' + c.id, () => M.statusTexts('', c.energy, c.energyMax).energy), condition = M.statusTexts(d.condition, 0, 0).condition;
        const held = STS.sim.combatView.aboardCount(world, c), carrying = held ? 'Carrying ' + held : '';
        let y = bottom + STATUS_GAP;
        for (const line of [condition, energy, carrying]) if (line) { g.fillText(line, p.x, y); y += STATUS_SIZE + 1; }
      }
      g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    }
    /** Above the tip of every craft's Tactical info ray: hull and cost, role, visibility, energy. No background and no outline.
        A block that would lie on another one is moved up, clear of it; the lowest tip keeps its place. */
    function drawTactical(world, mode, selected) {
      g.font = TACTICAL_SIZE + 'px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'bottom';
      const blocks = [], placed = [];
      for (const c of world.crafts) {
        const p = STS.effectShown(mode, c.id, selected) && !c.removed && !stripped(c.id) && bf.tacticalTip(c.id);
        if (!p) continue;
        const info = steady('tactical|' + c.id, () => STS.sim.combatView.tactical(world, c));
        const lines = [info.name + ' (' + info.cost + ')', info.role, 'Visibility: ' + info.visibility, 'Energy: ' + info.energy];
        blocks.push({ lines, energy: c.energyMax > 0 ? Math.max(0, Math.min(1, c.energy / c.energyMax)) : 0, x: p.x, bottom: p.y - TACTICAL_GAP, half: Math.max(...lines.map(l => g.measureText(l).width)) / 2, colour: bf.teamColor(c.team) });
      }
      for (const k of blocks.sort((a, b) => b.bottom - a.bottom)) {
        const height = k.lines.length * TACTICAL_LINE;
        let under;
        while ((under = placed.find(o => Math.abs(o.x - k.x) < o.half + k.half && k.bottom > o.top && k.bottom - height < o.bottom))) k.bottom = under.top - 1;
        placed.push({ x: k.x, half: k.half, bottom: k.bottom, top: k.bottom - height });
        // the energy line is the last one: its bar covers the word "Energy" when full and shrinks towards the left
        const left = k.x - g.measureText(k.lines[k.lines.length - 1]).width / 2;
        g.fillStyle = ENERGY_BAR;
        g.fillRect(left - 1, k.bottom - TACTICAL_LINE, (g.measureText('Energy').width + 2) * k.energy, TACTICAL_LINE);
        g.globalAlpha = TACTICAL_ALPHA;
        k.lines.forEach((line, i) => {
          g.fillStyle = i ? INK : k.colour;
          g.fillText(line, k.x, k.bottom - (k.lines.length - 1 - i) * TACTICAL_LINE);
        });
        g.globalAlpha = 1;
      }
      g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    }
    function drawMarkers(world, picked, mode) {
      // All: every marker. Selected / Favourite: those the chosen / a favourite craft is assigned to. None ticked: none.
      // A marker that is clicked or pointed at always shows
      g.font = '12px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      const wanted = new Set();
      // a Detachment craft works from its side's Take position markers: all of them are shown while it is inspected (or a favourite)
      const addMarkersOf = c => {
        for (const m of world.markers) if (m.assignees.includes(c.id)) wanted.add(m.id);
        if (c.condition !== 'destroyed' && c.mind && c.mind.role === 'combatDetachment')
          for (const m of world.markers) if (m.type === 'takePosition' && m.side === c.team) wanted.add(m.id);
      };
      if (picked && STS.effectHas(mode, 'selected')) addMarkersOf(picked);
      if (STS.effectHas(mode, 'favourite')) for (const c of world.crafts) if (STS.favourites.has(c.id)) addMarkersOf(c);
      const shown = M.overlayMarkers(world, null).filter(m => STS.effectHas(mode, 'all') || wanted.has(m.id) || lit(m.id)), stacked = new Map();
      // Team markers: a dynamic-opacity line between the members, under the labels
      const at = id => bf.getShip(id) || world.byId.get(id);
      for (const l of M.teamLinks(world, shown)) stroke(project(M.linePoints(at(l.from), at(l.to))), TEAM_LINE, l.ids.some(lit) ? 3 : 1.5, true);
      for (const m of shown) {
        if (m.onCraft) {                                  // no area: every member carries the label, one below another
          const label = m.name + ' \u00b7 ' + m.secondsLeft + ' s', half = g.measureText(label).width / 2;
          for (const id of m.assignees) {
            const s = !stripped(id) && !world.byId.get(id).aboard && at(id), p = s && bf.screenOf(s.x, s.y), n = stacked.get(id) || 0;
            if (!p) continue;
            stacked.set(id, n + 1);
            const y = p.y + TEAM_LABEL_DROP + n * 14;
            text(label, p.x, y, lit(m.id) ? INK : bf.teamColor(m.team));
            markerSpots.push({ id: m.id, x0: p.x - half, x1: p.x + half, y0: y - 7, y1: y + 7 });
          }
          continue;
        }
        const ring = project(M.circlePoints(m.x, m.y, m.range)), colour = bf.teamColor(m.team), spot = bf.screenOf(m.x, m.y), chosen = lit(m.id);
        stroke(ring, colour, chosen ? 3 : 1.2, !chosen);
        if (!spot) continue;
        const label = m.name + ' \u00b7 ' + m.secondsLeft + ' s', half = g.measureText(label).width / 2;
        text(label, spot.x, spot.y, colour);
        markerSpots.push({ id: m.id, x0: spot.x - half, x1: spot.x + half, y0: spot.y - 8, y1: spot.y + 8 });
      }
      g.textBaseline = 'alphabetic';
    }
    /** Converter beams, offline rings, and each craft's evaluation radius and move line: the "Overlays" effect.
        traced: the craft whose decision is drawn, with the radius circle it was made with. */
    function drawWorld(world, mode, selected, traced) {
      if (mode === 'off') return;
      // where a craft was last drawn (between two ticks), so lines stay on the model
      const at = c => bf.getShip(c.id) || c, byId = id => world.byId.get(id), shows = id => STS.effectShown(mode, id, selected);
      for (const b of M.overlayBeams(world)) if (shows(b.from) || shows(b.to)) stroke(project(M.linePoints(at(byId(b.from)), at(byId(b.to)))), BEAM, 1.4, !b.solid);
      for (const c of world.crafts) {
        if (!shows(c.id) || c.condition === 'destroyed' || c.removed) continue;
        const s = at(c), p = STS.sim.isOffline(world, c) && bf.screenOf(s.x, s.y);
        if (p) { g.strokeStyle = OFFLINE_RING; g.lineWidth = 3; g.setLineDash([]); g.beginPath(); g.arc(p.x, p.y, 18, 0, 2 * Math.PI); g.stroke(); }
        if (c.mind && !traced.has(c.id)) stroke(project(M.circlePoints(s.x, s.y, c.mind.settings.evaluationRadius, 96)), OWN, 1);
        if (c.dest) {
          const line = project(M.linePoints(s, c.dest)), end = line[line.length - 1];
          stroke(line, bf.teamColor(c.team), 1.5);
          if (end) stroke([{ x: end.x - 5, y: end.y }, { x: end.x, y: end.y - 5 }, { x: end.x + 5, y: end.y }, { x: end.x, y: end.y + 5 }, { x: end.x - 5, y: end.y }], bf.teamColor(c.team), 1.5);
        }
      }
    }
    return { draw, hit, markerAt, highlight(pair) { marked = pair; if (!pair) link.style.display = 'none'; }, point(id) { pointed = id; }, chooseMarker(id) { chosenMarker = id; }, pointMarker(id) { pointedMarker = id || ''; }, dispose: () => { canvas.remove(); link.remove(); } };
  };
})();
