# NerdHub Frontend

This SvelteKit app provides the game catalog and detailed library records, the home
dashboard, quotes, profiles, and the admin console. Browser sessions and permissions
come from the ASP.NET API. Catalog and quote preferences and admin job IDs stay in
browser storage across upgrades.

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

## Verification and Release

The standalone `ghcr.io/thenerdshub/nerdhub-frontend` package is deprecated. Use
`ghcr.io/thenerdshub/nerdhub-app` for production through the
[NerdHub-Docker setup](https://github.com/TheNerdsHub/NerdHub-Docker#fresh-production-install).

```sh
npm run check
npm test
npm run build
```

The static build prerenders home, the catalog shell, and About. The unified ASP.NET
image serves these pages, the dynamic route fallback, and the hashed assets. Run
`./tests/e2e/run.sh` and `./tests/mobile-benchmark/run.sh` from NerdHub-Docker
for integration and mobile checks.
