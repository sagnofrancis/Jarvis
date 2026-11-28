// Historique conservé sur l'appareil : l'écran ne montre que les dernières 24 heures,
// l'archive permet à SASUKE de retrouver une conversation plus ancienne quand on le lui demande.
export const ECRAN_MS = 24 * 3600 * 1000;
export const CONSERVATION_JOURS = 90;
const TAILLE_MAX = 400000; // caractères, pour tenir dans le stockage du navigateur
const ENTREE_MAX = 6000;

const normalise = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const jourDe = (t) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const VIDES = new Set(('les des une que qui quoi pour avec dans sur est sont etait avait nous vous mon mes ton tes son ses notre votre ' +
  'rappelle rappel rappeler moi dit dis parle parlait conversation conversations discussion hier avant sujet propos quand comment').split(' '));

export function creerMemoire({ initial = [], enregistrer = () => {}, maintenant = Date.now } = {}) {
  let entrees = initial.filter((e) => e && typeof e.x === 'string' && Number.isFinite(e.t));
  const purger = () => {
    const limite = maintenant() - CONSERVATION_JOURS * ECRAN_MS;
    entrees = entrees.filter((e) => e.t >= limite);
    let taille = entrees.reduce((n, e) => n + e.x.length, 0);
    while (taille > TAILLE_MAX) taille -= entrees.shift().x.length;
  };
  const sauver = () => { purger(); enregistrer(entrees); };
  purger();

  return {
    ajouter(qui, texte, sensible = false) {
      const e = { t: maintenant(), q: qui, x: String(texte).slice(0, ENTREE_MAX), ...(sensible && { s: 1 }) };
      entrees.push(e);
      sauver();
      return e;
    },
    completer(e, texte, sensible = false) {
      e.x = (e.x + texte).slice(0, ENTREE_MAX);
      if (sensible) e.s = 1;
      sauver();
    },
    visibles: () => entrees.filter((e) => e.t > maintenant() - ECRAN_MS),
    effacer() { entrees = []; enregistrer(entrees); },
    chercher({ recherche, jour } = {}) {
      purger();
      // La question en cours ne doit pas se retrouver elle-même.
      let liste = entrees;
      const i = liste.findLastIndex((e) => e.q === 'vous');
      if (i >= 0 && maintenant() - liste[i].t < 60000) liste = liste.slice(0, i);
      let voulu = String(jour ?? '').trim().toLowerCase();
      if (voulu === 'aujourdhui' || voulu === "aujourd'hui") voulu = jourDe(maintenant());
      if (voulu === 'hier') {
        const d = new Date(maintenant());
        d.setDate(d.getDate() - 1);
        voulu = jourDe(d);
      }
      if (voulu) liste = liste.filter((e) => jourDe(e.t) === voulu);
      const mots = normalise(recherche).split(/[^a-z0-9]+/).filter((m) => m.length > 2 && !VIDES.has(m));
      let choisis;
      if (mots.length) {
        const notes = liste.map((e, n) => ({ n, score: mots.filter((m) => normalise(e.x).includes(m)).length }))
          .filter((r) => r.score).sort((a, b) => b.score - a.score || b.n - a.n).slice(0, 6);
        // Chaque passage trouvé est accompagné du message qui le suit (souvent la réponse).
        choisis = [...new Set(notes.flatMap((r) => [r.n, r.n + 1]))].filter((n) => n < liste.length)
          .sort((a, b) => a - b).map((n) => liste[n]);
      } else choisis = liste.slice(-12);
      return {
        aujourdhui: jourDe(maintenant()),
        sensible: choisis.some((e) => e.s),
        messages: choisis.map((e) => ({ jour: jourDe(e.t),
          heure: new Date(e.t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
          auteur: e.q === 'vous' ? 'utilisateur' : e.q === 'action' ? 'action effectuée' : 'SASUKE', texte: e.x.slice(0, 600) })),
      };
    },
  };
}
