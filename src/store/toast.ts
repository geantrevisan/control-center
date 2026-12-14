import { create } from "zustand";

export type ToastTone = "success" | "error" | "info";
export interface Toast {
  id: number;
  tone: ToastTone;
  title: string;
  detail?: string;
}

interface ToastStore {
  toasts: Toast[];
  show: (t: Omit<Toast, "id">) => void;
  dismiss: (id: number) => void;
}

let next = 1;
export const useToasts = create<ToastStore>((set, get) => ({
  toasts: [],
  show: (t) => {
    const id = next++;
    set((s) => ({ toasts: [...s.toasts, { ...t, id }].slice(-4) }));
    setTimeout(() => get().dismiss(id), t.tone === "error" ? 7000 : 3500);
  },
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) })),
}));

export const toast = {
  success: (title: string, detail?: string) => useToasts.getState().show({ tone: "success", title, detail }),
  error: (title: string, detail?: string) => useToasts.getState().show({ tone: "error", title, detail }),
  info: (title: string, detail?: string) => useToasts.getState().show({ tone: "info", title, detail }),
};
