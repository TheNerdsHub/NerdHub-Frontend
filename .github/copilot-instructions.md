NerdHub's frontend uses SvelteKit and TypeScript. Its routes live in `src/routes`.

- NerdHub-Backend supplies the API, OIDC sign-in, and permission checks.
- Use `npm run dev` with the backend on port 5172. The frontend defaults to port 5173.
- Run `npm run check`, `npm test`, and `npm run build` before release.
- The unified Docker image ships the static build with the ASP.NET app.
