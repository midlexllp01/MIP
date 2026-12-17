(function (global) {
  'use strict';

  const Midlex = (global.MidlexApp = global.MidlexApp || {});

  function openBrandingModal(currentBranding, onSave, onToast) {
    const { DEFAULT_BRANDING, escapeHtml } = Midlex.data;
    const modalRoot = document.getElementById('modal-root');
    if (!modalRoot) return;

    const draft = Object.assign({}, currentBranding);

    const render = () => {
      modalRoot.innerHTML = `
        <div class="modal-backdrop" id="branding-backdrop">
          <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="branding-modal-title">
            <div class="modal-card__head">
              <h3 id="branding-modal-title">Midlex Logo & Report Card Branding</h3>
              <button type="button" class="btn btn--ghost btn--icon" id="branding-close-btn" aria-label="Close">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
              </button>
            </div>

            <div class="modal-card__body">
              <div>
                <label class="field-label">Official Midlex Logo</label>
                <div class="logo-dropzone">
                  <div>
                    ${Midlex.reportView.renderLogoHtml(draft, 'document', draft.printTheme === 'monochrome')}
                  </div>
                  <div style="display:flex;gap:8px;flex-wrap:wrap;">
                    <input type="file" id="branding-logo-input" accept="image/png,image/jpeg,image/webp,image/svg+xml" hidden />
                    <button type="button" class="btn btn--primary btn--sm" id="branding-upload-btn">
                      ${draft.logoMode === 'custom' ? 'Replace Custom Logo' : 'Upload Custom Logo'}
                    </button>
                    ${
                      draft.logoMode !== 'official'
                        ? `<button type="button" class="btn btn--outline btn--sm" id="branding-use-official">Use Official Midlex Logo</button>`
                        : ''
                    }
                  </div>
                </div>
                <p style="font-size:11.5px;color:#5f7066;margin-top:6px;">
                  The official Midlex (Litigation | Mediation | Consultation) logo is loaded by default. You can also upload an alternate PNG, SVG, or JPG anytime.
                </p>
              </div>

              <div class="form-grid">
                <div>
                  <label class="field-label">Organization Name</label>
                  <input type="text" class="field-input" id="brand-org" value="${escapeHtml(draft.organizationName)}" />
                </div>
                <div>
                  <label class="field-label">Cohort Label</label>
                  <input type="text" class="field-input" id="brand-cohort" value="${escapeHtml(draft.cohortLabel)}" />
                </div>
                <div class="form-field--full">
                  <label class="field-label">Report Card Title</label>
                  <textarea rows="2" class="field-textarea" style="min-height:56px;" id="brand-title">${escapeHtml(draft.programmeTitle)}</textarea>
                </div>
                <div class="form-field--full">
                  <label class="field-label">Tagline</label>
                  <input type="text" class="field-input" id="brand-tagline" value="${escapeHtml(draft.tagline)}" />
                </div>
              </div>

              <div>
                <label class="field-label">Report Card Print & PDF Theme</label>
                <div class="theme-toggle-grid">
                  <button type="button" class="theme-choice ${draft.printTheme !== 'monochrome' ? 'active' : ''}" data-print-theme="corporate">
                    <div class="theme-choice__swatches">
                      <span style="background:#0B4F24;"></span>
                      <span style="background:#C99B32;"></span>
                      <span style="background:#EEF7F1;"></span>
                    </div>
                    <div style="font-size:13px;font-weight:700;color:#0B4F24;">Midlex Forest Green & Gold</div>
                    <div style="font-size:11.5px;color:#5f7066;margin-top:2px;">Official firm letterhead colors</div>
                  </button>
                  <button type="button" class="theme-choice ${draft.printTheme === 'monochrome' ? 'active' : ''}" data-print-theme="monochrome">
                    <div class="theme-choice__swatches">
                      <span style="background:#111827;"></span>
                      <span style="background:#4B5563;"></span>
                      <span style="background:#CBD5E1;"></span>
                    </div>
                    <div style="font-size:13px;font-weight:700;color:#111827;">Official Monochrome</div>
                    <div style="font-size:11.5px;color:#5f7066;margin-top:2px;">Crisp B&amp;W laser printing</div>
                  </button>
                </div>
              </div>
            </div>

            <div class="modal-card__foot">
              <button type="button" class="btn btn--ghost btn--sm" id="branding-reset-defaults" style="margin-right:auto;">
                Reset Defaults
              </button>
              <button type="button" class="btn btn--outline" id="branding-cancel-btn">Cancel</button>
              <button type="button" class="btn btn--accent" id="branding-save-btn">Save Branding</button>
            </div>
          </div>
        </div>
      `;

      const close = () => {
        modalRoot.innerHTML = '';
      };

      modalRoot.querySelector('#branding-close-btn').addEventListener('click', close);
      modalRoot.querySelector('#branding-cancel-btn').addEventListener('click', close);
      modalRoot.querySelector('#branding-backdrop').addEventListener('click', (e) => {
        if (e.target.id === 'branding-backdrop') close();
      });

      const syncTextFields = () => {
        draft.organizationName = modalRoot.querySelector('#brand-org').value.trim() || 'MIDLEX';
        draft.cohortLabel = modalRoot.querySelector('#brand-cohort').value.trim() || DEFAULT_BRANDING.cohortLabel;
        draft.programmeTitle = modalRoot.querySelector('#brand-title').value.trim() || DEFAULT_BRANDING.programmeTitle;
        draft.tagline = modalRoot.querySelector('#brand-tagline').value.trim() || DEFAULT_BRANDING.tagline;
      };

      const logoInput = modalRoot.querySelector('#branding-logo-input');
      modalRoot.querySelector('#branding-upload-btn').addEventListener('click', () => {
        syncTextFields();
        logoInput.click();
      });

      logoInput.addEventListener('change', async () => {
        const file = logoInput.files && logoInput.files[0];
        if (!file) return;
        try {
          draft.logoDataUrl = await Midlex.storage.processImageFile(file, 520, 180);
          draft.logoMode = 'custom';
          render();
        } catch (err) {
          onToast(err.message || 'Could not process logo image.');
        }
      });

      const useOfficialBtn = modalRoot.querySelector('#branding-use-official');
      if (useOfficialBtn) {
        useOfficialBtn.addEventListener('click', () => {
          syncTextFields();
          draft.logoMode = 'official';
          draft.logoDataUrl = null;
          render();
        });
      }

      modalRoot.querySelectorAll('[data-print-theme]').forEach((btn) => {
        btn.addEventListener('click', () => {
          syncTextFields();
          draft.printTheme = btn.getAttribute('data-print-theme');
          render();
        });
      });

      modalRoot.querySelector('#branding-reset-defaults').addEventListener('click', () => {
        Object.assign(draft, DEFAULT_BRANDING);
        render();
      });

      modalRoot.querySelector('#branding-save-btn').addEventListener('click', () => {
        syncTextFields();
        onSave(draft);
        close();
      });
    };

    render();
  }

  Midlex.brandingModal = {
    openBrandingModal,
  };
})(window);
