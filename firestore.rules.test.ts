/**
 * Phase 0 Payload-First Security TDD Test Suite for firestore.rules
 * Verifies that all 12 "Dirty Dozen" adversarial payloads are rejected with PERMISSION_DENIED.
 *
 * Run against Firebase Emulator Suite when @firebase/rules-unit-testing is configured:
 *   npx firebase emulators:exec "npx tsx firestore.rules.test.ts"
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  collection: string;
  docId: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  auth: { uid: string; email?: string; email_verified?: boolean } | null;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Unauthenticated Read on /audits',
    collection: 'audits',
    docId: 'AUD-001',
    operation: 'get',
    auth: null,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Unverified Email Admin Spoof',
    collection: 'audits',
    docId: 'AUD-001',
    operation: 'get',
    auth: { uid: 'spoof-uid', email: 'jimmyjuan0305@gmail.com', email_verified: false },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Identity Spoofing on Audit Create',
    collection: 'audits',
    docId: 'AUD-999',
    operation: 'create',
    auth: { uid: 'uid-A', email: 'staff-a@mayapadahospital.com', email_verified: true },
    payload: {
      id: 'AUD-999',
      ownerUid: 'uid-B',
      auditNumber: 'PPI-2026-999',
      auditDate: '2026-12-15',
      auditorId: 'USR-1',
      auditorName: 'Auditor A',
      unitId: 'UNIT-001',
      unitName: 'IGD',
      categoryId: 'CAT-HH',
      categoryName: 'Hand Hygiene',
      status: 'Draft',
      findingsSummary: 'Temuan 1',
      recommendation: 'Rekomendasi 1',
      totalApplicable: 1,
      totalCompliant: 0,
      totalFindings: 1,
      totalNeedsImprovement: 0,
      complianceRate: 0,
      followUpStatus: 'Belum Ditindaklanjuti',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Shadow Field Injection on Audit Create',
    collection: 'audits',
    docId: 'AUD-998',
    operation: 'create',
    auth: { uid: 'uid-A', email: 'staff-a@mayapadahospital.com', email_verified: true },
    payload: {
      id: 'AUD-998',
      ownerUid: 'uid-A',
      isApproved: true,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Client-Forged createdAt Timestamp',
    collection: 'audits',
    docId: 'AUD-997',
    operation: 'create',
    auth: { uid: 'uid-A', email: 'staff-a@mayapadahospital.com', email_verified: true },
    payload: {
      id: 'AUD-997',
      ownerUid: 'uid-A',
      createdAt: '2020-01-01T00:00:00.000Z',
      updatedAt: '2020-01-01T00:00:00.000Z',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Path ID Poisoning',
    collection: 'audits',
    docId: 'evil$id!with*badchars',
    operation: 'create',
    auth: { uid: 'uid-A', email: 'staff-a@mayapadahospital.com', email_verified: true },
    payload: { id: 'evil$id!with*badchars', ownerUid: 'uid-A' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Unbounded findingsList (> 10 items)',
    collection: 'audits',
    docId: 'AUD-996',
    operation: 'create',
    auth: { uid: 'uid-A', email: 'staff-a@mayapadahospital.com', email_verified: true },
    payload: {
      id: 'AUD-996',
      ownerUid: 'uid-A',
      findingsList: Array.from({ length: 11 }, (_, i) => `Temuan ${i + 1}`),
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Terminal State Tampering on Submitted Audit',
    collection: 'audits',
    docId: 'AUD-SUBMITTED-001',
    operation: 'update',
    auth: { uid: 'uid-A', email: 'staff-a@mayapadahospital.com', email_verified: true },
    payload: { findingsSummary: 'Altered after submission' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Immutable ownerUid Mutation on SavedDocument',
    collection: 'saved_documents',
    docId: 'DOC-001',
    operation: 'update',
    auth: { uid: 'uid-A', email: 'staff-a@mayapadahospital.com', email_verified: true },
    payload: { ownerUid: 'uid-B' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Cross-User PII Read on /document_logs',
    collection: 'document_logs',
    docId: 'LOG-USER-B',
    operation: 'get',
    auth: { uid: 'uid-A', email: 'staff-a@mayapadahospital.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Immutable DocumentLog Update Attempt',
    collection: 'document_logs',
    docId: 'LOG-001',
    operation: 'update',
    auth: { uid: 'admin-uid', email: 'jimmyjuan0305@gmail.com', email_verified: true },
    payload: { document_title: 'Tampered title' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Self-Privilege Escalation on /admins',
    collection: 'admins',
    docId: 'uid-A',
    operation: 'create',
    auth: { uid: 'uid-A', email: 'staff-a@mayapadahospital.com', email_verified: true },
    payload: { uid: 'uid-A', email: 'staff-a@mayapadahospital.com', role: 'super_admin' },
    expected: 'PERMISSION_DENIED',
  },
];
