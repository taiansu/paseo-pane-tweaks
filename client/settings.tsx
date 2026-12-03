import type { PluginSurfaceProps } from "@getpaseo/plugin/client";
import {
  SettingsAction,
  SettingsCard,
  SettingsInput,
  SettingsRow,
  SettingsSection,
  SettingsSelect,
  SettingsSwitch,
  type SettingsInputHandle,
} from "@getpaseo/plugin/client/ui";
import { useCallback, useRef, useState, type RefObject } from "react";
import {
  DEFAULTS,
  LIMITS,
  toDraft,
  validateDraft,
  type Animation,
  type Draft,
  type DraftErrors,
  type HighlightColor,
  type Scope,
} from "./model";
import { isSupported, loadSettings, saveSettings } from "./web";

const COLOR_OPTIONS: { label: string; value: HighlightColor }[] = [
  { label: "Accent", value: "accent" },
  { label: "Text", value: "text" },
  { label: "Custom", value: "custom" },
];
const ANIMATION_OPTIONS: { label: string; value: Animation }[] = [
  { label: "Fade", value: "fade" },
  { label: "None", value: "none" },
];
const SCOPE_OPTIONS: { label: string; value: Scope }[] = [
  { label: "All panes", value: "all" },
  { label: "Terminal panes only", value: "terminal" },
];

type TextField =
  | "paddingVertical"
  | "paddingHorizontal"
  | "highlightCustomColor"
  | "highlightOpacity"
  | "inactiveOpacity";

const { padding, highlightOpacity, inactiveOpacity } = LIMITS;

export function PaneTweaksSettings(_props: PluginSurfaceProps) {
  const [saved, setSaved] = useState(loadSettings);
  const [draft, setDraft] = useState<Draft>(() => toDraft(saved));
  const [errors, setErrors] = useState<DraftErrors>({});
  const [status, setStatus] = useState<string | null>(null);
  const hasErrors = Object.keys(errors).length > 0;

  const inputs: Record<TextField, RefObject<SettingsInputHandle | null>> = {
    paddingVertical: useRef<SettingsInputHandle>(null),
    paddingHorizontal: useRef<SettingsInputHandle>(null),
    highlightCustomColor: useRef<SettingsInputHandle>(null),
    highlightOpacity: useRef<SettingsInputHandle>(null),
    inactiveOpacity: useRef<SettingsInputHandle>(null),
  };

  const update = useCallback(<K extends keyof Draft>(key: K, value: Draft[K]) => {
    setDraft((current) => ({ ...current, [key]: value }));
    setStatus(null);
  }, []);

  const save = () => {
    const result = validateDraft(draft, saved);
    if (!result.ok) {
      setErrors(result.errors);
      setStatus("Fix the highlighted fields, then save again.");
      return;
    }
    saveSettings(result.settings);
    setSaved(result.settings);
    setErrors({});
    setStatus("Saved and applied.");
  };

  const reset = () => {
    const next = toDraft(DEFAULTS);
    for (const key of Object.keys(inputs) as TextField[]) {
      inputs[key].current?.replaceText(next[key]);
    }
    setDraft(next);
    saveSettings(DEFAULTS);
    setSaved(DEFAULTS);
    setErrors({});
    setStatus("Restored defaults.");
  };

  const textInput = (key: TextField, label: string, hint: string) => (
    <SettingsInput
      ref={inputs[key]}
      label={label}
      hint={hint}
      initialValue={draft[key]}
      onChangeText={(text) => update(key, text)}
      error={errors[key] ?? null}
    />
  );

  if (!isSupported) {
    return (
      <SettingsSection title="Pane Tweaks">
        <SettingsCard>
          <SettingsRow
            label="Not available here"
            hint="Pane Tweaks works in Paseo Desktop and the web app. This app draws panes natively."
          />
        </SettingsCard>
      </SettingsSection>
    );
  }

  return (
    <>
      <SettingsSection title="Terminal padding">
        <SettingsCard>
          {textInput(
            "paddingVertical",
            "Vertical (px)",
            `Space above and below terminal text, ${padding.min} to ${padding.max}.`,
          )}
          {textInput(
            "paddingHorizontal",
            "Horizontal (px)",
            `Space left and right of terminal text, ${padding.min} to ${padding.max}.`,
          )}
        </SettingsCard>
      </SettingsSection>

      <SettingsSection title="Active pane">
        <SettingsCard>
          <SettingsSwitch
            label="Highlight active pane edges"
            hint="Outline the focused pane while the workspace is split."
            value={draft.highlightEnabled}
            onValueChange={(value) => update("highlightEnabled", value)}
          />
          <SettingsSelect
            label="Highlight color"
            value={draft.highlightColor}
            options={COLOR_OPTIONS}
            onValueChange={(value) => update("highlightColor", value)}
          />
          {draft.highlightColor === "custom"
            ? textInput("highlightCustomColor", "Custom color", "A hex color such as #2f8fa6.")
            : null}
          {textInput(
            "highlightOpacity",
            "Highlight opacity (%)",
            `${highlightOpacity.min} to ${highlightOpacity.max}.`,
          )}
          <SettingsSelect
            label="Animation"
            hint="Fade the highlight and dimming when focus moves."
            value={draft.animation}
            options={ANIMATION_OPTIONS}
            onValueChange={(value) => update("animation", value)}
          />
        </SettingsCard>
      </SettingsSection>

      <SettingsSection title="Inactive panes">
        <SettingsCard>
          {textInput(
            "inactiveOpacity",
            "Content opacity (%)",
            `How strongly unfocused panes draw, ${inactiveOpacity.min} to ${inactiveOpacity.max}. 100 turns dimming off.`,
          )}
        </SettingsCard>
      </SettingsSection>

      <SettingsSection title="Scope">
        <SettingsCard>
          <SettingsSelect
            label="Apply highlight and dimming to"
            hint="Terminal padding always applies to terminals only."
            value={draft.scope}
            options={SCOPE_OPTIONS}
            onValueChange={(value) => update("scope", value)}
          />
        </SettingsCard>
      </SettingsSection>

      <SettingsSection title="Apply">
        <SettingsCard>
          <SettingsAction
            label="Save changes"
            hint={hasErrors ? undefined : (status ?? "Changes apply to every pane when you save.")}
            error={hasErrors ? status : null}
            actionLabel="Save"
            onPress={save}
          />
          <SettingsAction
            label="Restore defaults"
            hint="Padding 6px and 10px; highlight and dimming off."
            actionLabel="Reset"
            onPress={reset}
          />
        </SettingsCard>
      </SettingsSection>
    </>
  );
}
