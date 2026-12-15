import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  normalizeAnswer,
  type ActiveSessionRecord,
  type ActivityLogRecord,
  type AppSettings,
  type AuditRecord,
  type DocumentLogRecord,
  type DocumentPortalAccessSettings,
  type MasterCategory,
  type MasterChecklistItem,
  type MasterUnit,
  type SavedDocumentRecord,
  type UserAccount,
  type UserRole,
} from '../src/types/ppi.ts';

export interface StoredUser extends UserAccount {
  passwordHash: string;
  passwordSalt: string;
}

export interface ServerAuthConfig {
  pinHash: string;
  pinSalt: string;
}

export interface PersistedDatabase {
  users: StoredUser[];
  units: MasterUnit[];
  categories: MasterCategory[];
  checklists: MasterChecklistItem[];
  audits: AuditRecord[];
  logs: ActivityLogRecord[];
  settings: AppSettings;
  authConfig?: ServerAuthConfig;
  activeSessions: ActiveSessionRecord[];
  documentLogs: DocumentLogRecord[];
  savedDocuments: SavedDocumentRecord[];
  blockedEmails?: string[];
}

export interface PersistedSessionRecord {
  tokenHash: string;
  userId: string;
  authMethod: 'google' | 'pin' | 'password';
  expiresAt: number;
}

const IS_VERCEL = Boolean(process.env.VERCEL);
const BUNDLED_DATA_DIR = path.resolve(process.cwd(), '.ppi-data');
const DATA_DIR = IS_VERCEL ? path.join(os.tmpdir(), 'mhk-ppi-data') : BUNDLED_DATA_DIR;
const DB_FILE = path.join(DATA_DIR, 'ppi-database.json');
const SEED_DB_FILE = path.join(BUNDLED_DATA_DIR, 'ppi-database.json');
const SESSIONS_FILE = path.join(DATA_DIR, 'ppi-sessions.json');
const REVOKED_SESSIONS_FILE = path.join(DATA_DIR, 'ppi-revoked-sessions.json');

// Pre-computed scrypt hash + salt for default server-side 6-digit access PIN (overridable via PPI_LOGIN_PIN env var)
const DEFAULT_PIN_SALT = 'ca7b071c08447c108a7a8dba42c2af94';
const DEFAULT_PIN_HASH =
  '3d1fb51e33e3a907da10250720657e979f8ef2cd141bb84dac5998734565f084c758e2dc1890904b152b728586c7f410a7a4bd33a31e8b0c50e68256addc19ce';

export const DEFAULT_ALLOWED_GOOGLE_EMAILS = [
  'tristaandinii@gmail.com',
  'jimmyjuan0305@gmail.com',
];

export function getAllowedGoogleEmails(): Set<string> {
  const envList = (process.env.ALLOWED_GOOGLE_EMAILS ?? '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  const source = envList.length > 0 ? envList : DEFAULT_ALLOWED_GOOGLE_EMAILS;
  return new Set(source.map((e) => e.trim().toLowerCase()));
}

export function hashPassword(password: string, salt?: string): { hash: string; salt: string } {
  const actualSalt = salt ?? crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, actualSalt, 64).toString('hex');
  return { hash: derived, salt: actualSalt };
}

