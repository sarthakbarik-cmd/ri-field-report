import { useEffect, useRef, useSyncExternalStore } from 'react';

/**
 * In-app Back history. Screens register the pieces of state that decide what is on screen (workspace, list or
 * record, tab, step) with useNavKey. When one changes, a browser history entry is added, so the phone and browser
 * Back buttons step back through screens instead of leaving the app. Going back restores each registered piece.
 * A screen that mounts while an entry holds its state (Back, Forward, reload) restores it on mount.
 */

type Snapshot = Record<string, unknown>;
type NavState = { nav: Snapshot; depth: number; scroll?: number };
type Registered = { get: () => unknown; apply: (value: unknown) => void };
/** `scope`: the history key whose change means leaving (a record id); without it any Back leaves. */
type Guard = { dirty: () => boolean; save?: () => Promise<boolean>; scope?: string };

const registry = new Map<string, Registered>();
/** Values just restored from history: their change must not add a new entry. */
const expected = new Map<string, unknown>();
const guards = new Set<Guard>();
let pushTimer: ReturnType<typeof setTimeout> | undefined;
let currentDepth = 0;
let hashFor: (snapshot: Snapshot) => string | undefined = () => undefined;
let installed = false;
/** Set while the RI has confirmed leaving: the next Back is not stopped by the unsaved-changes check. */
let bypassGuard = false;
/**
 * After Back, Forward or a reload, screens that appear (a workspace, a record) take their state from the restored
 * entry, and values still loading do not count as new screens. Outside this window a screen that appears starts
 * fresh, so state left in an older entry never leaks into a new visit.
 */
const RESTORE_WINDOW_MS = 1500;
let restoreUntil = 0;
let restoringNav: Snapshot = {};
const restoring = () => Date.now() < restoreUntil;
function beginRestore(nav: Snapshot) {
  restoringNav = nav;
  restoreUntil = Date.now() + RESTORE_WINDOW_MS;
}

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);
const readState = (): NavState | undefined => (window.history.state as { riNav?: NavState } | null)?.riNav;

function write(state: NavState, push: boolean) {
  const hash = hashFor(state.nav);
  const url = new URL(window.location.href);
  if (hash !== undefined) url.hash = hash;
  const full = { ...(window.history.state ?? {}), riNav: state };
  if (push) window.history.pushState({ riNav: state }, '', url);
  else window.history.replaceState(full, '', url);
}

function snapshot(): Snapshot {
  const values: Snapshot = {};
  for (const [key, item] of registry) values[key] = item.get();
  return values;
}

let keepScrollNext = false;
function schedulePush() {
  if (pushTimer) return;
  pushTimer = setTimeout(() => {
    pushTimer = undefined;
    const current = readState();
    const next = snapshot();
    if (current && same(current.nav, next)) return;
    // Remember where the RI was on the page, to return there with Back.
    if (current) write({ ...current, scroll: window.scrollY }, false);
    currentDepth = (current?.depth ?? 0) + 1;
    write({ nav: next, depth: currentDepth }, true);
    // A new screen opens at its top; a box opened on the same page (keepScroll) stays where the RI is.
    if (!keepScrollNext) window.scrollTo(0, 0);
    keepScrollNext = false;
  }, 0);
}

/** Updates the current entry with a changed value (no new entry). */
function mergeIntoCurrent(key: string, value: unknown) {
  const current = readState() ?? { nav: {}, depth: 0 };
  if (same(current.nav[key], value)) return;
  write({ ...current, nav: { ...current.nav, [key]: value } }, false);
}

function restoreScroll(scroll?: number) {
  if (scroll === undefined) return;
  // Twice: once for the screen to render, once for its content (lists) to lay out.
  requestAnimationFrame(() => requestAnimationFrame(() => window.scrollTo(0, scroll)));
  setTimeout(() => window.scrollTo(0, scroll), 250);
}

function apply(state: NavState) {
  currentDepth = state.depth;
  beginRestore(state.nav);
  for (const [key, item] of registry) {
    if (!(key in state.nav)) continue;
    const value = state.nav[key];
    if (same(item.get(), value)) continue;
    expected.set(key, value);
    item.apply(value);
  }
  restoreScroll(state.scroll);
}

function install() {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  const current = readState();
  if (current) { currentDepth = current.depth; beginRestore(current.nav); }
  else write({ nav: {}, depth: 0 }, false);
  window.addEventListener('popstate', event => {
    const state = (event.state as { riNav?: NavState } | null)?.riNav;
    if (!state) return;
    const leavingBack = state.depth < currentDepth;
    if (leavingBack && !bypassGuard && anyDirty(state.nav)) {
      // Stay on this screen and ask first.
      const steps = currentDepth - state.depth;
      window.history.go(steps);
      openLeaveDialog(() => {
        bypassGuard = true;
        window.history.go(-steps);
        setTimeout(() => { bypassGuard = false; }, 500);
      });
      return;
    }
    bypassGuard = false;
    // Restore after the event, as an ordinary update: React renders updates made inside popstate synchronously,
    // which can loop when a screen's effects settle over more than one render.
    currentDepth = state.depth;
    setTimeout(() => apply(state), 0);
  });
  window.addEventListener('beforeunload', event => {
    if (!anyDirty()) return;
    event.preventDefault();
    event.returnValue = '';
  });
}

