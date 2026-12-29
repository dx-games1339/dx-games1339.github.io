/* The projectile library: the standard projectiles (sts/projectiles, bundled into data/projectile-files.js) together with what was changed since the page was loaded (kept in memory only).
   Every projectile passes STS.projectileFormat.validate before it is given out.

   STORAGE (key sts.projectiles, apart from Game Balance): { format: 'sts-projectiles', version: 1, projectiles: [projectile, ...] }
   A stored projectile with a standard id is that standard one, tuned (A12); it always has the standard name. A stored entry that fails the check is skipped and named in
   problems(), and it stays in storage. If the stored text cannot be read at all, nothing is written over it.

   EXPORT writes the same form as storage, with every custom projectile and tuned standard one (A13). IMPORT reads that, and Scaling Arena's export
   ({ weapons: { key: projectile with phases } }). The Arena's old flat settings are not converted (M6).

   STS.projectiles = { list(), get(id), problems(), save(projectile), remove(id), exportAll(), readImport(text), applyImport(plan) }
     list()     [{ id, name, standard, stored, skipped }], standard ones first. skipped: what is stored under this standard id fails the check
     get(id)    a complete copy of the projectile, or null
     add(name, sourceId) { ok, errors, id }: saves a new custom projectile, a copy of sourceId or else of the template. The id is made from the
                name and is not one that is in use, stored (readable or not) or named by a weapon; a name already listed gets a number.
     save(p)    { ok, errors }
     remove(id) { ok, errors }: deletes a custom projectile, or resets a tuned standard one
     exportAll()        { count, skipped: [id], doc }: skipped are stored entries that fail the check and so are not in the file
     readImport(text)   reads a file and changes nothing: { error, add: [p], replace: [p], same: [name], bad: [{ name, errors }] }. replace holds those that would
                        overwrite something saved here (A14: ask first). A file entry goes by its id; an Arena entry, which has none, by its name.
     applyImport(plan)  { ok, errors }: writes add and replace at once, or nothing. It deletes no other projectile.
   STS.projectileLibrary = { KEY, FORMAT, VERSION, create({ files, storage }) } for tests; `storage` is a function, as reading localStorage itself can throw. */
