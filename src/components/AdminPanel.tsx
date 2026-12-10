import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  DatabaseBackup,
  Download,
  FileSpreadsheet,
  History,
  KeyRound,
  RotateCcw,
  Save,
  Settings2,
  Shield,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { api, browserMode, downloadProtectedFile } from '../api/client.ts';
import type {
  AuditLogEntry,
  AuthUser,
  BackupRecord,
  PlatformSettings,
  UserRole,
} from '../types.ts';
import {
  formatBytes,
  formatDateTimeBR,
  ROLE_DESCRIPTIONS,
  ROLE_LABELS,
} from '../utils/formatters.ts';

interface AdminPanelProps {
  token: string;
  currentUser: AuthUser;
  onSettingsUpdated: (settings: PlatformSettings) => void;
  onDataRestored: () => void;
}

type AdminTab = 'users' | 'settings' | 'backups' | 'audit';

export function AdminPanel({
  token,
  currentUser,
  onSettingsUpdated,
  onDataRestored,
}: AdminPanelProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>('users');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [users, setUsers] = useState<AuthUser[]>([]);
  const [settings, setSettings] = useState<PlatformSettings | null>(null);
  const [backups, setBackups] = useState<BackupRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);

  // New user form
  const [newName, setNewName] = useState('');
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('editor');
  const [creatingUser, setCreatingUser] = useState(false);

  // Password reset inline modal
  const [resetTarget, setResetTarget] = useState<AuthUser | null>(null);
  const [resetPasswordValue, setResetPasswordValue] = useState('');

  // Confirmations
  const [confirmRestoreId, setConfirmRestoreId] = useState<string | null>(null);
  const [confirmDeleteUserId, setConfirmDeleteUserId] = useState<string | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);
  const [runningBackup, setRunningBackup] = useState(false);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getAdminOverview(token);
      setUsers(data.users);
      setSettings(data.settings);
      setBackups(data.backups);
      setAuditLogs(data.auditLogs);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar painel administrativo.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const showNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => {
      setNotice((prev) => (prev === msg ? null : prev));
    }, 4500);
  };

  const handleCreateUser = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setCreatingUser(true);
    try {
      await api.createUser(token, {
        name: newName,
        username: newUsername,
        password: newPassword,
        role: newRole,
      });
      setNewName('');
      setNewUsername('');
      setNewPassword('');
      setNewRole('editor');
      showNotice('Usuário criado com sucesso.');
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao criar usuário.');
    } finally {
      setCreatingUser(false);
    }
  };

  const handleChangeRole = async (user: AuthUser, role: UserRole) => {
    setError(null);
    try {
      await api.updateUser(token, user.id, { role });
      showNotice(`Nível de acesso de ${user.name} alterado para ${ROLE_LABELS[role]}.`);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao atualizar nível de acesso.');
    }
  };

  const handleToggleActive = async (user: AuthUser) => {
    setError(null);
    try {
      await api.updateUser(token, user.id, { active: !user.active });
      showNotice(
        !user.active ? `Usuário ${user.name} reativado.` : `Usuário ${user.name} desativado.`
      );
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao alterar status do usuário.');
    }
  };

  const handleResetPassword = async (e: FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    setError(null);
    try {
      await api.updateUser(token, resetTarget.id, { newPassword: resetPasswordValue });
      showNotice(`Senha de ${resetTarget.name} redefinida.`);
      setResetTarget(null);
      setResetPasswordValue('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao redefinir senha.');
    }
  };

  const handleDeleteUser = async (id: string) => {
    setError(null);
    try {
      await api.deleteUser(token, id);
      setConfirmDeleteUserId(null);
      showNotice('Usuário removido.');
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao excluir usuário.');
    }
  };

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setError(null);
    setSavingSettings(true);
    try {
      const result = await api.updateSettings(token, settings);
      setSettings(result.settings);
      onSettingsUpdated(result.settings);
      showNotice('Configurações da plataforma salvas com sucesso.');
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar configurações.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleManualBackup = async () => {
    setError(null);
    setRunningBackup(true);
    try {
      const result = await api.createBackup(token);
      setSettings(result.settings);
      onSettingsUpdated(result.settings);
      showNotice(`Backup criado com ${result.backup.recordCount} cadastros.`);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao gerar backup.');
    } finally {
      setRunningBackup(false);
    }
  };

  const handleRestoreBackup = async (id: string) => {
    setError(null);
    try {
      const result = await api.restoreBackup(token, id);
      setConfirmRestoreId(null);
      onSettingsUpdated(result.settings);
      onDataRestored();
      showNotice(
        `Base restaurada com ${result.restoredCount} cadastros (cópia de segurança gerada antes).`
      );
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao restaurar backup.');
    }
  };

  const handleDownloadBackup = async (backup: BackupRecord) => {
    setError(null);
    try {
      await downloadProtectedFile(
        `/api/admin/backups/${encodeURIComponent(backup.id)}/download`,
        backup.filename,
        token
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao baixar backup.');
    }
  };

  const handleExportCsv = async () => {
    setError(null);
    try {
      await downloadProtectedFile(
        '/api/admin/export-csv',
        `cadastros-${new Date().toISOString().slice(0, 10)}.csv`,
        token
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao exportar CSV.');
    }
  };

  if (loading && !settings) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-sm text-slate-500">
        Carregando painel administrativo...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
            Painel Administrativo
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Gerencie níveis de acesso, regras de cadastro, configurações e backups diários.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto max-w-full">
          <button
            type="button"
            onClick={() => setActiveTab('users')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
              activeTab === 'users'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            Usuários e Acessos
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('settings')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
              activeTab === 'settings'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Settings2 className="w-3.5 h-3.5" />
            Plataforma
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('backups')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
              activeTab === 'backups'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <DatabaseBackup className="w-3.5 h-3.5" />
            Backups
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('audit')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
              activeTab === 'audit'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            Auditoria
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          {error}
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {activeTab === 'users' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-blue-700" />
              <h2 className="text-base font-semibold text-slate-900">Novo Usuário</h2>
            </div>

            <form onSubmit={handleCreateUser} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Nome Completo
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Nome do colaborador"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Usuário de Login
                </label>
                <input
                  type="text"
                  required
                  minLength={3}
                  value={newUsername}
                  onChange={(e) => setNewUsername(e.target.value)}
                  placeholder="Ex.: recepcao01"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Senha Inicial
                </label>
                <input
                  type="password"
                  required
                  minLength={browserMode ? 12 : 6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder={browserMode ? "Mínimo 12 caracteres" : "Mínimo 6 caracteres"}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Nível de Acesso
                </label>
                <select
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as UserRole)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value="editor">Operador (Cadastrar e Editar)</option>
                  <option value="viewer">Consulta (Somente Leitura)</option>
                  <option value="admin">Administrador (Acesso Total)</option>
                </select>
                <p className="mt-1.5 text-xs text-slate-500 leading-relaxed">
                  {ROLE_DESCRIPTIONS[newRole]}
                </p>
              </div>

              <button
                type="submit"
                disabled={creatingUser}
                className="w-full rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-medium py-2.5 px-4 transition-colors cursor-pointer"
              >
                {creatingUser ? 'Criando...' : 'Criar Conta'}
              </button>
            </form>
          </div>

          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Shield className="w-4 h-4 text-blue-700" />
                <h2 className="text-base font-semibold text-slate-900">
                  Contas e Permissões ({users.length})
                </h2>
              </div>
            </div>

            <div className="divide-y divide-slate-200">
              {users.map((u) => {
                const isSelf = u.id === currentUser.id;
                return (
                  <div
                    key={u.id}
                    className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-medium text-sm text-slate-900">{u.name}</span>
                        {isSelf && (
                          <span className="text-xs text-blue-700 font-medium">· Você</span>
                        )}
                        {!u.active && (
                          <span className="text-xs text-red-700 font-medium">· Desativado</span>
                        )}
                      </div>
                      <div className="mt-1 text-xs text-slate-500 flex items-center gap-2 flex-wrap tabular-nums">
                        <span className="font-mono">{u.username}</span>
                        <span aria-hidden="true">·</span>
                        <span>Último acesso: {formatDateTimeBR(u.lastLoginAt)}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap shrink-0">
                      <select
                        value={u.role}
                        aria-label={`Nível de acesso de ${u.name}`}
                        onChange={(e) => handleChangeRole(u, e.target.value as UserRole)}
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-600"
                      >
                        <option value="admin">Administrador</option>
                        <option value="editor">Operador</option>
                        <option value="viewer">Consulta</option>
                      </select>

                      <button
                        type="button"
                        onClick={() => {
                          setResetTarget(u);
                          setResetPasswordValue('');
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 transition-colors cursor-pointer"
                        title="Redefinir senha"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        Senha
                      </button>

                      {!isSelf && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleToggleActive(u)}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 transition-colors cursor-pointer"
                          >
                            {u.active ? 'Desativar' : 'Ativar'}
                          </button>

                          {confirmDeleteUserId === u.id ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleDeleteUser(u.id)}
                                className="px-2.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-medium cursor-pointer"
                              >
                                Confirmar
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteUserId(null)}
                                className="px-2 py-1.5 rounded-lg text-xs text-slate-600 hover:bg-slate-100 cursor-pointer"
                              >
                                Cancelar
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteUserId(u.id)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                              aria-label={`Excluir ${u.name}`}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'settings' && settings && (
        <form
          onSubmit={handleSaveSettings}
          className="bg-white border border-slate-200 rounded-xl p-6 space-y-6 max-w-3xl"
        >
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Identidade e Regras da Plataforma
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Personalize o nome do sistema, validações de documentos e agendamento de backup.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">
                Nome da Plataforma
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={50}
                value={settings.platformName}
                onChange={(e) =>
                  setSettings({ ...settings, platformName: e.target.value })
                }
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">
                Nome da Organização / Unidade
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={80}
                value={settings.organizationName}
                onChange={(e) =>
                  setSettings({ ...settings, organizationName: e.target.value })
                }
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">Políticas de Cadastro</h3>

            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.requirePhoto}
                onChange={(e) =>
                  setSettings({ ...settings, requirePhoto: e.target.checked })
                }
                className="mt-1 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
              />
              <div>
                <div className="text-sm font-medium text-slate-800">
                  Exigir foto obrigatória em todos os cadastros
                </div>
                <div className="text-xs text-slate-500">
                  Impede salvar uma pessoa sem foto capturada ou enviada.
                </div>
              </div>
            </label>

            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.validateCpfDigits}
                onChange={(e) =>
                  setSettings({ ...settings, validateCpfDigits: e.target.checked })
                }
                className="mt-1 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
              />
              <div>
                <div className="text-sm font-medium text-slate-800">
                  Validar dígitos verificadores do CPF
                </div>
                <div className="text-xs text-slate-500">
                  Garante que apenas CPFs matematicamente válidos sejam aceitos.
                </div>
              </div>
            </label>

            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.preventDuplicateCpf}
                onChange={(e) =>
                  setSettings({ ...settings, preventDuplicateCpf: e.target.checked })
                }
                className="mt-1 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
              />
              <div>
                <div className="text-sm font-medium text-slate-800">
                  Bloquear CPF duplicado
                </div>
                <div className="text-xs text-slate-500">
                  Evita registros duplicados para a mesma pessoa no banco de dados.
                </div>
              </div>
            </label>

            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.maskCpfForViewer}
                onChange={(e) =>
                  setSettings({ ...settings, maskCpfForViewer: e.target.checked })
                }
                className="mt-1 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
              />
              <div>
                <div className="text-sm font-medium text-slate-800">
                  Ocultar parcialmente CPF para usuários de nível Consulta
                </div>
                <div className="text-xs text-slate-500">
                  Exibe ***.456.789-** para usuários somente leitura (Administradores e Operadores sempre veem completo).
                </div>
              </div>
            </label>
          </div>

          <div className="pt-4 border-t border-slate-200 space-y-4">
            <h3 className="text-sm font-semibold text-slate-900">
              Agendamento de Backup Automático Diário
            </h3>

            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.autoBackupEnabled}
                onChange={(e) =>
                  setSettings({ ...settings, autoBackupEnabled: e.target.checked })
                }
                className="mt-1 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
              />
              <div>
                <div className="text-sm font-medium text-slate-800">
                  Ativar backup automático diário na nuvem do servidor
                </div>
                <div className="text-xs text-slate-500">
                  Gera uma cópia íntegra diária automaticamente no armazenamento persistente.
                </div>
              </div>
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  Horário Preferencial
                </label>
                <input
                  type="time"
                  value={settings.backupTime}
                  onChange={(e) =>
                    setSettings({ ...settings, backupTime: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  Retenção de Backups (arquivos)
                </label>
                <input
                  type="number"
                  min={3}
                  max={90}
                  value={settings.backupRetentionDays}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      backupRetentionDays: Number(e.target.value) || 30,
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 flex justify-end">
            <button
              type="submit"
              disabled={savingSettings}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-medium transition-colors cursor-pointer"
            >
              <Save className="w-4 h-4" />
              {savingSettings ? 'Salvando...' : 'Salvar Configurações'}
            </button>
          </div>
        </form>
      )}

      {activeTab === 'backups' && settings && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <div className="text-sm font-semibold text-slate-900">
                Backup Diário Automático:{' '}
                <span
                  className={
                    settings.autoBackupEnabled ? 'text-emerald-700' : 'text-amber-700'
                  }
                >
                  {settings.autoBackupEnabled ? 'Ativado' : 'Pausado'}
                </span>
              </div>
              <div className="mt-1 text-xs text-slate-500 flex flex-wrap items-center gap-2 tabular-nums">
                <span>Último backup: {formatDateTimeBR(settings.lastBackupAt)}</span>
                <span aria-hidden="true">·</span>
                <span>Agendado às {settings.backupTime}</span>
                <span aria-hidden="true">·</span>
                <span>Retenção de {settings.backupRetentionDays} cópias</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
              >
                <FileSpreadsheet className="w-4 h-4" />
                Exportar CSV
              </button>
              <button
                type="button"
                disabled={runningBackup}
                onClick={handleManualBackup}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
              >
                <DatabaseBackup className="w-4 h-4" />
                {runningBackup ? 'Gerando Backup...' : 'Fazer Backup Agora'}
              </button>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200">
              <h2 className="text-base font-semibold text-slate-900">
                Pontos de Restauração ({backups.length})
              </h2>
            </div>

            {backups.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                Nenhum backup registrado ainda. Clique em &ldquo;Fazer Backup Agora&rdquo; para criar o primeiro ponto de restauração.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                      <th className="py-3 px-4">Data e Hora</th>
                      <th className="py-3 px-4">Origem</th>
                      <th className="py-3 px-4 text-right">Cadastros</th>
                      <th className="py-3 px-4 text-right">Tamanho</th>
                      <th className="py-3 px-4">Integridade</th>
                      <th className="py-3 px-4 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-sm">
                    {backups.map((b) => (
                      <tr key={b.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 font-mono text-xs tabular-nums text-slate-900 whitespace-nowrap">
                          {formatDateTimeBR(b.createdAt)}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-700">
                          {b.type === 'automatic'
                            ? 'Automático Diário'
                            : b.type === 'pre-restore'
                              ? 'Segurança Pré-Restauração'
                              : `Manual (${b.createdBy})`}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900">
                          {b.recordCount}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600 text-xs">
                          {formatBytes(b.sizeBytes)}
                        </td>
                        <td className="py-3 px-4 font-mono text-xs text-slate-500">
                          {b.checksum}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleDownloadBackup(b)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 cursor-pointer"
                            >
                              <Download className="w-3.5 h-3.5" />
                              JSON
                            </button>

                            {confirmRestoreId === b.id ? (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleRestoreBackup(b.id)}
                                  className="px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-medium cursor-pointer"
                                >
                                  Confirmar Restauração
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmRestoreId(null)}
                                  className="px-2 py-1.5 rounded-lg text-xs text-slate-600 hover:bg-slate-100 cursor-pointer"
                                >
                                  Cancelar
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmRestoreId(b.id)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-amber-50 hover:border-amber-300 text-xs font-medium text-slate-700 cursor-pointer"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                Restaurar
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'audit' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h2 className="text-base font-semibold text-slate-900">
              Histórico de Auditoria
            </h2>
          </div>

          {auditLogs.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              Nenhuma atividade registrada ainda.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                    <th className="py-3 px-4">Data / Hora</th>
                    <th className="py-3 px-4">Responsável</th>
                    <th className="py-3 px-4">Ação</th>
                    <th className="py-3 px-4">Alvo</th>
                    <th className="py-3 px-4">Detalhes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-xs">
                  {auditLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {formatDateTimeBR(log.timestamp)}
                      </td>
                      <td className="py-3 px-4 text-slate-900 font-medium whitespace-nowrap">
                        {log.actorName}{' '}
                        <span className="text-slate-400 font-normal">
                          · {ROLE_LABELS[log.actorRole]}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-700 whitespace-nowrap">
                        {log.action}
                      </td>
                      <td className="py-3 px-4 text-slate-800">{log.target}</td>
                      <td className="py-3 px-4 text-slate-500">{log.details}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {resetTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleResetPassword}
            className="w-full max-w-sm bg-white border border-slate-200 rounded-xl p-6 shadow-xl space-y-4"
          >
            <h3 className="text-base font-semibold text-slate-900">
              Redefinir senha de {resetTarget.name}
            </h3>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Nova Senha
              </label>
              <input
                type="password"
                required
                minLength={browserMode ? 12 : 6}
                value={resetPasswordValue}
                onChange={(e) => setResetPasswordValue(e.target.value)}
                placeholder={browserMode ? "Mínimo 12 caracteres" : "Mínimo 6 caracteres"}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="px-3.5 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-medium cursor-pointer"
              >
                Salvar Nova Senha
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
