/* Asteroid fields, made of cuboid rock and ice asteroids in four size classes, own sun light, edge light and halos (Settings), heat / halo / scorch on rock hits,
   ships shoving rocks away (rubber band home), blast impulse, bloom disintegration. What a shot does to a rock asteroid is the projectile's asteroidImpact setting:
   nothing, contact and exit, disintegrate, or fragmentation into hot tumbling rocks that trail ribbons. Ice asteroids ignore that setting: every hit breaks them
   into ice pieces by the weapon's impact, with white-cyan trails and white halos, which fade out and are removed. A Force Wave at launch pushes rocks away. Visual only; rules are in sim/environment.js. Numbers: catalog view.asteroids.
   World axes: x = map x, y = height, z = -map y. */
(function (root) {
  'use strict';
  const STS = root.STS = root.STS || {};
  STS.view = STS.view || {};

  const ICE_PARTS = [[-0.18, -0.12, 0, 0.64, 0.76, 0.70], [0.20, 0.10, -0.08, 0.60, 0.80, 0.58], [0, -0.22, 0.20, 0.50, 0.50, 0.60]];   // cx cy cz sx sy sz

  function createAsteroids(ctx) {
    const T = ctx.T, V3 = T.Vector3, A = STS.data.view.asteroids, HOVER = ctx.hover, fx = ctx.fx, ships = ctx.ships, group = ctx.group;
    const PUSH = A.push, BL = A.blast, HT = A.heat, ICE = A.ice, FR = A.fragments, IB = A.iceBreak;
    const M = STS.view.fxMath, D = STS.data.view.destruction;
    const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
    const rand = (a, b) => a + Math.random() * (b - a);
    const rndVec = () => new V3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize();

    // ---- materials. The rocks have their own sun and ambient light; ships keep the game's lights (point flashes reach both).
    const L = A.light, az = L.azimuth * Math.PI / 180, el = L.elevation * Math.PI / 180;
    const uniforms = {
      uAstSunW: { value: new V3(Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az)) },
      uAstSun: { value: new T.Color(L.sunColor).multiplyScalar(L.sunInt) }, uAstAmb: { value: new T.Color(L.ambColor).multiplyScalar(L.ambInt) },
      uHeatC: { value: new T.Color(HT.glow) },
      uRimC: { value: new T.Color(A.rim.color) }, uRim: { value: new V3(A.rim.width, A.rim.minPx, A.rim.inner) }, uFillC: { value: new T.Color(A.fill.color) },
      uHaloC: { value: new T.Color(A.halo.color).multiplyScalar(STS.settings.get('asteroidHaloOpacity')) }, uHaloSize: { value: STS.settings.get('asteroidHaloSize') },
      // edge opacity, and its fade near the camera: x = distance of the minimum, y = distance of the full value, z = the minimum
      uRimOp: { value: STS.settings.get('asteroidRimOpacity') },
      uRimFade: { value: new V3(STS.settings.get('asteroidRimFadeMinDist'), STS.settings.get('asteroidRimFadeDist'), STS.settings.get('asteroidRimFadeMin')) }
    };
    const rimOn = STS.settings.get('asteroidRim'), haloOn = STS.settings.get('asteroidHalo') && STS.settings.get('asteroidHaloOpacity') > 0;      // read when the scene is made
    // edge light and fill (rocks only), so a rock seen from its unlit side keeps its shape
    const RIM_VARS = '#include <common>\nvarying vec3 vP, vN0, vW, vAx, vAy, vAz;';
    function addRim(sh) {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', RIM_VARS).replace('#include <begin_vertex>', `#include <begin_vertex>
        mat4 rimM = modelMatrix;
        #ifdef USE_INSTANCING
        rimM = modelMatrix * instanceMatrix;
        #endif
        vP = position; vN0 = normal;
        vAx = rimM[0].xyz; vAy = rimM[1].xyz; vAz = rimM[2].xyz;
        vW = (rimM * vec4(position, 1.0)).xyz;`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', RIM_VARS + `
        uniform vec3 uRimC, uRim, uFillC, uRimFade;
        uniform float uRimOp;
        float rockEdge(float p, vec3 ax, float faceN, vec3 V) {
          float len = length(ax), d = (0.5 - abs(p)) * len;
          float px = max(fwidth(d), 1e-5), w = min(max(uRim.x, uRim.y * px), 0.2 * len);
          float sil = dot(ax * sign(p), V) < 0.0 ? 1.0 : uRim.z;
          return (1.0 - step(0.5, abs(faceN))) * sil * clamp((w + 0.5 * px - d) / px, 0.0, 1.0);
        }`).replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        vec3 rimV = normalize(cameraPosition - vW);
        float rimLine = max(rockEdge(vP.x, vAx, vN0.x, rimV), max(rockEdge(vP.y, vAy, vN0.y, rimV), rockEdge(vP.z, vAz, vN0.z, rimV)));
        float rimT = clamp((length(cameraPosition - vW) - uRimFade.x) / max(uRimFade.y - uRimFade.x, 0.001), 0.0, 1.0);    // linear
        float rimA = mix(min(uRimFade.z, uRimOp), uRimOp, rimT);
        totalEmissiveRadiance += uRimC * rimA * rimLine * smoothstep(-0.3, 0.6, -dot(rimV, uAstSunW));
        vec3 fillDir = normalize(vec3(-uAstSunW.x, 0.9, -uAstSunW.z));
        totalEmissiveRadiance += diffuseColor.rgb * uFillC * max(dot(inverseTransformDirection(normal, viewMatrix), fillDir), 0.0);`);
    }
    // halo: a soft disc facing the camera, just behind each rock, so the rock hides its middle. Only when looking towards the sun.
    const haloGeo = () => new T.PlaneGeometry(1, 1);
    const haloMat = new T.ShaderMaterial({
      uniforms, transparent: true, depthWrite: false, blending: T.AdditiveBlending,
      vertexShader: `#include <common>
        #include <logdepthbuf_pars_vertex>
        uniform vec3 uAstSunW; uniform float uHaloSize;
        varying vec2 vUv; varying float vBack;
        void main() {
          mat4 M = modelMatrix * instanceMatrix;
          vec3 dims = vec3(length(M[0].xyz), length(M[1].xyz), length(M[2].xyz));
          vBack = smoothstep(-0.3, 0.6, -dot(normalize(cameraPosition - M[3].xyz), uAstSunW));
          vec4 mv = viewMatrix * vec4(M[3].xyz, 1.0);
          float d0 = max(length(mv.xyz), 1e-3), back = 0.5 * length(dims);
          mv.xyz *= (d0 + back) / d0;                       // behind the rock, along the view ray
          float r = uHaloSize * max(dims.x, max(dims.y, dims.z)) * (d0 + back) / d0;     // same size on screen
          mv.xy += position.xy * 2.0 * r * step(0.001, vBack);      // nothing to draw on the sunlit side
          vUv = uv;
          gl_Position = projectionMatrix * mv;
          #include <logdepthbuf_vertex>
        }`,
      fragmentShader: `#include <common>
        #include <logdepthbuf_pars_fragment>
        uniform vec3 uHaloC; varying vec2 vUv; varying float vBack;
        void main() {
          #include <logdepthbuf_fragment>
          float d = 2.0 * length(vUv - 0.5);
          float a = d < 0.4 ? mix(1.0, 0.45, d / 0.4) : mix(0.45, 0.0, clamp((d - 0.4) / 0.6, 0.0, 1.0));
          gl_FragColor = vec4(uHaloC * a * vBack, 1.0);
        }`
    });
    function patch(mat, heat, rim, own) {       // own: uniforms of this material alone, over the shared ones
      rim = rim && rimOn;
      if (rim) mat.extensions = { derivatives: true };       // fwidth on WebGL 1
      mat.onBeforeCompile = sh => {
        Object.assign(sh.uniforms, uniforms, own);
        const lights = T.ShaderChunk.lights_fragment_begin
          .replace('directionalLight = directionalLights[ i ];', 'directionalLight = directionalLights[ i ];\n directionalLight.direction = normalize( ( viewMatrix * vec4( uAstSunW, 0.0 ) ).xyz ); directionalLight.color = uAstSun;')
          .replace(/ambientLightColor/g, 'uAstAmb');
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uAstSunW, uAstSun, uAstAmb, uHeatC;' + (heat ? '\nvarying float vHeat;' : ''))
          .replace('#include <lights_fragment_begin>', lights);
        if (heat) {
          sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aHeat;\nvarying float vHeat;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvHeat = aHeat;');
          sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += uHeatC * vHeat;');
        }
        if (rim) addRim(sh);
      };
      mat.customProgramCacheKey = () => 'asteroid' + (heat ? '-heat' : '') + (rim ? '-rim' : '');
      return mat;
    }
    const iceEnv = (() => {                        // small procedural sky box for the ice to reflect
      const faces = [];
      for (let f = 0; f < 6; f++) {
        const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 128);
        const stops = f === 2 ? ['#dff4ff', '#9fd2ee'] : f === 3 ? ['#0b1a28', '#050b12'] : ['#bfe6fa', '#4f86a8', '#0c1d2c'];
        stops.forEach((s, i) => gr.addColorStop(i / (stops.length - 1), s)); g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
        if (f !== 2 && f !== 3) { g.fillStyle = 'rgba(255,255,255,0.95)'; g.fillRect(20 + f * 9, 18, 34, 14); g.fillStyle = 'rgba(255,255,255,0.6)'; g.fillRect(78, 50 + f * 3, 22, 8); }
        faces.push(c);
      }
      const t = new T.CubeTexture(faces); t.needsUpdate = true; return t;
    })();
    const rockMat = patch(new T.MeshStandardMaterial({ color: new T.Color().setScalar(A.rock.bright), roughness: A.rock.roughness, metalness: 0.05 }), true, true);
    const iceMat = patch(new T.MeshStandardMaterial({ color: new T.Color().setScalar(ICE.bright), roughness: 0.12, metalness: 0.15, envMap: iceEnv, envMapIntensity: ICE.reflect, emissive: 0x2c7a94, emissiveIntensity: ICE.glow }), false);

    function iceGeo() {
      const pos = [], nor = [], uv = [], idx = []; let base = 0;
      for (const [cx, cy, cz, sx, sy, sz] of ICE_PARTS) {
        const b = new T.BoxGeometry(sx, sy, sz); b.translate(cx, cy, cz);
        pos.push(...b.attributes.position.array); nor.push(...b.attributes.normal.array); uv.push(...b.attributes.uv.array);
        for (const i of b.index.array) idx.push(i + base); base += b.attributes.position.count; b.dispose();
      }
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
      return g;
    }

    // ---- fields
    let bursts = [], areas = [], fields = [], shots = [], queue = [], emitters = [], marks = [], ghosts = [], stamp = 0, clock = 0;
    const last = new Map();                        // ship id -> last position, for its velocity
    const M4 = new T.Matrix4(), P = new V3();
    const setInst = a => { a.mesh.setMatrixAt(a.i, M4.compose(P.set(a.x + a.ox, a.y + a.oy, a.z + a.oz), a.q, a.dims)); a.mesh.instanceMatrix.needsUpdate = true; };

    function rockColor(a) {
      return a.ice ? new T.Color().setHSL(0.5 + 0.03 * a.col, 0.15 + 0.6 * ((a.col * 5.7) % 1), 0.8 + 0.14 * ((a.col * 7.3) % 1))
        : new T.Color(A.rock.colorA).lerp(new T.Color(A.rock.colorB), (a.col * 7.3) % 1);
    }
    function fill(area) {
      const seed = String(area.seed !== undefined ? area.seed : 1), rng = STS.mapdef.rng(area.seed !== undefined ? area.seed : 1), iceRng = STS.mapdef.rng(Number(seed) + 7919);
      const n = area.count !== undefined ? area.count : Math.round(Math.PI * area.r * area.r * A.density);
      const f = { x: area.x, z: -area.y, r: area.r * (area.shape === 'square' ? Math.SQRT2 : 1), rocks: [], meshes: [], mats: [], maxRb: 1, dispMax: 0, moving: new Set(), hot: new Set() };
      const opt = (k, d) => area[k] !== undefined ? area[k] : d;
      const h0 = opt('h0', A.h0), h1 = opt('h1', A.h1), highPct = opt('highPct', A.highPct), bigHigh = opt('bigHigh', A.bigHigh);
      f.returns = area.returns !== false;
      // a height inside [lo, hi]: uniform, or (with a density plane) triangular with its peak on that plane
      const height = (lo, hi) => {
        const u = rng();
        if (area.dense === undefined || hi - lo < 1e-6) return lo + u * (hi - lo);
        const m = clamp(area.dense, lo, hi), w = hi - lo;
        return u < (m - lo) / w ? lo + Math.sqrt(u * w * (m - lo)) : hi - Math.sqrt((1 - u) * w * (hi - m));
      };
      const shares = opt('mix', A.classes.map(c => c.share)), total = shares.reduce((s, v) => s + v, 0) || 1;
      const cnt = shares.map(v => Math.floor(n * v / total)); cnt[shares.indexOf(Math.max(...shares))] += n - cnt.reduce((s, v) => s + v, 0);
      const ice = Array.from({ length: n }, (_, i) => i < Math.round(n * opt('iceShare', A.iceShare)));
      for (let i = n - 1; i > 0; i--) { const j = Math.floor(iceRng() * (i + 1)); const t = ice[i]; ice[i] = ice[j]; ice[j] = t; }
      const grid = new Map(), cell = 130, lists = new Map(); let gi = 0;
      for (let k = A.classes.length - 1; k >= 0; k--) {          // biggest first, so they find room
        const C = A.classes[k];
        for (let i = 0; i < cnt[k]; i++) {
          const s0 = C.min + rng() * (C.max - C.min), dims = new V3(s0 * (0.7 + 0.6 * rng()), s0 * (0.7 + 0.6 * rng()), s0 * (0.7 + 0.6 * rng()));
          const isIce = ice[gi++], u1 = rng(), u2 = rng(), u3 = rng(), s1 = Math.sqrt(1 - u1), s2 = Math.sqrt(u1);
          const q = new T.Quaternion(s1 * Math.sin(6.2832 * u2), s1 * Math.cos(6.2832 * u2), s2 * Math.sin(6.2832 * u3), s2 * Math.cos(6.2832 * u3));
          const rc = (dims.x + dims.y + dims.z) / 6 * 1.15;
          let band = [h0, h1]; const ceil = C.key === 'L' ? HOVER : C.key === 'X' ? 0 : null;
          if (rng() < highPct / 100) band = [A.highMin, A.highMax];
          else if (ceil !== null && band[0] < ceil && band[1] > ceil) band = rng() < bigHigh / 100 ? [ceil, band[1]] : [band[0], ceil];
          let pos = null;
          for (let tries = 0; tries < 8 && !pos; tries++) {
            const u = rng(), v = rng(), square = area.shape === 'square', rad = area.r * Math.sqrt(v);
            const x = f.x + (square ? (u * 2 - 1) * area.r : Math.cos(u * 6.2832) * rad), z = f.z + (square ? (v * 2 - 1) * area.r : Math.sin(u * 6.2832) * rad), y = height(band[0], band[1]);
            const gx = Math.floor(x / cell), gz = Math.floor(z / cell); let ok = true;
            for (let a = gx - 1; a <= gx + 1 && ok; a++) for (let b = gz - 1; b <= gz + 1 && ok; b++) for (const o of grid.get(a + ',' + b) || []) {
              if ((o.x - x) ** 2 + (o.y - y) ** 2 + (o.z - z) ** 2 < (o.rc + rc) ** 2) { ok = false; break; } }
            if (ok) pos = { x, y, z, key: gx + ',' + gz };
          }
          if (!pos) continue;
          const a = { cls: C.key, ice: isIce, i: 0, x: pos.x, y: pos.y, z: pos.z, ox: 0, oy: 0, oz: 0, vx: 0, vy: 0, vz: 0, idle: 0, cap: 0, stamp: 0, bt: 0, pin: false, pinL: 0, heat: 0,
            dims, q, qi: q.clone().invert(), rc, rb: dims.length() / 2, col: rng(), gone: false, halo: null, f, mesh: null };
          if (!grid.has(pos.key)) grid.set(pos.key, []); grid.get(pos.key).push(a);
          const mk = C.key + (isIce ? 'i' : ''); if (!lists.has(mk)) lists.set(mk, []); lists.get(mk).push(a); f.rocks.push(a); f.maxRb = Math.max(f.maxRb, a.rb);
        }
      }
      for (const list of lists.values()) {
        const g = list[0].ice ? iceGeo() : new T.BoxGeometry(1, 1, 1);
        g.setAttribute('aHeat', new T.InstancedBufferAttribute(new Float32Array(list.length), 1).setUsage(T.DynamicDrawUsage));
        const m = new T.InstancedMesh(g, list[0].ice ? iceMat : rockMat, list.length); m.instanceMatrix.setUsage(T.DynamicDrawUsage); m.frustumCulled = false;
        list.forEach((a, i) => { a.i = i; a.mesh = m; setInst(a); m.setColorAt(i, rockColor(a)); });
        group.add(m); f.meshes.push(m);
        if (haloOn && !list[0].ice) {                  // shares the rocks' matrices: a pushed or removed rock takes its halo along
          const h = new T.InstancedMesh(haloGeo(), haloMat, list.length); h.instanceMatrix = m.instanceMatrix; h.frustumCulled = false;
          group.add(h); f.meshes.push(h);
        }
      }
      return f;
    }
    function dropField(f) {
      for (const b of bursts.filter(b => b.f === f)) b.items.forEach(dropFragmentFx);
      bursts = bursts.filter(b => b.f !== f);
      for (const a of f.hot) killHalo(a);
      for (const m of f.meshes) { group.remove(m); m.geometry.dispose(); m.dispose(); }
      for (const m of f.mats) m.dispose();
    }
    function clear() {
      for (const f of fields) dropField(f);
      for (const d of marks) dropMark(d);
      for (const m of ghosts) { group.remove(m); m.geometry.dispose(); m.material.dispose(); }
      fields = []; shots = []; queue = []; emitters = []; marks = []; ghosts = []; last.clear(); clock = 0;
    }
    function build(list) { clear(); areas = list; fields = list.map(fill); }
    const restore = () => build(areas);
    /** Put one field's rocks back as generated; the other fields keep their state. */
    function restoreField(id) {
      const i = areas.findIndex(a => a.id === id), f = fields[i];
      if (!f) return;
      dropField(f);
      fields[i] = fill(areas[i]);
    }

    // ---- heat, scorch
    function killHalo(a) { if (a.halo) { group.remove(a.halo); a.halo.material.dispose(); a.halo = null; } }
    function heat(a, H) {
      if (a.frag) return;                                          // a fresh fragment is white-hot already
      a.h0 = a.heat; a.hT = 0; a.H = H; a.f.hot.add(a);
      if (!a.halo) { a.halo = new T.Sprite(new T.SpriteMaterial({ map: ctx.soft, transparent: true, blending: T.AdditiveBlending, depthWrite: false, opacity: 0 })); a.halo.renderOrder = 6; group.add(a.halo); }
    }
    const haloLo = new T.Color(HT.haloLo), haloHi = new T.Color(HT.haloHi);
    function stepHeat(f, dt) {
      for (const a of f.hot) {
        a.hT += dt; const H = a.H, att = a.mesh.geometry.attributes.aHeat;
        const h = a.hT < H.rise ? a.h0 + (1 - a.h0) * a.hT / H.rise : Math.pow(Math.max(0, 1 - (a.hT - H.rise) / H.fade), 2);
        a.heat = h; att.array[a.i] = h * H.peak; att.needsUpdate = true;
        const hh = Math.min(1.4, h * H.peak);
        a.halo.material.color.copy(haloLo).lerp(haloHi, clamp((hh - 0.35) / 0.9, 0, 1)); a.halo.material.opacity = Math.min(1, hh * 0.9);
        a.halo.scale.setScalar(Math.max(a.dims.x, a.dims.y, a.dims.z) * (2 + 1.6 * hh)); a.halo.position.set(a.x + a.ox, a.y + a.oy, a.z + a.oz);
        if (a.hT >= H.rise + H.fade) { att.array[a.i] = 0; a.heat = 0; killHalo(a); f.hot.delete(a); }
      }
    }
    const disc = new T.PlaneGeometry(1, 1), FRONT = new V3(0, 0, 1);
    function dropMark(d) { for (const m of [d.black, d.hot]) { group.remove(m); m.material.dispose(); } }
    function placeMark(d) {
      const a = d.a, n = d.ln.clone().applyQuaternion(a.q), p = d.lp.clone().applyQuaternion(a.q).add(P.set(a.x + a.ox, a.y + a.oy, a.z + a.oz));
      for (const [m, k] of [[d.black, 1], [d.hot, 2]]) { m.position.copy(p).addScaledVector(n, d.off * k); m.quaternion.setFromUnitVectors(FRONT, n); }
    }
    const rockHeat = (surface, phase) => surface.heat || STS.projectileFormat.effect('heat', phase);   // a rock is marked even by a projectile without a heat effect
    function addMark(a, pt, n, heat, k) {                              // black scorch and a cooling heat spot that ride on the rock
      const cap = r => Math.min(r, A.holeCap, 0.45 * Math.min(a.dims.x, a.dims.y, a.dims.z));
      const make = (color, r, add, order) => {
        const m = new T.Mesh(disc, new T.MeshBasicMaterial({ map: ctx.soft, color, transparent: true, depthWrite: false, blending: add ? T.AdditiveBlending : T.NormalBlending }));
        m.scale.set(r * 2.6, r * 2.6, 1); m.renderOrder = order; group.add(m); return m;
      };
      const d = { a, black: make(0x000000, cap(heat.dmgSize * k), false, 3), hot: make(heat.color, cap(heat.heatSize * k), true, 4), age: 0, wait: heat.delay, time: heat.heatTime, off: 0.012 * (1 + a.rb / 10),
        lp: pt.clone().sub(P.set(a.x + a.ox, a.y + a.oy, a.z + a.oz)).applyQuaternion(a.qi), ln: n.clone().applyQuaternion(a.qi) };
      d.black.visible = d.hot.visible = !(d.wait > 0); marks.push(d); placeMark(d); while (marks.length > 120) dropMark(marks.shift());
    }

    // ---- fragmentation: a rock breaks into a few new ones, white-hot, that fly off trailing ribbons, stop and cool to the usual rock
    const HOT = new T.Color(0xfff2dc), EMBER = new T.Color(0xff3a08), ICE_HOT = new T.Color(IB.hot), ICE_TAIL = new T.Color(IB.tail), WHITE = new T.Color(0xffffff), _wc = new T.Color(), _tc = new T.Color(), SPIN = new T.Quaternion();
    const classOf = size => A.classes.reduce((key, c) => (size >= c.min ? c.key : key), A.classes[0].key);
    function dropFragmentFx(it) {
      const rb = fx && fx.ribbons;
      for (const key of ['halo', 'white']) if (it[key]) { group.remove(it[key]); it[key].material.dispose(); it[key] = null; }
      if (it.rb && rb) rb.remove(it.rb);
      it.rb = null; it.a.frag = null;
    }
    /** Break rock a: hit by the shot s flying along s.dir. A rock asteroid by the settings of projectile P, an ice one by s.impact (P is not read). */
    function shatter(a, s, P) {
      const f = a.f, I = a.ice ? M.iceBreak(IB, s.impact || 0, Math.random()) : null;
      const n = I ? I.count : FR.min + Math.floor(Math.random() * (FR.max - FR.min + 1));
      const weights = Array.from({ length: n }, () => rand(1 - FR.sizeRand, 1 + FR.sizeRand)), sum = weights.reduce((t, w) => t + w, 0);
      const volume = a.dims.x * a.dims.y * a.dims.z * (I ? I.volume : FR.volume);
      const centre = new V3(a.x + a.ox, a.y + a.oy, a.z + a.oz);
      const axis = s.dir.clone().normalize(); if (!I && P.fragToward === 'back') axis.negate();
      const side = new V3().crossVectors(axis, Math.abs(axis.y) < 0.9 ? new V3(0, 1, 0) : new V3(1, 0, 0)).normalize(), up = new V3().crossVectors(side, axis);
      a.gone = true; hide(a);

      const own = { uHeatC: { value: new T.Color() } };
      const mat = patch(new T.MeshStandardMaterial().copy(a.mesh.material), true, !a.ice, own);
      mat.transparent = false; mat.opacity = 1;                     // a may be a piece that was fading
      const geo = a.ice ? iceGeo() : new T.BoxGeometry(1, 1, 1);
      geo.setAttribute('aHeat', new T.InstancedBufferAttribute(new Float32Array(n).fill(1), 1).setUsage(T.DynamicDrawUsage));
      const mesh = new T.InstancedMesh(geo, mat, n); mesh.instanceMatrix.setUsage(T.DynamicDrawUsage); mesh.frustumCulled = false;
      const sure = I ? -1 : Math.floor(Math.random() * n);             // this one is aberrant whatever the chance says
      const items = weights.map((w, i) => {
        const dims = new V3(rand(0.7, 1.3), rand(0.7, 1.3), rand(0.7, 1.3));
        dims.multiplyScalar(Math.cbrt(volume * w / sum / (dims.x * dims.y * dims.z)));
        const u = M.randomQuat(Math.random(), Math.random(), Math.random()), q = new T.Quaternion(u.x, u.y, u.z, u.w);
        const at = centre.clone().addScaledVector(rndVec(), a.rb * 0.4);
        const c = { cls: classOf(Math.max(dims.x, dims.y, dims.z)), ice: a.ice, i, x: at.x, y: at.y, z: at.z, ox: 0, oy: 0, oz: 0, vx: 0, vy: 0, vz: 0, idle: 0, cap: 0, stamp: 0, bt: 0, pin: false, pinL: 0, heat: 0,
          dims, q, qi: q.clone().invert(), rc: (dims.x + dims.y + dims.z) / 6 * 1.15, rb: dims.length() / 2, col: Math.random(), gone: false, halo: null, f, mesh, born: s.id };
        f.rocks.push(c); f.maxRb = Math.max(f.maxRb, c.rb); setInst(c); mesh.setColorAt(i, rockColor(c));
        // somewhere between the flight line and the fragment angle, all round it
        // (ice: anywhere within the cone of the weapon's impact)
        const wild = !I && (i === sure || Math.random() * 100 < P.fragAberrant);
        const off = (I ? Math.random() * I.cone : wild ? P.fragTight + Math.random() * Math.max(0, P.fragAngle - P.fragTight) : Math.random() * P.fragTight) * Math.PI / 180, turn = Math.random() * 6.2832;
        const dir = axis.clone().multiplyScalar(Math.cos(off)).addScaledVector(side, Math.sin(off) * Math.cos(turn)).addScaledVector(up, Math.sin(off) * Math.sin(turn));
        const halo = new T.Sprite(new T.SpriteMaterial({ map: ctx.soft, transparent: true, blending: T.AdditiveBlending, depthWrite: false, opacity: 0 }));
        halo.renderOrder = 6; group.add(halo);
        const white = new T.Sprite(halo.material.clone()); white.material.color.set(0xffffff); white.renderOrder = 7; group.add(white);
        const v0 = I ? I.force * (1 + IB.forceRand * rand(-1, 1)) : P.fragForce * (1 + P.fragRandom / 100 * rand(-1, 1)) * (1 + P.fragImpulse / 100 * rand(-1, 1));
        const it = { a: c, dir, v0, axis: rndVec(), spin: rand(FR.spin[0], FR.spin[1]), halo, white, fade: 1,
          rb: fx && fx.ribbons ? fx.ribbons.make(TRAIL) : null, S: [], last: -1e9, hk: rand(0.8, 1.2) };
        c.frag = it;
        return it;
      });
      group.add(mesh); f.meshes.push(mesh); f.mats.push(mat);
      let surface = null;
      if (haloOn && !a.ice) { const hm = haloMat.clone(); hm.uniforms = Object.assign({}, uniforms, { uHaloC: { value: uniforms.uHaloC.value.clone() } }); f.mats.push(hm); surface = hm.uniforms.uHaloC.value;
        const h = new T.InstancedMesh(haloGeo(), hm, n); h.instanceMatrix = mesh.instanceMatrix; h.frustumCulled = false; group.add(h); f.meshes.push(h); }
      const burst = { f, geo, mesh, mat, ice: a.ice, heat: own.uHeatC.value, items, surface, t: 0 };
      bursts.push(burst); stepBurst(burst, 0);
    }
    const TRAIL = 200;                                             // points of one fragment's ribbon
    /** For the shader warm-up: break one rock and one ice rock, so their fragments' materials exist before a battle needs them. */
    function shatterSample() {
      const P = { fragToward: 'target', fragTight: 3, fragAngle: 30, fragAberrant: 30, fragForce: 1, fragRandom: 0, fragImpulse: 0 };
      for (const ice of [false, true]) for (const f of fields) { const a = f.rocks.find(r => !r.gone && r.ice === ice); if (a) { shatter(a, { id: 'warm', dir: new V3(1, 0, 0) }, P); break; } }
    }
    const haloSize = it => Math.max(it.a.dims.x, it.a.dims.y, it.a.dims.z) * 1.8 * D.wreck.halo;    // radius of the coloured halo, about
    /** Halos add up, so bunched ones are made more transparent: each fades by how much the others overlap it. */
    function crowding() {
      const all = bursts.flatMap(b => b.items).filter(it => !it.a.gone && it.halo && it.halo.material.opacity > 0);
      for (const it of all) {
        let n = 0; const p = it.a, r = haloSize(it);
        for (const o of all) if (o !== it) n += Math.max(0, 1 - Math.hypot(p.x + p.ox - o.a.x - o.a.ox, p.y + p.oy - o.a.y - o.a.oy, p.z + p.oz - o.a.z - o.a.oz) / (r + haloSize(o)));
        it.fade = 1 / (1 + n);
      }
      for (const b of bursts) if (b.surface) b.surface.copy(uniforms.uHaloC.value).multiplyScalar(b.items.reduce((t, it) => t + it.fade, 0) / b.items.length);
    }
    /** Take an ice burst's pieces out of the scene and out of their field. */
    function removeBurst(b) {
      const f = b.f;
      for (const it of b.items) { it.a.gone = it.a.expired = true; hide(it.a); }
      f.rocks = f.rocks.filter(a => a.mesh !== b.mesh);
      f.meshes = f.meshes.filter(m => m !== b.mesh); group.remove(b.mesh); b.geo.dispose(); b.mesh.dispose();
      f.mats = f.mats.filter(m => m !== b.mat); b.mat.dispose();
    }
    /** false when the burst is over. Rock: it is cold, its pieces are then ordinary rocks. Ice: its pieces have faded out and are removed. */
    function stepBurst(b, dt) {
      const WK = D.wreck, F = D.flyers, T0 = FR.stop, fade = F.trail, was = b.t;
      b.t += dt;
      // white-hot for FR.white seconds, then an ember that dims slowly at first and is out at FR.cool
      const white = Math.max(0, 1 - b.t / FR.white), u = clamp((b.t - FR.white) / (FR.cool - FR.white), 0, 1), h = white > 0 ? 0.75 + 0.65 * white : 0.75 * (1 - u * u * u);
      // a push that is spent in T0 seconds, and a drift that slows down evenly until FR.drift
      const drift = t => { const d = Math.min(t, FR.drift); return FR.driftSpeed * (d - d * d / (2 * FR.drift)); };
      const tail = b.ice ? ICE_TAIL : EMBER;
      _wc.copy(tail).lerp(b.ice ? ICE_HOT : HOT, white);
      b.heat.copy(_wc).multiplyScalar(b.ice ? IB.glow * h : WK.heat * h * 1.8);
      let trails = false;
      for (const it of b.items) {
        const a = it.a; if (a.gone) continue;
        const moving = was < FR.drift, P0 = new V3(a.x + a.ox, a.y + a.oy, a.z + a.oz);
        if (moving && dt > 0) {
          const go = M.flyerDist(b.t, it.v0, T0) - M.flyerDist(was, it.v0, T0) + it.v0 * (drift(b.t) - drift(was)), slow = Math.max(0, 1 - b.t / T0);
          a.x += it.dir.x * go; a.y += it.dir.y * go; a.z += it.dir.z * go;
          a.q.premultiply(SPIN.setFromAxisAngle(it.axis, it.spin * ((0.15 + slow) * slow * 3 + 0.2 * Math.max(0, 1 - b.t / FR.drift)) * dt)); a.qi.copy(a.q).invert();
          setInst(a);
          b.f.dispMax = Math.max(b.f.dispMax, Math.hypot(a.x + a.ox - b.f.x, a.z + a.oz - b.f.z) - b.f.r);
        }
        const p = P0.set(a.x + a.ox, a.y + a.oy, a.z + a.oz), big = Math.max(a.dims.x, a.dims.y, a.dims.z);
        it.halo.position.copy(p); it.halo.material.color.copy(b.ice ? WHITE : _wc); it.halo.material.opacity = Math.min(1, h * 0.9) * Math.min(1, WK.heat) * it.fade * (b.ice ? IB.halo : 1);
        it.white.position.copy(p); it.white.material.opacity = it.halo.material.opacity * 0.7 * white;
        it.halo.scale.setScalar(big * (2 + 1.6 * Math.min(1.4, h * it.hk)) * WK.halo);
        it.white.scale.setScalar(big * 1.6);
        const r = it.rb; if (!r) continue;
        const S = it.S, interval = Math.max(0.03, fade / 198);
        if (moving && b.t - it.last >= interval) { S.push({ p: p.clone(), t: b.t }); it.last = b.t; }
        if (!moving && S.length && S[S.length - 1].t < FR.drift) S.push({ p: p.clone(), t: FR.drift });     // close the trail at the stop point
        while (S.length && (b.t - S[0].t > fade || S.length > TRAIL - 2)) S.shift();
        const live = b.t < FR.drift, count = S.length + (live ? 1 : 0);
        if (count < 2) { r.geo.setDrawRange(0, 0); r.mesh.visible = false; if (!live && !S.length) { fx.ribbons.remove(r); it.rb = null; } continue; }
        trails = true; r.mesh.visible = true;
        const width = 0.5 * F.trailWidth * fx.kappa(p, false);
        for (let i = 0; i < count; i++) {
          const sm = i < S.length ? S[i] : null, at = sm ? sm.p : p, k = Math.min(1, (sm ? b.t - sm.t : 0) / fade);
          const prev = sm ? S[Math.max(0, i - 1)].p : S[S.length - 1].p, next = i + 1 < S.length ? S[i + 1].p : p;
          _tc.copy(_wc).lerp(tail, k * 0.8);
          const tip = count > 1 ? Math.min(1, i / (count - 1) / 0.6) : 0;    // the far end, nearest the hit, is the most transparent
          fx.ribbons.vert(r, i, at, prev, next, width * (1 - 0.5 * k), _tc, 0.9 * Math.pow(1 - k, 1.5) * tip * tip);
        }
        fx.ribbons.finish(r, count);
      }
      if (b.ice) {
        if (b.t >= IB.gone) { removeBurst(b); return false; }
        if (b.t > IB.fade) { b.mat.transparent = true; b.mat.opacity = (IB.gone - b.t) / (IB.gone - IB.fade); }
        return true;
      }
      if (b.t < FR.cool || trails) return true;
      for (const it of b.items) { it.a.heat = 0; dropFragmentFx(it); }          // cold: the usual heat colour, for later hits
      b.heat.set(HT.glow); b.geo.attributes.aHeat.array.fill(0); b.geo.attributes.aHeat.needsUpdate = true;
      return false;
    }

    // ---- shots: the ray against a rock's cuboid(s), in the rock's own frame. Entry / exit fire as the shot's distance passes them.
    const RO = new V3(), RD = new V3(), WHOLE = [[0, 0, 0, 1, 1, 1]];
    function hit(a, start, dir) {
      RO.set(start.x - a.x - a.ox, start.y - a.y - a.oy, start.z - a.z - a.oz).applyQuaternion(a.qi); RD.copy(dir).applyQuaternion(a.qi);
      let res = null;
      for (const B of a.ice ? ICE_PARTS : WHOLE) {
        let t0 = -Infinity, t1 = Infinity, nIn = null, nOut = null, miss = false;
        for (let k = 0; k < 3; k++) {
          const o = RO.getComponent(k) - B[k] * a.dims.getComponent(k), d = RD.getComponent(k), h = B[3 + k] * a.dims.getComponent(k) / 2;
          if (Math.abs(d) < 1e-9) { if (Math.abs(o) > h) { miss = true; break; } continue; }
          let u = (-h - o) / d, v = (h - o) / d; if (u > v) { const s = u; u = v; v = s; }
          if (u > t0) { t0 = u; nIn = new V3().setComponent(k, -Math.sign(d)); }
          if (v < t1) { t1 = v; nOut = new V3().setComponent(k, Math.sign(d)); }
        }
        if (miss || t1 < t0 || t1 <= 0 || !nIn) continue;
        if (!res) res = { tIn: t0, tOut: t1, nIn, nOut };
        else { if (t0 < res.tIn) { res.tIn = t0; res.nIn = nIn; } if (t1 > res.tOut) { res.tOut = t1; res.nOut = nOut; } }
      }
      if (res) { res.nIn.applyQuaternion(a.q); res.nOut.applyQuaternion(a.q); }
      return res;
    }
    function impact(a, s, r, enter, leave, field) {      // all rocks of a field share one smoke limit
      const wp = s.wp, E = s.start.clone().addScaledVector(s.dir, Math.max(0, r.tIn)), X = s.start.clone().addScaledVector(s.dir, r.tOut);
      if (a.ice) {                                                   // ice: always breaks up, whatever the projectile; no contact or exit effect
        shatter(a, s); return;
      }
      const shot = s.projectile, mode = (shot && shot.asteroidImpact) || 'contact';
      if (mode === 'none') return;                                   // the shot passes through: the rock does not notice
      if (mode === 'disintegrate') { a.gone = true; dissolve([a], enter ? E : X); return; }
      if (mode === 'fragment') {                                    // the contact effect, no exit, then the rock breaks
        if (enter) fx.rockImpact(s.weapon, E, r.nIn, null, null, s.dir, true, false, field, shot);
        shatter(a, s, shot); return;
      }
      if (enter) heat(a, HT.shot);                                    // every rock size: surface heating and halo
      if (enter && (a.cls === 'S' || a.cls === 'M')) {               // small and medium also: one yellow flash
        const k = fx.kappa(E, false, wp), m = a.cls === 'M' ? 2 : 1, F = wp.rockFlash, size = F.size * 0.4 * m * k;
        fx.spawn(E.clone().addScaledVector(r.nIn, 0.08 * k), new V3(), size * F.sizeFrom, size, 0.2, HT.flash, true, 1, 0, 0);
      }
      if (a.cls === 'S') return;
      if (enter) { fx.rockImpact(s.weapon, E, r.nIn, null, null, s.dir, true, false, field, shot); addMark(a, E, r.nIn, rockHeat(wp.entry, 'contact'), fx.kappa(E, false, wp)); }
      if (leave) {
        fx.rockImpact(s.weapon, null, null, X, r.nOut, s.dir, false, true, field, shot); addMark(a, X, r.nOut, rockHeat(wp.exit, 'exit'), fx.kappa(X, false, wp));
        const h = fx.smoke(field, () => emitters.some(e => e.h === h));
        emitters.push({ h, a, smoke: fx.rockSmoke(s.weapon, shot), age: 0, acc: 0, dur: 4, wp, lp: X.clone().sub(P.set(a.x + a.ox, a.y + a.oy, a.z + a.oz)).applyQuaternion(a.qi), ln: r.nOut.clone().applyQuaternion(a.qi) });
      }
    }
    function stepShots(now) {
      const S = new V3(), D = new V3();
      shots = shots.filter(s => {
        const d1 = clamp((now - s.t0) / s.flight, 0, 1) * s.len, d0 = s.done;
        if (now < s.t0 || d1 <= d0) return now < s.t0 + s.flight;
        s.done = d1; S.copy(s.start).addScaledVector(s.dir, d0); D.copy(s.dir).multiplyScalar(d1 - d0);
        const l2 = D.x * D.x + D.z * D.z || 1;
        for (const f of fields) {
          const u = clamp(((f.x - S.x) * D.x + (f.z - S.z) * D.z) / l2, 0, 1);
          if (Math.hypot(S.x + D.x * u - f.x, S.z + D.z * u - f.z) > f.r + f.maxRb + f.dispMax + 1) continue;
          for (const a of f.rocks) {
            if (a.gone || a.born === s.id) continue;       // a shot does not break its own fragments
            const wx = a.x + a.ox - S.x, wy = a.y + a.oy - S.y, wz = a.z + a.oz - S.z, v = clamp((wx * D.x + wy * D.y + wz * D.z) / D.lengthSq(), 0, 1);
            if ((wx - D.x * v) ** 2 + (wy - D.y * v) ** 2 + (wz - D.z * v) ** 2 > a.rb * a.rb) continue;
            const r = hit(a, s.start, s.dir); if (!r) continue;
            const enter = r.tIn > 0 && r.tIn >= d0 && r.tIn < d1, leave = r.tOut >= d0 && r.tOut < d1;
            if ((enter || leave) && !a.gone) impact(a, s, r, enter, leave, f);
          }
        }
        return d1 < s.len;
      });
    }
    function stepEmitters(dt) {
      emitters = emitters.filter(e => {
        const a = e.a; e.age += dt; if (e.age >= e.dur || a.gone || e.h.dead) return false;
        const n = e.ln.clone().applyQuaternion(a.q), p = e.lp.clone().applyQuaternion(a.q).add(P.set(a.x + a.ox, a.y + a.oy, a.z + a.oz)), k = fx.kappa(p, true, e.wp);      // particle K: size and travel
        e.acc += 14 * (1 - e.age / e.dur) * dt;
        fx.emit(e.h, () => { for (; e.acc >= 1; e.acc--) {
          const v = rndVec().multiplyScalar(0.35).addScaledVector(n, rand(0.55, 1.45)).multiplyScalar(k), size = e.smoke.size * k;
          fx.spawn(p.clone(), v, size * 0.4, size * 1.9 * rand(0.74, 1.27), rand(2, 3), e.smoke.color, false, 0.4, 0.8, 0.02 * k);
        } });
        return true;
      });
    }

    // ---- ships push rocks; the rubber band pulls them home
    function push(dt) {
      const inv = new T.Quaternion(), local = new V3(), near = new V3(), dn = new V3();
      for (const [id, s] of ships) {
        const px0 = s.group.position.x, pz0 = s.group.position.z, was = last.get(id);
        last.set(id, { x: px0, z: pz0 });
        if (!s.group.visible || s.fxGhost || s.fxDis) continue;
        const cruise = s.d.maxSpeed || s.d.speed || 0;
        let svx = was ? (px0 - was.x) / dt : 0, svz = was ? (pz0 - was.z) / dt : 0, v = Math.hypot(svx, svz);
        if (cruise && v > cruise * 3) { svx = svz = v = 0; }          // a jump (placement, restart), not flight
        const speed = Math.max(v, PUSH.minSpd * cruise) * PUSH.speedMul, cap = PUSH.maxMul * s.OD, cy = HOVER + s.cy;
        inv.copy(s.group.quaternion).invert();
        for (const f of fields) {
          if (Math.hypot(px0 - f.x, pz0 - f.z) > f.r + f.maxRb + f.dispMax + s.Rb * 1.1) continue;
          for (const a of f.rocks) {
            if (a.gone) continue;
            const px = a.x + a.ox - px0, py = a.y + a.oy - cy, pz = a.z + a.oz - pz0, rr = s.Rb * 1.05 + a.rc;
            if (px * px + py * py + pz * pz > rr * rr) continue;
            local.set(px, a.y + a.oy - HOVER, pz).applyQuaternion(inv);
            let best = a.rc * a.rc, found = false;
            for (const b of s.boxes) {
              near.set(clamp(local.x, b.c.x - b.h.x, b.c.x + b.h.x), clamp(local.y, b.c.y - b.h.y, b.c.y + b.h.y), clamp(local.z, b.c.z - b.h.z, b.c.z + b.h.z));
              const d2 = local.distanceToSquared(near);
              if (d2 < best) { best = d2; found = true; dn.copy(local).sub(near); if (dn.lengthSq() < 1e-8) dn.copy(local).sub(b.c); }
            }
            if (!found) continue;
            dn.normalize().applyQuaternion(s.group.quaternion);
            let cx = dn.x, cz = dn.z; const cl = Math.hypot(cx, cz) || 1; cx /= cl; cz /= cl;
            if (v > 1e-3) { cx = svx / v; cz = svz / v; }
            const sd = -cz * px + cx * pz, sg = Math.abs(sd) > 0.05 ? Math.sign(sd) : (a.i & 1 ? 1 : -1);
            if (a.vs === undefined || !(a.idle <= 0.3)) a.vs = (py > 0.1 || (py > -0.1 && (a.i & 1)) || a.y + a.oy - Math.min(a.y, a.rc) < a.rc) ? 1 : -1;
            const sa = PUSH.side * Math.PI / 180, ca = PUSH.climb * Math.PI / 180, c = Math.cos(sa), n = Math.sin(sa) * sg, k = Math.min(1, dt * 4);
            a.vx += ((cx * c - cz * n) * Math.cos(ca) * speed - a.vx) * k; a.vy += (a.vs * Math.sin(ca) * speed - a.vy) * k; a.vz += ((cz * c + cx * n) * Math.cos(ca) * speed - a.vz) * k;
            a.cap = a.stamp === stamp ? Math.max(a.cap, cap) : cap; a.stamp = stamp; a.idle = 0; f.moving.add(a);
          }
        }
      }
    }
    function move(f, dt) {
      for (const a of f.moving) {
        let pushing = a.stamp === stamp;
        if (a.bt > 0) {                                              // blast impulse, speed fading out linearly
          a.bt = Math.max(0, a.bt - dt); const k = a.bt / a.bT; a.vx = a.bvx * k; a.vy = a.bvy * k; a.vz = a.bvz * k;
          a.cap = Math.max(pushing ? a.cap : 0, a.bcap); a.idle = 0; pushing = true;
        }
        if (!pushing) {
          a.idle += dt;
          if (a.idle < PUSH.delay) { const d = Math.exp(-dt * 2.5); a.vx *= d; a.vy *= d; a.vz *= d; }
          else if (a.pin || !f.returns) a.vx = a.vy = a.vz = 0;
          else { const d = Math.exp(-dt * 6), r = Math.exp(-PUSH.rate * sstep(PUSH.delay, PUSH.delay + 1.5, a.idle) * dt); a.vx *= d; a.vy *= d; a.vz *= d; a.ox *= r; a.oy *= r; a.oz *= r; }
        }
        a.ox += a.vx * dt; a.oy += a.vy * dt; a.oz += a.vz * dt;
        const len = Math.hypot(a.ox, a.oy, a.oz), cap = a.pin ? Math.max(a.cap, a.pinL) : a.cap;
        if (len > cap && len > 0) { const r = cap / len; a.ox *= r; a.oy *= r; a.oz *= r; const vn = (a.vx * a.ox + a.vy * a.oy + a.vz * a.oz) / (cap * cap || 1); if (vn > 0) { a.vx -= a.ox * vn; a.vy -= a.oy * vn; a.vz -= a.oz * vn; } }
        const floor = Math.min(a.y, a.rc) - a.y; if (a.oy < floor) { a.oy = floor; if (a.vy < 0) a.vy = 0; }
        f.dispMax = Math.max(f.dispMax, len);
        if (!f.returns && !a.pin && !pushing && a.idle >= PUSH.delay) {      // no return: where it stopped is its new home
          a.x += a.ox; a.y += a.oy; a.z += a.oz; f.dispMax += Math.hypot(a.ox, a.oy, a.oz); a.ox = a.oy = a.oz = a.vx = a.vy = a.vz = 0; setInst(a); f.moving.delete(a); continue;
        }
        if (!pushing && a.pin && a.idle >= PUSH.delay) { a.vx = a.vy = a.vz = 0; f.moving.delete(a); }
        else if (!pushing && a.idle >= PUSH.delay && len < 0.02) { a.ox = a.oy = a.oz = a.vx = a.vy = a.vz = 0; f.moving.delete(a); }
        setInst(a);
      }
    }

    /** A spherical wave front passed from r0 to r1 around c: the rocks in that shell are thrown outward. Looks only. */
    function wave(c, r0, r1, force) {
      for (const f of fields) for (const a of f.rocks) {
        if (a.gone) continue;
        const dx = a.x + a.ox - c.x, dy = a.y + a.oy - c.y, dz = a.z + a.oz - c.z, d = Math.hypot(dx, dy, dz);
        if (d < r0 || d >= r1) continue;
        const k = d > 1e-4 ? force / d : 0;
        a.bvx = dx * k; a.bvy = d > 1e-4 ? dy * k : force; a.bvz = dz * k; a.bT = a.bt = BL.time;
        a.bcap = Math.hypot(a.ox, a.oy, a.oz) + force * BL.time * 0.5 * 1.15; a.idle = 0; a.cap = a.bcap; f.moving.add(a);
      }
    }

    /** A projectile's Force Wave: every rock within `radius` of c is pushed straight away from it, about `force` units, slowing to a stop. */
    function forceWave(c, radius, force) {
      const time = FR.pushTime;
      for (const f of fields) for (const a of f.rocks) {
        if (a.gone) continue;
        const dx = a.x + a.ox - c.x, dy = a.y + a.oy - c.y, dz = a.z + a.oz - c.z, d = Math.hypot(dx, dy, dz);
        if (d - a.rb > radius) continue;
        const v0 = 2 * force / time, k = d > 1e-4 ? v0 / d : 0;            // the speed falls linearly to zero: distance = v0 x time / 2
        a.bvx = dx * k; a.bvy = d > 1e-4 ? dy * k : v0; a.bvz = dz * k; a.bT = a.bt = time;
        a.bcap = Math.hypot(a.ox, a.oy, a.oz) + force * 1.15; a.idle = 0; a.cap = a.bcap; f.moving.add(a);
      }
    }

    // ---- explosions and the Reactor Bloom
    function blast(ev, src) {
      const bloom = ev.kind === 'bloom';
      for (const f of fields) for (const a of f.rocks) {
        if (a.gone) continue;
        const dx = a.x + a.ox - src.c.x, dy = a.y + a.oy - src.c.y, dz = a.z + a.oz - src.c.z, d = Math.hypot(dx, dy, dz);
        if (d - a.rb > ev.largeRadius) continue;
        if (!bloom && !a.ice && d - a.rb <= ev.smallRadius) heat(a, HT.blast);
        const v0 = BL.speed * src.Rb * (1 - (1 - BL.edge) * clamp(d / ev.largeRadius, 0, 1));
        const k = d > 1e-4 ? v0 / d : 0;
        a.bvx = dx * k; a.bvy = d > 1e-4 ? dy * k : v0; a.bvz = dz * k; a.bT = a.bt = BL.time;
        a.bcap = Math.hypot(a.ox, a.oy, a.oz) + v0 * BL.time * 0.5 * 1.15;
        a.pin = true; a.pinL = Math.max(a.pinL, a.bcap); f.moving.add(a);
      }
    }
    function hide(a) { if (a.frag) dropFragmentFx(a.frag); a.mesh.setMatrixAt(a.i, M4.makeScale(0, 0, 0)); a.mesh.instanceMatrix.needsUpdate = true; a.f.moving.delete(a); a.f.hot.delete(a); killHalo(a); marks = marks.filter(d => d.a !== a || (dropMark(d), false)); }
    /** bloom: C is the centre of a Reactor Bloom, not the point a shot hit. */
    function dissolve(list, C, bloom) {
      for (const a of list) {
        if (a.expired) continue;                   // an ice piece that faded out while this was waiting
        const mat = patch(new T.MeshStandardMaterial().copy(a.mesh.material), false, !a.ice);
        mat.color.copy(a.mesh.material.color).multiply(rockColor(a));
        const m = new T.Mesh(a.ice ? iceGeo() : new T.BoxGeometry(1, 1, 1), mat);
        m.position.set(a.x + a.ox, a.y + a.oy, a.z + a.oz); m.quaternion.copy(a.q); m.scale.copy(a.dims); group.add(m); ghosts.push(m); hide(a);
        fx.rockDissolve({ mesh: m, dims: a.dims, radius: a.rb, from: C, bloom, color: mat.color, total: list.length, delay: list.length > 1 ? Math.random() * 0.6 : 0,
          done: () => { const i = ghosts.indexOf(m); if (i >= 0) { ghosts.splice(i, 1); group.remove(m); m.geometry.dispose(); mat.dispose(); } } });
      }
    }
    /** Remove every rock touching the sphere round a craft at (x, y). `at` = effect time the disintegration starts; without it they just vanish. Returns the count. */
    function remove(x, y, radius, at) {
      const C = new V3(x, HOVER, -y), list = [];
      for (const f of fields) for (const a of f.rocks) if (!a.gone && Math.hypot(a.x + a.ox - C.x, a.y + a.oy - C.y, a.z + a.oz - C.z) - a.rb <= radius) { a.gone = true; list.push(a); }
      if (at === undefined || at === null) list.forEach(hide); else if (list.length) { queue.push({ time: at, list, C }); queue.sort((a, b) => a.time - b.time); }
      return list.length;
    }

    function source(id, x, y) { const s = ships.get(id); return { c: new V3(x, HOVER + (s ? s.cy : 0), -y), Rb: s ? s.Rb : 10 }; }
    function addShot(s) { if (fields.length) shots.push({ id: s.id, start: s.start, dir: s.dir, len: s.len, t0: s.t0, flight: s.flight, done: 0, weapon: s.type, impact: s.impact, projectile: s.projectile || null, wp: STS.view.fxMath.weaponLook(s.type, s.projectile) }); }
    const cancel = id => { shots = shots.filter(s => s.id !== id); };
    /** A laser beam { id, start, dir, len, stops, type, impact, projectile }: every rock on it, at once. stops: the first rock ends the
        beam, gets the contact effect and disintegrates (unless the projectile's asteroid impact is 'none'). Otherwise each rock takes the
        projectile's asteroid impact. -> how far the beam gets. */
    function beam(s) {
      const found = [], w = new V3();
      for (const f of fields) for (const a of f.rocks) {
        if (a.gone || a.born === s.id) continue;
        w.set(a.x + a.ox - s.start.x, a.y + a.oy - s.start.y, a.z + a.oz - s.start.z);
        const u = clamp(w.dot(s.dir), 0, s.len);
        if (w.addScaledVector(s.dir, -u).lengthSq() > a.rb * a.rb) continue;
        const r = hit(a, s.start, s.dir);
        if (r && r.tIn > 0 && r.tIn < s.len) found.push({ a, r, f });
      }
      found.sort((p, q) => p.r.tIn - q.r.tIn);
      const shot = Object.assign({}, s, { weapon: s.type, wp: STS.view.fxMath.weaponLook(s.type, s.projectile) });
      if (s.stops && !(s.projectile && s.projectile.asteroidImpact === 'none')) {
        if (!found.length) return s.len;
        const { a, r, f } = found[0], E = s.start.clone().addScaledVector(s.dir, r.tIn);
        fx.rockImpact(s.type, E, r.nIn, null, null, s.dir, true, false, f, s.projectile);
        a.gone = true; dissolve([a], E);
        return r.tIn;
      }
      for (const { a, r, f } of found) if (!a.gone) impact(a, shot, r, true, r.tOut < s.len, f);
      return s.len;
    }
    /** For the miss rays: count(d, L) = the rocks the ray from `start` (unit d, length L) crosses. Only rocks within the cone's reach are kept. */
    function counter(start, axis, far, spreadDeg) {
      const tan = Math.tan(Math.min(89, spreadDeg) * Math.PI / 180) * 1.05, near = [], w = new V3();
      for (const f of fields) for (const a of f.rocks) {
        if (a.gone) continue;
        w.set(a.x + a.ox - start.x, a.y + a.oy - start.y, a.z + a.oz - start.z);
        const along = w.dot(axis); if (along < -a.rb || along > far + a.rb) continue;
        if (Math.sqrt(Math.max(0, w.lengthSq() - along * along)) > Math.max(along, 0) * tan + a.rb) continue;
        near.push(a);
      }
      return (d, L) => near.reduce((n, a) => {
        const x = a.x + a.ox - start.x, y = a.y + a.oy - start.y, z = a.z + a.oz - start.z, u = clamp(x * d.x + y * d.y + z * d.z, 0, L);
        if ((x - d.x * u) ** 2 + (y - d.y * u) ** 2 + (z - d.z * u) ** 2 > a.rb * a.rb) return n;
        const r = hit(a, start, d);
        return n + (r && r.tOut > 0 && r.tIn < L ? 1 : 0);
      }, 0);
    }
    /** A craft's explosion (the CraftExploded event) as it is shown: effects.js calls this when it starts the explosion, which for one
        caused by a shot is when the drawn shot arrives, not when the event does. */
    function explode(ev) { if (fields.length) blast(ev, source(ev.craftId, ev.x, ev.y)); }

    function frame(now, dt) {
      if (now !== null) {
        clock = now;
        while (queue.length && queue[0].time <= now + 1e-9) { const q = queue.shift(); dissolve(q.list, q.C, true); }
        stepShots(now);
      }
      if (dt <= 0 || !fields.length) return;
      stamp++; push(dt); stepEmitters(dt);
      crowding();
      bursts = bursts.filter(b => stepBurst(b, dt));
      for (const f of fields) { move(f, dt); stepHeat(f, dt); }
      for (const d of marks) { d.age += dt; d.hot.material.opacity = Math.max(0, 1 - d.age / d.time); placeMark(d); }
    }

    /** The rocks not destroyed, in map units (tests and tools). */
    const rocks = () => fields.flatMap(f => f.rocks.filter(a => !a.gone).map(a => ({ x: a.x + a.ox, y: -(a.z + a.oz), size: Math.max(a.dims.x, a.dims.y, a.dims.z) })));
    /** A battle restart: forget running effects and put every rock back. */
    function dispose() { clear(); rockMat.dispose(); iceMat.dispose(); haloMat.dispose(); iceEnv.dispose(); disc.dispose(); }
    return { forceWave, shatterSample, restoreField, wave, build, restore, addShot, beam, cancel, counter, explode, frame, remove, rocks, dispose };
  }
  STS.view.createAsteroids = createAsteroids;
})(typeof globalThis !== 'undefined' ? globalThis : window);
