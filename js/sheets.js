(function (global) {
  'use strict';

  const Midlex = (global.MidlexApp = global.MidlexApp || {});

  const SHEETS_CONFIG_KEY = 'midlex_sheets_db_config_v1';

  const DEFAULT_SHEETS_CONFIG = {
    scriptUrl: '',
    secretToken: '',
    autoSync: true,
    createIndividualTabs: true,
    spreadsheetName: 'Midlex Internship Programme - Cohort Two (2026) Database',
    spreadsheetUrl: 'https://docs.google.com/spreadsheets/d/16F8LviaxdAj-QQ4k69bkm7T91aw8HntrYvCytqnycvc/edit',
    lastSyncedAt: '',
  };

  function loadConfig() {
    try {
      const raw = localStorage.getItem(SHEETS_CONFIG_KEY);
      if (!raw) return Object.assign({}, DEFAULT_SHEETS_CONFIG);
      return Object.assign({}, DEFAULT_SHEETS_CONFIG, JSON.parse(raw));
    } catch {
      return Object.assign({}, DEFAULT_SHEETS_CONFIG);
    }
  }

  function saveConfig(cfg) {
    try {
      localStorage.setItem(SHEETS_CONFIG_KEY, JSON.stringify(cfg));
    } catch (err) {
      console.error('Could not save Google Sheets config:', err);
    }
  }

  function isConfigured(cfg) {
    return Boolean(cfg && cfg.scriptUrl && /^https:\/\/script\.google\.com\/macros\/s\/.+\/exec/i.test(cfg.scriptUrl.trim()));
  }

  function buildGetUrl(cfg, action) {
    const base = cfg.scriptUrl.trim();
    const sep = base.includes('?') ? '&' : '?';
    const params = new URLSearchParams();
    params.set('action', action);
    if (cfg.secretToken && cfg.secretToken.trim()) {
      params.set('token', cfg.secretToken.trim());
    }
    return `${base}${sep}${params.toString()}`;
  }

  async function parseJsonSafe(res) {
    const text = await res.text();
    try {
      return JSON.parse(text);
    } catch {
      if (text.includes('accounts.google.com') || text.includes('Sign in')) {
        throw new Error('Deployment requires Google sign-in. Set "Who has access" to "Anyone" in Apps Script.');
      }
      throw new Error('Unexpected response from Google Apps Script. Verify the Web App URL ends in /exec.');
    }
  }

  async function ping(cfg) {
    if (!cfg || !cfg.scriptUrl || !cfg.scriptUrl.trim()) {
      throw new Error('Enter your Google Apps Script Web App URL first.');
    }
    const res = await fetch(buildGetUrl(cfg, 'ping'), {
      method: 'GET',
      redirect: 'follow',
    });
    const data = await parseJsonSafe(res);
    if (!data.ok) {
      throw new Error(data.error || 'Google Sheets ping failed.');
    }
    return data;
  }

  async function listAll(cfg) {
    const res = await fetch(buildGetUrl(cfg, 'list'), {
      method: 'GET',
      redirect: 'follow',
    });
    const data = await parseJsonSafe(res);
    if (!data.ok) {
      throw new Error(data.error || 'Could not load records from Google Sheets.');
    }
    return data;
  }

  // Uses text/plain to keep CORS a simple request (Google Apps Script blocks OPTIONS preflight)
  async function postAction(cfg, payload) {
    const body = Object.assign({}, payload, {
      token: (cfg.secretToken || '').trim(),
      createIndividualTabs: cfg.createIndividualTabs !== false,
    });
    const res = await fetch(cfg.scriptUrl.trim(), {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify(body),
      redirect: 'follow',
    });
    const data = await parseJsonSafe(res);
    if (!data.ok) {
      throw new Error(data.error || 'Google Sheets write failed.');
    }
    return data;
  }

  async function upsertRecord(cfg, record) {
    return postAction(cfg, { action: 'upsert', record });
  }

  async function bulkUpsert(cfg, records) {
    return postAction(cfg, { action: 'bulkUpsert', records });
  }

  async function deleteRecord(cfg, id) {
    return postAction(cfg, { action: 'delete', id });
  }

  async function internRegister(cfg, internDetails) {
    return postAction(cfg, { action: 'internRegister', internDetails });
  }

  async function internLogin(cfg, email, accessCode) {
    return postAction(cfg, { action: 'internLogin', email, accessCode });
  }

  async function internGoogleAuth(cfg, idToken, mode, internDetails) {
    return postAction(cfg, { action: 'internGoogleAuth', idToken, mode, internDetails });
  }

  async function internUpdateDetails(cfg, email, accessCode, internDetails) {
    return postAction(cfg, { action: 'internUpdateDetails', email, accessCode, internDetails });
  }

  // Debounced auto-sync scheduler keyed by record ID
  const pendingTimers = new Map();

  function scheduleAutoUpsert(cfg, record, onStart, onSuccess, onError) {
    if (!isConfigured(cfg) || !cfg.autoSync) return;
    const id = record.id;
    if (pendingTimers.has(id)) {
      clearTimeout(pendingTimers.get(id));
    }
    const timer = setTimeout(async () => {
      pendingTimers.delete(id);
      try {
        if (onStart) onStart();
        const result = await upsertRecord(cfg, record);
        if (onSuccess) onSuccess(result);
      } catch (err) {
        if (onError) onError(err);
      }
    }, 1100);
    pendingTimers.set(id, timer);
  }

  Midlex.sheets = {
    DEFAULT_SHEETS_CONFIG,
    loadConfig,
    saveConfig,
    isConfigured,
    ping,
    listAll,
    upsertRecord,
    bulkUpsert,
    deleteRecord,
    internRegister,
    internLogin,
    internGoogleAuth,
    internUpdateDetails,
    scheduleAutoUpsert,
  };
})(window);
