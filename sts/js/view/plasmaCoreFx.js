/* The "plasmacore" travel effect: one glowing spheroid at the head. Same calls as createWake in wakeFx.js. */
(function (root) {
  'use strict';
  const STS = root.STS = root.STS || {};

  function createPlasmaCore(T, scene, camera) {
    const { VS_HEAD, FS_HEAD } = STS.view.fxRibbon, kit = STS.view.fxRibbon(T, scene, camera);
  const FRES_VS = VS_HEAD + `varying vec3 N, V; varying vec2 v;
void main() { v = uv; vec4 m = modelViewMatrix * vec4(position, 1.0); N = normalize(normalMatrix * normal); V = -m.xyz; gl_Position = projectionMatrix * m;
#include <logdepthbuf_vertex>
}`;
  const FS = FS_HEAD + `uniform vec3 color; uniform float power, strength, fade; varying vec3 N, V; varying vec2 v;
void main() {
#include <logdepthbuf_fragment>
  float f = abs(dot(normalize(N), normalize(V)));
  gl_FragColor = vec4(mix(color, vec3(1.0), pow(f, 0.7)), pow(f, power) * strength * fade);
}`;
    const X = new T.Vector3(1, 0, 0), fade = { value: 1 };
    let E = null, key = '', mesh = null;
    function clear() { if (mesh) mesh.visible = false; }
    function step(ctx) {
      fade.value = ctx.clock < E.delay ? 0 : E.opacity * ctx.headAlpha;
      mesh.visible = fade.value > 0;
      if (mesh.visible) {
        const K = ctx.path.unit * E.scale;
        mesh.position.copy(ctx.core).addScaledVector(ctx.dir, E.offset * ctx.path.unit + E.ahead * K);
        mesh.quaternion.setFromUnitVectors(X, ctx.dir); mesh.scale.set(E.stretch * K, K, K);
      }
      return !ctx.live && !(ctx.headAlpha > 0);
    }
    return Object.freeze({
      start(effect) {
        E = effect;
        const k = JSON.stringify(effect);
        if (k !== key) {
          key = k; kit.dispose();
          mesh = kit.place(new T.Mesh(kit.own(new T.SphereGeometry(E.radius, 32, 24)), kit.own(new T.ShaderMaterial(kit.base({ vertexShader: FRES_VS, fragmentShader: FS, side: T.DoubleSide,
            uniforms: { color: { value: new T.Color(E.color) }, power: { value: E.power }, strength: { value: E.strength }, fade } })))));
        }
        clear();
      },
      life: () => 0, step, clear,
      dispose() { kit.dispose(); mesh = null; key = ''; }
    });
  }
  STS.view.createPlasmaCore = createPlasmaCore;
})(typeof globalThis !== 'undefined' ? globalThis : window);
