/**
 * ============================================================================
 * MAYAPADA HOSPITAL KUNINGAN — DASHBOARD AUDIT SUPERVISI PPI
 * Google Apps Script Backend + Google Sheets Relational Database
 * ============================================================================
 * Sheets (12 Relational Tables):
 *   1. USERS
 *   2. UNITS
 *   3. CATEGORIES
 *   4. CHECKLIST
 *   5. AUDIT_HEADER
 *   6. AUDIT_DETAIL
 *   7. SIGNATURE
 *   8. FOLLOW_UP
 *   9. AUDIT_LOG
 *  10. ACTIVE_SESSIONS
 *  11. DOCUMENT_LOGS
 *  12. SAVED_DOCUMENTS
 * ============================================================================
 */

var SHEET_SCHEMAS = {
  USERS: ['id', 'username', 'fullName', 'role', 'unit', 'email', 'active', 'passwordHash', 'passwordSalt', 'createdAt', 'lastLoginAt'],
  UNITS: ['id', 'code', 'name', 'unitType', 'floorOrArea', 'picName', 'active'],
  CATEGORIES: ['id', 'code', 'name', 'description', 'active'],
  CHECKLIST: ['id', 'categoryId', 'code', 'question', 'standardRef', 'active', 'order'],
  AUDIT_HEADER: [
    'id', 'auditNumber', 'auditDate', 'auditTime', 'shift', 'auditorId', 'auditorName',
    'unitId', 'unitName', 'auditedStaffName', 'categoryId', 'categoryName', 'status',
    'notes', 'findingsSummary', 'recommendation', 'photoDataUrl', 'photoCaption',
    'repairNotes', 'repairPhotoDataUrl', 'repairPhotoCaption',
    'totalApplicable', 'totalCompliant', 'totalFindings', 'totalNeedsImprovement',
    'complianceRate', 'followUpStatus', 'createdAt', 'updatedAt'
  ],
  AUDIT_DETAIL: ['id', 'auditId', 'checklistId', 'categoryId', 'question', 'answer', 'note', 'finding', 'recommendation', 'photoDataUrl'],
  SIGNATURE: ['id', 'auditId', 'signerType', 'signerName', 'signerTitle', 'unitName', 'signedAt', 'signaturePng'],
  FOLLOW_UP: ['id', 'auditId', 'status', 'actionTaken', 'picName', 'targetDate', 'completedDate', 'evidencePhotoDataUrl', 'verifiedBy', 'verifiedAt', 'verificationNotes', 'updatedBy', 'updatedAt'],
  AUDIT_LOG: ['id', 'timestamp', 'userId', 'username', 'role', 'action', 'entityType', 'entityId', 'details'],
  ACTIVE_SESSIONS: ['session_id', 'user_id', 'user_name', 'user_email', 'role', 'unit_name', 'status', 'device_os', 'browser', 'current_page', 'last_active_at', 'created_at'],
  DOCUMENT_LOGS: ['log_id', 'timestamp', 'user_name', 'user_email', 'role', 'unit_name', 'device_info', 'document_category', 'action_type', 'doc_number', 'document_title', 'document_metadata', 'compliance_or_status', 'file_url_or_payload'],
  SAVED_DOCUMENTS: ['doc_id', 'doc_number', 'doc_title', 'category', 'unit_owner', 'uploaded_by', 'updated_at', 'file_format', 'validation_status', 'drive_url', 'notes']
};

function getSpreadsheet_() {
  return SpreadsheetApp.getActiveSpreadsheet();
}

function buildPullAllData_() {
  return {
    units: readSheetObjects_('UNITS'),
    categories: readSheetObjects_('CATEGORIES'),
    checklists: readSheetObjects_('CHECKLIST'),
    audits: readSheetObjects_('AUDIT_HEADER'),
    activeSessions: readSheetObjects_('ACTIVE_SESSIONS'),
    documentLogs: readSheetObjects_('DOCUMENT_LOGS'),
    savedDocuments: readSheetObjects_('SAVED_DOCUMENTS')
  };
}

