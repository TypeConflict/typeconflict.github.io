import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {handleDrafts,validDraft} from '../src/drafts.js';
const json=(data,status=200)=>Response.json(data,{status});
function db(){const sqlite=new DatabaseSync(':memory:');return {prepare(sql){const stmt=sqlite.prepare(sql);let values=[];return{bind(...v){values=v;return this},async run(){const r=stmt.run(...values);return{meta:{changes:Number(r.changes)}}},async all(){return{results:stmt.all(...values)}}}}};}
const draft={id:'draft-1',kind:'notes',title:'',summary:'',body:'private',tags:'',date:null,entryId:null,original:null,images:[],needsPhoto:false};
function req(input){return new Request('https://studio.example/api/drafts',input?{method:'POST',body:JSON.stringify(input)}:{});}
test('D1 drafts create, read, update and delete with owner isolation and optimistic revision',async()=>{
 const database=db(),run=(owner,input)=>handleDrafts(req(input),database,owner,json);
 let r=await run('owner',{id:draft.id,action:'save',revision:0,draft});assert.equal(r.status,200);assert.equal((await r.json()).draft.revision,1);
 assert.equal((await (await run('other')).json()).drafts.length,0);
 assert.equal((await run('owner',{id:draft.id,action:'save',revision:0,draft})).status,409);
 r=await run('owner',{id:draft.id,action:'save',revision:1,draft:{...draft,body:'updated'}});assert.equal((await r.json()).draft.revision,2);
 assert.equal((await run('owner',{id:draft.id,action:'delete',revision:1})).status,409);
 assert.equal((await run('other',{id:draft.id,action:'delete',revision:2})).status,409);
 assert.equal((await run('owner',{id:draft.id,action:'delete',revision:2})).status,200);
 assert.equal((await (await run('owner')).json()).drafts.length,0);
});
test('invalid draft fields are rejected',()=>{
 assert.ok(validDraft(draft));assert.ok(!validDraft({...draft,id:'../oops'}));assert.ok(!validDraft({...draft,body:42}));
});
