import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { get } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { Store, HttpError } from '../src/store.mjs';
import { createHub } from '../src/server.mjs';
import { TerminalManager } from '../src/terminals.mjs';
import { buildCodexArguments } from '../src/agent-runner.mjs';

function memoryStore() {
  const store=new Store(':memory:');
  return store;
}
test('a directed message is persisted, acknowledged and answered as one thread',()=>{
  const store=memoryStore();
  const project=store.projects()[0].id;
  try {
    const original=store.send(project,{body:'Please review this patch.',recipient:'reviewer'});
    assert.equal(original.recipient,'reviewer');
    assert.equal(store.inbox(project,'reviewer').length,1);
    assert.equal(store.inbox(project,'reviewer')[0].id,original.id);
    store.acknowledge(project,'reviewer',original.id);
    assert.equal(store.snapshot(project).messages[0].deliveredAt!==null,true);
    assert.equal(store.inbox(project,'reviewer').length,0);
    const reply=store.send(project,{body:'The patch is ready.',replyTo:original.id},'reviewer');
    const snapshot=store.snapshot(project);
    assert.equal(reply.sender,'reviewer');
    assert.equal(reply.replyTo,original.id);
    assert.equal(snapshot.messages[0].repliedAt!==null,true);
    assert.deepEqual(store.inbox(project,'reviewer'),[]);
  } finally { store.close(); }
});
test('recipients, replies and the activity feed are scoped to one project',()=>{
  const store=memoryStore();
  try {
    const first=store.send('studio',{body:'Check the schema',recipient:'reviewer'});
    const second=store.createProject({name:'Another room'});
    store.register(second.id,{id:'reviewer'});
    assert.throws(()=>store.send(second.id,{body:'Forged cross-room reply',replyTo:first.id},'reviewer'),e=>e instanceof HttpError&&e.status===404);
    assert.throws(()=>store.send('studio',{body:'Unknown recipient',recipient:'ghost'}),e=>e.status===404);
    assert.equal(store.snapshot(second.id).messages.length,0);
  } finally { store.close(); }
});
test('a reply can hand off to a second agent',()=>{
  const store=memoryStore();
  try {
    const request=store.send('studio',{body:'Build a patch',recipient:'frontend'});
    store.acknowledge('studio','frontend',request.id);
    const handoff=store.send('studio',{body:'@tester Please run the tests',replyTo:request.id},'frontend');
    assert.equal(handoff.recipient,'tester');
    assert.equal(store.inbox('studio','tester')[0].id,handoff.id);
    const repeated=store.send('studio',{body:'@tester Please run the tests',replyTo:request.id},'frontend');
    assert.equal(repeated.id,handoff.id);
    const completed=store.send('studio',{body:'Tests passed',replyTo:handoff.id},'tester');
    assert.equal(completed.sender,'tester');
    assert.equal(store.inbox('studio','tester').length,0);
  } finally { store.close(); }
});
test('a team handoff creates one thread with independent member deliveries',()=>{
  const store=memoryStore();
  try {
    const team=store.saveTeam('studio',{name:'Release crew',purpose:'Review and validate the release.',members:['reviewer','tester']});
    const message=store.send('studio',{body:'Check the release candidate.',team:team.id});
    assert.equal(message.recipient,null);
    assert.equal(message.recipientTeam,team.id);
    assert.deepEqual(store.inbox('studio','reviewer').map(item=>item.id),[message.id]);
    assert.deepEqual(store.inbox('studio','tester').map(item=>item.id),[message.id]);
    assert.equal(store.inbox('studio','frontend').length,0);
    store.acknowledge('studio','reviewer',message.id);
    store.send('studio',{body:'The package is ready.',replyTo:message.id},'reviewer');
    const snapshot=store.snapshot('studio');
    const grouped=snapshot.messages.find(item=>item.id===message.id);
    assert.equal(grouped.deliveryCount,2);
    assert.equal(grouped.deliveredCount,1);
    assert.equal(grouped.repliedCount,1);
    assert.deepEqual(snapshot.teams.find(item=>item.id===team.id).members.map(member=>member.id),['reviewer','tester']);
    const updated=store.saveTeam('studio',{name:'Release crew',purpose:'One owner for validation.',members:['tester']},team.id);
    assert.deepEqual(updated.members.map(member=>member.id),['tester']);
    const nextMessage=store.send('studio',{body:'Recheck the package.',team:team.id});
    assert.equal(store.inbox('studio','reviewer').some(item=>item.id===nextMessage.id),false);
    assert.equal(store.inbox('studio','tester').some(item=>item.id===nextMessage.id),true);
    assert.equal(store.inbox('studio','tester').some(item=>item.id===message.id),true);
    assert.throws(()=>store.send(store.createProject({name:'Another project'}).id,{body:'Cross-project team message',team:team.id}),error=>error instanceof HttpError&&error.status===404);
  } finally { store.close(); }
});
test('registration is project-local and rejects a cross-project over-cap write safely',()=>{
  const store=memoryStore();
  try {
    for(let i=0;i<12;i++)store.register('studio',{id:'extra-'+i});
    assert.equal(store.snapshot('studio').agents.length,18);
    assert.throws(()=>store.register('studio',{id:'extra-overflow'}),e=>e instanceof HttpError&&e.status===409);
  } finally { store.close(); }
});
test('the local HTTP API checks origin, scopes a message handoff and publishes updates',async()=>{
  const hub=createHub({database:':memory:'});
  await new Promise(resolve=>hub.server.listen(0,'127.0.0.1',resolve));
  const base='http://127.0.0.1:'+hub.server.address().port;
  try {
    const rejected=await fetch(base+'/api/projects',{headers:{Origin:'http://attacker.example'}});
    assert.equal(rejected.status,403);
    const blockedHost=await new Promise((resolve,reject)=>{
      get(base+'/api/projects',{headers:{Host:'attacker.example'}},response=>{
        response.resume();
        resolve(response.statusCode);
      }).on('error',reject);
    });
    assert.equal(blockedHost,403);
    const stream=await fetch(base+'/api/projects/studio/events');
    assert.equal(stream.status,200);
    assert.match(stream.headers.get('content-type'),/text\/event-stream/);
    const reader=stream.body.getReader();
    const first=await reader.read();
    assert.match(new TextDecoder().decode(first.value),/event: update/);
    const messageResponse=await fetch(base+'/api/projects/studio/messages',{
      method:'POST',headers:{Origin:base,'Content-Type':'application/json'},
      body:JSON.stringify({body:'@tester Please validate the release.'})
    });
    assert.equal(messageResponse.status,201);
    const inbox=await fetch(base+'/api/projects/studio/agents/tester/inbox');
    const pending=await inbox.json();
    assert.equal(pending.length,1);
    assert.equal(pending[0].body,'@tester Please validate the release.');
    const teamResponse=await fetch(base+'/api/projects/studio/teams',{
      method:'POST',headers:{Origin:base,'Content-Type':'application/json'},
      body:JSON.stringify({name:'Quality team',purpose:'Review and validate',members:['reviewer','tester']})
    });
    assert.equal(teamResponse.status,201);
    const team=await teamResponse.json();
    const groupMessage=await fetch(base+'/api/projects/studio/messages',{
      method:'POST',headers:{Origin:base,'Content-Type':'application/json'},
      body:JSON.stringify({body:'Review the release candidate.',team:team.id})
    });
    assert.equal(groupMessage.status,201);
    const reviewerInbox=await fetch(base+'/api/projects/studio/agents/reviewer/inbox');
    assert.equal((await reviewerInbox.json()).some(message=>message.recipientTeam===team.id),true);
    const teamUpdate=await fetch(base+'/api/projects/studio/teams/'+encodeURIComponent(team.id),{
      method:'PATCH',headers:{Origin:base,'Content-Type':'application/json'},
      body:JSON.stringify({name:'Validation team',purpose:'One release owner',members:['tester']})
    });
    assert.equal(teamUpdate.status,200);
    assert.deepEqual((await teamUpdate.json()).members.map(agent=>agent.id),['tester']);
    const reviewerStillHasOriginal=await fetch(base+'/api/projects/studio/agents/reviewer/inbox');
    assert.equal((await reviewerStillHasOriginal.json()).some(message=>message.recipientTeam===team.id),true);
    const notice=await reader.read();
    assert.match(new TextDecoder().decode(notice.value),/event: update/);
    await reader.cancel();
  } finally { await hub.close(); }
});
test('demo data and acknowledged handoffs survive reopening SQLite',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'pixel-hub-demo-'));
  const file=join(dir,'demo.sqlite');
  let store=new Store(file,{demo:true});
  try {
    const snapshot=store.snapshot('studio');
    assert.equal(snapshot.agents.length,6);
    assert.ok(snapshot.messages.length>=4);
    assert.ok(snapshot.tasks.length>=4);
    const pending=store.send('studio',{body:'Run locally',recipient:'reviewer'});
    store.acknowledge('studio','reviewer',pending.id);
    store.close();
    store=new Store(file);
    assert.equal(store.inbox('studio','reviewer').some(message=>message.id===pending.id),false);
    assert.equal(store.snapshot('studio').messages.find(message=>message.id===pending.id).deliveredAt!==null,true);
  } finally {
    store.close();
    rmSync(dir,{recursive:true,force:true,maxRetries:3,retryDelay:100});
  }
});

