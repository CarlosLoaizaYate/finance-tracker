"use client";

import {
  useCardInstallments, useExpenseItems, useExpenseRecordsRange, useFixedDepositGroups, useIncomeSources,
  effectiveIncomeAmount,
} from "@/hooks/use-finance-data";
import { useDashboardStore } from "@/stores/dashboard-store";
import { MONTHS } from "@/lib/constants";
import { fmt } from "@/lib/formatters";
import Kpi from "@/components/ui/kpi";
import Money from "@/components/ui/money";
import { useTranslation } from "@/hooks/use-translation";
import { buildAlerts, projectMonth, type Alert } from "../outlook";

const COLORS = {
  urgent: { background: "#fee2e2", color: "#991b1b" },
  notice: { background: "#fef3c7", color: "#92400e" },
};

/** What needs attention today and how this month is heading. Always about the current month,
 * whatever range is selected in the summary. */
export default function OutlookSection() {
  const { t } = useTranslation();
  const { setTab, setExpenseMonth, setExpenseYear } = useDashboardStore();
  const today = new Date();
  const [year, month] = [today.getFullYear(), today.getMonth()];
  const from = new Date(year, month - 3, 1);

  const { data: records } = useExpenseRecordsRange(from.getMonth(), from.getFullYear(), month, year);
  const { data: items } = useExpenseItems();
  const { data: deposits } = useFixedDepositGroups();
  const { data: installments } = useCardInstallments();
  const { data: incomeSources = [] } = useIncomeSources();

  // With partial data every important payment would look unpaid.
  if (!records || !items || !deposits || !installments) return null;

  const alerts = buildAlerts({ today, deposits, items, records });
  const projection = projectMonth({ today, items, records, installments });
  if (alerts.length === 0 && !projection) return null;

  const income = incomeSources.reduce((sum, source) => sum + effectiveIncomeAmount(source, month, year), 0);
  const left = projection ? income - projection.projected : 0;

  function open(alert: Alert) {
    if (alert.kind === "cdt") return setTab("investments");
    setExpenseMonth(month);
    setExpenseYear(year);
    setTab("expenses");
  }

  function describe(alert: Alert): { text: string; urgent: boolean } {
    if (alert.kind === "cdt") {
      const key = alert.days < 0 ? "summary.alertCdtPast" : alert.days === 0 ? "summary.alertCdtToday" : "summary.alertCdtSoon";
      return { text: t(key, { name: alert.name, days: Math.abs(alert.days) }), urgent: alert.days <= 0 };
    }
    if (alert.kind === "payment") {
      return { text: t(alert.overdue ? "summary.alertPaymentLate" : "summary.alertPaymentDue", { name: alert.name, day: alert.day }), urgent: alert.overdue };
    }
    return { text: t("summary.alertBudget", { name: alert.name, spent: fmt(alert.spent), budget: fmt(alert.budget) }), urgent: true };
  }

  return (
    <div style={{ background: "#fff", borderRadius: 12, padding: 16, boxShadow: "0 1px 4px #0001", marginBottom: 16 }}>
      <h3 style={{ margin: "0 0 12px", fontSize: 14, fontWeight: 700 }}>{t("summary.outlookTitle", { month: MONTHS[month] })}</h3>
      {projection && (
        <>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            <Kpi title={t("summary.spentSoFar")} value={<Money amount={projection.spent} />} color="#6366f1" />
            <Kpi title={t("summary.projectedSpend")} value={<Money amount={projection.projected} />} color="#f59e0b" />
            {income > 0 && <Kpi title={t("summary.projectedLeft")} value={<Money amount={left} />} color={left >= 0 ? "#059669" : "#dc2626"} />}
          </div>
          <p style={{ margin: "8px 0 0", fontSize: 11, color: "#9ca3af" }}>
            {t(projection.monthsUsed === 1 ? "summary.projectionBasisOne" : "summary.projectionBasis", { count: projection.monthsUsed })}
          </p>
        </>
      )}
      {alerts.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: projection ? 12 : 0 }}>
          {alerts.map((alert, i) => {
            const { text, urgent } = describe(alert);
            return (
              <button key={i} onClick={() => open(alert)}
                style={{ ...(urgent ? COLORS.urgent : COLORS.notice), border: "none", borderRadius: 8, padding: "6px 12px", fontSize: 12, fontWeight: 600, cursor: "pointer", textAlign: "left" }}>
                {text}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
