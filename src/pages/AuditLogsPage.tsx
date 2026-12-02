import React, { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext.tsx';

export const AuditLogsPage: React.FC = () => {
  const { apiFetch } = useAuth();
  const [logs, setLogs] = useState<any[]>([]);

  useEffect(() => {
    apiFetch<any[]>('/api/audit-logs').then(setLogs);
  }, []);

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <h2 className="font-display text-lg font-bold text-slate-900">
          Security &amp; Compliance Audit Trail
        </h2>
        <p className="text-xs text-slate-500 mt-1">
          Immutable log of authentication events, attendance modifications, shift changes, and
          administrative actions in compliance with the Nigeria Data Protection Act.
        </p>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="px-5 py-3 font-semibold">Timestamp (WAT)</th>
                <th className="px-5 py-3 font-semibold">Actor</th>
                <th className="px-5 py-3 font-semibold">Role</th>
                <th className="px-5 py-3 font-semibold">Action</th>
                <th className="px-5 py-3 font-semibold">Entity</th>
                <th className="px-5 py-3 font-semibold">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {logs.map((l) => (
                <tr key={l.id} className="hover:bg-slate-50">
                  <td className="px-5 py-3 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                    {new Date(l.createdAt).toLocaleString('en-NG', { timeZone: 'Africa/Lagos' })}
                  </td>
                  <td className="px-5 py-3 font-medium text-slate-900">{l.actorEmail}</td>
                  <td className="px-5 py-3 text-slate-600">{l.actorRole}</td>
                  <td className="px-5 py-3 font-mono font-semibold text-[#0B2A4A]">{l.action}</td>
                  <td className="px-5 py-3 text-slate-600">
                    {l.entityType} {l.entityId ? `#${l.entityId}` : ''}
                  </td>
                  <td className="px-5 py-3 font-mono text-slate-500 max-w-xs truncate">
                    {l.detailsJson}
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
