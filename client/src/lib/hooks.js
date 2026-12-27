import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api.js';
import { subscribe } from './live.js';
import { todayKey } from './days.js';

const CHANGES = ['plans', 'plan', 'entries'];
/** Po odzyskaniu połączenia (np. wybudzenie laptopa) mogły nas ominąć zmiany. */
const isStale = (msg) => CHANGES.includes(msg.type) || (msg.type === 'status' && msg.connected);

export function usePlans() {
  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    try {
      setPlans(await api.listPlans());
    } catch {
      /* brak połączenia sygnalizuje osobny pasek */
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    reload();
    return subscribe((msg) => {
      if (isStale(msg)) reload();
    });
  }, [reload]);

  return { plans, loading, reload };
}

/** Wpisy kalendarza z zakresu dni i/lub jednego projektu, odświeżane na żywo. */
export function useEntries({ from = '', to = '', plan = '' }) {
  const [data, setData] = useState({ entries: [], activity: [] });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let latest = 0;
    const reload = async () => {
      const ticket = ++latest;
      try {
        const next = await api.listEntries({ from, to, plan });
        if (ticket !== latest) return; // starsza odpowiedź albo zmieniony zakres
        setData(next);
        setLoading(false);
      } catch {
        /* brak połączenia sygnalizuje osobny pasek */
      }
    };
    reload();
    const unsubscribe = subscribe((msg) => isStale(msg) && reload());
    return () => {
      latest = -1;
      unsubscribe();
    };
  }, [from, to, plan]);

  return { ...data, loading };
}

/** Dzisiejszy dzień; zmienia się sam, gdy karta zostaje otwarta przez północ. */
export function useToday() {
  const [today, setToday] = useState(todayKey);
  useEffect(() => {
    const timer = setInterval(() => setToday(todayKey()), 30000);
    return () => clearInterval(timer);
  }, []);
  return today;
}

export function usePlan(planId) {
  const [plan, setPlan] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const planIdRef = useRef(planId);
  planIdRef.current = planId;

  const reload = useCallback(async () => {
    if (!planIdRef.current) return;
    try {
      const data = await api.getPlan(planIdRef.current);
      if (planIdRef.current === data.id) setPlan(data);
      setError(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setPlan(null);
    setLoading(true);
    reload();
  }, [planId, reload]);

  useEffect(
    () =>
      subscribe((msg) => {
        if (msg.type === 'plan' && msg.plan.id === planIdRef.current) setPlan(msg.plan);
      }),
    []
  );

  return { plan, setPlan, error, loading, reload };
}

export function useConnection() {
  const [connected, setConnected] = useState(true);
  useEffect(() => subscribe((msg) => msg.type === 'status' && setConnected(msg.connected)), []);
  return connected;
}

/** Ustawienie zapamiętane w przeglądarce (motyw, ukrywanie ukończonych itp.). */
export function useLocalSetting(key, fallback) {
  const [value, setValue] = useState(() => {
    try {
      const raw = localStorage.getItem(key);
      return raw === null ? fallback : JSON.parse(raw);
    } catch {
      return fallback;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* brak dostępu do localStorage – ustawienie działa tylko w tej sesji */
    }
  }, [key, value]);
  return [value, setValue];
}

export function useMediaQuery(query) {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mql = window.matchMedia(query);
    const onChange = () => setMatches(mql.matches);
    onChange();
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, [query]);
  return matches;
}
