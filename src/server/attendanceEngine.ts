import { and, desc, eq, gte, lte } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  attendance,
  attendanceSettings,
  auditLogs,
  leaveRequests,
  notifications,
  shiftAssignments,
  shiftRotationRules,
  shifts,
  staff,
  staffRestDays,
  users,
} from '../db/schema.ts';
import {
  addDaysToDateString,
  buildNigeriaDateTime,
  getNigeriaDateString,
  haversineDistanceMeters,
  verifyQrCheckInToken,
} from './security.ts';

export async function writeAuditLog(params: {
  actorUserId?: number | null;
  actorEmail?: string;
  actorRole?: string;
  action: string;
  entityType: string;
  entityId?: string | number;
  details?: Record<string, unknown>;
  ipAddress?: string;
}) {
  try {
    await db.insert(auditLogs).values({
      actorUserId: params.actorUserId ?? null,
      actorEmail: params.actorEmail || 'system',
      actorRole: params.actorRole || 'SYSTEM',
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId !== undefined ? String(params.entityId) : '',
      detailsJson: JSON.stringify(params.details || {}),
      ipAddress: params.ipAddress || '',
    });
  } catch (err) {
    console.error('Audit log write error:', err);
  }
}

export async function createNotification(params: {
  recipientUserId?: number | null;
  staffId?: number | null;
  title: string;
  message: string;
  category: 'SHIFT' | 'ATTENDANCE' | 'SWAP' | 'LEAVE' | 'CORRECTION' | 'EMERGENCY' | 'SYSTEM';
  channel?: 'IN_APP' | 'EMAIL' | 'SMS';
  relatedEntityType?: string;
  relatedEntityId?: number;
}) {
  try {
    let targetUserId = params.recipientUserId ?? null;
    if (!targetUserId && params.staffId) {
      const u = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.staffId, params.staffId))
        .limit(1);
      targetUserId = u[0]?.id ?? null;
    }

    await db.insert(notifications).values({
      recipientUserId: targetUserId,
      staffId: params.staffId ?? null,
      title: params.title,
      message: params.message,
      category: params.category,
      channel: params.channel || 'IN_APP',
      isRead: false,
      relatedEntityType: params.relatedEntityType || '',
      relatedEntityId: params.relatedEntityId ?? null,
    });
  } catch (err) {
    console.error('Notification write error:', err);
  }
}

export async function getSystemSettings() {
  const rows = await db.select().from(attendanceSettings).limit(1);
  return rows[0];
}

/**
 * Resolves the relevant shift assignment for a staff member at `now`,
 * accurately handling night shifts crossing midnight (e.g. 22:00 yesterday -> 06:00 today).
 */
export async function resolveShiftAssignmentForNow(staffId: number, now: Date = new Date()) {
  const todayStr = getNigeriaDateString(now);
  const yesterdayStr = addDaysToDateString(todayStr, -1);

  const candidates = await db
    .select()
    .from(shiftAssignments)
    .where(
      and(
        eq(shiftAssignments.staffId, staffId),
        gte(shiftAssignments.dutyDate, yesterdayStr),
        lte(shiftAssignments.dutyDate, todayStr)
      )
    )
    .orderBy(desc(shiftAssignments.dutyDate));

  // 1. Check if staff has an open (checked-in, not checked-out) attendance record from yesterday or today
  const openAttendance = await db
    .select()
    .from(attendance)
    .where(
      and(
        eq(attendance.staffId, staffId),
        gte(attendance.dutyDate, yesterdayStr),
        lte(attendance.dutyDate, todayStr)
      )
    )
    .orderBy(desc(attendance.dutyDate));

  const activeOpenAtt = openAttendance.find((a) => a.checkInTime && !a.checkOutTime);
  if (activeOpenAtt) {
    const matchedAsg = candidates.find((c) => c.dutyDate === activeOpenAtt.dutyDate);
    if (matchedAsg) {
      return { assignment: matchedAsg, existingAttendance: activeOpenAtt };
    }
  }

  // 2. Check if yesterday's shift crosses midnight and we are still inside its window (+4h checkout buffer)
  const yesterdayAsg = candidates.find((c) => c.dutyDate === yesterdayStr);
  if (yesterdayAsg && yesterdayAsg.crossesMidnight) {
    const shiftEnd = buildNigeriaDateTime(todayStr, yesterdayAsg.endTime);
    const bufferEnd = new Date(shiftEnd.getTime() + 4 * 60 * 60 * 1000);
    if (now.getTime() <= bufferEnd.getTime()) {
      const att = openAttendance.find((a) => a.dutyDate === yesterdayStr) || null;
      return { assignment: yesterdayAsg, existingAttendance: att };
    }
  }

  // 3. Otherwise return today's assignment
  const todayAsg = candidates.find((c) => c.dutyDate === todayStr) || null;
  const todayAtt = openAttendance.find((a) => a.dutyDate === todayStr) || null;
  return { assignment: todayAsg, existingAttendance: todayAtt };
}

