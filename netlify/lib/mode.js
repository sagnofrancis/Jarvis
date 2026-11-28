// Les données réelles ne s'activent que si le propriétaire a tout configuré, y compris la
// déclaration que le projet Gemini est facturé : l'offre gratuite interdit les données personnelles.
export function reglages() {
  const { GOOGLE_CLIENT_ID, GOOGLE_PROPRIETAIRE, GEMINI_FACTURATION_ACTIVE } = process.env;
  const reel = Boolean(GOOGLE_CLIENT_ID && GOOGLE_PROPRIETAIRE) &&
    String(GEMINI_FACTURATION_ACTIVE).trim().toLowerCase() === 'oui';
  return { reel, google: reel ? { clientId: GOOGLE_CLIENT_ID.trim(), proprietaire: GOOGLE_PROPRIETAIRE.trim() } : null };
}
