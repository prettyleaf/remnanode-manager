---
version: 1
slug: "web-src"
primary_target: "web/src"
related_targets: []
---

# Surface: Remnanode Manager web UI (all authenticated screens + login)

Mode: Operate. Scope: replacement visual world for the whole web app (web/src), pinned by the user: "match Beszel (henrygd/beszel, MIT) as closely as possible", typography included.

Audience/job: Remnawave admin with 10–50 nodes; equally (a) triage on a phone after a Telegram alert, (b) desktop monitoring tab. Must see down / at-risk / manager-disabled at one glance and override.

Confirmed structure (2026-12-09):
- Overview and Nodes merge into one home screen, like Beszel's "All Systems": state banners on top, the manager-disabled hosts card when non-empty, then one "All nodes" table card (filter, view menu: table/grid, status filter, sort, visible fields; meters for traffic and online; exclude toggle; grid view default on narrow screens). /nodes redirects to home.
- Navigation as Beszel: floating top navbar card (wordmark, Search Ctrl+K button, icon-only section links with tooltips, theme toggle, user menu, "Check now" outline button). Command palette (cmdk) over nodes, hosts, sections and actions. Mobile: theme + search + menu dropdown.

## Direction contract

THESIS: A Beszel-grade monitoring hub: one calm, dense table of every node is the product; everything else is a quiet card around it. Refuses the sidebar-admin-template arrangement (left rail, stat tiles, scattered cards).

OWN-WORLD: Beszel's palette verbatim: warm off-white ground hsl(30 8% 98%) with white cards and warm hairlines hsl(30 8% 85%); dark ground hsl(220 5.5% 9%) with cards hsl(220 5.5% 10.5%) and borders hsl(220 3% 17%). Green hsl(140 50% 48%) / yellow-500 / red-500 status dots (size-2), flat rectangular meters (h-[1em], rounded-sm, bg-muted) with % at left. Inter variable, one family. Radius 0.8rem cards, rounded-md controls, h-10 inputs/buttons, ghost icon buttons. Table header tinted --table-header, sortable ghost header buttons with icon + label + ArrowUpDown. Own wordmark (no Beszel logo).

STORY: The admin opens the page, reads the banner (if any) for what the manager did, scans the node table by dot colour, sorts or filters, and acts (enable host, exclude node) without leaving the screen.

FIRST VIEWPORT: container max 1500px. Row 1: navbar card h-16 (wordmark left, Search ⌘K outline button, icon links right, "Check now" outline). Row 2: alert banners (panel error / dry run / automation off / managed hosts count) as Beszel's alert banner. Row 3: managed hosts card (only if any). Row 4: "All nodes" card: title + description left, filter input + view menu (Settings2) right; table with columns Node (dot + flag + name), Online (number + usual meter), Traffic (meter vs limit with threshold), Since, Hosts, Exclude. Footer: Remnawave panel status (dot + version) on the left; GitHub · version link, update notice in yellow, right-aligned. The navbar carries nothing Beszel's does not.

FORM: Beszel hub, pinned by the user ("максимально как Beszel"); a pinned direction beats the roll, so concept-seed was deliberately not run. Position 1 of 1. seed: none (roll skipped: user-pinned direction; `concept-seed --check-seed none` exits 0)

Signature move: the Beszel meter cell, a flat filled bar whose colour is the state (green/yellow/red), used for traffic vs limit and online vs usual level, so a glance down one column finds the sick node.

Motion: 150–200ms colour/opacity transitions only; ping animation on the status dot only for alarms (a node down, a host about to be disabled, a suspected block), never on healthy state; no page-load choreography.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
