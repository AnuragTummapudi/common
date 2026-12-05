---
version: alpha
name: Common
description: A light, playful credit layer for AI agents.
colors:
  bg: "#fafafa"
  panel: "#ffffff"
  panel-2: "#f6f6f7"
  ink: "#0f0f0f"
  muted: "rgba(15,15,15,0.6)"
  muted-2: "rgba(15,15,15,0.4)"
  line: "rgba(15,15,15,0.08)"
  accent: "#444ce7"
  accent-2: "#6c52e6"
  accent-soft: "#ecedfd"
  accent-lav: "#9aa0f7"
  cream: "#fdf1dc"
  warm: "#d98324"
  bad: "#d94a4a"
  info: "#3b82f6"
  dark: "#0b0b0c"
  dark-2: "#141416"
typography:
  sans: "Switzer"
  mono: "Geist Mono"
  serif: "Instrument Serif"
  body: "16px / 1.5 / -0.01em"
  hero: "clamp(72px, 10vw, 140px) / 0.88 / -0.065em / 500"
  page-title: "clamp(40px, 5vw, 64px) / 1.02 / -0.045em / 500"
  label: "10px / 0.12em / uppercase / mono"
  data: "22px / -0.02em / mono"
rounded:
  sm: "8px"
  md: "14px"
  lg: "18px"
  xl: "24px"
  pill: "999px"
spacing:
  shell: "1200px max-width, 32px gutter"
  hero: "80px top, 56px bottom"
  panel: "56px vertical"
  grid: "16px gap"
components:
  nav: "sticky white pill, blurred, active indigo pill"
  agent-card: "white 18px card, purple shadow, hover lift"
  hero-side: "lavender gradient shell, white stat cards"
  auction-band: "dark #0b0b0c band, indigo/lavender bars"
  button: "8px radius, 44px, indigo/white/dark"
  marquee: "50s linear infinite, edge-masked"
---

## Overview

Common is a light, playful credit layer for AI agents. The dashboard is built around a shared pot, three agent members, a commit–reveal auction, a credit bureau, a governed committee, and an HCS audit ledger. The visual system uses a warm off-white canvas, near-black ink, one indigo accent, lavender and cream surfaces, Switzer typography, 18–24px cards, purple-tinted shadows, and a dark contrast band. The agent logos are original vector plush mascots, not copies of any provider's assets.

## Colors

The palette is a light neutral system with one indigo accent and two supporting tints.

| Token | Value | Role | Basis |
|---|---|---|---|
| `--bg` | `#fafafa` | page canvas | observed in the reference |
| `--panel` | `#ffffff` | cards, tables, inputs | observed |
| `--panel-2` | `#f6f6f7` | table headers, stat shells | observed |
| `--ink` | `#0f0f0f` | headings and primary text | observed |
| `--muted` | `rgba(15,15,15,0.6)` | secondary copy | observed |
| `--muted-2` | `rgba(15,15,15,0.4)` | tertiary metadata | observed |
| `--line` | `rgba(15,15,15,0.08)` | hairlines and rings | observed |
| `--accent` | `#444ce7` | brand, active nav, primary CTA | observed |
| `--accent-2` | `#6c52e6` | secondary purple | observed |
| `--accent-soft` | `#ecedfd` | lavender surfaces | observed |
| `--accent-lav` | `#9aa0f7` | gradients and dark-band accents | observed |
| `--cream` | `#fdf1dc` | demo pill, warm surfaces | observed |
| `--warm` | `#d98324` | cost and warnings | proposed |
| `--bad` | `#d94a4a` | errors and delinquency | proposed |
| `--info` | `#3b82f6` | payouts and informational tags | proposed |
| `--dark` | `#0b0b0c` | auction band | observed |
| `--dark-2` | `#141416` | dark stat cards | observed |

The accent is used for the active nav pill, primary buttons, section dots, role labels, bid fills, score fills, and the dark-band glow. Lavender and cream are supporting surfaces, not competing accents.

## Typography

Three families:

- **Switzer** (Fontshare, 400/500/600) for UI and display.
- **Geist Mono** (Google Fonts, 400/500) for labels, data, addresses, and metadata.
- **Instrument Serif** italic (Google Fonts) reserved for editorial accents; not used in the dashboard chrome.

Observed reference values: body `16px / 24px`, H1 `38.27px / 42.86px / 500 / -1.72px` at a 722px viewport, H2 `34px / 35.7px / 500 / -1.36px`, H3 `12px / 600 / 0.72px`, small `11px / 500 / 0.44px`. Common adapts these into:

| Role | Size | Weight | Tracking | Family |
|---|---|---|---|---|
| Hero number | `clamp(72px, 10vw, 140px)` | 500 | `-0.065em` | Switzer |
| Page title | `clamp(40px, 5vw, 64px)` | 500 | `-0.045em` | Switzer |
| Profile name | `clamp(44px, 7vw, 80px)` | 500 | `-0.05em` | Switzer |
| Body | `16px` | 400 | `-0.01em` | Switzer |
| Panel label | `10px` | 500 | `0.12em` uppercase | Geist Mono |
| Data value | `22px` | 400 | `-0.02em` | Geist Mono |
| Table header | `9px` | 500 | `0.12em` uppercase | Geist Mono |
| Badge | `11px` | 600 | `-0.01em` | Switzer |

Headlines are tight and confident; the hierarchy comes from scale and weight, not decoration.

## Layout

