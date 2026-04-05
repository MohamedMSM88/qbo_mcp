import { ToolExecution } from "@/lib/qbo";

function asArray(value: unknown) {
  return Array.isArray(value) ? value : [];
}

function asObject(value: unknown) {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function asNumber(value: unknown) {
  const number = Number(value ?? 0);
  return Number.isFinite(number) ? number : 0;
}

function formatCurrency(value: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 2,
  }).format(value);
}

function getColDataValue(entry: unknown, index: number) {
  const record = asObject(entry);
  const colData = asArray(record?.ColData);
  const column = asObject(colData[index]);
  return column?.value;
}

function collectSummaries(node: unknown, map: Map<string, number>) {
  const record = asObject(node);
  if (!record) {
    return;
  }

  const summary = asObject(record.Summary);
  if (summary) {
    const label = getColDataValue(summary, 0);
    const rawValue = getColDataValue(summary, 1);

    if (typeof label === "string" && rawValue != null) {
      map.set(label, asNumber(rawValue));
    }
  }

  for (const child of asArray(record.Row)) {
    collectSummaries(child, map);
  }

  const rows = asObject(record.Rows);
  for (const child of asArray(rows?.Row)) {
    collectSummaries(child, map);
  }
}

function summarizeReport(execution: ToolExecution, options: {
  intro: string;
  metrics: Array<{ label: string; prefix: string }>;
  datePrefix?: string;
}) {
  const result = asObject(execution.result);
  const header = asObject(result?.Header);
  const rows = asObject(result?.Rows);

  if (!result || !rows) {
    return `${options.intro} was returned in an unexpected format.`;
  }

  const summaries = new Map<string, number>();
  collectSummaries(rows, summaries);

  const metricParts = options.metrics
    .map(({ label, prefix }) => {
      if (!summaries.has(label)) {
        return null;
      }

      return `${prefix} ${formatCurrency(summaries.get(label) ?? 0)}`;
    })
    .filter(Boolean)
    .join(". ");

  const endPeriod = typeof header?.EndPeriod === "string" ? header.EndPeriod : null;
  const dateText = endPeriod ? `${options.datePrefix ?? "As of"} ${endPeriod}, ` : "";

  if (!metricParts) {
    return `${options.intro} completed successfully.${endPeriod ? ` ${dateText.trimEnd()}.` : ""}`;
  }

  return `${dateText}${metricParts}.`;
}

function summarizeInvoiceList(result: unknown, label: string, useBalance: boolean) {
  const invoices = asArray(result);
  const total = invoices.reduce((sum, invoice) => {
    const record = asObject(invoice);
    return sum + asNumber(record?.[useBalance ? "balance" : "totalAmount"]);
  }, 0);

  if (invoices.length === 0) {
    return `I did not find any ${label}.`;
  }

  const firstThree = invoices
    .slice(0, 3)
    .map((invoice) => {
      const record = asObject(invoice);
      if (!record) {
        return null;
      }

      const name = String(record.customerName ?? record.docNumber ?? record.id ?? "invoice");
      const amount = formatCurrency(asNumber(record[useBalance ? "balance" : "totalAmount"]));
      return `${name} (${amount})`;
    })
    .filter(Boolean)
    .join(", ");

  const totalLabel = useBalance ? "open balance" : "total amount";
  return `I found ${invoices.length} ${label} with a combined ${totalLabel} of ${formatCurrency(total)}.${firstThree ? ` Examples: ${firstThree}.` : ""}`;
}

export function formatAnswer(execution: ToolExecution): string {
  if (!execution.ok) {
    return execution.error ?? "The QuickBooks request failed.";
  }

  if (execution.tool === "qbo_get_company_info") {
    const company = asObject(execution.result);
    if (!company) {
      return "Company information was returned in an unexpected format.";
    }

    return `${company.companyName ?? "Your company"} is set up in ${company.country ?? "QuickBooks"}. The contact email is ${company.email ?? "not available"}.`;
  }

  if (execution.tool === "qbo_list_overdue_invoices") {
    return summarizeInvoiceList(execution.result, "overdue invoices", true);
  }

  if (execution.tool === "qbo_search_invoices") {
    return summarizeInvoiceList(execution.result, "invoices", true);
  }

  if (execution.tool === "qbo_list_customers") {
    const customers = asArray(execution.result);
    if (customers.length === 0) {
      return "I did not find any customers matching your request.";
    }

    const sample = customers
      .slice(0, 3)
      .map((customer) => asObject(customer)?.displayName)
      .filter(Boolean)
      .join(", ");

    return `I found ${customers.length} customers matching your request.${sample ? ` Examples: ${sample}.` : ""}`;
  }

  if (execution.tool === "qbo_list_vendors") {
    const vendors = asArray(execution.result);
    if (vendors.length === 0) {
      return "I did not find any vendors matching your request.";
    }

    const sample = vendors
      .slice(0, 3)
      .map((vendor) => asObject(vendor)?.displayName)
      .filter(Boolean)
      .join(", ");

    return `I found ${vendors.length} vendors matching your request.${sample ? ` Examples: ${sample}.` : ""}`;
  }

  if (execution.tool === "qbo_get_invoice") {
    const invoice = asObject(execution.result);
    if (!invoice) {
      return "The invoice response was returned in an unexpected format.";
    }

    return `Invoice ${invoice.docNumber ?? invoice.id ?? "unknown"} has a total amount of ${formatCurrency(asNumber(invoice.totalAmount))} and an open balance of ${formatCurrency(asNumber(invoice.balance))}.`;
  }

  if (execution.tool === "qbo_get_customer") {
    const customer = asObject(execution.result);
    if (!customer) {
      return "The customer response was returned in an unexpected format.";
    }

    return `${customer.displayName ?? "This customer"} currently has a balance of ${formatCurrency(asNumber(customer.balance))}.`;
  }

  if (execution.tool === "qbo_get_vendor") {
    const vendor = asObject(execution.result);
    if (!vendor) {
      return "The vendor response was returned in an unexpected format.";
    }

    return `${vendor.displayName ?? "This vendor"} is ${vendor.active === false ? "inactive" : "active"} in QuickBooks.`;
  }

  if (execution.tool === "qbo_get_balance_sheet") {
    return summarizeReport(execution, {
      intro: "The balance sheet",
      metrics: [
        { label: "TOTAL ASSETS", prefix: "total assets are" },
        { label: "Total Liabilities", prefix: "total liabilities are" },
        { label: "Total Equity", prefix: "total equity is" },
      ],
    });
  }

  if (execution.tool === "qbo_get_profit_and_loss") {
    return summarizeReport(execution, {
      intro: "The profit and loss report",
      datePrefix: "Through",
      metrics: [
        { label: "Total Income", prefix: "total income is" },
        { label: "Gross Profit", prefix: "gross profit is" },
        { label: "Net Operating Income", prefix: "net operating income is" },
        { label: "Net Income", prefix: "net income is" },
      ],
    });
  }

  return `The tool ${execution.tool} completed successfully.`;
}
