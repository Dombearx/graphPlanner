import { emit } from './live.js';
import { todayKey } from './days.js';

const base = import.meta.env.BASE_URL.replace(/\/$/, '');

async function request(method, url, body) {
  const res = await fetch(`${base}${url}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Błąd ${res.status}`);
  return data;
}

/** Po udanym zapisie odświeża też własne widoki, bez czekania na SSE. */
async function mutate(type, ...args) {
  const data = await request(...args);
  emit({ type });
  return data;
}

export const api = {
  listPlans: () => request('GET', '/api/plans'),
  getPlan: (id) => request('GET', `/api/plans/${id}`),
  createPlan: (body) => mutate('plans', 'POST', '/api/plans', body),
  updatePlan: (id, body) => mutate('plans', 'PATCH', `/api/plans/${id}`, body),
  deletePlan: (id) => mutate('plans', 'DELETE', `/api/plans/${id}`),
  duplicatePlan: (id, name) => mutate('plans', 'POST', `/api/plans/${id}/duplicate`, { name }),

  createNode: (planId, body) => request('POST', `/api/plans/${planId}/nodes`, body),
  updateNode: (id, body) => request('PATCH', `/api/nodes/${id}`, body),
  deleteNode: (id) => request('DELETE', `/api/nodes/${id}`),
  savePositions: (planId, positions) =>
    request('POST', `/api/plans/${planId}/positions`, { positions }),

  changeCount: (id, amount, person, day = todayKey()) =>
    mutate('plans', 'POST', `/api/nodes/${id}/count`, { amount, person, day }),
  setAssignment: (id, person, assigned) =>
    request('POST', `/api/nodes/${id}/assign`, { person, assigned }),

  createEdge: (planId, source, target) =>
    request('POST', `/api/plans/${planId}/edges`, { source, target }),
  deleteEdge: (id) => request('DELETE', `/api/edges/${id}`),

  listEntries: (query) => request('GET', `/api/entries?${new URLSearchParams(query)}`),
  saveEntry: (body) => mutate('entries', 'PUT', '/api/entries', body),
  moveEntry: (id, body) => mutate('entries', 'POST', `/api/entries/${id}/move`, body),
  deleteEntry: (id) => mutate('entries', 'DELETE', `/api/entries/${id}`),

  listPeople: () => request('GET', '/api/people'),
};
