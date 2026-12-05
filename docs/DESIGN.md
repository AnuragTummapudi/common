---
version: alpha
name: Common
description: A dark system UI for an on-chain credit layer for AI agents.
colors:
  bg: "#08090a"
  panel: "#0f1011"
  panel-2: "#141516"
  line: "rgba(255,255,255,0.08)"
  text: "#f7f8f8"
  text-2: "#d0d3d6"
  muted: "#8a8f98"
  muted-2: "#62666d"
  accent: "#c8ff5e"
  accent-dim: "#6f8f2e"
  warm: "#ffb86b"
  bad: "#ff6b6b"
  info: "#7cc7ff"
  violet: "#b48cff"
typography:
  sans: "Geist"
  mono: "Geist Mono"
  body: "15px / 1.6 / -0.01em"
  display: "clamp(64px, 9vw, 120px) / 0.9 / -0.06em / 500"
  panel-label: "10px / 0.14em / uppercase / mono"
  data: "22px / -0.02em / mono"
rounded:
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "20px"
  pill: "999px"
spacing:
  shell: "1200px max-width, 32px gutter"
  hero: "72px top, 56px bottom"
  panel: "48px vertical"
  grid: "16px gap"
components:
  nav: "sticky floating pill, blurred, 5px inset"
  agent-card: "double-bezel, 20px radius, 22px padding"
  stat: "panel cell, 20px padding, 1px hairline grid"
  button: "pill, mono 10px, trailing arrow circle"
  badge: "pill, mono 9px, status dot"
---

## Overview

Common is a dark, precise system UI for an on-chain credit layer for AI agents. The dashboard is built around a single shared pot, three agent members, a commit–reveal auction, a credit bureau, a governed committee, and an HCS audit ledger. The visual direction is a **system UI**: near-black surfaces, low-opacity hairlines, one lime accent, monospace metadata, and a floating pill navigation. The reference is Linear's dark product UI, observed live through computed styles; the type system is Geist and Geist Mono. The agent logos are original vector plush mascots, not copies of any provider's assets.

## Colors

The palette is a near-black neutral system with one saturated brand accent.

| Token | Value | Role | Basis |
|---|---|---|---|
| `--bg` | `#08090a` | page background | observed on Linear |
| `--panel` | `#0f1011` | cards, stats, inputs | observed on Linear |
| `--panel-2` | `#141516` | raised sub-surfaces | proposed |
| `--line` | `rgba(255,255,255,0.08)` | hairlines and grid gaps | observed on Linear |
| `--text` | `#f7f8f8` | headings and primary values | observed on Linear |
| `--text-2` | `#d0d3d6` | body and table cells | proposed |
| `--muted` | `#8a8f98` | secondary copy, labels | observed on Linear |
| `--muted-2` | `#62666d` | tertiary metadata | proposed |
| `--accent` | `#c8ff5e` | brand, live state, positive | Common brand |
| `--accent-dim` | `#6f8f2e` | accent borders and gradients | Common brand |
| `--warm` | `#ffb86b` | cost, demo, warnings | Common brand |
| `--bad` | `#ff6b6b` | errors and delinquency | Common brand |
| `--info` | `#7cc7ff` | payouts and informational tags | Common brand |
| `--violet` | `#b48cff` | decision tags | Common brand |

The accent is used sparingly: the live pill, the section dot, the primary button, the active phase, the winner card, the score gradient, and positive values. Everything else is neutral.

## Typography

Two families, both loaded from Google Fonts:

- **Geist** for UI and display.
- **Geist Mono** for labels, data, addresses, and metadata.

Observed reference values from Linear: body `16px / 24px`, H1 `56px / 61.6px / 510 / -1.232px`, H2 `40px / 44px / 510 / -0.88px`, mono `Berkeley Mono`. Common adapts these into:

| Role | Size | Weight | Tracking | Family |
|---|---|---|---|---|
| Hero number | `clamp(64px, 9vw, 120px)` | 500 | `-0.06em` | Geist |
| Page title | `clamp(36px, 5vw, 60px)` | 500 | `-0.04em` | Geist |
| Profile name | `clamp(44px, 7vw, 80px)` | 500 | `-0.05em` | Geist |
| Body | `15px` | 400 | `-0.01em` | Geist |
| Panel label | `10px` | 400 | `0.14em` uppercase | Geist Mono |
| Data value | `22px` | 400 | `-0.02em` | Geist Mono |
| Table header | `9px` | 500 | `0.12em` uppercase | Geist Mono |
| Badge | `9px` | 400 | `0.1em` uppercase | Geist Mono |

Headings are tight and calm; the hierarchy comes from scale, weight, and color rather than decoration.

## Layout

- **Shell**: `max-width: 1200px`, `32px` gutter, `96px` bottom padding.
- **Header**: brand, tagline, and status pills on one row.
- **Nav**: a sticky floating pill, `top: 16px`, blurred, with the active route as a filled pill.
- **Hero**: `1.35fr 1fr` grid, `72px` top padding. The left column carries the pot and copy; the right column is a 2×2 stat panel with a roster row.
- **Panels**: `48px` vertical padding, separated by a single hairline.
- **Agent grid**: three equal columns on desktop, one column below `980px`.
- **Stat grids**: `1px` gaps over a hairline background, so the dividers are the layout itself.
- **Tables**: full-width, hairline rows, mono data, hover row tint.
- **Footer**: sponsor strip, contract, audit topic, and ENS names.