function upsertByKey_(sheetName, keyField, record) {
  var rows = readSheetObjects_(sheetName);
  var keyVal = String(record[keyField] || '');
  var updated = false;
  rows = rows.map(function (r) {
    if (keyVal && String(r[keyField] || '') === keyVal) {
      updated = true;
      return record;
    }
    return r;
  });
  if (!updated) {
    rows.unshift(record);
  }
  writeSheetObjects_(sheetName, rows);
  return rows;
}

function doGet(e) {
  var action = e && e.parameter && e.parameter.action ? String(e.parameter.action) : '';
  if (action === 'test' || action === 'pull_all' || action === 'pull' || action === 'pull_sessions' || action === 'pull_documents') {
    var output = ContentService.createTextOutput();
    output.setMimeType(ContentService.MimeType.JSON);
    try {
      var expectedSecret = PropertiesService.getScriptProperties().getProperty('GAS_SYNC_SECRET') || '';
      var providedSecret = e && e.parameter && e.parameter.secret ? String(e.parameter.secret) : '';
      if (expectedSecret && providedSecret !== expectedSecret) {
        return output.setContent(JSON.stringify({ ok: false, error: 'Secret sinkronisasi tidak valid.' }));
      }
      var ss = getSpreadsheet_();
      setupDatabase();
      if (action === 'test') {
        return output.setContent(JSON.stringify({
          ok: true,
          spreadsheetName: ss.getName(),
          spreadsheetUrl: ss.getUrl(),
          counts: {
            activeSessions: readSheetObjects_('ACTIVE_SESSIONS').length,
            documentLogs: readSheetObjects_('DOCUMENT_LOGS').length,
            savedDocuments: readSheetObjects_('SAVED_DOCUMENTS').length
          },
          message: 'Koneksi aktif ke Spreadsheet "' + ss.getName() + '".'
        }));
      }
      if (action === 'pull_sessions') {
        return output.setContent(JSON.stringify({
          ok: true,
          spreadsheetName: ss.getName(),
          spreadsheetUrl: ss.getUrl(),
          data: { activeSessions: readSheetObjects_('ACTIVE_SESSIONS') }
        }));
      }
      if (action === 'pull_documents') {
        return output.setContent(JSON.stringify({
          ok: true,
          spreadsheetName: ss.getName(),
          spreadsheetUrl: ss.getUrl(),
          data: {
            documentLogs: readSheetObjects_('DOCUMENT_LOGS'),
            savedDocuments: readSheetObjects_('SAVED_DOCUMENTS')
          }
        }));
      }
      return output.setContent(JSON.stringify({
        ok: true,
        spreadsheetName: ss.getName(),
        spreadsheetUrl: ss.getUrl(),
        message: 'Data 12 sheet berhasil ditarik dari "' + ss.getName() + '".',
        data: buildPullAllData_()
      }));
    } catch (err) {
      return output.setContent(JSON.stringify({ ok: false, error: err && err.message ? err.message : String(err) }));
    }
  }
  return HtmlService.createTemplateFromFile('Index')
    .evaluate()
    .setTitle('Mayapada Hospital Kuningan — Dashboard Audit Supervisi PPI')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}

function hashPassword_(password, salt) {
  var s = salt || Utilities.getUuid().replace(/-/g, '');
  var digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s + '::' + password, Utilities.Charset.UTF_8);
  var hex = digest.map(function (b) {
    var v = (b < 0 ? b + 256 : b).toString(16);
    return v.length === 1 ? '0' + v : v;
  }).join('');
  return { hash: hex, salt: s };
}

function setupDatabase() {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var ss = getSpreadsheet_();
    var created = [];
    Object.keys(SHEET_SCHEMAS).forEach(function (name) {
      var sheet = ss.getSheetByName(name);
      var headers = SHEET_SCHEMAS[name];
      if (!sheet) {
        sheet = ss.insertSheet(name);
        sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
        sheet.getRange(1, 1, 1, headers.length)
          .setBackground('#064B78')
          .setFontColor('#FFFFFF')
          .setFontWeight('bold');
        sheet.setFrozenRows(1);
        created.push(name);
      } else if (sheet.getLastRow() === 0) {
        sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
        sheet.setFrozenRows(1);
      }
    });
    return {
      ok: true,
      spreadsheetName: ss.getName(),
      spreadsheetUrl: ss.getUrl(),
      createdSheets: created,
      message: 'Struktur 12 sheet relational PPI & Dokumen berhasil diverifikasi.'
    };
  } finally {
    lock.releaseLock();
  }
}

