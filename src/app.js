import { CONTACTS, creerOutils, commandeLocale } from './core.js';
import { demarrerVoix } from './voice.js';
import { creerNoyau } from './noyau.js';

const $ = (id) => document.getElementById(id);
const charger = (cle) => {
  try { const v = JSON.parse(localStorage.getItem(cle)); return Array.isArray(v) ? v : []; } catch { return []; }
};
const sauver = (cle, v) => { try { localStorage.setItem(cle, JSON.stringify(v)); } catch { /* stockage indisponible */ } };

const taches = charger('taches');
const journal = charger('journal');
let attente = null, minuterie, arretVoix = null, vocalActif = false, derniere = null;

function liste(id, elements) {
  $(id).replaceChildren(...elements.map((t) => Object.assign(document.createElement('li'), { textContent: t })));
}
function afficher() {
  liste('taches', taches);
  liste('journal', journal);
  $('nb-taches').textContent = taches.length;
  $('nb-actions').textContent = journal.length;
  sauver('taches', taches);
}
function noter(texte) {
  journal.unshift(`${new Date().toLocaleTimeString('fr-FR')} — ${texte}`);
  journal.length = Math.min(journal.length, 30);
  sauver('journal', journal);
  afficher();
}
function ecrire(qui, texte, suite = false) {
  if (suite && derniere?.qui === qui) derniere.el.textContent += texte;
  else {
    const el = Object.assign(document.createElement('p'), { className: qui, textContent: texte });
    $('chat').append(el);
    derniere = { qui, el };
  }
  $('chat').scrollTop = $('chat').scrollHeight;
}
function fermerAction(raison) {
  if (!attente) return;
  noter(`${attente.canal} / ${attente.contact.nom} : ${raison}`);
  attente = null;
  clearTimeout(minuterie);
  $('confirmation').hidden = true;
  $('c-ouvrir').removeAttribute('href');
}
function proposer(action) {
  fermerAction('remplacée');
  attente = action;
  const { canal, contact, message, objet } = action;
  $('c-canal').textContent = canal.toUpperCase();
  $('c-dest').textContent = `${contact.nom} — ${canal === 'email' ? contact.email : contact.tel}`;
  $('c-objet').textContent = objet ? `Objet : ${objet}` : '';
  $('c-message').textContent = message;
  $('c-ouvrir').href = action.lien;
  // Nouvel onglet seulement pour les liens web (WhatsApp).
  if (canal === 'whatsapp') $('c-ouvrir').target = '_blank';
  else $('c-ouvrir').removeAttribute('target');
  $('confirmation').hidden = false;
  $('confirmation').scrollIntoView({ block: 'nearest' });
  minuterie = setTimeout(() => fermerAction('expirée'), action.expire - Date.now());
}

const noyau = creerNoyau($('noyau'), () => (recherches ? 'recherche' : attente ? 'confirmation' : null));
let recherches = 0;

function montrerResultats(requete, resultats) {
  $('veille-titre').textContent = `Veille : ${requete}`;
  $('resultats').replaceChildren(...resultats.map((r) => {
    const carte = document.createElement('li');
    const lien = Object.assign(document.createElement('a'), {
      href: r.url, textContent: r.titre, target: '_blank', rel: 'noopener noreferrer' });
    carte.append(lien,
      Object.assign(document.createElement('small'), { textContent: new URL(r.url).hostname }),
      Object.assign(document.createElement('p'), { textContent: r.extrait }));
    return carte;
  }));
  $('veille').hidden = false;
}
async function rechercher({ requete, source = 'web' }) {
  const code = $('code').value;
  if (!code) throw new Error("Saisissez votre code d'accès pour lancer une recherche.");
  recherches++;
  try {
    const rep = await fetch('/.netlify/functions/search', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-access-code': code },
      body: JSON.stringify({ requete, source }),
      signal: AbortSignal.timeout(15000),
    });
    const corps = await rep.json().catch(() => ({}));
    if (!rep.ok) throw new Error(corps.erreur ?? `Erreur ${rep.status}`);
    montrerResultats(requete, corps.resultats);
    return corps;
  } finally {
    recherches--;
  }
}
const executer = creerOutils({ proposer, taches, changer: afficher, rechercher });

$('c-ouvrir').addEventListener('click', (e) => {
  if (!attente || Date.now() > attente.expire) { e.preventDefault(); fermerAction('expirée'); return; }
  setTimeout(() => fermerAction("ouverture demandée (envoi non vérifié)"), 0);
});
$('c-annuler').addEventListener('click', () => fermerAction('annulée'));

$('form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const saisie = $('saisie').value.trim();
  if (!saisie) return;
  $('saisie').value = '';
  ecrire('vous', saisie);
  ecrire('jarvis', await commandeLocale(saisie, executer));
});

function etatVoix(actif) {
  vocalActif = actif;
  $('micro').textContent = actif ? 'Arrêter le micro' : 'Parler à J.A.R.V.I.S';
  $('etat').textContent = actif ? 'Micro actif' : 'Mode local';
}
$('micro').addEventListener('click', async () => {
  if (vocalActif) { arretVoix?.(); return; }
  if (!$('accord').checked) { ecrire('systeme', "Cochez d'abord l'engagement sur les données fictives."); return; }
  const code = $('code').value;
  if (!code) { ecrire('systeme', "Saisissez votre code d'accès."); return; }
  etatVoix(true);
  $('micro').disabled = true; // pendant la connexion
  arretVoix = await demarrerVoix({
    code, executer, ecrire, niveau: noyau.brancher,
    annulerAction: () => fermerAction('annulée par la session'),
    fin: (raison) => { etatVoix(false); ecrire('systeme', raison); },
  });
  $('micro').disabled = false;
});
// Couper le micro quand l'application passe en arrière-plan.
document.addEventListener('visibilitychange', () => { if (document.hidden && vocalActif) arretVoix?.(); });

for (const b of document.querySelectorAll('[data-exemple]')) {
  b.addEventListener('click', () => { $('saisie').value = b.dataset.exemple; $('saisie').focus(); });
}

liste('contacts', CONTACTS.map((c) => c.nom));
afficher();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js');
