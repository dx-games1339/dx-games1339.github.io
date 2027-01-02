/* Combat effects, part 1: ported from the reference arena (scaling_arena_v12), driven only by simulation events (spec 8.1: the picture shows what the
   simulation decided). Needs three.js r128 (T). Nothing here decides gameplay and nothing is read from the reference at run time.
   Contents: pooled particles (two instanced pools, fixed size), pooled flash lights, pooled projectiles (the core; the halos and ribbon trails of the flying shot are the
   travel phase of its projectile, the glow and emitters of a charging weapon its pre-launch phase, and the muzzle flash, ring, particles and smoke its launch phase, all drawn by phaseFx.js), the shield sphere of every craft with a shield (ripple shader, flashes, particles), and the contact and exit phases where a shot gets into or out of a hull.
   Weapon looks: Small Cannon = reference "Cannon 1", Medium Cannon = reference "Cannon 2" (the projectile library). Effects scale with the distance to the camera (fxMath.kappa).

   const fx = STS.view.createEffects({ T, scene, camera, look, ships (Map id -> ship of shipLook), reducedMotion() });
                       optional: weaponOf(type) = stats of a weapon that is not in the game; projectile = draw every shot and hit with this one (warmUp.js); caps { smoke, sparks, shots, sprites } = smaller pools; minRange = a free shot flies at least this far before it fades
   fx.renderSmoke(renderer, size?)   size { x, y } = the pixels of the viewport drawn into, when the engine has only a part of the canvas
   fx.event(ev)        queue a simulation event (ChargeStarted, ChargeCancelled, ShotFired, ProjectileRedirected, ProjectileArrived, ShieldHit, ComponentHit, CraftStored, and ConditionChanged and CraftExploded; others are ignored). It is played when the effect clock
                       (the interpolated simulation time, so a paused battle freezes it) reaches the event's time, so an impact is never ahead of its projectile
   fx.frame(now, dt)   advance: now = the effect clock (simulated seconds), dt = simulated seconds since the last call (0 while paused)
   fx.reset()          drop everything (Restart)      fx.forget(ship) a ship is being removed      fx.lensActive() the lens post pass has work      fx.stats()      counts for tests and the stats line      fx.dispose()
   Craft data read from the ships (shipLook's d): x, y, heading, shield { up, frac }, removed, state. A projectile flies from the muzzle to the point the simulation
   gives (`to` = its own miss point), or, for a hit, to a point inside the target's hull, leading a moving craft. The line is fixed and the speed is constant: nothing stops,
   slows or bends the shot at a shield or hull. So that the simulation's result is there when the shot touches, a shot that would be early is launched later
   (not one whose result comes with it: ShotFired.outcomeKnown, the preview). Shield effects play as the shot crosses the sphere, hull effects as it crosses the hull
   surface (entry, and exit). A shot that overpenetrates the hull (ComponentHit.penetrates)
   comes out of the far side and flies on; any other stops inside. A free-flying shot (a miss, or one that came out of its target) flies to the weapon's
   maximum range and then a further share of it (the projectile's passMin to passMax, picked per shot) while it fades: core, halos and the light on smoke (fxMath.freeFlight, rangeFade). The ribbon already laid stays for
   its own life (the ribbon effect's fade); only the part laid during the fade is weaker, narrowing to a point where the shot ended. */
