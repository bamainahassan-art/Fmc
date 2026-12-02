import { NextFunction, Request, Response } from 'express';
import { eq } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { staff, users } from '../db/schema.ts';
import { verifyPortalToken } from '../server/security.ts';

export type UserRole = 'SUPER_ADMIN' | 'HR_ADMIN' | 'HOD' | 'STAFF';

export interface AuthenticatedContext {
  userId: number;
  uid: string;
  email: string;
  fullName: string;
  role: UserRole;
  staffId: number | null;
  departmentId: number | null;
  unitId: number | null;
  staffCode: string | null;
  authSource: 'firebase' | 'portal';
}

export interface AuthRequest extends Request {
  auth?: AuthenticatedContext;
}

export async function resolveOrCreateFirebaseUser(uid: string, email: string, name?: string) {
  const normalizedEmail = email.toLowerCase().trim();
  const existingUsers = await db.select().from(users).where(eq(users.uid, uid));

  if (existingUsers.length > 0) {
    const existing = existingUsers[0];
    await db
      .update(users)
      .set({ lastLoginAt: new Date(), email: normalizedEmail })
      .where(eq(users.id, existing.id));
    return existing;
  }

  // Check if an account already exists with this email (e.g. seeded staff or pre-registered user)
  const byEmail = await db.select().from(users).where(eq(users.email, normalizedEmail));
  if (byEmail.length > 0) {
    const updated = await db
      .update(users)
      .set({ uid, lastLoginAt: new Date() })
      .where(eq(users.id, byEmail[0].id))
      .returning();
    return updated[0];
  }

  // Check if a staff profile exists matching this email
  const matchingStaff = await db
    .select()
    .from(staff)
    .where(eq(staff.officialEmail, normalizedEmail));

  // First user or institutional owner email gets SUPER_ADMIN
  const allUsers = await db.select({ id: users.id }).from(users);
  const hasSuperAdmin = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.role, 'SUPER_ADMIN'));

  const isPrimaryOwner =
    normalizedEmail === 'bamainahassan@gmail.com' ||
    allUsers.length === 0 ||
    hasSuperAdmin.length === 0;

  let linkedStaffId: number | null = matchingStaff[0]?.id ?? null;
  if (!linkedStaffId && isPrimaryOwner) {
    // Link primary owner to Chief Medical Director / Super Admin staff record if present
    const cmdStaff = await db
      .select()
      .from(staff)
      .where(eq(staff.staffCode, 'FMCBK/ADM/001'));
    if (cmdStaff[0]) {
      linkedStaffId = cmdStaff[0].id;
    }
  }

  const inserted = await db
    .insert(users)
    .values({
      uid,
      email: normalizedEmail,
      fullName: name || matchingStaff[0]?.fullName || normalizedEmail.split('@')[0],
      role: isPrimaryOwner ? 'SUPER_ADMIN' : 'STAFF',
      staffId: linkedStaffId,
      accountStatus: 'ACTIVE',
      lastLoginAt: new Date(),
    })
    .onConflictDoUpdate({
      target: users.uid,
      set: {
        email: normalizedEmail,
        lastLoginAt: new Date(),
      },
    })
    .returning();

  return inserted[0];
}

export const requireAuth = async (req: AuthRequest, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required. Please sign in.' });
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    return res.status(401).json({ error: 'Authentication token is missing.' });
  }

  try {
    let userRecord: typeof users.$inferSelect | undefined;
    let authSource: 'firebase' | 'portal' = 'portal';

    // First try portal HMAC token (3 parts for Firebase JWT vs 2 parts for portal HMAC token)
    if (token.split('.').length === 2) {
      const portalPayload = verifyPortalToken(token);
      if (!portalPayload) {
        return res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
      }
      const rows = await db.select().from(users).where(eq(users.id, portalPayload.userId));
      userRecord = rows[0];
      authSource = 'portal';
    } else {
      const decoded = await adminAuth.verifyIdToken(token);
      const email = decoded.email || `${decoded.uid}@fmcbk.gov.ng`;
      userRecord = await resolveOrCreateFirebaseUser(decoded.uid, email, decoded.name);
      authSource = 'firebase';
    }

    if (!userRecord || userRecord.accountStatus !== 'ACTIVE') {
      return res.status(403).json({ error: 'Account is inactive or not found.' });
    }

    let staffRecord: typeof staff.$inferSelect | undefined;
    if (userRecord.staffId) {
      const sRows = await db.select().from(staff).where(eq(staff.id, userRecord.staffId));
      staffRecord = sRows[0];
    }

    req.auth = {
      userId: userRecord.id,
      uid: userRecord.uid,
      email: userRecord.email,
      fullName: staffRecord?.fullName || userRecord.fullName,
      role: (userRecord.role as UserRole) || 'STAFF',
      staffId: staffRecord?.id ?? userRecord.staffId ?? null,
      departmentId: staffRecord?.departmentId ?? null,
      unitId: staffRecord?.unitId ?? null,
      staffCode: staffRecord?.staffCode ?? null,
      authSource,
    };

    next();
  } catch (error) {
    console.error('Authentication verification failed:', error);
    return res.status(401).json({ error: 'Unauthorized: Invalid or expired credentials.' });
  }
};

export const requireRoles = (...allowedRoles: UserRole[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.auth) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    if (!allowedRoles.includes(req.auth.role)) {
      return res.status(403).json({
        error: `Access restricted. Required role: ${allowedRoles.join(' or ')}.`,
      });
    }
    next();
  };
};
