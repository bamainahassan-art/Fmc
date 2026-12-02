import { relations } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  index,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

// 1. Departments
export const departments = pgTable(
  'departments',
  {
    id: serial('id').primaryKey(),
    code: text('code').notNull().unique(),
    name: text('name').notNull().unique(),
    description: text('description').default(''),
    headStaffId: integer('head_staff_id'),
    defaultShiftId: integer('default_shift_id'),
    status: text('status').notNull().default('ACTIVE'), // ACTIVE | INACTIVE
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('departments_status_idx').on(table.status)]
);

// 2. Units
export const units = pgTable(
  'units',
  {
    id: serial('id').primaryKey(),
    departmentId: integer('department_id')
      .references(() => departments.id, { onDelete: 'cascade' })
      .notNull(),
    code: text('code').notNull().unique(),
    name: text('name').notNull(),
    headStaffId: integer('head_staff_id'),
    status: text('status').notNull().default('ACTIVE'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('units_dept_idx').on(table.departmentId)]
);

// 3. Shifts
export const shifts = pgTable('shifts', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  shiftType: text('shift_type').notNull(), // MORNING | AFTERNOON | NIGHT | GENERAL | CUSTOM
  startTime: text('start_time').notNull(), // HH:MM 24h
  endTime: text('end_time').notNull(), // HH:MM 24h
  crossesMidnight: boolean('crosses_midnight').notNull().default(false),
  gracePeriodMinutes: integer('grace_period_minutes').notNull().default(15),
  colorHex: text('color_hex').notNull().default('#0B2A4A'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 4. Staff
export const staff = pgTable(
  'staff',
  {
    id: serial('id').primaryKey(),
    staffCode: text('staff_code').notNull().unique(), // e.g. FMCBK/MED/001
    fullName: text('full_name').notNull(),
    photoUrl: text('photo_url').default(''),
    departmentId: integer('department_id').references(() => departments.id),
    unitId: integer('unit_id').references(() => units.id),
    designation: text('designation').notNull(),
    employmentCategory: text('employment_category').notNull(), // Clinical | Nursing | Allied Health | Administrative | Technical | Support
    phoneNumber: text('phone_number').notNull(),
    officialEmail: text('official_email').notNull().unique(),
    dateOfEmployment: text('date_of_employment').notNull(), // YYYY-MM-DD
    defaultShiftId: integer('default_shift_id').references(() => shifts.id),
    accountStatus: text('account_status').notNull().default('ACTIVE'), // ACTIVE | SUSPENDED | ON_LEAVE | INACTIVE
    annualLeaveBalance: integer('annual_leave_balance').notNull().default(30),
    casualLeaveBalance: integer('casual_leave_balance').notNull().default(7),
    sickLeaveBalance: integer('sick_leave_balance').notNull().default(14),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('staff_dept_idx').on(table.departmentId),
    index('staff_unit_idx').on(table.unitId),
    index('staff_status_idx').on(table.accountStatus),
  ]
);

// 5. Users
export const users = pgTable(
  'users',
  {
    id: serial('id').primaryKey(),
    uid: text('uid').notNull().unique(), // Firebase Auth UID or local staff UID
    email: text('email').notNull().unique(),
    fullName: text('full_name').notNull().default('Staff Member'),
    role: text('role').notNull().default('STAFF'), // SUPER_ADMIN | HR_ADMIN | HOD | STAFF
    staffId: integer('staff_id').references(() => staff.id),
    passwordHash: text('password_hash'),
    passwordSalt: text('password_salt'),
    mfaEnabled: boolean('mfa_enabled').notNull().default(false),
    mfaOtpHash: text('mfa_otp_hash'),
    mfaOtpExpiresAt: timestamp('mfa_otp_expires_at'),
    resetTokenHash: text('reset_token_hash'),
    resetTokenExpiresAt: timestamp('reset_token_expires_at'),
    accountStatus: text('account_status').notNull().default('ACTIVE'),
    lastLoginAt: timestamp('last_login_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('users_role_idx').on(table.role)]
);

// 6. Shift Assignments
export const shiftAssignments = pgTable(
  'shift_assignments',
  {
    id: serial('id').primaryKey(),
    staffId: integer('staff_id')
      .references(() => staff.id, { onDelete: 'cascade' })
      .notNull(),
    departmentId: integer('department_id').references(() => departments.id),
    unitId: integer('unit_id').references(() => units.id),
    shiftId: integer('shift_id')
      .references(() => shifts.id)
      .notNull(),
    dutyDate: text('duty_date').notNull(), // YYYY-MM-DD
    startTime: text('start_time').notNull(), // HH:MM
    endTime: text('end_time').notNull(), // HH:MM
    crossesMidnight: boolean('crosses_midnight').notNull().default(false),
    assignmentSource: text('assignment_source').notNull().default('MANUAL'), // MANUAL | ROTATION | BULK | REPLACEMENT | SWAP
    status: text('status').notNull().default('SCHEDULED'), // SCHEDULED | COMPLETED | CANCELLED | REPLACED | ON_LEAVE | OFF_DUTY
    isManualOverride: boolean('is_manual_override').notNull().default(false),
    notes: text('notes').default(''),
    assignedByUserId: integer('assigned_by_user_id').references(() => users.id),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('shift_assignments_staff_date_uniq').on(table.staffId, table.dutyDate),
    index('shift_assignments_date_idx').on(table.dutyDate),
    index('shift_assignments_dept_idx').on(table.departmentId),
  ]
);

// 7. Shift Rotation Rules
export const shiftRotationRules = pgTable('shift_rotation_rules', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  departmentId: integer('department_id').references(() => departments.id),
  unitId: integer('unit_id').references(() => units.id),
  frequency: text('frequency').notNull(), // DAILY | WEEKLY | MONTHLY | CUSTOM
  intervalDays: integer('interval_days').notNull().default(7),
  patternJson: text('pattern_json').notNull(), // JSON array of { shiftId: number | null, label: string, isRest?: boolean }
  effectiveFrom: text('effective_from').notNull(), // YYYY-MM-DD
  effectiveTo: text('effective_to'),
  respectManualOverrides: boolean('respect_manual_overrides').notNull().default(true),
  isActive: boolean('is_active').notNull().default(true),
  lastRunAt: timestamp('last_run_at'),
  createdByUserId: integer('created_by_user_id').references(() => users.id),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 8. Attendance
export const attendance = pgTable(
  'attendance',
  {
    id: serial('id').primaryKey(),
    staffId: integer('staff_id')
      .references(() => staff.id, { onDelete: 'cascade' })
      .notNull(),
    shiftAssignmentId: integer('shift_assignment_id').references(() => shiftAssignments.id),
    shiftId: integer('shift_id').references(() => shifts.id),
    dutyDate: text('duty_date').notNull(), // Shift duty date YYYY-MM-DD (even for midnight-crossing shifts!)
    checkInTime: timestamp('check_in_time'),
    checkOutTime: timestamp('check_out_time'),
    status: text('status').notNull().default('PRESENT'), // PRESENT | LATE | ABSENT | ON_LEAVE | OFF_DUTY | ON_DUTY | INCOMPLETE
    lateMinutes: integer('late_minutes').notNull().default(0),
    earlyDepartureMinutes: integer('early_departure_minutes').notNull().default(0),
    workingMinutes: integer('working_minutes').notNull().default(0),
    overtimeMinutes: integer('overtime_minutes').notNull().default(0),
    verificationMethod: text('verification_method').notNull().default('GPS'), // GPS | QR | MANUAL | BIOMETRIC
    checkInLat: doublePrecision('check_in_lat'),
    checkInLng: doublePrecision('check_in_lng'),
    checkInLocationName: text('check_in_location_name').default('FMC Birnin Kudu Main Complex'),
    checkOutLat: doublePrecision('check_out_lat'),
    checkOutLng: doublePrecision('check_out_lng'),
    deviceInfo: text('device_info').default(''),
    qrTokenUsed: text('qr_token_used').default(''),
    notes: text('notes').default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('attendance_staff_duty_date_uniq').on(table.staffId, table.dutyDate),
    index('attendance_duty_date_idx').on(table.dutyDate),
    index('attendance_status_idx').on(table.status),
  ]
);

// 9. Shift Swap Requests
export const shiftSwapRequests = pgTable(
  'shift_swap_requests',
  {
    id: serial('id').primaryKey(),
    requesterStaffId: integer('requester_staff_id')
      .references(() => staff.id)
      .notNull(),
    targetStaffId: integer('target_staff_id')
      .references(() => staff.id)
      .notNull(),
    requesterAssignmentId: integer('requester_assignment_id')
      .references(() => shiftAssignments.id)
      .notNull(),
    targetAssignmentId: integer('target_assignment_id')
      .references(() => shiftAssignments.id)
      .notNull(),
    dutyDate: text('duty_date').notNull(),
    targetDutyDate: text('target_duty_date').notNull(),
    reason: text('reason').notNull(),
    status: text('status').notNull().default('PENDING_PEER'), // PENDING_PEER | PENDING_HOD | APPROVED | REJECTED | CANCELLED
    peerRespondedAt: timestamp('peer_responded_at'),
    hodApprovedByUserId: integer('hod_approved_by_user_id').references(() => users.id),
    hodDecisionNotes: text('hod_decision_notes').default(''),
    hodDecidedAt: timestamp('hod_decided_at'),
    eligibilityCheckJson: text('eligibility_check_json').default('{}'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('swap_status_idx').on(table.status)]
);

// 10. Shift Replacement Records
export const shiftReplacementRecords = pgTable('shift_replacement_records', {
  id: serial('id').primaryKey(),
  originalStaffId: integer('original_staff_id')
    .references(() => staff.id)
    .notNull(),
  replacementStaffId: integer('replacement_staff_id')
    .references(() => staff.id)
    .notNull(),
  assignmentId: integer('assignment_id').references(() => shiftAssignments.id),
  dutyDate: text('duty_date').notNull(),
  shiftId: integer('shift_id')
    .references(() => shifts.id)
    .notNull(),
  reason: text('reason').notNull(),
  isEmergency: boolean('is_emergency').notNull().default(false),
  approvedByUserId: integer('approved_by_user_id').references(() => users.id),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 11. Staff Rest Days
export const staffRestDays = pgTable(
  'staff_rest_days',
  {
    id: serial('id').primaryKey(),
    staffId: integer('staff_id')
      .references(() => staff.id, { onDelete: 'cascade' })
      .notNull(),
    restDate: text('rest_date').notNull(), // YYYY-MM-DD
    restType: text('rest_type').notNull().default('WEEKLY'), // WEEKLY | ROTATIONAL | COMPENSATORY
    notes: text('notes').default(''),
    createdByUserId: integer('created_by_user_id').references(() => users.id),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('rest_days_staff_date_uniq').on(table.staffId, table.restDate)]
);

// 12. Leave Requests
export const leaveRequests = pgTable(
  'leave_requests',
  {
    id: serial('id').primaryKey(),
    staffId: integer('staff_id')
      .references(() => staff.id, { onDelete: 'cascade' })
      .notNull(),
    leaveType: text('leave_type').notNull(), // ANNUAL | CASUAL | SICK | MATERNITY | STUDY | EMERGENCY | OTHER
    startDate: text('start_date').notNull(), // YYYY-MM-DD
    endDate: text('end_date').notNull(), // YYYY-MM-DD
    totalDays: integer('total_days').notNull(),
    reason: text('reason').notNull(),
    documentRef: text('document_ref').default(''),
    status: text('status').notNull().default('PENDING_HOD'), // PENDING_HOD | PENDING_HR | APPROVED | REJECTED | CANCELLED
    hodReviewedByUserId: integer('hod_reviewed_by_user_id').references(() => users.id),
    hodReviewNotes: text('hod_review_notes').default(''),
    hodReviewedAt: timestamp('hod_reviewed_at'),
    hrDecidedByUserId: integer('hr_decided_by_user_id').references(() => users.id),
    hrDecisionNotes: text('hr_decision_notes').default(''),
    hrDecidedAt: timestamp('hr_decided_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('leave_status_idx').on(table.status), index('leave_staff_idx').on(table.staffId)]
);

// 13. Attendance Corrections
export const attendanceCorrections = pgTable(
  'attendance_corrections',
  {
    id: serial('id').primaryKey(),
    staffId: integer('staff_id')
      .references(() => staff.id, { onDelete: 'cascade' })
      .notNull(),
    attendanceId: integer('attendance_id').references(() => attendance.id),
    attendanceDate: text('attendance_date').notNull(), // YYYY-MM-DD
    requestedCheckIn: text('requested_check_in').notNull(), // HH:MM
    requestedCheckOut: text('requested_check_out').notNull(), // HH:MM
    reason: text('reason').notNull(),
    evidenceRef: text('evidence_ref').default(''),
    status: text('status').notNull().default('PENDING'), // PENDING | APPROVED | REJECTED
    reviewedByUserId: integer('reviewed_by_user_id').references(() => users.id),
    reviewNotes: text('review_notes').default(''),
    reviewedAt: timestamp('reviewed_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('correction_status_idx').on(table.status)]
);

// 14. Notifications
export const notifications = pgTable(
  'notifications',
  {
    id: serial('id').primaryKey(),
    recipientUserId: integer('recipient_user_id').references(() => users.id, { onDelete: 'cascade' }),
    staffId: integer('staff_id').references(() => staff.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    message: text('message').notNull(),
    category: text('category').notNull().default('SYSTEM'), // SHIFT | ATTENDANCE | SWAP | LEAVE | CORRECTION | EMERGENCY | SYSTEM
    channel: text('channel').notNull().default('IN_APP'), // IN_APP | EMAIL | SMS
    isRead: boolean('is_read').notNull().default(false),
    relatedEntityType: text('related_entity_type').default(''),
    relatedEntityId: integer('related_entity_id'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('notifications_user_idx').on(table.recipientUserId, table.isRead)]
);

// 15. Holidays
export const holidays = pgTable('holidays', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  holidayDate: text('holiday_date').notNull().unique(), // YYYY-MM-DD
  holidayType: text('holiday_type').notNull().default('PUBLIC'), // PUBLIC | HOSPITAL | RELIGIOUS
  description: text('description').default(''),
  isRecurring: boolean('is_recurring').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 16. Attendance Settings
export const attendanceSettings = pgTable('attendance_settings', {
  id: serial('id').primaryKey(),
  hospitalName: text('hospital_name').notNull().default('Federal Medical Centre, Birnin Kudu'),
  hospitalCode: text('hospital_code').notNull().default('FMCBK'),
  geofenceLat: doublePrecision('geofence_lat').notNull().default(11.4519), // Birnin Kudu, Jigawa State
  geofenceLng: doublePrecision('geofence_lng').notNull().default(9.4902),
  geofenceRadiusMeters: integer('geofence_radius_meters').notNull().default(600),
  approvedLocationsJson: text('approved_locations_json')
    .notNull()
    .default(
      '[{"name":"Main Clinical Complex & A&E","lat":11.4519,"lng":9.4902,"radiusMeters":600},{"name":"Maternity & Paediatric Wing","lat":11.4528,"lng":9.4914,"radiusMeters":400},{"name":"Admin & Records Block","lat":11.4511,"lng":9.4895,"radiusMeters":350}]'
    ),
  lateGraceMinutes: integer('late_grace_minutes').notNull().default(15),
  earlyDepartureGraceMinutes: integer('early_departure_grace_minutes').notNull().default(10),
  overtimeThresholdMinutes: integer('overtime_threshold_minutes').notNull().default(30),
  minRestHoursBetweenShifts: integer('min_rest_hours_between_shifts').notNull().default(10),
  requireGpsForCheckIn: boolean('require_gps_for_check_in').notNull().default(true),
  allowQrCheckIn: boolean('allow_qr_check_in').notNull().default(true),
  biometricIntegrationEnabled: boolean('biometric_integration_enabled').notNull().default(false),
  sessionTimeoutMinutes: integer('session_timeout_minutes').notNull().default(30),
  requireAdminMfa: boolean('require_admin_mfa').notNull().default(true),
  emailNotificationsEnabled: boolean('email_notifications_enabled').notNull().default(true),
  smsNotificationsEnabled: boolean('sms_notifications_enabled').notNull().default(false),
  updatedByUserId: integer('updated_by_user_id').references(() => users.id),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 17. Audit Logs
export const auditLogs = pgTable(
  'audit_logs',
  {
    id: serial('id').primaryKey(),
    actorUserId: integer('actor_user_id').references(() => users.id),
    actorEmail: text('actor_email').notNull().default('system'),
    actorRole: text('actor_role').notNull().default('SYSTEM'),
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id').default(''),
    detailsJson: text('details_json').default('{}'),
    ipAddress: text('ip_address').default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('audit_logs_created_idx').on(table.createdAt),
    index('audit_logs_entity_idx').on(table.entityType),
  ]
);

// Relations
export const departmentsRelations = relations(departments, ({ many }) => ({
  units: many(units),
  staff: many(staff),
}));

export const unitsRelations = relations(units, ({ one, many }) => ({
  department: one(departments, {
    fields: [units.departmentId],
    references: [departments.id],
  }),
  staff: many(staff),
}));

export const staffRelations = relations(staff, ({ one, many }) => ({
  department: one(departments, {
    fields: [staff.departmentId],
    references: [departments.id],
  }),
  unit: one(units, {
    fields: [staff.unitId],
    references: [units.id],
  }),
  defaultShift: one(shifts, {
    fields: [staff.defaultShiftId],
    references: [shifts.id],
  }),
  assignments: many(shiftAssignments),
  attendanceRecords: many(attendance),
  leaveRequests: many(leaveRequests),
  restDays: many(staffRestDays),
}));
