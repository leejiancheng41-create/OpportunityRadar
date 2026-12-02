import type { Config } from "tailwindcss";

/**
 * Design tokens from ui-ux-pro-max design system (OpportunityRadar):
 * Flat style, teal primary #0D9488, orange accent #EA580C,
 * Plus Jakarta Sans, 150-200ms transitions, no shadows/gradients.
 */
const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        primary: {
          DEFAULT: "#0D9488",
          foreground: "#000000",
          soft: "#CCFBF1",
        },
        secondary: {
          DEFAULT: "#14B8A6",
          foreground: "#0F172A",
        },
        accent: {
          DEFAULT: "#EA580C",
          foreground: "#000000",
        },
        background: "#F0FDFA",
        foreground: "#134E4A",
        card: {
          DEFAULT: "#FFFFFF",
          foreground: "#134E4A",
        },
        muted: {
          DEFAULT: "#E8F1F4",
          foreground: "#475569",
        },
        "border-token": "#99F6E4",
        destructive: {
          DEFAULT: "#DC2626",
          foreground: "#FFFFFF",
        },
        ring: "#0D9488",
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', "system-ui", "sans-serif"],
      },
      transitionDuration: {
        fast: "150ms",
      },
      keyframes: {
        "fade-in": {
          from: { opacity: "0", transform: "translateY(4px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
      },
      animation: {
        "fade-in": "fade-in 180ms ease-out",
      },
    },
  },
  plugins: [],
};

export default config;
