<?php

declare(strict_types=1);

namespace App\Services;

use App\Core\BranchScope;
use PDO;

class ReportService
{
    public function __construct(private PDO $db) {}

    /**
     * Compute Real-time CDA-compliant Trial Balance
     */

    /**
     * Compute real-time CDA-oriented Trial Balance and
     * financial statement totals from posted General Ledger entries.
     *
     * @param string|null $asOfDate Reporting date (Y-m-d)
     * @param string|null $branchId Optional branch filter
     *
     * @return array
     */
    public function getTrialBalance(
        ?string $asOfDate = null,
        ?string $branchId = null,
        ?string $startDate = null,
        ?string $endDate = null,
        ?string $periodId = null,
        ?string $fiscalYear = null
    ): array {
        $period = null;
        if (!empty($periodId) && $periodId !== 'all') {
            $periodStmt = $this->db->prepare("SELECT * FROM accounting_periods WHERE id = :id LIMIT 1");
            $periodStmt->execute(['id' => $periodId]);
            $period = $periodStmt->fetch(PDO::FETCH_ASSOC) ?: null;
        }

        $effectiveStart = !empty($startDate) ? $startDate : ($period['start_date'] ?? null);
        $effectiveEnd = !empty($endDate) ? $endDate : ($period['end_date'] ?? null);

        if (empty($effectiveStart) && empty($effectiveEnd) && !empty($fiscalYear) && $fiscalYear !== 'all') {
            $fy = trim($fiscalYear);
            $effectiveStart = "{$fy}-01-01";
            $effectiveEnd = "{$fy}-12-31";
        }

        /*
     * Get all Chart of Accounts.
     */
        $coaSql = "
        SELECT *
        FROM chart_of_accounts
        ORDER BY account_code ASC
    ";

        $coaStmt = $this->db->prepare($coaSql);
        $coaStmt->execute();

        $accounts = $coaStmt->fetchAll(PDO::FETCH_ASSOC);

        /*
     * Get posted journal lines matching the period / fiscal year / date range.
     * Optionally filter by branch.
     */
        $sql = "
        SELECT
            jl.account_id,
            COALESCE(SUM(jl.debit), 0) AS total_debit,
            COALESCE(SUM(jl.credit), 0) AS total_credit
        FROM journal_lines jl
        INNER JOIN journal_entries je
            ON je.id = jl.journal_entry_id
        WHERE COALESCE(je.status, 'Posted') != 'Reversed'
    ";

        $params = [];

        if (!empty($periodId) && $periodId !== 'all' && !empty($period)) {
            if (!empty($effectiveStart) && !empty($effectiveEnd)) {
                $sql .= " AND (je.period_id = :period_id OR (je.posting_date >= :start_date AND je.posting_date <= :end_date))";
                $params['period_id'] = $periodId;
                $params['start_date'] = $effectiveStart;
                $params['end_date'] = $effectiveEnd;
            } else {
                $sql .= " AND je.period_id = :period_id";
                $params['period_id'] = $periodId;
            }
        } else {
            if (!empty($effectiveStart)) {
                $sql .= " AND je.posting_date >= :start_date";
                $params['start_date'] = $effectiveStart;
            }
            if (!empty($effectiveEnd)) {
                $sql .= " AND je.posting_date <= :end_date";
                $params['end_date'] = $effectiveEnd;
            }
        }

        if (!empty($asOfDate)) {
            $sql .= " AND je.posting_date <= :as_of_date";
            $params['as_of_date'] = $asOfDate;
        }

        BranchScope::appendCondition(
            $sql,
            $params,
            'je.branch_id',
            $branchId
        );

        $sql .= "
        GROUP BY jl.account_id
    ";

        $stmt = $this->db->prepare($sql);
        $stmt->execute($params);

        $journalBalances = $stmt->fetchAll(PDO::FETCH_ASSOC);

        /*
     * Build account lookup & balance lookup (including posted accounts not in COA).
     */
        $coaById = [];
        $coaByCode = [];
        foreach ($accounts as $accRow) {
            $coaById[(string)$accRow['id']] = $accRow;
            $c = trim((string)($accRow['account_code'] ?? $accRow['code'] ?? ''));
            if ($c !== '') {
                $coaByCode[$c] = $accRow;
            }
        }

        $balanceMap = [];

        foreach ($journalBalances as $row) {
            $accountId = (string) $row['account_id'];
            $stripped = str_starts_with($accountId, 'acc_') ? substr($accountId, 4) : $accountId;
            $resolved = $coaById[$accountId] ?? $coaByCode[$stripped] ?? null;

            if (!$resolved) {
                $firstChar = substr($stripped, 0, 1);
                $inferredCat = match ($firstChar) {
                    '1' => 'Asset',
                    '2' => 'Liability',
                    '3' => 'Equity',
                    '4' => 'Revenue',
                    '5', '6', '7', '8', '9' => 'Expense',
                    default => 'Asset',
                };
                $resolved = [
                    'id'             => $accountId,
                    'account_code'   => $stripped,
                    'name'           => "GL Account {$stripped}",
                    'category'       => $inferredCat,
                    'normal_balance' => ($inferredCat === 'Asset' || $inferredCat === 'Expense') ? 'Debit' : 'Credit',
                    'report_group'   => $inferredCat,
                ];
                $accounts[] = $resolved;
                $coaById[$accountId] = $resolved;
            }

            $key = (string)$resolved['id'];
            if (!isset($balanceMap[$key])) {
                $balanceMap[$key] = ['debit' => 0.0, 'credit' => 0.0];
            }
            $balanceMap[$key]['debit'] += (float) $row['total_debit'];
            $balanceMap[$key]['credit'] += (float) $row['total_credit'];
        }

        /*
     * Build Trial Balance.
     */
        $balances = [];

        $normalizeCat = static function (?string $cat, ?string $code): string {
            $c = strtolower(trim((string)$cat));
            if (str_contains($c, 'asset')) return 'Asset';
            if (str_contains($c, 'liabil')) return 'Liability';
            if (str_contains($c, 'equit')) return 'Equity';
            if (str_contains($c, 'rev') || str_contains($c, 'incom')) return 'Revenue';
            if (str_contains($c, 'exp') || str_contains($c, 'cost')) return 'Expense';
            return match (substr(trim((string)$code), 0, 1)) {
                '1' => 'Asset',
                '2' => 'Liability',
                '3' => 'Equity',
                '4' => 'Revenue',
                '5', '6', '7', '8', '9' => 'Expense',
                default => 'Asset',
            };
        };

        foreach ($accounts as $account) {
            $accountId = (string) $account['id'];

            $totalAccountDebit =
                $balanceMap[$accountId]['debit'] ?? 0.0;

            $totalAccountCredit =
                $balanceMap[$accountId]['credit'] ?? 0.0;

            // Skip accounts without GL activity.
            if (
                abs($totalAccountDebit) < 0.000001 &&
                abs($totalAccountCredit) < 0.000001
            ) {
                continue;
            }

            $rawCode = trim((string)($account['account_code'] ?? $account['code'] ?? str_replace('acc_', '', $accountId)));
            $normCategory = $normalizeCat($account['category'] ?? '', $rawCode);
            $normalBalance = $account['normal_balance'] ?? (($normCategory === 'Asset' || $normCategory === 'Expense') ? 'Debit' : 'Credit');

            $netDebit = 0.0;
            $netCredit = 0.0;

            /*
         * Calculate net Trial Balance amount based on
         * the account's normal balance.
         */
            if (strcasecmp($normalBalance, 'Debit') === 0) {
                $net = $totalAccountDebit - $totalAccountCredit;

                if ($net >= 0) {
                    $netDebit = $net;
                } else {
                    $netCredit = abs($net);
                }
            } else {
                $net = $totalAccountCredit - $totalAccountDebit;

                if ($net >= 0) {
                    $netCredit = $net;
                } else {
                    $netDebit = abs($net);
                }
            }

            // Statement net signed balance (+Dr - Cr for Asset/Expense, +Cr - Dr for Liability/Equity/Revenue)
            $statementBalance = ($normCategory === 'Asset' || $normCategory === 'Expense')
                ? ($totalAccountDebit - $totalAccountCredit)
                : ($totalAccountCredit - $totalAccountDebit);

            $balances[] = [
                'id' => $accountId,
                'code' => $rawCode,
                'account_code' => $rawCode,
                'name' => $account['name'] ?? '',
                'type' => $account['category'] ?? $normCategory,
                'category' => $normCategory,
                'report_group' => $account['report_group'] ?? $normCategory,
                'normal_balance' => $normalBalance,

                // Net Trial Balance balances.
                'debit' => round($netDebit, 2),
                'credit' => round($netCredit, 2),

                // Statement net balance (both keys provided for full compatibility)
                'balance' => round($statementBalance, 2),
                'net_balance' => round($statementBalance, 2),

                // Original GL movements.
                'gross_debit' => round($totalAccountDebit, 2),
                'gross_credit' => round($totalAccountCredit, 2),
            ];
        }

        /*
     * Sort accounts by account code.
     */
        usort(
            $balances,
            function (array $a, array $b): int {
                return strnatcasecmp(
                    (string) $a['code'],
                    (string) $b['code']
                );
            }
        );

        /*
     * Calculate Trial Balance totals.
     */
        $totalDebit = 0.0;
        $totalCredit = 0.0;

        foreach ($balances as $balance) {
            $totalDebit += (float) $balance['debit'];
            $totalCredit += (float) $balance['credit'];
        }

        $totalDebit = round($totalDebit, 2);
        $totalCredit = round($totalCredit, 2);

        $variance = round($totalDebit - $totalCredit, 2);
        $isBalanced = abs($variance) < 0.01;

        /*
     * Build financial statement data.
     */
        $assets = [];
        $liabilities = [];
        $equity = [];

        $totalAssets = 0.0;
        $totalLiabilities = 0.0;
        $totalEquityAccounts = 0.0;
        $totalRevenue = 0.0;
        $totalExpenses = 0.0;

        foreach ($balances as $balance) {
            $code = trim((string) $balance['code']);
            $category = strtolower(
                trim((string) $balance['category'])
            );

            $debit = (float) $balance['debit'];
            $credit = (float) $balance['credit'];

            /*
         * Determine account type.
         *
         * Prefer the chart-of-accounts category.
         * Use the account code prefix as a fallback.
         */
            if (
                str_contains($category, 'asset')
            ) {
                $group = 'Asset';
            } elseif (
                str_contains($category, 'liabil')
            ) {
                $group = 'Liability';
            } elseif (
                str_contains($category, 'equit')
            ) {
                $group = 'Equity';
            } elseif (
                str_contains($category, 'revenue') ||
                str_contains($category, 'income')
            ) {
                $group = 'Revenue';
            } elseif (
                str_contains($category, 'expense') ||
                str_contains($category, 'cost')
            ) {
                $group = 'Expense';
            } else {
                $group = match (substr($code, 0, 1)) {
                    '1' => 'Asset',
                    '2' => 'Liability',
                    '3' => 'Equity',
                    '4' => 'Revenue',
                    '5', '6', '7', '8', '9' => 'Expense',
                    default => 'Other',
                };
            }

            $row = $balance;

            switch ($group) {
                case 'Asset':
                    // Debit-normal account balance.
                    $amount = round($debit - $credit, 2);

                    if (abs($amount) >= 0.005) {
                        $row['amount'] = $amount;

                        $row['report_group'] =
                            str_starts_with($code, '11')
                            ? 'Current Assets'
                            : 'Non-Current Assets';

                        $assets[] = $row;
                        $totalAssets += $amount;
                    }
                    break;

                case 'Liability':
                    // Credit-normal account balance.
                    $amount = round($credit - $debit, 2);

                    if (abs($amount) >= 0.005) {
                        $row['amount'] = $amount;

                        $row['report_group'] =
                            str_starts_with($code, '21')
                            ? 'Current Liabilities'
                            : 'Non-Current Liabilities';

                        $liabilities[] = $row;
                        $totalLiabilities += $amount;
                    }
                    break;

                case 'Equity':
                    // Credit-normal account balance.
                    $amount = round($credit - $debit, 2);

                    if (abs($amount) >= 0.005) {
                        $row['amount'] = $amount;

                        $row['report_group'] = match (substr($code, 0, 2)) {
                            '31' => 'Share Capital',
                            '32' => 'Reserves',
                            '39' => 'Equity Surplus',
                            default => 'Other Equity',
                        };

                        $equity[] = $row;
                        $totalEquityAccounts += $amount;
                    }
                    break;

                case 'Revenue':
                    // Revenue normally has a credit balance.
                    $totalRevenue += $credit - $debit;
                    break;

                case 'Expense':
                    // Expenses normally have a debit balance.
                    $totalExpenses += $debit - $credit;
                    break;
            }
        }

        /*
     * Calculate current-period surplus or deficit.
     *
     * IMPORTANT:
     * These revenue and expense totals are cumulative from
     * the available posted journal entries through $asOfDate.
     * For a true current-period report, apply the fiscal-period
     * start date to the revenue and expense query.
     */
        $totalAssets = round($totalAssets, 2);
        $totalLiabilities = round($totalLiabilities, 2);
        $totalEquityAccounts = round($totalEquityAccounts, 2);
        $totalRevenue = round($totalRevenue, 2);
        $totalExpenses = round($totalExpenses, 2);

        $netSurplus = round(
            $totalRevenue - $totalExpenses,
            2
        );

        /*
     * Total equity includes the current surplus or deficit.
     */
        $totalEquity = round(
            $totalEquityAccounts + $netSurplus,
            2
        );

        /*
     * Validate the accounting equation:
     * Assets = Liabilities + Equity.
     */
        $balanceSheetDifference = round(
            $totalAssets - $totalLiabilities - $totalEquity,
            2
        );

        $balanceSheetBalanced =
            abs($balanceSheetDifference) < 0.01;

        $periodMeta = $period
            ?: ((!empty($fiscalYear) && $fiscalYear !== 'all')
                ? [
                    'id' => "fy_{$fiscalYear}",
                    'name' => "Fiscal Year {$fiscalYear}",
                    'fiscal_year' => (string)$fiscalYear,
                    'start_date' => $effectiveStart,
                    'end_date' => $effectiveEnd,
                ]
                : ((!empty($effectiveStart) || !empty($effectiveEnd))
                    ? [
                        'id' => 'custom',
                        'name' => ($effectiveStart ?: 'Beginning') . ' to ' . ($effectiveEnd ?: 'Present'),
                        'start_date' => $effectiveStart,
                        'end_date' => $effectiveEnd,
                    ]
                    : null));

        /*
     * Return Trial Balance and financial statement fields.
     */
        return [
            'period' => $periodMeta,
            'filters' => [
                'period_id' => $periodId,
                'fiscal_year' => $fiscalYear,
                'start_date' => $effectiveStart,
                'end_date' => $effectiveEnd,
                'as_of_date' => $asOfDate,
            ],
            'has_posted_entries' => count($journalBalances) > 0,

            // Trial Balance
            'balances' => $balances,
            'accounts' => $balances,
            'total_debit' => $totalDebit,
            'total_credit' => $totalCredit,
            'variance' => $variance,
            'difference' => $variance,
            'is_balanced' => $isBalanced,

            // Statement of Financial Condition
            'assets' => $assets,
            'liabilities' => $liabilities,
            'equity' => $equity,

            'total_assets' => $totalAssets,
            'total_liabilities' => $totalLiabilities,
            'total_equity' => $totalEquity,

            // Statement of Operations
            'total_revenue' => $totalRevenue,
            'total_expenses' => $totalExpenses,
            'net_surplus' => $netSurplus,

            // Balance sheet validation
            'balance_sheet_difference' => $balanceSheetDifference,
            'balance_sheet_balanced' => $balanceSheetBalanced,
        ];
    }

