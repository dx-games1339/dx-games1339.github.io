/* The "wakesparks" travel effect: sparks left along the flight path. They stay where they are left, drift a little and fade.
   Same calls as createWake in wakeFx.js, and lay(ctx, segment). */
(function (root) {
  'use strict';
  const STS = root.STS = root.STS || {};
  const SPARKS = 6000;

  function createWakeSparks(T, scene, camera) {
    const { VS_HEAD, FS_HEAD } = STS.view.fxRibbon, kit = STS.view.fxRibbon(T, scene, camera);
  // position = where the spark was born; aBorn = when, its strength there, its twinkle phase
    const PT_VS = VS_HEAD + `attribute float size; attribute vec3 aColor, aVel, aBorn; uniform float height, now, life, ignite, twinkle; varying vec3 c; varying float a;
void main() { float age = now - aBorn.x, k = clamp(age / life, 0.0, 1.0); c = aColor;
    a = aBorn.y * (1.0 - smoothstep(0.7, 1.0, k)) * (0.7 + 0.3 * sin(age * twinkle + aBorn.z));
    float lit = ignite > 0.0 ? smoothstep(0.0, ignite * 0.25, age) : 1.0, flare = ignite > 0.0 ? 1.0 - smoothstep(ignite * 0.25, ignite, age) : 0.0;
    a *= lit;
    vec4 m = modelViewMatrix * vec4(position + aVel * age, 1.0); gl_Position = projectionMatrix * m;
    gl_PointSize = a > 0.0 ? max(1.5, size * (1.0 - 0.4 * k) * (1.0 + 1.8 * flare) * height * 0.5 * projectionMatrix[1][1] / -m.z) : 0.0;
#include <logdepthbuf_vertex>
}`;
    const PT_FS = FS_HEAD + `varying vec3 c; varying float a;
void main() {
#include <logdepthbuf_fragment>
    float d = length(gl_PointCoord - 0.5) * 2.0;
    gl_FragColor = vec4(mix(vec3(1.0), c, smoothstep(0.0, 0.5, d)), max(0.0, 1.0 - d) * a);
}`;
    const height = { value: 800 }, now = { value: 0 }, life = { value: 10 }, ignite = { value: 0 }, twinkle = { value: 9 }, col = new T.Color(), BUF = new T.Vector2();
    let E = null, key = '', a = null, geo = null, mesh = null, head = 0, end = 0, debt = 0, born = -1, fresh = false;

    function build() {
      geo = kit.own(new T.BufferGeometry()); a = {};
      for (const [name, size] of [['position', 3], ['aColor', 3], ['aVel', 3], ['aBorn', 3], ['size', 1]]) {
        a[name] = new T.BufferAttribute(new Float32Array(SPARKS * size), size).setUsage(T.DynamicDrawUsage); geo.setAttribute(name, a[name]);
      }
      mesh = kit.place(new T.Points(geo, kit.own(new T.ShaderMaterial(kit.base({ vertexShader: PT_VS, fragmentShader: PT_FS, uniforms: { height, now, life, ignite, twinkle } })))));
      mesh.onBeforeRender = renderer => { const t = renderer.getRenderTarget(); height.value = t ? t.height : renderer.getDrawingBufferSize(BUF).y; };
    }
    function lay(ctx, seg) {
      if (seg.t0 < E.delay) return;
      const k = ctx.path.unit * E.scale, shift = E.offset * ctx.path.unit;
      debt += seg.moved / k * E.perUnit;
      for (let n = Math.min(SPARKS, Math.floor(debt)); n > 0; n--) {
        const f = Math.random(), i = head, spread = 1.3 * E.spread * k;
        head = (head + 1) % SPARKS; end = Math.max(end, i + 1);
        a.position.setXYZ(i, seg.x + seg.vx * f + ctx.dir.x * shift + (Math.random() - 0.5) * spread,
          seg.y + seg.vy * f + ctx.dir.y * shift + (Math.random() - 0.5) * spread, seg.z + seg.vz * f + ctx.dir.z * shift + (Math.random() - 0.5) * spread);
        if (E.around > 0) {                                // lit in a ring round the core, clear of the trail itself
          const at = a.position, d = ctx.dir, flat = Math.hypot(d.x, d.z), sx = flat ? d.z / flat : 1, sz = flat ? -d.x / flat : 0;
          const turn = Math.random() * 6.2832, far = E.around * k * (0.45 + 0.55 * Math.random()), c = Math.cos(turn) * far, s = Math.sin(turn) * far;
          at.setXYZ(i, at.getX(i) + sx * c + d.y * sz * s, at.getY(i) + (d.z * sx - d.x * sz) * s, at.getZ(i) + sz * c - d.y * sx * s);
        }
        const v = E.drift * k * 2;
        a.aVel.setXYZ(i, (Math.random() - 0.5) * v, (Math.random() - 0.5) * v, (Math.random() - 0.5) * v);
        a.aBorn.setXYZ(i, seg.t0 + (ctx.clock - seg.t0) * f, ctx.alpha * E.opacity, Math.random() * 6.28);
        a.size.setX(i, (0.08 + Math.random() * 0.16) * E.size * k);
        col.set(Math.random() < 0.5 ? E.color : E.color2); a.aColor.setXYZ(i, col.r, col.g, col.b);
        born = ctx.clock; fresh = true;
      }
      debt %= 1;
    }
    function step(ctx) {
      life.value = E.life; ignite.value = E.ignite; twinkle.value = E.twinkle; now.value = ctx.clock;
      if (fresh) { fresh = false; for (const k in a) a[k].needsUpdate = true; geo.setDrawRange(0, end); }
      const alive = born >= 0 && ctx.clock - born < E.life;
      mesh.visible = alive;
      return !ctx.live && !alive;
    }
    function clear() { if (mesh) { mesh.visible = false; geo.setDrawRange(0, 0); } head = end = 0; debt = 0; born = -1; fresh = false; }
    return Object.freeze({
      start(effect) {
        E = effect;
        const k = JSON.stringify(effect);
        if (k !== key) { key = k; kit.dispose(); build(); }
        clear();
      },
      life: () => 0, lay, step, clear,
      dispose() { kit.dispose(); a = geo = mesh = null; key = ''; }
    });
  }
  STS.view.createWakeSparks = createWakeSparks;
})(typeof globalThis !== 'undefined' ? globalThis : window);
