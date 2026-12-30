# NerdHub Frontend

[Member guide](https://github.com/TheNerdsHub/NerdHub-Docker/wiki/Member-guide) · [Full feature wiki](https://github.com/TheNerdsHub/NerdHub-Docker/wiki) · [Development notes for agents](AGENTS.md)

NerdHub’s SvelteKit app serves the community game library, Game Night planner,
wishlists and price alerts, quote archive, profiles, brackets and admin tools.
ASP.NET provides sessions and permissions. Browser preferences stay local.
Profiles, watch targets, bracket picks and update history live on the server.

## Local Development

Use Node 26 and start NerdHub-Backend on port 5172.

```sh
npm ci
npm run dev
```

Open `http://localhost:5173`. Vite proxies the API and `/signin-oidc` callback
to the backend. Set `NERDHUB_API_ORIGIN` when the backend uses a different origin.
Without OIDC, the API allows everyone to use Quotes and Admin. Profile and sign-in controls appear only with OIDC. For local sign-in, allow the frontend origin's `/signin-oidc` callback in your
OIDC provider. The production image serves the frontend and API from one origin.

## Finding the main workflows

After sign-in, **Home → Community Links → Member Guide** opens the illustrated walkthroughs in a new tab.

- **Quote of the Day** on Home changes at midnight UTC. An open tab refreshes at the boundary or when a hidden tab becomes visible again. The website and each Discord server have separate rotations.
- **Games** opens the catalog sorted by owner count descending and hides unpriced Steam entries by default. Saved preferences and explicit URL settings, including `hideNoPrice=false`, take precedence. Clear Filters brings back all titles. Search accepts titles, administrator-defined aliases and Steam app IDs. Visitors can see owner counts and filter for **2+ Owners**. With OIDC enabled, sign in to see people, activity or personal achievement progress. Use **Availability** to filter by supported platforms, sellers or, with owner access, where someone has a copy. Cards combine known platforms and stores. Open **Merged Entries** to compare versions. **Storefronts** below the title shows products for the selected edition. Jump to **Achievements** when a list is available. The return link goes back to the originating list in one step.
  - Cards show the connection for free play. All built-in modes are checked before a mod is marked as required. Check the selected edition’s **Party Play** details before installing.
- **Games → Add Game** is available to every signed-in member. Choose a Steam or IGDB result, or enter a manual title and platform. Check **Did you mean?** before submitting. Open suggestions in another tab to compare. The member form creates new records and blocks duplicate provider IDs and identical title and platform pairs. **Add me as an owner** starts checked and shows the name that members will see. Clear it to leave the owner list empty.
- **Games → Schedule Game Night** defaults to confirmed matches followed by unverified shared games. Unverified crossplay is a separate opt-in. A mod restriction uses confirmed games only. The planner omits OS restrictions. Returning from details restores the private draft and rechecks availability. Save or replace the group shortlist to share up to five games. Preview it with `/shortlist` before choosing channel visibility.
- **Wishlists → Deals & Overlap** uses the catalog’s current price and shows the oldest contributing wishlist sync time separately. **Two or More People** counts linked alternate accounts once. **By Account** still shows each list. **Price Alerts** lets members edit an existing target even at the 50-target limit.
  - Choose **Enable Price Alerts** and **Save Preferences** to receive new matches under **My Price Alerts**. This private list holds your latest 100 matches. NerdHub checks on save and every ten minutes. It uses compatible offers observed within 48 hours and respects quiet hours.
  - For an optional private digest from the bot, check your Discord link in **My Profile**, then check **Send Discord DMs** and save. The account suffix helps confirm the recipient. Existing matches stay on the website. Uncheck and save to stop DMs. Disconnecting or revoking the link also stops them. The web list and targets stay in place.
- **Admin → Platforms & Stores → Match Steam Games to IGDB** checks the Steam App IDs of unlinked editions. Inspect the report, open `/admin?section=games&tool=matches&queue=steam-igdb` or follow a result to `/games/{gameId}?review=igdb` for the precise edition. Existing associations can be corrected under **Provider Match**. [Matching and review guide](https://github.com/TheNerdsHub/NerdHub-Docker/wiki/Steam-and-IGDB)
- **Edit Game** lets admins choose an edition, correct metadata, restore individual provider defaults, set artwork and preview provider changes. [Editor guide](https://github.com/TheNerdsHub/NerdHub-Backend/blob/main/docs/game-editor.md). With a server key configured, use **Artwork → Find Artwork on SteamGridDB** to preview credited headers and portraits before saving. Manage labels, aliases and available systems under **Admin → Platforms & Stores**.
- **Admin → Games → Merge Suggestions** includes likely mods alongside duplicate titles. Choose **Mods Only** to review them. **Configure Party Play** edits the base game. **Review Merge** combines the entries after confirmation. **Keep Separate** remembers an exception.
- **Games → Brackets** opens shared events. Members predict winners under **My Picks**. If earlier picks need verification, the board explains how to resume. The master and standings remain visible. See [upgrade checks](https://github.com/TheNerdsHub/NerdHub-Docker/wiki/Operations-and-recovery).
- **My Profile** shows your display name first, with your sign-in username beside it when the two differ. **Edit Profile** lets you change your display name and add optional handles, including Riot IDs (`Name#Tag`) and Ubisoft Connect usernames. Steam, GOG, Xbox and Discord also offer a profile URL. Existing links on other platforms remain editable until you clear and save them. Preview and share individual platforms with everyone signed in to this installation. **Find Members** lists opted-in profiles.
- **Linked Accounts** lets you request a Steam or Discord link. An administrator can also [link your Steam and Discord accounts](https://github.com/TheNerdsHub/NerdHub-Docker/wiki/Link-Steam-or-Discord) for you. Disconnecting preserves library ownership and Discord attribution. Personal profiles and **Wishlists → Price Alerts** require an individual session.
- **Admin → Accounts → Link Profiles** pairs existing accounts with people who have signed in or with members of an Authentik group before they visit. Use **Link as Alt** to group Steam accounts, even without Discord. Selecting a primary or alt shows the full group. Review suggestions, choose Steam or Discord or both, then save one or more pairs. The same administrator can link themselves and approve optional requests under **Review Profile Links**. See the [administrator guide](https://github.com/TheNerdsHub/NerdHub-Docker/wiki/Link-member-accounts).
- **Quotes** lets members search, filter and link to individual quotes. **Logged By** shows the nickname or username linked to the original Discord ID when available. Signed-in members can open **Archived Quotes** after confirming the warning about former members. Only administrators can edit quotes. With sign-in disabled, every browser has admin access.
  - Choose **Person**, **Submitter** or **Channel** under **Group By**. Copy the URL to share the current view, grouping, filters and sort. **Number of Quotes** always groups by person.
  - Select a heading to toggle its group in any view. **Collapse All** and **Expand All** apply to every matching group. Reopen individual groups as needed. A new search or filter starts expanded.
  - To archive entries logged by a particular person, filter **All Submitters**, open **Edit Quotes** and choose **Select All Visible**. This replaces the selection with every quote in an expanded group, including quotes farther down the screen. A conversation counts once if any group containing it is expanded. With every group collapsed, the button is disabled. Uncheck any exceptions, then choose **Archive Selected** and confirm the count.
  - To select a speaker's quotes across the current library, use **Select by Person...** or **Select All By** on their group. These actions add quotes even when they're outside the current filters.
  - Administrators can open **Archived Quotes** and use **Edit Quotes** to restore entries. Archived entries stay out of the active library, Discord search, random quotes and Quote of the Day. Delete is a separate, permanent action.
  - Use **Merge Speakers** to choose an alias and the name to keep. The rule covers active, archived and future quotes across all channels. Use **Undo** under previous merges to separate them again. The original records stay intact.
  - Open **Edit Quotes → Manage Speaker Groups → Create Group** to organize speakers under a shared heading such as **Miscellaneous** or **Professors**. Name the group, search for speakers and check each one, then choose **Save Group**. **Group By → Person** shows their conversations together and keeps their names on each card. A conversation appears once per group. **All Quotees** lets you filter by groups and individuals together.
  - Each person can belong to one group across active, archived and future quotes. Use **Edit** to rename a group or change its members. Remove someone before adding them to another group. Deleting a group restores individual headings. If you previously used a merge as a group, undo that merge first to recover the individual names.
  - To replace a speaker only in a particular run, select those quotes under **Edit Quotes** and choose **Reassign Selected**. Select the stored name, enter the replacement and preview the changes. Replacing `Me` with `Bailey` keeps `Charlie` on shared quotes. Only exact, case-sensitive speaker names match. Optionally update matching dialogue labels. The preview shows skipped quotes, repeated names and ambiguous lines. Confirm within ten minutes.
  - To fix one active or archived quote, open **Edit Quotes → Reassign Speakers** on that quote. Replace, add or remove speakers and check the preview. Removing the last speaker displays Unknown and preserves all dialogue. Exact dialogue labels can follow replacements. Ambiguous lines stay unchanged for review. Confirming saves that quote’s speakers and any label changes together, leaving the submitter and other quotes intact.
- **Review Steam Lookup Failures** lets admins select explicitly rejected Steam IDs after a library, metadata or price update. Transient failures remain available for retry. Older results without the separate list require a fresh run.
- **Profile → Admin** opens Manage Games first. When OIDC is disabled, Admin is a direct link. **About** displays the app and Discord bot versions under `/admin?section=about`. Deep links include `/admin?section=games&tool=party` for reports, `/admin?section=games&tool=history` for undo, `/admin?section=imports&tool=changes` for library reconciliation and `/admin?section=maintenance&tool=runs` for job recovery. Review tools fetch their own data when opened.

- **Edit Party Play** on game details and **Admin → Games → Party Play → Reviewed Games** edit the same per-edition settings. Leave **Compatible Stores** empty for same-store matches. Enter two or more distinct stores to confirm crossplay, then select any compatible merged editions. **Add Free Version** supports optional ads and an ad-free price per store and mode. Keep mobile-only versions unchecked under **Supported Desktop Systems**.

## UI conventions

Use `src/lib/ui/ConfirmDialog.svelte` for yes/no confirmations. Await `ask(question, details)` before changing data. Optional details appear in a separate paragraph. **No** receives initial focus and **Escape** cancels.

With sign-in enabled, open **My Profile → User Preferences** to change the theme. **Use System** follows the device’s color scheme. Uncheck it to keep the current theme or toggle the switch to choose the other one. **Show Theme Switch in Navigation** adds the same switch to the navigation bar for your account in this browser. With sign-in disabled, the switch stays in navigation with a **Use System** link after a manual choice.

Sign-in returns to the requested local page. Sign out from **My Profile** to clear private filters and drafts and return home. Quote search, names, channels and dates belong to the current tab and login. Collapsed group labels stay in memory. Sort and appearance preferences can survive sign-out. Explicitly shared URLs can include member names and search terms, including in browser history.

`src/routes/catalog.css` defines shared text sizes for both themes. Use `--text-small` for secondary labels, `--text-body` for content and controls, `--text-subtitle` and `--text-section` for headings and `--text-title` for the page title. The default body is 1rem. Keep form controls readable and let user-supplied names wrap.

Games load 48 cards at a time. Scroll near the end of the grid or use **Load More** to fetch the next batch. Back restores the loaded batches and position.

Quotes fetch the complete matching library in one request, even if the groups are collapsed. **Grid**, **Table** and **Kanban** share that result. A conversation can appear under several speakers while the library count includes it once. Back restores collapsed groups, the opened quote and column scrolling. Old page links jump to the corresponding position. The tab keeps one library in memory and rechecks it on return or focus. Signing out clears it.

At viewport widths of 1920 CSS pixels and above, the header and content on every page have 64px side margins and no maximum width. Below 1920px, Games and Quotes have 1rem side margins and other pages retain their narrower reading widths.

The Games and Quotes grids and placeholders use one column below 600 CSS pixels, two from 600, four from 1024 and six from 1440. Portrait layouts from 1024 through 1100 keep two columns. The sidebar can collapse without changing the grid count. Other card grids are independent.

Use title case for headings, filter choices and actions. Keep entered names and quote content as written. `titleLabel` formats descriptive metadata for display while preserving the exact value sent to filters.

Use `src/lib/api.ts` for HTTP transport. Pass the route’s SvelteKit fetch function through catalog loads and keep caching in `src/lib/catalog.ts`. Publish catalog mutations with `catalogChanged()` so other tabs can invalidate grouped detail, facet and count data. Fetch a fresh revision after a conflict before retrying an edit.

## Verification and Release

The standalone `ghcr.io/thenerdshub/nerdhub-frontend` package is deprecated. Use
`ghcr.io/thenerdshub/nerdhub-app` for production through the
[NerdHub-Docker setup](https://github.com/TheNerdsHub/NerdHub-Docker#fresh-production-install).

```sh
npm run check
npm test
npm run build
```

The static build prerenders home and the catalog shell. About is now part of the admin dashboard. The unified ASP.NET
image serves these pages, the dynamic route fallback, and the hashed assets. Run
`./tests/e2e/run.sh` and `./tests/mobile-benchmark/run.sh` from NerdHub-Docker
for integration and mobile checks.
