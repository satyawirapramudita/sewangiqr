/**
 * @fileoverview Layanan pengiriman Web Push Notification (Desktop Browser & Mobile PWA)
 * menggunakan protokol W3C Web Push (VAPID) dengan pembersihan otomatis subscription kedaluwarsa.
 * Semua operasi dibungkus try/catch non-blocking agar tidak pernah mengganggu transaksi utama.
 */

import { metric } from '@vercel/functions';
import { sendNotification, setVapidDetails } from 'web-push';
import { getVapidEnvOrNull } from '@/lib/server/env';
import { logger } from '@/lib/server/logger';
import { createSupabaseAdminClient } from '@/lib/server/supabase-server';
import { formatJakartaDateTime, formatMonthLabelId, formatRupiah } from '@/lib/ui/formatters';

export type NotificationEventType =
  | 'SESSION_CREATED'
  | 'SESSION_STARTED'
  | 'SESSION_CLOSED'
  | 'SESSION_ALPHA_FINE'
  | 'DUES_MARKED_PAID';

export interface PushNotificationPayload {
  title: string;
  body: string;
  url: '/dashboard/sessions' | '/dashboard/dues';
  tag: string;
}

interface PushSubscriptionRow {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

let vapidConfiguredForKey: string | null = null;

/**
 * Menginisialisasi kredensial VAPID pada library `web-push` sekali per cold-start.
 * @returns `true` jika VAPID aktif, `false` jika belum dikonfigurasi di `.env`.
 */
function ensureVapidConfigured(): boolean {
  const vapid = getVapidEnvOrNull();
  if (!vapid) return false;
  if (vapidConfiguredForKey !== vapid.publicKey) {
    setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey);
    vapidConfiguredForKey = vapid.publicKey;
  }
  return true;
}

/**
 * Membangun payload notifikasi standar beserta URL deep-link sesuai tipe kejadian.
 * - Kejadian 1, 2, 3 (Rapat Baru, Rapat Dimulai, Rapat Selesai) -> `/dashboard/sessions`
 * - Kejadian 4, 5 (Alpha + Nominal Denda, Denda Lunas) -> `/dashboard/dues`
 *
 * @param type - Jenis pemicu notifikasi.
 * @param params - Data dinamis (judul rapat, jadwal, nominal denda, atau periode bulan).
 * @returns Objek `PushNotificationPayload` siap kirim.
 */
export function buildPushPayload(
  type: NotificationEventType,
  params: {
    sessionId?: string;
    sessionTitle?: string;
    scheduledStartAt?: string;
    rotgAmount?: number;
    periodMonth?: string;
  }
): PushNotificationPayload {
  const titleSafe = params.sessionTitle ?? 'Rapat Tim KKN';

  switch (type) {
    case 'SESSION_CREATED':
      return {
        title: 'Rapat Baru Dijadwalkan',
        body: `${titleSafe} • ${formatJakartaDateTime(params.scheduledStartAt)}`,
        url: '/dashboard/sessions',
        tag: `session-created-${params.sessionId ?? 'new'}`,
      };
    case 'SESSION_STARTED':
      return {
        title: 'Rapat Dimulai — Segera Presensi!',
        body: `${titleSafe} sedang berlangsung. Buka Sewangi QR untuk presensi.`,
        url: '/dashboard/sessions',
        tag: `session-started-${params.sessionId ?? 'active'}`,
      };
    case 'SESSION_CLOSED':
      return {
        title: 'Rapat Selesai',
        body: `${titleSafe} telah ditutup. Terima kasih atas kehadiran Anda.`,
        url: '/dashboard/sessions',
        tag: `session-closed-${params.sessionId ?? 'closed'}`,
      };
    case 'SESSION_ALPHA_FINE': {
      const amountText = formatRupiah(params.rotgAmount ?? 0);
      return {
        title: 'Rapat Selesai — Tidak Hadir (ALPHA)',
        body: `Anda tercatat ALPHA pada ${titleSafe}. Denda ROTG: ${amountText}.`,
        url: '/dashboard/dues',
        tag: `session-alpha-${params.sessionId ?? 'fine'}`,
      };
    }
    case 'DUES_MARKED_PAID': {
      const monthLabel = params.periodMonth
        ? formatMonthLabelId(params.periodMonth)
        : 'bulan ini';
      return {
        title: 'Denda ROTG Ditandai Lunas',
        body: `Bendahara telah menandai denda ROTG periode ${monthLabel} Anda lunas.`,
        url: '/dashboard/dues',
        tag: `dues-paid-${params.periodMonth ?? 'current'}`,
      };
    }
  }
}