    /**
     * Format the trial balance data for reporting purposes
     */
    private function formatTrialBalanceResponse(array $data): array
    {
        $totalDebit = (float) ($data['total_debit'] ?? 0);
        $totalCredit = (float) ($data['total_credit'] ?? 0);

        $variance = array_key_exists('variance', $data)
            ? (float) $data['variance']
            : round($totalDebit - $totalCredit, 2);

        $difference = array_key_exists('difference', $data)
            ? (float) $data['difference']
            : round($totalDebit - $totalCredit, 2);

        return [
            'as_of_date' => $data['as_of_date'] ?? null,

            // Frontend expects balances
            'balances' => $data['accounts'] ?? [],

            // Keep accounts for backward compatibility
            'accounts' => $data['accounts'] ?? [],

            'total_debit' => round($totalDebit, 2),

            'total_credit' => round($totalCredit, 2),

            'variance' => round($variance, 2),

            'difference' => round($difference, 2),

            'is_balanced' => $data['is_balanced']
                ?? (abs($totalDebit - $totalCredit) < 0.01),
        ];
    }

    /**
     * Compute Financial Statements
     * Compatible with TypeScript getFinancialReport()
     */
    public function getFinancialStatements(
        ?string $asOfDate = null,
        ?string $branchId = null,
        ?string $startDate = null,
        ?string $endDate = null,
        ?string $periodId = null,
        ?string $fiscalYear = null
    ): array {
        $tb = $this->getTrialBalance($asOfDate, $branchId, $startDate, $endDate, $periodId, $fiscalYear);
        $accounts = $tb['accounts'] ?? [];

        $assetAccounts = [];
        $liabilityAccounts = [];
        $equityRawAccounts = [];
        $revenues = [];
        $expenses = [];

        foreach ($accounts as $acc) {
            $cat = (string)($acc['category'] ?? 'Asset');
            $bal = round((float)($acc['balance'] ?? $acc['net_balance'] ?? 0), 2);
            $acc['balance'] = $bal;
            $acc['net_balance'] = $bal;

            switch ($cat) {
                case 'Asset':
                    $assetAccounts[] = $acc;
                    break;
                case 'Liability':
                    $liabilityAccounts[] = $acc;
                    break;
                case 'Equity':
                    $equityRawAccounts[] = $acc;
                    break;
                case 'Revenue':
                    $revenues[] = $acc;
                    break;
                case 'Expense':
                    $expenses[] = $acc;
                    break;
            }
        }

        // Assets sub-grouping (non-overlapping catch-all so all Asset rows appear)
        $currentAssets = [];
        $currentIds = [];
        foreach ($assetAccounts as $a) {
            $rg = strtolower((string)($a['report_group'] ?? ''));
            $code = (string)($a['code'] ?? '');
            if ($rg === 'current assets' || str_starts_with($code, '11')) {
                $currentAssets[] = $a;
                $currentIds[$a['id']] = true;
            }
        }

        $loansAndReceivables = [];
        $loanIds = [];
        foreach ($assetAccounts as $a) {
            if (isset($currentIds[$a['id']])) continue;
            $rg = strtolower((string)($a['report_group'] ?? ''));
            $code = (string)($a['code'] ?? '');
            if (
                in_array($rg, ['loans and receivables', 'receivables', 'contra-asset'], true)
                || str_starts_with($code, '12')
                || str_starts_with($code, '13')
            ) {
                $loansAndReceivables[] = $a;
                $loanIds[$a['id']] = true;
            }
        }

        $ppeAndNonCurrent = [];
        foreach ($assetAccounts as $a) {
            if (!isset($currentIds[$a['id']]) && !isset($loanIds[$a['id']])) {
                $ppeAndNonCurrent[] = $a;
            }
        }

        $sumBal = static fn(array $rows): float => round(array_reduce($rows, fn(float $s, array $r) => $s + (float)($r['balance'] ?? 0), 0.0), 2);

        $totalCurrentAssets = $sumBal($currentAssets);
        $totalLoansReceivables = $sumBal($loansAndReceivables);
        $totalPPE = $sumBal($ppeAndNonCurrent);
        $totalAssets = round($totalCurrentAssets + $totalLoansReceivables + $totalPPE, 2);

        // Liabilities sub-grouping
        $depositLiabilities = [];
        $depIds = [];
        foreach ($liabilityAccounts as $a) {
            $rg = strtolower((string)($a['report_group'] ?? ''));
            $code = (string)($a['code'] ?? '');
            if ($rg === 'deposit liabilities' || str_starts_with($code, '21')) {
                $depositLiabilities[] = $a;
                $depIds[$a['id']] = true;
            }
        }
        $currentLiabilities = [];
        foreach ($liabilityAccounts as $a) {
            if (!isset($depIds[$a['id']])) {
                $currentLiabilities[] = $a;
            }
        }

        $totalDepositLiabilities = $sumBal($depositLiabilities);
        $totalCurrentLiabilities = $sumBal($currentLiabilities);
        $totalLiabilities = round($totalDepositLiabilities + $totalCurrentLiabilities, 2);

        // Revenues & Expenses
        $totalRevenues = $sumBal($revenues);
        $totalExpenses = $sumBal($expenses);
        $netSurplus = round($totalRevenues - $totalExpenses, 2);

        // Equity (Share Capital, Reserves, and Combined Undivided Net Surplus)
        $prior3900Bal = 0.0;
        $equityWithout3900 = [];
        foreach ($equityRawAccounts as $a) {
            if ((string)($a['code'] ?? '') === '3900') {
                $prior3900Bal += (float)$a['balance'];
            } else {
                $equityWithout3900[] = $a;
            }
        }

        $shareCapital = [];
        $scIds = [];
        foreach ($equityWithout3900 as $a) {
            $rg = strtolower((string)($a['report_group'] ?? ''));
            $code = (string)($a['code'] ?? '');
            if ($rg === 'share capital' || str_starts_with($code, '31')) {
                $shareCapital[] = $a;
                $scIds[$a['id']] = true;
            }
        }

        $statutoryReserves = [];
        foreach ($equityWithout3900 as $a) {
            if (!isset($scIds[$a['id']])) {
                $statutoryReserves[] = $a;
            }
        }

        $totalShareCapital = $sumBal($shareCapital);
        $totalReserves = $sumBal($statutoryReserves);
        $combinedNetSurplus = round($netSurplus + $prior3900Bal, 2);

        $undividedSurplusAccount = [
            'id' => 'acc_3900',
            'code' => '3900',
            'account_code' => '3900',
            'name' => 'Current Period Undivided Net Surplus / (Deficit)',
            'category' => 'Equity',
            'type' => 'Equity',
            'report_group' => 'Equity Surplus',
            'normal_balance' => 'Credit',
            'balance' => $combinedNetSurplus,
            'net_balance' => $combinedNetSurplus,
            'debit' => $combinedNetSurplus < 0 ? abs($combinedNetSurplus) : 0.0,
            'credit' => $combinedNetSurplus >= 0 ? $combinedNetSurplus : 0.0,
        ];

        $equityWithSurplus = array_merge($shareCapital, $statutoryReserves, [$undividedSurplusAccount]);
        $totalEquity = round($totalShareCapital + $totalReserves + $combinedNetSurplus, 2);
        $totalLiabilitiesAndEquity = round($totalLiabilities + $totalEquity, 2);
        $isBalanced = abs($totalAssets - $totalLiabilitiesAndEquity) < 0.01;

        return [
            'as_of_date' => $asOfDate ?? ($tb['filters']['end_date'] ?? date('Y-m-d')),
            'period' => $tb['period'] ?? null,
            'filters' => $tb['filters'] ?? null,
            'has_posted_entries' => $tb['has_posted_entries'] ?? (count($accounts) > 0),

            // Matches TypeScript: res.data.statement_of_financial_position
            'statement_of_financial_position' => [
                'categories' => [
                    ['category' => 'Current Assets', 'accounts' => $currentAssets, 'total' => $totalCurrentAssets],
                    ['category' => 'Loans and Receivables', 'accounts' => $loansAndReceivables, 'total' => $totalLoansReceivables],
                    ['category' => 'Property, Plant & Equipment', 'accounts' => $ppeAndNonCurrent, 'total' => $totalPPE],
                    ['category' => 'Deposit Liabilities', 'accounts' => $depositLiabilities, 'total' => $totalDepositLiabilities],
                    ['category' => 'Current Liabilities', 'accounts' => $currentLiabilities, 'total' => $totalCurrentLiabilities],
                    ['category' => 'Share Capital', 'accounts' => $shareCapital, 'total' => $totalShareCapital],
                    ['category' => 'Statutory Reserves', 'accounts' => $statutoryReserves, 'total' => $totalReserves],
                    ['category' => 'Undivided Net Surplus', 'accounts' => [$undividedSurplusAccount], 'total' => $combinedNetSurplus],
                ],
                'assets' => array_merge($currentAssets, $loansAndReceivables, $ppeAndNonCurrent),
                'liabilities' => array_merge($depositLiabilities, $currentLiabilities),
                'equity' => $equityWithSurplus,
                'total_current_assets' => $totalCurrentAssets,
                'total_loans_receivables' => $totalLoansReceivables,
                'total_ppe' => $totalPPE,
                'total_assets' => $totalAssets,
                'total_deposit_liabilities' => $totalDepositLiabilities,
                'total_current_liabilities' => $totalCurrentLiabilities,
                'total_liabilities' => $totalLiabilities,
                'total_share_capital' => $totalShareCapital,
                'total_reserves' => $totalReserves,
                'net_surplus' => $combinedNetSurplus,
                'total_equity' => $totalEquity,
                'total_liabilities_and_equity' => $totalLiabilitiesAndEquity,
                'is_balanced' => $isBalanced,
                'balanced' => $isBalanced,
            ],

            // Matches TypeScript: res.data.statement_of_operations
            'statement_of_operations' => [
                'categories' => [
                    ['category' => 'Operating Revenue', 'accounts' => $revenues, 'total' => $totalRevenues],
                    ['category' => 'Operating Expenses', 'accounts' => $expenses, 'total' => $totalExpenses],
                ],
                'revenue' => $revenues,
                'expenses' => $expenses,
                'total_income' => $totalRevenues,
                'total_revenue' => $totalRevenues,
                'total_expenses' => $totalExpenses,
                'total_expense' => $totalExpenses,
                'net_surplus' => $netSurplus,
            ]
        ];
    }




