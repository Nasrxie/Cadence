---
name: "Cadence — Tactile Editorial Minimalism"
description: "Calm, high-craft mobile habit tracking design system inspired by Braun industrial design, Things 3, Linear, and Oura."
---

## Overview

Cadence is a calm, editorial-minimalist habit tracker built around **Momentum Dynamics** rather than brittle binary streaks. The visual language—**Tactile Editorial Minimalism**—pairs warm archival paper surfaces in Light Mode (`Warm Alabaster`) and deep matte neutrals in Dark Mode (`Matte Obsidian`) with crisp `1px` hairline borders, generous negative space, and deliberate typographic contrast between editorial serif moments, clean geometric sans UI, and tabular monospace telemetry.

## Colors

Cadence uses an adaptive dual color system that shifts smoothly between **Warm Alabaster** (Light Mode, default) and **Matte Obsidian** (Dark Mode).

- **Signal (`warm-terracotta` / `signal`):** `#C85A32` (Light) / `#DF6E45` (Dark) — Momentum arcs, active fills, primary progress indicators, and tactile completion states.
- **Calm (`deep-sage` / `calm`):** `#4A6B5D` (Light) / `#6B9483` (Dark) — Rest days, shielded pauses, flow state indicators, and intact restraint boundaries.
- **Caution (`subtle-amber` / `caution`):** `#C48A3B` (Light) / `#D69D4E` (Dark) — Friction warnings, heavy effort tags, and gentle slip reflections.
- **Primary Action (`primary`):** Uses `primary-40` (`#A23E18`) in Light Mode with `#FFFFFF` ink for WCAG AA button contrast, and `#DF6E45` with `#1D1C16` ink in Dark Mode.
- **Never** use generic purple/blue gradients, neon traffic-light red/green checkboxes, or pure `#000000` backgrounds.

```yaml
colors:
  warm-terracotta: "#C85A32"
  deep-sage: "#4A6B5D"
  subtle-amber: "#C48A3B"
  primary-10: "#390C00"
  primary-40: "#A23E18"
  primary-90: "#FFDBCF"
  primary-95: "#FFEDE8"
  secondary-20: "#15362A"
  secondary-40: "#446557"
  secondary-90: "#C6EBD9"
  secondary-95: "#D4F9E7"
  tertiary-40: "#845402"
  tertiary-90: "#FFDDB7"
  tertiary-95: "#FFEEDE"
  neutral-10: "#1D1C16"
  neutral-90: "#E7E2D9"
  neutral-95: "#F5F0E7"
  light:
    surface: "#F7F6F2"
    on-surface: "#171614"
    surface-card: "#FFFFFF"
    on-surface-card: "#171614"
    surface-well: "#EFECE6"
    on-surface-well: "#171614"
    primary: "#A23E18"
    on-primary: "#FFFFFF"
    secondary: "#4A6B5D"
    on-secondary: "#FFFFFF"
    signal: "#C85A32"
    calm: "#4A6B5D"
    caution: "#C48A3B"
    ink-secondary: "#6F6C65"
    ink-muted: "#A6A29A"
    outline: "#E3E0D8"
  dark:
    surface: "#0D0D0C"
    on-surface: "#F3F1EB"
    surface-card: "#161614"
    on-surface-card: "#F3F1EB"
    surface-well: "#1F1F1C"
    on-surface-well: "#F3F1EB"
    primary: "#DF6E45"
    on-primary: "#1D1C16"
    secondary: "#6B9483"
    on-secondary: "#0D0D0C"
    signal: "#DF6E45"
    calm: "#6B9483"
    caution: "#D69D4E"
    ink-secondary: "#8F8C84"
    ink-muted: "#55534E"
    outline: "#262522"
```

## Typography

Three Google Font families establish clear editorial, functional, and telemetry roles (with **Cormorant Garamond** replacing `Instrument Serif` when the **Manor Nocturne** theme is active):
- **Display / Editorial (`Instrument Serif` / `Cormorant Garamond`):** Used sparingly for the greeting, active date header, and milestone callouts to bring warmth and human presence.
- **Primary UI Sans (`Plus Jakarta Sans`):** Clean, legible geometric sans with tight tracking (`-0.015em`) on headings and crisp hierarchy on cards and controls.
- **Telemetry & Measurements (`JetBrains Mono`):** Enforced with `font-variant-numeric: tabular-nums` on every number, timer, percentage, momentum score, and calendar date so digits never jitter during live updates.

Icons use crisp `1.5px` stroke inline SVGs (Lucide-style) rather than icon fonts or emojis.

