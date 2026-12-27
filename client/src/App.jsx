import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import Sidebar from './components/Sidebar.jsx';
import NameGate from './components/NameGate.jsx';
import PlansPage from './components/PlansPage.jsx';
import PlanView from './components/PlanView.jsx';
import CalendarPage from './components/CalendarPage.jsx';
import ProjectDialog from './components/ProjectDialog.jsx';
import { Icon, Modal } from './components/ui.jsx';
import { useIdentity } from './lib/identity.js';
import { usePlans, useConnection, useLocalSetting } from './lib/hooks.js';
import { api } from './lib/api.js';
import { formatDay, todayKey } from './lib/days.js';
import { ghostRef, useDrag } from './lib/drag.js';
import { useTagFilter } from './lib/tags.js';

/** Telewizor startuje od razu z grafem – kalendarz nie ma obsługi pilotem. */
function TvHome({ plans, loading }) {
  if (loading) return <div className="plans-page"><p className="empty-note">Wczytywanie…</p></div>;
  const first = plans.find((p) => !p.archived) || plans[0];
  return <Navigate to={first ? `/plan/${first.id}` : '/plany'} replace />;
}

function DragGhost() {
  const { item, day } = useDrag();
  if (!item) return null;
  return (
    <div ref={ghostRef} className={`chip ghost ${day ? 'ready' : ''}`} style={{ '--c': item.color }}>
      <span className="tick" />
      <span className="chip-name">{item.name}</span>
    </div>
  );
}

