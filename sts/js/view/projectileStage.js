/* The projectile preview stage (Constructor > Projectiles): one shot seen four ways at once (P4), in four upright columns. Each column
   shows one of: shooter and target 100 to 2500 u apart (seen from high behind the shooter, so the shot runs up the column), the view over
   the target's shoulder towards the shooter, or a free camera (the battle's free flight, view/camera.js). One renderer draws the four
   columns of its canvas; each view has its own scene, camera and effects engine, because effect size depends on the camera distance.
   Scripted, not simulated (A7): STS.view.projectileShot(opts) makes the events a battle would send for one shot; it is pure.
   STS.view.createProjectileStage(container, { shoulder, columns }) ->
     { fire(opts), setAutoFire(seconds, onDue), setPlayback({ paused, speed }), setShield(on), setK({ effects, particles }), setBloom(on), bloomAvailable, time(),
       rotate(i, yaw, pitch), reset(i), setColumn(i, column), setShoulder(distance), look(i, dx, dy), zoom(i, mul, dolly),
       hold(i, code, down), release(i), views(), cameras(), stats(), dispose() }.
   column: '100' ... '2500' | 'shoulder' | 'free', or { view, distance } (distance = the pair a free camera flies around).
   opts: { weaponType, weapon: stats when the type is not a weapon of the game, projectile, outcome, shield, charge: seconds of charge
   before the shot }; a shot joins those already on the stage. fire returns [{ id, distance, flight }] for the four views.
   Pause and speed scale the stage's clock, which shots, effects and auto-fire all run on. Bloom and the blasts' distortion lens are the
   battle's passes, one chain per view; a view draws through it only while one of the two has work. */
