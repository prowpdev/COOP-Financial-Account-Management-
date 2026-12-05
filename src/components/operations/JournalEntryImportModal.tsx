import React, { useState, useMemo, useRef } from 'react';
import {
  Upload,
  FileSpreadsheet,
  FileText,
  X,
  Check,
  AlertCircle,
  Download,
  Info,
  CheckCircle2,
  RefreshCw,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Scale,
  Filter
} from 'lucide-react';
import { Account, Branch, Member, User } from '../../types';
import { api } from '../../services/api';

export interface JournalEntryImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  accounts: Account[];
  branches: Branch[];
  members: Member[];
  selectedBranchId?: string;
  currentUser: User;
  onImportSuccess: (result: { count: number; inserted: number; skipped: number; message: string }) => void;
}

interface ParsedCsvLine {
  rowNumber: number;
  voucher_number: string;
  voucher_type: 'JV' | 'OR' | 'CD';
  posting_date: string;
  branch_key: string;
  description: string;
  member_key: string;
  reference_id: string;
  account_code: string;
  resolvedAccount?: Account;
  resolvedMember?: Member;
  debit: number;
  credit: number;
  subsidiary_type: string;
  subsidiary_id: string;
  line_error?: string;
}

interface GroupedVoucherPreview {
  groupKey: string;
  voucher_number?: string;
  voucher_type: 'JV' | 'OR' | 'CD';
  posting_date: string;
  branch_id: string;
  branch_name: string;
  description: string;
  member_id?: string;
  member_label?: string;
  reference_id?: string;
  lines: ParsedCsvLine[];
  totalDebit: number;
  totalCredit: number;
  variance: number;
  isValid: boolean;
  errors: string[];
}

const SAMPLE_JOURNAL_CSV_ROWS = [
  [
    'voucher_number',
    'voucher_type',
    'posting_date',
    'branch',
    'description',
    'account_code',
    'debit',
    'credit',
    'member_no',
    'reference_id',
    'subsidiary_type',
    'subsidiary_id'
  ],
  [
    'IMP-JV-2026-001',
    'JV',
    new Date().toISOString().split('T')[0],
    '',
    'Office supplies and printing expenses accrual',
    '5210',
    '1250.00',
    '0.00',
    '',
    'INV-9001',
    '',
    ''
  ],
  [
    'IMP-JV-2026-001',
    'JV',
    new Date().toISOString().split('T')[0],
    '',
    'Office supplies and printing expenses accrual',
    '1110',
    '0.00',
    '1250.00',
    '',
    'INV-9001',
    '',
    ''
  ],
  [
    'IMP-OR-2026-001',
    'OR',
    new Date().toISOString().split('T')[0],
    '',
    'Member miscellaneous service fee receipt',
    '1110',
    '500.00',
    '0.00',
    '',
    'OR-9001',
    '',
    ''
  ],
  [
    'IMP-OR-2026-001',
    'OR',
    new Date().toISOString().split('T')[0],
    '',
    'Member miscellaneous service fee receipt',
    '4210',
    '0.00',
    '500.00',
    '',
    'OR-9001',
    '',
    ''
  ]
];