function readSheetObjects_(sheetName) {
  var ss = getSpreadsheet_();
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet || sheet.getLastRow() <= 1) return [];
  var values = sheet.getDataRange().getValues();
  var headers = values[0];
  var rows = [];
  for (var i = 1; i < values.length; i++) {
    var obj = {};
    for (var j = 0; j < headers.length; j++) {
      obj[String(headers[j])] = values[i][j];
    }
    rows.push(obj);
  }
  return rows;
}

function writeSheetObjects_(sheetName, records) {
  var ss = getSpreadsheet_();
  var headers = SHEET_SCHEMAS[sheetName];
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    setupDatabase();
    sheet = ss.getSheetByName(sheetName);
  }
  sheet.clearContents();
  sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
  if (records && records.length > 0) {
    var rows = records.map(function (rec) {
      return headers.map(function (h) {
        var val = rec[h];
        if (val === undefined || val === null) return '';
        if (typeof val === 'object') return JSON.stringify(val);
        return val;
      });
    });
    sheet.getRange(2, 1, rows.length, headers.length).setValues(rows);
  }
}

function appendSheetObject_(sheetName, record) {
  var ss = getSpreadsheet_();
  var headers = SHEET_SCHEMAS[sheetName];
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    setupDatabase();
    sheet = ss.getSheetByName(sheetName);
  }
  var row = headers.map(function (h) {
    var val = record[h];
    if (val === undefined || val === null) return '';
    if (typeof val === 'object') return JSON.stringify(val);
    return val;
  });
  sheet.appendRow(row);
}

function requireSession_(token, allowedRoles) {
  if (!token) throw new Error('Unauthorized: Token sesi tidak ditemukan.');
  var cached = CacheService.getScriptCache().get('PPI_SESS_' + token);
  if (!cached) throw new Error('Unauthorized: Sesi telah berakhir.');
  var user = JSON.parse(cached);
  if (allowedRoles && allowedRoles.length > 0 && allowedRoles.indexOf(user.role) === -1) {
    throw new Error('Forbidden: Role akun tidak memiliki izin.');
  }
  return user;
}

function loginUser(username, password) {
  var users = readSheetObjects_('USERS');
  var u = users.filter(function (item) {
    return String(item.username || '').toLowerCase() === String(username || '').toLowerCase();
  })[0];
  if (!u || String(u.active) === 'false') {
    return { ok: false, error: 'Username atau password salah, atau akun tidak aktif.' };
  }
  var check = hashPassword_(password, String(u.passwordSalt || ''));
  if (check.hash !== String(u.passwordHash || '')) {
    return { ok: false, error: 'Username atau password salah.' };
  }
  var token = Utilities.getUuid().replace(/-/g, '');
  var safeUser = {
    id: u.id,
    username: u.username,
    fullName: u.fullName,
    role: u.role,
    unit: u.unit,
    email: u.email,
    active: true
  };
  CacheService.getScriptCache().put('PPI_SESS_' + token, JSON.stringify(safeUser), 21600);
  logActivity(safeUser, 'LOGIN', 'USERS', safeUser.id, 'Login berhasil via Apps Script');
  return { ok: true, token: token, user: safeUser };
}

function logoutUser(token) {
  if (token) CacheService.getScriptCache().remove('PPI_SESS_' + token);
  return { ok: true };
}

function getCurrentUser(token) {
  var user = requireSession_(token);
  return { ok: true, user: user };
}

function getUnits(token) {
  requireSession_(token);
  return { ok: true, units: readSheetObjects_('UNITS') };
}

