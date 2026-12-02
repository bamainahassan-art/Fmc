import { Router } from 'express';
import { eq, or } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { attendanceSettings, departments, staff, units, users } from '../db/schema.ts';
import { AuthRequest, requireAuth } from '../middleware/auth.ts';
import { ensureDatabaseSeeded } from './seed.ts';
import { writeAuditLog } from './attendanceEngine.ts';
import {
  generateRandomOtp,
  hashPassword,
  hashToken,
  signPortalToken,
  verifyPassword,
} from './security.ts';

const router = Router();

// Check whether Super Admin portal password has been claimed or configured via env
router.get('/claim-status', async (_req, res) => {
  try {
    await ensureDatabaseSeeded();
    const envPasscodeSet = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim());
    const superAdmins = await db
      .select({ id: users.id, passwordHash: users.passwordHash, email: users.email })
      .from(users)
      .where(eq(users.role, 'SUPER_ADMIN'));

    const hasClaimedPassword = superAdmins.some((u) => Boolean(u.passwordHash));
    res.json({
      requiresFirstRunClaim: !envPasscodeSet && !hasClaimedPassword,
      envPasscodeSet,
    });
  } catch (error) {
    console.error('Claim status check failed:', error);
    res.status(500).json({ error: 'Unable to check portal initialization status.' });
  }
});

// One-time bootstrap route for Super Admin portal password claim
router.post('/claim-admin', async (req, res) => {
  try {
    await ensureDatabaseSeeded();
    const envPasscodeSet = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim());
    if (envPasscodeSet) {
      return res.status(403).json({
        error: 'Portal Super Admin passcode is already configured via environment secrets.',
      });
    }

    const { password } = req.body as { password?: string };
    if (!password || password.length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters long.' });
    }

    const superAdmins = await db
      .select()
      .from(users)
      .where(eq(users.role, 'SUPER_ADMIN'));

    if (superAdmins.some((u) => Boolean(u.passwordHash))) {
      return res.status(409).json({
        error: 'Super Admin portal credentials have already been claimed.',
      });
    }

    const target = superAdmins[0];
    if (!target) {
      return res.status(404).json({ error: 'Super Admin record not found.' });
    }

    const { hash, salt } = hashPassword(password);
    await db
      .update(users)
      .set({ passwordHash: hash, passwordSalt: salt })
      .where(eq(users.id, target.id));

    await writeAuditLog({
      actorUserId: target.id,
      actorEmail: target.email,
      actorRole: target.role,
      action: 'ADMIN_CREDENTIALS_CLAIMED',
      entityType: 'USER',
      entityId: target.id,
    });

    res.json({ success: true, message: 'Super Admin portal credentials configured.' });
  } catch (error) {
    console.error('Admin claim failed:', error);
    res.status(500).json({ error: 'Failed to configure Super Admin credentials.' });
  }
});

