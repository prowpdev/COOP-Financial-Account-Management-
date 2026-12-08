import React, { useState, useEffect } from 'react';
import { Header } from './components/Header';
import { Sidebar, SIDEBAR_MODULE_TOGGLES, TabKey } from './components/Sidebar';
import { DashboardView } from './components/DashboardView';
import { ConfigCenter } from './components/config/ConfigCenter';
import { ExcelWorkbench } from './components/config/ExcelWorkbench';
import { MembersModule } from './components/operations/MembersModule';
import { MemberProfileView } from './components/operations/MemberProfileView';
import { MemberCustomFieldsModule } from './components/operations/MemberCustomFieldsModule';
import { JournalCustomFieldsModule } from './components/operations/JournalCustomFieldsModule';
import { UserDocumentManagementModule } from './components/operations/UserDocumentManagementModule';
import { BoardResolutionsModule } from './components/operations/BoardResolutionsModule';
import { UserProfileView } from './components/operations/UserProfileView';
import { LoansModule } from './components/operations/LoansModule';
import { SavingsModule } from './components/operations/SavingsModule';
import { ShareCapitalModule } from './components/operations/ShareCapitalModule';
import { AccountingModule } from './components/operations/AccountingModule';
import { FinancialReportsView } from './components/reports/FinancialReportsView';
import { ReportsModule } from './components/reports/ReportsModule';
import { AuditLogsView } from './components/compliance/AuditLogsView';
import { SuperAdminConsole } from './components/admin/SuperAdminConsole';
import { AuthModal } from './components/auth/AuthModal';
import { AuthPortal } from './components/auth/AuthPortal';
import { MemberPortal } from './components/member/MemberPortal';
import { SetupWizardModal } from './components/setup/SetupWizardModal';
import { api } from './services/api';
import { clearAuthSession, loadAuthSession, saveAuthSession } from './services/authSession';
import { appRoutePath, AppRoute, resolveAppRoute } from './routes';
import {
  Account,
  Branch,
  CashAccount,
  CoopProfile,
  CustomField,
  FeatureToggle,
  LoanProduct,
  MemberType,
  AuthSession,
  User
} from './types';
import { RefreshCw } from 'lucide-react';

const VALID_TABS: TabKey[] = [
  'superadmin_console',
  'dashboard',
  'configuration',
  'excel_workbench',
  'members',
  'member_profile',
  'member_fields',
  'journal_fields',
  'user_documents',
  'board_resolutions',
  'user_profile',
  'loans',
  'savings',
  'share_capital',
  'accounting',
  'reports',
  'reports_module',
  'audit_logs'
];

const TAB_ALIASES: Record<string, TabKey> = {
  superadmin: 'superadmin_console',
  super_admin: 'superadmin_console',
  admin_console: 'superadmin_console',
  superadmin_console: 'superadmin_console',
  users: 'superadmin_console',
  user_management: 'superadmin_console',
  roles: 'superadmin_console',
  cbu: 'share_capital',
  sharecapital: 'share_capital',
  capital: 'share_capital',
  profile: 'member_profile',
  memberprofile: 'member_profile',
  dossier: 'member_profile',
  kyc: 'member_profile',
  settings: 'configuration',
  config: 'configuration',
  reports_module: 'reports_module',
  reportsmodule: 'reports_module',
  report_module: 'reports_module',
  ledger_workbench: 'reports_module',
  reports_workbench: 'reports_module',
  excel_reports: 'reports_module',
  excel: 'excel_workbench',
  workbench: 'excel_workbench',
  ledger: 'accounting',
  finance: 'accounting',
  audit: 'audit_logs',
  logs: 'audit_logs',
  custom_fields: 'member_fields',
  customfields: 'member_fields',
  fields: 'member_fields',
  memberfields: 'member_fields',
  member_custom_fields: 'member_fields',
  journal_fields: 'journal_fields',
  journalfields: 'journal_fields',
  journal_custom_fields: 'journal_fields',
  voucher_fields: 'journal_fields',
  tin: 'member_fields',
  documents: 'user_documents',
  user_documents: 'user_documents',
  userdocuments: 'user_documents',
  user_docs: 'user_documents',
  userdocs: 'user_documents',
  docs: 'user_documents',
  files: 'user_documents',
  document_management: 'user_documents',
  board_resolutions: 'board_resolutions',
  boardresolutions: 'board_resolutions',
  resolutions: 'board_resolutions',
  'board-resolutions': 'board_resolutions',
  bod: 'board_resolutions',
  resolutions_module: 'board_resolutions',
  user_profile: 'user_profile',
  userprofile: 'user_profile',
  my_profile: 'user_profile',
  myprofile: 'user_profile',
  profile_page: 'user_profile',
  user_account: 'user_profile',
  account: 'user_profile',
  me: 'user_profile'
};

