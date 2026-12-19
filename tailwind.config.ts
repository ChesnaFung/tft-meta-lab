import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: "class",
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        hextech: {
          bg: "#090d16",
          panel: "#111827",
          card: "#161f33",
          border: "#25324d",
          gold: "#c8aa6e",
          goldLight: "#f0e6d2",
          cyan: "#0ac8b9",
        },
      },
    },
  },
  plugins: [],
};

export default config;
