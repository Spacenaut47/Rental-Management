---
name: release-cut
description: >-
  Use this skill when a pull request has merged to main and the user asks to
  switch back to main, clean up stale branches or worktrees, and cut and push a
  SemVer release tag (patch, minor, or major).
---

# Post-Merge Cleanup & SemVer Release Cut

Safely returns the workspace to `main`, removes stale branches/worktrees, and
publishes an annotated `vMAJOR.MINOR.PATCH` release tag per
`.github/VERSIONING.md` and `.github/workflows/release.yml`.

## Steps

1. **Ensure a clean working tree and fast-forward `main`:**

   ```powershell
   git status --short
   git switch main
   git fetch origin --prune --tags
   git pull --ff-only origin main
   ```

   If Windows file locks interrupt `git pull --ff-only` mid-checkout, confirm
   `git diff` has no real local edits and run `git reset --hard origin/main`.

2. **Clean stale local branches and check for stray worktrees:**

   ```powershell
   git branch -vv
   git worktree list
   ```

   Delete merged/pruned feature branches (`git branch -d <branch>`, or `-D` if
   squash-merged on GitHub) and remove any stray worktrees (`git worktree remove <path>`).

3. **Determine the next SemVer tag:**

   ```powershell
   git tag --sort=-v:refname | Select-Object -First 5
   ```

   - **Patch** (`vX.Y.(Z+1)`): bug fixes, perf/security/docs/CI improvements.
   - **Minor** (`vX.(Y+1).0`): backward-compatible features or capabilities.
   - **Major** (`v(X+1).0.0`): breaking API, data, or auth changes.
   - Verify `.github/SECURITY.md` supported version matches the release line
     (update via a PR before tagging if needed).

4. **Create and push the annotated tag:**

   ```powershell
   git tag -a vX.Y.Z -m "vX.Y.Z"
   git push origin vX.Y.Z
   ```

   - Always use an **annotated** tag (`-a`) on a commit on `main`.
   - Never move or reuse an already-published tag.

5. **Verify CI & Release workflows triggered:**

   ```powershell
   gh run list --workflow ci.yml --branch main --limit 2
   gh run list --workflow release.yml --limit 2
   ```

   `release.yml` automatically waits for `main` CI (`sha-<commit>` images +
   `frontend-dist` + `release-metadata`), then promotes GHCR digests to
   `vX.Y.Z`/`latest`, deploys Netlify + Railway, and creates the GitHub Release.
