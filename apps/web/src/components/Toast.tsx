import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Icon } from './icons.tsx';

interface ToastItem {
  id: number;
  text: string;
}
type Show = (text: string, ms?: number) => void;
const ToastContext = createContext<Show>(() => {});

/** Brief confirmation, 2 to 4 seconds, bottom centre. Announced politely (role="status"). Wrap the app once, call useToast()(text). */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const next = useRef(1);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  const show = useCallback<Show>((text, ms = 3000) => {
    const id = next.current++;
    setItems((l) => [...l.slice(-2), { id, text }]);
    const tm = setTimeout(() => {
      timers.current.delete(tm);
      setItems((l) => l.filter((x) => x.id !== id));
    }, Math.min(4000, Math.max(2000, ms)));
    timers.current.add(tm);
  }, []);
  useEffect(() => {
    const set = timers.current;
    return () => {
      for (const tm of set) clearTimeout(tm);
    };
  }, []);
  const value = useMemo(() => show, [show]);
  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="gn-toast-region" role="status" aria-live="polite">
        {items.map((i) => (
          <ToastView key={i.id} text={i.text} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function ToastView({ text }: { text: string }) {
  return (
    <div className="gn-toast">
      <Icon name="check" size={16} />
      {text}
    </div>
  );
}

export function useToast(): Show {
  return useContext(ToastContext);
}
