import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { chromium } from 'playwright';
import { runInNewContext } from 'node:vm';

// Serve the checked-out staging files, NOT the Amvera preview: CI must
// measure the exact commit being tested, regardless of deployment delays.
const root = process.cwd();
const entry = await readFile(resolve(root, 'index.html'), 'utf8');
const stylePaths = [...entry.matchAll(/<link\s+rel="stylesheet"\s+href="([^"]+)"/g)].map((m) => m[1]);
const fixture = `<!doctype html><html><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
${stylePaths.map((file) => `<link rel="stylesheet" href="/${file}">`).join('')}
</head><body><div id="app" class="app-shell"></div></body></html>`;

const mime = { '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };
const server = createServer(async (req, res) => {
  const pathname = new URL(req.url || '/', 'http://127.0.0.1').pathname;
  if (pathname === '/__profile_smoke__') {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.end(fixture);
    return;
  }
  const target = resolve(root, `.${decodeURIComponent(pathname)}`);
  if (!target.startsWith(root + sep)) {
    res.writeHead(403).end();
    return;
  }
  try {
    const data = await readFile(target);
    res.setHeader('Content-Type', mime[extname(target)] || 'application/octet-stream');
    res.end(data);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((resolveListen) => server.listen(0, '127.0.0.1', resolveListen));
const base = `http://127.0.0.1:${server.address().port}/__profile_smoke__`;
// Show the saved benefit once and retain the original terms after expiry.
const accountShell = await readFile(resolve(root, 'user/account-shell.js'), 'utf8');
const depositDetailsStart = accountShell.indexOf('function depositStatus(');
const depositDetailsEnd = accountShell.indexOf('\nasync function openGlobalContactDepositQ(', depositDetailsStart);
assert.ok(depositDetailsStart > -1 && depositDetailsEnd > depositDetailsStart,
  'User must expose one deposit-details projection of the Core payload');
const depositDetails = runInNewContext(
  accountShell.slice(depositDetailsStart, depositDetailsEnd) + '\ncontactDepositDetails',
  {
    shortDateTime: (value) => String(value).slice(0, 16),
    money: (value) => String(Number(value || 0)) + ' ₽',
  },
);
const demoDeposit = {
  programName: 'Зима 2025 (все услуги)',
  fundedAmount: 50000,
  balance: 50000,
  status: 'active',
  benefitMode: 'discount',
  discountPercent: 20,
  conditionalBenefit: 1400,
  terms: {
    amount: 75000, amountMode: 'fixed',
    termRule: '2025-12-01 — 2026-11-30',
    benefitType: 'discount',
    benefitValue: 20,
    benefit: 'На обслуживание 20%',
    description: 'Все услуги по программе',
  },
};
const labelled = (value) => Object.fromEntries(depositDetails(value).map(({label, value: text}) => [label, text]));
const activeDetails = labelled(demoDeposit);
assert.equal(activeDetails['Действующая скидка'], undefined, 'Do not repeat the discount');
assert.equal(activeDetails['Состояние'], 'Активен');
assert.equal(activeDetails['Задолженность'], '25000 ₽');
const fullyUsed = labelled({...demoDeposit, fundedAmount:75000, balance:0, history:[], conditionalBenefit:2800});
assert.equal(fullyUsed['Задолженность'], undefined);
assert.equal(fullyUsed['Внесено'], undefined);
assert.equal(activeDetails['Внесено'], '50000 ₽');
assert.equal(fullyUsed['Остаток'], '0 ₽');
assert.equal(fullyUsed['Списано'], '0 ₽');
assert.equal(fullyUsed['Реальная выгода'], '2800 ₽', 'Savings are independent of current balance or card debits');
assert.equal(activeDetails['Реальная выгода'], '1400 ₽');
assert.equal(labelled({...demoDeposit, conditionalBenefit:undefined})['Реальная выгода'], undefined);
assert.equal(labelled({...demoDeposit, terms:{...demoDeposit.terms,amountMode:'custom'}})['Задолженность'], undefined);
const spending = [
  {kind:'payment',direction:'OUT',amount:5000},
  {kind:'payment',direction:'OUT',amount:5600},
  {kind:'deposit-import-spend',direction:'OUT',amount:5600},
  {kind:'deposit-benefit-reversal',direction:'OUT',amount:300},
  {kind:'deposit-funding',direction:'IN',amount:35000},
];
assert.equal(labelled({...demoDeposit, history:spending})['Списано'], '16200 ₽');
assert.equal(labelled({...demoDeposit, history:[...spending,{kind:'payment',direction:'IN',amount:200}]})['Списано'], '16000 ₽');
assert.equal(labelled({...demoDeposit, history:[]})['Списано'], '0 ₽');
assert.equal(activeDetails['Условия выгоды'], 'На обслуживание 20%', 'Program benefit retained');
assert.equal(activeDetails['Условия программы'], 'Все услуги по программе', 'Program description retained');
assert.equal(activeDetails['Срок действия'], '01.12.25 — 30.11.26', 'Program dates use DD.MM.YY');
const endedDetails = labelled({ ...demoDeposit, status:'expired', discountPercent:0 });
assert.equal(endedDetails['Действующая скидка'], undefined,
  'Expired program cannot show an invented current discount');
assert.equal(endedDetails['Условия выгоды'], 'На обслуживание 20%',
  'Historical program terms remain visible after expiry');
assert.equal(endedDetails['Состояние'], 'Неактивен');
assert.equal(endedDetails['Реальная выгода'], '1400 ₽', 'Historical savings stay visible after expiry');
const accrualDetails = labelled({
  ...demoDeposit, benefitMode:'accrual', discountPercent:0,
  terms: { benefitType:'accrual', benefitValue:10 },
});
assert.equal(accrualDetails['Условия выгоды'], 'Начисление 10%',
  'Non-discount program benefit must still be displayed');
assert.equal(accrualDetails['Действующая скидка'], undefined,
  'Accrual is not a discount');
console.log('PASS: User deposit details show saved benefit once and keep expired terms');

// The User does not own program-card positions. It consumes a safe projection
// of Professional's canonical nine-line card and sends it to Shared UI intact.
const profileCardStart = accountShell.indexOf('function relationshipProfile(');
const profileCardEnd = accountShell.indexOf('\nconst ACCOUNT_PROFILE_CARD_APPEARANCE =', profileCardStart);
const workplaceCardStart = accountShell.indexOf('function contactWorkplaceCard(');
const programStart = accountShell.indexOf('function contactProgramCard(', workplaceCardStart);
const programEnd = accountShell.indexOf('\nfunction programWorkplaceKeys(', programStart);
assert.ok(profileCardStart > -1 && profileCardEnd > profileCardStart &&
  workplaceCardStart > -1 && programStart > workplaceCardStart &&
  programEnd > programStart, 'Core-backed contact card renderers exist');
const contactCards = runInNewContext(
  [
    accountShell.slice(profileCardStart, profileCardEnd),
    accountShell.slice(workplaceCardStart, programEnd),
    '({ relationshipCard, contactWorkplaceCard, contactProgramCard })',
  ].join('\n'),
  {
    entityVisualCard: (config) => config,
    escapeHtml: (value) => value,
  },
);
const renderProgram = contactCards.contactProgramCard;
const cardAppearance = {
  gradient: { from: '#123456', mid: '#456789', to: '#ABCDEF', angle: 110 },
  lines: [
    { field: 'uei', zone: 'left', align: 'left', size: 'm' },
    { field: 'status', zone: 'right', align: 'right', size: 's' },
    {}, {}, {},
    { field: 'title', zone: 'full', align: 'center', size: 'xl', bold: true },
    { field: 'subtitle', zone: 'full', align: 'left', size: 'm' },
    { field: 'metaLeft', zone: 'left', align: 'left', size: 's' },
    { field: 'metaRight', zone: 'right', align: 'right', size: 'm' },
  ],
};
const assigned = [
  { value: 'uei', text: 'D003 0092 0003' },
  { value: 'status', text: 'Активен' },
  { value: 'title', text: 'Зима 2025' },
  { value: 'subtitle', text: '01.12.25 — 30.11.26' },
  { value: 'metaLeft', text: 'На обслуживание 20%' },
  { value: 'metaRight', text: '50 000 ₽' },
];
const cardResult = JSON.parse(JSON.stringify(renderProgram({
  type: 'deposit', title: 'Зима 2025', depositId: 'deposit-1',
  card: {
    appearance: cardAppearance, fields: assigned,
    photo: '/specialist-card.jpg', photoPosition: '32% 68%',
  },
})));
assert.deepEqual(cardResult.appearance, cardAppearance,
  'User must preserve all nine programmed positions and style values');
assert.deepEqual(cardResult.fields, assigned,
  'User must not rename, reorder or recalculate the professional card fields');
assert.equal(cardResult.image, '/specialist-card.jpg');
assert.equal(cardResult.imagePosition, '32% 68%');
assert.equal(cardResult.data, 'data-global-contact-deposit="deposit-1"',
  'Professional card appearance cannot break deposit navigation');
const presentedProfile = JSON.parse(JSON.stringify(contactCards.relationshipCard({
  tenantId: 'tenant-one',
  profile: {
    name:'Александр',surname:'Профессионал',
    card: { appearance:cardAppearance, fields:assigned, photo:'/profile.jpg', photoPosition:'20% 70%' },
  },
})));
assert.deepEqual(presentedProfile.appearance, cardAppearance,
  'Profile card must use Professional rows and positions, never a User layout');
assert.deepEqual(presentedProfile.fields, assigned,
  'Profile card data must be the exact Core projection');
assert.equal(presentedProfile.image, '/profile.jpg', 'Profile card photo must match Core');
assert.equal(presentedProfile.imagePosition, '20% 70%', 'Profile photo cropping must match Core');
assert.equal(presentedProfile.data, 'data-global-relationship="tenant-one"',
  'Profile still opens its own contact details');
const presentedSpace = JSON.parse(JSON.stringify(contactCards.contactWorkplaceCard(
  {profile:{name:'Александр',surname:'Профессионал'}},
  {key:'studio-3',name:'Пространство',card:{
    appearance:cardAppearance,fields:assigned,photo:'/studio.jpg',photoPosition:'80% 15%',
  }},
)));
assert.deepEqual(presentedSpace.appearance, cardAppearance,
  'Workplace card must use the exact Professional layout');
assert.deepEqual(presentedSpace.fields, assigned,
  'Workplace fields must not be populated from User guesses');
assert.equal(presentedSpace.image, '/studio.jpg');
assert.equal(presentedSpace.imagePosition, '80% 15%');
assert.equal(presentedSpace.data, 'data-global-contact-workplace="studio-3"',
  'Workplace card still opens its own space');
const savedProfileAppearance = {
  gradient: { from:'#141414', mid:'#555555', to:'#dddddd', angle:120 },
  lines: [{ cells: {
    left: {field:'name',bold:true,color:'#ffffff'},
    right: {field:'profession',align:'right',color:'#ffffff'},
  }}],
};
const profileWithEmptyProjection = JSON.parse(JSON.stringify(contactCards.relationshipCard({
  tenantId:'tenant-incomplete',
  profile: {
    name:'Александр',surname:'Профессионал',profession:'Парикмахер',
    cardAppearance:savedProfileAppearance,
    card:{appearance:{lines:[]},fields:[],photo:'/saved-photo.jpg',photoPosition:'40% 60%'},
  },
})));
assert.deepEqual(profileWithEmptyProjection.appearance, {lines:[]}, 'Explicit blank Professional layout remains blank');
assert.deepEqual(profileWithEmptyProjection.fields, [], 'User cannot fill empty Professional fields from profile facts');
assert.equal(profileWithEmptyProjection.image,'/saved-photo.jpg','Keep the projected Professional photo independently of fields');
const nineEmptyProjectionFields = Array.from({length:9}, (_,index) => ({
  value:index===0?'name':'empty-field-'+index, text:'',
}));
const profileWithNineBlankFields = JSON.parse(JSON.stringify(contactCards.relationshipCard({
  tenantId:'tenant-nine-empty',
  profile:{
    name:'Александр',surname:'Профессионал',profession:'Парикмахер',
    cardAppearance:savedProfileAppearance,
    card:{appearance:savedProfileAppearance,fields:nineEmptyProjectionFields},
  },
})));
assert.deepEqual(profileWithNineBlankFields.fields,nineEmptyProjectionFields,'Projected empty values must not be reconstructed');
const savedSpaceAppearance = {
  lines:[{cells:{center:{field:'workplaceName',color:'#ffffff'}}},
         {cells:{left:{field:'address',color:'#ffffff'}}}],
};
const spaceWithEmptyProjection = JSON.parse(JSON.stringify(contactCards.contactWorkplaceCard(
  {profile:{name:'Александр',surname:'Профессионал'}},
  {key:'space-incomplete',name:'Студия',address:'Москва, Тверская',
    cardAppearance:savedSpaceAppearance,
    card:{appearance:{lines:[]},fields:[],photo:'/space.jpg',photoPosition:'35% 25%'}},
)));
assert.deepEqual(spaceWithEmptyProjection.appearance,{lines:[]},'An intentionally empty workplace overrides its raw profile data');
assert.deepEqual(spaceWithEmptyProjection.fields, [], 'User must not add the public name or address to an empty workplace card');
assert.equal(spaceWithEmptyProjection.imagePosition,'35% 25%');
const spaceWithConfiguredProjection = JSON.parse(JSON.stringify(contactCards.contactWorkplaceCard(
  {profile:{name:'Александр'}},
  {key:'space-projected',name:'Студия',cardAppearance:savedSpaceAppearance,card:{
    appearance:{lines:[{cells:{left:{field:'workplaceName',color:'#00AA00'}}}]},
    fields:[{value:'workplaceName',text:'Название от сервера'}],
    photo:'/space.jpg',photoPosition:'50% 50%',
  }},
)));
assert.equal(spaceWithConfiguredProjection.fields.length,1,
  'Complete Core card projection must remain authoritative and unmodified');
assert.equal(spaceWithConfiguredProjection.fields[0].text,'Название от сервера');
assert.equal(spaceWithConfiguredProjection.appearance.lines[0].cells.left.color,'#00AA00',
  'Correct Professional projection has priority over redundant source appearance');

const withoutDiscount = JSON.parse(JSON.stringify(contactCards.contactWorkplaceCard(
  {profile:{name:'Александр'}},
  {key:'studio-4',card:{
    appearance:cardAppearance,
    fields:assigned.filter(({value})=>value!=='metaLeft'),
    photo:'',photoPosition:'50% 50%',
  }},
)));
assert.equal(withoutDiscount.fields.some(({value})=>value==='metaLeft'), false,
  'User must never add a discount that Professional did not expose');
const presentedAccount = JSON.parse(JSON.stringify(renderProgram({
  type:'personal-account',title:'Личный счёт',
  card:{appearance:cardAppearance,fields:assigned,photo:'/wallet.jpg',photoPosition:'70% 55%'},
})));
assert.deepEqual(presentedAccount.appearance, cardAppearance,
  'Personal account must preserve Professional positions');
assert.deepEqual(presentedAccount.fields, assigned,
  'Personal account must preserve the exact provided values');
assert.equal(presentedAccount.image, '/wallet.jpg');
assert.equal(presentedAccount.data, 'data-global-contact-personal-account',
  'Personal account continues opening its own ledger');
const programWithNineBlankFields = JSON.parse(JSON.stringify(renderProgram({
  type:'deposit',title:'Публичный депозит',balance:1500,
  card:{appearance:cardAppearance,fields:nineEmptyProjectionFields,photo:'/deposit.jpg'},
})));
assert.deepEqual(programWithNineBlankFields.fields,nineEmptyProjectionFields,'Never backfill blank values from the program title or balance');
assert.equal(programWithNineBlankFields.image,'/deposit.jpg', 'Keep the published photo even when no field is filled');
const legacy = JSON.parse(JSON.stringify(renderProgram({type:'deposit', title:'Старый депозит', depositId:'old-1', balance:3000})));
assert.deepEqual(legacy.fields, [], 'No invented program layout or values without a publication');
assert.deepEqual(legacy.appearance, {lines:[]});
assert.equal(legacy.data, 'data-global-contact-deposit="old-1"', 'A blank card still opens its own program');
const blankProgram = JSON.parse(JSON.stringify(renderProgram({
  type:'deposit', title:'Название вне карты', balance:1500, card:{appearance:{lines:[],gradient:cardAppearance.gradient},fields:[],photo:''},
})));
assert.deepEqual(blankProgram.appearance,{lines:[],gradient:cardAppearance.gradient},'Intentional blank keeps its authored background');
assert.deepEqual(blankProgram.fields,[]);
assert.equal(blankProgram.image,'');
console.log('PASS: User follows Professional program card presentation without shifting fields or photos');

// Visibility does not mutate or replace the authored card.
const visibilityStart = accountShell.indexOf('function hasClientDepositCardContent(');
const visibilityEnd = accountShell.indexOf('\nfunction programBelongsToWorkplace(', visibilityStart);
const visibleDeposit = runInNewContext(accountShell.slice(visibilityStart, visibilityEnd) + '\n' + 'hasClientDepositCardContent', {
  normalizeEntityCardAppearance: (value) => ({ lines: value.lines.map((line) => ({
    cells: line.cells || { left: line },
  })) }),
});
const depositWithCard = (appearance, fields, photo) => ({ type:'deposit', card:{appearance,fields,photo} });
assert.equal(visibleDeposit({type:'deposit'}), false);
assert.equal(visibleDeposit(depositWithCard({lines:[]}, [{value:'title',text:'not configured'}], '')), false);
assert.equal(visibleDeposit(depositWithCard({lines:[{field:'title'}]}, [{value:'title',text:'   '}], '')), false);
assert.equal(visibleDeposit(depositWithCard({lines:[{field:'title'}]}, [{value:'title',text:'Published'}], '')), true);
assert.equal(visibleDeposit(depositWithCard({lines:[]}, [], '/published.jpg')), true);
assert.equal(visibleDeposit({type:'personal-account'}), true);
console.log('PASS: no empty deposit placeholder in Overview, contact, or workplace');


const nameStart = accountShell.indexOf('function receiptProfessionalName(');
const nameEnd = accountShell.indexOf('\nfunction visitPlace(', nameStart);
const creatorStart = accountShell.indexOf('function journalReceiptProfileTenant(');
const creatorEnd = accountShell.indexOf('\nfunction historyReceiptContent(', creatorStart);
const receiptCreator = runInNewContext(accountShell.slice(nameStart, nameEnd) + '\n' +
  accountShell.slice(creatorStart, creatorEnd) + '\nhistoryReceiptCreator', {relationshipProfile: (link) => link.profile});
const receiptState = {account:{id:'client'}, relationships:[{tenantId:'tenant',profile:{id:'scheduled',name:'Scheduled',surname:'Provider'}}]};
assert.equal(receiptCreator({tenantId:'tenant',source:'journal',professionalName:'Different appointment provider'}, receiptState), 'Scheduled Provider');
assert.equal(receiptCreator({tenantId:'tenant',source:'journal'}, {relationships:[]}), '');
assert.equal(receiptCreator({tenantId:'other',source:'journal'}, receiptState), '');
assert.equal(receiptCreator({tenantId:'tenant',source:'journal',createdBy:{type:'staff',platformAccountId:'other-staff'}},receiptState), '');
assert.equal(receiptCreator({tenantId:'tenant',source:'journal',createdBy:{type:'profile',profileId:'profile'}}, receiptState), 'Scheduled Provider');
assert.equal(receiptCreator({tenantId:'tenant',source:'journal'}, {...receiptState, relationships:[...receiptState.relationships,...receiptState.relationships]}), '');
assert.equal(receiptCreator({tenantId:'tenant',source:'manual',createdBy:{type:'profile',displayName:'Actual Creator'}}, receiptState), 'Actual Creator');
assert.equal(receiptCreator({tenantId:'tenant',source:'journal'}, receiptState, {source:'journal',actor:{type:'profile',displayName:'Actual Creator'}}), 'Actual Creator');
assert.equal(receiptCreator({tenantId:'tenant',source:'journal',createdBy:{role:'account',accountId:'client'}}, receiptState), '');
assert.equal(receiptCreator({tenantId:'tenant',source:'online-booking'}, receiptState), '');
console.log('PASS: receipt uses the actual actor or the unique linked Professional profile for Journal, never a placeholder');

const detailStart = accountShell.indexOf('async function loadGlobalContactDetail(');
const detailEnd = accountShell.indexOf('\nfunction money(', detailStart);
const visibleAccount = { type: 'personal-account', card: { appearance: { lines: [{ field: 'title' }] }, fields: [{ value: 'title', text: 'Personal account' }] } };
const assignedProgram = { type: 'deposit', depositId: 'original-assignment' };
const staleAccount = { ...visibleAccount, card: { appearance: {}, fields: [] } };
const contactReads = [];
const loadContact = runInNewContext(accountShell.slice(detailStart, detailEnd) + '\nloadGlobalContactDetail', {
  getGlobalAccountContact: async (tenantId) => {
    contactReads.push(tenantId);
    return { tenantId, programs: contactReads.length === 2 ? [assignedProgram, visibleAccount] : contactReads.length === 1 ? [assignedProgram, staleAccount] : [assignedProgram] };
  },
});
const contactState = { relationships: [{ tenantId: 'profile' }, { tenantId: 'other' }] };
const previousDetail = await loadContact(contactState, contactState.relationships[0]);
assert.deepEqual([...previousDetail.programs], [assignedProgram, staleAccount]);
const currentDetail = await loadContact(contactState, previousDetail);
assert.deepEqual([...currentDetail.programs], [assignedProgram, visibleAccount]);
assert.deepEqual(contactReads, ['profile', 'profile']);
assert.equal(contactState.relationships[1].tenantId, 'other');
assert.deepEqual([...(await loadContact(contactState, currentDetail)).programs], [assignedProgram]);
console.log('PASS: reopening a professional reads the current personal-account card and respects later visibility changes');

const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });

try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  page.on('pageerror', (error) => console.error('LOCAL PROFILE JS:', error.message));
  page.on('console', (message) => {
    if (message.type() === 'log' || message.type() === 'error') {
      console.log('LOCAL EDITOR:', message.text());
    }
  });
  page.on('response', (response) => {
    if (response.status() >= 400 && new URL(response.url()).hostname === '127.0.0.1') {
      console.error('LOCAL PROFILE HTTP:', response.status(), response.url());
    }
  });
  const response = await page.goto(base, { waitUntil: 'load', timeout: 25_000 });
  assert.equal(response?.status(), 200, 'Local checked-out User fixture must load');

  const photoSource=accountShell.slice(accountShell.indexOf('const ACCOUNT_PHOTO_LIMIT'),accountShell.indexOf('function accountPhotoOptions'));
  const photoResult=await page.evaluate(async code=>{
    const state={account:{profileData:{photo:'old'}}};let writes=[],receiptMode='ok';
    const funcs=new Function('accountSession','assertAccountSession','accountProfileData','updateGlobalAccount',code+'\nreturn {prepareAccountPhoto,saveAccountPhoto};')(()=>1,()=>{},s=>s.account.profileData,async input=>{writes.push(input.profileData.photo);return{id:'p',profileData:{photo:receiptMode==='ok'?input.profileData.photo:'wrong'}}});
    const canvas=document.createElement('canvas');canvas.width=1800;canvas.height=1200;
    const ctx=canvas.getContext('2d'),pixels=ctx.createImageData(1800,1200);
    let seed=1234567;
    for(let i=0;i<pixels.data.length;i+=4){for(let c=0;c<3;c++){seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;pixels.data[i+c]=seed&255;}pixels.data[i+3]=255;}
    ctx.putImageData(pixels,0,0);
    const large=canvas.toDataURL('image/png'),prepared=await funcs.prepareAccountPhoto(large),decoded=new Image();
    await new Promise((resolve,reject)=>{decoded.onload=resolve;decoded.onerror=reject;decoded.src=prepared});
    const small='data:image/png;base64,abc';const unchanged=(await funcs.prepareAccountPhoto(small))===small;
    receiptMode='bad';let failed=false;try{await funcs.saveAccountPhoto(state,small)}catch{failed=true}
    const preserved=state.account.profileData.photo==='old';
    receiptMode='ok';await funcs.saveAccountPhoto(state,small);const uploaded=state.account.profileData.photo===small;
    await funcs.saveAccountPhoto(state,'');
    return{largeLen:large.length,preparedLen:prepared.length,ratio:decoded.naturalWidth/decoded.naturalHeight,unchanged,failed,preserved,uploaded,removed:state.account.profileData.photo===''};
  },photoSource);
  assert.ok(photoResult.largeLen>5_000_000&&photoResult.preparedLen<=5_000_000);
  assert.ok(Math.abs(photoResult.ratio-1.5)<.01);
  for(const field of ['unchanged','failed','preserved','uploaded','removed'])assert.equal(photoResult[field],true,field);
  console.log('PASS actual image downscale preserves aspect ratio, exact photo receipt and removal');


  const result = await Promise.race([
    page.evaluate(async () => {
    const { v2Shell } = await import('/ui/v2/shell.js');
    const { openAccountPersonalDataZ } = await import('/user/personal-data.js');
    const mount = document.querySelector('#app');
    if (!mount) throw new Error('App root missing');

    mount.innerHTML = v2Shell({
      header: '<header class="v2-header" data-v2-header>ABCD</header>',
      body: '<div>Journal</div>',
    });
    // Actual approved Professional grid: three cells per row. This regression
    // test protects User from silently drawing a blank legacy single-field card.
    const { entityVisualCard } = await import('/ui/cards/entity-card-constructor.js');
    const cardFixture = document.createElement('div');
    cardFixture.innerHTML = entityVisualCard({
      appearance: {
        lines: [{ cells: {
          left: { field:'name', size:'l', color:'#FFFFFF' },
          center: { field:'profession', color:'#AAAAAA' },
          right: { field:'phone', align:'right', color:'#FFFFFF' },
        }}],
      },
      fields: [
        {value:'name',text:'Александр'},
        {value:'profession',text:'Парикмахер'},
        {value:'phone',text:'+79990000000'},
      ],
    });
    mount.appendChild(cardFixture);
    const cardRows = cardFixture.querySelectorAll('.entity-visual-card__row');
    const cardCells = cardFixture.querySelectorAll('.entity-visual-card__cell');
    if (cardRows.length !== 9 || cardCells.length !== 27 ||
        !cardFixture.textContent.includes('Александр') ||
        !cardFixture.textContent.includes('Парикмахер') ||
        !cardFixture.textContent.includes('+79990000000') ||
        getComputedStyle(cardRows[0]).display !== 'grid') {
      throw new Error('User must render the Professional 9x3 card and its visible fields');
    }
    cardFixture.remove();
    // The local fixture does not run the app bootstrap. Mount its one
    // production keyboard controller explicitly after creating the shell.
    await import('/ui/inputs/keyboard-runtime.js');
    const state = {
      account: {
        name: 'Алекс', surname: 'Тест2',
        phone: '+79951111111', email: 'test@example.com',
        profileData: { phones: [], emails: [], telegrams: [], links: [] },
      },
    };
    const layer = openAccountPersonalDataZ(mount, state);
    if (!layer) throw new Error('Shared personal data editor failed to mount');
    // The approved shared Q form keeps compact + controls flush right in
    // each field header. Full-size footer centering must never reach them.
    const compactHeaders = [...layer.querySelectorAll(
      '.profile-editor .array-group__header, .profile-editor .ui-links__header',
    )];
    if (compactHeaders.length !== 4) {
      throw new Error('Profile must retain four existing compact add controls');
    }
    for (const compactHeader of compactHeaders) {
      const control = compactHeader.querySelector('.array-row__add, .ui-links__add');
      if (!control) throw new Error('Missing compact plus control in profile field header');
      const h = compactHeader.getBoundingClientRect();
      const c = control.getBoundingClientRect();
      if (Math.abs(h.right - c.right) > 3) {
        throw new Error('Profile compact + shifted from the right edge of its field header');
      }
      if (!control.classList.contains('ui-compact-control') || control.classList.contains('ui-button')) {
        throw new Error('Compact Profile + must use its own shared control class, not full-size button');
      }
      const style = getComputedStyle(control);
      if (style.marginInlineStart !== '0px' || style.marginInlineEnd !== '0px') {
        throw new Error('Profile compact + inherited full-size action auto margins');
      }
    }
    const input = layer.querySelector('[name="name"]');
    const save = layer.querySelector('[data-account-personal-save]');
    const actions = save?.closest('[data-account-personal-save-slot]');
    if (!input || !actions || !save.closest('[data-v2-q-header]')) throw new Error('Profile field or header Save action missing');

    const initiallyHidden = actions.hasAttribute('data-ui-action-hidden') && getComputedStyle(actions).visibility === 'hidden';
    const app = mount.querySelector('[data-v2-app]');
    const portalSharesApp = layer.v2Portal?.parentElement === app;
    const body = layer.querySelector('[data-v2-q-body]');
    const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
    await frame();
    await frame();
    document.documentElement.classList.add('keyboard-open');
    document.documentElement.style.setProperty('--ui-keyboard-inset', '350px');
    await frame();
    body.scrollTop = 90;
    const beforeSave = { height: body.scrollHeight, top: body.scrollTop };
    input.value = 'Александр';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await frame();
    await frame();
    const afterSave = { height: body.scrollHeight, top: body.scrollTop };
    body.scrollTop += 60;
    const scrollAfterSave = body.scrollTop;
    const visibleAfterEdit = !actions.hasAttribute('data-ui-action-hidden') && getComputedStyle(actions).visibility === 'visible';

    const box = (node) => {
      const rect = node.getBoundingClientRect();
      return { top: rect.top, bottom: rect.bottom };
    };
    const header = mount.querySelector('[data-v2-header]');
    const q = layer.querySelector('.v2-layer--standard');
    const atRest = { header: box(header), q: box(q) };

    const whileTyping = { header: box(header), q: box(q) };

    document.documentElement.classList.remove('keyboard-open');
    document.documentElement.style.setProperty('--ui-keyboard-inset', '0px');
    const afterClose = { header: box(header), q: box(q), save: box(save) };

    // Simulate native WebKit visual viewport panning while the keyboard is
    // open. Visually fixed means layout top MINUS viewport offset is stable.
    input.focus({ preventScroll: true });
    const vv = window.visualViewport;
    const originalHeight = vv.height;
    const panBy = 117;
    Object.defineProperty(vv, 'height', { configurable: true, value: originalHeight - 300 });
    Object.defineProperty(vv, 'offsetTop', { configurable: true, value: panBy });
    // WebKit can delay scroll events until panning has finished. The shared
    // focus-time monitor must catch the visual offset without an event.
    await frame();
    await frame();
    const pan = {
      header: box(header), q: box(q),
      compensation: getComputedStyle(document.documentElement).getPropertyValue('--ui-visual-top').trim(),
    };
    // WebKit may blur the final input while the keyboard is still visible.
    // Its temporary viewport height must NOT become the new Z/Q height.
    const baseline = getComputedStyle(document.documentElement).getPropertyValue('--app-stable-vh').trim();
    input.blur();
    await frame();
    await frame();
    const afterBlur = {
      stableHeight: getComputedStyle(document.documentElement).getPropertyValue('--app-stable-vh').trim(),
      inset: getComputedStyle(document.documentElement).getPropertyValue('--ui-keyboard-inset').trim(),
      keyboardOpen: document.documentElement.classList.contains('keyboard-open'),
      header: box(header), q: box(q),
    };
    delete vv.height;
    delete vv.offsetTop;
    vv.dispatchEvent(new Event('resize'));
    await frame();
    layer.v2Close?.();

    return {
      initiallyHidden, visibleAfterEdit, portalSharesApp,
      beforeSave, afterSave, scrollAfterSave,
      atRest, whileTyping, afterClose, pan, panBy, afterBlur, baseline,
    };
  }),
    new Promise((_, reject) => setTimeout(() => reject(new Error('Local profile browser fixture timed out after 25s')), 25_000)),
  ]);

  assert.equal(result.initiallyHidden, true, 'Pristine profile must preserve approved hidden-save rule');
  assert.equal(result.visibleAfterEdit, true, 'Save must appear after editing the name');
  assert.equal(result.portalSharesApp, true, 'Q portal must be within the app, not a separately fixed body overlay');
  assert.ok(Math.abs(result.afterSave.height - result.beforeSave.height) <= 1,
    `Revealing Save must not change editor scrollHeight: ${JSON.stringify({ before: result.beforeSave, after: result.afterSave })}`);
  assert.ok(Math.abs(result.afterSave.top - result.beforeSave.top) <= 1,
    'Revealing Save must not jump scroll position');
  assert.ok(result.scrollAfterSave > result.afterSave.top + 10,
    'Editor must remain scrollable after Save appears while keyboard is open');
  const near = (a, b, name) => assert.ok(Math.abs(a - b) <= 1, `${name}: ${a} vs ${b}`);
  near(result.atRest.header.top, result.whileTyping.header.top, 'H must not jump on typing');
  near(result.atRest.q.top, result.whileTyping.q.top, 'Q top must not jump on typing');
  near(result.atRest.q.top, result.afterClose.q.top, 'Q must return to original position');
  assert.equal(result.pan.compensation, `${result.panBy}px`, 'Viewport offset must be compensated at app root');
  near(result.pan.header.top - result.panBy, result.afterClose.header.top, 'H stays fixed in visual viewport');
  near(result.pan.q.top - result.panBy, result.afterClose.q.top, 'Q stays fixed in visual viewport');
  assert.equal(result.afterBlur.stableHeight, result.baseline, 'Blur while keyboard remains cannot shrink app shell');
  assert.equal(result.afterBlur.keyboardOpen, true, 'Keep keyboard geometry until visible viewport recovers');
  assert.equal(result.afterBlur.inset, '300px', 'Keep keyboard work-area inset after blur');
  near(result.afterBlur.q.bottom, result.pan.q.bottom, 'Q bottom stays anchored through final-field blur');
  assert.ok(result.afterClose.save.top >= 0 && result.afterClose.save.bottom <= 844,
    `Save must be visible without scrolling when keyboard closes: ${JSON.stringify(result.afterClose.save)}`);

  console.log('PASS: local staging profile has app-owned Q, stable Save, and fixed visual viewport anchors');
  // Real editor matrix: use the actual event, note, and record creation
  // modules. All surfaces must use the shared Q/Z/X work area, never an
  // independently scrolling form specific to one editor.
  const editorCases = await Promise.race([
    page.evaluate(async () => {
      const [{ openUserEventView }, { openUserNoteView },
        { createUserEventFlow }, { createUserNoteFlow }, { openSharedPasswordAction }] = await Promise.all([
        import('/user/event-view.js'),
        import('/user/note-view.js'),
        import('/user/event-create.js'),
        import('/user/note-create.js'),
        import('/ui/profile/index.js'),
      ]);
      console.log('Editor matrix modules imported');
      const app = document.querySelector('[data-v2-app]');
      const z = app?.querySelector('[data-v2-front] > [data-v2-z]');
      const zBody = z?.querySelector(':scope > [data-v2-z-body]');
      if (!app || !zBody) throw new Error('Shared Z editor fixture missing');
      const html = document.documentElement;
      const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
      const results = [];
      const record = (name, mode, layer, actionSelector, nestedSelector = '') => {
        const surface = mode === 'x' ? layer.querySelector('.v2-layer--bottom')
          : mode === 'q' ? layer.querySelector('.v2-layer--standard') : z;
        const scroller = mode === 'x' ? surface : mode === 'q'
          ? layer.querySelector('[data-v2-q-body]') : zBody;
        const action = mode === 'z' ? z.querySelector(actionSelector) : layer.querySelector(actionSelector);
        const nested = nestedSelector ? layer.querySelector(nestedSelector) : null;
        if (!surface || !scroller || !action) throw new Error(name + ': missing surface, work area or action');
        if (mode !== 'x' && !action.closest('[data-v2-q-header], [data-v2-z-header]')) throw new Error(name + ': action must be in the fixed header');
        const modalPortal = mode === 'z' || layer.v2Portal?.parentElement === app;
        const nestedOverflow = nested ? getComputedStyle(nested).overflowY : 'none';
        // Measure the settled X frame, not the one-time entrance animation.
        surface.style.animation = 'none';
        const geometry = () => {
          const rect = surface.getBoundingClientRect();
          return { top: rect.top, bottom: rect.bottom, height: rect.height,
            header: app.querySelector('[data-v2-header]').getBoundingClientRect().top };
        };
        const before = geometry();
        html.classList.add('keyboard-open');
        html.style.setProperty('--ui-keyboard-inset', '360px');
        const after = geometry();
        const scrollCapacity = scroller.scrollHeight - scroller.clientHeight;
        const initial = scroller.scrollTop;
        scroller.scrollTop = scroller.scrollHeight + 500;
        const end = scroller.scrollTop;
        html.classList.remove('keyboard-open');
        html.style.setProperty('--ui-keyboard-inset', '0px');
        const save = action.getBoundingClientRect();
        const visible = save.height > 0 && save.top >= 0 && save.bottom <= 844;
        const result = { name, mode, modalPortal, nestedOverflow, before, after,
          scrollCapacity, initial, end, saveVisibleAfterClose: visible,
          scrollElement: scroller.getAttribute('data-v2-q-body') !== null ? 'Q'
            : scroller.getAttribute('data-v2-z-body') !== null ? 'Z' : 'X' };
        results.push(result);
      };
      const event = { id: 'editor-test-event', date: '2026-11-06',
        from: '11:00', to: '12:30', title: 'Событие', description: 'Проверка описания' };
      const eventActions = { read: () => event, update: async () => event, remove: async () => true, create: async () => event };
      console.log('Checking event Q');
      const eventLayer = openUserEventView(event, { eventActions });
      if (!eventLayer) throw new Error('Real event editor did not open');
      const shortPaper = eventLayer.querySelector('.note-sticker--event');
      if (!shortPaper || shortPaper.querySelector('.note-sticker__tape')) {
        throw new Error('Event preview must be one paper sticker without tape');
      }
      if (eventLayer.querySelector('[data-v2-q-header-content] :is(h1,h2,h3,[role="heading"])')?.textContent?.trim()) {
        throw new Error('Event Q must not repeat a visible outer "Событие" heading');
      }
      if (getComputedStyle(shortPaper).borderTopLeftRadius !== '0px') {
        throw new Error('Event paper sticker must have square 90-degree corners');
      }
      const shortRect = shortPaper.getBoundingClientRect();
      event.description = 'Подробное описание события. '.repeat(260);
      eventLayer.querySelector('[data-user-event-edit]')?.click();
      eventLayer.querySelector('[data-user-event-cancel]')?.click();
      const longPaper = eventLayer.querySelector('.note-sticker--event');
      const longText = longPaper?.querySelector('.note-sticker__text');
      const longRect = longPaper?.getBoundingClientRect();
      if (!longPaper || !longText || !longRect) throw new Error('Long event paper is missing');
      if (Math.abs(shortRect.width - longRect.width) > 1 || longRect.height <= shortRect.height ||
          longRect.height > 461 || longText.scrollHeight <= longText.clientHeight) {
        throw new Error('Event preview must keep its width, grow vertically and scroll long text: ' +
          JSON.stringify({ short: shortRect.height, long: longRect.height,
            shortWidth: shortRect.width, longWidth: longRect.width,
            textScroll: longText.scrollHeight, textClient: longText.clientHeight }));
      }
      const deleteTop = eventLayer.querySelector('[data-user-event-delete]')?.getBoundingClientRect().top;
      const editBottom = eventLayer.querySelector('[data-user-event-edit]')?.getBoundingClientRect().bottom;
      if (!Number.isFinite(deleteTop) || longRect.bottom > deleteTop - 10 ||
          !Number.isFinite(editBottom) || editBottom > longRect.top) {
        throw new Error('Event paper must sit between header Edit and bottom Delete');
      }
      longText.scrollTop = longText.scrollHeight;
      if (longText.scrollTop <= 0) throw new Error('Long event text must scroll inside paper');
      eventLayer.querySelector('[data-user-event-edit]')?.click();
      record('Изменение события', 'q', eventLayer, '[type="submit"]');
      eventLayer.v2Close?.();

      const note = { id: 'editor-test-note', date: '2026-11-06', title: 'Заметка',
        text: 'Проверка содержимого', context: { scope: 'account' } };
      const noteActions = { read: () => note, update: async () => note, remove: async () => true, create: async () => note };
      console.log('Checking note Q');
      const noteLayer = openUserNoteView(note, { noteActions });
      if (!noteLayer) throw new Error('Real note editor did not open');
      noteLayer.querySelector('[data-user-note-edit]')?.click();
      record('Изменение заметки', 'q', noteLayer, '[data-user-note-save]');
      noteLayer.v2Close?.();

      console.log('Checking Journal event X');
      const journalEvent = createUserEventFlow({ journalLayout: true, date: '2026-11-06', eventActions });
      if (!journalEvent) throw new Error('Journal event creation did not open');
      record('Создание события в Журнале', 'x', journalEvent.layer, '[data-user-event-create-submit]');
      journalEvent.close();

      console.log('Checking inline note Z');
      const inlineNote = createUserNoteFlow({ surfaceRoot: z, bodyRoot: zBody, date: '2026-11-06', noteActions });
      if (!inlineNote) throw new Error('Inline note creation did not open');
      if (inlineNote.layer.querySelector('[data-record-creation-title]')) throw new Error('Note form owns its heading');
      record('Создание заметки в Журнале', 'z', inlineNote.layer,
        '[data-user-note-create-submit]', '.record-creation-flow__body');
      inlineNote.close();

      console.log('Checking Overview event X');
      const overviewEvent = createUserEventFlow({ date: '2026-11-06', eventActions });
      if (!overviewEvent) throw new Error('Overview event creation did not open');
      record('Создание события в Обзоре', 'x', overviewEvent.layer, '[data-user-event-create-submit]');
      overviewEvent.close();

      console.log('Checking password X');
      const passwordLayer = openSharedPasswordAction({ onSubmit: async () => {} });
      if (!passwordLayer) throw new Error('Real password X editor did not open');
      record('Изменение пароля', 'x', passwordLayer, '[type="submit"]');
      passwordLayer.v2Close?.();
      await frame();
      return results;
    }),
    new Promise((_, reject) => setTimeout(() => reject(new Error('Editor matrix did not finish in 25s')), 25_000)),
  ]);

  for (const item of editorCases) {
    assert.equal(item.modalPortal, true, item.name + ': modal must share application root');
    assert.equal(item.nestedOverflow, item.nestedOverflow === 'none' ? 'none' : 'visible',
      item.name + ': no second nested scrolling controller');
    if (item.mode === 'x') {
      near(item.after.bottom, item.before.bottom, item.name + ': X white surface must stay attached to bottom');
      assert.ok(item.after.top >= 0, item.name + ': X must stay below top stop');
      assert.ok(item.after.height >= item.before.height, item.name + ': X white surface extends beneath keyboard');
    } else {
      near(item.before.top, item.after.top, item.name + ': Z/Q surface must not shift with keyboard');
    }
    near(item.before.header, item.after.header, item.name + ': ABCD must remain stationary');
    assert.ok(item.scrollCapacity >= 0, item.name + ': work area scroll geometry is invalid');
    assert.ok(item.end <= item.scrollCapacity + 1, item.name + ': scrolling must stop at content');
    assert.equal(item.saveVisibleAfterClose, true, item.name + ': action must be visible after keyboard closes');
  }
  assert.deepEqual(editorCases.map((item) => item.scrollElement), ['Q', 'Q', 'X', 'Z', 'X', 'X']);

  // One shared 290 × 200 record mini-card, with fixed identity/time header and total footer:
  // workplace, date+time, each selected service and its prepared price,
  // duration replacing the footer label, total replacing the footer amount.
  const recordCardCheck = await page.evaluate(async () => {
    const [{ recordMiniCard }, { recordProcedurePriceText, recordSelectionQuote }] = await Promise.all([
      import('/ui/record/runtime.js'),
      import('/core/record/availability.js'),
    ]);
    const workplaceKey = 'salon';
    const raw = [
      { name: 'Укладка', duration: 30, workplaces: [
        { workplaceId: workplaceKey, price: { minimum: 1500, variable: true, free: false } },
      ] },
      { name: 'Стрижка', duration: 60, workplaces: [
        { workplaceId: workplaceKey, price: { minimum: 2000, variable: false, free: false } },
      ] },
    ];
    const selected = raw.map((item) => ({
      raw: item, name: item.name, duration: item.duration,
      priceText: recordProcedurePriceText(item, workplaceKey),
    }));
    const quote = recordSelectionQuote(selected, workplaceKey);
    const host = document.createElement('div');
    host.style.cssText = 'position:absolute;top:110px;left:18px;width:340px;';
    host.innerHTML = `
      <div id="history-example">${recordMiniCard({
        date: '07.11.26', from: '12:00',
        procedures: selected, total: '3 500 ₽',
        interactive: true, data: 'data-record-history',
        compactAction: { label: '↻', data: 'data-record-repeat' },
      })}</div>
      <div id="confirmation-example">${recordMiniCard({
        confirmation: true, workplace: 'Бьюти тория',
        date: '07.11.26', from: '12:00', identity: '3 Анна Униченко', phone: '+7 985 729-65-32',
        procedures: selected, duration: '1 ч 30 мин',
        total: quote.totalText,
      })}</div>
      <div id="long-confirmation-example">${recordMiniCard({
        confirmation: true, workplace: 'Бьюти тория',
        date: '14.11.26', from: '12:00–14:00',
        identity: '123456789 Анна-Мария Константиновна Великокняжеская-Николаевская',
        phone: '+7 985 729-65-32',
        discount: 'Скидка: 10% · 800 ₽',
        procedures: Array.from({ length: 12 }, (_, i) => ({
          name: 'Процедура ' + i, priceText: 'от 1 500 ₽',
        })),
        duration: '6 ч', total: 'от 18 000 ₽',
      })}</div>`;
    document.body.append(host);
    const history = host.querySelector('#history-example .record-summary-mini-card');
    const confirmation = host.querySelector('#confirmation-example .record-summary-mini-card');
    const longCard = host.querySelector('#long-confirmation-example .record-summary-mini-card');
    const longCenter = longCard.querySelector('.mini-card__record-center');
    const pairs = [...confirmation.querySelectorAll('.mini-card__line--pair')].map((row) => ({
      name: row.querySelector('.mini-card__line-text')?.textContent,
      price: row.querySelector('.mini-card__line-right')?.textContent,
    }));
    const result = {
      sameGeometry: Boolean(history && confirmation && longCard)
        && history.getBoundingClientRect().width === confirmation.getBoundingClientRect().width
        && history.getBoundingClientRect().height === confirmation.getBoundingClientRect().height
        && getComputedStyle(history).borderRadius === getComputedStyle(confirmation).borderRadius,
      priceLabels: selected.map((item) => item.priceText),
      quote: quote.totalText,
      quoteDuration: quote.durationMinutes,
      historyLabel: history.querySelector('.mini-card__record-duration')?.textContent,
      workplace: confirmation.querySelector('.mini-card__record-workplace')?.textContent,
      moment: confirmation.querySelector('.mini-card__record-moment')?.textContent,
      pairs,
      footerLabel: confirmation.querySelector('.mini-card__record-duration')?.textContent,
      footerTotal: confirmation.querySelector('.mini-card__record-total')?.textContent,
      confirmationRepeat: Boolean(confirmation.querySelector('.mini-card__record-action--right')),
      historyRepeat: Boolean(history.querySelector('.mini-card__record-action--right')),
      outsideList: Boolean(host.querySelector('.list-entry,.read-only-sheet')),
      longScroll: longCenter.scrollHeight > longCenter.clientHeight,
      longCenterUsable: longCenter.clientHeight >= 20,
      longIdentityFits: (() => {
        const identity = longCard.querySelector('.mini-card__record-identity');
        const lines = identity.getBoundingClientRect().height / 14;
        return lines >= 2 && lines <= 4 && identity.scrollHeight <= identity.clientHeight + 1;
      })(),
      longTimeFits: (() => {
        const time = longCard.querySelector('.mini-card__record-moment');
        return time.scrollWidth <= time.clientWidth + 1
          && getComputedStyle(time).whiteSpace === 'nowrap';
      })(),
      longService: longCard.textContent.includes('Процедура 11'),
      exactSize: confirmation.getBoundingClientRect().width === 290
        && confirmation.getBoundingClientRect().height === 200,
      fixedZones: ['head', 'center', 'footer'].every((zone) =>
        Boolean(longCard.querySelector('.mini-card__record-' + zone))),
      fixedFooter: longCard.querySelector('.mini-card__record-footer')?.parentElement === longCard,
      timeNoWrap: getComputedStyle(confirmation.querySelector('.mini-card__record-moment')).whiteSpace === 'nowrap',
      identity: confirmation.querySelector('.mini-card__record-identity')?.textContent,
      phone: confirmation.querySelector('.mini-card__record-phone')?.textContent,
    };
    host.remove();
    return result;
  });
  assert.equal(recordCardCheck.sameGeometry, true, 'History and confirmation preserve the same mini-card UI');
  assert.equal(recordCardCheck.exactSize, true, 'Record mini-card must be exactly 290 × 200');
  assert.equal(recordCardCheck.fixedZones && recordCardCheck.fixedFooter, true,
    'Only the centre scrolls: header and totals stay fixed');
  assert.equal(recordCardCheck.timeNoWrap, true, 'Record date and time must never wrap');
  assert.equal(recordCardCheck.longIdentityFits && recordCardCheck.longTimeFits, true,
    'Long UEI, name and full time range must fit fixed Record header without clipping');
  assert.equal(recordCardCheck.longCenterUsable, true,
    'Long fixed header and discount cannot collapse the scrolling service area');
  assert.equal(recordCardCheck.identity, '3 Анна Униченко');
  assert.equal(recordCardCheck.phone, '+7 985 729-65-32');
  // Intl.NumberFormat uses NBSP for Russian thousands grouping.
  // Compare display text after normalizing Unicode spacing only.
  const spaces = (value) => String(value).replace(/[\u00a0\u202f]/g, ' ');
  assert.deepEqual(recordCardCheck.priceLabels.map(spaces), ['от 1 500 ₽', '2 000 ₽']);
  assert.equal(spaces(recordCardCheck.quote), 'от 3 500 ₽');
  assert.equal(recordCardCheck.quoteDuration, 90);
  assert.equal(recordCardCheck.historyLabel, 'Стоимость', 'History layout remains unchanged');
  assert.equal(recordCardCheck.workplace, 'Бьюти тория');
  assert.equal(recordCardCheck.moment, '07.11.26 · 12:00');
  assert.deepEqual(recordCardCheck.pairs.map((row) => ({
    name: row.name, price: spaces(row.price),
  })), [
    { name: 'Укладка', price: 'от 1 500 ₽' },
    { name: 'Стрижка', price: '2 000 ₽' },
  ]);
  assert.equal(recordCardCheck.footerLabel, '1 ч 30 мин');
  assert.equal(spaces(recordCardCheck.footerTotal), 'от 3 500 ₽');
  assert.equal(recordCardCheck.confirmationRepeat, false);
  assert.equal(recordCardCheck.historyRepeat, true);
  assert.equal(recordCardCheck.outsideList, false, 'No external V2 list');
  assert.ok(recordCardCheck.longScroll && recordCardCheck.longService,
    'Multiple services remain inside a scrollable mini-card');
  console.log('PASS: confirmation lists workplace, time, exact/от prices, duration and total inside the shared mini-card');

  // Shared document rail: dragging horizontally must never dismiss or move Q.
  // Technical document: a centered floating paper, fixed X, scroll only text.
  const docsPage = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  try {
    const loaded = await docsPage.goto(base, { waitUntil: 'load', timeout: 25_000 });
    assert.equal(loaded?.status(), 200, 'Document fixture loads');
    const mounted = await docsPage.evaluate(async () => {
      const { v2Shell } = await import('/ui/v2/shell.js');
      const { modal, mountModal } = await import('/ui/modals/index.js');
      const { documentTiles, documentTile } = await import('/ui/documents/index.js');
      const host = document.querySelector('#app');
      host.innerHTML = v2Shell({ header:'<header class="v2-header" data-v2-header>ABCD</header>', body:'Documents' });
      const rail = documentTiles([
        documentTile({ title:'Условия использования учётной записи', version:1, meta:'21.09.26' }),
        documentTile({ title:'Политика обработки персональных данных', version:1 }),
      ], { layout:'rail' });
      const layer = mountModal(document.body, modal('<div class="v2-section">' + rail + '</div>', { variant:'q', title:'Документы / Уведомления' }));
      return {
        open: Boolean(layer?.isConnected),
        protectedRail: Boolean(layer?.querySelector('[data-document-layout="rail"][data-v2-horizontal-rail]')),
        date: layer?.querySelector('.document-tile__meta')?.textContent?.trim(),
      };
    });
    assert.ok(mounted.open && mounted.protectedRail, 'Document rail must own the horizontal gesture inside Q');
    assert.equal(mounted.date, '21.09.26');
    // A real user begins interacting after the standard Q entrance settles.
    await docsPage.waitForTimeout(320);
    const railBox = await docsPage.locator('[data-document-layout="rail"]').boundingBox();
    assert.ok(railBox, 'Document rail is visible');
    const initialQ = await docsPage.locator('.v2-layer--standard').boundingBox();
    await docsPage.evaluate(() => {
      const rail = document.querySelector('[data-document-layout="rail"]');
      rail.scrollLeft = 90;
    });
    await docsPage.mouse.move(railBox.x + 100, railBox.y + railBox.height / 2);
    await docsPage.mouse.down();
    await docsPage.mouse.move(railBox.x + 210, railBox.y + railBox.height / 2, { steps: 9 });
    await docsPage.mouse.up();
    await docsPage.waitForTimeout(210);
    const countQ = await docsPage.locator('.v2-layer--standard').count();
    assert.equal(countQ, 1, 'Horizontal rail swipe must not dismiss the containing Q');
    const qAfter = await docsPage.locator('.v2-layer--standard').boundingBox();
    assert.ok(Math.abs(qAfter.x - initialQ.x) <= 1, 'Horizontal rail swipe must not translate Q');
    assert.ok(!await docsPage.locator('.v2-layer--standard').evaluate((node) => node.classList.contains('is-dragging')),
      'Q cannot retain drag state after document rail swipe');

    const viewer = await docsPage.evaluate(async () => {
      const { openDocumentViewer } = await import('/ui/documents/index.js');
      const layer = openDocumentViewer({
        title:'Условия использования учётной записи',
        version:1,
        content: ('Текст длинного юридического документа. '.repeat(30) + '\\n\\n').repeat(26),
      });
      return Boolean(layer?.querySelector('.document-viewer__content'));
    });
    assert.equal(viewer, true, 'Technical document viewer must open');
    await docsPage.waitForTimeout(250);
    const sheet = docsPage.locator('.document-viewer-sheet');
    const paper = await sheet.boundingBox();
    const close = await docsPage.locator('.document-viewer-sheet [data-modal-close]').boundingBox();
    assert.ok(paper && close && paper.x > 20 && paper.y > 20 &&
      paper.x + paper.width < 390 - 20 && paper.y + paper.height < 844 - 20,
      'H background must remain visible on all four sides of technical paper');
    const beforeScroll = await docsPage.locator('.document-viewer-sheet').evaluate((paperEl) => {
      const scroller = paperEl.querySelector('.v2-layer__technical-body');
      const documentContent = paperEl.querySelector('.document-viewer__content');
      const pageContent = paperEl.querySelector('.document-page');
      return {
        visible:scroller.clientHeight, total:scroller.scrollHeight,
        sheetColor:getComputedStyle(paperEl).backgroundColor,
        contentColor:getComputedStyle(documentContent).backgroundColor,
        pageColor:getComputedStyle(pageContent).backgroundColor,
        contentOverflow:getComputedStyle(documentContent).overflowY,
        bodyOverflow:getComputedStyle(scroller).overflowY,
      };
    });
    assert.ok(beforeScroll.total > beforeScroll.visible + 100,
      'The shared technical body must be the only long-document scroller');
    assert.equal(beforeScroll.sheetColor, 'rgb(255, 255, 255)', 'One unified white technical paper');
    assert.equal(beforeScroll.contentColor, 'rgba(0, 0, 0, 0)', 'No second opaque document surface');
    assert.equal(beforeScroll.pageColor, 'rgba(0, 0, 0, 0)', 'No nested white paper inside paper');
    assert.equal(beforeScroll.contentOverflow, 'visible', 'No duplicate document scroll controller');
    assert.equal(beforeScroll.bodyOverflow, 'auto', 'Shared technical body owns scrolling');
    await docsPage.locator('.document-viewer-sheet .v2-layer__technical-body').evaluate((element) => {
      element.scrollTop = 550;
    });
    const afterScroll = await docsPage.locator('.document-viewer-sheet').evaluate((paperEl) => ({
      sharedTop: paperEl.querySelector('.v2-layer__technical-body').scrollTop,
      innerTop: paperEl.querySelector('.document-viewer__content').scrollTop,
    }));
    const paperAfter = await sheet.boundingBox();
    const closeAfter = await docsPage.locator('.document-viewer-sheet [data-modal-close]').boundingBox();
    assert.ok(afterScroll.sharedTop > 300, 'Only shared technical body scrolls');
    assert.equal(afterScroll.innerTop, 0, 'Nested document never becomes its own scroller');
    assert.ok(Math.abs(paperAfter.y - paper.y) <= 1 && Math.abs(paperAfter.height - paper.height) <= 1,
      'Document paper stays fixed while content scrolls');
    assert.ok(Math.abs(closeAfter.y - close.y) <= 1,
      'Technical X stays anchored while content scrolls');
    await docsPage.locator('.document-viewer-sheet [data-modal-close]').click();
    assert.equal(await docsPage.locator('.document-viewer-sheet').count(), 0, 'Document close still works');

    // Every technical modal must obey the same H/paper/X geometry, even when
    // its content does not come from the Documents feature.
    await docsPage.evaluate(async () => {
      const { modal, mountModal } = await import('/ui/modals/index.js');
      mountModal(document.body, modal(
        '<div style="height:1500px">Generic technical information</div>',
        { variant:'technical', title:'Technical smoke' },
      ));
    });
    await docsPage.waitForTimeout(220);
    const genericPaper = docsPage.locator('.v2-layer--technical:not(.document-viewer-sheet)');
    const genericRect = await genericPaper.boundingBox();
    const genericClose = await genericPaper.locator('[data-modal-close]').boundingBox();
    const genericMetrics = await genericPaper.locator('.v2-layer__technical-body').evaluate((el) => ({
      visible:el.clientHeight, total:el.scrollHeight, scrollTop:el.scrollTop,
    }));
    assert.ok(genericRect && genericRect.x>20 && genericRect.y>20 &&
      genericRect.x+genericRect.width<370 && genericRect.y+genericRect.height<824,
      'Every technical modal must float with H visible on four sides');
    assert.ok(genericMetrics.total > genericMetrics.visible + 100,
      'Every technical modal must scroll its own content');
    await genericPaper.locator('.v2-layer__technical-body').evaluate((el) => { el.scrollTop=470; });
    const genericAfter = await genericPaper.boundingBox();
    const genericCloseAfter = await genericPaper.locator('[data-modal-close]').boundingBox();
    assert.ok(Math.abs(genericAfter.y-genericRect.y)<=1 &&
      Math.abs(genericCloseAfter.y-genericClose.y)<=1,
      'Generic technical paper and X must remain fixed when text scrolls');
    await genericPaper.locator('[data-modal-close]').click();

    // Z owns its dismissal swipe outside rails, but NEVER inside any shared
    // horizontal rail. This is one rule for Z and Q, not document CSS.
    const zTestReady = await docsPage.evaluate(async () => {
      document.querySelector('[data-v2-q="true"]')?.v2Close?.();
      const { initV2Swipe } = await import('/ui/v2/swipe.js');
      const { documentTiles, documentTile } = await import('/ui/documents/index.js');
      const z = document.querySelector('[data-v2-z]');
      const zBody = z.querySelector('[data-v2-z-body]');
      zBody.innerHTML = documentTiles([
        documentTile({ title:'Документ первый', version:1 }),
        documentTile({ title:'Документ второй', version:1 }),
      ], { layout:'rail' });
      window.__zSwipes = 0;
      window.__zSwipeDispose = initV2Swipe(z, {
        onLeft: () => { window.__zSwipes += 1; },
        edgeWidth:390, revealDeck:false,
      });
      return Boolean(zBody.querySelector('[data-v2-horizontal-rail]'));
    });
    assert.equal(zTestReady, true, 'Z fixture must use shared horizontal rail');
    const zRail = await docsPage.locator('[data-v2-z-body] [data-v2-horizontal-rail]').boundingBox();
    assert.ok(zRail, 'Z horizontal rail must render');
    await docsPage.mouse.move(zRail.x+185, zRail.y+zRail.height/2);
    await docsPage.mouse.down();
    await docsPage.mouse.move(zRail.x+85, zRail.y+zRail.height/2, { steps:8 });
    await docsPage.mouse.up();
    assert.equal(await docsPage.evaluate(() => window.__zSwipes), 0,
      'Horizontal scrolling inside Z may not trigger a Z-dismissal swipe');
    await docsPage.mouse.move(280, 560);
    await docsPage.mouse.down();
    await docsPage.mouse.move(170, 560, { steps:8 });
    await docsPage.mouse.up();
    assert.equal(await docsPage.evaluate(() => window.__zSwipes), 1,
      'Z dismissal swipe must still work OUTSIDE horizontal rails');
    await docsPage.evaluate(() => window.__zSwipeDispose?.());

    const accountSource = await readFile(resolve(root, 'user/account-shell.js'), 'utf8');
    assert.ok(accountSource.includes('platformState?.acceptedAt') && accountSource.includes('meta: platformAccepted && acceptedDate'),
      'Account documents must expose their actual server-recorded consent date');
    console.log('PASS: document rail scroll does not move Q; consent date; bounded H technical paper and fixed X');
  } finally {
    await docsPage.close();
  }

  console.log('PASS: all six real User editor flows keep Z/Q fixed and X white to bottom during keyboard');

} finally {
  await browser.close();
  server.closeAllConnections();
  await new Promise((resolveClose) => server.close(resolveClose));
}
