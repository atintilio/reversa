'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createStore } = require('../lib/project-productivity');

test('cria projetos/tarefas e filtra tarefas por projeto', () => {
  const store = createStore();
  const project = store.createProject({ name: 'Entrega fiscal' });
  const task = store.createTask({ projectId: project.id, title: 'Conferir documentos' });
  assert.equal(store.getTask(task.id).status, 'backlog');
  assert.equal(store.listTasks(project.id).length, 1);
});

test('impede concluir tarefa enquanto dependência está pendente', () => {
  const store = createStore();
  const project = store.createProject({ name: 'P' });
  const prerequisite = store.createTask({ projectId: project.id, title: 'Pré-requisito' });
  const task = store.createTask({ projectId: project.id, title: 'Entrega' });
  store.addDependency(task.id, prerequisite.id);
  assert.throws(() => store.transitionTask(task.id, 'done'), /blocked by/);
  store.transitionTask(prerequisite.id, 'done');
  assert.equal(store.transitionTask(task.id, 'done').status, 'done');
});

test('rejeita ciclos e torna dependência repetida idempotente', () => {
  const store = createStore();
  const project = store.createProject({ name: 'P' });
  const a = store.createTask({ projectId: project.id, title: 'A' });
  const b = store.createTask({ projectId: project.id, title: 'B' });
  const first = store.addDependency(a.id, b.id);
  assert.deepEqual(store.addDependency(a.id, b.id), first);
  assert.throws(() => store.addDependency(b.id, a.id), /dependency cycle/);
});

test('deduplica notificações pela chave lógica do evento', () => {
  const store = createStore();
  const first = store.notify({ recipient: 'u1', type: 'task.updated', eventKey: 'task_1:done', payload: { a: 1 } });
  const second = store.notify({ recipient: 'u1', type: 'task.updated', eventKey: 'task_1:done', payload: { a: 2 } });
  assert.equal(first.created, true);
  assert.equal(second.created, false);
  assert.equal(store.listNotifications('u1').length, 1);
  assert.deepEqual(second.payload, first.payload);
});
