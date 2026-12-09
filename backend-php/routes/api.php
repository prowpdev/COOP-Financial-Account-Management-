<?php

declare(strict_types=1);

use App\Core\Router;
use App\Controllers\HomeController;
use App\Controllers\CooperativeController;
use App\Controllers\AuthController;
use App\Controllers\MemberPortalController;
use App\Controllers\MemberController;
use App\Controllers\MemberTypeController;
use App\Controllers\LoanController;
use App\Controllers\SavingsController;
use App\Controllers\ShareCapitalController;
use App\Controllers\AccountingController;
use App\Controllers\ApprovalRuleController;
use App\Controllers\ApprovalWorkflowController;
use App\Controllers\BoardResolutionController;
use App\Controllers\BranchController;
use App\Controllers\ConfigController;
use App\Controllers\CashController;
use App\Controllers\CustomFieldController;
use App\Controllers\ReportController;
use App\Controllers\UserController;
use App\Controllers\UserRoleController;
use App\Controllers\DocumentController;
use App\Controllers\FeeController;
use App\Controllers\SystemController;
use App\Controllers\SeederController;
use App\Controllers\LoanProductController;
use App\Controllers\MemberDocumentController;
use App\Controllers\MigrationController;
use App\Controllers\NotificationController;
use App\Controllers\NumberingFormatController;
use App\Controllers\PaymentAllocationRuleController;
use App\Controllers\ReportTemplateController;
use App\Middleware\JwtAuthMiddleware;

/** @var Router $router */

// =========================================================================
// 1. System Health, Diagnostics & Home
// =========================================================================
$router->get('/', [HomeController::class, 'index']);
$router->get('/api', [HomeController::class, 'index']);
$router->get('/test', [HomeController::class, 'test']);
$router->get('/api/test', [HomeController::class, 'test']);

// =========================================================================
// 2. Authentication & Session Management (Staff & Member Portals)
// =========================================================================
// Staff / Admin Authentication
$router->post('/api/auth/login', [AuthController::class, 'login']);
$router->post('/api/auth/register', [AuthController::class, 'register']);

// Member Portal Authentication
$router->post('/api/auth/member-login', [AuthController::class, 'memberLogin']);
$router->post('/api/auth/member-register', [AuthController::class, 'memberRegister']);

