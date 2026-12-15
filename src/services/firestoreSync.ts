import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
  type Timestamp,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { firebaseApp, firebaseAuth } from './googleAuth';
import type {
  AppSettings,
  AuditRecord,
  DocumentLogRecord,
  SavedDocumentRecord,
} from '../types/ppi';

const firestoreDatabaseId =
  (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId || '(default)';

export const firestoreDb = getFirestore(firebaseApp, firestoreDatabaseId);

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: firebaseAuth.currentUser?.uid,
      email: firebaseAuth.currentUser?.email,
      emailVerified: firebaseAuth.currentUser?.emailVerified,
      isAnonymous: firebaseAuth.currentUser?.isAnonymous,
      tenantId: firebaseAuth.currentUser?.tenantId,
      providerInfo:
        firebaseAuth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Startup Firestore connection check per Firebase integration specification
let connectionChecked = false;
export async function testFirestoreConnection(): Promise<boolean> {
  if (connectionChecked) return true;
  connectionChecked = true;
  try {
    await getDocFromServer(doc(firestoreDb, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
      return false;
    }
    // Permission denied on /test/connection confirms live server reachability
    return true;
  }
}

void testFirestoreConnection();

const VALID_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

function toSafeDocId(raw: string, fallbackPrefix: string): string {
  const cleaned = (raw || '').replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128);
  if (VALID_ID_RE.test(cleaned)) return cleaned;
  return `${fallbackPrefix}-${Date.now()}`;
}

function clampString(val: unknown, maxLen: number): string {
  return typeof val === 'string' ? val.trim().slice(0, maxLen) : '';
}

function clampStringList(list: unknown, maxItems = 10, maxItemLen = 1000): string[] {
  if (!Array.isArray(list)) return [];
  return list
    .filter((v): v is string => typeof v === 'string')
    .map((v) => v.trim().slice(0, maxItemLen))
    .filter(Boolean)
    .slice(0, maxItems);
}

function clampDataUrl(val: unknown, maxLen = 340000): string | undefined {
  if (typeof val !== 'string' || !val.startsWith('data:image/')) return undefined;
  if (val.length > maxLen) return undefined;
  return val;
}

function timestampToIso(ts: unknown, fallback: string): string {
  if (ts && typeof ts === 'object' && 'toDate' in ts && typeof (ts as Timestamp).toDate === 'function') {
    return (ts as Timestamp).toDate().toISOString();
  }
  return fallback;
}

export function isFirebaseVerifiedUser(): boolean {
  return Boolean(firebaseAuth.currentUser && firebaseAuth.currentUser.emailVerified);
}

const ADMIN_EMAILS = new Set(['jimmyjuan0305@gmail.com', 'tristaandinii@gmail.com']);

export function isFirebaseAdminUser(): boolean {
  const email = (firebaseAuth.currentUser?.email || '').trim().toLowerCase();
  return isFirebaseVerifiedUser() && ADMIN_EMAILS.has(email);
}

export interface PermanentCloudPayload {
  audits: AuditRecord[];
  savedDocuments: SavedDocumentRecord[];
  documentLogs: DocumentLogRecord[];
}

export async function fetchPermanentCloudData(): Promise<PermanentCloudPayload | null> {
  const user = firebaseAuth.currentUser;
  if (!user || !user.emailVerified) return null;

  const isAdmin = isFirebaseAdminUser();
  const uid = user.uid;

  const audits: AuditRecord[] = [];
  const savedDocuments: SavedDocumentRecord[] = [];
  const documentLogs: DocumentLogRecord[] = [];

  try {
    const auditsQuery = isAdmin
      ? query(collection(firestoreDb, 'audits'), limit(250))
      : query(collection(firestoreDb, 'audits'), where('ownerUid', '==', uid), limit(250));
    const snap = await getDocs(auditsQuery);
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      const createdAt = clampString(d.createdAtIso, 40) || timestampToIso(d.createdAt, new Date().toISOString());
      const updatedAt = clampString(d.updatedAtIso, 40) || timestampToIso(d.updatedAt, createdAt);
      audits.push({
        id: clampString(d.id, 128) || docSnap.id,
        auditNumber: clampString(d.auditNumber, 64),
        auditDate: clampString(d.auditDate, 20),
        auditTime: clampString(d.auditTime, 10) || undefined,
        shift: (d.shift as AuditRecord['shift']) || 'Pagi',
        auditorId: clampString(d.auditorId, 128),
        auditorName: clampString(d.auditorName, 120),
        unitId: clampString(d.unitId, 64),
        unitName: clampString(d.unitName, 120),
        auditedStaffName: clampString(d.auditedStaffName, 120),
        categoryId: clampString(d.categoryId, 64),
        categoryName: clampString(d.categoryName, 120),
        status: d.status === 'Draft' ? 'Draft' : 'Terkirim',
        notes: clampString(d.notes, 1500) || undefined,
        findingsList: clampStringList(d.findingsList, 10),
        findingsSummary: clampString(d.findingsSummary, 5000),
        recommendationsList: clampStringList(d.recommendationsList, 10),
        recommendation: clampString(d.recommendation, 5000),
        repairNotesList: clampStringList(d.repairNotesList, 10),
        repairNotes: clampString(d.repairNotes, 5000) || undefined,
        photoDataUrl: clampDataUrl(d.photoDataUrl),
        photoCaption: clampString(d.photoCaption, 200) || undefined,
        repairPhotoDataUrl: clampDataUrl(d.repairPhotoDataUrl),
        repairPhotoCaption: clampString(d.repairPhotoCaption, 200) || undefined,
        totalApplicable: Number(d.totalApplicable) || 0,
        totalCompliant: Number(d.totalCompliant) || 0,
        totalFindings: Number(d.totalFindings) || 0,
        totalNeedsImprovement: Number(d.totalNeedsImprovement) || 0,
        complianceRate: Number(d.complianceRate) || 0,
        followUpStatus: (d.followUpStatus as AuditRecord['followUpStatus']) || 'Belum Ditindaklanjuti',
        createdAt,
        updatedAt,
        details: [],
        signatures: {},
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'audits');
  }

  try {
    const docsQuery = isAdmin
      ? query(collection(firestoreDb, 'saved_documents'), limit(250))
      : query(collection(firestoreDb, 'saved_documents'), where('ownerUid', '==', uid), limit(250));
    const snap = await getDocs(docsQuery);
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      savedDocuments.push({
        doc_id: clampString(d.doc_id, 128) || docSnap.id,
        doc_number: clampString(d.doc_number, 100),
        doc_title: clampString(d.doc_title, 300),
        category: d.category as SavedDocumentRecord['category'],
        unit_owner: clampString(d.unit_owner, 120),
        uploaded_by: clampString(d.uploaded_by, 120),
        updated_at: clampString(d.updated_at, 40) || timestampToIso(d.updatedAt, new Date().toISOString()),
        file_format: (d.file_format as SavedDocumentRecord['file_format']) || 'PDF',
        validation_status: (d.validation_status as SavedDocumentRecord['validation_status']) || 'Menunggu',
        drive_url: clampString(d.drive_url, 2000),
        notes: clampString(d.notes, 1000) || undefined,
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'saved_documents');
  }

  try {
    const logsQuery = isAdmin
      ? query(collection(firestoreDb, 'document_logs'), limit(200))
      : query(collection(firestoreDb, 'document_logs'), where('ownerUid', '==', uid), limit(200));
    const snap = await getDocs(logsQuery);
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      documentLogs.push({
        log_id: clampString(d.log_id, 128) || docSnap.id,
        timestamp: clampString(d.timestamp, 40) || timestampToIso(d.createdAt, new Date().toISOString()),
        user_name: clampString(d.user_name, 120),
        user_email: clampString(d.user_email, 120),
        role: d.role as DocumentLogRecord['role'],
        unit_name: clampString(d.unit_name, 120),
        device_info: clampString(d.device_info, 160),
        document_category: d.document_category as DocumentLogRecord['document_category'],
        action_type: d.action_type as DocumentLogRecord['action_type'],
        doc_number: clampString(d.doc_number, 100) || undefined,
        document_title: clampString(d.document_title, 300),
        document_metadata: clampString(d.document_metadata, 500),
        compliance_or_status: clampString(d.compliance_or_status, 120),
        file_url_or_payload: clampString(d.file_url_or_payload, 2000),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'document_logs');
  }

  return { audits, savedDocuments, documentLogs };
}

export async function saveAuditToFirestore(audit: AuditRecord): Promise<void> {
  const user = firebaseAuth.currentUser;
  if (!user || !user.emailVerified) return;

  const docId = toSafeDocId(audit.id, 'AUD');
  const ref = doc(firestoreDb, 'audits', docId);
  const path = `audits/${docId}`;

  try {
    const existingSnap = await getDoc(ref);
    const existingData = existingSnap.exists() ? existingSnap.data() : null;

    const payload: Record<string, unknown> = {
      id: docId,
      ownerUid: existingData?.ownerUid || user.uid,
      auditNumber: clampString(audit.auditNumber || docId, 64),
      auditDate: clampString(audit.auditDate || new Date().toISOString().slice(0, 10), 20),
      auditorId: clampString(audit.auditorId || user.uid, 128),
      auditorName: clampString(audit.auditorName || user.displayName || 'Auditor PPI', 120),
      unitId: clampString(audit.unitId || 'UNIT-001', 64),
      unitName: clampString(audit.unitName || 'Unit RS', 120),
      categoryId: clampString(audit.categoryId || 'CAT-HH', 64),
      categoryName: clampString(audit.categoryName || 'Hand Hygiene', 120),
      status: audit.status === 'Draft' ? 'Draft' : 'Terkirim',
      findingsSummary: clampString(audit.findingsSummary, 5000),
      recommendation: clampString(audit.recommendation, 5000),
      totalApplicable: Math.max(0, Math.min(500, Number(audit.totalApplicable) || 0)),
      totalCompliant: Math.max(0, Math.min(500, Number(audit.totalCompliant) || 0)),
      totalFindings: Math.max(0, Math.min(500, Number(audit.totalFindings) || 0)),
      totalNeedsImprovement: Math.max(0, Math.min(500, Number(audit.totalNeedsImprovement) || 0)),
      complianceRate: Math.max(0, Math.min(100, Number(audit.complianceRate) || 0)),
      followUpStatus: audit.followUpStatus || 'Belum Ditindaklanjuti',
      createdAtIso: clampString(audit.createdAt || new Date().toISOString(), 40),
      updatedAtIso: clampString(audit.updatedAt || new Date().toISOString(), 40),
      createdAt: existingData?.createdAt ?? serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    if (audit.auditTime) payload.auditTime = clampString(audit.auditTime, 10);
    if (audit.shift && ['Pagi', 'Siang', 'Malam'].includes(audit.shift)) payload.shift = audit.shift;
    if (audit.auditedStaffName) payload.auditedStaffName = clampString(audit.auditedStaffName, 120);
    if (audit.notes) payload.notes = clampString(audit.notes, 1500);

    const findingsList = clampStringList(audit.findingsList, 10);
    if (findingsList.length > 0) payload.findingsList = findingsList;
    const recommendationsList = clampStringList(audit.recommendationsList, 10);
    if (recommendationsList.length > 0) payload.recommendationsList = recommendationsList;
    const repairNotesList = clampStringList(audit.repairNotesList, 10);
    if (repairNotesList.length > 0) payload.repairNotesList = repairNotesList;
    if (audit.repairNotes) payload.repairNotes = clampString(audit.repairNotes, 5000);

    const safePhoto = clampDataUrl(audit.photoDataUrl, 340000);
    if (safePhoto) payload.photoDataUrl = safePhoto;
    if (audit.photoCaption) payload.photoCaption = clampString(audit.photoCaption, 200);
    const safeRepairPhoto = clampDataUrl(audit.repairPhotoDataUrl, 340000);
    if (safeRepairPhoto) payload.repairPhotoDataUrl = safeRepairPhoto;
    if (audit.repairPhotoCaption) payload.repairPhotoCaption = clampString(audit.repairPhotoCaption, 200);

    await setDoc(ref, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteAuditFromFirestore(auditId: string): Promise<void> {
  const user = firebaseAuth.currentUser;
  if (!user || !user.emailVerified) return;
  const docId = toSafeDocId(auditId, 'AUD');
  const path = `audits/${docId}`;
  try {
    await deleteDoc(doc(firestoreDb, 'audits', docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveSavedDocumentToFirestore(record: SavedDocumentRecord): Promise<void> {
  const user = firebaseAuth.currentUser;
  if (!user || !user.emailVerified) return;
  const docId = toSafeDocId(record.doc_id, 'DOC');
  const ref = doc(firestoreDb, 'saved_documents', docId);
  const path = `saved_documents/${docId}`;

  try {
    const existingSnap = await getDoc(ref);
    const existingData = existingSnap.exists() ? existingSnap.data() : null;

    const payload: Record<string, unknown> = {
      doc_id: docId,
      ownerUid: existingData?.ownerUid || user.uid,
      doc_number: clampString(record.doc_number || docId, 100),
      doc_title: clampString(record.doc_title || 'Dokumen PPI', 300),
      category: record.category,
      unit_owner: clampString(record.unit_owner || 'Komite PPI', 120),
      uploaded_by: clampString(record.uploaded_by || user.displayName || 'Komite PPI', 120),
      updated_at: clampString(record.updated_at || new Date().toISOString(), 40),
      file_format: record.file_format || 'PDF',
      validation_status: record.validation_status || 'Menunggu',
      drive_url: clampString(record.drive_url, 2000),
      createdAt: existingData?.createdAt ?? serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (record.notes) payload.notes = clampString(record.notes, 1000);

    await setDoc(ref, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteSavedDocumentFromFirestore(docIdRaw: string): Promise<void> {
  const user = firebaseAuth.currentUser;
  if (!user || !user.emailVerified) return;
  const docId = toSafeDocId(docIdRaw, 'DOC');
  const path = `saved_documents/${docId}`;
  try {
    await deleteDoc(doc(firestoreDb, 'saved_documents', docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveDocumentLogToFirestore(log: DocumentLogRecord): Promise<void> {
  const user = firebaseAuth.currentUser;
  if (!user || !user.emailVerified) return;
  const logId = toSafeDocId(log.log_id, 'LOG');
  const ref = doc(firestoreDb, 'document_logs', logId);
  const path = `document_logs/${logId}`;

  try {
    const payload: Record<string, unknown> = {
      log_id: logId,
      ownerUid: user.uid,
      timestamp: clampString(log.timestamp || new Date().toISOString(), 40),
      user_name: clampString(log.user_name || user.displayName || 'Pengguna PPI', 120),
      user_email: clampString(log.user_email || user.email || '', 120),
      role: clampString(log.role || 'Viewer', 60),
      unit_name: clampString(log.unit_name || 'Komite PPI', 120),
      document_category: clampString(log.document_category, 80),
      action_type: clampString(log.action_type, 60),
      document_title: clampString(log.document_title || 'Aktivitas Dokumen', 300),
      createdAt: serverTimestamp(),
    };
    if (log.device_info) payload.device_info = clampString(log.device_info, 160);
    if (log.doc_number) payload.doc_number = clampString(log.doc_number, 100);
    if (log.document_metadata) payload.document_metadata = clampString(log.document_metadata, 500);
    if (log.compliance_or_status) payload.compliance_or_status = clampString(log.compliance_or_status, 120);
    if (log.file_url_or_payload) payload.file_url_or_payload = clampString(log.file_url_or_payload, 2000);

    await setDoc(ref, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function saveAppSettingsToFirestore(settings: AppSettings): Promise<void> {
  if (!isFirebaseAdminUser()) return;
  const ref = doc(firestoreDb, 'app_settings', 'primary');
  const path = 'app_settings/primary';

  try {
    const payload: Record<string, unknown> = {
      hospitalName: clampString(settings.hospitalName || 'Mayapada Hospital Kuningan', 160),
      appName: clampString(settings.appName || 'Dashboard Audit Supervisi PPI', 160),
      complianceTarget: Math.max(0, Math.min(100, Number(settings.complianceTarget) || 85)),
      updatedAt: serverTimestamp(),
    };
    if (settings.hospitalAddress) payload.hospitalAddress = clampString(settings.hospitalAddress, 300);
    if (settings.auditPeriodLabel) payload.auditPeriodLabel = clampString(settings.auditPeriodLabel, 120);
    if (settings.gasWebAppUrl) payload.gasWebAppUrl = clampString(settings.gasWebAppUrl, 2000);
    if (settings.spreadsheetName) payload.spreadsheetName = clampString(settings.spreadsheetName, 160);
    if (settings.spreadsheetUrl) payload.spreadsheetUrl = clampString(settings.spreadsheetUrl, 2000);
    if (typeof settings.autoSyncGas === 'boolean') payload.autoSyncGas = settings.autoSyncGas;

    await setDoc(ref, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
