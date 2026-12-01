import { createContext, useContext } from 'react';

export type ToastTone = 'info' | 'error';

export interface ToastApi {
  show(message: string, tone?: ToastTone): void;
}

/** Defaults to a no-op so components still render outside a `ToastProvider` (e.g. in tests). */
export const ToastContext = createContext<ToastApi>({ show: () => {} });

export const useToast = () => useContext(ToastContext);
