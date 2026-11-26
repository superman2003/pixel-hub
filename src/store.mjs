import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { isAbsolute, resolve } from 'node:path';

export const colors = ['violet', 'mint', 'blue', 'amber', 'rose', 'cyan'];
const statuses = new Set(['offline', 'idle', 'working', 'blocked']);
const stages = new Set(['todo', 'doing', 'review', 'done']);
export const roles = ['Coordinator', 'Architect', 'Frontend', 'Backend', 'Reviewer', 'Tester'];

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
export function required(value, label, max = 100) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) {
    throw new HttpError(400, label + ' must contain 1–' + max + ' characters.');
  }
  return value.trim();
}

export class Store {
  constructor(path, { demo = false } = {}) {
    this.db = new DatabaseSync(path);
    this.db.exec(`
      PRAGMA foreign_keys = ON;
      PRAGMA journal_mode = WAL;
      PRAGMA busy_timeout = 5000;
      CREATE TABLE IF NOT EXISTS projects (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT NOT NULL,
        path TEXT NOT NULL DEFAULT ''
      );
      CREATE TABLE IF NOT EXISTS agents (
        project TEXT NOT NULL REFERENCES projects(id),
        id TEXT NOT NULL, name TEXT NOT NULL, role TEXT NOT NULL, color TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'offline', updated INTEGER NOT NULL,
        backend TEXT NOT NULL DEFAULT 'codex',
        PRIMARY KEY(project, id)
      );
      CREATE TABLE IF NOT EXISTS messages (
        seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT UNIQUE NOT NULL,
        project TEXT NOT NULL REFERENCES projects(id), sender TEXT NOT NULL,
        recipient TEXT, body TEXT NOT NULL, replyTo TEXT REFERENCES messages(id), ts INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS deliveries (
        message TEXT NOT NULL REFERENCES messages(id), agent TEXT NOT NULL,
        deliveredAt INTEGER, repliedAt INTEGER, PRIMARY KEY(message, agent)
      );
      CREATE TABLE IF NOT EXISTS tasks (
        id TEXT PRIMARY KEY, project TEXT NOT NULL REFERENCES projects(id),
        title TEXT NOT NULL, stage TEXT NOT NULL, assignee TEXT, ts INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS messages_by_project ON messages(project, seq);
      CREATE INDEX IF NOT EXISTS deliveries_by_agent ON deliveries(agent, message);
    `);
    const projectColumns = new Set(this.db.prepare('PRAGMA table_info(projects)').all().map(column => column.name));
    if (!projectColumns.has('path')) this.db.exec("ALTER TABLE projects ADD COLUMN path TEXT NOT NULL DEFAULT ''");
    const agentColumns = new Set(this.db.prepare('PRAGMA table_info(agents)').all().map(column => column.name));
    if (!agentColumns.has('backend')) this.db.exec("ALTER TABLE agents ADD COLUMN backend TEXT NOT NULL DEFAULT 'codex'");
    if (!this.projects().length) {
      this.db.prepare('INSERT INTO projects (id, name, description, path) VALUES (?, ?, ?, ?)').run('studio', 'Studio North', 'Product engineering', process.cwd());
      roles.forEach((role, index) => this.register('studio', { id: role.toLowerCase(), name: role, role, color: colors[index] }));
      if (demo) this.seedDemo();
    } else if (demo && !this.db.prepare('SELECT 1 FROM messages WHERE project=? LIMIT 1').get('studio')) {
      this.seedDemo();
    }
  }

  close() { this.db.close(); }

  transaction(operation) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = operation();
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  projects() { return this.db.prepare('SELECT * FROM projects ORDER BY rowid').all(); }

  createProject(input) {
    const name = required(input.name, 'Project name', 55);
    const description = typeof input.description === 'string' ? input.description.trim().slice(0, 100) : '';
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'project';
    const projectPath = typeof input.path === 'string' && input.path.trim() ? input.path.trim() : process.cwd();
    if (!isAbsolute(projectPath)) throw new HttpError(400, 'Workspace path must be absolute.');
    const project = { id: slug + '-' + randomUUID().slice(0, 8), name, description, path: resolve(projectPath) };
    this.db.prepare('INSERT INTO projects (id, name, description, path) VALUES (?, ?, ?, ?)').run(project.id, name, description, project.path);
    return project;
  }

