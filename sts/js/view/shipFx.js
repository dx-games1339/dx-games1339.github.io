/* Ship identification effects, ported from docs/reference scaling_arena: identification rays, halos, engine glow and
   start effects, engine trails. The code between the markers is the arena's own; keep its numbers in step with the arena.
   Not ported: the arena's screen glare when looking along a trail. */
(function (root) {
  'use strict';
  const STS = root.STS;
  // The arena's "Camera" controls for rays and halos: [key, label, default, slider max, number box max, step]
  const rays = [['opMin', 'Opacity at 200 u and closer', 0.05, 1, 1, 0.01], ['opNear', 'Opacity at 500 u', 0.15, 1, 1, 0.01],
    ['opMid', 'Opacity at 1000 u', 0.25, 1, 1, 0.01], ['opFar', 'Opacity at 2000 u and farther', 0.6, 1, 1, 0.01],
    ['up', 'Height above the ship (u)', 330, 500, 2000, 5], ['width', 'Width (u)', 3, 10, 100, 0.1], ['minPx', 'Minimum width on screen (px)', 5, 12, 50, 0.5]];
  const halos = [['opacity', 'Overall halo opacity', 0.52, 1, 1, 0.05]];
  ['Corvette', 'Frigate', 'Cruiser', 'Battleship', 'Dreadnought'].forEach((name, i) => halos.push(
    ['inner' + i, name + ' inner halo (u)', i < 3 ? 20 : 25, 200, 200, 1], ['outer' + i, name + ' outer halo (u)', i < 3 ? 100 : 125, 600, 600, 1]));
  STS.view.fxControls = { rays, halos };
  function createShipFx(ctx) {
    const THREE = ctx.T, V3 = THREE.Vector3, scene = ctx.group, camera = ctx.camera;
    const { V1: LOGD_V1, V2: LOGD_V2, F1: LOGD_F1, F2: LOGD_F2 } = ctx.LOGD;
    const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), ships = [];
    const radialTex = stops => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      for (const [o, a] of stops) r.addColorStop(o, 'rgba(255,255,255,' + a + ')'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); };
    const soft = radialTex([[0, 1], [0.4, 0.45], [1, 0]]), unitBox = new THREE.BoxGeometry(1, 1, 1);
    const shipCenter = (s, out) => out.copy(s.group.position).setY(s.group.position.y + s.cy);
    let innerHeight = 1, simSpeed = 1, PX_ANGLE = 0;   // set each step
    // ---- arena code ----
function makeRibbon(cap) {
  const pos = new Float32Array(cap * 6), col = new Float32Array(cap * 6), alp = new Float32Array(cap * 2), acr = new Float32Array(cap * 2);
  for (let i = 0; i < cap; i++) { acr[2 * i] = 0; acr[2 * i + 1] = 1; }
  const idx = new Uint16Array((cap - 1) * 6);
  for (let i = 0; i < cap - 1; i++) idx.set([2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2], i * 6);
  const geo = new THREE.BufferGeometry();
  const attrs = { position: new THREE.BufferAttribute(pos, 3), aColor: new THREE.BufferAttribute(col, 3), aAlpha: new THREE.BufferAttribute(alp, 1) };
  for (const k in attrs) { attrs[k].setUsage(THREE.DynamicDrawUsage); geo.setAttribute(k, attrs[k]); }
  geo.setAttribute('aAcross', new THREE.BufferAttribute(acr, 1)); geo.setIndex(new THREE.BufferAttribute(idx, 1)); geo.setDrawRange(0, 0);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, extensions: { fragDepth: true },
    vertexShader: LOGD_V1 + `attribute vec3 aColor; attribute float aAlpha; attribute float aAcross; varying vec3 vC; varying float vA; varying float vX;
void main() { vC = aColor; vA = aAlpha; vX = aAcross; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
` + LOGD_V2 + '}',
    fragmentShader: LOGD_F1 + `varying vec3 vC; varying float vA; varying float vX;
void main() {
` + LOGD_F2 + 'float f = 1.0 - abs(vX * 2.0 - 1.0); f = f * f * (3.0 - 2.0 * f); gl_FragColor = vec4(vC, f * vA); }'
  });
  const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.renderOrder = 2; scene.add(mesh);
  return { mesh, geo, mat, attrs, pos, col, alp, cap };
}
function disposeRibbon(r) { scene.remove(r.mesh); r.geo.dispose(); r.mat.dispose(); }
const _ta = new V3(), _tb = new V3(), _tc2 = new V3();
// writes vertex i of ribbon r: centre p, tangent hint, half width w, colour c, alpha a
function ribVert(r, i, p, prev, next, w, c, a) {
  _ta.copy(next).sub(prev); if (_ta.lengthSq() < 1e-10) _ta.set(0, 0, 1);
  _tb.crossVectors(_ta, _tc2.copy(camera.position).sub(p)); if (_tb.lengthSq() < 1e-12) _tb.set(1, 0, 0);
  _tb.normalize().multiplyScalar(w);
  for (let j = 0; j < 2; j++) {
    const q = 2 * i + j, sg = j ? 1 : -1;
    r.pos[q * 3] = p.x + sg * _tb.x; r.pos[q * 3 + 1] = p.y + sg * _tb.y; r.pos[q * 3 + 2] = p.z + sg * _tb.z;
    r.col[q * 3] = c.r; r.col[q * 3 + 1] = c.g; r.col[q * 3 + 2] = c.b; r.alp[q] = a;
  }
}
function ribFinish(r, n) { for (const q in r.attrs) r.attrs[q].needsUpdate = true; r.geo.setDrawRange(0, Math.max(0, (n - 1) * 6)); }
const IDR = { on: 'off', opMin: 0.05, d0: 200, opNear: 0.15, opMid: 0.25, opFar: 0.6, d1: 500, d2: 1000, d3: 2000, width: 3, minPx: 5, up: 330, down: 25, fade: 1.5 }, IDR_DEF = Object.assign({}, IDR), IDR_CAP = 512;
const idRay = (() => {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0]), 3)); g.setIndex([0, 1, 2, 2, 1, 3]);
  const aP = new THREE.InstancedBufferAttribute(new Float32Array(IDR_CAP * 3), 3).setUsage(THREE.DynamicDrawUsage), aC = new THREE.InstancedBufferAttribute(new Float32Array(IDR_CAP * 3), 3).setUsage(THREE.DynamicDrawUsage), aE = new THREE.InstancedBufferAttribute(new Float32Array(IDR_CAP * 2), 2).setUsage(THREE.DynamicDrawUsage), aO = new THREE.InstancedBufferAttribute(new Float32Array(IDR_CAP * 2), 2).setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('iPos', aP); g.setAttribute('iCol', aC); g.setAttribute('iExt', aE); g.setAttribute('iOp', aO); g.instanceCount = 0;
  const mat = new THREE.ShaderMaterial({
    uniforms: { uUp: { value: IDR.up }, uTacUp: { value: IDR.up }, uDown: { value: IDR.down }, uW: { value: IDR.width }, uPx: { value: 0 }, uFade: { value: IDR.fade }, uFloor: { value: 0 } },
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, extensions: { fragDepth: true },
    vertexShader: LOGD_V1 + `attribute vec3 iPos; attribute vec3 iCol; attribute vec2 iExt; attribute vec2 iOp; uniform float uUp, uTacUp, uDown, uW, uPx, uFloor; varying float vUp, vFloor; varying vec3 vCol; varying float vY, vX, vOp; varying vec2 vExt;
void main() {
  vUp = mix(uUp, uTacUp, iOp.y); vFloor = uFloor * iOp.y;                  // iOp.y: 1 = the Tactical info ray
  float y = mix(-uDown, vUp, position.y);                                   // position.y 0..1 -> from the lower end to the upper end
  vec3 r = vec3(viewMatrix[0][0], 0.0, viewMatrix[2][0]); r /= max(length(r), 1e-4);   // the camera's right axis, flattened onto the ground: the quad turns about the vertical axis
  float w = max(uW, uPx * distance(cameraPosition, iPos));                     // world width, but never thinner than the pixel minimum
  // game changes, for whole-map views: beyond 3000 u the ray keeps the screen length it has there, and looking
  // down from above 60 degrees it leans towards screen-up (a vertical ray seen end-on has no length)
  vec3 up = vec3(viewMatrix[0][1], 0.0, viewMatrix[2][1]);                      // length = sin(camera tilt)
  float lean = smoothstep(0.87, 0.99, length(up));
  vec3 axis = normalize(mix(vec3(0.0, 1.0, 0.0), up / max(length(up), 1e-4), lean));
  vec3 wp = iPos + axis * y * max(1.0, distance(cameraPosition, iPos) / 3000.0) + r * position.x * 0.5 * w;
  vCol = iCol; vY = y; vX = position.x; vExt = iExt; vOp = iOp.x;
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
` + LOGD_V2 + '}',
    fragmentShader: LOGD_F1 + `uniform float uDown, uFade; varying float vUp, vFloor; varying vec3 vCol; varying float vY, vX, vOp; varying vec2 vExt;
void main() {
` + LOGD_F2 + `  float ext = vY >= 0.0 ? vExt.y : vExt.x, len = vY >= 0.0 ? vUp : uDown;        // hull extent on this side of the centre, ray length on this side
  float t = clamp((abs(vY) - ext) / max(len - ext, 1.0), 0.0, 1.0);             // 0 along the hull, 1 at the end of the ray
  float a = mix(vY >= 0.0 ? vFloor : 0.0, 1.0, pow(1.0 - t, uFade)) * (1.0 - vX * vX) * vOp;   // fades out along the ray and towards its soft side edges
  if (a < 0.002) discard;
  gl_FragColor = vec4(vCol, a);
}` });
  const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.visible = false; mesh.renderOrder = 3; scene.add(mesh);
  return { mesh, mat, g, aP, aC, aE, aO };
})();
const _idc = new V3();
function idOpacity(d) {                     // camera distance -> opacity: linear between the key points, constant before the first and after the last
  const A = IDR, P = [[A.d0, A.opMin], [A.d1, A.opNear], [A.d2, A.opMid], [A.d3, A.opFar]];
  if (d <= P[0][0]) return clamp(P[0][1], 0, 1);
  for (let i = 1; i < P.length; i++) if (d <= P[i][0]) return clamp(P[i - 1][1] + (P[i][1] - P[i - 1][1]) * (d - P[i - 1][0]) / Math.max(1e-3, P[i][0] - P[i - 1][0]), 0, 1);
  return clamp(P[P.length - 1][1], 0, 1);
}
function updateIdRays(tactical, selectedId) {      // a craft with Tactical info gets that ray in place of the identification ray
  const R = idRay, T = STS.view.fxMath.TACTICAL_RAY; let n = 0;
  for (const s of ships) {
    if (s.destroyed || s.removed || !s.group.visible || n >= IDR_CAP) continue;
    const tac = STS.effectShown(tactical, s.d.id, selectedId);
    if (!tac && !STS.effectShown(IDR.on, s.d.id, selectedId)) continue;
    if (s.idColS !== s.col) { s.idColS = s.col; s.idCol = new THREE.Color(s.col); }
    R.aP.setXYZ(n, s.group.position.x, s.group.position.y + s.cy, s.group.position.z); R.aC.setXYZ(n, s.idCol.r, s.idCol.g, s.idCol.b); R.aE.setXY(n, s.idDn, s.idUp); R.aO.setXY(n, Math.max(tac ? T.minOpacity : 0, idOpacity(camera.position.distanceTo(_idc.set(s.group.position.x, s.group.position.y + s.cy, s.group.position.z)))), tac ? 1 : 0); n++;
  }
  R.mesh.visible = n > 0; R.g.instanceCount = n; if (!n) return;
  R.aP.needsUpdate = R.aC.needsUpdate = R.aE.needsUpdate = R.aO.needsUpdate = true;
  const u = R.mat.uniforms; u.uUp.value = IDR.up; u.uTacUp.value = T.up; u.uFloor.value = T.tipAlpha; u.uDown.value = IDR.down; u.uW.value = Math.max(0, IDR.width); u.uPx.value = Math.max(0, IDR.minPx) * PX_ANGLE; u.uFade.value = Math.max(1, IDR.fade);
}

