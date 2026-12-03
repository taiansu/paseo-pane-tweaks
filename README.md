# Pane Tweaks for Paseo

A [Paseo](https://paseo.sh) plugin that adjusts how panes look: terminal padding, an active pane highlight, and dimming for inactive panes. The options follow the pane settings of terminal apps such as Rex.

## Install

```sh
paseo plugin install github:taiansu/paseo-pane-tweaks
```

Requires Paseo 0.19.0 or later. Open **Settings → Plugins → Pane Tweaks** (the cog button) to configure it.

## Settings

| Group | Setting | Default |
| --- | --- | --- |
| Terminal padding | Vertical (px), 0–48 | 6 |
| | Horizontal (px), 0–48 | 10 |
| Active pane | Highlight active pane edges | Off |
| | Highlight color: Accent, Text, or Custom hex | Accent |
| | Highlight opacity (%), 0–100 | 60 |
| | Animation: Fade or None | Fade |
| Inactive panes | Content opacity (%), 40–100; 100 turns dimming off | 100 |
| Scope | Apply highlight and dimming to all panes or terminal panes only | All panes |

Press **Save** to apply, or **Reset** to restore the defaults. Settings are stored per device in the app's local storage.

## How it works

- **Padding** is one CSS rule on xterm.js's `.xterm` element. Paseo sizes terminals with the FitAddon, which subtracts that padding, so the grid shrinks instead of clipping text. After a change the plugin dispatches a window `resize` event so open terminals refit.
- **Highlight and dimming** use `:focus-within` on Paseo's pane elements. They only apply while two or more panes are visible, and dimming only applies while some pane has focus, so clicking the sidebar does not dim the whole workspace.
- A `MutationObserver` marks whether the workspace is split and which panes show a terminal. Paseo keeps hidden tabs mounted with `display: none`, so only visible panes and terminals count. It runs only while highlight or dimming is on.

## Limits

- Desktop and web only. The iOS and Android apps render panes natively.
- It relies on Paseo's DOM (`workspace-pane-*` test IDs, the `.xterm` element, and `--colors-*` theme variables). A Paseo release that changes them can turn an effect off; nothing else breaks.
- Focus follows keyboard focus, so a pane counts as active once something inside it has focus.

## Development

```sh
npm install
npm run typecheck
npm test
```

## License

[MIT](LICENSE)
