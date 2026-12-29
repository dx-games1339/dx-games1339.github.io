/* The demo (menu: Launch Demo): the scenario of data/demo-scenario.js as a battle. Pure (no DOM, no random numbers). Loaded after scenario.js.
   STS.demo.createBattle() returns a new battle object each time (STS.state.battle), plus demo: true and camera (the starting view). */
(function (root) {
  'use strict';
  const STS = root.STS = root.STS || {};
  // where the camera starts, as the combat screen's camera readout copies it (x, y on the map, height above it, angles in degrees)
  const CAMERA = Object.freeze({ x: 417.8, y: 531.2, height: 1267.9, yaw: -39.4, tilt: 41.9, roll: 0, fov: 40, view: 'tactical' });
  function createBattle() {
    const r = STS.scenario.toBattle(STS.demoScenario);
    if (!r.ok) throw new Error('The demo scenario cannot be played: ' + r.error);
    delete r.battle.back;                                            // no scenario to go back to
    return Object.assign(r.battle, { demo: true, camera: CAMERA });
  }
  STS.demo = { createBattle, CAMERA };
})(typeof globalThis !== 'undefined' ? globalThis : window);
