---
name: Remnanode Manager
description: A Beszel-grade monitoring hub for Remnawave nodes and the hosts the manager disables and restores.
colors:
  ground: "hsl(30 8% 98%)"
  ink: "hsl(30 0% 10%)"
  card: "hsl(30 0% 100%)"
  primary: "hsl(240 5.88% 10%)"
  primary-foreground: "hsl(30 0% 100%)"
  secondary: "hsl(240 4.76% 95.88%)"
  muted: "hsl(26 6% 94%)"
  muted-foreground: "hsl(24 2.79% 35.1%)"
  accent: "hsl(20 23.08% 94%)"
  border: "hsl(30 8.11% 85.49%)"
  input: "hsl(30 4.29% 72.55%)"
  ring: "hsl(30 3.97% 49.41%)"
  table-header: "hsl(225 6% 97%)"
  destructive: "hsl(0 66% 53%)"
  state-green: "hsl(140 50% 48%)"
  state-yellow: "oklch(79.5% 0.184 86.047)"
  state-red: "oklch(63.7% 0.237 25.331)"
  dark-ground: "hsl(220 5.5% 9%)"
  dark-card: "hsl(220 5.5% 10.5%)"
  dark-ink: "hsl(220 2% 97%)"
  dark-primary: "hsl(220 2% 96%)"
  dark-muted: "hsl(220 6% 16%)"
  dark-muted-foreground: "hsl(220 4% 67%)"
  dark-accent: "hsl(220 5% 15.5%)"
  dark-border: "hsl(220 3% 17%)"
  dark-input: "hsl(220 4% 22%)"
  dark-table-header: "hsl(220 6% 13%)"
  dark-destructive: "hsl(0 62% 46%)"
typography:
  title:
    fontFamily: "TwemojiCountryFlags, Inter Variable, Inter, system-ui, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 600
    lineHeight: 1
    letterSpacing: "-0.025em"
  headline:
    fontFamily: "TwemojiCountryFlags, Inter Variable, Inter, system-ui, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 500
    lineHeight: 1.4
  dialog-title:
    fontFamily: "TwemojiCountryFlags, Inter Variable, Inter, system-ui, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 600
    lineHeight: 1
    letterSpacing: "-0.025em"
  body:
    fontFamily: "TwemojiCountryFlags, Inter Variable, Inter, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.43
  label:
    fontFamily: "TwemojiCountryFlags, Inter Variable, Inter, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: 1.33
  mono:
    fontFamily: "ui-monospace, SFMono-Regular, SF Mono, Menlo, Consolas, monospace"
    fontSize: "0.8125rem"
    fontWeight: 400
rounded:
  sm: "calc(0.8rem - 4px)"
  md: "calc(0.8rem - 2px)"
  lg: "0.8rem"
  xl: "calc(0.8rem + 4px)"
  full: "9999px"
spacing:
  hair: "4px"
  tight: "8px"
  row: "12px"
  gutter: "16px"
  card-inset: "24px"
  container: "1500px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.primary-foreground}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
    height: "40px"
  button-outline:
    backgroundColor: "{colors.ground}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
    height: "40px"
  button-outline-hover:
    backgroundColor: "{colors.accent}"
  button-ghost:
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    size: "40px"
  button-ghost-hover:
    backgroundColor: "{colors.accent}"
  input:
    backgroundColor: "{colors.ground}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "8px 12px"
    height: "40px"
  card:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
    padding: "24px"
  navbar:
    backgroundColor: "{colors.card}"
    rounded: "{rounded.md}"
    padding: "0 24px"
    height: "64px"
  table-header:
    backgroundColor: "{colors.table-header}"
    textColor: "{colors.muted-foreground}"
    height: "48px"
  table-cell:
    padding: "16px"
  meter-track:
    backgroundColor: "{colors.muted}"
    rounded: "{rounded.sm}"
    height: "1em"
  meter-fill-green:
    backgroundColor: "{colors.state-green}"
  meter-fill-yellow:
    backgroundColor: "{colors.state-yellow}"
  meter-fill-red:
    backgroundColor: "{colors.state-red}"
  status-dot:
    rounded: "{rounded.full}"
    size: "8px"
  badge:
    rounded: "{rounded.full}"
    padding: "2px 10px"
    typography: "{typography.label}"
  tooltip:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "6px 12px"
---

# Design System: Remnanode Manager

## Overview

**Creative North Star: "The Quiet Hub"**

