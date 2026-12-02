/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { AppShell } from './components/AppShell.tsx';
import { LoginPage } from './pages/LoginPage.tsx';
import { StaffDashboardPage } from './pages/StaffDashboardPage.tsx';
import { CheckInPage } from './pages/CheckInPage.tsx';
import { AttendanceHistoryPage } from './pages/AttendanceHistoryPage.tsx';
import { ShiftManagementPage } from './pages/ShiftManagementPage.tsx';
import { ShiftRotationPage } from './pages/ShiftRotationPage.tsx';
import { DutyRosterPage } from './pages/DutyRosterPage.tsx';
import { ShiftSwapPage } from './pages/ShiftSwapPage.tsx';
import { LeavePage } from './pages/LeavePage.tsx';
import { CorrectionsPage } from './pages/CorrectionsPage.tsx';
import { DepartmentDashboardPage } from './pages/DepartmentDashboardPage.tsx';
import { HrDashboardPage } from './pages/HrDashboardPage.tsx';
import { StaffManagementPage } from './pages/StaffManagementPage.tsx';
import { DepartmentManagementPage } from './pages/DepartmentManagementPage.tsx';
import { ReportsPage } from './pages/ReportsPage.tsx';
import { SettingsPage } from './pages/SettingsPage.tsx';
import { AuditLogsPage } from './pages/AuditLogsPage.tsx';
import { ProfilePage } from './pages/ProfilePage.tsx';
import { PageId } from './types/index.ts';

const PortalRouter: React.FC = () => {
  const { token, user, loading } = useAuth();
  const [activePage, setActivePage] = useState<PageId>('staff-dashboard');

  // Default landing page tailored by role on initial login
  useEffect(() => {
    if (!user) return;
    if (user.role === 'HR_ADMIN' || user.role === 'SUPER_ADMIN') {
      setActivePage('hr-dashboard');
    } else if (user.role === 'HOD') {
      setActivePage('department-dashboard');
    } else {
      setActivePage('staff-dashboard');
    }
  }, [user?.id]);

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 gap-3">
        <div className="w-10 h-10 rounded-full border-4 border-[#0B2A4A] border-t-transparent animate-spin" />
        <div className="text-sm font-medium text-slate-600">
          Initializing FMC Birnin Kudu Workforce Portal...
        </div>
      </div>
    );
  }

  if (!token || !user) {
    return <LoginPage />;
  }

  const renderPage = () => {
    switch (activePage) {
      case 'staff-dashboard':
        return <StaffDashboardPage onNavigate={setActivePage} />;
      case 'check-in':
        return <CheckInPage />;
      case 'attendance-history':
        return <AttendanceHistoryPage />;
      case 'shift-management':
        return <ShiftManagementPage />;
      case 'shift-rotation':
        return <ShiftRotationPage />;
      case 'duty-roster':
        return <DutyRosterPage />;
      case 'shift-swap':
        return <ShiftSwapPage />;
      case 'leave':
        return <LeavePage />;
      case 'corrections':
        return <CorrectionsPage />;
      case 'department-dashboard':
        return <DepartmentDashboardPage />;
      case 'hr-dashboard':
        return <HrDashboardPage />;
      case 'staff-management':
        return <StaffManagementPage />;
      case 'department-management':
        return <DepartmentManagementPage />;
      case 'reports':
        return <ReportsPage />;
      case 'settings':
        return <SettingsPage />;
      case 'audit-logs':
        return <AuditLogsPage />;
      case 'profile':
        return <ProfilePage />;
      default:
        return <StaffDashboardPage onNavigate={setActivePage} />;
    }
  };

  return (
    <AppShell activePage={activePage} onNavigate={setActivePage}>
      {renderPage()}
    </AppShell>
  );
};

export default function App() {
  return (
    <AuthProvider>
      <PortalRouter />
    </AuthProvider>
  );
}
