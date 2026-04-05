# Web App

Next.js frontend for the QuickBooks assistant experience.

## What it does

- accepts a user question in a chat UI
- asks an LLM to convert that question into one QuickBooks tool call
- sends the tool request to a deployable HTTP backend
- shows a concise natural-language answer with optional debug details

## Environment

Create `.env.local` from `.env.example` and set:

- `OPENAI_API_KEY`
- `OPENAI_MODEL`
- `QBO_API_BASE_URL`
- `QBO_API_KEY` if the backend is protected

## Local development

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Deployment

- Deploy this app to Vercel, Netlify, or any Node-compatible host.
- Point `QBO_API_BASE_URL` at the deployed API bridge.
- Keep all secrets in the hosting provider environment settings, not in the repo.
