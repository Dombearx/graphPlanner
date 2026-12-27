import { db, now, uid } from './db.js';
import { autoLayout } from '../shared/layout.js';
import { isProjectColor, pickColor } from '../shared/colors.js';
import { cleanTags } from '../shared/tags.js';

/* ---------- helpers ---------- */

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/** Tagi z żądania w postaci zapisywanej do bazy; brak pola zostawia obecne. */
function tagsColumn(value, current = '[]') {
  if (value === undefined) return current;
  if (!Array.isArray(value)) throw new ApiError(400, 'Tagi muszą być listą');
  return JSON.stringify(cleanTags(value));
}

const isDone = (node) => node.done_count >= node.target_count;

/**
 * Zadanie jest odblokowane, gdy wszyscy jego poprzednicy są ukończeni.
 * Ta sama reguła liczona jest po stronie serwera, żeby klient nie mógł
 * obejść blokady przypisania ani licznika.
 */
export function computeStatuses(nodes, edges, assignments = new Map()) {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const incoming = new Map(nodes.map((n) => [n.id, []]));
  for (const e of edges) {
    if (incoming.has(e.target_id)) incoming.get(e.target_id).push(e.source_id);
  }
  const statuses = new Map();
  for (const node of nodes) {
    const deps = incoming.get(node.id) || [];
    const blockedBy = deps.filter((id) => {
      const dep = byId.get(id);
      return dep && !isDone(dep);
    });
    const hasWorker = (assignments.get(node.id) || []).length > 0;
    let status;
    if (isDone(node)) status = 'done';
    else if (blockedBy.length > 0) status = 'locked';
    else if (node.done_count > 0 || hasWorker) status = 'in_progress';
    else status = 'available';
    statuses.set(node.id, { status, blockedBy });
  }
  return statuses;
}

/* ---------- odczyt ---------- */

const selectNodes = db.prepare('SELECT * FROM nodes WHERE plan_id = ? ORDER BY created_at, rowid');
const selectEdges = db.prepare('SELECT * FROM edges WHERE plan_id = ?');
const selectPlan = db.prepare('SELECT * FROM plans WHERE id = ?');

function assignmentsFor(planId) {
  const rows = db
    .prepare(
      `SELECT a.node_id, a.person FROM assignments a
       JOIN nodes n ON n.id = a.node_id
       WHERE n.plan_id = ? ORDER BY a.created_at`
    )
    .all(planId);
  const map = new Map();
  for (const r of rows) {
    if (!map.has(r.node_id)) map.set(r.node_id, []);
    map.get(r.node_id).push(r.person);
  }
  return map;
}

function contributionsFor(planId) {
  const rows = db
    .prepare(
      `SELECT c.node_id, c.person, SUM(c.amount) AS amount FROM contributions c
       JOIN nodes n ON n.id = c.node_id
       WHERE n.plan_id = ?
       GROUP BY c.node_id, c.person
       HAVING SUM(c.amount) > 0
       ORDER BY amount DESC`
    )
    .all(planId);
  const map = new Map();
  for (const r of rows) {
    if (!map.has(r.node_id)) map.set(r.node_id, []);
    map.get(r.node_id).push({ person: r.person, amount: r.amount });
  }
  return map;
}

function summarize(nodes, statuses) {
  let targetSum = 0;
  let doneSum = 0;
  const counts = { done: 0, available: 0, in_progress: 0, locked: 0 };
  for (const n of nodes) {
    targetSum += n.target_count;
    doneSum += Math.min(n.done_count, n.target_count);
    counts[statuses.get(n.id).status]++;
  }
  return {
    nodeCount: nodes.length,
    ...counts,
    unitsTotal: targetSum,
    unitsDone: doneSum,
    percent: targetSum === 0 ? 0 : Math.round((doneSum / targetSum) * 100),
    complete: nodes.length > 0 && counts.done === nodes.length,
  };
}

export function getPlan(planId) {
  const plan = selectPlan.get(planId);
  if (!plan) throw new ApiError(404, 'Nie znaleziono projektu');
  const nodes = selectNodes.all(planId);
  const edges = selectEdges.all(planId);
  const assignments = assignmentsFor(planId);
  const statuses = computeStatuses(nodes, edges, assignments);
  const contributions = contributionsFor(planId);

  return {
    ...plan,
    archived: !!plan.archived,
    tags: JSON.parse(plan.tags),
    summary: summarize(nodes, statuses),
    nodes: nodes.map((n) => ({
      ...n,
      tags: JSON.parse(n.tags),
      status: statuses.get(n.id).status,
      blockedBy: statuses.get(n.id).blockedBy,
      assignees: assignments.get(n.id) || [],
      contributions: contributions.get(n.id) || [],
    })),
    edges,
  };
}

