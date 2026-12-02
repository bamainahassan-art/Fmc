import { Router } from 'express';
import { and, desc, eq, gte, inArray, lte } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  attendance,
  attendanceCorrections,
  attendanceSettings,
  auditLogs,
  departments,
  holidays,
  leaveRequests,
  notifications,
  shiftAssignments,
  shiftReplacementRecords,
  shiftRotationRules,
  shiftSwapRequests,
  shifts,
  staff,
  staffRestDays,
  units,
  users,
} from '../db/schema.ts';
import { AuthRequest, requireAuth, requireRoles } from '../middleware/auth.ts';
import {
  createNotification,
  evaluateSwapEligibility,
  performStaffCheckIn,
  performStaffCheckOut,
  resolveShiftAssignmentForNow,
  runRotationRuleEngine,
  writeAuditLog,
} from './attendanceEngine.ts';
import { ensureDatabaseSeeded } from './seed.ts';
import {
  addDaysToDateString,
  generateQrCheckInToken,
  getNigeriaDateString,
  hashPassword,
} from './security.ts';

const router = Router();

// All routes require authentication and ensure DB is seeded lazily
router.use(requireAuth);
router.use(async (_req, _res, next) => {
  try {
    await ensureDatabaseSeeded();
    next();
  } catch (err) {
    console.error('Database initialization error:', err);
    next(err);
  }
});

// ==================== DASHBOARDS ====================

router.get('/dashboard/staff', async (req: AuthRequest, res) => {
  try {
    const authCtx = req.auth!;
    const targetStaffId = req.query.staffId
      ? Number(req.query.staffId)
      : authCtx.staffId;

    if (!targetStaffId) {
      return res.json({
        unlinkedAccount: true,
        serverTime: new Date().toISOString(),
      });
    }

    const now = new Date();
    const todayStr = getNigeriaDateString(now);
    const monthStart = `${todayStr.slice(0, 7)}-01`;
    const next14Days = addDaysToDateString(todayStr, 14);

    const [staffRow] = await db.select().from(staff).where(eq(staff.id, targetStaffId));
    const allShifts = await db.select().from(shifts);
    const shiftMap = Object.fromEntries(allShifts.map((s) => [s.id, s]));

    const { assignment: todayAssignment, existingAttendance: todayAttendance } =
      await resolveShiftAssignmentForNow(targetStaffId, now);

    const upcomingAssignments = await db
      .select()
      .from(shiftAssignments)
      .where(
        and(
          eq(shiftAssignments.staffId, targetStaffId),
          gte(shiftAssignments.dutyDate, todayStr),
          lte(shiftAssignments.dutyDate, next14Days)
        )
      )
      .orderBy(shiftAssignments.dutyDate);

    const upcomingRestDays = await db
      .select()
      .from(staffRestDays)
      .where(
        and(
          eq(staffRestDays.staffId, targetStaffId),
          gte(staffRestDays.restDate, todayStr),
          lte(staffRestDays.restDate, next14Days)
        )
      )
      .orderBy(staffRestDays.restDate);

    const monthlyAttendance = await db
      .select()
      .from(attendance)
      .where(
        and(
          eq(attendance.staffId, targetStaffId),
          gte(attendance.dutyDate, monthStart),
          lte(attendance.dutyDate, todayStr)
        )
      )
      .orderBy(desc(attendance.dutyDate));

    const totalMonthRecords = monthlyAttendance.length;
    const attendedCount = monthlyAttendance.filter((a) =>
      ['PRESENT', 'LATE', 'ON_DUTY'].includes(a.status)
    ).length;
    const lateCount = monthlyAttendance.filter((a) => a.status === 'LATE' || a.lateMinutes > 0).length;
    const absentCount = monthlyAttendance.filter((a) => a.status === 'ABSENT').length;
    const monthlyAttendancePct =
      totalMonthRecords > 0 ? Math.round((attendedCount / totalMonthRecords) * 100) : 100;

    const nextDuty = upcomingAssignments.find(
      (a) => a.dutyDate > (todayAssignment?.dutyDate || todayStr)
    );

    res.json({
      serverTime: now.toISOString(),
      todayDate: todayStr,
      staff: staffRow || null,
      todayAssignment: todayAssignment
        ? { ...todayAssignment, shiftName: shiftMap[todayAssignment.shiftId]?.name || 'Assigned Shift' }
        : null,
      todayAttendance,
      nextDuty: nextDuty
        ? { ...nextDuty, shiftName: shiftMap[nextDuty.shiftId]?.name || 'Shift' }
        : null,
      upcomingShifts: upcomingAssignments.map((a) => ({
        ...a,
        shiftName: shiftMap[a.shiftId]?.name || 'Shift',
        shiftType: shiftMap[a.shiftId]?.shiftType || 'GENERAL',
        colorHex: shiftMap[a.shiftId]?.colorHex || '#0B2A4A',
      })),
      restDays: upcomingRestDays,
      metrics: {
        monthlyAttendancePct,
        lateArrivals: lateCount,
        absences: absentCount,
        totalShiftsThisMonth: totalMonthRecords,
        annualLeaveBalance: staffRow?.annualLeaveBalance ?? 30,
        casualLeaveBalance: staffRow?.casualLeaveBalance ?? 7,
        sickLeaveBalance: staffRow?.sickLeaveBalance ?? 14,
      },
    });
  } catch (error) {
    console.error('Staff dashboard error:', error);
    res.status(500).json({ error: 'Failed to load staff dashboard.' });
  }
});

router.get('/dashboard/admin', requireRoles('SUPER_ADMIN', 'HR_ADMIN', 'HOD'), async (req: AuthRequest, res) => {
  try {
    const authCtx = req.auth!;
    const deptFilterId =
      authCtx.role === 'HOD'
        ? authCtx.departmentId
        : req.query.departmentId
        ? Number(req.query.departmentId)
        : null;

    const todayStr = getNigeriaDateString();
    const sixDaysAgo = addDaysToDateString(todayStr, -6);

    const allDepts = await db.select().from(departments);
    const deptMap = Object.fromEntries(allDepts.map((d) => [d.id, d.name]));
    const allShifts = await db.select().from(shifts);
    const shiftMap = Object.fromEntries(allShifts.map((s) => [s.id, s]));

    const staffList = deptFilterId
      ? await db.select().from(staff).where(eq(staff.departmentId, deptFilterId))
      : await db.select().from(staff);
    const activeStaff = staffList.filter((s) => s.accountStatus === 'ACTIVE');
    const staffIds = activeStaff.map((s) => s.id);

    const todayAssignments =
      staffIds.length > 0
        ? await db
            .select()
            .from(shiftAssignments)
            .where(and(eq(shiftAssignments.dutyDate, todayStr), inArray(shiftAssignments.staffId, staffIds)))
        : [];

    const recentAttendance =
      staffIds.length > 0
        ? await db
            .select()
            .from(attendance)
            .where(
              and(
                gte(attendance.dutyDate, sixDaysAgo),
                lte(attendance.dutyDate, todayStr),
                inArray(attendance.staffId, staffIds)
              )
            )
        : [];

    const todayAttendance = recentAttendance.filter((a) => a.dutyDate === todayStr);
    const todayApprovedLeaves =
      staffIds.length > 0
        ? await db
            .select()
            .from(leaveRequests)
            .where(
              and(
                eq(leaveRequests.status, 'APPROVED'),
                lte(leaveRequests.startDate, todayStr),
                gte(leaveRequests.endDate, todayStr),
                inArray(leaveRequests.staffId, staffIds)
              )
            )
        : [];

    const presentToday = todayAttendance.filter((a) =>
      ['PRESENT', 'ON_DUTY', 'LATE'].includes(a.status)
    ).length;
    const lateToday = todayAttendance.filter((a) => a.status === 'LATE' || a.lateMinutes > 0).length;
    const onDutyNow = todayAttendance.filter((a) => a.checkInTime && !a.checkOutTime).length;
    const absentToday = todayAttendance.filter((a) => a.status === 'ABSENT').length;
    const onLeaveToday = todayApprovedLeaves.length;

    const nightShiftIds = allShifts.filter((s) => s.shiftType === 'NIGHT').map((s) => s.id);
    const onNightShiftToday = todayAssignments.filter((a) =>
      nightShiftIds.includes(a.shiftId)
    ).length;

    const checkedInStaffSet = new Set(todayAttendance.map((a) => a.staffId));
    const yetToCheckIn = todayAssignments.filter((a) => !checkedInStaffSet.has(a.staffId)).length;

    const assignedStaffSet = new Set(todayAssignments.map((a) => a.staffId));
    const unassignedStaff = activeStaff.filter((s) => !assignedStaffSet.has(s.id)).length;

    // Daily trend over last 7 days
    const dailyTrend = [];
    for (let offset = -6; offset <= 0; offset++) {
      const d = addDaysToDateString(todayStr, offset);
      const dayRecs = recentAttendance.filter((a) => a.dutyDate === d);
      dailyTrend.push({
        date: d.slice(5),
        present: dayRecs.filter((a) => ['PRESENT', 'ON_DUTY'].includes(a.status)).length,
        late: dayRecs.filter((a) => a.status === 'LATE').length,
        absent: dayRecs.filter((a) => a.status === 'ABSENT').length,
        overtimeHours: Math.round(
          (dayRecs.reduce((sum, a) => sum + (a.overtimeMinutes || 0), 0) / 60) * 10
        ) / 10,
      });
    }

    // Departmental attendance breakdown
    const deptStats = allDepts
      .filter((d) => !deptFilterId || d.id === deptFilterId)
      .map((d) => {
        const dStaff = activeStaff.filter((s) => s.departmentId === d.id);
        const dIds = new Set(dStaff.map((s) => s.id));
        const dAtt = recentAttendance.filter((a) => dIds.has(a.staffId));
        const presentCount = dAtt.filter((a) => ['PRESENT', 'ON_DUTY', 'LATE'].includes(a.status)).length;
        const rate = dAtt.length > 0 ? Math.round((presentCount / dAtt.length) * 100) : 100;
        return {
          departmentId: d.id,
          department: d.code,
          departmentName: d.name,
          totalStaff: dStaff.length,
          presentCount,
          lateCount: dAtt.filter((a) => a.status === 'LATE').length,
          absentCount: dAtt.filter((a) => a.status === 'ABSENT').length,
          attendanceRate: rate,
          overtimeHours: Math.round(
            (dAtt.reduce((sum, a) => sum + (a.overtimeMinutes || 0), 0) / 60) * 10
          ) / 10,
        };
      });

    // Shift distribution today
    const shiftDistribution = allShifts.map((sh) => ({
      name: sh.name,
      shiftType: sh.shiftType,
      count: todayAssignments.filter((a) => a.shiftId === sh.id).length,
      color: sh.colorHex,
    }));

    // Pending approvals count
    const pendingLeaves = await db
      .select({ id: leaveRequests.id })
      .from(leaveRequests)
      .where(inArray(leaveRequests.status, ['PENDING_HOD', 'PENDING_HR']));
    const pendingSwaps = await db
      .select({ id: shiftSwapRequests.id })
      .from(shiftSwapRequests)
      .where(eq(shiftSwapRequests.status, 'PENDING_HOD'));
    const pendingCorrections = await db
      .select({ id: attendanceCorrections.id })
      .from(attendanceCorrections)
      .where(eq(attendanceCorrections.status, 'PENDING'));

    res.json({
      todayDate: todayStr,
      kpis: {
        totalRegisteredStaff: activeStaff.length,
        presentToday,
        absentToday,
        onDutyNow,
        onNightShiftToday,
        lateToday,
        onLeaveToday,
        yetToCheckIn,
        unassignedStaff,
        pendingApprovals: pendingLeaves.length + pendingSwaps.length + pendingCorrections.length,
      },
      charts: {
        dailyTrend,
        deptStats,
        shiftDistribution,
      },
      todayRosterPreview: todayAssignments.slice(0, 12).map((a) => {
        const st = activeStaff.find((s) => s.id === a.staffId);
        const att = todayAttendance.find((x) => x.staffId === a.staffId);
        return {
          staffId: a.staffId,
          staffCode: st?.staffCode || '',
          fullName: st?.fullName || '',
          department: st?.departmentId ? deptMap[st.departmentId] || '' : '',
          shiftName: shiftMap[a.shiftId]?.name || '',
          startTime: a.startTime,
          endTime: a.endTime,
          attendanceStatus: att?.status || 'YET_TO_CHECK_IN',
          checkInTime: att?.checkInTime || null,
        };
      }),
    });
  } catch (error) {
    console.error('Admin dashboard error:', error);
    res.status(500).json({ error: 'Failed to load administrative dashboard.' });
  }
});

