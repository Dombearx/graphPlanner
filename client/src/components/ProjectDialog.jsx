import { useState } from 'react';
import { PROJECT_COLORS } from '../../../shared/colors.js';
import { api } from '../lib/api.js';
import { Modal } from './ui.jsx';
import { TagInput } from './Tags.jsx';

/** Tworzenie i edycja projektu. Przy tworzeniu można od razu wkleić listę zadań. */
export default function ProjectDialog({ plan, initialTags = [], knownTags, onClose, onError }) {
  const [form, setForm] = useState({
    name: plan?.name ?? '',
    description: plan?.description ?? '',
    color: plan?.color ?? null,
    tags: plan?.tags ?? initialTags,
  });
  const [tasks, setTasks] = useState('');
  const [sequential, setSequential] = useState(true);
  const [saving, setSaving] = useState(false);
  const valid = form.name.trim() !== '' && !saving;

  const submit = async (e) => {
    e?.preventDefault();
    if (!valid) return;
    setSaving(true);
    try {
      if (plan) await api.updatePlan(plan.id, form);
      else await api.createPlan({ ...form, tasks: tasks.split('\n'), sequential });
      onClose();
    } catch (err) {
      onError(err.message);
      setSaving(false);
    }
  };

  return (
    <Modal
      title={plan ? 'Edycja projektu' : 'Nowy projekt'}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            Anuluj
          </button>
          <button className="btn primary" disabled={!valid} onClick={submit}>
            {plan ? 'Zapisz' : 'Dodaj projekt'}
          </button>
        </>
      }
    >
      <form onSubmit={submit}>
        <div className="field">
          <label htmlFor="pf-name">Nazwa</label>
          <input
            id="pf-name"
            className="input"
            autoFocus
            value={form.name}
            placeholder="np. Strona portfolio"
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
        </div>
        <div className="field">
          <span className="field-label">Kolor</span>
          <div className="swatches">
            {!plan && (
              <button
                type="button"
                className={`swatch auto ${form.color === null ? 'on' : ''}`}
                onClick={() => setForm({ ...form, color: null })}
              >
                Dobierz
              </button>
            )}
            {PROJECT_COLORS.map((c, i) => (
              <button
                type="button"
                key={c}
                className={`swatch ${form.color === c ? 'on' : ''}`}
                style={{ '--c': c }}
                aria-label={`Kolor ${i + 1}`}
                aria-pressed={form.color === c}
                onClick={() => setForm({ ...form, color: c })}
              />
            ))}
          </div>
        </div>
        <div className="field">
          <label htmlFor="pf-tags">Tagi (opcjonalnie)</label>
          <TagInput
            id="pf-tags"
            tags={form.tags}
            suggestions={knownTags}
            onChange={(tags) => setForm((f) => ({ ...f, tags }))}
          />
        </div>
        <div className="field">
          <label htmlFor="pf-desc">Opis (opcjonalnie)</label>
          <textarea
            id="pf-desc"
            className="textarea"
            rows={2}
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
          />
        </div>
        {!plan && (
          <div className="field" style={{ marginBottom: 0 }}>
            <label htmlFor="pf-tasks">Co jest do zrobienia? (opcjonalnie)</label>
            <textarea
              id="pf-tasks"
              className="textarea"
              rows={5}
              value={tasks}
              placeholder={'Jedno zadanie w linii, np.\nSzkic układu\nWersja na telefon\nPublikacja'}
              onChange={(e) => setTasks(e.target.value)}
            />
            <label className="check-line">
              <input
                type="checkbox"
                checked={sequential}
                onChange={(e) => setSequential(e.target.checked)}
              />
              Po kolei: każde zadanie czeka na poprzednie
            </label>
          </div>
        )}
      </form>
    </Modal>
  );
}
