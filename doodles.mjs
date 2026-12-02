import { createHash, randomBytes } from 'node:crypto';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fileStore, postgresStore } from './doodle-storage.mjs';

const defaultPath = fileURLToPath(new URL('./data/doodles.json', import.meta.url));
const digest = token => createHash('sha256').update(token).digest('hex');

let pushClient;
async function notify(widgetToken) {
  if (!process.env.GOOGLE_APPLICATION_CREDENTIALS || !widgetToken) return;
  pushClient ??= Promise.all([import('firebase-admin/app'), import('firebase-admin/messaging')])
    .then(([app, messaging]) => messaging.getMessaging(app.initializeApp()));
  const client = await pushClient;
  await client.send({ token: widgetToken, data: { type: 'doodle' } });
}

export function createDoodleApi(file, push = notify) {
  const store = file === undefined && process.env.DATABASE_URL
    ? postgresStore(process.env.DATABASE_URL)
    : fileStore(file ?? resolve(process.env.DOODLE_DATA || defaultPath));
  const reply = (status, body, widgetToken) => ({ status, body, widgetToken });

  function handle(req, path, body, current, save) {
    const method = req.method;
    if (method === 'POST' && ['/api/doodles/create', '/api/doodles/join'].includes(path)) {
      const next = structuredClone(current).filter(pair => pair.members.length === 2 ||
        Date.now() - pair.created < 24 * 60 * 60 * 1000);
      const token = randomBytes(24).toString('base64url');
      const member = { key: digest(token), latest: null, widgetToken: null };
      if (path.endsWith('/create')) {
        if (next.length >= 100) return reply(503, { error: 'The doodle server is full.' });
        const code = randomBytes(9).toString('hex').toUpperCase();
        next.push({ code, created: Date.now(), members: [member] });
        save(next);
        return reply(201, { token, code, paired: false });
      }
      const pair = next.find(entry => entry.code === String(body.code).trim().toUpperCase());
      if (!pair) return reply(404, { error: 'Pairing code was not found or has already been used.' });
      pair.members.push(member);
      pair.code = null;
      save(next);
      return reply(200, { token, paired: true });
    }

    if (!['/api/doodles/latest', '/api/doodles/send', '/api/doodles/push-token'].includes(path)) {
      return reply(404, { error: 'Unknown doodle route.' });
    }
    const authorization = /^Bearer ([A-Za-z0-9_-]{32})$/.exec(req.headers.authorization || '');
    if (!authorization) return reply(401, { error: 'Pair your phone first.' });
    const key = digest(authorization[1]);
    const next = body ? structuredClone(current) : current;
    const pair = next.find(entry => entry.members.some(member => member.key === key));
    if (!pair) return reply(401, { error: 'Your pairing could not be found.' });
    const you = pair.members.find(member => member.key === key);
    const partner = pair.members.find(member => member !== you);
    if (method === 'GET' && path.endsWith('/latest')) {
      return reply(200, { paired: Boolean(partner), doodle: partner?.latest ?? null });
    }
    if (method === 'POST' && path.endsWith('/push-token')) {
      if (typeof body.token !== 'string' || !body.token || body.token.length > 4096) {
        return reply(400, { error: 'Invalid notification token.' });
      }
      if (you.widgetToken !== body.token) {
        you.widgetToken = body.token;
        save(next);
      }
      return reply(200, { registered: true });
    }
    if (method !== 'POST' || !path.endsWith('/send')) return reply(405, { error: 'Unsupported request.' });
    if (!partner) return reply(409, { error: 'Your partner needs to join first.' });
    const image = body.image;
    if (typeof image !== 'string' || image.length > 200_000 || !/^iVBORw0KGgo[A-Za-z0-9+/]*={0,2}$/.test(image)) {
      return reply(400, { error: 'Send a small PNG doodle.' });
    }
    const png = Buffer.from(image, 'base64');
    if (png.length < 45 || png.toString('ascii', 12, 16) !== 'IHDR' ||
        png.readUInt32BE(16) !== 384 || png.readUInt32BE(20) !== 384) {
      return reply(400, { error: 'Doodle must be a 384 by 384 PNG.' });
    }
    you.latest = { image, sentAt: Math.max(Date.now(), (you.latest?.sentAt ?? 0) + 1) };
    save(next);
    return reply(200, { sent: true }, partner.widgetToken);
  }

  return async function doodles(req, path, readJson, send) {
    const pairing = req.method === 'POST' && ['/api/doodles/create', '/api/doodles/join'].includes(path);
    if (!pairing && !/^Bearer [A-Za-z0-9_-]{32}$/.test(req.headers.authorization || '')) {
      return send(401, { error: 'Pair your phone first.' });
    }
    const write = req.method === 'POST';
    const body = write ? await readJson(req) : null;
    const result = await store.run(write, (pairs, save) => handle(req, path, body, pairs, save));
    if (result.widgetToken) {
      void Promise.resolve().then(() => push(result.widgetToken)).catch(error => {
        console.error('Doodle refresh notification failed:', error.code || error.name);
      });
    }
    return send(result.status, result.body);
  };
}
