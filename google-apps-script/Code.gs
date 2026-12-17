/**
 * ============================================================================
 * MIDLEX INTERNSHIP PROGRAMME — GOOGLE SHEETS DATABASE BACKEND (Apps Script)
 * ============================================================================
 * Turns a Google Spreadsheet into a live two-way database for the Midlex
 * Individual Intern Assessment Report Card web app:
 *   1. Maintains a master "Cohort_Database" sheet (one row per intern)
 *   2. Automatically creates & updates a dedicated, formatted Report Card
 *      worksheet tab for EACH individual intern (with live SUM & rating formulas)
 *
 * SETUP INSTRUCTIONS:
 *   1. Create a new Google Sheet (e.g., "Midlex Internship Cohort Two Database").
 *   2. Click Extensions -> Apps Script.
 *   3. Delete any code in Code.gs and paste this entire file.
 *   4. (Optional) Set API_SECRET below if you want a passcode.
 *   5. Click Save, then Deploy -> New deployment -> Select type: Web app.
 *      - Execute as: Me
 *      - Who has access: Anyone
 *   6. Authorize when prompted, then copy the Web App URL (ends in /exec).
 *   7. Paste that URL into the Midlex web app under "Google Sheets DB".
 */

var CONFIG = {
  MASTER_SHEET_NAME: 'Cohort_Database',
  CREATE_INDIVIDUAL_SHEETS: true,
  API_SECRET: '', // Optional: set a shared passphrase (must match web app setting)
  FIREBASE_WEB_API_KEY: 'AIzaSyDEhyWrc0PkqUIpav1piyZz-f7gBV8YZr0', // Public key from the Firebase project config
  GOOGLE_OAUTH_CLIENT_ID: '162806540060-tc3447le80frsmg7eqk9548htnvllori.apps.googleusercontent.com', // Web OAuth client (client_type: 3)
  ORGANIZATION: 'MIDLEX',
  COHORT_LABEL: 'COHORT TWO (2026)',
  TAGLINE: 'Learn. Grow. Impact.',
};

var BRAND_GREEN = '#0B4F24';
var BRAND_GOLD = '#C99B32';
var SOFT_GREEN = '#EEF7F1';
var SOFT_GRAY = '#F6F9F6';

var MASTER_HEADERS = [
  'ID',
  'Individual_Report_Sheet',
  'Status',
  'Full_Name',
  'Institution',
  'Course_of_Study',
  'Department_Unit',
  'Internship_Period',
  'Supervisor_Name',
  'Attendance_10',
  'Conduct_10',
  'Technical_15',
  'Quality_15',
  'Communication_10',
  'Teamwork_10',
  'Initiative_10',
  'Adaptability_10',
  'Time_Management_10',
  'Total_Score_100',
  'Performance_Rating',
  'Recommendations',
  'Key_Tasks',
  'Notable_Strengths',
  'Areas_for_Improvement',
  'General_Assessment',
  'Supervisor_Designation',
  'Supervisor_Date',
  'Coordinator_Name',
  'Coordinator_Date',
  'Updated_At',
  'Sheet_Tab_Name',
  'Record_JSON',
  'Intern_Email',
  'Access_Code',
  'Portal_Released',
];

var CRITERIA_META = [
  { sn: 1, key: 'attendance', label: 'Attendance and punctuality', max: 10 },
  { sn: 2, key: 'conduct', label: 'Professional conduct and discipline', max: 10 },
  { sn: 3, key: 'technical', label: 'Technical competence and knowledge', max: 15 },
  { sn: 4, key: 'quality', label: 'Quality and accuracy of work', max: 15 },
  { sn: 5, key: 'communication', label: 'Communication skills', max: 10 },
  { sn: 6, key: 'teamwork', label: 'Teamwork and collaboration', max: 10 },
  { sn: 7, key: 'initiative', label: 'Initiative and problem-solving', max: 10 },
  { sn: 8, key: 'adaptability', label: 'Willingness to learn and adaptability', max: 10 },
  { sn: 9, key: 'timeManagement', label: 'Time management and task delivery', max: 10 },
];

var REC_LABELS = {
  future_opportunities: 'Recommended for future opportunities.',
  professional_development: 'Recommended for further professional development.',
  future_engagement: 'Consider for future engagement with Midlex.',
  not_recommended: 'Not recommended at this time.',
};

var CERTIFICATION_TEXT =
  "I certify that this report card represents a fair and objective assessment of the intern's performance, conduct, commitment and participation throughout the internship programme.";

/**
 * Adds a helper menu inside Google Sheets UI.
 */
function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Midlex Assessments')
    .addItem('Initialize Cohort_Database Sheet', 'initDatabaseSheet')
    .addItem('Rebuild All Individual Intern Tabs', 'rebuildAllIndividualTabs')
    .addToUi();
}

function initDatabaseSheet() {
  ensureMasterSheet_(SpreadsheetApp.getActiveSpreadsheet());
}

function rebuildAllIndividualTabs() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var records = readAllRecords_(ss);
  for (var i = 0; i < records.length; i++) {
    upsertSingleRecord_(ss, records[i], true);
  }
}

/**
 * HTTP GET handler: ping & list assessments
 */
