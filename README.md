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

## Shared meets with Supabase

The existing local tools are available from the main site. **Shared meets** opens the React client. Its TypeScript entry point is `cloud.ts`, and GitHub Pages serves the corresponding `cloud.mjs`.

1. Create a Supabase project on the Free plan. Open SQL Editor and run `supabase.sql` once on the new project. It creates tables, row-level security policies, scoring functions and Realtime publication entries in one transaction.
2. In Auth URL Configuration allow the GitHub Pages site as the Site URL and the shared meet route as a redirect. Use `https://kylealibz.github.io/rep-report/cloud.html` and allow its meet-link variants as needed.
3. Set the project URL and the `sb_publishable_` key in `cloud-config.mjs` and publish that commit to GitHub Pages. The connection form also accepts these values per browser for development. Do not enter an admin, service-role or database credential there.
4. For development with the default email service, the account owner can create and confirm specific test accounts from Supabase Auth. Use custom SMTP for wider email signup and keep confirmation enabled. [Supabase email restrictions](https://supabase.com/docs/guides/auth/auth-smtp)
5. Prepare the athlete roster locally. Sign in, import the active roster into a new shared meet, and assign an attempt desk operator plus three referee accounts. The import seeds opening weights and starts shared scoring from attempt one.
6. Open the same shared meet on each staff device. The desk opens an attempt and starts the clock. Each referee casts a vote independently. The third vote resolves the attempt and advances the queue in one database transaction. Publish the scoreboard explicitly before sharing its public link.

The scoreboard exposes the meet’s competitive data when published, including data needed to break ties. Votes are private until the final three lights are recorded. For a shared meet, publish the scoreboard and open the lower-third or vertical link under **Meet director → OBS browser sources**. Paste the full link into OBS as a Browser Source and place it above your camera. Both links read the meet’s shared score, work signed out, and render a transparent background. Links from the original Broadcast tab use browser-local scoring. Rehearse with your actual staff devices and OBS scene before using this feature at a live meet.

### Meet Tools

Meet Tools adds online registrations, self-service rack heights, virtual attempt video links, combined platform standings, and saved cloud backups. Apply `supabase-premium.sql` after the base migration. Configure these options on a shared meet as its director.

- Publish the shared meet and open registration to get a lifter link. Confirmed accounts can register and save rack heights. Directors approve entries before scoring begins.
- For multiple platforms, create a meet with a separate roster for each platform. In each secondary meet, select the same main platform under Meet Tools. Publish the main and each secondary platform to show them together on the combined standings link. Assign each athlete to one platform.
- Virtual attempts use externally hosted HTTPS videos. Accepted lifters submit a link for an upcoming attempt. Referees review the link in their scoring view and vote through the regular desk workflow. The app does not upload or host video.
- Cloud backups capture meet, scores, entries, and video links in dated snapshots. Directors can download JSON copies. Backup restoration is not available in the current UI.

Rebuild the browser entry with Node 24:

```sh
node --input-type=module -e "import {stripTypeScriptTypes} from 'node:module'; import {readFileSync,writeFileSync} from 'node:fs'; writeFileSync('cloud.mjs',stripTypeScriptTypes(readFileSync('cloud.ts','utf8')))"
```
