import React from 'react';
import { PpiProvider, usePpiStore } from './context/PpiStore';
import { canInputAudit, isAdminRole } from './types/ppi';
import { PpiLoginScreen } from './components/ppi/PpiLoginScreen';
import { PpiLayoutShell } from './components/ppi/PpiLayoutShell';
import { PpiDashboardView } from './components/ppi/PpiDashboardView';
import { PpiInputAuditView } from './components/ppi/PpiInputAuditView';
import { PpiDataAuditView } from './components/ppi/PpiDataAuditView';
import { PpiRecapReportView } from './components/ppi/PpiRecapReportView';
import { PpiMonitoringView } from './components/ppi/PpiMonitoringView';
import { PpiAnalisisTemuanView } from './components/ppi/PpiAnalisisTemuanView';
import { PpiEvaluasiFollowUpView } from './components/ppi/PpiEvaluasiFollowUpView';
import { PpiUnitManagementView } from './components/ppi/PpiUnitManagementView';
import { PpiAdminMonitorDocsView } from './components/ppi/PpiAdminMonitorDocsView';
import { PpiSettingsView } from './components/ppi/PpiSettingsView';
import { PpiPanduanView } from './components/ppi/PpiPanduanView';
import { PpiErrorBoundary } from './components/ppi/PpiErrorBoundary';

const PpiRouter: React.FC = () => {
  const { authStatus, currentUser, activePage } = usePpiStore();

  if (authStatus.loading) {
    return (
      <div className="min-h-screen flex items-center justify-center px-4">
        <div className="glass-card px-8 py-6 text-center space-y-2.5 max-w-xs w-full">
          <div className="w-8 h-8 mx-auto rounded-full border-2 border-[#159D98]/25 border-t-[#064B78] animate-spin" />
          <p className="text-sm font-bold text-[#064B78] font-display">AUDIT SUPERVISI PPI</p>
          <p className="text-xs text-[#78909C]">Memeriksa sesi autentikasi...</p>
        </div>
      </div>
    );
  }

  if (!currentUser) {
    return <PpiLoginScreen />;
  }

  return (
    <PpiLayoutShell>
      {activePage === 'dashboard' && <PpiDashboardView />}
      {activePage === 'input_audit' && canInputAudit(currentUser.role) && <PpiInputAuditView />}
      {activePage === 'data_audit' && <PpiDataAuditView />}
      {activePage === 'rekapitulasi' && <PpiRecapReportView mode="rekapitulasi" />}
      {activePage === 'monitoring' && <PpiMonitoringView />}
      {activePage === 'analisis_temuan' && <PpiAnalisisTemuanView />}
      {activePage === 'evaluasi_tl' && <PpiEvaluasiFollowUpView />}
      {activePage === 'manajemen_unit' && <PpiUnitManagementView />}
      {activePage === 'laporan' && <PpiRecapReportView mode="laporan" />}
      {activePage === 'monitor_dokumen' && isAdminRole(currentUser.role) && <PpiAdminMonitorDocsView />}
      {activePage === 'pengaturan' && isAdminRole(currentUser.role) && <PpiSettingsView />}
      {activePage === 'panduan' && <PpiPanduanView />}
    </PpiLayoutShell>
  );
};

export default function App() {
  return (
    <PpiErrorBoundary>
      <PpiProvider>
        <PpiRouter />
      </PpiProvider>
    </PpiErrorBoundary>
  );
}
