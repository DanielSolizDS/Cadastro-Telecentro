import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Camera, Check, RefreshCw, RotateCcw, Upload, X } from 'lucide-react';
import { compressToJpegDataUrl } from '../utils/formatters.ts';

interface CameraCaptureModalProps {
  open: boolean;
  onClose: () => void;
  onCapture: (dataUrl: string) => void;
}

export function CameraCaptureModal({ open, onClose, onCapture }: CameraCaptureModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraReady, setCameraReady] = useState(false);
  const [previewDataUrl, setPreviewDataUrl] = useState<string | null>(null);

  useEffect(() => {
    setCameraReady(false);
    setCameraError(null);
    if (!open) {
      setPreviewDataUrl(null);
      return;
    }
    if (previewDataUrl) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError(
        'Câmera indisponível. Abra o sistema por HTTPS ou envie uma foto do dispositivo.'
      );
      return;
    }

    const video = videoRef.current;
    if (!video) return;
    let cancelled = false;
    let stream: MediaStream | undefined;

    async function startCamera(video: HTMLVideoElement) {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode,
            width: { ideal: 960 },
            height: { ideal: 960 },
          },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        video.srcObject = stream;
        await video.play();
        if (!cancelled) setCameraReady(true);
      } catch {
        if (!cancelled) {
          stream?.getTracks().forEach((track) => track.stop());
          setCameraError(
            'Não foi possível abrir a câmera. Verifique a permissão do navegador ou envie uma foto do arquivo.'
          );
        }
      }
    }

    void startCamera(video);
    return () => {
      cancelled = true;
      stream?.getTracks().forEach((track) => track.stop());
      video.srcObject = null;
    };
  }, [open, facingMode, previewDataUrl]);

  if (!open) return null;

  const handleTakePhoto = () => {
    if (!videoRef.current || !cameraReady) return;
    try {
      const jpeg = compressToJpegDataUrl(videoRef.current, 640);
      setPreviewDataUrl(jpeg);
    } catch {
      setCameraError('Erro ao capturar imagem da câmera.');
    }
  };

  const handleFileUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setCameraError('Selecione um arquivo de imagem válido (JPG, PNG ou WebP).');
      return;
    }

    const reader = new FileReader();
    const showFileError = () => setCameraError('Não foi possível processar a imagem selecionada.');
    reader.onerror = showFileError;
    reader.onload = () => {
      const img = new Image();
      img.onerror = showFileError;
      img.onload = () => {
        try {
          const jpeg = compressToJpegDataUrl(img, 640);
          setPreviewDataUrl(jpeg);
          setCameraError(null);
        } catch {
          showFileError();
        }
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleConfirm = () => {
    if (!previewDataUrl) return;
    onCapture(previewDataUrl);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="camera-modal-title"
    >
      <div className="my-auto w-full max-w-lg bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <Camera className="w-5 h-5 text-blue-700" />
            <h3 id="camera-modal-title" className="text-base font-semibold text-slate-900">
              Foto do Cadastro
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
            aria-label="Fechar câmera"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="relative aspect-square max-h-[360px] mx-auto w-full rounded-lg bg-slate-950 overflow-hidden flex items-center justify-center border border-slate-200">
            {previewDataUrl ? (
              <img
                src={previewDataUrl}
                alt="Pré-visualização da foto capturada"
                className="w-full h-full object-cover"
                referrerPolicy="no-referrer"
              />
            ) : (
              <>
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  className={`w-full h-full object-cover ${facingMode === 'user' ? 'scale-x-[-1]' : ''}`}
                />
                {cameraError ? (
                  <div role="alert" className="absolute inset-0 grid place-content-center gap-3 bg-slate-950 px-6 text-center">
                    <Camera className="w-10 h-10 text-slate-500 mx-auto" />
                    <p className="text-sm text-slate-300 leading-relaxed">{cameraError}</p>
                  </div>
                ) : !cameraReady && (
                  <div className="absolute inset-0 flex items-center justify-center bg-slate-950/80 text-xs text-slate-300">
                    Iniciando câmera...
                  </div>
                )}
              </>
            )}
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleFileUpload}
            className="hidden"
          />

          <div className="flex flex-wrap items-center justify-between gap-2.5">
            {previewDataUrl ? (
              <>
                <button
                  type="button"
                  onClick={() => setPreviewDataUrl(null)}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
                >
                  <RotateCcw className="w-4 h-4" />
                  Tirar Outra
                </button>
                <button
                  type="button"
                  onClick={handleConfirm}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Check className="w-4 h-4" />
                  Usar Esta Foto
                </button>
              </>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Upload className="w-4 h-4" />
                    Enviar Arquivo
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setFacingMode((prev) => (prev === 'user' ? 'environment' : 'user'))
                    }
                    className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
                    title="Alternar câmera frontal/traseira"
                  >
                    <RefreshCw className="w-4 h-4" />
                    Alternar
                  </button>
                </div>

                <button
                  type="button"
                  disabled={!cameraReady}
                  onClick={handleTakePhoto}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Camera className="w-4 h-4" />
                  Tirar Foto
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
