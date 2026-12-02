import React, { useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAuth } from '../context/AuthContext.tsx';
import { StatusLabel } from '../components/StatusLabel.tsx';

export const HrDashboardPage: React.FC = () => {
  const { apiFetch } = useAuth();
  const [data, setData] = useState<any>(null);

  useEffect(() => {
    apiFetch('/api/dashboard/admin').then(setData);
  }, []);

  if (!data) {
    return <div className="p-8 text-sm text-slate-500">Loading HR executive dashboard...</div>;
  }

  const k = data.kpis;
  const kpiCards = [
    { label: 'Total Registered Staff', val: k.totalRegisteredStaff, color: 'text-[#0B2A4A]' },
    { label: 'Staff Present Today', val: k.presentToday, color: 'text-emerald-700' },
    { label: 'Staff Absent Today', val: k.absentToday, color: 'text-red-600' },
    { label: 'Currently On Duty', val: k.onDutyNow, color: 'text-sky-700' },
    { label: 'On Night Shift', val: k.onNightShiftToday, color: 'text-[#0B2A4A]' },
    { label: 'Arrived Late Today', val: k.lateToday, color: 'text-amber-600' },
    { label: 'On Approved Leave', val: k.onLeaveToday, color: 'text-sky-700' },
    { label: 'Yet to Check In', val: k.yetToCheckIn, color: 'text-amber-700' },
    { label: 'Unassigned Shifts', val: k.unassignedStaff, color: 'text-slate-700' },
  ];

  return (
    <div className="space-y-8">
      {/* 9-Metric Hospital-Wide Executive KPI Grid */}
      <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
        {kpiCards.map((c) => (
          <div key={c.label} className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs text-slate-500">{c.label}</div>
            <div className={`font-display text-2xl font-bold mt-1.5 tabular-nums ${c.color}`}>
              {c.val}
            </div>
          </div>
        ))}
      </section>

      {/* Analytical Charts Row 1 */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
          <h3 className="font-display font-semibold text-base text-slate-900 mb-4">
            Daily Attendance &amp; Absenteeism Trends (7-Day Window)
          </h3>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.charts.dailyTrend}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="date" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 12 }} />
                <Tooltip />
                <Legend />
                <Area type="monotone" dataKey="present" name="Present" stroke="#16A34A" fill="#dcfce7" />
                <Area type="monotone" dataKey="late" name="Late" stroke="#D97706" fill="#fef3c7" />
                <Area type="monotone" dataKey="absent" name="Absent" stroke="#DC2626" fill="#fee2e2" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6">
          <h3 className="font-display font-semibold text-base text-slate-900 mb-4">
            Shift Distribution Today
          </h3>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={data.charts.shiftDistribution.filter((s: any) => s.count > 0)}
                  dataKey="count"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  outerRadius={90}
                  label
                >
                  {data.charts.shiftDistribution.map((entry: any, idx: number) => (
                    <Cell key={idx} fill={entry.color || '#0B2A4A'} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Analytical Charts Row 2 */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6">
          <h3 className="font-display font-semibold text-base text-slate-900 mb-4">
            Departmental Attendance Compliance (%)
          </h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.charts.deptStats}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="department" tick={{ fontSize: 12 }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Bar dataKey="attendanceRate" name="Attendance %" fill="#0284C7" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6">
          <h3 className="font-display font-semibold text-base text-slate-900 mb-4">
            Overtime Hours by Department (7-Day Total)
          </h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.charts.deptStats}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="department" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 12 }} />
                <Tooltip />
                <Bar dataKey="overtimeHours" name="Overtime (hrs)" fill="#0B2A4A" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Live Roster Preview */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h3 className="font-display font-semibold text-base text-slate-900">
            Hospital-Wide Daily Duty Monitor ({data.todayDate})
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
              <tr>
                <th className="px-5 py-3 font-semibold">Staff</th>
                <th className="px-5 py-3 font-semibold">Department</th>
                <th className="px-5 py-3 font-semibold">Shift</th>
                <th className="px-5 py-3 font-semibold">Window</th>
                <th className="px-5 py-3 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.todayRosterPreview.map((r: any) => (
                <tr key={r.staffId}>
                  <td className="px-5 py-3">
                    <div className="font-medium text-slate-900">{r.fullName}</div>
                    <div className="text-xs font-mono text-slate-500">{r.staffCode}</div>
                  </td>
                  <td className="px-5 py-3 text-slate-600">{r.department}</td>
                  <td className="px-5 py-3 text-slate-800">{r.shiftName}</td>
                  <td className="px-5 py-3 font-mono tabular-nums text-slate-600">
                    {r.startTime} – {r.endTime}
                  </td>
                  <td className="px-5 py-3">
                    <StatusLabel status={r.attendanceStatus} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
