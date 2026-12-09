import React, { useState, useEffect, useRef } from 'react';
import {
  LayoutDashboard,
  Settings2,
  Users,
  Sliders,
  CreditCard,
  Coins,
  BookOpen,
  BarChart3,
  FileSpreadsheet,
  ShieldCheck,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  UserCircle,
  UserCheck,
  X,
  FolderOpen,
  ShieldAlert,
  Scroll,
  Activity,
  Scale,
  Layers,
  ArrowDownLeft,
  ArrowUpRight,
  LayoutGrid,
  FileText,
  ArrowLeftRight,
  Landmark,
  Building2,
  Hash,
  TrendingUp,
  Wallet
} from 'lucide-react';
import { FeatureToggle, User } from '../types';
import type { AccountingTabKey } from './operations/AccountingModule';
import type { MembersViewMode } from './operations/MembersModule';
import type { SheetKey } from './config/ExcelWorkbench';
import type { FinancialReportType } from './reports/FinancialReportsView';
import type { ReportsView } from './reports/ReportsModule';

export type TabKey =
  | 'superadmin_console'
  | 'dashboard'
  | 'configuration'
  | 'excel_workbench'
  | 'members'
  | 'member_profile'
  | 'member_fields'
  | 'journal_fields'
  | 'user_documents'
  | 'board_resolutions'
  | 'user_profile'
  | 'loans'
  | 'savings'
  | 'share_capital'
  | 'accounting'
  | 'reports'
  | 'reports_module'
  | 'audit_logs';

interface SidebarProps {
  activeTab: TabKey;
  onSelectTab: (tab: TabKey) => void;
  activeMembersView?: MembersViewMode;
  onSelectMembersView?: (view: MembersViewMode) => void;
  activeWorkbenchSheet?: SheetKey;
  onSelectWorkbenchSheet?: (sheet: SheetKey) => void;
  activeAccountingView?: AccountingTabKey;
  onSelectAccountingView?: (view: AccountingTabKey) => void;
  activeFinancialReport?: FinancialReportType;
  onSelectFinancialReport?: (report: FinancialReportType) => void;
  activeReportsView?: ReportsView;
  onSelectReportsView?: (view: ReportsView) => void;
  featureToggles: FeatureToggle[];
  currentUser?: User;
  isCollapsed?: boolean;
  onToggleCollapse?: () => void;
  onOpenMemberPortal?: () => void;
  isOpenMobile?: boolean;
  onCloseMobile?: () => void;
}

export interface SidebarSubpageItem<T extends string = string> {
  id: T;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: string;
}

export const MEMBERS_SUBPAGES: SidebarSubpageItem<MembersViewMode>[] = [
  { id: 'excel', label: 'Excel Grid', icon: FileSpreadsheet },
  { id: 'cards', label: 'Cards View', icon: LayoutGrid },
  { id: 'report', label: 'Member Report', icon: FileText }
];

export const ACCOUNTING_SUBPAGES: SidebarSubpageItem<AccountingTabKey>[] = [
  { id: 'overview', label: 'Accounting Overview', icon: Activity },
  // { id: 'reconciliation', label: 'GL Reconciliation', icon: Scale, badge: 'Auto' },
  // { id: 'general_ledger', label: 'General Ledger', icon: Layers },
  { id: 'general_journal', label: 'General Journal', icon: FileSpreadsheet },
  { id: 'cash_receipt_journal', label: 'Cash Receipt Journal', icon: ArrowDownLeft, badge: 'CRJ' },
  { id: 'cash_disbursement_journal', label: 'Cash Disbursement Journal', icon: ArrowUpRight, badge: 'CDJ' },
  // { id: 'voucher_cards', label: 'Voucher Cards', icon: LayoutGrid },
  { id: 'account_report', label: 'Account Ledger Report', icon: FileText },
  // { id: 'mappings', label: 'GL Mappings', icon: ArrowLeftRight },
  // { id: 'cash_banks', label: 'Cash & Banks', icon: Landmark },
  // { id: 'notes', label: 'Notes', icon: FileSpreadsheet },
];

export const FINANCIAL_REPORTS_SUBPAGES: SidebarSubpageItem<FinancialReportType>[] = [
  { id: 'trial_balance', label: 'Trial Balance Grid', icon: Scale },
  { id: 'balance_sheet', label: 'Balance Sheet', icon: Wallet },
  { id: 'income_statement', label: 'Income Statement', icon: TrendingUp },
  { id: 'cda_statutory', label: 'CDA Statutory Reserve', icon: ShieldCheck, badge: 'CDA' }
];

