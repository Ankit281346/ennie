import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: ["class"],
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        background: "#09090b",
        surface: "#111114",
        surfaceHover: "#18181c",
        border: "#27272a",
        accent: {
          DEFAULT: "#f97316",
          hover: "#ea580c",
          muted: "rgba(249, 115, 22, 0.14)",
        },
        safe: "#10b981",
        danger: "#ef4444",
      },
    },
  },
  plugins: [],
};

export default config;