    /**
     * Dashboard operational & portfolio statistics
     * Matches the TypeScript /dashboard/stats response.
     */
    public function getDashboardStats(): array
    {
        // Get branch filter from query string
        $branchId = BranchScope::currentBranchId();

        // Build the branch filter
        $branchFilter = '';
        $params = [];

        if ($branchId !== null) {
            $branchFilter = ' AND branch_id = :branch_id';
            $params[':branch_id'] = $branchId;
        }

        // Helper function for executing aggregate queries
        $query = function (string $sql) use ($branchFilter, $params) {
            $stmt = $this->db->prepare($sql);
            $stmt->execute($params);
            return $stmt->fetchColumn();
        };

        // Members
        $totalMembers = (int)$query(
            "SELECT COUNT(*) FROM members
         WHERE 1=1 $branchFilter"
        );

        // Loans
        $loansActive = (int)$query(
            "SELECT COUNT(*) FROM loans
         WHERE status = 'Active' $branchFilter"
        );

        $loanPortfolio = (float)$query(
            "SELECT COALESCE(SUM(current_balance), 0)
         FROM loans
         WHERE status = 'Active' $branchFilter"
        );

        // Savings
        $savingsTotal = (float)$query(
            "SELECT COALESCE(SUM(balance), 0)
         FROM savings_accounts
         WHERE 1=1 $branchFilter"
        );

        // Share Capital
        // Filter by branch through the member's branch_id,
        // matching the TypeScript implementation.
        if ($branchId !== null) {
            $shareCapitalParams = [':branch_id' => $branchId];

            $stmt = $this->db->prepare(
                "SELECT COALESCE(SUM(sc.paid_up_amount), 0)
             FROM share_capital_accounts sc
             INNER JOIN members m ON m.id = sc.member_id
             WHERE m.branch_id = :branch_id"
            );

            $stmt->execute($shareCapitalParams);
            $shareCapitalTotal = (float)$stmt->fetchColumn();
        } else {
            $shareCapitalTotal = (float)$query(
                "SELECT COALESCE(SUM(paid_up_amount), 0)
             FROM share_capital_accounts
             WHERE 1=1"
            );
        }

        // Cash and Bank Accounts
        $cashVaultTotal = (float)$query(
            "SELECT COALESCE(SUM(current_balance), 0)
         FROM cash_accounts
         WHERE 1=1 $branchFilter"
        );

        // Total interest collected from all loans
        // (Not limited to active loans, matching TypeScript.)
        $interestIncomeEarned = (float)$query(
            "SELECT COALESCE(SUM(total_interest_paid), 0)
         FROM loans
         WHERE 1=1 $branchFilter"
        );

        // Total journal vouchers
        $totalJournalVouchers = (int)$query(
            "SELECT COUNT(*) FROM journal_entries
         WHERE 1=1 $branchFilter"
        );

        return [
            'total_members'           => $totalMembers,
            'active_loans_count'      => $loansActive,
            'outstanding_portfolio'   => round($loanPortfolio, 2),
            'total_savings_deposits'  => round($savingsTotal, 2),
            'total_share_capital'     => round($shareCapitalTotal, 2),
            'total_cash_and_bank'     => round($cashVaultTotal, 2),
            'total_interest_collected' => round($interestIncomeEarned, 2),
            'total_journal_vouchers'  => $totalJournalVouchers,
        ];
    }

    /**
     * Get accounting periods list
     */
    public function getAccountingPeriods(?string $fiscalYear = null): array
    {
        $sql = "SELECT * FROM accounting_periods WHERE 1=1";
        $params = [];
        if (!empty($fiscalYear)) {
            $sql .= " AND fiscal_year = :fiscal_year";
            $params['fiscal_year'] = $fiscalYear;
        }
        $sql .= " ORDER BY fiscal_year DESC, period_number DESC, start_date DESC";
        $stmt = $this->db->prepare($sql);
        $stmt->execute($params);
        return $stmt->fetchAll(PDO::FETCH_ASSOC);
    }

    // generate report base on the period id
    public function getJournalEntries(?string $periodId = null, ?string $branchId = null): array 
    {
        $sql = "
            SELECT
                je.id,
                je.voucher_number,
                je.branch_id,
                je.posting_date,
                je.reference_type,
                je.description,
                je.total_debit,
                je.total_credit,
                je.period_id,
                je.status,
                je.created_by,
                je.posted_at,
                ap.name AS period_name,
                ap.fiscal_year,
                ap.period_number,
                ap.start_date AS period_start_date,
                ap.end_date AS period_end_date
            FROM journal_entries je
            INNER JOIN accounting_periods ap
                ON ap.id = je.period_id
            WHERE 1 = 1
        ";

        $params = [];

        if (!empty($periodId)) {
            $sql .= " AND je.period_id = :period_id";
            $params['period_id'] = $periodId;
        }

        if (!empty($branchId)) {
            $sql .= " AND je.branch_id = :branch_id";
            $params['branch_id'] = $branchId;
        }

        $sql .= "
            ORDER BY
                ap.fiscal_year DESC,
                ap.period_number DESC,
                je.posting_date DESC,
                je.posted_at DESC
        ";

        $stmt = $this->db->prepare($sql);
        $stmt->execute($params);

        return $stmt->fetchAll(PDO::FETCH_ASSOC);
    }

    /**
     * Get comprehensive Journal Entries & GL Lines report filtered by period, branch, member, and GL accounts
     */
    public function getJournalEntriesReport(
        ?string $periodId = null,
        ?string $branchId = null,
        ?string $memberId = null,
        ?string $startDate = null,
        ?string $endDate = null,
        ?array $glAccounts = null
    ): array {
        $period = null;
        if (!empty($periodId) && $periodId !== 'all') {
            $periodStmt = $this->db->prepare("SELECT * FROM accounting_periods WHERE id = :id LIMIT 1");
            $periodStmt->execute(['id' => $periodId]);
            $period = $periodStmt->fetch(PDO::FETCH_ASSOC) ?: null;
        }

        $effectiveStart = $startDate ?: ($period['start_date'] ?? null);
        $effectiveEnd = $endDate ?: ($period['end_date'] ?? null);

        $sql = "
            SELECT
                jl.id,
                jl.journal_entry_id,
                je.voucher_number,
                COALESCE(je.reference_type, 'JV') AS voucher_type,
                je.posting_date,
                je.description,
                je.reference_type,
                je.reference_id,
                je.status,
                je.created_by,
                jl.account_id,
                coa.account_code,
                coa.name AS account_name,
                coa.category AS account_category,
                coa.normal_balance,
                jl.debit,
                jl.credit,
                jl.subsidiary_type,
                jl.subsidiary_id,
                m.member_no AS member_number,
                CONCAT(m.first_name, ' ', m.last_name) AS member_name,
                je.branch_id,
                COALESCE(b.name, 'Main Branch') AS branch_name
            FROM journal_lines jl
            INNER JOIN journal_entries je ON je.id = jl.journal_entry_id
            INNER JOIN chart_of_accounts coa ON coa.id = jl.account_id
            LEFT JOIN members m ON m.id = jl.subsidiary_id
            LEFT JOIN branches b ON b.id = je.branch_id
            WHERE 1 = 1
        ";

        $params = [];

        if (!empty($branchId) && $branchId !== 'all') {
            $sql .= " AND je.branch_id = :branch_id";
            $params['branch_id'] = $branchId;
        }

        if (!empty($periodId) && !empty($period)) {
            $sql .= " AND je.period_id = :period_id";
            $params['period_id'] = $periodId;
        } elseif (!empty($effectiveStart) && !empty($effectiveEnd)) {
            $sql .= " AND je.posting_date >= :start_date AND je.posting_date <= :end_date";
            $params['start_date'] = $effectiveStart;
            $params['end_date'] = $effectiveEnd;
        }

        if (!empty($memberId) && $memberId !== 'all') {
            $sql .= " AND jl.subsidiary_id = :member_id";
            $params['member_id'] = $memberId;
        }

        if (!empty($glAccounts) && count($glAccounts) > 0) {
            $glClauses = [];
            foreach ($glAccounts as $idx => $code) {
                $pName = "gl_" . $idx;
                $glClauses[] = "(coa.account_code = :{$pName} OR jl.account_id = :{$pName})";
                $params[$pName] = trim((string)$code);
            }
            $sql .= " AND (" . implode(" OR ", $glClauses) . ")";
        }

        $sql .= " ORDER BY je.posting_date ASC, je.id ASC, jl.id ASC";

        $stmt = $this->db->prepare($sql);
        $stmt->execute($params);
        $rawLines = $stmt->fetchAll(PDO::FETCH_ASSOC);

        $runningBalance = 0.0;
        $totalDebit = 0.0;
        $totalCredit = 0.0;
        $lines = [];

        foreach ($rawLines as $line) {
            $debit = (float)($line['debit'] ?? 0);
            $credit = (float)($line['credit'] ?? 0);
            $runningBalance += ($debit - $credit);
            $totalDebit += $debit;
            $totalCredit += $credit;

            $lines[] = [
                'id' => $line['id'],
                'journal_entry_id' => $line['journal_entry_id'],
                'voucher_number' => $line['voucher_number'] ?: $line['journal_entry_id'],
                'voucher_type' => $line['voucher_type'] ?: 'JV',
                'posting_date' => $line['posting_date'] ?? '',
                'description' => $line['description'] ?? '',
                'reference_type' => $line['reference_type'] ?? '',
                'reference_id' => $line['reference_id'] ?? '',
                'status' => $line['status'] ?? 'Posted',
                'created_by' => $line['created_by'] ?? '',
                'account_id' => $line['account_id'],
                'account_code' => $line['account_code'] ?: $line['account_id'],
                'account_name' => $line['account_name'] ?: 'General Ledger Account',
                'account_category' => $line['account_category'] ?: 'Other',
                'normal_balance' => $line['normal_balance'] ?: 'Debit',
                'debit' => round($debit, 2),
                'credit' => round($credit, 2),
                'net_change' => round($debit - $credit, 2),
                'running_balance' => round($runningBalance, 2),
                'subsidiary_type' => $line['subsidiary_type'],
                'subsidiary_id' => $line['subsidiary_id'],
                'member_name' => $line['member_name'] ? trim($line['member_name']) : null,
                'member_number' => $line['member_number'] ?: null,
                'branch_id' => $line['branch_id'] ?: 'branch_tar',
                'branch_name' => $line['branch_name'] ?: 'Main Branch'
            ];
        }

        return [
            'period' => $period ?: ($effectiveStart ? [
                'name' => "{$effectiveStart} to {$effectiveEnd}",
                'start_date' => $effectiveStart,
                'end_date' => $effectiveEnd
            ] : null),
            'count' => count($lines),
            'total_debit' => round($totalDebit, 2),
            'total_credit' => round($totalCredit, 2),
            'net_balance' => round($totalDebit - $totalCredit, 2),
            'lines' => $lines
        ];
    }

