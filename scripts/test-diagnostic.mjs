// Navigateur et API fictive : aucun accès aux données ou à l’authentification réelle.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { resolve, extname } from 'node:path';
import { chromium } from 'playwright';

const root = resolve(new URL('..', import.meta.url).pathname);
const sortie = resolve(root, 'dist');
const serveur = createServer(async (req, res) => {
  try {
    const chemin = resolve(sortie, '.' + new URL(req.url, 'http://localhost').pathname);
    if (!chemin.startsWith(sortie + '/')) return res.writeHead(403).end();
    res.setHeader('Content-Type', ({ '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' })[extname(chemin)] || 'application/octet-stream');
    res.end(await readFile(chemin));
  } catch { res.writeHead(404).end(); }
});
await new Promise(ok => serveur.listen(0, '127.0.0.1', ok));
const url = 'http://127.0.0.1:' + serveur.address().port;
const navigateur = await chromium.launch({ headless: true, args: ['--no-sandbox'],
  ...(process.env.ACHUS_CHROMIUM_PATH ? { executablePath: process.env.ACHUS_CHROMIUM_PATH } : {}) });
try {
  for (const mode of ['succes', 'cle-refusee', 'ping-indisponible', 'reseau', 'configuration-absente']) {
    const contexte = await navigateur.newContext({ viewport: { width: 390, height: 844 }, locale: 'fr-HT' });
    const page = await contexte.newPage(); const erreurs = []; const requetes = [];
    page.on('pageerror', e => erreurs.push(e.message));
    if (mode === 'configuration-absente') await page.route('**/configuration-publique.json', route => route.fulfill({ status: 404, body: '' }));
    await page.route('https://**/*', route => {
      const req = route.request(); const chemin = new URL(req.url()).pathname; requetes.push(chemin);
      assert.equal(req.method(), 'GET');
      assert.ok(['/auth/v1/settings', '/rest/v1/rpc/ping'].includes(chemin));
      if (mode === 'reseau') return route.abort();
      const status = mode === 'cle-refusee' ? 401 : mode === 'ping-indisponible' && chemin.includes('/rpc/') ? 503 : 200;
      return route.fulfill({ status, headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' },
        body: JSON.stringify(chemin.includes('/auth/') ? { external: {} } : new Date().toISOString()) });
    });
    await page.goto(url + '/diagnostic.html');
    const attendu = mode === 'succes' ? 'Connexion Supabase fonctionnelle.' : mode === 'configuration-absente' ? 'Configuration du portail indisponible.' : 'Connexion Supabase à vérifier.';
    await page.getByRole('status').getByText(attendu, { exact: mode !== 'configuration-absente' }).waitFor();
    assert.equal(await page.getByRole('button', { name: 'Vérifier à nouveau' }).isEnabled(), true);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    const texte = await page.locator('body').innerText();
    assert.ok(!texte.includes('sb_publishable_') && !texte.includes('sb_secret_'));
    assert.deepEqual(erreurs, []);
    assert.equal(requetes.length, mode === 'configuration-absente' ? 0 : 2);
    if (mode === 'succes') {
      await page.getByRole('button', { name: 'Vérifier à nouveau' }).click();
      await page.getByRole('status').getByText(attendu, { exact: true }).waitFor();
      await mkdir(resolve(root, 'test-results'), { recursive: true });
      await page.screenshot({ path: resolve(root, 'test-results/diagnostic-mobile.png'), fullPage: true });
    }
    await contexte.close();
  }
  console.log('DIAGNOSTIC_OK : succès, clé refusée, ping indisponible, réseau, configuration absente et affichage mobile.');
} finally { await navigateur.close(); await new Promise(ok => serveur.close(ok)); }
