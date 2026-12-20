import { chargerConfiguration } from './configuration.js';

export async function verifierConnexion(configuration, requete = fetch) {
  const controles = [
    { nom: 'Service d’authentification', chemin: '/auth/v1/settings', valide: v => v && typeof v === 'object' && !Array.isArray(v) },
    { nom: 'Base de données (fonction ping)', chemin: '/rest/v1/rpc/ping', valide: v => typeof v === 'string' && Number.isFinite(Date.parse(v)) }
  ];
  return Promise.all(controles.map(async controle => {
    const annulation = new AbortController(); const timer = setTimeout(() => annulation.abort(), 10000);
    try {
      const reponse = await requete(new URL(controle.chemin, configuration.supabaseUrl), {
        method: 'GET', headers: { apikey: configuration.supabasePublishableKey },
        credentials: 'omit', cache: 'no-store', signal: annulation.signal
      });
      if (!reponse.ok) return { nom: controle.nom, ok: false, message: `Échec HTTP ${reponse.status}.` };
      if (!controle.valide(await reponse.json())) return { nom: controle.nom, ok: false, message: 'Réponse inattendue.' };
      return { nom: controle.nom, ok: true, message: 'Accessible.' };
    } catch { return { nom: controle.nom, ok: false, message: 'Service injoignable ou délai dépassé. Vérifiez le réseau et l’état du projet Supabase.' }; }
    finally { clearTimeout(timer); }
  }));
}

if (typeof document !== 'undefined') {
  const etat = document.getElementById('diagnostic-etat');
  const details = document.getElementById('diagnostic-details');
  const bouton = document.getElementById('diagnostic-reessayer');
  async function lancer() {
    bouton.disabled = true; details.replaceChildren(); etat.textContent = 'Vérification en cours…';
    try {
      const configuration = await chargerConfiguration();
      const resultats = await verifierConnexion(configuration);
      for (const resultat of resultats) {
        const ligne = document.createElement('li');
        ligne.textContent = `${resultat.nom} : ${resultat.message}`;
        details.append(ligne);
      }
      etat.textContent = resultats.every(r => r.ok) ? 'Connexion Supabase fonctionnelle.' : 'Connexion Supabase à vérifier.';
    } catch (e) { etat.textContent = e.message; }
    finally { bouton.disabled = false; }
  }
  bouton.addEventListener('click', lancer);
  void lancer();
}