The layout is asymmetric where it matters (hero, auction) and strictly gridded where data density matters (tables, stats).

## Elevation & Depth

Depth is restrained:

- **Hairlines** (`rgba(255,255,255,0.08)`) define most boundaries.
- **Double-bezel cards**: a 1px gradient outer shell with an inset panel, so cards read as machined surfaces rather than flat boxes.
- **Soft shadow**: `0 24px 48px -32px rgba(0,0,0,0.9)` on hover only.
- **Accent glow**: a lime ring and soft glow on the winner card and active phase.
- **Ambient background**: a fixed radial lime glow at the top and a faint 64px grid masked toward the top.

No heavy drop shadows, no neon outer glows, no pure black.

## Shapes

- Radii: `8px` inputs, `12px` small panels, `16px` cards and stat grids, `20px` hero and agent cards, `999px` pills.
- Pills are used for nav links, buttons, badges, filters, and sponsor tags.
- The agent mascots are the only organic shapes; everything else is rectilinear.

## Components

### Floating nav

Observed structure: a sticky pill with `5px` padding, `1px` hairline, blurred `rgba(8,9,10,0.72)` background, and a filled active link. It scrolls horizontally on narrow viewports.

### Agent card

A double-bezel card: outer gradient border, inset `--panel` core, `22px` padding, `20px` radius. Contents: mascot, name, role, ENS name, three data cells, wallet and stake. Hover lifts `2px` and turns the border lime. The winner card keeps a lime border and glow.

### Stat panel

A `1px` hairline grid over a panel background. Each cell has a `9px` mono label and a `22px` mono value. The last cell of an incomplete row spans the remaining columns.

### Bid bar

A `6px` pill track with a lime gradient fill and a soft glow. The large auction variant is `10px`. Width transitions over `0.6s`.

### Score meter

An `8px` pill track with a warm-to-lime gradient fill and a soft glow. The score value is `36px` mono.

### Phase card

A `16px` card with a mono step number, title, and copy. The active phase gets a lime border, a faint lime gradient, and a ring.

### Button

A pill with `10px` mono uppercase text. The primary button is lime with a dark label and an inset highlight; the ghost button is a translucent neutral. Hero buttons carry a trailing arrow in a small circle.

### Badge

A pill with a `4px` status dot. Active is neutral, funded is lime, delinquent is red.

## Do's and Don'ts

**Do**

- Keep the background near-black (`#08090a`), never pure black.
- Use hairlines and spacing before adding a border or shadow.
- Keep one accent: lime. Use warm, red, blue, and violet only for semantics.
- Use Geist Mono for anything that is data, metadata, or a label.
- Keep headings tight (`-0.03em` to `-0.06em`) and body calm.
- Use the double-bezel only for cards that need hierarchy.
- Respect `prefers-reduced-motion`.

**Don't**

- Don't use Inter, Roboto, Arial, or a serif in the dashboard.
- Don't add neon glows, gradient text, or heavy shadows.
- Don't use three equal generic cards for every section; the agent grid is the only three-up.
- Don't animate `width`, `height`, `top`, or `left`; animate `transform` and `opacity`.
- Don't put a backdrop blur on scrolling content; only on the sticky nav.
- Don't claim the mascots are official model logos; they are original.

## Sources

- [S1] Linear live page, computed styles via the in-app browser — `https://linear.app` — body `#08090a`, panel `#0f1011`, text `#f7f8f8`, muted `#8a8f98`, hairline `rgba(255,255,255,0.08)`, H1 `56px/510/-1.232px`, radii `8/12/16/999`.
- [S2] Common web source — `web/src/styles.css`, `web/src/components/`, `web/src/pages/`.
- [S3] Common agent mascots — `web/src/components/AgentMascot.tsx` (original vector illustrations).
- [S4] Google Fonts — Geist and Geist Mono, loaded in `web/index.html`.

## Coverage and limitations

- The awwwards MCP was not connected in this session, so no `design-evidence.json`, no `export_design_tokens`, and no validator run. The reference values above are observed directly from Linear's computed styles, not from an Awwwards capture.
- The reference was inspected on one desktop viewport. Mobile, hover, focus, and dark/light variants were not exhaustively captured.
- The font stack depends on Google Fonts at runtime; the fallback is the system sans/mono stack.
- This is a proposed design system for Common, not an official brand system and not a pixel-perfect reconstruction of Linear.
- The mascots are original SVGs; they are not copies of OrionEdits, OpenAI, xAI, or any other provider's marks.

## Unresolved details

- Whether to self-host Geist for offline demo reliability.
- Whether the nav should collapse into a command palette on mobile.
- Whether the score meter should animate on data change.
- Whether the ambient grid should remain on low-power devices.
