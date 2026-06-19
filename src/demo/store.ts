/**
 * In-browser store for the static demo. Holds the entire dataset the mock
 * adapter (see ./adapter) reads + mutates. Persisted to localStorage so a
 * visitor's edits survive reloads; "Reset demo data" wipes it back to seed.
 *
 * This is NOT used in normal builds — only when VITE_DEMO=1.
 */
import type {
  Client,
  Project,
  ProjectMember,
  GlobalAttendee,
  Attendee,
  MeetingDetail,
  ActionItem,
  Note,
  Agenda,
  Schedule,
  Deliverable,
  MeetingTemplate,
  TimelineResource,
  TimelineProject,
  TimelineAssignment,
  TimelineTimeOff,
  ProposalOut,
  ProposalVersionDetail,
  ProposalLogos,
  MeResponse,
} from "@/lib/types";
import type { UserPreferences, MeetingAttachment, CalendarLinkOut } from "@/lib/api";
import { buildSeed } from "./seed";

/** A timeline project also remembers which proposal (if any) projected it,
 *  mirroring the backend's unique source_proposal_id column. */
export type DemoTimelineProject = TimelineProject & {
  source_proposal_id?: number | null;
};

/** A roster entry scoped to a portfolio. */
export type DemoProjectAttendee = Attendee & { project_id: number };

/** Persisted user identity used by /me and owner pickers. */
export interface DemoUser {
  id: number;
  oid: string;
  name: string;
  email: string;
  is_admin: boolean;
}

export interface DemoDB {
  /** Bumped whenever the seed shape changes so stale localStorage is discarded. */
  seedVersion: number;
  /** Monotonic id allocator shared across every collection. */
  nextId: number;

  me: MeResponse;
  users: DemoUser[];

  clients: Client[];
  projects: Project[];
  projectMembers: ProjectMember[];
  deliverables: Deliverable[];

  globalRoster: GlobalAttendee[];
  projectRoster: DemoProjectAttendee[];

  /** Full meeting detail; the list endpoint derives the lightweight summary. */
  meetings: MeetingDetail[];
  actions: ActionItem[];
  notes: Note[];
  agendas: Agenda[];
  schedules: Schedule[];
  templates: MeetingTemplate[];
  attachments: MeetingAttachment[];

  timelineResources: TimelineResource[];
  timelineProjects: DemoTimelineProject[];
  timelineAssignments: TimelineAssignment[];
  timelineTimeOff: TimelineTimeOff[];

  proposals: ProposalOut[];
  proposalVersions: ProposalVersionDetail[];
  proposalLogos: Record<number, ProposalLogos>;

  preferences: UserPreferences;
  calendarLinks: CalendarLinkOut[];
}

/** Bump this when buildSeed() changes so visitors get the new dataset. */
export const SEED_VERSION = 3;
const LS_KEY = "pmo360_demo_db_v1";

let _db: DemoDB | null = null;

function freshSeed(): DemoDB {
  const db = buildSeed();
  db.seedVersion = SEED_VERSION;
  return db;
}

/** Load the store from localStorage, falling back to a fresh seed when absent,
 *  corrupt, or from an older seed version. */
export function db(): DemoDB {
  if (_db) return _db;
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as DemoDB;
      if (parsed && parsed.seedVersion === SEED_VERSION) {
        _db = parsed;
        return _db;
      }
    }
  } catch {
    /* fall through to fresh seed */
  }
  _db = freshSeed();
  save();
  return _db;
}

/** Persist the current store. Cheap JSON dump — the dataset is small. */
export function save(): void {
  if (!_db) return;
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(_db));
  } catch {
    /* localStorage full / blocked — demo still works in-memory this session */
  }
}

/** Wipe back to the pristine seed (the "Reset demo data" control). */
export function resetDB(): void {
  _db = freshSeed();
  save();
}

/** Allocate a new unique id across all collections. */
export function nid(): number {
  const d = db();
  const id = d.nextId++;
  return id;
}
