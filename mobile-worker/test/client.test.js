import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {markdown,escapeHTML} from '../public/markdown.js';
import vm from 'node:vm';
const source=(await readFile(new URL('../public/client.js',import.meta.url),'utf8')).replace(/^import[^\n]*\n/,'');
async function boot(contentFails=false,remote=[]){
 const elements=new Map(),local=new Map(),calls=[];
 const el=id=>{if(!elements.has(id))elements.set(id,{hidden:false,disabled:false,value:'',textContent:'',innerHTML:'',classList:{toggle(){},add(){},remove(){}},events:{},addEventListener(event,cb){this.events[event]=cb}});return elements.get(id)};
 const context=vm.createContext({markdown,escapeHTML,document:{getElementById:el,querySelectorAll:()=>[]},window:{addEventListener(){},scrollTo(){}},navigator:{},URL,crypto,structuredClone,setTimeout,clearTimeout,confirm:()=>true,localStorage:{getItem:k=>local.get(k),setItem:(k,v)=>local.set(k,v)},fetch:async(path,opt={})=>{
  calls.push({path,body:opt.body?JSON.parse(opt.body):null});
  if(path==='/api/me')return Response.json({login:'TypeConflict'});
  if(path==='/api/content')return contentFails?Response.json({error:'GitHub access denied'},{status:403}):Response.json({content:{notes:[{id:'note',text:'A note',date:'2026-11-24'}],blog:[],photos:[],projects:[]},sha:'current'});
  if(path==='/api/drafts'&&opt.method==='POST'){const b=JSON.parse(opt.body);return Response.json({draft:{...b.draft,revision:b.revision+1,updatedAt:Date.now()}})}
  if(path==='/api/drafts')return Response.json({drafts:remote});
  throw Error('Unexpected '+path);
 }});
 vm.runInContext(source,context);
 await new Promise(resolve=>setImmediate(resolve));
 return {el,calls,local,context};
}
test('signed-in editor stays visible and reports content errors',async()=>{
 const {el}=await boot(true);
 assert.equal(el('login').hidden,true);assert.equal(el('editor').hidden,false);
 assert.match(el('globalStatus').textContent,/GitHub access denied/);
});
test('signed-in editor loads published content and drafts',async()=>{
 const {el,calls}=await boot();
 assert.deepEqual(calls.map(x=>x.path),['/api/me','/api/content','/api/drafts']);
 assert.equal(el('editor').hidden,false);assert.match(el('posts').innerHTML,/A note/);
});
test('typing saves locally and explicit save synchronizes draft without publishing',async()=>{
 const {el,calls,local}=await boot();
 await el('newDraft').onclick();
 el('body').value='Private note';el('body').events.input();
 assert.match([...local.values()][0],/Private note/);
 await el('saveDraft').onclick();
 assert.ok(calls.some(c=>c.path==='/api/drafts'&&c.body?.draft?.body==='Private note'));
 assert.ok(!calls.some(c=>c.path==='/api/publish'));
 assert.match(el('saveState').textContent,/已同步/);
});
test('form control IDs do not shadow native reset or submit methods',async()=>{
 const html=await readFile(new URL('../public/index.html',import.meta.url),'utf8');
 assert.doesNotMatch(html,/(?:id|name)=["'](?:reset|submit)["']/);
});
test('Markdown escapes script tags and rejects dangerous links',()=>{
 const html=markdown('<script>alert(1)</script>\n[x](javascript:alert(1))\n![x](data:text/html,abc)');
 assert.match(html,/&lt;script&gt;/);assert.doesNotMatch(html,/<script|href="javascript|src="data:/);
});
test('Markdown supports tables, fenced code and safe images',()=>{
 const html=markdown('| A | B |\n| --- | --- |\n| one | two |\n\n\x60\x60\x60\n<script>\n\x60\x60\x60\n\n![bird](assets/photos/bird.webp)','https://typeconflict.github.io/');
 assert.match(html,/<table>/);assert.match(html,/<pre><code>&lt;script&gt;/);assert.match(html,/src="https:\/\/typeconflict.github.io\/assets\/photos\/bird.webp"/);
});