(function (root) {
  'use strict';
  const STS = root.STS = root.STS || {};
  const KEY = 'sts.projectiles', FORMAT = 'sts-projectiles', VERSION = 1;
  const copy = v => JSON.parse(JSON.stringify(v));
  const done = (...errors) => ({ ok: !errors.length, errors });
  const idOf = e => e && e.id;

  /** What New starts from (Scaling Arena's template), so that it can be seen before its phases can be edited. Smoke speed is in u/s (P7). */
  function template() {
    const F = STS.projectileFormat, fx = (phase, type, settings) => F.effect(type, phase, settings);
    return { core: '#fff4ec', plColor: '#ff8a5a', phases: {
      pre: [],
      launch: [fx('launch', 'halo', { color: '#ffb27a', size: 2.4, sizeFrom: 0.5, opacity: 1, offset: 0.6, time: 0.12, inner: 0.5, light: 1, lightSize: 20, lightColor: '#ff8a5a' }),
        fx('launch', 'particles', { count: 30, motion: 'target', speedMode: 'rel', speed: 0.6, dist: 50, cone: 12, fade: 1.2, size: 0.3, color: '#ffb27a' }),
        fx('launch', 'smoke', { count: 18, motion: 'target', speed: 33.75, dist: 20, cone: 20, fade: 4, size: 1.2 })],
      travel: [fx('travel', 'halo', { color: '#ff8a5a', size: 2.5, offset: 0.3, opacity: 0.6, tint: 0.2 }), fx('travel', 'ribbon')],
      contact: [fx('contact', 'halo', { color: '#fff3d6', size: 6, sizeFrom: 0.3, opacity: 1, offset: 0.08, time: 0.2, light: 1.2, lightSize: 10, lightCurve: 1, lightColor: '#ff6a4d' }),
        fx('contact', 'smoke', { count: 20, size: 1.5, speed: 1.5, cone: 85, fade: 1.4, color: '#959ba5', color2: '#959ba5' }), fx('contact', 'heat'), fx('contact', 'hole')],
      exit: [fx('exit', 'particles', { count: 50, speed: 14, cone: 20, fade: 1.8, size: 0.4, color: '#ff8a5a' }),
        fx('exit', 'halo', { color: '#ff2a00', size: 7, sizeFrom: 0.6, opacity: 1, offset: 0.06, time: 1.5, inner: 0.55 }), fx('exit', 'heat'), fx('exit', 'hole')]
    } };
  }

  function create({ files, storage }) {
    let cache = null;   // { raw, value }: checked again only when the stored text changes (also by another tab)

    function read() {
      let raw = null, readable = true;
      try { raw = storage().getItem(KEY); } catch (e) { readable = false; }   // no storage, or blocked: only the standard ones
      if (readable && cache && cache.raw === raw) return cache.value;

      const F = STS.projectileFormat, standard = new Map(), stored = new Map(), problems = [];
      let entries = [], broken = '';
      for (const file of files() || []) {
        const r = F.validate(file);
        if (r.ok) standard.set(r.value.id, r.value); else problems.push('Standard projectile ' + idOf(file) + ': ' + r.errors.join('; '));
      }
      if (raw) {
        try {
          const doc = JSON.parse(raw);
          if (!doc || doc.format !== FORMAT || doc.version !== VERSION || !Array.isArray(doc.projectiles)) throw new Error('not a version ' + VERSION + ' projectile list');
          entries = doc.projectiles;
        } catch (e) { broken = 'The stored projectiles could not be read (' + e.message + '). They are left as they are.'; problems.push(broken); }
      }
      for (const entry of entries) {
        const r = F.validate(entry);
        if (r.ok) stored.set(r.value.id, standard.has(r.value.id) ? Object.assign(r.value, { name: standard.get(r.value.id).name }) : r.value); else problems.push('Stored projectile ' + (idOf(entry) || 'without an id') + ' was skipped: ' + r.errors.join('; '));
      }
      const value = { standard, stored, entries, broken, problems };
      if (readable) cache = { raw, value };
      return value;
    }

    function write(entries) {
      try { storage().setItem(KEY, JSON.stringify({ format: FORMAT, version: VERSION, projectiles: entries })); return done(); }
      catch (e) { return done('The browser refused to save the projectiles.'); }
    }

    const nameOf = (s, id) => (s.stored.get(id) || s.standard.get(id)).name;
    const listed = s => [...s.standard.keys(), ...[...s.stored.keys()].filter(id => !s.standard.has(id))];
    const unreadable = (s, id) => !s.stored.has(id) && s.entries.some(e => idOf(e) === id);
    const namesOf = s => new Set(listed(s).map(id => nameOf(s, id)));
    function freeName(names, name) {
      const base = String(name).trim().slice(0, 54);
      let title = base;
      for (let n = 2; names.has(title); n++) title = base + ' ' + n;
      return title;
    }
    /** Ids a new projectile may not take: listed, stored (readable or not) or named by a weapon. */
    const usedIds = s => new Set([...s.standard.keys(), ...s.entries.map(idOf), ...Object.values((STS.data && STS.data.weapons) || {}).map(w => w.look)]);
    function freeId(used, name) {
      const stem = String(name).trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 34) || 'projectile';
      let id = stem;
      for (let n = 2; used.has(id); n++) id = stem + '_' + n;
      return id;
    }

    return Object.freeze({
      list() {
        const s = read();
        return listed(s).map(id => ({ id, name: nameOf(s, id), standard: s.standard.has(id), stored: s.stored.has(id), skipped: s.standard.has(id) && unreadable(s, id) }));
      },
      get(id) { const s = read(), p = s.stored.get(id) || s.standard.get(id); return p ? copy(p) : null; },
      problems: () => read().problems.slice(),
      save(projectile) {
        const r = STS.projectileFormat.validate(projectile), s = read();
        if (!r.ok) return done(...r.errors);
        if (s.broken) return done(s.broken);
        const id = r.value.id, own = s.standard.get(id);
        if (unreadable(s, id)) return done('What is stored as ' + id + ' cannot be read. Remove it before saving over it.');
        if (own) r.value.name = own.name;
        return write(s.entries.filter(e => idOf(e) !== id).concat([r.value]));
      },
      add(name, sourceId) {
        const s = read(), source = sourceId === undefined ? template() : this.get(sourceId);
        if (!source) return done('There is no projectile ' + sourceId + '.');
        const title = freeName(namesOf(s), name), id = freeId(usedIds(s), title);
        const r = this.save(Object.assign(source, { id, name: title }));
        return r.ok ? Object.assign(r, { id }) : r;
      },
      remove(id) {
        const s = read();
        if (s.broken) return done(s.broken);
        if (!s.entries.some(e => idOf(e) === id)) return done('There is no stored projectile ' + id + '.');
        return write(s.entries.filter(e => idOf(e) !== id));
      },
      exportAll() {
        const s = read(), projectiles = copy([...s.stored.values()]);
        return { count: projectiles.length, skipped: s.entries.filter(e => !s.stored.has(idOf(e))).map(e => idOf(e) || 'without an id'),
          doc: { format: FORMAT, version: VERSION, projectiles } };
      },
      readImport(text) {
        const s = read(), plan = { error: '', add: [], replace: [], same: [], bad: [] };
        const refuse = why => Object.assign(plan, { error: why });
        if (s.broken) return refuse(s.broken);
        let doc;
        try { doc = JSON.parse(String(text).replace(/^\uFEFF/, '')); } catch (e) { return refuse('This is not a JSON file (' + e.message + ').'); }
        const isObject = v => !!v && typeof v === 'object' && !Array.isArray(v);
        const own = isObject(doc) && doc.format === FORMAT, arena = isObject(doc) && doc.format === undefined && isObject(doc.weapons);
        if (own && (doc.version !== VERSION || !Array.isArray(doc.projectiles))) return refuse('This game reads version ' + VERSION + ' projectile files.');
        if (!own && !arena) return refuse('This is not a projectile file.');

        const names = namesOf(s), used = usedIds(s), seen = new Set();
        const byName = new Map(listed(s).map(id => [nameOf(s, id), id]).reverse());   // the first of equal names wins
        for (const [key, entry] of own ? doc.projectiles.entries() : Object.entries(doc.weapons)) {
          const label = (isObject(entry) && (typeof entry.name === 'string' && entry.name.trim() || entry.id)) || 'Entry ' + (own ? key + 1 : key);
          const bad = errors => plan.bad.push({ name: String(label).slice(0, 60), errors });
          if (!isObject(entry)) { bad(['expected a projectile object']); continue; }
          let given = entry;
          if (arena) {
            if (!entry.beam && !isObject(entry.phases)) { bad(['old flat settings are not read']); continue; }
            const name = String(entry.name || key).trim().slice(0, 60), match = byName.get(name);
            const fresh = match === undefined || seen.has(match), title = fresh ? freeName(names, name) : name;
            given = Object.assign({}, entry, { id: fresh ? freeId(used, title) : match, name: title });
          }
          const r = STS.projectileFormat.validate(given);
          if (!r.ok) { bad(r.errors); continue; }
          const p = r.value, standard = s.standard.get(p.id);
          if (seen.has(p.id)) { bad(['the file has the id ' + p.id + ' twice']); continue; }
          seen.add(p.id); used.add(p.id); names.add(p.name);
          if (standard) p.name = standard.name;
          const now = s.stored.get(p.id) || standard;
          if (now && JSON.stringify(now) === JSON.stringify(p)) plan.same.push(p.name);
          else (s.entries.some(e => idOf(e) === p.id) ? plan.replace : plan.add).push(p);
        }
        return plan;
      },
      applyImport(plan) {
        const s = read(), incoming = plan.add.concat(plan.replace);
        if (s.broken) return done(s.broken);
        if (!incoming.length) return done();
        for (const p of incoming) { const r = STS.projectileFormat.validate(p); if (!r.ok) return done(...r.errors); }
        const ids = new Set(incoming.map(p => p.id));
        // A standard projectile as it comes with the game is not stored: putting it back is a reset.
        const tuned = incoming.filter(p => JSON.stringify(s.standard.get(p.id)) !== JSON.stringify(p));
        return write(s.entries.filter(e => !ids.has(idOf(e))).concat(copy(tuned)));
      }
    });
  }

  STS.projectileLibrary = Object.freeze({ KEY, FORMAT, VERSION, create });
  // The game keeps changes in memory only: a page reload brings the standard projectiles back.
  const held = new Map(), memory = { getItem: k => (held.has(k) ? held.get(k) : null), setItem: (k, v) => { held.set(k, String(v)); } };
  STS.projectiles = create({ files: () => STS.projectileFiles, storage: () => memory });
})(typeof globalThis !== 'undefined' ? globalThis : window);
