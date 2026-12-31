/* The "comet" travel effect: a neon energy bolt made only of 3D geometry and volume shaders (no sprites, no flat pictures).
   +X of the group is the flight direction, its origin the head.
   STS.view.createComet(T, scene, camera) -> { start(E), step(o, time), hide(), dispose() } */
(function (root) {
  'use strict';
  const STS = root.STS = root.STS || {};
  STS.view = STS.view || {};
  const TAU = Math.PI * 2;
  const seeded = s => () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

  const HEAD = '#include <common>\n#include <logdepthbuf_pars_vertex>\nvarying vec3 vN, vV, vP; varying float vU;\n';
  const END = 'vec4 mv = modelViewMatrix * vec4(p, 1.0); vN = normalize(normalMatrix * n); vV = -mv.xyz; vP = p; gl_Position = projectionMatrix * mv;\n#include <logdepthbuf_vertex>\n}';
  const SOLID_VS = HEAD + 'void main() { vec3 p = position, n = normal; vU = 1.0;\n' + END;
  // a tube bent on the GPU into a wave that winds around the flight axis, pinched at the head
  const TUBE_VS = HEAD + `uniform float uTime, uLen, uAmp, uOff, uCyc, uRad;
vec3 path(float u) {
  float env = sin(3.14159 * min(1.0, u * 0.85 + 0.12)), a = u * uCyc * 6.2832 - uTime * 15.0 + uOff, r = uAmp * env * (0.7 + 0.3 * sin(a * 2.3));
  return vec3(-uLen * (1.0 - u), r * sin(a), r * cos(a * 0.8 + uOff));
}
void main() {
  float u = position.y + 0.5; vec3 c = path(u), t = normalize(path(u + 0.01) - c);
  vec3 s = normalize(cross(t, vec3(0.0, 0.0, 1.0))), q = cross(t, s), n = s * position.x + q * position.z, p = c + n * uRad * (0.08 + 0.92 * u); vU = u;
` + END;
  const FS = body => `#include <logdepthbuf_pars_fragment>
uniform float uA, uTime, uPow; uniform vec3 uColor; varying vec3 vN, vV, vP; varying float vU; uniform vec3 uHot;
float h(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float noise(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h(i), h(i + vec3(1,0,0)), f.x), mix(h(i + vec3(0,1,0)), h(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h(i + vec3(0,0,1)), h(i + vec3(1,0,1)), f.x), mix(h(i + vec3(0,1,1)), h(i + vec3(1,1,1)), f.x), f.y), f.z); }
void main() {
#include <logdepthbuf_fragment>
  float facing = abs(dot(normalize(vN), normalize(vV)));
` + body + '\n}';
  // soft volume: dense where looked through the middle; along a stream it heats to white at the head and carries pulses
  const GLOW_FS = FS(`float pulse = 0.68 + 0.32 * sin(vU * 14.0 + uTime * 22.0);
  gl_FragColor = vec4(mix(uColor, vec3(1.0), 0.65 * pow(vU, 6.0)), pow(facing, uPow) * uA * smoothstep(0.0, 0.7, vU) * (vU < 0.999 ? pulse : 1.0));`);
  // plume: a teardrop shell around the flight axis, its surface stirred by noise that streams backwards
  const PLUME_VS = HEAD + `uniform float uTime, uLen, uRad;
void main() {
  float u = position.y + 0.5; vec2 d = normalize(position.xz + vec2(1e-5));
  float w = sin(u * 17.0 + uTime * 24.0 + d.x * 3.0) * 0.14 + sin(u * 31.0 + uTime * 38.0 + d.y * 4.0) * 0.08;
  float r = uRad * pow(u, 1.2) * sqrt(max(0.0, 1.0 - pow(u, 8.0))) * (1.0 + w * (1.0 - u) * 2.5);
  vec3 p = vec3(0.6 - uLen * (1.0 - u), r * d.x, r * d.y), n = vec3(0.0, d.x, d.y); vU = u;
` + END;
  const PLUME_FS = FS(`float f = noise(vec3(vP.x * 0.7 + uTime * 17.0, vP.y * 4.0, vP.z * 4.0)) * 0.65 + noise(vec3(vP.x * 1.8 + uTime * 28.0, vP.y * 9.0, vP.z * 9.0)) * 0.35;
  float thread = smoothstep(0.35, 0.8, f);
  vec3 c = mix(uColor, uHot, smoothstep(0.35, 0.95, vU + thread * 0.2));
  gl_FragColor = vec4(c, pow(facing, uPow) * (0.25 + 1.1 * thread) * smoothstep(0.0, 0.65, vU) * uA);`);
  // lightning dies out towards the tail
  const BOLT_FS = FS('gl_FragColor = vec4(uColor, uA * vU);');

  // corona: a thin dome, brightest where seen edge-on, with waves running from its tip to its rim (uPow = the rim angle's cosine)
  const DOME_FS = FS(`float x = normalize(vP).x, edge = smoothstep(uPow, uPow + 0.45, x);
  float flow = noise(normalize(vP) * 4.0 + vec3(uTime * 7.0, uTime * 9.0, 0.0));
  float rim = pow(1.0 - facing, 2.5);
  gl_FragColor = vec4(mix(uColor, vec3(1.0), rim * 0.45), (0.025 + 0.75 * rim + 0.09 * flow + 0.2 * pow(0.5 + 0.5 * sin(x * 16.0 + uTime * 18.0), 3.0)) * edge * uA);`);

  const MIST_VS = '#include <common>\n#include <logdepthbuf_pars_vertex>\nvarying vec3 vP;\nvoid main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);\n#include <logdepthbuf_vertex>\n}';
  // ray-marched cloud in a unit box
  const MIST_FS = `#include <logdepthbuf_pars_fragment>
uniform float uA, uTime, uDense; uniform vec3 uColor, uCam; varying vec3 vP;
float h(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float noise(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h(i), h(i + vec3(1,0,0)), f.x), mix(h(i + vec3(0,1,0)), h(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h(i + vec3(0,0,1)), h(i + vec3(1,0,1)), f.x), mix(h(i + vec3(0,1,1)), h(i + vec3(1,1,1)), f.x), f.y), f.z); }
void main() {
#include <logdepthbuf_fragment>
  vec3 d = normalize(vP - uCam), t0 = (-0.5 - uCam) / d, t1 = (0.5 - uCam) / d, lo = min(t0, t1), hi = max(t0, t1);
  float a = max(max(lo.x, lo.y), max(lo.z, 0.0)), b = min(hi.x, min(hi.y, hi.z)), step = max(0.0, b - a) / 24.0, sum = 0.0;
  for (int i = 0; i < 24; i++) {
    vec3 p = uCam + d * (a + step * (float(i) + 0.5));
    float fall = max(0.0, 1.0 - 4.0 * dot(p, p)), n = noise(p * vec3(14.0, 5.0, 5.0) + vec3(uTime * 2.0, 0.0, 0.0));
    sum += fall * smoothstep(0.3, 0.9, n) * step;
  }
  gl_FragColor = vec4(uColor, min(0.8, sum * uDense) * uA);
}`;

  // An arc is a tube whose path is noise over (distance, time): straight between kinks, eased in time, so it only ever morphs.
  // It takes a new direction each cycle, and only while it is invisible.
  const ARC_VS = HEAD + `uniform float uTime, uRad, uX0, uX1, uReach, uAng, uOff, uPeriod, uSpeed, uFork, uLen;
float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453) - 0.5; }
float n2(float x, float t) { float i = floor(x), f = fract(x), j = floor(t), g = fract(t); g = g * g * (3.0 - 2.0 * g);
  return mix(mix(h2(vec2(i, j)), h2(vec2(i + 1.0, j)), f), mix(h2(vec2(i, j + 1.0)), h2(vec2(i + 1.0, j + 1.0)), f), g); }
vec3 path(float u, float k) {
  float env = mix(sin(3.14159 * u), u, uFork), a = uAng + k * 2.4, t = uTime * uSpeed, q = uOff * 17.0 + k * 5.0, x = u * 5.0 + q + uTime * 11.0;
  float jag = mix(sin(3.14159 * u), min(1.0, u * 3.0), uFork);
  vec2 r = vec2(sin(a), cos(a)) * uReach * env + jag * (1.1 * vec2(n2(x, t), n2(x + 31.0, t)) + 0.45 * vec2(n2(x * 2.6, t * 1.7), n2(x * 2.6 + 47.0, t * 1.7)));
  return vec3(mix(uX0, uX1, u), r);
}
void main() {
  float u = position.y + 0.5, ph = uTime / uPeriod + uOff, k = floor(ph);
  vec3 c = path(u, k), t = normalize(path(min(1.0, u + 0.012), k) - path(max(0.0, u - 0.012), k));
  vec3 s = normalize(cross(t, vec3(0.0, 0.0, 1.0))), q = cross(t, s), n = s * position.x + q * position.z;
  vec3 p = c + n * uRad * mix(0.3 + 0.7 * sin(3.14159 * u), 0.15 + 0.85 * (1.0 - u), uFork);
  vU = smoothstep(0.0, 0.6, sin(3.14159 * fract(ph))) * smoothstep(-uLen, -uLen * 0.25, c.x);
` + END;

  function createComet(T, scene, camera) {
    const group = new T.Group(), tail = new T.Group(), time = { value: 0 }, alpha = [], owned = [], X = new T.Vector3(1, 0, 0), from = new T.Vector3(), roll = new T.Quaternion(), dummy = new T.Object3D();
    group.visible = false; scene.add(group);
    let E = null, key = '', dome = [], head = null, sparks = null, seeds = [], mist = null, fresh = true;
    const keep = x => { owned.push(x); return x; };
    function material(color, strength, vs, fs, extra, side) {
      const uA = { value: 0 }; alpha.push({ uA, strength });
      return keep(new T.ShaderMaterial({ vertexShader: vs, fragmentShader: fs, transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: side === undefined ? T.FrontSide : side,
        uniforms: Object.assign({ uA, uTime: time, uColor: { value: new T.Color(color) }, uHot: { value: new T.Color('#ffffff') }, uPow: { value: 1 } }, extra) }));
    }
    function add(parent, geo, mat) { const m = new T.Mesh(geo, mat); m.renderOrder = 20; m.frustumCulled = false; parent.add(m); return m; }
    function empty() {
      for (const o of owned.splice(0)) o.dispose();
      for (const c of [...group.children, ...tail.children]) if (c !== tail) c.parent.remove(c);
      alpha.length = 0; dome = []; seeds = []; sparks = mist = null;
    }
    function build() {
      const rnd = seeded(11 + E.seed), sphere = keep(new T.SphereGeometry(1, 32, 20));
      group.add(tail); head = new T.Group(); group.add(head);
      // head: a white-hot core inside nested soft volumes
      for (const [sx, sr, x, color, strength, pow] of [[0.9, 0.48, 0, '#ffffff', 1, 0.6], [1.7, 0.85, -0.3, E.headColor, 1, 1.6], [2.7, 1.7, -0.5, E.headColor, 0.6, 2.8]]) {
        const m = material(color, strength, SOLID_VS, GLOW_FS); m.uniforms.uPow.value = pow;
        const s = add(head, sphere, m); s.scale.set(sx, sr, sr); s.position.x = x;
      }
      const shell = keep(new T.CylinderGeometry(1, 1, 1, 40, 64, true));
      for (const [len, r, color, hot, strength, pow] of [[0.55, 0.42, E.headColor, '#ffffff', 0.35 + 0.6 * E.beam, 0.8], [0.8, 0.85, E.color, E.headColor, 0.55, 1.4], [1, 1.35, E.color, E.color, 0.2, 2.2]]) {
        const m = material(color, strength, PLUME_VS, PLUME_FS, { uLen: { value: E.length * len }, uRad: { value: r } }, T.DoubleSide);
        m.uniforms.uHot.value.set(hot); m.uniforms.uPow.value = pow; add(tail, shell, m);
      }
      const tube = keep(new T.CylinderGeometry(1, 1, 1, 6, 72, true));
      for (let i = 0; i < E.streams; i++) {
        const shape = { uLen: { value: E.length * (0.6 + rnd() * 0.4) }, uAmp: { value: E.wave * (0.5 + rnd() * 0.7) }, uOff: { value: i * TAU / E.streams + rnd() }, uCyc: { value: 1 + rnd() * 1.4 } };
        const r = 0.035 + rnd() * 0.035;
        for (const [wide, color, strength, pow] of [[1, E.color, 0.9, 0.3], [3.8, E.color, 0.25, 2]]) {
          const m = material(color, strength, TUBE_VS, GLOW_FS, Object.assign({ uRad: { value: r * wide } }, shape)); m.uniforms.uPow.value = pow;
          add(tail, tube, m);
        }
      }
      const arc = keep(new T.CylinderGeometry(1, 1, 1, 5, 72, true));
      for (let i = 0; i < E.forks + E.bolts; i++) {
        const fork = i < E.forks, x0 = fork ? -1 - rnd() * 5 : -E.length * (0.2 + rnd() * 0.55);
        const shape = { uX0: { value: x0 }, uX1: { value: fork ? x0 - 1.5 - rnd() * 2 : Math.min(-0.4, x0 + 3 + rnd() * 5) }, uReach: { value: fork ? 1.2 + rnd() * 1.4 : 0.5 + rnd() },
          uAng: { value: rnd() * TAU }, uOff: { value: rnd() }, uPeriod: { value: 0.35 + rnd() * 0.35 }, uSpeed: { value: E.rate * 0.4 }, uFork: { value: fork ? 1 : 0 }, uLen: { value: E.length } };
        for (const [wide, color, strength] of [[0.024, E.boltColor, 0.85], [0.11, E.color, 0.22]])
          add(tail, arc, material(color, strength, ARC_VS, BOLT_FS, Object.assign({ uRad: { value: wide } }, shape), T.DoubleSide));
      }
      // corona: two nested domes ahead of the tip
      for (const [radius, rim, strength] of [[2.5, 0.3, 1], [2.05, 0.5, 0.45]]) {
        const geo = keep(new T.SphereGeometry(radius, 48, 32, 0, TAU, 0, Math.acos(rim))); geo.rotateZ(-Math.PI / 2);
        const m = material(E.color, strength * E.corona, SOLID_VS, DOME_FS, null, T.DoubleSide); m.uniforms.uPow.value = rim;
        dome.push(add(group, geo, m));
      }
      if (E.sparks) {
        const uA = { value: 0 }, m = keep(new T.MeshBasicMaterial({ color: new T.Color(E.headColor).lerp(new T.Color('#ffffff'), 0.55), transparent: true, blending: T.AdditiveBlending, depthWrite: false }));
        alpha.push({ uA, strength: 1, basic: m });
        sparks = new T.InstancedMesh(keep(new T.OctahedronGeometry(1, 0)), m, E.sparks); sparks.frustumCulled = false; sparks.renderOrder = 20; group.add(sparks);
        for (let i = 0; i < E.sparks; i++) seeds.push([rnd(), rnd() * TAU, rnd(), 0.03 + rnd() * 0.07]);
      }
      if (E.mist > 0) {
        const m = material(E.color, 1, MIST_VS, MIST_FS, { uCam: { value: new T.Vector3() }, uDense: { value: E.mist } }, T.BackSide);
        mist = add(tail, keep(new T.BoxGeometry(1, 1, 1)), m); mist.scale.set(E.length * 0.9, 4, 4); mist.position.x = -E.length * 0.65;
      }
    }
    function animate(t) {
      const burst = Math.exp(-t * 7);
      head.scale.setScalar(1 + 0.07 * Math.sin(t * 19) + burst * 1.4);
      dome.forEach((d, i) => { const beat = Math.sin(t * 2 - i * 2); d.scale.setScalar((0.35 + 0.65 * Math.min(1, t * 4)) * (1 + 0.012 * beat)); d.position.x = -1 - i * 0.1; d.rotation.x = t * (i ? -0.5 : 0.35); });
      for (let i = 0; i < seeds.length; i++) {
        const [start, ang, far, size] = seeds[i], u = (start + t * (1.2 + far * 0.9)) % 1, r = 0.4 + far * (0.8 + u * 1.8), a = ang + t * 0.6;
        dummy.position.set(1 - u * E.length * tail.scale.x, r * Math.sin(a), r * Math.cos(a));
        dummy.scale.setScalar(size * 1.4 * Math.sin(Math.PI * u)); dummy.updateMatrix(); sparks.setMatrixAt(i, dummy.matrix);
      }
      if (sparks) sparks.instanceMatrix.needsUpdate = true;
    }
    return Object.freeze({
      start(effect) {
        E = effect; fresh = true; group.visible = false;
        const k = JSON.stringify(effect);
        if (k !== key) { key = k; empty(); build(); }
      },
      step(o, clock) {
        const t = clock - (E ? E.delay : 0);
        if (!E || t < 0) return;
        if (fresh) { from.copy(o.core); fresh = false; }
        const k = o.k * E.scale;
        group.quaternion.setFromUnitVectors(X, o.dir).multiply(roll.setFromAxisAngle(X, t * E.spin));
        group.position.copy(o.core).addScaledVector(o.dir, E.offset * o.k);
        group.scale.setScalar(k);
        tail.scale.x = Math.min(1, 0.2 + from.distanceTo(o.core) / (E.length * k));      // the tail stretches out after the muzzle
        time.value = t; animate(t);
        for (const a of alpha) { const v = a.strength * E.opacity * o.alpha; if (a.basic) a.basic.opacity = v; else a.uA.value = v; }
        if (mist) { group.updateMatrixWorld(true); mist.worldToLocal(mist.material.uniforms.uCam.value.copy(camera.position)); }
        group.visible = true;
      },
      hide() { group.visible = false; },
      dispose() { empty(); key = ''; scene.remove(group); }
    });
  }
  STS.view.createComet = createComet;
})(typeof globalThis !== 'undefined' ? globalThis : window);