    /**
     * Get member transactions report (Savings, Share Capital CBU, Loan payments)
     * filtered by period, branch, member, and GL accounts
     */
    public function getMemberTransactionsReport(
        ?string $periodId = null,
        ?string $branchId = null,
        ?string $memberId = null,
        ?string $startDate = null,
        ?string $endDate = null,
        ?array $glAccounts = null
    ): array {
        $period = null;
        if (!empty($periodId) && $periodId !== 'all') {
            $periodStmt = $this->db->prepare("SELECT * FROM accounting_periods WHERE id = :id LIMIT 1");
            $periodStmt->execute(['id' => $periodId]);
            $period = $periodStmt->fetch(PDO::FETCH_ASSOC) ?: null;
        }

        $effectiveStart = $startDate ?: ($period['start_date'] ?? null);
        $effectiveEnd = $endDate ?: ($period['end_date'] ?? null);

        $coaStmt = $this->db->query("SELECT id, account_code, name FROM chart_of_accounts");
        $coaRows = $coaStmt ? $coaStmt->fetchAll(PDO::FETCH_ASSOC) : [];
        $coaMap = [];
        foreach ($coaRows as $c) {
            $code = $c['account_code'] ?: $c['id'];
            $coaMap[$code] = $c['name'];
            $coaMap[$c['id']] = $c['name'];
        }

        $savingsGlCode = '2110';
        $savingsGlName = $coaMap['2110'] ?? 'Savings Deposits Payable';

        $cbuGlCode = '3110';
        $cbuGlName = $coaMap['3110'] ?? 'Paid-Up Share Capital';

        $loanGlCode = '1210';
        $loanGlName = $coaMap['1210'] ?? 'Loans Receivable';

        $results = [];

        // 1. Savings Transactions
        $sqlSavings = "
            SELECT
                st.id,
                st.transaction_no,
                st.savings_account_id,
                st.member_id,
                st.type,
                st.amount,
                st.balance_after,
                st.transaction_date,
                st.notes,
                m.member_no,
                m.first_name,
                m.last_name,
                m.branch_id,
                COALESCE(b.name, 'Main Branch') AS branch_name
            FROM savings_transactions st
            INNER JOIN members m ON m.id = st.member_id
            LEFT JOIN branches b ON b.id = m.branch_id
            WHERE 1 = 1
        ";
        $savParams = [];
        if (!empty($branchId) && $branchId !== 'all') {
            $sqlSavings .= " AND m.branch_id = :branch_id";
            $savParams['branch_id'] = $branchId;
        }
        if (!empty($memberId) && $memberId !== 'all') {
            $sqlSavings .= " AND st.member_id = :member_id";
            $savParams['member_id'] = $memberId;
        }
        if (!empty($effectiveStart) && !empty($effectiveEnd)) {
            $sqlSavings .= " AND st.transaction_date >= :start_date AND st.transaction_date <= :end_date";
            $savParams['start_date'] = $effectiveStart;
            $savParams['end_date'] = $effectiveEnd;
        }

        $stmtSavings = $this->db->prepare($sqlSavings);
        $stmtSavings->execute($savParams);
        $savRows = $stmtSavings->fetchAll(PDO::FETCH_ASSOC);

        foreach ($savRows as $st) {
            $isDeposit = str_contains(strtolower((string)$st['type']), 'deposit');
            $amt = (float)($st['amount'] ?? 0);
            $results[] = [
                'id' => $st['id'],
                'date' => substr((string)$st['transaction_date'], 0, 10),
                'member_id' => $st['member_id'],
                'member_no' => $st['member_no'] ?: 'MEM-N/A',
                'member_name' => trim(($st['first_name'] ?? '') . ' ' . ($st['last_name'] ?? '')) ?: 'Unknown Member',
                'product_type' => 'Savings Deposit',
                'account_number' => $st['savings_account_id'],
                'reference_no' => $st['transaction_no'] ?: $st['id'],
                'description' => $st['notes'] ?: "Savings {$st['type']}",
                'transaction_type' => $st['type'],
                'debit' => !$isDeposit ? round($amt, 2) : 0.0,
                'credit' => $isDeposit ? round($amt, 2) : 0.0,
                'balance_after' => round((float)($st['balance_after'] ?? 0), 2),
                'gl_code' => $savingsGlCode,
                'gl_name' => $savingsGlName,
                'branch_id' => $st['branch_id'] ?: 'branch_tar',
                'branch_name' => $st['branch_name'] ?: 'Main Branch'
            ];
        }

        // 2. Share Capital (CBU) Transactions
        $sqlCbu = "
            SELECT
                sct.id,
                sct.receipt_no,
                sct.share_account_id,
                sct.member_id,
                sct.type,
                sct.shares,
                sct.amount,
                sct.transaction_date,
                m.member_no,
                m.first_name,
                m.last_name,
                m.branch_id,
                COALESCE(b.name, 'Main Branch') AS branch_name
            FROM share_capital_transactions sct
            INNER JOIN members m ON m.id = sct.member_id
            LEFT JOIN branches b ON b.id = m.branch_id
            WHERE 1 = 1
        ";
        $cbuParams = [];
        if (!empty($branchId) && $branchId !== 'all') {
            $sqlCbu .= " AND m.branch_id = :branch_id";
            $cbuParams['branch_id'] = $branchId;
        }
        if (!empty($memberId) && $memberId !== 'all') {
            $sqlCbu .= " AND sct.member_id = :member_id";
            $cbuParams['member_id'] = $memberId;
        }
        if (!empty($effectiveStart) && !empty($effectiveEnd)) {
            $sqlCbu .= " AND sct.transaction_date >= :start_date AND sct.transaction_date <= :end_date";
            $cbuParams['start_date'] = $effectiveStart;
            $cbuParams['end_date'] = $effectiveEnd;
        }

        $stmtCbu = $this->db->prepare($sqlCbu);
        $stmtCbu->execute($cbuParams);
        $cbuRows = $stmtCbu->fetchAll(PDO::FETCH_ASSOC);

        foreach ($cbuRows as $ct) {
            $amt = (float)($ct['amount'] ?? 0);
            $results[] = [
                'id' => $ct['id'],
                'date' => substr((string)$ct['transaction_date'], 0, 10),
                'member_id' => $ct['member_id'],
                'member_no' => $ct['member_no'] ?: 'MEM-N/A',
                'member_name' => trim(($ct['first_name'] ?? '') . ' ' . ($ct['last_name'] ?? '')) ?: 'Unknown Member',
                'product_type' => 'Share Capital (CBU)',
                'account_number' => $ct['share_account_id'],
                'reference_no' => $ct['receipt_no'] ?: $ct['id'],
                'description' => "CBU {$ct['type']} (" . ($ct['shares'] ?? 0) . " shares)",
                'transaction_type' => $ct['type'],
                'debit' => 0.0,
                'credit' => round($amt, 2),
                'balance_after' => 0.0,
                'gl_code' => $cbuGlCode,
                'gl_name' => $cbuGlName,
                'branch_id' => $ct['branch_id'] ?: 'branch_tar',
                'branch_name' => $ct['branch_name'] ?: 'Main Branch'
            ];
        }

        // 3. Loan Payments (GL 1210)
        $sqlLp = "
            SELECT
                lp.id,
                lp.receipt_no,
                lp.loan_id,
                lp.member_id,
                lp.payment_date,
                lp.total_amount,
                m.member_no,
                m.first_name,
                m.last_name,
                m.branch_id,
                COALESCE(b.name, 'Main Branch') AS branch_name,
                l.loan_account_no
            FROM loan_payments lp
            INNER JOIN members m ON m.id = lp.member_id
            LEFT JOIN loans l ON l.id = lp.loan_id
            LEFT JOIN branches b ON b.id = m.branch_id
            WHERE 1 = 1
        ";
        $lpParams = [];
        if (!empty($branchId) && $branchId !== 'all') {
            $sqlLp .= " AND m.branch_id = :branch_id";
            $lpParams['branch_id'] = $branchId;
        }
        if (!empty($memberId) && $memberId !== 'all') {
            $sqlLp .= " AND lp.member_id = :member_id";
            $lpParams['member_id'] = $memberId;
        }
        if (!empty($effectiveStart) && !empty($effectiveEnd)) {
            $sqlLp .= " AND lp.payment_date >= :start_date AND lp.payment_date <= :end_date";
            $lpParams['start_date'] = $effectiveStart;
            $lpParams['end_date'] = $effectiveEnd;
        }

        $stmtLp = $this->db->prepare($sqlLp);
        $stmtLp->execute($lpParams);
        $lpRows = $stmtLp->fetchAll(PDO::FETCH_ASSOC);

        foreach ($lpRows as $lp) {
            $amt = (float)($lp['total_amount'] ?? 0);
            $results[] = [
                'id' => $lp['id'],
                'date' => substr((string)$lp['payment_date'], 0, 10),
                'member_id' => $lp['member_id'],
                'member_no' => $lp['member_no'] ?: 'MEM-N/A',
                'member_name' => trim(($lp['first_name'] ?? '') . ' ' . ($lp['last_name'] ?? '')) ?: 'Unknown Member',
                'product_type' => 'Loan Amortization',
                'account_number' => $lp['loan_id'],
                'reference_no' => $lp['receipt_no'] ?: $lp['id'],
                'description' => "Amortization payment for Loan " . ($lp['loan_account_no'] ?: $lp['loan_id']),
                'transaction_type' => 'Loan Payment',
                'debit' => 0.0,
                'credit' => round($amt, 2),
                'balance_after' => 0.0,
                'gl_code' => $loanGlCode,
                'gl_name' => $loanGlName,
                'branch_id' => $lp['branch_id'] ?: 'branch_tar',
                'branch_name' => $lp['branch_name'] ?: 'Main Branch'
            ];
        }

        // Filter by gl_accounts if specified
        $finalResults = $results;
        if (!empty($glAccounts) && count($glAccounts) > 0) {
            $glLookup = array_flip(array_map('strval', $glAccounts));
            $finalResults = array_values(array_filter($results, function ($r) use ($glLookup) {
                $code = (string)($r['gl_code'] ?? '');
                return isset($glLookup[$code]) || isset($glLookup["acc_{$code}"]);
            }));
        }

        // Sort by date ascending
        usort($finalResults, function ($a, $b) {
            return strcmp((string)$a['date'], (string)$b['date']);
        });

        $totalDebit = 0.0;
        $totalCredit = 0.0;
        foreach ($finalResults as $r) {
            $totalDebit += (float)$r['debit'];
            $totalCredit += (float)$r['credit'];
        }

        return [
            'period' => $period ?: ($effectiveStart ? [
                'name' => "{$effectiveStart} to {$effectiveEnd}",
                'start_date' => $effectiveStart,
                'end_date' => $effectiveEnd
            ] : null),
            'count' => count($finalResults),
            'total_debit' => round($totalDebit, 2),
            'total_credit' => round($totalCredit, 2),
            'transactions' => $finalResults
        ];
    }

