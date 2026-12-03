// Pure settings model: defaults, parsing, validation, storage decoding, and CSS.
// No React Native or DOM imports, so it runs under plain Node in tests.

export type HighlightColor = "accent" | "text" | "custom";
export type Animation = "fade" | "none";
export type Scope = "all" | "terminal";

export interface Settings {
  paddingVertical: number;
  paddingHorizontal: number;
  highlightEnabled: boolean;
  highlightColor: HighlightColor;
  highlightCustomColor: string; // normalized #rrggbb
  highlightOpacity: number; // percent
  animation: Animation;
  inactiveOpacity: number; // percent; 100 means no dimming
  scope: Scope;
}

export const DEFAULTS: Settings = {
  paddingVertical: 6,
  paddingHorizontal: 10,
  highlightEnabled: false,
  highlightColor: "accent",
  highlightCustomColor: "#2f8fa6",
  highlightOpacity: 60,
  animation: "fade",
  inactiveOpacity: 100,
  scope: "all",
};

export const LIMITS = {
  padding: { min: 0, max: 48 },
  highlightOpacity: { min: 0, max: 100 },
  inactiveOpacity: { min: 40, max: 100 },
} as const;

export type FieldResult<T> = { ok: true; value: T } | { ok: false; error: string };

/** Parse a whole number within [min, max]; surrounding spaces are allowed. */
export function parseWhole(text: string, min: number, max: number): FieldResult<number> {
  const trimmed = text.trim();
  if (!/^\d+$/.test(trimmed)) {
    return { ok: false, error: `Enter a whole number from ${min} to ${max}.` };
  }
  const value = Number(trimmed);
  if (value < min || value > max) {
    return { ok: false, error: `Use a number from ${min} to ${max}.` };
  }
  return { ok: true, value };
}

/** Parse #rgb or #rrggbb (the # is optional) into lowercase #rrggbb. */
export function parseHexColor(text: string): FieldResult<string> {
  const match = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(text.trim());
  if (!match) return { ok: false, error: "Enter a hex color such as #2f8fa6." };
  const hex = match[1].toLowerCase();
  const full = hex.length === 3 ? [...hex].map((c) => c + c).join("") : hex;
  return { ok: true, value: `#${full}` };
}

const oneOf =
  <T extends string>(...values: T[]) =>
  (v: unknown): v is T =>
    typeof v === "string" && (values as string[]).includes(v);

const wholeIn =
  (min: number, max: number) =>
  (v: unknown): v is number =>
    typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;

const VALIDATORS: { [K in keyof Settings]: (v: unknown) => v is Settings[K] } = {
  paddingVertical: wholeIn(LIMITS.padding.min, LIMITS.padding.max),
  paddingHorizontal: wholeIn(LIMITS.padding.min, LIMITS.padding.max),
  highlightEnabled: (v): v is boolean => typeof v === "boolean",
  highlightColor: oneOf("accent", "text", "custom"),
  highlightCustomColor: (v): v is string =>
    typeof v === "string" && /^#[0-9a-f]{6}$/.test(v),
  highlightOpacity: wholeIn(LIMITS.highlightOpacity.min, LIMITS.highlightOpacity.max),
  animation: oneOf("fade", "none"),
  inactiveOpacity: wholeIn(LIMITS.inactiveOpacity.min, LIMITS.inactiveOpacity.max),
  scope: oneOf("all", "terminal"),
};

export function encodeSettings(settings: Settings): string {
  return JSON.stringify(settings);
}

/** Decode stored settings; each missing or invalid field falls back to its default. */
export function decodeSettings(raw: string | null | undefined): Settings {
  let parsed: unknown = null;
  try {
    parsed = raw ? JSON.parse(raw) : null;
  } catch {
    parsed = null;
  }
  const source = typeof parsed === "object" && parsed !== null ? (parsed as Record<string, unknown>) : {};
  const result = { ...DEFAULTS } as Record<keyof Settings, unknown>;
  for (const key of Object.keys(VALIDATORS) as (keyof Settings)[]) {
    if (VALIDATORS[key](source[key])) result[key] = source[key];
  }
  return result as Settings;
}

/** Read the padding saved by the earlier paseo-terminal-padding plugin, if any. */
export function migrateLegacyPadding(raw: string | null | undefined): Settings | null {
  if (!raw) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null) return null;
  const { vertical, horizontal } = parsed as Record<string, unknown>;
  return decodeSettings(
    JSON.stringify({ paddingVertical: vertical, paddingHorizontal: horizontal }),
  );
}

