import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { chromium } from 'playwright';

// Real User module graph, but an intentionally blocked /account/records reply.
// Overview starts loading bookings without blocking the H menu; navigation must not remount
// the whole shell after the response. No live customer data is involved.
const baseDir = process.cwd();
const index = await readFile(resolve(baseDir, 'index.html'), 'utf8');
assert.ok(!index.includes('apple-mobile-web-app-status-bar-style'), 'User must not request the translucent iPhone status bar');
const styles = [...index.matchAll(/<link\s+rel="stylesheet"\s+href="[^"]+"[^>]*>/g)].map(([link]) => link).join('');
let releaseHistory;
let recordsRequested = 0;
let preliminaryItems = [];
let preliminaryRequests = 0;
const directoryQueries = [];
let bookedFixture = null;
let bookingWrites = 0;
let releaseBooking;
const pendingBooking = new Promise(resolve => { releaseBooking = resolve; });
const participantWrites = [];
const participantRecords = [];
let linkedScopedOverride = null;
let linkedRecordId = '';
let paTitle = 'Личный счёт H';
let depositTitle = 'Вторая программа H';
let depositVisible = true;
let depositBalance = 75000;
let depositHistory = [];
let multipleBookingWorkplaces = false;
const contactDelivery = { push:true, email:true };
const channelWrites = [];
let platformPushSubscribed = true;
let secondContactCards = true;
const localProfessional = { tenantId: 'own-pro', profile: { name: 'Свой специалист', profession: 'Парикмахер', phone: '+79951112233' }, connected: true };
const secondProfessional = { tenantId: 'second-pro', profile: { name: 'Другой специалист', profession: 'Барбер', phone: '+79951112244' }, connected: true };
const directoryProfessional = { tenantId: 'directory-pro', profile: { name: 'Новый специалист', phone: '+79101112233' }, connected: false };
let consentWrites = 0;
let consentReads = 0;
let platformChecks = 0;
let accepted = false;
const hiddenRecords = [];
let eventDeleted = false;
function consentState() {
  return { pdnActive: accepted, consents: [{ documentId: 'pdn-consent', title: 'Согласие на обработку данных', documentVersion: 1, accepted }] };
}
const pendingHistory = new Promise((resolve) => { releaseHistory = resolve; });
const send = (res, data) => {
  res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
};
const journalTestToday = new Date();
journalTestToday.setHours(10, 17, 0, 0);
const tomorrowJournalDate = (() => {
  const date = new Date(journalTestToday);
  date.setDate(date.getDate() + 1);
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((part) => String(part).padStart(2, '0')).join('-');
})();
const server = createServer(async (req, res) => {
  const path = new URL(req.url, 'http://127.0.0.1').pathname;
  if (path === '/__performance__') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`<!doctype html><html><head><base href="/"><meta name="viewport" content="width=device-width,initial-scale=1">${styles}</head><body><div id="app" class="app-shell"><main id="user-content" class="app-content"></main></div></body></html>`);
    return;
  }
  if (path === '/account/me') return send(res, { id: 'perf-account', name: 'Тест', surname: 'Скорость', email: 'fixture@example.com', phone: '+79951112222' });
  if (path === '/account/email-verification/status') return send(res, { verified: true, email: 'fixture@example.com' });
  if (path === '/account/platform-state') {
    platformChecks++;
    return send(res, {accepted:true,document:{key:'account-terms',title:'Условия',version:1,content:'Тестовые условия'},acceptedVersion:1});
  }
  if (path === '/account/push/config') return send(res, { enabled: true, publicKey: 'fixture-key' });
  if (path === '/account/push/subscription' && req.method === 'GET') return send(res, { subscribed: platformPushSubscribed, enabled:true });
  if (path === '/account/preliminary-bookings') {
    preliminaryRequests++;
    assert.equal(req.headers.authorization, 'Bearer perf-only-token');
    return send(res, { items: preliminaryItems });
  }
  if (path === '/account/records') {
    recordsRequested++;
    await pendingHistory;
    return send(res, [{ tenantId: 'perf-tenant', id: 'perf-record', date: '2026-11-11', from: '11:00', to: '12:00',
      workplaceName: 'Тестовое место', professionalName: 'Анна Орлова', completed: true,
      procedures: [{ name: 'Тест' }], payment: { state: 'due' } },
      { tenantId: 'perf-tenant', id: 'perf-paid', date: '2026-11-10', from: '10:00', to: '11:00', completed: true,
        createdBy: { role: 'professional', displayName: 'Анна Орлова' }, payment: { state: 'paid' } },
      { tenantId: 'perf-tenant', id: 'perf-debt', date: '2026-11-09', from: '10:00', to: '11:00', completed: true, payment: { state: 'debt', due: 2000 } },
      ...(bookedFixture ? [bookedFixture] : []), ...participantRecords,
    ]);
  }
  if (path === '/account/contacts/perf-tenant/records/perf-record') return send(res, {
    id: 'perf-record', date: '2026-11-11', from: '11:00', to: '12:00',
    createdAt: '2026-11-03T17:00:00Z', createdBy: { type: 'account', accountId: 'perf-account' }, completed: true, attendance: 'arrived',
    finance: { planTotal: 6000 }, payment: { state: 'partial', paid: 1000, due: 5000 },
    procedures: [
      { name: 'Стрижка-Мужская' },
      { name: 'Длинное название услуги, которое не может поместиться целиком даже без переноса', price: 6000 },
      { name: 'Укладка' },
    ],
  });
  if (path === '/account/contacts') return send(res, accepted
    ? [localProfessional, secondProfessional, { ...directoryProfessional, connected: true }] : [localProfessional, secondProfessional]);
  if (linkedRecordId && path === '/account/contacts/own-pro/records/' + linkedRecordId) {
    if (bookedFixture?.id === linkedRecordId && bookedFixture.completed) return send(res, bookedFixture);
    res.writeHead(404, { 'Content-Type':'application/json' }); return res.end(JSON.stringify({message:'Запись не найдена'}));
  }
  if (path === '/account/contacts/own-pro/workplaces/space/history') return send(res, linkedScopedOverride ?? (bookedFixture?.workplaceId === 'space' && bookedFixture.completed ? [bookedFixture] : []));
  if (path === '/account/contacts/own-pro/deposits/deposit-h') return send(res,{depositId:'deposit-h',status:'active',terms:{},fundedAmount:75000,balance:depositBalance,history:depositHistory});
  if (path === '/account/contacts/own-pro') {
    const card = (title) => ({ appearance: { lines: [{ field: 'title' }] }, fields: [{ value: 'title', text: title }] });
    return send(res, { ...localProfessional,
      workplaces: [
        { key:'space', name:'Пространство H', card:card('Пространство H') },
        ...(secondContactCards ? [{ key:'space-two', name:'Второе пространство H', card:card('Второе пространство H') }] : []),
      ],
      programs: [
        { type:'personal-account', card:card(paTitle) },
        { type:'deposit', depositId:'space-deposit', title:'Программа пространства', workplaceKey:'space', card:card('Программа пространства') },
        ...(secondContactCards && depositVisible ? [{ type:'deposit', depositId:'deposit-h', title:depositTitle, card:card(depositTitle) }] : []),
      ],
    });
  }
  if (path === '/account/contacts/own-pro/notification-channels') return send(res, contactDelivery);
  if (path.startsWith('/account/contacts/own-pro/notification-channels/') && req.method === 'PUT') {
    const channel = path.split('/').at(-1);
    let body = '';
    for await (const chunk of req) body += chunk;
    const { enabled } = JSON.parse(body);
    channelWrites.push({ channel, enabled });
    contactDelivery[channel.toLowerCase()] = enabled;
    return send(res, { enabled });
  }
  if (path === '/account/contacts/own-pro/consents') return send(res, { pdnActive: true, consents: [
    { documentId: 'messages-consent', title: 'Согласие на уведомления', documentVersion: 1, accepted: true, documentText:'Текст согласия на уведомления от специалиста.' },
    { documentId: 'pdn-consent', title: 'Согласие на обработку данных', documentVersion: 1, accepted: true },
  ] });
  if (path === '/account/contacts/search') {
    const phone = new URL(req.url, 'http://127.0.0.1').searchParams.get('phone');
    directoryQueries.push(phone);
    return send(res, phone === '+79101112233' ? [directoryProfessional] : []);
  }
  if (path === '/account/contacts/own-pro/record-quote' && req.method === 'POST') {
    let body = ''; for await (const chunk of req) body += chunk;
    assert.deepEqual(JSON.parse(body), { workplaceKey: 'studio', date: tomorrowJournalDate, procedureIds: ['cut'] });
    return send(res, { planTotal: 5600, discountTotal: 1400 });
  }
  if (path === '/account/contacts/own-pro/records' && req.method === 'POST') {
    let body = ''; for await (const chunk of req) body += chunk;
    const input = JSON.parse(body);
    bookingWrites++;
    await pendingBooking;
    bookedFixture = { tenantId: 'own-pro', id: 'fixture-booked-in-journal', workplaceId: input.workplaceKey,
      date: input.date, from: input.from, to: '10:00',
      finance: { planTotal: 5600, discountTotal: 1400, serviceTotal: 7000 },
      procedures: [{ name: 'Стрижка', duration: 60, cost: 7000 }] };
    return send(res, { ...bookedFixture, recordId: bookedFixture.id, recordIds:[bookedFixture.id] });
  }
  if (path === '/account/professionals/own-pro/records' && req.method === 'POST') {
    let body = ''; for await (const chunk of req) body += chunk;
    const input=JSON.parse(body);
    participantWrites.push(input);
    const recordIds=input.participants.map((_, i) => 'fixture-participant-' + participantWrites.length + '-' + i);
    let minutes=Number(String(input.from||'09:00').slice(0,2))*60+Number(String(input.from||'09:00').slice(3,5));
    const time=value=>String(Math.floor(value/60)).padStart(2,'0')+':'+String(value%60).padStart(2,'0');
    input.participants.forEach((participant,index)=>{
      const procedures=participant.procedureIds.map(id=>({name:id==='style'?'Укладка':'Стрижка-Женская',duration:id==='style'?30:60,cost:id==='style'?1500:7000}));
      const from=time(minutes);minutes+=procedures.reduce((sum,item)=>sum+item.duration,0);
      participantRecords.push({tenantId:'own-pro',id:recordIds[index],workplaceId:input.workplaceKey,date:input.date,from,to:time(minutes),createdBy:{type:'account',accountId:'perf-account'},person:{name:participant.name},procedures});
    });
    return send(res, {recordId:recordIds[0],recordIds});
  }
  if (path === '/account/contacts/own-pro/record-context') return send(res, {
    workplaces: [{ key: 'studio', name: 'Бьюти тория' }, ...(multipleBookingWorkplaces ? [{ key: 'other-studio', name: 'Фея' }] : [])],
    procedures: [{ id: 'cut', name: 'Стрижка-Женская', duration: 60, workplaces: [{ workplaceId: 'studio', price: { minimum: 7000, variable: true } }] },
      ...(multipleBookingWorkplaces ? [{ id: 'style', name: 'Укладка', duration: 30, workplaces: [{ workplaceId: 'studio', price: { minimum: 1500, variable: true } }] }] : [])],
    days: [{ workplaceId: 'studio', date: tomorrowJournalDate, from: '09:00', to: '18:00' }],
  });
  if (path === '/account/record-targets') return send(res, [
    { tenantId: 'own-pro', context: { profile: localProfessional.profile } },
    ...(accepted ? [{ tenantId: 'directory-pro', context: { profile: directoryProfessional.profile } }] : []),
  ]);
  if (path === '/account/contacts/directory-pro/consents') {
    if (req.method === 'POST') {
      consentWrites++;
      let body='';for await(const chunk of req)body+=chunk;
      const data=JSON.parse(body);
      if(data.consents?.some(fact=>fact.documentId==='pdn-consent'&&fact.documentVersion===1&&fact.accepted===true))accepted=true;
    }else consentReads++;
    return send(res, consentState());
  }
  if (path === '/account/journal-hidden-records') {
    if (req.method === 'POST') {
      let body = '';
      for await (const chunk of req) body += chunk;
      const hidden=JSON.parse(body);
      hiddenRecords.push(hidden);
      return send(res,{hidden:true,...hidden});
    }
    return send(res, { items: hiddenRecords });
  }
  if (path === '/account/events/perf-event' && req.method === 'DELETE') {
    eventDeleted = true;
    return send(res, {ok:true});
  }
  if (path === '/account/events') return send(res, eventDeleted ? [] : [
    { id: 'perf-event', date: '2026-10-27', from: '09:30', to: '10:00', title: 'Консультация', color: '#FFFF00' },
  ]);
  if (path === '/account/notes') return send(res, [
    { id: 'tomorrow-journal-note', date: tomorrowJournalDate, createdAt: journalTestToday.toISOString(), title: 'План на завтра' },
    { id: 'today-journal-note', createdAt: journalTestToday.toISOString(), title: 'План на сегодня' },
    { id: 'perf-note', date: '2026-10-26', title: 'Заметка с датой', text: 'Текст заметки' },
    ...Array.from({ length: 5 }, (_, i) => ({ id: 'older-note-' + i, date: '2026-10-25', title: 'Ещё заметка ' + i })),
  ]);
  if (path === '/account/deleted-record-history') return send(res, { items: [
    { tenantId: 'perf-tenant', recordId: 'perf-deleted', date: '2026-11-08', from: '10:00', to: '11:00',
      createdAt: '2026-11-01T10:00:00Z', createdBy: { type: 'self' },
      deletedAt: '2026-11-09T12:00:00Z', deletedBy: { type: 'professional', displayName: 'Анна Орлова' }, removedAt: '2026-11-10T12:00:00Z' },
  ] });
  if (path === '/account/service-unseen') return send(res, { items: [] });
  if (path === '/account/service-unseen/seen' && req.method === 'POST') {
    let body = '';
    for await (const chunk of req) body += chunk;
    return send(res,{seen:0,...JSON.parse(body)});
  }
  if (path.startsWith('/account/')) return send(res, []);
  const file = resolve(baseDir, '.' + decodeURIComponent(path));
  if (!file.startsWith(baseDir + sep)) { res.writeHead(403); res.end(); return; }
  try {
    const payload = await readFile(file);
    res.writeHead(200, { 'Content-Type': {
      '.js': 'text/javascript', '.mjs': 'text/javascript',
      '.css': 'text/css', '.svg': 'image/svg+xml',
    }[extname(file)] || 'application/octet-stream' });
    res.end(payload);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const pageUrl = 'http://127.0.0.1:' + server.address().port + '/__performance__';
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
try {
  const page = await browser.newPage({ serviceWorkers: 'block', viewport: { width: 390, height: 844 } });
  await page.addInitScript(() => {
    window.__USER_API_BASE__ = location.origin;
    localStorage.setItem('user.account.token', 'perf-only-token');
  });
  await page.goto(pageUrl, { waitUntil: 'load' });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.evaluate(() => {
    window.__perfRender = import('/user/app.js').then(({ renderUser }) =>
      renderUser(document.querySelector('#user-content')));
  });
  const h = page.locator('[data-user-h-shell]');
  await h.waitFor({ state: 'attached', timeout: 12000 });
  assert.equal(await h.locator('[data-v2-z], [data-v2-card-deck]').count(), 0, 'H menu needs neither Z nor cards');
  assert.equal(await h.locator('[data-user-h-tab="journal"]').count(), 0, 'Personal Journal is opt-in');
  const overview = h.getByRole('navigation', { name: 'Меню' }).getByRole('button', { name: 'Обзор' });
  assert.equal(await overview.count(), 1, 'Overview belongs in bottom navigation when Journal is off');
  assert.equal(await h.locator('.user-h-header').getByRole('button', { name: 'Обзор', exact: true }).count(), 0, 'Overview navigation remains only in the bottom bar');
  assert.equal(await overview.locator('svg rect').count(), 4, 'Overview icon has four squares');
  assert.equal(await h.locator('[data-user-overview-bookings]').count(), 1, 'Overview shows bookings without waiting for its API');
  const overviewActions = h.getByRole('button', { name: 'Действия обзора' });
  assert.equal(await overviewActions.count(), 1);
  assert.equal(await h.locator('.user-h-header').getByRole('button', { name: 'Действия обзора' }).count(), 1,
    'Overview actions live in fixed H, outside the scrolling body');
  assert.equal(await h.locator('.user-h-body').getByRole('button', { name: 'Действия обзора' }).count(), 0);
  await overviewActions.click();
  for (const action of ['Записаться', 'Создать событие', 'Создать заметку']) {
    assert.equal(await h.getByRole('button', { name: action, exact: true }).isVisible(), true);
  }
  await overviewActions.click();
  const overviewIds = await page.evaluate(async () => {
    const { overviewBookings } = await import('/user/account-shell.js');
    const now = new Date('2026-12-19T15:00:00').getTime();
    const make = (id, from, to, extra = {}) => ({ id, date: '2026-12-19', from, to, ...extra });
    return overviewBookings([
      make('upcoming', '16:00', '17:00'), make('ongoing', '14:00', '16:00'),
      make('ended', '14:00', '15:00'), make('cancelled', '17:00', '18:00', { status: 'cancelled' }),
    ], now).map(({ record }) => record.id);
  });
  assert.deepEqual(overviewIds, ['ongoing', 'upcoming']);
  for (const width of [320, 390, 1280]) {
    const height = width === 1280 ? 900 : 844;
    await page.setViewportSize({ width, height });
    const profile = await h.locator('.user-h-header [data-user-h-d]').boundingBox();
    const actions = await overviewActions.boundingBox();
    assert.ok(profile && actions && Math.abs(profile.y - actions.y) <= 1
      && actions.x - (profile.x + profile.width) >= 8 && actions.x + actions.width <= width
      && actions.width === 36 && actions.height === 36,
      'Overview actions sit to the right of Profile in the same row at ' + width + 'px');
    assert.ok(await h.locator('.user-overview-content').evaluate((node) =>
      parseFloat(getComputedStyle(node).paddingBlockStart) >= 8),
      'Overview content keeps breathing room under the header');
    const nav = h.getByRole('navigation', { name: 'Меню' });
    const menuButton = nav.getByRole('button', { name: 'Настройки' });
    if (width === 390) await page.evaluate(() => {
      // Reproduce an earlier cached iOS viewport without changing the visible viewport.
      document.documentElement.style.setProperty('--app-stable-vh', '785px');
    });
    const navbar = await nav.boundingBox();
    assert.ok(navbar.y > height * 0.8 && Math.abs(navbar.y + navbar.height - height) < 1,
      'User navigation should stay at the bottom of the visible screen: ' + JSON.stringify({ width, navbar }));
    await menuButton.click();
    const dropdown = await nav.locator('[data-user-h-dropdown]').boundingBox();
    assert.ok(dropdown && dropdown.y + dropdown.height < navbar.y + 7 && dropdown.x >= 0
      && dropdown.x + dropdown.width <= width + 1, 'Bottom settings menu opens fully upward: ' + JSON.stringify(dropdown));
    await menuButton.click();
    if (width === 390) await page.evaluate(() => document.documentElement.style.removeProperty('--app-stable-vh'));
  }
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(await h.getByRole('navigation', { name: 'Меню' }).getByRole('button', { name: 'Профиль' }).count(), 0, 'Profile is not a bottom menu item');
  const profileD = h.locator('.user-h-header [data-user-h-d]');
  await profileD.click();
  await h.getByRole('heading', { name: 'Профиль' }).waitFor();
  await h.getByRole('button', { name: 'Назад в обзор' }).click();
  const columns = () => h.getByRole('navigation', { name: 'Меню' }).evaluate((nav) =>
    getComputedStyle(nav).gridTemplateColumns.split(/\s+/).length);
  const bottomLabels = () => h.getByRole('navigation', { name: 'Меню' }).locator('.user-h-control').evaluateAll(
    (controls) => controls.map((control) => control.getAttribute('aria-label')));
  assert.equal(await columns(), 5, 'Five columns for five visible buttons when Journal is off');
  assert.deepEqual(await bottomLabels(), ['Контакты', 'Обзор', 'Чат', 'История', 'Настройки']);
  await h.locator('.user-h-avatar').click();
  assert.equal(await h.getByRole('heading', { name: 'Профиль' }).count(), 1);
  await h.getByRole('button', { name: 'Действия профиля' }).click();
  for (const text of ['Уведомления', 'Документы', 'Изменить пароль', 'Выйти', 'Удалить профиль']) assert.equal(await h.getByRole('button', { name: text, exact: true }).count(), 1);
  assert.equal(await h.getByRole('button', { name: 'Фото', exact: true }).count(), 0, 'No separate Photo control in the H profile');
  const bottomMenu = h.getByRole('navigation', { name: 'Меню' });
  assert.equal(await bottomMenu.isVisible(), true, 'Bottom navigation stays visible on Profile');
  const profileNavBox = await bottomMenu.boundingBox();
  assert.ok(Math.abs(profileNavBox.y + profileNavBox.height - 844) < 1);
  assert.equal(await bottomMenu.locator('[aria-current="page"]').count(), 0, 'Profile is still opened from D, not a bottom tab');
  const hBack = h.getByRole('button', { name: 'Назад в обзор' });
  assert.equal(await hBack.locator('svg path').getAttribute('d'), 'm9 10-5 5 5 5M20 4v7a4 4 0 0 1-4 4H4');
  await h.getByRole('button', { name: 'Действия профиля' }).click();
  await h.locator('[data-account-profile-card]').click();
  const editor = page.locator('.modal--profile-editor');
  await editor.waitFor({ state: 'visible' });
  const toolbar = editor.locator('[data-v2-q-header]');
  const backShapes = await page.evaluate(async () => {
    const { v2QHeader, v2ZHeader } = await import('/ui/v2/z-layout.js');
    const parse = (html) => {
      const probe = document.createElement('template');
      probe.innerHTML = html;
      const back = probe.content.querySelector('[data-v2-z-dismiss]');
      return [back.getAttribute('aria-label'), back.querySelector('path').getAttribute('d')];
    };
    return [parse(v2QHeader()), parse(v2ZHeader())];
  });
  assert.deepEqual(backShapes, [
    ['Назад', 'm9 10-5 5 5 5M20 4v7a4 4 0 0 1-4 4H4'],
    ['Назад', 'm9 10-5 5 5 5M20 4v7a4 4 0 0 1-4 4H4'],
  ], 'All standard Q and Z headers use the single common back icon');
  const photo = toolbar.getByRole('button', { name: 'Фото', exact: true });
  assert.deepEqual(await photo.evaluate((button) => {
    const paint = getComputedStyle(button);
    return [paint.backgroundColor, paint.borderTopColor];
  }), ['rgb(255, 255, 255)', 'rgb(47, 51, 56)'], 'Photo has white fill and the H outline');
  // Measure the settled Q, not its shared slide-in animation.
  await editor.evaluate((sheet) => Promise.all(sheet.getAnimations().map((animation) => animation.finished.catch(() => {}))));
  const photoBeforeChange = await photo.boundingBox();
  assert.ok(Math.abs(photoBeforeChange.width - 36) < 0.6 && Math.abs(photoBeforeChange.height - 36) < 0.6,
    'Photo is a square 36×36 header button');
  const save = toolbar.getByRole('button', { name: 'Сохранить', exact: true });
  assert.equal(await save.count(), 0, 'Save is absent before any edit');
  const assertPicker = async (trigger, kind) => {
    await trigger.click();
    const popup = page.locator('[data-anchored-picker="' + kind + '"]').last();
    const [anchorBox, popupBox] = await Promise.all([trigger.boundingBox(), popup.boundingBox()]);
    assert.ok(anchorBox && popupBox && (Math.abs(popupBox.y - anchorBox.y - anchorBox.height - 4) < 2 ||
      Math.abs(anchorBox.y - popupBox.y - popupBox.height - 4) < 2), 'Picker opens directly next to its trigger');
    assert.equal(await page.locator('[data-v2-x-role="picker"]').count(), 0, 'Opening a selector must not open XModal');
    assert.equal(await trigger.getAttribute('aria-expanded'), 'true');
    return popup;
  };
  const gender = editor.locator('.ui-select:has(input[name="gender"]) [data-ui-select-trigger]');
  assert.deepEqual(await gender.evaluate((node) => [node.offsetHeight, parseFloat(getComputedStyle(node).borderRadius)]), [36, 10]);
  await assertPicker(gender, 'options');
  await page.keyboard.press('Escape');
  assert.equal(await gender.getAttribute('aria-expanded'), 'false');
  assert.equal(await editor.count(), 1, 'Closing a selector must not close the editor');
  const date = editor.locator('[data-date-picker-open]');
  const calendarPopup = await assertPicker(date, 'calendar');
  const year = calendarPopup.locator('[data-ui-select-trigger]');
  const yearPopup = await assertPicker(year, 'options');
  await yearPopup.locator('[data-ui-select-option]').first().click();
  assert.equal(await calendarPopup.count(), 1, 'Changing year leaves the calendar open');
  await page.keyboard.press('Escape');
  const phone = editor.locator('.phone-input__country [data-ui-select-trigger]').first();
  assert.deepEqual(await phone.evaluate((node) => [node.offsetHeight,
    node.closest('.phone-input').querySelector('.phone-input__national').offsetHeight,
    parseFloat(getComputedStyle(node).borderRadius)]), [46, 46, 10]);
  await assertPicker(phone, 'options');
  await page.keyboard.press('Escape');
  assert.equal(await editor.count(), 1);
  assert.equal(await save.count(), 0, 'Opening and leaving pickers does not edit the profile');
  await editor.locator('input[name="name"]').fill('Черновик');
  const saveBox = await save.boundingBox();
  const photoAfterChange = await photo.boundingBox();
  assert.ok(saveBox && Math.abs(saveBox.height - 36) < 0.6 && saveBox.x + saveBox.width < photoAfterChange.x,
    'Compact 36px Save belongs directly left of Photo: ' + JSON.stringify({ saveBox, photoAfterChange }));
  assert.ok(Math.abs(photoBeforeChange.x - photoAfterChange.x) < 0.6 && Math.abs(photoBeforeChange.y - photoAfterChange.y) < 0.6,
    'Photo must not move when Save appears: ' + JSON.stringify({ photoBeforeChange, photoAfterChange }));
  assert.equal(await save.getAttribute('form'), 'account-personal-data-form');
  assert.equal(await save.evaluate((button) => getComputedStyle(button).backgroundColor), 'rgb(47, 51, 56)', 'Header Save uses H background');
  assert.equal(await editor.locator('[data-v2-q-body] [data-account-personal-save]').count(), 0, 'No footer Save in personal data');
  await photo.click();
  await toolbar.getByRole('button', { name: 'Загрузить фото', exact: true }).waitFor({ state: 'visible', timeout: 5000 }).catch(async (error) => {
    const expanded = await photo.getAttribute('aria-expanded');
    const menus = await h.locator('[data-user-h-dropdown]').evaluateAll((nodes) => nodes.map((node) => [node.hidden, node.textContent]));
    throw new Error('Photo menu: ' + JSON.stringify({ expanded, menus }) + '\\n' + error.message);
  });
  assert.equal(await editor.locator('input[name="name"]').inputValue(), 'Черновик', 'Photo menu must not replace the form draft');
  await editor.getByRole('button', { name: 'Назад', exact: true }).click();
  await editor.waitFor({ state: 'detached' });
  await h.getByRole('button', { name: 'Действия профиля' }).click();
  await h.getByRole('button', { name: 'Удалить профиль', exact: true }).click();
  const confirmX = page.getByRole('dialog', { name: 'Удалить профиль' });
  await confirmX.waitFor({ state: 'visible' });
  await confirmX.evaluate((sheet) => Promise.all(sheet.getAnimations().map((animation) => animation.finished.catch(() => {}))));
  const remove = await confirmX.getByRole('button', { name: 'Удалить профиль' }).boundingBox();
  const cancelButton = confirmX.getByRole('button', { name: 'Отмена' });
  const cancel = await cancelButton.boundingBox();
  const sheetBox = await confirmX.boundingBox();
  assert.ok(remove && cancel && sheetBox && Math.abs(remove.height - 36) < 0.6
    && Math.abs(cancel.height - 36) < 0.6 && Math.abs(remove.y - cancel.y) < 0.6
    && remove.x + remove.width < cancel.x && cancel.x + cancel.width > sheetBox.x + sheetBox.width - 30,
    'X confirmation needs compact Delete on the left and Cancel on the right, aligned at the right edge: ' + JSON.stringify({ remove, cancel, sheetBox }));
  await cancelButton.click();
  await bottomMenu.getByRole('button', { name: 'Контакты' }).click();
  assert.equal(await h.getByRole('heading', { name: 'Контакты' }).count(), 1);
  assert.equal(await h.locator('.user-h-header [data-user-h-tab="home"]').count(), 0, 'Root Contacts has no Back arrow');
  assert.equal(await bottomMenu.getByRole('button', { name: 'Контакты' }).getAttribute('aria-current'), 'page');
  assert.deepEqual(await bottomMenu.boundingBox(), profileNavBox, 'Profile and Contacts keep the bar in exactly the same place');
  const search = h.getByRole('searchbox');
  await search.waitFor();
  await h.getByRole('button', { name: 'Открыть Свой специалист' }).waitFor();
  await h.getByRole('button', { name: 'Открыть Свой специалист' }).click();
  const contactHeader = h.locator('.user-h-header');
  await contactHeader.getByRole('heading', { name: 'Свой специалист' }).waitFor();
  const contactDetail = h.locator('.user-h-body [data-contact-detail-content]');
  await contactDetail.getByText('Личный счёт H', {exact:true}).waitFor();
  const contactRail = (title) => contactDetail.locator('.v2-section').filter({
    has: page.locator('.v2-section__title').filter({ hasText: new RegExp('^' + title + '$') }),
  });
  for (const title of ['Программы', 'Пространства']) {
    const section = contactRail(title);
    assert.ok(await section.evaluate(node => node.classList.contains('has-v2-horizontal-rail')), title + ': two available cards need a shared arrow');
    assert.equal(await section.locator('.v2-section__title').evaluate(el => getComputedStyle(el,'::after').content), '"→"');
    assert.ok(await section.locator('[data-entity-card-rail]').evaluate(rail => rail.scrollWidth > rail.clientWidth && rail.children.length === 2));
  }
  assert.equal(await page.locator('.account-contact-detail-q').count(), 0, 'Opening a saved contact does not create Z/Q');
  assert.equal(await bottomMenu.getByRole('button', { name: 'Контакты' }).getAttribute('aria-current'), 'page');
  const contactBook = contactHeader.getByRole('button', {name:'Записаться', exact:true});
  await contactBook.waitFor();

  // Deliberately keep unrelated requests unfinished rather than testing against
  // wall-clock sleeps. Already authorized content must remain usable meanwhile.
  let finishLedger, finishPermissions;
  const ledgerGate = new Promise((resolve) => { finishLedger = resolve; });
  const permissionGate = new Promise((resolve) => { finishPermissions = resolve; });
  const ledgerRoute = (url) => url.pathname === '/account/contacts/own-pro/personal-account';
  const permissionRoute = (url) => url.pathname === '/account/record-targets';
  const historyRoute = (url) => url.pathname === '/account/contacts/own-pro/workplaces/space/history';
  await page.route(ledgerRoute, async (route) => {
    await ledgerGate;
    await route.fulfill({ json: { balance: 1200, debtTotal:0,spendLimitPercent:100,movements: [], debts: [] } });
  });
  await page.route(permissionRoute, async (route) => {
    await permissionGate;
    await route.fulfill({ json: [{ tenantId: 'own-pro' }] });
  });
  await page.route(historyRoute, (route) => route.fulfill({ json: [{
    id: 'perf-workplace-history', date: '2026-10-11', from: '09:00', to: '10:00',
    procedures: [{ name: 'Процедура до проверки прав' }],
  }] }));
  try {
    await contactDetail.locator('[data-global-contact-personal-account]').click();
    const ledger = page.locator('[data-contact-personal-account-q]');
    await ledger.getByText('Личный счёт H', { exact: true }).waitFor({ timeout: 5000 });
    assert.equal(await ledger.getAttribute('aria-busy'), 'true');
    assert.equal(await ledger.locator('[data-contact-finance-summary]').count(), 0, 'No financial details are clickable before the real response');
    finishLedger();
    await ledger.locator('[data-contact-finance-summary]').waitFor({ timeout: 5000 });
    await ledger.evaluate((node) => node.closest('[data-v2-layer]').v2Close());
    // Re-open the SAME old card after Professional changes its presentation.
    paTitle='Личный счёт после оплаты';
    await contactDetail.locator('[data-global-contact-personal-account]').click();
    await ledger.getByText(paTitle,{exact:true}).waitFor();
    assert.equal(await ledger.getByText('Личный счёт H',{exact:true}).count(),0);
    await ledger.locator('[data-contact-finance-summary]').waitFor();
    await ledger.evaluate(node=>node.closest('[data-v2-layer]').v2Close());
    paTitle='Личный счёт H';

    await contactDetail.locator('[data-global-contact-workplace="space"]').click();
    const workplace = page.locator('[data-contact-workplace-q]');
    await workplace.getByText('Программа пространства', { exact: true }).waitFor({ timeout: 5000 });
    await workplace.getByText('Процедура до проверки прав', { exact: true }).waitFor({ timeout: 5000 });
    assert.equal(await workplace.locator('[data-global-contact-repeat]').count(), 0);
    const workplaceLayer = page.getByRole('dialog', { name: 'Пространство H', exact: true });
    assert.equal(await workplaceLayer.locator('[data-contact-workplace-record]').count(), 0);
    finishPermissions();
    await workplaceLayer.locator('[data-contact-workplace-record]').waitFor({ timeout: 5000 });
    await workplace.evaluate((node) => node.closest('[data-v2-layer]').v2Close());
  } finally {
    finishLedger();
    finishPermissions();
    await page.unroute(ledgerRoute);
    await page.unroute(permissionRoute);
    await page.unroute(historyRoute);
  }
  const contactMenu = contactHeader.getByRole('button', {name:'Настройки контакта', exact:true});
  assert.deepEqual(await contactMenu.evaluate((node) => [node.offsetWidth,node.offsetHeight,getComputedStyle(node).backgroundColor]), [36,36,'rgb(255, 255, 255)']);
  assert.equal(await contactBook.evaluate((node) => getComputedStyle(node).backgroundColor), 'rgb(216, 211, 207)');
  await contactMenu.click();
  const contactDropdown = contactHeader.locator('.user-contact-profile-actions [data-user-h-dropdown]');
  assert.deepEqual(await contactDropdown.getByRole('button').allTextContents(), ['Уведомления','Документы','Удалить профиль']);
  await contactDropdown.getByRole('button', {name:'Удалить профиль'}).click();
  await page.locator('[data-confirm-delete-contact]').waitFor();
  await page.locator('[data-cancel-delete-contact]').click();
  const originalContactViewport = page.viewportSize();
  await page.setViewportSize({ width: 360, height: 640 });
  await page.evaluate(() => {
    Object.defineProperty(Notification, 'permission', { configurable: true, value: 'granted' });
    Object.defineProperty(navigator.serviceWorker, 'getRegistration', { configurable: true,
      value: async () => ({ pushManager: { getSubscription: async () => ({ endpoint: 'https://push.invalid/test' }) } }),
    });
  });
  await contactMenu.click();
  await contactDropdown.getByRole('button', {name:'Документы', exact:true}).click();
  const contactControls = page.locator('[data-account-consent-content]');
  try{await contactControls.locator('[data-account-consent-document]').first().waitFor({timeout:8000});}catch(error){console.log('Contact documents after click:',await page.locator('body').innerText(),await page.locator('[data-v2-layer]').count(),errors);throw error;}
  assert.ok(await contactControls.evaluate((node) => node.closest('[data-v2-x-role]')), 'Documents remain in the existing X modal');
  assert.equal(await contactControls.locator('h2.v2-section__title').textContent(),'Документы');
  assert.equal(await contactControls.locator('[data-contact-notification-channel]').count(),0,'Contact documents never duplicate delivery settings');
  const contactSheet = page.locator('.modal--bottom.modal--consent-sheet');
  assert.equal(await contactSheet.evaluate(node => getComputedStyle(node).overflowY),'auto','The X sheet can scroll vertically when documents exceed the viewport');
  await page.waitForFunction(() => {
    const sheet = document.querySelector('.modal--bottom.modal--consent-sheet');
    const card = sheet?.querySelector('[data-document-tiles] .document-tile');
    if (!card || sheet.scrollTop !== 0) return false;
    const frame = sheet.getBoundingClientRect();
    const tile = card.getBoundingClientRect();
    return tile.top >= frame.top && tile.bottom <= Math.min(frame.bottom, innerHeight) + 1;
  });
  await page.setViewportSize(originalContactViewport);
  await contactControls.getByRole('button', {name:'Открыть документ Согласие на уведомления', exact:true}).click();
  const scopedDocument = page.locator('.document-viewer__content').last();
  await scopedDocument.getByRole('heading', {name:'Согласие на уведомления',exact:true}).waitFor();
  await scopedDocument.getByText('Текст согласия на уведомления от специалиста.').waitFor();
  await scopedDocument.evaluate((node) => node.closest('[data-v2-layer]')?.v2Close?.());
  const messageConsent = contactControls.getByRole('button', { name:'Отозвать согласие: Согласие на уведомления', exact:true });
  assert.equal(await messageConsent.getAttribute('aria-pressed'),'true');
  await messageConsent.click();
  await page.locator('[data-confirm-consent-revoke]').waitFor();
  await page.locator('[data-cancel-consent-revoke]').click();
  assert.equal(await messageConsent.getAttribute('aria-pressed'),'true','Cancel preserves the signed consent');
  await contactControls.evaluate(node=>node.closest('[data-v2-layer]')?.v2Close?.());
  const openContactNotificationPermissions=async()=>{
    await contactMenu.click();
    await contactDropdown.getByRole('button',{name:'Уведомления',exact:true}).click();
    const permissionPanel=page.locator('[data-contact-notification-host]');
    await permissionPanel.locator('[data-contact-notification-channel="EMAIL"]').waitFor();
    assert.equal(await permissionPanel.locator('[name="notificationProfessional"]').count(),0);
    return permissionPanel;
  };
  const notificationPanel=await openContactNotificationPermissions();
  const push = notificationPanel.locator('[data-contact-notification-channel="PUSH"]');
  const email = notificationPanel.locator('[data-contact-notification-channel="EMAIL"]');
  await notificationPanel.locator('[data-contact-notification-channel="PUSH"]:checked:not(:disabled)').waitFor();
  assert.equal(await push.isChecked(),true);
  assert.equal(await email.isChecked(),true);
  await push.click();
  await notificationPanel.locator('[data-contact-notification-channel="PUSH"]:not(:checked):not(:disabled)').waitFor();
  assert.equal(await email.isChecked(),true);
  await email.click();
  await notificationPanel.locator('[data-contact-notification-channel="EMAIL"]:not(:checked):not(:disabled)').waitFor();
  await push.click();
  await notificationPanel.locator('[data-contact-notification-channel="PUSH"]:checked:not(:disabled)').waitFor();
  assert.equal(await email.isChecked(),false);
  assert.deepEqual(channelWrites,[{channel:'PUSH',enabled:false},{channel:'EMAIL',enabled:false},{channel:'PUSH',enabled:true}]);
  await notificationPanel.evaluate(node=>node.closest('[data-v2-layer]')?.v2Close?.());
  await openContactNotificationPermissions();
  await notificationPanel.locator('[data-contact-notification-channel="PUSH"]:checked').waitFor();
  await notificationPanel.locator('[data-contact-notification-channel="EMAIL"]:not(:checked)').waitFor();
  await notificationPanel.evaluate(node=>node.closest('[data-v2-layer]')?.v2Close?.());
  platformPushSubscribed = false;
  await openContactNotificationPermissions();
  await notificationPanel.locator('[data-contact-notification-channel="PUSH"]:disabled:not(:checked)').waitFor();
  assert.equal(await email.isDisabled(),false,'Platform Push being off must not affect Email');
  assert.equal(contactDelivery.push,true,'Disabling platform Push leaves the professional preference untouched');
  assert.equal(channelWrites.length,3,'Opening preferences must never change notification settings');
  await notificationPanel.evaluate(node=>node.closest('[data-v2-layer]')?.v2Close?.());
  await contactMenu.click();
  await contactDropdown.getByRole('button',{name:'Документы',exact:true}).click();
  await messageConsent.waitFor();
  assert.equal(await messageConsent.getAttribute('aria-pressed'),'true','Changing delivery channels does not change document consent');
  assert.equal(await contactControls.locator('[data-contact-notification-channel]').count(),0);
  await contactControls.evaluate(node=>node.closest('[data-v2-layer]')?.v2Close?.());
  await bottomMenu.getByRole('button',{name:'Контакты',exact:true}).click();
  await search.waitFor();
  assert.equal(await contactHeader.getByRole('heading', {name:'Контакты', exact:true}).count(),1);
  secondContactCards = false;
  await h.getByRole('button', { name: 'Открыть Свой специалист' }).click();
  await contactDetail.getByText('Личный счёт H', {exact:true}).waitFor();
  for (const title of ['Программы', 'Пространства']) {
    const section = contactRail(title);
    assert.equal(await section.locator('[data-entity-card-rail]').evaluate(rail => rail.children.length), 1);
    assert.equal(await section.evaluate(node => node.classList.contains('has-v2-horizontal-rail')), false, title + ': no arrow for a single card');
  }
  await bottomMenu.getByRole('button', {name:'Контакты', exact:true}).click();
  await search.waitFor();
  const toolbarFilter = h.getByRole('button', { name: 'Фильтр', exact: true });
  const toolbarSort = h.getByRole('button', { name: 'Сортировка', exact: true });
  const geometry = await search.evaluate((input) => {
    const row = input.closest('.ui-header-query');
    return [getComputedStyle(input).borderRadius, input.offsetHeight,
      ...Array.from(row.querySelectorAll('button[data-user-h-menu-toggle]'), (button) =>
        Math.round((input.getBoundingClientRect().top + input.offsetHeight / 2)
          - (button.getBoundingClientRect().top + button.offsetHeight / 2)))];
  });
  assert.deepEqual(geometry, ['10px', 36, 0, 0], 'Professional-style rounded search, Filter and Sort share one row');
  await toolbarFilter.click();
  await h.getByRole('checkbox', { name: 'Барбер' }).click();
  assert.equal(await h.getByRole('button', { name: 'Открыть Свой специалист' }).count(), 0, 'Profession filter is functional');
  await toolbarFilter.click();
  await h.getByRole('checkbox', { name: 'Все профессии' }).click();
  await toolbarSort.click();
  await h.getByRole('checkbox', { name: 'Имя: от А до Я' }).click();
  assert.equal(await h.locator('[data-global-relationship]').first().getAttribute('data-global-relationship'), 'second-pro', 'Alphabetic sort is functional');
  await search.fill('8 (995) 111-22-33');
  await search.press('Enter');
  await h.getByRole('button', { name: 'Открыть Свой специалист' }).waitFor();
  assert.deepEqual(directoryQueries, [], 'Own Contacts always win; exact local number never calls directory');
  await search.fill('Новый специалист');
  await search.press('Enter');
  assert.deepEqual(directoryQueries, [], 'No directory scan by partial name');
  await search.fill('new@example.com');
  await search.press('Enter');
  assert.deepEqual(directoryQueries, [], 'No unsupported backend email query');
  await search.fill('+7 910 111-22-33');
  await search.press('Enter');
  await h.getByRole('button', { name: 'Открыть Новый специалист' }).waitFor();
  assert.deepEqual(directoryQueries, ['+79101112233'], 'The directory receives the exact normalized full number');
  await h.getByRole('button', { name: 'Открыть Новый специалист' }).click();
  const foundCard = page.getByRole('dialog', { name: 'Новый специалист' });
  assert.equal(consentWrites, 0, 'Reading a found card does not add a relationship or grant consent');
  assert.equal(await foundCard.locator('[data-v2-q-header] [data-found-professional-book]').count(), 1);
  await page.evaluate(() => {
    window.__foundBooking = null;
    window.addEventListener('cova:user-record-start', (event) => { window.__foundBooking = event.detail.contactId; }, { once: true });
  });
  await foundCard.getByRole('button', { name: 'Записаться' }).click();
  const requiredConsent = page.getByRole('dialog', { name: 'Согласия' });
  await requiredConsent.waitFor();
  assert.equal(consentWrites, 0, 'Booking does not skip existing consent flow');
  const readsBeforeConsent=consentReads;
  await requiredConsent.locator('[data-account-consent-toggle]').click();
  await requiredConsent.getByRole('button', { name: 'Записаться' }).click();
  assert.equal(consentWrites, 1, 'Only the explicit user consent is stored');
  assert.equal(consentReads,readsBeforeConsent,'Confirmed POST state must not require another consent GET');
  assert.equal(await page.evaluate(() => window.__foundBooking), 'directory-pro');
  await foundCard.waitFor({ state: 'detached' });
  await bottomMenu.getByRole('button', { name: 'Настройки' }).click();
  const toggle = h.getByRole('checkbox', { name: 'Личный журнал' });
  assert.equal(await toggle.getAttribute('aria-checked'), 'false');
  await page.clock.setFixedTime(journalTestToday);
  await toggle.click();
  await h.getByRole('heading', { name: 'Журнал', exact: true }).waitFor();
  await page.locator('[data-account-journal-root]').waitFor({ state: 'attached', timeout: 12000 });
  assert.equal(await h.locator('.user-h-header h1').count(), 1);
  assert.equal(await h.locator('[data-user-journal-guide]').isVisible(), true, 'First Journal opening explains the info icon');
  for (let attempt = 0; recordsRequested === 0 && attempt < 20; attempt++) await new Promise((resolve) => setTimeout(resolve, 25));
  const wasUnblocked = await page.evaluate(() =>
    Promise.race([
      window.__perfRender.then(() => true),
      new Promise((resolve) => window.setTimeout(() => resolve(false), 300)),
    ])
  );
  assert.equal(wasUnblocked, true, 'Journal must be usable before records finish');
  assert.ok(recordsRequested > 0, 'Journal must still request full records');
  const before = await page.evaluate(() => {
    window.__journalSurface = document.querySelector('[data-account-journal-root]');
    return Boolean(window.__journalSurface);
  });
  assert.ok(before);
  releaseHistory();
  await page.waitForFunction(() => document.querySelector('[data-account-journal-root]')
    && document.querySelector('[data-account-journal-root]') === window.__journalSurface
    && document.querySelector('[data-account-journal-root]')?.userJournalRefresh);
  assert.equal(await page.evaluate(() => window.__journalSurface.isConnected), true,
    'History hydration must not rebuild the whole Journal shell');
  assert.equal(recordsRequested, 1, 'History must be fetched only once');
  const journal = h.locator('[data-v2-z].user-h-journal');
  const journalBody = journal.locator('[data-v2-z-body]');
  const yNotes = h.locator('[data-v2-y-host]');
  assert.equal(await h.getByText('расписание специалиста', { exact: false }).count(), 0, 'No permanent disclaimer in Journal');
  const journalInfo = h.getByRole('button', { name: 'О журнале' });
  assert.equal(await journalInfo.evaluate((node) => getComputedStyle(node).backgroundColor), 'rgba(0, 0, 0, 0)');
  assert.equal(await h.getByRole('button', { name: 'Действия журнала' }).count(), 0, 'Journal has no duplicate creation menu');
  const headBoxes = await Promise.all([h.locator('.user-h-header [data-user-h-d]'), journalInfo]
    .map((button) => button.boundingBox()));
  assert.ok(headBoxes.every(Boolean) && Math.abs(headBoxes[1].y - headBoxes[0].y) < 1
    && headBoxes[0].x < headBoxes[1].x, 'Profile and information share the H header');
  assert.ok(await journalInfo.locator('svg').evaluate((node) => node.getBoundingClientRect().height >= 20
    && ![...node.querySelectorAll('circle')].some((circle) => Number(circle.getAttribute('r')) > 2)),
    'Info uses a full-size bare i, not a circle with a tiny mark');
  await journalInfo.click();
  assert.equal(await h.locator('[data-user-journal-guide]').isVisible(), false);
  const journalNotice = page.getByRole('dialog', { name: 'О журнале' });
  const initialGuideViewport = page.viewportSize();
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: initialGuideViewport.height });
    const text = journalNotice.locator('.user-journal-help');
    assert.match(await text.textContent(), /не расписание специалиста.*День\..*Месяц\..*Список\..*Вся история записей, событий и заметок/s);
    assert.deepEqual(await text.evaluate((help) => {
      const dialog = help.closest('[role="dialog"]');
      const p = help.querySelector('p');
      return {
        technical: dialog.classList.contains('v2-layer--technical'),
        paper: getComputedStyle(dialog).backgroundColor,
        ink: getComputedStyle(p).color,
        size: parseFloat(getComputedStyle(p).fontSize),
        paragraphs: help.querySelectorAll('p').length,
        fits: help.scrollWidth <= help.clientWidth,
      };
    }), { technical: true, paper: 'rgb(255, 255, 255)', ink: 'rgb(17, 17, 17)', size: 19, paragraphs: 4, fits: true });
  }
  await page.setViewportSize(initialGuideViewport);
  await journalNotice.getByRole('button', { name: 'Закрыть' }).click();
  await journalNotice.waitFor({ state: 'hidden' });
  const slot = journal.locator('[data-time-slot-from="09:00"]');
  const createMenu = page.getByRole('dialog', { name: 'Действия в журнале' });
  await slot.click();
  await createMenu.waitFor();
  assert.ok(await createMenu.evaluate((node) => node.closest('[data-v2-layer-kind]')?.dataset.v2LayerKind === 'bottom'));
  assert.deepEqual(await createMenu.getByRole('button').allTextContents(), ['Создать заметку', 'Создать событие', 'Создать запись']);
  const buttonStyles = await createMenu.getByRole('button').evaluateAll((buttons) => buttons.map((button) => {
    const rect = button.getBoundingClientRect();
    const style = getComputedStyle(button);
    return [rect.width, rect.height, style.backgroundColor, style.color, style.borderColor];
  }));
  assert.deepEqual(buttonStyles.map((style) => style.slice(0, 2)), Array(3).fill(buttonStyles[0].slice(0, 2)),
    'All three Journal actions have the same dimensions');
  assert.deepEqual(buttonStyles[0].slice(2), buttonStyles[1].slice(2), 'Note and event use the same style');
  assert.equal(buttonStyles[0][2], 'rgb(255, 255, 255)', 'Note and event are white');
  const hBackground = await h.evaluate((node) => getComputedStyle(node).backgroundColor);
  assert.equal(buttonStyles[2][2], hBackground, 'Create booking uses H');
  const checkTimePanel = async (container, field, clearable) => {
    const trigger = container.locator('[data-time-picker="' + field + '"] [data-time-open]');
    assert.equal(await trigger.locator('.ui-select__chevron').count(), 1);
    await trigger.click();
    const picker = page.locator('[data-anchored-picker="time"]');
    await picker.waitFor();
    assert.deepEqual(await picker.evaluate((panel) => {
      const area = panel.getBoundingClientRect();
      const bounds = [...panel.querySelectorAll('.time-picker-panel__actions > button')].map((button) => {
        const rect = button.getBoundingClientRect();
        const text = document.createRange();
        text.selectNodeContents(button);
        const ink = text.getBoundingClientRect();
        return {
          fits: ink.left > rect.left && ink.right < rect.right && ink.top >= rect.top && ink.bottom <= rect.bottom,
          width: rect.width, height: rect.height, left: rect.left, right: rect.right, top: rect.top,
        };
      });
      return {
        panelFits: area.left >= 0 && area.right <= window.innerWidth && panel.scrollWidth <= panel.clientWidth,
        panelWidth: area.width,
        wheels: [...panel.querySelectorAll('.time-wheel__viewport')].map((wheel) => wheel.offsetHeight),
        separate: bounds.length === 1 || (bounds[1].left - bounds[0].right >= 8 && bounds[0].top === bounds[1].top),
        buttons: bounds.map((button) => [button.fits, button.height]),
      };
    }), {
      panelFits: true, panelWidth: 252, wheels: [110, 110], separate: true,
      buttons: clearable ? [[true, 36], [true, 36]] : [[true, 36]],
    }, field + ': shared time picker has readable actions and no overlap');
    return picker;
  };
  for (const [label, title, form] of [
    ['Создать заметку', 'Заметка', '[data-user-note-create]'],
    ['Создать событие', 'Событие', '[data-user-event-create]'],
  ]) {
    await createMenu.getByRole('button', { name: label, exact: true }).click();
    const editor = page.getByRole('dialog', { name: title, exact: true });
    await editor.locator(form).waitFor();
    assert.deepEqual(await editor.getByRole('heading', { level: 2 }).allTextContents(), [title],
      'Creation X shows exactly one visible title');
    if (title === 'Заметка') {
      assert.equal(await editor.locator('h2').count(), 1, 'No hidden duplicate heading in the DOM');
      assert.equal(await editor.locator('[data-record-creation-title], .record-creation-flow__title').count(), 0,
        'The note creation surface does not instantiate a shell title');
    }
    assert.equal(await editor.evaluate((node) => node.closest('[data-v2-layer-kind]')?.dataset.v2LayerKind), 'bottom');
    assert.equal(await journal.locator('[data-record-creation-flow]').count(), 0, 'Journal Z is not replaced by the editor');
    // X enters with an animation. Three independent boundingBox RPCs can
    // sample different frames on a busy runner; measure the settled geometry
    // atomically, retaining both original strict assertions.
    const actionGeometry=await editor.evaluate(async node=>{
      const layer=node.closest('[data-v2-layer-kind]')||node;
      const moving=layer.getAnimations({subtree:true}).filter(animation=>Number.isFinite(animation.effect?.getComputedTiming().endTime));
      await Promise.all(moving.map(animation=>animation.finished.catch(()=>{})));
      await new Promise(resolve=>requestAnimationFrame(resolve));
      const body=node.querySelector('[data-record-creation-body]');
      const footer=node.querySelector('[data-record-creation-action]');
      const button=[...node.querySelectorAll('button')].find(item=>item.textContent.trim()==='Создать');
      const box=item=>{if(!item)return null;const r=item.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height};};
      return {bodyBox:box(body),footerBox:box(footer),buttonBox:box(button)};
    });
    const {bodyBox,footerBox,buttonBox}=actionGeometry;
    assert.ok(bodyBox && footerBox && buttonBox && buttonBox.y >= bodyBox.y + bodyBox.height
      && Math.abs(buttonBox.x + buttonBox.width - footerBox.x - footerBox.width) <= 1,
      'Create is below the scroll area, aligned to the bottom right like Professional: '+JSON.stringify(actionGeometry));
    if (title === 'Заметка') {
      const originalViewport = page.viewportSize();
      for (const width of [320, 390, 430]) {
        await page.setViewportSize({ width, height: originalViewport.height });
        for (const field of ['from', 'to']) {
          const picker = await checkTimePanel(editor, field, true);
          const input = editor.locator('[name="' + field + '"]');
          assert.equal(await input.inputValue(), '');
          if (width === 320) {
            await picker.locator('[data-time-wheel-type="minutes"][data-value="1"][data-cycle="2"]').click();
            await picker.locator('[data-time-save]').click();
            assert.equal(await input.inputValue(), '00:01');
            const reopened = await checkTimePanel(editor, field, true);
            await reopened.locator('[data-time-clear]').click();
            assert.equal(await input.inputValue(), '');
          } else {
            await page.keyboard.press('Escape');
          }
          await picker.waitFor({ state: 'detached' });
        }
      }
      await page.setViewportSize(originalViewport);
    }
    if (title === 'Событие') {
      for (const field of ['from', 'to']) {
        const picker = await checkTimePanel(editor, field, false);
        await page.keyboard.press('Escape');
        await picker.waitFor({ state: 'detached' });
      }
      assert.equal(await editor.locator('h2').count(), 1);
      assert.equal(await editor.locator('[data-record-creation-title], .record-creation-flow__title, [data-personal-reminder]').count(), 0);
      const eventForm = editor.locator(form);
      const date = eventForm.locator('[name="date"]');
      const originalDate = await date.inputValue();
      assert.equal(originalDate, [journalTestToday.getFullYear(), journalTestToday.getMonth() + 1, journalTestToday.getDate()]
        .map((part) => String(part).padStart(2, '0')).join('-'), 'Event starts on the day selected in Journal');
      const color = eventForm.locator('[data-color-open].color-picker__compact');
      const dateControl = eventForm.getByRole('button', { name: 'Дата', exact: true });
      const [colorBox, dateBox] = await Promise.all([color.boundingBox(), dateControl.boundingBox()]);
      assert.ok(Math.abs(colorBox.y - dateBox.y) < 1 && dateBox.x > colorBox.x + colorBox.width, 'Color and date share one row');
      await color.click();
      await page.locator('[data-color-option="#339AF0"]').click();
      assert.equal(await eventForm.locator('[name="color"]').inputValue(), '#339AF0');
      await dateControl.click();
      const differentDay = page.locator('[data-anchored-picker="calendar"] [data-calendar-current-month="true"][aria-pressed="false"]').first();
      const changedDate = await differentDay.getAttribute('data-calendar-date');
      await differentDay.click();
      assert.notEqual(changedDate, originalDate);
      assert.equal(await date.inputValue(), changedDate);
      const bell = editor.locator('.user-event-editor__heading [data-user-event-reminder]');
      await bell.click();
      const reminder = page.locator('[data-user-reminder-edit]');
      await reminder.waitFor();
      assert.equal(await reminder.locator('[name="reminderDate"]').inputValue(), changedDate);
      assert.deepEqual(await reminder.locator('[name="reminderOffset"]').evaluateAll((fields) => fields.map((item) => item.value)), ['1440', '180', '60']);
      await reminder.getByRole('checkbox', { name: 'Каждый год', exact: true }).click();
      const reminderPicker = await checkTimePanel(reminder, 'reminderTime', false);
      await page.keyboard.press('Escape');
      await reminderPicker.waitFor({ state: 'detached' });
      await reminder.getByRole('checkbox', { name: 'Каждый год', exact: true }).click();
      await reminder.getByRole('button', { name: 'Сохранить', exact: true }).click();
      await reminder.waitFor({ state: 'detached' });
      assert.equal(await date.inputValue(), changedDate);
      assert.equal(await eventForm.locator('[name="color"]').inputValue(), '#339AF0');
    }
    const editorBox = await editor.boundingBox();
    await page.mouse.click(editorBox.x + editorBox.width / 2, editorBox.y - 20);
    await editor.waitFor({ state: 'hidden' });
    if (title === 'Заметка') await slot.click();
  }
  const journalNote = yNotes.locator('[data-note-reel="today-journal-note"]');
  await journalNote.waitFor({ state: 'visible' });
  await journalNote.click();
  const noteTitle = page.locator('[data-user-note-view] .note-sticker--full .note-sticker__title');
  await noteTitle.waitFor({ timeout: 5000 });
  assert.equal(await noteTitle.evaluate((node) => getComputedStyle(node).fontSize), '16px');
  await noteTitle.evaluate((node) => node.closest('[data-v2-layer-kind]').v2Close());
  assert.equal(await yNotes.locator('[data-note-reel]').count(), 1, 'Undated note uses its creation day, not the scheduled note created today');
  const marker = journalBody.locator('[data-time-now]');
  await marker.waitFor();
  assert.equal(await marker.textContent(), '10:17');
  const position = await marker.evaluate((node) => parseFloat(node.style.top));
  await page.clock.setFixedTime(new Date(journalTestToday.getTime() + 60_000));
  await page.evaluate(() => window.dispatchEvent(new Event('pageshow')));
  assert.equal(await marker.textContent(), '10:18');
  assert.ok(await marker.evaluate((node, before) => parseFloat(node.style.top) > before, position));
  const top = (await journal.boundingBox()).y;
  const railBox = await yNotes.boundingBox();
  assert.ok(railBox && railBox.height >= 60 && top >= railBox.y + railBox.height - 1, 'Y pushes the Z down below the rail');
  await journalNote.click();
  const noteX = page.locator('[data-v2-layer-kind="bottom"] .user-overview-note-x');
  await noteX.waitFor();
  const noteBox = await noteX.boundingBox();
  await page.mouse.click(noteBox.x + noteBox.width / 2, noteBox.y - 20);
  await noteX.waitFor({ state: 'hidden' });
  await journal.getByRole('button', { name: 'Следующий день' }).click();
  assert.equal(await yNotes.locator('[data-note-reel]').count(), 1);
  assert.equal(await yNotes.locator('[data-note-reel="tomorrow-journal-note"]').isVisible(), true);
  assert.equal(await marker.isVisible(), false, 'The red line never appears on another day');
  await journal.getByRole('button', { name: 'Предыдущий день' }).click();
  assert.equal(await marker.textContent(), '10:18', 'Current-time line returns on today');
  assert.ok(Math.abs((await journal.boundingBox()).y - top) < 2);
  await journal.getByRole('tab', { name: 'Месяц', exact: true }).click();
  assert.equal(await journalBody.locator('[data-calendar]').isVisible(), true);
  assert.equal(await yNotes.isVisible(), false, 'Month has no notes rail');
  assert.ok((await journal.boundingBox()).y < top - 40, 'Z moves up without notes in Month');
  assert.equal(await journal.getByRole('searchbox').count(), 0);
  await journal.getByRole('tab', { name: /^Список/ }).click();
  await journalBody.locator('.journal-list-event').waitFor();
  assert.equal(await yNotes.locator('[data-note-reel]').count(), 8, 'List shows all notes across dates');
  await journalBody.locator('.journal-list-event').click();
  const eventX = page.locator('[data-v2-layer-kind="bottom"] .user-event-preview');
  await eventX.waitFor();
  assert.equal(await journalBody.getByRole('button', { name: 'Действия события', exact: true }).count(), 0);
  await eventX.getByRole('button', { name: 'Действия события', exact: true }).click();
  assert.equal(await page.getByRole('button', { name: 'Редактировать', exact: true }).isVisible(), true);
  await page.keyboard.press('Escape');
  const eventBox = await eventX.boundingBox();
  await page.mouse.click(eventBox.x + eventBox.width / 2, Math.max(12, eventBox.y - 24));
  await eventX.waitFor({ state: 'hidden' });
  await journalBody.locator('[data-user-journal-record=' + JSON.stringify(JSON.stringify(['perf-tenant', 'perf-record'])) + ']').click();
  const journalRecordX = page.getByRole('dialog', { name: 'Запись', exact: true })
    .filter({ has: page.locator('[data-user-journal-record-preview]') });
  await journalRecordX.waitFor();
  assert.equal(await page.locator('[data-v2-q="true"]').count(), 0, 'V2 opens the record preview in X');
  await journalRecordX.getByRole('button', { name: 'Открыть чек', exact: true }).click();
  const journalReceipt = page.locator('[data-v2-layer-kind="top"] [data-history-receipt]');
  await journalReceipt.waitFor();
  await journalReceipt.getByText('Стрижка-Мужская', { exact: true }).waitFor();
  assert.match(await journalReceipt.textContent(), /Запись создана.*Статус оплаты/s);
  const receiptBox = await journalReceipt.boundingBox();
  await page.mouse.click(receiptBox.x + receiptBox.width / 2, receiptBox.y + receiptBox.height + 35);
  await journalReceipt.waitFor({ state: 'hidden' });
  if (await journalRecordX.isVisible()) {
    const previewBox = await journalRecordX.boundingBox();
    await page.mouse.click(previewBox.x + previewBox.width / 2, previewBox.y - 20);
    await journalRecordX.waitFor({ state: 'hidden' });
  }
  assert.equal(await journal.getByRole('tab', { name: /Поток|По времени/ }).count(), 0);
  assert.equal(await journalBody.locator('.journal-list-record--deleted').count(), 0);
  for (const label of ['Фильтр', 'Сортировка']) {
    assert.equal(await journal.getByRole('button', { name: label, exact: true }).evaluate((node) => getComputedStyle(node).color),
      await h.evaluate((node) => getComputedStyle(node).backgroundColor), 'Journal search icons use the dark H color on Z');
  }
  const journalSearch = journal.getByRole('searchbox', { name: 'Поиск в журнале' });
  await journalSearch.fill('консультация');
  assert.equal(await journalBody.locator('.journal-list-event').count(), 1);
  assert.equal(await journalBody.locator('.journal-list-record').count(), 0);
  await journalSearch.fill('');
  await journal.getByRole('button', { name: 'Фильтр', exact: true }).click();
  await journal.getByRole('checkbox', { name: 'Записи', exact: true }).click();
  assert.equal(await journalBody.locator('.journal-list-event').count(), 0);
  await journal.getByRole('button', { name: 'Сортировка', exact: true }).click();
  await journal.getByRole('checkbox', { name: 'Сначала новые' }).click();
  const newest = await journalBody.locator('.journal-list-record').first().getAttribute('aria-label');
  await journal.getByRole('button', { name: 'Сортировка', exact: true }).click();
  await journal.getByRole('checkbox', { name: 'Сначала старые' }).click();
  assert.notEqual(await journalBody.locator('.journal-list-record').first().getAttribute('aria-label'), newest);
  await journal.getByRole('button', { name: 'Фильтр', exact: true }).click();
  await journal.getByRole('checkbox', { name: 'Удалённые записи', exact: true }).click();
  await journalBody.locator('.journal-list-record--deleted').waitFor();
  assert.equal(await journalBody.locator('.journal-list-record--active').count(), 0);

  assert.equal(await overview.count(), 0, 'Overview is replaced when Journal is enabled');
  assert.equal(await h.locator('[data-user-h-tab="journal"]').count(), 1);
  await h.getByRole('button', { name: 'Контакты' }).click();
  await bottomMenu.getByRole('button', { name: 'Журнал' }).click();
  await h.getByRole('heading', { name: 'Журнал', exact: true }).waitFor();
  assert.equal(await overview.count(), 0, 'Returning to active Journal must not open Overview');
  assert.equal(await h.locator('[data-user-journal-guide]').isVisible(), false, 'Journal guide does not repeat on re-entry');
  assert.equal(await columns(), 4, 'Journal replaces both Overview and History; Chat remains');
  assert.deepEqual(await bottomLabels(), ['Контакты', 'Журнал', 'Чат', 'Настройки']);
  await h.getByRole('button', { name: 'Настройки' }).click();
  assert.equal(await toggle.getAttribute('aria-checked'), 'true');
  await toggle.click();
  assert.equal(await h.locator('[data-user-h-tab="journal"]').count(), 0);
  assert.deepEqual(await bottomLabels(), ['Контакты', 'Обзор', 'Чат', 'История', 'Настройки']);
  assert.equal(await overview.count(), 1, 'Turning Journal off restores Overview');
  await overview.click();
  assert.equal(await overview.getAttribute('aria-current'), 'page');
  await h.getByRole('button', { name: 'История' }).click();
  assert.equal(await h.getByRole('heading', { name: 'История' }).count(), 1);
  assert.equal(await h.locator('.user-h-header').getByRole('button', { name: /^Назад/ }).count(), 0, 'History has tab navigation instead of a Back action');
  assert.equal(await bottomMenu.getByRole('button', { name: 'История' }).getAttribute('aria-current'), 'page');
  assert.deepEqual(await bottomMenu.boundingBox(), profileNavBox, 'History keeps the same bar position');
  await bottomMenu.getByRole('button', { name: 'Настройки' }).click();
  assert.equal(await toggle.isVisible(), true, 'Settings opens directly from History');
  await bottomMenu.getByRole('button', { name: 'Настройки' }).click();
  assert.equal(await h.locator('[data-view="day"], [data-view="month"]').count(), 0, 'History must not look like the appointment calendar');
  assert.equal(await h.getByRole('button', { name: 'Поток' }).count(), 0, 'History has no Flow switch');
  assert.equal(await h.getByRole('button', { name: 'По времени' }).count(), 0, 'History has no Time switch');
  assert.equal(await h.locator('.user-h-journal').count(), 0, 'History does not sit inside the white Journal panel');
  const historyList = h.locator('.user-h-history');
  assert.equal(await historyList.evaluate((node) => getComputedStyle(node).backgroundColor), 'rgba(0, 0, 0, 0)');
  const cards = historyList.locator('[data-user-history-event], [data-user-history-record]');
  await cards.nth(1).waitFor();
  assert.equal(await cards.first().locator('.record-summary-mini-card--confirmation').count(), 1, 'Newest entry first, using the existing record mini-card directly');
  assert.equal(await cards.first().getByRole('button', { name: 'Действия записи' }).count(), 1, 'The inline mini-card has an actions menu');
  assert.equal(await historyList.locator('.journal-list-record').count(), 0, 'No intermediate V2 record row');
  const historySearch = h.getByRole('searchbox', { name: 'Поиск в истории' });
  assert.equal(await historySearch.evaluate((node) => node.offsetHeight), 36, 'History uses the standard search');
  const status = (key) => historyList.locator('.user-record-status-badge[data-status="' + key + '"]');
  const historyRecord = (id) => historyList.locator('[data-user-history-record=' + JSON.stringify(JSON.stringify(['perf-tenant', id])) + ']');
  const filterHistory = async (label) => {
    await h.getByRole('button', { name: 'Фильтр', exact: true }).click();
    await h.getByRole('checkbox', { name: label, exact: true }).click();
  };
  assert.deepEqual(await status('completed').allTextContents(), Array(3).fill('Визит завершён'),
    'Visit badges are not affected by three different payment states');
  assert.equal(await status('deleted').count(), 0, 'Deleted records are excluded from the default list');
  assert.equal(await historyList.locator('.mini-card__record-status').count(), 0, 'No fourth line or payment status on the mini-card');
  const example = historyRecord('perf-record');
  assert.equal(await example.locator('.mini-card__record-identity').textContent(), 'Тестовое место');
  assert.equal(await example.locator('.mini-card__record-phone').textContent(), 'Анна Орлова');
  assert.equal(await example.locator('.user-record-moment-text').textContent(), '11.11.26 · 11:00');
  const historyNote = h.locator('[data-user-history-notes] [data-note-reel="perf-note"]');
  await historyNote.waitFor();
  for (const width of [320, 390]) {
    const initialSize = page.viewportSize();
    await page.setViewportSize({ width, height: initialSize.height });
    const row = await h.locator('.user-history-screen').evaluate((screen) => {
      const rail = screen.querySelector('[data-user-history-notes] [data-v2-horizontal-rail]');
      const notes = rail.closest('[data-user-history-notes]');
      const counter = screen.querySelector('.user-history-selection__counts');
      const list = screen.querySelector('.user-h-history');
      const toolbar = notes.closest('[data-history-selection-toolbar]');
      const query = screen.querySelector('.user-account-query');
      const first = rail.firstElementChild;
      const date = first.querySelector('.note-sticker__date');
      const box = (el) => el.getBoundingClientRect();
      const center = (el) => box(el).top + box(el).height / 2;
      rail.scrollTo({ left: rail.scrollWidth, behavior: 'instant' });
      const scrollable = rail.scrollLeft > 0;
      rail.scrollTo({ left: 0, behavior: 'instant' });
      return {
        aligned: Math.abs(center(first) - center(counter)) <= 2 && box(first).left >= box(counter).right,
        spaced: box(toolbar).top - box(query).bottom >= 15.5
          && box(first).left - box(counter).right >= 15.5
          && box(list).top - box(toolbar).bottom >= 15.5,
        dateFits: box(date).right <= box(first).right && box(date).bottom <= box(first).bottom,
        contained: box(notes).right <= box(screen).right && box(notes).bottom <= box(list).top,
        scrollable,
      };
    });
    assert.deepEqual(row, { aligned: true, spaced: true, dateFits: true, contained: true, scrollable: true },
      'History counter and notes share a scrollable row without clipping dates at ' + width + 'px');
    await page.setViewportSize(initialSize);
  }
  const controls = [historySearch, h.getByRole('button', { name: 'Фильтр', exact: true }), h.getByRole('button', { name: 'Сортировка', exact: true })];
  const toolbarBeforeScroll = await Promise.all(controls.map((control) => control.boundingBox()));
  assert.ok(await historyList.evaluate((node) => { node.scrollTop = node.scrollHeight; return node.scrollTop > 0; }),
    'History list really scrolled');
  assert.deepEqual(await Promise.all(controls.map((control) => control.boundingBox())), toolbarBeforeScroll, 'Search, filter and sort stay pinned while cards scroll');
  await historySearch.fill('консультация 27.10.26');
  assert.equal(await cards.count(), 1);
  assert.equal(await cards.first().locator('.note-sticker--event .note-sticker__title').textContent(), 'Консультация');
  await historySearch.fill('несуществующее');
  await h.getByText('Ничего не найдено').waitFor();
  assert.equal(await h.locator('[data-history-count]').textContent(), '0 / 0', 'The total follows search too');
  await historySearch.fill('');
  await filterHistory('События');
  assert.equal(await historyList.locator('[data-user-history-record]').count(), 0, 'Event filter hides records');
  assert.equal(await historyList.locator('[data-user-history-event]').count(), 1);
  assert.equal(await h.locator('[data-history-count]').textContent(), '1 / 0', 'The total follows the event filter');
  assert.equal(await historyNote.count(), 1, 'Filtering events does not remove the separate notes rail');
  await filterHistory('Записи');
  assert.equal(await h.locator('[data-history-count]').textContent(), '3 / 0', 'Records filter excludes events and deleted notices');
  await filterHistory('Всё');
  await h.getByRole('button', { name: 'Сортировка', exact: true }).click();
  await h.getByRole('checkbox', { name: 'Сначала старые', exact: true }).click();
  assert.equal(await cards.first().locator('.note-sticker--event .note-sticker__title').textContent(), 'Консультация', 'Oldest entry first when selected');
  assert.equal(await h.getByRole('button', { name: 'Настройки' }).count(), 1, 'Bottom navigation stays available');
  const sticker = historyList.locator('[data-user-history-event] .note-sticker--event');
  assert.equal(await sticker.count(), 1);
  assert.equal(await historyList.locator('.journal-list-event').count(), 0, 'No intermediate V2 event row');
  const eventMenu = historyList.locator('[data-user-history-event]').getByRole('button', { name: 'Действия события' });
  const dimensions = (locator) => locator.evaluate((node) => [node.offsetWidth, node.offsetHeight, getComputedStyle(node).borderRadius]);
  const recordMenu = example.getByRole('button', { name: 'Действия записи' });
  assert.deepEqual(await dimensions(eventMenu), [36, 36, '10px']);
  assert.deepEqual(await dimensions(recordMenu), await dimensions(eventMenu), 'Both menus use the same H1 geometry');
  const miniWidth = (await dimensions(example.locator('.mini-card')))[0];
  assert.deepEqual(await dimensions(sticker), [miniWidth, 116, '16px'], 'History event uses the approved rounded compact sticker');
  assert.equal(await sticker.locator('.note-sticker__title').evaluate((node) => getComputedStyle(node).fontSize), '16px');
  const moment = sticker.locator('.event-sticker__meta .note-sticker__date');
  assert.equal(await moment.textContent(), '27.10.26 – 09:30–10:00');
  assert.equal(await moment.evaluate((node) => {
    const range = document.createRange();
    range.selectNodeContents(node);
    return range.getClientRects().length;
  }), 1, 'Event date and time fit on one line');
  assert.equal(await historyList.getByRole('button', { name: 'Удалить', exact: true }).count(), 0, 'No Delete action in the History list');
  const menu = page.locator('.ui-anchored-picker');
  await eventMenu.click();
  const edit = menu.getByRole('button', { name: 'Редактировать', exact: true });
  assert.equal(await edit.locator('svg').count(), 1);
  const eventDelete = menu.getByRole('button', { name: 'Удалить', exact: true });
  assert.equal(await eventDelete.locator('svg').count(), 0);
  for (const option of [edit, eventDelete]) {
    assert.equal(await option.evaluate((node) => getComputedStyle(node).justifyContent), 'center');
  }
  assert.match(await eventDelete.getAttribute('class'), /is-danger/);
  await edit.click();
  const eventEditor = page.locator('.user-overview-event-x');
  await eventEditor.locator('[data-user-event-edit-form]').waitFor();
  assert.equal(await eventEditor.locator('h2').count(), 1);
  assert.equal(await eventEditor.locator('.user-event-editor__heading [data-user-event-reminder]').count(), 1);
  assert.equal(await eventEditor.locator('[data-personal-reminder]').count(), 0);
  assert.equal(await eventEditor.locator('[name="date"]').inputValue(), '2026-10-27');
  assert.equal(await eventEditor.locator('[name="color"]').inputValue(), '#FFFF00');
  assert.equal(await eventEditor.locator('.note-sticker').count(), 0, 'Pencil opens the editor directly');
  assert.equal(await eventEditor.getByRole('button', { name: 'Удалить', exact: true }).count(), 1, 'Delete is inside the editor');
  await eventEditor.evaluate((sheet) => Promise.all(sheet.getAnimations().map((animation) => animation.finished.catch(() => {}))));
  const eventEditorBox = await eventEditor.boundingBox();
  assert.ok(eventEditorBox && eventEditorBox.y > 4, 'Bottom event editor leaves dismissible space above it');
  await page.mouse.click(eventEditorBox.x + eventEditorBox.width / 2, eventEditorBox.y / 2);
  await eventEditor.waitFor({ state: 'detached' });
  await eventMenu.click();
  const remindAction = menu.locator('[data-history-action="remind"]');
  assert.equal(await remindAction.locator('svg').count(), 1, 'Reminder lives in the same event menu, with the shared bell');
  await remindAction.click();
  const reminderForm = page.locator('[data-user-reminder-edit]');
  await reminderForm.waitFor();
  assert.deepEqual(await reminderForm.locator('[name="reminderOffset"]').evaluateAll((fields) => fields.map((item) => item.value)), ['1440', '180', '60']);
  assert.deepEqual(await reminderForm.locator('[data-reminder-row] .ui-select__value').allTextContents(), ['За сутки', 'За 3 часа', 'За час']);
  await reminderForm.getByRole('button', { name: 'Отменить', exact: true }).click();
  await reminderForm.waitFor({ state: 'detached' });
  await page.evaluate(() => document.documentElement.style.setProperty('--v2-s-safe-top', '54px'));
  await example.getByRole('button', { name: 'Открыть запись' }).getByText('Тест', { exact: true }).click();
  const receipt = page.locator('.modal--top [data-history-receipt]');
  try {
    await receipt.getByRole('heading', { name: 'Запись', exact: true }).waitFor({ timeout: 6000 });
    // The mini-card's cached row opens immediately; exact payment comes from record detail.
    await receipt.getByText(/^1\s*000\s*₽$/).waitFor({ timeout: 6000 });
  } catch (error) {
    throw new Error('Receipt missing or incorrect: ' + JSON.stringify({
      runtime: errors,
      layers: await page.locator('[data-v2-layer]').allTextContents(),
    }), { cause: error });
  }
  assert.match(await receipt.textContent(), /1\s*000/, 'Receipt shows the actual paid amount');
  assert.match(await receipt.textContent(), /5\s*000/, 'Receipt shows the actual balance');
  const originalViewport = page.viewportSize();
  await page.setViewportSize({ width: 320, height: originalViewport.height });
  const receiptServices = receipt.locator('.history-receipt__service');
  assert.equal(await receiptServices.count(), 3, 'One row per service');
  const layout = await receiptServices.evaluateAll((rows) => rows.map((row) => {
    const name = row.querySelector('.history-receipt__service-name');
    const price = row.querySelector('.history-receipt__service-price');
    const style = getComputedStyle(name);
    return { noWrap: style.whiteSpace === 'nowrap', height: name.clientHeight, lineHeight: Number.parseFloat(style.lineHeight),
      fits: name.scrollWidth <= name.clientWidth, fullWidth: Math.abs(name.clientWidth - row.clientWidth) <= 1,
      price: Boolean(price), ellipsis: style.textOverflow };
  }));
  assert.ok(layout.every((entry) => entry.noWrap && Math.abs(entry.height - entry.lineHeight) <= 1),
    'Every service occupies exactly one line: ' + JSON.stringify(layout));
  assert.ok(layout[0].fits && layout[0].fullWidth && !layout[0].price, 'A service with no price gets the full width');
  assert.ok(!layout[1].fits && layout[1].price && layout[1].ellipsis === 'ellipsis', 'Long titles truncate without moving the price');
  await page.setViewportSize(originalViewport);
  const receiptRows = receipt.locator('.record-confirmation-notice__row');
  assert.match(await receiptRows.filter({ hasText: 'Статус визита' }).textContent(), /Статус визита\s*Визит завершён/);
  assert.match(await receiptRows.filter({ hasText: 'Статус оплаты' }).textContent(), /Статус оплаты\s*Задолженность/);
  assert.equal(await receipt.getByText('Записался', { exact: true }).count(), 0);
  assert.equal(await receipt.getByText('Частично оплачено', { exact: true }).count(), 0);
  assert.equal(await receipt.getByText('Кто записал', { exact: true }).count(), 0);
  assert.equal(await receipt.getByText('Ты', { exact: true }).count(), 0, 'Own booking displays the date without the client name');
  assert.doesNotMatch(await receipt.textContent(), /Работа (не )?закрыта/, 'Do not invent a separate work status');
  assert.equal(await receipt.getByText('Запись создана', { exact: true }).count(), 1);
  assert.match(await receipt.textContent(), /03\.11\.26.*11\.11\.26/s, 'Creation stays separate from the visit');
  assert.equal(await receipt.getByText('Задолженность', { exact: true }).count(), 2, 'Debt appears in payment status and balance only');
  assert.equal(await receipt.getByRole('button').count(), 0, 'S receipt is informational only');
  assert.equal(await receipt.evaluate((node) => getComputedStyle(node.closest('.modal--top')).top), '54px');
  await page.waitForFunction(() => document.querySelector('[data-history-receipt] h2')?.getBoundingClientRect().top >= 54);
  assert.equal(await receipt.evaluate((node) => getComputedStyle(node.closest('.modal--top')).backdropFilter), 'none');
  await page.evaluate(() => document.documentElement.style.removeProperty('--v2-s-safe-top'));
  await receipt.evaluate((node) => node.closest('[data-v2-layer]')?.v2Close?.());
  await receipt.waitFor({ state: 'detached' });
  await historyRecord('perf-paid').locator('.mini-card__record-identity').click();
  await receipt.getByText('Анна Орлова', { exact: true }).waitFor();
  await receipt.evaluate((node) => node.closest('[data-v2-layer]')?.v2Close?.());
  await receipt.waitFor({ state: 'detached' });
  await page.evaluate(() => {
    window.__historyRepeat = null;
    window.addEventListener('cova:user-record-start', (event) => {
      window.__historyRepeat = event.detail;
    }, { once: true });
  });
  await recordMenu.click();
  assert.equal(await menu.getByRole('button', { name: 'Убрать из списка', exact: true }).count(), 0, 'User cannot hide a valid booking from History');
  await menu.getByRole('button', { name: 'Повторить запись' }).click();
  assert.equal(await page.evaluate(() => window.__historyRepeat?.repeatRequest?.id), 'perf-record', 'Repeat works without opening a preview');
  assert.equal(await page.locator('[data-user-journal-record-preview]').count(), 0);
  await filterHistory('Удалённые записи');
  await historyList.getByRole('button', { name: 'Открыть удалённую запись' }).waitFor({ timeout: 5000 });
  assert.equal(await h.locator('[data-history-count]').textContent(), '1 / 0');
  assert.equal(await sticker.count(), 0, 'Deleted filter excludes other items');
  await historyList.getByRole('button', { name: 'Открыть удалённую запись' }).click();
  await receipt.getByText('Анна Орлова', { exact: true }).waitFor();
  const deletedReceipt = await receipt.textContent();
  assert.doesNotMatch(deletedReceipt, /Кто записал|Кто удалил|Когда удалили|Ты|Нет данных об оплате/);
  assert.match(deletedReceipt, /Статус записи.*Удалён.*Анна Орлова.*09\.11\.26/s);
  assert.match(deletedReceipt, /Статус оплаты\s*—/);
  assert.match(await receipt.textContent(), /01\.11\.26.*08\.11\.26.*09\.11\.26/s, 'Creation, visit and deletion retain their separate dates');
  assert.doesNotMatch(await receipt.textContent(), /10\.11\.26/, 'Never show the notification time as deletion');
  await receipt.evaluate((node) => node.closest('[data-v2-layer]')?.v2Close?.());
  await receipt.waitFor({ state: 'detached' });
  assert.equal(await status('deleted').textContent(), 'Удалён');
  const deletedMenu = historyRecord('perf-deleted').getByRole('button', { name: 'Действия записи' });
  await deletedMenu.click();
  await menu.getByRole('button', { name: 'Убрать из списка', exact: true }).click();
  await page.getByRole('heading', { name: 'Убрать запись из списка?', exact: true }).waitFor();
  const confirmRemove = page.locator('[data-user-confirm-removal]');
  const cancelRemove = page.locator('[data-user-cancel-removal]');
  const [confirmBox, cancelBox, actionsBox] = await Promise.all([
    confirmRemove.boundingBox(), cancelRemove.boundingBox(), page.locator('.modal--bottom .modal-actions').boundingBox(),
  ]);
  assert.ok(confirmBox && cancelBox && actionsBox, 'Both confirmation actions are visible');
  assert.ok(Math.abs(confirmBox.x - actionsBox.x) < 1, 'Delete is aligned to the left edge');
  assert.ok(Math.abs(cancelBox.x + cancelBox.width - actionsBox.x - actionsBox.width) < 1, 'Cancel is aligned to the right edge');
  assert.ok(Math.abs(confirmBox.y - cancelBox.y) < 1 && confirmBox.x + confirmBox.width < cancelBox.x, 'Both compact actions share one row');
  await cancelRemove.click();
  assert.equal(hiddenRecords.length, 0, 'Cancelling does not hide a record');
  await filterHistory('Всё');
  await eventMenu.click();
  await eventDelete.click();
  await cancelRemove.click();
  assert.equal(eventDeleted, false, 'Cancelling does not delete the event');

  const count = h.locator('[data-history-count]');
  const selectAll = h.getByRole('checkbox', { name: 'Выбрать всё', exact: true });
  const bulk = h.getByRole('button', { name: 'Удалить', exact: true });
  assert.equal(await count.textContent(), '4 / 0', 'The visible counter contains numbers only and excludes notes/deleted records');
  assert.equal(await bulk.count(), 0, 'Delete does not appear until an item is picked');
  assert.equal(await historyList.getByRole('checkbox').count(), 1, 'Only the event can be picked in the default view');
  const eventSelect = historyList.getByRole('checkbox', { name: 'Выбрать событие' });
  await eventSelect.check();
  assert.equal(await count.textContent(), '4 / 1');
  assert.equal(await selectAll.isChecked(), true, 'Select all follows the only removable entry');
  await selectAll.uncheck();
  assert.equal(await count.textContent(), '4 / 0', 'Deselect all clears the selection');
  await selectAll.check();
  assert.equal(await count.textContent(), '4 / 1', 'Select all excludes valid records');
  assert.equal(await eventSelect.isChecked(), true);
  const [counterBox, bulkBox] = await Promise.all([count.boundingBox(), bulk.boundingBox()]);
  assert.ok(counterBox.x < bulkBox.x && Math.abs(counterBox.y + counterBox.height / 2 - bulkBox.y - bulkBox.height / 2) < 2,
    'Count is on the left and compact bulk Delete is on the right');
  assert.equal(await page.locator('[data-history-receipt]').count(), 0, 'Selection does not open a receipt');
  await bulk.click();
  await confirmRemove.click();
  await sticker.waitFor({ state: 'detached' });
  assert.equal(hiddenRecords.length, 0, 'Bulk delete of an event must not hide a record');
  assert.equal(eventDeleted, true, 'Bulk delete removes the selected event through the event endpoint');
  assert.equal(await count.textContent(), '3 / 0', 'The total updates after bulk removal');
  assert.equal(await bulk.count(), 0, 'Selection clears after removal');
  await filterHistory('Удалённые записи');
  const deleteSelect = historyList.getByRole('checkbox', { name: 'Выбрать удалённую запись' });
  await selectAll.check();
  assert.equal(await deleteSelect.isChecked(), true);
  assert.equal(await count.textContent(), '1 / 1');
  await bulk.click();
  await confirmRemove.click();
  await status('deleted').waitFor({ state: 'detached' });
  assert.deepEqual(hiddenRecords, [{ tenantId: 'perf-tenant', recordId: 'perf-deleted' }], 'Bulk hide writes only account history visibility');
  assert.equal(await count.textContent(), '0 / 0');
  await bottomMenu.getByRole('button', { name: 'Обзор' }).click();
  await bottomMenu.getByRole('button', { name: 'История' }).click();
  await status('completed').first().waitFor();
  await filterHistory('Удалённые записи');
  assert.equal(await status('deleted').count(), 0, 'Removed record stays hidden after re-entering History');
  // Load the booking runtime last so History's handoff assertions stay isolated.
  await bottomMenu.getByRole('button', { name: 'Настройки' }).click();
  await toggle.click();
  await h.getByRole('heading', { name: 'Журнал', exact: true }).waitFor();
  // This fixture mounts app.js directly; main.js normally loads the booking handler on demand.
  await page.evaluate(() => import('/user/record-create.js'));
  accepted = false;
  multipleBookingWorkplaces = true;
  await slot.click();
  await createMenu.getByRole('button', { name: 'Создать запись', exact: true }).click();
  const booking = page.getByRole('dialog', { name: 'Создать запись', exact: true });
  await booking.getByRole('heading', { name: 'Как оформить запись?' }).waitFor();
  assert.deepEqual(await booking.locator('[data-booking-mode] .list-entry__text > strong').allTextContents().then((rows) => rows.map((row) => row.trim())),
    ['Записаться', 'Записать другого человека', 'Совместная запись']);
  assert.equal(await booking.getByRole('button', { name: 'Назад', exact: true }).count(), 0, 'No Back at the first step');
  await booking.locator('[data-booking-mode="self"]').click();
  await booking.locator('[data-user-record-contact-list]').waitFor();
  assert.equal(await booking.getByRole('button', { name: 'Фильтр', exact: true }).count(), 1);
  assert.equal(await booking.getByRole('button', { name: 'Сортировка', exact: true }).count(), 1);
  await booking.getByRole('button', { name: 'Сортировка', exact: true }).click();
  await page.getByRole('checkbox', { name: 'Имя: от А до Я' }).click();
  await booking.getByRole('searchbox').fill('8 (910) 111-22-33');
  await booking.locator('[data-user-record-contact="directory-pro"]').waitFor();
  assert.equal(directoryQueries.at(-1), '+79101112233', 'Find a registered professional outside booking targets');
  await booking.getByRole('searchbox').fill('');
  assert.deepEqual(await booking.getByRole('heading', { level: 2 }).allTextContents(), ['Выбор специалиста']);
  assert.deepEqual(await booking.evaluate((node) => [
    node.closest('[data-v2-layer-kind]')?.dataset.v2LayerKind, getComputedStyle(node).backgroundColor, getComputedStyle(node).borderRadius,
  ]), ['technical', 'rgb(255, 255, 255)', '0px']);
  await booking.evaluate((node) => { window.__bookingTechnicalSheet = node; });
  assert.equal(await booking.locator('[data-records-time]').count(), 0, 'Creating a booking does not commit the tapped Journal time');
  const bookingSearch = booking.getByRole('searchbox');
  assert.equal(await bookingSearch.count(), 1);
  const selectorViewport = page.viewportSize();
  for (const width of [320, 390, 430]) {
    await page.setViewportSize({ width, height: 844 });
    const geometry = await bookingSearch.evaluate((input) => {
      const row = input.closest('.ui-header-query'), frame = row.closest('.v2-layer--technical');
      const body = frame.querySelector('.v2-layer__technical-body'), content = frame.querySelector('.record-creation-flow');
      const box = (el) => el.getBoundingClientRect();
      const bounds = box(frame), searchBox = box(input), filter = box(row.children[1]), sort = box(row.children[2]);
      return {
        centered: Math.abs(bounds.top - (innerHeight - bounds.bottom)) <= 2,
        compact: bounds.height < 330 && bounds.height > 150 && Math.abs(box(content).bottom + parseFloat(getComputedStyle(body).paddingBottom) - bounds.bottom) <= 2,
        fills: Math.abs(searchBox.left - box(content).left) <= 1 && Math.abs(sort.right - box(content).right) <= 1,
        equalInsets: Math.abs((searchBox.left - bounds.left) - (bounds.right - sort.right)) <= 1,
        gaps: [filter.left - searchBox.right, sort.left - filter.right].map(Math.round),
        field: [searchBox.height, getComputedStyle(input).borderRadius],
      };
    });
    assert.deepEqual(geometry, { centered: true, compact: true, fills: true, equalInsets: true, gaps: [8, 8], field: [36, '10px'] }, 'One contact: standard compact search and no redundant technical-modal height at ' + width);
  }
  await page.setViewportSize(selectorViewport);
  assert.deepEqual(await booking.evaluate((frame) => {
    const list = frame.querySelector('[data-user-record-contact-list]');
    const body = frame.querySelector('.v2-layer__technical-body');
    const before = frame.getBoundingClientRect().height;
    const peers = Array.from({ length: 20 }, () => list.firstElementChild.cloneNode(true));
    list.append(...peers);
    const after = frame.getBoundingClientRect();
    const result = [after.height > before, after.top > 24 && after.bottom < innerHeight - 24, body.scrollHeight > body.clientHeight];
    peers.forEach((peer) => peer.remove());
    return result;
  }), [true, true, true], 'A long specialist list grows only to the technical cap, then scrolls inside');
  await booking.locator('[data-user-record-contact="own-pro"]').click();
  await booking.locator('[data-user-record-workplace="studio"]').click();
  await booking.locator('[data-records-procedure="cut"]').click();
  assert.deepEqual(await booking.getByRole('heading', { level: 2 }).allTextContents(), ['Выбор процедур']);
  const next = booking.getByRole('button', { name: 'Далее', exact: true });
  await next.click();
  await booking.locator('[data-records-calendar]').waitFor();
  assert.deepEqual(await booking.getByRole('heading', { level: 2 }).allTextContents(), ['Выбор даты']);
  assert.equal(await booking.locator('[data-records-calendar] [data-calendar-compact]').count(), 1);
  assert.ok(await booking.locator('[data-records-calendar] [data-calendar-date]').evaluateAll((days) =>
    days.every((day) => day.getBoundingClientRect().height <= 48 && !day.querySelector('.calendar__date-content'))),
  'Booking uses date-only cells with no Journal event area');
  await booking.getByRole('button', { name: 'Назад', exact: true }).click();
  await booking.locator('[data-records-procedure="cut"]').waitFor();
  await booking.getByRole('button', { name: 'Назад', exact: true }).click();
  await booking.locator('[data-user-record-workplace="studio"]').waitFor();
  const headerFits = () => booking.locator('.v2-layer__technical-header h2').evaluate((heading) => {
    const range = document.createRange();
    range.selectNodeContents(heading);
    return range.getClientRects().length === 1 && heading.scrollWidth <= heading.clientWidth + 1;
  });
  const wide = page.viewportSize();
  await page.setViewportSize({ width: 320, height: 700 });
  assert.equal(await headerFits(), true, 'Выбор пространства fits one line');
  await booking.getByRole('button', { name: 'Назад', exact: true }).click();
  await booking.locator('[data-user-record-contact-list]').waitFor();
  await booking.getByRole('button', { name: 'Назад', exact: true }).click();
  await booking.locator('[data-booking-mode="self"]').click();
  await page.setViewportSize(wide);
  await booking.locator('[data-user-record-contact="own-pro"]').click();
  await booking.locator('[data-user-record-workplace="studio"]').click();
  const back = booking.getByRole('button', { name: 'Назад', exact: true });
  assert.deepEqual(await back.evaluate((node) => {
    const cancel = node.parentElement.querySelector('[data-modal-close]');
    const title = node.parentElement.querySelector('h2');
    const a = node.getBoundingClientRect(), b = cancel.getBoundingClientRect(), c = title.getBoundingClientRect();
    const sheet = node.parentElement.getBoundingClientRect(), mid = (r) => r.y + r.height / 2;
    return [getComputedStyle(node).backgroundColor, getComputedStyle(node).borderTopWidth,
      Math.abs(mid(a) - mid(b)) <= 1, Math.abs(mid(a) - mid(c)) <= 1,
      Math.abs((a.left - sheet.left) - (sheet.right - b.right)) <= 1];
  }), ['rgba(0, 0, 0, 0)', '0px', true, true, true], 'Back, title and Close share one technical-modal row');
  await booking.locator('[data-records-procedure="cut"]').click();
  await booking.getByRole('button', { name: 'Далее', exact: true }).click();
  await booking.locator('[data-calendar-date="' + tomorrowJournalDate + '"]').click();
  await booking.locator('[data-records-time="09:00"]').click();
  assert.equal(await booking.locator('.v2-layer__technical-header').getByRole('heading', { name: 'Подтверждение записи' }).count(), 1);
  const confirmation = booking.locator('.record-confirmation-view__card');
  const confirm = booking.getByRole('button', { name: 'Подтвердить', exact: true });
  await page.waitForFunction(() => document.querySelector('[data-records-confirm]')?.disabled === false);
  assert.equal(await booking.evaluate((node) => node === window.__bookingTechnicalSheet), true, 'All booking steps reuse the technical sheet');
  const fullBookingViewport = page.viewportSize();
  await page.setViewportSize({ width: 320, height: 700 });
  assert.equal(await headerFits(), true, 'Подтверждение записи fits one line');
  assert.equal(await confirmation.evaluate((node) => {
    const card = node.querySelector('.mini-card');
    const cardBox = card.getBoundingClientRect(), bodyBox = node.getBoundingClientRect();
    return cardBox.left >= bodyBox.left && cardBox.right <= bodyBox.right && card.scrollWidth <= card.clientWidth;
  }), true, 'The same mini-card fits the standard technical modal at 320px');
  await page.setViewportSize(fullBookingViewport);
  const cardText = (await confirmation.innerText()).replace(/\s+/g, ' ');
  for (const value of ['Бьюти тория', 'Свой специалист', '09:00', '1 ч', 'Скидка', '1 400 ₽', '5 600 ₽'])
    assert.ok(cardText.includes(value), cardText);
  const checksBeforeConfirmation = platformChecks;
  const recordsBeforeConfirmation = recordsRequested;
  await page.evaluate(() => { window.__authorizedBookingState = document.querySelector('#user-content').userRelationshipState; });
  await confirm.click();
  await page.waitForFunction(() => document.querySelector('[data-records-confirm]')?.getAttribute('aria-busy') === 'true');
  assert.equal(await back.isEnabled(), false, 'Back is disabled during an outstanding booking write');
  const bookingClose = booking.locator('[data-modal-close]');
  assert.equal(await bookingClose.isEnabled(), false, 'Close is disabled during an outstanding booking write');
  await back.evaluate(node => node.click());
  await bookingClose.evaluate(node => node.click());
  await page.keyboard.press('Escape');
  await booking.evaluate(node => node.closest('[data-modal]').v2Close());
  assert.equal(await booking.getByRole('heading', { name: 'Подтверждение записи' }).count(), 1);
  assert.equal(await confirm.isEnabled(), false);
  releaseBooking();
  await booking.waitFor({ state: 'hidden' });
  assert.equal(bookingWrites, 1, 'Only the originally confirmed booking was sent');
  await journal.getByRole('tab', { name: /^Список/ }).click();
  await journalBody.locator('[data-user-journal-record=' + JSON.stringify(JSON.stringify(['own-pro', 'fixture-booked-in-journal'])) + ']').click();
  const visit = page.locator('[data-user-journal-record-preview]');
  await visit.waitFor();
  const visitText = (await visit.innerText()).replace(/\s+/g, ' ');
  assert.equal(await page.evaluate(() => document.querySelector('#user-content').userRelationshipState === window.__authorizedBookingState), true);
  assert.equal(platformChecks, checksBeforeConfirmation, 'Successful booking does not reboot the authenticated workspace');
  assert.equal(recordsRequested, recordsBeforeConfirmation + 1, 'Successful booking refreshes records once');
  for (const value of ['Бьюти тория', 'Свой специалист', '5 600 ₽']) assert.ok(visitText.includes(value), visitText);
  await visit.evaluate(node => node.closest('[data-modal]').v2Close());

  // The actual booking POST above produced this exact ID. Model Professional
  // payment, transfer, reversal and deletion in the shared synthetic API state.
  // Never create a live record or touch customer data.
  linkedRecordId=bookedFixture.id;
  const linkedDate=bookedFixture.date;
  secondContactCards=true;
  bookedFixture={...bookedFixture,workplaceId:'space',completed:true,attendance:'arrived',payment:{state:'paid',paid:5600,due:0}};
  depositBalance=69400;
  depositHistory=[{operationId:linkedRecordId,kind:'payment',direction:'OUT',amount:5600,balanceAfter:69400,occurredAt:'2026-12-22T10:00:00Z'}];
  await bottomMenu.getByRole('button', {name:'Контакты',exact:true}).click();
  await h.getByRole('button',{name:'Открыть Свой специалист'}).click();
  await contactDetail.locator('[data-global-contact-deposit="deposit-h"]').waitFor();
  // Keep the old DOM/card reference, then change source presentation.
  const depositButton=contactDetail.locator('[data-global-contact-deposit="deposit-h"]');
  depositTitle='Депозит · 69 400 ₽';
  await depositButton.click();
  const linkedDeposit=page.locator('[data-contact-deposit-q]');
  await linkedDeposit.getByText(depositTitle,{exact:true}).waitFor();
  await linkedDeposit.getByText('Списание',{exact:true}).waitFor();
  assert.equal(await linkedDeposit.getByText('Вторая программа H',{exact:true}).count(),0);
  await linkedDeposit.evaluate(node=>node.closest('[data-v2-layer]').v2Close());
  await contactDetail.locator('[data-global-contact-workplace="space"]').click();
  const linkedWorkplace=page.locator('[data-contact-workplace-q]');
  await linkedWorkplace.locator('[data-global-contact-history]').waitFor();
  await page.waitForFunction(id=>document.querySelector('#user-content').userRelationshipState.accountRecords.some(r=>r.id===id&&r.tenantId==='own-pro'&&r.workplaceId==='space'&&r.payment?.state==='paid'),linkedRecordId);
  await linkedWorkplace.locator('[data-global-contact-history]').click();
  const linkedReceipt=page.locator('[data-history-receipt]');
  await linkedReceipt.getByText(/5\s*600\s*₽/).first().waitFor();
  assert.match(await linkedReceipt.textContent(),/Оплачен/);
  await linkedReceipt.evaluate(node=>node.closest('[data-v2-layer]').v2Close());
  await linkedWorkplace.evaluate(node=>node.closest('[data-v2-layer]').v2Close());

  // Source reversal and transfer happen while the contact screen stays mounted.
  // A stale scoped response with this ID must not reintroduce the old workplace.
  linkedScopedOverride=[bookedFixture];
  bookedFixture={...bookedFixture,workplaceId:'studio',date:linkedDate,payment:{state:'due',paid:0,due:5600},completed:false,attendance:''};
  depositBalance=75000;
  depositHistory=[];
  depositTitle='Депозит · 75 000 ₽';
  await depositButton.click();
  await linkedDeposit.getByText(depositTitle,{exact:true}).waitFor();
  await linkedDeposit.locator('[data-contact-finance-summary]').waitFor();
  assert.equal(await linkedDeposit.getByText('Списание',{exact:true}).count(),0);
  await linkedDeposit.evaluate(node=>node.closest('[data-v2-layer]').v2Close());
  await contactDetail.locator('[data-global-contact-workplace="space"]').click();
  await linkedWorkplace.locator('[data-workplace-history]:not([aria-busy])').waitFor();
  assert.equal(await linkedWorkplace.locator('[data-global-contact-history]').count(),0);
  await page.waitForFunction(id=>document.querySelector('#user-content').userRelationshipState.accountRecords.some(r=>r.id===id&&r.workplaceId==='studio'&&r.payment?.state==='due'),linkedRecordId);
  await linkedWorkplace.evaluate(node=>node.closest('[data-v2-layer]').v2Close());

  // A newly hidden Professional program cannot open from its old card.
  depositVisible=false;
  await depositButton.click();
  await linkedDeposit.getByText('Депозит не открыт',{exact:true}).waitFor();
  assert.equal(await linkedDeposit.getByText(depositTitle,{exact:true}).count(),0);
  assert.equal(await linkedDeposit.locator('[data-contact-finance-summary]').count(),0);
  await linkedDeposit.evaluate(node=>node.closest('[data-v2-layer]').v2Close());
  depositVisible=true;depositTitle='Вторая программа H';

  // A valid active visit has no completed-only detail. A current global
  // projection must still open its receipt; absence after deletion must not.
  await bottomMenu.getByRole('button',{name:'Журнал',exact:true}).click();
  await journal.getByRole('tab',{name:/^Список/}).click();
  const linkedJournalRow=journalBody.locator('[data-user-journal-record='+JSON.stringify(JSON.stringify(['own-pro',linkedRecordId]))+']');
  await linkedJournalRow.waitFor();
  await linkedJournalRow.click();
  await visit.getByRole('button',{name:'Открыть чек',exact:true}).click();
  await linkedReceipt.getByText('Стрижка',{exact:true}).waitFor();
  assert.equal(await linkedReceipt.getByText('Запись недоступна',{exact:true}).count(),0);
  await linkedReceipt.evaluate(node=>node.closest('[data-v2-layer]').v2Close());
  if(!(await visit.isVisible()))await linkedJournalRow.click();
  // Professional deletion occurs while old preview remains visible.
  bookedFixture=null;linkedScopedOverride=[];
  await visit.getByRole('button',{name:'Открыть чек',exact:true}).click();
  await linkedReceipt.getByText('Запись недоступна',{exact:true}).waitFor();
  assert.doesNotMatch(await linkedReceipt.textContent(),/5\s*600/);
  await linkedReceipt.evaluate(node=>node.closest('[data-v2-layer]').v2Close());
  if(await visit.isVisible())await visit.evaluate(node=>node.closest('[data-modal]').v2Close());
  await linkedJournalRow.waitFor({state:'detached'});
  // Both projections are now empty for that exact ID.
  await bottomMenu.getByRole('button',{name:'Контакты',exact:true}).click();
  await h.getByRole('button',{name:'Открыть Свой специалист'}).click();
  await contactDetail.locator('[data-global-contact-workplace="space"]').click();
  await linkedWorkplace.locator('[data-workplace-history]:not([aria-busy])').waitFor();
  assert.equal(await linkedWorkplace.locator('[data-global-contact-history]').count(),0);
  await page.waitForFunction(id=>!document.querySelector('#user-content').userRelationshipState.accountRecords.some(r=>r.id===id&&r.tenantId==='own-pro'),linkedRecordId);
  await linkedWorkplace.evaluate(node=>node.closest('[data-v2-layer]').v2Close());
  await bottomMenu.getByRole('button',{name:'Журнал',exact:true}).click();
  await journal.getByRole('tab',{name:/^Список/}).click();
  assert.equal(await journalBody.locator('[data-user-journal-record='+JSON.stringify(JSON.stringify(['own-pro',linkedRecordId]))+']').count(),0);
  console.log('PASS linked self booking → paid receipt → deposit reversal → transfer → hidden program → deletion across workplace/Journal');

  await bottomMenu.getByRole('button', { name: 'Контакты', exact: true }).click();
  await h.getByRole('button', { name: 'Открыть Свой специалист' }).click();
  await contactHeader.getByRole('button', { name: 'Записаться', exact: true }).click();
  await booking.getByRole('heading', { name: 'Как оформить запись?' }).waitFor();
  await booking.locator('[data-booking-mode="other"]').click();
  await booking.locator('[name="guestName0"]').fill('Маша');
  await booking.getByRole('button', { name: 'Далее', exact: true }).click();
  await booking.locator('[data-user-record-workplace="studio"]').click();
  await booking.locator('[data-records-procedure="cut"]').waitFor();
  assert.equal(await booking.evaluate((node) => node.closest('[data-v2-layer-kind]')?.dataset.v2LayerKind), 'technical',
    'Booking from Contacts opens the same technical shell and skips specialist selection');
  await page.setViewportSize({ width: 320, height: 700 });
  assert.equal(await booking.locator('[data-records-procedure="cut"]').evaluate((card) => {
    const title = card.querySelector('.list-entry__text strong'), price = card.querySelector('.list-entry__right');
    return title.scrollWidth <= title.clientWidth + 1 && price.getBoundingClientRect().top > title.getBoundingClientRect().bottom;
  }), true, 'Long procedure title fits one line; price is in the lower row');
  await page.setViewportSize(wide);
  async function submitParticipants() {
    await booking.getByRole('button', { name: 'Далее', exact: true }).click();
    await booking.locator('[data-calendar-date="' + tomorrowJournalDate + '"]').click();
    await booking.locator('[data-records-time="09:00"]').click();
    await booking.getByRole('button', { name: 'Подтвердить', exact: true }).click();
    await booking.waitFor({ state: 'hidden' });
  }
  await booking.locator('[data-records-procedure="cut"]').click();
  await submitParticipants();
  assert.deepEqual(participantWrites.map(({ mode, participants }) => [mode, participants.map(({ name, procedureIds }) => [name, procedureIds])]),
    [['other', [['Маша', ['cut']]]]]);
  await journal.waitFor();
  await journal.getByRole('tab',{name:/^Список/}).click();
  const participantRow=record=>journalBody.locator('[data-user-journal-record='+JSON.stringify(JSON.stringify([record.tenantId,record.id]))+']');
  await participantRow(participantRecords[0]).waitFor();
  assert.equal(await participantRow(participantRecords[0]).count(),1);
  await participantRow(participantRecords[0]).click();
  await visit.waitFor();
  assert.match(await visit.textContent(),/Стрижка-Женская/);
  await visit.evaluate(node=>node.closest('[data-modal]').v2Close());
  await bottomMenu.getByRole('button', { name: 'Контакты', exact: true }).click();
  await h.getByRole('button', { name: 'Открыть Свой специалист' }).click();
  await contactHeader.getByRole('button', { name: 'Записаться', exact: true }).click();
  await booking.locator('[data-booking-mode="joint"]').click();
  await booking.locator('[name="guestName0"]').fill('Маша');
  await booking.getByRole('button', { name: 'Далее', exact: true }).click();
  await booking.locator('[data-user-record-workplace="studio"]').click();
  await booking.locator('[data-records-procedure="style"]').click();
  await booking.getByRole('button', { name: 'Далее', exact: true }).click();
  assert.equal(await booking.locator('.record-booking-person-name').innerText(), 'Маша');
  await booking.locator('[data-records-procedure="cut"]').click();
  await submitParticipants();
  assert.deepEqual(participantWrites.at(-1).participants.map(({ name, procedureIds }) => [name, procedureIds]),
    [['Тест Скорость', ['style']], ['Маша', ['cut']]]);
  assert.equal(participantWrites.at(-1).mode, 'joint');
  await journal.getByRole('tab',{name:/^Список/}).click();
  assert.equal(participantRecords.length,3);
  for(const record of participantRecords){await participantRow(record).waitFor();assert.equal(await participantRow(record).count(),1);await participantRow(record).click();await visit.waitFor();assert.ok((await visit.textContent()).includes(record.procedures[0].name));await visit.evaluate(node=>node.closest('[data-modal]').v2Close());}
  console.log('PASS actual other/joint POST participants persisted and visible by unique IDs in Journal');
  // Hide only the selected tenant+recordId (as if another device did so).
  // Same raw ID in another tenant remains intact.
  const hiddenParticipant=participantRecords[0];
  Object.assign(hiddenParticipant,{workplaceId:'space',completed:true,attendance:'arrived',payment:{state:'paid',paid:7000,due:0}});
  linkedScopedOverride=[hiddenParticipant];
  const foreignTwin={...hiddenParticipant,tenantId:'perf-tenant'};
  participantRecords.push(foreignTwin);
  hiddenRecords.push({tenantId:'own-pro',recordId:hiddenParticipant.id});
  await bottomMenu.getByRole('button',{name:'Контакты',exact:true}).click();
  await h.getByRole('button',{name:'Открыть Свой специалист'}).click();
  await contactDetail.locator('[data-global-contact-workplace="space"]').click();
  await linkedWorkplace.locator('[data-workplace-history]:not([aria-busy])').waitFor();
  assert.equal(await linkedWorkplace.locator('[data-global-contact-history]').count(),0);
  await linkedWorkplace.evaluate(node=>node.closest('[data-v2-layer]').v2Close());
  await bottomMenu.getByRole('button',{name:'Журнал',exact:true}).click();
  await journal.getByRole('tab',{name:/^Список/}).click();
  await participantRow(foreignTwin).waitFor();
  assert.equal(await participantRow(hiddenParticipant).count(),0);
  console.log('PASS permanent User hide excludes same linked record from workplace/Journal without hiding matching raw ID in another tenant');
  assert.deepEqual(errors, [], 'Runtime errors: ' + errors.join('; '));
  console.log('PASS: Journal first interaction precedes slow records; one API call, stable shell');
  await page.close();

  // A fresh authenticated surface must never paint a hidden record while its
  // account-scoped exclusions are still in flight, even when records arrive first.
  hiddenRecords.push({tenantId:'perf-tenant',recordId:'perf-record'});
  const delayedPage = await browser.newPage({serviceWorkers:'block',viewport:{width:390,height:844}});
  let releaseExclusions, signalExclusions;
  const exclusionGate=new Promise(resolve=>{releaseExclusions=resolve;});
  const exclusionStarted=new Promise(resolve=>{signalExclusions=resolve;});
  try {
    await delayedPage.addInitScript(()=>{
      window.__USER_API_BASE__=location.origin;
      localStorage.setItem('user.account.token','perf-only-token');
    });
    await delayedPage.route('**/account/journal-hidden-records',async route=>{
      if(route.request().method()==='GET'){signalExclusions();await exclusionGate;}
      await route.continue();
    });
    const recordsReady=delayedPage.waitForResponse(r=>new URL(r.url()).pathname==='/account/records'&&r.ok());
    await delayedPage.goto(pageUrl,{waitUntil:'load'});
    await delayedPage.evaluate(()=>{window.__perfRender=import('/user/app.js').then(({renderUser})=>renderUser(document.querySelector('#user-content')));});
    const shell=delayedPage.locator('[data-user-h-shell]');
    await shell.waitFor({state:'attached',timeout:12000});
    await shell.getByRole('navigation',{name:'Меню'}).getByRole('button',{name:'История',exact:true}).click();
    await Promise.all([exclusionStarted,recordsReady]);
    const history= shell.locator('.user-h-history');
    await history.waitFor({state:'visible'});
    await delayedPage.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    const row=id=>history.locator('[data-user-history-record='+JSON.stringify(JSON.stringify(['perf-tenant',id]))+']');
    assert.equal(await row('perf-record').count(),0,'Hidden record is not painted before exclusions arrive');
    assert.equal(await row('perf-paid').count(),0,'No unverified record subset is presented as current');
    releaseExclusions();
    await row('perf-paid').waitFor({state:'visible',timeout:12000});
    assert.equal(await row('perf-record').count(),0,'Hidden record stays absent after actual exclusion response');
    console.log('PASS: fresh History keeps hidden records absent before and after delayed exclusions');
  } finally {
    releaseExclusions();
    await delayedPage.close();
  }

  // Actual authenticated Overview and Journal entry points. The active
  // preliminary source must never create a timed usage or historical receipt.
  preliminaryItems = [{
    id: 'preliminary-1', tenantId: 'own-pro', workplaceKey: 'studio', date: tomorrowJournalDate,
    periodFrom: tomorrowJournalDate, periodTo: tomorrowJournalDate,
    professional: { name: 'Александр', surname: 'Тестовый' },
    workplace: { name: 'Фея', city: 'Анапа', address: 'Тестовый адрес' },
    participants: [
      { id: 'p-a', name: 'Клиент A', isBooker: true, procedures: [{ id: 'cut', name: 'Стрижка', duration: 60, cost: 4000, priceText: 'от 4 000 ₽' }], finance: { serviceTotal: 4000, planTotal: null, discountTotal: null }, totalText: 'от 4 000 ₽', discountText: '—' },
      { id: 'p-b', name: 'Клиент B', isBooker: false, procedures: [{ id: 'color', name: 'Окраска', duration: 90, cost: 8000, priceText: '8 000 ₽' }], finance: { serviceTotal: 8000, planTotal: 7200, discountTotal: 800 }, totalText: '7 200 ₽', discountText: '800 ₽' },

    ],
  }];
  const prelimPage=await browser.newPage({serviceWorkers:'block',viewport:{width:390,height:844}});
  try {
    await prelimPage.addInitScript(()=>{
      window.__USER_API_BASE__=location.origin;localStorage.setItem('user.account.token','perf-only-token');
      window.__appBadgeCalls=[];
      Object.defineProperty(navigator,'setAppBadge',{configurable:true,value:async count=>{window.__appBadgeCalls.push(count);}});
      Object.defineProperty(navigator,'clearAppBadge',{configurable:true,value:async()=>{window.__appBadgeCalls.push(0);}});
    });
    let preRead=0;
    const preNotice={id:'prelim-notice',tenantId:'own-pro',type:'booking.preliminary-created',entityType:'preliminary-booking',entityId:'preliminary-1',recordIds:[],createdAt:'2027-01-02T09:00:00Z'};
    const unrelatedNotice={id:'other-notice',tenantId:'perf-tenant',type:'booking.created',entityType:'record',entityId:'perf-paid',recordIds:['perf-paid'],createdAt:'2027-01-02T09:00:00Z'};
    await prelimPage.route('**/account/service-unseen',route=>route.fulfill({json:{items:[unrelatedNotice,...(preRead?[]:[preNotice])]}}));
    await prelimPage.route('**/account/service-unseen/seen',route=>{
      const body=route.request().postDataJSON();
      if(!body.notificationIds)return route.continue();
      assert.deepEqual(body,{tenantId:'own-pro',notificationIds:['prelim-notice']});preRead++;
      return route.fulfill({json:{tenantId:'own-pro',notificationIds:['prelim-notice'],seen:1}});
    });
    await prelimPage.clock.setFixedTime(journalTestToday);
    await prelimPage.goto(pageUrl,{waitUntil:'load'});
    const prelimReadsBefore = preliminaryRequests;
    await prelimPage.evaluate(()=>{window.__perfRender=import('/user/app.js').then(({renderUser})=>renderUser(document.querySelector('#user-content')));});
    const shell = prelimPage.locator('[data-user-h-shell]');
    const menu = shell.getByRole('navigation',{name:'Меню'});
    const overviewCards = shell.locator('[data-user-overview-bookings] [data-user-preliminary-card]');
    const overviewCard = overviewCards.first();
    await overviewCard.waitFor({state:'visible', timeout:12000});
    assert.ok(preliminaryRequests > prelimReadsBefore, 'Actual authenticated Overview reads active preliminary records');
    assert.equal(await overviewCards.count(), 2, 'Two participants receive two separate standard mini-cards');
    const cardContent = await overviewCards.evaluateAll(nodes => nodes.map(node => {
      const field = selector => node.querySelector(selector)?.textContent?.trim() || '';
      const rect = node.getBoundingClientRect();
      const provider = node.querySelector('.mini-card__record-phone');
      return {
        label:field('.mini-card__record-identity'),
        provider:field('.mini-card__record-phone'),
        date:field('.mini-card__record-moment'),
        service:field('.mini-card__record-center .mini-card__line-text'),
        price:field('.mini-card__record-center .mini-card__line-right'),
        footer:[...node.querySelectorAll('.mini-card__record-stat')].map(stat => [stat.querySelector('.mini-card__record-stat-label')?.textContent,stat.querySelector('.mini-card__record-stat-value')?.textContent]),
        noClip:provider.scrollWidth <= provider.clientWidth + 1,
        width:Math.round(rect.width),height:Math.round(rect.height),
        white:getComputedStyle(node).backgroundColor,
        text:node.textContent,
      };
    }));
    for (const card of cardContent) {
      assert.equal(card.label,'Предварительная запись');
      assert.equal(card.provider,'Александр Тестовый');
      assert.match(card.date,/Желаемая дата/);
      assert.doesNotMatch(card.text,/Оплачено|К оплате|\d{2}:\d{2}|Фея|Анапа|Клиент A/);
      assert.deepEqual([card.width,card.height,card.white,card.noClip],[290,200,'rgb(255, 255, 255)',true]);
    }
    assert.doesNotMatch(cardContent[0].text,/Клиент B/,'Own card never shows another participant');
    assert.match(cardContent[1].text,/Клиент B.*Окраска/s,'Only an explicitly different participant has a name in the body');
    assert.deepEqual(cardContent.map(({service,price,footer})=>({service,price,footer})),[
      {service:'Стрижка',price:'от 4 000 ₽',footer:[['Время','1 ч'],['Скидка','—'],['Итого','от 4 000 ₽']]},
      {service:'Окраска',price:'8 000 ₽',footer:[['Время','1 ч 30 мин'],['Скидка','800 ₽'],['Итого','7 200 ₽']]},
    ]);
    if(process.env.USER_PRELIMINARY_SCREENSHOT_PREFIX){
      await overviewCard.scrollIntoViewIfNeeded();
      await prelimPage.screenshot({path:process.env.USER_PRELIMINARY_SCREENSHOT_PREFIX+'-1.png'});
      await overviewCards.nth(1).scrollIntoViewIfNeeded();
      await prelimPage.screenshot({path:process.env.USER_PRELIMINARY_SCREENSHOT_PREFIX+'-2.png'});
    }
    await prelimPage.waitForFunction(()=>window.__VA_TOOLS_SERVICE_UNSEEN__?.total===2&&window.__appBadgeCalls.includes(2+(window.__VA_TOOLS_ACCOUNT_UNREAD__?.total||0)));
    await overviewCard.click();
    await prelimPage.locator('[data-user-preliminary-details]').waitFor();
    await prelimPage.waitForFunction(()=>window.__VA_TOOLS_SERVICE_UNSEEN__?.total===1&&window.__VA_TOOLS_SERVICE_UNSEEN__.items[0]?.id==='other-notice'&&window.__appBadgeCalls.at(-1)===1+(window.__VA_TOOLS_ACCOUNT_UNREAD__?.total||0));
    assert.equal(preRead,1,'Exact unread preliminary notice acknowledged; other record stays unread');
    console.log('PASS: existing User icon badge counts preliminary notice and clears exactly that notice on card open');
    assert.match(await prelimPage.locator('[data-user-preliminary-details]').textContent(),/Клиент A.*Стрижка.*Время ещё не назначено/s);
    assert.doesNotMatch(await prelimPage.locator('[data-user-preliminary-details]').textContent(),/Клиент B|Окраска/);
    await prelimPage.locator('[data-user-preliminary-details]').evaluate(node=>node.closest('[data-modal]').v2Close());
    await menu.getByRole('button',{name:'История',exact:true}).click();
    assert.equal(await shell.locator('[data-user-journal-preliminary], [data-user-preliminary-card]').count(),0,'Preliminary is not in History');
    await menu.getByRole('button',{name:'Настройки',exact:true}).click();
    await shell.getByRole('checkbox',{name:'Личный журнал'}).click();
    const day = shell.locator('[data-account-journal-root]');
    await day.locator('.time-timeline').waitFor();
    assert.equal(await day.locator('[data-user-journal-preliminary]').count(),0,'Only desired date has preliminary entry');
    await shell.getByRole('button',{name:'Следующий день'}).click();
    const dayPrelim = day.locator('[data-user-journal-preliminary-day] [data-user-journal-preliminary]');
    await dayPrelim.waitFor();
    assert.equal(await dayPrelim.evaluate(node => Boolean(node.closest('.time-timeline')) && !node.closest('.time-timeline__usages')),true,'Preliminary is in the white Journal itself but not a time usage');
    const geometry = await dayPrelim.evaluate(node=>{
      const grid=node.closest('.time-timeline'), slot=grid.querySelector('[data-time-slot-from]'), track=grid.querySelector('.time-timeline__usages');
      return {cardEnd:node.getBoundingClientRect().bottom, slotStart:slot.getBoundingClientRect().top, trackStart:track.getBoundingClientRect().top, color:getComputedStyle(grid).backgroundColor};
    });
    assert.ok(geometry.cardEnd <= geometry.slotStart + 1 && Math.abs(geometry.slotStart - geometry.trackStart) <= 1 && geometry.color === 'rgb(255, 255, 255)','White preliminary cloud is above timed lines, which stay aligned');
    assert.doesNotMatch(await dayPrelim.textContent(),/\d{2}:\d{2}|Оплачено|К оплате/);
    await shell.getByRole('tab',{name:'Месяц',exact:true}).click();
    const monthPrelim = day.locator('[data-calendar-date="'+tomorrowJournalDate+'"] [data-user-month-preliminary]');
    await monthPrelim.waitFor();
    assert.equal(await monthPrelim.textContent(),'1 предв.');
    await shell.getByRole('tab',{name:/^Список/}).click();
    const listPrelim = day.locator('[data-user-journal-preliminary]');
    await listPrelim.waitFor();
    assert.equal(await listPrelim.count(),1);
    assert.match(await listPrelim.textContent(),/Время не назначено/);
    preliminaryItems = []; // Represents server conversion/cancellation of the preliminary request.
    await menu.getByRole('button',{name:'Контакты',exact:true}).click();
    await menu.getByRole('button',{name:'Журнал',exact:true}).click();
    await prelimPage.waitForFunction(()=>document.querySelector('#user-content').userRelationshipState.preliminaryBookings.length===0);
    await shell.getByRole('tab',{name:/^Список/}).click();
    await listPrelim.waitFor({state:'hidden'});
    console.log('PASS: two participant-specific preliminary standard cards with provider, desired date, exact price and three-column footer; date-only Journal cloud, Month/List, no timed slots/history/payment');
  } finally { preliminaryItems=[]; await prelimPage.close(); }

  const authPage=await browser.newPage({serviceWorkers:'block',viewport:{width:390,height:844}});
  let releaseLogin; const heldLogin=new Promise(resolve=>{releaseLogin=resolve;}); let loginPosts=0;
  try {
    await authPage.addInitScript(()=>{window.__USER_API_BASE__=location.origin;localStorage.removeItem('user.account.token');});
    await authPage.route('**/account/login',async route=>{
      loginPosts++;
      if(loginPosts===1){await heldLogin;await route.fulfill({status:401,contentType:'application/json',body:JSON.stringify({message:'Неверные данные'})});}
      else await route.fulfill({json:{accessToken:'perf-only-token',account:{id:'perf-account',name:'Тест',surname:'Скорость',email:'fixture@example.com',phone:'+79951112222'}}});
    });
    await authPage.goto(pageUrl,{waitUntil:'load'});
    await authPage.evaluate(()=>{window.__perfRender=import('/user/app.js').then(({renderUser})=>renderUser(document.querySelector('#user-content')));});
    const loginButton=authPage.getByRole('button',{name:'Войти',exact:true});await loginButton.waitFor();
    const fillLogin=async()=>{await authPage.locator('[name="identifier"]').fill('fixture@example.com');await authPage.locator('[name="password"]').fill('secret-password');};
    await fillLogin();
    const loginRequest=authPage.waitForRequest(req=>req.url().endsWith('/account/login')&&req.method()==='POST');
    await loginButton.click();await loginRequest;
    assert.equal(await loginButton.isDisabled(),true,'Actual external form submit disabled while authenticating');
    assert.equal(await authPage.locator('[data-global-account-register]').isDisabled(),true);
    await authPage.evaluate(()=>document.querySelector('[data-global-account-entry]').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})));
    releaseLogin();
    await authPage.waitForFunction(()=>document.querySelector('[form="global-account-entry"]')?.disabled===false);
    assert.equal(loginPosts,1,'Duplicate submit ignored and failure restores retry control');
    await fillLogin();await loginButton.click();await authPage.locator('[data-user-h-shell]').waitFor();
    assert.equal(loginPosts,2,'Retry reaches actual authenticated shell');
    console.log('PASS: actual login form blocks duplicate submit and retries with fresh controls');
  } finally {releaseLogin();await authPage.close();}
} finally {
  releaseHistory();
  releaseBooking();
  server.closeAllConnections();
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
