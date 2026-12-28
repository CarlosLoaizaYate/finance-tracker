import { z } from "zod";
import type { Prisma } from "@prisma/client";

type Row = Record<string, unknown> & { id: string };

interface BackupTable {
  /** Key in the backup file. */
  key: string;
  /** Prisma model name; its client delegate is the same name with a lowercase first letter. */
  model: Prisma.ModelName;
  /** Foreign keys to other backed-up tables (field → key), which must come earlier in the list. */
  parents?: Record<string, string>;
  /** `name` is unique per user, so a row with the same name is the same thing under another id. */
  uniqueName?: boolean;
}

/** Every table with user data, parents before children. Export and restore both read this list, and
 * backup.test.ts fails if a model with a userId is missing from it. */
export const BACKUP_TABLES: BackupTable[] = [
  { key: "categories", model: "Category", uniqueName: true },
  { key: "investmentTypes", model: "InvestmentType", uniqueName: true },
  { key: "incomeSources", model: "IncomeSource", uniqueName: true },
  { key: "expenseItems", model: "ExpenseItem", parents: { categoryId: "categories" } },
  { key: "expenseRecords", model: "ExpenseRecord", parents: { itemId: "expenseItems" } },
  { key: "budgetHistory", model: "BudgetHistory", parents: { itemId: "expenseItems" } },
  { key: "cardInstallments", model: "CardInstallment", parents: { categoryId: "categories" } },
  { key: "incomeHistory", model: "IncomeHistory", parents: { sourceId: "incomeSources" } },
  { key: "stocks", model: "Stock", parents: { typeId: "investmentTypes" } },
  { key: "stockTransactions", model: "StockTransaction", parents: { investmentId: "stocks" } },
  { key: "stockSales", model: "StockSale", parents: { investmentId: "stocks" } },
  { key: "stockPriceSnapshots", model: "StockPriceSnapshot", parents: { investmentId: "stocks" } },
  { key: "funds", model: "Fund", parents: { typeId: "investmentTypes" } },
  { key: "fundSnapshots", model: "FundSnapshot", parents: { fundId: "funds" } },
  { key: "fixedDepositGroups", model: "FixedDepositGroup" },
  { key: "fixedDeposits", model: "FixedDeposit", parents: { groupId: "fixedDepositGroups" } },
  { key: "fixedDepositSnapshots", model: "FixedDepositSnapshot", parents: { depositId: "fixedDeposits" } },
  { key: "usdwPurchases", model: "UsdwPurchase" },
  { key: "usdwSales", model: "UsdwSale" },
  { key: "btcPurchases", model: "BtcPurchase" },
  { key: "solPurchases", model: "SolPurchase" },
  { key: "btcSales", model: "BtcSale" },
  { key: "solSales", model: "SolSale" },
  { key: "cryptoSnapshots", model: "CryptoSnapshot" },
  { key: "mortgages", model: "Mortgage" },
  { key: "mortgagePayments", model: "MortgagePayment", parents: { mortgageId: "mortgages" } },
  { key: "goals", model: "Goal" },
  { key: "cashAccounts", model: "CashAccount" },
  { key: "cashBalances", model: "CashBalance", parents: { accountId: "cashAccounts" } },
];

/** Preferences stored on the User row itself. */
export const BACKUP_SETTINGS = [
  "cryptoSellCommission",
  "cryptoCommissionRate",
  "cryptoUsdwSellCommission",
  "cryptoBtcSellCommission",
  "cryptoSolSellCommission",
  "btcTargetGrowthPct",
  "solTargetGrowthPct",
] as const;

interface Delegate {
  findMany(args: object): Promise<Row[]>;
  createMany(args: object): Promise<{ count: number }>;
}

function delegate(db: Prisma.TransactionClient, model: Prisma.ModelName): Delegate {
  const name = model[0].toLowerCase() + model.slice(1);
  return (db as unknown as Record<string, Delegate>)[name];
}

export async function readBackupTables(db: Prisma.TransactionClient, userId: string) {
  const rows = await Promise.all(
    BACKUP_TABLES.map((table) => delegate(db, table.model).findMany({ where: { userId } }))
  );
  return Object.fromEntries(BACKUP_TABLES.map((table, i) => [table.key, rows[i]]));
}

const rowsSchema = z.array(z.looseObject({ id: z.string().min(1) }));

/** Tables are optional so that backups made before a table existed can still be restored. */
export const backupSchema = z.object({
  exportedAt: z.string(),
  settings: z.partialRecord(z.enum(BACKUP_SETTINGS), z.number().nullable()).optional(),
  ...Object.fromEntries(BACKUP_TABLES.map((table) => [table.key, rowsSchema.optional()])),
});

export type Backup = z.infer<typeof backupSchema>;

/** Adds back whatever the backup has and the account doesn't. Never updates or deletes a row, so
 * it is safe to run on an account that already has data, or twice. Call it inside a transaction. */
export async function restoreBackup(db: Prisma.TransactionClient, userId: string, backup: Backup) {
  const tables = backup as unknown as Record<string, Row[] | undefined>;
  // Per table: id in the backup → id in the database, only for rows this user owns.
  const idMaps: Record<string, Map<string, string>> = {};
  let restored = 0;
  let skipped = 0;
  let accountWasEmpty = true;

  for (const table of BACKUP_TABLES) {
    const model = delegate(db, table.model);
    const rows = tables[table.key] ?? [];
    const existing = await model.findMany({ where: { userId } });
    if (existing.length > 0) accountWasEmpty = false;

    const existingIds = new Set(existing.map((row) => row.id));
    const idByName = new Map(table.uniqueName ? existing.map((row) => [row.name, row.id]) : []);
    const idMap = new Map<string, string>();
    const toCreate: Row[] = [];

    for (const row of rows) {
      const sameRow = existingIds.has(row.id) ? row.id : idByName.get(row.name);
      if (sameRow) {
        idMap.set(row.id, sameRow);
        continue;
      }
      const data: Row = { ...row, userId };
      let parentsFound = true;
      for (const [field, parentKey] of Object.entries(table.parents ?? {})) {
        if (row[field] == null) continue;
        const parentId = idMaps[parentKey].get(String(row[field]));
        if (parentId) data[field] = parentId;
        else parentsFound = false;
      }
      if (parentsFound) toCreate.push(data);
    }

    let created = 0;
    if (toCreate.length > 0) {
      created = (await model.createMany({ data: toCreate, skipDuplicates: true })).count;
      // Read back rather than trusting the file: skipDuplicates also skips an id that belongs to
      // another user, and nothing may be attached to that row.
      const owned = await model.findMany({
        where: { userId, id: { in: toCreate.map((row) => row.id) } },
        select: { id: true },
      });
      owned.forEach((row) => idMap.set(row.id, row.id));
    }
    idMaps[table.key] = idMap;
    restored += created;
    skipped += rows.length - created;
  }

  // Preferences have no "missing" state, so they're only restored where they can't overwrite a choice.
  if (accountWasEmpty && backup.settings) {
    // null is only valid for the two growth targets; dropping it leaves the column's default.
    const data = Object.fromEntries(Object.entries(backup.settings).filter(([, value]) => value != null));
    if (Object.keys(data).length > 0) await db.user.update({ where: { id: userId }, data });
  }

  return { restored, skipped };
}