// ==================== ATTENDANCE CHECK-IN / OUT & HISTORY ====================

router.get('/attendance/qr-token', async (req: AuthRequest, res) => {
  const todayStr = getNigeriaDateString();
  const locationCode = (req.query.locationCode as string) || 'FMCBK-MAIN';
  const token = generateQrCheckInToken(todayStr, locationCode);
  res.json({ dutyDate: todayStr, locationCode, token });
});

router.post('/attendance/check-in', async (req: AuthRequest, res) => {
  try {
    const authCtx = req.auth!;
    if (!authCtx.staffId) {
      return res.status(400).json({ error: 'Your user account is not linked to a staff profile.' });
    }
    const { method = 'GPS', lat, lng, qrToken, deviceInfo, notes } = req.body as {
      method?: 'GPS' | 'QR' | 'MANUAL' | 'BIOMETRIC';
      lat?: number;
      lng?: number;
      qrToken?: string;
      deviceInfo?: string;
      notes?: string;
    };

    const record = await performStaffCheckIn({
      staffId: authCtx.staffId,
      userId: authCtx.userId,
      method,
      lat,
      lng,
      qrToken,
      deviceInfo: deviceInfo || req.headers['user-agent'] || '',
      notes,
    });

    await writeAuditLog({
      actorUserId: authCtx.userId,
      actorEmail: authCtx.email,
      actorRole: authCtx.role,
      action: 'STAFF_CHECK_IN',
      entityType: 'ATTENDANCE',
      entityId: record.id,
      details: { method, status: record.status, lateMinutes: record.lateMinutes },
      ipAddress: req.ip,
    });

    res.json(record);
  } catch (error: any) {
    const msg = error?.message || 'Check-in failed.';
    if (msg.startsWith('DUPLICATE_CHECK_IN')) return res.status(409).json({ error: msg });
    if (
      msg.startsWith('OUTSIDE_GEOFENCE') ||
      msg.startsWith('GPS_REQUIRED') ||
      msg.startsWith('INVALID_QR') ||
      msg.startsWith('ON_LEAVE')
    ) {
      return res.status(400).json({ error: msg });
    }
    console.error('Check-in error:', error);
    res.status(500).json({ error: 'Check-in failed due to a server error.' });
  }
});

router.post('/attendance/check-out', async (req: AuthRequest, res) => {
  try {
    const authCtx = req.auth!;
    if (!authCtx.staffId) {
      return res.status(400).json({ error: 'Your user account is not linked to a staff profile.' });
    }
    const { lat, lng, notes } = req.body as { lat?: number; lng?: number; notes?: string };
    const updated = await performStaffCheckOut({
      staffId: authCtx.staffId,
      userId: authCtx.userId,
      lat,
      lng,
      notes,
    });

    await writeAuditLog({
      actorUserId: authCtx.userId,
      actorEmail: authCtx.email,
      actorRole: authCtx.role,
      action: 'STAFF_CHECK_OUT',
      entityType: 'ATTENDANCE',
      entityId: updated.id,
      details: {
        workingMinutes: updated.workingMinutes,
        overtimeMinutes: updated.overtimeMinutes,
        earlyDepartureMinutes: updated.earlyDepartureMinutes,
      },
      ipAddress: req.ip,
    });

    res.json(updated);
  } catch (error: any) {
    const msg = error?.message || 'Check-out failed.';
    if (msg.startsWith('NO_ACTIVE_CHECKIN') || msg.startsWith('ALREADY_CHECKED_OUT')) {
      return res.status(400).json({ error: msg });
    }
    console.error('Check-out error:', error);
    res.status(500).json({ error: 'Check-out failed due to a server error.' });
  }
});

router.get('/attendance/history', async (req: AuthRequest, res) => {
  try {
    const authCtx = req.auth!;
    const fromDate = (req.query.from as string) || addDaysToDateString(getNigeriaDateString(), -30);
    const toDate = (req.query.to as string) || getNigeriaDateString();
    const statusFilter = req.query.status as string | undefined;
    const deptFilter = req.query.departmentId ? Number(req.query.departmentId) : undefined;
    const requestedStaffId = req.query.staffId ? Number(req.query.staffId) : undefined;

    const allStaff = await db.select().from(staff);
    const allDepts = await db.select().from(departments);
    const allShifts = await db.select().from(shifts);
    const staffMap = Object.fromEntries(allStaff.map((s) => [s.id, s]));
    const deptMap = Object.fromEntries(allDepts.map((d) => [d.id, d.name]));
    const shiftMap = Object.fromEntries(allShifts.map((s) => [s.id, s]));

    let rows = await db
      .select()
      .from(attendance)
      .where(and(gte(attendance.dutyDate, fromDate), lte(attendance.dutyDate, toDate)))
      .orderBy(desc(attendance.dutyDate), desc(attendance.id));

    // RBAC isolation
    if (authCtx.role === 'STAFF') {
      rows = rows.filter((r) => r.staffId === authCtx.staffId);
    } else if (authCtx.role === 'HOD' && authCtx.departmentId) {
      rows = rows.filter((r) => staffMap[r.staffId]?.departmentId === authCtx.departmentId);
    }

    if (requestedStaffId && authCtx.role !== 'STAFF') {
      rows = rows.filter((r) => r.staffId === requestedStaffId);
    }
    if (deptFilter && ['SUPER_ADMIN', 'HR_ADMIN'].includes(authCtx.role)) {
      rows = rows.filter((r) => staffMap[r.staffId]?.departmentId === deptFilter);
    }
    if (statusFilter && statusFilter !== 'ALL') {
      rows = rows.filter((r) => r.status === statusFilter);
    }

    res.json(
      rows.map((r) => {
        const st = staffMap[r.staffId];
        const sh = r.shiftId ? shiftMap[r.shiftId] : null;
        return {
          ...r,
          staffCode: st?.staffCode || '',
          fullName: st?.fullName || '',
          departmentId: st?.departmentId || null,
          departmentName: st?.departmentId ? deptMap[st.departmentId] || '' : '',
          designation: st?.designation || '',
          shiftName: sh?.name || 'General Duty',
        };
      })
    );
  } catch (error) {
    console.error('Attendance history error:', error);
    res.status(500).json({ error: 'Failed to retrieve attendance history.' });
  }
});

// ==================== SHIFTS & ASSIGNMENTS ====================

router.get('/shifts', async (_req, res) => {
  const rows = await db.select().from(shifts).orderBy(shifts.id);
  res.json(rows);
});

router.post('/shifts', requireRoles('SUPER_ADMIN', 'HR_ADMIN', 'HOD'), async (req: AuthRequest, res) => {
  try {
    const authCtx = req.auth!;
    const { code, name, shiftType, startTime, endTime, crossesMidnight, gracePeriodMinutes, colorHex } =
      req.body;
    if (!code || !name || !shiftType || !startTime || !endTime) {
      return res.status(400).json({ error: 'Code, name, type, start time, and end time are required.' });
    }
    const [created] = await db
      .insert(shifts)
      .values({
        code: String(code).trim().toUpperCase(),
        name: String(name).trim(),
        shiftType,
        startTime,
        endTime,
        crossesMidnight: Boolean(crossesMidnight),
        gracePeriodMinutes: Number(gracePeriodMinutes ?? 15),
        colorHex: colorHex || '#0B2A4A',
      })
      .returning();

    await writeAuditLog({
      actorUserId: authCtx.userId,
      actorEmail: authCtx.email,
      actorRole: authCtx.role,
      action: 'SHIFT_CREATED',
      entityType: 'SHIFT',
      entityId: created.id,
      details: { code: created.code, name: created.name },
    });

    res.status(201).json(created);
  } catch (error: any) {
    if (error?.code === '23505') {
      return res.status(409).json({ error: 'A shift with this code already exists.' });
    }
    res.status(500).json({ error: 'Failed to create shift.' });
  }
});

