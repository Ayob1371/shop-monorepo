// JWT sign/verify — زندگی در هسته تا createContext بدون وابستگی معکوس
// توکن را تأیید کند؛ ماژول auth هم از همین‌جا import می‌کند (تک منبع حقیقت).
import { SignJWT, jwtVerify } from 'jose';

if (process.env.NODE_ENV === 'production' && !process.env.JWT_SECRET) {
  throw new Error('FATAL: JWT_SECRET must be set in production environment.');
}

const secret = new TextEncoder().encode(process.env.JWT_SECRET || 'dev-secret-change-me-in-production');

export interface SessionPayload {
  userId: string;
  sessionId: string;
  role: string;
  warehouseIds: string[];
  tokenVersion: number;
  actorId?: string; // در صورت جعل‌هویت (impersonation) پر می‌شود
}

export async function signToken(payload: SessionPayload, expiresAt: Date): Promise<string> {
  return await new SignJWT(payload as any)
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(expiresAt)
    .sign(secret);
}

export async function verifyToken(token: string): Promise<SessionPayload> {
  const { payload } = await jwtVerify(token, secret);
  return payload as unknown as SessionPayload;
}