export const REPORTS_MODULE_SUBPAGES: SidebarSubpageItem<ReportsView>[] = [
  { id: 'subsidiary_ledger', label: 'Subsidiary Ledgers (SL)', icon: CreditCard },
  { id: 'member_ledger', label: 'Member Transaction Audit', icon: Users },
  { id: 'journal_ledger', label: 'Journal Ledgers (JV & Postings)', icon: Layers },
  { id: 'account_ledger', label: 'Account Ledger Drilldown', icon: BookOpen },
  { id: 'report_templates', label: 'Reports Template', icon: FileText }
];

export const WORKBENCH_SUBPAGES: SidebarSubpageItem<SheetKey>[] = [
  { id: 'loan_products', label: 'Loan Products', icon: CreditCard },
  { id: 'chart_of_accounts', label: 'Chart of Accounts', icon: BookOpen },
  { id: 'fees', label: 'Fees & Penalties', icon: Coins },
  { id: 'branches', label: 'Branch Registry', icon: Building2 },
  { id: 'cash_accounts', label: 'Cash Accounts', icon: Landmark },
  { id: 'approval_rules', label: 'Approval Rules', icon: Scale },
  { id: 'custom_fields', label: 'Custom Fields', icon: Sliders },
  { id: 'numbering_formats', label: 'Numbering Formats', icon: Hash }
];

export interface SidebarModuleToggleItem {
  key: string;
  tabId: TabKey;
  label: string;
  shortLabel: string;
  description: string;
  group: 'core' | 'workspace';
  icon: React.ComponentType<{ className?: string }>;
}

export const SIDEBAR_MODULE_TOGGLES: SidebarModuleToggleItem[] = [
  {
    key: 'feature_loans',
    tabId: 'loans',
    label: 'Loans & Credit Facility',
    shortLabel: 'Loan',
    description: 'Loan origination, schedules, and repayments',
    group: 'core',
    icon: CreditCard
  },
  {
    key: 'feature_share_capital',
    tabId: 'share_capital',
    label: 'Share Capital (CBU)',
    shortLabel: 'CBU',
    description: 'Capital build-up, shares, and dividends',
    group: 'core',
    icon: Coins
  },
  // {
  //   key: 'feature_savings',
  //   tabId: 'savings',
  //   label: 'Savings & Deposits',
  //   shortLabel: 'Savings',
  //   description: 'Member savings and time deposits',
  //   group: 'core',
  //   icon: PiggyBank
  // },
  {
    key: 'feature_accounting',
    tabId: 'accounting',
    label: 'Books of Accounts & GL',
    shortLabel: 'Accounting',
    description: 'General Ledger, vouchers, and cash books',
    group: 'core',
    icon: BookOpen
  },
  {
    key: 'feature_reports',
    tabId: 'reports',
    label: 'Financial Statements',
    shortLabel: 'Statements',
    description: 'Trial Balance, Balance Sheet, Income Statement',
    group: 'core',
    icon: BarChart3
  },
  {
    key: 'feature_reports_workbench',
    tabId: 'reports_module',
    label: 'Reports & Ledger Workbench',
    shortLabel: 'Reports',
    description: 'Subsidiary, journal, and member ledgers',
    group: 'core',
    icon: FileSpreadsheet
  },
  {
    key: 'feature_members',
    tabId: 'members',
    label: 'Member Registry',
    shortLabel: 'Members',
    description: 'Member directory and onboarding',
    group: 'workspace',
    icon: Users
  },
  {
    key: 'feature_member_profile',
    tabId: 'member_profile',
    label: 'Member Profile & Dossier',
    shortLabel: 'Profile',
    description: 'Member KYC dossier and history',
    group: 'workspace',
    icon: UserCheck
  },
  {
    key: 'feature_custom_fields',
    tabId: 'member_fields',
    label: 'Member Custom Fields',
    shortLabel: 'Custom Fields',
    description: 'Custom member attributes and TIN',
    group: 'workspace',
    icon: Sliders
  },
  {
    key: 'feature_journal_custom_fields',
    tabId: 'journal_fields',
    label: 'Journal Entry Custom Fields',
    shortLabel: 'Journal Fields',
    description: 'Custom attributes for Journal Vouchers (JV, OR, CDV)',
    group: 'workspace',
    icon: Sliders
  },
  {
    key: 'feature_excel_workbench',
    tabId: 'excel_workbench',
    label: 'Excel Grid Workbench',
    shortLabel: 'Excel Grid',
    description: 'Spreadsheet batch editor for settings',
    group: 'workspace',
    icon: FileSpreadsheet
  },
  {
    key: 'feature_user_documents',
    tabId: 'user_documents',
    label: 'User Document Management',
    shortLabel: 'User Docs',
    description: 'Member & staff uploaded documents',
    group: 'workspace',
    icon: FolderOpen
  },
  {
    key: 'feature_board_resolutions',
    tabId: 'board_resolutions',
    label: 'Board Resolutions',
    shortLabel: 'Resolutions',
    description: 'Board of Directors resolutions registry',
    group: 'workspace',
    icon: Scroll
  },
  {
    key: 'feature_audit_logs',
    tabId: 'audit_logs',
    label: 'Audit Logs',
    shortLabel: 'Audit Logs',
    description: 'CDA compliance audit trail',
    group: 'workspace',
    icon: ShieldCheck
  }
];