router.put('/shifts/:id', requireRoles('SUPER_ADMIN', 'HR_ADMIN', 'HOD'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const { name, shiftType, startTime, endTime, crossesMidnight, gracePeriodMinutes, colorHex, isActive } =
      req.body;
    const [updated] = await db
      .update(shifts)
      .set({
        name,
        shiftType,
        startTime,
        endTime,
        crossesMidnight,
        gracePeriodMinutes: gracePeriodMinutes !== undefined ? Number(gracePeriodMinutes) : undefined,
        colorHex,
        isActive,
      })
      .where(eq(shifts.id, id))
      .returning();
    if (!updated) return res.status(404).json({ error: 'Shift not found.' });
    res.json(updated);
  } catch {
    res.status(500).json({ error: 'Failed to update shift.' });
  }
});

router.get('/assignments', async (req: AuthRequest, res) => {
  try {
    const authCtx = req.auth!;
    const from = (req.query.from as string) || addDaysToDateString(getNigeriaDateString(), -3);
    const to = (req.query.to as string) || addDaysToDateString(getNigeriaDateString(), 14);
    const deptFilter = req.query.departmentId ? Number(req.query.departmentId) : undefined;
    const unitFilter = req.query.unitId ? Number(req.query.unitId) : undefined;
    const staffFilter = req.query.staffId ? Number(req.query.staffId) : undefined;

    const allStaff = await db.select().from(staff);
    const allDepts = await db.select().from(departments);
    const allUnits = await db.select().from(units);
    const allShifts = await db.select().from(shifts);

    const staffMap = Object.fromEntries(allStaff.map((s) => [s.id, s]));
    const deptMap = Object.fromEntries(allDepts.map((d) => [d.id, d.name]));
    const unitMap = Object.fromEntries(allUnits.map((u) => [u.id, u.name]));
    const shiftMap = Object.fromEntries(allShifts.map((s) => [s.id, s]));

    let rows = await db
      .select()
      .from(shiftAssignments)
      .where(and(gte(shiftAssignments.dutyDate, from), lte(shiftAssignments.dutyDate, to)))
      .orderBy(shiftAssignments.dutyDate, shiftAssignments.staffId);

    if (authCtx.role === 'HOD' && authCtx.departmentId) {
      rows = rows.filter((r) => r.departmentId === authCtx.departmentId);
    }
    if (deptFilter) rows = rows.filter((r) => r.departmentId === deptFilter);
    if (unitFilter) rows = rows.filter((r) => r.unitId === unitFilter);
    if (staffFilter) rows = rows.filter((r) => r.staffId === staffFilter);

    res.json(
      rows.map((a) => {
        const st = staffMap[a.staffId];
        const sh = shiftMap[a.shiftId];
        return {
          ...a,
          staffCode: st?.staffCode || '',
          fullName: st?.fullName || '',
          designation: st?.designation || '',
          departmentName: a.departmentId ? deptMap[a.departmentId] || '' : '',
          unitName: a.unitId ? unitMap[a.unitId] || '' : '',
          shiftName: sh?.name || '',
          shiftType: sh?.shiftType || 'GENERAL',
          colorHex: sh?.colorHex || '#0B2A4A',
        };
      })
    );
  } catch (error) {
    console.error('Assignments fetch error:', error);
    res.status(500).json({ error: 'Failed to load duty assignments.' });
  }
});

// Assign shifts to individual, selected staff, department, unit, or designation across a date range
router.post('/assignments', requireRoles('SUPER_ADMIN', 'HR_ADMIN', 'HOD'), async (req: AuthRequest, res) => {
  try {
    const authCtx = req.auth!;
    const {
      shiftId,
      startDate,
      endDate,
      staffIds,
      departmentId,
      unitId,
      designation,
      notes,
      isManualOverride = true,
    } = req.body as {
      shiftId: number;
      startDate: string;
      endDate?: string;
      staffIds?: number[];
      departmentId?: number;
      unitId?: number;
      designation?: string;
      notes?: string;
      isManualOverride?: boolean;
    };

    if (!shiftId || !startDate) {
      return res.status(400).json({ error: 'Shift and start date are required.' });
    }

    const [sh] = await db.select().from(shifts).where(eq(shifts.id, Number(shiftId)));
    if (!sh) return res.status(404).json({ error: 'Selected shift not found.' });

    let targetStaff: Array<typeof staff.$inferSelect> = [];
    if (staffIds && staffIds.length > 0) {
      targetStaff = await db.select().from(staff).where(inArray(staff.id, staffIds));
    } else if (unitId) {
      targetStaff = await db
        .select()
        .from(staff)
        .where(and(eq(staff.unitId, Number(unitId)), eq(staff.accountStatus, 'ACTIVE')));
    } else if (departmentId) {
      targetStaff = await db
        .select()
        .from(staff)
        .where(and(eq(staff.departmentId, Number(departmentId)), eq(staff.accountStatus, 'ACTIVE')));
    } else if (designation) {
      targetStaff = await db
        .select()
        .from(staff)
        .where(and(eq(staff.designation, designation), eq(staff.accountStatus, 'ACTIVE')));
    }

    if (authCtx.role === 'HOD' && authCtx.departmentId) {
      targetStaff = targetStaff.filter((s) => s.departmentId === authCtx.departmentId);
    }

    if (targetStaff.length === 0) {
      return res.status(400).json({ error: 'No eligible staff matched the assignment criteria.' });
    }

    const finalEndDate = endDate && endDate >= startDate ? endDate : startDate;
    const startMs = new Date(`${startDate}T00:00:00Z`).getTime();
    const endMs = new Date(`${finalEndDate}T00:00:00Z`).getTime();

    let count = 0;
    for (let ms = startMs; ms <= endMs; ms += 86400000) {
      const dutyDate = new Date(ms).toISOString().slice(0, 10);
      for (const st of targetStaff) {
        await db
          .insert(shiftAssignments)
          .values({
            staffId: st.id,
            departmentId: st.departmentId,
            unitId: st.unitId,
            shiftId: sh.id,
            dutyDate,
            startTime: sh.startTime,
            endTime: sh.endTime,
            crossesMidnight: sh.crossesMidnight,
            assignmentSource: targetStaff.length > 1 ? 'BULK' : 'MANUAL',
            status: 'SCHEDULED',
            isManualOverride: Boolean(isManualOverride),
            notes: notes || '',
            assignedByUserId: authCtx.userId,
          })
          .onConflictDoUpdate({
            target: [shiftAssignments.staffId, shiftAssignments.dutyDate],
            set: {
              shiftId: sh.id,
              startTime: sh.startTime,
              endTime: sh.endTime,
              crossesMidnight: sh.crossesMidnight,
              isManualOverride: Boolean(isManualOverride),
              notes: notes || '',
              assignedByUserId: authCtx.userId,
            },
          });
        count++;
      }
    }

    for (const st of targetStaff) {
      await createNotification({
        staffId: st.id,
        title: `New Shift Assigned: ${sh.name}`,
        message: `You have been assigned to ${sh.name} (${sh.startTime} - ${sh.endTime}) from ${startDate} to ${finalEndDate}.`,
        category: 'SHIFT',
      });
    }

    await writeAuditLog({
      actorUserId: authCtx.userId,
      actorEmail: authCtx.email,
      actorRole: authCtx.role,
      action: 'SHIFT_ASSIGNED',
      entityType: 'SHIFT_ASSIGNMENT',
      details: { shiftName: sh.name, startDate, endDate: finalEndDate, assignmentsCreated: count },
    });

    res.status(201).json({ success: true, assignmentsCreated: count });
  } catch (error) {
    console.error('Shift assignment error:', error);
    res.status(500).json({ error: 'Failed to assign shifts.' });
  }
});

router.delete('/assignments/:id', requireRoles('SUPER_ADMIN', 'HR_ADMIN', 'HOD'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const [deleted] = await db
      .delete(shiftAssignments)
      .where(eq(shiftAssignments.id, id))
      .returning();
    if (!deleted) return res.status(404).json({ error: 'Assignment not found.' });
    res.json({ success: true });
  } catch {
    res.status(500).json({ error: 'Cannot cancel assignment with linked attendance records.' });
  }
});

// ==================== SHIFT ROTATION RULES ====================

router.get('/rotations', async (_req, res) => {
  const rules = await db.select().from(shiftRotationRules).orderBy(desc(shiftRotationRules.id));
  const depts = await db.select().from(departments);
  const deptMap = Object.fromEntries(depts.map((d) => [d.id, d.name]));
  res.json(
    rules.map((r) => ({
      ...r,
      departmentName: r.departmentId ? deptMap[r.departmentId] || '' : 'All Departments',
    }))
  );
});

router.post('/rotations', requireRoles('SUPER_ADMIN', 'HR_ADMIN', 'HOD'), async (req: AuthRequest, res) => {
  try {
    const authCtx = req.auth!;
    const {
      name,
      departmentId,
      unitId,
      frequency,
      intervalDays,
      pattern,
      effectiveFrom,
      effectiveTo,
      respectManualOverrides = true,
    } = req.body;

    if (!name || !frequency || !pattern || !effectiveFrom) {
      return res.status(400).json({ error: 'Rule name, frequency, pattern, and effective start date are required.' });
    }

    const [created] = await db
      .insert(shiftRotationRules)
      .values({
        name,
        departmentId: departmentId ? Number(departmentId) : null,
        unitId: unitId ? Number(unitId) : null,
        frequency,
        intervalDays: Number(intervalDays || 7),
        patternJson: JSON.stringify(pattern),
        effectiveFrom,
        effectiveTo: effectiveTo || null,
        respectManualOverrides: Boolean(respectManualOverrides),
        createdByUserId: authCtx.userId,
      })
      .returning();

    await writeAuditLog({
      actorUserId: authCtx.userId,
      actorEmail: authCtx.email,
      actorRole: authCtx.role,
      action: 'ROTATION_RULE_CREATED',
      entityType: 'ROTATION_RULE',
      entityId: created.id,
      details: { name, frequency },
    });

    res.status(201).json(created);
  } catch (error) {
    console.error('Create rotation rule error:', error);
    res.status(500).json({ error: 'Failed to create shift rotation rule.' });
  }
});

router.post('/rotations/:id/run', requireRoles('SUPER_ADMIN', 'HR_ADMIN', 'HOD'), async (req: AuthRequest, res) => {
  try {
    const authCtx = req.auth!;
    const ruleId = Number(req.params.id);
    const today = getNigeriaDateString();
    const startDate = (req.body.startDate as string) || today;
    const endDate = (req.body.endDate as string) || addDaysToDateString(startDate, 27);

    const summary = await runRotationRuleEngine({
      ruleId,
      startDate,
      endDate,
      actorUserId: authCtx.userId,
    });

    await writeAuditLog({
      actorUserId: authCtx.userId,
      actorEmail: authCtx.email,
      actorRole: authCtx.role,
      action: 'ROTATION_EXECUTED',
      entityType: 'ROTATION_RULE',
      entityId: ruleId,
      details: summary,
    });

    res.json(summary);
  } catch (error: any) {
    console.error('Run rotation error:', error);
    res.status(500).json({ error: error?.message || 'Failed to execute rotation.' });
  }
});

