/**
 * @fileoverview Halaman Scan QR Presensi di dalam Dashboard (`/dashboard/checkin`).
 * Berbagi `AppShellNav` (Floating Liquid Glass Header & Sliding Bottom Dock) sehingga
 * perpindahan antar tab berlangsung instan tanpa reload layout.
 */

import { CheckinFlowClient } from '@/components/CheckinFlowClient';

/**
 * Halaman Scan QR di dalam shell dashboard.
 * @returns Pemindai QR dengan Header & Footer Liquid Glass aktif.
 */
export default function DashboardCheckinPage() {
  return <CheckinFlowClient embeddedInShell={true} />;
}
