import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Camera, Trash2, Upload, User, X } from 'lucide-react';
import type { PersonRecord, PlatformSettings } from '../types.ts';
import { compressToJpegDataUrl, formatCpfMask, isValidCpf } from '../utils/formatters.ts';
import { CameraCaptureModal } from './CameraCaptureModal.tsx';

interface PersonFormModalProps {
  open: boolean;
  person: PersonRecord | null;
  settings: PlatformSettings;
  onClose: () => void;
  onSave: (payload: {
    name: string;
    rg: string;
    cpf: string;
    phone: string;
    address: string;
    description: string;
    photoDataUrl: string | null;
  }) => Promise<void>;
}

export function PersonFormModal({
  open,
  person,
  settings,
  onClose,
  onSave,
}: PersonFormModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [name, setName] = useState('');
  const [rg, setRg] = useState('');
  const [cpf, setCpf] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [description, setDescription] = useState('');
  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(null);

  const [cameraOpen, setCameraOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (person) {
      setName(person.name);
      setRg(person.rg);
      setCpf(person.cpf);
      setPhone(person.phone ?? '');
      setAddress(person.address);
      setDescription(person.description);
      setPhotoDataUrl(person.photoDataUrl);
    } else {
      setName('');
      setRg('');
      setCpf('');
      setPhone('');
      setAddress('');
      setDescription('');
      setPhotoDataUrl(null);
    }
  }, [open, person]);

  if (!open) return null;

  const cpfDigits = cpf.replace(/\D/g, '');
  const showCpfWarning =
    settings.validateCpfDigits && cpfDigits.length === 11 && !isValidCpf(cpfDigits);

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Selecione uma imagem válida (JPG, PNG ou WebP).');
      return;
    }
    const reader = new FileReader();
    const showFileError = () => setError('Não foi possível processar a imagem enviada.');
    reader.onerror = showFileError;
    reader.onload = () => {
      const img = new Image();
      img.onerror = showFileError;
      img.onload = () => {
        try {
          setPhotoDataUrl(compressToJpegDataUrl(img, 640));
          setError(null);
        } catch {
          showFileError();
        }
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (settings.requirePhoto && !photoDataUrl) {
      setError('A foto é obrigatória conforme configuração da plataforma.');
      return;
    }
    if (cpfDigits && cpfDigits.length !== 11) {
      setError('Digite os 11 dígitos do CPF.');
      return;
    }
    if (cpfDigits && settings.validateCpfDigits && !isValidCpf(cpfDigits)) {
      setError('O CPF digitado não é válido. Confira os números.');
      return;
    }

    setSaving(true);
    try {
      await onSave({
        name: name.trim(),
        rg: rg.trim(),
        cpf: formatCpfMask(cpfDigits),
        phone: phone.trim(),
        address: address.trim(),
        description: description.trim(),
        photoDataUrl,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar cadastro.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div
        className="fixed inset-0 z-40 flex items-start justify-center bg-slate-900/50 p-4 backdrop-blur-xs overflow-y-auto"
        role="dialog"
        aria-modal="true"
        aria-labelledby="person-form-title"
      >
        <div className="w-full max-w-2xl bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden my-auto">
          <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
            <div>
              <h2 id="person-form-title" className="text-lg font-semibold text-slate-900">
                {person ? 'Editar Cadastro' : 'Novo Cadastro de Pessoa'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Preencha os dados principais e capture ou envie uma foto.
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
              aria-label="Fechar formulário"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="p-6 space-y-5">
            {error && (
              <div
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
              >
                {error}
              </div>
            )}

            <div className="flex flex-col sm:flex-row items-start sm:items-center gap-5 pb-5 border-b border-slate-200">
              <div className="w-24 h-24 rounded-xl bg-slate-100 border border-slate-200 overflow-hidden flex items-center justify-center shrink-0">
                {photoDataUrl ? (
                  <img
                    src={photoDataUrl}
                    alt="Foto do cadastro"
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <User className="w-9 h-9 text-slate-400" />
                )}
              </div>

              <div className="space-y-2.5 flex-1">
                <div className="text-sm font-medium text-slate-900">
                  Foto de Identificação{' '}
                  {settings.requirePhoto ? (
                    <span className="text-red-600">*</span>
                  ) : (
                    <span className="text-slate-400 font-normal">(opcional)</span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setCameraOpen(true)}
                    className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Camera className="w-4 h-4" />
                    Tirar Foto
                  </button>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Upload className="w-4 h-4" />
                    Enviar Foto
                  </button>
                  {photoDataUrl && (
                    <button
                      type="button"
                      onClick={() => setPhotoDataUrl(null)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-red-600 hover:bg-red-50 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Trash2 className="w-4 h-4" />
                      Remover
                    </button>
                  )}
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label
                  htmlFor="person-name"
                  className="block text-sm font-medium text-slate-700 mb-1.5"
                >
                  Nome Completo <span className="text-red-600">*</span>
                </label>
                <input
                  id="person-name"
                  type="text"
                  required
                  minLength={2}
                  maxLength={120}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ex.: Maria Aparecida dos Santos"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                />
              </div>

              <div>
                <label
                  htmlFor="person-rg"
                  className="block text-sm font-medium text-slate-700 mb-1.5"
                >
                  RG <span className="font-normal text-slate-400">(opcional)</span>
                </label>
                <input
                  id="person-rg"
                  type="text"
                  minLength={3}
                  maxLength={30}
                  value={rg}
                  onChange={(e) => setRg(e.target.value)}
                  placeholder="Ex.: 12.345.678-9"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-mono tabular-nums text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                />
              </div>

              <div>
                <label
                  htmlFor="person-cpf"
                  className="block text-sm font-medium text-slate-700 mb-1.5"
                >
                  CPF <span className="font-normal text-slate-400">(opcional)</span>
                </label>
                <input
                  id="person-cpf"
                  type="text"
                  inputMode="numeric"
                  value={cpf}
                  onChange={(e) => setCpf(formatCpfMask(e.target.value))}
                  placeholder="000.000.000-00"
                  className={`w-full rounded-lg border bg-white px-3.5 py-2.5 text-sm font-mono tabular-nums text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 ${
                    showCpfWarning
                      ? 'border-amber-400 focus:ring-amber-500 focus:border-amber-500'
                      : 'border-slate-300 focus:ring-blue-600 focus:border-blue-600'
                  }`}
                />
                {showCpfWarning && (
                  <p className="mt-1 text-xs text-amber-700">
                    Dígito verificador do CPF parece inválido.
                  </p>
                )}
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="person-phone" className="block text-sm font-medium text-slate-700 mb-1.5">
                  Telefone / WhatsApp <span className="font-normal text-slate-400">(opcional)</span>
                </label>
                <input id="person-phone" type="tel" inputMode="tel" autoComplete="tel" maxLength={30}
                  value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="(11) 99999-9999"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600" />
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="person-address"
                  className="block text-sm font-medium text-slate-700 mb-1.5"
                >
                  Endereço Completo <span className="font-normal text-slate-400">(opcional)</span>
                </label>
                <input
                  id="person-address"
                  type="text"
                  minLength={4}
                  maxLength={300}
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Rua, número, complemento, bairro, cidade - UF"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                />
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="person-description"
                  className="block text-sm font-medium text-slate-700 mb-1.5"
                >
                  Descrição da Pessoa
                </label>
                <textarea
                  id="person-description"
                  rows={3}
                  maxLength={1000}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Descreva como é a pessoa: características físicas, sinais particulares, observações de atendimento..."
                  className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600 resize-y"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-medium transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-medium transition-colors cursor-pointer"
              >
                {saving ? 'Salvando...' : person ? 'Salvar Alterações' : 'Cadastrar Pessoa'}
              </button>
            </div>
          </form>
        </div>
      </div>

      <CameraCaptureModal
        open={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onCapture={(dataUrl) => setPhotoDataUrl(dataUrl)}
      />
    </>
  );
}
