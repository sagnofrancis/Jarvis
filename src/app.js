import { annuaireDemo, assainir, creerOutils, EXPIRATION_MS } from './core.js';
import { creerSession } from './session.js';
import { chargerConnexion, creerConnexion } from './google.js';
import { creerNoyau } from './noyau.js';
import { creerMemoire, ECRAN_MS } from './memoire.js';

const $ = (id) => document.getElementById(id);
const lire = (cle) => { try { return localStorage.getItem(cle); } catch { return null; } };
const garder = (cle, v) => { try { v === null ? localStorage.removeItem(cle) : localStorage.setItem(cle, v); } catch { /* stockage indisponible */ } };
const liste = (cle) => { try { const v = JSON.parse(lire(cle)); return Array.isArray(v) ? v : []; } catch { return []; } };

const taches = liste('taches');
const journal = liste('journal');
const memoire = creerMemoire({ initial: liste('memoire'), enregistrer: (e) => garder('memoire', JSON.stringify(e)) });
let code = lire('code') ?? '';
let accord = lire('accord'); // « demo » ou « reel » : à redonner si le mode change
let reglages = null; // réponse du serveur : { reel, google }
let connexion = null;
let session = null, micro = false, reflexion = false, recherches = 0;
let attente = null, minuterie, derniere = null;

// ───── Conversation ─────
function ajouter(element, quand = Date.now()) {
  element.dataset.t = quand;
  $('chat').append(element);
  document.body.classList.add('en-conversation');
  $('chat').scrollTop = $('chat').scrollHeight;
  return element;
}
const bulle = (qui, texte, quand) =>
  ajouter(Object.assign(document.createElement('p'), { className: qui, textContent: texte }), quand);
function ecrire(qui, texte, suite = false) {
  if (!texte) return;
  // Évite d'afficher deux fois de suite la même erreur.
  if (qui === 'systeme' && $('chat').lastElementChild?.textContent === texte) return;
  if (suite && derniere?.qui === qui) {
    derniere.el.textContent += texte;
    if (derniere.entree) memoire.completer(derniere.entree, texte, outils.estSensible());
  } else {
    derniere = { qui, el: bulle(qui, texte),
      entree: qui === 'systeme' ? null : memoire.ajouter(qui, texte, outils.estSensible()) };
  }
  $('chat').scrollTop = $('chat').scrollHeight;
}
// Retire de l'écran tout ce qui a plus de 24 heures ; l'archive, elle, reste consultable.
function nettoyerEcran() {
  for (const el of [...$('chat').children]) {
    if (Date.now() - Number(el.dataset.t) < ECRAN_MS) continue;
    if (derniere?.el === el) derniere = null;
    el.remove();
  }
  if (!$('chat').children.length) document.body.classList.remove('en-conversation');
}
function noter(texte) {
  journal.unshift(`${new Date().toLocaleString('fr-FR')} — ${texte}`);
  journal.length = Math.min(journal.length, 30);
  garder('journal', JSON.stringify(journal));
}

// ───── Confirmation : le seul chemin vers un envoi ─────
const DELAI_ARMEMENT_MS = 1200; // un toucher destiné à l'écran précédent ne doit rien valider
let armeA = Infinity, armement, vuEnEntier = true;

function boutonActif() { return $('c-ouvrir').hidden ? $('c-valider') : $('c-ouvrir'); }
function majArmement() {
  const d = $('c-detail');
  if (d.scrollTop + d.clientHeight >= d.scrollHeight - 4) vuEnEntier = true;
  $('c-suite').hidden = vuEnEntier;
  boutonActif().setAttribute('aria-disabled', String(!(vuEnEntier && Date.now() >= armeA)));
}
$('c-detail').addEventListener('scroll', majArmement);

