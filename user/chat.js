import { accountErrorMessage, accountSession, assertAccountSession, getGlobalAccountRelationships } from '../core/account/index.js';
import { openDirectConversation, getChatMessages, searchChatMessages, sendChatMessage, loadDirectDialogs, refreshChatUnread } from '../core/chat/api.js';
import { messageThread, messageComposer, initMessageComposer, bindMessageAttachments } from '../ui/chat/index.js';
import { v2ListEntry, v2ListEntries } from '../ui/lists/list-entry.js';
import { searchField } from '../ui/inputs/index.js';
import { emptyState } from '../ui/states/index.js';
import { shortDate, shortDateTime, shortTime } from '../ui/utils/date-time.js';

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
  mountShell,control,contactTitle,contactProfile,listQuery,menuOption,render
}) {
  const session=accountSession();
  let active=true;
  const mode=state.accountTab;
  const thread=mode==='chat-thread';
  const choosing=mode==='chat-contacts';
  const selected=state.accountChatContact;
  if (thread && !selected?.tenantId) {
    state.accountTab='chat';
    return render();
  }
  const go=(tab)=>{ state.accountTab=tab; return render(); };
  const open=(relationship,conversation=null,returnTab='chat')=>{
    state.accountChatContact=relationship;
    state.accountChatConversation=conversation?.id?conversation:null;
    state.accountChatReturn=returnTab;
    return go('chat-thread');
  };
  const search = searchField({name:'chatSearch',placeholder:'Поиск по переписке',aria:'Поиск',data:'data-user-chat-search'});
  const menuActions=Object.create(null);
  mountShell({
    title:thread?contactTitle(selected):choosing?'Контакты':'Чат',
    showBack:thread||choosing,
    backTab:thread?(state.accountChatReturn||'chat'):'chat',
    backLabel:thread&&state.accountChatReturn==='contact-detail'?'Назад в контакт':'Назад в чат',
    navigation:!thread,
    menuActions,
    tools:thread?control('search','Поиск по переписке','data-user-chat-find')
      :choosing?'':control('add','Создать диалог','data-user-chat-create'),
    body:thread?`<section class="user-chat-thread" data-user-chat-thread>
      <div class="user-chat-thread-search" hidden>${search}</div>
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
  root.accountChatDispose=()=>{
    active=false;
    clearTimeout(timer);
    events.abort();
  };
  const setError=(value)=>{ if(valid())error.textContent=value; };
  const searchInput=shell.querySelector(thread?'[data-user-chat-search]':'[data-account-chat-search]');
  if (!thread) {
    let rows=[],relationships=[],failed=0,loaded=false;
    const queryKey=choosing?'accountChatContactQuery':'accountChatListQuery';
    const query=state[queryKey]||={status:'all',profession:'',period:'all',sort:choosing?'name-asc':'newest',text:''};
    searchInput.value=query.text;
    const collator=new Intl.Collator('ru',{sensitivity:'base',numeric:true});
    const host=shell.querySelector('[data-user-chat-list]');
    const redraw=()=>{
      if(!valid())return;
      // Conversations and contacts are separate. An explicit search can find a
      // known professional even before their first message; never invent a chat.
      const dialogsByTenant=new Set(rows.map(({relationship})=>String(relationship.tenantId)));
      const candidates=!choosing&&normalize(query.text)&&query.status==='all'&&query.period==='all'
        ? [...rows,...relationships.filter(relationship=>!dialogsByTenant.has(String(relationship.tenantId)))
          .map(relationship=>({relationship,conversation:null}))] : rows;
      const visible=candidates.filter(({relationship,conversation})=>{
        if(!matches(contactSearchText(relationship,contactTitle)+' '+(conversation?.body||''),query.text)) return false;
        if(query.profession&&contactProfile(relationship).profession!==query.profession)return false;
        const unread=Number(conversation?.unreadCount)||0;
        if(!choosing&&query.status==='unread'&&!unread)return false;
        if(!choosing&&query.status==='read'&&unread)return false;
        if(!choosing&&query.period!=='all'){
          const time=Date.parse(conversation.lastMessageAt),days=Number(query.period);
          if(!Number.isFinite(time)||time<Date.now()-days*86400000)return false;
        }
        return true;
      });
      const time=row=>Date.parse(row.conversation?.lastMessageAt)||0;
      const name=(a,b)=>collator.compare(contactTitle(a.relationship),contactTitle(b.relationship));
      visible.sort((a,b)=>query.sort==='name-asc'?name(a,b):query.sort==='name-desc'?-name(a,b):
        query.sort==='oldest'?time(a)-time(b):query.sort==='unread'?Number(b.conversation?.unreadCount||0)-Number(a.conversation?.unreadCount||0)||time(b)-time(a):time(b)-time(a));
      if(!visible.length) {
        if(!loaded||failed){host.replaceChildren();return;}
        const searching=Boolean(normalize(query.text))||rows.length>0;
        host.innerHTML=emptyState(searching?'Ничего не найдено':choosing?'Нет контактов':'Пока нет диалогов',
          searching?'Попробуйте другой запрос.':choosing?'Профессионалы появятся здесь после взаимодействия.':'Откройте контакт или создайте диалог.');
        return;
      }
      host.innerHTML=v2ListEntries(visible.map(({relationship,conversation},index)=>{
        const profile=contactProfile(relationship);
        const title=contactTitle(relationship);
        const unread=choosing?0:Number(conversation?.unreadCount)||0;
        return v2ListEntry({title,subtitle:choosing||!conversation?profile.profession:conversation.body||'Вложение',
          rightTop:choosing||!conversation?'':conversationTime(conversation.lastMessageAt),
          rightBottom:unread>0?String(unread):'',
          className:'user-chat-row'+(unread>0?' is-unread':''),data:'data-user-chat-row="'+index+'"',aria:'Открыть чат с '+title});
      }));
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
        (choosing?'':opts('status',[['all','Все диалоги'],['unread','Непрочитанные'],['read','Прочитанные']]))+
        opts('profession',[['','Все профессии'],...professions.map(p=>[p,p])])+
        (choosing?'':opts('period',[['all','За всё время'],['1','За 24 часа'],['7','За 7 дней'],['30','За 30 дней']]));
      sort.querySelector('[data-user-h-dropdown]').innerHTML=opts('sort',choosing?[['name-asc','Имя: от А до Я'],['name-desc','Имя: от Я до А']]:
        [['newest','Сначала новые'],['oldest','Сначала старые'],['name-asc','Имя: от А до Я'],['name-desc','Имя: от Я до А'],['unread','Сначала непрочитанные']]);
      filter.querySelector('[data-user-h-menu-toggle]').classList.toggle('is-active',query.status!=='all'||Boolean(query.profession)||query.period!=='all');
      sort.querySelector('[data-user-h-menu-toggle]').classList.toggle('is-active',query.sort!==(choosing?'name-asc':'newest'));
    }
    drawMenus();
    searchInput.addEventListener('input',()=>{query.text=searchInput.value;redraw();});
    toolbar.addEventListener('submit',event=>{event.preventDefault();searchInput.blur();});
    shell.querySelector('[data-user-chat-create]')?.addEventListener('click',()=>void go('chat-contacts'));
    const read=async()=>{
      if (!valid()||busy||document.hidden)return;
      busy=true;
      if(!loaded)setError('Загрузка…');
      try{
        // A cached empty contact list must not block chat discovery after a
        // restored or newly linked professional. Fetch the authorized contact list.
        const currentRelationships=await getGlobalAccountRelationships();
        if(!valid())return;
        relationships=currentRelationships;
        state.relationships=relationships;state.relationshipsLoaded=true;
        if(!choosing){drawMenus();redraw();}
        const result=choosing?{items:relationships.map(relationship=>({relationship})),failed:[]}:await loadDirectDialogs(relationships);
        if(!valid())return;
        // A failed refresh is not proof that an existing dialog disappeared.
        rows=[...result.items,...rows.filter(row=>result.failed.includes(row.relationship.tenantId))];
        failed=result.failed.length;loaded=true;
        drawMenus();redraw();
        if(!choosing)void refreshChatUnread();
        setError(failed?'Не удалось загрузить часть переписки. Повторяем…':'');
      }catch(e){failed=1;redraw();setError(messageError(e,'Не удалось загрузить диалоги. Повторяем…'));}
      finally{
        busy=false;
        if(valid()&&!choosing){clearTimeout(timer);timer=setTimeout(()=>void read(),10000);}
      }
    };
    navigator.serviceWorker?.addEventListener('message',event=>{if(event.data?.type==='va-tools:push-unread')void read();},{signal:events.signal});
    window.addEventListener('focus',()=>void read(),{signal:events.signal});
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)void read();},{signal:events.signal});
    await read();
    return;
  }
  let conversation=state.accountChatConversation;
  let messages=[], searchRows=null, searchRevision=0, signature='', sending=false, generation=0, sendError=false;
  const log=shell.querySelector('[data-user-chat-log]');
  const composer=shell.querySelector('[data-user-chat-composer]');
  const form=composer.querySelector('form');
  const input=form.elements.message;
  const fileInput=form.querySelector('[data-message-attachment-input]');
  const attachmentButton=form.querySelector('[data-message-attachment]');
  const getAttachments=bindMessageAttachments(form);
  initMessageComposer(shell);
  const draw=(force=false)=>{
    if(!valid())return;
    const query=searchInput.value.trim();
    if(query&&searchRows===null)return;
    const visible=query?searchRows:messages;
    const next=JSON.stringify(visible);
    if(!force&&signature===next)return;
    const atBottom=log.scrollHeight-log.scrollTop-log.clientHeight<70;
    const first=!signature;
    signature=next;
    log.innerHTML=visible.length?messageThread(formatMessages(visible),{viewer:'account'}):
      emptyState(query?'Ничего не найдено':'Сообщений пока нет',query?'Попробуйте другой запрос.':'Напишите первое сообщение.');
    if(force||first||atBottom)log.scrollTop=log.scrollHeight;
  };
  async function runThreadSearch(){
    const query=searchInput.value.trim(), revision=++searchRevision;
    searchRows=null;
    if(!query){draw(true);setError('');return;}
    if(!conversation)return;
    try{
      const current=await searchChatMessages(selected.tenantId,conversation.id,query);
      if(!valid()||revision!==searchRevision)return;
      searchRows=current;draw(true);setError('');
    }catch(error){if(valid()&&revision===searchRevision)setError(messageError(error,'Не удалось выполнить поиск')); }
  }
  searchInput.addEventListener('input',()=>void runThreadSearch());
  shell.querySelector('[data-user-chat-find]').addEventListener('click',()=>{
    const wrapper=searchInput.closest('.user-chat-thread-search');
    wrapper.hidden=!wrapper.hidden;
    if(wrapper.hidden){searchInput.value='';void runThreadSearch();}else searchInput.focus();
  });
  async function read(){
    if(!valid()||busy||sending||document.hidden)return;
    busy=true;
    const revision=generation;
    try{
      if(!conversation)conversation=await openDirectConversation(selected.tenantId);
      if(!valid())return;
      if(!conversation)throw new Error('Диалог не найден');
      const current=await getChatMessages(selected.tenantId,conversation.id);
      if(!valid()||revision!==generation)return;
      const received=current.some(row=>row.direction==='outbound'&&!messages.some(before=>before.id===row.id));
      composer.hidden=false;
      messages=current;draw();
      if(received)void refreshChatUnread(true);
      initMessageComposer(shell);
      if(!sending&&!sendError)setError('');
    }catch(e){setError(messageError(e,'Не удалось загрузить переписку. Повторяем…'));}
    finally{
      busy=false;
      if(valid()){clearTimeout(timer);timer=setTimeout(()=>void read(),5000);}
    }
  }
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if(!valid()||sending||!conversation||form.dataset.attachmentsLoading==='true')return;
    const body=input.value.trim(),attachments=getAttachments();
    if(!body&&!attachments.length)return;
    if(attachments.some(file=>!(/^(image|video)\//i.test(String(file.type)))&&String(file.type).toLowerCase()!=='application/pdf')) {setError('Можно прикрепить фото, видео или PDF.');return;}
    sending=true;generation++;sendError=false;
    const sendButton=form.querySelector('[data-message-send]');
    sendButton.disabled=true;
    input.readOnly=true;fileInput.disabled=true;attachmentButton.disabled=true;
    setError('');
    try{
      const item=await sendChatMessage(selected.tenantId,conversation.id,{body,attachments});
      if(!valid())return;
      messages=[...messages.filter(row=>row.id!==item.id),item];
      input.value='';
      input.dispatchEvent(new Event('input'));
      const file=form.querySelector('[data-message-attachment-input]');
      if(file){file.value='';file.dispatchEvent(new Event('change'));}
      draw(true);
    }catch(e){sendError=true;setError(messageError(e,'Отправка не подтверждена. Проверьте переписку перед повтором.'));}
    finally{sending=false;if(valid()){sendButton.disabled=false;input.readOnly=false;fileInput.disabled=false;attachmentButton.disabled=false;clearTimeout(timer);timer=setTimeout(()=>void read(),1200);}}
  });
  window.addEventListener('focus',()=>void read(),{signal:events.signal});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)void read();},{signal:events.signal});
  setError('Загрузка…');
  await read();
}
