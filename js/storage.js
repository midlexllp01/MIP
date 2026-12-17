(function (global) {
  'use strict';

  const Midlex = (global.MidlexApp = global.MidlexApp || {});

  const ASSESSMENTS_KEY = 'midlex_internship_assessments_v1';
  const BRANDING_KEY = 'midlex_internship_branding_v1';
  const INITIALIZED_KEY = 'midlex_internship_initialized_v1';

  function loadAssessments() {
    try {
      const raw = localStorage.getItem(ASSESSMENTS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return parsed.map((rec) => {
            // Upgrade sample records cleanly with known demo portal credentials if missing
            if (rec && rec.id === 'sample-midlex-001' && (!rec.internDetails || !rec.internDetails.email)) {
              rec.internDetails = Object.assign({}, rec.internDetails, { email: 'amara.okafor@midlex-intern.test' });
              rec.portal = { accessCode: 'MLX-2026A', releasedToIntern: true, selfOnboardedAt: rec.createdAt };
            } else if (rec && rec.id === 'sample-midlex-002' && (!rec.internDetails || !rec.internDetails.email)) {
              rec.internDetails = Object.assign({}, rec.internDetails, { email: 'david.mensah@midlex-intern.test' });
              rec.portal = { accessCode: 'MLX-2026D', releasedToIntern: false, selfOnboardedAt: rec.createdAt };
            }
            return Midlex.data.ensurePortalFields(rec);
          });
        }
      }
      const initialized = localStorage.getItem(INITIALIZED_KEY);
      if (!initialized) {
        const samples = Midlex.data.createSampleAssessments();
        localStorage.setItem(ASSESSMENTS_KEY, JSON.stringify(samples));
        localStorage.setItem(INITIALIZED_KEY, 'true');
        return samples;
      }
      return [];
    } catch (err) {
      console.warn('Could not read assessments from localStorage:', err);
      return Midlex.data.createSampleAssessments();
    }
  }

  function saveAssessments(records) {
    try {
      localStorage.setItem(ASSESSMENTS_KEY, JSON.stringify(records));
      localStorage.setItem(INITIALIZED_KEY, 'true');
      return true;
    } catch (err) {
      console.error('Could not save assessments to localStorage:', err);
      return false;
    }
  }

  function loadBranding() {
    try {
      const raw = localStorage.getItem(BRANDING_KEY);
      if (!raw) return Object.assign({}, Midlex.data.DEFAULT_BRANDING);
      const parsed = JSON.parse(raw);
      const merged = Object.assign({}, Midlex.data.DEFAULT_BRANDING, parsed);
      // Upgrade older saved settings without logoMode to show the official Midlex logo by default
      if (!parsed.logoMode) {
        merged.logoMode = parsed.logoDataUrl ? 'custom' : 'official';
      }
      return merged;
    } catch {
      return Object.assign({}, Midlex.data.DEFAULT_BRANDING);
    }
  }

  function saveBranding(branding) {
    try {
      localStorage.setItem(BRANDING_KEY, JSON.stringify(branding));
      return true;
    } catch (err) {
      console.error('Could not save branding to localStorage:', err);
      return false;
    }
  }

  function triggerBlobDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1200);
  }

  function escapeCsvCell(value) {
    const text = value === null || value === undefined ? '' : String(value);
    if (/[",\n\r]/.test(text)) {
      return '"' + text.replace(/"/g, '""') + '"';
    }
    return text;
  }

  function exportCohortCsv(records, cohortLabel) {
    const { ASSESSMENT_CRITERIA, RECOMMENDATION_OPTIONS, calculateScoreSummary, sanitizeFilename } =
      Midlex.data;

    const headers = [
      'Full Name',
      'Institution',
      'Course of Study',
      'Department/Unit',
      'Internship Period',
      'Supervisor',
      ...ASSESSMENT_CRITERIA.map((c) => `${c.label} (/${c.maxPoints})`),
      'Total Score (/100)',
      'Overall Performance Rating',
      'Recommendations',
      'Status',
      'Supervisor Designation',
      'Supervisor Date',
      'Coordinator Name',
      'Coordinator Date',
    ];

    const rows = records.map((rec) => {
      const summary = calculateScoreSummary(rec.scores);
      const recs = (rec.recommendations || [])
        .map((key) => {
          const opt = RECOMMENDATION_OPTIONS.find((o) => o.key === key);
          return opt ? opt.label : key;
        })
        .join(' | ');

      return [
        rec.internDetails.fullName,
        rec.internDetails.institution,
        rec.internDetails.courseOfStudy,
        rec.internDetails.department,
        rec.internDetails.internshipPeriod,
        rec.internDetails.supervisorName || rec.approval.supervisorName,
        ...ASSESSMENT_CRITERIA.map((c) => (rec.scores[c.key] ?? '')),
        summary.hasAnyScore ? summary.totalScore : '',
        summary.ratingBand ? summary.ratingBand.label : 'Pending',
        recs,
        (rec.status || 'draft').toUpperCase(),
        rec.approval.supervisorDesignation,
        rec.approval.supervisorDate,
        rec.approval.coordinatorName,
        rec.approval.coordinatorDate,
      ].map(escapeCsvCell);
    });

    const csv = [headers.map(escapeCsvCell).join(','), ...rows.map((r) => r.join(','))].join('\r\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    triggerBlobDownload(blob, `Midlex_Cohort_Assessments_${sanitizeFilename(cohortLabel)}.csv`);
  }

  function exportJsonBackup(records, branding) {
    const payload = {
      version: 1,
      exportedAt: new Date().toISOString(),
      branding,
      assessments: records,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const dateTag = new Date().toISOString().slice(0, 10);
    triggerBlobDownload(blob, `Midlex_Internship_Backup_${dateTag}.json`);
  }

  function parseJsonBackup(text) {
    const parsed = JSON.parse(text);
    if (Array.isArray(parsed)) {
      return { assessments: parsed };
    }
    if (parsed && Array.isArray(parsed.assessments)) {
      return { assessments: parsed.assessments, branding: parsed.branding };
    }
    throw new Error('Invalid backup format. Please select a Midlex JSON backup file.');
  }

  // Resize/compress uploaded images (logos/signatures) so localStorage stays lightweight and crisp
  function processImageFile(file, maxWidth, maxHeight) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Could not read image file.'));
      reader.onload = () => {
        const src = reader.result;
        const img = new Image();
        img.onerror = () => reject(new Error('Unsupported or corrupted image file.'));
        img.onload = () => {
          let w = img.naturalWidth || img.width;
          let h = img.naturalHeight || img.height;
          if (!w || !h) {
            resolve(src);
            return;
          }
          const ratio = Math.min(1, maxWidth / w, maxHeight / h);
          w = Math.max(1, Math.round(w * ratio));
          h = Math.max(1, Math.round(h * ratio));

          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.clearRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL('image/png'));
        };
        img.src = src;
      };
      reader.readAsDataURL(file);
    });
  }

  Midlex.storage = {
    loadAssessments,
    saveAssessments,
    loadBranding,
    saveBranding,
    triggerBlobDownload,
    exportCohortCsv,
    exportJsonBackup,
    parseJsonBackup,
    processImageFile,
  };
})(window);
