import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useEntries, useMediaQuery, useToday } from '../lib/hooks.js';
import { startDrag, useDrag } from '../lib/drag.js';
import { WEEKDAYS, addDays, addMonths, formatFull, formatMonth, monthDays, plural } from '../lib/days.js';
import DayPanel from './DayPanel.jsx';
import { Icon } from './ui.jsx';
import { TagFilter } from './Tags.jsx';

const CHIP_HEIGHT = 27;
const CELL_CHROME = 40;

function Chip({ entry, plan, onToggle, onMove }) {
  return (
    <div
      className={`chip ${entry.done ? 'done' : 'planned'}`}
      style={{ '--c': plan.color }}
      title={`${plan.name}${entry.done ? '' : ' (zaplanowane)'}${entry.note ? `\n${entry.note}` : ''}`}
      onPointerDown={(e) =>
        startDrag(e, { name: plan.name, color: plan.color, done: entry.done, fromDay: entry.day }, (day) =>
          onMove(entry, day)
        )
      }
    >
      <button
        className="tick"
        tabIndex={-1}
        aria-label={entry.done ? `${plan.name}: oznacz jako plan` : `${plan.name}: oznacz jako zrobione`}
        onClick={(e) => {
          e.stopPropagation();
          onToggle(entry);
        }}
      >
        {entry.done && <Icon name="check" size={10} strokeWidth={3.5} />}
      </button>
      <span className="chip-name">{plan.name}</span>
    </div>
  );
}