export async function performStaffCheckIn(params: {
  staffId: number;
  userId: number;
  method: 'GPS' | 'QR' | 'MANUAL' | 'BIOMETRIC';
  lat?: number;
  lng?: number;
  qrToken?: string;
  deviceInfo?: string;
  notes?: string;
}) {
  const now = new Date();
  const settings = await getSystemSettings();
  const todayStr = getNigeriaDateString(now);
  const yesterdayStr = addDaysToDateString(todayStr, -1);

  // Resolve assignment (including midnight-crossing night duty)
  const { assignment, existingAttendance } = await resolveShiftAssignmentForNow(params.staffId, now);
  const dutyDate = assignment ? assignment.dutyDate : todayStr;

  // Duplicate check-in prevention
  if (existingAttendance && existingAttendance.checkInTime) {
    throw new Error('DUPLICATE_CHECK_IN: You have already checked in for this duty shift.');
  }
  if (existingAttendance && existingAttendance.status === 'ON_LEAVE') {
    throw new Error('ON_LEAVE: You are currently on approved leave for this date.');
  }

  // Check approved leave for dutyDate
  const approvedLeaves = await db
    .select()
    .from(leaveRequests)
    .where(
      and(
        eq(leaveRequests.staffId, params.staffId),
        eq(leaveRequests.status, 'APPROVED'),
        lte(leaveRequests.startDate, dutyDate),
        gte(leaveRequests.endDate, dutyDate)
      )
    );
  if (approvedLeaves.length > 0) {
    throw new Error('ON_LEAVE: You have approved leave covering this duty date.');
  }

  // Location / Verification check
  let verifiedLocationName = 'FMC Birnin Kudu Main Complex';
  if (params.method === 'QR') {
    if (!settings?.allowQrCheckIn) {
      throw new Error('QR_DISABLED: QR code check-in is currently disabled by administration.');
    }
    const check = verifyQrCheckInToken(params.qrToken || '', [todayStr, yesterdayStr]);
    if (!check.valid) {
      throw new Error('INVALID_QR: Invalid or expired hospital QR attendance token.');
    }
    verifiedLocationName = `QR Station (${check.locationCode})`;
  } else if (params.method === 'GPS' && settings?.requireGpsForCheckIn) {
    if (typeof params.lat !== 'number' || typeof params.lng !== 'number') {
      throw new Error('GPS_REQUIRED: Location coordinates are required for GPS check-in.');
    }
    const locations: Array<{ name: string; lat: number; lng: number; radiusMeters: number }> =
      JSON.parse(settings.approvedLocationsJson || '[]');

    let matchedLoc: string | null = null;
    let minDistance = Infinity;

    for (const loc of locations) {
      const dist = haversineDistanceMeters(params.lat, params.lng, loc.lat, loc.lng);
      if (dist < minDistance) minDistance = dist;
      if (dist <= loc.radiusMeters) {
        matchedLoc = `${loc.name} (${dist}m)`;
        break;
      }
    }

    if (!matchedLoc) {
      const mainDist = haversineDistanceMeters(
        params.lat,
        params.lng,
        settings.geofenceLat,
        settings.geofenceLng
      );
      if (mainDist > settings.geofenceRadiusMeters) {
        throw new Error(
          `OUTSIDE_GEOFENCE: You are ${Math.min(minDistance, mainDist)}m from approved hospital perimeter (limit ${settings.geofenceRadiusMeters}m).`
        );
      }
      verifiedLocationName = `Main Hospital Perimeter (${mainDist}m)`;
    } else {
      verifiedLocationName = matchedLoc;
    }
  }

  // Calculate Late Arrival using shift startTime + gracePeriod
  let lateMinutes = 0;
  let shiftId: number | null = assignment?.shiftId ?? null;
  let graceMins = settings?.lateGraceMinutes ?? 15;

  if (assignment) {
    const shRows = await db.select().from(shifts).where(eq(shifts.id, assignment.shiftId));
    if (shRows[0]) {
      graceMins = shRows[0].gracePeriodMinutes;
    }
    const scheduledStart = buildNigeriaDateTime(assignment.dutyDate, assignment.startTime);
    const diffMins = Math.floor((now.getTime() - scheduledStart.getTime()) / 60000);
    if (diffMins > graceMins) {
      lateMinutes = diffMins;
    }
  } else {
    // Fallback to staff default shift
    const stRows = await db.select().from(staff).where(eq(staff.id, params.staffId));
    if (stRows[0]?.defaultShiftId) {
      shiftId = stRows[0].defaultShiftId;
      const shRows = await db.select().from(shifts).where(eq(shifts.id, shiftId));
      if (shRows[0]) {
        const scheduledStart = buildNigeriaDateTime(todayStr, shRows[0].startTime);
        const diffMins = Math.floor((now.getTime() - scheduledStart.getTime()) / 60000);
        if (diffMins > shRows[0].gracePeriodMinutes) {
          lateMinutes = diffMins;
        }
      }
    }
  }

  const status = lateMinutes > 0 ? 'LATE' : 'ON_DUTY';

  const [record] = await db
    .insert(attendance)
    .values({
      staffId: params.staffId,
      shiftAssignmentId: assignment?.id ?? null,
      shiftId,
      dutyDate,
      checkInTime: now,
      status,
      lateMinutes,
      verificationMethod: params.method,
      checkInLat: params.lat ?? null,
      checkInLng: params.lng ?? null,
      checkInLocationName: verifiedLocationName,
      deviceInfo: params.deviceInfo || '',
      qrTokenUsed: params.qrToken || '',
      notes: params.notes || '',
    })
    .onConflictDoUpdate({
      target: [attendance.staffId, attendance.dutyDate],
      set: {
        checkInTime: now,
        status,
        lateMinutes,
        verificationMethod: params.method,
        checkInLat: params.lat ?? null,
        checkInLng: params.lng ?? null,
        checkInLocationName: verifiedLocationName,
        updatedAt: now,
      },
    })
    .returning();

  await createNotification({
    recipientUserId: params.userId,
    staffId: params.staffId,
    title: lateMinutes > 0 ? `Late Check-In Recorded (${lateMinutes} mins)` : 'Duty Check-In Confirmed',
    message: `Checked in for ${dutyDate} duty via ${params.method} at ${verifiedLocationName}.`,
    category: 'ATTENDANCE',
    relatedEntityType: 'ATTENDANCE',
    relatedEntityId: record.id,
  });

  return record;
}

