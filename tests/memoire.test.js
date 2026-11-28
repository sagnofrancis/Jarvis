import test from 'node:test';
import assert from 'node:assert/strict';
import { creerMemoire, ECRAN_MS } from '../src/memoire.js';
import { creerOutils } from '../src/core.js';

const JOUR = ECRAN_MS;
const monter = () => {
  let t = new Date(2026, 10, 25, 12).getTime(), disque = [];
  const m = creerMemoire({ maintenant: () => t, enregistrer: (e) => { disque = structuredClone(e); } });
  return { m, avance: (ms) => { t += ms; }, disque: () => disque, horloge: () => t };
};

test('après 24 h : retiré de l’écran mais retrouvable, avec la réponse', () => {
  const { m, avance } = monter();
  m.ajouter('vous', 'Le devis du client Alpha est prévu vendredi');
  m.ajouter('sasuke', 'C’est noté.');
  avance(JOUR - 1000);
  assert.equal(m.visibles().length, 2);
  avance(2000);
  assert.equal(m.visibles().length, 0);
  m.ajouter('vous', 'Rappelle-moi ce qu’on a dit sur le devis');
  const r = m.chercher({ recherche: 'rappelle le DEVIS' });
  assert.deepEqual(r.messages.map((x) => x.texte), ['Le devis du client Alpha est prévu vendredi', 'C’est noté.']);
  assert.equal(r.messages[0].jour, '2026-11-25');
  assert.equal(m.chercher({ recherche: 'licorne' }).messages.length, 0);
});
test('par jour, conservation de 90 jours, relecture après redémarrage, effacement', () => {
  const { m, avance, disque, horloge } = monter();
  m.ajouter('vous', 'ancien');
  avance(JOUR);
  assert.equal(m.chercher({ jour: 'hier' }).messages[0].texte, 'ancien');
  assert.equal(m.chercher({ jour: '2026-01-01' }).messages.length, 0);
  assert.equal(creerMemoire({ initial: disque(), maintenant: horloge }).chercher({}).messages.length, 1);
  avance(90 * JOUR);
  assert.equal(m.chercher({}).messages.length, 0);
  m.ajouter('vous', 'x');
  m.effacer();
  assert.deepEqual(disque(), []);
});
test('taille bornée et entrées abîmées ignorées', () => {
  const m = creerMemoire({ initial: [null, { t: 'x' }] });
  for (let i = 0; i < 100; i++) m.ajouter('sasuke', 'a'.repeat(6000));
  assert.ok(m.visibles().reduce((n, e) => n + e.x.length, 0) <= 400000);
});
test('rappeler un passage issu d’un e-mail impose l’autorisation des recherches', async () => {
  const { m, avance } = monter();
  m.ajouter('sasuke', 'Résumé confidentiel du devis', true);
  avance(JOUR * 2);
  let demandes = 0;
  const o = creerOutils({ memoire: m, taches: [], changer() {}, proposer() {}, annuaire() {}, messagerie: () => null,
    rechercher: async () => ({}), demanderRecherche: async () => { demandes++; return false; } });
  assert.equal((await o.executer('retrouver_conversation', { recherche: 'devis' })).messages.length, 1);
  await o.executer('recherche_web', { requete: 'x' });
  assert.equal(demandes, 1);
});
