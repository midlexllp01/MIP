(function (global) {
  'use strict';

  const Midlex = (global.MidlexApp = global.MidlexApp || {});

  const ASSESSMENT_CRITERIA = [
    {
      sn: 1,
      key: 'attendance',
      label: 'Attendance and punctuality',
      description: 'Consistency in reporting on time, meeting schedules, and reliability.',
      maxPoints: 10,
    },
    {
      sn: 2,
      key: 'conduct',
      label: 'Professional conduct and discipline',
      description: 'Workplace ethics, adherence to Midlex policies, respect, and integrity.',
      maxPoints: 10,
    },
    {
      sn: 3,
      key: 'technical',
      label: 'Technical competence and knowledge',
      description: 'Application of domain knowledge, tools, methods, and technical proficiency.',
      maxPoints: 15,
    },
    {
      sn: 4,
      key: 'quality',
      label: 'Quality and accuracy of work',
      description: 'Thoroughness, precision, attention to detail, and adherence to standards.',
      maxPoints: 15,
    },
    {
      sn: 5,
      key: 'communication',
      label: 'Communication skills',
      description: 'Clarity in verbal/written reporting, active listening, and responsiveness.',
      maxPoints: 10,
    },
    {
      sn: 6,
      key: 'teamwork',
      label: 'Teamwork and collaboration',
      description: 'Cooperation with peers and supervisors, openness, and shared accountability.',
      maxPoints: 10,
    },
    {
      sn: 7,
      key: 'initiative',
      label: 'Initiative and problem-solving',
      description: 'Proactive ownership, resourcefulness, and independent troubleshooting.',
      maxPoints: 10,
    },
    {
      sn: 8,
      key: 'adaptability',
      label: 'Willingness to learn and adaptability',
      description: 'Receptiveness to feedback, curiosity, and agility under changing tasks.',
      maxPoints: 10,
    },
    {
      sn: 9,
      key: 'timeManagement',
      label: 'Time management and task delivery',
      description: 'Prioritization, meeting deadlines, and structured task execution.',
      maxPoints: 10,
    },
  ];

  const RATING_BANDS = [
    {
      label: 'Outstanding',
      rangeText: '90–100',
      pdfRange: '90-100',
      min: 90,
      max: 100,
      slug: 'outstanding',
      color: '#0E8A6D',
      bg: '#ECFDF5',
      text: '#065F46',
      border: '#A7F3D0',
      rgb: [14, 138, 109],
    },
    {
      label: 'Excellent',
      rangeText: '80–89',
      pdfRange: '80-89',
      min: 80,
      max: 89,
      slug: 'excellent',
      color: '#0284C7',
      bg: '#F0F9FF',
      text: '#075985',
      border: '#BAE6FD',
      rgb: [2, 132, 199],
    },
    {
      label: 'Very Good',
      rangeText: '70–79',
      pdfRange: '70-79',
      min: 70,
      max: 79,
      slug: 'very-good',
      color: '#4F46E5',
      bg: '#EEF2FF',
      text: '#3730A3',
      border: '#C7D2FE',
      rgb: [79, 70, 229],
    },
    {
      label: 'Good',
      rangeText: '60–69',
      pdfRange: '60-69',
      min: 60,
      max: 69,
      slug: 'good',
      color: '#D97706',
      bg: '#FFFBEB',
      text: '#92400E',
      border: '#FDE68A',
      rgb: [217, 119, 6],
    },
    {
      label: 'Satisfactory',
      rangeText: '50–59',
      pdfRange: '50-59',
      min: 50,
      max: 59,
      slug: 'satisfactory',
      color: '#EA580C',
      bg: '#FFF7ED',
      text: '#9A3412',
      border: '#FED7AA',
      rgb: [234, 88, 12],
    },
    {
      label: 'Needs Improvement',
      rangeText: 'Below 50',
      pdfRange: 'Below 50',
      min: 0,
      max: 49,
      slug: 'needs-improvement',
      color: '#E11D48',
      bg: '#FFF1F2',
      text: '#9F1239',
      border: '#FECDD3',
      rgb: [225, 29, 72],
    },
  ];

  const RECOMMENDATION_OPTIONS = [
    { key: 'future_opportunities', label: 'Recommended for future opportunities.' },
    { key: 'professional_development', label: 'Recommended for further professional development.' },
    { key: 'future_engagement', label: 'Consider for future engagement with Midlex.' },
    { key: 'not_recommended', label: 'Not recommended at this time.', exclusive: true },
  ];

  const CERTIFICATION_STATEMENT =
    "I certify that this report card represents a fair and objective assessment of the intern's performance, conduct, commitment and participation throughout the internship programme.";

  const DEFAULT_BRANDING = {
    organizationName: 'MIDLEX',
    programmeTitle: 'INTERNSHIP PROGRAMME INDIVIDUAL INTERN ASSESSMENT REPORT CARD',
    cohortLabel: 'COHORT TWO (2026)',
    tagline: 'Learn. Grow. Impact.',
    logoMode: 'official', // 'official' | 'custom' | 'crest'
    officialLogoPath: './assets/midlex-logo.png',
    logoDataUrl: null,
    printTheme: 'corporate',
  };

  function getActiveLogoSrc(branding) {
    if (!branding) return './assets/midlex-logo.png';
    if (branding.logoMode === 'custom' && branding.logoDataUrl) {
      return branding.logoDataUrl;
    }
    if (branding.logoMode === 'crest') {
      return null;
    }
    return branding.officialLogoPath || './assets/midlex-logo.png';
  }

  function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function clampScore(value, maxPoints) {
    const num = Number(value);
    if (Number.isNaN(num)) return 0;
    return Math.max(0, Math.min(maxPoints, Math.round(num)));
  }

  function getRatingBandForScore(score) {
    const rounded = Math.round(score);
    return (
      RATING_BANDS.find((band) => rounded >= band.min && rounded <= band.max) ||
      RATING_BANDS[RATING_BANDS.length - 1]
    );
  }

  function calculateScoreSummary(scores) {
    let totalScore = 0;
    let scoredCount = 0;
    let maxPossible = 0;

    for (const c of ASSESSMENT_CRITERIA) {
      maxPossible += c.maxPoints;
      const raw = scores ? scores[c.key] : null;
      if (raw !== null && raw !== undefined && raw !== '' && !Number.isNaN(Number(raw))) {
        totalScore += clampScore(Number(raw), c.maxPoints);
        scoredCount += 1;
      }
    }

    const hasAnyScore = scoredCount > 0;
    return {
      totalScore,
      maxPossible,
      scoredCount,
      totalCriteria: ASSESSMENT_CRITERIA.length,
      isComplete: scoredCount === ASSESSMENT_CRITERIA.length,
      hasAnyScore,
      ratingBand: hasAnyScore ? getRatingBandForScore(totalScore) : null,
    };
  }

  function createEmptySignature() {
    return { mode: 'blank', typedText: '', imageDataUrl: null };
  }

  function createEmptyScores() {
    const scores = {};
    for (const c of ASSESSMENT_CRITERIA) {
      scores[c.key] = null;
    }
    return scores;
  }

  function generateId() {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) {
      return crypto.randomUUID();
    }
    return 'midlex-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
  }

  function generateAccessCode() {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let suffix = '';
    for (let i = 0; i < 5; i++) {
      suffix += alphabet[Math.floor(Math.random() * alphabet.length)];
    }
    return 'MLX-' + suffix;
  }

  function ensurePortalFields(rec) {
    if (!rec) return rec;
    if (!rec.internDetails) rec.internDetails = {};
    if (rec.internDetails.email === undefined) rec.internDetails.email = '';
    if (!rec.portal) {
      rec.portal = {
        accessCode: generateAccessCode(),
        releasedToIntern: rec.status === 'endorsed',
        selfOnboardedAt: null,
      };
    } else {
      if (!rec.portal.accessCode) rec.portal.accessCode = generateAccessCode();
      if (typeof rec.portal.releasedToIntern !== 'boolean') {
        rec.portal.releasedToIntern = rec.status === 'endorsed';
      }
    }
    return rec;
  }

  function isReleasedToIntern(rec) {
    if (!rec) return false;
    return rec.status === 'endorsed' || Boolean(rec.portal && rec.portal.releasedToIntern);
  }

  function createNewAssessment(overrides) {
    const now = new Date().toISOString();
    return Object.assign(
      {
        id: generateId(),
        isSample: false,
        status: 'draft',
        createdAt: now,
        updatedAt: now,
        internDetails: {
          fullName: '',
          email: '',
          institution: '',
          courseOfStudy: '',
          department: '',
          internshipPeriod: 'January 2026 – June 2026',
          supervisorName: '',
        },
        portal: {
          accessCode: generateAccessCode(),
          releasedToIntern: false,
          selfOnboardedAt: null,
        },
        scores: createEmptyScores(),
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
          supervisorSignature: createEmptySignature(),
          supervisorDate: '',
          coordinatorName: '',
          coordinatorSignature: createEmptySignature(),
          coordinatorDate: '',
        },
      },
      overrides || {}
    );
  }

  function createBlankPrintableAssessment() {
    const rec = createNewAssessment();
    rec.internDetails.internshipPeriod = '';
    return rec;
  }

  function createSampleAssessments() {
    const now = new Date().toISOString();
    return [
      {
        id: 'sample-midlex-001',
        isSample: true,
        status: 'endorsed',
        createdAt: now,
        updatedAt: now,
        internDetails: {
          fullName: 'Amara Okafor',
          email: 'amara.okafor@midlex-intern.test',
          institution: 'University of Lagos',
          courseOfStudy: 'B.Sc. Computer Science',
          department: 'Product & Engineering Unit',
          internshipPeriod: 'January 2026 – June 2026',
          supervisorName: 'Engr. Tunde Adeyemi',
        },
        portal: {
          accessCode: 'MLX-2026A',
          releasedToIntern: true,
          selfOnboardedAt: now,
        },
        scores: {
          attendance: 10,
          conduct: 10,
          technical: 14,
          quality: 14,
          communication: 9,
          teamwork: 9,
          initiative: 9,
          adaptability: 10,
          timeManagement: 9,
        },
        comments: {
          keyTasks:
            'Assisted with front-end component implementation, QA regression testing, sprint documentation, and internal analytics dashboard prototyping for Cohort Two deliverables.',
          notableStrengths:
            'Exceptional technical grasp and rapid onboarding speed. Consistently delivered clean, well-documented work ahead of sprint deadlines and collaborated effortlessly across product and engineering teams.',
          areasForImprovement:
            'Continue building confidence when presenting architectural trade-offs to senior stakeholders and estimating timelines for ambiguous multi-team deliverables.',
          generalAssessment:
            'Amara delivered an outstanding internship tenure, embodying Midlex\'s "Learn. Grow. Impact." ethos. She consistently exceeded expectations and is strongly recommended for future roles.',
        },
        recommendations: ['future_opportunities', 'future_engagement'],
        approval: {
          supervisorName: 'Engr. Tunde Adeyemi',
          supervisorDesignation: 'Lead Systems Engineer',
          supervisorSignature: { mode: 'typed', typedText: 'Tunde Adeyemi', imageDataUrl: null },
          supervisorDate: '2026-06-26',
          coordinatorName: 'Chidinma Eze',
          coordinatorSignature: { mode: 'typed', typedText: 'Chidinma Eze', imageDataUrl: null },
          coordinatorDate: '2026-06-29',
        },
      },
      {
        id: 'sample-midlex-002',
        isSample: true,
        status: 'completed',
        createdAt: now,
        updatedAt: now,
        internDetails: {
          fullName: 'David Mensah',
          email: 'david.mensah@midlex-intern.test',
          institution: 'Covenant University',
          courseOfStudy: 'B.Sc. Business Administration',
          department: 'Operations & Strategy Unit',
          internshipPeriod: 'January 2026 – June 2026',
          supervisorName: 'Grace Nwosu',
        },
        portal: {
          accessCode: 'MLX-2026D',
          releasedToIntern: false,
          selfOnboardedAt: now,
        },
        scores: {
          attendance: 9,
          conduct: 9,
          technical: 12,
          quality: 12,
          communication: 9,
          teamwork: 9,
          initiative: 8,
          adaptability: 8,
          timeManagement: 8,
        },
        comments: {
          keyTasks:
            'Compiled weekly operational KPI briefs, coordinated stakeholder scheduling, assisted with vendor benchmarking research, and maintained internal process tracking sheets.',
          notableStrengths:
            'Highly professional demeanor, articulate communication skills, and strong collaborative spirit. Dependable and calm during high-volume reporting cycles.',
          areasForImprovement:
            'Deepen spreadsheet automation and data modeling proficiency to accelerate recurring operational analyses and minimize manual checks.',
          generalAssessment:
            'David demonstrated excellent growth throughout Cohort Two and made solid operational contributions. With continued analytical skill development, he is well positioned for analyst roles.',
        },
        recommendations: ['future_opportunities', 'professional_development'],
        approval: {
          supervisorName: 'Grace Nwosu',
          supervisorDesignation: 'Operations Manager',
          supervisorSignature: { mode: 'typed', typedText: 'Grace Nwosu', imageDataUrl: null },
          supervisorDate: '2026-06-25',
          coordinatorName: 'Chidinma Eze',
          coordinatorSignature: createEmptySignature(),
          coordinatorDate: '',
        },
      },
    ];
  }

  function formatDisplayDate(dateStr) {
    if (!dateStr) return '';
    const parts = String(dateStr).split('-');
    if (parts.length !== 3) return String(dateStr);
    const year = Number(parts[0]);
    const month = Number(parts[1]);
    const day = Number(parts[2]);
    if (!year || !month || !day) return String(dateStr);
    const dt = new Date(year, month - 1, day);
    return dt.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  }

  function formatRelativeTime(iso) {
    if (!iso) return '';
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return '';
    return dt.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  }

  function generateDraftComments(record) {
    const name = (record.internDetails.fullName || '').trim() || 'The intern';
    const dept = (record.internDetails.department || '').trim() || 'their assigned unit';
    const summary = calculateScoreSummary(record.scores);

    const scored = ASSESSMENT_CRITERIA.map((c) => {
      const score = record.scores[c.key];
      return {
        criterion: c,
        score,
        ratio: score !== null && score !== undefined ? Number(score) / c.maxPoints : null,
      };
    }).filter((item) => item.ratio !== null);

    const high = [...scored].sort((a, b) => b.ratio - a.ratio);
    const low = [...scored].sort((a, b) => a.ratio - b.ratio);

    const topTwo = high.slice(0, 2).map((s) => s.criterion.label.toLowerCase());
    const growth = low
      .filter((s) => s.ratio < 0.85)
      .slice(0, 2)
      .map((s) => s.criterion.label.toLowerCase());

    const ratingPhrase = summary.ratingBand ? summary.ratingBand.label.toLowerCase() : 'steady';

    return {
      keyTasks:
        'Supported daily operations and project deliverables within ' +
        dept +
        ', including documentation, workflow coordination, and assigned technical tasks throughout the internship period.',
      notableStrengths:
        topTwo.length > 0
          ? name +
            ' demonstrated strong capability in ' +
            topTwo.join(' and ') +
            '. Maintained a constructive attitude and contributed meaningfully to unit deliverables.'
          : name +
            ' brought positive energy, reliability, and strong commitment to assigned responsibilities within ' +
            dept +
            '.',
      areasForImprovement:
        growth.length > 0
          ? 'Continue strengthening ' +
            growth.join(' and ') +
            ' through structured feedback cycles, proactive check-ins, and exposure to broader project scenarios.'
          : 'Continue taking on higher-complexity initiatives and presenting project outcomes independently to build senior-level readiness.',
      generalAssessment: summary.hasAnyScore
        ? 'Overall, ' +
          name +
          ' achieved a ' +
          ratingPhrase +
          ' performance score of ' +
          summary.totalScore +
          '/100. ' +
          name +
          ' reflected the Midlex "Learn. Grow. Impact." values well and built a strong foundation for future professional growth.'
        : 'Overall, ' +
          name +
          ' demonstrated consistent engagement during the Midlex internship programme and made meaningful progress across assigned unit objectives.',
    };
  }

  function sanitizeFilename(text) {
    return String(text || 'Intern')
      .trim()
      .replace(/[^a-zA-Z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 50) || 'Intern';
  }

  Midlex.data = {
    ASSESSMENT_CRITERIA,
    RATING_BANDS,
    RECOMMENDATION_OPTIONS,
    CERTIFICATION_STATEMENT,
    DEFAULT_BRANDING,
    getActiveLogoSrc,
    escapeHtml,
    clampScore,
    getRatingBandForScore,
    calculateScoreSummary,
    createEmptySignature,
    createEmptyScores,
    generateId,
    generateAccessCode,
    ensurePortalFields,
    isReleasedToIntern,
    createNewAssessment,
    createBlankPrintableAssessment,
    createSampleAssessments,
    formatDisplayDate,
    formatRelativeTime,
    generateDraftComments,
    sanitizeFilename,
  };
})(window);