export async function performStaffCheckOut(params: {
  staffId: number;
  userId: number;
  lat?: number;
  lng?: number;
  notes?: string;
}) {
  const now = new Date();
  const settings = await getSystemSettings();
  const { assignment, existingAttendance } = await resolveShiftAssignmentForNow(params.staffId, now);

  if (!existingAttendance || !existingAttendance.checkInTime) {
    throw new Error('NO_ACTIVE_CHECKIN: You have not checked in for an active shift yet.');
  }
  if (existingAttendance.checkOutTime) {
    throw new Error('ALREADY_CHECKED_OUT: You have already completed check-out for this shift.');
  }

  const checkInMs = new Date(existingAttendance.checkInTime).getTime();
  const workingMinutes = Math.max(0, Math.round((now.getTime() - checkInMs) / 60000));

  let earlyDepartureMinutes = 0;
  let overtimeMinutes = 0;

  if (assignment) {
    const endDateStr = assignment.crossesMidnight
      ? addDaysToDateString(assignment.dutyDate, 1)
      : assignment.dutyDate;
    const scheduledEnd = buildNigeriaDateTime(endDateStr, assignment.endTime);
    const diffFromEnd = Math.round((now.getTime() - scheduledEnd.getTime()) / 60000);

    const earlyGrace = settings?.earlyDepartureGraceMinutes ?? 10;
    const otThreshold = settings?.overtimeThresholdMinutes ?? 30;

    if (diffFromEnd < -earlyGrace) {
      earlyDepartureMinutes = Math.abs(diffFromEnd);
    } else if (diffFromEnd > otThreshold) {
      overtimeMinutes = diffFromEnd;
    }
  } else if (workingMinutes > 480 + (settings?.overtimeThresholdMinutes ?? 30)) {
    overtimeMinutes = workingMinutes - 480;
  }

  const finalStatus = existingAttendance.lateMinutes > 0 ? 'LATE' : 'PRESENT';

  const [updated] = await db
    .update(attendance)
    .set({
      checkOutTime: now,
      status: finalStatus,
      earlyDepartureMinutes,
      workingMinutes,
      overtimeMinutes,
      checkOutLat: params.lat ?? null,
      checkOutLng: params.lng ?? null,
      notes: params.notes || existingAttendance.notes,
      updatedAt: now,
    })
    .where(eq(attendance.id, existingAttendance.id))
    .returning();

  if (assignment) {
    await db
      .update(shiftAssignments)
      .set({ status: 'COMPLETED' })
      .where(eq(shiftAssignments.id, assignment.id));
  }

  await createNotification({
    recipientUserId: params.userId,
    staffId: params.staffId,
    title: 'Duty Check-Out Recorded',
    message: `Checked out after ${(workingMinutes / 60).toFixed(1)} hrs worked${
      overtimeMinutes > 0 ? ` (${overtimeMinutes} mins overtime)` : ''
    }.`,
    category: 'ATTENDANCE',
    relatedEntityType: 'ATTENDANCE',
    relatedEntityId: updated.id,
  });

  return updated;
}

