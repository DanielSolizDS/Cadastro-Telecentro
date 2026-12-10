import crypto from 'crypto';
import dotenv from 'dotenv';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import type {
  AuditLogEntry,
  AuthUser,
  BackupRecord,
  PersonRecord,
  PlatformSettings,
  UserRole,
} from './src/types.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.resolve(__dirname, 'data'));
const DB_PATH = path.resolve(DATA_DIR, 'database.json');
const BACKUPS_DIR = path.resolve(DATA_DIR, 'backups');

const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

interface StoredUser extends AuthUser {
  passwordHash: string;
  passwordSalt: string;
}

interface DatabaseState {
  users: StoredUser[];
  people: PersonRecord[];
  settings: PlatformSettings;
  backups: BackupRecord[];
  auditLogs: AuditLogEntry[];
}

interface SessionTokenPayload {
  uid: string;
  role: UserRole;
  exp: number;
}

interface AuthenticatedRequest extends Request {
  authUser?: StoredUser;
}

const DEFAULT_SETTINGS: PlatformSettings = {
  platformName: 'Cadastro Telecentro',
  organizationName: 'Telecentro',
  requirePhoto: false,
  validateCpfDigits: true,
  preventDuplicateCpf: true,
  maskCpfForViewer: false,
  autoBackupEnabled: true,
  backupTime: '03:00',
  backupRetentionDays: 30,
  lastBackupAt: null,
  lastBackupStatus: 'never',
};

function ensureStorageDirs(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(BACKUPS_DIR)) {
    fs.mkdirSync(BACKUPS_DIR, { recursive: true });
  }
}

