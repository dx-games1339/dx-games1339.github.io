/* Constructor preview: the ship drawn by the battle's own ship renderer (view/shipLook.js), with the battle's lights, camera angle and black sky.
   STS.ui.shipPreview(doc) -> close() */
(function () {
  'use strict';
  const { h } = STS.ui;

  STS.ui.shipPreview = doc => {
    const dialog = h('dialog', { class: 'ctor-preview', 'aria-label': 'Preview' });
    let stop = () => {};
    const close = () => { stop(); stop = () => {}; dialog.remove(); };
    dialog.addEventListener('close', close);
    dialog.append(h('button', { type: 'button', class: 'btn btn-sm', onclick: close }, 'Back to editing'));
    document.body.append(dialog); dialog.showModal();
    try { stop = draw(dialog, doc); }
    catch (e) { console.error(e); dialog.append(h('p', { class: 'bf-error', role: 'alert' }, 'The preview is not available (WebGL or three.js is missing).')); }
    return close;
  };

  function draw(box, doc) {
    const T = THREE, VIEW = STS.data.view;
    const renderer = new T.WebGLRenderer({ antialias: true, logarithmicDepthBuffer: true });
    renderer.setClearColor(0x000000, 1); renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, VIEW.camera.pixelRatioMax));
    const scene = new T.Scene(), camera = new T.PerspectiveCamera(VIEW.camera.fov.tactical, 1, 0.1, 5000);
    const sun = new T.DirectionalLight(VIEW.light.sun[0], VIEW.light.sun[1]); sun.position.set(...VIEW.light.sunAt);
    scene.add(new T.AmbientLight(VIEW.light.ambient[0], VIEW.light.ambient[1]), sun);

    // the ship in the game's frame: centred on x and z, its lowest point at y = 0
    const low = (k, s) => Math.min(...doc.blocks.map(b => b[k] - b[s] / 2)), high = (k, s) => Math.max(...doc.blocks.map(b => b[k] + b[s] / 2));
    const cx = (low('x', 'w') + high('x', 'w')) / 2, cz = (low('z', 'l') + high('z', 'l')) / 2, y0 = low('y', 'h');
    const tall = high('y', 'h') - y0, diameter = Math.hypot(high('x', 'w') - low('x', 'w'), tall, high('z', 'l') - low('z', 'l'));
    const shape = new T.Shape([[-0.5, -0.5], [0.5, -0.5], [0, 0.5]].map(p => new T.Vector2(p[0], p[1])));
    const prism = new T.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false }); prism.translate(0, 0, -0.5); prism.rotateX(Math.PI / 2);
    const prismEdges = new T.EdgesGeometry(prism);
    const part = b => Object.assign({ c: { x: b.x - cx, y: b.y - y0, z: b.z - cz }, h: { x: b.w / 2, y: b.h / 2, z: b.l / 2 }, color: b.color, light: b.light, opacity: b.opacity },
      b.shape === 'triangle' ? { geo: prism, edges: prismEdges } : {});
    const thrusters = doc.blocks.filter(b => b.shape === 'thruster').map(part);
    const none = { c: { x: 0, y: 0, z: 0 }, h: { x: 0, y: 0, z: 0 } };
    const spec = { boxes: doc.blocks.filter(b => b.shape !== 'thruster').map(part), thr: thrusters[0] || none, extra: thrusters.slice(1), cy: tall / 2, radius: diameter / 2, diameter };

    let height = 1;
    const rock = doc.type === 'object';                              // an object has no team colour, ring, name or light sweep
    const look = STS.view.createShipLook({ T, scene, camera, viewHeight: () => height, teamColor: i => rock ? '#70829c' : STS.data.teamColors[i] });
    const ship = look.make({ id: 'preview', spec, team: 0, x: 0, y: 0, heading: -Math.PI / 2, label: rock ? '' : doc.name, engines: thrusters.length > 0 });
    for (const t of spec.extra) {                                     // the renderer draws one thruster; the others share its materials
      const rear = t.c.z - t.h.z, wide = Math.max(t.h.x, t.h.y) * 2;
      const body = new T.Mesh(new T.BoxGeometry(t.h.x * 2, t.h.y * 2, t.h.z * 2), ship.thrMat); body.position.set(t.c.x, t.c.y, t.c.z);
      const plate = new T.Mesh(new T.PlaneGeometry(t.h.x * 1.6, t.h.y * 1.6), ship.plateMat); plate.position.set(t.c.x, t.c.y, rear - 0.01 * diameter / 6);
      const glow = new T.Sprite(ship.glow.material); glow.scale.setScalar(wide * 2.6); glow.position.set(t.c.x, t.c.y, rear - wide * 0.25);
      ship.group.add(body, plate, glow);
    }

    for (const b of spec.boxes) if (b.light) {                        // light-emitting cubes: a soft glow and a real light
      const color = b.color || '#70829c';
      const halo = new T.Sprite(new T.SpriteMaterial({ map: look.soft, color, transparent: true, blending: T.AdditiveBlending, depthWrite: false, opacity: b.light }));
      halo.scale.setScalar(Math.max(b.h.x, b.h.y, b.h.z) * 5); halo.position.set(b.c.x, b.c.y, b.c.z);
      const lamp = new T.PointLight(color, 1.5 * b.light, 3 + 5 * b.light); lamp.position.set(b.c.x, b.c.y + b.h.y + 0.3, b.c.z);
      ship.group.add(halo, lamp);
    }
    if (rock) ship.beacon.visible = false;
    const canvas = renderer.domElement, target = new T.Vector3(0, VIEW.hover + tall / 2, 0);
    let yaw = 2.4, pitch = 0.55, dist = Math.max(4, diameter * 2), drag = null, last = performance.now(), frame = 0;
    box.append(canvas);
    canvas.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', e => {
      if (!drag) return;
      yaw -= (e.clientX - drag.x) * 0.01; pitch = Math.max(-1.4, Math.min(1.4, pitch + (e.clientY - drag.y) * 0.01));
      drag = { x: e.clientX, y: e.clientY };
    });
    canvas.addEventListener('pointerup', () => { drag = null; });
    canvas.addEventListener('pointercancel', () => { drag = null; });
    canvas.addEventListener('wheel', e => { e.preventDefault(); dist = Math.max(2, Math.min(2000, dist * (e.deltaY > 0 ? 1.1 : 0.9))); }, { passive: false });
    const gate = STS.createFrameGate();
    const tick = now => {
      frame = requestAnimationFrame(tick);
      if (!gate(now, STS.settings.get('maxFps'))) return;
      const w = box.clientWidth, ht = box.clientHeight;
      if (canvas.width !== Math.floor(w * renderer.getPixelRatio()) || height !== ht) { height = ht; renderer.setSize(w, ht, false); camera.aspect = w / ht; camera.updateProjectionMatrix(); }
      camera.position.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(dist).add(target);
      camera.lookAt(target);
      if (!rock) look.step(Math.min(0.1, (now - last) / 1000), [ship]); last = now;
      renderer.render(scene, camera);
    };
    frame = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(frame); look.remove(ship); look.dispose(); prism.dispose(); prismEdges.dispose(); renderer.dispose(); renderer.forceContextLoss(); canvas.remove(); };
  }
})();