/**
 * Mengirim Web Push Notification ke daftar `userIds` tertentu (atau semua anggota aktif jika `null`).
 * Otomatis menghapus subscription yang mengembalikan HTTP 404/410 (device/browser sudah unsubscribe).
 *
 * @param userIds - Daftar UUID penerima, atau `null` untuk broadcast ke seluruh akun aktif.
 * @param payload - Payload judul, isi, tag, dan URL tujuan notifikasi.
 * @param eventType - Label metrik low-cardinality.
 */
export async function sendPushToUsers(
  userIds: string[] | null,
  payload: PushNotificationPayload,
  eventType: NotificationEventType
): Promise<{ sent: number; failed: number; removed: number }> {
  if (!ensureVapidConfigured()) {
    logger.warn('PUSH_SKIPPED_VAPID_NOT_CONFIGURED', { eventType });
    return { sent: 0, failed: 0, removed: 0 };
  }

  if (userIds !== null && userIds.length === 0) {
    return { sent: 0, failed: 0, removed: 0 };
  }

  const startedAt = performance.now();
  try {
    const admin = createSupabaseAdminClient();
    let targetUserIds = userIds;

    if (targetUserIds === null) {
      const { data: activeProfiles, error: profileErr } = await admin
        .from('profiles')
        .select('id')
        .eq('is_active', true);

      if (profileErr || !activeProfiles?.length) {
        return { sent: 0, failed: 0, removed: 0 };
      }
      targetUserIds = (activeProfiles as Array<{ id: string }>).map((p) => p.id);
    }

    const { data: subs, error: subsErr } = await admin
      .from('push_subscriptions')
      .select('id, user_id, endpoint, p256dh, auth')
      .in('user_id', targetUserIds);

    if (subsErr) {
      logger.warn('PUSH_SUBSCRIPTIONS_QUERY_FAILED', { eventType, error: subsErr.message });
      return { sent: 0, failed: 0, removed: 0 };
    }

    const subscriptions = (subs ?? []) as PushSubscriptionRow[];
    if (subscriptions.length === 0) {
      return { sent: 0, failed: 0, removed: 0 };
    }

    const serialized = JSON.stringify(payload);
    const expiredIds: string[] = [];
    let sent = 0;
    let failed = 0;

    const results = await Promise.allSettled(
      subscriptions.map(async (sub) => {
        try {
          await sendNotification(
            {
              endpoint: sub.endpoint,
              keys: { p256dh: sub.p256dh, auth: sub.auth },
            },
            serialized,
            { TTL: 3600, urgency: 'high' }
          );
          return { status: 'sent' as const, id: sub.id };
        } catch (err) {
          const statusCode =
            typeof err === 'object' && err !== null && 'statusCode' in err
              ? Number((err as { statusCode?: unknown }).statusCode)
              : 0;
          if (statusCode === 404 || statusCode === 410) {
            return { status: 'expired' as const, id: sub.id };
          }
          return { status: 'failed' as const, id: sub.id, statusCode };
        }
      })
    );

    for (const r of results) {
      if (r.status === 'fulfilled') {
        if (r.value.status === 'sent') sent += 1;
        else if (r.value.status === 'expired') expiredIds.push(r.value.id);
        else failed += 1;
      } else {
        failed += 1;
      }
    }

    if (expiredIds.length > 0) {
      await admin.from('push_subscriptions').delete().in('id', expiredIds);
    }

    metric('push.notifications.sent', sent, { event: eventType, outcome: 'success' });
    if (failed > 0) {
      metric('push.notifications.sent', failed, { event: eventType, outcome: 'error' });
    }
    metric('push.notifications.duration_ms', performance.now() - startedAt, { event: eventType });

    logger.info('PUSH_DISPATCHED', {
      eventType,
      targetUsers: targetUserIds.length,
      subscriptions: subscriptions.length,
      sent,
      failed,
      removedExpired: expiredIds.length,
    });

    return { sent, failed, removed: expiredIds.length };
  } catch (err) {
    logger.error('PUSH_DISPATCH_EXCEPTION', { eventType, error: err });
    metric('push.notifications.sent', 1, { event: eventType, outcome: 'error' });
    return { sent: 0, failed: 1, removed: 0 };
  }
}