  updateProjectPath(project, directory) {
    this.requireProject(project);
    const path = required(directory, 'Workspace path', 1200);
    if (!isAbsolute(path)) throw new HttpError(400, 'Workspace path must be absolute.');
    const normalized = resolve(path);
    this.db.prepare('UPDATE projects SET path=? WHERE id=?').run(normalized, project);
    return this.db.prepare('SELECT * FROM projects WHERE id=?').get(project);
  }

  requireProject(project) {
    if (!this.db.prepare('SELECT id FROM projects WHERE id=?').get(project)) throw new HttpError(404, 'Project not found.');
  }

  requireAgent(project, id) {
    if (!this.db.prepare('SELECT id FROM agents WHERE project=? AND id=?').get(project, id)) throw new HttpError(404, 'Agent not found.');
  }

  register(project, input) {
    this.requireProject(project);
    const id = required(input.id, 'Agent ID', 32).toLowerCase();
    if (!/^[a-z][a-z0-9-]*$/.test(id) || id === 'you') throw new HttpError(400, 'Use lowercase letters, digits, and hyphens for the agent ID.');
    const name = required(input.name ?? id, 'Agent name', 40);
    const role = required(input.role ?? 'Agent', 'Agent role', 40);
    const backend = input.backend ?? 'codex';
    if (!['codex', 'claude', 'kiro', 'opencode'].includes(backend)) throw new HttpError(400, 'Choose a supported agent backend.');
    const count = this.db.prepare('SELECT count(*) AS n FROM agents WHERE project=?').get(project).n;
    if (count >= 18 && !this.db.prepare('SELECT id FROM agents WHERE project=? AND id=?').get(project, id)) {
      throw new HttpError(409, 'A project supports up to 18 agents.');
    }
    this.db.prepare(`
      INSERT INTO agents (project, id, name, role, color, status, updated, backend) VALUES (?, ?, ?, ?, ?, 'offline', ?, ?)
      ON CONFLICT(project, id) DO UPDATE SET name=excluded.name, role=excluded.role, backend=excluded.backend
    `).run(project, id, name, role, colors.includes(input.color) ? input.color : colors[count % colors.length], Date.now(), backend);
    return this.db.prepare('SELECT * FROM agents WHERE project=? AND id=?').get(project, id);
  }

  changeStatus(project, agent, status) {
    this.requireAgent(project, agent);
    if (!statuses.has(status)) throw new HttpError(400, 'Unknown agent status.');
    this.db.prepare('UPDATE agents SET status=?, updated=? WHERE project=? AND id=?').run(status, Date.now(), project, agent);
  }

