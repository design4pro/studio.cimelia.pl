// Staged gate for production (plan docs/plans/studio-staging.md §3.6, App. A1.3, D6). List L.
// Runs before any remote step of deploy-production and fails closed. Imports only node: built-ins (A2 rule 7).
// usage (in the deploy-production job, from the checkout root, fetch-depth 0):
//   GH_TOKEN=<github.token> REPO=<github.repository> ACTOR=<github.actor> TRIGGERING_ACTOR=<github.triggering_actor>
//   RELEASE_MERGER=<vars.RELEASE_MERGER> node .github/scripts/staged-gate.mjs
// Reads Actions runs and jobs, never deployments or commit statuses (audit M3; P37).
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const WORKFLOW_PATH = ".github/workflows/deploy.yml";
export const STAGING_JOB = "deploy-staging";
/** The job step in deploy-staging that runs only when the action really deployed (not on a stale-commit skip). */
export const DEPLOYED_STEP = "deployed";

/** The newest run by created_at (the API sort order is undocumented, so sort here), or null. */
export function newestRun(runs) {
  if (!Array.isArray(runs) || runs.length === 0) return null;
  return [...runs].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)) || (b.id ?? 0) - (a.id ?? 0))[0];
}

/**
 * Pure. facts: {
 *   parents: string[]            parents of HEAD (the pushed main commit)
 *   secondParentOnDevelop: bool  `git merge-base --is-ancestor HEAD^2 origin/develop`
 *   treeEqual: bool              `git diff --quiet HEAD^2 HEAD`
 *   runs: object[]               deploy.yml runs for branch=develop, event=push, head_sha=HEAD^2
 *   jobsRunId: number|null       the run the jobs list belongs to
 *   jobs: object[]               jobs of that run (latest attempt)
 *   actor, triggeringActor, releaseMerger: string
 * }
 * Returns the broken conditions; [] means production may deploy.
 */
export function stagedGateProblems(facts) {
  const p = [];
  const parents = Array.isArray(facts?.parents) ? facts.parents : [];
  // 1. A merge commit with exactly two parents.
  if (parents.length !== 2) {
    p.push(`HEAD must be a merge commit with exactly 2 parents, has ${parents.length}`);
    return p.concat(actorProblems(facts));
  }
  const second = parents[1];
  // 2. HEAD^2 is on develop.
  if (facts.secondParentOnDevelop !== true) p.push(`HEAD^2 ${second} is not an ancestor of origin/develop`);
  // 3. Same tree as staging ran.
  if (facts.treeEqual !== true) p.push(`the tree of HEAD differs from HEAD^2 ${second}`);
  // 4. Staging deployed this tree, read from the Actions runs and jobs API.
  const run = newestRun(facts.runs);
  if (!run) p.push(`no ${WORKFLOW_PATH} push run on develop for ${second}`);
  else {
    if (run.path !== WORKFLOW_PATH) p.push(`newest run ${run.id}: path is ${JSON.stringify(run.path)}`);
    if (run.head_branch !== "develop") p.push(`newest run ${run.id}: head_branch is ${JSON.stringify(run.head_branch)}`);
    if (run.event !== "push") p.push(`newest run ${run.id}: event is ${JSON.stringify(run.event)}`);
    if (run.head_sha !== second) p.push(`newest run ${run.id}: head_sha is ${JSON.stringify(run.head_sha)}, expected ${second}`);
    if (run.conclusion === null || run.conclusion === undefined) p.push(`newest run ${run.id} has not finished`);
    if (facts.jobsRunId !== run.id) p.push(`jobs were read for run ${facts.jobsRunId}, not the newest run ${run.id}`);
    else {
      const jobs = Array.isArray(facts.jobs) ? facts.jobs.filter((j) => j?.name === STAGING_JOB) : [];
      if (jobs.length !== 1) p.push(`run ${run.id}: expected one job named ${STAGING_JOB}, found ${jobs.length}`);
      else {
        const [job] = jobs;
        if (job.conclusion !== "success") p.push(`run ${run.id}: ${STAGING_JOB} conclusion is ${JSON.stringify(job.conclusion)}`);
        const steps = Array.isArray(job.steps) ? job.steps.filter((s) => s?.name === DEPLOYED_STEP) : [];
        if (steps.length !== 1 || steps[0].conclusion !== "success") {
          p.push(`run ${run.id}: ${STAGING_JOB} did not deploy (step "${DEPLOYED_STEP}" is not success; a stale-commit skip does not count)`);
        }
      }
    }
  }
  return p.concat(actorProblems(facts));
}

