import React, { useEffect, useState } from 'react';
import { FileCheck2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { StatusLabel } from '../components/StatusLabel.tsx';

export const CorrectionsPage: React.FC = () => {
  const { user, apiFetch } = useAuth();
  const today = new Date().toISOString().slice(0, 10);
  const [corrections, setCorrections] = useState<any[]>([]);
  const [attendanceDate, setAttendanceDate] = useState(today);
  const [requestedCheckIn, setRequestedCheckIn] = useState('08:00');
  const [requestedCheckOut, setRequestedCheckOut] = useState('16:00');
  const [reason, setReason] = useState('');
  const [evidenceRef, setEvidenceRef] = useState('');
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const isReviewer = ['SUPER_ADMIN', 'HR_ADMIN', 'HOD'].includes(user?.role || '');

  const loadData = async () => {
    const rows = await apiFetch<any[]>('/api/corrections');
    setCorrections(rows);
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    try {
      await apiFetch('/api/corrections', {
        method: 'POST',
        body: JSON.stringify({
          attendanceDate,
          requestedCheckIn,
          requestedCheckOut,
          reason,
          evidenceRef,
        }),
      });
      setReason('');
      setEvidenceRef('');
      setMessage({ type: 'success', text: 'Attendance correction request submitted.' });
      await loadData();
    } catch (err: any) {
      setMessage({ type: 'error', text: err?.message || 'Submission failed.' });
    }
  };

  const handleDecide = async (id: number, approve: boolean) => {
    await apiFetch(`/api/corrections/${id}/decide`, {
      method: 'POST',
      body: JSON.stringify({ approve }),
    });
    await loadData();
  };

  return (
    <div className="space-y-6">
      {message && (
        <div
          className={`p-4 rounded-xl border text-sm font-medium ${
            message.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          {message.text}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center gap-2 mb-5">
            <FileCheck2 className="w-5 h-5 text-[#0B2A4A]" />
            <h2 className="font-display text-lg font-bold text-slate-900">
              Request Attendance Correction
            </h2>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Attendance Date
              </label>
              <input
                type="date"
                required
                value={attendanceDate}
                onChange={(e) => setAttendanceDate(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Requested Check-In
                </label>
                <input
                  type="time"
                  required
                  value={requestedCheckIn}
                  onChange={(e) => setRequestedCheckIn(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Requested Check-Out
                </label>
                <input
                  type="time"
                  required
                  value={requestedCheckOut}
                  onChange={(e) => setRequestedCheckOut(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Supporting Evidence / Duty Log Reference
              </label>
              <input
                type="text"
                value={evidenceRef}
                onChange={(e) => setEvidenceRef(e.target.value)}
                placeholder="e.g. Ward Handover Book / Supervisor Name"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Reason</label>
              <textarea
                required
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <button
              type="submit"
              className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#0B2A4A] hover:bg-sky-900 rounded-lg"
            >
              Submit Correction Request
            </button>
          </form>
        </section>

        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h3 className="font-display font-semibold text-base text-slate-900">
              Correction Requests Queue
            </h3>
          </div>
          <div className="divide-y divide-slate-100">
            {corrections.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                No attendance correction requests found.
              </div>
            ) : (
              corrections.map((c) => (
                <div key={c.id} className="p-5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-semibold text-slate-900">{c.fullName}</span>
                      <span className="text-xs font-mono text-slate-500 ml-2">{c.staffCode}</span>
                    </div>
                    <StatusLabel status={c.status} />
                  </div>
                  <div className="text-xs font-mono text-sky-800">
                    Date: {c.attendanceDate} · Requested: {c.requestedCheckIn} – {c.requestedCheckOut}
                  </div>
                  <p className="text-xs text-slate-600">{c.reason}</p>
                  {c.evidenceRef && (
                    <div className="text-xs text-slate-500">Evidence: {c.evidenceRef}</div>
                  )}

                  {c.status === 'PENDING' && isReviewer && (
                    <div className="flex gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() => handleDecide(c.id, true)}
                        className="px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
                      >
                        Approve &amp; Update Record
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDecide(c.id, false)}
                        className="px-3 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg"
                      >
                        Reject
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
