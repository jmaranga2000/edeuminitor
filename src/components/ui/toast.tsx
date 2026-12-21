"use client";

import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";

type ToastTone = "success" | "error" | "info";
type ToastInput = { title: string; description?: string; tone?: ToastTone; duration?: number };
type ToastItem = ToastInput & { id: number };
type ToastContextValue = { toast: (input: ToastInput) => void };

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const nextId = useRef(0);

  const dismiss = useCallback((id: number) => {
    setItems((current) => current.filter((item) => item.id !== id));
  }, []);

  const toast = useCallback((input: ToastInput) => {
    const id = ++nextId.current;
    setItems((current) => [...current.slice(-3), { ...input, id }]);
    window.setTimeout(() => dismiss(id), input.duration ?? 4500);
  }, [dismiss]);

  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      <div className="toast-viewport" aria-label="Notifications">
        {items.map((item) => {
          const tone = item.tone ?? "info";
          const Icon = tone === "success" ? CheckCircle2 : tone === "error" ? AlertCircle : Info;
          return (
            <div className={"toast-item toast-" + tone} key={item.id} role={tone === "error" ? "alert" : "status"}>
              <Icon className="toast-icon" size={20} aria-hidden="true" />
              <div className="toast-copy"><strong>{item.title}</strong>{item.description && <span>{item.description}</span>}</div>
              <button className="toast-dismiss" type="button" aria-label="Dismiss notification" onClick={() => dismiss(item.id)}><X size={17} aria-hidden="true" /></button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) throw new Error("useToast must be used inside ToastProvider.");
  return context;
}
