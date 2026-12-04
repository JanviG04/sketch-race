import { createServer } from 'node:http';
import { randomBytes, randomInt } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { labels, recognize } from './judge.mjs';
import { createDoodleApi } from './doodles.mjs';
import { createDuoGame, difficulties, duoView, gameIds, playDuo } from './duo-games.mjs';

const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const hardSketch = ['bicycle', 'umbrella', 'sailboat', 'cat', 'flower', 'tree'];
const maxAge = 2 * 60 * 60 * 1000;
const files = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/game.js', ['game.js', 'text/javascript; charset=utf-8']],
  ['/duo-ui.js', ['duo-ui.js', 'text/javascript; charset=utf-8']],
  ['/style.css', ['style.css', 'text/css; charset=utf-8']],
]);

class GameError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 900_000) throw new GameError(413, 'This drawing is too large.');
    chunks.push(chunk);
  }
  try {
    const data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error();
    return data;
  } catch {
    throw new GameError(400, 'Please submit a valid request.');
  }
}

function validDrawing(strokes) {
  if (!Array.isArray(strokes) || strokes.length < 1 || strokes.length > 150) return false;
  let points = 0;
  for (const stroke of strokes) {
    if (!Array.isArray(stroke) || (stroke.length !== 2 && stroke.length !== 3)) return false;
    const [xs, ys, color] = stroke;
    if (color !== undefined && (typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color))) return false;
    if (!Array.isArray(xs) || !Array.isArray(ys) || xs.length === 0 || xs.length !== ys.length) return false;
    points += xs.length;
    if (points > 6500 || !xs.every(validCoordinate) || !ys.every(validCoordinate)) return false;
  }
  return true;
}

const validCoordinate = value => Number.isFinite(value) && value >= 0 && value <= 768;

function makePlayer(name) {
  return { name, token: randomBytes(18).toString('base64url'), ...drawingState() };
}

function drawingState() {
  return { round: 0, checking: false, drawings: [], backgrounds: [], preview: [], previewBackground: 'white' };
}

function startMatch(room, pick) {
  room.match++;
  room.replay = new Set();
  room.winner = null;
  if (room.game === 'sketch') {
    room.prompts = pick(room.difficulty);
    for (const player of room.players) Object.assign(player, drawingState());
  } else {
    room.duo = createDuoGame(room.game, room.difficulty);
  }
}

function view(room, player, seenMatch) {
  const opponent = room.players.find(other => other !== player);
  const replay = { match: room.match, replayReady: room.replay.has(player), difficulty: room.difficulty };
  if (room.duo) {
    return { ...replay, code: room.code, game: room.game, status: room.duo.finished ? 'finished'
      : opponent ? 'playing' : 'waiting', duo: duoView(room, player) };
  }
  return {
    ...replay,
    code: room.code,
    status: room.winner ? 'finished' : room.players.length === 2 ? 'playing' : 'waiting',
    you: player.name,
    round: player.round,
    prompt: room.players.length === 2 && !room.winner ? room.prompts[player.round] : null,
    opponent: opponent?.name ?? null,
    opponentRound: opponent?.round ?? 0,
    winner: room.winner?.name ?? null,
    won: room.winner === player,
    ...(!room.winner && opponent && {
      opponentPreview: opponent.preview, opponentBackground: opponent.previewBackground,
    }),
    ...(room.winner && room.match !== seenMatch && {
      results: room.prompts.map((prompt, index) => ({
        prompt,
        you: player.drawings[index] ?? null,
        opponent: opponent.drawings[index] ?? null,
        youBackground: player.backgrounds[index] ?? 'white',
        opponentBackground: opponent.backgrounds[index] ?? 'white',
      })),
    }),
  };
}