// ==================== SHIFT SWAPS & REPLACEMENTS ====================

router.get('/swaps', async (req: AuthRequest, res) => {
  const authCtx = req.auth!;
  const allStaff = await db.select().from(staff);
  const allAssignments = await db.select().from(shiftAssignments);
  const allShifts = await db.select().from(shifts);

  const staffMap = Object.fromEntries(allStaff.map((s) => [s.id, s]));
  const asgMap = Object.fromEntries(allAssignments.map((a) => [a.id, a]));
  const shiftMap = Object.fromEntries(allShifts.map((s) => [s.id, s]));

  let rows = await db.select().from(shiftSwapRequests).orderBy(desc(shiftSwapRequests.id));
  if (authCtx.role === 'STAFF' && authCtx.staffId) {
    rows = rows.filter(
      (r) => r.requesterStaffId === authCtx.staffId || r.targetStaffId === authCtx.staffId
    );
  } else if (authCtx.role === 'HOD' && authCtx.departmentId) {
    rows = rows.filter(
      (r) => staffMap[r.requesterStaffId]?.departmentId === authCtx.departmentId
    );
  }

  res.json(
    rows.map((r) => {
      const reqAsg = asgMap[r.requesterAssignmentId];
      const tgtAsg = asgMap[r.targetAssignmentId];
      return {
        ...r,
        requesterName: staffMap[r.requesterStaffId]?.fullName || '',
        requesterCode: staffMap[r.requesterStaffId]?.staffCode || '',
        targetName: staffMap[r.targetStaffId]?.fullName || '',
        targetCode: staffMap[r.targetStaffId]?.staffCode || '',
        requesterShiftName: reqAsg ? shiftMap[reqAsg.shiftId]?.name || '' : '',
        targetShiftName: tgtAsg ? shiftMap[tgtAsg.shiftId]?.name || '' : '',
      };
    })
  );
});

router.post('/swaps', async (req: AuthRequest, res) => {
  try {
    const authCtx = req.auth!;
    const requesterStaffId = authCtx.staffId;
    if (!requesterStaffId) {
      return res.status(400).json({ error: 'Staff profile required to request shift swaps.' });
    }

    const { targetStaffId, requesterAssignmentId, targetAssignmentId, reason } = req.body;
    if (!targetStaffId || !requesterAssignmentId || !targetAssignmentId || !reason) {
      return res.status(400).json({ error: 'All swap fields and reason are required.' });
    }

    const eligibility = await evaluateSwapEligibility({
      requesterStaffId,
      targetStaffId: Number(targetStaffId),
      requesterAssignmentId: Number(requesterAssignmentId),
      targetAssignmentId: Number(targetAssignmentId),
    });

    if (!eligibility.eligible) {
      return res.status(400).json({
        error: `Swap eligibility check failed: ${eligibility.reasons.join(' ')}`,
        eligibility,
      });
    }

    const [reqAsg] = await db
      .select()
      .from(shiftAssignments)
      .where(eq(shiftAssignments.id, Number(requesterAssignmentId)));
    const [tgtAsg] = await db
      .select()
      .from(shiftAssignments)
      .where(eq(shiftAssignments.id, Number(targetAssignmentId)));

    const [created] = await db
      .insert(shiftSwapRequests)
      .values({
        requesterStaffId,
        targetStaffId: Number(targetStaffId),
        requesterAssignmentId: Number(requesterAssignmentId),
        targetAssignmentId: Number(targetAssignmentId),
        dutyDate: reqAsg.dutyDate,
        targetDutyDate: tgtAsg.dutyDate,
        reason,
        status: 'PENDING_PEER',
        eligibilityCheckJson: JSON.stringify(eligibility),
      })
      .returning();

    await createNotification({
      staffId: Number(targetStaffId),
      title: 'New Shift Swap Request',
      message: `${authCtx.fullName} requested to swap duty shift on ${reqAsg.dutyDate} with your shift on ${tgtAsg.dutyDate}.`,
      category: 'SWAP',
      relatedEntityType: 'SWAP',
      relatedEntityId: created.id,
    });

    res.status(201).json(created);
  } catch (error) {
    console.error('Create swap error:', error);
    res.status(500).json({ error: 'Failed to submit shift swap request.' });
  }
});

router.post('/swaps/:id/peer-respond', async (req: AuthRequest, res) => {
  try {
    const authCtx = req.auth!;
    const id = Number(req.params.id);
    const { accept } = req.body as { accept: boolean };

    const [swap] = await db.select().from(shiftSwapRequests).where(eq(shiftSwapRequests.id, id));
    if (!swap) return res.status(404).json({ error: 'Swap request not found.' });
    if (swap.targetStaffId !== authCtx.staffId && !['SUPER_ADMIN', 'HR_ADMIN'].includes(authCtx.role)) {
      return res.status(403).json({ error: 'Only the target staff member can respond to this request.' });
    }

    const newStatus = accept ? 'PENDING_HOD' : 'REJECTED';
    const [updated] = await db
      .update(shiftSwapRequests)
      .set({ status: newStatus, peerRespondedAt: new Date() })
      .where(eq(shiftSwapRequests.id, id))
      .returning();

    await createNotification({
      staffId: swap.requesterStaffId,
      title: accept ? 'Peer Accepted Shift Swap' : 'Peer Declined Shift Swap',
      message: accept
        ? 'Your colleague accepted the shift swap. It is now awaiting Head of Department approval.'
        : 'Your shift swap request was declined by your colleague.',
      category: 'SWAP',
      relatedEntityType: 'SWAP',
      relatedEntityId: id,
    });

    res.json(updated);
  } catch {
    res.status(500).json({ error: 'Failed to respond to shift swap.' });
  }
});

router.post(
  '/swaps/:id/hod-decide',
  requireRoles('SUPER_ADMIN', 'HR_ADMIN', 'HOD'),
  async (req: AuthRequest, res) => {
    try {
      const authCtx = req.auth!;
      const id = Number(req.params.id);
      const { approve, notes } = req.body as { approve: boolean; notes?: string };

      const [swap] = await db.select().from(shiftSwapRequests).where(eq(shiftSwapRequests.id, id));
      if (!swap) return res.status(404).json({ error: 'Swap request not found.' });

      if (approve) {
        // Re-verify eligibility before executing swap
        const eligibility = await evaluateSwapEligibility({
          requesterStaffId: swap.requesterStaffId,
          targetStaffId: swap.targetStaffId,
          requesterAssignmentId: swap.requesterAssignmentId,
          targetAssignmentId: swap.targetAssignmentId,
        });
        if (!eligibility.eligible) {
          return res.status(400).json({
            error: `Cannot approve swap: ${eligibility.reasons.join(' ')}`,
          });
        }

        const [reqAsg] = await db
          .select()
          .from(shiftAssignments)
          .where(eq(shiftAssignments.id, swap.requesterAssignmentId));
        const [tgtAsg] = await db
          .select()
          .from(shiftAssignments)
          .where(eq(shiftAssignments.id, swap.targetAssignmentId));

        if (reqAsg && tgtAsg) {
          // Swap the shift definitions between the two assignments
          await db
            .update(shiftAssignments)
            .set({
              shiftId: tgtAsg.shiftId,
              startTime: tgtAsg.startTime,
              endTime: tgtAsg.endTime,
              crossesMidnight: tgtAsg.crossesMidnight,
              assignmentSource: 'SWAP',
              isManualOverride: true,
              notes: `Approved swap #${swap.id}`,
            })
            .where(eq(shiftAssignments.id, reqAsg.id));

          await db
            .update(shiftAssignments)
            .set({
              shiftId: reqAsg.shiftId,
              startTime: reqAsg.startTime,
              endTime: reqAsg.endTime,
              crossesMidnight: reqAsg.crossesMidnight,
              assignmentSource: 'SWAP',
              isManualOverride: true,
              notes: `Approved swap #${swap.id}`,
            })
            .where(eq(shiftAssignments.id, tgtAsg.id));
        }
      }

      const [updated] = await db
        .update(shiftSwapRequests)
        .set({
          status: approve ? 'APPROVED' : 'REJECTED',
          hodApprovedByUserId: authCtx.userId,
          hodDecisionNotes: notes || '',
          hodDecidedAt: new Date(),
        })
        .where(eq(shiftSwapRequests.id, id))
        .returning();

      await createNotification({
        staffId: swap.requesterStaffId,
        title: approve ? 'Shift Swap Approved' : 'Shift Swap Rejected',
        message: `HOD ${approve ? 'approved' : 'rejected'} your shift swap for ${swap.dutyDate}.`,
        category: 'SWAP',
        relatedEntityType: 'SWAP',
        relatedEntityId: id,
      });
      await createNotification({
        staffId: swap.targetStaffId,
        title: approve ? 'Shift Swap Approved' : 'Shift Swap Rejected',
        message: `HOD ${approve ? 'approved' : 'rejected'} the shift swap involving ${swap.targetDutyDate}.`,
        category: 'SWAP',
        relatedEntityType: 'SWAP',
        relatedEntityId: id,
      });

      await writeAuditLog({
        actorUserId: authCtx.userId,
        actorEmail: authCtx.email,
        actorRole: authCtx.role,
        action: approve ? 'SHIFT_SWAP_APPROVED' : 'SHIFT_SWAP_REJECTED',
        entityType: 'SHIFT_SWAP',
        entityId: id,
      });

      res.json(updated);
    } catch (error) {
      console.error('HOD swap decision error:', error);
      res.status(500).json({ error: 'Failed to process shift swap decision.' });
    }
  }
);

router.get('/replacements', async (_req, res) => {
  const rows = await db
    .select()
    .from(shiftReplacementRecords)
    .orderBy(desc(shiftReplacementRecords.id));
  const allStaff = await db.select().from(staff);
  const allShifts = await db.select().from(shifts);
  const staffMap = Object.fromEntries(allStaff.map((s) => [s.id, s]));
  const shiftMap = Object.fromEntries(allShifts.map((s) => [s.id, s]));

  res.json(
    rows.map((r) => ({
      ...r,
      originalStaffName: staffMap[r.originalStaffId]?.fullName || '',
      replacementStaffName: staffMap[r.replacementStaffId]?.fullName || '',
      shiftName: shiftMap[r.shiftId]?.name || '',
    }))
  );
});

