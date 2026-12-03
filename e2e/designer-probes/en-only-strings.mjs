// Writes e2e/.tmp/en-only.json: every en locale string that differs from pl (used by r23-polish.js).
// Run from studio/: node e2e/designer-probes/en-only-strings.mjs
import fs from "node:fs";
const en = (await import("../../app/locales/en/translation.ts")).default;
const pl = (await import("../../app/locales/pl/translation.ts")).default;
const out = [];
const walk = (a, b) => { for (const key of Object.keys(a)) { const v = a[key], w = b?.[key]; if (v && typeof v === "object") walk(v, w); else if (typeof v === "string" && v !== w && !v.includes("{{") && v.length >= 4 && /[a-z]/i.test(v)) out.push(v); } };
walk(en, pl);
fs.writeFileSync(new URL("../.tmp/en-only.json", import.meta.url), JSON.stringify([...new Set(out)]));
console.log(out.length);
