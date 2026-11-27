import { createHash, timingSafeEqual } from 'node:crypto';

const empreinte = (s) => createHash('sha256').update(String(s)).digest();
export const json = (corps, status = 200) =>
  Response.json(corps, { status, headers: { 'Cache-Control': 'no-store' } });

// Renvoie une réponse de refus, ou null si l'accès est autorisé.
export function verifierAcces(requete) {
  if (requete.method !== 'POST') return json({ erreur: 'Méthode non autorisée' }, 405);
  const code = process.env.JARVIS_ACCESS_CODE;
  if (!code || code.length < 20) return json({ erreur: "Serveur non configuré (code d'au moins 20 caractères manquant)" }, 500);
  if (!timingSafeEqual(empreinte(requete.headers.get('x-access-code')), empreinte(code))) {
    return json({ erreur: "Code d'accès incorrect" }, 401);
  }
  return null;
}
