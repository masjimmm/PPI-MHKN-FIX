import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  ClipboardList,
  Download,
  ExternalLink,
  Plus,
  Printer,
  X,
} from 'lucide-react';
import { usePpiStore } from '../../context/PpiStore';
import { canInputAudit, type AuditRecord } from '../../types/ppi';
import { MayapadaLogo } from '../MayapadaLogo';
import { exportExecutiveReportPdf } from '../../utils/ppiExport';

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

function countAuditFindings(a: AuditRecord): number {
  if (a.findingEntries && a.findingEntries.length > 0) {
    const sum = a.findingEntries.reduce((acc, e) => acc + e.findings.length, 0);
    if (sum > 0) return sum;
    return a.findingEntries.length;
  }
  if (a.findingsList && a.findingsList.length > 0) return a.findingsList.length;
  return a.totalFindings;
}

function countAuditRepairs(a: AuditRecord): number {
  if (a.findingEntries && a.findingEntries.length > 0) {
    return a.findingEntries.reduce((acc, e) => acc + e.repairNotes.length, 0);
  }
  if (a.repairNotesList && a.repairNotesList.length > 0) return a.repairNotesList.length;
  return a.totalNeedsImprovement ?? 0;
}

const CircularProgress: React.FC<{ percent: number; size?: number; stroke?: number }> = ({
  percent,
  size = 54,
  stroke = 5.5,
}) => {
  const clamped = Math.max(0, Math.min(100, percent));
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const offset = c - (clamped / 100) * c;
  return (
    <div className="relative inline-flex items-center justify-center shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="rgba(6, 75, 120, 0.12)"
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="url(#tlGrad)"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={offset}
        />
        <defs>
          <linearGradient id="tlGrad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#159D98" />
            <stop offset="100%" stopColor="#36C99B" />
          </linearGradient>
        </defs>
      </svg>
      <span className="absolute text-[11px] font-extrabold font-mono tabular-nums text-[#064B78]">
        {Math.round(clamped)}%
      </span>
    </div>
  );
};

