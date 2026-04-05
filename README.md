# QuickBooks Senior Accountant Demo

Public-safe monorepo for a QuickBooks assistant demo.

## Structure

- `apps/web`: Next.js frontend
- `apps/api`: MCP-backed QuickBooks HTTP bridge

## Public safety changes

- removed local `.env` files from the repo copy
- excluded token stores and browser profile data
- removed personal email from preview/demo text
- replaced local absolute path assumptions with environment-based configuration
- added optional backend bearer auth for public deployment

## Recommended deployment

1. Deploy `apps/api` to a Node host such as Render or Railway.
2. Set QuickBooks credentials only in that host's environment variables.
3. Set `QBO_HTTP_API_KEY` on the backend.
4. Deploy `apps/web` to Vercel or another Node-compatible frontend host.
5. Set `QBO_API_BASE_URL` and `QBO_API_KEY` in the frontend environment.

## Local development

Frontend:

```bash
cd apps/web
npm install
npm run dev
```

Backend:

```bash
cd apps/api
npm install
npm run start:http
```
