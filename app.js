"use strict";
const byId=id=>document.getElementById(id);
const key="margin.workspace.v1";
const initial=()=>({active:"sample",works:[{id:"sample",title:"雾港来信",body:"潮水退去之后，站台上只剩一封没有寄出的信。"}],ideas:[]});
let state=initial(), readError=false, loadedRaw=null;
function validChapters(w){
  const list=w.chapters;
  const trash=w.chapterTrash===undefined?[]:w.chapterTrash;
  if(!Array.isArray(list)||!Array.isArray(trash)||list.length<1||list.length+trash.length>500)return false;
  const ids=new Set();
  for(const c of [...list,...trash]){
    if(!c||typeof c.id!=="string"||!(/^(original|[a-f0-9-]{36})$/u).test(c.id)||ids.has(c.id)||typeof c.title!=="string"||c.title.length>80)return false;
    if(c.id!=="original"&&(typeof c.body!=="string"||!Array.isArray(c.annotations)))return false;
    ids.add(c.id);
  }
  return ids.has("original")&&list.some(c=>c.id===w.activeChapter);
}
const validWork=x=>x&&typeof x.id==="string"&&typeof x.title==="string"&&typeof x.body==="string"&&(x.chapters===undefined?x.chapterTrash===undefined:validChapters(x));
try{
  const raw=loadedRaw=localStorage.getItem(key);
  if(raw){
    const data=JSON.parse(raw);
    if(!Array.isArray(data.works)||!data.works.every(validWork)||(data.trash!==undefined&&(!Array.isArray(data.trash)||!data.trash.every(validWork)))||!Array.isArray(data.ideas)||!data.ideas.every(x=>typeof x==="string")||(data.ideaTrash!==undefined&&(!Array.isArray(data.ideaTrash)||!data.ideaTrash.every(x=>x&&typeof x.text==="string"&&x.meta&&typeof x.meta==="object"))))throw Error("workspace");
    state=data;
  }
}catch{readError=true;}
let ideaIndex=null, signalTrigger=null;
const current=()=>state.works.find(w=>w.id===state.active)||state.works[0];
const titleOf=w=>w.title.trim()||"未命名作品";
const count=text=>[...text.replace(/\s/gu,"")].length;
const headings={home:"叙事罗盘",archive:"黑色手稿档案馆",write:"静谧写作场",inspiration:"灵感频谱"};
let previous=null;
function save(){
  if(readError)return false;
  try{if(localStorage.getItem(key)!==loadedRaw)return false;const next=JSON.stringify(state);localStorage.setItem(key,next);loadedRaw=next;return true;}catch{return false;}
}
function route(){
  const [target,panel]=location.hash.slice(2).split("/");
  const page=Object.hasOwn(headings,target)?target:"home";
  if(sheetAnchor&&sheetAnchor!==page)closeMobileSheet(false);
  document.documentElement.dataset.page=page;
  document.querySelectorAll("[data-screen]").forEach(el=>el.hidden=el.dataset.screen!==page);
  byId("home-back").hidden=page==="home";
  document.title="MARGIN · "+headings[page];
  if(page==="home"||page==="archive")refreshWorks();
  if(page!=="archive"&&backupDialog.open)backupDialog.close();
  if(page!=="write"&&chapterDeleteDialog.open)chapterDeleteDialog.close();
  if(readerDialog.open&&previous!==page)readerDialog.close();
  if(previous!==page&&purgeDialog.open)purgeDialog.close();
  if(previous!==page&&compareDialog.open)compareDialog.close();
  if(previous!==page&&snapDialog.open){if(snapAction.open)snapAction.close();snapDialog.close();}
  if(page!=="write")stopChapterTurn();
  if(writerFocus&&(page!=="write"||panel!==undefined))paintWriterFocus(false);
  if(page==="write"){const opening=previous!=="write";if(opening)showDraft();showPanel(panel);if(opening&&current())applyDraftPosition();}
  if(page==="inspiration"){if(previous!=="inspiration"){ideaIndex=null;signalTrigger=null;}showIdeas();}
  else{if(ideaDeleteDialog.open)ideaDeleteDialog.close();if(ideaTrashDialog.open)ideaTrashDialog.close();}
  if(previous!==null&&previous!==page){byId("main").focus({preventScroll:true});window.scrollTo(0,0);}
  previous=page;
}

