import type { AuditLogEntry, AuthUser, BackupRecord, PersonRecord, PlatformSettings, UserRole } from '../types.ts';
import { formatCpfMask, isValidCpf } from '../utils/formatters.ts';
import { readState } from '../../server/state.ts';
import type { RegistryClient } from './client.ts';
import {
  createVaultKey, fingerprint, openVault, readDatabase, sealVault,
  unwrapVaultKey, wrapVaultKey, writeDatabase, type BrowserDatabase,
} from './browser-store.ts';

type LocalUser = AuthUser & { version: string };
type SavedBackup = { record: BackupRecord; content: string };
type PersonInput = Parameters<RegistryClient['createPerson']>[1];

interface Vault {
  users: LocalUser[];
  people: PersonRecord[];
  settings: PlatformSettings;
  auditLogs: AuditLogEntry[];
  backups: SavedBackup[];
}

interface Session {
  key: CryptoKey;
  userId: string;
  version: string;
  expiresAt: number;
}

const sessions = new Map<string, Session>();
const requiredPasswordLength = 6;
const defaultSettings = readState().settings;
const roles: UserRole[] = ['admin', 'editor', 'viewer'];

function toPublicUser({ version, ...user }: LocalUser): AuthUser {
  return user;
}

function startSession(key: CryptoKey, user: LocalUser, settings: PlatformSettings) {
  const token = crypto.randomUUID();
  sessions.set(token, { key, userId: user.id, version: user.version, expiresAt: Date.now() + 43_200_000 });
  return { token, user: toPublicUser(user), settings };
}

export function closeBrowserSession(token: string | null) {
  if (token) sessions.delete(token);
}

function audit(state: Vault, actor: AuthUser, action: AuditLogEntry['action'], target: string, details: string) {
  state.auditLogs.unshift({
    id: crypto.randomUUID(), timestamp: new Date().toISOString(),
    actorName: actor.name, actorUsername: actor.username, actorRole: actor.role,
    action, target, details,
  });
  state.auditLogs.length = Math.min(state.auditLogs.length, 300);
}

function validatePassword(password: string) {
  if (password.length < requiredPasswordLength || password.length > 100) {
    throw new Error('Use uma senha de 6 a 100 caracteres.');
  }
}

function makeUser(name: string, username: string, password: string, role: UserRole): LocalUser {
  validatePassword(password);
  const cleanUsername = username.trim().toLowerCase();
  if (!/^[a-z0-9._@-]{3,60}$/.test(cleanUsername)) {
    throw new Error('Use de 3 a 60 letras, números ou os caracteres ponto, @, _ e - no usuário.');
  }
  if (name.trim().length < 2 || name.trim().length > 80) {
    throw new Error('Preencha um nome de 2 a 80 caracteres.');
  }
  if (!roles.includes(role)) throw new Error('Perfil de acesso inválido.');
  return {
    id: crypto.randomUUID(), name: name.trim(), username: cleanUsername, role, active: true,
    createdAt: new Date().toISOString(), lastLoginAt: null, version: crypto.randomUUID(),
  };
}

async function save(previous: BrowserDatabase | undefined, accounts: BrowserDatabase['accounts'], key: CryptoKey, state: Vault) {
  await writeDatabase(previous, { revision: crypto.randomUUID(), accounts, vault: await sealVault(key, state) });
}

async function loadSession(token: string, allowed = roles) {
  const session = sessions.get(token);
  if (!session || Date.now() >= session.expiresAt) {
    closeBrowserSession(token);
    throw new Error('Sua sessão terminou. Entre novamente.');
  }
  const previous = await readDatabase();
  if (!previous) throw new Error('Os dados locais não estão disponíveis.');
  const state = await openVault<Vault>(session.key, previous.vault);
  const user = state.users.find((account) => account.id === session.userId);
  if (!user?.active || user.version !== session.version) {
    closeBrowserSession(token);
    throw new Error('Seu acesso foi atualizado. Entre novamente.');
  }
  if (!allowed.includes(user.role)) throw new Error('Seu perfil não permite esta operação.');
  return { previous, state, key: session.key, user, accounts: { ...previous.accounts } };
}

async function mutate<T>(
  token: string, allowed: UserRole[],
  change: (context: Awaited<ReturnType<typeof loadSession>>) => T | Promise<T>,
): Promise<T> {
  const context = await loadSession(token, allowed);
  const result = await change(context);
  await save(context.previous, context.accounts, context.key, context.state);
  return result;
}

