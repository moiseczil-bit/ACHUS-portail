import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFile, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { validerConfigurationPublique } from '../js/configuration.js';
import { verifierConnexion } from '../js/diagnostic.js';
import { configurationTest } from './configuration-test.mjs';

const root = resolve(new URL('..', import.meta.url).pathname);
const secretFictif = 'sb_secret_VALEUR_FICTIVE_A_NE_JAMAIS_EXPORTER';
const environnement = {
  ...process.env,
  NEXT_PUBLIC_SUPABASE_URL: configurationTest.supabaseUrl,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: configurationTest.supabasePublishableKey,
  SUPABASE_SERVICE_ROLE_KEY: secretFictif,
  UNE_AUTRE_VARIABLE_PRIVEE: secretFictif
};
function construire(surcharge = {}) {
  return spawnSync(process.execPath, ['scripts/preparer-publication.mjs'], {
    cwd: root, encoding: 'utf8', env: { ...environnement, ...surcharge }
  });
}
for (const surcharge of [
  { NEXT_PUBLIC_SUPABASE_URL: '' },
  { NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: '' },
  { NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: secretFictif },
  { NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'ancienne-cle-jwt-fictive' },
  { NEXT_PUBLIC_SUPABASE_URL: 'http://exemple.invalid' },
  { NEXT_PUBLIC_SUPABASE_URL: 'https://exemple.supabase.co/chemin?valeur=privee' }
]) {
  const resultat = construire(surcharge);
  assert.notEqual(resultat.status, 0, 'Une configuration invalide doit bloquer la publication.');
  assert.ok(!resultat.stderr.includes(secretFictif), 'Une erreur ne doit pas journaliser la valeur fournie.');
}
const publication = construire();
assert.equal(publication.status, 0, publication.stderr);
assert.deepEqual(JSON.parse(await readFile(resolve(root, 'dist/configuration-publique.json'), 'utf8')), configurationTest);
async function verifierSortie(dossier) {
  for (const fichier of await readdir(dossier, { withFileTypes: true })) {
    const chemin = resolve(dossier, fichier.name);
    if (fichier.isDirectory()) await verifierSortie(chemin);
    else assert.ok(!(await readFile(chemin)).includes(Buffer.from(secretFictif)), 'Variable privée exportée dans le site.');
  }
}
await verifierSortie(resolve(root, 'dist'));
assert.throws(() => validerConfigurationPublique({}), /NEXT_PUBLIC_SUPABASE_URL/);
const requetes = [];
const resultats = await verifierConnexion(configurationTest, async (url, options) => {
  requetes.push(url.pathname);
  assert.equal(options.method, 'GET');
  assert.deepEqual(options.headers, { apikey: configurationTest.supabasePublishableKey });
  assert.equal(options.credentials, 'omit');
  return new Response(JSON.stringify(url.pathname.startsWith('/auth/') ? { external: {} } : new Date().toISOString()));
});
assert.ok(resultats.every(r => r.ok));
assert.deepEqual(requetes.sort(), ['/auth/v1/settings', '/rest/v1/rpc/ping']);
for (const status of [401, 403, 404, 503]) {
  const refus = await verifierConnexion(configurationTest, async () => new Response('', { status }));
  assert.ok(refus.every(r => !r.ok && r.message.includes(String(status))));
}
const reseau = await verifierConnexion(configurationTest, async () => { throw new Error(secretFictif); });
assert.ok(reseau.every(r => !r.ok && !r.message.includes(secretFictif)));
const inattendu = await verifierConnexion(configurationTest, async () => new Response('"texte inattendu"'));
assert.ok(inattendu.every(r => !r.ok));
console.log('CONFIGURATION_OK : build, variables manquantes, rejet des clés privées, sortie publique limitée et diagnostic en lecture seule.');
