# Light mode for the dashboard

## Goal

The dashboard only ships a dark theme. Add a light theme that covers the whole interface (landing, workspace, proposal studio, access screens) and a toggle in the workspace topbar in place of the Activity bell.

## Approach

1. **Theme switch.** `<html data-theme="dark|light">` is the single source. `:root` sets `color-scheme: dark`; `:root[data-theme="light"]` sets `color-scheme: light`.
   - An inline script in `app/layout.tsx` reads the saved choice (`localStorage["olivesoft-theme"]`, try/catch) before first paint, so there is no flash. With no saved choice the theme stays dark, the current default.
   - `ThemeToggle` (lucide `Sun`/`Moon`) flips the attribute, saves the choice and updates `aria-label`/`aria-pressed`.
2. **Tokens.** `tokens.css` keeps the dark values. A `:root[data-theme="light"]` block redefines `--bg`, `--surface*`, `--border*`, `--text*`, `--muted`, `--faint`, status colors, shadows and `--hairline` for a light background.
3. **Hard-coded colors.** About 500 literal colors in `app/styles/*.css` become `light-dark(<light>, <dark>)`. The dark value stays byte-identical, so dark mode does not change. A one-off script derives each light value by inverting HSL lightness, keeping hue and alpha. It reduces black shadow alpha and leaves brand gradients and dark text on brand buttons as they are. Values that read poorly get hand-tuned afterwards.
4. **TSX colors.** Inline colors in `OliveMark`, the landing canvases and `CanvaActions` read CSS variables or stay brand-colored. `viewport.themeColor` gets a light and a dark entry.
5. **Topbar.** Remove the bell button, its `running` prop and the `.bell*` styles. Activity stays reachable from the sidebar.

## Verification

- `npm run typecheck`.
- Load the workspace, landing and `/proposals` in the browser at desktop and mobile widths in both themes. Check contrast of body text, muted text, badges and buttons (target 4.5:1 for text).
- Check that the toggle works by keyboard and that the choice survives a reload.
- `node --test dashboard/tests/*.test.cjs` still passes.