// Public Store Branch
$router->post('/api/public/branch', [BranchController::class, 'store']);
$router->get('/api/public/branches', [BranchController::class, 'index']);
// Add cooperative public with secret
$router->get('/api/public/cooperatives', [CooperativeController::class, 'index']);
$router->post('/api/public/cooperative/create', [CooperativeController::class, 'create']);
$router->get('/api/database/seeder', [SeederController::class, 'run']);
// All routes in this group require a valid JWT bearer token.
$router->group([JwtAuthMiddleware::class], function (Router $router): void {
  
// Reports Module Endpoints (Accessible with JWT or Session)
$router->get('/api/accounting-periods', [ReportController::class, 'accountingPeriods']);
$router->get('/accounting-periods', [ReportController::class, 'accountingPeriods']);
$router->get('/api/reports/journal-entries', [ReportController::class, 'journalEntries']);
$router->get('/api/reports/journal-entries/:period_id', [ReportController::class, 'journalEntries']);
$router->get('/reports/journal-entries', [ReportController::class, 'journalEntries']);
$router->get('/reports/journal-entries/:period_id', [ReportController::class, 'journalEntries']);
$router->get('/api/reports/member-transactions', [ReportController::class, 'memberTransactions']);
$router->get('/api/reports/member-transactions/:period_id', [ReportController::class, 'memberTransactions']);
$router->get('/reports/member-transactions', [ReportController::class, 'memberTransactions']);
$router->get('/reports/member-transactions/:period_id', [ReportController::class, 'memberTransactions']);


  $router->post('/api/members/import-csv',[MemberController::class,'import_members']);

    // Common Auth Utilities
    $router->get('/api/auth/me', [AuthController::class, 'me']);
    $router->post('/api/auth/logout', [AuthController::class, 'logout']);
    $router->post('/api/auth/change-password', [AuthController::class, 'changePassword']);
    $router->put('/api/auth/change-password', [AuthController::class, 'changePassword']);

    // Staff User Accounts & Roles
    $router->get('/api/users', [UserController::class, 'index']);
    $router->get('/api/user-roles', [UserRoleController::class, 'index']);
    $router->get('/api/users/me', [UserController::class, 'profile']);
    $router->put('/api/users/:id', [UserController::class, 'updateProfile']);
    $router->get('/api/users/:id', [UserController::class, 'show']);
    $router->delete('/api/users/:id', [UserController::class, 'destroy']);
    //DOCUMENTS
    $router->post('/api/users/:id/documents', [DocumentController::class, 'store']);
    $router->get('/api/users/:id/documents', [DocumentController::class, 'index']);
    $router->delete('/api/users/:id/documents/:docKey', [DocumentController::class, 'destroy']);
    $router->delete('/api/user-documents/:id', [DocumentController::class, 'destroyLegacy']);

    // Board Resolutions
    $router->get('/api/board-resolutions', [BoardResolutionController::class, 'index']);
    $router->post('/api/board-resolutions', [BoardResolutionController::class, 'store']);
    $router->delete('/api/board-resolutions/:id', [BoardResolutionController::class, 'destroy']);

    $router->delete('/api/coop/:id/board-resolutions/:docKey', [BoardResolutionController::class, 'destroy']);
    $router->delete('/api/coop-board-resolution/:id', [BoardResolutionController::class, 'destroyLegacy']);



    // =========================================================================
    // 3. Member Self-Service Portal Endpoints
    // =========================================================================
    $router->get('/api/member-portal/:memberId/dashboard', [MemberPortalController::class, 'dashboard']);
    $router->post('/api/member-portal/:memberId/apply-loan', [MemberPortalController::class, 'applyLoan']);
    $router->post('/api/member-portal/:memberId/deposit', [MemberPortalController::class, 'depositSavings']);
    $router->post('/api/member-portal/:memberId/pay-share-capital', [MemberPortalController::class, 'payShareCapital']);
    $router->post('/api/member-portal/:memberId/loan-payment', [MemberPortalController::class, 'makeLoanPayment']);

    // =========================================================================
    // 4. System Setup, Verification & Seeder
    // =========================================================================
    $router->get('/api/system/setup/status', [SystemController::class, 'status']);
    $router->post('/api/system/setup/complete-all', [SystemController::class, 'completeAll']);
    $router->post('/api/system/setup/step', [SystemController::class, 'runStep']);
    $router->post('/api/system/setup/reset-scratch', [SystemController::class, 'resetScratch']);
    $router->post('/api/system/purge-operational-data', [SystemController::class, 'resetScratch']);
    $router->post('/api/system/reset-seed', [SystemController::class, 'resetSeed']);
    $router->post('/api/system/seed-sample-data', [SystemController::class, 'seedSampleMembers']);
    $router->post('/api/system/run-verification-tests', [SystemController::class, 'runVerificationTests']);

    // $router->get('/api/database/seeder', [SeederController::class, 'run']);
    // $router->post('/api/database/seeder', [SeederController::class, 'run']);
    $router->get('/api/database/seeder/reset', [SeederController::class, 'reset']);
    $router->post('/api/database/seeder/reset', [SeederController::class, 'reset']);

    // =========================================================================
    // 5. Members Management (Staff)
    // =========================================================================
    $router->get('/api/members', [MemberController::class, 'index']);
    $router->post('/api/members', [MemberController::class, 'store']);
    $router->get('/api/members/:id', [MemberController::class, 'show']);
    $router->put('/api/members/:id', [MemberController::class, 'update']);
    $router->delete('/api/members/:id', [MemberController::class, 'destroy']);
    $router->get('/api/members/:id/report', [MemberController::class, 'report']);
    $router->get('/api/members/:id/profile', [MemberController::class, 'profile']);
    // Member Document
    $router->post('/api/members/:id/documents', [MemberDocumentController::class, 'uploadDocument']);
    $router->delete('/api/members/:id/documents/:docKey', [MemberDocumentController::class, 'deleteDocument']);
  
    // ================================================================
    // Member Types Management
    // ================================================================
    $router->get('/api/member-types',[MemberTypeController::class, 'index']);
    $router->post('/api/member-types', [MemberTypeController::class, 'store']);
    $router->get('/api/member-types/:id',[MemberTypeController::class, 'show']);
    $router->put('/api/member-types/:id',[MemberTypeController::class, 'update']);
    $router->delete('/api/member-types/:id',[MemberTypeController::class, 'destroy']);


    // =========================================================================
    // 6. Loans & Credit Management
    // =========================================================================
    $router->get('/api/loans', [LoanController::class, 'index']);
    $router->post('/api/loans', [LoanController::class, 'store']);
    $router->get('/api/loans/:id', [LoanController::class, 'show']);
    $router->get('/api/loans/:id/schedule', [LoanController::class, 'schedule']);
    // $router->post('/api/loans/originate', [LoanController::class, 'originate']);
    // $router->post('/api/loans/apply', [LoanController::class, 'apply']);
    $router->post('/api/loans/calculate-schedule', [LoanController::class, 'calculateSchedule']);
    $router->post('/api/loans/payments', [LoanController::class, 'payment']);
    $router->put('/api/loans/payments/:id', [LoanController::class, 'adjustPayment']);
    $router->post('/api/loans/repay', [LoanController::class, 'repay']);
    $router->post('/api/loans/:id/repay', [LoanController::class, 'repay']);
    $router->delete('/api/loans/:id', [LoanController::class, 'destroy']);
    // 
    $router->put('/api/loan/:id', [LoanController::class, 'updateLoanStatus']);
    //New implementation of Loan process
    $router->post('/api/loan/applications', [LoanController::class, 'applications']);
    $router->post('/api/loan/apply', [LoanController::class, 'apply']);
    $router->post('/api/loan/applications/approve', [LoanController::class, 'approveApplication']);
    $router->post('/api/loan/applications/reject', [LoanController::class, 'rejectApplication']);
    $router->post('/api/loan/originate', [LoanController::class, 'originate']);

    // Audit Logs & Regulatory Compliance
    $router->get('/api/audit-logs', [ConfigController::class, 'auditLogs']);
    $router->post('/api/audit-logs', [ConfigController::class, 'recordAuditLog']);
    $router->get('/api/configuration_audit_trails', [ConfigController::class, 'auditLogs']);

    // =========================================================================
    // 7. Savings Deposit Accounts & Passbooks
    // =========================================================================
    $router->get('/api/savings/accounts', [SavingsController::class, 'index']);
    $router->post('/api/savings/accounts', [SavingsController::class, 'store']);
    $router->get('/api/savings/accounts/:id', [SavingsController::class, 'show']);
    $router->post('/api/savings/transactions', [SavingsController::class, 'transaction']);
    $router->post('/api/savings/transact', [SavingsController::class, 'transaction']);
    $router->delete('/api/savings/accounts/:id', [SavingsController::class, 'destroy']);

    // =========================================================================
    // 8. Share Capital (Capital Build-Up / CBU)
    // =========================================================================
    $router->get('/api/share-capital/accounts', [ShareCapitalController::class, 'index']);
    $router->post('/api/share-capital/accounts', [ShareCapitalController::class, 'store']);
    $router->get('/api/share-capital/accounts/:id', [ShareCapitalController::class, 'show']);
    $router->put('/api/share-capital/accounts/:id', [ShareCapitalController::class, 'update']);
    $router->delete('/api/share-capital/accounts/:id', [ShareCapitalController::class, 'destroy']);
    $router->post('/api/share-capital/payments', [ShareCapitalController::class, 'payment']);
    $router->post('/api/share-capital/pay', [ShareCapitalController::class, 'payment']);
    $router->get('/api/share-capital/settings', [ShareCapitalController::class, 'getSettings']);
    $router->post('/api/share-capital/settings', [ShareCapitalController::class, 'storeSetting']);
    $router->put('/api/share-capital/settings/:id', [ShareCapitalController::class, 'updateSetting']);

    // =========================================================================
    // 9. Multi-Branch Cash Accounts & Vault Liquidity
    // =========================================================================
    $router->get('/api/cash-accounts', [CashController::class, 'index']);
    $router->post('/api/cash-accounts', [CashController::class, 'store']);
    $router->post('/api/config/cash-accounts', [CashController::class, 'store']);
    $router->put('/api/config/cash-accounts/:id', [CashController::class, 'update']);
    $router->delete('/api/config/cash-accounts/:id', [CashController::class, 'destroy']);
    $router->get('/api/cash-accounts/:id', [CashController::class, 'show']);
    $router->put('/api/cash-accounts/:id', [CashController::class, 'update']);
    $router->delete('/api/cash-accounts/:id', [CashController::class, 'destroy']);
    $router->post('/api/cash-accounts/transfer', [CashController::class, 'transfer']);
    $router->post('/api/cash-accounts/replenish', [CashController::class, 'replenish']);
    $router->post('/api/cash-accounts/auto-align', [CashController::class, 'autoAlign']);

    // =========================================================================
    // 10. Accounting & General Ledger (CDA Standard)
    // =========================================================================
    $router->get('/api/accounting/chart', [AccountingController::class, 'chart']);
    $router->post('/api/accounting/chart', [AccountingController::class, 'saveAccount']);
    $router->get('/api/config/chart-of-accounts', [AccountingController::class, 'chart']);
    $router->post('/api/config/chart-of-accounts', [AccountingController::class, 'saveAccount']);
    $router->put('/api/config/chart-of-accounts/:id', [AccountingController::class, 'updateAccount']);
    $router->delete('/api/config/chart-of-accounts/:id', [AccountingController::class, 'deleteAccount']);
    // import and export
    $router->post('/api/accounting/chart/import-csv', [AccountingController::class, 'importChart']);
    $router->post('/api/config/chart-of-accounts/import-csv', [AccountingController::class, 'importChart']);
    $router->get('/api/accounting/chart/export-csv', [AccountingController::class, 'exportChart']);
    $router->get('/api/config/chart-of-accounts/export-csv', [AccountingController::class, 'exportChart']);


    $router->get('/api/accounting/journals', [AccountingController::class, 'journals']);
    $router->get('/api/accounting/reconciliation', [AccountingController::class, 'reconciliation']);
    $router->post('/api/accounting/journals', [AccountingController::class, 'storeJournal']);
    $router->post('/api/accounting/journals/import-csv', [AccountingController::class, 'importJournals']);
    $router->post('/api/accounting/manual-journal', [AccountingController::class, 'manualJournal']);
    $router->post('/api/accounting/manual-journal/import-csv', [AccountingController::class, 'importJournals']);
    $router->get('/api/accounting/journals/:id', [AccountingController::class, 'showJournal']);
    $router->put('/api/accounting/journals/:id', [AccountingController::class, 'updateJournal']);
    $router->put('/api/accounting/manual-journal/:id', [AccountingController::class, 'updateJournal']);
    $router->put('/api/accounting/journals/:id/custom-fields', [AccountingController::class, 'updateJournalCustomFields']);
    $router->put('/api/accounting/manual-journal/:id/custom-fields', [AccountingController::class, 'updateJournalCustomFields']);
    $router->delete('/api/accounting/journals/:id', [AccountingController::class, 'deleteJournal']);
    $router->delete('/api/accounting/journals', [AccountingController::class, 'batchDeleteJournal']);
    $router->post('/api/accounting/journals/:id/reverse', [AccountingController::class, 'reverseJournal']);
    $router->delete('/api/accounting/journals/:id', [AccountingController::class, 'deleteJournal']);

    $router->get('/api/config/accounting-mappings', [AccountingController::class, 'mappings']);
    $router->post('/api/config/accounting-mappings', [AccountingController::class, 'storeMapping']);
    $router->put('/api/config/accounting-mappings/:id', [AccountingController::class, 'updateMapping']);
    $router->delete('/api/config/accounting-mappings/:id', [AccountingController::class, 'deleteMapping']);
    $router->post('/api/config/accounting-mappings/reset', [AccountingController::class, 'resetMappings']);

    $router->post('/api/config/accounting-periods/close', [AccountingController::class, 'closePeriod']);
    $router->post('/api/config/accounting-periods/reopen', [AccountingController::class, 'reopenPeriod']);
    $router->post('/api/config/accounting-periods/create', [AccountingController::class, 'createAccountingPeriod']);
    $router->post('/api/config/accounting-periods/generate-year', [AccountingController::class, 'generateYearlyPeriods']);
    $router->post('/api/accounting-periods/generate-year', [AccountingController::class, 'generateYearlyPeriods']);
    $router->post('/api/config/accounting-periods/delete', [AccountingController::class, 'deleteAccountingPeriod']);
    $router->delete('/api/config/accounting-periods/:id', [AccountingController::class, 'deleteAccountingPeriod']);


    // =========================================================================
    // 11. Cooperative 
    // =========================================================================
    $router->get('/api/config/coop', [CooperativeController::class, 'index']);
    $router->get('/api/config/coop/{id}', [CooperativeController::class, 'show']);
    $router->post('/api/config/coop/create', [CooperativeController::class, 'create']);
    $router->put('/api/config/coop/update/{id}', [CooperativeController::class, 'update']);
    $router->delete('/api/config/coop/delete/{id}', [CooperativeController::class, 'delete']);

    $router->get('/api/coop/:id', [CooperativeController::class, 'show']);

    // =========================================================================
    // 11. Configuration Center
    // =========================================================================
    $router->get('/api/config/all', [ConfigController::class, 'all']);

    // Branches
    $router->get('/api/branches', [ConfigController::class, 'branches']);
    $router->get('/api/config/branches', [ConfigController::class, 'branches']);
    $router->post('/api/branches', [ConfigController::class, 'storeBranch']);
    $router->post('/api/config/branches', [ConfigController::class, 'storeBranch']);
    $router->put('/api/config/branches/:id', [ConfigController::class, 'updateBranch']);
    $router->delete('/api/config/branches/:id', [ConfigController::class, 'destroyBranch']);
    // $router->post('/api/config/documents', [ConfigController::class, 'uploadDocument']);

    // Loan Products
    $router->get('/api/config/loan-products', [LoanProductController::class, 'index']);
    $router->get('/api/loan-products', [LoanProductController::class, 'index']);
    $router->get('/api/config/loan-products/export-csv', [LoanProductController::class, 'exportCsv']);
    $router->get('/api/loan-products/export-csv', [LoanProductController::class, 'exportCsv']);
    $router->post('/api/config/loan-products/import-csv', [LoanProductController::class, 'importCsv']);
    $router->post('/api/loan-products/import-csv', [LoanProductController::class, 'importCsv']);
    $router->post('/api/config/loan-products', [LoanProductController::class, 'store']);
    $router->put('/api/config/loan-products/:id', [LoanProductController::class, 'update']);
    $router->delete('/api/config/loan-products/:id', [LoanProductController::class, 'destroy']);

    // Savings Products
    $router->get('/api/savings-products', [SavingsController::class, 'index']);
    $router->get('/api/config/savings-products', [SavingsController::class, 'index']);
    $router->post('/api/config/savings-products', [SavingsController::class, 'store']);
    $router->put('/api/config/savings-products/:id', [SavingsController::class, 'update']);
    $router->delete('/api/config/savings-products/:id', [SavingsController::class, 'destroy']);

    // Feature Toggles
    $router->get('/api/feature-toggles', [ConfigController::class, 'featureToggles']);
    $router->get('/api/config/feature-toggles', [ConfigController::class, 'featureToggles']);
    $router->post('/api/feature-toggles', [ConfigController::class, 'updateToggle']);
    $router->post('/api/config/feature-toggles/toggle', [ConfigController::class, 'updateToggle']);

    // System Settings
    $router->get('/api/system-settings', [ConfigController::class, 'systemSettings']);
    $router->get('/api/config/system-settings', [ConfigController::class, 'systemSettings']);
    $router->put('/api/config/system-settings', [ConfigController::class, 'updateSystemSettings']);

    // Fees
    $router->get('/api/config/fees', [FeeController::class, 'index']);
    $router->post('/api/config/fees', [FeeController::class, 'store']);
    $router->put('/api/config/fees/:id', [FeeController::class, 'update']);
    $router->delete('/api/config/fees/:id', [FeeController::class, 'destroy']);

    // Approval Workflows & Rules
    $router->get('/api/config/approval-workflows', [ApprovalWorkflowController::class, 'index']);
    $router->get('/api/config/approval-rules', [ApprovalRuleController::class, 'approvalRules']);
    $router->post('/api/config/approval-rules', [ApprovalRuleController::class, 'storeApprovalRule']);
    $router->put('/api/config/approval-rules/:id', [ApprovalRuleController::class, 'updateApprovalRule']);
    $router->delete('/api/config/approval-rules/:id', [ApprovalRuleController::class, 'deleteApprovalRule']);

    // Custom Fields
    $router->get('/api/config/custom-fields', [CustomFieldController::class, 'index']);
    $router->post('/api/config/custom-fields', [CustomFieldController::class, 'store']);
    $router->put('/api/config/custom-fields/:id', [CustomFieldController::class, 'update']);
    $router->delete('/api/config/custom-fields/:id', [CustomFieldController::class, 'destroy']);

    // Numbering Formats & Payment Allocation
    $router->post('/api/config/numbering-formats', [NumberingFormatController::class, 'store']);
    $router->put('/api/config/numbering-formats/:id', [NumberingFormatController::class, 'update']);
    $router->delete('/api/config/numbering-formats/:id', [NumberingFormatController::class, 'destroy']);
    $router->get('/api/config/payment-allocation-rules/alloc_cda_std', [PaymentAllocationRuleController::class, 'index']);
    $router->put('/api/config/payment-allocation-rules/:id', [PaymentAllocationRuleController::class, 'update']);

    // Report Templates
    $router->get('/api/report-templates', [ReportTemplateController::class, 'index']);
    $router->get('/api/report-templates/:id', [ReportTemplateController::class, 'show']);
    $router->post('/api/report-templates', [ReportTemplateController::class, 'store']);
    $router->put('/api/report-templates/:id', [ReportTemplateController::class, 'update']);
    $router->delete('/api/report-templates/:id', [ReportTemplateController::class, 'destroy']);
    $router->delete('/api/report-templates', [ReportTemplateController::class, 'destroy']);

    // =========================================================================
    // 12. Financial Reports & Executive Dashboard
    // =========================================================================
    $router->get('/api/accounting-periods', [ReportController::class, 'accountingPeriods']);
    $router->get('/accounting-periods', [ReportController::class, 'accountingPeriods']);
    $router->get('/api/config/accounting-periods', [ReportController::class, 'accountingPeriods']);
    $router->get('/api/reports/trial-balance', [ReportController::class, 'trialBalance']);
    $router->get('/api/reports/financial-statements', [ReportController::class, 'financialStatements']);
    $router->get('/api/dashboard/stats', [ReportController::class, 'dashboardStats']);
    // reports base on periods
    $router->get('/api/reports/journal-entries', [ReportController::class, 'journalEntries']);
    $router->get('/api/reports/journal-entries/:period_id', [ReportController::class, 'journalEntries']);
    $router->get('/reports/journal-entries', [ReportController::class, 'journalEntries']);
    $router->get('/reports/journal-entries/:period_id', [ReportController::class, 'journalEntries']);
    $router->get('/api/reports/member-transactions', [ReportController::class, 'memberTransactions']);
    $router->get('/api/reports/member-transactions/:period_id', [ReportController::class, 'memberTransactions']);
    $router->get('/reports/member-transactions', [ReportController::class, 'memberTransactions']);
    $router->get('/reports/member-transactions/:period_id', [ReportController::class, 'memberTransactions']);
    //subsidiary 
    $router->get('/get/journal/subsidiary/:id', [ReportController::class, 'getJournalSubsidiaryData']);
    $router->get('/get/member/subsidiary/:id', [ReportController::class, 'getMemberSubsidiaryData']);

    // Subsidiary Ledger reports
    $router->get('/api/reports/subsidiary-ledger', [ReportController::class, 'subsidiaryLedger']);
    $router->get('/api/reports/subsidiary-ledger/:period_id', [ReportController::class, 'subsidiaryLedger']);
    $router->get('/reports/subsidiary-ledger', [ReportController::class, 'subsidiaryLedger']);
    $router->get('/reports/subsidiary-ledger/:period_id', [ReportController::class, 'subsidiaryLedger']);
    // Notifications
    $router->get('/notifications', [NotificationController::class, 'index']);

    // =========================================================================
    // 13. Database Schema Migrations & Auto-Inspection
    // =========================================================================
    $router->post('/api/db/migration/run', [MigrationController::class, 'run']);
    $router->get('/api/db/migration/run', [MigrationController::class, 'run']);
    $router->post('/db/migration/run', [MigrationController::class, 'run']);
    $router->get('/db/migration/run', [MigrationController::class, 'run']);

});

$router->get('/db/migrate', [MigrationController::class, 'migrate']);

// Also allow direct trigger with header/query token for system administration
$router->post('/api/db/migration/run', [MigrationController::class, 'run']);
$router->get('/api/db/migration/run', [MigrationController::class, 'run']);