export const PpiDashboardView: React.FC = () => {
  const {
    currentUser,
    state,
    filteredAudits,
    selectedYear,
    periodFilter,
    setActivePage,
    navigateWithFilter,
    setEditingAudit,
    notify,
  } = usePpiStore();

  const [selectedCategoryDrillId, setSelectedCategoryDrillId] = useState<string | null>(null);

  const units = state?.units ?? [];
  const categories = state?.categories ?? [];

  const activeUnits = useMemo(() => units.filter((u) => u.active), [units]);

  // 4 KPI Calculations (strictly from real stored audits)
  const kpi = useMemo(() => {
    const totalAudits = filteredAudits.length;
    const auditedUnitIds = new Set(filteredAudits.map((a) => a.unitId));
    const totalUnitsCount = activeUnits.length;
    const auditedUnitsCount = activeUnits.filter((u) => auditedUnitIds.has(u.id)).length;
    const unauditedUnitsCount = Math.max(0, totalUnitsCount - auditedUnitsCount);

    let totalFindings = 0;
    let totalRepairs = 0;
    let followUpResolved = 0;
    let followUpPending = 0;

    filteredAudits.forEach((a) => {
      totalFindings += countAuditFindings(a);
      totalRepairs += countAuditRepairs(a);
      if (a.followUpStatus === 'Selesai') followUpResolved += 1;
      else followUpPending += 1;
    });

    const followUpRate =
      totalAudits > 0 ? Math.round((followUpResolved / totalAudits) * 1000) / 10 : 0;

    return {
      totalAudits,
      totalUnitsCount,
      auditedUnitsCount,
      unauditedUnitsCount,
      totalFindings,
      totalRepairs,
      followUpResolved,
      followUpPending,
      followUpRate,
    };
  }, [activeUnits, filteredAudits]);

  // Category Chart Data
  const categoryChartData = useMemo(() => {
    return categories
      .filter((c) => c.active)
      .map((cat) => {
        const list = filteredAudits.filter((a) => {
          if (a.findingEntries && a.findingEntries.length > 0) {
            return a.findingEntries.some((e) => e.categoryId === cat.id) || a.categoryId === cat.id;
          }
          return a.categoryId === cat.id;
        });
        const temuan = list.reduce((s, a) => s + countAuditFindings(a), 0);
        const perbaikan = list.reduce((s, a) => s + countAuditRepairs(a), 0);
        return {
          categoryId: cat.id,
          name: cat.name,
          shortName: cat.name.length > 16 ? `${cat.name.slice(0, 15)}…` : cat.name,
          audits: list.length,
          temuan,
          perbaikan,
        };
      });
  }, [categories, filteredAudits]);

  // Category Drill-down: ALL units for selected category
  const selectedCategoryObj = useMemo(
    () => categories.find((c) => c.id === selectedCategoryDrillId) || null,
    [categories, selectedCategoryDrillId]
  );

  const unitsInSelectedCategory = useMemo(() => {
    if (!selectedCategoryDrillId) return [];
    return activeUnits.map((u) => {
      const list = filteredAudits.filter((a) => {
        if (a.unitId !== u.id) return false;
        if (a.findingEntries && a.findingEntries.length > 0) {
          return (
            a.findingEntries.some((e) => e.categoryId === selectedCategoryDrillId) ||
            a.categoryId === selectedCategoryDrillId
          );
        }
        return a.categoryId === selectedCategoryDrillId;
      });
      const temuan = list.reduce((s, a) => s + countAuditFindings(a), 0);
      const perbaikan = list.reduce((s, a) => s + countAuditRepairs(a), 0);
      return {
        unit: u,
        audits: list.length,
        temuan,
        perbaikan,
      };
    });
  }, [activeUnits, filteredAudits, selectedCategoryDrillId]);

  // Unit Chart Data (sorted by total audits descending, showing top 12)
  const unitChartData = useMemo(() => {
    return activeUnits
      .map((u) => {
        const list = filteredAudits.filter((a) => a.unitId === u.id);
        return {
          unitId: u.id,
          name: u.name,
          audits: list.length,
          temuan: list.reduce((s, a) => s + countAuditFindings(a), 0),
        };
      })
      .sort((a, b) => b.audits - a.audits || b.temuan - a.temuan)
      .slice(0, 12);
  }, [activeUnits, filteredAudits]);

  // Monthly Trend Data
  const monthlyTrend = useMemo(() => {
    const map = new Map<string, { audits: number; temuan: number; perbaikan: number }>();
    filteredAudits.forEach((a) => {
      const ym = (a.auditDate || '').slice(0, 7);
      if (!ym) return;
      const cur = map.get(ym) ?? { audits: 0, temuan: 0, perbaikan: 0 };
      cur.audits += 1;
      cur.temuan += countAuditFindings(a);
      cur.perbaikan += countAuditRepairs(a);
      map.set(ym, cur);
    });
    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([ym, v]) => {
        const mIdx = parseInt(ym.slice(5, 7), 10) - 1;
        return {
          month: `${MONTH_NAMES[mIdx] || ym.slice(5, 7)} ${ym.slice(2, 4)}`,
          audits: v.audits,
          temuan: v.temuan,
          perbaikan: v.perbaikan,
        };
      });
  }, [filteredAudits]);

  const periodSubtitle = useMemo(() => {
    const yr = selectedYear === 'ALL' ? 'Semua Tahun' : `Tahun ${selectedYear}`;
    const pMap: Record<string, string> = {
      all: 'Seluruh Periode',
      month: 'Bulan Ini',
      quarter: 'Triwulan Aktif',
      semester: 'Semester Aktif',
      year: 'Tahunan',
    };
    return `${yr} · ${pMap[periodFilter] || 'Seluruh Periode'}`;
  }, [periodFilter, selectedYear]);

  return (
    <div className="space-y-5">
      {/* =========================================
          GLASS DASHBOARD HEADER (rounded-[26px])
          ========================================= */}
      <section className="glass-header p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex flex-col sm:flex-row sm:items-center gap-4 min-w-0">
            <MayapadaLogo variant="header" customLogoUrl={state?.settings.logoDataUrl} className="self-start shrink-0" />
            <div className="min-w-0">
              <p className="text-[11px] font-extrabold tracking-wider text-[#159D98]">
                {(state?.settings.hospitalName || 'Mayapada Hospital Kuningan').toUpperCase()}
              </p>
              <h1 className="text-lg sm:text-2xl font-extrabold text-[#064B78] font-display tracking-tight leading-tight mt-0.5">
                DASHBOARD AUDIT SUPERVISI PPI
              </h1>
              <p className="text-xs sm:text-[13px] text-[#78909C] mt-1">
                Sistem Monitoring &amp; Evaluasi Pencegahan dan Pengendalian Infeksi ·{' '}
                <span className="font-semibold text-[#163B55]">{periodSubtitle}</span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0 print-hide">
            {canInputAudit(currentUser?.role) && (
              <button
                type="button"
                onClick={() => {
                  setEditingAudit(null);
                  setActivePage('input_audit');
                }}
                className="glass-btn-primary px-4 py-2.5 text-xs font-bold"
              >
                <Plus className="w-4 h-4" />
                Input Audit Baru
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (state) {
                  exportExecutiveReportPdf('monthly', filteredAudits, state.settings, periodSubtitle);
                  notify('success', 'Laporan eksekutif PDF berhasil diunduh.');
                }
              }}
              className="glass-btn px-4 py-2.5 text-xs font-semibold text-[#064B78]"
            >
              <Download className="w-3.5 h-3.5 text-[#1687B8]" />
              Unduh Laporan
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="glass-btn px-4 py-2.5 text-xs font-semibold text-[#163B55]"
            >
              <Printer className="w-3.5 h-3.5 text-[#159D98]" />
              Cetak / Pratinjau
            </button>
          </div>
        </div>
      </section>

      {/* =========================================
          4 INTERACTIVE LIQUID GLASS KPI CARDS
          ========================================= */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        {/* 1. TOTAL AUDIT */}
        <button
          type="button"
          onClick={() => navigateWithFilter('data_audit', null)}
          className="glass-card glass-card-interactive p-4 text-left flex flex-col justify-between gap-3"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold tracking-wide text-[#78909C]">TOTAL AUDIT</span>
            <span className="w-8 h-8 rounded-[12px] bg-[#064B78]/10 text-[#064B78] flex items-center justify-center">
              <ClipboardList className="w-4 h-4" />
            </span>
          </div>
          <div>
            <p className="text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-[#064B78]">
              {kpi.totalAudits}
            </p>
            <p className="text-[11px] text-[#78909C] mt-1">Total audit periode aktif</p>
          </div>
        </button>

        {/* 2. TOTAL UNIT */}
        <button
          type="button"
          onClick={() => setActivePage('manajemen_unit')}
          className="glass-card glass-card-interactive p-4 text-left flex flex-col justify-between gap-3"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold tracking-wide text-[#78909C]">TOTAL UNIT</span>
            <span className="w-8 h-8 rounded-[12px] bg-[#1687B8]/12 text-[#1687B8] flex items-center justify-center">
              <Building2 className="w-4 h-4" />
            </span>
          </div>
          <div>
            <p className="text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-[#064B78]">
              {kpi.auditedUnitsCount}
              <span className="text-sm font-semibold text-[#78909C]">/{kpi.totalUnitsCount}</span>
            </p>
            <p className="text-[11px] text-[#78909C] mt-1">
              {kpi.unauditedUnitsCount} unit belum diaudit
            </p>
          </div>
        </button>

        {/* 3. TOTAL TEMUAN */}
        <button
          type="button"
          onClick={() => setActivePage('analisis_temuan')}
          className="glass-card glass-card-interactive p-4 text-left flex flex-col justify-between gap-3"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold tracking-wide text-[#78909C]">TOTAL TEMUAN</span>
            <span className="w-8 h-8 rounded-[12px] bg-[#F5A623]/15 text-[#D9820B] flex items-center justify-center">
              <AlertTriangle className="w-4 h-4" />
            </span>
          </div>
          <div>
            <p className="text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-[#D9820B]">
              {kpi.totalFindings}
            </p>
            <p className="text-[11px] text-[#78909C] mt-1">
              {kpi.totalRepairs} catatan perbaikan terdokumentasi
            </p>
          </div>
        </button>

        {/* 4. TINDAK LANJUT (with Circular Progress) */}
        <button
          type="button"
          onClick={() => setActivePage('evaluasi_tl')}
          className="glass-card glass-card-interactive p-4 text-left flex items-center justify-between gap-3"
        >
          <div className="flex flex-col justify-between h-full min-w-0">
            <span className="text-[11px] font-bold tracking-wide text-[#78909C]">TINDAK LANJUT</span>
            <div className="mt-2">
              <p className="text-xl font-extrabold font-mono tabular-nums text-[#064B78]">
                {kpi.followUpResolved}
                <span className="text-xs font-semibold text-[#78909C]"> selesai</span>
              </p>
              <p className="text-[11px] text-[#78909C] mt-0.5 truncate">
                {kpi.followUpPending} dalam proses
              </p>
            </div>
          </div>
          <CircularProgress percent={kpi.followUpRate} />
        </button>
      </section>

      {/* =========================================
          MAIN CHARTS GRID: KATEGORI (CLICKABLE) & UNIT
          ========================================= */}
      <section className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {/* Grafik Audit per Kategori */}
        <div className="glass-card p-5 flex flex-col">
          <div className="flex items-start justify-between gap-3 mb-4">
            <div>
              <h2 className="text-sm sm:text-base font-bold text-[#064B78] font-display">
                Audit Supervisi per Kategori PPI
              </h2>
              <p className="text-xs text-[#78909C] mt-0.5">
                Klik batang kategori untuk melihat daftar seluruh unit pada kategori tersebut
              </p>
            </div>
          </div>

          <div className="h-[270px] w-full">
            {categoryChartData.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-[#78909C]">
                Belum ada kategori audit aktif.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={categoryChartData} margin={{ top: 10, right: 12, left: -12, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(6,75,120,0.08)" vertical={false} />
                  <XAxis
                    dataKey="shortName"
                    tick={{ fill: '#163B55', fontSize: 11, fontWeight: 600 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fill: '#78909C', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      background: 'rgba(255,255,255,0.92)',
                      backdropFilter: 'blur(16px)',
                      border: '1px solid rgba(255,255,255,0.95)',
                      borderRadius: 14,
                      fontSize: 12,
                      color: '#163B55',
                    }}
                    formatter={(val, name) => [
                      `${val ?? 0}`,
                      name === 'audits' ? 'Jumlah Audit' : 'Total Temuan',
                    ]}
                  />
                  <Bar
                    dataKey="audits"
                    radius={[10, 10, 4, 4]}
                    maxBarSize={44}
                    cursor="pointer"
                    onClick={(data) => {
                      const catId = (data as unknown as { categoryId?: string })?.categoryId;
                      if (catId) {
                        setSelectedCategoryDrillId((prev) => (prev === catId ? null : catId));
                      }
                    }}
                  >
                    {categoryChartData.map((entry) => {
                      const isSelected = selectedCategoryDrillId === entry.categoryId;
                      const fill = entry.audits === 0 ? '#CBD5E1' : '#159D98';
                      return (
                        <Cell
                          key={entry.categoryId}
                          fill={fill}
                          fillOpacity={selectedCategoryDrillId && !isSelected ? 0.45 : 0.92}
                          stroke={isSelected ? '#064B78' : 'none'}
                          strokeWidth={isSelected ? 2 : 0}
                        />
                      );
                    })}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>

          {/* Quick clickable category chips for effortless drill-down */}
          <div className="mt-3 pt-3 border-t border-[#064B78]/10 flex flex-wrap gap-1.5">
            {categoryChartData.map((c) => {
              const active = selectedCategoryDrillId === c.categoryId;
              return (
                <button
                  key={c.categoryId}
                  type="button"
                  onClick={() =>
                    setSelectedCategoryDrillId((prev) => (prev === c.categoryId ? null : c.categoryId))
                  }
                  className={`px-3 py-1.5 rounded-full text-[11px] font-semibold transition-all ${
                    active
                      ? 'bg-[#064B78] text-white shadow-sm'
                      : 'bg-white/70 hover:bg-white text-[#163B55] border border-white'
                  }`}
                >
                  {c.name} · <span className="font-mono tabular-nums">{c.audits} audit</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Grafik Audit per Unit */}
        <div className="glass-card p-5 flex flex-col">
          <div className="flex items-start justify-between gap-3 mb-4">
            <div>
              <h2 className="text-sm sm:text-base font-bold text-[#064B78] font-display">
                Audit per Unit Rumah Sakit
              </h2>
              <p className="text-xs text-[#78909C] mt-0.5">
                Klik batang unit untuk membuka seluruh riwayat audit unit terkait
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActivePage('monitoring')}
              className="text-xs font-semibold text-[#1687B8] hover:text-[#064B78] inline-flex items-center gap-1 whitespace-nowrap"
            >
              Semua Unit
              <ExternalLink className="w-3 h-3" />
            </button>
          </div>

          <div className="h-[296px] w-full">
            {unitChartData.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-[#78909C]">
                Belum ada unit terdaftar.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={unitChartData}
                  layout="vertical"
                  margin={{ top: 4, right: 16, left: 10, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(6,75,120,0.08)" horizontal={false} />
                  <XAxis
                    type="number"
                    allowDecimals={false}
                    tick={{ fill: '#78909C', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={116}
                    tick={{ fill: '#163B55', fontSize: 11, fontWeight: 600 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      background: 'rgba(255,255,255,0.92)',
                      backdropFilter: 'blur(16px)',
                      border: '1px solid rgba(255,255,255,0.95)',
                      borderRadius: 14,
                      fontSize: 12,
                    }}
                    formatter={(val, _name, props) => [
                      `${val ?? 0} audit (${(props?.payload as { temuan?: number } | undefined)?.temuan ?? 0} temuan)`,
                      'Supervisi',
                    ]}
                  />
                  <Bar
                    dataKey="audits"
                    radius={[0, 8, 8, 0]}
                    barSize={16}
                    cursor="pointer"
                    onClick={(data) => {
                      const uid = (data as unknown as { unitId?: string })?.unitId;
                      if (uid) navigateWithFilter('data_audit', { unitId: uid });
                    }}
                  >
                    {unitChartData.map((u) => (
                      <Cell key={u.unitId} fill={u.audits === 0 ? '#CBD5E1' : '#1687B8'} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </section>

      {/* =========================================
          DRILL-DOWN PANEL: SEMUA UNIT PADA KATEGORI TERPILIH
          ========================================= */}
      {selectedCategoryObj && (
        <section className="glass-strong rounded-[22px] p-5 border border-white">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <p className="text-[11px] font-bold text-[#159D98]">DRILL-DOWN KATEGORI AUDIT</p>
              <h3 className="text-base font-extrabold text-[#064B78] font-display">
                Daftar Seluruh Unit — {selectedCategoryObj.name}
              </h3>
              <p className="text-xs text-[#78909C] mt-0.5">
                Menampilkan seluruh {unitsInSelectedCategory.length} unit aktif pada kategori ini. Klik unit untuk membuka data auditnya.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  navigateWithFilter('data_audit', { categoryId: selectedCategoryObj.id })
                }
                className="glass-btn-primary px-3.5 py-2 text-xs font-bold"
              >
                Lihat Semua Audit Kategori Ini
              </button>
              <button
                type="button"
                onClick={() => setSelectedCategoryDrillId(null)}
                className="w-8 h-8 rounded-full bg-white/80 text-[#163B55] flex items-center justify-center border border-white"
                aria-label="Tutup panel kategori"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5">
            {unitsInSelectedCategory.map((row) => (
              <button
                key={row.unit.id}
                type="button"
                onClick={() =>
                  navigateWithFilter('data_audit', {
                    unitId: row.unit.id,
                    categoryId: selectedCategoryObj.id,
                  })
                }
                className="rounded-[16px] bg-white/75 hover:bg-white border border-white/95 p-3 text-left transition-all hover:shadow-md flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <p className="text-xs font-bold text-[#064B78] truncate">{row.unit.name}</p>
                  <p className="text-[11px] text-[#78909C] mt-0.5">
                    {row.audits} audit · {row.temuan} temuan
                  </p>
                </div>
                <span className="font-mono tabular-nums text-xs font-extrabold shrink-0 text-[#159D98]">
                  {row.audits}×
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* =========================================
          BOTTOM ROW: MONTHLY TREND & RECENT AUDITS
          ========================================= */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* Tren Audit & Temuan Bulanan */}
        <div className="glass-card p-5 xl:col-span-7">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-sm sm:text-base font-bold text-[#064B78] font-display">
                Tren Audit &amp; Temuan Bulanan
              </h2>
              <p className="text-xs text-[#78909C]">
                Jumlah audit supervisi, total temuan lapangan, dan catatan perbaikan per bulan
              </p>
            </div>
          </div>

          <div className="h-[240px] w-full">
            {monthlyTrend.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center gap-2 text-xs text-[#78909C]">
                <p>Belum ada data audit untuk membentuk grafik tren bulanan.</p>
                {canInputAudit(currentUser?.role) && (
                  <button
                    type="button"
                    onClick={() => setActivePage('input_audit')}
                    className="glass-btn-primary px-4 py-2 text-xs font-bold mt-1"
                  >
                    Catat Audit Pertama
                  </button>
                )}
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={monthlyTrend} margin={{ top: 10, right: 16, left: -12, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(6,75,120,0.08)" />
                  <XAxis dataKey="month" tick={{ fill: '#163B55', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fill: '#78909C', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      background: 'rgba(255,255,255,0.94)',
                      borderRadius: 14,
                      border: '1px solid #fff',
                      fontSize: 12,
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Line
                    type="monotone"
                    dataKey="audits"
                    name="Jumlah Audit"
                    stroke="#064B78"
                    strokeWidth={2.6}
                    dot={{ r: 4, fill: '#064B78' }}
                  />
                  <Line
                    type="monotone"
                    dataKey="temuan"
                    name="Total Temuan"
                    stroke="#F5A623"
                    strokeWidth={2.2}
                    dot={{ r: 3.5, fill: '#F5A623' }}
                  />
                  <Line
                    type="monotone"
                    dataKey="perbaikan"
                    name="Catatan Perbaikan"
                    stroke="#159D98"
                    strokeWidth={2}
                    dot={{ r: 3.5, fill: '#159D98' }}
                  />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Audit Terbaru */}
        <div className="glass-card p-5 xl:col-span-5 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div>
              <h2 className="text-sm sm:text-base font-bold text-[#064B78] font-display">
                Audit Supervisi Terbaru
              </h2>
              <p className="text-xs text-[#78909C]">5 pencatatan terakhir pada periode aktif</p>
            </div>
            <button
              type="button"
              onClick={() => navigateWithFilter('data_audit', null)}
              className="text-xs font-semibold text-[#1687B8] hover:text-[#064B78]"
            >
              Semua Data
            </button>
          </div>

          {filteredAudits.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-8 text-center">
              <CheckCircle2 className="w-8 h-8 text-[#159D98]/50 mb-2" />
              <p className="text-xs font-semibold text-[#163B55]">Belum ada rekaman audit</p>
              <p className="text-[11px] text-[#78909C] mt-0.5">
                Gunakan menu Input Audit Supervisi untuk mulai mencatat hasil supervisi unit.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {filteredAudits.slice(0, 5).map((a) => {
                const findingCount = countAuditFindings(a);
                return (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => navigateWithFilter('data_audit', { search: a.auditNumber })}
                    className="w-full text-left rounded-[16px] bg-white/68 hover:bg-white border border-white/90 px-3.5 py-2.5 flex items-center justify-between gap-3 transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#064B78] truncate">
                        {a.unitName} · {a.categoryName}
                      </p>
                      <p className="text-[11px] text-[#78909C] truncate mt-0.5">
                        <span className="font-mono">{a.auditNumber}</span> · {a.auditDate} · {a.auditorName}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-xs font-extrabold font-mono tabular-nums text-[#064B78]">
                        {findingCount} temuan
                      </p>
                      <p className="text-[10.5px] text-[#159D98] font-semibold">{a.followUpStatus}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