export function createGameServer(judge = recognize, pick = difficulty => {
  const available = difficulty === 'hard' ? labels.filter(label => hardSketch.includes(label)) : [...labels];
  return Array.from({ length: 3 }, () => available.splice(randomInt(available.length), 1)[0]);
}, doodles = createDoodleApi()) {
  const rooms = new Map();

  return createServer(async (req, res) => {
    const reply = (status, body) => {
      res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(body));
    };
    try {
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname.startsWith('/api/doodles/')) {
        await doodles(req, url.pathname, readJson, reply);
        return;
      }
      const file = files.get(url.pathname);
      if (req.method === 'GET' && file) {
        const [name, contentType] = file;
        const content = await readFile(new URL('./public/' + name, import.meta.url));
        res.writeHead(200, { 'Content-Type': contentType, 'Cache-Control': 'no-cache' });
        res.end(content);
        return;
      }

      for (const [code, room] of rooms) {
        if (Date.now() - room.activity > maxAge) rooms.delete(code);
      }
      if (req.method === 'POST' && ['/api/rooms', '/api/join'].includes(url.pathname)) {
        const body = await readJson(req);
        const name = typeof body.name === 'string' ? body.name.trim() : '';
        if (!name || name.length > 24) throw new GameError(400, 'Enter a name with 1 to 24 characters.');
        const player = makePlayer(name);
        let room;
        if (url.pathname === '/api/rooms') {
          if (rooms.size >= 500) throw new GameError(503, 'Too many open rooms. Try again later.');
          let code;
          do {
            code = Array.from({ length: 6 }, () => alphabet[randomInt(alphabet.length)]).join('');
          } while (rooms.has(code));
          const game = body.game ?? 'sketch';
          if (!gameIds.includes(game)) throw new GameError(400, 'Choose a game.');
          const difficulty = body.difficulty ?? 'classic';
          if (!difficulties.includes(difficulty)) throw new GameError(400, 'Choose a difficulty.');
          room = { code, game, difficulty, players: [], match: 0, activity: Date.now() };
          startMatch(room, pick);
          rooms.set(code, room);
        } else {
          room = rooms.get(String(body.code).trim().toUpperCase());
          if (!room) throw new GameError(404, 'That room code was not found.');
          if (room.players.length !== 1) throw new GameError(409, 'This room already has two players.');
          if (room.players[0].name.toLowerCase() === name.toLowerCase()) {
            throw new GameError(409, 'Choose a different name for the second player.');
          }
        }
        room.players.push(player);
        room.activity = Date.now();
        reply(200, { token: player.token, state: view(room, player) });
        return;
      }

      const match = /^\/api\/rooms\/([A-Z2-9]{6})(\/(?:draw|preview|move|reset|replay))?$/.exec(url.pathname);
      if (!match) throw new GameError(404, 'Page not found.');
      const room = rooms.get(match[1]);
      const player = room?.players.find(item => 'Bearer ' + item.token === req.headers.authorization);
      if (!player) throw new GameError(404, 'Your game session is no longer available.');
      room.activity = Date.now();
      if (req.method === 'GET' && !match[2]) {
        reply(200, view(room, player, Number(url.searchParams.get('seenMatch'))));
        return;
      }
      if (req.method !== 'POST' || !match[2]) throw new GameError(405, 'Unsupported request.');
      const body = await readJson(req);
      const action = match[2];
      if (action === '/reset') {
        if (room.players.length !== 1) throw new GameError(409, 'Your partner already joined this room.');
        rooms.delete(room.code);
        reply(200, { reset: true });
        return;
      }
      if ((body.match ?? 1) !== room.match) throw new GameError(409, 'A new match has already started.');
      if (action === '/replay') {
        if (!room.winner && !room.duo?.finished) throw new GameError(409, 'Finish this match first.');
        room.replay.add(player);
        if (room.replay.size === room.players.length) startMatch(room, pick);
        reply(200, view(room, player));
        return;
      }
      if (room.duo) {
        if (match[2] !== '/move') throw new GameError(405, 'Use the game controls to make your move.');
        const error = playDuo(room, player, body);
        if (error) throw new GameError(409, error);
        reply(200, view(room, player));
        return;
      }
      if (match[2] === '/move') throw new GameError(405, 'Submit a drawing in Sketch Race.');
      const background = body.background ?? 'white';
      if (!['black', 'white'].includes(background)) throw new GameError(400, 'Choose a black or white canvas.');
      if (match[2] === '/preview') {
        if (!room.winner && room.players.length === 2 && body.round === player.round && !player.checking) {
          const empty = Array.isArray(body.strokes) && body.strokes.length === 0;
          if (!empty && !validDrawing(body.strokes)) throw new GameError(400, 'Preview is too large or invalid.');
          player.preview = body.strokes;
          player.previewBackground = background;
        }
        reply(200, view(room, player));
        return;
      }
      if (room.winner || room.players.length !== 2 || body.round !== player.round || player.checking) {
        throw new GameError(409, 'This drawing cannot be checked right now.');
      }
      if (!validDrawing(body.strokes)) {
        throw new GameError(400, 'Draw something on the canvas, or clear it and try a simpler sketch.');
      }
      player.drawings[player.round] = body.strokes;
      player.backgrounds[player.round] = background;
      player.preview = body.strokes;
      player.previewBackground = background;
      player.checking = true;
      const judgingMatch = room.match;
      let guess;
      try {
        guess = await judge(body.strokes);
      } catch (error) {
        console.error('Drawing judge:', error.message);
        throw new GameError(503, 'The drawing judge is unavailable. Try again in a moment.');
      } finally {
        if (room.match === judgingMatch) player.checking = false;
      }
      const accepted = room.match === judgingMatch && !room.winner && guess === room.prompts[player.round];
      if (accepted) {
        player.preview = [];
        if (++player.round === 3) room.winner = player;
      }
      reply(200, { accepted, guess, state: view(room, player) });
    } catch (error) {
      if (!(error instanceof GameError)) console.error(error);
      reply(error.status || 500, { error: error.status ? error.message : 'Something went wrong.' });
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT || 4173);
  const host = process.env.SKETCH_HOST || '127.0.0.1';
  createGameServer().listen(port, host, () => console.log(`Sketch Race is ready at http://${host}:${port}`));
}
