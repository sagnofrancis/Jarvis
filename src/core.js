// Logique métier, sans accès au navigateur : testable avec Node.
// Contacts FICTIFS du mode démonstration. Numéros de la tranche française réservée à la fiction (06 39 98).
const fictif = (id, nom, numero, email) => ({
  id, nom,
  telephones: [{ id: `${id}-t0`, valeur: numero, international: numero, type: 'mobile' }],
  emails: [{ id: `${id}-e0`, valeur: email, type: 'travail' }],
});
export const CONTACTS = [
  fictif('c1', 'Awa Exemple', '+33639980001', 'awa@example.com'),
  fictif('c2', 'Awa Démo', '+33639980002', 'awa.demo@example.com'),
  fictif('c3', 'Karim Test', '+33639980003', 'karim@example.com'),
];
export const EXPIRATION_MS = 120000;
export const MESSAGE_MAX = 4000;

const normalise = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

export const annuaireDemo = {
  async chercher(nom) {
    const mots = normalise(nom).split(/\s+/).filter(Boolean);
    if (!mots.length) return [];
    return CONTACTS.filter((c) => mots.every((m) => normalise(c.nom).split(' ').some((p) => p.startsWith(m))));
  },
  trouver: (id) => CONTACTS.find((c) => c.id === id),
};

// Texte affiché ET envoyé : sans caractères invisibles ou inversant le sens de lecture, sans grands vides.
export const assainir = (s) => String(s ?? '')
  .replace(/\r\n?|[\u2028\u2029]/g, '\n')
  .replace(/(?![\n\t\u200D])[\p{Cc}\p{Cf}]/gu, '')
  .replace(/[^\S\n]{3,}/g, '  ')
  .replace(/[^\S\n]+(?=\n)/g, '')
  .replace(/\n{3,}/g, '\n\n')
  .trim();
// Un nom affiché ne doit pas pouvoir se faire passer pour une adresse ni la repousser hors de l'écran.
export const nomSur = (s) => {
  const n = assainir(s).replace(/\s+/g, ' ');
  return !n || /[@＠﹫<>]/.test(n) ? 'Nom masqué' : n.slice(0, 60);
};

// Une seule adresse simple, sans caractère permettant d'ajouter un destinataire ou un en-tête.
export const adresseValide = (a) => typeof a === 'string' && a.length <= 254 &&
  /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/.test(a);

function choisir(liste, id, quoi) {
  if (!liste.length) throw new Error(`Ce contact n'a pas de ${quoi}`);
  if (id) {
    const trouve = liste.find((d) => d.id === id);
    if (!trouve) throw new Error('Destination inconnue pour ce contact');
    return trouve;
  }
  if (liste.length > 1) throw new Error(`Plusieurs choix : demandez quel ${quoi} utiliser, puis précisez destination_id`);
  return liste[0];
}

export function creerLien({ canal, destination, message = '', objet = '' }) {
  const corps = encodeURIComponent(message);
  const numero = destination.replace(/[^\d+]/g, '');
  if (canal === 'appel') return `tel:${numero}`;
  if (canal === 'sms') return `sms:${numero}?&body=${corps}`;
  if (canal === 'whatsapp') return `https://wa.me/${numero.replace(/\D/g, '')}?text=${corps}`;
  if (canal === 'email') return `mailto:${encodeURIComponent(destination).replace('%40', '@')}?subject=${encodeURIComponent(objet)}&body=${corps}`;
  throw new Error('Canal inconnu');
}

// `reponse` vient de l'en-tête de l'e-mail lu par le code, jamais d'une adresse dictée par l'IA.
export function preparerAction(args, { contact, reponse, envoiDirect = false }, maintenant = Date.now()) {
  const canal = args.canal;
  if (!['appel', 'sms', 'whatsapp', 'email'].includes(canal)) throw new Error('Canal inconnu');
  const message = canal === 'appel' ? '' : assainir(args.message);
  if (canal !== 'appel' && !message) throw new Error('Message vide');
  if (message.length > MESSAGE_MAX) throw new Error(`Message trop long (${MESSAGE_MAX} caractères maximum)`);

  let nom, destination, objet = '', fil = null, alerte = '';
  if (reponse) {
    if (canal !== 'email') throw new Error('On ne répond à un e-mail que par e-mail');
    ({ nom, adresse: destination, objet, fil } = reponse);
    if (reponse.autreAdresse) alerte = `Attention : la réponse n'ira pas à l'adresse de l'expéditeur (${assainir(reponse.autreAdresse).slice(0, 254)}).`;
  } else {
    if (!contact) throw new Error('Contact introuvable');
    nom = contact.nom;
    const telephone = canal !== 'email';
    const choix = choisir(telephone ? contact.telephones : contact.emails, args.destination_id,
      telephone ? 'numéro' : 'adresse e-mail');
    destination = choix.valeur;
    if (canal === 'whatsapp') {
      if (!choix.international?.startsWith('+')) throw new Error("WhatsApp exige un numéro avec l'indicatif du pays (+224…) dans le contact");
      destination = choix.international;
    }
    if (canal === 'email') objet = String(args.objet ?? '').trim();
  }
  if (canal === 'email' && !adresseValide(destination)) throw new Error('Adresse e-mail non valide');
  objet = assainir(objet).replace(/\s+/g, ' ').slice(0, 200);
  const direct = canal === 'email' && envoiDirect;
  return Object.freeze({
    type: 'action', canal, nom: nomSur(nom), destination, message, objet, fil, alerte, direct,
    lien: direct ? null : creerLien({ canal, destination, message, objet }),
    expire: maintenant + EXPIRATION_MS,
  });
}

