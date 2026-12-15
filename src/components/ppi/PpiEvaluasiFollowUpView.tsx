import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Clock,
  ListChecks,
  ShieldCheck,
} from 'lucide-react';
import { usePpiStore } from '../../context/PpiStore';
import {
  canInputAudit,
  isAdminRole,
  type AuditRecord,
  type FollowUpStatus,
} from '../../types/ppi';
import { GlassModal } from './GlassModal';

function readPhotoDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Gagal membaca gambar'));
    reader.readAsDataURL(file);
  });
}

export const PpiEvaluasiFollowUpView: React.FC = () => {
  const { currentUser, filteredAudits, apiFetch, refreshState, notify } = usePpiStore();
  const [statusFilter, setStatusFilter] = useState<'ALL' | FollowUpStatus>('ALL');
  const [editing, setEditing] = useState<AuditRecord | null>(null);
  const [verifying, setVerifying] = useState<AuditRecord | null>(null);

  // Follow-up edit fields
  const [fuStatus, setFuStatus] = useState<FollowUpStatus>('Dalam Proses');
  const [fuPic, setFuPic] = useState('');
  const [fuTargetDate, setFuTargetDate] = useState('');
  const [fuAction, setFuAction] = useState('');
  const [fuPhoto, setFuPhoto] = useState('');
  const [verifyNote, setVerifyNote] = useState('');
  const [busy, setBusy] = useState(false);

  const todayStr = new Date().toISOString().slice(0, 10);

  const counts = useMemo(() => {
    const map = {
      'Belum Ditindaklanjuti': 0,
      'Dalam Proses': 0,
      'Menunggu Verifikasi': 0,
      'Selesai': 0,
      overdue: 0,
    };
    filteredAudits.forEach((a) => {
      map[a.followUpStatus] = (map[a.followUpStatus] || 0) + 1;
      if (
        a.followUpStatus !== 'Selesai' &&
        a.followUp?.targetDate &&
        a.followUp.targetDate < todayStr
      ) {
        map.overdue += 1;
      }
    });
    return map;
  }, [filteredAudits, todayStr]);

  const completionPct =
    filteredAudits.length > 0 ? Math.round((counts.Selesai / filteredAudits.length) * 100) : 0;

  const displayed = useMemo(() => {
    return filteredAudits.filter((a) => {
      if (statusFilter !== 'ALL' && a.followUpStatus !== statusFilter) return false;
      return true;
    });
  }, [filteredAudits, statusFilter]);

  const openEditModal = (a: AuditRecord) => {
    setEditing(a);
    setFuStatus(a.followUpStatus);
    setFuPic(a.followUp?.picName || a.auditedStaffName || '');
    setFuTargetDate(a.followUp?.targetDate || '');
    setFuAction(a.followUp?.actionTaken || a.repairNotes || '');
    setFuPhoto(a.followUp?.evidencePhotoDataUrl || a.repairPhotoDataUrl || '');
  };

  const handleSaveFollowUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setBusy(true);
    const res = await apiFetch(`/api/audits/${editing.id}/followup`, {
      method: 'PATCH',
      body: JSON.stringify({
        status: fuStatus,
        picName: fuPic,
        targetDate: fuTargetDate,
        actionTaken: fuAction,
        evidencePhotoDataUrl: fuPhoto || null,
      }),
    });
    setBusy(false);
    if (res.ok) {
      notify('success', 'Progres tindak lanjut berhasil disimpan.');
      setEditing(null);
      await refreshState();
    } else {
      notify('error', res.error || 'Gagal memperbarui tindak lanjut.');
    }
  };

  const handleVerify = async (approved: boolean) => {
    if (!verifying) return;
    setBusy(true);
    const res = await apiFetch(`/api/audits/${verifying.id}/verify-followup`, {
      method: 'PATCH',
      body: JSON.stringify({ approved, verificationNotes: verifyNote }),
    });
    setBusy(false);
    if (res.ok) {
      notify(
        'success',
        approved
          ? `Tindak lanjut ${verifying.auditNumber} terverifikasi Selesai.`
          : `Tindak lanjut ${verifying.auditNumber} dikembalikan ke Dalam Proses.`
      );
      setVerifying(null);
      setVerifyNote('');
      await refreshState();
    } else {
      notify('error', res.error || 'Gagal memverifikasi tindak lanjut.');
    }
  };

  return (
    <div className="space-y-5">
      <section className="glass-header p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-[16px] bg-gradient-to-br from-[#064B78] to-[#36C99B] text-white flex items-center justify-center shadow-md shrink-0">
            <ListChecks className="w-5 h-5" />
          </div>
          <div>
            <p className="text-[11px] font-bold text-[#159D98]">CAPA &amp; VERIFIKASI IPCN</p>
            <h1 className="text-lg sm:text-xl font-extrabold text-[#064B78] font-display">
              Evaluasi &amp; Tindak Lanjut
            </h1>
            <p className="text-xs text-[#78909C] mt-0.5">
              Pantau penyelesaian perbaikan, pengingat tenggat terlewat, bukti foto, dan verifikasi IPCN.
            </p>
          </div>
        </div>
        <div className="min-w-[200px]">
          <div className="flex justify-between text-xs font-bold mb-1">
            <span className="text-[#163B55]">Progres Penyelesaian</span>
            <span className="font-mono text-[#16A36A]">{completionPct}%</span>
          </div>
          <div className="h-2.5 rounded-full bg-[#064B78]/10 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#159D98] to-[#36C99B] transition-all"
              style={{ width: `${completionPct}%` }}
            />
          </div>
        </div>
      </section>

      {/* 5 Status Filter Cards */}
      <section className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        {(
          [
            { key: 'ALL', label: 'Semua', count: filteredAudits.length, color: 'text-[#064B78]' },
            { key: 'Belum Ditindaklanjuti', label: 'Belum Ditindaklanjuti', count: counts['Belum Ditindaklanjuti'], color: 'text-[#F04452]' },
            { key: 'Dalam Proses', label: 'Dalam Proses', count: counts['Dalam Proses'], color: 'text-[#D9820B]' },
            { key: 'Menunggu Verifikasi', label: 'Menunggu Verifikasi', count: counts['Menunggu Verifikasi'], color: 'text-[#1687B8]' },
            { key: 'Selesai', label: 'Selesai', count: counts.Selesai, color: 'text-[#16A36A]' },
          ] as const
        ).map((item) => {
          const active = statusFilter === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setStatusFilter(item.key)}
              className={`p-3.5 rounded-[18px] text-left transition-all border ${
                active
                  ? 'bg-[#064B78] text-white border-transparent shadow-md'
                  : 'glass-card glass-card-interactive'
              }`}
            >
              <p className={`text-[11px] font-bold ${active ? 'text-white/80' : 'text-[#78909C]'}`}>
                {item.label}
              </p>
              <p className={`text-2xl font-extrabold font-mono tabular-nums mt-1 ${active ? 'text-white' : item.color}`}>
                {item.count}
              </p>
            </button>
          );
        })}
      </section>

      {counts.overdue > 0 && (
        <div className="rounded-[18px] bg-[#F04452]/10 border border-[#F04452]/25 px-4 py-3 flex items-center gap-2.5 text-xs font-semibold text-[#C81E2B]">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>
            Perhatian: Terdapat <strong className="font-mono">{counts.overdue}</strong> tindak lanjut yang melewati tanggal target penyelesaian.
          </span>
        </div>
      )}

      {/* Follow-Up List */}
      <section className="space-y-3">
        {displayed.length === 0 ? (
          <div className="glass-card p-10 text-center text-xs text-[#78909C]">
            Tidak ada data tindak lanjut pada filter ini.
          </div>
        ) : (
          displayed.map((a) => {
            const isOverdue =
              a.followUpStatus !== 'Selesai' &&
              Boolean(a.followUp?.targetDate) &&
              a.followUp!.targetDate < todayStr;
            return (
              <div key={a.id} className="glass-card p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1.5 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-mono font-extrabold text-[#064B78]">{a.auditNumber}</span>
                    <span className="text-[#78909C]">·</span>
                    <span className="font-bold text-[#163B55]">{a.unitName}</span>
                    <span className="text-[#78909C]">·</span>
                    <span className="text-[#159D98] font-semibold">{a.categoryName}</span>
                    {isOverdue && (
                      <span className="text-[11px] font-extrabold text-[#F04452] inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" /> Lewat Target ({a.followUp?.targetDate})
                      </span>
                    )}
                  </div>

                  <p className="text-xs text-[#163B55]">
                    <strong>Temuan:</strong>{' '}
                    {a.findingEntries && a.findingEntries.length > 0
                      ? a.findingEntries.reduce((s, e) => s + e.findings.length, 0) || a.findingEntries.length
                      : a.findingsList && a.findingsList.length > 0
                      ? a.findingsList.length
                      : a.totalFindings}{' '}
                    temuan
                    {a.findingsSummary ? ` — ${a.findingsSummary}` : ''}
                  </p>

                  <p className="text-xs text-[#78909C]">
                    <strong>PIC:</strong> {a.followUp?.picName || a.auditedStaffName || '-'} ·{' '}
                    <strong>Target:</strong> <span className="font-mono">{a.followUp?.targetDate || 'Belum ditentukan'}</span> ·{' '}
                    <strong>Status:</strong>{' '}
                    <span
                      className={`font-bold ${
                        a.followUpStatus === 'Selesai'
                          ? 'text-[#16A36A]'
                          : a.followUpStatus === 'Menunggu Verifikasi'
                          ? 'text-[#1687B8]'
                          : a.followUpStatus === 'Dalam Proses'
                          ? 'text-[#D9820B]'
                          : 'text-[#F04452]'
                      }`}
                    >
                      {a.followUpStatus}
                    </span>
                  </p>

                  {a.followUp?.actionTaken && (
                    <p className="text-xs text-[#163B55] bg-white/60 rounded-[12px] px-3 py-2 border border-white">
                      <strong>Tindakan:</strong> {a.followUp.actionTaken}
                    </p>
                  )}

                  {a.followUp?.verifiedBy && (
                    <p className="text-[11px] font-semibold text-[#16A36A] flex items-center gap-1">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      Diverifikasi IPCN: {a.followUp.verifiedBy}
                      {a.followUp.verificationNotes ? ` — "${a.followUp.verificationNotes}"` : ''}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {(a.followUp?.evidencePhotoDataUrl || a.repairPhotoDataUrl) && (
                    <img
                      src={a.followUp?.evidencePhotoDataUrl || a.repairPhotoDataUrl}
                      alt="Bukti perbaikan"
                      className="w-12 h-12 rounded-[12px] object-cover border border-white shadow-sm"
                    />
                  )}
                  {canInputAudit(currentUser?.role) && (
                    <button
                      type="button"
                      onClick={() => openEditModal(a)}
                      className="glass-btn px-3.5 py-2 text-xs font-bold text-[#064B78]"
                    >
                      Update Progres
                    </button>
                  )}
                  {isAdminRole(currentUser?.role) && a.followUpStatus !== 'Selesai' && (
                    <button
                      type="button"
                      onClick={() => {
                        setVerifying(a);
                        setVerifyNote('');
                      }}
                      className="glass-btn-primary px-3.5 py-2 text-xs font-bold"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Verifikasi IPCN
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </section>

      {/* Update Follow-Up Glass Modal */}
      <GlassModal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={`Update Tindak Lanjut — ${editing?.auditNumber || ''}`}
        subtitle={`${editing?.unitName || ''} · ${editing?.categoryName || ''}`}
      >
        <form onSubmit={handleSaveFollowUp} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#163B55] mb-1">Status</label>
              <select
                value={fuStatus}
                onChange={(e) => setFuStatus(e.target.value as FollowUpStatus)}
                className="glass-input w-full px-3 py-2 text-xs font-semibold"
              >
                <option value="Belum Ditindaklanjuti">Belum Ditindaklanjuti</option>
                <option value="Dalam Proses">Dalam Proses</option>
                <option value="Menunggu Verifikasi">Menunggu Verifikasi</option>
                {isAdminRole(currentUser?.role) && <option value="Selesai">Selesai</option>}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#163B55] mb-1">Penanggung Jawab</label>
              <input
                type="text"
                value={fuPic}
                onChange={(e) => setFuPic(e.target.value)}
                className="glass-input w-full px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#163B55] mb-1">Target Penyelesaian</label>
              <input
                type="date"
                value={fuTargetDate}
                onChange={(e) => setFuTargetDate(e.target.value)}
                className="glass-input w-full px-3 py-2 text-xs font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#163B55] mb-1">Uraian Tindakan Perbaikan</label>
            <textarea
              rows={3}
              value={fuAction}
              onChange={(e) => setFuAction(e.target.value)}
              placeholder="Jelaskan langkah korektif yang telah dilakukan..."
              className="glass-input w-full px-3 py-2 text-xs"
            />
          </div>

          <div className="space-y-2">
            <label className="glass-btn px-3.5 py-2 text-xs font-semibold cursor-pointer">
              <Camera className="w-3.5 h-3.5 text-[#159D98]" />
              <span>{fuPhoto ? 'Ganti Bukti Foto Perbaikan' : 'Unggah Bukti Foto Perbaikan'}</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (file) setFuPhoto(await readPhotoDataUrl(file));
                }}
              />
            </label>
            {fuPhoto && (
              <img src={fuPhoto} alt="Bukti perbaikan" className="w-full max-h-48 object-cover rounded-[14px] border border-white" />
            )}
          </div>

          {editing?.followUp?.history && editing.followUp.history.length > 0 && (
            <div className="pt-2 border-t border-[#064B78]/10">
              <p className="text-[11px] font-bold text-[#78909C] mb-1.5">Riwayat Perubahan</p>
              <div className="space-y-1 max-h-28 overflow-y-auto">
                {editing.followUp.history.map((h, i) => (
                  <p key={i} className="text-[11px] text-[#163B55]">
                    <span className="font-mono text-[#78909C]">{new Date(h.timestamp).toLocaleString('id-ID')}</span> ·{' '}
                    <strong>{h.actorName}</strong> ({h.status}): {h.note}
                  </p>
                ))}
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setEditing(null)} className="glass-btn px-4 py-2 text-xs font-semibold">
              Batal
            </button>
            <button type="submit" disabled={busy} className="glass-btn-primary px-5 py-2 text-xs font-bold">
              {busy ? 'Menyimpan...' : 'Simpan Perubahan'}
            </button>
          </div>
        </form>
      </GlassModal>

      {/* IPCN Verification Modal */}
      <GlassModal
        open={Boolean(verifying)}
        onClose={() => setVerifying(null)}
        title={`Verifikasi IPCN — ${verifying?.auditNumber || ''}`}
        subtitle={`${verifying?.unitName || ''} · ${verifying?.categoryName || ''}`}
        maxWidthClass="max-w-lg"
      >
        <div className="space-y-4">
          <div className="rounded-[16px] bg-white/75 border border-white p-3.5 text-xs space-y-1">
            <p><strong>Tindakan Unit:</strong> {verifying?.followUp?.actionTaken || verifying?.repairNotes || 'Belum diisi'}</p>
            <p><strong>PIC:</strong> {verifying?.followUp?.picName || verifying?.auditedStaffName}</p>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#163B55] mb-1">Catatan Verifikasi IPCN</label>
            <textarea
              rows={3}
              value={verifyNote}
              onChange={(e) => setVerifyNote(e.target.value)}
              placeholder="Hasil verifikasi lapangan oleh IPCN..."
              className="glass-input w-full px-3 py-2 text-xs"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleVerify(false)}
              className="glass-btn px-4 py-2 text-xs font-bold text-[#F04452]"
            >
              Kembalikan Perbaikan
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleVerify(true)}
              className="glass-btn-primary px-5 py-2 text-xs font-bold"
            >
              Setujui &amp; Selesaikan
            </button>
          </div>
        </div>
      </GlassModal>
    </div>
  );
};