export const TAB_FEATURE_KEY_MAP: Partial<Record<TabKey, string>> = SIDEBAR_MODULE_TOGGLES.reduce(
  (acc, item) => {
    acc[item.tabId] = item.key;
    return acc;
  },
  {} as Partial<Record<TabKey, string>>
);

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelectTab,
  activeMembersView = 'excel',
  onSelectMembersView,
  activeWorkbenchSheet = 'loan_products',
  onSelectWorkbenchSheet,
  activeAccountingView = 'overview',
  onSelectAccountingView,
  activeFinancialReport = 'trial_balance',
  onSelectFinancialReport,
  activeReportsView = 'subsidiary_ledger',
  onSelectReportsView,
  featureToggles,
  currentUser,
  isCollapsed = false,
  onToggleCollapse,
  onOpenMemberPortal,
  isOpenMobile = false,
  onCloseMobile
}) => {
  const effectiveCollapsed = Boolean(isCollapsed && !isOpenMobile);
  const [openGroups, setOpenGroups] = useState<Partial<Record<TabKey, boolean>>>(() => ({
    [activeTab]: true
  }));
  const [openCollapsedFlyout, setOpenCollapsedFlyout] = useState<TabKey | null>(null);
  const [flyoutCoords, setFlyoutCoords] = useState<{ top: number; left: number } | null>(null);
  const groupRefs = useRef<Partial<Record<TabKey, HTMLDivElement | null>>>({});
  const navScrollRef = useRef<HTMLDivElement>(null);

  const getSubpageConfig = (tabId: TabKey): {
    flyoutTitle: string;
    subpages: SidebarSubpageItem[];
    activeSubpage: string;
    onSelectSubpage: (subId: string) => void;
  } | null => {
    switch (tabId) {
      case 'members':
        return {
          flyoutTitle: 'Member Registry',
          subpages: MEMBERS_SUBPAGES,
          activeSubpage: activeMembersView,
          onSelectSubpage: (subId) => {
            if (onSelectMembersView) {
              onSelectMembersView(subId as MembersViewMode);
            } else {
              onSelectTab('members');
            }
          }
        };
      case 'accounting':
        return {
          flyoutTitle: 'Books of Accounts & GL',
          subpages: ACCOUNTING_SUBPAGES,
          activeSubpage: activeAccountingView,
          onSelectSubpage: (subId) => {
            if (onSelectAccountingView) {
              onSelectAccountingView(subId as AccountingTabKey);
            } else {
              onSelectTab('accounting');
            }
          }
        };
      case 'reports':
        return {
          flyoutTitle: 'Financial Statements',
          subpages: FINANCIAL_REPORTS_SUBPAGES,
          activeSubpage: activeFinancialReport,
          onSelectSubpage: (subId) => {
            if (onSelectFinancialReport) {
              onSelectFinancialReport(subId as FinancialReportType);
            } else {
              onSelectTab('reports');
            }
          }
        };
      case 'reports_module':
        return {
          flyoutTitle: 'Reports & Ledger Workbench',
          subpages: REPORTS_MODULE_SUBPAGES,
          activeSubpage: activeReportsView,
          onSelectSubpage: (subId) => {
            if (onSelectReportsView) {
              onSelectReportsView(subId as ReportsView);
            } else {
              onSelectTab('reports_module');
            }
          }
        };
      case 'excel_workbench':
        return {
          flyoutTitle: 'Excel Grid Workbench',
          subpages: WORKBENCH_SUBPAGES,
          activeSubpage: activeWorkbenchSheet,
          onSelectSubpage: (subId) => {
            if (onSelectWorkbenchSheet) {
              onSelectWorkbenchSheet(subId as SheetKey);
            } else {
              onSelectTab('excel_workbench');
            }
          }
        };
      default:
        return null;
    }
  };

  useEffect(() => {
    if (
      activeTab === 'members' ||
      activeTab === 'accounting' ||
      activeTab === 'reports' ||
      activeTab === 'reports_module' ||
      activeTab === 'excel_workbench'
    ) {
      setOpenGroups(prev => ({ ...prev, [activeTab]: true }));
    }
  }, [activeTab]);

  useEffect(() => {
    if (!effectiveCollapsed) {
      setOpenCollapsedFlyout(null);
      setFlyoutCoords(null);
    }
  }, [effectiveCollapsed]);

  useEffect(() => {
    if (!isOpenMobile) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && onCloseMobile) {
        onCloseMobile();
      }
    };
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', handleEsc);
    };
  }, [isOpenMobile, onCloseMobile]);

  useEffect(() => {
    if (!openCollapsedFlyout) return;
    const handleClickOutside = (e: MouseEvent) => {
      const container = groupRefs.current[openCollapsedFlyout];
      if (container && !container.contains(e.target as Node)) {
        setOpenCollapsedFlyout(null);
        setFlyoutCoords(null);
      }
    };
    const handleEscOrResize = (e: Event) => {
      if (e instanceof KeyboardEvent && e.key !== 'Escape') return;
      setOpenCollapsedFlyout(null);
      setFlyoutCoords(null);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscOrResize);
    window.addEventListener('resize', handleEscOrResize);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscOrResize);
      window.removeEventListener('resize', handleEscOrResize);
    };
  }, [openCollapsedFlyout]);

  const isFeatureEnabled = (key: string) => {
    const feat = featureToggles.find(f => f.key === key);
    return feat ? feat.enabled : true;
  };

  const navItems: Array<{
    id: TabKey;
    label: string;
    shortLabel: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: string;
    section?: 'operations' | 'finance' | 'admin';
    superAdminOnly?: boolean;
    alwaysShow?: boolean;
    featureKey?: string;
  }> = [
    {
      id: 'superadmin_console',
      label: 'Super Admin Console',
      shortLabel: 'Super Admin',
      icon: ShieldAlert,
      badge: 'Gov',
      superAdminOnly: true
    },
    // 1. Overview & Operations
    {
      id: 'dashboard',
      label: 'Executive Dashboard',
      shortLabel: 'Dashboard',
      icon: LayoutDashboard,
      section: 'operations',
      alwaysShow: true
    },
    {
      id: 'members',
      label: 'Member Registry',
      shortLabel: 'Members',
      icon: Users,
      section: 'operations',
      featureKey: 'feature_members'
    },
    {
      id: 'member_profile',
      label: 'Member Profile & Dossier',
      shortLabel: 'Profile',
      icon: UserCheck,
      badge: 'KYC',
      section: 'operations',
      featureKey: 'feature_member_profile'
    },
    {
      id: 'loans',
      label: 'Loans & Credit Facility',
      shortLabel: 'Loans',
      icon: CreditCard,
      section: 'operations',
      featureKey: 'feature_loans'
    },
    {
      id: 'share_capital',
      label: 'Share Capital (CBU)',
      shortLabel: 'Capital',
      icon: Coins,
      section: 'operations',
      featureKey: 'feature_share_capital'
    },
    // {
    //   id: 'savings',
    //   label: 'Savings & Deposits',
    //   shortLabel: 'Savings',
    //   icon: PiggyBank,
    //   section: 'operations',
    //   featureKey: 'feature_savings'
    // },
    // 2. Accounting & Reporting
    {
      id: 'accounting',
      label: 'Books of Accounts & General Ledger',
      shortLabel: 'Journals & GL',
      icon: BookOpen,
      section: 'finance',
      featureKey: 'feature_accounting'
    },
    {
      id: 'reports',
      label: 'Financial Statements',
      shortLabel: 'Reports',
      icon: BarChart3,
      section: 'finance',
      featureKey: 'feature_reports'
    },
    {
      id: 'reports_module',
      label: 'Reports & Ledger Workbench',
      shortLabel: 'Reports Module',
      icon: FileSpreadsheet,
      badge: 'Excel',
      section: 'finance',
      featureKey: 'feature_reports_workbench'
    },
    // 3. Records & Administration
    {
      id: 'board_resolutions',
      label: 'Board Resolutions',
      shortLabel: 'Resolutions',
      icon: Scroll,
      badge: 'BOD',
      section: 'admin',
      featureKey: 'feature_board_resolutions'
    },
    {
      id: 'user_documents',
      label: 'User Document Management',
      shortLabel: 'User Docs',
      icon: FolderOpen,
      badge: 'Docs',
      section: 'admin',
      featureKey: 'feature_user_documents'
    },
    {
      id: 'member_fields',
      label: 'Member Custom Fields',
      shortLabel: 'Custom Fields',
      icon: Sliders,
      badge: 'Fields',
      section: 'admin',
      featureKey: 'feature_custom_fields'
    },
    {
      id: 'journal_fields',
      label: 'Journal Entry Custom Fields',
      shortLabel: 'Journal Fields',
      icon: Sliders,
      badge: 'JV',
      section: 'admin',
      featureKey: 'feature_journal_custom_fields'
    },
    {
      id: 'excel_workbench',
      label: 'Excel Grid Workbench',
      shortLabel: 'Excel',
      icon: FileSpreadsheet,
      badge: 'Grid',
      section: 'admin',
      featureKey: 'feature_excel_workbench'
    },
    {
      id: 'audit_logs',
      label: 'Audit Logs',
      shortLabel: 'Audit Logs',
      icon: ShieldCheck,
      badge: 'CDA',
      section: 'admin',
      featureKey: 'feature_audit_logs'
    },
    {
      id: 'configuration',
      label: 'System Configuration',
      shortLabel: 'Config',
      icon: Settings2,
      badge: 'Core',
      section: 'admin',
      alwaysShow: true
    },
    {
      id: 'user_profile',
      label: 'User Profile & Assignments',
      shortLabel: 'My Profile',
      icon: UserCircle,
      badge: 'Account',
      section: 'admin',
      alwaysShow: true
    }
  ];

  const isSuperAdmin = currentUser?.role_id === 'role_superadmin' || Boolean(currentUser?.is_super_admin);

  const visibleItems = navItems.filter(item => {
    if (isSuperAdmin) {
      // Superadmin can ONLY access User & Role Management, Branches/Coop (superadmin_console), Audit Logs, and User Profile
      return item.id === 'superadmin_console' || item.id === 'audit_logs' || item.id === 'user_profile';
    }
    // Operational staff cannot access superadmin governance console
    if (item.superAdminOnly) {
      return false;
    }
    if (item.alwaysShow) return true;
    if (item.featureKey) return isFeatureEnabled(item.featureKey);
    return true;
  });

  return (
    <>
      {/* Mobile Drawer Backdrop */}
      {isOpenMobile && (
        <div
          onClick={onCloseMobile}
          className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-[45] md:hidden transition-opacity"
          aria-hidden="true"
        />
      )}

      <aside
        aria-label="Cooperative Modules Navigation"
        className={`
          fixed inset-y-0 left-0 z-50 h-[100dvh]
          md:sticky md:top-16 md:z-20 md:h-[calc(100dvh-4rem)] md:self-start
          transition-all duration-300 bg-slate-900/95 border-r border-slate-800 flex flex-col shrink-0 min-h-0
          w-72 max-w-[85vw] md:max-w-none
          ${effectiveCollapsed ? 'md:w-20' : 'md:w-[18%]'}
          ${isOpenMobile ? 'max-md:translate-x-0 shadow-2xl' : 'max-md:-translate-x-full'}
        `}
      >
        {/* Sidebar Header with Collapse / Expand Toggle & Mobile Close */}
        <div className="p-3 border-b border-slate-800 flex items-center justify-between shrink-0">
          <div className="flex items-center space-x-2">
            {!effectiveCollapsed && (
              <p className="px-2 text-xs font-bold uppercase tracking-wider text-slate-400">
                Coop Modules
              </p>
            )}
          </div>

          <div className="flex items-center space-x-1">
            {/* Desktop collapse button */}
            {onToggleCollapse && (
              <button
                onClick={onToggleCollapse}
                title={effectiveCollapsed ? 'Expand sidebar (Ctrl+B)' : 'Collapse sidebar'}
                className={`hidden md:block p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white border border-slate-700 transition cursor-pointer ${
                  effectiveCollapsed ? 'mx-auto' : ''
                }`}
              >
                {effectiveCollapsed ? (
                  <ChevronRight className="w-4 h-4 text-emerald-400" />
                ) : (
                  <ChevronLeft className="w-4 h-4" />
                )}
              </button>
            )}

            {/* Mobile close drawer button */}
            {onCloseMobile && (
              <button
                onClick={onCloseMobile}
                title="Close menu"
                className="md:hidden p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white border border-slate-700 transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Navigation Items */}
        <div
          ref={navScrollRef}
          onScroll={() => {
            if (openCollapsedFlyout) {
              setOpenCollapsedFlyout(null);
              setFlyoutCoords(null);
            }
          }}
          className="p-2.5 space-y-1 overflow-y-auto flex-1 min-h-0 overscroll-contain"
        >
          {/* Dedicated Member Portal Navigation Entry (Relocated to Sidebar) */}
          {onOpenMemberPortal && (
            <div className="mb-2.5 pb-2 border-b border-slate-800/80">
              <button
                id="sidebar-btn-member-portal"
                onClick={() => {
                  onOpenMemberPortal();
                  if (onCloseMobile) onCloseMobile();
                }}
                title={effectiveCollapsed ? 'Member Portal (Self-Service Dashboard & Passbook)' : undefined}
                className={`sidebar-portal-btn w-full flex items-center rounded-xl font-semibold transition cursor-pointer group ${
                  effectiveCollapsed
                    ? 'justify-center p-3 bg-emerald-950/50 hover:bg-emerald-900/70 text-emerald-300 border border-emerald-500/40 shadow-sm'
                    : 'justify-between px-3 py-2.5 bg-gradient-to-r from-emerald-950/80 to-teal-950/80 hover:from-emerald-900 hover:to-teal-900 text-emerald-200 border border-emerald-500/40 shadow-sm'
                }`}
              >
                <div className={`flex items-center min-w-0 ${effectiveCollapsed ? 'justify-center' : 'space-x-3'}`}>
                  <div className="sidebar-portal-icon-well w-7 h-7 rounded-lg bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center text-emerald-300 group-hover:scale-110 transition shrink-0">
                    <UserCircle className="w-4 h-4 text-emerald-300" />
                  </div>
                  {!effectiveCollapsed && (
                    <div className="text-left truncate">
                      <div className="text-sm font-bold text-white group-hover:text-emerald-200 tracking-tight flex items-center space-x-1.5 truncate">
                        <span>Member Portal</span>
                      </div>
                      <p className="text-[10px] text-emerald-400 font-medium truncate">
                        Passbook, Loans, Savings & Calculator
                      </p>
                    </div>
                  )}
                </div>
                {!effectiveCollapsed && (
                  <span className="sidebar-portal-badge text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/30 text-emerald-200 border border-emerald-500/40 uppercase tracking-wider shrink-0">
                    Portal
                  </span>
                )}
              </button>
            </div>
          )}

          {visibleItems.map((item, idx) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            const prevSection = idx > 0 ? visibleItems[idx - 1].section : undefined;
            const showSectionHeader =
              !effectiveCollapsed &&
              !isSuperAdmin &&
              item.section &&
              item.section !== prevSection;
            const sectionLabel =
              item.section === 'operations'
                ? 'Overview & Operations'
                : item.section === 'finance'
                  ? 'Accounting & Reporting'
                  : 'Records & Administration';

            return (
              <React.Fragment key={item.id}>
                {showSectionHeader && (
                  <div
                    className={`px-3 text-[10px] font-bold uppercase tracking-wider text-slate-500 ${
                      idx === 0 ? 'pt-0.5 pb-1' : 'pt-3 pb-1 border-t border-slate-800/70 mt-2'
                    }`}
                  >
                    {sectionLabel}
                  </div>
                )}
                {(() => {
                  const subConfig = getSubpageConfig(item.id);
                  if (!subConfig) {
                    return (
                      <button
                        id={`nav-${item.id}`}
                        onClick={() => {
                          onSelectTab(item.id);
                          if (onCloseMobile) onCloseMobile();
                        }}
                        title={effectiveCollapsed ? item.label : undefined}
                        className={`sidebar-menu-btn w-full flex items-center rounded-xl text-sm font-medium transition cursor-pointer ${
                          effectiveCollapsed
                            ? 'justify-center p-3'
                            : 'justify-between px-3 py-2.5'
                        } ${
                          isActive
                            ? 'sidebar-nav-active bg-emerald-600/20 text-emerald-300 border border-emerald-500/40 shadow-sm'
                            : 'sidebar-nav-item text-slate-300 hover:bg-slate-800/80 hover:text-white'
                        }`}
                      >
                        <div className={`flex items-center truncate ${effectiveCollapsed ? 'justify-center' : 'space-x-3'}`}>
                          <Icon className={`w-5 h-5 shrink-0 ${isActive ? 'sidebar-icon-active text-emerald-400' : 'sidebar-icon text-slate-400'}`} />
                          {!effectiveCollapsed && <span className="truncate font-medium">{item.label}</span>}
                        </div>
                        {!effectiveCollapsed && item.badge && (
                          <span className={`text-xs px-2 py-0.5 rounded-full font-bold uppercase tracking-tight shrink-0 ${
                            isActive ? 'sidebar-badge-active bg-emerald-500/30 text-emerald-200' : 'sidebar-badge bg-slate-800 text-slate-400 border border-slate-700'
                          }`}>
                            {item.badge}
                          </span>
                        )}
                      </button>
                    );
                  }

                  const isGroupOpen = Boolean(openGroups[item.id]);
                  const isFlyoutOpen = openCollapsedFlyout === item.id;

                  return (
                    <div
                      ref={(el) => {
                        groupRefs.current[item.id] = el;
                      }}
                      className="relative"
                    >
                      <button
                        id={`nav-${item.id}`}
                        type="button"
                        aria-expanded={!effectiveCollapsed ? isGroupOpen : isFlyoutOpen}
                        onClick={(e) => {
                          if (effectiveCollapsed) {
                            if (isFlyoutOpen) {
                              setOpenCollapsedFlyout(null);
                              setFlyoutCoords(null);
                            } else {
                              const rect = e.currentTarget.getBoundingClientRect();
                              const estimatedHeight = Math.min(48 + subConfig.subpages.length * 36, window.innerHeight - 88);
                              const clampedTop = Math.max(72, Math.min(rect.top, window.innerHeight - estimatedHeight - 12));
                              const clampedLeft = Math.min(rect.right + 8, window.innerWidth - 268);
                              setFlyoutCoords({ top: clampedTop, left: clampedLeft });
                              setOpenCollapsedFlyout(item.id);
                            }
                            if (!isActive) {
                              onSelectTab(item.id);
                            }
                            return;
                          }
                          if (!isActive) {
                            onSelectTab(item.id);
                            setOpenGroups(prev => ({ ...prev, [item.id]: true }));
                          } else {
                            setOpenGroups(prev => ({ ...prev, [item.id]: !prev[item.id] }));
                          }
                        }}
                        title={effectiveCollapsed ? item.label : undefined}
                        className={`sidebar-menu-btn w-full flex items-center rounded-xl text-sm font-medium transition cursor-pointer ${
                          effectiveCollapsed
                            ? 'justify-center p-3'
                            : 'justify-between px-3 py-2.5'
                        } ${
                          isActive
                            ? 'sidebar-nav-active bg-emerald-600/20 text-emerald-300 border border-emerald-500/40 shadow-sm'
                            : 'sidebar-nav-item text-slate-300 hover:bg-slate-800/80 hover:text-white'
                        }`}
                      >
                        <div className={`flex items-center min-w-0 ${effectiveCollapsed ? 'justify-center' : 'space-x-3'}`}>
                          <Icon className={`w-5 h-5 shrink-0 ${isActive ? 'sidebar-icon-active text-emerald-400' : 'sidebar-icon text-slate-400'}`} />
                          {!effectiveCollapsed && <span className="truncate font-medium">{item.label}</span>}
                        </div>
                        {!effectiveCollapsed && (
                          <div className="flex items-center space-x-1.5 shrink-0 ml-1">
                            {item.badge && (
                              <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold uppercase tracking-tight ${
                                isActive ? 'sidebar-badge-active bg-emerald-500/30 text-emerald-200' : 'sidebar-badge bg-slate-800 text-slate-400 border border-slate-700'
                              }`}>
                                {item.badge}
                              </span>
                            )}
                            <ChevronDown
                              className={`w-4 h-4 shrink-0 transition-transform duration-200 ${
                                isGroupOpen ? 'rotate-180' : ''
                              } ${isActive ? 'text-emerald-400' : 'text-slate-400'}`}
                            />
                          </div>
                        )}
                      </button>

                      {/* Expanded Sidebar Dropdown Subpages */}
                      {!effectiveCollapsed && isGroupOpen && (
                        <div className="ml-4 pl-2.5 mt-1 border-l border-slate-800 space-y-0.5">
                          {subConfig.subpages.map((sub) => {
                            const SubIcon = sub.icon;
                            const isSubActive = isActive && subConfig.activeSubpage === sub.id;
                            return (
                              <button
                                key={sub.id}
                                id={`nav-${item.id}-${sub.id}`}
                                type="button"
                                onClick={() => {
                                  subConfig.onSelectSubpage(sub.id);
                                  if (onCloseMobile) onCloseMobile();
                                }}
                                className={`sidebar-menu-btn w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-xs font-medium transition cursor-pointer ${
                                  isSubActive
                                    ? 'sidebar-nav-active bg-emerald-600/20 text-emerald-300 border border-emerald-500/40 shadow-sm'
                                    : 'sidebar-nav-item text-slate-300 hover:bg-slate-800/80 hover:text-white'
                                }`}
                              >
                                <div className="flex items-center space-x-2.5 min-w-0">
                                  <SubIcon
                                    className={`w-3.5 h-3.5 shrink-0 ${
                                      isSubActive ? 'sidebar-icon-active text-emerald-400' : 'sidebar-icon text-slate-400'
                                    }`}
                                  />
                                  <span className="truncate">{sub.label}</span>
                                </div>
                                {sub.badge && (
                                  <span
                                    className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold uppercase tracking-tight shrink-0 ${
                                      isSubActive
                                        ? 'sidebar-badge-active bg-emerald-500/30 text-emerald-200'
                                        : 'sidebar-badge bg-slate-800 text-slate-400 border border-slate-700'
                                    }`}
                                  >
                                    {sub.badge}
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {/* Collapsed Sidebar Floating Popover Subpages */}
                      {effectiveCollapsed && isFlyoutOpen && flyoutCoords && (
                        <div
                          style={{ top: `${flyoutCoords.top}px`, left: `${flyoutCoords.left}px` }}
                          className="fixed z-50 w-64 max-h-[calc(100dvh-5rem)] overflow-y-auto overscroll-contain bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl p-2 space-y-0.5"
                        >
                          <div className="px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 border-b border-slate-800 mb-1">
                            {subConfig.flyoutTitle}
                          </div>
                          {subConfig.subpages.map((sub) => {
                            const SubIcon = sub.icon;
                            const isSubActive = isActive && subConfig.activeSubpage === sub.id;
                            return (
                              <button
                                key={sub.id}
                                type="button"
                                onClick={() => {
                                  subConfig.onSelectSubpage(sub.id);
                                  setOpenCollapsedFlyout(null);
                                  setFlyoutCoords(null);
                                }}
                                className={`sidebar-menu-btn w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-xs font-medium transition cursor-pointer ${
                                  isSubActive
                                    ? 'sidebar-nav-active bg-emerald-600/20 text-emerald-300 border border-emerald-500/40'
                                    : 'sidebar-nav-item text-slate-300 hover:bg-slate-800/80 hover:text-white'
                                }`}
                              >
                                <div className="flex items-center space-x-2.5 min-w-0">
                                  <SubIcon className={`w-3.5 h-3.5 shrink-0 ${isSubActive ? 'sidebar-icon-active text-emerald-400' : 'sidebar-icon text-slate-400'}`} />
                                  <span className="truncate">{sub.label}</span>
                                </div>
                                {sub.badge && (
                                  <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold uppercase shrink-0 ${
                                    isSubActive ? 'sidebar-badge-active bg-emerald-500/30 text-emerald-200' : 'sidebar-badge bg-slate-800 text-slate-400 border border-slate-700'
                                  }`}>
                                    {sub.badge}
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })()}
              </React.Fragment>
            );
          })}
        </div>

        {/* Footer Info Box */}
        <div className="hidden mt-auto p-3 border-t border-slate-800 shrink-0">
          {effectiveCollapsed ? (
            <div className="flex justify-center" title="Zero Code-Change Architecture">
              <span className="w-3 h-3 rounded-full bg-emerald-400 animate-pulse"></span>
            </div>
          ) : (
            <div className="bg-slate-800/60 rounded-xl p-3 border border-slate-700/60">
              <div className="flex items-center space-x-2 text-xs font-semibold text-slate-200">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse"></span>
                <span>Zero Code-Change Architecture</span>
              </div>
              <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                Business rules, GL mappings, rates & workflows dynamically maintained in database.
              </p>
            </div>
          )}
        </div>
      </aside>
    </>
  );
};

