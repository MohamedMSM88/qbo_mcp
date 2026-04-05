import "./load-env.mjs";
import process from "node:process";
import { URLSearchParams } from "node:url";
import { loadTokenStore, saveTokenStore, getTokenStorePath } from "./token-store.mjs";

const JSON_RPC_VERSION = "2.0";
const SERVER_NAME = "qbo-mcp";
const SERVER_VERSION = "0.1.0";
const QBO_MINOR_VERSION = process.env.QBO_MINOR_VERSION ?? "75";
const QBO_BASE_URL = process.env.QBO_BASE_URL ?? "https://quickbooks.api.intuit.com";
const INTUIT_TOKEN_URL =
  process.env.QBO_TOKEN_URL ?? "https://oauth.platform.intuit.com/oauth2/v1/tokens/bearer";

function env(name, options = {}) {
  const rawValue = process.env[name];
  const value = typeof rawValue === "string" ? rawValue.trim() : rawValue;
  if (!value) {
    if (options.required) {
      throw new Error(`Missing required environment variable: ${name}`);
    }
    return undefined;
  }
  return value;
}

function safeJsonParse(value) {
  if (!value) {
    return null;
  }

  try {
    return JSON.parse(value);
  } catch (error) {
    throw new Error(`Invalid JSON payload: ${error.message}`);
  }
}

function isPlainObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asObject(value, label) {
  if (!isPlainObject(value)) {
    throw new Error(`${label} must be an object`);
  }

  return value;
}

function asString(value, label, options = {}) {
  if (typeof value !== "string") {
    throw new Error(`${label} must be a string`);
  }

  const trimmed = value.trim();
  if (!trimmed && !options.allowEmpty) {
    throw new Error(`${label} must not be empty`);
  }

  return trimmed;
}

function asOptionalString(value, label) {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  return asString(value, label);
}

function asNumber(value, label, options = {}) {
  if (typeof value !== "number" || Number.isNaN(value)) {
    throw new Error(`${label} must be a number`);
  }

  if (options.integer && !Number.isInteger(value)) {
    throw new Error(`${label} must be an integer`);
  }

  if (options.min !== undefined && value < options.min) {
    throw new Error(`${label} must be >= ${options.min}`);
  }

  if (options.max !== undefined && value > options.max) {
    throw new Error(`${label} must be <= ${options.max}`);
  }

  return value;
}

function asOptionalInteger(value, label, options = {}) {
  if (value === undefined || value === null) {
    return undefined;
  }

  return asNumber(value, label, { ...options, integer: true });
}

function asBoolean(value, label) {
  if (typeof value !== "boolean") {
    throw new Error(`${label} must be a boolean`);
  }

  return value;
}

function asOptionalBoolean(value, label) {
  if (value === undefined || value === null) {
    return undefined;
  }

  return asBoolean(value, label);
}

function asDate(value, label) {
  const normalized = asString(value, label);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(normalized)) {
    throw new Error(`${label} must use YYYY-MM-DD format`);
  }

  return normalized;
}

function asOptionalDate(value, label) {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  return asDate(value, label);
}

function escapeQueryLiteral(value) {
  return String(value).replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}

function pick(object, keys) {
  const output = {};
  for (const key of keys) {
    if (object[key] !== undefined) {
      output[key] = object[key];
    }
  }
  return output;
}

function getArrayNode(payload, key) {
  if (!payload || !payload.QueryResponse || !Array.isArray(payload.QueryResponse[key])) {
    return [];
  }

  return payload.QueryResponse[key];
}

function getEntityId(entity) {
  return entity?.Id ?? entity?.id ?? null;
}

function normalizeAddress(address) {
  if (!address) {
    return null;
  }

  return pick(address, [
    "Line1",
    "Line2",
    "Line3",
    "Line4",
    "Line5",
    "City",
    "CountrySubDivisionCode",
    "PostalCode",
    "Country",
  ]);
}