/** Form state: free-text fields stay strings until the user saves. */
export interface Draft {
  paddingVertical: string;
  paddingHorizontal: string;
  highlightEnabled: boolean;
  highlightColor: HighlightColor;
  highlightCustomColor: string;
  highlightOpacity: string;
  animation: Animation;
  inactiveOpacity: string;
  scope: Scope;
}

export type DraftErrors = Partial<Record<keyof Draft, string>>;

export function toDraft(s: Settings): Draft {
  return {
    ...s,
    paddingVertical: String(s.paddingVertical),
    paddingHorizontal: String(s.paddingHorizontal),
    highlightOpacity: String(s.highlightOpacity),
    inactiveOpacity: String(s.inactiveOpacity),
  };
}

/**
 * Validate every field. The custom color is only checked when it is in use;
 * otherwise an unparsable value keeps the last saved one.
 */
export function validateDraft(
  draft: Draft,
  saved: Settings,
): { ok: true; settings: Settings } | { ok: false; errors: DraftErrors } {
  const errors: DraftErrors = {};
  const take = <T>(key: keyof Draft, result: FieldResult<T>, fallback: T): T => {
    if (result.ok) return result.value;
    errors[key] = result.error;
    return fallback;
  };
  const { padding, highlightOpacity, inactiveOpacity } = LIMITS;

  const color = parseHexColor(draft.highlightCustomColor);
  const settings: Settings = {
    paddingVertical: take(
      "paddingVertical",
      parseWhole(draft.paddingVertical, padding.min, padding.max),
      0,
    ),
    paddingHorizontal: take(
      "paddingHorizontal",
      parseWhole(draft.paddingHorizontal, padding.min, padding.max),
      0,
    ),
    highlightEnabled: draft.highlightEnabled,
    highlightColor: draft.highlightColor,
    highlightCustomColor:
      draft.highlightColor === "custom"
        ? take("highlightCustomColor", color, saved.highlightCustomColor)
        : color.ok
          ? color.value
          : saved.highlightCustomColor,
    highlightOpacity: take(
      "highlightOpacity",
      parseWhole(draft.highlightOpacity, highlightOpacity.min, highlightOpacity.max),
      0,
    ),
    animation: draft.animation,
    inactiveOpacity: take(
      "inactiveOpacity",
      parseWhole(draft.inactiveOpacity, inactiveOpacity.min, inactiveOpacity.max),
      100,
    ),
    scope: draft.scope,
  };
  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, settings };
}

// DOM contract shared with web.ts.
export const PANE = '[data-testid^="workspace-pane-"]';
export const TERMINAL_ATTR = "data-pane-tweaks-terminal";
export const SPLIT_ATTR = "data-pane-tweaks-split";

const HIGHLIGHT_WIDTH_PX = 2;
const FADE = "150ms ease";

function highlightColorValue(s: Settings): string {
  if (s.highlightColor === "accent") return "var(--colors-accent)";
  if (s.highlightColor === "text") return "var(--colors-foreground)";
  return s.highlightCustomColor;
}

/** Whether pane effects need the DOM observer that marks split and terminal panes. */
export function needsObserver(s: Settings): boolean {
  return s.highlightEnabled || s.inactiveOpacity < 100;
}

export function settingsCss(s: Settings): string {
  const rules = [
    // xterm's FitAddon subtracts the .xterm padding when it sizes the grid,
    // so the columns shrink instead of the text being clipped.
    `.xterm { padding: ${s.paddingVertical}px ${s.paddingHorizontal}px !important; }`,
  ];

  const split = `html[${SPLIT_ATTR}]`;
  const target = s.scope === "terminal" ? `${PANE}[${TERMINAL_ATTR}]` : PANE;
  const transition = s.animation === "fade" ? `transition: opacity ${FADE};` : "";

  if (s.highlightEnabled) {
    rules.push(
      `${split} ${target}::after { content: ""; position: absolute; inset: 0; ` +
        `border: ${HIGHLIGHT_WIDTH_PX}px solid ${highlightColorValue(s)}; ` +
        `pointer-events: none; z-index: 1000; opacity: 0; ${transition} }`,
      `${split} ${target}:focus-within::after { opacity: ${s.highlightOpacity / 100}; }`,
    );
  }

  if (s.inactiveOpacity < 100) {
    // Dim only while some pane has focus, so clicking the sidebar does not dim everything.
    rules.push(
      `${split} ${target} > * { ${transition} }`,
      `${split}:has(${PANE}:focus-within) ${target}:not(:focus-within) > * ` +
        `{ opacity: ${s.inactiveOpacity / 100}; }`,
    );
  }

  return rules.join("\n");
}
