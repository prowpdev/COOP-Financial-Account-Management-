import React, { useState, useEffect, useMemo } from 'react';
import {
  CreditCard,
  Plus,
  ArrowDownRight,
  Calculator,
  Receipt,
  CheckCircle2,
  Calendar,
  X,
  Building2,
  AlertCircle,
  UserPlus,
  RefreshCw,
  Eye,
  FileText,
  Pencil,
  Layers,
  ShieldCheck,
  Clock,
  Check,
  Wallet,
  Sparkles,
  ArrowLeft
} from 'lucide-react';
import { ExcelGridTable, ExcelColumn } from '../common/ExcelGridTable';
import { SearchableSelect } from '../common/SearchableSelect';
import { LoanApplicationsView } from './LoanApplicationsView';
import { IndividualLoanLedgerModal } from './IndividualLoanLedgerModal';
import { api } from '../../services/api';
import { Branch, CashAccount, Loan, LoanProduct, Member, ShareCapitalAccount, User } from '../../types';

const getTodayIso = () => new Date().toISOString().split('T')[0];

const addMonthsIso = (dateStr: string, months: number) => {
  const base = dateStr && /^\d{4}-\d{2}-\d{2}$/.test(dateStr)
    ? new Date(`${dateStr}T00:00:00Z`)
    : new Date();
  base.setUTCMonth(base.getUTCMonth() + months);
  return base.toISOString().split('T')[0];
};

