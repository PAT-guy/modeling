// Fosse la plus rentable. Indépendant des autres suites : elles se lancent en même temps.
// Lancer : node tests/fosse.js (mêmes options CHROMIUM et SHOTS que smoke.js).
const { chromium } = require('playwright');
const path = require('path');
const near = (a, b, tol) => Math.abs(a - b) <= tol;
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined, args: ['--no-sandbox', '--use-gl=swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 950 } });
  const errors = []; let failed = 0;
  const check = (name, ok, info) => { if (!ok) failed++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : ' ' + JSON.stringify(info))); };
  const shot = n => process.env.SHOTS ? page.screenshot({ path: path.join(process.env.SHOTS, n) }) : null;
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('dialog', d => d.accept());
  await page.addInitScript(() => localStorage.setItem('puits3d-tour-seen', '1'));
  await page.goto('file://' + path.resolve(__dirname, '../index.html'));

  // Fosse optimale : le flot maximal comparé à toutes les combinaisons possibles.
  const brute = await page.evaluate(() => {
    let bad = 0, seed = 5; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296, X = 3, Y = 2, Z = 3, n = 18, up = [[0, 0, 1], [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 2]];
    for (let t = 0; t < 120; t++) {
      const val = Array.from({ length: n }, () => Math.round((rnd() - 0.55) * 20));
      const need = val.map((_, v) => up.reduce((m, [a, d, e]) => { const i = v % X + a, j = (v / X | 0) % Y + d, k = (v / 6 | 0) + e; return i >= 0 && j >= 0 && i < X && j < Y && k < Z ? m | 1 << (i + j * X + k * 6) : m; }, 0));
      let best = 0; for (let m = 0; m < 1 << n; m++) { let s = 0, ok = true; for (let v = 0; v < n; v++) if (m >> v & 1) { if ((need[v] & m) !== need[v]) { ok = false; break; } s += val[v]; } if (ok && s > best) best = s; }
      const set = maxClosure(X, Y, Z, up, val, new Uint8Array(n).fill(1)); let s = 0, ok = true; for (let v = 0; v < n; v++) if (set[v]) { s += val[v]; for (let w = 0; w < n; w++) if (need[v] >> w & 1 && !set[w]) ok = false; } if (!ok || s !== best) bad++;
    }
    return bad;
  });
  check('fosse optimale : même résultat que la recherche exhaustive', brute === 0, brute);
  for (const id of ['gisement', 'cheminee', 'filon']) {
    const o = await page.evaluate(id => {
      loadDemoScene(id); proposePit(); const simple = pitProfit(pitRun);
      pit = readPit({ ...pit, auto: true, factor: 1, poly: [] }); buildCutFace(); const r = pitRun, S = r.shells, best = pitProfit(r), p = r.p;
      // Entre deux mailles, jamais plus raide que le front ; sur trois gradins, jamais plus que la pente générale.
      const face = Math.tan(p.face * Math.PI / 180), step = p.bench / face + p.berm, far = Math.round(3 * step / r.c); let steep = 0;
      r.cols.forEach((q, k) => { const i = k % r.nx, z = r.raw[k]; if (i + far < r.nx && z < r.M.high && r.raw[k + far] < r.M.high) steep = Math.max(steep, Math.abs(r.raw[k + far] - z) - stairHeight(far * r.c + r.c, p) - 1e-6); });
      const a = JSON.parse(JSON.stringify(collectAppState())); applyAppState(a, { silent: true }); const again = pitProfit(pitRun);
      const cost = pit.mineCost; pit.mineCost = 40; buildCutFace(); const dear = pitRun.error ? 0 : pitRun.total.useful + pitRun.total.waste; pit.mineCost = cost; pit.prices = { B1: 1 }; buildCutFace(); const poor = pitRun.error;
      return { simple, best, real: best / S.pick(1).ideal, tally: best / S.pick(1).profit, nested: S.shells.every((s, i, l) => !i || s.useful + s.waste <= (l[i - 1].useful + l[i - 1].waste) * 1.05), steep, again: again / best, dear: dear / (r.total.useful + r.total.waste), poor, out: r.outsideShare };
    }, id);
    check(id + ' : fosse optimale meilleure que la simple, pentes tenues, relue à l\'identique', o.best > o.simple && o.real > 0.9 && near(o.tally, 1, 1e-6) && o.steep <= 0 && near(o.again, 1, 1e-9) && o.nested, o);
    check(id + ' : moins de roche si creuser coûte plus, rien si le prix s\'effondre', o.dear < 0.95 && o.poor === 'poor', o);
  }
  await page.evaluate(() => { loadDemoScene('cheminee'); openPanelById('panelPit'); optimisePit(); }); await page.waitForFunction(() => pitRun && pitRun.shells, null, { timeout: 20000 });
  await page.click('#pitShells button >> nth=0'); const pick = await page.evaluate(() => ({ f: pit.factor, rows: document.querySelectorAll('#pitShells button').length, wide: document.querySelector('#pitShells table').scrollWidth - document.getElementById('pitShells').clientWidth }));
  check('fosse optimale : tableau des prix utilisable', pick.f < 1 && pick.rows >= 5 && pick.wide <= 0, pick);
  await page.evaluate(() => document.getElementById('pitShells').scrollIntoView({ block: 'end' })); await shot('optimale.png');
  check('aucune erreur JavaScript', !errors.length, errors);
  await browser.close();
  process.exit(failed ? 1 : 0);
})();
