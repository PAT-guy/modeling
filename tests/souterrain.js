// Dessin libre et mine souterraine. Indépendant des autres suites : elles se lancent en même temps.
// Lancer : node tests/souterrain.js (mêmes options CHROMIUM et SHOTS que smoke.js).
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

  // Volumes dessinés, comparés à la formule exacte (bouts refermés compris).
  const vol = await page.evaluate(() => {
    loadDemoScene('gisement'); const ob = oreBodies[0], out = {}, ring = (r, s, v) => Array.from({ length: 48 }, (_, i) => [s + r * Math.cos(i * Math.PI / 24), v + r * Math.sin(i * Math.PI / 24)]);
    initDraw(ob); ob.shape = 'libre'; ob.draw.gap = 60;
    const box = (s0, s1, v0, v1) => [[s0, v0], [s1, v0], [s1, v1], [s0, v1]];
    const run = (name, az, polys, exact) => {
      ob.draw.az = az; ob.draw.polys = polys; rebuildOreBody(ob); const c = oreBodyVoxelCache.B1, t = fieldTriangles(c), edges = new Map(); let mesh = 0;
      for (let k = 0; k < t.length; k += 9) {
        const p = [0, 3, 6].map(d => [t[k + d] - c.minX, t[k + d + 1] - c.minY, t[k + d + 2] - c.minV]); mesh += (p[0][0] * (p[1][1] * p[2][2] - p[1][2] * p[2][1]) - p[0][1] * (p[1][0] * p[2][2] - p[1][2] * p[2][0]) + p[0][2] * (p[1][0] * p[2][1] - p[1][1] * p[2][0])) / 6;
        const n = p.map(q => q.map(v => Math.round(v * 1e4)).join()); if (new Set(n).size < 3) continue; [0, 1, 2].forEach(i => { const a = n[i], b = n[(i + 1) % 3]; edges.set(a + '|' + b, (edges.get(a + '|' + b) || 0) + 1); });
      }
      const M = buildGroundModel('auto'), i = M.mats.findIndex(m => m.id === 'B1'), h = 3; let block = 0;
      for (let x = c.minX + h / 2; x < c.minX + c.nx * c.cellSizeReal.x; x += h) for (let y = c.minY + h / 2; y < c.minY + c.ny * c.cellSizeReal.y; y += h) (M.column(x, y) || []).forEach(s => { if (s.m === i) block += (s.top - s.btm) * h * h; });
      let open = 0; edges.forEach((n, e) => { const [a, b] = e.split('|'); if ((edges.get(b + '|' + a) || 0) !== n) open++; });
      out[name] = [c.volume / exact, Math.abs(mesh) / exact, block / exact, open];
    };
    const g = Math.min(...Object.values(wells).map(w => w.zt)) - 150;
    run('dalle', 90, [-60, 0, 60].map(o => ({ o, pts: box(-100, 100, g - 20, g + 20) })), 200 * 40 * 120 + 2 * 30 * 40 * (200 / 2 - 40 / 6));
    run('tronc de cône penché', 0, [{ o: -60, pts: ring(30, -40, g - 20) }, { o: 60, pts: ring(60, 40, g + 10) }], Math.PI * (120 / 3 * (900 + 1800 + 3600) + 60 / 3 * (900 + 3600)));
    run('filon mince', 135, [0, 60].map(o => ({ o, pts: [[-150, g + 60], [150, g - 60], [150, g - 72], [-150, g + 48]] })), 300 * 12 * 60 + 2 * 30 * 300 * 12 / 2);
    run('deux morceaux', 90, [0, 60].flatMap(o => [{ o, g: 0, pts: box(-120, -60, g - 30, g) }, { o, g: 1, pts: box(60, 120, g - 70, g - 40) }]), 2 * (60 * 30 * 60 + 2 * 30 * 30 * (60 / 2 - 30 / 6)));
    return out;
  });
  Object.entries(vol).forEach(([k, v]) => check('dessin, ' + k + ' : volume exact, identique en 3D et dans les colonnes, coque fermée', v.slice(0, 3).every(r => near(r, 1, k === 'filon mince' ? 0.05 : 0.025)) && v[3] === 0, v));

  // Dessin à la souris, puis déplacement, annulation et relecture.
  await page.evaluate(() => { loadDemoScene('gisement'); setOreShape('B1', 'libre'); });
  const empty = await page.evaluate(() => ({ open: document.getElementById('drawOverlay').classList.contains('open'), body: !!oreBodyVoxelCache.B1 }));
  const rect = await page.locator('#drawCanvas').boundingBox();
  const corners = await page.evaluate(() => { const V = drawing.view, v = Object.values(wells).map(w => w.zt).reduce((a, b) => Math.min(a, b)); return [[-90, v - 60], [90, v - 60], [90, v - 130], [-90, v - 130]].map(p => [V.px(p[0]), V.py(p[1])]); });
  for (const p of corners.concat([corners[0]])) await page.mouse.click(rect.x + p[0], rect.y + p[1]);
  const drawn = await page.evaluate(() => ({ n: oreBodies[0].draw.polys.length, pts: oreBodies[0].draw.polys[0] && oreBodies[0].draw.polys[0].pts.length, v: oreBodyVoxelCache.B1 && oreBodyVoxelCache.B1.volume }));
  check('dessin : quatre clics et la fermeture donnent un corps', empty.open && !empty.body && drawn.n === 1 && drawn.pts === 4 && drawn.v > 0, { empty, drawn });
  const moved = await (async () => { const [x, y] = corners[1]; const q = await page.evaluate(() => { const V = drawing.view, p = oreBodies[0].draw.polys[0].pts[1]; return [V.px(p[0]), V.py(p[1])]; }); await page.mouse.move(rect.x + q[0], rect.y + q[1]); await page.mouse.down(); await page.mouse.move(rect.x + q[0] + 60, rect.y + q[1] - 20, { steps: 4 }); await page.mouse.up(); return page.evaluate(() => oreBodyVoxelCache.B1.volume); })();
  await page.evaluate(() => { moveDraw(1); }); await shot('dessin.png');
  const back = await page.evaluate(() => { undoLastAction(); const v = oreBodyVoxelCache.B1.volume; const s = JSON.parse(JSON.stringify(collectAppState())); applyAppState(s, { silent: true }); const w = oreBodyVoxelCache.B1.volume; closeDraw(); return [v, w]; });
  check('dessin : un point déplacé change le volume, annuler le rend, la sauvegarde aussi', moved > drawn.v * 1.05 && near(back[0], drawn.v, 1) && near(back[1], drawn.v, 1), { drawn, moved, back });
  const copy = await page.evaluate(() => { loadDemoScene('filon'); const v = oreBodyVoxelCache.B1.volume; setOreShape('B1', 'libre'); copyShapeToDraw(); const c = oreBodyVoxelCache.B1, parts = new Set(oreBodies[0].draw.polys.map(p => p.g)).size; const t = performance.now(); drawnBody(oreBodies[0]); closeDraw(); return { r: c.volume / v, parts, caught: c.caught, ms: performance.now() - t }; });
  check('dessin : reprendre un filon faillé garde ses deux morceaux et ses forages', copy.parts === 2 && copy.caught > 0.95 && near(copy.r, 1, 0.12), copy);
  console.log('     recalcul du dessin : ' + Math.round(copy.ms) + ' ms');

  // Mine : dalle de volume connu, tout rentable et galeries gratuites.
  const slab = await page.evaluate(() => {
    loadDemoScene('gisement'); const ob = oreBodies[0], g = Math.min(...Object.values(wells).map(w => w.zt)) - 150; initDraw(ob); ob.shape = 'libre'; ob.draw.gap = 60;
    ob.draw.polys = [-60, 0, 60].map(o => ({ o, pts: [[-100, g - 20], [100, g - 20], [100, g + 20], [-100, g + 20]] })); rebuildOreBody(ob);
    const V = oreBodyVoxelCache.B1.volume, base = { mats: ['B1'], level: 20, minW: 0, crown: 0, extraction: 75, devCost: 0, prices: { B1: 1e9 } }, a = computeUg(readUg({ ...base, dil: 0 }), null), b = computeUg(readUg({ ...base, dil: 1 }), null);
    const t = fieldTriangles(oreBodyVoxelCache.B1); let S = 0; for (let k = 0; k < t.length; k += 9) { const u = [0, 1, 2].map(i => t[k + 3 + i] - t[k + i]), w = [0, 1, 2].map(i => t[k + 6 + i] - t[k + i]); S += Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]) / 2; }
    const out = { ore: a.ore / (V * ob.density * 0.75), none: a.waste, waste: b.waste / (S * b.M.mats[0].density * 0.75), thick: a.thick / (2 * V / S) };
    ob.draw.polys.forEach(p => p.pts.forEach(q => q[1] += 0)); const cut = computeUg(readUg({ ...base, dil: 0, crown: 150 }), null); out.crown = cut.order.every(s => s.t <= cut.M.ground.at(s.x, s.y) - 145); out.less = cut.ore < a.ore; return out;
  });
  check('mine : tonnage et stérile exacts sur une dalle connue', near(slab.ore, 1, 0.03) && slab.none < 1 && near(slab.waste, 1, 0.05) && near(slab.thick, 1, 0.03), slab);
  check('mine : rien dans la roche laissée sous la surface', slab.crown && slab.less, slab);
  const tree = await page.evaluate(() => { const s = (x, y, gain) => ({ x, y, gain }), a = stopeTree([s(0, 0, 100), s(10, 0, 5), s(20, 0, 50), s(0, 40, 30)], 1); return { n: a.stopes.length, length: a.length, gain: a.gain }; });
  check('mine : galerie gardée si elle mène à du rentable, coupée sinon', tree.n === 3 && tree.length === 20 && tree.gain === 135, tree);
  for (const id of ['gisement', 'cheminee', 'filon']) {
    await page.evaluate(id => { loadDemoScene(id); openPanelById('panelUg'); proposeUg(); }, id); await page.waitForFunction(() => ugRun && !ugRun.error, null, { timeout: 20000 });
    const o = await page.evaluate(() => {
      const r = ugRun, tons = r.ore, gain = r.levels.reduce((a, l) => a + l.net, 0) - r.rampM * ug.devCost, apart = r.order.every(s => Math.hypot(Math.max(s.x0 - r.ramp.x, 0, r.ramp.x - s.x1), Math.max(s.y0 - r.ramp.y, 0, r.ramp.y - s.y1)) > RAMP.radius);
      const drawn = !!ugMesh, st = JSON.parse(JSON.stringify(collectAppState())); applyAppState(st, { silent: true }); const again = ugRun.profit; delete st.ug; applyAppState(st, { silent: true }); const old = ug === null && !ugMesh; undoStack.length = 0;
      ug = readUg({ ...r.u, mineCost: r.u.mineCost * 3 }); buildCutFace(); const dear = ugRun.error ? 0 : ugRun.ore; ug = readUg({ ...r.u, prices: { B1: 1 } }); buildCutFace(); const poor = ugRun.error, clean = !ugMesh;
      ug = readUg(r.u); pit = readPit({ ...PIT_DEFAULTS, auto: true, factor: 0.4, mats: ['B1'], poly: [] }); buildCutFace(); const P = pitRun.error ? null : pitRun, under = !P || ugRun.error ? null : ugRun.order.every(s => s.t <= P.surface(s.x, s.y) - ug.crown + 15), lessUnder = ugRun.error || ugRun.ore < tons; pit = null; buildCutFace();
      return { sum: gain / r.profit, apart, drawn, again: again / r.profit, old, dear: dear / tons, poor, clean, under, lessUnder, share: r.ore / r.inOre, ex: ug.extraction / 100, wide: document.querySelector('#ugResult table').scrollWidth - document.getElementById('ugResult').clientWidth, mats: document.getElementById('ugMats').scrollWidth - document.getElementById('ugMats').clientWidth };
    });
    check(id + ' : mine cohérente, rampe hors des chantiers, relue à l\'identique, ancienne sauvegarde sans mine', near(o.sum, 1, 1e-9) && o.apart && o.drawn && near(o.again, 1, 1e-9) && o.old && o.share <= o.ex + 1e-6 && o.wide <= 0 && o.mats <= 0, o);
    check(id + ' : moins de minerai si les coûts triplent, rien si le prix s\'effondre, tout sous la fosse', o.dear < 1 && o.poor === 'poor' && o.clean && o.under !== false && o.lessUnder, o);
    await shot('mine_' + id + '.png');
  }
  const half = await page.evaluate(() => { const n = () => ugMesh.children[0].count, all = n(); document.getElementById('ugPhase').value = 50; applyUg(); return n() / all; });
  const [file] = await Promise.all([page.waitForEvent('download'), page.click('#panelUg button[onclick="exportUg()"]')]);
  check('mine : avancement dans le temps et tableau par niveau', half > 0.2 && half < 0.8 && file.suggestedFilename() === 'geomodeler-souterrain.csv', half);
  await page.evaluate(() => { document.getElementById('langBtnEn') && document.getElementById('langBtnEn').click(); deleteUg(); });
  check('mine : supprimée proprement', await page.evaluate(() => ug === null && !ugMesh && !document.getElementById('ugResult').innerHTML), null);
  check('aucune erreur JavaScript', !errors.length, errors);
  await browser.close();
  process.exit(failed ? 1 : 0);
})();
