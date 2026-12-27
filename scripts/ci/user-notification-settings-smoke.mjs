import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { chromium } from 'playwright';

// Real profile/contact-owned User notification X, document X and shared Q/CSS; API responses are controlled.
const root=process.cwd();
const html=await readFile('index.html','utf8');
const styles=[...html.matchAll(/<link\s+rel="stylesheet"\s+href="([^"]+)"/g)].map(x=>x[1]);
const fixture=`<!doctype html><html><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
${styles.map(x=>`<link rel="stylesheet" href="/${x}">`).join('')}
</head><body><div id="app" class="app-shell"></div></body></html>`;
const mime={'.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8'};
const server=createServer(async(req,res)=>{
  const pathname=new URL(req.url||'/','http://127.0.0.1').pathname;
  if(pathname==='/__email_settings_smoke__'){
    res.setHeader('Content-Type','text/html; charset=utf-8');
    res.end(fixture);return;
  }
  const file=resolve(root,`.${decodeURIComponent(pathname)}`);
  if(!file.startsWith(root+sep)){res.writeHead(403).end();return}
  try{
    const data=await readFile(file);
    res.setHeader('Content-Type',mime[extname(file)]||'application/octet-stream');
    res.end(data);
  }catch{res.writeHead(404).end()}
});
await new Promise(done=>server.listen(0,'127.0.0.1',done));
const base=`http://127.0.0.1:${server.address().port}/__email_settings_smoke__`;
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});