```yaml
typography:
  display-lg:
    fontFamily: "Instrument Serif"
    fontSize: 40px
    fontWeight: 400
    lineHeight: 44px
    letterSpacing: -0.5px
  display-lg-mobile:
    fontFamily: "Instrument Serif"
    fontSize: 32px
    fontWeight: 400
    lineHeight: 36px
    letterSpacing: -0.4px
  display-manor:
    fontFamily: "Cormorant Garamond"
    fontSize: 40px
    fontWeight: 500
    lineHeight: 44px
    letterSpacing: -0.8px
  display-manor-mobile:
    fontFamily: "Cormorant Garamond"
    fontSize: 32px
    fontWeight: 500
    lineHeight: 36px
    letterSpacing: -0.64px
  headline-lg:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 24px
    fontWeight: 600
    lineHeight: 30px
    letterSpacing: -0.36px
  headline-md:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: -0.27px
  title-sm:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 15px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: -0.15px
  body-md:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  body-sm:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 12px
    fontWeight: 400
    lineHeight: 16px
    letterSpacing: 0px
  label-md:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 16px
    letterSpacing: 0.2px
  label-sm:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 11px
    fontWeight: 600
    lineHeight: 14px
    letterSpacing: 0.6px
  mono-lg:
    fontFamily: "JetBrains Mono"
    fontSize: 22px
    fontWeight: 500
    lineHeight: 28px
    letterSpacing: -0.4px
  mono-md:
    fontFamily: "JetBrains Mono"
    fontSize: 14px
    fontWeight: 500
    lineHeight: 20px
    letterSpacing: -0.2px
  mono-sm:
    fontFamily: "JetBrains Mono"
    fontSize: 11px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0px
```

## Layout & Spacing

Mobile-first single-column layout (`390px` mobile frame, expanding cleanly up to `760px` for Today and `1040px` for Dynamics on larger screens). Uses a strict `4px` / `8px` spacing scale with generous breathing room (`20px` outer page margin, `20px–24px` card padding, `12px–16px` card gaps, and `96px` bottom clearance for the floating dock).

```yaml
spacing:
  xs: 4px
  sm: 8px
  md: 12px
  lg: 16px
  xl: 20px
  2xl: 24px
  3xl: 32px
  section: 40px
```

## Elevation & Depth

Hierarchy is established through subtle tonal luminance shifts (`surface` → `surface-well` → `surface-card`) and crisp `1px` hairline borders (`rgba(23, 22, 20, 0.08)` in Light Mode, `rgba(244, 242, 236, 0.08)` in Dark Mode). Heavy drop shadows are forbidden; only the floating bottom dock and modal overlays use a soft, low-opacity ambient shadow paired with `backdrop-blur-md`.

## Shapes

Precision industrial radii: cards use `16px` (`lg`), nested wells and inner controls use `12px` (`md`), micro-steppers and badges use `8px` (`DEFAULT`), and floating docks, phase pills, and progress rings use `9999px` (`full`).

```yaml
rounded:
  sm: 4px
  DEFAULT: 8px
  md: 12px
  lg: 16px
  xl: 20px
  full: 9999px
```

## Motion & Micro-interaction

Motion is physical, purposeful, and immediate. Tactile interactions (hold-to-complete, horizontal scrubbers, steppers) respond with crisp spring physics; layout expansions and shared-element dock highlights glide smoothly without overshoot; sheets decelerate smoothly into place. Respect `prefers-reduced-motion` and animate only `transform`, `opacity`, and color.

```yaml
motion:
  tactile-snap:
    duration: 180ms
    delay: 0ms
    timingFunction: cubic-bezier(0.22, 1, 0.36, 1)
  card-expand:
    duration: 280ms
    delay: 0ms
    timingFunction: cubic-bezier(0.22, 1, 0.36, 1)
  sheet-enter:
    duration: 350ms
    delay: 0ms
    timingFunction: cubic-bezier(0.22, 1, 0.36, 1)
```

## Voice & Content Strategy

- **Tone:** Calm, observational, non-judgmental, human. Never guilt-inducing, never overly bubbly or gamified.
- **Terminology:** Use *Momentum*, *Ritual*, *Rest Day*, *Friction* (`Flow`, `Steady`, `Heavy`), *Intact*, and *Slip*. Avoid *Streak*, *Failed*, *Broken*, or *Scorecard*.
- **Capitalisation:** Sentence case for habit titles, reflections, and actions; uppercase `11px` tracked labels for time-of-day section headers (`MORNING`, `MIDDAY`, `EVENING`, `ANYTIME`).
- **Numbers:** Always `tabular-nums` in `JetBrains Mono` with 1 decimal place for Momentum (`91.4`) and clean units (`1.6 / 2.5 L`, `90m`).

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Modal** → `@components/modal.html` — `modal-standard`, `modal-alert`, `modal-drawer`
- **Tabs** → `@components/tabs.html` — `tabs-horizontal`, `tabs-with-icon`
