// Seules l’URL et la clé PUBLIQUE sont distribuées au navigateur.
export class ErreurConfiguration extends Error {}

export function validerConfigurationPublique(configuration) {
  const url = configuration?.supabaseUrl;
  const cle = configuration?.supabasePublishableKey;
  let adresse;
  try { adresse = new URL(url); } catch { /* Message volontairement sans valeur. */ }
  if (!adresse || adresse.protocol !== 'https:' || !/^[a-z0-9-]+\.supabase\.co$/.test(adresse.hostname)
      || adresse.username || adresse.password || adresse.port || adresse.search || adresse.hash
      || !['', '/'].includes(adresse.pathname)) {
    throw new ErreurConfiguration('Configuration manquante ou invalide : NEXT_PUBLIC_SUPABASE_URL.');
  }
  // Refuser les clés secrètes et les anciennes clés JWT : seule la publishable est attendue.
  if (typeof cle !== 'string' || !/^sb_publishable_[A-Za-z0-9_-]{16,}$/.test(cle)) {
    throw new ErreurConfiguration('Configuration manquante ou invalide : NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY. Utilisez la clé publique « publishable ».');
  }
  return { supabaseUrl: adresse.origin, supabasePublishableKey: cle };
}

let chargement;
export function chargerConfiguration() {
  if (!chargement) chargement = (async () => {
    const controle = new AbortController();
    const timer = setTimeout(() => controle.abort(), 10000);
    try {
      const reponse = await fetch(new URL('../configuration-publique.json', import.meta.url), {
        cache: 'no-store', credentials: 'omit', signal: controle.signal
      });
      if (!reponse.ok) throw new Error();
      const configuration = await reponse.json();
      return validerConfigurationPublique(configuration);
    } catch (e) {
      if (e instanceof ErreurConfiguration) throw e;
      throw new ErreurConfiguration('Configuration du portail indisponible. Vérifiez les deux variables Supabase puis reconstruisez et redéployez le site.');
    } finally { clearTimeout(timer); }
  })().catch(e => { chargement = null; throw e; });
  return chargement;
}
