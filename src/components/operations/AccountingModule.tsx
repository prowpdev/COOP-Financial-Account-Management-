import React, { useState, useEffect, useMemo } from 'react';
import Notice,{ ConfirmationModal } from '../Notice';
import {
  Plus,
  X,
  AlertCircle,
  CheckCircle2,
  Calendar,
  Building2,
  Pencil,
  Upload,
  Sliders,
  Eye,
  Paperclip,
  ExternalLink,
  Trash2,
  Clock1,
  Clock,
  Calendar1,
  DatabaseBackupIcon
} from 'lucide-react';
import { JournalEntryImportModal } from './JournalEntryImportModal';
import { ExcelGridTable, ExcelColumn } from '../common/ExcelGridTable';
import { AccountLedgerReport } from '../reports/AccountLedgerReport';
import { AccountingMappingsView } from '../config/AccountingMappingsView';
import { CashAccountsConfigView } from '../config/CashAccountsConfigView';
// import { CashReceiptJournal } from './CashReceiptJournal';
// import { CashDisbursementJournal } from './CashDisbursementJournal';
import { AccountingOverviewDashboard } from './AccountingOverviewDashboard';
import { GLReconciliationView } from './GLReconciliationView';
import { SearchableSelect, SearchableOption } from '../common/SearchableSelect';
import { CustomFileUploadField } from '../common/CustomFileUploadField';
import { api } from '../../services/api';
import { Account, Branch, CustomField, JournalEntry, User, AccountingMapping, Member } from '../../types';
// import { CustomReport } from '../reports/CustomReport';

const isJournalEntryField = (field: CustomField): boolean => {
  const ent = String(field.entity || field.entity_type || 'Member').trim().toLowerCase();
  return ent === 'journalentry' || ent === 'journal_entry' || ent === 'journals';
};

const parseFieldOptions = (options: any): string[] => {
  if (Array.isArray(options)) {
    return options.map(o => String(o).trim()).filter(Boolean);
  }
  if (typeof options === 'string') {
    const trimmed = options.trim();
    if (!trimmed) return [];
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        return parsed.map(o => String(o).trim()).filter(Boolean);
      }
    } catch {
      return trimmed.split(',').map(s => s.trim()).filter(Boolean);
    }
  }
  return [];
};

const hasCustomValue = (val: any): boolean => {
  if (val === undefined || val === null) return false;
  if (typeof val === 'string') return val.trim().length > 0;
  if (typeof val === 'number' || typeof val === 'boolean') return true;
  if (typeof val === 'object') {
    return Boolean(val.name || val.fileName || val.path || val.url || val.dataUrl || Object.keys(val).length > 0);
  }
  return Boolean(val);
};

const formatCustomFieldText = (val: any): string => {
  if (val === undefined || val === null || val === '') return '';
  if (typeof val === 'object') {
    return val.name || val.fileName || val.label || (val.url ? 'Attached File' : '');
  }
  return String(val);
};

const getMemberDisplayName = (member?: Member): string => {
  if (!member) return '';
  if (member.entity_name) return member.entity_name;
  return [member.first_name, member.middle_name, member.last_name].filter(Boolean).join(' ');
};

interface AccountingModuleProps {
  accounts: Account[];
  branches: Branch[];
  customFields?: CustomField[];
  currentUser: User;
  selectedBranchId?: string;
  onSelectBranch?: (id: string) => void;
  members?: Member[];
  initialViewMode?: AccountingTabKey;
  initialAccountId?: string;
  onNavigateToView?: (view: AccountingTabKey, accountId?: string) => void;
  onNavigateToJournalFields?: () => void;
}

export type AccountingTabKey =
  | 'overview'
  // | 'reconciliation'
  // | 'general_ledger'
  | 'general_journal'
  | 'cash_receipt_journal'
  | 'cash_disbursement_journal'
  | 'voucher_cards'
  | 'account_report'
  | 'mappings'
  | 'cash_banks'
  // | 'notes'

