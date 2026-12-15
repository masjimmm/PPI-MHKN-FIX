import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpDown,
  Edit3,
  Eye,
  FileSpreadsheet,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { usePpiStore } from '../../context/PpiStore';
import { canInputAudit, isAdminRole, type AuditRecord } from '../../types/ppi';
import { AuditDetailModal } from './AuditDetailModal';
import { exportAuditsExcel } from '../../utils/ppiExport';

const PAGE_SIZE = 10;

export const PpiDataAuditView: React.FC = () => {
  const {
    currentUser,
    state,
    filteredAudits,
    navFilterPreset,
    clearNavFilterPreset,
    setEditingAudit,
    setActivePage,
    refreshState,
    notify,
    apiFetch,
  } = usePpiStore();

  const [search, setSearch] = useState('');
  const [unitFilter, setUnitFilter] = useState('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [followUpFilter, setFollowUpFilter] = useState('ALL');
  const [onlyNeedsImprovement, setOnlyNeedsImprovement] = useState(false);
  const [sortBy, setSortBy] = useState<'date' | 'compliance' | 'unit'>('date');
  const [sortAsc, setSortAsc] = useState(false);
  const [page, setPage] = useState(1);
  const [selectedAudit, setSelectedAudit] = useState<AuditRecord | null>(null);

  useEffect(() => {
    if (!navFilterPreset) return;
    if (navFilterPreset.unitId) setUnitFilter(navFilterPreset.unitId);
    if (navFilterPreset.categoryId) setCategoryFilter(navFilterPreset.categoryId);
    if (navFilterPreset.search) setSearch(navFilterPreset.search);
    if (navFilterPreset.onlyNeedsImprovement) setOnlyNeedsImprovement(true);
    if (navFilterPreset.followUpStatus && navFilterPreset.followUpStatus !== 'ALL') {
      setFollowUpFilter(navFilterPreset.followUpStatus);
    }
    setPage(1);
    clearNavFilterPreset();
  }, [clearNavFilterPreset, navFilterPreset]);

  const target = state?.settings.complianceTarget ?? 85;

  const displayed = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = filteredAudits.filter((a) => {
      if (unitFilter !== 'ALL' && a.unitId !== unitFilter) return false;
      if (categoryFilter !== 'ALL' && a.categoryId !== categoryFilter) return false;
      if (statusFilter !== 'ALL' && a.status !== statusFilter) return false;
      if (followUpFilter === 'OPEN' && a.followUpStatus === 'Selesai') return false;
      if (followUpFilter !== 'ALL' && followUpFilter !== 'OPEN' && a.followUpStatus !== followUpFilter) {
        return false;
      }
      if (onlyNeedsImprovement && (a.totalNeedsImprovement ?? 0) === 0) return false;
      if (q) {
        const hay = `${a.auditNumber} ${a.unitName} ${a.categoryName} ${a.auditorName} ${a.auditedStaffName} ${a.findingsSummary}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      let diff = 0;
      if (sortBy === 'date') diff = a.auditDate.localeCompare(b.auditDate);
      else if (sortBy === 'compliance') diff = a.complianceRate - b.complianceRate;
      else diff = a.unitName.localeCompare(b.unitName);
      return sortAsc ? diff : -diff;
    });
  }, [
    categoryFilter,
    filteredAudits,
    followUpFilter,
    onlyNeedsImprovement,
    search,
    sortAsc,
    sortBy,
    statusFilter,
    unitFilter,
  ]);

  const totalPages = Math.max(1, Math.ceil(displayed.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginated = displayed.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const handleSort = (col: 'date' | 'compliance' | 'unit') => {
    if (sortBy === col) setSortAsc((v) => !v);
    else {
      setSortBy(col);
      setSortAsc(false);
    }
  };

  const handleDelete = async (audit: AuditRecord) => {
    const res = await apiFetch(`/api/audits/${audit.id}`, { method: 'DELETE' });
    if (res.ok) {
      notify('success', `Audit ${audit.auditNumber} berhasil dihapus.`);
      await refreshState();
    } else {
      notify('error', res.error || 'Gagal menghapus audit.');
    }
  };

  const hasActiveFilter =
    search ||
    unitFilter !== 'ALL' ||
    categoryFilter !== 'ALL' ||
    statusFilter !== 'ALL' ||
    followUpFilter !== 'ALL' ||
    onlyNeedsImprovement;

  return (
    <div className="space-y-4">
      {/* Header */}
      <section className="glass-header p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold text-[#159D98]">BASIS DATA SUPERVISI PPI</p>
          <h1 className="text-lg sm:text-xl font-extrabold text-[#064B78] font-display">
            Data Audit Supervisi
          </h1>
          <p className="text-xs text-[#78909C] mt-0.5">
            Menampilkan <span className="font-mono font-bold text-[#064B78]">{displayed.length}</span> rekaman audit · Klik baris untuk detail lengkap &amp; tanda tangan digital.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              exportAuditsExcel(displayed);
              notify('success', 'Data audit terfilter berhasil diekspor ke Excel.');
            }}
            className="glass-btn px-3.5 py-2 text-xs font-semibold"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-[#16A36A]" />
            Ekspor Excel
          </button>
          {canInputAudit(currentUser?.role) && (
            <button
              type="button"
              onClick={() => {
                setEditingAudit(null);
                setActivePage('input_audit');
              }}
              className="glass-btn-primary px-4 py-2 text-xs font-bold"
            >
              <Plus className="w-3.5 h-3.5" />
              Audit Baru
            </button>
          )}
        </div>
      </section>

      {/* Filter Bar */}
      <section className="glass-card p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
          <div className="relative lg:col-span-2">
            <Search className="w-3.5 h-3.5 text-[#78909C] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Cari ID audit, unit, auditor, temuan..."
              className="glass-input w-full pl-9 pr-3 py-2 text-xs"
            />
          </div>

          <select
            value={unitFilter}
            onChange={(e) => {
              setUnitFilter(e.target.value);
              setPage(1);
            }}
            className="glass-input px-3 py-2 text-xs font-semibold"
          >
            <option value="ALL">Semua Unit</option>
            {(state?.units ?? []).map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </select>

          <select
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value);
              setPage(1);
            }}
            className="glass-input px-3 py-2 text-xs font-semibold"
          >
            <option value="ALL">Semua Kategori</option>
            {(state?.categories ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            value={followUpFilter}
            onChange={(e) => {
              setFollowUpFilter(e.target.value);
              setPage(1);
            }}
            className="glass-input px-3 py-2 text-xs font-semibold"
          >
            <option value="ALL">Semua Tindak Lanjut</option>
            <option value="Belum Ditindaklanjuti">Belum Ditindaklanjuti</option>
            <option value="Dalam Proses">Dalam Proses</option>
            <option value="Menunggu Verifikasi">Menunggu Verifikasi</option>
            <option value="Selesai">Selesai</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="glass-input px-3 py-2 text-xs font-semibold"
          >
            <option value="ALL">Semua Status</option>
            <option value="Terkirim">Terkirim</option>
            <option value="Draft">Draft</option>
          </select>
        </div>

        {hasActiveFilter && (
          <div className="mt-2.5 flex items-center justify-between text-xs">
            <span className="text-[#78909C]">
              Filter aktif{onlyNeedsImprovement ? ' · Khusus item Perlu Perbaikan' : ''}
            </span>
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setUnitFilter('ALL');
                setCategoryFilter('ALL');
                setStatusFilter('ALL');
                setFollowUpFilter('ALL');
                setOnlyNeedsImprovement(false);
                setPage(1);
              }}
              className="text-xs font-bold text-[#F04452] inline-flex items-center gap-1"
            >
              <X className="w-3.5 h-3.5" />
              Reset Filter
            </button>
          </div>
        )}
      </section>

      {/* Glass Table */}
      <section className="glass-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#064B78]/10 bg-white/55 text-[#064B78]">
                <th className="px-3.5 py-3 font-bold whitespace-nowrap">ID Audit</th>
                <th className="px-3 py-3 font-bold whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => handleSort('date')}
                    className="inline-flex items-center gap-1 hover:text-[#159D98]"
                  >
                    Tanggal <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="px-3 py-3 font-bold whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => handleSort('unit')}
                    className="inline-flex items-center gap-1 hover:text-[#159D98]"
                  >
                    Unit <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="px-3 py-3 font-bold whitespace-nowrap">Kategori</th>
                <th className="px-3 py-3 font-bold whitespace-nowrap">Auditor</th>
                <th className="px-2.5 py-3 font-bold text-right whitespace-nowrap">Item</th>
                <th className="px-2.5 py-3 font-bold text-right whitespace-nowrap">Patuh</th>
                <th className="px-2.5 py-3 font-bold text-right whitespace-nowrap">Tidak Patuh</th>
                <th className="px-2.5 py-3 font-bold text-right whitespace-nowrap">Perbaikan</th>
                <th className="px-3 py-3 font-bold text-right whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => handleSort('compliance')}
                    className="inline-flex items-center gap-1 hover:text-[#159D98]"
                  >
                    Kepatuhan <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="px-3 py-3 font-bold whitespace-nowrap">Status</th>
                <th className="px-3 py-3 font-bold text-right whitespace-nowrap">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#064B78]/8">
              {paginated.length === 0 ? (
                <tr>
                  <td colSpan={12} className="px-4 py-12 text-center text-[#78909C]">
                    Belum ada data audit yang cocok dengan filter saat ini.
                  </td>
                </tr>
              ) : (
                paginated.map((a) => {
                  const canEdit =
                    isAdminRole(currentUser?.role) ||
                    (currentUser?.role === 'auditor' && a.auditorId === currentUser.id);
                  const canDelete =
                    isAdminRole(currentUser?.role) ||
                    (currentUser?.role === 'auditor' && a.auditorId === currentUser.id && a.status === 'Draft');
                  return (
                    <tr
                      key={a.id}
                      onClick={() => setSelectedAudit(a)}
                      className="glass-table-row cursor-pointer"
                    >
                      <td className="px-3.5 py-3 font-mono font-bold text-[#064B78] whitespace-nowrap">
                        {a.auditNumber}
                      </td>
                      <td className="px-3 py-3 font-mono tabular-nums text-[#163B55] whitespace-nowrap">
                        {a.auditDate}
                      </td>
                      <td className="px-3 py-3 font-bold text-[#163B55] whitespace-nowrap">{a.unitName}</td>
                      <td className="px-3 py-3 text-[#163B55] whitespace-nowrap">{a.categoryName}</td>
                      <td className="px-3 py-3 text-[#78909C] whitespace-nowrap">{a.auditorName}</td>
                      <td className="px-2.5 py-3 text-right font-mono tabular-nums">{a.totalApplicable}</td>
                      <td className="px-2.5 py-3 text-right font-mono tabular-nums font-bold text-[#16A36A]">
                        {a.totalCompliant}
                      </td>
                      <td className="px-2.5 py-3 text-right font-mono tabular-nums font-bold text-[#F04452]">
                        {a.totalFindings}
                      </td>
                      <td className="px-2.5 py-3 text-right font-mono tabular-nums font-bold text-[#D9820B]">
                        {a.totalNeedsImprovement ?? 0}
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums font-extrabold whitespace-nowrap">
                        <span
                          className={
                            a.complianceRate >= target
                              ? 'text-[#16A36A]'
                              : a.complianceRate >= 70
                              ? 'text-[#D9820B]'
                              : 'text-[#F04452]'
                          }
                        >
                          {a.complianceRate}%
                        </span>
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        <span className="font-semibold text-[#163B55]">{a.status}</span>
                        <span className="text-[#78909C]"> · {a.followUpStatus}</span>
                      </td>
                      <td
                        className="px-3 py-3 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setSelectedAudit(a)}
                            className="p-1.5 rounded-lg hover:bg-white text-[#1687B8]"
                            title="Detail Audit"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingAudit(a);
                                setActivePage('input_audit');
                              }}
                              className="p-1.5 rounded-lg hover:bg-white text-[#064B78]"
                              title="Edit Audit"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => void handleDelete(a)}
                              className="p-1.5 rounded-lg hover:bg-white text-[#F04452]"
                              title="Hapus Audit"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="px-4 py-3 border-t border-[#064B78]/10 flex items-center justify-between text-xs">
            <span className="text-[#78909C] font-mono tabular-nums">
              Halaman {safePage} dari {totalPages}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="glass-btn px-3 py-1.5 text-xs font-semibold disabled:opacity-40"
              >
                Sebelumnya
              </button>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="glass-btn px-3 py-1.5 text-xs font-semibold disabled:opacity-40"
              >
                Berikutnya
              </button>
            </div>
          </div>
        )}
      </section>

      <AuditDetailModal audit={selectedAudit} onClose={() => setSelectedAudit(null)} />
    </div>
  );
};
