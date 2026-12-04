import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createGameServer } from './server.mjs';
import { hardLabels, labels, recognize } from './judge.mjs';

test('Hard drawing prompts do not appear in Classic', () => {
  assert.equal(hardLabels.length, 6);
  assert.equal(labels.length, 12);
  assert.ok(hardLabels.every(label => !labels.includes(label)));
});

test('the real classifier recognizes a rough house and rejects a single dot', () => {
  const house = [
    [[100, 240, 380, 350, 350, 130, 130, 100], [160, 55, 160, 160, 306, 306, 160, 160]],
    [[214, 214, 265, 265], [306, 213, 213, 306]],
    [[151, 194, 194, 151, 151], [183, 183, 226, 226, 183]],
    [[286, 329, 329, 286, 286], [183, 183, 226, 226, 183]],
  ];
  assert.equal(recognize(house), 'house');
  assert.equal(recognize([[[20], [30]]]), 'unknown');
});

test('players share prompts, advance separately, and the first to finish wins', async t => {
  const guesses = ['cat', 'apple', 'apple', 'house', 'cat', 'fish'];
  const server = createGameServer(async () => guesses.shift(), () => ['apple', 'house', 'fish']);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const base = 'http://127.0.0.1:' + server.address().port;

  async function api(path, body, token, expected = 200) {
    const response = await fetch(base + path, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: body ? JSON.stringify(body) : undefined,
    });
    assert.equal(response.status, expected);
    return response.json();
  }

  const home = await fetch(base);
  assert.match(await home.text(), /Sketch Race/);
  const first = await api('/api/rooms', { name: 'Janvi' });
  assert.equal(first.state.status, 'waiting');
  const code = first.state.code;
  const mistaken = await api('/api/rooms', { name: 'Sam' });
  const abandoned = '/api/rooms/' + mistaken.state.code;
  await api(abandoned + '/reset', {}, first.token, 404);
  assert.deepEqual(await api(abandoned + '/reset', {}, mistaken.token), { reset: true });
  await api('/api/join', { name: 'Visitor', code: mistaken.state.code }, undefined, 404);
  const second = await api('/api/join', { name: 'Sam', code });
  assert.equal(second.state.prompt, 'apple');
  const room = '/api/rooms/' + code;
  assert.equal((await api(room, undefined, first.token)).prompt, 'apple');
  await api('/api/join', { name: 'Visitor', code }, undefined, 409);
  await api(room, undefined, 'invalid', 404);
  await api(room + '/reset', {}, first.token, 409);

  const strokes = offset => [[[15 + offset, 45], [20, 40]]];
  const preview = (round, points, background) => api(room + '/preview', { round, strokes: points, background }, first.token);
  const colored = [[[17, 45], [20, 40], '#ff9ac8']];
  const draw = (player, round, expected, offset = 0, drawing = {}) => api(room + '/draw', {
    round, strokes: strokes(offset), ...drawing,
  }, player.token, expected);
  await preview(0, colored, 'black');
  const live = await api(room, undefined, second.token);
  assert.deepEqual(live.opponentPreview, colored);
  assert.equal(live.opponentBackground, 'black');
  await preview(0, []);
  assert.deepEqual((await api(room, undefined, second.token)).opponentPreview, []);
  assert.equal((await draw(first, 0)).state.round, 0);
  const retry = await draw(first, 0, 200, 2, { strokes: colored, background: 'black' });
  assert.equal(retry.state.prompt, 'house');
  assert.equal(retry.state.results, undefined);
  await preview(0, strokes(5));
  assert.deepEqual((await api(room, undefined, second.token)).opponentPreview, []);
  await draw(first, 0, 409);
  assert.equal((await api(room, undefined, second.token)).round, 0);
  assert.equal((await draw(second, 0)).state.prompt, 'house');
  assert.equal((await draw(first, 1)).state.prompt, 'fish');
  assert.equal((await draw(second, 1, 200, 4)).accepted, false);
  const final = await draw(first, 2);
  assert.equal(final.state.won, true);
  assert.equal(final.state.status, 'finished');
  assert.deepEqual(final.state.results, [
    { prompt: 'apple', you: colored, opponent: strokes(0), youBackground: 'black', opponentBackground: 'white' },
    { prompt: 'house', you: strokes(0), opponent: strokes(4), youBackground: 'white', opponentBackground: 'white' },
    { prompt: 'fish', you: strokes(0), opponent: null, youBackground: 'white', opponentBackground: 'white' },
  ]);
  const opponent = await api(room, undefined, second.token);
  assert.equal(opponent.winner, 'Janvi');
  assert.equal(opponent.won, false);
  assert.deepEqual(opponent.results[0], {
    prompt: 'apple', you: strokes(0), opponent: colored, youBackground: 'white', opponentBackground: 'black',
  });
  await draw(second, 1, 409);
  assert.equal((await api(room + '/replay', { match: 1 }, first.token)).replayReady, true);
  const replay = await api(room + '/replay', { match: 1 }, second.token);
  assert.equal(replay.code, code);
  assert.equal(replay.match, 2);
  assert.equal(replay.round, 0);
  assert.equal(replay.status, 'playing');
  await api(room + '/draw', { match: 1, round: 0, strokes: colored }, first.token, 409);
});
