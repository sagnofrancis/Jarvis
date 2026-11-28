import test from 'node:test';
import assert from 'node:assert/strict';
import { construireMime, analyserAdresse, texteDuMessage, creerClientGoogle, decoder } from '../src/google.js';
import { preparerAction } from '../src/core.js';

const b64 = (s) => Buffer.from(s).toString('base64url');

test('e-mail : accents et protection contre l’injection d’en-têtes', () => {
  const mime = construireMime({ destination: 'a@x.com', objet: 'Réunion été\r\nBcc: z@y.com ' + 'é'.repeat(80),
    message: 'Bonjour, à demain.\r\nBcc: z@y.com', fil: { messageId: '<m1@x>\r\nBcc: z@y.com', references: 'Bcc: z <r0@x>' } });
  const [entetes, corps] = mime.split('\r\n\r\n');
  assert.doesNotMatch(entetes, /^Bcc:/m);
  assert.match(entetes, /^To: a@x\.com$/m);
  assert.match(entetes, /^In-Reply-To: <m1@x>$/m);
  assert.ok(entetes.split('\r\n').every((l) => l.length <= 78));
  assert.equal(Buffer.from(corps.replace(/\r\n/g, ''), 'base64').toString(), 'Bonjour, à demain.\r\nBcc: z@y.com');
  const objet = [...entetes.matchAll(/=\?UTF-8\?B\?([^?]+)\?=/g)].map((m) => Buffer.from(m[1], 'base64').toString()).join('');
  assert.ok(objet.startsWith('Réunion été Bcc: z@y.com é'));
  assert.match(construireMime({ destination: 'a@x.com', objet: '', message: 'x' }), /^Subject: \r$/m);
  assert.throws(() => construireMime({ destination: 'a@x.com, b@y.com', objet: '', message: 'x' }));
});
test('adresse de réponse : la vraie adresse, ou rien en cas de doute', () => {
  assert.equal(analyserAdresse('"<chef@datech.pro>" <pirate@evil.com>').adresse, 'pirate@evil.com');
  assert.equal(analyserAdresse('"Diallo, M." <m@x.com>').adresse, 'm@x.com');
  assert.equal(analyserAdresse('m@x.com').adresse, 'm@x.com');
  assert.equal(analyserAdresse('a <a@x.com>, b <b@y.com>'), null);
  assert.equal(analyserAdresse('a@x.com, b@y.com'), null);
  assert.equal(analyserAdresse('<a@x.com> <b@y.com>'), null);
});
test('texte d’un message : texte brut préféré, HTML nettoyé', () => {
  assert.equal(texteDuMessage({ parts: [{ mimeType: 'text/html', body: { data: b64('<b>h</b>') } },
    { mimeType: 'text/plain', body: { data: b64('Été') } }] }), 'Été');
  assert.equal(texteDuMessage({ mimeType: 'text/html', body: { data: b64('<style>x{}</style><p>Salut</p>') } }), 'Salut');
  assert.equal(decoder(b64('à')), 'à');
});
test('contacts Google, réponse à un e-mail et envoi', async () => {
  const appels = [];
  const entetes = (o) => Object.entries(o).map(([name, value]) => ({ name, value }));
  const client = creerClientGoogle({ jeton: () => 'J', fetch: async (url, o) => {
    appels.push({ url, o });
    if (url.includes('searchContacts')) return Response.json({ results: [{ person: { resourceName: 'people/1',
      names: [{ displayName: 'Test Contact' }], phoneNumbers: [{ value: '620 00 00 00', canonicalForm: '+224620000000' }],
      emailAddresses: [{ value: 't@example.com' }] } }] });
    if (url.endsWith('/send')) return Response.json({ id: 'envoye' });
    return Response.json({ threadId: 'T1', payload: { headers: entetes({ From: 'Chef <chef@example.com>',
      'Reply-To': 'autre@example.net', Subject: 'Devis', 'Message-ID': '<abc@mail>' }) } });
  } });
  const [c] = await client.annuaire.chercher('test');
  assert.equal(client.annuaire.trouver(c.id), c);
  assert.equal((await client.annuaire.chercher('test'))[0].id, c.id);
  assert.equal(preparerAction({ canal: 'whatsapp', message: 'x' }, { contact: c }).lien, 'https://wa.me/224620000000?text=x');
  const reponse = await client.messagerie.reponse('m1');
  const action = preparerAction({ canal: 'email', message: 'Reçu.' }, { reponse, envoiDirect: true });
  assert.equal(action.destination, 'autre@example.net');
  assert.match(action.alerte, /chef@example\.com/);
  assert.equal(action.objet, 'Re: Devis');
  assert.equal(action.lien, null);
  assert.ok(!appels.some((a) => a.url.endsWith('/send')), 'rien ne part pendant la préparation');
  await client.envoyer(action);
  const envoi = appels.at(-1);
  assert.equal(envoi.o.headers.authorization, 'Bearer J');
  assert.equal(JSON.parse(envoi.o.body).threadId, 'T1');
  assert.match(decoder(JSON.parse(envoi.o.body).raw), /To: autre@example\.net/);
  await assert.rejects(client.messagerie.lire('../profile'));
});
test('jeton Google expiré : message clair et aucune requête sans jeton', async () => {
  let expire = false, n = 0;
  await assert.rejects(creerClientGoogle({ jeton: () => 'J', expiration: () => { expire = true; },
    fetch: async () => new Response('{}', { status: 401 }) }).profil(), /Reconnectez/);
  assert.ok(expire);
  await assert.rejects(creerClientGoogle({ jeton: () => null, fetch: async () => { n++; } }).profil(), /Reconnectez/);
  assert.equal(n, 0);
});
