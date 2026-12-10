import { useMemo, useState } from 'react';
import {
  Camera,
  Edit3,
  Eye,
  LayoutGrid,
  List,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { PersonRecord, PlatformSettings, UserRole } from '../types.ts';
import { formatDateTimeBR, getInitials } from '../utils/formatters.ts';

interface PeopleRegistryViewProps {
  people: PersonRecord[];
  totalCount: number;
  loading: boolean;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  role: UserRole;
  settings: PlatformSettings;
  onCreateNew: () => void;
  onView: (person: PersonRecord) => void;
  onEdit: (person: PersonRecord) => void;
  onDelete: (person: PersonRecord) => Promise<void>;
}

type PhotoFilter = 'all' | 'with-photo' | 'without-photo';
type ViewMode = 'table' | 'grid';

export function PeopleRegistryView({
  people,
  totalCount,
  loading,
  searchQuery,
  onSearchChange,
  role,
  settings,
  onCreateNew,
  onView,
  onEdit,
  onDelete,
}: PeopleRegistryViewProps) {
  const [photoFilter, setPhotoFilter] = useState<PhotoFilter>('all');
  const [viewMode, setViewMode] = useState<ViewMode>(() =>
    window.matchMedia('(max-width: 639px)').matches ? 'grid' : 'table'
  );
  const [confirmDeletePerson, setConfirmDeletePerson] = useState<PersonRecord | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const canEdit = role === 'admin' || role === 'editor';
  const canDelete = role === 'admin';

  const filteredPeople = useMemo(() => {
    if (photoFilter === 'with-photo') {
      return people.filter((p) => Boolean(p.photoDataUrl));
    }
    if (photoFilter === 'without-photo') {
      return people.filter((p) => !p.photoDataUrl);
    }
    return people;
  }, [people, photoFilter]);

  const withPhotoCount = useMemo(
    () => people.filter((p) => Boolean(p.photoDataUrl)).length,
    [people]
  );

  const updatedTodayCount = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    return people.filter((p) => p.updatedAt.slice(0, 10) === today).length;
  }, [people]);

  const handleConfirmDelete = async () => {
    if (!confirmDeletePerson) return;
    setDeleteError(null);
    setDeleting(true);
    try {
      await onDelete(confirmDeletePerson);
      setConfirmDeletePerson(null);
    } catch (error) {
      setDeleteError(error instanceof Error ? error.message : 'Não foi possível excluir o cadastro.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Summary KPIs */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Total de Cadastros</div>
          <div className="mt-1.5 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {totalCount}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Com Foto</div>
          <div className="mt-1.5 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {withPhotoCount}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Atualizados Hoje</div>
          <div className="mt-1.5 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {updatedTodayCount}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Backup Diário</div>
          <div className="mt-1.5 text-sm font-medium text-slate-900 tabular-nums">
            {settings.autoBackupEnabled ? 'Ativo' : 'Pausado'}
          </div>
          <div className="mt-0.5 text-xs text-slate-500 tabular-nums">
            Último: {formatDateTimeBR(settings.lastBackupAt)}
          </div>
        </div>
      </div>

      {/* Fast Search & Controls */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        <div className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Busca rápida por nome, CPF, RG, telefone ou endereço..."
            aria-label="Busca rápida de pessoas"
            className="w-full rounded-lg border border-slate-300 bg-slate-50/50 pl-10 pr-9 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 rounded-md cursor-pointer"
              aria-label="Limpar busca"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between md:justify-end gap-2.5">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setPhotoFilter('all')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                photoFilter === 'all'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Todos
            </button>
            <button
              type="button"
              onClick={() => setPhotoFilter('with-photo')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                photoFilter === 'with-photo'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Com Foto
            </button>
            <button
              type="button"
              onClick={() => setPhotoFilter('without-photo')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                photoFilter === 'without-photo'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Sem Foto
            </button>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              aria-label="Visualização em lista"
              className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                viewMode === 'table'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <List className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              aria-label="Visualização em cartões"
              className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                viewMode === 'grid'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <LayoutGrid className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Loading / Empty / Results */}
      {loading && people.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
          <div className="h-10 bg-slate-100 rounded-lg animate-pulse" />
          <div className="h-10 bg-slate-100 rounded-lg animate-pulse" />
          <div className="h-10 bg-slate-100 rounded-lg animate-pulse" />
        </div>
      ) : filteredPeople.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
          <Camera className="w-9 h-9 text-slate-400 mx-auto" />
          <h3 className="text-base font-semibold text-slate-900">
            {searchQuery || photoFilter !== 'all'
              ? 'Nenhum cadastro encontrado'
              : 'Nenhuma pessoa cadastrada ainda'}
          </h3>
          <p className="text-sm text-slate-500 max-w-md mx-auto">
            {searchQuery || photoFilter !== 'all'
              ? 'Tente buscar por outro nome, CPF, RG ou limpe os filtros.'
              : 'Comece cadastrando a primeira pessoa pelo nome e complete os demais dados quando disponíveis.'}
          </p>
          {canEdit && !searchQuery && photoFilter === 'all' && (
            <div className="pt-2">
              <button
                type="button"
                onClick={onCreateNew}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Cadastrar Primeira Pessoa
              </button>
            </div>
          )}
        </div>
      ) : viewMode === 'table' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Pessoa</th>
                  <th className="py-3 px-4">CPF</th>
                  <th className="py-3 px-4">RG</th>
                  <th className="py-3 px-4">Telefone</th>
                  <th className="py-3 px-4 hidden lg:table-cell">Endereço</th>
                  <th className="py-3 px-4 hidden xl:table-cell">Descrição</th>
                  <th className="py-3 px-4 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filteredPeople.map((person) => (
                  <tr
                    key={person.id}
                    onClick={() => onView(person)}
                    className="hover:bg-slate-50/80 transition-colors cursor-pointer"
                  >
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-3 min-w-[200px]">
                        <div className="w-10 h-10 rounded-lg bg-slate-100 border border-slate-200 overflow-hidden flex items-center justify-center shrink-0">
                          {person.photoDataUrl ? (
                            <img
                              src={person.photoDataUrl}
                              alt={`Foto de ${person.name}`}
                              className="w-full h-full object-cover"
                              referrerPolicy="no-referrer"
                            />
                          ) : (
                            <span className="text-xs font-semibold text-slate-500">
                              {getInitials(person.name)}
                            </span>
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="font-medium text-slate-900 truncate max-w-[220px]">
                            {person.name}
                          </div>
                          <div className="text-xs text-slate-500 lg:hidden truncate max-w-[220px]">
                            {person.address || '—'}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono text-xs tabular-nums text-slate-700 whitespace-nowrap">
                      {person.cpf || '—'}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs tabular-nums text-slate-700 whitespace-nowrap">
                      {person.rg || '—'}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-700 whitespace-nowrap">{person.phone || '—'}</td>
                    <td className="py-3 px-4 hidden lg:table-cell text-slate-600 max-w-[260px] truncate">
                      {person.address || '—'}
                    </td>
                    <td className="py-3 px-4 hidden xl:table-cell text-slate-500 max-w-[240px] truncate">
                      {person.description || '—'}
                    </td>
                    <td
                      className="py-3 px-4 text-right whitespace-nowrap"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onView(person)}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
                          aria-label={`Ver ficha de ${person.name}`}
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => onEdit(person)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-blue-700 hover:bg-blue-50 transition-colors cursor-pointer"
                            aria-label={`Editar ${person.name}`}
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => setConfirmDeletePerson(person)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-red-700 hover:bg-red-50 transition-colors cursor-pointer"
                            aria-label={`Excluir ${person.name}`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredPeople.map((person) => (
            <div
              key={person.id}
              onClick={() => onView(person)}
              className="bg-white border border-slate-200 rounded-xl p-5 hover:border-slate-300 transition-colors cursor-pointer flex flex-col justify-between gap-4"
            >
              <div className="flex items-start gap-3.5">
                <div className="w-16 h-16 rounded-xl bg-slate-100 border border-slate-200 overflow-hidden flex items-center justify-center shrink-0">
                  {person.photoDataUrl ? (
                    <img
                      src={person.photoDataUrl}
                      alt={`Foto de ${person.name}`}
                      className="w-full h-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <span className="text-base font-semibold text-slate-500">
                      {getInitials(person.name)}
                    </span>
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <h3 className="font-semibold text-slate-900 truncate">{person.name}</h3>
                  <div className="mt-1 text-xs font-mono tabular-nums text-slate-600">
                    CPF {person.cpf || '—'} · RG {person.rg || '—'}
                  </div>
                  <p className="mt-1 text-xs text-slate-600">Telefone: {person.phone || '—'}</p>
                  <p className="mt-1.5 text-xs text-slate-500 line-clamp-2">{person.address || '—'}</p>
                </div>
              </div>

              {person.description && (
                <p className="text-xs text-slate-600 line-clamp-2 pt-3 border-t border-slate-100">
                  {person.description}
                </p>
              )}

              <div
                className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 text-xs text-slate-400"
                onClick={(e) => e.stopPropagation()}
              >
                <span className="tabular-nums">{formatDateTimeBR(person.updatedAt)}</span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onView(person)}
                    className="px-2.5 py-1 rounded-md text-slate-700 hover:bg-slate-100 font-medium cursor-pointer"
                  >
                    Ver ficha
                  </button>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => onEdit(person)}
                      className="px-2.5 py-1 rounded-md text-slate-700 hover:bg-slate-100 font-medium cursor-pointer"
                    >
                      Editar
                    </button>
                  )}
                  {canDelete && (
                    <button
                      type="button"
                      onClick={() => setConfirmDeletePerson(person)}
                      className="px-2.5 py-1 rounded-md text-red-600 hover:bg-red-50 font-medium cursor-pointer"
                    >
                      Excluir
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {confirmDeletePerson && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm bg-white border border-slate-200 rounded-xl p-6 shadow-xl space-y-4">
            <h3 className="text-base font-semibold text-slate-900">Excluir Cadastro</h3>
            <p className="text-sm text-slate-600">
              Tem certeza que deseja excluir permanentemente o cadastro de{' '}
              <span className="font-semibold text-slate-900">{confirmDeletePerson.name}</span>?
            </p>
            {deleteError && <p role="alert" className="text-sm text-red-700">{deleteError}</p>}
            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => {
                  setConfirmDeletePerson(null);
                  setDeleteError(null);
                }}
                className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-sm font-medium cursor-pointer"
              >
                {deleting ? 'Excluindo...' : 'Excluir Cadastro'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
