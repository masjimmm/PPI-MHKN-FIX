import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BookOpen,
  Building2,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Database,
  Download,
  FileBarChart2,
  FileSpreadsheet,
  FileText,
  KeyRound,
  LayoutDashboard,
  LayoutGrid,
  ListChecks,
  LogOut,
  RefreshCw,
  Search,
  Settings,
  Shield,
  ShieldCheck,
  TrendingUp,
  UserCircle2,
  X,
} from 'lucide-react';
import { isValidGasExecUrl, usePpiStore } from '../../context/PpiStore';
import {
  canInputAudit,
  getRoleLabel,
  isAdminRole,
  type NavPage,
  type PeriodFilterMode,
} from '../../types/ppi';
import { MayapadaLogo } from '../MayapadaLogo';
import { GlassModal } from './GlassModal';
import { exportAuditsExcel, exportAuditsTablePdf } from '../../utils/ppiExport';

interface MenuItemConfig {
  id: NavPage;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  visible: (role: string) => boolean;
}

const MENU_ITEMS: MenuItemConfig[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, visible: () => true },
  {
    id: 'input_audit',
    label: 'Input Audit Supervisi',
    icon: ClipboardCheck,
    visible: (r) => canInputAudit(r as never),
  },
  { id: 'data_audit', label: 'Data Audit', icon: Database, visible: () => true },
  { id: 'rekapitulasi', label: 'Rekapitulasi Audit', icon: FileBarChart2, visible: () => true },
  { id: 'monitoring', label: 'Monitoring Kepatuhan', icon: TrendingUp, visible: () => true },
  { id: 'analisis_temuan', label: 'Analisis Temuan', icon: AlertTriangle, visible: () => true },
  { id: 'evaluasi_tl', label: 'Evaluasi & Tindak Lanjut', icon: ListChecks, visible: () => true },
  { id: 'manajemen_unit', label: 'Manajemen Unit', icon: Building2, visible: () => true },
  { id: 'laporan', label: 'Laporan', icon: FileText, visible: () => true },
  {
    id: 'monitor_dokumen',
    label: 'Monitor & Dokumen PPI',
    icon: ShieldCheck,
    visible: (r) => isAdminRole(r as never),
  },
  {
    id: 'pengaturan',
    label: 'Admin & Pengaturan',
    icon: Settings,
    visible: (r) => isAdminRole(r as never),
  },
  { id: 'panduan', label: 'Panduan', icon: BookOpen, visible: () => true },
];

