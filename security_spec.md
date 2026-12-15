# PPI Audit Supervisi — Firestore Security Specification

## 1. Data Invariants
1. **Default-Deny Baseline**: Every unspecified Firestore path is denied (`allow read, write: if false`).
2. **Verified Identity**: Every authenticated read/write requires `request.auth != null && request.auth.token.email_verified == true`.
3. **Strict Ownership & Admin Tiers**:
   - Standard verified staff can only read, list, create, and update their own documents (`ownerUid == request.auth.uid`).
   - Admins are determined exclusively via verified admin allowlist emails (`jimmyjuan0305@gmail.com`, `tristaandinii@gmail.com`) or a trusted `/admins/{uid}` document — never client claims.
4. **Immutable Identity & Server Timestamps**:
   - `ownerUid` and `createdAt` cannot change after creation.
   - `createdAt == request.time` on create; `updatedAt == request.time` on create and update.
5. **Terminal State Locking**:
   - Once an audit has `status == 'Terkirim'`, non-admins cannot alter audit content fields; only follow-up updates (`followUpStatus`, `repairNotes`, `repairNotesList`, `repairPhotoDataUrl`, `repairPhotoCaption`, `updatedAtIso`, `updatedAt`) or Admin overrides are permitted.
6. **Bounded Arrays & Strict String Sizes**:
   - `findingsList`, `recommendationsList`, `repairNotesList` are capped at `<= 10` elements with first-element type checks.
   - Every string field enforces explicit `.size()` bounds; every document ID enforces `^[a-zA-Z0-9_\-]+$` (`<= 128` chars).
7. **PII Isolation**:
   - `/document_logs` contains `user_email`; read/list access is strictly restricted to `isAdmin()` or `resource.data.ownerUid == request.auth.uid`.

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Return `PERMISSION_DENIED`)
1. **Unauthenticated Read on `/audits/{id}`**: Request without `request.auth` attempting `get` or `list`.
2. **Unverified Email Admin Spoof**: `request.auth.token.email == 'jimmyjuan0305@gmail.com'` with `email_verified == false` attempting `get` on `/audits/AUD-001`.
3. **Identity Spoofing on Create**: User `uid-A` creating `/audits/AUD-999` with `ownerUid: "uid-B"`.
4. **Shadow Field Injection on Create**: Creating `/audits/AUD-999` with extra undeclared field `isApproved: true`.
5. **Client-Forged Timestamp**: Creating `/audits/AUD-999` with `createdAt: "2020-01-01T00:00:00Z"` instead of `serverTimestamp()` (`request.time`).
6. **Path ID Poisoning**: Creating `/audits/../../evil$id` or a 200-character ID violating `isValidId()`.
7. **Unbounded Array Resource Exhaustion**: Creating `/audits/AUD-999` with `findingsList` containing 11 items (`> 10`).
8. **Terminal State Tampering**: Non-admin owner modifying `findingsSummary` on an audit whose `existing().status == 'Terkirim'`.
9. **Immutable Owner Tampering**: Updating `/saved_documents/DOC-001` to reassign `ownerUid` to another UID.
10. **PII Cross-User Read on `/document_logs`**: Non-admin `uid-A` reading `/document_logs/LOG-002` owned by `uid-B`.
11. **Log Tampering**: Non-admin or admin attempting `update` on immutable `/document_logs/LOG-001`.
12. **Self-Privilege Escalation**: Non-admin user creating `/admins/{ownUid}` to grant themselves `super_admin`.
