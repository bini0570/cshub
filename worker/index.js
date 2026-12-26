function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

async function ensureDonationsTable(db) {
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS donations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        tx_ref TEXT NOT NULL UNIQUE,
        amount INTEGER NOT NULL CHECK (amount > 0),
        provider TEXT NOT NULL DEFAULT 'Unknown',
        source TEXT NOT NULL DEFAULT 'sms',
        raw_excerpt TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`
    )
    .run();
}

async function getDonationsSnapshot(db) {
  await ensureDonationsTable(db);
  const totals = await db
    .prepare('SELECT COALESCE(SUM(amount), 0) AS total, COUNT(*) AS count FROM donations')
    .first();
  const { results } = await db
    .prepare(
      'SELECT id, tx_ref AS txRef, amount, provider, source, created_at AS createdAt FROM donations ORDER BY id DESC LIMIT 20'
    )
    .all();

  return {
    total: Number(totals?.total ?? 0),
    count: Number(totals?.count ?? 0),
    donations: results ?? [],
  };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // Health check endpoint (also verifies D1 binding when attached)
    if (url.pathname === '/api/health') {
      const d1Bound = Boolean(env.DB);
      if (d1Bound) {
        try {
          await env.DB.prepare('SELECT 1 AS ok').first();
          return json({ ok: true, d1Bound: true, d1Connected: true });
        } catch (err) {
          return json(
            {
              ok: false,
              d1Bound: true,
              d1Connected: false,
              error: err instanceof Error ? err.message : 'D1 query failed',
            },
            500
          );
        }
      }
      return json({ ok: true, d1Bound: false });
    }

    // Verified donations API backed by D1 binding "DB"
    if (url.pathname === '/api/donations') {
      if (!env.DB) {
        return json(
          { error: 'D1 database binding "DB" is not attached yet.' },
          503
        );
      }

      if (request.method === 'GET') {
        try {
          const snapshot = await getDonationsSnapshot(env.DB);
          return json(snapshot);
        } catch (err) {
          return json(
            { error: err instanceof Error ? err.message : 'Failed to load donations' },
            500
          );
        }
      }

      if (request.method === 'POST') {
        try {
          const body = await request.json();
          const amount = Math.round(Number(body?.amount));
          const txRef = String(body?.txRef ?? '').trim().slice(0, 120);
          const provider = String(body?.provider ?? 'Unknown').trim().slice(0, 40) || 'Unknown';
          const source = ['sms', 'image', 'pdf'].includes(body?.source) ? body.source : 'sms';
          const rawExcerpt = String(body?.rawExcerpt ?? '').trim().slice(0, 240);

          if (!Number.isFinite(amount) || amount <= 0 || amount > 100_000_000) {
            return json({ error: 'Invalid donation amount.', code: 'INVALID_AMOUNT' }, 400);
          }
          if (!txRef || txRef.length < 4) {
            return json({ error: 'Missing transaction reference.', code: 'MISSING_REF' }, 400);
          }

          await ensureDonationsTable(env.DB);

          const existing = await env.DB.prepare(
            'SELECT id FROM donations WHERE tx_ref = ?1 LIMIT 1'
          )
            .bind(txRef)
            .first();

          if (existing) {
            return json(
              { error: 'Duplicate transaction reference.', code: 'DUPLICATE' },
              409
            );
          }

          await env.DB.prepare(
            'INSERT INTO donations (tx_ref, amount, provider, source, raw_excerpt) VALUES (?1, ?2, ?3, ?4, ?5)'
          )
            .bind(txRef, amount, provider, source, rawExcerpt)
            .run();

          const snapshot = await getDonationsSnapshot(env.DB);
          return json({ ok: true, ...snapshot }, 201);
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Failed to save donation';
          if (msg.toLowerCase().includes('unique')) {
            return json(
              { error: 'Duplicate transaction reference.', code: 'DUPLICATE' },
              409
            );
          }
          return json({ error: msg }, 500);
        }
      }

      return json({ error: 'Method not allowed' }, 405);
    }

    // Minimal starter users endpoint backed by D1 binding "DB"
    if (url.pathname === '/api/users') {
      if (!env.DB) {
        return json(
          { error: 'D1 database binding "DB" is not attached yet. Add it in Worker Settings -> Bindings.' },
          503
        );
      }

      if (request.method === 'GET') {
        try {
          const { results } = await env.DB.prepare('SELECT * FROM users').all();
          return json({ users: results ?? [] });
        } catch (err) {
          return json(
            { error: err instanceof Error ? err.message : 'Failed to query users table' },
            500
          );
        }
      }

      return json({ error: 'Method not allowed' }, 405);
    }

    // Everything else is served from static assets (dist/)
    return env.ASSETS.fetch(request);
  },
};