test('existing project databases gain team support without rewriting messages',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'pixel-hub-migrate-'));
  const file=join(dir,'legacy.sqlite');
  let legacy=new DatabaseSync(file);
  legacy.exec(`
    CREATE TABLE projects (id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT NOT NULL, path TEXT NOT NULL DEFAULT '');
    CREATE TABLE agents (project TEXT NOT NULL, id TEXT NOT NULL, name TEXT NOT NULL, role TEXT NOT NULL, color TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'offline', updated INTEGER NOT NULL, PRIMARY KEY(project,id));
    CREATE TABLE messages (seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT UNIQUE NOT NULL, project TEXT NOT NULL, sender TEXT NOT NULL, recipient TEXT, body TEXT NOT NULL, replyTo TEXT, ts INTEGER NOT NULL);
    CREATE TABLE deliveries (message TEXT NOT NULL, agent TEXT NOT NULL, deliveredAt INTEGER, repliedAt INTEGER, PRIMARY KEY(message,agent));
    CREATE TABLE tasks (id TEXT PRIMARY KEY, project TEXT NOT NULL, title TEXT NOT NULL, stage TEXT NOT NULL, assignee TEXT, ts INTEGER NOT NULL);
    INSERT INTO projects VALUES ('legacy','Legacy','Existing room','C:\\Work');
    INSERT INTO agents VALUES ('legacy','reviewer','Reviewer','Reviewer','rose','idle',1);
    INSERT INTO messages VALUES (1,'legacy-message','legacy','you','reviewer','Keep this message',NULL,2);
    INSERT INTO deliveries VALUES ('legacy-message','reviewer',NULL,NULL);
  `);
  legacy.close();
  let store;
  try {
    store=new Store(file);
    const snapshot=store.snapshot('legacy');
    assert.equal(snapshot.messages.length,1);
    assert.equal(snapshot.messages[0].body,'Keep this message');
    assert.equal(snapshot.messages[0].recipientTeam,null);
    assert.deepEqual(snapshot.teams,[]);
    assert.equal(store.inbox('legacy','reviewer')[0].id,'legacy-message');
  } finally {
    store?.close();
    rmSync(dir,{recursive:true,force:true,maxRetries:3,retryDelay:100});
  }
});

