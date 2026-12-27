import fs from 'node:fs';
import { resolveApiBase, resolveRuntimeEnvironment } from '../../core/environment.js';
import path from 'node:path';
import { ROOT, assert, read, textFiles, finish } from './guard-lib.mjs';

const markers = read('scripts/ci/retired-markers.txt')
  .split(/\r?\n/)
  .map((line) => line.trim())
  .filter((line) => line && !line.startsWith('#'));

for (const file of textFiles()) {
  const source = read(file);
  for (const marker of markers) {
    assert(!source.includes(marker), `Retired marker returned: ${marker} in ${file}`);
  }
}

const environment = read('core/environment.js');
assert(environment.includes("export const USER_ORIGIN = 'https://user.va-tools.ru';"), 'User production origin changed');
assert(environment.includes('export const AMVERA_PREVIEW_API_BASE = PRODUCTION_API_BASE;'), 'User preview must use the Core CORS-authorized direct API, not read-only /api');
assert(environment.includes("if (amveraHost(host)) return AMVERA_PREVIEW_API_BASE;"), 'Amvera preview must stay on preview API bridge');

for(const suffix of ['tech','dev']){
  const hostname='user-volokovykh.msk1.amvera.'+suffix;
  assert(resolveApiBase({hostname}) === 'https://api.va-tools.ru', 'User preview must call Core directly');
  assert(resolveRuntimeEnvironment({hostname}) === 'staging', 'User preview must remain staging');
}
assert(resolveApiBase({ hostname: 'user.va-tools.ru' }) === 'https://api.va-tools.ru', 'Existing User production API must remain unchanged');

const manifest = JSON.parse(read('manifest.webmanifest'));
assert(manifest.start_url === '/', 'Installed User app must open root /');
assert(manifest.scope === '/', 'Installed User app scope must remain /');
assert(read('index.html').includes('<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">'), 'iPhone must receive the approved PNG home-screen icon');
assert(manifest.icons.some(icon => icon.src === '/apple-touch-icon.png' && icon.sizes === '180x180' && icon.type === 'image/png'), 'User manifest PNG icon missing');
const appleIcon = fs.readFileSync(path.join(ROOT, 'apple-touch-icon.png'));
assert(appleIcon.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])), 'Apple touch icon is not a PNG');
assert(appleIcon.readUInt32BE(16) === 180 && appleIcon.readUInt32BE(20) === 180, 'Apple touch icon must be 180 x 180');


const nginx = read('nginx.conf');
assert(nginx.includes('server_name user.va-tools.ru _;'), 'Production User host missing');
assert(nginx.includes('server_name ~^.+\\.amvera\\.(tech|dev)$;'), 'Amvera staging preview host missing');
assert(nginx.includes("if ($request_method !~ ^(GET|HEAD)$) { return 405; }"), 'The obsolete local preview API bridge must remain read-only');
assert(nginx.includes('proxy_pass https://api.va-tools.ru/;'), 'Legacy preview fallback bridge must not point to a different API');
assert(nginx.includes('location = /api/account/login'), 'Preview login exception missing');
assert(nginx.includes('raw.githubusercontent.com/co-va/user/staging'), 'Preview must serve User staging');

const bridges = [
  'core/note/account-owner.js',
  'core/record/platform-api.js',
  'core/calendar-sync/account.js',
  'core/event/account-owner.js',
  'core/account/email.js',
  'core/account/password-reset.js',
  'core/notifications/account-push-api.js',
  'core/notifications/service-unseen.js',
];
for (const file of bridges) {
  const source = read(file);
  assert(!source.includes('fetch('), `${file} must not own a parallel network bridge`);
}

assert(!fs.existsSync(path.join(ROOT, '__noop__')), 'Temporary noop file must not exist');

await import('./guard-ui-graph.mjs');
await import('./guard-css-owners.mjs');
const appPerformance = read('user/app.js');
const mainPerformance = read('user/main.js');
const accountPerformance = read('core/account/index.js');
assert(appPerformance.includes('const pending = getGlobalAccountRecords().then') && appPerformance.includes('onRecords: () => loadAccountRecords(root, state)'), 'History and Journal must request records without blocking the H shell');
assert(!appPerformance.includes('const records = await getGlobalAccountRecords().catch'), 'Journal must not await records before first interaction');
assert(mainPerformance.includes('const warmIfReady = () =>'), 'Record runtime must load after workspace is ready');
assert(!mainPerformance.includes('void loadRuntime().catch(() => {});\n}'), 'Record runtime cannot eagerly block bootstrap');
assert(accountPerformance.includes('accountRecordsInFlight === current'), 'Concurrent account record fetch must share one request');
const workplaceHistorySource = accountPerformance.slice(accountPerformance.indexOf('export async function getGlobalContactWorkplaceHistory'), accountPerformance.indexOf('export async function getGlobalContactRecord('));
assert(workplaceHistorySource.includes('const records = getGlobalAccountRecords().then') && workplaceHistorySource.includes('onScopedHistory?.') && !workplaceHistorySource.includes('Promise.resolve({ rows: knownAccountRecords })'), 'Workplace must refresh authorized records, deduplicate concurrent reads and render verified scoped history without waiting');
assert(read('core/record/platform-api.js').includes('recordContactsPending === pending'), 'Record target reads must deduplicate concurrent calls');


finish('Repository');
