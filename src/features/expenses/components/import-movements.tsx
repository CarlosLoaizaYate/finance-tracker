"use client";

import { useMemo, useRef, useState } from "react";
import {
  useExpenseRecordsRange, useImportExpenseRecords,
  type Category, type ExpenseItem, type ExpenseRecord,
} from "@/hooks/use-finance-data";
import { findRecorded, parseMovements, suggestItem, type Movement, type ParsedMovements } from "@/lib/bank-movements";
import Money from "@/components/ui/money";
import { useTranslation } from "@/hooks/use-translation";

const primary: React.CSSProperties = {
  padding: "8px 16px", borderRadius: 8, border: "none", cursor: "pointer", background: "#6366f1", color: "#fff", fontWeight: 600, fontSize: 13,
};
const secondary: React.CSSProperties = {
  padding: "8px 16px", borderRadius: 8, border: "1px solid #d1d5db", cursor: "pointer", background: "#fff", color: "#374151", fontWeight: 600, fontSize: 13,
};
const cell: React.CSSProperties = { padding: "6px 8px", fontSize: 12, textAlign: "left", verticalAlign: "top" };

interface Props { items: ExpenseItem[]; catById: Record<string, Category> }

/** Imports the expenses of a bank or card statement. Nothing is saved until the user has reviewed
 * the list, where movements that are already recorded start out unselected. */
export default function ImportMovements({ items, catById }: Props) {
  const { t } = useTranslation();
  const fileRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [parsed, setParsed] = useState<ParsedMovements | null>(null);
  const [failed, setFailed] = useState(false);
  const [savedCount, setSavedCount] = useState<number | null>(null);

  function read(content: string) {
    const result = parseMovements(content);
    setFailed(result.expenses.length === 0);
    setParsed(result.expenses.length > 0 ? result : null);
  }

  async function readFile(file: File) {
    const bytes = await file.arrayBuffer();
    let content: string;
    try {
      content = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      content = new TextDecoder("windows-1252").decode(bytes); // what Excel and many banks write
    }
    read(content);
  }

  function close() {
    setOpen(false); setText(""); setParsed(null); setFailed(false);
  }

  if (!open) {
    return (
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 14 }}>
        <button onClick={() => { setOpen(true); setSavedCount(null); }} style={secondary}>{t("expenses.importOpen")}</button>
        {savedCount !== null && <span role="status" style={{ fontSize: 13, color: "#065f46" }}>{t("expenses.importDone", { count: savedCount })}</span>}
      </div>
    );
  }

  return (
    <div style={{ background: "#fff", borderRadius: 12, padding: 16, boxShadow: "0 1px 4px #0001", marginBottom: 14 }}>
      <h3 style={{ margin: "0 0 8px", fontSize: 14, fontWeight: 700 }}>{t("expenses.importTitle")}</h3>
      {parsed ? (
        <Review parsed={parsed} items={items} catById={catById} onBack={() => setParsed(null)}
          onSaved={(count) => { close(); setSavedCount(count); }} />
      ) : (
        <>
          <label style={{ fontSize: 12, color: "#6b7280" }}>{t("expenses.importHelp")}
            <textarea value={text} onChange={(e) => setText(e.target.value)} rows={6}
              placeholder={t("expenses.importPlaceholder")}
              style={{ display: "block", width: "100%", boxSizing: "border-box", margin: "8px 0", padding: 8, borderRadius: 8, border: "1px solid #d1d5db", fontSize: 12, fontFamily: "monospace" }} />
          </label>
          {failed && <div role="alert" style={{ color: "#dc2626", fontSize: 12, marginBottom: 8 }}>{t("expenses.importFailed")}</div>}
          <input ref={fileRef} type="file" accept=".csv,.txt,.tsv,text/csv,text/plain" style={{ display: "none" }}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = ""; // so picking the same file again still fires onChange
              if (file) readFile(file);
            }} />
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button onClick={() => read(text)} disabled={!text.trim()} style={{ ...primary, opacity: text.trim() ? 1 : 0.6 }}>{t("expenses.importReview")}</button>
            <button onClick={() => fileRef.current?.click()} style={secondary}>{t("expenses.importFile")}</button>
            <button onClick={close} style={secondary}>{t("expenses.cancel")}</button>
          </div>
        </>
      )}
    </div>
  );
}