export default function CalendarPage({ plans: allPlans, tagFilter, loading, me, entryActions, onOpenMenu, onNewProject, onError }) {
  const today = useToday();
  const [params, setParams] = useSearchParams();
  const requested = params.get('d');
  const selected = /^\d{4}-\d{2}-\d{2}$/.test(requested || '') ? requested : today;
  const [month, setMonth] = useState(selected.slice(0, 7));
  const compact = useMediaQuery('(max-width: 900px)');
  const { item: dragged, day: overDay } = useDrag();

  const days = useMemo(() => monthDays(month), [month]);
  // Zaznaczony dzień może leżeć poza oglądanym miesiącem, a panel ma go nadal pokazywać.
  const from = selected < days[0] ? selected : days[0];
  const to = selected > days.at(-1) ? selected : days.at(-1);
  const { entries, activity } = useEntries({ from, to });

  const plans = useMemo(() => allPlans.filter(tagFilter.matches), [allPlans, tagFilter]);
  const planById = useMemo(() => new Map(plans.map((p) => [p.id, p])), [plans]);
  const byDay = useMemo(() => {
    const map = new Map();
    for (const e of entries) {
      if (!planById.has(e.plan_id)) continue;
      if (!map.has(e.day)) map.set(e.day, []);
      map.get(e.day).push(e);
    }
    return map;
  }, [entries, planById]);

  const gridRef = useRef(null);
  const [fits, setFits] = useState(3);
  useEffect(() => {
    const el = gridRef.current;
    const observer = new ResizeObserver(() => {
      const row = el.clientHeight / (days.length / 7);
      setFits(Math.max(1, Math.floor((row - CELL_CHROME) / CHIP_HEIGHT)));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [days.length]);

  const select = (day) => setParams({ d: day }, { replace: true });
  const goToday = () => {
    select(today);
    setMonth(today.slice(0, 7));
  };

  const onGridKey = (e) => {
    if (e.target.dataset.day === undefined) return;
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      select(e.target.dataset.day);
    } else if (step) {
      e.preventDefault();
      const next = addDays(selected, step);
      select(next);
      if (!days.includes(next)) setMonth(next.slice(0, 7));
      requestAnimationFrame(() => gridRef.current?.querySelector(`[data-day="${next}"]`)?.focus());
    }
  };

  const worked = entries.filter((e) => e.done && e.day.startsWith(month) && planById.has(e.plan_id));
  const workedDays = new Set(worked.map((e) => e.day)).size;
  const workedPlans = new Set(worked.map((e) => e.plan_id)).size;

  return (
    <>
      <header className="topbar calendar-bar">
        <button className="btn ghost icon hide-desktop" onClick={onOpenMenu} aria-label="Menu">
          <Icon name="menu" size={18} />
        </button>
        <h1 className="month-title">
          {formatMonth(month)} <span>{month.slice(0, 4)}</span>
        </h1>
        <div className="month-nav">
          <button className="btn ghost icon" onClick={() => setMonth(addMonths(month, -1))} aria-label="Poprzedni miesiąc">
            <Icon name="chevronLeft" size={18} />
          </button>
          <button className="btn small" onClick={goToday}>
            Dziś
          </button>
          <button className="btn ghost icon" onClick={() => setMonth(addMonths(month, 1))} aria-label="Następny miesiąc">
            <Icon name="chevronRight" size={18} />
          </button>
        </div>
        <span className="spacer" />
        {workedDays > 0 && !compact && (
          <span className="month-summary">
            {plural(workedDays, 'dzień pracy', 'dni pracy', 'dni pracy')},{' '}
            {plural(workedPlans, 'projekt', 'projekty', 'projektów')}
          </span>
        )}
      </header>
      <TagFilter filter={tagFilter} className="bar only-phone" />

      <div className="content calendar-layout">
        <section className="calendar" aria-label="Kalendarz">
          <div className="weekdays">
            {WEEKDAYS.map((d) => (
              <span key={d}>{d}</span>
            ))}
          </div>
          <div
            className={`month-grid ${dragged ? 'receiving' : ''}`}
            ref={gridRef}
            style={{ gridTemplateRows: `repeat(${days.length / 7}, minmax(0, 1fr))` }}
            onKeyDown={onGridKey}
          >
            {days.map((day) => {
              const list = byDay.get(day) || [];
              const shown = list.length > fits ? list.slice(0, Math.max(0, fits - 1)) : list;
              const hidden = list.length - shown.length;
              const classes = [
                'day',
                day.startsWith(month) ? '' : 'outside',
                day === today ? 'today' : '',
                day === selected ? 'selected' : '',
                day === overDay ? 'over' : '',
              ];
              return (
                <div
                  key={day}
                  data-day={day}
                  className={classes.join(' ')}
                  role="button"
                  tabIndex={day === selected || (!days.includes(selected) && day === days[0]) ? 0 : -1}
                  aria-pressed={day === selected}
                  aria-label={`${formatFull(day)}, ${plural(list.length, 'projekt', 'projekty', 'projektów')}`}
                  onClick={() => select(day)}
                >
                  <span className="day-number">{Number(day.slice(8))}</span>
                  {compact ? (
                    <span className="day-dots">
                      {list.slice(0, 4).map((e) => (
                        <i
                          key={e.id}
                          className={e.done ? 'done' : ''}
                          style={{ '--c': planById.get(e.plan_id).color }}
                        />
                      ))}
                    </span>
                  ) : (
                    <>
                      {shown.map((e) => (
                        <Chip
                          key={e.id}
                          entry={e}
                          plan={planById.get(e.plan_id)}
                          onToggle={entryActions.toggle}
                          onMove={entryActions.move}
                        />
                      ))}
                      {hidden > 0 && <span className="day-more">+{hidden} więcej</span>}
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        <DayPanel
          key={selected}
          day={selected}
          today={today}
          entries={byDay.get(selected) || []}
          activity={activity.filter((a) => a.day === selected)}
          plans={plans}
          hasProjects={allPlans.some((p) => !p.archived)}
          hiddenByFilter={
            tagFilter.active.length > 0
              ? entries.filter((e) => e.day === selected && !planById.has(e.plan_id)).length
              : 0
          }
          planById={planById}
          loading={loading}
          me={me}
          entryActions={entryActions}
          onNewProject={onNewProject}
          onError={onError}
        />
      </div>
    </>
  );
}
