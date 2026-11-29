"use client";

import {
  createContext,
  useCallback,
  useContext,
  useState,
  type ReactNode,
} from "react";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";

type ToastKind = "success" | "error" | "info";

interface ToastItem {
  id: number;
  kind: ToastKind;
  message: string;
}

interface ToastContextValue {
  showToast: (message: string, kind?: ToastKind) => void;
  announce: (message: string) => void;
}

const ToastContext = createContext<ToastContextValue>({
  showToast: () => {},
  announce: () => {},
});

export function useToast() {
  return useContext(ToastContext);
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [liveText, setLiveText] = useState("");

  const dismiss = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    (message: string, kind: ToastKind = "info") => {
      const id = Date.now() + Math.floor(Math.random() * 1000);
      setToasts((prev) => [...prev.slice(-2), { id, kind, message }]);
      setLiveText(message);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4000);
    },
    []
  );

  const announce = useCallback((message: string) => {
    setLiveText(message);
  }, []);

  return (
    <ToastContext.Provider value={{ showToast, announce }}>
      {children}

      {/* Screen-reader live announcer for recording/processing/actions */}
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {liveText}
      </div>

      {/* Visible toast stack */}
      <div
        className="fixed bottom-24 inset-x-4 z-50 mx-auto flex max-w-md flex-col gap-2 pointer-events-none"
        aria-live="polite"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            role="alert"
            className={`pointer-events-auto flex items-center gap-3 rounded-2xl border px-4 py-3 text-sm font-medium shadow-lg ${
              toast.kind === "error"
                ? "border-terracotta/40 bg-surface text-terracotta"
                : toast.kind === "success"
                  ? "border-ink/30 bg-ink text-white"
                  : "border-border bg-surface text-text"
            }`}
          >
            {toast.kind === "success" && <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />}
            {toast.kind === "error" && <AlertCircle className="h-5 w-5 shrink-0" aria-hidden="true" />}
            {toast.kind === "info" && <Info className="h-5 w-5 shrink-0" aria-hidden="true" />}
            <span className="flex-1 text-start">{toast.message}</span>
            <button
              type="button"
              onClick={() => dismiss(toast.id)}
              aria-label="Dismiss notification"
              className="flex h-8 w-8 items-center justify-center rounded-full opacity-80 hover:opacity-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
