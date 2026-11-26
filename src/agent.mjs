import { createInterface } from 'node:readline/promises';
import { setTimeout as delay } from 'node:timers/promises';

const [project, id, model] = process.argv.slice(2);
if (!project || !id || !/^[a-z0-9-]+$/.test(project) || !/^[a-z][a-z0-9-]*$/.test(id)) {
  console.error('Usage: npm run agent -- <project-id> <agent-id> [ollama-model]');
  process.exit(1);
}
const base = process.env.PIXEL_HUB_URL ?? 'http://127.0.0.1:4310';
const address = new URL(base);
if (address.protocol !== 'http:' || !['localhost', '127.0.0.1'].includes(address.hostname) || address.username || address.password) {
  throw new Error('PIXEL_HUB_URL must use a local HTTP address.');
}
const room = address.origin + '/api/projects/' + project;
const agent = '/agents/' + id;

async function api(path, body) {
  const response = await fetch(room + path, {
    ...(body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(6000)
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? 'HTTP ' + response.status);
  return data;
}

const input = model ? null : createInterface({ input: process.stdin, output: process.stdout });
let stopped = false;
const cancel = new AbortController();
async function stop() {
  if (stopped) return;
  stopped = true;
  cancel.abort();
  input?.close();
  try { await api(agent + '/status', { status: 'offline' }); }
  catch { /* The local hub may already be closed. */ }
}
process.once('SIGINT', stop);
process.once('SIGTERM', stop);
input?.on('close', stop);

async function generate(message) {
  const response = await fetch('http://127.0.0.1:11434/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model, stream: false,
      messages: [
        { role: 'system', content: 'You are ' + id + ', a participant in a project room. Reply to the sender in plain text. You have text input and output only.' },
        { role: 'user', content: 'From ' + message.sender + ': ' + message.body }
      ]
    }),
    signal: AbortSignal.any([cancel.signal, AbortSignal.timeout(180000)])
  });
  const value = await response.json();
  if (!response.ok || !value.message?.content?.trim()) throw new Error(value.error || 'Ollama returned an empty reply.');
  return value.message.content.trim().slice(0, 8000);
}

try {
  const state = await api('/state');
  if (!state.agents.some(item => item.id === id)) await api('/agents', { id });
  await api(agent + '/status', { status: 'idle' });
  console.log('Connected as @' + id + ' in ' + project + (model ? ' · Ollama ' + model : ' · manual replies'));
  while (!stopped) {
    const [message] = await api(agent + '/inbox');
    if (!message) {
      await delay(1250, undefined, { signal: cancel.signal });
      continue;
    }
    await api(agent + '/ack', { message: message.id });
    await api(agent + '/status', { status: 'working' });
    console.log('\n' + message.sender + ' → @' + id + ': ' + message.body);
    const reply = model ? await generate(message) : await input.question('Reply (use @agent to hand off): ', { signal: cancel.signal });
    if (!reply.trim()) continue;
    await api('/messages', { sender: id, replyTo: message.id, body: reply, ...(model ? { literal: true } : {}) });
    await api(agent + '/status', { status: 'idle' });
  }
} catch (error) {
  if (!stopped) {
    console.error(error.message);
    process.exitCode = 1;
    await stop();
  }
}
