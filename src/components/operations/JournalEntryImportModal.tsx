import React, { useState, useMemo, useRef, useEffect } from 'react';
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
import { Account, Branch, CustomField, Member, User } from '../../types';
import { api } from '../../services/api';

export interface JournalEntryImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  accounts: Account[];
  branches: Branch[];
  members: Member[];
  customFields?: CustomField[];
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
  reference_type?: string;
  custom_field_values: Record<string, string>;
  lines: ParsedCsvLine[];
  totalDebit: number;
  totalCredit: number;
  variance: number;
  isValid: boolean;
  errors: string[];
}

type JournalColumnTarget =
  | 'voucher_number'
  | 'voucher_type'
  | 'posting_date'
  | 'branch'
  | 'description'
  | 'member'
  | 'reference_id'
  | 'reference_type'
  | 'debit_account'
  | 'credit_account'
  | 'account_code'
  | 'debit_amount'
  | 'credit_amount'
  | 'debit'
  | 'credit'
  | 'subsidiary_id'
  | 'subsidiary_type'
  | 'custom_field_values';

interface JournalColumnMapping {
  rawHeader: string;
  normalizedKey: string;
  targetCategory: 'standard' | 'existing_custom' | 'new_custom' | 'skip';
  targetField: string;
  fieldLabel: string;
  fieldType: 'Text' | 'Number' | 'Date' | 'Currency' | 'Checkbox' | 'Phone' | 'Email';
  subsidiaryType: string;
  sampleValue: string;
}

const JOURNAL_STANDARD_FIELDS: Array<{ key: JournalColumnTarget; label: string }> = [
  { key: 'voucher_number', label: 'Voucher number' },
  { key: 'voucher_type', label: 'Voucher type (JV / OR / CD)' },
  { key: 'posting_date', label: 'Posting date' },
  { key: 'branch', label: 'Branch' },
  { key: 'description', label: 'Particulars / description' },
  { key: 'member', label: 'Member (ID / number / name)' },
  { key: 'reference_id', label: 'Reference number' },
  { key: 'reference_type', label: 'Reference type' },
  { key: 'debit_account', label: 'Debit account (wide format)' },
  { key: 'credit_account', label: 'Credit account (wide format)' },
  { key: 'account_code', label: 'Account code (one line per account)' },
  { key: 'debit_amount', label: 'Debit amount (wide format)' },
  { key: 'credit_amount', label: 'Credit amount (wide format)' },
  { key: 'debit', label: 'Debit (one line per account)' },
  { key: 'credit', label: 'Credit (one line per account)' },
  { key: 'subsidiary_id', label: 'Subsidiary ledger ID / name' },
  { key: 'subsidiary_type', label: 'Subsidiary ledger type' },
  { key: 'custom_field_values', label: 'Custom field values (JSON)' }
];

const normalizeHeader = (value: string): string =>
  String(value || '').trim().toLowerCase().replace(/[^a-z0-9_]/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '');

const formatKeyLabel = (key: string): string =>
  key.replace(/[_-]+/g, ' ').trim().split(' ')
    .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()).join(' ');

const inferFieldType = (key: string, values: string[]): JournalColumnMapping['fieldType'] => {
  const normalized = key.toLowerCase();
  if (normalized.includes('amount') || normalized.includes('balance') || normalized.includes('rate')) return 'Currency';
  if (normalized.includes('date')) return 'Date';
  if (normalized.includes('phone') || normalized.includes('mobile')) return 'Phone';
  if (normalized.includes('email')) return 'Email';
  const populated = values.filter(value => value.trim());
  if (populated.length && populated.every(value => Number.isFinite(Number(value.replace(/[,$₱\s]/g, ''))))) return 'Number';
  return 'Text';
};

