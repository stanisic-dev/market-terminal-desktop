import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: [
      "**/dist/**",
      "**/coverage/**",
      "target/**",
      "src-tauri/**",
      "test-results/**",
      "playwright-report/**",
      "tools/out/**",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: { globals: { window: "readonly", document: "readonly" } },
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
      "no-console": ["warn", { allow: ["warn", "error"] }],
      // Native dialogs are banned in this app; use the modal and toasts in ui/src/ui.ts.
      "no-alert": "error",
    },
  },
  {
    files: ["tools/**/*.{mjs,js}"],
    languageOptions: { globals: { process: "readonly", console: "readonly", setTimeout: "readonly" } },
    rules: { "no-console": "off" },
  },
);
