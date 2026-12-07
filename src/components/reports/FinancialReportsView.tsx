import React, { useState, useEffect, useMemo } from 'react';
import {
  BarChart3,
  FileSpreadsheet,
  Download,
  RefreshCw,
  Printer,
  Building2,
  CheckCircle2,
  AlertTriangle,
  Eye,
  EyeOff,
  Scale,
  TrendingUp,
  TrendingDown,
  Layers,
  ArrowUpRight,
  ShieldCheck,
  PiggyBank,
  Wallet,
  Coins,
  Calendar,
  RotateCcw
} from 'lucide-react';
import { ExcelGridTable, ExcelColumn } from '../common/ExcelGridTable';
import { api } from '../../services/api';
import { Branch } from '../../types';

interface FinancialReportsViewProps {
  branches?: Branch[];
  selectedBranchId?: string;
  onSelectBranch?: (id: string) => void;
  initialReportType?: FinancialReportType;
  onNavigateToReport?: (reportType: FinancialReportType) => void;
}

export type FinancialReportType = 'trial_balance' | 'balance_sheet' | 'income_statement' | 'cda_statutory';

const FINANCIAL_REPORT_LABELS: Record<FinancialReportType, string> = {
  trial_balance: 'Trial Balance Grid',
  balance_sheet: 'Statement of Financial Condition (Balance Sheet)',
  income_statement: 'Statement of Operations (Income Statement)',
  cda_statutory: 'CDA Statutory Reserve Allocation'
};

interface AccountingPeriodOption {
  id: string;
  name: string;
  start_date: string;
  end_date: string;
  status?: string;
  fiscal_year?: string | number;
  isConfigured?: boolean;
}

type PeriodFilterMode = 'all' | 'monthly' | 'yearly' | 'custom';

const buildCalendarMonthsForYear = (year: string): AccountingPeriodOption[] => {
  const yrNum = Number(year) || new Date().getFullYear();
  return Array.from({ length: 12 }, (_, idx) => {
    const monthNum = idx + 1;
    const mm = String(monthNum).padStart(2, '0');
    const lastDay = new Date(yrNum, monthNum, 0).getDate();
    const monthName = new Date(yrNum, idx, 1).toLocaleString('en-US', { month: 'long' });
    return {
      id: `cal_${yrNum}_${mm}`,
      name: `${monthName} ${yrNum}`,
      start_date: `${yrNum}-${mm}-01`,
      end_date: `${yrNum}-${mm}-${String(lastDay).padStart(2, '0')}`,
      status: 'Calendar',
      fiscal_year: String(yrNum),
      isConfigured: false,
    };
  });
};

