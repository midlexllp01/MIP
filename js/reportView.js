(function (global) {
  'use strict';

  const Midlex = (global.MidlexApp = global.MidlexApp || {});

  function renderLogoHtml(branding, variant, monochrome) {
    const { escapeHtml, getActiveLogoSrc } = Midlex.data;
    const logoSrc = getActiveLogoSrc(branding);
    if (logoSrc) {
      const cls =
        variant === 'document'
          ? `doc-logo-img${monochrome ? ' doc-logo-img--mono' : ''}`
          : 'nav-logo-img';
      return `<img src="${escapeHtml(logoSrc)}" alt="${escapeHtml(branding.organizationName)} Logo" class="${cls}" />`;
    }

    const primaryBg = monochrome ? '#111827' : '#0B4F24';
    const accent = monochrome ? '#6B7280' : '#C99B32';
    const gold = monochrome ? '#9CA3AF' : '#E5C158';
    const size = variant === 'document' ? 40 : 34;

    return `
      <div class="brand-lockup ${variant === 'document' ? 'brand-lockup--doc' : ''}">
        <svg width="${size}" height="${size}" viewBox="0 0 44 44" fill="none" aria-hidden="true">
          <rect width="44" height="44" rx="10" fill="${primaryBg}" />
          <path d="M11 31V13L22 23.5L33 13V31" stroke="#FFFFFF" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" />
          <path d="M17 31H27" stroke="${accent}" stroke-width="3.2" stroke-linecap="round" />
          <circle cx="22" cy="12" r="2.3" fill="${gold}" />
        </svg>
        <div class="brand-lockup__text">
          <div class="brand-lockup__name" style="color:${primaryBg}">${escapeHtml(branding.organizationName)}</div>
          <div class="brand-lockup__sub" style="color:${accent}">${escapeHtml(
      variant === 'document' ? branding.tagline : branding.cohortLabel
    )}</div>
        </div>
      </div>
    `;
  }

  function renderSignatureVisual(sig) {
    const { escapeHtml } = Midlex.data;
    if (!sig || sig.mode === 'blank') {
      return '<div class="doc-sig-blank"></div>';
    }
    if (sig.mode === 'typed' && sig.typedText && sig.typedText.trim()) {
      return `<div class="doc-sig-typed">${escapeHtml(sig.typedText.trim())}</div>`;
    }
    if ((sig.mode === 'drawn' || sig.mode === 'uploaded') && sig.imageDataUrl) {
      return `<img src="${sig.imageDataUrl}" alt="Signature" class="doc-sig-image" />`;
    }
    return '<div class="doc-sig-blank"></div>';
  }

  function renderReportCardHtml(record, branding) {
    const {
      ASSESSMENT_CRITERIA,
      RATING_BANDS,
      RECOMMENDATION_OPTIONS,
      CERTIFICATION_STATEMENT,
      calculateScoreSummary,
      formatDisplayDate,
      escapeHtml,
    } = Midlex.data;

    const summary = calculateScoreSummary(record.scores);
    const mono = branding.printTheme === 'monochrome';
    const themeClass = mono ? 'report-doc report-doc--mono' : 'report-doc';

    const detailsRows = [
      ['Full Name', record.internDetails.fullName],
      ['Institution', record.internDetails.institution],
      ['Course of Study', record.internDetails.courseOfStudy],
      ['Department / Unit', record.internDetails.department],
      ['Internship Period', record.internDetails.internshipPeriod],
      ['Name of Supervisor', record.internDetails.supervisorName],
    ];

    const scorecardRowsHtml = ASSESSMENT_CRITERIA.map((c) => {
      const val = record.scores[c.key];
      const hasVal = val !== null && val !== undefined;
      return `
        <tr>
          <td class="doc-td-center doc-muted-strong">${c.sn}</td>
          <td>${escapeHtml(c.label)}</td>
          <td class="doc-td-center doc-muted">${c.maxPoints}</td>
          <td class="doc-td-center ${hasVal ? 'doc-score-filled' : 'doc-score-empty'}">
            ${hasVal ? `${val} / ${c.maxPoints}` : `___ / ${c.maxPoints}`}
          </td>
        </tr>
      `;
    }).join('');

    const commentPrompts = [
      ['1. Key Tasks and Responsibilities Undertaken', record.comments.keyTasks],
      ['2. Notable Strengths and Contributions', record.comments.notableStrengths],
      ['3. Areas for Improvement', record.comments.areasForImprovement],
      ['4. General Assessment', record.comments.generalAssessment],
    ];

    const commentsHtml = commentPrompts
      .map(([title, body]) => {
        const trimmed = (body || '').trim();
        return `
          <div class="doc-comment-box avoid-break">
            <div class="doc-comment-box__header">${escapeHtml(title)}</div>
            <div class="doc-comment-box__body">
              ${
                trimmed
                  ? `<p>${escapeHtml(trimmed).replace(/\n/g, '<br />')}</p>`
                  : `<div class="doc-writing-lines"><span></span><span></span></div>`
              }
            </div>
          </div>
        `;
      })
      .join('');

    const ratingRowsHtml = RATING_BANDS.map((band) => {
      const isActive = summary.ratingBand && summary.ratingBand.label === band.label;
      return `
        <tr class="${isActive ? 'doc-rating-row--active' : ''}">
          <td>${escapeHtml(band.rangeText)}</td>
          <td>
            <span class="doc-rating-label">
              ${escapeHtml(band.label)}
              ${isActive ? '<span class="doc-active-dot" aria-label="Selected">✓</span>' : ''}
            </span>
          </td>
        </tr>
      `;
    }).join('');

    const recommendationsHtml = RECOMMENDATION_OPTIONS.map((opt) => {
      const checked = (record.recommendations || []).includes(opt.key);
      return `
        <div class="doc-rec-item ${checked ? 'doc-rec-item--checked' : ''}">
          <span class="doc-checkbox ${checked ? 'doc-checkbox--checked' : ''}">${checked ? '✓' : ''}</span>
          <span>${escapeHtml(opt.label)}</span>
        </div>
      `;
    }).join('');

    const activeBandBadgeStyle =
      summary.ratingBand && !mono
        ? `background:${summary.ratingBand.color}; color:#ffffff;`
        : summary.ratingBand
        ? `background:#111827; color:#ffffff;`
        : '';

    const internFooterName = record.internDetails.fullName
      ? `Intern: ${escapeHtml(record.internDetails.fullName)}`
      : 'Individual Intern Assessment Report Card';

    return `
      <div class="${themeClass}">
        <!-- PAGE 1 -->
        <article class="report-page">
          <div class="doc-top-ribbon">
            <span class="doc-top-ribbon__primary"></span>
            <span class="doc-top-ribbon__accent"></span>
          </div>

          <header class="doc-header">
            <div class="doc-header__brand">
              ${renderLogoHtml(branding, 'document', mono)}
            </div>
            <div class="doc-header__cohort-pill">
              ${escapeHtml(branding.cohortLabel)}
            </div>
          </header>

          <div class="doc-title-block">
            <h1>${escapeHtml(branding.programmeTitle)}</h1>
            <div class="doc-title-block__meta">
              <span>${escapeHtml(branding.cohortLabel)}</span>
              <span class="doc-meta-sep">•</span>
              <span>${escapeHtml(branding.tagline.toUpperCase())}</span>
            </div>
          </div>

          <!-- SECTION A -->
          <section class="doc-section avoid-break">
            <div class="doc-section__bar">SECTION A: INTERN'S DETAILS</div>
            <table class="doc-table doc-table--details">
              <thead>
                <tr>
                  <th style="width:32%">Particulars</th>
                  <th>Information</th>
                </tr>
              </thead>
              <tbody>
                ${detailsRows
                  .map(
                    ([label, val]) => `
                  <tr>
                    <td class="doc-detail-key">${escapeHtml(label)}</td>
                    <td class="doc-detail-val">${
                      val && val.trim() ? escapeHtml(val) : '<span class="doc-blank-line"></span>'
                    }</td>
                  </tr>
                `
                  )
                  .join('')}
              </tbody>
            </table>
          </section>

          <!-- SECTION B -->
          <section class="doc-section avoid-break">
            <div class="doc-section__bar">SECTION B: PERFORMANCE SCORECARD</div>
            <p class="doc-scale-note">
              Assessment Scale: Each criterion is scored according to the maximum points allocated.
            </p>
            <table class="doc-table doc-table--scorecard">
              <thead>
                <tr>
                  <th class="doc-td-center" style="width:9%">S/N</th>
                  <th>Assessment Criteria</th>
                  <th class="doc-td-center" style="width:14%">Max Pts</th>
                  <th class="doc-td-center" style="width:18%">Score</th>
                </tr>
              </thead>
              <tbody>
                ${scorecardRowsHtml}
              </tbody>
              <tfoot>
                <tr class="doc-total-row">
                  <td colspan="2" class="doc-total-label">TOTAL SCORE</td>
                  <td class="doc-td-center">100</td>
                  <td class="doc-td-center doc-total-score">
                    ${summary.hasAnyScore ? `${summary.totalScore} / 100` : '___ / 100'}
                  </td>
                </tr>
              </tfoot>
            </table>
          </section>

          <footer class="doc-footer">
            <span class="doc-footer__brand">${escapeHtml(branding.organizationName)} — ${escapeHtml(branding.tagline)}</span>
            <span class="doc-footer__mid">${escapeHtml(branding.cohortLabel)} • Assessment Report Card</span>
            <span class="doc-footer__page">Page 1 of 2</span>
          </footer>
        </article>

        <!-- PAGE 2 -->
        <article class="report-page report-page-break">
          <div class="doc-cont-header">
            <span class="doc-cont-header__left">${escapeHtml(branding.organizationName)} • ${escapeHtml(branding.cohortLabel)}</span>
            <span class="doc-cont-header__right">${internFooterName}</span>
          </div>

          <!-- SECTION C -->
          <section class="doc-section">
            <div class="doc-section__bar">SECTION C: SUPERVISOR'S COMMENTS</div>
            <div class="doc-comments-stack">
              ${commentsHtml}
            </div>
          </section>

          <!-- SECTION D -->
          <section class="doc-section avoid-break">
            <div class="doc-section__bar">SECTION D: FINAL PERFORMANCE RATING</div>
            <div class="doc-rating-grid">
              <table class="doc-table doc-table--rating">
                <thead>
                  <tr>
                    <th style="width:40%">Score</th>
                    <th>Rating</th>
                  </tr>
                </thead>
                <tbody>
                  ${ratingRowsHtml}
                </tbody>
              </table>

              <div class="doc-rating-summary">
                <div class="doc-rating-summary__top-bar"></div>
                <div class="doc-rating-summary__block">
                  <div class="doc-rating-summary__label">Intern's Final Score</div>
                  <div class="doc-rating-summary__score">
                    ${
                      summary.hasAnyScore
                        ? `${summary.totalScore}<span> / 100</span>`
                        : `<span class="doc-score-placeholder">_____</span><span> / 100</span>`
                    }
                  </div>
                </div>
                <div class="doc-rating-summary__divider"></div>
                <div class="doc-rating-summary__block">
                  <div class="doc-rating-summary__label">Overall Performance Rating</div>
                  ${
                    summary.ratingBand
                      ? `<div class="doc-rating-summary__badge" style="${activeBandBadgeStyle}">${escapeHtml(
                          summary.ratingBand.label
                        )}</div>`
                      : `<div class="doc-rating-summary__blank"></div>`
                  }
                </div>
              </div>
            </div>
          </section>

          <!-- SECTION E -->
          <section class="doc-section avoid-break">
            <div class="doc-section__bar">SECTION E: SUPERVISOR'S RECOMMENDATION</div>
            <p class="doc-scale-note">Please tick the appropriate option:</p>
            <div class="doc-rec-grid">
              ${recommendationsHtml}
            </div>
          </section>

          <!-- SECTION F -->
          <section class="doc-section avoid-break">
            <div class="doc-section__bar">SECTION F: APPROVAL AND CERTIFICATION</div>
            <p class="doc-certification-box">${escapeHtml(CERTIFICATION_STATEMENT)}</p>

            <div class="doc-approval-grid">
              <div class="doc-sign-card">
                <div class="doc-sign-card__title">Supervisor Certification</div>
                <div class="doc-sign-card__body">
                  <div class="doc-sign-field">
                    <span class="doc-sign-field__label">Supervisor's Name:</span>
                    <span class="doc-sign-field__val">${escapeHtml(record.approval.supervisorName)}</span>
                  </div>
                  <div class="doc-sign-field">
                    <span class="doc-sign-field__label">Designation:</span>
                    <span class="doc-sign-field__val">${escapeHtml(record.approval.supervisorDesignation)}</span>
                  </div>
                  <div class="doc-sign-field doc-sign-field--sig">
                    <span class="doc-sign-field__label">Signature:</span>
                    <div class="doc-sign-field__sigbox">
                      ${renderSignatureVisual(record.approval.supervisorSignature)}
                    </div>
                  </div>
                  <div class="doc-sign-field">
                    <span class="doc-sign-field__label">Date:</span>
                    <span class="doc-sign-field__val">${escapeHtml(formatDisplayDate(record.approval.supervisorDate))}</span>
                  </div>
                </div>
              </div>

              <div class="doc-sign-card">
                <div class="doc-sign-card__title">Reviewed and Endorsed By</div>
                <div class="doc-sign-card__body">
                  <div class="doc-sign-field">
                    <span class="doc-sign-field__label">Programme Coordinator:</span>
                    <span class="doc-sign-field__val">${escapeHtml(record.approval.coordinatorName)}</span>
                  </div>
                  <div class="doc-sign-field doc-sign-field--sig doc-sign-field--sig-tall">
                    <span class="doc-sign-field__label">Signature:</span>
                    <div class="doc-sign-field__sigbox">
                      ${renderSignatureVisual(record.approval.coordinatorSignature)}
                    </div>
                  </div>
                  <div class="doc-sign-field">
                    <span class="doc-sign-field__label">Date:</span>
                    <span class="doc-sign-field__val">${escapeHtml(formatDisplayDate(record.approval.coordinatorDate))}</span>
                  </div>
                </div>
              </div>
            </div>
          </section>

          <footer class="doc-footer">
            <span class="doc-footer__brand">${escapeHtml(branding.organizationName)} — ${escapeHtml(branding.tagline)}</span>
            <span class="doc-footer__mid">${escapeHtml(branding.cohortLabel)} • Assessment Report Card</span>
            <span class="doc-footer__page">Page 2 of 2</span>
          </footer>
        </article>
      </div>
    `;
  }

  Midlex.reportView = {
    renderLogoHtml,
    renderReportCardHtml,
  };
})(window);
