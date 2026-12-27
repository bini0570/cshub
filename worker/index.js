import { verifyTransaction } from './verify.js';

const MAX_DONATION_BODY_BYTES = 24_000;
const MAX_CAMPAIGN_BODY_BYTES = 131_072; // Allows compact compressed recipient avatar photo (<= ~90 KB)
const SAFE_PHOTO_RE = /^data:image\/(?:webp|jpeg|jpg|png);base64,[A-Za-z0-9+/=]+$/;

let schemaReady = false;

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

function wrongTx() {
  return json({ ok: false, error: 'Wrong transaction' }, 422);
}

function isSameOrigin(request, url) {
  const origin = request.headers.get('origin');
  if (!origin) return true;
  try {
    return new URL(origin).origin === url.origin;
  } catch {
    return false;
  }
}

async function timingSafeEquals(a, b) {
  const enc = new TextEncoder();
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  if (ab.byteLength !== bb.byteLength) return false;
  if (crypto.subtle?.timingSafeEqual) {
    return crypto.subtle.timingSafeEqual(ab, bb);
  }
  let diff = 0;
  for (let i = 0; i < ab.byteLength; i++) diff |= ab[i] ^ bb[i];
  return diff === 0;
}

async function readJsonWithLimit(request, maxBytes) {
  const contentType = (request.headers.get('content-type') || '').toLowerCase();
  if (!contentType.includes('application/json')) {
    return { ok: false, status: 415 };
  }

  const declared = Number(request.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > maxBytes) {
    return { ok: false, status: 413 };
  }

  if (!request.body) {
    return { ok: false, status: 400 };
  }

  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        return { ok: false, status: 413 };
      }
      chunks.push(value);
    }
  }

  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    const text = new TextDecoder().decode(merged);
    return { ok: true, data: JSON.parse(text) };
  } catch {
    return { ok: false, status: 400 };
  }
}

async function addColumnIfMissing(db, sql) {
  try {
    await db.prepare(sql).run();
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (!/duplicate column/i.test(msg)) {
      throw err;
    }
  }
}

