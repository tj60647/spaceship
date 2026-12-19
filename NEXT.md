# Next

Updated: 2026-12-18

## Where it stands

This is a classroom adaptation of Chuanqi Sun's Spaceship IDE (chuanqisun/spaceship), a tool for steering LLM text in real time. This copy adds sign-in with emailed codes (WorkOS), an owner panel with a roster and a shared spending allowance, live generation through the server, and a decision-model lab; it answers at https://spaceship.aroughidea.com/. The live site runs uncommitted work from 2026-11-20 (a "start here" page, a flight deck page), uploaded from the local copy. On 2026-12-18 TJ decided it needs no health route (pull request #2, closed): it is used rarely, by TJ alone.

## Next step

Waiting on TJ's yes (see Open questions). Proposed: commit the 2026-11-20 work on a branch, then make the default experience a canned demo: real story text and real decision scores recorded once from the models and played back in the flight deck, in place of the lorem ipsum simulator, with the story already under way when the page opens.

## After that

- Sign-in: keep WorkOS, restyle the dialog to match the pages, and keep it out of a visitor's way once the canned demo needs none.
- Connect the Vercel site to this repository so a merge to `master` publishes it; today it is uploaded from a local copy (see SETUP.md).
- Bring in the original project's newer commits (six since the fork, all README and community links).

## Blocked or waiting

- The next step waits on TJ's answers below.

## Open questions

- Replace the lorem ipsum simulator with a canned demo of recorded real runs?
- Commit the uncommitted 2026-11-20 work (start page, flight deck, onboarding styles) on a branch first?
- Sign-in: keep WorkOS and restyle the dialog, rather than remove sign-in?
- What else is missing? TJ said "there are things that are missing" (2026-12-18), not yet named.
- Which class or workshop, if any, is the pilot for?
