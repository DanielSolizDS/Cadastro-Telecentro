import type { AuditLogEntry, AuthUser, BackupRecord, PersonRecord, PlatformSettings } from '../src/types.ts';

interface StoredUser extends AuthUser {
  passwordHash: string;
  passwordSalt: string;
}

export interface DatabaseState {
  users: StoredUser[];
  people: PersonRecord[];
  settings: PlatformSettings;
  backups: BackupRecord[];
  auditLogs: AuditLogEntry[];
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

export function readState(parsed: Partial<DatabaseState> = {}): DatabaseState {
  const settings = { ...DEFAULT_SETTINGS, ...parsed.settings };
  if (settings.platformName === 'CadastreFlow') {
    settings.platformName = 'Cadastro Telecentro';
  }
  return {
    users: Array.isArray(parsed.users) ? parsed.users : [],
    people: Array.isArray(parsed.people) ? parsed.people : [],
    settings,
    backups: Array.isArray(parsed.backups) ? parsed.backups : [],
    auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
  };
}

export interface RegistryStorage {
  db: DatabaseState;
  save: () => void;
  writeBackup: (filename: string, content: string) => void;
  readBackup: (filename: string) => string | null | Promise<string | null>;
  removeBackup: (filename: string) => void;
}