export const JournalEntryImportModal: React.FC<JournalEntryImportModalProps> = ({
  isOpen,
  onClose,
  accounts,
  branches,
  members,
  selectedBranchId,
  currentUser,
  onImportSuccess
}) => {
  const [file, setFile] = useState<File | null>(null);
  const [csvRawText, setCsvRawText] = useState<string>('');
  const [showPasteText, setShowPasteText] = useState<boolean>(false);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [defaultBranchId, setDefaultBranchId] = useState<string>(
    selectedBranchId && selectedBranchId !== 'all' ? selectedBranchId : (branches[0]?.id || 'branch_tar')
  );
  const [filterStatus, setFilterStatus] = useState<'all' | 'valid' | 'error'>('all');
  const [expandedVouchers, setExpandedVouchers] = useState<Set<string>>(new Set());
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [importResult, setImportResult] = useState<{
    count: number;
    inserted: number;
    skipped: number;
    message: string;
    errors?: Array<{ voucher_number?: string; error: string }>;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const accountLookup = useMemo(() => {
    const map = new Map<string, Account>();
    accounts.forEach(a => {
      const code = String(a.account_code || a.code || '').trim().toLowerCase();
      if (code) map.set(code, a);
      if (a.id) map.set(String(a.id).toLowerCase(), a);
      if (a.name) map.set(String(a.name).trim().toLowerCase(), a);
    });
    return map;
  }, [accounts]);

  const memberLookup = useMemo(() => {
    const map = new Map<string, Member>();
    members.forEach(m => {
      if (m.id) map.set(String(m.id).trim().toLowerCase(), m);
      if (m.member_no) map.set(String(m.member_no).trim().toLowerCase(), m);
      const full = `${m.first_name || ''} ${m.last_name || ''}`.trim().toLowerCase();
      if (full) map.set(full, m);
    });
    return map;
  }, [members]);

  const branchLookup = useMemo(() => {
    const map = new Map<string, Branch>();
    branches.forEach(b => {
      if (b.id) map.set(String(b.id).trim().toLowerCase(), b);
      if (b.code) map.set(String(b.code).trim().toLowerCase(), b);
      if (b.name) map.set(String(b.name).trim().toLowerCase(), b);
    });
    return map;
  }, [branches]);

  const normalizeMoney = (raw: string): number => {
    if (!raw) return 0;
    const cleaned = String(raw).replace(/[₱$,\s]/g, '').trim();
    if (!cleaned || cleaned === '-') return 0;
    const num = Number(cleaned);
    return Number.isFinite(num) ? Number(num.toFixed(2)) : NaN;
  };

  const normalizeDate = (raw: string): string => {
    const s = String(raw || '').trim();
    if (!s) return '';
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
    // Support MM/DD/YYYY or YYYY/MM/DD
    const slashParts = s.split('/');
    if (slashParts.length === 3) {
      if (slashParts[0].length === 4) {
        return `${slashParts[0]}-${slashParts[1].padStart(2, '0')}-${slashParts[2].padStart(2, '0')}`;
      }
      return `${slashParts[2]}-${slashParts[0].padStart(2, '0')}-${slashParts[1].padStart(2, '0')}`;
    }
    const parsed = new Date(s);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toISOString().split('T')[0];
    }
    return '';
  };

  const normalizeVoucherType = (raw: string): 'JV' | 'OR' | 'CD' => {
    const u = String(raw || 'JV').trim().toUpperCase();
    if (u === 'OR' || u === 'CRJ' || u.includes('RECEIPT')) return 'OR';
    if (u === 'CD' || u === 'CDV' || u === 'CDJ' || u.includes('DISBURSE')) return 'CD';
    return 'JV';
  };

  const groupedVouchers = useMemo((): GroupedVoucherPreview[] => {
    if (!csvRawText || !csvRawText.trim()) return [];

    // RFC-4180 quote-aware CSV line splitting
    const lines: string[] = [];
    let curLine = '';
    let inQuotes = false;
    for (let i = 0; i < csvRawText.length; i++) {
      const ch = csvRawText[i];
      if (ch === '"') {
        if (inQuotes && csvRawText[i + 1] === '"') {
          curLine += '""';
          i++;
        } else {
          inQuotes = !inQuotes;
          curLine += ch;
        }
      } else if ((ch === '\n' || ch === '\r') && !inQuotes) {
        if (ch === '\r' && csvRawText[i + 1] === '\n') i++;
        if (curLine.trim()) lines.push(curLine);
        curLine = '';
      } else {
        curLine += ch;
      }
    }
    if (curLine.trim()) lines.push(curLine);
    if (lines.length < 2) return [];

    const parseCells = (line: string): string[] => {
      const cells: string[] = [];
      let cell = '';
      let inside = false;
      for (let i = 0; i < line.length; i++) {
        const c = line[i];
        if (c === '"') {
          if (inside && line[i + 1] === '"') {
            cell += '"';
            i++;
          } else {
            inside = !inside;
          }
        } else if (c === ',' && !inside) {
          cells.push(cell.trim());
          cell = '';
        } else {
          cell += c;
        }
      }
      cells.push(cell.trim());
      return cells;
    };

    const headers = parseCells(lines[0]).map(h => h.toLowerCase().replace(/[\s_-]+/g, '_'));
    const parsedLines: ParsedCsvLine[] = [];

    for (let i = 1; i < lines.length; i++) {
      const cells = parseCells(lines[i]);
      if (cells.every(c => !c)) continue;

      const rowMap: Record<string, string> = {};
      headers.forEach((h, idx) => {
        rowMap[h] = cells[idx] !== undefined ? cells[idx] : '';
      });

      const voucherNo = String(
        rowMap.voucher_number || rowMap.voucher_no || rowMap.jv_no || rowMap.voucher || rowMap.reference || ''
      ).trim();

      const voucherType = normalizeVoucherType(
        rowMap.voucher_type || rowMap.journal_type || rowMap.type || rowMap.book || 'JV'
      );

      const postingDate = normalizeDate(
        rowMap.posting_date || rowMap.date || rowMap.transaction_date || rowMap.entry_date || ''
      );

      const branchKey = String(rowMap.branch || rowMap.branch_id || rowMap.branch_code || '').trim();
      const description = String(
        rowMap.description || rowMap.particulars || rowMap.memo || rowMap.remarks || rowMap.narrative || ''
      ).trim();

      const memberKey = String(
        rowMap.member_no || rowMap.member_id || rowMap.member || rowMap.member_name || ''
      ).trim();

      const referenceId = String(rowMap.reference_id || rowMap.ref_no || rowMap.or_no || '').trim();

      const accountCode = String(
        rowMap.account_code || rowMap.gl_code || rowMap.account_no || rowMap.account || rowMap.account_id || ''
      ).trim();

      const debit = normalizeMoney(rowMap.debit || rowMap.debit_amount || rowMap.dr || '0');
      const credit = normalizeMoney(rowMap.credit || rowMap.credit_amount || rowMap.cr || '0');

      const subsidiaryType = String(rowMap.subsidiary_type || rowMap.sub_type || '').trim();
      const subsidiaryId = String(rowMap.subsidiary_id || rowMap.sub_id || '').trim();

      const resolvedAccount = accountCode ? accountLookup.get(accountCode.toLowerCase()) : undefined;
      const resolvedMember = memberKey ? memberLookup.get(memberKey.toLowerCase()) : undefined;

      let lineError: string | undefined;
      if (!postingDate) {
        lineError = `Row ${i + 1}: Invalid or missing posting_date (use YYYY-MM-DD)`;
      } else if (!accountCode || !resolvedAccount) {
        lineError = `Row ${i + 1}: GL account "${accountCode || '(blank)'}" not found in Chart of Accounts`;
      } else if (Number.isNaN(debit) || Number.isNaN(credit) || debit < 0 || credit < 0) {
        lineError = `Row ${i + 1}: Invalid negative or non-numeric debit/credit`;
      } else if ((debit === 0 && credit === 0) || (debit > 0 && credit > 0)) {
        lineError = `Row ${i + 1}: Line must have either Debit > 0 or Credit > 0 (not both)`;
      } else if (memberKey && !resolvedMember) {
        lineError = `Row ${i + 1}: Member "${memberKey}" not found`;
      }

      parsedLines.push({
        rowNumber: i + 1,
        voucher_number: voucherNo,
        voucher_type: voucherType,
        posting_date: postingDate,
        branch_key: branchKey,
        description,
        member_key: memberKey,
        reference_id: referenceId,
        account_code: accountCode,
        resolvedAccount,
        resolvedMember,
        debit: Number.isNaN(debit) ? 0 : debit,
        credit: Number.isNaN(credit) ? 0 : credit,
        subsidiary_type: subsidiaryType,
        subsidiary_id: subsidiaryId,
        line_error: lineError
      });
    }

    // Group lines into journal vouchers
    const groups = new Map<string, ParsedCsvLine[]>();
    parsedLines.forEach(pl => {
      const key = pl.voucher_number
        ? `V:${pl.voucher_number}`
        : `G:${pl.posting_date}|${pl.voucher_type}|${pl.description.toLowerCase()}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(pl);
    });

    const previews: GroupedVoucherPreview[] = [];
    groups.forEach((vLines, groupKey) => {
      const first = vLines[0];
      const errors: string[] = [];

      if (!first.description) {
        errors.push('Missing journal particulars / description');
      }
      if (vLines.length < 2) {
        errors.push('At least 2 GL lines (Debit & Credit) are required per voucher');
      }

      vLines.forEach(l => {
        if (l.line_error) errors.push(l.line_error);
      });

      const totalDebit = Number(vLines.reduce((s, l) => s + l.debit, 0).toFixed(2));
      const totalCredit = Number(vLines.reduce((s, l) => s + l.credit, 0).toFixed(2));
      const variance = Number(Math.abs(totalDebit - totalCredit).toFixed(2));

      if (totalDebit <= 0 || totalCredit <= 0) {
        errors.push('Total Debit and Total Credit must be greater than 0.00');
      } else if (variance >= 0.01) {
        errors.push(`Unbalanced voucher: Debit ₱${totalDebit.toLocaleString()} != Credit ₱${totalCredit.toLocaleString()} (Variance: ₱${variance.toLocaleString()})`);
      }

      const matchedBranch = first.branch_key
        ? branchLookup.get(first.branch_key.toLowerCase())
        : branchLookup.get(defaultBranchId.toLowerCase());
      const resolvedBranch = matchedBranch || branches.find(b => b.id === defaultBranchId) || branches[0];

      const memberLine = vLines.find(l => l.resolvedMember);

      previews.push({
        groupKey,
        voucher_number: first.voucher_number || undefined,
        voucher_type: first.voucher_type,
        posting_date: first.posting_date,
        branch_id: resolvedBranch?.id || defaultBranchId,
        branch_name: resolvedBranch?.name || 'Main Branch',
        description: first.description || '(No Description)',
        member_id: memberLine?.resolvedMember?.id,
        member_label: memberLine?.resolvedMember
          ? `${memberLine.resolvedMember.member_no} · ${memberLine.resolvedMember.first_name} ${memberLine.resolvedMember.last_name}`
          : undefined,
        reference_id: first.reference_id || undefined,
        lines: vLines,
        totalDebit,
        totalCredit,
        variance,
        isValid: errors.length === 0,
        errors
      });
    });

    return previews;
  }, [csvRawText, accountLookup, memberLookup, branchLookup, defaultBranchId, branches]);

  const stats = useMemo(() => {
    const total = groupedVouchers.length;
    const valid = groupedVouchers.filter(v => v.isValid).length;
    const error = total - valid;
    const validVolume = groupedVouchers.filter(v => v.isValid).reduce((s, v) => s + v.totalDebit, 0);
    return { total, valid, error, validVolume };
  }, [groupedVouchers]);

  const filteredVouchers = useMemo(() => {
    if (filterStatus === 'valid') return groupedVouchers.filter(v => v.isValid);
    if (filterStatus === 'error') return groupedVouchers.filter(v => !v.isValid);
    return groupedVouchers;
  }, [groupedVouchers, filterStatus]);

  if (!isOpen) return null;

  const handleFileSelect = (selectedFile: File) => {
    if (!selectedFile) return;
    setFile(selectedFile);
    setImportResult(null);
    setSubmitError(null);

    const reader = new FileReader();
    reader.onload = (e) => {
      const content = e.target?.result as string;
      setCsvRawText(content || '');
    };
    reader.readAsText(selectedFile);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      handleFileSelect(e.dataTransfer.files[0]);
    }
  };

  const handleDownloadSampleCsv = () => {
    // Use real GL codes from Chart of Accounts if available so sample imports cleanly
    const findCode = (prefixes: string[], fallback: string) => {
      const match = accounts.find(a =>
        prefixes.some(p => String(a.account_code || a.code || '').startsWith(p))
      );
      return String(match?.account_code || match?.code || fallback);
    };
    const cashCode = findCode(['111', '112', '110'], '1110');
    const expCode = findCode(['52', '51', '5'], '5210');
    const revCode = findCode(['42', '41', '4'], '4210');
    const sampleMemberNo = members[0]?.member_no || '';
    const branchCode = branches.find(b => b.id === defaultBranchId)?.code || branches[0]?.code || '';
    const today = new Date().toISOString().split('T')[0];
    const stamp = Date.now().toString().slice(-4);

    const rows = [
      SAMPLE_JOURNAL_CSV_ROWS[0],
      [`IMP-JV-${stamp}-1`, 'JV', today, branchCode, 'Office supplies and printing expenses', expCode, '1250.00', '0.00', '', `INV-${stamp}`, '', ''],
      [`IMP-JV-${stamp}-1`, 'JV', today, branchCode, 'Office supplies and printing expenses', cashCode, '0.00', '1250.00', '', `INV-${stamp}`, '', ''],
      [`IMP-OR-${stamp}-2`, 'OR', today, branchCode, 'Member service fee collection', cashCode, '500.00', '0.00', sampleMemberNo, `OR-${stamp}`, sampleMemberNo ? 'Member' : '', sampleMemberNo],
      [`IMP-OR-${stamp}-2`, 'OR', today, branchCode, 'Member service fee collection', revCode, '0.00', '500.00', sampleMemberNo, `OR-${stamp}`, sampleMemberNo ? 'Member' : '', sampleMemberNo]
    ];

    const csvString = rows.map(row =>
      row.map(cell => `"${String(cell || '').replace(/"/g, '""')}"`).join(',')
    ).join('\r\n');

    const blob = new Blob([csvString], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'journal_entries_import_template.csv';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const toggleExpandVoucher = (key: string) => {
    setExpandedVouchers(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleImportSubmit = async () => {
    const validVouchers = groupedVouchers.filter(v => v.isValid);
    if (validVouchers.length === 0) {
      setSubmitError('No valid balanced journal vouchers available to import.');
      return;
    }

    setIsSubmitting(true);
    setSubmitError(null);
    setImportResult(null);

    try {
      const payloadEntries = validVouchers.map(v => ({
        voucher_number: v.voucher_number,
        voucher_type: v.voucher_type,
        posting_date: v.posting_date,
        branch_id: v.branch_id,
        description: v.description,
        member_id: v.member_id || undefined,
        reference_id: v.reference_id || undefined,
        reference_type: 'JOURNAL_IMPORT',
        lines: v.lines.map(l => ({
          account_id: l.resolvedAccount!.id,
          account_code: String(l.resolvedAccount!.account_code || l.resolvedAccount!.code || l.account_code),
          debit: Number(l.debit.toFixed(2)),
          credit: Number(l.credit.toFixed(2)),
          subsidiary_type: l.subsidiary_type || (l.resolvedMember ? 'Member' : undefined),
          subsidiary_id: l.subsidiary_id || l.resolvedMember?.id || undefined
        }))
      }));

      const res = await api.importJournalsCsv({
        entries: payloadEntries,
        branch_id: defaultBranchId,
        performed_by: currentUser?.name || currentUser?.username || 'admin'
      });

      const resultObj = {
        count: res.count || 0,
        inserted: res.inserted || 0,
        skipped: res.skipped || 0,
        message: res.message || `Imported ${res.inserted || 0} journal voucher(s) successfully.`,
        errors: res.errors
      };

      setImportResult(resultObj);
      onImportSuccess(resultObj);
    } catch (err: any) {
      setSubmitError(err.message || 'Failed to import journal vouchers. Please verify open periods and GL codes.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const resetModal = () => {
    setFile(null);
    setCsvRawText('');
    setImportResult(null);
    setSubmitError(null);
    setExpandedVouchers(new Set());
  };

  const formatPeso = (val: number) =>
    `₱${(Number(val) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-slate-900 border border-slate-800 rounded-3xl w-full max-w-5xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Top Header */}
        <div className="px-6 py-5 border-b border-slate-800 flex items-center justify-between bg-slate-900">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-white flex items-center space-x-2">
                <span>Import Journal Entries (CSV Batch)</span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-emerald-400">
                  JV / OR / CDV
                </span>
              </h2>
              <p className="text-xs text-slate-400">
                Upload multi-line double-entry vouchers with automated Debit = Credit & Subsidiary Ledger validation
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Instructions + Template Download */}
          <div className="bg-slate-950/70 border border-slate-800 rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center space-x-2 text-xs font-bold text-emerald-400">
                <Info className="w-4 h-4 shrink-0" />
                <span>Double-Entry Voucher Grouping & Required Columns</span>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                Rows sharing the same <span className="font-mono text-slate-200">voucher_number</span> (or same date + type + description) are grouped into one balanced journal voucher. Required: <span className="font-mono text-slate-200">posting_date, description, account_code, debit, credit</span>. Optional: <span className="font-mono text-slate-200">voucher_type (JV/OR/CD), branch, member_no, subsidiary_type, subsidiary_id</span>.
              </p>
            </div>

            <button
              type="button"
              onClick={handleDownloadSampleCsv}
              className="flex items-center space-x-2 px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-emerald-300 border border-emerald-500/30 rounded-xl text-xs font-semibold transition cursor-pointer shrink-0"
            >
              <Download className="w-4 h-4" />
              <span>Download Template CSV</span>
            </button>
          </div>

          {/* Default Branch + File Upload Dropzone */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="space-y-3 bg-slate-950/60 border border-slate-800 rounded-2xl p-4">
              <label className="text-xs font-bold text-slate-300 block">
                Fallback Branch (if CSV branch blank)
              </label>
              <select
                value={defaultBranchId}
                onChange={(e) => setDefaultBranchId(e.target.value)}
                className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
              >
                {branches.map(b => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.code || b.id})
                  </option>
                ))}
              </select>

              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={() => setShowPasteText(!showPasteText)}
                  className="text-xs font-semibold text-blue-400 hover:text-blue-300 cursor-pointer flex items-center space-x-1.5"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>{showPasteText ? 'Switch to File Upload' : 'Or Paste CSV Text Directly'}</span>
                </button>
                {(file || csvRawText) && (
                  <button
                    type="button"
                    onClick={resetModal}
                    className="text-xs text-slate-400 hover:text-rose-400 cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            <div className="lg:col-span-2">
              {showPasteText ? (
                <textarea
                  value={csvRawText}
                  onChange={(e) => {
                    setCsvRawText(e.target.value);
                    setImportResult(null);
                    setSubmitError(null);
                  }}
                  rows={5}
                  placeholder="voucher_number,voucher_type,posting_date,branch,description,account_code,debit,credit,member_no,reference_id,subsidiary_type,subsidiary_id"
                  className="w-full bg-slate-950 border border-slate-700 rounded-2xl p-3.5 text-xs font-mono text-slate-200 placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                />
              ) : (
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={handleDrop}
                  onClick={() => fileInputRef.current?.click()}
                  className={`border-2 border-dashed rounded-2xl p-6 text-center cursor-pointer transition ${
                    isDragging
                      ? 'border-emerald-500 bg-emerald-500/10'
                      : 'border-slate-700 hover:border-emerald-500/50 bg-slate-950/50'
                  }`}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".csv,text/csv"
                    className="hidden"
                    onChange={(e) => {
                      if (e.target.files && e.target.files[0]) {
                        handleFileSelect(e.target.files[0]);
                      }
                    }}
                  />
                  <Upload className="w-7 h-7 mx-auto text-emerald-400 mb-2" />
                  {file ? (
                    <div>
                      <p className="text-sm font-bold text-white">{file.name}</p>
                      <p className="text-xs text-emerald-400 mt-0.5">
                        Parsed {stats.total} voucher(s) · Click or drop to replace file
                      </p>
                    </div>
                  ) : (
                    <div>
                      <p className="text-sm font-semibold text-white">
                        Drop your Journal CSV file here, or click to browse
                      </p>
                      <p className="text-xs text-slate-400 mt-1">
                        Enforces balanced double-entry (Debit = Credit) and open accounting periods
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Alerts */}
          {submitError && (
            <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center space-x-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{submitError}</span>
            </div>
          )}

          {importResult && (
            <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs space-y-2">
              <div className="flex items-center space-x-2 font-bold">
                <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
                <span>{importResult.message}</span>
              </div>
              {importResult.errors && importResult.errors.length > 0 && (
                <div className="pl-6 space-y-1 text-amber-300">
                  {importResult.errors.map((e, idx) => (
                    <div key={idx}>
                      {e.voucher_number ? `${e.voucher_number}: ` : ''}{e.error}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Voucher Preview Section */}
          {groupedVouchers.length > 0 && (
            <div className="space-y-3">
              {/* Summary Strip + Filter */}
              <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-950/60 border border-slate-800 rounded-2xl p-3.5">
                <div className="flex flex-wrap items-center gap-4 text-xs">
                  <span className="text-slate-300 font-semibold">
                    Total Vouchers: <strong className="text-white font-mono">{stats.total}</strong>
                  </span>
                  <span className="text-emerald-400 font-semibold">
                    Valid & Balanced: <strong className="font-mono">{stats.valid}</strong>
                  </span>
                  {stats.error > 0 && (
                    <span className="text-rose-400 font-semibold">
                      Errors: <strong className="font-mono">{stats.error}</strong>
                    </span>
                  )}
                  <span className="text-blue-400 font-semibold">
                    Total Import Volume: <strong className="font-mono">{formatPeso(stats.validVolume)}</strong>
                  </span>
                </div>

                <div className="flex items-center space-x-1 bg-slate-900 p-1 rounded-xl border border-slate-800 text-xs">
                  <Filter className="w-3.5 h-3.5 text-slate-400 ml-1.5 mr-1" />
                  {(['all', 'valid', 'error'] as const).map(st => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setFilterStatus(st)}
                      className={`px-2.5 py-1 rounded-lg font-semibold capitalize transition cursor-pointer ${
                        filterStatus === st
                          ? 'bg-emerald-600 text-white'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>

              {/* Voucher Accordion Cards */}
              <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                {filteredVouchers.map(v => {
                  const isExpanded = expandedVouchers.has(v.groupKey) || !v.isValid;
                  return (
                    <div
                      key={v.groupKey}
                      className={`rounded-2xl border overflow-hidden ${
                        v.isValid
                          ? 'bg-slate-950/60 border-slate-800'
                          : 'bg-rose-950/15 border-rose-500/40'
                      }`}
                    >
                      <div
                        onClick={() => toggleExpandVoucher(v.groupKey)}
                        className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 cursor-pointer hover:bg-slate-800/30 transition"
                      >
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className={`px-2 py-0.5 rounded font-mono font-bold text-[10px] ${
                            v.isValid
                              ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                              : 'bg-rose-500/15 text-rose-400 border border-rose-500/30'
                          }`}>
                            {v.isValid ? 'READY' : 'INVALID'}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-200 font-mono font-bold text-[10px]">
                            {v.voucher_type}
                          </span>
                          <span className="font-mono font-bold text-white">
                            {v.voucher_number || 'Auto-Voucher'}
                          </span>
                          <span className="text-slate-400 font-mono">{v.posting_date}</span>
                          <span className="text-slate-200 font-medium truncate max-w-xs" title={v.description}>
                            {v.description}
                          </span>
                          {v.member_label && (
                            <span className="text-[10px] px-2 py-0.5 rounded bg-blue-500/10 text-blue-300 border border-blue-500/20">
                              {v.member_label}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center space-x-4 text-xs font-mono">
                          <span className="text-emerald-400 font-semibold">DR {formatPeso(v.totalDebit)}</span>
                          <span className="text-blue-400 font-semibold">CR {formatPeso(v.totalCredit)}</span>
                          {isExpanded ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
                        </div>
                      </div>

                      {v.errors.length > 0 && (
                        <div className="px-4 py-2 bg-rose-500/10 border-t border-rose-500/20 text-xs text-rose-300 space-y-0.5">
                          {v.errors.map((err, idx) => (
                            <div key={idx} className="flex items-center space-x-1.5">
                              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                              <span>{err}</span>
                            </div>
                          ))}
                        </div>
                      )}

                      {isExpanded && (
                        <div className="border-t border-slate-800 overflow-x-auto">
                          <table className="w-full text-left text-xs">
                            <thead className="bg-slate-900 text-slate-400">
                              <tr>
                                <th className="py-1.5 px-3">Row</th>
                                <th className="py-1.5 px-3">GL Code & Account</th>
                                <th className="py-1.5 px-3">Subsidiary</th>
                                <th className="py-1.5 px-3 text-right">Debit (₱)</th>
                                <th className="py-1.5 px-3 text-right">Credit (₱)</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-800/60 font-mono text-[11px]">
                              {v.lines.map(l => (
                                <tr key={l.rowNumber}>
                                  <td className="py-1.5 px-3 text-slate-400">#{l.rowNumber}</td>
                                  <td className="py-1.5 px-3 font-sans">
                                    <span className="font-mono text-emerald-400 mr-1.5">{l.account_code}</span>
                                    <span className={l.resolvedAccount ? 'text-slate-200' : 'text-rose-400 font-semibold'}>
                                      {l.resolvedAccount?.name || 'Unknown Account'}
                                    </span>
                                  </td>
                                  <td className="py-1.5 px-3 font-sans text-slate-300">
                                    {l.subsidiary_type || (l.resolvedMember ? 'Member' : '-')}
                                    {(l.subsidiary_id || l.resolvedMember?.member_no) ? ` · ${l.subsidiary_id || l.resolvedMember?.member_no}` : ''}
                                  </td>
                                  <td className="py-1.5 px-3 text-right text-emerald-400">
                                    {l.debit > 0 ? formatPeso(l.debit) : '-'}
                                  </td>
                                  <td className="py-1.5 px-3 text-right text-blue-400">
                                    {l.credit > 0 ? formatPeso(l.credit) : '-'}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-4 border-t border-slate-800 bg-slate-900 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center space-x-2 text-xs text-slate-400">
            <Scale className="w-4 h-4 text-emerald-400" />
            <span>
              {stats.valid > 0
                ? `${stats.valid} balanced voucher(s) ready to post (${formatPeso(stats.validVolume)})`
                : 'Upload or paste a CSV file to validate journal entries'}
            </span>
          </div>

          <div className="flex items-center space-x-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-slate-700 transition cursor-pointer"
            >
              Close
            </button>
            <button
              type="button"
              disabled={isSubmitting || stats.valid === 0}
              onClick={handleImportSubmit}
              className="flex items-center space-x-2 px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-bold shadow transition cursor-pointer"
            >
              {isSubmitting ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>Importing...</span>
                </>
              ) : (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>Import {stats.valid} Valid Voucher{stats.valid === 1 ? '' : 's'}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
