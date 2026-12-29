/* Entry point: start the router once every screen has registered. */
if (STS.guard.failed) { /* a script did not load: the guard already replaced the page with the reason */ }
else if (!STS.start) STS.guard.fatal('The game files did not all load (js/core/app.js is missing). Check the connection and reload the page.');
else {
  try {
    const problems = STS.mind.library.loadBuiltIn(STS.roleFiles);      // the roles of sts/roles/ (data/role-files.js)
    STS.start();
    if (problems.length) STS.guard.report(new Error(problems.join(' ')), 'roles');
    const skipped = STS.projectiles.problems();                        // standard files and browser storage (data/projectile-library.js)
    if (skipped.length) STS.guard.report(new Error(skipped.join(' ')), 'projectiles');
  }
  catch (e) { STS.guard.fatal('The game failed to start: ' + STS.guard.describe(e)); }
}
