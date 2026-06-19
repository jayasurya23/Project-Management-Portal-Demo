/**
 * In-browser axios adapter for the static demo. Installed onto `apiClient`
 * when VITE_DEMO=1 so every `/api/...` call is served from the local seeded
 * store (see ./store, ./seed) — there is NO backend.
 *
 * Plain-data endpoints are fully live (create/edit/delete persist to
 * localStorage). Server-only work (AI parse/summary, doc generation) returns
 * believable canned results so the UI flows end-to-end.
 */
import type {
  AxiosResponse,
  InternalAxiosRequestConfig,
} from "axios";
import { apiClient } from "@/lib/api";
import { db, save, nid } from "./store";
import { DEMO_BRAND } from "./flag";
import type {
  ActionItem,
  Agenda,
  Meeting,
  MeetingDetail,
  Note,
  ParsedMeeting,
  ProposalItemNode,
  ProposalListItem,
  TimelineAssignment,
  TimelineBoard,
} from "@/lib/types";

// ---------------------------------------------------------------------------
// Error + response plumbing
// ---------------------------------------------------------------------------
class DemoHttpError extends Error {
  constructor(public status: number, public detail: unknown) {
    super(typeof detail === "string" ? detail : "Demo error");
  }
}

function ok<T>(data: T, config: InternalAxiosRequestConfig): AxiosResponse<T> {
  return {
    data,
    status: 200,
    statusText: "OK",
    headers: {},
    config,
  };
}

// ---------------------------------------------------------------------------
// Request helpers
// ---------------------------------------------------------------------------
function parseBody(config: InternalAxiosRequestConfig): any {
  const d = config.data;
  if (d == null) return {};
  if (typeof d === "string") {
    try {
      return JSON.parse(d);
    } catch {
      return {};
    }
  }
  // FormData (multipart uploads) — expose appended fields + the File.
  if (typeof FormData !== "undefined" && d instanceof FormData) {
    const out: Record<string, any> = {};
    d.forEach((v, k) => {
      out[k] = v;
    });
    return out;
  }
  return d;
}
const qp = (config: InternalAxiosRequestConfig, key: string) =>
  (config.params ?? {})[key];

