(function (global) {
  'use strict';

  const Midlex = (global.MidlexApp = global.MidlexApp || {});
  const SESSION_KEY = 'midlex_intern_portal_session_v1';

  const portalState = {
    branding: null,
    sheetsConfig: null,
    authTab: 'login', // 'login' | 'register'
    authView: false,
    googleAccount: null,
    registrationDraft: null,
    prefillEmail: '',
    prefillCode: '',
    session: null, // { email, accessCode, released, record, justRegistered }
    busy: false,
    errorMsg: '',
    infoMsg: '',
  };

  let googleIdentityPromise = null;

  function loadGoogleIdentityServices() {
    if (global.google && global.google.accounts && global.google.accounts.id) return Promise.resolve();
    if (googleIdentityPromise) return googleIdentityPromise;
    googleIdentityPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.defer = true;
      script.onload = () => resolve();
      script.onerror = () => reject(new Error('Google sign-in could not load. Please try again later.'));
      document.head.appendChild(script);
    }).catch((err) => {
      googleIdentityPromise = null;
      throw err;
    });
    return googleIdentityPromise;
  }

  function mountGoogleButton(main) {
    const host = main.querySelector('#google-button-host');
    if (!host) return;
    const clientId = String(global.MIDLEX_GOOGLE_CLIENT_ID || '').trim();
    if (!clientId) {
      host.textContent = 'Google sign-in is not configured.';
      return;
    }
    loadGoogleIdentityServices().then(() => {
      if (!host.isConnected) return;
      host.innerHTML = '';
      global.google.accounts.id.initialize({
        client_id: clientId,
        callback: (response) => handleGoogleCredential(response.credential),
        auto_select: false,
        cancel_on_tap_outside: true,
      });
      global.google.accounts.id.renderButton(host, {
        type: 'standard',
        theme: 'outline',
        size: 'large',
        text: portalState.authTab === 'register' ? 'signup_with' : 'signin_with',
        shape: 'rectangular',
        logo_alignment: 'left',
        width: Math.min(420, Math.max(240, Math.floor(host.getBoundingClientRect().width))),
      });
    }).catch((err) => {
      if (host.isConnected) host.textContent = err.message || 'Google sign-in could not load.';
    });
  }

  function readGoogleProfileForPrefill(idToken) {
    try {
      const payload = idToken.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
      const decoded = JSON.parse(decodeURIComponent(Array.from(atob(payload), (char) =>
        '%' + char.charCodeAt(0).toString(16).padStart(2, '0')
      ).join('')));
      return {
        email: String(decoded.email || '').trim().toLowerCase(),
        fullName: String(decoded.name || '').trim(),
      };
    } catch {
      return { email: '', fullName: '' };
    }
  }

  async function handleGoogleCredential(idToken) {
    if (!idToken) {
      portalState.errorMsg = 'Google did not return an account token. Please try again.';
      renderPortal();
      return;
    }
    const identity = Object.assign(readGoogleProfileForPrefill(idToken), { idToken });
    portalState.errorMsg = '';
    portalState.infoMsg = '';

    if (portalState.authTab === 'register') {
      portalState.googleAccount = identity;
      portalState.infoMsg = 'Google account connected. Complete your placement details below to finish creating your intern profile.';
      renderPortal();
      const institution = document.getElementById('reg-institution');
      if (institution) institution.focus();
      return;
    }

    portalState.busy = true;
    renderPortal();
    try {
      const sess = await performGooglePortalSignIn(identity);
      portalState.session = sess;
      saveSession(sess);
    } catch (err) {
      portalState.errorMsg = err.message || 'Could not sign in with Google.';
    } finally {
      portalState.busy = false;
      renderPortal();
    }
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

  function saveSession(sess) {
    try {
      if (!sess) {
        sessionStorage.removeItem(SESSION_KEY);
      } else {
        sessionStorage.setItem(
          SESSION_KEY,
          JSON.stringify({ email: sess.email, accessCode: sess.accessCode })
        );
      }
    } catch {
      // ignore storage errors
    }
  }

  function loadSavedSessionCredentials() {
    try {
      const raw = sessionStorage.getItem(SESSION_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function isCloudMode() {
    return Midlex.sheets.isConfigured(portalState.sheetsConfig);
  }

  function sanitizeLocalForIntern(rec) {
    Midlex.data.ensurePortalFields(rec);
    const released = Midlex.data.isReleasedToIntern(rec);
    if (released) {
      return { released: true, record: JSON.parse(JSON.stringify(rec)) };
    }
    return {
      released: false,
      record: {
        id: rec.id,
        status: rec.status || 'draft',
        createdAt: rec.createdAt,
        updatedAt: rec.updatedAt,
        internDetails: Object.assign({}, rec.internDetails),
        portal: Object.assign({}, rec.portal, { releasedToIntern: false }),
        scores: Midlex.data.createEmptyScores(),
        comments: { keyTasks: '', notableStrengths: '', areasForImprovement: '', generalAssessment: '' },
        recommendations: [],
        approval: {
          supervisorName: '',
          supervisorDesignation: '',
          supervisorSignature: Midlex.data.createEmptySignature(),
          supervisorDate: '',
          coordinatorName: '',
          coordinatorSignature: Midlex.data.createEmptySignature(),
          coordinatorDate: '',
        },
      },
    };
  }

  async function performInternLogin(emailInput, codeInput) {
    const email = String(emailInput || '').trim().toLowerCase();
    const code = String(codeInput || '').trim().toUpperCase();
    if (!email || !code) {
      throw new Error('Please enter both your Email Address and personal Access Code.');
    }

    if (isCloudMode()) {
      const res = await Midlex.sheets.internLogin(portalState.sheetsConfig, email, code);
      return {
        email,
        accessCode: code,
        released: Boolean(res.released),
        record: res.record,
      };
    }

    // Local browser storage fallback (for instant testing before deploying Code.gs)
    const all = Midlex.storage.loadAssessments();
    const found = all.find((r) => {
      Midlex.data.ensurePortalFields(r);
      const rEmail = String(r.internDetails.email || '').trim().toLowerCase();
      const rCode = String(r.portal.accessCode || '').trim().toUpperCase();
      return rEmail === email && rCode === code;
    });

    if (!found) {
      throw new Error('No intern profile matched that email and access code.');
    }

    const safe = sanitizeLocalForIntern(found);
    return {
      email,
      accessCode: code,
      released: safe.released,
      record: safe.record,
    };
  }

  async function performInternRegister(details) {
    const fullName = String(details.fullName || '').trim();
    const email = String(details.email || '').trim().toLowerCase();
    if (!fullName) throw new Error('Please enter your Full Name.');
    if (!email || !email.includes('@')) throw new Error('Please enter a valid Email Address.');

    if (isCloudMode()) {
      const res = await Midlex.sheets.internRegister(portalState.sheetsConfig, {
        fullName,
        email,
        institution: String(details.institution || '').trim(),
        courseOfStudy: String(details.courseOfStudy || '').trim(),
        department: String(details.department || '').trim(),
        internshipPeriod: String(details.internshipPeriod || '').trim(),
        supervisorName: String(details.supervisorName || '').trim(),
      });
      return {
        email,
        accessCode: res.accessCode,
        released: Boolean(res.released),
        record: res.record,
        justRegistered: true,
      };
    }

    // Local browser fallback
    const all = Midlex.storage.loadAssessments();
    const duplicate = all.find(
      (r) => String((r.internDetails && r.internDetails.email) || '').trim().toLowerCase() === email
    );
    if (duplicate) {
      throw new Error(
        'An intern profile with this email already exists. Switch to "Sign In" with your Access Code.'
      );
    }

    const rec = Midlex.data.createNewAssessment({
      internDetails: {
        fullName,
        email,
        institution: String(details.institution || '').trim(),
        courseOfStudy: String(details.courseOfStudy || '').trim(),
        department: String(details.department || '').trim(),
        internshipPeriod: String(details.internshipPeriod || 'January 2026 – June 2026').trim(),
        supervisorName: String(details.supervisorName || '').trim(),
      },
    });
    rec.portal.selfOnboardedAt = rec.createdAt;
    rec.approval.supervisorName = rec.internDetails.supervisorName;

    all.unshift(rec);
    Midlex.storage.saveAssessments(all);

    const safe = sanitizeLocalForIntern(rec);
    return {
      email,
      accessCode: rec.portal.accessCode,
      released: safe.released,
      record: safe.record,
      justRegistered: true,
    };
  }

  async function performGooglePortalSignIn(identity) {
    if (isCloudMode()) {
      const res = await Midlex.sheets.internGoogleAuth(portalState.sheetsConfig, identity.idToken, 'login');
      return {
        email: identity.email,
        accessCode: res.accessCode,
        released: Boolean(res.released),
        record: res.record,
        authProvider: 'google',
      };
    }
    const all = Midlex.storage.loadAssessments();
    const record = all.find((candidate) => {
      Midlex.data.ensurePortalFields(candidate);
      return String(candidate.internDetails.email || '').trim().toLowerCase() === identity.email;
    });
    if (!record) throw new Error('No intern profile is linked to this Google email. Create an account first.');
    return performInternLogin(identity.email, record.portal.accessCode);
  }

  async function performGooglePortalRegister(details, identity) {
    const payload = Object.assign({}, details, { email: identity.email, fullName: details.fullName || identity.fullName });
    if (!payload.fullName) throw new Error('Add your full name to complete the intern profile.');
    if (isCloudMode()) {
      const res = await Midlex.sheets.internGoogleAuth(portalState.sheetsConfig, identity.idToken, 'register', payload);
      return {
        email: identity.email,
        accessCode: res.accessCode,
        released: Boolean(res.released),
        record: res.record,
        justRegistered: true,
        authProvider: 'google',
      };
    }
    return performInternRegister(payload);
  }

  async function performInternUpdateDetails(nextDetails) {
    const sess = portalState.session;
    if (!sess) throw new Error('Not signed in.');

    if (isCloudMode()) {
      const res = await Midlex.sheets.internUpdateDetails(
        portalState.sheetsConfig,
        sess.email,
        sess.accessCode,
        nextDetails
      );
      return {
        email: sess.email,
        accessCode: sess.accessCode,
        released: Boolean(res.released),
        record: res.record,
        justRegistered: false,
      };
    }

    const all = Midlex.storage.loadAssessments();
    const idx = all.findIndex((r) => {
      Midlex.data.ensurePortalFields(r);
      return (
        String(r.internDetails.email || '').trim().toLowerCase() === sess.email &&
        String(r.portal.accessCode || '').trim().toUpperCase() === sess.accessCode
      );
    });
    if (idx < 0) throw new Error('Could not find your profile.');
    const target = all[idx];
    if (target.status !== 'draft' || Midlex.data.isReleasedToIntern(target)) {
      throw new Error('Your details are locked because your supervisor has finalized your assessment.');
    }

    target.internDetails = Object.assign({}, target.internDetails, {
      fullName: String(nextDetails.fullName || target.internDetails.fullName).trim(),
      institution: String(nextDetails.institution || '').trim(),
      courseOfStudy: String(nextDetails.courseOfStudy || '').trim(),
      department: String(nextDetails.department || '').trim(),
      internshipPeriod: String(nextDetails.internshipPeriod || '').trim(),
      supervisorName: String(nextDetails.supervisorName || '').trim(),
    });
    target.updatedAt = new Date().toISOString();
    Midlex.storage.saveAssessments(all);

    const safe = sanitizeLocalForIntern(target);
    return {
      email: sess.email,
      accessCode: sess.accessCode,
      released: safe.released,
      record: safe.record,
      justRegistered: false,
    };
  }

  function getAdminPortalUrl() {
    if (window.location.protocol === 'file:') {
      return `${window.location.href.split('?')[0]}?portal=admin`;
    }
    if (window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost') {
      return `${window.location.origin}/admin`;
    }
    return 'https://admin.mip.midlex.xyz';
  }

  function renderNav() {
    const nav = document.getElementById('top-nav');
    if (!nav) return;
    const { escapeHtml } = Midlex.data;
    const sess = portalState.session;
    const adminUrl = getAdminPortalUrl();

    nav.innerHTML = `
      <div class="top-nav__inner">
        <div class="top-nav__left">
          <a href="#top" class="top-nav__brand-btn" style="text-decoration:none;">
            ${Midlex.reportView.renderLogoHtml(portalState.branding, 'navbar', false)}
          </a>
          <div class="top-nav__divider"></div>
          <div class="top-nav__context">
            <span class="top-nav__context-title">Midlex Internship Programme</span>
            <span class="top-nav__context-sub">${escapeHtml(portalState.branding.cohortLabel)} • ${escapeHtml(
      portalState.branding.tagline
    )}</span>
          </div>
        </div>

        <div class="top-nav__actions">
          ${
            sess
              ? `
            <span style="font-size:12.5px;font-weight:600;color:#0B4F24;">
              ${escapeHtml(sess.record.internDetails.fullName || sess.email)}
            </span>
            <button type="button" class="btn btn--outline btn--sm" id="portal-signout-btn">Sign Out</button>
          `
              : `
            ${portalState.authView
              ? `<button type="button" class="btn btn--outline btn--sm" id="nav-back-home">← Back to programme</button>`
              : `<nav class="landing-nav-links" aria-label="Landing sections">
                  <a href="#how-it-works">How It Works</a>
                  <a href="#framework">Assessment Rubric</a>
                  <button type="button" class="landing-nav-button" id="nav-signin-btn">Sign in</button>
                </nav>
                <button type="button" class="btn btn--accent btn--sm" id="nav-register-cta">Create account</button>`}
            <a href="${escapeHtml(adminUrl)}" class="btn btn--outline btn--sm" title="Supervisor & Coordinator Admin Portal">
              Admin Sign In ↗
            </a>
          `
          }
        </div>
      </div>
    `;

    const signOutBtn = nav.querySelector('#portal-signout-btn');
    if (signOutBtn) {
      signOutBtn.addEventListener('click', () => {
        portalState.session = null;
        portalState.errorMsg = '';
        portalState.infoMsg = '';
        saveSession(null);
        renderPortal();
        showToast('Signed out of your intern portal.');
      });
    }

    const signInBtn = nav.querySelector('#nav-signin-btn');
    if (signInBtn) signInBtn.addEventListener('click', () => openAuth('login'));

    const backHomeBtn = nav.querySelector('#nav-back-home');
    if (backHomeBtn) backHomeBtn.addEventListener('click', closeAuth);

    const regCta = nav.querySelector('#nav-register-cta');
    if (regCta) {
      regCta.addEventListener('click', () => openAuth('register'));
    }
  }

  function openAuth(tab) {
    portalState.authView = true;
    if (tab === 'login') portalState.googleAccount = null;
    portalState.authTab = tab;
    portalState.errorMsg = '';
    portalState.infoMsg = '';
    renderPortal();
    const url = new URL(window.location.href);
    url.searchParams.set('view', 'account');
    url.searchParams.set('tab', tab);
    window.history.replaceState({}, '', url);
    const target = document.getElementById(tab === 'register' ? 'reg-name' : 'login-email');
    if (target) target.focus();
  }

  function closeAuth() {
    portalState.authView = false;
    const url = new URL(window.location.href);
    url.searchParams.delete('view');
    url.searchParams.delete('tab');
    window.history.replaceState({}, '', url);
    renderPortal();
  }

  function renderAuthGate(main) {
    const { ASSESSMENT_CRITERIA, RATING_BANDS, escapeHtml } = Midlex.data;
    const adminUrl = getAdminPortalUrl();

    if (portalState.authView) {
      main.innerHTML = `
        <section class="account-screen">
          <div class="account-screen__intro">
            <div class="account-screen__kicker">MIDLEX INTERNSHIP PROGRAMME · COHORT TWO</div>
            <h1>${portalState.authTab === 'register' ? 'Start your intern profile.' : 'Welcome back.'}</h1>
            <p>${portalState.authTab === 'register'
              ? 'Create your account and register your placement details. Your supervisor will add the assessment when it is ready.'
              : 'Sign in to review your placement details, follow your assessment, and access your report card.'}</p>
            <div class="account-screen__note">Your report card stays private until the Programme Coordinator releases it.</div>
          </div>
          <section class="account-card" aria-labelledby="account-card-title">
            <button type="button" class="account-back" id="auth-back-btn">← Back to programme</button>
            <h2 id="account-card-title">${portalState.authTab === 'register' ? 'Create your account' : 'Sign in'}</h2>
            <p class="account-card__sub">Use your email and access code, or continue with Google.</p>
            <div class="account-tabs" role="tablist" aria-label="Account access">
              <button type="button" class="${portalState.authTab === 'login' ? 'active' : ''}" data-portal-tab="login">Sign in</button>
              <button type="button" class="${portalState.authTab === 'register' ? 'active' : ''}" data-portal-tab="register">Create account</button>
            </div>
            ${portalState.errorMsg ? `<div class="portal-alert portal-alert--error">${escapeHtml(portalState.errorMsg)}</div>` : ''}
            ${portalState.infoMsg ? `<div class="portal-alert portal-alert--ok">${escapeHtml(portalState.infoMsg)}</div>` : ''}
            <div class="google-button-host" id="google-button-host" aria-label="${portalState.authTab === 'register' ? 'Sign up with Google' : 'Sign in with Google'}"></div>
            <div class="account-divider"><span>or use email</span></div>
            ${portalState.authTab === 'login' ? `
              <form id="portal-login-form" class="portal-form account-form">
                <div><label class="field-label" for="login-email">Email address</label><input type="email" id="login-email" class="field-input" required value="${escapeHtml(portalState.prefillEmail)}" placeholder="you@example.com" autocomplete="email" /></div>
                <div><label class="field-label" for="login-code">Access code</label><input type="text" id="login-code" class="field-input" required value="${escapeHtml(portalState.prefillCode)}" placeholder="Your personal access code" autocomplete="one-time-code" /></div>
                <button type="submit" class="btn btn--primary account-submit" ${portalState.busy ? 'disabled' : ''}>${portalState.busy ? 'Signing in…' : 'Sign in to your account'}</button>
              </form>
              ${!isCloudMode() ? `<div class="portal-demo-hint"><strong>Sample logins</strong><div class="portal-demo-hint__btns"><button type="button" class="btn btn--outline btn--sm" data-demo-fill="amara.okafor@midlex-intern.test|MLX-2026A">Amara Okafor</button><button type="button" class="btn btn--outline btn--sm" data-demo-fill="david.mensah@midlex-intern.test|MLX-2026D">David Mensah</button></div></div>` : ''}
            ` : `
              <form id="portal-register-form" class="portal-form account-form">
                <div class="form-grid">
                  <div class="form-field--full"><label class="field-label" for="reg-name">Full name</label><input type="text" id="reg-name" class="field-input" required value="${escapeHtml((portalState.registrationDraft && portalState.registrationDraft.fullName) || (portalState.googleAccount && portalState.googleAccount.fullName) || '')}" placeholder="Your full name" autocomplete="name" /></div>
                  <div class="form-field--full"><label class="field-label" for="reg-email">Email address</label><input type="email" id="reg-email" class="field-input" required value="${escapeHtml((portalState.googleAccount && portalState.googleAccount.email) || (portalState.registrationDraft && portalState.registrationDraft.email) || '')}" placeholder="you@example.com" autocomplete="email" ${portalState.googleAccount ? 'readonly' : ''} /></div>
                  <div><label class="field-label" for="reg-institution">Institution</label><input type="text" id="reg-institution" class="field-input" required value="${escapeHtml((portalState.registrationDraft && portalState.registrationDraft.institution) || '')}" placeholder="University or institution" /></div>
                  <div><label class="field-label" for="reg-course">Course of study</label><input type="text" id="reg-course" class="field-input" required value="${escapeHtml((portalState.registrationDraft && portalState.registrationDraft.courseOfStudy) || '')}" placeholder="e.g. LL.B Law" /></div>
                  <div><label class="field-label" for="reg-dept">Department / unit</label><input type="text" id="reg-dept" class="field-input" required value="${escapeHtml((portalState.registrationDraft && portalState.registrationDraft.department) || '')}" placeholder="Your Midlex unit" /></div>
                  <div><label class="field-label" for="reg-period">Internship period</label><input type="text" id="reg-period" class="field-input" value="${escapeHtml((portalState.registrationDraft && portalState.registrationDraft.internshipPeriod) || 'January 2026 – June 2026')}" /></div>
                  <div class="form-field--full"><label class="field-label" for="reg-supervisor">Supervisor name <span class="field-optional">Optional</span></label><input type="text" id="reg-supervisor" class="field-input" value="${escapeHtml((portalState.registrationDraft && portalState.registrationDraft.supervisorName) || '')}" placeholder="Supervisor's name" /></div>
                </div>
                <button type="submit" class="btn btn--primary account-submit" ${portalState.busy ? 'disabled' : ''}>${portalState.busy ? 'Creating account…' : 'Create intern account'}</button>
              </form>
            `}
            <div class="account-card__admin">Supervisor or coordinator? <a href="${escapeHtml(adminUrl)}">Go to the admin portal →</a></div>
          </section>
        </section>
      `;

      const backButton = main.querySelector('#auth-back-btn');
      if (backButton) backButton.addEventListener('click', closeAuth);
      mountGoogleButton(main);
    } else {
    main.innerHTML = `
      <div class="landing-page" id="top">
        <!-- PROGRAMME LANDING PAGE -->
        <section class="landing-hero">
          <div class="landing-hero__copy">
            <div class="landing-pill">
              <span class="landing-pill__dot"></span>
              <span>${escapeHtml(portalState.branding.organizationName)} • ${escapeHtml(portalState.branding.cohortLabel)}</span>
            </div>

            <h1 class="landing-hero__title">
              Learn. Grow. <span>Impact.</span>
            </h1>

            <p class="landing-hero__lead">
              Welcome to the official <strong>Midlex Internship Programme</strong> portal. Register your Cohort Two placement details, follow your supervisor evaluation progress, and download your official endorsed Midlex Assessment Report Card.
            </p>

            <div class="landing-hero__ctas">
              <button type="button" class="btn btn--accent" id="hero-signin-btn">
                Sign In to Intern Portal
              </button>
              <button type="button" class="btn btn--hero-light" id="hero-register-btn">
                Register Section A Details
              </button>
            </div>

            <div class="landing-metrics">
              <div class="landing-metric">
                <strong>9 Criteria</strong>
                <span>Structured 100-pt Rubric</span>
              </div>
              <div class="landing-metric">
                <strong>6 Bands</strong>
                <span>Transparent Rating Scale</span>
              </div>
              <div class="landing-metric">
                <strong>Official PDF</strong>
                <span>Endorsed A4 Report Card</span>
              </div>
            </div>
          </div>

          <div class="landing-hero__auth" id="portal-access" aria-hidden="true"></div>
        </section>

        <!-- HOW IT WORKS SECTION -->
        <section class="landing-section" id="how-it-works">
          <div class="landing-section__head">
            <div class="landing-section__eyebrow">THE INTERNSHIP JOURNEY</div>
            <h2>How Your Midlex Assessment Works</h2>
            <p>A transparent, structured three-stage pathway from onboarding to your certified performance report card.</p>
          </div>

          <div class="landing-steps-grid">
            <div class="landing-step-card">
              <div class="landing-step-card__num">01</div>
              <h3>Complete Section A Onboarding</h3>
              <p>Register your full name, institution, course of study, assigned Midlex unit, and supervisor to receive your private Access Code.</p>
            </div>
            <div class="landing-step-card">
              <div class="landing-step-card__num">02</div>
              <h3>Supervisor Evaluation &amp; Review</h3>
              <p>Your unit supervisor evaluates your performance across 9 core competencies (100 points) and provides structured developmental feedback.</p>
            </div>
            <div class="landing-step-card">
              <div class="landing-step-card__num">03</div>
              <h3>Coordinator Endorsement &amp; PDF</h3>
              <p>Once endorsed by the Internship Programme Coordinator, sign back in with your Access Code to view and download your official A4 PDF Report Card.</p>
            </div>
          </div>
        </section>

        <!-- 100-POINT ASSESSMENT RUBRIC PREVIEW -->
        <section class="landing-section" id="framework">
          <div class="landing-section__head">
            <div class="landing-section__eyebrow">PERFORMANCE FRAMEWORK</div>
            <h2>100-Point Assessment Criteria &amp; Rating Scale</h2>
            <p>Every Cohort Two intern is assessed fairly and objectively against nine weighted performance standards.</p>
          </div>

          <div class="landing-rubric-grid">
            <div class="panel" style="padding:20px 22px;">
              <h3 style="font-size:15px;color:#0B4F24;margin-bottom:14px;">Section B: Nine Evaluation Criteria (100 Points)</h3>
              <div class="landing-criteria-list">
                ${ASSESSMENT_CRITERIA.map(
                  (c) => `
                  <div class="landing-criteria-row">
                    <span class="score-row__sn">${c.sn}</span>
                    <div style="flex:1;min-width:0;">
                      <div style="font-size:13px;font-weight:600;color:#0f1c14;">${escapeHtml(c.label)}</div>
                      <div style="font-size:11.5px;color:#5f7066;">${escapeHtml(c.description)}</div>
                    </div>
                    <span class="landing-pts-badge">/${c.maxPoints}</span>
                  </div>
                `
                ).join('')}
              </div>
            </div>

            <div class="panel" style="padding:20px 22px;display:flex;flex-direction:column;justify-content:space-between;gap:16px;">
              <div>
                <h3 style="font-size:15px;color:#0B4F24;margin-bottom:14px;">Section D: Final Performance Rating Scale</h3>
                <div class="landing-bands-list">
                  ${RATING_BANDS.map(
                    (b) => `
                    <div class="landing-band-row">
                      <span class="landing-band-range">${escapeHtml(b.rangeText)}</span>
                      <span class="rating-pill" style="background:${b.bg};color:${b.text};border-color:${b.border};">${escapeHtml(
                        b.label
                      )}</span>
                    </div>
                  `
                  ).join('')}
                </div>
              </div>

              <div class="landing-pillars-card">
                <div class="landing-pillars-card__eyebrow">MIDLEX PRACTICE AREAS</div>
                <div class="landing-pillars-card__tags">
                  <span>Litigation</span>
                  <span>•</span>
                  <span>Mediation</span>
                  <span>•</span>
                  <span>Consultation</span>
                </div>
                <p>Guided by excellence, integrity, and practical legal mentorship across every Cohort Two placement.</p>
              </div>
            </div>
          </div>
        </section>

        <!-- FOOTER -->
        <footer class="landing-footer">
          <div class="landing-footer__left">
            ${Midlex.reportView.renderLogoHtml(portalState.branding, 'navbar', false)}
            <div style="font-size:12px;color:#5f7066;">
              Midlex Internship Programme • ${escapeHtml(portalState.branding.cohortLabel)} • ${escapeHtml(portalState.branding.tagline)}
            </div>
          </div>
          <div class="landing-footer__right">
            <a href="${escapeHtml(adminUrl)}" class="btn btn--outline btn--sm">Supervisor &amp; Coordinator Admin Portal ↗</a>
          </div>
        </footer>
      </div>
    `;
    }

    const heroSignIn = main.querySelector('#hero-signin-btn');
    if (heroSignIn) heroSignIn.addEventListener('click', () => openAuth('login'));

    const heroReg = main.querySelector('#hero-register-btn');
    if (heroReg) heroReg.addEventListener('click', () => openAuth('register'));

    main.querySelectorAll('[data-portal-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        openAuth(btn.getAttribute('data-portal-tab'));
      });
    });

    main.querySelectorAll('[data-demo-fill]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [em, cd] = btn.getAttribute('data-demo-fill').split('|');
        const emailEl = main.querySelector('#login-email');
        const codeEl = main.querySelector('#login-code');
        if (emailEl) emailEl.value = em;
        if (codeEl) codeEl.value = cd;
      });
    });

    const loginForm = main.querySelector('#portal-login-form');
    if (loginForm) {
      loginForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const email = main.querySelector('#login-email').value;
        const code = main.querySelector('#login-code').value;
        portalState.prefillEmail = email;
        portalState.prefillCode = code;
        portalState.busy = true;
        portalState.errorMsg = '';
        renderPortal();
        try {
          const sess = await performInternLogin(email, code);
          portalState.session = sess;
          saveSession(sess);
        } catch (err) {
          portalState.errorMsg = err.message || 'Sign in failed.';
        } finally {
          portalState.busy = false;
          renderPortal();
        }
      });
    }

    const regForm = main.querySelector('#portal-register-form');
    if (regForm) {
      regForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const payload = {
          fullName: main.querySelector('#reg-name').value,
          email: main.querySelector('#reg-email').value,
          institution: main.querySelector('#reg-institution').value,
          courseOfStudy: main.querySelector('#reg-course').value,
          department: main.querySelector('#reg-dept').value,
          internshipPeriod: main.querySelector('#reg-period').value,
          supervisorName: main.querySelector('#reg-supervisor').value,
        };
        portalState.registrationDraft = payload;
        portalState.busy = true;
        portalState.errorMsg = '';
        renderPortal();
        try {
          const sess = portalState.googleAccount
            ? await performGooglePortalRegister(payload, portalState.googleAccount)
            : await performInternRegister(payload);
          portalState.session = sess;
          portalState.googleAccount = null;
          portalState.registrationDraft = null;
          saveSession(sess);
          showToast(`Welcome ${payload.fullName}! Your Access Code is ${sess.accessCode}.`);
        } catch (err) {
          portalState.errorMsg = err.message || 'Registration failed.';
        } finally {
          portalState.busy = false;
          renderPortal();
        }
      });
    }
  }

  function renderSignedInPortal(main) {
    const { ASSESSMENT_CRITERIA, RECOMMENDATION_OPTIONS, calculateScoreSummary, escapeHtml } = Midlex.data;
    const sess = portalState.session;
    const rec = sess.record;
    const d = rec.internDetails || {};
    const released = sess.released;
    const isDraft = (rec.status || 'draft') === 'draft';
    const summary = released ? calculateScoreSummary(rec.scores) : null;

    // Step states
    const step2Done = rec.status === 'completed' || rec.status === 'endorsed' || released;
    const step3Done = released;

    main.innerHTML = `
      <div class="portal-dashboard">
        ${
          sess.justRegistered
            ? `
          <div class="portal-welcome-banner">
            <div>
              <strong>Registration Complete — Save Your Personal Access Code!</strong>
              <p>You will need your email (<code>${escapeHtml(sess.email)}</code>) and Access Code below to log back in later and download your endorsed report card.</p>
            </div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <span class="portal-code-pill portal-code-pill--lg">${escapeHtml(sess.accessCode)}</span>
              <button type="button" class="btn btn--primary btn--sm" id="portal-copy-code">Copy Access Code</button>
            </div>
          </div>
        `
            : ''
        }

        <!-- 3-Step Assessment Progress Tracker -->
        <div class="portal-stepper">
          <div class="portal-step portal-step--done">
            <div class="portal-step__num">✓</div>
            <div>
              <div class="portal-step__title">1. Onboarding (Section A)</div>
              <div class="portal-step__sub">Profile registered</div>
            </div>
          </div>
          <div class="portal-step ${step2Done ? 'portal-step--done' : 'portal-step--active'}">
            <div class="portal-step__num">${step2Done ? '✓' : '2'}</div>
            <div>
              <div class="portal-step__title">2. Supervisor Assessment</div>
              <div class="portal-step__sub">${step2Done ? 'Evaluation completed' : 'In progress'}</div>
            </div>
          </div>
          <div class="portal-step ${step3Done ? 'portal-step--done' : ''}">
            <div class="portal-step__num">${step3Done ? '✓' : '3'}</div>
            <div>
              <div class="portal-step__title">3. Official Report Card</div>
              <div class="portal-step__sub">${step3Done ? 'Released & ready for PDF' : 'Awaiting coordinator release'}</div>
            </div>
          </div>
        </div>

        ${
          released
            ? `
          <!-- RELEASED REPORT CARD VIEW -->
          <section class="dashboard-hero">
            <div>
              <div class="dashboard-hero__eyebrow">
                <span>OFFICIAL MIDLEX ASSESSMENT RESULT</span>
                <span>•</span>
                <span>${escapeHtml(portalState.branding.cohortLabel)}</span>
              </div>
              <h1 class="dashboard-hero__title">${escapeHtml(d.fullName || 'Intern Report Card')}</h1>
              <p class="dashboard-hero__sub">
                ${escapeHtml([d.department, d.institution, d.internshipPeriod].filter(Boolean).join(' • '))}
              </p>
            </div>

            <div class="portal-result-summary">
              <div class="portal-result-score">
                <div class="portal-result-score__val">${summary.totalScore}<span> / 100</span></div>
                <div class="portal-result-score__band">${escapeHtml(
                  summary.ratingBand ? summary.ratingBand.label : 'Completed'
                )}</div>
              </div>
              <div style="display:flex;gap:8px;flex-wrap:wrap;">
                <button type="button" class="btn btn--hero-light" id="portal-print-btn">Print Report Card</button>
                <button type="button" class="btn btn--accent" id="portal-pdf-btn">Download Official PDF</button>
              </div>
            </div>
          </section>

          <!-- Performance Breakdown Card -->
          <section class="panel" style="margin-bottom:22px;padding:20px 22px;">
            <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;margin-bottom:14px;">
              <h2 style="font-size:15px;color:#0B4F24;">Performance Scorecard Breakdown</h2>
              <span class="portal-code-pill">Access Code: ${escapeHtml(sess.accessCode)}</span>
            </div>
            <div class="portal-criteria-grid">
              ${ASSESSMENT_CRITERIA.map((c) => {
                const v = rec.scores[c.key];
                const pct = v !== null && v !== undefined ? Math.round((v / c.maxPoints) * 100) : 0;
                return `
                  <div class="portal-crit-item">
                    <div class="portal-crit-item__head">
                      <span>${c.sn}. ${escapeHtml(c.label)}</span>
                      <strong>${v !== null && v !== undefined ? v : '—'} / ${c.maxPoints}</strong>
                    </div>
                    <div class="dist-item__track">
                      <div class="dist-item__fill" style="width:${pct}%;background:#0B4F24;"></div>
                    </div>
                  </div>
                `;
              }).join('')}
            </div>

            ${
              (rec.recommendations || []).length > 0
                ? `
              <div style="margin-top:16px;padding-top:14px;border-top:1px solid #e6edf5;">
                <div style="font-size:12px;font-weight:700;color:#5f7066;text-transform:uppercase;letter-spacing:0.06em;margin-bottom:8px;">
                  Supervisor's Recommendation
                </div>
                <div style="display:flex;gap:8px;flex-wrap:wrap;">
                  ${rec.recommendations
                    .map((rk) => {
                      const opt = RECOMMENDATION_OPTIONS.find((o) => o.key === rk);
                      return `<span class="rating-pill" style="background:#EEF7F1;color:#0B4F24;border-color:#bbf7d0;">✓ ${escapeHtml(
                        opt ? opt.label : rk
                      )}</span>`;
                    })
                    .join('')}
                </div>
              </div>
            `
                : ''
            }
          </section>

          <!-- Full Official 2-Page A4 Report Card Preview -->
          <div class="preview-frame-head" style="margin-bottom:12px;">
            <span class="preview-frame-head__label">Official 2-Page Midlex Assessment Report Card</span>
            <button type="button" class="btn btn--accent btn--sm" id="portal-pdf-btn-2">Download PDF</button>
          </div>
          <div style="max-width:860px;margin:0 auto;">
            ${Midlex.reportView.renderReportCardHtml(rec, portalState.branding)}
          </div>
        `
            : `
          <!-- PENDING ASSESSMENT / ONBOARDING VIEW -->
          <section class="dashboard-hero">
            <div>
              <div class="dashboard-hero__eyebrow">
                <span>ASSESSMENT STATUS: ${escapeHtml((rec.status || 'draft').toUpperCase())}</span>
                <span>•</span>
                <span>${escapeHtml(portalState.branding.cohortLabel)}</span>
              </div>
              <h1 class="dashboard-hero__title">Welcome, ${escapeHtml(d.fullName || 'Intern')}</h1>
              <p class="dashboard-hero__sub">
                Your onboarding details are registered with Midlex. Once your supervisor completes your evaluation and the Programme Coordinator releases it, your official Report Card and PDF download will unlock right here.
              </p>
            </div>
            <div class="dashboard-hero__actions">
              <button type="button" class="btn btn--hero-light" id="portal-refresh-btn" ${portalState.busy ? 'disabled' : ''}>
                ${portalState.busy ? 'Checking...' : 'Check for Release'}
              </button>
            </div>
          </section>

          <div class="portal-pending-grid">
            <section class="editor-card">
              <div class="editor-card__head">
                <div class="editor-card__head-left">
                  <div class="section-badge">A</div>
                  <div>
                    <h2 class="editor-card__title">My Onboarding Details (Section A)</h2>
                    <div class="editor-card__sub">${
                      isDraft
                        ? 'You can review and update these details while your evaluation is in draft.'
                        : 'Locked for supervisor review and coordinator endorsement.'
                    }</div>
                  </div>
                </div>
              </div>
              <div class="editor-card__body">
                <form id="portal-update-form" class="form-grid">
                  <div>
                    <label class="field-label">Full Name</label>
                    <input type="text" id="upd-name" class="field-input" value="${escapeHtml(d.fullName || '')}" ${
              isDraft ? '' : 'disabled'
            } required />
                  </div>
                  <div>
                    <label class="field-label">Email Address (Login ID)</label>
                    <input type="email" class="field-input" value="${escapeHtml(d.email || sess.email)}" disabled />
                  </div>
                  <div>
                    <label class="field-label">Institution</label>
                    <input type="text" id="upd-institution" class="field-input" value="${escapeHtml(d.institution || '')}" ${
              isDraft ? '' : 'disabled'
            } />
                  </div>
                  <div>
                    <label class="field-label">Course of Study</label>
                    <input type="text" id="upd-course" class="field-input" value="${escapeHtml(d.courseOfStudy || '')}" ${
              isDraft ? '' : 'disabled'
            } />
                  </div>
                  <div>
                    <label class="field-label">Department / Unit</label>
                    <input type="text" id="upd-dept" class="field-input" value="${escapeHtml(d.department || '')}" ${
              isDraft ? '' : 'disabled'
            } />
                  </div>
                  <div>
                    <label class="field-label">Internship Period</label>
                    <input type="text" id="upd-period" class="field-input" value="${escapeHtml(d.internshipPeriod || '')}" ${
              isDraft ? '' : 'disabled'
            } />
                  </div>
                  <div class="form-field--full">
                    <label class="field-label">Name of Supervisor</label>
                    <input type="text" id="upd-supervisor" class="field-input" value="${escapeHtml(d.supervisorName || '')}" ${
              isDraft ? '' : 'disabled'
            } />
                  </div>
                  ${
                    isDraft
                      ? `
                    <div class="form-field--full" style="display:flex;justify-content:flex-end;">
                      <button type="submit" class="btn btn--primary" ${portalState.busy ? 'disabled' : ''}>
                        ${portalState.busy ? 'Saving...' : 'Save Onboarding Details'}
                      </button>
                    </div>
                  `
                      : ''
                  }
                </form>
              </div>
            </section>

            <aside class="editor-card">
              <div class="editor-card__head">
                <div class="editor-card__head-left">
                  <div class="section-badge" style="background:#C99B32;color:#092E15;">★</div>
                  <div>
                    <h2 class="editor-card__title">My Portal Credentials</h2>
                    <div class="editor-card__sub">Keep these safe to return later</div>
                  </div>
                </div>
              </div>
              <div class="editor-card__body" style="display:flex;flex-direction:column;gap:12px;">
                <div>
                  <div class="rating-readout__label">Registered Email</div>
                  <div style="font-size:13.5px;font-weight:600;color:#0f1c14;margin-top:3px;word-break:break-all;">
                    ${escapeHtml(sess.email)}
                  </div>
                </div>
                <div>
                  <div class="rating-readout__label">Personal Access Code</div>
                  <div style="margin-top:6px;display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                    <span class="portal-code-pill portal-code-pill--lg">${escapeHtml(sess.accessCode)}</span>
                    <button type="button" class="btn btn--outline btn--sm" id="portal-copy-code-2">Copy Code</button>
                  </div>
                </div>
                <p style="font-size:12px;color:#5f7066;line-height:1.5;">
                  For privacy, draft supervisor scores remain hidden until your assessment is reviewed and released by Midlex.
                </p>
              </div>
            </aside>
          </div>
        `
        }
      </div>
    `;

    // Sync print root when released
    if (released) {
      const printRoot = document.getElementById('print-root');
      if (printRoot) {
        printRoot.innerHTML = Midlex.reportView.renderReportCardHtml(rec, portalState.branding);
      }
    }

    const copyCode = async () => {
      try {
        await navigator.clipboard.writeText(sess.accessCode);
        showToast(`Copied Access Code: ${sess.accessCode}`);
      } catch {
        window.prompt('Copy your Access Code:', sess.accessCode);
      }
    };

    const copyBtn1 = main.querySelector('#portal-copy-code');
    if (copyBtn1) copyBtn1.addEventListener('click', copyCode);
    const copyBtn2 = main.querySelector('#portal-copy-code-2');
    if (copyBtn2) copyBtn2.addEventListener('click', copyCode);

    const printBtn = main.querySelector('#portal-print-btn');
    if (printBtn) printBtn.addEventListener('click', () => window.print());

    const handleDownloadPdf = async () => {
      try {
        await Midlex.pdf.downloadAssessmentPdf(rec, portalState.branding);
        showToast(`Downloaded your official Midlex Report Card PDF.`);
      } catch {
        showToast('Could not generate PDF. Try Print Report Card instead.');
      }
    };
    const pdfBtn1 = main.querySelector('#portal-pdf-btn');
    if (pdfBtn1) pdfBtn1.addEventListener('click', handleDownloadPdf);
    const pdfBtn2 = main.querySelector('#portal-pdf-btn-2');
    if (pdfBtn2) pdfBtn2.addEventListener('click', handleDownloadPdf);

    const refreshBtn = main.querySelector('#portal-refresh-btn');
    if (refreshBtn) {
      refreshBtn.addEventListener('click', async () => {
        portalState.busy = true;
        renderPortal();
        try {
          const fresh = await performInternLogin(sess.email, sess.accessCode);
          portalState.session = fresh;
          showToast(
            fresh.released
              ? 'Your official Midlex Report Card is now available!'
              : 'Checked — your report card is still pending release.'
          );
        } catch (err) {
          showToast(err.message || 'Could not refresh status.');
        } finally {
          portalState.busy = false;
          renderPortal();
        }
      });
    }

    const updForm = main.querySelector('#portal-update-form');
    if (updForm) {
      updForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        portalState.busy = true;
        renderPortal();
        try {
          const updated = await performInternUpdateDetails({
            fullName: main.querySelector('#upd-name').value,
            institution: main.querySelector('#upd-institution').value,
            courseOfStudy: main.querySelector('#upd-course').value,
            department: main.querySelector('#upd-dept').value,
            internshipPeriod: main.querySelector('#upd-period').value,
            supervisorName: main.querySelector('#upd-supervisor').value,
          });
          portalState.session = updated;
          showToast('Your Section A onboarding details have been saved.');
        } catch (err) {
          showToast(err.message || 'Could not save details.');
        } finally {
          portalState.busy = false;
          renderPortal();
        }
      });
    }
  }

  function renderPortal() {
    renderNav();
    const main = document.getElementById('main-content');
    if (!main) return;
    if (portalState.session) {
      renderSignedInPortal(main);
    } else {
      renderAuthGate(main);
    }
  }

  async function init() {
    portalState.branding = Midlex.storage.loadBranding();
    portalState.sheetsConfig = Midlex.sheets.loadConfig();

    const params = new URLSearchParams(window.location.search);
    const paramEmail = params.get('email') || '';
    const paramCode = params.get('code') || '';
    const paramTab = params.get('tab') || '';
    portalState.authView = params.get('view') === 'account';

    if (paramTab === 'register') {
      portalState.authTab = 'register';
    }
    if (paramEmail) portalState.prefillEmail = paramEmail;
    if (paramCode) portalState.prefillCode = paramCode.toUpperCase();

    // Auto-sign-in if invite link contains both email + code, or saved session exists
    const saved = loadSavedSessionCredentials();
    const autoEmail = paramEmail || (saved && saved.email);
    const autoCode = paramCode || (saved && saved.accessCode);

    if (autoEmail && autoCode) {
      portalState.busy = true;
      renderPortal();
      try {
        portalState.session = await performInternLogin(autoEmail, autoCode);
        saveSession(portalState.session);
      } catch (err) {
        if (paramEmail && paramCode) {
          portalState.errorMsg = err.message || 'Invite link credentials could not be verified.';
        }
        saveSession(null);
      } finally {
        portalState.busy = false;
      }
    }

    renderPortal();
  }

  Midlex.internPortal = {
    init,
  };
})(window);
