import React, { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { Check, Layers, LoaderCircle, Plus, RefreshCw, X } from 'lucide-react';
import { ConfirmationModal } from '../Notice';
import { ExcelColumn, ExcelGridTable } from '../common/ExcelGridTable';
import { api } from '../../services/api';
import { Account, ReportTemplate } from '../../types';

interface ReportTemplatesSubpageProps {
  accounts: Account[];
  branchId?: string;
}

interface AccountReportRow {
  accountId?: string;
  accountCode: string;
  accountName: string;
  totalBalance: number | null;
  periodBalances: Record<string, number | null>;
}

interface TemplateReportRow extends AccountReportRow, Record<string, any> {
  id: string;
  templateName: string;
  isTotal?: boolean;
  isTemplateEnd?: boolean;
}

interface TrialBalanceAccount {
  id?: string;
  code?: string;
  account_code?: string;
  name?: string;
  balance?: number;
  gross_debit?: number;
  gross_credit?: number;
}

interface TemplateReportData {
  rows: TemplateReportRow[];
  summaryRows: TemplateReportRow[];
  periodYears: string[];
}

const getAccountReference = (value: unknown, accounts: Account[]): string | null => {
  let reference: string | null = null;
  if (typeof value === 'string') {
    reference = value;
  } else if (value && typeof value === 'object' && !Array.isArray(value)) {
    const record = value as Record<string, unknown>;
    const candidate =
      record.account_id ??
      record.accountId ??
      record.gl_account_id ??
      record.id ??
      record.account_code ??
      record.code;
    if (typeof candidate === 'string') reference = candidate;
  }

  if (!reference) return null;
  const account = accounts.find(item =>
    item.id === reference ||
    String(item.code ?? item.account_code ?? '') === reference
  );
  return account?.id || reference;
};

const getTemplateAccountIds = (template: ReportTemplate, accounts: Account[]): string[] =>
  Array.isArray(template.coa_accounts)
    ? Array.from(new Set(template.coa_accounts
        .map(value => getAccountReference(value, accounts))
        .filter((id): id is string => Boolean(id))))
    : [];

const getAmount = (value: unknown): number => {
  const amount = Number(value);
  return Number.isFinite(amount) ? amount : 0;
};

const sumMoney = (values: number[]): number =>
  Math.round(values.reduce((total, value) => total + getAmount(value), 0) * 100) / 100;

const getAccountBalance = (
  trialBalanceAccounts: TrialBalanceAccount[],
  accountId: string,
  account: Account | undefined
): TrialBalanceAccount | undefined => trialBalanceAccounts.find(item =>
  String(item.id ?? '') === accountId ||
  String(item.account_code ?? item.code ?? '') === String(account?.code ?? account?.account_code ?? accountId)
);

const loadTemplateReportData = async (
  templates: ReportTemplate[],
  accounts: Account[],
  branchId?: string
): Promise<TemplateReportData> => {
  const accountIdsByTemplate = new Map(templates.map(template => [
    template.id,
    getTemplateAccountIds(template, accounts)
  ]));
  const allAccountIds = Array.from(new Set(Array.from(accountIdsByTemplate.values()).flat()));
  if (allAccountIds.length === 0) {
    return { rows: [], summaryRows: [], periodYears: [] };
  }

  const [periodResponse, totalResponse] = await Promise.all([
    api.getAccountingPeriods(),
    api.getFinancialReport('trial_balance', branchId)
  ]);
  if (!Array.isArray(periodResponse.data)) {
    throw new Error('The accounting-period service returned an invalid list.');
  }

  const years = Array.from(new Set(periodResponse.data
    .map((period: any) => String(period.fiscal_year ?? period.start_date?.slice(0, 4) ?? '').trim())
    .filter(Boolean)))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

  const yearResponses = await Promise.all(years.map(fiscalYear =>
    api.getFinancialReport('trial_balance', branchId, { fiscal_year: fiscalYear })
  ));
  const getResponseAccounts = (response: any): TrialBalanceAccount[] => {
    if (!Array.isArray(response.data?.accounts)) {
      throw new Error('The trial-balance service returned an invalid account list.');
    }
    return response.data.accounts;
  };
  const totalAccounts = getResponseAccounts(totalResponse);
  const reportsByYear = new Map<string, TrialBalanceAccount[]>();
  years.forEach((year, index) => {
    reportsByYear.set(year, getResponseAccounts(yearResponses[index]));
  });

  const yearsWithActivity = years.filter(year => {
    const yearAccounts = reportsByYear.get(year) || [];
    return allAccountIds.some(accountId => {
      const account = accounts.find(item => item.id === accountId);
      const reportAccount = getAccountBalance(yearAccounts, accountId, account);
      return Boolean(reportAccount) &&
        (Math.abs(getAmount(reportAccount?.gross_debit)) > 0.000001 ||
          Math.abs(getAmount(reportAccount?.gross_credit)) > 0.000001);
    });
  });

  const accountRowsById = new Map<string, AccountReportRow>();
  allAccountIds.forEach(accountId => {
    const account = accounts.find(item => item.id === accountId);
    const totalAccount = getAccountBalance(totalAccounts, accountId, account);
    const periodBalances: Record<string, number> = {};

    yearsWithActivity.forEach(year => {
      const yearAccount = getAccountBalance(reportsByYear.get(year) || [], accountId, account);
      periodBalances[year] = getAmount(yearAccount?.balance);
    });

    accountRowsById.set(accountId, {
      accountId,
      accountCode: String(account?.code ?? account?.account_code ?? totalAccount?.account_code ?? totalAccount?.code ?? ''),
      accountName: String(account?.name ?? totalAccount?.name ?? `Unknown GL account (${accountId})`),
      totalBalance: getAmount(totalAccount?.balance),
      periodBalances
    });
  });

  const rows: TemplateReportRow[] = [];
  const templateTotals: TemplateReportRow[] = [];
  templates.forEach(template => {
    const accountIds = accountIdsByTemplate.get(template.id) || [];
    const templateName = template.field_label || 'Untitled report template';
    const templateRows = accountIds.map(accountId => {
      const accountRow = accountRowsById.get(accountId);
      if (!accountRow) {
        throw new Error(`Could not load GL account ${accountId} for "${templateName}".`);
      }
      return {
        id: `${template.id}-${accountId}`,
        templateName,
        ...accountRow
      };
    });

    rows.push(...templateRows);
    if (templates.length > 1) {
      rows.push({
        id: `section-end-${template.id}`,
        templateName,
        accountCode: '',
        accountName: templateName,
        totalBalance: null,
        periodBalances: Object.fromEntries(yearsWithActivity.map(year => [year, null])),
        isTemplateEnd: true
      });
    }

    const periodBalances = Object.fromEntries(yearsWithActivity.map(year => [
      year,
      sumMoney(templateRows.map(row => getAmount(row.periodBalances[year])))
    ]));
    const templateTotal: TemplateReportRow = {
      id: `summary-${template.id}`,
      templateName,
      accountCode: '',
      accountName: 'Template total',
      totalBalance: sumMoney(templateRows.map(row => getAmount(row.totalBalance))),
      periodBalances,
      isTotal: true
    };
    if (templates.length > 1) {
      rows.push(templateTotal);
    }
    templateTotals.push(templateTotal);
  });

  if (templates.length > 1) {
    return {
      rows,
      summaryRows: [],
      periodYears: yearsWithActivity
    };
  }

  return { rows, summaryRows: templateTotals, periodYears: yearsWithActivity };
};

const ReportTemplateReportView: React.FC<{
  templates: ReportTemplate[];
  accounts: Account[];
  branchId?: string;
  onClose: () => void;
}> = ({ templates, accounts, branchId, onClose }) => {
  const [reportData, setReportData] = useState<TemplateReportData>({
    rows: [],
    summaryRows: [],
    periodYears: []
  });
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const isMergedView = templates.length > 1;
  const templateName = isMergedView
    ? `${templates.length} merged report templates`
    : templates[0]?.field_label || 'Untitled report template';
  const templateAccountCount = useMemo(
    () => templates.reduce((count, template) => count + getTemplateAccountIds(template, accounts).length, 0),
    [accounts, templates]
  );

  useEffect(() => {
    let active = true;

    const loadReport = async () => {
      setIsLoading(true);
      setErrorMessage('');
      try {
        const data = await loadTemplateReportData(templates, accounts, branchId);
        if (active) setReportData(data);
      } catch (error) {
        if (active) {
          setErrorMessage(error instanceof Error ? error.message : String(error));
        }
      } finally {
        if (active) setIsLoading(false);
      }
    };

    void loadReport();
    return () => {
      active = false;
    };
  }, [accounts, branchId, templates]);

  const columns = useMemo<ExcelColumn<TemplateReportRow>[]>(() => {
    const amountColumn = (
      key: string,
      header: string,
      accessor: (row: TemplateReportRow) => number | null
    ): ExcelColumn<TemplateReportRow> => ({
      key,
      header,
      accessor,
      type: 'currency',
      align: 'right',
      minWidth: '170px',
      render: (value, row) => (
        row.isTemplateEnd ? (
          <span className="text-slate-600">—</span>
        ) : (
          <span className={`font-mono ${row.isTotal ? 'font-bold text-emerald-300' : 'font-medium text-emerald-400'}`}>
            {new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(getAmount(value))}
          </span>
        )
      )
    });

    const reportColumns: ExcelColumn<TemplateReportRow>[] = [];
    if (isMergedView) {
      reportColumns.push({
        key: 'templateName',
        header: 'Report template',
        accessor: row => row.templateName,
        render: (_value, row) => (
          <span className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] ${
            row.isTemplateEnd
              ? 'border-emerald-500/40 bg-emerald-500/15 font-bold text-emerald-200'
              : row.isTotal
              ? 'border-slate-600 bg-slate-800 font-bold text-white'
              : 'border-slate-700 bg-slate-900 text-slate-300'
          }`}>
            {row.isTemplateEnd ? `End · ${row.templateName}` : row.templateName}
          </span>
        ),
        minWidth: '220px',
        sortable: false
      });
    }

    reportColumns.push(
      {
        key: 'account',
        header: 'GL account',
        accessor: row => row.accountName,
        render: (_value, row) => row.isTemplateEnd ? (
          <span className="font-semibold text-emerald-200">
            Report section complete: {row.templateName}
          </span>
        ) : row.isTotal ? (
            <span className="font-bold uppercase tracking-wide text-white">
            {row.accountName}
          </span>
        ) : (
          <div className="min-w-40">
            <div className="font-semibold text-slate-100">{row.accountName}</div>
            <div className="font-mono text-[11px] text-slate-400">{row.accountCode || row.id}</div>
          </div>
        ),
        minWidth: '220px',
        sortable: false,
        
      },
      amountColumn('totalBalance', 'Total balance', row => row.totalBalance),
      ...reportData.periodYears.map(year =>
        amountColumn(`period_${year}`, `FY ${year}`, row => row.periodBalances[year] ?? 0)
      )
    );
    return reportColumns;
  }, [isMergedView, reportData.periodYears]);

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/80 p-3 backdrop-blur-sm sm:p-6">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="report-template-preview-title"
        className="flex max-h-[92vh] w-full max-w-[1500px] flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl"
      >
        <header className="flex items-start justify-between gap-4 border-b border-slate-800 px-5 py-4">
          <div>
            <h2 id="report-template-preview-title" className="text-lg font-bold text-white">
              {templateName}
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              {isMergedView ? 'Combined GL balances' : 'GL balances by fiscal year'} · {templateAccountCount} account{templateAccountCount === 1 ? '' : 's'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-800 hover:text-white"
            aria-label="Close report preview"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <div className="min-h-0 flex-1 overflow-auto p-4">
          {errorMessage ? (
            <div role="alert" className="rounded-lg border border-rose-500/30 bg-rose-950/30 px-4 py-3 text-sm text-rose-300">
              Could not load this report: {errorMessage}
            </div>
          ) : isLoading ? (
            <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-400">
              <LoaderCircle className="h-4 w-4 animate-spin" />
              Loading GL balances and accounting periods...
            </div>
          ) : templateAccountCount === 0 ? (
            <div className="rounded-lg border border-slate-800 bg-slate-950 px-4 py-8 text-center text-sm text-slate-400">
              These templates have no GL accounts. Edit a template to add accounts before viewing its report.
            </div>
          ) : (
            <ExcelGridTable
              title={isMergedView ? 'Merged GL balances' : 'GL balances'}
              subtitle={reportData.periodYears.length
                ? `Includes fiscal years with transactions: ${reportData.periodYears.join(', ')}`
                : 'No transactions were found for these GL accounts in the configured accounting periods.'}
              data={reportData.rows}
              columns={columns}
              getRowId={row => row.id}
              getRowClassName={row => row.isTemplateEnd
                ? 'border-t border-emerald-500/40 bg-emerald-950/30'
                : row.isTotal
                ? 'border-t border-slate-700 bg-slate-950/50'
                : ''}
              footerRows={reportData.summaryRows}
              defaultSortKey="account"
              enablePagination={false}
              readOnly
              emptyMessage="No GL accounts are available for this report."
              exportFileName={isMergedView
                ? `merged_report_templates_${templates.length}`
                : `${(templates[0]?.field_label || 'report_template').replace(/[^a-z0-9]+/gi, '_')}_report`}
            />
          )}
        </div>
      </section>
    </div>
  );
};

export const ReportTemplatesSubpage: React.FC<ReportTemplatesSubpageProps> = ({ accounts, branchId }) => {
  const [templates, setTemplates] = useState<ReportTemplate[]>([]);
  const [selectedTemplateIds, setSelectedTemplateIds] = useState<string[]>([]);
  const [fieldLabel, setFieldLabel] = useState('');
  const [selectedAccountIds, setSelectedAccountIds] = useState<string[]>([]);
  const [searchAccounts, setSearchAccounts] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ReportTemplate | null>(null);
  const [viewingTemplates, setViewingTemplates] = useState<ReportTemplate[] | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  const loadTemplates = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage('');
    try {
      const response = await api.getReportTemplates();
      if (!Array.isArray(response.data)) {
        throw new Error('The report-template service returned an invalid list.');
      }
      setTemplates(response.data);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadTemplates();
  }, [loadTemplates]);

  const activeAccounts = useMemo(
    () => accounts
      .filter(account => account.is_active !== false && account.active !== false)
      .slice()
      .sort((a, b) =>
        String(a.code ?? a.account_code ?? '').localeCompare(String(b.code ?? b.account_code ?? ''))
      ),
    [accounts]
  );

  const filteredAccounts = useMemo(() => {
    const query = searchAccounts.trim().toLowerCase();
    if (!query) return activeAccounts;
    return activeAccounts.filter(account =>
      `${account.code ?? account.account_code ?? ''} ${account.name} ${account.category}`
        .toLowerCase()
        .includes(query)
    );
  }, [activeAccounts, searchAccounts]);

  const unknownAccountIds = selectedAccountIds.filter(
    id => !activeAccounts.some(account => account.id === id)
  );

  const selectedTemplates = useMemo(
    () => templates.filter(template => selectedTemplateIds.includes(template.id)),
    [templates, selectedTemplateIds]
  );
  const allTemplatesSelected = templates.length > 0 && selectedTemplates.length === templates.length;

  const toggleTemplateSelection = (templateId: string) => {
    setSelectedTemplateIds(current => current.includes(templateId)
      ? current.filter(id => id !== templateId)
      : [...current, templateId]);
  };

  const columns = useMemo<ExcelColumn<ReportTemplate>[]>(() => [
    {
      key: 'selected',
      header: 'Select',
      accessor: template => selectedTemplateIds.includes(template.id),
      render: (selected, template) => {
        return(
        <input
          type="checkbox"
          checked={Boolean(selected)}
          onClick={event => event.stopPropagation()}
          onChange={() => toggleTemplateSelection(template.id)}
          aria-label={`Select ${template.field_label || 'untitled template'} for merge`}
          className="accent-emerald-500"
        />

        )
      },
      width: '70px',
      align: 'center',
      sortable: false
    },
    {
      key: 'field_label',
      header: 'Template name',
      accessor: template => template.field_label || 'Untitled template',
      minWidth: '220px',
      sortable: true
    },
    {
      key: 'coa_accounts',
      header: 'GL accounts',
      accessor: template => getTemplateAccountIds(template, accounts).length,
      render: (_value, template) => {
        const ids = getTemplateAccountIds(template, accounts);
        const names = ids.map(id => {
          const account = accounts.find(item => item.id === id);
          return account
            ? `${account.code ?? account.account_code ?? ''} ${account.name}`.trim()
            : `Unknown account (${id})`;
        });
        return names.length
          ? <span title={names.join(', ')}>{names.length} account{names.length === 1 ? '' : 's'} · {names.join(', ')}</span>
          : <span className="text-slate-500 italic">No accounts selected</span>;
      },
      minWidth: '260px',
      sortable: false
    },
    {
      key: 'created_at',
      header: 'Created',
      accessor: template => template.created_at || '',
      minWidth: '160px',
      sortable: true
    }
  ], [accounts, selectedTemplateIds]);

  const resetForm = () => {
    setFieldLabel('');
    setSelectedAccountIds([]);
    setSearchAccounts('');
    setEditingId(null);
  };

  const handleEdit = (template: ReportTemplate) => {
    setFieldLabel(template.field_label || '');
    setSelectedAccountIds(getTemplateAccountIds(template, accounts));
    setEditingId(template.id);
    setSuccessMessage('');
    setErrorMessage('');
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const normalizedLabel = fieldLabel.trim();
    if (!normalizedLabel) {
      setErrorMessage('Enter a template name before saving.');
      return;
    }
    if (normalizedLabel.length > 100) {
      setErrorMessage('Template names must be 100 characters or fewer.');
      return;
    }

    setIsSaving(true);
    setErrorMessage('');
    setSuccessMessage('');
    try {
      const payload = {
        field_label: normalizedLabel,
        coa_accounts: selectedAccountIds
      };
      const response = editingId
        ? await api.updateReportTemplate(editingId, payload)
        : await api.createReportTemplate(payload);
      if (!response.data?.id) {
        throw new Error('The report-template service did not return the saved template.');
      }

      setTemplates(current => editingId
        ? current.map(template => template.id === editingId ? response.data : template)
        : [response.data, ...current]);
      setSuccessMessage(editingId ? 'Report template updated.' : 'Report template created.');
      resetForm();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    setErrorMessage('');
    try {
      await api.deleteReportTemplate(deleteTarget.id);
      setTemplates(current => current.filter(template => template.id !== deleteTarget.id));
      setSelectedTemplateIds(current => current.filter(id => id !== deleteTarget.id));
      if (editingId === deleteTarget.id) resetForm();
      setDeleteTarget(null);
      setSuccessMessage('Report template deleted.');
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : String(error));
      setDeleteTarget(null);
    } finally {
      setIsDeleting(false);
    }
  };

  const toggleAccount = (accountId: string) => {
    setSelectedAccountIds(current =>
      current.includes(accountId)
        ? current.filter(id => id !== accountId)
        : [...current, accountId]
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900 px-5 py-4">
        <div>
          <h2 className="text-base font-bold text-white">Report Templates</h2>
          <p className="mt-1 text-xs text-slate-400">
            Define reusable report labels and the General Ledger accounts included in each template.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadTemplates()}
          disabled={isLoading}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-semibold text-slate-200 transition hover:border-emerald-500/50 hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {errorMessage && (
        <div role="alert" className="rounded-lg border border-rose-500/30 bg-rose-950/30 px-4 py-3 text-sm text-rose-300">
          {errorMessage}
        </div>
      )}
      {successMessage && (
        <div role="status" className="rounded-lg border border-emerald-500/30 bg-emerald-950/30 px-4 py-3 text-sm text-emerald-300">
          {successMessage}
        </div>
      )}

      <div className="grid gap-5 xl:grid-cols-[minmax(320px,0.8fr)_minmax(0,1.5fr)]">
        <form onSubmit={handleSubmit} className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-white">
                {editingId ? 'Edit template' : 'Create template'}
              </h3>
              <p className="mt-1 text-xs text-slate-400">
                The API assigns the current branch and creator from your session.
              </p>
            </div>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
                Cancel
              </button>
            )}
          </div>

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-slate-300">Template name</span>
            <input
              type="text"
              value={fieldLabel}
              onChange={event => setFieldLabel(event.target.value)}
              maxLength={100}
              required
              placeholder="e.g. Monthly cash position"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-600 focus:border-emerald-500 focus:outline-none"
            />
          </label>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="report-template-account-search" className="text-xs font-medium text-slate-300">
                Included GL accounts
              </label>
              <span className="text-[11px] text-slate-400">{selectedAccountIds.length} selected</span>
            </div>
            <input
              id="report-template-account-search"
              type="search"
              value={searchAccounts}
              onChange={event => setSearchAccounts(event.target.value)}
              placeholder="Filter by code, name, or category..."
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder:text-slate-600 focus:border-emerald-500 focus:outline-none"
            />
            {unknownAccountIds.length > 0 && (
              <div className="rounded-lg border border-amber-500/30 bg-amber-950/20 p-2 text-xs text-amber-200">
                <div className="mb-1">Some saved account references are no longer in the chart of accounts.</div>
                <div className="flex flex-wrap gap-1.5">
                  {unknownAccountIds.map(id => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => toggleAccount(id)}
                      className="inline-flex items-center gap-1 rounded bg-amber-500/10 px-2 py-1 hover:bg-amber-500/20"
                      aria-label={`Remove unavailable account ${id}`}
                    >
                      {id}<X className="h-3 w-3" />
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div className="max-h-64 space-y-1 overflow-y-auto rounded-lg border border-slate-800 bg-slate-950 p-2">
              {filteredAccounts.length ? filteredAccounts.map(account => {
                const accountCode = String(account.code ?? account.account_code ?? '');
                const checked = selectedAccountIds.includes(account.id);
                return (
                  <label
                    key={account.id}
                    className="flex cursor-pointer items-start gap-2 rounded-md px-2 py-1.5 hover:bg-slate-900"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleAccount(account.id)}
                      className="mt-0.5 accent-emerald-500"
                    />
                    <span className="min-w-0">
                      <span className="block text-xs font-medium text-slate-200">{accountCode} · {account.name}</span>
                      <span className="block text-[10px] text-slate-500">{account.category}</span>
                    </span>
                  </label>
                );
              }) : (
                <p className="px-2 py-4 text-center text-xs text-slate-500">
                  {activeAccounts.length ? 'No matching accounts.' : 'No active GL accounts are available.'}
                </p>
              )}
            </div>
          </div>

          <button
            type="submit"
            disabled={isSaving}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {editingId ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
            {isSaving ? 'Saving…' : editingId ? 'Save changes' : 'Create template'}
          </button>
        </form>

        <div className="min-w-0 rounded-2xl border border-slate-800 bg-slate-900 p-4">
          <ExcelGridTable
            title="Saved report templates"
            subtitle={`${templates.length} template${templates.length === 1 ? '' : 's'} · ${selectedTemplates.length} selected`}
            data={templates}
            columns={columns}
            getRowId={template => template.id}
            onRowView={template => setViewingTemplates([template])}
            onRowEdit={handleEdit}
            onRowDelete={template => setDeleteTarget(template)}
            defaultSortKey="field_label"
            isLoading={isLoading}
            emptyMessage="No report templates yet. Create one to get started."
            exportFileName="report_templates"
            toolbarExtra={(
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={!templates.length}
                  onClick={() => setSelectedTemplateIds(allTemplatesSelected ? [] : templates.map(template => template.id))}
                  className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold text-slate-300 transition hover:border-slate-500 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {allTemplatesSelected ? 'Clear selection' : 'Select all'}
                </button>
                <button
                  type="button"
                  disabled={selectedTemplates.length < 2}
                  onClick={() => setViewingTemplates(selectedTemplates)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-semibold text-white transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Layers className="h-3.5 w-3.5" />
                  Merge ({selectedTemplates.length})
                </button>
              </div>
            )}
          />
        </div>
      </div>

      <ConfirmationModal
        isOpen={Boolean(deleteTarget)}
        title="Delete report template?"
        message={`Delete "${deleteTarget?.field_label || 'Untitled template'}"? This action cannot be undone.`}
        confirmText="Delete"
        loading={isDeleting}
        onConfirm={() => void handleDelete()}
        onCancel={() => !isDeleting && setDeleteTarget(null)}
      />

      {viewingTemplates && (
        <ReportTemplateReportView
          templates={viewingTemplates}
          accounts={accounts}
          branchId={branchId}
          onClose={() => setViewingTemplates(null)}
        />
      )}
    </div>
  );
};