function normalizeCustomer(customer) {
  return {
    id: getEntityId(customer),
    displayName: customer?.DisplayName ?? null,
    companyName: customer?.CompanyName ?? null,
    givenName: customer?.GivenName ?? null,
    familyName: customer?.FamilyName ?? null,
    primaryEmail: customer?.PrimaryEmailAddr?.Address ?? null,
    primaryPhone: customer?.PrimaryPhone?.FreeFormNumber ?? null,
    balance: customer?.Balance ?? null,
    active: customer?.Active ?? null,
    fullyQualifiedName: customer?.FullyQualifiedName ?? null,
    billAddress: normalizeAddress(customer?.BillAddr),
    shipAddress: normalizeAddress(customer?.ShipAddr),
  };
}

function normalizeVendor(vendor) {
  return {
    id: getEntityId(vendor),
    displayName: vendor?.DisplayName ?? null,
    companyName: vendor?.CompanyName ?? null,
    givenName: vendor?.GivenName ?? null,
    familyName: vendor?.FamilyName ?? null,
    primaryEmail: vendor?.PrimaryEmailAddr?.Address ?? null,
    primaryPhone: vendor?.PrimaryPhone?.FreeFormNumber ?? null,
    active: vendor?.Active ?? null,
    balance: vendor?.Balance ?? null,
    billAddress: normalizeAddress(vendor?.BillAddr),
    webAddr: vendor?.WebAddr?.URI ?? null,
    vendor1099: vendor?.Vendor1099 ?? null,
  };
}

function normalizeInvoice(invoice) {
  return {
    id: getEntityId(invoice),
    docNumber: invoice?.DocNumber ?? null,
    customerId: invoice?.CustomerRef?.value ?? null,
    customerName: invoice?.CustomerRef?.name ?? null,
    txnDate: invoice?.TxnDate ?? null,
    dueDate: invoice?.DueDate ?? null,
    totalAmount: invoice?.TotalAmt ?? null,
    balance: invoice?.Balance ?? null,
    currency: invoice?.CurrencyRef?.value ?? null,
    emailStatus: invoice?.EmailStatus ?? null,
    printStatus: invoice?.PrintStatus ?? null,
    linkedTxnCount: Array.isArray(invoice?.LinkedTxn) ? invoice.LinkedTxn.length : 0,
  };
}

function normalizeCompanyInfo(company) {
  return {
    companyName: company?.CompanyName ?? null,
    legalName: company?.LegalName ?? null,
    country: company?.Country ?? null,
    email: company?.Email?.Address ?? null,
    companyStartDate: company?.CompanyStartDate ?? null,
    fiscalYearStartMonth: company?.FiscalYearStartMonth ?? null,
    supportedLanguages: company?.SupportedLanguages ?? null,
    customerCommunicationEmail: company?.CustomerCommunicationEmailAddr?.Address ?? null,
    webAddr: company?.WebAddr?.URI ?? null,
    address: normalizeAddress(company?.CompanyAddr),
  };
}

class QuickBooksClient {
  constructor() {
    this.tokenStorePath = getTokenStorePath();
    this.tokenStore = loadTokenStore() ?? {};
    this.realmId = env("QBO_REALM_ID") ?? this.tokenStore.realmId;
    this.accessToken = env("QBO_ACCESS_TOKEN") ?? this.tokenStore.accessToken;
    this.refreshToken = env("QBO_REFRESH_TOKEN") ?? this.tokenStore.refreshToken;
    this.clientId = env("QBO_CLIENT_ID") ?? this.tokenStore.clientId;
    this.clientSecret = env("QBO_CLIENT_SECRET") ?? this.tokenStore.clientSecret;
    this.debug = process.env.QBO_MCP_DEBUG === "true";

    if (!this.realmId) {
      throw new Error(
        `QBO auth is not configured. Set QBO_REALM_ID or run npm run auth:local to create ${this.tokenStorePath}.`,
      );
    }
  }