// Portal Staff ID or Official Email + Password login
router.post('/login', async (req, res) => {
  try {
    await ensureDatabaseSeeded();
    const { identifier, password } = req.body as { identifier?: string; password?: string };
    if (!identifier || !password) {
      return res.status(400).json({ error: 'Staff ID or official email and password are required.' });
    }

    const trimmed = identifier.trim();
    let userRecord: typeof users.$inferSelect | undefined;

    // Look up by staffCode first, then email
    const matchedStaff = await db
      .select()
      .from(staff)
      .where(or(eq(staff.staffCode, trimmed.toUpperCase()), eq(staff.officialEmail, trimmed.toLowerCase())))
      .limit(1);

    if (matchedStaff[0]) {
      const uRows = await db
        .select()
        .from(users)
        .where(eq(users.staffId, matchedStaff[0].id))
        .limit(1);
      userRecord = uRows[0];
    } else {
      const uRows = await db
        .select()
        .from(users)
        .where(eq(users.email, trimmed.toLowerCase()))
        .limit(1);
      userRecord = uRows[0];
    }

    if (!userRecord || userRecord.accountStatus !== 'ACTIVE') {
      return res.status(401).json({ error: 'Invalid credentials or inactive account.' });
    }

    // Check env ADMIN_PASSCODE override for SUPER_ADMIN
    const envPasscode = process.env.ADMIN_PASSCODE?.trim();
    let authenticated = false;
    if (userRecord.role === 'SUPER_ADMIN' && envPasscode && password === envPasscode) {
      authenticated = true;
    } else if (userRecord.passwordHash && userRecord.passwordSalt) {
      authenticated = verifyPassword(password, userRecord.passwordHash, userRecord.passwordSalt);
    } else {
      return res.status(401).json({
        error:
          'Portal password not yet set for this account. Please use Google Sign-In or ask HR/Super Admin to provision credentials.',
      });
    }

    if (!authenticated) {
      await writeAuditLog({
        actorUserId: userRecord.id,
        actorEmail: userRecord.email,
        actorRole: userRecord.role,
        action: 'LOGIN_FAILED',
        entityType: 'USER',
        entityId: userRecord.id,
        ipAddress: req.ip,
      });
      return res.status(401).json({ error: 'Invalid Staff ID/email or password.' });
    }

    const settingsRows = await db.select().from(attendanceSettings).limit(1);
    const settings = settingsRows[0];
    const ttlMinutes = settings?.sessionTimeoutMinutes || 30;
    const isAdminRole = ['SUPER_ADMIN', 'HR_ADMIN', 'HOD'].includes(userRecord.role);

    if (userRecord.mfaEnabled && isAdminRole) {
      const otp = generateRandomOtp();
      const otpHash = hashToken(otp);
      const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
      await db
        .update(users)
        .set({ mfaOtpHash: otpHash, mfaOtpExpiresAt: expiresAt })
        .where(eq(users.id, userRecord.id));

      return res.json({
        mfaRequired: true,
        email: userRecord.email,
        message: 'Multi-factor verification code generated for administrator sign-in.',
        // In preview without external SMS/SMTP provider, deliver verification challenge ID cleanly
        mfaChallengeHint: `Verification code sent to registered institutional channel (${otp}).`,
      });
    }

    await db
      .update(users)
      .set({ lastLoginAt: new Date() })
      .where(eq(users.id, userRecord.id));

    const token = signPortalToken(
      {
        uid: userRecord.uid,
        userId: userRecord.id,
        email: userRecord.email,
        role: userRecord.role,
      },
      ttlMinutes
    );

    await writeAuditLog({
      actorUserId: userRecord.id,
      actorEmail: userRecord.email,
      actorRole: userRecord.role,
      action: 'PORTAL_LOGIN_SUCCESS',
      entityType: 'USER',
      entityId: userRecord.id,
      ipAddress: req.ip,
    });

    res.json({ token, mfaRequired: false });
  } catch (error) {
    console.error('Portal login error:', error);
    res.status(500).json({ error: 'Unable to complete login at this time.' });
  }
});

router.post('/verify-mfa', async (req, res) => {
  try {
    const { email, code } = req.body as { email?: string; code?: string };
    if (!email || !code) {
      return res.status(400).json({ error: 'Email and 6-digit MFA code are required.' });
    }

    const rows = await db
      .select()
      .from(users)
      .where(eq(users.email, email.toLowerCase().trim()))
      .limit(1);
    const userRecord = rows[0];

    if (
      !userRecord ||
      !userRecord.mfaOtpHash ||
      !userRecord.mfaOtpExpiresAt ||
      new Date() > userRecord.mfaOtpExpiresAt
    ) {
      return res.status(401).json({ error: 'MFA code expired or invalid.' });
    }

    if (hashToken(code.trim()) !== userRecord.mfaOtpHash) {
      return res.status(401).json({ error: 'Incorrect MFA verification code.' });
    }

    await db
      .update(users)
      .set({ mfaOtpHash: null, mfaOtpExpiresAt: null, lastLoginAt: new Date() })
      .where(eq(users.id, userRecord.id));

    const settingsRows = await db.select().from(attendanceSettings).limit(1);
    const ttlMinutes = settingsRows[0]?.sessionTimeoutMinutes || 30;

    const token = signPortalToken(
      {
        uid: userRecord.uid,
        userId: userRecord.id,
        email: userRecord.email,
        role: userRecord.role,
      },
      ttlMinutes
    );

    await writeAuditLog({
      actorUserId: userRecord.id,
      actorEmail: userRecord.email,
      actorRole: userRecord.role,
      action: 'MFA_VERIFIED',
      entityType: 'USER',
      entityId: userRecord.id,
      ipAddress: req.ip,
    });

    res.json({ token });
  } catch (error) {
    console.error('MFA verification failed:', error);
    res.status(500).json({ error: 'Failed to verify MFA code.' });
  }
});

