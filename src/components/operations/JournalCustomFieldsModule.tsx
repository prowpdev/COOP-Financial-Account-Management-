import React, { useState, useEffect, useMemo } from 'react';
import {
  Sliders,
  BookOpen,
  Plus,
  Edit2,
  Trash2,
  X,
  Search,
  AlertCircle,
  CheckCircle2,
  Sparkles,
  Shield,
  Tag,
  Save,
  RefreshCw,
  FileText
} from 'lucide-react';
import { CustomField, JournalEntry, Branch, User } from '../../types';
import { SearchableSelect, SearchableOption } from '../common/SearchableSelect';
import { api } from '../../services/api';
import { CustomFileUploadField } from '../common/CustomFileUploadField';

interface JournalCustomFieldsModuleProps {
  customFields: CustomField[];
  journalEntries?: JournalEntry[];
  branches?: Branch[];
  currentUser: User;
  onRefresh: () => void;
  onNavigateToJournals?: () => void;
}

const isJournalEntryField = (field: CustomField): boolean => {
  const ent = String(field.entity || field.entity_type || 'Member').trim().toLowerCase();
  return ent === 'journalentry' || ent === 'journal_entry' || ent === 'journal' || ent === 'journals';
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
    return Boolean(val.name || val.path || val.url || val.dataUrl || Object.keys(val).length > 0);
  }
  return Boolean(val);
};

