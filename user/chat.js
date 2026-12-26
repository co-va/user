import { accountErrorMessage, accountSession, assertAccountSession, getGlobalAccountRelationships } from '../core/account/index.js';
import { openDirectConversation, getChatMessages, searchChatMessages, sendChatMessage, loadDirectDialogs, refreshChatUnread, getSupportSummary, getSupportMessages, sendSupportMessage, markSupportMessagesRead } from '../core/chat/api.js';
import { messageThread, messageComposer, initMessageComposer, bindMessageAttachments } from '../ui/chat/index.js';
import { v2ListEntry, v2ListEntries } from '../ui/lists/list-entry.js';
import { searchField } from '../ui/inputs/index.js';
import { emptyState } from '../ui/states/index.js';
import { shortDate, shortDateTime, shortTime } from '../ui/utils/date-time.js';

// Keep only in-flight or unconfirmed sends for the current authenticated account,
// scoped to their exact thread. Navigation cannot create a second POST or lose its draft.
const sendsByState=new WeakMap();
function threadSends(state,session){
  let entry=sendsByState.get(state);
  if(!entry||entry.session.token!==session.token||entry.session.revision!==session.revision){
    entry={session,threads:new Map()};sendsByState.set(state,entry);
  }
  return entry.threads;
}

const SUPPORT_ATTACHMENT_TYPES=['image/png','image/jpeg','image/webp','image/gif','application/pdf','video/mp4','video/quicktime','video/webm'];

function normalize(value) { return String(value ?? '').trim().toLocaleLowerCase('ru'); }
function matches(value,query) {
  const hay = normalize(value);
  return normalize(query).split(/\s+/).filter(Boolean).every(word => hay.includes(word));
}
function contactSearchText(relationship,title) {
  const p=relationship.profile || relationship.context?.profile || {};
  return [title(relationship),p.code,p.uei,p.profession,p.phone,relationship.code,relationship.uei,relationship.profession,relationship.phone].join(' ');
}
function conversationTime(value) {
  const date=new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  return date.toDateString() === new Date().toDateString() ? shortTime(date) : shortDate(date);
}
function formatMessages(rows) {
  return rows.map(item=>({...item,time:shortDateTime(item.createdAt)}));
}
function messageError(error,fallback) { return accountErrorMessage(error,fallback); }

