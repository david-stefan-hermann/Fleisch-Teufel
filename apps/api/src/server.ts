/** Production entry: migrate → seed BLS → serve API + web app on PORT (3000). */
import { serve } from '@hono/node-server';
import { APP_NAME } from '@ft/shared';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClaudeAnalyzer } from './ai/analyze.js';
import { createAssistant } from './assistant/claude.js';
import { createApp } from './app.js';
import { createDb, runMigrations } from './db/client.js';
import { loadEnv, type Env } from './env.js';
import { FoodCatalog, loadBls } from './foods/catalog.js';
import { log, setLogLevel } from './log.js';
import { startMaintenance } from './maintenance.js';
import { createOffClient } from './off/client.js';
import { createWebPushSender, startReminders } from './push.js';
import type { Deps } from './types.js';

declare const __APP_VERSION__: string | undefined;
export const VERSION =
  typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : (process.env.APP_VERSION ?? 'dev');

export async function buildDeps(env: Env): Promise<Deps> {
  const db = createDb(env.DATABASE_URL);
  await runMigrations(db);
  const off = createOffClient({
    baseUrl: env.OFF_BASE_URL,
    searchUrl: env.OFF_SEARCH_URL,
    userAgent: `FleischTeufel/${VERSION} (${env.OFF_CONTACT_EMAIL})`,
  });
  const catalog = new FoodCatalog(db, off, loadBls());
  await catalog.init();
  const analyzer =
    env.aiEnabled && env.ANTHROPIC_API_KEY
      ? createClaudeAnalyzer({
          apiKey: env.ANTHROPIC_API_KEY,
          model: env.AI_MODEL,
          labelModel: env.AI_LABEL_MODEL,
          effort: env.AI_EFFORT,
          shoppingModel: env.AI_SHOPPING_MODEL,
          shoppingEffort: env.AI_SHOPPING_EFFORT,
        })
      : null;
  const push =
    env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY
      ? createWebPushSender({
          publicKey: env.VAPID_PUBLIC_KEY,
          privateKey: env.VAPID_PRIVATE_KEY,
          subject: env.VAPID_SUBJECT ?? `mailto:${env.OFF_CONTACT_EMAIL}`,
        })
      : null;
  const assistant =
    env.aiEnabled && env.ANTHROPIC_API_KEY
      ? createAssistant({
          anthropicKey: env.ANTHROPIC_API_KEY,
          model: env.ASSISTANT_MODEL,
          effort: env.ASSISTANT_EFFORT,
          openaiKey: env.OPENAI_API_KEY || undefined,
          transcribeModel: env.TRANSCRIBE_MODEL,
        })
      : null;
  return { db, env, catalog, off, analyzer, assistant, push, version: VERSION };
}

export async function main() {
  const env = loadEnv();
  setLogLevel(env.LOG_LEVEL);
  const deps = await buildDeps(env);
  const here = dirname(fileURLToPath(import.meta.url));
  const webDist = env.WEB_DIST ?? resolve(here, 'public');
  const exercise3dDir = env.EXERCISE_3D_DIR ?? resolve(here, 'exercise-3d');
  const app = createApp(deps, { webDist, exercise3dDir });
  const offImport =
    env.OFF_IMPORT === 'on' || (env.OFF_IMPORT === 'auto' && env.NODE_ENV === 'production')
      ? { url: env.OFF_DUMP_URL, userAgent: `FleischTeufel/${VERSION} (${env.OFF_CONTACT_EMAIL})` }
      : undefined;
  const stopMaintenance = startMaintenance(deps.db, deps.catalog, offImport);
  const stopReminders = deps.push ? startReminders(deps.db, deps.push) : () => {};
  const server = serve({ fetch: app.fetch, port: env.PORT, hostname: env.HOST }, (info) => {
    log.info(`${APP_NAME} ${VERSION} listening`, {
      port: info.port,
      ai: deps.analyzer !== null,
      assistant: deps.assistant ? (deps.assistant.canTranscribe ? 'voice' : 'text') : false,
      push: deps.push !== null,
      registration: env.ALLOW_REGISTRATION,
    });
  });
  const shutdown = (signal: string) => {
    log.info('shutting down', { signal });
    stopMaintenance();
    stopReminders();
    server.close(() => {
      void deps.db.$client.end({ timeout: 5 }).finally(() => process.exit(0));
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    log.error('startup failed', { error: e instanceof Error ? (e.stack ?? e.message) : String(e) });
    process.exit(1);
  });
}