const parseCsv = (csvText: string): { headers: string[]; rows: Record<string, string>[] } => {
  const text = csvText.replace(/^\uFEFF/, '');
  const delimiterCounts = new Map<string, number>([[',', 0], [';', 0], ['\t', 0]]);
  let inHeaderQuote = false;
  for (let i = 0; i < text.length; i++) {
    const character = text[i];
    if (character === '"') {
      if (inHeaderQuote && text[i + 1] === '"') i++;
      else inHeaderQuote = !inHeaderQuote;
    } else if (!inHeaderQuote && (character === '\n' || character === '\r')) break;
    else if (!inHeaderQuote && delimiterCounts.has(character)) {
      delimiterCounts.set(character, (delimiterCounts.get(character) || 0) + 1);
    }
  }
  const delimiterEntry = Array.from(delimiterCounts.entries()).sort((a, b) => b[1] - a[1])[0];
  const delimiter = delimiterEntry && delimiterEntry[1] > 0 ? delimiterEntry[0] : ',';
  const records: string[][] = [];
  let record: string[] = [];
  let cell = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const character = text[i];
    const next = text[i + 1];
    if (character === '"') {
      if (inQuotes && next === '"') {
        cell += '"';
        i++;
      } else if (inQuotes) inQuotes = false;
      else if (!cell.trim()) {
        inQuotes = true;
        cell = '';
      } else cell += character;
    } else if (character === delimiter && !inQuotes) {
      record.push(cell.trim());
      cell = '';
    } else if ((character === '\n' || character === '\r') && !inQuotes) {
      record.push(cell.trim());
      if (record.some(value => value !== '')) records.push(record);
      record = [];
      cell = '';
      if (character === '\r' && next === '\n') i++;
    } else cell += character;
  }
  if (inQuotes) throw new Error('The CSV contains an unclosed quoted field.');
  if (cell !== '' || record.length) {
    record.push(cell.trim());
    if (record.some(value => value !== '')) records.push(record);
  }
  if (!records.length) return { headers: [], rows: [] };
  const headers = records[0].map(header => header.trim());
  const normalizedHeaders = headers.map(normalizeHeader);
  const seen = new Set<string>();
  const duplicate = normalizedHeaders.find(header => !header || seen.has(header) || !seen.add(header));
  if (duplicate !== undefined) throw new Error(`The CSV contains an empty or duplicate column header: "${duplicate}".`);
  const rows = records.slice(1).map((values, index) => {
    if (values.length !== headers.length) {
      throw new Error(`CSV record ${index + 2} has ${values.length} values; expected ${headers.length}.`);
    }
    return Object.fromEntries(headers.map((header, columnIndex) => [header, values[columnIndex]]));
  });
  return { headers, rows };
};

const getHeaderMapping = (header: string): { target: JournalColumnTarget | null; subsidiaryType: string } => {
  const key = normalizeHeader(header);
  const aliases: Record<string, JournalColumnTarget> = {
    voucher_number: 'voucher_number', voucher_no: 'voucher_number', jv_no: 'voucher_number', voucher: 'voucher_number',
    reference: 'voucher_number', voucher_type: 'voucher_type', journal_type: 'voucher_type', type: 'voucher_type',
    book: 'voucher_type', posting_date: 'posting_date', transaction_date: 'posting_date',
    entry_date: 'posting_date', date: 'posting_date', branch: 'branch', branch_id: 'branch', branch_code: 'branch',
    branch_name: 'branch', description: 'description', particulars: 'description', memo: 'description', remarks: 'description',
    narrative: 'description', member: 'member', member_id: 'member', member_no: 'member', member_name: 'member',
    reference_id: 'reference_id', ref_no: 'reference_id', or_no: 'reference_id', reference_type: 'reference_type',
    debit_account_id: 'debit_account', debit_account: 'debit_account', debit_account_code: 'debit_account',
    credit_account_id: 'credit_account', credit_account: 'credit_account', credit_account_code: 'credit_account',
    account_code: 'account_code', gl_code: 'account_code', account_no: 'account_code', account: 'account_code',
    account_id: 'account_code', debit_amount: 'debit_amount', credit_amount: 'credit_amount',
    debit: 'debit', dr: 'debit', credit: 'credit', cr: 'credit', subsidiary_id: 'subsidiary_id',
    sub_id: 'subsidiary_id', subsidiary_type: 'subsidiary_type', sub_type: 'subsidiary_type',
    custom_field_values: 'custom_field_values'
  };
  if (key === 'member_id_or_payee_or_payor') return { target: 'subsidiary_id', subsidiaryType: 'Member' };
  if (key === 'payee' || key === 'payee_id') return { target: 'subsidiary_id', subsidiaryType: 'Payee' };
  if (key === 'payor' || key === 'payor_id') return { target: 'subsidiary_id', subsidiaryType: 'Payor' };
  if (key === 'loan_id' || key === 'loan_no') return { target: 'subsidiary_id', subsidiaryType: 'Loan' };
  return { target: aliases[key] || null, subsidiaryType: 'Member' };
};