export function verifyPassword(password: string, hash: string, salt: string): boolean {
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(hash, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function sanitizeUser(u: StoredUser): UserAccount {
  return {
    id: u.id,
    username: u.username,
    fullName: u.fullName,
    role: u.role,
    unit: u.unit,
    email: u.email,
    active: u.active,
    createdAt: u.createdAt,
    lastLoginAt: u.lastLoginAt,
    authProvider: u.authProvider,
    avatarUrl: u.avatarUrl,
  };
}

function inferUnitType(name: string): string {
  const upper = name.toUpperCase();
  if (upper.includes('IGD')) return 'Gawat Darurat';
  if (upper.startsWith('IPD')) return 'Rawat Inap';
  if (upper.startsWith('OPD') || upper === 'MCU') return 'Rawat Jalan';
  if (upper.includes('ICU') || upper.includes('ICCU')) return 'Perawatan Intensif';
  if (upper === 'OT' || upper === 'CATHLAB' || upper.includes('LDR') || upper.includes('ASEPTIK')) return 'Tindakan & Bedah';
  if (upper.includes('LAB') || upper.includes('RAD') || upper.includes('FARMASI')) return 'Penunjang Medis';
  return 'Layanan Khusus';
}

export function createInitialMasterUnits(): MasterUnit[] {
  return [
    { id: 'UNIT-001', code: 'IGD', name: 'IGD', unitType: 'Gawat Darurat', floorOrArea: 'Lantai 1', picName: '', active: true },
    { id: 'UNIT-002', code: 'IPD5', name: 'IPD 5', unitType: 'Rawat Inap', floorOrArea: 'Lantai 5', picName: '', active: true },
    { id: 'UNIT-003', code: 'IPD7', name: 'IPD 7', unitType: 'Rawat Inap', floorOrArea: 'Lantai 7', picName: '', active: true },
    { id: 'UNIT-004', code: 'IPD8', name: 'IPD 8', unitType: 'Rawat Inap', floorOrArea: 'Lantai 8', picName: '', active: true },
    { id: 'UNIT-005', code: 'OPD1', name: 'OPD 1', unitType: 'Rawat Jalan', floorOrArea: 'Lantai 1', picName: '', active: true },
    { id: 'UNIT-006', code: 'OPD2', name: 'OPD 2', unitType: 'Rawat Jalan', floorOrArea: 'Lantai 2', picName: '', active: true },
    { id: 'UNIT-007', code: 'OPD3', name: 'OPD 3', unitType: 'Rawat Jalan', floorOrArea: 'Lantai 3', picName: '', active: true },
    { id: 'UNIT-008', code: 'OPD9', name: 'OPD 9', unitType: 'Rawat Jalan', floorOrArea: 'Lantai 9', picName: '', active: true },
    { id: 'UNIT-009', code: 'ICUNICUPICU', name: 'ICU/NICU/PICU', unitType: 'Perawatan Intensif', floorOrArea: 'Lantai 3', picName: '', active: true },
    { id: 'UNIT-010', code: 'ICCU', name: 'ICCU', unitType: 'Perawatan Intensif', floorOrArea: 'Lantai 3', picName: '', active: true },
    { id: 'UNIT-011', code: 'OT', name: 'OT', unitType: 'Tindakan & Bedah', floorOrArea: 'Lantai 3', picName: '', active: true },
    { id: 'UNIT-012', code: 'LAB', name: 'LABORATORIUM', unitType: 'Penunjang Medis', floorOrArea: 'Lantai 2', picName: '', active: true },
    { id: 'UNIT-013', code: 'RAD', name: 'RADIOLOGI', unitType: 'Penunjang Medis', floorOrArea: 'Lantai 1', picName: '', active: true },
    { id: 'UNIT-014', code: 'FARM3', name: 'FARMASI LANTAI 3', unitType: 'Penunjang Medis', floorOrArea: 'Lantai 3', picName: '', active: true },
    { id: 'UNIT-015', code: 'KEMO', name: 'KEMOTERAPI', unitType: 'Layanan Khusus', floorOrArea: 'Lantai 6', picName: '', active: true },
    { id: 'UNIT-016', code: 'HD', name: 'HEMODIALISA', unitType: 'Layanan Khusus', floorOrArea: 'Lantai 4', picName: '', active: true },
    { id: 'UNIT-017', code: 'CATH', name: 'CATHLAB', unitType: 'Tindakan & Bedah', floorOrArea: 'Lantai 3', picName: '', active: true },
    { id: 'UNIT-018', code: 'LDR', name: 'LDR/BABY ROOM', unitType: 'Tindakan & Bedah', floorOrArea: 'Lantai 5', picName: '', active: true },
    { id: 'UNIT-019', code: 'ASEPTIK', name: 'ASEPTIK ROOM', unitType: 'Tindakan & Bedah', floorOrArea: 'Lantai 3', picName: '', active: true },
    { id: 'UNIT-020', code: 'MCU', name: 'MCU', unitType: 'Rawat Jalan', floorOrArea: 'Lantai 2', picName: '', active: true },
    { id: 'UNIT-021', code: 'MMCK', name: 'MMCK', unitType: 'Layanan Khusus', floorOrArea: 'Area Layanan', picName: '', active: true },
  ];
}

export function createInitialCategories(): MasterCategory[] {
  return [
    {
      id: 'CAT-HH',
      code: 'HH',
      name: 'Hand Hygiene',
      description: 'Kepatuhan kebersihan tangan petugas sesuai 5 Momen dan 6 Langkah WHO.',
      active: true,
    },
    {
      id: 'CAT-APD',
      code: 'APD',
      name: 'APD (Alat Pelindung Diri)',
      description: 'Kepatuhan pemakaian dan pelepasan Alat Pelindung Diri sesuai indikasi transmisi.',
      active: true,
    },
    {
      id: 'CAT-5R',
      code: '5R',
      name: '5R',
      description: 'Penerapan budaya Ringkas, Rapi, Resik, Rawat, dan Rajin di seluruh area unit.',
      active: true,
    },
    {
      id: 'CAT-LNG',
      code: 'LINGKUNGAN',
      name: 'Lingkungan',
      description: 'Kebersihan permukaan, pengelolaan limbah infeksius/non-infeksius, benda tajam, dan isolasi.',
      active: true,
    },
    {
      id: 'CAT-SARPRAS',
      code: 'SARPRAS',
      name: 'Sarana dan Prasarana PPI',
      description: 'Ketersediaan handrub, wastafel, sabun, tisu, tempat sampah medis, dan poster edukasi PPI.',
      active: true,
    },
  ];
}

export function createInitialChecklists(): MasterChecklistItem[] {
  return [
    // 1. Hand Hygiene
    { id: 'CHK-HH-01', categoryId: 'CAT-HH', code: 'HH-01', question: 'Kebersihan tangan sebelum kontak pasien.', standardRef: 'WHO 5 Moments — Momen 1', active: true, order: 1 },
    { id: 'CHK-HH-02', categoryId: 'CAT-HH', code: 'HH-02', question: 'Kebersihan tangan sebelum tindakan aseptik.', standardRef: 'WHO 5 Moments — Momen 2', active: true, order: 2 },
    { id: 'CHK-HH-03', categoryId: 'CAT-HH', code: 'HH-03', question: 'Kebersihan tangan setelah terkena cairan tubuh pasien.', standardRef: 'WHO 5 Moments — Momen 3', active: true, order: 3 },
    { id: 'CHK-HH-04', categoryId: 'CAT-HH', code: 'HH-04', question: 'Kebersihan tangan setelah kontak pasien.', standardRef: 'WHO 5 Moments — Momen 4', active: true, order: 4 },
    { id: 'CHK-HH-05', categoryId: 'CAT-HH', code: 'HH-05', question: 'Kebersihan tangan setelah kontak lingkungan sekitar pasien.', standardRef: 'WHO 5 Moments — Momen 5', active: true, order: 5 },

    // 2. APD (Alat Pelindung Diri)
    { id: 'CHK-APD-01', categoryId: 'CAT-APD', code: 'APD-01', question: 'Penggunaan masker bedah / N95 sesuai indikasi paparan dan transmisi.', standardRef: 'Kewaspadaan Standar PPI', active: true, order: 1 },
    { id: 'CHK-APD-02', categoryId: 'CAT-APD', code: 'APD-02', question: 'Penggunaan sarung tangan sesuai indikasi dan diganti antar pasien.', standardRef: 'Kewaspadaan Standar PPI', active: true, order: 2 },
    { id: 'CHK-APD-03', categoryId: 'CAT-APD', code: 'APD-03', question: 'Penggunaan apron / gown pelindung sesuai indikasi risiko percikan.', standardRef: 'SOP APD Mayapada Hospital', active: true, order: 3 },
    { id: 'CHK-APD-04', categoryId: 'CAT-APD', code: 'APD-04', question: 'Penggunaan pelindung mata / face shield saat prosedur berisiko aerosol/percikan.', standardRef: 'Kewaspadaan Standar PPI', active: true, order: 4 },
    { id: 'CHK-APD-05', categoryId: 'CAT-APD', code: 'APD-05', question: 'Kepatuhan pelepasan APD secara berurutan dan diikuti kebersihan tangan.', standardRef: 'SOP Pemakaian & Pelepasan APD', active: true, order: 5 },

    // 3. 5R
    { id: 'CHK-5R-01', categoryId: 'CAT-5R', code: '5R-01', question: 'Ringkas — barang tidak terpakai dan kedaluwarsa telah disingkirkan dari area kerja.', standardRef: 'Standar 5R Rumah Sakit', active: true, order: 1 },
    { id: 'CHK-5R-02', categoryId: 'CAT-5R', code: '5R-02', question: 'Rapi — penyimpanan alat medis, BMHP, dan dokumen tertata dengan label jelas.', standardRef: 'Standar 5R Rumah Sakit', active: true, order: 2 },
    { id: 'CHK-5R-03', categoryId: 'CAT-5R', code: '5R-03', question: 'Resik — kebersihan meja kerja, troli tindakan, dan lemari penyimpanan terjaga.', standardRef: 'Standar 5R Rumah Sakit', active: true, order: 3 },
    { id: 'CHK-5R-04', categoryId: 'CAT-5R', code: '5R-04', question: 'Rawat — standar kebersihan, jarak penyimpanan dari lantai, dan jadwal pemeliharaan terpelihara.', standardRef: 'PMK 27/2017 — PPI', active: true, order: 4 },
    { id: 'CHK-5R-05', categoryId: 'CAT-5R', code: '5R-05', question: 'Rajin — konsistensi penerapan 5R dan audit mandiri unit berjalan rutin.', standardRef: 'Standar Akreditasi PPI', active: true, order: 5 },

    // 4. Lingkungan
    { id: 'CHK-LNG-01', categoryId: 'CAT-LNG', code: 'LNG-01', question: 'Kebersihan lantai dan permukaan high-touch (bed rail, monitor, gagang pintu).', standardRef: 'PMK 27/2017 — Lingkungan', active: true, order: 1 },
    { id: 'CHK-LNG-02', categoryId: 'CAT-LNG', code: 'LNG-02', question: 'Kebersihan area rawat pasien, kamar mandi pasien, dan manajemen linen kotor.', standardRef: 'Standar PPI Lingkungan', active: true, order: 2 },
    { id: 'CHK-LNG-03', categoryId: 'CAT-LNG', code: 'LNG-03', question: 'Pengelolaan limbah infeksius (kantong kuning tertutup, terikat saat 3/4 penuh).', standardRef: 'PermenLHK 56/2015 & PPI', active: true, order: 3 },
    { id: 'CHK-LNG-04', categoryId: 'CAT-LNG', code: 'LNG-04', question: 'Pengelolaan limbah non-infeksius / domestik terpilah dengan benar (kantong hitam).', standardRef: 'Standar Pengelolaan Limbah RS', active: true, order: 4 },
    { id: 'CHK-LNG-05', categoryId: 'CAT-LNG', code: 'LNG-05', question: 'Pengelolaan benda tajam pada safety box tahan tusuk (isi <= 3/4, tidak recapping).', standardRef: 'Kewaspadaan Standar PPI', active: true, order: 5 },
    { id: 'CHK-LNG-06', categoryId: 'CAT-LNG', code: 'LNG-06', question: 'Kebersihan ruang tindakan, ruang isolasi, dan ketersediaan spill kit yang valid.', standardRef: 'SOP Pengendalian Lingkungan', active: true, order: 6 },

    // 5. Sarana dan Prasarana PPI
    { id: 'CHK-SP-01', categoryId: 'CAT-SARPRAS', code: 'SP-01', question: 'Ketersediaan handrub berbasis alkohol di setiap titik perawatan dan belum kedaluwarsa.', standardRef: 'WHO Hand Hygiene Infrastructure', active: true, order: 1 },
    { id: 'CHK-SP-02', categoryId: 'CAT-SARPRAS', code: 'SP-02', question: 'Ketersediaan wastafel bersih, air mengalir lancar, dan sabun cuci tangan cair.', standardRef: 'PMK 27/2017 — Sarana PPI', active: true, order: 2 },
    { id: 'CHK-SP-03', categoryId: 'CAT-SARPRAS', code: 'SP-03', question: 'Ketersediaan tisu sekali pakai dalam dispenser tertutup di setiap wastafel.', standardRef: 'Standar Fasilitas Kebersihan Tangan', active: true, order: 3 },
    { id: 'CHK-SP-04', categoryId: 'CAT-SARPRAS', code: 'SP-04', question: 'Ketersediaan tempat sampah medis & non-medis berpedal tertutup dengan label jelas.', standardRef: 'Standar Sarana Limbah RS', active: true, order: 4 },
    { id: 'CHK-SP-05', categoryId: 'CAT-SARPRAS', code: 'SP-05', question: 'Ketersediaan poster edukasi PPI (5 Momen, 6 Langkah, Etiket Batuk, Alur APD) terlihat jelas.', standardRef: 'Program Edukasi Komite PPI', active: true, order: 5 },
  ];
}

export function createDefaultDocumentPortalAccess(): DocumentPortalAccessSettings {
  return {
    allowAuditorUpload: true,
    allowAuditorExport: true,
    allowViewerDownload: true,
    allowViewerExport: false,
    requireCommitteeValidation: true,
    logAllDocumentViews: true,
  };
}

export function createInitialStaffUsers(): StoredUser[] {
  const createdAt = '2026-01-10T08:00:00.000Z';
  return [
    {
      id: 'USR-STAFF-SUP-001',
      username: 'superadmin.ppi',
      fullName: 'dr. Hendra Wijaya, Sp.MK',
      role: 'super_admin',
      unit: 'Komite PPI',
      email: 'superadmin.ppi@mayapadahospital.com',
      active: true,
      createdAt,
      authProvider: 'password',
      passwordSalt: '5e205101661c8718fd23674dd6b14d9d',
      passwordHash:
        '14b7859fab175cd429e0b0488128059b66ebd57a0c9b9fb4f6f1837a7e30aa8d182e7d376385ebe0c79c56fc7658a10e73deabf6912f3320283660bf623c71e9',
    },
    {
      id: 'USR-STAFF-IPCN-001',
      username: 'ipcn.rina',
      fullName: 'Ns. Rina Kartika, S.Kep',
      role: 'admin',
      unit: 'Komite PPI',
      email: 'ipcn.rina@mayapadahospital.com',
      active: true,
      createdAt,
      authProvider: 'password',
      passwordSalt: '3f7feee2423c2be26d926c8ed4f077f4',
      passwordHash:
        'c4f2c15bf44b0784e4d7c038fe15e9e844eecdc5fc18773eb5ed2fd78bf537eb048c33d94d89cf06f9b2d7e6e804bb7c32cca2d2b7b1f92aa55591b64bb2f61e',
    },
    {
      id: 'USR-STAFF-IPCN-002',
      username: 'ipcn.budi',
      fullName: 'Ns. Budi Santoso, S.Kep',
      role: 'admin',
      unit: 'ICU/NICU/PICU',
      email: 'ipcn.budi@mayapadahospital.com',
      active: true,
      createdAt,
      authProvider: 'password',
      passwordSalt: '242cf4a48afa029607518ca2dedbfdaa',
      passwordHash:
        'd45b64641c18c7e363e75fc9db5981447bf1c7afc743d6386a02d02d5d89603ac61b5db1d05311b7429bcbd9ddc3c023c781095bf9069606276aa5b8a2741b07',
    },
    {
      id: 'USR-STAFF-AUD-001',
      username: 'auditor.igd',
      fullName: 'Ns. Sari Dewi, S.Kep',
      role: 'auditor',
      unit: 'IGD',
      email: 'auditor.igd@mayapadahospital.com',
      active: true,
      createdAt,
      authProvider: 'password',
      passwordSalt: 'e75e93af092ba9547e8855e434436329',
      passwordHash:
        '4d27f1757d964f019e9955b5f04df8e51fabd980d19292e766a7f6fac84a65582ee1e4c5054e83a992697d84b70ca0b67bf3cb2b36f0f94cad714cebc08bdd86',
    },
    {
      id: 'USR-STAFF-AUD-002',
      username: 'auditor.ipd5',
      fullName: 'Ns. Dimas Pratama, S.Kep',
      role: 'auditor',
      unit: 'IPD 5',
      email: 'auditor.ipd5@mayapadahospital.com',
      active: true,
      createdAt,
      authProvider: 'password',
      passwordSalt: '0c6d2f509cb3b711ef0b6e0c0611de8d',
      passwordHash:
        'b3e1c9b5c95bc3545f4aba8e172d10c2e896a9e204cf2e2db42b627309acc8c2bb80703616df6d6674365fece919068354f53fe972c68327c9455f0e27b9c93e',
    },
    {
      id: 'USR-STAFF-VIEW-001',
      username: 'viewer.mutu',
      fullName: 'Manajemen Mutu & Akreditasi',
      role: 'viewer',
      unit: 'Komite Mutu & Manajemen',
      email: 'viewer.mutu@mayapadahospital.com',
      active: true,
      createdAt,
      authProvider: 'password',
      passwordSalt: '717b449382dad3ff46fc6a79077195a0',
      passwordHash:
        'eaafe496958fce6eec10e3e21c17e3b4eb4808cd475b8ad19e559e6d72780f5c1890b30e9aaaad0179c8ca57938eafb9c1b9aebce88b489d5a2ab463e4733f6c',
    },
  ];
}

export function createDefaultSettings(): AppSettings {
  const year = new Date().getFullYear();
  return {
    hospitalName: 'Mayapada Hospital Kuningan',
    hospitalAddress: 'Jl. H.R. Rasuna Said Kav. C-17, Kuningan, Jakarta Selatan',
    appName: 'Dashboard Audit Supervisi PPI',
    logoDataUrl: '',
    auditPeriodLabel: `Periode Audit ${year}`,
    auditPeriodStart: `${year}-01-01`,
    auditPeriodEnd: `${year}-12-31`,
    complianceTarget: 85,
    gasWebAppUrl: (process.env.GAS_WEB_APP_URL ?? '').trim(),
    spreadsheetName: 'Data_Audit_Supervisi_PPI_MHK',
    spreadsheetUrl: '',
    autoSyncGas: false,
    lastGasSyncStatus: 'idle',
    documentPortalAccess: createDefaultDocumentPortalAccess(),
  };
}

export function createInitialSavedDocuments(): SavedDocumentRecord[] {
  const now = Date.now();
  const daysAgo = (d: number) => new Date(now - d * 86400000).toISOString();
  return [
    {
      doc_id: 'DOC-MHK-001',
      doc_number: 'PED/PPI/MHK/001/2026',
      doc_title: 'Pedoman Pencegahan dan Pengendalian Infeksi (PPI) Mayapada Hospital Kuningan',
      category: 'Pedoman & Kebijakan PPI',
      unit_owner: 'Komite PPI',
      uploaded_by: 'Tim Supervisi PPI',
      updated_at: daysAgo(12),
      file_format: 'PDF',
      validation_status: 'Disetujui',
      drive_url: 'https://docs.google.com/document/d/pedoman-ppi-mhk-2026',
      notes: 'Mengacu PMK No. 27 Tahun 2017 & Standar Akreditasi Kemenkes (STARKES).',
    },
    {
      doc_id: 'DOC-MHK-002',
      doc_number: 'SPO/PPI/MHK/014/2026',
      doc_title: 'SPO Kebersihan Tangan 5 Momen & 6 Langkah WHO serta Pemakaian APD',
      category: 'SPO / SOP',
      unit_owner: 'IGD',
      uploaded_by: 'IPCN Unit',
      updated_at: daysAgo(7),
      file_format: 'PDF',
      validation_status: 'Disetujui',
      drive_url: 'https://docs.google.com/document/d/spo-hand-hygiene-apd-mhk',
      notes: 'Revisi edisi 3 — penyesuaian indikasi APD ruang isolasi tekanan negatif.',
    },
    {
      doc_id: 'DOC-MHK-003',
      doc_number: 'LAP/AUDIT-PPI/MHK/Q3-2026',
      doc_title: 'Laporan Rekapitulasi Audit Supervisi Kepatuhan PPI Triwulan III',
      category: 'Laporan Audit Supervisi',
      unit_owner: 'Komite PPI',
      uploaded_by: 'Tim Supervisi PPI',
      updated_at: daysAgo(4),
      file_format: 'XLSX',
      validation_status: 'Disetujui',
      drive_url: 'https://docs.google.com/spreadsheets/d/laporan-audit-supervisi-ppi-q3',
      notes: 'Mencakup 21 unit layanan klinis dan penunjang medis Mayapada Hospital Kuningan.',
    },
    {
      doc_id: 'DOC-MHK-004',
      doc_number: 'SURV/HAIS/MHK/009/2026',
      doc_title: 'Laporan Surveilans HAIs (VAP, ISK, IADP, IDO) Bulanan Unit Intensif',
      category: 'Surveilans HAIs',
      unit_owner: 'ICU/NICU/PICU',
      uploaded_by: 'IPCN Unit',
      updated_at: daysAgo(2),
      file_format: 'XLSX',
      validation_status: 'Menunggu',
      drive_url: 'https://docs.google.com/spreadsheets/d/surveilans-hais-icu-mhk',
      notes: 'Menunggu verifikasi final Ketua Komite PPI sebelum pelaporan Direksi.',
    },
    {
      doc_id: 'DOC-MHK-005',
      doc_number: 'ICRA/PPI/MHK/005/2026',
      doc_title: 'Infection Control Risk Assessment (ICRA) Renovasi Ruang OT & CSSD',
      category: 'ICRA',
      unit_owner: 'OT',
      uploaded_by: 'Tim Supervisi PPI',
      updated_at: daysAgo(5),
      file_format: 'PDF',
      validation_status: 'Disetujui',
      drive_url: 'https://docs.google.com/document/d/icra-renovasi-ot-cssd-mhk',
      notes: 'Kategori Risiko Kelas IV — wajib partisi kedap debu & HEPA portable aktif.',
    },
    {
      doc_id: 'DOC-MHK-006',
      doc_number: 'BND/PPI/MHK/011/2026',
      doc_title: 'Formulir Monitoring Bundle Pencegahan VAP, CAUTI & CLABSI',
      category: 'Bundle PPI',
      unit_owner: 'ICCU',
      uploaded_by: 'IPCN Unit',
      updated_at: daysAgo(3),
      file_format: 'DOCX',
      validation_status: 'Revisi',
      drive_url: 'https://docs.google.com/document/d/bundle-ppi-vap-cauti-clabsi',
      notes: 'Perlu penambahan kolom dokumentasi oral hygiene klorheksidin 0.12%.',
    },
    {
      doc_id: 'DOC-MHK-007',
      doc_number: 'RTL/PPI/MHK/018/2026',
      doc_title: 'Evaluasi & Rencana Tindak Lanjut (RTL) Temuan Audit Pengelolaan Limbah Tajam',
      category: 'Evaluasi & RTL',
      unit_owner: 'IPD 5',
      uploaded_by: 'Kepala Unit IPD 5',
      updated_at: daysAgo(1),
      file_format: 'PDF',
      validation_status: 'Menunggu',
      drive_url: 'https://docs.google.com/document/d/rtl-temuan-limbah-tajam-ipd5',
      notes: 'Tindak lanjut penggantian safety box 3/4 penuh dan pemasangan poster 5 Momen.',
    },
  ];
}

export function createInitialDocumentLogs(): DocumentLogRecord[] {
  const now = Date.now();
  const minsAgo = (m: number) => new Date(now - m * 60000).toISOString();
  return [
    {
      log_id: 'DOCLOG-MHK-1001',
      timestamp: minsAgo(18),
      user_name: 'dr. Hendra Wijaya, Sp.MK',
      user_email: 'superadmin.ppi@mayapadahospital.com',
      role: 'Super Admin - Komite PPI',
      unit_name: 'Komite PPI',
      device_info: 'Windows PC - Windows · Chrome',
      document_category: 'Laporan Audit Supervisi',
      action_type: 'Ekspor PDF',
      doc_number: 'LAP/AUDIT-PPI/MHK/Q3-2026',
      document_title: 'Laporan Rekapitulasi Audit Supervisi Kepatuhan PPI Triwulan III',
      document_metadata: 'No. LAP/AUDIT-PPI/MHK/Q3-2026 · 21 Unit · Format PDF',
      compliance_or_status: 'Terverifikasi (92.4%)',
      file_url_or_payload: 'https://docs.google.com/spreadsheets/d/laporan-audit-supervisi-ppi-q3',
    },
    {
      log_id: 'DOCLOG-MHK-1002',
      timestamp: minsAgo(64),
      user_name: 'Ns. Budi Santoso, S.Kep',
      user_email: 'ipcn.budi@mayapadahospital.com',
      role: 'IPCN / Auditor',
      unit_name: 'ICU/NICU/PICU',
      device_info: 'Windows PC - Windows · Edge',
      document_category: 'Surveilans HAIs',
      action_type: 'Unggah Dokumen',
      doc_number: 'SURV/HAIS/MHK/009/2026',
      document_title: 'Laporan Surveilans HAIs (VAP, ISK, IADP, IDO) Bulanan Unit Intensif',
      document_metadata: 'No. SURV/HAIS/MHK/009/2026 · Format XLSX · 148 KB',
      compliance_or_status: 'Menunggu Review',
      file_url_or_payload: 'https://docs.google.com/spreadsheets/d/surveilans-hais-icu-mhk',
    },
    {
      log_id: 'DOCLOG-MHK-1003',
      timestamp: minsAgo(195),
      user_name: 'Ns. Rina Kartika, S.Kep',
      user_email: 'ipcn.rina@mayapadahospital.com',
      role: 'IPCN / Auditor',
      unit_name: 'OT',
      device_info: 'MacBook Pro - macOS · Chrome',
      document_category: 'ICRA',
      action_type: 'Validasi Komite',
      doc_number: 'ICRA/PPI/MHK/005/2026',
      document_title: 'Infection Control Risk Assessment (ICRA) Renovasi Ruang OT & CSSD',
      document_metadata: 'No. ICRA/PPI/MHK/005/2026 · Risiko Kelas IV · Disahkan',
      compliance_or_status: 'Terverifikasi',
      file_url_or_payload: 'https://docs.google.com/document/d/icra-renovasi-ot-cssd-mhk',
    },
    {
      log_id: 'DOCLOG-MHK-1004',
      timestamp: minsAgo(420),
      user_name: 'Ns. Sari Dewi, S.Kep',
      user_email: 'auditor.igd@mayapadahospital.com',
      role: 'Kepala Unit',
      unit_name: 'IGD',
      device_info: 'Windows PC - Windows · Chrome',
      document_category: 'SPO / SOP',
      action_type: 'Revisi SPO',
      doc_number: 'SPO/PPI/MHK/014/2026',
      document_title: 'SPO Kebersihan Tangan 5 Momen & 6 Langkah WHO serta Pemakaian APD',
      document_metadata: 'No. SPO/PPI/MHK/014/2026 · Revisi Edisi 3 · PDF',
      compliance_or_status: 'Terverifikasi',
      file_url_or_payload: 'https://docs.google.com/document/d/spo-hand-hygiene-apd-mhk',
    },
    {
      log_id: 'DOCLOG-MHK-1005',
      timestamp: minsAgo(780),
      user_name: 'Ns. Dimas Pratama, S.Kep',
      user_email: 'auditor.ipd5@mayapadahospital.com',
      role: 'Kepala Unit',
      unit_name: 'IPD 5',
      device_info: 'iPad - iPadOS · Safari',
      document_category: 'Evaluasi & RTL',
      action_type: 'Unggah Dokumen',
      doc_number: 'RTL/PPI/MHK/018/2026',
      document_title: 'Evaluasi & Rencana Tindak Lanjut (RTL) Temuan Audit Pengelolaan Limbah Tajam',
      document_metadata: 'No. RTL/PPI/MHK/018/2026 · Bukti Perbaikan Unit · PDF',
      compliance_or_status: 'Tindak Lanjut',
      file_url_or_payload: 'https://docs.google.com/document/d/rtl-temuan-limbah-tajam-ipd5',
    },
  ];
}

function createEmptyDatabase(): PersistedDatabase {
  return {
    users: createInitialStaffUsers(),
    units: createInitialMasterUnits(),
    categories: createInitialCategories(),
    checklists: createInitialChecklists(),
    audits: [],
    logs: [],
    settings: createDefaultSettings(),
    authConfig: {
      pinHash: DEFAULT_PIN_HASH,
      pinSalt: DEFAULT_PIN_SALT,
    },
    activeSessions: [],
    documentLogs: createInitialDocumentLogs(),
    savedDocuments: createInitialSavedDocuments(),
    blockedEmails: [],
  };
}

function normalizeLoadedAudit(raw: AuditRecord): AuditRecord {
  const details = Array.isArray(raw.details)
    ? raw.details.map((d) => ({
        ...d,
        answer: normalizeAnswer(d.answer),
      }))
    : [];

  const totalCompliant = details.filter((d) => d.answer === 'Patuh').length;
  const totalNonCompliant = details.filter((d) => d.answer === 'Tidak Patuh').length;
  const totalNeedsImprovement = details.filter((d) => d.answer === 'Perlu Perbaikan').length;
  const totalApplicable = totalCompliant + totalNonCompliant + totalNeedsImprovement;

  const complianceRate =
    details.length > 0
      ? totalApplicable > 0
        ? Math.round((totalCompliant / totalApplicable) * 1000) / 10
        : 0
      : typeof raw.complianceRate === 'number'
      ? raw.complianceRate
      : 0;

  return {
    ...raw,
    details,
    totalCompliant: details.length > 0 ? totalCompliant : raw.totalCompliant ?? 0,
    totalFindings: details.length > 0 ? totalNonCompliant : raw.totalFindings ?? 0,
    totalNeedsImprovement: details.length > 0 ? totalNeedsImprovement : raw.totalNeedsImprovement ?? 0,
    totalApplicable: details.length > 0 ? totalApplicable : raw.totalApplicable ?? 0,
    complianceRate,
  };
}

let memoryDb: PersistedDatabase | null = null;

export function loadDatabase(): PersistedDatabase {
  if (memoryDb) return memoryDb;
  try {
    const sourceFile = fs.existsSync(DB_FILE)
      ? DB_FILE
      : IS_VERCEL && fs.existsSync(SEED_DB_FILE)
      ? SEED_DB_FILE
      : '';
    if (sourceFile) {
      const raw = fs.readFileSync(sourceFile, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<PersistedDatabase>;
      const units = (Array.isArray(parsed.units) && parsed.units.length > 0
        ? parsed.units
        : createInitialMasterUnits()
      ).map((u) => ({
        ...u,
        unitType: u.unitType || inferUnitType(u.name),
      }));

      const rawSettings: Partial<AppSettings> = parsed.settings ?? {};
      const defaultSettings = createDefaultSettings();
      const upgradedHospitalName =
        !rawSettings.hospitalName || rawSettings.hospitalName === 'Rumah Sakit Umum — Komite PPI'
          ? defaultSettings.hospitalName
          : rawSettings.hospitalName;

      memoryDb = {
        users: Array.isArray(parsed.users) ? parsed.users : [],
        units,
        categories:
          Array.isArray(parsed.categories) && parsed.categories.length > 0
            ? parsed.categories
            : createInitialCategories(),
        checklists:
          Array.isArray(parsed.checklists) && parsed.checklists.length > 0
            ? parsed.checklists
            : createInitialChecklists(),
        audits: Array.isArray(parsed.audits) ? parsed.audits.map(normalizeLoadedAudit) : [],
        logs: Array.isArray(parsed.logs) ? parsed.logs : [],
        settings: {
          ...defaultSettings,
          ...rawSettings,
          hospitalName: upgradedHospitalName,
          gasWebAppUrl: (
            rawSettings.gasWebAppUrl !== undefined
              ? rawSettings.gasWebAppUrl
              : process.env.GAS_WEB_APP_URL || ''
          ).trim(),
          documentPortalAccess: {
            ...createDefaultDocumentPortalAccess(),
            ...(rawSettings.documentPortalAccess ?? {}),
          },
        },
        authConfig:
          parsed.authConfig?.pinHash && parsed.authConfig?.pinSalt
            ? parsed.authConfig
            : {
                pinHash: DEFAULT_PIN_HASH,
                pinSalt: DEFAULT_PIN_SALT,
              },
        activeSessions: Array.isArray(parsed.activeSessions) ? parsed.activeSessions : [],
        documentLogs: Array.isArray(parsed.documentLogs)
          ? parsed.documentLogs
          : createInitialDocumentLogs(),
        savedDocuments: Array.isArray(parsed.savedDocuments)
          ? parsed.savedDocuments
          : createInitialSavedDocuments(),
        blockedEmails: Array.isArray(parsed.blockedEmails) ? parsed.blockedEmails : [],
      };
    } else {
      memoryDb = createEmptyDatabase();
    }
  } catch {
    memoryDb = createEmptyDatabase();
  }

  // Ensure standard PPI staff accounts exist (non-destructive: only adds missing usernames)
  let seededStaffAdded = false;
  const existingUsernames = new Set(memoryDb.users.map((u) => u.username.toLowerCase()));
  for (const staff of createInitialStaffUsers()) {
    if (!existingUsernames.has(staff.username.toLowerCase())) {
      memoryDb.users.push(staff);
      existingUsernames.add(staff.username.toLowerCase());
      seededStaffAdded = true;
    }
  }
  if (seededStaffAdded) {
    saveDatabase(memoryDb);
  }

  // If ADMIN_INITIAL_PASSWORD is configured in server environment, ensure env-configured super_admin exists & overrides fallback
  const envAdminPass = (process.env.ADMIN_INITIAL_PASSWORD ?? '').trim();
  if (envAdminPass.length >= 6) {
    const existingAdmin = memoryDb.users.find((u) => u.username.toLowerCase() === 'admin');
    const { hash, salt } = hashPassword(envAdminPass);
    if (!existingAdmin) {
      memoryDb.users.push({
        id: 'USR-ADMIN-001',
        username: 'admin',
        fullName: 'Super Admin Komite PPI',
        role: 'super_admin',
        unit: 'Komite PPI',
        email: 'admin.ppi@mayapadahospital.com',
        active: true,
        createdAt: new Date().toISOString(),
        passwordHash: hash,
        passwordSalt: salt,
      });
    } else {
      existingAdmin.passwordHash = hash;
      existingAdmin.passwordSalt = salt;
      existingAdmin.role = 'super_admin';
      existingAdmin.active = true;
    }
    saveDatabase(memoryDb);
  }

  return memoryDb;
}

export function saveDatabase(db: PersistedDatabase): void {
  memoryDb = db;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2), 'utf-8');
  } catch (err) {
    console.error('Failed to persist PPI database file:', err);
  }
}

