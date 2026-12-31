/**
 * @fileoverview Komponen Skeleton Handoff (Dark Ocean Shimmer) untuk transisi instan antar halaman.
 */

interface SkeletonProps {
  className?: string;
}

/**
 * Blok skeleton shimmer dasar yang mengikuti palet Luméa Dark Ocean.
 * @param props - Kelas Tailwind tambahan untuk ukuran dan radius.
 * @returns Elemen placeholder shimmer.
 */
export function SkeletonBlock({ className = 'h-4 w-full rounded-lg' }: SkeletonProps) {
  return <div aria-hidden="true" className={`ocean-skeleton ${className}`} />;
}

/**
 * Skeleton untuk 3 kartu KPI ringkas.
 * @param props - Jumlah kartu KPI (default 3).
 * @returns Grid kartu KPI dengan shimmer.
 */
export function KpiGridSkeleton({ count = 3 }: { count?: number }) {
  return (
    <div className="grid gap-3 sm:grid-cols-3" aria-busy="true" aria-label="Memuat ringkasan...">
      {Array.from({ length: count }).map((_, idx) => (
        <div key={idx} className="ocean-card-1 space-y-2.5 rounded-2xl p-4">
          <SkeletonBlock className="h-3 w-28 rounded-md" />
          <SkeletonBlock className="h-7 w-32 rounded-lg" />
          <SkeletonBlock className="h-2.5 w-24 rounded-md" />
        </div>
      ))}
    </div>
  );
}

/**
 * Skeleton untuk daftar baris rapat / riwayat / tabel.
 * @param props - Jumlah baris placeholder (default 4).
 * @returns Daftar baris shimmer.
 */
export function ListRowsSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-2.5" aria-busy="true" aria-label="Memuat daftar data...">
      {Array.from({ length: rows }).map((_, idx) => (
        <div
          key={idx}
          className="flex items-center justify-between gap-3 overflow-hidden rounded-2xl border border-[#234150] bg-[#08151D] px-4 py-3.5"
        >
          <div className="min-w-0 flex-1 space-y-2">
            <SkeletonBlock className="h-3.5 w-3/4 max-w-[180px] rounded-md" />
            <SkeletonBlock className="h-2.5 w-11/12 max-w-[230px] rounded-md" />
          </div>
          <SkeletonBlock className="h-7 w-16 shrink-0 rounded-xl sm:w-20" />
        </div>
      ))}
    </div>
  );
}

/**
 * Skeleton kartu sesi rapat yang cocok persis dengan struktur responsif `/dashboard/sessions`
 * (tombol aksi tersusun di bawah teks pada mobile, dan di kanan pada desktop).
 * @param props - Jumlah kartu placeholder (default 3).
 * @returns Daftar kartu sesi rapat shimmer.
 */
export function SessionCardsSkeleton({ count = 3 }: { count?: number }) {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Memuat daftar sesi rapat...">
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="ocean-card-2 overflow-hidden rounded-3xl p-4 sm:p-5"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex items-center gap-2">
                <SkeletonBlock className="h-4 w-44 max-w-[65%] rounded-md" />
                <SkeletonBlock className="h-5 w-16 shrink-0 rounded-full" />
              </div>
              <SkeletonBlock className="h-3 w-56 max-w-[85%] rounded-md" />
              <SkeletonBlock className="h-3 w-48 max-w-[75%] rounded-md" />
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <SkeletonBlock className="h-8 w-32 rounded-xl" />
              <SkeletonBlock className="h-8 w-20 rounded-xl" />
              <SkeletonBlock className="h-8 w-24 rounded-xl" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
