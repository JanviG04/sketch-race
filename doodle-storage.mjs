import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export function fileStore(file) {
  let pairs;
  return {
    run(write, action) {
      if (!pairs) {
        try {
          pairs = JSON.parse(readFileSync(file, 'utf8'));
        } catch (error) {
          if (error.code !== 'ENOENT') throw error;
          pairs = [];
        }
      }
      return action(pairs, next => {
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file + '.tmp', JSON.stringify(next), { mode: 0o600 });
        renameSync(file + '.tmp', file);
        pairs = next;
      });
    },
  };
}

export function postgresStore(connectionString) {
  let ready;
  async function connect() {
    const { Pool } = await import('pg');
    const pool = new Pool({ connectionString, max: 3, connectionTimeoutMillis: 12000 });
    pool.on('error', error => console.error('Idle doodle database connection:', error.code || error.name));
    try {
      await pool.query("CREATE TABLE IF NOT EXISTS doodle_state (id integer PRIMARY KEY, pairs jsonb NOT NULL)");
      await pool.query("INSERT INTO doodle_state (id, pairs) VALUES (1, '[]') ON CONFLICT DO NOTHING");
      return pool;
    } catch (error) {
      await pool.end();
      throw error;
    }
  }
  return {
    async run(write, action) {
      ready ??= connect().catch(error => {
        ready = undefined;
        throw error;
      });
      const pool = await ready;
      if (!write) {
        const result = await pool.query('SELECT pairs FROM doodle_state WHERE id = 1');
        return action(result.rows[0].pairs);
      }
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = await client.query('SELECT pairs FROM doodle_state WHERE id = 1 FOR UPDATE');
        let next;
        const response = action(result.rows[0].pairs, value => { next = value; });
        if (next) await client.query('UPDATE doodle_state SET pairs = $1 WHERE id = 1', [JSON.stringify(next)]);
        await client.query('COMMIT');
        return response;
      } catch (error) {
        await client.query('ROLLBACK').catch(() => {});
        throw error;
      } finally {
        client.release();
      }
    },
  };
}