router.post(
  '/replacements',
  requireRoles('SUPER_ADMIN', 'HR_ADMIN', 'HOD'),
  async (req: AuthRequest, res) => {
    try {
      const authCtx = req.auth!;
      const { originalStaffId, replacementStaffId, dutyDate, shiftId, reason, isEmergency } = req.body;
      if (!originalStaffId || !replacementStaffId || !dutyDate || !shiftId || !reason) {
        return res.status(400).json({ error: 'All replacement details are required.' });
      }

      const [sh] = await db.select().from(shifts).where(eq(shifts.id, Number(shiftId)));
      const [repStaff] = await db
        .select()
        .from(staff)
        .where(eq(staff.id, Number(replacementStaffId)));
      if (!sh || !repStaff) return res.status(404).json({ error: 'Shift or replacement staff not found.' });

      // Mark original assignment replaced if it exists
      const origAsg = await db
        .select()
        .from(shiftAssignments)
        .where(
          and(
            eq(shiftAssignments.staffId, Number(originalStaffId)),
            eq(shiftAssignments.dutyDate, dutyDate)
          )
        );
      if (origAsg[0]) {
        await db
          .update(shiftAssignments)
          .set({ status: 'REPLACED', notes: `Replaced by ${repStaff.fullName}: ${reason}` })
          .where(eq(shiftAssignments.id, origAsg[0].id));
      }

      // Create/update assignment for replacement staff
      await db
        .insert(shiftAssignments)
        .values({
          staffId: repStaff.id,
          departmentId: repStaff.departmentId,
          unitId: repStaff.unitId,
          shiftId: sh.id,
          dutyDate,
          startTime: sh.startTime,
          endTime: sh.endTime,
          crossesMidnight: sh.crossesMidnight,
          assignmentSource: 'REPLACEMENT',
          status: 'SCHEDULED',
          isManualOverride: true,
          notes: `Emergency/Duty replacement: ${reason}`,
          assignedByUserId: authCtx.userId,
        })
        .onConflictDoUpdate({
          target: [shiftAssignments.staffId, shiftAssignments.dutyDate],
          set: {
            shiftId: sh.id,
            startTime: sh.startTime,
            endTime: sh.endTime,
            crossesMidnight: sh.crossesMidnight,
            assignmentSource: 'REPLACEMENT',
            isManualOverride: true,
            notes: `Emergency/Duty replacement: ${reason}`,
          },
        });

      const [record] = await db
        .insert(shiftReplacementRecords)
        .values({
          originalStaffId: Number(originalStaffId),
          replacementStaffId: repStaff.id,
          assignmentId: origAsg[0]?.id ?? null,
          dutyDate,
          shiftId: sh.id,
          reason,
          isEmergency: Boolean(isEmergency),
          approvedByUserId: authCtx.userId,
        })
        .returning();

      await createNotification({
        staffId: repStaff.id,
        title: isEmergency ? 'Emergency Duty Replacement Assigned' : 'Shift Replacement Assigned',
        message: `You have been assigned to cover ${sh.name} on ${dutyDate}. Reason: ${reason}`,
        category: isEmergency ? 'EMERGENCY' : 'SHIFT',
        relatedEntityType: 'REPLACEMENT',
        relatedEntityId: record.id,
      });

      await writeAuditLog({
        actorUserId: authCtx.userId,
        actorEmail: authCtx.email,
        actorRole: authCtx.role,
        action: 'SHIFT_REPLACEMENT_ASSIGNED',
        entityType: 'REPLACEMENT',
        entityId: record.id,
        details: { originalStaffId, replacementStaffId, dutyDate, isEmergency },
      });

      res.status(201).json(record);
    } catch (error) {
      console.error('Replacement error:', error);
      res.status(500).json({ error: 'Failed to assign replacement staff.' });
    }
  }
);

// ==================== REST DAYS & LEAVE MANAGEMENT ====================

router.get('/rest-days', async (req: AuthRequest, res) => {
  const authCtx = req.auth!;
  let rows = await db.select().from(staffRestDays).orderBy(staffRestDays.restDate);
  if (authCtx.role === 'STAFF' && authCtx.staffId) {
    rows = rows.filter((r) => r.staffId === authCtx.staffId);
  }
  const allStaff = await db.select().from(staff);
  const staffMap = Object.fromEntries(allStaff.map((s) => [s.id, s]));
  res.json(
    rows.map((r) => ({
      ...r,
      staffCode: staffMap[r.staffId]?.staffCode || '',
      fullName: staffMap[r.staffId]?.fullName || '',
    }))
  );
});

router.post('/rest-days', requireRoles('SUPER_ADMIN', 'HR_ADMIN', 'HOD'), async (req: AuthRequest, res) => {
  try {
    const authCtx = req.auth!;
    const { staffId, restDate, restType = 'WEEKLY', notes } = req.body;
    const [created] = await db
      .insert(staffRestDays)
      .values({
        staffId: Number(staffId),
        restDate,
        restType,
        notes: notes || '',
        createdByUserId: authCtx.userId,
      })
      .onConflictDoUpdate({
        target: [staffRestDays.staffId, staffRestDays.restDate],
        set: { restType, notes: notes || '' },
      })
      .returning();
    res.status(201).json(created);
  } catch {
    res.status(500).json({ error: 'Failed to schedule rest day.' });
  }
});

router.get('/leaves', async (req: AuthRequest, res) => {
  const authCtx = req.auth!;
  const allStaff = await db.select().from(staff);
  const allDepts = await db.select().from(departments);
  const staffMap = Object.fromEntries(allStaff.map((s) => [s.id, s]));
  const deptMap = Object.fromEntries(allDepts.map((d) => [d.id, d.name]));

  let rows = await db.select().from(leaveRequests).orderBy(desc(leaveRequests.id));
  if (authCtx.role === 'STAFF' && authCtx.staffId) {
    rows = rows.filter((r) => r.staffId === authCtx.staffId);
  } else if (authCtx.role === 'HOD' && authCtx.departmentId) {
    rows = rows.filter((r) => staffMap[r.staffId]?.departmentId === authCtx.departmentId);
  }

  res.json(
    rows.map((l) => {
      const st = staffMap[l.staffId];
      return {
        ...l,
        staffCode: st?.staffCode || '',
        fullName: st?.fullName || '',
        departmentName: st?.departmentId ? deptMap[st.departmentId] || '' : '',
      };
    })
  );
});

router.post('/leaves', async (req: AuthRequest, res) => {
  try {
    const authCtx = req.auth!;
    if (!authCtx.staffId) {
      return res.status(400).json({ error: 'Staff profile required to apply for leave.' });
    }
    const { leaveType, startDate, endDate, reason, documentRef } = req.body;
    if (!leaveType || !startDate || !endDate || !reason) {
      return res.status(400).json({ error: 'Leave type, dates, and reason are required.' });
    }
    if (endDate < startDate) {
      return res.status(400).json({ error: 'End date cannot precede start date.' });
    }

    const totalDays =
      Math.round(
        (new Date(`${endDate}T00:00:00Z`).getTime() - new Date(`${startDate}T00:00:00Z`).getTime()) /
          86400000
      ) + 1;

    const [created] = await db
      .insert(leaveRequests)
      .values({
        staffId: authCtx.staffId,
        leaveType,
        startDate,
        endDate,
        totalDays,
        reason,
        documentRef: documentRef || '',
        status: 'PENDING_HOD',
      })
      .returning();

    await writeAuditLog({
      actorUserId: authCtx.userId,
      actorEmail: authCtx.email,
      actorRole: authCtx.role,
      action: 'LEAVE_APPLIED',
      entityType: 'LEAVE',
      entityId: created.id,
      details: { leaveType, startDate, endDate, totalDays },
    });

    res.status(201).json(created);
  } catch (error) {
    console.error('Leave application error:', error);
    res.status(500).json({ error: 'Failed to submit leave request.' });
  }
});

router.post(
  '/leaves/:id/hod-review',
  requireRoles('SUPER_ADMIN', 'HR_ADMIN', 'HOD'),
  async (req: AuthRequest, res) => {
    try {
      const authCtx = req.auth!;
      const id = Number(req.params.id);
      const { recommend, notes } = req.body as { recommend: boolean; notes?: string };
      const [leave] = await db.select().from(leaveRequests).where(eq(leaveRequests.id, id));
      if (!leave) return res.status(404).json({ error: 'Leave request not found.' });

      const newStatus = recommend ? 'PENDING_HR' : 'REJECTED';
      const [updated] = await db
        .update(leaveRequests)
        .set({
          status: newStatus,
          hodReviewedByUserId: authCtx.userId,
          hodReviewNotes: notes || '',
          hodReviewedAt: new Date(),
        })
        .where(eq(leaveRequests.id, id))
        .returning();

      await createNotification({
        staffId: leave.staffId,
        title: recommend ? 'Leave Recommended by HOD' : 'Leave Not Recommended by HOD',
        message: recommend
          ? `Your ${leave.leaveType} leave request (${leave.startDate} to ${leave.endDate}) was forwarded to HR for final approval.`
          : `Your ${leave.leaveType} leave request was declined at department review.`,
        category: 'LEAVE',
        relatedEntityType: 'LEAVE',
        relatedEntityId: id,
      });

      res.json(updated);
    } catch {
      res.status(500).json({ error: 'Failed to review leave request.' });
    }
  }
);

