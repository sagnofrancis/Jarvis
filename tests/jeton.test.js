import test from 'node:test';
import assert from 'node:assert/strict';
import jeton from '../netlify/functions/token.js';

const CODE = 'code-de-test-tres-long-123456';
const demande = (corps, code = CODE) => new Request('http://x/', {
  method: 'POST', headers: { 'x-access-code': code }, body: JSON.stringify(corps) });

test('données réelles : seulement si tout est configuré, et jamais sans le code', async () => {
  Object.assign(process.env, { JARVIS_ACCESS_CODE: CODE, GOOGLE_CLIENT_ID: 'id.apps', GOOGLE_PROPRIETAIRE: 'p@example.com' });
  delete process.env.GEMINI_FACTURATION_ACTIVE;
  assert.equal((await jeton(demande({ action: 'config' }, 'faux'))).status, 401);
  assert.deepEqual(await (await jeton(demande({ action: 'config' }))).json(), { reel: false, google: null });
  process.env.GEMINI_FACTURATION_ACTIVE = 'oui';
  assert.deepEqual(await (await jeton(demande({ action: 'config' }))).json(),
    { reel: true, google: { clientId: 'id.apps', proprietaire: 'p@example.com' } });
  assert.equal((await jeton(demande({}))).status, 400);
});
