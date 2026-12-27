export const PRODUCTION_API_BASE = 'https://api.va-tools.ru';
export const ADMIN_APP_ORIGIN = 'https://admin.va-tools.ru';
export const APP_ORIGIN = 'https://app.va-tools.ru';
export const USER_ORIGIN = 'https://user.va-tools.ru';
export const PLATFORM_APP_ORIGIN = APP_ORIGIN;
export const ACCOUNT_APP_ORIGIN = USER_ORIGIN;
export const LOCAL_STAGING_API_BASE = 'http://localhost:3000';
export const CODESPACES_STAGING_API_BASE = '/api';
// Use the Core API's existing explicit CORS allowance for the User preview.
// The local /api bridge on the preview host is intentionally read-only.
export const AMVERA_PREVIEW_API_BASE = PRODUCTION_API_BASE;

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1']);
const PRODUCTION_HOSTS = new Set([
  new URL(ADMIN_APP_ORIGIN).hostname,
  new URL(APP_ORIGIN).hostname,
  new URL(USER_ORIGIN).hostname,
  new URL(PRODUCTION_API_BASE).hostname,
]);
const CODESPACES_SUFFIX = '.app.github.dev';
const AMVERA_SUFFIXES = ['.amvera.tech','.amvera.dev'];
const amveraHost=host=>AMVERA_SUFFIXES.some(suffix=>host.endsWith(suffix));

function normalizedBase(value) {
  return String(value || '').trim().replace(/\/$/, '');
}

export function resolveApiBase({ hostname = '', override = '' } = {}) {
  const explicit = normalizedBase(override);
  if (explicit) return explicit;

  const host = String(hostname || '').trim().toLowerCase();
  if (LOCAL_HOSTS.has(host)) return LOCAL_STAGING_API_BASE;
  if (host.endsWith(CODESPACES_SUFFIX)) return CODESPACES_STAGING_API_BASE;
  if (amveraHost(host)) return AMVERA_PREVIEW_API_BASE;
  if (PRODUCTION_HOSTS.has(host)) return PRODUCTION_API_BASE;

  return '';
}

export function resolveRuntimeEnvironment({ hostname = '', override = '' } = {}) {
  const host = String(hostname || '').trim().toLowerCase();
  if (amveraHost(host)) return 'staging';
  const base = resolveApiBase({ hostname: host, override });
  return base === PRODUCTION_API_BASE ? 'production' : 'staging';
}

const runtimeHostname = typeof globalThis.location?.hostname === 'string' ? globalThis.location.hostname : '';
const runtimeOverride = typeof globalThis.__USER_API_BASE__ === 'string' ? globalThis.__USER_API_BASE__ : '';

export const API_BASE = resolveApiBase({ hostname: runtimeHostname, override: runtimeOverride });
export const RUNTIME_ENVIRONMENT = resolveRuntimeEnvironment({ hostname: runtimeHostname, override: runtimeOverride });
