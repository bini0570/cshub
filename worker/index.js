function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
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
            { ok: false, d1Bound: true, d1Connected: false, error: err instanceof Error ? err.message : 'D1 query failed' },
            500
          );
        }
      }
      return json({ ok: true, d1Bound: false });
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
