import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Store, HttpError } from './store.mjs';
import { WebSocketServer } from 'ws';
import { TerminalManager } from './terminals.mjs';
import { AgentRunner } from './agent-runner.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const publicFiles = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['/theme.js', ['theme.js', 'text/javascript; charset=utf-8']],
  ['/office.js', ['office.js', 'text/javascript; charset=utf-8']],
  ['/styles.css', ['styles.css', 'text/css; charset=utf-8']],
  ['/icon.png', ['icon.png', 'image/png']],
  ['/vendor/xterm.js', ['../node_modules/@xterm/xterm/lib/xterm.mjs', 'text/javascript; charset=utf-8']],
  ['/vendor/addon-fit.js', ['../node_modules/@xterm/addon-fit/lib/addon-fit.mjs', 'text/javascript; charset=utf-8']],
  ['/vendor/xterm.css', ['../node_modules/@xterm/xterm/css/xterm.css', 'text/css; charset=utf-8']]
]);
const localHost = /^(?:127\.0\.0\.1|localhost)(?::\d{1,5})?$/;
const headers = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' ws://127.0.0.1:*; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"
};

async function readBody(req) {
  if (!req.headers['content-type']?.startsWith('application/json')) throw new HttpError(415, 'Use application/json.');
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 32000) {
      req.resume();
      throw new HttpError(413, 'Request is too large.');
    }
    chunks.push(chunk);
  }
  let input;
  try { input = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw new HttpError(400, 'Invalid JSON.'); }
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new HttpError(400, 'Expected a JSON object.');
  return input;
}

