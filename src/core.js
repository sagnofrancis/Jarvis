// Logique métier, sans accès au navigateur : testable avec Node.
// Contacts FICTIFS. Numéros pris dans la tranche française réservée à la fiction (06 39 98).
export const CONTACTS = [
  { id: 'c1', nom: 'Awa Exemple', tel: '+33639980001', email: 'awa@example.com' },
  { id: 'c2', nom: 'Awa Démo', tel: '+33639980002', email: 'awa.demo@example.com' },
  { id: 'c3', nom: 'Karim Test', tel: '+33639980003', email: 'karim@example.com' },
];
export const EXPIRATION_MS = 120000;

const normalise = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

export function chercherContacts(nom) {
  const mots = normalise(nom).split(/\s+/).filter(Boolean);
  if (!mots.length) return [];
  return CONTACTS.filter((c) => mots.every((m) => normalise(c.nom).split(' ').some((p) => p.startsWith(m))));
}

export function creerLien({ canal, contact, message = '', objet = '' }) {
  const corps = encodeURIComponent(message);
  if (canal === 'appel') return `tel:${contact.tel}`;
  if (canal === 'sms') return `sms:${contact.tel}?&body=${corps}`;
  if (canal === 'whatsapp') return `https://wa.me/${contact.tel.replace(/\D/g, '')}?text=${corps}`;
  if (canal === 'email') return `mailto:${contact.email}?subject=${encodeURIComponent(objet)}&body=${corps}`;
  throw new Error('Canal inconnu');
}

export function preparerAction(args, maintenant = Date.now()) {
  const contact = CONTACTS.find((c) => c.id === args.contact_id);
  if (!contact) throw new Error('Contact introuvable');
  const canal = args.canal;
  const message = canal === 'appel' ? '' : String(args.message ?? '').trim();
  if (canal !== 'appel' && !message) throw new Error('Message vide');
  if (message.length > 1000) throw new Error('Message trop long (1000 caractères maximum)');
  const objet = canal === 'email' ? String(args.objet ?? '').trim().slice(0, 150) : '';
  const lien = creerLien({ canal, contact, message, objet });
  return Object.freeze({ canal, contact, message, objet, lien, expire: maintenant + EXPIRATION_MS });
}

// Aucun outil ne confirme ni n'exécute : seule la personne peut toucher le bouton.
export function creerOutils({ proposer, taches, changer, rechercher }) {
  return function executer(nom, args = {}) {
    try {
      // La seule réponse asynchrone : la recherche passe par le serveur.
      if (nom === 'recherche_web') return rechercher(args).catch((e) => ({ erreur: e.message }));
      if (nom === 'chercher_contact') {
        return { contacts: chercherContacts(args.nom).map(({ id, nom }) => ({ id, nom })) };
      }
      if (nom === 'preparer_action') {
        proposer(preparerAction(args));
        return { statut: 'en_attente', consigne: "Rien n'est parti. Vérifiez puis touchez le bouton à l'écran." };
      }
      if (nom === 'ajouter_tache') {
        const titre = String(args.titre ?? '').trim().slice(0, 200);
        if (!titre) throw new Error('Titre vide');
        taches.push(titre);
        changer();
        return { statut: 'ajoutee' };
      }
      if (nom === 'lister_taches') return { taches: [...taches] };
      throw new Error('Outil inconnu');
    } catch (e) {
      return { erreur: e.message };
    }
  };
}

// Mode local (sans IA ni réseau) : commandes écrites simples.
export function commandeLocale(saisie, executer) {
  const s = saisie.trim();
  const r0 = s.match(/^(recherche|actu|r[ée]seaux)\s*:?\s+(.+)$/i);
  if (r0) {
    const mot = r0[1].toLowerCase();
    const source = mot === 'actu' ? 'actualites' : mot === 'recherche' ? 'web' : 'reseaux';
    return executer('recherche_web', { requete: r0[2], source })
      .then((r) => r.erreur ?? `${r.resultats.length} résultat(s) affiché(s) dans la veille.`);
  }
  let m = s.match(/^t[âa]che\s*:?\s+(.+)$/i);
  if (m) {
    const r = executer('ajouter_tache', { titre: m[1] });
    return r.erreur ?? 'Tâche ajoutée.';
  }
  m = s.match(/^appelle\s+(.+)$/i);
  const e = s.match(/^(sms|whatsapp|e-?mail)\s+(?:à\s+)?([^:]+):\s*(.+)$/is);
  if (!m && !e) return 'Exemples : « appelle Karim », « sms à Karim : Bonjour », « recherche cybersécurité », « tâche : préparer la démo ».';
  const trouves = executer('chercher_contact', { nom: m ? m[1] : e[2] }).contacts;
  if (!trouves.length) return 'Aucun contact fictif trouvé.';
  if (trouves.length > 1) return `Précisez : ${trouves.map((c) => c.nom).join(' ou ')} ?`;
  const canal = m ? 'appel' : e[1].toLowerCase().replace('e-mail', 'email');
  const r = executer('preparer_action', { canal, contact_id: trouves[0].id, message: e?.[3], objet: 'Message' });
  return r.erreur ?? r.consigne;
}
