import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createGameServer } from './server.mjs';
import { createDuoGame, duoView, playDuo } from './duo-games.mjs';

test('both quiz games hide answers, score correctly, and reveal after both respond', async t => {
  const server = createGameServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const base = 'http://127.0.0.1:' + server.address().port;
  async function api(path, body, token, status = 200) {
    const response = await fetch(base + path, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: body ? JSON.stringify(body) : undefined,
    });
    assert.equal(response.status, status);
    return response.json();
  }
  const count = { same: 5, know: 6 };
  for (const game of Object.keys(count)) {
    const host = await api('/api/rooms', { game, name: 'One' });
    const guest = await api('/api/join', { code: host.state.code, name: 'Two' });
    assert.equal(guest.state.game, game);
    const path = '/api/rooms/' + host.state.code;
    const move = (player, data, status) => api(path + '/move', data, player.token, status);
    for (let round = 1; round <= count[game]; round++) {
      const state = await api(path, null, host.token);
      const revision = state.duo.revision;
      assert.equal(state.duo.round, round);
      if (game === 'know') assert.equal(state.duo.subject, (round - 1) % 2);
      await move(host, { action: 'answer', round, revision, index: 0 });
      assert.equal((await api(path, null, guest.token)).duo.reveal, null);
      await move(host, { action: 'answer', round, revision, index: 2 }, 409);
      const reveal = await move(guest, { action: 'answer', round, revision, index: 0 });
      assert.deepEqual(reveal.duo.reveal, [0, 0]);
      const next = { action: 'next', round, revision: reveal.duo.revision };
      await move(host, next);
      const advanced = await move(guest, next);
      if (round === count[game]) {
        assert.equal(advanced.status, 'finished');
        assert.deepEqual(advanced.duo.scores, game === 'know' ? [3, 3] : [5, 0]);
        await api(path + '/replay', { match: 1 }, host.token);
        const replay = await api(path + '/replay', { match: 1 }, guest.token);
        assert.equal(replay.code, host.state.code);
        assert.equal(replay.match, 2);
        assert.equal(replay.duo.round, 1);
        assert.deepEqual(replay.duo.scores, [0, 0]);
      }
    }
  }
});

test('Memory Match keeps cards secret, enforces turns, and ends after eight pairs', () => {
  const room = { game: 'memory', duo: createDuoGame('memory'), players: [{ name: 'A' }, { name: 'B' }] };
  const [first, second] = room.players;
  const game = room.duo;
  const flip = (player, index, now) => playDuo(room, player, { action: 'flip', index, revision: game.revision }, now);
  assert.ok(duoView(room, first).cards.every(card => card === null));
  assert.equal(flip(second, 0, 5), 'Wait for your turn.');
  assert.equal(flip(first, 0, 5), null);
  const wrong = game.deck.findIndex(icon => icon !== game.deck[0]);
  assert.equal(flip(first, wrong, 5), null);
  assert.equal(duoView(room, second, 6).cards.filter(Boolean).length, 2);
  assert.equal(duoView(room, second, 2000).cards.filter(Boolean).length, 0);
  const deck = game.deck;
  for (const icon of new Set(deck)) {
    assert.equal(flip(second, deck.indexOf(icon), 2000), null);
    assert.equal(flip(second, deck.lastIndexOf(icon), 2000), null);
  }
  assert.deepEqual(game.scores, [0, 8]);
  assert.equal(game.finished, true);
});

test('Hard mode gives both players the same expanded board and harder questions', () => {
  const players = [{ name: 'A' }, { name: 'B' }];
  const duo = createDuoGame('memory', 'hard');
  const board = duoView({ game: 'memory', duo, players }, players[1]);
  assert.equal(board.totalPairs, 12);
  assert.equal(board.cards.length, 24);
  assert.equal(duo.revealMs, 800);
  for (const [game, rounds] of [['same', 7], ['know', 8]]) {
    const room = { game, duo: createDuoGame(game, 'hard'), players };
    const first = duoView(room, players[0]);
    const second = duoView(room, players[1]);
    assert.equal(first.totalRounds, rounds);
    assert.equal(first.options.length, 6);
    assert.deepEqual(first.options, second.options);
  }
});
