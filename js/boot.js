(function (global) {
  'use strict';

  function boot() {
    const Midlex = global.MidlexApp || {};
    const host = (window.location.hostname || '').toLowerCase();
    const pathname = (window.location.pathname || '/').toLowerCase();
    const params = new URLSearchParams(window.location.search);

    const isAdminHost = host === 'admin.mip.midlex.xyz';
    const isAdminRoute = pathname === '/admin' || pathname === '/admin/' || params.get('portal') === 'admin';

    if (isAdminHost || isAdminRoute) {
      document.title = 'Midlex Admin Portal — Supervisor & Coordinator Assessment Hub';
      if (Midlex.adminApp && typeof Midlex.adminApp.init === 'function') {
        Midlex.adminApp.init();
      }
      return;
    }

    document.title = 'Midlex Internship Programme — Learn. Grow. Impact. | Intern Portal';
    if (Midlex.internPortal && typeof Midlex.internPortal.init === 'function') {
      Midlex.internPortal.init();
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})(window);
