/* The "bowwave" travel effect: one glowing dome carried ahead of the shot. Same calls as createWake in wakeFx.js. */
(function (root) {
  'use strict';
  const STS = root.STS = root.STS || {};

  function createBowWave(T, scene, camera) {
    const { VS_HEAD, FS_HEAD } = STS.view.fxRibbon, kit = STS.view.fxRibbon(T, scene, camera);
    const VS = VS_HEAD + `varying vec3 N, V; varying vec2 v;
void main() { v = uv; vec4 m = modelViewMatrix * vec4(position, 1.0); N = normalize(normalMatrix * normal); V = -m.xyz; gl_Position = projectionMatrix * m;
#include <logdepthbuf_vertex>
}`;
    const FS = FS_HEAD + `uniform vec3 color; uniform float strength, fade; varying vec3 N, V; varying vec2 v;
void main() {
#include <logdepthbuf_fragment>
  float f = abs(dot(normalize(N), normalize(V)));
  gl_FragColor = vec4(color, pow(1.0 - f, 1.6) * strength * fade * smoothstep(0.0, 0.45, v.y));
}`;
    const X = new T.Vector3(1, 0, 0), fade = { value: 1 };
    let E = null, key = '', group = null, mesh = null;
    function clear() { if (group) group.visible = false; }
    function step(ctx) {
      const t = ctx.clock - E.delay;
      fade.value = t < 0 ? 0 : E.opacity * ctx.headAlpha;
      group.visible = fade.value > 0;
      if (group.visible) {
        group.position.copy(ctx.core).addScaledVector(ctx.dir, E.offset * ctx.path.unit);
        group.quaternion.setFromUnitVectors(X, ctx.dir); group.scale.setScalar(ctx.path.unit * E.scale);
        mesh.position.x = E.ahead - E.radius + E.pulse * Math.sin(t * E.swayRate + E.phase);
      }
      return !ctx.live && !(ctx.headAlpha > 0);
    }
    return Object.freeze({
      start(effect) {
        E = effect;
        const k = JSON.stringify(effect);
        if (k !== key) {
          key = k; kit.dispose();
          const g = kit.own(new T.SphereGeometry(E.radius, 48, 24, 0, Math.PI * 2, 0, 0.85)); g.rotateZ(-Math.PI / 2);
          mesh = new T.Mesh(g, kit.own(new T.ShaderMaterial(kit.base({ vertexShader: VS, fragmentShader: FS, side: T.DoubleSide,
            uniforms: { color: { value: new T.Color(E.color) }, strength: { value: E.strength }, fade } }))));
          mesh.frustumCulled = false; mesh.renderOrder = 20;
          group = kit.place(new T.Group()); group.add(mesh);
        }
        clear();
      },
      life: () => 0, step, clear,
      dispose() { kit.dispose(); group = mesh = null; key = ''; }
    });
  }
  STS.view.createBowWave = createBowWave;
})(typeof globalThis !== 'undefined' ? globalThis : window);
