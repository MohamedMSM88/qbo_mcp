import "./load-env.mjs";
import crypto from "node:crypto";
import http from "node:http";
import process from "node:process";
import { URL, URLSearchParams } from "node:url";
import { saveTokenStore, getTokenStorePath } from "./token-store.mjs";

const INTUIT_AUTHORIZE_URL = "https://appcenter.intuit.com/connect/oauth2";
const INTUIT_TOKEN_URL = process.env.QBO_TOKEN_URL ?? "https://oauth.platform.intuit.com/oauth2/v1/tokens/bearer";
const REDIRECT_URI = process.env.QBO_REDIRECT_URI ?? "http://127.0.0.1:4000/callback";
const SCOPES = process.env.QBO_SCOPES ?? "com.intuit.quickbooks.accounting";

function requiredEnv(name) {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

async function exchangeCodeForTokens({ code, redirectUri, clientId, clientSecret }) {
  const authHeader = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    redirect_uri: redirectUri,
  });

  const response = await fetch(INTUIT_TOKEN_URL, {
    method: "POST",
    headers: {
      Accept: "application/json",
      Authorization: `Basic ${authHeader}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body,
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(`Token exchange failed (${response.status}): ${JSON.stringify(payload)}`);
  }

  return payload;
}

async function main() {
  const clientId = requiredEnv("QBO_CLIENT_ID");
  const clientSecret = requiredEnv("QBO_CLIENT_SECRET");
  const redirectUrl = new URL(REDIRECT_URI);
  const state = crypto.randomBytes(24).toString("hex");
  const tokenStorePath = getTokenStorePath();

  const authorizeUrl = new URL(INTUIT_AUTHORIZE_URL);
  authorizeUrl.searchParams.set("client_id", clientId);
  authorizeUrl.searchParams.set("response_type", "code");
  authorizeUrl.searchParams.set("scope", SCOPES);
  authorizeUrl.searchParams.set("redirect_uri", REDIRECT_URI);
  authorizeUrl.searchParams.set("state", state);

  const server = http.createServer(async (req, res) => {
    try {
      const requestUrl = new URL(req.url ?? "/", REDIRECT_URI);
      if (requestUrl.pathname !== redirectUrl.pathname) {
        res.writeHead(404, { "Content-Type": "text/plain" });
        res.end("Not found");
        return;
      }

      const error = requestUrl.searchParams.get("error");
      if (error) {
        const description = requestUrl.searchParams.get("error_description") ?? "Unknown error";
        res.writeHead(400, { "Content-Type": "text/plain" });
        res.end(`QuickBooks authorization failed: ${error} - ${description}`);
        console.error(`Authorization failed: ${error} - ${description}`);
        server.close(() => process.exit(1));
        return;
      }

      const returnedState = requestUrl.searchParams.get("state");
      const code = requestUrl.searchParams.get("code");
      const realmId = requestUrl.searchParams.get("realmId");

      if (!code || !realmId) {
        res.writeHead(400, { "Content-Type": "text/plain" });
        res.end("Missing code or realmId in callback.");
        return;
      }

      if (returnedState !== state) {
        res.writeHead(400, { "Content-Type": "text/plain" });
        res.end("State mismatch. Refusing to exchange token.");
        console.error("State mismatch in OAuth callback.");
        server.close(() => process.exit(1));
        return;
      }

      const tokenPayload = await exchangeCodeForTokens({
        code,
        redirectUri: REDIRECT_URI,
        clientId,
        clientSecret,
      });

      const saved = {
        realmId,
        accessToken: tokenPayload.access_token ?? null,
        refreshToken: tokenPayload.refresh_token ?? null,
        clientId,
        clientSecret,
        redirectUri: REDIRECT_URI,
        scopes: SCOPES,
        accessTokenExpiresIn: tokenPayload.expires_in ?? null,
        refreshTokenExpiresIn: tokenPayload.x_refresh_token_expires_in ?? null,
        scope: tokenPayload.scope ?? null,
        tokenType: tokenPayload.token_type ?? null,
        updatedAt: new Date().toISOString(),
      };

      saveTokenStore(saved);

      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(`<!doctype html><html><body><h1>QuickBooks connected</h1><p>Tokens were saved locally. You can close this window and return to the terminal.</p></body></html>`);

      console.log("\nQuickBooks OAuth completed. Saved local credentials to:\n");
      console.log(tokenStorePath);
      console.log("\nSaved values:\n");
      console.log(`QBO_REALM_ID=\"${saved.realmId}\"`);
      console.log(`QBO_ACCESS_TOKEN=\"${saved.accessToken ?? ""}\"`);
      console.log(`QBO_REFRESH_TOKEN=\"${saved.refreshToken ?? ""}\"`);
      console.log("\nYou can now run npm run start without pasting tokens each time, as long as this file remains available.");
      console.log("\nRaw token payload:\n");
      console.log(JSON.stringify(tokenPayload, null, 2));

      server.close();
    } catch (error) {
      res.writeHead(500, { "Content-Type": "text/plain" });
      res.end(`OAuth callback failed: ${error.message}`);
      console.error(error.stack ?? error.message);
      server.close(() => process.exit(1));
    }
  });

  server.listen(Number(redirectUrl.port || 80), redirectUrl.hostname, () => {
    console.log(`Listening for QuickBooks callback on ${REDIRECT_URI}`);
    console.log(`Token store path: ${tokenStorePath}`);
    console.log("\nOpen this URL in your browser to connect QuickBooks:\n");
    console.log(authorizeUrl.toString());
    console.log("\nAfter approval, the script will exchange the code and save the tokens locally.");
  });
}

main().catch((error) => {
  console.error(error.stack ?? error.message);
  process.exit(1);
});