export async function renderUserChat(root,state,{
  mountShell,control,contactTitle,contactProfile,listQuery,menuOption,render,chatMenu='',openNotifications,onListMounted
}) {
  const session=accountSession();
  let active=true;
  const mode=state.accountTab;
  const thread=mode==='chat-thread';
  const support=thread&&state.accountChatSupport===true;
  const selected=state.accountChatContact;
  if (thread && !support && !selected?.tenantId) {
    state.accountTab='chat';
    return render();
  }
  const go=(tab)=>{ state.accountTab=tab; return render(); };
  const open=(relationship,conversation=null,returnTab='chat')=>{
    delete state.accountChatSupport;
    state.accountChatContact=relationship;
    state.accountChatConversation=conversation?.id?conversation:null;
    state.accountChatReturn=returnTab;
    return go('chat-thread');
  };
  const openSupport=()=>{
    state.accountChatSupport=true;
    delete state.accountChatContact;
    delete state.accountChatConversation;
    state.accountChatReturn='chat';
    return go('chat-thread');
  };
  const search = searchField({name:'chatSearch',placeholder:'Поиск по переписке',aria:'Поиск',data:'data-user-chat-search'});
  const menuActions=Object.create(null);
  if(!thread)menuActions['chat-notifications']=openNotifications;
  mountShell({
    title:thread?(support?'Поддержка':contactTitle(selected)):'Чат',
    identityPhoto:thread&&!support?contactProfile(selected):null,
    showBack:thread,
    backTab:thread?(state.accountChatReturn||'chat'):'chat',
    backLabel:thread&&state.accountChatReturn==='contact-detail'?'Назад в контакт':'Назад в чат',
    navigation:!thread,
    menuActions,
    tools:thread?control('search','Поиск по переписке','data-user-chat-find aria-expanded="false" aria-controls="user-chat-thread-search"')
      :control('add','Найти профессионала','data-user-chat-create')+chatMenu,
    body:thread?`<div class="user-chat-thread-search" id="user-chat-thread-search" hidden>${search}</div><section class="user-chat-thread" data-user-chat-thread>
      <div class="user-chat-log" role="log" aria-live="polite" data-user-chat-log></div>
      <div class="user-chat-error" role="status" data-user-chat-error></div>
      <div data-user-chat-composer hidden>${messageComposer({attachments:true})}</div>
    </section>`:`<section class="user-chat-list">${listQuery({section:'chat',placeholder:'Поиск по имени или коду',aria:'Поиск'})}
      <div class="user-chat-list-status" role="status" data-user-chat-error></div>
      <div data-user-chat-list></div>
    </section>`
  });
  const shell=root.querySelector('[data-user-h-shell]');
  const valid=()=>{
    if(!active || !shell?.isConnected || state.accountTab!==mode) return false;
    try{assertAccountSession(session);return true;}catch{return false;}
  };
  const error=shell.querySelector('[data-user-chat-error]');
  let timer=0, busy=false;
  const events=new AbortController();
  let detachSend=()=>{};
  root.accountChatDispose=()=>{
    detachSend();
    active=false;
    clearTimeout(timer);
    events.abort();
  };
  const setError=(value)=>{ if(valid())error.textContent=value; };
  const searchInput=shell.querySelector(thread?'[data-user-chat-search]':'[data-account-chat-search]');
  if (!thread) {
    onListMounted?.(shell);
    let rows=[],relationships=Array.isArray(state.relationships)?state.relationships:[],failed=0,loaded=false;
    let supportSummary=null,supportFailed=false;
    const query=state.accountChatListQuery||={status:'all',profession:'',period:'all',sort:'newest',text:''};
    searchInput.value=query.text;
    const collator=new Intl.Collator('ru',{sensitivity:'base',numeric:true});
    const host=shell.querySelector('[data-user-chat-list]');
    const redraw=()=>{
      if(!valid())return;
      const dialogsByTenant=new Map(rows.map(({relationship,conversation})=>[String(relationship.tenantId),conversation]));
      const candidates=relationships.map(relationship=>({relationship,conversation:dialogsByTenant.get(String(relationship.tenantId))||null}));
      const visible=candidates.filter(({relationship,conversation})=>{
        if(!matches(contactSearchText(relationship,contactTitle)+' '+(conversation?.body||''),query.text)) return false;
        if(query.profession&&contactProfile(relationship).profession!==query.profession)return false;
        const unread=Number(conversation?.unreadCount)||0;
        if(query.status==='unread'&&!unread)return false;
        if(query.status==='read'&&(!conversation||unread))return false;
        if(query.status==='empty'&&conversation)return false;
        if(query.period!=='all'){
          const time=Date.parse(conversation?.lastMessageAt),days=Number(query.period);
          if(!Number.isFinite(time)||time<Date.now()-days*86400000)return false;
        }
        return true;
      });
      const time=row=>Date.parse(row.conversation?.lastMessageAt)||0;
      const name=(a,b)=>collator.compare(contactTitle(a.relationship),contactTitle(b.relationship));
      visible.sort((a,b)=>query.sort==='name-asc'?name(a,b):query.sort==='name-desc'?-name(a,b):
        Boolean(a.conversation)!==Boolean(b.conversation)?(a.conversation?-1:1):
        (query.sort==='oldest'?time(a)-time(b):query.sort==='unread'?Number(b.conversation?.unreadCount||0)-Number(a.conversation?.unreadCount||0)||time(b)-time(a):time(b)-time(a))||name(a,b));
      const supportHistory=Boolean(supportSummary?.lastMessageAt);
      const supportUnread=Number(supportSummary?.unreadCount)||0;
      const showSupport=!query.profession&&matches('Поддержка '+(supportSummary?.body||''),query.text)
        &&(query.status==='all'||(query.status==='unread'&&supportUnread>0)||(query.status==='read'&&supportHistory&&!supportUnread)||(query.status==='empty'&&supportSummary&&!supportHistory))
        &&(query.period==='all'||(supportHistory&&Date.parse(supportSummary.lastMessageAt)>=Date.now()-Number(query.period)*86400000));
      const supportRow=showSupport?v2ListEntry({title:'Поддержка',
        subtitle:supportHistory?supportSummary.body||'Вложение':supportSummary?'Напишите в поддержку':supportFailed?'Не удалось загрузить переписку':'Проверяем переписку…',
        rightTop:supportHistory?conversationTime(supportSummary.lastMessageAt):'',rightBottom:supportUnread?String(supportUnread):'',
        className:'user-chat-row'+(supportUnread?' is-unread':''),data:'data-user-support-row',aria:'Открыть чат поддержки'}):null;
      if(!visible.length&&!supportRow) {
        if(!loaded||failed){host.replaceChildren();return;}
        const searching=Boolean(normalize(query.text))||relationships.length>0;
        host.innerHTML=emptyState(searching?'Ничего не найдено':'Контактов пока нет',
          searching?'Попробуйте другой запрос.':'Найдите профессионала через +.');
        return;
      }
      host.innerHTML=v2ListEntries([supportRow,...visible.map(({relationship,conversation},index)=>{
        const title=contactTitle(relationship);
        const unread=Number(conversation?.unreadCount)||0;
        return v2ListEntry({title,subtitle:conversation?conversation.body||'Вложение':loaded&&!failed?'Нет переписки':'Проверяем переписку…',
          rightTop:conversation?conversationTime(conversation.lastMessageAt):'',
          rightBottom:unread>0?String(unread):'',
          className:'user-chat-row'+(unread>0?' is-unread':''),data:'data-user-chat-row="'+index+'"',aria:'Открыть чат с '+title});
      })].filter(Boolean));
      host.querySelector('[data-user-support-row]')?.addEventListener('click',()=>void openSupport());
      host.querySelectorAll('[data-user-chat-row]').forEach(node=>node.addEventListener('click',()=>{
        const row=visible[Number(node.dataset.userChatRow)];
        if(row)void open(row.relationship,row.conversation);
      }));
    };
    const toolbar=shell.querySelector('[data-user-chat-search]');
    const filter=toolbar.querySelector('[data-user-chat-filter]');
    const sort=toolbar.querySelector('[data-user-chat-sort]');
    function drawMenus(){
      const professions=[...new Set((state.relationships||[]).map(r=>contactProfile(r).profession).filter(Boolean))].sort(collator.compare);
      const opts=(key,values)=>values.map(([value,label],i)=>{
        const id='chat-'+key+'-'+i;
        menuActions[id]=()=>{query[key]=value;drawMenus();redraw();};
        return menuOption(id,label,{checked:query[key]===value});
      }).join('');
      filter.querySelector('[data-user-h-dropdown]').innerHTML=
        opts('status',[['all','Все контакты'],['unread','Непрочитанные'],['read','Прочитанные'],['empty','Без переписки']])+
        opts('profession',[['','Все профессии'],...professions.map(p=>[p,p])])+
        opts('period',[['all','За всё время'],['1','За 24 часа'],['7','За 7 дней'],['30','За 30 дней']]);
      sort.querySelector('[data-user-h-dropdown]').innerHTML=opts('sort',
        [['newest','Сначала новые'],['oldest','Сначала старые'],['name-asc','Имя: от А до Я'],['name-desc','Имя: от Я до А'],['unread','Сначала непрочитанные']]);
      filter.querySelector('[data-user-h-menu-toggle]').classList.toggle('is-active',query.status!=='all'||Boolean(query.profession)||query.period!=='all');
      sort.querySelector('[data-user-h-menu-toggle]').classList.toggle('is-active',query.sort!=='newest');
    }
    drawMenus();redraw();
    searchInput.addEventListener('input',()=>{query.text=searchInput.value;redraw();});
    toolbar.addEventListener('submit',event=>{event.preventDefault();searchInput.blur();});
    shell.querySelector('[data-user-chat-create]')?.addEventListener('click',()=>void go('chat-contacts'));
    const read=async()=>{
      if (!valid()||busy||document.hidden)return;
      busy=true;
      if(!loaded)setError('Загрузка…');
      const supportRead=getSupportSummary().then(summary=>{
        if(!valid())return;
        supportSummary=summary;supportFailed=false;redraw();void refreshChatUnread();
      }).catch(()=>{if(valid()){supportFailed=true;redraw();}});
      try{
        // A cached empty contact list must not block chat discovery after a
        // restored or newly linked professional. Fetch the authorized contact list.
        const currentRelationships=await getGlobalAccountRelationships();
        if(!valid())return;
        relationships=currentRelationships;
        state.relationships=relationships;state.relationshipsLoaded=true;
        drawMenus();redraw();
        const result=await loadDirectDialogs(relationships);
        if(!valid())return;
        // A failed refresh is not proof that an existing dialog disappeared.
        rows=[...result.items,...rows.filter(row=>result.failed.includes(row.relationship.tenantId))];
        failed=result.failed.length;loaded=true;
        drawMenus();redraw();
        void refreshChatUnread();
        setError(failed?'Не удалось загрузить часть переписки. Повторяем…':'');
      }catch(e){failed=1;redraw();setError(messageError(e,'Не удалось загрузить диалоги. Повторяем…'));}
      finally{
        await supportRead;
        busy=false;
        if(valid()){clearTimeout(timer);timer=setTimeout(()=>void read(),10000);}
      }
    };
    navigator.serviceWorker?.addEventListener('message',event=>{if(event.data?.type==='va-tools:push-unread')void read();},{signal:events.signal});
    window.addEventListener('focus',()=>void read(),{signal:events.signal});
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)void read();},{signal:events.signal});
    await read();
    return;
  }
  const sends=threadSends(state,session),sendKey=support?'support':'tenant:'+String(selected.tenantId);
  let currentSend=sends.get(sendKey)||null;
  let conversation=support?null:currentSend?.conversation||state.accountChatConversation;
  let pendingSupportSend=currentSend?.supportRetry||null;
  let messages=currentSend?.history||[], searchRows=null, searchRevision=0, signature='', sending=false, generation=0, sendError=false;

  const log=shell.querySelector('[data-user-chat-log]');
  const composer=shell.querySelector('[data-user-chat-composer]');
  const form=composer.querySelector('form');
  const input=form.elements.message;
  const fileInput=form.querySelector('[data-message-attachment-input]');
  const attachmentButton=form.querySelector('[data-message-attachment]');
  const getAttachments=bindMessageAttachments(form,{allowedTypes:support?SUPPORT_ATTACHMENT_TYPES:null});
  const draw=(force=false)=>{
    if(!valid())return;
    const query=searchInput.value.trim();
    if(query&&searchRows===null)return;
    const visible=query?searchRows:currentSend?.status==='processing'?[...messages,currentSend.pending]:messages;
    const next=JSON.stringify(visible);
    if(!force&&signature===next)return;
    const atBottom=log.scrollHeight-log.scrollTop-log.clientHeight<70;
    const first=!signature;
    signature=next;
    log.innerHTML=visible.length?messageThread(formatMessages(visible),{viewer:'account'}):
      emptyState(query?'Ничего не найдено':'Сообщений пока нет',query?'Попробуйте другой запрос.':'Напишите первое сообщение.');
    if(force||first||atBottom)log.scrollTop=log.scrollHeight;
  };
  const supportAcknowledged=new Set();
  let acknowledgingSupport=false;
  async function acknowledgeSupport(){
    if(!support||!valid()||document.hidden||searchInput.value.trim()||acknowledgingSupport)return;
    const observed=new Set([...log.querySelectorAll('[data-message-id]')].map(node=>node.dataset.messageId));
    const ids=messages.filter(row=>row.direction!=='inbound'&&!row.readAt&&observed.has(String(row.id))&&!supportAcknowledged.has(row.id)).map(row=>row.id);
    if(!ids.length)return;
    acknowledgingSupport=true;
    try{
      await markSupportMessagesRead(ids);
      if(valid()){ids.forEach(id=>supportAcknowledged.add(id));void refreshChatUnread(true);}
    }catch{ /* The next visible history refresh retries unconfirmed receipts. */ }
    finally{acknowledgingSupport=false;}
  }
  async function runThreadSearch(){
    const query=searchInput.value.trim(), revision=++searchRevision;
    searchRows=null;
    if(!query){draw(true);setError('');void acknowledgeSupport();return;}
    if(!support&&!conversation)return;
    try{
      const current=support?await getSupportMessages(query):await searchChatMessages(selected.tenantId,conversation.id,query);
      if(!valid()||revision!==searchRevision)return;
      searchRows=current;draw(true);setError('');
    }catch(error){if(valid()&&revision===searchRevision)setError(messageError(error,'Не удалось выполнить поиск')); }
  }
  const searchWrapper=searchInput.closest('.user-chat-thread-search');
  const searchToggle=shell.querySelector('[data-user-chat-find]');
  function closeThreadSearch(){
    if(searchWrapper.hidden)return;
    searchWrapper.hidden=true;
    searchToggle.setAttribute('aria-expanded','false');
    if(searchInput.value){searchInput.value='';void runThreadSearch();}
  }
  searchInput.addEventListener('input',()=>void runThreadSearch());
  searchToggle.addEventListener('click',()=>{
    if(!searchWrapper.hidden){closeThreadSearch();return;}
    searchWrapper.hidden=false;
    searchToggle.setAttribute('aria-expanded','true');
    searchInput.focus();
  });
  const closeOrdinarySearch=()=>{if(!searchInput.value.trim())closeThreadSearch();};
  composer.addEventListener('focusin',closeThreadSearch);
  composer.addEventListener('click',closeThreadSearch);
  log.addEventListener('wheel',closeOrdinarySearch,{passive:true});
  log.addEventListener('touchmove',closeOrdinarySearch,{passive:true});
  log.addEventListener('click',event=>{
    if(!searchInput.value.trim()){closeThreadSearch();return;}
    const match=event.target.closest('[data-message-id]');
    if(!match||event.target.closest('button,a,video,input'))return;
    const id=match.dataset.messageId;
    if(!messages.some(row=>String(row.id)===id))return;
    closeThreadSearch();
    log.querySelector('[data-message-id="'+CSS.escape(id)+'"]')?.scrollIntoView({block:'center'});
  });
  async function read(){
    if(!valid()||busy||sending||document.hidden)return;
    busy=true;
    const revision=generation;
    try{
      if(!support&&!conversation)conversation=await openDirectConversation(selected.tenantId);
      if(!valid())return;
      if(!support&&!conversation)throw new Error('Диалог не найден');
      const current=support?await getSupportMessages():await getChatMessages(selected.tenantId,conversation.id);
      if(!valid()||revision!==generation)return;
      const received=current.some(row=>row.direction==='outbound'&&!messages.some(before=>before.id===row.id));
      const first=!signature;
      composer.hidden=false;
      initMessageComposer(shell);
      messages=current;draw();
      if(support)void acknowledgeSupport();
      else if(received)void refreshChatUnread(true);
      if(!sending&&!sendError)setError('');
      // Composer is measured after it becomes visible. Keep the first render
      // at the newest message once that measurement has settled.
      if(first)requestAnimationFrame(()=>{
        if(valid()&&!searchInput.value.trim())log.scrollTop=log.scrollHeight;
      });
    }catch(e){if(revision===generation&&!sending&&!sendError)setError(messageError(e,'Не удалось загрузить переписку. Повторяем…'));}
    finally{
      busy=false;
      if(valid()){clearTimeout(timer);timer=setTimeout(()=>void read(),5000);}
    }
  }
  const sendButton=form.querySelector('[data-message-send]');
  const lockComposer=locked=>{
    sending=locked;sendButton.disabled=locked;input.readOnly=locked;fileInput.disabled=locked;attachmentButton.disabled=locked;
  };
  const draftText=value=>{input.value=value;input.dispatchEvent(new Event('input'));};
  const applySendResult=job=>{
    if(!valid()||currentSend!==job)return;
    generation++;
    lockComposer(false);
    if(job.status==='sent'){
      currentSend=null;
      messages=[...messages.filter(row=>row.id!==job.item.id),job.item];
      pendingSupportSend=null;sendError=false;setError('');
    }else{
      draftText(job.rawBody);
      getAttachments.set(job.attachments);
      sendError=true;
      setError(messageError(job.error,'Отправка не подтверждена.')+' Проверьте переписку перед повтором.');
    }
    draw(true);
    clearTimeout(timer);timer=setTimeout(()=>void read(),1200);
  };
  detachSend=()=>{if(currentSend?.listener===applySendResult)currentSend.listener=null;};
  function showSend(job){
    currentSend=job;
    composer.hidden=false;initMessageComposer(shell);
    job.listener=applySendResult;
    if(job.status==='processing'){
      lockComposer(true);setError('');draw(true);
    }else applySendResult(job);
  }
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if(!valid()||sending||(!support&&!conversation)||form.dataset.attachmentsLoading==='true')return;
    const rawBody=input.value,body=rawBody.trim(),attachments=getAttachments();
    if(!body&&!attachments.length)return;
    if(attachments.some(file=>support?!SUPPORT_ATTACHMENT_TYPES.includes(String(file.type).toLowerCase()):!(/^(image|video)\\//i.test(String(file.type)))&&String(file.type).toLowerCase()!=='application/pdf')) {setError(support?'Для поддержки доступны PNG, JPEG, WebP, GIF, PDF, MP4, MOV и WebM.':'Можно прикрепить фото, видео или PDF.');return;}
    generation++;sendError=false;
    if(support){
      const draft=JSON.stringify({body,attachments});
      if(pendingSupportSend?.draft!==draft)pendingSupportSend={draft,id:crypto.randomUUID()};
    }
    const job={status:'processing',history:messages,conversation,rawBody,attachments,supportRetry:pendingSupportSend,
      pending:{id:'local:'+crypto.randomUUID(),direction:'inbound',body,attachments,createdAt:new Date().toISOString(),status:'processing'}};
    sends.set(sendKey,job);
    draftText('');getAttachments.set([]);
    showSend(job);
    // The local bubble is processing, not a server receipt. There is one POST,
    // and the validated server ID replaces it even if the user left/reopened the thread.
    try{
      job.item=support?await sendSupportMessage({body,attachments,clientMessageId:job.supportRetry.id}):await sendChatMessage(selected.tenantId,conversation.id,{body,attachments});
      assertAccountSession(session);
      job.status='sent';sends.delete(sendKey);
    }catch(e){
      try{assertAccountSession(session);}catch{sends.delete(sendKey);return;}
      job.status='failed';job.error=e;
    }
    job.listener?.(job);
    job.listener=null;
  });
  navigator.serviceWorker?.addEventListener('message',event=>{if(event.data?.type==='va-tools:push-unread')void read();},{signal:events.signal});
  window.addEventListener('focus',()=>void read(),{signal:events.signal});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)void read();},{signal:events.signal});
  if(currentSend)showSend(currentSend);
  else setError('Загрузка…');
  await read();
}
