// Google Contacts et Gmail, appelés directement depuis le navigateur.
// Le jeton Google reste en mémoire : il n'est ni enregistré ni envoyé au serveur de SASUKE.
import { adresseValide, nomSur } from './core.js';

export const PORTEES = [
  'https://www.googleapis.com/auth/contacts.readonly',
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.send',
];
const GMAIL = 'https://gmail.googleapis.com/gmail/v1/users/me';
const PERSONNES = 'https://people.googleapis.com/v1/people:searchContacts';

const octetsVersBase64 = (o) => {
  let s = '';
  for (const v of o) s += String.fromCharCode(v);
  return btoa(s);
};
const base64 = (texte) => octetsVersBase64(new TextEncoder().encode(texte));
const urlSur = (b) => b.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const decoder = (donnees) => new TextDecoder().decode(
  Uint8Array.from(atob(donnees.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)));

const propre = (s) => String(s ?? '').replace(/[\r\n]+/g, ' ');

// Objet en « mots encodés » courts, pour les accents.
function encoderObjet(objet) {
  const morceaux = [''];
  for (const c of propre(objet)) {
    if (new TextEncoder().encode(morceaux.at(-1) + c).length > 42) morceaux.push('');
    morceaux[morceaux.length - 1] += c;
  }
  return morceaux.map((m) => `=?UTF-8?B?${base64(m)}?=`).join('\r\n ');
}
const references = (s) => (String(s ?? '').match(/<[^<>\s]+>/g) ?? []).slice(-10);

export function construireMime({ destination, objet, message, fil }) {
  if (!adresseValide(destination)) throw new Error('Adresse e-mail non valide');
  const entetes = [`To: ${destination}`, objet ? `Subject: ${encoderObjet(objet)}` : 'Subject: ', 'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64'];
  const [precedent] = references(fil?.messageId);
  if (precedent) {
    entetes.push(`In-Reply-To: ${precedent}`,
      `References: ${[...references(fil.references), precedent].join('\r\n ')}`);
  }
  return `${entetes.join('\r\n')}\r\n\r\n${base64(message).replace(/.{76}/g, '$&\r\n')}`;
}

// Renvoie l'unique adresse d'un en-tête « Nom <adresse> », ou null en cas de doute.
export function analyserAdresse(entete) {
  const s = String(entete ?? '').trim();
  const sansGuillemets = s.replace(/"(\\.|[^"\\])*"/g, '""');
  if (sansGuillemets.includes(',') || sansGuillemets.split('<').length > 2) return null;
  const m = s.match(/^(.*)<([^<>]+)>$/s);
  const adresse = (m ? m[2] : s).trim();
  if (!adresseValide(adresse)) return null;
  const nom = m ? m[1].trim().replace(/^"|"$/g, '') : '';
  return { nom: nom ? nomSur(nom) : adresse, adresse };
}

const entete = (message, nom) =>
  message.payload?.headers?.find((h) => h.name.toLowerCase() === nom.toLowerCase())?.value ?? '';