function addUnit(token, payload) {
  var actor = requireSession_(token, ['super_admin', 'admin']);
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var unit = {
      id: 'UNIT-' + Date.now(),
      code: String(payload.code || payload.name || '').toUpperCase().slice(0, 12),
      name: String(payload.name || '').trim(),
      unitType: String(payload.unitType || 'Layanan Klinis'),
      floorOrArea: String(payload.floorOrArea || ''),
      picName: String(payload.picName || ''),
      active: payload.active !== false
    };
    appendSheetObject_('UNITS', unit);
    logActivity(actor, 'CREATE_UNIT', 'UNITS', unit.id, 'Tambah unit ' + unit.name);
    return { ok: true, unit: unit };
  } finally {
    lock.releaseLock();
  }
}

function updateUnit(token, unitId, payload) {
  var actor = requireSession_(token, ['super_admin', 'admin']);
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var units = readSheetObjects_('UNITS');
    var updated = null;
    units = units.map(function (u) {
      if (u.id === unitId) {
        u.name = payload.name || u.name;
        u.code = payload.code || u.code;
        u.unitType = payload.unitType || u.unitType;
        u.floorOrArea = payload.floorOrArea !== undefined ? payload.floorOrArea : u.floorOrArea;
        u.picName = payload.picName !== undefined ? payload.picName : u.picName;
        if (typeof payload.active === 'boolean') u.active = payload.active;
        updated = u;
      }
      return u;
    });
    writeSheetObjects_('UNITS', units);
    logActivity(actor, 'UPDATE_UNIT', 'UNITS', unitId, 'Update unit ' + (updated ? updated.name : unitId));
    return { ok: true, unit: updated };
  } finally {
    lock.releaseLock();
  }
}

function getCategories(token) {
  requireSession_(token);
  return { ok: true, categories: readSheetObjects_('CATEGORIES') };
}

function getChecklistByCategory(token, categoryId) {
  requireSession_(token);
  var items = readSheetObjects_('CHECKLIST').filter(function (c) {
    return !categoryId || String(c.categoryId) === String(categoryId);
  });
  return { ok: true, checklists: items };
}

function saveAudit(token, payload) {
  var actor = requireSession_(token, ['super_admin', 'admin', 'auditor']);
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var now = new Date().toISOString();
    var auditId = payload.id || 'AUD-' + Date.now();
    var details = payload.details || [];
    var patuh = details.filter(function (d) { return d.answer === 'Patuh'; }).length;
    var tidakPatuh = details.filter(function (d) { return d.answer === 'Tidak Patuh'; }).length;
    var perluPerbaikan = details.filter(function (d) { return d.answer === 'Perlu Perbaikan'; }).length;
    var applicable = patuh + tidakPatuh + perluPerbaikan;
    var complianceRate = applicable > 0 ? Math.round((patuh / applicable) * 1000) / 10 : 0;

    var header = {
      id: auditId,
      auditNumber: payload.auditNumber || 'PPI-' + now.slice(0, 7).replace('-', '') + '-' + String(Date.now()).slice(-4),
      auditDate: payload.auditDate || now.slice(0, 10),
      auditTime: payload.auditTime || now.slice(11, 16),
      shift: payload.shift || 'Pagi',
      auditorId: actor.id,
      auditorName: payload.auditorName || actor.fullName,
      unitId: payload.unitId,
      unitName: payload.unitName,
      auditedStaffName: payload.auditedStaffName || '-',
      categoryId: payload.categoryId,
      categoryName: payload.categoryName,
      status: payload.status || 'Terkirim',
      notes: payload.notes || '',
      findingsSummary: payload.findingsSummary || '',
      recommendation: payload.recommendation || '',
      photoDataUrl: payload.photoDataUrl || '',
      photoCaption: payload.photoCaption || '',
      repairNotes: payload.repairNotes || '',
      repairPhotoDataUrl: payload.repairPhotoDataUrl || '',
      repairPhotoCaption: payload.repairPhotoCaption || '',
      totalApplicable: applicable,
      totalCompliant: patuh,
      totalFindings: tidakPatuh,
      totalNeedsImprovement: perluPerbaikan,
      complianceRate: complianceRate,
      followUpStatus: (tidakPatuh + perluPerbaikan) > 0 ? 'Belum Ditindaklanjuti' : 'Selesai',
      createdAt: now,
      updatedAt: now
    };
    appendSheetObject_('AUDIT_HEADER', header);
    details.forEach(function (d, i) {
      appendSheetObject_('AUDIT_DETAIL', {
        id: d.id || 'DTL-' + auditId + '-' + (i + 1),
        auditId: auditId,
        checklistId: d.checklistId || '',
        categoryId: payload.categoryId || '',
        question: d.question || '',
        answer: d.answer || '',
        note: d.note || '',
        finding: d.finding || '',
        recommendation: d.recommendation || '',
        photoDataUrl: d.photoDataUrl || ''
      });
    });
    if (payload.signatures && payload.signatures.auditor) {
      saveSignature(token, auditId, payload.signatures.auditor);
    }
    if (payload.signatures && payload.signatures.unitPic) {
      saveSignature(token, auditId, payload.signatures.unitPic);
    }
    appendSheetObject_('FOLLOW_UP', {
      id: 'FU-' + auditId,
      auditId: auditId,
      status: header.followUpStatus,
      actionTaken: (tidakPatuh + perluPerbaikan) > 0 ? '' : 'Tidak memerlukan tindak lanjut',
      picName: header.auditedStaffName,
      targetDate: '',
      completedDate: (tidakPatuh + perluPerbaikan) > 0 ? '' : header.auditDate,
      evidencePhotoDataUrl: '',
      verifiedBy: '',
      verifiedAt: '',
      verificationNotes: '',
      updatedBy: actor.fullName,
      updatedAt: now
    });
    logActivity(actor, 'SAVE_AUDIT', 'AUDIT_HEADER', auditId, header.auditNumber + ' (' + complianceRate + '%)');
    return { ok: true, audit: header };
  } finally {
    lock.releaseLock();
  }
}

