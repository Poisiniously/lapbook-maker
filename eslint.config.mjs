import js from "@eslint/js";
import globals from "globals";
import firebaseRulesPlugin from "@firebase/eslint-plugin-security-rules";

export default [
  {
    ignores: ["dist/**/*", "node_modules/**/*", ".playwright-cli/**/*"]
  },
  {
    files: ["app.js", "js/**/*.js"],
    ...js.configs.recommended,
    languageOptions: { sourceType: "module", globals: globals.browser }
  },
  {
    files: ["sw.js"],
    ...js.configs.recommended,
    languageOptions: { sourceType: "script", globals: globals.serviceworker }
  },
  {
    files: ["server.js", "lib/**/*.js", "tests/**/*.js"],
    ...js.configs.recommended,
    languageOptions: { sourceType: "module", globals: globals.node }
  },
  firebaseRulesPlugin.configs["flat/recommended"]
];
