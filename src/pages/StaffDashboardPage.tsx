import React, { useEffect, useState } from 'react';
import { CalendarDays, Clock, LogIn, LogOut } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { PageId } from '../types/index.ts';
import { StatusLabel } from '../components/StatusLabel.tsx';

interface StaffDashboardPageProps {
  onNavigate: (page: PageId) => void;
}

export const StaffDashboardPage: React.FC<StaffDashboardPageProps> = ({ onNavigate }) => {
  const { user, staff, apiFetch } = useAuth();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = async () => {
    setLoading(true);
    try {
      const res = await apiFetch('/api/dashboard/staff');
      setData(res);
      setError(null);
    } catch (err: any) {
      setError(err?.message || 'Unable to load dashboard.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboard();
  }, []);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-44 rounded-2xl bg-slate-200 animate-pulse" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 rounded-xl bg-slate-200 animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-6 bg-red-50 border border-red-200 rounded-xl text-sm text-red-800">
        {error}
      </div>
    );
  }

  const todayAtt = data?.todayAttendance;
  const todayAsg = data?.todayAssignment;
  const isCheckedIn = Boolean(todayAtt?.checkInTime && !todayAtt?.checkOutTime);
  const isCompleted = Boolean(todayAtt?.checkInTime && todayAtt?.checkOutTime);
  const statusDisplay = todayAtt?.status
    ? todayAtt.status
    : todayAsg
    ? 'NOT CHECKED IN'
    : 'OFF DUTY / NO SHIFT';

  const formatTime = (iso?: string | null) => {
    if (!iso) return '—';
    return new Date(iso).toLocaleTimeString('en-NG', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
      timeZone: 'Africa/Lagos',
    });
  };

  return (
    <div className="space-y-8">
      {/* Primary Duty Hero Banner */}
      <section className="bg-[#0B2A4A] text-white rounded-2xl p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
        <div className="space-y-2 max-w-2xl">
          <div className="text-xs font-medium text-sky-300">
            Welcome to Your Staff Dashboard · Federal Medical Centre, Birnin Kudu
          </div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-white">
            {user?.fullName}
          </h2>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-sky-100">
            <span>{staff?.staffCode || 'Hospital Staff'}</span>
            <span aria-hidden="true">·</span>
            <span>{staff?.departmentName || 'Administration'}</span>
            <span aria-hidden="true">·</span>
            <span>{staff?.designation || user?.role}</span>
          </div>

          <div className="pt-4 grid grid-cols-1 sm:grid-cols-3 gap-4 border-t border-white/15 mt-4">
            <div>
              <div className="text-xs text-sky-300">Today&apos;s Duty</div>
              <div className="text-base font-semibold text-white mt-0.5">
                {todayAsg ? todayAsg.shiftName : 'No Shift Assigned'}
              </div>
            </div>
            <div>
              <div className="text-xs text-sky-300">Duty Time</div>
              <div className="text-base font-semibold font-mono tabular-nums text-white mt-0.5">
                {todayAsg ? `${todayAsg.startTime} – ${todayAsg.endTime}` : 'Rest / Unscheduled'}
              </div>
            </div>
            <div>
              <div className="text-xs text-sky-300">Attendance Status</div>
              <div className="text-base font-semibold text-white mt-0.5">
                {statusDisplay.replace(/_/g, ' ')}
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row lg:flex-col gap-3 shrink-0">
          {!isCompleted && (
            <button
              type="button"
              onClick={() => onNavigate('check-in')}
              className={`inline-flex items-center justify-center gap-2.5 px-6 py-4 rounded-xl font-display font-bold text-base transition-colors whitespace-nowrap ${
                isCheckedIn
                  ? 'bg-amber-500 hover:bg-amber-600 text-slate-950'
                  : 'bg-emerald-500 hover:bg-emerald-600 text-slate-950'
              }`}
            >
              {isCheckedIn ? <LogOut className="w-5 h-5" /> : <LogIn className="w-5 h-5" />}
              <span>{isCheckedIn ? 'CHECK OUT NOW' : 'CHECK IN'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('duty-roster')}
            className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl border border-white/25 bg-white/10 hover:bg-white/20 text-white font-semibold text-sm transition-colors whitespace-nowrap"
          >
            <CalendarDays className="w-4 h-4" />
            <span>VIEW DUTY ROSTER</span>
          </button>
        </div>
      </section>

      {/* Today's Attendance & Monthly Summary Metrics */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">Check-In / Check-Out</div>
          <div className="mt-2 font-mono text-lg font-semibold text-slate-900 tabular-nums">
            {formatTime(todayAtt?.checkInTime)} / {formatTime(todayAtt?.checkOutTime)}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            Working Hours:{' '}
            <span className="font-semibold text-slate-800">
              {todayAtt?.workingMinutes ? `${(todayAtt.workingMinutes / 60).toFixed(1)} hrs` : '0.0 hrs'}
            </span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">Monthly Attendance</div>
          <div className="mt-2 font-display text-2xl font-bold text-emerald-700 tabular-nums">
            {data?.metrics?.monthlyAttendancePct ?? 100}%
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            Late: {data?.metrics?.lateArrivals ?? 0} · Absent: {data?.metrics?.absences ?? 0}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">Next Assigned Duty</div>
          <div className="mt-2 text-base font-semibold text-slate-900">
            {data?.nextDuty ? data.nextDuty.shiftName : 'None scheduled'}
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            {data?.nextDuty
              ? `${data.nextDuty.dutyDate} · ${data.nextDuty.startTime}`
              : 'Check roster calendar'}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">Leave Balance</div>
          <div className="mt-2 font-display text-2xl font-bold text-[#0B2A4A] tabular-nums">
            {data?.metrics?.annualLeaveBalance ?? 30} days
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            Casual: {data?.metrics?.casualLeaveBalance ?? 7}d · Sick:{' '}
            {data?.metrics?.sickLeaveBalance ?? 14}d
          </div>
        </div>
      </section>

      {/* Upcoming Shifts & Rest Days */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <h3 className="font-display font-semibold text-base text-slate-900">
              Upcoming Duty Shifts (Next 14 Days)
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('shift-swap')}
              className="text-xs font-semibold text-sky-700 hover:text-sky-900"
            >
              Request Shift Swap
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                <tr>
                  <th className="px-6 py-3 font-semibold">Duty Date</th>
                  <th className="px-6 py-3 font-semibold">Shift</th>
                  <th className="px-6 py-3 font-semibold">Time Window</th>
                  <th className="px-6 py-3 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data?.upcomingShifts || []).length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-6 py-8 text-center text-slate-500">
                      No upcoming shifts assigned yet.
                    </td>
                  </tr>
                ) : (
                  data.upcomingShifts.map((s: any) => (
                    <tr key={s.id} className="hover:bg-slate-50">
                      <td className="px-6 py-3 font-mono tabular-nums text-slate-800">
                        {s.dutyDate}
                      </td>
                      <td className="px-6 py-3 font-medium text-slate-900">{s.shiftName}</td>
                      <td className="px-6 py-3 font-mono tabular-nums text-slate-600">
                        {s.startTime} – {s.endTime}
                        {s.crossesMidnight ? ' (+1d)' : ''}
                      </td>
                      <td className="px-6 py-3">
                        <StatusLabel status={s.status} />
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="lg:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <h3 className="font-display font-semibold text-base text-slate-900">
              Scheduled Rest Days
            </h3>
            <Clock className="w-4 h-4 text-slate-400" />
          </div>
          <div className="divide-y divide-slate-100">
            {(data?.restDays || []).length === 0 ? (
              <div className="p-6 text-sm text-slate-500 text-center">
                No rotational rest days scheduled in the next 14 days.
              </div>
            ) : (
              data.restDays.map((r: any) => (
                <div key={r.id} className="px-6 py-3.5 flex items-center justify-between">
                  <div>
                    <div className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                      {r.restDate}
                    </div>
                    <div className="text-xs text-slate-500">{r.notes || 'Off Duty'}</div>
                  </div>
                  <span className="text-xs font-semibold text-sky-700">{r.restType}</span>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
