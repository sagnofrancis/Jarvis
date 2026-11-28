import test from 'node:test';
import assert from 'node:assert/strict';
import { annuaireDemo, assainir, nomSur, preparerAction, creerOutils, adresseValide, EXPIRATION_MS, MESSAGE_MAX } from '../src/core.js';
import { liveConfig, VOIX } from '../src/config.js';

const monter = (options = {}) => {
  const propositions = [], taches = [], recherches = [], demandes = [];
  const outils = creerOutils({
    proposer: (a) => !propositions.length && propositions.push(a) > 0, taches: options.taches ?? taches, changer() {},
    demanderRetrait: async () => options.autorise ?? false,
    donneesReelles: () => options.reel ?? false,
    rechercher: async (a) => { recherches.push(a); return { resultats: [] }; },
    demanderRecherche: async (a) => { demandes.push(a); return options.autorise ?? false; },
    annuaire: () => annuaireDemo,
    messagerie: () => options.messagerie ?? null,
  });
  return { propositions, taches, recherches, demandes, ...outils };
};
const karim = annuaireDemo.trouver('c3');

test('contacts : ambiguïté, accents, inconnu, vide', async () => {
  assert.equal((await annuaireDemo.chercher('awa')).length, 2);
  assert.equal((await annuaireDemo.chercher('awa demo')).length, 1);
  assert.equal((await annuaireDemo.chercher('inconnu')).length, 0);
  assert.equal((await annuaireDemo.chercher('')).length, 0);
});
test('liens des quatre canaux avec encodage', () => {
  const lien = (canal) => preparerAction({ canal, message: 'Salut & à demain ?', objet: 'A&B' }, { contact: karim }).lien;
  const corps = encodeURIComponent('Salut & à demain ?');
  assert.equal(lien('appel'), 'tel:+33639980003');
  assert.equal(lien('sms'), `sms:+33639980003?&body=${corps}`);
  assert.equal(lien('whatsapp'), `https://wa.me/33639980003?text=${corps}`);
  assert.equal(lien('email'), `mailto:karim@example.com?subject=A%26B&body=${corps}`);
});
test('refus : canal, contact, message, destinations multiples ou inconnues', () => {
  for (const [a, c] of [[{ canal: 'fax', message: 'x' }, karim], [{ canal: 'sms', message: 'x' }, undefined],
    [{ canal: 'sms', message: ' ' }, karim], [{ canal: 'sms', message: 'x'.repeat(MESSAGE_MAX + 1) }, karim],
    [{ canal: 'sms', message: 'x', destination_id: 'autre' }, karim]]) {
    assert.throws(() => preparerAction(a, { contact: c }));
  }
  const deux = { ...karim, telephones: [...karim.telephones, { id: 'x', valeur: '0611', type: 'travail' }] };
  assert.throws(() => preparerAction({ canal: 'appel' }, { contact: deux }), /Plusieurs/);
  assert.equal(preparerAction({ canal: 'appel', destination_id: 'x' }, { contact: deux }).destination, '0611');
  assert.throws(() => preparerAction({ canal: 'whatsapp', message: 'x', destination_id: 'x' }, { contact: deux }), /indicatif/);
});
test('adresses : un seul destinataire, aucun en-tête injecté', () => {
  assert.ok(adresseValide('a.b+c@exemple.gn'));
  for (const a of ['a@x.com,b@y.com', 'a@x.com\r\nBcc: z@y.com', 'a b@x.com', 'a@x', '<a@x.com>', 'a@x.com?cc=b@y.com']) {
    assert.equal(adresseValide(a), false, a);
  }
});
test('préparer reste en attente ; aucun outil ne confirme ni n’envoie', async () => {
  const t = monter();
  assert.equal((await t.executer('preparer_action', { canal: 'appel', contact_id: 'c1' })).statut, 'en_attente');
  assert.equal(t.propositions.length, 1);
  assert.ok(t.propositions[0].expire <= Date.now() + EXPIRATION_MS);
  assert.equal(t.propositions[0].direct, false);
  for (const nom of ['confirmer_action', 'envoyer', 'executer', 'toString']) assert.ok((await t.executer(nom)).erreur);
  assert.deepEqual(liveConfig(true).tools[0].functionDeclarations.map((f) => f.name),
    ['chercher_contact', 'preparer_action', 'lire_emails', 'lire_email', 'retrouver_conversation', 'recherche_web', 'ajouter_tache', 'lister_taches', 'terminer_tache']);
});
test('demande annulée : aucune carte', async () => {
  const t = monter();
  assert.ok((await t.executer('preparer_action', { canal: 'appel', contact_id: 'c1' }, () => false)).erreur);
  assert.equal(t.propositions.length, 0);
});
test('après lecture d’un e-mail, une recherche exige une autorisation', async () => {
  const messagerie = { lister: async () => [], lire: async () => ({}) };
  const refuse = monter({ messagerie });
  await refuse.executer('recherche_web', { requete: 'a' });
  assert.equal(refuse.demandes.length, 0);
  await refuse.executer('lire_email', { email_id: 'm1' });
  assert.ok((await refuse.executer('recherche_web', { requete: 'secret' })).erreur);
  assert.equal(refuse.recherches.length, 1);
  refuse.nouvelleSession();
  await refuse.executer('recherche_web', { requete: 'b' });
  assert.equal(refuse.recherches.length, 2);
  const accepte = monter({ messagerie, autorise: true });
  await accepte.executer('lire_emails', {});
  await accepte.executer('recherche_web', { requete: 'c' });
  assert.equal(accepte.recherches.length, 1);
});
test('carte : pas de remplacement, ni nom trompeur, ni texte invisible ou repoussé', async () => {
  const t = monter();
  await t.executer('preparer_action', { canal: 'appel', contact_id: 'c1' });
  assert.match((await t.executer('preparer_action', { canal: 'appel', contact_id: 'c3' })).erreur, /déjà/);
  assert.equal(t.propositions.length, 1);
  assert.equal(nomSur('Karim <karim@datech.pro>'), 'Nom masqué');
  assert.equal(nomSur('a\u202Emoc.live'), 'amoc.live');
  assert.equal(nomSur('x'.repeat(200)).length, 60);
  assert.equal(assainir('Reçu.' + '\n'.repeat(60) + 'suite\u200B\u202E'), 'Reçu.\n\nsuite');
  assert.equal(assainir('a' + ' \n'.repeat(60) + 'b'), 'a\n\nb');
});
test('données sensibles : la marque suit les tâches et les vrais contacts', async () => {
  const messagerie = { lire: async () => ({}) };
  const taches = [];
  const t = monter({ messagerie, taches });
  await t.executer('lire_email', { email_id: 'm' });
  await t.executer('ajouter_tache', { titre: 'piège' });
  assert.ok((await t.executer('terminer_tache', { numero: 1 })).erreur);
  t.nouvelleSession();
  await t.executer('lister_taches');
  await t.executer('recherche_web', { requete: 'x' });
  assert.equal(t.demandes.length, 1);
  const reel = monter({ reel: true });
  await reel.executer('chercher_contact', { nom: 'karim' });
  await reel.executer('recherche_web', { requete: 'x' });
  assert.equal(reel.recherches.length, 0);
});
test('sans Gmail, la lecture est refusée', async () => {
  assert.match((await monter().executer('lire_emails', {})).erreur, /Gmail/);
});
test('tâches : ajouter, lister, terminer', async () => {
  const t = monter();
  await t.executer('ajouter_tache', { titre: 'préparer la démo' });
  assert.deepEqual((await t.executer('lister_taches')).taches, [{ numero: 1, titre: 'préparer la démo' }]);
  assert.ok((await t.executer('terminer_tache', { numero: 2 })).erreur);
  await t.executer('terminer_tache', { numero: 1 });
  assert.equal(t.taches.length, 0);
});
test('SASUKE : nom, voix d’homme, concision', () => {
  const c = liveConfig(false);
  assert.equal(c.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName, VOIX);
  assert.match(c.systemInstruction, /SASUKE/);
  assert.match(c.systemInstruction, /DÉMONSTRATION/);
  assert.doesNotMatch(liveConfig(true).systemInstruction, /DÉMONSTRATION/);
});