  persistTokens(extra = {}) {
    this.tokenStore = {
      realmId: this.realmId,
      accessToken: this.accessToken ?? null,
      refreshToken: this.refreshToken ?? null,
      clientId: this.clientId ?? null,
      clientSecret: this.clientSecret ?? null,
      updatedAt: new Date().toISOString(),
      ...this.tokenStore,
      ...extra,
    };

    saveTokenStore(this.tokenStore);
  }

  async ensureAccessToken() {
    if (this.accessToken) {
      return this.accessToken;
    }

    if (!this.refreshToken || !this.clientId || !this.clientSecret) {
      throw new Error(
        "QBO auth is not configured. Provide a refresh token and client credentials, or run npm run auth:local.",
      );
    }

    const authHeader = Buffer.from(`${this.clientId}:${this.clientSecret}`).toString("base64");
    const body = new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: this.refreshToken,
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
      throw new Error(`Failed to refresh QBO token (${response.status}): ${JSON.stringify(payload)}`);
    }

    this.accessToken = asString(payload.access_token, "refresh response access_token");
    if (payload.refresh_token) {
      this.refreshToken = asString(payload.refresh_token, "refresh response refresh_token");
    }

    this.persistTokens({
      accessTokenExpiresIn: payload.expires_in ?? this.tokenStore.accessTokenExpiresIn ?? null,
      refreshTokenExpiresIn:
        payload.x_refresh_token_expires_in ?? this.tokenStore.refreshTokenExpiresIn ?? null,
      scope: payload.scope ?? this.tokenStore.scope ?? null,
      tokenType: payload.token_type ?? this.tokenStore.tokenType ?? null,
    });

