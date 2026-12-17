(function (global) {
  'use strict';

  const Midlex = (global.MidlexApp = global.MidlexApp || {});

  let cachedScriptSource = null;

  async function loadAppsScriptSource() {
    if (cachedScriptSource) return cachedScriptSource;
    try {
      const res = await fetch('./google-apps-script/Code.gs');
      if (res.ok) {
        cachedScriptSource = await res.text();
        return cachedScriptSource;
      }
    } catch {
      // ignore on file://
    }
    return null;
  }

  function openSheetsModal(currentConfig, callbacks) {
    const { escapeHtml } = Midlex.data;
    const modalRoot = document.getElementById('modal-root');
    if (!modalRoot) return;

    const draft = Object.assign({}, currentConfig);
    let statusMessage = '';
    let statusType = 'info'; // 'info' | 'ok' | 'error'
    let busy = false;
    let showCode = false;
    let scriptText = cachedScriptSource || '';

    const render = () => {
      const configured = Midlex.sheets.isConfigured(draft);

      modalRoot.innerHTML = `
        <div class="modal-backdrop" id="sheets-backdrop">
          <div class="modal-card modal-card--wide" role="dialog" aria-modal="true" aria-labelledby="sheets-modal-title">
            <div class="modal-card__head">
              <div>
                <h3 id="sheets-modal-title">Google Sheets Database Connection</h3>
                <div style="font-size:12px;color:#5f7066;margin-top:2px;">
                  Store every intern in a master <strong>Cohort_Database</strong> table + dedicated individual Report Card tabs
                </div>
              </div>
              <button type="button" class="btn btn--ghost btn--icon" id="sheets-close-btn" aria-label="Close">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
              </button>
            </div>

            <div class="modal-card__body">
              <div class="sync-status-card">
                <div style="display:flex;align-items:center;gap:10px;">
                  <span class="status-dot ${configured ? 'status-dot--ok' : ''}"></span>
                  <div>
                    <div style="font-size:13px;font-weight:700;color:#0B4F24;">
                      ${
                        configured
                          ? escapeHtml(draft.spreadsheetName || 'Connected to Google Sheets')
                          : draft.spreadsheetUrl
                          ? escapeHtml(draft.spreadsheetName || 'Midlex Google Sheet Provisioned') + ' (Web App URL Pending)'
                          : 'Not Connected (Local Browser Storage Only)'
                      }
                    </div>
                    <div style="font-size:11.5px;color:#5f7066;">
                      ${
                        draft.lastSyncedAt
                          ? `Last synced: ${new Date(draft.lastSyncedAt).toLocaleString()}`
                          : configured
                          ? 'Click "Test Connection" or "Push All Local" to sync your cohort'
                          : draft.spreadsheetUrl
                          ? 'Your live Google Sheet is ready — open it, deploy Code.gs once, and paste the /exec URL below'
                          : 'Connect a Google Apps Script Web App URL below to enable live cloud database sync'
                      }
                    </div>
                  </div>
                </div>

                ${
                  draft.spreadsheetUrl
                    ? `<a href="${escapeHtml(draft.spreadsheetUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn--outline btn--sm">Open Midlex Sheet ↗</a>`
                    : ''
                }
              </div>

              ${
                statusMessage
                  ? `
                <div style="padding:10px 13px;border-radius:9px;font-size:12.5px;font-weight:500;${
                  statusType === 'error'
                    ? 'background:#fef2f2;border:1px solid #fecaca;color:#991b1b;'
                    : statusType === 'ok'
                    ? 'background:#eef7f1;border:1px solid #bbf7d0;color:#0b4f24;'
                    : 'background:#f8fafc;border:1px solid #dce4de;color:#334155;'
                }">
                  ${escapeHtml(statusMessage)}
                </div>
              `
                  : ''
              }

              <div class="form-grid">
                <div class="form-field--full">
                  <label class="field-label">Google Apps Script Web App URL</label>
                  <input
                    type="url"
                    id="sheets-url-input"
                    class="field-input"
                    value="${escapeHtml(draft.scriptUrl || '')}"
                    placeholder="https://script.google.com/macros/s/AKfycb.../exec"
                  />
                </div>

                <div class="form-field--full">
                  <label class="field-label">
                    <span>API Secret Token (Optional)</span>
                    <span class="field-label__count">Leave blank unless set in Code.gs</span>
                  </label>
                  <input
                    type="password"
                    id="sheets-token-input"
                    class="field-input"
                    value="${escapeHtml(draft.secretToken || '')}"
                    placeholder="Optional shared passcode matching CONFIG.API_SECRET"
                  />
                </div>
              </div>

              <div style="display:flex;flex-direction:column;gap:8px;">
                <label class="toggle-row">
                  <div>
                    <div style="font-size:13px;font-weight:600;color:#0f1c14;">Create Individual Worksheet Tab per Intern</div>
                    <div style="font-size:11.5px;color:#5f7066;">Automatically builds &amp; updates a dedicated Midlex Report Card tab for each individual intern with live formulas</div>
                  </div>
                  <input type="checkbox" id="sheets-individual-tabs" ${draft.createIndividualTabs !== false ? 'checked' : ''} />
                </label>

                <label class="toggle-row">
                  <div>
                    <div style="font-size:13px;font-weight:600;color:#0f1c14;">Real-Time Auto-Sync on Edit</div>
                    <div style="font-size:11.5px;color:#5f7066;">Automatically saves updates to Google Sheets ~1 second after editing (always cached in browser too)</div>
                  </div>
                  <input type="checkbox" id="sheets-auto-sync" ${draft.autoSync !== false ? 'checked' : ''} />
                </label>
              </div>

              <div class="sync-actions-grid">
                <button type="button" class="btn btn--primary btn--sm" id="sheets-test-btn" ${busy ? 'disabled' : ''}>
                  ${busy ? 'Working...' : 'Test & Save Connection'}
                </button>
                <button type="button" class="btn btn--outline btn--sm" id="sheets-pull-btn" ${busy || !configured ? 'disabled' : ''}>
                  Pull from Google Sheets
                </button>
                <button type="button" class="btn btn--accent btn--sm" id="sheets-push-btn" ${busy || !configured ? 'disabled' : ''}>
                  Push All Local to Sheets
                </button>
                ${
                  configured
                    ? `<button type="button" class="btn btn--danger-ghost btn--sm" id="sheets-disconnect-btn" ${busy ? 'disabled' : ''}>Disconnect</button>`
                    : ''
                }
              </div>

              <div class="setup-steps">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
                  <strong style="color:#0B4F24;font-size:13px;">Quick Setup Guide (2 Minutes, Free Google Account)</strong>
                  <div style="display:flex;gap:6px;flex-wrap:wrap;">
                    <button type="button" class="btn btn--primary btn--sm" id="sheets-copy-code">Copy Code.gs</button>
                    <a href="./google-apps-script/Code.gs" download="Code.gs" class="btn btn--outline btn--sm">Download Code.gs</a>
                    <button type="button" class="btn btn--ghost btn--sm" id="sheets-toggle-code">${showCode ? 'Hide Script' : 'View Script'}</button>
                  </div>
                </div>
                <ol>
                  <li>Click <strong>Open Midlex Sheet ↗</strong> above to open your pre-built <em>Midlex Cohort Two Database</em> Google Sheet.</li>
                  <li>In the Google Sheet menu, open <strong>Extensions → Apps Script</strong>.</li>
                  <li>Delete the default code, click <strong>Copy Code.gs</strong> above, and paste it into <code>Code.gs</code>.</li>
                  <li>Click <strong>Save</strong>, then <strong>Deploy → New deployment → Web app</strong>. Set <strong>Execute as: Me</strong> and <strong>Who has access: Anyone</strong>.</li>
                  <li>Authorize once, copy the resulting <strong>Web App URL</strong> (ending in <code>/exec</code>), paste it above, and click <strong>Test &amp; Save Connection</strong>.</li>
                </ol>
                ${
                  showCode
                    ? `<pre class="code-preview">${escapeHtml(
                        scriptText || 'Open google-apps-script/Code.gs in the project folder to copy the full script.'
                      )}</pre>`
                    : ''
                }
              </div>
            </div>

            <div class="modal-card__foot">
              <button type="button" class="btn btn--outline" id="sheets-done-btn">Close</button>
            </div>
          </div>
        </div>
      `;

      const close = () => {
        modalRoot.innerHTML = '';
      };

      const readInputs = () => {
        draft.scriptUrl = modalRoot.querySelector('#sheets-url-input').value.trim();
        draft.secretToken = modalRoot.querySelector('#sheets-token-input').value.trim();
        draft.createIndividualTabs = modalRoot.querySelector('#sheets-individual-tabs').checked;
        draft.autoSync = modalRoot.querySelector('#sheets-auto-sync').checked;
      };

      modalRoot.querySelector('#sheets-close-btn').addEventListener('click', close);
      modalRoot.querySelector('#sheets-done-btn').addEventListener('click', close);
      modalRoot.querySelector('#sheets-backdrop').addEventListener('click', (e) => {
        if (e.target.id === 'sheets-backdrop') close();
      });

      modalRoot.querySelector('#sheets-test-btn').addEventListener('click', async () => {
        readInputs();
        if (!Midlex.sheets.isConfigured(draft)) {
          statusType = 'error';
          statusMessage = 'Please paste a valid Google Apps Script Web App URL (https://script.google.com/macros/s/.../exec).';
          render();
          return;
        }
        busy = true;
        statusType = 'info';
        statusMessage = 'Connecting to Google Sheets...';
        render();

        try {
          const info = await Midlex.sheets.ping(draft);
          draft.spreadsheetName = info.spreadsheetName || 'Midlex Google Sheet';
          draft.spreadsheetUrl = info.spreadsheetUrl || '';
          draft.lastSyncedAt = new Date().toISOString();
          callbacks.onSaveConfig(draft);
          statusType = 'ok';
          statusMessage = `Connected to "${draft.spreadsheetName}" (${info.totalRecords || 0} intern records currently in Cohort_Database).`;
        } catch (err) {
          statusType = 'error';
          statusMessage = err.message || 'Connection failed.';
        } finally {
          busy = false;
          render();
        }
      });

      const pullBtn = modalRoot.querySelector('#sheets-pull-btn');
      if (pullBtn) {
        pullBtn.addEventListener('click', async () => {
          readInputs();
          busy = true;
          statusType = 'info';
          statusMessage = 'Pulling intern records from Google Sheets...';
          render();
          try {
            const count = await callbacks.onPullFromSheets(draft);
            draft.lastSyncedAt = new Date().toISOString();
            statusType = 'ok';
            statusMessage = `Loaded ${count} intern record${count === 1 ? '' : 's'} from Google Sheets.`;
          } catch (err) {
            statusType = 'error';
            statusMessage = err.message || 'Pull failed.';
          } finally {
            busy = false;
            render();
          }
        });
      }

      const pushBtn = modalRoot.querySelector('#sheets-push-btn');
      if (pushBtn) {
        pushBtn.addEventListener('click', async () => {
          readInputs();
          busy = true;
          statusType = 'info';
          statusMessage = 'Pushing local assessments & creating individual Google Sheet tabs...';
          render();
          try {
            const result = await callbacks.onPushAllToSheets(draft);
            draft.spreadsheetName = result.spreadsheetName || draft.spreadsheetName;
            draft.spreadsheetUrl = result.spreadsheetUrl || draft.spreadsheetUrl;
            draft.lastSyncedAt = new Date().toISOString();
            statusType = 'ok';
            statusMessage = `Synced ${result.syncedCount} intern assessment${result.syncedCount === 1 ? '' : 's'} to Google Sheets${
              draft.createIndividualTabs ? ' (with individual report card tabs)' : ''
            }.`;
          } catch (err) {
            statusType = 'error';
            statusMessage = err.message || 'Push failed.';
          } finally {
            busy = false;
            render();
          }
        });
      }

      const disconnectBtn = modalRoot.querySelector('#sheets-disconnect-btn');
      if (disconnectBtn) {
        disconnectBtn.addEventListener('click', () => {
          draft.scriptUrl = '';
          draft.secretToken = '';
          draft.spreadsheetName = '';
          draft.spreadsheetUrl = '';
          draft.lastSyncedAt = '';
          callbacks.onSaveConfig(draft);
          statusType = 'info';
          statusMessage = 'Disconnected from Google Sheets. Your local browser records remain intact.';
          render();
        });
      }

      modalRoot.querySelector('#sheets-copy-code').addEventListener('click', async () => {
        const src = await loadAppsScriptSource();
        if (!src) {
          statusType = 'error';
          statusMessage = 'Could not read Code.gs automatically (file:// mode). Open google-apps-script/Code.gs directly or click Download Code.gs.';
          render();
          return;
        }
        scriptText = src;
        try {
          await navigator.clipboard.writeText(src);
          statusType = 'ok';
          statusMessage = 'Copied google-apps-script/Code.gs to clipboard! Paste it into Extensions -> Apps Script in your Google Sheet.';
        } catch {
          showCode = true;
          statusType = 'info';
          statusMessage = 'Clipboard permission blocked — script shown below so you can select and copy it.';
        }
        render();
      });

      modalRoot.querySelector('#sheets-toggle-code').addEventListener('click', async () => {
        showCode = !showCode;
        if (showCode && !scriptText) {
          scriptText = (await loadAppsScriptSource()) || '';
        }
        render();
      });
    };

    render();
  }

  Midlex.sheetsModal = {
    openSheetsModal,
  };
})(window);
