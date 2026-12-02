import React, { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { StatusLabel } from '../components/StatusLabel.tsx';
import { exportToCsv } from '../utils/exports.ts';

export const AttendanceHistoryPage: React.FC = () => {
  const { apiFetch } = useAuth();
  const [records, setRecords] = useState<any[]>([]);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [fromDate, setFromDate] = useState(
    new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10)
  );
  const [toDate, setToDate] = useState(new Date().toISOString().slice(0, 10));
  const [loading, setLoading] = useState(true);

  const loadHistory = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ from: fromDate, to: toDate, status: statusFilter });
      const data = await apiFetch<any[]>(`/api/attendance/history?${qs.toString()}`);
      setRecords(data);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadHistory();
  }, [statusFilter, fromDate, toDate]);

  const formatTime = (iso?: string | null) =>
    iso
      ? new Date(iso).toLocaleTimeString('en-NG', {
          hour: '2-digit',
          minute: '2-digit',
          timeZone: 'Africa/Lagos',
        })
      : '—';

  const handleDownload = () => {
    exportToCsv(
      `fmcbk-attendance-history-${fromDate}`,
      ['Duty Date', 'Staff ID', 'Name', 'Department', 'Shift', 'Check-In', 'Check-Out', 'Hours', 'Late (m)', 'OT (m)', 'Status'],
      records.map((r) => [
        r.dutyDate,
        r.staffCode,
        r.fullName,
        r.departmentName,
        r.shiftName,
        formatTime(r.checkInTime),
        formatTime(r.checkOutTime),
        (r.workingMinutes / 60).toFixed(1),
        r.lateMinutes,
        r.overtimeMinutes,
        r.status,
      ])
    );
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-wrap items-end gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">From Date</label>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">To Date</label>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Status</label>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="ALL">All Statuses</option>
              <option value="PRESENT">Present</option>
              <option value="ON_DUTY">On Duty</option>
              <option value="LATE">Late</option>
              <option value="ABSENT">Absent</option>
              <option value="ON_LEAVE">On Leave</option>
              <option value="INCOMPLETE">Incomplete</option>
            </select>
          </div>
        </div>

        <button
          type="button"
          onClick={handleDownload}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0B2A4A] hover:bg-sky-900 rounded-lg"
        >
          <Download className="w-4 h-4" />
          <span>Export CSV</span>
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
              <tr>
                <th className="px-5 py-3 font-semibold">Duty Date</th>
                <th className="px-5 py-3 font-semibold">Staff</th>
                <th className="px-5 py-3 font-semibold">Department</th>
                <th className="px-5 py-3 font-semibold">Shift</th>
                <th className="px-5 py-3 font-semibold">Check-In</th>
                <th className="px-5 py-3 font-semibold">Check-Out</th>
                <th className="px-5 py-3 font-semibold text-right">Hours</th>
                <th className="px-5 py-3 font-semibold text-right">Late / OT</th>
                <th className="px-5 py-3 font-semibold">Method</th>
                <th className="px-5 py-3 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={10} className="px-5 py-10 text-center text-slate-500">
                    Loading attendance records...
                  </td>
                </tr>
              ) : records.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-5 py-10 text-center text-slate-500">
                    No attendance records found for the selected period.
                  </td>
                </tr>
              ) : (
                records.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50">
                    <td className="px-5 py-3 font-mono tabular-nums text-slate-800">{r.dutyDate}</td>
                    <td className="px-5 py-3">
                      <div className="font-medium text-slate-900">{r.fullName}</div>
                      <div className="text-xs font-mono text-slate-500">{r.staffCode}</div>
                    </td>
                    <td className="px-5 py-3 text-slate-600">{r.departmentName}</td>
                    <td className="px-5 py-3 text-slate-700">{r.shiftName}</td>
                    <td className="px-5 py-3 font-mono tabular-nums text-slate-700">
                      {formatTime(r.checkInTime)}
                    </td>
                    <td className="px-5 py-3 font-mono tabular-nums text-slate-700">
                      {formatTime(r.checkOutTime)}
                    </td>
                    <td className="px-5 py-3 font-mono tabular-nums text-right text-slate-800">
                      {(r.workingMinutes / 60).toFixed(1)}h
                    </td>
                    <td className="px-5 py-3 font-mono tabular-nums text-right text-xs">
                      {r.lateMinutes > 0 && <span className="text-amber-700">+{r.lateMinutes}m late</span>}
                      {r.overtimeMinutes > 0 && (
                        <span className="text-sky-700 ml-2">+{r.overtimeMinutes}m OT</span>
                      )}
                      {r.lateMinutes === 0 && r.overtimeMinutes === 0 && '—'}
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-600">{r.verificationMethod}</td>
                    <td className="px-5 py-3">
                      <StatusLabel status={r.status} />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