export const JournalCustomFieldsModule: React.FC<JournalCustomFieldsModuleProps> = ({
  customFields = [],
  journalEntries: propJournals,
  branches = [],
  currentUser,
  onRefresh,
  onNavigateToJournals
}) => {
  const [journals, setJournals] = useState<JournalEntry[]>(propJournals || []);
  const [isLoadingJournals, setIsLoadingJournals] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Field Add/Edit Modal
  const [isFieldModalOpen, setIsFieldModalOpen] = useState(false);
  const [editingField, setEditingField] = useState<CustomField | null>(null);
  const [fieldToDelete, setFieldToDelete] = useState<CustomField | null>(null);
  const [isDeletingField, setIsDeletingField] = useState(false);

  const [fieldForm, setFieldForm] = useState({
    field_label: '',
    field_name: '',
    field_type: 'Text' as CustomField['field_type'],
    required: false,
    options_text: '',
    default_value: ''
  });

  // Journal Voucher Inspector & Custom Data Editor
  const [selectedJournalId, setSelectedJournalId] = useState<string>('');
  const [voucherCustomInputs, setVoucherCustomInputs] = useState<Record<string, any>>({});
  const [isSavingVoucher, setIsSavingVoucher] = useState(false);

  const showNotice = (type: 'success' | 'error', message: string) => {
    setNotice({ type, message });
    setTimeout(() => setNotice(null), 5000);
  };

  const loadJournals = async () => {
    setIsLoadingJournals(true);
    try {
      const res = await api.getJournals();
      const list: JournalEntry[] = Array.isArray(res) ? res : (res?.data || []);
      setJournals(list);
      if (list.length > 0 && !selectedJournalId) {
        setSelectedJournalId(list[0].id);
      }
    } catch (e) {
      console.error('Failed to load journal entries in JournalCustomFieldsModule:', e);
    } finally {
      setIsLoadingJournals(false);
    }
  };

  useEffect(() => {
    loadJournals();
  }, []);

  useEffect(() => {
    if (propJournals && propJournals.length > 0 && journals.length === 0) {
      setJournals(propJournals);
      if (!selectedJournalId) {
        setSelectedJournalId(propJournals[0].id);
      }
    }
  }, [propJournals]);

  const journalOptions: SearchableOption[] = useMemo(() => {
    return journals.map(j => ({
      value: j.id,
      label: j.description || j.voucher_number || j.id,
      code: j.voucher_number || 'JV',
      description: `${j.posting_date || ''} • ₱${Number(j.total_debit || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
      searchTerms: `${j.voucher_number || ''} ${j.description || ''} ${j.reference_type || ''} ${j.posting_date || ''}`
    }));
  }, [journals]);

  // Filter fields strictly to JournalEntry entity
  const allJournalFields = useMemo(() => {
    return customFields.filter(isJournalEntryField);
  }, [customFields]);

  const filteredJournalFields = useMemo(() => {
    const q = searchTerm.toLowerCase();
    return allJournalFields.filter(f => {
      const label = (f.label || f.field_label || '').toLowerCase();
      const key = (f.field_key || f.field_name || '').toLowerCase();
      return label.includes(q) || key.includes(q);
    });
  }, [allJournalFields, searchTerm]);

  // Sync selected voucher custom inputs when selection or field defaults change
  useEffect(() => {
    if (!selectedJournalId || journals.length === 0) return;
    const j = journals.find(item => item.id === selectedJournalId);
    if (j) {
      const initialValues: Record<string, any> = {};
      allJournalFields.forEach(f => {
        const key = f.field_key || f.field_name || '';
        if (key && f.default_value !== undefined && f.default_value !== '') {
          initialValues[key] = f.default_value;
        }
      });
      setVoucherCustomInputs({
        ...initialValues,
        ...(j.custom_field_values || {})
      });
    }
  }, [selectedJournalId, journals, allJournalFields]);

  const handleOpenNewField = (preset?: {
    label: string;
    name: string;
    type: CustomField['field_type'];
    req?: boolean;
    options?: string;
    defaultValue?: string;
  }) => {
    setEditingField(null);
    setFieldForm({
      field_label: preset?.label || '',
      field_name: preset?.name || '',
      field_type: preset?.type || 'Text',
      required: Boolean(preset?.req),
      options_text: preset?.options || '',
      default_value: preset?.defaultValue || ''
    });
    setIsFieldModalOpen(true);
  };

  const handleOpenEditField = (field: CustomField) => {
    setEditingField(field);
    const opts = parseFieldOptions(field.options).join(', ');
    setFieldForm({
      field_label: field.label || field.field_label || '',
      field_name: field.field_key || field.field_name || '',
      field_type: field.field_type || 'Text',
      required: Boolean(field.required || field.is_required),
      options_text: opts,
      default_value: field.default_value || ''
    });
    setIsFieldModalOpen(true);
  };

  const handleSaveField = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedLabel = fieldForm.field_label.trim();
    if (!trimmedLabel) {
      showNotice('error', 'Field Label is required.');
      return;
    }

    try {
      const options = fieldForm.options_text
        ? fieldForm.options_text.split(',').map(s => s.trim()).filter(Boolean)
        : [];
      const resolvedKey = (
        fieldForm.field_name.trim() ||
        trimmedLabel.toLowerCase().replace(/[^a-z0-9_]/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '')
      );

      if (editingField) {
        await api.updateCustomField(editingField.id, {
          entity: 'JournalEntry',
          entity_type: 'JournalEntry',
          field_label: trimmedLabel,
          field_name: resolvedKey,
          field_type: fieldForm.field_type,
          options,
          required: fieldForm.required,
          default_value: fieldForm.default_value,
          changed_by: currentUser.name,
          reason: 'Updated journal entry custom field configuration'
        });
        showNotice('success', `Custom field "${trimmedLabel}" updated successfully.`);
      } else {
        await api.createCustomField({
          entity: 'JournalEntry',
          entity_type: 'JournalEntry',
          field_label: trimmedLabel,
          field_name: resolvedKey,
          field_type: fieldForm.field_type,
          options,
          required: fieldForm.required,
          default_value: fieldForm.default_value,
          changed_by: currentUser.name,
          reason: 'Added new journal entry custom attribute'
        });
        showNotice('success', `New custom field "${trimmedLabel}" created and linked to Journal Vouchers.`);
      }

      setIsFieldModalOpen(false);
      onRefresh();
    } catch (err: any) {
      showNotice('error', err.message || 'Failed to save custom field');
    }
  };

  const handleConfirmDeleteField = async () => {
    if (!fieldToDelete) return;
    const label = fieldToDelete.label || fieldToDelete.field_label || 'Field';
    setIsDeletingField(true);
    try {
      await api.deleteCustomField(fieldToDelete.id, currentUser.name);
      showNotice('success', `Custom field "${label}" deleted successfully.`);
      setFieldToDelete(null);
      onRefresh();
    } catch (err: any) {
      showNotice('error', err.message || 'Failed to delete custom field');
    } finally {
      setIsDeletingField(false);
    }
  };

  const normalizeCustomValue = (value: any): any => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
    const pathValue = value.path || value.url || value.dataUrl;
    if (!pathValue || typeof pathValue !== 'string') return value;
    const resolved = /^https?:\/\//i.test(pathValue) || pathValue.startsWith('data:') || pathValue.startsWith('blob:')
      ? pathValue
      : pathValue.startsWith('/')
        ? `${(import.meta.env.VITE_BASE_URL || '').replace(/\/+$/, '')}${pathValue}`
        : `${(import.meta.env.VITE_BASE_URL || '').replace(/\/+$/, '')}/${pathValue.replace(/^\/+/, '')}`;

    return {
      ...value,
      path: value.path || pathValue,
      url: value.url || resolved,
      dataUrl: resolved
    };
  };

  const handleSaveVoucherCustomFields = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedJournalId) return;

    // Validate required JournalEntry custom fields
    for (const f of allJournalFields) {
      const key = f.field_key || f.field_name || '';
      const label = f.label || f.field_label || key;
      if ((f.required || f.is_required) && !hasCustomValue(voucherCustomInputs[key])) {
        showNotice('error', `"${label}" is required for this Journal Voucher.`);
        return;
      }
    }

    setIsSavingVoucher(true);
    try {
      const sanitizedValues = Object.fromEntries(
        Object.entries(voucherCustomInputs).map(([k, v]) => [k, normalizeCustomValue(v)])
      );

      await api.updateJournalCustomFields(selectedJournalId, {
        custom_field_values: sanitizedValues,
        performed_by: currentUser.name
      });

      showNotice('success', 'Journal Voucher custom field values saved to database!');
      await loadJournals();
      onRefresh();
    } catch (err: any) {
      showNotice('error', err.message || 'Failed to update Journal Voucher custom fields');
    } finally {
      setIsSavingVoucher(false);
    }
  };

  // KPI metrics
  const totalFields = allJournalFields.length;
  const checkRefConfigured = allJournalFields.some(
    f => (f.field_key || f.field_name || '').includes('check') || (f.label || f.field_label || '').toLowerCase().includes('check')
  );
  const vouchersWithCustomData = useMemo(() => {
    const keys = allJournalFields.map(f => f.field_key || f.field_name || '').filter(Boolean);
    return journals.filter(j => {
      const vals = j.custom_field_values || {};
      if (keys.length === 0) {
        return Object.values(vals).some(hasCustomValue);
      }
      return keys.some(k => hasCustomValue(vals[k]));
    }).length;
  }, [journals, allJournalFields]);
  const coverageRate = journals.length > 0 ? Math.round((vouchersWithCustomData / journals.length) * 100) : 0;

  const currentJournal = journals.find(j => j.id === selectedJournalId);
  const currentJournalBranch = currentJournal
    ? (currentJournal.branch_name || branches.find(b => b.id === currentJournal.branch_id)?.name || 'Main Branch')
    : '';

  return (
    <div className="space-y-6">
      {/* Top Banner Header */}
      <div className="bg-slate-900 rounded-2xl p-6 border border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2 text-xs font-semibold uppercase tracking-wider text-emerald-400">
            <span>Cooperative Accounting Architecture</span>
            <span>•</span>
            <span className="text-slate-400">Dynamic Journal Voucher Schema</span>
          </div>
          <h1 className="text-2xl font-bold text-white tracking-tight mt-1 flex flex-wrap items-center gap-3">
            <span>Journal Entry Custom Fields & Voucher Attributes</span>
            <span className="text-xs px-2.5 py-1 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-medium">
              Linked to Journal Vouchers
            </span>
          </h1>
          <p className="text-xs text-slate-400 mt-1 max-w-2xl">
            Configure custom fields for Journal Entries (JV, OR, CDV)—such as check numbers, payee TIN, cost centers, board resolution references, and scanned supporting vouchers—stored in the shared custom fields schema and displayed directly in Journal Vouchers.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onNavigateToJournals && (
            <button
              onClick={onNavigateToJournals}
              className="flex items-center space-x-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer transition shadow"
            >
              <BookOpen className="w-3.5 h-3.5 text-emerald-400" />
              <span>← Journal Vouchers</span>
            </button>
          )}

          <button
            id="btn-add-journal-custom-field"
            onClick={() => handleOpenNewField()}
            className="flex items-center space-x-1.5 bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-2 rounded-xl text-xs font-semibold shadow transition cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>+ Add Custom Field</span>
          </button>
        </div>
      </div>

      {notice && (
        <div
          className={`p-4 rounded-xl text-xs font-semibold flex items-center justify-between border ${
            notice.type === 'success'
              ? 'bg-emerald-950/80 border-emerald-500/50 text-emerald-300'
              : 'bg-rose-950/80 border-rose-500/50 text-rose-300'
          }`}
        >
          <div className="flex items-center space-x-2">
            {notice.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-400" />
            )}
            <span>{notice.message}</span>
          </div>
          <button onClick={() => setNotice(null)} className="text-slate-400 hover:text-white cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="bg-slate-900/80 rounded-2xl p-4 border border-slate-800 space-y-1">
          <div className="flex items-center justify-between text-slate-400 text-xs">
            <span>Configured Fields</span>
            <Sliders className="w-4 h-4 text-emerald-400" />
          </div>
          <p className="text-2xl font-black text-white font-mono">{totalFields}</p>
          <p className="text-[11px] text-slate-400">Journal voucher attributes</p>
        </div>

        <div className="bg-slate-900/80 rounded-2xl p-4 border border-slate-800 space-y-1">
          <div className="flex items-center justify-between text-slate-400 text-xs">
            <span>Total Journal Vouchers</span>
            <BookOpen className="w-4 h-4 text-blue-400" />
          </div>
          <p className="text-2xl font-black text-blue-400 font-mono">{journals.length}</p>
          <p className="text-[11px] text-slate-400">JV, OR &amp; CDV entries</p>
        </div>

        <div className="bg-slate-900/80 rounded-2xl p-4 border border-slate-800 space-y-1">
          <div className="flex items-center justify-between text-slate-400 text-xs">
            <span>Vouchers With Custom Data</span>
            <Tag className="w-4 h-4 text-amber-400" />
          </div>
          <p className="text-2xl font-black text-amber-400 font-mono">
            {vouchersWithCustomData} <span className="text-xs text-slate-400 font-normal">/ {journals.length}</span>
          </p>
          <p className="text-[11px] text-slate-400">Vouchers with attributes</p>
        </div>

        <div className="bg-slate-900/80 rounded-2xl p-4 border border-slate-800 space-y-1">
          <div className="flex items-center justify-between text-slate-400 text-xs">
            <span>Custom Data Coverage</span>
            <Shield className="w-4 h-4 text-emerald-400" />
          </div>
          <p className="text-2xl font-black text-emerald-400 font-mono">{coverageRate}%</p>
          <p className="text-[11px] text-emerald-400/80 font-medium">Audit trail ready</p>
        </div>
      </div>

      {/* Preset Recommendations Banner */}
      <div className="bg-gradient-to-r from-emerald-950/40 via-slate-900 to-slate-900 rounded-2xl p-5 border border-emerald-500/30 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center space-x-2">
            <Sparkles className="w-4 h-4 text-amber-400" />
            <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-300">
              Voucher Audit &amp; Bookkeeping Quick Presets
            </h3>
          </div>
          <span className="text-[11px] text-slate-400">Click to instantly prefill journal voucher field schema</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleOpenNewField({ label: 'Check / Bank Reference No.', name: 'check_ref_no', type: 'Text', req: false })}
            className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition border cursor-pointer ${
              checkRefConfigured
                ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/20'
                : 'bg-amber-500/20 text-amber-300 border-amber-500/40 hover:bg-amber-500/30'
            }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Check / Bank Ref No. {checkRefConfigured ? '✓ Configured' : '+ Add'}</span>
          </button>

          <button
            type="button"
            onClick={() => handleOpenNewField({ label: 'Payee / Supplier TIN', name: 'payee_tin', type: 'Text', req: false })}
            className="flex items-center space-x-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-slate-800 text-slate-200 border border-slate-700 hover:bg-slate-700 cursor-pointer"
          >
            <span>+ Payee / Supplier TIN</span>
          </button>

          <button
            type="button"
            onClick={() =>
              handleOpenNewField({
                label: 'Department / Cost Center',
                name: 'cost_center',
                type: 'Dropdown',
                req: false,
                options: 'Admin, Lending, Treasury, Operations, Marketing'
              })
            }
            className="flex items-center space-x-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-slate-800 text-slate-200 border border-slate-700 hover:bg-slate-700 cursor-pointer"
          >
            <span>+ Department / Cost Center</span>
          </button>

          <button
            type="button"
            onClick={() => handleOpenNewField({ label: 'Approved By / Signatory', name: 'approved_by_signatory', type: 'Text', req: false })}
            className="flex items-center space-x-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-slate-800 text-slate-200 border border-slate-700 hover:bg-slate-700 cursor-pointer"
          >
            <span>+ Approved By / Signatory</span>
          </button>

          <button
            type="button"
            onClick={() => handleOpenNewField({ label: 'Board Resolution Ref', name: 'board_resolution_ref', type: 'Text', req: false })}
            className="flex items-center space-x-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-slate-800 text-slate-200 border border-slate-700 hover:bg-slate-700 cursor-pointer"
          >
            <span>+ Board Resolution Ref</span>
          </button>

          <button
            type="button"
            onClick={() => handleOpenNewField({ label: 'Supporting Voucher Scan', name: 'supporting_voucher_scan', type: 'PDF', req: false })}
            className="flex items-center space-x-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-slate-800 text-slate-200 border border-slate-700 hover:bg-slate-700 cursor-pointer"
          >
            <span>+ Supporting Voucher Scan (PDF)</span>
          </button>

          <button
            type="button"
            onClick={() => handleOpenNewField({ label: 'Audit Remarks', name: 'audit_remarks', type: 'Text', req: false })}
            className="flex items-center space-x-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-slate-800 text-cyan-300 border border-slate-700 hover:bg-slate-700 cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5 text-cyan-400" />
            <span>+ Audit Remarks</span>
          </button>
        </div>
      </div>

      {/* Main Grid: Custom Fields Directory on Left, Journal Voucher Inspector on Right */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Configured Fields Directory (7 Cols) */}
        <div className="lg:col-span-7 space-y-4">
          <div className="bg-slate-900 rounded-2xl p-5 border border-slate-800 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-white">Configured Journal Entry Attributes</h2>
                <p className="text-xs text-slate-400">
                  Active custom attributes shown in JV / OR / CDV creation, editing, and Journal Voucher views.
                </p>
              </div>

              {/* Search Bar */}
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  placeholder="Filter fields by name or key..."
                  value={searchTerm}
                  onChange={e => setSearchTerm(e.target.value)}
                  className="w-full pl-8 pr-3 py-1.5 bg-slate-950 border border-slate-700 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            {/* Fields List */}
            {filteredJournalFields.length === 0 ? (
              <div className="text-center py-10 border border-dashed border-slate-800 rounded-2xl space-y-2">
                <Sliders className="w-8 h-8 text-slate-600 mx-auto" />
                <p className="text-xs text-slate-400">
                  {allJournalFields.length === 0
                    ? 'No journal entry custom fields configured yet.'
                    : 'No custom fields found matching your filter.'}
                </p>
                <button
                  onClick={() => handleOpenNewField()}
                  className="text-xs text-emerald-400 hover:underline font-semibold cursor-pointer"
                >
                  Create your first journal custom field
                </button>
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredJournalFields.map(f => {
                  const key = f.field_key || f.field_name || '';
                  const label = f.label || f.field_label || 'Field';
                  const isRequired = Boolean(f.required || f.is_required);
                  const opts = parseFieldOptions(f.options);
                  const populatedCount = journals.filter(
                    j => hasCustomValue(j.custom_field_values?.[key])
                  ).length;
                  const popPercent = journals.length > 0 ? Math.round((populatedCount / journals.length) * 100) : 0;

                  return (
                    <div
                      key={f.id}
                      className="p-4 rounded-xl border bg-slate-950/80 border-slate-800 hover:border-slate-700 transition flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-bold text-white">{label}</span>
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 font-mono">
                            {f.field_type}
                          </span>
                          <span
                            className={`text-[10px] px-1.5 py-0.5 rounded font-semibold ${
                              isRequired
                                ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                                : 'bg-slate-800 text-slate-400'
                            }`}
                          >
                            {isRequired ? 'Mandatory' : 'Optional'}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400">
                          <span className="font-mono text-emerald-400">field_key: {key}</span>
                          <span>•</span>
                          <span>
                            Filled in <strong className="text-slate-200">{populatedCount}/{journals.length}</strong> vouchers ({popPercent}%)
                          </span>
                          {opts.length > 0 && (
                            <>
                              <span>•</span>
                              <span>{opts.length} dropdown choices</span>
                            </>
                          )}
                        </div>
                      </div>

                      {/* Action buttons */}
                      <div className="flex items-center space-x-1.5 self-end sm:self-auto shrink-0">
                        <button
                          onClick={() => handleOpenEditField(f)}
                          className="p-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white rounded-lg text-xs cursor-pointer transition"
                          title="Edit Custom Field"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => setFieldToDelete(f)}
                          className="p-1.5 bg-slate-800 hover:bg-rose-900/60 text-slate-400 hover:text-rose-300 rounded-lg text-xs cursor-pointer transition"
                          title="Delete Custom Field"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Interactive Journal Voucher Inspector (5 Cols) */}
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-slate-900 rounded-2xl p-5 border border-slate-800 space-y-4">
            <div>
              <div className="flex items-center space-x-2 text-xs font-bold uppercase tracking-wider text-emerald-400">
                <BookOpen className="w-3.5 h-3.5" />
                <span>Journal Voucher Inspector &amp; Attribute Editor</span>
              </div>
              <h2 className="text-base font-bold text-white mt-1">Assign &amp; Edit Voucher Custom Data</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Inspect any posted Journal Voucher and update its custom attributes directly without altering its balanced debit/credit lines.
              </p>
            </div>

            {/* Journal Selector Dropdown */}
            <div>
              <label className="text-xs font-semibold text-slate-300 block mb-1">
                Select Journal Voucher {isLoadingJournals ? '(Loading...)' : ''}
              </label>
              <SearchableSelect
                options={journalOptions}
                value={selectedJournalId}
                onChange={setSelectedJournalId}
                placeholder="Search voucher number, particulars, or date..."
                searchPlaceholder="Type voucher #, particulars, or date..."
                icon={<BookOpen className="w-3.5 h-3.5 text-emerald-400" />}
                alwaysShowSearch={true}
              />
            </div>

            {/* Selected Journal Summary Badge */}
            {currentJournal && (
              <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 space-y-1.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-white truncate">
                    {currentJournal.description || 'Journal Entry'}
                  </span>
                  <span className="font-mono text-emerald-400 text-[11px] font-semibold bg-emerald-500/10 px-2 py-0.5 rounded shrink-0">
                    {currentJournal.voucher_number}
                  </span>
                </div>
                <div className="text-[11px] text-slate-400 flex flex-wrap gap-x-3 gap-y-1">
                  <span>Date: {currentJournal.posting_date}</span>
                  <span>•</span>
                  <span>
                    Total: ₱{Number(currentJournal.total_debit || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                  <span>•</span>
                  <span>Branch: {currentJournalBranch}</span>
                  <span>•</span>
                  <span className={currentJournal.status === 'Reversed' ? 'text-rose-400 font-semibold' : 'text-emerald-400 font-semibold'}>
                    {currentJournal.status || 'Posted'}
                  </span>
                </div>
              </div>
            )}

            {/* Dynamic Custom Field Form */}
            <form onSubmit={handleSaveVoucherCustomFields} className="space-y-4 pt-2 border-t border-slate-800">
              {allJournalFields.length === 0 ? (
                <div className="p-4 rounded-xl border border-dashed border-slate-800 text-center text-xs text-slate-400 space-y-2">
                  <p>Add a Journal Entry custom field on the left to assign values to vouchers here.</p>
                  <button
                    type="button"
                    onClick={() => handleOpenNewField()}
                    className="text-emerald-400 hover:underline font-semibold cursor-pointer"
                  >
                    + Add Custom Field
                  </button>
                </div>
              ) : (
                allJournalFields.map(f => {
                  const key = f.field_key || f.field_name || '';
                  const label = f.label || f.field_label || key;
                  const fieldType = f.field_type;
                  const value = voucherCustomInputs[key] ?? '';
                  const opts = parseFieldOptions(f.options);

                  return (
                    <div key={f.id} className="space-y-1">
                      <label className="text-xs font-medium text-slate-300">
                        {label}
                        {Boolean(f.required || f.is_required) && <span className="text-rose-400 ml-1">*</span>}
                      </label>

                      {['file', 'image', 'document', 'pdf'].includes(String(fieldType).toLowerCase()) ? (
                        <CustomFileUploadField
                          label={label}
                          fieldType={fieldType}
                          required={Boolean(f.required || f.is_required)}
                          value={value}
                          onChange={val =>
                            setVoucherCustomInputs({
                              ...voucherCustomInputs,
                              [key]: val
                            })
                          }
                        />
                      ) : fieldType === 'Dropdown' ? (
                        <select
                          value={typeof value === 'string' ? value : ''}
                          onChange={e =>
                            setVoucherCustomInputs({
                              ...voucherCustomInputs,
                              [key]: e.target.value
                            })
                          }
                          className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white cursor-pointer"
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
                          value={typeof value === 'string' ? value : ''}
                          onChange={e =>
                            setVoucherCustomInputs({
                              ...voucherCustomInputs,
                              [key]: e.target.value
                            })
                          }
                          className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-emerald-500"
                        />
                      ) : (
                        <input
                          type={fieldType === 'Number' || fieldType === 'Currency' ? 'number' : fieldType === 'Email' ? 'email' : 'text'}
                          step={fieldType === 'Currency' || fieldType === 'Number' ? 'any' : undefined}
                          value={typeof value === 'object' ? '' : String(value ?? '')}
                          onChange={e =>
                            setVoucherCustomInputs({
                              ...voucherCustomInputs,
                              [key]: e.target.value
                            })
                          }
                          placeholder={f.default_value ? `${f.default_value}` : `Enter ${label}...`}
                          className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-emerald-500"
                        />
                      )}
                    </div>
                  );
                })
              )}

              <button
                type="submit"
                disabled={isSavingVoucher || !selectedJournalId || allJournalFields.length === 0 || currentJournal?.status === 'Reversed'}
                className="w-full flex items-center justify-center space-x-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white py-2.5 rounded-xl text-xs font-semibold cursor-pointer shadow transition"
              >
                {isSavingVoucher ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Saving Voucher Attributes...</span>
                  </>
                ) : (
                  <>
                    <Save className="w-3.5 h-3.5" />
                    <span>Save Voucher Custom Fields</span>
                  </>
                )}
              </button>
            </form>
          </div>
        </div>
      </div>

      {/* Modal: Add or Edit Custom Field */}
      {isFieldModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl animate-in zoom-in-95 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-bold text-white">
                  {editingField ? 'Edit Journal Entry Custom Field' : 'Create Journal Entry Custom Field'}
                </h3>
                <p className="text-xs text-slate-400">
                  Custom fields appear automatically on JV / OR / CDV entry modals and Journal Voucher views.
                </p>
              </div>
              <button
                onClick={() => setIsFieldModalOpen(false)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Quick Templates / Presets */}
            {!editingField && (
              <div className="p-3 bg-slate-950/70 border border-slate-800 rounded-xl space-y-1.5">
                <div className="text-[11px] font-semibold text-slate-300 flex items-center space-x-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                  <span>Quick Voucher &amp; Document Presets:</span>
                </div>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {[
                    { label: 'Check / Bank Reference No.', key: 'check_ref_no', type: 'Text' as const, req: false },
                    { label: 'Payee / Supplier TIN', key: 'payee_tin', type: 'Text' as const, req: false },
                    { label: 'Approved By / Signatory', key: 'approved_by_signatory', type: 'Text' as const, req: false },
                    { label: 'Supporting Voucher Scan', key: 'supporting_voucher_scan', type: 'PDF' as const, req: false },
                    { label: 'Official Receipt Scan', key: 'or_scan', type: 'Image' as const, req: false },
                    { label: 'Supporting Attachments', key: 'supporting_attachments', type: 'File' as const, req: false },
                  ].map(preset => (
                    <button
                      key={preset.key}
                      type="button"
                      onClick={() => {
                        setFieldForm({
                          field_label: preset.label,
                          field_name: preset.key,
                          field_type: preset.type,
                          required: preset.req,
                          options_text: '',
                          default_value: ''
                        });
                      }}
                      className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 text-[10px] font-medium transition cursor-pointer"
                    >
                      + {preset.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <form onSubmit={handleSaveField} className="space-y-4">
              <div>
                <label className="text-xs text-slate-300 font-medium">Field Label *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Check / Bank Reference No."
                  value={fieldForm.field_label}
                  onChange={e => {
                    const label = e.target.value;
                    const autoKey = label.toLowerCase().replace(/[^a-z0-9_]/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '');
                    setFieldForm({
                      ...fieldForm,
                      field_label: label,
                      field_name: editingField ? fieldForm.field_name : autoKey
                    });
                  }}
                  className="w-full mt-1 bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-slate-300 font-medium">System Field Key</label>
                  <input
                    type="text"
                    required
                    placeholder="check_ref_no"
                    value={fieldForm.field_name}
                    onChange={e => setFieldForm({ ...fieldForm, field_name: e.target.value })}
                    className="w-full mt-1 bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs font-mono text-emerald-400"
                  />
                </div>

                <div>
                  <label className="text-xs text-slate-300 font-medium">Data Type</label>
                  <select
                    value={fieldForm.field_type}
                    onChange={e => setFieldForm({ ...fieldForm, field_type: e.target.value as CustomField['field_type'] })}
                    className="w-full mt-1 bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white cursor-pointer"
                  >
                    <option value="Text">Text (Single-line)</option>
                    <option value="Number">Number (Numeric value)</option>
                    <option value="Date">Date (Calendar picker)</option>
                    <option value="Dropdown">Dropdown (Select options)</option>
                    <option value="Currency">Currency (Amount ₱)</option>
                    <option value="Phone">Phone (Mobile/Landline)</option>
                    <option value="Email">Email Address</option>
                    <option value="Image">Image / Photo (OR, Check Scan)</option>
                    <option value="PDF">PDF (Voucher, Invoice, Resolution)</option>
                    <option value="Document">Document (Word, Excel, Scans)</option>
                    <option value="File">File (Any attachment / archive)</option>
                  </select>
                </div>
              </div>

              {fieldForm.field_type === 'Dropdown' && (
                <div>
                  <label className="text-xs text-slate-300 font-medium">Dropdown Options (Comma-separated)</label>
                  <input
                    type="text"
                    placeholder="e.g. Admin, Lending, Treasury, Operations"
                    value={fieldForm.options_text}
                    onChange={e => setFieldForm({ ...fieldForm, options_text: e.target.value })}
                    className="w-full mt-1 bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white"
                  />
                </div>
              )}

              <div>
                <label className="text-xs text-slate-300 font-medium">Default Placeholder Value</label>
                <input
                  type="text"
                  placeholder="Optional default value..."
                  value={fieldForm.default_value}
                  onChange={e => setFieldForm({ ...fieldForm, default_value: e.target.value })}
                  className="w-full mt-1 bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white"
                />
              </div>

              <div className="flex items-center space-x-2 pt-2">
                <input
                  type="checkbox"
                  id="chk-journal-field-required-modal"
                  checked={fieldForm.required}
                  onChange={e => setFieldForm({ ...fieldForm, required: e.target.checked })}
                  className="rounded border-slate-700 text-emerald-600 focus:ring-0 cursor-pointer"
                />
                <label htmlFor="chk-journal-field-required-modal" className="text-xs text-slate-300 font-medium cursor-pointer">
                  Mandatory Field (Required when posting a Journal Voucher)
                </label>
              </div>

              <div className="flex justify-end space-x-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsFieldModalOpen(false)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs rounded-xl cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-xl cursor-pointer shadow"
                >
                  {editingField ? 'Save Changes' : 'Create Custom Field'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Confirm Custom Field Deletion */}
      {fieldToDelete && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-start space-x-3">
              <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-400">
                <AlertCircle className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-white">Delete Journal Custom Field?</h3>
                <p className="text-xs text-slate-400">
                  Are you sure you want to delete{' '}
                  <span className="font-semibold text-white">
                    "{fieldToDelete.label || fieldToDelete.field_label || 'Field'}"
                  </span>
                  ? Existing journal voucher values for this attribute will no longer appear in configured columns.
                </p>
              </div>
            </div>

            <div className="flex justify-end space-x-2 pt-3 border-t border-slate-800">
              <button
                type="button"
                disabled={isDeletingField}
                onClick={() => setFieldToDelete(null)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs rounded-xl cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeletingField}
                onClick={handleConfirmDeleteField}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-xs font-semibold rounded-xl cursor-pointer shadow"
              >
                {isDeletingField ? 'Deleting...' : 'Delete Field'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
