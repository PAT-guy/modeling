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

  // Scènes de démonstration : le modèle reconstruit est comparé à la géologie qui a servi à créer les données
  for (const id of ['nappe', 'fosse', 'carriere', 'filon', 'cheminee', 'gisement', 'anticlinal']) {
    await page.evaluate(id => loadDemoScene(id), id); await page.waitForTimeout(500);
    const s = await page.evaluate(id => {
      const d = DEMO_SCENES[id], err = [], cross = [];
      for (let x = -d.W * 0.9; x <= d.W * 0.9; x += d.W / 23) for (let y = -d.H * 0.9; y <= d.H * 0.9; y += d.H / 9) {
        if ((d.faults || []).some(f => Math.abs(x - f.x) < d.W / 15)) continue;
        const z = d.z(x, y);
        layers.forEach((l, i) => {
          const g = layerGridData[l.id], t = gridValueAt(g, g.topYArr, center.x + x, center.y + y), b = gridValueAt(g, g.btmYArr, center.x + x, center.y + y);
          err.push(Math.abs(t - z[i]), Math.abs(b - z[i + 1]));
          if (i) { const p = layerGridData[layers[i - 1].id]; cross.push(Math.abs(gridValueAt(p, p.btmYArr, center.x + x, center.y + y) - t)); }
        });
      }
      const H = d.z(0, 0)[0] - d.z(0, 0)[d.layers.length], el = renderer.domElement, xs = [], ys = [];
      const see = v => { v.project(camera); xs.push(v.x); ys.push(v.y); };
      const box = new THREE.Box3(); Object.values(layerMeshes).forEach(m => m && box.union(new THREE.Box3().setFromObject(m)));
      [box.min.x, box.max.x].forEach(x => [box.min.y, box.max.y].forEach(y => [0, box.max.z].forEach(z => see(new THREE.Vector3(x, y, z)))));
      const lb = cutFace.userData.labelBox; see(lb.min.clone()); see(lb.max.clone());
      const card = document.getElementById('sceneCard'), low = 1 - 2 * (card.offsetTop + card.offsetHeight) / el.clientHeight;
      return { mean: err.reduce((a, b) => a + b) / err.length / H, cross: Math.max(...cross) / H, x: [Math.min(...xs), Math.max(...xs)], y: [Math.min(...ys), Math.max(...ys)], low, names: cutFace.userData.labels.children.length, n: layers.length, dev: Object.values(wells).filter(w => w.trajectory).length };
    }, id);
    check(id + ' : couches fidèles et jointives', s.mean < 0.01 && s.cross < 0.03, s);
    check(id + ' : bloc et noms entiers dans la vue, sous le texte', s.x[0] > -1 && s.x[1] < 1 && s.y[0] > -1 && s.y[1] < s.low + 0.12 && s.names >= s.n, s);
    await shot('scene-' + id + '.png');
    if (id === 'fosse') {
      const j = await page.evaluate(() => layers.slice(1, 4).map(l => { const g = layerGridData[l.id], at = x => gridValueAt(g, g.topYArr, center.x + x, center.y), z = x => DEMO_SCENES.fosse.z(x, 0)[layers.indexOf(l)]; return [at(-851) - at(-849), z(-851) - z(-849)]; }));
      check('rejet de faille compté une seule fois', j.every(([a, b]) => near(a, b, 25)), j);
    }
    if (id === 'gisement') {
      const o = await page.evaluate(() => {
        let v = 0; const d = DEMO_SCENES.gisement;
        for (let x = -250; x < 290; x += 5) for (let y = -200; y < 200; y += 5) for (let z = 5; z < 380; z += 5) if (d.grade(x, y, z) > d.ore.cutoff) v += 125;
        return { ratio: oreBodySummaries()[0].volume_m3 / v, range: oreBodySummaries()[0].range };
      });
      check('gisement : volume retrouvé à 25 % près', near(o.ratio, 1, 0.25), o);
    }
  }
  const oil = await page.evaluate(() => {
    const w = wells['AN-15H'], g = layerGridData[layers[3].id], l = w.samples.filter(s => s.z > 860 && s.z < 1860);
    const inside = l.filter(s => { const o = trajectoryOffsetAt(w.trajectory, s.z), z = w.zt - sampleTVD(w, s); return z < gridValueAt(g, g.topYArr, w.x + o.e, w.y + o.n) + 5 && z > gridValueAt(g, g.btmYArr, w.x + o.e, w.y + o.n) - 5; }).length;
    const full = layerStats[layers[3].id].bulkVolume_m3; layerVolParams[layers[3].id].owc = null; refreshActiveReservoirs();
    const all = layerStats[layers[3].id].bulkVolume_m3; layerVolParams[layers[3].id].owc = -830; refreshActiveReservoirs();
    return { inside: inside / l.length, share: full / all };
  });
  check('anticlinal : puits horizontal dans le réservoir', oil.inside > 0.97, oil);
  check('anticlinal : seul le volume au-dessus du contact est compté', oil.share > 0.2 && oil.share < 0.9, oil);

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
  const sec = await page.evaluate(() => ({ open: document.getElementById('sectionOverlay').classList.contains('open'), msg: document.getElementById('sectionStatus').textContent }));
  check('coupe entre puits', sec.open && /\d+ puits/.test(sec.msg), sec);
  await shot('coupe.png');
  await page.evaluate(() => closeSection());

  await page.evaluate(() => {
    openPanelById('panelOreBody');
    const set = (i, v) => { document.getElementById(i).value = v; };
    set('newObIndicatorMode', 'grade'); set('newObGradeCutoff', '0.15'); set('newObSearchRadius', '700'); set('newObPrice', '10'); set('newObShape', 'amas');
    addOreBody(); set('newObRenderMode', 'isosurface'); set('newObName', 'Iso'); addOreBody();
  });
  const ob = await page.evaluate(() => oreBodySummaries().map(s => ({ n: s.cache.count, cell: s.cache.cellSizeReal, vol: s.volume_m3, r: s.range })));
  check('corps minéralisés : blocs fins et fourchette ordonnée', ob.length === 2 && ob.every(o => o.cell.v < 80 && o.n > 5 && o.r && o.r.vol.p90 < o.r.vol.p50 && o.r.vol.p50 < o.r.vol.p10), ob);
  const top = await page.evaluate(() => { const lim = Math.max(...sampleWorldPositions().map(s => s.v)); return oreBodies.map(o => { oreBodyMeshes[o.id].updateMatrixWorld(); const c = oreBodyVoxelCache[o.id]; return c.cells ? Math.max(...c.cells.map(k => k.cv)) - lim : new THREE.Box3().setFromObject(oreBodyMeshes[o.id]).max.y * 500 / exag - lim; }); });
  check('corps minéralisés : rien au-dessus des sondages', top.every(v => v < 0), top);
  await shot('corps.png');
  const rep = await page.evaluate(() => { const a = activeLayersForReport(), c = buildFieldReportCanvas(a); return [c.width, c.height, c.toDataURL('image/png')]; });
  if (process.env.SHOTS) require('fs').writeFileSync(path.join(process.env.SHOTS, 'rapport.png'), Buffer.from(rep[2].split(',')[1], 'base64'));
  check('rapport de champ', rep[1] > 500, rep.slice(0, 2));
  const rt = await page.evaluate(() => { const s = JSON.parse(JSON.stringify(collectAppState())); applyAppState(s, { silent: true }); return [Object.keys(wells).length, oreBodies.length, layers.length]; });
  check('sauvegarde puis rechargement', rt.join() === '17,2,6', rt);

  await page.click('[onclick="togglePresentMode()"]');
  check('mode présentation', await page.evaluate(() => !document.querySelector('.sidebar').offsetHeight && document.getElementById('presentExit').offsetHeight > 0));
  await page.keyboard.press('Escape');
  await page.evaluate(() => setLanguage('en'));
  check('anglais', (await page.textContent('[data-target="panelSection"]')).includes('section'));
  await page.evaluate(() => loadDemoScene('gisement'));
  check('texte de scène en anglais', (await page.textContent('#sceneCard')).includes('Copper'));
  // Forages venus d'un autre outil : or en g/t, un trou vertical et un incliné vers l'est.
  const holes = [[0, 0, 0, 90], [100, 0, 90, 60], [0, 100, 0, 90]].map(([x, y, azimut, plongee], i) => ({ nom: 'F' + i, x, y, z: 300, azimut, plongee,
    echantillons: Array.from({ length: 20 }, (_, k) => ({ m: k * 10, roche: 'Skarn', teneurs: [k > 5 && k < 12 ? 4 : 0.1] })) }));
  const given = { format: 'geomodeler-forages', version: 1, source: 'Test <b>', titre: 'Essai', densite: 2.7, substances: [{ nom: 'Or', unite: 'g/t', coupure: 1, couleur: '#ffeb3c' }], roches: { Skarn: '#b0603a' }, forages: holes, relief: [] };
  const got = await page.evaluate(d => {
    openForages(d);
    const end = sampleWorldPositions().filter(s => s.well === 'F1').pop(), o = oreBodySummaries()[0];
    let refused = false; try { openForages({ version: 1, forages: [] }); } catch (e) { refused = Object.keys(wells).length === 3; }
    return { n: Object.keys(wells).length, x: end.x, y: end.y, v: end.v, grade: o && formatGrade(o.cache.avgGrade, 'gt'), color: colorForLitho('Skarn'), html: document.querySelector('#sceneCard p').innerHTML.includes('Test &lt;b&gt;'), refused };
  }, given);
  check('forages reçus : position, teneur, couleur, texte neutralisé', got.n === 3 && Math.abs(got.x - 195) < 0.5 && Math.abs(got.y) < 0.5 && Math.abs(got.v - (300 - 190 * Math.sin(Math.PI / 3))) < 0.5 && got.grade === '4.0 g/t' && got.color === '#b0603a' && got.html && got.refused, got);
  // Prochains forages : sur une surface connue, le plan doit réduire le doute annoncé, dans la zone, et mieux qu'au hasard.
  const plan = await page.evaluate(() => {
    let s = 11; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, f = (x, y) => 40 * Math.sin(x / 300) + 25 * Math.cos(y / 260);
    const keep = drillPoints, mk = () => { const x = rnd() * 2000, y = rnd() * 1500; return { well: 'w', x, y, val: f(x, y) }; };
    let before = 0, planned = 0, random = 0, in2 = 0, n = 0, ok = true;
    for (let t = 0; t < 8; t++) {
      const pts = Array.from({ length: 14 }, mk); drillPoints = () => pts.map(p => ({ ...p }));
      const r = computeDrillPlan('top:x', 3), g = r.fine.list.filter(q => q.x > 0 && q.x < 2000 && q.y > 0 && q.y < 1500);
      const err = P => { const m = fitDrillModel(P); return Math.sqrt(g.reduce((a, q) => a + (drillPredict(m, P, m.L, q.x, q.y, m.u).mean - f(q.x, q.y)) ** 2, 0) / g.length); };
      before += err(pts); planned += err(pts.concat(r.picks.map(q => ({ x: q.x, y: q.y, val: f(q.x, q.y) })))); random += (err(pts.concat([mk(), mk(), mk()])) + err(pts.concat([mk(), mk(), mk()]))) / 2;
      g.forEach(q => { n++; if (Math.abs(q.mean - f(q.x, q.y)) < 2 * q.before) in2++; });
      ok = ok && r.picks.length === 3 && r.avg1 < r.avg0 && r.picks[0].cut < r.picks[2].cut && r.fine.list.every(q => q.after <= q.before + 1e-6);
    }
    drillPoints = keep;
    return { ok, before, planned, random, in2: in2 / n };
  });
  check('prochains forages : mieux que le hasard, fourchette tenue', plan.ok && plan.planned < plan.before && plan.planned < plan.random && plan.in2 > 0.9, plan);
  await page.evaluate(() => { setLanguage('fr'); loadDemoScene('gisement'); openPanelById('panelForer'); }); await page.waitForTimeout(400);
  const drill = await page.evaluate(() => ({ target: document.getElementById('drillTarget').value, picks: drillPlan.picks.length, marks: drillLabels.children.length, few: computeDrillPlan('top:absent', 3).error }));
  check('prochains forages : gisement visé en premier, repères 3D', drill.target === 'ore:B1' && drill.picks === 3 && drill.marks === 3 && drill.few === 'few', drill);
  await shot('forer.png');
  await page.evaluate(() => { document.getElementById('clipEnabled').checked = false; onClipChange(); undoLastAction && undoLastAction(); }); await page.waitForTimeout(300);
  check('aucune erreur JavaScript', !errors.length, errors);
  await browser.close();
  process.exit(failed ? 1 : 0);
})();
