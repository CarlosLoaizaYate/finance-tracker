"use client";

import { useState } from "react";
import {
  useCashAccounts,
  useAddCashAccount,
  useSaveCashBalance,
  useDeleteCashAccount,
  useDeleteCashBalance,
  type CashAccount,
} from "@/hooks/use-finance-data";
import { latestBalance } from "../net-worth";
import { formatCopInput, parse } from "@/lib/formatters";
import Money from "@/components/ui/money";
import { useTranslation } from "@/hooks/use-translation";

const input: React.CSSProperties = {
  width: "100%", padding: "6px 8px", borderRadius: 6, border: "1px solid #d1d5db", fontSize: 12, boxSizing: "border-box",
};
const primary: React.CSSProperties = {
  padding: "6px 14px", borderRadius: 8, border: "none", cursor: "pointer", background: "#7c3aed", color: "#fff", fontWeight: 600, fontSize: 12,
};
const secondary: React.CSSProperties = {
  padding: "6px 12px", borderRadius: 8, border: "1px solid #d1d5db", cursor: "pointer", background: "#fff", color: "#374151", fontWeight: 600, fontSize: 12,
};
const remove: React.CSSProperties = { background: "none", border: "none", cursor: "pointer", color: "#9ca3af", fontSize: 11 };

function todayLocal(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Bank accounts and cash. Balances are entered by hand, each with its date, so net worth has a
 * history to draw instead of only today's figure. */
export default function CashSection() {
  const { t } = useTranslation();
  const { data: accounts = [] } = useCashAccounts();
  const addAccount = useAddCashAccount();
  const [adding, setAdding] = useState(false);

  return (
    <div style={{ background: "#fff", borderRadius: 12, padding: 16, boxShadow: "0 1px 4px #0001", marginBottom: 16 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
        <h3 style={{ margin: 0, fontSize: 14, fontWeight: 700 }}>{t("summary.cashTitle")}</h3>
        {!adding && <button onClick={() => setAdding(true)} style={primary}>{t("summary.addCashAccount")}</button>}
      </div>

      {adding && (
        <BalanceForm
          withName loading={addAccount.isPending} onCancel={() => setAdding(false)}
          onSave={(data) => addAccount.mutate(data, { onSuccess: () => setAdding(false) })}
        />
      )}

      {accounts.length === 0 && !adding && (
        <div style={{ padding: "16px 0", textAlign: "center", color: "#9ca3af", fontSize: 13 }}>{t("summary.noCashYet")}</div>
      )}
      <div style={{ display: "grid", gap: 12 }}>
        {accounts.map((account) => <AccountRow key={account.id} account={account} />)}
      </div>
    </div>
  );
}

function AccountRow({ account }: { account: CashAccount }) {
  const { t, language } = useTranslation();
  const saveBalance = useSaveCashBalance();
  const deleteAccount = useDeleteCashAccount();
  const deleteBalance = useDeleteCashBalance();
  const [open, setOpen] = useState(false);
  const latest = latestBalance(account);
  const fmtDate = (iso: string) => new Date(iso).toLocaleDateString(language === "es" ? "es-CO" : "en-US",
    { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });

  return (
    <div style={{ border: "1px solid #e5e7eb", borderRadius: 10, padding: 12 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <span style={{ flex: 1, minWidth: 120, fontWeight: 700, fontSize: 13, color: "#1f2937" }}>{account.name}</span>
        <span style={{ textAlign: "right" }}>
          <div style={{ fontWeight: 700, fontSize: 14 }}>{latest ? <Money amount={latest.balance} /> : "—"}</div>
          {latest && <div style={{ fontSize: 10, color: "#9ca3af" }}>{fmtDate(latest.date)}</div>}
        </span>
        <button onClick={() => setOpen(!open)} aria-expanded={open} style={secondary}>
          {open ? t("common.close") : t("summary.updateBalance")}
        </button>
        <button
          onClick={() => { if (confirm(t("summary.confirmDeleteCash", { name: account.name }))) deleteAccount.mutate(account.id); }}
          aria-label={t("summary.deleteCash", { name: account.name })} style={remove}
        >✕</button>
      </div>

      {open && (
        <div style={{ marginTop: 12 }}>
          <BalanceForm
            loading={saveBalance.isPending} onCancel={() => setOpen(false)}
            onSave={({ balance, date }) => saveBalance.mutate({ accountId: account.id, balance, date }, { onSuccess: () => setOpen(false) })}
          />
          {account.balances.map((b) => (
            <div key={b.id} style={{ display: "flex", gap: 12, fontSize: 12, padding: "3px 0", color: "#6b7280" }}>
              <span style={{ flex: 1 }}>{fmtDate(b.date)}</span>
              <Money amount={b.balance} />
              <button
                onClick={() => { if (confirm(t("summary.confirmDeleteBalance", { date: fmtDate(b.date) }))) deleteBalance.mutate(b.id); }}
                aria-label={t("summary.deleteBalance", { date: fmtDate(b.date) })} style={remove}
              >✕</button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function BalanceForm({ withName = false, loading, onSave, onCancel }: {
  withName?: boolean;
  loading: boolean;
  onSave: (data: { name: string; balance: number; date: string }) => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const [name, setName] = useState("");
  const [balance, setBalance] = useState("");
  const [date, setDate] = useState(todayLocal);
  // An empty field isn't a balance of 0, which is valid (an emptied account).
  const valid = /\d/.test(balance) && date !== "" && date <= todayLocal() && (!withName || name.trim() !== "");
  const field: React.CSSProperties = { flex: 1, minWidth: 130, fontSize: 11, color: "#6b7280" };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) onSave({ name: name.trim(), balance: Math.round(parse(balance)), date });
      }}
      style={{ background: "#f9fafb", border: "1px solid #e5e7eb", borderRadius: 8, padding: 12, marginBottom: 12 }}
    >
      <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginBottom: 10 }}>
        {withName && (
          <label style={field}>{t("summary.cashNameLabel")}
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder={t("summary.cashNamePlaceholder")} style={input} />
          </label>
        )}
        <label style={field}>{t("summary.cashBalanceLabel")}
          <input value={balance} onChange={(e) => setBalance(formatCopInput(e.target.value))} inputMode="decimal" placeholder="1.500.000" style={input} />
        </label>
        <label style={field}>{t("summary.cashDateLabel")}
          <input type="date" value={date} max={todayLocal()} onChange={(e) => setDate(e.target.value)} style={input} />
        </label>
      </div>
      <div style={{ display: "flex", gap: 8 }}>
        <button type="submit" disabled={loading || !valid} style={{ ...primary, opacity: loading || !valid ? 0.6 : 1 }}>
          {loading ? t("summary.saving") : t("summary.save")}
        </button>
        <button type="button" onClick={onCancel} style={secondary}>{t("summary.cancel")}</button>
      </div>
    </form>
  );
}
