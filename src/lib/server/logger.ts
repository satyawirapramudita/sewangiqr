/**
 * @fileoverview Structured JSON Logger dengan penyensoran otomatis nilai rahasia (`[REDACTED]`).
 */

export type LogLevel = 'INFO' | 'WARN' | 'ERROR' | 'SECURITY';
const SENSITIVE_KEY_PATTERN = /(secret|password|token|key|pepper|authorization|cookie)/i;

/**
 * Menyensor properti sensitif agar tidak pernah bocor ke log server.
 * @param metadata - Objek konteks log.
 * @returns Objek aman bebas rahasia.
 */
function redactMetadata(metadata?: Record<string, unknown>): Record<string, unknown> {
  if (!metadata) return {};
  const safe: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(metadata)) {
    if (SENSITIVE_KEY_PATTERN.test(k)) {
      safe[k] = '[REDACTED]';
    } else if (v instanceof Error) {
      safe[k] = { name: v.name, message: v.message };
    } else {
      safe[k] = v;
    }
  }
  return safe;
}

/**
 * Mencetak structured JSON log ke stdout/stderr.
 * @param level - Tingkat keparahan log.
 * @param event - Kode kejadian.
 * @param metadata - Konteks tambahan.
 */
function writeLog(level: LogLevel, event: string, metadata?: Record<string, unknown>): void {
  const line = JSON.stringify({
    timestamp: new Date().toISOString(),
    service: 'qr-wanci-v2',
    level,
    event,
    ...redactMetadata(metadata),
  });
  if (level === 'ERROR' || level === 'SECURITY') console.error(line);
  else if (level === 'WARN') console.warn(line);
  else console.info(line);
}

export const logger = {
  info: (event: string, metadata?: Record<string, unknown>) => writeLog('INFO', event, metadata),
  warn: (event: string, metadata?: Record<string, unknown>) => writeLog('WARN', event, metadata),
  error: (event: string, metadata?: Record<string, unknown>) => writeLog('ERROR', event, metadata),
  security: (event: string, metadata?: Record<string, unknown>) =>
    writeLog('SECURITY', event, metadata),
};
