# Next

Updated: 2026-12-19

## Where it stands

This is a classroom adaptation of Chuanqi Sun's Spaceship IDE (chuanqisun/spaceship), a tool for steering LLM text in real time. This copy adds sign-in with emailed codes (WorkOS), an owner panel with a roster and a shared spending allowance, live generation through the server, and a decision-model lab; it answers at https://spaceship.aroughidea.com/. Pull request #3 (branch `canned-demo`) commits the start page and `/flight/` move from 2026-11-20 and replaces the lorem ipsum simulator with a recorded demo: three stories with highlights, steered continuations and scores, recorded once from the live models ($0.23) and played back, opening two sentences in. Its preview is https://spaceship-qvbbso9zg-aroughidea.vercel.app/flight/?live=false. TJ decided on 2026-12-18 that the app needs no health route.

## Next step

TJ tries the preview, then merges pull request #3 and publishes from an up-to-date `master` with `vercel --prod --scope aroughidea` (the site is still uploaded from a local copy; see SETUP.md). Check https://spaceship.aroughidea.com/flight/ afterwards: signed out, it should open on a recorded story, not lorem ipsum.

## After that

- Sign-in: keep WorkOS, restyle the dialog to match the pages (it uses grey browser-default buttons and stacked fields), and keep it out of a visitor's way now that the demo needs none.
- If steering later in a story matters, record more forks: `node scripts/record-demo.mjs --forks 10` (cost grows about linearly).
- Connect the Vercel site to this repository so a merge to `master` publishes it.
- Bring in the original project's newer commits (six since the fork, all README and community links).

## Blocked or waiting

- Pull request #3 waits on TJ's review and merge.

## Open questions

- Sign-in: keep WorkOS and restyle the dialog, rather than remove sign-in?
- What else is missing? TJ said "there are things that are missing" (2026-12-18), not yet named.
- Which class or workshop, if any, is the pilot for?
