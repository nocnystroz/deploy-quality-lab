import { describe, expect, it } from "vitest";
import { counted } from "./plural";

describe("counted", () => {
  it("uses the Polish forms", () => {
    expect([0, 1, 2, 4, 5, 12, 14, 21, 22, 25, 112].map(n => counted(n, "run", "pl"))).toEqual([
      "0 runów", "1 run", "2 runy", "4 runy", "5 runów", "12 runów", "14 runów", "21 runów", "22 runy", "25 runów", "112 runów",
    ]);
    expect(counted(0, "httpError", "pl")).toBe("0 błędów HTTP");
    expect(counted(2, "httpError", "pl")).toBe("2 błędy HTTP");
    expect(counted(1, "series", "pl")).toBe("1 seria");
  });
  it("uses singular and plural in English", () => {
    expect(counted(1, "request", "en")).toBe("1 request");
    expect(counted(0, "request", "en")).toBe("0 requests");
  });
});
