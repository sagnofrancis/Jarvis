import test from 'node:test';
import assert from 'node:assert/strict';
import recherche from '../netlify/functions/search.js';

const CODE = 'code-de-test-tres-long-123456';
const demande = (corps, code = CODE) => new Request('http://x/', {
  method: 'POST', headers: { 'x-access-code': code }, body: JSON.stringify(corps) });

test('recherche : accès, validation, filtrage et domaines des réseaux', async (t) => {
  Object.assign(process.env, { JARVIS_ACCESS_CODE: CODE, TAVILY_API_KEY: 'fausse-cle' });
  const envois = [];
  t.mock.method(globalThis, 'fetch', async (url, o) => {
    envois.push(JSON.parse(o.body));
    return Response.json({ results: [{ title: 'Ok', url: 'https://example.com/a', content: 'x'.repeat(900) },
      { title: 'Piège', url: 'javascript:alert(1)' }] });
  });
  assert.equal((await recherche(demande({ requete: 'ia' }, 'faux'))).status, 401);
  for (const c of [{}, { requete: ' ' }, { requete: 'a'.repeat(301) }, { requete: 'ia', source: 'visage' }]) {
    assert.equal((await recherche(demande(c))).status, 400);
  }
  assert.equal(envois.length, 0);
  const { resultats } = await (await recherche(demande({ requete: 'ia', source: 'reseaux' }))).json();
  assert.equal(resultats.length, 1);
  assert.equal(resultats[0].extrait.length, 600);
  assert.ok(envois[0].include_domains.includes('linkedin.com'));
  await recherche(demande({ requete: 'ia', source: 'actualites' }));
  assert.equal(envois[1].topic, 'news');
  assert.equal(envois[1].include_domains, undefined);
});
