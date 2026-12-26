import {
  installPasswordRecoveryRequest,
  isPasswordResetLocation,
  renderPasswordReset,
} from './password-recovery.js';
import {
  isEmailVerificationLocation,
  renderEmailVerification,
} from './email-verification.js';

const root = document.querySelector('#app');

function setThemeColor(value) {
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', value);
}

async function renderUser(initial = {}) {
  const { renderUser: renderUserApp } = await import('./app.js');
  setThemeColor('#2F3338');
  root.innerHTML = '<main id="user-content" data-user-runtime></main>';
  await renderUserApp(document.querySelector('#user-content'), initial);
}

function installRecordRuntimeLoader() {
  let runtimePromise = null;

  const removeLoaders = () => {
    window.removeEventListener('cova:user-record-open-contacts', loadAndReplay);
    window.removeEventListener('cova:user-record-start', loadAndReplay);
  };

  const loadRuntime = () => {
    if (!runtimePromise) {
      runtimePromise = import('./record-create.js')
        .then((module) => {
          removeLoaders();
          return module;
        })
        .catch((error) => {
          runtimePromise = null;
          throw error;
        });
    }
    return runtimePromise;
  };

  const loadAndReplay = async (event) => {
    const type = String(event?.type || '');
    if (!type) return;
    const detail = event?.detail && typeof event.detail === 'object' ? event.detail : undefined;
    try {
      await loadRuntime();
      window.dispatchEvent(new CustomEvent(type, { detail }));
    } catch {
      // Следующий пользовательский клик повторит загрузку runtime.
    }
  };

  window.addEventListener('cova:user-record-open-contacts', loadAndReplay);
  window.addEventListener('cova:user-record-start', loadAndReplay);

  // No Record modules compete with login, legal checks or first Journal paint.
  // Warm only after the authenticated workspace is visible; clicks still load
  // the same single runtime immediately if it is not warm yet.
  const warmIfReady = () => {
    if (!document.querySelector('[data-user-runtime] [data-v2-app]')) return false;
    const warm = () => void loadRuntime().catch(() => {});
    if (typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(warm, { timeout: 3000 });
    } else {
      window.setTimeout(warm, 800);
    }
    return true;
  };
  if (!warmIfReady()) {
    const observer = new MutationObserver(() => {
      if (warmIfReady()) observer.disconnect();
    });
    observer.observe(document.querySelector('#app') || document.body, {
      childList: true, subtree: true,
    });
    window.addEventListener('pagehide', () => observer.disconnect(), { once: true });
  }
}

function installRecordRefreshTriggers() {
  let lastRefreshAt = 0;

  const refreshRecords = () => {
    const userRoot = document.querySelector('#user-content[data-user-runtime]');
    const state = userRoot?.userRelationshipState;
    if (!userRoot || !state?.account) return Promise.resolve();
    if (Date.now() - lastRefreshAt < 1000) return;
    lastRefreshAt = Date.now();
    state.refreshRecords?.();
  };

  navigator.serviceWorker?.addEventListener('message', (event) => {
    if (event?.data?.type === 'va-tools:push-unread') void refreshRecords();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void refreshRecords();
  });
  window.addEventListener('focus', () => void refreshRecords());
}

setThemeColor('#2F3338');

if (isPasswordResetLocation()) {
  root.innerHTML = '<main id="user-content" data-user-runtime></main>';
  renderPasswordReset(document.querySelector('#user-content'));
} else if (isEmailVerificationLocation()) {
  root.innerHTML = '<main id="user-content" data-user-runtime></main>';
  await renderEmailVerification(document.querySelector('#user-content'));
} else {
  installPasswordRecoveryRequest();
  installRecordRuntimeLoader();
  installRecordRefreshTriggers();
  const params=new URLSearchParams(location.search);
  const chatTenantId=params.get('chat')?.trim();
  await renderUser(params.get('support')==='1'?{tab:'chat',support:true}:chatTenantId?{tab:'chat',tenantId:chatTenantId}:{});
}