/** Builds the address shown for a screen (the part after #). */
export function setNavHash(builder: (snapshot: Snapshot) => string | undefined) {
  hashFor = builder;
}

/** The value this key had in the current history entry (after a reload, Back or Forward). */
export function savedNavValue<T>(key: string): T | undefined {
  install();
  return readState()?.nav[key] as T | undefined;
}

/**
 * Registers a piece of screen state. `apply` sets it when the RI goes Back or Forward to an entry that holds a
 * different value; it may receive a value saved before a reload.
 */
/** keepScroll: the value opens a box on the same page (not a new screen), so the page does not jump to its top. */
export function useNavKey<T>(key: string, value: T, applyValue: (value: T) => void, active = true, keepScroll = false) {
  install();
  const valueRef = useRef(value);
  valueRef.current = value;
  const applyRef = useRef(applyValue);
  applyRef.current = applyValue;
  const first = useRef(true);

  useEffect(() => {
    if (!active) return;
    registry.set(key, { get: () => valueRef.current, apply: next => applyRef.current(next as T) });
    const saved = restoring() ? restoringNav[key] : undefined;
    if (saved !== undefined && !same(saved, valueRef.current)) {
      expected.set(key, saved);
      applyRef.current(saved as T);
    } else if (restoring()) {
      mergeIntoCurrent(key, valueRef.current);
    } else {
      schedulePush();
    }
    return () => { registry.delete(key); expected.delete(key); };
  }, [key, active]);

  useEffect(() => {
    if (!active) return;
    if (first.current) { first.current = false; return; }
    if (expected.has(key)) {
      const wanted = expected.get(key);
      if (same(wanted, value)) { expected.delete(key); mergeIntoCurrent(key, value); return; }
      // Still loading what is being restored (a record from the cloud): not a new screen.
      if (restoring()) return;
      expected.delete(key);
    }
    if (keepScroll) keepScrollNext = true;
    schedulePush();
  }, [key, value, active]);
}

/** Goes back one screen in the app, or to `fallback` when this screen was opened directly. */
export function navigateBack(fallback?: () => void) {
  install();
  if (currentDepth > 0) { window.history.back(); return; }
  if (fallback) guardedLeave(fallback);
}

export function canGoBack() {
  install();
  return currentDepth > 0;
}

// ---------- Unsaved changes ----------

/** Whether unsaved changes would be lost by going to `target` (or by leaving the screen, without one). */
function anyDirty(target?: Snapshot) {
  for (const guard of guards) {
    if (!guard.dirty()) continue;
    if (!target || !guard.scope) return true;
    const current = registry.get(guard.scope)?.get();
    if (!same(target[guard.scope], current)) return true;
  }
  return false;
}

/** Asks before leaving a screen with unsaved changes. `save` lets the RI save and leave. */
export function useLeaveGuard(dirty: boolean, save?: () => Promise<boolean>, scope?: string) {
  install();
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  const saveRef = useRef(save);
  saveRef.current = save;
  useEffect(() => {
    const guard: Guard = { dirty: () => dirtyRef.current, save: saveRef.current && (() => saveRef.current?.() ?? Promise.resolve(true)), scope };
    guards.add(guard);
    return () => { guards.delete(guard); };
  }, [scope]);
}

/** Runs a navigation (Home, another workspace) after asking if there are unsaved changes. */
export function guardedLeave(action: () => void) {
  if (!anyDirty()) { action(); return; }
  openLeaveDialog(action);
}

type Dialog = { leave: () => void } | undefined;
let dialog: Dialog;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach(listener => listener());

function openLeaveDialog(leave: () => void) {
  dialog = { leave };
  notify();
}

export function useLeaveDialog() {
  const current = useSyncExternalStore(listener => { listeners.add(listener); return () => listeners.delete(listener); }, () => dialog);
  return current && {
    stay: () => { dialog = undefined; notify(); },
    leave: () => { dialog = undefined; notify(); current.leave(); },
    saveAndLeave: async () => {
      for (const guard of guards) {
        if (guard.dirty() && guard.save && !(await guard.save())) return false;
      }
      dialog = undefined;
      notify();
      current.leave();
      return true;
    },
    canSave: [...guards].some(guard => guard.dirty() && guard.save),
  };
}

/** For tests: forget registered keys and guards. */
export function resetNavigationForTests() {
  registry.clear();
  expected.clear();
  guards.clear();
  dialog = undefined;
}

/**
 * Tracks whether an open record differs from what was last opened or saved. The baseline resets when another
 * record (identity) is opened; call markSaved with the saved value after a save.
 */
export function useUnsaved<T>(value: T, identity: string, active: boolean) {
  const json = JSON.stringify(value);
  const base = useRef<{ identity: string; json: string } | undefined>(undefined);
  if (!base.current || base.current.identity !== identity || !active) base.current = { identity, json };
  return {
    dirty: active && base.current.json !== json,
    markSaved: (saved: T) => { base.current = { identity, json: JSON.stringify(saved) }; },
  };
}