export const JournalEntryImportModal: React.FC<JournalEntryImportModalProps> = ({
  isOpen,
  onClose,
  accounts,
  branches,
  members,
  customFields = [],
  selectedBranchId,
  currentUser,
  onImportSuccess
}) => {
  const [file, setFile] = useState<File | null>(null);
  const [csvRawText, setCsvRawText] = useState<string>('');
  const [columnMappings, setColumnMappings] = useState<JournalColumnMapping[]>([]);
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

  const existingCustomMap = useMemo(() => {
    const map = new Map<string, CustomField>();
    customFields
      .filter(field => {
        const entity = String(field.entity || field.entity_type || '').toLowerCase().replace(/[_\s]/g, '');
        return entity === 'journalentry' || entity === 'journals' || entity === 'journal';
      })
      .forEach(field => {
        const key = normalizeHeader(String(field.field_key || field.field_name || ''));
        if (key) map.set(key, field);
      });
    return map;
  }, [customFields]);

  const parsedCsv = useMemo(() => {
    if (!csvRawText.trim()) return { headers: [] as string[], rows: [] as Record<string, string>[] };
    try {
      return parseCsv(csvRawText);
    } catch {
      return { headers: [] as string[], rows: [] as Record<string, string>[] };
    }
  }, [csvRawText]);

  useEffect(() => {
    if (!csvRawText.trim()) {
      setColumnMappings([]);
      return;
    }
    try {
      const { headers, rows } = parseCsv(csvRawText);
      const nextMappings = headers.map(rawHeader => {
        const normalizedKey = normalizeHeader(rawHeader);
        const sampleValue = rows.map(row => row[rawHeader]).find(value => value.trim()) || '';
        const detected = getHeaderMapping(rawHeader);
        const existingField = existingCustomMap.get(normalizedKey);
        if (detected.target) {
          return {
            rawHeader,
            normalizedKey,
            targetCategory: 'standard' as const,
            targetField: detected.target,
            fieldLabel: formatKeyLabel(detected.target),
            fieldType: inferFieldType(normalizedKey, rows.map(row => row[rawHeader])),
            subsidiaryType: detected.subsidiaryType,
            sampleValue
          };
        }
        if (existingField) {
          return {
            rawHeader,
            normalizedKey,
            targetCategory: 'existing_custom' as const,
            targetField: String(existingField.field_key || existingField.field_name || normalizedKey),
            fieldLabel: String(existingField.field_label || existingField.label || formatKeyLabel(normalizedKey)),
            fieldType: (existingField.field_type as JournalColumnMapping['fieldType']) || 'Text',
            subsidiaryType: 'Member',
            sampleValue
          };
        }
        return {
          rawHeader,
          normalizedKey,
          targetCategory: 'new_custom' as const,
          targetField: normalizedKey,
          fieldLabel: formatKeyLabel(rawHeader),
          fieldType: inferFieldType(normalizedKey, rows.map(row => row[rawHeader])),
          subsidiaryType: 'Member',
          sampleValue
        };
      });
      setColumnMappings(nextMappings);
      setSubmitError(null);
    } catch (error) {
      setColumnMappings([]);
      setSubmitError(error instanceof Error ? error.message : 'Failed to parse CSV file.');
    }
  }, [csvRawText, existingCustomMap]);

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
    let normalized = '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) normalized = s;
    // Support MM/DD/YYYY or YYYY/MM/DD
    const slashParts = s.split('/');
    if (!normalized && slashParts.length === 3) {
      if (slashParts[0].length === 4) {
        normalized = `${slashParts[0]}-${slashParts[1].padStart(2, '0')}-${slashParts[2].padStart(2, '0')}`;
      } else {
        normalized = `${slashParts[2]}-${slashParts[0].padStart(2, '0')}-${slashParts[1].padStart(2, '0')}`;
      }
    }
    if (!normalized) {
      const parsed = new Date(s);
      if (!Number.isNaN(parsed.getTime())) normalized = parsed.toISOString().split('T')[0];
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(normalized)) return '';
    const [year, month, day] = normalized.split('-').map(Number);
    const parsedDate = new Date(Date.UTC(year, month - 1, day));
    return parsedDate.getUTCFullYear() === year &&
      parsedDate.getUTCMonth() === month - 1 &&
      parsedDate.getUTCDate() === day
      ? normalized
      : '';
  };

  const normalizeVoucherType = (raw: string): 'JV' | 'OR' | 'CD' => {
    const u = String(raw || 'JV').trim().toUpperCase();
    if (u === 'OR' || u === 'CRJ' || u.includes('RECEIPT')) return 'OR';
    if (u === 'CD' || u === 'CDV' || u === 'CDJ' || u.includes('DISBURSE')) return 'CD';
    return 'JV';
  };

  const groupedVouchers = useMemo((): GroupedVoucherPreview[] => {
    if (parsedCsv.rows.length === 0 || columnMappings.length === 0) return [];
    const parsedLines: ParsedCsvLine[] = [];
    const rowMeta = new Map<number, {
      voucherNo: string;
      voucherType: 'JV' | 'OR' | 'CD';
      postingDate: string;
      branchKey: string;
      description: string;
      memberKey: string;
      referenceId: string;
      referenceType: string;
      customFieldValues: Record<string, string>;
      subsidiaryId: string;
      subsidiaryType: string;
    }>();

    parsedCsv.rows.forEach((row, rowIndex) => {
      const mappedValue = (target: JournalColumnTarget) => {
        const mapping = columnMappings.find(item => item.targetCategory === 'standard' && item.targetField === target);
        return mapping ? String(row[mapping.rawHeader] || '').trim() : '';
      };
      const customFieldValues: Record<string, string> = {};
      columnMappings.forEach(mapping => {
        const value = String(row[mapping.rawHeader] || '').trim();
        if (!value) return;
        if (mapping.targetCategory === 'existing_custom') {
          customFieldValues[mapping.targetField] = value;
        } else if (mapping.targetCategory === 'new_custom') {
          customFieldValues[mapping.targetField || mapping.normalizedKey] = value;
        } else if (mapping.targetCategory === 'standard' && mapping.targetField === 'custom_field_values') {
          try {
            const parsedValues = JSON.parse(value);
            if (!parsedValues || typeof parsedValues !== 'object' || Array.isArray(parsedValues)) {
              throw new Error('Expected a JSON object.');
            }
            Object.assign(customFieldValues, parsedValues);
          } catch {
            customFieldValues.__invalid_json = value;
          }
        }
      });

      const subsidiaryMapping = columnMappings.find(mapping => mapping.targetCategory === 'standard' && mapping.targetField === 'subsidiary_id');
      const subsidiaryId = mappedValue('subsidiary_id');
      const rawSubsidiaryType = mappedValue('subsidiary_type') || subsidiaryMapping?.subsidiaryType || '';
      const canonicalTypes: Record<string, string> = {
        member: 'Member',
        payee: 'Payee',
        payor: 'Payor',
        loan: 'Loan',
        cash: 'Cash',
        'share capital': 'Share Capital'
      };
      const subsidiaryType = canonicalTypes[rawSubsidiaryType.toLowerCase()] || rawSubsidiaryType;
      const memberKey = mappedValue('member') || (subsidiaryType.toLowerCase() === 'member' ? subsidiaryId : '');
      const resolvedSubsidiaryId = subsidiaryId || memberKey;
      const member = memberKey ? memberLookup.get(memberKey.toLowerCase()) : undefined;
      const metadata = {
        voucherNo: mappedValue('voucher_number'),
        voucherType: normalizeVoucherType(mappedValue('voucher_type') || 'JV'),
        postingDate: normalizeDate(mappedValue('posting_date')),
        branchKey: mappedValue('branch'),
        description: mappedValue('description'),
        memberKey,
        referenceId: mappedValue('reference_id'),
        referenceType: mappedValue('reference_type'),
        customFieldValues,
        subsidiaryId: resolvedSubsidiaryId,
        subsidiaryType
      };
      rowMeta.set(rowIndex + 2, metadata);

      const wideDebitAccount = mappedValue('debit_account');
      const wideCreditAccount = mappedValue('credit_account');
      const isWideFormat = Boolean(wideDebitAccount || wideCreditAccount || columnMappings.some(
        mapping => mapping.targetCategory === 'standard' && ['debit_account', 'credit_account'].includes(mapping.targetField)
      ));
      const lineSpecs = isWideFormat
        ? [
            { accountCode: wideDebitAccount, debitRaw: mappedValue('debit_amount') || mappedValue('debit'), creditRaw: '0' },
            { accountCode: wideCreditAccount, debitRaw: '0', creditRaw: mappedValue('credit_amount') || mappedValue('credit') }
          ]
        : [{
            accountCode: mappedValue('account_code'),
            debitRaw: mappedValue('debit') || mappedValue('debit_amount'),
            creditRaw: mappedValue('credit') || mappedValue('credit_amount')
          }];

      lineSpecs.forEach(spec => {
        if (!spec.accountCode && !spec.debitRaw && !spec.creditRaw && lineSpecs.length > 1) return;
        const debit = normalizeMoney(spec.debitRaw || '0');
        const credit = normalizeMoney(spec.creditRaw || '0');
        const resolvedAccount = spec.accountCode ? accountLookup.get(spec.accountCode.toLowerCase()) : undefined;
        let lineError: string | undefined;
        if (Number.isNaN(debit) || Number.isNaN(credit) || debit < 0 || credit < 0) {
          lineError = `Row ${rowIndex + 2}: Invalid negative or non-numeric debit/credit`;
        } else if ((debit === 0 && credit === 0) || (debit > 0 && credit > 0)) {
          lineError = `Row ${rowIndex + 2}: Line must have either Debit > 0 or Credit > 0 (not both)`;
        } else if (!spec.accountCode || !resolvedAccount) {
          lineError = `Row ${rowIndex + 2}: GL account "${spec.accountCode || '(blank)'}" not found in Chart of Accounts`;
        } else if (memberKey && !member) {
          lineError = `Row ${rowIndex + 2}: Member "${memberKey}" not found`;
        } else if (customFieldValues.__invalid_json) {
          lineError = `Row ${rowIndex + 2}: custom_field_values must contain a valid JSON object`;
        }
        parsedLines.push({
          rowNumber: rowIndex + 2,
          voucher_number: metadata.voucherNo,
          voucher_type: metadata.voucherType,
          posting_date: metadata.postingDate,
          branch_key: metadata.branchKey,
          description: metadata.description,
          member_key: memberKey,
          reference_id: metadata.referenceId,
          account_code: spec.accountCode,
          resolvedAccount,
          resolvedMember: member,
          debit: Number.isNaN(debit) ? 0 : debit,
          credit: Number.isNaN(credit) ? 0 : credit,
          subsidiary_type: metadata.subsidiaryType,
          subsidiary_id: metadata.subsidiaryId,
          line_error: lineError
        });
      });
    });

    // Group lines into journal vouchers
    const groups = new Map<string, ParsedCsvLine[]>();
    parsedLines.forEach(pl => {
      const key = pl.voucher_number
        ? `V:${pl.voucher_number}`
        : `G:${pl.posting_date}|${pl.voucher_type}|${pl.branch_key.toLowerCase()}|${pl.description.toLowerCase()}|${pl.reference_id.toLowerCase()}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(pl);
    });

    const previews: GroupedVoucherPreview[] = [];
    groups.forEach((vLines, groupKey) => {
      const first = vLines[0];
      const metadata = rowMeta.get(first.rowNumber) || {
        voucherNo: first.voucher_number,
        voucherType: first.voucher_type,
        postingDate: first.posting_date,
        branchKey: first.branch_key,
        description: first.description,
        memberKey: first.member_key,
        referenceId: first.reference_id,
        referenceType: '',
        customFieldValues: {},
        subsidiaryId: first.subsidiary_id,
        subsidiaryType: first.subsidiary_type
      };
      const errors: string[] = [];
      const groupMetadata = Array.from(new Set(vLines.map(line => line.rowNumber)))
        .map(rowNumber => rowMeta.get(rowNumber))
        .filter((entry): entry is NonNullable<typeof entry> => Boolean(entry));
      const distinctValues = (field: 'voucherType' | 'postingDate' | 'branchKey' | 'description' | 'referenceId' | 'referenceType') =>
        new Set(groupMetadata.map(entry => String(entry[field] || '').trim().toLowerCase()).filter(Boolean)).size;
      if (distinctValues('voucherType') > 1 || distinctValues('postingDate') > 1 ||
          distinctValues('branchKey') > 1 || distinctValues('description') > 1 ||
          distinctValues('referenceId') > 1 || distinctValues('referenceType') > 1) {
        errors.push('Rows with the same voucher number must have matching date, type, branch, description, and reference.');
      }

      if (!metadata.description) {
        errors.push('Missing journal particulars / description');
      }
      if (vLines.length < 2) {
        errors.push('At least 2 GL lines (Debit & Credit) are required per voucher');
      }

      vLines.forEach(l => {
        if (l.line_error) errors.push(l.line_error);
      });
      if (!metadata.postingDate) errors.push(`Row ${first.rowNumber}: Invalid or missing posting date (use YYYY-MM-DD)`);
      if (metadata.branchKey && !branchLookup.has(metadata.branchKey.toLowerCase())) {
        errors.push(`Row ${first.rowNumber}: Branch "${metadata.branchKey}" was not found`);
      }

      const totalDebit = Number(vLines.reduce((s, l) => s + l.debit, 0).toFixed(2));
      const totalCredit = Number(vLines.reduce((s, l) => s + l.credit, 0).toFixed(2));
      const variance = Number(Math.abs(totalDebit - totalCredit).toFixed(2));

      if (totalDebit <= 0 || totalCredit <= 0) {
        errors.push('Total Debit and Total Credit must be greater than 0.00');
      } else if (variance >= 0.01) {
        errors.push(`Unbalanced voucher: Debit ₱${totalDebit.toLocaleString()} != Credit ₱${totalCredit.toLocaleString()} (Variance: ₱${variance.toLocaleString()})`);
      }

      const matchedBranch = metadata.branchKey
        ? branchLookup.get(metadata.branchKey.toLowerCase())
        : branchLookup.get(defaultBranchId.toLowerCase());
      const resolvedBranch = matchedBranch || branches.find(b => b.id === defaultBranchId) || branches[0];

      const memberLine = vLines.find(l => l.resolvedMember);

      const groupedCustomFieldValues: Record<string, string> = {};
      Array.from(new Set(vLines.map(line => line.rowNumber))).forEach(rowNumber => {
        Object.assign(groupedCustomFieldValues, rowMeta.get(rowNumber)?.customFieldValues || {});
      });

      previews.push({
        groupKey,
        voucher_number: metadata.voucherNo || undefined,
        voucher_type: metadata.voucherType,
        posting_date: metadata.postingDate,
        branch_id: resolvedBranch?.id || defaultBranchId,
        branch_name: resolvedBranch?.name || 'Main Branch',
        description: metadata.description || '(No Description)',
        member_id: memberLine?.resolvedMember?.id,
        member_label: memberLine?.resolvedMember
          ? `${memberLine.resolvedMember.member_no} · ${memberLine.resolvedMember.first_name} ${memberLine.resolvedMember.last_name}`
          : undefined,
        reference_id: metadata.referenceId || undefined,
        reference_type: metadata.referenceType || undefined,
        custom_field_values: groupedCustomFieldValues,
        lines: vLines,
        totalDebit,
        totalCredit,
        variance,
        isValid: errors.length === 0,
        errors
      });
    });

    return previews;
  }, [parsedCsv, columnMappings, accountLookup, memberLookup, branchLookup, defaultBranchId, branches]);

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
    const rows = [
      ['voucher_type', 'posting_date', 'branch_id', 'member_id_or_payee_or_payor', 'Particulars', 'debit_account_id', 'credit_account_id', 'debit_amount', 'credit_amount'],
      ['OR', today, branchCode, sampleMemberNo, 'Member service fee collection', cashCode, revCode, '500.00', '500.00'],
      ['JV', today, branchCode, '', 'Office supplies and printing expenses', expCode, cashCode, '1250.00', '1250.00']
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
    const mappedTargets = new Set<string>();
    const duplicateStandardField = columnMappings.find(mapping => {
      if (mapping.targetCategory !== 'standard' && mapping.targetCategory !== 'existing_custom') return false;
      const target = mapping.targetCategory === 'standard'
        ? `standard:${mapping.targetField}`
        : `custom:${normalizeHeader(mapping.targetField)}`;
      if (mappedTargets.has(target)) return true;
      mappedTargets.add(target);
      return false;
    });
    if (duplicateStandardField) {
      setSubmitError(`More than one CSV column maps to "${duplicateStandardField.fieldLabel}". Remap or skip the duplicate column.`);
      return;
    }
    if (columnMappings.some(mapping => mapping.targetCategory === 'new_custom' && !mapping.fieldLabel.trim())) {
      setSubmitError('Every new custom field needs a label before importing.');
      return;
    }

    const validVouchers = groupedVouchers.filter(v => v.isValid);
    if (validVouchers.length === 0) {
      setSubmitError('No valid balanced journal vouchers available to import.');
      return;
    }

    setIsSubmitting(true);
    setSubmitError(null);
    setImportResult(null);

    try {
      const definitionsByKey = new Map<string, {
        field_name: string;
        field_label: string;
        field_type: string;
      }>();
      columnMappings
        .filter(mapping => mapping.targetCategory === 'new_custom')
        .forEach(mapping => {
          const fieldName = normalizeHeader(mapping.targetField || mapping.normalizedKey);
          definitionsByKey.set(fieldName, {
            field_name: fieldName,
            field_label: mapping.fieldLabel || formatKeyLabel(fieldName),
            field_type: mapping.fieldType
          });
        });
      const newCustomFieldDefinitions = Array.from(definitionsByKey.values());
      const payloadEntries = validVouchers.map(v => ({
        voucher_number: v.voucher_number,
        voucher_type: v.voucher_type,
        posting_date: v.posting_date,
        branch_id: v.branch_id,
        description: v.description,
        member_id: v.member_id || undefined,
        reference_id: v.reference_id || undefined,
        custom_field_values: v.custom_field_values,
        reference_type: v.reference_type || 'JOURNAL_IMPORT',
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
        custom_field_definitions: newCustomFieldDefinitions,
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
    setColumnMappings([]);
    setImportResult(null);
    setSubmitError(null);
    setExpandedVouchers(new Set());
  };

  const getMappingSelectionValue = (mapping: JournalColumnMapping) =>
    mapping.targetCategory === 'skip'
      ? 'skip:'
      : `${mapping.targetCategory}:${mapping.targetField}`;

  const handleMappingTargetChange = (index: number, value: string) => {
    const separatorIndex = value.indexOf(':');
    const category = value.slice(0, separatorIndex) as JournalColumnMapping['targetCategory'];
    const targetField = value.slice(separatorIndex + 1);
    setColumnMappings(previous => previous.map((mapping, mappingIndex) => {
      if (mappingIndex !== index) return mapping;
      if (category === 'standard') {
        return {
          ...mapping,
          targetCategory: category,
          targetField,
          fieldLabel: formatKeyLabel(targetField)
        };
      }
      if (category === 'existing_custom') {
        const field = existingCustomMap.get(normalizeHeader(targetField));
        return {
          ...mapping,
          targetCategory: category,
          targetField: String(field?.field_key || field?.field_name || targetField),
          fieldLabel: String(field?.field_label || field?.label || formatKeyLabel(targetField)),
          fieldType: (field?.field_type as JournalColumnMapping['fieldType']) || 'Text'
        };
      }
      if (category === 'new_custom') {
        return {
          ...mapping,
          targetCategory: category,
          targetField,
          fieldLabel: mapping.fieldLabel || formatKeyLabel(targetField)
        };
      }
      return { ...mapping, targetCategory: 'skip', targetField: '' };
    }));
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
                Supports one-row vouchers with <span className="font-mono text-slate-200">debit_account_id, credit_account_id, debit_amount, credit_amount</span>, and traditional one-line-per-account CSVs. Rows sharing a <span className="font-mono text-slate-200">voucher_number</span> are grouped; without one, date + type + description are used. Map your columns before previewing.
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

          {parsedCsv.headers.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-white">Map CSV Columns</h3>
                  <p className="text-xs text-slate-400 mt-1">
                    Unrecognized columns are saved as journal-entry custom fields. Select a subsidiary ledger type for the mapped ledger value.
                  </p>
                </div>
                <span className="text-[10px] text-slate-500">{columnMappings.length} columns detected</span>
              </div>
              <div className="border border-slate-800 rounded-2xl overflow-hidden bg-slate-950">
                <div className="max-h-72 overflow-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-900 text-slate-400 sticky top-0 uppercase text-[10px] tracking-wide">
                      <tr>
                        <th className="py-2.5 px-3">CSV column</th>
                        <th className="py-2.5 px-3">Sample</th>
                        <th className="py-2.5 px-3">Map to</th>
                        <th className="py-2.5 px-3">Subsidiary ledger</th>
                        <th className="py-2.5 px-3">Custom field label / type</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60">
                      {columnMappings.map((mapping, index) => (
                        <tr key={mapping.rawHeader}>
                          <td className="px-3 py-2 font-mono text-white">{mapping.rawHeader}</td>
                          <td className="px-3 py-2 text-slate-400 font-mono max-w-40 truncate" title={mapping.sampleValue}>
                            {mapping.sampleValue || <span className="text-slate-600 italic">Empty</span>}
                          </td>
                          <td className="px-3 py-2">
                            <select
                              aria-label={`Map CSV column ${mapping.rawHeader}`}
                              value={getMappingSelectionValue(mapping)}
                              onChange={event => handleMappingTargetChange(index, event.target.value)}
                              className="max-w-64 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-white"
                            >
                              <option value="skip:">Skip / Ignore</option>
                              <optgroup label="Journal entry and line fields">
                                {JOURNAL_STANDARD_FIELDS.map(field => (
                                  <option key={field.key} value={`standard:${field.key}`}>{field.label}</option>
                                ))}
                              </optgroup>
                              {existingCustomMap.size > 0 && (
                                <optgroup label="Existing journal custom fields">
                                  {Array.from(existingCustomMap.entries()).map(([key, field]) => (
                                    <option key={key} value={`existing_custom:${key}`}>
                                      {field.field_label || field.label || formatKeyLabel(key)}
                                    </option>
                                  ))}
                                </optgroup>
                              )}
                              <option value={`new_custom:${mapping.normalizedKey}`}>
                                Save as new custom field: {formatKeyLabel(mapping.normalizedKey)}
                              </option>
                            </select>
                          </td>
                          <td className="px-3 py-2">
                            {mapping.targetCategory === 'standard' && mapping.targetField === 'subsidiary_id' ? (
                              <select
                                aria-label={`Subsidiary ledger type for ${mapping.rawHeader}`}
                                value={mapping.subsidiaryType}
                                onChange={event => setColumnMappings(previous => previous.map((item, itemIndex) =>
                                  itemIndex === index ? { ...item, subsidiaryType: event.target.value } : item
                                ))}
                                className="bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-white"
                              >
                                {['Member', 'Payee', 'Payor', 'Loan', 'Cash', 'Share Capital', 'Other'].map(type => (
                                  <option key={type} value={type}>{type}</option>
                                ))}
                              </select>
                            ) : mapping.targetCategory === 'standard' && mapping.targetField === 'subsidiary_type' ? (
                              <span className="text-slate-500">From CSV</span>
                            ) : <span className="text-slate-600">—</span>}
                          </td>
                          <td className="px-3 py-2">
                            {mapping.targetCategory === 'new_custom' ? (
                              <div className="flex gap-2">
                                <input
                                  aria-label={`Custom field label for ${mapping.rawHeader}`}
                                  value={mapping.fieldLabel}
                                  onChange={event => setColumnMappings(previous => previous.map((item, itemIndex) =>
                                    itemIndex === index ? { ...item, fieldLabel: event.target.value } : item
                                  ))}
                                  className="w-32 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-white"
                                />
                                <select
                                  aria-label={`Custom field type for ${mapping.rawHeader}`}
                                  value={mapping.fieldType}
                                  onChange={event => setColumnMappings(previous => previous.map((item, itemIndex) =>
                                    itemIndex === index
                                      ? { ...item, fieldType: event.target.value as JournalColumnMapping['fieldType'] }
                                      : item
                                  ))}
                                  className="bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-white"
                                >
                                  {['Text', 'Number', 'Currency', 'Date', 'Phone', 'Email', 'Checkbox'].map(type => (
                                    <option key={type} value={type}>{type}</option>
                                  ))}
                                </select>
                              </div>
                            ) : (
                              <span className="text-slate-400">{mapping.fieldLabel}</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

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
                              {v.lines.map((l, lineIndex) => (
                                <tr key={`${l.rowNumber}-${lineIndex}`}>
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