// ═════════════ SHIP HALOS: two round glows per craft (same soft sprite as the projectile halos): white inner, craft-coloured outer ═════════════
// Sizes are diameters (u) per size class. Scale follows the camera distance to the craft: minScale at dMin and closer, 1 at dFull and beyond, linear between.
const HALO = { on: 'all', opacity: 0.52, inner: [20, 20, 20, 25, 25], outer: [100, 100, 100, 125, 125], innerOp: 0.7, outerOp: 0.45, dMin: 200, dFull: 750, minScale: 0.2 };
const HALO_DEF = { opacity: HALO.opacity, inner: HALO.inner.slice(), outer: HALO.outer.slice() };
const haloScale = d => HALO.minScale + (1 - HALO.minScale) * clamp((d - HALO.dMin) / (HALO.dFull - HALO.dMin), 0, 1);
function makeShipHalos(s) {
  const mk = (color, opacity, order) => {
    const h = new THREE.Sprite(new THREE.SpriteMaterial({ map: soft, color, opacity, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    h.position.set(0, s.cy, 0); h.renderOrder = order; h.visible = false; s.group.add(h); return h;
  };
  s.haloOut = mk(s.col, HALO.outerOp, 4); s.haloIn = mk('#ffffff', HALO.innerOp, 4.1);
}
const _haloPos = new V3();
function updateShipHalos(selectedId) {
  for (const s of ships) {
    const show = STS.effectShown(HALO.on, s.d.id, selectedId) && !s.destroyed && !s.removed;
    s.haloIn.visible = show && HALO.inner[s.cls] > 0; s.haloOut.visible = show && HALO.outer[s.cls] > 0;
    if (!show) continue;
    const k = haloScale(camera.position.distanceTo(shipCenter(s, _haloPos)));
    s.haloIn.scale.setScalar(Math.max(1e-3, HALO.inner[s.cls] * k)); s.haloOut.scale.setScalar(Math.max(1e-3, HALO.outer[s.cls] * k));
    s.haloOut.material.color.set(s.col);
    s.haloIn.material.opacity = HALO.innerOp * HALO.opacity; s.haloOut.material.opacity = HALO.outerOp * HALO.opacity;
  }
}
const ENGINE = {
  coreMatch: false, coreColor: '#ffffff', coreBright: 3, coreSize: 0.7, coreThick: 4, coreGap: 0.1,
  haloMatch: true, haloColor: '#b8e6ff', haloBright: 0.4, haloSize: 6,
  farMatch: true, farColor: '#71b7f9', farBright: 0.6, farSize: 15, farPx: 30,
  flickOn: true, flickRange: 7, flickGlow: 0.4, flickCore: 0.05,
  ignOn: true, flashMatch: true, flashColor: '#dbf9ff', flashBright: 0.6, flashSize: 1, flashPx: 1, flashMs: 50,
  pulseMatch: true, pulseColor: '#6fd0ff', pulseBright: 0.2, pulseSize: 17, pulsePx: 60, pulseMs: 1500
};
const pulseTex = radialTex([[0, 0], [0.68, 0], [0.82, 0.3], [0.9, 1], [1, 0]]);
const _eRef = {}, _eShip = {}, _eCol = new THREE.Color(), _eP = new V3();
function engTint(s, k, mat) {                       // colour and brightness of one effect (brightness above 1 over-drives the colour)
  const c = mat.color.set(ENGINE[k + 'Color']), b = ENGINE[k + 'Bright'];
  if (ENGINE[k + 'Match']) { c.getHSL(_eRef); _eCol.set(s.trailCol).getHSL(_eShip); c.setHSL(_eShip.h, Math.min(_eShip.s, _eRef.s), _eRef.l); }
  c.multiplyScalar(Math.max(1, b)); return Math.min(1, b);
}
function makeEngineFx(s, rearZ) {
  const spr = map => new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  const core = new THREE.Mesh(unitBox, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
  const F = s.eng = { rearZ, core, halo: spr(soft), far: spr(soft), flash: spr(soft), pulse: spr(pulseTex), t: 0, moving: false, idle: 0, age: 1e9 };
  F.halo.material.color.set('#b8e6ff'); s.glow = F.halo;          // s.glow also lights the gas clouds
  F.flash.visible = F.pulse.visible = false;
  s.group.add(core, F.halo, F.far, F.flash); scene.add(F.pulse);   // the pulse stays where the ship started
}
function stepEngineFx(dt) {
  const pxK = 2 * Math.tan(camera.fov * Math.PI / 360) / innerHeight, rdt = dt > 0 ? dt / simSpeed : 0;   // real seconds, frozen while paused
  for (const s of ships) {
    const F = s.eng, W = s.engW, L = s.destroyed ? 0 : s.engLevel;
    F.t += rdt;
    let ignite = false;
    if (dt > 0) {
      const moving = Math.hypot(s.vx, s.vz) > 0 && L > 0.003;
      ignite = moving && !F.moving && F.idle > 0.3;
      F.idle = moving ? 0 : F.idle + rdt; F.moving = moving;
    }
    F.age = ignite ? 0 : F.age + rdt;

    // flicker: dark → bright → dark once per flickRange seconds; the set values are the bright peak
    const dark = ENGINE.flickOn ? 0.5 + 0.5 * Math.cos(2 * Math.PI * F.t / ENGINE.flickRange + s.phase) : 0;
    const glowK = 1 - ENGINE.flickGlow * dark, coreK = 1 - ENGINE.flickCore * dark;
    const z = F.rearZ - ENGINE.coreGap * W;
    const dist = camera.position.distanceTo(_eP.set(s.engLocal.x, s.engLocal.y, z).applyQuaternion(s.group.quaternion).add(s.group.position));
    const px = pxK * dist;

    const side = Math.max(1e-3, W * ENGINE.coreSize * coreK), depth = Math.max(1e-3, ENGINE.coreThick * px);
    F.core.scale.set(side, side, depth); F.core.position.set(s.engLocal.x, s.engLocal.y, z - depth / 2);
    F.core.material.opacity = engTint(s, 'core', F.core.material) * L;

    const place = (o, size) => { o.position.set(s.engLocal.x, s.engLocal.y, z - depth); o.scale.setScalar(Math.max(1e-3, size)); };
    place(F.halo, W * ENGINE.haloSize); F.halo.material.opacity = engTint(s, 'halo', F.halo.material) * L * glowK;
    place(F.far, Math.max(W * ENGINE.farSize, ENGINE.farPx * px)); F.far.material.opacity = engTint(s, 'far', F.far.material) * L * glowK;
    F.core.visible = F.halo.visible = F.far.visible = L > 0.003;

    const ms = F.age * 1000, on = ENGINE.ignOn && L > 0.003;
    F.flash.visible = on && ms < ENGINE.flashMs;
    if (F.flash.visible) {
      place(F.flash, Math.max(W * ENGINE.flashSize, ENGINE.flashPx * px));
      F.flash.material.opacity = engTint(s, 'flash', F.flash.material) * (1 - ms / ENGINE.flashMs);
    }
    if (ignite) F.pulse.position.set(s.engLocal.x, s.engLocal.y, z).applyQuaternion(s.group.quaternion).add(s.group.position);
    const q = ms / ENGINE.pulseMs;
    F.pulse.visible = on && q < 1 && s.group.visible;
    if (F.pulse.visible) {
      const full = Math.max(W * ENGINE.pulseSize, ENGINE.pulsePx * pxK * camera.position.distanceTo(F.pulse.position));
      F.pulse.scale.setScalar(Math.max(1e-3, full * (1 - (1 - q) * (1 - q))));      // fast at first, then easing out
      F.pulse.material.opacity = engTint(s, 'pulse', F.pulse.material) * (1 - q);
    }
  }
}

// ═════════════ ENGINE TRAILS ═════════════
const trailCfg = {"matchShip": true, "on": true, "life": 60, "fadeTime": 30, "bright": 1, "width": 3, "opacity": 1, "tail": 3, "minPx": 8, "color": "#66ccff", "tipOpacity": 0.3, "colorLoss": 0.25,
  "startOn": true, "startColor": "#9fe4ff", "startBright": 1.4, "startSize": 7, "startPx": 40, "startMs": 1550};
const TRAIL_HEAD = 0.45;       // trail starts this many engine widths behind the thruster
const _tcol = new THREE.Color(), _tgrey = new THREE.Color(), _tpt = new THREE.Color();
// Trail start flash: when a standing ship starts to move, a glow stays where the trail began and the trail is briefly wider and brighter.
function stepTrailStart(dt) {
  const pxK = 2 * Math.tan(camera.fov * Math.PI / 360) / innerHeight, rdt = dt > 0 ? dt / simSpeed : 0;   // real seconds, frozen while paused
  for (const s of ships) {
    const F = s.trailFx;
    if (dt > 0) {
      const moving = Math.hypot(s.vx, s.vz) > 0 && !s.destroyed && s.engLevel > 0.003;
      if (moving && !F.moving && F.idle > 0.3) { F.age = 0; F.mark.position.copy(s.engLocal).setZ(s.engLocal.z - s.engW * TRAIL_HEAD).applyQuaternion(s.group.quaternion).add(s.group.position); }
      F.idle = moving ? 0 : F.idle + rdt; F.moving = moving;
    }
    const ms = F.age * 1000; F.age += rdt;
    const q = trailCfg.startOn && trailCfg.on && ms < trailCfg.startMs ? 1 - ms / trailCfg.startMs : 0;
    F.boost = q * trailCfg.startBright;
    const m = F.mark; m.visible = F.boost > 0.003 && !s.destroyed && s.group.visible;
    if (!m.visible) continue;
    m.material.color.set(trailCfg.matchShip ? s.trailCol : trailCfg.startColor).multiplyScalar(Math.max(1, trailCfg.startBright)); m.material.opacity = Math.min(1, F.boost);
    m.scale.setScalar(Math.max(s.engW * trailCfg.startSize, trailCfg.startPx * pxK * camera.position.distanceTo(m.position)));
  }
}
// The ribbon is built from the recorded path in four steps:
//  1. the control points are the recorded points (a smoothed copy of the thruster position, so the hull's swing does not kink the path), plus the live
//     nozzle and the live smoothed head. A centripetal Catmull-Rom spline runs through them. The vertices belong to the recorded data (not to the
//     current trail length), so nothing crawls from frame to frame;
//  2. the trail leaves the nozzle along the hull/velocity direction via a phantom control point, so there is no straight stub that meets the curve at an angle;
//  3. the half-width is capped by the local radius of curvature, with a Lipschitz envelope so it tapers smoothly into a tight turn instead of folding over
//     (this replaces the old "snap to the previous vertex" clamp, which produced a fan of slivers);
//  4. the strip is oriented in the ground plane (ships move in XZ, so it is stable) and blends to camera-facing only when the camera gets low,
//     falling back to the plane orientation whenever the trail points along the view axis (where cross(tangent, view) is ill-conditioned).
const TR_N = 2000, trX = new Float64Array(TR_N), trY = new Float64Array(TR_N), trZ = new Float64Array(TR_N), trT = new Float64Array(TR_N), trD = new Float64Array(TR_N), trCap = new Float64Array(TR_N);
const TR_C = TR_N + 8, trCX = new Float64Array(TR_C), trCY = new Float64Array(TR_C), trCZ = new Float64Array(TR_C), trCT = new Float64Array(TR_C);
let trCnt = 0;                                      // real control points live at indices 1..trCnt; 0 and trCnt+1 are phantom end points
const TR_SLOPE = 0.5, TR_RADIUS_K = 0.65, TR_MIN_W = 0.12;
const _blF = new V3();
const TR_SMOOTH_W = 3.0;                           // smoothing radius of the centreline, in ribbon half-widths (bigger = rounder corners)
const trSX = new Float64Array(TR_N), trSY = new Float64Array(TR_N), trSZ = new Float64Array(TR_N), trST = new Float64Array(TR_N), trSW = new Float64Array(TR_N);
const trSX2 = new Float64Array(TR_N), trSY2 = new Float64Array(TR_N), trSZ2 = new Float64Array(TR_N);
const _trP = new V3(), _trD = new V3(), _trS = new V3(), _trV = new V3(), _trC = new V3(), _trPrev = new V3(0, 0, 1), _trSide = new V3(1, 0, 0);
const trH3 = (x, y, z) => Math.sqrt(x * x + y * y + z * z);
const trSmooth = x => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
const trBaseW = s => 0.4 * s.engW * 1.6 * trailCfg.width * Math.sqrt(s.trail);
function trAdd(x, y, z, t) {                         // appends a control point, skipping ones that coincide with the previous
  if (trCnt >= TR_N + 4) return;
  if (trCnt > 0) { const dx = x - trCX[trCnt], dy = y - trCY[trCnt], dz = z - trCZ[trCnt]; if (dx * dx + dy * dy + dz * dz < 1e-4) return; }
  trCnt++; trCX[trCnt] = x; trCY[trCnt] = y; trCZ[trCnt] = z; trCT[trCnt] = t;
}
function trAng(ax, ay, az, bx, by, bz) {             // angle between two vectors (0 if either is zero)
  const cx = ay * bz - az * by, cy = az * bx - ax * bz, cz = ax * by - ay * bx;
  return Math.atan2(Math.sqrt(cx * cx + cy * cy + cz * cz), ax * bx + ay * by + az * bz);
}
function trCR(p0, p1, p2, p3, t0, t1, t2, t3, t) {   // Barry-Goldman evaluation of one coordinate of a (centripetal) Catmull-Rom segment
  const a1 = ((t1 - t) * p0 + (t - t0) * p1) / (t1 - t0), a2 = ((t2 - t) * p1 + (t - t1) * p2) / (t2 - t1), a3 = ((t3 - t) * p2 + (t - t2) * p3) / (t3 - t2);
  const b1 = ((t2 - t) * a1 + (t - t0) * a2) / (t2 - t0), b2 = ((t3 - t) * a2 + (t - t1) * a3) / (t3 - t1);
  return ((t2 - t) * b1 + (t - t1) * b2) / (t2 - t1);
}
function drawTrail(s, head, emit) {
  const T = s.ribbon, r = T.rb, S = T.S, C = trailCfg;
  if (!C.on) { r.geo.setDrawRange(0, 0); return; }
  const base = trBaseW(s), half = base * (1 + 0.6 * s.trailFx.boost);
  s.ribbon.blind = 0; s.ribbon.bW = 0; s.ribbon.bX = 0; s.ribbon.bY = 0; s.ribbon.bZ = 0;   // bW/bX/bY/bZ: weighted centre of the blinding part of the ribbon
  // 1. control points, newest (at the ship) to oldest
  trCnt = 0;
  if (emit) { trAdd(head.x, head.y, head.z, T.t); trAdd(T.sm.x, T.sm.y, T.sm.z, T.t); }
  for (let i = S.length - 1; i >= 0; i--) { const p = S[i].p; trAdd(p.x, p.y, p.z, S[i].t); }
  const M = trCnt;
  if (M < 2) { r.geo.setDrawRange(0, 0); return; }
  // phantom end points: the nozzle end gets one behind the ship's heading (so the trail leaves the thruster along the hull / velocity direction)
  if (emit) {
    const yaw = s.group.rotation.y, v = Math.sqrt(s.vx * s.vx + s.vz * s.vz);
    let bx = -Math.sin(yaw), bz = -Math.cos(yaw);
    if (v > 1e-3) { bx = bx * 0.5 - 0.5 * s.vx / v; bz = bz * 0.5 - 0.5 * s.vz / v; const l = Math.sqrt(bx * bx + bz * bz); if (l > 1e-3) { bx /= l; bz /= l; } else { bx = -Math.sin(yaw); bz = -Math.cos(yaw); } }
    const L = Math.max(2 * trH3(trCX[2] - trCX[1], trCY[2] - trCY[1], trCZ[2] - trCZ[1]), base * 0.5);
    trCX[0] = trCX[1] - bx * L; trCY[0] = trCY[1]; trCZ[0] = trCZ[1] - bz * L;
  } else { trCX[0] = 2 * trCX[1] - trCX[2]; trCY[0] = 2 * trCY[1] - trCY[2]; trCZ[0] = 2 * trCZ[1] - trCZ[2]; }
  trCX[M + 1] = 2 * trCX[M] - trCX[M - 1]; trCY[M + 1] = 2 * trCY[M] - trCY[M - 1]; trCZ[M + 1] = 2 * trCZ[M] - trCZ[M - 1];
  // 2. sample the spline: more samples where it bends or the chord is long
  let n = 0;
  const put = (x, y, z, t) => { trX[n] = x; trY[n] = y; trZ[n] = z; trT[n] = t; n++; };
  let j = 1;
  for (; j < M && n < TR_N - 12; j++) {
    const i0 = j - 1, i1 = j, i2 = j + 1, i3 = j + 2;
    const d01 = trH3(trCX[i1] - trCX[i0], trCY[i1] - trCY[i0], trCZ[i1] - trCZ[i0]), d12 = trH3(trCX[i2] - trCX[i1], trCY[i2] - trCY[i1], trCZ[i2] - trCZ[i1]), d23 = trH3(trCX[i3] - trCX[i2], trCY[i3] - trCY[i2], trCZ[i3] - trCZ[i2]);
    const t0 = 0, t1 = Math.max(Math.sqrt(d01), 1e-3), t2 = t1 + Math.max(Math.sqrt(d12), 1e-3), t3 = t2 + Math.max(Math.sqrt(d23), 1e-3);
    const a1 = trAng(trCX[i1] - trCX[i0], trCY[i1] - trCY[i0], trCZ[i1] - trCZ[i0], trCX[i2] - trCX[i1], trCY[i2] - trCY[i1], trCZ[i2] - trCZ[i1]);
    const a2 = trAng(trCX[i2] - trCX[i1], trCY[i2] - trCY[i1], trCZ[i2] - trCZ[i1], trCX[i3] - trCX[i2], trCY[i3] - trCY[i2], trCZ[i3] - trCZ[i2]);
    const sub = Math.min(10, Math.max(1, Math.ceil(Math.max(d12 / Math.max(base * 0.75, 0.05), Math.max(a1, a2) / 0.12))));
    for (let k = 0; k < sub; k++) {
      const u = k / sub, t = t1 + u * (t2 - t1);
      put(trCR(trCX[i0], trCX[i1], trCX[i2], trCX[i3], t0, t1, t2, t3, t), trCR(trCY[i0], trCY[i1], trCY[i2], trCY[i3], t0, t1, t2, t3, t), trCR(trCZ[i0], trCZ[i1], trCZ[i2], trCZ[i3], t0, t1, t2, t3, t), trCT[i1] + (trCT[i2] - trCT[i1]) * u);
    }
  }
  put(trCX[j], trCY[j], trCZ[j], trCT[j]);   // j = M normally; if the sample buffer filled up first, the strip simply ends there
  if (n < 2) { r.geo.setDrawRange(0, 0); return; }
  trD[0] = 0; for (let i = 1; i < n; i++) trD[i] = trD[i - 1] + trH3(trX[i] - trX[i - 1], trY[i] - trY[i - 1], trZ[i] - trZ[i - 1]);
  let len = trD[n - 1];
  if (len < 0.05) { r.geo.setDrawRange(0, 0); return; }
  // 2b. SMOOTHING. The spline interpolates the recorded points exactly, so a cusp / tight corner in the recorded path (ships brake almost to a stop and
  //     turn on the spot) stays a corner in the ribbon. Resample at an even spacing and low-pass the centreline: corners get a rounded radius of a few
  //     ribbon widths. The smoothing fades to zero at the nozzle, so the trail still starts exactly at the thruster.
  {
    const ds = Math.max(base * 0.4, len / 1500, 0.02), m = Math.min(TR_N - 12, Math.max(2, Math.ceil(len / ds) + 1)), st = len / (m - 1);
    let k = 0;
    for (let i = 0; i < m; i++) {
      const d = i * st; while (k < n - 2 && trD[k + 1] < d) k++;
      const sp = trD[k + 1] - trD[k], u = sp > 1e-9 ? clamp((d - trD[k]) / sp, 0, 1) : 0;
      trSX[i] = trX[k] + (trX[k + 1] - trX[k]) * u; trSY[i] = trY[k] + (trY[k + 1] - trY[k]) * u; trSZ[i] = trZ[k] + (trZ[k + 1] - trZ[k]) * u; trST[i] = trT[k] + (trT[k + 1] - trT[k]) * u;
    }
    const sigma = Math.max(TR_SMOOTH_W * base, 0.01), passes = clamp(Math.round(2 * (sigma / st) * (sigma / st)), 0, 600);   // each pass adds a variance of 0.5 st^2, so sigma^2 = 0.5 * passes * st^2
    // each pass moves a point half-way to the mean of its neighbours, weighted by how far it is from the nozzle (0 at the nozzle, 1 after ~3 widths) and from the tail
    for (let i = 0; i < m; i++) { const d = i * st; trSW[i] = trSmooth(d / Math.max(1e-3, base * 3)) * trSmooth((len - d) / Math.max(1e-3, base * 1)); }
    let ax = trSX, ay = trSY, az = trSZ, bx = trSX2, by = trSY2, bz = trSZ2;
    for (let p = 0; p < passes; p++) {
      bx[0] = ax[0]; by[0] = ay[0]; bz[0] = az[0]; bx[m - 1] = ax[m - 1]; by[m - 1] = ay[m - 1]; bz[m - 1] = az[m - 1];
      for (let i = 1; i < m - 1; i++) {
        const w = 0.5 * trSW[i];
        bx[i] = ax[i] + w * (0.5 * (ax[i - 1] + ax[i + 1]) - ax[i]); by[i] = ay[i] + w * (0.5 * (ay[i - 1] + ay[i + 1]) - ay[i]); bz[i] = az[i] + w * (0.5 * (az[i - 1] + az[i + 1]) - az[i]);
      }
      let t = ax; ax = bx; bx = t; t = ay; ay = by; by = t; t = az; az = bz; bz = t;
    }
    for (let i = 0; i < m; i++) { trX[i] = ax[i]; trY[i] = ay[i]; trZ[i] = az[i]; trT[i] = trST[i]; }
    n = m; trD[0] = 0; for (let i = 1; i < n; i++) trD[i] = trD[i - 1] + trH3(trX[i] - trX[i - 1], trY[i] - trY[i - 1], trZ[i] - trZ[i - 1]);
    len = trD[n - 1];
    if (len < 0.05) { r.geo.setDrawRange(0, 0); return; }
  }
  // 3. curvature cap: half-width <= 0.65 * local radius of curvature, then a slope-limited envelope so it tapers smoothly into a tight turn
  for (let i = 1; i < n - 1; i++) {
    const ax = trX[i] - trX[i - 1], ay = trY[i] - trY[i - 1], az = trZ[i] - trZ[i - 1], bx = trX[i + 1] - trX[i], by = trY[i + 1] - trY[i], bz = trZ[i + 1] - trZ[i];
    const ang = trAng(ax, ay, az, bx, by, bz), ds = 0.5 * (trH3(ax, ay, az) + trH3(bx, by, bz));
    trCap[i] = ang > 1e-5 && ds > 1e-6 ? TR_RADIUS_K * ds / ang : 1e9;
  }
  trCap[0] = n > 2 ? trCap[1] : 1e9; trCap[n - 1] = n > 2 ? trCap[n - 2] : 1e9;
  for (let i = 1; i < n; i++) trCap[i] = Math.min(trCap[i], trCap[i - 1] + TR_SLOPE * (trD[i] - trD[i - 1]));
  for (let i = n - 2; i >= 0; i--) trCap[i] = Math.min(trCap[i], trCap[i + 1] + TR_SLOPE * (trD[i + 1] - trD[i]));
  // 4. colour, orientation and ribbon
  const pxK = 2 * Math.tan(camera.fov * Math.PI / 360) / innerHeight;
  camera.getWorldDirection(_blF);
  _tcol.set(C.matchShip ? s.trailCol : C.color).multiplyScalar(C.bright * s.trail);
  const lum = 0.6 * (0.3 * _tcol.r + 0.59 * _tcol.g + 0.11 * _tcol.b); _tgrey.setRGB(lum, lum, lum);
  _tcol.multiplyScalar(1 + s.trailFx.boost);
  const fadeT = Math.max(0.05, Math.min(C.fadeTime, C.life)), born = trSmooth(len / Math.max(1e-3, base * 1.5));   // a trail that has just started fades in
  for (let i = 0; i < n; i++) {
    const d = trD[i], age = i === 0 && emit ? 0 : T.t - trT[i], g = clamp(Math.max(d / len, age / C.life), 0, 1);
    const gw = Math.max(d / Math.max(len, base * 8), age / C.life);        // the widening is spread over a minimum length, so a short trail is no fan
    const nose = 0.3 + 0.7 * trSmooth(d / Math.max(1e-3, base * 1.5));     // rounded start at the thruster
    const alpha = (C.opacity + (C.tipOpacity - C.opacity) * g) * trSmooth((1 - g) / 0.3) * trSmooth((C.life - age) / fadeT) * born * (emit ? 1 : trSmooth(g * 8 + 0.3));
    _trP.set(trX[i], trY[i], trZ[i]);
    // tangent (centred difference; keeps the previous one if the samples coincide)
    const i0 = Math.max(0, i - 1), i1 = Math.min(n - 1, i + 1);
    _trD.set(trX[i1] - trX[i0], trY[i1] - trY[i0], trZ[i1] - trZ[i0]);
    if (_trD.lengthSq() < 1e-12) _trD.copy(_trPrev); else _trD.normalize();
    _trPrev.copy(_trD);
    // orientation: ground-plane side vector, blended to camera-facing as the camera drops towards the horizon
    _trV.copy(camera.position).sub(_trP); const dist = _trV.length(); if (dist > 1e-9) _trV.multiplyScalar(1 / dist);
    const hl = Math.sqrt(_trD.x * _trD.x + _trD.z * _trD.z), havePlane = hl > 0.05;
    _trC.crossVectors(_trD, _trV); const sc = _trC.length(); if (sc > 1e-6) _trC.multiplyScalar(1 / sc);
    if (havePlane) {
      _trS.set(-_trD.z / hl, 0, _trD.x / hl);
      let wc = (1 - trSmooth((Math.abs(_trV.y) - 0.12) / 0.2)) * trSmooth((sc - 0.08) / 0.25);   // camera-facing only when the camera is low and the trail is not along the view axis
      if (wc > 0 && sc > 1e-6) { if (_trC.dot(_trS) < 0) _trC.negate(); _trS.multiplyScalar(1 - wc).addScaledVector(_trC, wc); }
    } else if (sc > 1e-6) _trS.copy(_trC); else _trS.copy(_trSide);
    if (_trS.lengthSq() < 1e-12) _trS.copy(_trSide); else _trS.normalize();
    if (i > 0 && _trS.dot(_trSide) < 0) _trS.negate();                    // keep the same side along the whole strip, so it never twists
    _trSide.copy(_trS);
    // width: wanted width (with the screen-pixel floor, corrected for the foreshortening of the side vector), capped by the curvature envelope
    const app = Math.max(0.3, Math.sqrt(Math.max(0, 1 - _trS.dot(_trV) ** 2)));
    let w = Math.max(half * (1 + (C.tail - 1) * clamp(gw, 0, 1)), 0.5 * C.minPx * pxK * dist * (1 - 0.6 * g) / app) * nose;
    w = Math.max(Math.min(w, trCap[i]), TR_MIN_W * w);
    _trS.multiplyScalar(w);
    // blinding: only when the ribbon runs straight INTO the camera, i.e. the camera sits in the ribbon's path (inside its width, measured in 3D) and
    // looks along it. A camera that is merely far away, or close but off to the side, or that just looks at the engine, does not trigger it.
    { const vx = _trP.x - camera.position.x, vy = _trP.y - camera.position.y, vz = _trP.z - camera.position.z, al = vx * _blF.x + vy * _blF.y + vz * _blF.z;
      if (al > 0.05) {
        const dl2 = vx * vx + vy * vy + vz * vz, dl = Math.sqrt(dl2), ta = vx * _trD.x + vy * _trD.y + vz * _trD.z;
        const perp = Math.sqrt(Math.max(0, dl2 - ta * ta)),                                   // distance of the camera from the ribbon's centre line
              we = Math.max(w, base),                                                          // never narrower than the nominal ribbon width
              hit = 1 - trSmooth((perp / we - 1.2) / 2.0),                                     // full inside ~1.2 widths of the centre line, none beyond ~3.2
              along = trSmooth((Math.abs(_trD.x * _blF.x + _trD.y * _blF.y + _trD.z * _blF.z) - 0.8) / 0.17),   // the view direction runs along the ribbon
              near = 1 - trSmooth((dl - 6 * base) / (24 * base));                              // the part of the ribbon that is actually at the camera, not a far-away one
        const bv = hit * along * near * Math.min(1, alpha * 1.5); if (bv > s.ribbon.blind) s.ribbon.blind = bv;
        const bw = bv * bv * bv; if (bw > 1e-6) { s.ribbon.bW += bw; s.ribbon.bX += bw * _trP.x; s.ribbon.bY += bw * _trP.y; s.ribbon.bZ += bw * _trP.z; }
      } }
    _tpt.copy(_tcol).lerp(_tgrey, C.colorLoss * trSmooth(g));
    for (let j = 0; j < 2; j++) {
      const q = 2 * i + j, o = 3 * q, sg = j ? 1 : -1;
      r.pos[o] = _trP.x + sg * _trS.x; r.pos[o + 1] = _trP.y + sg * _trS.y; r.pos[o + 2] = _trP.z + sg * _trS.z;
      r.col[o] = _tpt.r; r.col[o + 1] = _tpt.g; r.col[o + 2] = _tpt.b; r.alp[q] = alpha;
    }
  }
  ribFinish(r, n);
}
function stepTrails(dt) {
  stepTrailStart(dt);
  for (const s of ships) {
    const T = s.ribbon, r = T.rb, S = T.S; T.t += dt;
    const v = Math.sqrt(s.vx * s.vx + s.vz * s.vz), emit = trailCfg.on && !s.destroyed && v > 0 && s.trail > 0 && s.engLevel > 0.003;
    const head = s.engLocal.clone().setZ(s.engLocal.z - s.engW * TRAIL_HEAD).applyQuaternion(s.group.quaternion).add(s.group.position);
    const base = trBaseW(s);
    // the recorded path follows a smoothed copy of the nozzle (lagging only ~0.4 ribbon half-widths behind it, just enough to filter the swing), so the hull's swing in a turn does not kink the path
    if (emit && !T.emitting) T.sm.copy(head);
    else if (emit && dt > 0) T.sm.lerp(head, 1 - Math.exp(-dt / clamp(0.4 * base / Math.max(v, 1e-3), 0.02, 0.2)));
    if (emit && !T.emitting) { S.push({ p: head.clone(), t: T.t, a: 0 }); T.last = T.t; }
    else if (!emit && T.emitting) S.push({ p: T.head.clone(), t: T.t, a: 0 });
    else if (emit) {   // a point every half ribbon half-width of path, so the spline always has enough data in a turn
      const md = Math.max(0.2, base * 0.5);
      if (!S.length || T.sm.distanceToSquared(S[S.length - 1].p) >= md * md) { S.push({ p: T.sm.clone(), t: T.t, a: Math.min(1, v / Math.max(0.2, 0.3 * s.speed)) * s.engLevel }); T.last = T.t; }
    }
    T.emitting = emit; T.head.copy(head);
    // engines idle (standing, damaged, disabled, destroyed): the recorded path ages faster (Settings)
    if (!emit && dt > 0) { const extra = (STS.settings.get('idleTrailFade') - 1) * dt; for (const p of S) p.t -= extra; }
    while (S.length && T.t - S[0].t > trailCfg.life) S.shift();
    if (S.length > 1990) {   // buffer full: thin out older points, so the path keeps its whole length
      let w = 0; for (let i = 0; i < S.length; i++) if (i % 2 === 0 || i > S.length - 300) S[w++] = S[i]; S.length = w;
    }
    drawTrail(s, head, emit);
  }
  stepEngineFx(dt);
}

const HOT = new THREE.Color(0xfff2dc), BLACK = new THREE.Color(0), _hc = new THREE.Color(), _hc2 = new THREE.Color();
function heatColor(k, base) {
  if (k < 0.3) return _hc.copy(HOT).lerp(_hc2.set(base), k / 0.3);
  return _hc.set(base).lerp(BLACK, (k - 0.3) / 0.7);
}
function faceCap(s, bi, ax, r) {            // hull marks never exceed 15 % of the ship diameter nor the face they sit on
  const h = s.boxes[bi].h, dims = ['x', 'y', 'z'].filter((_, i) => i !== ax).map(k => h[k] * 2);
  return Math.min(r, 0.15 * s.OD, 0.45 * Math.min(...dims));
}
const _zq = new V3(0, 0, 1);
function placeOnHull(mesh, s, pL, nL, off) { mesh.position.copy(pL).addScaledVector(nL, off); mesh.quaternion.setFromUnitVectors(_zq, nL); s.group.add(mesh); }
function addDecals(s, pL, nL, bi, ax, rBlack, rHeat, wp, hold) {
  const off = 0.012 * (1 + s.OD / 20);
  const rb = faceCap(s, bi, ax, rBlack), rh = faceCap(s, bi, ax, rHeat);
  const bm = new THREE.Mesh(planeGeo, new THREE.MeshBasicMaterial({ map: discTex, color: 0x000000, transparent: true, opacity: 0.92, depthWrite: false }));
  bm.scale.set(rb * 2, rb * 2, 1); bm.renderOrder = 3; placeOnHull(bm, s, pL, nL, off);
  const hm = new THREE.Mesh(planeGeo, new THREE.MeshBasicMaterial({ map: heatTex, color: 0xfff2dc, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  hm.scale.set(rh * 2, rh * 2, 1); hm.renderOrder = 4; placeOnHull(hm, s, pL, nL, off * 2);
  const d = { black: bm, heat: hm, age: 0, hold: !!hold, base: wp.heat, time: wp.heatTime };
  s.decals.push(d);
  while (s.decals.length > 80) { const o = s.decals.shift(); disposeDecal(s, o); }
  return d;
}
function disposeDecal(s, d) { for (const m of [d.black, d.heat]) { if (!m) continue; s.group.remove(m); m.material.dispose(); } }
function stepDecals(s, dt) {
  for (let i = s.decals.length - 1; i >= 0; i--) {
    const d = s.decals[i]; if (!d.heat) continue;
    if (!d.hold) d.age += dt;
    const k = d.age / d.time;
    if (k >= 1) { s.group.remove(d.heat); d.heat.material.dispose(); d.heat = null; }
    else d.heat.material.color.copy(heatColor(k, d.base));
  }
}
function startDamage(s) {
  if (s.damaged) return;
  s.damaged = true; s.dmgT = 0; s.stopT = 6 * s.hs; s.v0x = s.vx; s.v0z = s.vz; s.speedF = 1;
  clearTarget(s);
}
function stepDamage(s, dt) {
  if (!s.damaged) return;
  s.dmgT += dt;
  s.speedF = Math.pow(1 - Math.min(1, s.dmgT / (s.stopT || 6 * s.hs)), 2);
  s.engLevel = Math.max(0, 1 - s.dmgT / (2.5 * s.hs));
}
// a hole (entry or exit) with an inner glow spot and a light ray along the shot line; hull-bound: lengths scale with the ship, with a camera floor
function addHole(s, pL, nL, dirL, kind, wp, mul = 1) {
  const k = Kat(toWorld(s, pL), wp), sc = s.scl, ofs = 0.02 * (1 + s.OD / 20);
  const g = new THREE.Group(); g.position.copy(pL).addScaledVector(nL, ofs); g.quaternion.setFromUnitVectors(_zq, dirL);
  const L = mul * Math.max((kind === 'In' ? 2.5 : 6) * sc, 2 * k), w0 = mul * Math.max((kind === 'In' ? 0.35 : 0.45) * sc, 0.3 * k) / 2, w1 = w0 * (kind === 'In' ? 2.5 : 3.6);
  const bright = kind === 'In' ? 0.6 : 1.1, meshes = [];
  for (let i = 0; i < 3; i++) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-w0, 0, 0, w0, 0, 0, w1, 0, L, -w1, 0, L]), 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 1, 1, 1, 1, 0, 0, 0]), 2)); geo.setIndex([0, 1, 2, 0, 2, 3]);
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: rayTex, color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    m.rotation.z = i * Math.PI / 3; m.frustumCulled = false; m.renderOrder = 5; g.add(m); meshes.push(m);
  }
  const glare = new THREE.Sprite(new THREE.SpriteMaterial({ map: soft, color: 0xffb25c, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  glare.scale.setScalar(Math.max(0.5 * sc, 0.7 * k)); glare.renderOrder = 6; g.add(glare);
  s.group.add(g);
  s.holes.push({ g, meshes, glare, bright, pulse: 1, ph: Math.random() * 6.28, pL: pL.clone(), nL: nL.clone() });
  while (s.holes.length > 12) { const o = s.holes.shift(); disposeHole(s, o); }
}
function disposeHole(s, h) { s.group.remove(h.g); for (const m of h.meshes) { m.geometry.dispose(); m.material.dispose(); } h.glare.material.dispose(); }
    // ---- end of arena code ----
    function add(s) {
      const hull = STS.data.hulls[s.d.hull], OD = s.OD;
      s.cls = hull && hull.model ? hull.model.cls : [0, 1, 2, 3, 4].find(i => OD <= STS.data.view.classes.od[i]) ?? 4;
      s.phase = s.d.id.length * 1.7 + ships.length; s.trail = 1;
      s.idUp = -1e9; s.idDn = -1e9;
      for (const b of s.boxes.concat([s.thr])) { s.idUp = Math.max(s.idUp, b.c.y + b.h.y - s.cy); s.idDn = Math.max(s.idDn, s.cy - (b.c.y - b.h.y)); }
      makeShipHalos(s);
      makeEngineFx(s, s.engLocal.z);
      s.ribbon = { rb: makeRibbon(2000), S: [], t: 0, last: 0, emitting: false, head: new V3(), sm: new V3() };
      s.trailFx = { moving: false, idle: 0, age: 1e9, boost: 0, mark: new THREE.Sprite(new THREE.SpriteMaterial({ map: soft, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })) };
      s.trailFx.mark.visible = false; scene.add(s.trailFx.mark);
      ships.push(s);
    }
    function remove(s) {
      const i = ships.indexOf(s); if (i >= 0) ships.splice(i, 1);
      const F = s.eng;
      disposeRibbon(s.ribbon.rb); scene.remove(F.pulse, s.trailFx.mark);
      for (const o of [F.core, F.halo, F.far, F.flash, F.pulse, s.trailFx.mark, s.haloIn, s.haloOut]) o.material.dispose();
    }
    /** dt = visual (simulated) seconds, realDt = wall-clock seconds; the effects' own timers run in real time. */
    function step(dt, realDt, tactical, selectedId) {
      innerHeight = Math.max(1, ctx.viewHeight()); simSpeed = dt > 0 && realDt > 0 ? dt / realDt : 1;
      PX_ANGLE = 2 * Math.tan(45 * Math.PI / 360) / 1080;
      IDR.on = STS.settings.get('idRays'); HALO.on = STS.settings.get('halos');
      const tune = STS.settings.get('fxTune') || {}, val = c => typeof tune[c[0]] === 'number' ? tune[c[0]] : c[2];
      for (const c of rays) IDR[c[0]] = val(c);
      HALO.opacity = val(halos[0]);
      for (let i = 0; i < 5; i++) { HALO.inner[i] = val(halos[1 + 2 * i]); HALO.outer[i] = val(halos[2 + 2 * i]); }
      for (const s of ships) {
        const d = s.d, v = d.speed || 0, yaw = s.group.rotation.y;
        s.destroyed = d.state === 'destroyed' || !!s.fxGone || !!s.fxGhost; s.removed = !!d.removed;
        s.engLevel = s.engineOn && !s.destroyed && !s.removed ? 1 : 0;
        s.vx = Math.sin(yaw) * v; s.vz = Math.cos(yaw) * v; s.speed = d.maxSpeed || v || 1;
      }
      stepTrails(dt); updateShipHalos(selectedId); updateIdRays(tactical, selectedId);
    }
    function dispose() { for (const o of [soft, pulseTex, unitBox, idRay.g, idRay.mat]) o.dispose(); }
    return { add, remove, step, dispose };
  }
  STS.view.createShipFx = createShipFx;
})(typeof window !== 'undefined' ? window : globalThis);