router.post(
  '/leaves/:id/hr-decide',
  requireRoles('SUPER_ADMIN', 'HR_ADMIN'),
  async (req: AuthRequest, res) => {
    try {
      const authCtx = req.auth!;
      const id = Number(req.params.id);
      const { approve, notes } = req.body as { approve: boolean; notes?: string };

      const [leave] = await db.select().from(leaveRequests).where(eq(leaveRequests.id, id));
      if (!leave) return res.status(404).json({ error: 'Leave request not found.' });

      const [updated] = await db
        .update(leaveRequests)
        .set({
          status: approve ? 'APPROVED' : 'REJECTED',
          hrDecidedByUserId: authCtx.userId,
          hrDecisionNotes: notes || '',
          hrDecidedAt: new Date(),
        })
        .where(eq(leaveRequests.id, id))
        .returning();

      if (approve) {
        // Deduct leave balance
        const [st] = await db.select().from(staff).where(eq(staff.id, leave.staffId));
        if (st) {
          if (leave.leaveType === 'ANNUAL') {
            await db
              .update(staff)
              .set({ annualLeaveBalance: Math.max(0, st.annualLeaveBalance - leave.totalDays) })
              .where(eq(staff.id, st.id));
          } else if (leave.leaveType === 'CASUAL') {
            await db
              .update(staff)
              .set({ casualLeaveBalance: Math.max(0, st.casualLeaveBalance - leave.totalDays) })
              .where(eq(staff.id, st.id));
          } else if (leave.leaveType === 'SICK') {
            await db
              .update(staff)
              .set({ sickLeaveBalance: Math.max(0, st.sickLeaveBalance - leave.totalDays) })
              .where(eq(staff.id, st.id));
          }
        }

        // Automatically reflect ON_LEAVE on roster & attendance records
        const startMs = new Date(`${leave.startDate}T00:00:00Z`).getTime();
        const endMs = new Date(`${leave.endDate}T00:00:00Z`).getTime();
        for (let ms = startMs; ms <= endMs; ms += 86400000) {
          const d = new Date(ms).toISOString().slice(0, 10);
          await db
            .update(shiftAssignments)
            .set({ status: 'ON_LEAVE', isManualOverride: true, notes: `${leave.leaveType} Leave` })
            .where(and(eq(shiftAssignments.staffId, leave.staffId), eq(shiftAssignments.dutyDate, d)));

          await db
            .insert(attendance)
            .values({
              staffId: leave.staffId,
              dutyDate: d,
              status: 'ON_LEAVE',
              verificationMethod: 'MANUAL',
              notes: `Approved ${leave.leaveType} Leave`,
            })
            .onConflictDoUpdate({
              target: [attendance.staffId, attendance.dutyDate],
              set: { status: 'ON_LEAVE', notes: `Approved ${leave.leaveType} Leave` },
            });
        }
      }

      await createNotification({
        staffId: leave.staffId,
        title: approve ? 'Leave Application Approved' : 'Leave Application Rejected',
        message: `HR has ${approve ? 'approved' : 'rejected'} your ${leave.leaveType} leave (${leave.startDate} to ${leave.endDate}).`,
        category: 'LEAVE',
        relatedEntityType: 'LEAVE',
        relatedEntityId: id,
      });

      await writeAuditLog({
        actorUserId: authCtx.userId,
        actorEmail: authCtx.email,
        actorRole: authCtx.role,
        action: approve ? 'LEAVE_APPROVED_HR' : 'LEAVE_REJECTED_HR',
        entityType: 'LEAVE',
        entityId: id,
      });

      res.json(updated);
    } catch (error) {
      console.error('HR leave decision error:', error);
      res.status(500).json({ error: 'Failed to process HR leave decision.' });
    }
  }
);

// ==================== ATTENDANCE CORRECTIONS ====================

router.get('/corrections', async (req: AuthRequest, res) => {
  const authCtx = req.auth!;
  const allStaff = await db.select().from(staff);
  const staffMap = Object.fromEntries(allStaff.map((s) => [s.id, s]));

  let rows = await db
    .select()
    .from(attendanceCorrections)
    .orderBy(desc(attendanceCorrections.id));

  if (authCtx.role === 'STAFF' && authCtx.staffId) {
    rows = rows.filter((r) => r.staffId === authCtx.staffId);
  } else if (authCtx.role === 'HOD' && authCtx.departmentId) {
    rows = rows.filter((r) => staffMap[r.staffId]?.departmentId === authCtx.departmentId);
  }

  res.json(
    rows.map((c) => ({
      ...c,
      staffCode: staffMap[c.staffId]?.staffCode || '',
      fullName: staffMap[c.staffId]?.fullName || '',
    }))
  );
});

router.post('/corrections', async (req: AuthRequest, res) => {
  try {
    const authCtx = req.auth!;
    if (!authCtx.staffId) {
      return res.status(400).json({ error: 'Staff profile required.' });
    }
    const { attendanceDate, requestedCheckIn, requestedCheckOut, reason, evidenceRef } = req.body;
    if (!attendanceDate || !requestedCheckIn || !requestedCheckOut || !reason) {
      return res.status(400).json({ error: 'All correction fields are required.' });
    }

    const existingAtt = await db
      .select()
      .from(attendance)
      .where(and(eq(attendance.staffId, authCtx.staffId), eq(attendance.dutyDate, attendanceDate)))
      .limit(1);

    const [created] = await db
      .insert(attendanceCorrections)
      .values({
        staffId: authCtx.staffId,
        attendanceId: existingAtt[0]?.id ?? null,
        attendanceDate,
        requestedCheckIn,
        requestedCheckOut,
        reason,
        evidenceRef: evidenceRef || '',
        status: 'PENDING',
      })
      .returning();

    res.status(201).json(created);
  } catch {
    res.status(500).json({ error: 'Failed to submit attendance correction.' });
  }
});

router.post(
  '/corrections/:id/decide',
  requireRoles('SUPER_ADMIN', 'HR_ADMIN', 'HOD'),
  async (req: AuthRequest, res) => {
    try {
      const authCtx = req.auth!;
      const id = Number(req.params.id);
      const { approve, notes } = req.body as { approve: boolean; notes?: string };

      const [corr] = await db
        .select()
        .from(attendanceCorrections)
        .where(eq(attendanceCorrections.id, id));
      if (!corr) return res.status(404).json({ error: 'Correction request not found.' });

      const [updated] = await db
        .update(attendanceCorrections)
        .set({
          status: approve ? 'APPROVED' : 'REJECTED',
          reviewedByUserId: authCtx.userId,
          reviewNotes: notes || '',
          reviewedAt: new Date(),
        })
        .where(eq(attendanceCorrections.id, id))
        .returning();

      if (approve) {
        const checkInDt = new Date(`${corr.attendanceDate}T${corr.requestedCheckIn}:00+01:00`);
        let checkOutDt = new Date(`${corr.attendanceDate}T${corr.requestedCheckOut}:00+01:00`);
        if (checkOutDt.getTime() <= checkInDt.getTime()) {
          checkOutDt = new Date(checkOutDt.getTime() + 86400000);
        }
        const workingMinutes = Math.round((checkOutDt.getTime() - checkInDt.getTime()) / 60000);

        await db
          .insert(attendance)
          .values({
            staffId: corr.staffId,
            dutyDate: corr.attendanceDate,
            checkInTime: checkInDt,
            checkOutTime: checkOutDt,
            status: 'PRESENT',
            workingMinutes,
            verificationMethod: 'MANUAL',
            notes: `Corrected via approved request #${corr.id}`,
          })
          .onConflictDoUpdate({
            target: [attendance.staffId, attendance.dutyDate],
            set: {
              checkInTime: checkInDt,
              checkOutTime: checkOutDt,
              status: 'PRESENT',
              workingMinutes,
              notes: `Corrected via approved request #${corr.id}`,
              updatedAt: new Date(),
            },
          });
      }

      await createNotification({
        staffId: corr.staffId,
        title: approve ? 'Attendance Correction Approved' : 'Attendance Correction Rejected',
        message: `Your attendance correction for ${corr.attendanceDate} was ${approve ? 'approved' : 'rejected'}.`,
        category: 'CORRECTION',
        relatedEntityType: 'CORRECTION',
        relatedEntityId: id,
      });

      await writeAuditLog({
        actorUserId: authCtx.userId,
        actorEmail: authCtx.email,
        actorRole: authCtx.role,
        action: approve ? 'CORRECTION_APPROVED' : 'CORRECTION_REJECTED',
        entityType: 'ATTENDANCE_CORRECTION',
        entityId: id,
      });

      res.json(updated);
    } catch (error) {
      console.error('Correction decision error:', error);
      res.status(500).json({ error: 'Failed to process attendance correction.' });
    }
  }
);

// ==================== STAFF, DEPARTMENTS & UNITS ====================

router.get('/staff', async (req: AuthRequest, res) => {
  const authCtx = req.auth!;
  const allStaff = await db.select().from(staff).orderBy(staff.staffCode);
  const allDepts = await db.select().from(departments);
  const allUnits = await db.select().from(units);
  const allShifts = await db.select().from(shifts);
  const allUsers = await db.select({ staffId: users.staffId, role: users.role }).from(users);

  const deptMap = Object.fromEntries(allDepts.map((d) => [d.id, d.name]));
  const unitMap = Object.fromEntries(allUnits.map((u) => [u.id, u.name]));
  const shiftMap = Object.fromEntries(allShifts.map((s) => [s.id, s.name]));
  const roleMap = Object.fromEntries(
    allUsers.filter((u) => u.staffId).map((u) => [u.staffId!, u.role])
  );

  let filtered = allStaff;
  if (authCtx.role === 'HOD' && authCtx.departmentId) {
    filtered = filtered.filter((s) => s.departmentId === authCtx.departmentId);
  } else if (authCtx.role === 'STAFF' && authCtx.departmentId) {
    // Staff can view colleague directory within their department (for shift swaps) without sensitive fields
    filtered = filtered.filter((s) => s.departmentId === authCtx.departmentId);
  }

  res.json(
    filtered.map((s) => ({
      ...s,
      departmentName: s.departmentId ? deptMap[s.departmentId] || '' : '',
      unitName: s.unitId ? unitMap[s.unitId] || '' : '',
      defaultShiftName: s.defaultShiftId ? shiftMap[s.defaultShiftId] || '' : '',
      role: roleMap[s.id] || 'STAFF',
    }))
  );
});

