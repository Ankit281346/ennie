import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: ["class"],
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        background: "var(--bg)",
        surface: "var(--surface)",
        surfaceHover: "var(--surface-hover)",
        surfaceLow: "var(--surface-low)",
        surfaceContainer: "var(--surface-container)",
        surfaceBorder: "var(--border)",
        foreground: "var(--fg)",
        mutedFg: "var(--muted-fg)",
        accent: {
          DEFAULT: "var(--accent)",
          hover: "var(--accent-hover)",
          muted: "var(--accent-muted)",
          ink: "var(--accent-ink)",
        },
        safe: {
          DEFAULT: "var(--safe)",
          bg: "var(--safe-bg)",
          fg: "var(--safe-fg)",
        },
        warning: {
          DEFAULT: "var(--warning)",
          bg: "var(--warning-bg)",
          fg: "var(--warning-fg)",
        },
        danger: {
          DEFAULT: "var(--danger)",
          bg: "var(--danger-bg)",
          fg: "var(--danger-fg)",
        },
      },
      fontFamily: {
        headline: ['"Alatsi"', "ui-sans-serif", "system-ui", "sans-serif"],
        body: ['"Instrument Sans"', "ui-sans-serif", "system-ui", "sans-serif"],
        mono: ['"Red Hat Mono"', "ui-monospace", "SFMono-Regular", "monospace"],
      },
    },
  },
  plugins: [],
};

export default config;
