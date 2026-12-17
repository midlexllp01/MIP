(function (global) {
  'use strict';

  const Midlex = (global.MidlexApp = global.MidlexApp || {});

  function renderDashboard(container, state, callbacks) {
    const {
      RATING_BANDS,
      calculateScoreSummary,
      formatRelativeTime,
      escapeHtml,
    } = Midlex.data;

    const allRecords = state.assessments || [];
    const filters = state.filters;
    const hasSamples = allRecords.some((r) => r.isSample);

    // Compute cohort metrics
    const scoredSummaries = allRecords
      .map((r) => calculateScoreSummary(r.scores))
      .filter((s) => s.hasAnyScore);

    const avgScore =
      scoredSummaries.length > 0
        ? (
            scoredSummaries.reduce((acc, s) => acc + s.totalScore, 0) / scoredSummaries.length
          ).toFixed(1)
        : '—';

    const avgBand =
      scoredSummaries.length > 0
        ? Midlex.data.getRatingBandForScore(Number(avgScore)).label
        : 'Awaiting scores';

    const endorsedCount = allRecords.filter((r) => r.status === 'endorsed').length;
    const completedOrEndorsed = allRecords.filter(
      (r) => r.status === 'completed' || r.status === 'endorsed'
    ).length;

    const recommendedCount = allRecords.filter(
      (r) =>
        (r.recommendations || []).includes('future_opportunities') ||
        (r.recommendations || []).includes('future_engagement')
    ).length;

    // Band distribution
    const bandCounts = {};
    for (const b of RATING_BANDS) bandCounts[b.label] = 0;
    for (const s of scoredSummaries) {
      if (s.ratingBand) bandCounts[s.ratingBand.label] += 1;
    }

    // Distinct departments
    const departments = Array.from(
      new Set(allRecords.map((r) => (r.internDetails.department || '').trim()).filter(Boolean))
    ).sort();

    // Filter + sort records
    const q = (filters.query || '').trim().toLowerCase();
    const filtered = allRecords
      .filter((r) => {
        const sum = calculateScoreSummary(r.scores);
        if (filters.rating && (!sum.ratingBand || sum.ratingBand.label !== filters.rating)) {
          return false;
        }
        if (filters.status && r.status !== filters.status) {
          return false;
        }
        if (filters.department && (r.internDetails.department || '').trim() !== filters.department) {
          return false;
        }
        if (q) {
          const hay = [
            r.internDetails.fullName,
            r.internDetails.institution,
            r.internDetails.courseOfStudy,
            r.internDetails.department,
            r.internDetails.supervisorName,
            r.approval.supervisorName,
          ]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const sa = calculateScoreSummary(a.scores).totalScore;
        const sb = calculateScoreSummary(b.scores).totalScore;
        if (filters.sort === 'score-desc') return sb - sa;
        if (filters.sort === 'score-asc') return sa - sb;
        if (filters.sort === 'name-asc') {
          return (a.internDetails.fullName || 'Untitled').localeCompare(
            b.internDetails.fullName || 'Untitled'
          );
        }
        return new Date(b.updatedAt || 0).getTime() - new Date(a.updatedAt || 0).getTime();
      });

    const tableRowsHtml = filtered
      .map((rec) => {
        const sum = calculateScoreSummary(rec.scores);
        const name = (rec.internDetails.fullName || '').trim() || 'Untitled Intern';
        const subMeta = [rec.internDetails.institution, rec.internDetails.courseOfStudy]
          .filter(Boolean)
          .join(' • ');
        const sup = rec.internDetails.supervisorName || rec.approval.supervisorName || '—';

        return `
          <tr>
            <td>
              <div class="intern-cell__name">
                <span>${escapeHtml(name)}</span>
                ${rec.isSample ? '<span class="sample-tag">Sample</span>' : ''}
              </div>
              <div class="intern-cell__sub">${escapeHtml(subMeta || 'Details incomplete')}</div>
            </td>
            <td>
              <div style="font-weight:600;color:#1e293b;">${escapeHtml(rec.internDetails.department || '—')}</div>
              <div class="intern-cell__sub">Supervisor: ${escapeHtml(sup)}</div>
            </td>
            <td>
              <div class="score-pill">
                ${sum.hasAnyScore ? sum.totalScore : '—'}<span>/100</span>
              </div>
              <div class="intern-cell__sub">${sum.scoredCount}/9 criteria</div>
            </td>
            <td>
              ${
                sum.ratingBand
                  ? `<span class="rating-pill" style="background:${sum.ratingBand.bg};color:${sum.ratingBand.text};border-color:${sum.ratingBand.border};">${escapeHtml(
                      sum.ratingBand.label
                    )}</span>`
                  : `<span class="rating-pill rating-pill--pending">Pending</span>`
              }
            </td>
            <td>
              <span class="status-pill status-pill--${escapeHtml(rec.status || 'draft')}">
                ${escapeHtml(rec.status || 'draft')}
              </span>
              ${
                Midlex.data.isReleasedToIntern(rec)
                  ? '<div class="intern-cell__sub" style="margin-top:4px;color:#0B4F24;font-weight:600;">Portal: Released</div>'
                  : '<div class="intern-cell__sub" style="margin-top:4px;">Portal: Onboarding</div>'
              }
            </td>
            <td>
              <div class="row-actions">
                <button type="button" class="btn btn--primary btn--sm" data-row-edit="${rec.id}">Edit</button>
                <button type="button" class="btn btn--outline btn--sm" title="Preview A4 Report Card" data-row-preview="${rec.id}">Preview</button>
                <button type="button" class="btn btn--outline btn--sm" title="Copy Intern Portal Login Link & Access Code" data-row-invite="${rec.id}">Invite</button>
                ${
                  rec.sheetTabUrl
                    ? `<a href="${escapeHtml(rec.sheetTabUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn--outline btn--sm" title="Open individual Google Sheet tab">Sheet ↗</a>`
                    : ''
                }
                <button type="button" class="btn btn--outline btn--icon" title="Download PDF" data-row-pdf="${rec.id}" aria-label="Download PDF">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/></svg>
                </button>
                <button type="button" class="btn btn--outline btn--icon" title="Print Report Card" data-row-print="${rec.id}" aria-label="Print">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect width="12" height="8" x="6" y="14"/></svg>
                </button>
                <button type="button" class="btn btn--ghost btn--icon" title="Duplicate" data-row-duplicate="${rec.id}" aria-label="Duplicate">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>
                </button>
                <button type="button" class="btn btn--danger-ghost btn--icon" title="Delete" data-row-delete="${rec.id}" aria-label="Delete">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>
                </button>
              </div>
            </td>
          </tr>
        `;
      })
      .join('');

    container.innerHTML = `
      <section class="dashboard-hero">
        <div>
          <div class="dashboard-hero__eyebrow">
            <span>${escapeHtml(state.branding.organizationName)} INTERNSHIP PROGRAMME</span>
            <span>•</span>
            <span>${escapeHtml(state.branding.cohortLabel)}</span>
          </div>
          <h1 class="dashboard-hero__title">Individual Intern Assessment Hub</h1>
          <p class="dashboard-hero__sub">
            Create, score, endorse, and export official print-ready A4 assessment report cards with automatic 100-point rubric calculation.
          </p>
        </div>

        <div class="dashboard-hero__actions">
          <button type="button" class="btn btn--hero-light" data-dash-action="blank-pdf">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
            Blank Printable PDF
          </button>
          <button type="button" class="btn btn--accent" data-dash-action="new-assessment">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14"/><path d="M5 12h14"/></svg>
            New Report Card
          </button>
        </div>
      </section>

      ${
        hasSamples
          ? `
        <div class="sample-banner">
          <div class="sample-banner__text">
            <strong>Sample Cohort Two data loaded:</strong>
            <span>Inspect, preview, or export these 2 example assessments, or clear them to start with a clean cohort.</span>
          </div>
          <button type="button" class="btn btn--outline btn--sm" data-dash-action="clear-samples">
            Clear Sample Records
          </button>
        </div>
      `
          : ''
      }

      <section class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-card__label">Total Interns</div>
          <div class="kpi-card__value">${allRecords.length}</div>
          <div class="kpi-card__meta">${scoredSummaries.length} scored • ${allRecords.length - scoredSummaries.length} unscored</div>
        </div>

        <div class="kpi-card">
          <div class="kpi-card__label">Cohort Average</div>
          <div class="kpi-card__value">${avgScore}${avgScore !== '—' ? '<span style="font-size:15px;color:#64748b;font-weight:600;"> /100</span>' : ''}</div>
          <div class="kpi-card__meta">Overall band: <strong>${escapeHtml(avgBand)}</strong></div>
        </div>

        <div class="kpi-card">
          <div class="kpi-card__label">Completed / Endorsed</div>
          <div class="kpi-card__value">${completedOrEndorsed}</div>
          <div class="kpi-card__meta">${endorsedCount} coordinator-endorsed</div>
        </div>

        <div class="kpi-card">
          <div class="kpi-card__label">Recommended for Future</div>
          <div class="kpi-card__value">${recommendedCount}</div>
          <div class="kpi-card__meta">Opportunities or Midlex engagement</div>
        </div>
      </section>

      <section class="distribution-card">
        <div class="distribution-card__head">
          <h2 class="distribution-card__title">Performance Rating Distribution</h2>
          <span style="font-size:12px;color:#64748b;">Based on ${scoredSummaries.length} scored intern${scoredSummaries.length === 1 ? '' : 's'}</span>
        </div>
        <div class="distribution-bars">
          ${RATING_BANDS.map((band) => {
            const count = bandCounts[band.label] || 0;
            const pct = scoredSummaries.length > 0 ? Math.round((count / scoredSummaries.length) * 100) : 0;
            return `
              <div class="dist-item">
                <div class="dist-item__top">
                  <span>${escapeHtml(band.label)}</span>
                  <span style="color:${band.color};">${count}</span>
                </div>
                <div class="dist-item__range">${escapeHtml(band.rangeText)} (${pct}%)</div>
                <div class="dist-item__track">
                  <div class="dist-item__fill" style="width:${pct}%;background:${band.color};"></div>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </section>

      <section class="panel">
        <div class="toolbar">
          <div class="toolbar__filters">
            <div class="search-box">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
              <input
                type="text"
                id="dash-search-input"
                value="${escapeHtml(filters.query || '')}"
                placeholder="Search intern, institution, unit, supervisor..."
              />
            </div>

            <select class="filter-select" id="dash-filter-rating" aria-label="Filter by rating">
              <option value="">All Ratings</option>
              ${RATING_BANDS.map(
                (b) =>
                  `<option value="${escapeHtml(b.label)}" ${
                    filters.rating === b.label ? 'selected' : ''
                  }>${escapeHtml(b.label)}</option>`
              ).join('')}
            </select>

            <select class="filter-select" id="dash-filter-dept" aria-label="Filter by department">
              <option value="">All Units</option>
              ${departments
                .map(
                  (d) =>
                    `<option value="${escapeHtml(d)}" ${
                      filters.department === d ? 'selected' : ''
                    }>${escapeHtml(d)}</option>`
                )
                .join('')}
            </select>

            <select class="filter-select" id="dash-filter-status" aria-label="Filter by status">
              <option value="">All Statuses</option>
              <option value="draft" ${filters.status === 'draft' ? 'selected' : ''}>Draft</option>
              <option value="completed" ${filters.status === 'completed' ? 'selected' : ''}>Completed</option>
              <option value="endorsed" ${filters.status === 'endorsed' ? 'selected' : ''}>Endorsed</option>
            </select>

            <select class="filter-select" id="dash-sort-select" aria-label="Sort assessments">
              <option value="updated-desc" ${filters.sort === 'updated-desc' ? 'selected' : ''}>Recently Updated</option>
              <option value="score-desc" ${filters.sort === 'score-desc' ? 'selected' : ''}>Highest Score</option>
              <option value="score-asc" ${filters.sort === 'score-asc' ? 'selected' : ''}>Lowest Score</option>
              <option value="name-asc" ${filters.sort === 'name-asc' ? 'selected' : ''}>Name A–Z</option>
            </select>
          </div>

          <div class="toolbar__utils">
            ${
              Midlex.sheets.isConfigured(state.sheetsConfig)
                ? `<button type="button" class="btn btn--primary btn--sm" data-dash-action="sync-sheets">Sync Sheets</button>`
                : `<button type="button" class="btn btn--outline btn--sm" data-dash-action="open-sheets">Connect Google Sheets</button>`
            }
            <button type="button" class="btn btn--outline btn--sm" data-dash-action="export-csv" ${allRecords.length === 0 ? 'disabled' : ''}>
              Export CSV
            </button>
            <button type="button" class="btn btn--outline btn--sm" data-dash-action="export-json" ${allRecords.length === 0 ? 'disabled' : ''}>
              Backup JSON
            </button>
            <button type="button" class="btn btn--outline btn--sm" data-dash-action="import-json">
              Import JSON
            </button>
            <input type="file" id="dash-import-file" accept=".json,application/json" hidden />
          </div>
        </div>

        ${
          filtered.length > 0
            ? `
          <div class="table-wrap">
            <table class="cohort-table">
              <thead>
                <tr>
                  <th>Intern & Institution</th>
                  <th>Department & Supervisor</th>
                  <th>Score</th>
                  <th>Rating</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                ${tableRowsHtml}
              </tbody>
            </table>
          </div>
        `
            : `
          <div class="empty-state">
            <div class="empty-state__icon">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" x2="8" y1="13" y2="13"/><line x1="16" x2="8" y1="17" y2="17"/></svg>
            </div>
            <h3>${allRecords.length === 0 ? 'No intern assessments yet' : 'No matching assessments'}</h3>
            <p>${
              allRecords.length === 0
                ? 'Start a new Cohort Two intern assessment report card, load sample records, or import an existing JSON backup.'
                : 'Try adjusting your search query or clearing active filters.'
            }</p>
            <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;">
              ${
                allRecords.length === 0
                  ? `
                <button type="button" class="btn btn--accent" data-dash-action="new-assessment">Create First Report Card</button>
                <button type="button" class="btn btn--outline" data-dash-action="load-samples">Load Sample Records</button>
              `
                  : `<button type="button" class="btn btn--outline" data-dash-action="reset-filters">Clear Filters</button>`
              }
            </div>
          </div>
        `
        }
      </section>
    `;

    // Bind events
    const bindAction = (name, fn) => {
      container.querySelectorAll(`[data-dash-action="${name}"]`).forEach((el) => {
        el.addEventListener('click', fn);
      });
    };

    bindAction('new-assessment', callbacks.onNewAssessment);
    bindAction('blank-pdf', callbacks.onDownloadBlankPdf);
    bindAction('clear-samples', callbacks.onClearSamples);
    bindAction('load-samples', callbacks.onLoadSamples);
    bindAction('export-csv', callbacks.onExportCsv);
    bindAction('export-json', callbacks.onExportJson);
    bindAction('open-sheets', callbacks.onOpenSheetsModal);
    bindAction('sync-sheets', callbacks.onSyncSheetsNow);
    bindAction('reset-filters', () =>
      callbacks.onFiltersChange({ query: '', rating: '', department: '', status: '', sort: 'updated-desc' })
    );

    const importFileInput = container.querySelector('#dash-import-file');
    bindAction('import-json', () => importFileInput && importFileInput.click());
    if (importFileInput) {
      importFileInput.addEventListener('change', () => {
        const file = importFileInput.files && importFileInput.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => callbacks.onImportJson(String(reader.result || ''));
        reader.readAsText(file);
        importFileInput.value = '';
      });
    }

    const searchInput = container.querySelector('#dash-search-input');
    if (searchInput) {
      searchInput.addEventListener('input', () => {
        const cursorPos = searchInput.selectionStart;
        callbacks.onFiltersChange({ ...filters, query: searchInput.value }, true, cursorPos);
      });
    }

    const bindSelect = (id, key) => {
      const sel = container.querySelector(id);
      if (sel) {
        sel.addEventListener('change', () => {
          callbacks.onFiltersChange({ ...filters, [key]: sel.value });
        });
      }
    };
    bindSelect('#dash-filter-rating', 'rating');
    bindSelect('#dash-filter-dept', 'department');
    bindSelect('#dash-filter-status', 'status');
    bindSelect('#dash-sort-select', 'sort');

    // Row actions
    container.querySelectorAll('[data-row-edit]').forEach((btn) => {
      btn.addEventListener('click', () => callbacks.onOpenAssessment(btn.getAttribute('data-row-edit'), 'split'));
    });
    container.querySelectorAll('[data-row-preview]').forEach((btn) => {
      btn.addEventListener('click', () => callbacks.onOpenAssessment(btn.getAttribute('data-row-preview'), 'preview'));
    });
    container.querySelectorAll('[data-row-invite]').forEach((btn) => {
      btn.addEventListener('click', () => callbacks.onCopyPortalInvite(btn.getAttribute('data-row-invite')));
    });
    container.querySelectorAll('[data-row-pdf]').forEach((btn) => {
      btn.addEventListener('click', () => callbacks.onDownloadRecordPdf(btn.getAttribute('data-row-pdf')));
    });
    container.querySelectorAll('[data-row-print]').forEach((btn) => {
      btn.addEventListener('click', () => callbacks.onPrintRecord(btn.getAttribute('data-row-print')));
    });
    container.querySelectorAll('[data-row-duplicate]').forEach((btn) => {
      btn.addEventListener('click', () => callbacks.onDuplicateRecord(btn.getAttribute('data-row-duplicate')));
    });
    container.querySelectorAll('[data-row-delete]').forEach((btn) => {
      btn.addEventListener('click', () => callbacks.onDeleteRecord(btn.getAttribute('data-row-delete')));
    });
  }

  Midlex.dashboard = {
    renderDashboard,
  };
})(window);
