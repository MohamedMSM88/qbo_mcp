import fs from "node:fs";
import path from "node:path";
import process from "node:process";

const defaultPath = path.resolve(process.cwd(), ".local", "qbo-tokens.json");

function ensureParentDir(filePath) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
}

export function getTokenStorePath() {
  return path.resolve(process.env.QBO_TOKEN_STORE_PATH ?? defaultPath);
}

export function loadTokenStore() {
  const filePath = getTokenStorePath();
  if (!fs.existsSync(filePath)) {
    return null;
  }

  const raw = fs.readFileSync(filePath, "utf8").trim();
  if (!raw) {
    return null;
  }

  const data = JSON.parse(raw);
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error(`Invalid token store payload in ${filePath}`);
  }

  return data;
}

export function saveTokenStore(data) {
  const filePath = getTokenStorePath();
  ensureParentDir(filePath);
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2) + "\n", "utf8");
  return filePath;
}