// Aucun outil ne confirme ni n'envoie : seule la personne peut toucher le bouton.
export function creerOutils({ proposer, taches, changer, rechercher, demanderRecherche, demanderRetrait, annuaire, messagerie, memoire, donneesReelles = () => false }) {
  // Après la lecture de données privées (e-mails, vrais contacts), un texte piégé pourrait pousser l'IA
  // à les faire fuiter dans une recherche : recherches et retraits de tâches doivent être approuvés.
  // Une tâche notée à ce moment-là reste marquée « sensible », même dans les sessions suivantes.
  let sensible = false;
  const titreDe = (t) => (typeof t === 'string' ? t : String(t.titre));
  const boite = () => {
    const m = messagerie();
    if (!m) throw new Error("Gmail n'est pas connecté");
    return m;
  };

  const outils = {
    async chercher_contact({ nom }) {
      if (donneesReelles()) sensible = true;
      const trouves = await annuaire().chercher(nom);
      return { contacts: trouves.map((c) => ({
        id: c.id, nom: c.nom,
        numeros: c.telephones.map((t) => ({ id: t.id, type: t.type, fin: t.valeur.replace(/\D/g, '').slice(-4) })),
        adresses: c.emails.map((m) => ({ id: m.id, adresse: m.valeur })),
      })) };
    },
    async preparer_action(args, valide, origine) {
      let reponse, contact;
      if (args.repondre_a) reponse = await boite().reponse(args.repondre_a);
      else contact = annuaire().trouver(args.contact_id);
      if (!valide()) return { erreur: 'Demande annulée' };
      const action = preparerAction(args, { contact, reponse, envoiDirect: Boolean(messagerie()) });
      if (!proposer(action, origine)) {
        return { erreur: "Une confirmation est déjà à l'écran. L'utilisateur doit la valider ou toucher Annuler avant une nouvelle demande." };
      }
      return { statut: 'en_attente', consigne: "Rien n'est parti. L'utilisateur doit vérifier puis toucher le bouton à l'écran." };
    },
    async lire_emails(args) {
      const m = boite();
      sensible = true;
      return { emails: await m.lister(args) };
    },
    async lire_email({ email_id }) {
      const m = boite();
      sensible = true;
      return { email: await m.lire(email_id) };
    },
    async recherche_web(args, valide, origine) {
      if (sensible && !(await demanderRecherche(args, origine))) return { erreur: "La recherche n'a pas été autorisée à l'écran." };
      if (!valide()) return { erreur: 'Demande annulée' };
      return rechercher(args);
    },
    async ajouter_tache({ titre }) {
      const t = String(titre ?? '').trim().slice(0, 200);
      if (!t) throw new Error('Titre vide');
      taches.push(sensible ? { titre: t, sensible: true } : t);
      changer();
      return { statut: 'ajoutee' };
    },
    async retrouver_conversation(args) {
      const { sensible: marque, ...trouve } = memoire.chercher(args);
      if (trouve.messages.length && (marque || donneesReelles())) sensible = true;
      return trouve;
    },
    async lister_taches() {
      if (taches.some((t) => typeof t !== 'string' && t.sensible)) sensible = true;
      return { taches: taches.map((t, i) => ({ numero: i + 1, titre: titreDe(t) })) };
    },
    async terminer_tache({ numero }, valide, origine) {
      if (!Number.isInteger(numero) || numero < 1 || numero > taches.length) throw new Error('Numéro de tâche inconnu');
      const tache = taches[numero - 1];
      if (sensible && !(await demanderRetrait(titreDe(tache), origine))) return { erreur: "Le retrait n'a pas été autorisé à l'écran." };
      if (!valide() || !taches.includes(tache)) return { erreur: 'Demande annulée' };
      taches.splice(taches.indexOf(tache), 1);
      changer();
      return { statut: 'terminee', titre: titreDe(tache) };
    },
  };

  return {
    async executer(nom, args = {}, valide = () => true, origine) {
      try {
        if (!Object.hasOwn(outils, nom)) throw new Error('Outil inconnu');
        if (!valide()) return { erreur: 'Demande annulée' };
        return await outils[nom](args, valide, origine);
      } catch (e) {
        return { erreur: e.message };
      }
    },
    nouvelleSession() { sensible = false; },
    estSensible: () => sensible,
  };
}