const getCoopStorageItem = (key: string): string | null => {
  const value = localStorage.getItem(key);
  const legacyKey = key.replace(/^coop_/, 'mayap_');
  const legacyValue = localStorage.getItem(legacyKey);

  if (value !== null) {
    if (legacyValue !== null) localStorage.removeItem(legacyKey);
    return value;
  }

  if (legacyValue !== null) {
    localStorage.setItem(key, legacyValue);
    localStorage.removeItem(legacyKey);
  }

  return legacyValue;
};

const getInitialTab = (): TabKey => {
  try {
    const saved = getCoopStorageItem('coop_active_tab');

    // 1. Check URL Search Parameters (?tab=... or ?module=...)
    const searchParams = new URLSearchParams(window.location.search);
    const tabParam = searchParams.get('tab') || searchParams.get('module');
    if (tabParam) {
      const normalized = tabParam.toLowerCase().trim();
      if (VALID_TABS.includes(normalized as TabKey)) {
        return normalized as TabKey;
      }
      if (TAB_ALIASES[normalized]) {
        return TAB_ALIASES[normalized];
      }
    }

    // 2. Secondary fallback: URL Hash (#/loans, #loans, etc.)
    const hash = window.location.hash.replace(/^#\/?/, '').split('/')[0].toLowerCase().trim();
    if (hash) {
      if (VALID_TABS.includes(hash as TabKey)) {
        return hash as TabKey;
      }
      if (TAB_ALIASES[hash]) {
        return TAB_ALIASES[hash];
      }
    }
    // 3. Fallback to localStorage
    // 3. Fallback to localStorage
    if (saved && VALID_TABS.includes(saved as TabKey)) {
      return saved as TabKey;
    }
  } catch (e) {
    console.error('Error resolving initial tab from URL:', e);
  }
  return 'dashboard';
};

export default function App() {
  const [route, setRoute] = useState<AppRoute>(() => {
    const resolved = resolveAppRoute(window.location);
    return window.location.pathname === '/'
      ? { ...resolved, tab: getInitialTab() }
      : resolved;
  });
  const activeTab = route.tab;
  const selectedProfileMemberId = route.memberId || '';
  const [isLoading, setIsLoading] = useState(true);
  const [isResetting, setIsResetting] = useState(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [isSetupWizardOpen, setIsSetupWizardOpen] = useState(false);

  const [authSession, setAuthSession] = useState<AuthSession | null>(null);
  const currentUser = authSession?.type === 'staff' ? authSession.user : null;
  const [branches, setBranches] = useState<Branch[]>([]);
  const [selectedBranchId, setSelectedBranchId] = useState<string>('all');

  // Global Loaded State
  const [profile, setProfile] = useState<CoopProfile>({
    name: 'Mayap Care Agriculture Coop.',
    registration_no: 'CDA-REG-9502-100234',
    currency_code: 'PHP',
    currency_symbol: '₱',
    operating_mode: 'multi_branch',
    tax_exempt: true,
    fiscal_year_start_month: 1,
    contact_email: 'admin@gmail.com',
    contact_phone: '+63 (045) 982-1200',
    address: 'Barangay Care zone 5, Tarlac City, Tarlac, 2300 Philippines'
  });

  // UI Settings (Theme, Sidebar, Typography)
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    return (getCoopStorageItem('coop_theme') as 'dark' | 'light') || 'dark';
  });
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(() => {
    return getCoopStorageItem('coop_sidebar_collapsed') === 'true';
  });
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState<boolean>(false);
  const [isLargeText, setIsLargeText] = useState<boolean>(() => {
    return getCoopStorageItem('coop_large_text') === 'true';
  });

  useEffect(() => {
    if (theme === 'light') {
      document.documentElement.classList.add('light');
    } else {
      document.documentElement.classList.remove('light');
    }
    localStorage.setItem('coop_theme', theme);
  }, [theme]);

  useEffect(() => {
    if (isLargeText) {
      document.documentElement.classList.add('large-text');
    } else {
      document.documentElement.classList.remove('large-text');
    }
    localStorage.setItem('coop_large_text', String(isLargeText));
  }, [isLargeText]);

  const navigateToRoute = (nextRoute: AppRoute, replace = false) => {
    const path = appRoutePath(nextRoute);
    if (window.location.pathname !== path) {
      window.history[replace ? 'replaceState' : 'pushState']({}, '', path);
    }
    setRoute(nextRoute);
  };

  const navigateToTab = (tab: TabKey) => {
    navigateToRoute({
      tab,
      ...(tab === 'accounting' ? { accountingView: 'overview' as const } : {}),
      ...(tab === 'members' ? { membersView: 'excel' as const } : {}),
      ...(tab === 'reports' ? { financialReportType: 'trial_balance' as const } : {}),
      ...(tab === 'reports_module' ? { reportsView: 'subsidiary_ledger' as const } : {}),
      ...(tab === 'excel_workbench' ? { workbenchSheet: 'loan_products' as const } : {})
    });
  };

  const navigateToMember = (memberId: string) => {
    navigateToRoute({ tab: 'member_profile', memberId });
  };

  const navigateToMembersView = (membersView: NonNullable<AppRoute['membersView']>) => {
    navigateToRoute({ tab: 'members', membersView });
  };

  const navigateToAccountingView = (
    accountingView: NonNullable<AppRoute['accountingView']>,
    accountId?: string
  ) => {
    navigateToRoute({ tab: 'accounting', accountingView, accountId });
  };

  const navigateToConfigView = (
    configSection: NonNullable<AppRoute['configSection']>,
    configMode: NonNullable<AppRoute['configMode']>,
    configSheet?: AppRoute['configSheet'],
    configSubtab?: AppRoute['configSubtab']
  ) => {
    navigateToRoute({ tab: 'configuration', configSection, configMode, configSheet, configSubtab });
  };

  const navigateToWorkbenchSheet = (workbenchSheet: NonNullable<AppRoute['workbenchSheet']>) => {
    navigateToRoute({ tab: 'excel_workbench', workbenchSheet });
  };

  const navigateToFinancialReport = (
    financialReportType: NonNullable<AppRoute['financialReportType']>
  ) => {
    navigateToRoute({ tab: 'reports', financialReportType });
  };

  const navigateToReportsView = (reportsView: NonNullable<AppRoute['reportsView']>) => {
    navigateToRoute({ tab: 'reports_module', reportsView });
  };

  // Keep the address bar canonical for legacy query/hash links and unknown paths.
  useEffect(() => {
    const path = appRoutePath(route);
    if (window.location.pathname !== path) {
      window.history.replaceState({}, '', path);
    }
  }, [route]);

  // Keep main page content scrolled into view at the top whenever navigating across routes/subpages.
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }, [route]);

  // Close mobile drawer automatically when transitioning up to tablet/desktop breakpoint.
  useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth >= 768) {
        setIsMobileSidebarOpen(false);
      }
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Synchronize document title and the legacy last-opened-tab preference.
  useEffect(() => {
    try {
      localStorage.setItem('coop_active_tab', activeTab);

      const titleMap: Record<string, string> = {
        dashboard: 'Executive Dashboard',
        configuration: 'System Configuration',
        excel_workbench: 'Excel Grid Workbench',
        members: 'Member Registry',
        member_fields: 'Member Custom Fields & TIN',
        journal_fields: 'Journal Entry Custom Fields',
        user_documents: 'User Document Management',
        board_resolutions: 'Board Resolutions',
        user_profile: 'User Profile & Assignments',
        loans: 'Loans & Credit Facility',
        savings: 'Savings & Deposits',
        share_capital: 'Share Capital (CBU)',
        accounting: 'Books of Accounts & General Ledger',
        reports: 'Financial Statements',
        reports_module: 'Reports & Ledger Workbench',
        audit_logs: 'CDA Audit Trail'
      };
      const titleName = titleMap[activeTab] || 'Management';
      document.title = `${titleName} | ${profile.name || 'Cooperative System'}`;
    } catch (e) {
      console.error('Error synchronizing activeTab to URL:', e);
    }
  }, [activeTab, profile.name]);

  // Listen to popstate (back/forward browser navigation)
  useEffect(() => {
    const handlePopState = () => {
      setRoute(resolveAppRoute(window.location));
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const toggleTheme = () => {
    setTheme(prev => (prev === 'dark' ? 'light' : 'dark'));
  };

  const toggleSidebar = () => {
    setIsSidebarCollapsed(prev => {
      const next = !prev;
      localStorage.setItem('coop_sidebar_collapsed', String(next));
      return next;
    });
  };

  const handleToggleSidebar = () => {
    if (window.innerWidth < 768) {
      setIsMobileSidebarOpen(prev => !prev);
    } else {
      toggleSidebar();
    }
  };

  const toggleTextSize = () => {
    setIsLargeText(prev => !prev);
  };

  const [featureToggles, setFeatureToggles] = useState<FeatureToggle[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [loanProducts, setLoanProducts] = useState<LoanProduct[]>([]);
  const [cashAccounts, setCashAccounts] = useState<CashAccount[]>([]);
  const [memberTypes, setMemberTypes] = useState<MemberType[]>([]);
  const [customFields, setCustomFields] = useState<CustomField[]>([]);

  // Enforce branch isolation for regular staff: Lock selectedBranchId to currentUser.branch_id
  useEffect(() => {
    const isSuperAdmin = currentUser?.role_id === 'role_superadmin' || Boolean(currentUser?.is_super_admin);
    if (!isSuperAdmin && currentUser?.branch_id) {
      setSelectedBranchId(currentUser.branch_id);
    }
  }, [currentUser?.role_id, currentUser?.branch_id, currentUser?.is_super_admin]);

  // Enforce role_superadmin navigation bounds: Superadmin can ONLY access governance and audit tabs
  useEffect(() => {
    const isSuperAdmin = currentUser?.role_id === 'role_superadmin' || Boolean(currentUser?.is_super_admin);
    if (isSuperAdmin) {
      const allowedGovernanceTabs: TabKey[] = ['superadmin_console', 'audit_logs', 'user_profile'];
      if (!allowedGovernanceTabs.includes(activeTab)) {
        navigateToTab('superadmin_console');
      }
    } else if (activeTab === 'superadmin_console') {
      navigateToTab('dashboard');
    }
  }, [currentUser?.role_id, currentUser?.is_super_admin, activeTab]);

  // Redirect away from a module as soon as it is switched OFF, and when
  // a disabled module is restored from the URL or browser history.
  useEffect(() => {
    const isSuperAdmin = currentUser?.role_id === 'role_superadmin' || Boolean(currentUser?.is_super_admin);
    if (isSuperAdmin) return;

    const moduleItem = SIDEBAR_MODULE_TOGGLES.find(item => item.tabId === activeTab);
    if (!moduleItem) return;

    const toggle = featureToggles.find(item => item.key === moduleItem.key);
    if (toggle && !toggle.enabled) {
      navigateToTab('dashboard');
    }
  }, [activeTab, featureToggles, currentUser?.role_id, currentUser?.is_super_admin]);

  const handleToggleModule = async (
    key: string,
    enabled: boolean,
    meta?: { name?: string; description?: string }
  ) => {
    const previous = featureToggles;
   
    setFeatureToggles(prev => {
      const exists = prev.some(t => t.key === key);
      if (exists) {
        return prev.map(t => (t.key === key ? { ...t, enabled } : t));
      }
      return [
        ...prev,
        {
          id: `feat_${key.replace(/^feature_/, '')}`,
          key,
          name: meta?.name || key,
          description: meta?.description || '',
          enabled
        }
      ];
    });

    let verifiedEnabled: boolean;
    try {
      await api.toggleFeature(
        key,
        enabled,
        currentUser?.name || 'Administrator',
        'Toggled module visibility from top menu dropdown',
        meta?.name,
        meta?.description
      );

      const toggleRes = await api.getFeatureToggles();
      const refreshedToggles = toggleRes.data;
      if (!Array.isArray(refreshedToggles)) {
        throw new Error('Unable to verify module status: feature toggles were not returned by configuration.');
      }

      const updatedToggle = refreshedToggles.find((toggle: FeatureToggle) => toggle.key === key);
      if (!updatedToggle) {
        throw new Error(`Unable to verify module status for "${meta?.name || key}".`);
      }

      setFeatureToggles(refreshedToggles);
      verifiedEnabled = updatedToggle.enabled;
    } catch (error) {
      setFeatureToggles(previous);
      throw error;
    }

    if (verifiedEnabled !== enabled) {
      throw new Error(`Module "${meta?.name || key}" did not change to the requested status.`);
    }
  };

  const handleEnableAllModules = async () => {
    const disabledItems = SIDEBAR_MODULE_TOGGLES.filter(item => {
      const found = featureToggles.find(f => f.key === item.key);
      return found ? !found.enabled : false;
    });
    for (const item of disabledItems) {
      await handleToggleModule(item.key, true, {
        name: item.label,
        description: item.description
      });
    }
  };

  // Load foundational data
  const refreshGlobalState = async () => {
    try {
      const [
        profRes,
        branchRes,
        toggleRes,
        accRes,
        lpRes,
        cashRes,
        mtRes,
        cfRes
      ] = await Promise.all([
        api.getCoopProfile().catch(() => ({ data: null })),
        api.getBranches().catch(() => ({ data: [] })),
        api.getFeatureToggles().catch(() => ({ data: null })),
        api.getAccounts().catch(() => ({ data: [] })),
        api.getLoanProducts().catch(() => ({ data: [] })),
        api.getCashAccounts().catch(() => ({ data: [] })),
        api.getMemberTypes().catch(() => ({ data: [] })),
        api.getCustomFields().catch(() => ({ data: [] }))
      ]);

      if (profRes.data) setProfile(profRes.data);
      if (branchRes.data) setBranches(branchRes.data);
      if (toggleRes.data) setFeatureToggles(toggleRes.data);
      if (accRes.data) setAccounts(accRes.data);
      if (lpRes.data) setLoanProducts(lpRes.data);
      if (cashRes.data) setCashAccounts(cashRes.data);
      if (mtRes.data) setMemberTypes(mtRes.data);
      if (cfRes.data) setCustomFields(cfRes.data);
    } catch (err) {
      console.error('Failed loading system context:', err);
       clearAuthSession();
      setAuthSession(null);
    } finally {
      setIsLoading(false);
    }
  };
  useEffect(() => {
    const initializeApp = async () => {
      try {
        const session = await loadAuthSession();
        setAuthSession(session);
        if (session?.type === 'staff') {
          await refreshGlobalState();
        } else {
          setIsLoading(false);
        }
      } catch (error) {
        console.error('Failed to load authenticated session:', error);
        clearAuthSession();
        setAuthSession(null);
        setIsLoading(false);
      }
    };

    initializeApp();

    const handleOpenSetup = () => setIsSetupWizardOpen(true);
    const handleOpenAuth = () => setIsAuthModalOpen(true);
    const handleDataChanged = () => {
      api.getCustomFields()
        .then(res => {
          if (Array.isArray(res?.data)) setCustomFields(res.data);
        })
        .catch(() => {});
    };

    window.addEventListener('coop:open-setup-wizard', handleOpenSetup);
    window.addEventListener('coop:open-auth-modal', handleOpenAuth);
    window.addEventListener('coop:data-changed', handleDataChanged);

    return () => {
      window.removeEventListener('coop:open-setup-wizard', handleOpenSetup);
      window.removeEventListener('coop:open-auth-modal', handleOpenAuth);
      window.removeEventListener('coop:data-changed', handleDataChanged);
    };
  }, []);
 
  const handleReloadApp = () =>{
    location.reload();
  }
  const handleResetSeed = async () => {
    if (!window.confirm('Reset cooperative state to clean default seed configuration?')) return;
    setIsResetting(true);
    try {
      await api.resetToSeed();
      await refreshGlobalState();
      alert('System successfully reset to default configuration.');
    } catch (err: any) {
      alert(`Reset failed: ${err.message}`);
    } finally {
      setIsResetting(false);
    }
  };

  const handleLogout = () => {
    setAuthSession(null);
    try {
      clearAuthSession();
    } catch (e) {
      console.error('Failed to clear session:', e);
    }
  };

  const handleUpdateCurrentUser = async (updatedUser: User) => {
    if (authSession && authSession.type === 'staff') {
      const updatedSession: AuthSession = {
        ...authSession,
        user: {
          ...authSession.user,
          ...updatedUser,
          name: updatedUser.name || updatedUser.full_name || authSession.user.name
        }
      };
      setAuthSession(updatedSession);
      try {
        await saveAuthSession(updatedSession);
      } catch (e) {
        console.error('Failed saving session:', e);
      }
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center text-slate-400 space-y-4">
        <RefreshCw className="w-8 h-8 animate-spin text-emerald-400" />
        <p className="text-xs font-semibold uppercase tracking-widest text-slate-300">
          Loading Cooperative System Engine...
        </p>
      </div>
    );
  }

  // 1. Unauthenticated: Outside Login & Registration Portal
  if (!authSession) {
    return (
      <AuthPortal
        theme={theme}
        onToggleTheme={toggleTheme}
        onSuccess={async (session) => {
          try {
            await saveAuthSession(session);
          } catch (error) {
            console.error('Failed to save authenticated session:', error);
            return;
          }
          setAuthSession(session);
          if (session.type === 'staff') {
            setIsLoading(true);
            await refreshGlobalState();
          }
        }}
      />
    );
  }

  // 2. Member Portal: Dedicated Member Self-Service Dashboard
  if (authSession.type === 'member') {
    return (
      <MemberPortal
        member={authSession.member}
        theme={theme}
        onToggleTheme={toggleTheme}
        onLogout={handleLogout}
        onSwitchToStaff={() => {
          handleLogout();
        }}
      />
    );
  }

  if (!currentUser) {
    return (
      <AuthPortal
        theme={theme}
        onToggleTheme={toggleTheme}
        onSuccess={async (session) => {
          try {
            await saveAuthSession(session);
            setAuthSession(session);
          } catch (error) {
            console.error('Failed to save authenticated session:', error);
          }
        }}
      />
    );
  }

  // 3. Staff / Admin Management Dashboard
  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans selection:bg-emerald-500/30 selection:text-emerald-300">
      {/* Top Application Header */}
      <Header
        cooperativeName={profile.name}
        currentUser={currentUser}
        onResetSeed={handleReloadApp}
        isResetting={isResetting}
        isSidebarCollapsed={isSidebarCollapsed}
        onToggleSidebar={handleToggleSidebar}
        isOpenMobileSidebar={isMobileSidebarOpen}
        theme={theme}
        onToggleTheme={toggleTheme}
        isLargeText={isLargeText}
        onToggleTextSize={toggleTextSize}
        onOpenSetupWizard={() => setIsSetupWizardOpen(true)}
        onOpenAuthModal={() => setIsAuthModalOpen(true)}
        onLogout={handleLogout}
        onNavigateTab={(tab) => {
          navigateToTab(tab);
          setIsMobileSidebarOpen(false);
        }}
        activeTab={activeTab}
        featureToggles={featureToggles}
        onToggleModule={handleToggleModule}
        onEnableAllModules={handleEnableAllModules}
      />

      {/* Main View Area with Persistent Collapsible Sidebar */}
      <div className="flex-1 flex max-w-[1920px] w-full mx-auto relative">
        <Sidebar
          activeTab={activeTab}
          onSelectTab={(tab) => {
            navigateToTab(tab);
            setIsMobileSidebarOpen(false);
          }}
          activeMembersView={route.membersView || 'excel'}
          onSelectMembersView={(view) => {
            navigateToMembersView(view);
            setIsMobileSidebarOpen(false);
          }}
          activeWorkbenchSheet={route.workbenchSheet || 'loan_products'}
          onSelectWorkbenchSheet={(sheet) => {
            navigateToWorkbenchSheet(sheet);
            setIsMobileSidebarOpen(false);
          }}
          activeAccountingView={route.accountingView || 'overview'}
          onSelectAccountingView={(view) => {
            navigateToAccountingView(view);
            setIsMobileSidebarOpen(false);
          }}
          activeFinancialReport={route.financialReportType || 'trial_balance'}
          onSelectFinancialReport={(report) => {
            navigateToFinancialReport(report);
            setIsMobileSidebarOpen(false);
          }}
          activeReportsView={route.reportsView || 'subsidiary_ledger'}
          onSelectReportsView={(view) => {
            navigateToReportsView(view);
            setIsMobileSidebarOpen(false);
          }}
          featureToggles={featureToggles}
          currentUser={currentUser}
          isCollapsed={isSidebarCollapsed}
          onToggleCollapse={toggleSidebar}
          isOpenMobile={isMobileSidebarOpen}
          onCloseMobile={() => setIsMobileSidebarOpen(false)}
        />

        <main className="flex-1 p-3 sm:p-5 lg:p-6 overflow-x-hidden min-w-0">
          {activeTab === 'superadmin_console' && (
            <SuperAdminConsole
              currentUser={currentUser}
              branches={branches}
              cooperativeProfile={profile}
              onRefresh={refreshGlobalState}
              onNavigateToAudit={() => navigateToTab('audit_logs')}
            />
          )}

          {activeTab === 'dashboard' && (
            <DashboardView
              selectedBranchId={selectedBranchId}
              branches={branches}
              onNavigate={navigateToTab}
            />
          )}

          {activeTab === 'configuration' && (
            <ConfigCenter
              onRefresh={refreshGlobalState}
              onConfigUpdated={refreshGlobalState}
              currentUser={currentUser}
              initialSection={route.configSection}
              initialMode={route.configMode}
              initialSheet={route.configSheet}
              initialSubtab={route.configSubtab}
              onNavigateToView={navigateToConfigView}
            />
          )}

          {activeTab === 'excel_workbench' && (
            <ExcelWorkbench
              currentUser={currentUser}
              onRefresh={refreshGlobalState}
              initialSheet={route.workbenchSheet}
              onNavigateToSheet={navigateToWorkbenchSheet}
              hideSheetTabs
            />
          )}

          {activeTab === 'members' && (
            <MembersModule
              branches={branches}
              memberTypes={memberTypes}
              customFields={customFields}
              currentUser={currentUser}
              selectedBranchId={selectedBranchId}
              onSelectBranch={setSelectedBranchId}
              initialViewMode={route.membersView}
              onNavigateToFields={() => navigateToTab('member_fields')}
              onNavigateToProfile={navigateToMember}
              onRefreshCustomFields={refreshGlobalState}
            />
          )}

          {activeTab === 'member_profile' && (
            <MemberProfileView
              initialMemberId={selectedProfileMemberId}
              branches={branches}
              memberTypes={memberTypes}
              customFields={customFields}
              currentUser={currentUser}
              onSelectMember={navigateToMember}
              onNavigateToMembers={() => navigateToTab('members')}
              onNavigateToShareCapital={() => navigateToTab('share_capital')}
              onNavigateToSavings={() => navigateToTab('savings')}
              onNavigateToLoans={() => navigateToTab('loans')}
            />
          )}

          {activeTab === 'member_fields' && (
            <MemberCustomFieldsModule
              customFields={customFields}
              currentUser={currentUser}
              branches={branches}
              onRefresh={refreshGlobalState}
              onNavigateToMembers={() => navigateToTab('members')}
            />
          )}

          {activeTab === 'journal_fields' && (
            <JournalCustomFieldsModule
              customFields={customFields}
              currentUser={currentUser}
              branches={branches}
              onRefresh={refreshGlobalState}
              onNavigateToJournals={() => navigateToAccountingView('voucher_cards')}
            />
          )}

          {activeTab === 'user_documents' && (
            <UserDocumentManagementModule
              currentUser={currentUser}
              branches={branches}
              onRefresh={refreshGlobalState}
            />
          )}

          {activeTab === 'board_resolutions' && (
            <BoardResolutionsModule
              currentUser={currentUser}
              onRefresh={refreshGlobalState}
            />
          )}

          {activeTab === 'user_profile' && (
            <UserProfileView
              currentUser={currentUser}
              branches={branches}
              cooperative={profile}
              onUpdateUser={handleUpdateCurrentUser}
              onNavigateTab={(tab) => {
                navigateToTab(tab);
                setIsMobileSidebarOpen(false);
              }}
            />
          )}

          {activeTab === 'loans' && (
            <LoansModule
              branches={branches}
              loanProducts={loanProducts}
              cashAccounts={cashAccounts}
              currentUser={currentUser}
              selectedBranchId={selectedBranchId}
              onSelectBranch={setSelectedBranchId}
            />
          )}

          {activeTab === 'savings' && (
            <SavingsModule
              branches={branches}
              cashAccounts={cashAccounts}
              currentUser={currentUser}
              selectedBranchId={selectedBranchId}
              onSelectBranch={setSelectedBranchId}
            />
          )}

          {activeTab === 'share_capital' && (
            <ShareCapitalModule
              branches={branches}
              cashAccounts={cashAccounts}
              currentUser={currentUser}
              selectedBranchId={selectedBranchId}
              onSelectBranch={setSelectedBranchId}
            />
          )}

          {activeTab === 'accounting' && (
            <AccountingModule
              accounts={accounts}
              branches={branches}
              customFields={customFields}
              currentUser={currentUser}
              selectedBranchId={selectedBranchId}
              onSelectBranch={setSelectedBranchId}
              initialViewMode={route.accountingView}
              initialAccountId={route.accountId}
              onNavigateToView={navigateToAccountingView}
              onNavigateToJournalFields={() => navigateToTab('journal_fields')}
            />
          )}

          {activeTab === 'reports' && (
            <FinancialReportsView
              selectedBranchId={selectedBranchId}
              branches={branches}
              onSelectBranch={setSelectedBranchId}
              initialReportType={route.financialReportType}
              onNavigateToReport={navigateToFinancialReport}
            />
          )}

          {activeTab === 'reports_module' && (
            <ReportsModule
              accounts={accounts}
              branches={branches}
              currentUser={currentUser}
              coopProfile={profile}
              selectedBranchId={selectedBranchId}
              onSelectBranch={setSelectedBranchId}
              initialView={route.reportsView}
              onNavigateToView={navigateToReportsView}
            />
          )}

          {activeTab === 'audit_logs' && (
            <AuditLogsView
              currentUser={currentUser}
              branches={branches}
              coopProfile={profile}
            />
          )}
        </main>
      </div>

      {/* User Login and Registration Modal */}
      <AuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        branches={branches}
        onLoginSuccess={async (session) => {
          try {
            await saveAuthSession(session);
            setAuthSession(session);
            setIsAuthModalOpen(false);
            setIsLoading(true);
            await refreshGlobalState();
          } catch (error) {
            console.error('Failed to save authenticated session:', error);
          }
        }}
      />

      {/* Interactive Guided Setup & System Reset Center */}
      <SetupWizardModal
        isOpen={isSetupWizardOpen}
        onClose={() => setIsSetupWizardOpen(false)}
        onNavigateTab={(tabKey) => navigateToTab(tabKey as TabKey)}
        onRefreshData={refreshGlobalState}
      />
    </div>
  );
}
