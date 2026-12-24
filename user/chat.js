import { accountErrorMessage, accountSession, assertAccountSession, getGlobalAccountRelationships } from '../core/account/index.js';
import { openDirectConversation, getChatMessages, sendChatMessage, loadDirectDialogs } from '../core/chat/api.js';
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
  return [title(relationship),p.code,p.uei,p.profession,p.phone,relationship.code,relationship.uei].join(' ');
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
  mountShell,control,contactTitle,contactProfile,render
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
    state.accountChatConversation=conversation;
    state.accountChatReturn=returnTab;
    return go('chat-thread');
  };
  const search = searchField({name:'chatSearch',placeholder: thread?'Поиск по переписке':'Поиск по имени или коду',aria:'Поиск',data:'data-user-chat-search'});
  mountShell({
    title:thread?contactTitle(selected):choosing?'Контакты':'Чат',
    showBack:thread||choosing,
    backTab:thread?(state.accountChatReturn||'chat'):'chat',
    backLabel:thread&&state.accountChatReturn==='contact-detail'?'Назад в контакт':'Назад в чат',
    navigation:!thread,
    tools:thread?control('search','Поиск по переписке','data-user-chat-find')
      :choosing?'':control('add','Создать диалог','data-user-chat-create'),
    body:thread?`<section class="user-chat-thread" data-user-chat-thread>
      <div class="user-chat-thread-search" hidden>${search}</div>
      <div class="user-chat-log" role="log" aria-live="polite" data-user-chat-log></div>
      <div class="user-chat-error" role="status" data-user-chat-error></div>
      <div data-user-chat-composer hidden>${messageComposer({attachments:true})}</div>
    </section>`:`<section class="user-chat-list">${search}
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
  const searchInput=shell.querySelector('[data-user-chat-search]');
  if (!thread) {
    let rows=[];
    const host=shell.querySelector('[data-user-chat-list]');
    const redraw=()=>{
      if(!valid())return;
      const visible=rows.filter(({relationship,conversation})=>matches(
        contactSearchText(relationship,contactTitle)+' '+(conversation?.body||''),searchInput.value));
      if(!visible.length) {
        host.innerHTML=emptyState(rows.length?'Ничего не найдено':choosing?'Нет контактов':'Пока нет диалогов',
          rows.length?'Попробуйте другой запрос.':choosing?'Профессионалы появятся здесь после взаимодействия.':'Откройте контакт или создайте диалог.');
        return;
      }
      host.innerHTML=v2ListEntries(visible.map(({relationship,conversation},index)=>{
        const profile=contactProfile(relationship);
        const title=contactTitle(relationship);
        return v2ListEntry({title,subtitle:choosing?profile.profession:conversation.body||'Вложение',
          rightTop:choosing?'':conversationTime(conversation.lastMessageAt),
          rightBottom:!choosing&&Number(conversation.unreadCount)>0?String(conversation.unreadCount)+' нов.':'',
          className:'user-chat-row',data:'data-user-chat-row="'+index+'"',aria:'Открыть чат с '+title});
      }));
      host.querySelectorAll('[data-user-chat-row]').forEach(node=>node.addEventListener('click',()=>{
        const row=visible[Number(node.dataset.userChatRow)];
        if(row)void open(row.relationship,row.conversation);
      }));
    };
    searchInput.addEventListener('input',redraw);
    shell.querySelector('[data-user-chat-create]')?.addEventListener('click',()=>void go('chat-contacts'));
    const read=async()=>{
      if (!valid()||busy||document.hidden)return;
      busy=true;
      if(!rows.length)setError('Загрузка…');
      try{
        const relationships=state.relationshipsLoaded?state.relationships:await getGlobalAccountRelationships();
        if(!valid())return;
        state.relationships=relationships;state.relationshipsLoaded=true;
        const result=choosing?{items:relationships.map(relationship=>({relationship})),failed:[]}:await loadDirectDialogs(relationships);
        if(!valid())return;
        rows=result.items;
        redraw();
        setError(result.failed.length?'Не все диалоги загрузились. Повторим при возвращении.':'');
      }catch(e){setError(messageError(e,'Не удалось загрузить диалоги. Вернитесь в чат, чтобы повторить.'));}
      finally{busy=false;}
    };
    window.addEventListener('focus',()=>void read(),{signal:events.signal});
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)void read();},{signal:events.signal});
    await read();
    return;
  }
  let conversation=state.accountChatConversation;
  let messages=[], signature='', sending=false, generation=0, sendError=false;
  const log=shell.querySelector('[data-user-chat-log]');
  const composer=shell.querySelector('[data-user-chat-composer]');
  const form=composer.querySelector('form');
  const input=form.elements.message;
  const fileInput=form.querySelector('[data-message-attachment-input]');
  const attachmentButton=form.querySelector('[data-message-attachment]');
  // The existing messenger API currently accepts image/video, not PDF.
  fileInput.accept='image/*,video/*';
  const getAttachments=bindMessageAttachments(form);
  initMessageComposer(shell);
  const draw=(force=false)=>{
    if(!valid())return;
    const visible=messages.filter(item=>matches(item.body,searchInput.value));
    const next=JSON.stringify(visible);
    if(!force&&signature===next)return;
    const atBottom=log.scrollHeight-log.scrollTop-log.clientHeight<70;
    const first=!signature;
    signature=next;
    log.innerHTML=visible.length?messageThread(formatMessages(visible),{viewer:'account'}):
      emptyState(messages.length?'Ничего не найдено':'Сообщений пока нет',messages.length?'Попробуйте другой запрос.':'Напишите первое сообщение.');
    if(force||first||atBottom)log.scrollTop=log.scrollHeight;
  };
  searchInput.addEventListener('input',()=>draw(true));
  shell.querySelector('[data-user-chat-find]').addEventListener('click',()=>{
    const wrapper=searchInput.closest('.user-chat-thread-search');
    wrapper.hidden=!wrapper.hidden;
    if(wrapper.hidden){searchInput.value='';draw(true);}else searchInput.focus();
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
      messages=current;draw();
      composer.hidden=false;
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
    if(!valid()||sending||!conversation)return;
    const body=input.value.trim(),attachments=getAttachments();
    if(!body&&!attachments.length)return;
    if(attachments.some(file=>!(/^(image|video)\//i.test(String(file.type))))) {setError('Можно прикрепить фото или видео.');return;}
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