function fermerAttente(resultat) {
  if (!attente) return;
  const a = attente;
  attente = null;
  armeA = Infinity;
  clearTimeout(minuterie);
  clearTimeout(armement);
  $('confirmation').hidden = true;
  $('c-ouvrir').removeAttribute('href');
  if (a.type === 'accord') a.decider(resultat === 'confirmée');
  noter(a.type === 'accord' ? `${a.objetAccord} : ${resultat}` : `${a.canal} à ${a.destination} : ${resultat}`);
}
function carte({ titre, adresse = '', nom = '', objet = '', message = '', alerte = '', bouton, lien, nouvelOnglet }) {
  $('c-titre').textContent = titre;
  $('c-adresse').textContent = adresse;
  $('c-nom').textContent = nom;
  $('c-objet').textContent = objet;
  $('c-message').textContent = message;
  $('c-alerte').textContent = alerte;
  $('c-ouvrir').hidden = !lien;
  $('c-valider').hidden = Boolean(lien);
  const b = boutonActif();
  b.textContent = bouton;
  if (lien) b.href = lien;
  if (nouvelOnglet) $('c-ouvrir').target = '_blank'; else $('c-ouvrir').removeAttribute('target');
  $('confirmation').hidden = false;
  // Un texte plus long que la zone visible doit être parcouru jusqu'au bout.
  $('c-detail').scrollTop = 0;
  vuEnEntier = false;
  $('c-suite').textContent = `Faites défiler jusqu'à la fin pour confirmer (${message.length} caractères).`;
  armeA = Date.now() + DELAI_ARMEMENT_MS;
  majArmement();
  armement = setTimeout(majArmement, DELAI_ARMEMENT_MS + 20);
}
// Une carte affichée n'est jamais remplacée par une autre.
function proposer(action, origine) {
  if (attente) return false;
  attente = { ...action, origine };
  carte({
    titre: `À confirmer : ${action.canal === 'email' ? 'e-mail' : action.canal}`,
    adresse: action.destination,
    nom: `Nom indiqué : ${action.nom}`,
    objet: action.objet && `Objet : ${action.objet}`,
    message: action.message,
    alerte: action.alerte,
    bouton: action.direct ? 'Confirmer et envoyer' : 'Confirmer et ouvrir',
    lien: action.lien,
    nouvelOnglet: action.canal === 'whatsapp',
  });
  minuterie = setTimeout(() => fermerAttente('expirée'), action.expire - Date.now());
  return true;
}
function demanderAccord({ objetAccord, titre, message, alerte, bouton }, origine) {
  if (attente) return Promise.resolve(false);
  return new Promise((decider) => {
    attente = { type: 'accord', objetAccord, decider, origine, expire: Date.now() + EXPIRATION_MS };
    carte({ titre, message, alerte, bouton });
    minuterie = setTimeout(() => fermerAttente('expirée'), EXPIRATION_MS);
  });
}
const demanderRecherche = ({ requete }, origine) => demanderAccord({
  objetAccord: 'Recherche', titre: 'Autoriser cette recherche ?', message: assainir(requete),
  alerte: 'Des données privées ont été consultées. Vérifiez que cette recherche ne contient rien de privé.',
  bouton: 'Autoriser la recherche' }, origine);
const demanderRetrait = (titre, origine) => demanderAccord({
  objetAccord: 'Retrait de tâche', titre: 'Retirer cette tâche ?', message: assainir(titre),
  alerte: '', bouton: 'Retirer la tâche' }, origine);

async function confirmer(e) {
  if (!e.isTrusted || !attente) { e.preventDefault(); return; }
  if (Date.now() > attente.expire) { e.preventDefault(); fermerAttente('expirée'); return; }
  majArmement();
  if (boutonActif().getAttribute('aria-disabled') === 'true') { e.preventDefault(); return; }
  const a = attente;
  if (a.type === 'accord') { fermerAttente('confirmée'); return; }
  if (!a.direct) { setTimeout(() => fermerAttente('ouverture demandée (envoi non vérifié)'), 0); return; }
  e.preventDefault();
  fermerAttente('envoi demandé'); // la carte disparaît avant l'envoi : pas de double envoi
  try {
    await connexion.client.envoyer(a);
    noter(`E-mail à ${a.destination} : envoyé`);
    memoire.ajouter('action', `E-mail envoyé à ${a.destination}, objet « ${a.objet} ».`, true);
    ecrire('systeme', `E-mail envoyé à ${a.destination}.`);
  } catch (err) {
    ecrire('systeme', `Envoi non confirmé : ${err.message} Vérifiez le dossier « Messages envoyés » avant de réessayer.`);
    proposerConnexion();
  }
}
$('c-valider').addEventListener('click', confirmer);
$('c-ouvrir').addEventListener('click', confirmer);
$('c-annuler').addEventListener('click', () => fermerAttente('annulée'));

