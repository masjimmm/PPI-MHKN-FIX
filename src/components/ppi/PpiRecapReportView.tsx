import React, { useMemo, useState } from 'react';
import {
  Download,
  FileBarChart2,
  FileSpreadsheet,
  FileText,
  Printer,
} from 'lucide-react';
import { usePpiStore } from '../../context/PpiStore';
import {
  exportAuditsExcel,
  exportExecutiveReportPdf,
  exportRecapPdf,
  type ExecutiveReportType,
} from '../../utils/ppiExport';

const REPORT_TYPES: Array<{ id: ExecutiveReportType; title: string; desc: string }> = [
  { id: 'monthly', title: 'Laporan Audit Bulanan', desc: 'Rekap seluruh audit supervisi beserta status pencapaian target bulanan.' },
  { id: 'unit', title: 'Laporan per Unit', desc: 'Kepatuhan, temuan, dan penyelesaian tindak lanjut seluruh unit rumah sakit.' },
  { id: 'category', title: 'Laporan per Kategori', desc: 'Analisis kepatuhan Hand Hygiene, APD, 5R, Lingkungan, dan Sarana PPI.' },
  { id: 'compliance', title: 'Laporan Kepatuhan', desc: 'Daftar unit & audit berdasarkan pencapaian target standar PPI.' },
  { id: 'noncompliance', title: 'Laporan Ketidakpatuhan', desc: 'Rincian item Tidak Patuh & Perlu Perbaikan lengkap dengan rekomendasi.' },
  { id: 'followup', title: 'Laporan Evaluasi & Tindak Lanjut', desc: 'Status progres korektif, penanggung jawab, target waktu, dan verifikasi IPCN.' },
];

