function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

async function ensureTables(db) {
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS campaign (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        target_amount INTEGER NOT NULL CHECK (target_amount > 0),
        min_donation INTEGER NOT NULL DEFAULT 50,
        max_donation INTEGER NOT NULL DEFAULT 2000,
        accounts_json TEXT NOT NULL DEFAULT '[]',
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`
    )
    .run();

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

async function getCampaign(db) {
  await ensureTables(db);
  const row = await db
    .prepare(
      'SELECT target_amount AS targetAmount, min_donation AS minDonation, max_donation AS maxDonation, accounts_json AS accountsJson, updated_at AS updatedAt FROM campaign WHERE id = 1'
    )
    .first();
  if (!row) return null;
  let accounts = [];
  try {
    const parsed = JSON.parse(row.accountsJson || '[]');
    if (Array.isArray(parsed)) accounts = parsed;
  } catch {
    accounts = [];
  }
  return {
    targetAmount: Number(row.targetAmount),
    minDonation: Number(row.minDonation || 50),
    maxDonation: Number(row.maxDonation || 2000),
    accounts,
    updatedAt: row.updatedAt,
  };
}

async function getDonationsSnapshot(db) {
  await ensureTables(db);
  const totals = await db
    .prepare('SELECT COALESCE(SUM(amount), 0) AS total, COUNT(*) AS count FROM donations')
    .first();
  const { results: recent } = await db
    .prepare(
      'SELECT id, tx_ref AS txRef, amount, provider, source, created_at AS createdAt FROM donations ORDER BY id DESC LIMIT 20'
    )
    .all();
  const { results: groups } = await db
    .prepare(
      'SELECT amount, COUNT(*) AS donors, COALESCE(SUM(amount), 0) AS revenue FROM donations GROUP BY amount ORDER BY amount ASC'
    )
    .all();

  return {
    total: Number(totals?.total ?? 0),
    count: Number(totals?.count ?? 0),
    donations: recent ?? [],
    tierGroups: (groups ?? []).map((g) => ({
      amount: Number(g.amount),
      donors: Number(g.donors),
      revenue: Number(g.revenue),
    })),
  };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // Health check endpoint (also verifies D1 binding)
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

    // Campaign setup API (Target + 1 to 3 Bank Accounts)
    if (url.pathname === '/api/campaign') {
      if (!env.DB) {
        return json({ error: 'D1 database binding "DB" is not attached yet.' }, 503);
      }

      if (request.method === 'GET') {
        try {
          const campaign = await getCampaign(env.DB);
          return json({ campaign });
        } catch (err) {
          return json(
            { error: err instanceof Error ? err.message : 'Failed to load campaign' },
            500
          );
        }
      }

      if (request.method === 'POST') {
        try {
          const body = await request.json();
          const targetAmount = Math.round(Number(body?.targetAmount));
          if (!Number.isFinite(targetAmount) || targetAmount <= 0 || targetAmount > 10_000_000_000) {
            return json({ error: 'Invalid target amount.' }, 400);
          }

          const rawAccounts = Array.isArray(body?.accounts) ? body.accounts : [];
          const accounts = rawAccounts
            .slice(0, 3)
            .map((a) => ({
              bankName: String(a?.bankName ?? '').trim().slice(0, 60),
              accountName: String(a?.accountName ?? '').trim().slice(0, 80),
              accountNumber: String(a?.accountNumber ?? '').trim().slice(0, 60),
            }))
            .filter((a) => a.bankName && a.accountName && a.accountNumber);

          if (accounts.length === 0) {
            return json({ error: 'Add at least 1 bank account.' }, 400);
          }

          await ensureTables(env.DB);
          await env.DB.prepare(
            `INSERT INTO campaign (id, target_amount, min_donation, max_donation, accounts_json, updated_at)
             VALUES (1, ?1, 50, 2000, ?2, datetime('now'))
             ON CONFLICT(id) DO UPDATE SET
               target_amount = excluded.target_amount,
               min_donation = 50,
               max_donation = 2000,
               accounts_json = excluded.accounts_json,
               updated_at = datetime('now')`
          )
            .bind(targetAmount, JSON.stringify(accounts))
            .run();

          const campaign = await getCampaign(env.DB);
          return json({ ok: true, campaign });
        } catch (err) {
          return json(
            { error: err instanceof Error ? err.message : 'Failed to save campaign' },
            500
          );
        }
      }

      return json({ error: 'Method not allowed' }, 405);
    }

    // Verified donations API backed by D1 binding "DB"
    if (url.pathname === '/api/donations') {
      if (!env.DB) {
        return json({ error: 'D1 database binding "DB" is not attached yet.' }, 503);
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

          await ensureTables(env.DB);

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
