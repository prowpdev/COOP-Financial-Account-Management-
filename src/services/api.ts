import { ReportTemplate, ReportTemplatePayload, ShareCapitalSetting, User } from '../types';
import { loadAuthSession } from './authSession';
const baseUrl = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');
export const DEFAULT_API_BASE = baseUrl;

const getInitialApiBase = (): string => {
  if (typeof window !== 'undefined') {
    const saved = localStorage.getItem('coop_api_endpoint');
    if (saved) return saved.replace(/\/+$/, '');
  }
  const envApiBase = import.meta.env.VITE_API_BASE_URL;
  if (envApiBase) return envApiBase.replace(/\/+$/, '');

  // In cloud sandbox or dev environments where .test is unresolvable, default to internal /api
  if (typeof window !== 'undefined') {
    const isCloudOrDev = window.location.hostname.includes('.run.app') || 
                          window.location.hostname.includes('webcontainer') || 
                          window.location.hostname.includes('localhost') ||
                          window.location.hostname.includes('127.0.0.1');
    if (isCloudOrDev) {
      return '/api';
    }
  }

  return DEFAULT_API_BASE.replace(/\/+$/, '');
};

let activeApiBase = getInitialApiBase();

export function setApiBase(url: string) {
  activeApiBase = url.replace(/\/$/, '');
  if (typeof window !== 'undefined') {
    localStorage.setItem('coop_api_endpoint', activeApiBase);
    window.dispatchEvent(new CustomEvent('coop:api-endpoint-changed', { detail: activeApiBase }));
  }
}

export function getApiBase() {
  return activeApiBase;
}

export const API_BASE = activeApiBase;

async function getAuthSessionContext(): Promise<{ token?: string; branchId?: string; userId?: string; roleId?: string }> {
  if (typeof window === 'undefined') return {};

  const session = await loadAuthSession();
  return {
    token: session?.token || undefined,
    branchId: session?.type === 'staff' ? session.user.branch_id || undefined : undefined,
    userId: session?.type === 'staff' ? session.user.id || undefined : undefined,
    roleId: session?.type === 'staff' ? session.user.role_id || undefined : undefined
  };
}

function createRequestHeaders(
  headers: HeadersInit | undefined,
  token?: string,
  branchId?: string,
  userId?: string,
  roleId?: string
): Headers {
  const requestHeaders = new Headers(headers);
  if (!requestHeaders.has('Content-Type')) {
    requestHeaders.set('Content-Type', 'application/json');
  }

  if (token) {
    requestHeaders.set('Authorization', `Bearer ${token}`);
  }

  if (branchId && !requestHeaders.has('x-branch-id')) {
    requestHeaders.set('x-branch-id', branchId);
  }

  if (userId && !requestHeaders.has('x-user-id')) {
    requestHeaders.set('x-user-id', userId);
  }

  if (roleId && !requestHeaders.has('x-user-role')) {
    requestHeaders.set('x-user-role', roleId);
  }

  return requestHeaders;
}

function addCurrentUserBranchId(url: string, branchId?: string): string {
  if (typeof window === 'undefined' || !branchId) return url;

  const requestUrl = new URL(url, window.location.origin);
  requestUrl.searchParams.set('current_user_branch_id', branchId);
  // if (!requestUrl.searchParams.has('branch_id')) {
  //   requestUrl.searchParams.set('branch_id', branchId);
  // }
  return requestUrl.toString();
}

export function safeArray<T = any>(payload: any): T[] {
  if (!payload) return [];
  if (Array.isArray(payload)) return payload;
  if (payload.data !== undefined) {
    if (Array.isArray(payload.data)) return payload.data;
    if (payload.data && typeof payload.data === 'object') {
      if (Array.isArray(payload.data.data)) return payload.data.data;
      if (Array.isArray(payload.data.members)) return payload.data.members;
      if (Array.isArray(payload.data.loans)) return payload.data.loans;
      if (Array.isArray(payload.data.accounts)) return payload.data.accounts;
      const vals = Object.values(payload.data);
      if (vals.length > 0 && typeof vals[0] === 'object' && vals[0] !== null) {
        return vals as T[];
      }
    }
  }
  if (Array.isArray(payload.members)) return payload.members;
  if (Array.isArray(payload.loans)) return payload.loans;
  if (Array.isArray(payload.accounts)) return payload.accounts;
  if (typeof payload === 'object') {
    const vals = Object.values(payload);
    if (vals.length > 0 && typeof vals[0] === 'object' && vals[0] !== null && ('id' in vals[0] || 'member_no' in vals[0] || 'code' in vals[0])) {
      return vals as T[];
    }
  }
  return [];
}
function handleUnauthorized() {
  localStorage.removeItem('token');
  localStorage.removeItem('user');
  localStorage.removeItem('branchId');

  sessionStorage.clear();

  window.location.replace('/login');
}
export async function fetchApi<T>(endpoint: string, options?: RequestInit, retries = 1): Promise<T> {
  let cleanEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  if (activeApiBase.endsWith('/api') && cleanEndpoint.startsWith('/api/')) {
    cleanEndpoint = cleanEndpoint.substring(4);
  }
  const targetUrl = `${activeApiBase}${cleanEndpoint}`;

  try {
    const { token, branchId, userId, roleId } = await getAuthSessionContext();
    const requestUrl = options?.method?.toUpperCase() === 'DELETE'
      ? targetUrl
      : addCurrentUserBranchId(targetUrl, branchId);
    const response = await fetch(requestUrl, {
      ...options,
      headers: createRequestHeaders(options?.headers, token, branchId, userId, roleId)
    });
    // Handle expired or invalid authentication
    if (response.status === 401) {
      handleUnauthorized();

      throw Object.assign(new Error('Session expired. Please log in again.'), {
        isUnauthorized: true
      });
    }
    const responseText = await response.text();
    if (!responseText) {
      throw new Error(
        response.statusText || `API returned an empty response (HTTP ${response.status}).`
      );
    }

    let data: any;
    try {
      data = responseText ? JSON.parse(responseText) : null;
    } catch {
      if (!response.ok) {
        throw new Error(responseText || response.statusText || `API request failed with status ${response.status}`);
      }
      throw new Error(`API returned an invalid response: ${responseText}`);
    }

    if (!response.ok || data?.success === false) {
      const errorMessage =
        (typeof data?.message === 'string' && data.message) ||
        (typeof data?.error === 'string' && data.error) ||
        response.statusText ||
        `API request failed with status ${response.status}`;
      throw new Error(errorMessage);

    }
    // Let open reports re-query immediately after any successful create, edit, or posting.
    // This avoids making users refresh the browser to see saved data.
    if (options?.method && options.method.toUpperCase() !== 'GET' && typeof window !== 'undefined') {
      window.dispatchEvent(new Event('coop:data-changed'));
    }
    return data;
  } catch (err: any) {
    // For transient network hiccups (such as dev server reload), retry once
    if (retries > 0 && (!options?.method || options.method.toUpperCase() === 'GET')) {
      await new Promise(resolve => setTimeout(resolve, 400));
      return fetchApi<T>(endpoint, options, retries - 1);
    }

    throw err;
  }
}

