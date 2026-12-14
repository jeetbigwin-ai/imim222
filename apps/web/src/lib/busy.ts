import { useSyncExternalStore } from 'react';
/** Tiny counter store: any in-flight "action" request keeps the small loader visible. */
let count = 0; const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
export const beginMini = () => { count++; emit(); let done = false; return () => { if (done) return; done = true; count = Math.max(0, count - 1); emit(); }; };
export const useMiniBusy = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => count > 0, () => false);