// ───── Serveur ─────
async function appeler(chemin, corps) {
  const rep = await fetch(chemin, {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-access-code': code },
    body: JSON.stringify(corps), signal: AbortSignal.timeout(20000),
  });
  const donnees = await rep.json().catch(() => ({}));
  if (!rep.ok) {
    throw new Error(donnees.erreur ?? (rep.status === 429 ? 'Trop de demandes. Patientez une minute.' : `Erreur ${rep.status}`));
  }
  return donnees;
}
async function rechercher({ requete, source = 'web' }) {
  recherches++;
  try {
    const corps = await appeler('/api/recherche', { requete, source });
    montrerResultats(corps.resultats);
    return corps;
  } finally {
    recherches--;
  }
}
function montrerResultats(resultats) {
  if (!resultats.length) return;
  const bloc = Object.assign(document.createElement('details'), { className: 'sources' });
  bloc.append(Object.assign(document.createElement('summary'), { textContent: `${resultats.length} source(s)` }));
  for (const r of resultats) {
    const lien = Object.assign(document.createElement('a'), {
      href: r.url, textContent: r.titre, target: '_blank', rel: 'noopener noreferrer' });
    lien.append(Object.assign(document.createElement('small'), { textContent: new URL(r.url).hostname }));
    bloc.append(lien);
  }
  derniere = null;
  ajouter(bloc);
}

// ───── Google ─────
function proposerConnexion() {
  if (!connexion || connexion.connecte() || $('chat').querySelector('.connexion')) return;
  const b = Object.assign(document.createElement('button'), { type: 'button', className: 'connexion', textContent: 'Connecter Google' });
  b.addEventListener('click', connecterGoogle);
  derniere = null;
  ajouter(b);
}
async function connecterGoogle() {
  try {
    await connexion.connecter();
    ecrire('systeme', 'Google Contacts et Gmail connectés (environ une heure).');
  } catch (e) {
    ecrire('systeme', e.message);
    $('r-message').textContent = e.message;
  }
}
function etatGoogle(actif) {
  if (actif) for (const b of $('chat').querySelectorAll('.connexion')) b.remove();
  else if (attente?.direct) fermerAttente('annulée : Google déconnecté');
  $('r-google').textContent = actif ? 'Déconnecter Google' : 'Connecter Google';
}

const outils = creerOutils({
  proposer, taches, rechercher, demanderRecherche, demanderRetrait, memoire,
  donneesReelles: () => Boolean(reglages?.reel),
  changer: () => garder('taches', JSON.stringify(taches)),
  annuaire: () => {
    if (!reglages?.reel) return annuaireDemo;
    if (!connexion?.connecte()) throw new Error("Google n'est pas connecté : l'utilisateur doit toucher « Connecter Google ».");
    return connexion.client.annuaire;
  },
  messagerie: () => (connexion?.connecte() ? connexion.client.messagerie : null),
});
async function executer(nom, args, valide, origine) {
  const resultat = await outils.executer(nom, args, valide, origine);
  if (resultat.erreur && /connect/i.test(resultat.erreur)) proposerConnexion();
  return resultat;
}

// ───── Session unique pour l'écrit et la voix ─────
function ouvrirSession() {
  if (session) return session;
  outils.nouvelleSession();
  const s = creerSession({
    obtenirJeton: () => appeler('/api/jeton', { action: 'jeton' }),
    executer, ecrire,
    annulerAction: (id) => { if (attente?.origine === id) fermerAttente('annulée'); },
    finTour: () => { derniere = null; },
    activite: (actif) => { reflexion = actif; },
    etatMicro: (actif) => { if (!session || session === s) montrerMicro(actif); },
    fin: (raison) => {
      if (session !== s) return;
      session = null;
      reflexion = false;
      derniere = null;
      montrerMicro(false);
      if (attente) {
        fermerAttente('annulée : session terminée');
        ecrire('systeme', 'La confirmation en attente est annulée : la session est terminée. Redemandez.');
      }
      if (raison) ecrire('systeme', raison);
    },
  });
  session = s;
  return s;
}
function montrerMicro(actif) {
  micro = actif;
  $('action').classList.toggle('actif', actif);
  majBouton();
}
function majBouton() {
  const envoi = $('saisie').value.trim() !== '';
  $('action').classList.toggle('envoi', envoi);
  $('action').setAttribute('aria-label', envoi ? 'Envoyer' : micro ? 'Couper le micro' : 'Parler à SASUKE');
}
function pretAUtiliser() {
  if (code && reglages && accord === (reglages.reel ? 'reel' : 'demo')) return true;
  ouvrirReglages();
  return false;
}
async function envoyer() {
  const texte = $('saisie').value.trim();
  if (!texte || !pretAUtiliser()) return;
  $('saisie').value = '';
  majBouton();
  derniere = null;
  ecrire('vous', texte);
  derniere = null;
  reflexion = true;
  try {
    await ouvrirSession().envoyerTexte(texte);
  } catch (e) {
    reflexion = false;
    ecrire('systeme', e.message);
    $('saisie').value = texte;
    majBouton();
  }
}
$('form').addEventListener('submit', (e) => { e.preventDefault(); envoyer(); });
$('saisie').addEventListener('input', () => {
  if (micro && $('saisie').value.trim()) session?.couperMicro(); // écrire coupe le micro
  majBouton();
});
$('action').addEventListener('click', () => {
  if ($('saisie').value.trim()) { envoyer(); return; }
  if (micro) { session?.couperMicro(); return; }
  if (!pretAUtiliser()) return;
  ouvrirSession().activerMicro();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && micro) session?.couperMicro();
  if (!document.hidden) nettoyerEcran();
});
setInterval(nettoyerEcran, 60000);

