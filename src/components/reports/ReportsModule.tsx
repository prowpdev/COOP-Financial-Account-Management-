import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  FileSpreadsheet,
  Download,
  Printer,
  RefreshCw,
  Search,
  Filter,
  Layers,
  Calendar,
  Building2,
  Users,
  CheckCircle2,
  AlertCircle,
  RotateCcw,
  X
} from 'lucide-react';
import { ExcelGridTable, ExcelColumn } from '../common/ExcelGridTable';
import { PrintableReportModal } from './PrintableReportModal';
import { SubsidiaryLedgerReport } from './SubsidiaryLedgerReport';
import { AccountLedgerReport } from './AccountLedgerReport';
import { ReportTemplatesSubpage } from './ReportTemplatesSubpage';
import { SearchableSelect, SearchableOption } from '../common/SearchableSelect';
import { api } from '../../services/api';
import { Account, Branch, Member, User, CoopProfile, JournalEntry } from '../../types';

interface ReportsModuleProps {
  accounts: Account[];
  branches: Branch[];
  members?: Member[];
  currentUser?: User;
  coopProfile?: CoopProfile;
  selectedBranchId?: string;
  onSelectBranch?: (id: string) => void;
  initialView?: ReportsView;
  onNavigateToView?: (view: ReportsView) => void;
}

interface AccountingPeriod {
  id: string;
  name: string;
  start_date: string;
  end_date: string;
  status: 'Open' | 'Closed' | string;
  fiscal_year?: string;
}

export type ReportsView =
  | 'subsidiary_ledger'
  | 'journal_ledger'
  | 'account_ledger'
  | 'member_ledger'
  | 'report_templates';

type WorkbenchPeriodMode = 'all' | 'monthly' | 'yearly' | 'custom';

const buildCalendarPeriodsForYear = (year: string): AccountingPeriod[] => {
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
      fiscal_year: String(yrNum)
    };
  });
};