export function createHub({ database = ':memory:', demo = false, token = null, dataPath } = {}) {
  const store = new Store(database, { demo });
  const streams = new Set();
  const timers = new Set();
  const emit = (project) => {
    for (const stream of streams) {
      if (stream.project === project) {
        if (stream.res.writableLength > 262144) stream.res.end();
        else stream.res.write('event: update\ndata: {}\n\n');
      }
    }
  };
  const terminals = new TerminalManager({ dataPath, onChange: (project, change) => {
    if (change.agent) {
      const agent = store.snapshot(project).agents.find(item => item.id === change.agent);
      if (agent) store.changeStatus(project, change.agent, change.running ? 'working' : 'idle');
    }
    emit(project);
  } });
  const runners = new AgentRunner({ store, onChange: emit });
  const webSockets = new WebSocketServer({ noServer: true, maxPayload: 32768, perMessageDeflate: false });
  const authorized = (req, url) => !token
    || req.headers.authorization === 'Bearer ' + token
    || url.searchParams.get('token') === token;
  const later = (operation, interval) => {
    const timer = setTimeout(() => {
      timers.delete(timer);
      operation();
    }, interval);
    timers.add(timer);
  };
  function demoResponse(project, message) {
    if (!demo || !message.recipient || message.sender !== 'you' || message.replyTo) return;
    const agent = store.snapshot(project).agents.find(item => item.id === message.recipient);
    if (agent.status === 'offline' || agent.status === 'blocked') return;
    later(() => {
      store.acknowledge(project, agent.id, message.id);
      store.changeStatus(project, agent.id, 'working');
      emit(project);
      later(() => {
        store.send(project, { body: 'Received. This is a simulated reply from ' + agent.name + '.', replyTo: message.id }, agent.id);
        store.changeStatus(project, agent.id, 'idle');
        emit(project);
      }, 1250);
    }, 650);
  }

  const server = createServer(async (req, res) => {
    const json = (data, status = 200) => {
      if (res.destroyed) return;
      res.writeHead(status, { ...headers, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(data));
    };
    try {
  const host = req.headers.host ?? '';
      if (!localHost.test(host)) return json({ error: 'Connect using localhost.' }, 403);
      if (req.headers.origin && req.headers.origin !== 'http://' + host) return json({ error: 'Origin mismatch.' }, 403);

      const url = new URL(req.url, 'http://' + host);
      const method = req.method;
      const fixed = publicFiles.get(url.pathname);
      if (method === 'GET' && fixed) {
        const [name, type] = fixed;
        res.writeHead(200, { ...headers, 'Content-Type': type, 'Cache-Control': 'public, max-age=300' });
        return res.end(readFileSync(resolve(root, 'public', name)));
      }
      if (!authorized(req, url)) return json({ error: 'Open this workspace from the Pixel Hub desktop app.' }, 401);
      if (url.pathname === '/api/projects') {
        if (method === 'GET') return json({ projects: store.projects(), demo });
        if (method === 'POST') return json(store.createProject(await readBody(req)), 201);
        throw new HttpError(405, 'Method not allowed.');
      }
      const projectPathMatch = url.pathname.match(/^\/api\/projects\/([a-z0-9-]+)\/path$/);
      if (projectPathMatch) {
        if (method !== 'POST') throw new HttpError(405, 'Method not allowed.');
        const candidate = (await readBody(req)).path;
        if (typeof candidate !== 'string' || !existsSync(candidate) || !statSync(candidate).isDirectory()) throw new HttpError(400, 'Choose an existing folder on this computer.');
        const updated = store.updateProjectPath(projectPathMatch[1], candidate);
        emit(updated.id);
        return json(updated);
      }

      const match = url.pathname.match(/^\/api\/projects\/([a-z0-9-]+)\/(state|events|messages|agents|teams|tasks)(?:\/([a-z0-9-]+))?(?:(?:\/(inbox|status|ack|run))|(?:\/terminal\/(start|stop)))?$/);
      if (!match) throw new HttpError(404, 'Not found.');
      const [, project, resource, id, action, terminalAction] = match;
      store.requireProject(project);

      if (method === 'GET' && resource === 'state' && !id) return json({ ...store.snapshot(project), terminals: terminals.list(project), jobs: runners.list(project).map(job => runners.publicJob(job)) });
      if (method === 'GET' && resource === 'events' && !id) {
        if (streams.size >= 24) throw new HttpError(503, 'Too many live connections.');
        const stream = { project, res };
        res.writeHead(200, { ...headers, 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', 'X-Accel-Buffering': 'no' });
        res.write('event: update\ndata: {}\n\n');
        streams.add(stream);
        const ping = setInterval(() => res.write(': keep-alive\n\n'), 20000);
        res.on('close', () => { clearInterval(ping); streams.delete(stream); });
        return;
      }
      if (method === 'GET' && resource === 'agents' && id && action === 'inbox') return json(store.inbox(project, id));

      if (method !== 'POST' && method !== 'PATCH') throw new HttpError(405, 'Method not allowed.');
      const input = await readBody(req);
      let result;
      if (resource === 'messages' && method === 'POST' && !id) {
        result = store.send(project, input, input.sender ?? 'you');
        demoResponse(project, result);
      } else if (resource === 'agents' && method === 'POST' && !id) {
        result = store.register(project, input);
      } else if (resource === 'teams' && !action && ((method === 'POST' && !id) || (method === 'PATCH' && id))) {
        result = store.saveTeam(project, input, id);
      } else if (resource === 'agents' && method === 'POST' && action === 'status') {
        store.changeStatus(project, id, input.status);
      } else if (resource === 'agents' && method === 'POST' && action === 'ack') {
        if (typeof input.message !== 'string') throw new HttpError(400, 'Message ID required.');
        store.acknowledge(project, id, input.message);
      } else if (resource === 'agents' && method === 'POST' && id && terminalAction === 'start') {
        const workspace = store.projects().find(item => item.id === project);
        const workingDirectory = workspace.path || process.cwd();
        if (!existsSync(workingDirectory) || !statSync(workingDirectory).isDirectory()) throw new HttpError(409, 'Choose an existing workspace folder first.');
        store.requireAgent(project, id);
        result = terminals.start(project, id, workingDirectory, input.kind ?? 'shell');
      } else if (resource === 'agents' && method === 'POST' && id && terminalAction === 'stop') {
        store.requireAgent(project, id);
        await terminals.stop(project, id);
      } else if (resource === 'agents' && method === 'POST' && action === 'run' && id) {
        if (demo) throw new HttpError(409, 'Task execution is disabled in the demo.');
        result = runners.start(project, id);
      } else if (resource === 'tasks' && !action && ((method === 'POST' && !id) || (method === 'PATCH' && id))) {
        result = store.saveTask(project, input, id);
      } else {
        throw new HttpError(404, 'Not found.');
      }
      emit(project);
      return json(result ?? { ok: true }, method === 'POST' && result ? 201 : 200);
    } catch (error) {
      if (error instanceof HttpError) return json({ error: error.message }, error.status);
      console.error(error.message);
      return json({ error: 'The local service could not complete the request.' }, 500);
    }
  });
  const close = async () => {
    for (const timer of timers) clearTimeout(timer);
    for (const stream of streams) stream.res.end();
    await runners.close();
    await terminals.close();
    await new Promise((resolveClose, reject) => {
      server.close(error => error ? reject(error) : resolveClose());
    });
    store.close();
  };
  server.on('upgrade', (req, socket, head) => {
    try {
      const host = req.headers.host ?? '';
      if (!localHost.test(host) || req.headers.origin !== 'http://' + host) return socket.destroy();
      const url = new URL(req.url, 'http://' + host);
      if (!authorized(req, url)) return socket.destroy();
      const match = url.pathname.match(/^\/api\/projects\/([a-z0-9-]+)\/agents\/([a-z0-9-]+)\/terminal$/);
      if (!match) return socket.destroy();
      const session = terminals.sessions.get(match[1] + ':' + match[2]);
      if (!session || session.process.exitCode !== undefined) return socket.destroy();
      webSockets.handleUpgrade(req, socket, head, client => terminals.attach(session, client));
    } catch { socket.destroy(); }
  });
  return { server, close, store, terminals, runners };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const demo = process.argv.includes('--demo');
  const port = Number(process.env.PIXEL_HUB_PORT ?? (demo ? 4311 : 4310));
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('PIXEL_HUB_PORT must be between 0 and 65535.');
  const dataPath = process.env.PIXEL_HUB_DATA ?? resolve(root, 'data');
  const database = process.env.PIXEL_HUB_DB ?? resolve(dataPath, demo ? 'demo.sqlite' : 'pixel-hub.sqlite');
  if (database !== ':memory:') mkdirSync(dirname(resolve(database)), { recursive: true });
  if (database !== ':memory:') mkdirSync(resolve(dataPath), { recursive: true });
  const hub = createHub({ database, demo, dataPath });
  hub.server.listen(port, '127.0.0.1', () => console.log('Pixel Hub' + (demo ? ' demo' : '') + ' · http://127.0.0.1:' + port));
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => hub.close().catch(console.error));
}
