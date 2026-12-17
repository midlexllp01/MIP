(function (global) {
  'use strict';

  const Midlex = (global.MidlexApp = global.MidlexApp || {});

  const ADMIN_SESSION_KEY = 'midlex_admin_session_v1';
  const ADMIN_PASSCODE_KEY = 'midlex_admin_passcode_v1';
  const DEFAULT_ADMIN_PASSCODE = 'MIDLEX-ADMIN-2026';

  const state = {
    adminSession: null, // { identity, signedInAt }
    adminAuthError: '',
    adminGoogleIdentity: null,
    view: 'dashboard', // 'dashboard' | 'editor'
    editorLayout: 'split', // 'split' | 'edit' | 'preview'
    assessments: [],
    activeId: null,
    branding: null,
    sheetsConfig: null,
    syncStatus: 'idle', // 'idle' | 'syncing' | 'synced' | 'error'
    filters: {
      query: '',
      rating: '',
      department: '',
      status: '',
      sort: 'updated-desc',
    },
  };

  function getExpectedAdminPasscode() {
    try {
      const custom = localStorage.getItem(ADMIN_PASSCODE_KEY);
      if (custom && custom.trim()) return custom.trim();
    } catch {
      // ignore
    }
    return DEFAULT_ADMIN_PASSCODE;
  }

  function loadAdminSession() {
    try {
      const raw = sessionStorage.getItem(ADMIN_SESSION_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function saveAdminSession(sess) {
    try {
      if (!sess) sessionStorage.removeItem(ADMIN_SESSION_KEY);
      else sessionStorage.setItem(ADMIN_SESSION_KEY, JSON.stringify(sess));
    } catch {
      // ignore
    }
  }

  function verifyAdminPasscode(inputCode) {
    const clean = String(inputCode || '').trim();
    if (!clean) return false;
    const expected = getExpectedAdminPasscode();
    const sheetsSecret = state.sheetsConfig && state.sheetsConfig.secretToken
      ? state.sheetsConfig.secretToken.trim()
      : '';
    return clean === expected || (Boolean(sheetsSecret) && clean === sheetsSecret);
  }

  function getActiveRecord() {
    return state.assessments.find((r) => r.id === state.activeId) || null;
  }

  function showToast(message) {
    const root = document.getElementById('toast-root');
    if (!root) return;
    const el = document.createElement('div');
    el.className = 'toast';
    el.setAttribute('role', 'status');
    el.textContent = message;
    root.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.25s ease';
      setTimeout(() => el.remove(), 260);
    }, 3800);
  }

  function getInternPortalBaseUrl() {
    if (window.location.protocol === 'file:') {
      return window.location.href.split('?')[0];
    }
    if (window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost') {
      return `${window.location.origin}/`;
    }
    return 'https://midlex-internship-program.midlex.xyz';
  }

  async function copyPortalInvite(record) {
    if (!record) return;
    Midlex.data.ensurePortalFields(record);
    const name = (record.internDetails.fullName || '').trim() || 'Intern';
    const email = (record.internDetails.email || '').trim();
    const code = record.portal.accessCode;
    const base = getInternPortalBaseUrl();
    const params = new URLSearchParams();
    if (email) params.set('email', email);
    params.set('code', code);
    const inviteUrl = `${base}?${params.toString()}`;

    const message = [
      `Hello ${name},`,
      `Access your Midlex Internship Programme (Cohort Two, 2026) Individual Intern Portal here:`,
      inviteUrl,
      email ? `Email: ${email}` : 'Email: (use your registered email)',
      `Access Code: ${code}`,
    ].join('\n');

    try {
      await navigator.clipboard.writeText(message);
      showToast(`Copied Intern Portal invite & code (${code}) for ${name}.`);
    } catch {
      window.prompt('Copy this Intern Portal invite message:', message);
    }
  }
  function syncPrintRoot(record) {
    const printRoot = document.getElementById('print-root');
    if (!printRoot || !record) return;
    printRoot.innerHTML = Midlex.reportView.renderReportCardHtml(record, state.branding);
  }

  function printRecord(record) {
    if (!record) return;
    syncPrintRoot(record);
    setTimeout(() => {
      window.print();
    }, 60);
  }

  async function downloadPdf(record) {
    if (!record) return;
    try {
      await Midlex.pdf.downloadAssessmentPdf(record, state.branding);
      const label = (record.internDetails.fullName || '').trim() || 'Blank Template';
      showToast(`Downloaded PDF report card for ${label}.`);
    } catch (err) {
      console.error(err);
      showToast('Could not generate PDF. Try Print / Save PDF instead.');
    }
  }

  function setSyncStatus(nextStatus) {
    state.syncStatus = nextStatus;
    updateSheetsNavPill();
  }

  function updateSheetsNavPill() {
    const pill = document.getElementById('nav-sheets-btn');
    if (!pill) return;
    const configured = Midlex.sheets.isConfigured(state.sheetsConfig);
    pill.className = 'sheets-pill';
    let dotClass = 'status-dot';
    let label = 'Google Sheets DB';

    if (configured) {
      if (state.syncStatus === 'syncing') {
        pill.classList.add('sheets-pill--syncing');
        dotClass += ' status-dot--syncing';
        label = 'Syncing Sheets...';
      } else if (state.syncStatus === 'error') {
        pill.classList.add('sheets-pill--error');
        dotClass += ' status-dot--error';
        label = 'Sheets Sync Error';
      } else {
        pill.classList.add('sheets-pill--connected');
        dotClass += ' status-dot--ok';
        label = 'Sheets Connected';
      }
    }

    pill.innerHTML = `<span class="${dotClass}"></span><span>${label}</span>`;
  }

  async function pullFromSheets(cfg) {
    setSyncStatus('syncing');
    try {
      const data = await Midlex.sheets.listAll(cfg);
      const cloudList = Array.isArray(data.assessments) ? data.assessments : [];
      if (cloudList.length > 0) {
        const merged = new Map();
        // Keep local records, prefer newer updatedAt between local and cloud
        for (const localRec of state.assessments) {
          if (!localRec.isSample) merged.set(localRec.id, localRec);
        }
        for (const cloudRec of cloudList) {
          const existing = merged.get(cloudRec.id);
          if (
            !existing ||
            new Date(cloudRec.updatedAt || 0).getTime() >= new Date(existing.updatedAt || 0).getTime()
          ) {
            merged.set(cloudRec.id, cloudRec);
          }
        }
        state.assessments = Array.from(merged.values());
        Midlex.storage.saveAssessments(state.assessments);
      }

      state.sheetsConfig = Object.assign({}, cfg, {
        spreadsheetName: data.spreadsheetName || cfg.spreadsheetName,
        spreadsheetUrl: data.spreadsheetUrl || cfg.spreadsheetUrl,
        lastSyncedAt: new Date().toISOString(),
      });
      Midlex.sheets.saveConfig(state.sheetsConfig);
      setSyncStatus('synced');
      renderApp();
      return cloudList.length;
    } catch (err) {
      setSyncStatus('error');
      throw err;
    }
  }

  async function pushAllToSheets(cfg) {
    setSyncStatus('syncing');
    try {
      const result = await Midlex.sheets.bulkUpsert(cfg, state.assessments);
      if (Array.isArray(result.synced)) {
        const tabMap = new Map(result.synced.map((item) => [item.id, item]));
        state.assessments = state.assessments.map((rec) => {
          const info = tabMap.get(rec.id);
          if (!info) return rec;
          return Object.assign({}, rec, {
            sheetTabName: info.tabName || rec.sheetTabName,
            sheetTabUrl: info.tabUrl || rec.sheetTabUrl,
          });
        });
        Midlex.storage.saveAssessments(state.assessments);
      }
      state.sheetsConfig = Object.assign({}, cfg, {
        spreadsheetName: result.spreadsheetName || cfg.spreadsheetName,
        spreadsheetUrl: result.spreadsheetUrl || cfg.spreadsheetUrl,
        lastSyncedAt: new Date().toISOString(),
      });
      Midlex.sheets.saveConfig(state.sheetsConfig);
      setSyncStatus('synced');
      renderApp();
      return result;
    } catch (err) {
      setSyncStatus('error');
      throw err;
    }
  }

  function openSheetsSettings() {
    Midlex.sheetsModal.openSheetsModal(state.sheetsConfig, {
      onSaveConfig: (nextCfg) => {
        state.sheetsConfig = Object.assign({}, nextCfg);
        Midlex.sheets.saveConfig(state.sheetsConfig);
        setSyncStatus(Midlex.sheets.isConfigured(state.sheetsConfig) ? 'synced' : 'idle');
        renderApp();
      },
      onPullFromSheets: pullFromSheets,
      onPushAllToSheets: pushAllToSheets,
    });
  }

  function renderTopNav() {
    const nav = document.getElementById('top-nav');
    if (!nav) return;
    const { escapeHtml } = Midlex.data;
    const active = getActiveRecord();
    const configured = Midlex.sheets.isConfigured(state.sheetsConfig);

    const contextTitle = !state.adminSession
      ? 'Supervisor & Coordinator Sign In'
      : state.view === 'editor' && active
      ? (active.internDetails.fullName || '').trim() || 'New Intern Report Card'
      : 'Admin Assessment Portal';
    const contextSub = !state.adminSession
      ? 'admin.mip.midlex.xyz • Restricted Access'
      : state.view === 'editor' && active
      ? active.internDetails.department || 'Editing Assessment Report Card'
      : `${state.assessments.length} report card${state.assessments.length === 1 ? '' : 's'} ${
          configured ? '• Google Sheets DB active' : '• Local storage'
        }`;

    const internBaseUrl = getInternPortalBaseUrl();

    nav.innerHTML = `
      <div class="top-nav__inner">
        <div class="top-nav__left">
          <button type="button" class="top-nav__brand-btn" id="nav-home-btn" title="Go to Cohort Dashboard">
            ${Midlex.reportView.renderLogoHtml(state.branding, 'navbar', false)}
          </button>
          <div class="top-nav__divider"></div>
          <div class="top-nav__context">
            <span class="top-nav__context-title">${escapeHtml(contextTitle)}</span>
            <span class="top-nav__context-sub">${escapeHtml(contextSub)}</span>
          </div>
        </div>

        <div class="top-nav__actions">
          <a href="${escapeHtml(internBaseUrl)}" class="btn btn--outline btn--sm" title="Open Public Intern Portal">
            Intern Portal ↗
          </a>

          ${
            state.adminSession
              ? `
            <button type="button" class="sheets-pill" id="nav-sheets-btn" title="Configure Google Sheets Database">
              <span class="status-dot"></span>
              <span>Google Sheets DB</span>
            </button>

            <button type="button" class="btn btn--outline btn--sm" id="nav-branding-btn">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="18" x="3" y="3" rx="2" ry="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/></svg>
              Logo &amp; Branding
            </button>

            ${
              state.view === 'dashboard'
                ? `
              <button type="button" class="btn btn--primary btn--sm" id="nav-new-btn">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14"/><path d="M5 12h14"/></svg>
                New Report Card
              </button>
            `
                : `
              <button type="button" class="btn btn--ghost btn--sm" id="nav-dashboard-btn">
                All Interns (${state.assessments.length})
              </button>
            `
            }

            <button type="button" class="btn btn--ghost btn--sm" id="nav-admin-signout" title="Sign out of Admin Portal">
              Sign Out
            </button>
          `
              : ''
          }
        </div>
      </div>
    `;

    updateSheetsNavPill();

    nav.querySelector('#nav-home-btn').addEventListener('click', () => {
      if (!state.adminSession) return;
      state.view = 'dashboard';
      state.activeId = null;
      renderApp();
    });

    const sheetsBtn = nav.querySelector('#nav-sheets-btn');
    if (sheetsBtn) sheetsBtn.addEventListener('click', openSheetsSettings);

    const brandingBtn = nav.querySelector('#nav-branding-btn');
    if (brandingBtn) {
      brandingBtn.addEventListener('click', () => {
        Midlex.brandingModal.openBrandingModal(
          state.branding,
          (nextBranding) => {
            state.branding = nextBranding;
            Midlex.storage.saveBranding(state.branding);
            renderApp();
            showToast('Branding & logo settings saved.');
          },
          showToast
        );
      });
    }

    const signOutBtn = nav.querySelector('#nav-admin-signout');
    if (signOutBtn) {
      signOutBtn.addEventListener('click', () => {
        state.adminSession = null;
        state.adminGoogleIdentity = null;
        state.view = 'dashboard';
        state.activeId = null;
        saveAdminSession(null);
        renderApp();
        showToast('Signed out of Admin Portal.');
      });
    }

    const newBtn = nav.querySelector('#nav-new-btn');
    if (newBtn) newBtn.addEventListener('click', createAndOpenAssessment);

    const dashBtn = nav.querySelector('#nav-dashboard-btn');
    if (dashBtn) {
      dashBtn.addEventListener('click', () => {
        state.view = 'dashboard';
        state.activeId = null;
        renderApp();
      });
    }
  }

  function createAndOpenAssessment() {
    const rec = Midlex.data.createNewAssessment();
    state.assessments.unshift(rec);
    Midlex.storage.saveAssessments(state.assessments);
    state.activeId = rec.id;
    state.view = 'editor';
    state.editorLayout = 'split';
    renderApp();
    showToast('New intern assessment created.');
  }

  function triggerRecordCloudSync(updated) {
    if (!Midlex.sheets.isConfigured(state.sheetsConfig) || !state.sheetsConfig.autoSync) {
      return;
    }
    Midlex.sheets.scheduleAutoUpsert(
      state.sheetsConfig,
      updated,
      () => {
        setSyncStatus('syncing');
        const savedEl = document.getElementById('editor-saved-indicator');
        if (savedEl) savedEl.textContent = '↻ Syncing to Google Sheets...';
      },
      (res) => {
        updated.sheetTabName = res.tabName || updated.sheetTabName;
        updated.sheetTabUrl = res.tabUrl || updated.sheetTabUrl;
        Midlex.storage.saveAssessments(state.assessments);
        state.sheetsConfig.lastSyncedAt = new Date().toISOString();
        Midlex.sheets.saveConfig(state.sheetsConfig);
        setSyncStatus('synced');
        const savedEl = document.getElementById('editor-saved-indicator');
        if (savedEl) savedEl.textContent = '✓ Synced to Google Sheets';
      },
      () => {
        setSyncStatus('error');
        const savedEl = document.getElementById('editor-saved-indicator');
        if (savedEl) savedEl.textContent = '✓ Saved locally (Sheets offline)';
      }
    );
  }

  function renderAdminSignIn(main) {
    const { escapeHtml } = Midlex.data;
    const internUrl = getInternPortalBaseUrl();
    main.innerHTML = `
      <div class="portal-auth-wrap admin-signin-layout">
        <aside class="admin-signin-intro">
          <div class="admin-signin-intro__eyebrow">MIDLEX · PEOPLE &amp; DEVELOPMENT</div>
          <div class="admin-signin-intro__rule"></div>
          <h2>Internship<br />Programme</h2>
          <p>Assessment and reporting for Cohort Two, 2026.</p>
          <div class="admin-signin-intro__foot">SUPERVISOR &amp; COORDINATOR ACCESS</div>
        </aside>
        <div class="portal-auth-card">
          <div class="portal-auth-hero">
            <div class="portal-auth-hero__logo">
              ${Midlex.reportView.renderLogoHtml(state.branding, 'document', false)}
            </div>
            <div class="portal-auth-hero__eyebrow">SUPERVISOR &amp; COORDINATOR PORTAL</div>
            <h1>Midlex Admin Sign In</h1>
            <p>
              Authorized Midlex supervisors and Internship Programme Coordinators sign in here to grade interns, endorse report cards, and manage the Cohort Two Google Sheet database.
            </p>
          </div>

          <div class="portal-auth-body">
            ${
              state.adminAuthError
                ? `<div class="portal-alert portal-alert--error">${escapeHtml(state.adminAuthError)}</div>`
                : ''
            }
            <div class="admin-google-signin">
              <div class="admin-google-signin__label">VERIFY YOUR GOOGLE ACCOUNT</div>
              <div id="admin-google-button-host" class="google-button-host" aria-label="Sign in with Google"></div>
              <p id="admin-google-status" class="admin-google-signin__status">${state.adminGoogleIdentity
                ? `Google account verified: ${escapeHtml(state.adminGoogleIdentity.email)}. Enter your coordinator passcode below.`
                : 'Continue with your Midlex Google account, then enter your coordinator passcode.'}</p>
            </div>
            <form id="admin-login-form" class="portal-form">
              <div>
                <label class="field-label">Google account</label>
                <input
                  type="text"
                  id="admin-identity"
                  class="field-input"
                  required
                  value="${escapeHtml(state.adminGoogleIdentity ? state.adminGoogleIdentity.email : '')}"
                  placeholder="Sign in with Google first"
                  readonly
                />
              </div>
              <div>
                <label class="field-label">Admin Passcode</label>
                <input
                  type="password"
                  id="admin-passcode"
                  class="field-input"
                  required
                  placeholder="Enter supervisor / coordinator passcode"
                />
              </div>
              <button type="submit" class="btn btn--primary" style="width:100%;padding:11px 16px;">
                Sign In to Admin Portal
              </button>
            </form>

            <div style="margin-top:18px;padding-top:14px;border-top:1px solid #e4ece6;text-align:center;font-size:12.5px;color:#5f7066;">
              Are you a Cohort Two intern?
              <a href="${escapeHtml(internUrl)}" style="color:#0B4F24;font-weight:700;text-decoration:none;margin-left:4px;">
                Go to the Individual Intern Portal →
              </a>
            </div>
          </div>
        </div>
      </div>
    `;

    mountAdminGoogleButton(main);

    main.querySelector('#admin-login-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const identity = main.querySelector('#admin-identity').value.trim();
      const passcode = main.querySelector('#admin-passcode').value;
      if (!state.adminGoogleIdentity || identity.toLowerCase() !== state.adminGoogleIdentity.email.toLowerCase()) {
        state.adminAuthError = 'Sign in with your Google account before entering the coordinator passcode.';
        renderApp();
        return;
      }
      if (!verifyAdminPasscode(passcode)) {
        state.adminAuthError = 'Incorrect admin passcode. Please verify your Midlex coordinator passcode and try again.';
        renderApp();
        return;
      }
      state.adminAuthError = '';
      state.adminSession = {
        identity: identity || 'Midlex Coordinator',
        signedInAt: new Date().toISOString(),
      };
      saveAdminSession(state.adminSession);
      renderApp();
      showToast(`Signed in as ${state.adminSession.identity}.`);

      if (Midlex.sheets.isConfigured(state.sheetsConfig) && state.sheetsConfig.autoSync) {
        pullFromSheets(state.sheetsConfig).catch(() => {});
      }
    });
  }

  let adminGoogleScriptPromise = null;

  function mountAdminGoogleButton(main) {
    const host = main.querySelector('#admin-google-button-host');
    if (!host) return;
    const clientId = String(global.MIDLEX_GOOGLE_CLIENT_ID || '').trim();
    if (!clientId) {
      host.textContent = 'Google sign-in is not configured.';
      return;
    }

    const loadScript = () => {
      if (global.google && global.google.accounts && global.google.accounts.id) return Promise.resolve();
      if (adminGoogleScriptPromise) return adminGoogleScriptPromise;
      adminGoogleScriptPromise = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = 'https://accounts.google.com/gsi/client';
        script.async = true;
        script.defer = true;
        script.onload = resolve;
        script.onerror = () => reject(new Error('Google sign-in could not load. Please try again later.'));
        document.head.appendChild(script);
      });
      return adminGoogleScriptPromise;
    };

    loadScript().then(() => {
      if (!host.isConnected) return;
      host.innerHTML = '';
      global.google.accounts.id.initialize({
        client_id: clientId,
        auto_select: false,
        callback: async (response) => {
          const status = main.querySelector('#admin-google-status');
          if (status) status.textContent = 'Verifying your Google account…';
          try {
            const apiKey = String(global.MIDLEX_FIREBASE_WEB_API_KEY || '').trim();
            if (!apiKey) throw new Error('Firebase sign-in is not configured.');
            const url = `https://identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=${encodeURIComponent(apiKey)}`;
            const postBody = `id_token=${encodeURIComponent(response.credential)}&providerId=google.com`;
            const res = await fetch(url, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ postBody, requestUri: `${window.location.origin}/`, returnSecureToken: true }),
            });
            const data = await res.json();
            if (!res.ok || data.providerId !== 'google.com' || !data.email || data.emailVerified !== true) {
              const backendMessage = data.error && data.error.message;
              throw new Error(backendMessage === 'OPERATION_NOT_ALLOWED'
                ? 'Google sign-in is not enabled in Firebase Authentication.'
                : 'Google could not verify this account. Please try again.');
            }
            state.adminGoogleIdentity = { email: data.email, fullName: data.displayName || data.fullName || '' };
            state.adminAuthError = '';
            const identity = main.querySelector('#admin-identity');
            if (identity) identity.value = data.email;
            if (status) status.textContent = `Google account verified: ${data.email}. Enter your coordinator passcode below.`;
            const passcode = main.querySelector('#admin-passcode');
            if (passcode) passcode.focus();
          } catch (err) {
            state.adminGoogleIdentity = null;
            if (status) status.textContent = err.message || 'Google sign-in failed.';
          }
        },
      });
      global.google.accounts.id.renderButton(host, {
        type: 'standard', theme: 'outline', size: 'large', text: 'signin_with',
        shape: 'rectangular', logo_alignment: 'left',
        width: Math.min(420, Math.max(240, Math.floor(host.getBoundingClientRect().width))),
      });
    }).catch((err) => {
      if (host.isConnected) host.textContent = err.message || 'Google sign-in could not load.';
    });
  }

  function renderApp(preserveSearchCursor) {
    renderTopNav();
    const main = document.getElementById('main-content');
    if (!main) return;

    if (!state.adminSession) {
      renderAdminSignIn(main);
      return;
    }

    if (state.view === 'editor') {
      const active = getActiveRecord();
      if (!active) {
        state.view = 'dashboard';
        renderApp();
        return;
      }

      syncPrintRoot(active);

      Midlex.editor.renderEditorStudio(
        main,
        {
          activeRecord: active,
          branding: state.branding,
          editorLayout: state.editorLayout,
        },
        {
          onBackToDashboard: () => {
            state.view = 'dashboard';
            state.activeId = null;
            renderApp();
          },
          onChangeLayout: (layout) => {
            state.editorLayout = layout;
            renderApp();
          },
          onRecordUpdated: (updated) => {
            const idx = state.assessments.findIndex((r) => r.id === updated.id);
            if (idx >= 0) state.assessments[idx] = updated;
            Midlex.storage.saveAssessments(state.assessments);
            const titleEl = document.querySelector('.top-nav__context-title');
            const subEl = document.querySelector('.top-nav__context-sub');
            if (titleEl) {
              titleEl.textContent = (updated.internDetails.fullName || '').trim() || 'New Intern Report Card';
            }
            if (subEl) {
              subEl.textContent = updated.internDetails.department || 'Editing Assessment Report Card';
            }
            triggerRecordCloudSync(updated);
          },
          onPrint: printRecord,
          onDownloadPdf: downloadPdf,
          onCopyPortalInvite: copyPortalInvite,
          onToast: showToast,
        }
      );
      return;
    }

    // Dashboard view
    Midlex.dashboard.renderDashboard(main, state, {
      onNewAssessment: createAndOpenAssessment,
      onDownloadBlankPdf: () => {
        const blank = Midlex.data.createBlankPrintableAssessment();
        downloadPdf(blank);
      },
      onClearSamples: () => {
        state.assessments = state.assessments.filter((r) => !r.isSample);
        Midlex.storage.saveAssessments(state.assessments);
        renderApp();
        showToast('Sample records removed.');
      },
      onLoadSamples: () => {
        const samples = Midlex.data.createSampleAssessments();
        const existingIds = new Set(state.assessments.map((r) => r.id));
        const toAdd = samples.filter((s) => !existingIds.has(s.id));
        state.assessments = [...toAdd, ...state.assessments];
        Midlex.storage.saveAssessments(state.assessments);
        renderApp();
        showToast('Loaded Cohort Two sample assessments.');
      },
      onOpenAssessment: (id, layout) => {
        state.activeId = id;
        state.view = 'editor';
        state.editorLayout = layout || 'split';
        renderApp();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      },
      onDownloadRecordPdf: (id) => {
        const rec = state.assessments.find((r) => r.id === id);
        if (rec) downloadPdf(rec);
      },
      onCopyPortalInvite: (id) => {
        const rec = state.assessments.find((r) => r.id === id);
        if (rec) copyPortalInvite(rec);
      },
      onPrintRecord: (id) => {
        const rec = state.assessments.find((r) => r.id === id);
        if (rec) printRecord(rec);
      },
      onDuplicateRecord: (id) => {
        const src = state.assessments.find((r) => r.id === id);
        if (!src) return;
        const copy = JSON.parse(JSON.stringify(src));
        copy.id = Midlex.data.generateId();
        copy.isSample = false;
        copy.sheetTabName = '';
        copy.sheetTabUrl = '';
        copy.status = 'draft';
        copy.internDetails.fullName = src.internDetails.fullName
          ? `${src.internDetails.fullName} (Copy)`
          : 'Untitled Copy';
        copy.createdAt = new Date().toISOString();
        copy.updatedAt = copy.createdAt;
        state.assessments.unshift(copy);
        Midlex.storage.saveAssessments(state.assessments);
        renderApp();
        triggerRecordCloudSync(copy);
        showToast('Report card duplicated.');
      },
      onDeleteRecord: async (id) => {
        const rec = state.assessments.find((r) => r.id === id);
        if (!rec) return;
        const name = (rec.internDetails.fullName || '').trim() || 'this assessment';
        if (!window.confirm(`Delete the assessment report card for "${name}"?`)) return;
        state.assessments = state.assessments.filter((r) => r.id !== id);
        Midlex.storage.saveAssessments(state.assessments);
        renderApp();
        showToast(`Deleted assessment for ${name}.`);

        if (Midlex.sheets.isConfigured(state.sheetsConfig) && state.sheetsConfig.autoSync) {
          try {
            setSyncStatus('syncing');
            await Midlex.sheets.deleteRecord(state.sheetsConfig, id);
            setSyncStatus('synced');
          } catch {
            setSyncStatus('error');
          }
        }
      },
      onOpenSheetsModal: openSheetsSettings,
      onSyncSheetsNow: async () => {
        if (!Midlex.sheets.isConfigured(state.sheetsConfig)) {
          openSheetsSettings();
          return;
        }
        try {
          await pushAllToSheets(state.sheetsConfig);
          showToast('All assessments synced to Google Sheets.');
        } catch (err) {
          showToast(err.message || 'Google Sheets sync failed.');
        }
      },
      onExportCsv: () => {
        Midlex.storage.exportCohortCsv(state.assessments, state.branding.cohortLabel);
        showToast('Exported cohort summary CSV.');
      },
      onExportJson: () => {
        Midlex.storage.exportJsonBackup(state.assessments, state.branding);
        showToast('Downloaded full JSON backup.');
      },
      onImportJson: (text) => {
        try {
          const imported = Midlex.storage.parseJsonBackup(text);
          const existingMap = new Map(state.assessments.map((r) => [r.id, r]));
          let added = 0;
          for (const rec of imported.assessments) {
            if (!rec || !rec.internDetails || !rec.scores) continue;
            const id = rec.id || Midlex.data.generateId();
            existingMap.set(id, Object.assign({}, Midlex.data.createNewAssessment(), rec, { id }));
            added += 1;
          }
          state.assessments = Array.from(existingMap.values());
          Midlex.storage.saveAssessments(state.assessments);

          if (imported.branding) {
            state.branding = Object.assign({}, state.branding, imported.branding);
            Midlex.storage.saveBranding(state.branding);
          }

          renderApp();
          showToast(`Imported ${added} assessment${added === 1 ? '' : 's'} from backup.`);
        } catch (err) {
          showToast(err.message || 'Could not import JSON backup.');
        }
      },
      onFiltersChange: (nextFilters, keepSearchFocus, cursorPos) => {
        state.filters = nextFilters;
        renderApp(keepSearchFocus ? cursorPos : null);
      },
    });

    if (typeof preserveSearchCursor === 'number') {
      const searchEl = document.getElementById('dash-search-input');
      if (searchEl) {
        searchEl.focus();
        searchEl.setSelectionRange(preserveSearchCursor, preserveSearchCursor);
      }
    }
  }

  function init() {
    state.branding = Midlex.storage.loadBranding();
    state.assessments = Midlex.storage.loadAssessments();
    state.sheetsConfig = Midlex.sheets.loadConfig();
    state.adminSession = loadAdminSession();
    if (Midlex.sheets.isConfigured(state.sheetsConfig)) {
      state.syncStatus = 'synced';
    }
    renderApp();

    // Non-blocking background refresh from Google Sheets on launch when signed in & connected
    if (state.adminSession && Midlex.sheets.isConfigured(state.sheetsConfig) && state.sheetsConfig.autoSync) {
      pullFromSheets(state.sheetsConfig).catch(() => {
        // Offline fallback — cached localStorage stays displayed
      });
    }
  }

  Midlex.adminApp = {
    init,
  };
})(window);