function Review({ parsed, onBack, ...props }: Props & { parsed: ParsedMovements; onBack: () => void; onSaved: (count: number) => void }) {
  const { t } = useTranslation();
  // Far enough back to learn from how earlier expenses were filed, and one month past the last
  // movement so repeats are also found across a change of month.
  const dates = parsed.expenses.map((m) => m.date).sort();
  const from = monthsFrom(dates[0], -6);
  const to = monthsFrom(dates[dates.length - 1], 1);
  const { data, isFetchedAfterMount, isError, refetch } = useExpenseRecordsRange(
    from.month, from.year, to.month, to.year, { refetchOnMount: "always" });

  // Repeats can only be told apart against fresh records: a cached copy may predate the last
  // import. Once they arrive they're kept, so later refreshes don't restart the review.
  const [records, setRecords] = useState<ExpenseRecord[] | null>(null);
  if (!records && data && isFetchedAfterMount && !isError) setRecords(data);
  if (!records) {
    return (
      <div style={{ fontSize: 13, color: "#6b7280" }}>
        <p>{isError ? t("expenses.importCheckFailed") : t("common.loading")}</p>
        <div style={{ display: "flex", gap: 8 }}>
          {isError && <button onClick={() => refetch()} style={primary}>{t("common.retry")}</button>}
          <button onClick={onBack} style={secondary}>{t("expenses.importBack")}</button>
        </div>
      </div>
    );
  }
  return <ReviewTable parsed={parsed} records={records} onBack={onBack} {...props} />;
}

function monthsFrom(iso: string, offset: number) {
  const [year, month] = iso.split("-").map(Number);
  const abs = year * 12 + (month - 1) + offset;
  return { year: Math.floor(abs / 12), month: abs % 12 };
}