const NEXT_TASKS = 3;

/** Zadania, za które można się zabrać od razu – zaczęte na początku. */
function nextTasks(nodes, statuses) {
  const of = (status) => nodes.filter((n) => statuses.get(n.id).status === status);
  return [...of('in_progress'), ...of('available')]
    .slice(0, NEXT_TASKS)
    .map(({ id, title, done_count, target_count }) => ({ id, title, done_count, target_count }));
}

export function listPlans() {
  const plans = db
    .prepare(
      `SELECT p.*,
         (SELECT MAX(day) FROM entries e WHERE e.plan_id = p.id AND e.done = 1) AS last_day,
         (SELECT COUNT(*) FROM entries e WHERE e.plan_id = p.id AND e.done = 1) AS days_worked
       FROM plans p ORDER BY p.updated_at DESC`
    )
    .all();
  return plans.map((plan) => {
    const nodes = selectNodes.all(plan.id);
    const edges = selectEdges.all(plan.id);
    const assignments = assignmentsFor(plan.id);
    const statuses = computeStatuses(nodes, edges, assignments);
    return {
      ...plan,
      archived: !!plan.archived,
      tags: JSON.parse(plan.tags),
      summary: summarize(nodes, statuses),
      next: nextTasks(nodes, statuses),
    };
  });
}

/* ---------- plany ---------- */

const touchPlan = (planId) =>
  db.prepare('UPDATE plans SET updated_at = ? WHERE id = ?').run(now(), planId);

const insertPlan = ({ name, description, color, tags }) => {
  const id = uid();
  const ts = now();
  const used = db.prepare('SELECT color FROM plans').all().map((p) => p.color);
  db.prepare(
    'INSERT INTO plans (id, name, description, color, tags, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).run(id, name, description, isProjectColor(color) ? color : pickColor(used), tagsColumn(tags), ts, ts);
  return id;
};

/**
 * `tasks` to opcjonalna lista tytułów – pozwala spisać projekt za jednym razem.
 * Przy `sequential` każde zadanie czeka na poprzednie.
 */
export const createPlan = db.transaction(
  ({ name, description = '', color, tags, tasks = [], sequential = false }) => {
    const clean = String(name || '').trim();
    if (!clean) throw new ApiError(400, 'Nazwa projektu jest wymagana');
    const id = insertPlan({ name: clean, description: String(description || ''), color, tags });

    const titles = (Array.isArray(tasks) ? tasks : [])
      .map((t) => String(t).trim())
      .filter(Boolean)
      .slice(0, 200);
    if (titles.length > 0) {
      const ids = titles.map((title) => createNode(id, { title }).nodeId);
      if (sequential) ids.slice(1).forEach((nodeId, i) => createEdge(id, ids[i], nodeId));
      const { nodes, edges } = getPlan(id);
      savePositions(id, autoLayout(nodes, edges));
    }
    return getPlan(id);
  }
);

export function updatePlan(planId, patch) {
  const plan = selectPlan.get(planId);
  if (!plan) throw new ApiError(404, 'Nie znaleziono projektu');
  const name = patch.name !== undefined ? String(patch.name).trim() : plan.name;
  if (!name) throw new ApiError(400, 'Nazwa projektu jest wymagana');
  const description =
    patch.description !== undefined ? String(patch.description) : plan.description;
  const archived = patch.archived !== undefined ? (patch.archived ? 1 : 0) : plan.archived;
  const color = isProjectColor(patch.color) ? patch.color : plan.color;
  const archivedAt = archived ? plan.archived_at || now() : null;
  db.prepare(
    'UPDATE plans SET name = ?, description = ?, color = ?, tags = ?, archived = ?, archived_at = ?, updated_at = ? WHERE id = ?'
  ).run(name, description, color, tagsColumn(patch.tags, plan.tags), archived, archivedAt, now(), planId);
  return getPlan(planId);
}

export function deletePlan(planId) {
  const res = db.prepare('DELETE FROM plans WHERE id = ?').run(planId);
  if (res.changes === 0) throw new ApiError(404, 'Nie znaleziono projektu');
}

export const duplicatePlan = db.transaction((planId, newName) => {
  const source = getPlan(planId);
  const ts = now();
  const id = insertPlan({
    name: newName || `${source.name} (kopia)`,
    description: source.description,
    tags: source.tags,
  });

  const idMap = new Map();
  const insertNode = db.prepare(
    `INSERT INTO nodes (id, plan_id, title, description, target_count, done_count, x, y, tags, created_at)
     VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?, ?)`
  );
  for (const n of source.nodes) {
    const newId = uid();
    idMap.set(n.id, newId);
    insertNode.run(newId, id, n.title, n.description, n.target_count, n.x, n.y, tagsColumn(n.tags), ts);
  }
  const insertEdge = db.prepare(
    'INSERT INTO edges (id, plan_id, source_id, target_id) VALUES (?, ?, ?, ?)'
  );
  for (const e of source.edges) {
    insertEdge.run(uid(), id, idMap.get(e.source_id), idMap.get(e.target_id));
  }
  return getPlan(id);
});

/* ---------- zadania ---------- */

function requireNode(nodeId) {
  const node = db.prepare('SELECT * FROM nodes WHERE id = ?').get(nodeId);
  if (!node) throw new ApiError(404, 'Nie znaleziono zadania');
  return node;
}

function statusOf(node) {
  const nodes = selectNodes.all(node.plan_id);
  const edges = selectEdges.all(node.plan_id);
  return computeStatuses(nodes, edges).get(node.id).status;
}

function normalizeTarget(value, fallback = 1) {
  if (value === undefined || value === null || value === '') return fallback;
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n) || n < 1) throw new ApiError(400, 'Licznik musi być liczbą >= 1');
  return Math.min(n, 100000);
}

