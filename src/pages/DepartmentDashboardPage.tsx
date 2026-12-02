import React, { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAuth } from '../context/AuthContext.tsx';
import { StatusLabel } from '../components/StatusLabel.tsx';

export const DepartmentDashboardPage: React.FC = () => {
  const { user, apiFetch } = useAuth();
  const [departments, setDepartments] = useState<any[]>([]);
  const [selectedDeptId, setSelectedDeptId] = useState('');
  const [data, setData] = useState<any>(null);

  useEffect(() => {
    apiFetch<any[]>('/api/departments').then(setDepartments);
  }, []);

  useEffect(() => {
    const qs = selectedDeptId ? `?departmentId=${selectedDeptId}` : '';
    apiFetch(`/api/dashboard/admin${qs}`).then(setData);
  }, [selectedDeptId]);

  if (!data) {
    return <div className="p-8 text-sm text-slate-500">Loading departmental dashboard...</div>;
  }

  const kpis = data.kpis;

  return (
    <div className="space-y-6">
      {user?.role !== 'HOD' && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between gap-4">
          <div className="text-sm font-semibold text-slate-900">Filter by Department</div>
          <select
            value={selectedDeptId}
            onChange={(e) => setSelectedDeptId(e.target.value)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
          >
            <option value="">All Hospital Departments</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">Department Staff</div>
          <div className="font-display text-2xl font-bold text-[#0B2A4A] mt-1 tabular-nums">
            {kpis.totalRegisteredStaff}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">Present Today</div>
          <div className="font-display text-2xl font-bold text-emerald-700 mt-1 tabular-nums">
            {kpis.presentToday}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">Arrived Late</div>
          <div className="font-display text-2xl font-bold text-amber-600 mt-1 tabular-nums">
            {kpis.lateToday}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">Yet to Check In</div>
          <div className="font-display text-2xl font-bold text-slate-800 mt-1 tabular-nums">
            {kpis.yetToCheckIn}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">Pending Approvals</div>
          <div className="font-display text-2xl font-bold text-sky-700 mt-1 tabular-nums">
            {kpis.pendingApprovals}
          </div>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <h3 className="font-display font-semibold text-base text-slate-900 mb-4">
          Departmental Attendance Rate Comparison (%)
        </h3>
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data.charts.deptStats}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="department" tick={{ fontSize: 12 }} />
              <YAxis domain={[0, 100]} tick={{ fontSize: 12 }} />
              <Tooltip />
              <Bar dataKey="attendanceRate" name="Attendance %" fill="#0B2A4A" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h3 className="font-display font-semibold text-base text-slate-900">
            Today&apos;s Departmental Roster Coverage
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
              <tr>
                <th className="px-5 py-3 font-semibold">Staff</th>
                <th className="px-5 py-3 font-semibold">Department</th>
                <th className="px-5 py-3 font-semibold">Assigned Shift</th>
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
      </div>
    </div>
  );
};