function doGet(e) {
  try {
    var params = (e && e.parameter) || {};
    if (!isAuthorized_(params.token)) {
      return jsonResponse_({ ok: false, error: 'Unauthorized: invalid API secret token.' });
    }

    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var action = params.action || 'ping';

    if (action === 'ping') {
      var sheet = ensureMasterSheet_(ss);
      var count = Math.max(0, sheet.getLastRow() - 1);
      return jsonResponse_({
        ok: true,
        version: '1.0',
        spreadsheetName: ss.getName(),
        spreadsheetUrl: ss.getUrl(),
        masterSheetName: CONFIG.MASTER_SHEET_NAME,
        createIndividualSheets: CONFIG.CREATE_INDIVIDUAL_SHEETS,
        totalRecords: count,
      });
    }

    if (action === 'list') {
      var assessments = readAllRecords_(ss);
      return jsonResponse_({
        ok: true,
        spreadsheetName: ss.getName(),
        spreadsheetUrl: ss.getUrl(),
        assessments: assessments,
      });
    }

    return jsonResponse_({ ok: false, error: 'Unsupported GET action: ' + action });
  } catch (err) {
    return jsonResponse_({ ok: false, error: err && err.message ? err.message : String(err) });
  }
}

/**
 * HTTP POST handler: upsert, bulkUpsert, delete
 * Accepts text/plain JSON body so browser requests avoid CORS preflight.
 */
function doPost(e) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) {
    return jsonResponse_({ ok: false, error: 'Database is busy; please retry in a moment.' });
  }

  try {
    var raw = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    var payload = JSON.parse(raw);
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var action = payload.action || '';
    var makeIndividual =
      typeof payload.createIndividualTabs === 'boolean'
        ? payload.createIndividualTabs
        : CONFIG.CREATE_INDIVIDUAL_SHEETS;

    // Public intern actions use either the personal access code or a verified Google identity.
    if (action === 'internRegister') {
      return jsonResponse_(handleInternRegister_(ss, payload.internDetails, makeIndividual));
    }

    if (action === 'internLogin') {
      return jsonResponse_(handleInternLogin_(ss, payload.email, payload.accessCode));
    }

    if (action === 'internGoogleAuth') {
      return jsonResponse_(handleInternGoogleAuth_(ss, payload.idToken, payload.mode, payload.internDetails, makeIndividual));
    }

    if (action === 'internUpdateDetails') {
      return jsonResponse_(
        handleInternUpdateDetails_(ss, payload.email, payload.accessCode, payload.internDetails, makeIndividual)
      );
    }

    // Supervisor / Coordinator Admin actions
    if (!isAuthorized_(payload.token)) {
      return jsonResponse_({ ok: false, error: 'Unauthorized: invalid API secret token.' });
    }

    if (action === 'upsert') {
      if (!payload.record || !payload.record.id) {
        return jsonResponse_({ ok: false, error: 'Missing assessment record or id.' });
      }
      var res = upsertSingleRecord_(ss, payload.record, makeIndividual);
      return jsonResponse_({
        ok: true,
        spreadsheetName: ss.getName(),
        spreadsheetUrl: ss.getUrl(),
        id: payload.record.id,
        tabName: res.tabName,
        tabUrl: res.tabUrl,
        updatedAt: payload.record.updatedAt || new Date().toISOString(),
      });
    }

    if (action === 'bulkUpsert') {
      var list = Array.isArray(payload.records) ? payload.records : [];
      var synced = [];
      for (var i = 0; i < list.length; i++) {
        if (list[i] && list[i].id) {
          var info = upsertSingleRecord_(ss, list[i], makeIndividual);
          synced.push({ id: list[i].id, tabName: info.tabName, tabUrl: info.tabUrl });
        }
      }
      return jsonResponse_({
        ok: true,
        spreadsheetName: ss.getName(),
        spreadsheetUrl: ss.getUrl(),
        syncedCount: synced.length,
        synced: synced,
      });
    }

    if (action === 'delete') {
      if (!payload.id) {
        return jsonResponse_({ ok: false, error: 'Missing record id to delete.' });
      }
      var deleted = deleteSingleRecord_(ss, payload.id);
      return jsonResponse_({
        ok: true,
        deleted: deleted,
        id: payload.id,
      });
    }

    return jsonResponse_({ ok: false, error: 'Unsupported POST action: ' + action });
  } catch (err) {
    return jsonResponse_({ ok: false, error: err && err.message ? err.message : String(err) });
  } finally {
    lock.releaseLock();
  }
}

function isAuthorized_(token) {
  if (!CONFIG.API_SECRET) return true;
  return String(token || '') === String(CONFIG.API_SECRET);
}

function jsonResponse_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}

/**
 * Ensures the master Cohort_Database tab exists with styled headers.
 */
