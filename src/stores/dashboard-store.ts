import { create } from "zustand";
import { lastMonthOf } from "@/lib/years";

export type TabName = "summary" | "expenses" | "investments" | "debts" | "settings";

interface DashboardState {
  // Current tab
  tab: TabName;
  setTab: (tab: TabName) => void;

  // Year
  year: number;
  setYear: (year: number) => void;

  // Year and month range in the summary tab. Kept apart from `year` so looking back at a past
  // year there does not change the year other tabs work with.
  summaryYear: number;
  setSummaryYear: (y: number) => void;
  monthFrom: number;
  monthTo: number;
  setMonthFrom: (m: number) => void;
  setMonthTo: (m: number) => void;

  // Active month in investments tab
  investmentMonth: number;
  setInvestmentMonth: (m: number) => void;

  // Active month/year in expenses tab
  expenseMonth: number;
  expenseYear: number;
  setExpenseMonth: (m: number) => void;
  setExpenseYear:  (y: number) => void;
}

const currentYear = new Date().getFullYear();
const currentMonth = new Date().getMonth();

export const useDashboardStore = create<DashboardState>((set) => ({
  tab: "summary",
  setTab: (tab) => set({ tab }),

  year: currentYear,
  setYear: (year) => set({ year }),

  summaryYear: currentYear,
  setSummaryYear: (summaryYear) =>
    set({ summaryYear, monthFrom: 0, monthTo: lastMonthOf(summaryYear) }),

  monthFrom: 0, // Jan
  monthTo: lastMonthOf(currentYear),
  setMonthFrom: (monthFrom) => set({ monthFrom }),
  setMonthTo: (monthTo) => set({ monthTo }),

  investmentMonth: currentMonth,
  setInvestmentMonth: (investmentMonth) => set({ investmentMonth }),

  expenseMonth: currentMonth,
  expenseYear:  currentYear,
  setExpenseMonth: (expenseMonth) => set({ expenseMonth }),
  setExpenseYear:  (expenseYear)  => set({ expenseYear }),
}));
