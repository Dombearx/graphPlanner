import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api.js';
import { formatDay, formatRelative, formatWeekday, plural, remainingLabel } from '../lib/days.js';
import { Icon } from './ui.jsx';

export function NoteField({ entry, onSave }) {
  const [value, setValue] = useState(entry.note);
  const ref = useRef(null);
  const focused = useRef(false);

  // Zmiana z innego urządzenia nie może nadpisać tego, co właśnie jest pisane.
  useEffect(() => {
    if (!focused.current) setValue(entry.note);
  }, [entry.note]);
  useEffect(() => {
    ref.current.style.height = 'auto';
    ref.current.style.height = `${ref.current.scrollHeight}px`;
  }, [value]);

  // Zapis także po odmontowaniu, np. gdy w trakcie pisania wybrano inny dzień.
  const latest = useRef(null);
  latest.current = () => {
    if (value !== entry.note) onSave(entry, value);
  };
  useEffect(() => () => focused.current && latest.current(), []);

  return (
    <textarea
      ref={ref}
      className="note"
      rows={1}
      value={value}
      placeholder={entry.done ? 'Co udało się zrobić?' : 'Co jest w planie?'}
      aria-label="Notatka"
      onFocus={() => (focused.current = true)}
      onChange={(e) => setValue(e.target.value)}
      onBlur={() => {
        focused.current = false;
        latest.current();
      }}
    />
  );
}

const amountLabel = (amount, target) => (target > 1 ? ` (${amount} z ${target})` : '');

function EntryCard({ entry, plan, activity, canTick, onTask, actions }) {
  return (
    <article className={`entry ${entry.done ? 'done' : ''}`} style={{ '--c': plan.color }}>
      <header className="entry-head">
        <button
          className="tick big"
          aria-pressed={entry.done}
          aria-label={entry.done ? 'Oznacz jako plan' : 'Oznacz jako zrobione'}
          title={entry.done ? 'Zrobione' : 'Zaplanowane, kliknij po zrobieniu'}
          onClick={() => actions.toggle(entry)}
        >
          {entry.done && <Icon name="check" size={13} strokeWidth={3.2} />}
        </button>
        <Link to={`/plan/${plan.id}`} className="entry-name" title="Otwórz projekt">
          {plan.name}
        </Link>
        <button className="btn ghost icon small" aria-label="Usuń z tego dnia" title="Usuń z tego dnia" onClick={() => actions.remove(entry)}>
          <Icon name="close" size={14} />
        </button>
      </header>

      <NoteField entry={entry} onSave={actions.note} />

      {(activity.length > 0 || plan.next.length > 0) && (
        <ul className="entry-tasks">
          {activity.map((a) => (
            <li key={`done-${a.node_id}`}>
              <button className="task-line done" title="Cofnij" onClick={() => onTask(a.node_id, -a.amount)}>
                <span className="box"><Icon name="check" size={10} strokeWidth={3.5} /></span>
                <span>{a.title}{amountLabel(a.amount, a.target_count)}</span>
              </button>
            </li>
          ))}
          {plan.next.map((t) => (
            <li key={t.id}>
              <button
                className="task-line"
                disabled={!canTick}
                title={canTick ? 'Odhacz' : 'Zadania można odhaczać najpóźniej z dzisiejszą datą'}
                onClick={() => onTask(t.id, 1)}
              >
                <span className="box" />
                <span>{t.title}{amountLabel(t.done_count, t.target_count)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}

/** Jeden dzień: co było (lub będzie) robione oraz z czego można jeszcze wybrać. */
export default function DayPanel({
  day, today, entries, activity, plans, hasProjects, hiddenByFilter, planById, loading, me, entryActions, onNewProject, onError,
}) {
  const used = new Set(entries.map((e) => e.plan_id));
  const choices = plans.filter((p) => !p.archived && !used.has(p.id));

  const changeTask = async (nodeId, amount) => {
    try {
      await api.changeCount(nodeId, amount, me, day);
    } catch (err) {
      onError(err.message);
    }
  };

  const question = day < today ? 'Nad czym jeszcze była praca?' : day === today ? 'Co dziś robisz?' : 'Co zaplanować?';

  return (
    <aside className="day-panel" aria-label="Wybrany dzień">
      <header className="day-head">
        <p>{day === today ? `Dziś, ${formatWeekday(day)}` : formatWeekday(day)}</p>
        <h2>{formatDay(day)}</h2>
      </header>

      {entries.map((entry) => (
        <EntryCard
          key={entry.id}
          entry={entry}
          plan={planById.get(entry.plan_id)}
          activity={activity.filter((a) => a.plan_id === entry.plan_id)}
          canTick={day <= today}
          onTask={changeTask}
          actions={entryActions}
        />
      ))}

      {hiddenByFilter > 0 && (
        <p className="empty-note">
          Filtr tagów ukrywa {plural(hiddenByFilter, 'projekt', 'projekty', 'projektów')} z tego dnia.
        </p>
      )}

      {!loading && !hasProjects && (
        <div className="day-empty">
          <p>Zacznij od spisania swoich projektów. Potem przeciągniesz je na dni w kalendarzu.</p>
          <button className="btn primary" onClick={onNewProject}>
            <Icon name="plus" size={15} /> Dodaj projekt
          </button>
        </div>
      )}

      {choices.length > 0 && (
        <section className="choices">
          <h3>{question}</h3>
          {choices.map((p) => (
            <button key={p.id} className="choice" style={{ '--c': p.color }} onClick={() => entryActions.add(p.id, day)}>
              <span className="dot" />
              <span className="choice-text">
                <b>{p.name}</b>
                <small>
                  {p.next[0] ? `Dalej: ${p.next[0].title}` : remainingLabel(p.summary)}
                </small>
              </span>
              <span className="choice-side">
                {p.last_day ? formatRelative(p.last_day, today) : 'nietknięty'}
              </span>
              <Icon name="plus" size={15} />
            </button>
          ))}
        </section>
      )}
    </aside>
  );
}