export const FinancialReportsView: React.FC<FinancialReportsViewProps> = ({
  branches = [],
  selectedBranchId,
  onSelectBranch,
  initialReportType
}) => {
  const currentYearStr = String(new Date().getFullYear());
  const [reportType, setReportType] = useState<FinancialReportType>(initialReportType || 'trial_balance');
  const [selectedBranch, setSelectedBranch] = useState(selectedBranchId || 'all');
  const [showZeroBalances, setShowZeroBalances] = useState(false);

  // Accounting Period & Fiscal Year Filter State
  const [periods, setPeriods] = useState<AccountingPeriodOption[]>([]);
  const [periodMode, setPeriodMode] = useState<PeriodFilterMode>('all');
  const [selectedFiscalYear, setSelectedFiscalYear] = useState<string>(currentYearStr);
  const [selectedPeriodId, setSelectedPeriodId] = useState<string>('');
  const [customStartDate, setCustomStartDate] = useState<string>('');
  const [customEndDate, setCustomEndDate] = useState<string>('');

  const [data, setData] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    setReportType(initialReportType || 'trial_balance');
  }, [initialReportType]);

  useEffect(() => {
    if (selectedBranchId !== undefined) {
      setSelectedBranch(selectedBranchId);
    }
  }, [selectedBranchId]);

  useEffect(() => {
    let active = true;
    api
      .getAccountingPeriods()
      .then((res) => {
        if (!active) return;
        const rows = (res.data || []).map((p: any) => ({
          id: String(p.id),
          name: String(p.name || p.id),
          start_date: String(p.start_date || '').slice(0, 10),
          end_date: String(p.end_date || '').slice(0, 10),
          status: p.status || 'Open',
          fiscal_year: String(p.fiscal_year || (p.start_date ? p.start_date.slice(0, 4) : currentYearStr)),
          isConfigured: true,
        }));
        setPeriods(rows);
        if (rows.length > 0) {
          const latestYr = String(
            rows
              .map((r: AccountingPeriodOption) => Number(r.fiscal_year || currentYearStr))
              .sort((a: number, b: number) => b - a)[0]
          );
          setSelectedFiscalYear(latestYr);
          const openForYear = rows.find((r: AccountingPeriodOption) => String(r.fiscal_year) === latestYr && r.status === 'Open')
            || rows.find((r: AccountingPeriodOption) => String(r.fiscal_year) === latestYr)
            || rows[0];
          if (openForYear) {
            setSelectedPeriodId(openForYear.id);
          }
        }
      })
      .catch(() => {
        // Fallback handled gracefully by buildCalendarMonthsForYear
      });
    return () => {
      active = false;
    };
  }, [currentYearStr]);

  const availableFiscalYears = useMemo(() => {
    const yrSet = new Set<string>();
    const cur = new Date().getFullYear();
    for (let y = cur; y >= cur - 4; y--) {
      yrSet.add(String(y));
    }
    periods.forEach((p) => {
      const y = String(p.fiscal_year || (p.start_date ? p.start_date.slice(0, 4) : '')).trim();
      if (y) yrSet.add(y);
    });
    return Array.from(yrSet).sort((a, b) => Number(b) - Number(a));
  }, [periods]);

  const monthlyOptionsForYear = useMemo(() => {
    const configuredForYear = periods
      .filter((p) => String(p.fiscal_year || (p.start_date ? p.start_date.slice(0, 4) : '')) === selectedFiscalYear)
      .sort((a, b) => a.start_date.localeCompare(b.start_date));
    if (configuredForYear.length > 0) {
      return configuredForYear;
    }
    return buildCalendarMonthsForYear(selectedFiscalYear);
  }, [periods, selectedFiscalYear]);

  const activeMonthlyPeriod = useMemo(() => {
    if (periodMode !== 'monthly') return null;
    return (
      monthlyOptionsForYear.find((p) => p.id === selectedPeriodId) ||
      monthlyOptionsForYear[0] ||
      null
    );
  }, [periodMode, monthlyOptionsForYear, selectedPeriodId]);

  const resolvedApiFilters = useMemo(() => {
    if (periodMode === 'monthly' && activeMonthlyPeriod) {
      return {
        period_id: activeMonthlyPeriod.isConfigured ? activeMonthlyPeriod.id : undefined,
        start_date: activeMonthlyPeriod.start_date,
        end_date: activeMonthlyPeriod.end_date,
      };
    }
    if (periodMode === 'yearly' && selectedFiscalYear) {
      return {
        fiscal_year: selectedFiscalYear,
        start_date: `${selectedFiscalYear}-01-01`,
        end_date: `${selectedFiscalYear}-12-31`,
      };
    }
    if (periodMode === 'custom') {
      return {
        start_date: customStartDate || undefined,
        end_date: customEndDate || undefined,
      };
    }
    return undefined;
  }, [periodMode, activeMonthlyPeriod, selectedFiscalYear, customStartDate, customEndDate]);

  const activePeriodLabel = useMemo(() => {
    if (periodMode === 'monthly' && activeMonthlyPeriod) {
      return `${activeMonthlyPeriod.name} (${activeMonthlyPeriod.start_date} to ${activeMonthlyPeriod.end_date})`;
    }
    if (periodMode === 'yearly') {
      return `Fiscal Year ${selectedFiscalYear} (${selectedFiscalYear}-01-01 to ${selectedFiscalYear}-12-31)`;
    }
    if (periodMode === 'custom') {
      if (customStartDate || customEndDate) {
        return `${customStartDate || 'Beginning'} to ${customEndDate || 'Present'}`;
      }
      return 'Custom Date Range';
    }
    return 'All Accounting Periods (Cumulative)';
  }, [periodMode, activeMonthlyPeriod, selectedFiscalYear, customStartDate, customEndDate]);

  const handlePeriodModeChange = (mode: PeriodFilterMode) => {
    setPeriodMode(mode);
    if (mode === 'monthly') {
      const stillValid = monthlyOptionsForYear.some((p) => p.id === selectedPeriodId);
      if (!stillValid && monthlyOptionsForYear.length > 0) {
        const openOrFirst = monthlyOptionsForYear.find((p) => p.status === 'Open') || monthlyOptionsForYear[0];
        setSelectedPeriodId(openOrFirst.id);
      }
    }
  };

  const handleFiscalYearChange = (newYear: string) => {
    setSelectedFiscalYear(newYear);
    if (periodMode === 'monthly') {
      const configured = periods
        .filter((p) => String(p.fiscal_year || (p.start_date ? p.start_date.slice(0, 4) : '')) === newYear)
        .sort((a, b) => a.start_date.localeCompare(b.start_date));
      const nextOpts = configured.length > 0 ? configured : buildCalendarMonthsForYear(newYear);
      const openOrFirst = nextOpts.find((p) => p.status === 'Open') || nextOpts[0];
      if (openOrFirst) setSelectedPeriodId(openOrFirst.id);
    }
  };

  const handleResetPeriodFilter = () => {
    setPeriodMode('all');
    setCustomStartDate('');
    setCustomEndDate('');
  };

  const handleBranchChange = (newBranchId: string) => {
    setSelectedBranch(newBranchId);
    if (onSelectBranch) {
      onSelectBranch(newBranchId);
    }
  };

  const loadReport = async () => {
    setIsLoading(true);
    try {
      const branchParam = selectedBranch !== 'all' ? selectedBranch : undefined;
      const res = await api.getFinancialReport(reportType, branchParam, resolvedApiFilters);
      setData(res.data);
    } catch (err) {
      console.error(err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadReport();
  }, [reportType, selectedBranch, resolvedApiFilters]);

  const formatMoney = (val: number) =>
    new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(val || 0);

  const activeBranchName = useMemo(() => {
    if (selectedBranch === 'all') return 'Consolidated (All Branches)';
    return branches.find(b => b.id === selectedBranch)?.name || 'Branch';
  }, [selectedBranch, branches]);

  const downloadStatementCSV = () => {
    if (!data) return;
    let csvContent = 'data:text/csv;charset=utf-8,';
    const branchName = activeBranchName;
    const filterNote = showZeroBalances ? 'Full Chart of Accounts (All Records)' : 'Active Accounts Only (Balances != 0)';

    if (reportType === 'trial_balance') {
      csvContent += `"Trial Balance - ${branchName}"\r\n`;
      csvContent += `"Accounting Period:","${activePeriodLabel}"\r\n`;
      csvContent += `"Filter View:","${filterNote}"\r\n`;
      csvContent += `"Generated:","${new Date().toLocaleString()}"\r\n\r\n`;
      csvContent += `"Account Code","Account Name","Classification","Debit","Credit"\r\n`;
      const rows = showZeroBalances ? (data.accounts || []) : (data.accounts || []).filter((a: any) => (a.debit || 0) > 0 || (a.credit || 0) > 0);
      rows.forEach((a: any) => {
        csvContent += `"${a.code}","${a.name}","${a.type}",${a.debit || 0},${a.credit || 0}\r\n`;
      });
      csvContent += `"TOTALS","","Balanced Equilibrium",${data.total_debit || 0},${data.total_credit || 0}\r\n`;
    } else if (reportType === 'balance_sheet') {
      csvContent += `"Statement of Financial Condition (Balance Sheet) - ${branchName}"\r\n`;
      csvContent += `"Accounting Period:","${activePeriodLabel}"\r\n`;
      csvContent += `"Filter View:","${filterNote}"\r\n`;
      csvContent += `"Generated:","${new Date().toLocaleString()}"\r\n\r\n`;
      csvContent += `"Category / Classification","Account Code","Account Name","Amount (PHP)"\r\n`;

      const filterItems = (items: any[]) => showZeroBalances ? (items || []) : (items || []).filter((i: any) => i.balance !== 0);

      const assets = filterItems(data.assets);
      assets.forEach((a: any) => {
        csvContent += `"Assets","${a.code || ''}","${a.name}",${a.balance || 0}\r\n`;
      });
      csvContent += `"Total Assets","","Total Assets",${data.total_assets || 0}\r\n\r\n`;

      const liab = filterItems(data.liabilities);
      liab.forEach((l: any) => {
        csvContent += `"Liabilities","${l.code || ''}","${l.name}",${l.balance || 0}\r\n`;
      });
      csvContent += `"Total Liabilities","","Total Liabilities",${data.total_liabilities || 0}\r\n\r\n`;

      const eq = filterItems(data.equity);
      eq.forEach((e: any) => {
        csvContent += `"Equity","${e.code || ''}","${e.name}",${e.balance || 0}\r\n`;
      });
      csvContent += `"Total Equity","","Total Equity",${data.total_equity || 0}\r\n\r\n`;
      csvContent += `"Total Liabilities & Equity","","Total Liabilities & Equity",${data.total_liabilities_and_equity || 0}\r\n`;
      csvContent += `"Equilibrium Check","","${data.is_balanced ? 'BALANCED' : 'OUT OF BALANCE'}",${data.total_assets - data.total_liabilities_and_equity}\r\n`;
    } else if (reportType === 'income_statement') {
      csvContent += `"Statement of Operations (Income Statement) - ${branchName}"\r\n`;
      csvContent += `"Accounting Period:","${activePeriodLabel}"\r\n`;
      csvContent += `"Filter View:","${filterNote}"\r\n`;
      csvContent += `"Generated:","${new Date().toLocaleString()}"\r\n\r\n`;
      csvContent += `"Classification","Account Code","Account Name","Amount (PHP)"\r\n`;

      const filterItems = (items: any[]) => showZeroBalances ? (items || []) : (items || []).filter((i: any) => i.balance !== 0);

      const rev = filterItems(data.revenues);
      rev.forEach((r: any) => {
        csvContent += `"Gross Operating Revenue","${r.code || ''}","${r.name}",${r.balance || 0}\r\n`;
      });
      csvContent += `"Total Operating Revenue","","Total Gross Revenue",${data.total_revenue || 0}\r\n\r\n`;

      const exp = filterItems(data.expenses);
      exp.forEach((e: any) => {
        csvContent += `"Operating Expense","${e.code || ''}","${e.name}",${e.balance || 0}\r\n`;
      });
      csvContent += `"Total Operating Expenses","","Total Operating Expenses",${data.total_expense || 0}\r\n\r\n`;
      csvContent += `"Net Surplus for Allocation","","Current Operating Net Surplus",${data.net_surplus || 0}\r\n`;
    } else if (reportType === 'cda_statutory') {
      const net = data.net_surplus || 0;
      csvContent += `"CDA Statutory Reserve Allocation - ${branchName}"\r\n`;
      csvContent += `"Accounting Period:","${activePeriodLabel}"\r\n`;
      csvContent += `"Current Operating Net Surplus:","${net}"\r\n`;
      csvContent += `"Generated:","${new Date().toLocaleString()}"\r\n\r\n`;
      csvContent += `"Fund / Statutory Reserve","Statutory Requirement %","Allocated Amount (PHP)"\r\n`;
      csvContent += `"General Reserve Fund (Min 10%)","10%",${Number((net * 0.10).toFixed(2))}\r\n`;
      csvContent += `"Cooperative Education & Training Fund (CETF 10%)","10%",${Number((net * 0.10).toFixed(2))}\r\n`;
      csvContent += `"Community Development Fund (Min 3%)","3%",${Number((net * 0.03).toFixed(2))}\r\n`;
      csvContent += `"Optional Fund (Max 7%)","7%",${Number((net * 0.07).toFixed(2))}\r\n`;
      csvContent += `"Interest on Share Capital & Patronage Refund (70%)","70%",${Number((net * 0.70).toFixed(2))}\r\n`;
      csvContent += `"Total Distributable Net Surplus","100%",${net}\r\n`;
    }

    const periodSlug =
      periodMode === 'monthly' && activeMonthlyPeriod
        ? activeMonthlyPeriod.id
        : periodMode === 'yearly'
          ? `fy_${selectedFiscalYear}`
          : periodMode === 'custom'
            ? `${customStartDate || 'start'}_to_${customEndDate || 'end'}`
            : 'all';

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `${reportType}_${selectedBranch}_${periodSlug}_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const trialBalanceCols: ExcelColumn<any>[] = [
    {
      key: 'code',
      header: 'Account Code',
      width: '140px',
      type: 'text',
      align: 'center',
      sortable: true,
      render: (val) => <span className="font-mono font-bold text-emerald-400">{val}</span>
    },
    {
      key: 'name',
      header: 'Account Name',
      width: '280px',
      type: 'text',
      sortable: true,
      render: (val) => <span className="font-medium text-white">{val}</span>
    },
    {
      key: 'type',
      header: 'Classification',
      width: '140px',
      type: 'badge',
      align: 'center',
      sortable: true,
      badgeColor: (val) => {
        const u = String(val || '').toUpperCase();
        if (u.includes('ASSET')) return 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30';
        if (u.includes('LIABILIT')) return 'bg-blue-500/20 text-blue-300 border-blue-500/30';
        if (u.includes('EQUITY') || u.includes('SURPLUS')) return 'bg-amber-500/20 text-amber-300 border-amber-500/30';
        if (u.includes('REVENUE') || u.includes('INCOME')) return 'bg-teal-500/20 text-teal-300 border-teal-500/30';
        return 'bg-rose-500/20 text-rose-300 border-rose-500/30';
      }
    },
    {
      key: 'debit',
      header: 'Debit Balance (₱)',
      width: '160px',
      type: 'currency',
      align: 'right',
      sortable: true
    },
    {
      key: 'credit',
      header: 'Credit Balance (₱)',
      width: '160px',
      type: 'currency',
      align: 'right',
      sortable: true
    }
  ];

  // Helper filters based on showZeroBalances
  const filterList = (items: any[]) => {
    if (!items) return [];
    if (showZeroBalances) return items;
    return items.filter((item: any) => {
      const bal = Number(item.balance ?? item.amount ?? item.net_balance ?? 0);
      const dr = Number(item.debit ?? 0);
      const cr = Number(item.credit ?? 0);
      return Math.abs(bal) >= 0.005 || dr > 0 || cr > 0;
    });
  };

  const filteredTbAccounts = useMemo(() => {
    if (!data?.accounts) return [];
    if (showZeroBalances) return data.accounts;
    return data.accounts.filter((a: any) => Number(a.debit || 0) > 0 || Number(a.credit || 0) > 0);
  }, [data?.accounts, showZeroBalances]);

  // Breakdown categorization for Balance Sheet (non-overlapping catch-all so no Asset is hidden)
  const assetBreakdown = useMemo(() => {
    const all = data?.assets || [];
    const current = all.filter((a: any) => a.report_group === 'Current Assets' || String(a.code || '').startsWith('11'));
    const currentSet = new Set(current.map((a: any) => a.id || a.code));
    const loans = all.filter((a: any) => !currentSet.has(a.id || a.code) && (
      a.report_group === 'Loans and Receivables' ||
      a.report_group === 'Receivables' ||
      a.report_group === 'Contra-Asset' ||
      String(a.code || '').startsWith('12') ||
      String(a.code || '').startsWith('13')
    ));
    const loansSet = new Set(loans.map((a: any) => a.id || a.code));
    const ppe = all.filter((a: any) => !currentSet.has(a.id || a.code) && !loansSet.has(a.id || a.code));
    return {
      current: filterList(current),
      loans: filterList(loans),
      ppe: filterList(ppe),
      totalCurrent: data?.total_current_assets ?? current.reduce((s: number, a: any) => s + Number(a.balance || 0), 0),
      totalLoans: data?.total_loans_receivables ?? loans.reduce((s: number, a: any) => s + Number(a.balance || 0), 0),
      totalPpe: data?.total_ppe ?? ppe.reduce((s: number, a: any) => s + Number(a.balance || 0), 0)
    };
  }, [data?.assets, data?.total_current_assets, data?.total_loans_receivables, data?.total_ppe, showZeroBalances]);

  const liabBreakdown = useMemo(() => {
    const all = data?.liabilities || [];
    const deposits = all.filter((l: any) => l.report_group === 'Deposit Liabilities' || String(l.code || '').startsWith('21'));
    const depSet = new Set(deposits.map((l: any) => l.id || l.code));
    const payables = all.filter((l: any) => !depSet.has(l.id || l.code));
    return {
      deposits: filterList(deposits),
      payables: filterList(payables),
      totalDeposits: data?.total_deposit_liabilities ?? deposits.reduce((s: number, l: any) => s + Number(l.balance || 0), 0),
      totalPayables: data?.total_current_liabilities ?? payables.reduce((s: number, l: any) => s + Number(l.balance || 0), 0)
    };
  }, [data?.liabilities, data?.total_deposit_liabilities, data?.total_current_liabilities, showZeroBalances]);

  const equityBreakdown = useMemo(() => {
    const all = data?.equity || [];
    const withoutSurplus = all.filter((e: any) => String(e.code || '') !== '3900' && e.report_group !== 'Equity Surplus');
    const shareCap = withoutSurplus.filter((e: any) => e.report_group === 'Share Capital' || String(e.code || '').startsWith('31'));
    const shareSet = new Set(shareCap.map((e: any) => e.id || e.code));
    const reserves = withoutSurplus.filter((e: any) => !shareSet.has(e.id || e.code));
    const surplus = all.find((e: any) => String(e.code || '') === '3900' || e.report_group === 'Equity Surplus');
    return {
      shareCapital: filterList(shareCap),
      reserves: filterList(reserves),
      surplusItem: surplus,
      totalShareCap: data?.total_share_capital ?? shareCap.reduce((s: number, e: any) => s + Number(e.balance || 0), 0),
      totalReserves: data?.total_reserves ?? reserves.reduce((s: number, e: any) => s + Number(e.balance || 0), 0),
      netSurplus: data?.net_surplus ?? surplus?.balance ?? 0
    };
  }, [data?.equity, data?.total_share_capital, data?.total_reserves, data?.net_surplus, showZeroBalances]);

  const revenuesList = useMemo(() => filterList(data?.revenues || []), [data?.revenues, showZeroBalances]);
  const expensesList = useMemo(() => filterList(data?.expenses || []), [data?.expenses, showZeroBalances]);

  const isBalanced = data?.is_balanced !== false && Math.abs((data?.total_assets || 0) - (data?.total_liabilities_and_equity || 0)) < 0.01;

  const hasEmptyBranchActivity = useMemo(() => {
    if (!data || selectedBranch === 'all') return false;
    if (reportType === 'trial_balance') {
      return Number(data.total_debit || 0) === 0 && Number(data.total_credit || 0) === 0;
    }
    if (reportType === 'balance_sheet') {
      return Number(data.total_assets || 0) === 0 && Number(data.total_liabilities || 0) === 0 && Number(data.total_equity || 0) === 0;
    }
    if (reportType === 'income_statement' || reportType === 'cda_statutory') {
      return Number(data.total_revenue || 0) === 0 && Number(data.total_expense || 0) === 0 && Number(data.net_surplus || 0) === 0;
    }
    return false;
  }, [data, selectedBranch, reportType]);

  const hasEmptyPeriodActivity = useMemo(() => {
    if (!data || periodMode === 'all') return false;
    if (reportType === 'trial_balance') {
      return Number(data.total_debit || 0) === 0 && Number(data.total_credit || 0) === 0;
    }
    if (reportType === 'balance_sheet') {
      return Number(data.total_assets || 0) === 0 && Number(data.total_liabilities || 0) === 0 && Number(data.total_equity || 0) === 0;
    }
    if (reportType === 'income_statement' || reportType === 'cda_statutory') {
      return Number(data.total_revenue || 0) === 0 && Number(data.total_expense || 0) === 0 && Number(data.net_surplus || 0) === 0;
    }
    return false;
  }, [data, periodMode, reportType]);

  return (
    <div className="space-y-6">
      {/* Top Banner & Control Bar */}
      <div className="bg-slate-900 rounded-2xl p-6 border border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2 text-xs font-semibold uppercase tracking-wider text-emerald-400">
            <span>Financial Statements & Compliance</span>
            <span>•</span>
            <span className="text-slate-400">CDA Standard Chart of Accounts</span>
          </div>
          <h1 className="text-2xl font-bold text-white tracking-tight mt-1">
            {FINANCIAL_REPORT_LABELS[reportType] || 'Financial Reports & CDA Compliance'}
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Generated directly from the configuration-driven double-entry general ledger engine.
          </p>
        </div>

        {/* Global Controls: Branch Selector, Zero-Balance Toggle, Actions */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Branch Filter Selector */}
          <div className="flex items-center space-x-2 bg-slate-950 px-3 py-1.5 rounded-xl border border-slate-800 hidden ">
            <Building2 className="w-3.5 h-3.5 text-slate-400" />
            <select
              value={selectedBranch}
              disabled
              onChange={(e) => handleBranchChange(e.target.value)}
              className="bg-transparent text-xs font-medium text-slate-200 focus:outline-none cursor-pointer"
            >
              <option value="all" className="bg-slate-900 text-white">All Branches (Consolidated)</option>
              {branches.map(b => (
                <option key={b.id} value={b.id} className="bg-slate-900 text-white">
                  {b.name}
                </option>
              ))}
            </select>
          </div>

          {/* Zero Balances Toggle */}
          <button
            onClick={() => setShowZeroBalances(!showZeroBalances)}
            className={`flex items-center space-x-1.5 px-3 py-2 text-xs font-medium rounded-xl border transition cursor-pointer ${
              showZeroBalances
                ? 'bg-emerald-950/40 text-emerald-300 border-emerald-500/50 shadow-sm'
                : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700'
            }`}
            title={showZeroBalances ? 'Showing all chart of accounts (including zero balances)' : 'Showing only accounts with active balances'}
          >
            {showZeroBalances ? <Eye className="w-3.5 h-3.5 text-emerald-400" /> : <EyeOff className="w-3.5 h-3.5 text-slate-400" />}
            <span>{showZeroBalances ? 'Full CDA Chart' : 'Active Balances Only'}</span>
          </button>

          {/* Export CSV */}
          <button
            onClick={downloadStatementCSV}
            className="flex items-center space-x-1 px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium rounded-xl border border-slate-700 cursor-pointer"
            title="Download active report as CSV spreadsheet"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>

          {/* Print */}
          <button
            onClick={() => window.print()}
            className="flex items-center space-x-1 px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium rounded-xl border border-slate-700 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print</span>
          </button>

          {/* Refresh */}
          <button
            onClick={loadReport}
            className="p-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl border border-slate-700 cursor-pointer"
            title="Refresh Report"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Accounting Period & Fiscal Year Filter Bar */}
      <div className="bg-slate-900 rounded-2xl border border-slate-800 p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-slate-300 flex items-center space-x-1.5 mr-1">
              <Calendar className="w-3.5 h-3.5 text-emerald-400" />
              <span>Reporting Period:</span>
            </span>
            {(
              [
                { id: 'all', label: 'All Periods' },
                { id: 'monthly', label: 'Monthly (Period)' },
                { id: 'yearly', label: 'Yearly (Fiscal Year)' },
                { id: 'custom', label: 'Custom Dates' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => handlePeriodModeChange(opt.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                  periodMode === opt.id
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'bg-slate-950 text-slate-300 hover:text-white border border-slate-800'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Contextual Period Controls */}
          <div className="flex flex-wrap items-center gap-2">
            {periodMode === 'monthly' && (
              <>
                <select
                  value={selectedFiscalYear}
                  onChange={(e) => handleFiscalYearChange(e.target.value)}
                  aria-label="Fiscal Year"
                  className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500 cursor-pointer"
                >
                  {availableFiscalYears.map((yr) => (
                    <option key={yr} value={yr}>
                      FY {yr}
                    </option>
                  ))}
                </select>
                <select
                  value={activeMonthlyPeriod?.id || selectedPeriodId}
                  onChange={(e) => setSelectedPeriodId(e.target.value)}
                  aria-label="Monthly Accounting Period"
                  className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500 cursor-pointer min-w-[230px]"
                >
                  {monthlyOptionsForYear.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.start_date} → {p.end_date}){p.status && p.status !== 'Calendar' ? ` · ${p.status}` : ''}
                    </option>
                  ))}
                </select>
              </>
            )}

            {periodMode === 'yearly' && (
              <select
                value={selectedFiscalYear}
                onChange={(e) => handleFiscalYearChange(e.target.value)}
                aria-label="Select Fiscal Year"
                className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500 cursor-pointer min-w-[230px]"
              >
                {availableFiscalYears.map((yr) => (
                  <option key={yr} value={yr}>
                    Fiscal Year {yr} (Jan 01 – Dec 31, {yr})
                  </option>
                ))}
              </select>
            )}

            {periodMode === 'custom' && (
              <div className="flex items-center gap-2">
                <input
                  type="date"
                  value={customStartDate}
                  onChange={(e) => setCustomStartDate(e.target.value)}
                  aria-label="Start Date"
                  className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-1.5 text-xs text-white focus:outline-none focus:border-emerald-500"
                />
                <span className="text-xs text-slate-400">to</span>
                <input
                  type="date"
                  value={customEndDate}
                  onChange={(e) => setCustomEndDate(e.target.value)}
                  aria-label="End Date"
                  className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-1.5 text-xs text-white focus:outline-none focus:border-emerald-500"
                />
              </div>
            )}

            {periodMode === 'all' && (
              <span className="text-xs text-slate-400 px-2">
                Showing cumulative general ledger across all fiscal years
              </span>
            )}
          </div>
        </div>

        <div className="pt-2.5 border-t border-slate-800/70 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span>
              Scope: <strong className="text-white font-medium">{activeBranchName}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Period: <strong className="text-emerald-400 font-medium">{activePeriodLabel}</strong>
            </span>
          </div>
          {periodMode !== 'all' && (
            <button
              type="button"
              onClick={handleResetPeriodFilter}
              className="flex items-center space-x-1 text-[11px] font-medium text-slate-300 hover:text-rose-400 transition cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset Period Filter</span>
            </button>
          )}
        </div>
      </div>

      {/* Report Content Body */}
      <div className="bg-slate-900 rounded-2xl border border-slate-800 p-6 shadow-sm">
        {isLoading && (
          <div className="py-12 text-center text-slate-400 space-y-2">
            <RefreshCw className="w-6 h-6 mx-auto animate-spin text-emerald-400" />
            <p className="text-xs">Computing live statement from general ledger records...</p>
          </div>
        )}

        {!isLoading && hasEmptyBranchActivity && (
          <div className="mb-5 p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start space-x-2.5 text-xs text-amber-200">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">No posted journal entries found for {activeBranchName}</p>
                <p className="text-slate-400 mt-0.5">
                  This branch currently has ₱0.00 ledger activity. Switch to Consolidated view to see all cooperative entries across branches.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => handleBranchChange('all')}
              className="px-3.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold whitespace-nowrap cursor-pointer transition"
            >
              Switch to All Branches (Consolidated)
            </button>
          </div>
        )}

        {!isLoading && !hasEmptyBranchActivity && hasEmptyPeriodActivity && (
          <div className="mb-5 p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start space-x-2.5 text-xs text-amber-200">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">No posted journal entries found for {activePeriodLabel}</p>
                <p className="text-slate-400 mt-0.5">
                  There are no general ledger postings recorded within the selected accounting period or fiscal year.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleResetPeriodFilter}
              className="px-3.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold whitespace-nowrap cursor-pointer transition"
            >
              Show All Periods
            </button>
          </div>
        )}

        {/* 1. TRIAL BALANCE TAB */}
        {!isLoading && data && reportType === 'trial_balance' && (
          <div className="space-y-4">
            {/* Equilibrium Status Banner & KPI Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-slate-950 p-4 rounded-xl border border-slate-800">
                <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">
                  Total Debit Activity
                </span>
                <span className="text-xl font-bold font-mono text-emerald-400 mt-1 block">
                  {formatMoney(data.total_debit)}
                </span>
                <span className="text-[10px] text-slate-500 mt-0.5 block">Standard Normal Debit Balances</span>
              </div>

              <div className="bg-slate-950 p-4 rounded-xl border border-slate-800">
                <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">
                  Total Credit Activity
                </span>
                <span className="text-xl font-bold font-mono text-blue-400 mt-1 block">
                  {formatMoney(data.total_credit)}
                </span>
                <span className="text-[10px] text-slate-500 mt-0.5 block">Standard Normal Credit Balances</span>
              </div>

              <div className="bg-slate-950 p-4 rounded-xl border border-slate-800">
                <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">
                  Net Ledger Variance
                </span>
                <span className={`text-xl font-bold font-mono mt-1 block ${Math.abs(data.variance || 0) < 0.01 ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {formatMoney(Math.abs(data.variance || 0))}
                </span>
                <span className="text-[10px] text-slate-500 mt-0.5 block">
                  {Math.abs(data.variance || 0) < 0.01 ? 'Zero Discrepancy' : 'Unbalanced Variance'}
                </span>
              </div>

              <div className={`p-4 rounded-xl border flex flex-col justify-between ${
                data.is_balanced !== false && Math.abs(data.variance || 0) < 0.01
                  ? 'bg-emerald-950/30 border-emerald-500/40 text-emerald-300'
                  : 'bg-rose-950/30 border-rose-500/40 text-rose-300'
              }`}>
                <div>
                  <span className="text-[10px] font-semibold uppercase tracking-wider block">
                    Equilibrium Status
                  </span>
                  <div className="flex items-center space-x-1.5 mt-1">
                    <Scale className="w-4 h-4 text-emerald-400" />
                    <span className="text-sm font-bold tracking-tight">
                      {data.is_balanced !== false && Math.abs(data.variance || 0) < 0.01
                        ? 'PERFECTLY BALANCED'
                        : 'OUT OF BALANCE'}
                    </span>
                  </div>
                </div>
                <span className="text-[10px] opacity-80 mt-1 block">
                  {filteredTbAccounts.length} CDA Accounts Displayed ({showZeroBalances ? 'All' : 'Active Balances'})
                </span>
              </div>
            </div>

            <ExcelGridTable
              title={`Consolidated General Ledger Trial Balance · ${activePeriodLabel}`}
              subtitle={`Live balance summary across all CDA chart of accounts for ${activeBranchName} (${activePeriodLabel}). Enforces mathematical debit/credit equilibrium.`}
              exportFileName={`trial_balance_${selectedBranch}_${periodMode === 'monthly' && activeMonthlyPeriod ? activeMonthlyPeriod.id : periodMode === 'yearly' ? `fy_${selectedFiscalYear}` : 'all'}`}
              data={filteredTbAccounts}
              columns={trialBalanceCols}
              defaultSortKey="code"
            />
          </div>
        )}

        {/* 2. STATEMENT OF FINANCIAL CONDITION (BALANCE SHEET) */}
        {!isLoading && data && reportType === 'balance_sheet' && (
          <div className="space-y-6">
            {/* Header Strip with Equilibrium Indicator */}
            <div className="border-b border-slate-800 pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex items-center space-x-2">
                  <h3 className="text-base font-bold text-white tracking-tight">
                    Statement of Financial Condition
                  </h3>
                  <span className="text-xs text-slate-400 font-normal">(Balance Sheet)</span>
                </div>
                <p className="text-xs text-slate-400 mt-0.5">
                  CDA Standard: Assets = Liabilities + Equity · {activePeriodLabel}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs px-3 py-1 bg-slate-800 text-emerald-400 rounded-lg font-mono font-medium border border-slate-700">
                  {activeBranchName}
                </span>
                <span className="text-xs px-3 py-1 bg-slate-800 text-slate-200 rounded-lg font-mono font-medium border border-slate-700">
                  {activePeriodLabel}
                </span>

                <div className={`flex items-center space-x-1.5 px-3 py-1 rounded-lg text-xs font-bold border ${
                  isBalanced
                    ? 'bg-emerald-950/40 text-emerald-400 border-emerald-500/30'
                    : 'bg-rose-950/40 text-rose-400 border-rose-500/30'
                }`}>
                  {isBalanced ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Balanced Equilibrium (A = L + E)</span>
                    </>
                  ) : (
                    <>
                      <AlertTriangle className="w-3.5 h-3.5 text-rose-400" />
                      <span>Discrepancy: {formatMoney(Math.abs((data.total_assets || 0) - (data.total_liabilities_and_equity || 0)))}</span>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* Equilibrium Summary KPIs */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">
                    Total Assets
                  </span>
                  <span className="text-2xl font-bold font-mono text-emerald-400 mt-1 block">
                    {formatMoney(data.total_assets)}
                  </span>
                  <span className="text-[10px] text-slate-500 mt-0.5 block">Cash, Loans Portfolio & Equipment</span>
                </div>
                <div className="p-3 bg-emerald-500/10 rounded-xl border border-emerald-500/20 text-emerald-400">
                  <Wallet className="w-6 h-6" />
                </div>
              </div>

              <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">
                    Total Liabilities
                  </span>
                  <span className="text-2xl font-bold font-mono text-blue-400 mt-1 block">
                    {formatMoney(data.total_liabilities)}
                  </span>
                  <span className="text-[10px] text-slate-500 mt-0.5 block">Member Savings & Term Deposits</span>
                </div>
                <div className="p-3 bg-blue-500/10 rounded-xl border border-blue-500/20 text-blue-400">
                  <PiggyBank className="w-6 h-6" />
                </div>
              </div>

              <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">
                    Total Members' Equity
                  </span>
                  <span className="text-2xl font-bold font-mono text-amber-400 mt-1 block">
                    {formatMoney(data.total_equity)}
                  </span>
                  <span className="text-[10px] text-slate-500 mt-0.5 block">Share Capital, Reserves & Net Surplus</span>
                </div>
                <div className="p-3 bg-amber-500/10 rounded-xl border border-amber-500/20 text-amber-400">
                  <Coins className="w-6 h-6" />
                </div>
              </div>
            </div>

            {/* Categorized Balance Sheet Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Left Column: ASSETS */}
              <div className="space-y-4">
                <div className="bg-slate-950 rounded-xl border border-slate-800 overflow-hidden shadow-sm">
                  <div className="bg-slate-900/80 px-4 py-3 border-b border-slate-800 flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-emerald-400 flex items-center space-x-1.5">
                      <Wallet className="w-3.5 h-3.5" />
                      <span>Assets (Resources Owned)</span>
                    </span>
                    <span className="text-xs font-mono font-bold text-emerald-400">
                      {formatMoney(data.total_assets)}
                    </span>
                  </div>

                  <div className="p-4 space-y-4">
                    {/* Current Assets */}
                    <div>
                      <div className="flex justify-between items-center text-xs font-semibold text-slate-300 pb-1.5 border-b border-slate-800">
                        <span>Current Assets (Cash, Vaults & Banks)</span>
                        <span className="font-mono text-slate-200">{formatMoney(assetBreakdown.totalCurrent)}</span>
                      </div>
                      <div className="divide-y divide-slate-900 mt-1">
                        {assetBreakdown.current.length === 0 ? (
                          <p className="text-[11px] text-slate-500 italic py-1">No active cash accounts</p>
                        ) : (
                          assetBreakdown.current.map((item: any) => (
                            <div key={item.code} className="flex justify-between items-center py-1.5 text-xs">
                              <span className="text-slate-400 flex items-center space-x-2">
                                <span className="font-mono text-[10px] text-slate-500">{item.code}</span>
                                <span>{item.name}</span>
                              </span>
                              <span className="font-mono text-slate-200 font-medium">{formatMoney(item.balance)}</span>
                            </div>
                          ))
                        )}
                      </div>
                    </div>

                    {/* Loans & Receivables */}
                    <div>
                      <div className="flex justify-between items-center text-xs font-semibold text-slate-300 pb-1.5 border-b border-slate-800">
                        <span>Loans and Receivables (Portfolio)</span>
                        <span className="font-mono text-slate-200">{formatMoney(assetBreakdown.totalLoans)}</span>
                      </div>
                      <div className="divide-y divide-slate-900 mt-1">
                        {assetBreakdown.loans.length === 0 ? (
                          <p className="text-[11px] text-slate-500 italic py-1">No active loans outstanding</p>
                        ) : (
                          assetBreakdown.loans.map((item: any) => (
                            <div key={item.code} className="flex justify-between items-center py-1.5 text-xs">
                              <span className="text-slate-400 flex items-center space-x-2">
                                <span className="font-mono text-[10px] text-slate-500">{item.code}</span>
                                <span>{item.name}</span>
                              </span>
                              <span className="font-mono text-slate-200 font-medium">{formatMoney(item.balance)}</span>
                            </div>
                          ))
                        )}
                      </div>
                    </div>

                    {/* Property & Equipment */}
                    <div>
                      <div className="flex justify-between items-center text-xs font-semibold text-slate-300 pb-1.5 border-b border-slate-800">
                        <span>Property, Plant & Equipment</span>
                        <span className="font-mono text-slate-200">{formatMoney(assetBreakdown.totalPpe)}</span>
                      </div>
                      <div className="divide-y divide-slate-900 mt-1">
                        {assetBreakdown.ppe.length === 0 ? (
                          <p className="text-[11px] text-slate-500 italic py-1">No property equipment balances</p>
                        ) : (
                          assetBreakdown.ppe.map((item: any) => (
                            <div key={item.code} className="flex justify-between items-center py-1.5 text-xs">
                              <span className="text-slate-400 flex items-center space-x-2">
                                <span className="font-mono text-[10px] text-slate-500">{item.code}</span>
                                <span>{item.name}</span>
                              </span>
                              <span className="font-mono text-slate-200 font-medium">{formatMoney(item.balance)}</span>
                            </div>
                          ))
                        )}
                      </div>
                    </div>

                    {/* Total Assets Summary Bar */}
                    <div className="pt-3 border-t border-slate-800 flex justify-between items-center text-sm font-bold text-white bg-slate-900/60 p-3 rounded-lg">
                      <span className="text-emerald-400">TOTAL ASSETS</span>
                      <span className="font-mono text-emerald-400 text-base">{formatMoney(data.total_assets)}</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Right Column: LIABILITIES & EQUITY */}
              <div className="space-y-4">
                {/* 1. Liabilities */}
                <div className="bg-slate-950 rounded-xl border border-slate-800 overflow-hidden shadow-sm">
                  <div className="bg-slate-900/80 px-4 py-3 border-b border-slate-800 flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-blue-400 flex items-center space-x-1.5">
                      <PiggyBank className="w-3.5 h-3.5" />
                      <span>Liabilities (Member Deposits & Payables)</span>
                    </span>
                    <span className="text-xs font-mono font-bold text-blue-400">
                      {formatMoney(data.total_liabilities)}
                    </span>
                  </div>

                  <div className="p-4 space-y-4">
                    {/* Deposit Liabilities */}
                    <div>
                      <div className="flex justify-between items-center text-xs font-semibold text-slate-300 pb-1.5 border-b border-slate-800">
                        <span>Deposit Liabilities (Savings & Time Deposits)</span>
                        <span className="font-mono text-slate-200">{formatMoney(liabBreakdown.totalDeposits)}</span>
                      </div>
                      <div className="divide-y divide-slate-900 mt-1">
                        {liabBreakdown.deposits.length === 0 ? (
                          <p className="text-[11px] text-slate-500 italic py-1">No active member deposits</p>
                        ) : (
                          liabBreakdown.deposits.map((item: any) => (
                            <div key={item.code} className="flex justify-between items-center py-1.5 text-xs">
                              <span className="text-slate-400 flex items-center space-x-2">
                                <span className="font-mono text-[10px] text-slate-500">{item.code}</span>
                                <span>{item.name}</span>
                              </span>
                              <span className="font-mono text-slate-200 font-medium">{formatMoney(item.balance)}</span>
                            </div>
                          ))
                        )}
                      </div>
                    </div>

                    {/* Payables */}
                    <div>
                      <div className="flex justify-between items-center text-xs font-semibold text-slate-300 pb-1.5 border-b border-slate-800">
                        <span>Current Liabilities & Accruals</span>
                        <span className="font-mono text-slate-200">{formatMoney(liabBreakdown.totalPayables)}</span>
                      </div>
                      <div className="divide-y divide-slate-900 mt-1">
                        {liabBreakdown.payables.length === 0 ? (
                          <p className="text-[11px] text-slate-500 italic py-1">No unpaid accounts payable</p>
                        ) : (
                          liabBreakdown.payables.map((item: any) => (
                            <div key={item.code} className="flex justify-between items-center py-1.5 text-xs">
                              <span className="text-slate-400 flex items-center space-x-2">
                                <span className="font-mono text-[10px] text-slate-500">{item.code}</span>
                                <span>{item.name}</span>
                              </span>
                              <span className="font-mono text-slate-200 font-medium">{formatMoney(item.balance)}</span>
                            </div>
                          ))
                        )}
                      </div>
                    </div>

                    <div className="pt-2 border-t border-slate-800 flex justify-between items-center text-xs font-bold text-blue-400">
                      <span>TOTAL LIABILITIES</span>
                      <span className="font-mono text-sm">{formatMoney(data.total_liabilities)}</span>
                    </div>
                  </div>
                </div>

                {/* 2. Equity */}
                <div className="bg-slate-950 rounded-xl border border-slate-800 overflow-hidden shadow-sm">
                  <div className="bg-slate-900/80 px-4 py-3 border-b border-slate-800 flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-amber-400 flex items-center space-x-1.5">
                      <Coins className="w-3.5 h-3.5" />
                      <span>Members' Equity & Retained Surplus</span>
                    </span>
                    <span className="text-xs font-mono font-bold text-amber-400">
                      {formatMoney(data.total_equity)}
                    </span>
                  </div>

                  <div className="p-4 space-y-4">
                    {/* Share Capital */}
                    <div>
                      <div className="flex justify-between items-center text-xs font-semibold text-slate-300 pb-1.5 border-b border-slate-800">
                        <span>Paid-Up Share Capital (CBU)</span>
                        <span className="font-mono text-slate-200">{formatMoney(equityBreakdown.totalShareCap)}</span>
                      </div>
                      <div className="divide-y divide-slate-900 mt-1">
                        {equityBreakdown.shareCapital.length === 0 ? (
                          <p className="text-[11px] text-slate-500 italic py-1">No share capital accounts</p>
                        ) : (
                          equityBreakdown.shareCapital.map((item: any) => (
                            <div key={item.code} className="flex justify-between items-center py-1.5 text-xs">
                              <span className="text-slate-400 flex items-center space-x-2">
                                <span className="font-mono text-[10px] text-slate-500">{item.code}</span>
                                <span>{item.name}</span>
                              </span>
                              <span className="font-mono text-slate-200 font-medium">{formatMoney(item.balance)}</span>
                            </div>
                          ))
                        )}
                      </div>
                    </div>

                    {/* Statutory Reserves */}
                    <div>
                      <div className="flex justify-between items-center text-xs font-semibold text-slate-300 pb-1.5 border-b border-slate-800">
                        <span>Statutory & Discretionary Reserves</span>
                        <span className="font-mono text-slate-200">{formatMoney(equityBreakdown.totalReserves)}</span>
                      </div>
                      <div className="divide-y divide-slate-900 mt-1">
                        {equityBreakdown.reserves.length === 0 ? (
                          <p className="text-[11px] text-slate-500 italic py-1">No reserve fund balances</p>
                        ) : (
                          equityBreakdown.reserves.map((item: any) => (
                            <div key={item.code} className="flex justify-between items-center py-1.5 text-xs">
                              <span className="text-slate-400 flex items-center space-x-2">
                                <span className="font-mono text-[10px] text-slate-500">{item.code}</span>
                                <span>{item.name}</span>
                              </span>
                              <span className="font-mono text-slate-200 font-medium">{formatMoney(item.balance)}</span>
                            </div>
                          ))
                        )}
                      </div>
                    </div>

                    {/* Current Period Net Surplus Line Item (Balancing Asset = Liab + Equity) */}
                    <div className="bg-emerald-950/20 border border-emerald-500/20 p-2.5 rounded-lg flex justify-between items-center text-xs">
                      <span className="text-emerald-300 flex items-center space-x-2">
                        <span className="font-mono text-[10px] text-emerald-500/80">3900</span>
                        <span className="font-semibold">Current Period Undivided Net Surplus / (Deficit)</span>
                      </span>
                      <span className={`font-mono font-bold ${equityBreakdown.netSurplus >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                        {formatMoney(equityBreakdown.netSurplus)}
                      </span>
                    </div>

                    <div className="pt-2 border-t border-slate-800 flex justify-between items-center text-xs font-bold text-amber-400">
                      <span>TOTAL MEMBERS' EQUITY</span>
                      <span className="font-mono text-sm">{formatMoney(data.total_equity)}</span>
                    </div>
                  </div>
                </div>

                {/* Final Total Liabilities & Equity Box */}
                <div className={`p-4 rounded-xl border flex justify-between items-center font-bold text-sm shadow-md ${
                  isBalanced
                    ? 'bg-slate-950 border-emerald-500/40 text-white'
                    : 'bg-rose-950/20 border-rose-500/40 text-rose-200'
                }`}>
                  <span className="tracking-tight">TOTAL LIABILITIES & EQUITY</span>
                  <span className={`font-mono text-base ${isBalanced ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {formatMoney(data.total_liabilities_and_equity)}
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 3. STATEMENT OF OPERATIONS (INCOME STATEMENT) */}
        {!isLoading && data && reportType === 'income_statement' && (
          <div className="space-y-6 max-w-4xl mx-auto">
            {/* Header Strip */}
            <div className="border-b border-slate-800 pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-white tracking-tight">
                  Statement of Operations
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  CDA Standard: Gross Operating Revenues - Operating Expenses = Net Surplus · {activePeriodLabel}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs px-3 py-1 bg-slate-800 text-emerald-400 rounded-lg font-mono font-medium border border-slate-700">
                  {activeBranchName}
                </span>
                <span className="text-xs px-3 py-1 bg-slate-800 text-slate-200 rounded-lg font-mono font-medium border border-slate-700">
                  {activePeriodLabel}
                </span>
              </div>
            </div>

            {/* Top Operational Metrics */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="bg-slate-950 p-4 rounded-xl border border-slate-800">
                <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">
                  Gross Revenues
                </span>
                <span className="text-xl font-bold font-mono text-emerald-400 mt-1 block">
                  {formatMoney(data.total_revenue)}
                </span>
                <span className="text-[10px] text-slate-500 mt-0.5 block">Interest, Fees & Penalties</span>
              </div>

              <div className="bg-slate-950 p-4 rounded-xl border border-slate-800">
                <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider block">
                  Operating Expenses
                </span>
                <span className="text-xl font-bold font-mono text-rose-400 mt-1 block">
                  {formatMoney(data.total_expense)}
                </span>
                <span className="text-[10px] text-slate-500 mt-0.5 block">Staff, Rent, Utilities & Interest</span>
              </div>

              <div className={`p-4 rounded-xl border flex flex-col justify-between ${
                (data.net_surplus || 0) >= 0
                  ? 'bg-emerald-950/30 border-emerald-500/40'
                  : 'bg-rose-950/30 border-rose-500/40'
              }`}>
                <div>
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 block">
                    Net Surplus / (Deficit)
                  </span>
                  <span className={`text-xl font-bold font-mono mt-1 block ${
                    (data.net_surplus || 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}>
                    {formatMoney(data.net_surplus)}
                  </span>
                </div>
                <span className="text-[10px] opacity-80 mt-1 text-slate-400 block">
                  {(data.net_surplus || 0) >= 0 ? 'Positive Operating Surplus' : 'Operating Deficit'}
                </span>
              </div>
            </div>

            {/* Revenues Section */}
            <div className="bg-slate-950 p-5 rounded-2xl border border-slate-800 space-y-3">
              <div className="flex justify-between items-center text-xs font-bold uppercase tracking-wider text-emerald-400 pb-2 border-b border-slate-800">
                <span className="flex items-center space-x-1.5">
                  <TrendingUp className="w-4 h-4" />
                  <span>Gross Operating Revenues</span><br/>
                  <span>Cash and Cash Equivalentsspan</span>
                </span>
                <span className="font-mono text-sm">{formatMoney(data.total_revenue)}</span>
              </div>

              <div className="divide-y divide-slate-900">
                {revenuesList.length === 0 ? (
                  <p className="text-xs text-slate-500 italic py-2">No operating revenues recorded</p>
                ) : (
                  revenuesList.map((r: any) => (
                    <div key={r.code} className="flex justify-between items-center py-2 text-xs">
                      <span className="text-slate-300 flex items-center space-x-2">
                        <span className="font-mono text-[10px] text-slate-500">{r.code}</span>
                        <span>{r.name}</span>
                      </span>
                      <span className="font-mono text-emerald-400 font-semibold">{formatMoney(r.balance)}</span>
                    </div>
                  ))
                )}
              </div>

              <div className="flex justify-between font-bold text-xs text-white pt-2 border-t border-slate-800">
                <span>Total Gross Operating Revenue</span>
                <span className="font-mono text-emerald-400 text-sm">{formatMoney(data.total_revenue)}</span>
              </div>
            </div>

            {/* Expenses Section */}
            <div className="bg-slate-950 p-5 rounded-2xl border border-slate-800 space-y-3">
              <div className="flex justify-between items-center text-xs font-bold uppercase tracking-wider text-rose-400 pb-2 border-b border-slate-800">
                <span className="flex items-center space-x-1.5">
                  <TrendingDown className="w-4 h-4" />
                  <span>Operating & Administrative Expenses</span>
                </span>
                <span className="font-mono text-sm">{formatMoney(data.total_expense)}</span>
              </div>

              <div className="divide-y divide-slate-900">
                {expensesList.length === 0 ? (
                  <p className="text-xs text-slate-500 italic py-2">No operating expenses recorded</p>
                ) : (
                  expensesList.map((e: any) => (
                    <div key={e.code} className="flex justify-between items-center py-2 text-xs">
                      <span className="text-slate-300 flex items-center space-x-2">
                        <span className="font-mono text-[10px] text-slate-500">{e.code}</span>
                        <span>{e.name}</span>
                      </span>
                      <span className="font-mono text-rose-400 font-semibold">{formatMoney(e.balance)}</span>
                    </div>
                  ))
                )}
              </div>

              <div className="flex justify-between font-bold text-xs text-white pt-2 border-t border-slate-800">
                <span>Total Operating Expenses</span>
                <span className="font-mono text-rose-400 text-sm">{formatMoney(data.total_expense)}</span>
              </div>
            </div>

            {/* Net Operating Surplus Card */}
            <div className="p-5 bg-gradient-to-r from-slate-950 to-slate-900 rounded-2xl border border-slate-700/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-lg">
              <div>
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Result of Operations
                </span>
                <h4 className="text-lg font-bold text-white tracking-tight mt-0.5">
                  Net Surplus Available for Statutory Allocation
                </h4>
                <p className="text-xs text-slate-400 mt-0.5">
                  Distributable to General Reserve, CETF, Community Fund, and Patronage Refund.
                </p>
              </div>

              <div className="text-right">
                <span className={`text-2xl font-black font-mono tracking-tight block ${
                  (data.net_surplus || 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}>
                  {formatMoney(data.net_surplus)}
                </span>
                <span className="text-[10px] text-slate-500 mt-0.5 block">
                  ₱{Number(data.total_revenue || 0).toLocaleString()} (Rev) - ₱{Number(data.total_expense || 0).toLocaleString()} (Exp)
                </span>
              </div>
            </div>
          </div>
        )}

        {/* 4. CDA STATUTORY RESERVE ALLOCATION */}
        {!isLoading && data && reportType === 'cda_statutory' && (
          <div className="space-y-4 max-w-2xl mx-auto">
            <div className="border-b border-slate-800 pb-3 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-white">CDA Statutory Reserve Distribution</h3>
                <p className="text-xs text-slate-400">
                  Automatic allocation of Net Surplus based on configured cooperative statutory percentages · {activePeriodLabel}.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs px-2.5 py-1 bg-slate-800 text-emerald-400 rounded-lg font-mono">
                  {activeBranchName}
                </span>
                <span className="text-xs px-2.5 py-1 bg-slate-800 text-slate-200 rounded-lg font-mono">
                  {activePeriodLabel}
                </span>
              </div>
            </div>

            <div className="bg-slate-950 p-5 rounded-2xl border border-slate-800 space-y-4 shadow-sm">
              <div className="flex justify-between items-center text-sm font-bold text-white pb-3 border-b border-slate-800">
                <span className="flex items-center space-x-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-400" />
                  <span>Distributable Net Surplus</span>
                </span>
                <span className="text-emerald-400 font-mono text-base">{formatMoney(data.net_surplus || 0)}</span>
              </div>

              <div className="space-y-2.5 text-xs">
                <div className="flex justify-between py-1.5 border-b border-slate-800 text-slate-300">
                  <span>General Reserve Fund (Min 10%)</span>
                  <span className="font-mono font-semibold text-white">{formatMoney((data.net_surplus || 0) * 0.10)}</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-slate-800 text-slate-300">
                  <span>Cooperative Education & Training Fund (CETF 10%)</span>
                  <span className="font-mono font-semibold text-white">{formatMoney((data.net_surplus || 0) * 0.10)}</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-slate-800 text-slate-300">
                  <span>Community Development Fund (Min 3%)</span>
                  <span className="font-mono font-semibold text-white">{formatMoney((data.net_surplus || 0) * 0.03)}</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-slate-800 text-slate-300">
                  <span>Optional Fund (Max 7%)</span>
                  <span className="font-mono font-semibold text-white">{formatMoney((data.net_surplus || 0) * 0.07)}</span>
                </div>
                <div className="flex justify-between py-2 font-bold text-sm text-emerald-400 pt-2 border-t border-slate-800">
                  <span>Interest on Share Capital & Patronage Refund (70%)</span>
                  <span className="font-mono">{formatMoney((data.net_surplus || 0) * 0.70)}</span>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
