import React, { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import {
  BarcodeFormat,
  BinaryBitmap,
  DecodeHintType,
  HTMLCanvasElementLuminanceSource,
  HybridBinarizer,
  MultiFormatReader,
} from '@zxing/library';
import {
  Camera,
  X,
  QrCode,
  ImagePlus,
  Search,
  Flashlight,
  SwitchCamera,
  AlertTriangle,
} from 'lucide-react';

interface QrScannerModalProps {
  open: boolean;
  onClose: () => void;
  onDetected: (rawCode: string) => void;
  title?: string;
  subtitle?: string;
}

function getJsQrDecoder(): typeof jsQR {
  const mod = jsQR as any;
  if (typeof mod === 'function') return mod;
  if (mod && typeof mod.default === 'function') return mod.default;
  return jsQR;
}

function createZxingReader(): MultiFormatReader {
  const reader = new MultiFormatReader();
  const hints = new Map<DecodeHintType, any>();
  hints.set(DecodeHintType.TRY_HARDER, true);
  hints.set(DecodeHintType.POSSIBLE_FORMATS, [
    BarcodeFormat.QR_CODE,
    BarcodeFormat.EAN_13,
    BarcodeFormat.EAN_8,
    BarcodeFormat.CODE_128,
    BarcodeFormat.CODE_39,
    BarcodeFormat.UPC_A,
    BarcodeFormat.UPC_E,
    BarcodeFormat.DATA_MATRIX,
  ]);
  reader.setHints(hints);
  return reader;
}

function tryDecodeCanvasSync(
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
  zxingReader: MultiFormatReader | null
): string | null {
  const w = canvas.width;
  const h = canvas.height;
  if (w < 16 || h < 16) return null;

  // 1. Universal pure-JS QR decoder (fast & crisp on centered crops)
  try {
    const imgData = ctx.getImageData(0, 0, w, h);
    const decodeQr = getJsQrDecoder();
    const qrResult = decodeQr(imgData.data, w, h, { inversionAttempts: 'attemptBoth' });
    if (qrResult?.data) {
      return qrResult.data;
    }
  } catch {
    // ignore frame error
  }

  // 2. ZXing MultiFormatReader (handles tilted/perspective QR + all 1D barcodes on iOS Safari)
  if (zxingReader) {
    try {
      const source = new HTMLCanvasElementLuminanceSource(canvas, true);
      const bitmap = new BinaryBitmap(new HybridBinarizer(source));
      const result = zxingReader.decode(bitmap);
      const text = result?.getText?.();
      if (text) return text;
    } catch {
      // NotFoundException / ChecksumException are expected when no code is in frame
    }
  }

  return null;
}

export const QrScannerModal: React.FC<QrScannerModalProps> = ({
  open,
  onClose,
  onDetected,
  title = 'QR va Shtrix-kod Skaneri',
  subtitle = 'Mahsulot QR kodi yoki shtrix-kodini kameraga qarating',
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fullCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const cropCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const detectedOnceRef = useRef<boolean>(false);
  const zxingReaderRef = useRef<MultiFormatReader | null>(null);

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isStartingCamera, setIsStartingCamera] = useState<boolean>(false);
  const [torchSupported, setTorchSupported] = useState<boolean>(false);
  const [torchOn, setTorchOn] = useState<boolean>(false);
  const [manualCode, setManualCode] = useState<string>('');
  const [fileError, setFileError] = useState<string | null>(null);

  const tgWebApp = typeof window !== 'undefined' ? (window as any).Telegram?.WebApp : undefined;
  const hasTelegramNativeQr = Boolean(
    tgWebApp &&
      typeof tgWebApp.initData === 'string' &&
      tgWebApp.initData.trim().length > 0 &&
      tgWebApp.platform &&
      tgWebApp.platform !== 'unknown' &&
      typeof tgWebApp.showScanQrPopup === 'function' &&
      (!tgWebApp.isVersionAtLeast || tgWebApp.isVersionAtLeast('6.4'))
  );

  const stopCamera = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // ignore
        }
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setTorchOn(false);
    setTorchSupported(false);
  };

  const handleSuccessCode = (rawText: string) => {
    const cleaned = String(rawText || '').trim();
    if (!cleaned || detectedOnceRef.current) return;
    detectedOnceRef.current = true;
    stopCamera();
    try {
      (window as any).Telegram?.WebApp?.HapticFeedback?.notificationOccurred?.('success');
    } catch {
      // ignore
    }
    onDetected(cleaned);
    onClose();
  };

  useEffect(() => {
    if (!open) {
      stopCamera();
      return;
    }

    detectedOnceRef.current = false;
    setCameraError(null);
    setFileError(null);
    setManualCode('');

    if (!zxingReaderRef.current) {
      try {
        zxingReaderRef.current = createZxingReader();
      } catch {
        zxingReaderRef.current = null;
      }
    }

    let cancelled = false;
    let barcodeDetector: any = null;

    if (typeof window !== 'undefined' && 'BarcodeDetector' in window) {
      try {
        const BD = (window as any).BarcodeDetector;
        barcodeDetector = new BD({
          formats: ['qr_code', 'ean_13', 'ean_8', 'code_128', 'code_39', 'upc_a', 'upc_e', 'data_matrix'],
        });
      } catch {
        barcodeDetector = null;
      }
    }

    const startCamera = async () => {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setCameraError("Qurilmada kamera API qo'llab-quvvatlanmaydi. Rasm yuklash yoki qo'lda kiritishdan foydalaning.");
        return;
      }

      setIsStartingCamera(true);
      try {
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: facingMode },
              width: { ideal: 1920 },
              height: { ideal: 1080 },
            },
            audio: false,
          });
        } catch {
          // Fallback to basic constraints for older devices/browsers
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode },
            audio: false,
          });
        }

        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;
        const track = stream.getVideoTracks()[0];
        if (track) {
          try {
            const caps: any = typeof track.getCapabilities === 'function' ? track.getCapabilities() : {};
            setTorchSupported(Boolean(caps?.torch));
            if (Array.isArray(caps?.focusMode) && caps.focusMode.includes('continuous')) {
              await track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] } as any).catch(() => {});
            }
          } catch {
            // ignore unsupported constraints
          }
        }

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.setAttribute('playsinline', 'true');
          videoRef.current.setAttribute('webkit-playsinline', 'true');
          await videoRef.current.play().catch(() => {});
        }

        setIsStartingCamera(false);

        let lastScanTs = 0;
        let tickCount = 0;
        let detectorBusy = false;

        const scanFrame = (ts: number) => {
          if (cancelled || detectedOnceRef.current) return;

          const video = videoRef.current;
          const cropCanvas = cropCanvasRef.current;
          const fullCanvas = fullCanvasRef.current;

          if (video && cropCanvas && fullCanvas && video.readyState >= 2 && ts - lastScanTs >= 90) {
            lastScanTs = ts;
            tickCount += 1;
            const vw = video.videoWidth || 0;
            const vh = video.videoHeight || 0;

            if (vw > 0 && vh > 0) {
              // PASS 1 (Every tick): High-resolution center square crop matching the reticle box
              const cropSourceSize = Math.max(120, Math.round(Math.min(vw, vh) * 0.66));
              const sx = Math.max(0, Math.round((vw - cropSourceSize) / 2));
              const sy = Math.max(0, Math.round((vh - cropSourceSize) / 2));
              const cropTargetSize = Math.min(840, cropSourceSize);

              if (cropCanvas.width !== cropTargetSize) cropCanvas.width = cropTargetSize;
              if (cropCanvas.height !== cropTargetSize) cropCanvas.height = cropTargetSize;

              const cropCtx = cropCanvas.getContext('2d', { willReadFrequently: true });
              if (cropCtx) {
                cropCtx.drawImage(
                  video,
                  sx,
                  sy,
                  cropSourceSize,
                  cropSourceSize,
                  0,
                  0,
                  cropTargetSize,
                  cropTargetSize
                );

                const decodedCrop = tryDecodeCanvasSync(cropCanvas, cropCtx, zxingReaderRef.current);
                if (decodedCrop) {
                  handleSuccessCode(decodedCrop);
                  return;
                }
              }

              // PASS 2 (Every 2nd tick): Full frame at up to 1024px for large / off-center codes
              if (tickCount % 2 === 0) {
                const scale = Math.min(1, 1024 / Math.max(vw, vh));
                const cw = Math.max(1, Math.round(vw * scale));
                const ch = Math.max(1, Math.round(vh * scale));
                if (fullCanvas.width !== cw) fullCanvas.width = cw;
                if (fullCanvas.height !== ch) fullCanvas.height = ch;

                const fullCtx = fullCanvas.getContext('2d', { willReadFrequently: true });
                if (fullCtx) {
                  fullCtx.drawImage(video, 0, 0, cw, ch);

                  const decodedFull = tryDecodeCanvasSync(fullCanvas, fullCtx, zxingReaderRef.current);
                  if (decodedFull) {
                    handleSuccessCode(decodedFull);
                    return;
                  }

                  // PASS 3: Native hardware BarcodeDetector on full frame
                  if (barcodeDetector && !detectorBusy) {
                    detectorBusy = true;
                    barcodeDetector
                      .detect(fullCanvas)
                      .then((codes: any[]) => {
                        detectorBusy = false;
                        if (!cancelled && Array.isArray(codes) && codes.length > 0 && codes[0]?.rawValue) {
                          handleSuccessCode(codes[0].rawValue);
                        }
                      })
                      .catch(() => {
                        detectorBusy = false;
                      });
                  }
                }
              } else if (barcodeDetector && !detectorBusy) {
                detectorBusy = true;
                barcodeDetector
                  .detect(cropCanvas)
                  .then((codes: any[]) => {
                    detectorBusy = false;
                    if (!cancelled && Array.isArray(codes) && codes.length > 0 && codes[0]?.rawValue) {
                      handleSuccessCode(codes[0].rawValue);
                    }
                  })
                  .catch(() => {
                    detectorBusy = false;
                  });
              }
            }
          }

          rafRef.current = requestAnimationFrame(scanFrame);
        };

        rafRef.current = requestAnimationFrame(scanFrame);
      } catch (err: any) {
        if (cancelled) return;
        setIsStartingCamera(false);
        const name = err?.name || '';
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          setCameraError(
            "Kameraga ruxsat berilmadi. Brauzer sozlamalaridan kameraga ruxsat bering yoki QR rasm yuklang."
          );
        } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
          setCameraError("Qurilmada kamera topilmadi. Galereyadan QR kod rasmini tanlashingiz mumkin.");
        } else {
          setCameraError("Kamerani ishga tushirib bo'lmadi. QR rasm yuklang yoki kodni kiriting.");
        }
      }
    };

    startCamera();

    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [open, facingMode]);

  const handleToggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks?.()[0];
    if (!track) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({ advanced: [{ torch: next }] } as any);
      setTorchOn(next);
    } catch {
      setTorchSupported(false);
    }
  };

  const handleRefocus = async () => {
    const track = streamRef.current?.getVideoTracks?.()[0];
    if (!track || typeof track.applyConstraints !== 'function') return;
    try {
      await track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] } as any);
    } catch {
      // ignore
    }
  };

  const handleScanImageFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setFileError(null);

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      const img = new Image();
      img.onload = async () => {
        const maxSide = 1600;
        const scale = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const off = document.createElement('canvas');
        off.width = w;
        off.height = h;
        const ctx = off.getContext('2d', { willReadFrequently: true });
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, w, h);

        const zxing = zxingReaderRef.current || createZxingReader();
        const decodedSync = tryDecodeCanvasSync(off, ctx, zxing);
        if (decodedSync) {
          handleSuccessCode(decodedSync);
          return;
        }

        if (typeof window !== 'undefined' && 'BarcodeDetector' in window) {
          try {
            const BD = (window as any).BarcodeDetector;
            const detector = new BD({
              formats: ['qr_code', 'ean_13', 'ean_8', 'code_128', 'code_39', 'upc_a'],
            });
            const found = await detector.detect(off);
            if (Array.isArray(found) && found[0]?.rawValue) {
              handleSuccessCode(found[0].rawValue);
              return;
            }
          } catch {
            // ignore
          }
        }

        setFileError("Tanlangan rasmda QR kod yoki shtrix-kod topilmadi. Aniqroq rasm yuklang.");
      };
      img.onerror = () => setFileError("Rasmni o'qib bo'lmadi.");
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  };

  const handleTelegramNativeScan = () => {
    const tg = (window as any).Telegram?.WebApp;
    if (!tg?.showScanQrPopup) return;
    try {
      stopCamera();
      tg.showScanQrPopup({ text: 'Mahsulot QR kodini skanerlang' }, (text: string) => {
        if (text) {
          tg.closeScanQrPopup?.();
          handleSuccessCode(text);
          return true;
        }
        return false;
      });
    } catch {
      setCameraError("Telegram ichki skanerini ochib bo'lmadi.");
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-[#111318] text-white border border-neutral-800 rounded-t-3xl sm:rounded-3xl w-full max-w-md overflow-hidden shadow-2xl"
      >
        {/* Header */}
        <div className="px-4 py-3.5 border-b border-neutral-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-red-600 text-white flex items-center justify-center shrink-0">
              <QrCode className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-extrabold text-white truncate">{title}</h3>
              <p className="text-[11px] text-neutral-400 truncate">{subtitle}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-200 flex items-center justify-center cursor-pointer shrink-0"
            aria-label="Skanerni yopish"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Camera Viewport */}
        <div className="p-4 space-y-3">
          <div
            onClick={handleRefocus}
            className="relative w-full aspect-[4/3] rounded-2xl overflow-hidden bg-black border border-neutral-800 flex items-center justify-center"
          >
            <video
              ref={videoRef}
              playsInline
              muted
              autoPlay
              className={`w-full h-full object-cover ${cameraError ? 'hidden' : ''}`}
            />
            <canvas ref={cropCanvasRef} className="hidden" />
            <canvas ref={fullCanvasRef} className="hidden" />

            {!cameraError && (
              <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
                <div className="w-52 h-52 relative rounded-2xl border border-white/25 shadow-[0_0_0_9999px_rgba(0,0,0,0.42)]">
                  <span className="absolute -top-0.5 -left-0.5 w-6 h-6 border-t-[3px] border-l-[3px] border-red-500 rounded-tl-xl" />
                  <span className="absolute -top-0.5 -right-0.5 w-6 h-6 border-t-[3px] border-r-[3px] border-red-500 rounded-tr-xl" />
                  <span className="absolute -bottom-0.5 -left-0.5 w-6 h-6 border-b-[3px] border-l-[3px] border-red-500 rounded-bl-xl" />
                  <span className="absolute -bottom-0.5 -right-0.5 w-6 h-6 border-b-[3px] border-r-[3px] border-red-500 rounded-br-xl" />
                  <div className="absolute inset-x-3 top-1/2 h-0.5 bg-red-500/80 shadow-[0_0_10px_rgba(239,68,68,0.85)] animate-pulse" />
                </div>
              </div>
            )}

            {isStartingCamera && !cameraError && (
              <div className="absolute inset-0 bg-black/70 flex flex-col items-center justify-center gap-2 text-xs text-neutral-300">
                <Camera className="w-7 h-7 text-red-500 animate-pulse" />
                <span>Kamera yoqilmoqda...</span>
              </div>
            )}

            {cameraError && (
              <div className="p-5 text-center space-y-2 max-w-xs">
                <AlertTriangle className="w-8 h-8 text-amber-400 mx-auto" />
                <p className="text-xs font-semibold text-neutral-200 leading-relaxed">{cameraError}</p>
              </div>
            )}

            {/* Quick Camera Controls */}
            {!cameraError && (
              <div className="absolute bottom-2.5 right-2.5 flex items-center gap-2">
                {torchSupported && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleToggleTorch();
                    }}
                    className={`min-h-[38px] min-w-[38px] rounded-xl flex items-center justify-center border cursor-pointer transition-colors ${
                      torchOn
                        ? 'bg-amber-500 text-neutral-950 border-amber-400'
                        : 'bg-black/65 text-white border-white/20 hover:bg-black/85'
                    }`}
                    title="Chiroq (Flashlight)"
                    aria-label="Chiroq"
                  >
                    <Flashlight className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'));
                  }}
                  className="min-h-[38px] min-w-[38px] rounded-xl bg-black/65 hover:bg-black/85 text-white border border-white/20 flex items-center justify-center cursor-pointer"
                  title="Kamerani almashtirish"
                  aria-label="Kamerani almashtirish"
                >
                  <SwitchCamera className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>

          <p className="text-[11px] text-neutral-400 text-center">
            QR kodni qizil ramka ichiga keltiring (10–20 sm masofada aniqroq o&apos;qiydi).
          </p>

          {fileError && (
            <div className="bg-red-950/70 border border-red-800 text-red-200 px-3 py-2 rounded-xl text-[11px] font-semibold">
              {fileError}
            </div>
          )}

          {/* Action Row: Upload QR Image & Telegram Native Scanner */}
          <div className="flex flex-wrap gap-2">
            <label className="flex-1 min-h-[42px] bg-[#1B1F27] hover:bg-neutral-800 border border-neutral-700 text-neutral-200 rounded-xl px-3 py-2 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors whitespace-nowrap">
              <ImagePlus className="w-4 h-4 text-red-400 shrink-0" />
              <span>Rasmdan QR o&apos;qish</span>
              <input type="file" accept="image/*" onChange={handleScanImageFile} className="hidden" />
            </label>

            {hasTelegramNativeQr && (
              <button
                type="button"
                onClick={handleTelegramNativeScan}
                className="flex-1 min-h-[42px] bg-red-600 hover:bg-red-700 text-white rounded-xl px-3 py-2 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors whitespace-nowrap"
              >
                <QrCode className="w-4 h-4 shrink-0" />
                <span>Telegram Skaner</span>
              </button>
            )}
          </div>

          {/* Manual Fallback Search */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (manualCode.trim()) handleSuccessCode(manualCode.trim());
            }}
            className="flex gap-2 pt-1 border-t border-neutral-800"
          >
            <input
              type="text"
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              placeholder="Yoki kod / shtrix-kodni qo'lda kiriting..."
              className="flex-1 min-h-[42px] bg-[#1B1F27] border border-neutral-700 rounded-xl px-3 py-2 text-xs font-mono text-white placeholder:text-neutral-500 focus:outline-none focus:border-red-500"
            />
            <button
              type="submit"
              disabled={!manualCode.trim()}
              className="min-h-[42px] px-3.5 rounded-xl bg-white text-neutral-950 hover:bg-neutral-200 disabled:opacity-40 font-bold text-xs flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <Search className="w-3.5 h-3.5" />
              <span>Topish</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