try{
  for(const verified of [true,false]){
    const page=await browser.newPage({viewport:{width:320,height:730},serviceWorkers:'block'});
    const errors=[];
    let verificationCalls=0;
    let emailPreferenceCalls=0;
    page.on('pageerror',e=>errors.push(e.message));
    await page.goto(base,{waitUntil:'load',timeout:25000});
    await page.evaluate(()=>localStorage.setItem('user.account.token','test-session'));
    await page.route('**/account/email-verification/status',async(route)=>{
      verificationCalls++;
      await route.fulfill({status:200,contentType:'application/json',
        body:JSON.stringify({email:'fixture@example.com',verified})});
    });
    await page.route('**/account/notification-settings',async(route)=>{
      emailPreferenceCalls++;
      await route.fulfill({status:500,contentType:'application/json',body:'{"error":"obsolete API"}'});
    });
    await page.route('**/account/platform-state',route=>route.fulfill({
      status:200,contentType:'application/json',
      body:'{"accepted":true,"acceptedVersion":1,"document":{"key":"account-terms","title":"Условия","version":1,"content":"Тестовые условия"}}'}));
    await page.route('**/account/push/config',route=>route.fulfill({
      status:200,contentType:'application/json',body:'{"enabled":false,"publicKey":""}'}));
    const professionals=Array.from({length:24},(_,i)=>({tenantId:'pro-'+i,profile:{name:'Профессионал '+i,uei:'000'+i}}));
    const json=(route,data)=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data)});
    await page.route('**/account/contacts',route=>json(route,professionals));
    await page.route('**/account/contacts/*/messenger/conversations?**',route=>json(route,[]));
    await page.route('**/account/support',route=>json(route,{id:'support',title:'Поддержка',body:'',lastMessageAt:null,unreadCount:0}));
    await page.route('**/account/unread-summary',route=>json(route,{total:0,byTenant:[],supportUnreadCount:0}));
    await page.route('**/account/personal-reminders**',route=>json(route,[]));
    await page.evaluate(async()=>{
      const {renderGlobalAccount}=await import('/user/account-shell.js');
      const state={account:{id:'fixture',name:'Тест',email:'fixture@example.com',
        phone:'+79999999999',profileData:{}},accountTab:'profile',accountDeckActive:'profile'};
      window.notificationFixtureState=state;
      const root=document.querySelector('#app');
      await renderGlobalAccount(root,state,{});
    });
    const profileMenu=page.getByRole('button',{name:'Действия профиля',exact:true});
    assert.equal(await page.getByRole('button',{name:'Документы',exact:true}).count(),0);
    assert.equal(await page.getByRole('button',{name:'Уведомления',exact:true}).count(),0);
    await profileMenu.click();
    assert.deepEqual(await page.locator('.user-h-tools [data-user-h-dropdown]').getByRole('button').allTextContents(),['Уведомления','Документы','Изменить пароль','Выйти','Удалить профиль']);
    await page.getByRole('button',{name:'Документы',exact:true}).click();
    const documents=page.locator('[data-v2-x-role] > .modal--account-controls');
    await documents.waitFor({state:'visible'});
    assert.equal(await documents.locator('[data-v2-q-header]').count(),0,'Profile documents remain in X, not Q');
    await documents.getByRole('button',{name:'Открыть Условия использования',exact:true}).waitFor();
    assert.equal(await documents.locator('[data-account-notification-push]').count(),0,'Profile documents do not duplicate notification settings');
    assert.equal(verificationCalls,0,'Opening documents does not load notification preferences');
    await documents.evaluate(node=>node.closest('[data-modal]').v2Close());
    await profileMenu.click();
    await page.getByRole('button',{name:'Уведомления',exact:true}).click();
    const sheet=page.locator('[data-account-notification-controls]');
    await sheet.waitFor({state:'visible'});
    assert.equal(await page.locator('[data-v2-x-role] > .modal--account-controls').count(),1,'Profile permission belongs in the existing X, not in Chat H');
    assert.equal(await sheet.locator('[data-account-platform-document]').count(),0);
    assert.equal(await sheet.locator('[name="notificationProfessional"]').count(),0,'Global device permissions never select a professional');
    assert.equal(await sheet.locator('[data-contact-notification-host]').count(),0,'No per-professional preferences in own profile');
    const email=sheet.locator('[data-account-notification-email-status]');
    await email.waitFor({state:'visible'});
    assert.equal(await email.isChecked(),verified,'Email check must mirror verification state');
    assert.equal(await email.isDisabled(),true,'Email check must never be editable');
    assert.equal(await sheet.locator('[data-account-notification-push]').count(),1,'Push still present');
    assert.equal(await sheet.locator('[data-account-notification-email]').count(),0,'No actionable Email toggle');
    await page.evaluate(async()=>{
      const {modal,mountModal}=await import('/ui/modals/index.js');
      mountModal(document.body,modal('',{variant:'q',title:'Уведомления',className:'test-q-probe'}));
    });
    const q=page.locator('.test-q-probe');
    const title=await q.locator('.v2-q-title').evaluate(el=>{
      const textRange=document.createRange();
      textRange.selectNodeContents(el);
      const textLines=[...textRange.getClientRects()].filter(rect=>rect.width>0 && rect.height>0);
      return {
        scroll:el.scrollWidth,client:el.clientWidth,
        height:el.getBoundingClientRect().height,line:getComputedStyle(el).lineHeight,
        textLines:textLines.length,
      };
    });
    assert.ok(title.scroll<=title.client+1,'Q title overflows 320px: '+JSON.stringify(title));
    assert.equal(title.textLines,1,'Q title text must stay on one line: '+JSON.stringify(title));
    assert.ok(Math.abs(title.height-46)<0.5,'Q title row must be exactly 46px: '+JSON.stringify(title));

    // Strict 12/12/12 empty Header contract for both Z and Q.
    // The 24px arrow is absolutely positioned; it must not set row height.
    const headerGeometry=await page.evaluate(async()=>{
      const {v2ZHeader,v2QHeader}=await import('/ui/v2/z-layout.js');
      const probe=document.createElement('div');
      probe.style.cssText='position:absolute;visibility:hidden;pointer-events:none;width:320px;top:0;left:0';
      document.body.append(probe);
      const measure=html=>{
        const wrapper=document.createElement('div');
        wrapper.innerHTML=html;
        probe.append(wrapper);
        const head=wrapper.firstElementChild;
        const middle=head.querySelector('[data-v2-z-header-content],[data-v2-q-header-content]');
        const arrow=head.querySelector('[data-v2-z-dismiss]');
        const box=()=>head.getBoundingClientRect();
        const empty=box().height;
        const arrowCenter=(arrow.getBoundingClientRect().top+arrow.getBoundingClientRect().bottom)/2-box().top;
        middle.innerHTML='<div style="height:46px"></div>';
        const one=box().height;
        middle.innerHTML='<div style="height:46px"></div><div style="height:46px"></div>';
        const two=box().height;
        wrapper.remove();
        return {empty,one,two,arrowCenter};
      };
      const result={z:measure(v2ZHeader()),q:measure(v2QHeader())};
      probe.remove();
      return result;
    });
    for(const [kind,sizes] of Object.entries(headerGeometry)){
      assert.ok(Math.abs(sizes.empty-36)<0.5,kind+' empty Header must be 12+12+12: '+JSON.stringify(sizes));
      assert.ok(Math.abs(sizes.one-70)<0.5,kind+' one 46px insertion must yield 12+46+12: '+JSON.stringify(sizes));
      assert.ok(Math.abs(sizes.two-128)<0.5,kind+' two 46px insertions need 12px between: '+JSON.stringify(sizes));
      assert.ok(Math.abs(sizes.arrowCenter-18)<0.5,kind+' arrow must be centered in the 12px empty middle: '+JSON.stringify(sizes));
    }

    // Rendered shared UI baseline (not just CSS token inspection).
    const baseline=await q.evaluate(sheet=>{
      const header=sheet.querySelector('[data-v2-q-header]');
      const content=sheet.querySelector('[data-v2-q-header-content]');
      const before=header.getBoundingClientRect().height;
      const inserted=document.createElement('div');
      inserted.style.height='46px';
      inserted.textContent='Вторая строка Header';
      content.append(inserted);
      const after=header.getBoundingClientRect().height;
      inserted.remove();

      const sample=document.createElement('div');
      sample.style.cssText='position:absolute;top:0;left:0;width:220px;visibility:hidden;pointer-events:none';
      sample.innerHTML='<label class="field"><input type="text" value="Текст"></label>'+
        '<button class="ui-select__control"><span class="ui-select__selection"><span class="ui-select__text"><span class="ui-select__value">Длинное значение селектора для двух строк</span></span></span></button>'+
        '<input class="ui-selector__search" type="search">'+
        '<button class="ui-selector__option">Двухстрочное значение для выбора</button>'+
        '<h2 class="v2-q-title">Тест</h2>';
      sheet.append(sample);
      const height=selector=>sample.querySelector(selector).getBoundingClientRect().height;
      const originalSurface=sheet.classList.contains('modal--surface-app');
      sheet.classList.add('modal--surface-app');
      const warmSurface=getComputedStyle(sheet).backgroundColor;
      if(!originalSurface)sheet.classList.remove('modal--surface-app');
      const result={
        top:getComputedStyle(header).paddingTop,
        bottom:getComputedStyle(header).paddingBottom,
        gap:getComputedStyle(content).rowGap,
        growth:after-before,
        warmSurface,
        fieldFill:getComputedStyle(sample.querySelector('.field input')).backgroundColor,
        selectorFill:getComputedStyle(sample.querySelector('.ui-select__control')).backgroundColor,
        field:height('.field input'),
        selector:height('.ui-select__control'),
        search:height('.ui-selector__search'),
        option:height('.ui-selector__option'),
        textTitle:height('.v2-q-title'),
      };
      sample.remove();
      return result;
    });
    assert.equal(baseline.warmSurface,'rgb(245, 245, 243)','Q must be warm #F5F5F3: '+JSON.stringify(baseline));
    await q.evaluate(node=>node.closest('[data-modal]').v2Close());
    const internalLayers=await sheet.evaluate(sheet=>{
      const probe=document.createElement('div');
      probe.style.cssText='position:absolute;visibility:hidden;pointer-events:none';
      probe.innerHTML='<div class="v2-layer v2-layer--top modal-sheet modal--top"></div>'+
        '<div class="v2-layer v2-layer--bottom modal-sheet modal--bottom modal--consent-sheet"><div class="modal-actions">Действие</div></div>'+
        '<div class="v2-layer v2-layer--technical modal-sheet modal--technical"></div>';
      sheet.append(probe);
      const result={
        s:getComputedStyle(probe.children[0]).backgroundColor,
        x:getComputedStyle(probe.children[1]).backgroundColor,
        xFooter:getComputedStyle(probe.children[1].firstElementChild).backgroundColor,
        technical:getComputedStyle(probe.children[2]).backgroundColor,
      };
      probe.remove();
      return result;
    });
    assert.deepEqual(internalLayers,{
      s:'rgb(245, 245, 243)',x:'rgb(245, 245, 243)',
      xFooter:'rgb(245, 245, 243)',technical:'rgb(255, 255, 255)',
    },'X, S and Q share warm background; technical modal remains white');
    assert.equal(baseline.fieldFill,'rgb(255, 255, 255)','Input must remain white on warm Q');
    assert.equal(baseline.selectorFill,'rgb(255, 255, 255)','Selector must remain white on warm Q');
    assert.equal(baseline.top,'12px','Q Header top must be 12px');
    assert.equal(baseline.bottom,'12px','Q Header bottom must be 12px');
    assert.equal(baseline.gap,'12px','Q Header control rows must have 12px gap');
    assert.ok(Math.abs(baseline.growth-58)<1,'A 46px inserted row must grow Header by 46+12px: '+JSON.stringify(baseline));
    assert.equal(baseline.selector,36,'Shared selector uses the compact 36px control');
    for(const key of ['field','search','option','textTitle'])
      assert.ok(Math.abs(baseline[key]-46)<1,'Shared '+key+' must be 46px: '+JSON.stringify(baseline));

    await email.evaluate(el=>el.click());
    assert.equal(await email.isChecked(),verified,'Disabled checkbox cannot change');
    assert.equal(verificationCalls,1,'Status fetched once from canonical account API');
    assert.equal(emailPreferenceCalls,0,'User must not call removed preference API');
    await sheet.evaluate(node=>node.closest('[data-modal]').v2Close());
    await page.getByRole('navigation',{name:'Меню'}).getByRole('button',{name:'Чат',exact:true}).click();
    await page.locator('[data-user-chat-row]').nth(23).waitFor();
    const listLayout=await page.locator('.user-chat-list').evaluate(list=>{
      const toolbar=list.querySelector('[data-user-chat-search]'),host=list.querySelector('[data-user-chat-list]'),shell=list.closest('.user-h-shell');
      const top=()=>toolbar.getBoundingClientRect().top,headerTop=()=>shell.querySelector('.user-h-header').getBoundingClientRect().top;
      const before=top(),headBefore=headerTop();
      host.scrollTop=host.scrollHeight;
      return {before,after:top(),headBefore,headAfter:headerTop(),scroll:host.scrollTop,bodyScroll:list.closest('.user-h-body').scrollTop};
    });
    assert.ok(listLayout.scroll>0&&listLayout.before===listLayout.after&&listLayout.headBefore===listLayout.headAfter&&listLayout.bodyScroll===0,JSON.stringify(listLayout));
    assert.equal(await page.getByRole('button',{name:'Найти профессионала'}).count(),1,'The plus remains separate');
    assert.equal(await page.locator('[data-user-chat-menu]').count(),0,'Chat does not own notification permission actions');
    assert.equal(await page.getByRole('button',{name:'Уведомления',exact:true}).count(),0,'No duplicate Chat notification route');
    assert.equal(await page.locator('[data-account-notification-controls],[data-contact-notification-host],[name="notificationProfessional"]').count(),0);
    assert.equal(verificationCalls,1,'Chat must not load profile notification preferences');
    assert.deepEqual(errors,[],'No JS errors');
    await page.close();
  }
  console.log('User notifications: existing profile Push and verified Email in profile X, no Chat duplicates, Profile docs remain X, fixed long chat toolbar, 320px shared Q title: PASS');
  for (const viewport of [{width:320,height:640},{width:430,height:932}]) {
    const workplaceTitle=viewport.width===320?'Длинное название рабочего пространства':'Бьюти тория';
    const page=await browser.newPage({viewport,serviceWorkers:'block'});
    await page.goto(base);
    await page.evaluate(()=>localStorage.setItem('user.account.token','test-session'));
    const photo='data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
    const contact={tenantId:'fixture',profile:{name:'Александр',surname:viewport.width===320?'Волоковых-ДлиннаяФамилия':'Волоковых',card:{photo,photoPosition:'30% 70%'}},workplaces:[{key:'space',name:workplaceTitle,address:'Тверская 12'}],
      programs:[{type:'personal-account',title:'Личный счёт',card:{photo}},
        {type:'deposit',depositId:'dep',title:'Депозит',status:viewport.width===320?'expired':'active',card:{photo}}]};
    const json=(route,data)=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data)});
    await page.route('**/account/contacts/fixture',route=>json(route,contact));
    let notificationReads=0,emailEnabled=true;
    const notificationWrites=[];
    await page.route('**/account/push/config',route=>json(route,{enabled:false,publicKey:''}));
    await page.route('**/account/contacts/fixture/notification-channels',route=>{
      notificationReads++;
      return json(route,{push:true,email:emailEnabled});
    });
    await page.route('**/account/contacts/fixture/notification-channels/EMAIL',route=>{
      assert.equal(route.request().method(),'PUT');
      const body=route.request().postDataJSON();
      notificationWrites.push(body);
      emailEnabled=body.enabled;
      return json(route,{enabled:emailEnabled});
    });
    await page.route('**/account/record-targets',route=>json(route,[{tenantId:'fixture'}]));
    const visit={id:'visit',tenantId:'fixture',workplaceId:'space',date:viewport.width===320?'2099-12-19':'2026-12-19',from:'19:15',to:'20:15',
      procedures:[{name:'Стрижка',price:7000,variable:true}],
      finance:{serviceTotal:7000,planTotal:5600},
      payment:viewport.width===320?{state:'unpaid',paid:0,due:5600}:{state:'paid',paid:5600,due:0}};
    await page.route('**/account/contacts/fixture/workplaces/space/history',route=>json(route,[visit]));
    await page.route('**/account/records',route=>json(route,[visit]));
    await page.route('**/account/journal-hidden-records',route=>json(route,{items:[]}));
    let receiptReads=0;
    await page.route('**/account/contacts/fixture/records/visit',async route=>{
      receiptReads++;
      if (viewport.width===320) {
        return route.fulfill({status:404,contentType:'application/json',body:'{"message":"Запись не найдена"}'});
      }
      return json(route,{...visit,createdBy:{role:'professional',displayName:'Александр Волоковых'},createdAt:'2026-12-18T18:49:00Z'});
    });
    const payment={direction:'IN',amount:2000,occurredAt:'2026-12-09T15:40:00Z',balanceAfter:2000,
      walletId:'internal-wallet-id',walletName:'Закрытый кошелёк Professional'};
    await page.route('**/account/contacts/fixture/personal-account',route=>json(route,{
      balance:2000,debtTotal:1500,spendLimitPercent:100,movements:[{...payment,id:'fund-1',kind:'funding',...(viewport.width===320?{}:{paymentMethod:'transfer',paymentDestination:'Мой Сбер'})},
        {...payment,id:'withdraw-1',kind:'withdrawal',amount:500,direction:'OUT',occurredAt:'2026-12-08T15:40:00Z',paymentMethod:'cash'}],
      debts:[{id:'debt-1',originalAmount:1500,status:'open',outstandingAmount:1500,occurredAt:'2026-12-10T12:00:00Z'}],
    }));
    await page.route('**/account/contacts/fixture/deposits/dep',route=>json(route,{
      depositId:'dep',programName:'Зима 2026',balance:viewport.width===320?69400:29400,
      fundedAmount:viewport.width===320?75000:35000,fundedAt:'2026-12-09T15:40:00Z',
      status:viewport.width===320?'expired':'active',benefitMode:'discount',discountPercent:viewport.width===320?0:20,
      conditionalBenefit:1400,
      terms:{amount:75000,amountMode:'fixed',benefit:'На обслуживание 20%'},
      history:[{...payment,operationId:'deposit-fund',kind:'deposit-funding',status:'completed',dueToFund:73000},
        {...payment,operationId:'deposit-spend',kind:'payment',amount:5600,direction:'OUT',status:'completed',occurredAt:'2026-12-08T15:40:00Z'},
        {...payment,operationId:'deposit-benefit',kind:'deposit-benefit',amount:100,status:'completed',occurredAt:'2026-12-07T15:40:00Z'}],
    }));
    await page.evaluate(async contact=>{
      const {renderGlobalAccount}=await import('/user/account-shell.js');
      await renderGlobalAccount(document.querySelector('#app'),{
        account:{id:'fixture',name:'Тест',profileData:{}},
        accountTab:'contact-detail',accountSelectedContactTenantId:'fixture',
        accountRecordsLoaded:true,accountRecords:[],relationships:[contact],
      });
    },contact);

    const actions=page.locator('[data-v2-q-cover-row]');
    const book=actions.getByRole('button',{name:'Записаться',exact:true});
    const more=actions.getByRole('button',{name:'Настройки контакта',exact:true});
    await book.waitFor({state:'visible'});
    assert.equal(await page.locator('.user-h-header').getByRole('button',{name:'Назад в контакты'}).count(),0);
    assert.equal(notificationReads,0,'Opening the professional card does not fetch another tenant’s preferences');
    const header=page.locator('.user-h-header');
    const identity=header.locator('.user-h-identity');
    await identity.getByRole('heading',{name:'Александр '+contact.profile.surname,exact:true}).waitFor();
    await identity.locator('img').evaluate(img=>img.decode());
    for(const width of [320,390,1280]){
      await page.setViewportSize({width,height:viewport.height});
      const geometry=await identity.evaluate(node=>{
        const title=node.querySelector('h1'), avatar=node.querySelector('img');
        const rect=title.getBoundingClientRect(), image=avatar.getBoundingClientRect();
        const headerNode=node.closest('header');
        const header=headerNode.getBoundingClientRect();
        const chat=headerNode.querySelector('[data-contact-chat]').getBoundingClientRect();
        const actions=headerNode.querySelector('.user-contact-profile-actions').getBoundingClientRect();
        return {whiteSpace:getComputedStyle(title).whiteSpace,lines:rect.height/parseFloat(getComputedStyle(title).lineHeight),
          titleLeft:rect.left,titleRight:rect.right,imageRight:image.right,headerRight:header.right,
          imageLoaded:avatar.complete&&avatar.naturalWidth>0,photo:avatar.getAttribute('src'),crop:getComputedStyle(avatar).objectPosition,
          fontSize:parseFloat(getComputedStyle(title).fontSize),fits:title.scrollWidth<=title.clientWidth,scrollWidth:title.scrollWidth,clientWidth:title.clientWidth,
          chatLeft:chat.left,chatTop:chat.top,chatBottom:chat.bottom,actionsTop:actions.top,titleBottom:rect.bottom,topControls:headerNode.querySelectorAll('.user-h-tools button').length,bottomControls:headerNode.querySelectorAll('.user-contact-profile-actions>span button,.user-contact-profile-actions .user-h-menu>button').length};
      });
      assert.equal(geometry.whiteSpace,'nowrap');
      assert.ok(geometry.lines<1.1 && geometry.titleLeft>=geometry.imageRight && geometry.titleRight<=geometry.headerRight,JSON.stringify(geometry));
      assert.equal(geometry.imageLoaded,true);
      if(width===1280&&viewport.width===430) assert.equal(geometry.fits,true,'Desktop header keeps the full normal name: '+JSON.stringify(geometry));
      assert.equal(geometry.topControls,1);
      assert.equal(geometry.bottomControls,2);
      assert.ok(geometry.chatLeft>=geometry.titleRight && geometry.actionsTop>=Math.max(geometry.titleBottom,geometry.chatBottom), 'Chat sits right of title; Book/menu second row: '+JSON.stringify(geometry));
      if(width===320) assert.ok(geometry.fontSize<20,'Narrow screen uses a smaller title before clipping');
      assert.equal(geometry.photo,photo);
      assert.equal(geometry.crop,'30% 70%');
      assert.equal(await header.getByRole('button',{name:'Чат с профессионалом',exact:true}).isVisible(),true);
      assert.equal(await book.isVisible(),true);
    }
    console.log('User professional profile actual photo/crop, single-line title, exact header rows at 320/390/1280: PASS ('+contact.profile.surname+')');
    await page.setViewportSize(viewport);
    assert.equal(await header.getByRole('button',{name:'Уведомления',exact:true}).count(),0);
    assert.equal(await header.getByRole('button',{name:'Документы',exact:true}).count(),0);
    await more.click();
    assert.deepEqual(await actions.locator('[data-user-h-dropdown]').getByRole('button').allTextContents(),['Уведомления','Документы','Удалить профиль']);
    const contactBell=actions.getByRole('button',{name:'Уведомления',exact:true});
    await contactBell.click();
    const contactSettings=page.locator('[data-contact-notification-host]');
    const contactPush=contactSettings.locator('[data-contact-notification-channel="PUSH"]');
    const contactEmail=contactSettings.locator('[data-contact-notification-channel="EMAIL"]');
    await contactEmail.waitFor({state:'visible'});
    assert.equal(await contactPush.isDisabled(),true,'Device Push permission must be granted in own profile first');
    assert.equal(await contactEmail.isChecked(),true);
    assert.equal(await contactSettings.locator('[name="notificationProfessional"],[data-account-notification-push]').count(),0,'Contact settings are exactly the selected professional, not a selector or global permissions');
    await contactEmail.click();
    await page.waitForFunction(()=>document.querySelector('[data-contact-notification-channel="EMAIL"]')?.checked===false&&!document.querySelector('[data-contact-notification-channel="EMAIL"]')?.disabled);
    assert.deepEqual(notificationWrites,[{enabled:false}],'Only the exact selected contact email preference changed');
    await contactSettings.evaluate(node=>node.closest('[data-modal]').v2Close());
    await more.click();
    await contactBell.click();
    await contactEmail.waitFor({state:'visible'});
    assert.equal(await contactEmail.isChecked(),false,'Reopening the same professional reads the saved permission');
    assert.equal(notificationReads,2);
    await contactSettings.evaluate(node=>node.closest('[data-modal]').v2Close());
    for (const [card, name] of [
      ['[data-global-contact-workplace="space"]',workplaceTitle],
      ['[data-global-contact-personal-account]','Личный счёт'],
      ['[data-global-contact-deposit="dep"]','Депозит'],
    ]) {
      await page.locator(card).click();
      const sheet=page.getByRole('dialog',{name,exact:true});
      await sheet.waitFor({state:'visible'});
      const geometry=await sheet.evaluate(async q=>{
        await Promise.all(q.getAnimations().map(animation=>animation.finished));
        const header=document.querySelector('[data-v2-header]');
        const row=header.querySelector('[data-v2-q-cover-row]');
        const controls=[...row.querySelectorAll('button')].filter(el=>el.getClientRects().length);
        const box=q.getBoundingClientRect();
        return {
          top:box.top,
          titleBottom:Math.max(...Array.from(header.children).filter(el=>el!==row).map(el=>el.getBoundingClientRect().bottom)),
          rowTop:row.getBoundingClientRect().top,
          covered:controls.map(el=>{
            const b=el.getBoundingClientRect();
            const topmost=document.elementFromPoint((b.left+b.right)/2,(b.top+b.bottom)/2);
            return b.top>=box.top-1 && b.bottom<=box.bottom && q.contains(topmost);
          }),
        };
      });
      const trace=name+' @ '+viewport.width+': '+JSON.stringify(geometry);
      assert.ok(geometry.top>=geometry.titleBottom-1,'Q must leave the H title visible: '+trace);
      assert.ok(geometry.top<=geometry.rowTop+1,'Q must start before the H actions: '+trace);
      assert.deepEqual(geometry.covered,[true,true],'Q must physically cover both H actions: '+trace);
      const headerGap=await sheet.locator('[data-v2-q-header]').evaluate(header=>{
        const back=header.querySelector('[data-v2-z-dismiss]').getBoundingClientRect();
        const title=header.querySelector('.v2-q-title').getBoundingClientRect();
        return { actual:title.left-back.right, expected:parseFloat(getComputedStyle(header).getPropertyValue('--v2-surface-header-spacing')) };
      });
      assert.ok(headerGap.expected>0 && Math.abs(headerGap.actual-headerGap.expected)<1, 'Shared Back-to-title gap: '+JSON.stringify(headerGap)+' '+trace);
      if (name===workplaceTitle) {
        const mini=sheet.locator('[data-global-contact-history="0"]');
        await mini.waitFor();
        assert.equal(await mini.locator('.mini-card__record-identity').textContent(),'Александр '+contact.profile.surname);
        assert.ok(!(await mini.textContent()).includes(workplaceTitle),'The workplace name is not repeated on the card');
        assert.equal(await mini.getByRole('button',{name:'Повторить запись'}).count(),1);
        const footer=await mini.locator('.mini-card__record-stat').evaluateAll(stats=>Object.fromEntries(stats.map(stat=>[
          stat.querySelector('.mini-card__record-stat-label').textContent.trim(),
          stat.querySelector('.mini-card__record-stat-value').textContent.trim(),
        ])));
        assert.deepEqual(footer,{'Время':'1 ч','Скидка':'1 400 ₽','Итого':'5 600 ₽'});
        const booking=sheet.getByRole('button',{name:'Записаться',exact:true});
        await booking.waitFor({state:'visible'});
        const line=await sheet.evaluate(q=>{
          const header=q.querySelector('[data-v2-q-header]');
          const back=header.querySelector('[data-v2-z-dismiss]').getBoundingClientRect();
          const title=header.querySelector('.v2-q-title');
          const label=title.getBoundingClientRect();
          const book=header.querySelector('[data-contact-workplace-record]').getBoundingClientRect();
          const center=rect=>(rect.top+rect.bottom)/2;
          const style=getComputedStyle(title);
          return {
            aligned:Math.abs(center(back)-center(label))<=1 && Math.abs(center(label)-center(book))<=1,
            ordered:back.right<=label.left && label.right<=book.left,
            font:style.fontSize,noWrap:style.whiteSpace==='nowrap',ellipsis:style.textOverflow==='ellipsis',
            clipped:title.scrollWidth>title.clientWidth,
          };
        });
        assert.ok(line.aligned && line.ordered,'Back, title and Book must be in one row: '+JSON.stringify(line));
        assert.equal(line.font,'18px');
        assert.ok(line.noWrap && line.ellipsis);
        assert.equal(line.clipped,viewport.width===320,'The longer title trims without moving Book');
        const [detail]=await Promise.all([
          page.waitForResponse(response=>response.url().endsWith('/account/contacts/fixture/records/visit')),
          mini.locator('.mini-card__record-identity').click(),
        ]);
        assert.equal(detail.status(),viewport.width===320?404:200);
        const receipt=page.locator('.modal--top [data-history-receipt]');
        await receipt.getByRole('heading',{name:'Запись',exact:true}).waitFor();
        await receipt.getByText('Тверская 12',{exact:true}).waitFor();
        await receipt.getByText('5 600 ₽',{exact:true}).first().waitFor();
        await receipt.getByText(viewport.width===320?'Не оплачено':'Оплачено',{exact:true}).waitFor();
        if (viewport.width===430) await receipt.getByText('Александр Волоковых',{exact:false}).waitFor();
        assert.equal(receiptReads,1);
        assert.equal(await page.locator('[data-contact-record-q]').count(),0,'No duplicate receipt Q');
        assert.equal(await sheet.count(),1,'The workplace stays open beneath the receipt');
        await receipt.evaluate(node=>node.closest('[data-modal]').v2Close());
      } else {
        const card=sheet.locator('[data-contact-finance-summary]');
        const movement=sheet.locator('[data-contact-finance-movement="0"]');
        await card.waitFor();
        await movement.waitFor();
        await sheet.getByText('История',{exact:true}).waitFor();
        assert.equal(await sheet.getByRole('button',{name:/^(Удалить|Показать|Пополнить|Записаться|Настройки)/i}).count(),0);
        await card.click();
        const financeReceipt=page.locator('.modal--top [data-contact-finance-receipt]');
        const color = locator => locator.evaluate(node=>getComputedStyle(node).color);
        if (name==='Депозит') {
          await financeReceipt.getByText('75 000 ₽',{exact:true}).waitFor();
          const fullyFunded=viewport.width===320;
          if (fullyFunded) {
            assert.equal(await color(financeReceipt.getByText('69 400 ₽',{exact:true})),'rgb(24, 113, 61)');
            assert.equal(await financeReceipt.getByText('Внесено',{exact:true}).count(),0);
            assert.equal(await financeReceipt.getByText('Задолженность',{exact:true}).count(),0);
          } else {
            assert.equal(await color(financeReceipt.getByText('35 000 ₽',{exact:true})),'rgb(24, 113, 61)');
            assert.equal(await color(financeReceipt.getByText('40 000 ₽',{exact:true})),'rgb(179, 36, 43)');
            assert.equal(await color(financeReceipt.getByText('29 400 ₽',{exact:true})),await color(financeReceipt.getByText('75 000 ₽',{exact:true})));
          }
          const labels=await financeReceipt.locator('.record-confirmation-notice__row > span').allTextContents();
          assert.deepEqual(labels, ['Депозит','Номинал','Условия выгоды','Срок действия','Состояние','Дата оформления',
            ...(fullyFunded?[]:['Внесено','Задолженность']),'Остаток','Списано','Реальная выгода']);
          assert.equal(await color(financeReceipt.getByText('1 400 ₽',{exact:true})),'rgb(23, 105, 174)');
          assert.equal(await color(financeReceipt.getByText('5 600 ₽',{exact:true})),'rgb(179, 36, 43)');
          assert.equal(await financeReceipt.getByText('+35 000 ₽',{exact:true}).count(),0);
          assert.equal(await financeReceipt.getByText('73 000 ₽',{exact:true}).count(),0);
          await financeReceipt.getByText(viewport.width===320?'Неактивен':'Активен',{exact:true}).waitFor();
          await financeReceipt.getByText('На обслуживание 20%',{exact:true}).waitFor();
          assert.equal((await financeReceipt.textContent()).match(/20%/g)?.length,1);
          assert.equal(await financeReceipt.getByText('Действующая скидка',{exact:true}).count(),0);
        } else {
          assert.equal(await color(financeReceipt.getByText('2 000 ₽',{exact:true})),await color(financeReceipt.getByText('Без ограничений',{exact:true})));
        }
        await financeReceipt.evaluate(node=>node.closest('[data-modal]').v2Close());
        await movement.click();
        await financeReceipt.getByText('Оплачено',{exact:true}).waitFor();
        const hasTransfer=name!=='Депозит'&&viewport.width===430;
        assert.equal(await financeReceipt.getByText('Мой Сбер',{exact:true}).count(),hasTransfer?1:0);
        assert.equal(await financeReceipt.getByText('Способ оплаты',{exact:true}).count(),hasTransfer?1:0);
        assert.equal(await financeReceipt.getByText('Куда перевели',{exact:true}).count(),hasTransfer?1:0);
        assert.equal(await financeReceipt.getByText('Не указан',{exact:true}).count(),0);
        await financeReceipt.getByText('+2 000 ₽',{exact:true}).waitFor();
        assert.match(await financeReceipt.textContent(),/09\.12\.26/);
        assert.equal(await color(financeReceipt.getByText('+2 000 ₽',{exact:true})),'rgb(24, 113, 61)');
        assert.equal(await color(financeReceipt.getByText('2 000 ₽',{exact:true})),await color(financeReceipt.getByText('Оплачено',{exact:true})));
        if (name==='Депозит') {
          await financeReceipt.getByText('Задолженность',{exact:true}).waitFor();
          assert.equal(await color(financeReceipt.getByText('73 000 ₽',{exact:true})),'rgb(179, 36, 43)');
          assert.equal(await financeReceipt.getByText('К оплате',{exact:true}).count(),0);
        }
        assert.doesNotMatch(await financeReceipt.textContent(),/Кошелёк|Закрытый|internal-wallet-id/);
        assert.equal(await financeReceipt.getByRole('button').count(),0);
        await financeReceipt.evaluate(node=>node.closest('[data-modal]').v2Close());
        await sheet.locator('[data-contact-finance-movement="1"]').click();
        const debitAmount = name==='Депозит' ? '−5 600 ₽' : '−500 ₽';
        await financeReceipt.getByText(debitAmount,{exact:true}).waitFor();
        assert.equal(await color(financeReceipt.getByText(debitAmount,{exact:true})),'rgb(179, 36, 43)');
        if (name==='Депозит') {
          await financeReceipt.getByRole('heading',{name:'Списание',exact:true}).waitFor();
          await financeReceipt.getByText('Оплачено',{exact:true}).waitFor();
        } else {
          await financeReceipt.getByRole('heading',{name:'Возврат денег',exact:true}).waitFor();
          await financeReceipt.getByText('Наличными',{exact:true}).waitFor();
          assert.equal(await financeReceipt.getByText('Оплачено',{exact:true}).count(),0);
        }
        await financeReceipt.evaluate(node=>node.closest('[data-modal]').v2Close());
        if (name==='Депозит') {
          await sheet.locator('[data-contact-finance-movement="2"]').click();
          await financeReceipt.getByText('+100 ₽',{exact:true}).waitFor();
          assert.equal(await color(financeReceipt.getByText('+100 ₽',{exact:true})),'rgb(23, 105, 174)');
          await financeReceipt.evaluate(node=>node.closest('[data-modal]').v2Close());
        } else {
          await sheet.locator('[data-contact-finance-debt]').click();
          await financeReceipt.getByText('Не оплачено',{exact:true}).waitFor();
          await financeReceipt.getByText('1 500 ₽',{exact:true}).waitFor();
          await financeReceipt.evaluate(node=>node.closest('[data-modal]').v2Close());
        }
      }
      await sheet.locator('[data-v2-z-dismiss]').click();
      await sheet.waitFor({state:'detached'});
      await more.waitFor({state:'visible'});
      assert.equal(await more.evaluate(el=>!el.closest('[inert]')),true,'Closing Q restores the H controls');
    }
    await page.getByRole('navigation',{name:'Меню'}).getByRole('button',{name:'Контакты',exact:true}).click();
    await page.getByRole('heading',{name:'Контакты',exact:true}).waitFor();
    assert.equal(await page.locator('[data-contact-detail-content]').count(),0,'Contacts returns from the professional profile to the list');
    await page.close();
  }
}finally{
  await browser.close();
  await new Promise(done=>server.close(done));
}