    return this.accessToken;
  }

  async request(path, options = {}) {
    const url = new URL(`/v3/company/${this.realmId}${path}`, QBO_BASE_URL);
    url.searchParams.set("minorversion", QBO_MINOR_VERSION);

    if (options.query) {
      for (const [key, value] of Object.entries(options.query)) {
        if (value !== undefined && value !== null) {
          url.searchParams.set(key, String(value));
        }
      }
    }

    for (let attempt = 0; attempt < 2; attempt += 1) {
      const token = await this.ensureAccessToken();
      const response = await fetch(url, {
        method: options.method ?? "GET",
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${token}`,
          "Content-Type": options.contentType ?? "application/json",
          ...(options.headers ?? {}),
        },
        body: options.body,
      });

      const rawText = await response.text();
      const payload = rawText ? safeJsonParse(rawText) : {};

      if (response.ok) {
        return payload;
      }

      if (response.status === 401 && this.refreshToken && attempt === 0) {
        this.accessToken = undefined;
        continue;
      }

      throw new Error(
        `QBO request failed (${response.status} ${response.statusText}): ${JSON.stringify(payload)}`,
      );
    }

    throw new Error("QBO request failed after retry");
  }

  async query(sql) {
    return this.request("/query", {
      method: "POST",
      body: sql,
      contentType: "application/text",
    });
  }

  async getCompanyInfo() {
    const payload = await this.request(`/companyinfo/${this.realmId}`);
    return normalizeCompanyInfo(payload?.CompanyInfo ?? {});
  }

  async listCustomers(args) {
    const page = args.page ?? 1;
    const pageSize = args.pageSize ?? 20;
    const startPosition = (page - 1) * pageSize + 1;
    const conditions = [];

    if (args.active !== undefined) {
      conditions.push(`Active = ${args.active ? "true" : "false"}`);
    }

    if (args.search) {
      const literal = escapeQueryLiteral(args.search);
      conditions.push(`DisplayName LIKE '%${literal}%'`);
    }

    let sql = "SELECT * FROM Customer";
    if (conditions.length) {
      sql += ` WHERE ${conditions.join(" AND ")}`;
    }
    sql += ` STARTPOSITION ${startPosition} MAXRESULTS ${pageSize}`;

    const payload = await this.query(sql);
    return getArrayNode(payload, "Customer").map(normalizeCustomer);
  }

  async getCustomer(args) {
    const payload = await this.request(`/customer/${encodeURIComponent(args.customerId)}`);
    return normalizeCustomer(payload?.Customer ?? {});
  }

  async listVendors(args) {
    const page = args.page ?? 1;
    const pageSize = args.pageSize ?? 20;
    const startPosition = (page - 1) * pageSize + 1;
    const conditions = [];

    if (args.active !== undefined) {
      conditions.push(`Active = ${args.active ? "true" : "false"}`);
    }

    if (args.search) {
      const literal = escapeQueryLiteral(args.search);
      conditions.push(`DisplayName LIKE '%${literal}%'`);
    }

    let sql = "SELECT * FROM Vendor";
    if (conditions.length) {
      sql += ` WHERE ${conditions.join(" AND ")}`;
    }
    sql += ` STARTPOSITION ${startPosition} MAXRESULTS ${pageSize}`;

    const payload = await this.query(sql);
    return getArrayNode(payload, "Vendor").map(normalizeVendor);
  }

  async getVendor(args) {
    const payload = await this.request(`/vendor/${encodeURIComponent(args.vendorId)}`);
    return normalizeVendor(payload?.Vendor ?? {});
  }

  async getInvoice(args) {
    const payload = await this.request(`/invoice/${encodeURIComponent(args.invoiceId)}`);
    return normalizeInvoice(payload?.Invoice ?? {});
  }

  async searchInvoices(args) {
    const page = args.page ?? 1;
    const pageSize = args.pageSize ?? 20;
    const startPosition = (page - 1) * pageSize + 1;
    const conditions = [];

    if (args.customerId) {
      conditions.push(`CustomerRef = '${escapeQueryLiteral(args.customerId)}'`);
    }

    if (args.docNumber) {
      conditions.push(`DocNumber = '${escapeQueryLiteral(args.docNumber)}'`);
    }

    if (args.txnDateStart) {
      conditions.push(`TxnDate >= '${args.txnDateStart}'`);
    }

    if (args.txnDateEnd) {
      conditions.push(`TxnDate <= '${args.txnDateEnd}'`);
    }

    if (args.dueDateStart) {
      conditions.push(`DueDate >= '${args.dueDateStart}'`);
    }

    if (args.dueDateEnd) {
      conditions.push(`DueDate <= '${args.dueDateEnd}'`);
    }

    if (args.openOnly) {
      conditions.push("Balance > '0'");
    }

    let sql = "SELECT * FROM Invoice";
    if (conditions.length) {
      sql += ` WHERE ${conditions.join(" AND ")}`;
    }
    sql += " ORDERBY TxnDate DESC";
    sql += ` STARTPOSITION ${startPosition} MAXRESULTS ${pageSize}`;

    const payload = await this.query(sql);
    return getArrayNode(payload, "Invoice").map(normalizeInvoice);
  }

  async listOverdueInvoices(args) {
    const asOfDate = args.asOfDate ?? new Date().toISOString().slice(0, 10);
    const pageSize = args.pageSize ?? 20;
    const conditions = ["Balance > '0'", `DueDate < '${asOfDate}'`];

    if (args.customerId) {
      conditions.push(`CustomerRef = '${escapeQueryLiteral(args.customerId)}'`);
    }

    const sql =
      `SELECT * FROM Invoice WHERE ${conditions.join(" AND ")} ` +
      `ORDERBY DueDate ASC STARTPOSITION 1 MAXRESULTS ${pageSize}`;

    const payload = await this.query(sql);
    return getArrayNode(payload, "Invoice").map(normalizeInvoice);
  }

  async getReport(reportName, args) {
    const query = {};

    if (args.startDate) {
      query.start_date = args.startDate;
    }

    if (args.endDate) {
      query.end_date = args.endDate;
    }

    if (args.accountingMethod) {
      query.accounting_method = args.accountingMethod;
    }

    if (args.summarizeColumnBy) {
      query.summarize_column_by = args.summarizeColumnBy;
    }

    if (args.customerId) {
      query.customer = args.customerId;
    }

    if (args.classes) {
      query.class = args.classes;
    }

    return this.request(`/reports/${reportName}`, { query });
  }
}

const client = new QuickBooksClient();

const toolDefinitions = [
  {
    name: "qbo_get_company_info",
    description: "Fetch basic QuickBooks Online company profile details for the connected realm.",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
    handler: async () => client.getCompanyInfo(),
  },
  {
    name: "qbo_list_customers",
    description: "List customers from QuickBooks Online with optional active-state and name filtering.",
    inputSchema: {
      type: "object",
      properties: {
        search: { type: "string", description: "Substring match against DisplayName." },
        active: { type: "boolean", description: "Filter active or inactive customers." },
        page: { type: "integer", minimum: 1, maximum: 1000 },
        pageSize: { type: "integer", minimum: 1, maximum: 100 },
      },
      additionalProperties: false,
    },
    handler: async (rawArgs) => {
      const args = asObject(rawArgs ?? {}, "arguments");
      return client.listCustomers({
        search: asOptionalString(args.search, "search"),
        active: asOptionalBoolean(args.active, "active"),
        page: asOptionalInteger(args.page, "page", { min: 1, max: 1000 }),
        pageSize: asOptionalInteger(args.pageSize, "pageSize", { min: 1, max: 100 }),
      });
    },
  },
  {
    name: "qbo_get_customer",
    description: "Fetch one customer by QuickBooks Online customer id.",
    inputSchema: {
      type: "object",
      properties: {
        customerId: { type: "string" },
      },
      required: ["customerId"],
      additionalProperties: false,
    },
    handler: async (rawArgs) => {
      const args = asObject(rawArgs ?? {}, "arguments");
      return client.getCustomer({
        customerId: asString(args.customerId, "customerId"),
      });
    },
  },
  {
    name: "qbo_list_vendors",
    description: "List vendors from QuickBooks Online with optional active-state and name filtering.",
    inputSchema: {
      type: "object",
      properties: {
        search: { type: "string", description: "Substring match against DisplayName." },
        active: { type: "boolean", description: "Filter active or inactive vendors." },
        page: { type: "integer", minimum: 1, maximum: 1000 },
        pageSize: { type: "integer", minimum: 1, maximum: 100 },
      },
      additionalProperties: false,
    },
    handler: async (rawArgs) => {
      const args = asObject(rawArgs ?? {}, "arguments");
      return client.listVendors({
        search: asOptionalString(args.search, "search"),
        active: asOptionalBoolean(args.active, "active"),
        page: asOptionalInteger(args.page, "page", { min: 1, max: 1000 }),
        pageSize: asOptionalInteger(args.pageSize, "pageSize", { min: 1, max: 100 }),
      });
    },
  },
  {
    name: "qbo_get_vendor",
    description: "Fetch one vendor by QuickBooks Online vendor id.",
    inputSchema: {
      type: "object",
      properties: {
        vendorId: { type: "string" },
      },
      required: ["vendorId"],
      additionalProperties: false,
    },
    handler: async (rawArgs) => {
      const args = asObject(rawArgs ?? {}, "arguments");
      return client.getVendor({
        vendorId: asString(args.vendorId, "vendorId"),
      });
    },
  },
  {
    name: "qbo_search_invoices",
    description: "Search invoices with optional customer, document, date-range, and open-balance filters.",
    inputSchema: {
      type: "object",
      properties: {
        customerId: { type: "string" },
        docNumber: { type: "string" },
        txnDateStart: { type: "string", description: "YYYY-MM-DD" },
        txnDateEnd: { type: "string", description: "YYYY-MM-DD" },
        dueDateStart: { type: "string", description: "YYYY-MM-DD" },
        dueDateEnd: { type: "string", description: "YYYY-MM-DD" },
        openOnly: { type: "boolean" },
        page: { type: "integer", minimum: 1, maximum: 1000 },
        pageSize: { type: "integer", minimum: 1, maximum: 100 },
      },
      additionalProperties: false,
    },
    handler: async (rawArgs) => {
      const args = asObject(rawArgs ?? {}, "arguments");
      return client.searchInvoices({
        customerId: asOptionalString(args.customerId, "customerId"),
        docNumber: asOptionalString(args.docNumber, "docNumber"),
        txnDateStart: asOptionalDate(args.txnDateStart, "txnDateStart"),
        txnDateEnd: asOptionalDate(args.txnDateEnd, "txnDateEnd"),
        dueDateStart: asOptionalDate(args.dueDateStart, "dueDateStart"),
        dueDateEnd: asOptionalDate(args.dueDateEnd, "dueDateEnd"),
        openOnly: asOptionalBoolean(args.openOnly, "openOnly"),
        page: asOptionalInteger(args.page, "page", { min: 1, max: 1000 }),
        pageSize: asOptionalInteger(args.pageSize, "pageSize", { min: 1, max: 100 }),
      });
    },
  },
  {
    name: "qbo_get_invoice",
    description: "Fetch one invoice by QuickBooks Online invoice id.",
    inputSchema: {
      type: "object",
      properties: {
        invoiceId: { type: "string" },
      },
      required: ["invoiceId"],
      additionalProperties: false,
    },
    handler: async (rawArgs) => {
      const args = asObject(rawArgs ?? {}, "arguments");
      return client.getInvoice({
        invoiceId: asString(args.invoiceId, "invoiceId"),
      });
    },
  },
  {
    name: "qbo_list_overdue_invoices",
    description: "List unpaid invoices with due dates before the given as-of date.",
    inputSchema: {
      type: "object",
      properties: {
        asOfDate: { type: "string", description: "YYYY-MM-DD. Defaults to today." },
        customerId: { type: "string" },
        pageSize: { type: "integer", minimum: 1, maximum: 100 },
      },
      additionalProperties: false,
    },
    handler: async (rawArgs) => {
      const args = asObject(rawArgs ?? {}, "arguments");
      return client.listOverdueInvoices({
        asOfDate: asOptionalDate(args.asOfDate, "asOfDate"),
        customerId: asOptionalString(args.customerId, "customerId"),
        pageSize: asOptionalInteger(args.pageSize, "pageSize", { min: 1, max: 100 }),
      });
    },
  },
  {
    name: "qbo_get_profit_and_loss",
    description: "Run the QuickBooks Online Profit and Loss report.",
    inputSchema: {
      type: "object",
      properties: {
        startDate: { type: "string", description: "YYYY-MM-DD" },
        endDate: { type: "string", description: "YYYY-MM-DD" },
        accountingMethod: { type: "string", enum: ["Cash", "Accrual"] },
        summarizeColumnBy: {
          type: "string",
          enum: ["Day", "Week", "Month", "Quarter", "Year", "Customers", "Vendors", "Classes"],
        },
        customerId: { type: "string" },
        classes: { type: "string", description: "Comma-separated class ids when supported by the realm." },
      },
      additionalProperties: false,
    },
    handler: async (rawArgs) => {
      const args = asObject(rawArgs ?? {}, "arguments");
      return client.getReport("ProfitAndLoss", {
        startDate: asOptionalDate(args.startDate, "startDate"),
        endDate: asOptionalDate(args.endDate, "endDate"),
        accountingMethod: asOptionalString(args.accountingMethod, "accountingMethod"),
        summarizeColumnBy: asOptionalString(args.summarizeColumnBy, "summarizeColumnBy"),
        customerId: asOptionalString(args.customerId, "customerId"),
        classes: asOptionalString(args.classes, "classes"),
      });
    },
  },
  {
    name: "qbo_get_balance_sheet",
    description: "Run the QuickBooks Online Balance Sheet report.",
    inputSchema: {
      type: "object",
      properties: {
        startDate: { type: "string", description: "YYYY-MM-DD" },
        endDate: { type: "string", description: "YYYY-MM-DD" },
        accountingMethod: { type: "string", enum: ["Cash", "Accrual"] },
        summarizeColumnBy: {
          type: "string",
          enum: ["Day", "Week", "Month", "Quarter", "Year", "Customers", "Vendors", "Classes"],
        },
        classes: { type: "string", description: "Comma-separated class ids when supported by the realm." },
      },
      additionalProperties: false,
    },
    handler: async (rawArgs) => {
      const args = asObject(rawArgs ?? {}, "arguments");
      return client.getReport("BalanceSheet", {
        startDate: asOptionalDate(args.startDate, "startDate"),
        endDate: asOptionalDate(args.endDate, "endDate"),
        accountingMethod: asOptionalString(args.accountingMethod, "accountingMethod"),
        summarizeColumnBy: asOptionalString(args.summarizeColumnBy, "summarizeColumnBy"),
        classes: asOptionalString(args.classes, "classes"),
      });
    },
  },
];

const toolMap = new Map(toolDefinitions.map((tool) => [tool.name, tool]));

function createResponse(id, result) {
  return {
    jsonrpc: JSON_RPC_VERSION,
    id,
    result,
  };
}

function createError(id, code, message, data) {
  return {
    jsonrpc: JSON_RPC_VERSION,
    id,
    error: {
      code,
      message,
      ...(data !== undefined ? { data } : {}),
    },
  };
}

function writeMessage(message) {
  process.stdout.write(`${JSON.stringify(message)}\n`);
}

async function handleRequest(message) {
  switch (message.method) {
    case "initialize":
      return createResponse(message.id, {
        protocolVersion: "2024-11-05",
        capabilities: {
          tools: {
            listChanged: false,
          },
        },
        serverInfo: {
          name: SERVER_NAME,
          version: SERVER_VERSION,
        },
      });
    case "tools/list":
      return createResponse(message.id, {
        tools: toolDefinitions.map(({ name, description, inputSchema }) => ({
          name,
          description,
          inputSchema,
        })),
      });
    case "tools/call": {
      const params = asObject(message.params ?? {}, "params");
      const toolName = asString(params.name, "params.name");
      const tool = toolMap.get(toolName);

      if (!tool) {
        return createError(message.id, -32601, `Unknown tool: ${toolName}`);
      }

      try {
        const content = await tool.handler(params.arguments ?? {});
        return createResponse(message.id, {
          content: [
            {
              type: "text",
              text: JSON.stringify(content, null, 2),
            },
          ],
          isError: false,
        });
      } catch (error) {
        return createResponse(message.id, {
          content: [
            {
              type: "text",
              text: JSON.stringify({ error: error.message }, null, 2),
            },
          ],
          isError: true,
        });
      }
    }
    case "ping":
      return createResponse(message.id, {});
    default:
      return createError(message.id, -32601, `Unsupported method: ${message.method}`);
  }
}

async function start() {
  let buffer = "";

  process.stdin.setEncoding("utf8");
  process.stdin.on("data", async (chunk) => {
    buffer += chunk;

    while (buffer.includes("\n")) {
      const newlineIndex = buffer.indexOf("\n");
      const rawLine = buffer.slice(0, newlineIndex).trim();
      buffer = buffer.slice(newlineIndex + 1);

      if (!rawLine) {
        continue;
      }

      let message;
      try {
        message = JSON.parse(rawLine);
      } catch (error) {
        writeMessage(createError(null, -32700, `Invalid JSON: ${error.message}`));
        continue;
      }

      if (!isPlainObject(message) || message.jsonrpc !== JSON_RPC_VERSION || typeof message.method !== "string") {
        writeMessage(createError(message?.id ?? null, -32600, "Invalid JSON-RPC request"));
        continue;
      }

      if (client.debug) {
        process.stderr.write(`[${SERVER_NAME}] ${rawLine}\n`);
      }

      if (message.id === undefined || message.id === null) {
        continue;
      }

      try {
        const response = await handleRequest(message);
        writeMessage(response);
      } catch (error) {
        writeMessage(createError(message.id, -32000, error.message));
      }
    }
  });
}

start().catch((error) => {
  process.stderr.write(`[${SERVER_NAME}] fatal: ${error.stack ?? error.message}\n`);
  process.exitCode = 1;
});





