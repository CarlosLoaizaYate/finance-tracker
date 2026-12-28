import { describe, it, expect } from "vitest";
import { HttpError, saveErrorKey } from "./http-error";

describe("saveErrorKey", () => {
  it("says a save failed only when the server answered that it did", () => {
    expect(saveErrorKey(new HttpError("x", 500))).toBe("common.saveFailed");
    expect(saveErrorKey(new HttpError("x", 400))).toBe("common.saveFailed");
    expect(saveErrorKey(new HttpError("x", 401))).toBe("common.saveSessionExpired");
    expect(saveErrorKey(new HttpError("x", 409))).toBe("common.saveConflict");
  });

  it("treats a missing answer as unconfirmed, since the save may have gone through", () => {
    expect(saveErrorKey(new TypeError("Failed to fetch"))).toBe("common.saveUnconfirmed");
    expect(saveErrorKey(new HttpError("x", 504))).toBe("common.saveUnconfirmed");
  });
});