function ReviewTable({ parsed, records, items, catById, onBack, onSaved }: Props & {
  parsed: ParsedMovements; records: ExpenseRecord[]; onBack: () => void; onSaved: (count: number) => void;
}) {
  const { t } = useTranslation();
  const importMut = useImportExpenseRecords();
  const [paidWithCard, setPaidWithCard] = useState(false);
  // Computed once: a background refresh of the records must not undo what the user has reviewed.
  const [recorded] = useState(() => findRecorded(parsed.expenses, records));
  const [rows, setRows] = useState(() => parsed.expenses.map((movement, i) => ({
    movement, selected: recorded[i] === null, itemId: suggestItem(movement.description, items, records) ?? "",
  })));

  const itemName = (id: string) => items.find((item) => item.id === id)?.name ?? "—";
  const groups = useMemo(() => {
    const byCategory: Record<string, ExpenseItem[]> = {};
    items.forEach((item) => (byCategory[item.categoryId] ??= []).push(item));
    return Object.entries(byCategory).map(([id, list]) => ({ name: catById[id]?.name ?? "—", items: list }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [items, catById]);

  const chosen = rows.filter((row) => row.selected);
  const missingItem = chosen.filter((row) => !row.itemId).length;
  const canSave = chosen.length > 0 && missingItem === 0 && !importMut.isPending;

  function chooseItem(index: number, itemId: string) {
    // The same shop usually appears several times: fill in the others that are still empty.
    const { description } = rows[index].movement;
    setRows(rows.map((row, i) => (i === index || (!row.itemId && row.movement.description === description) ? { ...row, itemId } : row)));
  }

  function save() {
    importMut.mutate(chosen.map(({ movement, itemId }) => toRecord(movement, itemId, paidWithCard)), {
      onSuccess: ({ created }) => onSaved(created),
    });
  }

  return (
    <>
      <p style={{ margin: "0 0 8px", fontSize: 12, color: "#6b7280" }}>
        {t("expenses.importFound", { count: rows.length, repeated: recorded.filter(Boolean).length })}
        {parsed.incomeCount > 0 && ` ${t("expenses.importIncomeSkipped", { count: parsed.incomeCount })}`}
      </p>
      {parsed.unreadable.length > 0 && (
        <details style={{ fontSize: 12, color: "#92400e", marginBottom: 8 }}>
          <summary>{t("expenses.importUnreadable", { count: parsed.unreadable.length })}</summary>
          {parsed.unreadable.map((line, i) => <div key={i} style={{ fontFamily: "monospace" }}>{line}</div>)}
        </details>
      )}
      <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, marginBottom: 8 }}>
        <input type="checkbox" checked={paidWithCard} onChange={(e) => setPaidWithCard(e.target.checked)} />
        {t("expenses.importPaidWithCard")}
      </label>
      <div style={{ overflow: "auto", maxHeight: 420, border: "1px solid #e5e7eb", borderRadius: 8 }}>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr style={{ background: "#f9fafb", color: "#6b7280" }}>
              {["", t("expenses.importColDate"), t("expenses.description"), t("expenses.amount"), t("expenses.importColItem")].map((h, i) => <th key={i} style={cell}>{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ movement, selected, itemId }, i) => {
              const match = recorded[i];
              return (
                <tr key={i} style={{ borderTop: "1px solid #f3f4f6", color: selected ? "#111827" : "#9ca3af" }}>
                  <td style={cell}>
                    <input type="checkbox" checked={selected} aria-label={`${movement.description} ${movement.amount}`}
                      onChange={(e) => setRows(rows.map((row, j) => (j === i ? { ...row, selected: e.target.checked } : row)))} />
                  </td>
                  <td style={{ ...cell, whiteSpace: "nowrap" }}>{movement.date}</td>
                  <td style={cell}>
                    {movement.description || "—"}
                    {match && (
                      <div style={{ color: "#92400e", fontSize: 11 }}>
                        {t("expenses.importAlready", { name: match.comment ? `${itemName(match.itemId)} (${match.comment})` : itemName(match.itemId), day: match.day, month: match.month + 1 })}
                      </div>
                    )}
                  </td>
                  <td style={{ ...cell, whiteSpace: "nowrap" }}><Money amount={movement.amount} /></td>
                  <td style={cell}>
                    <select value={itemId} disabled={!selected} onChange={(e) => chooseItem(i, e.target.value)}
                      aria-label={t("expenses.importColItem")}
                      style={{ maxWidth: 220, padding: "4px 6px", borderRadius: 6, fontSize: 12, border: `1px solid ${selected && !itemId ? "#f59e0b" : "#d1d5db"}` }}>
                      <option value="">{t("expenses.importChooseItem")}</option>
                      {groups.map((group) => (
                        <optgroup key={group.name} label={group.name}>
                          {group.items.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                        </optgroup>
                      ))}
                    </select>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
        <button onClick={save} disabled={!canSave} style={{ ...primary, opacity: canSave ? 1 : 0.6 }}>
          {t("expenses.importSave", { count: chosen.length })}
        </button>
        <button onClick={onBack} disabled={importMut.isPending} style={secondary}>{t("expenses.importBack")}</button>
        {missingItem > 0 && <span style={{ fontSize: 12, color: "#92400e" }}>{t("expenses.importMissingItem", { count: missingItem })}</span>}
      </div>
    </>
  );
}

function toRecord(movement: Movement, itemId: string, paidWithCard: boolean) {
  const [year, month, day] = movement.date.split("-").map(Number);
  return { itemId, day, month: month - 1, year, realValue: movement.amount, comment: movement.description.slice(0, 500), paidWithCard };
}