const kinds=["句子","情节","人物","世界"];
const statuses=["构思","写作中","完结"];
let workFilter="",ideaFilter="",viewWork=null,folioTimer=0,spectrumTimer=0;
const workStatus=w=>statuses.includes(w.progress)?w.progress:(workText(w).trim()?"写作中":"构思");
const workKind=w=>w.kind==="长篇"||w.kind==="短篇"?w.kind:"";
const valueOf=id=>byId(id).value.trim();
const excerpt=(s,n=75)=>{const chars=[...s.replace(/\s+/gu," ").trim()];return chars.slice(0,n).join("")+(chars.length>n?"…":"");};
const element=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};
const number=(i)=>String(i).padStart(3,"0");
const originalChapter="original";
function chapterList(w){
  return w?.chapters?.length?w.chapters:[{id:originalChapter,title:""}];
}
function activeChapter(w){return chapterList(w).find(c=>c.id===w?.activeChapter)||chapterList(w)[0];}
function chapterDoc(w,c=activeChapter(w)){return c.id===originalChapter?w:c;}
const chapterKey=w=>w?JSON.stringify([w.id,activeChapter(w).id]):null;
const chapterTitle=(c,i)=>c.title.trim()||"第 "+(i+1)+" 章";
const workText=w=>chapterList(w).map(c=>chapterDoc(w,c).body).join("\n");
const workSearchText=w=>[w.title,...chapterList(w).flatMap(c=>[c.title,chapterDoc(w,c).body])].join("\n");
function visibleWorks(){
  const term=valueOf("work-search").toLocaleLowerCase();
  return state.works.filter(w=>(!workFilter||workKind(w)===workFilter||workStatus(w)===workFilter)&&
    (!term||workSearchText(w).toLocaleLowerCase().includes(term)));
}
function selectWork(work,restoreFocus=false,quiet=false){
  const old=state.active;
  state.active=work.id;
  const ok=save();
  if(!ok)state.active=old;
  else viewWork=work.id;
  refreshWorks();
  byId("work-state").textContent=ok?"已选中。回首页点「继续写作」打开这份手稿。":"无法保存选中的手稿。";
  if(restoreFocus)Array.from(byId("works").children).find(e=>e.dataset.work===work.id)?.focus({preventScroll:true});
  if(ok&&!quiet&&motionEnabled()){
    const art=document.querySelector(".atlas-stage");
    delete art.dataset.file;void art.offsetWidth;art.dataset.file="selected";
    clearTimeout(folioTimer);folioTimer=setTimeout(()=>delete art.dataset.file,320);
    sweepAtlasEdge(work.id,1);
  }
  return ok;
}
const visibleWork=rows=>rows.find(x=>x.id===viewWork)||rows.find(x=>x.id===current()?.id)||rows[0];
function refreshWorks(){
  const w=current(), rows=visibleWorks(), shown=visibleWork(rows);
  const line=w&&chapterDoc(w).body.split(/\r?\n/u).filter(s=>s.trim()).at(-1)||"";
  byId("latest-title").textContent=w?titleOf(w):"还没有作品";
  byId("latest-line").textContent=w?(excerpt(line,108)||"这里还没有正文。"):"去作品库新建一本，或从回收站恢复手稿。";
  const action=byId("recent-action");
  action.href=w?"#/write":"#/archive";
  action.firstChild.nodeValue=w?"继续写作 ":"打开作品库 ";
  byId("read-archive").disabled=!shown;
  byId("snapshot-archive").disabled=!shown;
  byId("export-manuscript").disabled=!shown;
  byId("backup-target").textContent=(shown?"当前卡片："+titleOf(shown)+"。":"")+"备份不加密，请妥善保管。";
  byId("trash-work").disabled=!shown;
  byId("trash-work").setAttribute("aria-label",shown?"删除作品："+titleOf(shown):"删除作品");
  byId("trash-count").textContent=String(state.trash?.length||0);
  renderTrash();
  byId("work-empty").hidden=!!shown;
  const index=rows.indexOf(shown);
  const prev=index<0?undefined:rows[index-1], next=index<0?undefined:rows[index+1];
  renderAtlas(prev,shown,next);
  byId("work-prev").disabled=!prev;byId("work-next").disabled=!next;
  byId("work-page").textContent=shown?number(index+1)+" / "+number(rows.length):"00 / 00";
  const works=byId("works");
  works.replaceChildren();
  for(const work of rows){
    const a=element("button");
    a.type="button";a.dataset.work=work.id;
    a.setAttribute("aria-pressed",String(work.id===w?.id));
    a.append(element("span",titleOf(work)),element("small",(work.id==="sample"?"示例 · ":"")+count(workText(work))+" 字"));
    a.addEventListener("click",()=>selectWork(work,true));
    works.append(a);
  }
}
function showDraft(){
  const w=current();
  byId("writer-empty").hidden=!!w;
  for(const name of [".folio-writing-bar",".folio-sheet",".folio-writing-foot"])document.querySelector(name).hidden=!w;
  renderChapters();
  byId("reader-entry").hidden=!w;
  if(!w){loadedDraftKey=null;return;}
  const doc=chapterDoc(w);loadedDraftKey=chapterKey(w);
  byId("draft-title").value=w.title;
  byId("draft").value=doc.body;
  byId("draft-kind").value=workKind(w);
  byId("draft-progress").value=workStatus(w);
  byId("count").textContent=count(doc.body)+" 字";
  byId("save-state").textContent=readError?"无法读取本地存档，改动不会写入":"已载入本地手稿";
}
let writerStampTimer=0,writerStampEnd=0;
function writerSaved(ok,message,error){
  const status=byId("save-state");
  clearTimeout(writerStampTimer);clearTimeout(writerStampEnd);
  delete status.dataset.sealed;
  status.textContent=ok?message:error;
  if(!ok||!motionEnabled())return;
  const chapter=chapterKey(current());
  writerStampTimer=setTimeout(()=>{
    if(previous!=="write"||chapter!==chapterKey(current())||!motionEnabled())return;
    status.dataset.sealed="yes";
    writerStampEnd=setTimeout(()=>delete status.dataset.sealed,1600);
  },320);
}
let inlineNoteMotion=[];
function cancelInlineNoteMotion(){
  for(const animation of inlineNoteMotion)animation.cancel();
  inlineNoteMotion=[];
}
function animateInlineNote(pin){
  cancelInlineNoteMotion();
  const panel=byId("sentence-form");
  if(!motionEnabled()||typeof pin.animate!=="function")return;
  const start=matchMedia("(max-width:649px)").matches?"translateY(6px)":"translateX(6px)";
  inlineNoteMotion=[
    pin.animate([
      {backgroundColor:"#ba626d",boxShadow:"0 0 0 3px #b4515b55"},
      {backgroundColor:"#8b3d49",boxShadow:"0 0 0 0 #b4515b00"}
    ],{duration:280,easing:"ease-out"}),
    panel.animate([{opacity:.6,transform:start},{opacity:1,transform:"none"}],{duration:195,easing:"cubic-bezier(.2,.65,.3,1)"})
  ];
}
function edit(e){
  const w=current(), field=e.target.id;
  if(!w)return;
  const doc=chapterDoc(w);
  w.title=byId("draft-title").value;
  const body=byId("draft").value;
  if(body!==doc.body&&Array.isArray(doc.annotations)&&doc.annotations.length){
    const selected=inlineNote?doc.annotations.findIndex(a=>a?.start===sentenceStart):-1;
    doc.annotations=rebaseNotes(doc.body,body,doc.annotations);
    if(selected>=0){
      const note=doc.annotations[selected];
      if(!Number.isInteger(note.start))dismissInlineNote(false);
      else{
        sentenceStart=note.start;
        sentenceRows=[{start:note.start,end:note.start+note.quote.length,quote:note.quote}];
        byId("sentence-quote").textContent=note.quote;
      }
    }
  }
  doc.body=body;
  if(field==="draft"){
    scheduleDraftMarks();
    const badge=byId("chapter-list").querySelector('[aria-pressed="true"] small');
    if(badge)badge.textContent=count(body)+" 字";
  }
  if(field==="draft-kind")w.kind=byId("draft-kind").value;
  if(field==="draft-progress")w.progress=byId("draft-progress").value;
  if(field==="draft"&&!w.progress)byId("draft-progress").value=workStatus(w);
  byId("count").textContent=count(doc.body)+" 字";
  writerSaved(save(),"已保存到此浏览器","未能保存，请先复制手稿");
}
const metaAt=i=>{
  const raw=Array.isArray(state.ideaMeta)?state.ideaMeta[i]:null;
  return {
    kind:kinds.includes(raw?.kind)?raw.kind:"未分类",
    source:typeof raw?.source==="string"&&raw.source?raw.source:"未注明",
    time:typeof raw?.time==="string"?raw.time:"",
    links:Array.isArray(raw?.links)?raw.links.filter(x=>typeof x==="string"):[]
  };
};
const ideaKeyed=()=>{
  const term=valueOf("idea-search").toLocaleLowerCase();
  return state.ideas.map((text,i)=>({text,i,...metaAt(i)})).filter(o=>
    (!ideaFilter||o.kind===ideaFilter)&&(!term||(o.text+"\n"+o.kind+"\n"+o.source).toLocaleLowerCase().includes(term)));
};
function showIdeas(){
  const filtered=ideaKeyed();
  const selection=filtered.find(o=>o.i===ideaIndex);
  const ticket=byId("signal-ticket"), idle=byId("signal-idle");
  ticket.hidden=!selection;idle.hidden=!!selection;
  if(!selection){ideaIndex=null;signalTrigger=null;}
  byId("signal-idle-text").textContent=filtered.length?"点亮一条信号，看看刚才的念头。":state.ideas.length?"没有符合条件的信号。":"还没有信号，先捕捉一个念头。";
  const detail=byId("signal-file");
  if(!selection||detail.dataset.idea!==String(selection.i)){
    detail.open=false;byId("file-state").textContent="";
  }
  if(selection){ideaIndex=selection.i;detail.dataset.idea=String(selection.i);}
  else{delete detail.dataset.idea;}
  byId("signal-id").textContent=selection?"No."+number(state.ideas.length-selection.i):"FRAGMENT / —";
  const stamp=selection?.time?new Date(selection.time):null;
  byId("signal-time").textContent=stamp&&!Number.isNaN(+stamp)?stamp.toLocaleTimeString("zh-CN",{hour:"2-digit",minute:"2-digit"}):"";
  byId("signal-note").textContent=selection?.text||(state.ideas.length?"没有符合条件的灵感。":"还没有捕捉到灵感。");
  byId("signal-kind").textContent=selection?.kind||"—";
  byId("signal-source").textContent=selection?.source||"—";
  byId("idea-total").textContent=String(state.ideas.length);
  byId("idea-trash-count").textContent=String(ideaTrash().length);
  detail.hidden=!selection;
  const target=byId("file-target"), previousTarget=target.value;
  target.replaceChildren();
  for(const work of state.works){
    const linked=selection?.links.includes(work.id);
    const option=element("option",titleOf(work)+(linked?" · 已写入":""));
    option.value=work.id;option.disabled=!!linked;target.append(option);
  }
  const nextTarget=[previousTarget,current()?.id].find(id=>Array.from(target.options).some(o=>o.value===id&&!o.disabled));
  if(nextTarget)target.value=nextTarget;
  byId("file-idea").querySelector("button").disabled=!Array.from(target.options).some(o=>!o.disabled);
  const list=byId("ideas"), up=byId("signal-upper"), lower=byId("signal-lower");
  list.replaceChildren();up.replaceChildren();lower.replaceChildren();
  const make=(row,lane)=>{
    const button=element("button",undefined,lane?"signal-band":"");
    button.type="button";button.dataset.idea=String(row.i);
    button.setAttribute("aria-expanded",String(row.i===selection?.i));
    button.setAttribute("aria-controls","signal-ticket");
    button.append(element("span",excerpt(row.text,lane?19:36)));
    if(!lane)button.append(element("small",row.kind));
    button.addEventListener("click",()=>{
      if(!lane&&mobileSheet.open)closeMobileSheet(false);
      if(ideaIndex===row.i){closeSignal();return;}
      ideaIndex=row.i;signalTrigger={id:row.i,lane};showIdeas();
      const note=byId("signal-note");
      if(!singleScreen.matches)ticket.scrollIntoView({block:"nearest",inline:"nearest"});
      note.focus({preventScroll:true});
      if(motionEnabled()&&typeof ticket.animate==="function"){
        ticket.animate([
          {opacity:.18,transform:"translateY(7px) scale(.985)"},
          {opacity:1,transform:"none"}
        ],{duration:300,easing:"cubic-bezier(.2,.65,.3,1)"});
      }
    });
    return button;
  };
  filtered.forEach(row=>{const li=element("li");li.append(make(row,false));list.append(li);});
  filtered.slice(0,6).forEach((row,i)=>(i<3?up:lower).append(make(row,true)));
  if(!up.children.length)up.append(element("span","01 / SIGNAL FIELD","signal-band empty"));
  if(!lower.children.length)lower.append(element("span","02 / LOCAL ARCHIVE","signal-band empty"));
}
function closeSignal(){
  const trigger=signalTrigger;ideaIndex=null;signalTrigger=null;showIdeas();
  if(!trigger)return;
  const selector='button[data-idea="'+trigger.id+'"]';
  const from=trigger.lane?(byId("signal-upper").querySelector(selector)||byId("signal-lower").querySelector(selector)):byId("ideas").querySelector(selector);
  const fallback=singleScreen.matches&&!trigger.lane?byId("idea-inbox"):byId("idea-search");
  (from?.getClientRects().length?from:fallback).focus({preventScroll:singleScreen.matches});
}
byId("signal-close").addEventListener("click",closeSignal);
byId("signal-ticket").addEventListener("keydown",e=>{
  if(e.key==="Escape"){e.preventDefault();closeSignal();}
});
const ideaDeleteDialog=byId("idea-delete-dialog"), ideaTrashDialog=byId("idea-trash-dialog");
const ideaTrash=()=>Array.isArray(state.ideaTrash)?state.ideaTrash:[];
let pendingIdeaDelete=null;
function updateIdeas(ideas,ideaMeta,removed){
  const before=state;
  state={...state,ideas,ideaMeta,ideaTrash:removed};
  if(save())return true;
  state=before;return false;
}
function refreshIdeaTrash(){
  const rows=ideaTrash(), list=byId("idea-trash-items");list.replaceChildren();
  byId("idea-trash-count").textContent=String(rows.length);
  if(!rows.length){list.append(element("li","没有删除的灵感。"));return;}
  for(const row of rows){
    const li=element("li"), text=element("p",row.text), restore=element("button","恢复");
    restore.type="button";restore.setAttribute("aria-label","恢复："+excerpt(row.text,30));
    restore.addEventListener("click",()=>{
      if(!ideaTrashDialog.open)return;
      const removed=ideaTrash();
      if(!removed.includes(row))return;
      if(!updateIdeas([row.text,...state.ideas],[row.meta,...state.ideas.map((_,i)=>metaAt(i))],removed.filter(item=>item!==row))){
        byId("idea-trash-status").textContent="未能恢复，回收站未改动。请刷新后再试。";return;
      }
      ideaIndex=null;signalTrigger=null;showIdeas();refreshIdeaTrash();
      byId("idea-trash-status").textContent="已恢复到灵感列表。";byId("idea-trash-close").focus();
    });
    const buttons=element("div",undefined,"purge-buttons");
    buttons.append(restore,purgeButton("灵感",excerpt(row.text,60),"已经写入作品的正文不会改动。",()=>{
      const removed=ideaTrash();
      if(!removed.includes(row))return "这条灵感不在回收站里了。";
      return updateIdeas(state.ideas,state.ideaMeta,removed.filter(item=>item!==row))?"":"未能保存，灵感没有删除。请刷新后再试。";
    },()=>{
      refreshIdeaTrash();
      byId("idea-trash-status").textContent="这条灵感已彻底删除。";byId("idea-trash-close").focus();
    }));
    li.append(text,buttons);list.append(li);
  }
}
byId("signal-delete").addEventListener("click",()=>{
  const row=ideaKeyed().find(o=>o.i===ideaIndex);
  if(!row||ideaDeleteDialog.open)return;
  pendingIdeaDelete={index:row.i,text:row.text};
  byId("idea-delete-preview").textContent=excerpt(row.text,100);
  byId("idea-delete-status").textContent="";ideaDeleteDialog.showModal();
});
byId("idea-delete-cancel").addEventListener("click",()=>ideaDeleteDialog.close());
ideaDeleteDialog.addEventListener("close",()=>{if(!ideaDeleteDialog.open)pendingIdeaDelete=null;});
byId("idea-delete-form").addEventListener("submit",e=>{
  e.preventDefault();
  const p=pendingIdeaDelete;
  if(!ideaDeleteDialog.open||!p||p.index!==ideaIndex||state.ideas[p.index]!==p.text)return;
  const {index,text}=p, row={text,meta:metaAt(index)};
  if(!updateIdeas(state.ideas.filter((_,i)=>i!==index),state.ideas.map((_,i)=>metaAt(i)).filter((_,i)=>i!==index),[row,...ideaTrash()])){
    byId("idea-delete-status").textContent="未能移到回收站，灵感未改动。请刷新后再试。";return;
  }
  pendingIdeaDelete=null;ideaDeleteDialog.close();ideaIndex=null;signalTrigger=null;showIdeas();
  byId("capture-state").textContent="已移到灵感回收站，写入作品的正文未改动。";
  byId("idea-trash-open").focus();
});
byId("idea-trash-open").addEventListener("click",()=>{
  byId("idea-trash-status").textContent="";refreshIdeaTrash();ideaTrashDialog.showModal();
});
byId("idea-trash-close").addEventListener("click",()=>ideaTrashDialog.close());
byId("signal-note").tabIndex=-1;
function bindFilters(id,search,setFilter,refresh){
  byId(search).addEventListener("input",refresh);
  byId(id).addEventListener("click",e=>{
    const button=e.target.closest("button[data-filter]");if(!button)return;
    setFilter(button.dataset.filter);
    byId(id).querySelectorAll("button").forEach(b=>b.setAttribute("aria-pressed",String(b===button)));
    refresh();
  });
}
bindFilters("work-filters","work-search",v=>{workFilter=v;viewWork=null;},refreshWorks);
bindFilters("idea-filters","idea-search",v=>{ideaFilter=v;},()=>showIdeas());
const atlas=byId("atlas-stage"), cardTemplate=byId("manuscript-template");
let atlasCards=new Map(), swipe=null, atlasEdgeLight=null;
function renderAtlas(prev,front,next){
  const alive=new Map();
  for(const [slot,w] of [["prev",prev],["next",next],["front",front]]){
    if(!w)continue;
    const card=atlasCards.get(w.id)||cardTemplate.content.firstElementChild.cloneNode(true);
    card.dataset.slot=slot;
    card.setAttribute("aria-hidden",String(slot!=="front"));
    const data={id:"No."+number(state.works.length-state.works.indexOf(w)),title:titleOf(w),
      tag:[workKind(w),workStatus(w)].filter(Boolean).join(" · "),count:count(workText(w))+" 字",
      excerpt:excerpt(workText(w))||"手稿尚未落笔。"};
    for(const [key,value] of Object.entries(data))card.querySelector('[data-card="'+key+'"]').textContent=value;
    if(!card.isConnected)atlas.append(card);
    alive.set(w.id,card);
  }
  for(const [id,card] of atlasCards)if(!alive.has(id))card.remove();
  atlasCards=alive;
}
function atlasPose(card){
  const css=getComputedStyle(card);
  return {transform:css.transform,filter:css.filter,opacity:css.opacity};
}
function stopAtlasAnimations(){
  for(const card of atlasCards.values())for(const run of card.getAnimations())run.cancel();
  atlasEdgeLight?.cancel();atlasEdgeLight=null;
}
function sweepAtlasEdge(id,delta){
  const edge=atlasCards.get(id)?.querySelector(".atlas-edge-light");
  if(!edge||!motionEnabled()||typeof edge.animate!=="function")return;
  atlasEdgeLight?.cancel();
  edge.dataset.side=delta>0?"right":"left";
  const sweep=atlasEdgeLight=edge.animate([
    {opacity:0,transform:"translateY(-38%)"},
    {opacity:1,transform:"translateY(-18%)",offset:.22},
    {opacity:.93,transform:"translateY(30%)",offset:.69},
    {opacity:0,transform:"translateY(58%)"}
  ],{duration:850,delay:170,easing:"cubic-bezier(.22,.62,.24,1)",fill:"backwards"});
  sweep.finished.then(()=>{if(atlasEdgeLight===sweep)atlasEdgeLight=null;}).catch(()=>{});
}
function adjacentWork(delta){
  const rows=visibleWorks(), index=rows.indexOf(visibleWork(rows));
  return index<0?undefined:rows[index+delta];
}
function atlasReset(smooth=false){
  atlas.dataset.slide=smooth&&motionEnabled()?"settle":"idle";
  atlas.style.removeProperty("--atlas-x");
  atlas.style.removeProperty("--atlas-tilt");
  atlas.style.removeProperty("--atlas-peek");
  atlas.style.removeProperty("--atlas-light-left");
  atlas.style.removeProperty("--atlas-light-right");
}
function turnAtlas(delta){
  const next=adjacentWork(delta);
  if(!next)return false;
  const motion=motionEnabled()&&typeof Element.prototype.animate==="function";
  const before=new Map();
  if(motion)for(const [id,card] of atlasCards)before.set(id,atlasPose(card));
  stopAtlasAnimations();
  clearTimeout(folioTimer);delete atlas.dataset.file;
  atlasReset();
  if(!selectWork(next,false,true))return false;
  if(!motion)return true;
  for(const [id,card] of atlasCards){
    const target=atlasPose(card);
    const source=before.get(id)??{
      transform:"translateX("+(card.dataset.slot==="prev"?-24:24)+"px) "+target.transform,
      filter:target.filter,opacity:0};
    card.animate([source,target],{duration:370,easing:"cubic-bezier(.18,.72,.25,1)"});
  }
  sweepAtlasEdge(next.id,delta);
  return true;
}
for(const [id,delta] of [["work-prev",-1],["work-next",1]])byId(id).addEventListener("click",()=>turnAtlas(delta));
atlas.addEventListener("keydown",e=>{
  if(e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return;
  if(e.key==="ArrowLeft"||e.key==="ArrowRight"){
    e.preventDefault();turnAtlas(e.key==="ArrowLeft"?-1:1);
  }
});
atlas.addEventListener("pointerdown",e=>{
  if(!e.isPrimary||e.button!==0||swipe||!visibleWork(visibleWorks()))return;
  if(e.pointerType==="mouse")atlas.focus({preventScroll:true});
  swipe={id:e.pointerId,x:e.clientX,y:e.clientY,horizontal:false,samples:[{x:e.clientX,t:e.timeStamp}]};
  atlas.setPointerCapture(e.pointerId);
});
atlas.addEventListener("pointermove",e=>{
  if(!swipe||swipe.id!==e.pointerId)return;
  const dx=e.clientX-swipe.x, dy=e.clientY-swipe.y;
  if(!swipe.horizontal){
    if(Math.max(Math.abs(dx),Math.abs(dy))<8)return;
    if(Math.abs(dx)<=Math.abs(dy)*1.15){swipe=null;return;}
    swipe.horizontal=true;stopAtlasAnimations();
    clearTimeout(folioTimer);delete atlas.dataset.file;
    atlas.dataset.slide="drag";
  }
  swipe.samples.push({x:e.clientX,t:e.timeStamp});
  while(swipe.samples.length>1&&e.timeStamp-swipe.samples[0].t>115)swipe.samples.shift();
  const delta=dx<0?1:-1, hasNeighbor=!!adjacentWork(delta);
  const width=Math.max(1,atlas.clientWidth), distance=Math.abs(dx), limit=width*.56;
  const excess=Math.max(0,distance-limit);
  const offset=hasNeighbor?Math.sign(dx)*(Math.min(distance,limit)+excess*.24/(1+excess/width)):dx*.20/(1+distance/(width*.48));
  atlas.style.setProperty("--atlas-x",offset+"px");
  atlas.style.setProperty("--atlas-peek",offset*.72+"px");
  const light=motionEnabled()&&hasNeighbor?Math.min(.22,distance/width*.66):0;
  atlas.style.setProperty("--atlas-light-left",delta<0?light:0);
  atlas.style.setProperty("--atlas-light-right",delta>0?light:0);
  atlas.style.setProperty("--atlas-tilt",motionEnabled()?Math.max(-4,Math.min(4,offset/34))+"deg":"0deg");
});
function finishSwipe(e,commit){
  if(!swipe||swipe.id!==e.pointerId)return;
  const g=swipe;swipe=null;
  if(!g.horizontal)return;
  const dx=e.clientX-g.x, distance=Math.abs(dx);
  const threshold=Math.min(88,Math.max(40,atlas.clientWidth*.15));
  const recent=g.samples.find(s=>e.timeStamp-s.t<=115&&e.timeStamp-s.t>=12);
  const travel=recent?e.clientX-recent.x:0;
  const flick=distance>=24&&recent&&Math.sign(travel)===Math.sign(dx)&&Math.abs(travel)/Math.max(1,e.timeStamp-recent.t)>=.5;
  if(commit&&(distance>=threshold||flick)&&turnAtlas(dx<0?1:-1))return;
  atlasReset(true);
}
atlas.addEventListener("pointerup",e=>finishSwipe(e,true));
for(const event of ["pointercancel","lostpointercapture"])atlas.addEventListener(event,e=>finishSwipe(e,false));
byId("new-work").addEventListener("click",()=>{
  const id=crypto.randomUUID(), old=state.active;
  state.works.unshift({id,title:"",body:""});state.active=id;
  if(!save()){state.works.shift();state.active=old;byId("work-state").textContent="未能保存新作品。";return;}
  viewWork=id;byId("work-search").value="";
  byId("work-filters").querySelector("button[data-filter='']").click();
  byId("work-state").textContent="已新建。回首页点「继续写作」打开它。";
});
function updateShelf(works,trash,active){
  const before=state;
  state={...state,works,trash,active};
  if(save())return true;
  state=before;
  return false;
}
const backupFormat="margin.manuscript", backupMax=8*1024*1024;
const backupKeys=["outline","people","world","notes"];
const record=x=>x&&typeof x==="object"&&!Array.isArray(x);
function notePayload(doc){
  const result=[];
  for(const n of Array.isArray(doc.annotations)?doc.annotations:[]){
    if(!n||typeof n.quote!=="string"||!n.quote||typeof n.text!=="string"||!n.text)continue;
    const start=Number.isSafeInteger(n.start)&&n.start>=0&&doc.body.slice(n.start,n.start+n.quote.length)===n.quote?n.start:null;
    result.push({start,quote:n.quote,text:n.text});
  }
  return result;
}
function payload(w){
  const out={title:w.title,body:w.body,extra:{},annotations:notePayload(w)};
  if(workKind(w))out.kind=workKind(w);
  if(statuses.includes(w.progress))out.progress=w.progress;
  for(const k of backupKeys)if(typeof w.extra?.[k]==="string")out.extra[k]=w.extra[k];
  if(w.chapters){
    const pack=c=>c.id===originalChapter?{id:c.id,title:c.title}:{id:c.id,title:c.title,body:c.body,annotations:notePayload(c)};
    out.chapters=chapterList(w).map(pack);
    if(chapterTrash(w).length)out.chapterTrash=chapterTrash(w).map(pack);
    out.activeChapter=activeChapter(w).id;
  }
  return out;
}
function parseBackup(json){
  const e=JSON.parse(json.replace(/^\uFEFF/u,""));
  const bad=()=>{throw Error("这不是有效的 MARGIN 手稿备份。");};
  if(!record(e)||e.format!==backupFormat)bad();
  if(![1,2].includes(e.version))throw Error("暂不支持这个备份版本。");
  const w=e.work, keys=["title","body","kind","progress","extra","annotations",...(e.version===2?["chapters","activeChapter","chapterTrash"]:[])];
  if(!record(w)||!Object.keys(w).every(k=>keys.includes(k))||typeof w.title!=="string"||!record(w.extra))bad();
  if(w.kind!==undefined&&!["长篇","短篇"].includes(w.kind))bad();
  if(w.progress!==undefined&&!statuses.includes(w.progress))bad();
  if(!Object.entries(w.extra).every(([k,v])=>backupKeys.includes(k)&&typeof v==="string"))bad();
  const checkNotes=doc=>{
    if(typeof doc.body!=="string"||!Array.isArray(doc.annotations))bad();
    const seen=new Set();
    for(const n of doc.annotations){
      if(!record(n)||typeof n.quote!=="string"||!n.quote||typeof n.text!=="string"||!n.text)bad();
      if(n.start!==null){
        if(!Number.isSafeInteger(n.start)||n.start<0||seen.has(n.start)||doc.body.slice(n.start,n.start+n.quote.length)!==n.quote)bad();
        seen.add(n.start);
      }
    }
  };
  checkNotes(w);
  if(e.version===2){
    if(!validChapters(w))bad();
    for(const c of [...w.chapters,...chapterTrash(w)]){
      const root=c.id===originalChapter;
      if(!Object.keys(c).every(k=>(root?["id","title"]:["id","title","body","annotations"]).includes(k)))bad();
      if(!root)checkNotes(c);
    }
  }
  return payload(w);
}
const backupDialog=byId("backup-review"), backupInput=byId("manuscript-file"), backupStatus=byId("backup-state");
let backupPending=null, readTicket=0;
byId("export-manuscript").addEventListener("click",()=>{
  const w=visibleWork(visibleWorks());
  if(!w)return;
  const exportedAt=new Date().toISOString();
  const blob=new Blob([JSON.stringify({format:backupFormat,version:w.chapters?2:1,exportedAt,work:payload(w)},null,2)+"\n"],{type:"application/json;charset=utf-8"});
  if(blob.size>backupMax){backupStatus.textContent="备份超过 8 MiB，未发起下载。";return;}
  const a=element("a"), url=URL.createObjectURL(blob);
  const label=titleOf(w).replace(/[<>:"/\\|?*\x00-\x1f]/gu,"_").slice(0,45);
  a.href=url;a.download="MARGIN-"+label+"-"+exportedAt.slice(0,19).replace(/:/g,"")+"Z.json";
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);
  backupStatus.textContent="已发起「"+titleOf(w)+"」的备份下载，请在浏览器下载列表确认。";
});
byId("import-manuscript").addEventListener("click",()=>{backupStatus.textContent="";backupInput.click();});
backupInput.addEventListener("change",async()=>{
  const ticket=++readTicket, file=backupInput.files[0];
  backupInput.value="";backupPending=null;
  if(!file)return;
  if(file.size>backupMax){backupStatus.textContent="备份文件超过 8 MiB，未导入。";return;}
  backupStatus.textContent="正在读取备份…";
  try{
    const raw=await file.text();
    if(ticket!==readTicket||location.hash!=="#/archive")return;
    const w=parseBackup(raw), labels={outline:"大纲",people:"人物",world:"世界设定",notes:"原整篇注释"};
    const docs=chapterList(w).map(c=>chapterDoc(w,c)), notes=docs.flatMap(d=>d.annotations||[]), orphan=notes.filter(n=>n.start===null).length;
    byId("backup-summary").textContent="《"+titleOf(w)+"》 · "+docs.length+" 章 · "+count(workText(w))+" 字";
    byId("backup-parts").textContent=["正文",...(chapterTrash(w).length?["回收站 "+chapterTrash(w).length+" 章"]:[]),notes.length+" 条逐句批注"+(orphan?"（"+orphan+" 条待定位）":""),...backupKeys.filter(k=>w.extra[k]).map(k=>labels[k])].join(" · ");
    byId("backup-excerpt").textContent=excerpt(workText(w),120)||"暂无正文。";
    byId("backup-review-status").textContent="";backupStatus.textContent="";
    backupPending=w;backupDialog.showModal();
  }catch(err){if(ticket===readTicket)backupStatus.textContent=(err instanceof SyntaxError?"无法读取这份 JSON 备份。":err.message)+" 没有改动现有手稿。";}
});
byId("backup-cancel").addEventListener("click",()=>backupDialog.close());
backupDialog.addEventListener("close",()=>{if(!backupDialog.open)backupPending=null;});
byId("backup-form").addEventListener("submit",e=>{
  e.preventDefault();
  if(!backupPending||!backupDialog.open)return;
  const w={...backupPending,id:crypto.randomUUID()};
  if(!updateShelf([w,...state.works],state.trash||[],state.works.length?state.active:w.id)){
    byId("backup-review-status").textContent="未能保存副本。请检查本地存储空间，或刷新后再试。原手稿未被覆盖。";return;
  }
  backupPending=null;backupDialog.close();byId("work-search").value="";
  byId("work-filters").querySelector("button[data-filter='']").click();
  viewWork=w.id;refreshWorks();
  backupStatus.textContent="已恢复「"+titleOf(w)+"」的独立副本，排在手稿目录最前面。";
  byId("works").querySelector('[data-work="'+w.id+'"]')?.focus({preventScroll:true});
});
function renderTrash(){
  const list=byId("trash-items");
  list.replaceChildren();
  const trash=state.trash||[];
  byId("trash-empty").hidden=trash.length>0;
  for(const work of trash){
    const li=element("li"), restore=element("button","恢复");
    restore.type="button";restore.setAttribute("aria-label","恢复作品："+titleOf(work));
    restore.addEventListener("click",()=>{
      if(!updateShelf([work,...state.works],trash.filter(x=>x!==work),state.works.length?state.active:work.id)){
        byId("work-state").textContent="未能恢复。请刷新后再试。";return;
      }
      refreshWorks();byId("trash-toggle").focus();
      byId("work-state").textContent="已恢复「"+titleOf(work)+"」。";
    });
    const buttons=element("div",undefined,"purge-buttons");
    buttons.append(restore,purgeButton("作品",titleOf(work),"这部作品的正文、章节、批注和资料将从当前浏览器移除。已导出的文件不会被删除。",()=>{
      const removed=state.trash||[];
      if(!removed.includes(work))return "这部作品不在回收站里了。";
      if(readSnapshots().rows.some(row=>row.workId===work.id))return "这部作品还有快照。请先恢复作品并移除快照，再来彻底删除，避免把快照留成打不开的版本。";
      return updateShelf(state.works,removed.filter(item=>item!==work),state.active)?"":"未能保存，作品没有删除。请刷新后再试。";
    },()=>{
      refreshWorks();byId("work-state").textContent="作品已彻底删除。";byId("trash-toggle").focus();
    }));
    li.append(element("span",titleOf(work)),buttons);list.append(li);
  }
}
byId("trash-toggle").addEventListener("click",()=>{
  const panel=byId("work-trash");
  panel.hidden=!panel.hidden;
  byId("trash-toggle").setAttribute("aria-expanded",String(!panel.hidden));
});
const deleteDialog=byId("trash-confirm");
let pendingWork=null;
byId("trash-work").addEventListener("click",()=>{
  pendingWork=visibleWork(visibleWorks());
  if(!pendingWork)return;
  byId("trash-description").textContent="把「"+titleOf(pendingWork)+"」移到回收站？正文和写作资料都可以恢复。";
  deleteDialog.showModal();
});
byId("trash-form").addEventListener("submit",e=>{
  e.preventDefault();
  const accept=e.submitter?.id==="trash-accept", work=pendingWork;
  pendingWork=null;
  deleteDialog.close();
  if(!accept||!state.works.includes(work))return;
  const i=state.works.indexOf(work), works=state.works.filter(x=>x!==work);
  const next=(works[i]||works[i-1])?.id??null;
  if(!updateShelf(works,[work,...(state.trash||[])],state.active===work.id?next:state.active)){
    byId("work-state").textContent="未能移动作品，内容没有改动。请刷新后再试。";return;
  }
  viewWork=null;refreshWorks();byId("trash-toggle").focus();
  byId("work-state").textContent="已将「"+titleOf(work)+"」移到回收站。";
});
deleteDialog.addEventListener("close",()=>{if(!deleteDialog.open)pendingWork=null;});
byId("draft-kind").addEventListener("change",edit);
byId("draft-progress").addEventListener("change",edit);

const singleScreen=matchMedia("(max-width: 649px), (pointer: coarse) and (max-height: 540px) and (max-width: 1000px)");
const mobileSheet=byId("mobile-sheet"), sheetBody=byId("mobile-sheet-body");
let sheetNodes=[], sheetAnchor=null, sheetTrigger=null;
function restoreSheet(){
  for(const [node,anchor] of sheetNodes)anchor.replaceWith(node);
  sheetNodes=[];sheetAnchor=null;sheetTrigger=null;
}
function closeMobileSheet(restoreFocus=true){
  if(!mobileSheet.open)return;
  const focus=sheetTrigger;
  mobileSheet.close();restoreSheet();
  if(restoreFocus&&focus?.isConnected)focus.focus({preventScroll:true});
}
function openMobileSheet(title,nodes,trigger){
  closeMobileSheet(false);
  byId("mobile-sheet-title").textContent=title;
  sheetAnchor=document.documentElement.dataset.page;
  sheetTrigger=trigger;
  sheetNodes=nodes.map(node=>{
    const anchor=document.createComment("mobile-sheet");
    node.before(anchor);sheetBody.append(node);
    return [node,anchor];
  });
  mobileSheet.showModal();
}
mobileSheet.addEventListener("close",()=>{if(!mobileSheet.open)restoreSheet();});
byId("mobile-sheet-close").addEventListener("click",()=>closeMobileSheet());
singleScreen.addEventListener?.("change",()=>{if(!singleScreen.matches)closeMobileSheet(false);});
byId("mobile-work-tools").addEventListener("click",event=>{
  openMobileSheet("手稿目录与管理",[byId("work-index")],event.currentTarget);
});
byId("idea-inbox").addEventListener("click",event=>{
  if(singleScreen.matches){openMobileSheet("灵感收件箱",[byId("ideas")],event.currentTarget);return;}
  byId("inbox-heading").focus({preventScroll:true});
  byId("inbox-heading").scrollIntoView({block:"nearest"});
});
byId("idea-open").addEventListener("click",event=>{
  if(singleScreen.matches){
    const form=byId("capture");form.hidden=false;
    openMobileSheet("捕捉灵感",[form,byId("capture-state")],event.currentTarget);
    byId("idea").focus({preventScroll:true});return;
  }
  const form=byId("capture");form.hidden=!form.hidden;
  byId("idea-open").setAttribute("aria-expanded",String(!form.hidden));
  if(!form.hidden)byId("idea").focus();
});
byId("file-idea").addEventListener("submit",e=>{
  e.preventDefault();
  const row=ideaKeyed().find(o=>o.i===ideaIndex);
  const work=state.works.find(w=>w.id===byId("file-target").value);
  if(!row||!work||row.links.includes(work.id))return;
  const chapter=chapterDoc(work), oldBody=chapter.body, oldMeta=state.ideaMeta, meta=state.ideas.map((_,i)=>metaAt(i));
  meta[row.i].links.push(work.id);
  state.ideaMeta=meta;
  chapter.body=oldBody+(oldBody&&!oldBody.endsWith("\n\n")?(oldBody.endsWith("\n")?"\n":"\n\n"):"")+row.text;
  if(!save()){chapter.body=oldBody;state.ideaMeta=oldMeta;byId("file-state").textContent="未能写入，正文没有改动。";return;}
  showIdeas();byId("file-state").textContent="已追加到《"+titleOf(work)+"》末尾，原灵感仍保留。";
});
byId("capture").addEventListener("submit",e=>{
  e.preventDefault();
  const field=byId("idea"), value=field.value.trim(), status=byId("capture-state");
  if(!value){status.textContent="先写一句再捕捉。";return;}
  const oldMeta=state.ideaMeta;
  state.ideaMeta=[{kind:byId("idea-kind").value,source:valueOf("idea-source")||"突发念头",time:new Date().toISOString(),links:[]},...state.ideas.map((_,i)=>metaAt(i))];
  state.ideas.unshift(value);
  if(!save()){state.ideas.shift();state.ideaMeta=oldMeta;status.textContent="没有保存成功，内容还在输入框。";return;}
  ideaIndex=null;signalTrigger=null;field.value="";byId("idea-source").value="";byId("idea-search").value="";
  ideaFilter="";byId("idea-filters").querySelector("button[data-filter='']").click();
  status.textContent="灵感已保存在此浏览器。";
  if(motionEnabled()){
    const stage=document.querySelector(".spectrum-stage");
    delete stage.dataset.capture;void stage.offsetWidth;stage.dataset.capture="pinned";
    clearTimeout(spectrumTimer);spectrumTimer=setTimeout(()=>delete stage.dataset.capture,620);
  }
});
const panels={outline:"大纲",people:"人物",world:"世界",notes:"注记"};
let activePanel=null, sentenceWork=null, sentenceStart=null, sentenceRows=[];
let returnToMarker=false, noteView=null, draftView=null, inlineNote=false;
let draftMarkFrame=0, draftMarks=[];
const draftEditor=byId("draft"), marksViewport=byId("draft-marks"), marksMeasure=byId("draft-measure"), marksLayer=byId("draft-mark-layer");
function scheduleDraftMarks(){
  if(!draftMarkFrame)draftMarkFrame=requestAnimationFrame(()=>{draftMarkFrame=0;renderDraftMarks();});
}
function syncDraftMarks(){
  const top=draftEditor.scrollTop, height=draftEditor.clientHeight;
  marksLayer.style.transform="translateY("+(-top)+"px)";
  for(const {button,y} of draftMarks)button.style.visibility=y>=top&&y+14<=top+height?"visible":"hidden";
}
function renderDraftMarks(){
  const w=chapterDoc(current()), view=draftEditor.getBoundingClientRect();
  const notes=(Array.isArray(w?.annotations)?w.annotations:[]).filter(n=>n&&Number.isInteger(n.start)&&n.quote&&w.body.slice(n.start,n.start+n.quote.length)===n.quote).sort((a,b)=>a.start-b.start);
  if(!notes.length||!view.width||draftEditor.hidden){
    marksViewport.hidden=true;marksLayer.replaceChildren();marksMeasure.textContent="";draftMarks=[];return;
  }
  const page=byId("writing-surface").getBoundingClientRect(), style=getComputedStyle(draftEditor);
  marksViewport.hidden=false;
  Object.assign(marksViewport.style,{left:(view.left-page.left+draftEditor.clientLeft)+"px",top:(view.top-page.top+draftEditor.clientTop)+"px",width:draftEditor.clientWidth+"px",height:draftEditor.clientHeight+"px"});
  for(const k of ["fontFamily","fontSize","fontWeight","fontStyle","lineHeight","letterSpacing","textIndent","tabSize","wordSpacing","padding"])marksMeasure.style[k]=style[k];
  const run=document.createTextNode(w.body);
  marksMeasure.replaceChildren(run);
  const base=marksMeasure.getBoundingClientRect(), range=document.createRange(), fresh=new Map();
  const existing=new Map(draftMarks.map(m=>[m.start,m.button]));
  for(const [i,n] of notes.entries()){
    const end=n.start+n.quote.length;
    range.setStart(run,end-[...n.quote].at(-1).length);range.setEnd(run,end);
    const edge=range.getBoundingClientRect();
    const x=Math.max(0,Math.min(draftEditor.clientWidth-18,edge.right-base.left-7)), y=Math.max(0,edge.bottom-base.top-4);
    const button=existing.get(n.start)||element("button",undefined,"draft-note-pin");
    if(!existing.has(n.start))marksLayer.append(button);
    button.type="button";
    button.dataset.start=String(n.start);
    button.textContent=String(i+1);
    button.setAttribute("aria-label","查看正文注释 "+(i+1));
    button.setAttribute("aria-controls","sentence-form");
    button.setAttribute("aria-expanded",String(inlineNote&&sentenceStart===n.start));
    Object.assign(button.style,{left:x+"px",top:y+"px"});
    fresh.set(n.start,{start:n.start,button,y});
  }
  for(const [start,button] of existing)if(!fresh.has(start))button.remove();
  draftMarks=[...fresh.values()];syncDraftMarks();
}
draftEditor.addEventListener("scroll",syncDraftMarks,{passive:true});
new ResizeObserver(scheduleDraftMarks).observe(draftEditor);
document.fonts?.ready.then(scheduleDraftMarks);
function paintInlineNote(){
  const work=chapterDoc(current()), row=sentenceRows.find(s=>s.start===sentenceStart);
  const note=work?.annotations?.find(n=>row&&n.start===row.start&&n.quote===row.quote);
  byId("sentence-quote").textContent=row?.quote||"";
  byId("sentence-text").value=note?.text||"";
  byId("sentence-text").disabled=!row;
  byId("save-sentence").disabled=!row;
  byId("remove-sentence").hidden=!note;
  byId("sentence-status").textContent="";
}
marksLayer.addEventListener("click",e=>{
  const pin=e.target.closest(".draft-note-pin");
  if(!pin||draftEditor.hidden||!flushSentence())return;
  const start=Number(pin.dataset.start), project=current(), work=chapterDoc(project);
  if(inlineNote&&start===sentenceStart){closeSentence();return;}
  const note=work?.annotations?.find(n=>n.start===start);
  if(!note||work.body.slice(start,start+note.quote.length)!==note.quote)return;
  inlineNote=true;sentenceWork=chapterKey(project);sentenceStart=start;
  sentenceRows=[{start,end:start+note.quote.length,quote:note.quote}];
  const aside=byId("sidebar-note");
  aside.dataset.inlineNote="on";aside.hidden=false;
  byId("general-panel").hidden=true;byId("sentence-panel").hidden=false;byId("sentence-form").hidden=false;
  byId("sentence-text").dataset.dirty="no";
  paintInlineNote();scheduleDraftMarks();animateInlineNote(pin);
  const heading=byId("sentence-form-title");heading.tabIndex=-1;heading.focus({preventScroll:true});
});
function dismissInlineNote(restoreFocus){
  cancelInlineNoteMotion();
  const start=sentenceStart, aside=byId("sidebar-note");
  inlineNote=false;sentenceStart=null;
  delete aside.dataset.inlineNote;
  aside.hidden=!activePanel;
  byId("general-panel").hidden=activePanel==="notes";
  byId("sentence-panel").hidden=true;byId("sentence-form").hidden=true;
  byId("sentence-text").dataset.dirty="no";
  scheduleDraftMarks();
  if(restoreFocus)(marksLayer.querySelector('[data-start="'+start+'"]')||draftEditor).focus({preventScroll:true});
}
const noteTool=document.querySelector('.writer-tools a[href="#/write/notes"]');
const segmenter=typeof Intl.Segmenter==="function"?new Intl.Segmenter(["zh","en"],{granularity:"sentence"}):null;
function sentences(text){
  const out=[];
  for(const line of text.matchAll(/[^\r\n]+/g)){
    const plain=line[0];
    const parts=segmenter?segmenter.segment(plain):Array.from(plain.matchAll(/[^。！？!?]+[。！？!?]*|[。！？!?]+/g),m=>({segment:m[0],index:m.index}));
    for(const part of parts){
      const quote=part.segment.trim();
      if(!quote)continue;
      const start=line.index+part.index+part.segment.length-part.segment.trimStart().length;
      out.push({start,end:start+quote.length,quote});
    }
  }
  return out;
}
function rebaseNotes(before,after,notes){
  let head=0,tail=0;
  while(head<Math.min(before.length,after.length)&&before[head]===after[head])head++;
  while(tail<Math.min(before.length,after.length)-head&&before.at(-tail-1)===after.at(-tail-1))tail++;
  const previousEnd=before.length-tail, delta=after.length-before.length;
  const rows=new Map(sentences(after).map(row=>[row.start,row]));
  return notes.map(note=>{
    if(!Number.isInteger(note.start))return note;
    const a=note.start,b=a+note.quote.length;
    if(before.slice(a,b)!==note.quote)return {...note,start:null};
    const unchanged=rows.get(b<=head?a:a>=previousEnd?a+delta:-1);
    if(unchanged?.quote===note.quote)return {...note,start:unchanged.start};
    const revised=rows.get(a);
    if(a<head&&previousEnd<b&&revised?.end===b+delta)return {...note,quote:revised.quote};
    return {...note,start:null};
  });
}
function showSentencePanel(){
  const project=current(), w=chapterDoc(project), id=chapterKey(project), preview=byId("annotated-draft"), readingTop=preview.scrollTop;
  sentenceRows=sentences(w.body);
  if(sentenceWork!==id){
    sentenceWork=id;
    sentenceStart=null;
  }
  const notes=Array.isArray(w.annotations)?w.annotations.filter(x=>x&&typeof x.text==="string"&&typeof x.quote==="string"):[];
  const byStart=new Map(notes.filter(x=>Number.isInteger(x.start)).map(x=>[x.start,x]));
  const found=new Set();
  let end=0, ordinal=0;
  preview.replaceChildren();
  for(const row of sentenceRows){
    let note=byStart.get(row.start);
    if(note?.quote!==row.quote)note=null;
    if(note)found.add(note);
    const run=element("span",undefined,"noted-run");
    const button=element("span",row.quote,"note-sentence");
    button.setAttribute("role","button");button.tabIndex=0;button.dataset.start=String(row.start);
    button.setAttribute("aria-pressed",String(row.start===sentenceStart));
    if(note)button.classList.add("has-note");
    run.append(button);
    if(note){
      const mark=element("button",String(++ordinal),"note-marker");
      mark.type="button";mark.dataset.start=String(row.start);
      mark.setAttribute("aria-label","查看注释 "+ordinal);
      mark.setAttribute("aria-controls","sentence-form");
      mark.setAttribute("aria-expanded",String(row.start===sentenceStart));
      run.append(mark);
    }
    preview.append(document.createTextNode(w.body.slice(end,row.start)),run);end=row.end;
  }
  preview.append(document.createTextNode(w.body.slice(end)));
  preview.scrollTop=readingTop;
  if(!sentenceRows.length)preview.append(element("p","先写一句正文，再回来加注。","sentence-tip"));
  const legacy=typeof project.extra?.notes==="string"?project.extra.notes:"";
  byId("legacy-note").hidden=!legacy;byId("legacy-text").textContent=legacy;
  const unplaced=notes.filter(n=>!found.has(n));
  byId("unplaced-notes").hidden=!unplaced.length;
  const list=byId("unplaced-list");list.replaceChildren();
  for(const note of unplaced){
    const item=element("li");
    item.append(element("strong",note.quote),element("p",note.text));
    list.append(item);
  }
  const row=sentenceRows.find(s=>s.start===sentenceStart);
  const note=row&&found.has(byStart.get(row.start))?byStart.get(row.start):null;
  byId("sentence-form").hidden=!row;
  byId("sentence-quote").textContent=row?.quote||"";
  byId("sentence-text").value=note?.text||"";
  byId("sentence-text").disabled=!row;
  byId("save-sentence").disabled=!row;
  byId("remove-sentence").hidden=!note;
  byId("sentence-status").textContent="";
}
function flushSentence(){
  const field=byId("sentence-text");
  return byId("sentence-form").hidden||field.dataset.dirty!=="yes"||!field.value.trim()||saveSentence(false,false);
}
function closeSentence(){
  if(!flushSentence())return;
  if(inlineNote){dismissInlineNote(true);return;}
  const start=sentenceStart;
  sentenceStart=null;
  byId("sentence-text").dataset.dirty="no";
  showSentencePanel();
  const target=byId("annotated-draft").querySelector((returnToMarker?".note-marker":".note-sentence")+'[data-start="'+start+'"]');
  (target||noteTool).focus({preventScroll:true});
}
function chooseSentence(row,marker){
  if(row.start===sentenceStart&&marker){closeSentence();return;}
  if(!flushSentence())return;
  sentenceStart=row.start;
  returnToMarker=marker;
  byId("sentence-text").dataset.dirty="no";
  showSentencePanel();
  // Reading an existing note should not bring up a phone keyboard.
  const heading=byId("sentence-form-title");
  heading.tabIndex=-1;
  heading.focus({preventScroll:true});
}
function saveSentence(remove,repaint=true){
  const work=chapterDoc(current()), row=sentenceRows.find(x=>x.start===sentenceStart), field=byId("sentence-text");
  if(!work||!row)return false;
  const value=field.value.trim();
  if(!remove&&!value){
    byId("sentence-status").textContent="请写点内容，或点「移除注释」。";return false;
  }
  const old=work.annotations;
  const notes=(Array.isArray(old)?old:[]).filter(x=>x?.start!==row.start||x?.quote!==row.quote);
  if(!remove)notes.push({start:row.start,quote:row.quote,text:value});
  work.annotations=notes;
  if(!save()){
    work.annotations=old;
    byId("sentence-status").textContent="没能保存。先复制这条注释，再刷新试试。";
    return false;
  }
  field.dataset.dirty="no";
  if(repaint){if(inlineNote)paintInlineNote();else showSentencePanel();}
  scheduleDraftMarks();
  byId("sentence-status").textContent=remove?"已移除注释。":"已保存。";
  return true;
}
byId("annotated-draft").addEventListener("click",e=>{
  const button=e.target.closest("[data-start]");
  const row=button&&sentenceRows.find(x=>x.start===Number(button.dataset.start));
  if(row)chooseSentence(row,button.matches(".note-marker"));
});
byId("annotated-draft").addEventListener("keydown",e=>{
  if(!e.target.matches(".note-sentence")||!["Enter"," "].includes(e.key))return;
  e.preventDefault();e.target.click();
});
byId("sentence-form").addEventListener("submit",e=>{e.preventDefault();saveSentence(false);});
byId("sentence-text").addEventListener("input",e=>{e.target.dataset.dirty="yes";});
byId("sentence-text").addEventListener("change",e=>{
  if(e.target.dataset.dirty==="yes"&&e.target.value.trim())saveSentence(false,false);
});
byId("remove-sentence").addEventListener("click",()=>{if(saveSentence(true,false)){returnToMarker=false;closeSentence();}});
byId("close-sentence").addEventListener("click",closeSentence);
byId("sentence-form").addEventListener("keydown",e=>{
  if(e.key==="Escape"&&!e.isComposing){e.preventDefault();closeSentence();}
});
document.addEventListener("click",e=>{
  const link=e.target.closest('a[href^="#/"]');
  if(!link||(!inlineNote&&activePanel!=="notes")||!location.hash.startsWith("#/write")||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
  if(!flushSentence()){e.preventDefault();return;}
  if(link===noteTool&&activePanel==="notes"){e.preventDefault();location.hash="#/write";}
});
const focusScreen=document.querySelector('[data-screen="write"]');
const focusButton=byId("writer-focus-toggle");
let writerFocus=false, focusPreviousPanel=null, focusChanging=false;
function paintWriterFocus(on){
  writerFocus=on;
  focusScreen.toggleAttribute("data-paper-focus",on);
  focusButton.setAttribute("aria-pressed",String(on));
  focusButton.textContent=on?"退出专注":"只留纸面";
}
function focusTools(){
  return Array.from(focusScreen.querySelectorAll(".write-head,#draft-title,#draft-kind,#draft-progress,#chapter-bar,#reader-entry,.writer-tools,#paper-resize,.folio-writing-foot")).filter(el=>el.getClientRects().length);
}
async function toggleWriterFocus(){
  if(focusChanging||previous!=="write"||!current())return;
  const on=!writerFocus;
  if(on&&activePanel==="notes"&&!flushSentence())return;
  const chapter=chapterKey(current());
  const animate=motionEnabled()&&typeof focusButton.animate==="function";
  const movement={duration:140,easing:"ease-out"};
  focusChanging=true;
  try{
    if(on&&animate){
      const animations=focusTools().map(el=>el.animate([{opacity:1},{opacity:0,transform:"translateY(-4px)"}],movement));
      await Promise.allSettled(animations.map(a=>a.finished));
    }
    if(previous!=="write"||chapterKey(current())!==chapter)return;
    if(on&&activePanel==="notes"&&!flushSentence())return;
    if(on){
      focusPreviousPanel=activePanel;
      if(activePanel==="notes")showPanel(null);
    }
    const paper=byId("writing-surface");
    const editor=byId("draft");
    const paperTop=paper.getBoundingClientRect().top;
    const top=editor.scrollTop;
    paintWriterFocus(on);
    if(!on&&focusPreviousPanel==="notes"){
      if(!inlineNote||flushSentence())showPanel("notes");
    }
    if(!editor.hidden)editor.scrollTop=top;
    const delta=paper.getBoundingClientRect().top-paperTop;
    if(window.scrollY>0&&Math.abs(delta)>1)window.scrollBy({top:delta,behavior:"instant"});
    focusButton.focus({preventScroll:true});
    scheduleDraftMarks();
    if(!on&&animate)for(const el of focusTools())el.animate([{opacity:0,transform:"translateY(-4px)"},{opacity:1,transform:"none"}],{duration:190,easing:"ease-out"});
  }finally{focusChanging=false;}
}
focusButton.addEventListener("click",toggleWriterFocus);

function showPanel(panel){
  if(inlineNote)dismissInlineNote(false);
  activePanel=current()&&Object.hasOwn(panels,panel)?panel:null;
  byId("sidebar-note").hidden=!activePanel;
  const annotating=activePanel==="notes";
  byId("general-panel").hidden=annotating;
  byId("sentence-panel").hidden=!annotating;
  const preview=byId("annotated-draft"), editor=byId("draft");
  const switching=preview.hidden===annotating, w=current();
  const identity=chapterKey(w), body=chapterDoc(w)?.body;
  const matching=(v)=>v?.id===identity&&v?.body===body;
  const from=preview.hidden?editor:preview, outerTop=window.scrollY;
  const fraction=from.scrollTop/Math.max(1,from.scrollHeight-from.clientHeight);
  if(switching&&annotating)rememberDraft(true);
  if(switching&&annotating)draftView={id:identity,body,top:editor.scrollTop,start:editor.selectionStart,end:editor.selectionEnd,direction:editor.selectionDirection};
  if(switching&&!annotating)noteView={id:identity,body,top:preview.scrollTop};
  preview.hidden=!annotating;
  editor.hidden=annotating;
  if(annotating)marksViewport.hidden=true;
  else scheduleDraftMarks();
  if(annotating){
    byId("sentence-text").dataset.dirty="no";
    showSentencePanel();
    if(switching)preview.scrollTop=matching(noteView)?noteView.top:fraction*Math.max(0,preview.scrollHeight-preview.clientHeight);
  }else if(switching&&matching(draftView)){
    editor.setSelectionRange(draftView.start,draftView.end,draftView.direction);
    editor.scrollTop=draftView.top;
  }else if(switching&&!annotating)applyDraftPosition();
  if(switching&&previous==="write")window.scrollTo({top:outerTop,behavior:"instant"});
  document.querySelectorAll(".writer-tools a").forEach(a=>a.getAttribute("href")==="#/write/"+activePanel?a.setAttribute("aria-current","true"):a.removeAttribute("aria-current"));
  if(!activePanel||annotating)return;
  byId("general-panel").querySelector("label").textContent=panels[activePanel];
  const extra=current().extra;
  byId("sidebar-text").value=typeof extra?.[activePanel]==="string"?extra[activePanel]:"";
}
byId("sidebar-text").addEventListener("input",e=>{
  if(!activePanel)return;
  const w=current();if(!w)return;w.extra={...w.extra,[activePanel]:e.target.value};
  writerSaved(save(),"已保存到本机浏览器","未能保存，请先复制内容");
});
const positionKey="margin.chapter-position.v1";
const positions=new Map();
try{
  const stored=JSON.parse(localStorage.getItem(positionKey)||"[]");
  if(Array.isArray(stored))for(const pair of stored.slice(-120))if(Array.isArray(pair)&&typeof pair[0]==="string"&&
      pair[1]&&["top","start","end"].every(k=>Number.isFinite(pair[1][k])&&pair[1][k]>=0))positions.set(pair[0],pair[1]);
}catch{}
let loadedDraftKey=null, positionTimer=0;
function savePositions(){
  clearTimeout(positionTimer);positionTimer=0;
  try{localStorage.setItem(positionKey,JSON.stringify([...positions].slice(-120)));}catch{}
}
function rememberDraft(immediate=false){
  const editor=byId("draft"), k=chapterKey(current());
  if(!k||loadedDraftKey!==k||editor.hidden||editor.closest("[data-screen]").hidden)return;
  const pos={top:editor.scrollTop,start:editor.selectionStart,end:editor.selectionEnd,direction:editor.selectionDirection};
  positions.delete(k);positions.set(k,pos);
  if(immediate)savePositions();
  else{clearTimeout(positionTimer);positionTimer=setTimeout(savePositions,180);}
}
function applyDraftPosition(){
  const editor=byId("draft"), pos=positions.get(loadedDraftKey);
  editor.setSelectionRange(pos?.start||0,pos?.end||0,pos?.direction||"none");
  if(!editor.hidden)editor.scrollTop=pos?.top||0;
}
for(const event of ["scroll","keyup","pointerup","input","blur"])
  byId("draft").addEventListener(event,()=>rememberDraft(false),{passive:true});
window.addEventListener("pagehide",()=>{rememberDraft(true);savePositions();});
const listCh=byId("chapter-list");
const chapterTrash=w=>w?.chapterTrash||[];
const chapterDeleteDialog=byId("chapter-delete-dialog");
let pendingChapterDelete=null;
function renderChapterBin(w){
  const rows=chapterTrash(w), box=byId("chapter-bin-list");
  byId("chapter-bin-count").textContent=String(rows.length);
  byId("chapter-bin-empty").hidden=!!rows.length;
  box.replaceChildren();
  for(const ch of rows){
    const item=element("li"), button=element("button","恢复");
    button.type="button";
    button.setAttribute("aria-label","恢复章节："+ch.title);
    button.addEventListener("click",()=>{
      if(current()?.id!==w.id)return;
      const live=current(), bin=chapterTrash(live);
      if(!bin.some(c=>c.id===ch.id))return;
      changeChapters([...chapterList(live),ch],ch.id,"已恢复到目录末尾。",null,bin.filter(x=>x.id!==ch.id));
    });
    const buttons=element("div",undefined,"purge-buttons");
    buttons.append(button,purgeButton("章节",ch.title||"未命名章节","这章正文及其批注会从当前手稿移除。以前保存的快照和备份不受影响。",()=>purgeChapter(w.id,ch.id),()=>{
      renderChapters();byId("chapter-status").textContent="章节已彻底删除。";byId("chapter-bin").querySelector("summary").focus();
    }));
    item.append(element("span",ch.title),buttons);box.append(item);
  }
}
byId("chapter-delete").addEventListener("click",()=>{
  const w=current(), rows=chapterList(w);
  if(!w||rows.length<=1)return;
  const selected=activeChapter(w), index=rows.findIndex(c=>c.id===selected.id);
  pendingChapterDelete={workId:w.id,chapterId:selected.id};
  byId("chapter-delete-detail").textContent="「"+chapterTitle(selected,index)+"」的正文和批注会一起移过去，可以随时恢复。";
  byId("chapter-delete-error").textContent="";
  chapterDeleteDialog.showModal();
});
byId("chapter-delete-cancel").addEventListener("click",()=>chapterDeleteDialog.close());
chapterDeleteDialog.addEventListener("close",()=>{if(!chapterDeleteDialog.open)pendingChapterDelete=null;});
byId("chapter-delete-form").addEventListener("submit",e=>{
  e.preventDefault();
  const w=current(), rows=chapterList(w), mark=pendingChapterDelete;
  const index=rows.findIndex(c=>c.id===mark?.chapterId);
  if(w?.id!==mark?.workId||rows.length<=1||index<0||activeChapter(w).id!==mark.chapterId){chapterDeleteDialog.close();return;}
  const rest=rows.filter(c=>c.id!==mark.chapterId);
  const removed={...rows[index],title:chapterTitle(rows[index],index)};
  if(changeChapters(rest,rest[Math.min(index,rest.length-1)].id,"已移到章节回收站。",null,[removed,...chapterTrash(w)])){
    chapterDeleteDialog.close();
    byId("chapter-delete").blur();
    byId("chapter-bin").querySelector("summary").focus({preventScroll:true});
  }else byId("chapter-delete-error").textContent="这章未移走。若有未保存的注释，请先保存后再试。";
});

function renderChapters(){
  const w=current(), bar=byId("chapter-bar");bar.hidden=!w;
  if(!w)return;
  const rows=chapterList(w), selected=activeChapter(w), i=Math.max(0,rows.findIndex(c=>c.id===selected.id)), name=chapterTitle(selected,i);
  byId("chapter-current").textContent=name;
  byId("chapter-name").value=selected.title;
  byId("chapter-name").placeholder=name;
  byId("chapter-up").disabled=i===0;
  byId("chapter-down").disabled=i===rows.length-1;
  byId("chapter-add").disabled=rows.length+chapterTrash(w).length>=500;
  byId("chapter-delete").disabled=rows.length<=1;
  byId("chapter-delete").title=rows.length<=1?"至少保留一章":"";
  renderChapterBin(w);
  listCh.replaceChildren();
  for(const [index,c] of rows.entries()){
    const btn=element("button",chapterTitle(c,index));
    btn.type="button";btn.dataset.chapter=c.id;
    btn.setAttribute("aria-pressed",String(c.id===selected.id));
    btn.append(element("small",count(chapterDoc(w,c).body)+" 字"));
    listCh.append(btn);
  }
}
const chapterEdge=byId("chapter-turn-edge");
let chapterEdgeAnimation=null;
function stopChapterTurn(){
  chapterEdgeAnimation?.cancel();
  chapterEdgeAnimation=null;
}
function playChapterTurn(direction){
  stopChapterTurn();
  if(!direction||!motionEnabled()||typeof chapterEdge.animate!=="function")return;
  chapterEdge.dataset.side=direction>0?"end":"start";
  const slide=direction>0?1:-1;
  chapterEdgeAnimation=chapterEdge.animate([
    {opacity:.7,transform:"translateX(0)",offset:0,easing:"cubic-bezier(.4,0,.65,1)"},
    {opacity:0,transform:`translateX(${slide*12}px)`,offset:.29},
    {opacity:0,transform:`translateX(${slide*12}px)`,offset:.35,easing:"cubic-bezier(.18,.7,.3,1)"},
    {opacity:.92,transform:"translateX(0)",offset:.67,easing:"ease-out"},
    {opacity:0,transform:"translateX(0)",offset:1}
  ],{duration:690});
}
function changeChapters(rows,id,status,focus,trash=chapterTrash(current()), turn=0){
  const w=current();
  if(!w||!flushSentence())return false;
  rememberDraft(true);
  const old=state.works, next={...w,chapters:rows,activeChapter:id,chapterTrash:trash};
  state.works=old.map(x=>x===w?next:x);
  if(!save()){state.works=old;byId("chapter-status").textContent="章节未保存，原稿没改动。请刷新后再试。";return false;}
  if(chapterKey(next)!==loadedDraftKey){
    showDraft();showPanel(activePanel);applyDraftPosition();
    if(activePanel==="notes")byId("annotated-draft").scrollTop=0;
    playChapterTurn(turn);
  }else renderChapters();
  byId("chapter-status").textContent=status;
  (focus==="name"?byId("chapter-name"):listCh.querySelector('[data-chapter="'+id+'"]'))?.focus({preventScroll:true});
  return true;
}
listCh.addEventListener("click",e=>{
  const id=e.target.closest("[data-chapter]")?.dataset.chapter, w=current();
  if(!w||!id||id===activeChapter(w).id)return;
  const rows=chapterList(w), next=rows.findIndex(c=>c.id===id);
  if(next!==-1)changeChapters(rows,id,"已切换章节。",null,chapterTrash(w),next-rows.findIndex(c=>c.id===activeChapter(w).id));
});
byId("chapter-add").addEventListener("click",()=>{
  const w=current(), rows=chapterList(w);if(!w||rows.length+chapterTrash(w).length>=500)return;
  const id=crypto.randomUUID();
  changeChapters([...rows,{id,title:"",body:"",annotations:[]}],id,"已新建章节。","name");
});
byId("chapter-rename").addEventListener("submit",e=>{
  e.preventDefault();
  const w=current();if(!w)return;
  const id=activeChapter(w).id,title=byId("chapter-name").value.trim();
  changeChapters(chapterList(w).map(c=>c.id===id?{...c,title}:c),id,"章名已保存。","name");
});
for(const [control,direction] of [["chapter-up",-1],["chapter-down",1]])byId(control).addEventListener("click",()=>{
  const w=current();if(!w)return;
  const rows=[...chapterList(w)], id=activeChapter(w).id;
  const index=rows.findIndex(c=>c.id===id), target=index+direction;
  if(target<0||target>=rows.length)return;
  [rows[index],rows[target]]=[rows[target],rows[index]];
  changeChapters(rows,id,"已调整章节顺序。");
});
const readerDialog=byId("manuscript-reader"), readerJump=byId("reader-jump"), readerScroll=byId("reader-scroll");
let readingWork=null, readerTrigger=null;
function jumpReader(index,focus=false){
  const target=byId("reader-chapters").children[index];
  if(!target)return;
  readerScroll.scrollTop+=target.getBoundingClientRect().top-readerScroll.getBoundingClientRect().top-12;
  readerJump.value=String(index);
  if(focus)target.querySelector("h3").focus({preventScroll:true});
}
function openReader(w,trigger,fromWriter,versionName=null){
  if(!w||readerDialog.open)return;
  if(fromWriter&&!flushSentence())return;
  rememberDraft(true);
  readingWork=w;readerTrigger=trigger;resetReaderFind();
  byId("reader-title").textContent=titleOf(w)+(versionName?" · "+versionName:"");
  byId("reader-status").textContent="";
  const root=byId("reader-chapters");root.replaceChildren();readerJump.replaceChildren();
  const chapters=chapterList(w);
  for(const [i,c] of chapters.entries()){
    const title=chapterTitle(c,i), doc=chapterDoc(w,c);
    const option=element("option",title);
    option.value=String(i);readerJump.append(option);
    const article=element("article",undefined,"reader-chapter"), heading=element("h3",title);
    heading.tabIndex=-1;
    article.append(element("span","CHAPTER / "+number(i+1),"reader-index"),heading,element("div",doc.body||"这一章还没有正文。","reader-text"));
    const notes=(Array.isArray(doc.annotations)?doc.annotations:[]).filter(n=>n&&Number.isInteger(n.start)&&typeof n.quote==="string"&&typeof n.text==="string"&&doc.body.slice(n.start,n.start+n.quote.length)===n.quote).sort((a,b)=>a.start-b.start);
    if(notes.length){
      const details=element("details",undefined,"reader-notes"), list=element("ol");
      for(const n of notes){
        const li=element("li");
        li.append(element("blockquote",n.quote),element("p",n.text));list.append(li);
      }
      details.append(element("summary","本章批注 · "+notes.length+" 条"),list);article.append(details);
    }
    root.append(article);
  }
  readerDialog.showModal();
  const id=fromWriter?activeChapter(w).id:chapters[0].id;
  jumpReader(chapters.findIndex(c=>c.id===id));
}
byId("read-archive").addEventListener("click",e=>openReader(visibleWork(visibleWorks()),e.currentTarget,false));
byId("read-draft").addEventListener("click",e=>openReader(current(),e.currentTarget,true));
byId("reader-close").addEventListener("click",()=>readerDialog.close());
readerDialog.addEventListener("close",()=>{
  if(readerDialog.open)return;
  const trigger=readerTrigger;
  readerTrigger=null;readingWork=null;resetReaderFind();
  byId("reader-chapters").replaceChildren();
  if(trigger?.getClientRects().length)trigger.focus({preventScroll:true});
});
readerJump.addEventListener("change",()=>jumpReader(Number(readerJump.value),true));
const readerFind=byId("reader-find"), findInput=byId("reader-find-input"), findList=byId("reader-find-list");
let findMark=null, findTimer=0, findInkAnimation=null;
function stopFindInk(){
  findInkAnimation?.cancel();findInkAnimation=null;
}
function inkSearchLanding(mark){
  stopFindInk();
  if(!motionEnabled()||typeof mark.animate!=="function")return;
  findInkAnimation=mark.animate([
    {backgroundColor:"#bf555729",offset:0},
    {backgroundColor:"#c65c6259",offset:.13},
    {backgroundColor:"#c65c624a",offset:.56},
    {backgroundColor:"transparent",offset:1}
  ],{duration:1900,easing:"ease-in-out"});
}
function clearFindMark(){
  stopFindInk();
  if(!findMark)return;
  const parent=findMark.parentNode;
  if(parent){findMark.replaceWith(document.createTextNode(findMark.textContent));parent.normalize();}
  findMark=null;
}
function resetReaderFind(){
  clearTimeout(findTimer);clearFindMark();
  readerFind.open=false;findInput.value="";findList.replaceChildren();
  byId("reader-find-status").textContent="只搜这篇作品的正文，不改动手稿。";
  byId("reader-find-badge").textContent="";
}
function markText(parent,body,at,length,focus=false){
  const mark=element("mark",body.slice(at,at+length));
  if(focus)mark.tabIndex=-1;
  parent.replaceChildren(document.createTextNode(body.slice(0,at)),mark,document.createTextNode(body.slice(at+length)));
  return mark;
}
function locateReaderMatch(index,body,at,length){
  clearFindMark();
  const el=byId("reader-chapters").children[index]?.querySelector(".reader-text");
  if(!el)return;
  findMark=markText(el,body,at,length,true);
  readerFind.open=false;
  readerJump.value=String(index);
  readerScroll.scrollTop+=findMark.getBoundingClientRect().top-readerScroll.getBoundingClientRect().top-32;
  findMark.focus({preventScroll:true});
  inkSearchLanding(findMark);
}
function findInReader(){
  clearFindMark();
  const w=readingWork, query=findInput.value.trim(), status=byId("reader-find-status"), badge=byId("reader-find-badge");
  findList.replaceChildren();badge.textContent="";
  if(!w||!query){status.textContent="只搜这篇作品的正文，不改动手稿。";return;}
  const needle=new RegExp(Array.from(query,c=>"\\u{"+c.codePointAt(0).toString(16)+"}").join(""),"giu");
  let countHits=0, countChapters=0;
  const out=document.createDocumentFragment(), maxResults=100;
  for(const [index,c] of chapterList(w).entries()){
    const body=chapterDoc(w,c).body;
    needle.lastIndex=0;
    let m,inChapter=false;
    while((m=needle.exec(body))){
      if(!inChapter){inChapter=true;countChapters++;}
      if(++countHits>maxResults)continue;
      const at=m.index,length=m[0].length;
      const left=Math.max(0,at-26),right=Math.min(body.length,at+length+26);
      const li=element("li"), button=element("button"), snippet=element("span",undefined,"reader-find-snippet");
      button.type="button";
      snippet.append(document.createTextNode((left?"…":"")+body.slice(left,at)),element("mark",m[0]),document.createTextNode(body.slice(at+length,right)+(right<body.length?"…":"")));
      button.append(element("span",chapterTitle(c,index),"reader-find-chapter"),snippet);
      button.addEventListener("click",()=>locateReaderMatch(index,body,at,length));
      li.append(button);out.append(li);
    }
  }
  findList.append(out);
  status.textContent=countHits?countChapters+" 章 · "+countHits+" 处"+(countHits>maxResults?"，显示前 "+maxResults+" 处。":"。"):"没有找到。可以换个词试试。";
  badge.textContent=countHits?" · "+countHits+" 处":"";
}
findInput.addEventListener("input",e=>{
  if(e.isComposing)return;
  clearTimeout(findTimer);findTimer=setTimeout(findInReader,90);
});
findInput.addEventListener("compositionend",()=>{clearTimeout(findTimer);findInReader();});
findInput.addEventListener("keydown",e=>{
  if(e.key!=="Enter"||e.isComposing)return;
  e.preventDefault();clearTimeout(findTimer);findInReader();
  findList.querySelector("button")?.focus();
});
byId("find-draft").addEventListener("click",e=>{
  const w=current();
  if(!w)return;
  openReader(w,e.currentTarget,false);
  if(!readerDialog.open)return;
  readerFind.open=true;findInput.focus({preventScroll:true});
});
function plainManuscript(w){
  // Deliberately construct from the published-visible fields only; never serialize a work.
  return [titleOf(w),...chapterList(w).map((c,i)=>chapterTitle(c,i)+"\n\n"+chapterDoc(w,c).body)].join("\n\n");
}
byId("reader-export").addEventListener("click",()=>{
  const w=readingWork;
  if(!w||!readerDialog.open)return;
  const blob=new Blob(["\uFEFF",plainManuscript(w)],{type:"text/plain;charset=utf-8"});
  const download=element("a"),url=URL.createObjectURL(blob);
  const label=titleOf(w).replace(/[<>:"/\\|?*\x00-\x1f]/gu,"_").slice(0,58);
  download.href=url;download.download="MARGIN-"+label+"-纯正文.txt";
  readerDialog.append(download);download.click();download.remove();
  setTimeout(()=>URL.revokeObjectURL(url),10000);
  byId("reader-status").textContent="已发起 TXT 下载，不含批注、设定或回收站章节。";
});
const snapshotKey="margin.manuscript-snapshots.v1", snapshotMax=2*1024*1024;
const snapDialog=byId("snapshot-dialog"), snapStatus=byId("snapshot-status"), snapAction=byId("snapshot-action");
let snapWorkId=null, snapFromWriter=false, snapTrigger=null, snapPending=null;
function readSnapshots(){
  const raw=localStorage.getItem(snapshotKey);
  const rows=raw===null?[]:JSON.parse(raw);
  if(!Array.isArray(rows)||rows.some(r=>!record(r)||typeof r.id!=="string"||typeof r.workId!=="string"||typeof r.name!=="string"||!Number.isFinite(Date.parse(r.at))||!record(r.data)))throw Error("无法读取已有快照。未改动任何数据。");
  return {raw,rows};
}
function writeSnapshots(raw,rows){
  const next=JSON.stringify(rows);
  if(next.length>snapshotMax)throw Error("快照空间已满。可以先清理不需要的版本，或到作品库导出备份。");
  if(localStorage.getItem(snapshotKey)!==raw)throw Error("快照刚在另一标签页改动，请再试一次。");
  try{localStorage.setItem(snapshotKey,next);}catch{throw Error("浏览器未能保存快照。现稿和之前的版本都没改动。");}
}
function snapPayload(row){return parseBackup(JSON.stringify(row.data));}
const compareDialog=byId("snapshot-compare"), compareOld=byId("compare-old-chapter"), compareNew=byId("compare-new-chapter");
let compared=null;
// Bounded LCS: preserve shared ends, then compare line anchors and refine changed runs.
function compareRuns(a,b,budget,emit){
  let head=0,ae=a.length,be=b.length;
  while(head<ae&&head<be&&a[head]===b[head])head++;
  while(ae>head&&be>head&&a[ae-1]===b[be-1]){ae--;be--;}
  if(head)emit("same",a.slice(0,head));
  const n=ae-head,m=be-head,cells=(n+1)*(m+1);
  if(!n||!m||cells>budget.left){
    if(n&&m&&cells>budget.left)budget.coarse=true;
    if(n)emit("old",a.slice(head,ae));
    if(m)emit("new",b.slice(head,be));
  }else{
    budget.left-=cells;
    const stride=m+1, grid=new Uint32Array(cells);
    for(let x=n-1;x>=0;x--)for(let y=m-1;y>=0;y--){
      const i=x*stride+y;
      grid[i]=a[head+x]===b[head+y]?1+grid[i+stride+1]:Math.max(grid[i+stride],grid[i+1]);
    }
    let x=0,y=0,last="",buf=[];
    const push=(kind,value)=>{if(kind!==last){if(buf.length)emit(last,buf);last=kind;buf=[];}buf.push(value);};
    while(x<n||y<m){
      if(x<n&&y<m&&a[head+x]===b[head+y]){push("same",a[head+x++]);y++;}
      else if(x<n&&(y===m||grid[(x+1)*stride+y]>=grid[x*stride+y+1]))push("old",a[head+x++]);
      else push("new",b[head+y++]);
    }
    if(buf.length)emit(last,buf);
  }
  if(ae<a.length)emit("same",a.slice(ae));
}
function manuscriptDiff(oldText,newText){
  const lines=t=>t.match(/[^\n]*\n|[^\n]+$/g)||[];
  const out=[],budget={left:1200000,coarse:false},lineBudget={left:350000,coarse:false};
  let old=[],fresh=[];
  const flush=()=>{
    if(!old.length&&!fresh.length)return;
    compareRuns(Array.from(old.join("")),Array.from(fresh.join("")),budget,(kind,t)=>out.push([kind,t.join("")]));
    old=[];fresh=[];
  };
  compareRuns(lines(oldText),lines(newText),lineBudget,(kind,t)=>{
    if(kind==="same"){flush();out.push(["same",t.join("")]);}
    else for(const s of t)(kind==="old"?old:fresh).push(s);
  });
  flush();
  return {runs:out,coarse:budget.coarse};
}
let compareStops=[], compareIndex=-1;
const compareRail=byId("compare-rail");
function renderCompareNavigation(stops){
  compareStops=stops;compareIndex=-1;
  compareRail.replaceChildren();
  const tabs=document.createDocumentFragment();
  for(const [i,stop] of stops.entries()){
    const b=element("button",undefined,"compare-tab");
    b.type="button";b.setAttribute("aria-label","改动 "+(i+1)+"："+stop.label);
    b.addEventListener("click",()=>jumpCompare(i));
    tabs.append(b);
  }
  compareRail.append(tabs);compareRail.scrollTop=0;
  compareRail.hidden=!stops.length;
  byId("compare-moves").hidden=!stops.length;
  updateComparePosition();
}
function updateComparePosition(){
  byId("compare-position").textContent=compareIndex<0?"共 "+compareStops.length+" 处":(compareIndex+1)+" / "+compareStops.length;
  byId("compare-prev").setAttribute("aria-disabled",String(compareIndex<=0));
  byId("compare-next").setAttribute("aria-disabled",String(compareIndex>=compareStops.length-1));
}
function alignCompareStop(){
  for(const node of compareStops[compareIndex]?.anchors||[]){
    const pane=node.closest(".compare-pane");
    if(!pane?.getClientRects().length)continue;
    const heading=pane.querySelector("h3");
    pane.scrollTop+=node.getBoundingClientRect().top-pane.getBoundingClientRect().top-heading.offsetHeight-14;
  }
}
function jumpCompare(i){
  if(!compareStops[i])return;
  for(const node of compareStops[compareIndex]?.anchors||[])node.classList.remove("compare-selected");
  compareRail.children[compareIndex]?.removeAttribute("aria-current");
  compareIndex=i;
  const chip=compareRail.children[i];chip.setAttribute("aria-current","true");
  if(chip.offsetTop<compareRail.scrollTop)compareRail.scrollTop=chip.offsetTop;
  else if(chip.offsetTop+chip.offsetHeight>compareRail.scrollTop+compareRail.clientHeight)
    compareRail.scrollTop=chip.offsetTop+chip.offsetHeight-compareRail.clientHeight;
  for(const node of compareStops[i].anchors)node.classList.add("compare-selected");
  updateComparePosition();alignCompareStop();
}
byId("compare-prev").addEventListener("click",()=>jumpCompare(compareIndex-1));
byId("compare-next").addEventListener("click",()=>jumpCompare(compareIndex+1));

function renderComparison(){
  if(!compared)return;
  const {old,live}=compared, a=chapterList(old).find(c=>c.id===compareOld.value), b=chapterList(live).find(c=>c.id===compareNew.value);
  if(!b)return;
  const left=a?chapterDoc(old,a).body:"", right=chapterDoc(live,b).body;
  const diff=manuscriptDiff(left,right), before=document.createDocumentFragment(), after=document.createDocumentFragment();
  const stops=[];let deleted=[],added=[];
  const flush=()=>{
    if(!deleted.length&&!added.length)return;
    const gone=deleted.join(""), fresh=added.join(""), anchors=[
      element(gone?"del":"span",gone,"compare-anchor"),
      element(fresh?"ins":"span",fresh,"compare-anchor")
    ];
    before.append(anchors[0]);after.append(anchors[1]);
    stops.push({anchors,label:gone&&fresh?"替换":gone?"删除":"新增"});
    deleted=[];added=[];
  };
  for(const [kind,t] of diff.runs){
    if(kind==="old")deleted.push(t);
    else if(kind==="new")added.push(t);
    else{flush();before.append(document.createTextNode(t));after.append(document.createTextNode(t));}
  }
  flush();
  renderCompareNavigation(stops);
  byId("compare-old-text").replaceChildren(before);
  byId("compare-new-text").replaceChildren(after);
  if(!left)byId("compare-old-text").append(element("p",a?"这一章是空白。":"这份快照中没有对应章节。","compare-empty"));
  if(!right)byId("compare-new-text").append(element("p","这一章是空白。","compare-empty"));
  byId("compare-status").textContent=(!a?"快照中没有自动匹配的章节，可手动选一章。":a.id!==b.id?"当前在比较两个不同的章节。":left===right?"两版正文相同。":"旧稿标删除，现稿标新增。")+(diff.coarse?" 改动较大，部分按整段标记。":"");
  for(const p of compareDialog.querySelectorAll(".compare-pane"))p.scrollTop=0;
}
function showCompareSide(side){
  compareDialog.querySelector(".compare-paper").dataset.side=side;
  byId("compare-show-old").setAttribute("aria-pressed",String(side==="old"));
  byId("compare-show-new").setAttribute("aria-pressed",String(side==="new"));
  if(compareIndex>=0)alignCompareStop();
}
function chooseOldChapter(){
  const found=chapterList(compared.old).some(c=>c.id===compareNew.value);
  compareOld.value=found?compareNew.value:"";
}
function openComparison(row,trigger){
  const live=state.works.find(w=>w.id===row.workId);
  if(!live)throw Error("当前手稿已不在作品库。");
  const old=snapPayload(row);
  compared={old,live,trigger};
  byId("compare-version").textContent="「"+row.name+"」与当前手稿 · 只读正文";
  for(const [select,work] of [[compareOld,old],[compareNew,live]]){
    select.replaceChildren();
    if(select===compareOld){const empty=element("option","没有对应章节");empty.value="";select.append(empty);}
    for(const [i,c] of chapterList(work).entries()){
      const opt=element("option",chapterTitle(c,i));opt.value=c.id;select.append(opt);
    }
  }
  compareNew.value=activeChapter(live).id;chooseOldChapter();
  showCompareSide("old");renderComparison();compareDialog.showModal();
}
compareOld.addEventListener("change",renderComparison);
compareNew.addEventListener("change",()=>{chooseOldChapter();renderComparison();});
byId("compare-show-old").addEventListener("click",()=>showCompareSide("old"));
byId("compare-show-new").addEventListener("click",()=>showCompareSide("new"));
byId("compare-close").addEventListener("click",()=>compareDialog.close());
compareDialog.addEventListener("close",()=>{
  if(compareDialog.open)return;
  const trigger=compared?.trigger;compared=null;renderCompareNavigation([]);
  byId("compare-old-text").replaceChildren();byId("compare-new-text").replaceChildren();
  if(snapDialog.open)(trigger?.isConnected?trigger:byId("snapshot-close")).focus({preventScroll:true});
});

function renderSnapshots(){
  const list=byId("snapshot-list");list.replaceChildren();
  let rows;
  try{rows=readSnapshots().rows.filter(r=>r.workId===snapWorkId);}catch{snapStatus.textContent="无法读取已有快照。未改动任何数据。";return;}
  if(!rows.length){list.append(element("li","还没有快照。大改之前，可以先把这一版留下。","snapshot-empty"));return;}
  for(const row of rows){
    const li=element("li",undefined,"snapshot-item"), meta=element("div"), actions=element("div",undefined,"snapshot-buttons");
    const timestamp=element("time",new Intl.DateTimeFormat("zh-CN",{dateStyle:"medium",timeStyle:"short"}).format(new Date(row.at)));
    timestamp.dateTime=row.at;
    meta.append(element("strong",row.name),timestamp);
    for(const [label,action] of [["查看","read"],["对照现稿","compare"],["恢复为副本","restore"],["移除","remove"]]){
      const b=element("button",label);b.type="button";b.setAttribute("aria-label",label+"："+row.name);
      b.addEventListener("click",()=>{
        if(action==="compare"){
          try{openComparison(row,b);}catch{snapStatus.textContent="无法对照该版本。现稿未改动。";}
          return;
        }
        if(action==="read"){
          try{openReader(snapPayload(row),b,false,row.name);}
          catch{snapStatus.textContent="无法打开该版本。现稿未改动。";}
          return;
        }
        snapPending={id:row.id,action};
        byId("snapshot-action-title").textContent=action==="restore"?"恢复「"+row.name+"」？":"移除「"+row.name+"」？";
        byId("snapshot-action-detail").textContent=action==="restore"?"将在作品库新建独立副本，当前手稿和快照都保留。":"只移除这一个快照，当前手稿不变。此操作不可撤销。";
        byId("snapshot-confirm").textContent=label;byId("snapshot-action-status").textContent="";
        snapAction.showModal();
      });
      actions.append(b);
    }
    li.append(meta,actions);list.append(li);
  }
}
function openSnapshots(w,trigger,writer){
  if(!w||snapDialog.open)return;
  snapWorkId=w.id;snapTrigger=trigger;snapFromWriter=writer;
  byId("snapshot-work").textContent=titleOf(w);byId("snapshot-name").value="";snapStatus.textContent="";
  renderSnapshots();snapDialog.showModal();
}
byId("snapshot-draft").addEventListener("click",e=>openSnapshots(current(),e.currentTarget,true));
byId("snapshot-archive").addEventListener("click",e=>openSnapshots(visibleWork(visibleWorks()),e.currentTarget,false));
byId("snapshot-close").addEventListener("click",()=>snapDialog.close());
snapDialog.addEventListener("close",()=>{
  if(snapDialog.open)return;
  const trigger=snapTrigger;snapTrigger=null;snapWorkId=null;
  byId("snapshot-list").replaceChildren();
  if(trigger?.getClientRects().length)trigger.focus({preventScroll:true});
});
window.addEventListener("storage",e=>{if(e.key===snapshotKey&&snapDialog.open)renderSnapshots();});
byId("snapshot-form").addEventListener("submit",e=>{
  e.preventDefault();
  const w=state.works.find(w=>w.id===snapWorkId);
  if(!w||!snapDialog.open)return;
  try{
    if(readError||localStorage.getItem(key)!==loadedRaw)throw Error("手稿在别处改动过。请刷新后再保存快照。");
    if(snapFromWriter&&!flushSentence())throw Error("批注未能保存，快照未创建。");
    const at=new Date(), field=byId("snapshot-name");
    const name=field.value.trim()||"版本 "+new Intl.DateTimeFormat("zh-CN",{month:"numeric",day:"numeric",hour:"2-digit",minute:"2-digit",second:"2-digit",hour12:false}).format(at);
    const data={format:backupFormat,version:w.chapters?2:1,work:payload(w)};
    snapPayload({data});
    const {raw,rows}=readSnapshots();
    writeSnapshots(raw,[{id:crypto.randomUUID(),workId:w.id,name,at:at.toISOString(),data},...rows]);
    field.value="";renderSnapshots();snapStatus.textContent="已保存「"+name+"」。";
  }catch(err){snapStatus.textContent=err instanceof SyntaxError?"已有快照无法读取，未覆盖。":err.message;}
});
byId("snapshot-cancel").addEventListener("click",()=>snapAction.close());
snapAction.addEventListener("close",()=>{if(!snapAction.open)snapPending=null;});
byId("snapshot-action-form").addEventListener("submit",e=>{
  e.preventDefault();
  if(!snapPending||!snapAction.open||!snapDialog.open)return;
  try{
    const {raw,rows}=readSnapshots();
    const {id,action}=snapPending, row=rows.find(r=>r.id===id&&r.workId===snapWorkId);
    if(!row)throw Error("这个版本已不在列表里。");
    if(action==="restore"){
      const saved=snapPayload(row);
      const trimTitle=(value,limit)=>value.slice(0,limit).replace(/[\uD800-\uDBFF]$/u,"");
      const prefix=titleOf(saved), label=trimTitle(row.name,28);
      const names=new Set([...state.works,...(state.trash||[])].map(titleOf));
      const copyTitle=i=>{
        const suffix="（快照："+label+(i>1?" · "+i:"")+"）";
        return trimTitle(prefix,80-suffix.length)+suffix;
      };
      let i=1;
      while(names.has(copyTitle(i)))i++;
      const w={...saved,title:copyTitle(i),id:crypto.randomUUID()};
      if(!updateShelf([w,...state.works],state.trash||[],state.active))throw Error("未能保存副本。请检查本地空间，或刷新后再试。现稿未被覆盖。");
      refreshWorks();
      snapStatus.textContent="已恢复为「"+w.title+"」。可以去作品库查看，现稿没变。";
    }else{
      writeSnapshots(raw,rows.filter(r=>r!==row));
      renderSnapshots();
      snapStatus.textContent="已移除「"+row.name+"」，现稿没变。";
    }
    snapAction.close();
    if(action==="remove")byId("snapshot-name").focus();
  }catch(err){byId("snapshot-action-status").textContent=err instanceof SyntaxError?"无法读取快照。未改动任何数据。":err.message;}
});
const purgeDialog=byId("purge-dialog");
let pendingPurge=null;
function purgeButton(kind,label,details,apply,after){
  const button=element("button","彻底删除","purge-entry");
  button.type="button";button.setAttribute("aria-label","彻底删除"+kind+"："+label);
  button.addEventListener("click",()=>{
    if(purgeDialog.open)return;
    pendingPurge={apply,after};
    byId("purge-title").textContent="彻底删除"+kind+"？";
    byId("purge-name").textContent="「"+label+"」";
    byId("purge-detail").textContent="此项将无法从回收站恢复。"+details;
    byId("purge-status").textContent="";
    purgeDialog.showModal();
  });
  return button;
}
byId("purge-cancel").addEventListener("click",()=>purgeDialog.close());
purgeDialog.addEventListener("close",()=>{if(!purgeDialog.open)pendingPurge=null;});
byId("purge-form").addEventListener("submit",e=>{
  e.preventDefault();
  const job=pendingPurge;
  if(!purgeDialog.open||!job||e.submitter?.id!=="purge-confirm")return;
  try{
    const issue=job.apply();
    if(issue){byId("purge-status").textContent=issue;return;}
  }catch{
    byId("purge-status").textContent="未能核对本地数据，没有删除。请刷新后再试。";return;
  }
  pendingPurge=null;purgeDialog.close();job.after();
});
function purgeChapter(workId,chapterId){
  const w=current(), bin=chapterTrash(w);
  if(w?.id!==workId||!bin.some(ch=>ch.id===chapterId))return "这章不在回收站里了。";
  if(!flushSentence())return "当前批注还没保存，未删除章节。";
  const next={...w,chapterTrash:bin.filter(ch=>ch.id!==chapterId)};
  if(chapterId===originalChapter){
    // The legacy root fields are backing storage for one chapter; re-home
    // the active live chapter there so the original deleted text is discarded.
    const live=activeChapter(w);
    next.body=live.body;next.annotations=live.annotations;
    next.chapters=chapterList(w).map(ch=>ch.id===live.id?{id:originalChapter,title:live.title}:ch);
    next.activeChapter=originalChapter;
  }
  if(!validWork(next)||!updateShelf(state.works.map(item=>item===w?next:item),state.trash||[],state.active))return "未能保存，章节没有删除。请刷新后再试。";
  if(chapterId===originalChapter){
    const previousKey=chapterKey(w), nextKey=chapterKey(next);
    positions.delete(nextKey);
    const pos=positions.get(previousKey);
    if(pos)positions.set(nextKey,pos);
    positions.delete(previousKey);
    loadedDraftKey=nextKey;
    savePositions();
  }else{
    positions.delete(JSON.stringify([workId,chapterId]));
    savePositions();
  }
  return "";
}
const paperGrip=byId("paper-resize"), writingSurface=byId("writing-surface");
const paperSheet=paperGrip.parentElement, paperKey="margin.paper-height.v1";
const minPaper=260, maxPaper=1800;
let paperDrag=null, savedPaper=null;
const paperBlock=()=>Math.round(writingSurface.getBoundingClientRect().height);
function setPaperBlock(height,persist=false){
  const size=Math.min(maxPaper,Math.max(minPaper,Math.round(height)));
  paperSheet.style.setProperty("--paper-height",size+"px");
  paperGrip.setAttribute("aria-valuenow",String(size));
  if(persist){
    try{localStorage.setItem(paperKey,String(size));}catch{}
  }
}
try{savedPaper=Number(localStorage.getItem(paperKey));}catch{}
if(Number.isFinite(savedPaper)&&savedPaper>=minPaper&&savedPaper<=maxPaper)setPaperBlock(savedPaper);
new ResizeObserver(()=>{
  const size=paperBlock();
  if(size)paperGrip.setAttribute("aria-valuenow",String(size));
}).observe(writingSurface);
paperGrip.addEventListener("pointerdown",e=>{
  if(!e.isPrimary||e.button!==0||paperDrag)return;
  paperDrag={id:e.pointerId,y:e.pageY,height:paperBlock(),moved:false};
  paperGrip.setPointerCapture(e.pointerId);
});
paperGrip.addEventListener("pointermove",e=>{
  const d=paperDrag;
  if(!d||d.id!==e.pointerId)return;
  const offset=e.pageY-d.y;
  if(!d.moved&&Math.abs(offset)<3)return;
  d.moved=true;
  setPaperBlock(d.height+offset);
});
for(const name of ["pointerup","pointercancel","lostpointercapture"])paperGrip.addEventListener(name,e=>{
  if(paperDrag?.id!==e.pointerId)return;
  const moved=paperDrag.moved;
  paperDrag=null;
  if(moved)setPaperBlock(paperBlock(),true);
});
paperGrip.addEventListener("keydown",e=>{
  const step=e.shiftKey?80:24;
  const offsets={ArrowUp:-step,ArrowDown:step,PageUp:-120,PageDown:120};
  if(!Object.hasOwn(offsets,e.key)&&e.key!=="Home"&&e.key!=="End")return;
  e.preventDefault();
  setPaperBlock(e.key==="Home"?minPaper:e.key==="End"?maxPaper:paperBlock()+offsets[e.key],true);
});
paperGrip.addEventListener("dblclick",()=>{
  paperSheet.style.removeProperty("--paper-height");
  try{localStorage.removeItem(paperKey);}catch{}
});
byId("draft-title").addEventListener("input",edit);
byId("draft").addEventListener("input",edit);
const ticks=byId("ticks");
for(let i=0;i<96;i++){
  const major=i%8===0,line=document.createElementNS("http://www.w3.org/2000/svg","line");
  for(const [k,v] of Object.entries({x1:180,x2:180,y1:47,y2:major?59:53,transform:"rotate("+(i*3.75)+" 180 175)",class:major?"tick major":"tick"}))line.setAttribute(k,v);
  ticks.append(line);
}
document.querySelector(".skip").addEventListener("click",e=>{e.preventDefault();byId("main").focus();});
const compass=document.querySelector(".compass");
const previewOptions=new URLSearchParams(location.search);
const inkUnfold=previewOptions.get("unfold")==="ink";
const archiveUnfold=inkUnfold||previewOptions.get("unfold")==="archive";
const petalLab=!archiveUnfold&&previewOptions.get("petals")==="lab";
if(petalLab)document.documentElement.dataset.petalLab="on";
if(archiveUnfold)document.documentElement.dataset.archiveUnfold="on";
if(inkUnfold)document.documentElement.dataset.inkUnfold="on";
const labPetals=[...compass.querySelectorAll(".lab-petal")];

const lock=compass.querySelector(".motion-lock"), flower=compass.querySelector(".flower-layer");
const orbitConnectors=[...compass.querySelectorAll(".orbit-connector")].map(line=>{
  const labelName=line.dataset.orbitLabel;
  return {line, marker:compass.querySelector(".orbit-marker."+line.classList[1]), label:compass.querySelector(".point."+labelName), top:labelName==="north"||labelName==="northeast"};
});
function fitOrbitConnectors(){
  if(compass.dataset.align)return;
  const dial=compass.getBoundingClientRect();
  if(!dial.width||!dial.height)return;
  for(const {line,label,top} of orbitConnectors){
    const box=label.getBoundingClientRect();
    const x=box.left+box.width/2-dial.left;
    const y=(top?box.bottom-3:box.top+2)-dial.top;
    line.setAttribute("x2",(x*899/dial.width).toFixed(2));
    line.setAttribute("y2",(438+y*990/dial.height).toFixed(2));
  }
}
fitOrbitConnectors();
if(typeof ResizeObserver!=="undefined"){
  const orbitSizer=new ResizeObserver(fitOrbitConnectors);
  orbitSizer.observe(compass);
  for(const {label} of orbitConnectors)orbitSizer.observe(label);
}else window.addEventListener("resize",fitOrbitConnectors);

const reduceMotion=matchMedia("(prefers-reduced-motion: reduce)");
const homeScreen=document.querySelector('[data-screen="home"]');
let fromNode=null, clickTimer=0, lockTimer=0, alignment=null, flowerSpin=null, scene=null, pendingHash=null;
function clearCalibration(){
  clearTimeout(lockTimer);
  delete compass.dataset.lock;
  compass.querySelector(".aligned")?.classList.remove("aligned");
}
function calibrate(node,mode){
  clearCalibration();
  const dial=compass.getBoundingClientRect(), center=node.getBoundingClientRect();
  const x=(center.left+center.width/2-dial.left)*100/dial.width;
  const y=(center.top+center.height/2-dial.top)*110/dial.height;
  if(!Number.isFinite(x)||!Number.isFinite(y))return;
  const radius=Math.hypot(x-50,y-46.16), rim=Math.min(radius,40);
  const guide=lock.querySelector("line");
  guide.setAttribute("x1",radius?50+(x-50)*rim/radius:x);
  guide.setAttribute("y1",radius?46.16+(y-46.16)*rim/radius:y);
  guide.setAttribute("x2",x);
  lock.querySelector("line").setAttribute("y2",y);
  lock.querySelector("circle").setAttribute("cx",x);
  lock.querySelector("circle").setAttribute("cy",y);
  node.classList.add("aligned");
  compass.dataset.lock=mode;
  lockTimer=setTimeout(clearCalibration,360);
}

function clearAlignment(){
  clearTimeout(clickTimer);clickTimer=0;
  alignment?.cancel();
  alignment=null;
  flowerSpin?.cancel();flowerSpin=null;
  delete compass.dataset.flower;
  delete compass.dataset.align;
  delete compass.dataset.release;
  delete compass.dataset.continueFlash;
  delete compass.dataset.standardRelease;
  delete compass.dataset.inspirationRelease;
  delete compass.dataset.inkReturned;
  compass.querySelector(".track-active")?.classList.remove("track-active");
  fitOrbitConnectors();
  clearCalibration();
}
// All five pin/leader/label groups share one angle, measured on the artwork.
function turnDialEntries(selected, dial){
  const cx=462, cy=853, radius=358, sx=dial.width/899, sy=dial.height/990;
  const bottom=Math.PI/2, start=Number(selected.marker.dataset.trackAngle)*Math.PI/180;
  const delta=Math.atan2(Math.sin(bottom-start),Math.cos(bottom-start));
  const groups=orbitConnectors.map(group=>{
    const {line,marker,label}=group, rect=label.getBoundingClientRect();
    return {...group, base:marker.getAttribute("transform"), theta:Number(marker.dataset.trackAngle)*Math.PI/180,
      x:(rect.left+rect.width/2-dial.left)/sx, y:438+(rect.top+rect.height/2-dial.top)/sy,
      w:rect.width/2/sx, h:rect.height/2/sy,
      ex:Number(line.getAttribute("x2")),ey:Number(line.getAttribute("y2"))};
  });
  const duration=390+380*Math.sqrt(Math.abs(delta)/Math.PI);
  const trail=petalLab?[
    {path:compass.querySelector(".lab-track-tail"),span:.34},
    {path:compass.querySelector(".lab-track-tip"),span:.095}
  ]:[];
  const point=a=>[cx+radius*Math.cos(a),cy+radius*Math.sin(a)].map(v=>v.toFixed(2)).join(" ");
  function paintTrail(angle,t){
    const head=start+angle, sign=Math.sign(delta);
    for(const {path,span} of trail){
      const length=Math.min(Math.abs(angle),span)*Math.min(1,(1-t)*5+.25);
      if(length<.002){path.removeAttribute("d");continue;}
      path.setAttribute("d","M"+point(head-sign*length)+" A"+radius+" "+radius+" 0 0 "+(delta>0?1:0)+" "+point(head));
    }
  }

  let frame=0, began=null, finish;
  const finished=new Promise(resolve=>{finish=resolve;});
  function draw(time){
    if(began===null)began=time;
    const t=Math.min(1,(time-began)/duration), angle=delta*t*t*(3-2*t);
    const cos=Math.cos(angle),sin=Math.sin(angle),join=Math.min(1,t*8);
    for(const {line,marker,label,theta,x,y,w,h,ex,ey} of groups){
      const a=theta+angle, px=cx+radius*Math.cos(a), py=cy+radius*Math.sin(a);
      const vx=(x-cx)*cos-(y-cy)*sin, vy=(x-cx)*sin+(y-cy)*cos;
      // Keep upright labels inside the compass container even on narrow screens.
      const fit=Math.min(1,
        vx>0?(899-cx-w)/vx:vx<0?(cx-w)/-vx:Infinity,
        vy>0?(1428-cy-h)/vy:vy<0?(cy-438-h)/-vy:Infinity);
      const lx=cx+vx*fit, ly=cy+vy*fit;
      const dx=px-lx,dy=py-ly;
      const edge=Math.min(1,w/Math.max(.01,Math.abs(dx)),Math.max(0,h-4)/Math.max(.01,Math.abs(dy)));
      label.style.translate=((lx-x)*sx)+"px "+((ly-y)*sy)+"px";
      marker.setAttribute("transform","translate("+px+" "+py+")");
      line.setAttribute("x1",px);line.setAttribute("y1",py);
      line.setAttribute("x2",lx+(ex-x)*(1-join)+dx*edge*join);
      line.setAttribute("y2",ly+(ey-y)*(1-join)+dy*edge*join);
    }
    paintTrail(angle,t);
    if(t<1)frame=requestAnimationFrame(draw);
    else finish(true);
  }
  frame=requestAnimationFrame(draw);
  return {finished,cancel(){
    cancelAnimationFrame(frame);
    trail.forEach(({path})=>path.removeAttribute("d"));
    for(const {line,marker,label,base,theta} of groups){
      label.style.removeProperty("translate");
      marker.setAttribute("transform",base);
      line.setAttribute("x1",(cx+radius*Math.cos(theta)).toFixed(2));
      line.setAttribute("y1",(cy+radius*Math.sin(theta)).toFixed(2));
    }
    finish(false);
  }};
}
function animatePetals(direction,pattern){
  const bearings=labPetals.map(p=>Number(p.dataset.bearing));
  let started=null,id=0,resolve;
  const finished=new Promise(done=>{resolve=done;});
  function set(i,angle){labPetals[i].setAttribute("transform","rotate("+angle+" 450 853)");}
  function tick(now){
    if(started===null)started=now;
    const elapsed=now-started;
    for(let i=0;i<4;i++){
      const delay=pattern==="counter"?(i%2)*100:i*88;
      const length=pattern==="counter"?700:626;
      const t=Math.max(0,Math.min(1,(elapsed-delay)/length));
      const swing=t<.48?(1-Math.cos(Math.PI*t/.48))/2:(1+Math.cos(Math.PI*(t-.48)/.52))/2;
      const dir=pattern==="counter"?(i%2?1:-1):direction;
      set(i,bearings[i]+dir*(pattern==="counter"?32:38)*swing);
    }
    if(elapsed<920)id=requestAnimationFrame(tick);
    else resolve();
  }
  id=requestAnimationFrame(tick);
  return {finished,cancel(){
    cancelAnimationFrame(id);
    bearings.forEach((bearing,i)=>set(i,bearing));
    resolve();
  }};
}
function spinFlower(direction,pattern="ripple"){
  if(petalLab)return flowerSpin=animatePetals(direction,pattern);

  compass.dataset.flower="turning";
  const spin=flowerSpin=flower.animate([
    {transform:"rotate(0deg)",easing:"cubic-bezier(.4,0,.55,1)"},
    {transform:"rotate("+direction*-3+"deg)",offset:.125,easing:"cubic-bezier(.53,0,.20,1)"},
    {transform:"rotate("+direction*360+"deg)"}
  ],{duration:940,fill:"forwards"});
  spin.finished.then(()=>{
    if(flowerSpin===spin)delete compass.dataset.flower;
  }).catch(()=>{});
  return spin;
}
if(petalLab)for(const button of document.querySelectorAll("[data-petal-demo]")){
  button.addEventListener("click",()=>{
    if(alignment||clickTimer||!motionEnabled())return;
    flowerSpin?.cancel();
    spinFlower(1,button.dataset.petalDemo);
  });
}
let origin=null;
const standardInkFlashMs=320;
homeScreen.addEventListener("click",event=>{
  const link=event.target.closest('a[href^="#/"]');
  if(!link||event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
  const hash=link.getAttribute("href");
  const recent=link.id==="recent-action"&&hash==="#/write";
  if((!compass.contains(link)&&!recent)||!motionEnabled()||typeof compass.animate!=="function"){
    clearAlignment();
    fromNode=null;
    origin=null;
    return;
  }
  event.preventDefault();
  if(alignment||compass.dataset.continueFlash)return;
  clearAlignment();
  const central=recent||link.matches(".point.center");
  fromNode=central?null:link;
  origin=central?{x:.5,y:.39}:{x:.5,y:.92};
  const source=location.hash;
  const dial=compass.getBoundingClientRect(), box=link.getBoundingClientRect();
  const inspirationOpening=hash==="#/inspiration";
  const paperOpening=archiveUnfold&&hash==="#/archive";
  if(central){
    compass.dataset.continueFlash="on";
    clickTimer=setTimeout(()=>{
      if(location.hash===source&&compass.dataset.continueFlash==="on")location.hash=hash;
    },standardInkFlashMs);
    return;
  }
  const standardOpening=hash.startsWith("#/write/");
  const spin=paperOpening||inspirationOpening||standardOpening?null:spinFlower(box.left+box.width/2<dial.left+dial.width*.42?-1:1);
  const selected=orbitConnectors.find(({label})=>label===link);
  if(!selected){location.hash=hash;return;}
  if(dial.bottom>innerHeight-10)window.scrollBy({top:dial.bottom-innerHeight+10,behavior:"smooth"});
  compass.dataset.align="turn";
  link.classList.add("aligned");
  selected.marker.classList.add("track-active");
  const turn=alignment=turnDialEntries(selected,dial);
  turn.finished.then(completed=>{
    if(!completed||alignment!==turn||location.hash!==source)return;
    compass.dataset.align="locked";
    if(paperOpening||inspirationOpening){
      if(!motionEnabled()){location.hash=hash;return;}
      if(inspirationOpening)compass.dataset.inspirationRelease="true";
      else compass.dataset.release="true";
      clickTimer=setTimeout(()=>{
        if(alignment===turn&&location.hash===source)location.hash=hash;
      },inkUnfold||inspirationOpening?260:175);
      return;
    }
    if(standardOpening){
      if(!motionEnabled()){location.hash=hash;return;}
      compass.dataset.standardRelease="true";
      clickTimer=setTimeout(()=>{
        if(alignment===turn&&location.hash===source)location.hash=hash;
      },standardInkFlashMs);
      return;
    }
    return spin.finished.then(()=>{
      if(alignment!==turn||flowerSpin!==spin||location.hash!==source)return;
      if(petalLab){
        if(!motionEnabled()){location.hash=hash;return;}
        compass.dataset.release="true";
      }
      clickTimer=setTimeout(()=>{
        if(alignment===turn&&flowerSpin===spin&&location.hash===source)location.hash=hash;
      },petalLab?175:65);
    });
  }).catch(()=>{});
});
function animateScene(screen,closing){
  const at=origin??{x:.5,y:.48};
  if(!closing){const b=screen.getBoundingClientRect();rememberOpeningPoint(b,b.width*at.x,b.height*at.y);}
  const x=at.x*100+"%", y=at.y*100+"%";
  const small={opacity:0,transform:"scale(.965)",transformOrigin:x+" "+y,
    clipPath:"inset("+[at.y*76,(1-at.x)*76,(1-at.y)*76,at.x*76].map(n=>n+"%").join(" ")+")"};
  const full={opacity:1,transform:"scale(1)",transformOrigin:x+" "+y,clipPath:"inset(0% 0% 0% 0%)"};
  return screen.animate(closing?[full,small]:[small,full],{
    duration:closing?230:430,easing:closing?"cubic-bezier(.5,0,.78,.45)":"cubic-bezier(.18,.72,.26,1)",
    fill:"both"
  });
}
function unfoldArchive(screen){
  // Start at the visible page's lower edge, even on a long mobile archive.
  const bounds=screen.getBoundingClientRect();
  const fold=Math.max(1,Math.min(bounds.height-1,innerHeight-Math.max(0,bounds.top)-12));
  rememberOpeningPoint(bounds,bounds.width/2,fold);
  return screen.animate([
    {clipPath:"inset("+fold+"px 6px 0px 6px)",transform:"translateY(9px)",opacity:.36},
    {clipPath:"inset("+(fold*.28)+"px 3px 0px 3px)",transform:"translateY(3px)",opacity:.93,offset:.55},
    {clipPath:"inset(0px 0px 0px 0px)",transform:"translateY(0px)",opacity:1}
  ],{duration:560,easing:"cubic-bezier(.22,.65,.22,1)",fill:"both"});
}
function inkContour(x,y,radius,phase){
    const points=Array.from({length:48},(_,i)=>{
      const a=Math.PI*2*i/48;
      const v=1+.078*Math.sin(a*5+.5+phase)+.045*Math.sin(a*9-1+phase)+.029*Math.cos(a*17+phase);
      return [x+radius*v*Math.cos(a),y+radius*v*Math.sin(a)];
    });
    const xy=v=>v.map(n=>n.toFixed(1)).join(" ");
    let path="M "+xy(points[0]);
    for(let i=0;i<48;i++){
      const p=points[(i+47)%48],a=points[i],b=points[(i+1)%48],q=points[(i+2)%48];
      path+=" C "+xy(a.map((v,k)=>v+(b[k]-p[k])/6))+" "+xy(b.map((v,k)=>v-(q[k]-a[k])/6))+" "+xy(b);
    }
    return 'path("'+path+' Z")';
  }
function spreadEntryInk(screen,seed,inspiration=false,standard=false){
  const duration=standard?1150:1050;
  if(standard)screen.dataset.inkOpening="true";
  const bounds=screen.getBoundingClientRect(), wash=screen.querySelector(".archive-ink-wash");
  const clamp=(v,max)=>Math.min(Math.max(0,v),max);
  const x=clamp(seed.x-bounds.left,bounds.width),y=clamp(seed.y-bounds.top,Math.min(bounds.height,innerHeight));
  rememberOpeningPoint(bounds,x,y);
  const longest=Math.max(...[0,bounds.width].flatMap(u=>[0,bounds.height].map(v=>Math.hypot(u-x,v-y))));
  const stain=(radius,phase)=>inkContour(x,y,radius,phase);
  const spread=screen.animate([
    {clipPath:stain(3,0),opacity:.54},
    {clipPath:stain(longest*.31,.28),opacity:.89,offset:.30},
    {clipPath:stain(longest*.78,.65),opacity:1,offset:.71},
    {clipPath:stain(longest*1.42,1),opacity:1}
  ],{duration,easing:"cubic-bezier(.21,.52,.3,1)",fill:"both"});
  const dusk=wash.animate([
    {opacity:0},{opacity:.72,offset:.22},{opacity:.33,offset:.68},{opacity:0}
  ],{duration,fill:"both"});
  const cards=inspiration?[...screen.querySelectorAll(".signal-band, #ideas > li")].slice(0,10).map((card,i)=>card.animate([
    {opacity:0,transform:"translateY(7px)"},
    {opacity:1,transform:"translateY(0)"}
  ],{duration:380,delay:Math.round(580+i*42),easing:"cubic-bezier(.2,.65,.28,1)",fill:"both"})):[];
  return {
    finished:Promise.all([spread.finished,dusk.finished,...cards.map(a=>a.finished)]),
    cancel(){spread.cancel();dusk.cancel();for(const a of cards)a.cancel();if(standard)delete screen.dataset.inkOpening;}
  };
}
let homeInkAnchor=null;
function rememberOpeningPoint(bounds,x,y){
  // Save the rendered opening point, including any clamping in the entrance.
  homeInkAnchor={x:(bounds.left+x)/Math.max(1,innerWidth),y:(bounds.top+y)/Math.max(1,innerHeight)};
}
function recallHomeInk(screen){
  const b=screen.getBoundingClientRect();
  const right=Math.min(b.right,innerWidth), left=Math.max(0,b.left);
  const top=Math.max(b.top,0), bottom=Math.min(b.bottom,innerHeight);
  if(bottom<=top||right<=left)return animateScene(screen,true);
  const anchor=homeInkAnchor??{x:.5,y:.82};
  const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
  const x=clamp(innerWidth*anchor.x,left,right)-b.left;
  const y=clamp(innerHeight*anchor.y,top,bottom)-b.top;
  const longest=Math.max(...[left,right].flatMap(u=>[top,bottom].map(v=>Math.hypot(u-b.left-x,v-b.top-y))));
  const radius=(r,p)=>inkContour(x,y,r,p);
  const wash=screen.querySelector(".archive-ink-wash");
  if(!wash)return animateScene(screen,true);
  screen.dataset.inkClosing="true";
  const duration=620;
  const close=screen.animate([
    {clipPath:radius(longest*1.3,1),opacity:1},
    {clipPath:radius(longest*.77,.58),opacity:1,offset:.43},
    {clipPath:radius(longest*.18,.22),opacity:.85,offset:.82},
    {clipPath:radius(4,0),opacity:.26}
  ],{duration,easing:"cubic-bezier(.36,.12,.56,1)",fill:"both"});
  const haze=wash.animate([{opacity:0},{opacity:.77,offset:.53},{opacity:.94}],{duration,fill:"both"});
  return {finished:close.finished,cancel(){close.cancel();haze.cancel();delete screen.dataset.inkClosing;}};
}
function settleHomeInk(){
  compass.dataset.inkReturned="true";
  let release;
  release=setTimeout(()=>{if(clickTimer===release){delete compass.dataset.inkReturned;clickTimer=0;}},175);
  clickTimer=release;
}
function onRoute(){
  const paperEntry=archiveUnfold&&location.hash==="#/archive"&&compass.dataset.release==="true";
  const inspirationEntry=location.hash==="#/inspiration"&&compass.dataset.inspirationRelease==="true";
  const centreEntry=location.hash==="#/write"&&compass.dataset.continueFlash==="on";
  const standardEntry=centreEntry||(location.hash.startsWith("#/write/")&&compass.dataset.standardRelease==="true");
  const landing=centreEntry?compass.querySelector(".point.center").getBoundingClientRect():
    ((paperEntry&&inkUnfold)||inspirationEntry||standardEntry)?compass.querySelector(".track-active")?.getBoundingClientRect():null;
  const inkSeed=landing?{x:landing.left+landing.width/2,y:landing.top+landing.height/2}:null;
  clearAlignment();
  const hash=location.hash;
  pendingHash=hash;
  if(scene){scene.cancel();scene=null;}
  const target=hash.slice(2).split("/")[0];
  const to=Object.hasOwn(headings,target)?target:"home";
  const from=previous;
  if(to!=="home"&&from!==to)homeInkAnchor=null;
  const animate=!!from&&from!==to&&motionEnabled()&&typeof homeScreen.animate==="function";
  if(!animate){route();return;}
  if(to==="home"){
    const sourceScreen=document.querySelector('[data-screen="'+from+'"]');
    if(from==="write")rememberDraft(true);
    const closing=scene=recallHomeInk(sourceScreen);
    closing.finished.then(()=>{
      if(scene!==closing||pendingHash!==hash||location.hash!==hash)return;
      closing.cancel();scene=null;
      route();
      settleHomeInk();
    }).catch(()=>{});
  }else{
    route();
    if(from==="home"){
      const screen=document.querySelector('[data-screen="'+to+'"]');
      const opening=scene=inkSeed?spreadEntryInk(screen,inkSeed,inspirationEntry,standardEntry):paperEntry?unfoldArchive(screen):animateScene(screen,false);
      opening.finished.then(()=>{if(scene===opening){opening.cancel();scene=null;}}).catch(()=>{});
    }
  }
}

const motionButton=byId("motion-toggle"), motionKey="margin.motion.v1";
let motionChoice=null;
try{
  const saved=localStorage.getItem(motionKey);
  if(saved==="on"||saved==="off")motionChoice=saved;
}catch{}
const motionEnabled=()=>motionChoice===null?!reduceMotion.matches:motionChoice==="on";
function syncMotion(){
  const enabled=motionEnabled();
  document.documentElement.dataset.motion=enabled?"on":"off";
  motionButton.setAttribute("aria-pressed",String(enabled));
  motionButton.querySelector("small").textContent=enabled?"ON":"OFF";
  if(!enabled){
    clearTimeout(writerStampTimer);clearTimeout(writerStampEnd);delete byId("save-state").dataset.sealed;
    cancelInlineNoteMotion();
    stopAtlasAnimations();
    stopChapterTurn();
    stopFindInk();
    clearAlignment();
    if(scene){scene.cancel();scene=null;route();}
  }
}
motionButton.addEventListener("click",()=>{
  motionChoice=motionEnabled()?"off":"on";
  try{localStorage.setItem(motionKey,motionChoice);}catch{}
  syncMotion();
});
reduceMotion.addEventListener?.("change",syncMotion);
syncMotion();
window.addEventListener("hashchange",onRoute);
route();
