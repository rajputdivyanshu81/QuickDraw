import { nextJsConfig } from "@repo/eslint-config/next-js";

/** @type {import("eslint").Linter.Config[]} */
export default [
    ...nextJsConfig,
    {
        // The elements in the 3D scene are three.js objects, not HTML
        files: ["components/home/stage/StageScene.tsx"],
        rules: { "react/no-unknown-property": "off" },
    },
    { ignores: [".next/**", "next-env.d.ts"] },
];
