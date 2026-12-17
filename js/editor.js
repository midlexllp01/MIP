(function (global) {
  'use strict';

  const Midlex = (global.MidlexApp = global.MidlexApp || {});

  function renderSignatureSection(roleKey, title, sigData) {
    const { escapeHtml } = Midlex.data;
    const modes = [
      { id: 'blank', label: 'Wet Ink' },
      { id: 'typed', label: 'Type' },
      { id: 'drawn', label: 'Draw' },
      { id: 'uploaded', label: 'Upload' },
    ];

    let bodyHtml = '';
    if (sigData.mode === 'blank') {
      bodyHtml = `
        <div class="sig-blank-note">
          Leaves a clean signature line on the report card for manual wet-ink signing after printing.
        </div>
      `;
    } else if (sigData.mode === 'typed') {
      bodyHtml = `
        <input
          type="text"
          class="field-input"
          data-sig-typed="${roleKey}"
          value="${escapeHtml(sigData.typedText || '')}"
          placeholder="Type name for cursive signature..."
        />
        <div class="sig-typed-preview">
          <span data-sig-typed-preview="${roleKey}">${escapeHtml(sigData.typedText || '')}</span>
        </div>
      `;
    } else if (sigData.mode === 'drawn') {
      bodyHtml = `
        <div class="sig-canvas-wrap">
          <canvas class="sig-canvas" width="520" height="150" data-sig-canvas="${roleKey}"></canvas>
          <div class="sig-canvas-guide"></div>
          <button type="button" class="btn btn--outline btn--sm sig-canvas-clear" data-sig-clear="${roleKey}">
            Clear
          </button>
        </div>
      `;
    } else if (sigData.mode === 'uploaded') {
      bodyHtml = `
        <div class="sig-upload-box">
          <input type="file" accept="image/png,image/jpeg,image/webp" hidden data-sig-file="${roleKey}" />
          ${
            sigData.imageDataUrl
              ? `
            <img src="${sigData.imageDataUrl}" alt="Uploaded signature" class="sig-upload-preview" />
            <div style="display:flex;gap:8px;">
              <button type="button" class="btn btn--outline btn--sm" data-sig-upload-trigger="${roleKey}">Replace Image</button>
              <button type="button" class="btn btn--danger-ghost btn--sm" data-sig-remove="${roleKey}">Remove</button>
            </div>
          `
              : `
            <button type="button" class="btn btn--outline btn--sm" data-sig-upload-trigger="${roleKey}">
              Upload PNG / JPG Signature
            </button>
            <span style="font-size:11.5px;color:#64748b;">Transparent PNG or white-background image works best</span>
          `
          }
        </div>
      `;
    }

    return `
      <div class="sig-widget" data-sig-widget="${roleKey}">
        <div class="sig-widget__head">
          <span class="field-label" style="margin:0;">${escapeHtml(title)}</span>
          <div class="sig-mode-tabs">
            ${modes
              .map(
                (m) => `
              <button
                type="button"
                class="${sigData.mode === m.id ? 'active' : ''}"
                data-sig-mode="${roleKey}:${m.id}"
              >${m.label}</button>
            `
              )
              .join('')}
          </div>
        </div>
        <div data-sig-body="${roleKey}">
          ${bodyHtml}
        </div>
      </div>
    `;
  }

  function renderEditorStudio(container, state, callbacks) {
    const {
      ASSESSMENT_CRITERIA,
      RATING_BANDS,
      RECOMMENDATION_OPTIONS,
      CERTIFICATION_STATEMENT,
      calculateScoreSummary,
      escapeHtml,
    } = Midlex.data;

    const record = state.activeRecord;
    const branding = state.branding;
    const layoutMode = state.editorLayout || 'split'; // 'split' | 'edit' | 'preview'
    const summary = calculateScoreSummary(record.scores);

    const gridClass =
      layoutMode === 'edit'
        ? 'studio-grid studio-grid--editor-only'
        : layoutMode === 'preview'
        ? 'studio-grid studio-grid--preview-only'
        : 'studio-grid';

    const scoreRowsHtml = ASSESSMENT_CRITERIA.map((c) => {
      const val = record.scores[c.key];
      const numVal = val === null || val === undefined ? 0 : val;
      const pct = val !== null && val !== undefined ? Math.round((numVal / c.maxPoints) * 100) : 0;

      return `
        <div class="score-row" data-criterion-row="${c.key}">
          <div class="score-row__info">
            <div class="score-row__title">
              <span class="score-row__sn">${c.sn}</span>
              <span>${escapeHtml(c.label)}</span>
            </div>
            <div class="score-row__desc">${escapeHtml(c.description)}</div>
          </div>
          <div class="score-row__controls">
            <input
              type="range"
              min="0"
              max="${c.maxPoints}"
              step="1"
              value="${numVal}"
              class="score-slider"
              data-score-slider="${c.key}"
              aria-label="${escapeHtml(c.label)} slider"
              style="background: linear-gradient(to right, #0B4F24 ${pct}%, #E2E8F0 ${pct}%);"
            />
            <div class="score-num-wrap">
              <input
                type="number"
                min="0"
                max="${c.maxPoints}"
                step="1"
                value="${val === null || val === undefined ? '' : val}"
                placeholder="—"
                class="score-num-input"
                data-score-input="${c.key}"
                aria-label="${escapeHtml(c.label)} score"
              />
              <span class="score-num-max">/${c.maxPoints}</span>
            </div>
          </div>
        </div>
      `;
    }).join('');

    const commentPrompts = [
      {
        key: 'keyTasks',
        num: '1.',
        label: 'Key Tasks and Responsibilities Undertaken',
        placeholder: 'Summarize core assignments, projects, and deliverables completed during the internship...',
      },
      {
        key: 'notableStrengths',
        num: '2.',
        label: 'Notable Strengths and Contributions',
        placeholder: 'Highlight standout capabilities, achievements, and positive contributions to the team...',
      },
      {
        key: 'areasForImprovement',
        num: '3.',
        label: 'Areas for Improvement',
        placeholder: 'Identify constructive growth opportunities and skills to strengthen moving forward...',
      },
      {
        key: 'generalAssessment',
        num: '4.',
        label: 'General Assessment',
        placeholder: 'Provide an overall evaluation of the intern’s tenure and professional readiness...',
      },
    ];

    container.innerHTML = `
      <div class="studio-bar">
        <div class="studio-bar__left">
          <button type="button" class="btn btn--outline btn--sm" data-action="back-dashboard">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg>
            Cohort Dashboard
          </button>

          <div class="live-score-chip" id="editor-header-score-chip">
            <span class="live-score-chip__num">${summary.hasAnyScore ? summary.totalScore : '—'} / 100</span>
            ${
              summary.ratingBand
                ? `<span class="rating-pill" style="background:${summary.ratingBand.bg};color:${summary.ratingBand.text};border-color:${summary.ratingBand.border};">${escapeHtml(
                    summary.ratingBand.label
                  )}</span>`
                : `<span class="rating-pill rating-pill--pending">Not Scored</span>`
            }
          </div>

          <span class="saved-indicator" id="editor-saved-indicator">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>
            Auto-saved
          </span>
        </div>

        <div class="studio-bar__left">
          <div class="view-tabs" role="tablist" aria-label="Editor layout">
            <button type="button" class="${layoutMode === 'split' ? 'active' : ''}" data-layout="split">Split View</button>
            <button type="button" class="${layoutMode === 'edit' ? 'active' : ''}" data-layout="edit">Form Only</button>
            <button type="button" class="${layoutMode === 'preview' ? 'active' : ''}" data-layout="preview">A4 Preview</button>
          </div>

          <button type="button" class="btn btn--outline btn--sm" data-action="print-active">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect width="12" height="8" x="6" y="14"/></svg>
            Print / Save PDF
          </button>

          <button type="button" class="btn btn--accent btn--sm" data-action="download-active-pdf">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/></svg>
            Download PDF
          </button>
        </div>
      </div>

      <div class="${gridClass}">
        ${
          layoutMode !== 'preview'
            ? `
          <div class="editor-stack">
            <div class="section-jump-bar">
              <div class="section-jump-bar__links">
                <button type="button" class="jump-pill" data-jump="sec-a">A. Details</button>
                <button type="button" class="jump-pill" data-jump="sec-b">B. Scorecard</button>
                <button type="button" class="jump-pill" data-jump="sec-c">C. Comments</button>
                <button type="button" class="jump-pill" data-jump="sec-d">D. Rating</button>
                <button type="button" class="jump-pill" data-jump="sec-e">E. Recommendation</button>
                <button type="button" class="jump-pill" data-jump="sec-f">F. Approval</button>
              </div>
              <div style="display:flex;align-items:center;gap:8px;">
                <span style="font-size:12px;font-weight:600;color:#64748b;">Status:</span>
                <select class="filter-select" data-record-status>
                  <option value="draft" ${record.status === 'draft' ? 'selected' : ''}>Draft</option>
                  <option value="completed" ${record.status === 'completed' ? 'selected' : ''}>Completed</option>
                  <option value="endorsed" ${record.status === 'endorsed' ? 'selected' : ''}>Endorsed</option>
                </select>
              </div>
            </div>

            <!-- SECTION A -->
            <section class="editor-card" id="sec-a">
              <div class="editor-card__head">
                <div class="editor-card__head-left">
                  <div class="section-badge">A</div>
                  <div>
                    <h2 class="editor-card__title">Section A: Intern's Details</h2>
                    <div class="editor-card__sub">Particulars and placement unit information</div>
                  </div>
                </div>
              </div>
              <div class="editor-card__body">
                <div class="form-grid">
                  <div>
                    <label class="field-label">Full Name</label>
                    <input type="text" class="field-input" data-detail="fullName" value="${escapeHtml(record.internDetails.fullName)}" placeholder="e.g., Amara Okafor" />
                  </div>
                  <div>
                    <label class="field-label">Intern Email (for Intern Portal Login)</label>
                    <input type="email" class="field-input" data-detail="email" value="${escapeHtml(record.internDetails.email || '')}" placeholder="e.g., intern@example.com" />
                  </div>
                  <div>
                    <label class="field-label">Institution</label>
                    <input type="text" class="field-input" data-detail="institution" value="${escapeHtml(record.internDetails.institution)}" placeholder="e.g., University of Lagos" />
                  </div>
                  <div>
                    <label class="field-label">Course of Study</label>
                    <input type="text" class="field-input" data-detail="courseOfStudy" value="${escapeHtml(record.internDetails.courseOfStudy)}" placeholder="e.g., B.Sc. Computer Science" />
                  </div>
                  <div>
                    <label class="field-label">Department / Unit</label>
                    <input type="text" class="field-input" data-detail="department" value="${escapeHtml(record.internDetails.department)}" placeholder="e.g., Product & Engineering Unit" />
                  </div>
                  <div>
                    <label class="field-label">Internship Period</label>
                    <input type="text" class="field-input" data-detail="internshipPeriod" value="${escapeHtml(record.internDetails.internshipPeriod)}" placeholder="e.g., January 2026 – June 2026" />
                  </div>
                  <div class="form-field--full">
                    <label class="field-label">Name of Supervisor</label>
                    <input type="text" class="field-input" data-detail="supervisorName" value="${escapeHtml(record.internDetails.supervisorName)}" placeholder="e.g., Engr. Tunde Adeyemi" />
                  </div>
                </div>

                <div class="portal-access-box">
                  <div class="portal-access-box__top">
                    <div>
                      <div class="portal-access-box__eyebrow">Individual Intern Portal Access</div>
                      <div class="portal-access-box__code-row">
                        <span class="portal-code-pill" id="editor-access-code">${escapeHtml((record.portal && record.portal.accessCode) || '')}</span>
                        <button type="button" class="btn btn--outline btn--sm" data-action="copy-portal-invite">Copy Portal Invite</button>
                        <button type="button" class="btn btn--ghost btn--sm" data-action="regen-access-code">Regenerate Code</button>
                      </div>
                    </div>
                    <label class="portal-release-toggle">
                      <input type="checkbox" data-portal-released ${Midlex.data.isReleasedToIntern(record) ? 'checked' : ''} />
                      <span>Release Report Card to Intern</span>
                    </label>
                  </div>
                  <p class="portal-access-box__note">
                    When unchecked (Draft), the intern can only view/edit their Section A details. Checking release (or setting status to Endorsed) unlocks their scored report card &amp; PDF download on <code>/intern</code>.
                  </p>
                </div>
              </div>
            </section>

            <!-- SECTION B -->
            <section class="editor-card" id="sec-b">
              <div class="editor-card__head">
                <div class="editor-card__head-left">
                  <div class="section-badge">B</div>
                  <div>
                    <h2 class="editor-card__title">Section B: Performance Scorecard</h2>
                    <div class="editor-card__sub" id="editor-scored-count">
                      Each criterion is scored according to max points allocated (${summary.scoredCount}/9 scored)
                    </div>
                  </div>
                </div>
                <button type="button" class="btn btn--outline btn--sm" data-action="reset-scores">Reset Scores</button>
              </div>
              <div class="score-list">
                ${scoreRowsHtml}
              </div>
              <div class="score-total-banner" id="editor-total-banner">
                <div>
                  <div class="score-total-banner__eyebrow">Total Calculated Score</div>
                  <div class="score-total-banner__sub">${
                    summary.isComplete
                      ? 'All 9 assessment criteria scored'
                      : `${summary.scoredCount} of 9 criteria scored`
                  }</div>
                </div>
                <div class="score-total-banner__right">
                  ${
                    summary.ratingBand
                      ? `<span class="score-total-banner__badge">${escapeHtml(summary.ratingBand.label)}</span>`
                      : ''
                  }
                  <div class="score-total-banner__value">
                    ${summary.hasAnyScore ? summary.totalScore : '—'}<span> / 100</span>
                  </div>
                </div>
              </div>
            </section>

            <!-- SECTION C -->
            <section class="editor-card" id="sec-c">
              <div class="editor-card__head">
                <div class="editor-card__head-left">
                  <div class="section-badge">C</div>
                  <div>
                    <h2 class="editor-card__title">Section C: Supervisor's Comments</h2>
                    <div class="editor-card__sub">Qualitative performance evaluation and developmental notes</div>
                  </div>
                </div>
                <button type="button" class="btn btn--outline btn--sm" data-action="draft-comments">
                  Draft Starter from Scores
                </button>
              </div>
              <div class="editor-card__body" style="display:flex;flex-direction:column;gap:14px;">
                ${commentPrompts
                  .map((p) => {
                    const text = record.comments[p.key] || '';
                    return `
                      <div>
                        <label class="field-label">
                          <span><strong style="color:#0B4F24;margin-right:4px;">${p.num}</strong>${escapeHtml(p.label)}</span>
                          <span class="field-label__count" data-comment-count="${p.key}">${text.length} chars</span>
                        </label>
                        <textarea
                          class="field-textarea"
                          rows="3"
                          data-comment="${p.key}"
                          placeholder="${escapeHtml(p.placeholder)}"
                        >${escapeHtml(text)}</textarea>
                      </div>
                    `;
                  })
                  .join('')}
              </div>
            </section>

            <!-- SECTION D -->
            <section class="editor-card" id="sec-d">
              <div class="editor-card__head">
                <div class="editor-card__head-left">
                  <div class="section-badge">D</div>
                  <div>
                    <h2 class="editor-card__title">Section D: Final Performance Rating</h2>
                    <div class="editor-card__sub">Auto-calculated from Section B scorecard total</div>
                  </div>
                </div>
              </div>
              <div class="editor-card__body">
                <div class="rating-editor-grid" id="editor-rating-section">
                  ${renderEditorRatingInner(summary)}
                </div>
              </div>
            </section>

            <!-- SECTION E -->
            <section class="editor-card" id="sec-e">
              <div class="editor-card__head">
                <div class="editor-card__head-left">
                  <div class="section-badge">E</div>
                  <div>
                    <h2 class="editor-card__title">Section E: Supervisor's Recommendation</h2>
                    <div class="editor-card__sub">Please tick the appropriate option(s)</div>
                  </div>
                </div>
              </div>
              <div class="editor-card__body">
                <div class="rec-grid" id="editor-rec-grid">
                  ${RECOMMENDATION_OPTIONS.map((opt) => {
                    const checked = (record.recommendations || []).includes(opt.key);
                    return `
                      <label class="rec-option ${checked ? 'rec-option--checked' : ''} ${opt.exclusive ? 'rec-option--exclusive' : ''}">
                        <input type="checkbox" data-rec="${opt.key}" ${checked ? 'checked' : ''} />
                        <span>${escapeHtml(opt.label)}</span>
                      </label>
                    `;
                  }).join('')}
                </div>
              </div>
            </section>

            <!-- SECTION F -->
            <section class="editor-card" id="sec-f">
              <div class="editor-card__head">
                <div class="editor-card__head-left">
                  <div class="section-badge">F</div>
                  <div>
                    <h2 class="editor-card__title">Section F: Approval and Certification</h2>
                    <div class="editor-card__sub">Supervisor sign-off and coordinator endorsement</div>
                  </div>
                </div>
              </div>
              <div class="editor-card__body">
                <div class="cert-callout">"${escapeHtml(CERTIFICATION_STATEMENT)}"</div>

                <div class="approval-block">
                  <div class="approval-block__title">Supervisor Certification</div>
                  <div class="form-grid">
                    <div>
                      <label class="field-label">Supervisor's Name</label>
                      <input type="text" class="field-input" data-approval="supervisorName" value="${escapeHtml(record.approval.supervisorName)}" placeholder="e.g., Engr. Tunde Adeyemi" />
                    </div>
                    <div>
                      <label class="field-label">Designation</label>
                      <input type="text" class="field-input" data-approval="supervisorDesignation" value="${escapeHtml(record.approval.supervisorDesignation)}" placeholder="e.g., Lead Systems Engineer" />
                    </div>
                  </div>

                  ${renderSignatureSection('supervisorSignature', "Supervisor's Signature", record.approval.supervisorSignature)}

                  <div style="max-width:220px;">
                    <label class="field-label">Date</label>
                    <input type="date" class="field-input" data-approval="supervisorDate" value="${escapeHtml(record.approval.supervisorDate)}" />
                  </div>
                </div>

                <div class="approval-block">
                  <div class="approval-block__title">Reviewed and Endorsed By</div>
                  <div>
                    <label class="field-label">Internship Programme Coordinator</label>
                    <input type="text" class="field-input" data-approval="coordinatorName" value="${escapeHtml(record.approval.coordinatorName)}" placeholder="e.g., Chidinma Eze" />
                  </div>

                  ${renderSignatureSection('coordinatorSignature', "Coordinator's Signature", record.approval.coordinatorSignature)}

                  <div style="max-width:220px;">
                    <label class="field-label">Date</label>
                    <input type="date" class="field-input" data-approval="coordinatorDate" value="${escapeHtml(record.approval.coordinatorDate)}" />
                  </div>
                </div>
              </div>
            </section>
          </div>
        `
            : ''
        }

        ${
          layoutMode !== 'edit'
            ? `
          <div class="studio-preview-col">
            <div class="preview-frame-head">
              <span class="preview-frame-head__label">Live Official A4 Report Card Preview</span>
              <span style="font-size:11.5px;color:#64748b;">2-Page Print-Ready Layout</span>
            </div>
            <div class="preview-scroll" id="live-preview-mount">
              ${Midlex.reportView.renderReportCardHtml(record, branding)}
            </div>
          </div>
        `
            : ''
        }
      </div>
    `;

    bindEditorEvents(container, state, callbacks);
  }

  function renderEditorRatingInner(summary) {
    const { RATING_BANDS, escapeHtml } = Midlex.data;
    return `
      <div class="mini-scale">
        <div class="mini-scale__row mini-scale__row--head">
          <span>Score Range</span>
          <span>Rating</span>
        </div>
        ${RATING_BANDS.map((band) => {
          const active = summary.ratingBand && summary.ratingBand.label === band.label;
          return `
            <div class="mini-scale__row ${active ? 'mini-scale__row--active' : ''}">
              <span>${escapeHtml(band.rangeText)}</span>
              <span>${escapeHtml(band.label)}${active ? ' ✓' : ''}</span>
            </div>
          `;
        }).join('')}
      </div>
      <div class="rating-readout">
        <div>
          <div class="rating-readout__label">Intern's Final Score</div>
          <div class="rating-readout__score">
            ${summary.hasAnyScore ? summary.totalScore : '—'}<span> / 100</span>
          </div>
        </div>
        <div>
          <div class="rating-readout__label">Overall Performance Rating</div>
          <div style="margin-top:8px;">
            ${
              summary.ratingBand
                ? `<span class="rating-pill" style="font-size:13px;padding:6px 14px;background:${summary.ratingBand.bg};color:${summary.ratingBand.text};border-color:${summary.ratingBand.border};">${escapeHtml(
                    summary.ratingBand.label
                  )}</span>`
                : `<span style="font-size:13px;color:#64748b;">Score criteria in Section B to compute</span>`
            }
          </div>
        </div>
      </div>
    `;
  }

  function refreshLiveScoreReadouts(container, record, branding) {
    const { calculateScoreSummary, escapeHtml } = Midlex.data;
    const summary = calculateScoreSummary(record.scores);

    // Header score chip
    const chip = container.querySelector('#editor-header-score-chip');
    if (chip) {
      chip.innerHTML = `
        <span class="live-score-chip__num">${summary.hasAnyScore ? summary.totalScore : '—'} / 100</span>
        ${
          summary.ratingBand
            ? `<span class="rating-pill" style="background:${summary.ratingBand.bg};color:${summary.ratingBand.text};border-color:${summary.ratingBand.border};">${escapeHtml(
                summary.ratingBand.label
              )}</span>`
            : `<span class="rating-pill rating-pill--pending">Not Scored</span>`
        }
      `;
    }

    // Scored count subtitle
    const countEl = container.querySelector('#editor-scored-count');
    if (countEl) {
      countEl.textContent = `Each criterion is scored according to max points allocated (${summary.scoredCount}/9 scored)`;
    }

    // Total banner
    const banner = container.querySelector('#editor-total-banner');
    if (banner) {
      banner.innerHTML = `
        <div>
          <div class="score-total-banner__eyebrow">Total Calculated Score</div>
          <div class="score-total-banner__sub">${
            summary.isComplete ? 'All 9 assessment criteria scored' : `${summary.scoredCount} of 9 criteria scored`
          }</div>
        </div>
        <div class="score-total-banner__right">
          ${
            summary.ratingBand
              ? `<span class="score-total-banner__badge">${escapeHtml(summary.ratingBand.label)}</span>`
              : ''
          }
          <div class="score-total-banner__value">
            ${summary.hasAnyScore ? summary.totalScore : '—'}<span> / 100</span>
          </div>
        </div>
      `;
    }

    // Section D rating box
    const ratingEl = container.querySelector('#editor-rating-section');
    if (ratingEl) {
      ratingEl.innerHTML = renderEditorRatingInner(summary);
    }

    // Live A4 Preview & Print root
    const previewMount = container.querySelector('#live-preview-mount');
    const html = Midlex.reportView.renderReportCardHtml(record, branding);
    if (previewMount) previewMount.innerHTML = html;
    const printRoot = document.getElementById('print-root');
    if (printRoot) printRoot.innerHTML = html;
  }

  function setupSignatureCanvas(canvas, sigData, onSaveDataUrl) {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    if (sigData.imageDataUrl) {
      const img = new Image();
      img.onload = () => ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      img.src = sigData.imageDataUrl;
    }

    let drawing = false;
    const getPos = (e) => {
      const rect = canvas.getBoundingClientRect();
      return {
        x: ((e.clientX - rect.left) * canvas.width) / rect.width,
        y: ((e.clientY - rect.top) * canvas.height) / rect.height,
      };
    };

    canvas.addEventListener('pointerdown', (e) => {
      canvas.setPointerCapture(e.pointerId);
      drawing = true;
      const p = getPos(e);
      ctx.strokeStyle = '#0B4F24';
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
    });

    canvas.addEventListener('pointermove', (e) => {
      if (!drawing) return;
      const p = getPos(e);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
    });

    const finish = () => {
      if (!drawing) return;
      drawing = false;
      onSaveDataUrl(canvas.toDataURL('image/png'));
    };

    canvas.addEventListener('pointerup', finish);
    canvas.addEventListener('pointercancel', finish);
  }

  function bindSignatureWidget(container, roleKey, state, callbacks, commit) {
    const widget = container.querySelector(`[data-sig-widget="${roleKey}"]`);
    if (!widget) return;

    const record = state.activeRecord;
    const sigData = record.approval[roleKey];

    // Mode switch buttons
    widget.querySelectorAll('[data-sig-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [, nextMode] = btn.getAttribute('data-sig-mode').split(':');
        const defaultName =
          roleKey === 'supervisorSignature'
            ? record.approval.supervisorName || record.internDetails.supervisorName
            : record.approval.coordinatorName;

        record.approval[roleKey] = Object.assign({}, sigData, {
          mode: nextMode,
          typedText: nextMode === 'typed' ? sigData.typedText || defaultName || '' : sigData.typedText,
        });
        commit(true);
        // Re-render just this signature widget cleanly
        const wrapper = document.createElement('div');
        wrapper.innerHTML = renderSignatureSection(
          roleKey,
          roleKey === 'supervisorSignature' ? "Supervisor's Signature" : "Coordinator's Signature",
          record.approval[roleKey]
        );
        const replacement = wrapper.firstElementChild;
        widget.replaceWith(replacement);
        bindSignatureWidget(container, roleKey, state, callbacks, commit);
      });
    });

    // Typed signature input
    const typedInput = widget.querySelector(`[data-sig-typed="${roleKey}"]`);
    if (typedInput) {
      typedInput.addEventListener('input', () => {
        record.approval[roleKey].typedText = typedInput.value;
        const preview = widget.querySelector(`[data-sig-typed-preview="${roleKey}"]`);
        if (preview) preview.textContent = typedInput.value;
        commit(true);
      });
    }

    // Drawn signature canvas
    const canvas = widget.querySelector(`[data-sig-canvas="${roleKey}"]`);
    if (canvas) {
      setupSignatureCanvas(canvas, record.approval[roleKey], (dataUrl) => {
        record.approval[roleKey].imageDataUrl = dataUrl;
        commit(true);
      });
    }

    const clearBtn = widget.querySelector(`[data-sig-clear="${roleKey}"]`);
    if (clearBtn && canvas) {
      clearBtn.addEventListener('click', () => {
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        record.approval[roleKey].imageDataUrl = null;
        commit(true);
      });
    }

    // Upload signature
    const fileInput = widget.querySelector(`[data-sig-file="${roleKey}"]`);
    const uploadTrigger = widget.querySelector(`[data-sig-upload-trigger="${roleKey}"]`);
    if (uploadTrigger && fileInput) {
      uploadTrigger.addEventListener('click', () => fileInput.click());
      fileInput.addEventListener('change', async () => {
        const file = fileInput.files && fileInput.files[0];
        if (!file) return;
        try {
          const dataUrl = await Midlex.storage.processImageFile(file, 480, 160);
          record.approval[roleKey].imageDataUrl = dataUrl;
          commit(true);
          const wrapper = document.createElement('div');
          wrapper.innerHTML = renderSignatureSection(
            roleKey,
            roleKey === 'supervisorSignature' ? "Supervisor's Signature" : "Coordinator's Signature",
            record.approval[roleKey]
          );
          widget.replaceWith(wrapper.firstElementChild);
          bindSignatureWidget(container, roleKey, state, callbacks, commit);
        } catch (err) {
          callbacks.onToast(err.message || 'Could not load signature image.');
        }
      });
    }

    const removeBtn = widget.querySelector(`[data-sig-remove="${roleKey}"]`);
    if (removeBtn) {
      removeBtn.addEventListener('click', () => {
        record.approval[roleKey].imageDataUrl = null;
        commit(true);
        const wrapper = document.createElement('div');
        wrapper.innerHTML = renderSignatureSection(
          roleKey,
          roleKey === 'supervisorSignature' ? "Supervisor's Signature" : "Coordinator's Signature",
          record.approval[roleKey]
        );
        widget.replaceWith(wrapper.firstElementChild);
        bindSignatureWidget(container, roleKey, state, callbacks, commit);
      });
    }
  }

  function bindEditorEvents(container, state, callbacks) {
    const { ASSESSMENT_CRITERIA, clampScore, createEmptyScores, generateDraftComments } = Midlex.data;
    const record = state.activeRecord;

    const commit = (refreshPreview) => {
      record.isSample = false;
      record.updatedAt = new Date().toISOString();
      callbacks.onRecordUpdated(record);
      if (refreshPreview) {
        refreshLiveScoreReadouts(container, record, state.branding);
      }
      const savedEl = container.querySelector('#editor-saved-indicator');
      if (savedEl) {
        savedEl.textContent = '✓ Saved just now';
      }
    };

    // Navigation & actions
    const backBtn = container.querySelector('[data-action="back-dashboard"]');
    if (backBtn) backBtn.addEventListener('click', callbacks.onBackToDashboard);

    const printBtn = container.querySelector('[data-action="print-active"]');
    if (printBtn) printBtn.addEventListener('click', () => callbacks.onPrint(record));

    const pdfBtn = container.querySelector('[data-action="download-active-pdf"]');
    if (pdfBtn) pdfBtn.addEventListener('click', () => callbacks.onDownloadPdf(record));

    // Layout mode switcher
    container.querySelectorAll('[data-layout]').forEach((btn) => {
      btn.addEventListener('click', () => {
        callbacks.onChangeLayout(btn.getAttribute('data-layout'));
      });
    });

    // Jump links
    container.querySelectorAll('[data-jump]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = document.getElementById(btn.getAttribute('data-jump'));
        if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    });

    // Status dropdown
    const statusSel = container.querySelector('[data-record-status]');
    const releaseToggle = container.querySelector('[data-portal-released]');
    if (statusSel) {
      statusSel.addEventListener('change', () => {
        record.status = statusSel.value;
        Midlex.data.ensurePortalFields(record);
        if (record.status === 'endorsed') {
          record.portal.releasedToIntern = true;
          if (releaseToggle) releaseToggle.checked = true;
        }
        commit(false);
      });
    }

    if (releaseToggle) {
      releaseToggle.addEventListener('change', () => {
        Midlex.data.ensurePortalFields(record);
        record.portal.releasedToIntern = releaseToggle.checked;
        commit(false);
        callbacks.onToast(
          releaseToggle.checked
            ? 'Report card released — intern can now view & download their PDF on /intern.'
            : 'Report card hidden from intern portal until released.'
        );
      });
    }

    const copyInviteBtn = container.querySelector('[data-action="copy-portal-invite"]');
    if (copyInviteBtn) {
      copyInviteBtn.addEventListener('click', () => callbacks.onCopyPortalInvite(record));
    }

    const regenCodeBtn = container.querySelector('[data-action="regen-access-code"]');
    if (regenCodeBtn) {
      regenCodeBtn.addEventListener('click', () => {
        Midlex.data.ensurePortalFields(record);
        record.portal.accessCode = Midlex.data.generateAccessCode();
        const codeEl = container.querySelector('#editor-access-code');
        if (codeEl) codeEl.textContent = record.portal.accessCode;
        commit(false);
        callbacks.onToast(`Generated new access code: ${record.portal.accessCode}`);
      });
    }

    // Section A: Intern Details
    container.querySelectorAll('[data-detail]').forEach((input) => {
      const key = input.getAttribute('data-detail');
      input.addEventListener('input', () => {
        const prevSup = record.internDetails.supervisorName;
        record.internDetails[key] = input.value;
        if (
          key === 'supervisorName' &&
          (!record.approval.supervisorName || record.approval.supervisorName === prevSup)
        ) {
          record.approval.supervisorName = input.value;
          const supApprovalInput = container.querySelector('[data-approval="supervisorName"]');
          if (supApprovalInput) supApprovalInput.value = input.value;
        }
        commit(true);
      });
    });

    // Section B: Scorecard Sliders & Number inputs
    for (const c of ASSESSMENT_CRITERIA) {
      const slider = container.querySelector(`[data-score-slider="${c.key}"]`);
      const numInput = container.querySelector(`[data-score-input="${c.key}"]`);

      const updateSliderBg = (val) => {
        if (!slider) return;
        const pct = val !== null ? Math.round((val / c.maxPoints) * 100) : 0;
        slider.style.background = `linear-gradient(to right, #0B4F24 ${pct}%, #E2E8F0 ${pct}%)`;
      };

      if (slider) {
        slider.addEventListener('input', () => {
          const val = clampScore(slider.value, c.maxPoints);
          record.scores[c.key] = val;
          if (numInput) numInput.value = String(val);
          updateSliderBg(val);
          commit(true);
        });
      }

      if (numInput) {
        numInput.addEventListener('input', () => {
          if (numInput.value === '') {
            record.scores[c.key] = null;
            if (slider) slider.value = '0';
            updateSliderBg(null);
          } else {
            const val = clampScore(numInput.value, c.maxPoints);
            record.scores[c.key] = val;
            if (Number(numInput.value) > c.maxPoints) numInput.value = String(val);
            if (slider) slider.value = String(val);
            updateSliderBg(val);
          }
          commit(true);
        });
      }
    }

    const resetScoresBtn = container.querySelector('[data-action="reset-scores"]');
    if (resetScoresBtn) {
      resetScoresBtn.addEventListener('click', () => {
        record.scores = createEmptyScores();
        for (const c of ASSESSMENT_CRITERIA) {
          const slider = container.querySelector(`[data-score-slider="${c.key}"]`);
          const numInput = container.querySelector(`[data-score-input="${c.key}"]`);
          if (slider) {
            slider.value = '0';
            slider.style.background = 'linear-gradient(to right, #0B4F24 0%, #E2E8F0 0%)';
          }
          if (numInput) numInput.value = '';
        }
        commit(true);
        callbacks.onToast('Scorecard cleared.');
      });
    }

    // Section C: Comments
    container.querySelectorAll('[data-comment]').forEach((textarea) => {
      const key = textarea.getAttribute('data-comment');
      textarea.addEventListener('input', () => {
        record.comments[key] = textarea.value;
        const counter = container.querySelector(`[data-comment-count="${key}"]`);
        if (counter) counter.textContent = `${textarea.value.length} chars`;
        commit(true);
      });
    });

    const draftBtn = container.querySelector('[data-action="draft-comments"]');
    if (draftBtn) {
      draftBtn.addEventListener('click', () => {
        const hasText = Object.values(record.comments).some((v) => v && v.trim().length > 0);
        if (hasText && !window.confirm('Replace existing supervisor comments with a score-based draft?')) {
          return;
        }
        const drafts = generateDraftComments(record);
        record.comments = drafts;
        for (const [k, v] of Object.entries(drafts)) {
          const ta = container.querySelector(`[data-comment="${k}"]`);
          if (ta) ta.value = v;
          const counter = container.querySelector(`[data-comment-count="${k}"]`);
          if (counter) counter.textContent = `${v.length} chars`;
        }
        commit(true);
        callbacks.onToast('Draft comments generated from scores — edit to personalize.');
      });
    }

    // Section E: Recommendations
    container.querySelectorAll('[data-rec]').forEach((checkbox) => {
      const key = checkbox.getAttribute('data-rec');
      checkbox.addEventListener('change', () => {
        const current = new Set(record.recommendations || []);
        if (checkbox.checked) {
          if (key === 'not_recommended') {
            current.clear();
            current.add('not_recommended');
          } else {
            current.delete('not_recommended');
            current.add(key);
          }
        } else {
          current.delete(key);
        }
        record.recommendations = Array.from(current);

        // Sync visual state of all 4 checkboxes
        container.querySelectorAll('[data-rec]').forEach((cb) => {
          const cbKey = cb.getAttribute('data-rec');
          const active = current.has(cbKey);
          cb.checked = active;
          const label = cb.closest('.rec-option');
          if (label) label.classList.toggle('rec-option--checked', active);
        });
        commit(true);
      });
    });

    // Section F: Approval text/date fields
    container.querySelectorAll('[data-approval]').forEach((input) => {
      const key = input.getAttribute('data-approval');
      input.addEventListener('input', () => {
        record.approval[key] = input.value;
        commit(true);
      });
    });

    // Section F: Signature widgets
    bindSignatureWidget(container, 'supervisorSignature', state, callbacks, commit);
    bindSignatureWidget(container, 'coordinatorSignature', state, callbacks, commit);
  }

  Midlex.editor = {
    renderEditorStudio,
  };
})(window);