export async function evaluateSwapEligibility(params: {
  requesterStaffId: number;
  targetStaffId: number;
  requesterAssignmentId: number;
  targetAssignmentId: number;
}) {
  const settings = await getSystemSettings();
  const minRestHours = settings?.minRestHoursBetweenShifts ?? 10;

  const [reqStaff] = await db.select().from(staff).where(eq(staff.id, params.requesterStaffId));
  const [tgtStaff] = await db.select().from(staff).where(eq(staff.id, params.targetStaffId));
  const [reqAsg] = await db
    .select()
    .from(shiftAssignments)
    .where(eq(shiftAssignments.id, params.requesterAssignmentId));
  const [tgtAsg] = await db
    .select()
    .from(shiftAssignments)
    .where(eq(shiftAssignments.id, params.targetAssignmentId));

  if (!reqStaff || !tgtStaff || !reqAsg || !tgtAsg) {
    return {
      eligible: false,
      reasons: ['One or more staff profiles or shift assignments could not be found.'],
    };
  }

  const reasons: string[] = [];
  const sameDepartment = reqStaff.departmentId === tgtStaff.departmentId;
  if (!sameDepartment) {
    reasons.push('Staff members belong to different clinical/admin departments.');
  }

  // Check approved leave conflict for both staff on swapped dates
  const reqLeave = await db
    .select()
    .from(leaveRequests)
    .where(
      and(
        eq(leaveRequests.staffId, reqStaff.id),
        eq(leaveRequests.status, 'APPROVED'),
        lte(leaveRequests.startDate, tgtAsg.dutyDate),
        gte(leaveRequests.endDate, tgtAsg.dutyDate)
      )
    );
  const tgtLeave = await db
    .select()
    .from(leaveRequests)
    .where(
      and(
        eq(leaveRequests.staffId, tgtStaff.id),
        eq(leaveRequests.status, 'APPROVED'),
        lte(leaveRequests.startDate, reqAsg.dutyDate),
        gte(leaveRequests.endDate, reqAsg.dutyDate)
      )
    );

  const noLeaveConflict = reqLeave.length === 0 && tgtLeave.length === 0;
  if (!noLeaveConflict) {
    reasons.push('Swap conflicts with an approved leave schedule.');
  }

  // Check overlap if dates differ
  let noOverlap = true;
  if (reqAsg.dutyDate !== tgtAsg.dutyDate) {
    const reqOther = await db
      .select()
      .from(shiftAssignments)
      .where(
        and(
          eq(shiftAssignments.staffId, reqStaff.id),
          eq(shiftAssignments.dutyDate, tgtAsg.dutyDate)
        )
      );
    const tgtOther = await db
      .select()
      .from(shiftAssignments)
      .where(
        and(
          eq(shiftAssignments.staffId, tgtStaff.id),
          eq(shiftAssignments.dutyDate, reqAsg.dutyDate)
        )
      );
    if (reqOther.length > 0 || tgtOther.length > 0) {
      noOverlap = false;
      reasons.push('One of the staff members already has an assigned shift on the swapped date.');
    }
  }

  // Check minimum rest hours against previous/next day shifts for requester
  let minRestSatisfied = true;
  const checkRestFor = async (sId: number, newAsg: typeof reqAsg) => {
    const prevDate = addDaysToDateString(newAsg.dutyDate, -1);
    const prevRows = await db
      .select()
      .from(shiftAssignments)
      .where(and(eq(shiftAssignments.staffId, sId), eq(shiftAssignments.dutyDate, prevDate)));
    if (prevRows[0]) {
      const prevEndDate = prevRows[0].crossesMidnight
        ? newAsg.dutyDate
        : prevRows[0].dutyDate;
      const prevEnd = buildNigeriaDateTime(prevEndDate, prevRows[0].endTime);
      const newStart = buildNigeriaDateTime(newAsg.dutyDate, newAsg.startTime);
      const restHours = (newStart.getTime() - prevEnd.getTime()) / 3600000;
      if (restHours < minRestHours && restHours >= -1) {
        minRestSatisfied = false;
      }
    }
  };

  await checkRestFor(reqStaff.id, tgtAsg);
  await checkRestFor(tgtStaff.id, reqAsg);
  if (!minRestSatisfied) {
    reasons.push(`Minimum ${minRestHours}h rest window between consecutive shifts would be violated.`);
  }

  return {
    eligible: reasons.length === 0,
    sameDepartment,
    noLeaveConflict,
    noOverlap,
    minRestSatisfied,
    reasons,
  };
}

