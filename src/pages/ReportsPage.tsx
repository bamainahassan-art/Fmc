import React, { useEffect, useState } from 'react';
import { Download, FileSpreadsheet, FileText } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { exportToCsv, exportToExcel, exportToPdf } from '../utils/exports.ts';

const REPORT_TYPES = [
  { id: 'DAILY_ATTENDANCE', label: 'Daily Attendance Report' },
  { id: 'WEEKLY_ATTENDANCE', label: 'Weekly Attendance Report' },
  { id: 'MONTHLY_ATTENDANCE', label: 'Monthly Attendance Report' },
  { id: 'INDIVIDUAL_ATTENDANCE', label: 'Individual Staff Attendance' },
  { id: 'DEPARTMENTAL_ATTENDANCE', label: 'Departmental Attendance' },
  { id: 'SHIFT_ROSTER_REPORT', label: 'Shift Roster Report' },
  { id: 'NIGHT_DUTY_REPORT', label: 'Night Duty Report' },
  { id: 'OVERTIME_REPORT', label: 'Overtime Report' },
  { id: 'LATE_ARRIVAL_REPORT', label: 'Late Arrival Report' },
  { id: 'ABSENTEEISM_REPORT', label: 'Absenteeism Report' },
  { id: 'LEAVE_REPORT', label: 'Leave Report' },
  { id: 'SHIFT_SWAP_REPORT', label: 'Shift Swap Report' },
  { id: 'REPLACEMENT_REPORT', label: 'Staff Replacement Report' },
];

export const ReportsPage: React.FC = () => {
  const { user, apiFetch } = useAuth();
  const today = new Date().toISOString().slice(0, 10);
  const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);

  const [reportType, setReportType] = useState('DAILY_ATTENDANCE');
  const [fromDate, setFromDate] = useState(weekAgo);
  const [toDate, setToDate] = useState(today);
  const [search, setSearch] = useState('');
  const [deptId, setDeptId] = useState('');
  const [shiftId, setShiftId] = useState('');
  const [status, setStatus] = useState('ALL');
  const [departments, setDepartments] = useState<any[]>([]);
  const [shifts, setShifts] = useState<any[]>([]);
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    Promise.all([apiFetch<any[]>('/api/departments'), apiFetch<any[]>('/api/shifts')]).then(
      ([d, s]) => {
        setDepartments(d);
        setShifts(s);
      }
    );
  }, []);

  const runReport = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        type: reportType,
        from: fromDate,
        to: toDate,
        search,
        status,
      });
      if (deptId) qs.set('departmentId', deptId);
      if (shiftId) qs.set('shiftId', shiftId);
      const res = await apiFetch<{ rows: any[] }>(`/api/reports?${qs.toString()}`);
      setRows(res.rows || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    runReport();
  }, [reportType, fromDate, toDate, deptId, shiftId, status]);

  const activeTitle =
    REPORT_TYPES.find((r) => r.id === reportType)?.label || 'Hospital Attendance Report';

  const columns = rows.length > 0 ? Object.keys(rows[0]).filter((k) => k !== 'id') : [];
  const formatColLabel = (k: string) =>
    k.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase());

  const handleExportPdf = () => {
    exportToPdf({
      filename: `fmcbk-${reportType.toLowerCase()}-${fromDate}`,
      reportTitle: activeTitle,
      dateRange: `${fromDate} to ${toDate}`,
      authorizedOfficer: user?.fullName || 'Authorized Officer',
      headers: columns.map(formatColLabel),
      rows: rows.map((r) => columns.map((c) => r[c] ?? '')),
    });
  };

  const handleExportExcel = () => {
    exportToExcel(
      `fmcbk-${reportType.toLowerCase()}-${fromDate}`,
      columns.map(formatColLabel),
      rows.map((r) => columns.map((c) => r[c] ?? ''))
    );
  };

  const handleExportCsv = () => {
    exportToCsv(
      `fmcbk-${reportType.toLowerCase()}-${fromDate}`,
      columns.map(formatColLabel),
      rows.map((r) => columns.map((c) => r[c] ?? ''))
    );
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Report Type</label>
            <select
              value={reportType}
              onChange={(e) => setReportType(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              {REPORT_TYPES.map((rt) => (
                <option key={rt.id} value={rt.id}>
                  {rt.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">From Date</label>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">To Date</label>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Staff ID / Name / Designation
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search..."
                className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <button
                type="button"
                onClick={runReport}
                className="px-3 py-2 text-xs font-semibold text-white bg-sky-600 rounded-lg"
              >
                Filter
              </button>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-slate-100">
          <div className="flex flex-wrap gap-3">
            <select
              value={deptId}
              onChange={(e) => setDeptId(e.target.value)}
              className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="">All Departments</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
            <select
              value={shiftId}
              onChange={(e) => setShiftId(e.target.value)}
              className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="">All Shifts</option>
              {shifts.map((sh) => (
                <option key={sh.id} value={sh.id}>
                  {sh.name}
                </option>
              ))}
            </select>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="ALL">All Statuses</option>
              <option value="PRESENT">Present</option>
              <option value="LATE">Late</option>
              <option value="ABSENT">Absent</option>
              <option value="ON_LEAVE">On Leave</option>
              <option value="APPROVED">Approved</option>
              <option value="PENDING_HR">Pending HR</option>
            </select>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={rows.length === 0}
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border border-slate-300 bg-white hover:bg-slate-50 rounded-lg"
            >
              <Download className="w-3.5 h-3.5" />
              <span>CSV</span>
            </button>
            <button
              type="button"
              disabled={rows.length === 0}
              onClick={handleExportExcel}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border border-slate-300 bg-white hover:bg-slate-50 rounded-lg"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
              <span>Excel</span>
            </button>
            <button
              type="button"
              disabled={rows.length === 0}
              onClick={handleExportPdf}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#0B2A4A] hover:bg-sky-900 rounded-lg"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Official PDF Report</span>
            </button>
          </div>
        </div>
      </div>

      {/* Report Preview Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <div className="text-xs text-slate-500">
              Federal Medical Centre, Birnin Kudu · {fromDate} to {toDate}
            </div>
            <h3 className="font-display font-bold text-base text-slate-900">{activeTitle}</h3>
          </div>
          <span className="text-xs font-mono text-slate-600 tabular-nums">{rows.length} rows</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                {columns.map((c) => (
                  <th key={c} className="px-4 py-3 font-semibold whitespace-nowrap">
                    {formatColLabel(c)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={Math.max(1, columns.length)} className="px-6 py-10 text-center text-slate-500">
                    Generating report...
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={Math.max(1, columns.length)} className="px-6 py-10 text-center text-slate-500">
                    No records matched the selected report criteria.
                  </td>
                </tr>
              ) : (
                rows.map((r, idx) => (
                  <tr key={r.id || idx} className="hover:bg-slate-50">
                    {columns.map((c) => (
                      <td key={c} className="px-4 py-2.5 whitespace-nowrap tabular-nums text-slate-700">
                        {String(r[c] ?? '—')}
                      </td>
                    ))}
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
