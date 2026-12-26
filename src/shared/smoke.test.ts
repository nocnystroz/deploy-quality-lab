import { describe, expect, it } from "vitest";
import { exportSuiteJson, importSuiteJson, newSmokeSuite, smokeUrl, validateSmokeSuite } from "./smoke";

describe("smoke suite configuration", () => {
  it("creates a valid starter suite and resolves its path", () => {
    const suite = newSmokeSuite();
    expect(validateSmokeSuite(suite)).toEqual([]);
    expect(smokeUrl(suite, "/health")).toBe("https://example.com/health");
  });

  it("rejects invalid base URLs and expected status codes", () => {
    const suite = newSmokeSuite();
    suite.baseUrl = "nope";
    suite.cases[0].expectedStatus = 700;
    expect(validateSmokeSuite(suite)).toHaveLength(2);
  });

  it("validates editable CSS, XPath and RegExp text checks", () => {
    const suite = newSmokeSuite();
    suite.cases[0].textChecks = [
      {
        id: "title",
        name: "Title",
        source: "css",
        query: "title",
        minLength: 10,
        maxLength: 60,
      },
      {
        id: "broken",
        name: "Broken",
        source: "regex",
        query: "[",
        minLength: 10,
        maxLength: 1,
      },
    ];
    expect(validateSmokeSuite(suite)).toHaveLength(2);
  });
});

describe("suite JSON import", () => {
  const off = { ignoreJsErrors: true, ignoreConsoleErrors: true, ignoreFailedRequests: true };

  it("turns unset error checks off for files from before the checks", () => {
    const old = newSmokeSuite();
    old.cases[0].ignoreConsoleErrors = false;
    expect(importSuiteJson(JSON.stringify(old)).cases[0]).toMatchObject({ ...off, ignoreConsoleErrors: false });
  });

  it("keeps the checks on for current exports", () => {
    const imported = importSuiteJson(exportSuiteJson(newSmokeSuite()));
    expect(imported.cases[0].ignoreJsErrors).toBeUndefined();
    expect(imported).not.toHaveProperty("formatVersion");
  });
});
