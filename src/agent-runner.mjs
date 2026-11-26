import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { TextDecoder } from 'node:util';
import { HttpError } from './store.mjs';

const maxOutput = 128 * 1024;
const timeoutMs = 12 * 60 * 1000;

export function buildCodexArguments(workspace, task) {
  const workspaceBase64 = Buffer.from(workspace, 'utf8').toString('base64');
  const taskBase64 = Buffer.from(task, 'utf8').toString('base64');
  const script = [
    "$workspace = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('" + workspaceBase64 + "'))",
    "$task = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('" + taskBase64 + "'))",
    'Set-Location -LiteralPath $workspace',
    'codex exec --full-auto --cd $workspace $task',
    'exit $LASTEXITCODE'
  ].join('; ');
  return ['-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')];
}

function collect(child, output) {
  for (const stream of [child.stdout, child.stderr]) {
    stream?.on('data', chunk => {
      output.value += chunk.toString('utf8');
      if (output.value.length > maxOutput) output.value = output.value.slice(-maxOutput);
    });
  }
}

export class AgentRunner {
  constructor({ store, onChange = () => {}, powershell = 'powershell.exe' }) {
    this.store = store;
    this.onChange = onChange;
    this.powershell = powershell;
    this.jobs = new Map();
    this.running = new Map();
  }

  list(project) {
    return [...this.jobs.values()].filter(job => !project || job.project === project).slice(-40);
  }

  start(projectId, agentId) {
    const key = projectId + ':' + agentId;
    const existing = this.running.get(key);
    if (existing) return this.publicJob(existing);

    const agent = this.store.snapshot(projectId).agents.find(item => item.id === agentId);
    if (!agent) throw new HttpError(404, 'Agent not found.');
    if (agent.backend !== 'codex') throw new HttpError(409, 'One-shot task runs currently require the Codex CLI. Other CLI profiles are available in the terminal.');

    const [message] = this.store.inbox(projectId, agentId);
    if (!message) throw new HttpError(409, 'There are no queued messages for this agent.');
    const workspace = this.store.projects().find(item => item.id === projectId);
    if (!workspace?.path) throw new HttpError(409, 'Choose a workspace folder first.');
    const context = this.store.snapshot(projectId);
    const recentMessages = context.messages
      .slice(-12)
      .map(item => item.sender + ': ' + item.body)
      .join('\n');
    const task = [
      'You are agent @' + agentId + ' (' + agent.name + ', ' + agent.role + ') on project "' + workspace.name + '".',
      'Workspace root: ' + workspace.path,
      'You were explicitly asked to complete the following team message. Work only within the workspace root.',
      'Message: ' + message.body,
      'Project task board: ' + JSON.stringify(context.tasks.map(item => ({ title: item.title, stage: item.stage, assignee: item.assignee }))),
      'Recent room context:\n' + recentMessages,
      'Make concrete progress on the requested task. Then reply with a concise progress summary. If another agent must take the next step, begin the reply with @their-handle.'
    ].join('\n\n');
    const job = {
      id: randomUUID(), project: projectId, agent: agentId, message: message.id,
      state: 'running', startedAt: Date.now(), finishedAt: null, exitCode: null, output: ''
    };
    this.jobs.set(job.id, job);
    this.running.set(key, job);
    this.store.changeStatus(projectId, agentId, 'working');
    this.onChange(projectId);

    const child = spawn(this.powershell, buildCodexArguments(workspace.path, task), {
      cwd: workspace.path, windowsHide: true, shell: false, stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, NO_COLOR: '1' }
    });
    const output = { value: '' };
    collect(child, output);
    const timeout = setTimeout(() => child.kill(), timeoutMs);
    child.once('error', error => this.finish(job, key, null, output.value + '\n' + error.message));
    child.once('close', code => {
      clearTimeout(timeout);
      this.finish(job, key, code, output.value);
    });
    job.child = child;
    job.outputBuffer = output;
    job.timeout = timeout;
    return this.publicJob(job);
  }

  finish(job, key, code, output) {
    if (job.finishedAt) return;
    clearTimeout(job.timeout);
    job.exitCode = code;
    job.finishedAt = Date.now();
    job.output = output.slice(-maxOutput).trim();
    const state = this.store.snapshot(job.project);
    const agent = state.agents.find(item => item.id === job.agent);
    if (code === 0 && job.output && agent && agent.status !== 'offline') {
      try {
        const trimmed = job.output.slice(-8000);
        this.store.send(job.project, { replyTo: job.message, body: trimmed }, job.agent);
        job.state = 'completed';
      } catch (error) {
        job.state = 'failed';
        job.output = error.message + '\n' + job.output;
      }
    } else {
      job.state = 'failed';
      if (code === null && !job.output) job.output = 'The Codex CLI could not be started.';
      else if (code !== 0 && !job.output) job.output = 'Codex exited with code ' + code + '.';
    }
    if (agent) this.store.changeStatus(job.project, job.agent, job.state === 'completed' ? 'idle' : 'blocked');
    this.running.delete(key);
    this.onChange(job.project);
  }

  publicJob(job) {
    return {
      id: job.id, project: job.project, agent: job.agent, message: job.message,
      state: job.state, startedAt: job.startedAt, finishedAt: job.finishedAt,
      exitCode: job.exitCode, output: job.output.slice(-5000)
    };
  }

  async close() {
    for (const job of this.running.values()) {
      clearTimeout(job.timeout);
      job.child.kill();
    }
    this.running.clear();
  }
}
