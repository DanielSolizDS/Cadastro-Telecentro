import { useCallback, useEffect, useReducer, useState } from 'react';
import {
  LogOut,
  Menu,
  Plus,
  Shield,
  Users,
  X,
} from 'lucide-react';
import logo from './assets/telecentro-logo.png';
import { api } from './api/client.ts';
import { AdminPanel } from './components/AdminPanel.tsx';
import { AuthScreen } from './components/AuthScreen.tsx';
import { PeopleRegistryView } from './components/PeopleRegistryView.tsx';
import { PersonDetailDrawer } from './components/PersonDetailDrawer.tsx';
import { PersonFormModal } from './components/PersonFormModal.tsx';
import type {
  AuthStatusResponse,
  AuthUser,
  PersonRecord,
  PlatformSettings,
} from './types.ts';
import { ROLE_LABELS } from './utils/formatters.ts';

type WorkspaceSection = 'registry' | 'admin';

const hostedPortal = import.meta.env.PAGES_BUILD && !import.meta.env.VITE_API_BASE_URL?.trim()
  ? import.meta.env.VITE_PORTAL_URL
  : undefined;
const defaultStatus = {
  needsSetup: false,
  platformName: 'Cadastro Telecentro',
  organizationName: 'Telecentro',
};

export default function App() {
  const [bootLoading, setBootLoading] = useState(true);
  const [authStatus, setAuthStatus] = useState<AuthStatusResponse | null>(null);
  const [bootError, setBootError] = useState<string | null>(null);

  // In-memory session state (never stored in localStorage/sessionStorage)
  const [token, setToken] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [settings, setSettings] = useState<PlatformSettings | null>(null);

  const [section, setSection] = useState<WorkspaceSection>('registry');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Registry state
  const [people, setPeople] = useState<PersonRecord[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [peopleLoading, setPeopleLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [registryVersion, refreshRegistry] = useReducer((version: number) => version + 1, 0);
  const [globalError, setGlobalError] = useState<string | null>(null);

  // Modals / Drawers
  const [formOpen, setFormOpen] = useState(false);
  const [editingPerson, setEditingPerson] = useState<PersonRecord | null>(null);
  const [viewingPerson, setViewingPerson] = useState<PersonRecord | null>(null);

  const loadAuthStatus = useCallback(async () => {
    setBootLoading(true);
    setBootError(null);
    try {
      const status = await api.getAuthStatus();
      setAuthStatus(status);
    } catch (err) {
      setBootError(
        err instanceof Error ? err.message : 'Não foi possível conectar ao servidor.'
      );
    } finally {
      setBootLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!hostedPortal) void loadAuthStatus();
  }, [loadAuthStatus]);

  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    const handle = setTimeout(async () => {
      setPeopleLoading(true);
      setGlobalError(null);
      try {
        const res = await api.listPeople(token, searchQuery, controller.signal);
        if (controller.signal.aborted) return;
        setPeople(res.people);
        setTotalCount(res.total);
      } catch (err) {
        if (!controller.signal.aborted) {
          setGlobalError(err instanceof Error ? err.message : 'Erro ao carregar cadastros.');
        }
      } finally {
        if (!controller.signal.aborted) setPeopleLoading(false);
      }
    }, 180);
    return () => {
      clearTimeout(handle);
      controller.abort();
    };
  }, [token, searchQuery, registryVersion]);

  const handleAuthenticated = (data: {
    token: string;
    user: AuthUser;
    settings: PlatformSettings;
  }) => {
    setToken(data.token);
    setCurrentUser(data.user);
    setSettings(data.settings);
    setSection('registry');
    setAuthStatus((prev) =>
      prev
        ? {
            ...prev,
            needsSetup: false,
            platformName: data.settings.platformName,
            organizationName: data.settings.organizationName,
          }
        : prev
    );
  };

  const handleLogout = () => {
    setToken(null);
    setCurrentUser(null);
    setPeople([]);
    setTotalCount(0);
    setSearchQuery('');
    setPeopleLoading(false);
    setGlobalError(null);
    setMobileMenuOpen(false);
    setViewingPerson(null);
    setEditingPerson(null);
    setFormOpen(false);
    setSection('registry');
    void loadAuthStatus();
  };

  const handleSavePerson = async (payload: {
    name: string;
    rg: string;
    cpf: string;
    address: string;
    description: string;
    photoDataUrl: string | null;
  }) => {
    if (!token) return;
    if (editingPerson) {
      const res = await api.updatePerson(token, editingPerson.id, payload);
      if (viewingPerson?.id === editingPerson.id) {
        setViewingPerson(res.person);
      }
    } else {
      await api.createPerson(token, payload);
    }
    refreshRegistry();
  };

  const handleDeletePerson = async (person: PersonRecord) => {
    if (!token) return;
    await api.deletePerson(token, person.id);
    if (viewingPerson?.id === person.id) {
      setViewingPerson(null);
    }
    refreshRegistry();
  };

  if (hostedPortal) {
    return (
      <AuthScreen
        status={defaultStatus}
        onAuthenticated={handleAuthenticated}
        portalUrl={hostedPortal}
      />
    );
  }

  if (bootLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="text-sm text-slate-500">Iniciando plataforma...</div>
      </div>
    );
  }

  if (bootError || !authStatus) {
    return (
      <AuthScreen
        status={defaultStatus}
        onAuthenticated={handleAuthenticated}
        connectionError={bootError || 'Servidor indisponível.'}
        onRetry={() => void loadAuthStatus()}
      />
    );
  }

  if (!token || !currentUser || !settings) {
    return <AuthScreen status={authStatus} onAuthenticated={handleAuthenticated} />;
  }

  const canCreateOrEdit = currentUser.role === 'admin' || currentUser.role === 'editor';
  const isAdmin = currentUser.role === 'admin';

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-slate-200">
      <div className="px-4 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
        <div className="flex items-center justify-center min-w-0 flex-1">
          <img
            src={logo}
            alt={settings.platformName || 'Cadastro Telecentro'}
            className="telecentro-logo w-full max-w-[180px]"
            referrerPolicy="no-referrer"
          />
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
          aria-label="Fechar menu"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 p-3 space-y-1">
        <button
          type="button"
          onClick={() => {
            setSection('registry');
            setMobileMenuOpen(false);
          }}
          className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
            section === 'registry'
              ? 'bg-blue-50 text-blue-800'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
          }`}
        >
          <Users className="w-4 h-4 shrink-0" />
          <span>Cadastros de Pessoas</span>
        </button>

        {isAdmin && (
          <button
            type="button"
            onClick={() => {
              setSection('admin');
              setMobileMenuOpen(false);
            }}
            className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
              section === 'admin'
                ? 'bg-blue-50 text-blue-800'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <Shield className="w-4 h-4 shrink-0" />
            <span>Painel Administrativo</span>
          </button>
        )}
      </nav>

      <div className="p-4 border-t border-slate-200 space-y-3">
        <div className="min-w-0">
          <div className="text-sm font-medium text-slate-900 truncate">{currentUser.name}</div>
          <div className="text-xs text-slate-500 truncate">
            {ROLE_LABELS[currentUser.role]} · {settings.organizationName}
          </div>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700 transition-colors cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          Sair da Conta
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-72 shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] h-full z-10">{sidebarContent}</aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-xs border-b border-slate-200 px-4 sm:px-8 py-3 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 hover:bg-slate-100"
              aria-label="Abrir menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <img
              src={logo}
              alt={settings.platformName || 'Cadastro Telecentro'}
              className="telecentro-logo lg:hidden w-[115px] sm:w-[145px] min-w-0"
              referrerPolicy="no-referrer"
            />
            <div className="hidden sm:block text-sm text-slate-500 truncate">
              <span>{settings.organizationName}</span>
              <span className="mx-2 text-slate-300">/</span>
              <span className="font-medium text-slate-900">
                {section === 'registry' ? 'Gestão de Pessoas' : 'Administração'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {canCreateOrEdit && (
              <button
                type="button"
                onClick={() => {
                  setEditingPerson(null);
                  setFormOpen(true);
                }}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span className="hidden sm:inline">Novo Cadastro</span><span className="sm:hidden">Novo</span>
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-8 max-w-[1400px] w-full mx-auto space-y-6">
          {globalError && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
            >
              {globalError}
            </div>
          )}

          {section === 'registry' ? (
            <PeopleRegistryView
              people={people}
              totalCount={totalCount}
              loading={peopleLoading}
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              role={currentUser.role}
              settings={settings}
              onCreateNew={() => {
                setEditingPerson(null);
                setFormOpen(true);
              }}
              onView={(person) => setViewingPerson(person)}
              onEdit={(person) => {
                setEditingPerson(person);
                setFormOpen(true);
              }}
              onDelete={handleDeletePerson}
            />
          ) : isAdmin ? (
            <AdminPanel
              token={token}
              currentUser={currentUser}
              onSettingsUpdated={(updated) => {
                setSettings(updated);
                setAuthStatus((prev) =>
                  prev
                    ? {
                        ...prev,
                        platformName: updated.platformName,
                        organizationName: updated.organizationName,
                      }
                    : prev
                );
              }}
              onDataRestored={refreshRegistry}
            />
          ) : null}
        </main>
      </div>

      <PersonFormModal
        open={formOpen}
        person={editingPerson}
        settings={settings}
        onClose={() => {
          setFormOpen(false);
          setEditingPerson(null);
        }}
        onSave={handleSavePerson}
      />

      <PersonDetailDrawer
        person={viewingPerson}
        role={currentUser.role}
        onClose={() => setViewingPerson(null)}
        onEdit={(person) => {
          setViewingPerson(null);
          setEditingPerson(person);
          setFormOpen(true);
        }}
        onDelete={async (person) => {
          await handleDeletePerson(person);
        }}
      />
    </div>
  );
}
