export const MINA_LOCALHOST_ONLY_MESSAGE =
  'ผู้ช่วย AI MR. Zettascale refacterเปิดให้ใช้งานเฉพาะบน localhost และสภาพแวดล้อมทดสอบนี้เท่านั้นครับ';

const AI_STUDIO_PREVIEW_HOST_RE = /^ais-(?:dev|pre)-[a-z0-9-]+\.[a-z0-9-]+\.run\.app$/i;

export function isMinaLocalhostAllowed(): boolean {
  if (typeof window === 'undefined') return false;
  const host = String(window.location?.hostname || '').trim().toLowerCase();
  if (host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]') {
    return true;
  }
  return AI_STUDIO_PREVIEW_HOST_RE.test(host);
}
