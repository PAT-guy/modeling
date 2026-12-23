// Tests de bout en bout. Lancer : npm i playwright && npx playwright install chromium && node tests/smoke.js
// CHROMIUM=/chemin/chrome utilise un navigateur déjà installé ; SHOTS=dossier enregistre des captures.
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

  // Cas au résultat connu
  const math = await page.evaluate(() => {
    const t = [{ md: 0, n: 0, e: 0, tvd: 0 }, { md: 100, n: 0, e: 0, tvd: 100 }, { md: 300, n: 160, e: 0, tvd: 200 }];
    wells = { D: { x: 0, y: 0, zt: 0, trajectory: t, samples: [{ z: 100, phi: 0.1 }, { z: 200, phi: 0.2 }, { z: 300, phi: 0.3 }] } };
    const fault = { x1: 0, y1: 0, x2: 0, y2: 100, throwM: 10, throwM2: 30 };
    const inRange = wellSamplesInRange('D', -140, -160).map(s => s.phi);
    wells = {};
    const n = 12, f = [];
    for (let z = 0; z <= n; z++) for (let y = 0; y <= n; y++) for (let x = 0; x <= n; x++) f.push(4 - Math.hypot(x - 6, y - 6, z - 6));
    const p = marchingCubes(f, n, n, n, 0);
    let vol = 0;
    const radii = [];
    for (let i = 0; i < p.length; i += 9) {
      const [a, b, c, d, e, g, h, k, l] = p.slice(i, i + 9).map(v => v - 6);
      vol += (a * (e * l - g * k) - b * (d * l - g * h) + c * (d * k - e * h)) / 6;
      radii.push(Math.hypot(a, b, c));
    }
    const edges = {};
    for (let i = 0; i < p.length; i += 9) {
      const q = [0, 3, 6].map(j => p.slice(i + j, i + j + 3).map(v => v.toFixed(5)).join());
      if (new Set(q).size < 3) continue;
      [[0, 1], [1, 2], [2, 0]].forEach(([a, b]) => { const k = [q[a], q[b]].sort().join('|'); edges[k] = (edges[k] || 0) + 1; });
    }
    return { inRange, mid: faultThrowValueAt(fault, 5, 50), vol: Math.abs(vol), rMin: Math.min(...radii), rMax: Math.max(...radii), open: Object.values(edges).filter(v => v % 2).length };
  });
  check('moyennes de couche en profondeur verticale', math.inRange.length === 1 && math.inRange[0] === 0.2, math.inRange);
  check('rejet de faille interpolé', near(math.mid, 20, 1e-9), math.mid);
  check('isosurface : sphère de rayon 4', near(math.vol, 268.1, 20) && math.rMin > 3.8 && math.rMax < 4.05, math);
  check('isosurface fermée', math.open === 0, math.open);

  await page.evaluate(() => loadDemoChamp()); await page.waitForTimeout(900);
  const demo = await page.evaluate(() => {
    const box = computeReferenceBox(), out = { x: [], y: [] };
    [0, 1].forEach(i => [0, 1].forEach(j => [0, 1].forEach(k => {
      const v = new THREE.Vector3(i ? box.max.x : box.min.x, j ? box.max.y : box.min.y, k ? box.max.z : box.min.z).project(camera);
      out.x.push(v.x); out.y.push(v.y);
    })));
    const bad = [], dev = [];
    Object.entries(wells).forEach(([n, w]) => {
      const t = w.trajectory && w.trajectory.length > 1 ? w.trajectory : null, d = w.samples.map(s => sampleTVD(w, s));
      if (t) { dev.push(n); if (Math.max(...w.samples.map(s => s.z)) > t[t.length - 1].md) bad.push(n); }
      if (Math.min(...d) < 650 || Math.max(...d) > 1100) bad.push(n + ':' + Math.min(...d) + '-' + Math.max(...d));
    });
    return { bad, dev: dev.length, x: [Math.min(...out.x), Math.max(...out.x)], y: [Math.min(...out.y), Math.max(...out.y)] };
  });
  check('14 puits déviés, tous dans la même tranche de profondeur', demo.dev === 14 && !demo.bad.length, demo);
  if (process.env.SHOTS) console.log('cadrage', demo.x, demo.y);
  check('champ entier dans la vue et centré', demo.x[0] > -0.95 && demo.x[1] < 0.95 && demo.y[0] > -0.95 && demo.y[1] < 0.95 && Math.abs(demo.y[0] + demo.y[1]) < 0.1 && Math.abs(demo.x[0] + demo.x[1]) < 0.1, demo);
  await shot('vue-3d.png');

  const tabs = await page.evaluate(() => [...document.querySelectorAll('.ribbon-tab[data-target]')].map(b => b.dataset.target));
  const wrong = [];
  for (const t of tabs) {
    const g = await page.evaluate(t => document.querySelector(`.ribbon-tab[data-target="${t}"]`).closest('.ribbon-dropdown').dataset.group, t);
    await page.click(`.ribbon-group-btn[data-group="${g}"]`);
    await page.click(`.ribbon-tab[data-target="${t}"]`);
    const vis = await page.evaluate(() => [...document.querySelectorAll('.sidebar > details.panel')].filter(d => d.offsetHeight > 0).map(d => d.id));
    if (vis.join() !== t) wrong.push([t, vis]);
  }
  check(`${tabs.length} rubriques, un seul panneau visible à la fois`, !wrong.length, wrong);

  await page.fill('#navSearch', 'pepite'); await page.click('#navSearchResults .ribbon-tab');
  check('recherche dans les réglages, sans accents', await page.evaluate(() => document.getElementById('panelInterp').open));

  await page.evaluate(() => autoSection('x')); await page.waitForTimeout(200);
  const sec = await page.evaluate(() => ({ open: document.getElementById('sectionOverlay').classList.contains('open'), msg: document.getElementById('sectionStatus').textContent,
    jump: (() => { const g = Object.values(layerGridData).find(Boolean); return Math.abs(gridValueAt(g, g.topYArr, 699799, 6862000) - gridValueAt(g, g.topYArr, 699801, 6862000)); })() }));
  check('coupe entre puits', sec.open && /8 puits/.test(sec.msg), sec);
  check('décalage net au passage de la faille', sec.jump > 10, sec.jump);
  await shot('coupe.png');
  await page.evaluate(() => closeSection());

  await page.evaluate(() => {
    openPanelById('panelOreBody');
    const set = (i, v) => { document.getElementById(i).value = v; };
    set('newObIndicatorMode', 'grade'); set('newObGradeCutoff', '0.15'); set('newObSearchRadius', '700'); set('newObPrice', '10');
    addOreBody(); set('newObRenderMode', 'isosurface'); set('newObName', 'Iso'); addOreBody();
  });
  const ob = await page.evaluate(() => oreBodySummaries().map(s => ({ n: s.cache.count, cell: s.cache.cellSizeReal, vol: s.volume_m3, r: s.range })));
  check('corps minéralisés : blocs fins et fourchette ordonnée', ob.length === 2 && ob.every(o => o.cell.v < 40 && o.n > 5 && o.r && o.r.vol.p90 < o.r.vol.p50 && o.r.vol.p50 < o.r.vol.p10), ob);
  const top = await page.evaluate(() => { const lim = Math.max(...sampleWorldPositions().map(s => s.v)); return oreBodies.map(o => { oreBodyMeshes[o.id].updateMatrixWorld(); const c = oreBodyVoxelCache[o.id]; return c.cells ? Math.max(...c.cells.map(k => k.cv)) - lim : new THREE.Box3().setFromObject(oreBodyMeshes[o.id]).max.y * 500 / exag - lim; }); });
  check('corps minéralisés : rien au-dessus des sondages', top.every(v => v < 0), top);
  await shot('corps.png');
  const rep = await page.evaluate(() => { const a = activeLayersForReport(), c = buildFieldReportCanvas(a); return [c.width, c.height, c.toDataURL('image/png')]; });
  if (process.env.SHOTS) require('fs').writeFileSync(path.join(process.env.SHOTS, 'rapport.png'), Buffer.from(rep[2].split(',')[1], 'base64'));
  check('rapport de champ', rep[1] > 500, rep.slice(0, 2));
  const rt = await page.evaluate(() => { const s = JSON.parse(JSON.stringify(collectAppState())); applyAppState(s, { silent: true }); return [Object.keys(wells).length, oreBodies.length, layers.length]; });
  check('sauvegarde puis rechargement', rt.join() === '44,2,6', rt);

  await page.click('[onclick="togglePresentMode()"]');
  check('mode présentation', await page.evaluate(() => !document.querySelector('.sidebar').offsetHeight && document.getElementById('presentExit').offsetHeight > 0));
  await page.keyboard.press('Escape');
  await page.evaluate(() => setLanguage('en'));
  check('anglais', (await page.textContent('[data-target="panelSection"]')).includes('section'));
  for (const f of ['loadDemoNappe', 'loadDemoGisement', 'loadExample', 'loadStratigraphicExample']) { await page.evaluate(f => window[f](), f); await page.waitForTimeout(400); }
  check('aucune erreur JavaScript', !errors.length, errors);
  await browser.close();
  process.exit(failed ? 1 : 0);
})();