// Sur iPhone, le clavier recouvre la page : on suit la hauteur réellement visible.
const vue = window.visualViewport;
if (vue) {
  const ajuster = () => {
    if (Math.abs(vue.scale - 1) > 0.01) return; // ne pas réagir au zoom
    document.documentElement.style.setProperty('--hauteur', `${Math.round(vue.height)}px`);
    window.scrollTo(0, 0);
    $('chat').scrollTop = $('chat').scrollHeight;
  };
  vue.addEventListener('resize', ajuster);
  ajuster();
}

// ───── Réglages (première ouverture, puis par la roue) ─────
function afficherReglages() {
  const reel = Boolean(reglages?.reel);
  $('r-code').value = code;
  $('r-accord-bloc').hidden = !reglages;
  $('r-accord-texte').textContent = reel
    ? "J'accepte que mes demandes, ainsi que les contacts et e-mails que SASUKE consulte, soient traités par Google (Gemini), et mes recherches par Tavily."
    : "Démonstration : je n'utiliserai que des données fictives. L'offre gratuite de Gemini peut les utiliser et les faire relire ; Tavily reçoit les recherches.";
  $('r-accord').checked = Boolean(reglages) && accord === (reel ? 'reel' : 'demo');
  $('r-google').hidden = !connexion;
  $('banniere').hidden = !reglages || reel;
  $('r-journal').replaceChildren(...journal.slice(0, 10).map((t) => Object.assign(document.createElement('li'), { textContent: t })));
}
function ouvrirReglages() {
  if (micro) session?.couperMicro();
  afficherReglages();
  if (!$('reglages').open) $('reglages').showModal();
}
async function chargerReglages() {
  const recus = await appeler('/api/jeton', { action: 'config' });
  if (recus.reel && !connexion) {
    await chargerConnexion();
    connexion = creerConnexion({ ...recus.google, change: etatGoogle });
  }
  reglages = recus; // seulement si tout a réussi, pour pouvoir réessayer
  afficherReglages();
}
$('roue').addEventListener('click', ouvrirReglages);
$('r-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('r-message').textContent = '';
  const saisi = $('r-code').value.trim();
  try {
    if (!saisi) throw new Error("Saisissez votre code d'accès.");
    if (saisi !== code || !reglages) {
      code = saisi;
      reglages = null;
      await chargerReglages();
      garder('code', $('r-memoriser').checked ? code : null);
    }
    const mode = reglages.reel ? 'reel' : 'demo';
    if (!$('r-accord').checked) { $('r-message').textContent = 'Cochez la case pour continuer.'; return; }
    accord = mode;
    garder('accord', mode);
    garder('code', $('r-memoriser').checked ? code : null);
    $('reglages').close();
  } catch (err) {
    $('r-message').textContent = err.message;
  }
});
$('r-fermer').addEventListener('click', () => $('reglages').close());
$('r-google').addEventListener('click', () => {
  if (connexion.connecte()) connexion.deconnecter();
  else connecterGoogle();
});
$('r-oublier').addEventListener('click', () => {
  fermerAttente('annulée');
  session?.fermer();
  connexion?.deconnecter();
  code = ''; accord = null; reglages = null;
  memoire.effacer();
  for (const cle of ['code', 'accord', 'taches', 'journal', 'memoire']) garder(cle, null);
  taches.length = 0; journal.length = 0;
  $('chat').replaceChildren();
  document.body.classList.remove('en-conversation');
  derniere = null;
  afficherReglages();
});

const noyau = creerNoyau($('noyau'), () => (recherches || reflexion ? 'recherche' : attente ? 'confirmation' : null));
noyau.brancher(() => session?.niveau() ?? null);

if (code) for (const e of memoire.visibles()) if (e.q !== 'action') bulle(e.q, e.x, e.t);
if (code) chargerReglages().catch((e) => { ouvrirReglages(); $('r-message').textContent = e.message; });
else ouvrirReglages();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js');
