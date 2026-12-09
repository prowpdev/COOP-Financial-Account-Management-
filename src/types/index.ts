export interface Cooperative {
  id: string;
  name: string;
  registration_no: string;
  tax_identification_number: string;
  address: string;
  email: string;
  phone: string;
  currency: string;
  currency_symbol: string;
  decimal_places: number;
  thousands_separator: string;
  decimal_separator: string;
  fiscal_year_start: string;
  fiscal_year_end: string;
}

export interface Branch {
  id: string;
  cooperative_id?: string;
  cooperative_name?: string;
  code: string;
  name: string;
  address: string;
  phone: string;
  contact_number?: string;
  manager_name: string;
  active: boolean;
  is_main?: boolean;
}

export interface SystemSetting {
  key: string;
  value: string;
  category: string;
}

export interface FeatureToggle {
  id: string;
  key: string;
  name: string;
  description: string;
  enabled: boolean;
}

export interface Account {
  id: string;
  account_code: string;
  code?: string; // compatibility alias for account_code
  name: string;
  category: 'Asset' | 'Liability' | 'Equity' | 'Revenue' | 'Expense' | string;
  type?: 'Asset' | 'Liability' | 'Equity' | 'Income' | 'Revenue' | 'Expense' | string; // compatibility alias
  report_group: string;
  normal_balance: 'Debit' | 'Credit';
  parent_account_id?: string | null;
  parent_id?: string | null; // compatibility alias
  description?: string | null;
  is_active?: boolean;
  active?: boolean; // compatibility alias
  is_control?: boolean;
  has_subsidiary?: boolean;
  created_at?: string;
}