function partie(p, type) {
  if (!p) return '';
  if (p.mimeType === type && p.body?.data && !p.filename) return decoder(p.body.data);
  for (const enfant of p.parts ?? []) {
    const t = partie(enfant, type);
    if (t) return t;
  }
  return '';
}
export function texteDuMessage(payload) {
  const brut = partie(payload, 'text/plain') || partie(payload, 'text/html')
    .replace(/<(style|script)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&');
  return brut.replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
}

export function creerClientGoogle({ jeton, expiration, fetch: appeler = (...a) => fetch(...a) }) {
  async function api(url, options = {}) {
    const j = jeton();
    if (!j) throw new Error('Connexion Google expirée. Reconnectez Google.');
    const rep = await appeler(url, { ...options,
      headers: { ...options.headers, authorization: `Bearer ${j}` }, signal: AbortSignal.timeout(15000) });
    if (rep.status === 401) { expiration?.(); throw new Error('Connexion Google expirée. Reconnectez Google.'); }
    if (!rep.ok) throw new Error(`Google a refusé la demande (${rep.status}).`);
    return rep.json();
  }
  const identifiant = (id) => {
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(String(id))) throw new Error("Identifiant d'e-mail non valide");
    return id;
  };

  // Contacts déjà trouvés : l'IA ne peut désigner que ceux-là.
  const connus = new Map();
  const numeros = new Map();
  const annuaire = {
    async chercher(nom) {
      const q = String(nom ?? '').trim();
      if (!q) return [];
      const params = new URLSearchParams({ query: q, readMask: 'names,phoneNumbers,emailAddresses', pageSize: '8' });
      const { results = [] } = await api(`${PERSONNES}?${params}`);
      return results.map(({ person }) => {
        if (!numeros.has(person.resourceName)) numeros.set(person.resourceName, `g${numeros.size + 1}`);
        const id = numeros.get(person.resourceName);
        const contact = {
          id,
          nom: person.names?.[0]?.displayName ?? person.emailAddresses?.[0]?.value ?? 'Sans nom',
          telephones: (person.phoneNumbers ?? []).map((t, i) => ({
            id: `${id}-t${i}`, valeur: t.value, type: t.type ?? 'autre',
            international: t.canonicalForm ?? (t.value.trim().startsWith('+') ? t.value : null) })),
          emails: (person.emailAddresses ?? []).map((m, i) => ({ id: `${id}-e${i}`, valeur: m.value, type: m.type ?? 'autre' })),
        };
        connus.set(id, contact);
        return contact;
      });
    },
    trouver: (id) => connus.get(id),
  };
  // Google demande une première recherche vide pour préparer son index.
  const preparer = () => api(`${PERSONNES}?${new URLSearchParams({ query: '', readMask: 'names' })}`);

  const messagerie = {
    async lister({ recherche, nombre } = {}) {
      const n = Math.min(10, Math.max(1, Math.trunc(nombre) || 5));
      const params = new URLSearchParams({ maxResults: String(n), q: String(recherche || 'in:inbox').slice(0, 200) });
      const { messages = [] } = await api(`${GMAIL}/messages?${params}`);
      return Promise.all(messages.map(async ({ id }) => {
        const m = await api(`${GMAIL}/messages/${identifiant(id)}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date`);
        return { id, de: entete(m, 'From'), objet: entete(m, 'Subject'), date: entete(m, 'Date'),
          non_lu: Boolean(m.labelIds?.includes('UNREAD')), apercu: String(m.snippet ?? '').slice(0, 200) };
      }));
    },
    async lire(id) {
      const m = await api(`${GMAIL}/messages/${identifiant(id)}?format=full`);
      const texte = texteDuMessage(m.payload);
      return { id, de: entete(m, 'From'), objet: entete(m, 'Subject'), date: entete(m, 'Date'),
        texte: texte.slice(0, 6000), tronque: texte.length > 6000 };
    },
    async reponse(id) {
      const noms = ['From', 'Reply-To', 'Subject', 'Message-ID', 'References'];
      const m = await api(`${GMAIL}/messages/${identifiant(id)}?format=metadata&${noms.map((n) => `metadataHeaders=${n}`).join('&')}`);
      const expediteur = analyserAdresse(entete(m, 'From'));
      const repondre = entete(m, 'Reply-To') ? analyserAdresse(entete(m, 'Reply-To')) : expediteur;
      if (!repondre) throw new Error("Adresse de réponse ambiguë : répondez depuis Gmail.");
      const objet = entete(m, 'Subject');
      const different = expediteur?.adresse.toLowerCase() !== repondre.adresse.toLowerCase();
      return { ...repondre, objet: /^re\s*:/i.test(objet) ? objet : `Re: ${objet}`,
        autreAdresse: different ? (expediteur?.adresse ?? 'expéditeur illisible') : null,
        fil: { threadId: m.threadId, messageId: entete(m, 'Message-ID'), references: entete(m, 'References') } };
    },
  };

  // Réservé au bouton de confirmation : ce n'est pas un outil de l'IA.
  const envoyer = (action) => api(`${GMAIL}/messages/send`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ raw: urlSur(base64(construireMime(action))),
      ...(action.fil?.threadId && { threadId: action.fil.threadId }) }),
  });
  const profil = () => api(`${GMAIL}/profile`);

  return { annuaire, messagerie, envoyer, profil, preparer };
}

// Fenêtre de connexion officielle Google (Google Identity Services).
export function chargerConnexion() {
  return new Promise((ok, ko) => {
    if (window.google?.accounts?.oauth2) return ok();
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.onload = ok;
    s.onerror = () => { s.remove(); ko(new Error('Impossible de charger la connexion Google.')); };
    document.head.append(s);
  });
}

export function creerConnexion({ clientId, proprietaire, change }) {
  let jeton = null, echeance = 0, attente = null;
  const actif = () => (jeton && Date.now() < echeance ? jeton : null);
  const oublier = () => { jeton = null; change(false); };
  const client = creerClientGoogle({ jeton: actif, expiration: oublier });
  const conclure = (erreur) => { const a = attente; attente = null; if (a) erreur ? a.ko(erreur) : a.ok(); };

  const demande = window.google.accounts.oauth2.initTokenClient({
    client_id: clientId, scope: PORTEES.join(' '), login_hint: proprietaire,
    error_callback: () => conclure(new Error('Connexion Google interrompue.')),
    callback: async (r) => {
      try {
        if (r.error || !window.google.accounts.oauth2.hasGrantedAllScopes(r, ...PORTEES)) {
          throw new Error('Acceptez les trois autorisations (contacts, lecture et envoi Gmail).');
        }
        // Le jeton n'est utilisable par les outils qu'après vérification du compte.
        const { emailAddress } = await creerClientGoogle({ jeton: () => r.access_token }).profil();
        if (emailAddress.toLowerCase() !== proprietaire.toLowerCase()) {
          window.google.accounts.oauth2.revoke(r.access_token);
          throw new Error("Ce compte Google n'est pas celui du propriétaire de SASUKE.");
        }
        jeton = r.access_token;
        echeance = Date.now() + (Number(r.expires_in) - 60) * 1000;
        await client.preparer();
        change(true);
        conclure();
      } catch (e) {
        oublier();
        conclure(e);
      }
    },
  });

  return {
    client,
    connecte: () => Boolean(actif()),
    // À appeler directement depuis un clic, sinon la fenêtre est bloquée.
    connecter: () => new Promise((ok, ko) => { attente = { ok, ko }; demande.requestAccessToken(); }),
    deconnecter: () => {
      if (jeton) window.google.accounts.oauth2.revoke(jeton);
      oublier();
    },
  };
}
