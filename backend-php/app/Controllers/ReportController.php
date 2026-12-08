<?php

declare(strict_types=1);

namespace App\Controllers;

use App\Services\ReportService;
use App\Models\JournalLineModel;
use PDO;

class ReportController extends BaseController
{
    private ReportService $reports;
    private JournalLineModel $journal_line;

    public function __construct(PDO $db)
    {
        parent::__construct($db);
        $this->reports = new ReportService($db);
        $this->journal_line = new JournalLineModel($db);
    }
    public function getMemberSubsidiaryData(string $id):array
    {
      
        $this->success($this->reports->getMemberData($id));
    }
    public function getJournalSubsidiaryData(string $id):array
    {
      
        $this->success($this->reports->getJournalData($id));
    }
    /**
     * GET /api/accounting-periods
     */
    public function accountingPeriods(): never
    {
        $fiscalYear = $this->getQuery('fiscal_year');
        $periods = $this->reports->getAccountingPeriods($fiscalYear);
        $this->success($periods);
    }

    /**
     * GET /api/reports/trial-balance
     */
    public function trialBalance(): never
    {
        $asOfDate = $this->getQuery('as_of_date') ?? $this->getQuery('asOfDate');
        $periodId = $this->getQuery('period_id');
        $fiscalYear = $this->getQuery('fiscal_year');
        $startDate = $this->getQuery('start_date') ?? $this->getQuery('date_from');
        $endDate = $this->getQuery('end_date') ?? $this->getQuery('date_to');
        $branchId = $this->getCurrentUserBranchId() ?? $this->getQuery('current_branch_id') ?? $this->getQuery('branch_id');

        $tb = $this->reports->getTrialBalance($asOfDate, $branchId, $startDate, $endDate, $periodId, $fiscalYear);
        $this->success($tb);
    }

    /**
     * GET /api/reports/financial-statements
     */
    public function financialStatements(): never
    {
        $asOfDate = $this->getQuery('as_of_date') ?? $this->getQuery('asOfDate');
        $periodId = $this->getQuery('period_id');
        $fiscalYear = $this->getQuery('fiscal_year');
        $startDate = $this->getQuery('start_date') ?? $this->getQuery('date_from');
        $endDate = $this->getQuery('end_date') ?? $this->getQuery('date_to');
        $branchId = $this->getCurrentUserBranchId() ?? $this->getQuery('current_branch_id') ?? $this->getQuery('branch_id');

        $fs = $this->reports->getFinancialStatements($asOfDate, $branchId, $startDate, $endDate, $periodId, $fiscalYear);
        $this->success($fs);
    }

    /**
     * GET /api/dashboard/stats
     */
    public function dashboardStats(): never
    {
        $branchId = $this->getCurrentUserBranchId() ?? $this->getQuery('current_branch_id') ?? $this->getQuery('branchId');
        $stats = $this->reports->getDashboardStats();
        $this->success($stats);
    }

    /**
     * GET /api/reports/journal-entries
     * GET /api/reports/journal-entries/:period_id
     */
    public function journalEntries(?string $periodId = null): never
    {
        $periodId = $periodId ?? $this->getQuery('period_id');
        $fiscalYear = $this->getQuery('fiscal_year');
        $branchId = $this->getCurrentUserBranchId()
            ?? $this->getQuery('current_branch_id')
            ?? $this->getQuery('branch_id');
        $memberId = $this->getQuery('member_id');
        $startDate = $this->getQuery('start_date') ?? $this->getQuery('date_from');
        $endDate = $this->getQuery('end_date') ?? $this->getQuery('date_to');
        if (!$startDate && !$endDate && $fiscalYear && $fiscalYear !== 'all') {
            $startDate = "{$fiscalYear}-01-01";
            $endDate = "{$fiscalYear}-12-31";
        }
        $glAccountsParam = $this->getQuery('gl_account_ids');
        $glAccounts = $glAccountsParam ? explode(',', (string)$glAccountsParam) : null;

        $report = $this->reports->getJournalEntriesReport(
            $periodId,
            $branchId,
            $memberId,
            $startDate,
            $endDate,
            $glAccounts
        );

        $this->success($report);
    }

    /**
     * GET /api/reports/member-transactions
     * GET /api/reports/member-transactions/:period_id
     */
    public function memberTransactions(?string $periodId = null): never
    {
        $periodId = $periodId ?? $this->getQuery('period_id');
        $fiscalYear = $this->getQuery('fiscal_year');
        $branchId = $this->getCurrentUserBranchId()
            ?? $this->getQuery('current_branch_id')
            ?? $this->getQuery('branch_id');
        $memberId = $this->getQuery('member_id');
        $startDate = $this->getQuery('start_date') ?? $this->getQuery('date_from');
        $endDate = $this->getQuery('end_date') ?? $this->getQuery('date_to');
        if (!$startDate && !$endDate && $fiscalYear && $fiscalYear !== 'all') {
            $startDate = "{$fiscalYear}-01-01";
            $endDate = "{$fiscalYear}-12-31";
        }
        $glAccountsParam = $this->getQuery('gl_account_ids');
        $glAccounts = $glAccountsParam ? explode(',', (string)$glAccountsParam) : null;

        $report = $this->reports->getMemberTransactionsReport(
            $periodId,
            $branchId,
            $memberId,
            $startDate,
            $endDate,
            $glAccounts
        );

        $this->success($report);
    }

    /**
     * GET /api/reports/subsidiary-ledger
     * GET /api/reports/subsidiary-ledger/:period_id
     */
    public function subsidiaryLedger(?string $periodId = null): never
    {
        $periodId = $periodId ?? $this->getQuery('period_id');
        $fiscalYear = $this->getQuery('fiscal_year');
        $branchId = $this->getCurrentUserBranchId()
            ?? $this->getQuery('current_branch_id')
            ?? $this->getQuery('branch_id');
        $memberId = $this->getQuery('member_id');
        $ledgerType = $this->getQuery('ledger_type') ?? 'all';
        $startDate = $this->getQuery('start_date') ?? $this->getQuery('date_from');
        $endDate = $this->getQuery('end_date') ?? $this->getQuery('date_to');
        if (!$startDate && !$endDate && $fiscalYear && $fiscalYear !== 'all') {
            $startDate = "{$fiscalYear}-01-01";
            $endDate = "{$fiscalYear}-12-31";
        }
        $status = $this->getQuery('status');
        $loanId = $this->getQuery('loan_id');
        $glAccountCode = $this->getQuery('gl_account_code');
        $glAccountId = $this->getQuery('gl_account_id');

        $report = $this->reports->getSubsidiaryLedger([
            'period_id' => $periodId,
            'branch_id' => $branchId,
            'member_id' => $memberId,
            'ledger_type' => $ledgerType,
            'start_date' => $startDate,
            'end_date' => $endDate,
            'status' => $status,
            'loan_id' => $loanId,
            'gl_account_code' => $glAccountCode,
            'gl_account_id' => $glAccountId,
        ]);

        $this->success($report);
    }
}