export interface ReportTemplate {
  id: string;
  field_label: string | null;
  coa_accounts: unknown[] | null;
  branch_id?: string | null;
  user_id?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface ReportTemplatePayload {
  field_label: string;
  coa_accounts: string[];
}

export interface AccountingMapping {
  id: string;
  transaction_type: string;
  name: string;
  debit_account_id: string;
  credit_account_id: string;
  description: string;
}

export interface AccountingPeriod {
  id: string;
  name: string;
  start_date: string;
  end_date: string;
  status: 'Open' | 'Closed';
  closed_at: string | null;
  closed_by: string | null;
}

export type NumberingFormat = {
  id: string;
  module: string;
  prefix: string;
  branch_specific: number | boolean;
  include_year: number | boolean;
  padding: number;
  next_number: number;
  pattern: string;
  created_at?: string;
};

export interface ApprovalWorkflow {
  id: string;
  name: string;
  module: string;
  description: string;
  active: boolean;
}

export interface ApprovalRule {
  id: string;
  workflow_id: string;
  level_name: string;
  minimum_amount: number;
  maximum_amount: number;
  required_role: string;
  required_approvals: number;
  order: number;
  active: boolean;
}

export interface CustomField {
  id: string;
  entity: 'Member' | 'Loan' | 'JournalEntry' | 'User' | string;
  entity_type?: string;
  field_name?: string;
  field_key?: string;
  field_label?: string;
  label?: string;
  field_type: 'Text' | 'Number' | 'Date' | 'Dropdown' | 'Radio' | 'Checkbox' | 'Currency' | 'Phone' | 'Email' | 'File' | 'Image' | 'Document' | 'PDF';
  options: string[] | string;
  required: boolean;
  is_required?: boolean | number;
  default_value: string;
  display_order?: number;
  active: boolean;
}

export interface MemberType {
  id: string;
  code: string;
  name: string;
  description: string;
  membership_fee: number;
  min_share_capital: number;
  savings_requirement: number;
  loan_eligibility: boolean;
  required_documents: string[];
  active: boolean;
}

export interface Member {
  id: string;
  member_no: string;
  branch_id: string;
  branch_name?: string;
  member_type_id: string;
  member_type_name?: string;
  membership_type?: string;
  member_kind?: 'individual' | 'entity' | string;
  is_entity?: boolean;
  entity_name?: string;
  entity_type?: string;
  contact_person?: string;
  registration_no?: string;
  first_name: string;
  last_name: string;
  middle_name?: string;
  gender: string;
  civil_status?: string;
  birthdate: string;
  email: string;
  phone: string;
  contact_no?: string;
  photo_url?: string;
  id_photo_url?: string;
  tin_number?: string;
  tin?: string;
  notes?: string;
  address: string;
  status: string;
  active?: boolean;
  joined_date: string;
  custom_field_values: Record<string, any>;
}

export interface LoanProduct {
  id: string;
  code: string;
  name: string;
  description: string;
  version: number;
  min_amount: number;
  max_amount: number;
  min_term_months?: number;
  max_term_months?: number;
  default_term_months: number;
  annual_interest_rate: number;
  interest_calculation_method: string;
  payment_frequency: string;
  grace_period_days: number;
  processing_fee_percentage: number;
  service_fee_fixed: number;
  other_fee?: number;
  other_fees?: number;
  penalty_rule_id: string;
  penalty_rate_percentage?: number;
  collateral_required: boolean;
  guarantor_required: boolean;
  required_documents: string[];
  approval_workflow_id: string;
  debit_account_id: string;
  gl_receivable_account_id?: string;
  gl_interest_income_account_id?: string;
  effective_from: string;
  effective_until: string | null;
  active: boolean;
  branch_id?: string | null;
}

export interface LoanApplication {
  id: string;
  application_no: string;
  member_id: string;
  member_name?: string;
  member_no?: string;
  loan_product_id: string;
  loan_product_name?: string;
  loan_product_code?: string;
  product_name?: string;
  branch_id: string;
  branch_name?: string;
  applied_amount: number;
  term_months: number;
  purpose?: string | null;
  processing_fee?: number;
  service_fee?: number;
  other_fee?: number;
  other_fees?: number;
  total_fees?: number;
  net_disbursed?: number;
  status: 'Pending' | 'Draft' | 'Submitted' | 'Under Review' | 'Approved' | 'Rejected' | 'Released';
  submitted_date?: string | null;
  reviewed_by?: string | null;
  reviewed_date?: string | null;
  approved_amount?: number | null;
  remarks?: string | null;
  created_at?: string;
}

export interface Loan {
  id: string;
  loan_account_no: string;
  member_id: string;
  member_name?: string;
  member_no?: string;
  loan_product_id: string;
  product_name?: string;
  product_version: number;
  branch_id: string;
  branch_name?: string;
  principal_amount: number;
  annual_interest_rate: number;
  interest_calculation_method: string;
  term_months: number;
  payment_frequency: string;
  disbursement_date: string;
  first_due_date: string;
  maturity_date: string;
  processing_fee: number;
  service_fee: number;
  other_fee?: number;
  other_fees?: number;
  net_disbursed: number;
  status: 'Draft' | 'Submitted' | 'Pending' | 'Under Review' | 'Approved' | 'Rejected' | 'Released' | 'Active' | 'Past Due' | 'Fully Paid';
  current_balance: number;
  total_principal_paid: number;
  total_interest_paid: number;
  total_penalty_paid: number;
  total_fees_paid: number;
  approved_by?: string;
}

export interface SavingsProduct {
  id: string;
  code: string;
  name: string;
  min_balance_to_earn_interest: number;
  annual_interest_rate: number;
  interest_calculation_method: string;
  withdrawal_limit_per_day: number;
  debit_account_id: string;
  active: boolean;
}

export interface SavingsAccount {
  id: string;
  account_number: string;
  member_id: string;
  member_name?: string;
  savings_product_id: string;
  product_name?: string;
  branch_id: string;
  balance: number;
  opened_date: string;
  status: string;
}

export interface ShareCapitalAccount {
  id: string;
  account_number: string;
  member_id: string;
  member_name?: string;
  branch_id?: string;
  branch_name?: string;
  par_value?: number;
  subscribed_shares: number;
  subscribed_amount: number;
  paid_up_shares: number;
  paid_up_amount: number;
  status: string;
  created_at?: string;
}

export interface ShareCapitalSetting {
  id: string;
  cooperative_id: string;
  par_value_per_share: number;
  min_subscription_shares: number;
  min_paid_up_shares: number;
  max_share_holding_percentage: number;
  transfer_fee: number;
  withdrawal_rule: string;
  accounting_account_id: string;
  created_at?: string;
  updated_at?: string;
}

export interface CashAccount {
  id: string;
  name: string;
  account_number: string;
  bank_name: string;
  branch_id: string;
  gl_account_id: string;
  opening_balance: number;
  current_balance: number;
  currency: string;
  type?: string;
  active: boolean;
}

export interface Fee {
  id: string;
  name: string;
  code: string;
  calculation_type: string;
  fixed_amount?: number;
  amount?: number;
  percentage?: number;
  rate?: number;
  min_amount?: number;
  max_amount?: number;
  applicable_module?: string;
  applies_to?: string;
  accounting_account_id?: string;
  gl_account_id?: string;
  active?: boolean;
}

export interface PenaltyRule {
  id: string;
  name: string;
  calculation_type: string;
  grace_period_days: number;
  rate: number;
  penalty_rate_percentage?: number;
  calculation_frequency: string;
  minimum_penalty: number;
  maximum_penalty: number;
  accounting_account_id: string;
  active: boolean;
}

export interface PaymentAllocationRule {
  id: string;
  name: string;
  priorities?: ({ priority: number; component: string; label?: string } | string)[];
  priority_order?: any;
  is_default: boolean;
  active: boolean;
}

export interface JournalEntry {
  id: string;
  voucher_number: string;
  voucher_type?: 'JV' | 'OR' | 'CD' | string;
  branch_id: string;
  posting_date: string;
  reference_type: string;
  reference_id: string;
  member_id?: string | null;
  member_name?: string | null;
  description: string;
  total_debit: number;
  total_credit: number;
  period_id: string;
  status: string;
  created_by: string;
  posted_at: string;
  updated_by?: string;
  updated_at?: string;
  custom_field_values?: Record<string, any>;
  lines?: JournalLine[];
}

export interface JournalLine {
  id: string;
  journal_entry_id: string;
  account_id: string;
  account_code?: string;
  account_name?: string;
  debit: number;
  credit: number;
  subsidiary_type: string | null;
  subsidiary_id: string | null;
}

export interface ConfigurationAuditTrail {
  id: string;
  setting: string;
  old_value: string;
  new_value: string;
  changed_by: string;
  operator_name?: string;
  member_name?: string;
  operator_type?: 'staff' | 'member' | 'system';
  created_at: string;
  reason: string;
}

export interface UserRole {
  id: string;
  name: string;
  description: string;
  permissions: string[];
  user_count?: number;
}

export interface UserDocument {
  id: string;
  entity: 'User';
  user_id: string;
  doc_key?: string;
  field_name: string;
  field_key?: string;
  field_label: string;
  label?: string;
  title?: string;
  field_type: 'PDF' | 'Excel' | 'Document' | 'Image' | 'File' | string;
  category: string;
  file_name: string;
  name?: string;
  file_type?: string;
  file_size?: number;
  size?: number;
  data_url?: string;
  dataUrl?: string;
  url?: string;
  path?: string;
  notes?: string;
  resolution_no?: string;
  resolution_date?: string;
  meeting_type?: string;
  signatories?: string;
  status?: string;
  tags?: string[];
  uploaded_at: string;
  uploaded_by?: string;
  active?: boolean;
  user_name?: string;
  username?: string;
  user_email?: string;
  user_role?: string;
}

export interface BoardResolution {
  id: string;
  user_id: string;
  doc_key: string;
  resolution_no: string;
  title: string;
  resolution_date: string;
  meeting_type: string;
  category: string;
  status: 'Approved' | 'Adopted' | 'Pending Signature' | 'Superseded';
  signatories?: string;
  file_name: string;
  file_type?: string;
  field_type: 'PDF' | 'Document' | 'Image' | 'File' | string;
  file_size?: number;
  size?: number;
  data_url?: string;
  url?: string;
  notes?: string;
  uploaded_at: string;
  uploaded_by?: string;
  tags?: string[];
}

export interface User {
  id: string;
  name: string;
  full_name?: string;
  username: string;
  email?: string;
  phone?: string;
  address?: string;
  title?: string;
  bio?: string;
  avatar_url?: string;
  role_id: string;
  role_name: string;
  role_permissions?: string[];
  branch_id: string;
  branch_name?: string;
  branch_code?: string;
  branch_address?: string;
  branch_phone?: string;
  branch_manager?: string;
  cooperative_id: string;
  cooperative_name?: string;
  cooperative_registration_no?: string;
  cooperative_tax_id?: string;
  cooperative_address?: string;
  cooperative_phone?: string;
  cooperative_email?: string;
  cooperative_currency?: string;
  cooperative_currency_symbol?: string;
  cooperative_fiscal_year?: string;
  is_super_admin?: boolean;
  active?: boolean;
  last_login?: string | null;
  created_at?: string;
  documents?: UserDocument[];
  custom_field_values?: Record<string, any>;
}

export interface CoopProfile {
  name: string;
  registration_no?: string;
  currency_code?: string;
  currency_symbol?: string;
  currency?: string;
  operating_mode?: string;
  tax_exempt?: boolean;
  tax_id?: string;
  fiscal_year_start_month?: number;
  fiscal_year?: string;
  contact_email?: string;
  contact_phone?: string;
  email?: string;
  phone?: string;
  address?: string;
}

export interface VerificationTestResult {
  test_id?: number;
  test_number?: number;
  title: string;
  description?: string;
  passed: boolean;
  details: any;
}

export type AuthSession =
  | { type: 'staff'; user: User; token: string }
  | { type: 'member'; member: Member; token: string };
