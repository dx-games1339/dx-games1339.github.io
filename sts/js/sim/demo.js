/* The demo (menu: Launch Demo): the scenario of data/demo-scenario.js as a battle. Pure (no DOM, no random numbers). Loaded after scenario.js.
   STS.demo.createBattle() returns a new battle object each time (STS.state.battle), plus demo: true and camera (the starting view).
   STS.demo.copyScenario() -> { ok: true, doc } | { ok: false, error }: the demo as a new scenario for the Constructor to edit. It shares no
   object with STS.demoScenario and has its own name, so its download is a separate file. */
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
  function copyScenario() {
    const r = STS.blueprint.parse(JSON.stringify(STS.demoScenario));      // read like a loaded file
    if (r.ok) r.doc.name = (r.doc.name.slice(0, 55) + ' copy');          // a name holds at most 60 characters
    return r;
  }
  STS.demo = { createBattle, copyScenario, CAMERA };
})(typeof globalThis !== 'undefined' ? globalThis : window);