export async function runRotationRuleEngine(params: {
  ruleId: number;
  startDate: string;
  endDate: string;
  actorUserId: number;
}) {
  const [rule] = await db
    .select()
    .from(shiftRotationRules)
    .where(eq(shiftRotationRules.id, params.ruleId));
  if (!rule) throw new Error('Rotation rule not found.');

  const pattern: Array<{ shiftId: number | null; label: string; isRest?: boolean }> = JSON.parse(
    rule.patternJson
  );
  if (!pattern.length) throw new Error('Rotation pattern cannot be empty.');

  const allShifts = await db.select().from(shifts);
  const shiftMap = Object.fromEntries(allShifts.map((s) => [s.id, s]));

  // Get staff in rule department/unit
  const staffQuery = rule.unitId
    ? await db
        .select()
        .from(staff)
        .where(and(eq(staff.unitId, rule.unitId), eq(staff.accountStatus, 'ACTIVE')))
    : rule.departmentId
    ? await db
        .select()
        .from(staff)
        .where(and(eq(staff.departmentId, rule.departmentId), eq(staff.accountStatus, 'ACTIVE')))
    : await db.select().from(staff).where(eq(staff.accountStatus, 'ACTIVE'));

  const stepDays =
    rule.frequency === 'DAILY'
      ? 1
      : rule.frequency === 'WEEKLY'
      ? 7
      : rule.frequency === 'MONTHLY'
      ? 30
      : Math.max(1, rule.intervalDays);

  let assignedCount = 0;
  let skippedManualCount = 0;
  let skippedLeaveCount = 0;

  const startMs = new Date(`${params.startDate}T00:00:00Z`).getTime();
  const endMs = new Date(`${params.endDate}T00:00:00Z`).getTime();
  const effectiveStartMs = new Date(`${rule.effectiveFrom}T00:00:00Z`).getTime();

  for (let ms = startMs; ms <= endMs; ms += 86400000) {
    const dutyDate = new Date(ms).toISOString().slice(0, 10);
    const daysSinceStart = Math.max(0, Math.floor((ms - effectiveStartMs) / 86400000));
    const baseCycleIndex = Math.floor(daysSinceStart / stepDays);

    for (let sIdx = 0; sIdx < staffQuery.length; sIdx++) {
      const member = staffQuery[sIdx];
      // Stagger cohorts across the rotation pattern so departments maintain 24h coverage
      const slot = pattern[(baseCycleIndex + sIdx) % pattern.length];

      // Check approved leave
      const leaves = await db
        .select()
        .from(leaveRequests)
        .where(
          and(
            eq(leaveRequests.staffId, member.id),
            eq(leaveRequests.status, 'APPROVED'),
            lte(leaveRequests.startDate, dutyDate),
            gte(leaveRequests.endDate, dutyDate)
          )
        );
      if (leaves.length > 0) {
        skippedLeaveCount++;
        continue;
      }

      // Check manual override protection
      const existing = await db
        .select()
        .from(shiftAssignments)
        .where(and(eq(shiftAssignments.staffId, member.id), eq(shiftAssignments.dutyDate, dutyDate)));

      if (existing[0] && rule.respectManualOverrides && existing[0].isManualOverride) {
        skippedManualCount++;
        continue;
      }

      if (slot.isRest || !slot.shiftId) {
        await db
          .insert(staffRestDays)
          .values({
            staffId: member.id,
            restDate: dutyDate,
            restType: 'ROTATIONAL',
            notes: `Generated by rotation: ${rule.name}`,
            createdByUserId: params.actorUserId,
          })
          .onConflictDoNothing();
        continue;
      }

      const sh = shiftMap[slot.shiftId];
      if (!sh) continue;

      if (existing[0]) {
        await db
          .update(shiftAssignments)
          .set({
            shiftId: sh.id,
            startTime: sh.startTime,
            endTime: sh.endTime,
            crossesMidnight: sh.crossesMidnight,
            assignmentSource: 'ROTATION',
            notes: `Rotation: ${rule.name}`,
            assignedByUserId: params.actorUserId,
          })
          .where(eq(shiftAssignments.id, existing[0].id));
      } else {
        await db.insert(shiftAssignments).values({
          staffId: member.id,
          departmentId: member.departmentId,
          unitId: member.unitId,
          shiftId: sh.id,
          dutyDate,
          startTime: sh.startTime,
          endTime: sh.endTime,
          crossesMidnight: sh.crossesMidnight,
          assignmentSource: 'ROTATION',
          status: 'SCHEDULED',
          isManualOverride: false,
          notes: `Rotation: ${rule.name}`,
          assignedByUserId: params.actorUserId,
        });
      }
      assignedCount++;
    }
  }

  await db
    .update(shiftRotationRules)
    .set({ lastRunAt: new Date() })
    .where(eq(shiftRotationRules.id, rule.id));

  return {
    ruleName: rule.name,
    staffProcessed: staffQuery.length,
    assignedCount,
    skippedManualCount,
    skippedLeaveCount,
  };
}
