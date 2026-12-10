import { useState, type FormEvent } from 'react';
import { Eye, EyeOff, Lock, ShieldCheck } from 'lucide-react';
import logo from '../assets/telecentro-logo.png';
import { api } from '../api/client.ts';
import type { AuthStatusResponse, AuthUser, PlatformSettings } from '../types.ts';

interface AuthScreenProps {
  connectionError?: string;
  onRetry?: () => void;
  portalUrl?: string;
  status: AuthStatusResponse;
  onAuthenticated: (data: {
    token: string;
    user: AuthUser;
    settings: PlatformSettings;
  }) => void;
}

export function AuthScreen({ status, onAuthenticated, connectionError, onRetry, portalUrl }: AuthScreenProps) {
  const [name, setName] = useState('');
  const [organizationName, setOrganizationName] = useState(
    status.organizationName || 'Telecentro'
  );
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (connectionError) return;
    setError(null);
    setLoading(true);
    try {
      if (status.needsSetup) {
        const result = await api.setupAdmin({
          name,
          username,
          password,
          organizationName,
        });
        onAuthenticated(result);
      } else {
        const result = await api.login({ username, password });
        onAuthenticated(result);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao autenticar.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center py-10 px-4 sm:px-6 lg:px-8">
      <div className="mx-auto w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
        <div className="lg:col-span-5 bg-slate-900 text-white p-7 sm:p-9 flex flex-col justify-between gap-8">
          <div>
            <div className="flex items-center justify-center bg-white rounded-2xl px-4 py-8 sm:py-10 w-full shadow-sm">
              <img
                src={logo}
                alt={status.platformName || 'Cadastro Telecentro'}
                className="telecentro-logo w-full max-w-[230px]"
                referrerPolicy="no-referrer"
              />
            </div>

            <h1 className="mt-8 text-2xl font-semibold tracking-tight leading-snug text-balance">
              {status.needsSetup
                ? 'Configure seu acesso de Administrador'
                : 'Acesso seguro à central de cadastros'}
            </h1>
            <p className="mt-3 text-sm text-slate-300 leading-relaxed">
              {status.needsSetup
                ? 'Crie a conta principal para começar a cadastrar pessoas, capturar fotos pela câmera e gerenciar permissões da equipe.'
                : 'Entre com suas credenciais para consultar registros, cadastrar pessoas ou administrar a plataforma.'}
            </p>
          </div>

          <div className="space-y-4 pt-6 border-t border-slate-800 text-xs text-slate-300">
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
              <span>Controle por níveis: Administrador, Operador e Consulta.</span>
            </div>
            <div className="flex items-start gap-2.5">
              <Lock className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
              <span>Banco de dados persistente com backup automático diário.</span>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 p-5 sm:p-10">
          <div className="mb-6">
            <h2 className="text-xl font-semibold text-slate-900">
              {status.needsSetup ? 'Primeiro Acesso' : 'Entrar na Plataforma'}
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              {status.needsSetup
                ? 'Esta etapa aparece apenas na primeira inicialização.'
                : `Organização: ${status.organizationName}`}
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
            >
              {error}
            </div>
          )}

          {connectionError && (
            <div role="alert" className="mb-5 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
              <p>{connectionError}</p>
              <button type="button" onClick={onRetry} className="mt-2 underline font-medium cursor-pointer">
                Tentar novamente
              </button>
            </div>
          )}
          {portalUrl ? (
            <div className="space-y-4">
              <p className="text-sm text-slate-600">
                Abra o portal privado para entrar ou configurar o primeiro acesso.
              </p>
              <a
                href={portalUrl}
                className="flex w-full items-center justify-center rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-800"
              >
                Abrir Cadastro Telecentro
              </a>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <fieldset disabled={Boolean(connectionError)} className="space-y-4 min-w-0">
              {status.needsSetup && (
                <>
                  <div>
                    <label
                      htmlFor="setup-org"
                      className="block text-sm font-medium text-slate-700 mb-1.5"
                    >
                      Nome da Organização / Unidade
                    </label>
                    <input
                      id="setup-org"
                      type="text"
                      required
                      minLength={2}
                      maxLength={80}
                      value={organizationName}
                      onChange={(e) => setOrganizationName(e.target.value)}
                      placeholder="Ex.: Portaria Central, Recepção, Empresa"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="setup-name"
                      className="block text-sm font-medium text-slate-700 mb-1.5"
                    >
                      Seu Nome Completo
                    </label>
                    <input
                      id="setup-name"
                      type="text"
                      required
                      minLength={2}
                      maxLength={80}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Ex.: Carlos Eduardo Silva"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                    />
                  </div>
                </>
              )}

              <div>
                <label
                  htmlFor="auth-username"
                  className="block text-sm font-medium text-slate-700 mb-1.5"
                >
                  Usuário ou E-mail
                </label>
                <input
                  id="auth-username"
                  type="text"
                  required
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder={status.needsSetup ? 'Ex.: admin ou seu@email.com' : 'Digite seu usuário'}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                />
              </div>

              <div>
                <label
                  htmlFor="auth-password"
                  className="block text-sm font-medium text-slate-700 mb-1.5"
                >
                  Senha
                </label>
                <div className="relative">
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    autoComplete={status.needsSetup ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Mínimo 6 caracteres"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 pr-11 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-700 rounded-md"
                    aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading || Boolean(connectionError)}
                className="mt-2 w-full rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white font-medium text-sm py-2.5 px-4 transition-colors cursor-pointer"
              >
                {loading
                  ? 'Processando...'
                  : status.needsSetup
                    ? 'Criar Administrador e Entrar'
                    : 'Entrar no Sistema'}
              </button>
            </fieldset>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