export const PpiRecapReportView: React.FC<{ mode: 'rekapitulasi' | 'laporan' }> = ({ mode }) => {
  const { state, filteredAudits, selectedYear, navigateWithFilter, logDocumentActivity, notify } = usePpiStore();
  const [selectedReport, setSelectedReport] = useState<ExecutiveReportType>('monthly');
  const [unitFilter, setUnitFilter] = useState('ALL');
  const [catFilter, setCatFilter] = useState('ALL');
  const [monthFilter, setMonthFilter] = useState('ALL');

  const target = state?.settings.complianceTarget ?? 85;
  const units = state?.units ?? [];
  const categories = state?.categories ?? [];

  const scopedAudits = useMemo(() => {
    return filteredAudits.filter((a) => {
      if (unitFilter !== 'ALL' && a.unitId !== unitFilter) return false;
      if (catFilter !== 'ALL' && a.categoryId !== catFilter) return false;
      if (monthFilter !== 'ALL' && (a.auditDate || '').slice(5, 7) !== monthFilter) return false;
      return true;
    });
  }, [catFilter, filteredAudits, monthFilter, unitFilter]);

  const unitSummary = useMemo(() => {
    return units
      .filter((u) => u.active)
      .map((u) => {
        const list = scopedAudits.filter((a) => a.unitId === u.id);
        const patuh = list.reduce((s, a) => s + a.totalCompliant, 0);
        const app = list.reduce((s, a) => s + a.totalApplicable, 0);
        const totalFindings = list.reduce((s, a) => s + a.totalFindings, 0);
        const totalNeeds = list.reduce((s, a) => s + (a.totalNeedsImprovement ?? 0), 0);
        const resolvedFindings = list.filter((a) => a.followUpStatus === 'Selesai').length;
        const pendingFindings = list.length - resolvedFindings;
        return {
          unitId: u.id,
          unitName: u.name,
          unitType: u.unitType || '-',
          totalAudits: list.length,
          totalFindings,
          totalNeeds,
          resolvedFindings,
          pendingFindings,
          avgCompliance: app > 0 ? Math.round((patuh / app) * 1000) / 10 : 0,
        };
      });
  }, [scopedAudits, units]);

  const categorySummary = useMemo(() => {
    return categories
      .filter((c) => c.active)
      .map((c) => {
        const list = scopedAudits.filter((a) => a.categoryId === c.id);
        const patuh = list.reduce((s, a) => s + a.totalCompliant, 0);
        const app = list.reduce((s, a) => s + a.totalApplicable, 0);
        return {
          categoryId: c.id,
          categoryName: c.name,
          totalAudits: list.length,
          patuh,
          tidakPatuh: list.reduce((s, a) => s + a.totalFindings, 0),
          perluPerbaikan: list.reduce((s, a) => s + (a.totalNeedsImprovement ?? 0), 0),
          rate: app > 0 ? Math.round((patuh / app) * 1000) / 10 : 0,
        };
      });
  }, [categories, scopedAudits]);

  const periodLabel = `${selectedYear === 'ALL' ? 'Semua Tahun' : `Tahun ${selectedYear}`}${
    monthFilter !== 'ALL' ? ` · Bulan ${monthFilter}` : ''
  }`;

  if (mode === 'laporan') {
    return (
      <div className="space-y-5">
        <section className="glass-header p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-[16px] bg-gradient-to-br from-[#064B78] to-[#159D98] text-white flex items-center justify-center shadow-md shrink-0">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <p className="text-[11px] font-bold text-[#159D98]">PUSAT PELAPORAN EKSEKUTIF PPI</p>
              <h1 className="text-lg sm:text-xl font-extrabold text-[#064B78] font-display">
                Laporan Audit Supervisi PPI
              </h1>
              <p className="text-xs text-[#78909C] mt-0.5">
                6 jenis laporan siap ekspor ke PDF berlogo rumah sakit, Excel, dan pratinjau cetak.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0 print-hide">
            <button
              type="button"
              onClick={() => {
                if (state) {
                  exportExecutiveReportPdf(selectedReport, scopedAudits, state.settings, periodLabel);
                  const repInfo = REPORT_TYPES.find((r) => r.id === selectedReport);
                  void logDocumentActivity({
                    document_category:
                      selectedReport === 'followup' ? 'Evaluasi & RTL' : 'Laporan Audit Supervisi',
                    action_type: 'Ekspor PDF',
                    document_title: `${repInfo?.title || 'Laporan Audit PPI'} (${periodLabel})`,
                    document_metadata: `${scopedAudits.length} data audit · Format PDF`,
                    compliance_or_status: 'Terverifikasi',
                  });
                  notify('success', 'Laporan PDF berhasil dibuat.');
                }
              }}
              className="glass-btn-primary px-4 py-2.5 text-xs font-bold"
            >
              <Download className="w-4 h-4" />
              Ekspor PDF
            </button>
            <button
              type="button"
              onClick={() => {
                exportAuditsExcel(scopedAudits, `Laporan_PPI_${selectedReport}.xlsx`);
                const repInfo = REPORT_TYPES.find((r) => r.id === selectedReport);
                void logDocumentActivity({
                  document_category:
                    selectedReport === 'followup' ? 'Evaluasi & RTL' : 'Laporan Audit Supervisi',
                  action_type: 'Ekspor Excel',
                  document_title: `${repInfo?.title || 'Laporan Audit PPI'} (${periodLabel})`,
                  document_metadata: `${scopedAudits.length} data audit · Format XLSX`,
                  compliance_or_status: 'Terverifikasi',
                });
                notify('success', 'Laporan Excel berhasil dibuat.');
              }}
              className="glass-btn px-4 py-2.5 text-xs font-semibold"
            >
              <FileSpreadsheet className="w-4 h-4 text-[#16A36A]" />
              Ekspor Excel
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="glass-btn px-4 py-2.5 text-xs font-semibold"
            >
              <Printer className="w-4 h-4 text-[#1687B8]" />
              Print Preview
            </button>
          </div>
        </section>

        {/* 6 Report Selector Cards */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 print-hide">
          {REPORT_TYPES.map((rep) => {
            const active = selectedReport === rep.id;
            return (
              <button
                key={rep.id}
                type="button"
                onClick={() => setSelectedReport(rep.id)}
                className={`p-4 rounded-[20px] text-left transition-all border ${
                  active
                    ? 'bg-gradient-to-br from-[#064B78] to-[#159D98] text-white border-transparent shadow-lg'
                    : 'glass-card glass-card-interactive text-[#163B55]'
                }`}
              >
                <p className={`text-sm font-extrabold font-display ${active ? 'text-white' : 'text-[#064B78]'}`}>
                  {rep.title}
                </p>
                <p className={`text-xs mt-1 leading-relaxed ${active ? 'text-white/85' : 'text-[#78909C]'}`}>
                  {rep.desc}
                </p>
              </button>
            );
          })}
        </section>

        {/* Period & Scope Filters */}
        <section className="glass-card p-4 grid grid-cols-1 sm:grid-cols-3 gap-3 print-hide">
          <select
            value={monthFilter}
            onChange={(e) => setMonthFilter(e.target.value)}
            className="glass-input px-3 py-2 text-xs font-semibold"
          >
            <option value="ALL">Semua Bulan</option>
            {['01','02','03','04','05','06','07','08','09','10','11','12'].map((m) => (
              <option key={m} value={m}>Bulan {m}</option>
            ))}
          </select>
          <select
            value={unitFilter}
            onChange={(e) => setUnitFilter(e.target.value)}
            className="glass-input px-3 py-2 text-xs font-semibold"
          >
            <option value="ALL">Semua Unit</option>
            {units.map((u) => (
              <option key={u.id} value={u.id}>{u.name}</option>
            ))}
          </select>
          <select
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
            className="glass-input px-3 py-2 text-xs font-semibold"
          >
            <option value="ALL">Semua Kategori</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </section>

        {/* Live Printable Executive Report Preview */}
        <section className="glass-strong rounded-[22px] p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#064B78]/12">
            <div>
              <p className="text-[11px] font-bold text-[#159D98]">PRATINJAU LAPORAN RESMI</p>
              <h2 className="text-base font-extrabold text-[#064B78] font-display">
                {REPORT_TYPES.find((r) => r.id === selectedReport)?.title}
              </h2>
              <p className="text-xs text-[#78909C]">
                {state?.settings.hospitalName} · {periodLabel} · {scopedAudits.length} data audit
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            {selectedReport === 'unit' ? (
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#064B78]/12 text-[#064B78]">
                    <th className="py-2.5 px-3 font-bold">Unit</th>
                    <th className="py-2.5 px-3 font-bold text-right">Audit</th>
                    <th className="py-2.5 px-3 font-bold text-right">Tidak Patuh</th>
                    <th className="py-2.5 px-3 font-bold text-right">Perlu Perbaikan</th>
                    <th className="py-2.5 px-3 font-bold text-right">Kepatuhan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#064B78]/8">
                  {unitSummary.map((r) => (
                    <tr key={r.unitId} className="glass-table-row">
                      <td className="py-2.5 px-3 font-bold text-[#064B78]">{r.unitName}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{r.totalAudits}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#F04452] font-bold">{r.totalFindings}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#D9820B] font-bold">{r.totalNeeds}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-extrabold text-[#16A36A]">{r.avgCompliance}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : selectedReport === 'category' ? (
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#064B78]/12 text-[#064B78]">
                    <th className="py-2.5 px-3 font-bold">Kategori Audit</th>
                    <th className="py-2.5 px-3 font-bold text-right">Audit</th>
                    <th className="py-2.5 px-3 font-bold text-right">Patuh</th>
                    <th className="py-2.5 px-3 font-bold text-right">Tidak Patuh</th>
                    <th className="py-2.5 px-3 font-bold text-right">Perlu Perbaikan</th>
                    <th className="py-2.5 px-3 font-bold text-right">Kepatuhan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#064B78]/8">
                  {categorySummary.map((c) => (
                    <tr key={c.categoryId} className="glass-table-row">
                      <td className="py-2.5 px-3 font-bold text-[#064B78]">{c.categoryName}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">{c.totalAudits}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#16A36A] font-bold">{c.patuh}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#F04452] font-bold">{c.tidakPatuh}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#D9820B] font-bold">{c.perluPerbaikan}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-extrabold text-[#064B78]">{c.rate}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#064B78]/12 text-[#064B78]">
                    <th className="py-2.5 px-3 font-bold">ID Audit</th>
                    <th className="py-2.5 px-3 font-bold">Tanggal</th>
                    <th className="py-2.5 px-3 font-bold">Unit</th>
                    <th className="py-2.5 px-3 font-bold">Kategori</th>
                    <th className="py-2.5 px-3 font-bold text-right">Kepatuhan</th>
                    <th className="py-2.5 px-3 font-bold">Tindak Lanjut</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#064B78]/8">
                  {scopedAudits.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-[#78909C]">
                        Belum ada data audit untuk ditampilkan pada pratinjau laporan ini.
                      </td>
                    </tr>
                  ) : (
                    scopedAudits.map((a) => (
                      <tr key={a.id} className="glass-table-row">
                        <td className="py-2.5 px-3 font-mono font-bold text-[#064B78]">{a.auditNumber}</td>
                        <td className="py-2.5 px-3 font-mono">{a.auditDate}</td>
                        <td className="py-2.5 px-3 font-bold">{a.unitName}</td>
                        <td className="py-2.5 px-3">{a.categoryName}</td>
                        <td className="py-2.5 px-3 text-right font-mono font-extrabold text-[#16A36A]">{a.complianceRate}%</td>
                        <td className="py-2.5 px-3">{a.followUpStatus}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}
          </div>
        </section>
      </div>
    );
  }

  // Rekapitulasi Audit Mode
  return (
    <div className="space-y-5">
      <section className="glass-header p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-[16px] bg-gradient-to-br from-[#064B78] to-[#159D98] text-white flex items-center justify-center shadow-md shrink-0">
            <FileBarChart2 className="w-5 h-5" />
          </div>
          <div>
            <p className="text-[11px] font-bold text-[#159D98]">RINGKASAN KINERJA UNIT &amp; KATEGORI</p>
            <h1 className="text-lg sm:text-xl font-extrabold text-[#064B78] font-display">
              Rekapitulasi Audit Supervisi PPI
            </h1>
            <p className="text-xs text-[#78909C] mt-0.5">
              Periode aktif: {periodLabel} · Target Kepatuhan {target}%
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            if (state) {
              exportRecapPdf(unitSummary, state.settings);
              void logDocumentActivity({
                document_category: 'Laporan Audit Supervisi',
                action_type: 'Ekspor PDF',
                document_title: `Rekapitulasi Audit Supervisi PPI (${periodLabel})`,
                document_metadata: `${unitSummary.length} unit aktif · Target ${target}% · Format PDF`,
                compliance_or_status: 'Terverifikasi',
              });
              notify('success', 'PDF Rekapitulasi berhasil diunduh.');
            }
          }}
          className="glass-btn-primary px-4 py-2.5 text-xs font-bold shrink-0"
        >
          <Download className="w-4 h-4" />
          Unduh PDF Rekap
        </button>
      </section>

      {/* Rekap per Kategori */}
      <section className="glass-card p-5">
        <h2 className="text-sm font-bold text-[#064B78] font-display mb-3">
          Rekapitulasi per Kategori Audit
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {categorySummary.map((c) => (
            <button
              key={c.categoryId}
              type="button"
              onClick={() => navigateWithFilter('data_audit', { categoryId: c.categoryId })}
              className="rounded-[18px] bg-white/75 hover:bg-white border border-white p-4 text-left transition-all hover:shadow-md"
            >
              <p className="text-xs font-bold text-[#064B78] truncate">{c.categoryName}</p>
              <p
                className={`text-2xl font-extrabold font-mono tabular-nums mt-2 ${
                  c.totalAudits === 0
                    ? 'text-[#94A3B8]'
                    : c.rate >= target
                    ? 'text-[#16A36A]'
                    : c.rate >= 70
                    ? 'text-[#D9820B]'
                    : 'text-[#F04452]'
                }`}
              >
                {c.rate}%
              </p>
              <p className="text-[11px] text-[#78909C] mt-1">
                {c.totalAudits} audit · {c.tidakPatuh} TP · {c.perluPerbaikan} PP
              </p>
            </button>
          ))}
        </div>
      </section>

      {/* Rekap per Unit */}
      <section className="glass-card overflow-hidden">
        <div className="px-5 py-4 border-b border-[#064B78]/10 flex items-center justify-between">
          <h2 className="text-sm font-bold text-[#064B78] font-display">
            Rekapitulasi Seluruh Unit ({unitSummary.length} Unit Aktif)
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#064B78]/10 bg-white/55 text-[#064B78]">
                <th className="px-4 py-3 font-bold">Unit Rumah Sakit</th>
                <th className="px-3 py-3 font-bold">Jenis Unit</th>
                <th className="px-3 py-3 font-bold text-right">Jml Audit</th>
                <th className="px-3 py-3 font-bold text-right">Tidak Patuh</th>
                <th className="px-3 py-3 font-bold text-right">Perlu Perbaikan</th>
                <th className="px-3 py-3 font-bold text-right">TL Selesai</th>
                <th className="px-4 py-3 font-bold text-right">Kepatuhan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#064B78]/8">
              {unitSummary.map((r) => (
                <tr
                  key={r.unitId}
                  onClick={() => navigateWithFilter('data_audit', { unitId: r.unitId })}
                  className="glass-table-row cursor-pointer"
                >
                  <td className="px-4 py-3 font-bold text-[#064B78]">{r.unitName}</td>
                  <td className="px-3 py-3 text-[#78909C]">{r.unitType}</td>
                  <td className="px-3 py-3 text-right font-mono tabular-nums">{r.totalAudits}</td>
                  <td className="px-3 py-3 text-right font-mono tabular-nums font-bold text-[#F04452]">
                    {r.totalFindings}
                  </td>
                  <td className="px-3 py-3 text-right font-mono tabular-nums font-bold text-[#D9820B]">
                    {r.totalNeeds}
                  </td>
                  <td className="px-3 py-3 text-right font-mono tabular-nums text-[#163B55]">
                    {r.resolvedFindings}/{r.totalAudits}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums font-extrabold">
                    <span
                      className={
                        r.totalAudits === 0
                          ? 'text-[#94A3B8]'
                          : r.avgCompliance >= target
                          ? 'text-[#16A36A]'
                          : r.avgCompliance >= 70
                          ? 'text-[#D9820B]'
                          : 'text-[#F04452]'
                      }
                    >
                      {r.totalAudits === 0 ? 'Belum diaudit' : `${r.avgCompliance}%`}
                    </span>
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
