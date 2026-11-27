import { avatar, drawOffice } from '/office.js';
import { Terminal } from '/vendor/xterm.js';
import { FitAddon } from '/vendor/addon-fit.js';

const $ = id => document.getElementById(id);
const stages = [
  { id:'todo', en:'Up next', zh:'待办' },
  { id:'doing', en:'In motion', zh:'进行中' },
  { id:'review', en:'Needs review', zh:'待评审' },
  { id:'done', en:'Complete', zh:'已完成' }
];
const dictionary = {
  'Pixel office':'像素办公室','Team presence':'团队状态','Open work':'未完成任务','Room activity':'房间动态','Demo workspace':'演示工作区',
  'Teams':'团队','TEAMS':'团队','AGENTS':'Agent','Agent teams':'Agent 团队','New team':'+ 新建团队','Create a team':'新建团队','Edit team':'编辑团队',
  'Team name':'团队名称','Purpose':'团队目标','Members':'成员','No teams yet.':'还没有团队','No purpose set':'尚未填写目标','Send to team':'发送给团队','Choose a team member':'选择团队成员',
  'Delivered':'已送达','Replied':'已回复','Team handoff':'团队交接','Agents':'Agent','No other team members can receive this message.':'没有其他团队成员可接收此消息。',
  'FLOOR 01':'第 01 层','PIXEL PLAZA':'像素广场','In motion':'进行中','Needs review':'待评审',
  'Agent workspace':'Agent 协作工作台','WORKSPACES':'项目','TEAM':'团队','Local hub':'本机工作区',
  'WORKSPACE':'工作区','LOCAL ONLY':'仅本机','Office':'像素办公室','Tasks':'任务看板','Terminal':'Agent 终端',
  'The floor':'办公室','Project room':'项目消息','Task board':'任务看板','Agent terminal':'Agent 终端',
  'Open terminal':'打开终端','Stop':'停止','New task':'+ 新建任务','Everyone':'全员',
  'Everyone · room only':'全员 · 仅发到项目房间','Write a message…':'发送消息或 @Agent 交接任务…',
  'Cancel reply':'取消回复','Choose an agent and start a local session.':'选择 Agent，启动本机终端会话。',
  'Run next':'执行任务','Running…':'执行中…','Queued':'排队中','Delivered to ':'已送达 ',
  'Replied by ':'已回复 ','Queued for ':'排队发送给 ','Room update':'项目动态','Reply to ':'回复 ',
  'Connected · saved locally':'已连接 · 数据保存在本机','Reconnecting…':'正在重连…',
  'Agent completed the task.':'Agent 已完成任务。','Choose a project folder':'选择项目目录',
  'Choose a local folder for this project.':'为项目选择本地文件夹。','Starting agent…':'正在启动 Agent…',
  'Connected':'运行中','Offline':'离线','No messages here yet. Send a note to the room, or hand a task to a teammate with @name.':'还没有消息。可以发到项目房间，或用 @Agent 把任务交给队友。',
  'Create a workspace':'新建项目','Invite an agent':'添加 Agent','Add a task':'新建任务','Update task':'编辑任务',
  'Workspace name':'项目名称','Description':'项目说明','Project folder':'项目文件夹','Agent handle':'Agent 英文名',
  'Display name':'显示名称','Role':'角色','Agent backend':'Agent CLI','Task':'任务名称','Status':'任务状态',
  'Assignee':'负责人','Working':'工作中','Idle':'空闲','Blocked':'受阻','Session disconnected. Reopen it to reconnect.':'会话已断开。重新打开即可连接。',
  'Local terminal connection failed.':'本地终端连接失败。','Agent task failed: ':'Agent 任务失败：'
};
const agentStatuses = {
  working:{en:'Working',zh:'工作中'}, idle:{en:'Idle',zh:'空闲'},
  blocked:{en:'Blocked',zh:'受阻'}, offline:{en:'Offline',zh:'离线'}
};
let locale='zh', project=null, projects=[], agents=[], teams=[], messages=[], tasks=[], jobs=[], terminals=[];
let selectedAgent='all', selectedTeam='all', view='office', replyTarget=null, eventSource=null, reconnectTimer=null;
let terminal=null, fit=null, socket=null;
const watchedJobs=new Set();
const token=window.pixelHub?.token??new URLSearchParams(location.search).get('token');
const t=value=>locale==='zh'?(dictionary[value]||value):value;
const statusText=value=>locale==='zh'?(agentStatuses[value]?.zh||'离线'):(agentStatuses[value]?.en||'Offline');
const room=path=>'/projects/'+encodeURIComponent(project.id)+path;