/**
 * Trigger 1: Notifikasi saat rapat baru dijadwalkan (broadcast ke semua anggota aktif).
 * @param session - Data ringkas sesi rapat baru.
 */
export async function notifySessionCreated(session: {
  id: string;
  title: string;
  scheduled_start_at: string;
}): Promise<void> {
  const payload = buildPushPayload('SESSION_CREATED', {
    sessionId: session.id,
    sessionTitle: session.title,
    scheduledStartAt: session.scheduled_start_at,
  });
  await sendPushToUsers(null, payload, 'SESSION_CREATED');
}

/**
 * Trigger 2: Notifikasi saat rapat dimulai / berstatus ACTIVE (broadcast ke semua anggota aktif).
 * @param session - Data ringkas sesi rapat yang dimulai.
 */
export async function notifySessionStarted(session: {
  id: string;
  title: string;
}): Promise<void> {
  const payload = buildPushPayload('SESSION_STARTED', {
    sessionId: session.id,
    sessionTitle: session.title,
  });
  await sendPushToUsers(null, payload, 'SESSION_STARTED');
}

/**
 * Trigger 3 & 4: Notifikasi saat rapat ditutup:
 * - Anggota hadir/izin menerima notifikasi "Rapat Selesai" -> `/dashboard/sessions`.
 * - Anggota tidak hadir (ALPHA) menerima notifikasi nominal denda ROTG -> `/dashboard/dues`.
 *
 * @param params - Informasi sesi, daftar ID anggota hadir/izin, dan daftar ALPHA beserta denda.
 */
export async function notifySessionClosedWithAlphas(params: {
  sessionId: string;
  sessionTitle: string;
  presentOrIzinUserIds: string[];
  alphaUserIds: string[];
  alphaRotgAmount: number;
}): Promise<void> {
  const tasks: Promise<unknown>[] = [];

  if (params.presentOrIzinUserIds.length > 0) {
    const closedPayload = buildPushPayload('SESSION_CLOSED', {
      sessionId: params.sessionId,
      sessionTitle: params.sessionTitle,
    });
    tasks.push(sendPushToUsers(params.presentOrIzinUserIds, closedPayload, 'SESSION_CLOSED'));
  }

  if (params.alphaUserIds.length > 0) {
    const alphaPayload = buildPushPayload('SESSION_ALPHA_FINE', {
      sessionId: params.sessionId,
      sessionTitle: params.sessionTitle,
      rotgAmount: params.alphaRotgAmount,
    });
    tasks.push(sendPushToUsers(params.alphaUserIds, alphaPayload, 'SESSION_ALPHA_FINE'));
  }

  await Promise.allSettled(tasks);
}

/**
 * Trigger 4 (Manual): Notifikasi saat PSDM menandai anggota sebagai ALPHA secara manual.
 * @param params - Target user, sesi rapat, dan nominal denda ROTG.
 */
export async function notifyManualAlphaFine(params: {
  userId: string;
  sessionId: string;
  sessionTitle: string;
  rotgAmount: number;
}): Promise<void> {
  const payload = buildPushPayload('SESSION_ALPHA_FINE', {
    sessionId: params.sessionId,
    sessionTitle: params.sessionTitle,
    rotgAmount: params.rotgAmount,
  });
  await sendPushToUsers([params.userId], payload, 'SESSION_ALPHA_FINE');
}

/**
 * Trigger 5: Notifikasi saat Bendahara menandai denda anggota LUNAS.
 * @param params - Target user dan periode bulan (`YYYY-MM`).
 */
export async function notifyDuesMarkedPaid(params: {
  userId: string;
  periodMonth: string;
}): Promise<void> {
  const payload = buildPushPayload('DUES_MARKED_PAID', {
    periodMonth: params.periodMonth,
  });
  await sendPushToUsers([params.userId], payload, 'DUES_MARKED_PAID');
}