export function createNode(planId, body) {
  if (!selectPlan.get(planId)) throw new ApiError(404, 'Nie znaleziono projektu');
  const title = String(body.title || '').trim() || 'Nowe zadanie';
  const id = uid();
  db.prepare(
    `INSERT INTO nodes (id, plan_id, title, description, target_count, done_count, x, y, tags, created_at)
     VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?, ?)`
  ).run(
    id,
    planId,
    title,
    String(body.description || ''),
    normalizeTarget(body.target_count),
    Number(body.x) || 0,
    Number(body.y) || 0,
    tagsColumn(body.tags),
    now()
  );
  touchPlan(planId);
  return { plan: getPlan(planId), nodeId: id };
}

export function updateNode(nodeId, patch) {
  const node = requireNode(nodeId);
  const title = patch.title !== undefined ? String(patch.title).trim() : node.title;
  if (!title) throw new ApiError(400, 'Tytuł zadania jest wymagany');
  const description =
    patch.description !== undefined ? String(patch.description) : node.description;
  const target = normalizeTarget(patch.target_count, node.target_count);
  const x = patch.x !== undefined ? Number(patch.x) : node.x;
  const y = patch.y !== undefined ? Number(patch.y) : node.y;
  const doneCount = Math.min(node.done_count, target);
  const completedAt = doneCount >= target ? node.completed_at || now() : null;
  db.prepare(
    `UPDATE nodes SET title = ?, description = ?, target_count = ?, done_count = ?,
     x = ?, y = ?, tags = ?, completed_at = ? WHERE id = ?`
  ).run(title, description, target, doneCount, x, y, tagsColumn(patch.tags, node.tags), completedAt, nodeId);
  touchPlan(node.plan_id);
  return getPlan(node.plan_id);
}

export function deleteNode(nodeId) {
  const node = requireNode(nodeId);
  db.prepare('DELETE FROM nodes WHERE id = ?').run(nodeId);
  touchPlan(node.plan_id);
  return getPlan(node.plan_id);
}

export const savePositions = db.transaction((planId, positions) => {
  const stmt = db.prepare('UPDATE nodes SET x = ?, y = ? WHERE id = ? AND plan_id = ?');
  for (const p of positions) stmt.run(Number(p.x) || 0, Number(p.y) || 0, p.id, planId);
  touchPlan(planId);
  return getPlan(planId);
});

/* ---------- licznik i przypisania ---------- */

/** Dopisuje zmianę licznika do dnia; dodatnia oznacza też projekt w kalendarzu. */
function recordWork(node, who, amount, day) {
  db.prepare(
    'INSERT INTO contributions (node_id, person, amount, created_at, day) VALUES (?, ?, ?, ?, ?)'
  ).run(node.id, who, amount, now(), day);
  if (amount > 0) {
    db.prepare(
      `INSERT INTO entries (id, plan_id, day, done, auto, created_at) VALUES (?, ?, ?, 1, 1, ?)
       ON CONFLICT (plan_id, day) DO UPDATE SET done = 1`
    ).run(uid(), node.plan_id, day, now());
  }
}

/**
 * Cofnięcie zdejmuje sztuki z dni, w których faktycznie je zrobiono (od
 * najnowszego), żeby kalendarz nie pokazywał pracy, której nie było.
 */
