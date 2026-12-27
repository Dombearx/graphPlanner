import { useState } from 'react';
import { NavLink } from 'react-router-dom';
import { useToday } from '../lib/hooks.js';
import { startDrag } from '../lib/drag.js';
import { formatRelative, remainingLabel } from '../lib/days.js';
import { Avatar, Icon } from './ui.jsx';
import { TagFilter } from './Tags.jsx';

function PlanRow({ plan, today, onNavigate, onDropOnDay }) {
  const pct = plan.summary.percent;
  return (
    <NavLink
      to={`/plan/${plan.id}`}
      className={({ isActive }) => `plan-item project ${isActive ? 'active' : ''}`}
      style={{ '--c': plan.color }}
      title="Przeciągnij na dzień w kalendarzu albo kliknij, aby otworzyć"
      onClick={onNavigate}
      draggable={false}
      onPointerDown={(e) =>
        startDrag(e, { name: plan.name, color: plan.color, done: false }, (day) => onDropOnDay(plan.id, day))
      }
    >
      <span className="plan-item-title">
        <span className="dot" />
        <span className="name">{plan.name}</span>
        {plan.summary.nodeCount > 0 && <span className="pct">{pct}%</span>}
      </span>
      {plan.summary.nodeCount > 0 && (
        <span className="mini-bar">
          <span style={{ width: `${pct}%` }} />
        </span>
      )}
      <span className="plan-item-meta">
        <span>{remainingLabel(plan.summary)}</span>
        {plan.last_day && <span>{formatRelative(plan.last_day, today)}</span>}
      </span>
    </NavLink>
  );
}

export default function Sidebar({ plans, tagFilter, me, open, onClose, onEditName, theme, onToggleTheme, onDropOnDay, onNewProject }) {
  const today = useToday();
  const [showArchive, setShowArchive] = useState(false);
  const shown = plans.filter(tagFilter.matches);
  const active = shown.filter((p) => !p.archived);
  const archived = shown.filter((p) => p.archived);

  return (
    <aside className={`sidebar ${open ? 'open' : ''}`}>
      <div className="sidebar-head">
        <div className="brand">
          <span className="brand-mark">
            <Icon name="graph" size={17} />
          </span>
          GraphPlanner
        </div>
        <span className="spacer" />
        <button className="btn ghost icon" onClick={onToggleTheme} title="Zmień motyw">
          <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={16} />
        </button>
      </div>

      <div className="sidebar-scroll">
        <NavLink to="/" end className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`} onClick={onClose}>
          <Icon name="calendar" size={16} /> Kalendarz
        </NavLink>
        <NavLink to="/plany" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`} onClick={onClose}>
          <Icon name="layout" size={16} /> Wszystkie projekty
        </NavLink>

        <div className="projects-head">
          <h2>Projekty</h2>
          <button className="btn ghost icon small" onClick={onNewProject} title="Nowy projekt" aria-label="Nowy projekt">
            <Icon name="plus" size={16} />
          </button>
        </div>
        <TagFilter filter={tagFilter} />
        {active.length === 0 && (
          <p className="empty-note">
            {tagFilter.active.length > 0
              ? 'Żaden aktywny projekt nie ma wybranych tagów.'
              : 'Nie ma jeszcze żadnych projektów.'}
          </p>
        )}
        {active.map((plan) => (
          <PlanRow key={plan.id} plan={plan} today={today} onNavigate={onClose} onDropOnDay={onDropOnDay} />
        ))}

        {archived.length > 0 && (
          <>
            <button className="section-label section-toggle" onClick={() => setShowArchive((v) => !v)}>
              <Icon name={showArchive ? 'chevronDown' : 'chevronRight'} size={12} />
              Archiwum <span className="count">{archived.length}</span>
            </button>
            {showArchive &&
              archived.map((plan) => (
                <PlanRow key={plan.id} plan={plan} today={today} onNavigate={onClose} onDropOnDay={onDropOnDay} />
              ))}
          </>
        )}
      </div>

      <div className="sidebar-foot">
        <button className="me-chip" onClick={onEditName} title="Zmień imię">
          <Avatar name={me} mine />
          <span style={{ minWidth: 0 }}>
            <span className="me-chip-name" style={{ display: 'block' }}>{me}</span>
            <span className="me-chip-sub">Zmień imię</span>
          </span>
          <span className="spacer" />
          <Icon name="edit" size={13} />
        </button>
      </div>
    </aside>
  );
}
