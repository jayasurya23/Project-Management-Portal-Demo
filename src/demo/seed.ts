/**
 * Fictional, fully cross-linked seed dataset for the static demo.
 *
 * Everything here is invented — companies, people, projects. No real client
 * or employee data. The mock adapter computes dashboards / metrics / search /
 * timeline-load from these records so the whole app stays internally
 * consistent.
 */
import type {
  ActionItem,
  Agenda,
  AgendaItem,
  Attendee,
  Client,
  Deliverable,
  DiscussionPoint,
  MeetingDeliverable,
  MeetingDetail,
  MeetingTemplate,
  Note,
  Project,
  ProjectMember,
  ProposalItemNode,
  ProposalOut,
  ProposalVersionDetail,
  ScheduleItem,
  Schedule,
  TimelineAssignment,
  TimelineProject,
  TimelineResource,
} from "@/lib/types";
import type { DemoDB, DemoUser, DemoProjectAttendee } from "./store";

// ---- id allocator -----------------------------------------------------------
let _id = 1;
const ID = () => _id++;

// ---- tiny date helpers (work in plain strings; no external dep) -------------
function iso(d: Date): string {
  return d.toISOString().slice(0, 10);
}
function addDays(base: string, n: number): string {
  const d = new Date(base + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return iso(d);
}
function mondayOf(base: string): string {
  const d = new Date(base + "T00:00:00Z");
  const dow = d.getUTCDay(); // 0 Sun..6 Sat
  const delta = dow === 0 ? -6 : 1 - dow;
  return addDays(base, delta);
}
/** Add N business days (skip Sat/Sun). */
function addWorkdays(base: string, n: number): string {
  let cur = base;
  let left = n;
  while (left > 0) {
    cur = addDays(cur, 1);
    const dow = new Date(cur + "T00:00:00Z").getUTCDay();
    if (dow !== 0 && dow !== 6) left--;
  }
  return cur;
}

// Anchor the dataset around a fixed "present" so it always looks current-ish.
const TODAY = "2026-06-15";
const initials = (name: string) =>
  name
    .split(/\s+/)
    .map((p) => p[0])
    .join("")
    .slice(0, 3)
    .toUpperCase();

// ---- people -----------------------------------------------------------------
const ORG = "Northwind Engineering";
const userDefs = [
  { name: "Alex Morgan", email: "alex.morgan@northwind.example", is_admin: true },
  { name: "Jordan Lee", email: "jordan.lee@northwind.example", is_admin: false },
  { name: "Priya Nair", email: "priya.nair@northwind.example", is_admin: false },
  { name: "Sam Rivera", email: "sam.rivera@northwind.example", is_admin: false },
  { name: "Taylor Brooks", email: "taylor.brooks@northwind.example", is_admin: false },
  { name: "Devin Park", email: "devin.park@northwind.example", is_admin: false },
];

export function buildSeed(): DemoDB {
  _id = 1;

  // ---- users + me ----
  const users: DemoUser[] = userDefs.map((u) => ({
    id: ID(),
    oid: `demo-${u.email}`,
    name: u.name,
    email: u.email,
    is_admin: u.is_admin,
  }));
  const me = {
    id: users[0].id,
    oid: users[0].oid,
    email: users[0].email,
    name: users[0].name,
    is_admin: true,
  };
  const stub = (u: DemoUser) => ({ id: u.id, name: u.name, email: u.email });

  // ---- clients ----
  const clientDefs = [
    { name: "Solstice Renewables", email_domain: "solstice.example" },
    { name: "Cascade Power Partners", email_domain: "cascadepower.example" },
    { name: "Granite Ridge Energy", email_domain: "graniteridge.example" },
    { name: "Meridian Solar", email_domain: "meridiansolar.example" },
  ];
  const clients: Client[] = clientDefs.map((c) => ({
    id: ID(),
    name: c.name,
    email_domain: c.email_domain,
    created_at: "2025-09-01T00:00:00Z",
  }));

  // ---- portfolios (projects) ----
  const projects: Project[] = [];
  const P = (
    clientName: string,
    name: string,
    scope: string,
    version: string,
    subs: string[],
  ) => {
    const client = clients.find((c) => c.name === clientName)!;
    const p: Project = {
      id: ID(),
      client_id: client.id,
      name,
      scope,
      schedule_version: version,
      sub_projects_json: subs,
      created_at: "2025-10-01T00:00:00Z",
    };
    projects.push(p);
    return p;
  };
  const cedarFlats = P(
    "Solstice Renewables",
    "Cedar Flats Solar",
    "120 MW utility-scale PV + 40 MW/160 MWh BESS interconnection",
    "V3",
    ["PV Array", "BESS", "Substation", "Gen-tie"],
  );
  const birchHollow = P(
    "Solstice Renewables",
    "Birch Hollow Storage",
    "80 MW/320 MWh standalone battery storage interconnection",
    "V2",
    ["BESS", "Collector", "POI"],
  );
  const ridgeline = P(
    "Cascade Power Partners",
    "Ridgeline 230kV Interconnect",
    "230kV transmission interconnect + switchyard",
    "V1",
    ["Switchyard", "Line", "Protection"],
  );
  const graniteBESS = P(
    "Granite Ridge Energy",
    "Granite Ridge BESS",
    "200 MW/800 MWh battery storage facility",
    "V2",
    ["BESS", "Substation", "Civil"],
  );
  const marigold = P(
    "Meridian Solar",
    "Marigold PV Cluster",
    "Three co-located 60 MW PV sites sharing a POI",
    "V1",
    ["Site A", "Site B", "Site C", "Shared POI"],
  );

  // ---- project members ----
  const projectMembers: ProjectMember[] = [];
  const addMember = (project: Project, u: DemoUser) =>
    projectMembers.push({
      id: ID(),
      project_id: project.id,
      user_id: u.id,
      user: stub(u),
      created_at: "2025-10-05T00:00:00Z",
    });
  addMember(cedarFlats, users[0]);
  addMember(cedarFlats, users[1]);
  addMember(cedarFlats, users[2]);
  addMember(birchHollow, users[0]);
  addMember(birchHollow, users[3]);
  addMember(ridgeline, users[1]);
  addMember(ridgeline, users[4]);
  addMember(graniteBESS, users[0]);
  addMember(graniteBESS, users[3]);
  addMember(marigold, users[2]);

  // ---- rosters ----
  const att = (name: string, org: string, email?: string): Attendee => ({
    id: ID(),
    full_name: name,
    initials: initials(name),
    organization: org,
    email: email ?? null,
  });
  const globalRoster: Attendee[] = [
    att("Alex Morgan", ORG, "alex.morgan@northwind.example"),
    att("Jordan Lee", ORG, "jordan.lee@northwind.example"),
    att("Priya Nair", ORG, "priya.nair@northwind.example"),
    att("Sam Rivera", ORG, "sam.rivera@northwind.example"),
    att("Taylor Brooks", ORG, "taylor.brooks@northwind.example"),
    att("Devin Park", ORG, "devin.park@northwind.example"),
  ];
  const projectRoster: DemoProjectAttendee[] = [];
  const addRoster = (project: Project, name: string, org: string, email?: string) =>
    projectRoster.push({ ...att(name, org, email), project_id: project.id });
  // Northwind side + a couple of client-side reps per portfolio.
  addRoster(cedarFlats, "Alex Morgan", ORG, "alex.morgan@northwind.example");
  addRoster(cedarFlats, "Priya Nair", ORG, "priya.nair@northwind.example");
  addRoster(cedarFlats, "Dana Wells", "Solstice Renewables", "dana.wells@solstice.example");
  addRoster(cedarFlats, "Owen Childs", "Northgate Utility", "owen.childs@northgate.example");
  addRoster(birchHollow, "Alex Morgan", ORG, "alex.morgan@northwind.example");
  addRoster(birchHollow, "Sam Rivera", ORG, "sam.rivera@northwind.example");
  addRoster(birchHollow, "Dana Wells", "Solstice Renewables", "dana.wells@solstice.example");
  addRoster(ridgeline, "Jordan Lee", ORG, "jordan.lee@northwind.example");
  addRoster(ridgeline, "Maya Flores", "Cascade Power Partners", "maya.flores@cascadepower.example");
  addRoster(graniteBESS, "Alex Morgan", ORG, "alex.morgan@northwind.example");
  addRoster(graniteBESS, "Sam Rivera", ORG, "sam.rivera@northwind.example");
  addRoster(graniteBESS, "Leo Vance", "Granite Ridge Energy", "leo.vance@graniteridge.example");
  addRoster(marigold, "Priya Nair", ORG, "priya.nair@northwind.example");
  addRoster(marigold, "Nina Okafor", "Meridian Solar", "nina.okafor@meridiansolar.example");

  // ---- deliverables per portfolio ----
  const deliverables: Deliverable[] = [];
  const addDeliv = (
    project: Project,
    segment: string,
    task: string,
    start: string,
    delivery: string,
  ) =>
    deliverables.push({
      id: ID(),
      project_id: project.id,
      project_segment: segment,
      task,
      start_status: start,
      delivery_date: delivery,
      source: "schedule",
      schedule_version_added: project.schedule_version ?? "V1",
    });
  addDeliv(cedarFlats, "Substation", "30% Design package", "In progress", "2026-06-26");
  addDeliv(cedarFlats, "Gen-tie", "Route study", "Not started", "2026-07-10");
  addDeliv(cedarFlats, "PV Array", "DC system sizing", "In progress", "2026-07-03");
  addDeliv(birchHollow, "BESS", "Interconnection application", "In progress", "2026-06-30");
  addDeliv(ridgeline, "Switchyard", "Relay coordination study", "Not started", "2026-07-17");
  addDeliv(graniteBESS, "Substation", "60% civil/structural", "In progress", "2026-07-24");
  addDeliv(marigold, "Shared POI", "Single-line diagram", "In progress", "2026-07-08");

  // =====================================================================
  // Meetings (full detail) + the actions raised in them
  // =====================================================================
  const meetings: MeetingDetail[] = [];
  const actions: ActionItem[] = [];

  const DISCIPLINES = ["Electrical", "Civil", "Structural", "General"];

  interface MtgSpec {
    project: Project;
    daysAgo: number;
    title: string;
    stage: "draft" | "final" | "sent";
    attendees: [string, string][]; // [name, org]
    agenda: [string, string][]; // [text, discipline]
    discussion: [string, string][]; // [discipline, content]
    actions: {
      text: string;
      owner: string;
      ownerUser?: DemoUser;
      dueInDays: number;
      status: string;
      closed?: boolean;
    }[];
    deliverables: [string, string, boolean, boolean][]; // segment, task, carried, risk
    summary?: string;
    closing?: string;
  }

  const mkMeeting = (spec: MtgSpec) => {
    const meeting_date = addDays(TODAY, -spec.daysAgo);
    const mid = ID();
    const attendees = spec.attendees.map(([name, org]) => ({
      id: ID(),
      full_name: name,
      initials: initials(name),
      organization: org,
      email: null,
    }));
    const agenda_items: AgendaItem[] = spec.agenda.map(([text, disc], i) => ({
      id: ID(),
      order_index: i,
      text,
      discipline: disc,
    }));
    const discussion_points: DiscussionPoint[] = spec.discussion.map(
      ([disc, content], i) => ({
        id: ID(),
        parent_id: null,
        order_index: i,
        label: disc,
        content,
        discipline: disc,
        ai_extracted: true,
        sub_points: [],
      }),
    );
    const raised: ActionItem[] = spec.actions.map((a) => {
      const aid = ID();
      const item: ActionItem = {
        id: aid,
        project_id: spec.project.id,
        originating_meeting_id: mid,
        closed_in_meeting_id: a.closed ? mid : null,
        text: a.text,
        owner: a.owner,
        owner_user_id: a.ownerUser?.id ?? null,
        owner_user: a.ownerUser ? stub(a.ownerUser) : null,
        due_date: addDays(meeting_date, a.dueInDays),
        status: a.status,
        created_by: stub(users[0]),
        updated_by: stub(users[0]),
        created_at: meeting_date + "T16:00:00Z",
        updated_at: meeting_date + "T16:00:00Z",
      };
      actions.push(item);
      return item;
    });
    const meeting_deliverables: MeetingDeliverable[] = spec.deliverables.map(
      ([segment, task, carried, risk], i) => ({
        id: ID(),
        order_index: i,
        carried_from_prior: carried,
        risk_flag: risk,
        deliverable: {
          id: ID(),
          project_id: spec.project.id,
          project_segment: segment,
          task,
          start_status: "In progress",
          delivery_date: addDays(meeting_date, 14),
          source: "meeting",
          schedule_version_added: spec.project.schedule_version ?? "V1",
        },
      }),
    );
    const detail: MeetingDetail = {
      id: mid,
      project_id: spec.project.id,
      meeting_date,
      title: spec.title,
      stage: spec.stage,
      schedule_version_at_meeting: spec.project.schedule_version ?? "V1",
      version: 1,
      created_by: stub(users[0]),
      updated_by: stub(users[0]),
      created_at: meeting_date + "T15:00:00Z",
      updated_at: meeting_date + "T17:00:00Z",
      raw_notes:
        `Weekly coordination call for ${spec.project.name}. ` +
        spec.discussion.map(([d, c]) => `${d}: ${c}`).join(" "),
      closing_remarks: spec.closing ?? "Next sync same time next week.",
      executive_summary:
        spec.summary ??
        `${spec.project.name} remains on track. ${raised.length} action item(s) captured; key focus is the upcoming design submittal.`,
      attendees,
      agenda_items,
      discussion_points,
      raised_actions: raised,
      meeting_deliverables,
      attachments: [],
    };
    meetings.push(detail);
    return detail;
  };

  // Cedar Flats — three meetings, an arc of progress.
  mkMeeting({
    project: cedarFlats,
    daysAgo: 35,
    title: "Cedar Flats — Weekly Coordination",
    stage: "sent",
    attendees: [
      ["Alex Morgan", ORG],
      ["Priya Nair", ORG],
      ["Dana Wells", "Solstice Renewables"],
      ["Owen Childs", "Northgate Utility"],
    ],
    agenda: [
      ["Interconnection study status", "Electrical"],
      ["Grading plan review", "Civil"],
      ["Schedule check-in", "General"],
    ],
    discussion: [
      ["Electrical", "Utility returned facilities study comments; POI relay scheme confirmed at 230kV."],
      ["Civil", "Grading plan 60% complete; stormwater pond location pending geotech."],
      ["General", "Targeting 30% design submittal in three weeks."],
    ],
    actions: [
      { text: "Resubmit facilities study responses to Northgate Utility", owner: "Alex Morgan", ownerUser: users[0], dueInDays: 7, status: "Completed", closed: true },
      { text: "Confirm stormwater pond siting with geotech vendor", owner: "Priya Nair", ownerUser: users[2], dueInDays: 10, status: "Completed", closed: true },
    ],
    deliverables: [["Substation", "30% Design package", false, false]],
  });
  mkMeeting({
    project: cedarFlats,
    daysAgo: 14,
    title: "Cedar Flats — Weekly Coordination",
    stage: "sent",
    attendees: [
      ["Alex Morgan", ORG],
      ["Priya Nair", ORG],
      ["Dana Wells", "Solstice Renewables"],
    ],
    agenda: [
      ["30% design package walkthrough", "Electrical"],
      ["Gen-tie route alternatives", "Civil"],
      ["Open items", "General"],
    ],
    discussion: [
      ["Electrical", "30% single-lines reviewed; collector feeder count reduced from 9 to 8."],
      ["Civil", "Two gen-tie routes carried forward; route B avoids wetland buffer."],
      ["General", "Client wants cost delta between routes by next week."],
    ],
    actions: [
      { text: "Produce cost comparison for gen-tie routes A vs B", owner: "Priya Nair", ownerUser: users[2], dueInDays: 7, status: "Open" },
      { text: "Update collector feeder schedule to 8 feeders", owner: "Jordan Lee", ownerUser: users[1], dueInDays: 5, status: "Pending" },
      { text: "Share geotech boring logs with structural", owner: "Sam Rivera", ownerUser: users[3], dueInDays: 9, status: "Open" },
    ],
    deliverables: [
      ["Gen-tie", "Route study", false, true],
      ["PV Array", "DC system sizing", true, false],
    ],
  });
  mkMeeting({
    project: cedarFlats,
    daysAgo: 3,
    title: "Cedar Flats — Weekly Coordination",
    stage: "draft",
    attendees: [
      ["Alex Morgan", ORG],
      ["Priya Nair", ORG],
      ["Jordan Lee", ORG],
      ["Dana Wells", "Solstice Renewables"],
    ],
    agenda: [
      ["Gen-tie route decision", "Civil"],
      ["Protection & controls scope", "Electrical"],
      ["Schedule risks", "General"],
    ],
    discussion: [
      ["Civil", "Route B selected; ROW acquisition to start. Wetland delineation booked."],
      ["Electrical", "P&C scope expanded to include line differential — utility requirement."],
      ["General", "30% submittal slips one week due to P&C scope growth."],
    ],
    actions: [
      { text: "Kick off ROW acquisition for gen-tie route B", owner: "Dana Wells", dueInDays: 14, status: "Open" },
      { text: "Add line differential relays to P&C one-line", owner: "Jordan Lee", ownerUser: users[1], dueInDays: 6, status: "Open" },
    ],
    deliverables: [["Substation", "30% Design package", true, true]],
  });

  // Birch Hollow — two meetings.
  mkMeeting({
    project: birchHollow,
    daysAgo: 21,
    title: "Birch Hollow — Kickoff",
    stage: "sent",
    attendees: [
      ["Alex Morgan", ORG],
      ["Sam Rivera", ORG],
      ["Dana Wells", "Solstice Renewables"],
    ],
    agenda: [
      ["Project kickoff & scope", "General"],
      ["Interconnection approach", "Electrical"],
    ],
    discussion: [
      ["General", "Standalone 80MW/320MWh BESS; COD target Q4 2027."],
      ["Electrical", "Will pursue 100kV POI; awaiting utility queue position."],
    ],
    actions: [
      { text: "Submit interconnection application", owner: "Alex Morgan", ownerUser: users[0], dueInDays: 12, status: "Completed", closed: true },
      { text: "Stand up project SharePoint + roster", owner: "Sam Rivera", ownerUser: users[3], dueInDays: 4, status: "Completed", closed: true },
    ],
    deliverables: [["BESS", "Interconnection application", false, false]],
  });
  mkMeeting({
    project: birchHollow,
    daysAgo: 6,
    title: "Birch Hollow — Weekly Coordination",
    stage: "draft",
    attendees: [
      ["Alex Morgan", ORG],
      ["Sam Rivera", ORG],
      ["Dana Wells", "Solstice Renewables"],
    ],
    agenda: [
      ["Queue position update", "Electrical"],
      ["Site civil constraints", "Civil"],
    ],
    discussion: [
      ["Electrical", "Cluster study assignment expected within 30 days."],
      ["Civil", "Flood zone fringe on east parcel; pad elevations under review."],
    ],
    actions: [
      { text: "Request pad elevation survey for east parcel", owner: "Sam Rivera", ownerUser: users[3], dueInDays: 8, status: "Open" },
      { text: "Track cluster study assignment date", owner: "Alex Morgan", ownerUser: users[0], dueInDays: 20, status: "Pending" },
    ],
    deliverables: [["Collector", "Pad layout", false, true]],
  });

  // Ridgeline — one meeting (overdue action to show on dashboards).
  mkMeeting({
    project: ridgeline,
    daysAgo: 18,
    title: "Ridgeline — Transmission Coordination",
    stage: "sent",
    attendees: [
      ["Jordan Lee", ORG],
      ["Maya Flores", "Cascade Power Partners"],
    ],
    agenda: [
      ["Switchyard layout", "Electrical"],
      ["Relay coordination", "Electrical"],
      ["Line routing", "Civil"],
    ],
    discussion: [
      ["Electrical", "Breaker-and-a-half scheme adopted for the 230kV switchyard."],
      ["Civil", "Line route crosses one county road; permit lead time ~90 days."],
    ],
    actions: [
      { text: "Begin relay coordination study", owner: "Jordan Lee", ownerUser: users[1], dueInDays: 5, status: "Open" },
      { text: "File county road crossing permit", owner: "Taylor Brooks", ownerUser: users[4], dueInDays: 9, status: "Open" },
    ],
    deliverables: [["Switchyard", "Relay coordination study", false, true]],
  });

  // Granite Ridge — one meeting.
  mkMeeting({
    project: graniteBESS,
    daysAgo: 9,
    title: "Granite Ridge — Weekly Coordination",
    stage: "draft",
    attendees: [
      ["Alex Morgan", ORG],
      ["Sam Rivera", ORG],
      ["Leo Vance", "Granite Ridge Energy"],
    ],
    agenda: [
      ["60% civil/structural", "Structural"],
      ["Substation grounding", "Electrical"],
    ],
    discussion: [
      ["Structural", "Container foundations sized; seismic detailing in progress."],
      ["Electrical", "Grounding grid resistance target 1 ohm; soil resistivity rerun."],
    ],
    actions: [
      { text: "Rerun soil resistivity test at substation pad", owner: "Sam Rivera", ownerUser: users[3], dueInDays: 7, status: "Open" },
      { text: "Issue 60% civil/structural for review", owner: "Alex Morgan", ownerUser: users[0], dueInDays: 15, status: "Pending" },
    ],
    deliverables: [["Substation", "60% civil/structural", true, false]],
  });

  // Marigold — one meeting.
  mkMeeting({
    project: marigold,
    daysAgo: 5,
    title: "Marigold PV — Coordination",
    stage: "draft",
    attendees: [
      ["Priya Nair", ORG],
      ["Nina Okafor", "Meridian Solar"],
    ],
    agenda: [
      ["Shared POI single-line", "Electrical"],
      ["Three-site phasing", "General"],
    ],
    discussion: [
      ["Electrical", "Single POI feeds all three 60MW sites; shared 34.5kV collection."],
      ["General", "Site A leads by 6 weeks; B and C follow."],
    ],
    actions: [
      { text: "Issue shared POI single-line diagram", owner: "Priya Nair", ownerUser: users[2], dueInDays: 6, status: "Open" },
      { text: "Define three-site construction phasing", owner: "Nina Okafor", dueInDays: 12, status: "Open" },
    ],
    deliverables: [["Shared POI", "Single-line diagram", false, false]],
  });

  // =====================================================================
  // Notes
  // =====================================================================
  const notes: Note[] = [];
  const addNote = (
    project: Project,
    area: string,
    topic: string,
    action_needed: string,
    daysAgo: number,
    priority: string,
    status: string,
    followInDays: number | null,
  ) =>
    notes.push({
      id: ID(),
      project_id: project.id,
      project_area: area,
      source: "Planning",
      topic,
      action_needed,
      note_date: addDays(TODAY, -daysAgo),
      follow_up_date: followInDays == null ? null : addDays(TODAY, followInDays),
      priority,
      status,
      created_by: stub(users[0]),
      updated_by: stub(users[0]),
      created_at: addDays(TODAY, -daysAgo) + "T12:00:00Z",
      updated_at: addDays(TODAY, -daysAgo) + "T12:00:00Z",
    });
  addNote(cedarFlats, "Gen-tie", "Wetland buffer risk", "Confirm delineation before ROW", 8, "High", "Open", 3);
  addNote(cedarFlats, "Substation", "Long-lead transformer", "Place reservation with vendor", 12, "Medium", "Open", 10);
  addNote(birchHollow, "BESS", "Cluster study timing", "Watch for utility assignment", 6, "Medium", "Open", 20);
  addNote(ridgeline, "Line", "County permit lead time", "Submit crossing permit early", 16, "High", "Open", 2);
  addNote(graniteBESS, "Substation", "Soil resistivity uncertain", "Rerun test, may need more rods", 9, "Medium", "Open", 5);
  addNote(marigold, "POI", "Shared metering scheme", "Confirm revenue metering with utility", 5, "Low", "Open", 14);

  // =====================================================================
  // Agendas (next-week plan) for a couple of portfolios
  // =====================================================================
  const agendas: Agenda[] = [];
  const addAgenda = (project: Project, sourceMeeting: MeetingDetail) => {
    const upcoming = addDays(TODAY, 4);
    const openForProject = actions.filter(
      (a) => a.project_id === project.id && a.status !== "Completed" && a.status !== "Cancelled",
    );
    const ag: Agenda = {
      id: ID(),
      project_id: project.id,
      upcoming_date: upcoming,
      source_meeting_id: sourceMeeting.id,
      title: `${project.name} — Weekly Coordination`,
      meeting_duration_minutes: 60,
      schedule_version_override: null,
      version: 1,
      created_by: stub(users[0]),
      updated_by: stub(users[0]),
      disciplines_json: DISCIPLINES,
      dp_text_json: {
        Electrical: "Review open electrical items and design submittal readiness.",
        Civil: "Grading and ROW status.",
        Structural: "Foundation detailing progress.",
        General: "Schedule and risks.",
      },
      recap_text_json: {
        General: sourceMeeting.executive_summary ?? "",
      },
      attendees_json: sourceMeeting.attendees.map((a) => ({
        full_name: a.full_name,
        initials: a.initials,
        organization: a.organization,
      })),
      open_actions_json: openForProject.map((a) => ({
        text: a.text,
        owner: a.owner,
        due_date: a.due_date,
        status: a.status,
      })),
      risks_json: [
        { description: "30% submittal at risk from scope growth", impact: "Schedule", likelihood: "Medium", mitigation: "Add resource", owner: "Alex Morgan" },
      ],
      decisions_json: [
        { decision: "Select gen-tie route B", owner: "Client", needed_by: upcoming },
      ],
      schedule_changes_json: [],
      created_at: addDays(TODAY, -2) + "T12:00:00Z",
      updated_at: addDays(TODAY, -2) + "T12:00:00Z",
    };
    agendas.push(ag);
    return ag;
  };
  addAgenda(cedarFlats, meetings.find((m) => m.project_id === cedarFlats.id && m.stage === "draft")!);
  addAgenda(graniteBESS, meetings.find((m) => m.project_id === graniteBESS.id)!);

  // =====================================================================
  // Schedules (one per a couple of portfolios)
  // =====================================================================
  const schedules: Schedule[] = [];
  const schedItem = (
    order: number,
    indent: number,
    discipline: string,
    phase: string,
    task: string,
    duration: number | null,
    start: string | null,
    finish: string | null,
    milestone: boolean,
  ): ScheduleItem => ({
    id: ID(),
    order_index: order,
    indent_level: indent,
    discipline,
    phase,
    task,
    duration_days: duration,
    start_date: start,
    finish_date: finish,
    price: null,
    is_milestone: milestone,
  });
  schedules.push({
    id: ID(),
    project_id: cedarFlats.id,
    version: "V3",
    source_filename: "cedar_flats_schedule_v3.xlsx",
    source_format: "xlsx",
    project_start_date: "2026-05-01",
    total_duration_days: 180,
    total_price: 1_250_000,
    uploaded_at: addDays(TODAY, -20) + "T12:00:00Z",
    items: [
      schedItem(0, 0, "Electrical", "Design", "Electrical Engineering", 120, "2026-05-01", "2026-10-16", false),
      schedItem(1, 1, "Electrical", "30%", "30% Design milestone", 0, "2026-06-26", "2026-06-26", true),
      schedItem(2, 1, "Electrical", "60%", "60% Design milestone", 0, "2026-08-14", "2026-08-14", true),
      schedItem(3, 0, "Civil", "Design", "Civil Engineering", 110, "2026-05-08", "2026-10-09", false),
      schedItem(4, 1, "Civil", "IFC", "Civil IFC", 0, "2026-10-09", "2026-10-09", true),
    ],
  });

  // =====================================================================
  // Meeting templates
  // =====================================================================
  const templates: MeetingTemplate[] = [
    {
      id: ID(),
      project_id: cedarFlats.id,
      name: "Weekly Coordination",
      attendees_json: [
        { full_name: "Alex Morgan", initials: "AM", organization: ORG },
        { full_name: "Priya Nair", initials: "PN", organization: ORG },
        { full_name: "Dana Wells", initials: "DW", organization: "Solstice Renewables" },
      ],
      agenda_topics_json: [
        { text: "Open action review", discipline: "General" },
        { text: "Electrical design status", discipline: "Electrical" },
        { text: "Civil / sitework status", discipline: "Civil" },
        { text: "Schedule & risks", discipline: "General" },
      ],
      default_duration_minutes: 60,
      default_deliverables_json: [
        { project_segment: "Substation", task: "Design submittal", start_status: "In progress" },
      ],
      created_by: stub(users[0]),
      created_at: addDays(TODAY, -40) + "T12:00:00Z",
      updated_at: addDays(TODAY, -40) + "T12:00:00Z",
      last_used_at: addDays(TODAY, -3) + "T12:00:00Z",
    },
    {
      id: ID(),
      project_id: cedarFlats.id,
      name: "Design Review",
      attendees_json: [
        { full_name: "Alex Morgan", initials: "AM", organization: ORG },
        { full_name: "Jordan Lee", initials: "JL", organization: ORG },
      ],
      agenda_topics_json: [
        { text: "Drawing-by-drawing walkthrough", discipline: "Electrical" },
        { text: "Comment disposition", discipline: "General" },
      ],
      default_duration_minutes: 90,
      default_deliverables_json: [],
      created_by: stub(users[0]),
      created_at: addDays(TODAY, -30) + "T12:00:00Z",
      updated_at: addDays(TODAY, -30) + "T12:00:00Z",
      last_used_at: null,
    },
  ];

  // =====================================================================
  // Timeline estimator — resources, projects, assignments
  // =====================================================================
  const timelineResources: TimelineResource[] = [];
  let rOrder = 0;
  const R = (
    name: string,
    discipline: string,
    title: string | null,
    placeholder = false,
    userId: number | null = null,
  ) => {
    const r: TimelineResource = {
      id: ID(),
      name,
      user_id: userId,
      discipline,
      title,
      is_placeholder: placeholder,
      available_from: null,
      active: true,
      order_index: rOrder++,
    };
    timelineResources.push(r);
    return r;
  };
  const eAlex = R("Alex Morgan", "Electrical", "Engineering Manager", false, users[0].id);
  const eJordan = R("Jordan Lee", "Electrical", "EE II", false, users[1].id);
  const ePriya = R("Priya Nair", "Electrical", "EE III", false, users[2].id);
  const eDevin = R("Devin Park", "Electrical", "EE I", false, users[5].id);
  const eNewHire = R("New Hire (Electrical)", "Electrical", "TBD", true);
  const cSam = R("Sam Rivera", "Civil", "Civil Director", false, users[3].id);
  const cTaylor = R("Taylor Brooks", "Civil", "CE II", false, users[4].id);
  const cMorgan = R("Morgan Diaz", "Civil", "CE I", false);
  const sCasey = R("Casey Kim", "Structural", "SE II", false);
  const sRobin = R("Robin Shah", "Structural", "SE I", false);
  const wHa = R("Harper Quinn", "Water", "Water Lead", false);
  const vDraft = R("Drafting Vendor", "Vendors", "Sub", true);

  const timelineProjects: DemoTimelineProjectLocal[] = [];
  type DemoTimelineProjectLocal = TimelineProject & { source_proposal_id?: number | null };
  const TP = (
    name: string,
    client: string,
    status: string,
    sourceProposalId: number | null = null,
  ) => {
    const tp: DemoTimelineProjectLocal = {
      id: ID(),
      name,
      client,
      status,
      notes: null,
      version: 1,
      source_proposal_id: sourceProposalId,
    };
    timelineProjects.push(tp);
    return tp;
  };
  const tpCedar = TP("Cedar Flats Solar", "Solstice Renewables", "in_progress");
  const tpBirch = TP("Birch Hollow Storage", "Solstice Renewables", "on_hold");
  const tpRidge = TP("Ridgeline 230kV", "Cascade Power Partners", "in_progress");
  const tpGranite = TP("Granite Ridge BESS", "Granite Ridge Energy", "delayed");
  const tpMarigold = TP("Marigold PV Cluster", "Meridian Solar", "not_contracted");

  const timelineAssignments: TimelineAssignment[] = [];
  let aOrder = 0;
  const A = (
    tp: DemoTimelineProjectLocal,
    resource: TimelineResource | null,
    discipline: string,
    milestone: string | null,
    startMondayOffsetWeeks: number,
    lengthWorkdays: number,
    util: number,
    status?: string,
  ) => {
    const start = addDays(mondayOf(TODAY), startMondayOffsetWeeks * 7);
    const end = addWorkdays(start, Math.max(1, lengthWorkdays));
    timelineAssignments.push({
      id: ID(),
      timeline_project_id: tp.id,
      resource_id: resource?.id ?? null,
      discipline,
      milestone,
      start_date: start,
      end_date: end,
      utilization: util,
      status: status ?? null,
      label: null,
      order_index: aOrder++,
      version: 1,
      project_name: tp.name,
      client: tp.client,
      effective_status: status ?? tp.status,
    });
  };
  // Cedar Flats — a healthy spread.
  A(tpCedar, eAlex, "Electrical", "30% Design", -2, 15, 0.5);
  A(tpCedar, eJordan, "Electrical", "60% Design", 1, 20, 0.8);
  A(tpCedar, ePriya, "Electrical", "Gen-tie", 0, 10, 0.6);
  A(tpCedar, cSam, "Civil", "Grading", -1, 12, 0.4);
  A(tpCedar, cTaylor, "Civil", "ROW", 2, 15, 0.7);
  // Birch Hollow.
  A(tpBirch, eAlex, "Electrical", "Interconnection", 0, 8, 0.3, "on_hold");
  A(tpBirch, cMorgan, "Civil", "Site civil", 1, 10, 0.5, "on_hold");
  // Ridgeline.
  A(tpRidge, eJordan, "Electrical", "Relay study", 0, 12, 0.6);
  A(tpRidge, cTaylor, "Civil", "Line permit", 1, 8, 0.4);
  // Granite — deliberate over-allocation on Sam in one window.
  A(tpGranite, cSam, "Civil", "60% civil", 0, 15, 0.8, "delayed");
  A(tpGranite, sCasey, "Structural", "Foundations", 0, 18, 0.9);
  A(tpGranite, eDevin, "Electrical", "Grounding", 1, 10, 0.5);
  // Marigold (prospective).
  A(tpMarigold, ePriya, "Electrical", "Shared POI", 3, 12, 0.5, "not_contracted");
  A(tpMarigold, null, "Civil", "Site A civil", 4, 15, 1.0, "not_contracted");
  // A couple of unassigned bars to demo the palette / unassigned lane.
  A(tpGranite, null, "Structural", "Seismic detailing", 2, 10, 1.0, "delayed");

  // =====================================================================
  // Proposals (with editable trees) — a few, one linked to a portfolio
  // =====================================================================
  const proposals: ProposalOut[] = [];
  const proposalVersions: ProposalVersionDetail[] = [];
  const proposalLogos: Record<number, { company_logo: string | null; client_logo: string | null }> = {};

  const node = (
    name: string,
    indent: number,
    parentId: number | null,
    opts: Partial<ProposalItemNode> = {},
  ): ProposalItemNode => ({
    id: ID(),
    name,
    duration: opts.duration ?? 0,
    price: opts.price ?? 0,
    start_date: opts.start_date ?? "",
    end_date: opts.end_date ?? "",
    is_milestone: opts.is_milestone ?? false,
    indent_level: indent,
    predecessor_id: opts.predecessor_id ?? null,
    predecessor_type: "FS",
    predecessor_type_user_set: false,
    lag: 0,
    targeted_hours: opts.targeted_hours ?? null,
    is_start_pinned: opts.is_start_pinned ?? false,
    enabled: true,
    price_only: opts.price_only ?? false,
    show_start_date: opts.show_start_date ?? true,
    show_end_date: opts.show_end_date ?? true,
    locked: false,
    task_utilization: opts.task_utilization ?? null,
    parent_id: parentId,
    children: [],
  });

  /** Build a design-phase proposal tree: section -> dated milestones. */
  const buildProposalTree = (start: string): ProposalItemNode[] => {
    const elec = node("Electrical Engineering", 0, null, {
      start_date: start,
      end_date: addWorkdays(start, 90),
      duration: 90,
      price: 420_000,
      is_start_pinned: true,
    });
    elec.children = [
      node("30% Design", 1, elec.id, {
        is_milestone: true,
        duration: 20,
        start_date: start,
        end_date: addWorkdays(start, 20),
        price: 140_000,
      }),
      node("60% Design", 1, elec.id, {
        is_milestone: true,
        duration: 25,
        start_date: addWorkdays(start, 20),
        end_date: addWorkdays(start, 45),
        price: 150_000,
      }),
      node("90% / IFC", 1, elec.id, {
        is_milestone: true,
        duration: 45,
        start_date: addWorkdays(start, 45),
        end_date: addWorkdays(start, 90),
        price: 130_000,
      }),
    ];
    const civ = node("Civil Engineering", 0, null, {
      start_date: addWorkdays(start, 5),
      end_date: addWorkdays(start, 80),
      duration: 75,
      price: 260_000,
    });
    civ.children = [
      node("Grading & Drainage", 1, civ.id, {
        is_milestone: true,
        duration: 30,
        start_date: addWorkdays(start, 5),
        end_date: addWorkdays(start, 35),
        price: 130_000,
      }),
      node("Civil IFC", 1, civ.id, {
        is_milestone: true,
        duration: 45,
        start_date: addWorkdays(start, 35),
        end_date: addWorkdays(start, 80),
        price: 130_000,
      }),
    ];
    return [elec, civ];
  };

  const mkProposal = (
    title: string,
    customer: string,
    location: string,
    state: string,
    sizeMw: string,
    portfolioId: number | null,
    start: string,
  ) => {
    const pid = ID();
    const tree = buildProposalTree(start);
    const total = tree.reduce(
      (s, n) => s + n.price + n.children.reduce((cs, c) => cs + c.price, 0),
      0,
    );
    const vid = ID();
    const version: ProposalVersionDetail = {
      id: vid,
      proposal_id: pid,
      label: "V1",
      computed_start_date: start,
      computed_end_date: addWorkdays(start, 90),
      total_price: total,
      source_filename: null,
      source_format: "manual",
      linked_schedule_id: null,
      version: 1,
      created_at: addDays(TODAY, -25) + "T12:00:00Z",
      info: {
        project_name: title,
        customer_name: customer,
        project_location: location,
        project_state: state,
        project_size: sizeMw,
      },
      config: {
        fs_start_next_day: true,
        client_review_days: 5,
        schedule_table_modes: ["both", "dates", "price"],
      },
      tree,
    };
    proposalVersions.push(version);
    const proposal: ProposalOut = {
      id: pid,
      title,
      customer_name: customer,
      project_location: location,
      project_state: state,
      project_size_mw: sizeMw,
      portfolio_id: portfolioId,
      linked_schedule_id: null,
      current_version_id: vid,
      version: 1,
      created_at: addDays(TODAY, -25) + "T12:00:00Z",
      updated_at: addDays(TODAY, -25) + "T12:00:00Z",
    };
    proposals.push(proposal);
    proposalLogos[pid] = { company_logo: null, client_logo: null };
    return proposal;
  };
  mkProposal("Cedar Flats Solar — Engineering", "Solstice Renewables", "Kern County", "CA", "120", cedarFlats.id, "2026-05-01");
  mkProposal("Granite Ridge BESS — Engineering", "Granite Ridge Energy", "Pueblo County", "CO", "200", graniteBESS.id, "2026-06-01");
  mkProposal("Marigold PV Cluster — Engineering", "Meridian Solar", "Yuma County", "AZ", "180", null, "2026-07-01");

  // =====================================================================
  // Assemble
  // =====================================================================
  const db: DemoDB = {
    seedVersion: 0, // store.ts overwrites with SEED_VERSION
    nextId: _id,
    me,
    users,
    clients,
    projects,
    projectMembers,
    deliverables,
    globalRoster,
    projectRoster,
    meetings,
    actions,
    notes,
    agendas,
    schedules,
    templates,
    attachments: [],
    timelineResources,
    timelineProjects: timelineProjects as TimelineProject[] as DemoDB["timelineProjects"],
    timelineAssignments,
    timelineTimeOff: [],
    proposals,
    proposalVersions,
    proposalLogos,
    preferences: {
      default_project_id: cedarFlats.id,
      default_meeting_duration: 60,
      default_action_due_offset_days: 7,
      email_signature: "Alex Morgan\nNorthwind Engineering",
      auto_send_minutes_on_finalize: false,
    },
    calendarLinks: [],
  };
  db.nextId = _id;
  return db;
}