export const AccountingModule: React.FC<AccountingModuleProps> = ({
  accounts,
  branches,
  customFields: propCustomFields,
  currentUser,
  selectedBranchId,
  onSelectBranch,
  members: propMembers,
  initialViewMode,
  initialAccountId,
  onNavigateToView,
  onNavigateToJournalFields
}) => {
  const [journals, setJournals] = useState<JournalEntry[]>([]);
  const [mappings, setMappings] = useState<AccountingMapping[]>([]);
  const [loadedCustomFields, setLoadedCustomFields] = useState<CustomField[]>(propCustomFields || []);
  const [selectedBranch, setSelectedBranch] = useState(selectedBranchId || 'all');
  const [isLoading, setIsLoading] = useState(true);
  const [isCreatingJV, setIsCreatingJV] = useState(false);
  const [viewingVoucher, setViewingVoucher] = useState<JournalEntry | null>(null);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [importVoucherType, setImportVoucherType] = useState<'JV' | 'OR' | 'CD'>('JV');
  const [isSubmittingJV, setIsSubmittingJV] = useState(false);
  const [cdjDateFilter, setCdjDateFilter] = useState('');
  const [editingJournalId, setEditingJournalId] = useState<string | null>(null);
  const [editingVoucherNumber, setEditingVoucherNumber] = useState<string | null>(null);
  const [voucherTypeToCreate, setVoucherTypeToCreate] = useState<'JV' | 'OR' | 'CD'>('JV');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<AccountingTabKey>(initialViewMode || 'overview');

  const [selectJournalIds, setselectJournalIds] = useState<string[]>([]);
  const [isBatchDeleteModalOpen, setIsBatchDeleteModalOpen] = useState(false);
  const [isBatchDeleting, setIsBatchDeleting] = useState(false);

  

  useEffect(() => {
    if (propCustomFields) {
      setLoadedCustomFields(propCustomFields);
    }
  }, [propCustomFields]);

  useEffect(() => {
    if (propCustomFields !== undefined) return;
    const loadJournalCustomFields = () => {
      api.getCustomFields('JournalEntry').then(res => {
        if (res && Array.isArray(res.data)) {
          setLoadedCustomFields(res.data);
        }
      })
      .catch(err => console.error('Failed to load journal custom fields:', err));
    };
    loadJournalCustomFields();
    window.addEventListener('coop:data-changed', loadJournalCustomFields);
    return () => window.removeEventListener('coop:data-changed', loadJournalCustomFields);
  }, [propCustomFields]);

  const journalCustomFields = useMemo(() => {
    const source = propCustomFields ?? loadedCustomFields;
    return (source || []).filter(f => isJournalEntryField(f) && f.active !== false);
  }, [propCustomFields, loadedCustomFields]);

  const canEditJournals = useMemo(() => {
    const roleIdLower = (currentUser?.role_id || '').toLowerCase();
    const roleNameLower = (currentUser?.role_name || '').toLowerCase();
    return Boolean(
      currentUser?.is_super_admin ||
      roleIdLower === 'role_admin' ||
      roleIdLower === 'role_superadmin' ||
      roleIdLower === 'admin' ||
      roleIdLower === 'superadmin' ||
      roleNameLower.includes('admin') ||
      currentUser?.role_permissions?.includes('journal.edit') ||
      currentUser?.role_permissions?.includes('all')
    );
  }, [currentUser]);

  useEffect(() => {
    setViewMode(initialViewMode || 'overview');
  }, [initialViewMode]);

  const navigateToView = (view: AccountingTabKey, accountId?: string) => {
    setViewMode(view);
    onNavigateToView?.(view, accountId);
  };

  useEffect(() => {
    if (selectedBranchId !== undefined) {
      setSelectedBranch(selectedBranchId);
    }
  }, [selectedBranchId]);

  const handleBranchChange = (newBranchId: string) => {
    setSelectedBranch(newBranchId);
    if (onSelectBranch) {
      onSelectBranch(newBranchId);
    }
  };

  const [membersList, setMembersList] = useState<any[]>([]);

  useEffect(() => {
    api.getMembers().then(res => {
      if (res && res.data) setMembersList(res.data);
    }).catch(err => console.error(err));
  }, []);

  const accountOptions: SearchableOption[] = useMemo(() => {
    return accounts.map(a => {
      const glType = a.type || a.category || 'Asset';
      return {
        value: a.id,
        label: `${a.name} (${glType})`,
        code: a.code || a.account_code,
        type: glType,
        description: `GL Code: ${a.code || a.account_code || 'N/A'} • ${glType} • Normal: ${a.normal_balance || 'Credit'}`,
        searchTerms: `${a.code || a.account_code || ''} ${a.name} ${glType} ${a.category || ''} ${a.normal_balance || ''}`
      };
    });
  }, [accounts]);

  const memberSelectOptions: SearchableOption[] = useMemo(() => {
    const list: SearchableOption[] = [
      {
        value: '',
        label: 'None / General Cooperative Entry',
        description: 'Standard journal entry not tied to a specific member'
      }
    ];
    membersList.forEach(m => {
      const mid = m.middle_name ? ` ${m.middle_name[0].toUpperCase()}.` : '';
      const name = m.last_name && m.first_name ? `${m.last_name}, ${m.first_name}${mid}` : `${m.first_name} ${m.last_name}`;
      list.push({
        value: m.id,
        label: name,
        code: m.member_no,
        type: m.member_type_name || 'Member',
        badge: m.branch_name,
        searchTerms: `${m.member_no} ${m.first_name} ${m.last_name} ${m.branch_name || ''}`
      });
    });
    return list;
  }, [membersList]);

  const formatAccountingInput = (val: number): string => {
    const num = Number(val) || 0;
    if (num <= 0) return '';
    return num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

  const formatPeso = (val: number): string =>
    `₱${(Number(val) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const parseTypingAmount = (raw: string): { text: string; num: number } => {
    const stripped = raw.replace(/[^0-9.]/g, '');
    if (!stripped) return { text: '', num: 0 };

    const dotIdx = stripped.indexOf('.');
    let intPartRaw = dotIdx >= 0 ? stripped.slice(0, dotIdx) : stripped;
    const decPartRaw = dotIdx >= 0 ? stripped.slice(dotIdx + 1).replace(/\./g, '').slice(0, 2) : '';

    intPartRaw = intPartRaw.replace(/^0+(?=\d)/, '');
    if (dotIdx >= 0 && intPartRaw === '') {
      intPartRaw = '0';
    }

    const formattedInt = intPartRaw.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    const text = dotIdx >= 0 ? `${formattedInt}.${decPartRaw}` : formattedInt;
    const num = Number((parseFloat(`${intPartRaw || '0'}${dotIdx >= 0 ? '.' + decPartRaw : ''}`) || 0).toFixed(2));
    return { text, num };
  };

  const [jvForm, setJvForm] = useState({
    posting_date: new Date().toISOString().split('T')[0],
    branch_id: selectedBranch !== 'all' ? selectedBranch : (branches[0]?.id || 'branch_tar'),
    description: '',
    member_id: '',
    reference_id: '',
    reference_type: '',
    voucher_type: 'JV' as 'JV' | 'OR' | 'CD',
    custom_field_values: {} as Record<string, any>,
    lines: [
      { account_id: 'acc_5110', debit: 0, credit: 0, debitText: '0.00', creditText: '', subsidiary_type: '' as any, subsidiary_id: '' as any },
      { account_id: 'acc_1110', debit: 0, credit: 0, debitText: '', creditText: '0.00', subsidiary_type: '' as any, subsidiary_id: '' as any }
    ]
  });

  const loadJournals = async () => {
    setIsLoading(true);
    try {
      const res = await api.getJournals(selectedBranch);
      setJournals(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      console.error(err);
      setJournals([]);
    } finally {
      setIsLoading(false);
    }
  };

  const loadMappings = async () => {
    try {
      const res = await api.getAccountingMappings();
      if (res && res.data) {
        setMappings(Array.isArray(res.data) ? res.data : []);
      }
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    loadJournals();
    loadMappings();
    const handleDataChanged = () => {
      loadJournals();
      loadMappings();
    };
    window.addEventListener('coop:data-changed', handleDataChanged);
    return () => window.removeEventListener('coop:data-changed', handleDataChanged);
  }, [selectedBranch]);

  // Columns for General Journal / Voucher Register Table
  // const generalJournalCols: ExcelColumn<JournalEntry>[] = [
  //   {
  //     key: 'voucher_number',
  //     header: 'Voucher #',
  //     width: '140px',
  //     type: 'badge',
  //     align: 'center',
  //     sortable: true,
  //     badgeColor: (val, item) => {
  //       const v = String(val || item.voucher_number || '').toUpperCase();
  //       if (v.includes('-OR-') || v.startsWith('OR')) return 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30';
  //       if (v.includes('-CD-') || v.startsWith('CD')) return 'bg-amber-500/20 text-amber-300 border-amber-500/30';
  //       return 'bg-blue-500/20 text-blue-300 border-blue-500/30';
  //     }
  //   },
  //   {
  //     key: 'reference_id',
  //     header: 'Reference ID / Source Doc #',
  //     width: '160px',
  //     type: 'text',
  //     sortable: true,
  //     render: (val, item) => (
  //       <span className="font-mono text-xs font-semibold text-white-400">
  //         {(item as any).reference_id || val || item.voucher_number || '-'}
  //       </span>
  //     )
  //   },
  //   {
  //     key: 'branch_id',
  //     header: 'Branch',
  //     width: '150px',
  //     type: 'text',
  //     sortable: true,
  //     render: (val) => branches.find(b => b.id === val)?.name || 'Main Branch'
  //   },
  //   { key: 'posting_date', header: 'Posting Date', width: '120px', type: 'date', align: 'center', sortable: true },
  //   {
  //     key: 'reference_type',
  //     header: 'Book / Stream',
  //     width: '150px',
  //     type: 'badge',
  //     align: 'center',
  //     sortable: true,
  //     badgeColor: (val) => {
  //       const s = String(val);
  //       if (s.includes('PAYMENT') || s.includes('DEPOSIT') || s.includes('RECEIPT')) return 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30';
  //       if (s.includes('RELEASE') || s.includes('WITHDRAW') || s.includes('EXPENSE')) return 'bg-amber-500/20 text-amber-300 border-amber-500/30';
  //       return 'bg-blue-500/20 text-blue-300 border-blue-500/30';
  //     }
  //   },
  //   { key: 'description', header: 'Particulars & Explanation', width: '280px', type: 'text', sortable: true },
  //   {
  //     key: 'destination_accounts' as any,
  //     header: 'Money Destination (Debits)',
  //     width: '230px',
  //     type: 'text',
  //     sortable: true,
  //     render: (val, item) => {
  //       const text = val || (() => {
  //         const debits = (item.lines || []).filter(l => Number(l.debit) > 0);
  //         const titles = debits.map(l => l.account_code ? `${l.account_code} - ${l.account_name}` : l.account_name).filter(Boolean);
  //         return titles.length > 0 ? Array.from(new Set(titles)).join('; ') : '-';
  //       })();
  //       return (
  //         <span className="font-mono text-xs text-emerald-300 font-medium truncate block" title={text}>
  //           {text}
  //         </span>
  //       );
  //     }
  //   },
  //   {
  //     key: 'source_accounts' as any,
  //     header: 'Funding Source (Credits)',
  //     width: '230px',
  //     type: 'text',
  //     sortable: true,
  //     render: (val, item) => {
  //       const text = val || (() => {
  //         const credits = (item.lines || []).filter(l => Number(l.credit) > 0);
  //         const titles = credits.map(l => l.account_code ? `${l.account_code} - ${l.account_name}` : l.account_name).filter(Boolean);
  //         return titles.length > 0 ? Array.from(new Set(titles)).join('; ') : '-';
  //       })();
  //       return (
  //         <span className="font-mono text-xs text-blue-300 font-medium truncate block" title={text}>
  //           {text}
  //         </span>
  //       );
  //     }
  //   },
  //   {
  //     key: 'total_debit',
  //     header: 'Total Debit (₱)',
  //     width: '150px',
  //     type: 'currency',
  //     align: 'right',
  //     sortable: true,
  //     render: (val) => (
  //       <span className="font-mono font-bold text-emerald-400">
  //         ₱{(Number(val) || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
  //       </span>
  //     )
  //   },
  //   {
  //     key: 'total_credit',
  //     header: 'Total Credit (₱)',
  //     width: '150px',
  //     type: 'currency',
  //     align: 'right',
  //     sortable: true,
  //     render: (val) => (
  //       <span className="font-mono font-bold text-blue-400">
  //         ₱{(Number(val) || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
  //       </span>
  //     )
  //   },
  //   {
  //     key: 'status',
  //     header: 'Status',
  //     width: '100px',
  //     type: 'badge',
  //     align: 'center',
  //     sortable: true,
  //     badgeColor: () => 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
  //   },
  //   { key: 'created_by', header: 'Prepared By', width: '140px', type: 'text', sortable: true },
  //   {
  //     key: 'posted_at',
  //     header: 'Posted Timestamp',
  //     width: '170px',
  //     type: 'date',
  //     sortable: true,
  //     render: (val) => <span className="text-slate-400">{val ? new Date(val).toLocaleString() : '-'}</span>
  //   },
  //   ...journalCustomFields.map((cf): ExcelColumn<JournalEntry> => {
  //     const key = cf.field_key || cf.field_name || '';
  //     const label = cf.label || cf.field_label || key;
  //     return {
  //       key: `cf_${key}`,
  //       header: label,
  //       width: '160px',
  //       type: 'text',
  //       sortable: true,
  //       accessor: (item) => formatCustomFieldText(item.custom_field_values?.[key]),
  //       render: (_, item) => {
  //         const val = item.custom_field_values?.[key];
  //         if (!hasCustomValue(val)) {
  //           return <span className="text-slate-600">-</span>;
  //         }
  //         if (typeof val === 'object') {
  //           return (
  //             <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded bg-slate-800 text-cyan-300 border border-slate-700 text-[11px] font-medium">
  //               <Paperclip className="w-3 h-3 shrink-0" />
  //               <span className="truncate max-w-[120px]">{formatCustomFieldText(val)}</span>
  //             </span>
  //           );
  //         }
  //         return <span className="text-xs text-slate-200">{String(val)}</span>;
  //       }
  //     };
  //   })
  // ];

  const safeJournals = Array.isArray(journals) ? journals : [];

  const filteredJournals = useMemo(() => {
    if (selectedBranch === 'all') return safeJournals;
    return safeJournals.filter(j => j && j.branch_id === selectedBranch);
  }, [safeJournals, selectedBranch]);

  // Enriched journals with destination and source accounts for General Journal view and CSV export
  const enrichedJournals = useMemo(() => {
    return filteredJournals.map(j => {
      const debitLines = (j.lines || []).filter(l => Number(l.debit) > 0);
      const creditLines = (j.lines || []).filter(l => Number(l.credit) > 0);
      const destTitles = debitLines.map(l => l.account_code ? `${l.account_code} - ${l.account_name}` : l.account_name).filter(Boolean);
      const srcTitles = creditLines.map(l => l.account_code ? `${l.account_code} - ${l.account_name}` : l.account_name).filter(Boolean);
      return {
        ...j,
        destination_accounts: destTitles.length > 0 ? Array.from(new Set(destTitles)).join('; ') : '-',
        source_accounts: srcTitles.length > 0 ? Array.from(new Set(srcTitles)).join('; ') : '-'
      };
    });
  }, [filteredJournals]);

  // Flattened General Ledger Line Items
  const flattenedLedgerLines = useMemo(() => {
    const lines: any[] = [];
    const availableMembers = propMembers?.length ? propMembers : membersList;
    filteredJournals.forEach(j => {
      const debitLines = (j.lines || []).filter(line => Number(line.debit) > 0);
      const creditLines = (j.lines || []).filter(line => Number(line.credit) > 0);
      const destAccounts = debitLines.map(line => line.account_code ? `${line.account_code} - ${line.account_name}` : line.account_name).filter(Boolean);
      const contraAccounts = creditLines.map(line => line.account_code ? `${line.account_code} - ${line.account_name}` : line.account_name).filter(Boolean);
      const destSummary = destAccounts.length > 0 ? Array.from(new Set(destAccounts)).join('; ') : '-';
      const contraSummary = contraAccounts.length > 0 ? Array.from(new Set(contraAccounts)).join('; ') : '-';

      (j.lines || []).forEach((l, idx) => {
        const isDebit = (Number(l.debit) || 0) > 0;
        const lineAccount = l.account_code ? `${l.account_code} - ${l.account_name}` : l.account_name;
        const destination_gl_account = isDebit ? lineAccount : destSummary;
        const contra_gl_account = isDebit ? contraSummary : lineAccount;

        const isMemberSubsidiary = String(l.subsidiary_type || '').toLowerCase() === 'member';
        const memberId = isMemberSubsidiary ? l.subsidiary_id : j.member_id;
        const member = availableMembers.find(item => item.id === memberId);
        const subsidiaryAccount = getMemberDisplayName(member) ||
          j.member_name ||
          (isMemberSubsidiary ? l.subsidiary_id : '');
       
        
        lines.push({
          id: `${j.id}_${l.id || idx}`,
          journal_entry_id: j.id,
          subsidiary_account: subsidiaryAccount,
          status: j.status,
          voucher_number: j.voucher_number,
          reference_id: (j as any).reference_id || (l as any).reference_id,
          posting_date: j.posting_date,
          posted_at: j.posted_at,
          reference_type: j.reference_type,
          member_name: j.member_name,
          voucher_desc: j.description,
          account_code: l.account_code,
          account_name: l.account_name,
          destination_gl_account,
          contra_gl_account,
          debit: Number(l.debit) || 0,
          credit: Number(l.credit) || 0,
          created_by: j.created_by,
          custom_field_values: j.custom_field_values || {},
          branch_name: branches.find(b => b.id === j.branch_id)?.name || 'Main Branch'
        });
      });
    });
    return lines;
  }, [filteredJournals, branches, membersList, propMembers]);

  const cashReceiptJournalIds = useMemo(() => new Set(
    filteredJournals.filter(j => {
      const ref = (j.reference_type || '').toUpperCase();
      const voucherNumber = (j.voucher_number || '').toUpperCase();
      const voucherType = (j.voucher_type || '').toUpperCase();
      return voucherType === 'OR' ||
        voucherType === 'CRJ' ||
        voucherNumber.includes('-OR-') ||
        voucherNumber.startsWith('OR') ||
        ref.includes('PAYMENT') ||
        ref.includes('DEPOSIT') ||
        ref.includes('RECEIPT') ||
        ref.includes('COLLECTION') ||
        ref.includes('CAPITAL');
    }).map(j => j.id)
  ), [filteredJournals]);

  const cashReceiptLedgerLines = useMemo(
    () => flattenedLedgerLines.filter(line => cashReceiptJournalIds.has(line.journal_entry_id)),
    [flattenedLedgerLines, cashReceiptJournalIds]
  );

  const cashDisbursementJournalIds = useMemo(() => new Set(
    filteredJournals.filter(j => {
      const ref = (j.reference_type || '').toUpperCase();
      const voucherNumber = (j.voucher_number || '').toUpperCase();
      const voucherType = (j.voucher_type || '').toUpperCase();
      return voucherType === 'CD' ||
        voucherType === 'CDJ' ||
        voucherNumber.includes('-CD-') ||
        voucherNumber.startsWith('CD') ||
        ref.includes('RELEASE') ||
        ref.includes('WITHDRAWAL') ||
        ref.includes('EXPENSE') ||
        ref.includes('DISBURSEMENT') ||
        ref.includes('PAYOUT');
    }).map(j => j.id)
  ), [filteredJournals]);

  const cashDisbursementLedgerLines = useMemo(
    () => flattenedLedgerLines.filter(line =>
      cashDisbursementJournalIds.has(line.journal_entry_id) &&
      (!cdjDateFilter || line.posting_date === cdjDateFilter)
    ),
    [flattenedLedgerLines, cashDisbursementJournalIds, cdjDateFilter]
  );

  const generalLedgerCols: ExcelColumn<any>[] = [
    {
      key: 'reference_id',
      header: 'OR',
      width: '130px',
      type: 'badge',
      align: 'center',
      sortable: true,
      badgeColor: (val) => {
        // const v = String(val || '').toUpperCase();
        // if (v.includes('-OR-') || v.startsWith('OR')) return 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30';
        // if (v.includes('-CD-') || v.startsWith('CD')) return 'bg-amber-500/20 text-amber-300 border-amber-500/30';
        return 'text-emerald-300 border-blue-500/0';
      }
    },
    // {
    //   key: 'reference_id',
    //   header: 'OR,JV or DV',
    //   width: '150px',
    //   type: 'text',
    //   sortable: true,
    //   render: (val, item) => (
    //     <span className="font-mono text-xs font-semibold text-white-400">
    //       {item.reference_id || val || '-'}
    //     </span>
    //   )
    // },
    { key: 'posting_date', header: 'Date', width: '115px', type: 'date', align: 'center', sortable: true },
        {
      key: 'subsidiary_account',
      header: 'Member',
      width: '250px',
      type: 'text',
      align: 'left',
      sortable: true,
      render: (val) => (
        <span className="font-mono text-xs font-semibold text-white-400">
          {val || '-'}
        </span>
      )
    },
    {
      key: 'account_code',
      header: 'Journal Entry',
      width: '350px',
      type: 'text',
      align: 'left',
      sortable: true,
      render: (val,item) => {
        // console.log(item.journal_entry_id);

        // api.getJournalSubsidiaryData(item.journal_entry_id).then(res =>{
        //   console.log(res.data);
        //   fullname = res.data.fullname
        // })
        return(
          <>
          <span className="font-mono font-bold text-emerald-400">{val}</span> - {item.account_name}
          </>
        )
      }
    },
    // { key: 'account_name', header: 'Account Title', width: '230px', type: 'text', sortable: true },
    { key: 'voucher_desc', header: ' Particulars', width: '270px', type: 'text', sortable: true },
    // {
    //   key: 'destination_gl_account',
    //   header: 'Money Destination / Contra GL',
    //   width: '230px',
    //   type: 'text',
    //   sortable: true,
    //   render: (val, item) => {
    //     const text = val || item.contra_gl_account || '-';
    //     return (
    //       <span className="font-mono text-xs text-emerald-300 font-medium truncate block" title={text}>
    //         {text}
    //       </span>
    //     );
    //   }
    // },
    {
      key: 'debit',
      header: 'Debit (₱)',
      width: '140px',
      type: 'currency',
      align: 'right',
      sortable: true,
      render: (val) => Number(val) > 0 ? (
        <span className="font-mono font-medium text-emerald-400">
          ₱{Number(val).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
        </span>
      ) : <span className="text-slate-600">-</span>
    },
    {
      key: 'credit',
      header: 'Credit (₱)',
      width: '140px',
      type: 'currency',
      align: 'right',
      sortable: true,
      render: (val) => Number(val) > 0 ? (
        <span className="font-mono font-medium text-blue-400">
          ₱{Number(val).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
        </span>
      ) : <span className="text-slate-600">-</span>
    },
    // {
    //   key: 'reference_type',
    //   header: 'Origin Module',
    //   width: '140px',
    //   type: 'badge',
    //   align: 'center',
    //   sortable: true,
    //   badgeColor: () => 'bg-slate-800 text-slate-300 border-slate-700'
    // },
    // { key: 'branch_name', header: 'Branch', width: '140px', type: 'text', sortable: true },
    ...journalCustomFields.map((cf): ExcelColumn<any> => {
      const key = cf.field_key || cf.field_name || '';
      const label = cf.label || cf.field_label || key;
      return {
        key: `cf_${key}`,
        header: label,
        width: '160px',
        type: 'text',
        sortable: true,
        accessor: (item) => formatCustomFieldText(item.custom_field_values?.[key]),
        render: (_, item) => {
          const val = item.custom_field_values?.[key];
          if (!hasCustomValue(val)) {
            return <span className="text-slate-600">-</span>;
          }
          return <span className="text-xs text-slate-200">{formatCustomFieldText(val)}</span>;
        }
      };
    })
  ];
  // CDJ
  const cashDisbursementCols: ExcelColumn<any>[] = [
        {
    key: 'selected',
    header: (
      <div className="flex items-center justify-center gap-2">
        <span>Select</span>

        {selectJournalIds.length > 0 && (
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              setIsBatchDeleteModalOpen(true);
            }}
            className="text-red-500 hover:text-red-700 transition-colors"
            title={`Delete ${selectJournalIds.length} selected journals`}
          >
            <Trash2 size={16} />
          </button>
        )}
      </div>
    ),
    accessor: item => selectJournalIds.includes(item.journal_entry_id),
    render: (val, item) => (
      <input
        type="checkbox"
        checked={Boolean(val)}
        onClick={event => event.stopPropagation()}
        onChange={() => toggleTemplateSelection(item.journal_entry_id)}
        aria-label={`Select ${item.voucher_number}`}
        className="accent-emerald-500"
      />
    ),
    width: '40px',
    align: 'center',
    sortable: false
    },
    { key: 'posting_date', header: 'Date', width: '115px', type: 'date', align: 'center', sortable: true },
    {
      key: 'subsidiary_account',
      header: 'Paid To',
      width: '250px',
      type: 'text',
      align: 'left',
      sortable: true,
      render: (val) => (
        <span className="font-mono text-xs font-semibold text-white-400">
          {val || '-'}
        </span>
      )
    },

    {
      key: 'reference_id',
      header: 'CD',
      width: '130px',
      type: 'badge',
      align: 'center',
      sortable: true,
      badgeColor: (val) => {
        const v = String(val || '').toUpperCase();
        // if (v.includes('-OR-') || v.startsWith('OR')) return 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30';
        // if (v.includes('-CD-') || v.startsWith('CD')) return 'bg-amber-500/20 text-amber-300 border-amber-500/30';
        return 'text-emerald-300 border-emerald-500/0';
      }
    },
    // {
    //   key: 'voucher_number',
    //   header: 'CD',
    //   width: '150px',
    //   type: 'text',
    //   sortable: true,
    //   render: (val, item) => (
    //     <span className="font-mono text-xs font-semibold text-white-400">
    //       {item.reference_id || val || '-'}
    //     </span>
    //   )
    // },
    { key: 'voucher_desc', header: 'Particulars', width: '270px', type: 'text', sortable: true },
    // {
    //   key: 'account_code',
    //   header: 'Account Code',
    //   width: '250px',
    //   type: 'text',
    //   align: 'center',
    //   sortable: true,
    //   render: (val,item) => {
    //     return(
    //       <>
    //       <span className="font-mono font-bold text-emerald-400">{val}</span>-{item.account_name}
    //       </>
    //     )
    //   }
    // },
    // { key: 'account_name', header: 'Account Title', width: '230px', type: 'text', sortable: true },
    {
      key: 'account_code',
      header: 'Journal Entry',
      width: '230px',
      type: 'text',
      sortable: true,
      render: (val, item) => {
        const text = val || item.account_name || '-';
        return (
          <span className="font-mono text-xs text-emerald-300 font-medium truncate block" title={text}>
            {text} - {item.account_name}
          </span>
        );
      }
    },
    {
      key: 'debit',
      header: 'Debit (₱)',
      width: '140px',
      type: 'currency',
      align: 'right',
      sortable: true,
      render: (val) => Number(val) > 0 ? (
        <span className="font-mono font-medium text-emerald-400">
          ₱{Number(val).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
        </span>
      ) : <span className="text-slate-600">-</span>
    },
    {
      key: 'credit',
      header: 'Credit (₱)',
      width: '140px',
      type: 'currency',
      align: 'right',
      sortable: true,
      render: (val) => Number(val) > 0 ? (
        <span className="font-mono font-medium text-rose-400">
          ₱{Number(val).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
        </span>
      ) : <span className="text-slate-600">-</span>
    },
    // {
    //   key: 'reference_type',
    //   header: 'Origin Module',
    //   width: '140px',
    //   type: 'badge',
    //   align: 'center',
    //   sortable: true,
    //   badgeColor: () => 'bg-slate-800 text-slate-300 border-slate-700'
    // },
    // { key: 'branch_name', header: 'Branch', width: '140px', type: 'text', sortable: true },
    ...journalCustomFields.map((cf): ExcelColumn<any> => {
      const key = cf.field_key || cf.field_name || '';
      const label = cf.label || cf.field_label || key;
      return {
        key: `cf_${key}`,
        header: label,
        width: '160px',
        type: 'text',
        sortable: true,
        accessor: (item) => formatCustomFieldText(item.custom_field_values?.[key]),
        render: (_, item) => {
          const val = item.custom_field_values?.[key];
          if (!hasCustomValue(val)) {
            return <span className="text-slate-600">-</span>;
          }
          return <span className="text-xs text-slate-200">{formatCustomFieldText(val)}</span>;
        }
      };
    })
  ];
  // CRJ
  const cashReceiptCols: ExcelColumn<any>[] = [
    {
    key: 'selected',
    header: (
      <div className="flex items-center justify-center gap-2">
        <span>Select</span>

        {selectJournalIds.length > 0 && (
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              setIsBatchDeleteModalOpen(true);
            }}
            className="text-red-500 hover:text-red-700 transition-colors"
            title={`Delete ${selectJournalIds.length} selected journals`}
          >
            <Trash2 size={16} />
          </button>
        )}
      </div>
    ),
    accessor: item => selectJournalIds.includes(item.journal_entry_id),
    render: (val, item) => (
      <input
        type="checkbox"
        checked={Boolean(val)}
        onClick={event => event.stopPropagation()}
        onChange={() => toggleTemplateSelection(item.journal_entry_id)}
        aria-label={`Select ${item.voucher_number}`}
        className="accent-emerald-500"
      />
    ),
    width: '40px',
    align: 'center',
    sortable: false
    },
    { key: 'posting_date', header: 'Date', width: '115px', type: 'date', align: 'center', sortable: true },
    {
      key: 'subsidiary_account',
      header: 'Received From',
      width: '200px',
      type: 'text',
      align: 'left',
      sortable: true,
      render: (val) => (
        <span className="font-mono text-xs font-semibold text-white-400">
          {val || '-'}
        </span>
      )
    },

    {
      key: 'reference_id',
      header: 'OR',
      width: '130px',
      type: 'badge',
      align: 'center',
      sortable: true,
      badgeColor: (val) => {
        const v = String(val || '').toUpperCase();
        // if (v.includes('-OR-') || v.startsWith('OR')) return 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30';
        // if (v.includes('-CD-') || v.startsWith('CD')) return 'bg-amber-500/20 text-amber-300 border-amber-500/30';
        return ' text-emerald-300 border-emerald-500/0';
      }
    },
    ...journalCustomFields.map((cf): ExcelColumn<any> => {
      const key = cf.field_key || cf.field_name || '';
      const label = cf.label || cf.field_label || key;
      return {
        key: `cf_${key}`,
        header: label,
        width: '160px',
        type: 'text',
        sortable: true,
        accessor: (item) => formatCustomFieldText(item.custom_field_values?.[key]),
        render: (_, item) => {
          const val = item.custom_field_values?.[key];
          if (!hasCustomValue(val)) {
            return <span className="text-slate-600">-</span>;
          }
          return <span className="text-xs text-slate-200">{formatCustomFieldText(val)}</span>;
        }
      };
    }),
    // {
    //   key: 'voucher_number',
    //   header: 'CD',
    //   width: '150px',
    //   type: 'text',
    //   sortable: true,
    //   render: (val, item) => (
    //     <span className="font-mono text-xs font-semibold text-white-400">
    //       {item.reference_id || val || '-'}
    //     </span>
    //   )
    // },
    { key: 'voucher_desc', header: 'Particulars', width: '270px', type: 'text', sortable: true },
    // {
    //   key: 'account_code',
    //   header: 'Account Code',
    //   width: '250px',
    //   type: 'text',
    //   align: 'center',
    //   sortable: true,
    //   render: (val,item) => {
    //     return(
    //       <>
    //       <span className="font-mono font-bold text-emerald-400">{val}</span>-{item.account_name}
    //       </>
    //     )
    //   }
    // },
    // { key: 'account_name', header: 'Account Title', width: '230px', type: 'text', sortable: true },
    {
      key: 'account_code',
      header: 'Journal Entry',
      width: '230px',
      type: 'text',
      sortable: true,
      render: (val, item) => {
        const text = val || item.account_name || '-';
        return (
          <span className="font-mono text-xs text-emerald-300 font-medium truncate block" title={text}>
            {text} - {item.account_name}
          </span>
        );
      }
    },
    {
      key: 'debit',
      header: 'Debit (₱)',
      width: '140px',
      type: 'currency',
      align: 'right',
      sortable: true,
      render: (val) => Number(val) > 0 ? (
        <span className="font-mono font-medium text-emerald-400">
          ₱{Number(val).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
        </span>
      ) : <span className="text-slate-600">-</span>
    },
    {
      key: 'credit',
      header: 'Credit (₱)',
      width: '140px',
      type: 'currency',
      align: 'right',
      sortable: true,
      render: (val) => Number(val) > 0 ? (
        <span className="font-mono font-medium text-rose-400">
          ₱{Number(val).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
        </span>
      ) : <span className="text-slate-600">-</span>
    },
    // {
    //   key: 'reference_type',
    //   header: 'Origin Module',
    //   width: '140px',
    //   type: 'badge',
    //   align: 'center',
    //   sortable: true,
    //   badgeColor: () => 'bg-slate-800 text-slate-300 border-slate-700'
    // },
    // { key: 'branch_name', header: 'Branch', width: '140px', type: 'text', sortable: true },
    
  ];
  const toggleTemplateSelection = (templateId: string) => {
  setselectJournalIds(current => current.includes(templateId)
    ? current.filter(id => id !== templateId)
    : [...current, templateId]);
};
  const generalJournalCols: ExcelColumn<any>[] = [
  {
  key: 'selected',
  header: (
    <div className="flex items-center justify-center gap-2">
      <span>Select</span>

      {selectJournalIds.length > 0 && (
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            setIsBatchDeleteModalOpen(true);
          }}
          className="text-red-500 hover:text-red-700 transition-colors"
          title={`Delete ${selectJournalIds.length} selected journals`}
        >
          <Trash2 size={16} />
        </button>
      )}
    </div>
  ),
  accessor: item => selectJournalIds.includes(item.journal_entry_id),
  render: (val, item) => (
    <input
      type="checkbox"
      checked={Boolean(val)}
      onClick={event => event.stopPropagation()}
      onChange={() => toggleTemplateSelection(item.journal_entry_id)}
      aria-label={`Select ${item.voucher_number}`}
      className="accent-emerald-500"
    />
  ),
  width: '40px',
  align: 'center',
  sortable: false
  },
    { key: 'posting_date', header: 'Date', width: '115px', type: 'date', align: 'center', sortable: true },
    // { key: 'posted_at', header: 'Date Posted', width: '215px', type: 'date', align: 'center', sortable: true 
    //   ,render:(val,item)=>{
    //     return(
    //       <>
    //       {val}
    //       </>
    //     )
    //   }
    // },
    {
      key: 'subsidiary_account',
      header: 'Paid To or Received From',
      width: '280px',
      type: 'text',
      align: 'left',
      sortable: true,
      render: (val) => (
        <span className="font-mono text-xs font-semibold text-white-400">
          {val || '-'}
        </span>
      )
    },
    {
      key: 'reference_id',
      header: 'JV No.',
      width: '200px',
      type: 'badge',
      align: 'center',
      sortable: true,
      badgeColor: (val) => {
        // const v = String(val || '').toUpperCase();
        // if (v.includes('-OR-') || v.startsWith('OR')) return 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30';
        // if (v.includes('-CD-') || v.startsWith('CD')) return 'bg-amber-500/20 text-amber-300 border-amber-500/30';
        return 'text-emerald-300 border-emerald-500/0';
      }
    },
    ...journalCustomFields.map((cf): ExcelColumn<any> => {
      const key = cf.field_key || cf.field_name || '';
      const label = cf.label || cf.field_label || key;
      return {
        key: `cf_${key}`,
        header: label,
        width: '160px',
        type: 'text',
        sortable: true,
        hidden:true,
        accessor: (item) => formatCustomFieldText(item.custom_field_values?.[key]),
        render: (_, item) => {
          const val = item.custom_field_values?.[key];
          if (!hasCustomValue(val)) {
            return <span className="text-slate-600">-</span>;
          }
          return <span className="text-xs text-slate-200">{formatCustomFieldText(val)}</span>;
        }
      };
    }),

    
    // {
    //   key: 'voucher_number',
    //   header: 'CD',
    //   width: '150px',
    //   type: 'text',
    //   sortable: true,
    //   render: (val, item) => (
    //     <span className="font-mono text-xs font-semibold text-white-400">
    //       {item.reference_id || val || '-'}
    //     </span>
    //   )
    // },
    { key: 'voucher_desc', header: 'Explanation', width: '270px', type: 'text', sortable: true },
    // {
    //   key: 'account_code',
    //   header: 'Account Code',
    //   width: '250px',
    //   type: 'text',
    //   align: 'center',
    //   sortable: true,
    //   render: (val,item) => {
    //     return(
    //       <>
    //       <span className="font-mono font-bold text-emerald-400">{val}</span>-{item.account_name}
    //       </>
    //     )
    //   }
    // },
    // { key: 'account_name', header: 'Account Title', width: '230px', type: 'text', sortable: true },
    {
      key: 'account_code',
      header: 'Journal Entry',
      width: '230px',
      type: 'text',
      sortable: true,
      render: (val, item) => {
        const text = val || item.account_name || '-';
        return (
          <span className="font-mono text-xs text-emerald-300 font-medium truncate block" title={text}>
            {text} - {item.account_name}
          </span>
        );
      }
    },
    {
      key: 'debit',
      header: 'Debit (₱)',
      width: '140px',
      type: 'currency',
      align: 'right',
      sortable: true,
      render: (val) => Number(val) > 0 ? (
        <span className="font-mono font-medium text-emerald-400">
          ₱{Number(val).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
        </span>
      ) : <span className="text-slate-600">-</span>
    },
    {
      key: 'credit',
      header: 'Credit (₱)',
      width: '140px',
      type: 'currency',
      align: 'right',
      sortable: true,
      render: (val) => Number(val) > 0 ? (
        <span className="font-mono font-medium text-rose-400">
          ₱{Number(val).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
        </span>
      ) : <span className="text-slate-600">-</span>
    },
    // {
    //   key: 'reference_type',
    //   header: 'Origin Module',
    //   width: '140px',
    //   type: 'badge',
    //   align: 'center',
    //   sortable: true,
    //   badgeColor: () => 'bg-slate-800 text-slate-300 border-slate-700'
    // },
    // { key: 'branch_name', header: 'Branch', width: '140px', type: 'text', sortable: true },

  ];

  const handleAddLine = () => {
    setJvForm(prev => ({
      ...prev,
      lines: [
        ...prev.lines,
        {
          account_id: accounts[0]?.id || '',
          debit: 0,
          credit: 0,
          debitText: '0.00',
          creditText: '',
          subsidiary_type: '' as any,
          subsidiary_id: '' as any
        }
      ]
    }));
  };

  const handleRemoveLine = (index: number) => {
    if (jvForm.lines.length <= 2) {
      setErrorMsg('A journal entry must have at least 2 balanced debit and credit lines.');
      return;
    }
    setJvForm(prev => ({
      ...prev,
      lines: prev.lines.filter((_, idx) => idx !== index)
    }));
  };

  const handleLineAmountChange = (
    index: number,
    field: 'debit' | 'credit',
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const inputEl = e.target;
    const rawValue = inputEl.value;
    const selectionStart = inputEl.selectionStart ?? rawValue.length;
    const distFromRight = rawValue.length - selectionStart;

    const { text, num } = parseTypingAmount(rawValue);

    setJvForm(prev => {
      const nextLines = prev.lines.map((line, i) => {
        if (i !== index) return line;
        if (field === 'debit') {
          return {
            ...line,
            debit: num,
            debitText: text,
            ...(num > 0 ? { credit: 0, creditText: '' } : {})
          };
        }
        return {
          ...line,
          credit: num,
          creditText: text,
          ...(num > 0 ? { debit: 0, debitText: '' } : {})
        };
      });
      return { ...prev, lines: nextLines };
    });

    if (typeof window !== 'undefined') {
      window.requestAnimationFrame(() => {
        const nextPos = Math.max(0, text.length - distFromRight);
        try {
          inputEl.setSelectionRange(nextPos, nextPos);
        } catch {
          // Ignore selection errors if input lost focus
        }
      });
    }
  };

  const handleLineAmountBlur = (index: number, field: 'debit' | 'credit') => {
    setJvForm(prev => ({
      ...prev,
      lines: prev.lines.map((line, i) => {
        if (i !== index) return line;
        if (field === 'debit') {
          return { ...line, debitText: formatAccountingInput(line.debit) };
        }
        return { ...line, creditText: formatAccountingInput(line.credit) };
      })
    }));
  };

  const totalDebit = Number(jvForm.lines.reduce((sum, l) => sum + (Number(l.debit) || 0), 0).toFixed(2));
  const totalCredit = Number(jvForm.lines.reduce((sum, l) => sum + (Number(l.credit) || 0), 0).toFixed(2));
  const balanceDiff = Number((totalDebit - totalCredit).toFixed(2));
  const remainingAmount = Math.abs(balanceDiff);
  const remainingSide: 'Debit' | 'Credit' | null =
    balanceDiff > 0 ? 'Credit' : balanceDiff < 0 ? 'Debit' : null;
  const isBalanced = Math.abs(balanceDiff) < 0.01 && totalDebit > 0;

  const handleApplyRemainingBalance = () => {
    if (!remainingSide || remainingAmount <= 0) return;
    setJvForm(prev => {
      const emptyIdx = prev.lines.findIndex(l => (Number(l.debit) || 0) === 0 && (Number(l.credit) || 0) === 0);
      const formatted = formatAccountingInput(remainingAmount);
      if (emptyIdx >= 0) {
        return {
          ...prev,
          lines: prev.lines.map((line, idx) =>
            idx !== emptyIdx
              ? line
              : {
                  ...line,
                  debit: remainingSide === 'Debit' ? remainingAmount : 0,
                  debitText: remainingSide === 'Debit' ? formatted : '',
                  credit: remainingSide === 'Credit' ? remainingAmount : 0,
                  creditText: remainingSide === 'Credit' ? formatted : ''
                }
          )
        };
      }
      return {
        ...prev,
        lines: [
          ...prev.lines,
          {
            account_id: accounts[0]?.id || 'acc_1110',
            debit: remainingSide === 'Debit' ? remainingAmount : 0,
            credit: remainingSide === 'Credit' ? remainingAmount : 0,
            debitText: remainingSide === 'Debit' ? formatted : '',
            creditText: remainingSide === 'Credit' ? formatted : '',
            subsidiary_type: '' as any,
            subsidiary_id: '' as any
          }
        ]
      };
    });
  };

  const detectVoucherType = (entry: JournalEntry): 'JV' | 'OR' | 'CD' => {
    const vType = (entry.voucher_type || '').toUpperCase();
    const vNum = (entry.voucher_number || '').toUpperCase();
    const refType = (entry.reference_type || '').toUpperCase();
    if (vType === 'OR' || vType === 'CRJ' || vNum.includes('-OR-') || vNum.startsWith('OR') || refType === 'CASH_RECEIPT') {
      return 'OR';
    }
    if (vType === 'CD' || vType === 'CDJ' || vNum.includes('-CD-') || vNum.startsWith('CD') || refType === 'CASH_DISBURSEMENT') {
      return 'CD';
    }
    return 'JV';
  };

  const openCreateModal = (type: 'JV' | 'OR' | 'CD') => {
    setErrorMsg(null);
    setEditingJournalId(null);
    setEditingVoucherNumber(null);
    setVoucherTypeToCreate(type);

    let defaultDesc = '';
    let defaultLines = [
      { account_id: accounts[0]?.id || '', debit: 0, credit: 0, debitText: '0.00', creditText: '', subsidiary_type: '' as any, subsidiary_id: '' as any },
      { account_id: accounts[0]?.id || '', debit: 0, credit: 0, debitText: '', creditText: '0.00', subsidiary_type: '' as any, subsidiary_id: '' as any }
    ];

    if (type === 'OR') {
      defaultDesc = 'Cash collection / Member fee deposit';
      defaultLines = [
        { account_id: accounts[0]?.id || '', debit: 0, credit: 0, debitText: '0.00', creditText: '', subsidiary_type: '' as any, subsidiary_id: '' as any },
        { account_id: accounts[0]?.id || '', debit: 0, credit: 0, debitText: '', creditText: '0.00', subsidiary_type: '' as any, subsidiary_id: '' as any }
      ];
    } else if (type === 'CD') {
      defaultDesc = 'Disbursement for branch operational supplies';
      defaultLines = [
        { account_id: 'acc_5220', debit: 0, credit: 0, debitText: '0.00', creditText: '', subsidiary_type: '' as any, subsidiary_id: '' as any },
        { account_id: 'acc_1110', debit: 0, credit: 0, debitText: '', creditText: '0.00', subsidiary_type: '' as any, subsidiary_id: '' as any }
      ];
    }

    const defaultCustomValues: Record<string, any> = {};
    journalCustomFields.forEach(cf => {
      const key = cf.field_key || cf.field_name || '';
      if (key && cf.default_value !== undefined && cf.default_value !== '') {
        defaultCustomValues[key] = cf.default_value;
      }
    });

    setJvForm({
      posting_date: new Date().toISOString().split('T')[0],
      branch_id: selectedBranch !== 'all' ? selectedBranch : (branches[0]?.id || 'branch_tar'),
      description: defaultDesc,
      member_id: '',
      reference_id: '',
      reference_type: '',
      voucher_type: type,
      custom_field_values: defaultCustomValues,
      lines: defaultLines
    });
    setIsCreatingJV(true);
  };

  const openEditModal = (entry: JournalEntry) => {
    if (!canEditJournals) {
      setErrorMsg('Only administrators are permitted to edit journal entries.');
      return;
    }
    if (String(entry.status || '').toLowerCase() === 'reversed') {
      setErrorMsg(`Journal voucher ${entry.voucher_number} has been reversed and cannot be edited.`);
      return;
    }

    setErrorMsg(null);
    const detectedType = detectVoucherType(entry);
    setVoucherTypeToCreate(detectedType);
    setEditingJournalId(entry.id);
    setEditingVoucherNumber(entry.voucher_number || entry.id);

    const existingLines = Array.isArray(entry.lines) ? entry.lines : [];
    const mappedLines = existingLines.map(l => {
      const debit = Number((Number(l.debit) || 0).toFixed(2));
      const credit = Number((Number(l.credit) || 0).toFixed(2));
      return {
        account_id: l.account_id || accounts[0]?.id || 'acc_1110',
        debit,
        credit,
        debitText: formatAccountingInput(debit),
        creditText: formatAccountingInput(credit),
        subsidiary_type: (l.subsidiary_type || '') as any,
        subsidiary_id: (l.subsidiary_id || '') as any
      };
    });

    while (mappedLines.length < 2) {
      mappedLines.push({
        account_id: accounts[0]?.id || 'acc_1110',
        debit: 0,
        credit: 0,
        debitText: '',
        creditText: '',
        subsidiary_type: '' as any,
        subsidiary_id: '' as any
      });
    }

    const fallbackMemberId =
      entry.member_id ||
      existingLines.find(l => l.subsidiary_type === 'Member' && l.subsidiary_id)?.subsidiary_id ||
      '';

    const defaultCustomValues: Record<string, any> = {};
    journalCustomFields.forEach(cf => {
      const key = cf.field_key || cf.field_name || '';
      if (key && cf.default_value !== undefined && cf.default_value !== '') {
        defaultCustomValues[key] = cf.default_value;
      }
    });

    setJvForm({
      posting_date: (entry.posting_date || new Date().toISOString().split('T')[0]).slice(0, 10),
      branch_id: entry.branch_id || (selectedBranch !== 'all' ? selectedBranch : (branches[0]?.id || 'branch_tar')),
      description: entry.description || '',
      member_id: fallbackMemberId,
      reference_id: (entry as any).reference_id || '',
      reference_type: entry.reference_type || '',
      voucher_type: detectedType,
      custom_field_values: {
        ...defaultCustomValues,
        ...(entry.custom_field_values || {})
      },
      lines: mappedLines
    });
    setIsCreatingJV(true);
  };
  const [notice, setNotice] = useState<string | null>(null);
  const [noticeType, setNoticeType] = useState<string | "success">("success");
  const [isDeleteModalActive, setIsDeleteModalActive] = useState<boolean>(false);
  const [isDeleting, setIsDeleting] = useState<boolean>(false);
  const [journalId, setJournalId] = useState<boolean>(false);
  const [referenceId, setReferenceId] = useState<boolean>(false);

  const confirmBatchDelete = async () => {
    setIsBatchDeleting(true);
    setNotice(null);
    try {
      const result = await api.deleteJournalEntries(selectJournalIds);
      if (!result.success) {
        throw new Error(result.message || 'Failed to delete selected journal entries.');
      }

      setNotice(result.message || `Successfully deleted ${selectJournalIds.length} journal entries.`);
      setNoticeType('success');
      setselectJournalIds([]);
      setIsBatchDeleteModalOpen(false);
      await loadJournals();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error));
      setNoticeType('error');
      setIsBatchDeleteModalOpen(false);
    } finally {
      setIsBatchDeleting(false);
    }
  };

  const deleteJournalEntry = async (entry: JournalEntry) => {
    if (!canEditJournals) {
      throw new Error('Only administrators are permitted to delete journal entries.');
    }

    const voucherNumber = entry.voucher_number || entry.id;
    const referenceId = entry.reference_id || entry.voucher_number || entry.id;
    setJournalId(voucherNumber);
    setReferenceId(referenceId);
    setIsDeleteModalActive(true);
    if(!isDeleteModalActive) return;
    
    // if (!window.confirm(`Permanently delete journal entry ${voucherNumber} and all of its lines? This cannot be undone.`)) {
    //   return;
    // }
  };
  const confirm_delete_journal = async() => {
    setErrorMsg(null);
    //success,info,warning,error
    setNoticeType('error');
    try {
      const result = await api.deleteJournalEntry(journalId);
      // setSuccessMsg(result.message || `Journal entry ${journalId} deleted successfully.`);
      setNotice(result.message || `Journal entry ${journalId} deleted successfully.`)
      setTimeout(() => setSuccessMsg(null), 5000);
      setIsLoading(true)
    } catch (error) {
      console.error(error)
      setErrorMsg(error);
    }finally{
      setIsDeleteModalActive(false)
     setTimeout(() => {
        setIsLoading(false);
        setNotice(null)
        setNoticeType('success');
      }, 3000);
     
    }
  }

  const handlePostJV = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingJV) return;
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!jvForm.description.trim()) {
      setErrorMsg('Transaction particulars & description cannot be empty.');
      return;
    }

    if (!isBalanced) {
      setErrorMsg(
        `Debit (${formatPeso(totalDebit)}) must equal Credit (${formatPeso(totalCredit)}). Remaining ${remainingSide || 'variance'}: ${formatPeso(remainingAmount)}.`
      );
      return;
    }

    for (const cf of journalCustomFields) {
      const key = cf.field_key || cf.field_name || '';
      const label = cf.label || cf.field_label || key;
      if ((cf.required || cf.is_required) && !hasCustomValue(jvForm.custom_field_values?.[key])) {
        setErrorMsg(`Custom voucher field "${label}" is required.`);
        return;
      }
    }

    const sanitizedLines = jvForm.lines.map(l => ({
      account_id: l.account_id,
      debit: Number((Number(l.debit) || 0).toFixed(2)),
      credit: Number((Number(l.credit) || 0).toFixed(2)),
      subsidiary_type: jvForm.member_id ? "Member": "gl_subsidiary",
      subsidiary_id: jvForm.member_id || "gl_subsidiary"
    }));
    // console.log(sanitizedLines)
    // return
    setIsSubmittingJV(true);
    try {

      const payload = {
        posting_date: jvForm.posting_date,
        branch_id: jvForm.branch_id,
        description: jvForm.description.trim(),
        member_id: jvForm.member_id || undefined,
        reference_id: jvForm.reference_id?.trim() || undefined,
        reference_type: jvForm.reference_type || undefined,
        voucher_type: voucherTypeToCreate,
        custom_field_values: jvForm.custom_field_values || {},
        lines: sanitizedLines,
        performed_by: currentUser.name
      };

      const label =
        voucherTypeToCreate === 'OR' ? 'Cash Receipt (OR)' :
        voucherTypeToCreate === 'CD' ? 'Cash Disbursement (CDV)' : 'General Journal Voucher (JV)';

      if (editingJournalId) {
        const res = await api.updateJournal(editingJournalId, payload);
        setIsCreatingJV(false);
        setEditingJournalId(null);
        setEditingVoucherNumber(null);
        setSuccessMsg(`${label} ${res.data?.voucher_number || editingVoucherNumber} updated successfully.`);
        setNotice(`${label} ${res.data?.voucher_number || editingVoucherNumber} updated successfully.`);
      } else {
        const res = await api.createManualJournal(payload);
        setIsCreatingJV(false);
        setSuccessMsg(`${label} ${res.data.voucher_number} posted successfully to the General Ledger.`);
        setNotice(`${label} ${res.data.voucher_number} posted successfully to the General Ledger.`);
      }

      setTimeout(() => setSuccessMsg(null), 5000);
      loadJournals();
      window.dispatchEvent(new CustomEvent('coop:data-changed'));
    } catch (err: any) {
      setErrorMsg(err.message || (editingJournalId ? 'Error updating journal entry' : 'Error posting journal entry'));
    } finally {
      setIsSubmittingJV(false);
    }
  };

  const formatMoney = (val: number) =>
    new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(val || 0);

  // Quick stats across all books
  const stats = useMemo(() => {
    let receiptsCount = 0;
    let receiptsSum = 0;
    let disbursementsCount = 0;
    let disbursementsSum = 0;
    let jvCount = 0;

    filteredJournals.forEach(j => {
      const v = (j.voucher_number || '').toUpperCase();
      const t = (j.voucher_type || '').toUpperCase();
      const r = (j.reference_type || '').toUpperCase();

      if (t === 'OR' || v.includes('-OR-') || r.includes('PAYMENT') || r.includes('DEPOSIT') || r.includes('RECEIPT')) {
        receiptsCount++;
        receiptsSum += Number(j.total_debit) || 0;
      } else if (t === 'CD' || v.includes('-CD-') || r.includes('RELEASE') || r.includes('WITHDRAW') || r.includes('EXPENSE')) {
        disbursementsCount++;
        disbursementsSum += Number(j.total_credit) || 0;
      } else {
        jvCount++;
      }
    });

    return { receiptsCount, receiptsSum, disbursementsCount, disbursementsSum, jvCount };
  }, [filteredJournals]);

  const currentSubpageLabel: Record<AccountingTabKey, string> = {
    overview: 'Accounting Overview',
    // reconciliation: 'GL Reconciliation',
    // general_ledger: 'General Ledger',
    general_journal: 'General Journal',
    cash_receipt_journal: 'Cash Receipt Journal (CRJ)',
    cash_disbursement_journal: 'Cash Disbursement Journal (CDJ)',
    voucher_cards: 'Voucher Cards',
    account_report: 'Account Ledger Report',
    mappings: 'GL Mappings',
    cash_banks: 'Cash & Banks',
    // notes: 'Custom Report Builder'
  };
  return (
    <div className="space-y-6">
    {notice && (
          <Notice
            message={notice}
            type={noticeType}
            duration="5000"
            onClose={() => setNotice(null)}
          />
      )}
      {/* Header and Branch / Action Controls */}
      <div className="bg-slate-900 rounded-2xl p-6 border border-slate-800 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-400">
            <span>Cooperative Books of Accounts</span>
            <span>•</span>
            <span className="text-slate-400">{currentSubpageLabel[viewMode] || 'General Ledger'}</span>
          </div>
          <h1 className="text-2xl font-bold text-white tracking-tight mt-1">
            {currentSubpageLabel[viewMode] || 'General Ledger & Cooperative Journals'}
          </h1>
          <p className="text-xs text-slate-400 mt-1 max-w-2xl">
            Complete cooperative accounting suite maintaining the General Ledger, General Journal, Cash Receipt Journal (CRJ), and Cash Disbursement Journal (CDJ) with double-entry balance enforcement.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full xl:w-auto xl:justify-end">
          {/* Action Quick-Buttons for New Cooperative Vouchers */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              id="btn-new-jv"
              onClick={() => openCreateModal('JV')}
            className="flex items-center space-x-1.5 px-3 py-1.5 bg-blue-600/20 hover:bg-blue-600/30 text-blue-300 border border-blue-500/30 rounded-xl text-xs font-semibold cursor-pointer transition"
              // className="flex items-center space-x-1.5 bg-blue-600 hover:bg-blue-500 text-white px-3 py-1.5 rounded-xl text-xs font-semibold shadow transition cursor-pointer"
              title="Post a General Journal Entry (JV)"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>GJ</span>
            </button>
            <button
              id="btn-new-or"
              onClick={() => openCreateModal('OR')}
              className="flex items-center space-x-1.5 px-3 py-1.5 bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/30 rounded-xl text-xs font-semibold cursor-pointer transition"
              // className="flex items-center space-x-1.5 bg-emerald-600 hover:bg-emerald-500 text-white px-3 py-1.5 rounded-xl text-xs font-semibold shadow transition cursor-pointer"
              title="Issue Cash Receipt / Official Receipt (OR)"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>CRJ</span>
            </button>
            <button
              id="btn-new-cdv"
              onClick={() => openCreateModal('CD')}
            className="flex items-center space-x-1.5 px-3 py-1.5 bg-amber-600/20 hover:bg-amber-600/30 text-amber-300 border border-amber-500/30 rounded-xl text-xs font-semibold cursor-pointer transition"
              // className="flex items-center space-x-1.5 bg-amber-600 hover:bg-amber-500 text-white px-3 py-1.5 rounded-xl text-xs font-semibold shadow transition cursor-pointer"
              title="Issue Cash Disbursement Voucher (CDV)"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>CDJ</span>
            </button>
            <div className="relative flex items-center w-full sm:w-auto">
              <Upload className="pointer-events-none absolute left-3 w-3.5 h-3.5 text-slate-400" />
              <select
                id="select-import-voucher-csv"
                value=""
                onChange={(event) => {
                  const selectedType = event.target.value as 'JV' | 'OR' | 'CD';
                  if (!selectedType) return;
                  setImportVoucherType(selectedType);
                  setIsImportModalOpen(true);
                }}
                className="w-full sm:w-auto appearance-none bg-slate-800 hover:bg-slate-750 text-slate-200 border border-slate-700 pl-9 pr-8 py-2 rounded-xl text-xs font-semibold shadow transition cursor-pointer focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
                aria-label="Import vouchers by type"
                title="Select a voucher type to import from CSV"
              >
                <option value="" disabled>Import CSV</option>
                <option value="JV">Import JV</option>
                <option value="OR">Import OR</option>
                <option value="CD">Import CR / CD</option>
              </select>
              <svg
                aria-hidden="true"
                className="pointer-events-none absolute right-3 h-3 w-3 text-slate-400"
                viewBox="0 0 12 12"
                fill="none"
              >
                <path d="M3 4.5L6 7.5L9 4.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>
            {onNavigateToJournalFields && (
              <button
                type="button"
                id="btn-manage-journal-custom-fields"
                onClick={onNavigateToJournalFields}
                className="flex items-center space-x-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 px-3 py-1.5 rounded-xl text-xs font-semibold shadow transition cursor-pointer"
                title="Configure custom fields for Journal Entries and Vouchers"
              >
                <Sliders className="w-3.5 h-3.5 text-emerald-400" />
                <span>Custom Fields</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {successMsg && (
        <div className="p-4 bg-emerald-950/80 border border-emerald-500/50 text-emerald-300 rounded-xl text-xs font-semibold flex items-center space-x-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Manual Entry Modal (General Journal / Cash Receipt / Cash Disbursement) */}
      {isCreatingJV && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-3xl w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-bold text-white flex items-center space-x-2">
                  <span>
                    {editingJournalId ? (
                      <>
                        {voucherTypeToCreate === 'OR' && 'Edit Cash Receipt (Official Receipt)'}
                        {voucherTypeToCreate === 'CD' && 'Edit Cash Disbursement Voucher (CDV)'}
                        {voucherTypeToCreate === 'JV' && 'Edit General Journal Voucher (JV)'}
                      </>
                    ) : (
                      <>
                        {voucherTypeToCreate === 'OR' && 'Record Cash Receipt (Official Receipt)'}
                        {voucherTypeToCreate === 'CD' && 'Record Cash Disbursement Voucher (CDV)'}
                        {voucherTypeToCreate === 'JV' && 'Create Balanced General Journal Voucher (JV)'}
                      </>
                    )}
                  </span>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300">
                    {editingVoucherNumber || voucherTypeToCreate}
                  </span>
                  {editingJournalId && (
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-blue-500/20 text-blue-300 border border-blue-500/30">
                      Admin Edit Mode
                    </span>
                  )}
                </h3>
                <p className="text-xs text-slate-400">
                  {editingJournalId
                    ? 'Update particulars, reference, posting date, or balanced debit/credit line allocations.'
                    : 'Strict double-entry balance enforced. Automatic posting to General Ledger and designated journal book.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setIsCreatingJV(false);
                  setEditingJournalId(null);
                  setEditingVoucherNumber(null);
                }}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {errorMsg && (
              <div className="p-3 bg-rose-950/80 border border-rose-500/50 text-rose-300 rounded-xl text-xs font-semibold flex items-center space-x-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            <form onSubmit={handlePostJV} className="space-y-4">
               
                {!editingJournalId && (
                  <>     
                <p className="hidden lg:inline-block text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 font-semibold border border-emerald-500/30 shrink-0">
                <span>Timestamp: </span>
                {new Date().toLocaleString('en-US', {
                    month: 'long',
                    day: 'numeric',
                    year: 'numeric',
                    hour: 'numeric',
                    minute: '2-digit',
                    hour12: true,
                  }).replace(',', '')}
                  </p>
                  </>
                )}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-xs text-slate-300 font-medium">Voucher Type</label>
                  <select
                    value={voucherTypeToCreate}
                    onChange={e => {
                      const newType = e.target.value as 'JV' | 'OR' | 'CD';
                      setVoucherTypeToCreate(newType);
                      setJvForm(prev => ({ ...prev, voucher_type: newType }));
                    }}
                    className="w-full mt-1 bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white cursor-pointer"
                  >
                    <option value="JV">General Journal Voucher (JV)</option>
                    <option value="OR">Cash Receipt / Official Receipt (OR)</option>
                    <option value="CD">Cash Disbursement Voucher (CDV)</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs text-slate-300 font-medium">Posting Date</label>
                  <input
                    type="date"
                    required
                    value={jvForm.posting_date}
                    onChange={e => setJvForm({ ...jvForm, posting_date: e.target.value })}
                    className="w-full mt-1 bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white"
                  />
                </div>
                
                <div>
                  <label className="text-xs text-slate-300 font-medium">Branch Location</label>
                  <input type="hidden" name="branch_id" value={jvForm.branch_id} />
                  <div className="w-full mt-1 bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-300">
                    {branches.find(branch => branch.id === jvForm.branch_id)?.name || jvForm.branch_id}
                  </div>
                </div>

                {/* Associated Member Selector */}
                <div className="sm:col-span-3 mt-4">
                  <div className="flex items-center justify-between">
                    <label className="text-xs text-slate-300 font-medium">
                      Member / Payee / Payor <span className="text-slate-500 font-normal">(Optional — links to member statement)</span>
                    </label>
                    {jvForm.member_id && !editingJournalId && (
                      <button
                        type="button"
                        onClick={() => {
                          const m = membersList.find(x => x.id === jvForm.member_id);
                          const name = m ? `${m.first_name} ${m.last_name}` : 'Member';
                          setJvForm(prev => ({
                            ...prev,
                            description: `${name} paid membership and share capital`,
                            lines: [
                              { account_id: 'acc_1110', debit: 0, credit: 0, debitText: '0.00', creditText: '', subsidiary_type: 'Cash', subsidiary_id: 'cash_01' },
                              { account_id: 'acc_4210', debit: 0, credit: 0, debitText: '', creditText: '0.00', subsidiary_type: 'Member', subsidiary_id: prev.member_id },
                              { account_id: 'acc_3110', debit: 0, credit: 0, debitText: '', creditText: '0.00', subsidiary_type: 'Member', subsidiary_id: prev.member_id }
                            ]
                          }));
                        }}
                        className="text-[11px] text-emerald-400 hover:text-emerald-300 underline font-medium cursor-pointer"
                      >
                        ⚡ Template: Paid Membership & Share Capital
                      </button>
                    )}
                  </div>
                  <SearchableSelect
                    options={memberSelectOptions}
                    value={jvForm.member_id}
                    onChange={mId => {
                      const m = membersList.find(x => x.id === mId);
                      setJvForm(prev => ({
                        ...prev,
                        member_id: mId,
                        description:
                          !editingJournalId && !prev.description.trim() && mId
                            ? `${m?.first_name} ${m?.last_name} transaction`
                            : prev.description
                      }));
                    }}
                    placeholder="Search member name or ID..."
                    searchPlaceholder="Filter members by name, ID, branch..."
                    alwaysShowSearch={true}
                    minOptionsForSearch={6}
                    clearable={true}
                  />
                </div>

                <div className="sm:col-span-3">
                  <label className="text-xs text-slate-300 font-medium flex items-center mt-3 mb-1">
                    {voucherTypeToCreate} Number <span className="text-slate-400/50 flex items-center gap-2 ml-2"><DatabaseBackupIcon className="w-3 h-3 text-yellow-400"/> (Reference ID)</span>
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. OR-2026-0089, CHK-99021, INV-2026-10"
                    value={jvForm.reference_id}
                    onChange={e => setJvForm({ ...jvForm, reference_id: e.target.value })}
                    className="w-full mt-1 bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white placeholder-slate-500 font-mono"
                  />
                </div>

                <div className="sm:col-span-3">
                  <label className="text-xs text-slate-300 font-medium">Transaction Particulars & Description</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Juan dela Cruz share capital deposit or office supplies payment"
                    value={jvForm.description}
                    onChange={e => setJvForm({ ...jvForm, description: e.target.value })}
                    className="w-full mt-1 bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white"
                  />
                </div>
              </div>

              {/* Dynamic Journal Entry Custom Fields */}
              {journalCustomFields.length > 0 && (
                <div className="pt-3 border-t border-slate-800 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-emerald-400 flex items-center space-x-1.5">
                      <Sliders className="w-3.5 h-3.5" />
                      <span>Custom Voucher Attributes</span>
                    </span>
                    {onNavigateToJournalFields && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsCreatingJV(false);
                          onNavigateToJournalFields();
                        }}
                        className="text-[11px] text-emerald-400 hover:underline font-medium cursor-pointer"
                      >
                        Manage Journal Fields
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {journalCustomFields.map(cf => {
                      const key = cf.field_key || cf.field_name || '';
                      const label = cf.label || cf.field_label || key;
                      const isRequired = Boolean(cf.required || cf.is_required);
                      const fieldType = cf.field_type;
                      const val = jvForm.custom_field_values?.[key] ?? '';
                      const opts = parseFieldOptions(cf.options);
                      const isFile = ['file', 'image', 'document', 'pdf'].includes(String(fieldType).toLowerCase());

                      return (
                        <div key={cf.id} className={isFile ? 'sm:col-span-2' : ''}>
                          <label className="text-xs text-slate-300 font-medium block mb-1">
                            {label}
                            {isRequired && <span className="text-rose-400 ml-1">*</span>}
                          </label>
                          {isFile ? (
                            <CustomFileUploadField
                              label={label}
                              fieldType={fieldType}
                              required={isRequired}
                              value={val}
                              onChange={nextVal =>
                                setJvForm(prev => ({
                                  ...prev,
                                  custom_field_values: {
                                    ...prev.custom_field_values,
                                    [key]: nextVal
                                  }
                                }))
                              }
                            />
                          ) : fieldType === 'Dropdown' ? (
                            <select
                              value={typeof val === 'string' ? val : ''}
                              onChange={e =>
                                setJvForm(prev => ({
                                  ...prev,
                                  custom_field_values: {
                                    ...prev.custom_field_values,
                                    [key]: e.target.value
                                  }
                                }))
                              }
                              className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white cursor-pointer"
                            >
                              <option value="">Select option...</option>
                              {opts.map(opt => (
                                <option key={opt} value={opt}>
                                  {opt}
                                </option>
                              ))}
                            </select>
                          ) : fieldType === 'Date' ? (
                            <input
                              type="date"
                              value={typeof val === 'string' ? val : ''}
                              onChange={e =>
                                setJvForm(prev => ({
                                  ...prev,
                                  custom_field_values: {
                                    ...prev.custom_field_values,
                                    [key]: e.target.value
                                  }
                                }))
                              }
                              className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white"
                            />
                          ) : (
                            <input
                              type={fieldType === 'Number' || fieldType === 'Currency' ? 'number' : fieldType === 'Email' ? 'email' : 'text'}
                              step={fieldType === 'Currency' || fieldType === 'Number' ? 'any' : undefined}
                              placeholder={cf.default_value ? `${cf.default_value}` : `Enter ${label}...`}
                              value={typeof val === 'object' ? '' : String(val ?? '')}
                              onChange={e =>
                                setJvForm(prev => ({
                                  ...prev,
                                  custom_field_values: {
                                    ...prev.custom_field_values,
                                    [key]: e.target.value
                                  }
                                }))
                              }
                              className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white placeholder-slate-500"
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Journal Lines Table */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-400">Debits & Credits</span>
                  <button
                    type="button"
                    onClick={handleAddLine}
                    className="text-xs text-emerald-400 hover:text-emerald-300 font-semibold cursor-pointer"
                  >
                    + Add Accounting Line
                  </button>
                </div>

                <div className="hidden sm:flex items-center space-x-2 px-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  <div className="flex-1">GL Account Title</div>
                  <div className="w-36 text-right pr-2 text-emerald-400">Debit (₱)</div>
                  <div className="w-36 text-right pr-2 text-blue-400">Credit (₱)</div>
                  <div className="w-6" />
                </div>

                <div className="space-y-2">
                  {jvForm.lines.map((line, idx) => (
                    <div key={idx} className="flex flex-col sm:flex-row sm:items-center gap-2 bg-slate-800/80 p-2 rounded-xl border border-slate-700">
                      <div className="flex-1 min-w-[200px]">
                        <SearchableSelect
                          options={accountOptions}
                          value={line.account_id}
                          onChange={accId => {
                            const copy = [...jvForm.lines];
                            copy[idx].account_id = accId;
                            setJvForm({ ...jvForm, lines: copy });
                          }}
                          placeholder="Select GL account..."
                          searchPlaceholder="Search by code, name, or GL type (Asset, Expense, etc.)..."
                          showGLTypeBadge={true}
                          minOptionsForSearch={6}
                        />
                      </div>
                      <div className="flex items-center space-x-2">
                        <div className="relative w-36">
                          <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] font-mono text-emerald-400/80">
                            ₱
                          </span>
                          <input
                            type="text"
                            inputMode="decimal"
                            aria-label={`Line ${idx + 1} Debit`}
                            placeholder="0.00"
                            value={line.debitText}
                            onChange={e => handleLineAmountChange(idx, 'debit', e)}
                            onBlur={() => handleLineAmountBlur(idx, 'debit')}
                            onKeyDown={e => {
                              if (['-', '+', 'e', 'E'].includes(e.key)) e.preventDefault();
                            }}
                            className="w-full bg-slate-900 border border-slate-700 rounded-lg pl-6 pr-2.5 py-1.5 text-xs text-white text-right font-mono tabular-nums focus:outline-none focus:border-emerald-500"
                          />
                        </div>
                        <div className="relative w-36">
                          <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] font-mono text-blue-400/80">
                            ₱
                          </span>
                          <input
                            type="text"
                            inputMode="decimal"
                            aria-label={`Line ${idx + 1} Credit`}
                            placeholder="0.00"
                            value={line.creditText}
                            onChange={e => handleLineAmountChange(idx, 'credit', e)}
                            onBlur={() => handleLineAmountBlur(idx, 'credit')}
                            onKeyDown={e => {
                              if (['-', '+', 'e', 'E'].includes(e.key)) e.preventDefault();
                            }}
                            className="w-full bg-slate-900 border border-slate-700 rounded-lg pl-6 pr-2.5 py-1.5 text-xs text-white text-right font-mono tabular-nums focus:outline-none focus:border-blue-500"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveLine(idx)}
                          title="Remove accounting line"
                          className="p-1 text-slate-500 hover:text-rose-400 cursor-pointer shrink-0"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Balances summary & Remaining Balance Hint */}
                <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 space-y-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      Total Debit:{' '}
                      <strong className="text-emerald-400 font-mono tabular-nums">
                        {formatPeso(totalDebit)}
                      </strong>
                    </div>
                    <div>
                      Total Credit:{' '}
                      <strong className="text-blue-400 font-mono tabular-nums">
                        {formatPeso(totalCredit)}
                      </strong>
                    </div>
                    <div>
                      Remaining Balance:{' '}
                      <strong
                        className={`font-mono tabular-nums ${
                          isBalanced
                            ? 'text-emerald-400 font-bold'
                            : remainingAmount > 0
                            ? 'text-amber-400 font-bold'
                            : 'text-slate-400 font-semibold'
                        }`}
                      >
                        {formatPeso(remainingAmount)}
                      </strong>
                    </div>
                    <div>
                      Balance Status:{' '}
                      <strong className={isBalanced ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'}>
                        {isBalanced ? '✓ EQUAL & BALANCED' : '⚠ UNBALANCED'}
                      </strong>
                    </div>
                  </div>

                  {/* Actionable Remaining Balance Hint Strip */}
                  <div
                    className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg border text-[11px] font-medium ${
                      isBalanced
                        ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                        : remainingSide
                        ? 'bg-amber-500/10 border-amber-500/30 text-amber-300'
                        : 'bg-slate-900 border-slate-800 text-slate-400'
                    }`}
                  >
                    <div className="flex items-center space-x-2">
                      {isBalanced ? (
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-400" />
                      ) : (
                        <AlertCircle className="w-3.5 h-3.5 shrink-0 text-amber-400" />
                      )}
                      <span>
                        {isBalanced
                          ? 'Double-entry balanced: Debits equal Credits (₱0.00 remaining).'
                          : remainingSide === 'Credit'
                          ? `Remaining balance hint: Add ${formatPeso(remainingAmount)} to Credit to balance this voucher.`
                          : remainingSide === 'Debit'
                          ? `Remaining balance hint: Add ${formatPeso(remainingAmount)} to Debit to balance this voucher.`
                          : 'Enter Debit and Credit amounts above to balance this voucher.'}
                      </span>
                    </div>
                    {!isBalanced && remainingSide && remainingAmount > 0 && (
                      <button
                        type="button"
                        onClick={handleApplyRemainingBalance}
                        className="px-2.5 py-1 rounded-md bg-amber-600 hover:bg-amber-500 text-white text-[11px] font-semibold transition cursor-pointer shrink-0"
                      >
                        Auto-fill {remainingSide} {formatPeso(remainingAmount)}
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex justify-end space-x-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setIsCreatingJV(false);
                    setEditingJournalId(null);
                    setEditingVoucherNumber(null);
                  }}
                  className="px-4 py-2 bg-slate-800 text-slate-300 text-xs rounded-xl cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  id="btn-post-journal-voucher"
                  type="submit"
                  disabled={!isBalanced || isSubmittingJV}
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-semibold rounded-xl cursor-pointer shadow"
                >
                  {isSubmittingJV
                    ? editingJournalId
                      ? 'Saving Changes...'
                      : 'Posting...'
                    : editingJournalId
                    ? 'Save Journal Changes'
                    : 'Post to Cooperative Ledger'}
                </button>
              </div>
              
            </form>
          </div>
        </div>
      )}

      {/* Main View Area Routing Based on viewMode */}
      {viewMode === 'overview' && (
        <AccountingOverviewDashboard
          accounts={accounts}
          journals={journals}
          branches={branches}
          selectedBranch={selectedBranch}
          onNavigateToTab={(tab) => navigateToView(tab)}
          onNewVoucher={(type) => openCreateModal(type)}
        />
      )}

      {/* {viewMode === 'reconciliation' && (
        <GLReconciliationView
          branches={branches}
          selectedBranch={selectedBranch}
          onSelectBranch={(id) => {
            setSelectedBranch(id);
            if (onSelectBranch) onSelectBranch(id);
          }}
          onNavigateToTab={(tab) => navigateToView(tab)}
        />
      )} */}

      {viewMode === 'general_ledger' && (
        <ExcelGridTable
          title="General Ledger (GL)"
          subtitle="Comprehensive itemized general ledger lines recording all debits and credits across all cooperative accounts, departments, and branch locations."
          exportFileName="general_ledger_cda"
          data={flattenedLedgerLines}
          columns={generalLedgerCols}
          onRowEdit={
            canEditJournals
              ? (row: any) => {
                  const parent = journals.find(j => j.id === row.journal_entry_id);
                  if (parent) openEditModal(parent);
                }
              : undefined
          }
          defaultSortKey="posting_date"
          defaultSortDir="desc"
        />
      )}

      {viewMode === 'general_journal' && (
        <ExcelGridTable
          title="General Journal (GJ)"
          subtitle="Chronological book of original entry recording all adjusting entries, opening balances, non-cash transactions, and double-entry journal vouchers."
          exportFileName="general_journal_cda"
          data={flattenedLedgerLines}
          columns={generalJournalCols}
          onRowClick={(row) => {
            const parent = journals.find(j => j.id === row.journal_entry_id);
            if (parent) setViewingVoucher(parent);
          }}
          onRowEdit={canEditJournals ? (row) => {
            const parent = journals.find(j => j.id === row.journal_entry_id);
            if (parent) openEditModal(parent);
          } : undefined}
          onRowDelete={canEditJournals ? (row) => {
            const parent = journals.find(j => j.id === row.journal_entry_id);
            if (parent) void deleteJournalEntry(parent);
          } : undefined}
          defaultSortKey="posting_date"
          defaultSortDir="desc"
        />
      )}

      {viewMode === 'cash_receipt_journal' && (
        <ExcelGridTable
          title="Cash Receipt Journal (CRJ)"
          subtitle="Specialized cooperative book of original entry recording all cash, check, and digital collections, loan repayments, capital build-up, and fee income."
          exportFileName="cash_receipt_journal_cda"
          data={cashReceiptLedgerLines}
          columns={cashReceiptCols}
          defaultSortKey="posting_date"
          defaultSortDir="desc"
          onRowClick={(row) => {
            const parent = journals.find(j => j.id === row.journal_entry_id);
            if (parent) setViewingVoucher(parent);
          }}
          onRowEdit={canEditJournals ? (row) => {
            const parent = journals.find(j => j.id === row.journal_entry_id);
            if (parent) openEditModal(parent);
          } : undefined}
        />
        //  <CashReceiptJournal
        //     journals={journals}
        //     branches={branches}
        //     accounts={accounts}
        //     customFields={journalCustomFields}
        //     selectedBranch={selectedBranch}
        //     onSelectBranch={handleBranchChange}
        //     onNewReceipt={() => openCreateModal('OR')}
        //     onViewVoucher={(item) => setViewingVoucher(item)}
        //     onEditJournal={canEditJournals ? (item) => openEditModal(item) : undefined}
        //   />
        // )}
       )}
   

      {viewMode === 'cash_disbursement_journal' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-xs text-slate-300">
              <Calendar className="w-4 h-4 text-amber-400" />
              <span>CDJ date:</span>
              <input
                type="date"
                value={cdjDateFilter}
                onChange={event => setCdjDateFilter(event.target.value)}
                className="bg-slate-950 text-xs text-slate-200 px-3 py-1.5 rounded-xl border border-slate-800"
              />
              {cdjDateFilter && (
                <button
                  type="button"
                  onClick={() => setCdjDateFilter('')}
                  className="text-[10px] text-slate-400 hover:text-white"
                >
                  Clear
                </button>
              )}
            </label>
            <button
              type="button"
              onClick={() => openCreateModal('CD')}
              className="flex items-center gap-1.5 bg-amber-600 hover:bg-amber-500 text-white px-3.5 py-1.5 rounded-xl text-xs font-semibold shadow transition"
            >
              <Plus className="w-4 h-4" />
              <span>New Cash Disbursement (CDV)</span>
            </button>
          </div>
          <ExcelGridTable
            title="Cash Disbursement Journal (CDJ)"
            subtitle="Specialized cooperative book of original entry recording all cash payouts, bank transfers, loan releases, member withdrawals, and vendor disbursements."
            exportFileName="cash_disbursement_journal_cda"
            data={cashDisbursementLedgerLines}
            columns={cashDisbursementCols}
            defaultSortKey="posting_date"
            defaultSortDir="desc"
            onRowClick={(row) => {
              const parent = journals.find(j => j.id === row.journal_entry_id);
              if (parent) setViewingVoucher(parent);
            }}
            onRowEdit={canEditJournals ? (row) => {
              const parent = journals.find(j => j.id === row.journal_entry_id);
              if (parent) openEditModal(parent);
            } : undefined}
          />
        </div>
      )}

      {viewMode === 'voucher_cards' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between text-xs text-slate-400 px-1">
            <span>Displaying {filteredJournals.length} cooperative voucher records</span>
            <span>Vouchers: General Journal (JV), Cash Receipt (OR), Cash Disbursement (CDV)</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredJournals.map(j => {
              const vNum = (j.voucher_number || '').toUpperCase();
              const vType = (j.voucher_type || '').toUpperCase();
              const isOR = vType === 'OR' || vNum.includes('-OR-') || vNum.startsWith('OR');
              const isCD = vType === 'CD' || vNum.includes('-CD-') || vNum.startsWith('CD');
              const isReversed = String(j.status || '').toLowerCase() === 'reversed';

              const borderBadge =
                isOR ? 'border-emerald-500/40 bg-emerald-950/20' :
                isCD ? 'border-amber-500/40 bg-amber-950/20' : 'border-blue-500/30 bg-slate-900';

              const voucherLabel =
                isOR ? 'Cash Receipt / OR' :
                isCD ? 'Cash Disbursement (CDV)' : 'General Journal Voucher (JV)';

              const cardCustomItems = (() => {
                const values = j.custom_field_values || {};
                const configuredKeys = new Set<string>();
                const items: Array<{ key: string; label: string; value: any }> = [];

                journalCustomFields.forEach(cf => {
                  const k = cf.field_key || cf.field_name || '';
                  if (!k) return;
                  configuredKeys.add(k);
                  if (hasCustomValue(values[k])) {
                    items.push({ key: k, label: cf.label || cf.field_label || k, value: values[k] });
                  }
                });

                Object.entries(values).forEach(([k, v]) => {
                  if (!configuredKeys.has(k) && hasCustomValue(v)) {
                    items.push({ key: k, label: k.replace(/_/g, ' '), value: v });
                  }
                });

                return items;
              })();

              return (
                <div key={j.id} className={`rounded-2xl p-5 border shadow-sm space-y-3 ${borderBadge}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center space-x-2">
                      <span className="font-mono font-bold text-sm text-emerald-400">{j.voucher_number}</span>
                      <span className={`text-[10px] px-2 py-0.5 rounded font-semibold uppercase ${
                        isOR ? 'bg-emerald-500/20 text-emerald-300' :
                        isCD ? 'bg-amber-500/20 text-amber-300' : 'bg-blue-500/20 text-blue-300'
                      }`}>
                        {voucherLabel}
                      </span>
                    </div>
                    <div className="flex items-center space-x-2">
                      <span className="text-xs font-bold text-white font-mono">
                        {formatMoney(j.total_debit)}
                      </span>
                      <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-400 font-semibold">
                        {j.status}
                      </span>
                      <button
                        type="button"
                        onClick={() => setViewingVoucher(j)}
                        className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-lg bg-slate-800 text-slate-200 border border-slate-700 hover:bg-slate-700 text-[11px] font-semibold transition cursor-pointer"
                        title="View voucher details & custom fields"
                      >
                        <Eye className="w-3 h-3 text-emerald-400" />
                        <span>Details</span>
                      </button>
                      {canEditJournals && !isReversed && (
                        <button
                          type="button"
                          onClick={() => openEditModal(j)}
                          className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-lg bg-blue-500/15 text-blue-300 border border-blue-500/30 hover:bg-blue-600 hover:text-white text-[11px] font-semibold transition cursor-pointer"
                          title="Edit journal voucher"
                        >
                          <Pencil className="w-3 h-3" />
                          <span>Edit</span>
                        </button>
                      )}
                    </div>
                  </div>

                  <p className="text-xs text-slate-300">{j.description}</p>

                  {/* Custom Field Values Summary on Voucher Card */}
                  {cardCustomItems.length > 0 && (
                    <div className="p-2.5 rounded-xl bg-slate-950/70 border border-slate-800/80 grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {cardCustomItems.map(item => (
                        <div key={item.key} className="text-[11px] flex items-center justify-between gap-2 bg-slate-900/70 px-2.5 py-1 rounded-lg border border-slate-800">
                          <span className="text-slate-400 font-medium truncate">{item.label}:</span>
                          <span className="text-emerald-300 font-mono font-semibold truncate">
                            {formatCustomFieldText(item.value)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Lines preview */}
                  <div className="overflow-x-auto border-t border-slate-800/80 pt-2">
                    <table className="w-full text-left text-xs text-slate-300">
                      <thead className="text-[10px] text-slate-500 uppercase font-semibold">
                        <tr>
                          <th className="py-1 px-2">Account Title</th>
                          <th className="py-1 px-2 text-right">Debit (₱)</th>
                          <th className="py-1 px-2 text-right">Credit (₱)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/60 font-mono">
                        {j.lines?.map(l => (
                          <tr key={l.id}>
                            <td className="py-1 px-2">
                              <span className="text-slate-400 mr-2">{l.account_code}</span>
                              <span className="text-slate-200 font-sans">{l.account_name}</span>
                            </td>
                            <td className="py-1 px-2 text-right text-emerald-400 font-medium">
                              {l.debit > 0 ? formatMoney(l.debit) : '-'}
                            </td>
                            <td className="py-1 px-2 text-right text-blue-400 font-medium">
                              {l.credit > 0 ? formatMoney(l.credit) : '-'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-slate-800 text-[11px] text-slate-500">
                    <span>Officer: {j.created_by}</span>
                    <span>Date: {j.posting_date}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {viewMode === 'account_report' && (
        <AccountLedgerReport
          accounts={accounts}
          journals={journals}
          branches={branches}
          selectedBranch={selectedBranch}
          members={propMembers && propMembers.length > 0 ? propMembers : membersList}
          selectedAccountId={initialAccountId || ''}
          onSelectAccount={(id) => navigateToView('account_report', id)}
        />
      )}

      {viewMode === 'mappings' && (
        <AccountingMappingsView
          mappings={mappings}
          accounts={accounts}
          currentUser={currentUser}
          onRefresh={() => {
            loadMappings();
            loadJournals();
          }}
          showNotice={(type, msg) => {
            if (type === 'success') {
              setSuccessMsg(msg);
              setTimeout(() => setSuccessMsg(null), 5000);
            } else {
              setErrorMsg(msg);
            }
          }}
        />
      )}

      {viewMode === 'cash_banks' && (
        <CashAccountsConfigView
          accounts={accounts}
          branches={branches}
          currentUser={currentUser}
          onRefresh={() => {
            loadJournals();
          }}
          showNotice={(type, msg) => {
            if (type === 'success') {
              setSuccessMsg(msg);
              setTimeout(() => setSuccessMsg(null), 5000);
            } else {
              setErrorMsg(msg);
            }
          }}
        />
      )}
      {isImportModalOpen && (
        <JournalEntryImportModal
          isOpen={isImportModalOpen}
          importVoucherType={importVoucherType}
          onClose={() => setIsImportModalOpen(false)}
          accounts={accounts}
          branches={branches}
          members={propMembers && propMembers.length > 0 ? propMembers : membersList}
          customFields={journalCustomFields}
          selectedBranchId={selectedBranch}
          currentUser={currentUser}
          onImportSuccess={(result) => {
            setSuccessMsg(result.message || `Imported ${result.inserted} journal voucher(s).`);
            setTimeout(() => setSuccessMsg(null), 6000);
            loadJournals();
            window.dispatchEvent(new CustomEvent('coop:data-changed'));
          }}
        />
      )}
      {/* Notes Page */}
      {/* {viewMode === 'notes' &&(
        <CustomReport accounts={accounts} branchId={selectedBranch} />
      )} */}

      {/* Journal Voucher Detail Modal (Displays Header, Lines, and Custom Fields) */}
      {viewingVoucher && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-2xl w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto shadow-2xl">
            <div className="flex items-start justify-between border-b border-slate-800 pb-3">
              <div>
                <div className="flex items-center space-x-2">
                  <span className="font-mono font-bold text-base text-emerald-400">
                    {viewingVoucher.voucher_number}
                  </span>
                  <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-semibold uppercase">
                    {viewingVoucher.status || 'Posted'}
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-1">{viewingVoucher.description}</p>
              </div>
              <button
                type="button"
                onClick={() => setViewingVoucher(null)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs bg-slate-950/70 p-3.5 rounded-xl border border-slate-800">
              <div>
                <span className="text-[10px] uppercase text-slate-500 block">Posting Date</span>
                <span className="font-mono text-slate-200">{viewingVoucher.posting_date}</span>
              </div>
              <div>
                <span className="text-[10px] uppercase text-slate-500 block">Reference ID</span>
                <span className="font-mono text-amber-400">{(viewingVoucher as any).reference_id || viewingVoucher.voucher_number || '-'}</span>
              </div>
              <div>
                <span className="text-[10px] uppercase text-slate-500 block">Branch</span>
                <span className="text-slate-200">
                  {branches.find(b => b.id === viewingVoucher.branch_id)?.name || viewingVoucher.branch_name || 'Main Branch'}
                </span>
              </div>
              <div>
                <span className="text-[10px] uppercase text-slate-500 block">Module / Stream</span>
                <span className="text-slate-200">{viewingVoucher.reference_type || 'Manual JV'}</span>
              </div>
              <div>
                <span className="text-[10px] uppercase text-slate-500 block">Prepared By</span>
                <span className="text-slate-200">{viewingVoucher.created_by || 'System'}</span>
              </div>
              <div>
                <span className="text-[10px] uppercase text-slate-500 block">Total Amount</span>
                <span className="font-mono font-bold text-emerald-400">{formatMoney(viewingVoucher.total_debit)}</span>
              </div>
            </div>

            {/* Custom Voucher Attributes inside Voucher Detail Modal */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-emerald-400 flex items-center space-x-1.5">
                  <Sliders className="w-3.5 h-3.5" />
                  <span>Custom Voucher Attributes</span>
                </span>
                {onNavigateToJournalFields && (
                  <button
                    type="button"
                    onClick={() => {
                      setViewingVoucher(null);
                      onNavigateToJournalFields();
                    }}
                    className="text-[11px] text-emerald-400 hover:underline font-medium cursor-pointer"
                  >
                    Configure Fields
                  </button>
                )}
              </div>

              {(() => {
                const values = viewingVoucher.custom_field_values || {};
                const configuredKeys = new Set<string>();
                const rows: Array<{ key: string; label: string; value: any }> = [];

                journalCustomFields.forEach(cf => {
                  const k = cf.field_key || cf.field_name || '';
                  if (!k) return;
                  configuredKeys.add(k);
                  rows.push({
                    key: k,
                    label: cf.label || cf.field_label || k,
                    value: values[k]
                  });
                });

                Object.entries(values).forEach(([k, v]) => {
                  if (!configuredKeys.has(k) && hasCustomValue(v)) {
                    rows.push({ key: k, label: k.replace(/_/g, ' '), value: v });
                  }
                });

                if (rows.length === 0) {
                  return (
                    <div className="p-3 rounded-xl border border-dashed border-slate-800 text-xs text-slate-400">
                      No Journal Entry custom fields configured or recorded for this voucher.
                    </div>
                  );
                }

                return (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {rows.map(row => {
                      const val = row.value;
                      const isObj = val && typeof val === 'object';
                      const fileHref = isObj ? (val.dataUrl || val.url || (val.path ? `/api${val.path}` : '')) : '';

                      return (
                        <div key={row.key} className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
                          <span className="text-[10px] uppercase tracking-wider text-slate-400 block">
                            {row.label}
                          </span>
                          {!hasCustomValue(val) ? (
                            <span className="text-xs text-slate-500 italic">Not provided</span>
                          ) : isObj && fileHref ? (
                            <a
                              href={fileHref}
                              download={val.name || val.fileName || row.key}
                              className="inline-flex items-center space-x-1.5 text-xs text-emerald-400 hover:underline font-medium"
                            >
                              <Paperclip className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate">{formatCustomFieldText(val)}</span>
                              <ExternalLink className="w-3 h-3 shrink-0" />
                            </a>
                          ) : (
                            <span className="text-xs font-medium text-white break-words block">
                              {formatCustomFieldText(val)}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
            </div>

            {/* Accounting Lines */}
            <div className="overflow-x-auto border border-slate-800 rounded-xl">
              <table className="w-full text-left text-xs text-slate-300">
                <thead className="bg-slate-950 text-[10px] text-slate-400 uppercase font-semibold">
                  <tr>
                    <th className="py-2 px-3">Account Code &amp; Title</th>
                    <th className="py-2 px-3 text-right">Debit (₱)</th>
                    <th className="py-2 px-3 text-right">Credit (₱)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800 font-mono">
                  {viewingVoucher.lines?.map(l => (
                    <tr key={l.id}>
                      <td className="py-2 px-3">
                        <span className="text-emerald-400 mr-2">{l.account_code}</span>
                        <span className="text-slate-200 font-sans">{l.account_name}</span>
                      </td>
                      <td className="py-2 px-3 text-right text-emerald-400 font-medium">
                        {Number(l.debit) > 0 ? formatMoney(Number(l.debit)) : '-'}
                      </td>
                      <td className="py-2 px-3 text-right text-blue-400 font-medium">
                        {Number(l.credit) > 0 ? formatMoney(Number(l.credit)) : '-'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex justify-end space-x-2 pt-3 border-t border-slate-800">
              {canEditJournals && String(viewingVoucher.status || '').toLowerCase() !== 'reversed' && (
                <button
                  type="button"
                  onClick={() => {
                    const target = viewingVoucher;
                    setViewingVoucher(null);
                    openEditModal(target);
                  }}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold rounded-xl cursor-pointer inline-flex items-center space-x-1.5"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>Edit Voucher</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setViewingVoucher(null)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs rounded-xl cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
        
      )}
        {/* delete confirmation */}
      <>
        

        <ConfirmationModal
          isOpen={isDeleteModalActive}
          title="Delete Journal"
          message={`Are you sure you want to delete entire ${referenceId} entry ? This action cannot be easily undone.`}
          confirmText="Delete Journal"
          type="danger"
          loading={isDeleting}
          onConfirm={confirm_delete_journal}
          onCancel={() => setIsDeleteModalActive(false)}
        />
        <ConfirmationModal
          isOpen={isBatchDeleteModalOpen}
          title="Delete Selected Journals"
          message={`Are you sure you want to permanently delete selected journal ${selectJournalIds.length === 1 ? 'entry' : 'entries'}? This action cannot be easily undone.`}
          confirmText="Delete Selected"
          type="danger"
          loading={isBatchDeleting}
          onConfirm={confirmBatchDelete}
          onCancel={() => setIsBatchDeleteModalOpen(false)}
        />
      </>
    </div>
  );
};
