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
        surfaceBorder: "var(--border)",
        foreground: "var(--fg)",
        mutedFg: "var(--muted-fg)",
        accent: {
          DEFAULT: "var(--accent)",
          hover: "var(--accent-hover)",
          muted: "var(--accent-muted)",
        },
        safe: {
          DEFAULT: "var(--safe)",
          bg: "var(--safe-bg)",
          fg: "var(--safe-fg)",
        },
        danger: {
          DEFAULT: "var(--danger)",
          bg: "var(--danger-bg)",
          fg: "var(--danger-fg)",
        },
      },
      fontFamily: {
        headline: ['"Space Grotesk"', "ui-sans-serif", "system-ui", "sans-serif"],
        body: ['"IBM Plex Sans"', "ui-sans-serif", "system-ui", "sans-serif"],
        mono: ['"IBM Plex Mono"', "ui-monospace", "SFMono-Regular", "monospace"],
      },
    },
  },
  plugins: [],
};

export default config;