- **Shell**: `max-width: 1200px`, `32px` gutter, `96px` bottom padding.
- **Header**: brand, tagline, and status pills on one row.
- **Nav**: a sticky white pill, `top: 16px`, blurred, with the active route as an indigo pill.
- **Hero**: `1.35fr 1fr` grid, `80px` top padding. The left column carries the pot and copy; the right column is a lavender shell holding four white stat cards and a roster card.
- **Marquee**: a full-width, edge-masked strip below the hero.
- **Panels**: `56px` vertical padding, separated by a hairline.
- **Agent grid**: three equal columns on desktop, one column below `980px`.
- **Auction band**: a dark `#0b0b0c` rounded band with a radial indigo glow, inserted between the members and activity sections.
- **Stat grids**: a `#f6f6f7` shell with `8px` padding and white cards inside.
- **Tables**: white cards with a `#f6f6f7` header row and hairline rows.
- **Footer**: sponsor pills, contract, audit topic, and ENS names.

The layout is asymmetric in the hero and auction, and strictly gridded in tables and stats.

## Elevation & Depth

- **Purple-tinted shadows**: `0 10px 30px rgba(30,20,90,0.07)` for cards, `0 18px 50px rgba(30,20,90,0.14)` for hover.
- **Hairline rings**: `0 0 0 1px rgba(15,15,15,0.06)` on white cards.
- **Dark band**: `0 24px 60px rgba(11,11,12,0.24)` with a radial indigo glow.
- **Buttons**: `0 1px 2px rgba(0,0,0,0.25), 0 4px 10px rgba(0,0,0,0.12)` for dark buttons; indigo glow for primary.
- **Ambient**: a fixed indigo radial at the top of the canvas and a cream radial at the top-right.

No heavy black shadows, no neon glows, no pure black.

## Shapes

- Radii: `8px` buttons and inputs, `14px` small cards, `18px` cards and tables, `24px` hero/auction shells, `999px` pills.
- Pills are used for nav links, badges, filters, status pills, and sponsor tags.
- The agent mascots are the only organic shapes; everything else is rectilinear.

## Components

### Floating nav

A sticky white pill with `5px` padding, a hairline ring, a blurred `rgba(255,255,255,0.82)` background, and an indigo active pill. It scrolls horizontally on narrow viewports with an edge fade.

### Agent card

A white `18px` card with a hairline ring and a purple-tinted shadow. Contents: mascot, name, role, ENS name, three data cells, wallet and stake. Hover lifts `4px` with a spring and deepens the shadow. The winner card gets an indigo ring and a lavender gradient.

### Hero side

A `24px` lavender-to-cream gradient shell with `8px` padding. Inside: four white stat cards and a white roster card with three floating mascots.

### Dark auction band

A `24px` `#0b0b0c` band with a radial indigo glow. The heading is white with a lavender dot; the note is `rgba(255,255,255,0.6)`; the bars are indigo-to-lavender on a `rgba(255,255,255,0.1)` track.

### Marquee

A full-width strip with a `50s` linear infinite track, duplicated content, and an edge mask. It pauses on hover.

### Button

An `8px` radius, `44px` tall button. Primary is indigo with a glow; ghost is white with a hairline; dark is `#0f0f0f`. Hover lifts `1px`; active scales `0.98`.

### Table

A white card with a `#f6f6f7` header row, `9px` mono uppercase headers, hairline rows, and an indigo-tinted hover.

### Phase card

A white `18px` card with a mono step number, title, and copy. The active phase gets a lavender gradient, an indigo ring, and a soft shadow.

## Do's and Don'ts

**Do**

- Keep the canvas `#fafafa`, never pure white for the page.
- Use one accent: indigo `#444CE7`. Lavender and cream are surfaces, not second accents.
- Use Switzer for UI and Geist Mono for data.
- Use purple-tinted shadows, not black ones.
- Use 18–24px radii for cards and 999px for pills.
- Use the dark band sparingly, for contrast.
- Respect `prefers-reduced-motion`.

**Don't**

- Don't use Inter, Roboto, Arial, or a serif in the dashboard chrome.
- Don't add neon glows, gradient text, or heavy black shadows.
- Don't use three equal generic cards for every section; the agent grid is the only three-up.
- Don't animate `width`, `height`, `top`, or `left`; animate `transform` and `opacity`.
- Don't put a backdrop blur on scrolling content; only on the sticky nav.
- Don't claim the mascots are official model logos; they are original.

## Sources

- [S1] Reference product UI, computed styles via the in-app browser — body `#fafafa`, ink `#0f0f0f`, accent `#444ce7`, lavender `#ecedfd`, cream `#fdf1dc`, Switzer, 14px cards, `0 10px 30px rgba(30,20,90,0.25)` shadow, `cubic-bezier(0.2,0.8,0.2,1)` transitions, 50s marquee, 36s orbit, 3.6s float.
- [S2] Common web source — `web/src/styles.css`, `web/src/components/`, `web/src/pages/`.
- [S3] Common agent mascots — `web/src/components/AgentMascot.tsx` (original vector illustrations).
- [S4] Fontshare Switzer and Google Fonts Geist, Geist Mono, Instrument Serif, loaded in `web/index.html`.

## Coverage and limitations

- The awwwards MCP was not connected in this session, so no `design-evidence.json`, no `export_design_tokens`, and no validator run. The reference values above are observed directly from the reference's computed styles, not from an Awwwards capture.
- The reference was inspected on one desktop viewport; Common was checked at 1440×900 and 390×844, but hover, focus, and dark/light variants were not exhaustively captured.
- The font stack depends on Fontshare and Google Fonts at runtime; the fallback is the system sans/mono stack.
- This is a proposed design system for Common, not an official brand system and not a pixel-perfect reconstruction of any reference.
- The mascots are original SVGs; they are not copies of any provider's marks.

## Unresolved details

- Whether to self-host Switzer and Geist for offline demo reliability.
- Whether the nav should collapse into a command palette on mobile.
- Whether the marquee should pause when off-screen.
- Whether the dark band should become a reusable section variant across more pages.