function ensureMasterSheet_(ss) {
  var sheet = ss.getSheetByName(CONFIG.MASTER_SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(CONFIG.MASTER_SHEET_NAME, 0);
  }
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, MASTER_HEADERS.length).setValues([MASTER_HEADERS]);
    var headerRange = sheet.getRange(1, 1, 1, MASTER_HEADERS.length);
    headerRange
      .setBackground(BRAND_GREEN)
      .setFontColor('#FFFFFF')
      .setFontWeight('bold')
      .setHorizontalAlignment('center')
      .setVerticalAlignment('middle');
    sheet.setRowHeight(1, 30);
    sheet.setFrozenRows(1);
    sheet.setFrozenColumns(4);
    sheet.setColumnWidth(1, 150);
    sheet.setColumnWidth(2, 165);
    sheet.setColumnWidth(4, 190);
    sheet.setColumnWidth(5, 190);
    sheet.setColumnWidth(7, 190);
    sheet.setColumnWidth(32, 90);
    sheet.setColumnWidth(33, 210);
    sheet.setColumnWidth(34, 120);
    sheet.setColumnWidth(35, 120);
  } else if (sheet.getLastColumn() < MASTER_HEADERS.length) {
    // Seamlessly upgrade older 32-column Cohort_Database sheets with Portal columns
    var startCol = sheet.getLastColumn() + 1;
    var extraHeaders = MASTER_HEADERS.slice(startCol - 1);
    if (sheet.getMaxColumns() < MASTER_HEADERS.length) {
      sheet.insertColumnsAfter(sheet.getMaxColumns(), MASTER_HEADERS.length - sheet.getMaxColumns());
    }
    sheet
      .getRange(1, startCol, 1, extraHeaders.length)
      .setValues([extraHeaders])
      .setBackground(BRAND_GREEN)
      .setFontColor('#FFFFFF')
      .setFontWeight('bold')
      .setHorizontalAlignment('center');
  }
  return sheet;
}

function computeSummary_(scores) {
  var total = 0;
  var count = 0;
  for (var i = 0; i < CRITERIA_META.length; i++) {
    var c = CRITERIA_META[i];
    var v = scores ? scores[c.key] : null;
    if (v !== null && v !== undefined && v !== '' && !isNaN(Number(v))) {
      total += Math.max(0, Math.min(c.max, Math.round(Number(v))));
      count++;
    }
  }
  var rating = 'Pending';
  if (count > 0) {
    if (total >= 90) rating = 'Outstanding';
    else if (total >= 80) rating = 'Excellent';
    else if (total >= 70) rating = 'Very Good';
    else if (total >= 60) rating = 'Good';
    else if (total >= 50) rating = 'Satisfactory';
    else rating = 'Needs Improvement';
  }
  return { total: total, count: count, rating: rating };
}

function readAllRecords_(ss) {
  var sheet = ensureMasterSheet_(ss);
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];

  var data = sheet.getRange(2, 1, lastRow - 1, MASTER_HEADERS.length).getValues();
  var results = [];
  var ssUrl = ss.getUrl();

  for (var i = 0; i < data.length; i++) {
    var row = data[i];
    var id = String(row[0] || '').trim();
    if (!id) continue;

    var tabName = String(row[30] || '').trim();
    var jsonCell = String(row[31] || '').trim();
    var emailCell = String(row[32] || '').trim();
    var accessCodeCell = String(row[33] || '').trim();
    var releasedCell = String(row[34] || '').trim().toUpperCase();
    var rec = null;

    if (jsonCell) {
      try {
        rec = JSON.parse(jsonCell);
      } catch (e) {
        rec = null;
      }
    }

    if (!rec) {
      rec = {
        id: id,
        isSample: false,
        status: String(row[2] || 'draft').toLowerCase(),
        createdAt: String(row[29] || new Date().toISOString()),
        updatedAt: String(row[29] || new Date().toISOString()),
        internDetails: {
          fullName: String(row[3] || ''),
          email: emailCell,
          institution: String(row[4] || ''),
          courseOfStudy: String(row[5] || ''),
          department: String(row[6] || ''),
          internshipPeriod: String(row[7] || ''),
          supervisorName: String(row[8] || ''),
        },
        portal: {
          accessCode: accessCodeCell || generateAccessCode_(),
          releasedToIntern: releasedCell === 'YES' || String(row[2] || '').toUpperCase() === 'ENDORSED',
          selfOnboardedAt: null,
        },
        scores: {
          attendance: row[9] === '' ? null : Number(row[9]),
          conduct: row[10] === '' ? null : Number(row[10]),
          technical: row[11] === '' ? null : Number(row[11]),
          quality: row[12] === '' ? null : Number(row[12]),
          communication: row[13] === '' ? null : Number(row[13]),
          teamwork: row[14] === '' ? null : Number(row[14]),
          initiative: row[15] === '' ? null : Number(row[15]),
          adaptability: row[16] === '' ? null : Number(row[16]),
          timeManagement: row[17] === '' ? null : Number(row[17]),
        },
        comments: {
          keyTasks: String(row[21] || ''),
          notableStrengths: String(row[22] || ''),
          areasForImprovement: String(row[23] || ''),
          generalAssessment: String(row[24] || ''),
        },
        recommendations: [],
        approval: {
          supervisorName: String(row[8] || ''),
          supervisorDesignation: String(row[25] || ''),
          supervisorSignature: { mode: 'blank', typedText: '', imageDataUrl: null },
          supervisorDate: String(row[26] || ''),
          coordinatorName: String(row[27] || ''),
          coordinatorSignature: { mode: 'blank', typedText: '', imageDataUrl: null },
          coordinatorDate: String(row[28] || ''),
        },
      };
    }

    if (!rec.internDetails) rec.internDetails = {};
    if (!rec.internDetails.email && emailCell) rec.internDetails.email = emailCell;
    if (!rec.portal) {
      rec.portal = {
        accessCode: accessCodeCell || generateAccessCode_(),
        releasedToIntern: releasedCell === 'YES' || String(rec.status || '').toLowerCase() === 'endorsed',
        selfOnboardedAt: null,
      };
    }

    if (tabName) {
      var individualSheet = ss.getSheetByName(tabName);
      if (individualSheet) {
        rec.sheetTabName = tabName;
        rec.sheetTabUrl = ssUrl + '#gid=' + individualSheet.getSheetId();
      }
    }

    results.push(rec);
  }

  return results;
}

