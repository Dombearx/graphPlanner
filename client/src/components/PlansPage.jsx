import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useToday } from '../lib/hooks.js';
import { formatRelative, plural, remainingLabel } from '../lib/days.js';
import { Icon, Modal, ProgressRing } from './ui.jsx';
import { TagFilter, TagList } from './Tags.jsx';

function PlanCard({ plan, onOpen, onEdit, onDuplicate, onArchive, onDelete }) {
  const s = plan.summary;
  const today = useToday();
  return (
    <article className={`plan-card ${plan.archived ? 'archived' : ''}`} style={{ '--c': plan.color }}>
      <div className="plan-card-top">
        <div style={{ minWidth: 0, flex: 1 }}>
          <h3 className="plan-card-title">{plan.name}</h3>
          {plan.description && <p className="plan-card-desc">{plan.description}</p>}
        </div>
        <ProgressRing percent={s.percent} size={62} stroke={7} />
      </div>

      <TagList tags={plan.tags} />

      <div className="plan-card-stats">
        <span>{remainingLabel(s)}</span>
        <span>{plural(plan.days_worked, 'dzień pracy', 'dni pracy', 'dni pracy')}</span>
        {plan.last_day && <span>ostatnio {formatRelative(plan.last_day, today)}</span>}
      </div>

      {plan.next[0] && <p className="plan-card-next">Dalej: {plan.next[0].title}</p>}

      <div className="plan-card-actions">
        <button className="btn small primary" onClick={() => onOpen(plan)}>
          Otwórz
        </button>
        <button className="btn small" onClick={() => onEdit(plan)} title="Zmień nazwę, kolor, tagi i opis">
          <Icon name="edit" size={13} /> Edytuj
        </button>
        <span className="spacer" />
        <button className="btn small icon ghost" onClick={() => onDuplicate(plan)} aria-label="Kopiuj" title="Utwórz kopię z wyzerowanymi licznikami">
          <Icon name="copy" size={14} />
        </button>
        <button
          className="btn small icon ghost"
          aria-label={plan.archived ? 'Przywróć' : 'Do archiwum'}
          onClick={() => onArchive(plan, !plan.archived)}
          title={plan.archived ? 'Przywróć do aktywnych' : 'Przenieś do archiwum'}
        >
          <Icon name={plan.archived ? 'restore' : 'archive'} size={14} />
        </button>
        <button className="btn small danger icon" onClick={() => onDelete(plan)} aria-label="Usuń projekt" title="Usuń projekt">
          <Icon name="trash" size={13} />
        </button>
      </div>
    </article>
  );
}

export default function PlansPage({ plans, tagFilter, onNew, onEdit, onError }) {
  const navigate = useNavigate();
  const [deleting, setDeleting] = useState(null);

  const shown = plans.filter(tagFilter.matches);
  const active = shown.filter((p) => !p.archived);
  const archived = shown.filter((p) => p.archived);

  const run = async (fn) => {
    try {
      await fn();
    } catch (err) {
      onError(err.message);
    }
  };

  const grid = (list) => (
    <div className="plan-grid">
      {list.map((plan) => (
        <PlanCard
          key={plan.id}
          plan={plan}
          onOpen={(p) => navigate(`/plan/${p.id}`)}
          onEdit={onEdit}
          onDuplicate={(p) => run(() => api.duplicatePlan(p.id))}
          onArchive={(p, next) => run(() => api.updatePlan(p.id, { archived: next }))}
          onDelete={setDeleting}
        />
      ))}
    </div>
  );

  return (
    <div className="plans-page">
      <header className="plans-head">
        <h2>Aktywne ({active.length})</h2>
        <button className="btn primary" onClick={onNew}>
          <Icon name="plus" size={15} /> Nowy projekt
        </button>
      </header>
      <TagFilter filter={tagFilter} className="page" />
      {active.length === 0 && (
        <p className="empty-note">
          {tagFilter.active.length > 0
            ? 'Żaden aktywny projekt nie ma wybranych tagów.'
            : 'Nie ma aktywnych projektów.'}
        </p>
      )}
      {grid(active)}

      {archived.length > 0 && (
        <>
          <header className="plans-head" style={{ marginTop: 32 }}>
            <h2>Archiwum ({archived.length})</h2>
          </header>
          {grid(archived)}
        </>
      )}

      {deleting && (
        <Modal
          title="Usunąć projekt?"
          onClose={() => setDeleting(null)}
          footer={
            <>
              <button className="btn" onClick={() => setDeleting(null)}>
                Anuluj
              </button>
              <button
                className="btn primary"
                style={{ background: 'var(--danger)', borderColor: 'var(--danger)', color: '#fff' }}
                onClick={async () => {
                  await run(() => api.deletePlan(deleting.id));
                  setDeleting(null);
                }}
              >
                Usuń bezpowrotnie
              </button>
            </>
          }
        >
          <p style={{ margin: 0 }}>
            Projekt <b>{deleting.name}</b> zniknie razem z zadaniami, notatkami i wpisami
            w kalendarzu. Tego nie da się cofnąć. Jeśli chcesz go tylko schować, użyj archiwum.
          </p>
        </Modal>
      )}
    </div>
  );
}
