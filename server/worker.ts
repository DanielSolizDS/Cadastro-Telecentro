import { AsyncLocalStorage } from 'node:async_hooks';
import { Buffer } from 'node:buffer';
import { createServer } from 'node:http';
import { httpServerHandler } from 'cloudflare:node';
import type { Express } from 'express';
import assets from 'virtual:telecentro-assets';
import { createRegistryApi } from './registry.ts';
import { readState, type DatabaseState, type RegistryStorage } from './state.ts';

interface StoredObject {
  etag: string;
  json<T>(): Promise<T>;
  text(): Promise<string>;
}

interface StorageBucket {
  get(key: string): Promise<StoredObject | null>;
  put(key: string, value: string, options?: { onlyIf: Headers }): Promise<unknown | null>;
  delete(keys: string[]): Promise<void>;
}

interface WorkerEnv {
  BUCKET: StorageBucket;
  SESSION_SECRET: string;
}

interface WorkerContext {
  waitUntil(promise: Promise<unknown>): void;
}

const stateKey = 'registry/database.json';
const backupKey = (filename: string) => 'registry/backups/' + filename;
const currentApp = new AsyncLocalStorage<Express>();
const registryHandler = httpServerHandler(createServer((request, response) => {
  const app = currentApp.getStore();
  if (app) {
    app(request, response);
    return;
  }
  response.writeHead(500).end();
}));

function apiError(error: string, status: number) {
  return Response.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } });
}

async function handleRegistryRequest(request: Request, env: WorkerEnv, context: WorkerContext) {
  const existing = await env.BUCKET.get(stateKey);
  const db = readState(existing ? await existing.json<DatabaseState>() : undefined);
  let stateChanged = false;
  const addedBackups = new Map<string, string>();
  const retiredBackups = new Set<string>();
  const storage: RegistryStorage = {
    db,
    save() {
      stateChanged = true;
    },
    writeBackup(filename, content) {
      addedBackups.set(backupKey(filename), content);
    },
    async readBackup(filename) {
      const key = backupKey(filename);
      return addedBackups.get(key) ?? await (await env.BUCKET.get(key))?.text() ?? null;
    },
    removeBackup(filename) {
      const key = backupKey(filename);
      if (!addedBackups.delete(key)) retiredBackups.add(key);
    },
  };
  const { app } = createRegistryApi({ storage, sessionSecret: env.SESSION_SECRET, backupOnAccess: true });
  const response = await currentApp.run(app, () => registryHandler.fetch(request, env, context));
  if (!response.ok || !stateChanged) return response;

  await Promise.all(
    [...addedBackups].map(([key, content]) => env.BUCKET.put(key, content))
  );
  const precondition = new Headers(
    existing ? { 'If-Match': '"' + existing.etag + '"' } : { 'If-None-Match': '*' }
  );
  const saved = await env.BUCKET.put(stateKey, JSON.stringify(db), { onlyIf: precondition });
  if (!saved) {
    if (addedBackups.size) {
      context.waitUntil(env.BUCKET.delete([...addedBackups.keys()]).catch(() => undefined));
    }
    return apiError('Outro acesso atualizou o cadastro. Tente novamente.', 409);
  }
  if (retiredBackups.size) {
    context.waitUntil(env.BUCKET.delete([...retiredBackups]).catch(() => undefined));
  }
  return response;
}

export default {
  async fetch(request: Request, env: WorkerEnv, context: WorkerContext): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith('/api/')) {
      if (!env.BUCKET || !env.SESSION_SECRET) {
        return apiError('O armazenamento do Telecentro ainda está sendo configurado.', 503);
      }
      try {
        return await handleRegistryRequest(request, env, context);
      } catch {
        console.error('Falha no processamento da API do Telecentro.');
        return apiError('Não foi possível concluir a operação. Tente novamente.', 500);
      }
    }

    const asset = assets[pathname === '/' ? '/index.html' : pathname];
    if (!asset) return new Response('Página não encontrada.', { status: 404 });
    const body = request.method === 'HEAD' ? null : new Uint8Array(Buffer.from(asset.base64, 'base64'));
    return new Response(body, {
      headers: {
        'Content-Type': asset.contentType,
        'Cache-Control': pathname.startsWith('/assets/') ? 'private, max-age=86400' : 'no-cache',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  },
};