// 5. The merge was made by RELEASE_MERGER (refuses other identities only: agents use the same login, Q8).
function actorProblems(facts) {
  const p = [];
  const m = facts?.releaseMerger;
  if (typeof m !== "string" || !/^[A-Za-z0-9-]{1,39}$/.test(m)) p.push("RELEASE_MERGER is unset or malformed");
  else {
    if (facts.actor !== m) p.push(`github.actor ${JSON.stringify(facts.actor)} is not RELEASE_MERGER`);
    if (facts.triggeringActor !== m) p.push(`github.triggering_actor ${JSON.stringify(facts.triggeringActor)} is not RELEASE_MERGER`);
  }
  return p;
}

// ---------------------------------------------------------------- fact gathering (CLI only)

const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
const gitOk = (...args) => {
  try { execFileSync("git", args, { stdio: "ignore" }); return true; } catch { return false; }
};

async function api(path) {
  const base = process.env.GITHUB_API_URL || "https://api.github.com";
  const res = await fetch(`${base}${path}`, {
    headers: {
      authorization: `Bearer ${process.env.GH_TOKEN}`,
      accept: "application/vnd.github+json",
      "x-github-api-version": "2022-11-28",
      "user-agent": "deploy-staged-gate",
    },
  });
  if (!res.ok) throw new Error(`GET ${path}: HTTP ${res.status}`);
  return res.json();
}

async function gather() {
  const repo = process.env.REPO;
  if (!repo || !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) throw new Error("REPO is unset or malformed");
  if (!process.env.GH_TOKEN) throw new Error("GH_TOKEN is unset");
  const parents = git("rev-list", "--parents", "-n", "1", "HEAD").split(/\s+/).slice(1);
  const facts = {
    parents,
    secondParentOnDevelop: false,
    treeEqual: false,
    runs: [],
    jobsRunId: null,
    jobs: [],
    actor: process.env.ACTOR,
    triggeringActor: process.env.TRIGGERING_ACTOR,
    releaseMerger: process.env.RELEASE_MERGER,
  };
  if (parents.length !== 2) return facts;
  const second = parents[1];
  facts.secondParentOnDevelop = gitOk("merge-base", "--is-ancestor", second, "refs/remotes/origin/develop");
  facts.treeEqual = gitOk("diff", "--quiet", second, "HEAD");
  const q = new URLSearchParams({ branch: "develop", event: "push", head_sha: second, per_page: "100" });
  const runs = await api(`/repos/${repo}/actions/workflows/deploy.yml/runs?${q}`);
  facts.runs = Array.isArray(runs?.workflow_runs) ? runs.workflow_runs : [];
  const run = newestRun(facts.runs);
  if (run) {
    const jobs = await api(`/repos/${repo}/actions/runs/${Number(run.id)}/jobs?per_page=100`);
    facts.jobsRunId = run.id;
    facts.jobs = Array.isArray(jobs?.jobs) ? jobs.jobs : [];
  }
  return facts;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const facts = await gather();
    const run = newestRun(facts.runs);
    console.log(`gate facts: parents=${facts.parents.join(",")} onDevelop=${facts.secondParentOnDevelop} treeEqual=${facts.treeEqual} ` +
      `stagingRun=${run ? `${run.id} ${run.path} ${run.head_branch} ${run.event} ${run.head_sha} ${run.conclusion}` : "none"} ` +
      `actor=${facts.actor} triggering_actor=${facts.triggeringActor}`);
    const problems = stagedGateProblems(facts);
    if (problems.length) {
      for (const m of problems) console.error(`::error::staged gate: ${m}`);
      process.exit(1);
    }
    console.log("staged gate ok: production deploys the tree staging deployed");
  } catch (e) {
    console.error(`::error::staged gate: ${e instanceof Error ? e.message : String(e)}`);
    process.exit(1);
  }
}
