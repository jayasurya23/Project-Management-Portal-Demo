import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter, HashRouter } from "react-router-dom";
import App from "./App";
import { AppProvider } from "./lib/state";
import { ConfirmProvider } from "./components/ConfirmDialog";
import AuthProvider from "./auth/AuthProvider";
import { msalInstance } from "./auth/msalConfig";
import { DEMO } from "./demo/flag";
import "./styles/index.css";

// React Router basename — set to Vite's BASE_URL so the SPA works when served
// from a GitHub Pages sub-path (e.g. /pmo360-demo/). Stripped of the trailing
// slash because BrowserRouter wants "/foo", not "/foo/".
const ROUTER_BASENAME = (import.meta.env.BASE_URL || "/").replace(/\/$/, "");

// MSAL.js v3 requires explicit initialization before any other API call.
// We try to initialise it first, but a failure here MUST NOT block render —
// otherwise the whole app white-screens whenever MSAL can't reach Microsoft
// or the configured redirect URI fails its origin checks (e.g. when
// accessed from a LAN IP that isn't HTTPS, which Microsoft rejects for
// SPAs). When init fails we still render the app; the Sign-in button just
// stays inert until conditions allow it.
function mount() {
  // HashRouter on the static GitHub Pages demo: deep links + refresh work with
  // zero server-side rewrite config. BrowserRouter (clean paths) elsewhere.
  const tree = (
    <AuthProvider>
      <AppProvider>
        <ConfirmProvider>
          <App />
        </ConfirmProvider>
      </AppProvider>
    </AuthProvider>
  );
  ReactDOM.createRoot(document.getElementById("root")!).render(
    <React.StrictMode>
      {DEMO ? (
        <HashRouter>{tree}</HashRouter>
      ) : (
        <BrowserRouter basename={ROUTER_BASENAME}>{tree}</BrowserRouter>
      )}
    </React.StrictMode>,
  );
}

// Static GitHub Pages demo: install the in-browser mock backend BEFORE mount
// (AppProvider fires its first fetches in a mount effect, so the adapter must
// already be attached). No backend, no MSAL — just render.
if (DEMO) {
  import("./demo/adapter").then((m) => {
    m.installDemoAdapter();
    mount();
  });
} else if (msalInstance) {
  msalInstance
    .initialize()
    .then(mount)
    .catch((err) => {
      // eslint-disable-next-line no-console
      console.warn(
        "[msal] initialize() failed — rendering app without auth. " +
          "Sign-in will be unavailable until the configured redirect URI is " +
          "valid (HTTPS or http://localhost):",
        err,
      );
      mount();
    });
} else {
  // msalInstance construction failed (see msalConfig.ts). Render anyway.
  mount();
}