(function (root) {
  'use strict';
  const STS = root.STS = root.STS || {};
  STS.view = STS.view || {};
  const OUTCOMES = [['shield', 'Shield hit'], ['entry', 'Hull entry'], ['through', 'Entry and exit'], ['miss', 'Miss']];
  const DISTANCES = [100, 250, 500, 800, 1500, 2000, 2500], COLUMNS = ['250', '800', '2000', 'shoulder'], SHOULDER = 800, DELAY = 0.3, FOV = 40, RAD = Math.PI / 180;
  const PITCH = 70 * RAD;                       // side views: how far above the horizon the camera stands (90 = straight down)
  const LOWEST = -85 * RAD, HIGHEST = 88 * RAD; // how far a view can be turned down and up; short of the poles, where the picture flips
  const FILL = 0.8;                             // share of the half height or width the ships may take
  // four engines: each gets smaller particle pools than a battle, but as many shot slots, so that rapid auto-fire cuts no shot short
  const CAPS = { smoke: 4500, sparks: 3000, shots: 64, sprites: 48 };

  /** What the four columns show, in reading order. */
  const views = (columns, shoulder) => (columns || COLUMNS).map((column, i) => {
    const view = typeof column === 'string' ? column : column.view, own = view === 'free' ? column.distance : Number(view);
    const asked = view === 'shoulder' ? shoulder : own, distance = DISTANCES.includes(asked) ? asked : SHOULDER;
    return { id: 'c' + i, view, distance, shoulder: view === 'shoulder', free: view === 'free',
      title: view === 'shoulder' ? 'Over the target\u2019s shoulder' : view === 'free' ? 'Free' : distance + ' u' };
  });

  function projectileShot(o) {
    const D = o.distance || 250, def = o.weapon || STS.data.weapons[o.weaponType], hit = o.outcome !== 'miss';
    const start = o.start === undefined ? DELAY : o.start, flight = D / STS.rules.shotSpeed(def);       // the logical flight
    const M = STS.view.fxMath, look = M.weaponLook(o.weaponType, o.projectile && STS.projectiles.get(o.projectile));
    const seen = look.coreType === 'beam' ? 0 : D / M.visualSpeed(look, D);
    const charge = o.charge > 0 ? o.charge : 0, fired = start + charge, at = fired + flight;
    const base = { projectileId: o.id || 'stage', shooterId: 'shooter', targetId: 'target', weaponId: o.id || 'stage', weaponType: o.weaponType };      // a weapon per shot: charges may overlap
    const ev = (type, time, more) => Object.assign({ type, time }, base, more);
    const miss = STS.data.rules.projectile.miss, angle = 2 * Math.PI * Math.random(), r = miss.min + (miss.max - miss.min) * Math.random();    // as sim/weapons.js
    const to = hit ? { x: D, y: 0 } : { x: D + Math.cos(angle) * r, y: Math.sin(angle) * r };
    const events = [
      ev('ShotFired', fired, { projectile: o.projectile, hit, from: { x: 0, y: 0 }, to, arrivesAt: at }),
      ev('ProjectileArrived', at, { hit })
    ];
    if (charge) events.unshift(ev('ChargeStarted', start, { projectile: o.projectile, chargeTime: charge }));
    if (o.shield && (o.outcome === 'entry' || o.outcome === 'through')) events.push(ev('ShieldHit', at, { result: 'penetrated' }));   // the shot has to get through first
    if (o.outcome === 'shield') events.push(ev('ShieldHit', at, { result: 'deflected' }));
    if (o.outcome === 'entry' || o.outcome === 'through') events.push(ev('ComponentHit', at, { component: 'hull', outcome: null, penetrates: o.outcome === 'through' }));
    return { events, flight: seen, distance: D };
  }

  function createProjectileStage(container, options) {
    const T = root.THREE;
    if (!T) throw new Error('three.js is not loaded');
    const VIEW = STS.data.view, C = VIEW.camera, V3 = T.Vector3;
    const reducedMotion = () => !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches);
    const renderer = new T.WebGLRenderer({ antialias: (root.devicePixelRatio || 1) < 2, logarithmicDepthBuffer: true });
    renderer.setClearColor(0x000000, 1);
    const pixelRatio = Math.min(root.devicePixelRatio || 1, C.pixelRatioMax);
    renderer.setPixelRatio(pixelRatio);
    const canvas = renderer.domElement;
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', 'Projectile preview in four columns');
    container.append(canvas);
    const hulls = Object.keys(STS.data.hulls);
    let W = 0, H = 0, w = 1, h = 1, now = 0, last = 0, raf = 0, shots = 0, auto = null;
    let paused = false, speed = 1, shieldOn = false, bloomOn = false, shoulderAt = (options && options.shoulder) || SHOULDER;
    const custom = {};                                            // weapon type -> stats, for shots of no weapon of the game
    const kSet = { effects: { k: 0, max: 0 }, particles: { k: 0, max: 0 } };    // shared with every view's engine; 0 = not set
    let postOk = !!(T.EffectComposer && T.RenderPass && T.UnrealBloomPass);     // the post-processing scripts are optional

    /** The view's post-processing chain, built when first needed, so that nothing is held for it until then. null without it. */
    function composerOf(v) {
      if (v.post || !postOk) return v.post;
      try {
        const composer = STS.view.makeComposer(T, renderer);
        composer.setPixelRatio(pixelRatio);
        composer.addPass(new T.RenderPass(v.scene, v.camera));
        if (v.lens) composer.addPass(v.lens);
        const bloom = new T.UnrealBloomPass(new T.Vector2(1, 1), 0.9, 0.6, 0.7);     // the battle's numbers
        composer.addPass(bloom);
        v.post = { composer, bloom, w: 0, h: 0 };
      } catch (e) { postOk = false; if (root.console) console.warn('Post-processing unavailable:', e); }
      return v.post;
    }

    function draw(v) {
      const lensOn = !!(v.lens && v.fx.lensActive()), post = lensOn || bloomOn ? composerOf(v) : null;
      if (!post) { renderer.render(v.scene, v.camera); return; }
      if (post.w !== w || post.h !== h) { post.w = w; post.h = h; post.composer.setSize(w, h); }
      post.bloom.enabled = bloomOn;
      if (v.lens) v.lens.enabled = lensOn;
      post.composer.render();                                        // its last pass lands in the viewport set for this view
    }

    function freePost(v) {
      if (v.lens) v.lens.material.dispose();
      if (!v.post) return;
      const { composer, bloom } = v.post;
      composer.renderTarget1.dispose(); composer.renderTarget2.dispose(); composer.copyPass.material.dispose();
      bloom.dispose();
      [bloom.materialHighPassFilter, bloom.compositeMaterial, bloom.materialCopy, bloom.basic].concat(bloom.separableBlurMaterials).forEach(m => m.dispose());
      v.post = null;
    }

    function makeView(spec) {
      const scene = new T.Scene(), camera = new T.PerspectiveCamera(FOV, w / h, C.near, C.far);
      scene.add(new T.AmbientLight(VIEW.light.ambient[0], VIEW.light.ambient[1]));
      const sun = new T.DirectionalLight(VIEW.light.sun[0], VIEW.light.sun[1]); sun.position.set(...VIEW.light.sunAt); scene.add(sun);
      const ships = new Map();
      const look = STS.view.createShipLook({ T, scene, camera, viewHeight: () => h, teamColor: i => STS.data.teamColors[i % STS.data.teamColors.length], reducedMotion });
      const lens = postOk && T.ShaderPass && STS.view.makeLensPass ? STS.view.makeLensPass(T) : null;
      const fx = STS.view.createEffects({ T, scene, camera, look, ships, reducedMotion, lensPass: lens, caps: CAPS, kSet, minRange: spec.distance, weaponOf: type => custom[type] });
      for (const d of [
        { id: 'shooter', hull: hulls[0], team: 0, x: 0, heading: 0 },
        { id: 'target', hull: hulls[1] || hulls[0], team: 1, x: spec.distance, heading: Math.PI / 2 }        // broadside, so a shot can pass through
      ]) {
        const s = look.make(Object.assign({ y: 0, speed: 0, state: 'intact', label: '', shield: { up: d.id === 'target' && shieldOn, frac: 1 } }, d));
        ships.set(d.id, s); look.place(s);
      }
      const rocks = new T.Group(); scene.add(rocks);
      const ast = STS.view.createAsteroids({ T, group: rocks, soft: look.soft, hover: VIEW.hover, ships, fx });
      fx.setObstacles(ast); ast.build(previewAreas(fields, spec.distance));
      const view = Object.assign({ ast, scene, camera, look, ships, fx, lens, post: null, queue: [], yaw: 0, pitch: 0, rig: null, start: null, keys: new Set() }, spec);
      frameCamera(view);
      return view;
    }

    /** The camera as it stands before any turning: its place, the point it looks at, and the pivot it turns about. */
    function homePose(v) {
      const size = v.ships.get('target').OD, aspect = v.camera.aspect;
      if (v.shoulder) {                                           // behind and above the target, further back the narrower the column
        const back = size * Math.max(4, 2 / aspect), side = size * Math.max(0, Math.min(1, aspect - 0.3));
        return { pivot: new V3(v.distance, VIEW.hover, 0), eye: new V3(v.distance + back, VIEW.hover + 0.27 * back, side), at: new V3(0, VIEW.hover, 0) };
      }
      // the distance is set in frameCamera, from the way the camera faces
      const pivot = new V3(v.distance / 2, VIEW.hover, 0);
      return { pivot, eye: new V3(-Math.cos(PITCH), Math.sin(PITCH), 0).add(pivot), at: pivot };
    }

    /** The home pose, turned by the view's yaw and pitch about its pivot. A side view also moves in or out, so that both ships stay in
        its column however it is turned. The shoulder view turns about the target and stays at its distance from it. */
    function frameCamera(v) {
      const camera = v.camera;
      camera.aspect = w / h; camera.updateProjectionMatrix();
      if (v.rig) return;                                          // a free camera stays where it was flown
      const { pivot, eye, at } = homePose(v), fwd = at.clone().sub(eye).normalize();
      const home = Math.asin(-fwd.y);                             // the home view's angle above the horizon
      v.pitch = Math.max(LOWEST - home, Math.min(HIGHEST - home, v.pitch));
      const up = new V3(0, 1, 0), right = fwd.clone().cross(up).normalize();
      const turn = new T.Quaternion().setFromAxisAngle(up, v.yaw).multiply(new T.Quaternion().setFromAxisAngle(right, -v.pitch));
      const turned = p => p.clone().sub(pivot).applyQuaternion(turn).add(pivot);
      camera.position.copy(turned(eye)); camera.lookAt(turned(at));
      if (!v.shoulder) camera.position.copy(pivot).addScaledVector(camera.getWorldDirection(new V3()), -fitRange(v));
      camera.updateMatrixWorld();
    }

    /** How far from the pivot a side camera, facing as it does now, has to stand for both ships to be inside its column. */
    function fitRange(v) {
      const size = v.ships.get('target').OD, tan = Math.tan(FOV * RAD / 2) * FILL, q = v.camera.quaternion;
      const right = new V3(1, 0, 0).applyQuaternion(q), up = new V3(0, 1, 0).applyQuaternion(q), fwd = new V3(0, 0, -1).applyQuaternion(q);
      return Math.max(...[-1, 1].map(end => {
        const p = new V3(end * v.distance / 2, 0, 0), depth = p.dot(fwd);
        return Math.max((Math.abs(p.dot(right)) + size) / (tan * v.camera.aspect), Math.abs(p.dot(up)) / tan) - depth;
      }));
    }

    /** Hand the camera, where it stands now, to the battle's free flight. */
    function enterFree(v) {
      const d = v.camera.getWorldDirection(new V3()), size = () => ({ w, h });
      v.rig = STS.view.createCameraRig(T, v.camera, { map: () => null, size, followPos: () => null, pair: () => null });
      v.start = { position: v.camera.position.clone(), yaw: Math.atan2(-d.x, -d.z), pitch: Math.asin(Math.max(-1, Math.min(1, d.y))) };
      v.rig.setPose(v.start);
    }
    function rotate(i, yaw, pitch) { const v = all[i]; if (v.free) return; v.yaw += yaw; v.pitch += pitch; frameCamera(v); }
    function reset(i) {
      const v = all[i];
      if (v.rig) { v.rig.setPose(v.start); return; }
      v.yaw = v.pitch = 0; frameCamera(v);
    }
    // ---- input of a free camera, as in the battle
    function lookAround(i, dx, dy) { const v = all[i]; if (v.rig) v.rig.orbitBy(dx, dy); }
    function zoom(i, mul, dolly) { const v = all[i]; if (v.rig) v.rig.zoomBy(mul, dolly); }
    function hold(i, code, down) { const keys = all[i].keys; if (down) keys.add(code); else keys.delete(code); }
    const release = i => all[i].keys.clear();

    function freeView(v) {
      v.fx.dispose(); v.ast.dispose();
      freePost(v);
      for (const s of v.ships.values()) v.look.remove(s);
      v.ships.clear(); v.look.dispose();
    }

    let fields = (options && options.fields) || [];
    const all = views(options && options.columns, shoulderAt).map(makeView);
    /** Changed field settings: the rocks of every view are made again. */
    function setFields(next) { fields = next; for (const v of all) v.ast.build(previewAreas(fields, v.distance)); }
    const resetRocks = () => { for (const v of all) v.ast.restore(); };

    const gate = STS.createFrameGate();
    function tick(ms) {
      raf = requestAnimationFrame(tick);
      if (!gate(ms, STS.settings.get('maxFps'))) return;
      const real = last ? Math.min(0.1, (ms - last) / 1000) : 0; last = ms;
      const dt = paused ? 0 : real * speed; now += dt;              // the stage's clock; a paused stage is still drawn, so it can be turned
      const cw = container.clientWidth, ch = container.clientHeight;
      if (!cw || !ch) return;
      if (cw !== W || ch !== H) {
        W = cw; H = ch; w = Math.max(1, Math.floor(W / 4)); h = H;
        renderer.setSize(W, H, false); all.forEach(frameCamera);
      }
      if (auto && now >= auto.next) {
        auto.next += auto.every;
        if (auto.next <= now) auto.next = now + auto.every;           // never a burst to catch up
        auto.onDue();
      }
      const size = { x: Math.floor(w * pixelRatio), y: Math.floor(h * pixelRatio) };
      renderer.setScissorTest(false); renderer.clear(); renderer.setScissorTest(true);
      all.forEach((v, i) => {
        if (v.free && !v.rig) enterFree(v);                        // only now is the column's size known
        if (v.rig) v.rig.update(real, v.keys);                      // flying goes on while the shot is paused
        renderer.setViewport(i * w, 0, w, h); renderer.setScissor(i * w, 0, w, h);
        // the engine plays events in the order it is given them, so those of overlapping shots are handed over only when due
        while (v.queue.length && v.queue[0].time <= now) v.fx.event(v.queue.shift());
        v.look.step(dt, v.ships.values(), dt, 'off');
        v.fx.frame(now, dt);
        v.ast.frame(now, dt);
        v.fx.renderSmoke(renderer, size);
        draw(v);
      });
    }

    /** Fire one shot in every view; shots already flying carry on. -> [{ id, distance, flight }] */
    function fire(o) {
      const id = 'stage' + (++shots);
      if (o.weapon) custom[o.weaponType] = o.weapon;
      setShield(!!o.shield || o.outcome === 'shield');              // the newest shot sets the target's shield
      return all.map(v => {
        const shot = projectileShot(Object.assign({}, o, { distance: v.distance, id, start: now }));
        // the preview knows the result at once: it goes with the shot, which plays each part as it gets there
        const fired = shot.events.find(e => e.type === 'ShotFired').time;
        v.queue.push(...shot.events.map(e => e.type === 'ChargeStarted' ? e : Object.assign({}, e, { time: fired }, e.type === 'ShotFired' ? { outcomeKnown: true } : null)));
        v.queue.sort((a, b) => a.time - b.time);
        return { id: v.id, distance: v.distance, flight: shot.flight };
      });
    }

    function setShield(on) {
      shieldOn = !!on;
      all.forEach(v => { v.ships.get('target').d.shield.up = shieldOn; });
    }

    function setK(k) { for (const key of ['effects', 'particles']) Object.assign(kSet[key], k[key]); }

    function setPlayback(p) {
      if (p.paused !== undefined) paused = !!p.paused;
      if (p.speed > 0) speed = p.speed;
    }

    /** Call onDue now and then every `seconds` of the stage's clock, which stands still while the page is hidden. 0 stops. */
    function setAutoFire(seconds, onDue) { auto = seconds > 0 ? { every: seconds, onDue, next: auto ? Math.min(auto.next, now + seconds) : now } : null; }   // a new interval fires nothing

    /** Show something else in column i. A new pair is built anew, so nothing of the old one is left in it. Going free keeps the
        camera and the pair where they are. */
    function setColumn(i, column) {
      const old = all[i], next = views(all.map((v, n) => (n === i ? column : v)), shoulderAt)[i];
      if (next.free && next.distance === old.distance) {
        if (old.free) return;
        Object.assign(old, { view: next.view, title: next.title, free: true, shoulder: false });
        if (W) enterFree(old);
        return;
      }
      if (next.view === old.view && next.distance === old.distance) return;
      freeView(old); all[i] = makeView(next);
    }

    function setShoulder(distance) {
      shoulderAt = distance;
      all.forEach((v, i) => { if (v.shoulder) setColumn(i, 'shoulder'); });
    }

    function dispose() {
      cancelAnimationFrame(raf);
      all.forEach(freeView);
      renderer.dispose(); renderer.forceContextLoss(); canvas.remove();
    }

    raf = requestAnimationFrame(tick);
    return { setFields, resetRocks, fire, setAutoFire, setPlayback, setShield, setK, setBloom: on => { bloomOn = !!on; }, bloomAvailable: postOk, time: () => now, rotate, reset, setColumn, setShoulder, look: lookAround, zoom, hold, release, dispose, cameras: () => all.map(v => ({ yaw: v.yaw, pitch: v.pitch, position: v.camera.position.toArray() })), views: () => all.map(v => ({ id: v.id, view: v.view, distance: v.distance })), stats: () => all.map(v => v.fx.stats()) };
  }

  /** The preview's three asteroid fields: the Map tab's field settings, plus `enabled` and `fromTarget` (units from the target towards the shooter;
      negative: behind the target). Only the first is on at the start: 550 rocks, no ice. */
  function defaultPreviewFields() {
    return [0, 1, 2].map(i => Object.assign({ enabled: i === 0, fromTarget: 400, shape: 'round', size: 800, count: i ? 120 : 550, level: 0 },
      STS.blueprint.fieldDefaults(), i ? null : { iceShare: 0 }));
  }
  /** The game areas of the enabled fields for a view whose target stands `distance` from the shooter. */
  const previewAreas = (fields, distance) => fields.map((f, i) => f.enabled ? STS.mapdef.fieldArea(Object.assign({}, f, { x: distance - f.fromTarget, y: 0 }), i) : null).filter(Boolean);

  Object.assign(STS.view, { defaultPreviewFields, previewAreas, projectileShot, projectileViews: views, projectileDistances: DISTANCES, projectileOutcomes: OUTCOMES, createProjectileStage });
})(typeof globalThis !== 'undefined' ? globalThis : window);