(function (root) {
  'use strict';
  const STS = root.STS = root.STS || {};
  STS.view = STS.view || {};

  // Shared by both particle shaders, after vCol is set: a puff is never drawn larger than uCap x its distance to the camera (so a share of the
  // screen), and fades out near the lens. A puff that has faded away gets no area, so none of its pixels are shaded.
  const PUFF_PLACE = `  vec4 mv = modelViewMatrix * vec4(aPos, 1.0); float dist = max(-mv.z, 0.0);
  float size = min(aSize, dist * uCap); vCol.a *= smoothstep(uNear.x, uNear.y, dist); if (vCol.a < 0.004) size = 0.0;
`;
  const SMOKE_CAP = 9000, SPARK_CAP = 6000, POOL_STRIDE = 34, LIT_N = 12, PROJ_CAP = 64, SPRITES = 64;

  function createEffects(ctx) {
    const T = ctx.T, scene = ctx.scene, camera = ctx.camera, look = ctx.look, ships = ctx.ships, V3 = T.Vector3;
    const M = STS.view.fxMath, VIEW = STS.data.view, SM = VIEW.smoke, SH = VIEW.shield, HOVER = VIEW.hover, LOGD = look.LOGD;
    const UP = new V3(0, 1, 0), ZERO = new V3();
    // the preview may fire a weapon that is not in the game (ctx.weaponOf), so weapon stats are read through these
    const weaponOf = type => (ctx.weaponOf && ctx.weaponOf(type)) || STS.data.weapons[type];
    const lookOf = (type, projectile) => M.weaponLook(type, projectile);
    const impactOf = type => (weaponOf(type) || {}).impact || 0;          // for the ice rocks a shot breaks
    const caps = Object.assign({ smoke: SMOKE_CAP, sparks: SPARK_CAP, shots: PROJ_CAP, sprites: SPRITES }, ctx.caps);
    const clamp = M.clamp, eOut = k => 1 - Math.pow(1 - Math.min(1, Math.max(0, k)), 3);
    const rm = () => !!(ctx.reducedMotion && ctx.reducedMotion());
    const soft = look.soft;
    const capUniforms = () => ({ uCap: { value: SM.cap.max }, uNear: { value: new T.Vector2(SM.cap.fadeFrom, SM.cap.fadeTo) } });
    const smokeScene = SM.halfRes.on ? new T.Scene() : null;                 // the smoke pool is drawn apart, at low resolution (renderSmoke)
    const rndVec = () => { const v = new V3(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1); return v.lengthSq() > 1e-4 ? v.normalize() : v.set(0, 1, 0); };
    const rndF = r => 1 + r * (Math.random() * 2 - 1);
    const Kat = (pos, wp) => M.shotKappa(camera.position.distanceTo(pos), false, wp, ctx.kSet && ctx.kSet.effects);      // ctx.kSet: the preview's K values
    const Kp = (pos, wp) => M.shotKappa(camera.position.distanceTo(pos), true, wp, ctx.kSet && ctx.kSet.particles);
    let quality = 1;                                                        // share of each particle pool that may be used; the quality governor (perf.js) lowers it, see setQuality
    const owned = [];                                                       // geometries and materials to free
    const own = o => { owned.push(o); return o; };

    // ================================================================ particles (reference ParticlePool)
    const _pc = new T.Color();
    // The smoke pool's own shader (reference makeSmokeMat): a turning quad whose soft disc is cut into ragged wisps by noise that erodes with age.
    const SMOKE_NOISE = `float h2(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + vec2(1.0, 1.0)), f.x), f.y); }
float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { if (float(i) >= uOct) break; s += a * vn(p); p = p * 2.03 + vec2(17.1, 9.7); a *= 0.5; } return s / (1.0 - pow(0.5, uOct)); }
`;
    function makeSmokeMat() {
      const v = x => ({ value: x }), N = SM.noise, W = SM.warp, D = SM.tone;
      return new T.ShaderMaterial({
        uniforms: { uMap: v(soft), uLP: v(Array.from({ length: LIT_N }, () => new T.Vector4())), uLC: v(Array.from({ length: LIT_N }, () => new T.Vector4())), uN: v(0), uGain: v(0),
          uTime: v(0), uNoise: v(N.on ? 1 : 0), uNScale: v(N.scale), uNAmt: v(N.amount), uHard: v(N.hard), uErode: v(N.erode), uOct: v(N.octaves),
          uWarp: v(N.on && W.on ? 1 : 0), uWAmt: v(W.amount), uWScale: v(W.scale), uFlow: v(W.flow),
          uDens: v(D.on ? D.amount : 0), uDenseCol: v(new T.Color(D.color)), uThin: v(D.on ? D.thin : 0), ...capUniforms() },
        transparent: true, depthWrite: false, extensions: { fragDepth: true }, blending: T.NormalBlending,
        vertexShader: LOGD.V1 + `attribute vec3 aPos; attribute float aSize; attribute vec4 aCol; attribute vec4 aEx; varying vec2 vUv; varying vec4 vCol; varying vec4 vEx;
uniform vec4 uLP[` + LIT_N + `]; uniform vec4 uLC[` + LIT_N + `]; uniform float uN; uniform float uGain; uniform float uCap; uniform vec2 uNear;
void main() { vUv = uv; vEx = aEx;
  vec3 lit = vec3(0.0);
  for (int i = 0; i < ` + LIT_N + `; i++) { if (float(i) >= uN) break; float d = max(0.0, distance(aPos, uLP[i].xyz) - 0.5 * aSize); float f = clamp(1.0 - d / uLP[i].w, 0.0, 1.0); lit += uLC[i].rgb * f * f; }
  vCol = vec4(aCol.rgb + lit * uGain * (0.25 + 0.75 * aCol.rgb), aCol.a);
` + PUFF_PLACE + `  float cr = cos(aEx.x), sr = sin(aEx.x);
  mv.xy += vec2(cr * position.x - sr * position.y, sr * position.x + cr * position.y) * size; gl_Position = projectionMatrix * mv;
` + LOGD.V2 + '}',
        fragmentShader: LOGD.F1 + `uniform sampler2D uMap; uniform float uTime, uNoise, uNScale, uNAmt, uHard, uErode, uOct, uWarp, uWAmt, uWScale, uFlow, uDens, uThin;
uniform vec3 uDenseCol; varying vec2 vUv; varying vec4 vCol; varying vec4 vEx;
` + SMOKE_NOISE + `void main() {
` + LOGD.F2 + `  float base = texture2D(uMap, vUv).a, d = base, a = base * vCol.a; vec3 col = vCol.rgb;
  vec2 q = (vUv - 0.5) * uNScale + vec2(vEx.y * 53.7, vEx.y * 21.3);
  if (uNoise > 0.5) {
    if (uWarp > 0.5) { float t = uTime * uFlow; q += (vec2(fbm(q * uWScale + vec2(t, 3.1)), fbm(q * uWScale + vec2(7.7, -t))) - 0.5) * uWAmt * uNScale * 2.0; }
    d = base * (1.0 + uNAmt * (2.0 * fbm(q) - 1.0));
    float thr = 0.12 + uErode * vEx.z, w = mix(0.5, 0.04, uHard);
    a = smoothstep(thr, thr + w, d) * vCol.a * (0.6 + 0.4 * clamp(d, 0.0, 1.0));
  }
  if (uDens > 0.0) col = mix(col, uDenseCol * dot(col, vec3(0.333)), uDens * smoothstep(0.35, 1.0, d));
  if (uThin > 0.0) col += col * uThin * (1.0 - smoothstep(0.0, 0.6, d)) * 0.8;
  if (a < 0.002) discard; gl_FragColor = vec4(col, a); }`
      });
    }
    class ParticlePool {
      constructor(additive, order) {
        const cap = this.cap = additive ? caps.sparks : caps.smoke;
        this.smoke = !additive; this.time = 0;
        this.n = 0; this.d = new Float32Array(cap * POOL_STRIDE);
        const quad = new T.PlaneGeometry(1, 1), g = this.geo = new T.InstancedBufferGeometry();
        g.setIndex(quad.index); g.setAttribute('position', quad.attributes.position); g.setAttribute('uv', quad.attributes.uv);
        this.aPos = new T.InstancedBufferAttribute(new Float32Array(cap * 3), 3).setUsage(T.DynamicDrawUsage);
        this.aSize = new T.InstancedBufferAttribute(new Float32Array(cap), 1).setUsage(T.DynamicDrawUsage);
        this.aCol = new T.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(T.DynamicDrawUsage);
        this.aEx = new T.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(T.DynamicDrawUsage);      // smoke: angle, seed, age share, age (s)
        g.setAttribute('aPos', this.aPos); g.setAttribute('aSize', this.aSize); g.setAttribute('aCol', this.aCol); g.setAttribute('aEx', this.aEx); g.instanceCount = 0;
        this.mat = new T.ShaderMaterial({
          uniforms: { uMap: { value: soft }, uLP: { value: Array.from({ length: LIT_N }, () => new T.Vector4()) }, uLC: { value: Array.from({ length: LIT_N }, () => new T.Vector4()) }, uN: { value: 0 }, uGain: { value: 0 }, ...capUniforms() },
          transparent: true, depthWrite: false, extensions: { fragDepth: true }, blending: additive ? T.AdditiveBlending : T.NormalBlending,
          vertexShader: LOGD.V1 + `attribute vec3 aPos; attribute float aSize; attribute vec4 aCol; varying vec2 vUv; varying vec4 vCol;
uniform vec4 uLP[` + LIT_N + `]; uniform vec4 uLC[` + LIT_N + `]; uniform float uN; uniform float uGain; uniform float uCap; uniform vec2 uNear;
void main() { vUv = uv;
  vec3 lit = vec3(0.0);      // flashes and shot lights brighten (and tint) the puff: falloff is squared, measured from the puff's surface
  for (int i = 0; i < ` + LIT_N + `; i++) { if (float(i) >= uN) break; float d = max(0.0, distance(aPos, uLP[i].xyz) - 0.5 * aSize); float f = clamp(1.0 - d / uLP[i].w, 0.0, 1.0); lit += uLC[i].rgb * f * f; }
  vCol = vec4(aCol.rgb + lit * uGain * (0.25 + 0.75 * aCol.rgb), aCol.a);
` + PUFF_PLACE + `  mv.xy += position.xy * size; gl_Position = projectionMatrix * mv;
` + LOGD.V2 + '}',
          fragmentShader: LOGD.F1 + `uniform sampler2D uMap; varying vec2 vUv; varying vec4 vCol;
void main() {
` + LOGD.F2 + `float a = texture2D(uMap, vUv).a * vCol.a; if (a < 0.002) discard; gl_FragColor = vec4(vCol.rgb, a); }`
        });
        if (this.smoke) { this.mat.dispose(); this.mat = makeSmokeMat(); }     // sparks and flashes keep the plain shader
        this.mesh = new T.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = order; (this.smoke && smokeScene || scene).add(this.mesh);
        quad.dispose();
      }
      add(pos, vel, s0, s1, life, c0, op, drag, rise, c1, delay, fi, stopT, hold, fo, fr, fa, fp, mo) {
        if (this.n >= Math.max(200, Math.floor(this.cap * quality))) return;
        const d = this.d, o = this.n++ * POOL_STRIDE;
        d[o] = pos.x; d[o + 1] = pos.y; d[o + 2] = pos.z; d[o + 3] = vel.x; d[o + 4] = vel.y; d[o + 5] = vel.z;
        d[o + 6] = s0; d[o + 7] = s1; d[o + 8] = life; d[o + 9] = -(delay || 0); d[o + 10] = op; d[o + 11] = drag || 0; d[o + 12] = rise || 0;
        _pc.set(c0); d[o + 13] = _pc.r; d[o + 14] = _pc.g; d[o + 15] = _pc.b;
        _pc.set(c1 || c0); d[o + 16] = _pc.r; d[o + 17] = _pc.g; d[o + 18] = _pc.b; d[o + 19] = fi || 0; d[o + 20] = stopT || 0; d[o + 21] = hold || 0;
        d[o + 22] = fo || 0; d[o + 23] = fr || 0; d[o + 24] = fa || 0; d[o + 25] = fp === undefined ? Math.random() * 6.2832 : fp;
        d[o + 26] = mo ? mo.t1 : 0; d[o + 27] = mo ? mo.vT : 0; d[o + 28] = mo ? mo.acc : 0; d[o + 29] = mo ? mo.cap : 0; d[o + 30] = Math.hypot(vel.x, vel.y, vel.z);
        d[o + 31] = Math.random() * 6.2832; d[o + 32] = Math.random();        // start angle, random seed
        d[o + 33] = emitterId;                                               // the smoke emitter the puff belongs to (0 = none)
      }
      has(id) { for (let i = 0; i < this.n; i++) if (this.d[i * POOL_STRIDE + 33] === id) return true; return false; }
      drop(id) {                                                             // a replaced emitter: its puffs fade out quickly
        const d = this.d;
        for (let i = 0; i < this.n; i++) { const o = i * POOL_STRIDE; if (d[o + 33] === id) d[o + 8] = Math.min(d[o + 8], d[o + 9] < 0 ? 0 : d[o + 9] + 0.4); }
      }
      swirl(o, dt, V) {      // divergence-free swirl field (reference): puffs are carried round in eddies
        const d = this.d, f = 1 / Math.max(0.05, d[o + 7] * V.scale), x = d[o] * f, y = d[o + 1] * f, z = d[o + 2] * f, t = this.time * V.speed, age = d[o + 9];
        const amp = V.strength * SM.speed * d[o + 7] * dt * Math.min(1, age * 3) * (1 - 0.5 * age / d[o + 8]);
        d[o] += (Math.sin(y + t + 1.7) + Math.cos(1.3 * z - 0.7 * t)) * amp;
        d[o + 1] += (Math.sin(z + 0.8 * t + 4.1) + Math.cos(1.3 * x + 0.6 * t)) * amp;
        d[o + 2] += (Math.sin(x + t + 2.9) + Math.cos(1.3 * y - 0.9 * t)) * amp;
      }
      advance(dt) {
        const d = this.d, VO = this.smoke && SM.vortex.on; let n = this.n; this.time += dt;
        for (let i = n - 1; i >= 0; i--) {
          const o = i * POOL_STRIDE;
          d[o + 9] += dt;
          if (d[o + 9] >= d[o + 8]) { n--; if (i !== n) d.copyWithin(o, n * POOL_STRIDE, (n + 1) * POOL_STRIDE); continue; }
          if (d[o + 9] < 0) continue;
          if (VO) this.swirl(o, dt, SM.vortex);
          if (d[o + 20] > 0) {   // speed profile: the velocity stays the launch velocity, the position moves by the distance the profile covers in this step
            const v0 = d[o + 30], t1 = d[o + 9], t0 = Math.max(0, t1 - dt);
            const f = v0 > 1e-6 ? (M.profDist(t1, d[o + 20], d[o + 26], v0, d[o + 27], d[o + 28], d[o + 29]) - M.profDist(t0, d[o + 20], d[o + 26], v0, d[o + 27], d[o + 28], d[o + 29])) / v0 : 0;
            d[o] += d[o + 3] * f; d[o + 1] += d[o + 4] * f; d[o + 2] += d[o + 5] * f; continue;
          }
          d[o] += d[o + 3] * dt; d[o + 1] += d[o + 4] * dt; d[o + 2] += d[o + 5] * dt;
          const damp = Math.max(0, 1 - d[o + 11] * dt);
          d[o + 3] *= damp; d[o + 4] *= damp; d[o + 5] *= damp; d[o + 4] += d[o + 12] * dt;
        }
        this.n = n;
      }
      pack() {
        const d = this.d, n = this.n;
        this.mesh.visible = n > 0; this.geo.instanceCount = n;
        if (!n) return;
        const pa = this.aPos.array, sa = this.aSize.array, ca = this.aCol.array, ea = this.aEx.array;
        const CV = this.smoke && SM.curve.on ? SM.curve : null, RT = this.smoke && SM.rot.on ? SM.rot : null;
        if (this.smoke) this.mat.uniforms.uTime.value = this.time;
        for (let i = 0; i < n; i++) {
          const o = i * POOL_STRIDE, age = d[o + 9];
          pa[i * 3] = d[o]; pa[i * 3 + 1] = d[o + 1]; pa[i * 3 + 2] = d[o + 2];
          if (age < 0) { sa[i] = 0; ca[i * 4 + 3] = 0; continue; }
          const k = age / d[o + 8];
          ea[i * 4] = RT ? d[o + 31] + (d[o + 32] - 0.5) * 2 * RT.spin * age : 0; ea[i * 4 + 1] = d[o + 32]; ea[i * 4 + 2] = k; ea[i * 4 + 3] = age;
          sa[i] = d[o + 6] + (d[o + 7] - d[o + 6]) * (CV ? 1 - Math.pow(1 - k, CV.grow) : k);      // smoke grows fast first, then slowly
          let fd = 1 - (d[o + 21] > 0 ? Math.max(0, (k - d[o + 21]) / (1 - d[o + 21])) : k);
          if (CV) { fd = Math.pow(fd, CV.fade); if (CV.fadeIn > 0) { const u = Math.min(1, age / CV.fadeIn); fd *= u * u * (3 - 2 * u); } }
          ca[i * 4] = d[o + 13] + (d[o + 16] - d[o + 13]) * k; ca[i * 4 + 1] = d[o + 14] + (d[o + 17] - d[o + 14]) * k; ca[i * 4 + 2] = d[o + 15] + (d[o + 18] - d[o + 15]) * k;
          ca[i * 4 + 3] = d[o + 10] * fd * (d[o + 19] ? d[o + 22] + (1 - d[o + 22]) * Math.min(1, k / d[o + 19]) : 1)
            * (d[o + 23] ? 1 - d[o + 24] * (0.5 - 0.5 * Math.sin(6.2832 * d[o + 23] * age + d[o + 25])) : 1);
        }
        this.aPos.needsUpdate = this.aSize.needsUpdate = this.aCol.needsUpdate = this.aEx.needsUpdate = true;
        this.aEx.updateRange.count = n * 4;
        this.aPos.updateRange.count = n * 3; this.aSize.updateRange.count = n; this.aCol.updateRange.count = n * 4;
      }
      dispose() { this.mesh.parent.remove(this.mesh); this.geo.dispose(); this.mat.dispose(); }
    }
    const poolNormal = new ParticlePool(false, 1), poolAdd = new ParticlePool(true, 2);
    // ---------------------------------------------------------------- low resolution smoke
    // renderSmoke (before the scene is drawn) fills a smaller target: first the depth of the solid meshes, then the smoke, hidden where
    // something solid is in front. A screen quad in the scene then lays it over the picture at the smoke's old place in the draw order, so
    // sparks, shields and labels still come after it, and the main picture keeps its antialiasing.
    const OCCLUDER = 1;                                                      // camera layer of the depth pass
    const layer = smokeScene && (() => {
      const target = new T.WebGLRenderTarget(1, 1, { minFilter: T.LinearFilter, magFilter: T.LinearFilter, format: T.RGBAFormat });
      const depthMat = new T.MeshBasicMaterial({ colorWrite: false, side: T.DoubleSide });
      const quad = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({
        uniforms: { tSmoke: { value: target.texture } },
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
        fragmentShader: 'uniform sampler2D tSmoke; varying vec2 vUv; void main() { vec4 c = texture2D(tSmoke, vUv); if (c.a < 0.002) discard; gl_FragColor = c; }',
        transparent: true, depthTest: false, depthWrite: false,
        blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor      // the target holds colour already multiplied by alpha
      }));
      quad.renderOrder = poolNormal.mesh.renderOrder; quad.frustumCulled = false; quad.visible = false; quad.raycast = () => {}; scene.add(quad);
      return { target, depthMat, quad };
    })();
    const _size = new T.Vector2(), _clear = new T.Color();
    const solid = m => !!m && !Array.isArray(m) && m.visible && !m.transparent && m.depthWrite && m.colorWrite && !m.isShaderMaterial;
    const markOccluder = o => { if (o.isMesh && solid(o.material)) o.layers.enable(OCCLUDER); else o.layers.disable(OCCLUDER); };
    function renderSmoke(renderer, size) {
      if (!layer) return;
      const { target, depthMat, quad } = layer;
      quad.visible = poolNormal.mesh.visible;
      if (!quad.visible) return;                                             // no smoke: no cost
      if (size) _size.set(size.x, size.y); else renderer.getDrawingBufferSize(_size);
      const w = Math.max(1, Math.round(_size.x * SM.halfRes.scale)), h = Math.max(1, Math.round(_size.y * SM.halfRes.scale));
      if (target.width !== w || target.height !== h) target.setSize(w, h);
      const autoClear = renderer.autoClear, alpha = renderer.getClearAlpha(), background = scene.background, override = scene.overrideMaterial, mask = camera.layers.mask;
      renderer.getClearColor(_clear);
      try {
        scene.traverseVisible(markOccluder);
        renderer.setRenderTarget(target); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.autoClear = false;
        camera.layers.set(OCCLUDER); scene.background = null; scene.overrideMaterial = depthMat;
        renderer.render(scene, camera);
        camera.layers.mask = mask;
        renderer.render(smokeScene, camera);
      } finally {
        camera.layers.mask = mask; scene.background = background; scene.overrideMaterial = override;
        renderer.setRenderTarget(null); renderer.setClearColor(_clear, alpha); renderer.autoClear = autoClear;
      }
    }
    let emitterId = 0;
    const slots = STS.view.createSmokeSlots(() => STS.settings.get('maxSmokes'), id => poolNormal.has(id), id => poolNormal.drop(id));
    const smoke = (owner, on) => slots.add(owner, on);
    const emit = (h, fn) => { const was = emitterId; emitterId = h.id; try { fn(); } finally { emitterId = was; } };
    const spawn = (...a) => { if (!a[6]) a[7] *= SM.opacity; put(SM.scale, SM.puffSize, SM.speed, ...a); };   // a[6] = additive (not smoke), a[7] = opacity
    const spawnDebris = (...a) => put(1, 1, 1, ...a);                               // solid bits that share the smoke pool: not scaled with the smoke
    function put(z, size, pace, pos, vel, s0, s1, life, color, additive, op, drag, rise, c1, delay, fi, stopT, hold, fo, fr, fa, fp, mo) {
      if (additive) { poolAdd.add(pos, vel, s0, s1, life, color, op, drag, rise, c1, delay, fi, stopT, hold, fo, fr, fa, fp, mo); return; }
      life *= SM.life;                                                        // every smoke puff stays longer (reference SMOKE_FX.life)
      s0 *= z * size; s1 *= z * size;                                         // z grows the whole emitter (puffs and every speed, so distances too); size grows the puffs only
      const m = z * pace;                                                     // speeds only: sizes are not slowed
      if (m !== 1) {
        vel = vel.clone().multiplyScalar(m); rise = (rise || 0) * m;
        if (mo) mo = { t1: mo.t1, vT: mo.vT * m, acc: mo.acc * m, cap: mo.cap * m };
      }
      const D = SM.dense;
      if (D.on && D.split > 1) {                                              // one puff becomes several smaller ones, scattered round its spot
        const m = Math.floor(D.split) + (Math.random() < D.split % 1 ? 1 : 0);
        for (let i = 0; i < m; i++) {
          const p = i ? pos.clone().addScaledVector(rndVec(), D.scatter * (s1 / size) * Math.random()) : pos, v = i && !stopT ? vel.clone().multiplyScalar(0.85 + Math.random() * 0.3) : vel;
          poolNormal.add(p, v, s0 * D.size, s1 * D.size, life * (0.85 + Math.random() * 0.3), color, op * D.opacity, drag, rise, c1, delay, fi, stopT, hold, fo, fr, fa, fp, mo);
        }
        return;
      }
      poolNormal.add(pos, vel, s0, s1, life, color, op, drag, rise, c1, delay, fi, stopT, hold, fo, fr, fa, fp, mo);
    }
    const rmK = () => (rm() ? 0.5 : 1);                                       // reduced motion: half the particles and flashes

    // ================================================================ pooled flash lights (reference fxLight / launchLight / contactLight)
    const lc = [];                                                            // smoke lighting: flashes and lit shots brighten the puffs (reference updateSmokeLights)
    const _slc = new T.Color();
    function updateSmokeLights(now) {
      const u = poolNormal.mat.uniforms; let n = 0;
      lc.length = 0;
      if (poolNormal.n > 0) {
        for (const v of projs) {
          if (!v.active || (v.dead && !v.beam)) continue;
          for (const L of v.lights || []) {
            if (!(L.intensity > 0) || now - v.t0 < L.delay) continue;
            const fl = L.flicker > 0 ? 1 - L.flicker * (0.5 - 0.5 * Math.sin(6.2832 * L.rate * now + v.plPh)) : 1;
            _slc.set(L.color); lc.push([v.pos.x, v.pos.y, v.pos.z, Math.max(1, L.radius * v.k), _slc.r, _slc.g, _slc.b, L.intensity * fl * v.alpha]);
          }
        }
        if (lc.length > LIT_N) { lc.sort((a, b) => b[7] * b[3] - a[7] * a[3]); lc.length = LIT_N; }
      }
      for (; n < lc.length; n++) { const e = lc[n]; u.uLP.value[n].set(e[0], e[1], e[2], e[3]); u.uLC.value[n].set(e[4] * e[7], e[5] * e[7], e[6] * e[7], 0); }
      u.uN.value = lc.length; u.uGain.value = 1;
    }

    const shapes = STS.view.createShapeFx({ T, scene, camera, soft, rayTex: () => dmg.rayTex, Kat, rndVec, rmK, quality: () => quality });
    const phases = STS.view.createPhasePlayer({ shapes, T, spawn, rndVec, rmK, Kat, Kp, smoke, emit, smokeRand, smokeScale: SM.scale, smokePace: SM.speed,
      lens: { spawn: (...a) => waves.spawn(...a) } });             // waves is made further down

    // ================================================================ smoke and bursts (reference 3646-3718, 3446-3454)
    const _srA = new T.Color(), _srB = new T.Color(), _srH = { h: 0, s: 0, l: 0 };
    function smokeRand(c0, c1, r) {                                           // random smoke tint; the same offsets move the start and the end colour
      _srA.set(c0); if (c1) _srB.set(c1);
      if (!(r > 0)) return [_srA, c1 ? _srB : undefined];
      const tL = Math.random() * 2 - 1, tS = Math.random() * 2 - 1, tH = Math.random() * 2 - 1;
      for (const c of c1 ? [_srA, _srB] : [_srA]) {
        c.getHSL(_srH);
        c.setHSL((_srH.h + r * 0.25 * tH + 1) % 1, Math.min(1, Math.max(0, _srH.s * (1 + r * tS) + r * 0.6 * Math.max(0, tS))), Math.min(1, Math.max(0, _srH.l * (1 + r * tL))));
      }
      return [_srA, c1 ? _srB : undefined];
    }
    // ================================================================ hull hits: the contact and exit phases of the shot's projectile (phaseFx.js)
    /** The projectile a hit without a shot of its own is drawn from: the one named like the weapon's look, else Small Cannon. */
    const hitProjectile = weaponType => ctx.projectile || STS.projectiles.get(M.weaponKey(weaponType)) || STS.projectiles.get('small_cannon');
    function hitCtx(pW, nW, dirW, wp, owner, more) {
      const at = pW.clone(), n = nW.clone();
      return Object.assign({ dir: dirW.clone().normalize(), pos: () => at.clone(), normal: () => n.clone(), speed: 0, wp, owner }, more);
    }
    function hullContactFx(pW, nW, dirW, projectile, wp, owner) {
      if (projectile) phases.play(projectile.phases.contact, hitCtx(pW, nW, dirW, wp, owner));
    }
    /** Exit without its smoke: that belongs to the exit hole and is played with the marks (damageFx.js). cap: how far a halo shrinks to fit the face. */
    function hullExitFx(pW, nW, dirW, projectile, wp, owner, cap) {
      if (projectile) phases.play(projectile.phases.exit.filter(e => !STS.view.phaseMath.isSmoke(e)), hitCtx(pW, nW, dirW, wp, owner, { cap }));
    }

    /** Shot through a rock (environmentFx): the contact phase where it enters, the exit phase where it leaves. Points and normals in world space. */
    function rockImpact(weaponType, E, nE, X, nX, dir, withContact, withExit, field, shot) {
      const projectile = shot || hitProjectile(weaponType), wp = lookOf(weaponType, projectile);
      if (withContact && E) hullContactFx(E, nE, dir, projectile, wp, field);
      if (withExit && X) hullExitFx(X, nX, dir, projectile, wp, field, () => 0.5);        // a rock has no hull face: half size
    }
    /** What a rock's exit hole smokes with: size and colour of the projectile's first exit smoke. */
    function rockSmoke(weaponType, shot) {
      const p = shot || hitProjectile(weaponType), e = p && p.phases.exit.find(x => x.type === 'smoke');
      return e ? { size: e.size, color: e.color } : { size: 1.5, color: '#8b7e71' };
    }

    // ================================================================ projectiles (reference 3478-3781, event driven)
    const coreGeo = own(new T.CylinderGeometry(1, 1, 1, 16, 1));
    const projs = [], byProj = new Map();                                     // pooled slots; projectile id -> slot
    const waves = STS.view.createLensStore({ kat: (p, wp) => Kat(p, wp), rmK, quality: () => quality });       // drawn by destructionFx.js with the blasts' lenses
    const travelKit = { T, scene, camera, lens: waves, ribVert: look.ribVert, ribFinish: look.ribFinish, viewWidth: M.viewWidth, ribbon: cap => look.makeRibbon(cap),
      removeRibbon: rb => { rb.geo.dispose(); rb.mat.dispose(); look.root.remove(rb.mesh); },
      sprite() {
        const s = new T.Sprite(new T.SpriteMaterial({ map: soft, color: 0xffffff, transparent: true, blending: T.AdditiveBlending, depthWrite: false }));
        s.renderOrder = 19; s.visible = false; scene.add(s); return s;
      },
      removeSprite: s => { scene.remove(s); s.material.dispose(); } };
    const bolts = travelKit.bolts = STS.view.createBolts(Object.assign({ rndVec, rmK, quality: () => quality }, travelKit));
    for (let i = 0; i < caps.shots; i++) {
      const core = new T.Mesh(coreGeo, new T.MeshBasicMaterial({ color: 0xffffff })); core.renderOrder = 20; core.visible = false; scene.add(core);
      projs.push({ active: false, dead: false, id: '', wp: null, core, travel: STS.view.createTravelFx(travelKit),
        alpha: 1, flown: 0, flight: null, S: new V3(), origin: new V3(), mount: null, E: new V3(), dir: new V3(), pos: new V3(), kPt: new V3(), aim: new V3(), hasAim: false, k: 1, plPh: 0, held: [], shooter: null, shooterAt: new V3(), launched: false, exit: null,
        beam: false, beamFx: null, stopAt: null, end: 0 });
    }
    let projNext = 0;
    const shipCentre = (s, out) => out.set(s.group.position.x, HOVER + s.cy, s.group.position.z);
    const toWorld = (s, vL, out) => out.copy(vL).applyQuaternion(s.group.quaternion).add(s.group.position);
    const rotN = (s, n, out) => out.copy(n).applyQuaternion(s.group.quaternion);
    const to3 = (p, y) => new V3(p.x, y, -p.y);

    /** The projectile whose launch phase a shot plays: the event's own (the preview's pick), else the one named like the weapon's look,
        else Small Cannon. Read at each shot, so a projectile changed in this browser shows at once. */
    const projectileFor = ev => ctx.projectile || STS.projectiles.get(ev.projectile || M.weaponKey(ev.weaponType)) || STS.projectiles.get('small_cannon');

    /** With its group settings applied: what is drawn on the shot and on ships. The rocks are given the projectile without them. */
    const drawnAs = projectile => STS.projectileFormat.applyGroups(projectile);

    // ---------------------------------------------------------------- mount hardpoints (hardpoints.js): where a shot leaves a craft that has them
    const sequencer = STS.view.hardpoints.createSequencer(STS.data.view.hardpoints.refire);
    const reserved = new Map();                                               // chargeKey -> the hardpoint token of a charge whose shot is still to come
    const mountsOf = sh => (sh.spec && sh.spec.mounts && sh.spec.mounts.length) || 0;
    const _mt = new V3(), _mq = new T.Quaternion();
    /** Choose the point of the token's hardpoint on a craft standing at `origin` that is to shoot at the world point `at`; the world point goes to `out`. */
    function mountPoint(sh, token, origin, at, keep, out) {
      _mt.copy(at).sub(origin).applyQuaternion(_mq.copy(sh.group.quaternion).invert());
      const name = STS.view.hardpoints.pick(sh.spec, token, _mt, keep);
      out.copy(sh.spec.mounts[token.index][name]).applyQuaternion(sh.group.quaternion).add(origin);
      return name;
    }

    /** ShotFired: take a free slot (the oldest when the pool is full), place the shot at the muzzle and play the launch effects. */
    function startShot(ev, charge) {
      const projectile = projectileFor(ev);
      const sh = ships.get(ev.shooterId), tg = ships.get(ev.targetId); if (!sh) return;
      const wkey = M.weaponKey(ev.weaponType), wp = lookOf(ev.weaponType, projectile);
      let v = projs.find(x => !x.active);
      if (!v) { v = projs[projNext]; projNext = (projNext + 1) % caps.shots; flushHeld(v); byProj.delete(v.id); if (v.beamFx) v.beamFx.hide(); }
      v.active = true; v.dead = false; v.id = ev.projectileId; v.wp = wp; v.wkey = wkey; byProj.set(v.id, v);
      v.projectile = projectile; v.drawn = drawnAs(projectile); v.shooterId = ev.shooterId; v.targetId = ev.targetId; v.hit = !!ev.hit; v.wide = !!ev.hugeMiss;
      v.t0 = ev.time; v.lt = ev.arrivesAt; v.held.length = 0; v.arrived = false; v.absorbed = false; v.exit = null; v.launched = false; v.shooter = sh; v.shooterAt.copy(sh.group.position); v.flown = 0; v.fadeShare = M.fadeShare(Math.random(), wp); v.flight = M.freeFlight(maxRangeOf(ev.weaponType), v.fadeShare); setAlpha(v, 1);
      v.through = false; v.type = ev.weaponType;
      v.plPh = Math.random() * 6.2832;
      v.to2 = ev.to;
      const lead = _lead.set(0, 0, 0);
      if (v.hit && tg) { const b = tg.spec.boxes; v.aim.copy(M.aimPoint(b, Math.random(), Math.random(), Math.random(), Math.random())); v.hasAim = true; toWorld(tg, v.aim, v.E);
        const go = (tg.d.speed || 0) * Math.max(0, seenAt(ev) - ev.time);      // lead a moving craft: where it will be when the shot gets there
        v.E.add(lead.set(Math.cos(tg.d.heading) * go, 0, -Math.sin(tg.d.heading) * go)); }
      else { v.hasAim = false; v.E.set(ev.to.x, HOVER + (tg ? tg.cy : sh.cy), -ev.to.y); }
      v.mount = null;
      if (mountsOf(sh)) {                                                     // from a hardpoint: the one the charge glow is on, else the next
        const key = chargeKey(ev), def = weaponOf(ev.weaponType), token = reserved.get(key) || sequencer.next(ev.shooterId, mountsOf(sh), ev.time, !!(def && def.chargeTime > 0));
        reserved.delete(key);
        v.origin.set(ev.from.x, HOVER, -ev.from.y);
        v.mount = { token, point: mountPoint(sh, token, v.origin, v.E, null, v.S) };
        if (charge) { charge.token = token; charge.point = v.mount.point; }
      } else {
        const h = sh.d.heading, fwd = 0.4 * sh.OD;
        v.S.set(ev.from.x + Math.cos(h) * fwd, HOVER + sh.cy, -(ev.from.y + Math.sin(h) * fwd));
      }
      v.dir.copy(v.E).sub(v.S); v.len = Math.max(1, v.dir.length()); v.dir.multiplyScalar(1 / v.len);
      v.beam = wp.coreType === 'beam'; v.stopAt = null;
      v.speed = v.beam ? Infinity : M.visualSpeed(wp, v.len); v.t1 = v.t0 + v.len / v.speed;       // the projectile's own speed (a beam is there at once); the simulation's hit time (lt) is apart
      if (!v.hit && !v.wide && tg) { aimMiss(v, tg, ev.weaponType); v.t1 = v.t0 + v.len / v.speed; }   // a huge miss (jumping target) keeps the simulation's point
      if (!v.hit && !v.beam) missPath(v, ev.weaponType);
      v.kPt.copy(v.S).addScaledVector(v.dir, v.len * 0.5); v.k = Kat(v.kPt, wp);
      v.pos.copy(v.S);
      shown.shots++; v.core.visible = false; v.travel.clear();
      if (v.beam) {                                                           // drawn by stepBeam, once the events of this moment are in
        if (v.hit && !ev.outcomeKnown) v.t0 = Math.max(ev.time, seenAt(ev));   // a laser weapon's result comes with the shot; a slower one's beam waits for it
        return;
      }
      if (v.hit && tg && !ev.outcomeKnown) {                                  // never early: the result has to be there when the shot touches
        const first = shieldDistance(v, tg, lead, true), contact = first === null ? hullDistance(v, tg, lead) : first;
        v.t0 = Math.max(ev.time, seenAt(ev) - contact / v.speed); v.t1 = v.t0 + v.len / v.speed;
      }
      if (v.t0 <= ev.time) launch(v);
    }
    /** When the view gets the result of a hit: the simulation applies it on the first tick at or after its hit time. */
    const seenAt = ev => { const tick = STS.data.rules.sim.tick; return Math.ceil(ev.arrivesAt / tick - 1e-9) * tick; };
    /** A later launch leaves from where the muzzle is now: the craft may have moved, and a hardpoint turns with it. */
    function followMuzzle(v) {
      const moved = _tmp.copy(v.shooter.group.position).sub(v.shooterAt);
      if (v.mount) {
        v.mount.point = mountPoint(v.shooter, v.mount.token, _tmp.add(v.origin), v.E, v.mount.point, _mt);
        if (_mt.distanceToSquared(v.S) === 0) return false;
        v.S.copy(_mt);
      } else {
        if (moved.lengthSq() === 0) return false;
        v.S.add(moved);
      }
      v.dir.copy(v.E).sub(v.S); v.len = Math.max(1, v.dir.length()); v.dir.multiplyScalar(1 / v.len);
      return true;
    }
    /** The shot leaves the muzzle: it is shown, and its launch and travel effects start. */
    function launch(v) {
      v.launched = true;
      if (followMuzzle(v)) { v.pos.copy(v.S); v.t1 = v.t0 + v.len / v.speed; }
      const projectile = v.drawn, sh = v.shooter;
      v.core.visible = true;
      v.core.material.color.set(v.wp.core); v.travel.start(projectile ? projectile.phases.travel : [], sh.col);
      v.lights = projectile ? projectile.phases.travel.filter(e => e.type === 'smokelight') : [];
      v.core.material.transparent = false; v.core.material.depthWrite = true;
      setAlpha(v, v.alpha);
      launchFx(v, projectile);
      travelFx(v, projectile, sh);
      // the rocks learn of a hit's path only now, so that none breaks before the drawn shot gets to it (a miss: missPath)
      if (v.hit && obstacles) obstacles.addShot({ id: v.id, start: v.S.clone(), dir: v.dir.clone(), len: v.len, t0: v.t0, flight: Math.max(1e-3, v.len / v.speed), type: v.type, impact: impactOf(v.type), projectile: v.projectile });
    }
    // ================================================================ laser beams (core type 'beam'; drawn by beamFx.js)
    /** What the travel effects of a beam are drawn from: everything at the muzzle. */
    const beamState = v => ({ wp: v.wp, pos: v.S, core: v.S, dir: v.dir, k: v.k, distance: camera.position.distanceTo(v.kPt), alpha: 1 });
    /** The shot: what the simulation decided about it says where the ray ends, then the rocks on the way, then everything appears at once. */
    function launchBeam(v) {
      v.launched = true;
      followMuzzle(v);
      v.pos.copy(v.S);
      for (const h of v.held.splice(0)) run(h.ev, h.fxd, v);                  // shield (stopAt: it held) and hull (stopAt: stays inside; through: goes on)
      const free = !v.hit || v.through;                                       // a miss, or out of the far side
      let end = v.stopAt !== null ? v.stopAt : free ? v.flight.to : v.len, stopped = !free || v.stopAt !== null;
      if (obstacles) {                                                        // a miss ends on the first rock; a hit breaks what is on its way
        const got = obstacles.beam({ id: v.id, start: v.S, dir: v.dir, len: end, stops: !v.hit, type: v.type, impact: impactOf(v.type), projectile: v.projectile });
        if (got < end) { end = got; stopped = true; }
      }
      v.end = end; v.free = free && !stopped ? v.flight : null;
      v.kPt.copy(v.S).addScaledVector(v.dir, Math.min(end, v.len) * 0.5); v.k = Kat(v.kPt, v.wp);
      v.dead = true;                                                          // nothing is left to reach; the slot lives on while it fades
      v.stopped = stopped;
      const projectile = v.drawn;
      // path effects are all laid at once, so start delays do not apply to them
      v.travel.start(projectile ? projectile.phases.travel.map(e => Object.assign({}, e, { delay: 0 })) : [], v.shooter.col);
      v.lights = projectile ? projectile.phases.travel.filter(e => e.type === 'smokelight') : [];
      const far = v.wp.laserFar, fade = u => (v.free ? M.rangeFade(end * u, v.free) : 1);
      // thinned over the way to the target, not over the whole ray: past the target (a miss, or out of the far side) it stays at its weakest
      const thin = u => { const left = 1 - Math.min(1, end * u / v.len); return far + (1 - far) * left * left; };
      // laserTravel cuts the effects short of the beam's end; each place along them keeps the strength it would have had
      const reach = v.wp.laserTravel > 0 ? Math.min(end, v.len * v.wp.laserTravel) : end, part = end > 0 ? reach / end : 1;
      v.travel.sweep(beamState(v), v.S, _tmp.copy(v.S).addScaledVector(v.dir, reach), u => thin(u * part) * fade(u * part));
      v.travel.stop();
      launchFx(v, projectile);
    }
    function stepBeam(v, now, dt) {
      if (!v.launched) { if (now < v.t0) return false; launchBeam(v); }
      v.alpha = Math.max(0, 1 - Math.max(0, now - v.t0) / v.wp.laserFade);
      if (!v.beamFx) v.beamFx = STS.view.createBeam(Object.assign({ pixel }, travelKit));
      v.beamFx.draw({ from: v.S, dir: v.dir, len: v.end, k: v.k, alpha: v.alpha, wp: v.wp, free: v.free, stopped: v.stopped });
      const gone = v.travel.step(beamState(v), dt);                            // its effects dissipate at their own pace
      return gone && v.alpha <= 0;
    }
    const maxRangeOf = type => Math.max((weaponOf(type) || {}).maxRange || 0, ctx.minRange || 0);
    /** The share of its full strength a shot is drawn with. The core is opaque until it fades, so that the halo lies over it as before. */
    function setAlpha(v, alpha) {
      v.alpha = alpha;
      const core = v.core.material; core.opacity = alpha; core.transparent = alpha < 1; core.depthWrite = alpha >= 1;
    }
    /** What the travel effects of a shot are drawn from. */
    const travelState = v => ({ wp: v.wp, pos: v.pos, core: v.core.position, dir: v.dir, k: v.k, distance: camera.position.distanceTo(v.kPt), alpha: v.alpha });
    /** The end of a free flight: close the trail with a point of no strength exactly where the shot is gone, then end the shot. */
    function expireShot(v, dt) {
      v.pos.copy(v.S).addScaledVector(v.dir, v.flight.to - v.flown); setAlpha(v, 0);
      v.travel.close(travelState(v), dt);
      endShot(v);
    }
    let obstacles = null;                                  // the rocks (asteroids.js); set once both modules exist
    /** Turn a miss onto the ray that crosses the most rocks and wreckage without touching the target. No such ray: the plain miss stays. */
    function aimMiss(v, tg, type) {
      const w = weaponOf(type); if (!w || !(w.missRays >= 1)) return;
      const t = Math.max(0, v.t1 - v.t0), go = (tg.d.speed || 0) * t;          // where the target will be when the shot arrives
      const pos = { x: tg.group.position.x + Math.cos(tg.d.heading) * go, y: tg.group.position.y, z: tg.group.position.z - Math.sin(tg.d.heading) * go };
      const to = new V3(pos.x, HOVER + tg.cy, pos.z).sub(v.S), dist = to.length(); if (dist < 1e-3) return;
      const axis = to.clone().divideScalar(dist), spec = tg.spec;
      const target = { pos, yaw: tg.group.rotation.y, cy: tg.cy, boxes: spec.thr ? spec.boxes.concat([spec.thr]) : spec.boxes,
        shieldR: shieldUp(tg) ? M.shieldRadius(tg.Rb, SH) : 0 };
      // the drawn bolt flies to the end of its fade; only what lies on that stretch counts
      const end = Math.max(1, v.flight.to - v.flown), reach = () => end, far = end, spreadDeg = w.missSpread;
      const counters = [dst.wreckCounter(v.S, far)];
      // from a hardpoint with a clear line, the miss must not be turned back through the own hull
      const sh = v.shooter, own = v.mount && { spec: sh.spec, q: sh.group.quaternion.clone().invert() };
      const from = own && v.S.clone().sub(v.origin).applyQuaternion(own.q);
      const ownHull = d => !!own && STS.view.hardpoints.blocked(own.spec, from, new V3(d.x, d.y, d.z).applyQuaternion(own.q).multiplyScalar(far).add(from));
      if (obstacles) counters.push(obstacles.counter(v.S, axis, far, spreadDeg));
      const best = M.pickMissRay({ axis, rays: w.missRays, spreadDeg, rand: Math.random,
        blocked: d => M.touchesTarget(v.S, d, reach(d), target) || ownHull(d),
        score: d => counters.reduce((n, count) => n + count(d, reach(d)), 0) });
      if (!best) return;
      v.len = Math.max(1, to.dot(best.dir)); v.dir.copy(best.dir); v.E.copy(v.S).addScaledVector(v.dir, v.len);
      v.kPt.copy(v.S).addScaledVector(v.dir, v.len * 0.5); v.k = Kat(v.kPt, v.wp);
    }
    /** Tell the rocks the path a missing bolt really flies, past its end point too, to where it has faded. */
    function missPath(v, type) {
      const len = v.flight.to - v.flown;
      if (obstacles && len > 0) obstacles.addShot({ id: v.id, start: v.S.clone(), dir: v.dir.clone(), len, t0: v.t0, flight: Math.max(1e-3, len / v.speed), type, impact: impactOf(type), projectile: v.projectile });
    }
    function launchFx(v, projectile) {                                        // muzzle: the launch phase of the shot's projectile (phaseFx.js)
      if (!projectile) return;
      const dir = v.dir.clone(), at = v.S.clone(), shooter = v.shooter;
      const from = shooter.group.position.clone(), moved = new V3();           // later effects ride on the launcher; a ship that is gone leaves them where it was last
      const pos = () => { if (ships.get(shooter.d.id) === shooter && !shooter.d.removed) moved.copy(shooter.group.position).sub(from); return at.clone().add(moved); };
      const force = E => { if (obstacles) obstacles.forceWave(pos().sub(at).add(from).setY(HOVER + shooter.cy), E.radius, E.force); };     // round the shooter, not the muzzle
      phases.play(projectile.phases.launch, { dir, pos, speed: v.speed, wp: v.wp, owner: shooter, force });
    }
    function travelFx(v, projectile, shooter) {                               // particles and smoke left along the way, until this shot ends or its slot is reused
      if (!projectile) return;
      const id = v.id;
      phases.travel(projectile.phases.travel, { dir: v.dir, pos: () => v.pos.clone(), speed: v.speed, life: v.len / v.speed, wp: v.wp, owner: shooter, alive: () => v.active && !v.dead && v.id === id });
    }
    // ================================================================ the pre-launch phase: from preLead seconds before the shot (not before the
    // charge starts) for preLead seconds, so it may run on after the shot. Once an effect has started, only the loss of the craft ends it.
    const charges = [], idleCharges = [];                                    // running or waiting phases; players for reuse
    const pixel = p => camera.position.distanceTo(p) * 2 * Math.tan(camera.fov * Math.PI / 360) / Math.max(1, look.viewHeight());
    const laserBlend = STS.view.createLaserBlend(T);
    const ballGeo = { ball: new T.SphereGeometry(1, 16, 12), core: new T.CylinderGeometry(1, 1, 1, 16, 1) };
    const chargeKit = Object.assign({ kat: (p, wp) => Kat(p, wp), pixel, spawn, rndVec, rmK, lens: waves,
      ball(shape) { const b = new T.Mesh(ballGeo[shape], new T.MeshBasicMaterial({ color: 0xffffff })); b.renderOrder = 20; b.visible = false; scene.add(b); return b; },
      removeBall(b) { b.material.dispose(); scene.remove(b); } }, travelKit,
      { ribbon: cap => { const rb = look.makeRibbon(cap); laserBlend.patch(rb.mat); return rb; } });
    const chargeKey = ev => ev.shooterId + '|' + ev.weaponId;
    const waitingCharge = key => charges.find(c => c.key === key && !c.fired);
    /** ev: ChargeStarted, or ShotFired of a weapon without a charge. */
    function startCharge(ev) {
      const sh = ships.get(ev.shooterId), projectile = drawnAs(projectileFor(ev)), lead = projectile ? projectile.preLead : 0;
      if (!sh || !(lead > 0) || !projectile.phases.pre.length) return null;
      const c = { key: chargeKey(ev), type: ev.weaponType, sh, targetId: ev.targetId, t0: ev.time + Math.max(0, (ev.chargeTime || 0) - lead), time: lead,
        pos: new V3(), wp: lookOf(ev.weaponType, projectile), effects: projectile.phases.pre, stop: Infinity, fired: false, done: false, fx: null,
        fireAt: ev.time + (ev.chargeTime || 0), token: null, point: null };
      charges.push(c);
      return c;
    }
    function chargeShot(ev) {
      let c = waitingCharge(chargeKey(ev));
      const def = weaponOf(ev.weaponType);
      if (!c && !(def && def.chargeTime > 0)) c = startCharge(ev);
      if (c) c.fired = true;
      return c;
    }
    /** A lost charge: what has started plays out, what has not never starts. */
    function cancelCharge(ev) {
      const key = chargeKey(ev), held = reserved.get(key);
      if (held) { sequencer.release(held); reserved.delete(key); }
      const c = waitingCharge(key); if (!c) return;
      if (ev.time < c.t0 || !c.fx) charges.splice(charges.indexOf(c), 1);
      else { c.stop = ev.time - c.t0; c.fired = true; }
    }
    /** A craft was taken into a hangar: charges aimed at it follow the carrier, as the weapons do. The carrier's own charge aims ahead. */
    function followCarrier(ev) {
      for (const c of charges) if (c.targetId === ev.craftId) c.targetId = c.sh.d.id === ev.carrierId ? null : ev.carrierId;
    }
    const chargerGone = c => { const s = c.sh; return ships.get(s.d.id) !== s || s.fxGone || s.fxGhost || !!s.fxDis || (s.d.removed && !s.fxHold); };
    function beginCharge(c) {
      c.ctx = { dir: new V3(), pos: () => c.pos.clone(), speed: 0, wp: c.wp, owner: c.sh };
      if (!c.fired && !c.token && mountsOf(c.sh)) {                           // the glow shows where the shot will leave, so its hardpoint is taken now
        c.token = sequencer.next(c.sh.d.id, mountsOf(c.sh), c.fireAt, true);    // only a charging weapon gets here before its shot
        reserved.set(c.key, c.token);
      }
      aimCharge(c);
      const def = weaponOf(c.type), tg = ships.get(c.targetId);
      if (tg) c.ctx.speed = M.visualSpeed(c.wp, c.pos.distanceTo(shipCentre(tg, _C)));
      const spread = (def && def.missSpread) || 7, far = tg ? c.pos.distanceTo(shipCentre(tg, _C)) * 1.5 : 0;
      c.fx = idleCharges.pop() || STS.view.createChargeFx(chargeKit);
      c.fx.start(c.effects, E => STS.view.phaseMath.seekPoints(Math.round(E.points), spread, Math.random,
        (a, b) => !tg || !hullAlong(c, tg, offAim(c, a, b), far)));
      for (const e of c.effects) {
        const started = () => !chargerGone(c) && !(e.delay > c.stop);
        // rays keep their own duration past the end of the phase; emitters stop with it (the inflow is drawn by the charge player)
        if (e.type === 'rays') { if (e.delay < c.time) phases.play([e], Object.assign({}, c.ctx, { alive: started, span: e.time > 0 ? undefined : c.time - e.delay })); }
        else if (e.type !== 'accpart') phases.travel([e], Object.assign({}, c.ctx, { alive: () => !c.done && started() }));
      }
    }
    /** The muzzle and the direction to the target; both follow the craft. */
    function aimCharge(c) {
      const sh = c.sh, h = sh.d.heading, fwd = 0.4 * sh.OD, tg = ships.get(c.targetId);
      if (c.token) {                                                          // a charging weapon: the top point; else the point the shot left from
        c.pos.copy(sh.spec.mounts[c.token.index][c.token.charged ? 'top' : c.point]).applyQuaternion(sh.group.quaternion).add(sh.group.position);
      } else c.pos.set(sh.group.position.x + Math.cos(h) * fwd, HOVER + sh.cy, sh.group.position.z - Math.sin(h) * fwd);
      if (tg) shipCentre(tg, c.ctx.dir).sub(c.pos).normalize(); else c.ctx.dir.set(Math.cos(h), 0, -Math.sin(h));
    }
    /** The direction to the target, turned aside by the tangents a (level) and b (up). */
    function offAim(c, a, b) {
      const d = c.ctx.dir, side = new V3(-d.z, 0, d.x).normalize(), up = new V3().crossVectors(side, d);
      return d.clone().addScaledVector(side, a).addScaledVector(up, b).normalize();
    }
    /** How far along d the ray from the muzzle meets the target's hull, or null. */
    function hullAlong(c, tg, d, far) {
      const r = M.shipRayWorld(tg.group.position, tg.group.rotation.y, c.pos, d), hit = M.rayBoxes(tg.spec.boxes, r.o, r.d);
      return hit && hit.tIn < far ? hit.tIn : null;
    }
    /** Where a laser ends: on the target's hull, else well past the target. */
    function laserEnd(c, a, b) {
      const tg = ships.get(c.targetId), d = offAim(c, a, b), far = tg ? c.pos.distanceTo(shipCentre(tg, _C)) * 1.5 : 500;
      const hit = tg ? hullAlong(c, tg, d, far) : null;
      return c.pos.clone().addScaledVector(d, hit === null ? far : hit);
    }
    const chargeState = (c, t) => ({ pos: c.pos, dir: c.ctx.dir, k: Kat(c.pos, c.wp), t, share: Math.min(1, t / c.time), wp: c.wp, scale: 1, time: c.time, stop: c.stop, aim: (a, b) => laserEnd(c, a, b) });
    function endCharge(i) {
      const c = charges[i];
      c.done = true; charges.splice(i, 1);
      if (c.fx) { c.fx.clear(); idleCharges.push(c.fx); }
    }
    function stepCharges(now) {
      for (let i = charges.length - 1; i >= 0; i--) {
        const c = charges[i], t = now - c.t0;
        if (chargerGone(c)) { endCharge(i); continue; }
        if (t < 0) continue;
        if (!c.fx) beginCharge(c);
        aimCharge(c);
        if (t < c.time) { c.fx.step(chargeState(c, t)); continue; }
        c.done = true;
        if (!c.fx.hasLaser() || !c.fx.fade(chargeState(c, c.time), t - c.time)) endCharge(i);
      }
      blendLasers();
    }
    /** Lasers on one target do not add up. */
    function blendLasers() {
      const byTarget = new Map();
      for (const c of charges) {
        if (!c.fx || !c.fx.hasLaser()) continue;
        if (!byTarget.has(c.targetId)) byTarget.set(c.targetId, []);
        byTarget.get(c.targetId).push(...c.fx.rays());
      }
      laserBlend.link(camera, [...byTarget.values()]);
    }
    function endShot(v) { v.dead = true; v.core.visible = false; v.travel.stop(); }
    function freeSlot(v) { v.active = false; v.core.visible = false; v.travel.clear(); if (v.beamFx) v.beamFx.hide(); byProj.delete(v.id); }

    const _C = new V3(), _tmp = new V3(), _loO = new V3(), _loD = new V3(), _qi = new T.Quaternion();
    const shieldUp = s => !!(s && s.d.shield && s.d.shield.up && !s.d.removed);
    const _lead = new V3(), _at = new V3(), NOWHERE = Object.freeze(new V3());
    /** Distance along the shot's line to the front of the target's shield sphere, or null. `shift` moves the target (its lead). */
    function shieldDistance(v, tg, shift, needUp) {
      if (needUp && !shieldUp(tg)) return null;
      shipCentre(tg, _C).add(shift);
      return M.raySphere(v.S, v.dir, _C, M.shieldRadius(tg.Rb, SH));
    }
    /** Distance along the shot's line to the target's hull surface; its end point when the line misses the hull. */
    function hullDistance(v, tg, shift) {
      const r = M.shipRayWorld(_at.copy(tg.group.position).add(shift), tg.group.rotation.y, v.S, v.dir), hit = M.rayBoxes(tg.spec.boxes, r.o, r.d);
      return hit ? hit.tIn : v.len;
    }
    /** How far the shot has to fly before an event held with it happens: the shield sphere, else the hull surface. */
    function contactDistance(v, tg, kind) {
      if (!tg) return v.len;
      const front = kind === 'shield' ? shieldDistance(v, tg, NOWHERE, false) : null;
      return front === null ? hullDistance(v, tg, NOWHERE) : front;
    }
    function stepProjectile(v, now, dt) {
      const wp = v.wp, tg = ships.get(v.targetId);
      if (v.beam) return stepBeam(v, now, dt);
      if (!v.launched) { if (now < v.t0) return false; launch(v); }
      if (!v.dead) {
        const flown = Math.max(0, now - v.t0) * v.speed;                      // one straight line at one speed, whatever it passes through
        if (v.hit) while (!v.dead && v.held.length) {                         // what the simulation decided is shown when the shot touches
          const h = v.held[0];
          if (flown < contactDistance(v, tg, h.fxd.kind)) break;
          v.held.shift(); run(h.ev, h.fxd, v);
        }
        if (v.exit && flown >= v.exit.at) { const fx = v.exit.play; v.exit = null; fx(); }
        if (v.dead) flushHeld(v);                                             // absorbed: nothing further to reach
        else if (v.through) {                                                 // overpenetrated: on to the end of the free flight
          v.pos.copy(v.S).addScaledVector(v.dir, flown);
          setAlpha(v, M.rangeFade(v.flown + flown, v.flight));
          if (v.flown + flown >= v.flight.to) expireShot(v, dt);
        } else {
          if (!v.hit) { const d = v.flown + flown; setAlpha(v, M.rangeFade(d, v.flight)); if (d >= v.flight.to) expireShot(v, dt); }
          if (!v.dead) v.pos.copy(v.S).addScaledVector(v.dir, v.hit ? Math.min(flown, v.len) : flown);
          if (!v.dead && v.hit && v.arrived && !v.held.length && flown >= v.len) endShot(v);          // stopped inside the hull
          if (!v.dead && v.hit && now > Math.max(v.t1, v.lt) + 4) { flushHeld(v); endShot(v); }       // safety net (a miss ends by distance)
        }
      }
      v.k = Kat(v.kPt, wp);
      const k = v.k;
      if (!v.dead) {
        v.core.position.copy(v.pos).addScaledVector(v.dir, -0.5 * wp.coreLen * k);
        v.core.quaternion.setFromUnitVectors(UP, v.dir);
        v.core.scale.set(wp.coreRadius * k, wp.coreLen * k, wp.coreRadius * k);
      }
      return v.travel.step(travelState(v), dt);
    }
    const _white = new T.Color(1, 1, 1);

    // ================================================================ shields (reference 2955-3085)
    const shieldGeo = own(new T.SphereGeometry(1, 32, 24));
    const SHIELD_V = LOGD.V1 + `uniform vec4 uRipD[4]; uniform vec4 uRipS[4]; uniform float uRipR[4]; varying vec3 vDir; varying vec3 vN; varying vec3 vV;
void main() {
  vec3 nrm = normalize(position), pos = position;
  for (int i = 0; i < 4; i++) {                                   // distortion wave: the surface swells and ripples around every fresh hit
    if (uRipS[i].x <= 0.0) continue;
    float age = uRipD[i].w, a = acos(clamp(dot(nrm, uRipD[i].xyz), -1.0, 1.0)), d = a - age * uRipR[i];
    pos += nrm * sin(d * 9.0) * exp(-d * d * 9.0) * (1.0 - smoothstep(1.45, 1.6, a)) * pow(1.0 - age, 1.5) * uRipS[i].y;
  }
  vDir = nrm; vec4 mv = modelViewMatrix * vec4(pos, 1.0); vN = normalize(normalMatrix * nrm); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv;
` + LOGD.V2 + '}';
    const SHIELD_F = LOGD.F1 + `uniform vec4 uRipD[4]; uniform vec4 uRipS[4]; uniform float uRipR[4]; uniform vec3 uRipC[4]; uniform vec3 uCol; uniform float uOp; uniform float uRingOp; varying vec3 vDir; varying vec3 vN; varying vec3 vV;
void main() {
` + LOGD.F2 + `
  float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.0);
  vec3 col = uCol * uOp * (0.25 + 0.95 * f);                      // faint body, brighter towards the rim
  for (int i = 0; i < 4; i++) {
    if (uRipS[i].x <= 0.0) continue;
    float age = uRipD[i].w, a = acos(clamp(dot(normalize(vDir), uRipD[i].xyz), -1.0, 1.0)), d = a - age * uRipR[i], fade = pow(1.0 - age, 1.5);
    float ring = exp(-pow(d * uRipS[i].w, 2.0)) * fade * (1.0 - smoothstep(1.45, 1.6, a)), spot = exp(-pow(a * uRipS[i].z, 2.0)) * pow(1.0 - age, 3.0);
    col += uRipC[i] * uRingOp * uRipS[i].x * (1.1 * ring + 1.4 * spot);     // travelling ring plus a glow where the shot landed
  }
  gl_FragColor = vec4(col, 1.0);
}`;
    const shields = new Map();                                                // craft id -> { ship, mesh, mat, u, lvl, phase, alpha, rip [], fl [] }
    const spritePool = [], spriteFree = [];
    for (let i = 0; i < caps.sprites; i++) {
      const spr = new T.Sprite(new T.SpriteMaterial({ map: soft, color: 0xffffff, transparent: true, blending: T.AdditiveBlending, depthWrite: false, depthTest: false, opacity: 0, fog: false }));
      spr.renderOrder = 13; spr.visible = false; spritePool.push(spr); spriteFree.push(spr);
    }
    const _sA = new T.Color(), _sB = new T.Color(), _sF = new T.Color();
    function makeShield(s) {
      const u = { uRipD: { value: Array.from({ length: 4 }, () => new T.Vector4(0, 1, 0, 1)) }, uRipS: { value: Array.from({ length: 4 }, () => new T.Vector4()) }, uRipR: { value: [1.5708, 1.5708, 1.5708, 1.5708] },
        uRingOp: { value: SH.ringOpacity }, uRipC: { value: Array.from({ length: 4 }, () => new T.Color()) }, uCol: { value: new T.Color(SH.color) }, uOp: { value: SH.opacity } };
      const mat = new T.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending, extensions: { fragDepth: true }, vertexShader: SHIELD_V, fragmentShader: SHIELD_F });
      const mesh = new T.Mesh(shieldGeo, mat); mesh.position.set(0, s.cy, 0); mesh.renderOrder = 4; mesh.frustumCulled = false; mesh.visible = false;
      mesh.scale.setScalar(M.shieldRadius(s.Rb, SH)); mesh.raycast = () => {}; s.group.add(mesh);
      const e = { ship: s, mesh, mat, u, lvl: 0, phase: Math.random() * 6.2832, alpha: s.d.shield && s.d.shield.up ? 1 : 0, rip: [], fl: [] };
      shields.set(s.d.id, e); return e;
    }
    function freeShield(e) {
      for (const f of e.fl) releaseSprite(f.spr);
      e.fl.length = 0; if (e.mesh.parent) e.mesh.parent.remove(e.mesh); e.mat.dispose();
    }
    function takeSprite() { return spriteFree.pop() || null; }
    function releaseSprite(spr) { spr.visible = false; spr.material.opacity = 0; if (spr.parent) spr.parent.remove(spr); spriteFree.push(spr); }
    function addFlash(e, color, loc, size, dur, delay, curve) {
      const spr = takeSprite(); if (!spr) return;
      spr.material.color.set(color); spr.position.copy(loc); spr.visible = false; e.ship.group.add(spr);
      e.fl.push({ spr, t: -delay, dur, size, curve });
    }
    /** A shot reaches a shield sphere. outcome 'absorb' (blue flash) or 'pen' (the shot got through: three flashes); P = the point on the sphere (world), power = the weapon's strength. */
    function shieldHit(e, P, power, outcome, wp, result) {
      const tg = e.ship, pen = outcome === 'pen', k = Kat(P, wp), R = M.shieldRadius(tg.Rb, SH);
      const cen = shipCentre(tg, new V3()), n = P.clone().sub(cen).normalize(), rx = M.shieldReaction(power, tg.Rb, SH);
      e.lvl = 1;                                                              // the sphere dims and recovers slowly
      const dl = n.clone().applyQuaternion(_qi.copy(tg.group.quaternion).invert());
      const pf = M.ringFactor(result, power, SH);
      if (pf > 0) {                                                           // ring reaction by outcome
        e.rip.push({ d: dl, age: 0, life: Math.max(0.2, SH.waveTime * pf), reach: pf * 1.5708, inten: 1, amp: Math.min(0.6 * rx.str / R, 0.3) * (0.4 + 0.6 * pf), zs: R / rx.glow, ws: R / rx.ringW, pen });
        if (e.rip.length > 4) e.rip.shift();
      }
      const pe = pen ? Math.max(power, 2.5) : power, fxF = SH.scaleOn ? clamp(pe * SH.scaleRef / tg.Rb, SH.scaleMin, 1) : 1;
      const at = new V3(0, tg.cy, 0), strength = 0.4 + 0.3 * pe, REFU = 10;
      if (!pen) {
        const dur = Math.max(0.05, SH.flashTime), fl = dl.clone().multiplyScalar(R * 0.995).add(at), fsz = Math.max(SH.flashSize * REFU * strength * fxF, 1.5 * k);
        addFlash(e, new T.Color(SH.flashColor).multiplyScalar(SH.flashBright), fl, fsz, dur, 0, 2);
        addFlash(e, new T.Color(SH.flashColor).lerp(_white, 0.7).multiplyScalar(SH.flashBright * 0.8), fl.clone(), fsz * 0.45, dur * 0.7, 0, 2);
      } else for (let i = 1; i <= 3; i++) {                                   // three differently spawned flashes
        const p = 'pf' + i, delay = Math.max(0, SH[p + 'Delay'] + SH[p + 'RandDelay'] * (Math.random() * 2 - 1)), dur = Math.max(0.05, SH[p + 'Time'] * rndF(SH[p + 'RandTime']));
        const tan = rndVec(); tan.addScaledVector(dl, -tan.dot(dl)).normalize();
        const loc = dl.clone().multiplyScalar(R * 0.995 + SH[p + 'Offset'] * tg.Rb).addScaledVector(tan, SH[p + 'RandPos'] * tg.Rb * Math.random()).add(at);
        const disc = SH[p + 'Disc'] * REFU * strength * fxF * rndF(SH[p + 'RandSize']);
        if (disc > 0) { addFlash(e, SH[p + 'Color'], loc, disc, dur, delay, SH[p + 'Curve']); addFlash(e, '#fff2dc', loc.clone(), disc * 0.5, dur * 0.7, delay, SH[p + 'Curve']); }
      }
      if (pen || power >= SH.strong) {                                        // strong hit: glowing particles spread over the shield
        const cnt = Math.round((pen ? Math.max(1, Math.round(SH.ppCount * (0.5 + power / 6))) : Math.round(SH.pCount * clamp(power / Math.max(0.1, SH.strong), 1, 2.5))) * rmK());
        const sc = Math.max(Kp(P, wp), 0.12 * tg.Rb) * rx.fx, tr = Math.max(k, 0.12 * tg.Rb) * rx.fx, base = pen ? SH.ppColor : SH.pColor;
        const c0 = new T.Color(base).lerp(_white, 0.35), c1 = new T.Color(base).multiplyScalar(0.35), life0 = pen ? SH.ppLife : SH.pLife, drift = pen ? SH.ppDrift : 1, drag = pen ? SH.ppDrag : 0.9;
        for (let i = 0; i < cnt; i++) {
          const t = rndVec(); t.addScaledVector(n, -t.dot(n)).normalize();
          const v = t.multiplyScalar(SH.pSpeed * tr * drift * (0.4 + 0.9 * Math.random())).addScaledVector(n, SH.pSpeed * tr * drift * (pen ? 0.8 : 0.35) * Math.random());
          const sz = (pen ? SH.ppSize : SH.pSize) * sc * (0.6 + 0.8 * Math.random());
          spawn(P.clone().addScaledVector(n, 0.02 * R), v, sz, sz * 0.3, life0 * (0.6 + 0.8 * Math.random()), c0, true, 0.9, drag, 0, c1, 0, 0, 0, pen ? 0.2 : 0);
        }
      }
      if (pen) {                                                              // a second group of bigger particles with a halo, flickering
        const cnt = Math.round(Math.max(1, Math.round(SH.rpCount * (0.5 + power / 6))) * rmK()), sc = Math.max(Kp(P, wp), 0.12 * tg.Rb) * rx.fx, tr = Math.max(k, 0.12 * tg.Rb) * rx.fx;
        const col = new T.Color(SH.rpColor), r0 = col.clone().lerp(_white, 0.25), r1 = col.clone().multiplyScalar(0.4);
        for (let i = 0; i < cnt; i++) {
          const t = rndVec(); t.addScaledVector(n, -t.dot(n)).normalize();
          const v = t.multiplyScalar(SH.pSpeed * tr * SH.ppDrift * (0.3 + 0.8 * Math.random())).addScaledVector(n, SH.pSpeed * tr * SH.ppDrift * 0.8 * Math.random());
          const sz = SH.rpSize * sc * (0.7 + 0.6 * Math.random()), life = SH.rpLife * (0.6 + 0.8 * Math.random()), ph = Math.random() * 6.2832, pos = P.clone().addScaledVector(n, 0.02 * R);
          spawn(pos, v, sz, sz * 0.5, life, r0, true, 1, SH.ppDrag, 0, r1, 0, 0, 0, 0.2, 0, SH.rpFlicker, SH.rpFlickerAmt, ph);
          if (SH.rpHalo > 0) spawn(pos, v.clone(), sz * SH.rpHalo, sz * SH.rpHalo * 0.5, life, r0, true, SH.rpHaloOp, SH.ppDrag, 0, r1, 0, 0, 0, 0.2, 0, SH.rpFlicker, SH.rpFlickerAmt, ph);
        }
      }
    }
    let shClock = 0;
    function stepShields(dt) {
      shClock += dt;
      _sA.set(SH.pf1Color); _sB.set(SH.pf2Color); _sF.set(SH.flashColor);
      for (const [id, e] of shields) if (ships.get(id) !== e.ship) { freeShield(e); shields.delete(id); }
      for (const s of ships.values()) {
        if (!s.d.shield) continue;
        const e = shields.get(s.d.id) || makeShield(s), sd = s.d.shield, gone = s.d.removed || s.d.state === 'destroyed';
        if (gone) { e.alpha = 0; e.rip.length = 0; } else e.alpha = clamp(e.alpha + (sd.up ? 1 / 0.6 : -1 / 0.7) * dt, 0, 1);
        e.lvl = Math.max(0, e.lvl - dt / Math.max(0.1, SH.recover));
        for (let i = e.rip.length - 1; i >= 0; i--) { e.rip[i].age += dt; if (e.rip[i].age >= e.rip[i].life) e.rip.splice(i, 1); }
        for (let i = e.fl.length - 1; i >= 0; i--) {
          const f = e.fl[i]; f.t += dt;
          if (f.t >= f.dur || gone) { releaseSprite(f.spr); e.fl.splice(i, 1); continue; }
          if (f.t < 0) { f.spr.visible = false; continue; }
          const k01 = f.t / f.dur; f.spr.visible = true; f.spr.material.opacity = Math.pow(1 - k01, f.curve); f.spr.scale.setScalar(f.size * (0.5 + eOut(k01)));
        }
        const show = e.alpha > 0.003 || e.rip.length > 0; e.mesh.visible = show; if (!show) continue;
        const u = e.u, frac = clamp(sd.frac, 0, 1);
        u.uOp.value = SH.opacity * (1 + SH.pulse * M.shieldBreath(shClock * 6.2832 / Math.max(0.2, SH.pulseTime) + e.phase)) * (1 - SH.hitDrop * e.lvl) * (0.45 + 0.55 * frac) * e.alpha;   // breathing, the hit dip, and less body as the shield wears down
        u.uCol.value.set(SH.color); u.uRingOp.value = Math.max(0, SH.ringOpacity);
        for (let i = 0; i < 4; i++) {
          const r = e.rip[i]; if (!r) { u.uRipS.value[i].set(0, 0, 0, 0); continue; }
          u.uRipR.value[i] = r.reach; u.uRipD.value[i].set(r.d.x, r.d.y, r.d.z, r.age / r.life); u.uRipS.value[i].set(r.inten, r.amp, r.zs, r.ws);
          if (r.pen) u.uRipC.value[i].copy(_sA).lerp(_sB, r.age / r.life); else u.uRipC.value[i].copy(_sF);
        }
      }
    }

    // ================================================================ events
    // ================================================================ destruction and damage: damageFx.js (marks, holes, smoke) and destructionFx.js (blasts, wreckage, bloom, lens)
    const kit = { T, M, scene, camera, look, ships, spawn, Kat, Kp, smokeRand, rndVec, rm, rmK, smoke, emit, phases, lensPass: ctx.lensPass || null, waves };
    const dmg = STS.view.createDamageFx(kit), dst = STS.view.createDestructionFx(kit, dmg);
    const pending = []; let clock = 0, head = 0, shown = { shots: 0, shield: 0, hull: 0 };
    const _P = new V3(), _nW = new V3(), _pW = new V3(), _lo = new V3(), _ld = new V3(), _dW = new V3(), _nL = new V3();
    /** The point where a shot meets the target's shield sphere (world), by the shot's own line; falls back to the line from the shooter. */
    function sphereHitPoint(v, tg, shooterId, out) {
      let S = null, dir = null;
      if (v) { S = v.S; dir = v.dir; }
      else { const sh = ships.get(shooterId); if (!sh) return false; S = _tmp.set(sh.group.position.x, HOVER + sh.cy, sh.group.position.z); dir = _dW.copy(shipCentre(tg, _C)).sub(S).normalize(); }
      shipCentre(tg, _C);
      const t = M.raySphere(S, dir, _C, M.shieldRadius(tg.Rb, SH));
      if (t === null) { out.copy(_C).addScaledVector(dir, -M.shieldRadius(tg.Rb, SH)); return true; }
      out.copy(S).addScaledVector(dir, t); return true;
    }
    function playShield(ev, fxd, v) {
      const tg = ships.get(ev.targetId), e = tg && tg.d.shield ? (shields.get(tg.d.id) || makeShield(tg)) : null;
      if (v && v.beam && fxd.mode === 'absorb' && !v.dead) { if (tg) v.stopAt = contactDistance(v, tg, 'shield'); v.absorbed = true; }
      else if (v && fxd.mode === 'absorb' && !v.dead) {                        // the shot ends on the sphere, its trail with it
        if (tg) { v.pos.copy(v.S).addScaledVector(v.dir, contactDistance(v, tg, 'shield')); v.travel.step(travelState(v), 0); }
        v.absorbed = true; endShot(v);
      }
      if (!e || fxd.mode === 'none') return;                                  // a bypass (empty shield) shows nothing on the sphere
      const wp = v ? v.wp : lookOf(fxd.type);
      if (!sphereHitPoint(v, tg, ev.shooterId, _P)) return;
      shieldHit(e, _P.clone(), wp.power || 0, fxd.mode, wp, fxd.result); shown.shield++;
    }
    /** The shot leaves the target on the far side: it stops following the craft and flies on (rocks on the way get their entry / exit fx). */
    function passThrough(v) {
      v.through = true; v.flight = M.freeFlight(maxRangeOf(v.type), v.fadeShare, v.flown + v.len);
      const len = v.flight.to - v.flown - v.len;
      if (obstacles && len > 0 && !v.beam)          // (a beam meets its rocks all at once: launchBeam)
        obstacles.addShot({ id: v.id, start: v.E.clone(), dir: v.dir.clone(), len, t0: v.t1, flight: Math.max(1e-3, len / v.speed), type: v.type, impact: impactOf(v.type), projectile: v.projectile });
    }
    function playHull(ev, fxd, v) {
      if (v && fxd.exit) passThrough(v);
      const tg = ships.get(ev.targetId); if (!tg || (tg.d.removed && !tg.d.aboard) || tg.fxGone) return;
      if (v && v.beam && !v.dead && !fxd.exit) v.stopAt = hullDistance(v, tg, NOWHERE);
      // d.aboard: taken into a hangar before its shot was seen arriving. The hull keeps the marks of the hit; nothing flares where it was.
      const wp = v ? v.wp : lookOf(ev.weaponType);     // a shot whose visual is gone (pool overflow) gets the small cannon look
      let S, dir;
      if (v) { S = v.S; dir = v.dir; } else { const sh = ships.get(ev.shooterId); if (!sh) return; S = _tmp.set(sh.group.position.x, HOVER + sh.cy, sh.group.position.z); dir = _dW.copy(tg.group.position).setY(HOVER + tg.cy).sub(S).normalize(); }
      _qi.copy(tg.group.quaternion).invert();
      _lo.copy(S).sub(tg.group.position).applyQuaternion(_qi); _ld.copy(dir).applyQuaternion(_qi);
      let rb = M.rayBoxes(tg.spec.boxes, _lo, _ld);
      if (!rb) { _ld.set(-_lo.x, tg.cy - _lo.y, -_lo.z).normalize(); rb = M.rayBoxes(tg.spec.boxes, _lo, _ld); if (rb) { _dW.copy(_ld).applyQuaternion(tg.group.quaternion); dir = _dW; } }
      const trigger = ev.outcome === 'reactor_bloom';                          // this shot started a Reactor Bloom
      if (!rb) { if (trigger) dst.reactorHit(tg); return; }
      const dW = dir.clone(), projectile = v ? v.drawn : drawnAs(hitProjectile(ev.weaponType));
      toWorld(tg, _nL.set(rb.pIn.x, rb.pIn.y, rb.pIn.z), _pW); rotN(tg, _lo.set(rb.nIn.x, rb.nIn.y, rb.nIn.z), _nW);
      if (!tg.d.aboard) hullContactFx(_pW, _nW, dW, projectile, wp, tg);
      const dL = _ld.clone();
      const marks = { projectile, holes: fxd.holes || (!fxd.reactor && ev.outcome === null && (tg.fxCond === 'damaged' || tg.fxCond === 'disabled')), blue: trigger };
      if (fxd.marks) dmg.marks(tg, rb, dL, wp, Object.assign({ exit: false }, marks));   // scorch marks; glowing holes and smoke on a craft left Damaged / Disabled; the shot that starts a bloom leaves the same ray in blue
      if (fxd.exit) {
        const play = () => {                                                  // where and when the shot leaves the hull
          if (ships.get(tg.d.id) !== tg) return;
          const out = toWorld(tg, new V3(rb.pOut.x, rb.pOut.y, rb.pOut.z), new V3()), n = rotN(tg, new V3(rb.nOut.x, rb.nOut.y, rb.nOut.z), new V3());
          const heat = wp.exit.heat, kOut = Kat(out, wp);      // a halo with capRef shrinks to fit the face, with its heat spot when it has one
          if (!tg.d.aboard) hullExitFx(out, n, dW, projectile, wp, tg, (ref, k) => M.faceCap(tg.spec.boxes, tg.OD, rb.bOut, rb.aOut, (heat ? heat.heatSize * kOut : ref * k)) / (ref * k));
          if (fxd.marks) dmg.marks(tg, rb, dL, wp, Object.assign({ entry: false }, marks));
        };
        if (v && !v.dead && !v.beam) v.exit = { at: rb.tOut, play }; else play();      // a beam: together with the contact
      }
      if (trigger) dst.reactorHit(tg);                                                                                                                                    // starts the bloom (if the condition event has not yet) and flashes the reactor
      shown.hull++;
    }
    const OUTCOME_KINDS = ['shield', 'hull', 'condition', 'explode'];
    const craftOf = ev => ev.craftId || ev.targetId;
    function flushHeld(v) { for (const h of v.held.splice(0)) run(h.ev, h.fxd, v); }
    /** A hit's outcome is logically done; if its shot is still on the way, it is kept with the shot. So is whatever follows for the same craft. */
    function play(ev) {
      const fxd = M.effectFor(ev); if (!fxd) return;
      const v = byProj.get(ev.projectileId || ev.shot) || null;
      if (OUTCOME_KINDS.includes(fxd.kind)) {
        const on = v && v.active && !v.dead && v.hit && !v.through ? v : projs.find(x => x.active && x.held.some(h => craftOf(h.ev) === craftOf(ev)));
        if (on) { on.held.push({ ev, fxd }); return; }
      }
      run(ev, fxd, v);
    }
    function run(ev, fxd, v) {
      switch (fxd.kind) {
        case 'shot': startShot(ev, chargeShot(ev)); break;
        case 'charge': startCharge(ev); break;
        case 'chargeEnd': cancelCharge(ev); break;
        case 'stored': followCarrier(ev); break;
        case 'redirect': if (v && !(v.beam && v.launched)) {                  // the shot restarts from where it is and ends at the new miss point
          if (!v.launched && !v.beam) { v.t0 = ev.time; launch(v); }
          const tg = ships.get(ev.targetId);
          v.hit = false; v.wide = true; v.flown += v.S.distanceTo(v.pos); v.S.copy(v.pos); v.t0 = ev.time; v.lt = ev.arrivesAt;
          v.E.set(ev.to.x, HOVER + (tg ? tg.cy : 0), -ev.to.y); v.dir.copy(v.E).sub(v.S); v.len = Math.max(1, v.dir.length()); v.dir.multiplyScalar(1 / v.len);
          v.t1 = v.t0 + v.len / v.speed;
          if (obstacles) obstacles.cancel(v.id);
          if (!v.beam) missPath(v, ev.weaponType);
        } break;
        case 'arrive': if (v) v.arrived = true; break;
        case 'shield': playShield(ev, fxd, v); break;
        case 'hull': playHull(ev, fxd, v); break;
        case 'condition': dst.condition(ev); break;
        case 'explode': dst.explode(ev); if (obstacles && obstacles.explode) obstacles.explode(ev); break;      // the rocks react with what is seen
        default: break;
      }
    }
    function frame(now, dt) {
      dt = Math.max(0, Math.min(dt, 2)); clock = now;
      while (head < pending.length && pending[head].time <= now + 1e-9) play(pending[head++]);
      if (head > 64 && head >= pending.length) { pending.length = 0; head = 0; }
      const n = dt > 0 ? Math.ceil(dt / 0.1) : 0, sub = n ? dt / n : 0;
      for (let i = 0; i < n; i++) { poolNormal.advance(sub); poolAdd.advance(sub); }
      stepShields(dt); waves.step(dt); stepCharges(now); phases.step(dt); dmg.step(dt, now); dst.step(dt, now);
      for (const v of projs) { if (!v.active) continue; if (stepProjectile(v, now, dt) && v.dead) freeSlot(v); }
      dst.updateLens();                                                      // again: the shots have moved their distortion spheres
      stepShields(0);                                                        // shows this frame's shield reactions with the shot that caused them
      poolNormal.pack(); poolAdd.pack(); updateSmokeLights(now);
    }
    function event(ev) { if (M.effectFor(ev)) { dst.queued(ev); pending.push(ev); } }
    function reset() {
      pending.length = 0; head = 0; poolNormal.n = 0; poolAdd.n = 0;
      for (const v of projs) if (v.active) freeSlot(v);
      while (charges.length) endCharge(0);
      for (const v of projs) v.held.length = 0;
      byProj.clear(); sequencer.clear(); reserved.clear();
      for (const e of shields.values()) { for (const f of e.fl) releaseSprite(f.spr); e.fl.length = 0; e.rip.length = 0; e.lvl = 0; }
      waves.reset(); dmg.reset(); dst.reset(); phases.reset();
      shown = { shots: 0, shield: 0, hull: 0 };
    }
    const stats = () => ({ projectiles: projs.reduce((a, v) => a + (v.active ? 1 : 0), 0), particles: poolNormal.n + poolAdd.n, shields: shields.size, queued: pending.length - head, charges: charges.filter(c => c.fx && !c.done).length, fading: charges.filter(c => c.done).length, delayed: phases.pending(), played: Object.assign({}, shown), damage: dmg.stats(), destruction: dst.stats() });
    function dispose() {
      shapes.dispose(); ballGeo.ball.dispose(); ballGeo.core.dispose(); dst.dispose(); dmg.dispose();
      poolNormal.dispose(); poolAdd.dispose();
      if (layer) { scene.remove(layer.quad); layer.quad.geometry.dispose(); layer.quad.material.dispose(); layer.depthMat.dispose(); layer.target.dispose(); }
      for (const v of projs) { scene.remove(v.core); v.core.material.dispose(); v.travel.dispose(); if (v.beamFx) v.beamFx.dispose(); }
      for (const c of charges.splice(0)) if (c.fx) c.fx.dispose();
      for (const fx of idleCharges) fx.dispose();
      bolts.dispose();
      idleCharges.length = 0;
      for (const e of shields.values()) freeShield(e);
      shields.clear(); for (const spr of spritePool) { if (spr.parent) spr.parent.remove(spr); spr.material.dispose(); }
      for (const o of owned) o.dispose();
    }
    const HELD_TYPES = ['ShieldHit', 'ComponentHit', 'ConditionChanged', 'CraftExploded'];
    /** Is something the simulation did to this craft still waiting for the shot to be seen arriving? The screen keeps drawing it as before. */
    const holding = id => projs.some(v => v.active && v.held.some(h => craftOf(h.ev) === id))
      || pending.slice(head).some(ev => (ev.shot || ev.projectileId) && HELD_TYPES.includes(ev.type) && craftOf(ev) === id);
    const waiting = () => head < pending.length || projs.some(v => v.active && v.held.length);
    /** Share (0 to 1) of the particle pools that may be used. Particles already alive are kept; new ones are refused above the limit. Never below 200. */
    function setQuality(share) { quality = Math.max(0, Math.min(1, share)); }
    const ribbons = { make: cap => look.makeRibbon(cap), vert: look.ribVert, finish: look.ribFinish, remove: travelKit.removeRibbon };     // for the fragments (asteroids.js)
    return { ribbons, holding, waiting, renderSmoke, smoke, emit, spawn, spawnDebris, rockSmoke, rockDissolve: o => dst.vanishRock(o), event, frame, reset, stats, rockImpact, setQuality, dispose, forget: dst.forget, lensActive: dst.lensActive, kappa: (pos, particle, wp) => (particle ? Kp : Kat)(pos, wp), setObstacles: o => { obstacles = o; }, wreckMeshes: dst.wreckMeshes };
  }

  STS.view.createEffects = createEffects;
})(typeof globalThis !== 'undefined' ? globalThis : window);