export default function App() {
  const { person, setPerson } = useIdentity();
  const { plans, loading } = usePlans();
  const connected = useConnection();
  const location = useLocation();
  const navigate = useNavigate();

  const [theme, setTheme] = useLocalSetting('graphplanner.theme', 'dark');
  const [drawer, setDrawer] = useState(false);
  const [tv, setTv] = useState(() => new URLSearchParams(window.location.search).get('tv') === '1');
  const [nameDialog, setNameDialog] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const [toast, setToast] = useState(null); // { message, error?, undo? }
  const [projectDialog, setProjectDialog] = useState(null); // { plan?, tags? }
  const tagFilter = useTagFilter(plans, useLocalSetting('graphplanner.projectTags', []));
  // Nowy projekt dostaje wybrane tagi, żeby nie zniknął od razu za filtrem.
  const newProject = () => setProjectDialog({ tags: tagFilter.active });

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => setDrawer(false), [location.pathname]);

  const toastTimer = useRef(null);
  const showToast = useCallback((next) => {
    clearTimeout(toastTimer.current);
    setToast(next);
    toastTimer.current = setTimeout(() => setToast(null), 6000);
  }, []);
  const showError = useCallback((message) => showToast({ message, error: true }), [showToast]);

  const entryActions = useMemo(() => {
    const attempt = async (fn) => {
      try {
        return await fn();
      } catch (err) {
        showError(err.message);
        return null;
      }
    };
    const save = (body) => attempt(() => api.saveEntry(body));
    const show = (day) => navigate(`/?d=${day}`, { replace: true });
    return {
      save,
      /** Dzień miniony to praca wykonana, dzisiejszy i przyszły – plan do odhaczenia. */
      add: async (planId, day) => {
        const past = day < todayKey();
        if (await save({ plan_id: planId, day, ...(past && { done: true }) })) show(day);
      },
      toggle: (entry) => save({ plan_id: entry.plan_id, day: entry.day, done: !entry.done }),
      note: (entry, note) => save({ plan_id: entry.plan_id, day: entry.day, note }),
      move: async (entry, day) => {
        const done = entry.done && day <= todayKey();
        if (await attempt(() => api.moveEntry(entry.id, { day, done }))) show(day);
      },
      remove: (entry) =>
        attempt(async () => {
          await api.deleteEntry(entry.id);
          const { plan_id, day, done, note } = entry;
          showToast({
            message: `Usunięto wpis z dnia ${formatDay(day)}`,
            undo: () => save({ plan_id, day, done, note }),
          });
        }),
    };
  }, [navigate, showError, showToast]);

  if (!person) return <NameGate onSubmit={setPerson} />;

  const openNameDialog = () => {
    setNameDraft(person);
    setNameDialog(true);
  };

  return (
    <div className={`app ${tv ? 'tv' : ''}`}>
      {!tv && (
        <>
          <Sidebar
            plans={plans}
            me={person}
            open={drawer}
            onClose={() => setDrawer(false)}
            onEditName={openNameDialog}
            onDropOnDay={entryActions.add}
            onNewProject={newProject}
            tagFilter={tagFilter}
            theme={theme}
            onToggleTheme={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          />
          {drawer && <div className="drawer-backdrop" onClick={() => setDrawer(false)} />}
        </>
      )}

      <main className="main">
        {!connected && (
          <div className="banner err" style={{ top: 8 }}>
            <span className="offline-dot" /> Brak połączenia z serwerem – zmiany innych osób mogą nie
            być widoczne.
          </div>
        )}

        <Routes>
          <Route
            path="/"
            element={
              tv ? (
                <TvHome plans={plans} loading={loading} />
              ) : (
                <CalendarPage
                  plans={plans}
                  loading={loading}
                  me={person}
                  entryActions={entryActions}
                  onOpenMenu={() => setDrawer(true)}
                  onNewProject={newProject}
                  tagFilter={tagFilter}
                  onError={showError}
                />
              )
            }
          />
          <Route
            path="/plany"
            element={
              <>
                <header className="topbar">
                  <button className="btn ghost icon hide-desktop" onClick={() => setDrawer(true)} aria-label="Menu">
                    <Icon name="menu" size={18} />
                  </button>
                  <div className="topbar-title" style={{ flex: 1 }}>
                    <h1>Wszystkie projekty</h1>
                  </div>
                </header>
                <div className="content" style={{ display: 'block', overflowY: 'auto' }}>
                  <PlansPage
                    plans={plans}
                    tagFilter={tagFilter}
                    onNew={newProject}
                    onEdit={(plan) => setProjectDialog({ plan })}
                    onError={showError}
                  />
                </div>
              </>
            }
          />
          <Route
            path="/plan/:planId"
            element={
              <PlanView
                me={person}
                onOpenMenu={() => setDrawer(true)}
                tv={tv}
                setTv={setTv}
                onError={showError}
                entryActions={entryActions}
              />
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>

      <DragGhost />

      {toast && (
        <div className={`toast ${toast.error ? 'err' : ''}`} role="status">
          {toast.message}
          {toast.undo && (
            <button
              className="btn small"
              onClick={() => {
                toast.undo();
                setToast(null);
              }}
            >
              Cofnij
            </button>
          )}
        </div>
      )}

      {projectDialog && (
        <ProjectDialog
          plan={projectDialog.plan}
          initialTags={projectDialog.tags}
          knownTags={tagFilter.available}
          onClose={() => setProjectDialog(null)}
          onError={showError}
        />
      )}

      {nameDialog && (
        <Modal
          title="Twoje imię"
          onClose={() => setNameDialog(false)}
          footer={
            <>
              <button className="btn" onClick={() => setNameDialog(false)}>
                Anuluj
              </button>
              <button
                className="btn primary"
                disabled={!nameDraft.trim()}
                onClick={() => {
                  setPerson(nameDraft);
                  setNameDialog(false);
                }}
              >
                Zapisz
              </button>
            </>
          }
        >
          <div className="field">
            <label htmlFor="name-input">Imię widoczne przy zadaniach</label>
            <input
              id="name-input"
              className="input"
              autoFocus
              maxLength={40}
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && nameDraft.trim()) {
                  setPerson(nameDraft);
                  setNameDialog(false);
                }
              }}
            />
            <span className="hint">
              Zmiana imienia nie przenosi dotychczasowych przypisań – wpisy pod starym imieniem
              zostają przy zadaniach.
            </span>
          </div>
        </Modal>
      )}
    </div>
  );
}
