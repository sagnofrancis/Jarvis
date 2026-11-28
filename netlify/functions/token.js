// La clé Gemini reste ici (variable d'environnement). Le navigateur ne reçoit qu'un jeton temporaire.
import { verifierAcces, json } from '../lib/acces.js';
import { reglages } from '../lib/mode.js';
import { GoogleGenAI } from '@google/genai';
import { MODEL, liveConfig } from '../../src/config.js';

export default async (requete) => {
  const refus = verifierAcces(requete);
  if (refus) return refus;
  const corps = await requete.json().catch(() => null);
  const etat = reglages();
  if (corps?.action === 'config') return json(etat);
  if (corps?.action !== 'jeton') return json({ erreur: 'Demande invalide' }, 400);
  const { GEMINI_API_KEY } = process.env;
  if (!GEMINI_API_KEY) return json({ erreur: 'Serveur non configuré (clé Gemini manquante)' }, 500);
  try {
    const ai = new GoogleGenAI({ apiKey: GEMINI_API_KEY, httpOptions: { apiVersion: 'v1alpha' } });
    const jeton = await ai.authTokens.create({ config: {
      uses: 1,
      expireTime: new Date(Date.now() + 10 * 60000).toISOString(),
      newSessionExpireTime: new Date(Date.now() + 60000).toISOString(),
      liveConnectConstraints: { model: MODEL, config: liveConfig(etat.reel) },
    } });
    return json({ token: jeton.name, reel: etat.reel });
  } catch (e) {
    console.error('Création du jeton impossible :', e?.status ?? e?.name);
    return json({ erreur: 'Impossible de créer le jeton Gemini. Consultez les journaux Netlify.' }, 502);
  }
};

export const config = {
  path: '/api/jeton',
  rateLimit: { windowLimit: 20, windowSize: 60, aggregateBy: ['ip', 'domain'] },
};