function normalizePerson(input: PersonInput, settings: PlatformSettings): PersonInput & { cpfDigits: string } {
  const name = input.name.trim();
  const rg = input.rg.trim();
  const phone = (input.phone ?? '').trim();
  const address = input.address.trim();
  const description = input.description.trim();
  const cpfDigits = input.cpf.replace(/\D/g, '');
  if (name.length < 2 || name.length > 120 || (rg.length > 0 && rg.length < 3) || rg.length > 30 ||
      (address.length > 0 && address.length < 4) || address.length > 300 || phone.length > 30 || description.length > 1000) {
    throw new Error('Confira o nome, RG, endereço e observações do cadastro.');
  }
  if (cpfDigits && (cpfDigits.length !== 11 || (settings.validateCpfDigits && !isValidCpf(cpfDigits)))) {
    throw new Error('O CPF informado é inválido.');
  }
  const photo = input.photoDataUrl;
  if (!photo && settings.requirePhoto) throw new Error('A foto é obrigatória.');
  if (photo && (photo.length > 750_000 || !/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(photo))) {
    throw new Error('A foto informada é inválida ou excede o tamanho permitido.');
  }
  return { name, rg, phone, address, description, cpfDigits, cpf: formatCpfMask(cpfDigits), photoDataUrl: photo || null };
}

function verifyUniqueCpf(state: Vault, cpfDigits: string, existingId?: string) {
  if (cpfDigits && state.settings.preventDuplicateCpf && state.people.some((person) => person.cpfDigits === cpfDigits && person.id !== existingId)) {
    throw new Error('Já existe um cadastro com esse CPF.');
  }
}

function listBackups(state: Vault) {
  return state.backups.map(({ record }) => record);
}

async function makeBackup(state: Vault, actor: AuthUser, type: BackupRecord['type']) {
  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  const filename = 'backup-' + createdAt.slice(0, 19).replace(/:/g, '-') + '_' + type + '_' + id.slice(0, 8) + '.json';
  const content = JSON.stringify({ version: 1, exportedAt: createdAt, type, settings: state.settings, people: state.people }, null, 2);
  const record: BackupRecord = {
    id, filename, createdAt, type, recordCount: state.people.length,
    sizeBytes: new TextEncoder().encode(content).byteLength,
    checksum: (await fingerprint(content)).slice(0, 16),
    createdBy: actor.name,
  };
  state.backups.unshift({ record, content });
  state.backups = state.backups.slice(0, state.settings.backupRetentionDays);
  state.settings.lastBackupAt = createdAt;
  state.settings.lastBackupStatus = 'success';
  audit(state, actor, 'CREATE_BACKUP', filename, 'Backup de ' + record.recordCount + ' cadastros.');
  return record;
}

async function automaticBackup(state: Vault) {
  if (!state.settings.autoBackupEnabled) return;
  const now = new Date();
  const day = (date: Date) => date.toLocaleDateString('pt-BR');
  if (state.backups.some(({ record }) => record.type === 'automatic' && day(new Date(record.createdAt)) === day(now))) return;
  const [hours, minutes] = state.settings.backupTime.split(':').map(Number);
  if (state.settings.lastBackupAt && now.getHours() * 60 + now.getMinutes() < hours * 60 + minutes) return;
  const system: AuthUser = { id: 'system', name: 'Agendador Diário', username: 'sistema', role: 'admin', active: true, createdAt: now.toISOString(), lastLoginAt: null };
  await makeBackup(state, system, 'automatic');
}

function protectLastAdmin(state: Vault, user: LocalUser) {
  if (user.role === 'admin' && user.active && !state.users.some((account) => account.id !== user.id && account.active && account.role === 'admin')) {
    throw new Error('O último administrador ativo deve permanecer com acesso.');
  }
}

