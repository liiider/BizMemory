# BizMemory

By [liiider](https://github.com/liiider) · [Source repository](https://github.com/liiider/BizMemory) · [MIT](LICENSE)

## Image analysis

Run `npm ci` and `npm run dev` with Node.js 22.12 or newer. Use `npm test` for offline tests.
The web client calls `/api/analyze` with the signed-in user's Supabase session and the uploaded image path.
The server verifies the session and image path before calling the workflow.

- Image analysis is disabled by default. Only enable it for a workflow and service you control and are authorized to use.
- For local use, copy [.env.example](.env.example) to `.env.local` and explicitly set `DIFY_BASE_URL` (an HTTPS Dify API base, e.g. `https://dify.example.test/v1`) and a newly issued app key as `DIFY_WORKFLOW_API_KEY`.
- On Vercel, configure those two server-only variables and redeploy. Keep the app key secret and never prefix either variable with `VITE_`. The legacy `DIFY_API_KEY` and browser-side configuration are intentionally ignored. Do not reuse a key from a different or former service.
- Without both valid server settings, image analysis returns HTTP 503 before making upstream calls. Login uses the public Supabase project defaults unless both public overrides are configured.
- The API allows six analyses per user per minute per server instance. Use a shared gateway limit for a global quota.

## React + Vite

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Babel](https://babeljs.io/) (or [oxc](https://oxc.rs) when used in [rolldown-vite](https://vite.dev/guide/rolldown)) for Fast Refresh
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/) for Fast Refresh

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the ESLint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and [`typescript-eslint`](https://typescript-eslint.io) in your project.

## License

The [MIT License](LICENSE) covers BizMemory’s original code. Standalone documents, branding, artwork and contact data are outside this grant. Dependencies, the Vite starter template and bundled tools retain their own terms. See [third-party notices](THIRD_PARTY_NOTICES.md).