function revertWork(node, who, amount) {
  const days = db
    .prepare(
      `SELECT day, SUM(amount) AS total FROM contributions WHERE node_id = ?
       GROUP BY day HAVING SUM(amount) > 0 ORDER BY day DESC`
    )
    .all(node.id);
  let left = amount;
  for (const { day, total } of days) {
    if (left === 0) break;
    const part = Math.min(left, total);
    recordWork(node, who, -part, day);
    left -= part;
    db.prepare(
      `DELETE FROM entries WHERE plan_id = @plan AND day = @day AND auto = 1 AND NOT EXISTS (
         SELECT 1 FROM contributions c JOIN nodes n ON n.id = c.node_id
         WHERE n.plan_id = @plan AND c.day = @day
         GROUP BY c.node_id HAVING SUM(c.amount) > 0)`
    ).run({ plan: node.plan_id, day });
  }
}

export const changeCount = db.transaction((nodeId, { amount, person, day }) => {
  const node = requireNode(nodeId);
  const delta = Math.floor(Number(amount));
  if (!Number.isFinite(delta) || delta === 0) throw new ApiError(400, 'Nieprawidłowa wartość');
  const who = String(person || '').trim();
  if (!who) throw new ApiError(400, 'Podaj swoje imię');
  // Dzień podaje klient, bo serwer (kontener) zwykle chodzi w UTC.
  const workDay = day === undefined ? now().slice(0, 10) : requireDay(day);

  if (delta > 0 && statusOf(node) === 'locked') {
    throw new ApiError(409, 'Zadanie jest zablokowane przez nieukończone zależności');
  }

  const next = Math.max(0, Math.min(node.target_count, node.done_count + delta));
  if (next === node.done_count) {
    return getPlan(node.plan_id);
  }
  const applied = next - node.done_count;
  const completedAt = next >= node.target_count ? node.completed_at || now() : null;
  db.prepare('UPDATE nodes SET done_count = ?, completed_at = ? WHERE id = ?').run(
    next,
    completedAt,
    nodeId
  );
  if (applied > 0) recordWork(node, who, applied, workDay);
  else revertWork(node, who, -applied);
  touchPlan(node.plan_id);
  return getPlan(node.plan_id);
});

export function setAssignment(nodeId, person, assigned) {
  const node = requireNode(nodeId);
  const who = String(person || '').trim();
  if (!who) throw new ApiError(400, 'Podaj swoje imię');
  if (assigned) {
    if (statusOf(node) === 'locked') {
      throw new ApiError(409, 'Nie można przypisać się do zablokowanego zadania');
    }
    db.prepare(
      'INSERT OR IGNORE INTO assignments (node_id, person, created_at) VALUES (?, ?, ?)'
    ).run(nodeId, who, now());
  } else {
    db.prepare('DELETE FROM assignments WHERE node_id = ? AND person = ?').run(nodeId, who);
  }
  touchPlan(node.plan_id);
  return getPlan(node.plan_id);
}

/* ---------- zależności ---------- */

function wouldCreateCycle(planId, sourceId, targetId) {
  if (sourceId === targetId) return true;
  const edges = selectEdges.all(planId);
  const adj = new Map();
  for (const e of edges) {
    if (!adj.has(e.source_id)) adj.set(e.source_id, []);
    adj.get(e.source_id).push(e.target_id);
  }
  // Czy z targetId da się już dojść do sourceId? Jeśli tak, nowa krawędź zamknie cykl.
  const stack = [targetId];
  const seen = new Set();
  while (stack.length) {
    const cur = stack.pop();
    if (cur === sourceId) return true;
    if (seen.has(cur)) continue;
    seen.add(cur);
    for (const next of adj.get(cur) || []) stack.push(next);
  }
  return false;
}

export function createEdge(planId, sourceId, targetId) {
  const source = requireNode(sourceId);
  const target = requireNode(targetId);
  if (source.plan_id !== planId || target.plan_id !== planId) {
    throw new ApiError(400, 'Zadania należą do innego projektu');
  }
  if (wouldCreateCycle(planId, sourceId, targetId)) {
    throw new ApiError(409, 'Taka zależność utworzyłaby cykl');
  }
  db.prepare(
    'INSERT OR IGNORE INTO edges (id, plan_id, source_id, target_id) VALUES (?, ?, ?, ?)'
  ).run(uid(), planId, sourceId, targetId);
  touchPlan(planId);
  return getPlan(planId);
}