function readDatabase(): DatabaseState {
  ensureStorageDirs();
  if (!fs.existsSync(DB_PATH)) {
    const initial: DatabaseState = {
      users: [],
      people: [],
      settings: { ...DEFAULT_SETTINGS },
      backups: [],
      auditLogs: [],
    };
    writeDatabaseAtomic(initial);
    return initial;
  }

  try {
    const raw = fs.readFileSync(DB_PATH, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<DatabaseState>;
    const mergedSettings = { ...DEFAULT_SETTINGS, ...(parsed.settings || {}) };
    if (mergedSettings.platformName === 'CadastreFlow') {
      mergedSettings.platformName = 'Cadastro Telecentro';
    }
    return {
      users: Array.isArray(parsed.users) ? parsed.users : [],
      people: Array.isArray(parsed.people) ? parsed.people : [],
      settings: mergedSettings,
      backups: Array.isArray(parsed.backups) ? parsed.backups : [],
      auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
    };
  } catch {
    return {
      users: [],
      people: [],
      settings: { ...DEFAULT_SETTINGS },
      backups: [],
      auditLogs: [],
    };
  }
}

function writeDatabaseAtomic(state: DatabaseState): void {
  ensureStorageDirs();
  const tempPath = `${DB_PATH}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(state, null, 2), 'utf-8');
  fs.renameSync(tempPath, DB_PATH);
}

let db: DatabaseState = readDatabase();

function saveDb(): void {
  writeDatabaseAtomic(db);
}

function toPublicUser(user: StoredUser): AuthUser {
  return {
    id: user.id,
    name: user.name,
    username: user.username,
    role: user.role,
    active: user.active,
    createdAt: user.createdAt,
    lastLoginAt: user.lastLoginAt,
  };
}

function hashPassword(password: string, salt?: string): { hash: string; salt: string } {
  const actualSalt = salt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, actualSalt, 64).toString('hex');
  return { hash: derived, salt: actualSalt };
}

function verifyPassword(password: string, storedHash: string, storedSalt: string): boolean {
  const { hash } = hashPassword(password, storedSalt);
  const a = Buffer.from(hash, 'hex');
  const b = Buffer.from(storedHash, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function signToken(payload: SessionTokenPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyToken(token: string): SessionTokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  const a = Buffer.from(sig, 'utf-8');
  const b = Buffer.from(expectedSig, 'utf-8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  try {
    const payload = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf-8')
    ) as SessionTokenPayload;
    if (!payload.uid || typeof payload.exp !== 'number' || payload.exp < Date.now()) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

function appendAudit(
  actor: { name: string; username: string; role: UserRole },
  action: AuditLogEntry['action'],
  target: string,
  details: string
): void {
  const entry: AuditLogEntry = {
    id: crypto.randomUUID(),
    timestamp: new Date().toISOString(),
    actorName: actor.name,
    actorUsername: actor.username,
    actorRole: actor.role,
    action,
    target,
    details,
  };
  db.auditLogs.unshift(entry);
  if (db.auditLogs.length > 300) {
    db.auditLogs = db.auditLogs.slice(0, 300);
  }
}

function normalizeCpfDigits(input: string): string {
  return input.replace(/\D/g, '').slice(0, 11);
}

function formatCpf(digits: string): string {
  if (digits.length !== 11) return digits;
  return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9, 11)}`;
}

function isValidCpfDigits(digits: string): boolean {
  if (digits.length !== 11) return false;
  if (/^(\d)\1{10}$/.test(digits)) return false;

  let sum = 0;
  for (let i = 0; i < 9; i++) {
    sum += Number(digits[i]) * (10 - i);
  }
  let rem = (sum * 10) % 11;
  if (rem === 10 || rem === 11) rem = 0;
  if (rem !== Number(digits[9])) return false;

  sum = 0;
  for (let i = 0; i < 10; i++) {
    sum += Number(digits[i]) * (11 - i);
  }
  rem = (sum * 10) % 11;
  if (rem === 10 || rem === 11) rem = 0;
  return rem === Number(digits[10]);
}

function isValidPhotoDataUrl(value: unknown): boolean {
  if (value === null || value === undefined || value === '') return true;
  if (typeof value !== 'string') return false;
  if (value.length > 750_000) return false;
  return /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(value);
}

function maskCpfValue(cpf: string): string {
  const digits = normalizeCpfDigits(cpf);
  if (digits.length !== 11) return '***.***.***-**';
  return `***.${digits.slice(3, 6)}.${digits.slice(6, 9)}-**`;
}

function sanitizePersonForUser(person: PersonRecord, role: UserRole): PersonRecord {
  if (role === 'viewer' && db.settings.maskCpfForViewer) {
    return {
      ...person,
      cpf: maskCpfValue(person.cpf),
      cpfDigits: '***********',
    };
  }
  return person;
}

function createBackupSnapshot(
  type: BackupRecord['type'],
  createdBy: string
): BackupRecord {
  ensureStorageDirs();
  const now = new Date();
  const datePart = now.toISOString().slice(0, 10);
  const timePart = now.toISOString().slice(11, 19).replace(/:/g, '-');
  const suffix = crypto.randomBytes(3).toString('hex');
  const filename = `backup-${datePart}_${timePart}_${type}_${suffix}.json`;
  const targetPath = path.resolve(BACKUPS_DIR, filename);

  if (!targetPath.startsWith(BACKUPS_DIR + path.sep)) {
    throw new Error('Caminho de backup inválido.');
  }

  const snapshotPayload = {
    version: 1,
    exportedAt: now.toISOString(),
    type,
    settings: db.settings,
    people: db.people,
  };

  const jsonContent = JSON.stringify(snapshotPayload, null, 2);
  fs.writeFileSync(targetPath, jsonContent, 'utf-8');

  const checksum = crypto.createHash('sha256').update(jsonContent).digest('hex').slice(0, 16);
  const record: BackupRecord = {
    id: crypto.randomUUID(),
    filename,
    createdAt: now.toISOString(),
    type,
    recordCount: db.people.length,
    sizeBytes: Buffer.byteLength(jsonContent, 'utf-8'),
    checksum,
    createdBy,
  };

  db.backups.unshift(record);
  db.settings.lastBackupAt = now.toISOString();
  db.settings.lastBackupStatus = 'success';

  // Enforce retention count
  const maxBackups = Math.max(3, Math.min(90, db.settings.backupRetentionDays || 30));
  if (db.backups.length > maxBackups) {
    const removed = db.backups.slice(maxBackups);
    db.backups = db.backups.slice(0, maxBackups);
    for (const old of removed) {
      const oldPath = path.resolve(BACKUPS_DIR, old.filename);
      if (oldPath.startsWith(BACKUPS_DIR + path.sep) && fs.existsSync(oldPath)) {
        try {
          fs.unlinkSync(oldPath);
        } catch {
          // ignore cleanup failure
        }
      }
    }
  }

  saveDb();
  return record;
}

function runDailyBackupCheck(): void {
  if (!db.settings.autoBackupEnabled) return;
  if (db.users.length === 0) return;

  const now = new Date();
  const todayStr = now.toISOString().slice(0, 10);
  const alreadyRanToday = db.backups.some(
    (b) => b.type === 'automatic' && b.createdAt.slice(0, 10) === todayStr
  );
  if (alreadyRanToday) return;

  const [targetHourStr, targetMinStr] = (db.settings.backupTime || '03:00').split(':');
  const targetHour = Number(targetHourStr) || 0;
  const targetMin = Number(targetMinStr) || 0;
  const currentMinutes = now.getHours() * 60 + now.getMinutes();
  const scheduledMinutes = targetHour * 60 + targetMin;

  if (currentMinutes >= scheduledMinutes || !db.settings.lastBackupAt) {
    createBackupSnapshot('automatic', 'Agendador Diário');
    appendAudit(
      { name: 'Agendador Diário', username: 'sistema', role: 'admin' },
      'CREATE_BACKUP',
      todayStr,
      `Backup diário automático concluído (${db.people.length} cadastros)`
    );
    saveDb();
  }
}

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Sessão não autenticada. Faça login para continuar.' });
    return;
  }

  const token = header.slice(7).trim();
  const payload = verifyToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Sessão expirada ou inválida. Entre novamente.' });
    return;
  }

  const found = db.users.find((u) => u.id === payload.uid);
  if (!found || !found.active) {
    res.status(403).json({ error: 'Conta desativada ou sem permissão de acesso.' });
    return;
  }

  req.authUser = found;
  next();
}

