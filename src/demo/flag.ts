/**
 * Single source of truth for "are we running as the static GitHub Pages demo?".
 *
 * Set at build time via `VITE_DEMO=1` (see .env.demo + the Pages workflow).
 * When true, the axios client is swapped onto an in-browser mock adapter
 * (see ./adapter) seeded with fictional data — there is NO backend. When
 * false (normal builds) nothing in this folder runs.
 */
export const DEMO = import.meta.env.VITE_DEMO === "1";

/** Neutral product identity for the public demo (no company branding). */
export const DEMO_BRAND = {
  title: "Cadence",
  tool_name: "PMO Workspace",
  tagline: "Plan meetings, track actions, and balance team capacity.",
  /** The fictional consultancy the demo "you" works at. */
  org: "Northwind Engineering",
};