function findRowById_(sheet, id) {
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return -1;
  var ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
  for (var i = 0; i < ids.length; i++) {
    if (String(ids[i][0]).trim() === String(id).trim()) {
      return i + 2;
    }
  }
  return -1;
}

function sanitizeTabName_(name, id) {
  var clean = String(name || '')
    .replace(/[\\\/\?\*\[\]:]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) clean = 'Intern ' + String(id).slice(0, 6);
  if (clean.toLowerCase() === CONFIG.MASTER_SHEET_NAME.toLowerCase()) {
    clean = clean + ' Report';
  }
  return clean.slice(0, 88);
}

function ensureUniqueTabName_(ss, desiredName, existingSheet, id) {
  var base = sanitizeTabName_(desiredName, id);
  var candidate = base;
  var conflict = ss.getSheetByName(candidate);
  if (!conflict || (existingSheet && conflict.getSheetId() === existingSheet.getSheetId())) {
    return candidate;
  }
  var suffix = ' (' + String(id).slice(-4) + ')';
  candidate = base.slice(0, 88 - suffix.length) + suffix;
  conflict = ss.getSheetByName(candidate);
  if (!conflict || (existingSheet && conflict.getSheetId() === existingSheet.getSheetId())) {
    return candidate;
  }
  return base.slice(0, 75) + ' ' + new Date().getTime().toString().slice(-5);
}

/**
 * Creates or updates a formatted individual report card sheet tab for a single intern.
 */