function requireRole(...allowedRoles: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Autenticação necessária.' });
      return;
    }
    if (!allowedRoles.includes(req.authUser.role)) {
      res.status(403).json({ error: 'Seu nível de acesso não permite esta operação.' });
      return;
    }
    next();
  };
}

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);
  app.use((req, res, next) => {
    const allowed = process.env.FRONTEND_ORIGIN;
    if (allowed && req.headers.origin === allowed) {
      res.setHeader('Access-Control-Allow-Origin', allowed);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
      res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition');
      if (req.method === 'OPTIONS') { res.sendStatus(204); return; }
    }
    next();
  });
  app.use(express.json({ limit: '2mb' }));

  // Health & bootstrap status
  app.get('/api/auth/status', (_req: Request, res: Response) => {
    res.json({
      needsSetup: db.users.length === 0,
      platformName: db.settings.platformName,
      organizationName: db.settings.organizationName,
    });
  });

  // One-time Master Admin setup when no users exist yet
  app.post('/api/auth/setup', (req: Request, res: Response) => {
    if (db.users.length > 0) {
      res.status(409).json({ error: 'O administrador inicial já foi configurado.' });
      return;
    }

    const { name, username, password, organizationName } = req.body as {
      name?: unknown;
      username?: unknown;
      password?: unknown;
      organizationName?: unknown;
    };

    if (
      typeof name !== 'string' ||
      name.trim().length < 2 ||
      name.trim().length > 80 ||
      typeof username !== 'string' ||
      username.trim().length < 3 ||
      username.trim().length > 60 ||
      typeof password !== 'string' ||
      password.length < 6 ||
      password.length > 100
    ) {
      res.status(400).json({
        error: 'Preencha nome (mín. 2 caracteres), usuário (mín. 3) e senha (mín. 6 caracteres).',
      });
      return;
    }

    const cleanUsername = username.trim().toLowerCase();
    if (!/^[a-z0-9._@-]+$/.test(cleanUsername)) {
      res.status(400).json({
        error: 'O nome de usuário deve conter apenas letras, números, ponto, @, _ ou -.',
      });
      return;
    }

    const { hash, salt } = hashPassword(password);
    const now = new Date().toISOString();
    const newAdmin: StoredUser = {
      id: crypto.randomUUID(),
      name: name.trim(),
      username: cleanUsername,
      role: 'admin',
      active: true,
      createdAt: now,
      lastLoginAt: now,
      passwordHash: hash,
      passwordSalt: salt,
    };

    if (typeof organizationName === 'string' && organizationName.trim().length >= 2) {
      db.settings.organizationName = organizationName.trim().slice(0, 80);
    }

    db.users.push(newAdmin);
    appendAudit(newAdmin, 'SETUP_ADMIN', newAdmin.username, 'Administrador Master inicial criado');
    saveDb();

    runDailyBackupCheck();

    const token = signToken({
      uid: newAdmin.id,
      role: newAdmin.role,
      exp: Date.now() + SESSION_TTL_MS,
    });

    res.status(201).json({
      token,
      user: toPublicUser(newAdmin),
      settings: db.settings,
    });
  });

  // Sign in
  app.post('/api/auth/login', (req: Request, res: Response) => {
    const { username, password } = req.body as { username?: unknown; password?: unknown };
    if (typeof username !== 'string' || typeof password !== 'string') {
      res.status(400).json({ error: 'Informe usuário e senha.' });
      return;
    }

    const cleanUsername = username.trim().toLowerCase();

    const user = db.users.find((u) => u.username === cleanUsername);
    if (!user || !verifyPassword(password, user.passwordHash, user.passwordSalt)) {
      res.status(401).json({ error: 'Usuário ou senha inválidos.' });
      return;
    }

    if (!user.active) {
      res.status(403).json({ error: 'Este usuário está desativado. Contate um administrador.' });
      return;
    }

    user.lastLoginAt = new Date().toISOString();
    appendAudit(user, 'LOGIN', user.username, 'Acesso autenticado à plataforma');
    saveDb();

    const token = signToken({
      uid: user.id,
      role: user.role,
      exp: Date.now() + SESSION_TTL_MS,
    });

    res.json({
      token,
      user: toPublicUser(user),
      settings: db.settings,
    });
  });

  // Current user profile & settings
  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    res.json({
      user: toPublicUser(req.authUser!),
      settings: db.settings,
    });
  });

  // List people (supports fast search query ?q=...)
  app.get('/api/people', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const qDigits = q.replace(/\D/g, '');
    const role = req.authUser!.role;

    let items = [...db.people];
    if (q) {
      items = items.filter((p) => {
        const matchesText =
          p.name.toLowerCase().includes(q) ||
          p.rg.toLowerCase().includes(q) ||
          p.cpf.toLowerCase().includes(q) ||
          p.address.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q);
        const matchesDigits =
          qDigits.length >= 2 &&
          (p.cpfDigits.includes(qDigits) || p.rg.replace(/\D/g, '').includes(qDigits));
        return matchesText || matchesDigits;
      });
    }

    items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    res.json({
      people: items.map((p) => sanitizePersonForUser(p, role)),
      total: db.people.length,
    });
  });

  // Create person (admin or editor)
  app.post(
    '/api/people',
    requireAuth,
    requireRole('admin', 'editor'),
    (req: AuthenticatedRequest, res: Response) => {
      const { name, rg, cpf, address, description, photoDataUrl } = req.body as {
        name?: unknown;
        rg?: unknown;
        cpf?: unknown;
        address?: unknown;
        description?: unknown;
        photoDataUrl?: unknown;
      };

      if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 120) {
        res.status(400).json({ error: 'Informe o nome completo (2 a 120 caracteres).' });
        return;
      }
      if (typeof rg !== 'string' || rg.trim().length < 3 || rg.trim().length > 30) {
        res.status(400).json({ error: 'Informe um RG válido (3 a 30 caracteres).' });
        return;
      }
      if (typeof cpf !== 'string') {
        res.status(400).json({ error: 'Informe o CPF.' });
        return;
      }
      const cpfDigits = normalizeCpfDigits(cpf);
      if (cpfDigits.length !== 11) {
        res.status(400).json({ error: 'O CPF deve conter 11 dígitos.' });
        return;
      }
      if (db.settings.validateCpfDigits && !isValidCpfDigits(cpfDigits)) {
        res.status(400).json({ error: 'CPF inválido. Verifique os dígitos informados.' });
        return;
      }
      if (
        db.settings.preventDuplicateCpf &&
        db.people.some((p) => p.cpfDigits === cpfDigits)
      ) {
        res.status(409).json({ error: 'Já existe uma pessoa cadastrada com este CPF.' });
        return;
      }
      if (
        typeof address !== 'string' ||
        address.trim().length < 4 ||
        address.trim().length > 300
      ) {
        res.status(400).json({ error: 'Informe o endereço completo (4 a 300 caracteres).' });
        return;
      }
      if (
        description !== undefined &&
        (typeof description !== 'string' || description.trim().length > 1000)
      ) {
        res.status(400).json({ error: 'A descrição deve ter no máximo 1000 caracteres.' });
        return;
      }
      if (!isValidPhotoDataUrl(photoDataUrl)) {
        res.status(400).json({ error: 'Formato ou tamanho de foto inválido (máx. 500 KB).' });
        return;
      }
      if (db.settings.requirePhoto && (!photoDataUrl || typeof photoDataUrl !== 'string')) {
        res.status(400).json({
          error: 'As configurações da plataforma exigem uma foto para concluir o cadastro.',
        });
        return;
      }

      const now = new Date().toISOString();
      const actor = req.authUser!;
      const newPerson: PersonRecord = {
        id: crypto.randomUUID(),
        name: name.trim(),
        rg: rg.trim(),
        cpf: formatCpf(cpfDigits),
        cpfDigits,
        address: address.trim(),
        description: typeof description === 'string' ? description.trim() : '',
        photoDataUrl:
          typeof photoDataUrl === 'string' && photoDataUrl.length > 0 ? photoDataUrl : null,
        createdAt: now,
        updatedAt: now,
        createdByName: actor.name,
        updatedByName: actor.name,
      };

      db.people.unshift(newPerson);
      appendAudit(actor, 'CREATE_PERSON', newPerson.name, `CPF ${newPerson.cpf}`);
      saveDb();

      res.status(201).json({ person: newPerson });
    }
  );

  // Update person (admin or editor)
  app.put(
    '/api/people/:id',
    requireAuth,
    requireRole('admin', 'editor'),
    (req: AuthenticatedRequest, res: Response) => {
      const { id } = req.params;
      const idx = db.people.findIndex((p) => p.id === id);
      if (idx === -1) {
        res.status(404).json({ error: 'Cadastro não encontrado.' });
        return;
      }

      const { name, rg, cpf, address, description, photoDataUrl } = req.body as {
        name?: unknown;
        rg?: unknown;
        cpf?: unknown;
        address?: unknown;
        description?: unknown;
        photoDataUrl?: unknown;
      };

      if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 120) {
        res.status(400).json({ error: 'Informe o nome completo (2 a 120 caracteres).' });
        return;
      }
      if (typeof rg !== 'string' || rg.trim().length < 3 || rg.trim().length > 30) {
        res.status(400).json({ error: 'Informe um RG válido (3 a 30 caracteres).' });
        return;
      }
      if (typeof cpf !== 'string') {
        res.status(400).json({ error: 'Informe o CPF.' });
        return;
      }
      const cpfDigits = normalizeCpfDigits(cpf);
      if (cpfDigits.length !== 11) {
        res.status(400).json({ error: 'O CPF deve conter 11 dígitos.' });
        return;
      }
      if (db.settings.validateCpfDigits && !isValidCpfDigits(cpfDigits)) {
        res.status(400).json({ error: 'CPF inválido. Verifique os dígitos informados.' });
        return;
      }
      if (
        db.settings.preventDuplicateCpf &&
        db.people.some((p) => p.cpfDigits === cpfDigits && p.id !== id)
      ) {
        res.status(409).json({ error: 'Outro cadastro já utiliza este CPF.' });
        return;
      }
      if (
        typeof address !== 'string' ||
        address.trim().length < 4 ||
        address.trim().length > 300
      ) {
        res.status(400).json({ error: 'Informe o endereço completo (4 a 300 caracteres).' });
        return;
      }
      if (
        description !== undefined &&
        (typeof description !== 'string' || description.trim().length > 1000)
      ) {
        res.status(400).json({ error: 'A descrição deve ter no máximo 1000 caracteres.' });
        return;
      }
      if (!isValidPhotoDataUrl(photoDataUrl)) {
        res.status(400).json({ error: 'Formato ou tamanho de foto inválido.' });
        return;
      }
      if (db.settings.requirePhoto && (!photoDataUrl || typeof photoDataUrl !== 'string')) {
        res.status(400).json({
          error: 'As configurações da plataforma exigem uma foto no cadastro.',
        });
        return;
      }

      const actor = req.authUser!;
      const existing = db.people[idx];
      const updated: PersonRecord = {
        ...existing,
        name: name.trim(),
        rg: rg.trim(),
        cpf: formatCpf(cpfDigits),
        cpfDigits,
        address: address.trim(),
        description: typeof description === 'string' ? description.trim() : '',
        photoDataUrl:
          typeof photoDataUrl === 'string' && photoDataUrl.length > 0 ? photoDataUrl : null,
        updatedAt: new Date().toISOString(),
        updatedByName: actor.name,
      };

      db.people[idx] = updated;
      appendAudit(actor, 'UPDATE_PERSON', updated.name, `Cadastro atualizado (${updated.cpf})`);
      saveDb();

      res.json({ person: updated });
    }
  );

  // Delete person (admin only)
  app.delete(
    '/api/people/:id',
    requireAuth,
    requireRole('admin'),
    (req: AuthenticatedRequest, res: Response) => {
      const { id } = req.params;
      const idx = db.people.findIndex((p) => p.id === id);
      if (idx === -1) {
        res.status(404).json({ error: 'Cadastro não encontrado.' });
        return;
      }

      const removed = db.people[idx];
      db.people.splice(idx, 1);
      appendAudit(
        req.authUser!,
        'DELETE_PERSON',
        removed.name,
        `Cadastro excluído (CPF ${removed.cpf})`
      );
      saveDb();

      res.json({ deletedId: id });
    }
  );

  // ---------------- ADMIN PANEL ENDPOINTS ----------------

  // Admin overview (users, settings, backups, audit logs)
  app.get(
    '/api/admin/overview',
    requireAuth,
    requireRole('admin'),
    (_req: AuthenticatedRequest, res: Response) => {
      res.json({
        users: db.users.map(toPublicUser),
        settings: db.settings,
        backups: db.backups,
        auditLogs: db.auditLogs.slice(0, 80),
      });
    }
  );

  // Create user with differentiated access level
  app.post(
    '/api/admin/users',
    requireAuth,
    requireRole('admin'),
    (req: AuthenticatedRequest, res: Response) => {
      const { name, username, password, role } = req.body as {
        name?: unknown;
        username?: unknown;
        password?: unknown;
        role?: unknown;
      };

      if (
        typeof name !== 'string' ||
        name.trim().length < 2 ||
        name.trim().length > 80 ||
        typeof username !== 'string' ||
        username.trim().length < 3 ||
        username.trim().length > 60 ||
        typeof password !== 'string' ||
        password.length < 6 ||
        password.length > 100
      ) {
        res.status(400).json({
          error: 'Informe nome (mín. 2), usuário (mín. 3) e senha (mín. 6 caracteres).',
        });
        return;
      }

      if (role !== 'admin' && role !== 'editor' && role !== 'viewer') {
        res.status(400).json({ error: 'Nível de acesso inválido.' });
        return;
      }

      const cleanUsername = username.trim().toLowerCase();
      if (!/^[a-z0-9._@-]+$/.test(cleanUsername)) {
        res.status(400).json({
          error: 'Usuário deve conter apenas letras, números, ponto, @, _ ou -.',
        });
        return;
      }

      if (db.users.some((u) => u.username === cleanUsername)) {
        res.status(409).json({ error: 'Já existe um usuário com este identificador.' });
        return;
      }

      const { hash, salt } = hashPassword(password);
      const newUser: StoredUser = {
        id: crypto.randomUUID(),
        name: name.trim(),
        username: cleanUsername,
        role,
        active: true,
        createdAt: new Date().toISOString(),
        lastLoginAt: null,
        passwordHash: hash,
        passwordSalt: salt,
      };

      db.users.push(newUser);
      appendAudit(
        req.authUser!,
        'CREATE_USER',
        newUser.username,
        `Criado usuário ${newUser.name} com nível ${role}`
      );
      saveDb();

      res.status(201).json({ user: toPublicUser(newUser) });
    }
  );

  // Update user role, status, or reset password
  app.patch(
    '/api/admin/users/:id',
    requireAuth,
    requireRole('admin'),
    (req: AuthenticatedRequest, res: Response) => {
      const { id } = req.params;
      const user = db.users.find((u) => u.id === id);
      if (!user) {
        res.status(404).json({ error: 'Usuário não encontrado.' });
        return;
      }

      const { name, role, active, newPassword } = req.body as {
        name?: unknown;
        role?: unknown;
        active?: unknown;
        newPassword?: unknown;
      };

      // Prevent removing or deactivating the last active admin
      const activeAdmins = db.users.filter((u) => u.role === 'admin' && u.active);
      const isLastActiveAdmin =
        user.role === 'admin' && user.active && activeAdmins.length === 1;

      if (
        isLastActiveAdmin &&
        ((role !== undefined && role !== 'admin') || active === false)
      ) {
        res.status(400).json({
          error: 'Não é possível rebaixar ou desativar o único administrador ativo.',
        });
        return;
      }

      if (typeof name === 'string' && name.trim().length >= 2) {
        user.name = name.trim().slice(0, 80);
      }
      if (role === 'admin' || role === 'editor' || role === 'viewer') {
        user.role = role;
      }
      if (typeof active === 'boolean') {
        user.active = active;
      }
      if (typeof newPassword === 'string' && newPassword.length > 0) {
        if (newPassword.length < 6 || newPassword.length > 100) {
          res.status(400).json({ error: 'A nova senha deve ter entre 6 e 100 caracteres.' });
          return;
        }
        const { hash, salt } = hashPassword(newPassword);
        user.passwordHash = hash;
        user.passwordSalt = salt;
      }

      appendAudit(
        req.authUser!,
        'UPDATE_USER',
        user.username,
        `Nível: ${user.role} · Status: ${user.active ? 'Ativo' : 'Inativo'}`
      );
      saveDb();

      res.json({ user: toPublicUser(user) });
    }
  );

  // Delete user
  app.delete(
    '/api/admin/users/:id',
    requireAuth,
    requireRole('admin'),
    (req: AuthenticatedRequest, res: Response) => {
      const { id } = req.params;
      if (req.authUser!.id === id) {
        res.status(400).json({ error: 'Você não pode excluir sua própria conta logada.' });
        return;
      }

      const idx = db.users.findIndex((u) => u.id === id);
      if (idx === -1) {
        res.status(404).json({ error: 'Usuário não encontrado.' });
        return;
      }

      const target = db.users[idx];
      const activeAdmins = db.users.filter((u) => u.role === 'admin' && u.active);
      if (target.role === 'admin' && target.active && activeAdmins.length <= 1) {
        res.status(400).json({
          error: 'Não é possível excluir o único administrador ativo.',
        });
        return;
      }

      db.users.splice(idx, 1);
      appendAudit(req.authUser!, 'DELETE_USER', target.username, `Usuário ${target.name} removido`);
      saveDb();

      res.json({ deletedId: id });
    }
  );

  // Update platform settings
  app.put(
    '/api/admin/settings',
    requireAuth,
    requireRole('admin'),
    (req: AuthenticatedRequest, res: Response) => {
      const body = req.body as Partial<PlatformSettings>;
      const next: PlatformSettings = { ...db.settings };

      if (typeof body.platformName === 'string' && body.platformName.trim().length >= 2) {
        next.platformName = body.platformName.trim().slice(0, 50);
      }
      if (typeof body.organizationName === 'string' && body.organizationName.trim().length >= 2) {
        next.organizationName = body.organizationName.trim().slice(0, 80);
      }
      if (typeof body.requirePhoto === 'boolean') {
        next.requirePhoto = body.requirePhoto;
      }
      if (typeof body.validateCpfDigits === 'boolean') {
        next.validateCpfDigits = body.validateCpfDigits;
      }
      if (typeof body.preventDuplicateCpf === 'boolean') {
        next.preventDuplicateCpf = body.preventDuplicateCpf;
      }
      if (typeof body.maskCpfForViewer === 'boolean') {
        next.maskCpfForViewer = body.maskCpfForViewer;
      }
      if (typeof body.autoBackupEnabled === 'boolean') {
        next.autoBackupEnabled = body.autoBackupEnabled;
      }
      if (typeof body.backupTime === 'string' && /^\d{2}:\d{2}$/.test(body.backupTime)) {
        next.backupTime = body.backupTime;
      }
      if (
        typeof body.backupRetentionDays === 'number' &&
        Number.isFinite(body.backupRetentionDays)
      ) {
        next.backupRetentionDays = Math.max(3, Math.min(90, Math.round(body.backupRetentionDays)));
      }

      db.settings = next;
      appendAudit(
        req.authUser!,
        'UPDATE_SETTINGS',
        next.platformName,
        'Configurações da plataforma atualizadas'
      );
      saveDb();

      res.json({ settings: db.settings });
    }
  );

  // Trigger manual cloud-server backup
  app.post(
    '/api/admin/backups',
    requireAuth,
    requireRole('admin'),
    (req: AuthenticatedRequest, res: Response) => {
      const record = createBackupSnapshot('manual', req.authUser!.name);
      appendAudit(
        req.authUser!,
        'CREATE_BACKUP',
        record.filename,
        `Backup manual criado (${record.recordCount} cadastros)`
      );
      saveDb();
      res.status(201).json({ backup: record, settings: db.settings });
    }
  );

  // Download a specific backup snapshot JSON
  app.get(
    '/api/admin/backups/:id/download',
    requireAuth,
    requireRole('admin'),
    (req: AuthenticatedRequest, res: Response) => {
      const record = db.backups.find((b) => b.id === req.params.id);
      if (!record || !/^[a-zA-Z0-9._-]+\.json$/.test(record.filename)) {
        res.status(404).json({ error: 'Arquivo de backup não encontrado.' });
        return;
      }

      const resolvedPath = path.resolve(BACKUPS_DIR, record.filename);
      if (!resolvedPath.startsWith(BACKUPS_DIR + path.sep) || !fs.existsSync(resolvedPath)) {
        res.status(404).json({ error: 'Arquivo de backup indisponível no disco.' });
        return;
      }

      res.download(resolvedPath, record.filename);
    }
  );

  // Restore a backup snapshot (creates a safety pre-restore backup first)
  app.post(
    '/api/admin/backups/:id/restore',
    requireAuth,
    requireRole('admin'),
    (req: AuthenticatedRequest, res: Response) => {
      const record = db.backups.find((b) => b.id === req.params.id);
      if (!record || !/^[a-zA-Z0-9._-]+\.json$/.test(record.filename)) {
        res.status(404).json({ error: 'Backup não encontrado.' });
        return;
      }

      const resolvedPath = path.resolve(BACKUPS_DIR, record.filename);
      if (!resolvedPath.startsWith(BACKUPS_DIR + path.sep) || !fs.existsSync(resolvedPath)) {
        res.status(404).json({ error: 'Arquivo de backup não encontrado.' });
        return;
      }

      try {
        const content = fs.readFileSync(resolvedPath, 'utf-8');
        const parsed = JSON.parse(content) as {
          people?: PersonRecord[];
          settings?: Partial<PlatformSettings>;
        };
        if (!Array.isArray(parsed.people)) {
          res.status(400).json({ error: 'Arquivo de backup corrompido.' });
          return;
        }

        // Create safety snapshot before overwriting
        createBackupSnapshot('pre-restore', req.authUser!.name);

        db.people = parsed.people;
        if (parsed.settings) {
          db.settings = {
            ...db.settings,
            ...parsed.settings,
            lastBackupAt: db.settings.lastBackupAt,
            lastBackupStatus: db.settings.lastBackupStatus,
          };
        }

        appendAudit(
          req.authUser!,
          'RESTORE_BACKUP',
          record.filename,
          `Base restaurada com ${db.people.length} cadastros`
        );
        saveDb();

        res.json({
          restoredCount: db.people.length,
          settings: db.settings,
          backups: db.backups,
        });
      } catch {
        res.status(500).json({ error: 'Falha ao restaurar o arquivo de backup.' });
      }
    }
  );

  // Export CSV (admin only)
  app.get(
    '/api/admin/export-csv',
    requireAuth,
    requireRole('admin'),
    (_req: AuthenticatedRequest, res: Response) => {
      const escapeCsv = (val: string): string => `"${val.replace(/"/g, '""')}"`;
      const header = ['Nome', 'RG', 'CPF', 'Endereco', 'Descricao', 'CriadoEm', 'AtualizadoEm'].join(
        ';'
      );
      const rows = db.people.map((p) =>
        [
          escapeCsv(p.name),
          escapeCsv(p.rg),
          escapeCsv(p.cpf),
          escapeCsv(p.address),
          escapeCsv(p.description),
          escapeCsv(p.createdAt),
          escapeCsv(p.updatedAt),
        ].join(';')
      );
      const csv = '\uFEFF' + [header, ...rows].join('\r\n');
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="cadastros-${new Date().toISOString().slice(0, 10)}.csv"`
      );
      res.send(csv);
    }
  );

  // Check daily backup on startup & every 30 minutes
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
    const distDir = path.resolve(__dirname, 'dist');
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
