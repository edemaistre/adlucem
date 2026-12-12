# Decisions taken on the owner's behalf

One line each, newest at the bottom. Format: date, decision, reason.

- 2026-12-12 Section 9 defaults adopted as written in the overnight order: codename Gnomon, permissive licences, no cloud, beginner persona, EN+FR, TypeScript kernel, no paid services, thresholds as written. Reason: order section 2.1.
- 2026-12-12 Repository root is the project folder `~/Developer/perso/2026-12-12 Logiciel Cadran Solaire/`, local git, branch `main`, no remote. Reason: order section 2.2 and the owner's folder rules.
- 2026-12-12 Existing project `README.md` and `CLAUDE.md` kept and extended, not replaced. Reason: owner's rule on versioning before overwrite.
- 2026-12-12 TypeScript pinned to 6.0.3, not 7.0.2. Reason: typescript-eslint 8.75 supports up to 6.0.x. See ADR-0002.
- 2026-12-12 Internal packages consumed as TS source (no per-package build). Reason: fastest loop, fewer moving parts overnight.
- 2026-12-12 Hour-line sign: Dial plane axes u = East, v = Up-slope (conventions.md section 5); horizontal dial preset uses A_n = 180 deg north, 0 deg south so XII is at the top pointing to the visible pole.
- 2026-12-12 Browser engines for e2e: every engine that installs without administrator rights (Playwright downloads into the user cache); the report states which ones ran.
- 2026-12-12 XLSX export dropped for this run (CSV only). Reason: order lists CSV; XLSX is optional and costs a dependency.