function upsertIndividualSheet_(ss, record, previousTabName) {
  var sheet = previousTabName ? ss.getSheetByName(previousTabName) : null;
  var desired = (record.internDetails && record.internDetails.fullName) || 'Untitled Intern';
  var tabName = ensureUniqueTabName_(ss, desired, sheet, record.id);

  if (!sheet) {
    sheet = ss.insertSheet(tabName);
  } else if (sheet.getName() !== tabName) {
    sheet.setName(tabName);
  }

  sheet.clear();
  sheet.setHiddenGridlines(false);
  sheet.setColumnWidth(1, 56);
  sheet.setColumnWidth(2, 260);
  sheet.setColumnWidth(3, 120);
  sheet.setColumnWidth(4, 150);

  var details = record.internDetails || {};
  var scores = record.scores || {};
  var comments = record.comments || {};
  var approval = record.approval || {};
  var recs = record.recommendations || [];

  // Title Banner
  sheet.getRange('A1:D1').merge().setValue(CONFIG.ORGANIZATION + ' — INDIVIDUAL INTERN ASSESSMENT REPORT CARD');
  sheet
    .getRange('A1:D1')
    .setBackground(BRAND_GREEN)
    .setFontColor('#FFFFFF')
    .setFontWeight('bold')
    .setFontSize(13)
    .setHorizontalAlignment('center')
    .setVerticalAlignment('middle');
  sheet.setRowHeight(1, 34);

  sheet.getRange('A2:D2').merge().setValue(CONFIG.COHORT_LABEL + '   |   ' + CONFIG.TAGLINE.toUpperCase());
  sheet
    .getRange('A2:D2')
    .setBackground(BRAND_GOLD)
    .setFontColor('#092E15')
    .setFontWeight('bold')
    .setFontSize(10)
    .setHorizontalAlignment('center')
    .setVerticalAlignment('middle');
  sheet.setRowHeight(2, 22);

  // SECTION A
  styleSectionBar_(sheet, 4, "SECTION A: INTERN'S DETAILS");
  var detailRows = [
    ['Full Name', details.fullName || ''],
    ['Institution', details.institution || ''],
    ['Course of Study', details.courseOfStudy || ''],
    ['Department / Unit', details.department || ''],
    ['Internship Period', details.internshipPeriod || ''],
    ['Name of Supervisor', details.supervisorName || ''],
  ];
  for (var i = 0; i < detailRows.length; i++) {
    var r = 5 + i;
    sheet.getRange(r, 1, 1, 2).merge().setValue(detailRows[i][0]).setFontWeight('bold').setBackground(SOFT_GRAY);
    sheet.getRange(r, 3, 1, 2).merge().setValue(detailRows[i][1]);
    sheet.getRange(r, 1, 1, 4).setBorder(true, true, true, true, true, true, '#CBD5CF', SpreadsheetApp.BorderStyle.SOLID);
  }

  // SECTION B
  styleSectionBar_(sheet, 12, 'SECTION B: PERFORMANCE SCORECARD');
  sheet.getRange('A13:D13').setValues([['S/N', 'Assessment Criteria', 'Max Points', 'Score']]);
  sheet
    .getRange('A13:D13')
    .setBackground(SOFT_GREEN)
    .setFontColor(BRAND_GREEN)
    .setFontWeight('bold')
    .setHorizontalAlignment('center')
    .setBorder(true, true, true, true, true, true, '#CBD5CF', SpreadsheetApp.BorderStyle.SOLID);

  for (var j = 0; j < CRITERIA_META.length; j++) {
    var c = CRITERIA_META[j];
    var sr = 14 + j;
    var val = scores[c.key] === null || scores[c.key] === undefined ? '' : Number(scores[c.key]);
    sheet.getRange(sr, 1, 1, 4).setValues([[c.sn, c.label, c.max, val]]);
    sheet.getRange(sr, 1).setHorizontalAlignment('center');
    sheet.getRange(sr, 3, 1, 2).setHorizontalAlignment('center');
    sheet.getRange(sr, 1, 1, 4).setBorder(true, true, true, true, true, true, '#CBD5CF', SpreadsheetApp.BorderStyle.SOLID);
  }

  // Total Score Row with live Google Sheets SUM formula!
  sheet.getRange('A23:B23').merge().setValue('TOTAL SCORE');
  sheet.getRange('C23').setFormula('=SUM(C14:C22)');
  sheet.getRange('D23').setFormula('=IF(COUNT(D14:D22)=0,"",SUM(D14:D22))');
  sheet
    .getRange('A23:D23')
    .setBackground(BRAND_GREEN)
    .setFontColor('#FFFFFF')
    .setFontWeight('bold')
    .setHorizontalAlignment('center');
  sheet.getRange('A23:B23').setHorizontalAlignment('left');
  sheet.getRange('D23').setBackground(BRAND_GOLD).setFontColor('#092E15');

  // SECTION C
  styleSectionBar_(sheet, 25, "SECTION C: SUPERVISOR'S COMMENTS");
  var commentPairs = [
    ['1. Key Tasks and Responsibilities Undertaken', comments.keyTasks || ''],
    ['2. Notable Strengths and Contributions', comments.notableStrengths || ''],
    ['3. Areas for Improvement', comments.areasForImprovement || ''],
    ['4. General Assessment', comments.generalAssessment || ''],
  ];
  var curRow = 26;
  for (var k = 0; k < commentPairs.length; k++) {
    sheet.getRange(curRow, 1, 1, 4).merge().setValue(commentPairs[k][0]).setFontWeight('bold').setBackground(SOFT_GRAY);
    sheet.getRange(curRow + 1, 1, 1, 4).merge().setValue(commentPairs[k][1]).setWrap(true).setVerticalAlignment('top');
    sheet.setRowHeight(curRow + 1, 46);
    sheet
      .getRange(curRow, 1, 2, 4)
      .setBorder(true, true, true, true, true, true, '#CBD5CF', SpreadsheetApp.BorderStyle.SOLID);
    curRow += 2;
  }

  // SECTION D (Live Formula Rating!)
  curRow += 1; // row 35
  styleSectionBar_(sheet, curRow, 'SECTION D: FINAL PERFORMANCE RATING');
  curRow += 1;
  sheet.getRange(curRow, 1, 1, 2).merge().setValue("Intern's Final Score (/100)").setFontWeight('bold').setBackground(SOFT_GRAY);
  sheet.getRange(curRow, 3, 1, 2).merge().setFormula('=IF(D23="","Pending",D23&" / 100")').setFontWeight('bold').setHorizontalAlignment('center');
  sheet.getRange(curRow, 1, 1, 4).setBorder(true, true, true, true, true, true, '#CBD5CF', SpreadsheetApp.BorderStyle.SOLID);

  curRow += 1;
  sheet.getRange(curRow, 1, 1, 2).merge().setValue('Overall Performance Rating').setFontWeight('bold').setBackground(SOFT_GRAY);
  sheet
    .getRange(curRow, 3, 1, 2)
    .merge()
    .setFormula(
      '=IF(D23="","Pending",IF(D23>=90,"Outstanding",IF(D23>=80,"Excellent",IF(D23>=70,"Very Good",IF(D23>=60,"Good",IF(D23>=50,"Satisfactory","Needs Improvement"))))))'
    )
    .setBackground(SOFT_GREEN)
    .setFontColor(BRAND_GREEN)
    .setFontWeight('bold')
    .setHorizontalAlignment('center');
  sheet.getRange(curRow, 1, 1, 4).setBorder(true, true, true, true, true, true, '#CBD5CF', SpreadsheetApp.BorderStyle.SOLID);

  // SECTION E
  curRow += 2;
  styleSectionBar_(sheet, curRow, "SECTION E: SUPERVISOR'S RECOMMENDATION");
  var recKeys = ['future_opportunities', 'professional_development', 'future_engagement', 'not_recommended'];
  for (var m = 0; m < recKeys.length; m++) {
    curRow += 1;
    var rk = recKeys[m];
    var checked = recs.indexOf(rk) >= 0;
    sheet.getRange(curRow, 1).setValue(checked ? '[X]' : '[ ]').setHorizontalAlignment('center').setFontWeight('bold');
    sheet.getRange(curRow, 2, 1, 3).merge().setValue(REC_LABELS[rk]);
    if (checked) {
      sheet.getRange(curRow, 1, 1, 4).setBackground(SOFT_GREEN).setFontWeight('bold');
    }
    sheet.getRange(curRow, 1, 1, 4).setBorder(true, true, true, true, true, true, '#CBD5CF', SpreadsheetApp.BorderStyle.SOLID);
  }

  // SECTION F
  curRow += 2;
  styleSectionBar_(sheet, curRow, 'SECTION F: APPROVAL AND CERTIFICATION');
  curRow += 1;
  sheet
    .getRange(curRow, 1, 1, 4)
    .merge()
    .setValue(CERTIFICATION_TEXT)
    .setFontStyle('italic')
    .setWrap(true)
    .setBackground(SOFT_GRAY);
  sheet.setRowHeight(curRow, 34);

  var approvalRows = [
    ["Supervisor's Name", approval.supervisorName || ''],
    ['Designation', approval.supervisorDesignation || ''],
    ['Supervisor Date', approval.supervisorDate || ''],
    ['Internship Programme Coordinator', approval.coordinatorName || ''],
    ['Coordinator Date', approval.coordinatorDate || ''],
    ['Record Status', String(record.status || 'draft').toUpperCase()],
  ];
  for (var a = 0; a < approvalRows.length; a++) {
    curRow += 1;
    sheet.getRange(curRow, 1, 1, 2).merge().setValue(approvalRows[a][0]).setFontWeight('bold').setBackground(SOFT_GRAY);
    sheet.getRange(curRow, 3, 1, 2).merge().setValue(approvalRows[a][1]);
    sheet.getRange(curRow, 1, 1, 4).setBorder(true, true, true, true, true, true, '#CBD5CF', SpreadsheetApp.BorderStyle.SOLID);
  }

  return {
    tabName: sheet.getName(),
    sheetId: sheet.getSheetId(),
    tabUrl: ss.getUrl() + '#gid=' + sheet.getSheetId(),
  };
}