router.post('/staff', requireRoles('SUPER_ADMIN', 'HR_ADMIN'), async (req: AuthRequest, res) => {
  try {
    const authCtx = req.auth!;
    const {
      staffCode,
      fullName,
      photoUrl,
      departmentId,
      unitId,
      designation,
      employmentCategory,
      phoneNumber,
      officialEmail,
      dateOfEmployment,
      defaultShiftId,
      role = 'STAFF',
      portalPassword,
    } = req.body;

    if (!staffCode || !fullName || !designation || !employmentCategory || !phoneNumber || !officialEmail || !dateOfEmployment) {
      return res.status(400).json({ error: 'All mandatory staff registration fields are required.' });
    }

    const [createdStaff] = await db
      .insert(staff)
      .values({
        staffCode: String(staffCode).trim().toUpperCase(),
        fullName: String(fullName).trim(),
        photoUrl: photoUrl || '',
        departmentId: departmentId ? Number(departmentId) : null,
        unitId: unitId ? Number(unitId) : null,
        designation: String(designation).trim(),
        employmentCategory,
        phoneNumber: String(phoneNumber).trim(),
        officialEmail: String(officialEmail).trim().toLowerCase(),
        dateOfEmployment,
        defaultShiftId: defaultShiftId ? Number(defaultShiftId) : null,
        accountStatus: 'ACTIVE',
      })
      .returning();

    let passwordHash: string | null = null;
    let passwordSalt: string | null = null;
    if (portalPassword && String(portalPassword).length >= 8) {
      const hashed = hashPassword(String(portalPassword));
      passwordHash = hashed.hash;
      passwordSalt = hashed.salt;
    }

    await db.insert(users).values({
      uid: `staff-${createdStaff.staffCode.toLowerCase().replace(/[^a-z0-9]/g, '-')}`,
      email: createdStaff.officialEmail,
      fullName: createdStaff.fullName,
      role,
      staffId: createdStaff.id,
      passwordHash,
      passwordSalt,
      accountStatus: 'ACTIVE',
    });

    await writeAuditLog({
      actorUserId: authCtx.userId,
      actorEmail: authCtx.email,
      actorRole: authCtx.role,
      action: 'STAFF_REGISTERED',
      entityType: 'STAFF',
      entityId: createdStaff.id,
      details: { staffCode: createdStaff.staffCode, fullName: createdStaff.fullName },
    });

    res.status(201).json(createdStaff);
  } catch (error: any) {
    if (error?.code === '23505') {
      return res.status(409).json({ error: 'Staff ID or Official Email already exists.' });
    }
    console.error('Staff registration error:', error);
    res.status(500).json({ error: 'Failed to register staff member.' });
  }
});

router.put('/staff/:id', requireRoles('SUPER_ADMIN', 'HR_ADMIN'), async (req: AuthRequest, res) => {
  try {
    const authCtx = req.auth!;
    const id = Number(req.params.id);
    const {
      fullName,
      departmentId,
      unitId,
      designation,
      employmentCategory,
      phoneNumber,
      officialEmail,
      defaultShiftId,
      accountStatus,
      role,
    } = req.body;

    const [updated] = await db
      .update(staff)
      .set({
        fullName,
        departmentId: departmentId ? Number(departmentId) : null,
        unitId: unitId ? Number(unitId) : null,
        designation,
        employmentCategory,
        phoneNumber,
        officialEmail: officialEmail ? String(officialEmail).toLowerCase() : undefined,
        defaultShiftId: defaultShiftId ? Number(defaultShiftId) : null,
        accountStatus,
      })
      .where(eq(staff.id, id))
      .returning();

    if (!updated) return res.status(404).json({ error: 'Staff record not found.' });

    if (role || accountStatus) {
      const userUpdates: Partial<typeof users.$inferInsert> = {};
      if (role && authCtx.role === 'SUPER_ADMIN') userUpdates.role = role;
      if (accountStatus) userUpdates.accountStatus = accountStatus === 'ACTIVE' ? 'ACTIVE' : 'INACTIVE';
      if (Object.keys(userUpdates).length > 0) {
        await db.update(users).set(userUpdates).where(eq(users.staffId, id));
      }
    }

    await writeAuditLog({
      actorUserId: authCtx.userId,
      actorEmail: authCtx.email,
      actorRole: authCtx.role,
      action: 'STAFF_UPDATED',
      entityType: 'STAFF',
      entityId: id,
    });

    res.json(updated);
  } catch {
    res.status(500).json({ error: 'Failed to update staff record.' });
  }
});

router.post('/staff/:id/set-password', requireRoles('SUPER_ADMIN', 'HR_ADMIN'), async (req: AuthRequest, res) => {
  try {
    const authCtx = req.auth!;
    const id = Number(req.params.id);
    const { password } = req.body as { password?: string };
    if (!password || password.length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters.' });
    }
    const { hash, salt } = hashPassword(password);
    await db
      .update(users)
      .set({ passwordHash: hash, passwordSalt: salt })
      .where(eq(users.staffId, id));

    await writeAuditLog({
      actorUserId: authCtx.userId,
      actorEmail: authCtx.email,
      actorRole: authCtx.role,
      action: 'STAFF_PASSWORD_PROVISIONED',
      entityType: 'STAFF',
      entityId: id,
    });
    res.json({ success: true });
  } catch {
    res.status(500).json({ error: 'Failed to set staff portal password.' });
  }
});

router.get('/departments', async (_req, res) => {
  const allDepts = await db.select().from(departments).orderBy(departments.name);
  const allUnits = await db.select().from(units).orderBy(units.name);
  const allStaff = await db.select().from(staff);
  const allShifts = await db.select().from(shifts);

  const staffMap = Object.fromEntries(allStaff.map((s) => [s.id, s.fullName]));
  const shiftMap = Object.fromEntries(allShifts.map((s) => [s.id, s.name]));

  res.json(
    allDepts.map((d) => ({
      ...d,
      headName: d.headStaffId ? staffMap[d.headStaffId] || 'Unassigned' : 'Unassigned',
      defaultShiftName: d.defaultShiftId ? shiftMap[d.defaultShiftId] || '' : '',
      staffCount: allStaff.filter((s) => s.departmentId === d.id).length,
      units: allUnits.filter((u) => u.departmentId === d.id),
    }))
  );
});

router.post('/departments', requireRoles('SUPER_ADMIN', 'HR_ADMIN'), async (req: AuthRequest, res) => {
  try {
    const authCtx = req.auth!;
    const { code, name, description, headStaffId, defaultShiftId } = req.body;
    if (!code || !name) return res.status(400).json({ error: 'Department code and name are required.' });

    const [created] = await db
      .insert(departments)
      .values({
        code: String(code).trim().toUpperCase(),
        name: String(name).trim(),
        description: description || '',
        headStaffId: headStaffId ? Number(headStaffId) : null,
        defaultShiftId: defaultShiftId ? Number(defaultShiftId) : null,
      })
      .returning();

    await writeAuditLog({
      actorUserId: authCtx.userId,
      actorEmail: authCtx.email,
      actorRole: authCtx.role,
      action: 'DEPARTMENT_CREATED',
      entityType: 'DEPARTMENT',
      entityId: created.id,
      details: { code: created.code, name: created.name },
    });

    res.status(201).json(created);
  } catch (error: any) {
    if (error?.code === '23505') return res.status(409).json({ error: 'Department code or name already exists.' });
    res.status(500).json({ error: 'Failed to create department.' });
  }
});

router.put('/departments/:id', requireRoles('SUPER_ADMIN', 'HR_ADMIN'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const { name, description, headStaffId, defaultShiftId, status } = req.body;
    const [updated] = await db
      .update(departments)
      .set({
        name,
        description,
        headStaffId: headStaffId ? Number(headStaffId) : null,
        defaultShiftId: defaultShiftId ? Number(defaultShiftId) : null,
        status,
      })
      .where(eq(departments.id, id))
      .returning();
    res.json(updated);
  } catch {
    res.status(500).json({ error: 'Failed to update department.' });
  }
});

router.post('/units', requireRoles('SUPER_ADMIN', 'HR_ADMIN'), async (req: AuthRequest, res) => {
  try {
    const { departmentId, code, name } = req.body;
    if (!departmentId || !code || !name) {
      return res.status(400).json({ error: 'Department, unit code, and unit name are required.' });
    }
    const [created] = await db
      .insert(units)
      .values({
        departmentId: Number(departmentId),
        code: String(code).trim().toUpperCase(),
        name: String(name).trim(),
      })
      .returning();
    res.status(201).json(created);
  } catch (error: any) {
    if (error?.code === '23505') return res.status(409).json({ error: 'Unit code already exists.' });
    res.status(500).json({ error: 'Failed to create unit.' });
  }
});

// ==================== HOLIDAYS, SETTINGS, NOTIFICATIONS, AUDIT LOGS, REPORTS ====================

router.get('/holidays', async (_req, res) => {
  const rows = await db.select().from(holidays).orderBy(holidays.holidayDate);
  res.json(rows);
});

router.post('/holidays', requireRoles('SUPER_ADMIN', 'HR_ADMIN'), async (req: AuthRequest, res) => {
  try {
    const { name, holidayDate, holidayType, description, isRecurring } = req.body;
    const [created] = await db
      .insert(holidays)
      .values({
        name,
        holidayDate,
        holidayType: holidayType || 'PUBLIC',
        description: description || '',
        isRecurring: Boolean(isRecurring),
      })
      .returning();
    res.status(201).json(created);
  } catch {
    res.status(500).json({ error: 'Failed to create holiday (date may already exist).' });
  }
});

router.delete('/holidays/:id', requireRoles('SUPER_ADMIN', 'HR_ADMIN'), async (req, res) => {
  await db.delete(holidays).where(eq(holidays.id, Number(req.params.id)));
  res.json({ success: true });
});

router.get('/settings', requireRoles('SUPER_ADMIN', 'HR_ADMIN'), async (_req, res) => {
  const rows = await db.select().from(attendanceSettings).limit(1);
  res.json(rows[0] || null);
});

router.put('/settings', requireRoles('SUPER_ADMIN'), async (req: AuthRequest, res) => {
  try {
    const authCtx = req.auth!;
    const existing = await db.select().from(attendanceSettings).limit(1);
    const body = req.body;

    if (!existing[0]) return res.status(404).json({ error: 'Settings record missing.' });

    const [updated] = await db
      .update(attendanceSettings)
      .set({
        hospitalName: body.hospitalName,
        geofenceLat: Number(body.geofenceLat),
        geofenceLng: Number(body.geofenceLng),
        geofenceRadiusMeters: Number(body.geofenceRadiusMeters),
        approvedLocationsJson:
          typeof body.approvedLocationsJson === 'string'
            ? body.approvedLocationsJson
            : JSON.stringify(body.approvedLocations || []),
        lateGraceMinutes: Number(body.lateGraceMinutes),
        earlyDepartureGraceMinutes: Number(body.earlyDepartureGraceMinutes),
        overtimeThresholdMinutes: Number(body.overtimeThresholdMinutes),
        minRestHoursBetweenShifts: Number(body.minRestHoursBetweenShifts),
        requireGpsForCheckIn: Boolean(body.requireGpsForCheckIn),
        allowQrCheckIn: Boolean(body.allowQrCheckIn),
        biometricIntegrationEnabled: Boolean(body.biometricIntegrationEnabled),
        sessionTimeoutMinutes: Number(body.sessionTimeoutMinutes),
        requireAdminMfa: Boolean(body.requireAdminMfa),
        emailNotificationsEnabled: Boolean(body.emailNotificationsEnabled),
        smsNotificationsEnabled: Boolean(body.smsNotificationsEnabled),
        updatedByUserId: authCtx.userId,
        updatedAt: new Date(),
      })
      .where(eq(attendanceSettings.id, existing[0].id))
      .returning();

    await writeAuditLog({
      actorUserId: authCtx.userId,
      actorEmail: authCtx.email,
      actorRole: authCtx.role,
      action: 'SYSTEM_SETTINGS_UPDATED',
      entityType: 'SETTINGS',
      entityId: updated.id,
    });

    res.json(updated);
  } catch (error) {
    console.error('Settings update error:', error);
    res.status(500).json({ error: 'Failed to update system settings.' });
  }
});

