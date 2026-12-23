import cloudflare from "@cloudflare/oxlint-config";
import { defineConfig } from "oxlint";

import formatting from "./oxlint.format.ts";

export default defineConfig({
  extends: [cloudflare],
  ...formatting,
  env: { ...cloudflare.env },
  ignorePatterns: [...cloudflare.ignorePatterns, ...formatting.ignorePatterns],
  plugins: [...(cloudflare.plugins ?? []), "nextjs"],
  // Keep the original correctness checks even where the preset defers to TS.
  rules: {
    ...formatting.rules,
    "jsx-a11y/label-has-associated-control": [
      "error",
      { controlComponents: ["Input"], depth: 4 },
    ],
    // Live regions, labelled SVGs and splitters do not have equivalent native controls.
    "jsx-a11y/prefer-tag-over-role": "off",
    "no-unused-vars": "error",
    "typescript/await-thenable": "error",
  },
  overrides: [
    {
      files: ["apps/web/lib/mcp/client.ts"],
      rules: { "quality/no-unsafe-dictionary-type": "off" },
    },
    {
      files: ["apps/web/components/workspace/resize-handle.tsx"],
      rules: { "jsx-a11y/no-noninteractive-tabindex": "off" },
    },
    {
      files: ["apps/web/components/agent/draft-panel.tsx"],
      rules: { "jsx-a11y/no-noninteractive-element-interactions": "off" },
    },
    {
      files: ["packages/ui/tests/controls.test.tsx"],
      rules: { "import/no-duplicates": "off" },
    },
    {
      files: ["apps/web/lib/workspace/session.ts", "apps/web/tests/**/*.ts"],
      rules: { "import/no-namespace": "off" },
    },
    {
      files: [
        "apps/web/lib/workspace/vault.ts",
        "apps/web/lib/channels/store.ts",
        "apps/web/tests/**/*.ts",
      ],
      rules: { "quality/no-unknown-returns": "off" },
    },
    {
      files: [
        "apps/web/lib/mcp/network.ts",
        "apps/web/tests/unit/agent/workspace.test.ts",
      ],
      rules: { "quality/no-chained-type-assertions": "off" },
    },
    {
      files: [
        "apps/web/lib/docs/source.ts",
        "apps/web/lib/mcp/network.ts",
        "apps/web/tests/unit/agent/workspace.test.ts",
      ],
      rules: { "typescript/no-unsafe-type-assertion": "off" },
    },
    {
      files: ["**/*.{ts,tsx,mts,cts}"],
      rules: {
        "constructor-super": "error",
        "getter-return": "error",
        "no-class-assign": "error",
        "no-const-assign": "error",
        "no-dupe-class-members": "error",
        "no-dupe-keys": "error",
        "no-func-assign": "error",
        "no-import-assign": "error",
        "no-new-native-nonconstructor": "error",
        "no-obj-calls": "error",
        "no-setter-return": "error",
        "no-this-before-super": "error",
        "no-unreachable": "error",
        "no-unsafe-negation": "error",
        "no-with": "error",
        "typescript/unbound-method": "error",
      },
    },
  ],
  categories: { correctness: "error" },
  options: { ...cloudflare.options, typeAware: true, typeCheck: true },
});
