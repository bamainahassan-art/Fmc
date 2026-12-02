import crypto from 'crypto';

// Session & QR signing secret: uses env var if set, otherwise ephemeral random 32-byte key in memory
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

export function hashPassword(password: string, existingSalt?: string): { hash: string; salt: string } {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash: derived, salt };
}

export function verifyPassword(password: string, storedHash: string, salt: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(storedHash, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export interface PortalTokenPayload {
  uid: string;
  userId: number;
  email: string;
  role: string;
  iat: number;
  exp: number;
}

export function signPortalToken(
  payload: Omit<PortalTokenPayload, 'iat' | 'exp'>,
  ttlMinutes: number
): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const fullPayload: PortalTokenPayload = {
    ...payload,
    iat: nowSec,
    exp: nowSec + Math.max(5, ttlMinutes) * 60,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyPortalToken(token: string): PortalTokenPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [encoded, sig] = parts;
    const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as PortalTokenPayload;
    const nowSec = Math.floor(Date.now() / 1000);
    if (!payload.exp || payload.exp < nowSec) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export function generateQrCheckInToken(dutyDate: string, locationCode = 'FMCBK-MAIN'): string {
  const data = `${dutyDate}:${locationCode}`;
  const hmac = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(data)
    .digest('hex')
    .slice(0, 12)
    .toUpperCase();
  return `FMCBK|${dutyDate}|${locationCode}|${hmac}`;
}

export function verifyQrCheckInToken(token: string, validDates: string[]): { valid: boolean; locationCode?: string } {
  const trimmed = token.trim();
  const parts = trimmed.split('|');
  if (parts.length !== 4 || parts[0] !== 'FMCBK') {
    return { valid: false };
  }
  const [, dateStr, locationCode, sig] = parts;
  if (!validDates.includes(dateStr)) {
    return { valid: false };
  }
  const expected = generateQrCheckInToken(dateStr, locationCode);
  const expectedSig = expected.split('|')[3];
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { valid: false };
  }
  return { valid: true, locationCode };
}

export function generateRandomOtp(): string {
  return String(crypto.randomInt(100000, 999999));
}

export function hashToken(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

export function haversineDistanceMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

// Nigeria West Africa Time (UTC+1) helpers
export function getNigeriaDateString(date: Date = new Date()): string {
  const watMs = date.getTime() + 60 * 60 * 1000;
  return new Date(watMs).toISOString().slice(0, 10);
}

export function getNigeriaTimeString(date: Date = new Date()): string {
  const watMs = date.getTime() + 60 * 60 * 1000;
  return new Date(watMs).toISOString().slice(11, 16);
}

export function addDaysToDateString(dateStr: string, days: number): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function buildNigeriaDateTime(dateStr: string, timeHHMM: string): Date {
  // Africa/Lagos is UTC+01:00 permanently (no DST)
  return new Date(`${dateStr}T${timeHHMM}:00+01:00`);
}
