import { APP_NAME, type ServerInfo } from '@ft/shared';
import { serveStatic } from '@hono/node-server/serve-static';
import { sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { compress } from 'hono/compress';
import { secureHeaders } from 'hono/secure-headers';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { log } from './log.js';
import { aiRoutes } from './routes/ai.js';
import { assistantRoutes } from './routes/assistant.js';
import { authRoutes, registrationOpen } from './routes/auth.js';
import { foodRoutes } from './routes/foods.js';
import { glucoseRoutes } from './routes/glucose.js';
import { mcpRoutes } from './routes/mcp.js';
import { nightscoutRoutes } from './routes/nightscout.js';
import { photoRoutes } from './routes/photos.js';
import { progressMediaRoutes } from './routes/progressMedia.js';
import { pushRoutes } from './routes/push.js';
import { shoppingRoutes } from './routes/shopping.js';
import { stepsRoutes } from './routes/steps.js';
import { syncRoutes } from './routes/sync.js';
import { createShoppingAccess } from './shopping/access.js';
import type { AppEnv, Deps } from './types.js';

/** The 3D exercise data this build serves; also in the web app, the Dockerfile and the workflows (tested). */
export const EXERCISE_3D_VERSION = '81c9cb3';

export function createApp(deps: Deps, opts: { webDist?: string; exercise3dDir?: string } = {}) {
  const app = new Hono<AppEnv>();

  app.onError((err, c) => {
    log.error('unhandled error', {
      path: c.req.path,
      error: err instanceof Error ? (err.stack ?? err.message) : String(err),
    });
    return c.json({ error: 'internal' }, 500);
  });

  app.use(
    '*',
    secureHeaders({
      contentSecurityPolicy: {
        defaultSrc: ["'self'"],
        imgSrc: ["'self'", 'data:', 'blob:', 'https://images.openfoodfacts.org'],
        connectSrc: ["'self'", 'https://images.openfoodfacts.org'],
        scriptSrc: ["'self'", "'wasm-unsafe-eval'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        workerSrc: ["'self'", 'blob:'],
        mediaSrc: ["'self'", 'blob:'],
        manifestSrc: ["'self'"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        frameAncestors: ["'none'"],
      },
      crossOriginEmbedderPolicy: false,
      permissionsPolicy: { camera: ['self'], microphone: ['self'], geolocation: [] },
    }),
  );
  app.use('*', compress());
  // JSON bodies: a full 500-record sync push stays far below 4 MB; photos use their own limit.
  app.use('/api/*', async (c, next) => {
    // Photo uploads have their own, larger limits.
    if (c.req.path === '/api/ai/analyze' || c.req.path === '/api/ai/label') return next();
    return bodyLimit({
      maxSize: 4 * 1024 * 1024,
      onError: (cx) => {
        // The steps shortcut sends what Health gives it: a too big body means the grouping by day is off.
        if (cx.req.path === '/api/steps/import')
          log.warn('steps import too large', { contentLength: cx.req.header('content-length') ?? null });
        return cx.json({ error: 'too_large' }, 413);
      },
    })(c, next);
  });

  // CSRF: state-changing API calls must come from our own origin (cookies are SameSite=Lax too).
  app.use('/api/*', async (c, next) => {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(c.req.method)) {
      const origin = c.req.header('origin');
      if (origin) {
        const host = c.req.header('x-forwarded-host') ?? c.req.header('host');
        let originHost: string | null = null;
        try {
          originHost = new URL(origin).host;
        } catch {
          /* invalid origin */
        }
        if (!host || originHost !== host) return c.json({ error: 'forbidden_origin' }, 403);
      }
    }
    await next();
  });

  const health = async (c: import('hono').Context) => {
    try {
      await deps.db.execute(sql`select 1`);
      // Unauthenticated: only liveness. Version and catalog size are under /api/info.
      return c.json({ ok: true });
    } catch {
      return c.json({ ok: false, error: 'database_unavailable' }, 503);
    }
  };
  app.get('/health', health);
  app.get('/api/health', health);

  app.get('/api/info', async (c) => {
    const info: ServerInfo = {
      name: APP_NAME,
      version: deps.version,
      registrationOpen: await registrationOpen(deps),
      aiEnabled: deps.analyzer !== null,
      assistantEnabled: !!deps.assistant,
      voiceEnabled: !!deps.assistant?.canTranscribe,
      blsVersion: deps.catalog.blsVersion,
      blsFoods: deps.catalog.blsCount,
      offProducts: deps.catalog.catalogState?.rows ?? 0,
      offImportedAt: deps.catalog.catalogState?.importedAt ?? null,
    };
    return c.json(info);
  });

  app.route('/api/auth', authRoutes(deps));
  app.route('/api/sync', syncRoutes(deps));
  app.route('/api/foods', foodRoutes(deps));
  app.route('/api/ai', aiRoutes(deps));
  app.route('/api/assistant', assistantRoutes(deps));
  app.route('/api/photos', photoRoutes(deps));
  app.route('/api/progress-media', progressMediaRoutes(deps));
  app.route('/api/push', pushRoutes(deps));
  app.route('/api/steps', stepsRoutes(deps));
  app.route('/api/glucose', glucoseRoutes(deps));
  // Not our own choice of path: programs that speak the Nightscout API ask for it under the bare domain.
  app.route('/api/v1', nightscoutRoutes(deps));
  const shoppingAccess = createShoppingAccess(deps.db);
  app.route('/api/shopping', shoppingRoutes(deps, shoppingAccess));
  app.route('/api/mcp', mcpRoutes(deps, shoppingAccess));
  app.all('/api/*', (c) => c.json({ error: 'not_found' }, 404));
  // MCP clients look here for a sign-in this server does not have; the page of the app would confuse them.
  app.all('/.well-known/*', (c) => c.json({ error: 'not_found' }, 404));

  // The 3D exercise files (their own image layer). The version is part of the path, so a file never changes.
  const exercise3d = opts.exercise3dDir;
  if (exercise3d && existsSync(exercise3d)) {
    const prefix = `/exercise-3d/${EXERCISE_3D_VERSION}`;
    app.use(
      `${prefix}/*`,
      serveStatic({
        root: exercise3d,
        rewriteRequestPath: (path) => path.slice(prefix.length),
        onFound: (_path, c) => c.header('Cache-Control', 'public, max-age=31536000, immutable'),
      }),
    );
  }
  // A missing file is a 404, never the page of the app.
  app.all('/exercise-3d/*', (c) => c.json({ error: 'not_found' }, 404));

  const dist = opts.webDist;
  if (dist && existsSync(join(dist, 'index.html'))) {
    const indexPath = join(dist, 'index.html');
    // Hashed build assets never change; everything else (sw.js, manifest, data) must revalidate.
    app.use('*', async (c, next) => {
      await next();
      if (c.req.path.startsWith('/api/') || c.res.headers.has('Cache-Control')) return;
      const immutable = /^\/assets\/.+-[A-Za-z0-9_-]{8,}\.\w+$/.test(c.req.path);
      c.res.headers.set('Cache-Control', immutable ? 'public, max-age=31536000, immutable' : 'no-cache');
    });
    app.use('*', serveStatic({ root: dist }));
    // SPA fallback for client-side routes.
    app.get('*', (c) => {
      if (/\.\w{2,5}$/.test(c.req.path)) return c.notFound();
      c.header('Cache-Control', 'no-cache');
      // Read per request: tiny, OS-cached, and always matches the deployed asset hashes.
      return c.html(readFileSync(indexPath, 'utf8'));
    });
  }

  return app;
}
