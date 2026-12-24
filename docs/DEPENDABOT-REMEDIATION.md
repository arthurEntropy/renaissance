# Dependabot Alert Remediation Process

A repeatable process for resolving GitHub Dependabot alerts in this Yarn v1
workspace.

## 0. Check what is actually open

Weekly digest emails list alerts from the past week, including ones already fixed.
Check state before assuming work is needed:

```bash
gh api --paginate "repos/:owner/:repo/dependabot/alerts?state=open,fixed,dismissed&per_page=100" \
  --jq '.[] | .state' | sort | uniq -c
```

## 1. Gather the alerts

```bash
gh api --paginate "repos/:owner/:repo/dependabot/alerts?state=open&per_page=100" \
  --jq '.[] | [.security_advisory.severity, .dependency.package.name, .dependency.manifest_path, .security_vulnerability.vulnerable_version_range, (.security_vulnerability.first_patched_version.identifier // "none")] | @tsv' \
  | sort | uniq -c | sort -rn
```

- Use `state=open` and `--paginate`; the default call returns only 30 alerts.
- Use `.security_vulnerability` for the range and patched version. `.security_advisory.vulnerable_version_range` can be empty.
- Alerts are per manifest. Group by package before fixing them.

## 2. Find how each package is pulled in

```bash
npm ls <package>
grep -n -A3 '^"\?<package>@' yarn.lock
npm view <package> versions --json | tail     # find the patched / latest versions
npm view <package>@<ver> engines              # check Node compatibility
```

## 3. Fix

Prefer, in order:

1. Bump the direct dependency in the relevant `package.json`.
2. For transitive dependencies, pin a patched range in the ROOT `package.json`
   with `"resolutions": { "**/<pkg>": "^<patched>" }`. Add a matching
   `"overrides"` entry as well so npm-compatible tooling sees the same
   constraint.

Then regenerate the lockfile:

```bash
yarn install
```

Gotchas (learned the hard way):

- Adding an override/resolution does NOT always rewrite an already-pinned lock entry.
  Delete the stale `<pkg>@range:` block in `yarn.lock`, then rerun `yarn install`.
- `npm ls` reads `node_modules`, not the lockfile, so it can look fixed when the
  lockfile is not. Always inspect `yarn.lock` directly as well.
- A plain `yarn install` can prune other-platform optional entries (e.g. `@esbuild/*`)
  from `yarn.lock`, which can break CI on other OSes. Review `git diff --stat`; if the
  diff is far larger than expected, restore the file and hand-apply only the entries
  related to the package, then confirm `yarn install --frozen-lockfile` passes.

## 4. Verify

```bash
grep -n -A2 '^"\?<package>@' yarn.lock
yarn audit
```

```bash
npm ls <package>                # every path should show the patched version
yarn lint                       # compare against baseline (git stash; yarn lint; git stash pop)
yarn build                      # if applicable
```

- If an override crosses a major version, check that the consuming tools still
  run (lint, dev server, tests). Compare failures with a baseline run so
  pre-existing issues aren't blamed on the change.
- Confirm only `package.json` and `yarn.lock` changed.

## 5. Ship

Commit on a branch (e.g. `task/security-updates-YYYY-MM-DD`) and open a PR.
Dependabot closes alerts automatically after merge, when it re-scans the
default branch. Re-run step 1 afterwards to confirm the list is empty.

## Worked example (this repo, 2026-11)

- One open advisory: `minimatch` "potential denial of service via globparts
  amplification", vulnerable `< 11.0.1`. It affected `yarn.lock`.
- `minimatch@3.1.5` was transitive, via `eslint` and `nodemon`.
- Added `"minimatch": "^11.0.1"` to `overrides` and `"**/minimatch": "^11.0.1"`
  to `resolutions`, then regenerated `yarn.lock`. It resolved to 11.0.4.
- Verified that eslint (frontend and backend) and nodemon still run. The 4
  backend lint errors existed before the change.