export const browserApi: RegistryClient = {
  async getAuthStatus() {
    const existing = await readDatabase();
    return {
      needsSetup: !existing,
      platformName: defaultSettings.platformName,
      organizationName: defaultSettings.organizationName,
    };
  },

  async setupAdmin({ name, username, password, organizationName }) {
    const previous = await readDatabase();
    if (previous) throw new Error('O administrador já foi configurado neste navegador. Atualize a página para entrar.');
    const user = makeUser(name, username, password, 'admin');
    user.lastLoginAt = new Date().toISOString();
    const key = await createVaultKey();
    const settings = { ...defaultSettings, organizationName: organizationName.trim().slice(0, 80) || defaultSettings.organizationName };
    const accounts = { [await fingerprint(user.username)]: await wrapVaultKey(key, password) };
    const state: Vault = { users: [user], people: [], settings, auditLogs: [], backups: [] };
    audit(state, user, 'SETUP_ADMIN', user.username, 'Administrador inicial configurado.');
    await save(previous, accounts, key, state);
    return startSession(key, user, state.settings);
  },

  async login({ username, password }) {
    const previous = await readDatabase();
    const normalized = username.trim().toLowerCase();
    const slot = previous?.accounts[await fingerprint(normalized)];
    if (!previous || !slot) throw new Error('Usuário ou senha inválidos.');
    let key: CryptoKey;
    try {
      key = await unwrapVaultKey(slot, password);
    } catch {
      throw new Error('Usuário ou senha inválidos.');
    }
    const state = await openVault<Vault>(key, previous.vault);
    const user = state.users.find((account) => account.username === normalized);
    if (!user?.active) throw new Error('Este usuário está desativado.');
    user.lastLoginAt = new Date().toISOString();
    audit(state, user, 'LOGIN', user.username, 'Acesso à plataforma.');
    await automaticBackup(state);
    await save(previous, previous.accounts, key, state);
    return startSession(key, user, state.settings);
  },

  async getMe(token) {
    const { user, state } = await loadSession(token);
    return { user: toPublicUser(user), settings: state.settings };
  },

  async listPeople(token, queryText = '', signal) {
    signal?.throwIfAborted();
    const { state, user } = await loadSession(token);
    signal?.throwIfAborted();
    const query = queryText.trim().toLocaleLowerCase('pt-BR');
    const maskCpf = user.role === 'viewer' && state.settings.maskCpfForViewer;
    const people = state.people
      .filter((person) => !query || [person.name, person.rg, person.address, person.description, person.phone ?? '', ...(maskCpf ? [] : [person.cpf, person.cpfDigits])]
        .some((part) => part.toLocaleLowerCase('pt-BR').includes(query)))
      .map((person) => maskCpf && person.cpfDigits ? { ...person, cpf: '***.' + person.cpfDigits.slice(3, 6) + '.' + person.cpfDigits.slice(6, 9) + '-**', cpfDigits: '***********' } : person);
    return { people, total: state.people.length };
  },

  createPerson: (token, payload) => mutate(token, ['admin', 'editor'], ({ state, user }) => {
    const input = normalizePerson(payload, state.settings);
    verifyUniqueCpf(state, input.cpfDigits);
    const now = new Date().toISOString();
    const person = {
      ...input, id: crypto.randomUUID(), createdAt: now, updatedAt: now,
      createdByName: user.name, updatedByName: user.name,
    };
    state.people.unshift(person);
    audit(state, user, 'CREATE_PERSON', person.name, 'Cadastro criado.');
    return { person };
  }),

  updatePerson: (token, id, payload) => mutate(token, ['admin', 'editor'], ({ state, user }) => {
    const index = state.people.findIndex((person) => person.id === id);
    if (index < 0) throw new Error('Cadastro não encontrado.');
    const input = normalizePerson(payload, state.settings);
    verifyUniqueCpf(state, input.cpfDigits, id);
    const person = { ...state.people[index], ...input, updatedByName: user.name, updatedAt: new Date().toISOString() };
    state.people[index] = person;
    audit(state, user, 'UPDATE_PERSON', person.name, 'Cadastro atualizado.');
    return { person };
  }),

  deletePerson: (token, id) => mutate(token, ['admin'], ({ state, user }) => {
    const index = state.people.findIndex((person) => person.id === id);
    if (index < 0) throw new Error('Cadastro não encontrado.');
    const [person] = state.people.splice(index, 1);
    audit(state, user, 'DELETE_PERSON', person.name, 'Cadastro excluído.');
    return { deletedId: id };
  }),

  async getAdminOverview(token) {
    const { state } = await loadSession(token, ['admin']);
    return { users: state.users.map(toPublicUser), settings: state.settings, backups: listBackups(state), auditLogs: state.auditLogs.slice(0, 80) };
  },

  createUser: (token, payload) => mutate(token, ['admin'], async ({ state, user, key, accounts }) => {
    const account = makeUser(payload.name, payload.username, payload.password, payload.role);
    const index = await fingerprint(account.username);
    if (accounts[index]) throw new Error('Já existe uma conta com esse usuário.');
    accounts[index] = await wrapVaultKey(key, payload.password);
    state.users.push(account);
    audit(state, user, 'CREATE_USER', account.username, 'Conta criada.');
    return { user: toPublicUser(account) };
  }),

  updateUser: (token, id, changes) => mutate(token, ['admin'], async ({ state, user, key, accounts }) => {
    const account = state.users.find((entry) => entry.id === id);
    if (!account) throw new Error('Conta não encontrada.');
    if (changes.role && !roles.includes(changes.role)) throw new Error('Perfil de acesso inválido.');
    if ((changes.role && changes.role !== 'admin') || changes.active === false) protectLastAdmin(state, account);
    if (changes.name?.trim()) account.name = changes.name.trim().slice(0, 80);
    if (changes.role) account.role = changes.role;
    if (changes.active !== undefined) account.active = changes.active;
    if (changes.newPassword) {
      validatePassword(changes.newPassword);
      accounts[await fingerprint(account.username)] = await wrapVaultKey(key, changes.newPassword);
      account.version = crypto.randomUUID();
    }
    audit(state, user, 'UPDATE_USER', account.username, 'Conta atualizada.');
    return { user: toPublicUser(account) };
  }),

  deleteUser: (token, id) => mutate(token, ['admin'], async ({ state, user, accounts }) => {
    if (id === user.id) throw new Error('Você não pode excluir a conta em uso.');
    const index = state.users.findIndex((account) => account.id === id);
    if (index < 0) throw new Error('Conta não encontrada.');
    const account = state.users[index];
    protectLastAdmin(state, account);
    delete accounts[await fingerprint(account.username)];
    state.users.splice(index, 1);
    audit(state, user, 'DELETE_USER', account.username, 'Conta excluída.');
    return { deletedId: id };
  }),

  updateSettings: (token, changes) => mutate(token, ['admin'], ({ state, user }) => {
    const settings = state.settings;
    for (const flag of ['requirePhoto', 'validateCpfDigits', 'preventDuplicateCpf', 'maskCpfForViewer', 'autoBackupEnabled'] as const) {
      const value = changes[flag];
      if (typeof value === 'boolean') settings[flag] = value;
    }
    if (changes.platformName?.trim()) settings.platformName = changes.platformName.trim().slice(0, 80);
    if (changes.organizationName?.trim()) settings.organizationName = changes.organizationName.trim().slice(0, 80);
    if (changes.backupTime && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(changes.backupTime)) settings.backupTime = changes.backupTime;
    if (typeof changes.backupRetentionDays === 'number' && Number.isFinite(changes.backupRetentionDays)) {
      settings.backupRetentionDays = Math.max(3, Math.min(90, Math.round(changes.backupRetentionDays)));
    }
    audit(state, user, 'UPDATE_SETTINGS', settings.platformName, 'Configurações atualizadas.');
    return { settings };
  }),

  createBackup: (token) => mutate(token, ['admin'], async ({ state, user }) => {
    const backup = await makeBackup(state, user, 'manual');
    return { backup, settings: state.settings };
  }),

  restoreBackup: (token, id) => mutate(token, ['admin'], async ({ state, user }) => {
    const backup = state.backups.find(({ record }) => record.id === id);
    if (!backup) throw new Error('Backup não encontrado.');
    const saved = JSON.parse(backup.content) as Pick<Vault, 'people' | 'settings'>;
    await makeBackup(state, user, 'pre-restore');
    state.people = saved.people;
    state.settings = { ...saved.settings, lastBackupAt: state.settings.lastBackupAt, lastBackupStatus: state.settings.lastBackupStatus };
    audit(state, user, 'RESTORE_BACKUP', backup.record.filename, 'Backup restaurado.');
    return { restoredCount: state.people.length, settings: state.settings, backups: listBackups(state) };
  }),
};

