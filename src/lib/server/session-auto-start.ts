/**
 * @fileoverview Helper sinkronisasi otomatis status sesi rapat saat jam jadwal (`scheduled_start_at`) tiba.
 * Memastikan sesi `SCHEDULED` maupun `EARLY_CHECKIN` otomatis bertransisi ke `ACTIVE` dengan
 * `actual_start_at = scheduled_start_at` sehingga QR langsung muncul dan timer ROTG langsung berjalan.
 */

import type { AttendanceSessionRow } from '@/lib/domain/types';
import { notifySessionStarted } from './push-notifications';
import { createSupabaseAdminClient } from './supabase-server';

/**
 * Mengaktifkan satu sesi secara otomatis jika statusnya `SCHEDULED` atau `EARLY_CHECKIN`
 * dan waktu server saat ini sudah melewati atau tepat pada `scheduled_start_at`.
 *
 * @param session - Baris sesi rapat dari database.
 * @returns Baris sesi terbaru (sudah `ACTIVE` jika jadwal tiba, atau tetap seperti semula).
 */
export async function syncSessionAutoStartIfDue(
  session: AttendanceSessionRow
): Promise<AttendanceSessionRow> {
  if (session.status !== 'SCHEDULED' && session.status !== 'EARLY_CHECKIN') {
    return session;
  }

  const scheduledMs = new Date(session.scheduled_start_at).getTime();
  if (!Number.isFinite(scheduledMs) || Date.now() < scheduledMs) {
    return session;
  }

  const admin = createSupabaseAdminClient();
  const { data: activated } = await admin
    .from('attendance_sessions')
    .update({
      status: 'ACTIVE',
      actual_start_at: session.actual_start_at ?? session.scheduled_start_at,
    })
    .eq('id', session.id)
    .in('status', ['SCHEDULED', 'EARLY_CHECKIN'])
    .select('*')
    .maybeSingle<AttendanceSessionRow>();

  if (activated) {
    await notifySessionStarted({ id: activated.id, title: activated.title });
  }

  return activated ?? session;
}

/**
 * Memastikan seluruh sesi pada daftar yang sudah melewati `scheduled_start_at`
 * otomatis bertransisi ke `ACTIVE` secara paralel.
 *
 * @param sessions - Array baris sesi rapat.
 * @returns Array sesi terbaru yang sudah tersinkron.
 */
export async function syncManySessionsAutoStartIfDue(
  sessions: AttendanceSessionRow[]
): Promise<AttendanceSessionRow[]> {
  const nowMs = Date.now();
  const hasDue = sessions.some(
    (s) =>
      (s.status === 'SCHEDULED' || s.status === 'EARLY_CHECKIN') &&
      nowMs >= new Date(s.scheduled_start_at).getTime()
  );
  if (!hasDue) return sessions;

  return Promise.all(sessions.map((s) => syncSessionAutoStartIfDue(s)));
}
