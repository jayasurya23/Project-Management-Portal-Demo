/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        // Falls back to Helvetica when Jost isn't loaded.
        sans: ["Jost", "Helvetica", "system-ui", "sans-serif"],
      },
      colors: {
        // Neutral demo palette (indigo/slate accent). The `brand.*` token
        // names are kept so no component markup has to change — only the
        // hex values move from the original red to a generic indigo.
        brand: {
          red: "#4f46e5",
          darkred: "#4338ca",
          black: "#1e293b",
          gray: "#475569",
          lightgray: "#cbd5e1",
          nearwhite: "#e2e8f0",
          brown: "#5e4b40",
          brightred: "#6366f1",
          blue: "#0ea5e9",
          green: "#16a34a",
          brightgreen: "#22c55e",
          gold: "#d97706",
        },
        status: {
          open: {
            bg: "#e0e7ff",
            text: "#3730a3",
            border: "#4f46e5",
          },
          pending: {
            bg: "#fdeac0",
            text: "#5e3f00",
            border: "#c7bb2e",
          },
          completed: {
            bg: "#c7e9a3",
            text: "#1a3a04",
            border: "#278747",
          },
          cancelled: {
            bg: "#e6e7e8",
            text: "#1a1a1a",
            border: "#888780",
          },
        },
      },
      boxShadow: {
        card: "0 1px 2px rgba(0,0,0,0.04), 0 4px 12px rgba(0,0,0,0.04)",
      },
    },
  },
  plugins: [],
};
