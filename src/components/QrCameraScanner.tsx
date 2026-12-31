'use client';

/**
 * @fileoverview Komponen pemindai kamera HP (`QrCameraScanner`) berbasis WebRTC.
 * Dioptimalkan untuk INP < 50ms (bebas main-thread blocking):
 * 1. Menggunakan hardware-accelerated `BarcodeDetector` asinkron bila didukung browser (0ms main-thread block).
 * 2. Fallback ke `jsQR` dengan downscaling canvas (maks 480px — 12x lebih sedikit piksel) dan
 *    throttling 220ms via `setTimeout` (bukan 60fps rAF) agar input tap selalu responsif.
 */

import jsQR from 'jsqr';
import { useEffect, useRef, useState } from 'react';

export interface ScannedQrPayload {
  sessionId: string;
  slot: number;
  signature: string;
}

interface QrCameraScannerProps {
  onScanSuccess: (payload: ScannedQrPayload) => void;
  paused?: boolean;
}

interface NativeBarcodeDetector {
  detect(source: HTMLVideoElement): Promise<Array<{ rawValue?: string }>>;
}

interface BarcodeDetectorConstructor {
  new (options?: { formats?: string[] }): NativeBarcodeDetector;
  getSupportedFormats?: () => Promise<string[]>;
}

const SCAN_INTERVAL_MS = 220;
const MAX_SCAN_DIMENSION = 480;

/**
 * Mem-parse URL hasil scan QR QR-Wanci (`/checkin?s=...&t=...&sig=...`).
 * @param rawValue - String mentah dari QR code.
 * @returns Objek `{ sessionId, slot, signature }` atau `null` jika bukan QR QR-Wanci yang valid.
 */
function parseQrCheckinUrl(rawValue: string): ScannedQrPayload | null {
  try {
    const parsed = new URL(rawValue);
    const sessionId = parsed.searchParams.get('s');
    const slotStr = parsed.searchParams.get('t');
    const signature = parsed.searchParams.get('sig');
    if (!sessionId || !slotStr || !signature) return null;
    const slot = Number.parseInt(slotStr, 10);
    if (!Number.isFinite(slot) || slot <= 0) return null;
    return { sessionId, slot, signature };
  } catch {
    return null;
  }
}

/**
 * Mencoba membuat instance native `BarcodeDetector` (asinkron, off-main-thread) bila tersedia.
 * @returns Instance `NativeBarcodeDetector` atau `null`.
 */
async function createNativeQrDetectorOrNull(): Promise<NativeBarcodeDetector | null> {
  if (typeof window === 'undefined') return null;
  const Ctor = (window as Window & { BarcodeDetector?: BarcodeDetectorConstructor }).BarcodeDetector;
  if (!Ctor) return null;
  try {
    if (typeof Ctor.getSupportedFormats === 'function') {
      const formats = await Ctor.getSupportedFormats();
      if (!formats.includes('qr_code')) return null;
    }
    return new Ctor({ formats: ['qr_code'] });
  } catch {
    return null;
  }
}

/**
 * Komponen Kamera Belakang HP untuk memindai QR Dinamis QR-Wanci.
 * @param props - Callback `onScanSuccess` dan flag `paused`.
 * @returns Elemen viewfinder kamera mobile-first.
 */
