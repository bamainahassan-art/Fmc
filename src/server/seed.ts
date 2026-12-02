import { eq } from 'drizzle-orm';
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
import { addDaysToDateString, buildNigeriaDateTime, getNigeriaDateString } from './security.ts';

let seedPromise: Promise<void> | null = null;

export async function ensureDatabaseSeeded(): Promise<void> {
  if (!seedPromise) {
    seedPromise = runSeed().catch((err) => {
      seedPromise = null;
      console.error('Database seed failed:', err);
      throw err;
    });
  }
  return seedPromise;
}

async function runSeed(): Promise<void> {
  const existingDepts = await db.select({ id: departments.id }).from(departments).limit(1);
  if (existingDepts.length > 0) {
    return;
  }

  const today = getNigeriaDateString();

  // 1. Attendance Settings
  await db.insert(attendanceSettings).values({
    hospitalName: 'Federal Medical Centre, Birnin Kudu',
    hospitalCode: 'FMCBK',
    geofenceLat: 11.4519,
    geofenceLng: 9.4902,
    geofenceRadiusMeters: 600,
    approvedLocationsJson: JSON.stringify([
      { name: 'Main Clinical Complex & A&E', lat: 11.4519, lng: 9.4902, radiusMeters: 600 },
      { name: 'Maternity & Paediatric Wing', lat: 11.4528, lng: 9.4914, radiusMeters: 450 },
      { name: 'Admin & Records Block', lat: 11.4511, lng: 9.4895, radiusMeters: 400 },
      { name: 'Medical Laboratory & Blood Bank', lat: 11.4523, lng: 9.4899, radiusMeters: 350 },
    ]),
    lateGraceMinutes: 15,
    earlyDepartureGraceMinutes: 10,
    overtimeThresholdMinutes: 30,
    minRestHoursBetweenShifts: 10,
    requireGpsForCheckIn: true,
    allowQrCheckIn: true,
    biometricIntegrationEnabled: false,
    sessionTimeoutMinutes: 30,
    requireAdminMfa: true,
    emailNotificationsEnabled: true,
    smsNotificationsEnabled: false,
  });

  // 2. Shifts
  const insertedShifts = await db
    .insert(shifts)
    .values([
      {
        code: 'MORN',
        name: 'Morning Shift',
        shiftType: 'MORNING',
        startTime: '08:00',
        endTime: '16:00',
        crossesMidnight: false,
        gracePeriodMinutes: 15,
        colorHex: '#0284C7',
        isActive: true,
      },
      {
        code: 'AFTN',
        name: 'Afternoon Shift',
        shiftType: 'AFTERNOON',
        startTime: '16:00',
        endTime: '23:59',
        crossesMidnight: false,
        gracePeriodMinutes: 15,
        colorHex: '#D97706',
        isActive: true,
      },
      {
        code: 'NGHT',
        name: 'Night Duty (10PM - 6AM)',
        shiftType: 'NIGHT',
        startTime: '22:00',
        endTime: '06:00',
        crossesMidnight: true,
        gracePeriodMinutes: 15,
        colorHex: '#0B2A4A',
        isActive: true,
      },
      {
        code: 'NGHT_MID',
        name: 'Night Shift (12AM - 8AM)',
        shiftType: 'NIGHT',
        startTime: '00:00',
        endTime: '08:00',
        crossesMidnight: false,
        gracePeriodMinutes: 15,
        colorHex: '#1E3A8A',
        isActive: true,
      },
      {
        code: 'GEN',
        name: 'General Duty Shift',
        shiftType: 'GENERAL',
        startTime: '08:00',
        endTime: '16:00',
        crossesMidnight: false,
        gracePeriodMinutes: 15,
        colorHex: '#0F766E',
        isActive: true,
      },
    ])
    .returning();

  const shiftMap = Object.fromEntries(insertedShifts.map((s) => [s.code, s]));

  // 3. Departments
  const insertedDepts = await db
    .insert(departments)
    .values([
      {
        code: 'ADM',
        name: 'Administration & Human Resources',
        description: 'Hospital executive management, human resources, payroll, and medical records.',
        defaultShiftId: shiftMap['GEN'].id,
        status: 'ACTIVE',
      },
      {
        code: 'MED',
        name: 'Internal Medicine',
        description: 'Adult medical wards, specialist outpatient clinics, and chronic care.',
        defaultShiftId: shiftMap['MORN'].id,
        status: 'ACTIVE',
      },
      {
        code: 'NUR',
        name: 'Nursing Services',
        description: '24-hour inpatient ward nursing care, ICU, and surgical theatre nursing.',
        defaultShiftId: shiftMap['MORN'].id,
        status: 'ACTIVE',
      },
      {
        code: 'A&E',
        name: 'Accident & Emergency',
        description: '24/7 acute trauma, triage, resuscitation, and emergency stabilization.',
        defaultShiftId: shiftMap['MORN'].id,
        status: 'ACTIVE',
      },
      {
        code: 'O&G',
        name: 'Obstetrics & Gynaecology',
        description: 'Labour ward, antenatal clinic, postnatal care, and maternal health.',
        defaultShiftId: shiftMap['MORN'].id,
        status: 'ACTIVE',
      },
      {
        code: 'LAB',
        name: 'Medical Laboratory Services',
        description: 'Haematology, blood bank, microbiology, and chemical pathology diagnostics.',
        defaultShiftId: shiftMap['MORN'].id,
        status: 'ACTIVE',
      },
    ])
    .returning();

  const deptMap = Object.fromEntries(insertedDepts.map((d) => [d.code, d]));

  // 4. Units
  const insertedUnits = await db
    .insert(units)
    .values([
      { departmentId: deptMap['ADM'].id, code: 'ADM-HR', name: 'Human Resources Unit' },
      { departmentId: deptMap['ADM'].id, code: 'ADM-HIM', name: 'Health Information Management' },
      { departmentId: deptMap['MED'].id, code: 'MED-MMW', name: 'Male Medical Ward' },
      { departmentId: deptMap['MED'].id, code: 'MED-FMW', name: 'Female Medical Ward' },
      { departmentId: deptMap['NUR'].id, code: 'NUR-ICU', name: 'Intensive Care Unit (ICU)' },
      { departmentId: deptMap['NUR'].id, code: 'NUR-SW', name: 'Surgical Ward' },
      { departmentId: deptMap['A&E'].id, code: 'AE-TRI', name: 'Triage & Trauma Bay' },
      { departmentId: deptMap['A&E'].id, code: 'AE-RES', name: 'Emergency Resuscitation' },
      { departmentId: deptMap['O&G'].id, code: 'OG-LAB', name: 'Labour & Delivery Suite' },
      { departmentId: deptMap['O&G'].id, code: 'OG-ANC', name: 'Antenatal Clinic' },
      { departmentId: deptMap['LAB'].id, code: 'LAB-HAEM', name: 'Haematology & Blood Bank' },
      { departmentId: deptMap['LAB'].id, code: 'LAB-CHEM', name: 'Chemical Pathology' },
    ])
    .returning();

  const unitMap = Object.fromEntries(insertedUnits.map((u) => [u.code, u]));

  // 5. Staff Members (18 realistic FMC Birnin Kudu personnel)
  const staffSeed = [
    {
      staffCode: 'FMCBK/ADM/001',
      fullName: 'Dr. Ibrahim Abdullahi',
      photoUrl: '/src/assets/images/avatar_medical_director_1796228661677.jpg',
      departmentId: deptMap['ADM'].id,
      unitId: unitMap['ADM-HR'].id,
      designation: 'Chief Medical Director',
      employmentCategory: 'Clinical',
      phoneNumber: '+234 803 412 8890',
      officialEmail: 'cmd@fmcbk.gov.ng',
      dateOfEmployment: '2016-04-12',
      defaultShiftId: shiftMap['GEN'].id,
      role: 'SUPER_ADMIN',
    },
    {
      staffCode: 'FMCBK/ADM/002',
      fullName: 'Hajiya Amina Suleiman',
      photoUrl: '/src/assets/images/avatar_hr_admin_1796228662775.jpg',
      departmentId: deptMap['ADM'].id,
      unitId: unitMap['ADM-HR'].id,
      designation: 'Director of Human Resources',
      employmentCategory: 'Administrative',
      phoneNumber: '+234 802 771 4520',
      officialEmail: 'hr.director@fmcbk.gov.ng',
      dateOfEmployment: '2017-08-01',
      defaultShiftId: shiftMap['GEN'].id,
      role: 'HR_ADMIN',
    },
    {
      staffCode: 'FMCBK/NUR/001',
      fullName: 'Matron Zainab Garba',
      photoUrl: '/src/assets/images/avatar_matron_nurse_1796228661749.jpg',
      departmentId: deptMap['NUR'].id,
      unitId: unitMap['NUR-ICU'].id,
      designation: 'Chief Nursing Officer (HOD)',
      employmentCategory: 'Nursing',
      phoneNumber: '+234 806 239 1144',
      officialEmail: 'zainab.garba@fmcbk.gov.ng',
      dateOfEmployment: '2015-02-19',
      defaultShiftId: shiftMap['MORN'].id,
      role: 'HOD',
    },
    {
      staffCode: 'FMCBK/MED/001',
      fullName: 'Dr. Yusuf Bello',
      photoUrl: '',
      departmentId: deptMap['MED'].id,
      unitId: unitMap['MED-MMW'].id,
      designation: 'Consultant Physician (HOD)',
      employmentCategory: 'Clinical',
      phoneNumber: '+234 803 884 2219',
      officialEmail: 'yusuf.bello@fmcbk.gov.ng',
      dateOfEmployment: '2018-01-15',
      defaultShiftId: shiftMap['MORN'].id,
      role: 'HOD',
    },
    {
      staffCode: 'FMCBK/A&E/001',
      fullName: 'Dr. Fatima Danjuma',
      photoUrl: '',
      departmentId: deptMap['A&E'].id,
      unitId: unitMap['AE-TRI'].id,
      designation: 'Head of Accident & Emergency',
      employmentCategory: 'Clinical',
      phoneNumber: '+234 809 341 7822',
      officialEmail: 'fatima.danjuma@fmcbk.gov.ng',
      dateOfEmployment: '2019-06-10',
      defaultShiftId: shiftMap['MORN'].id,
      role: 'HOD',
    },
    {
      staffCode: 'FMCBK/LAB/001',
      fullName: 'MLS Abdulkadir Musa',
      photoUrl: '',
      departmentId: deptMap['LAB'].id,
      unitId: unitMap['LAB-HAEM'].id,
      designation: 'Chief Medical Lab Scientist (HOD)',
      employmentCategory: 'Allied Health',
      phoneNumber: '+234 805 661 3008',
      officialEmail: 'abdulkadir.musa@fmcbk.gov.ng',
      dateOfEmployment: '2017-11-03',
      defaultShiftId: shiftMap['MORN'].id,
      role: 'HOD',
    },
    {
      staffCode: 'FMCBK/NUR/002',
      fullName: 'Nurse Halima Sadiq',
      photoUrl: '',
      departmentId: deptMap['NUR'].id,
      unitId: unitMap['NUR-ICU'].id,
      designation: 'Principal Nursing Officer',
      employmentCategory: 'Nursing',
      phoneNumber: '+234 803 912 4401',
      officialEmail: 'halima.sadiq@fmcbk.gov.ng',
      dateOfEmployment: '2020-03-11',
      defaultShiftId: shiftMap['MORN'].id,
      role: 'STAFF',
    },
    {
      staffCode: 'FMCBK/NUR/003',
      fullName: 'Nurse Tukur Babangida',
      photoUrl: '',
      departmentId: deptMap['NUR'].id,
      unitId: unitMap['NUR-SW'].id,
      designation: 'Senior Nursing Officer',
      employmentCategory: 'Nursing',
      phoneNumber: '+234 806 445 9912',
      officialEmail: 'tukur.babangida@fmcbk.gov.ng',
      dateOfEmployment: '2021-05-18',
      defaultShiftId: shiftMap['AFTN'].id,
      role: 'STAFF',
    },
    {
      staffCode: 'FMCBK/NUR/004',
      fullName: 'Nurse Blessing Okafor',
      photoUrl: '',
      departmentId: deptMap['NUR'].id,
      unitId: unitMap['NUR-ICU'].id,
      designation: 'Nursing Officer I',
      employmentCategory: 'Nursing',
      phoneNumber: '+234 813 778 2104',
      officialEmail: 'blessing.okafor@fmcbk.gov.ng',
      dateOfEmployment: '2022-01-24',
      defaultShiftId: shiftMap['NGHT'].id,
      role: 'STAFF',
    },
    {
      staffCode: 'FMCBK/MED/002',
      fullName: 'Dr. Umar Farouk',
      photoUrl: '',
      departmentId: deptMap['MED'].id,
      unitId: unitMap['MED-MMW'].id,
      designation: 'Senior Medical Officer',
      employmentCategory: 'Clinical',
      phoneNumber: '+234 803 551 7742',
      officialEmail: 'umar.farouk@fmcbk.gov.ng',
      dateOfEmployment: '2020-09-07',
      defaultShiftId: shiftMap['MORN'].id,
      role: 'STAFF',
    },
    {
      staffCode: 'FMCBK/MED/003',
      fullName: 'Dr. Sani Abubakar',
      photoUrl: '',
      departmentId: deptMap['MED'].id,
      unitId: unitMap['MED-FMW'].id,
      designation: 'Medical Officer',
      employmentCategory: 'Clinical',
      phoneNumber: '+234 802 119 8834',
      officialEmail: 'sani.abubakar@fmcbk.gov.ng',
      dateOfEmployment: '2022-07-12',
      defaultShiftId: shiftMap['AFTN'].id,
      role: 'STAFF',
    },
    {
      staffCode: 'FMCBK/A&E/002',
      fullName: 'Dr. Chinedu Eze',
      photoUrl: '',
      departmentId: deptMap['A&E'].id,
      unitId: unitMap['AE-RES'].id,
      designation: 'Emergency Medical Officer',
      employmentCategory: 'Clinical',
      phoneNumber: '+234 803 290 6611',
      officialEmail: 'chinedu.eze@fmcbk.gov.ng',
      dateOfEmployment: '2021-10-04',
      defaultShiftId: shiftMap['NGHT'].id,
      role: 'STAFF',
    },
    {
      staffCode: 'FMCBK/A&E/003',
      fullName: 'Nurse Aisha Mohammed',
      photoUrl: '',
      departmentId: deptMap['A&E'].id,
      unitId: unitMap['AE-TRI'].id,
      designation: 'Trauma Nursing Officer',
      employmentCategory: 'Nursing',
      phoneNumber: '+234 806 883 1205',
      officialEmail: 'aisha.mohammed@fmcbk.gov.ng',
      dateOfEmployment: '2021-11-15',
      defaultShiftId: shiftMap['MORN'].id,
      role: 'STAFF',
    },
    {
      staffCode: 'FMCBK/O&G/001',
      fullName: 'Dr. Sadiya Lawan',
      photoUrl: '',
      departmentId: deptMap['O&G'].id,
      unitId: unitMap['OG-LAB'].id,
      designation: 'Consultant Obstetrician (HOD)',
      employmentCategory: 'Clinical',
      phoneNumber: '+234 805 402 9981',
      officialEmail: 'sadiya.lawan@fmcbk.gov.ng',
      dateOfEmployment: '2018-04-02',
      defaultShiftId: shiftMap['MORN'].id,
      role: 'HOD',
    },
    {
      staffCode: 'FMCBK/O&G/002',
      fullName: 'Midwife Maryam Usman',
      photoUrl: '',
      departmentId: deptMap['O&G'].id,
      unitId: unitMap['OG-LAB'].id,
      designation: 'Senior Midwifery Officer',
      employmentCategory: 'Nursing',
      phoneNumber: '+234 803 771 5529',
      officialEmail: 'maryam.usman@fmcbk.gov.ng',
      dateOfEmployment: '2020-06-22',
      defaultShiftId: shiftMap['AFTN'].id,
      role: 'STAFF',
    },
    {
      staffCode: 'FMCBK/LAB/002',
      fullName: 'MLS Hauwa Idris',
      photoUrl: '',
      departmentId: deptMap['LAB'].id,
      unitId: unitMap['LAB-CHEM'].id,
      designation: 'Medical Laboratory Scientist',
      employmentCategory: 'Allied Health',
      phoneNumber: '+234 809 112 7384',
      officialEmail: 'hauwa.idris@fmcbk.gov.ng',
      dateOfEmployment: '2021-02-08',
      defaultShiftId: shiftMap['MORN'].id,
      role: 'STAFF',
    },
    {
      staffCode: 'FMCBK/ADM/003',
      fullName: 'Engr. Bashir Yakubu',
      photoUrl: '',
      departmentId: deptMap['ADM'].id,
      unitId: unitMap['ADM-HIM'].id,
      designation: 'Biomedical & Facilities Engineer',
      employmentCategory: 'Technical',
      phoneNumber: '+234 803 614 9023',
      officialEmail: 'bashir.yakubu@fmcbk.gov.ng',
      dateOfEmployment: '2019-09-16',
      defaultShiftId: shiftMap['GEN'].id,
      role: 'STAFF',
    },
    {
      staffCode: 'FMCBK/ADM/004',
      fullName: 'Musa Aliyu',
      photoUrl: '',
      departmentId: deptMap['ADM'].id,
      unitId: unitMap['ADM-HIM'].id,
      designation: 'Senior Health Records Officer',
      employmentCategory: 'Support',
      phoneNumber: '+234 806 332 4891',
      officialEmail: 'musa.aliyu@fmcbk.gov.ng',
      dateOfEmployment: '2020-12-01',
      defaultShiftId: shiftMap['GEN'].id,
      role: 'STAFF',
    },
  ];

  const insertedStaff = await db
    .insert(staff)
    .values(
      staffSeed.map((s) => ({
        staffCode: s.staffCode,
        fullName: s.fullName,
        photoUrl: s.photoUrl,
        departmentId: s.departmentId,
        unitId: s.unitId,
        designation: s.designation,
        employmentCategory: s.employmentCategory,
        phoneNumber: s.phoneNumber,
        officialEmail: s.officialEmail,
        dateOfEmployment: s.dateOfEmployment,
        defaultShiftId: s.defaultShiftId,
        accountStatus: 'ACTIVE',
      }))
    )
    .returning();

  const staffByCode = Object.fromEntries(insertedStaff.map((s) => [s.staffCode, s]));

  // Set department heads
  await db
    .update(departments)
    .set({ headStaffId: staffByCode['FMCBK/ADM/001'].id })
    .where(eq(departments.id, deptMap['ADM'].id));
  await db
    .update(departments)
    .set({ headStaffId: staffByCode['FMCBK/MED/001'].id })
    .where(eq(departments.id, deptMap['MED'].id));
  await db
    .update(departments)
    .set({ headStaffId: staffByCode['FMCBK/NUR/001'].id })
    .where(eq(departments.id, deptMap['NUR'].id));
  await db
    .update(departments)
    .set({ headStaffId: staffByCode['FMCBK/A&E/001'].id })
    .where(eq(departments.id, deptMap['A&E'].id));
  await db
    .update(departments)
    .set({ headStaffId: staffByCode['FMCBK/O&G/001'].id })
    .where(eq(departments.id, deptMap['O&G'].id));
  await db
    .update(departments)
    .set({ headStaffId: staffByCode['FMCBK/LAB/001'].id })
    .where(eq(departments.id, deptMap['LAB'].id));

  // Create corresponding User records (no hardcoded passwords)
  const insertedUsers = await db
    .insert(users)
    .values(
      staffSeed.map((s) => {
        const st = staffByCode[s.staffCode];
        return {
          uid: `seed-${s.staffCode.toLowerCase().replace(/[^a-z0-9]/g, '-')}`,
          email: s.officialEmail,
          fullName: s.fullName,
          role: s.role,
          staffId: st.id,
          accountStatus: 'ACTIVE',
        };
      })
    )
    .returning();

  const adminUser = insertedUsers[0];
  const hrUser = insertedUsers[1];
  const nurHodUser = insertedUsers[2];

  // 6. Shift Assignments for -6 to +7 days
  const assignmentRows: Array<typeof shiftAssignments.$inferInsert> = [];
  for (let offset = -6; offset <= 7; offset++) {
    const dutyDate = addDaysToDateString(today, offset);
    for (let idx = 0; idx < insertedStaff.length; idx++) {
      const st = insertedStaff[idx];
      // Give rotating rest day once a week on offset % 7 == idx % 7 for non-admin clinical staff
      if (idx >= 6 && (offset + 7 + idx) % 7 === 0) {
        continue;
      }
      const sh =
        insertedShifts.find((x) => x.id === st.defaultShiftId) || shiftMap['MORN'];
      assignmentRows.push({
        staffId: st.id,
        departmentId: st.departmentId,
        unitId: st.unitId,
        shiftId: sh.id,
        dutyDate,
        startTime: sh.startTime,
        endTime: sh.endTime,
        crossesMidnight: sh.crossesMidnight,
        assignmentSource: idx >= 6 ? 'ROTATION' : 'MANUAL',
        status: offset < 0 ? 'COMPLETED' : 'SCHEDULED',
        isManualOverride: false,
        assignedByUserId: adminUser.id,
      });
    }
  }

  const insertedAssignments = await db
    .insert(shiftAssignments)
    .values(assignmentRows)
    .returning();

  // Insert Rest Days for days skipped above
  const restRows: Array<typeof staffRestDays.$inferInsert> = [];
  for (let offset = -6; offset <= 7; offset++) {
    const restDate = addDaysToDateString(today, offset);
    for (let idx = 6; idx < insertedStaff.length; idx++) {
      if ((offset + 7 + idx) % 7 === 0) {
        restRows.push({
          staffId: insertedStaff[idx].id,
          restDate,
          restType: 'ROTATIONAL',
          notes: 'Weekly rotational off-duty rest day',
          createdByUserId: nurHodUser.id,
        });
      }
    }
  }
  if (restRows.length > 0) {
    await db.insert(staffRestDays).values(restRows).onConflictDoNothing();
  }

  // 7. Attendance Logs for past 6 days + partial today check-ins
  const attendanceRows: Array<typeof attendance.$inferInsert> = [];
  for (const asg of insertedAssignments) {
    const dayDiff = Math.round(
      (new Date(`${asg.dutyDate}T00:00:00Z`).getTime() -
        new Date(`${today}T00:00:00Z`).getTime()) /
        86400000
    );

    if (dayDiff < 0) {
      // Historical records: mix of PRESENT, LATE, ABSENT, INCOMPLETE
      const pattern = (asg.staffId + Math.abs(dayDiff)) % 10;
      if (pattern === 9) {
        attendanceRows.push({
          staffId: asg.staffId,
          shiftAssignmentId: asg.id,
          shiftId: asg.shiftId,
          dutyDate: asg.dutyDate,
          status: 'ABSENT',
          lateMinutes: 0,
          earlyDepartureMinutes: 0,
          workingMinutes: 0,
          overtimeMinutes: 0,
          verificationMethod: 'MANUAL',
          notes: 'No check-in recorded for assigned duty shift',
        });
        continue;
      }

      const isLate = pattern === 2 || pattern === 6;
      const lateMins = isLate ? 22 + (asg.staffId % 18) : 0;
      const otMins = pattern === 4 ? 45 : 0;
      const checkInDt = new Date(
        buildNigeriaDateTime(asg.dutyDate, asg.startTime).getTime() + lateMins * 60000
      );
      const endDateStr = asg.crossesMidnight
        ? addDaysToDateString(asg.dutyDate, 1)
        : asg.dutyDate;
      const checkOutDt = new Date(
        buildNigeriaDateTime(endDateStr, asg.endTime).getTime() + otMins * 60000
      );
      const workMins = Math.max(
        0,
        Math.round((checkOutDt.getTime() - checkInDt.getTime()) / 60000)
      );

      attendanceRows.push({
        staffId: asg.staffId,
        shiftAssignmentId: asg.id,
        shiftId: asg.shiftId,
        dutyDate: asg.dutyDate,
        checkInTime: checkInDt,
        checkOutTime: pattern === 7 ? null : checkOutDt,
        status: pattern === 7 ? 'INCOMPLETE' : isLate ? 'LATE' : 'PRESENT',
        lateMinutes: lateMins,
        earlyDepartureMinutes: 0,
        workingMinutes: pattern === 7 ? 0 : workMins,
        overtimeMinutes: pattern === 7 ? 0 : otMins,
        verificationMethod: asg.staffId % 3 === 0 ? 'QR' : 'GPS',
        checkInLat: 11.4519,
        checkInLng: 9.4902,
        checkInLocationName: 'Main Clinical Complex & A&E',
      });
    } else if (dayDiff === 0 && asg.startTime === '08:00' && asg.staffId % 4 !== 0) {
      // Today's morning/general staff partially checked in already
      const isLate = asg.staffId % 5 === 0;
      const lateMins = isLate ? 19 : 0;
      const checkInDt = new Date(
        buildNigeriaDateTime(asg.dutyDate, asg.startTime).getTime() + lateMins * 60000
      );
      attendanceRows.push({
        staffId: asg.staffId,
        shiftAssignmentId: asg.id,
        shiftId: asg.shiftId,
        dutyDate: asg.dutyDate,
        checkInTime: checkInDt,
        status: isLate ? 'LATE' : 'ON_DUTY',
        lateMinutes: lateMins,
        verificationMethod: 'GPS',
        checkInLat: 11.4519,
        checkInLng: 9.4902,
        checkInLocationName: 'Main Clinical Complex & A&E',
      });
    }
  }

  if (attendanceRows.length > 0) {
    await db.insert(attendance).values(attendanceRows).onConflictDoNothing();
  }

  // 8. Shift Rotation Rule
  await db.insert(shiftRotationRules).values([
    {
      name: 'Nursing Services 3-Shift Weekly Rotation',
      departmentId: deptMap['NUR'].id,
      unitId: unitMap['NUR-ICU'].id,
      frequency: 'WEEKLY',
      intervalDays: 7,
      patternJson: JSON.stringify([
        { shiftId: shiftMap['MORN'].id, label: 'Morning Shift' },
        { shiftId: shiftMap['AFTN'].id, label: 'Afternoon Shift' },
        { shiftId: shiftMap['NGHT'].id, label: 'Night Duty (10PM - 6AM)' },
        { shiftId: shiftMap['MORN'].id, label: 'Morning Shift' },
      ]),
      effectiveFrom: today,
      respectManualOverrides: true,
      isActive: true,
      createdByUserId: nurHodUser.id,
    },
    {
      name: 'A&E Trauma Rotation Cycle',
      departmentId: deptMap['A&E'].id,
      unitId: unitMap['AE-TRI'].id,
      frequency: 'WEEKLY',
      intervalDays: 7,
      patternJson: JSON.stringify([
        { shiftId: shiftMap['MORN'].id, label: 'Morning Shift' },
        { shiftId: shiftMap['NGHT'].id, label: 'Night Duty (10PM - 6AM)' },
        { shiftId: shiftMap['AFTN'].id, label: 'Afternoon Shift' },
      ]),
      effectiveFrom: today,
      respectManualOverrides: true,
      isActive: true,
      createdByUserId: adminUser.id,
    },
  ]);

  // 9. Sample Leave Requests
  const leaveStart = addDaysToDateString(today, 3);
  const leaveEnd = addDaysToDateString(today, 5);
  await db.insert(leaveRequests).values([
    {
      staffId: staffByCode['FMCBK/NUR/002'].id,
      leaveType: 'ANNUAL',
      startDate: leaveStart,
      endDate: leaveEnd,
      totalDays: 3,
      reason: 'Scheduled family travel and annual rest entitlement.',
      status: 'PENDING_HR',
      hodReviewedByUserId: nurHodUser.id,
      hodReviewNotes: 'Ward coverage confirmed with Surgical Ward backup.',
      hodReviewedAt: new Date(),
    },
    {
      staffId: staffByCode['FMCBK/MED/002'].id,
      leaveType: 'STUDY',
      startDate: addDaysToDateString(today, 8),
      endDate: addDaysToDateString(today, 11),
      totalDays: 4,
      reason: 'West African College of Physicians Continuing Medical Education workshop in Kano.',
      documentRef: 'WACP-CME-2026-INVITE.pdf',
      status: 'PENDING_HOD',
    },
  ]);

  // 10. Sample Shift Swap Request
  const reqAsg = insertedAssignments.find(
    (a) =>
      a.staffId === staffByCode['FMCBK/NUR/002'].id &&
      a.dutyDate === addDaysToDateString(today, 1)
  );
  const tgtAsg = insertedAssignments.find(
    (a) =>
      a.staffId === staffByCode['FMCBK/NUR/003'].id &&
      a.dutyDate === addDaysToDateString(today, 1)
  );
  if (reqAsg && tgtAsg) {
    await db.insert(shiftSwapRequests).values({
      requesterStaffId: staffByCode['FMCBK/NUR/002'].id,
      targetStaffId: staffByCode['FMCBK/NUR/003'].id,
      requesterAssignmentId: reqAsg.id,
      targetAssignmentId: tgtAsg.id,
      dutyDate: reqAsg.dutyDate,
      targetDutyDate: tgtAsg.dutyDate,
      reason: 'Swapping tomorrow Morning Shift for Afternoon Shift due to morning outpatient appointment.',
      status: 'PENDING_HOD',
      peerRespondedAt: new Date(),
      eligibilityCheckJson: JSON.stringify({
        eligible: true,
        sameDepartment: true,
        noOverlap: true,
        minRestSatisfied: true,
        noLeaveConflict: true,
      }),
    });
  }

  // 11. Sample Attendance Correction
  await db.insert(attendanceCorrections).values({
    staffId: staffByCode['FMCBK/LAB/002'].id,
    attendanceDate: addDaysToDateString(today, -1),
    requestedCheckIn: '07:55',
    requestedCheckOut: '16:05',
    reason: 'Phone battery died prior to afternoon check-out at Chemical Pathology lab.',
    evidenceRef: 'Lab Bench Handover Register Page 42',
    status: 'PENDING',
  });

  // 12. Sample Emergency Replacement Record
  await db.insert(shiftReplacementRecords).values({
    originalStaffId: staffByCode['FMCBK/A&E/002'].id,
    replacementStaffId: staffByCode['FMCBK/MED/003'].id,
    dutyDate: addDaysToDateString(today, -2),
    shiftId: shiftMap['NGHT'].id,
    reason: 'Emergency trauma theatre call coverage.',
    isEmergency: true,
    approvedByUserId: adminUser.id,
  });

  // 13. Holidays (Nigeria Public Holidays)
  await db.insert(holidays).values([
    {
      name: 'New Year Day',
      holidayDate: '2026-01-01',
      holidayType: 'PUBLIC',
      description: 'Federal Public Holiday',
      isRecurring: true,
    },
    {
      name: 'Workers Day',
      holidayDate: '2026-05-01',
      holidayType: 'PUBLIC',
      description: 'International Workers Day',
      isRecurring: true,
    },
    {
      name: 'Democracy Day',
      holidayDate: '2026-06-12',
      holidayType: 'PUBLIC',
      description: 'Nigeria Democracy Day',
      isRecurring: true,
    },
    {
      name: 'Independence Day',
      holidayDate: '2026-10-01',
      holidayType: 'PUBLIC',
      description: 'Nigeria National Independence Day',
      isRecurring: true,
    },
    {
      name: 'Christmas Day',
      holidayDate: '2026-12-25',
      holidayType: 'PUBLIC',
      description: 'Federal Public Holiday',
      isRecurring: true,
    },
  ]);

  // 14. Notifications & Audit Logs
  await db.insert(notifications).values([
    {
      recipientUserId: adminUser.id,
      staffId: staffByCode['FMCBK/ADM/001'].id,
      title: 'FMC Birnin Kudu Workforce Portal Initialized',
      message: 'Hospital departments, shift templates, and active duty rosters are ready for daily operations.',
      category: 'SYSTEM',
      channel: 'IN_APP',
      isRead: false,
    },
    {
      recipientUserId: hrUser.id,
      staffId: staffByCode['FMCBK/ADM/002'].id,
      title: 'Leave Request Pending Final HR Approval',
      message: 'Nurse Halima Sadiq (FMCBK/NUR/002) annual leave request has been recommended by HOD Nursing.',
      category: 'LEAVE',
      channel: 'IN_APP',
      isRead: false,
    },
  ]);

  await db.insert(auditLogs).values([
    {
      actorUserId: adminUser.id,
      actorEmail: adminUser.email,
      actorRole: 'SUPER_ADMIN',
      action: 'SYSTEM_INITIALIZED',
      entityType: 'SYSTEM',
      entityId: 'FMCBK',
      detailsJson: JSON.stringify({
        hospital: 'Federal Medical Centre, Birnin Kudu',
        departmentsCount: insertedDepts.length,
        staffCount: insertedStaff.length,
      }),
    },
  ]);
}
