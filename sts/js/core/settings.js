/* Player settings (#/settings): debug mode, the frame rate cap and the map grid. Remembered in the browser; when the browser will not store them they still hold
   until the page is reloaded. No DOM, so it runs in Node and is tested there.

   STS.settings.get('debug' | 'maxFps' | 'mapGrid' | 'idleTrailFade' | 'targetArrows' | 'targetArrowOpacity' | ...)   maxFps is the cap in force: the player's choice, else the device default (view.perf); 0 = no cap
   STS.settings.set(key, value) -> bool               false: unknown key or a value that is not allowed (nothing changes)
   STS.createFrameGate() -> gate(nowMs, maxFps) -> bool   one per animation loop: is this animation frame to be drawn? gate.reset() after a change of cap */
(function (root) {
  'use strict';
  const STS = root.STS = root.STS || {};
  const KEY = 'sts-settings', FPS_CHOICES = Object.freeze([30, 45, 60, 0]);
  const TRAIL_FADE_CHOICES = Object.freeze([1, 2, 5, 10]);      // how many times faster the trail of a craft with idle engines fades
  const DEFAULTS = Object.freeze({ debug: true, maxFps: null, mapGrid: false, smoothDistortion: true, asteroidRim: true, asteroidHalo: true, asteroidRimOpacity: 1, asteroidRimFadeDist: 200, asteroidRimFadeMin: 0.25, asteroidRimFadeMinDist: 50, asteroidHaloOpacity: 0.35, asteroidHaloSize: 1.1, idRays: 'off', halos: 'all', markers: 'selected', fxTune: null, idleTrailFade: 5, targetArrows: 'all', targetArrowOpacity: 0.25, ringOpacity: 0.25, shipRings: 'all', statusText: 'all', tacticalInfo: 'off', dangerZones: 'off', hardpoints: 'off', underConstruction: false, randomHullSeed: false, maxSmokes: 2 });      // maxFps null: the player has not picked one yet
  const bool = v => typeof v === 'boolean';
  // An effect is set for any mix of these groups of craft; saved as 'off' (none) or their names in this order joined by '+', as 'selected+favourite'
  const EFFECT_SCOPES = Object.freeze(['all', 'selected', 'favourite']);
  /** The saved value for ticked groups: { all, selected, favourite } of booleans. */
  const effectValue = on => EFFECT_SCOPES.filter(s => on[s]).join('+') || 'off';
  /** Is group `scope` ticked in a value? */
  const effectHas = (value, scope) => value.split('+').includes(scope);
  const EFFECT_VALUES = Object.freeze(Array.from({ length: 1 << EFFECT_SCOPES.length },
    (_, bits) => effectValue(Object.fromEntries(EFFECT_SCOPES.map((s, i) => [s, !!(bits & (1 << i))])))));
  const mode = v => EFFECT_VALUES.includes(v);

  /** The craft the player has starred: ids, for the battle on screen only (kept over Restart, not saved). */
  function createFavourites() {
    const ids = new Set();
    return {
      has: id => ids.has(id),
      toggle(id) { if (!ids.delete(id)) ids.add(id); return ids.has(id); },
      clear() { ids.clear(); }
    };
  }
  // These were checkboxes, saved as booleans. An unticked "Markers" still showed the chosen craft's markers, so it becomes Selected
  const WAS_BOOL = Object.freeze({ idRays: 'off', halos: 'off', markers: 'selected', targetArrows: 'off', shipRings: 'off', statusText: 'off', tacticalInfo: 'off', dangerZones: 'off' });
  /** Is an effect set to `value` drawn for craft `id`, with craft `selectedId` selected? */
  const effectShown = (value, id, selectedId, favourites = STS.favourites) => value !== 'off' && (effectHas(value, 'all')
    || (effectHas(value, 'selected') && !!selectedId && id === selectedId) || (effectHas(value, 'favourite') && favourites.has(id)));
  const share = v => Number.isFinite(v) && v >= 0 && v <= 1, dist = v => Number.isFinite(v) && v >= 0 && v <= 10000;
  const VALID = { asteroidRimOpacity: share, asteroidRimFadeMin: share, asteroidHaloOpacity: share, asteroidRimFadeDist: dist, asteroidRimFadeMinDist: dist, asteroidHaloSize: v => Number.isFinite(v) && v >= 0.5 && v <= 2, maxSmokes: v => Number.isInteger(v) && v >= 0 && v <= 20, randomHullSeed: bool, underConstruction: bool, shipRings: mode, statusText: mode, tacticalInfo: mode, dangerZones: mode, targetArrows: mode, hardpoints: mode, targetArrowOpacity: v => Number.isFinite(v) && v >= 0 && v <= 1, ringOpacity: v => Number.isFinite(v) && v >= 0 && v <= 1, debug: bool, mapGrid: bool, smoothDistortion: bool, asteroidRim: bool, asteroidHalo: bool, idRays: mode, halos: mode, markers: mode, fxTune: v => !!v && typeof v === 'object' && Object.values(v).every(n => Number.isFinite(n) && n >= 0), maxFps: v => FPS_CHOICES.includes(v), idleTrailFade: v => TRAIL_FADE_CHOICES.includes(v) };

  /** storage: localStorage-like or null; isTouch: () => bool. */
  function createSettings(storage, isTouch) {
    const values = Object.assign({}, DEFAULTS);
    try {
      const saved = JSON.parse(storage.getItem(KEY));
      for (const k of Object.keys(VALID)) {
        if (!saved) break;
        const v = k in WAS_BOOL && typeof saved[k] === 'boolean' ? (saved[k] ? 'all' : WAS_BOOL[k]) : saved[k];
        if (VALID[k](v)) values[k] = v;                              // anything odd keeps its default
      }
    } catch (e) { /* nothing stored, unreadable or blocked */ }
    return {
      get(key) {
        if (key === 'maxFps' && values.maxFps === null) { const p = STS.data.view.perf; return isTouch && isTouch() ? p.touchFps : p.desktopFps; }
        return values[key];
      },
      set(key, value) {
        if (!Object.prototype.hasOwnProperty.call(VALID, key) || !VALID[key](value)) return false;
        values[key] = value;
        try { storage.setItem(KEY, JSON.stringify(values)); } catch (e) { /* kept for this visit only */ }
        return true;
      }
    };
  }

  /** Remove everything the game keeps in a localStorage-like store (its keys start 'sts-' or 'sts.'); other pages of the same
      address keep theirs. -> false when the store cannot be read or changed. */
  function clearSaved(storage) {
    try {
      const keys = [];
      for (let i = 0; i < storage.length; i++) keys.push(storage.key(i));
      for (const k of keys) if (/^sts[-.]/.test(k)) storage.removeItem(k);
      return true;
    } catch (e) { return false; }
  }

  function createFrameGate() {
    let due = 0;
    const gate = (nowMs, maxFps) => {
      if (!maxFps) return true;
      if (nowMs < due - 1) return false;
      due = Math.max(due + 1000 / maxFps, nowMs);
      return true;
    };
    gate.reset = () => { due = 0; };
    return gate;
  }

  let store = null;
  try { store = root.localStorage || null; } catch (e) { /* blocked: settings last until reload */ }
  STS.settings = createSettings(store, () => !!(root.matchMedia && root.matchMedia('(pointer: coarse)').matches));
  STS.createSettings = createSettings;
  STS.createFrameGate = createFrameGate;
  STS.EFFECT_SCOPES = EFFECT_SCOPES;
  STS.effectValue = effectValue;
  STS.effectHas = effectHas;
  STS.createFavourites = createFavourites;
  STS.favourites = createFavourites();
  STS.effectShown = effectShown;
  STS.clearSaved = clearSaved;
  /** Clear what this browser keeps for the game. -> false when it would not let us. */
  STS.clearStorage = () => {
    try { return clearSaved(root.localStorage) && clearSaved(root.sessionStorage); } catch (e) { return false; }   // reading them can throw
  };
  STS.FPS_CHOICES = FPS_CHOICES;
  STS.TRAIL_FADE_CHOICES = TRAIL_FADE_CHOICES;
})(typeof globalThis !== 'undefined' ? globalThis : window);
