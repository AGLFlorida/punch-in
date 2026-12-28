import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";
import { defineConfig } from "eslint/config";
import next from "@next/eslint-plugin-next";
import reactHooks from "eslint-plugin-react-hooks";
import jsxA11y from "eslint-plugin-jsx-a11y";

export default defineConfig([
  { 
    files: ["src/**/*.{js,mjs,cjs,ts,mts,cts}"], 
    plugins: { js }, 
    extends: ["js/recommended"], 
    languageOptions: { globals: globals.browser },
  },
  tseslint.configs.recommended,
  // Registered without `files` so Next's build-time detection (which resolves
  // the config for eslint.config.mts itself) sees the plugin.
  { plugins: { "@next/next": next } },
  {
    files: ["src/**/*.{js,jsx,ts,tsx}"],
    rules: {
      ...next.configs["core-web-vitals"].rules,
      "@next/next/no-html-link-for-pages": "off"
    }
  },
  {
    files: ["src/**/*.{js,jsx,ts,tsx}"],
    extends: [reactHooks.configs.flat.recommended, jsxA11y.flatConfigs.recommended],
    rules: {
      // Advisory only: loading localStorage and IPC data in effects is an established pattern here.
      "react-hooks/set-state-in-effect": "warn"
    }
  },
  {
    ignores: [
      "dist/**",
      "**/.next/**",
      "**/*.d.ts",
      "out/**"
    ]
  }
]);
