export type UserRole = 'admin' | 'editor' | 'viewer';

export interface AuthUser {
  id: string;
  name: string;
  username: string;
  role: UserRole;
  active: boolean;
  createdAt: string;
  lastLoginAt: string | null;
}

export interface PersonRecord {
  id: string;
  name: string;
  rg: string;
  cpf: string;
  cpfDigits: string;
  phone?: string;
  address: string;
  description: string;
  photoDataUrl: string | null;
  createdAt: string;
  updatedAt: string;
  createdByName: string;
  updatedByName: string;
}

export interface PlatformSettings {
  platformName: string;
  organizationName: string;
  requirePhoto: boolean;
  validateCpfDigits: boolean;
  preventDuplicateCpf: boolean;
  maskCpfForViewer: boolean;
  autoBackupEnabled: boolean;
  backupTime: string;
  backupRetentionDays: number;
  lastBackupAt: string | null;
  lastBackupStatus: 'success' | 'pending' | 'never';
}

export interface BackupRecord {
  id: string;
  filename: string;
  createdAt: string;
  type: 'automatic' | 'manual' | 'pre-restore';
  recordCount: number;
  sizeBytes: number;
  checksum: string;
  createdBy: string;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actorName: string;
  actorUsername: string;
  actorRole: UserRole;
  action:
    | 'LOGIN'
    | 'SETUP_ADMIN'
    | 'CREATE_PERSON'
    | 'UPDATE_PERSON'
    | 'DELETE_PERSON'
    | 'CREATE_USER'
    | 'UPDATE_USER'
    | 'DELETE_USER'
    | 'UPDATE_SETTINGS'
    | 'CREATE_BACKUP'
    | 'RESTORE_BACKUP';
  target: string;
  details: string;
}

export interface AuthStatusResponse {
  needsSetup: boolean;
  platformName: string;
  organizationName: string;
}
