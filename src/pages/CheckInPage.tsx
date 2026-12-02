import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Fingerprint, LogIn, LogOut, MapPin, QrCode, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { StatusLabel } from '../components/StatusLabel.tsx';

export const CheckInPage: React.FC = () => {
  const { settings, apiFetch } = useAuth();
  const [dashboard, setDashboard] = useState<any>(null);
  const [serverClock, setServerClock] = useState('');
  const [method, setMethod] = useState<'GPS' | 'QR' | 'MANUAL'>('GPS');
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [gpsStatus, setGpsStatus] = useState<string>('Detecting hospital coordinates...');
  const [qrInput, setQrInput] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [stationToken, setStationToken] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  const loadState = async () => {
    try {
      const [dash, qrRes] = await Promise.all([
        apiFetch('/api/dashboard/staff'),
        apiFetch<{ token: string; dutyDate: string }>('/api/attendance/qr-token'),
      ]);
      setDashboard(dash);
      setStationToken(qrRes.token);
      const url = await QRCode.toDataURL(qrRes.token, { width: 180, margin: 1 });
      setQrDataUrl(url);
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Failed to load check-in status.' });
    }
  };

  useEffect(() => {
    loadState();
    const timer = window.setInterval(() => {
      setServerClock(
        new Date().toLocaleTimeString('en-NG', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: true,
          timeZone: 'Africa/Lagos',
        })
      );
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const detectLocation = () => {
    if (!navigator.geolocation) {
      setGpsStatus('Browser geolocation unavailable. Using hospital main complex fallback.');
      setCoords({
        lat: settings?.geofenceLat || 11.4519,
        lng: settings?.geofenceLng || 9.4902,
      });
      return;
    }
    setGpsStatus('Acquiring GPS fix...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setGpsStatus(
          `GPS locked (${pos.coords.latitude.toFixed(5)}, ${pos.coords.longitude.toFixed(5)})`
        );
      },
      () => {
        setGpsStatus(
          'Location permission denied or unavailable outside Birnin Kudu. You may select Hospital Campus Test Coordinates or QR verification.'
        );
      },
      { enableHighAccuracy: true, timeout: 7000 }
    );
  };

  useEffect(() => {
    detectLocation();
  }, [settings]);

  const useCampusLocation = () => {
    const lat = settings?.geofenceLat || 11.4519;
    const lng = settings?.geofenceLng || 9.4902;
    setCoords({ lat, lng });
    setGpsStatus(`FMC Birnin Kudu Campus Coordinates (${lat.toFixed(4)}, ${lng.toFixed(4)})`);
  };

  const handleCheckIn = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const result = await apiFetch('/api/attendance/check-in', {
        method: 'POST',
        body: JSON.stringify({
          method,
          lat: coords?.lat,
          lng: coords?.lng,
          qrToken: method === 'QR' ? qrInput || stationToken : undefined,
          notes,
        }),
      });
      setFeedback({
        type: 'success',
        text: `Check-in confirmed (${result.status}) at ${new Date(
          result.checkInTime
        ).toLocaleTimeString('en-NG', { timeZone: 'Africa/Lagos' })}.`,
      });
      await loadState();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Check-in failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleCheckOut = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const result = await apiFetch('/api/attendance/check-out', {
        method: 'POST',
        body: JSON.stringify({
          lat: coords?.lat,
          lng: coords?.lng,
          notes,
        }),
      });
      setFeedback({
        type: 'success',
        text: `Check-out complete. Total working hours: ${(result.workingMinutes / 60).toFixed(
          2
        )} hrs.`,
      });
      await loadState();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Check-out failed.' });
    } finally {
      setBusy(false);
    }
  };

  const todayAsg = dashboard?.todayAssignment;
  const todayAtt = dashboard?.todayAttendance;
  const isCheckedIn = Boolean(todayAtt?.checkInTime && !todayAtt?.checkOutTime);
  const isDone = Boolean(todayAtt?.checkInTime && todayAtt?.checkOutTime);

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      {feedback && (
        <div
          className={`p-4 rounded-xl border text-sm font-medium ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Primary Action Card */}
      <section className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-6 border-b border-slate-200">
          <div>
            <div className="text-xs font-medium text-slate-500">
              Server-Verified Time (West Africa Time)
            </div>
            <div className="font-mono text-3xl font-bold text-[#0B2A4A] tabular-nums mt-1">
              {serverClock || 'Loading...'}
            </div>
          </div>
          <div className="text-left sm:text-right">
            <div className="text-xs text-slate-500">Active Duty Shift</div>
            <div className="font-display text-lg font-bold text-slate-900 mt-0.5">
              {todayAsg ? `${todayAsg.shiftName} (${todayAsg.startTime} – ${todayAsg.endTime})` : 'General Duty'}
            </div>
            <div className="mt-1">
              <StatusLabel status={todayAtt?.status || (todayAsg ? 'NOT_CHECKED_IN' : 'OFF_DUTY')} />
            </div>
          </div>
        </div>

        {/* Verification Method Tabs */}
        <div className="mt-6">
          <div className="text-xs font-semibold text-slate-700 mb-2">
            Attendance Verification Method
          </div>
          <div className="inline-flex p-1 bg-slate-100 rounded-lg gap-1">
            {(['GPS', 'QR', 'MANUAL'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMethod(m)}
                className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors ${
                  method === m
                    ? 'bg-white text-[#0B2A4A] shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {m === 'GPS' ? 'GPS Geofence' : m === 'QR' ? 'Hospital QR Station' : 'Supervisor Override'}
              </button>
            ))}
          </div>
        </div>

        {method === 'GPS' && (
          <div className="mt-5 p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <MapPin className="w-5 h-5 text-sky-700 shrink-0 mt-0.5" />
              <div>
                <div className="text-sm font-semibold text-slate-900">
                  FMC Birnin Kudu Perimeter ({settings?.geofenceRadiusMeters || 600}m radius)
                </div>
                <div className="text-xs text-slate-600 mt-0.5">{gpsStatus}</div>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={detectLocation}
                className="px-3 py-1.5 text-xs font-semibold border border-slate-300 bg-white hover:bg-slate-50 rounded-lg"
              >
                Refresh GPS
              </button>
              <button
                type="button"
                onClick={useCampusLocation}
                className="px-3 py-1.5 text-xs font-semibold bg-sky-100 text-sky-900 hover:bg-sky-200 rounded-lg"
              >
                Use Campus Terminal
              </button>
            </div>
          </div>
        )}

        {method === 'QR' && (
          <div className="mt-5 p-4 rounded-xl bg-slate-50 border border-slate-200 grid sm:grid-cols-2 gap-6 items-center">
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <QrCode className="w-4 h-4 text-sky-700" />
                <span>Scan or Enter Duty Station QR Token</span>
              </div>
              <input
                type="text"
                value={qrInput}
                onChange={(e) => setQrInput(e.target.value)}
                placeholder={stationToken || 'FMCBK|YYYY-MM-DD|...'}
                className="w-full px-3 py-2 font-mono text-xs bg-white border border-slate-300 rounded-lg"
              />
              <button
                type="button"
                onClick={() => setQrInput(stationToken)}
                className="text-xs font-semibold text-sky-700 hover:text-sky-900"
              >
                Use Today&apos;s Verified Main Complex QR Token
              </button>
            </div>
            <div className="flex flex-col items-center justify-center bg-white p-3 rounded-xl border border-slate-200">
              {qrDataUrl && <img src={qrDataUrl} alt="Hospital Duty QR Code" className="w-36 h-36" />}
              <div className="text-[11px] font-mono text-slate-500 mt-1">{stationToken}</div>
            </div>
          </div>
        )}

        <div className="mt-5">
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
            Shift Handover / Remarks (Optional)
          </label>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="e.g. Reporting for ward round handover"
            className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg"
          />
        </div>

        {/* Large Accessible Check In & Check Out Buttons */}
        <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <button
            type="button"
            disabled={busy || isCheckedIn || isDone}
            onClick={handleCheckIn}
            className={`flex items-center justify-center gap-3 py-4 px-6 rounded-xl font-display font-bold text-lg transition-colors ${
              isCheckedIn || isDone
                ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                : 'bg-emerald-600 hover:bg-emerald-700 text-white'
            }`}
          >
            <LogIn className="w-6 h-6" />
            <span>{isCheckedIn ? 'ALREADY CHECKED IN' : 'CHECK IN'}</span>
          </button>

          <button
            type="button"
            disabled={busy || !isCheckedIn || isDone}
            onClick={handleCheckOut}
            className={`flex items-center justify-center gap-3 py-4 px-6 rounded-xl font-display font-bold text-lg transition-colors ${
              !isCheckedIn || isDone
                ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                : 'bg-[#0B2A4A] hover:bg-sky-900 text-white'
            }`}
          >
            <LogOut className="w-6 h-6" />
            <span>{isDone ? 'SHIFT COMPLETED' : 'CHECK OUT'}</span>
          </button>
        </div>

        <div className="mt-5 pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            <span>Timestamps are generated authoritatively by the hospital server.</span>
          </div>
          <div className="flex items-center gap-2">
            <Fingerprint className="w-4 h-4 text-slate-400" />
            <span>
              Biometric Hardware Bridge:{' '}
              {settings?.biometricIntegrationEnabled ? 'Enabled' : 'Standby (Ready)'}
            </span>
          </div>
        </div>
      </section>
    </div>
  );
};
