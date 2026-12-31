import { beforeEach, describe, expect, it } from "vitest";
import { createTestDb } from "@/test/testDb";
import { ConflictError, ValidationError } from "../errors";
import type { SqlClient } from "../types";
import {
  createReport,
  deleteReport,
  duplicateReport,
  getReport,
  listDashboardReports,
  listReports,
  moveDashboardReport,
  setReportPinned,
  updateReport,
} from "./reports";
import { getFinancialYearStartMonth, setFinancialYearStartMonth } from "./settings";

let db: SqlClient & { raw: { exec(sql: string): void } };

beforeEach(() => {
  db = createTestDb();
});

const names = (reports: { name: string }[]) => reports.map((r) => r.name);

describe("saved reports", () => {
  it("seeds valid default reports with three pinned to the dashboard", async () => {
    const reports = await listReports(db);
    expect(reports).toHaveLength(5);
    expect(reports.every((r) => r.definitionError === null)).toBe(true);
    expect(names(await listDashboardReports(db))).toEqual([
      "Income vs expense",
      "Top spending categories",
      "Monthly spending trend",
    ]);
  });

  it("creates, renames, duplicates and deletes reports", async () => {
    const report = await createReport(db, {
      name: "  Food by month ",
      definition: { groupBy: ["month"], categories: { include: [1] } },
    });
    expect(report).toMatchObject({ name: "Food by month", dashboardPosition: null });
    expect(report.definition.categories.include).toEqual([1]);

    await expect(createReport(db, { name: "food BY month", definition: {} })).rejects.toThrow(
      ConflictError,
    );
    await expect(createReport(db, { name: "x", definition: { types: [] } })).rejects.toThrow(
      ValidationError,
    );

    const renamed = await updateReport(db, report.id, { name: "Food trend" });
    expect(renamed.definition).toEqual(report.definition);

    const copy = await duplicateReport(db, report.id);
    const copy2 = await duplicateReport(db, report.id);
    expect([copy.name, copy2.name]).toEqual(["Food trend (copy)", "Food trend (copy 2)"]);
    expect(copy.definition).toEqual(report.definition);

    await deleteReport(db, report.id);
    await expect(getReport(db, report.id)).rejects.toThrow("not found");
  });

  it("pins, unpins and reorders dashboard reports", async () => {
    const tag = (await listReports(db)).find((r) => r.name === "Spending by tag")!;
    const pinned = await setReportPinned(db, tag.id, true);
    expect(pinned.dashboardPosition).toBe(4);
    // Pinning again keeps the existing position.
    expect((await setReportPinned(db, tag.id, true)).dashboardPosition).toBe(4);

    await moveDashboardReport(db, tag.id, -1);
    expect(names(await listDashboardReports(db))).toEqual([
      "Income vs expense",
      "Top spending categories",
      "Spending by tag",
      "Monthly spending trend",
    ]);
    const first = (await listDashboardReports(db))[0];
    await moveDashboardReport(db, first.id, -1);
    expect((await listDashboardReports(db))[0].id).toBe(first.id);

    await setReportPinned(db, tag.id, false);
    expect(names(await listDashboardReports(db))).not.toContain("Spending by tag");
  });

  it("flags stored definitions that no longer validate", async () => {
    db.raw.exec(`INSERT INTO saved_reports (name, definition_json)
                 VALUES ('Broken', '{"groupBy":["nope"]}')`);
    const broken = (await listReports(db)).find((r) => r.name === "Broken")!;
    expect(broken.definitionError).not.toBeNull();
    expect(broken.definition.groupBy).toEqual(["category"]);
  });
});

describe("settings", () => {
  it("defaults the financial year to April and stores changes", async () => {
    expect(await getFinancialYearStartMonth(db)).toBe(4);
    await setFinancialYearStartMonth(db, 1);
    expect(await getFinancialYearStartMonth(db)).toBe(1);
    await expect(setFinancialYearStartMonth(db, 13)).rejects.toThrow(RangeError);
  });
});