interface LoansModuleProps {
  branches: Branch[];
  loanProducts: LoanProduct[];
  cashAccounts: CashAccount[];
  currentUser: User;
  selectedBranchId?: string;
  onSelectBranch?: (id: string) => void;
}
const loanStatuses = {
  Draft: 'Draft',
  Submitted: 'Submitted',
  Approved: 'Approved',
  Released: 'Released',
  Active: 'Active',
  'Fully Paid': 'Fully Paid',
  'Past Due': 'Past Due',
  Restructured: 'Restructured',
};
export const LoansModule: React.FC<LoansModuleProps> = ({
  branches = [],
  loanProducts = [],
  cashAccounts = [],
  currentUser,
  selectedBranchId,
  onSelectBranch
}) => {
  const [loans, setLoans] = useState<Loan[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [shareCapitalAccounts, setShareCapitalAccounts] = useState<ShareCapitalAccount[]>([]);
  const [selectedBranch, setSelectedBranch] = useState(selectedBranchId || 'all');
  const [isLoading, setIsLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);

  // Sub-tab Navigation (Active Loans vs Loan Applications)
  const [loansSubTab, setLoansSubTab] = useState<'active' | 'applications'>('active');
  const [pendingAppsCount, setPendingAppsCount] = useState<number>(0);

  const [editLoan, setEditLoan] = useState<Loan | null>(null);
  const [editError, setEditError] = useState<string | null>(null);

  // Apply/Originate Modal State
  const [isOriginating, setIsOriginating] = useState(false);
  const [originateError, setOriginateError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSeedingMembers, setIsSeedingMembers] = useState(false);
  const [updateLoanForm, setupdateLoanForm] = useState<any>({
    id: '',
    loan_account_no: '',
    member_id: '',
    loan_product_id: '',
    product_version: 1,
    branch_id: '',
    principal_amount: 0,
    annual_interest_rate: 0,
    interest_calculation_method: 'PMT',
    term_months: 12,
    payment_frequency: 'Monthly',
    disbursement_date: '',
    first_due_date: '',
    maturity_date: '',
    processing_fee: 0,
    service_fee: 0,
    net_disbursed: 0,
    disbursed_from_cash_account_id: '',
    status: 'Active',
    current_balance: 0,
    total_principal_paid: 0,
    total_interest_paid: 0,
    total_penalty_paid: 0,
    total_fees_paid: 0,
    guarantor_name: '',
    collateral_description: '',
    purpose: '',
    notes: '',
    member_name: '',
    member_no: '',
    product_name: '',
    branch_name: ''
  });
  const [origForm, setOrigForm] = useState({
    submission_mode: 'originate' as 'originate' | 'application',
    member_id: '',
    loan_product_id: '',
    principal_amount: 30000,
    term_months: 12,
    cash_account_id: '',
    branch_id: '',
    service_fee: 250,
    other_fee: 100,
    disbursement_date: getTodayIso(),
    first_due_date: addMonthsIso(getTodayIso(), 1),
    purpose: '',
    guarantor_name: '',
    collateral_description: ''
  });
  const [previewSchedule, setPreviewSchedule] = useState<any>(null);

  // Repayment Modal State (with Date Selection, Advance Payment & 2-Step Confirmation)
  const [selectedLoanForRepay, setSelectedLoanForRepay] = useState<Loan | null>(null);
  const [repayAmount, setRepayAmount] = useState('');
  const [repayPaymentDate, setRepayPaymentDate] = useState(getTodayIso());
  const [repayMode, setRepayMode] = useState<'installment' | 'payoff'>('installment');
  const [repayCashAccount, setRepayCashAccount] = useState('');
  const [repayNotes, setRepayNotes] = useState('');
  const [repayUnpaidSchedules, setRepayUnpaidSchedules] = useState<any[]>([]);
  const [repayConfirmStep, setRepayConfirmStep] = useState(false);
  const [repayConfirmChecked, setRepayConfirmChecked] = useState(false);
  const [repayError, setRepayError] = useState<string | null>(null);
  const [isRepaying, setIsRepaying] = useState(false);

  // Schedule View Modal State
  const [selectedLoanForSchedule, setSelectedLoanForSchedule] = useState<Loan | null>(null);
  const [selectedLoanForLedger, setSelectedLoanForLedger] = useState<Loan | null>(null);
  const [loanScheduleData, setLoanScheduleData] = useState<any[]>([]); // total_installment
  const [isLoadingSchedule, setIsLoadingSchedule] = useState(false);
  const [currentBillDue, setCurrentBillDue] = useState<number>(0);

  const handleRepayBtn = async (
    event: React.MouseEvent<HTMLButtonElement>,
    row: Loan
  ) => {
    event.preventDefault();

    const todayIso = getTodayIso();
    setSelectedLoanForRepay(row);
    setRepayError(null);
    setRepayPaymentDate(todayIso);
    setRepayMode('installment');
    setRepayNotes('');
    setRepayConfirmStep(false);
    setRepayConfirmChecked(false);
    setRepayUnpaidSchedules([]);
    if (cashAccounts.length > 0 && !repayCashAccount) {
      setRepayCashAccount(cashAccounts[0].id);
    }

    const currentBal = Number(Number(row.current_balance || 0).toFixed(2));

    try {
      const res = await api.getLoanSchedule(row.id);
      const schedules = Array.isArray(res.data) ? res.data : [];
      const unpaid = schedules
        .filter((item) => String(item.status).toLowerCase() !== 'paid')
        .sort((a, b) => Number(a.installment_no || 0) - Number(b.installment_no || 0));
      setRepayUnpaidSchedules(unpaid);

      const nextSchedule = unpaid[0];

      if (!nextSchedule) {
        setCurrentBillDue(0);
        setRepayAmount(currentBal > 0 ? currentBal.toFixed(2) : '0.00');
        return;
      }

      const principal = Number(nextSchedule.principal || 0);
      const interest = Number(nextSchedule.interest || 0);
      const fee = Number(nextSchedule.fee || 0);

      const paidPrincipal = Number(nextSchedule.paid_principal || 0);
      const paidInterest = Number(nextSchedule.paid_interest || 0);
      const paidFee = Number(nextSchedule.paid_fee || 0);

      // Calculate what remains for THIS installment
      const remainingPrincipal = Math.max(0, principal - paidPrincipal);
      const remainingInterest = Math.max(0, interest - paidInterest);
      const remainingFee = Math.max(0, fee - paidFee);

      const remainingDue = Number((remainingPrincipal + remainingInterest + remainingFee).toFixed(2));

      setCurrentBillDue(remainingDue);
      setRepayAmount(remainingDue > 0 ? remainingDue.toFixed(2) : (currentBal > 0 ? currentBal.toFixed(2) : '0.00'));
    } catch (error) {
      console.error('Failed to load loan schedule:', error);
      setCurrentBillDue(0);
      setRepayAmount(currentBal > 0 ? currentBal.toFixed(2) : '0.00');
    }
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

  const loadData = async () => {
    setIsLoading(true);
    try {
      const [lRes, mRes, aRes, cbuRes] = await Promise.all([
        api.getLoans(selectedBranch),
        api.getMembers(selectedBranch),
        api.getLoanApplications({ branchId: selectedBranch, status: 'Pending' }),
        api.getShareCapitalAccounts(selectedBranch).catch(() => ({ data: [] }))
      ]);
      const safeLoans = Array.isArray(lRes.data) ? lRes.data : [];
      const safeMembers = Array.isArray(mRes.data) ? mRes.data : [];
      const applications = Array.isArray(aRes.data) ? aRes.data : [];
      const safeCbu = Array.isArray(cbuRes.data) ? cbuRes.data : [];
      setLoans(safeLoans);
      setMembers(safeMembers);
      setShareCapitalAccounts(safeCbu);
      const pendingApps = applications.filter(
        app => app.status === 'Pending'
      ).length;
      setPendingAppsCount(pendingApps);
    } catch (err) {
      console.error(err);
      setLoans([]);
      setMembers([]);
      setShareCapitalAccounts([]);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [selectedBranch]);

  // Synchronize origForm defaults as data populates (prefer Standard Loan LP-STD)
  useEffect(() => {
    if (loanProducts.length > 0 && !origForm.loan_product_id) {
      const stdProd = loanProducts.find(p => (p.code === 'LP-STD' || p.id === 'lp_standard') && p.active);
      const defaultProd = stdProd || loanProducts.find(p => p.active) || loanProducts[0];
      setOrigForm(prev => ({
        ...prev,
        loan_product_id: defaultProd.id,
        term_months: defaultProd.default_term_months || prev.term_months || 12,
        principal_amount: Math.max(defaultProd.min_amount || 10000, prev.principal_amount || 30000),
        service_fee: defaultProd.service_fee_fixed ?? 250,
        other_fee: (defaultProd as any).other_fee ?? (defaultProd as any).other_fees ?? 100
      }));
    }
  }, [loanProducts]);

  useEffect(() => {
    if (members.length > 0 && !origForm.member_id) {
      setOrigForm(prev => ({ ...prev, member_id: members[0].id }));
    }
  }, [members]);

  useEffect(() => {
    if (cashAccounts.length > 0 && !origForm.cash_account_id) {
      setOrigForm(prev => ({ ...prev, cash_account_id: cashAccounts[0].id }));
    }
    if (cashAccounts.length > 0 && !repayCashAccount) {
      setRepayCashAccount(cashAccounts[0].id);
    }
  }, [cashAccounts]);

  useEffect(() => {
    if (branches.length > 0 && !origForm.branch_id) {
      setOrigForm(prev => ({ ...prev, branch_id: branches[0].id }));
    }
  }, [branches]);

  // Open Originate modal with smart pre-population (Standard Loan default)
  const handleOpenOriginate = (presetMode: 'originate' | 'application' = 'originate') => {
    setOriginateError(null);
    const activeProducts = loanProducts.filter(p => p.active);
    const stdProd = activeProducts.find(p => p.code === 'LP-STD' || p.id === 'lp_standard');
    const defaultProd = stdProd || activeProducts[0] || loanProducts[0];
    const defaultBranch = branches.find(b => b.id === (selectedBranch !== 'all' ? selectedBranch : 'branch_tar')) || branches[0];
    const availableMembers = selectedBranch !== 'all'
      ? members.filter(m => m.branch_id === selectedBranch)
      : members;
    const defaultMember = (availableMembers[0] || members[0])?.id || '';
    const defaultCash = cashAccounts[0]?.id || 'cash_01';
    const defaultPrincipal = defaultProd?.min_amount ? Math.max(defaultProd.min_amount, 20000) : 30000;
    const defaultTerm = defaultProd?.default_term_months || 12;
    const defaultServFee = defaultProd?.service_fee_fixed ?? 250;
    const defaultOtherFee = (defaultProd as any)?.other_fee ?? (defaultProd as any)?.other_fees ?? 100;
    const todayIso = getTodayIso();
    const firstDueIso = addMonthsIso(todayIso, 1);

    setOrigForm({
      submission_mode: presetMode,
      member_id: defaultMember,
      loan_product_id: defaultProd?.id || '',
      principal_amount: defaultPrincipal,
      term_months: defaultTerm,
      cash_account_id: defaultCash,
      branch_id: defaultBranch?.id || 'branch_tar',
      service_fee: defaultServFee,
      other_fee: defaultOtherFee,
      disbursement_date: todayIso,
      first_due_date: firstDueIso,
      purpose: 'Standard cooperative livelihood & personal credit facility',
      guarantor_name: '',
      collateral_description: ''
    });

    if (defaultProd) {
      api.calculateSchedule({
        principal: defaultPrincipal,
        annual_rate: defaultProd.annual_interest_rate,
        term_months: defaultTerm,
        frequency: defaultProd.payment_frequency,
        method: defaultProd.interest_calculation_method,
        start_date: todayIso,
        service_fee: defaultServFee,
        other_fee: defaultOtherFee,
        loan_product_id: defaultProd.id
      }).then(res => {
        if (res && res.data) setPreviewSchedule(res.data);
      }).catch(console.error);
    }

    setIsOriginating(true);
  };

  // Seed sample members directly if table is empty
  const handleSeedMembers = async () => {
    setIsSeedingMembers(true);
    setOriginateError(null);
    try {
      await api.seedSampleMembers();
      await loadData();
      setNotice('Cooperative demo members loaded! You can now select a borrower.');
      setTimeout(() => setNotice(null), 5000);
    } catch (err: any) {
      setOriginateError(err.message || 'Failed to seed sample members');
    } finally {
      setIsSeedingMembers(false);
    }
  };

  // Update schedule preview when product, principal, term, or disbursement date changes
  useEffect(() => {
    const prod = loanProducts.find(p => p.id === origForm.loan_product_id);
    if (!prod || !origForm.principal_amount || origForm.principal_amount <= 0) {
      setPreviewSchedule(null);
      return;
    }

    api.calculateSchedule({
      principal: origForm.principal_amount,
      annual_rate: prod.annual_interest_rate,
      term_months: origForm.term_months || prod.default_term_months || 12,
      frequency: prod.payment_frequency,
      method: prod.interest_calculation_method,
      start_date: origForm.disbursement_date || getTodayIso(),
      service_fee: origForm.service_fee,
      other_fee: origForm.other_fee,
      loan_product_id: prod.id
    }).then(res => {
      if (res && res.data) {
        setPreviewSchedule(res.data);
      }
    }).catch(console.error);
  }, [origForm.loan_product_id, origForm.principal_amount, origForm.term_months, origForm.service_fee, origForm.other_fee, origForm.disbursement_date, loanProducts]);

  const handleOriginate = async (e: React.FormEvent) => {
    e.preventDefault();
    setOriginateError(null);

    if (!origForm.member_id) {
      setOriginateError('Please select a borrowing cooperative member.');
      return;
    }
    if (!origForm.loan_product_id) {
      setOriginateError('Please select a loan product.');
      return;
    }
    if (!origForm.principal_amount || origForm.principal_amount <= 0) {
      setOriginateError('Principal amount must be a positive number greater than zero.');
      return;
    }

    const prod = loanProducts.find(p => p.id === origForm.loan_product_id);
    if (prod?.min_amount && origForm.principal_amount < prod.min_amount) {
      setOriginateError(`Principal amount (₱${origForm.principal_amount.toLocaleString()}) cannot be less than minimum ₱${prod.min_amount.toLocaleString()} for ${prod.name}.`);
      return;
    }
    if (prod?.max_amount && origForm.principal_amount > prod.max_amount) {
      setOriginateError(`Principal amount (₱${origForm.principal_amount.toLocaleString()}) cannot exceed maximum ₱${prod.max_amount.toLocaleString()} for ${prod.name}.`);
      return;
    }
    if (prod?.guarantor_required && !origForm.guarantor_name.trim()) {
      setOriginateError(`Co-maker / Guarantor name is required for ${prod.name}.`);
      return;
    }
    if (prod?.collateral_required && !origForm.collateral_description.trim()) {
      setOriginateError(`Collateral description is required for ${prod.name}.`);
      return;
    }

    setIsSubmitting(true);
    try {
      const payload = {
        member_id: origForm.member_id,
        loan_product_id: origForm.loan_product_id,
        principal_amount: origForm.principal_amount,
        applied_amount: origForm.principal_amount,
        term_months: origForm.term_months,
        cash_account_id: origForm.cash_account_id,
        branch_id: origForm.branch_id,
        service_fee: origForm.service_fee,
        other_fee: origForm.other_fee,
        disbursement_date: origForm.disbursement_date,
        first_due_date: origForm.first_due_date,
        purpose: origForm.purpose.trim() || `${prod?.name || 'Standard Loan'} credit facility`,
        guarantor_name: origForm.guarantor_name.trim() || undefined,
        collateral_description: origForm.collateral_description.trim() || undefined,
        performed_by: currentUser.name
      };

      if (origForm.submission_mode === 'application') {
        const res = await api.applyLoan(payload);
        setIsOriginating(false);
        const appNo = res.data?.application_no || 'New Application';
        setNotice(`Loan application ${appNo} submitted for Credit Committee approval.`);
        setTimeout(() => setNotice(null), 6000);
        await loadData();
      } else {
        const res = await api.originateLoan(payload);
        setIsOriginating(false);
        const loanNo = res.data?.loan_account_no || 'New Loan';
        const jvNo = res.accounting_posting?.journal_entry?.voucher_number || 'Posted';
        setNotice(`Loan ${loanNo} originated and disbursed! Journal voucher ${jvNo} posted to General Ledger.`);
        setTimeout(() => setNotice(null), 6000);
        await loadData();
      }
    } catch (err: any) {
      setOriginateError(err.message || 'Failed to process loan request');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Validate Step 1 -> Advance to Step 2 Confirmation
  const handleProceedToRepayConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedLoanForRepay) return;
    setRepayError(null);

    const numAmount = parseFloat(repayAmount);
    if (isNaN(numAmount) || numAmount <= 0) {
      setRepayError('Repayment amount must be a positive number greater than zero.');
      return;
    }

    if (!repayPaymentDate || !/^\d{4}-\d{2}-\d{2}$/.test(repayPaymentDate)) {
      setRepayError('Please select a valid payment date.');
      return;
    }

    if (!repayCashAccount && cashAccounts.length === 0) {
      setRepayError('Please select a receiving cash or bank account.');
      return;
    }

    setRepayConfirmChecked(false);
    setRepayConfirmStep(true);
  };

  const handleRepay = async () => {
    if (!selectedLoanForRepay) return;
    if (!repayConfirmChecked) {
      setRepayError('Please check the confirmation box to proceed.');
      return;
    }
    setRepayError(null);

    const numAmount = parseFloat(repayAmount);
    if (isNaN(numAmount) || numAmount <= 0) {
      setRepayError('Repayment amount must be a positive number greater than zero.');
      return;
    }

    const roundedAmount = Number(numAmount.toFixed(2));
    const nextDue = repayUnpaidSchedules[0]?.due_date;
    const isAdvance = Boolean((nextDue && repayPaymentDate < nextDue) || repayPaymentDate > getTodayIso());

    setIsRepaying(true);
    try {
      const res = await api.repayLoan(selectedLoanForRepay.id, {
        amount: roundedAmount,
        payment_date: repayPaymentDate,
        payment_mode: repayMode,
        cash_account_id: repayCashAccount || cashAccounts[0]?.id || 'cash_01',
        performed_by: currentUser.name,
        notes: repayNotes.trim() || `${isAdvance ? 'Advance collection' : 'Over-the-counter collection'} (${repayPaymentDate}) by ${currentUser.name}`,
        loan_product_id: selectedLoanForRepay.loan_product_id,
        member_id: selectedLoanForRepay.member_id,
        branch_id: selectedLoanForRepay.branch_id
      });
      const paymentObj = res.payment || (res as any).data?.payment;
      const allocObj = res.allocation || (res as any).data?.allocation;
      setSelectedLoanForRepay(null);
      setRepayConfirmStep(false);
      setRepayConfirmChecked(false);
      setNotice(
        `Repayment OR #${paymentObj?.receipt_no || paymentObj?.reference_id || 'Posted'} dated ${repayPaymentDate}${isAdvance ? ' (Advance)' : ''} processed! Allocated: Principal ₱${Number(allocObj?.principal_amount ?? paymentObj?.principal_amount ?? 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}, Interest ₱${Number(allocObj?.interest_amount ?? paymentObj?.interest_amount ?? 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}.`
      );
      setTimeout(() => setNotice(null), 6000);
      await loadData();
    } catch (err: any) {
      setRepayError(err.message || 'Failed to process loan repayment');
    } finally {
      setIsRepaying(false);
    }
  };

  const handleUpdateLoan = async (e: React.FormEvent) => {
    e.preventDefault();
    setEditError(null);
    setIsSubmitting(true);
    try {
      const loanId = updateLoanForm.id;
      const status = updateLoanForm.status;

      await api.updateLoan(loanId, {
        status,
        notes: updateLoanForm.notes,
        purpose: updateLoanForm.purpose,
        guarantor_name: updateLoanForm.guarantor_name,
        collateral_description: updateLoanForm.collateral_description,
        first_due_date: updateLoanForm.first_due_date,
        performed_by: currentUser.name
      });

      await loadData();
      setEditLoan(null);
      setNotice(`${updateLoanForm.loan_account_no} updated (${status}).`);
      setTimeout(() => setNotice(null), 5000);
    } catch (error: any) {
      console.error('Error updating loan:', error);
      setEditError(error.message || 'Failed to update loan account');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleUpdateLoanStatus = async (e: React.MouseEvent, row: Loan, newStatus: string) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      await api.updateLoan(row.id, { status: newStatus, performed_by: currentUser.name });
      setNotice(`Loan ${row.loan_account_no} status updated to ${newStatus}`);
      setTimeout(() => setNotice(null), 5000);
      await loadData();
    } catch (error: any) {
      console.error('Error updating loan status:', error);
      setNotice(`Unable to update loan ${row.loan_account_no}: ${error.message || 'Unknown error'}`);
      setTimeout(() => setNotice(null), 5000);
    }
  };

  const handleSubmitLoan = (e: React.MouseEvent, row: Loan) => handleUpdateLoanStatus(e, row, 'Submitted');
  const handleReviewLoan = (e: React.MouseEvent, row: Loan) => handleUpdateLoanStatus(e, row, 'Under Review');
  const handleApproveLoan = (e: React.MouseEvent, row: Loan) => handleUpdateLoanStatus(e, row, 'Approved');
  const handleRejectLoan = (e: React.MouseEvent, row: Loan) => handleUpdateLoanStatus(e, row, 'Rejected');
  const handleReleaseLoan = (e: React.MouseEvent, row: Loan) => handleUpdateLoanStatus(e, row, 'Released');
  const handleActivateLoan = (e: React.MouseEvent, row: Loan) => handleUpdateLoanStatus(e, row, 'Active');
  const handleEditLoan = (event: React.MouseEvent, row: any) => {
    event.preventDefault();
    setEditError(null);
    setEditLoan(row);
    setupdateLoanForm({
      id: row.id,
      loan_account_no: row.loan_account_no,
      member_id: row.member_id,
      loan_product_id: row.loan_product_id,
      product_version: row.product_version,
      branch_id: row.branch_id,
      principal_amount: row.principal_amount,
      annual_interest_rate: row.annual_interest_rate,
      interest_calculation_method: row.interest_calculation_method,
      term_months: row.term_months,
      payment_frequency: row.payment_frequency,
      disbursement_date: row.disbursement_date,
      first_due_date: row.first_due_date,
      maturity_date: row.maturity_date,
      processing_fee: row.processing_fee,
      service_fee: row.service_fee,
      net_disbursed: row.net_disbursed,
      disbursed_from_cash_account_id: row.disbursed_from_cash_account_id || cashAccounts[0]?.id || '',
      status: row.status,
      current_balance: row.current_balance,
      total_principal_paid: row.total_principal_paid,
      total_interest_paid: row.total_interest_paid,
      total_penalty_paid: row.total_penalty_paid,
      total_fees_paid: row.total_fees_paid,
      guarantor_name: row.guarantor_name || '',
      collateral_description: row.collateral_description || '',
      purpose: row.purpose || '',
      notes: row.notes || '',
      member_name: row.member_name,
      member_no: row.member_no,
      product_name: row.product_name,
      branch_name: row.branch_name
    });
  };
  const handleViewSchedule = async (loan: Loan) => {
    setSelectedLoanForSchedule(loan);
    setIsLoadingSchedule(true);
    try {
      const res = await api.getLoanSchedule(loan.id);
      setLoanScheduleData(Array.isArray(res.data) ? res.data : []);
      
      
    } catch (err) {
      console.warn('Failed to fetch schedule:', err);
      setLoanScheduleData([]);
    } finally {
      setIsLoadingSchedule(false);
    }
  };

  const formatMoney = (val: number) =>
    new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(val || 0);

  const selectedProduct = loanProducts.find(p => p.id === origForm.loan_product_id);
  const selectedCash = cashAccounts.find(c => c.id === origForm.cash_account_id);
  const memberOptions = members.map(member => ({
    value: String(member.id),
    label: `${member.first_name || ''} ${member.last_name || ''}`.trim() || (member.member_no || 'Unnamed member'),
    code: member.member_no || undefined,
    description: member.branch_name || 'Main',
    searchTerms: `${member.member_no || ''} ${member.first_name || ''} ${member.last_name || ''} ${member.branch_name || ''}`.trim()
  }));

  // Safe fee calculation with dynamic Loan Services Fee and Other Fee
  const procRate = Number(selectedProduct?.processing_fee_percentage || 0);
  const procFee = Number(((origForm.principal_amount * procRate) / 100).toFixed(2));
  const servFee = Number(origForm.service_fee !== undefined ? origForm.service_fee : (selectedProduct?.service_fee_fixed || 0));
  const otherFee = Number(origForm.other_fee !== undefined ? origForm.other_fee : ((selectedProduct as any)?.other_fee || 0));
  const totalDeductions = Number((procFee + servFee + otherFee).toFixed(2));
  const netDisbursed = Math.max(0, Number((origForm.principal_amount - totalDeductions).toFixed(2)));

  const loanCols: ExcelColumn<Loan>[] = [
    {
      key: 'loan_account_no',
      header: 'Account No.',
      width: '140px',
      type: 'badge',
      align: 'center',
      sortable: true,
      badgeColor: () => 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
    },
    {
      key: 'member_name',
      header: 'Borrower',
      width: '210px',
      type: 'text',
      sortable: true,
      render: (_, row) => (
        <div>
          <div className="font-semibold text-white">{row.member_name}</div>
          <div className="text-[10px] text-slate-400">{row.member_no}</div>
        </div>
      )
    },
    {
      key: 'product_name',
      header: 'Product & Ver',
      width: '180px',
      type: 'text',
      sortable: true,
      render: (_, row) => (
        <div className="flex items-center space-x-1.5">
          <span className="text-slate-200 font-medium">{row.product_name}</span>
          <span className="text-[10px] px-1.5 py-0.2 rounded bg-blue-500/20 text-blue-400 font-semibold border border-blue-500/30">
            v{row.product_version}
          </span>
        </div>
      )
    },
    {
      key: 'principal_amount',
      header: 'Principal (₱)',
      width: '140px',
      type: 'currency',
      align: 'right',
      sortable: true
    },
    {
      key: 'current_balance',
      header: 'Current Balance (₱)',
      width: '160px',
      type: 'currency',
      align: 'right',
      sortable: true
    },
    {
      key: 'annual_interest_rate',
      header: 'Interest Rate',
      width: '120px',
      type: 'percent',
      align: 'right',
      sortable: true
    },
    {
      key: 'term_months',
      header: 'Term (Mos)',
      width: '100px',
      type: 'number',
      align: 'center',
      sortable: true
    },
    {
      key: 'branch_name',
      header: 'Branch',
      width: '140px',
      type: 'text',
      sortable: true
    },
    {
      key: 'status',
      header: 'Status',
      width: '110px',
      type: 'badge',
      align: 'center',
      sortable: true,
      badgeColor: (val) =>
        val === 'Active'
          ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
          : val === 'Fully Paid'
          ? 'bg-blue-500/20 text-blue-300 border-blue-500/30'
          : 'bg-amber-500/20 text-amber-300 border-amber-500/30'
    },
    {
      key: 'id',
      header: 'Actions',
      width: '180px',
      align: 'center',
      render: (_, row) => (
        <div className="flex items-center space-x-1.5 justify-center">
          <button
            type="button"
            title="Individual Loan Subsidiary Ledger"
            onClick={() => setSelectedLoanForLedger(row)}
            className="inline-flex items-center justify-center
                       w-7 h-7 rounded-md
                       bg-emerald-500/10 text-emerald-400
                       border border-emerald-500/30
                       hover:bg-emerald-500/20
                       hover:text-emerald-300
                       hover:border-emerald-500/50
                       transition-all duration-150
                       cursor-pointer"
          >
            <FileText size={14} strokeWidth={2.5} />
          </button>
          <button
            type="button"
            title="Edit Loan"
            onClick={(event) => handleEditLoan(event,row)}
            className="inline-flex items-center justify-center
                       w-7 h-7 rounded-md
                       bg-blue-500/10 text-blue-400
                       border border-blue-500/30
                       hover:bg-blue-500/20
                       hover:text-blue-300
                       hover:border-blue-500/50
                       transition-all duration-150
                       cursor-pointer"
          >
            <Pencil size={14} strokeWidth={2.5} />
          </button>
          <button
            onClick={() => handleViewSchedule(row)}
            title="View Amortization Schedule"
            className="p-1.5 text-slate-400 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-lg cursor-pointer transition"
          >
            <Eye className="w-3.5 h-3.5" />
          </button>
          {(() => {
          switch (row.status) {
            case 'Draft':
              return (
                <button
                  id={`btn-submit-loan-${row.id}`}
                  onClick={(event) => handleSubmitLoan(event, row)}
                  className="px-2.5 py-1 bg-slate-600 hover:bg-slate-500 text-white rounded-lg text-xs font-semibold cursor-pointer shadow transition"
                >
                  Submit
                </button>
              );

            case 'Submitted':
              return (
                <button
                  id={`btn-review-loan-${row.id}`}
                  onClick={(event) => handleReviewLoan(event, row)}
                  className="px-2.5 py-1 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-semibold cursor-pointer shadow transition"
                >
                  Review
                </button>
              );

            case 'Under Review':
              return (
                <div className="flex gap-1">
                  <button
                    id={`btn-approve-loan-${row.id}`}
                    onClick={(event) => handleApproveLoan(event, row)}
                    className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-semibold cursor-pointer shadow transition"
                  >
                    Approve
                  </button>

                  <button
                    id={`btn-reject-loan-${row.id}`}
                    onClick={(event) => handleRejectLoan(event, row)}
                    className="px-2.5 py-1 bg-red-600 hover:bg-red-500 text-white rounded-lg text-xs font-semibold cursor-pointer shadow transition"
                  >
                    Reject
                  </button>
                </div>
              );

            case 'Approved':
              return (
                <button
                  id={`btn-release-loan-${row.id}`}
                  onClick={(event) => handleReleaseLoan(event, row)}
                  className="px-2.5 py-1 bg-amber-600 hover:bg-amber-500 text-white rounded-lg text-xs font-semibold cursor-pointer shadow transition"
                >
                  Release
                </button>
              );

            case 'Rejected':
              return (
                <button
                  id={`btn-rejected-loan-${row.id}`}
                  disabled
                  className="px-2.5 py-1 bg-red-400 text-white rounded-lg text-xs font-semibold cursor-not-allowed shadow opacity-70"
                >
                  Rejected
                </button>
              );

            case 'Released':
              return (
                <button
                  id={`btn-activate-loan-${row.id}`}
                  onClick={(event) => handleActivateLoan(event, row)}
                  className="px-2.5 py-1 bg-purple-600 hover:bg-purple-500 text-white rounded-lg text-xs font-semibold cursor-pointer shadow transition"
                >
                  Activate
                </button>
              );

            case 'Active':
              return row.current_balance > 0 ? (
                <button
                  id={`btn-repay-loan-${row.id}`}
                  onClick={(event) => handleRepayBtn(event, row)}
                  className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-semibold cursor-pointer shadow transition"
                >
                  Repay
                </button>
              ) : (
                <span className="text-xs text-slate-500 font-medium">
                  Settled
                </span>
              );

            default:
              return null;
            }
          })()}
        </div>
      )
    },

  ];

  const safeLoansList = Array.isArray(loans) ? loans : [];
  const safeMembersList = Array.isArray(members) ? members : [];

  const filteredLoans = selectedBranch === 'all'
    ? safeLoansList
    : safeLoansList.filter(l => l && l.branch_id === selectedBranch);

  // Portfolio metrics & Standard Loan analytics
  const portfolioSummary = useMemo(() => {
    const activeLoans = filteredLoans.filter(l => ['Active', 'Released', 'Past Due'].includes(String(l.status)));
    const standardLoans = filteredLoans.filter(
      l => l.loan_product_id === 'lp_standard' || String(l.product_name || '').toLowerCase().includes('standard')
    );
    const totalDisbursed = filteredLoans.reduce((sum, l) => sum + Number(l.principal_amount || 0), 0);
    const totalOutstanding = activeLoans.reduce((sum, l) => sum + Number(l.current_balance || 0), 0);
    const pastDueCount = filteredLoans.filter(l => String(l.status) === 'Past Due').length;
    const settledCount = filteredLoans.filter(l => String(l.status) === 'Fully Paid').length;
    return {
      totalDisbursed,
      totalOutstanding,
      activeCount: activeLoans.length,
      standardCount: standardLoans.length,
      pastDueCount,
      settledCount
    };
  }, [filteredLoans]);

  // Borrower Share Capital CBU & Active Loan Exposure for Origination modal
  const selectedMemberEligibility = useMemo(() => {
    if (!origForm.member_id) return null;
    const memberCbuAccounts = shareCapitalAccounts.filter(s => s.member_id === origForm.member_id);
    const totalCbu = memberCbuAccounts.reduce((sum, s) => sum + Number(s.paid_up_amount || 0), 0);
    const activeExposure = safeLoansList
      .filter(l => l.member_id === origForm.member_id && !['Fully Paid', 'Rejected'].includes(String(l.status)))
      .reduce((sum, l) => sum + Number(l.current_balance || 0), 0);
    const maxCbuLimit = Number((totalCbu * 3).toFixed(2));
    const availableCapacity = Math.max(0, Number((maxCbuLimit - activeExposure).toFixed(2)));
    return {
      totalCbu,
      activeExposure,
      maxCbuLimit,
      availableCapacity,
      hasCbuRecord: memberCbuAccounts.length > 0
    };
  }, [origForm.member_id, shareCapitalAccounts, safeLoansList]);

  // Repay calculations: Advance date status, quick-fill amounts & dynamic allocation preview
  const repayCalculations = useMemo(() => {
    if (!selectedLoanForRepay) return null;
    const todayIso = getTodayIso();
    const currentBal = Math.max(0, Number(Number(selectedLoanForRepay.current_balance || 0).toFixed(2)));
    const nextSched = repayUnpaidSchedules[0] || null;
    const secondSched = repayUnpaidSchedules[1] || null;
    const nextDueDate = nextSched?.due_date || selectedLoanForRepay.first_due_date || null;

    const getScheduleRem = (s: any) => {
      if (!s) return { remInt: 0, remPrin: 0, remFee: 0, remTotal: 0 };
      const remInt = Math.max(0, Number((Number(s.interest || 0) - Number(s.paid_interest || 0)).toFixed(2)));
      const remPrin = Math.max(0, Number((Number(s.principal || 0) - Number(s.paid_principal || 0)).toFixed(2)));
      const remFee = Math.max(0, Number((Number(s.fee || 0) - Number(s.paid_fee || 0)).toFixed(2)));
      return {
        remInt,
        remPrin,
        remFee,
        remTotal: Number((remInt + remPrin + remFee).toFixed(2))
      };
    };

    const nextRem = getScheduleRem(nextSched);
    const secondRem = getScheduleRem(secondSched);
    const twoInstallmentTotal = Number((nextRem.remTotal + secondRem.remTotal).toFixed(2));
    const fullPayoffTotal = Number((currentBal + nextRem.remInt + nextRem.remFee).toFixed(2));

    let dateStatus: 'advance' | 'ontime' | 'pastdue' | 'future' = 'ontime';
    let daysDiff = 0;
    if (repayPaymentDate && nextDueDate) {
      const dueMs = new Date(`${nextDueDate}T00:00:00Z`).getTime();
      const payMs = new Date(`${repayPaymentDate}T00:00:00Z`).getTime();
      daysDiff = Math.round((dueMs - payMs) / 86400000);
      if (daysDiff > 0) dateStatus = 'advance';
      else if (daysDiff === 0) dateStatus = 'ontime';
      else dateStatus = 'pastdue';
    } else if (repayPaymentDate && repayPaymentDate > todayIso) {
      dateStatus = 'future';
    }
    const isAdvance = dateStatus === 'advance' || repayPaymentDate > todayIso;

    // Preview allocation for entered amount
    const entered = Math.max(0, Number(parseFloat(repayAmount) || 0));
    let estInterest = 0;
    let estPrincipal = 0;
    let estFees = 0;
    let installmentsCovered = 0;

    if (repayMode === 'payoff') {
      let rem = entered;
      estFees = Number(Math.min(rem, nextRem.remFee).toFixed(2));
      rem = Number((rem - estFees).toFixed(2));
      estInterest = Number(Math.min(rem, nextRem.remInt).toFixed(2));
      rem = Number((rem - estInterest).toFixed(2));
      estPrincipal = Number(Math.min(rem, currentBal).toFixed(2));
      installmentsCovered = estPrincipal >= currentBal - 0.01 ? repayUnpaidSchedules.length : (estPrincipal > 0 ? 1 : 0);
    } else if (repayUnpaidSchedules.length > 0) {
      let rem = entered;
      for (const s of repayUnpaidSchedules) {
        if (rem <= 0.009) break;
        const sRem = getScheduleRem(s);
        const takeInt = Number(Math.min(rem, sRem.remInt).toFixed(2));
        rem = Number((rem - takeInt).toFixed(2));
        const takeFee = Number(Math.min(rem, sRem.remFee).toFixed(2));
        rem = Number((rem - takeFee).toFixed(2));
        const takePrin = Number(Math.min(rem, sRem.remPrin).toFixed(2));
        rem = Number((rem - takePrin).toFixed(2));
        estInterest = Number((estInterest + takeInt).toFixed(2));
        estFees = Number((estFees + takeFee).toFixed(2));
        estPrincipal = Number((estPrincipal + takePrin).toFixed(2));
        if (takeInt >= sRem.remInt - 0.01 && takePrin >= sRem.remPrin - 0.01) {
          installmentsCovered += 1;
        }
      }
      if (rem > 0.009) {
        const extraCap = Math.max(0, Number((currentBal - estPrincipal).toFixed(2)));
        estPrincipal = Number((estPrincipal + Math.min(rem, extraCap)).toFixed(2));
      }
    } else {
      estPrincipal = Number(Math.min(entered, currentBal).toFixed(2));
    }

    const projectedBalance = Math.max(0, Number((currentBal - estPrincipal).toFixed(2)));

    return {
      currentBal,
      nextSched,
      nextDueDate,
      nextRem,
      twoInstallmentTotal,
      fullPayoffTotal,
      dateStatus,
      daysDiff,
      isAdvance,
      entered,
      estInterest,
      estPrincipal,
      estFees,
      installmentsCovered,
      projectedBalance
    };
  }, [selectedLoanForRepay, repayUnpaidSchedules, repayPaymentDate, repayAmount, repayMode]);

  const standardProduct = loanProducts.find(p => (p.code === 'LP-STD' || p.id === 'lp_standard') && p.active);

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="bg-slate-900 rounded-2xl p-6 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2 text-xs font-semibold uppercase tracking-wider text-emerald-400">
            <span>Dynamic Lending Engine</span>
            <span>•</span>
            <span className="text-slate-400">Standard & Specialized Credit</span>
          </div>
          <h1 className="text-2xl font-bold text-white tracking-tight mt-1">
            Loans & Credit Facility
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Originate Standard Loan (PMT) and cooperative credit facilities, record dated & advance repayments, and preserve versioned loan terms.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {standardProduct && (
            <button
              id="btn-standard-loan"
              onClick={() => {
                handleOpenOriginate('originate');
                setOrigForm(prev => ({
                  ...prev,
                  submission_mode: 'originate',
                  loan_product_id: standardProduct.id,
                  term_months: standardProduct.default_term_months || 12,
                  principal_amount: Math.max(standardProduct.min_amount || 10000, 20000),
                  service_fee: standardProduct.service_fee_fixed ?? 250,
                  other_fee: (standardProduct as any).other_fee ?? 100
                }));
              }}
              className="flex items-center space-x-1.5 bg-blue-600 hover:bg-blue-500 text-white px-3.5 py-2 rounded-xl text-xs font-semibold shadow transition cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Standard Loan ({standardProduct.annual_interest_rate}% {standardProduct.interest_calculation_method})</span>
            </button>
          )}
          <button
            id="btn-originate-loan"
            onClick={() => handleOpenOriginate('originate')}
            className="flex items-center space-x-1.5 bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-2 rounded-xl text-xs font-semibold shadow transition cursor-pointer self-start sm:self-auto"
          >
            <Plus className="w-4 h-4" />
            <span>New / Originate Loan</span>
          </button>
        </div>
      </div>

      {notice && (
        <div className="p-4 bg-emerald-950/80 border border-emerald-500/50 text-emerald-300 rounded-xl text-xs font-semibold flex items-center space-x-2">
          <CheckCircle2 className="w-4 h-4 flex-shrink-0 text-emerald-400" />
          <span>{notice}</span>
        </div>
      )}

      {/* Portfolio KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 shadow-sm">
          <div className="text-[11px] font-medium text-slate-400 flex items-center justify-between">
            <span>Active Loan Accounts</span>
            <CreditCard className="w-3.5 h-3.5 text-emerald-400" />
          </div>
          <div className="text-xl font-bold text-white mt-1 tabular-nums">{portfolioSummary.activeCount}</div>
          <div className="text-[10px] text-slate-500 mt-0.5">
            {portfolioSummary.settledCount} Settled • {portfolioSummary.pastDueCount} Past Due
          </div>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 shadow-sm">
          <div className="text-[11px] font-medium text-slate-400 flex items-center justify-between">
            <span>Outstanding Receivables</span>
            <Wallet className="w-3.5 h-3.5 text-blue-400" />
          </div>
          <div className="text-xl font-bold text-emerald-400 mt-1 tabular-nums">{formatMoney(portfolioSummary.totalOutstanding)}</div>
          <div className="text-[10px] text-slate-500 mt-0.5">Current collectible principal</div>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 shadow-sm">
          <div className="text-[11px] font-medium text-slate-400 flex items-center justify-between">
            <span>Total Disbursed Volume</span>
            <ArrowDownRight className="w-3.5 h-3.5 text-purple-400" />
          </div>
          <div className="text-xl font-bold text-white mt-1 tabular-nums">{formatMoney(portfolioSummary.totalDisbursed)}</div>
          <div className="text-[10px] text-slate-500 mt-0.5">Across {filteredLoans.length} originated accounts</div>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 shadow-sm">
          <div className="text-[11px] font-medium text-slate-400 flex items-center justify-between">
            <span>Standard Loan Portfolio</span>
            <Sparkles className="w-3.5 h-3.5 text-amber-400" />
          </div>
          <div className="text-xl font-bold text-white mt-1 tabular-nums">{portfolioSummary.standardCount}</div>
          <div className="text-[10px] text-slate-500 mt-0.5">
            {standardProduct ? `${standardProduct.code} • ${standardProduct.annual_interest_rate}% ${standardProduct.interest_calculation_method}` : 'LP-STD • Standard Term Facility'}
          </div>
        </div>
      </div>

      {/* Sub-navigation tabs: Active Loans vs Loan Applications */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-800 pb-3">
        <button
          id="tab-active-loans"
          onClick={() => setLoansSubTab('active')}
          className={`flex items-center space-x-2 px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
            loansSubTab === 'active'
              ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-900/30'
              : 'bg-slate-900 text-slate-400 hover:text-white hover:bg-slate-800 border border-slate-800'
          }`}
        >
          <CreditCard className="w-4 h-4" />
          <span>Active Loans Portfolio</span>
          <span className={`px-2 py-0.5 rounded-full text-[10px] ${
            loansSubTab === 'active' ? 'bg-emerald-700 text-white' : 'bg-slate-800 text-slate-400'
          }`}>
            {filteredLoans.length}
          </span>
        </button>

        <button
          id="tab-loan-applications"
          onClick={() => setLoansSubTab('applications')}
          className={`flex items-center space-x-2 px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
            loansSubTab === 'applications'
              ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-900/30'
              : 'bg-slate-900 text-slate-400 hover:text-white hover:bg-slate-800 border border-slate-800'
          }`}
        >
          <Layers className="w-4 h-4" />
          <span>Loan Applications & Approval Workflow</span>
          {pendingAppsCount > 0 ? (
            <span className="px-2 py-0.5 rounded-full text-[10px] bg-amber-500 text-slate-950 font-extrabold animate-pulse">
              {pendingAppsCount} PENDING
            </span>
          ) : (
            <span className="px-2 py-0.5 rounded-full text-[10px] bg-slate-800 text-slate-400">
              0
            </span>
          )}
        </button>
      </div>

      {loansSubTab === 'applications' ? (
        <LoanApplicationsView
          branches={branches}
          loanProducts={loanProducts}
          cashAccounts={cashAccounts}
          currentUser={currentUser}
          selectedBranchId={selectedBranch}
          onSelectBranch={handleBranchChange}
          onLoanOriginated={() => {
            loadData();
          }}
          onSwitchToActiveLoans={() => setLoansSubTab('active')}
        />
      ) : (
        <>
          {/* Origination Wizard Modal */}
     {isOriginating && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-3xl w-full p-6 max-h-[92vh] overflow-y-auto space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-bold text-white">Apply & Originate Cooperative Loan</h3>
                <p className="text-xs text-slate-400">
                  Choose Standard Loan or any configured loan product, verify CBU eligibility, and post disbursement or application.
                </p>
              </div>
              <button onClick={() => setIsOriginating(false)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            {originateError && (
              <div className="p-3 bg-rose-500/10 border border-rose-500/40 rounded-xl text-rose-300 text-xs flex items-center space-x-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0 text-rose-400" />
                <span className="flex-1">{originateError}</span>
              </div>
            )}

            {members.length === 0 ? (
              <div className="p-5 bg-amber-500/10 border border-amber-500/30 rounded-xl text-center space-y-3">
                <AlertCircle className="w-8 h-8 text-amber-400 mx-auto" />
                <div className="text-sm font-semibold text-amber-200">No Cooperative Members Found</div>
                <p className="text-xs text-amber-300/80 max-w-md mx-auto">
                  A loan requires an active member to serve as the borrower. You can populate demo agricultural cooperative members with one click.
                </p>
                <button
                  type="button"
                  onClick={handleSeedMembers}
                  disabled={isSeedingMembers}
                  className="inline-flex items-center space-x-2 px-4 py-2 bg-amber-600 hover:bg-amber-500 text-white rounded-xl text-xs font-semibold cursor-pointer shadow transition"
                >
                  {isSeedingMembers ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>Loading demo members...</span>
                    </>
                  ) : (
                    <>
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>Load Demo Members</span>
                    </>
                  )}
                </button>
              </div>
            ) : (
              <form onSubmit={handleOriginate} className="space-y-4">
                {/* Workflow Mode Toggle */}
                <div className="grid grid-cols-2 gap-2 bg-slate-950 p-1.5 rounded-xl border border-slate-800">
                  <button
                    type="button"
                    onClick={() => setOrigForm(prev => ({ ...prev, submission_mode: 'originate' }))}
                    className={`py-2 px-3 rounded-lg text-xs font-semibold transition cursor-pointer ${
                      origForm.submission_mode === 'originate'
                        ? 'bg-emerald-600 text-white shadow'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Direct Originate & Disburse (Post GL)
                  </button>
                  <button
                    type="button"
                    onClick={() => setOrigForm(prev => ({ ...prev, submission_mode: 'application' }))}
                    className={`py-2 px-3 rounded-lg text-xs font-semibold transition cursor-pointer ${
                      origForm.submission_mode === 'application'
                        ? 'bg-blue-600 text-white shadow'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Submit Application for Credit Approval
                  </button>
                </div>

                {/* Quick Loan Product Preset Bar */}
                {loanProducts.filter(p => p.active).length > 0 && (
                  <div className="space-y-1.5">
                    <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Quick Product Selection</span>
                    <div className="flex flex-wrap gap-1.5">
                      {loanProducts.filter(p => p.active).map(p => {
                        const isSelected = p.id === origForm.loan_product_id;
                        const isStandard = p.code === 'LP-STD' || p.id === 'lp_standard';
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => {
                              let nextPrincipal = origForm.principal_amount;
                              if (p.min_amount && nextPrincipal < p.min_amount) nextPrincipal = p.min_amount;
                              if (p.max_amount && nextPrincipal > p.max_amount) nextPrincipal = p.max_amount;
                              setOrigForm(prev => ({
                                ...prev,
                                loan_product_id: p.id,
                                principal_amount: nextPrincipal,
                                term_months: p.default_term_months || prev.term_months || 12,
                                service_fee: p.service_fee_fixed ?? 250,
                                other_fee: (p as any).other_fee ?? (p as any).other_fees ?? 100
                              }));
                            }}
                            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition cursor-pointer flex items-center gap-1.5 ${
                              isSelected
                                ? 'bg-emerald-600 text-white border-emerald-500'
                                : 'bg-slate-800/80 text-slate-300 border-slate-700 hover:border-emerald-500/50'
                            }`}
                          >
                            {isStandard && <Sparkles className="w-3 h-3" />}
                            <span>{p.name}</span>
                            <span className="opacity-75">({p.annual_interest_rate}% {p.interest_calculation_method})</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs text-slate-300 font-medium">Borrowing Member</label>
                    <div className="mt-1">
                      <SearchableSelect
                        options={memberOptions}
                        value={origForm.member_id}
                        onChange={val => {
                          const mem = members.find(m => m.id === val);
                          setOrigForm(prev => ({
                            ...prev,
                            member_id: val,
                            branch_id: mem?.branch_id || prev.branch_id
                          }));
                        }}
                        placeholder="Select member..."
                        searchPlaceholder="Search member by name, ID, or branch..."
                        hideCode={true}
                        minOptionsForSearch={6}
                        buttonClassName="bg-slate-800 border-slate-700 hover:border-emerald-500/60 py-2.5"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="text-xs text-slate-300 font-medium">Configured Loan Product</label>
                    <select
                      value={origForm.loan_product_id}
                      onChange={e => {
                        const pid = e.target.value;
                        const prod = loanProducts.find(p => p.id === pid);
                        setOrigForm(prev => {
                          let nextPrincipal = prev.principal_amount;
                          if (prod?.min_amount && nextPrincipal < prod.min_amount) {
                            nextPrincipal = prod.min_amount;
                          } else if (prod?.max_amount && nextPrincipal > prod.max_amount) {
                            nextPrincipal = prod.max_amount;
                          }
                          return {
                            ...prev,
                            loan_product_id: pid,
                            principal_amount: nextPrincipal,
                            term_months: prod?.default_term_months || prev.term_months || 12,
                            service_fee: prod?.service_fee_fixed ?? prev.service_fee,
                            other_fee: (prod as any)?.other_fee ?? (prod as any)?.other_fees ?? prev.other_fee
                          };
                        });
                      }}
                      className="w-full mt-1 bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white cursor-pointer focus:border-emerald-500 focus:outline-none"
                    >
                      {loanProducts.filter(p => p.active).map(p => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.annual_interest_rate}% {p.interest_calculation_method}) - v{p.version}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <div className="flex justify-between items-center">
                      <label className="text-xs text-slate-300 font-medium">Principal Amount (₱)</label>
                      {selectedProduct && (
                        <span className="text-[10px] text-slate-400">
                          Min: ₱{selectedProduct.min_amount?.toLocaleString()} | Max: ₱{selectedProduct.max_amount?.toLocaleString()}
                        </span>
                      )}
                    </div>
                    <input
                      type="number"
                      step="500"
                      required
                      value={origForm.principal_amount}
                      onChange={e => setOrigForm({ ...origForm, principal_amount: parseFloat(e.target.value) || 0 })}
                      className="w-full mt-1 bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-slate-300 font-medium">Term (Months)</label>
                    <input
                      type="number"
                      min="1"
                      max="120"
                      required
                      value={origForm.term_months}
                      onChange={e => setOrigForm({ ...origForm, term_months: parseInt(e.target.value) || 1 })}
                      className="w-full mt-1 bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
                    />
                  </div>
                  {origForm.submission_mode === 'originate' && (
                    <>
                      <div>
                        <label className="text-xs text-slate-300 font-medium">Disbursement Date</label>
                        <input
                          type="date"
                          required
                          value={origForm.disbursement_date}
                          onChange={e => {
                            const nextDisb = e.target.value;
                            setOrigForm(prev => ({
                              ...prev,
                              disbursement_date: nextDisb,
                              first_due_date: addMonthsIso(nextDisb, 1)
                            }));
                          }}
                          className="w-full mt-1 bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="text-xs text-slate-300 font-medium">First Amortization Due Date</label>
                        <input
                          type="date"
                          required
                          value={origForm.first_due_date}
                          onChange={e => setOrigForm({ ...origForm, first_due_date: e.target.value })}
                          className="w-full mt-1 bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
                        />
                      </div>
                      <div>
                        <div className="flex justify-between items-center">
                          <label className="text-xs text-slate-300 font-medium">Disbursing Cash Vault / Bank Account</label>
                          {selectedCash && (
                            <span className="text-[10px] text-emerald-400">
                              Bal: ₱{selectedCash.current_balance?.toLocaleString()}
                            </span>
                          )}
                        </div>
                        <select
                          value={origForm.cash_account_id}
                          onChange={e => setOrigForm({ ...origForm, cash_account_id: e.target.value })}
                          className="w-full mt-1 bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white cursor-pointer focus:border-emerald-500 focus:outline-none"
                        >
                          {cashAccounts.map(c => (
                            <option key={c.id} value={c.id}>
                              {c.name} (Balance: ₱{c.current_balance?.toLocaleString()})
                            </option>
                          ))}
                        </select>
                      </div>
                    </>
                  )}
                  <div>
                    <label className="text-xs text-slate-300 font-medium">Branch Jurisdiction</label>
                    <input type="hidden" name="branch_id" value={origForm.branch_id} />
                    <div className="w-full mt-1 bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-300">
                      {branches.find(branch => branch.id === origForm.branch_id)?.name || origForm.branch_id}
                    </div>
                  </div>
                </div>

                {/* Standard Loan Purpose, Guarantor & Collateral */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className={selectedProduct?.guarantor_required || selectedProduct?.collateral_required ? '' : 'sm:col-span-2'}>
                    <label className="text-xs text-slate-300 font-medium">Loan Purpose / Use of Proceeds</label>
                    <input
                      type="text"
                      value={origForm.purpose}
                      onChange={e => setOrigForm({ ...origForm, purpose: e.target.value })}
                      placeholder="e.g., Working capital, household livelihood, equipment purchase..."
                      className="w-full mt-1 bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
                    />
                  </div>
                  {selectedProduct?.guarantor_required && (
                    <div>
                      <label className="text-xs text-slate-300 font-medium">
                        Co-Maker / Guarantor Name <span className="text-emerald-400">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={origForm.guarantor_name}
                        onChange={e => setOrigForm({ ...origForm, guarantor_name: e.target.value })}
                        placeholder="Full name of member co-maker / guarantor..."
                        className="w-full mt-1 bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
                      />
                    </div>
                  )}
                  {selectedProduct?.collateral_required && (
                    <div className="sm:col-span-2">
                      <label className="text-xs text-slate-300 font-medium">
                        Collateral / Chattel Security Details <span className="text-emerald-400">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={origForm.collateral_description}
                        onChange={e => setOrigForm({ ...origForm, collateral_description: e.target.value })}
                        placeholder="Specify title number, vehicle/equipment chattel, or hold-out deposit..."
                        className="w-full mt-1 bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
                      />
                    </div>
                  )}
                </div>

                {/* Member CBU & Borrowing Capacity Check */}
                {selectedMemberEligibility && (
                  <div className="bg-slate-950 p-3 rounded-xl border border-slate-800 text-xs space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">
                        Member CBU & Standard Borrowing Limit (3x Share Capital)
                      </span>
                      {selectedMemberEligibility.hasCbuRecord && origForm.principal_amount > selectedMemberEligibility.availableCapacity && (
                        <span className="text-[10px] px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30 font-semibold">
                          Exceeds 3x CBU Capacity
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      <div>
                        <span className="text-slate-500 text-[10px] block">Paid-Up CBU</span>
                        <strong className="text-white">{formatMoney(selectedMemberEligibility.totalCbu)}</strong>
                      </div>
                      <div>
                        <span className="text-slate-500 text-[10px] block">3x CBU Limit</span>
                        <strong className="text-blue-400">{formatMoney(selectedMemberEligibility.maxCbuLimit)}</strong>
                      </div>
                      <div>
                        <span className="text-slate-500 text-[10px] block">Existing Exposure</span>
                        <strong className="text-amber-400">{formatMoney(selectedMemberEligibility.activeExposure)}</strong>
                      </div>
                      <div>
                        <span className="text-slate-500 text-[10px] block">Available Headroom</span>
                        <strong className="text-emerald-400">{formatMoney(selectedMemberEligibility.availableCapacity)}</strong>
                      </div>
                    </div>
                  </div>
                )}

                {/* Dynamic Fee Deductions Preview */}
                {selectedProduct && (
                  <div className="bg-slate-800/80 p-3 rounded-xl border border-slate-700 text-xs">
                    <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Dynamic Product Deduction Rules:</span>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mt-1.5">
                      <div className="bg-slate-900/60 p-2 rounded-lg">
                        <span className="text-slate-400 block text-[11px]">Processing Fee ({procRate}%):</span>
                        <strong className="text-white text-xs">₱{procFee.toFixed(2)}</strong>
                      </div>
                      <div className="bg-slate-900/60 p-2 rounded-lg">
                        <span className="text-slate-400 block text-[11px]">Service & Other Fees:</span>
                        <strong className="text-white text-xs">₱{(servFee + otherFee).toFixed(2)}</strong>
                      </div>
                      <div className="bg-slate-900/60 p-2 rounded-lg border border-emerald-500/20">
                        <span className="text-slate-400 block text-[11px]">Net Disbursed to Member:</span>
                        <strong className="text-emerald-400 text-xs">₱{netDisbursed.toFixed(2)}</strong>
                      </div>
                    </div>
                  </div>
                )}

                {/* Amortization schedule preview */}
                {previewSchedule && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs text-slate-300">
                      <span className="font-semibold">Calculated Installment ({selectedProduct?.interest_calculation_method}):</span>
                      <span className="font-bold text-emerald-400 text-sm">
                        ₱{previewSchedule.installment_amount?.toLocaleString(undefined, { minimumFractionDigits: 2 })} / {selectedProduct?.payment_frequency}
                      </span>
                    </div>
                    <div className="max-h-44 overflow-y-auto border border-slate-800 rounded-lg">
                      <table className="w-full text-left text-[11px] text-slate-300">
                        <thead className="bg-slate-800 text-slate-400 sticky top-0">
                          <tr>
                            <th className="p-1.5">No.</th>
                            <th className="p-1.5">Due Date</th>
                            <th className="p-1.5">Principal</th>
                            <th className="p-1.5">Interest</th>
                            <th className="p-1.5">Total Due</th>
                            <th className="p-1.5">Remaining Balance</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/80">
                          {previewSchedule.schedule?.slice(0, 8).map((item: any) => (
                            <tr key={item.installment_no}>
                              <td className="p-1.5 font-bold">#{item.installment_no}</td>
                              <td className="p-1.5 text-slate-400">{item.due_date}</td>
                              <td className="p-1.5">₱{item.principal?.toLocaleString()}</td>
                              <td className="p-1.5 text-emerald-400">₱{item.interest?.toLocaleString()}</td>
                              <td className="p-1.5 text-white font-semibold">₱{item.total_installment?.toLocaleString()}</td>
                              <td className="p-1.5 text-slate-400">₱{item.principal_balance?.toLocaleString()}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {previewSchedule.schedule?.length > 8 && (
                      <p className="text-[10px] text-slate-500 text-center">
                        Showing first 8 of {previewSchedule.schedule.length} installments
                      </p>
                    )}
                  </div>
                )}

                <div className="flex justify-end space-x-2 pt-3 border-t border-slate-800">
                  <button
                    type="button"
                    onClick={() => setIsOriginating(false)}
                    className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs rounded-xl cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting || members.length === 0}
                    className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-semibold rounded-xl cursor-pointer shadow flex items-center space-x-2"
                  >
                    {isSubmitting ? (
                      <>
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        <span>{origForm.submission_mode === 'application' ? 'Submitting Application...' : 'Originating & Disbursing...'}</span>
                      </>
                    ) : (
                      <span>{origForm.submission_mode === 'application' ? 'Submit for Credit Approval' : 'Disburse & Post to Accounting'}</span>
                    )}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )} 

      {/* Repay Loan Modal (with Date Selection, Advance Payment, & 2-Step Confirmation) */}
      {selectedLoanForRepay && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-lg w-full p-6 max-h-[92vh] overflow-y-auto space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  {repayConfirmStep ? (
                    <>
                      <ShieldCheck className="w-5 h-5 text-emerald-400" />
                      <span>Confirm Loan Repayment Posting</span>
                    </>
                  ) : (
                    <>
                      <Receipt className="w-5 h-5 text-emerald-400" />
                      <span>Collect Loan Repayment</span>
                    </>
                  )}
                </h3>
                <p className="text-xs text-slate-400">
                  Account: {selectedLoanForRepay.loan_account_no} • {selectedLoanForRepay.member_name}
                </p>
              </div>
              <button
                onClick={() => {
                  setSelectedLoanForRepay(null);
                  setRepayConfirmStep(false);
                }}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {repayError && (
              <div className="p-3 bg-rose-500/10 border border-rose-500/40 rounded-xl text-rose-300 text-xs flex items-center space-x-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0 text-rose-400" />
                <span className="flex-1">{repayError}</span>
              </div>
            )}

            {!repayConfirmStep ? (
              <form onSubmit={handleProceedToRepayConfirm} className="space-y-4">
                <div className="bg-slate-800/80 p-3 rounded-xl border border-slate-700 space-y-1 text-xs">
                  <div className="flex justify-between text-slate-400">
                    <span>Borrower:</span>
                    <span className="font-semibold text-white">{selectedLoanForRepay.member_name}</span>
                  </div>
                  <div className="flex justify-between text-slate-400">
                    <span>Current Outstanding Principal:</span>
                    <span className="font-bold text-emerald-400 text-sm">
                      {formatMoney(selectedLoanForRepay.current_balance)}
                    </span>
                  </div>
                  {repayCalculations?.nextSched && (
                    <div className="flex justify-between text-slate-400">
                      <span>Next Unpaid Installment (#{repayCalculations.nextSched.installment_no}):</span>
                      <span className="text-slate-200 font-medium">
                        Due {repayCalculations.nextDueDate} ({formatMoney(repayCalculations.nextRem.remTotal)})
                      </span>
                    </div>
                  )}
                </div>

                {/* Payment Date Selector & Advance Payment Indicator */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs text-slate-300 font-medium flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Payment Date (Supports Advance Dates)</span>
                    </label>
                    {repayCalculations && (
                      <span
                        className={`text-[10px] px-2 py-0.5 rounded-full font-semibold border ${
                          repayCalculations.isAdvance
                            ? 'bg-blue-500/20 text-blue-300 border-blue-500/30'
                            : repayCalculations.dateStatus === 'pastdue'
                            ? 'bg-amber-500/20 text-amber-300 border-amber-500/30'
                            : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                        }`}
                      >
                        {repayCalculations.dateStatus === 'advance'
                          ? `Advance (${repayCalculations.daysDiff}d before due)`
                          : repayPaymentDate > getTodayIso()
                          ? 'Advance / Future Date'
                          : repayCalculations.dateStatus === 'pastdue'
                          ? `Past Due (+${Math.abs(repayCalculations.daysDiff)}d)`
                          : 'On Schedule'}
                      </span>
                    )}
                  </div>
                  <input
                    id="input-repay-payment-date"
                    type="date"
                    required
                    value={repayPaymentDate}
                    onChange={e => setRepayPaymentDate(e.target.value)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setRepayPaymentDate(getTodayIso())}
                      className="px-2 py-1 text-[10px] font-semibold bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 rounded-md transition cursor-pointer"
                    >
                      Today ({getTodayIso()})
                    </button>
                    {repayCalculations?.nextDueDate && (
                      <button
                        type="button"
                        onClick={() => setRepayPaymentDate(repayCalculations.nextDueDate)}
                        className="px-2 py-1 text-[10px] font-semibold bg-blue-500/10 hover:bg-blue-500/20 text-blue-300 border border-blue-500/30 rounded-md transition cursor-pointer"
                      >
                        Match Next Due Date ({repayCalculations.nextDueDate})
                      </button>
                    )}
                  </div>
                </div>

                {/* Repayment Amount + Quick Presets */}
                <div>
                  <label className="text-xs text-slate-300 font-medium">Repayment Amount (₱)</label>
                  <input
                    id="input-repay-amount"
                    type="number"
                    min="0.01"
                    step="0.01"
                    required
                    value={repayAmount}
                    onChange={e => {
                      setRepayMode('installment');
                      setRepayAmount(e.target.value);
                    }}
                    placeholder="0.00"
                    className="w-full mt-1 bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm font-bold text-emerald-400 focus:border-emerald-500 focus:outline-none"
                  />
                  <div className="flex flex-wrap items-center gap-2 mt-2">
                    {currentBillDue > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setRepayMode('installment');
                          setRepayAmount(currentBillDue.toFixed(2));
                        }}
                        className="px-2.5 py-1 text-[11px] font-semibold bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 rounded-md transition cursor-pointer"
                      >
                        Next Due: ₱{currentBillDue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </button>
                    )}
                    {repayUnpaidSchedules.length >= 2 && repayCalculations && (
                      <button
                        type="button"
                        onClick={() => {
                          setRepayMode('installment');
                          setRepayAmount(repayCalculations.twoInstallmentTotal.toFixed(2));
                        }}
                        className="px-2.5 py-1 text-[11px] font-semibold bg-blue-500/10 hover:bg-blue-500/20 text-blue-300 border border-blue-500/30 rounded-md transition cursor-pointer"
                      >
                        2 Mos. Advance: ₱{repayCalculations.twoInstallmentTotal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </button>
                    )}
                    {Number(selectedLoanForRepay.current_balance) > 0 && repayCalculations && (
                      <button
                        type="button"
                        onClick={() => {
                          setRepayMode('payoff');
                          setRepayAmount(repayCalculations.fullPayoffTotal.toFixed(2));
                        }}
                        className="px-2.5 py-1 text-[11px] font-semibold bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-400 border border-cyan-500/30 rounded-md transition cursor-pointer"
                      >
                        Full Payoff: ₱{repayCalculations.fullPayoffTotal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </button>
                    )}
                  </div>
                </div>

                <div>
                  <label className="text-xs text-slate-300 font-medium">Receiving Cash Account</label>
                  <select
                    value={repayCashAccount}
                    onChange={e => setRepayCashAccount(e.target.value)}
                    className="w-full mt-1 bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white cursor-pointer focus:border-emerald-500 focus:outline-none"
                  >
                    {cashAccounts.map(c => (
                      <option key={c.id} value={c.id}>{c.name} (₱{c.current_balance?.toLocaleString()})</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-xs text-slate-300 font-medium">Remarks / Reference Note (Optional)</label>
                  <input
                    type="text"
                    value={repayNotes}
                    onChange={e => setRepayNotes(e.target.value)}
                    placeholder={repayCalculations?.isAdvance ? 'e.g., Advance installment collection for next billing period...' : 'Optional collection remarks...'}
                    className="w-full mt-1 bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
                  />
                </div>

                {/* Live Dynamic Allocation & Remaining Balance Preview */}
                {repayCalculations && (
                  <div className="bg-slate-950 p-3 rounded-xl border border-slate-800 text-[11px] space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-emerald-400 font-semibold">
                        Estimated Allocation ({repayMode === 'payoff' ? 'Early Full Payoff' : 'Sequential Installment'})
                      </span>
                      <span className="text-slate-400">
                        Covers {repayCalculations.installmentsCovered} installment(s)
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2 pt-1 border-t border-slate-800/80">
                      <div>
                        <span className="text-slate-500 block text-[10px]">Est. Interest</span>
                        <strong className="text-purple-300">{formatMoney(repayCalculations.estInterest)}</strong>
                      </div>
                      <div>
                        <span className="text-slate-500 block text-[10px]">Est. Principal</span>
                        <strong className="text-blue-300">{formatMoney(repayCalculations.estPrincipal)}</strong>
                      </div>
                      <div>
                        <span className="text-slate-500 block text-[10px]">New Loan Balance</span>
                        <strong className="text-emerald-400">{formatMoney(repayCalculations.projectedBalance)}</strong>
                      </div>
                    </div>
                  </div>
                )}

                <div className="flex justify-end space-x-2 pt-3 border-t border-slate-800">
                  <button
                    type="button"
                    onClick={() => setSelectedLoanForRepay(null)}
                    className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs rounded-xl cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    id="btn-review-repayment"
                    type="submit"
                    className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-xl cursor-pointer shadow flex items-center space-x-2"
                  >
                    <span>Review & Confirm Repayment</span>
                  </button>
                </div>
              </form>
            ) : (
              /* Step 2: Additional Verification & Confirmation Screen */
              <div className="space-y-4">
                <div className={`p-3.5 rounded-xl border text-xs flex items-start gap-2.5 ${
                  repayCalculations?.isAdvance
                    ? 'bg-blue-500/10 border-blue-500/40 text-blue-200'
                    : 'bg-amber-500/10 border-amber-500/40 text-amber-200'
                }`}>
                  <Clock className="w-4 h-4 shrink-0 mt-0.5" />
                  <div className="space-y-0.5">
                    <div className="font-bold">
                      {repayCalculations?.isAdvance
                        ? 'Advance Payment Verification Required'
                        : 'Final Repayment Confirmation Required'}
                    </div>
                    <p className="text-[11px] opacity-90">
                      Please verify the exact payment date, collection amount, and receiving cash vault before posting this Official Receipt and General Ledger entry.
                    </p>
                  </div>
                </div>

                <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-2.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-slate-400">Loan Account:</span>
                    <span className="font-bold text-white">{selectedLoanForRepay.loan_account_no}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Borrower:</span>
                    <span className="font-semibold text-white">{selectedLoanForRepay.member_name}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Posting / Payment Date:</span>
                    <span className="font-bold text-blue-400">{repayPaymentDate}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Receiving Cash Account:</span>
                    <span className="font-semibold text-slate-200">
                      {cashAccounts.find(c => c.id === repayCashAccount)?.name || repayCashAccount}
                    </span>
                  </div>
                  <div className="flex justify-between pt-2 border-t border-slate-800">
                    <span className="text-slate-400">Total Amount to Collect:</span>
                    <span className="text-base font-extrabold text-emerald-400">
                      {formatMoney(parseFloat(repayAmount) || 0)}
                    </span>
                  </div>
                  {repayCalculations && (
                    <>
                      <div className="flex justify-between text-[11px]">
                        <span className="text-slate-500">Est. Interest / Principal Split:</span>
                        <span className="text-slate-300">
                          {formatMoney(repayCalculations.estInterest)} Int • {formatMoney(repayCalculations.estPrincipal)} Prin
                        </span>
                      </div>
                      <div className="flex justify-between text-[11px]">
                        <span className="text-slate-500">Projected Remaining Balance:</span>
                        <span className="font-bold text-emerald-400">
                          {formatMoney(repayCalculations.projectedBalance)}
                        </span>
                      </div>
                    </>
                  )}
                  {repayNotes.trim() && (
                    <div className="pt-2 border-t border-slate-800 text-[11px] text-slate-400">
                      <span className="block text-slate-500">Remarks:</span>
                      <span className="text-slate-200">{repayNotes.trim()}</span>
                    </div>
                  )}
                </div>

                <label className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-800/70 border border-slate-700 cursor-pointer select-none">
                  <input
                    id="chk-confirm-repayment"
                    type="checkbox"
                    checked={repayConfirmChecked}
                    onChange={e => setRepayConfirmChecked(e.target.checked)}
                    className="mt-0.5 rounded cursor-pointer"
                  />
                  <span className="text-xs text-slate-200 leading-relaxed">
                    I confirm the payment date (<strong className="text-white">{repayPaymentDate}</strong>), amount (<strong className="text-emerald-400">{formatMoney(parseFloat(repayAmount) || 0)}</strong>), and cash account are accurate and ready to post.
                  </span>
                </label>

                <div className="flex justify-between items-center gap-2 pt-3 border-t border-slate-800">
                  <button
                    type="button"
                    disabled={isRepaying}
                    onClick={() => {
                      setRepayError(null);
                      setRepayConfirmStep(false);
                    }}
                    className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs rounded-xl cursor-pointer flex items-center gap-1.5"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Back to Edit</span>
                  </button>
                  <button
                    id="btn-confirm-repayment"
                    type="button"
                    disabled={isRepaying || !repayConfirmChecked}
                    onClick={handleRepay}
                    className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-semibold rounded-xl cursor-pointer shadow flex items-center space-x-2"
                  >
                    {isRepaying ? (
                      <>
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        <span>Posting Journal...</span>
                      </>
                    ) : (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>Confirm & Post Repayment</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Edit Loan Modal */}
      {editLoan && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-2xl w-full p-6 max-h-[92vh] overflow-y-auto space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-bold text-white">Update Loan Account & Status</h3>
                <p className="text-xs text-slate-400">
                  Account: {updateLoanForm.loan_account_no} • Borrower: {updateLoanForm.member_name}
                </p>
              </div>
              <button onClick={() => setEditLoan(null)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            {editError && (
              <div className="p-3 bg-rose-500/10 border border-rose-500/40 rounded-xl text-rose-300 text-xs flex items-center space-x-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0 text-rose-400" />
                <span className="flex-1">{editError}</span>
              </div>
            )}

            <form onSubmit={handleUpdateLoan} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-slate-300 font-medium">Borrowing Member</label>
                  <div className="mt-1">
                    <SearchableSelect
                      options={memberOptions}
                      value={updateLoanForm.member_id}
                      onChange={() => {}}
                      placeholder="Select member..."
                      hideCode={true}
                      disabled={true}
                      buttonClassName="bg-slate-800 border-slate-700 py-2.5"
                    />
                  </div>
                </div>
                <div>
                  <label className="text-xs text-slate-300 font-medium">Loan Product</label>
                  <input
                    type="text"
                    disabled
                    value={`${updateLoanForm.product_name || 'Loan Product'} (${updateLoanForm.annual_interest_rate}% ${updateLoanForm.interest_calculation_method})`}
                    className="w-full mt-1 bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-300"
                  />
                </div>
                <div>
                  <label className="text-xs text-slate-300 font-medium">Principal Amount (₱)</label>
                  <input
                    disabled
                    type="number"
                    value={updateLoanForm.principal_amount}
                    className="w-full mt-1 bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-300"
                  />
                </div>
                <div>
                  <label className="text-xs text-slate-300 font-medium">Term & Frequency</label>
                  <input
                    disabled
                    type="text"
                    value={`${updateLoanForm.term_months} months (${updateLoanForm.payment_frequency || 'Monthly'})`}
                    className="w-full mt-1 bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-300"
                  />
                </div>
                <div>
                  <label className="text-xs text-slate-300 font-medium">First Amortization Due Date</label>
                  <input
                    type="date"
                    value={updateLoanForm.first_due_date || ''}
                    onChange={e => setupdateLoanForm({ ...updateLoanForm, first_due_date: e.target.value })}
                    className="w-full mt-1 bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-xs text-emerald-300 font-medium">Account Status</label>
                  <select
                    value={updateLoanForm.status}
                    onChange={e => setupdateLoanForm({ ...updateLoanForm, status: e.target.value })}
                    className="w-full mt-1 bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white cursor-pointer focus:border-emerald-500 focus:outline-none"
                  >
                    {Object.entries(loanStatuses).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs text-slate-300 font-medium">Co-Maker / Guarantor</label>
                  <input
                    type="text"
                    value={updateLoanForm.guarantor_name || ''}
                    onChange={e => setupdateLoanForm({ ...updateLoanForm, guarantor_name: e.target.value })}
                    placeholder="Optional guarantor name..."
                    className="w-full mt-1 bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-xs text-slate-300 font-medium">Purpose</label>
                  <input
                    type="text"
                    value={updateLoanForm.purpose || ''}
                    onChange={e => setupdateLoanForm({ ...updateLoanForm, purpose: e.target.value })}
                    placeholder="Loan purpose..."
                    className="w-full mt-1 bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="text-xs text-slate-300 font-medium">Account Notes / Remarks</label>
                  <textarea
                    rows={2}
                    value={updateLoanForm.notes || ''}
                    onChange={e => setupdateLoanForm({ ...updateLoanForm, notes: e.target.value })}
                    placeholder="Notes or restructuring remarks..."
                    className="w-full mt-1 bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex justify-end space-x-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setEditLoan(null)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs rounded-xl cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold rounded-xl cursor-pointer shadow flex items-center space-x-2"
                >
                  {isSubmitting ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>Saving Changes...</span>
                    </>
                  ) : (
                    <span>Save Loan Changes</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    

      {/* Schedule Detail Inspection Modal */}
      {selectedLoanForSchedule && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-3xl w-full p-6 max-h-[92vh] overflow-y-auto space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-bold text-white flex items-center space-x-2">
                  <span>Amortization Schedule & Ledger</span>
                  <span className="text-xs px-2 py-0.5 bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 rounded-md">
                    {selectedLoanForSchedule.loan_account_no}
                  </span>
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Borrower: <strong className="text-slate-200">{selectedLoanForSchedule.member_name}</strong> • Product: {selectedLoanForSchedule.product_name} • Rate: {selectedLoanForSchedule.annual_interest_rate}% p.a.
                </p>
              </div>
              <button onClick={() => setSelectedLoanForSchedule(null)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              <div className="bg-slate-800/60 p-2.5 rounded-xl border border-slate-700/60">
                <span className="text-slate-400 block text-[10px] uppercase">Principal</span>
                <span className="font-bold text-white text-sm">{formatMoney(selectedLoanForSchedule.principal_amount)}</span>
              </div>
              <div className="bg-slate-800/60 p-2.5 rounded-xl border border-slate-700/60">
                <span className="text-slate-400 block text-[10px] uppercase">Balance</span>
                <span className="font-bold text-emerald-400 text-sm">{formatMoney(selectedLoanForSchedule.current_balance)}</span>
              </div>
              <div className="bg-slate-800/60 p-2.5 rounded-xl border border-slate-700/60">
                <span className="text-slate-400 block text-[10px] uppercase">Principal Paid</span>
                <span className="font-bold text-blue-400 text-sm">{formatMoney(selectedLoanForSchedule.total_principal_paid)}</span>
              </div>
              <div className="bg-slate-800/60 p-2.5 rounded-xl border border-slate-700/60">
                <span className="text-slate-400 block text-[10px] uppercase">Interest Paid</span>
                <span className="font-bold text-purple-400 text-sm">{formatMoney(selectedLoanForSchedule.total_interest_paid)}</span>
              </div>
            </div>

            <div className="border border-slate-800 rounded-xl overflow-hidden">
              <table className="w-full text-left text-xs text-slate-300">
                <thead className="bg-slate-800/90 text-slate-400 sticky top-0">
                  <tr>
                    <th className="p-2">Installment</th>
                    <th className="p-2">Due Date</th>
                    <th className="p-2 text-right">Principal</th>
                    <th className="p-2 text-right">Interest</th>
                    <th className="p-2 text-right">Total Installment</th>
                    <th className="p-2 text-right">Balance</th>
                    <th className="p-2 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {isLoadingSchedule ? (
                    <tr>
                      <td colSpan={7} className="p-8 text-center text-slate-400">
                        <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-emerald-400" />
                        Loading schedule...
                      </td>
                    </tr>
                  ) : loanScheduleData.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="p-6 text-center text-slate-400">
                        No schedule entries recorded for this loan.
                      </td>
                    </tr>
                  ) : (
                    loanScheduleData.map((item: any) => (
                      <tr key={item.id || item.installment_no} className="hover:bg-slate-800/40">
                        <td className="p-2 font-bold text-slate-200">#{item.installment_no}</td>
                        <td className="p-2 text-slate-400">{item.due_date}</td>
                        <td className="p-2 text-right">₱{item.principal?.toLocaleString(undefined, { minimumFractionDigits: 2 })}</td>
                        <td className="p-2 text-right text-emerald-400">₱{item.interest?.toLocaleString(undefined, { minimumFractionDigits: 2 })}</td>
                        <td className="p-2 text-right font-semibold text-white">₱{item.total_installment?.toLocaleString(undefined, { minimumFractionDigits: 2 })}</td>
                        <td className="p-2 text-right text-slate-400">₱{item.principal_balance?.toLocaleString(undefined, { minimumFractionDigits: 2 })}</td>
                        <td className="p-2 text-center">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                            item.status === 'Paid'
                              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                              : 'bg-slate-800 text-slate-400 border border-slate-700'
                          }`}>
                            {item.status}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="flex justify-end pt-2 border-t border-slate-800">
              <button
                onClick={() => setSelectedLoanForSchedule(null)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs rounded-xl cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
      

      {/* Loans Excel Grid Table */}
      <ExcelGridTable
        title="Credit & Loan Facilities Registry"
        subtitle="Live spreadsheet of all originated loans and credit accounts. Supports multi-column sorting, search filtering, formula summary bar, TSV clipboard copy, and CSV export."
        exportFileName="cooperative_loans_ledger"
        data={filteredLoans}
        columns={loanCols}
        defaultSortKey="loan_account_no"
      />

      {/* Individual Borrower Loan Subsidiary Ledger Modal */}
      {selectedLoanForLedger && (
        <IndividualLoanLedgerModal
          loan={selectedLoanForLedger}
          cashAccounts={cashAccounts}
          currentUser={currentUser}
          onClose={() => setSelectedLoanForLedger(null)}
          onLoanUpdated={async (updatedLoan) => {
            if (updatedLoan) {
              setSelectedLoanForLedger(updatedLoan);
            }
            await loadData();
          }}
          onRepay={() => {
            const l = selectedLoanForLedger;
            setSelectedLoanForLedger(null);
            handleRepayBtn({ preventDefault: () => {} } as any, l);
          }}
        />
      )}
        </>
      )}
    </div>
  );
};
