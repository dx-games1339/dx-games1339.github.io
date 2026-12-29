/* Constructor (#/constructor/<tab>). The header is built from TABS: to add a section, add an entry; give it mount(body) -> unmount to enable it. */
(function () {
  'use strict';
  const { h } = STS.ui;
  const TABS = [
    { id: 'ships', label: 'Hull geometry', type: 'ship', mount: body => mountShapes(body, 'ship') },
    { id: 'objects', label: 'Objects', type: 'object', mount: body => mountShapes(body, 'object') },
    { id: 'loadout', label: 'Ship loadout', type: 'loadout', mount: body => STS.ui.loadoutTab(body, store, open) },
    { id: 'scenario', label: 'Scenario', type: 'scenario', mount: body => STS.ui.scenarioTab(body, store.scenario, open, () => store.loadout.doc) },
    { id: 'roles', label: 'Roles', type: 'role', mount: body => STS.ui.roleBuilder(body, store.role) },
    { id: 'projectiles', label: 'Projectiles', mount: body => STS.ui.projectileTab(body) },
    { id: 'other', label: 'Other' }
  ];
  const store = { ship: {}, object: {}, scenario: {}, loadout: {}, role: {} };            // the work survives leaving the screen, until the page is reloaded
  let doc = null, selected = null, history = [], cleanup = null, symmetry = false;
  /** A loaded file opens on its own tab; what was there can be undone. */
  function open(next) {                     // -> why it cannot be opened, or nothing
    if (next.type === 'map') {              // maps are edited on the Scenario tab; a scenario that is there keeps its ships
      STS.ui.openMap(store.scenario, next);
      return STS.navigate('/constructor/scenario');
    }
    if (next.type === 'preset') return 'Pre-equipped ship files cannot be opened yet.';
    const tab = TABS.find(t => t.type === next.type);
    if (!tab.mount) return 'The ' + tab.label + ' tab is not available yet.';
    const s = store[next.type];
    s.history = (s.history || []).concat(s.doc ? [JSON.stringify(s.doc)] : []); s.doc = next; s.selected = null;
    if (next.type === 'loadout') s.tab = 'create';
    STS.navigate('/constructor/' + tab.id);
  }

  function mountShapes(body, kind) {
    const B = STS.blueprint, rock = kind === 'object', saved = store[kind];
    const blank = () => rock ? B.make('object', 'New object', { blocks: [{ shape: 'cube', x: 0, y: 0, z: 0, w: 2, h: 2, l: 2 }] }) : B.newShip();
    doc = saved.doc || blank(); selected = saved.selected === undefined ? null : saved.selected; history = saved.history || [];
    const say = (text, bad) => { msg.textContent = text; msg.className = bad ? 'ctor-msg bad' : 'ctor-msg'; };
    const remember = snapshot => { history.push(snapshot); if (history.length > 100) history.shift(); };
    const change = fn => { remember(JSON.stringify(doc)); fn(); refresh(); say(''); };
    const btn = (label, onclick, cls) => h('button', { type: 'button', class: 'btn btn-sm ' + (cls || ''), onclick }, label);

    const msg = h('p', { class: 'ctor-msg', role: 'status' });
    const nameIn = h('input', { type: 'text', maxlength: '60', onchange: () => change(() => { doc.name = nameIn.value; }) });
    const undo = btn('Undo', () => { doc = JSON.parse(history.pop()); selected = null; refresh(); say(''); });
    const file = h('input', { type: 'file', accept: 'application/json,.json', hidden: true, onchange: () => {
      const f = file.files[0]; file.value = '';
      if (!f) return;
      if (f.size > 1024 * 1024) return say('The file is too large (limit 1 MB).', true);
      f.text().then(text => {
        const r = B.parse(text);
        if (!r.ok) return say(r.error + ' Your current work was not changed.', true);
        if (r.doc.type !== kind) { const no = open(r.doc); if (no) say(no + ' Your current work was not changed.', true); return; }
        change(() => { doc = r.doc; selected = null; });
        view.fit(); say('Loaded ' + f.name + '.');
      }, () => say('The file could not be read.', true));
    } });
    const download = () => {
      const url = URL.createObjectURL(new Blob([JSON.stringify(doc, null, 2) + '\n'], { type: 'application/json' }));
      const safe = doc.name.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'ship';
      const a = h('a', { href: url, download: safe + '.json' }); document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    };
    const start = h('select', { 'aria-label': 'Start from', onchange: () => {
      const id = start.value; start.value = '';
      change(() => { doc = id === 'new' ? blank() : rock ? B.asteroid(id) : B.fromSpec(STS.data.hulls[id].name || id, STS.shipModel.shipSpec(id)); selected = null; });
      view.fit();
    } }, h('option', { value: '', disabled: true, selected: true }, 'Start from…'), h('option', { value: 'new' }, 'Blank ' + kind),
      rock ? B.LOOKS.map(id => h('option', { value: id }, 'Asteroid (' + id[0].toUpperCase() + id.slice(1) + ')'))
        : Object.entries(STS.data.hulls).map(([id, hull]) => h('option', { value: id }, 'Copy of ' + (hull.name || id))));
    const place = (shape, template) => {                         // a new shape in empty space; a mirrored pair with symmetry on
      if (doc.blocks.length + (symmetry ? 2 : 1) > B.MAX_BLOCKS) return say('A ship can have at most ' + B.MAX_BLOCKS + ' shapes.', true);
      change(() => {
        const made = B.spawn(doc.blocks, shape, template, symmetry);
        selected = doc.blocks.push(made) - 1;
        if (symmetry) doc.blocks.push(B.reflect(made));
      });
      view.fit();
    };
    const add = shape => place(shape);
    const copy = btn('Copy shape', () => { const b = doc.blocks[selected]; place(b.shape, Object.assign({}, b)); });
    const remove = () => {
      if (selected === null) return;
      const gone = [selected, partner()];
      if (doc.blocks.length <= gone.filter(i => i >= 0).length) return say('A ship needs at least one shape.', true);
      change(() => { doc.blocks = doc.blocks.filter((_, i) => !gone.includes(i)); selected = null; });
    };
    const del = btn('Delete shape', remove, 'btn-danger');
    let mode = 'move';
    const partner = () => symmetry && selected !== null ? B.twin(doc.blocks, selected) : -1;
    const edit = fn => {                                          // change the selected shape, and its mirror image with it
      const j = partner();
      fn(doc.blocks[selected]);
      if (j >= 0) doc.blocks[j] = B.reflect(doc.blocks[selected]);
    };
    const sizes = {};
    const sizeRow = h('div', { class: 'ctor-add' }, [['x', 'w', 'Width'], ['y', 'h', 'Height'], ['z', 'l', 'Length']].map(([axis, key, label]) => {
      sizes[key] = h('input', { type: 'number', min: '0.01', max: '100', step: '0.1', onchange: () => {
        const v = sizes[key].valueAsNumber;
        if (!(v >= 0.01 && v <= 100)) { refresh(); return say(label + ' must be from 0.01 to 100.', true); }
        const j = partner(), start = doc.blocks[selected], others = doc.blocks.filter((_, i) => i !== selected && i !== j);
        const off = start[axis] - (others.length ? others.reduce((n, o) => n + o[axis], 0) / others.length : start[axis]);
        const middle = Math.abs(off) < 0.05 || (symmetry && axis === 'x' && B.centred(start));
        change(() => edit(() => {
          const next = Object.assign({}, start, { [key]: B.round(v) });
          if (!middle) next[axis] = B.round(start[axis] + Math.sign(off) * (v - start[key]) / 2);   // the face towards the ship stays put
          doc.blocks[selected] = next;
        }));
      } });
      return h('label', null, label, sizes[key]);
    }));
    const showSizes = b => { for (const k in sizes) { sizes[k].disabled = !b; sizes[k].value = b ? b[k] : ''; } };
    const mirrorBox = h('input', { type: 'checkbox', onchange: () => { symmetry = mirrorBox.checked; view.draw(); } });
    mirrorBox.checked = symmetry;
    const modes = ['Move', 'Size'].map(label => btn(label, () => {
      mode = label.toLowerCase(); modes.forEach(m => m.setAttribute('aria-pressed', String(m.textContent === label))); view.draw();
    }));
    modes.forEach((m, i) => m.setAttribute('aria-pressed', String(i === 0)));
    let before = null;                                             // one undo step for a whole pass through a picker or slider
    const live = (attrs, apply) => {
      const input = h('input', Object.assign({
        oninput: () => { if (selected === null) return; if (before === null) before = JSON.stringify(doc); edit(b => apply(b, input.value)); view.draw(); },
        onchange: () => { if (before !== null && before !== JSON.stringify(doc)) remember(before); before = null; refresh(); } }, attrs));
      return input;
    };
    const colour = live({ type: 'color', 'aria-label': 'Colour of the selected shape' }, (b, v) => { b.color = v; });
    const options = [['overlap', 'Overlap'], ['light', 'Light emission', 'Brightness', 0.6], ['opacity', 'Transparency', 'Opacity', 0.5]].map(([key, label, barName, start]) => {
      const check = h('input', { type: 'checkbox', onchange: () => change(() => {
        edit(b => { if (check.checked) b[key] = start || true; else delete b[key]; });
      }) });
      const level = barName && live({ type: 'range', min: '10', max: '100', step: '5' }, (b, v) => { b[key] = Number(v) / 100; });
      const caption = h('span'), bar = barName && h('label', null, caption, level);
      return { key, barName, check, level, caption, bar, nodes: [h('label', { class: 'ctor-check' }, check, label), bar] };
    });
    const plain = btn('Default colour', () => { change(() => edit(b => { delete b.color; })); });
    let closePreview = null;
    const stage = h('div', { class: 'ctor-stage' });
    body.append(stage, h('div', { class: 'ctor-panel' },
      h('label', { class: 'ctor-check' }, mirrorBox, 'Symmetry'),
      h('label', null, rock ? 'Object name' : 'Ship name', nameIn),
      h('div', { class: 'ctor-row' }, btn('Download JSON', download, 'btn-primary'), btn('Load JSON', () => file.click()), file),
      msg,
      h('div', { class: 'ctor-row' }, start, undo),
      h('p', { class: 'ctor-label' }, 'Add a shape'),
      h('div', { class: 'ctor-add' }, B.SHAPES.map(s => btn(s[0].toUpperCase() + s.slice(1), () => add(s)))),
      h('p', { class: 'ctor-label' }, 'Selected shape'),
      h('div', { class: 'ctor-row' }, modes),
      h('div', { class: 'ctor-row ctor-colour' }, h('label', null, 'Colour', colour), plain),
      h('p', { class: 'ctor-label' }, 'Cube options'), options.flatMap(o => o.nodes),
      sizeRow));

    const view = createView(stage, {
      doc: () => doc, selected: () => selected, mode: () => mode, remove, sym: () => symmetry, showSizes,
      select(i) { selected = i; refresh(); },
      finish(before, moved, twin) {                                        // a drag ended: attach a moved shape, keep one undo step
        const attached = moved && B.settle(doc.blocks, selected, twin, symmetry);
        if (moved && twin >= 0 && B.centred(doc.blocks[selected])) {   // the two halves met on the plane: one shape
          doc.blocks.splice(twin, 1); if (twin < selected) selected--;
        }
        if (JSON.stringify(doc) !== before) remember(before);
        refresh();
        if (moved) say(doc.blocks[selected].overlap ? 'Overlap is on, so it stays where you put it.' : attached ? 'Attached to the ship.' : 'Not attached. Drag it closer to the ship.');
      }
    });
    stage.append(h('div', { class: 'ctor-tools' }, del, copy, btn('Preview', () => { closePreview = STS.ui.shipPreview(doc); })));
    function refresh() {
      nameIn.value = doc.name;
      del.disabled = selected === null || doc.blocks.length === 1;
      undo.disabled = !history.length;
      copy.disabled = selected === null;
      showSizes(selected === null ? null : doc.blocks[selected]);
      const current = selected === null ? null : doc.blocks[selected];
      colour.disabled = plain.disabled = !current;
      colour.value = (current && current.color) || B.DEFAULT_COLOR;
      const cube = !!current && current.shape === 'cube';
      for (const o of options) {
        const value = cube ? current[o.key] : undefined;
        o.check.disabled = !cube; o.check.checked = !!value;
        if (!o.bar) continue;
        o.bar.hidden = !value;
        if (value) { o.caption.textContent = o.barName + ' ' + Math.round(value * 100) + '%'; o.level.value = Math.round(value * 100); }
      }
      view.draw();
    }
    refresh(); view.fit();
    return () => { store[kind] = { doc, selected, history }; if (closePreview) closePreview(); view.dispose(); };
  }

  /** 3D editor: Move mode drags shapes (or one axis by its arrow), Size mode resizes by the arrows; empty space turns. */
  function createView(stage, api) {
    const B = STS.blueprint, none = { draw() {}, fit() {}, dispose() {} };
    let renderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true }); }
    catch (e) { stage.append(h('p', { class: 'bf-error', role: 'alert' }, 'The 3D view is not available (WebGL or three.js is missing). Shapes can be edited only in the 3D view.')); return none; }
    const V = (x, y, z) => new THREE.Vector3(x, y, z);
    const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(45, 1, 0.1, 5000), parts = new THREE.Group(), arrows = new THREE.Group(), ghost = new THREE.Group(), glow = new THREE.Group();     // glow: never picked, never counted by fit()
    const flame = new THREE.ConeGeometry(0.5, 1, 24, 1, true); flame.translate(0, 0.5, 0); flame.rotateX(-Math.PI / 2);   // base on the nozzle, tip toward -Z
    const nozzle = new THREE.PlaneGeometry(0.8, 0.8);
    const shine = (color, opacity) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const tri = new THREE.Shape([[-0.5, -0.5], [0.5, -0.5], [0, 0.5]].map(p => new THREE.Vector2(p[0], p[1])));
    const prism = new THREE.ExtrudeGeometry(tri, { depth: 1, bevelEnabled: false }); prism.translate(0, 0, -0.5); prism.rotateX(Math.PI / 2);
    const cube = new THREE.BoxGeometry(1, 1, 1), geos = { cube, thruster: cube, triangle: prism };
    const edges = { cube: new THREE.EdgesGeometry(cube), triangle: new THREE.EdgesGeometry(prism) }; edges.thruster = edges.cube;
    const grip = new THREE.CylinderGeometry(0.11, 0.11, 1, 8), ray = new THREE.Raycaster();
    const light = new THREE.DirectionalLight(0xffffff, 0.7); light.position.set(3, 5, 4);
    const floor = new THREE.GridHelper(40, 40, 0x3a4454, 0x2a3240);
    const nose = new THREE.ArrowHelper(V(0, 0, 1), V(0, 0, 0), 1, 0xe9edf3);
    scene.background = new THREE.Color(0x0d1016);
    scene.add(new THREE.AmbientLight(0xffffff, 0.55), light, parts, arrows, ghost, glow, floor, nose);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    stage.append(renderer.domElement, h('p', { class: 'ctor-hint' }, 'Move: drag a shape (Shift for up and down) or one arrow. Size: drag an arrow. A green outline shows where it will attach. Faded shapes are not attached.'));
    let drag = null, yaw = 0.8, pitch = 0.6, dist = 12;
    const target = V(0, 0, 0);
    const place = () => {
      cam.position.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(dist).add(target);
      cam.lookAt(target); cam.updateMatrixWorld();
    };
    const render = () => { place(); renderer.render(scene, cam); };
    const clear = () => { for (const g of [parts, arrows, ghost, glow]) { g.traverse(o => { if (o.material) o.material.dispose(); }); g.clear(); } };
    function draw() {
      const blocks = api.doc().blocks, sel = api.selected(), main = B.body(blocks);
      clear();
      blocks.forEach((b, i) => {
        const m = new THREE.Mesh(geos[b.shape], new THREE.MeshLambertMaterial({ color: b.color || B.DEFAULT_COLOR, transparent: !main.has(i), opacity: main.has(i) ? 1 : 0.55 }));
        m.position.set(b.x, b.y, b.z); m.scale.set(b.w, b.h, b.l); m.userData.index = i;
        m.add(new THREE.LineSegments(edges[b.shape], new THREE.LineBasicMaterial({ color: i === sel ? 0xffa63d : 0xc5d3e8, depthTest: i !== sel, transparent: true })));
        parts.add(m);
      });
      let lamps = 0;
      const lamp = (x, y, z, color, power, reach) => {              // a few real lights, so neighbouring shapes are lit too
        if (lamps++ >= 8) return;
        const l = new THREE.PointLight(color, power, reach); l.position.set(x, y, z); glow.add(l);
      };
      blocks.forEach((t, i) => {
        const mesh = parts.children[i], m = mesh.material;
        if (t.opacity) { m.transparent = true; m.opacity *= t.opacity; m.depthWrite = false; }
        if (t.light) {
          m.emissive.set(t.color || B.DEFAULT_COLOR).multiplyScalar(t.light);
          const halo = new THREE.Mesh(cube, shine(t.color || B.DEFAULT_COLOR, 0.3 * t.light)), pad = 0.15 + 0.35 * t.light;
          halo.position.copy(mesh.position); halo.scale.set(t.w + pad, t.h + pad, t.l + pad); glow.add(halo);
          lamp(t.x, t.y + t.h / 2 + 0.3, t.z, t.color || B.DEFAULT_COLOR, 1.5 * t.light, 3 + 5 * t.light);
        }
        if (t.shape === 'thruster') {                                // the exhaust leaves the rear face
          const rear = t.z - t.l / 2, wide = Math.min(t.w, t.h), long = Math.max(0.8, wide * 2.5);
          const face = new THREE.Mesh(nozzle, shine(0xbfe6ff, 1)); face.position.set(t.x, t.y, rear - 0.01); face.scale.set(t.w, t.h, 1);
          glow.add(face);
          [[1, 1, 0x2f8fff, 0.55], [0.55, 0.65, 0xbfe6ff, 0.8]].forEach(([width, length, color, opacity]) => {
            const cone = new THREE.Mesh(flame, shine(color, opacity));
            cone.position.set(t.x, t.y, rear); cone.scale.set(t.w * width, t.h * width, long * length); glow.add(cone);
          });
          lamp(t.x, t.y, rear - 0.4, 0x4fb8ff, 2, 3 + wide * 3);
        }
      });
      const b = blocks[sel];
      const pair = !b || !api.sym() ? -1 : drag && drag.twin !== undefined ? drag.twin : B.twin(blocks, sel);
      if (pair >= 0) parts.children[pair].children[0].material.color.set(0xc98a45);
      if (api.sym()) {                                               // the symmetry plane, x = 0
        const box = new THREE.Box3().setFromObject(parts);
        const deep = Math.max(Math.abs(box.min.z), Math.abs(box.max.z)) * 2 + 2, high = box.max.y - box.min.y + 2;
        const sheet = new THREE.Mesh(nozzle, shine(0xb48cff, 0.12));
        sheet.rotation.y = Math.PI / 2; sheet.position.y = (box.max.y + box.min.y) / 2; sheet.scale.set(deep / 0.8, high / 0.8, 1); glow.add(sheet);
      }
      if (b && drag && drag.moved) {                                 // where the shape will land if released now
        const copy = blocks.map(o => Object.assign({}, o));
        if (B.settle(copy, sel, pair, api.sym())) for (const n of pair >= 0 ? [sel, pair] : [sel]) {
          const t = copy[n], g = new THREE.Mesh(geos[t.shape], new THREE.MeshBasicMaterial({ color: 0x5fd66f, transparent: true, opacity: 0.35, depthWrite: false }));
          g.position.set(t.x, t.y, t.z); g.scale.set(t.w, t.h, t.l);
          g.add(new THREE.LineSegments(edges[t.shape], new THREE.LineBasicMaterial({ color: 0x5fd66f, depthTest: false })));
          ghost.add(g);
        }
      }
      if (b) {
        const others = blocks.filter((_, i) => i !== sel), len = dist * 0.11;
        [['x', 'w', 0xff5c50], ['y', 'h', 0x5fd66f], ['z', 'l', 0x4f8dff]].forEach(([axis, size, color]) => {
          const mean = others.length ? others.reduce((n, o) => n + o[axis], 0) / others.length : b[axis];
          const dir = b[axis] < mean - 0.05 ? -1 : 1;                 // arrows point away from the ship
          const v = V(0, 0, 0); v[axis] = dir;
          const from = V(b.x, b.y, b.z); from[axis] += dir * b[size] / 2;
          const arrow = new THREE.ArrowHelper(v, from, len, color, len * 0.35, len * 0.22);
          const hit = new THREE.Mesh(grip, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
          hit.scale.set(len, len, len); hit.position.y = len / 2; hit.userData = { axis, dir, from };
          arrow.traverse(o => { if (o.material) { o.material.depthTest = false; o.material.transparent = true; o.renderOrder = 2; } });
          arrow.add(hit); arrows.add(arrow);
        });
      }
      render();
    }
    function fit() {
      const box = new THREE.Box3().setFromObject(parts), size = box.getSize(V(0, 0, 0)).length();
      box.getCenter(target); dist = Math.max(6, size * 1.4);
      floor.position.y = box.min.y - 0.05;
      nose.position.set(target.x, target.y, box.max.z); nose.setLength(size * 0.18);
      draw();
    }
    const zoom = f => { dist = Math.min(2000, Math.max(2, dist * f)); place(); draw(); };
    const turn = (dy, dp) => { yaw += dy; pitch = Math.max(-1.4, Math.min(1.4, pitch + dp)); render(); };

    const el = renderer.domElement;
    el.tabIndex = 0;
    el.setAttribute('aria-label', '3D ship editor. Arrow keys turn, plus and minus zoom, Delete removes the selected shape.');
    const aim = e => {
      const r = el.getBoundingClientRect();
      ray.setFromCamera({ x: (e.clientX - r.left) / r.width * 2 - 1, y: 1 - (e.clientY - r.top) / r.height * 2 }, cam);
    };
    /** Distance along the line (origin o, unit direction a) of its point nearest the mouse ray; null when looking straight along it. */
    const along = (o, a) => {
      const d = ray.ray.direction, w = o.clone().sub(ray.ray.origin), k = a.dot(d), den = 1 - k * k;
      return den < 0.02 ? null : (k * d.dot(w) - a.dot(w)) / den;
    };
    const onPlane = plane => ray.ray.intersectPlane(plane, V(0, 0, 0));
    function movePlane(point, up) {
      const normal = up ? V(Math.sin(yaw), 0, Math.cos(yaw)) : V(0, 1, 0);
      return new THREE.Plane().setFromNormalAndCoplanarPoint(normal, point);
    }
    const couple = () => {                                           // remember the mirror image for the whole drag
      if (!api.sym()) return;
      const blocks = api.doc().blocks, i = api.selected();
      drag.twin = B.twin(blocks, i); drag.own = drag.twin < 0 && B.centred(blocks[i]);
    };
    el.addEventListener('pointerdown', e => {
      if (e.button !== 0 || drag) return;
      el.focus({ preventScroll: true }); el.setPointerCapture(e.pointerId);
      scene.updateMatrixWorld(); aim(e);
      const base = { id: e.pointerId, x: e.clientX, y: e.clientY, far: 0, before: JSON.stringify(api.doc()) };
      const handle = ray.intersectObjects(arrows.children, true).find(o => o.object.userData.axis);
      if (handle && api.mode() === 'size') {
        const u = handle.object.userData, v = V(0, 0, 0); v[u.axis] = u.dir;
        drag = Object.assign(base, { kind: 'size', axis: u.axis, dir: u.dir, from: u.from, v, t0: along(u.from, v), start: Object.assign({}, api.doc().blocks[api.selected()]) });
        return couple();
      }
      if (handle) {
        const u = handle.object.userData, v = V(0, 0, 0); v[u.axis] = 1;
        drag = Object.assign(base, { kind: 'slide', axis: u.axis, from: u.from, v, t0: along(u.from, v), start: Object.assign({}, api.doc().blocks[api.selected()]) });
        return couple();
      }
      const under = ray.intersectObjects(parts.children, false);
      const hit = under.find(o => o.object.userData.index === api.selected()) || under.find(o => api.doc().blocks[o.object.userData.index].overlap) || under[0];
      if (!hit) { drag = Object.assign(base, { kind: 'turn' }); return; }
      api.select(hit.object.userData.index);
      if (api.mode() === 'size') { drag = null; return; }            // in Size mode a press on a shape only selects it
      drag = Object.assign(base, { kind: 'move', point: hit.point.clone(), start: Object.assign({}, api.doc().blocks[api.selected()]) });
      couple();
    });
    el.addEventListener('pointermove', e => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      drag.x = e.clientX; drag.y = e.clientY; drag.far += Math.abs(dx) + Math.abs(dy);
      if (drag.kind === 'turn') return turn(-dx * 0.01, dy * 0.01);
      if (drag.far < 5) return;
      aim(e);
      const blocks = api.doc().blocks, i = api.selected();
      if (drag.kind === 'size') {
        const t = along(drag.from, drag.v);
        if (t === null || drag.t0 === null) return;
        blocks[i] = B.resize(drag.start, drag.axis, drag.dir, t - drag.t0, drag.own && drag.axis === 'x');
      } else if (drag.kind === 'slide') {
        const t = along(drag.from, drag.v);
        if (t === null || drag.t0 === null) return;
        blocks[i][drag.axis] = B.round(Math.max(-500, Math.min(500, drag.start[drag.axis] + t - drag.t0)));
        drag.moved = true;
      } else {
        const up = e.shiftKey, b = blocks[i];
        if (!drag.plane || drag.up !== up) {                          // (re)anchor when the direction of movement changes
          const point = drag.point.clone().add(V(b.x - drag.start.x, b.y - drag.start.y, b.z - drag.start.z));
          Object.assign(drag, { up, plane: movePlane(point, up), anchor: point, origin: Object.assign({}, b) });
        }
        const p = onPlane(drag.plane);
        if (!p) return;
        for (const k of up ? ['y'] : ['x', 'z']) b[k] = B.round(Math.max(-500, Math.min(500, drag.origin[k] + p[k] - drag.anchor[k])));
        drag.moved = true;
      }
      if (drag.own) blocks[i].x = 0;                                 // a shape on the plane stays on it
      if (drag.twin >= 0) blocks[drag.twin] = B.reflect(blocks[i]);
      api.showSizes(blocks[i]);
      draw();
    });
    const release = e => {
      if (!drag || e.pointerId !== drag.id) return;
      const d = drag; drag = null;
      if (d.kind === 'turn') { if (d.far < 5) api.select(null); }
      else api.finish(d.before, !!d.moved, d.twin === undefined ? -1 : d.twin);
    };
    el.addEventListener('pointerup', release);
    el.addEventListener('pointercancel', release);
    el.addEventListener('wheel', e => { e.preventDefault(); zoom(e.deltaY > 0 ? 1.1 : 0.9); }, { passive: false });
    el.addEventListener('keydown', e => {
      const t = { ArrowLeft: [-0.15, 0], ArrowRight: [0.15, 0], ArrowUp: [0, 0.15], ArrowDown: [0, -0.15] }[e.key];
      if (t) turn(t[0], t[1]); else if (e.key === '+' || e.key === '=') zoom(0.9); else if (e.key === '-') zoom(1.1);
      else if (e.key === 'Delete' || e.key === 'Backspace') api.remove(); else return;
      e.preventDefault();
    });
    const size = () => {
      const w = stage.clientWidth, ht = stage.clientHeight;
      if (!w || !ht) return;
      renderer.setSize(w, ht, false); cam.aspect = w / ht; cam.updateProjectionMatrix(); render();
    };
    const watch = new ResizeObserver(size); watch.observe(stage);
    return { draw, fit, dispose() { watch.disconnect(); clear(); [cube, prism, grip, flame, nozzle, edges.cube, edges.triangle].forEach(g => g.dispose()); renderer.dispose(); renderer.forceContextLoss(); } };
  }

  STS.registerScreen('constructor', {
    title: 'Constructor',
    className: 'ctor',
    mount(el, params) {
      const tab = TABS.find(t => t.id === params[0] && t.mount) || TABS[0];
      const body = h('div', { class: 'ctor-body' });
      el.append(h('header', { class: 'ctor-head' },
        h('a', { class: 'btn btn-link', href: '#/menu' }, 'Back to menu'), h('h1', null, 'Constructor'),
        h('nav', { 'aria-label': 'Constructor sections' }, TABS.map(t => h('button', {
          type: 'button', class: 'btn btn-sm', disabled: !t.mount, 'aria-current': t === tab ? 'page' : null,
          onclick: () => STS.navigate('/constructor/' + t.id) }, t.label)))), body);
      cleanup = tab.mount(body);
    },
    unmount() { if (cleanup) cleanup(); cleanup = null; }
  });
})();
