import { verifierAcces, json } from '../lib/acces.js';

const RESEAUX = ['linkedin.com', 'x.com', 'facebook.com', 'instagram.com', 'tiktok.com', 'youtube.com', 'reddit.com'];

export default async (requete) => {
  const refus = verifierAcces(requete);
  if (refus) return refus;
  const cle = process.env.TAVILY_API_KEY;
  if (!cle) return json({ erreur: 'Recherche non configurée (clé Tavily manquante)' }, 500);
  const corps = await requete.json().catch(() => null);
  const texte = typeof corps?.requete === 'string' ? corps.requete.trim() : '';
  const source = corps?.source ?? 'web';
  if (!texte || texte.length > 300 || !['web', 'actualites', 'reseaux'].includes(source)) {
    return json({ erreur: 'Recherche invalide (300 caractères maximum)' }, 400);
  }
  try {
    const rep = await fetch('https://api.tavily.com/search', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${cle}` },
      body: JSON.stringify({
        query: texte, search_depth: 'basic', max_results: 5,
        topic: source === 'actualites' ? 'news' : 'general',
        ...(source === 'reseaux' && { include_domains: RESEAUX }),
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!rep.ok) return json({ erreur: `Le service de recherche a refusé la demande (${rep.status}). Vérifiez la clé et le quota.` }, 502);
    const { results = [] } = await rep.json();
    const resultats = results.filter((r) => /^https?:\/\//i.test(r.url) && URL.canParse(r.url)).slice(0, 5).map((r) => ({
      titre: String(r.title || r.url).slice(0, 200), url: r.url,
      extrait: String(r.content ?? '').slice(0, 600), date: r.published_date ?? null,
    }));
    return json({ resultats });
  } catch {
    return json({ erreur: 'Recherche indisponible. Réessayez.' }, 502);
  }
};

export const config = {
  path: '/api/recherche',
  rateLimit: { windowLimit: 20, windowSize: 60, aggregateBy: ['ip', 'domain'] },
};