function updateAudit(token, auditId, payload) {
  var actor = requireSession_(token, ['super_admin', 'admin', 'auditor']);
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var headers = readSheetObjects_('AUDIT_HEADER');
    var now = new Date().toISOString();
    headers = headers.map(function (h) {
      if (h.id === auditId) {
        h.status = payload.status || h.status;
        h.findingsSummary = payload.findingsSummary !== undefined ? payload.findingsSummary : h.findingsSummary;
        h.recommendation = payload.recommendation !== undefined ? payload.recommendation : h.recommendation;
        h.updatedAt = now;
      }
      return h;
    });
    writeSheetObjects_('AUDIT_HEADER', headers);
    logActivity(actor, 'UPDATE_AUDIT', 'AUDIT_HEADER', auditId, 'Update audit ' + auditId);
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}

function deleteAudit(token, auditId) {
  var actor = requireSession_(token, ['super_admin', 'admin']);
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    ['AUDIT_HEADER', 'AUDIT_DETAIL', 'SIGNATURE', 'FOLLOW_UP'].forEach(function (sh) {
      var rows = readSheetObjects_(sh).filter(function (r) {
        return sh === 'AUDIT_HEADER' ? r.id !== auditId : r.auditId !== auditId;
      });
      writeSheetObjects_(sh, rows);
    });
    logActivity(actor, 'DELETE_AUDIT', 'AUDIT_HEADER', auditId, 'Hapus audit ' + auditId);
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}

function getAuditList(token) {
  requireSession_(token);
  return { ok: true, audits: readSheetObjects_('AUDIT_HEADER') };
}

function getAuditDetail(token, auditId) {
  requireSession_(token);
  var header = readSheetObjects_('AUDIT_HEADER').filter(function (h) { return h.id === auditId; })[0];
  var details = readSheetObjects_('AUDIT_DETAIL').filter(function (d) { return d.auditId === auditId; });
  var signatures = readSheetObjects_('SIGNATURE').filter(function (s) { return s.auditId === auditId; });
  var followUp = readSheetObjects_('FOLLOW_UP').filter(function (f) { return f.auditId === auditId; })[0];
  return { ok: true, header: header, details: details, signatures: signatures, followUp: followUp };
}

