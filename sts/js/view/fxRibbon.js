/* Screen-facing ribbons and the small maths shared by the travel effects (wake, bowwave, arcs, neck, plasmacore, wakesparks).
   STS.view.fxRibbon(T, scene, camera) -> { make(n, o, strips), vertex(...), finish(r, n), dispose(), meshes } */
(function (root) {
  'use strict';
  const STS = root.STS = root.STS || {};
  STS.view = STS.view || {};

  const hash = n => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };
  const noise = (x, seed) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return (hash(i + seed * 31.7) * (1 - u) + hash(i + 1 + seed * 31.7) * u) * 2 - 1; };
  const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

  const VS_HEAD = '#include <common>\n#include <logdepthbuf_pars_vertex>\n', FS_HEAD = '#include <logdepthbuf_pars_fragment>\n';
  const RIB_VS = VS_HEAD + `attribute vec4 aData; attribute vec3 aColor; varying vec4 d; varying vec3 c;
void main() { d = aData; c = aColor; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
#include <logdepthbuf_vertex>
}`;
  // aData = across (0..1), distance along in demo units, alpha, how far the tail has broken up (0..1)
  const RIB_FS = FS_HEAD + `uniform float time, flow, sharp, grain; varying vec4 d; varying vec3 c;
float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + 1.0), f.x), f.y); }
void main() {
#include <logdepthbuf_fragment>
  float x = abs(d.x * 2.0 - 1.0), edge = exp(-x * x * sharp) * (1.0 - x);
  float k = n(vec2(d.y * 1.556 - time * flow, d.x * 4.0));
  float a = edge * d.z * mix(1.0, k * 1.7, grain) * (1.0 - d.w * step(k, 0.5) * grain);
  a *= 1.0 - d.w * (1.0 - smoothstep(0.3, 0.55, n(vec2(d.y * 0.23, 3.7))));
  gl_FragColor = vec4(c, a);
}`;
  let viewH = 800;                                    // height of the view drawn last, for least widths on screen

  function fxRibbon(T, scene, camera) {
    const V3 = T.Vector3, owned = [], meshes = [], tan = new V3(), wide = new V3(), view = new V3();
    const VIEWPORT = T.Vector4 ? new T.Vector4() : null;
    const own = x => { owned.push(x); return x; };
    const base = extra => Object.assign({ transparent: true, depthWrite: false, blending: T.AdditiveBlending }, extra);
    function place(mesh) { mesh.frustumCulled = false; mesh.renderOrder = 20; mesh.visible = false; scene.add(mesh); meshes.push(mesh); return mesh; }
    function makeRibbon(n, o, strips = 1) {
      const all = n * strips, pos = new Float32Array(all * 6), data = new Float32Array(all * 8), color = new Float32Array(all * 6), idx = [];
      for (let k = 0; k < strips; k++) for (let i = 0; i < n - 1; i++) { const a = (k * n + i) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      const geo = own(new T.BufferGeometry());
      for (const [name, array, size] of [['position', pos, 3], ['aData', data, 4], ['aColor', color, 3]]) geo.setAttribute(name, new T.BufferAttribute(array, size).setUsage(T.DynamicDrawUsage));
      geo.setIndex(idx);
      const mat = own(new T.ShaderMaterial(base({ vertexShader: RIB_VS, fragmentShader: RIB_FS, side: T.DoubleSide,
        uniforms: { time: o.time, flow: { value: o.flow }, sharp: { value: o.sharp }, grain: { value: o.grain } } })));
      const r = Object.assign({ n, pos, data, color, geo, mesh: place(new T.Mesh(geo, mat)), a: new T.Color(o.c1), b: new T.Color(o.c2) }, o);
      r.mesh.onBeforeRender = renderer => { if (VIEWPORT && renderer.getCurrentViewport) viewH = renderer.getCurrentViewport(VIEWPORT).w / renderer.getPixelRatio() || viewH; };
      return r;
    }
    function vertex(r, i, p, prev, next, half, c, along, alpha, broken, minPx = 0) {
      const minHalf = minPx / 2;
      tan.subVectors(next, prev); wide.crossVectors(tan, view.subVectors(camera.position, p));
      // never thinner than minPx on screen, so a far trail can still be seen
      if (minHalf) half = Math.max(half, minHalf * view.length() * 2 / (camera.projectionMatrix.elements[5] * viewH));
      wide.normalize().multiplyScalar(half);
      for (let j = 0; j < 2; j++) {
        const q = i * 2 + j, s = j ? -1 : 1;
        r.pos[q * 3] = p.x + wide.x * s; r.pos[q * 3 + 1] = p.y + wide.y * s; r.pos[q * 3 + 2] = p.z + wide.z * s;
        r.color[q * 3] = c.r; r.color[q * 3 + 1] = c.g; r.color[q * 3 + 2] = c.b;
        r.data[q * 4] = j; r.data[q * 4 + 1] = along; r.data[q * 4 + 2] = alpha; r.data[q * 4 + 3] = broken;
      }
    }
    function finish(r, n) {
      for (const k of ['position', 'aData', 'aColor']) r.geo.attributes[k].needsUpdate = true;
      r.geo.setDrawRange(0, Math.max(0, (n - 1) * 6)); r.mesh.visible = n > 1;
    }
    function dispose() { for (const m of meshes.splice(0)) scene.remove(m); for (const o of owned.splice(0)) o.dispose(); }
    return { make: makeRibbon, vertex, finish, place, own, base, dispose, meshes };
  }
  Object.assign(fxRibbon, { hash, noise, smooth, VS_HEAD, FS_HEAD });
  STS.view.fxRibbon = fxRibbon;
})(typeof globalThis !== 'undefined' ? globalThis : window);