export const api = {
  //public branches
  getPublicBranches: async () => fetchApi<{ success: boolean; data: any }>('/public/branches'),
  CreateCoop: async (newCooperative: any) => fetchApi<{ message:string, success: boolean; data: any }>('/public/cooperative/create',{
    method: 'POST',
    body: JSON.stringify(newCooperative)
  }),
  CreateBranch: async (newBranch: any) => fetchApi<{ message:string, success: boolean; data: any }>('/public/branch',{
    method: 'POST',
    body: JSON.stringify(newBranch)
  }),
  //Accounting
  getMemberSubsidiaryData: async (id:any) => fetchApi<{ success: boolean; data: any }>(`/get/member/subsidiary/${id}`),
  getJournalSubsidiaryData: (id:any) => fetchApi<{ success: boolean; data: any }>(`/get/journal/subsidiary/${id}`),
  // Seeders
  LoadSeeders: async () => {
    const res = await fetchApi<{ success: boolean; data: any }>('/database/seeder', { method: 'GET' });
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('coop:data-changed'));
    }
    return res;
  },
  ResetSeeders: async () => {
    const res = await fetchApi<{ success: boolean; data: any }>('/database/seeder/reset', { method: 'GET' });
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('coop:data-changed'));
    }
    return res;
  },
  // Config
  getConfig: () => fetchApi<{ success: boolean; data: any }>('/config/all'),
  updateSetting: (body: { key: string; value: string; changed_by?: string; reason?: string }) =>
    fetchApi<{ success: boolean; setting: any }>('/config/system-settings', {
      method: 'PUT',
      body: JSON.stringify(body)
    }),
  toggleFeature: (
    key: string,
    enabled: boolean,
    changed_by?: string,
    reason?: string,
    name?: string,
    description?: string
  ) =>
    fetchApi<{ success: boolean; toggle: any }>('/config/feature-toggles/toggle', {
      method: 'POST',
      body: JSON.stringify({ key, enabled, changed_by, reason, name, description })
    }),

  // Chart of Accounts
  getChartOfAccounts: async () => {
    const res = await fetchApi<{ success: boolean; data: any[] }>('/accounting/chart');
    return { ...res, data: safeArray(res) };
  },
  createAccount: (account: any) =>
    fetchApi<{ success: boolean; data: any }>('/config/chart-of-accounts', {
      method: 'POST',
      body: JSON.stringify(account)
    }),
  updateAccount: (id: string, account: any) =>
    fetchApi<{ success: boolean; data: any }>(`/config/chart-of-accounts/${id}`, {
      method: 'PUT',
      body: JSON.stringify(account)
    }),
  deleteAccount: (id: string) =>
    fetchApi<{ success: boolean; message: string }>(`/config/chart-of-accounts/${id}`, {
      method: 'DELETE'
    }),
  importChartOfAccountsCsv: (payload: {
    accounts?: any[];
    csv_text?: string;
    mode?: 'upsert' | 'insert';
    performed_by?: string;
  }) =>
    fetchApi<{
      success: boolean;
      count: number;
      inserted: number;
      updated: number;
      skipped?: number;
      message: string;
      errors?: string[];
    }>('/config/chart-of-accounts/import-csv', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),

  // Accounting Mapping
  getAccountingMappings: () =>
    fetchApi<{ success: boolean; data: any }>('/config/accounting-mappings'),
  createAccountingMapping: (mapping: any) =>
    fetchApi<{ success: boolean; data: any }>('/config/accounting-mappings', {
      method: 'POST',
      body: JSON.stringify(mapping)
    }),
  updateMapping: (id: string, mapping: any) =>
    fetchApi<{ success: boolean; data: any }>(`/config/accounting-mappings/${id}`, {
      method: 'PUT',
      body: JSON.stringify(mapping)
    }),
  deleteMapping: (id: string) =>
    fetchApi<{ success: boolean; data: any }>(`/config/accounting-mappings/${id}`, {
      method: 'DELETE'
    }),
  resetDefaultMappings: () =>
    fetchApi<{ success: boolean; data: any }>('/config/accounting-mappings/reset', {
      method: 'POST'
    }),

  // Loan Products & Versioning
  createLoanProduct: (product: any) =>
    fetchApi<{ success: boolean; data: any }>('/config/loan-products', {
      method: 'POST',
      body: JSON.stringify(product)
    }),
  getLoanProduct: (id: string) =>
    fetchApi<{ success: boolean; data: any }>(`/config/loan-products/${id}`),
  updateLoanProduct: (id: string, product: any) =>
    fetchApi<{ success: boolean; data: any; previous_version: any }>(`/config/loan-products/${id}`, {
      method: 'PUT',
      body: JSON.stringify(product)
    }),
  deleteLoanProduct: (id: string, changed_by?: string) =>
    fetchApi<{ success: boolean; message: string }>(`/config/loan-products/${id}`, {
      method: 'DELETE',
      body: JSON.stringify({ changed_by })
    }),
  importLoanProductsCsv: (payload: {
    loan_products?: any[];
    csv_text?: string;
    mode?: 'upsert' | 'insert';
    performed_by?: string;
  }) =>
    fetchApi<{
      success: boolean;
      count: number;
      inserted: number;
      updated: number;
      skipped?: number;
      message: string;
      errors?: string[];
    }>('/config/loan-products/import-csv', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  getPenaltyRules: () =>
    fetchApi<{ success: boolean; data: any[] }>('/config/penalty-rules'),
  getApprovalWorkflows: () =>
    fetchApi<{ success: boolean; data: any[] }>('/config/approval-workflows'),
  getDocumentRequirements: () =>
    fetchApi<{ success: boolean; data: any[] }>('/config/document-requirements'),

  // Fees & Penalties
  getFees: () =>
    fetchApi<{ success: boolean; data: any[] }>('/config/fees'),
  getFee: (id: string) =>
    fetchApi<{ success: boolean; data: any }>(`/config/fees/${id}`),
  createFee: (fee: any) =>
    fetchApi<{ success: boolean; data: any }>('/config/fees', {
      method: 'POST',
      body: JSON.stringify(fee)
    }),
  updateFee: (id: string, fee: any) =>
    fetchApi<{ success: boolean; data: any }>(`/config/fees/${id}`, {
      method: 'PUT',
      body: JSON.stringify(fee)
    }),
  deleteFee: (id: string, changed_by?: string) =>
    fetchApi<{ success: boolean; message: string }>(`/config/fees/${id}`, {
      method: 'DELETE',
      body: JSON.stringify({ changed_by })
    }),

  // Cash Accounts
  createCashAccount: (acc: any) =>
    fetchApi<{ success: boolean; data: any }>('/config/cash-accounts', {
      method: 'POST',
      body: JSON.stringify(acc)
    }),
  updateCashAccount: (id: string, acc: any) =>
    fetchApi<{ success: boolean; data: any }>(`/config/cash-accounts/${id}`, {
      method: 'PUT',
      body: JSON.stringify(acc)
    }),
  deleteCashAccount: (id: string) =>
    fetchApi<{ success: boolean; message?: string }>(`/config/cash-accounts/${id}`, {
      method: 'DELETE'
    }),
  autoAlignCashAccountsGl: () =>
    fetchApi<{ success: boolean; count: number; data: any }>('/config/cash-accounts/auto-align-gl', {
      method: 'POST'
    }),
  transferCash: (data: {
    from_account_id: string;
    to_account_id: string;
    amount: number;
    notes?: string;
    performed_by?: string;
    transaction_date?: string;
  }) =>
    fetchApi<{ success: boolean; data: any }>('/cash-accounts/transfer', {
      method: 'POST',
      body: JSON.stringify(data)
    }),
  replenishCash: (data: {
    account_id: string;
    amount: number;
    source_account_id?: string;
    notes?: string;
    transaction_date?: string;
  }) =>
    fetchApi<{ success: boolean; data: any }>('/cash-accounts/replenish', {
      method: 'POST',
      body: JSON.stringify(data)
    }),

  // Branches
  createBranch: (branch: any) =>
    fetchApi<{ success: boolean; data: any }>('/config/branches', {
      method: 'POST',
      body: JSON.stringify(branch)
    }),
  updateBranch: (id: string, branch: any) =>
    fetchApi<{ success: boolean; data: any }>(`/config/branches/${id}`, {
      method: 'PUT',
      body: JSON.stringify(branch)
    }),
  deleteBranch: (id: string) =>
    fetchApi<{ success: boolean; message: string }>(`/config/branches/${id}`, {
      method: 'DELETE'
    }),

  // Approval Workflows & Rules
  createApprovalWorkflow: (wf: any) =>
    fetchApi<{ success: boolean; data: any }>('/config/approval-workflows', {
      method: 'POST',
      body: JSON.stringify(wf)
    }),
  createApprovalRule: (rule: any) =>
    fetchApi<{ success: boolean; data: any }>('/config/approval-rules', {
      method: 'POST',
      body: JSON.stringify(rule)
    }),
  updateApprovalRule: (id: string, rule: any) =>
    fetchApi<{ success: boolean; data: any }>(`/config/approval-rules/${id}`, {
      method: 'PUT',
      body: JSON.stringify(rule)
    }),
  deleteApprovalRule: (id: string) =>
    fetchApi<{ success: boolean; message: string }>(`/config/approval-rules/${id}`, {
      method: 'DELETE'
    }),

  // Custom Fields & Member Types
  createCustomField: (field: any) =>
    fetchApi<{ success: boolean; data: any }>('/config/custom-fields', {
      method: 'POST',
      body: JSON.stringify(field)
    }),
  updateCustomField: (id: string, field: any) =>
    fetchApi<{ success: boolean; data: any }>(`/config/custom-fields/${id}`, {
      method: 'PUT',
      body: JSON.stringify(field)
    }),
  deleteCustomField: (id: string, changed_by?: string) =>
    fetchApi<{ success: boolean; message: string }>(`/config/custom-fields/${id}`, {
      method: 'DELETE',
      body: JSON.stringify({ changed_by })
    }),

  // Savings Products
  createSavingsProduct: (product: any) =>
    fetchApi<{ success: boolean; data: any }>('/config/savings-products', {
      method: 'POST',
      body: JSON.stringify(product)
    }),
  getSavingsProducts: async () => {
    const res = await fetchApi<{ success: boolean; data: any }>('/config/all');
    return { success: true, data: res.data?.savings_products || [] };
  },
  createSavingsAccount: (account: any) =>
    fetchApi<{ success: boolean; data: any }>('/savings/accounts', {
      method: 'POST',
      body: JSON.stringify(account)
    }),

  // Numbering Formats
  updateNumberingFormat: (id: string, fmt: any) =>
    fetchApi<{ success: boolean; data: any }>(`/config/numbering-formats/${id}`, {
      method: 'PUT',
      body: JSON.stringify(fmt)
    }),
  createNumberingFormat: (fmt: any) =>
    fetchApi<{ success: boolean; data: any }>('/config/numbering-formats', {
      method: 'POST',
      body: JSON.stringify(fmt)
    }),
  deleteNumberingFormat: (id: string) =>
    fetchApi<{ success: boolean; message: string }>(`/config/numbering-formats/${id}`, {
      method: 'DELETE'
    }),

  // Payment Allocation Priorities
  updatePaymentAllocationRule: (id: string, priorities: any[]) =>
    fetchApi<{ success: boolean; data: any }>(`/config/payment-allocation-rules/${id}`, {
      method: 'PUT',
      body: JSON.stringify({ priorities })
    }),

  // Accounting Periods
  closeAccountingPeriod: (period_id: string, closed_by?: string) =>
    fetchApi<{ success: boolean; data: any }>('/config/accounting-periods/close', {
      method: 'POST',
      body: JSON.stringify({ period_id, closed_by })
    }),
  reopenAccountingPeriod: (period_id: string, reopened_by?: string) =>
    fetchApi<{ success: boolean; data: any }>('/config/accounting-periods/reopen', {
      method: 'POST',
      body: JSON.stringify({ period_id, reopened_by })
    }),
  createAccountingPeriod: (data: {name: string; start_date: string; end_date: string; status: string; created_by?: string;}) =>
    fetchApi<{ success: boolean; data: any }>('/config/accounting-periods/create',{
        method: 'POST',
        body: JSON.stringify(data)
    }),
  generateYearlyAccountingPeriods: (fiscal_year?: number) =>
    fetchApi<{ success: boolean; message?: string; data: any[] }>('/config/accounting-periods/generate-year', {
      method: 'POST',
      body: JSON.stringify({ fiscal_year: fiscal_year || 2026 })
    }),
  deleteAccountingPeriod: (period_id: string) =>
    fetchApi<{ success: boolean; message?: string }>(`/config/accounting-periods/${period_id}`, {
      method: 'DELETE'
    }),

  // Operations: Members
  deleteMember: (id: string) =>
    fetchApi<{ success: boolean; message?: string }>(`/members/${id}`, {
      method: 'DELETE'
  }),
  getMembers: async (branch_id?: string) => {
    const query = branch_id && branch_id !== 'all' ? `?branch_id=${branch_id}` : '';
    const res = await fetchApi<{ success: boolean; data: any[] }>(`/members${query}`);
    return { ...res, data: safeArray(res) };
  },
getMemberReport: async (memberId: string) => {
  const res = await fetchApi<{ success: boolean; data: any }>(
    `/members/${memberId}/report`
  );

  const report = res.data || {};

  // ==========================================
  // JOURNAL VOUCHERS
  // ==========================================

  const journalVouchers = Array.isArray(report.journal_vouchers)
    ? report.journal_vouchers
    : Array.isArray(report.journalVouchers)
      ? report.journalVouchers
      : [];

  // ==========================================
  // JOURNAL TRANSACTION LINES
  // ==========================================

  const journalTransactions = Array.isArray(report.journal_voucher_lines)
    ? report.journal_voucher_lines
    : Array.isArray(report.journalVoucherLines)
      ? report.journalVoucherLines
      : journalVouchers.flatMap(
          (voucher: any) =>
            Array.isArray(voucher.lines)
              ? voucher.lines.map((line: any) => ({
                  ...line,
                  journal_entry_id:
                    line.journal_entry_id || voucher.id,
                  voucher_id: voucher.id,
                  voucher_number: voucher.voucher_number,
                  date: voucher.posting_date,
                  description: voucher.description || '',
                  status: voucher.status || null
                }))
              : []
        );

  // ==========================================
  // SHARE CAPITAL TRANSACTIONS
  // ==========================================

  const shareTransactions = Array.isArray(report.share_transactions)
    ? report.share_transactions
    : Array.isArray(report.shareTransactions)
      ? report.shareTransactions
      : [];

  // ==========================================
  // TRANSACTIONS
  // ==========================================

  const transactions = Array.isArray(report.transactions)
    ? report.transactions.map((transaction: any) => {
        const type =
          transaction.type ||
          transaction.transaction_type ||
          'Transaction';

        const source = String(
          transaction.category ||
          transaction.source ||
          ''
        ).toLowerCase();

        const isJv = Boolean(
          transaction.is_jv ||
          transaction.is_manual_jv ||
          source === 'journal' ||
          String(type).toLowerCase().includes('journal') ||
          String(type).toLowerCase().includes('jv')
        );

        const category = transaction.category || (
          isJv ? 'Journal' :
          source.includes('loan') ? 'Loans' :
          source.includes('saving') ? 'Savings' :
          source.includes('share') ? 'Share Capital' :
          'Journal'
        );

        const amount = Number(
          transaction.amount ||
          transaction.total_amount ||
          0
        );

        const isLoanRelease =
          type === 'LOAN_RELEASE' ||
          String(type).toLowerCase().includes('loan release');

        const isLoanPayment =
          type === 'LOAN_PAYMENT' ||
          String(type).toLowerCase().includes('loan payment');

        // ==========================================
        // MATCH JOURNAL LINES TO TRANSACTION
        // ==========================================

        const lines = journalTransactions.filter(
          (line: any) => {

            // Match by journal entry ID
            if (
              line.journal_entry_id &&
              line.journal_entry_id === transaction.transaction_id
            ) {
              return true;
            }

            // Match by voucher ID
            if (
              line.voucher_id &&
              line.voucher_id === transaction.transaction_id
            ) {
              return true;
            }

            // Match by voucher number
            if (
              line.voucher_number &&
              line.voucher_number === transaction.reference_number
            ) {
              return true;
            }

            return false;
          }
        );

        return {
          ...transaction,

          id:
            transaction.id ||
            transaction.transaction_id ||
            transaction.reference_number,

          date:
            transaction.date ||
            transaction.transaction_date,

          type: isLoanRelease
            ? 'Loan released'
            : isLoanPayment
              ? 'Loan payment'
              : type,

          reference:
            transaction.reference ||
            transaction.reference_number ||
            transaction.voucher_number,

          category,

          amount,

          // ==========================================
          // JOURNAL LINES
          // ==========================================
          lines,

          debit:
            transaction.debit !== undefined
              ? Number(transaction.debit)
              : isLoanRelease
                ? amount
                : 0,

          credit:
            transaction.credit !== undefined
              ? Number(transaction.credit)
              : isLoanPayment
                ? amount
                : 0
        };
      })
    : [];

  return {
    ...res,

    data: {
      ...report,

      transactions,

      journalVouchers,

      journalTransactions,

      shareTransactions,

      share_transactions: shareTransactions
    }
  };
},
  createMember: (member: any) =>
    fetchApi<{ success: boolean; data: any }>('/members', {
      method: 'POST',
      body: JSON.stringify(member)
    }),
  importMembersCsv: (payload: {
    csv_text?: string;
    members?: any[];
    custom_field_definitions?: Array<{ field_name: string; field_label: string; field_type?: string }>;
    default_branch_id?: string;
    default_member_type_id?: string;
    performed_by?: string;
  }) =>
    fetchApi<{
      success: boolean;
      message: string;
      data: {
        imported_count: number;
        members: any[];
        new_custom_fields: any[];
        warnings: string[];
      };
    }>('/members/import-csv', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  updateMember: (id: string, member: any) =>
    fetchApi<{ success: boolean; data: any }>(`/members/${id}`, {
      method: 'PUT',
      body: JSON.stringify(member)
    }),
  getMemberProfile: async (id: string) => {
    return fetchApi<{ success: boolean; data: any }>(`/members/${id}/profile`);
  },
  uploadMemberDocument: async (id: string, docData: any) => {
    return fetchApi<{ success: boolean; data: any }>(`/members/${id}/documents`, {
      method: 'POST',
      body: JSON.stringify(docData)
    });
  },
  deleteMemberDocument: async (id: string, docKey: string) => {
    return fetchApi<{ success: boolean; data: any }>(`/members/${id}/documents/${docKey}`, {
      method: 'DELETE'
    });
  },
  // update loan status
  updateLoan: async (loanId: string | number, status: any) => {
    return fetchApi<{ success: boolean; data: any }>(`/loan/${loanId}`, {
        method: 'PUT',
        body: JSON.stringify(status)
    });
  },
  // Operations: Loans
  getLoans: async (branch_id?: string) => {
    const query = branch_id && branch_id !== 'all' ? `?branch_id=${branch_id}` : '';
    const res = await fetchApi<{ success: boolean; data: any[] }>(`/loans${query}`);
    return { ...res, data: safeArray(res) };
  },
  calculateSchedule: async (params: any) => {
    const res = await fetchApi<any>('/loans/calculate-schedule', {
      method: 'POST',
      body: JSON.stringify({
        ...params,
        principal_amount: params.principal_amount ?? params.principal,
        annual_interest_rate: params.annual_interest_rate ?? params.annual_rate,
        interest_calculation_method: params.interest_calculation_method ?? params.method,
        payment_frequency: params.payment_frequency ?? params.frequency,
        disbursement_date: params.disbursement_date ?? params.start_date
      })
    });
    const schedule = res.data?.schedule || res.schedule || [];
    const summary = res.data?.summary || res.summary || {};
    return {
      ...res,
      data: {
        ...(res.data || {}),
        schedule,
        installment_amount: res.data?.installment_amount
          ?? res.installment_amount
          ?? schedule[0]?.total_installment
          ?? 0,
        total_principal: res.data?.total_principal
          ?? summary.principal
          ?? params.principal_amount
          ?? params.principal
          ?? 0,
        total_interest: res.data?.total_interest
          ?? summary.total_interest
          ?? 0,
        total_repayment: res.data?.total_repayment
          ?? summary.total_payment
          ?? 0
      }
    };
  },
  originateLoan: (params: any) =>
    fetchApi<{ success: boolean; data: any; schedule: any[]; accounting_posting: any }>('/loan/originate', {
      method: 'POST',
      body: JSON.stringify(params)
    }),
  applyLoan: (params: any) =>
    fetchApi<{ success: boolean; data: any; schedule?: any[]; accounting_posting?: any }>('/loan/apply', {
      method: 'POST',
      body: JSON.stringify(params)
    }),
getLoanApplications: async (params?: {
  branchId?: string;
  status?: string;
  memberId?: string;
}) => {
    const payload = {
      branch_id: params?.branchId && params.branchId !== 'all'
        ? params.branchId
        : undefined,

      status: params?.status && params.status !== 'all'
        ? params.status
        : undefined,

      member_id: params?.memberId || undefined,
    };

    const res = await fetchApi<{ success: boolean; data: any[] }>(
      '/loan/applications',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );

    return {
      ...res,
      data: safeArray(res),
    };
},
  applyLoanApplication: (params: any) =>
    fetchApi<{ success: boolean; data: any; message?: string }>('/loan/apply', {
      method: 'POST',
      body: JSON.stringify(params)
    }),
  approveLoanApplication: (params: { application_id: string; approved_amount: number; approved_by?: string; reviewed_by?: string; reviewed_date?: string; remarks?: string; performed_by?: string }) =>
    fetchApi<{ success: boolean; data: any; message?: string }>('/loan/applications/approve', {
      method: 'POST',
      body: JSON.stringify(params)
    }),
  rejectLoanApplication: (params: { application_id: string; reviewed_by?: string; remarks?: string; performed_by?: string }) =>
    fetchApi<{ success: boolean; data: any; message?: string }>('/loan/applications/reject', {
      method: 'POST',
      body: JSON.stringify(params)
    }),
  originateApprovedLoan: (params: { application_id: string; cash_account_id: string; disbursement_date?: string; first_due_date?: string; performed_by?: string }) =>
    fetchApi<{ success: boolean; data: any; schedule?: any[]; accounting_posting?: any; message?: string }>('/loan/originate', {
      method: 'POST',
      body: JSON.stringify(params)
    }),
  getLoan: (loanId: string) =>
    fetchApi<{ success: boolean; data: any }>(`/loans/${loanId}`),
  getLoanSchedule: (loanId: string) =>
    fetchApi<{ success: boolean; data: any[] }>(`/loans/${loanId}/schedule`),
  getLoanLedger: (loanId: string) =>
    fetchApi<{ success: boolean; data: { loan: any; schedule: any[]; payments: any[]; ledger: any[] } }>(`/loans/${loanId}/ledger`),
  repayLoan: (loanId: string, params: {
    amount: number;
    payment_date?: string;
    payment_mode?: 'installment' | 'payoff';
    cash_account_id?: string;
    allocation_rule_id?: string;
    performed_by?: string;
    notes?: string;
    loan_product_id?: string;
    member_id?: string;
    branch_id?: string;
  }) =>
    fetchApi<{ success: boolean; payment: any; allocation: any; loan_updated: any; journal_entry: any }>(`/loans/${loanId}/repay`, {
      method: 'POST',
      body: JSON.stringify(params)
    }),
  adjustLoanPayment: (paymentId: string, params: {
    payment_date?: string;
    receipt_no?: string;
    total_amount?: number;
    amount?: number;
    principal_amount?: number;
    interest_amount?: number;
    penalty_amount?: number;
    fee_amount?: number;
    cash_account_id?: string;
    notes?: string;
    adjustment_reason?: string;
    performed_by?: string;
  }) =>
    fetchApi<{ success: boolean; message: string; payment: any; allocation: any; loan_updated: any }>(`/loans/payments/${paymentId}`, {
      method: 'PUT',
      body: JSON.stringify(params)
    }),
  voidLoanPayment: (paymentId: string, params?: { reason?: string; performed_by?: string }) =>
    fetchApi<{ success: boolean; message: string; loan_updated: any }>(`/loans/payments/${paymentId}/void`, {
      method: 'POST',
      body: JSON.stringify(params || {})
    }),
  getAuditLogs: async (branch_id?: string) => {
    const query = branch_id && branch_id !== 'all' ? `?branch_id=${branch_id}` : '';
    const res = await fetchApi<{ success: boolean; data: any[] }>(`/audit-logs${query}`);
    return { ...res, data: safeArray(res) };
  },
  recordAuditLog: (params: { setting: string; old_value?: any; new_value?: any; changed_by?: string; reason?: string }) =>
    fetchApi<{ success: boolean; data: any }>('/audit-logs', {
      method: 'POST',
      body: JSON.stringify(params)
    }),

  // Operations: Savings
  getSavingsAccounts: async (branch_id?: string) => {
    const query = branch_id && branch_id !== 'all' ? `?branch_id=${branch_id}` : '';
    const res = await fetchApi<{ success: boolean; data: any[] }>(`/savings/accounts${query}`);
    return { ...res, data: safeArray(res) };
  },
  transactSavings: (params: any) =>
    fetchApi<{ success: boolean; data: any; account_updated: any }>('/savings/transact', {
      method: 'POST',
      body: JSON.stringify(params)
    }),
  // get share capital settings
 
  // Operations: Share Capital
  getShareCapitalAccounts: async (branch_id?: string) => {
    const query = branch_id && branch_id !== 'all' ? `?branch_id=${branch_id}` : '';
    const res = await fetchApi<{ success: boolean; data: any[] }>(`/share-capital/accounts${query}`);
    return { ...res, data: safeArray(res) };
  },
  getShareCapitalAccount: (id: string) =>
    fetchApi<{ success: boolean; data: any }>(`/share-capital/accounts/${id}`),
  getShareCapitalLedger: (id: string) =>
    fetchApi<{ success: boolean; data: { account: any; ledger: any[] } }>(`/share-capital/accounts/${id}/ledger`),
  createShareCapitalAccount: (account: any) =>
    fetchApi<{ success: boolean; data: any }>('/share-capital/accounts', {
      method: 'POST',
      body: JSON.stringify(account)
    }),
  updateShareCapitalAccount: (id: string, updates: any) =>
    fetchApi<{ success: boolean; data: any; message?: string }>(`/share-capital/accounts/${id}`, {
      method: 'PUT',
      body: JSON.stringify(updates)
    }),
  deleteShareCapitalAccount: (id: string) =>
    fetchApi<{ success: boolean; message: string }>(`/share-capital/accounts/${id}`, {
      method: 'DELETE'
    }),
  payShareCapital: (params: any) =>
    fetchApi<{ success: boolean; data: any; account: any }>('/share-capital/pay', {
      method: 'POST',
      body: JSON.stringify(params)
    }),
  getShareCapitalSettings: async () => {
    const res = await fetchApi<{ success: boolean; data: ShareCapitalSetting[] }>('/share-capital/settings');
    return { ...res, data: safeArray<ShareCapitalSetting>(res) };
  },
  createShareCapitalSetting: (setting: Partial<ShareCapitalSetting> & { changed_by?: string; reason?: string }) =>
    fetchApi<{ success: boolean; data: ShareCapitalSetting; message?: string }>('/share-capital/settings', {
      method: 'POST',
      body: JSON.stringify(setting)
    }),
  updateShareCapitalSetting: (id: string, updates: Partial<ShareCapitalSetting> & { changed_by?: string; reason?: string }) =>
    fetchApi<{ success: boolean; data: ShareCapitalSetting; message?: string }>(`/share-capital/settings/${id}`, {
      method: 'PUT',
      body: JSON.stringify(updates)
    }),

  // Operations: General Accounting
  getJournals: async (branch_id?: string) => {
    const query = branch_id && branch_id !== 'all' ? `?branch_id=${branch_id}` : '';
    const res = await fetchApi<{ success: boolean; data: any[] }>(`/accounting/journals${query}`);
    return { ...res, data: safeArray(res) };
  },
  createManualJournal: (params: any) =>
    fetchApi<{ success: boolean; data: any }>('/accounting/manual-journal', {
      method: 'POST',
      body: JSON.stringify(params)
    }),
  updateJournal: (id: string, params: any) =>
    fetchApi<{ success: boolean; data: any; message?: string }>(`/accounting/journals/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(params)
    }),
  updateJournalCustomFields: (
    id: string,
    payload: { custom_field_values: Record<string, any>; performed_by?: string; reason?: string }
  ) =>
    fetchApi<{ success: boolean; data: any; message?: string }>(
      `/accounting/journals/${encodeURIComponent(id)}/custom-fields`,
      {
        method: 'PUT',
        body: JSON.stringify(payload)
      }
    ),
  deleteJournalEntry: (id: string) =>
    fetchApi<{ success: boolean; message: string }>(`/accounting/journals/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    }),
  deleteJournalEntries: async (data: any) =>
    fetchApi<{ success: boolean; message: string }>(`/accounting/journals`, {
      method: 'DELETE',
      body: JSON.stringify(data)
    }),
  importJournalsCsv: (params: {
    entries: any[];
    custom_field_definitions?: Array<{ field_name: string; field_label: string; field_type?: string }>;
    branch_id?: string;
    performed_by?: string;
  }) =>
    fetchApi<{
      success: boolean;
      message: string;
      count: number;
      inserted: number;
      skipped: number;
      errors?: Array<{ voucher_number?: string; error: string }>;
      data: any[];
    }>('/accounting/journals/import-csv', {
      method: 'POST',
      body: JSON.stringify(params)
    }),
  getGLReconciliation: (branch_id?: string) =>
    fetchApi<{
      success: boolean;
      data: {
        timestamp: string;
        branch_id: string;
        all_reconciled: boolean;
        total_variance_magnitude: number;
        checks: Array<{
          id: string;
          name: string;
          control_gl_code: string;
          control_gl_name: string;
          normal_balance: string;
          subledger_balance: number;
          gl_balance: number;
          variance: number;
          is_reconciled: boolean;
          items_count: number;
          breakdown: any[];
        }>;
      };
    }>(`/accounting/reconciliation${branch_id && branch_id !== 'all' ? `?branch_id=${branch_id}` : ''}`),

  // Reports
  getTrialBalance: (
    branch_id?: string,
    filters?: {
      period_id?: string;
      fiscal_year?: string;
      start_date?: string;
      end_date?: string;
      as_of_date?: string;
    }
  ) => {
    const params = new URLSearchParams();
    if (branch_id && branch_id !== 'all') params.set('branch_id', branch_id);
    if (filters?.period_id && filters.period_id !== 'all') params.set('period_id', filters.period_id);
    if (filters?.fiscal_year && filters.fiscal_year !== 'all') params.set('fiscal_year', filters.fiscal_year);
    if (filters?.start_date) params.set('start_date', filters.start_date);
    if (filters?.end_date) params.set('end_date', filters.end_date);
    if (filters?.as_of_date) params.set('as_of_date', filters.as_of_date);
    const qs = params.toString();
    return fetchApi<{ success: boolean; data: any }>(`/reports/trial-balance${qs ? `?${qs}` : ''}`);
  },
  getFinancialStatements: (
    branch_id?: string,
    filters?: {
      period_id?: string;
      fiscal_year?: string;
      start_date?: string;
      end_date?: string;
      as_of_date?: string;
    }
  ) => {
    const params = new URLSearchParams();
    if (branch_id && branch_id !== 'all') params.set('branch_id', branch_id);
    if (filters?.period_id && filters.period_id !== 'all') params.set('period_id', filters.period_id);
    if (filters?.fiscal_year && filters.fiscal_year !== 'all') params.set('fiscal_year', filters.fiscal_year);
    if (filters?.start_date) params.set('start_date', filters.start_date);
    if (filters?.end_date) params.set('end_date', filters.end_date);
    if (filters?.as_of_date) params.set('as_of_date', filters.as_of_date);
    const qs = params.toString();
    return fetchApi<{ success: boolean; data: any }>(`/reports/financial-statements${qs ? `?${qs}` : ''}`);
  },
  getFinancialReport: async (
    type: string,
    branch_id?: string,
    filters?: {
      period_id?: string;
      fiscal_year?: string;
      start_date?: string;
      end_date?: string;
      as_of_date?: string;
    }
  ) => {
    const params = new URLSearchParams();
    if (branch_id && branch_id !== 'all') params.set('branch_id', branch_id);
    if (filters?.period_id && filters.period_id !== 'all') params.set('period_id', filters.period_id);
    if (filters?.fiscal_year && filters.fiscal_year !== 'all') params.set('fiscal_year', filters.fiscal_year);
    if (filters?.start_date) params.set('start_date', filters.start_date);
    if (filters?.end_date) params.set('end_date', filters.end_date);
    if (filters?.as_of_date) params.set('as_of_date', filters.as_of_date);
    const qs = params.toString();
    const q = qs ? `?${qs}` : '';
    const normalizeAcc = (a: any) => ({
      ...a,
      code: String(a.code ?? a.account_code ?? ''),
      account_code: String(a.account_code ?? a.code ?? ''),
      type: String(a.type ?? a.category ?? ''),
      debit: Number((Number(a.debit ?? 0)).toFixed(2)),
      credit: Number((Number(a.credit ?? 0)).toFixed(2)),
      balance: Number((Number(a.balance ?? a.amount ?? a.net_balance ?? 0)).toFixed(2)),
    });

    if (type === 'trial_balance') {
      const res = await fetchApi<{ success: boolean; data: any }>(`/reports/trial-balance${q}`);
      const rawAccounts = res.data?.balances || res.data?.accounts || [];
      return {
        success: true,
        data: {
          period: res.data?.period || null,
          filters: res.data?.filters || null,
          accounts: rawAccounts.map(normalizeAcc),
          total_debit: Number(res.data?.total_debit || 0),
          total_credit: Number(res.data?.total_credit || 0),
          variance: Number(res.data?.variance ?? ((res.data?.total_debit || 0) - (res.data?.total_credit || 0))),
          difference: Number(res.data?.difference ?? ((res.data?.total_debit || 0) - (res.data?.total_credit || 0))),
          is_balanced: res.data?.is_balanced ?? (Math.abs((res.data?.total_debit || 0) - (res.data?.total_credit || 0)) < 0.01),
          has_posted_entries: res.data?.has_posted_entries
        }
      };
    }
    const res = await fetchApi<{ success: boolean; data: any }>(`/reports/financial-statements${q}`);
    const pos = res.data?.statement_of_financial_position;
    const ops = res.data?.statement_of_operations;

    if (type === 'balance_sheet') {
      const rawAssets = pos?.assets || pos?.categories?.filter((c: any) => /asset/i.test(String(c.category || ''))).flatMap((c: any) => c.accounts || []) || res.data?.assets || [];
      const rawLiab = pos?.liabilities || pos?.categories?.filter((c: any) => /liabil/i.test(String(c.category || ''))).flatMap((c: any) => c.accounts || []) || res.data?.liabilities || [];
      const rawEq = pos?.equity || pos?.categories?.filter((c: any) => /equit|surplus|capital|reserve/i.test(String(c.category || ''))).flatMap((c: any) => c.accounts || []) || res.data?.equity || [];
      const assets = rawAssets.map(normalizeAcc);
      const liab = rawLiab.map(normalizeAcc);
      const eq = rawEq.map(normalizeAcc);
      const totalAssets = Number(pos?.total_assets ?? res.data?.total_assets ?? 0);
      const totalLiab = Number(pos?.total_liabilities ?? res.data?.total_liabilities ?? 0);
      const totalEq = Number(pos?.total_equity ?? res.data?.total_equity ?? 0);
      const totalLiabEq = Number(pos?.total_liabilities_and_equity ?? (totalLiab + totalEq));
      return {
        success: true,
        data: {
          period: res.data?.period || null,
          filters: res.data?.filters || null,
          categories: pos?.categories || [],
          assets,
          total_assets: totalAssets,
          total_current_assets: Number(pos?.total_current_assets ?? 0),
          total_loans_receivables: Number(pos?.total_loans_receivables ?? 0),
          total_ppe: Number(pos?.total_ppe ?? 0),
          liabilities: liab,
          total_liabilities: totalLiab,
          total_deposit_liabilities: Number(pos?.total_deposit_liabilities ?? 0),
          total_current_liabilities: Number(pos?.total_current_liabilities ?? 0),
          equity: eq,
          total_share_capital: Number(pos?.total_share_capital ?? 0),
          total_reserves: Number(pos?.total_reserves ?? 0),
          net_surplus: Number(pos?.net_surplus ?? ops?.net_surplus ?? 0),
          total_equity: totalEq,
          total_liabilities_and_equity: totalLiabEq,
          is_balanced: pos?.is_balanced ?? (Math.abs(totalAssets - totalLiabEq) < 0.01)
        }
      };
    }
    if (type === 'income_statement') {
      const rawRev = ops?.revenue || ops?.revenues || ops?.categories?.filter((c: any) => /revenue|income/i.test(String(c.category || ''))).flatMap((c: any) => c.accounts || []) || res.data?.revenues || [];
      const rawExp = ops?.expenses || ops?.categories?.filter((c: any) => /expense|cost/i.test(String(c.category || ''))).flatMap((c: any) => c.accounts || []) || res.data?.expenses || [];
      const rev = rawRev.map(normalizeAcc);
      const exp = rawExp.map(normalizeAcc);
      const totalRev = Number(ops?.total_revenue ?? ops?.total_income ?? res.data?.total_revenue ?? 0);
      const totalExp = Number(ops?.total_expenses ?? ops?.total_expense ?? res.data?.total_expenses ?? 0);
      const surplus = Number(ops?.net_surplus ?? res.data?.net_surplus ?? Number((totalRev - totalExp).toFixed(2)));
      return {
        success: true,
        data: {
          period: res.data?.period || null,
          filters: res.data?.filters || null,
          categories: ops?.categories || [],
          revenues: rev,
          total_revenue: totalRev,
          total_income: totalRev,
          expenses: exp,
          total_expense: totalExp,
          total_expenses: totalExp,
          net_surplus: surplus
        }
      };
    }
    if (type === 'cda_statutory') {
      const net = Number(ops?.net_surplus ?? res.data?.net_surplus ?? 0);
      return {
        success: true,
        data: {
          period: res.data?.period || null,
          filters: res.data?.filters || null,
          net_surplus: net,
          reserve_fund: Number((net * 0.10).toFixed(2)),
          education_training_fund: Number((net * 0.05).toFixed(2)),
          community_dev_fund: Number((net * 0.03).toFixed(2)),
          optional_fund: Number((net * 0.07).toFixed(2)),
          interest_on_share_capital: Number((net * 0.75).toFixed(2))
        }
      };
    }
    return { success: true, data: null };
  },

  // Dashboard Stats
  getDashboardStats: (branch_id?: string) =>
    fetchApi<{ success: boolean; data: any }>(`/dashboard/stats${branch_id ? `?branch_id=${branch_id}` : ''}`),
  getCooperativeData: (coopId?: string) =>
    fetchApi<{ success: boolean; data: any }>(`/coop/${coopId}`),
  updateCooperative: (coopId: string, data: {
    name: string;
    cda_registration_no: string;
    tax_identification_no: string;
    address: string;
    contact_phone: string;
    contact_email: string;
    fiscal_year_start: string;
    base_currency: string;
  }) =>
    fetchApi<{ success: boolean; data: any; message?: string }>(`/config/coop/update/${encodeURIComponent(coopId)}`, {
      method: 'PUT',
      body: JSON.stringify(data)
    }),
  // Config Entity Direct Getters
  getCoopProfile: async () => {
    const res = await fetchApi<{ success: boolean; data: any }>('/config/all');
    return { success: true, data: res.data?.cooperative || res.data?.cooperatives?.[0] };
  },
  getCooperatives: async () => {
    const res = await fetchApi<{ success: boolean; data: any }>('/public/cooperatives');
    return { success: true, data: res.data };
  },
  getBranches: async () => {
    const res = await fetchApi<{ success: boolean; data: any }>('/config/all');
    return { success: true, data: res.data?.branches || [] };
  },
  getUsers: async () => {
    const res = await fetchApi<{ success: boolean; data: any }>('/config/all');
    return { success: true, data: res.data?.users || [] };
  },
  getFeatureToggles: async () => {
    const res = await fetchApi<{ success: boolean; data: any }>('/config/all');
    const toggles = res.data?.feature_toggles;
    return {
      success: true,
      data: Array.isArray(toggles)
        ? toggles.map(toggle => ({
            ...toggle,
            key: toggle.key || toggle.feature_key,
            enabled:
              toggle.enabled === true ||
              toggle.enabled === 1 ||
              toggle.enabled === '1' ||
              toggle.enabled === 'true'
          }))
        : []
    };
  },
  getAccounts: async () => {
    const res = await fetchApi<{ success: boolean; data: any }>('/config/all');
    return { success: true, data: res.data?.chart_of_accounts || [] };
  },
  getLoanProducts: async () => {
    return fetchApi<{ success: boolean; data: any[] }>('/config/loan-products');
  },
  getCashAccounts: async (branchId?: string) => {
    const url = branchId && branchId !== 'all' ? `/cash-accounts?branch_id=${branchId}` : '/cash-accounts';
    return fetchApi<{ success: boolean; data: any; stats?: any }>(url);
  },
  getMemberTypes: async () => {
    const res = await fetchApi<{ success: boolean; data: any }>('/config/all');
    return { success: true, data: res.data?.member_types || [] };
  },
createMemberTypeService: async (payload: any) => {
 return await fetchApi<{success: boolean;data: any;message?: string;}>('/member-types', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
},
updateMemberTypeService: async (payload: any) =>{
return await fetchApi<{success: boolean;data: any;message?: string;}>(`/member-types/${payload.id}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
},
deleteMemberType : async (id) =>{
  return await fetchApi<{success: boolean;data: any;message?: string;}>(`/member-types/${id}`, {
    method: 'DELETE'
  });
},
  getCustomFields: async (entity?: string) => {
    if (entity) {
      const res = await fetchApi<{ success: boolean; data: any[] }>(
        `/config/custom-fields?entity=${encodeURIComponent(entity)}`
      );
      return { success: true, data: safeArray(res) };
    }
    const res = await fetchApi<{ success: boolean; data: any }>('/config/all');
    return { success: true, data: res.data?.custom_fields || [] };
  },

  // Authentication & Users
  login: (credentials: { username?: string; email?: string; password: string }) =>
    fetchApi<{ success: boolean; message?: string; data: { user: any; token: string } }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(credentials)
    }),
  register: (userData: { username: string; email: string; full_name: string; password: string; role_id?: string; branch_id?: string; coop_id?: string }) =>
    fetchApi<{ success: boolean; message?: string; data: any }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(userData)
    }),
  getUsersList: (params?: { branch_id?: string; role_id?: string; status?: string; search?: string }) => {
    const query = new URLSearchParams();
    if (params?.branch_id && params.branch_id !== 'all') query.set('branch_id', params.branch_id);
    if (params?.role_id && params.role_id !== 'all') query.set('role_id', params.role_id);
    if (params?.status && params.status !== 'all') query.set('status', params.status);
    if (params?.search) query.set('search', params.search);
    const qs = query.toString();
    return fetchApi<{ success: boolean; data: any[] }>(qs ? `/users?${qs}` : '/users');
  },
  createUser: (userData: { username: string; email: string; full_name: string; password?: string; role_id?: string; branch_id?: string; phone?: string; active?: boolean }) =>
    fetchApi<{ success: boolean; message: string; data: any }>('/users', {
      method: 'POST',
      body: JSON.stringify(userData)
    }),
  updateUser: (userId: string, data: Partial<User> & { password?: string; role_id?: string; active?: boolean }) =>
    fetchApi<{ success: boolean; message: string; data: User }>(`/users/${encodeURIComponent(userId)}`, {
      method: 'PUT',
      body: JSON.stringify(data)
    }),
  toggleUserStatus: (userId: string, active: boolean) =>
    fetchApi<{ success: boolean; message: string; data: { id: string; username: string; active: boolean } }>(`/users/${encodeURIComponent(userId)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ active })
    }),
  getUserRoles: () => fetchApi<{ success: boolean; data: any[] }>('/user-roles'),
  updateUserRole: (roleId: string, roleData: { name?: string; description?: string; permissions?: string[] }) =>
    fetchApi<{ success: boolean; message: string; data: any }>(`/user-roles/${encodeURIComponent(roleId)}`, {
      method: 'PUT',
      body: JSON.stringify(roleData)
    }),
  saveCoopProfile: (data: any) =>
    fetchApi<{ success: boolean; data: any }>('/config/cooperative', {
      method: 'PUT',
      body: JSON.stringify(data)
    }),

  // User Profile Management (Retrieves & updates user data with assigned branch and cooperative)
  getUserProfile: (userId?: string) => {
    const endpoint = userId ? `/users/${encodeURIComponent(userId)}` : '/users/profile';
    return fetchApi<{ success: boolean; data: User; message?: string }>(endpoint);
  },
  updateUserPassword: (userId: string, newPassword: string) =>{
    return fetchApi<{ success: boolean; message: string; data: User }>(`/auth/change-password`, {
      method: 'PUT',
      body: JSON.stringify({ user_id: userId, password: newPassword })
    });
  },
  updateUserProfile: (userIdOrData: string | (Partial<User> & { password?: string; id?: string }), data?: Partial<User> & { password?: string }) => {
    let endpoint = '/users/profile';
    let payload: any;
    if (typeof userIdOrData === 'string') {
      endpoint = `/users/${encodeURIComponent(userIdOrData)}`;
      payload = data || {};
    } else {
      payload = userIdOrData;
      if (payload.id) {
        endpoint = `/users/${encodeURIComponent(payload.id)}`;
      }
    }
    return fetchApi<{ success: boolean; message: string; data: User }>(endpoint, {
      method: 'PUT',
      body: JSON.stringify(payload)
    });
  },

  // User Document Management (Stores to user_documents table with foreign key to users)
  getUserDocuments: (params?: { user_id?: string; category?: string; field_type?: string; search?: string } | string) => {
    let userId: string | undefined;
    const q = new URLSearchParams();
    if (typeof params === 'string') {
      userId = params;
    } else if (params && typeof params === 'object') {
      userId = params.user_id;
      if (params.category) q.set('category', params.category);
      if (params.field_type) q.set('field_type', params.field_type);
      if (params.search) q.set('search', params.search);
    }
    const qs = q.toString() ? `?${q.toString()}` : '';
    const endpoint = userId ? `/users/${encodeURIComponent(userId)}/documents` : `/user-documents${qs}`;
    return fetchApi<{ success: boolean; data: any[] | Record<string, any>; documents?: any[]; user?: any; count?: number }>(endpoint);
  },
  getUserDocumentsByUserId: (userId: string) =>
    fetchApi<{ success: boolean; data: any[] | Record<string, any>; documents?: any[]; user?: any; count?: number }>(`/users/${encodeURIComponent(userId)}/documents`),
  uploadUserDocument: (userId: string, docPayload: any) =>
    fetchApi<{ success: boolean; message: string; data: any; user?: any }>(`/users/${encodeURIComponent(userId)}/documents`, {
      method: 'POST',
      body: JSON.stringify({ ...docPayload, user_id: userId })
    }),
  updateUserDocument: (docId: string, updateData: any) =>
    fetchApi<{ success: boolean; message: string; data: any }>(`/user-documents/${docId}`, {
      method: 'PUT',
      body: JSON.stringify(updateData)
    }),
  deleteUserDocument: (docId: string) =>
    fetchApi<{ success: boolean; message: string }>(`/user-documents/${docId}`, {
      method: 'DELETE'
    }),

  // Board Resolutions Management (Backed by user_documents table)
  getBoardResolutions: (params?: { category?: string; sub_category?: string; status?: string; search?: string; year?: string; field_type?: string }) => {
    const q = new URLSearchParams();
    if (params?.category) q.set('category', params.category);
    if (params?.sub_category) q.set('sub_category', params.sub_category);
    if (params?.status) q.set('status', params.status);
    if (params?.search) q.set('search', params.search);
    if (params?.year) q.set('year', params.year);
    if (params?.field_type) q.set('field_type', params.field_type);
    const qs = q.toString() ? `?${q.toString()}` : '';
    return fetchApi<{ success: boolean; count: number; data: any[]; categories: string[] }>(`/board-resolutions${qs}`);
  },
  uploadBoardResolution: (payload: any) =>
    fetchApi<{ success: boolean; data: any; message: string }>('/board-resolutions', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  updateBoardResolution: (id: string, payload: any) =>
    fetchApi<{ success: boolean; data: any; message: string }>(`/board-resolutions/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload)
    }),
  deleteBoardResolution: (id: string) =>
    fetchApi<{ success: boolean; message: string }>(`/board-resolutions/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    }),
  getUserCustomFields: () =>
    fetchApi<{ success: boolean; data: any[] }>('/config/custom-fields?entity=User'),
  createUserCustomField: (fieldData: any) =>
    fetchApi<{ success: boolean; message?: string; data: any }>('/config/custom-fields', {
      method: 'POST',
      body: JSON.stringify({ ...fieldData, entity: 'User' })
    }),

  // Member Portal Authentication & Endpoints
  memberLogin: (credentials: { identifier: string; password?: string }) =>
    fetchApi<{ success: boolean; message?: string; data: { member: any; token: string } }>('/auth/member-login', {
      method: 'POST',
      body: JSON.stringify(credentials)
    }),
  memberRegister: (memberData: any) =>
    fetchApi<{ success: boolean; message?: string; data: { member: any; token: string } }>('/auth/member-register', {
      method: 'POST',
      body: JSON.stringify(memberData)
    }),
  getMemberPortalDashboard: (memberId: string) =>
    fetchApi<{ success: boolean; message?: string; data: any }>(`/member-portal/${encodeURIComponent(memberId)}/dashboard`),
  memberApplyLoan: (memberId: string, payload: { loan_product_id: string; principal_amount: number; term_months: number; notes?: string; processing_fee?: number; service_fee?: number; other_fee?: number }) =>
    fetchApi<{ success: boolean; message?: string; data: any }>(`/member-portal/${encodeURIComponent(memberId)}/apply-loan`, {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  memberDepositSavings: (memberId: string, payload: { savings_account_id?: string; amount: number; notes?: string }) =>
    fetchApi<{ success: boolean; message?: string; data: any }>(`/member-portal/${encodeURIComponent(memberId)}/deposit`, {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  memberPayShareCapital: (memberId: string, payload: { amount: number; notes?: string }) =>
    fetchApi<{ success: boolean; message?: string; data: any }>(`/member-portal/${encodeURIComponent(memberId)}/pay-share-capital`, {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  memberMakeLoanPayment: (memberId: string, payload: { loan_id: string; amount: number; notes?: string }) =>
    fetchApi<{ success: boolean; message?: string; data: any }>(`/member-portal/${encodeURIComponent(memberId)}/loan-payment`, {
      method: 'POST',
      body: JSON.stringify(payload)
    }),

  // Verification & Reset
  resetSeed: () => fetchApi<{ success: boolean; message: string }>('/system/reset-seed', { method: 'POST' }),
  resetToSeed: () => fetchApi<{ success: boolean; message: string }>('/system/reset-seed', { method: 'POST' }),
  purgeOperationalData: (performed_by?: string) =>
    fetchApi<{ success: boolean; message: string }>('/system/purge-operational-data', {
      method: 'POST',
      body: JSON.stringify({ performed_by })
    }),
  resetToScratch: (performed_by?: string) =>
    fetchApi<{ success: boolean; message: string }>('/system/setup/reset-scratch', {
      method: 'POST',
      body: JSON.stringify({ performed_by })
    }),
  getSetupStatus: () =>
    fetchApi<{
      success: boolean;
      data: {
        is_fully_configured: boolean;
        completion_percentage: number;
        completed_count: number;
        total_count: number;
        requirements: Array<{
          id: string;
          step: number;
          name: string;
          status: 'completed' | 'pending';
          summary: string;
          details: string;
        }>;
        stats: {
          cooperative_name: string;
          branches_count: number;
          accounts_count: number;
          members_count: number;
          loans_count: number;
          vault_cash_total: number;
          is_gl_balanced: boolean;
          gl_discrepancy: number;
        };
      };
    }>('/system/setup/status'),
  completeAllSetup: (performed_by?: string) =>
    fetchApi<{
      success: boolean;
      message: string;
      data?: any;
    }>('/system/setup/complete-all', {
      method: 'POST',
      body: JSON.stringify({ performed_by })
    }),
  runSetupStep: (step: number, performed_by?: string) =>
    fetchApi<{ success: boolean; message: string }>('/system/setup/step', {
      method: 'POST',
      body: JSON.stringify({ step, performed_by })
    }),
  seedSampleMembers: () => fetchApi<{ success: boolean; message: string; data?: any }>('/system/seed-sample-data', { method: 'POST' }),

  // System Notifications (Loan Applications & Interest Received)
  getNotifications: async (params?: { category?: string; unread_only?: boolean; member_id?: string; limit?: number }) => {
    const queryParts: string[] = [];
    if (params?.category) queryParts.push(`category=${encodeURIComponent(params.category)}`);
    if (params?.unread_only) queryParts.push('unread_only=true');
    if (params?.member_id) queryParts.push(`member_id=${encodeURIComponent(params.member_id)}`);
    if (params?.limit) queryParts.push(`limit=${params.limit}`);
    const qs = queryParts.length > 0 ? `?${queryParts.join('&')}` : '';

    const res = await fetchApi<{
      success: boolean;
      total: number;
      unread_count: number;
      loan_applications_count: number;
      interest_notifications_count: number;
      data: any[];
    }>(`/notifications${qs}`);
    return {
      ...res,
      data: safeArray(res)
    };
  },
  getNotificationsSummary: () =>
    fetchApi<{ success: boolean; summary: any }>('/notifications/summary'),
  markNotificationRead: (id?: string, all?: boolean, ids?: string[]) =>
    fetchApi<{ success: boolean; message: string }>('/notifications/mark-read', {
      method: 'POST',
      body: JSON.stringify({ id, all, ids })
    }),
  markNotificationUnread: (id?: string, ids?: string[]) =>
    fetchApi<{ success: boolean; message: string }>('/notifications/mark-unread', {
      method: 'POST',
      body: JSON.stringify({ id, ids })
    }),
  dismissNotification: (id: string) =>
    fetchApi<{ success: boolean; message: string }>(`/notifications/${id}`, {
      method: 'DELETE'
    }),
  clearAllNotifications: () =>
    fetchApi<{ success: boolean; message: string }>('/notifications/clear-all', {
      method: 'POST'
    }),
  createNotification: (data: { title: string; message: string; category?: string; type?: string; member_id?: string; member_name?: string; amount?: number }) =>
    fetchApi<{ success: boolean; data: any }>('/notifications/create', {
      method: 'POST',
      body: JSON.stringify(data)
    }),
  postSavingsInterestBatch: (params?: { period_months?: number; performed_by?: string }) =>
    fetchApi<{ success: boolean; total_credited: number; accounts_credited: number; message: string; transactions?: any[] }>('/savings/post-interest-batch', {
      method: 'POST',
      body: JSON.stringify(params || {})
    }),

  // Reports Module & Ledger Workbench
  getReportTemplates: () =>
    fetchApi<{ success: boolean; data: ReportTemplate[] }>('/report-templates'),
  getReportTemplate: (id: string) =>
    fetchApi<{ success: boolean; data: ReportTemplate }>(`/report-templates/${encodeURIComponent(id)}`),
  createReportTemplate: (template: ReportTemplatePayload) =>
    fetchApi<{ success: boolean; data: ReportTemplate; message: string }>('/report-templates', {
      method: 'POST',
      body: JSON.stringify(template)
    }),
  updateReportTemplate: (id: string, template: ReportTemplatePayload) =>
    fetchApi<{ success: boolean; data: ReportTemplate; message: string }>(
      `/report-templates/${encodeURIComponent(id)}`,
      {
        method: 'PUT',
        body: JSON.stringify(template)
      }
    ),
  deleteReportTemplate: (id: string) =>
    fetchApi<{ success: boolean; data: { id: string }; message: string }>(
      `/report-templates/${encodeURIComponent(id)}`,
      { method: 'DELETE' }
    ),
  getAccountingPeriods: async () => {
    const res = await fetchApi<{ success: boolean; data: any[] }>('/accounting-periods');
    return { success: true, data: safeArray(res) };
  },
  getReportJournalEntries: async (params?: {
    period_id?: string;
    fiscal_year?: string;
    branch_id?: string;
    member_id?: string;
    start_date?: string;
    end_date?: string;
    gl_account_ids?: string[];
  }) => {
    const queryParts: string[] = [];
    if (params?.period_id) queryParts.push(`period_id=${encodeURIComponent(params.period_id)}`);
    if (params?.fiscal_year && params.fiscal_year !== 'all') queryParts.push(`fiscal_year=${encodeURIComponent(params.fiscal_year)}`);
    if (params?.branch_id && params.branch_id !== 'all') queryParts.push(`branch_id=${encodeURIComponent(params.branch_id)}`);
    if (params?.member_id && params.member_id !== 'all') queryParts.push(`member_id=${encodeURIComponent(params.member_id)}`);
    if (params?.start_date) queryParts.push(`start_date=${encodeURIComponent(params.start_date)}`);
    if (params?.end_date) queryParts.push(`end_date=${encodeURIComponent(params.end_date)}`);
    if (params?.gl_account_ids && params.gl_account_ids.length > 0) {
      queryParts.push(`gl_account_ids=${encodeURIComponent(params.gl_account_ids.join(','))}`);
    }
    const qs = queryParts.length > 0 ? `?${queryParts.join('&')}` : '';
    return fetchApi<{
      success: boolean;
      data: {
        period: any;
        count: number;
        total_debit: number;
        total_credit: number;
        net_balance: number;
        lines: any[];
      };
    }>(`/reports/journal-entries${qs}`);
  },
  getReportMemberTransactions: async (params?: {
    period_id?: string;
    fiscal_year?: string;
    branch_id?: string;
    member_id?: string;
    start_date?: string;
    end_date?: string;
    gl_account_ids?: string[];
  }) => {
    const queryParts: string[] = [];
    if (params?.period_id) queryParts.push(`period_id=${encodeURIComponent(params.period_id)}`);
    if (params?.fiscal_year && params.fiscal_year !== 'all') queryParts.push(`fiscal_year=${encodeURIComponent(params.fiscal_year)}`);
    if (params?.branch_id && params.branch_id !== 'all') queryParts.push(`branch_id=${encodeURIComponent(params.branch_id)}`);
    if (params?.member_id && params.member_id !== 'all') queryParts.push(`member_id=${encodeURIComponent(params.member_id)}`);
    if (params?.start_date) queryParts.push(`start_date=${encodeURIComponent(params.start_date)}`);
    if (params?.end_date) queryParts.push(`end_date=${encodeURIComponent(params.end_date)}`);
    if (params?.gl_account_ids && params.gl_account_ids.length > 0) {
      queryParts.push(`gl_account_ids=${encodeURIComponent(params.gl_account_ids.join(','))}`);
    }
    const qs = queryParts.length > 0 ? `?${queryParts.join('&')}` : '';
    return fetchApi<{
      success: boolean;
      data: {
        period: any;
        count: number;
        total_debit: number;
        total_credit: number;
        transactions: any[];
      };
    }>(`/reports/member-transactions${qs}`);
  },
  getSubsidiaryLedgerReport: async (params?: {
    period_id?: string;
    fiscal_year?: string;
    branch_id?: string;
    member_id?: string;
    ledger_type?: string;
    gl_account_code?: string;
    gl_account_id?: string;
    start_date?: string;
    end_date?: string;
    status?: string;
    loan_id?: string;
    date_scope?: 'all' | 'period' | string;
  }) => {
    const queryParts: string[] = [];
    if (params?.period_id) queryParts.push(`period_id=${encodeURIComponent(params.period_id)}`);
    if (params?.fiscal_year && params.fiscal_year !== 'all') queryParts.push(`fiscal_year=${encodeURIComponent(params.fiscal_year)}`);
    if (params?.branch_id && params.branch_id !== 'all') queryParts.push(`branch_id=${encodeURIComponent(params.branch_id)}`);
    if (params?.member_id && params.member_id !== 'all') queryParts.push(`member_id=${encodeURIComponent(params.member_id)}`);
    if (params?.ledger_type && params.ledger_type !== 'all') queryParts.push(`ledger_type=${encodeURIComponent(params.ledger_type)}`);
    if (params?.gl_account_code && params.gl_account_code !== 'all') queryParts.push(`gl_account_code=${encodeURIComponent(params.gl_account_code)}`);
    if (params?.gl_account_id && params.gl_account_id !== 'all') queryParts.push(`gl_account_id=${encodeURIComponent(params.gl_account_id)}`);
    if (params?.start_date) queryParts.push(`start_date=${encodeURIComponent(params.start_date)}`);
    if (params?.end_date) queryParts.push(`end_date=${encodeURIComponent(params.end_date)}`);
    if (params?.status && params.status !== 'all') queryParts.push(`status=${encodeURIComponent(params.status)}`);
    if (params?.loan_id && params.loan_id !== 'all') queryParts.push(`loan_id=${encodeURIComponent(params.loan_id)}`);
    if (params?.date_scope) queryParts.push(`date_scope=${encodeURIComponent(params.date_scope)}`);
    const qs = queryParts.length > 0 ? `?${queryParts.join('&')}` : '';
    return fetchApi<{
      success: boolean;
      data: {
        period: any;
        filters: any;
        summary: {
          total_loans_disbursed: number;
          total_principal_collected: number;
          total_interest_collected: number;
          total_penalty_collected: number;
          total_outstanding_loans: number;
          total_savings_balance: number;
          total_savings_deposits: number;
          total_savings_withdrawals: number;
          total_share_capital_balance: number;
          total_shares_count: number;
          total_subsidiary_postings?: number;
          accounts_count: number;
          entries_count: number;
        };
        accounts: any[];
        all_entries: any[];
      };
    }>(`/reports/subsidiary-ledger${qs}`);
  }
};
