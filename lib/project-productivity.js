'use strict';

// Núcleo deliberadamente sem persistência: a camada de aplicação pode adaptar
// estas operações a SQL depois, mantendo as mesmas invariantes.
const DEFAULT_STATUSES = ['backlog', 'todo', 'in_progress', 'blocked', 'done', 'cancelled'];

const clone = (value) => JSON.parse(JSON.stringify(value));
const text = (value, fallback = '') => String(value == null ? fallback : value).trim();
const id = (prefix, n) => `${prefix}_${n}`;

function createStore(options = {}) {
  const statuses = [...(options.statuses || DEFAULT_STATUSES)];
  if (!statuses.length || new Set(statuses).size !== statuses.length) throw new Error('statuses must be unique');
  const state = { seq: 0, projects: new Map(), tasks: new Map(), dependencies: new Map(), notifications: new Map(), statuses };
  const next = (prefix) => id(prefix, ++state.seq);
  const requireProject = (projectId) => {
    const project = state.projects.get(projectId);
    if (!project) throw new Error(`project not found: ${projectId}`);
    return project;
  };
  const requireTask = (taskId) => {
    const task = state.tasks.get(taskId);
    if (!task) throw new Error(`task not found: ${taskId}`);
    return task;
  };
  const ensureStatus = (status) => {
    if (!state.statuses.includes(status)) throw new Error(`invalid status: ${status}`);
  };
  const assertNoCycle = (from, to) => {
    const seen = new Set();
    const visit = (taskId) => {
      if (taskId === from) return true;
      if (seen.has(taskId)) return false;
      seen.add(taskId);
      return [...state.dependencies.values()].filter((d) => d.taskId === taskId).some((d) => visit(d.dependsOn));
    };
    if (visit(to)) throw new Error('dependency cycle');
  };

  function createProject(input = {}) {
    const name = text(input.name);
    if (!name) throw new Error('project name is required');
    const project = { id: input.id || next('project'), name, description: text(input.description) || null, status: input.status || 'active', createdAt: input.createdAt || new Date().toISOString() };
    if (state.projects.has(project.id)) throw new Error(`project already exists: ${project.id}`);
    state.projects.set(project.id, project);
    return clone(project);
  }

  function createTask(input = {}) {
    const project = requireProject(input.projectId);
    const title = text(input.title);
    if (!title) throw new Error('task title is required');
    const status = input.status || 'backlog'; ensureStatus(status);
    const task = { id: input.id || next('task'), projectId: project.id, title, description: text(input.description) || null, status, assigneeId: input.assigneeId || null, dueAt: input.dueAt || null, createdAt: input.createdAt || new Date().toISOString(), updatedAt: input.updatedAt || new Date().toISOString() };
    if (state.tasks.has(task.id)) throw new Error(`task already exists: ${task.id}`);
    state.tasks.set(task.id, task);
    return clone(task);
  }

  function addDependency(taskId, dependsOn) {
    const task = requireTask(taskId); requireTask(dependsOn);
    if (taskId === dependsOn) throw new Error('dependency cycle');
    const key = `${taskId}:${dependsOn}`;
    if (state.dependencies.has(key)) return clone(state.dependencies.get(key));
    assertNoCycle(taskId, dependsOn);
    const dependency = { id: next('dependency'), taskId, dependsOn };
    state.dependencies.set(key, dependency);
    return clone(dependency);
  }

  function transitionTask(taskId, status, options = {}) {
    const task = requireTask(taskId); ensureStatus(status);
    const blockers = [...state.dependencies.values()].filter((d) => d.taskId === taskId).map((d) => requireTask(d.dependsOn)).filter((t) => !['done', 'cancelled'].includes(t.status));
    if (status === 'done' && blockers.length) throw new Error(`task blocked by: ${blockers.map((t) => t.id).join(',')}`);
    if (task.status === status) return clone(task);
    task.status = status; task.updatedAt = options.updatedAt || new Date().toISOString();
    return clone(task);
  }

  function notify(input = {}) {
    const recipient = text(input.recipient || input.recipientId);
    const type = text(input.type, 'task.updated');
    const eventKey = text(input.eventKey || input.key);
    if (!recipient || !eventKey) throw new Error('recipient and eventKey are required');
    const key = `${recipient}:${type}:${eventKey}`;
    if (state.notifications.has(key)) return { ...clone(state.notifications.get(key)), created: false };
    const notification = { id: input.id || next('notification'), recipient, type, eventKey, payload: clone(input.payload || {}), createdAt: input.createdAt || new Date().toISOString() };
    state.notifications.set(key, notification);
    return { ...clone(notification), created: true };
  }

  const list = (map, predicate = () => true) => [...map.values()].filter(predicate).map(clone);
  return {
    createProject, createTask, addDependency, transitionTask, notify,
    getProject: (projectId) => clone(requireProject(projectId)), getTask: (taskId) => clone(requireTask(taskId)),
    listProjects: () => list(state.projects), listTasks: (projectId) => list(state.tasks, (t) => !projectId || t.projectId === projectId),
    listDependencies: (taskId) => list(state.dependencies, (d) => !taskId || d.taskId === taskId),
    listNotifications: (recipient) => list(state.notifications, (n) => !recipient || n.recipient === recipient),
    statuses: () => [...state.statuses]
  };
}

module.exports = { createStore, DEFAULT_STATUSES };
