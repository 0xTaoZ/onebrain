import assert from "node:assert/strict";
import { parseUnifiedDiff } from "./parseDiff";
import {
  clampRangeToHunk,
  formatAnnotationsPrompt,
  orderLineRange,
  type DiffLineAnnotation,
} from "./diffAnnotations";

const sampleDiff = [
  "@@ -10,4 +10,4 @@",
  " const a = 1;",
  "-const b = 2;",
  "+const b = 3;",
  "+const c = 4;",
  " const d = 5;",
].join("\n");

const hunks = parseUnifiedDiff(sampleDiff);
assert.equal(hunks.length, 1);

assert.deepEqual(orderLineRange(15, 11), { startLine: 11, endLine: 15 });

const clamped = clampRangeToHunk(hunks[0], "new", 14, 9);
assert.equal(clamped.startLine, 10);
assert.equal(clamped.endLine, 13);
assert.ok(clamped.snippet.includes("const b = 3;"));
assert.ok(clamped.snippet.includes("const c = 4;"));

const annotations: DiffLineAnnotation[] = [
  {
    id: "ann-1",
    filePath: "src/app.ts",
    side: "new",
    startLine: 11,
    endLine: 12,
    snippet: "const b = 3;\nconst c = 4;",
    comment: "Extract both constants into a shared config object.",
  },
];

const prompt = formatAnnotationsPrompt(annotations, "claude");
assert.ok(prompt.startsWith("@claude Please update the diff"));
assert.ok(prompt.includes("`src/app.ts:L11-L12 (new)`"));
assert.ok(prompt.includes("Extract both constants into a shared config object."));

// eslint-disable-next-line no-console
console.log("diffAnnotations.test.ts passed");
