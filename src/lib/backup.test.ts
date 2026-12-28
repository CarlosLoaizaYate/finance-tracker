import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { Prisma } from "@prisma/client";
import { BACKUP_SETTINGS, BACKUP_TABLES, backupSchema } from "./backup";

const models = Prisma.dmmf.datamodel.models;

describe("BACKUP_TABLES", () => {
  it("covers every model that holds user data", () => {
    const withUserData = models.filter((m) => m.fields.some((f) => f.name === "userId")).map((m) => m.name);
    expect(BACKUP_TABLES.map((t) => t.model).sort()).toEqual(withUserData.sort());
  });

  it("declares every foreign key, with parents listed before children", () => {
    // Read from the schema file: the generated client leaves relation details out at runtime.
    const schema = readFileSync("prisma/schema.prisma", "utf8");
    BACKUP_TABLES.forEach((table, index) => {
      const body = schema.match(new RegExp(`^model ${table.model} \\{([\\s\\S]*?)^\\}`, "m"))![1];
      const foreignKeys = [...body.matchAll(/^\s*\w+\s+(\w+)\??\s+@relation\(fields: \[(\w+)\]/gm)]
        .map(([, parent, field]) => [field, parent])
        .filter(([, parent]) => parent !== "User");
      const declared = Object.entries(table.parents ?? {}).map(([field, key]) => {
        const parentIndex = BACKUP_TABLES.findIndex((t) => t.key === key);
        expect(parentIndex).toBeGreaterThanOrEqual(0);
        expect(parentIndex).toBeLessThan(index);
        return [field, BACKUP_TABLES[parentIndex].model];
      });
      expect(declared.sort()).toEqual(foreignKeys.sort());
    });
  });

  it("covers every preference stored on the user", () => {
    const preferences = models.find((m) => m.name === "User")!.fields
      .filter((f) => f.kind === "scalar" && !["id", "email", "name", "createdAt"].includes(f.name))
      .map((f) => f.name);
    expect([...BACKUP_SETTINGS].sort()).toEqual(preferences.sort());
  });
});

describe("backupSchema", () => {
  it("accepts a backup made before some tables existed", () => {
    expect(backupSchema.safeParse({ exportedAt: "2026-01-01", categories: [{ id: "c1", name: "Casa" }] }).success).toBe(true);
  });

  it("rejects files that aren't a backup", () => {
    expect(backupSchema.safeParse({ hello: 1 }).success).toBe(false);
    expect(backupSchema.safeParse({ exportedAt: "2026-01-01", goals: [{ name: "no id" }] }).success).toBe(false);
  });
});
