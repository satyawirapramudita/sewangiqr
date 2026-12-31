/**
 * @fileoverview Route-level Skeleton Handoff untuk seluruh halaman `/dashboard/*`.
 * Tampil instan saat perpindahan route sedang menyiapkan data server/chunk.
 */

import { KpiGridSkeleton, ListRowsSkeleton, SkeletonBlock } from '@/components/OceanSkeleton';

/**
 * Skeleton handoff standar area dashboard.
 * @returns Struktur shimmer Dark Ocean.
 */
export default function DashboardLoading() {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Memuat halaman...">
      <div className="space-y-2">
        <SkeletonBlock className="h-7 w-52 rounded-lg" />
        <SkeletonBlock className="h-3.5 w-72 max-w-full rounded-md" />
      </div>
      <KpiGridSkeleton count={3} />
      <div className="ocean-card-2 space-y-3 rounded-3xl p-5">
        <SkeletonBlock className="h-4 w-44 rounded-md" />
        <ListRowsSkeleton rows={4} />
      </div>
    </div>
  );
}