function saveSignature(token, auditId, sig) {
  var actor = requireSession_(token, ['super_admin', 'admin', 'auditor']);
  appendSheetObject_('SIGNATURE', {
    id: sig.id || 'SIG-' + auditId + '-' + (sig.signerType || 'signer'),
    auditId: auditId,
    signerType: sig.signerType || 'auditor',
    signerName: sig.signerName || actor.fullName,
    signerTitle: sig.signerTitle || '',
    unitName: sig.unitName || '',
    signedAt: sig.signedAt || new Date().toISOString(),
    signaturePng: sig.signaturePng || ''
  });
  return { ok: true };
}

function getDashboardSummary(token) {
  requireSession_(token);
  var audits = readSheetObjects_('AUDIT_HEADER');
  var units = readSheetObjects_('UNITS');
  var totalCompliant = 0;
  var totalApplicable = 0;
  var totalNonCompliant = 0;
  var totalNeedsImprovement = 0;
  var followUpDone = 0;
  audits.forEach(function (a) {
    totalCompliant += Number(a.totalCompliant || 0);
    totalApplicable += Number(a.totalApplicable || 0);
    totalNonCompliant += Number(a.totalFindings || 0);
    totalNeedsImprovement += Number(a.totalNeedsImprovement || 0);
    if (a.followUpStatus === 'Selesai') followUpDone++;
  });
  return {
    ok: true,
    totalAudits: audits.length,
    totalUnits: units.length,
    complianceRate: totalApplicable > 0 ? Math.round((totalCompliant / totalApplicable) * 1000) / 10 : 0,
    totalNonCompliant: totalNonCompliant,
    totalNeedsImprovement: totalNeedsImprovement,
    followUpDone: followUpDone
  };
}

function getComplianceByCategory(token) {
  requireSession_(token);
  var audits = readSheetObjects_('AUDIT_HEADER');
  var map = {};
  audits.forEach(function (a) {
    var key = a.categoryName || 'Lainnya';
    if (!map[key]) map[key] = { categoryName: key, patuh: 0, applicable: 0, audits: 0 };
    map[key].patuh += Number(a.totalCompliant || 0);
    map[key].applicable += Number(a.totalApplicable || 0);
    map[key].audits += 1;
  });
  return {
    ok: true,
    categories: Object.keys(map).map(function (k) {
      var m = map[k];
      return {
        categoryName: m.categoryName,
        audits: m.audits,
        complianceRate: m.applicable > 0 ? Math.round((m.patuh / m.applicable) * 1000) / 10 : 0
      };
    })
  };
}

function getComplianceByUnit(token) {
  requireSession_(token);
  var audits = readSheetObjects_('AUDIT_HEADER');
  var map = {};
  audits.forEach(function (a) {
    var key = a.unitName || 'Lainnya';
    if (!map[key]) map[key] = { unitName: key, patuh: 0, applicable: 0, audits: 0 };
    map[key].patuh += Number(a.totalCompliant || 0);
    map[key].applicable += Number(a.totalApplicable || 0);
    map[key].audits += 1;
  });
  return {
    ok: true,
    units: Object.keys(map).map(function (k) {
      var m = map[k];
      return {
        unitName: m.unitName,
        audits: m.audits,
        complianceRate: m.applicable > 0 ? Math.round((m.patuh / m.applicable) * 1000) / 10 : 0
      };
    })
  };
}

function getMonthlyTrend(token) {
  requireSession_(token);
  var audits = readSheetObjects_('AUDIT_HEADER');
  var map = {};
  audits.forEach(function (a) {
    var ym = String(a.auditDate || '').slice(0, 7) || 'Unknown';
    if (!map[ym]) map[ym] = { month: ym, patuh: 0, tidakPatuh: 0, perluPerbaikan: 0, applicable: 0 };
    map[ym].patuh += Number(a.totalCompliant || 0);
    map[ym].tidakPatuh += Number(a.totalFindings || 0);
    map[ym].perluPerbaikan += Number(a.totalNeedsImprovement || 0);
    map[ym].applicable += Number(a.totalApplicable || 0);
  });
  return {
    ok: true,
    trend: Object.keys(map).sort().map(function (k) {
      var m = map[k];
      return {
        month: m.month,
        complianceRate: m.applicable > 0 ? Math.round((m.patuh / m.applicable) * 1000) / 10 : 0,
        tidakPatuh: m.tidakPatuh,
        perluPerbaikan: m.perluPerbaikan
      };
    })
  };
}

