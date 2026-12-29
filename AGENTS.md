# NerdHub Frontend

SvelteKit 3, Svelte 5 and TypeScript build a static site served by the ASP.NET app. See the [README](README.md) for workflows and the [member guide](https://github.com/TheNerdsHub/NerdHub-Docker/wiki/Member-guide) for the labels members use.

## Develop and test

- Use Node 26 and `npm ci`. Start the API on port 5172 and run `npm run dev` here. Vite serves `http://localhost:5173` and proxies `/api` and `/signin-oidc`. Override the API destination with `NERDHUB_API_ORIGIN`.
- Run `npm run check`, `npm test` and `npm run build`. Test files in `tests/` use Node's test runner. The sibling `NerdHub-Docker` checkout runs the integrated Playwright and response contract tests.
- For navigation changes, exercise direct links, Back, a narrow viewport and keyboard focus. For account changes, test visitors, members, administrators, sign-out and a site with sign-in disabled.

## Code conventions

- Put routes in `src/routes/`, reusable components in `src/lib/ui/` and shared data formatting and API clients in `src/lib/`. Use the existing Svelte runes and typed services. Keep browser-only work out of prerendering.
- Use `src/lib/session.svelte.ts` for capabilities and session cleanup. Some features work in open mode while private profiles and alerts require an identified member. The API enforces permissions.
- Preserve deep links, explicit search settings and scroll restoration. Clear member-specific state when someone signs out or changes accounts.
- Keep the placeholder `public/config.js` for local development. The API provides runtime configuration in the unified app. Edit source assets instead of generated `.svelte-kit/` or `build/` files.