The visual language is a faithful adaptation of [Beszel](https://github.com/henrygd/beszel) by henrygd (MIT): its palette, radii, card and table vocabulary, state dots and meter cells. The product's own contribution is the wordmark and the node/host semantics layered onto that vocabulary. Credit Beszel wherever this system is described or extended.

One calm, dense table of every node is the product; everything else is a quiet card around it. The page is a centred column (max 1500px) holding a floating navbar card, optional alert banners, and one large card per concern, each with a bordered table inside. Colour is almost absent: warm off-white ground and white cards in light mode, graphite ground and a barely lifted card in dark mode, with green, yellow and red reserved for state. A glance down one column finds the sick node because nothing else on the screen competes with those three hues.

Density is that of a monitoring tool, not a marketing page: 14px body, 40px controls, 48px header rows, tabular numerals in every number column. Motion is restrained to short colour and opacity changes; the only looping animation is a ping on a status dot that marks an alarm. There is no sidebar, no stat-tile row, no scattered dashboard cards.

**Key Characteristics:**
- Beszel's palette verbatim, light and dark, with state colour as the only chroma.
- One family (Inter Variable) at every role; Twemoji country flags via unicode-range only.
- Floating navbar card, then one big card per page with a bordered, tinted-header table inside.
- The flat state-coloured meter as the signature cell for traffic vs limit and online vs usual.
- Hairline borders and an extra-small shadow; depth comes from tone, not lift.

## Colors

A near-neutral warm ground and graphite dark mode, carried entirely by tone, with three state hues doing all the signalling.

### Primary
- **Graphite Ink** (`primary`): filled buttons, the checked switch track, link text, and the faded "paused" state (primary at 40%) for disabled or excluded nodes. In dark mode it inverts to **Pale Ink** (`dark-primary`).

### Neutral
- **Warm Paper Ground** (`ground`): page background, input and outline-button fill. Dark: **Graphite Ground** (`dark-ground`).
- **White Card** (`card`): navbar, page cards, dialogs, command palette, tooltips and popovers. Dark: **Lifted Graphite** (`dark-card`), only 1.5% lighter than the ground.
- **Near-Black Ink** (`ink`): body text. Dark: `dark-ink`.
- **Warm Stone Muted** (`muted`) with **Stone Text** (`muted-foreground`): meter tracks, tab rails, kbd chips, secondary text, descriptions, table header labels.
- **Rose Linen Accent** (`accent`): hover and active fill of ghost and outline buttons (applied at 70% light, 50% dark), the active nav icon and the active sort header.
- **Warm Hairline** (`border`): card borders (at 60%), table container borders, row dividers. Dark: `dark-border`.
- **Field Stroke** (`input`): the unchecked switch track. **Focus Stone** (`ring`): 2px focus ring with 2px offset on every interactive element.
- **Cool Header Tint** (`table-header`): the tinted band behind every table header. Dark: `dark-table-header`.

### State
- **Beszel Green** (`state-green`, hsl 140 50% 48%, from a full 50-950 ramp overriding Tailwind's green): up, healthy, within limit.
- **Signal Yellow** (`state-yellow`, Tailwind yellow-500): degraded, at risk, dry run, user drop, traffic within 10 points of its threshold, the footer update notice.
- **Alarm Red** (`state-red`, Tailwind red-500): down, over limit, users blocked, disabled by the manager.
- **Destructive** (`destructive`): destructive buttons and the panel-error alert, distinct from the state red.
- Sky blue (Tailwind sky-500) appears only as the "info" level dot in the event journal; it is not a node or host state.

### Named Rules
**The Three Lights Rule.** Green, yellow and red are the only state colours, and they are spent only on state: dots, meter fills, state badges, alert banners and state text. Nothing decorative is ever green, yellow or red.

**The Paused Is Faded Rule.** An excluded, disabled or unknown thing is shown in primary at 40% opacity, never in a fourth hue.

## Typography

**Display Font:** none; there is no display face.
**Body Font:** Inter Variable (self-hosted via @fontsource-variable/inter), with Inter and system-ui fallbacks; TwemojiCountryFlags precedes it in the stack but covers only the regional-indicator range (U+1F1E6-1F1FF) so Windows renders real flags.
**Label/Mono Font:** system monospace stack, only for kbd hints and build/version facts.

**Character:** One sober grotesque at four sizes. Hierarchy comes from weight and muted colour, not from size jumps or a second family.

### Hierarchy
- **Title** (600, 1.4rem on mobile / 1.5rem from sm, line-height 1, tracking-tight): card and page titles ("All nodes"), always followed by a muted 14px description line.
- **Headline** (500, 1.25rem): section headings inside Settings and the node sheet title.
- **Dialog Title** (600, 1.125rem, line-height 1, tracking-tight): dialogs and alert dialogs.
- **Body** (400 or 500, 0.875rem): table cells, buttons (500), inputs, alerts, descriptions. Node names and row titles take 500.
- **Label** (400, 0.75rem): sub-lines under row titles, badge text (500 to 600), footer, meter footnotes.
- **Wordmark** (700 + 500 muted, 1.05rem / 1.125rem from md, tracking-tight): "remnanode" bold, "manager" medium in muted ink, baseline-aligned.

### Named Rules
**The One Family Rule.** Inter Variable is the only text face. Monospace is allowed only for literal machine strings (versions, commits, key hints).

**The Tabular Rule.** Every number that sits in a column or next to a meter uses tabular numerals.

## Layout

A single centred container (max-width 1500px, 16px side padding) with `scrollbar-gutter: stable`. Pages stack vertically with a 16px gap: navbar card (16px margin above and below, 56px tall on mobile, 64px from md), alert banners, an optional managed-hosts card, then the main card. Cards use 20px/12px insets on mobile and 24px from sm; the title block sits flush above the table with 12-16px between. The table container bleeds to the card's inner edge, scrolls horizontally on overflow, and keeps its header sticky.

Responsive behaviour is by hiding, not by reflowing: secondary columns drop out at sm, md and lg; navbar links collapse into a theme toggle, search icon and one menu dropdown below md. The node list switches to a grid of node cards (1 / 2 / 3 columns at base / sm / lg), the default on narrow screens. Extra breakpoints exist at 26.6rem (xs) and 53rem (md-lg).

The footer is a single 12px line at 80% opacity: Remnawave panel status (small dot + version) on the left; GitHub, version and, when present, a yellow update notice on the right, separated by short vertical hairlines.

## Elevation & Depth

The system is flat with tonal layering: cards differ from the ground by tone and a 60% hairline, and carry only an extra-small shadow. Larger shadows are reserved for things that float over the page.

### Shadow Vocabulary
- **Resting card** (`box-shadow: 0 1px 2px 0 rgb(0 0 0 / 0.05)`): navbar, page cards, the active tab.
- **Hover lift** (`box-shadow: 0 4px 6px -1px rgb(0 0 0 / 0.1), 0 2px 4px -2px rgb(0 0 0 / 0.1)`): node cards in grid view on hover, and select popovers.
- **Overlay** (`box-shadow: 0 10px 15px -3px rgb(0 0 0 / 0.1), 0 4px 6px -4px rgb(0 0 0 / 0.1)`): dropdown menus, dialogs, sheets, the unsaved-changes bar, the switch thumb.

Modal scrims are black at 40%.

### Named Rules
**The Flat Page Rule.** Nothing that lives in the page flow casts more than the extra-small shadow at rest.

## Shapes

Soft, consistent rounding derived from one radius (0.8rem): cards, alerts and dialogs take the full radius; buttons, inputs, the navbar, table containers, tooltips and menus take radius minus 2px; meters, tab triggers and small chips take radius minus 4px. Badges and status dots are full pills and circles. Borders are 1px hairlines; the node table header carries a 2px bottom rule. Tooltip arrows are small rotated squares with 2px corners and a border on two sides.

## Components

### Buttons
Quiet and compact; most buttons are outline or ghost.
- **Shape:** gently rounded (radius minus 2px), 40px tall by default; 36px (sm), 28px (xs), 44px (lg); icon buttons are 40px squares with 16px icons (nav icons 19px, stroke 1.75).
- **Primary:** graphite fill, white text, 500 weight, 16px side padding; hover drops to 90% opacity of the fill.
- **Outline:** hairline border on the ground colour; hover and open state fill with the accent at 70% (50% in dark). Used for "Check now", the search trigger, row actions ("Enable").
- **Ghost:** no fill; accent at 70% on hover, open and active (current nav item, active sort column).
- **States:** 150ms colour transitions; a press scales to 0.96 unless the button opens a menu; 2px ring with 2px offset on focus; disabled at 50% opacity.

### Badges
- **Style:** full pill, 12px text at 500-600 weight, 2px/10px padding, no border on tinted variants.
- **State:** success / warning / danger use the 200 tint with 800 text in light mode and the 500 colour at 15% with 400 text in dark; muted and outline variants for neutral facts.

### Cards / Containers
- **Corner Style:** full radius (0.8rem).
- **Background:** card colour; grid-view node cards are transparent with a muted 30% header strip.
- **Shadow Strategy:** resting card shadow; see Elevation.
- **Border:** hairline at 60%.
- **Internal Padding:** 24px (20px/12px on mobile), owned by header and content so tables bleed to the edge.

### Inputs / Fields
- **Style:** 40px tall, hairline border, ground-colour fill, radius minus 2px, 14px text, muted placeholder.
- **Focus:** 2px ring with 2px offset; no colour shift of the border.
- **Error / Disabled:** destructive border and a 20% (40% dark) destructive ring; disabled at 50% opacity.

### Tables
- Header band in the table-header tint, 48px tall, muted 500-weight labels. Sortable columns render as ghost buttons (36px tall) with a column icon, the label and an up-down arrow at 70% opacity; the active sort column holds the accent fill.
- Rows divided by 60% hairlines; hover tints with muted at 40% (20% dark); cells padded 16px (12px vertical in denser tables).
- The first cell leads with a status dot, then a country flag, then the name in 500 weight.

### Navigation
- A floating card: 64px tall, radius minus 2px, hairline at 60%, resting shadow. Wordmark left, outline search button with Ctrl/⌘ K kbd chips, then icon-only ghost links with tooltips, theme toggle, user menu and an outline "Check now" on the right.
- Mobile: theme toggle, search icon and one menu dropdown holding sections and actions.
- **Command palette** (cmdk): opens 18% from the top, max width 36rem, 48px input row, groups with muted 12px headings, 10px item padding. It appears and disappears instantly, with no zoom or fade on panel or scrim.

### Tooltips
Card-coloured bubble with a hairline border and arrow, 14px text; zero open delay, a 150ms fade/zoom only on the first delayed open.

### Alert Banners
Full-radius bordered strips (16px padding, 12px vertical in banners) with a 20px leading icon, a 500-weight title and a muted description. Default sits on the card colour; destructive and warning use the hue at 50% for the border and 5-6% for the fill.

### Status Dot
An 8px circle in green, yellow, red or faded primary (6px in the footer and badges). A ping ring (1.5s) is added only for alarms: down nodes, at-risk hosts and the block badge; it is hidden under reduced motion.

### Check Indicator
A 28px muted glyph beside the "All nodes" title that replaces written timers. Waiting: an 18px ring (2px stroke, track at 20%) whose arc fills toward the next scheduled check, gliding linearly between one-second ticks and remounting empty on each new cycle. Checking: the RefreshCw arrows spinning at 1.2s per turn, the same signal as the navbar "Check now" button. The two glyphs stay mounted and cross-fade with scale 0.25→1, opacity and a 4px blur over 300ms on cubic-bezier(0.2,0,0,1). Exact times live in the tooltip and aria-label; only the start of a check is announced to screen readers. A cycle counts as running while the snapshot's `nextCheckAt` is unchanged and either due or requested by hand.

### State Meter (signature)
The meter cell: a value label (min 36px wide, tabular) on the left and a flat bar on the right, 1em tall, radius minus 4px, on a muted track. The fill colour is the state: green, yellow, red, or faded primary when paused. Red and yellow fills never render below 8% so a collapse still reads as a coloured bar; a red meter also tints its track with red at 15%. An optional 1px marker at foreground 45% shows the threshold. Width changes animate over 300ms on the strong ease-out curve. Used for traffic vs limit (marker at the disable threshold) and online users vs the usual level (full bar at the usual level, so a drop reads as emptying). Label text turns yellow (700/400) or red (600/400, 500 weight) with the fill.

## Do's and Don'ts

### Do:
- **Do** credit Beszel (henrygd/beszel, MIT) as the source of the visual language when extending this system.
- **Do** put every new list in a bordered table inside one page card, with the tinted header and ghost sort buttons.
- **Do** express a quantity against a limit or a baseline with the state meter, keeping the 8% minimum for red and yellow fills.
- **Do** keep controls at 40px with radius minus 2px, and use outline or ghost buttons unless an action is the single primary on a dialog.
- **Do** use tabular numerals for every number in a column, meter label or footer version.
- **Do** keep transitions to 150-200ms colour and opacity changes; palettes and menus opened from the keyboard many times a day appear instantly.

### Don't:
- **Don't** use green, yellow or red for anything that is not state.
- **Don't** add a second type family, a display face, or eyebrow/kicker labels above titles; a title is followed by its muted description, never preceded by a label.
- **Don't** add a sidebar, stat-tile rows, or loose dashboard cards around the node table.
- **Don't** raise in-flow surfaces above the extra-small shadow; larger shadows belong to overlays.
- **Don't** add page-load choreography or looping animation beyond the alarm ping on a status dot.
- **Don't** use the Beszel logo; the product carries its own two-weight wordmark.
