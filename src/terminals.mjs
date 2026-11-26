import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { spawn } from 'node-pty';

const backendCommands = {
  shell: null,
  codex: 'codex',
  claude: 'claude',
  kiro: 'kiro-cli chat',
  opencode: 'opencode'
};
const maxHistory = 1024 * 1024;

export class TerminalManager {
  constructor({ onChange = () => {}, dataPath = tmpdir() } = {}) {
    this.onChange = onChange;
    this.dataPath = dataPath;
    this.sessions = new Map();
  }

  list(project) {
    return [...this.sessions.values()]
      .filter(session => !project || session.project === project)
      .map(session => ({
        id: session.id, project: session.project, agent: session.agent,
        kind: session.kind, backend: session.backend, startedAt: session.startedAt,
        running: session.exitCode === undefined
      }));
  }

  start(project, agent, cwd, kind = 'shell') {
    if (!(kind in backendCommands)) throw new TypeError('Choose a supported terminal profile.');
    const key = project + ':' + agent;
    const existing = this.sessions.get(key);
    if (existing && existing.exitCode === undefined) return this.publicSession(existing);

    const directory = resolve(cwd);
    const isWindows = process.platform === 'win32';
    const shell = isWindows ? (process.env.PIXEL_HUB_SHELL || 'powershell.exe') : (process.env.SHELL || '/bin/sh');
    const command = kind === 'shell' ? shell : (isWindows ? 'powershell.exe' : shell);
    let args = isWindows ? ['-NoLogo', '-NoExit'] : ['-i'];
    if (kind !== 'shell') {
      args = isWindows
        ? ['-NoLogo', '-NoExit', '-Command', backendCommands[kind]]
        : ['-i', '-c', backendCommands[kind] + '; exec \"$SHELL\" -i'];
    }

    const terminal = spawn(command, args, {
      cwd: directory, cols: 100, rows: 27, name: 'xterm-256color',
      encoding: 'utf8', env: { ...process.env, TERM: 'xterm-256color', PIXEL_HUB_PROJECT: project, PIXEL_HUB_AGENT: agent },
      useConpty: true
    });
    const session = {
      id: randomUUID(), project, agent, kind, backend: kind === 'shell' ? null : kind,
      startedAt: Date.now(), process: terminal, history: '', clients: new Set()
    };
    this.sessions.set(key, session);
    session.outputListener = terminal.onData(data => {
      session.history += data;
      if (session.history.length > maxHistory) session.history = session.history.slice(-maxHistory);
      this.broadcast(session, { type: 'output', data });
    });
    session.exitListener = terminal.onExit(({ exitCode, signal }) => {
      session.exitCode = exitCode;
      session.signal = signal;
      for (const socket of session.clients) this.safeSend(socket, { type: 'exit', exitCode, signal });
      this.onChange(project, { type: 'terminal', agent, running: false });
    });
    this.onChange(project, { type: 'terminal', agent, running: true });
    return this.publicSession(session);
  }

  publicSession(session) {
    return { id: session.id, project: session.project, agent: session.agent, kind: session.kind, backend: session.backend, startedAt: session.startedAt };
  }

  attach(session, socket) {
    session.clients.add(socket);
    this.safeSend(socket, { type: 'ready', ...this.publicSession(session), history: session.history });
    socket.on('message', raw => {
      if (raw.length > 32768) return socket.close(1009, 'Message too large.');
      let message;
      try { message = JSON.parse(raw.toString()); }
      catch { return socket.close(1003, 'Invalid message.'); }
      if (message.type === 'input' && typeof message.data === 'string' && message.data.length <= 16000 && session.exitCode === undefined) {
        session.process.write(message.data);
      } else if (message.type === 'resize' && Number.isInteger(message.cols) && Number.isInteger(message.rows)
        && message.cols >= 24 && message.cols <= 300 && message.rows >= 8 && message.rows <= 120
        && session.exitCode === undefined) {
        session.process.resize(message.cols, message.rows);
      }
    });
    socket.on('close', () => session.clients.delete(socket));
  }

  async stop(project, agent) {
    const session = this.sessions.get(project + ':' + agent);
    if (session?.exitCode === undefined) session.process.kill();
  }

  broadcast(session, message) {
    for (const socket of session.clients) this.safeSend(socket, message);
  }

  safeSend(socket, message) {
    if (socket.readyState === 1) socket.send(JSON.stringify(message));
  }

  async close() {
    const running = [...this.sessions.values()].filter(session => session.exitCode === undefined);
    for (const session of running) session.process.kill();
    if (running.length) await new Promise(resolveClose => setTimeout(resolveClose, 800));
    for (const session of running) {
      if (session.exitCode === undefined) session.process.kill('SIGKILL');
      session.outputListener.dispose();
      session.exitListener.dispose();
    }
    this.sessions.clear();
  }
}