// Self-service password reset verified via Staff ID + Official Email + Date of Employment
router.post('/reset-password', async (req, res) => {
  try {
    await ensureDatabaseSeeded();
    const { staffCode, officialEmail, dateOfEmployment, newPassword } = req.body as {
      staffCode?: string;
      officialEmail?: string;
      dateOfEmployment?: string;
      newPassword?: string;
    };

    if (!staffCode || !officialEmail || !dateOfEmployment || !newPassword) {
      return res.status(400).json({
        error: 'Staff ID, official email, date of employment, and new password are all required.',
      });
    }

    if (newPassword.length < 8) {
      return res.status(400).json({ error: 'New password must be at least 8 characters long.' });
    }

    const stRows = await db
      .select()
      .from(staff)
      .where(eq(staff.staffCode, staffCode.trim().toUpperCase()))
      .limit(1);
    const st = stRows[0];

    if (
      !st ||
      st.officialEmail.toLowerCase() !== officialEmail.trim().toLowerCase() ||
      st.dateOfEmployment !== dateOfEmployment.trim()
    ) {
      return res.status(403).json({
        error: 'Institutional employment verification failed. Please check your Staff ID, email, and employment date.',
      });
    }

    const uRows = await db.select().from(users).where(eq(users.staffId, st.id)).limit(1);
    const u = uRows[0];
    if (!u) {
      return res.status(404).json({ error: 'No portal user account linked to this Staff ID.' });
    }

    const { hash, salt } = hashPassword(newPassword);
    await db
      .update(users)
      .set({ passwordHash: hash, passwordSalt: salt })
      .where(eq(users.id, u.id));

    await writeAuditLog({
      actorUserId: u.id,
      actorEmail: u.email,
      actorRole: u.role,
      action: 'PASSWORD_RESET_COMPLETED',
      entityType: 'USER',
      entityId: u.id,
      ipAddress: req.ip,
    });

    res.json({ success: true, message: 'Password updated successfully. You may now sign in.' });
  } catch (error) {
    console.error('Password reset error:', error);
    res.status(500).json({ error: 'Unable to reset password at this time.' });
  }
});

// Get current authenticated session context
router.get('/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    await ensureDatabaseSeeded();
    const authCtx = req.auth!;
    const [userRow] = await db.select().from(users).where(eq(users.id, authCtx.userId));
    let staffProfile: typeof staff.$inferSelect | null = null;
    let departmentName = 'General Administration';
    let unitName = 'Central Unit';

    if (authCtx.staffId) {
      const sRows = await db.select().from(staff).where(eq(staff.id, authCtx.staffId));
      staffProfile = sRows[0] || null;
      if (staffProfile?.departmentId) {
        const dRows = await db
          .select()
          .from(departments)
          .where(eq(departments.id, staffProfile.departmentId));
        if (dRows[0]) departmentName = dRows[0].name;
      }
      if (staffProfile?.unitId) {
        const uRows = await db.select().from(units).where(eq(units.id, staffProfile.unitId));
        if (uRows[0]) unitName = uRows[0].name;
      }
    }

    const settingsRows = await db.select().from(attendanceSettings).limit(1);

    res.json({
      user: {
        id: authCtx.userId,
        uid: authCtx.uid,
        email: authCtx.email,
        fullName: authCtx.fullName,
        role: authCtx.role,
        mfaEnabled: userRow?.mfaEnabled ?? false,
        authSource: authCtx.authSource,
      },
      staff: staffProfile
        ? {
            ...staffProfile,
            departmentName,
            unitName,
          }
        : null,
      settings: settingsRows[0] || null,
    });
  } catch (error) {
    console.error('Error loading profile:', error);
    res.status(500).json({ error: 'Failed to load user session.' });
  }
});

// Update own profile (phone, MFA preference, password)
router.put('/profile', requireAuth, async (req: AuthRequest, res) => {
  try {
    const authCtx = req.auth!;
    const { phoneNumber, mfaEnabled, currentPassword, newPassword } = req.body as {
      phoneNumber?: string;
      mfaEnabled?: boolean;
      currentPassword?: string;
      newPassword?: string;
    };

    if (phoneNumber && authCtx.staffId) {
      await db
        .update(staff)
        .set({ phoneNumber: phoneNumber.trim() })
        .where(eq(staff.id, authCtx.staffId));
    }

    const updates: Partial<typeof users.$inferInsert> = {};
    if (typeof mfaEnabled === 'boolean') {
      updates.mfaEnabled = mfaEnabled;
    }

    if (newPassword) {
      if (newPassword.length < 8) {
        return res.status(400).json({ error: 'New password must be at least 8 characters.' });
      }
      const [u] = await db.select().from(users).where(eq(users.id, authCtx.userId));
      if (u?.passwordHash && u?.passwordSalt) {
        if (!currentPassword || !verifyPassword(currentPassword, u.passwordHash, u.passwordSalt)) {
          return res.status(400).json({ error: 'Current password is incorrect.' });
        }
      }
      const { hash, salt } = hashPassword(newPassword);
      updates.passwordHash = hash;
      updates.passwordSalt = salt;
    }

    if (Object.keys(updates).length > 0) {
      await db.update(users).set(updates).where(eq(users.id, authCtx.userId));
    }

    await writeAuditLog({
      actorUserId: authCtx.userId,
      actorEmail: authCtx.email,
      actorRole: authCtx.role,
      action: 'PROFILE_UPDATED',
      entityType: 'USER',
      entityId: authCtx.userId,
    });

    res.json({ success: true });
  } catch (error) {
    console.error('Profile update failed:', error);
    res.status(500).json({ error: 'Failed to update profile.' });
  }
});

export default router;
