# Next

Updated: 2026-12-18

## Where it stands

This is a classroom adaptation of Chuanqi Sun's Spaceship IDE (chuanqisun/spaceship), a tool for steering LLM text in real time. This copy adds sign-in with emailed codes, an owner panel with a roster and a shared spending allowance, live generation through the server, and a decision-model lab; the pilot answers at https://spaceship.aroughidea.com/. The last session (2026-12-18) added a health route, `/api/health` (`select 1`, 200 or 503 with no detail), and a GitHub Actions check that asks it every two hours, in pull request #2 (branch `health-route`), which waits on merge.

## Next step

Merge pull request #2 (`health-route`), then publish a build that includes `/api/health` (the site is still uploaded from a local copy; see SETUP.md). Run the heartbeat once by hand (GitHub → Actions → heartbeat → Run workflow) and confirm the README badge turns green. Until a build with the route is live, the check fails with a 404.

## After that

- Connect the Vercel site to this repository so a merge to `master` publishes it; today it is uploaded from a local copy (see SETUP.md).
- Bring in the original project's newer commits (six since the fork, all README and community links).
- Pick from the future work listed under "Pilot scope" in SETUP.md: per-person allowances, facilitator roles, workshop scheduling, data retention.

## Blocked or waiting

- The heartbeat waits on the merge and a publish (above).

## Open questions

- Which class or workshop is the pilot for, and when does it run?
- The local checkout holds uncommitted work from 2026-11-20 that no commit records: a new flight deck page (`flight/`), onboarding styles (`src/onboarding/`), an introduction page cut by about 1,000 lines, and edits to the README, SETUP.md and tests. The live site may already show it, since it is uploaded from that copy. Commit it on a branch, or keep it local?
