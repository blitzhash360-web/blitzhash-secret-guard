# AGENTS.md — BlitzHash Secret Guard

Instructions for AI coding agents (Cursor, Claude Code, Codex, Copilot, Windsurf, Gemini, Qoder and others).

**Which case are you in?**

- **You were given this repo's link and asked to check / protect a project** → follow [Set up Secret Guard in a project](#set-up-secret-guard-in-a-project), every step, in order.
- **You are working on this repo's own code** → skip to [Working on this repo](#working-on-this-repo).

---

## Set up Secret Guard in a project

**Do not stop after one scan.** The job is done when the full git history has been scanned and explained, every leaked key has a rotation plan the user has seen, new leaks are blocked (pre-commit hook + CI workflow), and the agent skill is installed. Finish every step and the [Definition of done](#definition-of-done).

What it is: a Node CLI built on [Gitleaks](https://github.com/gitleaks/gitleaks) (~220 rules plus Supabase-specific ones) that scans the **whole git history** (all branches, deleted files too), groups each unique key, says whether it is still in current code or only in history, and gives per-provider rotation steps. Secret values are never printed (first 4 characters and length only). Node.js 18+ and git. It downloads the official Gitleaks binary on first run (checksum-verified, cached in `~/.cache/blitzhash-secret-guard`) unless `gitleaks` is on `PATH` or `GITLEAKS_BIN` is set.

### Step 0 — Ground rules (no regressions)

1. Run `git status`. Work on a clean tree or a new branch (`git checkout -b add-secret-guard`).
2. Files this setup adds to the repo: skill files (Step 5), `.github/workflows/secret-guard.yml` (Step 4), one `.gitignore` line. The hook lives in `.git/hooks/` (not committed). App code is not touched, except moving a hard-coded key to an env var with the user's OK (Step 3).
3. **Never print, paste, log or commit a secret value.** Refer to keys by type, file and commit.
4. **Never rewrite git history or force-push** without a separate, explicit "yes" from the user after they have read the cleanup plan. Rotating the key comes first; a history rewrite does not un-leak it.
5. If the project has build/lint/test scripts, run them before and after: anything that passed must still pass.

### Step 1 — Detect

```bash
git rev-parse --is-inside-work-tree        # must print true (a plain folder scan also works, without history)
git status
ls .git/hooks/pre-commit .husky .pre-commit-config.yaml lefthook.yml 2>/dev/null   # existing hook managers
ls .github/workflows 2>/dev/null
```

### Step 2 — Scan the full history and save the report

```bash
npx -y github:blitzhash360-web/blitzhash-secret-guard scan . --out SECRET-GUARD-REPORT.md
echo "exit=$?"     # 0 = no secrets, 1 = secrets found, 2 = error
grep -qxF 'SECRET-GUARD-REPORT.md' .gitignore 2>/dev/null || echo 'SECRET-GUARD-REPORT.md' >> .gitignore
```

Expected: a Markdown report on stdout (also saved), listing each key with **still in current code** or **deleted, still in history**, first commit date, files, commits and rotation steps.

### Step 3 — Act on findings (if any)

1. Tell the user, in plain English, each key type, where it is and whether it is still live in current code. **Rotation is first and is done by the user in the provider's dashboard** (steps are in the report and in [docs/key-rotation.md](docs/key-rotation.md)). You cannot rotate keys from code.
2. For keys **still in current code**: with the user's OK, move each to an environment variable (server-only; never a `NEXT_PUBLIC_`/`VITE_` variable for a secret), make sure `.env*` is in `.gitignore`, and add the variable name (not the value) to `.env.example` if the project has one. Re-run the host checks.
3. For keys only in history: show the plan, change nothing:
   ```bash
   npx -y github:blitzhash360-web/blitzhash-secret-guard cleanup-plan .
   ```
   Only if the user explicitly asks to rewrite history, follow that plan step by step (it covers backups, `git filter-repo`, rescan, force-push and collaborators).

### Step 4 — Block new leaks

Pre-commit hook (local to this clone; staged changes only):

```bash
npx -y github:blitzhash360-web/blitzhash-secret-guard install-hook .
```

If the project already uses Husky, lefthook or pre-commit, do not replace their hook (`install-hook` refuses without `--force` and keeps a `.bak`). Instead add a line to the existing pre-commit config: `npx -y github:blitzhash360-web/blitzhash-secret-guard staged .`

CI workflow (scans full history on every push and pull request):

```bash
npx -y github:blitzhash360-web/blitzhash-secret-guard init-action .
```

This writes `.github/workflows/secret-guard.yml` using `blitzhash360-web/blitzhash-secret-guard@v1` with `fetch-depth: 0`. **No regressions:** if Step 2 found secrets that are still in history (not yet cleaned), the job would fail on every push. In that case add `with: { fail: "false" }` under the `uses:` line so it reports without failing, and tell the user to remove it after the cleanup:

```yaml
      - uses: blitzhash360-web/blitzhash-secret-guard@v1
        with:
          fail: "false"   # remove once history is clean
```

### Step 5 — Add the agent skill

```bash
npx -y github:blitzhash360-web/blitzhash-secret-guard install-skill .           # dry run
npx -y github:blitzhash360-web/blitzhash-secret-guard install-skill . --yes     # writes .claude/, .cursor/, .agents/ skills
# one or some: --target claude,cursor,agents ; existing files are kept unless --force
```

### Step 6 — Verify

```bash
# Hook blocks a fake key (use a throwaway file; never a real key):
printf 'STRIPE_KEY=sk_live_%s\n' "$(head -c 24 /dev/urandom | base64 | tr -dc A-Za-z0-9 | head -c 24)" > sg-hook-test.txt
git add sg-hook-test.txt && git commit -m "hook test" ; echo "commit exit=$?"   # expect non-zero: "Secret Guard blocked this commit"
git reset -q sg-hook-test.txt && rm sg-hook-test.txt

test -f .github/workflows/secret-guard.yml && echo workflow-ok
ls .claude/skills/secret-guard/SKILL.md .agents/skills/secret-guard/SKILL.md 2>/dev/null
git check-ignore SECRET-GUARD-REPORT.md     # expect: SECRET-GUARD-REPORT.md
git diff --stat                             # workflow, skills, .gitignore (+ approved env-var moves)
```

### Step 7 — Report to the user

Number of keys found, each type and where, which are live in current code, the rotation steps they must do, what you changed (env-var moves), that the hook and CI are on (and whether CI is in report-only mode), and that history cleanup is optional and only after rotation.

### Definition of done

- [ ] Full-history scan done; `SECRET-GUARD-REPORT.md` saved and git-ignored
- [ ] Every finding explained with its rotation steps; keys in current code moved to env vars (with OK)
- [ ] Pre-commit protection active (hook, or a line in the existing hook manager) and tested with a fake key
- [ ] `.github/workflows/secret-guard.yml` added; `fail: "false"` only while known history leaks remain
- [ ] Skill installed; no history rewritten without explicit consent
- [ ] Host build/tests unchanged; user told results and next steps

### Troubleshooting

| Symptom | Fix |
|---|---|
| Gitleaks download fails (offline, proxy) | Install Gitleaks yourself and set `GITLEAKS_BIN=/path/to/gitleaks`, then add `--no-download`. |
| `install-hook needs a git repository` | Run inside the repo, or `git init` first if the user wants that. |
| `install-hook` refuses (existing hook) | Keep the existing hook; add `npx -y github:blitzhash360-web/blitzhash-secret-guard staged .` to it. |
| CI finds old leaks but local scan did not | Local clone is shallow or missing branches: `git fetch --unshallow --all` and rescan. |
| A test fixture is flagged | It still looks like a key to anyone reading the repo; replace it with a value generated at runtime. |

### Rollback

`rm .git/hooks/pre-commit` (restore `.git/hooks/pre-commit.bak` if one was kept), delete `.github/workflows/secret-guard.yml`, the skill files and the `.gitignore` line. Revert env-var moves with `git revert` if the user wants (the old key must stay rotated).

---

## Working on this repo

- Node 18+, ESM, no npm dependencies; Gitleaks binary handled by `src/gitleaks.mjs` (pinned version + SHA-256 checks). CLI `bin/secret-guard.mjs`; scan `src/scan.mjs`; report `src/report.mjs`; hook/action/cleanup `src/cleanup.mjs`; skill installer `src/skill.mjs`; extra rules `src/gitleaks-extra.toml`.
- Test: `npm test` (downloads Gitleaks once) and `npm run demo`. Tests build fake keys at runtime; never commit anything key-shaped.
- The composite action `action.yml` is used as `@v1`; keep its inputs backward compatible.
