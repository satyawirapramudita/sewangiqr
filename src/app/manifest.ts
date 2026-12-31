/**
 * @fileoverview Web App Manifest (PWA) Next.js 16.5 untuk Sewangi QR.
 * Memastikan shortcut Home Screen Android & iPhone selalu membuka `/dashboard`
 * dalam tampilan standalone (full-screen seperti aplikasi native).
 */

import type { MetadataRoute } from 'next';

/**
 * Mengembalikan konfigurasi Web App Manifest untuk instalasi shortcut HP.
 * @returns Objek MetadataRoute.Manifest.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Sewangi QR — Presensi Tim KKN',
    short_name: 'Sewangi QR',
    description:
      'Aplikasi presensi QR dinamis mobile-first untuk tim KKN dengan perhitungan ROTG otomatis dan rekap Google Sheets.',
    start_url: '/dashboard',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#0A161E',
    theme_color: '#0A161E',
    icons: [
      {
        src: '/sewangi-splash-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/sewangi-splash-1024.png',
        sizes: '1024x1024',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/sewangi-icon-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/apple-icon.png',
        sizes: '180x180',
        type: 'image/png',
      },
    ],
  };
}
