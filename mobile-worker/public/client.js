import {markdown,escapeHTML} from './markdown.js';
const $=id=>document.getElementById(id), SITE='https://typeconflict.github.io/';
const kinds=['blog','notes','photos','projects'], labels={blog:'Blog',notes:'Note',photos:'Photo',projects:'Project'};
const titles={overview:'總覽',blog:'Blog',notes:'Notes',photos:'Photos',projects:'Projects',drafts:'草稿',media:'媒體庫'};
let content={blog:[],notes:[],photos:[],projects:[]},contentSha=null,view='overview',drafts={},active=null,account='',timer,queue=Promise.resolve(),busy=false,previewOn=false,file=null,photoURL=null,storageFailed=false;
const uuid=()=>crypto.randomUUID();
const stagedRefs=body=>[...new Set([...String(body).matchAll(/\]\(draft-image:([a-f0-9-]{36})\)/gi)].map(m=>m[1]))];
const longDraft=()=>active&&['blog','projects'].includes(drafts[active]?.kind);
const day=d=>{const t=new Date(d||Date.now());return [t.getFullYear(),String(t.getMonth()+1).padStart(2,'0'),String(t.getDate()).padStart(2,'0')].join('-')};
const displayDate=d=>d?day(d):'未指定日期';
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const titleOf=(e,k)=>e.title||e.caption||e.text||e.body||'未命名內容';
const entryText=(e,k)=>k==='notes'?e.text:k==='photos'?e.caption:e.body;
const imageURL=p=>typeof p==='string'&&/^assets\/[A-Za-z0-9_./-]+$/.test(p)&&!p.includes('..')?SITE+p:'';
const key=()=> 'corner-studio-v4-drafts:'+account;
function message(id,text,error=false){$(id).textContent=text;$(id).classList.toggle('error',error)}
async function api(path,opt={}){
 const r=await fetch('/api/'+path,{...opt,credentials:'same-origin',headers:{'X-Corner-Action':'1',...(opt.headers||{})}});
 const j=await r.json().catch(()=>({error:'服務暫時無法連線'}));
 if(!r.ok)throw Object.assign(Error(j.error||'Request failed'),{status:r.status});
 return j;
}
const post=(path,body)=>api(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
function persist(){
 try{localStorage.setItem(key(),JSON.stringify(drafts));storageFailed=false;return true}
 catch{storageFailed=true;message('saveState','本機備份空間不足，請勿關閉頁面',true);return false}
}
function readLocal(){try{const d=JSON.parse(localStorage.getItem(key())||'{}');return d&&typeof d==='object'&&!Array.isArray(d)?d:{}}catch{return {}}}
function counts(){for(const k of kinds)$('count-'+k).textContent=content[k]?.length||0;$('count-drafts').textContent=Object.keys(drafts).length}
function rows(){
 if(view==='drafts')return Object.values(drafts).map(d=>({draft:d,title:d.title||d.body||'空白草稿',desc:labels[d.kind]+' · '+displayDate(d.updatedAt||Date.now())+(d.dirty?' · 等待同步':''),time:d.updatedAt||0,k:d.kind}));
 const ks=kinds.includes(view)?[view]:kinds;
 return ks.flatMap(k=>(content[k]||[]).map(e=>({k,e,title:titleOf(e,k),desc:labels[k]+' · '+displayDate(e.date)+(e.tags?.length?' · '+e.tags.join(', '):''),time:Date.parse(e.date)||0})));
}
function render(){
 counts();if(!active)$('viewTitle').textContent=titles[view]||'編輯內容';$('listTitle').textContent=view==='overview'?'近期內容':view==='drafts'?'未發布草稿':view==='media'?'已發布內容引用的圖片':titles[view];
 $('stats').hidden=view!=='overview';$('stats').innerHTML=kinds.map(k=>'<button type="button" data-goto="'+k+'" class="stat"><span>'+labels[k]+'</span><strong>'+content[k].length+'</strong></button>').join('');
 document.querySelectorAll('[data-view]').forEach(b=>b.classList.toggle('active',b.dataset.view===view));
 const q=$('search').value.trim().toLowerCase();
 if(view==='media'){
  const refs=new Map();
  for(const k of kinds)for(const e of content[k]){
   const bodyPaths=[...(String(entryText(e,k)||'').matchAll(/!\[[^\]]*\]\((assets\/[a-zA-Z0-9_.\/-]+)\)/g))].map(m=>m[1]);
   for(const p of [...(e.images||[]),...bodyPaths])if(imageURL(p)){if(!refs.has(p))refs.set(p,[]);refs.get(p).push(titleOf(e,k))}
  }
  $('posts').innerHTML=[...refs].filter(([p,refs])=>(p+' '+refs.join(' ')).toLowerCase().includes(q)).map(([p,refs])=>'<div class="post"><img class="media-thumb" src="'+escapeHTML(imageURL(p))+'" alt=""><div class="post-main"><strong>'+escapeHTML(p.split('/').pop())+'</strong><small>'+escapeHTML(refs.join(' · '))+'</small></div><div class="controls"><button class="quiet" data-copy="'+escapeHTML(p)+'">複製路徑</button><a class="quiet" href="'+escapeHTML(imageURL(p))+'" target="_blank" rel="noopener">查看</a></div></div>').join('')||'<div class="empty">目前沒有符合條件的圖片。</div>';
  return;
 }
 const r=rows().filter(x=>(x.title+' '+x.desc+' '+(x.draft?.body||entryText(x.e||{},x.k)||'')).toLowerCase().includes(q)).sort((a,b)=>b.time-a.time);
 $('posts').innerHTML=r.map(x=>{const id=escapeHTML(x.draft?.id||x.e.id),pic=imageURL(x.e?.images?.[0]);return '<div class="post">'+(pic?'<img src="'+escapeHTML(pic)+'" alt="">':'')+'<div class="post-main"><strong>'+escapeHTML(x.title.slice(0,140))+'</strong><small>'+escapeHTML(x.desc)+'</small></div><div class="controls">'+(x.draft?'<button class="quiet" data-open-draft="'+id+'">繼續編輯</button><button class="quiet danger" data-drop-draft="'+id+'">刪除</button>':'<button class="quiet" data-edit="'+id+'" data-kind="'+x.k+'">編輯</button><button class="quiet danger" data-delete="'+id+'" data-kind="'+x.k+'">刪除</button>')+'</div></div>'}).join('')||'<div class="empty">'+(q?'找不到符合條件的內容。':'這裡還沒有內容。')+'</div>';
}
async function reloadContent(){const r=await api('content');if(!kinds.every(k=>Array.isArray(r.content[k])))throw Error('內容格式錯誤');content=r.content;contentSha=r.sha;render()}
function conflictCopy(d){
 const next={...d,id:uuid(),revision:0,dirty:true,seq:(d.seq||0)+1,updatedAt:Date.now()};
 drafts[next.id]=next;
 if(active===d.id)active=next.id;
 return next;
}
async function reloadDrafts(){
 const r=await api('drafts'),remote=Object.fromEntries(r.drafts.map(d=>[d.id,{...d,dirty:false,seq:0}]));
 for(const d of Object.values(drafts)){
  if(d.dirty){
   if(remote[d.id]&&remote[d.id].revision!==d.revision||!remote[d.id]&&d.revision>0){conflictCopy(d);delete drafts[d.id];message('globalStatus','另一台裝置已修改草稿，已保留獨立的本機副本。',true)}
   else remote[d.id]=d;
  }
 }
 // Include newly preserved local copies.
 for(const d of Object.values(drafts))if(d.dirty&&!remote[d.id])remote[d.id]=d;
 drafts=remote;persist();render();
}
function schedule(){clearTimeout(timer);timer=setTimeout(()=>flushAll(),850)}
function mark(d){d.dirty=true;d.seq=(d.seq||0)+1;d.updatedAt=Date.now();persist();counts();message('saveState',storageFailed?'本機備份失敗，等待雲端同步':'已存本機 · 等待同步',storageFailed);schedule()}
function flushAll(){
 clearTimeout(timer);
 queue=queue.catch(()=>{}).then(async()=>{
  for(const id of Object.keys(drafts)){
   let d=drafts[id];if(!d?.dirty)continue;
   const seq=d.seq,payload={...d};
   try{
    const r=await post('drafts',{action:'save',id,revision:d.revision||0,draft:payload});
    if(!drafts[id])continue;
    d=drafts[id];d.revision=r.draft.revision;
    if(d.seq===seq){d.dirty=false;d.updatedAt=r.draft.updatedAt}
    if(active===id)message('saveState',d.dirty?'已存本機 · 等待同步':'已同步到雲端');
   }catch(e){
    if(e.status===409){
     const copy=conflictCopy(d);delete drafts[id];message('saveState','另一台裝置修改了草稿，已保留獨立副本',true);message('globalStatus','草稿發生衝突，已保留本機副本，請重新整理查看另一版本。',true);
     if(copy.id===active)schedule();
    }else if(active===id)message('saveState',storageFailed?'儲存失敗：'+e.message:'已存於本機 · 雲端未同步',true);
   }
  }
  persist();counts();if(!active)render();
 });return queue;
}
function clearPhoto(){file=null;if(photoURL)URL.revokeObjectURL(photoURL);photoURL=null;$('photo').value=''}
function renderPhoto(d){$('photoPreview').innerHTML=photoURL?'<img src="'+escapeHTML(photoURL)+'" alt="待發布照片">':d.images.map(p=>imageURL(p)?'<img src="'+escapeHTML(imageURL(p))+'" alt="既有照片">':'').join('')}
function formatFields(d){
 const long=d.kind==='blog'||d.kind==='projects';$('blogExtra').hidden=!long;$('photoExtra').hidden=d.kind!=='photos';$('toolbar').hidden=!long;$('inlineImageHint').hidden=!long;$('bodyLabel').textContent=d.kind==='photos'?'照片說明':long?'文章內容（Markdown）':'筆記';
 $('kind').disabled=!!d.entryId||busy;$('title').required=long;$('preview').hidden=!long||!previewOn;$('writing').classList.toggle('split',long&&previewOn);$('togglePreview').classList.toggle('active',previewOn);
 if(long&&previewOn)$('preview').innerHTML=markdown($('body').value,SITE);
 renderPhoto(d);
}
function showDraft(id){
 const d=drafts[id];if(!d)return;
 active=id;clearPhoto();$('dashboard').hidden=true;$('compose').hidden=false;$('viewTitle').textContent=d.entryId?'編輯已發布內容':'撰寫內容';$('kind').value=d.kind;$('date').value=day(d.date);$('title').value=d.title;$('summary').value=d.summary;$('body').value=d.body;$('tags').value=d.tags;previewOn=false;formatFields(d);message('status',d.needsPhoto?'請重新選取未上傳的照片。':'');message('saveState',d.dirty?'已存本機 · 等待同步':'已同步到雲端');$('publish').textContent=d.entryId?'發布修改':'發布';window.scrollTo(0,0);
}
function makeDraft(kind,entry=null){
 const id=uuid();drafts[id]={id,kind,entryId:entry?.id||null,original:entry?structuredClone(entry):null,title:entry?.title||'',summary:entry?.summary||'',body:entry?entryText(entry,kind)||'':'',tags:(entry?.tags||[]).join(', '),images:entry?.images||[],needsPhoto:false,date:entry?.date||null,revision:0,seq:0,dirty:true,updatedAt:Date.now()};
 showDraft(id);mark(drafts[id]);
}
function capture(){
 const d=drafts[active];if(!d||busy)return;
 const chosen=$('date').value;
 const next={...d,kind:$('kind').value,title:$('title').value,summary:$('summary').value,body:$('body').value,tags:$('tags').value,date:chosen===day(d.date)?d.date:chosen?new Date(chosen+'T12:00:00').toISOString():null,needsPhoto:!!file||d.needsPhoto};
 if(!same({...d,dirty:undefined,seq:undefined,updatedAt:undefined},{...next,dirty:undefined,seq:undefined,updatedAt:undefined})){
  drafts[active]=next;mark(next);
 }
 if(previewOn)$('preview').innerHTML=markdown(next.body,SITE);
}
async function leave(next){
 if(busy)return false;
 capture();if(file&&!confirm('照片尚未發布。文字草稿會保留，但離開後需要重新選擇照片。繼續？'))return false;
 lock(true);try{await flushAll()}finally{lock(false)}active=null;clearPhoto();view=next;$('compose').hidden=true;$('dashboard').hidden=false;$('search').value='';render();return true;
}
function lock(v){busy=v;document.querySelectorAll('#form input,#form textarea,#form select,#form button,#nav button,#newDraft,#back,#refresh,#logout').forEach(x=>x.disabled=v);if(!v&&active&&drafts[active])$('kind').disabled=!!drafts[active].entryId;}
async function compress(image,maxBytes=5e6){
 if(image.size>25*1024*1024)throw Error('原始圖片超過 25MB');
 const bmp=await createImageBitmap(image),c=document.createElement('canvas'),scale=Math.min(1,1800/Math.max(bmp.width,bmp.height));c.width=Math.max(1,Math.round(bmp.width*scale));c.height=Math.max(1,Math.round(bmp.height*scale));c.getContext('2d').drawImage(bmp,0,0,c.width,c.height);bmp.close();let result;for(const quality of [.8,.65,.5,.35]){result=await new Promise(r=>c.toBlob(r,'image/webp',quality));if(result?.type==='image/webp'&&result.size<=maxBytes)return result}throw Error('圖片轉檔失敗或圖片太大，請縮小後重試');
}
async function dropDraft(id,confirmFirst=true){
 if(confirmFirst&&!confirm('確定刪除這篇未發布草稿？'))return false;
 await flushAll();
 const d=drafts[id];if(!d)return true;
 if(d.revision>0){try{await post('drafts',{action:'delete',id,revision:d.revision})}catch(e){message('globalStatus','無法刪除雲端草稿：'+e.message,true);return false}}
 delete drafts[id];persist();counts();return true;
}
async function publish(ev){
 ev.preventDefault();if(busy||!active)return;capture();lock(true);
 let published=false;
 try{
  await flushAll();
  const d=drafts[active];if(!d)throw Error('找不到草稿');
  const body=d.body.trim(),title=d.title.trim(),tags=d.tags.split(',').map(s=>s.trim()).filter(Boolean);
  if(!body)throw Error('內容不能空白');if(['blog','projects'].includes(d.kind)&&!title)throw Error('請輸入標題');if(tags.length>15||tags.some(t=>t.length>100))throw Error('最多 15 個標籤，每個最多 100 字');
  // Recheck the actual published record, not just the whole-document SHA.
  const latest=await api('content'),id=d.entryId||d.id,old=latest.content[d.kind].find(e=>e.id===id);
  if(d.entryId&&!same(old,d.original))throw Error('已發布文章在其他裝置被修改；請保留此草稿並重新開啟最新文章。');
  if(!d.entryId&&old)throw Error('此草稿 ID 已發布。請先重新整理確認網站內容。');
  if(d.kind==='photos'&&d.needsPhoto&&!file)throw Error('請重新選擇未上傳照片');
  let images=[...d.images];
  if(d.kind==='photos'&&file){
   message('status','壓縮及上傳照片中…');const blob=await compress(file);
   const r=await api('upload',{method:'POST',headers:{'Content-Type':'image/webp'},body:blob});images=[r.path];
   d.images=images;d.needsPhoto=false;clearPhoto();mark(d);renderPhoto(d);
  }
  if(d.kind==='photos'&&!images.length)throw Error('請選擇一張照片');
  const entry={...(old||{}),id,date:d.date||new Date().toISOString(),tags};
  if(d.kind==='notes')entry.text=body;
  if(d.kind==='blog'||d.kind==='projects')Object.assign(entry,{title,summary:d.summary.trim(),body});
  if(d.kind==='photos')Object.assign(entry,{caption:body,images});
  message('status',stagedRefs(body).length?'正在發布文章與內文圖片…':'正在提交公開內容…');
  await post('publish',{type:d.kind,action:'upsert',entry,sha:latest.sha});published=true;
  const publishedId=active;
  if(!await dropDraft(publishedId,false))message('globalStatus','文章已發布，但草稿同步刪除失敗；請勿重複發布。',true);
  else message('globalStatus','發布成功。GitHub Pages 完成部署後將更新網站。');
  active=null;clearPhoto();view=d.kind;$('compose').hidden=true;$('dashboard').hidden=false;$('search').value='';await reloadContent();
 }catch(e){message(published?'globalStatus':'status',published?'文章已提交，但更新列表失敗：'+e.message:e.message,true)}
 finally{lock(false)}
}
function insertMarkdown(action){
 const t=$('body'),start=t.selectionStart,end=t.selectionEnd,selected=t.value.slice(start,end);
 const wraps={heading:'## '+(selected||'標題'),bold:'**'+(selected||'文字')+'**',italic:'*'+(selected||'文字')+'*',list:'- '+(selected||'項目'),quote:'> '+(selected||'引用'),code:'\x60\x60\x60\n'+(selected||'程式碼')+'\n\x60\x60\x60',table:'| 欄位 | 欄位 |\n| --- | --- |\n| 內容 | 內容 |',link:'['+(selected||'連結文字')+'](https://example.com)',imageLink:'!['+(selected||'圖片說明')+'](https://example.com/photo.jpg)'};
 t.setRangeText(wraps[action],start,end,'select');t.focus();capture();
}
async function insertImages(files){
 if(busy||!longDraft())return;
 const images=Array.from(files).filter(f=>f.type.startsWith('image/'));
 if(!images.length)return;
 const t=$('body'),at=t.selectionEnd,d=drafts[active];
 if(stagedRefs(d.body).length+images.length>20){message('status','每篇草稿最多插入 20 張待發布圖片。',true);return}
 const inserted=[],errors=[];
 lock(true);
 try{
  for(let i=0;i<images.length;i++){
   const image=images[i];
   message('status','正在儲存圖片 '+(i+1)+' / '+images.length+'…');
   try{
    const blob=await compress(image,1500000);
    const r=await api('draft-images',{method:'POST',headers:{'Content-Type':'image/webp'},body:blob});
    const alt=(image.name||'圖片').replace(/\.[^.]+$/,'').replace(/[\[\]\r\n]/g,' ').trim()||'圖片';
    inserted.push('!['+alt+'](draft-image:'+r.id+')');
   }catch(e){errors.push((image.name||'圖片')+'：'+e.message)}
  }
  if(inserted.length){
   t.setRangeText('\n\n'+inserted.join('\n\n')+'\n\n',at,at,'end');
   previewOn=true;
  }
 }finally{lock(false)}
 if(inserted.length){capture();formatFields(drafts[active]);t.focus()}
 message('status',errors.length?('已插入 '+inserted.length+' 張。'+errors.join('；')):('已插入 '+inserted.length+' 張圖片，發布前不會公開。'),!!errors.length);
}
$('insertImage').onclick=()=>{if(!busy&&longDraft())$('inlineImages').click()};
$('inlineImages').onchange=()=>{const files=Array.from($('inlineImages').files||[]);$('inlineImages').value='';return insertImages(files)};
$('body').addEventListener('paste',e=>{
 const files=Array.from(e.clipboardData?.files||[]).filter(f=>f.type.startsWith('image/'));
 if(files.length&&longDraft()){e.preventDefault();insertImages(files)}
});
$('body').addEventListener('dragover',e=>{
 if(longDraft()&&Array.from(e.dataTransfer?.types||[]).includes('Files')){e.preventDefault();$('body').classList.add('drag-target')}
});
$('body').addEventListener('dragleave',()=>$('body').classList.remove('drag-target'));
$('body').addEventListener('drop',e=>{
 $('body').classList.remove('drag-target');
 const files=Array.from(e.dataTransfer?.files||[]).filter(f=>f.type.startsWith('image/'));
 if(files.length&&longDraft()){e.preventDefault();insertImages(files)}
});
$('form').onsubmit=publish;
for(const id of ['title','summary','body','tags','date'])$(id).addEventListener('input',capture);
$('kind').onchange=()=>{if(!active||busy)return;if(stagedRefs($('body').value).length&&!['blog','projects'].includes($('kind').value)){$('kind').value=drafts[active].kind;message('status','請先移除內文中的待發布圖片再切換類型。',true);return}if(file&&!confirm('切換類型將取消待上傳照片。繼續？')){$('kind').value=drafts[active].kind;return}clearPhoto();drafts[active].needsPhoto=false;capture();formatFields(drafts[active]);mark(drafts[active])};
$('photo').onchange=()=>{if(photoURL)URL.revokeObjectURL(photoURL);file=$('photo').files[0]||null;photoURL=file?URL.createObjectURL(file):null;drafts[active].needsPhoto=!!file;renderPhoto(drafts[active]);mark(drafts[active])};
$('toolbar').onclick=e=>{const b=e.target.closest('[data-format]');if(b)insertMarkdown(b.dataset.format)};
$('togglePreview').onclick=()=>{previewOn=!previewOn;formatFields(drafts[active])};
$('saveDraft').onclick=async()=>{capture();await flushAll();const d=drafts[active];message('status',d?.dirty?'已保留本機備份，雲端同步尚未完成。':'草稿已同步。',!!d?.dirty)};
$('back').onclick=()=>leave('drafts');
$('discard').onclick=async()=>{if(busy)return;lock(true);try{if(await dropDraft(active)){active=null;clearPhoto();view='drafts';$('compose').hidden=true;$('dashboard').hidden=false;render()}}finally{lock(false)}};
$('nav').onclick=async e=>{const b=e.target.closest('[data-view]');if(b)await leave(b.dataset.view)};
$('newDraft').onclick=async()=>{if(await leave(view))makeDraft(kinds.includes(view)?view:'notes')};
$('search').oninput=render;
$('stats').onclick=e=>{const b=e.target.closest('[data-goto]');if(b)leave(b.dataset.goto)};
$('posts').onclick=async e=>{
 const b=e.target.closest('button');if(!b||busy)return;
 if(b.dataset.copy){try{await navigator.clipboard.writeText(b.dataset.copy);message('globalStatus','已複製圖片路徑。')}catch{message('globalStatus',b.dataset.copy)}return}
 if(b.dataset.openDraft){showDraft(b.dataset.openDraft);return}
 if(b.dataset.dropDraft){lock(true);try{await dropDraft(b.dataset.dropDraft);render()}finally{lock(false)}return}
 const k=b.dataset.kind,id=b.dataset.edit||b.dataset.delete,entry=content[k]?.find(x=>x.id===id);if(!entry)return;
 if(b.dataset.edit){const existing=Object.values(drafts).find(d=>d.kind===k&&d.entryId===id);existing?showDraft(existing.id):makeDraft(k,entry);return}
 if(!confirm('確定從公開網站刪除此項內容？Git 歷史及圖片仍保留。'))return;
 lock(true);try{const latest=await api('content');if(!same(latest.content[k].find(x=>x.id===id),entry))throw Error('內容已變更，請先重新整理');await post('publish',{type:k,action:'delete',entry:{id},sha:latest.sha});await reloadContent();message('globalStatus','已從公開內容移除。')}catch(err){message('globalStatus',err.message,true)}finally{lock(false)}
};
$('refresh').onclick=async()=>{if(busy)return;capture();lock(true);try{await flushAll();await reloadContent();if(!active)await reloadDrafts();if(active&&drafts[active]){const d=drafts[active];$('saveState').textContent=d.dirty?'等待同步':'已同步到雲端'}message('globalStatus','內容與草稿已更新。')}catch(e){message('globalStatus',e.message,true)}finally{lock(false)}};
$('logout').onclick=async()=>{capture();if(file&&!confirm('未上傳照片將需要重新選取。繼續登出？'))return;lock(true);try{await flushAll();if(Object.values(drafts).some(d=>d.dirty)&&!confirm('部分草稿只保留在此瀏覽器。仍要登出？'))return;await post('logout',{});location.reload()}catch(e){message('globalStatus',e.message,true)}finally{lock(false)}};
window.addEventListener('online',()=>flushAll());
window.addEventListener('beforeunload',e=>{if(file||storageFailed){e.preventDefault();e.returnValue=''}});
async function init(){
 let me;try{me=await api('me')}catch(e){$('login').hidden=false;$('editor').hidden=true;if(e.status!==401)message('loginStatus','無法確認登入狀態：'+e.message,true);return}
 account=me.login;$('user').textContent='@'+account;$('login').hidden=true;$('editor').hidden=false;drafts=readLocal();render();
 try{await reloadContent()}catch(e){message('globalStatus','公開內容載入失敗：'+e.message,true)}
 try{await reloadDrafts();await flushAll()}catch(e){message('globalStatus','雲端草稿載入失敗；仍可使用本機草稿：'+e.message,true)}
}
init();if('serviceWorker'in navigator)navigator.serviceWorker.register('/sw.js').catch(()=>{});
