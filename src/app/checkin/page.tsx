/**
 * @fileoverview Halaman Check-in `/checkin` (mendukung scan langsung kamera bawaan HP `?s=...&t=...&sig=...`).
 */

import { CheckinFlowClient } from '@/components/CheckinFlowClient';

/**
 * Halaman Check-in kompatibel penuh dengan QR proyektor eksternal.
 * @returns Komponen pemindai QR & Receipt.
 */
export default function CheckinPage() {
  return <CheckinFlowClient embeddedInShell={true} />;
}