function csvCell(value: string): string {
  const safe = /^[\s]*[=+\-@]/.test(value) || /^[\t\r\n]/.test(value) ? "'" + value : value;
  return '"' + safe.replace(/"/g, '""') + '"';
}

export async function browserDownload(url: string, fallbackFilename: string, token: string) {
  const { state } = await loadSession(token, ['admin']);
  if (url === '/api/admin/export-csv') {
    const rows = state.people.map((person) => [
      person.name, person.rg, person.cpf, person.phone ?? '', person.address, person.description, person.createdAt,
      person.updatedAt, person.createdByName, person.updatedByName,
    ].map(csvCell).join(';'));
    const columns = 'Nome;RG;CPF;Telefone;Endereço;Descrição;Criado em;Atualizado em;Criado por;Atualizado por';
    return { blob: new Blob(['\uFEFF', [columns, ...rows].join('\r\n')], { type: 'text/csv;charset=utf-8' }), filename: fallbackFilename };
  }
  const match = /^\/api\/admin\/backups\/([^/]+)\/download$/.exec(url);
  const backup = match && state.backups.find(({ record }) => record.id === decodeURIComponent(match[1]));
  if (!backup) throw new Error('Backup não encontrado.');
  return { blob: new Blob([backup.content], { type: 'application/json' }), filename: backup.record.filename };
}
