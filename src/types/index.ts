export type UserRole = 'SUPER_ADMIN' | 'HR_ADMIN' | 'HOD' | 'STAFF';

export type PageId =
  | 'staff-dashboard'
  | 'check-in'
  | 'attendance-history'
  | 'shift-management'
  | 'shift-rotation'
  | 'duty-roster'
  | 'shift-swap'
  | 'leave'
  | 'corrections'
  | 'department-dashboard'
  | 'hr-dashboard'
  | 'staff-management'
  | 'department-management'
  | 'reports'
  | 'settings'
  | 'audit-logs'
  | 'profile';

export interface SessionUser {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  role: UserRole;
  mfaEnabled: boolean;
  authSource: 'firebase' | 'portal';
}

export interface StaffProfile {
  id: number;
  staffCode: string;
  fullName: string;
  photoUrl: string;
  departmentId: number | null;
  unitId: number | null;
  departmentName: string;
  unitName: string;
  designation: string;
  employmentCategory: string;
  phoneNumber: string;
  officialEmail: string;
  dateOfEmployment: string;
  defaultShiftId: number | null;
  accountStatus: string;
  annualLeaveBalance: number;
  casualLeaveBalance: number;
  sickLeaveBalance: number;
  role?: UserRole;
}

export interface AttendanceSettings {
  id: number;
  hospitalName: string;
  hospitalCode: string;
  geofenceLat: number;
  geofenceLng: number;
  geofenceRadiusMeters: number;
  approvedLocationsJson: string;
  lateGraceMinutes: number;
  earlyDepartureGraceMinutes: number;
  overtimeThresholdMinutes: number;
  minRestHoursBetweenShifts: number;
  requireGpsForCheckIn: boolean;
  allowQrCheckIn: boolean;
  biometricIntegrationEnabled: boolean;
  sessionTimeoutMinutes: number;
  requireAdminMfa: boolean;
  emailNotificationsEnabled: boolean;
  smsNotificationsEnabled: boolean;
}

export interface ShiftItem {
  id: number;
  code: string;
  name: string;
  shiftType: string;
  startTime: string;
  endTime: string;
  crossesMidnight: boolean;
  gracePeriodMinutes: number;
  colorHex: string;
  isActive: boolean;
}

export interface NotificationItem {
  id: number;
  title: string;
  message: string;
  category: string;
  isRead: boolean;
  createdAt: string;
}