export const PpiLayoutShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    currentUser,
    state,
    filteredAudits,
    availableYears,
    selectedYear,
    periodFilter,
    activePage,
    syncingGas,
    activeGasUrl,
    smartSearchOpen,
    toasts,
    setSelectedYear,
    setPeriodFilter,
    setActivePage,
    navigateWithFilter,
    setEditingAudit,
    setSmartSearchOpen,
    updateCurrentUser,
    dismissToast,
    notify,
    triggerQuickSync,
    logDocumentActivity,
    logout,
    apiFetch,
  } = usePpiStore();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [smartQuery, setSmartQuery] = useState('');

  // Self-service credentials form
  const [currentPassword, setCurrentPassword] = useState('');
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [savingCreds, setSavingCreds] = useState(false);

  const visibleMenu = useMemo(
    () => MENU_ITEMS.filter((m) => m.visible(currentUser?.role || 'viewer')),
    [currentUser?.role]
  );

  // Mobile bottom tab bar primary 4 tabs (+ 5th "Menu" sheet for all remaining sidebar items)
  const mobilePrimaryTabs = useMemo<
    Array<{ id: NavPage; shortLabel: string; icon: React.ComponentType<{ className?: string }> }>
  >(() => {
    const canInput = canInputAudit(currentUser?.role);
    return [
      { id: 'dashboard', shortLabel: 'Beranda', icon: LayoutDashboard },
      canInput
        ? { id: 'input_audit', shortLabel: 'Input', icon: ClipboardCheck }
        : { id: 'rekapitulasi', shortLabel: 'Rekap', icon: FileBarChart2 },
      { id: 'data_audit', shortLabel: 'Data', icon: Database },
      { id: 'evaluasi_tl', shortLabel: 'Tindak', icon: ListChecks },
    ];
  }, [currentUser?.role]);

  const isSecondaryMobilePageActive = useMemo(
    () => !mobilePrimaryTabs.some((t) => t.id === activePage),
    [activePage, mobilePrimaryTabs]
  );

  const activeMenuLabel = useMemo(
    () => MENU_ITEMS.find((m) => m.id === activePage)?.label || 'Dashboard',
    [activePage]
  );

  const handleSelectNav = (page: NavPage) => {
    if (page === 'input_audit') setEditingAudit(null);
    setActivePage(page);
    setMobileMenuOpen(false);
  };

  const handleSaveCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingCreds(true);
    const res = await apiFetch<{ ok: true; user: NonNullable<typeof currentUser> }>(
      '/api/auth/change-credentials',
      {
        method: 'POST',
        body: JSON.stringify({
          currentPassword,
          newUsername: newUsername.trim() || undefined,
          newPassword: newPassword || undefined,
        }),
      }
    );
    setSavingCreds(false);
    if (res.ok && res.data?.user) {
      updateCurrentUser(res.data.user);
      notify('success', 'Kredensial akun berhasil diperbarui.');
      setCurrentPassword('');
      setNewUsername('');
      setNewPassword('');
      setProfileModalOpen(false);
    } else {
      notify('error', res.error || 'Gagal memperbarui akun.');
    }
  };

  const smartResults = useMemo(() => {
    const q = smartQuery.trim().toLowerCase();
    if (!q || !state) return { audits: [], units: [], categories: [] };
    return {
      audits: state.audits
        .filter(
          (a) =>
            a.auditNumber.toLowerCase().includes(q) ||
            a.unitName.toLowerCase().includes(q) ||
            a.categoryName.toLowerCase().includes(q) ||
            a.auditorName.toLowerCase().includes(q) ||
            a.findingsSummary.toLowerCase().includes(q)
        )
        .slice(0, 6),
      units: state.units.filter((u) => u.name.toLowerCase().includes(q) || u.code.toLowerCase().includes(q)).slice(0, 5),
      categories: state.categories
        .filter((c) => c.name.toLowerCase().includes(q) || c.description.toLowerCase().includes(q))
        .slice(0, 4),
    };
  }, [smartQuery, state]);

  const syncStatus = state?.settings.lastGasSyncStatus || 'idle';
  const hasActiveGasUrl = isValidGasExecUrl(activeGasUrl);
  const navSyncState: 'idle' | 'syncing' | 'connected' | 'error' = syncingGas
    ? 'syncing'
    : syncStatus === 'error'
    ? 'error'
    : hasActiveGasUrl && syncStatus === 'success'
    ? 'connected'
    : 'idle';

  const navSyncTitle =
    navSyncState === 'syncing'
      ? 'SYNC — Sedang menyinkronkan ke Google Sheets...'
      : navSyncState === 'connected'
      ? 'SYNC — Terhubung & sinkron dengan Google Sheets'
      : navSyncState === 'error'
      ? 'SYNC — Sinkronisasi gagal (klik untuk coba lagi)'
      : 'SYNC — Belum terhubung ke Google Sheets';

  const renderSidebarInner = (isMobile = false) => (
    <div className="flex flex-col h-full">
      {/* Top logo & collapse toggle */}
      <div className="flex items-center justify-between gap-2 px-3.5 pt-4 pb-3 border-b border-[#064B78]/10">
        {!collapsed || isMobile ? (
          <MayapadaLogo variant="sidebar" customLogoUrl={state?.settings.logoDataUrl} />
        ) : (
          <div className="mx-auto">
            <MayapadaLogo variant="mark" customLogoUrl={state?.settings.logoDataUrl} />
          </div>
        )}
        {!isMobile && (
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Perluas sidebar' : 'Ciutkan sidebar'}
            className="w-8 h-8 rounded-full bg-white/75 hover:bg-white border border-white text-[#064B78] flex items-center justify-center shadow-sm shrink-0 transition-transform active:scale-95"
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        )}
        {isMobile && (
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Tutup menu"
            className="w-8 h-8 rounded-full bg-white/80 text-[#064B78] flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Scrollable rounded glass navigation */}
      <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-1 no-scrollbar" aria-label="Navigasi Utama PPI">
        {visibleMenu.map((item) => {
          const Icon = item.icon;
          const active = activePage === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelectNav(item.id)}
              title={collapsed && !isMobile ? item.label : undefined}
              className={`glass-menu w-full flex items-center gap-3 px-3 py-2.5 text-[13px] font-semibold text-left ${
                active ? 'glass-menu-active' : 'glass-menu-idle'
              } ${collapsed && !isMobile ? 'justify-center px-2' : ''}`}
            >
              <Icon className={`w-[18px] h-[18px] shrink-0 ${active ? 'text-white' : 'text-[#1687B8]'}`} />
              {(!collapsed || isMobile) && <span className="truncate">{item.label}</span>}
            </button>
          );
        })}
      </nav>

      {/* Bottom User & Logout card */}
      <div className="p-3 border-t border-[#064B78]/10">
        {(!collapsed || isMobile) && currentUser ? (
          <div className="rounded-[18px] bg-white/65 border border-white/85 p-3 shadow-sm">
            <div className="flex items-center gap-2.5">
              {currentUser.avatarUrl ? (
                <img
                  src={currentUser.avatarUrl}
                  alt={currentUser.fullName}
                  referrerPolicy="no-referrer"
                  className="w-9 h-9 rounded-full object-cover border border-white shadow-sm shrink-0"
                />
              ) : (
                <div className="w-9 h-9 rounded-full bg-gradient-to-br from-[#064B78] to-[#159D98] text-white font-bold text-xs flex items-center justify-center shrink-0 shadow-sm">
                  {currentUser.fullName.slice(0, 2).toUpperCase()}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold text-[#064B78] truncate">{currentUser.fullName}</p>
                {currentUser.email && (
                  <p className="text-[10.5px] font-medium text-[#163B55]/80 truncate" title={currentUser.email}>
                    {currentUser.email}
                  </p>
                )}
                <p className="text-[10.5px] font-semibold text-[#159D98] truncate">
                  {getRoleLabel(currentUser.role)} · {currentUser.unit || 'Komite PPI'}
                </p>
              </div>
            </div>
            <div className="mt-2.5 flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setProfileModalOpen(true)}
                className="flex-1 py-1.5 px-2.5 rounded-full bg-white/85 hover:bg-white border border-[#064B78]/10 text-[11px] font-semibold text-[#163B55] inline-flex items-center justify-center gap-1 transition-colors"
              >
                <KeyRound className="w-3.5 h-3.5 text-[#1687B8]" />
                <span>Akun</span>
              </button>
              <button
                type="button"
                onClick={() => void logout()}
                className="flex-1 py-1.5 px-2.5 rounded-full bg-[#F04452]/10 hover:bg-[#F04452]/18 border border-[#F04452]/20 text-[11px] font-semibold text-[#C81E2B] inline-flex items-center justify-center gap-1 transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Logout</span>
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => void logout()}
            title="Logout"
            className="w-full py-2.5 rounded-[14px] bg-[#F04452]/10 hover:bg-[#F04452]/20 text-[#C81E2B] flex items-center justify-center"
          >
            <LogOut className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex gap-4 p-2.5 sm:p-4 max-w-[1680px] mx-auto">
      {/* Desktop Floating Glass Sidebar (lg and up only — mobile uses Bottom Tab Bar) */}
      <aside
        className={`hidden lg:flex flex-col shrink-0 glass-sidebar sticky top-4 h-[calc(100vh-2rem)] transition-[width] duration-200 print-hide ${
          collapsed ? 'w-[78px]' : 'w-[258px]'
        }`}
      >
        {renderSidebarInner(false)}
      </aside>

      {/* Mobile Bottom Sheet Menu (triggered from bottom tab bar "Menu") */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden bg-[#064B78]/40 backdrop-blur-sm flex items-end"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMobileMenuOpen(false);
          }}
        >
          <div className="w-full max-h-[84vh] rounded-t-[28px] mobile-bottom-sheet flex flex-col overflow-hidden">
            {/* Drag Handle & Sheet Header */}
            <div className="pt-2.5 pb-3 px-4 border-b border-[#064B78]/10">
              <div className="w-10 h-1.5 rounded-full bg-[#064B78]/20 mx-auto mb-3" />
              <div className="flex items-center justify-between gap-3">
                <MayapadaLogo variant="sidebar" customLogoUrl={state?.settings.logoDataUrl} />
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Tutup menu"
                  className="min-h-[44px] min-w-[44px] rounded-full bg-[#EAF5FA] text-[#064B78] flex items-center justify-center shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
              {/* Mobile Filter Tahun & Periode */}
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-[#78909C] mb-1">Tahun Audit</label>
                  <select
                    aria-label="Filter Tahun Audit Mobile"
                    value={selectedYear}
                    onChange={(e) => setSelectedYear(e.target.value)}
                    className="glass-input w-full min-h-[44px] px-3 text-sm font-semibold text-[#064B78]"
                  >
                    <option value="ALL">Semua Tahun</option>
                    {availableYears.map((yr) => (
                      <option key={yr} value={yr}>
                        Tahun {yr}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#78909C] mb-1">Periode</label>
                  <select
                    aria-label="Filter Periode Audit Mobile"
                    value={periodFilter}
                    onChange={(e) => setPeriodFilter(e.target.value as PeriodFilterMode)}
                    className="glass-input w-full min-h-[44px] px-3 text-sm font-semibold text-[#163B55]"
                  >
                    <option value="all">Semua Periode</option>
                    <option value="month">Bulan Ini</option>
                    <option value="quarter">Triwulan Aktif</option>
                    <option value="semester">Semester Aktif</option>
                  </select>
                </div>
              </div>

              {/* All Navigation Destinations Grid */}
              <div>
                <p className="text-[11px] font-bold text-[#78909C] mb-2">Semua Menu PPI</p>
                <div className="grid grid-cols-2 gap-2">
                  {visibleMenu.map((item) => {
                    const Icon = item.icon;
                    const active = activePage === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleSelectNav(item.id)}
                        className={`min-h-[52px] rounded-2xl px-3 py-2.5 flex items-center gap-2.5 text-left border transition-colors ${
                          active
                            ? 'bg-gradient-to-r from-[#064B78] to-[#159D98] text-white border-transparent shadow-sm'
                            : 'bg-[#F4FAFD] text-[#163B55] border-[#064B78]/10 active:bg-[#E2F2FA]'
                        }`}
                      >
                        <Icon
                          className={`w-[18px] h-[18px] shrink-0 ${active ? 'text-white' : 'text-[#1687B8]'}`}
                        />
                        <span className="text-xs font-bold leading-tight line-clamp-2">{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Quick Export Actions on Mobile */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    exportAuditsExcel(filteredAudits);
                    void logDocumentActivity({
                      document_category: 'Laporan Audit Supervisi',
                      action_type: 'Ekspor Excel',
                      document_title: `Ekspor Data Audit Supervisi PPI (${filteredAudits.length} rekaman)`,
                      document_metadata: `Tahun: ${selectedYear === 'ALL' ? 'Semua' : selectedYear} · Format XLSX`,
                      compliance_or_status: 'Terverifikasi',
                    });
                    notify('success', 'File Excel audit berhasil diekspor.');
                    setMobileMenuOpen(false);
                  }}
                  className="min-h-[44px] rounded-2xl bg-[#16A36A]/10 border border-[#16A36A]/25 text-[#127A50] text-xs font-bold inline-flex items-center justify-center gap-2"
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  <span>Ekspor Excel</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (state) {
                      exportAuditsTablePdf(filteredAudits, state.settings);
                      void logDocumentActivity({
                        document_category: 'Laporan Audit Supervisi',
                        action_type: 'Ekspor PDF',
                        document_title: `Laporan Tabel Audit Supervisi PPI (${filteredAudits.length} rekaman)`,
                        document_metadata: `Periode: ${state.settings.auditPeriodLabel} · Format PDF`,
                        compliance_or_status: 'Terverifikasi',
                      });
                      notify('success', 'Laporan PDF berhasil diunduh.');
                      setMobileMenuOpen(false);
                    }
                  }}
                  className="min-h-[44px] rounded-2xl bg-[#F04452]/10 border border-[#F04452]/25 text-[#C81E2B] text-xs font-bold inline-flex items-center justify-center gap-2"
                >
                  <Download className="w-4 h-4" />
                  <span>Ekspor PDF</span>
                </button>
              </div>

              {/* Mobile User Profile & Logout */}
              {currentUser && (
                <div className="rounded-2xl bg-[#F4FAFD] border border-[#064B78]/10 p-3.5 space-y-3">
                  <div className="flex items-center gap-3">
                    {currentUser.avatarUrl ? (
                      <img
                        src={currentUser.avatarUrl}
                        alt={currentUser.fullName}
                        referrerPolicy="no-referrer"
                        className="w-10 h-10 rounded-full object-cover border border-white shadow-sm shrink-0"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-full bg-gradient-to-br from-[#064B78] to-[#159D98] text-white font-bold text-xs flex items-center justify-center shrink-0">
                        {currentUser.fullName.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-[#064B78] truncate">{currentUser.fullName}</p>
                      <p className="text-xs font-semibold text-[#159D98] truncate">
                        {getRoleLabel(currentUser.role)} · {currentUser.unit || 'Komite PPI'}
                      </p>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setMobileMenuOpen(false);
                        setProfileModalOpen(true);
                      }}
                      className="min-h-[44px] rounded-xl bg-white border border-[#064B78]/12 text-xs font-bold text-[#163B55] inline-flex items-center justify-center gap-1.5"
                    >
                      <KeyRound className="w-4 h-4 text-[#1687B8]" />
                      <span>Profil Akun</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMobileMenuOpen(false);
                        void logout();
                      }}
                      className="min-h-[44px] rounded-xl bg-[#F04452]/12 border border-[#F04452]/25 text-xs font-bold text-[#C81E2B] inline-flex items-center justify-center gap-1.5"
                    >
                      <LogOut className="w-4 h-4" />
                      <span>Keluar</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Right Column: Floating Topbar + Main Content */}
      <div className="flex-1 min-w-0 flex flex-col gap-3 sm:gap-4">
        {/* Floating Glass Topbar (Compact 54px on Mobile, Full Toolbar on Desktop) */}
        <header className="glass-topbar px-3 sm:px-5 py-2 sm:py-2.5 flex items-center justify-between gap-2 sm:gap-3 sticky top-2 sm:top-4 z-30 print-hide">
          {/* Left: Brand Emblem (mobile) + Page Title */}
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="lg:hidden shrink-0">
              <MayapadaLogo variant="mark" customLogoUrl={state?.settings.logoDataUrl} />
            </div>
            <div className="flex items-center gap-1.5 text-sm sm:text-[13px] min-w-0">
              <span className="hidden lg:inline font-semibold text-[#78909C] whitespace-nowrap">
                MHK · PPI
              </span>
              <span className="hidden lg:inline text-[#78909C]/60">/</span>
              <span className="font-bold text-[#064B78] font-display truncate">{activeMenuLabel}</span>
            </div>
          </div>

          {/* Right: Controls (Compact on mobile; full toolbar on md+/lg+) */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Year Selector (hidden on tiny phones — accessible in Mobile Menu sheet) */}
            <select
              aria-label="Filter Tahun Audit"
              value={selectedYear}
              onChange={(e) => setSelectedYear(e.target.value)}
              className="hidden sm:block glass-input h-9 px-2.5 text-xs font-semibold text-[#064B78] rounded-full cursor-pointer"
            >
              <option value="ALL">Semua Tahun</option>
              {availableYears.map((yr) => (
                <option key={yr} value={yr}>
                  Tahun {yr}
                </option>
              ))}
            </select>

            {/* Period Selector */}
            <select
              aria-label="Filter Periode Audit"
              value={periodFilter}
              onChange={(e) => setPeriodFilter(e.target.value as PeriodFilterMode)}
              className="hidden md:block glass-input h-9 px-2.5 text-xs font-semibold text-[#163B55] rounded-full cursor-pointer"
            >
              <option value="all">Semua Periode</option>
              <option value="month">Bulan Ini</option>
              <option value="quarter">Triwulan Aktif</option>
              <option value="semester">Semester Aktif</option>
            </select>

            {/* Smart Search Button */}
            <button
              type="button"
              onClick={() => setSmartSearchOpen(true)}
              className="glass-btn min-h-[40px] min-w-[40px] sm:min-h-0 sm:min-w-0 sm:h-9 px-2.5 sm:px-3 text-xs font-semibold"
              title="Pencarian Cerdas"
              aria-label="Pencarian Cerdas"
            >
              <Search className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-[#1687B8]" />
              <span className="hidden xl:inline">Pencarian Cerdas</span>
            </button>

            {/* SYNC Button (always permanently rendered with fixed width & anti-flicker status dot) */}
            <button
              type="button"
              onClick={() => void triggerQuickSync()}
              disabled={syncingGas}
              className="glass-btn h-9 w-9 md:w-[92px] px-2 md:px-3 justify-center shrink-0 text-xs font-semibold"
              title={navSyncTitle}
              aria-label={navSyncTitle}
            >
              <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
                {(navSyncState === 'connected' || navSyncState === 'syncing') && (
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#16A36A] opacity-75" />
                )}
                <span
                  className={`relative inline-flex rounded-full h-2 w-2 ${
                    navSyncState === 'connected' || navSyncState === 'syncing'
                      ? 'bg-[#16A36A]'
                      : navSyncState === 'error'
                      ? 'bg-[#F04452]'
                      : 'bg-slate-400'
                  }`}
                />
              </span>
              <RefreshCw
                className={`w-3.5 h-3.5 shrink-0 ${
                  navSyncState === 'syncing'
                    ? 'animate-spin text-[#16A36A]'
                    : navSyncState === 'connected'
                    ? 'text-[#16A36A]'
                    : navSyncState === 'error'
                    ? 'text-[#F04452]'
                    : 'text-slate-500'
                }`}
              />
              <span className="hidden md:inline tracking-wide">SYNC</span>
            </button>

            {/* Admin & Sheets shortcut */}
            {isAdminRole(currentUser?.role) && (
              <button
                type="button"
                onClick={() => setActivePage('pengaturan')}
                className="hidden 2xl:inline-flex glass-btn h-9 px-3 text-xs font-semibold"
                title="Admin & Google Sheets"
              >
                <Shield className="w-3.5 h-3.5 text-[#064B78]" />
                <span>Admin & Sheets</span>
              </button>
            )}

            {/* Export Excel */}
            <button
              type="button"
              onClick={() => {
                exportAuditsExcel(filteredAudits);
                void logDocumentActivity({
                  document_category: 'Laporan Audit Supervisi',
                  action_type: 'Ekspor Excel',
                  document_title: `Ekspor Data Audit Supervisi PPI (${filteredAudits.length} rekaman)`,
                  document_metadata: `Tahun: ${selectedYear === 'ALL' ? 'Semua' : selectedYear} · Format XLSX`,
                  compliance_or_status: 'Terverifikasi',
                });
                notify('success', 'File Excel audit berhasil diekspor.');
              }}
              className="hidden md:inline-flex glass-btn h-9 px-3 text-xs font-semibold"
              title="Ekspor Excel"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-[#16A36A]" />
              <span className="hidden xl:inline">Excel</span>
            </button>

            {/* Export PDF */}
            <button
              type="button"
              onClick={() => {
                if (state) {
                  exportAuditsTablePdf(filteredAudits, state.settings);
                  void logDocumentActivity({
                    document_category: 'Laporan Audit Supervisi',
                    action_type: 'Ekspor PDF',
                    document_title: `Laporan Tabel Audit Supervisi PPI (${filteredAudits.length} rekaman)`,
                    document_metadata: `Periode: ${state.settings.auditPeriodLabel} · Format PDF`,
                    compliance_or_status: 'Terverifikasi',
                  });
                  notify('success', 'Laporan PDF berhasil diunduh.');
                }
              }}
              className="hidden md:inline-flex glass-btn h-9 px-3 text-xs font-semibold"
              title="Ekspor PDF"
            >
              <Download className="w-3.5 h-3.5 text-[#F04452]" />
              <span className="hidden xl:inline">PDF</span>
            </button>

            {/* User Profile trigger (shows Name & Email) */}
            <button
              type="button"
              onClick={() => setProfileModalOpen(true)}
              className="glass-btn h-9 px-2.5 sm:px-3 text-xs font-bold text-[#064B78]"
              title={
                currentUser
                  ? `${currentUser.fullName}${currentUser.email ? ` (${currentUser.email})` : ''}`
                  : 'Profil & Pengaturan Akun'
              }
            >
              {currentUser?.avatarUrl ? (
                <img
                  src={currentUser.avatarUrl}
                  alt={currentUser.fullName}
                  referrerPolicy="no-referrer"
                  className="w-5 h-5 rounded-full object-cover shrink-0"
                />
              ) : (
                <UserCircle2 className="w-4 h-4 text-[#159D98] shrink-0" />
              )}
              <span className="hidden sm:inline max-w-[140px] truncate">{currentUser?.fullName}</span>
            </button>

            {/* Quick Topbar Logout Button (Desktop only — mobile has Logout in Bottom Sheet Menu) */}
            <button
              type="button"
              onClick={() => void logout()}
              className="hidden lg:inline-flex glass-btn h-9 px-3 text-xs font-semibold text-[#C81E2B] hover:bg-[#F04452]/10"
              title="Keluar / Logout"
              aria-label="Logout"
            >
              <LogOut className="w-3.5 h-3.5 shrink-0" />
              <span>Logout</span>
            </button>
          </div>
        </header>

        {/* Main Viewport (extra bottom padding on mobile for Fixed Bottom Tab Bar) */}
        <main className="flex-1 min-w-0 pb-24 lg:pb-6">{children}</main>
      </div>

      {/* Dedicated Mobile Fixed Bottom Tab Bar (Sidebar relocated to bottom on mobile < lg) */}
      <nav
        aria-label="Navigasi Bawah HP"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 mobile-bottom-bar print-hide"
      >
        <div className="grid grid-cols-5 items-center max-w-lg mx-auto px-1 pt-1">
          {mobilePrimaryTabs.map((tab) => {
            const Icon = tab.icon;
            const active = activePage === tab.id;
            const isPrimaryInput = tab.id === 'input_audit';
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleSelectNav(tab.id)}
                className={`relative min-h-[52px] flex flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 transition-colors active:scale-95 ${
                  active ? 'text-[#064B78]' : 'text-[#64748B]'
                }`}
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 left-1/2 -translate-x-1/2 w-7 h-0.5 rounded-full bg-[#159D98]"
                  />
                )}
                <span
                  className={`flex items-center justify-center w-9 h-7 rounded-full transition-colors ${
                    active
                      ? 'bg-[#159D98]/15 text-[#064B78]'
                      : isPrimaryInput
                      ? 'bg-[#064B78]/8 text-[#064B78]'
                      : 'text-[#64748B]'
                  }`}
                >
                  <Icon className="w-[20px] h-[20px]" />
                </span>
                <span
                  className={`text-[10.5px] leading-none tracking-tight whitespace-nowrap ${
                    active ? 'font-extrabold text-[#064B78]' : 'font-semibold text-[#64748B]'
                  }`}
                >
                  {tab.shortLabel}
                </span>
              </button>
            );
          })}

          {/* 5th Tab: Menu (opens Bottom Sheet with all other sidebar destinations) */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className={`relative min-h-[52px] flex flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 transition-colors active:scale-95 ${
              mobileMenuOpen || isSecondaryMobilePageActive ? 'text-[#064B78]' : 'text-[#64748B]'
            }`}
          >
            {(mobileMenuOpen || isSecondaryMobilePageActive) && (
              <span
                aria-hidden="true"
                className="absolute top-0 left-1/2 -translate-x-1/2 w-7 h-0.5 rounded-full bg-[#159D98]"
              />
            )}
            <span
              className={`flex items-center justify-center w-9 h-7 rounded-full transition-colors ${
                mobileMenuOpen || isSecondaryMobilePageActive
                  ? 'bg-[#159D98]/15 text-[#064B78]'
                  : 'text-[#64748B]'
              }`}
            >
              <LayoutGrid className="w-[20px] h-[20px]" />
            </span>
            <span
              className={`text-[10.5px] leading-none tracking-tight whitespace-nowrap ${
                mobileMenuOpen || isSecondaryMobilePageActive
                  ? 'font-extrabold text-[#064B78]'
                  : 'font-semibold text-[#64748B]'
              }`}
            >
              Menu
            </span>
          </button>
        </div>
      </nav>

      {/* Smart Search Liquid Glass Modal */}
      <GlassModal
        open={smartSearchOpen}
        onClose={() => setSmartSearchOpen(false)}
        title="Pencarian Cerdas PPI"
        subtitle="Cari cepat berdasarkan ID audit, nama unit, kategori, auditor, atau kata kunci temuan"
        maxWidthClass="max-w-xl"
      >
        <div className="space-y-4">
          <div className="relative">
            <Search className="w-4 h-4 text-[#78909C] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              autoFocus
              value={smartQuery}
              onChange={(e) => setSmartQuery(e.target.value)}
              placeholder="Ketik misal: IGD, Hand Hygiene, PPI-2026, handrub..."
              className="glass-input w-full pl-10 pr-4 py-3 text-sm"
            />
          </div>

          {!smartQuery.trim() ? (
            <div className="text-center py-6 text-xs text-[#78909C]">
              Mulai mengetik untuk memindai seluruh data audit, unit rumah sakit, dan kategori PPI.
            </div>
          ) : (
            <div className="space-y-4">
              {smartResults.units.length > 0 && (
                <div>
                  <p className="text-[11px] font-bold text-[#78909C] mb-2">Unit Rumah Sakit</p>
                  <div className="flex flex-wrap gap-2">
                    {smartResults.units.map((u) => (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => {
                          setSmartSearchOpen(false);
                          navigateWithFilter('data_audit', { unitId: u.id });
                        }}
                        className="glass-btn px-3 py-1.5 text-xs font-semibold text-[#064B78]"
                      >
                        <Building2 className="w-3.5 h-3.5 text-[#159D98]" />
                        {u.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {smartResults.categories.length > 0 && (
                <div>
                  <p className="text-[11px] font-bold text-[#78909C] mb-2">Kategori Audit</p>
                  <div className="flex flex-wrap gap-2">
                    {smartResults.categories.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          setSmartSearchOpen(false);
                          navigateWithFilter('data_audit', { categoryId: c.id });
                        }}
                        className="glass-btn px-3 py-1.5 text-xs font-semibold text-[#064B78]"
                      >
                        <Activity className="w-3.5 h-3.5 text-[#1687B8]" />
                        {c.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <p className="text-[11px] font-bold text-[#78909C] mb-2">
                  Rekaman Audit ({smartResults.audits.length})
                </p>
                {smartResults.audits.length === 0 ? (
                  <p className="text-xs text-[#78909C]">Tidak ditemukan audit yang cocok.</p>
                ) : (
                  <div className="space-y-2">
                    {smartResults.audits.map((a) => (
                      <button
                        key={a.id}
                        type="button"
                        onClick={() => {
                          setSmartSearchOpen(false);
                          navigateWithFilter('data_audit', { search: a.auditNumber });
                        }}
                        className="w-full text-left rounded-[16px] bg-white/70 hover:bg-white border border-white/90 px-3.5 py-2.5 flex items-center justify-between gap-3 transition-colors"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-[#064B78] truncate">
                            {a.auditNumber} · {a.unitName}
                          </p>
                          <p className="text-[11px] text-[#78909C] truncate">
                            {a.categoryName} · {a.auditDate} · {a.auditorName}
                          </p>
                        </div>
                        <span className="font-mono tabular-nums text-xs font-bold text-[#159D98] shrink-0">
                          {a.complianceRate}%
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </GlassModal>

      {/* Self-Service Account Profile & Credentials Modal */}
      <GlassModal
        open={profileModalOpen}
        onClose={() => setProfileModalOpen(false)}
        title="Profil & Sesi Pengguna"
        subtitle={
          currentUser
            ? `${currentUser.fullName} · ${getRoleLabel(currentUser.role)}`
            : ''
        }
        maxWidthClass="max-w-md"
      >
        <div className="space-y-4">
          {currentUser && (
            <div className="rounded-[16px] bg-white/75 border border-white px-4 py-3.5 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#78909C] font-medium">Nama Lengkap</span>
                <span className="font-bold text-[#064B78] text-right">{currentUser.fullName}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#78909C] font-medium">Email</span>
                <span className="font-semibold text-[#163B55] text-right break-all">
                  {currentUser.email || '-'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#78909C] font-medium">Hak Akses</span>
                <span className="font-semibold text-[#159D98] text-right">
                  {getRoleLabel(currentUser.role)} · {currentUser.unit || 'Komite PPI'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#78909C] font-medium">Metode Masuk</span>
                <span className="font-semibold text-[#163B55] text-right">
                  {currentUser.authProvider === 'google'
                    ? 'Google OAuth'
                    : currentUser.authProvider === 'pin'
                    ? 'PIN 6 Digit'
                    : 'Username & Password'}
                </span>
              </div>
            </div>
          )}

          {currentUser?.authProvider === 'google' || currentUser?.authProvider === 'pin' ? (
            <div className="space-y-3">
              <div className="rounded-[16px] bg-[#1687B8]/10 border border-[#1687B8]/20 px-4 py-3 text-xs text-[#064B78] leading-relaxed">
                {currentUser.authProvider === 'google'
                  ? 'Akun ini terautentikasi secara resmi melalui Google OAuth dan diverifikasi pada sisi server.'
                  : 'Sesi ini terautentikasi melalui PIN akses 6 digit resmi Komite PPI.'}
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setProfileModalOpen(false)}
                  className="glass-btn px-4 py-2 text-xs font-semibold"
                >
                  Tutup
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setProfileModalOpen(false);
                    void logout();
                  }}
                  className="px-4 py-2 rounded-full bg-[#F04452]/12 hover:bg-[#F04452]/20 border border-[#F04452]/25 text-xs font-bold text-[#C81E2B] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Logout</span>
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSaveCredentials} className="space-y-3.5">
              <div className="rounded-[16px] bg-[#1687B8]/10 border border-[#1687B8]/20 px-4 py-3 text-xs text-[#064B78]">
                Anda dapat memperbarui username atau password akun sendiri dengan memverifikasi password saat ini.
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#163B55] mb-1">Password Saat Ini *</label>
                <input
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Masukkan password saat ini"
                  className="glass-input w-full px-3.5 py-2.5 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#163B55] mb-1">Username Baru (Opsional)</label>
                <input
                  type="text"
                  value={newUsername}
                  onChange={(e) => setNewUsername(e.target.value)}
                  placeholder={currentUser?.username || 'username baru'}
                  className="glass-input w-full px-3.5 py-2.5 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#163B55] mb-1">Password Baru (Opsional, min. 6 karakter)</label>
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Kosongkan jika tidak diubah"
                  className="glass-input w-full px-3.5 py-2.5 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setProfileModalOpen(false)}
                  className="glass-btn px-4 py-2 text-xs font-semibold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingCreds}
                  className="glass-btn-primary px-5 py-2 text-xs font-bold disabled:opacity-60"
                >
                  {savingCreds ? 'Menyimpan...' : 'Simpan Perubahan'}
                </button>
              </div>
            </form>
          )}
        </div>
      </GlassModal>

      {/* Glass Toast Notifications (elevated above mobile bottom tab bar) */}
      <div className="fixed bottom-[76px] lg:bottom-4 left-3 right-3 sm:left-auto sm:right-4 z-50 flex flex-col gap-2 sm:max-w-sm sm:w-full pointer-events-none print-hide">
        {toasts.map((t) => (
          <div
            key={t.id}
            className="pointer-events-auto glass-strong rounded-[18px] px-4 py-3 flex items-start gap-2.5 shadow-lg border border-white/95"
          >
            {t.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-[#16A36A] shrink-0 mt-0.5" />
            ) : t.type === 'error' ? (
              <AlertTriangle className="w-4 h-4 text-[#F04452] shrink-0 mt-0.5" />
            ) : (
              <Activity className="w-4 h-4 text-[#1687B8] shrink-0 mt-0.5" />
            )}
            <p className="text-xs font-medium text-[#163B55] flex-1 leading-relaxed">{t.message}</p>
            <button
              type="button"
              onClick={() => dismissToast(t.id)}
              className="text-[#78909C] hover:text-[#064B78]"
              aria-label="Tutup notifikasi"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};
