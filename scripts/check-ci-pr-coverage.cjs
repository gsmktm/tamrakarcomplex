const fs = require("node:fs");
const path = require("node:path");

const workflowPath = path.join(process.cwd(), ".github", "workflows", "ci.yml");
const workflow = fs.readFileSync(workflowPath, "utf8");
const pullRequestTrigger = workflow.match(
  /^  pull_request:\s*\r?\n((?:(?: {4,}).*\r?\n)*)/m,
);

if (!pullRequestTrigger) {
  throw new Error("CI must declare a pull_request trigger.");
}

if (/^\s+branches(?:-ignore)?\s*:/m.test(pullRequestTrigger[1])) {
  throw new Error(
    "CI pull_request trigger must not filter base branches; stacked PRs need the same quality gates.",
  );
}

console.log("PASS: CI pull_request trigger covers stacked PR base branches.");