async function api(path,body,method='POST'){
  const headers={...(token?{Authorization:'Bearer '+token}:{}),...(body===undefined?{}:{'Content-Type':'application/json'})};
  const response=await fetch('/api'+path,{...(body===undefined?{}:{method,body:JSON.stringify(body)}),headers,signal:AbortSignal.timeout(10000)});
  let result;try{result=await response.json();}catch{throw new Error('Invalid response from local service.');}
  if(!response.ok)throw new Error(result.error||'Request failed.');
  return result;
}
function message(text,success=false){
  $('notice').textContent=text;$('notice').hidden=false;$('notice').classList.toggle('notice-ok',success);
}
function renderAgents(){
  const roster=[{id:'all',name:t('Everyone'),status:'idle'},...agents];
  $('agents').replaceChildren(...roster.map(agent=>{
    const row=document.createElement('div');row.className='agent-row';
    const button=document.createElement('button');button.type='button';button.className='agent'+(selectedAgent===agent.id?' active':'');
    if(agent.id==='all'){
      const icon=document.createElement('canvas');icon.width=26;icon.height=26;icon.className='ra-avatar';icon.setAttribute('aria-hidden','true');
      const ctx=icon.getContext('2d');ctx.fillStyle='#342846';ctx.fillRect(2,2,22,22);ctx.fillStyle='#c3a1f5';ctx.fillRect(11,5,4,16);ctx.fillRect(5,11,16,4);ctx.fillStyle='#d8bfed';ctx.fillRect(8,8,10,10);button.append(icon);
    }else button.append(avatar(agent.color,agent.status));
    const identity=document.createElement('span');identity.className='agent-identity';
    const name=document.createElement('span');name.className='agent-name';name.textContent=agent.name;identity.append(name);
    if(agent.id!=='all'){
      const role=document.createElement('small');role.className='agent-role';
      role.textContent=agent.role?.toLowerCase()===agent.name.toLowerCase()?agent.backend.toUpperCase():agent.role||agent.backend;
      identity.append(role);
    }
    const label=document.createElement('span');label.className='status-label';label.textContent=agent.id==='all'?'':statusText(agent.status);
    const dot=document.createElement('i');dot.className='dot '+(agent.id==='all'?'working':agent.status);
    button.append(identity,label,dot);button.addEventListener('click',()=>{selectedAgent=agent.id;selectedTeam='all';if(agent.id!=='all')$('recipient').value=agent.id;render();});row.append(button);
    const queued=messages.some(item=>item.recipient===agent.id&&!item.deliveredAt&&!item.repliedAt);
    const running=jobs.some(item=>item.agent===agent.id&&item.state==='running');
    if(agent.id!=='all'&&agent.backend==='codex'&&queued){
      const run=document.createElement('button');run.type='button';run.className='agent-launch';run.disabled=running;
      run.textContent=running?t('Running…'):t('Run next');run.setAttribute('aria-label',t('Run next')+' · '+agent.name);
      run.addEventListener('click',async event=>{
        event.stopPropagation();run.disabled=true;
        try{const job=await api(room('/agents/'+encodeURIComponent(agent.id)+'/run'),{});if(job.state==='running')watchJob(job);message(t('Starting agent…'),true);await refresh();}
        catch(error){message(error.message);run.disabled=false;}
      });row.append(run);
    }
    return row;
  }));
  const current=$('recipient').value;
  const agentOptions=agents.map(item=>new Option('@'+item.name,item.id));
  const teamOptions=teams.map(team=>new Option('◈ '+team.name,'team:'+team.id));
  const agentGroup=document.createElement('optgroup');agentGroup.label=t('Agents');agentGroup.append(...agentOptions);
  const teamGroup=document.createElement('optgroup');teamGroup.label=t('Teams');teamGroup.append(...teamOptions);
  $('recipient').replaceChildren(new Option(t('Everyone · room only'),''),agentGroup,teamGroup);
  if([...$('recipient').options].some(option=>option.value===current))$('recipient').value=current;
  else if(agents.some(item=>item.id===selectedAgent))$('recipient').value=selectedAgent;
  const currentTerminal=$('terminal-agent').value||selectedAgent;
  $('terminal-agent').replaceChildren(...agents.map(item=>new Option(item.name+' · '+item.backend,item.id)));
  if(agents.some(item=>item.id===currentTerminal))$('terminal-agent').value=currentTerminal;else if(agents[0])$('terminal-agent').value=agents[0].id;
}
function renderOffice(){
  const positions=drawOffice($('canvas'),agents,selectedAgent);
  $('floor-agents').replaceChildren(...agents.map((agent,index)=>{
    const point=positions[index],button=document.createElement('button');button.type='button';button.className='desk-agent'+(selectedAgent===agent.id?' selected':'');
    button.style.left=point.x+'%';button.style.top=point.y+'%';button.title=agent.name+' · '+statusText(agent.status);
    const dot=document.createElement('i');dot.className='dot '+agent.status;const name=document.createElement('span');name.textContent=agent.name;button.append(dot,name);
    button.addEventListener('click',()=>{selectedAgent=agent.id;selectedTeam='all';$('recipient').value=agent.id;render();});return button;
  }));
  const count=status=>agents.filter(item=>item.status===status).length;
  $('office-summary').textContent=agents.length+(locale==='zh'?' 位 Agent':' agents')+' · '+count('working')+' '+statusText('working')+' · '+count('idle')+' '+statusText('idle')+' · '+count('blocked')+' '+statusText('blocked');
}
function renderMessages(){
  const list=$('messages'),nearEnd=list.scrollHeight-list.scrollTop-list.clientHeight<48;
  const filtered=messages.filter(item=>selectedAgent==='all'||item.sender===selectedAgent||item.recipient===selectedAgent||teams.find(team=>team.id===item.recipientTeam)?.members.some(agent=>agent.id===selectedAgent));
  const focusedTeam=teams.find(team=>team.id===selectedTeam);
  const shown=focusedTeam?filtered.filter(item=>item.recipientTeam===focusedTeam.id||focusedTeam.members.some(agent=>agent.id===item.sender||agent.id===item.recipient)):filtered;
  if(!shown.length){const empty=document.createElement('p');empty.className='empty';empty.textContent=t('No messages here yet. Send a note to the room, or hand a task to a teammate with @name.');list.replaceChildren(empty);return;}
  list.replaceChildren(...shown.map(item=>{
    const sender=agents.find(agent=>agent.id===item.sender),article=document.createElement('article');article.className='message';
    article.style.setProperty('--badge',sender?getComputedStyle(document.documentElement).getPropertyValue('--'+sender.color):'#6754a6');
    const badge=sender?avatar(sender.color,sender.status,'message-avatar'):document.createElement('span');article.append(badge);
    const content=document.createElement('div'),heading=document.createElement('div');heading.className='message-head';
    const author=document.createElement('strong');author.textContent=sender?.name||(locale==='zh'?'你':'You');
    const time=document.createElement('time');time.dateTime=new Date(item.ts).toISOString();
    const elapsed=Date.now()-item.ts;time.textContent=elapsed<60000?(locale==='zh'?'刚刚':'just now'):elapsed<3600000?Math.floor(elapsed/60000)+(locale==='zh'?' 分钟前':' min ago'):Math.floor(elapsed/3600000)+(locale==='zh'?' 小时前':' hr ago');
    heading.append(author,time);content.append(heading);
    const body=document.createElement('p');body.textContent=item.body;content.append(body);
    const meta=document.createElement('div');meta.className='message-meta';
    if(item.recipientTeam){
      const targetTeam=teams.find(team=>team.id===item.recipientTeam),receipt=document.createElement('span');receipt.className='delivery team-delivery';
      receipt.textContent=(targetTeam?.name||t('Team handoff'))+' · '+t('Delivered')+' '+item.deliveredCount+'/'+item.deliveryCount+' · '+t('Replied')+' '+item.repliedCount+'/'+item.deliveryCount;meta.append(receipt);
    }else if(item.recipient){
      const recipient=agents.find(agent=>agent.id===item.recipient),receipt=document.createElement('span');receipt.className='delivery';
      receipt.textContent=recipient?(item.repliedAt?t('Replied by '):item.deliveredAt?t('Delivered to '):t('Queued for '))+recipient.name:t('Queued');meta.append(receipt);
    }
    if(item.replyTo){const parent=messages.find(other=>other.id===item.replyTo),reply=document.createElement('span');reply.textContent=t('Reply to ')+(agents.find(agent=>agent.id===parent?.sender)?.name||(locale==='zh'?'你':'You'));meta.append(reply);}
    const respond=document.createElement('button');respond.type='button';respond.className='reply-button';respond.textContent=locale==='zh'?'回复':'Reply';respond.addEventListener('click',()=>setReply(item));
    meta.append(respond);content.append(meta);article.append(content);return article;
  }));
  if(nearEnd)list.scrollTop=list.scrollHeight;
}
function renderBoard(){
  const counts=tasks.reduce((acc,task)=>(acc[task.stage]=(acc[task.stage]||0)+1,acc),{});
  $('task-count').textContent=tasks.length+(locale==='zh'?' 项任务':' tasks')+' · '+(counts.doing||0)+(locale==='zh'?' 项进行中':' active')+' · '+(counts.review||0)+(locale==='zh'?' 项待评审':' in review');
  $('board').replaceChildren(...stages.map(stage=>{
    const column=document.createElement('section');column.className='column';
    const header=document.createElement('h3');header.textContent=(locale==='zh'?stage.zh:stage.en)+' · '+(counts[stage.id]||0);column.append(header);
    tasks.filter(task=>task.stage===stage.id).forEach(task=>{
      const button=document.createElement('button');button.type='button';button.className='task';
      const title=document.createElement('span');title.textContent=task.title;const owner=document.createElement('small');
      owner.textContent=agents.find(agent=>agent.id===task.assignee)?.name||(locale==='zh'?'未分配':'Unassigned');
      button.append(title,owner);button.addEventListener('click',()=>editTask(task));column.append(button);
    });
    return column;
  }));
}
function editTeam(team={}){
  createDialog(team.id?'Edit team':'Create a team',[
    {name:'name',label:'Team name',placeholder:'e.g. Release crew',value:team.name||'',max:55},
    {name:'purpose',label:'Purpose',placeholder:'What does this team own?',value:team.purpose||'',required:false,max:120},
    {name:'members',label:'Members',multiple:true,required:false,value:team.members?.map(agent=>agent.id)||[],options:agents.map(agent=>({label:agent.name+' · '+agent.role,value:agent.id}))}
  ],async value=>{
    const updated=await api(room('/teams'+(team.id?'/'+encodeURIComponent(team.id):'')),{
      name:value.name,purpose:value.purpose,members:value.members||[]
    },team.id?'PATCH':'POST');
    selectedTeam=updated.id;await refresh();
  });
}
function renderTeams(){
  $('teams').replaceChildren(...teams.map(team=>{
    const button=document.createElement('button');button.type='button';button.className='team-link'+(selectedTeam===team.id?' active':'');
    const icon=document.createElement('span');icon.className='team-icon';icon.setAttribute('aria-hidden','true');icon.textContent='◈';
    const name=document.createElement('span');name.textContent=team.name;
    const count=document.createElement('small');count.textContent=String(team.members.length).padStart(2,'0');
    button.append(icon,name,count);button.addEventListener('click',()=>{selectedTeam=team.id;selectedAgent='all';switchView('teams');render();});return button;
  }));
  $('team-count').textContent=teams.length+(locale==='zh'?' 个团队':' teams')+' · '+agents.length+(locale==='zh'?' 位 Agent':' agents');
  if(!teams.length){const empty=document.createElement('p');empty.className='team-empty';empty.textContent=t('No teams yet.');$('team-grid').replaceChildren(empty);return;}
  $('team-grid').replaceChildren(...teams.map(team=>{
    const card=document.createElement('article');card.className='team-card'+(selectedTeam===team.id?' selected':'');
    const heading=document.createElement('header'),identity=document.createElement('div');identity.className='team-card-identity';
    const name=document.createElement('h3');name.textContent=team.name;
    const working=team.members.filter(agent=>agent.status==='working').length;
    const status=document.createElement('small');status.textContent=team.members.length+(locale==='zh'?' 位成员':' members')+' · '+working+' '+t('Working');
    identity.append(name,status);
    const edit=document.createElement('button');edit.type='button';edit.className='icon-button team-edit';edit.textContent='✎';edit.title=t('Edit team');edit.setAttribute('aria-label',t('Edit team')+' · '+team.name);
    edit.addEventListener('click',()=>editTeam(team));heading.append(identity,edit);card.append(heading);
    const purpose=document.createElement('p');purpose.className='team-purpose';purpose.textContent=team.purpose||t('No purpose set');card.append(purpose);
    const roster=document.createElement('div');roster.className='team-members';
    team.members.forEach(agent=>{const item=document.createElement('span');item.className='team-member';item.append(avatar(agent.color,agent.status,'team-avatar'));const label=document.createElement('span');label.textContent=agent.name;item.append(label);roster.append(item);});
    if(!team.members.length){const empty=document.createElement('span');empty.className='team-empty-members';empty.textContent=t('Choose a team member');roster.append(empty);}
    card.append(roster);
    const send=document.createElement('button');send.type='button';send.className='team-send';send.textContent=t('Send to team');
    send.addEventListener('click',()=>{selectedTeam=team.id;selectedAgent='all';$('recipient').value='team:'+team.id;switchView('office');render();$('message').focus();});
    card.append(send);return card;
  }));
}
function renderOverview(){
  const working=agents.filter(agent=>agent.status==='working').length;
  const idle=agents.filter(agent=>agent.status==='idle').length;
  const blocked=agents.filter(agent=>agent.status==='blocked').length;
  const openTasks=tasks.filter(task=>task.stage!=='done').length;
  const inMotion=tasks.filter(task=>task.stage==='doing').length;
  const review=tasks.filter(task=>task.stage==='review').length;
  $('stat-agent-label').textContent=t('Team presence');
  $('stat-agent-value').textContent=agents.length?String(working).padStart(2,'0')+'/'+String(agents.length).padStart(2,'0'):'00';
  $('stat-agent-detail').textContent=working+' '+t('Working')+' · '+idle+' '+t('Idle')+(blocked?' · '+blocked+' '+t('Blocked'):'');
  $('stat-agent-avatars').replaceChildren(...agents.slice(0,5).map(agent=>avatar(agent.color,agent.status)));
  $('stat-task-label').textContent=t('Open work');
  $('stat-task-value').textContent=String(openTasks).padStart(2,'0');
  $('stat-task-detail').textContent=inMotion+' '+t('In motion')+' · '+review+' '+t('Needs review');
  $('stat-room-label').textContent=t('Room activity');
  $('stat-room-value').textContent=String(messages.length).padStart(2,'0');
  $('stat-room-detail').textContent=locale==='zh'?'条最近消息':'recent messages';
}
function updatePageHeading(){
  const titles={office:'Pixel office',teams:'Teams',board:'Tasks',terminal:'Terminal'};
  const subtitles={
    office:project?.description||(locale==='zh'?'让每位 Agent 都有清晰的位置。':'Your team, in one room.'),
    teams:locale==='zh'?'组合成员，把工作一次交给整个团队。':'Group agents and hand work to the full team.',
    board:locale==='zh'?'分配工作，并持续跟进每个进度。':'Assign work and follow each stage.',
    terminal:locale==='zh'?'每位 Agent 的本机命令行会话。':'A local command session for each agent.'
  };
  $('page-title').textContent=t(titles[view]);
  $('page-subtitle').textContent=subtitles[view];
}
function render(){
  if(!project)return;
  $('breadcrumb').textContent=project.name;$('project-path').textContent=project.path||'';$('project-path').title=project.path||'';
  updatePageHeading();renderOverview();renderProjects();renderTeams();renderAgents();renderOffice();renderMessages();renderBoard();
  $('terminal-status').textContent=terminals.length?terminals.map(item=>item.agent+': '+(item.running?t('Connected'):t('Offline'))).join(' · '):t('Choose an agent and start a local session.');
  $('room-subtitle').textContent=project.name+' · '+t(messages.length?'latest team activity':'a new room');
}
function updateConnection(online){
  $('connection').textContent=online?t('Connected · saved locally'):t('Reconnecting…');
  $('connection-dot').className='dot '+(online?'working':'offline');
  $('live').innerHTML='<span class="dot '+(online?'working':'offline')+'"></span> '+(online?'LIVE':'RECONNECTING');
}
async function refresh(){
  const next=await api(room('/state'),undefined,'GET');
  agents=next.agents;teams=next.teams||[];messages=next.messages;tasks=next.tasks;jobs=next.jobs||[];terminals=next.terminals||[];
  render();updateConnection(true);
}
function listen(){
  eventSource?.close();clearTimeout(reconnectTimer);
  const credential=token?'?token='+encodeURIComponent(token):'';
  eventSource=new EventSource('/api'+room('/events')+credential);
  eventSource.onopen=()=>updateConnection(true);
  eventSource.addEventListener('update',()=>{if(document.visibilityState==='visible')refresh().catch(error=>message(error.message));});
  eventSource.onerror=()=>{updateConnection(false);eventSource.close();reconnectTimer=setTimeout(listen,1800);};
}
async function selectProject(next){
  if(next.id===project.id)return;
  eventSource?.close();project=next;selectedAgent='all';selectedTeam='all';replyTarget=null;$('recipient').value='';
  await refresh();listen();
}
function renderProjects(){
  $('projects').replaceChildren(...projects.map(item=>{
    const button=document.createElement('button');button.type='button';button.className='project'+(item.id===project?.id?' active':'');
    const icon=document.createElement('span');icon.className='project-icon';icon.setAttribute('aria-hidden','true');icon.textContent=item.name.slice(0,1).toUpperCase();
    const name=document.createElement('span');name.textContent=item.name;button.append(icon,name);
    button.addEventListener('click',()=>selectProject(item));return button;
  }));
}
function switchView(next){
  view=next;
  updatePageHeading();
  for(const [id,key] of [['office-panel','office'],['team-panel','teams'],['board-panel','board'],['terminal-panel','terminal']])$(id).hidden=key!==next;
  for(const [id,key] of [['show-office','office'],['show-teams','teams'],['show-board','board'],['show-terminal','terminal']]){
    $(id).classList.toggle('selected',key===next);$(id).setAttribute('aria-pressed',String(key===next));
  }
  if(next==='terminal')requestAnimationFrame(()=>{fit?.fit();if(!socket&&$('terminal-agent').value)connectTerminal().catch(error=>message(error.message));});
}
function setReply(item){
  replyTarget=item;const sender=agents.find(agent=>agent.id===item.sender)?.name||(locale==='zh'?'你':'You');
  $('replying').hidden=false;$('replying').querySelector('span').textContent=t('Reply to ')+sender+': '+item.body.slice(0,100);$('message').focus();
}
function createDialog(title,fields,save){
  const labels={
    'Create a workspace':'新建项目','Invite an agent':'添加 Agent','Add a task':'新建任务','Update task':'编辑任务','Create a team':'新建团队','Edit team':'编辑团队',
    'Workspace name':'项目名称','Description':'项目说明','Project folder':'项目文件夹','Agent handle':'Agent 英文名',
    'Display name':'显示名称','Role':'角色','Agent backend':'Agent CLI','Task':'任务名称','Status':'任务状态','Assignee':'负责人',
    'Team name':'团队名称','Purpose':'团队目标','Members':'成员'
  };
  $('dialog-title').textContent=locale==='zh'?(labels[title]||title):title;
  $('edit-fields').replaceChildren(...fields.map(field=>{
    const label=document.createElement('label');label.textContent=locale==='zh'?(labels[field.label]||field.label):field.label;
    let input;
    if(field.options){input=document.createElement('select');input.multiple=field.multiple===true;if(input.multiple)input.size=Math.min(6,Math.max(3,field.options.length));field.options.forEach(option=>input.append(new Option(locale==='zh'?(option.zh||labels[option.label]||option.label):option.label,option.value)));}
    else{input=document.createElement('input');input.type='text';input.required=field.required!==false;input.maxLength=field.max||100;input.placeholder=field.placeholder||'';}
    input.name=field.name;
    if(field.multiple&&Array.isArray(field.value)){for(const option of input.options)option.selected=field.value.includes(option.value);}
    else if(field.value!==undefined)input.value=field.value;
    label.append(input);return label;
  }));
  $('directory-control').hidden=!fields.some(field=>field.name==='path');$('directory-value').textContent=t('Choose a local folder for this project.');
  $('edit').showModal();$('edit-form').onsubmit=async event=>{
    event.preventDefault();
    try{
      const formData=new FormData(event.currentTarget),value=Object.fromEntries(formData);
      for(const select of event.currentTarget.querySelectorAll('select[multiple]'))value[select.name]=formData.getAll(select.name);
      await save(value);$('edit').close();
    }catch(error){message(error.message);}
  };
}
function editTask(task={}){
  createDialog(task.id?'Update task':'Add a task',[
    {name:'title',label:'Task',placeholder:'Choose a clear next step',value:task.title||'',max:160},
    {name:'stage',label:'Status',options:stages.map(stage=>({label:stage.en,zh:stage.zh,value:stage.id})),value:task.stage||'todo'},
    {name:'assignee',label:'Assignee',options:[{label:'Unassigned',zh:'未分配',value:''},...agents.map(agent=>({label:'@'+agent.name,value:agent.id}))],value:task.assignee||''}
  ],async value=>{await api(room('/tasks'+(task.id?'/'+task.id:'')),{title:value.title,stage:value.stage,assignee:value.assignee},task.id?'PATCH':'POST');await refresh();});
}
function watchJob(job){
  if(watchedJobs.has(job.id))return;watchedJobs.add(job.id);
  const poll=async()=>{
    try{await refresh();const current=jobs.find(item=>item.id===job.id);
      if(current?.state==='running')setTimeout(poll,1300);
      else{watchedJobs.delete(job.id);if(current?.state==='completed')message(t('Agent completed the task.'),true);else if(current)message(t('Agent task failed: ')+current.output.slice(-400));}
    }catch(error){watchedJobs.delete(job.id);message(error.message);}
  };
  setTimeout(poll,1300);
}
async function chooseFolder(){
  if(!window.pixelHub?.chooseWorkspace)throw new Error(t('Choose a project folder'));
  return window.pixelHub.chooseWorkspace();
}
async function changeFolder(){
  const path=await chooseFolder();if(!path)return;
  const updated=await api('/projects/'+encodeURIComponent(project.id)+'/path',{path});
  project=updated;const index=projects.findIndex(item=>item.id===updated.id);if(index>=0)projects[index]=updated;await refresh();
}
async function connectTerminal(){
  const agent=$('terminal-agent').value;if(!agent||!project)return;
  socket?.close();fit?.dispose();terminal?.dispose();
  const session=await api(room('/agents/'+encodeURIComponent(agent)+'/terminal/start'),{kind:$('terminal-kind').value});
  switchView('terminal');
  terminal=new Terminal({
    cursorBlink:true,fontSize:12,lineHeight:1.35,scrollback:4000,
    fontFamily:'"Cascadia Code","SFMono-Regular",Consolas,monospace',
    theme:{background:'#1c1b23',foreground:'#e3ddf1',cursor:'#d0b8ff',selectionBackground:'#66558988',black:'#17151e',red:'#eb8a89',green:'#8ccea6',yellow:'#efc37f',blue:'#91a8e8',magenta:'#c3a0e5',cyan:'#81c8cc',white:'#e4dfea',brightBlack:'#918b9b',brightWhite:'#fffafd'}
  });
  fit=new FitAddon();terminal.loadAddon(fit);terminal.open($('terminal-output'));requestAnimationFrame(()=>fit.fit());
  const protocol=location.protocol==='https:'?'wss:':'ws:';
  const credential=token?'?token='+encodeURIComponent(token):'';
  socket=new WebSocket(protocol+'//'+location.host+'/api'+room('/agents/'+encodeURIComponent(agent)+'/terminal')+credential);
  const connection=socket;
  terminal.onData(data=>{if(connection.readyState===WebSocket.OPEN)connection.send(JSON.stringify({type:'input',data}));});
  terminal.onResize(({cols,rows})=>{if(connection.readyState===WebSocket.OPEN)connection.send(JSON.stringify({type:'resize',cols,rows}));});
  connection.addEventListener('open',()=>{$('terminal-caption').textContent=agent+' · '+session.kind;$('terminal-status').textContent=agent+' · '+session.kind+' · '+(project.path||'');$('terminal-dot').className='dot working';$('terminal-connection').textContent='ONLINE';$('stop-terminal').disabled=false;requestAnimationFrame(()=>fit.fit());});
  connection.addEventListener('message',event=>{let item;try{item=JSON.parse(event.data);}catch{return;}if(item.type==='ready'&&item.history)terminal.write(item.history);if(item.type==='output')terminal.write(item.data);if(item.type==='exit'){message(t('Session ended with exit code ')+item.exitCode);refresh().catch(error=>message(error.message));}});
  connection.addEventListener('close',()=>{if(socket===connection){socket=null;$('terminal-dot').className='dot offline';$('terminal-connection').textContent='OFFLINE';$('stop-terminal').disabled=true;}});
  connection.addEventListener('error',()=>message(t('Local terminal connection failed.')));
  if(!window.pixelHubTerminalResize){window.pixelHubTerminalResize=new ResizeObserver(()=>fit?.fit());window.pixelHubTerminalResize.observe($('terminal-output'));}
  await refresh();
}
function applyLanguage(){
  const items=[
    ['.brand small','Agent workspace'],['.rail-section:not(.team-section):not(.agents-section) .rail-heading span','WORKSPACES'],['.team-section .rail-heading span','TEAMS'],['.agents-section .rail-heading span','AGENTS'],
    ['.rail-foot strong','Local hub'],['.breadcrumb span','WORKSPACE'],['#desktop-mark','LOCAL ONLY'],
    ['#office-title','The floor'],['#room-title','Project room'],['#team-title','Agent teams'],['#board-title','Task board'],['#terminal-title','Agent terminal']
  ];
  for(const [selector,key] of items){const element=document.querySelector(selector);if(element)element.textContent=t(key);}
  $('show-office').textContent='▦ '+t('Office');$('show-teams').textContent='◈ '+t('Teams');$('show-board').textContent='▤ '+t('Tasks');$('show-terminal').textContent='›_ '+t('Terminal');
  $('change-project-path').title=t('Choose a project folder');$('change-project-path').setAttribute('aria-label',$('change-project-path').title);
  $('mode-label').textContent=t('Demo workspace');
  $('launch-terminal').textContent=locale==='zh'?'打开终端':'Open terminal';$('stop-terminal').textContent=t('Stop');$('new-task').textContent=t('New task');
  $('new-project').title=locale==='zh'?'新建项目':'New workspace';$('new-project').setAttribute('aria-label',$('new-project').title);
  $('new-agent').title=locale==='zh'?'添加 Agent':'Add an agent';$('new-agent').setAttribute('aria-label',$('new-agent').title);
  $('new-team').title=t('New team');$('new-team').setAttribute('aria-label',$('new-team').title);$('new-team-card').textContent=t('New team');
  $('language-toggle').textContent=locale==='zh'?'EN':'中文';
  $('language-toggle').setAttribute('aria-label',locale==='zh'?'切换界面语言':'Switch interface language');
  $('theme-toggle').setAttribute('aria-label',locale==='zh'?'切换明暗主题':'Switch color theme');
  $('recipient').options[0].text=t('Everyone · room only');$('message').placeholder=t('Write a message…');
  $('cancel-reply').setAttribute('aria-label',t('Cancel reply'));
  $('terminal-output').setAttribute('aria-label',locale==='zh'?'Agent 终端，键盘输入发送到所选本机会话。':'Agent terminal. Keyboard input is sent to the selected local session.');
  $('scene-level').textContent=t('FLOOR 01');$('scene-title').textContent=t('PIXEL PLAZA');
  $('stat-agent-label').textContent=t('Team presence');$('stat-task-label').textContent=t('Open work');$('stat-room-label').textContent=t('Room activity');
  updatePageHeading();
  if(project)render();
}
function setupEvents(){
  $('show-office').addEventListener('click',()=>switchView('office'));
  $('show-teams').addEventListener('click',()=>switchView('teams'));
  $('show-board').addEventListener('click',()=>switchView('board'));
  $('show-terminal').addEventListener('click',()=>switchView('terminal'));
  $('theme-toggle').addEventListener('click',()=>{
    const theme=document.documentElement.dataset.theme==='dark'?'light':'dark';
    document.documentElement.dataset.theme=theme;try{localStorage.setItem('pixel-hub-theme',theme);}catch{}
    $('theme-toggle').textContent=theme==='dark'?'☼':'☾';
  });
  $('language-toggle').addEventListener('click',()=>{locale=locale==='zh'?'en':'zh';try{localStorage.setItem('pixel-hub-language',locale);}catch{}applyLanguage();});
  $('change-project-path').addEventListener('click',()=>changeFolder().catch(error=>message(error.message)));
  $('new-project').addEventListener('click',()=>createDialog('Create a workspace',[
    {name:'name',label:'Workspace name',placeholder:'e.g. Studio North',max:55},
    {name:'description',label:'Description',placeholder:'What is this team building?',required:false,max:100}
  ],async value=>{
    const folder=await chooseFolder();
    const created=await api('/projects',{name:value.name,description:value.description,path:folder||undefined});
    projects.push(created);await selectProject(created);
  }));
  $('new-agent').addEventListener('click',()=>createDialog('Invite an agent',[
    {name:'id',label:'Agent handle',placeholder:'e.g. researcher',max:32},
    {name:'name',label:'Display name',placeholder:'e.g. Researcher',max:40},
    {name:'role',label:'Role',placeholder:'e.g. Investigate APIs',max:40},
    {name:'backend',label:'Agent backend',options:[{label:'Codex CLI',value:'codex'},{label:'Claude Code',value:'claude'},{label:'Kiro CLI',value:'kiro'},{label:'OpenCode',value:'opencode'}]}
  ],async value=>{await api(room('/agents'),value);await refresh();}));
  const createTeam=()=>editTeam();
  $('new-team').addEventListener('click',createTeam);$('new-team-card').addEventListener('click',createTeam);
  $('new-task').addEventListener('click',()=>editTask());
  $('close-dialog').addEventListener('click',()=>$('edit').close());$('cancel-dialog').addEventListener('click',()=>$('edit').close());
  $('cancel-reply').addEventListener('click',()=>{replyTarget=null;$('replying').hidden=true;});
  $('terminal-agent').addEventListener('change',()=>{if(view==='terminal')connectTerminal().catch(error=>message(error.message));});
  $('launch-terminal').addEventListener('click',()=>connectTerminal().catch(error=>message(error.message)));
  $('stop-terminal').addEventListener('click',async()=>{
    const agent=$('terminal-agent').value;if(!agent)return;$('stop-terminal').disabled=true;
    try{await api(room('/agents/'+encodeURIComponent(agent)+'/terminal/stop'),{});}catch(error){message(error.message);$('stop-terminal').disabled=false;}
  });
  $('composer').addEventListener('submit',async event=>{
    event.preventDefault();const body=$('message').value.trim();if(!body)return;
    const target=$('recipient').value;
    const payload={body,...(target.startsWith('team:')?{team:target.slice(5)}:target?{recipient:target}:{}),...(replyTarget?{replyTo:replyTarget.id}:{})};
    const button=$('composer').querySelector('[type=submit]');button.disabled=true;
    try{await api(room('/messages'),payload);$('message').value='';$('message').style.height='auto';replyTarget=null;$('replying').hidden=true;await refresh();}
    catch(error){message(error.message);}finally{button.disabled=false;}
  });
  $('message').addEventListener('input',event=>{const field=event.currentTarget;field.style.height='auto';field.style.height=Math.min(field.scrollHeight,130)+'px';});
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&project)refresh().catch(error=>message(error.message));});
  window.addEventListener('beforeunload',()=>socket?.close());
}
async function start(){
  try{
    const result=await api('/projects',undefined,'GET');projects=result.projects;$('mode').hidden=!result.demo;
    if(!projects.length)throw new Error('Create a workspace to get started.');
    project=projects[0];await refresh();listen();
  }catch(error){updateConnection(false);message(error.message||'Unable to load the local workspace.');}
}
function setupPreferences(){
  try{
    const theme=localStorage.getItem('pixel-hub-theme');
    document.documentElement.dataset.theme=theme==='light'||theme==='dark'?theme:(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light');
    locale=localStorage.getItem('pixel-hub-language')||'zh';
  }catch{document.documentElement.dataset.theme='light';}
  $('theme-toggle').textContent=document.documentElement.dataset.theme==='dark'?'☼':'☾';
}
setupPreferences();applyLanguage();setupEvents();start();
