import React, { useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  BarChart3,
  Bell,
  Building2,
  CalendarDays,
  CalendarOff,
  CheckCheck,
  Clock,
  FileCheck2,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  RefreshCw,
  Settings,
  ShieldAlert,
  UserCheck,
  UserCircle,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { NotificationItem, PageId, UserRole } from '../types/index.ts';

interface NavGroup {
  label: string;
  items: Array<{
    id: PageId;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    roles: UserRole[];
  }>;
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Personal Duty',
    items: [
      { id: 'staff-dashboard', label: 'Staff Dashboard', icon: LayoutDashboard, roles: ['SUPER_ADMIN', 'HR_ADMIN', 'HOD', 'STAFF'] },
      { id: 'check-in', label: 'Attendance Check-In', icon: UserCheck, roles: ['SUPER_ADMIN', 'HR_ADMIN', 'HOD', 'STAFF'] },
      { id: 'attendance-history', label: 'Attendance History', icon: History, roles: ['SUPER_ADMIN', 'HR_ADMIN', 'HOD', 'STAFF'] },
      { id: 'duty-roster', label: 'Duty Roster Calendar', icon: CalendarDays, roles: ['SUPER_ADMIN', 'HR_ADMIN', 'HOD', 'STAFF'] },
      { id: 'shift-swap', label: 'Shift Swaps & Cover', icon: ArrowLeftRight, roles: ['SUPER_ADMIN', 'HR_ADMIN', 'HOD', 'STAFF'] },
      { id: 'leave', label: 'Leave & Rest Days', icon: CalendarOff, roles: ['SUPER_ADMIN', 'HR_ADMIN', 'HOD', 'STAFF'] },
      { id: 'corrections', label: 'Attendance Corrections', icon: FileCheck2, roles: ['SUPER_ADMIN', 'HR_ADMIN', 'HOD', 'STAFF'] },
    ],
  },
  {
    label: 'Department & Roster',
    items: [
      { id: 'department-dashboard', label: 'Department Dashboard', icon: Building2, roles: ['SUPER_ADMIN', 'HR_ADMIN', 'HOD'] },
      { id: 'shift-management', label: 'Shift Management', icon: Clock, roles: ['SUPER_ADMIN', 'HR_ADMIN', 'HOD'] },
      { id: 'shift-rotation', label: 'Shift Rotation', icon: RefreshCw, roles: ['SUPER_ADMIN', 'HR_ADMIN', 'HOD'] },
    ],
  },
  {
    label: 'Hospital Administration',
    items: [
      { id: 'hr-dashboard', label: 'HR Executive Dashboard', icon: BarChart3, roles: ['SUPER_ADMIN', 'HR_ADMIN'] },
      { id: 'staff-management', label: 'Staff Directory', icon: Users, roles: ['SUPER_ADMIN', 'HR_ADMIN'] },
      { id: 'department-management', label: 'Departments & Units', icon: Building2, roles: ['SUPER_ADMIN', 'HR_ADMIN'] },
      { id: 'reports', label: 'Reports & Analytics', icon: BarChart3, roles: ['SUPER_ADMIN', 'HR_ADMIN', 'HOD'] },
      { id: 'settings', label: 'System Settings', icon: Settings, roles: ['SUPER_ADMIN', 'HR_ADMIN'] },
      { id: 'audit-logs', label: 'Security Audit Logs', icon: ShieldAlert, roles: ['SUPER_ADMIN', 'HR_ADMIN'] },
    ],
  },
];