export function QrCameraScanner({ onScanSuccess, paused = false }: QrCameraScannerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const ctxRef = useRef<CanvasRenderingContext2D | null>(null);
  const pausedRef = useRef(paused);
  const onScanSuccessRef = useRef(onScanSuccess);
  const [cameraState, setCameraState] = useState<'starting' | 'active' | 'error'>('starting');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [hintMsg, setHintMsg] = useState<string>('Arahkan kamera ke QR Dinamis di layar Room');
  const lastDispatchedRef = useRef<string>('');

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  useEffect(() => {
    onScanSuccessRef.current = onScanSuccess;
  }, [onScanSuccess]);

  useEffect(() => {
    let active = true;
    let stream: MediaStream | null = null;
    let timerId: number | null = null;
    let detector: NativeBarcodeDetector | null = null;

    function handleDecodedString(raw: string) {
      const payload = parseQrCheckinUrl(raw);
      if (payload) {
        const key = `${payload.sessionId}:${payload.slot}`;
        if (lastDispatchedRef.current !== key) {
          lastDispatchedRef.current = key;
          onScanSuccessRef.current(payload);
        }
      } else {
        setHintMsg('QR terbaca, tapi bukan QR Presensi Sewangi QR.');
      }
    }

    async function runScanTick() {
      if (!active) return;

      try {
        if (!pausedRef.current) {
          const video = videoRef.current;
          if (video && video.readyState >= video.HAVE_CURRENT_DATA && video.videoWidth > 0) {
            if (detector) {
              // Jalur 1: Hardware-accelerated off-main-thread decoding (0ms input delay)
              const barcodes = await detector.detect(video);
              if (active && barcodes.length > 0 && barcodes[0]?.rawValue) {
                handleDecodedString(barcodes[0].rawValue);
              }
            } else {
              // Jalur 2: Fallback jsQR dengan canvas downscaled (<=480px) agar <6ms per tick
              const canvas = canvasRef.current;
              if (canvas) {
                const scale = Math.min(
                  1,
                  MAX_SCAN_DIMENSION / Math.max(video.videoWidth, video.videoHeight)
                );
                const targetW = Math.max(1, Math.round(video.videoWidth * scale));
                const targetH = Math.max(1, Math.round(video.videoHeight * scale));

                if (canvas.width !== targetW || canvas.height !== targetH) {
                  canvas.width = targetW;
                  canvas.height = targetH;
                  ctxRef.current = canvas.getContext('2d', { willReadFrequently: true });
                }

                const ctx = ctxRef.current;
                if (ctx) {
                  ctx.drawImage(video, 0, 0, targetW, targetH);
                  const imgData = ctx.getImageData(0, 0, targetW, targetH);
                  const code = jsQR(imgData.data, targetW, targetH, {
                    inversionAttempts: 'dontInvert',
                  });
                  if (active && code?.data) {
                    handleDecodedString(code.data);
                  }
                }
              }
            }
          }
        }
      } catch {
        // Abaikan error sementara pada frame video yang belum siap
      } finally {
        if (active) {
          timerId = window.setTimeout(() => {
            void runScanTick();
          }, SCAN_INTERVAL_MS);
        }
      }
    }

    async function startCamera() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraState('error');
        setCameraError(
          'Browser ini tidak mendukung akses kamera langsung. Gunakan kamera bawaan HP Anda untuk scan QR proyektor.'
        );
        return;
      }

      try {
        const [nativeDet, mediaStream] = await Promise.all([
          createNativeQrDetectorOrNull(),
          navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: 'environment' },
              width: { ideal: 960, max: 1280 },
              height: { ideal: 720, max: 960 },
            },
            audio: false,
          }),
        ]);
        detector = nativeDet;
        stream = mediaStream;

        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play();
          setCameraState('active');
          // Mulai loop scan throttled setelah kamera siap
          timerId = window.setTimeout(() => {
            void runScanTick();
          }, SCAN_INTERVAL_MS);
        }
      } catch {
        if (!active) return;
        setCameraState('error');
        setCameraError(
          'Izin kamera ditolak atau kamera tidak tersedia. Izinkan akses kamera di browser HP, atau scan langsung dengan aplikasi kamera bawaan HP Anda.'
        );
      }
    }

    void startCamera();

    return () => {
      active = false;
      if (timerId !== null) {
        window.clearTimeout(timerId);
      }
      if (stream) {
        const tracks = stream.getTracks();
        // Lepas kamera secara asinkron agar tidak memblokir frame klik saat berpindah halaman
        window.setTimeout(() => {
          tracks.forEach((t) => t.stop());
        }, 0);
      }
    };
  }, []);

  if (cameraState === 'error') {
    return (
      <div className="rounded-2xl border border-[#7A2E3F] bg-[#3D1822] p-6 text-center">
        <p className="text-sm font-bold text-[#FDA4AF]">Kamera Tidak Dapat Dibuka</p>
        <p className="mt-2 text-xs leading-relaxed text-[#FECDD3]">{cameraError}</p>
      </div>
    );
  }

  return (
    <div className="relative overflow-hidden rounded-3xl border border-[#294959] bg-[#050D12] shadow-2xl">
      <video
        ref={videoRef}
        playsInline
        muted
        className="aspect-[3/4] w-full object-cover sm:aspect-[4/3]"
      />
      <canvas ref={canvasRef} className="hidden" />

      {/* Viewfinder Reticle Overlay */}
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center p-6">
        <div className="h-56 w-56 rounded-3xl border-4 border-[#6EE7B7]/90 shadow-[0_0_0_9999px_rgba(5,13,18,0.62)]" />
        <p className="mt-5 rounded-full border border-[#294959] bg-[#091720]/90 px-4 py-1.5 text-xs font-semibold text-[#F4F9FC]">
          {cameraState === 'starting' ? 'Menyalakan kamera belakang...' : hintMsg}
        </p>
      </div>
    </div>
  );
}