    /**
     * Cooperative Subsidiary Ledger (SL)
     * Tracks detailed movements for Loans, Savings, and Share Capital (CBU).
     *
     * @param array $filters
     * @return array
     */
    public function getSubsidiaryLedger(array $filters = []): array
    {
        $periodId = $filters['period_id'] ?? null;
        $branchId = $filters['branch_id'] ?? null;
        $memberId = $filters['member_id'] ?? null;
        $ledgerType = strtolower($filters['ledger_type'] ?? 'all');
        $startDate = $filters['start_date'] ?? null;
        $endDate = $filters['end_date'] ?? null;
        $status = $filters['status'] ?? null;
        $loanId = $filters['loan_id'] ?? null;
        $glAccountCodeFilter = trim((string)($filters['gl_account_code'] ?? ''));
        $glAccountIdFilter = trim((string)($filters['gl_account_id'] ?? ''));

        $period = null;
        if (!empty($periodId) && $periodId !== 'all') {
            $stmt = $this->db->prepare("SELECT * FROM accounting_periods WHERE id = :id LIMIT 1");
            $stmt->execute(['id' => $periodId]);
            $period = $stmt->fetch(PDO::FETCH_ASSOC) ?: null;
        }

        $effectiveStart = $startDate ?: ($period['start_date'] ?? null);
        $effectiveEnd = $endDate ?: ($period['end_date'] ?? null);

        $accounts = [];
        $allEntries = [];
        $coveredRefs = [];

        $coaLookup = [];
        try {
            foreach ($this->db->query("SELECT id, account_code, name, normal_balance FROM chart_of_accounts")->fetchAll(PDO::FETCH_ASSOC) as $a) {
                $coaLookup[(string)$a['id']] = $a;
                if (!empty($a['account_code'])) {
                    $coaLookup[(string)$a['account_code']] = $a;
                }
            }
        } catch (\Throwable) {
            $coaLookup = [];
        }

        $resolveCoaMeta = static function (string $fallbackCode, string $fallbackName) use ($coaLookup): array {
            $found = $coaLookup[$fallbackCode] ?? $coaLookup["acc_{$fallbackCode}"] ?? null;
            return [
                'gl_account_id' => (string)($found['id'] ?? "acc_{$fallbackCode}"),
                'account_code' => (string)($found['account_code'] ?? $fallbackCode),
                'gl_account_name' => (string)($found['name'] ?? $fallbackName),
            ];
        };

        $kpis = [
            'total_loans_disbursed' => 0.0,
            'total_principal_collected' => 0.0,
            'total_interest_collected' => 0.0,
            'total_penalty_collected' => 0.0,
            'total_outstanding_loans' => 0.0,
            'total_savings_balance' => 0.0,
            'total_savings_deposits' => 0.0,
            'total_savings_withdrawals' => 0.0,
            'total_share_capital_balance' => 0.0,
            'total_shares_count' => 0,
            'total_subsidiary_postings' => 0,
            'accounts_count' => 0,
            'entries_count' => 0,
        ];

        // ---------------------------------------------------------
        // Inspect schema columns once to stay compatible across migrations
        // ---------------------------------------------------------
        $lpCols = [];
        try {
            $lpCols = $this->db->query("SHOW COLUMNS FROM loan_payments")->fetchAll(PDO::FETCH_COLUMN);
        } catch (\Throwable) {
            $lpCols = [];
        }
        $lpHasStatus = in_array('status', $lpCols, true);
        $lpHasPrinPaid = in_array('principal_paid', $lpCols, true);
        $lpHasIntPaid = in_array('interest_paid', $lpCols, true);

        $sctCols = [];
        try {
            $sctCols = $this->db->query("SHOW COLUMNS FROM share_capital_transactions")->fetchAll(PDO::FETCH_COLUMN);
        } catch (\Throwable) {
            $sctCols = [];
        }
        $sctHasShareAcc = in_array('share_account_id', $sctCols, true);
        $sctHasShareCapAcc = in_array('share_capital_account_id', $sctCols, true);

        // ---------------------------------------------------------
        // 1. LOAN SUBSIDIARY LEDGER
        // ---------------------------------------------------------
        if (in_array($ledgerType, ['all', 'loans', 'loan'], true)) {
            $loanGl = $resolveCoaMeta('1210', 'Loans Receivable');
            $sqlLoans = "
                SELECT 
                    l.*,
                    m.member_no,
                    m.first_name,
                    m.last_name,
                    m.address,
                    lp.name AS product_name,
                    lp.code AS product_code,
                    COALESCE(b.name, 'Main Branch') AS branch_name
                FROM loans l
                INNER JOIN members m ON m.id = l.member_id
                LEFT JOIN loan_products lp ON lp.id = l.loan_product_id
                LEFT JOIN branches b ON b.id = l.branch_id
                WHERE 1 = 1
            ";
            $params = [];
            if (!empty($branchId) && $branchId !== 'all') {
                $sqlLoans .= " AND l.branch_id = :branch_id";
                $params['branch_id'] = $branchId;
            }
            if (!empty($memberId) && $memberId !== 'all') {
                $sqlLoans .= " AND l.member_id = :member_id";
                $params['member_id'] = $memberId;
            }
            if (!empty($status) && $status !== 'all') {
                $sqlLoans .= " AND l.status = :status";
                $params['status'] = $status;
            }
            if (!empty($loanId) && $loanId !== 'all') {
                $sqlLoans .= " AND l.id = :loan_id";
                $params['loan_id'] = $loanId;
            }
            $sqlLoans .= " ORDER BY l.disbursement_date ASC, l.created_at ASC";

            $stmtLoans = $this->db->prepare($sqlLoans);
            $stmtLoans->execute($params);
            $loanList = $stmtLoans->fetchAll(PDO::FETCH_ASSOC);

            foreach ($loanList as $ln) {
                $principal = (float)($ln['principal_amount'] ?? 0);
                $disbDate = substr((string)($ln['disbursement_date'] ?? $ln['created_at'] ?? ''), 0, 10);
                $memberName = trim(($ln['first_name'] ?? '') . ' ' . ($ln['last_name'] ?? '')) ?: 'Unknown Member';
                $loanAcctNo = (string)($ln['loan_account_no'] ?: $ln['id']);
                $coveredRefs[$loanAcctNo] = true;
                $coveredRefs["DISB-{$loanAcctNo}"] = true;

                // Fetch non-reversed/non-voided payments and allocations for this loan
                $prinSelect = $lpHasPrinPaid
                    ? "COALESCE(lpa.principal_amount, lp.principal_paid, 0) AS principal_amount"
                    : "COALESCE(lpa.principal_amount, 0) AS principal_amount";
                $intSelect = $lpHasIntPaid
                    ? "COALESCE(lpa.interest_amount, lp.interest_paid, 0) AS interest_amount"
                    : "COALESCE(lpa.interest_amount, 0) AS interest_amount";
                $statusFilterSql = $lpHasStatus
                    ? " AND LOWER(COALESCE(lp.status, 'Posted')) NOT IN ('reversed', 'voided')"
                    : "";

                $sqlP = "
                    SELECT 
                        lp.id,
                        lp.receipt_no,
                        lp.payment_date,
                        lp.total_amount,
                        lp.received_by,
                        {$prinSelect},
                        {$intSelect},
                        COALESCE(lpa.penalty_amount, 0) AS penalty_amount,
                        COALESCE(lpa.fee_amount, 0) AS fee_amount
                    FROM loan_payments lp
                    LEFT JOIN loan_payment_allocations lpa ON lpa.payment_id = lp.id
                    WHERE lp.loan_id = :loan_id
                      {$statusFilterSql}
                    ORDER BY lp.payment_date ASC, lp.created_at ASC
                ";
                $stmtP = $this->db->prepare($sqlP);
                $stmtP->execute(['loan_id' => $ln['id']]);
                $payments = $stmtP->fetchAll(PDO::FETCH_ASSOC);

                $entries = [];
                $runningBal = $principal;

                // Disbursement entry
                $disbInRange = true;
                if ($effectiveStart && $disbDate < $effectiveStart) {
                    $disbInRange = false;
                }
                if ($effectiveEnd && $disbDate > $effectiveEnd) {
                    $disbInRange = false;
                }

                $disbEntry = [
                    'id' => "disb_{$ln['id']}",
                    'account_id' => $ln['id'],
                    'account_number' => $loanAcctNo,
                    'ledger_type' => 'loan',
                    'subsidiary_type' => 'Loan',
                    'subsidiary_id' => $ln['id'],
                    'account_code' => $loanGl['account_code'],
                    'gl_account_id' => $loanGl['gl_account_id'],
                    'gl_account_name' => $loanGl['gl_account_name'],
                    'member_id' => $ln['member_id'],
                    'member_name' => $memberName,
                    'member_no' => $ln['member_no'] ?: 'MEM-N/A',
                    'date' => $disbDate,
                    'ref_no' => "DISB-{$loanAcctNo}",
                    'description' => "Loan Release / Disbursement (" . ($ln['product_name'] ?: 'Regular Loan') . ")",
                    'type' => 'DISBURSEMENT',
                    'debit' => round($principal, 2),
                    'credit' => 0.0,
                    'principal_paid' => 0.0,
                    'interest_paid' => 0.0,
                    'penalty_paid' => 0.0,
                    'fee_paid' => 0.0,
                    'running_balance' => round($runningBal, 2),
                    'destination_gl_code' => '1210',
                    'destination_gl_name' => 'Loans Receivable',
                    'destination_gl_account' => '1210 - Loans Receivable',
                    'contra_gl_account' => '1111 - Cash on Hand / Cash in Bank',
                ];

                if ($disbInRange) {
                    $entries[] = $disbEntry;
                }

                $loanPrincipalPaid = 0.0;
                $loanInterestPaid = 0.0;
                $loanPenaltyPaid = 0.0;
                $loanFeesPaid = 0.0;

                foreach ($payments as $p) {
                    if (!empty($p['receipt_no'])) {
                        $coveredRefs[(string)$p['receipt_no']] = true;
                    }
                    $pDate = substr((string)$p['payment_date'], 0, 10);
                    $pPrincipal = (float)($p['principal_amount'] ?? 0);
                    $pInterest = (float)($p['interest_amount'] ?? 0);
                    $pPenalty = (float)($p['penalty_amount'] ?? 0);
                    $pFee = (float)($p['fee_amount'] ?? 0);
                    $pTotal = (float)($p['total_amount'] ?? ($pPrincipal + $pInterest + $pPenalty + $pFee));
                    if ($pPrincipal === 0.0 && $pInterest === 0.0 && $pTotal > 0) {
                        $pPrincipal = $pTotal;
                    }

                    $runningBal -= $pPrincipal;
                    if ($runningBal < 0) {
                        $runningBal = 0.0;
                    }

                    $loanPrincipalPaid += $pPrincipal;
                    $loanInterestPaid += $pInterest;
                    $loanPenaltyPaid += $pPenalty;
                    $loanFeesPaid += $pFee;

                    $pInRange = true;
                    if ($effectiveStart && $pDate < $effectiveStart) {
                        $pInRange = false;
                    }
                    if ($effectiveEnd && $pDate > $effectiveEnd) {
                        $pInRange = false;
                    }

                    if ($pInRange) {
                        $entries[] = [
                            'id' => $p['id'],
                            'account_id' => $ln['id'],
                            'account_number' => $loanAcctNo,
                            'ledger_type' => 'loan',
                            'subsidiary_type' => 'Loan',
                            'subsidiary_id' => $ln['id'],
                            'account_code' => $loanGl['account_code'],
                            'gl_account_id' => $loanGl['gl_account_id'],
                            'gl_account_name' => $loanGl['gl_account_name'],
                            'member_id' => $ln['member_id'],
                            'member_name' => $memberName,
                            'member_no' => $ln['member_no'] ?: 'MEM-N/A',
                            'date' => $pDate,
                            'ref_no' => $p['receipt_no'] ?: $p['id'],
                            'description' => "Amortization Payment - OR #" . ($p['receipt_no'] ?: $p['id']),
                            'type' => 'PAYMENT',
                            'debit' => 0.0,
                            'credit' => round($pTotal, 2),
                            'principal_paid' => round($pPrincipal, 2),
                            'interest_paid' => round($pInterest, 2),
                            'penalty_paid' => round($pPenalty, 2),
                            'fee_paid' => round($pFee, 2),
                            'running_balance' => round($runningBal, 2),
                            'destination_gl_code' => '1111',
                            'destination_gl_name' => 'Cash on Hand',
                            'destination_gl_account' => '1111 - Cash on Hand',
                            'contra_gl_account' => '1210 - Loans Receivable / 4110 - Interest Income',
                        ];
                    }
                }

                $currentBal = isset($ln['current_balance']) ? (float)$ln['current_balance'] : $runningBal;

                $kpis['total_loans_disbursed'] += $principal;
                $kpis['total_principal_collected'] += $loanPrincipalPaid;
                $kpis['total_interest_collected'] += $loanInterestPaid;
                $kpis['total_penalty_collected'] += $loanPenaltyPaid;
                $kpis['total_outstanding_loans'] += $currentBal;

                $accountObj = [
                    'id' => $ln['id'],
                    'account_number' => $loanAcctNo,
                    'ledger_type' => 'loan',
                    'subsidiary_type' => 'Loan',
                    'subsidiary_id' => $ln['id'],
                    'account_code' => $loanGl['account_code'],
                    'gl_account_id' => $loanGl['gl_account_id'],
                    'gl_account_name' => $loanGl['gl_account_name'],
                    'member_id' => $ln['member_id'],
                    'member_no' => $ln['member_no'] ?: 'MEM-N/A',
                    'member_name' => $memberName,
                    'member_address' => $ln['address'] ?? '',
                    'branch_id' => $ln['branch_id'],
                    'branch_name' => $ln['branch_name'] ?? 'Main Branch',
                    'product_name' => $ln['product_name'] ?: 'Regular Loan',
                    'product_code' => $ln['product_code'] ?: 'LOAN',
                    'interest_rate' => (float)($ln['annual_interest_rate'] ?? 0),
                    'terms_months' => (int)($ln['term_months'] ?? 0),
                    'disbursement_date' => $disbDate,
                    'maturity_date' => substr((string)($ln['maturity_date'] ?? ''), 0, 10),
                    'status' => $ln['status'] ?? 'Active',
                    'original_principal' => round($principal, 2),
                    'current_balance' => round($currentBal, 2),
                    'total_principal_paid' => round($loanPrincipalPaid, 2),
                    'total_interest_paid' => round($loanInterestPaid, 2),
                    'total_penalty_paid' => round($loanPenaltyPaid, 2),
                    'total_fees_paid' => round($loanFeesPaid, 2),
                    'entries_count' => count($entries),
                    'entries' => $entries,
                ];

                $accounts[] = $accountObj;
                foreach ($entries as $e) {
                    $allEntries[] = $e;
                }
            }
        }

        // ---------------------------------------------------------
        // 2. SAVINGS SUBSIDIARY LEDGER
        // ---------------------------------------------------------
        if (in_array($ledgerType, ['all', 'savings', 'deposit'], true)) {
            $savGl = $resolveCoaMeta('2110', 'Savings Deposits Payable');
            $sqlSavings = "
                SELECT 
                    sa.*,
                    m.member_no,
                    m.first_name,
                    m.last_name,
                    m.address,
                    sp.name AS product_name,
                    sp.code AS product_code,
                    COALESCE(b.name, 'Main Branch') AS branch_name
                FROM savings_accounts sa
                INNER JOIN members m ON m.id = sa.member_id
                LEFT JOIN savings_products sp ON sp.id = sa.savings_product_id
                LEFT JOIN branches b ON b.id = sa.branch_id
                WHERE 1 = 1
            ";
            $params = [];
            if (!empty($branchId) && $branchId !== 'all') {
                $sqlSavings .= " AND sa.branch_id = :branch_id";
                $params['branch_id'] = $branchId;
            }
            if (!empty($memberId) && $memberId !== 'all') {
                $sqlSavings .= " AND sa.member_id = :member_id";
                $params['member_id'] = $memberId;
            }
            if (!empty($status) && $status !== 'all') {
                $sqlSavings .= " AND sa.status = :status";
                $params['status'] = $status;
            }
            $sqlSavings .= " ORDER BY sa.created_at ASC";

            $stmtSavings = $this->db->prepare($sqlSavings);
            $stmtSavings->execute($params);
            $savingsList = $stmtSavings->fetchAll(PDO::FETCH_ASSOC);

            foreach ($savingsList as $sa) {
                $memberName = trim(($sa['first_name'] ?? '') . ' ' . ($sa['last_name'] ?? '')) ?: 'Unknown Member';
                $savAcctNo = (string)($sa['account_number'] ?? $sa['id']);
                $coveredRefs[$savAcctNo] = true;

                $sqlStx = "
                    SELECT * FROM savings_transactions 
                    WHERE savings_account_id = :acc_id 
                    ORDER BY transaction_date ASC, created_at ASC
                ";
                $stmtStx = $this->db->prepare($sqlStx);
                $stmtStx->execute(['acc_id' => $sa['id']]);
                $stxRows = $stmtStx->fetchAll(PDO::FETCH_ASSOC);

                $entries = [];
                $runningBal = 0.0;
                $totDep = 0.0;
                $totWdl = 0.0;

                foreach ($stxRows as $tx) {
                    if (!empty($tx['transaction_no'])) {
                        $coveredRefs[(string)$tx['transaction_no']] = true;
                    }
                    if (!empty($tx['reference_no'])) {
                        $coveredRefs[(string)$tx['reference_no']] = true;
                    }

                    $tDate = substr((string)($tx['transaction_date'] ?? $tx['created_at'] ?? ''), 0, 10);
                    $amt = (float)($tx['amount'] ?? 0);
                    $type = strtoupper((string)($tx['type'] ?? 'DEPOSIT'));
                    $isDeposit =
                        in_array($type, ['DEPOSIT', 'INTEREST_POSTING', 'INTEREST', 'INTEREST_CREDIT', 'CREDIT'], true)
                        || str_contains($type, 'DEPOSIT')
                        || str_contains($type, 'INTEREST');

                    if ($isDeposit) {
                        $runningBal += $amt;
                        $totDep += $amt;
                    } else {
                        $runningBal -= $amt;
                        $totWdl += $amt;
                    }

                    $inRange = true;
                    if ($effectiveStart && $tDate < $effectiveStart) {
                        $inRange = false;
                    }
                    if ($effectiveEnd && $tDate > $effectiveEnd) {
                        $inRange = false;
                    }

                    if ($inRange) {
                        $sDestCode = '1111';
                        $sDestName = 'Cash on Hand';
                        $sContra = '2110 - Savings Deposits Payable';
                        if (str_contains($type, 'INTEREST')) {
                            $sDestCode = '2110';
                            $sDestName = 'Savings Deposits Payable';
                            $sContra = '5110 - Interest Expense on Deposits';
                        } elseif ($type === 'FEE_DEDUCTION') {
                            $sDestCode = '4310';
                            $sDestName = 'Other Service Fees';
                            $sContra = '2110 - Savings Deposits Payable';
                        } elseif (!$isDeposit) {
                            $sDestCode = '2110';
                            $sDestName = 'Savings Deposits Payable';
                            $sContra = '1111 - Cash on Hand';
                        }

                        $entries[] = [
                            'id' => $tx['id'],
                            'account_id' => $sa['id'],
                            'account_number' => $savAcctNo,
                            'ledger_type' => 'savings',
                            'subsidiary_type' => 'Savings',
                            'subsidiary_id' => $sa['id'],
                            'account_code' => $savGl['account_code'],
                            'gl_account_id' => $savGl['gl_account_id'],
                            'gl_account_name' => $savGl['gl_account_name'],
                            'member_id' => $sa['member_id'],
                            'member_name' => $memberName,
                            'member_no' => $sa['member_no'] ?: 'MEM-N/A',
                            'date' => $tDate,
                            'ref_no' => $tx['transaction_no'] ?: ($tx['reference_no'] ?? $tx['id']),
                            'description' => $tx['notes'] ?: "Savings {$type}",
                            'type' => $type,
                            'debit' => !$isDeposit ? round($amt, 2) : 0.0,
                            'credit' => $isDeposit ? round($amt, 2) : 0.0,
                            'principal_paid' => 0.0,
                            'interest_paid' => str_contains($type, 'INTEREST') ? round($amt, 2) : 0.0,
                            'penalty_paid' => 0.0,
                            'fee_paid' => $type === 'FEE_DEDUCTION' ? round($amt, 2) : 0.0,
                            'running_balance' => round($runningBal, 2),
                            'destination_gl_code' => $sDestCode,
                            'destination_gl_name' => $sDestName,
                            'destination_gl_account' => "{$sDestCode} - {$sDestName}",
                            'contra_gl_account' => $sContra,
                        ];
                    }
                }

                $currentBal = isset($sa['balance']) ? (float)$sa['balance'] : $runningBal;
                $kpis['total_savings_balance'] += $currentBal;
                $kpis['total_savings_deposits'] += $totDep;
                $kpis['total_savings_withdrawals'] += $totWdl;

                $accountObj = [
                    'id' => $sa['id'],
                    'account_number' => $savAcctNo,
                    'ledger_type' => 'savings',
                    'subsidiary_type' => 'Savings',
                    'subsidiary_id' => $sa['id'],
                    'account_code' => $savGl['account_code'],
                    'gl_account_id' => $savGl['gl_account_id'],
                    'gl_account_name' => $savGl['gl_account_name'],
                    'member_id' => $sa['member_id'],
                    'member_no' => $sa['member_no'] ?: 'MEM-N/A',
                    'member_name' => $memberName,
                    'member_address' => $sa['address'] ?? '',
                    'branch_id' => $sa['branch_id'] ?? 'branch_tar',
                    'branch_name' => $sa['branch_name'] ?? 'Main Branch',
                    'product_name' => $sa['product_name'] ?: 'Regular Savings',
                    'product_code' => $sa['product_code'] ?: 'SAV',
                    'interest_rate' => (float)($sa['interest_rate'] ?? 0),
                    'status' => $sa['status'] ?? 'Active',
                    'current_balance' => round($currentBal, 2),
                    'total_deposits' => round($totDep, 2),
                    'total_withdrawals' => round($totWdl, 2),
                    'entries_count' => count($entries),
                    'entries' => $entries,
                ];

                $accounts[] = $accountObj;
                foreach ($entries as $e) {
                    $allEntries[] = $e;
                }
            }
        }

        // ---------------------------------------------------------
        // 3. SHARE CAPITAL (CBU) SUBSIDIARY LEDGER
        // ---------------------------------------------------------
        if (in_array($ledgerType, ['all', 'share_capital', 'cbu'], true)) {
            $cbuGl = $resolveCoaMeta('3110', 'Paid-Up Share Capital');
            $sqlCbu = "
                SELECT 
                    sca.*,
                    m.member_no,
                    m.first_name,
                    m.last_name,
                    m.address,
                    COALESCE(b.name, 'Main Branch') AS branch_name
                FROM share_capital_accounts sca
                INNER JOIN members m ON m.id = sca.member_id
                LEFT JOIN branches b ON b.id = m.branch_id
                WHERE 1 = 1
            ";
            $params = [];
            if (!empty($branchId) && $branchId !== 'all') {
                $sqlCbu .= " AND m.branch_id = :branch_id";
                $params['branch_id'] = $branchId;
            }
            if (!empty($memberId) && $memberId !== 'all') {
                $sqlCbu .= " AND sca.member_id = :member_id";
                $params['member_id'] = $memberId;
            }
            if (!empty($status) && $status !== 'all') {
                $sqlCbu .= " AND sca.status = :status";
                $params['status'] = $status;
            }
            $sqlCbu .= " ORDER BY sca.created_at ASC";

            $stmtCbu = $this->db->prepare($sqlCbu);
            $stmtCbu->execute($params);
            $cbuList = $stmtCbu->fetchAll(PDO::FETCH_ASSOC);

            foreach ($cbuList as $sca) {
                $memberName = trim(($sca['first_name'] ?? '') . ' ' . ($sca['last_name'] ?? '')) ?: 'Unknown Member';
                $cbuAcctNo = (string)($sca['account_number'] ?? $sca['id']);
                $coveredRefs[$cbuAcctNo] = true;

                if ($sctHasShareAcc && $sctHasShareCapAcc) {
                    $sqlCtx = "
                        SELECT * FROM share_capital_transactions 
                        WHERE share_account_id = :acc_id OR share_capital_account_id = :acc_id2
                        ORDER BY transaction_date ASC, created_at ASC
                    ";
                    $stmtCtx = $this->db->prepare($sqlCtx);
                    $stmtCtx->execute(['acc_id' => $sca['id'], 'acc_id2' => $sca['id']]);
                } elseif ($sctHasShareCapAcc) {
                    $sqlCtx = "
                        SELECT * FROM share_capital_transactions 
                        WHERE share_capital_account_id = :acc_id
                        ORDER BY transaction_date ASC, created_at ASC
                    ";
                    $stmtCtx = $this->db->prepare($sqlCtx);
                    $stmtCtx->execute(['acc_id' => $sca['id']]);
                } else {
                    $sqlCtx = "
                        SELECT * FROM share_capital_transactions 
                        WHERE share_account_id = :acc_id
                        ORDER BY transaction_date ASC, created_at ASC
                    ";
                    $stmtCtx = $this->db->prepare($sqlCtx);
                    $stmtCtx->execute(['acc_id' => $sca['id']]);
                }
                $ctxRows = $stmtCtx->fetchAll(PDO::FETCH_ASSOC);

                $entries = [];
                $runningBal = 0.0;
                $runningShares = 0;

                foreach ($ctxRows as $tx) {
                    if (!empty($tx['receipt_no'])) {
                        $coveredRefs[(string)$tx['receipt_no']] = true;
                    }
                    if (!empty($tx['reference_no'])) {
                        $coveredRefs[(string)$tx['reference_no']] = true;
                    }

                    $tDate = substr((string)($tx['transaction_date'] ?? $tx['created_at'] ?? ''), 0, 10);
                    $amt = (float)($tx['amount'] ?? 0);
                    $shs = (int)($tx['shares'] ?? 0);
                    $type = strtoupper((string)($tx['type'] ?? 'PAYMENT'));
                    $isWithdrawal =
                        str_contains($type, 'WITHDRAW')
                        || str_contains($type, 'REDEEM')
                        || str_contains($type, 'REFUND')
                        || str_contains($type, 'DEBIT')
                        || str_contains($type, 'REVERS');
                    $isCredit = !$isWithdrawal;

                    if ($isCredit) {
                        $runningBal += $amt;
                        $runningShares += $shs;
                    } else {
                        $runningBal -= $amt;
                        $runningShares -= $shs;
                    }

                    $inRange = true;
                    if ($effectiveStart && $tDate < $effectiveStart) {
                        $inRange = false;
                    }
                    if ($effectiveEnd && $tDate > $effectiveEnd) {
                        $inRange = false;
                    }

                    if ($inRange) {
                        $entries[] = [
                            'id' => $tx['id'],
                            'account_id' => $sca['id'],
                            'account_number' => $cbuAcctNo,
                            'ledger_type' => 'share_capital',
                            'subsidiary_type' => 'Share Capital',
                            'subsidiary_id' => $sca['id'],
                            'account_code' => $cbuGl['account_code'],
                            'gl_account_id' => $cbuGl['gl_account_id'],
                            'gl_account_name' => $cbuGl['gl_account_name'],
                            'member_id' => $sca['member_id'],
                            'member_name' => $memberName,
                            'member_no' => $sca['member_no'] ?: 'MEM-N/A',
                            'date' => $tDate,
                            'ref_no' => $tx['receipt_no'] ?: ($tx['reference_no'] ?? $tx['id']),
                            'description' => $tx['notes'] ?: "CBU {$type} ({$shs} shares)",
                            'type' => $type,
                            'shares' => $shs,
                            'debit' => !$isCredit ? round($amt, 2) : 0.0,
                            'credit' => $isCredit ? round($amt, 2) : 0.0,
                            'running_balance' => round($runningBal, 2),
                            'running_shares' => $runningShares,
                            'destination_gl_code' => $isCredit ? '1111' : '3110',
                            'destination_gl_name' => $isCredit ? 'Cash on Hand' : 'Paid-Up Share Capital',
                            'destination_gl_account' => $isCredit ? '1111 - Cash on Hand' : '3110 - Paid-Up Share Capital',
                            'contra_gl_account' => $isCredit ? '3110 - Paid-Up Share Capital' : '1111 - Cash on Hand',
                        ];
                    }
                }

                $paidAmount = isset($sca['paid_up_amount'])
                    ? (float)$sca['paid_up_amount']
                    : (isset($sca['paid_amount']) ? (float)$sca['paid_amount'] : $runningBal);
                $kpis['total_share_capital_balance'] += $paidAmount;
                $kpis['total_shares_count'] += (int)($sca['paid_up_shares'] ?? $sca['subscribed_shares'] ?? $runningShares);

                $accountObj = [
                    'id' => $sca['id'],
                    'account_number' => $cbuAcctNo,
                    'ledger_type' => 'share_capital',
                    'subsidiary_type' => 'Share Capital',
                    'subsidiary_id' => $sca['id'],
                    'account_code' => $cbuGl['account_code'],
                    'gl_account_id' => $cbuGl['gl_account_id'],
                    'gl_account_name' => $cbuGl['gl_account_name'],
                    'member_id' => $sca['member_id'],
                    'member_no' => $sca['member_no'] ?: 'MEM-N/A',
                    'member_name' => $memberName,
                    'member_address' => $sca['address'] ?? '',
                    'branch_id' => $sca['branch_id'] ?? 'branch_tar',
                    'branch_name' => $sca['branch_name'] ?? 'Main Branch',
                    'product_name' => 'Common Share Capital (CBU)',
                    'product_code' => 'CBU',
                    'status' => $sca['status'] ?? 'Active',
                    'subscribed_shares' => (int)($sca['subscribed_shares'] ?? 0),
                    'subscribed_amount' => (float)($sca['subscribed_amount'] ?? 0),
                    'current_balance' => round($paidAmount, 2),
                    'entries_count' => count($entries),
                    'entries' => $entries,
                ];

                $accounts[] = $accountObj;
                foreach ($entries as $e) {
                    $allEntries[] = $e;
                }
            }
        }

        // ---------------------------------------------------------
        // 4. ALL JOURNAL TRANSACTIONS WITH SUBSIDIARIES (GL / Cash / Member / Loan)
        // ---------------------------------------------------------
        if (in_array($ledgerType, ['all', 'gl_subsidiary', 'subsidiary', 'cash', 'member'], true)) {
            $autoSystemRefTypes = [
                'LOAN_DISBURSEMENT' => true,
                'LOAN_PAYMENT' => true,
                'SAVINGS_DEPOSIT' => true,
                'SAVINGS_WITHDRAWAL' => true,
                'CBU_PAYMENT' => true,
                'SHARE_CAPITAL_PAYMENT' => true,
            ];
            $manualSubTypes = [
                'OPENING_BALANCE' => true,
                'MANUAL_JOURNAL' => true,
                'CASH_RECEIPT' => true,
                'CASH_DISBURSEMENT' => true,
                'JOURNAL_IMPORT' => true,
            ];

            $memberMap = [];
            foreach ($this->db->query("SELECT id, member_no, first_name, last_name, address, branch_id FROM members")->fetchAll(PDO::FETCH_ASSOC) as $m) {
                $memberMap[(string)$m['id']] = $m;
            }
            $cashMap = [];
            try {
                foreach ($this->db->query("SELECT * FROM cash_accounts")->fetchAll(PDO::FETCH_ASSOC) as $c) {
                    $cashMap[(string)$c['id']] = $c;
                }
            } catch (\Throwable) {
                $cashMap = [];
            }
            $loanMap = [];
            try {
                foreach ($this->db->query("SELECT id, loan_account_no, member_id FROM loans")->fetchAll(PDO::FETCH_ASSOC) as $ln) {
                    $loanMap[(string)$ln['id']] = $ln;
                    if (!empty($ln['loan_account_no'])) {
                        $loanMap[(string)$ln['loan_account_no']] = $ln;
                    }
                }
            } catch (\Throwable) {
                $loanMap = [];
            }

            $coaLookup = [];
            foreach ($this->db->query("SELECT id, account_code, name, normal_balance FROM chart_of_accounts")->fetchAll(PDO::FETCH_ASSOC) as $a) {
                $coaLookup[(string)$a['id']] = $a;
                if (!empty($a['account_code'])) {
                    $coaLookup[(string)$a['account_code']] = $a;
                }
            }

            $jeSql = "
                SELECT je.*, COALESCE(b.name, 'Main Branch') AS branch_name
                FROM journal_entries je
                LEFT JOIN branches b ON b.id = je.branch_id
                WHERE LOWER(COALESCE(je.status, 'Posted')) != 'reversed'
            ";
            $jeParams = [];
            if (!empty($branchId) && $branchId !== 'all') {
                $jeSql .= " AND je.branch_id = :branch_id";
                $jeParams['branch_id'] = $branchId;
            }
            if ($effectiveStart) {
                $jeSql .= " AND je.posting_date >= :start_date";
                $jeParams['start_date'] = $effectiveStart;
            }
            if ($effectiveEnd) {
                $jeSql .= " AND je.posting_date <= :end_date";
                $jeParams['end_date'] = $effectiveEnd;
            }
            $jeSql .= " ORDER BY je.posting_date ASC, je.id ASC";

            $jeStmt = $this->db->prepare($jeSql);
            $jeStmt->execute($jeParams);
            $journalRows = $jeStmt->fetchAll(PDO::FETCH_ASSOC);

            $jlStmt = $this->db->prepare("SELECT * FROM journal_lines WHERE journal_entry_id = ?");
            $subGroups = [];

            foreach ($journalRows as $je) {
                $jlStmt->execute([$je['id']]);
                $jeLines = $jlStmt->fetchAll(PDO::FETCH_ASSOC);

                if (!empty($loanId) && $loanId !== 'all') {
                    $matchesLoan = false;
                    foreach ($jeLines as $l) {
                        if (($l['subsidiary_id'] ?? '') === $loanId) {
                            $matchesLoan = true;
                            break;
                        }
                    }
                    if (!$matchesLoan) continue;
                }

                $refTypeUpper = strtoupper((string)($je['reference_type'] ?? ''));
                $vNo = (string)($je['voucher_number'] ?? '');
                $refId = (string)($je['reference_id'] ?? '');
                if (isset($autoSystemRefTypes[$refTypeUpper]) && (isset($coveredRefs[$vNo]) || isset($coveredRefs[$refId]))) {
                    continue;
                }
                if ($vNo !== '' && isset($coveredRefs[$vNo]) && !isset($manualSubTypes[$refTypeUpper])) {
                    continue;
                }

                $jDate = substr((string)($je['posting_date'] ?? $je['created_at'] ?? ''), 0, 10);

                foreach ($jeLines as $line) {
                    $subTypeRaw = trim((string)($line['subsidiary_type'] ?? (!empty($je['member_id']) ? 'Member' : '')));
                    $subIdRaw = !empty($line['subsidiary_id'])
                        ? trim((string)$line['subsidiary_id'])
                        : ($subTypeRaw === 'Member' && !empty($je['member_id']) ? trim((string)$je['member_id']) : '');

                    if ($subTypeRaw === '' && $subIdRaw === '') continue;
                    if ($subIdRaw === '' && in_array(strtolower($subTypeRaw), ['asset', 'income', 'expense'], true)) continue;

                    $subTypeNorm = $subTypeRaw !== ''
                        ? $subTypeRaw
                        : (isset($memberMap[$subIdRaw]) ? 'Member' : (isset($cashMap[$subIdRaw]) ? 'Cash' : (isset($loanMap[$subIdRaw]) ? 'Loan' : 'GL Subsidiary')));
                    $subTypeLower = strtolower($subTypeNorm);

                    $resolvedMember = $subTypeLower === 'member'
                        ? ($memberMap[$subIdRaw] ?? null)
                        : (!empty($je['member_id']) ? ($memberMap[(string)$je['member_id']] ?? null) : null);

                    if ($subTypeLower === 'loan' && !$resolvedMember && isset($loanMap[$subIdRaw])) {
                        $lnRef = $loanMap[$subIdRaw];
                        $resolvedMember = $memberMap[(string)($lnRef['member_id'] ?? '')] ?? null;
                    }

                    if (!empty($memberId) && $memberId !== 'all') {
                        $lineMatchesMember =
                            ($resolvedMember && ($resolvedMember['id'] ?? '') === $memberId)
                            || $subIdRaw === $memberId
                            || (($je['member_id'] ?? '') === $memberId);
                        if (!$lineMatchesMember) continue;
                    }

                    $accIdStr = (string)($line['account_id'] ?? '');
                    $strippedAcc = str_starts_with($accIdStr, 'acc_') ? substr($accIdStr, 4) : $accIdStr;
                    $acc = $coaLookup[$accIdStr] ?? $coaLookup[$strippedAcc] ?? null;
                    $accCode = (string)($acc['account_code'] ?? $strippedAcc);
                    $accName = (string)($acc['name'] ?? "GL {$accCode}");
                    $normalBal = (string)($acc['normal_balance'] ?? (in_array(substr($accCode, 0, 1), ['1', '5'], true) ? 'Debit' : 'Credit'));

                    $dr = round((float)($line['debit'] ?? 0), 2);
                    $cr = round((float)($line['credit'] ?? 0), 2);

                    $cashAcc = $subTypeLower === 'cash' ? ($cashMap[$subIdRaw] ?? null) : null;
                    $loanRef = $subTypeLower === 'loan' ? ($loanMap[$subIdRaw] ?? null) : null;

                    $entityLabel = $resolvedMember
                        ? trim(($resolvedMember['first_name'] ?? '') . ' ' . ($resolvedMember['last_name'] ?? ''))
                        : ($cashAcc ? (string)$cashAcc['name'] : ($loanRef ? 'Loan #' . ($loanRef['loan_account_no'] ?? $loanRef['id']) : ($subIdRaw !== '' ? $subIdRaw : $subTypeNorm)));

                    $entityCode = $resolvedMember
                        ? (string)($resolvedMember['member_no'] ?: $resolvedMember['id'])
                        : ($cashAcc ? (string)($cashAcc['code'] ?? $cashAcc['id']) : ($loanRef ? (string)($loanRef['loan_account_no'] ?? $loanRef['id']) : ($subIdRaw !== '' ? $subIdRaw : $accCode)));

                    // Find counterpart GL lines
                    $isDr = $dr > 0;
                    $contraParts = [];
                    $fallbackParts = [];
                    foreach ($jeLines as $sib) {
                        if ($sib['id'] === $line['id']) continue;
                        $sibId = (string)($sib['account_id'] ?? '');
                        $sibCodeKey = str_starts_with($sibId, 'acc_') ? substr($sibId, 4) : $sibId;
                        $ca = $coaLookup[$sibId] ?? $coaLookup[$sibCodeKey] ?? null;
                        $label = ($ca['account_code'] ?? $sibCodeKey) . ' - ' . ($ca['name'] ?? 'GL Account');
                        $fallbackParts[] = $label;
                        if ($isDr ? (float)($sib['credit'] ?? 0) > 0 : (float)($sib['debit'] ?? 0) > 0) {
                            $contraParts[] = $label;
                        }
                    }
                    $finalContra = count($contraParts) > 0 ? implode(' / ', $contraParts) : (count($fallbackParts) > 0 ? implode(' / ', $fallbackParts) : '-');

                    $glAccountIdResolved = (string)($acc['id'] ?? ($accIdStr !== '' ? $accIdStr : "acc_{$accCode}"));
                    $bucketKey = $subTypeNorm . ':' . ($subIdRaw !== '' ? $subIdRaw : $accCode) . ':' . $accCode;
                    if (!isset($subGroups[$bucketKey])) {
                        $subGroups[$bucketKey] = [
                            'meta' => [
                                'id' => "sub_{$bucketKey}",
                                'account_number' => "{$accCode} · {$entityCode}",
                                'ledger_type' => 'gl_subsidiary',
                                'subsidiary_type' => $subTypeNorm,
                                'subsidiary_id' => $subIdRaw !== '' ? $subIdRaw : $accCode,
                                'account_code' => $accCode,
                                'gl_account_id' => $glAccountIdResolved,
                                'gl_account_name' => $accName,
                                'member_id' => $resolvedMember['id'] ?? $subIdRaw,
                                'member_no' => $entityCode,
                                'member_name' => $entityLabel,
                                'member_address' => $resolvedMember['address'] ?? '',
                                'branch_id' => $je['branch_id'] ?? 'branch_tar',
                                'branch_name' => $je['branch_name'] ?? 'Main Branch',
                                'product_name' => "{$accCode} · {$accName} ({$subTypeNorm} SL)",
                                'product_code' => $accCode,
                                'normal_balance' => $normalBal,
                                'status' => 'Active',
                            ],
                            'rawEntries' => [],
                        ];
                    }

                    $prefixVoucher = $vNo !== '' ? "[{$vNo}] " : '';
                    $subGroups[$bucketKey]['rawEntries'][] = [
                        'id' => "sl_jl_{$line['id']}",
                        'account_id' => "sub_{$bucketKey}",
                        'account_number' => "{$accCode} · {$entityCode}",
                        'ledger_type' => 'gl_subsidiary',
                        'subsidiary_type' => $subTypeNorm,
                        'subsidiary_id' => $subIdRaw !== '' ? $subIdRaw : $accCode,
                        'account_code' => $accCode,
                        'gl_account_id' => $glAccountIdResolved,
                        'gl_account_name' => $accName,
                        'member_id' => $resolvedMember['id'] ?? $subIdRaw,
                        'member_name' => $entityLabel,
                        'member_no' => $entityCode,
                        'date' => $jDate,
                        'ref_no' => ($je['reference_id'] ?? '') !== '' ? $je['reference_id'] : ($vNo !== '' ? $vNo : $je['id']),
                        'description' => $prefixVoucher . ($je['description'] ?: $accName),
                        'type' => $je['voucher_type'] ?? $je['reference_type'] ?? 'JV_SUBSIDIARY',
                        'debit' => $dr,
                        'credit' => $cr,
                        'principal_paid' => 0.0,
                        'interest_paid' => 0.0,
                        'penalty_paid' => 0.0,
                        'fee_paid' => 0.0,
                        'destination_gl_code' => $accCode,
                        'destination_gl_name' => $accName,
                        'destination_gl_account' => "{$accCode} - {$accName}",
                        'contra_gl_account' => $finalContra,
                    ];
                }
            }

            foreach ($subGroups as $grp) {
                $rawEntries = $grp['rawEntries'];
                usort($rawEntries, fn(array $a, array $b): int => strcmp((string)$a['date'], (string)$b['date']));
                $runningBal = 0.0;
                $entries = [];
                foreach ($rawEntries as $e) {
                    $runningBal += (strcasecmp((string)$grp['meta']['normal_balance'], 'Debit') === 0)
                        ? ($e['debit'] - $e['credit'])
                        : ($e['credit'] - $e['debit']);
                    $e['running_balance'] = round($runningBal, 2);
                    $entries[] = $e;
                    $allEntries[] = $e;
                }
                $kpis['total_subsidiary_postings'] += count($entries);
                $accountObj = $grp['meta'];
                $accountObj['current_balance'] = round($runningBal, 2);
                $accountObj['entries_count'] = count($entries);
                $accountObj['entries'] = $entries;
                $accounts[] = $accountObj;
            }
        }

        // Optional GL Account filtering
        $hasGlFilter = ($glAccountCodeFilter !== '' && strtolower($glAccountCodeFilter) !== 'all')
            || ($glAccountIdFilter !== '' && strtolower($glAccountIdFilter) !== 'all');

        if ($hasGlFilter) {
            $strippedGlId = str_starts_with($glAccountIdFilter, 'acc_') ? substr($glAccountIdFilter, 4) : $glAccountIdFilter;
            $resolvedGlObj = $coaLookup[$glAccountIdFilter] ?? $coaLookup[$glAccountCodeFilter] ?? $coaLookup[$strippedGlId] ?? null;
            $filterCode = ($glAccountCodeFilter !== '' && strtolower($glAccountCodeFilter) !== 'all')
                ? $glAccountCodeFilter
                : (string)($resolvedGlObj['account_code'] ?? $strippedGlId);
            $filterId = (string)($resolvedGlObj['id'] ?? (($glAccountIdFilter !== '' && strtolower($glAccountIdFilter) !== 'all') ? $glAccountIdFilter : ($filterCode !== '' ? "acc_{$filterCode}" : '')));

            $matchesGlEntry = static function (array $e) use ($filterCode, $filterId): bool {
                $eCode = (string)($e['account_code'] ?? '');
                $eDestCode = (string)($e['destination_gl_code'] ?? '');
                $eId = (string)($e['gl_account_id'] ?? '');
                return ($filterCode !== '' && ($eCode === $filterCode || $eDestCode === $filterCode))
                    || ($filterId !== '' && $eId === $filterId);
            };

            $filteredAccountsList = [];
            foreach ($accounts as $acc) {
                $accEntries = array_values(array_filter($acc['entries'] ?? [], $matchesGlEntry));
                $accDirectMatch = ($filterCode !== '' && (string)($acc['account_code'] ?? '') === $filterCode)
                    || ($filterId !== '' && (string)($acc['gl_account_id'] ?? '') === $filterId);
                if (!$accDirectMatch && count($accEntries) === 0) {
                    continue;
                }
                $acc['entries'] = $accEntries;
                $acc['entries_count'] = count($accEntries);
                $filteredAccountsList[] = $acc;
            }
            $accounts = $filteredAccountsList;
            $allEntries = array_values(array_filter($allEntries, $matchesGlEntry));
        }

        // Sort all entries chronologically
        usort($allEntries, function ($a, $b) {
            return strcmp((string)$a['date'], (string)$b['date']);
        });

        $kpis['accounts_count'] = count($accounts);
        $kpis['entries_count'] = count($allEntries);

        // Round all KPI values
        foreach ($kpis as $k => $v) {
            if (is_float($v)) {
                $kpis[$k] = round($v, 2);
            }
        }

        return [
            'period' => $period ?: ($effectiveStart ? [
                'name' => "{$effectiveStart} to {$effectiveEnd}",
                'start_date' => $effectiveStart,
                'end_date' => $effectiveEnd
            ] : null),
            'filters' => [
                'ledger_type' => $ledgerType,
                'branch_id' => $branchId,
                'member_id' => $memberId,
                'start_date' => $effectiveStart,
                'end_date' => $effectiveEnd,
                'status' => $status,
                'gl_account_code' => $glAccountCodeFilter !== '' ? $glAccountCodeFilter : 'all',
                'gl_account_id' => $glAccountIdFilter !== '' ? $glAccountIdFilter : 'all',
            ],
            'summary' => $kpis,
            'accounts' => $accounts,
            'all_entries' => $allEntries,
        ];
    }
    public function getMemberData(string $id): ?array
    {
        $stmt = $this->db->prepare("
            SELECT 
                CONCAT(m.first_name, ' ', m.last_name) AS fullname
            FROM members m
            WHERE m.id = :id
            LIMIT 1
        ");

        $stmt->execute(['id' => $id]);

        return $stmt->fetch(PDO::FETCH_ASSOC) ?: null;
    }

    public function getJournalData(string $id): ?array
    {
        $stmt = $this->db->prepare("
            SELECT 
               subsidiary_id
            FROM journal_lines m
            WHERE journal_entry_id = :id
            LIMIT 1
        ");

        $stmt->execute(['id' => $id]);

        $memberId = $stmt->fetch(PDO::FETCH_ASSOC) ?: null;
        return $this->getMemberData($memberId['subsidiary_id']);
    }
}