interface AppShellProps {
  activePage: PageId;
  onNavigate: (page: PageId) => void;
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({ activePage, onNavigate, children }) => {
  const { user, staff, logout, apiFetch } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  const loadNotifications = async () => {
    try {
      const rows = await apiFetch<NotificationItem[]>('/api/notifications');
      setNotifications(rows);
    } catch {
      // Non-blocking notification fetch
    }
  };

  useEffect(() => {
    loadNotifications();
  }, [activePage]);

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const markRead = async (id: number) => {
    await apiFetch(`/api/notifications/${id}/read`, { method: 'POST' });
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
  };

  const markAllRead = async () => {
    await apiFetch('/api/notifications/read-all', { method: 'POST' });
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
  };

  const role = user?.role || 'STAFF';

  const currentPageTitle =
    NAV_GROUPS.flatMap((g) => g.items).find((i) => i.id === activePage)?.label ||
    (activePage === 'profile' ? 'User Profile' : 'Dashboard');

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/50 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Left Sidebar */}
      <aside
        className={`no-print fixed inset-y-0 left-0 z-50 w-68 bg-[#0B2A4A] text-white flex flex-col transition-transform duration-200 lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/src/assets/images/fmc_hospital_emblem_1796228660390.jpg"
              alt="Federal Medical Centre Birnin Kudu Crest"
              referrerPolicy="no-referrer"
              className="w-10 h-10 rounded-lg object-cover bg-white shrink-0"
            />
            <div className="min-w-0">
              <div className="font-display text-sm font-bold tracking-tight text-white truncate">
                FMC Birnin Kudu
              </div>
              <div className="text-xs text-sky-200 truncate">Attendance &amp; Shifts</div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-1.5 text-sky-200 hover:text-white rounded-md"
            aria-label="Close navigation menu"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
          {NAV_GROUPS.map((group) => {
            const visibleItems = group.items.filter((item) => item.roles.includes(role));
            if (visibleItems.length === 0) return null;
            return (
              <div key={group.label}>
                <div className="px-3 mb-2 text-xs font-medium text-sky-300/80">
                  {group.label}
                </div>
                <div className="space-y-1">
                  {visibleItems.map((item) => {
                    const Icon = item.icon;
                    const active = activePage === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          onNavigate(item.id);
                          setSidebarOpen(false);
                        }}
                        className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-sky-600 text-white'
                            : 'text-slate-200 hover:bg-white/10 hover:text-white'
                        }`}
                      >
                        <Icon className="w-4 h-4 shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </nav>

        <div className="p-3 border-t border-white/10 space-y-1">
          <button
            type="button"
            onClick={() => {
              onNavigate('profile');
              setSidebarOpen(false);
            }}
            className={`w-full flex items-center gap-3 px-3 py-2 text-sm rounded-lg transition-colors ${
              activePage === 'profile'
                ? 'bg-sky-600 text-white'
                : 'text-slate-200 hover:bg-white/10'
            }`}
          >
            <UserCircle className="w-4 h-4 shrink-0" />
            <div className="text-left min-w-0 flex-1">
              <div className="font-medium truncate">{user?.fullName}</div>
              <div className="text-xs text-sky-200 truncate">
                {staff?.staffCode || role.replace(/_/g, ' ')}
              </div>
            </div>
          </button>
          <button
            type="button"
            onClick={logout}
            className="w-full flex items-center gap-3 px-3 py-2 text-sm font-medium text-red-200 hover:bg-red-500/20 hover:text-white rounded-lg transition-colors"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar Contract: Breadcrumb left + Action right */}
        <header className="no-print sticky top-0 z-30 bg-white border-b border-slate-200 px-4 sm:px-8 h-16 flex items-center justify-between gap-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-lg"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-slate-500 whitespace-nowrap">
                Federal Medical Centre, Birnin Kudu
              </span>
              <span className="hidden sm:inline text-slate-300">/</span>
              <h1 className="font-display font-semibold text-slate-900 truncate">
                {currentPageTitle}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            <div className="hidden md:flex items-center gap-2 text-xs text-slate-500">
              <span>{role.replace(/_/g, ' ')}</span>
              {staff?.departmentName && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="truncate max-w-[180px]">{staff.departmentName}</span>
                </>
              )}
            </div>

            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((prev) => !prev)}
                className="relative p-2 text-slate-600 hover:text-[#0B2A4A] hover:bg-slate-100 rounded-lg transition-colors"
                aria-label="Notifications"
              >
                <Bell className="w-5 h-5" />
                {unreadCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white border border-slate-200 rounded-xl shadow-lg z-50 overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
                    <span className="font-display font-semibold text-sm text-slate-900">
                      Notifications
                    </span>
                    <button
                      type="button"
                      onClick={markAllRead}
                      className="inline-flex items-center gap-1 text-xs font-medium text-sky-700 hover:text-sky-900"
                    >
                      <CheckCheck className="w-3.5 h-3.5" />
                      <span>Mark all read</span>
                    </button>
                  </div>
                  <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                    {notifications.length === 0 ? (
                      <div className="p-6 text-center text-sm text-slate-500">
                        No notifications yet.
                      </div>
                    ) : (
                      notifications.map((n) => (
                        <div
                          key={n.id}
                          onClick={() => !n.isRead && markRead(n.id)}
                          className={`p-3.5 cursor-pointer transition-colors ${
                            n.isRead ? 'bg-white' : 'bg-sky-50/70 hover:bg-sky-50'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="text-sm font-medium text-slate-900">{n.title}</div>
                            {!n.isRead && (
                              <span className="text-[11px] font-semibold text-sky-700 shrink-0">
                                New
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-600 mt-1 leading-relaxed">{n.message}</p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => onNavigate('check-in')}
              className="px-3.5 py-2 text-xs font-semibold text-white bg-[#0B2A4A] hover:bg-sky-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Quick Check-In
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-8 max-w-[1440px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
};