async function ensureTables(db) {
  if (schemaReady) return;
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS campaign (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        target_amount INTEGER NOT NULL CHECK (target_amount > 0),
        min_donation INTEGER NOT NULL DEFAULT 50,
        max_donation INTEGER NOT NULL DEFAULT 2000,
        accounts_json TEXT NOT NULL DEFAULT '[]',
        photo_data_url TEXT,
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
        content_hash TEXT,
        file_hash TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`
    )
    .run();

  await addColumnIfMissing(db, 'ALTER TABLE campaign ADD COLUMN photo_data_url TEXT');
  await addColumnIfMissing(db, 'ALTER TABLE donations ADD COLUMN content_hash TEXT');
  await addColumnIfMissing(db, 'ALTER TABLE donations ADD COLUMN file_hash TEXT');
  await db
    .prepare(
      'CREATE UNIQUE INDEX IF NOT EXISTS idx_donations_content_hash ON donations (content_hash) WHERE content_hash IS NOT NULL'
    )
    .run();
  await db
    .prepare(
      'CREATE UNIQUE INDEX IF NOT EXISTS idx_donations_file_hash ON donations (file_hash) WHERE file_hash IS NOT NULL'
    )
    .run();

  schemaReady = true;
}

async function getCampaign(db) {
  await ensureTables(db);
  const row = await db
    .prepare(
      'SELECT target_amount AS targetAmount, min_donation AS minDonation, max_donation AS maxDonation, accounts_json AS accountsJson, photo_data_url AS photoUrl, updated_at AS updatedAt FROM campaign WHERE id = 1'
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
    photoUrl: typeof row.photoUrl === 'string' && SAFE_PHOTO_RE.test(row.photoUrl) ? row.photoUrl : null,
    updatedAt: row.updatedAt,
  };
}

async function getDonationsSnapshot(db) {
  await ensureTables(db);
  const totals = await db
    .prepare('SELECT COALESCE(SUM(amount), 0) AS total, COUNT(*) AS count FROM donations')
    .first();
  const { results: groups } = await db
    .prepare(
      'SELECT amount, COUNT(*) AS donors, COALESCE(SUM(amount), 0) AS revenue FROM donations GROUP BY amount ORDER BY amount ASC'
    )
    .all();

  return {
    total: Number(totals?.total ?? 0),
    count: Number(totals?.count ?? 0),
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

    // Health check (minimal non-leaking output)
    if (url.pathname === '/api/health') {
      if (!env.DB) return json({ ok: true });
      try {
        await env.DB.prepare('SELECT 1 AS ok').first();
        return json({ ok: true });
      } catch {
        return json({ ok: false }, 503);
      }
    }

    // Campaign setup API (Target + Photo + 1 to 3 Bank Accounts)
    if (url.pathname === '/api/campaign') {
      if (!env.DB) {
        return json({ error: 'Service unavailable.' }, 503);
      }

      if (request.method === 'GET') {
        try {
          const campaign = await getCampaign(env.DB);
          return json({ campaign });
        } catch {
          return json({ error: 'Failed to load campaign.' }, 500);
        }
      }

      if (request.method === 'POST') {
        if (!isSameOrigin(request, url)) {
          return json({ error: 'Forbidden.' }, 403);
        }

        // Optional admin secret lockdown when ADMIN_TOKEN secret is configured on Worker
        if (env.ADMIN_TOKEN) {
          const authHeader = request.headers.get('authorization') || '';
          const match = authHeader.match(/^Bearer\s+(.+)$/i);
          if (!match || !(await timingSafeEquals(match[1], String(env.ADMIN_TOKEN)))) {
            return json({ error: 'Unauthorized.' }, 401);
          }
        }

        try {
          const parsed = await readJsonWithLimit(request, MAX_CAMPAIGN_BODY_BYTES);
          if (!parsed.ok) {
            return json({ error: 'Invalid request.' }, parsed.status);
          }

          const body = parsed.data;
          const rawTarget = Number(body?.targetAmount);
          const targetAmount = Math.round(rawTarget);
          if (
            !Number.isFinite(rawTarget) ||
            !Number.isInteger(targetAmount) ||
            targetAmount <= 0 ||
            targetAmount > 10_000_000_000
          ) {
            return json({ error: 'Invalid target amount.' }, 400);
          }

          const rawAccounts = Array.isArray(body?.accounts) ? body.accounts : [];
          if (rawAccounts.length === 0 || rawAccounts.length > 3) {
            return json({ error: 'Provide 1 to 3 bank accounts.' }, 400);
          }

          const accounts = rawAccounts.map((a) => {
            const rawBankId = typeof a?.bankId === 'string' ? a.bankId.trim().toLowerCase() : '';
            return {
              bankId: /^[a-z0-9_-]{1,24}$/.test(rawBankId) ? rawBankId : '',
              bankName: String(a?.bankName ?? '').trim().slice(0, 60),
              accountName: String(a?.accountName ?? '').trim().slice(0, 80),
              accountNumber: String(a?.accountNumber ?? '').trim().slice(0, 60),
            };
          });

          const validAccounts = accounts.every(
            (a) =>
              a.bankName.length >= 2 &&
              a.accountName.length >= 3 &&
              a.accountNumber.replace(/\D/g, '').length >= 4
          );
          if (!validAccounts) {
            return json({ error: 'Invalid bank account details.' }, 400);
          }

          let photoUrl = null;
          if (typeof body?.photoUrl === 'string' && body.photoUrl.trim().length > 0) {
            const p = body.photoUrl.trim();
            if (p.length <= 120_000 && SAFE_PHOTO_RE.test(p)) {
              photoUrl = p;
            } else {
              return json({ error: 'Invalid photo.' }, 400);
            }
          }

          await ensureTables(env.DB);
          await env.DB.prepare(
            `INSERT INTO campaign (id, target_amount, min_donation, max_donation, accounts_json, photo_data_url, updated_at)
             VALUES (1, ?1, 50, 2000, ?2, ?3, datetime('now'))
             ON CONFLICT(id) DO UPDATE SET
               target_amount = excluded.target_amount,
               min_donation = 50,
               max_donation = 2000,
               accounts_json = excluded.accounts_json,
               photo_data_url = excluded.photo_data_url,
               updated_at = datetime('now')`
          )
            .bind(targetAmount, JSON.stringify(accounts), photoUrl)
            .run();

          const campaign = await getCampaign(env.DB);
          return json({ ok: true, campaign });
        } catch {
          return json({ error: 'Failed to save campaign.' }, 500);
        }
      }

      return json({ error: 'Method not allowed' }, 405);
    }

    // Verified donations API — all checking executes silently on the server
    if (url.pathname === '/api/donations') {
      if (!env.DB) {
        return json({ error: 'Service unavailable.' }, 503);
      }

      if (request.method === 'GET') {
        try {
          const snapshot = await getDonationsSnapshot(env.DB);
          return json(snapshot);
        } catch {
          return json({ error: 'Failed to load donations.' }, 500);
        }
      }

      if (request.method === 'POST') {
        if (!isSameOrigin(request, url)) {
          return wrongTx();
        }

        try {
          const parsed = await readJsonWithLimit(request, MAX_DONATION_BODY_BYTES);
          if (!parsed.ok) {
            return wrongTx();
          }

          const body = parsed.data;
          const rawText = typeof body?.rawText === 'string' ? body.rawText : '';
          const source = ['sms', 'image', 'pdf'].includes(body?.source) ? body.source : null;
          const fileHashRaw =
            typeof body?.fileHash === 'string' ? body.fileHash.trim().toLowerCase() : '';
          const fileHash = /^[a-f0-9]{64}$/.test(fileHashRaw) ? fileHashRaw : null;

          if (!source || !rawText) {
            return wrongTx();
          }

          const campaign = await getCampaign(env.DB);
          if (!campaign || !campaign.accounts || campaign.accounts.length === 0) {
            return wrongTx();
          }

          const verified = await verifyTransaction({
            rawText,
            accounts: campaign.accounts,
          });

          if (!verified.ok) {
            return wrongTx();
          }

          try {
            await env.DB.prepare(
              `INSERT INTO donations (tx_ref, amount, provider, source, raw_excerpt, content_hash, file_hash)
               VALUES (?1, ?2, ?3, ?4, NULL, ?5, ?6)`
            )
              .bind(
                verified.txRef,
                verified.amount,
                verified.provider,
                source,
                verified.contentHash,
                fileHash
              )
              .run();
          } catch (insertErr) {
            const msg = insertErr instanceof Error ? insertErr.message : '';
            if (/unique/i.test(msg) || /constraint/i.test(msg)) {
              return wrongTx();
            }
            return json({ error: 'Service unavailable.' }, 503);
          }

          const snapshot = await getDonationsSnapshot(env.DB);
          return json(
            {
              ok: true,
              verified: true,
              amount: verified.amount,
              provider: verified.provider,
              ...snapshot,
            },
            201
          );
        } catch {
          return wrongTx();
        }
      }

      return json({ error: 'Method not allowed' }, 405);
    }

    // Everything else is served from static assets (dist/)
    return env.ASSETS.fetch(request);
  },
};
