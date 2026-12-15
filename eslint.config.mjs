// Lint rules for the card and the Floorplan Editor (run in GitHub Actions).
import globals from "globals";

export default [
  { ignores: ["docs/**", "demo/device_floorplan_static/**"] },
  {
    files: ["**/*.js"],
    languageOptions: { ecmaVersion: "latest", sourceType: "module", globals: { ...globals.browser } },
    rules: {
      "no-undef": "error",
      "no-unreachable": "error",
      "no-dupe-keys": "error",
      "no-duplicate-case": "error",
      "no-redeclare": "error",
      "no-self-assign": "error",
      // 0.16.1: Re-Shape (wl…) is a library joined into both bundles; each uses only part of it
      "no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^(_|wl[A-Z])", caughtErrors: "none" }],
    },
  },
];
