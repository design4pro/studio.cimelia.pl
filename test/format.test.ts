import { describe, expect, it } from "vitest";
import { formatDate, formatDeltaE, formatNumber, formatPrice, numberFormat } from "~/lib/format";

describe("format helpers reuse cached formatters", () => {
  it("formatNumber gives identical output on repeated calls with the same locale and options", () => {
    expect(formatNumber(30000.456, "pl")).toBe(formatNumber(30000.456, "pl"));
    expect(formatNumber(1234.5, "en")).toBe("1,234.5");
    expect(formatNumber(1234.5, "en", 0)).toBe("1,235");
  });

  it("formatPrice and formatDate give identical output on repeated calls", () => {
    expect(formatPrice(12.5, "PLN", "en")).toBe(formatPrice(12.5, "PLN", "en"));
    expect(formatPrice(12.5, "EUR", "en")).toBe("€12.50");
    const d = Date.UTC(2026, 0, 2, 3, 4);
    expect(formatDate(d, "en", true, "UTC")).toBe(formatDate(d, "en", true, "UTC"));
    expect(formatDate(d, "en", false, "UTC")).toBe("2 Jan 2026");
  });

  it("numberFormat returns the same instance for the same locale and options", () => {
    expect(numberFormat("en-GB", { maximumFractionDigits: 2 })).toBe(numberFormat("en-GB", { maximumFractionDigits: 2 }));
    expect(numberFormat("en-GB", { maximumFractionDigits: 2 })).not.toBe(numberFormat("pl-PL", { maximumFractionDigits: 2 }));
  });
});

describe("formatDeltaE", () => {
  it("story 13: one decimal in the locale's format", () => {
    expect(formatDeltaE(1.42, "en")).toBe("ΔE 1.4");
    expect(formatDeltaE(2, "pl")).toBe("ΔE 2,0");
  });

  it("story 12: cuts and never rounds up, so a figure cannot read as the next band", () => {
    expect(formatDeltaE(0.96, "en")).toBe("ΔE 0.9");
    expect(formatDeltaE(9.99, "en")).toBe("ΔE 9.9");
  });
});