// ---------------------------------------------------------------------------
// Date helpers (mirror seed.ts)
// ---------------------------------------------------------------------------
function isoToday(): string {
  return new Date().toISOString().slice(0, 10);
}
function addDays(base: string, n: number): string {
  const d = new Date(base + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
function mondayOf(base: string): string {
  const d = new Date(base + "T00:00:00Z");
  const dow = d.getUTCDay();
  return addDays(base, dow === 0 ? -6 : 1 - dow);
}
function workdayOverlap(aStart: string, aEnd: string, weekMon: string): number {
  // fraction of the 5-day week [weekMon..+4] covered by [aStart..aEnd]
  let covered = 0;
  for (let i = 0; i < 5; i++) {
    const day = addDays(weekMon, i);
    if (day >= aStart && day <= aEnd) covered++;
  }
  return covered / 5;
}

// ---------------------------------------------------------------------------
// Derived shapes
// ---------------------------------------------------------------------------
function meetingSummary(m: MeetingDetail): Meeting {
  const { id, project_id, meeting_date, title, stage, schedule_version_at_meeting, version, created_by, updated_by, created_at, updated_at } = m;
  return { id, project_id, meeting_date, title, stage, schedule_version_at_meeting, version, created_by, updated_by, created_at, updated_at };
}
function clientName(projectId: number): string | null {
  const d = db();
  const proj = d.projects.find((p) => p.id === projectId);
  const cl = proj && d.clients.find((c) => c.id === proj.client_id);
  return cl?.name ?? null;
}
function projectName(projectId: number): string | null {
  return db().projects.find((p) => p.id === projectId)?.name ?? null;
}

function buildTimelineBoard(start?: string, end?: string): TimelineBoard {
  const d = db();
  const asg = d.timelineAssignments;
  const starts = asg.map((a) => a.start_date);
  const ends = asg.map((a) => a.end_date);
  const dataMin = starts.length ? starts.reduce((a, b) => (a < b ? a : b)) : isoToday();
  const dataMax = ends.length ? ends.reduce((a, b) => (a > b ? a : b)) : addDays(isoToday(), 70);
  const winStart = mondayOf(start || dataMin);
  let winEnd = end || dataMax;
  // pad a week on each side
  const firstMon = addDays(winStart, -7);
  const weeks: string[] = [];
  let cur = firstMon;
  const lastMon = mondayOf(winEnd);
  const guard = 200;
  let n = 0;
  while (cur <= lastMon && n < guard) {
    weeks.push(cur);
    cur = addDays(cur, 7);
    n++;
  }
  if (weeks.length < 8) {
    while (weeks.length < 12) {
      weeks.push(cur);
      cur = addDays(cur, 7);
    }
  }
  const load: Record<string, number[]> = {};
  const availability: Record<string, number[]> = {};
  for (const r of d.timelineResources) {
    const lrow = weeks.map((w) =>
      asg
        .filter((a) => a.resource_id === r.id)
        .reduce((s, a) => s + workdayOverlap(a.start_date, a.end_date, w) * (a.utilization ?? 1), 0),
    );
    load[String(r.id)] = lrow.map((x) => Math.round(x * 100) / 100);
    availability[String(r.id)] = weeks.map((w) => {
      const off = d.timelineTimeOff
        .filter((t) => t.resource_id === r.id)
        .reduce((s, t) => s + workdayOverlap(t.start_date, t.end_date, w), 0);
      return Math.max(0, Math.round((1 - off) * 100) / 100);
    });
  }
  const clients = Array.from(new Set(d.timelineProjects.map((p) => p.client).filter(Boolean))) as string[];
  return {
    weeks,
    resources: d.timelineResources,
    projects: d.timelineProjects,
    assignments: asg,
    timeoff: d.timelineTimeOff,
    load,
    availability,
    clients,
  };
}

function proposalListItem(p: { id: number }): ProposalListItem {
  const d = db();
  const proposal = d.proposals.find((x) => x.id === p.id)!;
  const versions = d.proposalVersions.filter((v) => v.proposal_id === proposal.id);
  const current = versions.find((v) => v.id === proposal.current_version_id) ?? versions[versions.length - 1];
  const portfolio = proposal.portfolio_id != null ? d.projects.find((pr) => pr.id === proposal.portfolio_id) : null;
  return {
    ...proposal,
    current_label: current?.label ?? null,
    version_count: versions.length,
    portfolio_name: portfolio?.name ?? null,
  };
}
function proposalBoard(id: number) {
  const d = db();
  const proposal = d.proposals.find((x) => x.id === id);
  if (!proposal) throw new DemoHttpError(404, "Proposal not found");
  const versions = d.proposalVersions.filter((v) => v.proposal_id === id);
  const version = versions.find((v) => v.id === proposal.current_version_id) ?? versions[versions.length - 1];
  const versionsOut = versions.map((v) => ({
    id: v.id,
    proposal_id: v.proposal_id,
    label: v.label,
    computed_start_date: v.computed_start_date,
    computed_end_date: v.computed_end_date,
    total_price: v.total_price,
    source_filename: v.source_filename,
    source_format: v.source_format,
    linked_schedule_id: v.linked_schedule_id,
    version: v.version,
    created_at: v.created_at,
  }));
  return { proposal, version, versions: versionsOut };
}

/** Flatten a proposal tree to the indent-1 dated design-phase milestones the
 *  Timeline palette consumes. */
function proposalMilestones(versionTree: ProposalItemNode[]) {
  const out: { discipline: string; milestone: string | null; start_date: string; end_date: string }[] = [];
  const disciplineOf = (sectionName: string): string => {
    const n = sectionName.toLowerCase();
    if (n.includes("civil") || n.includes("grading") || n.includes("survey")) return "Civil";
    if (n.includes("struct")) return "Structural";
    if (n.includes("water")) return "Water";
    if (n.includes("electric") || n.includes("substation") || n.includes("bess")) return "Electrical";
    return "General";
  };
  for (const section of versionTree) {
    const disc = disciplineOf(section.name);
    for (const child of section.children) {
      if (child.is_milestone && child.start_date && child.end_date && child.end_date > child.start_date) {
        out.push({ discipline: disc, milestone: child.name, start_date: child.start_date, end_date: child.end_date });
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Canned "AI" output (server-only in the real app)
// ---------------------------------------------------------------------------
function cannedParse(body: any): ParsedMeeting {
  const text: string = (body?.minutes_text || "") + " " + (body?.agenda_text || "");
  const roster: any[] = body?.attendees_roster || [];
  return {
    attendees: roster.length
      ? roster.map((r) => ({ full_name: r.full_name, initials: r.initials, organization: r.organization || "" }))
      : [
          { full_name: "Alex Morgan", initials: "AM", organization: "Northwind Engineering" },
          { full_name: "Dana Wells", initials: "DW", organization: "Solstice Renewables" },
        ],
    agenda_items: [
      { text: "Open action review", discipline: "General" },
      { text: "Electrical design status", discipline: "Electrical" },
      { text: "Civil / sitework status", discipline: "Civil" },
    ],
    discussion_points: [
      { label: "Electrical", content: text.trim() ? text.trim().slice(0, 220) : "30% single-line review; collector feeder count confirmed.", discipline: "Electrical", sub_points: [] },
      { label: "Civil", content: "Grading plan progressing; stormwater pond siting pending geotech.", discipline: "Civil", sub_points: [] },
    ],
    action_items: [
      { text: "Circulate updated single-line to the team", owner: "Jordan Lee", due_date: addDays(isoToday(), 7), status: "Open" },
      { text: "Confirm stormwater pond location with geotech", owner: "Priya Nair", due_date: addDays(isoToday(), 10), status: "Open" },
    ],
  };
}

// ---------------------------------------------------------------------------
// Route table
// ---------------------------------------------------------------------------
interface Ctx {
  config: InternalAxiosRequestConfig;
  body: any;
  m: RegExpMatchArray; // path-capture groups
}
interface Route {
  method: string;
  re: RegExp;
  blob?: boolean;
  h: (ctx: Ctx) => any;
}
const ID = (s: string) => Number(s);

const routes: Route[] = [];
const add = (method: string, re: RegExp, h: (ctx: Ctx) => any, blob = false) =>
  routes.push({ method, re, h, blob });

// ---- identity / settings / search ----
add("get", /^\/me$/, () => db().me);
add("get", /^\/settings$/, () => ({
  app: {
    title: DEMO_BRAND.title,
    tagline: DEMO_BRAND.tagline,
    tool_name: DEMO_BRAND.tool_name,
    timezone: "America/Denver",
    local_dev_mode: false,
  },
  openai: { model: "demo (mock)" },
  brand: {},
}));
add("get", /^\/users$/, ({ config }) => {
  const q = String(qp(config, "q") || "").toLowerCase();
  return db().users
    .filter((u) => !q || (u.name + " " + u.email).toLowerCase().includes(q))
    .map((u) => ({ id: u.id, name: u.name, email: u.email }));
});
add("get", /^\/search$/, ({ config }) => {
  const q = String(qp(config, "q") || "").toLowerCase().trim();
  const d = db();
  const results: any[] = [];
  if (q) {
    for (const c of d.clients)
      if (c.name.toLowerCase().includes(q)) results.push({ kind: "client", id: c.id, label: c.name, client_id: c.id });
    for (const p of d.projects)
      if (p.name.toLowerCase().includes(q)) results.push({ kind: "portfolio", id: p.id, label: p.name, subtitle: clientName(p.id), client_id: p.client_id, project_id: p.id });
    for (const m of d.meetings)
      if ((m.title || "").toLowerCase().includes(q)) results.push({ kind: "meeting", id: m.id, label: m.title || "Meeting", subtitle: projectName(m.project_id), project_id: m.project_id });
    for (const a of d.actions)
      if (a.text.toLowerCase().includes(q)) results.push({ kind: "action", id: a.id, label: a.text, subtitle: projectName(a.project_id), project_id: a.project_id });
  }
  return { results: results.slice(0, 20) };
});

// ---- clients ----
add("get", /^\/clients$/, () => db().clients);
add("post", /^\/clients$/, ({ body }) => {
  const c = { id: nid(), name: body.name, email_domain: body.email_domain ?? null, created_at: new Date().toISOString() };
  db().clients.push(c);
  save();
  return c;
});
add("delete", /^\/clients\/(\d+)$/, ({ m }) => {
  const d = db();
  const id = ID(m[1]);
  d.clients = d.clients.filter((c) => c.id !== id);
  d.projects = d.projects.filter((p) => p.client_id !== id);
  save();
  return {};
});

// ---- projects ----
add("get", /^\/projects$/, ({ config }) => {
  const d = db();
  const clientId = qp(config, "client_id");
  if (clientId == null) return d.projects; // listAllPortfolios
  return d.projects.filter((p) => p.client_id === Number(clientId));
});
add("get", /^\/projects\/(\d+)$/, ({ m }) => {
  const p = db().projects.find((x) => x.id === ID(m[1]));
  if (!p) throw new DemoHttpError(404, "Portfolio not found");
  return p;
});
add("post", /^\/projects$/, ({ body }) => {
  const p = {
    id: nid(),
    client_id: body.client_id,
    name: body.name,
    scope: body.scope ?? null,
    schedule_version: body.schedule_version ?? "V1",
    sub_projects_json: body.sub_projects_json ?? [],
    created_at: new Date().toISOString(),
  };
  db().projects.push(p);
  save();
  return p;
});
add("patch", /^\/projects\/(\d+)$/, ({ m, body }) => {
  const p = db().projects.find((x) => x.id === ID(m[1]));
  if (!p) throw new DemoHttpError(404, "Portfolio not found");
  Object.assign(p, body);
  save();
  return p;
});
add("delete", /^\/projects\/(\d+)$/, ({ m }) => {
  const d = db();
  d.projects = d.projects.filter((p) => p.id !== ID(m[1]));
  save();
  return {};
});
add("get", /^\/projects\/(\d+)\/deliverables$/, ({ m }) =>
  db().deliverables.filter((x) => x.project_id === ID(m[1])),
);
add("get", /^\/projects\/(\d+)\/members$/, ({ m }) =>
  db().projectMembers.filter((x) => x.project_id === ID(m[1])),
);
add("post", /^\/projects\/(\d+)\/members$/, ({ m, body }) => {
  const d = db();
  const pid = ID(m[1]);
  const user = d.users.find((u) => u.id === body.user_id || u.email === body.email);
  if (!user) throw new DemoHttpError(404, "No matching user — ask them to sign in once.");
  const row = { id: nid(), project_id: pid, user_id: user.id, user: { id: user.id, name: user.name, email: user.email }, created_at: new Date().toISOString() };
  d.projectMembers.push(row);
  save();
  return row;
});
add("delete", /^\/project-members\/(\d+)$/, ({ m }) => {
  const d = db();
  d.projectMembers = d.projectMembers.filter((x) => x.id !== ID(m[1]));
  save();
  return {};
});
add("get", /^\/projects\/(\d+)\/metrics$/, ({ m }) => {
  const d = db();
  const pid = ID(m[1]);
  const proj = d.projects.find((p) => p.id === pid);
  const acts = d.actions.filter((a) => a.project_id === pid);
  const mtgs = d.meetings.filter((mm) => mm.project_id === pid);
  const today = isoToday();
  const open = acts.filter((a) => a.status === "Open" || a.status === "Pending");
  const overdue = open.filter((a) => a.due_date && a.due_date < today);
  const completed = acts.filter((a) => a.status === "Completed");
  const cancelled = acts.filter((a) => a.status === "Cancelled");
  const lastMtg = mtgs.map((mm) => mm.meeting_date).sort().reverse()[0] ?? null;
  // simple 6-week burndown
  const burndown = Array.from({ length: 6 }).map((_, i) => {
    const wk = mondayOf(addDays(today, -(5 - i) * 7));
    return { week_start: wk, open_at_end_of_week: Math.max(0, open.length + (5 - i)), completed_this_week: i === 5 ? completed.length : (i % 2) };
  });
  return {
    project_id: pid,
    project_name: proj?.name ?? "",
    client_name: clientName(pid),
    total_meetings: mtgs.length,
    total_actions: acts.length,
    open_actions: open.length,
    overdue_actions: overdue.length,
    completed_actions: completed.length,
    cancelled_actions: cancelled.length,
    action_close_rate: acts.length ? Math.round((completed.length / acts.length) * 100) / 100 : 0,
    avg_actions_per_meeting: mtgs.length ? Math.round((acts.length / mtgs.length) * 10) / 10 : 0,
    deliverables_total: d.deliverables.filter((x) => x.project_id === pid).length,
    deliverables_on_time: d.deliverables.filter((x) => x.project_id === pid).length,
    on_time_rate: 0.9,
    last_meeting_date: lastMtg,
    days_since_last_meeting: lastMtg ? Math.round((Date.parse(today) - Date.parse(lastMtg)) / 86400000) : null,
    burndown,
    risks_by_likelihood: { High: 1, Medium: 2, Low: 1 },
  };
});

// ---- roster ----
add("get", /^\/roster\/global$/, () => db().globalRoster);
add("post", /^\/roster\/global$/, ({ body }) => {
  const a = { id: nid(), full_name: body.full_name, initials: body.initials, organization: body.organization ?? null, email: body.email ?? null };
  db().globalRoster.push(a);
  save();
  return a;
});
add("patch", /^\/roster\/global\/(\d+)$/, ({ m, body }) => {
  const a = db().globalRoster.find((x) => x.id === ID(m[1]));
  if (!a) throw new DemoHttpError(404, "Not found");
  Object.assign(a, body);
  save();
  return a;
});
add("delete", /^\/roster\/global\/(\d+)$/, ({ m }) => {
  const d = db();
  d.globalRoster = d.globalRoster.filter((x) => x.id !== ID(m[1]));
  save();
  return {};
});
add("get", /^\/roster\/project$/, ({ config }) =>
  db().projectRoster.filter((x) => x.project_id === Number(qp(config, "project_id"))),
);
add("post", /^\/roster\/project$/, ({ config, body }) => {
  const a = { id: nid(), full_name: body.full_name, initials: body.initials, organization: body.organization ?? null, email: body.email ?? null, project_id: Number(qp(config, "project_id")) };
  db().projectRoster.push(a);
  save();
  return a;
});
add("patch", /^\/roster\/project\/(\d+)$/, ({ m, body }) => {
  const a = db().projectRoster.find((x) => x.id === ID(m[1]));
  if (!a) throw new DemoHttpError(404, "Not found");
  Object.assign(a, body);
  save();
  return a;
});
add("delete", /^\/roster\/project\/(\d+)$/, ({ m }) => {
  const d = db();
  d.projectRoster = d.projectRoster.filter((x) => x.id !== ID(m[1]));
  save();
  return {};
});

// ---- meetings ----
add("get", /^\/meetings$/, ({ config }) =>
  db().meetings
    .filter((mm) => mm.project_id === Number(qp(config, "project_id")))
    .sort((a, b) => (a.meeting_date < b.meeting_date ? 1 : -1))
    .map(meetingSummary),
);
add("get", /^\/meetings\/latest$/, ({ config }) => {
  const list = db().meetings
    .filter((mm) => mm.project_id === Number(qp(config, "project_id")))
    .sort((a, b) => (a.meeting_date < b.meeting_date ? 1 : -1));
  return list[0] ?? null;
});
add("get", /^\/meetings\/(\d+)$/, ({ m }) => {
  const mm = db().meetings.find((x) => x.id === ID(m[1]));
  if (!mm) throw new DemoHttpError(404, "Meeting not found");
  return mm;
});
add("post", /^\/meetings\/save$/, ({ body }) => {
  const d = db();
  const parsed: ParsedMeeting = body.parsed ?? { attendees: [], agenda_items: [], discussion_points: [], action_items: [] };
  let mm = body.meeting_id ? d.meetings.find((x) => x.id === body.meeting_id) : undefined;
  const isNew = !mm;
  if (!mm) {
    mm = {
      id: nid(),
      project_id: body.project_id,
      meeting_date: body.meeting_date,
      title: body.title ?? null,
      stage: "draft",
      schedule_version_at_meeting: null,
      version: 1,
      created_by: { id: d.me.id, name: d.me.name, email: d.me.email },
      updated_by: { id: d.me.id, name: d.me.name, email: d.me.email },
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      raw_notes: body.raw_notes ?? "",
      closing_remarks: body.closing_remarks ?? null,
      executive_summary: null,
      attendees: [],
      agenda_items: [],
      discussion_points: [],
      raised_actions: [],
      meeting_deliverables: [],
      attachments: [],
    };
    d.meetings.push(mm);
  } else {
    mm.meeting_date = body.meeting_date ?? mm.meeting_date;
    mm.title = body.title ?? mm.title;
    mm.raw_notes = body.raw_notes ?? mm.raw_notes;
    mm.closing_remarks = body.closing_remarks ?? mm.closing_remarks;
    mm.version += 1;
    mm.updated_at = new Date().toISOString();
  }
  mm.attendees = parsed.attendees.map((a) => ({ id: nid(), full_name: a.full_name, initials: a.initials, organization: a.organization || null, email: null }));
  mm.agenda_items = parsed.agenda_items.map((a, i) => ({ id: nid(), order_index: i, text: a.text, discipline: a.discipline }));
  mm.discussion_points = parsed.discussion_points.map((dp, i) => ({ id: nid(), parent_id: null, order_index: i, label: dp.label, content: dp.content, discipline: dp.discipline, ai_extracted: true, sub_points: [] }));
  if (isNew || mm.raised_actions.length === 0) {
    mm.raised_actions = parsed.action_items.map((a) => {
      const item: ActionItem = {
        id: nid(), project_id: mm!.project_id, originating_meeting_id: mm!.id, closed_in_meeting_id: null,
        text: a.text, owner: a.owner, owner_user_id: null, owner_user: null, due_date: a.due_date, status: a.status || "Open",
        created_by: { id: d.me.id, name: d.me.name, email: d.me.email }, updated_by: { id: d.me.id, name: d.me.name, email: d.me.email },
        created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
      };
      d.actions.push(item);
      return item;
    });
  }
  mm.meeting_deliverables = (body.deliverables ?? []).map((dv: any, i: number) => ({
    id: nid(), order_index: i, carried_from_prior: false, risk_flag: false,
    deliverable: { id: nid(), project_id: mm!.project_id, project_segment: dv.project_segment ?? null, task: dv.task, start_status: dv.start_status ?? null, delivery_date: dv.delivery_date ?? null, source: "meeting", schedule_version_added: null },
  }));
  save();
  return mm;
});
add("patch", /^\/meetings\/(\d+)$/, ({ m, body }) => {
  const mm = db().meetings.find((x) => x.id === ID(m[1]));
  if (!mm) throw new DemoHttpError(404, "Meeting not found");
  if (body.title !== undefined) mm.title = body.title;
  if (body.stage !== undefined) mm.stage = body.stage;
  mm.updated_at = new Date().toISOString();
  save();
  return meetingSummary(mm);
});
add("delete", /^\/meetings\/(\d+)$/, ({ m }) => {
  const d = db();
  d.meetings = d.meetings.filter((x) => x.id !== ID(m[1]));
  save();
  return {};
});
add("post", /^\/meetings\/(\d+)\/regenerate-summary$/, ({ m }) => {
  const mm = db().meetings.find((x) => x.id === ID(m[1]));
  if (!mm) throw new DemoHttpError(404, "Meeting not found");
  mm.executive_summary = `${projectName(mm.project_id)} coordination on ${mm.meeting_date}: ${mm.raised_actions.length} action(s) tracked. Design submittal remains the critical path; no new blocking risks raised. (AI summary — generated on the server in the full app.)`;
  save();
  return mm;
});
add("get", /^\/meetings\/(\d+)\/attachments$/, ({ m }) =>
  db().attachments.filter((x) => x.meeting_id === ID(m[1])),
);
add("post", /^\/meetings\/(\d+)\/attachments$/, ({ m, body }) => {
  const f = body.file as File | undefined;
  const rec = { id: nid(), meeting_id: ID(m[1]), filename: f?.name ?? "attachment.pdf", content_type: f?.type ?? "application/octet-stream", file_size_bytes: (f as any)?.size ?? 1024, description: body.description ?? null, created_by: { id: db().me.id, name: db().me.name, email: db().me.email }, created_at: new Date().toISOString() };
  db().attachments.push(rec);
  save();
  return rec;
});
add("delete", /^\/attachments\/(\d+)$/, ({ m }) => {
  const d = db();
  d.attachments = d.attachments.filter((x) => x.id !== ID(m[1]));
  save();
  return {};
});

// ---- parse (AI) ----
add("post", /^\/parse$/, ({ body }) => cannedParse(body));
add("post", /^\/parse\/transcript$/, ({ body }) => {
  const f = body.file as File | undefined;
  return { filename: f?.name ?? "transcript.txt", format: "txt", char_count: 640, text: "Alex: Let's review open actions.\nDana: The utility returned facilities study comments.\nPriya: Grading plan is 60% complete.\nAlex: Target 30% submittal in three weeks." };
});

// ---- actions ----
add("get", /^\/actions$/, ({ config }) => {
  const pid = Number(qp(config, "project_id"));
  const onlyOpen = String(qp(config, "only_open")) === "true";
  return db().actions
    .filter((a) => a.project_id === pid)
    .filter((a) => (onlyOpen ? a.status !== "Completed" && a.status !== "Cancelled" : true));
});
add("patch", /^\/actions\/(\d+)$/, ({ m, body }) => {
  const a = db().actions.find((x) => x.id === ID(m[1]));
  if (!a) throw new DemoHttpError(404, "Action not found");
  if (body.owner_user_id !== undefined) {
    a.owner_user_id = body.owner_user_id;
    const u = db().users.find((x) => x.id === body.owner_user_id);
    a.owner_user = u ? { id: u.id, name: u.name, email: u.email } : null;
  }
  for (const k of ["text", "owner", "due_date", "status"]) if (body[k] !== undefined) (a as any)[k] = body[k];
  if (body.closing_meeting_id !== undefined) a.closed_in_meeting_id = body.closing_meeting_id;
  a.updated_at = new Date().toISOString();
  save();
  return a;
});
add("post", /^\/actions$/, ({ body }) => {
  const a: ActionItem = {
    id: nid(), project_id: body.project_id, originating_meeting_id: body.originating_meeting_id, closed_in_meeting_id: null,
    text: body.text, owner: body.owner ?? null, owner_user_id: body.owner_user_id ?? null, owner_user: null,
    due_date: body.due_date ?? null, status: body.status ?? "Open",
    created_by: { id: db().me.id, name: db().me.name, email: db().me.email }, updated_by: null,
    created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
  };
  db().actions.push(a);
  save();
  return a;
});
add("delete", /^\/actions\/(\d+)$/, ({ m }) => {
  const d = db();
  d.actions = d.actions.filter((x) => x.id !== ID(m[1]));
  save();
  return {};
});

// ---- notes ----
add("get", /^\/notes$/, ({ config }) => db().notes.filter((n) => n.project_id === Number(qp(config, "project_id"))));
add("post", /^\/notes$/, ({ body }) => {
  const n: Note = {
    id: nid(), project_id: body.project_id, project_area: body.project_area ?? null, source: body.source ?? null,
    topic: body.topic ?? null, action_needed: body.action_needed ?? null, note_date: body.note_date,
    follow_up_date: body.follow_up_date ?? null, priority: body.priority ?? null, status: body.status ?? "Open",
    created_by: { id: db().me.id, name: db().me.name, email: db().me.email }, updated_by: null,
    created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
  };
  db().notes.push(n);
  save();
  return n;
});
add("patch", /^\/notes\/(\d+)$/, ({ m, body }) => {
  const n = db().notes.find((x) => x.id === ID(m[1]));
  if (!n) throw new DemoHttpError(404, "Note not found");
  Object.assign(n, body);
  n.updated_at = new Date().toISOString();
  save();
  return n;
});
add("delete", /^\/notes\/(\d+)$/, ({ m }) => {
  const d = db();
  d.notes = d.notes.filter((x) => x.id !== ID(m[1]));
  save();
  return {};
});
add("post", /^\/notes\/(\d+)\/suggest-action$/, ({ m }) => {
  const n = db().notes.find((x) => x.id === ID(m[1]));
  return { text: n?.action_needed || "Follow up on this item", owner: "Alex Morgan", due_date: addDays(isoToday(), 7), rationale: "Derived from the note's follow-up need. (AI suggestion — server-side in the full app.)" };
});

// ---- agendas ----
add("get", /^\/agendas$/, ({ config }) => db().agendas.filter((a) => a.project_id === Number(qp(config, "project_id"))));
add("get", /^\/agendas\/(\d+)$/, ({ m }) => {
  const a = db().agendas.find((x) => x.id === ID(m[1]));
  if (!a) throw new DemoHttpError(404, "Agenda not found");
  return a;
});
add("post", /^\/agendas$/, ({ body }) => {
  const d = db();
  let a = body.agenda_id ? d.agendas.find((x) => x.id === body.agenda_id) : undefined;
  if (!a) {
    a = {
      id: nid(), project_id: body.project_id, upcoming_date: body.upcoming_date, source_meeting_id: body.source_meeting_id ?? null,
      title: body.title ?? null, meeting_duration_minutes: body.meeting_duration_minutes ?? 60, schedule_version_override: body.schedule_version_override ?? null,
      version: 1, created_by: { id: d.me.id, name: d.me.name, email: d.me.email }, updated_by: null,
      disciplines_json: body.disciplines ?? [], dp_text_json: body.dp_text ?? {}, recap_text_json: body.recap_text ?? {},
      attendees_json: body.attendees ?? [], open_actions_json: body.open_actions ?? [], risks_json: body.risks ?? [],
      decisions_json: body.decisions ?? [], schedule_changes_json: body.schedule_changes ?? [],
      created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
    };
    d.agendas.push(a);
  } else {
    Object.assign(a, {
      upcoming_date: body.upcoming_date, title: body.title, meeting_duration_minutes: body.meeting_duration_minutes,
      schedule_version_override: body.schedule_version_override, disciplines_json: body.disciplines, dp_text_json: body.dp_text,
      recap_text_json: body.recap_text, attendees_json: body.attendees, open_actions_json: body.open_actions,
      risks_json: body.risks, decisions_json: body.decisions, schedule_changes_json: body.schedule_changes,
    });
    a.version += 1;
    a.updated_at = new Date().toISOString();
  }
  save();
  return a;
});
add("delete", /^\/agendas\/(\d+)$/, ({ m }) => {
  const d = db();
  d.agendas = d.agendas.filter((x) => x.id !== ID(m[1]));
  save();
  return {};
});
add("post", /^\/agendas\/auto-draft$/, ({ config }) => {
  const d = db();
  const pid = Number(qp(config, "project_id"));
  const upcoming = qp(config, "upcoming_date") || addDays(isoToday(), 7);
  const last = d.meetings.filter((mm) => mm.project_id === pid).sort((a, b) => (a.meeting_date < b.meeting_date ? 1 : -1))[0];
  const open = d.actions.filter((a) => a.project_id === pid && a.status !== "Completed" && a.status !== "Cancelled");
  return {
    upcoming_date: upcoming, title: `${projectName(pid)} — Weekly Coordination`, source_meeting_id: last?.id ?? null,
    meeting_duration_minutes: 60, schedule_version_override: null,
    disciplines: ["Electrical", "Civil", "Structural", "General"],
    dp_text: { Electrical: "Carry forward open electrical items.", Civil: "Sitework + ROW status.", Structural: "", General: "Schedule and risks." },
    recap_text: { General: last?.executive_summary ?? "" },
    attendees: (last?.attendees ?? []).map((a) => ({ full_name: a.full_name, initials: a.initials, organization: a.organization || "" })),
    open_actions: open.map((a) => ({ text: a.text, owner: a.owner || "", due_date: a.due_date, status: a.status })),
    risks: [{ description: "30% submittal at risk from scope growth", impact: "Schedule", likelihood: "Medium", mitigation: "Add resource", owner: "Alex Morgan" }],
    decisions: [], schedule_changes: [],
    sources_summary: last ? `Drafted from "${last.title}" (${last.meeting_date}) + ${open.length} open action(s).` : "No prior meeting; blank draft.",
  };
});

// ---- lead ----
add("get", /^\/lead\/overview$/, () => {
  const d = db();
  const today = isoToday();
  const open = d.actions.filter((a) => a.status === "Open" || a.status === "Pending");
  const overdue = open.filter((a) => a.due_date && a.due_date < today);
  const portfolios = d.projects.map((p) => {
    const pacts = d.actions.filter((a) => a.project_id === p.id);
    const popen = pacts.filter((a) => a.status === "Open" || a.status === "Pending");
    const lastMtg = d.meetings.filter((mm) => mm.project_id === p.id).map((mm) => mm.meeting_date).sort().reverse()[0] ?? null;
    return {
      project_id: p.id, name: p.name, client_name: clientName(p.id), schedule_version: p.schedule_version ?? null,
      member_count: d.projectMembers.filter((mb) => mb.project_id === p.id).length,
      open_actions: popen.length, overdue_actions: popen.filter((a) => a.due_date && a.due_date < today).length,
      open_risks: 1, last_meeting_date: lastMtg,
    };
  });
  const pms = d.users.map((u) => {
    const mine = d.projectMembers.filter((mb) => mb.user_id === u.id).map((mb) => mb.project_id);
    const myActs = d.actions.filter((a) => a.owner_user_id === u.id && (a.status === "Open" || a.status === "Pending"));
    return { user_id: u.id, name: u.name, email: u.email, is_admin: u.is_admin, portfolios: mine.length, open_actions: myActs.length, overdue_actions: myActs.filter((a) => a.due_date && a.due_date < today).length };
  });
  return {
    totals: { portfolios: d.projects.length, clients: d.clients.length, pms: d.users.length, open_actions: open.length, overdue_actions: overdue.length, open_risks: d.agendas.length, unassigned_open_actions: open.filter((a) => !a.owner_user_id).length },
    portfolios, pms,
  };
});

// ---- timeline ----
add("get", /^\/timeline\/board$/, ({ config }) => buildTimelineBoard(qp(config, "start"), qp(config, "end")));
add("get", /^\/timeline\/resources$/, ({ config }) => {
  const inc = String(qp(config, "include_inactive")) === "true";
  return db().timelineResources.filter((r) => inc || r.active);
});
add("post", /^\/timeline\/resources$/, ({ body }) => {
  const r = { id: nid(), name: body.name, user_id: body.user_id ?? null, discipline: body.discipline ?? "Other", title: body.title ?? null, is_placeholder: body.is_placeholder ?? false, available_from: body.available_from ?? null, active: body.active ?? true, order_index: body.order_index ?? db().timelineResources.length };
  db().timelineResources.push(r);
  save();
  return r;
});
add("patch", /^\/timeline\/resources\/(\d+)$/, ({ m, body }) => {
  const r = db().timelineResources.find((x) => x.id === ID(m[1]));
  if (!r) throw new DemoHttpError(404, "Not found");
  Object.assign(r, body);
  save();
  return r;
});
add("delete", /^\/timeline\/resources\/(\d+)$/, ({ m }) => {
  const d = db();
  d.timelineResources = d.timelineResources.filter((x) => x.id !== ID(m[1]));
  d.timelineAssignments = d.timelineAssignments.map((a) => (a.resource_id === ID(m[1]) ? { ...a, resource_id: null } : a));
  save();
  return {};
});
add("get", /^\/timeline\/projects$/, () => db().timelineProjects);
add("post", /^\/timeline\/projects$/, ({ body }) => {
  const p = { id: nid(), name: body.name, client: body.client ?? null, status: body.status ?? "in_progress", notes: body.notes ?? null, version: 1, source_proposal_id: null };
  db().timelineProjects.push(p);
  save();
  return p;
});
add("patch", /^\/timeline\/projects\/(\d+)$/, ({ m, body }) => {
  const p = db().timelineProjects.find((x) => x.id === ID(m[1]));
  if (!p) throw new DemoHttpError(404, "Not found");
  Object.assign(p, body);
  p.version += 1;
  save();
  return p;
});
add("delete", /^\/timeline\/projects\/(\d+)$/, ({ m }) => {
  const d = db();
  d.timelineProjects = d.timelineProjects.filter((x) => x.id !== ID(m[1]));
  d.timelineAssignments = d.timelineAssignments.filter((a) => a.timeline_project_id !== ID(m[1]));
  save();
  return {};
});
function enrichAssignment(a: TimelineAssignment): TimelineAssignment {
  const tp = db().timelineProjects.find((p) => p.id === a.timeline_project_id);
  return { ...a, project_name: tp?.name ?? null, client: tp?.client ?? null, effective_status: a.status ?? tp?.status ?? null };
}
add("post", /^\/timeline\/assignments$/, ({ body }) => {
  const a: TimelineAssignment = {
    id: nid(), timeline_project_id: body.timeline_project_id, resource_id: body.resource_id ?? null, discipline: body.discipline ?? "General",
    milestone: body.milestone ?? null, start_date: body.start_date, end_date: body.end_date, utilization: body.utilization ?? 1,
    status: body.status ?? null, label: body.label ?? null, order_index: body.order_index ?? db().timelineAssignments.length, version: 1,
  };
  db().timelineAssignments.push(a);
  save();
  return enrichAssignment(a);
});
add("patch", /^\/timeline\/assignments\/(\d+)$/, ({ m, body }) => {
  const a = db().timelineAssignments.find((x) => x.id === ID(m[1]));
  if (!a) throw new DemoHttpError(404, "Not found");
  Object.assign(a, body);
  a.version += 1;
  save();
  return enrichAssignment(a);
});
add("delete", /^\/timeline\/assignments\/(\d+)$/, ({ m }) => {
  const d = db();
  d.timelineAssignments = d.timelineAssignments.filter((x) => x.id !== ID(m[1]));
  save();
  return {};
});
add("post", /^\/timeline\/timeoff$/, ({ body }) => {
  const t = { id: nid(), resource_id: body.resource_id, start_date: body.start_date, end_date: body.end_date, reason: body.reason ?? null };
  db().timelineTimeOff.push(t);
  save();
  return t;
});
add("delete", /^\/timeline\/timeoff\/(\d+)$/, ({ m }) => {
  const d = db();
  d.timelineTimeOff = d.timelineTimeOff.filter((x) => x.id !== ID(m[1]));
  save();
  return {};
});

// ---- schedules ----
add("get", /^\/schedules$/, ({ config }) => db().schedules.filter((s) => s.project_id === Number(qp(config, "project_id"))));
add("post", /^\/schedules\/parse$/, ({ body }) => {
  const f = body.file as File | undefined;
  const start = "2026-06-01";
  return {
    version: "V1", source_format: (f?.name || "file.xlsx").split(".").pop() || "xlsx", source_filename: f?.name ?? "schedule.xlsx",
    project_name: "Parsed Project", project_start_date: start, total_duration_days: 90, total_price: 350000,
    parse_engine: body.engine === "llm" ? "llm" : "regex",
    items: [
      { order_index: 0, indent_level: 0, discipline: "Electrical", phase: "Design", task: "Electrical Engineering", duration_days: 90, start_date: start, finish_date: addDays(start, 120), price: 350000, is_milestone: false },
      { order_index: 1, indent_level: 1, discipline: "Electrical", phase: "30%", task: "30% Design", duration_days: 0, start_date: addDays(start, 28), finish_date: addDays(start, 28), price: null, is_milestone: true },
      { order_index: 2, indent_level: 1, discipline: "Electrical", phase: "IFC", task: "IFC", duration_days: 0, start_date: addDays(start, 120), finish_date: addDays(start, 120), price: null, is_milestone: true },
    ],
  };
});
add("post", /^\/schedules$/, ({ body }) => {
  const p = body.parsed;
  const s = { id: nid(), project_id: body.project_id, version: p.version, source_filename: p.source_filename, source_format: p.source_format, project_start_date: p.project_start_date, total_duration_days: p.total_duration_days, total_price: p.total_price, uploaded_at: new Date().toISOString(), items: (p.items ?? []).map((it: any) => ({ ...it, id: nid() })) };
  db().schedules.push(s);
  save();
  return s;
});
add("delete", /^\/schedules\/(\d+)$/, ({ m }) => {
  const d = db();
  d.schedules = d.schedules.filter((x) => x.id !== ID(m[1]));
  save();
  return {};
});

// ---- proposals ----
add("get", /^\/proposals$/, ({ config }) => {
  const portfolioId = qp(config, "portfolio_id");
  return db().proposals
    .filter((p) => portfolioId == null || p.portfolio_id === Number(portfolioId))
    .map((p) => proposalListItem(p));
});
add("get", /^\/proposals\/(\d+)\/board$/, ({ m }) => proposalBoard(ID(m[1])));
add("patch", /^\/proposals\/(\d+)$/, ({ m, body }) => {
  const p = db().proposals.find((x) => x.id === ID(m[1]));
  if (!p) throw new DemoHttpError(404, "Not found");
  Object.assign(p, body);
  p.version += 1;
  p.updated_at = new Date().toISOString();
  save();
  return p;
});
add("delete", /^\/proposals\/(\d+)$/, ({ m }) => {
  const d = db();
  d.proposals = d.proposals.filter((x) => x.id !== ID(m[1]));
  d.proposalVersions = d.proposalVersions.filter((v) => v.proposal_id !== ID(m[1]));
  save();
  return {};
});
add("get", /^\/proposals\/(\d+)\/logos$/, ({ m }) => db().proposalLogos[ID(m[1])] ?? { company_logo: null, client_logo: null });
add("put", /^\/proposals\/(\d+)\/logos$/, ({ m, body }) => {
  const d = db();
  const cur = d.proposalLogos[ID(m[1])] ?? { company_logo: null, client_logo: null };
  if (body.company_logo !== undefined) cur.company_logo = body.company_logo;
  if (body.client_logo !== undefined) cur.client_logo = body.client_logo;
  d.proposalLogos[ID(m[1])] = cur;
  save();
  return cur;
});
add("put", /^\/proposals\/(\d+)\/versions\/(\d+)\/tree$/, ({ m, body }) => {
  const v = db().proposalVersions.find((x) => x.id === ID(m[2]));
  if (!v) throw new DemoHttpError(404, "Version not found");
  if (body.tree) v.tree = body.tree;
  if (body.info) v.info = { ...v.info, ...body.info };
  if (body.config) v.config = { ...v.config, ...body.config };
  v.version += 1;
  save();
  return v;
});
add("post", /^\/proposals\/(\d+)\/versions\/(\d+)\/recompute$/, ({ m }) => {
  const v = db().proposalVersions.find((x) => x.id === ID(m[2]));
  if (!v) throw new DemoHttpError(404, "Version not found");
  // light recompute: refresh totals from tree
  const total = v.tree.reduce((s, n) => s + (n.price || 0) + n.children.reduce((cs, c) => cs + (c.price || 0), 0), 0);
  v.total_price = total;
  v.version += 1;
  save();
  return v;
});
add("post", /^\/proposals\/(\d+)\/versions$/, ({ m }) => {
  const d = db();
  const pid = ID(m[1]);
  const proposal = d.proposals.find((x) => x.id === pid)!;
  const existing = d.proposalVersions.filter((v) => v.proposal_id === pid);
  const base = existing.find((v) => v.id === proposal.current_version_id) ?? existing[existing.length - 1];
  const nextNum = existing.length + 1;
  const clone = JSON.parse(JSON.stringify(base));
  clone.id = nid();
  clone.label = `V${nextNum}`;
  clone.version = 1;
  clone.created_at = new Date().toISOString();
  d.proposalVersions.push(clone);
  proposal.current_version_id = clone.id;
  proposal.version += 1;
  save();
  return proposalBoard(pid);
});
add("post", /^\/proposals\/(\d+)\/versions\/(\d+)\/activate$/, ({ m }) => {
  const d = db();
  const proposal = d.proposals.find((x) => x.id === ID(m[1]))!;
  proposal.current_version_id = ID(m[2]);
  proposal.version += 1;
  save();
  return proposalBoard(ID(m[1]));
});
add("post", /^\/proposals\/(\d+)\/versions\/(\d+)\/pdf$/, () => ({ document_id: nid(), filename: "proposal.pdf", file_size_bytes: 84210 }));
add("patch", /^\/proposals\/(\d+)\/link$/, ({ m, body }) => {
  const p = db().proposals.find((x) => x.id === ID(m[1]))!;
  p.portfolio_id = body.portfolio_id;
  p.updated_at = new Date().toISOString();
  save();
  return p;
});
add("patch", /^\/proposals\/(\d+)\/unlink$/, ({ m }) => {
  const p = db().proposals.find((x) => x.id === ID(m[1]))!;
  p.portfolio_id = null;
  p.updated_at = new Date().toISOString();
  save();
  return p;
});
add("post", /^\/proposals\/(\d+)\/sync$/, ({ m }) => {
  const pid = ID(m[1]);
  return { schedule_id: nid(), schedule_version: "V1", item_count: 5, deliverable_count: 4, project_id: db().proposals.find((x) => x.id === pid)?.portfolio_id ?? null };
});
add("get", /^\/proposals\/(\d+)\/timeline-milestones$/, ({ m }) => {
  const d = db();
  const proposal = d.proposals.find((x) => x.id === ID(m[1]));
  if (!proposal) throw new DemoHttpError(404, "Not found");
  const version = d.proposalVersions.find((v) => v.id === proposal.current_version_id) ?? d.proposalVersions.filter((v) => v.proposal_id === proposal.id).slice(-1)[0];
  const tp = d.timelineProjects.find((t) => t.source_proposal_id === proposal.id);
  return { proposal_id: proposal.id, project_name: proposal.title, version_id: version.id, version_label: version.label, timeline_project_id: tp?.id ?? null, milestones: proposalMilestones(version.tree) };
});
add("post", /^\/proposals\/(\d+)\/timeline-bar$/, ({ m, body }) => {
  const d = db();
  const pid = ID(m[1]);
  const proposal = d.proposals.find((x) => x.id === pid)!;
  let tp = d.timelineProjects.find((t) => t.source_proposal_id === pid);
  if (!tp) {
    tp = { id: nid(), name: proposal.title, client: proposal.customer_name ?? null, status: "in_progress", notes: null, version: 1, source_proposal_id: pid };
    d.timelineProjects.push(tp);
  }
  const a: TimelineAssignment = {
    id: nid(), timeline_project_id: tp.id, resource_id: body.resource_id ?? null, discipline: body.discipline ?? "General",
    milestone: body.milestone ?? null, start_date: body.start_date, end_date: body.end_date, utilization: body.utilization ?? 1,
    status: null, label: null, order_index: d.timelineAssignments.length, version: 1,
  };
  d.timelineAssignments.push(a);
  save();
  return { timeline_project_id: tp.id, assignment_id: a.id };
});
add("post", /^\/proposals\/(\d+)\/send-to-timeline$/, ({ m, body }) => {
  const d = db();
  const pid = ID(m[1]);
  const proposal = d.proposals.find((x) => x.id === pid)!;
  const version = d.proposalVersions.find((v) => v.id === (body.version_id ?? proposal.current_version_id)) ?? d.proposalVersions.filter((v) => v.proposal_id === pid).slice(-1)[0];
  let tp = d.timelineProjects.find((t) => t.source_proposal_id === pid);
  const replaced = !!tp;
  if (!tp) {
    tp = { id: nid(), name: proposal.title, client: proposal.customer_name ?? null, status: "in_progress", notes: null, version: 1, source_proposal_id: pid };
    d.timelineProjects.push(tp);
  } else {
    // non-destructive: refresh only the unassigned bars
    d.timelineAssignments = d.timelineAssignments.filter((a) => !(a.timeline_project_id === tp!.id && a.resource_id == null));
  }
  const ms = proposalMilestones(version.tree);
  const staffed = new Set(d.timelineAssignments.filter((a) => a.timeline_project_id === tp!.id).map((a) => `${a.discipline}|${a.milestone}`));
  let added = 0;
  for (const milestone of ms) {
    if (staffed.has(`${milestone.discipline}|${milestone.milestone}`)) continue;
    d.timelineAssignments.push({ id: nid(), timeline_project_id: tp.id, resource_id: null, discipline: milestone.discipline, milestone: milestone.milestone, start_date: milestone.start_date, end_date: milestone.end_date, utilization: 1, status: null, label: null, order_index: d.timelineAssignments.length, version: 1 });
    added++;
  }
  save();
  const dates = ms.map((x) => x.start_date).sort();
  const endDates = ms.map((x) => x.end_date).sort();
  return { timeline_project_id: tp.id, project_name: tp.name, assignment_count: added, replaced_existing: replaced, skipped_no_dates: 0, start_date: dates[0] ?? null, end_date: endDates[endDates.length - 1] ?? null };
});

// ---- templates ----
add("get", /^\/templates$/, ({ config }) => db().templates.filter((t) => t.project_id === Number(qp(config, "project_id"))));
add("get", /^\/templates\/(\d+)$/, ({ m }) => {
  const t = db().templates.find((x) => x.id === ID(m[1]));
  if (!t) throw new DemoHttpError(404, "Not found");
  return t;
});
add("post", /^\/templates$/, ({ body }) => {
  const t = { id: nid(), project_id: body.project_id, name: body.name, attendees_json: body.attendees_json ?? [], agenda_topics_json: body.agenda_topics_json ?? [], default_duration_minutes: body.default_duration_minutes ?? 60, default_deliverables_json: body.default_deliverables_json ?? [], created_by: { id: db().me.id, name: db().me.name, email: db().me.email }, created_at: new Date().toISOString(), updated_at: new Date().toISOString(), last_used_at: null };
  db().templates.push(t);
  save();
  return t;
});
add("patch", /^\/templates\/(\d+)$/, ({ m, body }) => {
  const t = db().templates.find((x) => x.id === ID(m[1]));
  if (!t) throw new DemoHttpError(404, "Not found");
  Object.assign(t, body);
  t.updated_at = new Date().toISOString();
  save();
  return t;
});
add("delete", /^\/templates\/(\d+)$/, ({ m }) => {
  const d = db();
  d.templates = d.templates.filter((x) => x.id !== ID(m[1]));
  save();
  return {};
});
add("post", /^\/templates\/(\d+)\/touch$/, ({ m }) => {
  const t = db().templates.find((x) => x.id === ID(m[1]));
  if (t) {
    t.last_used_at = new Date().toISOString();
    save();
  }
  return t ?? {};
});

// ---- dashboard / settings / preferences ----
function dashboard(scope: "mine" | "all") {
  const d = db();
  const mineIds = new Set(d.projectMembers.filter((mb) => mb.user_id === d.me.id).map((mb) => mb.project_id));
  const inScope = (pid: number) => scope === "all" || mineIds.has(pid);
  const open_actions = d.actions
    .filter((a) => (a.status === "Open" || a.status === "Pending") && inScope(a.project_id))
    .map((a) => ({ id: a.id, project_id: a.project_id, text: a.text, owner: a.owner, due_date: a.due_date, status: a.status, project_name: projectName(a.project_id), client_name: clientName(a.project_id) }));
  const follow_up_notes = d.notes
    .filter((n) => n.follow_up_date && inScope(n.project_id))
    .map((n) => ({ id: n.id, project_id: n.project_id, topic: n.topic, action_needed: n.action_needed, follow_up_date: n.follow_up_date, priority: n.priority, project_name: projectName(n.project_id), client_name: clientName(n.project_id) }));
  const upcoming_agendas = d.agendas
    .filter((a) => inScope(a.project_id))
    .map((a) => ({ id: a.id, project_id: a.project_id, upcoming_date: a.upcoming_date, title: a.title, project_name: projectName(a.project_id), client_name: clientName(a.project_id) }));
  return { open_actions, follow_up_notes, upcoming_agendas };
}
add("get", /^\/dashboard$/, () => dashboard("all"));
add("get", /^\/dashboard\/mine$/, () => dashboard("mine"));
add("get", /^\/dashboard\/risks$/, ({ config }) => {
  const d = db();
  const scope = (qp(config, "scope") as "mine" | "all") || "all";
  const mineIds = new Set(d.projectMembers.filter((mb) => mb.user_id === d.me.id).map((mb) => mb.project_id));
  const risks: any[] = [];
  for (const ag of d.agendas) {
    if (scope === "mine" && !mineIds.has(ag.project_id)) continue;
    for (const r of (ag.risks_json as any[]) || []) {
      risks.push({ project_id: ag.project_id, project_name: projectName(ag.project_id), client_name: clientName(ag.project_id), agenda_id: ag.id, upcoming_date: ag.upcoming_date, description: r.description, impact: r.impact ?? null, likelihood: r.likelihood ?? null, mitigation: r.mitigation ?? null, owner: r.owner ?? null });
    }
  }
  return { risks };
});
add("get", /^\/dashboard\/briefing$/, () => {
  const d = db();
  const myOpen = d.actions.filter((a) => a.owner_user_id === d.me.id && (a.status === "Open" || a.status === "Pending"));
  const overdue = myOpen.filter((a) => a.due_date && a.due_date < isoToday());
  return {
    last_seen_at: addDays(isoToday(), -1) + "T18:00:00Z",
    new_actions_assigned_to_me: myOpen.length,
    overdue_actions_assigned_to_me: overdue.length,
    new_meetings_touched: 2,
    new_agendas_touched: d.agendas.length,
    new_follow_up_notes: d.notes.filter((n) => n.follow_up_date).length,
    briefing: `Welcome back, ${(d.me.name || "there").split(" ")[0]}. You have ${myOpen.length} open action${myOpen.length === 1 ? "" : "s"}${overdue.length ? `, ${overdue.length} overdue` : ""}. Cedar Flats' 30% submittal is the week's critical path; the gen-tie route decision unblocks ROW. (This briefing is generated server-side in the full app.)`,
  };
});
add("get", /^\/users\/me\/preferences$/, () => db().preferences);
add("put", /^\/users\/me\/preferences$/, ({ body }) => {
  db().preferences = { ...db().preferences, ...body };
  save();
  return db().preferences;
});

// ---- calendar (mock: nothing matches; manual link supported) ----
add("post", /^\/calendar\/match$/, ({ body }) => ({
  matches: (body.events ?? []).map((e: any) => ({ key: e.key, project_id: null, project_name: null, client_name: null, match_reason: null, is_manual: false })),
}));
add("post", /^\/calendar\/link$/, ({ body }) => {
  const link = { graph_event_id: body.graph_event_id, project_id: body.project_id, project_name: projectName(body.project_id), client_name: clientName(body.project_id), linked_at: new Date().toISOString() };
  db().calendarLinks.push(link);
  save();
  return link;
});
add("delete", /^\/calendar\/link\/(.+)$/, ({ m }) => {
  const d = db();
  d.calendarLinks = d.calendarLinks.filter((l) => l.graph_event_id !== decodeURIComponent(m[1]));
  save();
  return {};
});

// ---- meeting finalize (marks final + returns doc paths the Send page shows) ----
add("post", /^\/documents\/meeting\/(\d+)\/finalize$/, ({ m }) => {
  const mm = db().meetings.find((x) => x.id === ID(m[1]));
  if (mm) {
    mm.stage = "sent";
    mm.updated_at = new Date().toISOString();
    save();
  }
  // Paths are cosmetic in the demo; the Send page renders Download links whose
  // URLs come from meetingDocUrl(), which already resolves to the bundled
  // sample PDF in demo mode.
  return {
    stage: "sent",
    paths: {
      pdf: "Demo/Meeting_Minutes.pdf",
      docx: "Demo/Meeting_Minutes.docx",
      xlsx: "Demo/Action_Log.xlsx",
    },
  };
});

// ---- document downloads (blob): serve a static sample ----
async function sampleBlob(): Promise<Blob> {
  const base = import.meta.env.BASE_URL || "/";
  try {
    const res = await fetch(base + "demo/sample-document.pdf");
    if (res.ok) return await res.blob();
  } catch {
    /* fall through */
  }
  return new Blob(["Demo document — generated on the server in the full app."], { type: "text/plain" });
}
add("post", /^\/agendas\/generate$/, () => sampleBlob(), true);
add("get", /^\/proposals\/(\d+)\/versions\/(\d+)\/pdf\/file$/, () => sampleBlob(), true);
add("get", /^\/proposals\/(\d+)\/versions\/(\d+)\/template\.xlsx$/, () => sampleBlob(), true);
add("get", /^\/proposals\/(\d+)\/versions\/(\d+)\/bundle\.zip$/, () => sampleBlob(), true);
// proposal upload / template import → create a fresh proposal from a canned tree
function importedProposal(name: string, portfolioId: number | null) {
  const d = db();
  const start = "2026-06-01";
  // reuse a tree shaped like the seed's
  const baseVersion = d.proposalVersions[0];
  const clonedTree = JSON.parse(JSON.stringify(baseVersion.tree)).map((n: ProposalItemNode) => {
    n.id = nid();
    n.children = n.children.map((c) => ({ ...c, id: nid() }));
    return n;
  });
  const pid = nid();
  const vid = nid();
  const total = clonedTree.reduce((s: number, n: ProposalItemNode) => s + n.price + n.children.reduce((cs, c) => cs + c.price, 0), 0);
  d.proposalVersions.push({ id: vid, proposal_id: pid, label: "V1", computed_start_date: start, computed_end_date: addDays(start, 120), total_price: total, source_filename: name, source_format: "xlsx", linked_schedule_id: null, version: 1, created_at: new Date().toISOString(), info: { project_name: name }, config: { fs_start_next_day: true, client_review_days: 5, schedule_table_modes: ["both", "dates", "price"] }, tree: clonedTree });
  d.proposals.push({ id: pid, title: name, customer_name: null, project_location: null, project_state: null, project_size_mw: null, portfolio_id: portfolioId, linked_schedule_id: null, current_version_id: vid, version: 1, created_at: new Date().toISOString(), updated_at: new Date().toISOString() });
  d.proposalLogos[pid] = { company_logo: null, client_logo: null };
  save();
  return proposalBoard(pid);
}
add("post", /^\/proposals\/upload$/, ({ body }) => {
  const f = body.file as File | undefined;
  return importedProposal((f?.name || "Uploaded Proposal").replace(/\.(xlsx|xlsm)$/i, ""), body.portfolio_id != null ? Number(body.portfolio_id) : null);
});
add("post", /^\/proposals\/template$/, ({ body }) => {
  const f = body.file as File | undefined;
  return importedProposal((f?.name || "Imported Template").replace(/\.(xlsx|xlsm)$/i, ""), body.portfolio_id != null ? Number(body.portfolio_id) : null);
});

// ---------------------------------------------------------------------------
// The adapter
// ---------------------------------------------------------------------------
async function demoAdapter(config: InternalAxiosRequestConfig): Promise<AxiosResponse> {
  const method = (config.method || "get").toLowerCase();
  // config.url is relative to baseURL ("/api"); strip a leading /api just in case.
  let url = config.url || "";
  url = url.replace(/^https?:\/\/[^/]+/, "").replace(/^\/api/, "");
  const path = url.split("?")[0];

  // Simulate a little latency so spinners/skeletons are visible.
  await new Promise((r) => setTimeout(r, 120));

  for (const route of routes) {
    if (route.method !== method) continue;
    const mm = path.match(route.re);
    if (!mm) continue;
    try {
      const data = await route.h({ config, body: parseBody(config), m: mm });
      return ok(data, config);
    } catch (e) {
      if (e instanceof DemoHttpError) {
        return Promise.reject({
          isAxiosError: true,
          config,
          message: typeof e.detail === "string" ? e.detail : "Request failed",
          response: { status: e.status, data: { detail: e.detail }, statusText: "Error", headers: {}, config },
        });
      }
      throw e;
    }
  }

  // Unmatched: log + return a benign empty payload so the UI never white-screens.
  // eslint-disable-next-line no-console
  console.warn(`[demo] unhandled ${method.toUpperCase()} ${path} — returning empty`);
  return ok([], config);
}

/** Swap the live axios client onto the demo adapter. Call once at boot. */
export function installDemoAdapter(): void {
  apiClient.defaults.adapter = demoAdapter as any;
  // eslint-disable-next-line no-console
  console.info("[demo] in-browser mock backend active (no server). Seeded data persists to localStorage.");
}
