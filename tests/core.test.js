import test from 'node:test';
import assert from 'node:assert/strict';
import { chercherContacts, preparerAction, creerOutils, commandeLocale, EXPIRATION_MS } from '../src/core.js';
import { LIVE_CONFIG } from '../src/config.js';

const monter = () => {
  const propositions = [], taches = [];
  return { propositions, taches, executer: creerOutils({ proposer: (a) => propositions.push(a), taches, changer() {} }) };
};
test('recherche : ambiguïté, accents, inconnu, vide', () => {
  assert.equal(chercherContacts('awa').length, 2);
  assert.equal(chercherContacts('awa demo').length, 1);
  assert.equal(chercherContacts('inconnu').length, 0);
  assert.equal(chercherContacts('').length, 0);
});
test('liens des quatre canaux avec encodage', () => {
  const lien = (canal) => preparerAction({ canal, contact_id: 'c3', message: 'Salut & à demain ?', objet: 'A&B' }).lien;
  const corps = encodeURIComponent('Salut & à demain ?');
  assert.equal(lien('appel'), 'tel:+33639980003');
  assert.equal(lien('sms'), `sms:+33639980003?&body=${corps}`);
  assert.equal(lien('whatsapp'), `https://wa.me/33639980003?text=${corps}`);
  assert.equal(lien('email'), `mailto:karim@example.com?subject=A%26B&body=${corps}`);
});
test('refus : canal, contact, message vide ou trop long', () => {
  for (const a of [{ canal: 'fax', contact_id: 'c1', message: 'x' }, { canal: 'sms', contact_id: 'zz', message: 'x' },
    { canal: 'sms', contact_id: 'c1', message: ' ' }, { canal: 'sms', contact_id: 'c1', message: 'x'.repeat(1001) }]) {
    assert.throws(() => preparerAction(a));
  }
});
test('préparer reste en attente ; aucun outil ne confirme', () => {
  const t = monter();
  assert.equal(t.executer('preparer_action', { canal: 'appel', contact_id: 'c1' }).statut, 'en_attente');
  assert.equal(t.propositions.length, 1);
  assert.ok(t.propositions[0].expire <= Date.now() + EXPIRATION_MS);
  for (const nom of ['confirmer_action', 'envoyer', 'executer']) assert.ok(t.executer(nom).erreur);
  assert.deepEqual(LIVE_CONFIG.tools[0].functionDeclarations.map((f) => f.name),
    ['chercher_contact', 'preparer_action', 'recherche_web', 'ajouter_tache', 'lister_taches']);
});
test('mode local', () => {
  const t = monter();
  assert.match(commandeLocale('appelle Awa', t.executer), /Précisez/);
  assert.equal(t.propositions.length, 0);
  commandeLocale('WhatsApp à Karim : Bonjour', t.executer);
  commandeLocale('e-mail à Karim : Bonjour', t.executer);
  assert.deepEqual(t.propositions.map((a) => a.canal), ['whatsapp', 'email']);
  commandeLocale('tâche : préparer la démo', t.executer);
  assert.deepEqual(t.taches, ['préparer la démo']);
});