function getFindingsAnalysis(token) {
  requireSession_(token);
  var details = readSheetObjects_('AUDIT_DETAIL').filter(function (d) {
    return d.answer === 'Tidak Patuh' || d.answer === 'Perlu Perbaikan';
  });
  return { ok: true, totalFindings: details.length, details: details };
}

function updateFollowUp(token, auditId, payload) {
  var actor = requireSession_(token, ['super_admin', 'admin', 'auditor']);
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var now = new Date().toISOString();
    var followUps = readSheetObjects_('FOLLOW_UP');
    var found = false;
    followUps = followUps.map(function (f) {
      if (f.auditId === auditId) {
        f.status = payload.status || f.status;
        f.actionTaken = payload.actionTaken || f.actionTaken;
        f.picName = payload.picName || f.picName;
        f.targetDate = payload.targetDate || f.targetDate;
        f.evidencePhotoDataUrl = payload.evidencePhotoDataUrl || f.evidencePhotoDataUrl;
        f.updatedBy = actor.fullName;
        f.updatedAt = now;
        found = true;
      }
      return f;
    });
    if (!found) {
      followUps.push({
        id: 'FU-' + auditId,
        auditId: auditId,
        status: payload.status || 'Dalam Proses',
        actionTaken: payload.actionTaken || '',
        picName: payload.picName || '',
        targetDate: payload.targetDate || '',
        completedDate: '',
        evidencePhotoDataUrl: payload.evidencePhotoDataUrl || '',
        verifiedBy: '',
        verifiedAt: '',
        verificationNotes: '',
        updatedBy: actor.fullName,
        updatedAt: now
      });
    }
    writeSheetObjects_('FOLLOW_UP', followUps);
    logActivity(actor, 'UPDATE_FOLLOWUP', 'FOLLOW_UP', auditId, 'Status -> ' + (payload.status || ''));
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}

function verifyFollowUp(token, auditId, approved, notes) {
  var actor = requireSession_(token, ['super_admin', 'admin']);
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var now = new Date().toISOString();
    var nextStatus = approved ? 'Selesai' : 'Dalam Proses';
    var followUps = readSheetObjects_('FOLLOW_UP').map(function (f) {
      if (f.auditId === auditId) {
        f.status = nextStatus;
        f.verifiedBy = actor.fullName;
        f.verifiedAt = now;
        f.verificationNotes = notes || '';
        f.completedDate = approved ? now.slice(0, 10) : '';
        f.updatedBy = actor.fullName;
        f.updatedAt = now;
      }
      return f;
    });
    writeSheetObjects_('FOLLOW_UP', followUps);
    logActivity(actor, 'VERIFY_FOLLOWUP', 'FOLLOW_UP', auditId, nextStatus + ' — ' + (notes || ''));
    return { ok: true, status: nextStatus };
  } finally {
    lock.releaseLock();
  }
}

function logActivity(actor, action, entityType, entityId, details) {
  appendSheetObject_('AUDIT_LOG', {
    id: 'LOG-' + Date.now(),
    timestamp: new Date().toISOString(),
    userId: actor ? actor.id : 'SYSTEM',
    username: actor ? actor.username : 'system',
    role: actor ? actor.role : 'admin',
    action: action,
    entityType: entityType,
    entityId: entityId,
    details: details
  });
}

/**
 * JSON Web App Sync Endpoint for the Mayapada Hospital Kuningan PPI Dashboard
 */
