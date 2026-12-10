import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express from 'express';
import type { Request, Response } from 'express';
import { createRegistryApi } from './server/registry.ts';
import { readState, type RegistryStorage } from './server/state.ts';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.resolve(import.meta.dirname, 'data'));
const DB_PATH = path.resolve(DATA_DIR, 'database.json');
const BACKUPS_DIR = path.resolve(DATA_DIR, 'backups');
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

fs.mkdirSync(BACKUPS_DIR, { recursive: true, mode: 0o700 });

function readBackup(filename: string): string | null {
  try {
    return fs.readFileSync(path.join(BACKUPS_DIR, filename), 'utf-8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}

const db = fs.existsSync(DB_PATH) ? readState(JSON.parse(fs.readFileSync(DB_PATH, 'utf-8'))) : readState();
const storage: RegistryStorage = {
  db,
  save() {
    const temporaryFile = DB_PATH + '.' + crypto.randomUUID() + '.tmp';
    fs.writeFileSync(temporaryFile, JSON.stringify(db, null, 2), { encoding: 'utf-8', mode: 0o600 });
    fs.renameSync(temporaryFile, DB_PATH);
  },
  writeBackup(filename, content) {
    fs.writeFileSync(path.join(BACKUPS_DIR, filename), content, { encoding: 'utf-8', mode: 0o600 });
  },
  readBackup,
  removeBackup(filename) {
    if (path.basename(filename) !== filename) return;
    try {
      fs.rmSync(path.join(BACKUPS_DIR, filename), { force: true });
    } catch {
      // O backup já saiu do catálogo. Uma falha na limpeza não interrompe o atendimento.
    }
  },
};

async function startServer(): Promise<void> {
  const { app, runDailyBackupCheck } = createRegistryApi({
    storage,
    sessionSecret: SESSION_SECRET,
    frontendOrigin: process.env.FRONTEND_ORIGIN,
  });
  runDailyBackupCheck();
  setInterval(runDailyBackupCheck, 30 * 60 * 1000);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(import.meta.dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
