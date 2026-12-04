# REP Report

REP Report is a development preview for powerlifting meet scoring and broadcast graphics. Use **Your Meets** to open the sample meet or create your own. Use **Roster** to edit the meet details and enter athletes, weigh-ins, flights, lots and opening weights.

Serve the repository root with a static HTTP server. GitHub Pages can serve the same files from the root of the default branch. There is no build step.

## Views

- **Meets** lists browser-local meets, with search, scheduled and completed views, and reversible archiving. The Explore menu also opens the feature list, FAQ, director and lifter guides, changelog, contact and theme.

- **Meet desk** runs each selected flight in squat, bench and deadlift order. Each discipline has three rounds. Enter the bar weight and three referee lights to record a decision. Two white lights make a successful attempt.
- **Live board** shows the current lifter, filtered standings and attempt history. A competition total appears once an athlete has a successful attempt in all three disciplines.
- **Broadcast** previews a traditional lower third and a vertical standings tower. Each has a transparent browser-source URL. The tower supports a division filter, rank movement and a placings-only display.
- **Broadcast → Branding** sets the theme, accent and lift-result colors. A PNG or JPG association logo appears in the app header and both overlay layouts. Branding is saved in the browser profile.

## Architecture and next phases

`engine.mjs` contains the shared queue, decision logic and scoring. The front end persists one meet state in browser storage and updates other tabs on the same origin and browser profile. A separate browser, device or OBS profile has its own storage. Use the broadcast URLs to preview layouts during development.

The planned hosted model separates meets, sessions, platforms, flights, divisions, athlete entries, weigh-ins, attempts and referee votes. A platform state row identifies the current attempt and timer deadline. A scoring transaction records the attempt outcome and advances the platform. Public standings and browser sources can subscribe to a read-only projection of that state. Meet memberships can authorize the director, announcer, referee and stream operator roles.

The next phase is shared realtime state and role-based access, followed by federation-specific rule validation, nominations, records, GL points and exports. During this preview, later-round weights without a prior entry are queued after declared weights and are entered at the desk. Treat the preview as a scoring rehearsal.
