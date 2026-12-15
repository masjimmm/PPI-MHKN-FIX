import React, { useState } from 'react';
import { CheckCircle2, Download, ShieldCheck, Wrench } from 'lucide-react';
import { usePpiStore } from '../../context/PpiStore';
import { canInputAudit, isAdminRole, type AuditRecord, type FollowUpStatus } from '../../types/ppi';
import { exportAuditDetailPdf } from '../../utils/ppiExport';
import { GlassModal } from './GlassModal';

interface AuditDetailModalProps {
  audit: AuditRecord | null;
  onClose: () => void;
}

export const AuditDetailModal: React.FC<AuditDetailModalProps> = ({ audit, onClose }) => {
  const { currentUser, state, apiFetch, refreshState, logDocumentActivity, notify } = usePpiStore();
  const [status, setStatus] = useState<FollowUpStatus>(audit?.followUpStatus || 'Belum Ditindaklanjuti');
  const [actionTaken, setActionTaken] = useState(audit?.followUp?.actionTaken || '');
  const [picName, setPicName] = useState(audit?.followUp?.picName || audit?.auditedStaffName || '');
  const [targetDate, setTargetDate] = useState(audit?.followUp?.targetDate || '');
  const [savingFu, setSavingFu] = useState(false);

  if (!audit) return null;

  const handleSaveFollowUp = async () => {
    setSavingFu(true);
    const res = await apiFetch(`/api/audits/${audit.id}/followup`, {
      method: 'PATCH',
      body: JSON.stringify({ status, actionTaken, picName, targetDate }),
    });
    setSavingFu(false);
    if (res.ok) {
      notify('success', 'Status tindak lanjut diperbarui.');
      await refreshState();
      onClose();
    } else {
      notify('error', res.error || 'Gagal memperbarui tindak lanjut.');
    }
  };

  return (
    <GlassModal
      open={Boolean(audit)}
      onClose={onClose}
      title={`${audit.auditNumber} — ${audit.unitName}`}
      subtitle={`${audit.categoryName} · ${audit.auditDate}${audit.auditTime ? ` ${audit.auditTime}` : ''} · Shift ${audit.shift || 'Pagi'} · Auditor: ${audit.auditorName}`}
      maxWidthClass="max-w-4xl"
      headerRight={
        state && (
          <button
            type="button"
            onClick={() => {
              exportAuditDetailPdf(audit, state.settings);
              void logDocumentActivity({
                document_category: 'Laporan Audit Supervisi',
                action_type: 'Ekspor PDF',
                document_title: `Laporan Detail Audit ${audit.auditNumber} — ${audit.unitName}`,
                document_metadata: `Kategori: ${audit.categoryName} · Tanggal: ${audit.auditDate} · Format PDF`,
                compliance_or_status: audit.followUpStatus,
                unit_name: audit.unitName,
              });
            }}
            className="glass-btn-primary px-3.5 py-1.5 text-xs font-bold"
          >
            <Download className="w-3.5 h-3.5" />
            Unduh PDF
          </button>
        )
      }
    >
      <div className="space-y-5">
        {/* Top Metrics Strip */}
        {(() => {
          const totalTemuan =
            audit.findingEntries && audit.findingEntries.length > 0
              ? audit.findingEntries.reduce((s, e) => s + e.findings.length, 0) || audit.findingEntries.length
              : audit.findingsList && audit.findingsList.length > 0
              ? audit.findingsList.length
              : audit.totalFindings;
          const totalPerbaikan =
            audit.findingEntries && audit.findingEntries.length > 0
              ? audit.findingEntries.reduce((s, e) => s + e.repairNotes.length, 0)
              : audit.repairNotesList && audit.repairNotesList.length > 0
              ? audit.repairNotesList.length
              : audit.totalNeedsImprovement ?? 0;
          return (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="rounded-[16px] bg-white/75 border border-white p-3">
                <p className="text-[10.5px] font-bold text-[#78909C]">TOTAL TEMUAN</p>
                <p className="text-xl font-extrabold font-mono tabular-nums text-[#064B78] mt-0.5">
                  {totalTemuan}
                </p>
              </div>
              <div className="rounded-[16px] bg-white/75 border border-white p-3">
                <p className="text-[10.5px] font-bold text-[#78909C]">CATATAN PERBAIKAN</p>
                <p className="text-xl font-extrabold font-mono tabular-nums text-[#D9820B] mt-0.5">
                  {totalPerbaikan}
                </p>
              </div>
              <div className="rounded-[16px] bg-white/75 border border-white p-3">
                <p className="text-[10.5px] font-bold text-[#78909C]">TINDAK LANJUT</p>
                <p className="text-xs font-extrabold text-[#159D98] mt-1.5">{audit.followUpStatus}</p>
              </div>
            </div>
          );
        })()}

        {/* Checklist Detail Table (shown only for legacy audits with checklist details) */}
        {audit.details.length > 0 && (
          <div>
            <h3 className="text-xs font-extrabold text-[#064B78] mb-2">Rincian Penilaian Checklist</h3>
            <div className="overflow-x-auto rounded-[16px] border border-[#064B78]/10 bg-white/70">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#064B78]/10 bg-[#EAF5FA]/70 text-[#064B78]">
                    <th className="px-3 py-2.5 font-bold w-10">No</th>
                    <th className="px-3 py-2.5 font-bold">Indikator Checklist</th>
                    <th className="px-3 py-2.5 font-bold w-32">Status</th>
                    <th className="px-3 py-2.5 font-bold">Catatan / Temuan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#064B78]/8">
                  {audit.details.map((d, idx) => (
                    <tr key={d.id}>
                      <td className="px-3 py-2.5 font-mono text-[#78909C]">{idx + 1}</td>
                      <td className="px-3 py-2.5 text-[#163B55] font-medium">
                        {d.question}
                        {d.photoDataUrl && (
                          <img
                            src={d.photoDataUrl}
                            alt="Foto bukti item"
                            className="mt-2 max-h-28 rounded-lg border border-white"
                          />
                        )}
                      </td>
                      <td className="px-3 py-2.5 font-bold whitespace-nowrap">
                        <span
                          className={
                            d.answer === 'Patuh'
                              ? 'text-[#16A36A]'
                              : d.answer === 'Tidak Patuh'
                              ? 'text-[#F04452]'
                              : d.answer === 'Perlu Perbaikan'
                              ? 'text-[#D9820B]'
                              : 'text-[#94A3B8]'
                          }
                        >
                          {d.answer === 'Patuh'
                            ? 'Sesuai'
                            : d.answer === 'Tidak Patuh'
                            ? 'Temuan'
                            : d.answer || '—'}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-[#78909C]">
                        {[d.note, d.finding, d.recommendation ? `Rekomendasi: ${d.recommendation}` : '']
                          .filter(Boolean)
                          .join(' · ') || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Summary Findings, Recommendations & Dokumentasi Perbaikan */}
        {audit.findingEntries && audit.findingEntries.length > 0 ? (
          <div className="space-y-3">
            {audit.findingEntries.map((entry, idx) => (
              <div key={entry.id || `entry-${idx}`} className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                <div className="rounded-[18px] bg-white/72 border border-white p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-xs font-extrabold text-[#064B78]">
                      Temuan &amp; Rekomendasi — Bagian {idx + 1}
                    </h4>
                    <span className="text-[11px] font-bold text-[#159D98]">
                      {entry.categoryName}
                    </span>
                  </div>
                  <div className="space-y-1">
                    <p className="text-[11px] font-bold text-[#163B55]">Ringkasan Temuan:</p>
                    {entry.findings.length > 0 ? (
                      <ul className="list-disc list-inside space-y-0.5 text-xs text-[#163B55]">
                        {entry.findings.map((f, fIdx) => (
                          <li key={`ef-${fIdx}`}>{f}</li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-xs text-[#78909C]">—</p>
                    )}
                  </div>
                  <div className="space-y-1 pt-1 border-t border-[#064B78]/8">
                    <p className="text-[11px] font-bold text-[#163B55]">Rekomendasi Perbaikan:</p>
                    {entry.recommendations.length > 0 ? (
                      <ul className="list-disc list-inside space-y-0.5 text-xs text-[#163B55]">
                        {entry.recommendations.map((r, rIdx) => (
                          <li key={`er-${rIdx}`}>{r}</li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-xs text-[#78909C]">—</p>
                    )}
                  </div>
                  {entry.photoDataUrl && (
                    <div className="pt-1">
                      <img
                        src={entry.photoDataUrl}
                        alt={`Foto temuan bagian ${idx + 1}`}
                        className="w-full max-h-44 object-cover rounded-[14px] border border-white"
                      />
                      {entry.photoCaption && (
                        <p className="text-[11px] text-[#78909C] mt-1">{entry.photoCaption}</p>
                      )}
                    </div>
                  )}
                </div>

                <div className="rounded-[18px] bg-white/72 border border-white p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <Wrench className="w-3.5 h-3.5 text-[#159D98]" />
                      <h4 className="text-xs font-extrabold text-[#064B78]">
                        Dokumentasi Perbaikan — Bagian {idx + 1}
                      </h4>
                    </div>
                  </div>
                  {entry.repairNotes.length > 0 ? (
                    <ul className="list-disc list-inside space-y-0.5 text-xs text-[#163B55]">
                      {entry.repairNotes.map((rn, nIdx) => (
                        <li key={`en-${nIdx}`}>{rn}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs text-[#78909C]">Belum ada catatan perbaikan.</p>
                  )}
                  {entry.repairPhotoDataUrl && (
                    <div className="pt-1">
                      <img
                        src={entry.repairPhotoDataUrl}
                        alt={`Bukti perbaikan bagian ${idx + 1}`}
                        className="w-full max-h-44 object-cover rounded-[14px] border border-white"
                      />
                      {entry.repairPhotoCaption && (
                        <p className="text-[11px] text-[#78909C] mt-1">{entry.repairPhotoCaption}</p>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ))}
            {audit.followUp?.verifiedBy && (
              <p className="text-[11px] font-semibold text-[#16A36A] flex items-center gap-1 px-1">
                <ShieldCheck className="w-3.5 h-3.5" />
                Diverifikasi oleh {audit.followUp.verifiedBy}
              </p>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <div className="rounded-[18px] bg-white/72 border border-white p-4 space-y-3">
              <h4 className="text-xs font-extrabold text-[#064B78]">Temuan &amp; Rekomendasi</h4>
              <div className="space-y-1">
                <p className="text-xs font-bold text-[#163B55]">Ringkasan Temuan Audit:</p>
                {audit.findingsList && audit.findingsList.length > 0 ? (
                  <ol className="list-decimal list-inside space-y-1 text-xs text-[#163B55]">
                    {audit.findingsList.map((f, idx) => (
                      <li key={`fl-${idx}`} className="leading-relaxed">
                        {f}
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="text-xs text-[#163B55] whitespace-pre-wrap">
                    {audit.findingsSummary || 'Tidak ada catatan temuan tambahan.'}
                  </p>
                )}
              </div>
              <div className="space-y-1 pt-1 border-t border-[#064B78]/8">
                <p className="text-xs font-bold text-[#163B55]">Rekomendasi Perbaikan:</p>
                {audit.recommendationsList && audit.recommendationsList.length > 0 ? (
                  <ol className="list-decimal list-inside space-y-1 text-xs text-[#163B55]">
                    {audit.recommendationsList.map((r, idx) => (
                      <li key={`rl-${idx}`} className="leading-relaxed">
                        {r}
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="text-xs text-[#163B55] whitespace-pre-wrap">
                    {audit.recommendation || '—'}
                  </p>
                )}
              </div>
              {audit.photoDataUrl && (
                <div className="pt-1">
                  <img
                    src={audit.photoDataUrl}
                    alt="Dokumentasi temuan"
                    className="w-full max-h-48 object-cover rounded-[14px] border border-white"
                  />
                  {audit.photoCaption && (
                    <p className="text-[11px] text-[#78909C] mt-1">{audit.photoCaption}</p>
                  )}
                </div>
              )}
            </div>

            <div className="rounded-[18px] bg-white/72 border border-white p-4 space-y-2.5">
              <div className="flex items-center gap-1.5">
                <Wrench className="w-3.5 h-3.5 text-[#159D98]" />
                <h4 className="text-xs font-extrabold text-[#064B78]">Dokumentasi Perbaikan</h4>
              </div>
              {audit.repairNotesList && audit.repairNotesList.length > 0 ? (
                <ol className="list-decimal list-inside space-y-1 text-xs text-[#163B55]">
                  {audit.repairNotesList.map((rn, idx) => (
                    <li key={`rn-${idx}`} className="leading-relaxed">
                      {rn}
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="text-xs text-[#163B55] whitespace-pre-wrap">
                  {audit.repairNotes || audit.followUp?.actionTaken || 'Belum ada catatan perbaikan.'}
                </p>
              )}
              {(audit.repairPhotoDataUrl || audit.followUp?.evidencePhotoDataUrl) && (
                <div className="pt-1">
                  <img
                    src={audit.repairPhotoDataUrl || audit.followUp?.evidencePhotoDataUrl}
                    alt="Bukti perbaikan"
                    className="w-full max-h-48 object-cover rounded-[14px] border border-white"
                  />
                  {audit.repairPhotoCaption && (
                    <p className="text-[11px] text-[#78909C] mt-1">{audit.repairPhotoCaption}</p>
                  )}
                </div>
              )}
              {audit.followUp?.verifiedBy && (
                <p className="text-[11px] font-semibold text-[#16A36A] flex items-center gap-1 pt-1">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Diverifikasi oleh {audit.followUp.verifiedBy}
                </p>
              )}
            </div>
          </div>
        )}

        {/* Digital Signatures */}
        <div>
          <h3 className="text-xs font-extrabold text-[#064B78] mb-2">Pengesahan Tanda Tangan Digital</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {[
              { label: 'Auditor / IPCN', sig: audit.signatures.auditor },
              { label: 'Penanggung Jawab Unit', sig: audit.signatures.unitPic },
            ].map((item) => (
              <div
                key={item.label}
                className="rounded-[18px] bg-white/80 border border-white p-3.5 text-center"
              >
                <p className="text-[11px] font-bold text-[#78909C] mb-2">{item.label}</p>
                {item.sig?.signaturePng ? (
                  <>
                    <img
                      src={item.sig.signaturePng}
                      alt={`Tanda tangan ${item.sig.signerName}`}
                      className="h-24 mx-auto object-contain"
                    />
                    <p className="text-xs font-bold text-[#064B78] mt-2">{item.sig.signerName}</p>
                    <p className="text-[11px] text-[#78909C]">
                      {item.sig.signerTitle || item.sig.unitName} ·{' '}
                      <span className="font-mono">
                        {new Date(item.sig.signedAt).toLocaleString('id-ID')}
                      </span>
                    </p>
                  </>
                ) : (
                  <p className="text-xs text-[#94A3B8] py-8">(Belum ditandatangani)</p>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Quick Follow-Up Update for Auditor / Admin */}
        {canInputAudit(currentUser?.role) && (
          <div className="rounded-[18px] bg-[#EAF5FA]/70 border border-white p-4 space-y-3">
            <h4 className="text-xs font-extrabold text-[#064B78]">Perbarui Cepat Tindak Lanjut</h4>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as FollowUpStatus)}
                className="glass-input px-3 py-2 text-xs font-semibold"
              >
                <option value="Belum Ditindaklanjuti">Belum Ditindaklanjuti</option>
                <option value="Dalam Proses">Dalam Proses</option>
                <option value="Menunggu Verifikasi">Menunggu Verifikasi</option>
                {isAdminRole(currentUser?.role) && <option value="Selesai">Selesai (Terverifikasi)</option>}
              </select>
              <input
                type="text"
                value={picName}
                onChange={(e) => setPicName(e.target.value)}
                placeholder="Penanggung jawab perbaikan"
                className="glass-input px-3 py-2 text-xs"
              />
              <input
                type="date"
                value={targetDate}
                onChange={(e) => setTargetDate(e.target.value)}
                className="glass-input px-3 py-2 text-xs font-mono"
              />
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={actionTaken}
                onChange={(e) => setActionTaken(e.target.value)}
                placeholder="Tindakan korektif yang telah dilakukan..."
                className="glass-input flex-1 px-3 py-2 text-xs"
              />
              <button
                type="button"
                disabled={savingFu}
                onClick={() => void handleSaveFollowUp()}
                className="glass-btn-primary px-4 py-2 text-xs font-bold shrink-0 disabled:opacity-50"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                {savingFu ? 'Menyimpan...' : 'Simpan TL'}
              </button>
            </div>
          </div>
        )}
      </div>
    </GlassModal>
  );
};
