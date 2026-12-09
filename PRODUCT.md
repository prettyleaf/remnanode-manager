# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Administrators of a self-hosted [Remnawave](https://github.com/remnawave) VPN panel who run roughly 10–50 nodes and their hosts. They use the manager in two equally common situations:

- **Incident triage, often on a phone.** A Telegram notification arrives; they open the UI to see which node or host is affected, why, and whether to act (re-enable a host, exclude a node).
- **Desktop monitoring.** A tab or second screen showing the state of every node and host at once, scanned for anything off.

## Product Purpose

A node checker for the Remnawave panel. When a node bound to a host goes down and stays down past a configured delay, the manager disables the host, and re-enables it once the node recovers. Success means clients are never routed to a dead node and the admin never has to babysit the panel.

## Positioning

It acts on the panel instead of only reporting: it disables and restores hosts itself, respects manual admin decisions, survives restarts (SQLite state), and protects against mass disabling when the panel itself is the problem.

## Operating Context

- Notifications arrive in Telegram (configurable events, chats, topics, templates, proxy); the UI is where the admin follows up.
- Runs as one static binary / Docker image behind a reverse proxy; single admin login.
- Pages: Overview (dashboard), Hosts, Nodes, Events (journal), Settings (panel connection, checker rules, traffic, blocking, Mihomo templates, Telegram, account).
- Interface languages RU and EN; themes System / Light / Dark (System follows the OS live).

## Capabilities and Constraints

- Node down detection (`isConnected = false`), with per-host policy "all nodes" or "any node", delay before disabling, delay before re-enabling.
- Traffic-based disabling at a % of the node's panel traffic limit; re-enable after reset.
- Blocking suspicion: node is connected but online users drop to a fraction of the hourly median; notify-only by default, optional delayed host disabling; hosts disabled for blocking are not auto-re-enabled.
- Mass-outage guard; test mode (journal + notifications only); per-node and per-host exclusions.
- Optional Mihomo / Stash / Clash template cleanup and restore.
- Build info chip (version, branch, commit, build time) that highlights when an update exists.
- Panel compatibility 2.7.x – 3.x.
- Frontend: React 19, Vite, Tailwind v4, shadcn/ui (radix), TanStack Query, react-router, sonner, lucide. Built into `internal/webui/dist` and embedded in the Go binary; no external CDNs at runtime.
- Terminology: **node** (нода) = a Remnawave node server; **host** (хост) = a panel host entry bound to nodes; "managed" = disabled by the manager.

## Brand Commitments

- Name: Remnanode Manager.
- Binding visual reference from the user (2026-12-09): **match Beszel (henrygd/beszel, MIT) as closely as possible**, including its typography; the previously bundled Ferrum Trio / Ferrum Mono fonts are to be dropped.

## Evidence on Hand

Real data comes only from the connected panel at runtime. No screenshots, testimonials, or metrics to cite. README.md is the source of truth for behavior.

## Product Principles

1. State first: the admin must see what is down, at risk, or disabled by the manager within one glance.
2. The manager acts; the UI explains why it acted and lets the admin override.
3. Never hide manual-decision boundaries: what the admin set by hand is visibly distinct from what the manager did.
4. Equal footing for a phone in an incident and a desktop in monitoring.