function doPost(e) {
  var output = ContentService.createTextOutput();
  output.setMimeType(ContentService.MimeType.JSON);
  try {
    var req = JSON.parse(e.postData.contents || '{}');
    var expectedSecret = PropertiesService.getScriptProperties().getProperty('GAS_SYNC_SECRET') || '';
    if (expectedSecret && req.secret !== expectedSecret) {
      return output.setContent(JSON.stringify({ ok: false, error: 'Secret sinkronisasi tidak valid.' }));
    }

    var ss = getSpreadsheet_();
    var action = req.action || 'test';
    if (action === 'test') {
      return output.setContent(JSON.stringify({
        ok: true,
        spreadsheetName: ss.getName(),
        spreadsheetUrl: ss.getUrl(),
        message: 'Koneksi aktif ke Spreadsheet "' + ss.getName() + '".'
      }));
    }
    if (action === 'init') {
      return output.setContent(JSON.stringify(setupDatabase()));
    }
    if (action === 'push') {
      var lock = LockService.getScriptLock();
      lock.waitLock(25000);
      try {
        setupDatabase();
        var d = req.data || {};
        if (d.users) writeSheetObjects_('USERS', d.users);
        if (d.units) writeSheetObjects_('UNITS', d.units);
        if (d.categories) writeSheetObjects_('CATEGORIES', d.categories);
        if (d.checklists) writeSheetObjects_('CHECKLIST', d.checklists);
        if (d.audits) writeSheetObjects_('AUDIT_HEADER', d.audits);
        if (d.details) writeSheetObjects_('AUDIT_DETAIL', d.details);
        if (d.signatures) writeSheetObjects_('SIGNATURE', d.signatures);
        if (d.followUps) writeSheetObjects_('FOLLOW_UP', d.followUps);
        if (d.logs) writeSheetObjects_('AUDIT_LOG', d.logs);
        if (d.activeSessions) writeSheetObjects_('ACTIVE_SESSIONS', d.activeSessions);
        if (d.documentLogs) writeSheetObjects_('DOCUMENT_LOGS', d.documentLogs);
        if (d.savedDocuments) writeSheetObjects_('SAVED_DOCUMENTS', d.savedDocuments);
        return output.setContent(JSON.stringify({
          ok: true,
          spreadsheetName: ss.getName(),
          spreadsheetUrl: ss.getUrl(),
          message: 'Sinkronisasi 12 sheet ke "' + ss.getName() + '" berhasil.'
        }));
      } finally {
        lock.releaseLock();
      }
    }
    if (action === 'upsert_session' && req.record) {
      var lockSess = LockService.getScriptLock();
      lockSess.waitLock(15000);
      try {
        setupDatabase();
        upsertByKey_('ACTIVE_SESSIONS', 'session_id', req.record);
        return output.setContent(JSON.stringify({ ok: true, message: 'Sesi aktif disinkronkan ke ACTIVE_SESSIONS.' }));
      } finally {
        lockSess.releaseLock();
      }
    }
    if (action === 'append_doc_log' && req.record) {
      var lockLog = LockService.getScriptLock();
      lockLog.waitLock(15000);
      try {
        setupDatabase();
        appendSheetObject_('DOCUMENT_LOGS', req.record);
        return output.setContent(JSON.stringify({ ok: true, message: 'Log dokumen dicatat ke DOCUMENT_LOGS.' }));
      } finally {
        lockLog.releaseLock();
      }
    }
    if (action === 'upsert_saved_doc' && req.record) {
      var lockDoc = LockService.getScriptLock();
      lockDoc.waitLock(15000);
      try {
        setupDatabase();
        upsertByKey_('SAVED_DOCUMENTS', 'doc_id', req.record);
        return output.setContent(JSON.stringify({ ok: true, message: 'Dokumen tersimpan disinkronkan ke SAVED_DOCUMENTS.' }));
      } finally {
        lockDoc.releaseLock();
      }
    }
    if (action === 'pull' || action === 'pull_all') {
      setupDatabase();
      return output.setContent(JSON.stringify({
        ok: true,
        spreadsheetName: ss.getName(),
        spreadsheetUrl: ss.getUrl(),
        message: 'Data 12 sheet berhasil ditarik dari Google Sheets.',
        data: buildPullAllData_()
      }));
    }
    return output.setContent(JSON.stringify({ ok: false, error: 'Aksi tidak dikenal: ' + action }));
  } catch (err) {
    return output.setContent(JSON.stringify({ ok: false, error: err && err.message ? err.message : String(err) }));
  }
}
