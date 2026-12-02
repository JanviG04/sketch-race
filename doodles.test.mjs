import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createGameServer } from './server.mjs';
import { createDoodleApi } from './doodles.mjs';

const image = 'iVBORw0KGgoAAAANSUhEUgAAAYAAAAGAAQAAAACMvIgSAAAAL0lEQVR4nO3GsQ0AAAgDoI7+f7Fb/cHARAIAAAAA1FwBAAAAAAAAAAAAAAAA+GsB/AcACWvmkyUAAAAASUVORK5CYII=';

test('pairing is single-use, latest doodles are private, and a restart preserves them', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'partner-doodle-test-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const database = join(directory, 'pairs.json');
  const notified = [];
  const server = createGameServer(undefined, undefined, createDoodleApi(database, token => notified.push(token)));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const origin = 'http://127.0.0.1:' + server.address().port;

  async function api(path, expected, body, token) {
    const response = await fetch(origin + '/api/doodles/' + path, {
      method: body ? 'POST' : 'GET',
      headers: {
        'Content-Type': 'application/json',
        ...(token && { Authorization: 'Bearer ' + token }),
      },
      body: body && JSON.stringify(body),
    });
    assert.equal(response.status, expected);
    return response.json();
  }

  const first = await api('create', 201, {});
  await api('send', 409, { image }, first.token);
  const second = await api('join', 200, { code: first.code });
  await api('join', 404, { code: first.code });
  await api('latest', 401);
  await api('push-token', 200, { token: 'android-token' }, second.token);
  await api('send', 400, { image: 'invalid' }, first.token);
  await api('send', 200, { image }, first.token);
  assert.deepEqual(notified, ['android-token']);
  assert.equal((await api('latest', 200, undefined, second.token)).doodle.image, image);
  assert.equal((await api('latest', 200, undefined, first.token)).doodle, null);
  const otherPair = await api('create', 201, {});
  assert.equal((await api('latest', 200, undefined, otherPair.token)).doodle, null);

  const reload = createDoodleApi(database);
  await reload({ method: 'GET', headers: { authorization: 'Bearer ' + second.token } },
    '/api/doodles/latest', undefined, (status, result) => {
      assert.equal(status, 200);
      assert.equal(result.doodle.image, image);
    });
});
