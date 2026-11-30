const fs = require("node:fs");
const path = require("node:path");

const workflowPaths = [
  ".github/workflows/ci.yml",
  ".github/workflows/security.yml",
];

for (const relativePath of workflowPaths) {
  const workflowPath = path.join(process.cwd(), relativePath);
  const workflow = fs.readFileSync(workflowPath, "utf8");
  const pullRequestTrigger = workflow.match(
    /^  pull_request:\s*\r?\n((?:(?: {4,}).*\r?\n)*)/m,
  );

  if (!pullRequestTrigger) {
    throw new Error(`${relativePath} must declare a pull_request trigger.`);
  }

  if (/^\s+branches(?:-ignore)?\s*:/m.test(pullRequestTrigger[1])) {
    throw new Error(
      `${relativePath} must not filter pull_request base branches; stacked PRs need the same checks.`,
    );
  }
}

console.log("PASS: CI and Security pull_request triggers cover stacked PR base branches.");
