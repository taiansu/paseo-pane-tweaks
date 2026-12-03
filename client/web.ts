import { Platform } from "react-native";
import {
  PANE,
  SPLIT_ATTR,
  TERMINAL_ATTR,
  decodeSettings,
  encodeSettings,
  migrateLegacyPadding,
  needsObserver,
  settingsCss,
  type Settings,
} from "./model";

// This plugin typechecks without the DOM library. Declare only what this module uses.
interface DomElement {
  id: string;
  textContent: string | null;
  offsetParent: unknown;
  remove(): void;
  removeAttribute(name: string): void;
  toggleAttribute(name: string, force: boolean): boolean;
  querySelectorAll(selector: string): ArrayLike<DomElement>;
}
declare const document: {
  documentElement: DomElement;
  body: unknown;
  head: { appendChild(node: DomElement): void };
  getElementById(id: string): DomElement | null;
  createElement(tag: "style"): DomElement;
  querySelectorAll(selector: string): ArrayLike<DomElement>;
};
declare const window: { dispatchEvent(event: unknown): boolean };
declare const Event: new (type: string) => unknown;
declare const localStorage: {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
};
declare function requestAnimationFrame(callback: () => void): number;
declare function cancelAnimationFrame(handle: number): void;
declare const MutationObserver: new (callback: () => void) => {
  observe(target: unknown, options: Record<string, unknown>): void;
  disconnect(): void;
};

const STYLE_ID = "paseo-pane-tweaks";
const STORAGE_KEY = "paseo-pane-tweaks:v1";
const LEGACY_PADDING_KEY = "paseo-terminal-padding:v1";

/** Pane effects only apply where Paseo renders with the DOM. */
export const isSupported = Platform.OS === "web";

export function loadSettings(): Settings {
  if (!isSupported) return decodeSettings(null);
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw !== null) return decodeSettings(raw);
    return migrateLegacyPadding(localStorage.getItem(LEGACY_PADDING_KEY)) ?? decodeSettings(null);
  } catch {
    return decodeSettings(null);
  }
}

// --- Pane marking -----------------------------------------------------------
// Paseo keeps inactive tabs and workspaces mounted with display: none, so only
// visible elements count. An element hidden that way has no offsetParent.

const isVisible = (el: DomElement) => el.offsetParent !== null;

function markPanes(): void {
  const panes = Array.from(document.querySelectorAll(PANE));
  const visiblePanes = panes.filter(isVisible);
  document.documentElement.toggleAttribute(SPLIT_ATTR, visiblePanes.length >= 2);
  for (const pane of panes) {
    const hasTerminal =
      isVisible(pane) && Array.from(pane.querySelectorAll(".xterm")).some(isVisible);
    pane.toggleAttribute(TERMINAL_ATTR, hasTerminal);
  }
}

function clearMarks(): void {
  document.documentElement.removeAttribute(SPLIT_ATTR);
  for (const pane of Array.from(document.querySelectorAll(PANE))) {
    pane.removeAttribute(TERMINAL_ATTR);
  }
}

let stopObserver: (() => void) | null = null;

function startObserver(): void {
  if (stopObserver) return;
  let frame: number | null = null;
  const schedule = () => {
    if (frame !== null) return;
    frame = requestAnimationFrame(() => {
      frame = null;
      markPanes();
    });
  };
  // Only style and class changes matter; the data attributes we set are not
  // in the filter, so marking never retriggers the observer.
  const observer = new MutationObserver(schedule);
  observer.observe(document.body, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ["style", "class"],
  });
  markPanes();
  stopObserver = () => {
    observer.disconnect();
    if (frame !== null) cancelAnimationFrame(frame);
    clearMarks();
    stopObserver = null;
  };
}

// --- Applying settings ------------------------------------------------------

function apply(settings: Settings): void {
  let style = document.getElementById(STYLE_ID);
  if (!style) {
    style = document.createElement("style");
    style.id = STYLE_ID;
    document.head.appendChild(style);
  }
  style.textContent = settingsCss(settings);
  if (needsObserver(settings)) startObserver();
  else stopObserver?.();
  // Paseo refits open terminals on window resize, so new padding applies at once.
  window.dispatchEvent(new Event("resize"));
}

/** Save the settings on this device and apply them now. */
export function saveSettings(settings: Settings): void {
  if (!isSupported) return;
  try {
    localStorage.setItem(STORAGE_KEY, encodeSettings(settings));
  } catch {
    // Storage can be unavailable; still apply for this session.
  }
  apply(settings);
}

/** Apply the saved settings; returns cleanup that undoes every change. */
export function installPaneTweaks(): () => void {
  if (!isSupported) return () => {};
  apply(loadSettings());
  return () => {
    stopObserver?.();
    document.getElementById(STYLE_ID)?.remove();
    window.dispatchEvent(new Event("resize"));
  };
}
