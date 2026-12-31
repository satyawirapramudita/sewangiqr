'use client';

/**
 * @fileoverview Komponen pemindai kamera HP (`QrCameraScanner`) berbasis WebRTC + `jsQR`.
 * Memaksa scan langsung dari layar Room Proyektor tanpa perlu mengetik token manual.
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
 * Komponen Kamera Belakang HP untuk memindai QR Dinamis QR-Wanci.
 * @param props - Callback `onScanSuccess` dan flag `paused`.
 * @returns Elemen viewfinder kamera mobile-first.
 */
export function QrCameraScanner({ onScanSuccess, paused = false }: QrCameraScannerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [cameraState, setCameraState] = useState<'starting' | 'active' | 'error'>('starting');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [hintMsg, setHintMsg] = useState<string>('Arahkan kamera ke QR Dinamis di layar Room');
  const lastDispatchedRef = useRef<string>('');

  useEffect(() => {
    let active = true;
    let stream: MediaStream | null = null;
    let rafId = 0;

    async function startCamera() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraState('error');
        setCameraError(
          'Browser ini tidak mendukung akses kamera langsung. Gunakan kamera bawaan HP Anda untuk scan QR proyektor.'
        );
        return;
      }

      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play();
          setCameraState('active');
        }
      } catch {
        if (!active) return;
        setCameraState('error');
        setCameraError(
          'Izin kamera ditolak atau kamera tidak tersedia. Izinkan akses kamera di browser HP, atau scan langsung dengan aplikasi kamera bawaan HP Anda.'
        );
      }
    }

    function scanFrame() {
      if (!active) return;
      if (!paused) {
        const video = videoRef.current;
        const canvas = canvasRef.current;
        if (video && canvas && video.readyState === video.HAVE_ENOUGH_DATA && video.videoWidth > 0) {
          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (ctx) {
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const code = jsQR(imgData.data, imgData.width, imgData.height, {
              inversionAttempts: 'dontInvert',
            });
            if (code?.data) {
              const payload = parseQrCheckinUrl(code.data);
              if (payload) {
                const key = `${payload.sessionId}:${payload.slot}`;
                if (lastDispatchedRef.current !== key) {
                  lastDispatchedRef.current = key;
                  onScanSuccess(payload);
                }
              } else {
                setHintMsg('QR terbaca, tapi bukan QR Presensi QR-Wanci.');
              }
            }
          }
        }
      }
      rafId = window.requestAnimationFrame(scanFrame);
    }

    void startCamera();
    rafId = window.requestAnimationFrame(scanFrame);

    return () => {
      active = false;
      window.cancelAnimationFrame(rafId);
      if (stream) {
        stream.getTracks().forEach((t) => t.stop());
      }
    };
  }, [onScanSuccess, paused]);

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