router.get('/notifications', async (req: AuthRequest, res) => {
  const authCtx = req.auth!;
  const rows = await db
    .select()
    .from(notifications)
    .where(
      authCtx.staffId
        ? eq(notifications.staffId, authCtx.staffId)
        : eq(notifications.recipientUserId, authCtx.userId)
    )
    .orderBy(desc(notifications.id))
    .limit(40);
  res.json(rows);
});

router.post('/notifications/:id/read', async (req: AuthRequest, res) => {
  await db
    .update(notifications)
    .set({ isRead: true })
    .where(eq(notifications.id, Number(req.params.id)));
  res.json({ success: true });
});

router.post('/notifications/read-all', async (req: AuthRequest, res) => {
  const authCtx = req.auth!;
  if (authCtx.staffId) {
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(eq(notifications.staffId, authCtx.staffId));
  }
  res.json({ success: true });
});

router.get('/audit-logs', requireRoles('SUPER_ADMIN', 'HR_ADMIN'), async (_req, res) => {
  const rows = await db.select().from(auditLogs).orderBy(desc(auditLogs.id)).limit(150);
  res.json(rows);
});

router.get('/reports', requireRoles('SUPER_ADMIN', 'HR_ADMIN', 'HOD'), async (req: AuthRequest, res) => {
  try {
    const authCtx = req.auth!;
    const reportType = (req.query.type as string) || 'DAILY_ATTENDANCE';
    const fromDate = (req.query.from as string) || addDaysToDateString(getNigeriaDateString(), -7);
    const toDate = (req.query.to as string) || getNigeriaDateString();
    const staffSearch = ((req.query.search as string) || '').toLowerCase().trim();
    const deptFilter =
      authCtx.role === 'HOD'
        ? authCtx.departmentId
        : req.query.departmentId
        ? Number(req.query.departmentId)
        : undefined;
    const unitFilter = req.query.unitId ? Number(req.query.unitId) : undefined;
    const shiftFilter = req.query.shiftId ? Number(req.query.shiftId) : undefined;
    const statusFilter = (req.query.status as string) || 'ALL';

    const allStaff = await db.select().from(staff);
    const allDepts = await db.select().from(departments);
    const allUnits = await db.select().from(units);
    const allShifts = await db.select().from(shifts);
    const staffMap = Object.fromEntries(allStaff.map((s) => [s.id, s]));
    const deptMap = Object.fromEntries(allDepts.map((d) => [d.id, d.name]));
    const unitMap = Object.fromEntries(allUnits.map((u) => [u.id, u.name]));
    const shiftMap = Object.fromEntries(allShifts.map((s) => [s.id, s]));

    const matchesStaffFilter = (stId: number) => {
      const st = staffMap[stId];
      if (!st) return false;
      if (deptFilter && st.departmentId !== deptFilter) return false;
      if (unitFilter && st.unitId !== unitFilter) return false;
      if (
        staffSearch &&
        !st.fullName.toLowerCase().includes(staffSearch) &&
        !st.staffCode.toLowerCase().includes(staffSearch) &&
        !st.designation.toLowerCase().includes(staffSearch)
      ) {
        return false;
      }
      return true;
    };

    if (reportType === 'LEAVE_REPORT') {
      const leaves = await db.select().from(leaveRequests).orderBy(desc(leaveRequests.id));
      const rows = leaves
        .filter((l) => l.startDate >= fromDate && l.startDate <= toDate && matchesStaffFilter(l.staffId))
        .filter((l) => statusFilter === 'ALL' || l.status === statusFilter)
        .map((l) => {
          const st = staffMap[l.staffId];
          return {
            id: l.id,
            staffCode: st?.staffCode,
            fullName: st?.fullName,
            department: st?.departmentId ? deptMap[st.departmentId] : '',
            leaveType: l.leaveType,
            startDate: l.startDate,
            endDate: l.endDate,
            totalDays: l.totalDays,
            status: l.status,
            reason: l.reason,
          };
        });
      return res.json({ reportType, fromDate, toDate, rows });
    }

    if (reportType === 'SHIFT_SWAP_REPORT') {
      const swaps = await db.select().from(shiftSwapRequests).orderBy(desc(shiftSwapRequests.id));
      const rows = swaps
        .filter((s) => s.dutyDate >= fromDate && s.dutyDate <= toDate && matchesStaffFilter(s.requesterStaffId))
        .map((s) => ({
          id: s.id,
          requester: `${staffMap[s.requesterStaffId]?.staffCode} - ${staffMap[s.requesterStaffId]?.fullName}`,
          target: `${staffMap[s.targetStaffId]?.staffCode} - ${staffMap[s.targetStaffId]?.fullName}`,
          dutyDate: s.dutyDate,
          targetDutyDate: s.targetDutyDate,
          status: s.status,
          reason: s.reason,
        }));
      return res.json({ reportType, fromDate, toDate, rows });
    }

    if (reportType === 'REPLACEMENT_REPORT') {
      const reps = await db
        .select()
        .from(shiftReplacementRecords)
        .orderBy(desc(shiftReplacementRecords.id));
      const rows = reps
        .filter((r) => r.dutyDate >= fromDate && r.dutyDate <= toDate && matchesStaffFilter(r.originalStaffId))
        .map((r) => ({
          id: r.id,
          dutyDate: r.dutyDate,
          originalStaff: `${staffMap[r.originalStaffId]?.staffCode} - ${staffMap[r.originalStaffId]?.fullName}`,
          replacementStaff: `${staffMap[r.replacementStaffId]?.staffCode} - ${staffMap[r.replacementStaffId]?.fullName}`,
          shift: shiftMap[r.shiftId]?.name || '',
          isEmergency: r.isEmergency ? 'Emergency' : 'Planned',
          reason: r.reason,
        }));
      return res.json({ reportType, fromDate, toDate, rows });
    }

    if (reportType === 'SHIFT_ROSTER_REPORT' || reportType === 'NIGHT_DUTY_REPORT') {
      const nightIds = allShifts.filter((s) => s.shiftType === 'NIGHT').map((s) => s.id);
      const asgs = await db
        .select()
        .from(shiftAssignments)
        .where(and(gte(shiftAssignments.dutyDate, fromDate), lte(shiftAssignments.dutyDate, toDate)))
        .orderBy(shiftAssignments.dutyDate);

      const rows = asgs
        .filter((a) => matchesStaffFilter(a.staffId))
        .filter((a) => (!shiftFilter || a.shiftId === shiftFilter))
        .filter((a) => (reportType === 'NIGHT_DUTY_REPORT' ? nightIds.includes(a.shiftId) : true))
        .map((a) => {
          const st = staffMap[a.staffId];
          return {
            id: a.id,
            dutyDate: a.dutyDate,
            staffCode: st?.staffCode,
            fullName: st?.fullName,
            department: st?.departmentId ? deptMap[st.departmentId] : '',
            unit: st?.unitId ? unitMap[st.unitId] : '',
            shift: shiftMap[a.shiftId]?.name || '',
            window: `${a.startTime} - ${a.endTime}`,
            source: a.assignmentSource,
            status: a.status,
          };
        });
      return res.json({ reportType, fromDate, toDate, rows });
    }

    // Default: Attendance-based reports (Daily, Weekly, Monthly, Individual, Departmental, Overtime, Late, Absenteeism)
    let attRows = await db
      .select()
      .from(attendance)
      .where(and(gte(attendance.dutyDate, fromDate), lte(attendance.dutyDate, toDate)))
      .orderBy(desc(attendance.dutyDate));

    attRows = attRows.filter((a) => matchesStaffFilter(a.staffId));
    if (shiftFilter) attRows = attRows.filter((a) => a.shiftId === shiftFilter);
    if (statusFilter !== 'ALL') attRows = attRows.filter((a) => a.status === statusFilter);

    if (reportType === 'OVERTIME_REPORT') {
      attRows = attRows.filter((a) => a.overtimeMinutes > 0);
    } else if (reportType === 'LATE_ARRIVAL_REPORT') {
      attRows = attRows.filter((a) => a.lateMinutes > 0 || a.status === 'LATE');
    } else if (reportType === 'ABSENTEEISM_REPORT') {
      attRows = attRows.filter((a) => a.status === 'ABSENT' || a.status === 'INCOMPLETE');
    }

    const rows = attRows.map((a) => {
      const st = staffMap[a.staffId];
      return {
        id: a.id,
        dutyDate: a.dutyDate,
        staffCode: st?.staffCode || '',
        fullName: st?.fullName || '',
        department: st?.departmentId ? deptMap[st.departmentId] || '' : '',
        unit: st?.unitId ? unitMap[st.unitId] || '' : '',
        designation: st?.designation || '',
        shift: a.shiftId ? shiftMap[a.shiftId]?.name || '' : 'General',
        checkIn: a.checkInTime ? new Date(a.checkInTime).toISOString().slice(11, 16) : '-',
        checkOut: a.checkOutTime ? new Date(a.checkOutTime).toISOString().slice(11, 16) : '-',
        workingHours: `${(a.workingMinutes / 60).toFixed(1)}h`,
        lateMinutes: a.lateMinutes,
        overtimeMinutes: a.overtimeMinutes,
        status: a.status,
      };
    });

    res.json({ reportType, fromDate, toDate, rows });
  } catch (error) {
    console.error('Report generation error:', error);
    res.status(500).json({ error: 'Failed to generate report.' });
  }
});

export default router;
