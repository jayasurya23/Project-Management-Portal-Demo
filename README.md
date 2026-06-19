# Cadence — PMO Workspace (interactive demo)

A project-management workspace for engineering teams: capture meeting minutes,
track rolling action items, plan next-week agendas, balance team capacity on a
resource-loaded timeline, and build versioned project-schedule proposals.

> **This is a fully interactive, front-end-only demo.** It runs entirely in your
> browser against an in-memory mock backend seeded with **fictional** companies,
> people, and projects — no server, no sign-in, nothing leaves your machine. Your
> edits persist in `localStorage`; use **Reset demo data** to start over.

**▶ Live demo:** https://jayasurya23.github.io/Project-Management-Portal-Demo/

## What to try

- **Home** — personalized briefing, open-action and risk rollups across portfolios.
- **Timeline** — a resource-loaded capacity Gantt. Toggle *By engineer* / *By project*,
  drag bars to move/resize/reassign, and open **📋 From a proposal** to drag a
  proposal's engineering milestones straight onto an engineer.
- **Proposals** — an editable, versioned project-schedule builder (drag-reorder,
  milestones, pricing, split-deposit) that projects into the Timeline.
- **Capture → Review → Actions → Next Agenda → History** — the weekly meeting loop,
  with "AI parse" of free-text notes (canned in the demo), rolling action tracking,
  and one-click next-agenda drafting.

## What's real vs. mocked

| Real (works live in the demo) | Mocked / stubbed |
|---|---|
| All CRUD: clients, portfolios, meetings, actions, notes, timeline, proposals | OpenAI note/schedule parsing → canned realistic results |
| Dashboards, search, rolling action log, capacity math | Server-rendered PDF/Word/Excel → bundled sample document |
| Drag-and-drop timeline + proposal editing | Microsoft 365 (calendar, Planner, directory, email) |

## Tech

React + TypeScript + Vite, Tailwind CSS, React Router, dnd-kit, date-fns. The same
codebase runs against a FastAPI + SQLAlchemy + PostgreSQL backend with Microsoft
Entra ID SSO in production; this build swaps the API client onto an in-browser mock
(`src/demo/`) via the `VITE_DEMO` flag.

## Run locally

```bash
npm install
npm run dev:demo      # http://localhost:5174  (in-browser mock backend)
npm run build:demo    # static build into dist/ for GitHub Pages
```

---

*Companies, names, and projects in this demo are fictional and used for
illustration only.*