function styleSectionBar_(sheet, rowIndex, title) {
  sheet
    .getRange(rowIndex, 1, 1, 4)
    .merge()
    .setValue(title)
    .setBackground(BRAND_GREEN)
    .setFontColor('#FFFFFF')
    .setFontWeight('bold')
    .setFontSize(10.5)
    .setVerticalAlignment('middle');
  sheet.setRowHeight(rowIndex, 24);
}

function compactRecordForJsonCell_(record) {
  var copy = JSON.parse(JSON.stringify(record));
  var str = JSON.stringify(copy);
  // Google Sheets single-cell character limit is 50,000 chars
  if (str.length > 48000 && copy.approval) {
    if (copy.approval.supervisorSignature) copy.approval.supervisorSignature.imageDataUrl = null;
    if (copy.approval.coordinatorSignature) copy.approval.coordinatorSignature.imageDataUrl = null;
    str = JSON.stringify(copy);
  }
  return str;
}

function upsertSingleRecord_(ss, record, makeIndividualSheet) {
  var sheet = ensureMasterSheet_(ss);
  var rowIndex = findRowById_(sheet, record.id);
  var previousTabName = rowIndex > 0 ? String(sheet.getRange(rowIndex, 31).getValue() || '').trim() : '';

  var tabInfo = { tabName: previousTabName, sheetId: null, tabUrl: '' };
  if (makeIndividualSheet) {
    tabInfo = upsertIndividualSheet_(ss, record, previousTabName);
  }

  var details = record.internDetails || {};
  var scores = record.scores || {};
  var comments = record.comments || {};
  var approval = record.approval || {};
  var summary = computeSummary_(scores);
  var recsText = (record.recommendations || [])
    .map(function (k) {
      return REC_LABELS[k] || k;
    })
    .join(' | ');

  var linkFormula = tabInfo.sheetId
    ? '=HYPERLINK("#gid=' + tabInfo.sheetId + '","Open ' + String(tabInfo.tabName).replace(/"/g, "'") + '")'
    : 'Master Row Only';

  var portal = record.portal || {};
  if (!portal.accessCode) portal.accessCode = generateAccessCode_();
  var isReleased =
    String(record.status || '').toLowerCase() === 'endorsed' || Boolean(portal.releasedToIntern);

  var rowValues = [
    record.id,
    linkFormula,
    String(record.status || 'draft').toUpperCase(),
    details.fullName || '',
    details.institution || '',
    details.courseOfStudy || '',
    details.department || '',
    details.internshipPeriod || '',
    details.supervisorName || approval.supervisorName || '',
    scores.attendance === null || scores.attendance === undefined ? '' : scores.attendance,
    scores.conduct === null || scores.conduct === undefined ? '' : scores.conduct,
    scores.technical === null || scores.technical === undefined ? '' : scores.technical,
    scores.quality === null || scores.quality === undefined ? '' : scores.quality,
    scores.communication === null || scores.communication === undefined ? '' : scores.communication,
    scores.teamwork === null || scores.teamwork === undefined ? '' : scores.teamwork,
    scores.initiative === null || scores.initiative === undefined ? '' : scores.initiative,
    scores.adaptability === null || scores.adaptability === undefined ? '' : scores.adaptability,
    scores.timeManagement === null || scores.timeManagement === undefined ? '' : scores.timeManagement,
    summary.count > 0 ? summary.total : '',
    summary.rating,
    recsText,
    comments.keyTasks || '',
    comments.notableStrengths || '',
    comments.areasForImprovement || '',
    comments.generalAssessment || '',
    approval.supervisorDesignation || '',
    approval.supervisorDate || '',
    approval.coordinatorName || '',
    approval.coordinatorDate || '',
    record.updatedAt || new Date().toISOString(),
    tabInfo.tabName || '',
    compactRecordForJsonCell_(record),
    details.email || '',
    portal.accessCode,
    isReleased ? 'YES' : 'NO',
  ];

  var targetRow = rowIndex > 0 ? rowIndex : sheet.getLastRow() + 1;
  sheet.getRange(targetRow, 1, 1, MASTER_HEADERS.length).setValues([rowValues]);

  return tabInfo;
}

function generateAccessCode_() {
  var chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  var out = 'MLX-';
  for (var i = 0; i < 5; i++) {
    out += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return out;
}

function isRecordReleased_(rec) {
  return String(rec.status || '').toLowerCase() === 'endorsed' || Boolean(rec.portal && rec.portal.releasedToIntern);
}

/**
 * Strips unreleased supervisor scores, comments, recommendations, and approvals
 * server-side before returning a record to the Individual Intern Portal.
 */
function sanitizeRecordForIntern_(rec) {
  var released = isRecordReleased_(rec);
  if (released) {
    return { released: true, record: rec };
  }
  return {
    released: false,
    record: {
      id: rec.id,
      status: rec.status || 'draft',
      createdAt: rec.createdAt,
      updatedAt: rec.updatedAt,
      internDetails: rec.internDetails || {},
      portal: {
        accessCode: rec.portal ? rec.portal.accessCode : '',
        releasedToIntern: false,
        selfOnboardedAt: rec.portal ? rec.portal.selfOnboardedAt : null,
      },
      scores: {
        attendance: null,
        conduct: null,
        technical: null,
        quality: null,
        communication: null,
        teamwork: null,
        initiative: null,
        adaptability: null,
        timeManagement: null,
      },
      comments: {
        keyTasks: '',
        notableStrengths: '',
        areasForImprovement: '',
        generalAssessment: '',
      },
      recommendations: [],
      approval: {
        supervisorName: '',
        supervisorDesignation: '',
        supervisorSignature: { mode: 'blank', typedText: '', imageDataUrl: null },
        supervisorDate: '',
        coordinatorName: '',
        coordinatorSignature: { mode: 'blank', typedText: '', imageDataUrl: null },
        coordinatorDate: '',
      },
    },
  };
}

function handleInternRegister_(ss, details, makeIndividual) {
  var d = details || {};
  var fullName = String(d.fullName || '').trim();
  var email = String(d.email || '').trim().toLowerCase();
  if (!fullName || !email || email.indexOf('@') < 1) {
    return { ok: false, error: 'Full Name and a valid Email Address are required.' };
  }

  var existing = readAllRecords_(ss);
  for (var i = 0; i < existing.length; i++) {
    var exEmail = String((existing[i].internDetails && existing[i].internDetails.email) || '').trim().toLowerCase();
    if (exEmail && exEmail === email) {
      return {
        ok: false,
        error: 'An intern profile with this email already exists. Please use Sign In with your Access Code.',
      };
    }
  }

  var now = new Date().toISOString();
  var accessCode = generateAccessCode_();
  var newRec = {
    id: 'intern-' + new Date().getTime() + '-' + Math.floor(Math.random() * 10000),
    isSample: false,
    status: 'draft',
    createdAt: now,
    updatedAt: now,
    internDetails: {
      fullName: fullName,
      email: email,
      institution: String(d.institution || '').trim(),
      courseOfStudy: String(d.courseOfStudy || '').trim(),
      department: String(d.department || '').trim(),
      internshipPeriod: String(d.internshipPeriod || 'January 2026 - June 2026').trim(),
      supervisorName: String(d.supervisorName || '').trim(),
    },
    portal: {
      accessCode: accessCode,
      releasedToIntern: false,
      selfOnboardedAt: now,
    },
    scores: {
      attendance: null,
      conduct: null,
      technical: null,
      quality: null,
      communication: null,
      teamwork: null,
      initiative: null,
      adaptability: null,
      timeManagement: null,
    },
    comments: {
      keyTasks: '',
      notableStrengths: '',
      areasForImprovement: '',
      generalAssessment: '',
    },
    recommendations: [],
    approval: {
      supervisorName: String(d.supervisorName || '').trim(),
      supervisorDesignation: '',
      supervisorSignature: { mode: 'blank', typedText: '', imageDataUrl: null },
      supervisorDate: '',
      coordinatorName: '',
      coordinatorSignature: { mode: 'blank', typedText: '', imageDataUrl: null },
      coordinatorDate: '',
    },
  };

  upsertSingleRecord_(ss, newRec, makeIndividual);
  var safe = sanitizeRecordForIntern_(newRec);
  return {
    ok: true,
    accessCode: accessCode,
    released: safe.released,
    record: safe.record,
  };
}

function handleInternLogin_(ss, emailInput, codeInput) {
  var email = String(emailInput || '').trim().toLowerCase();
  var code = String(codeInput || '').trim().toUpperCase();
  if (!email || !code) {
    return { ok: false, error: 'Please enter both your Email Address and Access Code.' };
  }

  var records = readAllRecords_(ss);
  for (var i = 0; i < records.length; i++) {
    var rec = records[i];
    var recEmail = String((rec.internDetails && rec.internDetails.email) || '').trim().toLowerCase();
    var recCode = String((rec.portal && rec.portal.accessCode) || '').trim().toUpperCase();
    if (recEmail === email && recCode === code) {
      var safe = sanitizeRecordForIntern_(rec);
      return {
        ok: true,
        released: safe.released,
        record: safe.record,
      };
    }
  }
  return { ok: false, error: 'No intern profile matched that email and access code.' };
}

function handleInternGoogleAuth_(ss, idToken, mode, details, makeIndividual) {
  var identity = exchangeGoogleCredential_(idToken);
  var email = String(identity.email || '').trim().toLowerCase();
  if (!email || !identity.emailVerified) {
    return { ok: false, error: 'Use a Google account with a verified email address.' };
  }

  if (mode === 'register') {
    var d = Object.assign({}, details || {}, {
      email: email,
      fullName: String((details && details.fullName) || identity.displayName || '').trim(),
    });
    var created = handleInternRegister_(ss, d, makeIndividual);
    if (!created.ok) return created;
    created.email = email;
    created.authProvider = 'google';
    return created;
  }

  var records = readAllRecords_(ss);
  for (var i = 0; i < records.length; i++) {
    var rec = records[i];
    var recEmail = String((rec.internDetails && rec.internDetails.email) || '').trim().toLowerCase();
    if (recEmail === email) {
      var safe = sanitizeRecordForIntern_(rec);
      return {
        ok: true,
        email: email,
        accessCode: String((rec.portal && rec.portal.accessCode) || ''),
        authProvider: 'google',
        released: safe.released,
        record: safe.record,
      };
    }
  }
  return { ok: false, error: 'No intern profile is linked to this Google email. Create an intern account first.' };
}

function exchangeGoogleCredential_(googleIdToken) {
  if (!CONFIG.FIREBASE_WEB_API_KEY || !CONFIG.GOOGLE_OAUTH_CLIENT_ID) {
    throw new Error('Google sign-in is not configured in the Apps Script settings.');
  }
  if (!googleIdToken) throw new Error('Google sign-in did not return an identity token. Please try again.');

  var url = 'https://identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=' + encodeURIComponent(CONFIG.FIREBASE_WEB_API_KEY);
  var postBody = 'id_token=' + encodeURIComponent(String(googleIdToken)) + '&providerId=google.com';
  var response = UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify({
      postBody: postBody,
      requestUri: 'https://midlex-internship-program.midlex.xyz/',
      returnSecureToken: true,
      returnIdpCredential: true,
    }),
    muteHttpExceptions: true,
  });
  var data = JSON.parse(response.getContentText() || '{}');
  if (response.getResponseCode() < 200 || response.getResponseCode() >= 300) {
    var firebaseError = data.error && data.error.message ? data.error.message : '';
    throw new Error(firebaseError.indexOf('OPERATION_NOT_ALLOWED') >= 0
      ? 'Google sign-in is not enabled in Firebase Authentication.'
      : 'Google sign-in could not be verified. Please try again.');
  }
  if (data.providerId !== 'google.com' || !data.email || data.emailVerified !== true || !data.idToken) {
    throw new Error('Firebase could not verify this Google account. Use a Google account with a verified email.');
  }
  return {
    email: String(data.email || ''),
    displayName: String(data.displayName || data.fullName || ''),
    emailVerified: data.emailVerified === true,
  };
}