export function deleteEdge(edgeId) {
  const edge = db.prepare('SELECT * FROM edges WHERE id = ?').get(edgeId);
  if (!edge) throw new ApiError(404, 'Nie znaleziono zależności');
  db.prepare('DELETE FROM edges WHERE id = ?').run(edgeId);
  touchPlan(edge.plan_id);
  return getPlan(edge.plan_id);
}

/* ---------- kalendarz ---------- */

function requireDay(value) {
  const day = String(value || '');
  const date = new Date(`${day}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(date.getTime()) ||
      date.toISOString().slice(0, 10) !== day) {
    throw new ApiError(400, 'Nieprawidłowa data');
  }
  return day;
}

const toEntry = ({ auto, ...row }) => ({ ...row, done: !!row.done });

function requireEntry(id) {
  const entry = db.prepare('SELECT * FROM entries WHERE id = ?').get(id);
  if (!entry) throw new ApiError(404, 'Nie znaleziono wpisu');
  return entry;
}

/** Wpisy z zakresu dni (i opcjonalnie jednego projektu) wraz z tym, co wtedy zrobiono. */
export function listEntries({ from, to, plan }) {
  const params = {
    from: from ? requireDay(from) : '0000-01-01',
    to: to ? requireDay(to) : '9999-12-31',
    plan: plan ? String(plan) : null,
  };
  const entries = db
    .prepare(
      `SELECT * FROM entries
       WHERE day BETWEEN @from AND @to AND (@plan IS NULL OR plan_id = @plan)
       ORDER BY day, created_at`
    )
    .all(params);
  const activity = db
    .prepare(
      `SELECT n.plan_id, c.day, c.node_id, n.title, n.target_count, SUM(c.amount) AS amount
       FROM contributions c JOIN nodes n ON n.id = c.node_id
       WHERE c.day BETWEEN @from AND @to AND (@plan IS NULL OR n.plan_id = @plan)
       GROUP BY c.node_id, c.day HAVING SUM(c.amount) > 0
       ORDER BY c.day, MIN(c.id)`
    )
    .all(params);
  return { entries: entries.map(toEntry), activity };
}

/** Jeden projekt ma najwyżej jeden wpis dziennie – powtórny zapis go aktualizuje. */
export const saveEntry = db.transaction((body) => {
  const planId = String(body.plan_id || '');
  if (!selectPlan.get(planId)) throw new ApiError(404, 'Nie znaleziono projektu');
  const day = requireDay(body.day);
  const find = db.prepare('SELECT * FROM entries WHERE plan_id = ? AND day = ?');
  const current = find.get(planId, day);
  const done = body.done !== undefined ? (body.done ? 1 : 0) : (current?.done ?? 0);
  const note = body.note !== undefined ? String(body.note).slice(0, 5000) : (current?.note ?? '');
  db.prepare(
    `INSERT INTO entries (id, plan_id, day, done, note, created_at) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT (plan_id, day) DO UPDATE SET done = excluded.done, note = excluded.note, auto = 0`
  ).run(uid(), planId, day, done, note, now());
  return toEntry(find.get(planId, day));
});

/**
 * Przeniesienie na inny dzień zabiera ze sobą zadania odhaczone tamtego dnia.
 * Gdy projekt ma już wpis w dniu docelowym, oba wpisy się łączą.
 */
export const moveEntry = db.transaction((id, body) => {
  const entry = requireEntry(id);
  const day = requireDay(body.day);
  if (day === entry.day) return toEntry(entry);
  const target = db
    .prepare('SELECT * FROM entries WHERE plan_id = ? AND day = ?')
    .get(entry.plan_id, day);
  const wasDone = body.done !== undefined ? !!body.done : !!entry.done;

  db.prepare(
    `UPDATE contributions SET day = ? WHERE day = ?
     AND node_id IN (SELECT id FROM nodes WHERE plan_id = ?)`
  ).run(day, entry.day, entry.plan_id);
  db.prepare('DELETE FROM entries WHERE id = ?').run(id);
  return saveEntry({
    plan_id: entry.plan_id,
    day,
    done: wasDone || !!target?.done,
    note: [target?.note, entry.note].filter(Boolean).join('\n'),
  });
});

export function deleteEntry(id) {
  requireEntry(id);
  db.prepare('DELETE FROM entries WHERE id = ?').run(id);
}

/* ---------- osoby ---------- */

export function listPeople() {
  const rows = db
    .prepare(
      `SELECT person FROM assignments
       UNION SELECT person FROM contributions`
    )
    .all();
  return rows.map((r) => r.person).sort((a, b) => a.localeCompare(b, 'pl'));
}
