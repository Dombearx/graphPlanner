import { Link } from 'react-router-dom';
import { useEntries, useToday } from '../lib/hooks.js';
import { formatDay, formatRelative, formatWeekday } from '../lib/days.js';
import { NoteField } from './DayPanel.jsx';
import { Icon } from './ui.jsx';

/** Historia projektu dzień po dniu: notatki i odhaczone zadania. */
export default function Journal({ plan, tagFilter, entryActions }) {
  const today = useToday();
  const { entries, activity: allActivity, loading } = useEntries({ plan: plan.id });
  const filtering = tagFilter.active.length > 0;
  const shownTasks = new Set(plan.nodes.filter(tagFilter.matches).map((n) => n.id));
  const activity = allActivity.filter((a) => shownTasks.has(a.node_id));

  const entryByDay = new Map(entries.map((e) => [e.day, e]));
  // Tagi mają zadania, nie dni – przy filtrze zostają dni, w których któreś z nich zrobiono.
  const days = [...new Set([...(filtering ? [] : entries), ...activity].map((x) => x.day))].sort().reverse();

  if (loading) return null;
  return (
    <div className="journal" style={{ '--c': plan.color }}>
      {!entryByDay.has(today) && (
        <button className="btn" onClick={() => entryActions.save({ plan_id: plan.id, day: today, done: true })}>
          <Icon name="plus" size={15} /> Dziś nad tym pracuję
        </button>
      )}
      {days.length === 0 && (
        <p className="empty-note">
          {filtering
            ? 'Nie zrobiono jeszcze żadnego zadania z wybranymi tagami.'
            : 'Tu pojawi się historia pracy: dni z kalendarza, notatki i odhaczone zadania.'}
        </p>
      )}
      <ol>
        {days.map((day) => {
          const entry = entryByDay.get(day);
          return (
            <li key={day} className={!entry || entry.done ? 'done' : ''}>
              <h3>
                <Link to={`/?d=${day}`}>{formatDay(day)}</Link>
                <span>
                  {formatWeekday(day)}, {formatRelative(day, today)}
                  {entry && !entry.done ? ', w planie' : ''}
                </span>
              </h3>
              {entry && <NoteField entry={entry} onSave={entryActions.note} />}
              {activity
                .filter((a) => a.day === day)
                .map((a) => (
                  <p className="journal-task" key={a.node_id}>
                    <Icon name="check" size={13} strokeWidth={3} />
                    {a.title}
                    {a.target_count > 1 && ` (${a.amount} z ${a.target_count})`}
                  </p>
                ))}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