function handleInternUpdateDetails_(ss, emailInput, codeInput, details, makeIndividual) {
  var email = String(emailInput || '').trim().toLowerCase();
  var code = String(codeInput || '').trim().toUpperCase();
  var records = readAllRecords_(ss);
  var match = null;
  for (var i = 0; i < records.length; i++) {
    var rec = records[i];
    var recEmail = String((rec.internDetails && rec.internDetails.email) || '').trim().toLowerCase();
    var recCode = String((rec.portal && rec.portal.accessCode) || '').trim().toUpperCase();
    if (recEmail === email && recCode === code) {
      match = rec;
      break;
    }
  }

  if (!match) {
    return { ok: false, error: 'Authentication failed. Please sign in again.' };
  }
  if (String(match.status || 'draft').toLowerCase() !== 'draft' || isRecordReleased_(match)) {
    return {
      ok: false,
      error: 'Your details are locked because your supervisor has finalized or endorsed your assessment.',
    };
  }

  var d = details || {};
  match.internDetails = {
    fullName: String(d.fullName || match.internDetails.fullName || '').trim(),
    email: match.internDetails.email,
    institution: String(d.institution || '').trim(),
    courseOfStudy: String(d.courseOfStudy || '').trim(),
    department: String(d.department || '').trim(),
    internshipPeriod: String(d.internshipPeriod || '').trim(),
    supervisorName: String(d.supervisorName || '').trim(),
  };
  match.updatedAt = new Date().toISOString();
  upsertSingleRecord_(ss, match, makeIndividual);

  var safe = sanitizeRecordForIntern_(match);
  return { ok: true, released: safe.released, record: safe.record };
}

function deleteSingleRecord_(ss, id) {
  var sheet = ensureMasterSheet_(ss);
  var rowIndex = findRowById_(sheet, id);
  if (rowIndex < 0) return false;

  var tabName = String(sheet.getRange(rowIndex, 31).getValue() || '').trim();
  sheet.deleteRow(rowIndex);

  if (tabName && tabName !== CONFIG.MASTER_SHEET_NAME) {
    var individualSheet = ss.getSheetByName(tabName);
    if (individualSheet && ss.getSheets().length > 1) {
      ss.deleteSheet(individualSheet);
    }
  }
  return true;
}