export const ReportsModule: React.FC<ReportsModuleProps> = ({
  accounts = [],
  branches = [],
  members: propMembers = [],
  currentUser,
  coopProfile,
  selectedBranchId,
  onSelectBranch,
  initialView,
  onNavigateToView
}) => {
  const currentYearStr = String(new Date().getFullYear());
  // Accounting Periods, Fiscal Years & Date Range
  const [periods, setPeriods] = useState<AccountingPeriod[]>([]);
  const [periodMode, setPeriodMode] = useState<WorkbenchPeriodMode>('all');
  const [selectedFiscalYear, setSelectedFiscalYear] = useState<string>(currentYearStr);
  const [selectedPeriodId, setSelectedPeriodId] = useState<string>('all');
  const [customStartDate, setCustomStartDate] = useState('');
  const [customEndDate, setCustomEndDate] = useState('');

  // Universal Scope Filters
  const [selectedBranch, setSelectedBranch] = useState<string>(
    selectedBranchId || currentUser?.branch_id || 'all'
  );
  const [selectedMemberId, setSelectedMemberId] = useState<string>('all');
  const [membersList, setMembersList] = useState<Member[]>(propMembers);

  // Contextual Filters — Journal Ledgers
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedGlCodes, setSelectedGlCodes] = useState<Set<string>>(new Set());
  const [selectedQuickGl, setSelectedQuickGl] = useState<string>('all');
  const [journalSearchQuery, setJournalSearchQuery] = useState('');

  // Contextual Filters — Member Transaction Audit
  const [memberProductFilter, setMemberProductFilter] = useState<'all' | 'loan' | 'savings' | 'share_capital'>('all');
  const [memberSearchQuery, setMemberSearchQuery] = useState('');

  // Contextual State — Account Ledger Drilldown
  const [selectedAccountLedgerId, setSelectedAccountLedgerId] = useState<string>('');

  // Active Report View
  const [activeTab, setActiveTab] = useState<ReportsView>(initialView || 'subsidiary_ledger');

  // Loaded Datasets
  const [glLines, setGlLines] = useState<any[]>([]);
  const [memberTransactions, setMemberTransactions] = useState<any[]>([]);
  const [journals, setJournals] = useState<JournalEntry[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);

  useEffect(() => {
    setActiveTab(initialView || 'subsidiary_ledger');
  }, [initialView]);

  useEffect(() => {
    if (selectedBranchId !== undefined) {
      setSelectedBranch(selectedBranchId);
    }
  }, [selectedBranchId]);

  useEffect(() => {
    if (accounts.length > 0 && selectedGlCodes.size === 0) {
      const allCodes = new Set(
        accounts.map(a => String(a.account_code || a.code || a.id))
      );
      setSelectedGlCodes(allCodes);
    }
  }, [accounts]);

  // Load accounting periods & members
  useEffect(() => {
    const fetchInitialData = async () => {
      try {
        const [periodsRes, membersRes] = await Promise.all([
          api.getAccountingPeriods().catch(() => ({ success: false, data: [] })),
          api.getMembers().catch(() => ({ success: false, data: [] }))
        ]);

        let loadedPeriods: AccountingPeriod[] = periodsRes.data || [];
        if (loadedPeriods.length === 0) {
          const yr = new Date().getFullYear();
          loadedPeriods = Array.from({ length: 12 }, (_, idx) => {
            const monthNum = idx + 1;
            const mm = String(monthNum).padStart(2, '0');
            const lastDay = new Date(yr, monthNum, 0).getDate();
            const monthName = new Date(yr, idx, 1).toLocaleString('en-US', { month: 'long' });
            return {
              id: `period_${yr}_${mm}`,
              name: `${monthName} ${yr}`,
              start_date: `${yr}-${mm}-01`,
              end_date: `${yr}-${mm}-${String(lastDay).padStart(2, '0')}`,
              status: 'Open',
              fiscal_year: String(yr)
            };
          });
        }
        setPeriods(loadedPeriods);
        if (loadedPeriods.length > 0) {
          const latestYr = String(
            loadedPeriods
              .map(p => Number(p.fiscal_year || (p.start_date ? p.start_date.slice(0, 4) : currentYearStr)))
              .sort((a, b) => b - a)[0]
          );
          setSelectedFiscalYear(latestYr);
        }

        if (membersRes.data && membersRes.data.length > 0) {
          setMembersList(membersRes.data);
        }
      } catch (err) {
        console.error('Failed to load initial report references:', err);
      }
    };

    fetchInitialData();
  }, [currentYearStr]);

  const availableFiscalYears = useMemo(() => {
    const yrSet = new Set<string>();
    const cur = new Date().getFullYear();
    for (let y = cur; y >= cur - 4; y--) {
      yrSet.add(String(y));
    }
    periods.forEach(p => {
      const yr = String(p.fiscal_year || (p.start_date ? p.start_date.slice(0, 4) : '')).trim();
      if (yr) yrSet.add(yr);
    });
    return Array.from(yrSet).sort((a, b) => Number(b) - Number(a));
  }, [periods]);

  const monthlyPeriodsForYear = useMemo(() => {
    const matching = periods
      .filter(p => String(p.fiscal_year || (p.start_date ? p.start_date.slice(0, 4) : '')) === selectedFiscalYear)
      .sort((a, b) => a.start_date.localeCompare(b.start_date));
    if (matching.length > 0) return matching;
    return buildCalendarPeriodsForYear(selectedFiscalYear);
  }, [periods, selectedFiscalYear]);

  const activePeriod = useMemo(() => {
    if (periodMode !== 'monthly') return null;
    return (
      monthlyPeriodsForYear.find(p => p.id === selectedPeriodId) ||
      monthlyPeriodsForYear[0] ||
      null
    );
  }, [periodMode, monthlyPeriodsForYear, selectedPeriodId]);

  const resolvedPeriodScope = useMemo(() => {
    if (periodMode === 'monthly' && activePeriod) {
      const isConfigured = periods.some(p => p.id === activePeriod.id);
      return {
        period_id: isConfigured ? activePeriod.id : undefined,
        fiscal_year: undefined as string | undefined,
        start_date: activePeriod.start_date,
        end_date: activePeriod.end_date,
        slug: activePeriod.id
      };
    }
    if (periodMode === 'yearly' && selectedFiscalYear) {
      return {
        period_id: undefined as string | undefined,
        fiscal_year: selectedFiscalYear,
        start_date: `${selectedFiscalYear}-01-01`,
        end_date: `${selectedFiscalYear}-12-31`,
        slug: `fy_${selectedFiscalYear}`
      };
    }
    if (periodMode === 'custom') {
      return {
        period_id: undefined as string | undefined,
        fiscal_year: undefined as string | undefined,
        start_date: customStartDate || undefined,
        end_date: customEndDate || undefined,
        slug: `${customStartDate || 'start'}_to_${customEndDate || 'end'}`
      };
    }
    return {
      period_id: undefined as string | undefined,
      fiscal_year: undefined as string | undefined,
      start_date: undefined as string | undefined,
      end_date: undefined as string | undefined,
      slug: 'all'
    };
  }, [periodMode, activePeriod, periods, selectedFiscalYear, customStartDate, customEndDate]);

  const loadReportData = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage('');
    try {
      const [glRes, memRes, jnlRes] = await Promise.all([
        api.getReportJournalEntries({
          period_id: resolvedPeriodScope.period_id,
          fiscal_year: resolvedPeriodScope.fiscal_year,
          branch_id: selectedBranch !== 'all' ? selectedBranch : undefined,
          member_id: selectedMemberId !== 'all' ? selectedMemberId : undefined,
          start_date: resolvedPeriodScope.start_date,
          end_date: resolvedPeriodScope.end_date
        }),
        api.getReportMemberTransactions({
          period_id: resolvedPeriodScope.period_id,
          fiscal_year: resolvedPeriodScope.fiscal_year,
          branch_id: selectedBranch !== 'all' ? selectedBranch : undefined,
          member_id: selectedMemberId !== 'all' ? selectedMemberId : undefined,
          start_date: resolvedPeriodScope.start_date,
          end_date: resolvedPeriodScope.end_date
        }),
        api
          .getJournals(selectedBranch !== 'all' ? selectedBranch : undefined)
          .catch(() => ({ success: false, data: [] }))
      ]);

      if (glRes.success && glRes.data) {
        setGlLines(glRes.data.lines || []);
      }
      if (memRes.success && memRes.data) {
        setMemberTransactions(memRes.data.transactions || []);
      }
      if (jnlRes && jnlRes.data) {
        setJournals(Array.isArray(jnlRes.data) ? jnlRes.data : []);
      }
    } catch (err: any) {
      console.error('Failed to load ledger transactions:', err);
      setErrorMessage(err.message || 'Error retrieving accounting period transactions.');
    } finally {
      setIsLoading(false);
    }
  }, [resolvedPeriodScope, selectedBranch, selectedMemberId]);

  useEffect(() => {
    loadReportData();
  }, [loadReportData]);

  const handlePeriodModeChange = (mode: WorkbenchPeriodMode) => {
    setPeriodMode(mode);
    if (mode === 'monthly') {
      const stillMatches = monthlyPeriodsForYear.some(p => p.id === selectedPeriodId);
      if (!stillMatches && monthlyPeriodsForYear.length > 0) {
        const defaultPeriod = monthlyPeriodsForYear.find(p => p.status === 'Open') || monthlyPeriodsForYear[0];
        setSelectedPeriodId(defaultPeriod.id);
      }
    }
  };

  const handleFiscalYearChange = (newYear: string) => {
    setSelectedFiscalYear(newYear);
    if (periodMode === 'monthly') {
      const matching = periods
        .filter(p => String(p.fiscal_year || (p.start_date ? p.start_date.slice(0, 4) : '')) === newYear)
        .sort((a, b) => a.start_date.localeCompare(b.start_date));
      const nextOpts = matching.length > 0 ? matching : buildCalendarPeriodsForYear(newYear);
      const defaultPeriod = nextOpts.find(p => p.status === 'Open') || nextOpts[0];
      if (defaultPeriod) setSelectedPeriodId(defaultPeriod.id);
    }
  };

  const handleBranchChange = (newBranch: string) => {
    setSelectedBranch(newBranch);
    onSelectBranch?.(newBranch);
  };

  const handleCategorySelect = (category: string) => {
    setSelectedCategory(category);
    if (category === 'all') {
      const allCodes = new Set(accounts.map(a => String(a.account_code || a.code || a.id)));
      setSelectedGlCodes(allCodes);
      setSelectedQuickGl('all');
    } else {
      const filteredAccounts = accounts.filter(a => {
        const cat = (a.category || a.type || '').toLowerCase();
        if (category === 'Revenue') return cat === 'revenue' || cat === 'income';
        return cat === category.toLowerCase();
      });
      const codes = new Set(filteredAccounts.map(a => String(a.account_code || a.code || a.id)));
      setSelectedGlCodes(codes);
      setSelectedQuickGl('all');
    }
  };

  const handleQuickGlChange = (val: string) => {
    setSelectedQuickGl(val);
    if (!val || val === 'all') {
      if (selectedCategory !== 'all') {
        handleCategorySelect(selectedCategory);
      } else {
        const allCodes = new Set(accounts.map(a => String(a.account_code || a.code || a.id)));
        setSelectedGlCodes(allCodes);
      }
    } else {
      setSelectedGlCodes(new Set([val]));
    }
  };

  const handleResetFilters = () => {
    setSelectedBranch('all');
    onSelectBranch?.('all');
    setSelectedMemberId('all');
    setSelectedCategory('all');
    setSelectedQuickGl('all');
    setJournalSearchQuery('');
    setMemberProductFilter('all');
    setMemberSearchQuery('');
    setPeriodMode('all');
    setCustomStartDate('');
    setCustomEndDate('');
    const allCodes = new Set(accounts.map(a => String(a.account_code || a.code || a.id)));
    setSelectedGlCodes(allCodes);
    setSelectedPeriodId('all');
  };

  const isGlobalFilterActive =
    selectedBranch !== 'all' ||
    selectedMemberId !== 'all' ||
    periodMode !== 'all';

  const isAnyFilterActive =
    isGlobalFilterActive ||
    selectedCategory !== 'all' ||
    selectedQuickGl !== 'all' ||
    journalSearchQuery.trim() !== '' ||
    memberProductFilter !== 'all' ||
    memberSearchQuery.trim() !== '';

  // Filtered GL Lines
  const filteredGlLines = useMemo(() => {
    let lines = glLines;

    if (selectedGlCodes.size > 0 && selectedGlCodes.size < accounts.length) {
      lines = lines.filter(line => {
        const code = String(line.account_code || line.account_id);
        return selectedGlCodes.has(code) || selectedGlCodes.has(line.account_id);
      });
    }

    if (journalSearchQuery.trim()) {
      const q = journalSearchQuery.toLowerCase().trim();
      lines = lines.filter(l =>
        (l.voucher_number || '').toLowerCase().includes(q) ||
        (l.reference_id || '').toLowerCase().includes(q) ||
        (l.description || '').toLowerCase().includes(q) ||
        (l.account_name || '').toLowerCase().includes(q) ||
        (l.account_code || '').toLowerCase().includes(q) ||
        (l.member_name || '').toLowerCase().includes(q) ||
        (l.destination_gl_account || l.contra_gl_account || '').toLowerCase().includes(q)
      );
    }

    return lines;
  }, [glLines, selectedGlCodes, accounts.length, journalSearchQuery]);

  // Filtered Member Transactions (Properly wired to product filter & search query)
  const filteredMemberTransactions = useMemo(() => {
    let rows = memberTransactions;

    if (memberProductFilter !== 'all') {
      rows = rows.filter(t => {
        const pt = String(t.product_type || '').toLowerCase();
        if (memberProductFilter === 'loan') return pt.includes('loan');
        if (memberProductFilter === 'savings') return pt.includes('saving') || pt.includes('deposit');
        if (memberProductFilter === 'share_capital') {
          return pt.includes('share') || pt.includes('cbu') || pt.includes('capital');
        }
        return true;
      });
    }

    if (memberSearchQuery.trim()) {
      const q = memberSearchQuery.toLowerCase().trim();
      rows = rows.filter(t =>
        (t.member_no || '').toLowerCase().includes(q) ||
        (t.member_name || '').toLowerCase().includes(q) ||
        (t.product_type || '').toLowerCase().includes(q) ||
        (t.reference_no || '').toLowerCase().includes(q) ||
        (t.description || '').toLowerCase().includes(q) ||
        (t.gl_code || '').toLowerCase().includes(q) ||
        (t.gl_name || '').toLowerCase().includes(q) ||
        (t.destination_gl_account || t.contra_gl_account || '').toLowerCase().includes(q) ||
        (t.branch_name || '').toLowerCase().includes(q)
      );
    }

    return rows;
  }, [memberTransactions, memberProductFilter, memberSearchQuery]);

  // Calculated Totals
  const glTotals = useMemo(() => {
    const totalDebit = filteredGlLines.reduce((s, l) => s + (Number(l.debit) || 0), 0);
    const totalCredit = filteredGlLines.reduce((s, l) => s + (Number(l.credit) || 0), 0);
    return {
      totalDebit,
      totalCredit,
      netBalance: totalDebit - totalCredit,
      rowCount: filteredGlLines.length
    };
  }, [filteredGlLines]);

  const memberTotals = useMemo(() => {
    const totalDebit = filteredMemberTransactions.reduce((s, t) => s + (Number(t.debit) || 0), 0);
    const totalCredit = filteredMemberTransactions.reduce((s, t) => s + (Number(t.credit) || 0), 0);
    const totalPrincipal = filteredMemberTransactions.reduce(
      (s, t) => s + (Number(t.principal_amount || t.principal_paid || t.principal || 0) || 0),
      0
    );
    const totalInterest = filteredMemberTransactions.reduce(
      (s, t) => s + (Number(t.interest_amount || t.interest_paid || t.interest || 0) || 0),
      0
    );
    const uniqueMembers = new Set(
      filteredMemberTransactions.map(t => t.member_id || t.member_no).filter(Boolean)
    ).size;

    return {
      totalDebit,
      totalCredit,
      netBalance: totalCredit - totalDebit,
      totalPrincipal,
      totalInterest,
      uniqueMembers,
      rowCount: filteredMemberTransactions.length
    };
  }, [filteredMemberTransactions]);

  const activeTotals = activeTab === 'journal_ledger' ? glTotals : memberTotals;

  const formatMoney = (val: number) =>
    new Intl.NumberFormat('en-PH', {
      style: 'currency',
      currency: 'PHP',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    }).format(val || 0);

  const activeBranchName = useMemo(() => {
    if (selectedBranch === 'all') return 'Consolidated (All Branches)';
    return branches.find(b => b.id === selectedBranch)?.name || 'Branch';
  }, [selectedBranch, branches]);

  const selectedMemberName = useMemo(() => {
    if (selectedMemberId === 'all') return undefined;
    const m = membersList.find(mem => mem.id === selectedMemberId);
    return m ? `${m.member_no || ''} - ${m.first_name} ${m.last_name}` : undefined;
  }, [selectedMemberId, membersList]);

  const activePeriodLabel = useMemo(() => {
    if (periodMode === 'monthly' && activePeriod) {
      return `${activePeriod.name} (${activePeriod.start_date} to ${activePeriod.end_date})`;
    }
    if (periodMode === 'yearly') {
      return `Fiscal Year ${selectedFiscalYear} (${selectedFiscalYear}-01-01 to ${selectedFiscalYear}-12-31)`;
    }
    if (periodMode === 'custom') {
      return `${customStartDate || 'Beginning'} to ${customEndDate || 'Present'}`;
    }
    return 'All Accounting Periods';
  }, [periodMode, activePeriod, selectedFiscalYear, customStartDate, customEndDate]);

  const memberOptions: SearchableOption[] = useMemo(() => {
    return [
      { value: 'all', label: `All Members (${membersList.length})`, badge: 'All' },
      ...membersList.map(m => ({
        value: m.id,
        label: `${m.first_name} ${m.last_name}`,
        code: m.member_no || 'MEM',
        description: m.address ? `${m.address} · ${m.contact_no || ''}` : m.contact_no || '',
        searchTerms: `${m.member_no || ''} ${m.first_name || ''} ${m.last_name || ''} ${m.contact_no || ''} ${m.tin || ''}`
      }))
    ];
  }, [membersList]);

  const glAccountOptions: SearchableOption[] = useMemo(() => {
    return [
      { value: 'all', label: `All GL Accounts (${accounts.length})`, badge: 'All' },
      ...accounts.map(a => {
        const code = String(a.account_code || a.code || a.id);
        return {
          value: code,
          label: a.name,
          code: code,
          type: a.type || a.category,
          searchTerms: `${code} ${a.name} ${a.type || a.category || ''} ${a.normal_balance || ''}`
        };
      })
    ];
  }, [accounts]);

  // Excel Grid Columns — GL Lines
  const glColumns: ExcelColumn<any>[] = useMemo(
    () => [
      {
        key: 'posting_date',
        header: 'Posting Date',
        width: '110px',
        sortable: true,
        filterable: true,
        render: v => <span className="font-mono tabular-nums text-xs text-slate-300">{v}</span>
      },
      {
        key: 'voucher_number',
        header: 'Voucher #',
        width: '130px',
        sortable: true,
        filterable: true,
        render: v => (
          <span className="font-mono tabular-nums text-xs font-semibold text-emerald-400">{v}</span>
        )
      },
      {
        key: 'reference_id',
        header: 'Reference ID / Ref',
        width: '150px',
        sortable: true,
        filterable: true,
        render: (v, row) => (
          <span className="font-mono tabular-nums text-xs font-semibold text-amber-400">
            {v || row.voucher_number || '-'}
          </span>
        )
      },
      {
        key: 'account_code',
        header: 'GL Code',
        width: '100px',
        sortable: true,
        filterable: true,
        render: v => <span className="font-mono tabular-nums text-xs text-slate-400">{v}</span>
      },
      {
        key: 'account_name',
        header: 'Account Title',
        width: '240px',
        sortable: true,
        filterable: true,
        render: (v, row) => (
          <div>
            <span className="font-medium text-xs text-white">{v}</span>
            <span className="block text-[10px] text-slate-400">{row.account_category}</span>
          </div>
        )
      },
      {
        key: 'description',
        header: 'Memo / Description',
        width: '280px',
        sortable: true,
        filterable: true,
        render: (v, row) => (
          <div className="truncate text-xs text-slate-300" title={v}>
            <span>{v}</span>
            {row.member_name && (
              <span className="ml-1 text-[10px] text-emerald-400 font-medium">
                ({row.member_name})
              </span>
            )}
          </div>
        )
      },
      {
        key: 'debit',
        header: 'Debit (₱)',
        width: '130px',
        align: 'right',
        type: 'currency',
        sortable: true,
        render: v => (
          <span className="font-mono text-xs tabular-nums text-slate-200">
            {Number(v) > 0 ? Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '-'}
          </span>
        )
      },
      {
        key: 'credit',
        header: 'Credit (₱)',
        width: '130px',
        align: 'right',
        type: 'currency',
        sortable: true,
        render: v => (
          <span className="font-mono text-xs tabular-nums text-slate-200">
            {Number(v) > 0 ? Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '-'}
          </span>
        )
      },
      {
        key: 'branch_name',
        header: 'Branch',
        width: '140px',
        sortable: true,
        filterable: true,
        render: v => <span className="text-xs text-slate-400">{v}</span>
      }
    ],
    []
  );

  // Excel Grid Columns — Member Transactions
  const memberColumns: ExcelColumn<any>[] = useMemo(
    () => [
      {
        key: 'date',
        header: 'Date',
        width: '110px',
        sortable: true,
        filterable: true,
        render: v => <span className="font-mono tabular-nums text-xs text-slate-300">{v}</span>
      },
      {
        key: 'member_no',
        header: 'Member #',
        width: '110px',
        sortable: true,
        filterable: true,
        render: v => <span className="font-mono tabular-nums text-xs text-slate-300">{v}</span>
      },
      {
        key: 'member_name',
        header: 'Member Full Name',
        width: '200px',
        sortable: true,
        filterable: true,
        render: v => <span className="font-semibold text-xs text-white">{v}</span>
      },
      {
        key: 'product_type',
        header: 'Product Category',
        width: '140px',
        sortable: true,
        filterable: true,
        render: v => <span className="text-xs text-emerald-400 font-medium">{v}</span>
      },
      {
        key: 'reference_no',
        header: 'Ref / OR #',
        width: '130px',
        sortable: true,
        filterable: true,
        render: v => (
          <span className="font-mono tabular-nums text-xs font-semibold text-amber-400">{v}</span>
        )
      },
      {
        key: 'description',
        header: 'Transaction Details',
        width: '260px',
        sortable: true,
        filterable: true,
        render: v => (
          <span className="text-xs text-slate-300 truncate block" title={v}>
            {v}
          </span>
        )
      },
      {
        key: 'gl_code',
        header: 'GL Code',
        width: '100px',
        sortable: true,
        filterable: true,
        render: (v, row) => (
          <span className="font-mono tabular-nums text-xs text-slate-400" title={row.gl_name}>
            {v}
          </span>
        )
      },
      {
        key: 'destination_gl_account',
        header: 'Money Destination / Contra GL',
        width: '230px',
        sortable: true,
        filterable: true,
        render: (v, row) => {
          const val =
            v ||
            row.contra_gl_account ||
            (row.destination_gl_code ? `${row.destination_gl_code} - ${row.destination_gl_name}` : '-');
          return (
            <div className="truncate font-mono text-xs text-emerald-400 font-medium" title={val}>
              {val}
            </div>
          );
        }
      },
      {
        key: 'debit',
        header: 'Debit / Out (₱)',
        width: '130px',
        align: 'right',
        type: 'currency',
        sortable: true,
        render: v => (
          <span className="font-mono text-xs tabular-nums text-slate-200">
            {Number(v) > 0 ? Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '-'}
          </span>
        )
      },
      {
        key: 'credit',
        header: 'Credit / In (₱)',
        width: '130px',
        align: 'right',
        type: 'currency',
        sortable: true,
        render: v => (
          <span className="font-mono text-xs tabular-nums text-slate-200">
            {Number(v) > 0 ? Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '-'}
          </span>
        )
      },
      {
        key: 'principal_amount',
        header: 'Principal (₱)',
        width: '130px',
        align: 'right',
        type: 'currency',
        sortable: true,
        render: (v, row) => {
          const val = Number(v || row.principal_paid || row.principal || 0);
          return (
            <span className="font-mono text-xs tabular-nums text-emerald-400 font-semibold">
              {val > 0 ? val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '-'}
            </span>
          );
        }
      },
      {
        key: 'interest_amount',
        header: 'Interest (₱)',
        width: '130px',
        align: 'right',
        type: 'currency',
        sortable: true,
        render: (v, row) => {
          const val = Number(v || row.interest_paid || row.interest || 0);
          return (
            <span className="font-mono text-xs tabular-nums text-amber-400 font-semibold">
              {val > 0 ? val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '-'}
            </span>
          );
        }
      },
      {
        key: 'branch_name',
        header: 'Branch',
        width: '140px',
        sortable: true,
        filterable: true,
        render: v => <span className="text-xs text-slate-400">{v}</span>
      }
    ],
    []
  );

  // CSV Export handler (for Journal Ledgers & Member Transaction Audit)
  const handleExportCSV = () => {
    const csvRows: string[] = [];

    if (activeTab === 'journal_ledger') {
      csvRows.push(`"General Ledger Journal Postings Audit - ${activeBranchName}"`);
      csvRows.push(`"Accounting Period:","${activePeriodLabel}"`);
      csvRows.push(`"GL Scope:","${selectedGlCodes.size} of ${accounts.length} GL Accounts Selected"`);
      if (selectedMemberName) csvRows.push(`"Member Filter:","${selectedMemberName}"`);
      csvRows.push(`"Generated:","${new Date().toLocaleString()}"`);
      csvRows.push('');
      csvRows.push(
        '"Posting Date","Voucher Number","Reference ID","GL Code","Account Name","Category","Memo / Description","Member Name","Money Destination / Contra GL","Debit (PHP)","Credit (PHP)","Branch"'
      );

      filteredGlLines.forEach(l => {
        const desc = (l.description || '').replace(/"/g, '""');
        const mem = (l.member_name || '').replace(/"/g, '""');
        const acc = (l.account_name || '').replace(/"/g, '""');
        const dest = (
          l.destination_gl_account ||
          l.contra_gl_account ||
          (l.destination_gl_code ? `${l.destination_gl_code} - ${l.destination_gl_name}` : '') ||
          ''
        ).replace(/"/g, '""');
        csvRows.push(
          `"${l.posting_date}","${l.voucher_number}","${l.reference_id || l.voucher_number || ''}","${l.account_code}","${acc}","${l.account_category || ''}","${desc}","${mem}","${dest}",${Number(l.debit || 0).toFixed(2)},${Number(l.credit || 0).toFixed(2)},"${l.branch_name || ''}"`
        );
      });

      csvRows.push(
        `"TOTALS","","","","","","","","",${glTotals.totalDebit.toFixed(2)},${glTotals.totalCredit.toFixed(2)},""`
      );
    } else {
      csvRows.push(`"Member Subsidiary Ledger Transaction Audit - ${activeBranchName}"`);
      csvRows.push(`"Accounting Period:","${activePeriodLabel}"`);
      if (selectedMemberName) csvRows.push(`"Member Filter:","${selectedMemberName}"`);
      if (memberProductFilter !== 'all') csvRows.push(`"Product Filter:","${memberProductFilter}"`);
      csvRows.push(`"Generated:","${new Date().toLocaleString()}"`);
      csvRows.push('');
      csvRows.push(
        '"Date","Member Number","Member Name","Product Type","Reference #","Description","GL Code","Money Destination / Contra GL","Debit / Out (PHP)","Credit / In (PHP)","Principal (PHP)","Interest (PHP)","Branch"'
      );

      filteredMemberTransactions.forEach(t => {
        const mem = (t.member_name || '').replace(/"/g, '""');
        const desc = (t.description || '').replace(/"/g, '""');
        const dest = (
          t.destination_gl_account ||
          t.contra_gl_account ||
          (t.destination_gl_code ? `${t.destination_gl_code} - ${t.destination_gl_name}` : '') ||
          ''
        ).replace(/"/g, '""');
        const principal = Number(t.principal_amount || t.principal_paid || t.principal || 0);
        const interest = Number(t.interest_amount || t.interest_paid || t.interest || 0);
        csvRows.push(
          `"${t.date}","${t.member_no}","${mem}","${t.product_type}","${t.reference_no}","${desc}","${t.gl_code || ''}","${dest}",${Number(t.debit || 0).toFixed(2)},${Number(t.credit || 0).toFixed(2)},${principal.toFixed(2)},${interest.toFixed(2)},"${t.branch_name || ''}"`
        );
      });

      csvRows.push(
        `"TOTALS","","","","","","","",${memberTotals.totalDebit.toFixed(2)},${memberTotals.totalCredit.toFixed(2)},${memberTotals.totalPrincipal.toFixed(2)},${memberTotals.totalInterest.toFixed(2)},""`
      );
    }

    const blob = new Blob([csvRows.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `coopflex_${activeTab}_${activePeriod?.id || 'export'}_${Date.now()}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const reportsViewMeta: Record<ReportsView, { title: string; subtitle: string }> = {
    subsidiary_ledger: {
      title: 'Subsidiary Ledgers (SL)',
      subtitle: 'Loans, Savings & Share Capital member balances and transaction movements.'
    },
    member_ledger: {
      title: 'Member Transaction Audit',
      subtitle: `Chronological receipts, cashflows & destination GLs (${filteredMemberTransactions.length} rows).`
    },
    journal_ledger: {
      title: 'Journal Ledgers (JV & Postings)',
      subtitle: `Double-entry voucher lines with Dr/Cr equilibrium check (${filteredGlLines.length} lines).`
    },
    account_ledger: {
      title: 'Account Ledger Drilldown',
      subtitle: 'Running T-account statement for any individual General Ledger account.'
    },
    report_templates: {
      title: 'Reports Template',
      subtitle: 'Create and manage reusable report templates and their selected General Ledger accounts.'
    }
  };

  const activeMeta = reportsViewMeta[activeTab] || reportsViewMeta.subsidiary_ledger;
  const supportsHeaderPrintExport = activeTab === 'journal_ledger' || activeTab === 'member_ledger';

  return (
    <div className="space-y-4">
      {/* ========================================================
          1. WORKBENCH HEADER & PRIMARY ACTIONS
          ======================================================== */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start space-x-3.5 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-center text-emerald-400 shrink-0">
            <FileSpreadsheet className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
              <span className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
                Reports &amp; Ledger Workbench
              </span>
              <span className="text-xs text-slate-400 font-medium">
                · CDA Accounting Standards
              </span>
            </div>
            <h1 className="text-lg font-bold text-white tracking-tight mt-0.5">
              {activeMeta.title}
            </h1>
            <p className="text-xs text-slate-400 mt-0.5 truncate">
              {activeMeta.subtitle}
            </p>
          </div>
        </div>

        {/* Single Source of Truth Header Controls */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {supportsHeaderPrintExport && (
            <>
              <button
                type="button"
                onClick={handleExportCSV}
                disabled={isLoading}
                className="flex items-center space-x-1.5 px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-xl text-xs font-semibold transition cursor-pointer whitespace-nowrap disabled:opacity-50"
                title="Download RFC-4180 CSV audit export"
              >
                <Download className="w-3.5 h-3.5 text-emerald-400" />
                <span>Export CSV</span>
              </button>

              <button
                type="button"
                onClick={() => setIsPrintModalOpen(true)}
                disabled={isLoading}
                className="flex items-center space-x-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-semibold shadow-sm transition cursor-pointer whitespace-nowrap disabled:opacity-50"
                title="Open audit-ready printable document preview"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print / PDF</span>
              </button>
            </>
          )}

          {activeTab !== 'report_templates' && (
            <button
              type="button"
              onClick={loadReportData}
              disabled={isLoading}
              className="flex items-center space-x-1.5 px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl border border-slate-700 text-xs font-semibold transition cursor-pointer whitespace-nowrap disabled:opacity-50"
              title="Refresh ledger data"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-emerald-400' : 'text-slate-300'}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
          )}
        </div>
      </div>

      {/* ========================================================
          2. UNIFIED GLOBAL + CONTEXTUAL FILTER WORKBENCH
          ======================================================== */}
      {activeTab !== 'report_templates' && (
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3">
        {/* Row 1: Universal Scope Controls (Shared Across All 4 Reports) */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {/* Branch Scope */}
          <div className="hidden">
            <label className="text-xs font-medium text-slate-300 mb-1 flex items-center space-x-1.5">
              <Building2 className="w-3.5 h-3.5 text-emerald-400" />
              <span>Branch Scope</span>
            </label>
            <select
              value={selectedBranch}
              disabled
              onChange={e => handleBranchChange(e.target.value)}
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500 cursor-pointer"
            >
              <option value="all">Consolidated (All Branches)</option>
              {branches.map(b => (
                <option key={b.id} value={b.id}>
                  {b.name} ({b.code})
                </option>
              ))}
            </select>
          </div>

          {/* Accounting Period / Fiscal Year / Custom Dates */}
          <div className="md:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
              <label className="text-xs font-medium text-slate-300 flex items-center space-x-1.5">
                <Calendar className="w-3.5 h-3.5 text-emerald-400" />
                <span>Accounting Period / Fiscal Year</span>
              </label>
              <div className="flex flex-wrap items-center gap-1">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'monthly', label: 'Monthly' },
                    { id: 'yearly', label: 'Yearly' },
                    { id: 'custom', label: 'Custom Dates' }
                  ] as const
                ).map(m => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => handlePeriodModeChange(m.id)}
                    className={`px-2 py-0.5 rounded-md text-[11px] font-semibold transition cursor-pointer ${
                      periodMode === m.id
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-950 text-slate-400 hover:text-white border border-slate-800'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            {periodMode === 'all' && (
              <div className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-300">
                All Accounting Periods (Complete History)
              </div>
            )}

            {periodMode === 'monthly' && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <select
                  value={selectedFiscalYear}
                  onChange={e => handleFiscalYearChange(e.target.value)}
                  aria-label="Fiscal Year"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500 cursor-pointer"
                >
                  {availableFiscalYears.map(yr => (
                    <option key={yr} value={yr}>
                      FY {yr}
                    </option>
                  ))}
                </select>
                <select
                  value={activePeriod?.id || selectedPeriodId}
                  onChange={e => setSelectedPeriodId(e.target.value)}
                  aria-label="Monthly Period"
                  className="sm:col-span-2 w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500 cursor-pointer"
                >
                  {monthlyPeriodsForYear.map(period => (
                    <option key={period.id} value={period.id}>
                      {period.name} ({period.start_date} → {period.end_date})
                      {period.status && period.status !== 'Calendar' ? ` · ${period.status}` : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {periodMode === 'yearly' && (
              <select
                value={selectedFiscalYear}
                onChange={e => handleFiscalYearChange(e.target.value)}
                aria-label="Fiscal Year"
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500 cursor-pointer"
              >
                {availableFiscalYears.map(yr => (
                  <option key={yr} value={yr}>
                    Fiscal Year {yr} (January 01 – December 31, {yr})
                  </option>
                ))}
              </select>
            )}

            {periodMode === 'custom' && (
              <div className="grid grid-cols-2 gap-1.5">
                <input
                  type="date"
                  value={customStartDate}
                  onChange={e => setCustomStartDate(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-emerald-500"
                  title="Start Date"
                />
                <input
                  type="date"
                  value={customEndDate}
                  onChange={e => setCustomEndDate(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-emerald-500"
                  title="End Date"
                />
              </div>
            )}
          </div>

          {/* Member Filter */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-medium text-slate-300 flex items-center space-x-1.5">
                <Users className="w-3.5 h-3.5 text-emerald-400" />
                <span>Member Scope</span>
              </label>
              {selectedMemberId !== 'all' && (
                <button
                  type="button"
                  onClick={() => setSelectedMemberId('all')}
                  className="text-[11px] text-rose-400 hover:text-rose-300 cursor-pointer flex items-center space-x-0.5"
                >
                  <X className="w-3 h-3" />
                  <span>Clear</span>
                </button>
              )}
            </div>
            <SearchableSelect
              options={memberOptions}
              value={selectedMemberId}
              onChange={setSelectedMemberId}
              placeholder="All Members (Consolidated)..."
              searchPlaceholder="Search member name, ID, or contact..."
              alwaysShowSearch={true}
              icon={<Users className="w-3.5 h-3.5 text-emerald-400" />}
              buttonClassName="py-2 text-xs bg-slate-950"
            />
          </div>
        </div>

        {/* Row 2 (Contextual): Journal Ledgers Filters */}
        {activeTab === 'journal_ledger' && (
          <div className="pt-3 border-t border-slate-800/80 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
            {/* Account Class Segmented Buttons */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-slate-400 font-medium mr-1 flex items-center space-x-1">
                <Filter className="w-3.5 h-3.5 text-emerald-400" />
                <span>Account Class:</span>
              </span>
              {[
                { key: 'all', label: 'All Classes' },
                { key: 'Asset', label: 'Assets' },
                { key: 'Liability', label: 'Liabilities' },
                { key: 'Equity', label: 'Equity' },
                { key: 'Revenue', label: 'Revenue' },
                { key: 'Expense', label: 'Expenses' }
              ].map(cat => (
                <button
                  key={cat.key}
                  type="button"
                  onClick={() => handleCategorySelect(cat.key)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                    selectedCategory === cat.key
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'bg-slate-950 text-slate-300 hover:text-white border border-slate-800'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            {/* Specific GL Account + Quick Text Search */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
              <div className="w-full sm:w-64">
                <SearchableSelect
                  options={glAccountOptions}
                  value={selectedQuickGl}
                  onChange={handleQuickGlChange}
                  placeholder="All GL Accounts..."
                  searchPlaceholder="Filter GL by code or title..."
                  showGLTypeBadge={true}
                  alwaysShowSearch={true}
                  icon={<Layers className="w-3.5 h-3.5 text-emerald-400" />}
                  buttonClassName="py-1.5 text-xs bg-slate-950"
                />
              </div>

              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search voucher, ref, memo, GL..."
                  value={journalSearchQuery}
                  onChange={e => setJournalSearchQuery(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl pl-8 pr-7 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                />
                {journalSearchQuery && (
                  <button
                    type="button"
                    onClick={() => setJournalSearchQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Row 2 (Contextual): Member Transaction Audit Filters */}
        {activeTab === 'member_ledger' && (
          <div className="pt-3 border-t border-slate-800/80 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-slate-400 font-medium mr-1 flex items-center space-x-1">
                <Filter className="w-3.5 h-3.5 text-emerald-400" />
                <span>Product Type:</span>
              </span>
              {[
                { key: 'all' as const, label: 'All Products' },
                { key: 'loan' as const, label: 'Loans' },
                { key: 'savings' as const, label: 'Savings' },
                { key: 'share_capital' as const, label: 'Share Capital (CBU)' }
              ].map(pt => (
                <button
                  key={pt.key}
                  type="button"
                  onClick={() => setMemberProductFilter(pt.key)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                    memberProductFilter === pt.key
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'bg-slate-950 text-slate-300 hover:text-white border border-slate-800'
                  }`}
                >
                  {pt.label}
                </button>
              ))}
            </div>

            <div className="relative w-full lg:w-80">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search OR #, member, particulars, GL..."
                value={memberSearchQuery}
                onChange={e => setMemberSearchQuery(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl pl-8 pr-7 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
              />
              {memberSearchQuery && (
                <button
                  type="button"
                  onClick={() => setMemberSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        )}

        {/* Active Scope Metadata Strip (Clean Unboxed Text with · Separators) */}
        <div className="pt-2.5 border-t border-slate-800/70 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px]">
            <span>
              Scope: <strong className="text-white font-medium">{activeBranchName}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Period: <strong className="text-white font-medium">{activePeriodLabel}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Member: <strong className="text-white font-medium">{selectedMemberName || 'All Members'}</strong>
            </span>
            {activeTab === 'journal_ledger' && selectedGlCodes.size !== accounts.length && (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  GL Scope:{' '}
                  <strong className="text-emerald-400 font-medium tabular-nums">
                    {selectedGlCodes.size} of {accounts.length} accounts
                  </strong>
                </span>
              </>
            )}
          </div>

          {isAnyFilterActive && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="flex items-center space-x-1 text-[11px] font-medium text-slate-300 hover:text-rose-400 transition cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset Filters</span>
            </button>
          )}
        </div>
      </div>
      )}

      {/* Error Message */}
      {activeTab !== 'report_templates' && errorMessage && (
        <div className="p-3.5 rounded-xl bg-rose-950/60 border border-rose-500/40 text-rose-200 text-xs flex items-center space-x-2">
          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* ========================================================
          4. ACTIVE REPORT WORKSPACE
          ======================================================== */}

      {/* VIEW 1: SUBSIDIARY LEDGERS */}
      {activeTab === 'subsidiary_ledger' && (
        <SubsidiaryLedgerReport
          hideHeader={true}
          branchId={selectedBranch}
          branches={branches}
          members={membersList}
          glAccounts={accounts}
          currentUser={currentUser}
          coopProfile={coopProfile}
          periodId={resolvedPeriodScope.period_id}
          startDate={resolvedPeriodScope.start_date}
          endDate={resolvedPeriodScope.end_date}
          periodName={activePeriodLabel}
          selectedMemberId={selectedMemberId}
          onSelectMember={setSelectedMemberId}
        />
      )}

      {/* VIEW 2: JOURNAL LEDGERS (JV & GENERAL JOURNAL) */}
      {activeTab === 'journal_ledger' && (
        <div className="space-y-4">
          {/* At-a-Glance Summary Metrics Above Data Grid */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-xl bg-slate-900 border border-slate-800">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block">
                Voucher Lines
              </span>
              <span className="text-lg font-bold font-mono tabular-nums text-white mt-1 block">
                {glTotals.rowCount.toLocaleString()}
              </span>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-900 border border-slate-800">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block">
                Total Debits (Dr)
              </span>
              <span className="text-lg font-bold font-mono tabular-nums text-emerald-400 mt-1 block">
                {formatMoney(glTotals.totalDebit)}
              </span>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-900 border border-slate-800">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block">
                Total Credits (Cr)
              </span>
              <span className="text-lg font-bold font-mono tabular-nums text-blue-400 mt-1 block">
                {formatMoney(glTotals.totalCredit)}
              </span>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-900 border border-slate-800">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block">
                Equilibrium Check
              </span>
              {Math.abs(glTotals.netBalance) < 0.01 ? (
                <div className="flex items-center space-x-1.5 mt-1 text-emerald-400">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span className="text-base font-bold font-mono tabular-nums">
                    Balanced · ₱0.00
                  </span>
                </div>
              ) : (
                <div className="flex items-center space-x-1.5 mt-1 text-rose-400">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span className="text-base font-bold font-mono tabular-nums">
                    Variance · {formatMoney(glTotals.netBalance)}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* General Ledger Table View */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-sm">
            <ExcelGridTable
              data={filteredGlLines}
              columns={glColumns}
              title={`Journal Ledgers & Postings · ${activePeriodLabel}`}
              subtitle={`Showing ${filteredGlLines.length} double-entry voucher lines for ${activeBranchName}.`}
              exportFileName={`journal_ledgers_${resolvedPeriodScope.slug}`}
              defaultSortKey="posting_date"
              defaultSortDir="asc"
              isLoading={isLoading}
              emptyMessage="No journal voucher postings found matching the selected accounting period and filters."
            />
          </div>
        </div>
      )}

      {/* VIEW 3: ACCOUNT LEDGER DRILLDOWN */}
      {activeTab === 'account_ledger' && (
        <AccountLedgerReport
          accounts={accounts}
          journals={journals}
          branches={branches}
          selectedBranch={selectedBranch}
          members={membersList}
          selectedMemberId={selectedMemberId}
          onSelectMember={setSelectedMemberId}
          startDate={resolvedPeriodScope.start_date}
          endDate={resolvedPeriodScope.end_date}
          selectedAccountId={selectedAccountLedgerId || undefined}
          onSelectAccount={setSelectedAccountLedgerId}
          hideHeaderFilters={true}
        />
      )}

      {/* VIEW 4: MEMBER TRANSACTION AUDIT */}
      {activeTab === 'member_ledger' && (
        <div className="space-y-4">
          {/* At-a-Glance Member Cashflow Summary Above Data Grid */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-xl bg-slate-900 border border-slate-800">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block">
                Transactions
              </span>
              <div className="flex items-baseline space-x-2 mt-1">
                <span className="text-lg font-bold font-mono tabular-nums text-white">
                  {memberTotals.rowCount.toLocaleString()}
                </span>
                <span className="text-xs text-slate-400 tabular-nums">
                  · {memberTotals.uniqueMembers} members
                </span>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-900 border border-slate-800">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block">
                Total Debit / Outflow
              </span>
              <span className="text-lg font-bold font-mono tabular-nums text-emerald-400 mt-1 block">
                {formatMoney(memberTotals.totalDebit)}
              </span>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-900 border border-slate-800">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block">
                Total Credit / Inflow
              </span>
              <span className="text-lg font-bold font-mono tabular-nums text-blue-400 mt-1 block">
                {formatMoney(memberTotals.totalCredit)}
              </span>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-900 border border-slate-800">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block">
                Principal & Interest
              </span>
              <div className="text-xs font-mono tabular-nums text-slate-300 mt-1.5 space-y-0.5">
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Principal:</span>
                  <span className="font-bold text-emerald-400">{formatMoney(memberTotals.totalPrincipal)}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Interest:</span>
                  <span className="font-bold text-amber-400">{formatMoney(memberTotals.totalInterest)}</span>
                </div>
              </div>
            </div>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-sm">
            <ExcelGridTable
              data={filteredMemberTransactions}
              columns={memberColumns}
              title={`Member Transaction Audit · ${activePeriodLabel}`}
              subtitle={`Chronological Savings, Share Capital (CBU), and Loan movements for ${activeBranchName}.`}
              exportFileName={`member_audit_${resolvedPeriodScope.slug}`}
              defaultSortKey="date"
              defaultSortDir="asc"
              isLoading={isLoading}
              emptyMessage="No member transactions found matching the selected filters."
            />
          </div>
        </div>
      )}

      {activeTab === 'report_templates' && (
        <ReportTemplatesSubpage accounts={accounts} branchId={selectedBranchId} />
      )}

      {/* Printable Report Modal */}
      <PrintableReportModal
        isOpen={isPrintModalOpen}
        onClose={() => setIsPrintModalOpen(false)}
        coopProfile={coopProfile}
        currentUser={currentUser}
        periodName={activePeriodLabel}
        startDate={resolvedPeriodScope.start_date || ''}
        endDate={resolvedPeriodScope.end_date || ''}
        branchName={activeBranchName}
        activeSheet={activeTab === 'journal_ledger' ? 'gl' : 'member'}
        selectedGlAccountsCount={selectedGlCodes.size}
        totalGlAccountsCount={accounts.length}
        selectedMemberName={selectedMemberName}
        glLines={filteredGlLines}
        memberTransactions={filteredMemberTransactions}
        totals={activeTotals}
      />
    </div>
  );
};
