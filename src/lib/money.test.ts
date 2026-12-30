import { describe, expect, it } from "vitest";
import { formatMoney, parseMoney, toDecimalString } from "./money";

describe("parseMoney", () => {
  it.each([
    ["1,234.50", 123450],
    ["-12.5", -1250],
    ["₹ 99", 9900],
    ["-₹12", -1200],
    [".5", 50],
    ["0", 0],
  ])("parses %s", (input, expected) => {
    expect(parseMoney(input)).toBe(expected);
  });

  it("uses the currency's minor-unit digits", () => {
    expect(parseMoney("100", "JPY")).toBe(100);
    expect(() => parseMoney("100.5", "JPY")).toThrow(RangeError);
  });

  it.each(["12.345", "abc", "", "1.2.3", "1e5", "-"])("rejects %j", (input) => {
    expect(() => parseMoney(input)).toThrow(RangeError);
  });

  it("round-trips the largest safe amount without precision loss", () => {
    expect(parseMoney(toDecimalString(Number.MAX_SAFE_INTEGER))).toBe(Number.MAX_SAFE_INTEGER);
  });
});

describe("toDecimalString", () => {
  it.each([
    [123450, "1234.50"],
    [-5, "-0.05"],
    [0, "0.00"],
  ])("formats %d as %s", (minor, expected) => {
    expect(toDecimalString(minor)).toBe(expected);
  });

  it("omits the decimal point for zero-decimal currencies", () => {
    expect(toDecimalString(100, "JPY")).toBe("100");
  });
});

describe("formatMoney", () => {
  it("formats with Indian digit grouping by default", () => {
    expect(formatMoney(12345050)).toBe("₹1,23,450.50");
  });

  it("rejects non-integer amounts", () => {
    expect(() => formatMoney(12.5)).toThrow(RangeError);
  });
});
