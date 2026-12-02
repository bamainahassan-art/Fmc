import React from 'react';
import { AlertTriangle, CheckCircle2, Clock, MinusCircle, XCircle } from 'lucide-react';

interface StatusLabelProps {
  status: string;
}

export const StatusLabel: React.FC<StatusLabelProps> = ({ status }) => {
  const s = (status || '').toUpperCase();

  if (['PRESENT', 'APPROVED', 'COMPLETED', 'ON_DUTY', 'ACTIVE'].includes(s)) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
        <span>{s.replace(/_/g, ' ')}</span>
      </span>
    );
  }

  if (['LATE', 'PENDING', 'PENDING_HOD', 'PENDING_HR', 'PENDING_PEER', 'INCOMPLETE', 'YET_TO_CHECK_IN'].includes(s)) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 whitespace-nowrap">
        <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
        <span>{s.replace(/_/g, ' ')}</span>
      </span>
    );
  }

  if (['ABSENT', 'REJECTED', 'CANCELLED', 'INACTIVE', 'SUSPENDED'].includes(s)) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700 whitespace-nowrap">
        <XCircle className="w-3.5 h-3.5 text-red-600 shrink-0" />
        <span>{s.replace(/_/g, ' ')}</span>
      </span>
    );
  }

  if (['ON_LEAVE', 'OFF_DUTY', 'REPLACED'].includes(s)) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-700 whitespace-nowrap">
        <MinusCircle className="w-3.5 h-3.5 text-sky-600 shrink-0" />
        <span>{s.replace(/_/g, ' ')}</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 whitespace-nowrap">
      <AlertTriangle className="w-3.5 h-3.5 text-slate-500 shrink-0" />
      <span>{s.replace(/_/g, ' ')}</span>
    </span>
  );
};
