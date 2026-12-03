import type { PluginClientContext } from "@getpaseo/plugin/client";
import { PaneTweaksSettings } from "./client/settings";
import { installPaneTweaks } from "./client/web";

export default function contribute(client: PluginClientContext) {
  const removeTweaks = installPaneTweaks();
  const removeSettings = client.addSettingsScreen({
    id: "pane-tweaks",
    title: "Pane Tweaks",
    icon: "PanelsTopLeft",
    Component: PaneTweaksSettings,
  });
  return () => {
    removeSettings();
    removeTweaks();
  };
}
