import { existsSync, mkdirSync, statSync } from 'node:fs';
import { dirname, join, normalize, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { projectTrashActions } from './domain.js';
import { ignoreVibeToolFiles } from './git-files.js';
import { seed } from './seed.js';
import { inTransaction, workspaceTables } from './store.js';
import { requireValue } from './validation.js';

const projectFile = 'project.sqlite';
const isDirectory = (path) => Boolean(path && statSync(path, { throwIfNoEntry: false })?.isDirectory());

function projectDatabase(home, project) {
  const folder = project.dataPath || (project.repoPath
    ? join(project.repoPath, '.vibetool')
    : join(home, 'projects', project.id));
  return join(folder, projectFile);
}

function registration({ currentBatchId, nextBatch, ...project }) {
  return project;
}

const isGlobalProposal = ({ kind, scope }) => kind === 'rule' && scope === 'global';
const receiptsFor = (state, id) => Object.fromEntries(Object.entries(state.receipts)
  .filter(([key]) => key.split(':', 2)[1] === id));

function sharedState(state) {
  return {
    schema: state.schema,
    projects: state.projects.map(registration),
    records: state.records.filter(({ projectId }) => projectId === null),
    proposals: state.proposals.filter(isGlobalProposal),
    receipts: receiptsFor(state, 'workbench'),
  };
}

function projectState(state, project) {
  const inProject = ({ projectId }) => projectId === project.id;
  return {
    schema: state.schema,
    project,
    batches: state.batches.filter(inProject),
    records: state.records.filter(inProject),
    logs: state.logs.filter(inProject),
    proposals: state.proposals.filter((proposal) => inProject(proposal) && !isGlobalProposal(proposal)),
    receipts: receiptsFor(state, project.id),
  };
}

function combinedState(shared, detail) {
  return {
    ...shared,
    projects: shared.projects.map((project) => detail?.project.id === project.id
      ? { ...project, currentBatchId: detail.project.currentBatchId, nextBatch: detail.project.nextBatch } : project),
    batches: detail?.batches ?? [],
    records: [...shared.records, ...(detail?.records ?? [])],
    logs: detail?.logs ?? [],
    proposals: [...shared.proposals, ...(detail?.proposals ?? [])],
    receipts: { ...shared.receipts, ...detail?.receipts },
  };
}

function projectData(tables, id) {
  const data = tables.read();
  requireValue(data?.project && (!id || data.project.id === id) && data.schema === 1 &&
    ['batches', 'records', 'logs', 'proposals'].every((key) => Array.isArray(data[key])) &&
    data.receipts && typeof data.receipts === 'object', '这个数据目录里的 SQLite 不属于该项目，或格式不受支持。', 409);
  return data;
}

// Account for writes by another process, including changes that have not been checkpointed.
function storageStamp(path) {
  return ['', '-wal', '-journal'].map((suffix) => {
    const file = statSync(path + suffix, { bigint: true, throwIfNoEntry: false });
    return file ? `${file.dev}:${file.ino}:${file.size}:${file.mtimeNs}:${file.ctimeNs}` : '-';
  }).join('|');
}

function ensureDataDirectory(home, project) {
  const directory = dirname(projectDatabase(home, project));
  const parent = project.dataPath || project.repoPath;
  requireValue(!parent || isDirectory(parent), '项目目录不可用，请选择一个已存在的目录。', 404);
  if (isDirectory(project.repoPath)) ignoreVibeToolFiles(project.repoPath);
  mkdirSync(directory, { recursive: true });
}

function initializeWorkspace(database, catalog, home, legacyPath) {
  inTransaction(database, () => {
    if (catalog.read()) return;
    const legacy = legacyPath && existsSync(legacyPath) ? new DatabaseSync(legacyPath, { readOnly: true }) : null;
    try {
      legacy?.exec('PRAGMA busy_timeout = 5000; BEGIN;');
      const source = legacy && workspaceTables(legacy, 'main', false);
      const state = source?.read() ?? seed();
      for (const project of state.projects) {
        if (project.repoPath && !isDirectory(project.repoPath)) project.dataPath = join(home, 'projects', project.id);
        if (project.dataPath) mkdirSync(project.dataPath, { recursive: true });
        ensureDataDirectory(home, project);
        const path = projectDatabase(home, project);
        const shard = new DatabaseSync(path);
        try {
          shard.exec('PRAGMA busy_timeout = 5000; PRAGMA journal_mode = DELETE;');
          inTransaction(shard, () => {
            const target = workspaceTables(shard);
            if (target.read()) {
              projectData(target, project.id);
              return;
            }
            target.save(projectState(state, project));
            source?.studio.copyTo(project.id, target.studio);
            source?.quotes.copyTo(project.id, target.quotes);
            for (const file of source?.listMedia(project.id) ?? []) target.changeMedia(project.id, file.record_id, file);
          });
        } finally { shard.close(); }
      }
      catalog.save(sharedState(state));
    } finally { legacy?.close(); }
  });
}

function requestedProject(projects, request, useDefault) {
  if (!useDefault && (request?.action === 'create-project' || projectTrashActions.has(request?.action))) return null;
  const active = projects.filter((project) => !project.deletedAt);
  if (request?.project) return active.find(({ id }) => id === request.project) ?? null;
  if (typeof request?.repo === 'string' && request.repo) {
    return active.find(({ repoPath }) => repoPath === normalize(request.repo)) ?? null;
  }
  return useDefault ? active[0] : null;
}

export function openWorkspace(root, legacyPath) {
  const home = resolve(root);
  mkdirSync(home, { recursive: true });
  const database = new DatabaseSync(join(home, 'catalog.sqlite'));
  database.exec('PRAGMA busy_timeout = 5000; PRAGMA journal_mode = DELETE;');
  const catalog = workspaceTables(database);
  try { initializeWorkspace(database, catalog, home, legacyPath); }
  catch (error) { database.close(); throw error; }
  const projectCache = new Map();

  function readProject(files, id, path) {
    const stamp = storageStamp(path);
    const cached = projectCache.get(path);
    projectCache.delete(path);
    const data = cached?.stamp === stamp && cached.id === id ? cached.data : projectData(files, id);
    if (stamp === storageStamp(path)) {
      projectCache.set(path, { stamp, id, data });
      if (projectCache.size > 2) projectCache.delete(projectCache.keys().next().value);
    }
    return data;
  }

  function withStore(request, run, { view = false, actor } = {}) {
    const initial = catalog.read();
    const registered = requestedProject(initial.projects, request, view);
    const originalPath = registered && projectDatabase(home, registered);
    const attached = [];
    function attach(path, alias, initialize = false) {
      database.prepare(`ATTACH DATABASE ? AS ${alias}`).run(path);
      attached.push(alias);
      return workspaceTables(database, alias, initialize);
    }

    try {
      const files = originalPath && existsSync(originalPath) ? attach(originalPath, 'current') : null;
      const storageUnavailable = registered && !files;
      requireValue(!storageUnavailable || view || (actor === 'user' && request.action === 'update-project'),
        '找不到项目数据库。请从工作台重新选择项目目录。', 404);
      function read() {
        return combinedState(catalog.read(), files && readProject(files, registered.id, originalPath));
      }
      return run({
        storageUnavailable: Boolean(storageUnavailable),
        studio: files?.studio,
        quotes: files?.quotes,
        projectWrite: change => inTransaction(database, () => {
          const latest = requestedProject(catalog.read().projects, request, view);
          requireValue(files && latest?.id === registered.id && projectDatabase(home, latest) === originalPath,
            '项目位置已变更，请重试。', 409);
          return change();
        }),
        read,
        getMedia: (id, record) => files?.getMedia(id, record),
        exportTo: files && ((destination) => {
          readProject(files, registered.id, originalPath);
          database.prepare('VACUUM current INTO ?').run(destination);
        }),
        changeMedia: (id, record, file) => files.changeMedia(id, record, file),
        transact: (change) => inTransaction(database, () => {
          const shared = catalog.read();
          const previous = JSON.stringify(shared);
          const latest = registered && shared.projects.find(({ id }) => id === registered.id);
          requireValue(!registered || (latest && projectDatabase(home, latest) === originalPath),
            '项目位置已变更，请重试。', 409);
          projectCache.delete(originalPath);
          const state = combinedState(shared, files && projectData(files, registered.id));
          const result = change(state);
          const project = registered
            ? state.projects.find(({ id }) => id === registered.id)
            : state.projects.find(({ id }) => !shared.projects.some((entry) => entry.id === id));
          if (project) {
            const path = projectDatabase(home, project);
            projectCache.delete(path);
            if (files && path === originalPath) files.save(projectState(state, project));
            else {
              const alreadyExists = existsSync(path);
              requireValue(alreadyExists || files || !registered, '请选择包含原有项目数据库的目录。', 404);
              ensureDataDirectory(home, project);
              const target = attach(path, 'destination', !alreadyExists);
              if (alreadyExists) {
                const restored = projectData(target, registered?.id);
                const existing = state.projects.find(({ id }) => id === restored.project.id && id !== project.id);
                requireValue(!existing, existing?.deletedAt ? '该项目在回收站中。请先恢复该项目。'
                  : '该项目已登记。请编辑现有项目的位置。', 409);
                Object.assign(project, {
                  id: restored.project.id, demo: restored.project.demo, createdAt: restored.project.createdAt,
                  currentBatchId: restored.project.currentBatchId, nextBatch: restored.project.nextBatch,
                });
                target.save({ ...restored, project, receipts: { ...restored.receipts, ...receiptsFor(state, project.id) } });
              } else {
                target.save(projectState(state, project));
                files?.studio.copyTo(project.id, target.studio);
                files?.quotes.copyTo(project.id, target.quotes);
                for (const file of files?.listMedia(project.id) ?? []) target.changeMedia(project.id, file.record_id, file);
              }
            }
          }
          const next = sharedState(state);
          if (previous !== JSON.stringify(next)) catalog.save(next);
          return result;
        }),
      });
    } finally {
      for (const alias of attached.reverse()) database.exec(`DETACH DATABASE ${alias}`);
    }
  }

  return { withStore, close: () => { projectCache.clear(); database.close(); } };
}
