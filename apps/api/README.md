# API Bridge

Deployable QuickBooks Online MCP-backed HTTP bridge.

## What it does

- exposes QuickBooks tools over plain HTTP
- calls the MCP backend behind the scenes
- supports optional bearer-token protection through `QBO_HTTP_API_KEY`

## Endpoints

- `GET /health`
- `GET /tools`
- `POST /tools/call`

## Required environment

- `QBO_CLIENT_ID`
- `QBO_CLIENT_SECRET`
- `QBO_REALM_ID`
- `QBO_REFRESH_TOKEN`

## Optional environment

- `QBO_ACCESS_TOKEN`
- `QBO_REDIRECT_URI`
- `QBO_SCOPES`
- `QBO_BASE_URL`
- `QBO_TOKEN_URL`
- `QBO_MINOR_VERSION`
- `QBO_HTTP_HOST`
- `QBO_HTTP_PORT`
- `QBO_HTTP_API_KEY`
- `QBO_TOKEN_STORE_PATH`

## Local run

```bash
npm install
npm run start:http
```

## Deployment notes

- Put all credentials in host environment variables.
- Do not commit `.env` or token-store files.
- If you deploy publicly, set `QBO_HTTP_API_KEY` and require the frontend to send it.