  send(project, input, sender = 'you', timestamp = Date.now()) {
    this.requireProject(project);
    if (sender !== 'you') this.requireAgent(project, required(sender, 'Sender', 32));
    const body = required(input.body, 'Message', 8000);
    const replyTo = input.replyTo == null ? null : required(input.replyTo, 'Reply ID', 36);
    const previous = replyTo && this.db.prepare('SELECT * FROM messages WHERE project=? AND id=?').get(project, replyTo);
    if (replyTo && !previous) throw new HttpError(404, 'Original message not found.');
    const mention = input.literal === true ? null : body.match(/^@([a-z][a-z0-9-]*)(?:\s|$)/i)?.[1]?.toLowerCase();
    const target = input.recipient ?? mention ?? (sender === 'you' && previous?.sender !== 'you' ? previous?.sender : null);
    const recipient = target === null ? null : required(target, 'Recipient', 32).toLowerCase();
    if (recipient !== null) this.requireAgent(project, recipient);
    if (recipient === sender) throw new HttpError(400, 'Choose another agent as the recipient.');
    return this.transaction(() => {
      if (previous && sender !== 'you') {
        const saved = this.db.prepare(`
          SELECT m.* FROM messages m JOIN deliveries d ON d.message=m.replyTo AND d.agent=m.sender
          WHERE m.project=? AND m.replyTo=? AND m.sender=? AND d.repliedAt IS NOT NULL
          ORDER BY m.seq LIMIT 1
        `).get(project, replyTo, sender);
        if (saved) return saved;
      }
      const id = randomUUID();
      this.db.prepare('INSERT INTO messages (id, project, sender, recipient, body, replyTo, ts) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(id, project, sender, recipient, body, replyTo, timestamp);
      if (recipient) this.db.prepare('INSERT INTO deliveries (message, agent) VALUES (?, ?)').run(id, recipient);
      if (previous && sender !== 'you') {
        this.db.prepare('UPDATE deliveries SET deliveredAt=coalesce(deliveredAt, ?), repliedAt=? WHERE message=? AND agent=?')
          .run(timestamp, timestamp, previous.id, sender);
      }
      return this.db.prepare('SELECT * FROM messages WHERE id=?').get(id);
    });
  }

  inbox(project, agent) {
    this.requireAgent(project, agent);
    return this.db.prepare(`
      SELECT m.*, d.deliveredAt FROM deliveries d JOIN messages m ON m.id=d.message
      WHERE m.project=? AND d.agent=? AND d.deliveredAt IS NULL AND d.repliedAt IS NULL ORDER BY m.seq LIMIT 25
    `).all(project, agent);
  }

  acknowledge(project, agent, message) {
    this.requireAgent(project, agent);
    const result = this.db.prepare(`
      UPDATE deliveries SET deliveredAt=coalesce(deliveredAt, ?)
      WHERE agent=? AND message IN (SELECT id FROM messages WHERE project=? AND id=?)
    `).run(Date.now(), agent, project, message);
    if (!result.changes) throw new HttpError(404, 'Delivery not found.');
  }

  saveTask(project, input, id) {
    this.requireProject(project);
    const current = id && this.db.prepare('SELECT * FROM tasks WHERE project=? AND id=?').get(project, id);
    if (id && !current) throw new HttpError(404, 'Task not found.');
    const title = required(input.title ?? current?.title, 'Task title', 160);
    const stage = input.stage ?? current?.stage ?? 'todo';
    const assignee = input.assignee === undefined ? current?.assignee ?? null : input.assignee || null;
    if (!stages.has(stage)) throw new HttpError(400, 'Unknown task stage.');
    if (assignee) this.requireAgent(project, required(assignee, 'Assignee', 32));
    const task = { id: id ?? randomUUID(), project, title, stage, assignee, ts: current?.ts ?? Date.now() };
    this.db.prepare(`
      INSERT INTO tasks VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET title=excluded.title, stage=excluded.stage, assignee=excluded.assignee
    `).run(task.id, project, title, stage, assignee, task.ts);
    return task;
  }

  snapshot(project) {
    this.requireProject(project);
    const agents = this.db.prepare('SELECT * FROM agents WHERE project=? ORDER BY rowid').all(project);
    const messages = this.db.prepare(`
      SELECT m.*, d.deliveredAt, d.repliedAt FROM messages m LEFT JOIN deliveries d ON d.message=m.id
      WHERE m.project=? ORDER BY seq DESC LIMIT 100
    `).all(project).reverse();
    const tasks = this.db.prepare('SELECT * FROM tasks WHERE project=? ORDER BY ts').all(project);
    return { agents, messages, tasks };
  }

  seedDemo() {
    ['working','idle','working','working','idle','blocked'].forEach((status, i) => this.changeStatus('studio', roles[i].toLowerCase(), status));
    const now = Date.now();
    this.send('studio', { body: 'The room is set up. Let’s get the first build ready for review.' }, 'coordinator', now - 11 * 60000);
    this.send('studio', { body: 'The event model is ready. I’ll put the open decisions on the board.' }, 'architect', now - 8 * 60000);
    const task = this.send('studio', { body: 'Could you prepare a test run for the activity feed?', recipient: 'tester' }, 'frontend', now - 4 * 60000);
    this.send('studio', { body: 'Waiting on sample events. I’ll pick it up once those are available.', replyTo: task.id }, 'tester', now - 2 * 60000);
    this.saveTask('studio', { title: 'Document the event model', stage: 'done', assignee: 'architect' });
    this.saveTask('studio', { title: 'Build the activity feed', stage: 'doing', assignee: 'frontend' });
    this.saveTask('studio', { title: 'Run the workspace smoke test', stage: 'review', assignee: 'tester' });
    this.saveTask('studio', { title: 'Review the first release', stage: 'todo', assignee: 'reviewer' });
  }
}