test('the desktop session token is required on the local project API',async()=>{
  const secret='desktop-only-credential';
  const hub=createHub({database:':memory:',token:secret});
  await new Promise(resolve=>hub.server.listen(0,'127.0.0.1',resolve));
  const base='http://127.0.0.1:'+hub.server.address().port;
  try {
    const rejected=await fetch(base+'/api/projects');
    assert.equal(rejected.status,401);
    const accepted=await fetch(base+'/api/projects',{headers:{Authorization:'Bearer '+secret}});
    assert.equal(accepted.status,200);
    assert.equal((await accepted.json()).projects.length,1);
  } finally { await hub.close(); }
});

test('Codex runner passes project instructions without interpolating PowerShell strings',()=>{
  const args=buildCodexArguments('C:\\Work\\Studio & QA',"review 'release' ; Stop-Computer");
  const script=Buffer.from(args.at(-1),'base64').toString('utf16le');
  assert.match(script,/Set-Location -LiteralPath \$workspace/);
  assert.match(script,/codex exec --full-auto --cd \$workspace \$task/);
  assert.equal(Buffer.from(args.at(-1),'base64').toString('utf16le').includes("review 'release' ; Stop-Computer"),false);
});

test('each agent terminal is an independent local pseudo-terminal session',async()=>{
  const messages=[];
  const manager=new TerminalManager({dataPath:process.cwd()});
  const socket={readyState:1,send:raw=>messages.push(JSON.parse(raw)),listeners:{},on(event,listener){this.listeners[event]=listener;},close(){}};
  let output='';
  try {
    const session=manager.start('studio','frontend',process.cwd(),'shell');
    assert.equal(manager.start('studio','frontend',process.cwd(),'shell').id,session.id);
    assert.notEqual(manager.start('studio','backend',process.cwd(),'shell').id,session.id);
    manager.attach(manager.sessions.get('studio:frontend'),socket);
    assert.equal(messages[0].type,'ready');
    const gotOutput=new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(new Error('PTY output timed out')),12000);
      manager.sessions.get('studio:frontend').process.onData(data=>{
        output+=data;
        if(output.includes('pixel-hub-pty-ok')){clearTimeout(timer);resolve();}
      });
    });
    const shellCommand=process.platform==='win32'
      ? 'Write-Output pixel-hub-pty-ok\r\nexit\r\n'
      : "printf 'pixel-hub-pty-ok\\n'\n";
    socket.listeners.message(Buffer.from(JSON.stringify({type:'input',data:shellCommand})));
    await gotOutput;
    assert.match(output,/pixel-hub-pty-ok/);
  } finally { await manager.close(); }
});
