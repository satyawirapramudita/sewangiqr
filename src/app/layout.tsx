/**
 * @fileoverview Root Layout Next.js 16.5 untuk QR-Wanci v2.0 (Mobile-First + Layar Proyektor).
 */

import type { Metadata, Viewport } from 'next';
import { Inter, JetBrains_Mono } from 'next/font/google';
import './globals.css';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-jetbrains-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Sewangi QR — Presensi QR Dinamis & ROTG Tim KKN',
  description:
    'Aplikasi web presensi QR dinamis mobile-first untuk tim KKN dengan perhitungan ROTG otomatis, rekap Google Sheets, dan pelunasan iuran Bendahara.',
  appleWebApp: {
    capable: true,
    title: 'Sewangi QR',
    statusBarStyle: 'default',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  themeColor: '#0f172a',
};

/**
 * RootLayout membungkus seluruh halaman aplikasi QR-Wanci.
 * @param props - Children ReactNode.
 * @returns Elemen HTML root dengan font Inter & JetBrains Mono.
 */
export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="id" className={`${inter.variable} ${jetbrainsMono.variable}`} suppressHydrationWarning>
      <body
        suppressHydrationWarning
        className="min-h-screen bg-slate-50 text-slate-900 antialiased selection:bg-teal-200 selection:text-slate-900"
      >
        {children}
      </body>
    </html>
  );
}
