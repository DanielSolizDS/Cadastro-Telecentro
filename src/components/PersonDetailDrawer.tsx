import { useState } from 'react';
import { Edit3, MapPin, Trash2, User, X } from 'lucide-react';
import type { PersonRecord, UserRole } from '../types.ts';
import { formatDateTimeBR, getInitials } from '../utils/formatters.ts';

interface PersonDetailDrawerProps {
  person: PersonRecord | null;
  role: UserRole;
  onClose: () => void;
  onEdit: (person: PersonRecord) => void;
  onDelete: (person: PersonRecord) => Promise<void>;
}

export function PersonDetailDrawer({
  person,
  role,
  onClose,
  onEdit,
  onDelete,
}: PersonDetailDrawerProps) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  if (!person) return null;

  const canEdit = role === 'admin' || role === 'editor';
  const canDelete = role === 'admin';

  const handleConfirmDelete = async () => {
    setDeleteError(null);
    setDeleting(true);
    try {
      await onDelete(person);
      setConfirmDelete(false);
    } catch (error) {
      setDeleteError(error instanceof Error ? error.message : 'Não foi possível excluir o cadastro.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-slate-900/40 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="detail-drawer-title"
    >
      <div className="w-full max-w-md bg-white h-full border-l border-slate-200 shadow-2xl flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <h2 id="detail-drawer-title" className="text-base font-semibold text-slate-900">
            Ficha Cadastral
          </h2>
          <button
            type="button"
            onClick={() => {
              setConfirmDelete(false);
              setDeleteError(null);
              onClose();
            }}
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
            aria-label="Fechar ficha"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          <div className="flex items-center gap-4">
            <div className="w-24 h-24 rounded-xl bg-slate-100 border border-slate-200 overflow-hidden flex items-center justify-center shrink-0">
              {person.photoDataUrl ? (
                <img
                  src={person.photoDataUrl}
                  alt={`Foto de ${person.name}`}
                  className="w-full h-full object-cover"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <span className="text-xl font-semibold text-slate-500">
                  {getInitials(person.name)}
                </span>
              )}
            </div>
            <div className="min-w-0">
              <h3 className="text-xl font-semibold text-slate-900 leading-snug break-words">
                {person.name}
              </h3>
              <p className="mt-1 text-xs text-slate-500 tabular-nums">
                Atualizado em {formatDateTimeBR(person.updatedAt)}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 py-4 border-y border-slate-200">
            <div>
              <div className="text-xs font-medium text-slate-500">CPF</div>
              <div className="mt-1 text-sm font-mono tabular-nums font-medium text-slate-900">
                {person.cpf || 'Não informado'}
              </div>
            </div>
            <div>
              <div className="text-xs font-medium text-slate-500">RG</div>
              <div className="mt-1 text-sm font-mono tabular-nums font-medium text-slate-900">
                {person.rg || 'Não informado'}
              </div>
            </div>
          </div>

          <div>
            <div className="text-xs font-medium text-slate-500">Telefone / WhatsApp</div>
            <p className="mt-1 text-sm text-slate-800">{person.phone || 'Não informado'}</p>
          </div>

          <div>
            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
              <MapPin className="w-3.5 h-3.5" />
              <span>Endereço</span>
            </div>
            <p className="mt-1.5 text-sm text-slate-800 leading-relaxed">{person.address || 'Não informado'}</p>
          </div>

          <div>
            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
              <User className="w-3.5 h-3.5" />
              <span>Descrição / Características</span>
            </div>
            <p className="mt-1.5 text-sm text-slate-800 leading-relaxed whitespace-pre-wrap">
              {person.description || 'Nenhuma descrição informada.'}
            </p>
          </div>

          <div className="pt-4 border-t border-slate-200 text-xs text-slate-500 space-y-1.5 tabular-nums">
            <div>
              Cadastrado por <span className="text-slate-700 font-medium">{person.createdByName}</span> em{' '}
              {formatDateTimeBR(person.createdAt)}
            </div>
            <div>
              Última edição por{' '}
              <span className="text-slate-700 font-medium">{person.updatedByName}</span>
            </div>
          </div>
        </div>

        {deleteError && <p role="alert" className="px-6 py-2 text-sm text-red-700">{deleteError}</p>}

        {(canEdit || canDelete) && (
          <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
            {canDelete ? (
              confirmDelete ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={handleConfirmDelete}
                    className="px-3 py-2 rounded-lg bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-xs font-medium cursor-pointer"
                  >
                    {deleting ? 'Excluindo...' : 'Confirmar Exclusão'}
                  </button>
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={() => {
                      setConfirmDelete(false);
                      setDeleteError(null);
                    }}
                    className="px-2.5 py-2 rounded-lg text-xs text-slate-600 hover:bg-slate-200/70 cursor-pointer"
                  >
                    Cancelar
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-red-200 bg-white hover:bg-red-50 text-red-700 text-sm font-medium transition-colors cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                  Excluir
                </button>
              )
            ) : (
              <div />
            )}

            {canEdit && !confirmDelete && (
              <button
                type="button"
                onClick={() => onEdit(person)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium transition-colors cursor-pointer"
              >
                <Edit3 className="w-4 h-4" />
                Editar Cadastro
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