export function appendLog(
  db: PersistedDatabase,
  actor: { id: string; username: string; role: UserRole },
  action: string,
  entityType: string,
  entityId: string,
  details: string
): ActivityLogRecord {
  const entry: ActivityLogRecord = {
    id: `LOG-${Date.now()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
    timestamp: new Date().toISOString(),
    userId: actor.id,
    username: actor.username,
    role: actor.role,
    action,
    entityType,
    entityId,
    details,
  };
  db.logs.unshift(entry);
  if (db.logs.length > 600) {
    db.logs = db.logs.slice(0, 600);
  }
  return entry;
}

export function generateAuditNumber(db: PersistedDatabase, auditDate: string): string {
  const cleanDate = (auditDate || new Date().toISOString().slice(0, 10)).replace(/-/g, '');
  const prefix = `PPI-${cleanDate.slice(0, 6)}-`;
  const existing = db.audits
    .map((a) => a.auditNumber)
    .filter((n) => n.startsWith(prefix))
    .map((n) => parseInt(n.slice(prefix.length), 10))
    .filter((num) => Number.isFinite(num));
  const nextSeq = existing.length > 0 ? Math.max(...existing) + 1 : 1;
  return `${prefix}${String(nextSeq).padStart(4, '0')}`;
}

export function verifyAccessPin(pin: string): boolean {
  if (typeof pin !== 'string' || !/^\d{6}$/.test(pin)) {
    return false;
  }
  const envPin = (process.env.PPI_LOGIN_PIN ?? '').trim();
  if (/^\d{6}$/.test(envPin)) {
    try {
      const a = Buffer.from(pin, 'utf-8');
      const b = Buffer.from(envPin, 'utf-8');
      return a.length === b.length && crypto.timingSafeEqual(a, b);
    } catch {
      return false;
    }
  }
  const db = loadDatabase();
  const pinHash = db.authConfig?.pinHash || DEFAULT_PIN_HASH;
  const pinSalt = db.authConfig?.pinSalt || DEFAULT_PIN_SALT;
  return verifyPassword(pin, pinHash, pinSalt);
}

// Persistent hashed session store (only SHA-256 token hashes are stored on disk, never raw tokens)
let sessionCache: Map<string, PersistedSessionRecord> | null = null;

export function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function loadSessionCache(): Map<string, PersistedSessionRecord> {
  if (sessionCache) return sessionCache;
  const map = new Map<string, PersistedSessionRecord>();
  const now = Date.now();
  try {
    if (fs.existsSync(SESSIONS_FILE)) {
      const raw = fs.readFileSync(SESSIONS_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as PersistedSessionRecord[];
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (item?.tokenHash && item?.userId && typeof item.expiresAt === 'number' && item.expiresAt > now) {
            map.set(item.tokenHash, item);
          }
        }
      }
    }
  } catch {
    // start fresh if session file is unreadable
  }
  sessionCache = map;
  return map;
}

function persistSessionCache(map: Map<string, PersistedSessionRecord>): void {
  const now = Date.now();
  const active: PersistedSessionRecord[] = [];
  for (const [key, val] of map.entries()) {
    if (val.expiresAt > now) {
      active.push(val);
    } else {
      map.delete(key);
    }
  }
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(SESSIONS_FILE, JSON.stringify(active, null, 2), 'utf-8');
  } catch (err) {
    console.error('Failed to persist session cache:', err);
  }
}

export function saveSessionRecord(
  token: string,
  userId: string,
  authMethod: 'google' | 'pin' | 'password',
  expiresAt: number
): void {
  const map = loadSessionCache();
  const tokenHash = hashSessionToken(token);
  map.set(tokenHash, { tokenHash, userId, authMethod, expiresAt });
  persistSessionCache(map);
}

export function getSessionRecord(token: string): PersistedSessionRecord | null {
  const map = loadSessionCache();
  const tokenHash = hashSessionToken(token);
  const rec = map.get(tokenHash);
  if (!rec) return null;
  if (Date.now() > rec.expiresAt) {
    map.delete(tokenHash);
    persistSessionCache(map);
    return null;
  }
  return rec;
}

// Revoked token hash cache (supports immediate server-side logout even for stateless signed tokens)
let revokedCache: Map<string, number> | null = null;

function loadRevokedCache(): Map<string, number> {
  if (revokedCache) return revokedCache;
  const map = new Map<string, number>();
  const now = Date.now();
  try {
    if (fs.existsSync(REVOKED_SESSIONS_FILE)) {
      const raw = fs.readFileSync(REVOKED_SESSIONS_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as Array<{ tokenHash: string; expiresAt: number }>;
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (item?.tokenHash && typeof item.expiresAt === 'number' && item.expiresAt > now) {
            map.set(item.tokenHash, item.expiresAt);
          }
        }
      }
    }
  } catch {
    // ignore unreadable cache
  }
  revokedCache = map;
  return map;
}

function persistRevokedCache(map: Map<string, number>): void {
  const now = Date.now();
  const active: Array<{ tokenHash: string; expiresAt: number }> = [];
  for (const [tokenHash, expiresAt] of map.entries()) {
    if (expiresAt > now) {
      active.push({ tokenHash, expiresAt });
    } else {
      map.delete(tokenHash);
    }
  }
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(REVOKED_SESSIONS_FILE, JSON.stringify(active, null, 2), 'utf-8');
  } catch {
    // ignore persistence errors on ephemeral serverless fs
  }
}

export function isSessionTokenRevoked(token: string): boolean {
  const map = loadRevokedCache();
  const tokenHash = hashSessionToken(token);
  const exp = map.get(tokenHash);
  if (!exp) return false;
  if (Date.now() > exp) {
    map.delete(tokenHash);
    return false;
  }
  return true;
}

export function isSessionIdRevoked(sessionId: string): boolean {
  if (!sessionId) return false;
  const map = loadRevokedCache();
  const key = `sid:${sessionId}`;
  const exp = map.get(key);
  if (!exp) return false;
  if (Date.now() > exp) {
    map.delete(key);
    return false;
  }
  return true;
}

export function revokeSessionId(
  sessionId: string,
  expiresAt = Date.now() + 1000 * 60 * 60 * 24 * 7
): void {
  if (!sessionId) return;
  const rev = loadRevokedCache();
  rev.set(`sid:${sessionId}`, expiresAt);
  persistRevokedCache(rev);
}

export function revokeSessionToken(token: string, expiresAt = Date.now() + 1000 * 60 * 60 * 24 * 7): void {
  const map = loadSessionCache();
  const tokenHash = hashSessionToken(token);
  if (map.delete(tokenHash)) {
    persistSessionCache(map);
  }
  const rev = loadRevokedCache();
  rev.set(tokenHash, expiresAt);
  persistRevokedCache(rev);
}

export function revokeSessionsByUserId(userId: string, exceptToken?: string): void {
  const map = loadSessionCache();
  const exceptHash = exceptToken ? hashSessionToken(exceptToken) : '';
  const rev = loadRevokedCache();
  let changed = false;
  let revChanged = false;
  for (const [key, rec] of map.entries()) {
    if (rec.userId === userId && key !== exceptHash) {
      map.delete(key);
      rev.set(key, rec.expiresAt);
      changed = true;
      revChanged = true;
    }
  }
  if (changed) {
    persistSessionCache(map);
  }
  if (revChanged) {
    persistRevokedCache(rev);
  }
}
