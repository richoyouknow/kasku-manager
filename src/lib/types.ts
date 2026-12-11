export type WalletType = "cash" | "bank" | "ewallet" | "credit";
export type CategoryType = "income" | "expense";
export type TransactionType = "income" | "expense" | "transfer";
export type TransactionSource =
  | "manual"
  | "receipt_scan"
  | "notification"
  | "recurring";

export interface SplitItemDTO {
  name: string;
  amount: number;
  categoryId?: string | null;
  categoryName?: string | null;
}

export interface WalletDTO {
  id: string;
  name: string;
  type: WalletType;
  balance: number;
  notifKeywords: string[];
  includeInTotal: boolean;
  isArchived: boolean;
  transactionCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface CategoryDTO {
  id: string;
  name: string;
  type: CategoryType;
  icon: string;
  color: string;
  monthlyBudget: number | null;
  isArchived: boolean;
  transactionCount?: number;
  createdAt: string;
}

export interface TransactionDTO {
  id: string;
  walletId: string;
  walletName: string;
  walletType: string;
  targetWalletId: string | null;
  targetWalletName: string | null;
  categoryId: string | null;
  categoryName: string | null;
  categoryIcon: string | null;
  categoryColor: string | null;
  type: TransactionType;
  amount: number;
  adminFee: number;
  title: string;
  notes: string | null;
  items: SplitItemDTO[];
  source: TransactionSource;
  status: string;
  transactionDate: string;
  createdAt: string;
  updatedAt: string;
}

export interface DashboardCashFlowPointDTO {
  key: string;
  label: string;
  fullLabel: string;
  income: number;
  expense: number;
  net: number;
  transactionCount: number;
  startDay?: number;
  endDay?: number;
}

export interface DashboardWalletSliceDTO {
  id: string;
  name: string;
  type: WalletType;
  balance: number;
  percentage: number;
  color: string;
}

export interface DashboardInsightDTO {
  id: string;
  text: string;
  actionLabel: string;
  actionHref: string;
  tone: "neutral" | "warning" | "positive";
}

export interface DashboardDTO {
  monthKey: string;
  monthLabel: string;
  todayLabel: string;
  totalBalance: number;
  excludedBalance: number;
  allocatedBalance: number;
  freeBalance: number;
  activeGoalsCount: number;
  autoProcessedRecurringCount: number;
  monthlyIncome: number;
  monthlyExpense: number;
  monthlyTransferAdminFees: number;
  monthlyNet: number;
  monthlyTransactionCount: number;
  previousMonthLabel: string;
  previousMonthlyIncome: number;
  previousMonthlyExpense: number;
  incomeChangePct: number | null;
  expenseChangePct: number | null;
  savingsRate: number | null;
  previousSavingsRate: number | null;
  savingsRateDiff: number | null;
  cashFlow12Months: DashboardCashFlowPointDTO[];
  cashFlowWeekly: DashboardCashFlowPointDTO[];
  cashFlowDaily: DashboardCashFlowPointDTO[];
  expenseByCategory: ReportCategorySliceDTO[];
  walletAllocation: DashboardWalletSliceDTO[];
  insights: DashboardInsightDTO[];
  wallets: WalletDTO[];
  recentTransactions: TransactionDTO[];
}

export interface BudgetItemDTO {
  categoryId: string;
  name: string;
  icon: string;
  color: string;
  monthlyBudget: number | null;
  spent: number;
  remaining: number | null;
  overAmount: number;
  percentage: number | null;
  status: "safe" | "warning" | "over" | "unset";
}

export interface BudgetsResponseDTO {
  monthKey: string;
  monthLabel: string;
  totalBudget: number;
  totalSpentBudgeted: number;
  totalSpentAll: number;
  safeCount: number;
  warningCount: number;
  overCount: number;
  items: BudgetItemDTO[];
}

export type DebtType = "payable" | "receivable";
export type DebtStatus = "unpaid" | "partial" | "paid";

export interface DebtPaymentDTO {
  id: string;
  debtId: string;
  transactionId: string | null;
  walletName: string | null;
  amount: number;
  paymentDate: string;
  notes: string | null;
  createdAt: string;
}

export interface DebtRecordDTO {
  id: string;
  personName: string;
  type: DebtType;
  totalAmount: number;
  paidAmount: number;
  remainingAmount: number;
  dueDate: string | null;
  notes: string | null;
  status: DebtStatus;
  payments: DebtPaymentDTO[];
  createdAt: string;
  updatedAt: string;
}

export type RecurringFrequency = "daily" | "weekly" | "monthly" | "yearly";

export interface RecurringTransactionDTO {
  id: string;
  walletId: string;
  walletName: string;
  categoryId: string | null;
  categoryName: string | null;
  categoryIcon: string | null;
  type: "income" | "expense";
  amount: number;
  title: string;
  frequency: RecurringFrequency;
  nextRunDate: string;
  lastProcessedKey: string | null;
  isActive: boolean;
  isDueToday: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SavingsGoalDTO {
  id: string;
  walletId: string | null;
  walletName: string | null;
  walletIncludeInTotal: boolean | null;
  name: string;
  targetAmount: number;
  currentAmount: number;
  remainingAmount: number;
  percentage: number;
  deadline: string | null;
  estimatedMonthlyDeposit: number | null;
  monthsRemaining: number | null;
  icon: string;
  color: string;
  createdAt: string;
  updatedAt: string;
}

export interface ReportCategorySliceDTO {
  categoryId: string | null;
  name: string;
  color: string;
  amount: number;
  percentage: number;
}

export interface ReportMonthPointDTO {
  monthKey: string;
  shortLabel: string;
  fullLabel: string;
  income: number;
  expense: number;
  net: number;
}

export interface ReportsResponseDTO {
  monthKey: string;
  monthLabel: string;
  previousMonthKey: string;
  previousMonthLabel: string;
  currentIncome: number;
  currentExpense: number;
  currentNet: number;
  previousIncome: number;
  previousExpense: number;
  expenseDiffAmount: number;
  expenseDiffPercent: number | null;
  incomeDiffAmount: number;
  incomeDiffPercent: number | null;
  expenseByCategory: ReportCategorySliceDTO[];
  sixMonthSeries: ReportMonthPointDTO[];
}

export function parseNotifKeywords(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.map((v) => String(v).trim()).filter(Boolean);
    }
    return [];
  } catch {
    return raw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  }
}

export function parseSplitItems(raw: string | null | undefined): SplitItemDTO[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item) => ({
        name: String(item?.name ?? "").trim(),
        amount: Number(item?.amount ?? 0),
        categoryId: item?.categoryId ? String(item.categoryId) : null,
        categoryName: item?.categoryName ? String(item.categoryName) : null,
      }))
      .filter((item) => item.name.length > 0 && Number.isFinite(item.amount));
  } catch {
    return [];
  }
}
