<?php

declare(strict_types=1);

namespace App\Services;

use PDO;
use App\Core\AuditLogger;
use App\Core\BranchScope;

class AccountingService
{
    private AuditLogger $audit;
    private bool $customFieldsColumnChecked = false;
    private bool $hasCustomFieldsColumn = false;

    public function __construct(private PDO $db)
    {
        $this->audit = new AuditLogger($this->db);
    }

    private function ensureJournalCustomFieldsColumn(): bool
    {
        if ($this->customFieldsColumnChecked) {
            return $this->hasCustomFieldsColumn;
        }
        $this->customFieldsColumnChecked = true;
        try {
            $stmt = $this->db->query("SHOW COLUMNS FROM `journal_entries` LIKE 'custom_field_values'");
            if ($stmt && $stmt->fetch(PDO::FETCH_ASSOC)) {
                $this->hasCustomFieldsColumn = true;
                return true;
            }
            $this->db->exec("ALTER TABLE `journal_entries` ADD COLUMN `custom_field_values` LONGTEXT NULL");
            $this->hasCustomFieldsColumn = true;
        } catch (\Throwable) {
            $this->hasCustomFieldsColumn = false;
        }
        return $this->hasCustomFieldsColumn;
    }

    private function decodeCustomFieldValues(mixed $raw): array
    {
        if (is_array($raw)) {
            return $raw;
        }
        if (is_string($raw) && trim($raw) !== '') {
            $decoded = json_decode($raw, true);
            if (is_array($decoded)) {
                return $decoded;
            }
        }
        return [];
    }

    private function sanitizeCustomFieldValues(mixed $input): array
    {
        if (!is_array($input)) {
            return [];
        }
        $clean = [];
        foreach ($input as $k => $v) {
            $key = trim((string)$k);
            if ($key === '') {
                continue;
            }
            $clean[$key] = $v;
        }
        return $clean;
    }

    private function ensureJournalCustomFieldEnumValues(): void
    {
        $allowedValues = [
            'entity_type' => ['Journals'],
            'field_type' => ['Currency', 'Checkbox', 'Email'],
        ];
        foreach ($allowedValues as $columnName => $newValues) {
            $stmt = $this->db->query("SHOW FULL COLUMNS FROM `custom_fields` LIKE " . $this->db->quote($columnName));
            $column = $stmt ? $stmt->fetch(PDO::FETCH_ASSOC) : false;
            if (!$column || !preg_match('/^enum\((.*)\)$/i', (string)$column['Type'], $matches)) {
                continue;
            }
            $values = str_getcsv($matches[1], ',', "'", '\\');
            $values = array_values(array_filter(array_map('strval', $values), static fn(string $value): bool => $value !== ''));
            $updated = false;
            foreach ($newValues as $value) {
                if (!in_array($value, $values, true)) {
                    $values[] = $value;
                    $updated = true;
                }
            }
            if (!$updated) {
                continue;
            }

            $enumValues = implode(', ', array_map(fn(string $value): string => $this->db->quote($value), $values));
            $nullability = strtoupper((string)($column['Null'] ?? 'NO')) === 'YES' ? 'NULL' : 'NOT NULL';
            $default = $column['Default'] !== null
                ? ' DEFAULT ' . $this->db->quote((string)$column['Default'])
                : '';
            $collation = !empty($column['Collation'])
                ? ' CHARACTER SET ' . (str_contains((string)$column['Collation'], 'utf8mb4_') ? 'utf8mb4' : 'utf8')
                    . ' COLLATE ' . preg_replace('/[^a-zA-Z0-9_]/', '', (string)$column['Collation'])
                : '';
            $this->db->exec(
                "ALTER TABLE `custom_fields` MODIFY COLUMN `{$columnName}` ENUM({$enumValues}){$collation} {$nullability}{$default}"
            );
        }
    }

    private function registerJournalImportCustomFields(mixed $definitions, ?string $branchId = null): array
    {
        if (!is_array($definitions) || $definitions === []) {
            return [];
        }

        $columns = [];
        $columnStmt = $this->db->query("SHOW COLUMNS FROM `custom_fields`");
        while ($column = $columnStmt->fetch(PDO::FETCH_ASSOC)) {
            $columns[strtolower((string)$column['Field'])] = true;
        }
        $insertColumns = array_values(array_filter(
            ['id', 'branch_id', 'entity_type', 'field_key', 'label', 'field_type', 'options', 'is_required', 'active', 'display_order'],
            static fn(string $column): bool => isset($columns[$column])
        ));
        if (!in_array('entity_type', $insertColumns, true) || !in_array('field_key', $insertColumns, true)) {
            throw new \RuntimeException('Journal custom fields cannot be registered: required custom_fields columns are missing.');
        }

        $existingStmt = $this->db->prepare("SELECT id FROM custom_fields WHERE LOWER(REPLACE(entity_type, '_', '')) IN ('journals', 'journalentry', 'journal') AND LOWER(field_key) = ? LIMIT 1");
        $insertSql = 'INSERT INTO custom_fields (' . implode(', ', array_map(
            static fn(string $column): string => '`' . $column . '`',
            $insertColumns
        )) . ') VALUES (' . implode(', ', array_fill(0, count($insertColumns), '?')) . ')';
        $insertStmt = $this->db->prepare($insertSql);
        $validTypes = ['Text', 'Number', 'Date', 'Currency', 'Checkbox', 'Phone', 'Email'];
        $createdFields = [];

        foreach ($definitions as $definition) {
            if (!is_array($definition)) {
                continue;
            }
            $fieldKey = trim((string)($definition['field_name'] ?? $definition['field_key'] ?? ''));
            $fieldKey = trim((string)preg_replace('/[^a-z0-9_]+/i', '_', strtolower($fieldKey)), '_');
            $label = trim((string)($definition['field_label'] ?? $definition['label'] ?? ucwords(str_replace('_', ' ', $fieldKey))));
            if ($fieldKey === '' || $label === '') {
                continue;
            }
            $existingStmt->execute([strtolower($fieldKey)]);
            if ($existingStmt->fetch(PDO::FETCH_ASSOC)) {
                continue;
            }

            $type = (string)($definition['field_type'] ?? 'Text');
            if (!in_array($type, $validTypes, true)) {
                $type = 'Text';
            }
            $record = [
                'id' => 'cf_journal_' . bin2hex(random_bytes(6)),
                'branch_id' => $branchId,
                'entity_type' => 'Journals',
                'field_key' => $fieldKey,
                'label' => $label,
                'field_type' => $type,
                'options' => json_encode([], JSON_UNESCAPED_UNICODE),
                'is_required' => 0,
                'active' => 1,
                'display_order' => 0,
            ];
            $insertStmt->execute(array_map(static fn(string $column): mixed => $record[$column], $insertColumns));
            $createdFields[] = $record + [
                'entity' => 'JournalEntry',
                'field_name' => $fieldKey,
                'field_label' => $label,
            ];
        }

        return $createdFields;
    }

    /**
     * Get all Chart of Accounts items
     */
    public function getChartOfAccounts(): array
    {
        $stmt = $this->db->query("
            SELECT * FROM chart_of_accounts
            ORDER BY account_code ASC
        ");
        return $stmt->fetchAll(PDO::FETCH_ASSOC);
    }

    /**
     * Find single account by ID or Code
     */
    public function findAccount(string $id): ?array
    {
        $stmt = $this->db->prepare("
            SELECT * FROM chart_of_accounts
            WHERE id = ? OR account_code = ?
            LIMIT 1
        ");
        $stmt->execute([$id, $id]);
        $res = $stmt->fetch(PDO::FETCH_ASSOC);
        return $res ?: null;
    }

      /**
     * Create or update account in Chart of Accounts
     */
    public function saveAccount(array $data): array
    {
        

        try {
            $this->db->beginTransaction();
            $id = $data['id'] ?? ('coa_' . bin2hex(random_bytes(6)));
            $isUpdate = isset($data['id']);
            $branchId = $data['branch_id'] ?? null;

            if ($isUpdate) {
                $stmt = $this->db->prepare('SELECT * FROM chart_of_accounts WHERE id = ? FOR UPDATE');
                $stmt->execute([$id]);
                $existing = $stmt->fetch(PDO::FETCH_ASSOC);

                if (!$existing) {
                    throw new \Exception('Chart of accounts record not found.');
                }

                $accountData = array_merge($existing, $data);
                $stmt = $this->db->prepare("
                    UPDATE chart_of_accounts
                    SET account_code = :account_code,
                        branch_id = :branch_id,
                        name = :name,
                        category = :category,
                        normal_balance = :normal_balance,
                        is_active = :is_active,
                        parent_account_id = :parent_account_id,
                        report_group = :report_group,
                        description = :description
                    WHERE id = :id
                ");
            } else {
               
                $accountData = $data;
                $stmt = $this->db->prepare("
                    INSERT INTO chart_of_accounts
                    (
                        id,
                        branch_id,
                        account_code,
                        name,
                        category,
                        normal_balance,
                        is_active,
                        parent_account_id,
                        report_group,
                        description,
                        created_at
                    )
                    VALUES
                    (
                        :id,
                        :branch_id,
                        :account_code,
                        :name,
                        :category,
                        :normal_balance,
                        :is_active,
                        :parent_account_id,
                        :report_group,
                        :description,
                        NOW()
                    )
                ");
            }

            $stmt->execute([
                ':id'                => $id,
                ':branch_id'         => $branchId,
                ':account_code'      => trim((string) $accountData['account_code']),
                ':name'              => $accountData['name'],
                ':category'          => $accountData['category'],
                ':normal_balance'    => $accountData['normal_balance'],
                ':is_active'         => isset($accountData['is_active'])
                    ? (int) $accountData['is_active']
                    : 1,
                ':parent_account_id' => $accountData['parent_account_id'] ?? null,
                ':report_group'      => $accountData['report_group'] ?? 'General',
                ':description'       => $accountData['description'] ?? null
            ]);

            $stmt = $this->db->prepare('SELECT * FROM chart_of_accounts WHERE id = ? LIMIT 1');
            $stmt->execute([$id]);

            $account = $stmt->fetch(\PDO::FETCH_ASSOC);

            if (!$account) {
                throw new \Exception(
                    'Account was not found after INSERT/UPDATE.'
                );
            }

            // Commit only after successful INSERT and SELECT
            $this->db->commit();

            return $account;
        } catch (\Throwable $e) {

            if ($this->db->inTransaction()) {
                $this->db->rollBack();
            }

            throw $e;
        }
    }

    /**
     * Fetch journal entries with lines
     */
    public function getJournalEntries(?string $branchId = null, ?string $startDate = null, ?string $endDate = null): array
    {
        $sql = "
            SELECT je.*, b.name AS branch_name
            FROM journal_entries je
            LEFT JOIN branches b ON je.branch_id = b.id
            WHERE 1=1
        ";
        $params = [];

        BranchScope::appendCondition($sql, $params, 'je.branch_id', $branchId);

        if ($startDate) {
            $sql .= " AND je.posting_date >= :start_date";
            $params['start_date'] = $startDate;
        }

        if ($endDate) {
            $sql .= " AND je.posting_date <= :end_date";
            $params['end_date'] = $endDate;
        }

        $sql .= " ORDER BY je.posting_date DESC, je.id DESC";

        $stmt = $this->db->prepare($sql);
        $stmt->execute($params);
        $entries = $stmt->fetchAll(PDO::FETCH_ASSOC);

        // Fetch lines for each entry
        $lineStmt = $this->db->prepare("
            SELECT jl.*, coa.account_code, coa.name AS account_name
            FROM journal_lines jl
            JOIN chart_of_accounts coa ON jl.account_id = coa.id
            WHERE jl.journal_entry_id = ?
        ");

        foreach ($entries as &$entry) {
            $entry['custom_field_values'] = $this->decodeCustomFieldValues($entry['custom_field_values'] ?? null);
            $lineStmt->execute([$entry['id']]);
            $entry['lines'] = $lineStmt->fetchAll(PDO::FETCH_ASSOC);
        }

        return $entries;
    }

    /**
     * Compare the active sub-ledgers with their posted general-ledger control accounts.
     */
    public function getGLReconciliation(?string $branchId = null): array
    {
        $accountStmt = $this->db->query('SELECT id, account_code, name, category, normal_balance FROM chart_of_accounts');
        $accounts = $accountStmt->fetchAll(PDO::FETCH_ASSOC);

        $accountByReference = [];
        foreach ($accounts as $account) {
            $id = strtolower((string)($account['id'] ?? ''));
            $code = strtolower((string)($account['account_code'] ?? ''));
            foreach ([$id, $code, 'acc_' . $code] as $reference) {
                if ($reference !== '') {
                    $accountByReference[$reference] = $account;
                }
            }
            if (str_starts_with($id, 'acc_')) {
                $accountByReference[substr($id, 4)] = $account;
            }
        }

        $linkedAccountIds = [
            'share_capital' => [],
            'loans' => [],
            'savings' => [],
            'cash_bank' => [],
        ];
        foreach ([
            'share_capital' => ['SELECT accounting_account_id FROM share_capital_settings', 'accounting_account_id'],
            'loans' => ['SELECT gl_receivable_account_id FROM loan_products', 'gl_receivable_account_id'],
            'savings' => ['SELECT gl_liability_account_id FROM savings_products', 'gl_liability_account_id'],
        ] as $module => [$sql, $column]) {
            $linkedStmt = $this->db->query($sql);
            foreach ($linkedStmt->fetchAll(PDO::FETCH_ASSOC) as $linked) {
                if (!empty($linked[$column])) {
                    $linkedAccountIds[$module][] = (string)$linked[$column];
                }
            }
        }

        $cashSql = 'SELECT id, name, account_number, gl_account_id, current_balance, branch_id, active FROM cash_accounts';
        $cashParams = [];
        if ($branchId !== null && $branchId !== '' && $branchId !== 'all') {
            $cashSql .= ' WHERE branch_id = :branch_id';
            $cashParams['branch_id'] = $branchId;
        }
        $cashSql .= ' ORDER BY name';
        $cashStmt = $this->db->prepare($cashSql);
        $cashStmt->execute($cashParams);
        $cashAccounts = $cashStmt->fetchAll(PDO::FETCH_ASSOC);
        foreach ($cashAccounts as $cashAccount) {
            if (!empty($cashAccount['gl_account_id'])) {
                $linkedAccountIds['cash_bank'][] = (string)$cashAccount['gl_account_id'];
            }
        }

        $targetAccountIds = [
            'share_capital' => [],
            'loans' => [],
            'savings' => [],
            'cash_bank' => [],
        ];
        foreach ($accounts as $account) {
            $id = (string)($account['id'] ?? '');
            $code = (string)($account['account_code'] ?? '');
            $name = strtolower((string)($account['name'] ?? ''));
            $category = strtolower((string)($account['category'] ?? ''));

            if (
                str_starts_with($code, '311')
                || $code === '30130'
                || (str_contains($name, 'share capital')
                    && !str_contains($name, 'members equity')
                    && !str_contains($name, 'control'))
            ) {
                $targetAccountIds['share_capital'][] = $id;
            }
            if (
                (str_starts_with($code, '12') && $code !== '1200')
                || (str_contains($name, 'loan')
                    && str_contains($name, 'receivable')
                    && !str_contains($name, 'control'))
            ) {
                $targetAccountIds['loans'][] = $id;
            }
            if (
                str_starts_with($code, '211')
                || str_starts_with($code, '212')
                || (str_contains($name, 'savings') || str_contains($name, 'time deposit'))
                    && $category === 'liability'
            ) {
                $targetAccountIds['savings'][] = $id;
            }
            if (
                str_starts_with($code, '111')
                || str_starts_with($code, '112')
                || str_contains($name, 'cash on hand')
                || str_contains($name, 'cash in bank')
            ) {
                $targetAccountIds['cash_bank'][] = $id;
            }
        }

        foreach ($linkedAccountIds as $module => $references) {
            foreach ($references as $reference) {
                $normalized = strtolower($reference);
                $account = $accountByReference[$normalized]
                    ?? $accountByReference[str_starts_with($normalized, 'acc_') ? substr($normalized, 4) : '']
                    ?? null;
                $targetAccountIds[$module][] = $account
                    ? (string)$account['id']
                    : $reference;
            }
            $targetAccountIds[$module] = array_values(array_unique(array_filter(
                $targetAccountIds[$module],
                static fn(string $id): bool => $id !== ''
            )));
        }

        $glSql = "
            SELECT jl.account_id, COALESCE(SUM(jl.debit), 0) AS total_debit,
                   COALESCE(SUM(jl.credit), 0) AS total_credit
            FROM journal_lines jl
            INNER JOIN journal_entries je ON je.id = jl.journal_entry_id
            WHERE LOWER(COALESCE(je.status, 'Posted')) = 'posted'
        ";
        $glParams = [];
        if ($branchId !== null && $branchId !== '' && $branchId !== 'all') {
            $glSql .= ' AND je.branch_id = :branch_id';
            $glParams['branch_id'] = $branchId;
        }
        $glSql .= ' GROUP BY jl.account_id';
        $glStmt = $this->db->prepare($glSql);
        $glStmt->execute($glParams);
        $glBalances = [];
        foreach ($glStmt->fetchAll(PDO::FETCH_ASSOC) as $line) {
            $reference = strtolower((string)$line['account_id']);
            $account = $accountByReference[$reference]
                ?? $accountByReference[str_starts_with($reference, 'acc_') ? substr($reference, 4) : '']
                ?? null;
            $canonicalId = strtolower((string)($account['id'] ?? $line['account_id']));
            if (!isset($glBalances[$canonicalId])) {
                $glBalances[$canonicalId] = ['debit' => 0.0, 'credit' => 0.0];
            }
            $glBalances[$canonicalId]['debit'] += (float)$line['total_debit'];
            $glBalances[$canonicalId]['credit'] += (float)$line['total_credit'];
        }

        $getGlBalance = static function (array $accountIds, string $normalBalance) use ($glBalances): float {
            $total = 0.0;
            foreach ($accountIds as $accountId) {
                $balance = $glBalances[strtolower((string)$accountId)] ?? null;
                if ($balance) {
                    $total += $normalBalance === 'Credit'
                        ? $balance['credit'] - $balance['debit']
                        : $balance['debit'] - $balance['credit'];
                }
            }
            return round($total, 2);
        };

        $fetchSubledgerRows = function (string $sql, ?string $branchColumn = null, array $params = []) use ($branchId): array {
            if ($branchColumn !== null && $branchId !== null && $branchId !== '' && $branchId !== 'all') {
                $sql .= " AND {$branchColumn} = :branch_id";
                $params['branch_id'] = $branchId;
            }
            $stmt = $this->db->prepare($sql);
            $stmt->execute($params);
            return $stmt->fetchAll(PDO::FETCH_ASSOC);
        };

        $shareSql = "
            SELECT sc.id, sc.account_number, sc.member_id, sc.branch_id, sc.subscribed_amount,
                   sc.paid_up_amount, sc.paid_up_shares, sc.status,
                   m.first_name, m.last_name, m.member_no, m.branch_id AS member_branch_id
            FROM share_capital_accounts sc
            LEFT JOIN members m ON m.id = sc.member_id
            WHERE 1 = 1
        ";
        $shareParams = [];
        if ($branchId !== null && $branchId !== '' && $branchId !== 'all') {
            $shareSql .= ' AND (sc.branch_id = :share_branch_id OR m.branch_id = :member_branch_id)';
            $shareParams['share_branch_id'] = $branchId;
            $shareParams['member_branch_id'] = $branchId;
        }
        $shareStmt = $this->db->prepare($shareSql);
        $shareStmt->execute($shareParams);
        $shareRows = $shareStmt->fetchAll(PDO::FETCH_ASSOC);
        $loanRows = $fetchSubledgerRows("
            SELECT l.id, l.loan_account_no, l.member_id, l.branch_id, l.principal_amount,
                   l.current_balance, l.status, l.disbursement_date,
                   m.first_name, m.last_name, m.member_no
            FROM loans l
            LEFT JOIN members m ON m.id = l.member_id
            WHERE (LOWER(l.status) IN ('active', 'approved', 'disbursed', 'released') OR l.current_balance > 0)
        ", 'l.branch_id');
        $savingsRows = $fetchSubledgerRows("
            SELECT sa.id, sa.account_number, sa.member_id, sa.branch_id, sa.balance,
                   sa.status, sp.name AS product_name,
                   m.first_name, m.last_name, m.member_no
            FROM savings_accounts sa
            LEFT JOIN savings_products sp ON sp.id = sa.savings_product_id
            LEFT JOIN members m ON m.id = sa.member_id
            WHERE 1 = 1
        ", 'sa.branch_id');

        $sumRows = static fn(array $rows, string $key): float => round(array_reduce(
            $rows,
            static fn(float $sum, array $row): float => $sum + (float)($row[$key] ?? 0),
            0.0
        ), 2);
        $memberName = static function (array $row, string $fallback): string {
            $name = trim((string)($row['first_name'] ?? '') . ' ' . (string)($row['last_name'] ?? ''));
            return $name !== '' ? $name : $fallback;
        };

        $shareTotal = $sumRows($shareRows, 'paid_up_amount');
        $loanTotal = $sumRows($loanRows, 'current_balance');
        $savingsTotal = $sumRows($savingsRows, 'balance');
        $cashTotal = $sumRows($cashAccounts, 'current_balance');

        $checks = [
            [
                'id' => 'chk_share_capital',
                'name' => 'Share Capital (CBU) Sub-ledger',
                'control_gl_code' => '3110',
                'control_gl_name' => 'Paid-Up Share Capital - Common',
                'normal_balance' => 'Credit',
                'subledger_balance' => $shareTotal,
                'gl_balance' => $getGlBalance($targetAccountIds['share_capital'], 'Credit'),
                'items_count' => count($shareRows),
                'breakdown' => array_map(static fn(array $row): array => [
                    'id' => $row['id'],
                    'account_number' => $row['account_number'],
                    'member_name' => $memberName($row, 'Member'),
                    'member_no' => $row['member_no'] ?? '',
                    'subscribed_amount' => round((float)($row['subscribed_amount'] ?? 0), 2),
                    'subledger_balance' => round((float)($row['paid_up_amount'] ?? 0), 2),
                    'shares' => (int)($row['paid_up_shares'] ?? 0),
                    'status' => $row['status'] ?? 'Active',
                ], $shareRows),
            ],
            [
                'id' => 'chk_loans',
                'name' => 'Loans Portfolio Sub-ledger',
                'control_gl_code' => '1210',
                'control_gl_name' => 'Loans Receivable - Regular / Agricultural',
                'normal_balance' => 'Debit',
                'subledger_balance' => $loanTotal,
                'gl_balance' => $getGlBalance($targetAccountIds['loans'], 'Debit'),
                'items_count' => count($loanRows),
                'breakdown' => array_map(static fn(array $row): array => [
                    'id' => $row['id'],
                    'account_number' => $row['loan_account_no'] ?: $row['id'],
                    'member_name' => $memberName($row, 'Borrower'),
                    'member_no' => $row['member_no'] ?? '',
                    'principal_amount' => round((float)($row['principal_amount'] ?? 0), 2),
                    'subledger_balance' => round((float)($row['current_balance'] ?? 0), 2),
                    'status' => $row['status'],
                    'disbursement_date' => $row['disbursement_date'] ?? '-',
                ], $loanRows),
            ],
            [
                'id' => 'chk_savings',
                'name' => 'Savings & Time Deposits Sub-ledger',
                'control_gl_code' => '2110',
                'control_gl_name' => 'Savings & Time Deposits Payable',
                'normal_balance' => 'Credit',
                'subledger_balance' => $savingsTotal,
                'gl_balance' => $getGlBalance($targetAccountIds['savings'], 'Credit'),
                'items_count' => count($savingsRows),
                'breakdown' => array_map(static fn(array $row): array => [
                    'id' => $row['id'],
                    'account_number' => $row['account_number'] ?: $row['id'],
                    'member_name' => $memberName($row, 'Depositor'),
                    'member_no' => $row['member_no'] ?? '',
                    'account_type' => $row['product_name'] ?: 'Regular Savings',
                    'subledger_balance' => round((float)($row['balance'] ?? 0), 2),
                    'status' => $row['status'] ?? 'Active',
                ], $savingsRows),
            ],
            [
                'id' => 'chk_cash_bank',
                'name' => 'Cash Tellers & Bank Accounts',
                'control_gl_code' => '1110',
                'control_gl_name' => 'Cash on Hand & Cash in Bank',
                'normal_balance' => 'Debit',
                'subledger_balance' => $cashTotal,
                'gl_balance' => $getGlBalance($targetAccountIds['cash_bank'], 'Debit'),
                'items_count' => count($cashAccounts),
                'breakdown' => array_map(static function (array $row) use ($accountByReference): array {
                    $glReference = strtolower((string)($row['gl_account_id'] ?? ''));
                    $glAccount = $accountByReference[$glReference]
                        ?? $accountByReference[str_starts_with($glReference, 'acc_') ? substr($glReference, 4) : '']
                        ?? null;
                    return [
                        'id' => $row['id'],
                        'name' => $row['name'],
                        'account_number' => $row['account_number'] ?: $row['id'],
                        'gl_account_code' => $glAccount['account_code'] ?? preg_replace('/^acc_/', '', (string)($row['gl_account_id'] ?? '1110')),
                        'subledger_balance' => round((float)($row['current_balance'] ?? 0), 2),
                    ];
                }, $cashAccounts),
            ],
        ];

        foreach ($checks as &$check) {
            $check['variance'] = round($check['subledger_balance'] - $check['gl_balance'], 2);
            $check['is_reconciled'] = abs($check['variance']) < 0.01;
        }
        unset($check);

        return [
            'timestamp' => gmdate('c'),
            'branch_id' => $branchId ?? 'all',
            'all_reconciled' => count(array_filter(
                $checks,
                static fn(array $check): bool => !$check['is_reconciled']
            )) === 0,
            'total_variance_magnitude' => round(array_reduce(
                $checks,
                static fn(float $sum, array $check): float => $sum + abs($check['variance']),
                0.0
            ), 2),
            'checks' => $checks,
        ];
    }

    /**
     * Find single journal entry
     */
    public function findJournalEntry(string $id): ?array
    {
        $sql = "
            SELECT je.*, b.name AS branch_name
            FROM journal_entries je
            LEFT JOIN branches b ON je.branch_id = b.id
            WHERE (je.id = :id OR je.voucher_number = :voucher_number)
        ";
        $params = ['id' => $id, 'voucher_number' => $id];
        BranchScope::appendCondition($sql, $params, 'je.branch_id');
        $stmt = $this->db->prepare($sql . ' LIMIT 1');
        $stmt->execute($params);
        $entry = $stmt->fetch(PDO::FETCH_ASSOC);

        if (!$entry) {
            return null;
        }

        $entry['custom_field_values'] = $this->decodeCustomFieldValues($entry['custom_field_values'] ?? null);

        $lineStmt = $this->db->prepare("
            SELECT jl.*, coa.account_code, coa.name AS account_name
            FROM journal_lines jl
            JOIN chart_of_accounts coa ON jl.account_id = coa.id
            WHERE jl.journal_entry_id = ?
        ");
        $lineStmt->execute([$entry['id']]);
        $entry['lines'] = $lineStmt->fetchAll(PDO::FETCH_ASSOC);

        return $entry;
    }
    public function postCreateJournalEntry(array $data)
    {
         return $this->createJournalEntry($data);
    }
    /**
     * Create balanced double-entry Journal Voucher
     */
    public function createJournalEntry(array $data): array
    {
          
        $lines = $data['lines'] ?? [];
        if (count($lines) < 2) {
            throw new \InvalidArgumentException('Journal entry must contain at least two lines.');
        }

        $totalDebit  = 0.0;
        $totalCredit = 0.0;

        foreach ($lines as $line) {
            $totalDebit  += (float)($line['debit'] ?? 0);
            $totalCredit += (float)($line['credit'] ?? 0);
        }

        if (abs($totalDebit - $totalCredit) > 0.01) {
            throw new \InvalidArgumentException(sprintf(
                'Out of balance: Total debits (%.2f) must equal total credits (%.2f).',
                $totalDebit,
                $totalCredit
            ));
        }

        $ownsTransaction = !$this->db->inTransaction();
        if ($ownsTransaction) {
            $this->db->beginTransaction();
        }

        try {
            $id = $data['id'] ?? ('je_' . bin2hex(random_bytes(6)));
            $vType = strtoupper($data['voucher_type'] ?? 'JV');
            if ($vType === 'OR' || $vType === 'CRJ') {
                $prefix = 'OR';
                $defaultRef = 'CASH_RECEIPT';
            } elseif ($vType === 'CD' || $vType === 'CDJ') {
                $prefix = 'CD';
                $defaultRef = 'CASH_DISBURSEMENT';
            } else {
                $prefix = 'JV';
                $defaultRef = 'Manual JV';
            }
            $voucherNo = $data['voucher_number'] ?? ($prefix . '-' . date('Ymd') . '-' . str_pad((string)mt_rand(1, 9999), 4, '0', STR_PAD_LEFT));

            $postingDate = $data['posting_date'] ?? date('Y-m-d');
            $period_id = $this->getAccountingPeriodId($data['posting_date']);
           
          

            $branchId = $data['branch_id'] ?? 'br_main';
            $created_by = $data['created_by'] ?? ($data['performed_by'] ?? 'System User');
            $customFieldValues = $this->sanitizeCustomFieldValues($data['custom_field_values'] ?? []);
            $hasCustomCol = $this->ensureJournalCustomFieldsColumn();

            if ($hasCustomCol) {
                $sql = "
                    INSERT INTO journal_entries (
                        id, voucher_number, branch_id, posting_date, reference_type, reference_id,
                        description, total_debit, total_credit, period_id, status, created_by, custom_field_values
                    ) VALUES (
                        :id, :voucher_number, :branch_id, :posting_date, :reference_type, :reference_id,
                        :description, :total_debit, :total_credit, :period_id, 'Posted', :created_by, :custom_field_values
                    )
                ";
                $stmt = $this->db->prepare($sql);
                $stmt->execute([
                    'id'                  => $id,
                    'voucher_number'      => $voucherNo,
                    'branch_id'           => $branchId,
                    'posting_date'        => $postingDate,
                    'reference_type'      => $data['reference_type'] ?? $defaultRef,
                    'reference_id'      => $data['reference_id'] ?? NULL,
                    'description'         => $data['description'] ?? ($prefix . ' Entry'),
                    'total_debit'         => $totalDebit,
                    'total_credit'        => $totalCredit,
                    'period_id'           => $period_id,
                    'created_by'          => $created_by,
                    'custom_field_values' => json_encode($customFieldValues, JSON_UNESCAPED_UNICODE)
                ]);
            } else {
                $sql = "
                    INSERT INTO journal_entries (
                        id, voucher_number, branch_id, posting_date, reference_type, reference_id,
                        description, total_debit, total_credit, period_id, status, created_by
                    ) VALUES (
                        :id, :voucher_number, :branch_id, :posting_date, :reference_type, :reference_id,
                        :description, :total_debit, :total_credit, :period_id, 'Posted', :created_by
                    )
                ";
                $stmt = $this->db->prepare($sql);
                $stmt->execute([
                    'id'             => $id,
                    'voucher_number' => $voucherNo,
                    'branch_id'      => $branchId,
                    'posting_date'   => $postingDate,
                    'reference_type' => $data['reference_type'] ?? $defaultRef,
                    'reference_type' => $data['reference_id'] ?? "",
                    'description'    => $data['description'] ?? ($prefix . ' Entry'),
                    'total_debit'    => $totalDebit,
                    'total_credit'   => $totalCredit,
                    'period_id'      => $period_id,
                    'created_by'     => $created_by
                ]);
            }

            $lineSql = "
                INSERT INTO journal_lines (
                    id, journal_entry_id, account_id, debit, credit, subsidiary_type, subsidiary_id,branch_id
                ) VALUES (?, ?, ?, ?, ?, ?, ?,?)
            ";
            $lineStmt = $this->db->prepare($lineSql);

            foreach ($lines as $line) {
                $lineStmt->execute([
                    'jl_' . bin2hex(random_bytes(6)),
                    $id,
                    $line['account_id'],
                    (float)($line['debit'] ?? 0),
                    (float)($line['credit'] ?? 0),
                    $line['subsidiary_type'] ?? null,
                    $line['subsidiary_id'] ?? null,
                    $branchId
                ]);
            }
            $this->syncShareCapitalForJournalEntry(
                (string)$voucherNo,
                $lines,
                isset($data['member_id']) ? (string)$data['member_id'] : null,
                (string)$postingDate,
                (string)$branchId
            );

            $this->audit->recordAuditTrail(
                'journal_entries',
                'None',
                ['id' => $id, 'voucher_number' => $voucherNo, 'branch_id' => $branchId, 'total_debit' => $totalDebit, 'total_credit' => $totalCredit],
                (string)$created_by,
                'Journal entry posted',
                'TRANSACTION'
            );
            if ($ownsTransaction) {
                $this->db->commit();
            }
            return $this->findJournalEntry($id) ?? [];
        } catch (\Throwable $e) {
            if ($ownsTransaction && $this->db->inTransaction()) {
                $this->db->rollBack();
            }
            throw $e;
        }
    }

    /**
     * Admin: Update an existing balanced Journal Voucher (particulars, date, type, lines).
     */
    public function updateJournalEntry(string $id, array $data, ?string $performedBy = null): array
    {
        $lines = $data['lines'] ?? [];
        if (!is_array($lines) || count($lines) < 2) {
            throw new \InvalidArgumentException('Journal entry must contain at least two balanced lines.');
        }

        $description = trim((string)($data['description'] ?? ''));
        if ($description === '') {
            throw new \InvalidArgumentException('Transaction particulars and description are required.');
        }

        $totalDebit = 0.0;
        $totalCredit = 0.0;
        $normalizedLines = [];

        foreach ($lines as $line) {
            $accountId = trim((string)($line['account_id'] ?? ''));
            if ($accountId === '') {
                throw new \InvalidArgumentException('Every journal line must specify a GL account.');
            }
            $acc = $this->findAccount($accountId);
            if (!$acc) {
                throw new \InvalidArgumentException("Invalid GL account: {$accountId}.");
            }
            $debit = round((float)($line['debit'] ?? 0), 2);
            $credit = round((float)($line['credit'] ?? 0), 2);
            if ($debit < 0 || $credit < 0) {
                throw new \InvalidArgumentException('Debit and credit amounts must be non-negative.');
            }
            if ($debit === 0.0 && $credit === 0.0) {
                throw new \InvalidArgumentException('Each journal line must have a positive debit or credit amount.');
            }
            $totalDebit = round($totalDebit + $debit, 2);
            $totalCredit = round($totalCredit + $credit, 2);
            $normalizedLines[] = [
                'account_id'      => $acc['id'],
                'debit'           => $debit,
                'credit'          => $credit,
                'subsidiary_type' => $line['subsidiary_type'] ?? null,
                'subsidiary_id'   => $line['subsidiary_id'] ?? null,
            ];
        }
        // print_r($data);
        // return [];
        if ($totalDebit <= 0 || abs($totalDebit - $totalCredit) >= 0.01) {
            throw new \InvalidArgumentException(sprintf(
                'Out of balance: Total debits (%.2f) must equal total credits (%.2f).',
                $totalDebit,
                $totalCredit
            ));
        }

        $this->db->beginTransaction();

        try {
            $selectSql = "
                SELECT *
                FROM journal_entries
                WHERE (id = :id OR voucher_number = :voucher_number)
            ";
            $selectParams = ['id' => $id, 'voucher_number' => $id];
            BranchScope::appendCondition($selectSql, $selectParams, 'branch_id');
            $stmt = $this->db->prepare($selectSql . ' LIMIT 1 FOR UPDATE');
            $stmt->execute($selectParams);
            $existing = $stmt->fetch(PDO::FETCH_ASSOC);

            if (!$existing) {
                throw new \RuntimeException('Journal entry not found.');
            }

            if (strtolower((string)($existing['status'] ?? '')) === 'reversed') {
                throw new \RuntimeException('Reversed journal entries cannot be edited.');
            }

            // Ensure existing posting period is not closed
            if (!empty($existing['period_id'])) {
                $pCheck = $this->db->prepare("SELECT name, status FROM accounting_periods WHERE id = ? LIMIT 1");
                $pCheck->execute([$existing['period_id']]);
                $oldPeriod = $pCheck->fetch(PDO::FETCH_ASSOC);
                if ($oldPeriod && strcasecmp((string)$oldPeriod['status'], 'Closed') === 0) {
                    throw new \RuntimeException("Accounting period \"{$oldPeriod['name']}\" is CLOSED and cannot be edited.");
                }
            }

            $postingDate = trim((string)($data['posting_date'] ?? $existing['posting_date'] ?? date('Y-m-d')));
            $periodId = $this->getAccountingPeriodId($postingDate);
            $npCheck = $this->db->prepare("SELECT name, status FROM accounting_periods WHERE id = ? LIMIT 1");
            $npCheck->execute([$periodId]);
            $newPeriod = $npCheck->fetch(PDO::FETCH_ASSOC);
            if ($newPeriod && strcasecmp((string)$newPeriod['status'], 'Closed') === 0) {
                throw new \RuntimeException("Target accounting period \"{$newPeriod['name']}\" is CLOSED.");
            }

            $vType = strtoupper(trim((string)($data['voucher_type'] ?? $existing['voucher_type'] ?? 'JV')));
            if ($vType === 'OR' || $vType === 'CRJ') {
                $normalizedType = 'OR';
                $defaultRefType = 'CASH_RECEIPT';
            } elseif ($vType === 'CD' || $vType === 'CDJ') {
                $normalizedType = 'CD';
                $defaultRefType = 'CASH_DISBURSEMENT';
            } else {
                $normalizedType = 'JV';
                $defaultRefType = 'MANUAL_JOURNAL';
            }

            $branchId = !empty($data['branch_id']) && $data['branch_id'] !== 'all'
                ? (string)$data['branch_id']
                : (string)$existing['branch_id'];

            $referenceType = !empty($data['reference_type'])
                ? (string)$data['reference_type']
                : (!empty($data['voucher_type']) ? $defaultRefType : ($existing['reference_type'] ?? $defaultRefType));

            $actor = $performedBy ?: ($data['performed_by'] ?? 'Administrator');

            // Inspect columns dynamically to stay compatible across schema versions
            $existingCols = [];
            try {
                $colStmt = $this->db->query("SHOW COLUMNS FROM `journal_entries`");
                while ($col = $colStmt->fetch(PDO::FETCH_ASSOC)) {
                    $existingCols[strtolower((string)$col['Field'])] = true;
                }
            } catch (\Throwable) {
                $existingCols = [];
            }

            $setClauses = [
                'branch_id = :branch_id',
                'posting_date = :posting_date',
                'reference_type = :reference_type',
                'description = :description',
                'total_debit = :total_debit',
                'total_credit = :total_credit',
                'period_id = :period_id'
            ];
            $updateParams = [
                ':id'             => $existing['id'],
                ':branch_id'      => $branchId,
                ':posting_date'   => $postingDate,
                ':reference_type' => $referenceType,
                ':description'    => $description,
                ':total_debit'    => $totalDebit,
                ':total_credit'   => $totalCredit,
                ':period_id'      => $periodId,
            ];

            if (isset($existingCols['voucher_type'])) {
                $setClauses[] = 'voucher_type = :voucher_type';
                $updateParams[':voucher_type'] = $normalizedType;
            }
            if (isset($existingCols['reference_id']) && array_key_exists('reference_id', $data)) {
                $refId = trim((string)$data['reference_id']);
                $setClauses[] = 'reference_id = :reference_id';
                $updateParams[':reference_id'] = $refId !== '' ? $refId : ($existing['voucher_number'] ?? $existing['id']);
            }
            if (isset($existingCols['member_id']) && array_key_exists('member_id', $data)) {
                $memId = trim((string)($data['member_id'] ?? ''));
                $setClauses[] = 'member_id = :member_id';
                $updateParams[':member_id'] = $memId !== '' ? $memId : null;
            }
            $hasCustomCol = $this->ensureJournalCustomFieldsColumn();
            if (($hasCustomCol || isset($existingCols['custom_field_values'])) && array_key_exists('custom_field_values', $data)) {
                $mergedCustom = array_merge(
                    $this->decodeCustomFieldValues($existing['custom_field_values'] ?? null),
                    $this->sanitizeCustomFieldValues($data['custom_field_values'])
                );
                $setClauses[] = 'custom_field_values = :custom_field_values';
                $updateParams[':custom_field_values'] = json_encode($mergedCustom, JSON_UNESCAPED_UNICODE);
            }
            if (isset($existingCols['updated_by'])) {
                $setClauses[] = 'updated_by = :updated_by';
                $updateParams[':updated_by'] = $actor;
            }
            if (isset($existingCols['updated_at'])) {
                $setClauses[] = 'updated_at = NOW()';
            }

            $updSql = 'UPDATE journal_entries SET ' . implode(', ', $setClauses) . ' WHERE id = :id';
            $this->db->prepare($updSql)->execute($updateParams);

            $delStmt = $this->db->prepare('DELETE FROM journal_lines WHERE journal_entry_id = ?');
            $delStmt->execute([$existing['id']]);

            $resolvedMemberId = array_key_exists('member_id', $data)
                ? (!empty($data['member_id']) ? (string)$data['member_id'] : null)
                : (!empty($existing['member_id']) ? (string)$existing['member_id'] : null);
            $lineStmt = $this->db->prepare("
                INSERT INTO journal_lines (
                    id, journal_entry_id, account_id, debit, credit, subsidiary_type, subsidiary_id
                ) VALUES (?, ?, ?, ?, ?, ?, ?)
            ");

            foreach ($normalizedLines as $line) {
                $subType = $line['subsidiary_type'] ?: ($resolvedMemberId ? 'Member' : null);
                $subId = $line['subsidiary_id'] ?: $resolvedMemberId;
                $lineStmt->execute([
                    'jl_' . bin2hex(random_bytes(6)),
                    $existing['id'],
                    $line['account_id'],
                    $line['debit'],
                    $line['credit'],
                    $subType,
                    $subId
                ]);
            }

            $this->syncShareCapitalForJournalEntry(
                (string)($existing['voucher_number'] ?? $existing['id']),
                $normalizedLines,
                $resolvedMemberId,
                $postingDate,
                $branchId
            );

            $this->audit->recordAuditTrail(
                'journal_entries',
                [
                    'id'           => $existing['id'],
                    'posting_date' => $existing['posting_date'],
                    'description'  => $existing['description'],
                    'total_debit'  => $existing['total_debit'],
                    'total_credit' => $existing['total_credit'],
                ],
                [
                    'id'           => $existing['id'],
                    'posting_date' => $postingDate,
                    'description'  => $description,
                    'total_debit'  => $totalDebit,
                    'total_credit' => $totalCredit,
                ],
                (string)$actor,
                'Journal entry edited by administrator',
                'ADJUSTMENT'
            );

            $this->db->commit();
            return $this->findJournalEntry((string)$existing['id']) ?? [];
        } catch (\Throwable $e) {
            if ($this->db->inTransaction()) {
                $this->db->rollBack();
            }
            throw $e;
        }
    }

    /**
     * Update only custom_field_values on a Journal Entry without altering accounting lines.
     */
    public function updateJournalCustomFields(string $id, array $customFieldValues, ?string $performedBy = null): array
    {
        $this->ensureJournalCustomFieldsColumn();
        $this->db->beginTransaction();

        try {
            $selectSql = "
                SELECT *
                FROM journal_entries
                WHERE (id = :id OR voucher_number = :voucher_number)
            ";
            $selectParams = ['id' => $id, 'voucher_number' => $id];
            BranchScope::appendCondition($selectSql, $selectParams, 'branch_id');
            $stmt = $this->db->prepare($selectSql . ' LIMIT 1 FOR UPDATE');
            $stmt->execute($selectParams);
            $existing = $stmt->fetch(PDO::FETCH_ASSOC);

            if (!$existing) {
                throw new \RuntimeException('Journal entry not found.');
            }

            if (strtolower((string)($existing['status'] ?? '')) === 'reversed') {
                throw new \RuntimeException('Reversed journal entries cannot be edited.');
            }

            $existingCustom = $this->decodeCustomFieldValues($existing['custom_field_values'] ?? null);
            $mergedCustom = array_merge($existingCustom, $this->sanitizeCustomFieldValues($customFieldValues));
            $actor = $performedBy ?: 'System User';

            $existingCols = [];
            try {
                $colStmt = $this->db->query("SHOW COLUMNS FROM `journal_entries`");
                while ($col = $colStmt->fetch(PDO::FETCH_ASSOC)) {
                    $existingCols[strtolower((string)$col['Field'])] = true;
                }
            } catch (\Throwable) {
                $existingCols = [];
            }

            $setClauses = ['custom_field_values = :custom_field_values'];
            $params = [
                ':id'                  => $existing['id'],
                ':custom_field_values' => json_encode($mergedCustom, JSON_UNESCAPED_UNICODE),
            ];
            if (isset($existingCols['updated_by'])) {
                $setClauses[] = 'updated_by = :updated_by';
                $params[':updated_by'] = $actor;
            }
            if (isset($existingCols['updated_at'])) {
                $setClauses[] = 'updated_at = NOW()';
            }

            $this->db->prepare('UPDATE journal_entries SET ' . implode(', ', $setClauses) . ' WHERE id = :id')
                ->execute($params);

            $this->audit->recordAuditTrail(
                'journal_entries',
                ['id' => $existing['id'], 'custom_field_values' => $existingCustom],
                ['id' => $existing['id'], 'custom_field_values' => $mergedCustom],
                (string)$actor,
                'Updated journal voucher custom field attributes',
                'ADJUSTMENT'
            );

            $this->db->commit();
            return $this->findJournalEntry((string)$existing['id']) ?? [];
        } catch (\Throwable $e) {
            if ($this->db->inTransaction()) {
                $this->db->rollBack();
            }
            throw $e;
        }
    }

    /**
 * Get the accounting period ID for a given transaction date.
    *
    * @param string $postingDate Date in YYYY-MM-DD format.
    * @return string Existing accounting period ID.
    * @throws \RuntimeException If no accounting period matches the date.
    */
    public function getAccountingPeriodId(string $postingDate): string
    {
        $date = \DateTimeImmutable::createFromFormat('!Y-m-d', $postingDate);

        if (!$date || $date->format('Y-m-d') !== $postingDate) {
            throw new \InvalidArgumentException(
                "Invalid posting date: {$postingDate}. Expected YYYY-MM-DD."
            );
        }

        $stmt = $this->db->prepare("
            SELECT id
            FROM accounting_periods
            WHERE start_date <= :start_check
            AND end_date >= :end_check
            LIMIT 1
        ");

        $stmt->execute([
            'start_check' => $postingDate,
            'end_check'   => $postingDate,
        ]);

        $periodId = $stmt->fetchColumn();

        if ($periodId === false) {
            throw new \RuntimeException(
                "No accounting period found for posting date {$postingDate}."
            );
        }

        return (string) $periodId;
    }
    /**
     * Permanently delete a journal entry and all of its lines.
     */
    public function batchDeleteJournalEntry(string $id, ?string $branchId = null, ?string $performedBy = null): array
    {
        try {
            $sql = "
                SELECT *
                FROM journal_entries
                WHERE (id = :id OR voucher_number = :voucher_number)
            ";
            $params = ['id' => $id, 'voucher_number' => $id];
            BranchScope::appendCondition($sql, $params, 'branch_id', $branchId);
            $stmt = $this->db->prepare($sql . ' LIMIT 1 FOR UPDATE');
            $stmt->execute($params);
            $entry = $stmt->fetch(PDO::FETCH_ASSOC);

            if (!$entry) {
                throw new \RuntimeException('Journal entry not found.');
            }

            if (strtolower((string)($entry['status'] ?? '')) === 'reversed') {
                throw new \RuntimeException('Reversed journal entries cannot be deleted.');
            }

            if (!empty($entry['period_id'])) {
                $periodStmt = $this->db->prepare('SELECT name, status FROM accounting_periods WHERE id = ? LIMIT 1');
                $periodStmt->execute([$entry['period_id']]);
                $period = $periodStmt->fetch(PDO::FETCH_ASSOC);
                if ($period && strcasecmp((string)$period['status'], 'Closed') === 0) {
                    throw new \RuntimeException(
                        sprintf('Accounting period "%s" is closed. Journal entries in closed periods cannot be deleted.', $period['name'])
                    );
                }
            }

            $lineStmt = $this->db->prepare("
                SELECT account_id, debit, credit, subsidiary_type, subsidiary_id
                FROM journal_lines
                WHERE journal_entry_id = ?
            ");
            $lineStmt->execute([$entry['id']]);
            $lines = $lineStmt->fetchAll(PDO::FETCH_ASSOC);

            $deleteLines = $this->db->prepare('DELETE FROM journal_lines WHERE journal_entry_id = ?');
            $deleteLines->execute([$entry['id']]);
            $deleteEntry = $this->db->prepare('DELETE FROM journal_entries WHERE id = ?');
            $deleteEntry->execute([$entry['id']]);
            if ($deleteEntry->rowCount() === 0) {
                throw new \RuntimeException('Journal entry not found.');
            }

            $this->audit->recordAuditTrail(
                'journal_entries',
                ['entry' => $entry, 'lines' => $lines],
                'None',
                $performedBy ?: 'Administrator',
                'Journal entry permanently deleted',
                'DELETE'
            );

            return [
                'id' => $entry['id'],
                'voucher_number' => $entry['voucher_number'],
                'deleted_lines' => count($lines)
            ];
        } catch (\Throwable $e) {
            if ($this->db->inTransaction()) {
                $this->db->rollBack();
            }
            throw $e;
        }
    }
    /**
     * Permanently delete a journal entry and all of its lines.
     */
    public function deleteJournalEntry(string $id, ?string $branchId = null, ?string $performedBy = null): array
    {
        $this->db->beginTransaction();

        try {
            $sql = "
                SELECT *
                FROM journal_entries
                WHERE (id = :id OR voucher_number = :voucher_number)
            ";
            $params = ['id' => $id, 'voucher_number' => $id];
            BranchScope::appendCondition($sql, $params, 'branch_id', $branchId);
            $stmt = $this->db->prepare($sql . ' LIMIT 1 FOR UPDATE');
            $stmt->execute($params);
            $entry = $stmt->fetch(PDO::FETCH_ASSOC);

            if (!$entry) {
                throw new \RuntimeException('Journal entry not found.');
            }

            if (strtolower((string)($entry['status'] ?? '')) === 'reversed') {
                throw new \RuntimeException('Reversed journal entries cannot be deleted.');
            }

            if (!empty($entry['period_id'])) {
                $periodStmt = $this->db->prepare('SELECT name, status FROM accounting_periods WHERE id = ? LIMIT 1');
                $periodStmt->execute([$entry['period_id']]);
                $period = $periodStmt->fetch(PDO::FETCH_ASSOC);
                if ($period && strcasecmp((string)$period['status'], 'Closed') === 0) {
                    throw new \RuntimeException(
                        sprintf('Accounting period "%s" is closed. Journal entries in closed periods cannot be deleted.', $period['name'])
                    );
                }
            }

            $lineStmt = $this->db->prepare("
                SELECT account_id, debit, credit, subsidiary_type, subsidiary_id
                FROM journal_lines
                WHERE journal_entry_id = ?
            ");
            $lineStmt->execute([$entry['id']]);
            $lines = $lineStmt->fetchAll(PDO::FETCH_ASSOC);

            $deleteLines = $this->db->prepare('DELETE FROM journal_lines WHERE journal_entry_id = ?');
            $deleteLines->execute([$entry['id']]);
            $deleteEntry = $this->db->prepare('DELETE FROM journal_entries WHERE id = ?');
            $deleteEntry->execute([$entry['id']]);
            if ($deleteEntry->rowCount() === 0) {
                throw new \RuntimeException('Journal entry not found.');
            }

            $this->audit->recordAuditTrail(
                'journal_entries',
                ['entry' => $entry, 'lines' => $lines],
                'None',
                $performedBy ?: 'Administrator',
                'Journal entry permanently deleted',
                'DELETE'
            );

            $this->db->commit();
            return [
                'id' => $entry['id'],
                'voucher_number' => $entry['voucher_number'],
                'deleted_lines' => count($lines)
            ];
        } catch (\Throwable $e) {
            if ($this->db->inTransaction()) {
                $this->db->rollBack();
            }
            throw $e;
        }
    }


    /**
     * Reverse a Journal Entry
     */
    public function reverseJournalEntry(string $id, string $reason = 'Reversal'): array
    {
        $original = $this->findJournalEntry($id);
        if (!$original) {
            throw new \RuntimeException('Original journal entry not found.');
        }

        if ($original['status'] === 'Reversed') {
            throw new \RuntimeException('Journal entry is already reversed.');
        }

        // Build inverted lines
        $reversedLines = [];
        foreach ($original['lines'] as $line) {
            $reversedLines[] = [
                'account_id'      => $line['account_id'],
                'debit'           => (float)$line['credit'],
                'credit'          => (float)$line['debit'],
                'subsidiary_type' => $line['subsidiary_type'],
                'subsidiary_id'   => $line['subsidiary_id']
            ];
        }

        $revData = [
            'voucher_number' => 'REV-' . $original['voucher_number'],
            'branch_id'      => $original['branch_id'],
            'posting_date'   => date('Y-m-d'),
            'reference_type' => 'Reversal',
            'description'    => "Reversal of {$original['voucher_number']}: $reason",
            'lines'          => $reversedLines
        ];

        $reversalEntry = $this->createJournalEntry($revData);

        // Mark original as Reversed
        $upd = $this->db->prepare("UPDATE journal_entries SET status = 'Reversed' WHERE id = ?");
        $upd->execute([$id]);
        $this->audit->recordAuditTrail(
            'journal_entries',
            ['id' => $id, 'status' => $original['status']],
            ['id' => $id, 'status' => 'Reversed', 'reversal_id' => $reversalEntry['id'] ?? null],
            'System',
            $reason,
            'TRANSACTION'
        );

        return $reversalEntry;
    }

    public function deleteAccount(string $id): bool
    {
        $stmt = $this->db->prepare("DELETE FROM chart_of_accounts WHERE id = ? OR account_code = ?");
        $stmt->execute([$id, $id]);
        $deleted = $stmt->rowCount() > 0;
        if ($deleted) {
            $this->audit->recordAuditTrail('chart_of_accounts', ['id_or_code' => $id], 'None', 'System', 'Chart of accounts entry deleted', 'DELETE');
        }
        return $deleted;
    }

    public function getAccountingMappings(): array
    {
        try {
            $stmt = $this->db->query("SELECT * FROM accounting_mappings");
            $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);
            return array_map(function ($row) {
                return [
                    'id'                => $row['id'] ?? '',
                    'name'              => $row['name'] ?? $row['event_type'] ?? $row['transaction_type'] ?? $row['id'],
                    'transaction_type'  => $row['transaction_type'] ?? $row['event_type'] ?? '',
                    'event_type'        => $row['event_type'] ?? $row['transaction_type'] ?? '',
                    'description'       => $row['description'] ?? '',
                    'debit_account_id'  => $row['debit_account_id'] ?? '',
                    'credit_account_id' => $row['credit_account_id'] ?? '',
                    'is_system'         => (bool)($row['is_system'] ?? true)
                ];
            }, $rows);
        } catch (\Exception $e) {
            return [];
        }
    }

    public function saveAccountingMapping(array $data): array
    {
        $id = $data['id'] ?? ('map_' . bin2hex(random_bytes(6)));
        $name = $data['name'] ?? 'New Mapping';
        $type = strtoupper(str_replace(' ', '_', $data['transaction_type'] ?? $data['event_type'] ?? 'CUSTOM_TX'));
        $desc = $data['description'] ?? "Journal mapping for {$name}";
        $debit = $data['debit_account_id'] ?? $data['debit_account'] ?? 'acc_1110';
        $credit = $data['credit_account_id'] ?? $data['credit_account'] ?? 'acc_2110';

        try {
            $stmt = $this->db->prepare("
                    INSERT INTO accounting_mappings (id, event_type, description, debit_account_id, credit_account_id, is_system, branch_id)
                    VALUES (:id, :type, :desc, :debit, :credit, 0)
                ");
            $stmt->execute([
                    'id'    => $id,
                    'type'  => $type,
                    'desc'  => $desc,
                    'debit' => $debit,
                    'credit' => $credit,
                    'branch_id' => BranchScope::currentBranchId()
                ]);
        } catch (\Exception $e) {
           
        }

        return [
            'id'                => $id,
            'name'              => $name,
            'transaction_type'  => $type,
            'event_type'        => $type,
            'description'       => $desc,
            'debit_account_id'  => $debit,
            'credit_account_id' => $credit,
            'is_system'         => false
        ];
    }

    public function updateAccountingMapping(string $id, array $data): array
    {
        try {
            $debit = $data['debit_account_id'] ?? $data['debit_account'] ?? null;
            $credit = $data['credit_account_id'] ?? $data['credit_account'] ?? null;
            $name = $data['name'] ?? null;
            $desc = $data['description'] ?? null;

            $stmt = $this->db->prepare("
                UPDATE accounting_mappings
                SET debit_account_id = COALESCE(:debit, debit_account_id),
                    credit_account_id = COALESCE(:credit, credit_account_id)
                WHERE id = :id OR transaction_type = :id2 OR event_type = :id3
            ");
            $stmt->execute([
                'id'     => $id,
                'id2'    => $id,
                'id3'    => $id,
                'debit'  => $debit,
                'credit' => $credit
            ]);

            if ($name || $desc) {
                try {
                    $upd = $this->db->prepare("UPDATE accounting_mappings SET name = COALESCE(:name, name), description = COALESCE(:desc, description) WHERE id = :id");
                    $upd->execute(['name' => $name, 'desc' => $desc, 'id' => $id]);
                } catch (\Exception $e) {
                }
            }

            return array_merge(['id' => $id], $data);
        } catch (\Exception $e) {
            return array_merge(['id' => $id], $data);
        }
    }

    public function deleteAccountingMapping(string $id): bool
    {
        try {
            $stmt = $this->db->prepare("DELETE FROM accounting_mappings WHERE id = :id");
            return $stmt->execute(['id' => $id]);
        } catch (\Exception $e) {
            return false;
        }
    }

    public function resetAccountingMappings(): array
    {
        $defaults = [
            ['id' => 'map_loan_rel', 'name' => 'Loan Disbursement / Release', 'transaction_type' => 'LOAN_RELEASE', 'event_type' => 'LOAN_RELEASE', 'description' => 'Disbursement of approved loan principal to borrower', 'debit_account_id' => 'acc_1210', 'credit_account_id' => 'acc_1110', 'is_system' => true],
            ['id' => 'map_loan_pmt', 'name' => 'Loan Repayment (Principal)', 'transaction_type' => 'LOAN_PAYMENT', 'event_type' => 'LOAN_PAYMENT', 'description' => 'Collection of loan installment principal', 'debit_account_id' => 'acc_1110', 'credit_account_id' => 'acc_1210', 'is_system' => true],
            ['id' => 'map_int_inc', 'name' => 'Loan Interest Collection', 'transaction_type' => 'INTEREST_INCOME', 'event_type' => 'INTEREST_INCOME', 'description' => 'Interest portion of loan repayment', 'debit_account_id' => 'acc_1110', 'credit_account_id' => 'acc_4110', 'is_system' => true],
            ['id' => 'map_pen_inc', 'name' => 'Loan Penalty Collection', 'transaction_type' => 'PENALTY_INCOME', 'event_type' => 'PENALTY_INCOME', 'description' => 'Late payment fee collected', 'debit_account_id' => 'acc_1110', 'credit_account_id' => 'acc_4130', 'is_system' => true],
            ['id' => 'map_fee_inc', 'name' => 'Service & Processing Fee Collection', 'transaction_type' => 'FEE_INCOME', 'event_type' => 'FEE_INCOME', 'description' => 'Deducted or collected processing fees', 'debit_account_id' => 'acc_1110', 'credit_account_id' => 'acc_4120', 'is_system' => true],
            ['id' => 'map_sav_dep', 'name' => 'Member Savings Deposit', 'transaction_type' => 'SAVINGS_DEPOSIT', 'event_type' => 'SAVINGS_DEPOSIT', 'description' => 'Member deposits cash into savings account', 'debit_account_id' => 'acc_1110', 'credit_account_id' => 'acc_2110', 'is_system' => true],
            ['id' => 'map_sav_with', 'name' => 'Member Savings Withdrawal', 'transaction_type' => 'SAVINGS_WITHDRAWAL', 'event_type' => 'SAVINGS_WITHDRAWAL', 'description' => 'Member withdraws cash from savings account', 'debit_account_id' => 'acc_2110', 'credit_account_id' => 'acc_1110', 'is_system' => true],
            ['id' => 'map_sc_sub', 'name' => 'Share Capital Contribution (CBU)', 'transaction_type' => 'SHARE_CAPITAL_PAYMENT', 'event_type' => 'SHARE_CAPITAL_PAYMENT', 'description' => 'Member adds capital build-up', 'debit_account_id' => 'acc_1110', 'credit_account_id' => 'acc_3110', 'is_system' => true],
            ['id' => 'map_expense', 'name' => 'Operating Expense Payment', 'transaction_type' => 'EXPENSE_PAYMENT', 'event_type' => 'EXPENSE_PAYMENT', 'description' => 'Disbursement for operational expenditure', 'debit_account_id' => 'acc_5220', 'credit_account_id' => 'acc_1110', 'is_system' => true]
        ];

        try {
            $this->db->exec("DELETE FROM accounting_mappings");
            foreach ($defaults as $m) {
                $this->saveAccountingMapping($m);
            }
        } catch (\Exception $e) {
        }

        return $defaults;
    }
    
/**
 * Create an accounting period.
 */
public function createAccountingPeriod(array $data): array
{
    $name = trim($data['name'] ?? '');
    $startDate = $data['start_date'] ?? '';
    $endDate = $data['end_date'] ?? '';
    $branchId = $data['branch_id'];

    if ($name === '' || $startDate === '' || $endDate === '') {
        throw new \InvalidArgumentException(
            'Name, start date, and end date are required.'
        );
    }

    // Validate actual YYYY-MM-DD dates.
    $start = \DateTimeImmutable::createFromFormat('!Y-m-d', $startDate);
    $end = \DateTimeImmutable::createFromFormat('!Y-m-d', $endDate);

    if (
        !$start ||
        $start->format('Y-m-d') !== $startDate ||
        !$end ||
        $end->format('Y-m-d') !== $endDate
    ) {
        throw new \InvalidArgumentException(
            'Invalid date format. Use YYYY-MM-DD.'
        );
    }

    if ($startDate > $endDate) {
        throw new \InvalidArgumentException(
            'Start date cannot be after end date.'
        );
    }

    $fiscalYear = (int) ($data['fiscal_year'] ?? $start->format('Y'));

    $this->db->beginTransaction();

    try {
        // Prevent overlapping periods within the same fiscal year.
        $stmt = $this->db->prepare("
            SELECT id
            FROM accounting_periods
            WHERE fiscal_year = ?
              AND start_date <= ?
              AND end_date >= ?
            FOR UPDATE
        ");

        $stmt->execute([
            $fiscalYear,
            $endDate,
            $startDate
        ]);

        if ($stmt->fetch(\PDO::FETCH_ASSOC)) {
            throw new \InvalidArgumentException(
                'The selected dates overlap an existing accounting period.'
            );
        }

        // Determine the next available period number.
        if (isset($data['period_number'])) {
            $periodNumber = (int) $data['period_number'];

            if ($periodNumber < 1) {
                throw new \InvalidArgumentException(
                    'Period number must be greater than zero.'
                );
            }
        } else {
            $stmt = $this->db->prepare("
                SELECT COALESCE(MAX(period_number), 0) + 1
                FROM accounting_periods
                WHERE fiscal_year = ?
            ");

            $stmt->execute([$fiscalYear]);
            $periodNumber = (int) $stmt->fetchColumn();
        }

        $id = $data['id'] ?? (
            'period_' . bin2hex(random_bytes(6))
        );

        $stmt = $this->db->prepare("
            INSERT INTO accounting_periods (
                id,
                name,
                fiscal_year,
                period_number,
                start_date,
                end_date,
                branch_id,
                status
            ) VALUES (
                :id,
                :name,
                :fiscal_year,
                :period_number,
                :start_date,
                :end_date,
                :branch_id,
                'Open'
            )
        ");

        $stmt->execute([
            ':id' => $id,
            ':name' => $name,
            ':fiscal_year' => $fiscalYear,
            ':period_number' => $periodNumber,
            ':start_date' => $startDate,
            ':end_date' => $endDate,
            ':branch_id' => $branchId
        ]);

        $stmt = $this->db->prepare("
            SELECT *
            FROM accounting_periods
            WHERE id = ?
        ");

        $stmt->execute([$id]);
        $period = $stmt->fetch(\PDO::FETCH_ASSOC);

        $this->db->commit();

        return $period;
    } catch (\Throwable $e) {
        if ($this->db->inTransaction()) {
            $this->db->rollBack();
        }

        throw $e;
    }
}

/**
 * Automatically generate accounting periods for the whole fiscal year (12 calendar months).
 * Calculates month boundaries accurately (leap-year safe).
 * Protects existing periods so closed/locked periods and audit history are never overwritten.
 */
public function generateYearlyAccountingPeriods(int $fiscalYear = 2026, ?string $branchId = null, string $defaultStatus = 'Open'): array
{
    if ($fiscalYear < 2000 || $fiscalYear > 2100) {
        throw new \InvalidArgumentException('Fiscal year must be between 2000 and 2100.');
    }

    $monthNames = [
        1 => 'January', 2 => 'February', 3 => 'March', 4 => 'April',
        5 => 'May', 6 => 'June', 7 => 'July', 8 => 'August',
        9 => 'September', 10 => 'October', 11 => 'November', 12 => 'December'
    ];

    $generated = [];
    $this->db->beginTransaction();

    try {
        $hasBranchCol = false;
        try {
            $checkCol = $this->db->query("SHOW COLUMNS FROM `accounting_periods` LIKE 'branch_id'");
            $hasBranchCol = (bool) $checkCol->fetch();
        } catch (\Throwable) {
            $hasBranchCol = false;
        }

        for ($month = 1; $month <= 12; $month++) {
            $startDate = sprintf('%04d-%02d-01', $fiscalYear, $month);
            $dateObj = new \DateTimeImmutable($startDate);
            $daysInMonth = (int) $dateObj->format('t');
            $endDate = sprintf('%04d-%02d-%02d', $fiscalYear, $month, $daysInMonth);
            $periodId = sprintf('period_%04d_%02d', $fiscalYear, $month);
            $name = $monthNames[$month] . ' ' . $fiscalYear;

            $stmt = $this->db->prepare("
                SELECT id, status, closed_at, closed_by
                FROM accounting_periods
                WHERE id = ? OR (fiscal_year = ? AND period_number = ?)
                LIMIT 1
                FOR UPDATE
            ");
            $stmt->execute([$periodId, $fiscalYear, $month]);
            $existing = $stmt->fetch(\PDO::FETCH_ASSOC);

            if ($existing) {
                $existingId = $existing['id'];
                $updateSql = "
                    UPDATE accounting_periods
                    SET name = :name,
                        fiscal_year = :fiscal_year,
                        period_number = :period_number,
                        start_date = :start_date,
                        end_date = :end_date" . ($hasBranchCol && $branchId ? ", branch_id = :branch_id" : "") . "
                    WHERE id = :id
                ";
                $updateParams = [
                    ':name' => $name,
                    ':fiscal_year' => $fiscalYear,
                    ':period_number' => $month,
                    ':start_date' => $startDate,
                    ':end_date' => $endDate,
                    ':id' => $existingId,
                ];
                if ($hasBranchCol && $branchId) {
                    $updateParams[':branch_id'] = $branchId;
                }
                $this->db->prepare($updateSql)->execute($updateParams);

                $fetchStmt = $this->db->prepare("SELECT * FROM accounting_periods WHERE id = ?");
                $fetchStmt->execute([$existingId]);
                $generated[] = $fetchStmt->fetch(\PDO::FETCH_ASSOC);
            } else {
                if ($hasBranchCol) {
                    $insertSql = "
                        INSERT INTO accounting_periods (
                            id, name, fiscal_year, period_number, start_date, end_date, branch_id, status, created_at
                        ) VALUES (
                            :id, :name, :fiscal_year, :period_number, :start_date, :end_date, :branch_id, :status, NOW()
                        )
                    ";
                    $insertParams = [
                        ':id' => $periodId,
                        ':name' => $name,
                        ':fiscal_year' => $fiscalYear,
                        ':period_number' => $month,
                        ':start_date' => $startDate,
                        ':end_date' => $endDate,
                        ':branch_id' => $branchId,
                        ':status' => $defaultStatus,
                    ];
                } else {
                    $insertSql = "
                        INSERT INTO accounting_periods (
                            id, name, fiscal_year, period_number, start_date, end_date, status, created_at
                        ) VALUES (
                            :id, :name, :fiscal_year, :period_number, :start_date, :end_date, :status, NOW()
                        )
                    ";
                    $insertParams = [
                        ':id' => $periodId,
                        ':name' => $name,
                        ':fiscal_year' => $fiscalYear,
                        ':period_number' => $month,
                        ':start_date' => $startDate,
                        ':end_date' => $endDate,
                        ':status' => $defaultStatus,
                    ];
                }
                $this->db->prepare($insertSql)->execute($insertParams);

                $fetchStmt = $this->db->prepare("SELECT * FROM accounting_periods WHERE id = ?");
                $fetchStmt->execute([$periodId]);
                $generated[] = $fetchStmt->fetch(\PDO::FETCH_ASSOC);
            }
        }

        $this->db->commit();
        return $generated;
    } catch (\Throwable $e) {
        if ($this->db->inTransaction()) {
            $this->db->rollBack();
        }
        throw $e;
    }
}

/**
 * Delete an accounting period.
 *
 * Closed/locked periods are protected.
 */
public function deleteAccountingPeriod(string $id): bool
{
    $this->db->beginTransaction();

    try {
        $stmt = $this->db->prepare("
            SELECT id, status
            FROM accounting_periods
            WHERE id = ?
            FOR UPDATE
        ");

        $stmt->execute([$id]);
        $period = $stmt->fetch(\PDO::FETCH_ASSOC);

        if (!$period) {
            throw new \RuntimeException(
                'Accounting period not found.'
            );
        }

        if ($period['status'] !== 'Open') {
            throw new \RuntimeException(
                'Only open accounting periods can be deleted.'
            );
        }

        // Do not delete a period containing posted journal entries.
        // Adjust table/column names to match your database schema.
        $stmt = $this->db->prepare("
            SELECT COUNT(*)
            FROM journal_entries
            WHERE accounting_period_id = ?
              AND status = 'Posted'
        ");

        $stmt->execute([$id]);

        if ((int) $stmt->fetchColumn() > 0) {
            throw new \RuntimeException(
                'Cannot delete a period containing posted journal entries.'
            );
        }

        $stmt = $this->db->prepare("
            DELETE FROM accounting_periods
            WHERE id = ?
        ");

        $stmt->execute([$id]);

        $this->db->commit();

        return true;
    } catch (\Throwable $e) {
        if ($this->db->inTransaction()) {
            $this->db->rollBack();
        }

        throw $e;
    }
}

    public function closePeriod(string $periodId, string $closedBy): bool
    {
        try {
            $stmt = $this->db->prepare("
                UPDATE accounting_periods
                SET status = 'Closed', closed_by = :closed_by, closed_at = NOW()
                WHERE id = :id
            ");
            return $stmt->execute(['id' => $periodId, 'closed_by' => $closedBy]);
        } catch (\Exception $e) {
            return false;
        }
    }

    public function reopenPeriod(string $periodId): bool
    {
        try {
            $stmt = $this->db->prepare("
                UPDATE accounting_periods
                SET status = 'Open', closed_by = NULL, closed_at = NULL
                WHERE id = :id
            ");
            return $stmt->execute(['id' => $periodId]);
        } catch (\Exception $e) {
            return false;
        }
    }

    /**
     * Import Chart of Accounts from CSV or structured array
     */
    public function importChartOfAccounts(array $data): array
    {
        $accounts = $data['accounts'] ?? [];
        $mode = $data['mode'] ?? 'upsert';

        if (empty($accounts) && !empty($data['csv_text'])) {
            $lines = array_map('str_getcsv', explode("\n", trim($data['csv_text'])));
            if (count($lines) >= 2) {
                $rawHeaders = array_shift($lines);
                $headers = array_map(function($h) {
                    return strtolower(preg_replace('/[\s_-]+/', '_', trim((string)$h)));
                }, $rawHeaders);

                foreach ($lines as $row) {
                    if (empty(array_filter($row))) continue;
                    $item = [];
                    foreach ($headers as $idx => $header) {
                        $item[$header] = $row[$idx] ?? '';
                    }
                    $accounts[] = $item;
                }
            }
        }

        if (empty($accounts)) {
            throw new \InvalidArgumentException('No valid chart of accounts records provided to import.');
        }

        $existingList = $this->getChartOfAccounts();
        $codeMap = [];
        $idMap = [];
        foreach ($existingList as $ex) {
            $codeMap[trim((string)$ex['account_code'])] = $ex;
            $idMap[$ex['id']] = $ex;
        }

        $inserted = 0;
        $updated = 0;
        $skipped = 0;
        $errors = [];
        $parentFixups = [];

        $this->db->beginTransaction();

        try {
            $normalizeCat = function($val) {
                $s = strtolower(trim((string)$val));
                if (str_starts_with($s, 'asset')) return 'Asset';
                if (str_starts_with($s, 'liab')) return 'Liability';
                if (str_starts_with($s, 'equit')) return 'Equity';
                if (str_starts_with($s, 'rev') || str_starts_with($s, 'incom')) return 'Revenue';
                if (str_starts_with($s, 'exp')) return 'Expense';
                return 'Asset';
            };

            $normalizeBal = function($val, $cat) {
                $s = strtolower(trim((string)$val));
                if (str_starts_with($s, 'd') || $s === 'dr') return 'Debit';
                if (str_starts_with($s, 'c') || $s === 'cr') return 'Credit';
                return ($cat === 'Asset' || $cat === 'Expense') ? 'Debit' : 'Credit';
            };

            $defaultGroup = function($cat) {
                return match($cat) {
                    'Asset' => 'Current Assets',
                    'Liability' => 'Deposit Liabilities',
                    'Equity' => 'Share Capital',
                    'Revenue' => 'Operating Revenue',
                    'Expense' => 'Administrative Expenses',
                    default => 'Operating'
                };
            };

            foreach ($accounts as $idx => $row) {
                $rowNum = $idx + 2;
                $code = trim((string)($row['account_code'] ?? $row['code'] ?? $row['account_no'] ?? $row['gl_code'] ?? ''));
                $name = trim((string)($row['name'] ?? $row['account_name'] ?? $row['title'] ?? ''));

                if ($code === '' || $name === '') {
                    $errors[] = "Row {$rowNum}: Account code and name are required.";
                    continue;
                }

                $category = $normalizeCat($row['category'] ?? $row['type'] ?? $row['account_category'] ?? '');
                $normalBalance = $normalizeBal($row['normal_balance'] ?? $row['balance_type'] ?? '', $category);
                $reportGroup = trim((string)($row['report_group'] ?? $row['group'] ?? ''));
                if ($reportGroup === '') {
                    $reportGroup = $defaultGroup($category);
                }

                $description = isset($row['description']) ? trim((string)$row['description']) : null;
                $isActive = 1;
                if (isset($row['is_active'])) {
                    $val = strtolower(trim((string)$row['is_active']));
                    if (in_array($val, ['0', 'false', 'inactive', 'no', 'disabled'], true)) {
                        $isActive = 0;
                    }
                }

                $parentRef = trim((string)($row['parent_account_code'] ?? $row['parent_code'] ?? $row['parent_account_id'] ?? ''));

                if (isset($codeMap[$code])) {
                    if ($mode === 'insert') {
                        $skipped++;
                        continue;
                    }

                    $existingAcc = $codeMap[$code];
                    $upStmt = $this->db->prepare("
                        UPDATE chart_of_accounts
                        SET name = :name,
                            category = :category,
                            normal_balance = :normal_balance,
                            report_group = :report_group,
                            description = :description,
                            is_active = :is_active
                        WHERE id = :id
                    ");
                    $upStmt->execute([
                        ':id'             => $existingAcc['id'],
                        ':name'           => $name,
                        ':category'       => $category,
                        ':normal_balance' => $normalBalance,
                        ':report_group'   => $reportGroup,
                        ':description'    => $description,
                        ':is_active'      => $isActive
                    ]);
                    $updated++;

                    if ($parentRef !== '') {
                        $parentFixups[] = ['id' => $existingAcc['id'], 'parentRef' => $parentRef];
                    }
                } else {
                    $newId = 'acc_' . preg_replace('/[^a-zA-Z0-9]/', '_', $code) . '_' . bin2hex(random_bytes(3));
                    $inStmt = $this->db->prepare("
                        INSERT INTO chart_of_accounts (
                            id, account_code, branch_id, name, category, normal_balance,
                            is_active, parent_account_id, report_group, description, created_at
                        ) VALUES (
                            :id, :account_code, :branch_id, :name, :category, :normal_balance,
                            :is_active, NULL, :report_group, :description, NOW()
                        )
                    ");
                    $inStmt->execute([
                        ':id'             => $newId,
                        ':account_code'   => $code,
                        ':branch_id'      => $data['branch_id'],
                        ':name'           => $name,
                        ':category'       => $category,
                        ':normal_balance' => $normalBalance,
                        ':is_active'      => $isActive,
                        ':report_group'   => $reportGroup,
                        ':description'    => $description
                    ]);
                    $inserted++;

                    $newRecord = [
                        'id' => $newId,
                        'account_code' => $code,
                        'name' => $name
                    ];
                    $codeMap[$code] = $newRecord;
                    $idMap[$newId] = $newRecord;

                    if ($parentRef !== '') {
                        $parentFixups[] = ['id' => $newId, 'parentRef' => $parentRef];
                    }
                }
            }

            // Second pass: resolve parent_account_id
            foreach ($parentFixups as $fix) {
                $pId = null;
                if (isset($codeMap[$fix['parentRef']])) {
                    $pId = $codeMap[$fix['parentRef']]['id'];
                } elseif (isset($idMap[$fix['parentRef']])) {
                    $pId = $idMap[$fix['parentRef']]['id'];
                }

                if ($pId !== null && $pId !== $fix['id']) {
                    $pStmt = $this->db->prepare("UPDATE chart_of_accounts SET parent_account_id = ? WHERE id = ?");
                    $pStmt->execute([$pId, $fix['id']]);
                }
            }

            $this->db->commit();

            return [
                'success'  => true,
                'count'    => $inserted + $updated,
                'inserted' => $inserted,
                'updated'  => $updated,
                'skipped'  => $skipped,
                'errors'   => $errors,
                'message'  => "Successfully imported " . ($inserted + $updated) . " accounts ({$inserted} created, {$updated} updated)."
            ];
        } catch (\Throwable $e) {
            if ($this->db->inTransaction()) {
                $this->db->rollBack();
            }
            throw new \RuntimeException('Failed to import chart of accounts: ' . $e->getMessage(), 0, $e);
        }
    }

    /**
     * Export Chart of Accounts to CSV string
     */
    public function exportChartOfAccounts(): string
    {
        $accounts = $this->getChartOfAccounts();
        $idMap = [];
        foreach ($accounts as $a) {
            $idMap[$a['id']] = $a;
        }

        $output = fopen('php://temp', 'r+');
        fputcsv($output, [
            'account_code',
            'name',
            'category',
            'report_group',
            'normal_balance',
            'parent_account_code',
            'description',
            'is_active'
        ]);

        foreach ($accounts as $a) {
            $parentCode = '';
            if (!empty($a['parent_account_id']) && isset($idMap[$a['parent_account_id']])) {
                $parentCode = $idMap[$a['parent_account_id']]['account_code'] ?? '';
            }

            fputcsv($output, [
                $a['account_code'] ?? '',
                $a['name'] ?? '',
                $a['category'] ?? '',
                $a['report_group'] ?? '',
                $a['normal_balance'] ?? '',
                $parentCode,
                $a['description'] ?? '',
                !empty($a['is_active']) ? '1' : '0'
            ]);
        }

        rewind($output);
        $csv = stream_get_contents($output);
        fclose($output);

        return $csv !== false ? $csv : '';
    }

    /**
     * Batch import balanced Journal Vouchers (JV, OR, CDJ) from CSV / structured rows.
     */
    public function importJournals(array $data, ?string $performedBy = null): array
    {
        $rawEntries = $data['entries'] ?? [];
        if (!is_array($rawEntries) || count($rawEntries) === 0) {
            throw new \InvalidArgumentException('At least one balanced journal entry is required to import.');
        }

        $defaultBranchId = isset($data['branch_id']) && $data['branch_id'] !== 'all' ? trim((string)$data['branch_id']) : '';
        $actorName = trim((string)($performedBy ?? $data['performed_by'] ?? 'Accountant'));
        if ($actorName === '') {
            $actorName = 'Accountant';
        }

        // Lookup tables
        $coaRows = $this->getChartOfAccounts();
        $accountByKey = [];
        foreach ($coaRows as $acc) {
            if (!empty($acc['id'])) {
                $accountByKey[strtolower((string)$acc['id'])] = $acc;
            }
            if (!empty($acc['account_code'])) {
                $accountByKey[strtolower(trim((string)$acc['account_code']))] = $acc;
            }
            if (!empty($acc['code'])) {
                $accountByKey[strtolower(trim((string)$acc['code']))] = $acc;
            }
            if (!empty($acc['name'])) {
                $accountByKey[strtolower(trim((string)$acc['name']))] = $acc;
            }
        }

        $periods = $this->db->query("SELECT * FROM accounting_periods")->fetchAll(PDO::FETCH_ASSOC);
        $branches = $this->db->query("SELECT * FROM branches")->fetchAll(PDO::FETCH_ASSOC);
        $members = $this->db->query("SELECT id, member_no, first_name, last_name, branch_id FROM members")->fetchAll(PDO::FETCH_ASSOC);

        $memberByKey = [];
        foreach ($members as $m) {
            if (!empty($m['id'])) {
                $memberByKey[strtolower((string)$m['id'])] = $m;
            }
            if (!empty($m['member_no'])) {
                $memberByKey[strtolower(trim((string)$m['member_no']))] = $m;
            }
        }

        $existingVoucherStmt = $this->db->query("SELECT voucher_number FROM journal_entries WHERE voucher_number IS NOT NULL AND voucher_number != ''");
        $existingVoucherSet = [];
        foreach ($existingVoucherStmt->fetchAll(PDO::FETCH_COLUMN) as $vNo) {
            $existingVoucherSet[strtoupper(trim((string)$vNo))] = true;
        }

        // Inspect optional columns on journal_entries & journal_lines
        $jeCols = [];
        try {
            $colStmt = $this->db->query("SHOW COLUMNS FROM `journal_entries`");
            while ($col = $colStmt->fetch(PDO::FETCH_ASSOC)) {
                $jeCols[strtolower((string)$col['Field'])] = true;
            }
        } catch (\Throwable) {
            $jeCols = [];
        }

        $jlCols = [];
        try {
            $colStmt2 = $this->db->query("SHOW COLUMNS FROM `journal_lines`");
            while ($col = $colStmt2->fetch(PDO::FETCH_ASSOC)) {
                $jlCols[strtolower((string)$col['Field'])] = true;
            }
        } catch (\Throwable) {
            $jlCols = [];
        }

        $isCbuAccount = function (array $acc): bool {
            $code = (string)($acc['account_code'] ?? $acc['code'] ?? '');
            $name = strtolower((string)($acc['name'] ?? ''));
            $group = strtolower((string)($acc['report_group'] ?? ''));
            if (str_starts_with($code, '311') || str_starts_with($code, '312') || $code === '3010' || $code === '3100') {
                return true;
            }
            if (str_contains($name, 'paid-up') || str_contains($name, 'paid up') || str_contains($name, 'cbu')) {
                return true;
            }
            if (str_contains($name, 'share capital') && !str_contains($name, 'unpaid') && !str_contains($name, 'unissued')) {
                return true;
            }
            return str_contains($group, 'paid-up') || str_contains($group, 'share capital');
        };

        $createdEntries = [];
        $errors = [];
        $skipped = 0;

        $customFieldDefinitions = is_array($data['custom_field_definitions'] ?? null) ? $data['custom_field_definitions'] : [];
        $needsCustomFieldStorage = $customFieldDefinitions !== [];
        foreach ($rawEntries as $rawEntry) {
            if (!is_array($rawEntry)) {
                continue;
            }
            if ($this->sanitizeCustomFieldValues($rawEntry['custom_field_values'] ?? []) !== [] || trim((string)($rawEntry['received_from'] ?? '')) !== '') {
                $needsCustomFieldStorage = true;
                break;
            }
        }
        $hasJournalCustomFieldColumn = isset($jeCols['custom_field_values']);
        if ($needsCustomFieldStorage && !$hasJournalCustomFieldColumn) {
            $hasJournalCustomFieldColumn = $this->ensureJournalCustomFieldsColumn();
            if (!$hasJournalCustomFieldColumn) {
                throw new \RuntimeException('Journal custom field values cannot be saved because the journal_entries custom_field_values column is unavailable.');
            }
            $jeCols['custom_field_values'] = true;
        }
        if ($needsCustomFieldStorage) {
            $this->ensureJournalCustomFieldEnumValues();
        }
        $this->db->beginTransaction();

        try {
            foreach ($rawEntries as $idx => $item) {
                $label = !empty($item['voucher_number'])
                    ? 'Voucher ' . (string)$item['voucher_number']
                    : 'Entry #' . ($idx + 1);

                $postingDate = trim((string)($item['posting_date'] ?? ''));
                $dateObj = \DateTimeImmutable::createFromFormat('!Y-m-d', $postingDate);
                if (!$dateObj || $dateObj->format('Y-m-d') !== $postingDate) {
                    $errors[] = "{$label}: Valid posting date (YYYY-MM-DD) is required.";
                    $skipped++;
                    continue;
                }

                $targetPeriod = null;
                foreach ($periods as $p) {
                    if ($postingDate >= (string)$p['start_date'] && $postingDate <= (string)$p['end_date']) {
                        $targetPeriod = $p;
                        break;
                    }
                }
                if ($targetPeriod && strcasecmp((string)($targetPeriod['status'] ?? ''), 'Closed') === 0) {
                    $errors[] = "{$label}: Accounting period \"{$targetPeriod['name']}\" is CLOSED.";
                    $skipped++;
                    continue;
                }

                $desc = trim((string)($item['description'] ?? ''));
                if ($desc === '') {
                    $errors[] = "{$label}: Transaction particulars / description is required.";
                    $skipped++;
                    continue;
                }

                $rawLines = $item['lines'] ?? [];
                if (!is_array($rawLines) || count($rawLines) < 2) {
                    $errors[] = "{$label}: At least 2 journal lines are required.";
                    $skipped++;
                    continue;
                }

                $lineError = null;
                $normalizedLines = [];
                foreach ($rawLines as $li => $l) {
                    $lookup = strtolower(trim((string)($l['account_id'] ?? $l['account_code'] ?? '')));
                    $matchedAcc = $accountByKey[$lookup] ?? null;
                    if (!$matchedAcc) {
                        $missingCode = (string)($l['account_code'] ?? $l['account_id'] ?? 'empty');
                        $lineError = "{$label} (line " . ($li + 1) . "): GL account \"{$missingCode}\" was not found.";
                        break;
                    }

                    $debit = round((float)($l['debit'] ?? 0), 2);
                    $credit = round((float)($l['credit'] ?? 0), 2);
                    if ($debit < 0 || $credit < 0) {
                        $lineError = "{$label} (line " . ($li + 1) . "): Amounts cannot be negative.";
                        break;
                    }
                    if ($debit === 0.0 && $credit === 0.0) {
                        $lineError = "{$label} (line " . ($li + 1) . "): Each line must have a positive debit or credit amount.";
                        break;
                    }

                    $subType = isset($l['subsidiary_type']) && trim((string)$l['subsidiary_type']) !== ''
                        ? trim((string)$l['subsidiary_type'])
                        : null;
                    $subId = isset($l['subsidiary_id']) && trim((string)$l['subsidiary_id']) !== ''
                        ? trim((string)$l['subsidiary_id'])
                        : null;

                    if ($subId !== null && ($subType === null || strcasecmp($subType, 'Member') === 0)) {
                        $memMatch = $memberByKey[strtolower($subId)] ?? null;
                        if ($memMatch) {
                            $subType = 'Member';
                            $subId = (string)$memMatch['id'];
                        }
                    }

                    $normalizedLines[] = [
                        'account'         => $matchedAcc,
                        'debit'           => $debit,
                        'credit'          => $credit,
                        'subsidiary_type' => $subType,
                        'subsidiary_id'   => $subId,
                    ];
                }

                if ($lineError !== null) {
                    $errors[] = $lineError;
                    $skipped++;
                    continue;
                }

                $totalDebit = round(array_sum(array_column($normalizedLines, 'debit')), 2);
                $totalCredit = round(array_sum(array_column($normalizedLines, 'credit')), 2);
                if ($totalDebit <= 0 || abs($totalDebit - $totalCredit) >= 0.01) {
                    $errors[] = sprintf(
                        '%s: Out of balance (Debit %.2f vs Credit %.2f).',
                        $label,
                        $totalDebit,
                        $totalCredit
                    );
                    $skipped++;
                    continue;
                }

                $reqBranchRaw = trim((string)($item['branch_id'] ?? $defaultBranchId));
                $branch = $branches[0] ?? ['id' => 'branch_tar', 'code' => 'TAR'];
                if ($reqBranchRaw !== '') {
                    foreach ($branches as $b) {
                        if (
                            $b['id'] === $reqBranchRaw
                            || strcasecmp((string)($b['code'] ?? ''), $reqBranchRaw) === 0
                            || strcasecmp((string)($b['name'] ?? ''), $reqBranchRaw) === 0
                        ) {
                            $branch = $b;
                            break;
                        }
                    }
                }
                $branchId = (string)($branch['id'] ?? 'branch_tar');
                $branchCode = (string)($branch['code'] ?? 'MAIN');

                $jvNumberInput = trim((string)($item['jv_number'] ?? ''));
                $orNumberInput = trim((string)($item['or_number'] ?? ''));
                $vTypeRaw = strtoupper(trim((string)($item['voucher_type'] ?? ($orNumberInput !== '' && $jvNumberInput === '' ? 'OR' : 'JV'))));
                if (in_array($vTypeRaw, ['CD', 'CDJ', 'CDV'], true)) {
                    $voucherPrefix = 'CD';
                    $defaultRefType = 'CASH_DISBURSEMENT';
                } elseif (in_array($vTypeRaw, ['OR', 'CRJ'], true)) {
                    $voucherPrefix = 'OR';
                    $defaultRefType = 'CASH_RECEIPT';
                } else {
                    $voucherPrefix = 'JV';
                    $defaultRefType = 'JOURNAL_IMPORT';
                }

                $voucherNo = trim((string)($item['voucher_number'] ?? ($jvNumberInput !== '' ? $jvNumberInput : $orNumberInput)));
                if ($voucherNo !== '') {
                    if (isset($existingVoucherSet[strtoupper($voucherNo)])) {
                        $errors[] = "{$label}: Voucher number \"{$voucherNo}\" already exists (skipped duplicate).";
                        $skipped++;
                        continue;
                    }
                } else {
                    $voucherNo = "{$voucherPrefix}-{$branchCode}-" . date('Ymd', strtotime($postingDate)) . '-' . str_pad((string)($idx + 1), 4, '0', STR_PAD_LEFT) . '-' . strtoupper(bin2hex(random_bytes(2)));
                }
                $existingVoucherSet[strtoupper($voucherNo)] = true;

                $customFieldValues = $this->sanitizeCustomFieldValues($item['custom_field_values'] ?? []);
                $receivedFromText = trim((string)($item['received_from'] ?? $customFieldValues['received_from'] ?? ''));
                if ($receivedFromText !== '' && !isset($customFieldValues['received_from'])) {
                    $customFieldValues['received_from'] = $receivedFromText;
                }

                $resolvedMemberId = !empty($item['member_id']) ? trim((string)$item['member_id']) : null;
                $resolvedMemberName = null;
                if ($resolvedMemberId === null) {
                    foreach ($normalizedLines as $nl) {
                        if ($nl['subsidiary_type'] === 'Member' && !empty($nl['subsidiary_id'])) {
                            $resolvedMemberId = (string)$nl['subsidiary_id'];
                            break;
                        }
                    }
                }
                if ($resolvedMemberId !== null) {
                    $memMatch = $memberByKey[strtolower($resolvedMemberId)] ?? null;
                    if ($memMatch) {
                        $resolvedMemberId = (string)$memMatch['id'];
                        $resolvedMemberName = trim(($memMatch['first_name'] ?? '') . ' ' . ($memMatch['last_name'] ?? ''));
                    }
                }

                $refType = !empty($item['reference_type']) ? trim((string)$item['reference_type']) : $defaultRefType;
                $refId = !empty($item['reference_id'])
                    ? trim((string)$item['reference_id'])
                    : ($orNumberInput !== '' ? $orNumberInput : $voucherNo);
                $periodId = $targetPeriod['id'] ?? 'period_current';
                $jvId = 'jv_imp_' . bin2hex(random_bytes(6));

                // Dynamic INSERT matching existing journal_entries schema
                $cols = [
                    'id'             => $jvId,
                    'voucher_number' => $voucherNo,
                    'branch_id'      => $branchId,
                    'posting_date'   => $postingDate,
                    'reference_type' => $refType,
                    'description'    => $desc,
                    'total_debit'    => $totalDebit,
                    'total_credit'   => $totalCredit,
                    'period_id'      => $periodId,
                    'status'         => 'Posted',
                    'created_by'     => $actorName,
                ];
                if (isset($jeCols['voucher_type'])) {
                    $cols['voucher_type'] = $voucherPrefix;
                }
                if (isset($jeCols['reference_id'])) {
                    $cols['reference_id'] = $refId;
                }
                if (isset($jeCols['member_id'])) {
                    $cols['member_id'] = $resolvedMemberId;
                }
                if ($hasJournalCustomFieldColumn) {
                    $cols['custom_field_values'] = json_encode(
                        $customFieldValues,
                        JSON_UNESCAPED_UNICODE
                    );
                }

                $colNames = array_keys($cols);
                $placeholders = array_map(fn($c) => ':' . $c, $colNames);
                $jeSql = 'INSERT INTO journal_entries (' . implode(', ', $colNames) . ') VALUES (' . implode(', ', $placeholders) . ')';
                $jeStmt = $this->db->prepare($jeSql);
                $jeParams = [];
                foreach ($cols as $k => $v) {
                    $jeParams[':' . $k] = $v;
                }
                $jeStmt->execute($jeParams);

                $insertedLines = [];
                $hasBranchOnJl = isset($jlCols['branch_id']);
                $jlSql = $hasBranchOnJl
                    ? 'INSERT INTO journal_lines (id, journal_entry_id, account_id, debit, credit, subsidiary_type, subsidiary_id, branch_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
                    : 'INSERT INTO journal_lines (id, journal_entry_id, account_id, debit, credit, subsidiary_type, subsidiary_id) VALUES (?, ?, ?, ?, ?, ?, ?)';
                $jlStmt = $this->db->prepare($jlSql);

                $memberShareCredits = [];
                foreach ($normalizedLines as $nl) {
                    $jlId = 'jl_' . bin2hex(random_bytes(6));
                    $subType = $nl['subsidiary_type'] ?: ($resolvedMemberId ? 'Member' : null);
                    $subId = $nl['subsidiary_id'] ?: $resolvedMemberId;
                    $params = [$jlId, $jvId, $nl['account']['id'], $nl['debit'], $nl['credit'], $subType, $subId];
                    if ($hasBranchOnJl) {
                        $params[] = $branchId;
                    }
                    $jlStmt->execute($params);

                    $insertedLines[] = [
                        'id'               => $jlId,
                        'journal_entry_id' => $jvId,
                        'account_id'       => $nl['account']['id'],
                        'account_code'     => $nl['account']['account_code'] ?? $nl['account']['code'] ?? '',
                        'account_name'     => $nl['account']['name'] ?? 'Account',
                        'debit'            => $nl['debit'],
                        'credit'           => $nl['credit'],
                        'subsidiary_type'  => $subType,
                        'subsidiary_id'    => $subId,
                    ];

                    if ($nl['credit'] > 0 && $isCbuAccount($nl['account'])) {
                        $targetMemId = ($subType === 'Member' && $subId) ? $subId : $resolvedMemberId;
                        if ($targetMemId) {
                            $memberShareCredits[$targetMemId] = ($memberShareCredits[$targetMemId] ?? 0.0) + $nl['credit'];
                        }
                    }
                }

                // Sync Share Capital (CBU) sub-ledger if member credited 3110/3120
                foreach ($memberShareCredits as $targetMemId => $shareCredit) {
                    if ($shareCredit <= 0) {
                        continue;
                    }
                    $cbuStmt = $this->db->prepare('SELECT * FROM share_capital_accounts WHERE member_id = ? LIMIT 1');
                    $cbuStmt->execute([$targetMemId]);
                    $cbuAcc = $cbuStmt->fetch(PDO::FETCH_ASSOC);
                    if ($cbuAcc) {
                        $parVal = (float)($cbuAcc['par_value'] ?? 100);
                        if ($parVal <= 0) {
                            $parVal = 100.0;
                        }
                        $addedShares = max(1, (int)floor($shareCredit / $parVal));
                        $newPaidShares = (int)($cbuAcc['paid_up_shares'] ?? 0) + $addedShares;
                        $newPaidAmount = round((float)($cbuAcc['paid_up_amount'] ?? 0) + $shareCredit, 2);
                        $newSubShares = max((int)($cbuAcc['subscribed_shares'] ?? 0), $newPaidShares);

                        $updCbu = $this->db->prepare('UPDATE share_capital_accounts SET paid_up_shares = ?, paid_up_amount = ?, subscribed_shares = ?, subscribed_amount = ? WHERE id = ?');
                        $updCbu->execute([$newPaidShares, $newPaidAmount, $newSubShares, $newSubShares * $parVal, $cbuAcc['id']]);

                        $txId = 'sct_imp_' . bin2hex(random_bytes(6));
                        $insTx = $this->db->prepare("
                            INSERT INTO share_capital_transactions (
                                id, share_capital_account_id, share_account_id, member_id,
                                type, transaction_type, shares, amount, balance_after,
                                reference_no, receipt_no, transaction_date, notes, created_at
                            ) VALUES (?, ?, ?, ?, 'PAYMENT', 'PAYMENT', ?, ?, ?, ?, ?, ?, ?, NOW())
                        ");
                        $insTx->execute([
                            $txId,
                            $cbuAcc['id'],
                            $cbuAcc['id'],
                            $targetMemId,
                            $addedShares,
                            $shareCredit,
                            $newPaidAmount,
                            $voucherNo,
                            $voucherNo,
                            $postingDate,
                            "Imported Journal Voucher ({$voucherNo}): Share Capital Contribution"
                        ]);
                    }
                }

            $cols['member_name'] = $resolvedMemberName;
                $cols['_raw_custom_values'] = $customFieldValues;
                $cols['lines'] = $insertedLines;
                $createdEntries[] = $cols;
            }

            if (count($createdEntries) === 0) {
                $this->db->rollBack();
                throw new \InvalidArgumentException($errors[0] ?? 'No valid balanced journal entries could be imported.');
            }

            $allDefinitions = is_array($customFieldDefinitions) ? $customFieldDefinitions : [];
            $knownDefKeys = [];
            foreach ($allDefinitions as $def) {
                if (!is_array($def)) continue;
                $k = trim((string)preg_replace('/[^a-z0-9_]+/i', '_', strtolower((string)($def['field_name'] ?? $def['field_key'] ?? ''))), '_');
                if ($k !== '') $knownDefKeys[$k] = true;
            }
            $ignoredKeys = ['voucher_number', 'voucher_type', 'posting_date', 'date_of_transaction', 'branch_id', 'description', 'particulars', 'member_id', 'reference_id', 'reference_type', 'account_code', 'debit', 'credit', 'subsidiary_id', 'subsidiary_type', 'custom_field_values'];
            foreach ($createdEntries as &$entryRow) {
                $rowCf = $entryRow['_raw_custom_values'] ?? [];
                unset($entryRow['_raw_custom_values']);
                if (!is_array($rowCf)) continue;
                foreach ($rowCf as $rawKey => $rawVal) {
                    if (str_starts_with((string)$rawKey, '__')) continue;
                    $normKey = trim((string)preg_replace('/[^a-z0-9_]+/i', '_', strtolower((string)$rawKey)), '_');
                    if ($normKey === '' || isset($knownDefKeys[$normKey]) || in_array($normKey, $ignoredKeys, true)) continue;
                    $knownDefKeys[$normKey] = true;
                    $allDefinitions[] = [
                        'field_name'  => $normKey,
                        'field_label' => ucwords(str_replace('_', ' ', $normKey)),
                        'field_type'  => is_numeric(str_replace(',', '', (string)$rawVal)) ? 'Number' : 'Text',
                    ];
                }
            }
            unset($entryRow);

            $firstBranchId = isset($createdEntries[0]['branch_id']) ? (string)$createdEntries[0]['branch_id'] : null;
            $newlyCreatedCustomFields = $this->registerJournalImportCustomFields($allDefinitions, $firstBranchId);

            $this->audit->recordAuditTrail(
                'journal_entries',
                ['count' => 0],
                ['imported' => count($createdEntries), 'skipped' => $skipped, 'new_custom_fields' => count($newlyCreatedCustomFields)],
                $actorName,
                'Batch imported ' . count($createdEntries) . ' journal voucher(s)',
                'TRANSACTION'
            );

            $this->db->commit();

            $msg = 'Successfully imported ' . count($createdEntries) . ' balanced journal voucher(s).';
            if (count($newlyCreatedCustomFields) > 0) {
                $msg .= ' Auto-created ' . count($newlyCreatedCustomFields) . ' journal custom field(s).';
            }
            if ($skipped > 0) {
                $msg .= " ({$skipped} skipped)";
            }

            return [
                'count'                   => count($createdEntries),
                'inserted'                => count($createdEntries),
                'skipped'                 => $skipped,
                'errors'                  => $errors,
                'new_custom_fields'       => $newlyCreatedCustomFields,
                'new_custom_fields_count' => count($newlyCreatedCustomFields),
                'data'                    => $createdEntries,
                'message'                 => $msg,
            ];
        } catch (\Throwable $e) {
            if ($this->db->inTransaction()) {
                $this->db->rollBack();
            }
            throw $e;
        }
    }

    private function syncShareCapitalForJournalEntry(
        string $voucherNo,
        array $lines,
        ?string $memberId,
        string $postingDate,
        ?string $branchId
    ): void {
        $contributions = [];
        $shareCapitalAccounts = [];

        foreach ($lines as $line) {
            $credit = round((float)($line['credit'] ?? 0), 2);
            if ($credit <= 0) {
                continue;
            }

            $accountId = trim((string)($line['account_id'] ?? ''));
            if ($accountId === '') {
                continue;
            }

            if (!array_key_exists($accountId, $shareCapitalAccounts)) {
                $shareCapitalAccounts[$accountId] = $this->isShareCapitalAccount($accountId);
            }
            if (!$shareCapitalAccounts[$accountId]) {
                continue;
            }

            $lineMemberId = $line['subsidiary_id'] ?? null;
            $targetMemberId = is_scalar($lineMemberId) && trim((string)$lineMemberId) !== ''
                ? trim((string)$lineMemberId)
                : trim((string)$memberId);
            if ($targetMemberId === '') {
                continue;
            }

            $contributions[$targetMemberId] = round(
                ($contributions[$targetMemberId] ?? 0.0) + $credit,
                2
            );
        }

        $generatedReceiptPrefix = 'JSC-' . substr(hash('sha256', $voucherNo), 0, 12) . '-%';
        $transactionStmt = $this->db->prepare("
            SELECT *
            FROM share_capital_transactions
            WHERE type = 'PAYMENT'
              AND (receipt_no = :receipt_no OR receipt_no LIKE :generated_receipt_prefix)
            FOR UPDATE
        ");
        $transactionStmt->execute([
            'receipt_no' => $voucherNo,
            'generated_receipt_prefix' => $generatedReceiptPrefix,
        ]);
        $existingTransactions = $transactionStmt->fetchAll(PDO::FETCH_ASSOC);
        $existingTransactionsByMember = [];

        foreach ($existingTransactions as $transaction) {
            $transactionMemberId = (string)$transaction['member_id'];
            if (!isset($existingTransactionsByMember[$transactionMemberId])) {
                $existingTransactionsByMember[$transactionMemberId] = $transaction;
            }

            $accountStmt = $this->db->prepare(
                'SELECT * FROM share_capital_accounts WHERE id = ? LIMIT 1 FOR UPDATE'
            );
            $accountStmt->execute([$transaction['share_account_id']]);
            $account = $accountStmt->fetch(PDO::FETCH_ASSOC);
            if (!$account) {
                throw new \RuntimeException(
                    'Share capital account not found for journal transaction ' . $transaction['id'] . '.'
                );
            }

            $parValue = (float)($account['par_value'] ?? 100);
            if ($parValue <= 0) {
                $parValue = 100.0;
            }
            $paidShares = max(
                0,
                (int)($account['paid_up_shares'] ?? 0) - (int)($transaction['shares'] ?? 0)
            );
            $paidAmount = max(
                0.0,
                round((float)($account['paid_up_amount'] ?? 0) - (float)($transaction['amount'] ?? 0), 2)
            );
            $subscribedShares = max((int)($account['subscribed_shares'] ?? 0), $paidShares);
            $subscribedAmount = max(
                (float)($account['subscribed_amount'] ?? 0),
                $subscribedShares * $parValue
            );

            $updateAccount = $this->db->prepare("
                UPDATE share_capital_accounts
                SET paid_up_shares = ?,
                    paid_up_amount = ?,
                    subscribed_shares = ?,
                    subscribed_amount = ?
                WHERE id = ?
            ");
            $updateAccount->execute([
                $paidShares,
                $paidAmount,
                $subscribedShares,
                $subscribedAmount,
                $account['id'],
            ]);
        }

        $retainedTransactionIds = [];
        foreach (array_intersect_key($existingTransactionsByMember, $contributions) as $transaction) {
            $retainedTransactionIds[(string)$transaction['id']] = true;
        }

        if ($existingTransactions !== []) {
            $deleteTransaction = $this->db->prepare(
                'DELETE FROM share_capital_transactions WHERE id = ?'
            );
            foreach ($existingTransactions as $transaction) {
                if (!isset($retainedTransactionIds[(string)$transaction['id']])) {
                    $deleteTransaction->execute([$transaction['id']]);
                }
            }
        }

        $insertTransaction = $this->db->prepare("
            INSERT INTO share_capital_transactions (
                id, receipt_no, share_account_id, member_id,
                type, shares, amount, transaction_date, cash_account_id,
                created_at, branch_id
            ) VALUES (?, ?, ?, ?, 'PAYMENT', ?, ?, ?, ?, NOW(), ?)
        ");
        $updateTransaction = $this->db->prepare("
            UPDATE share_capital_transactions
            SET receipt_no = ?,
                share_account_id = ?,
                member_id = ?,
                type = 'PAYMENT',
                shares = ?,
                amount = ?,
                transaction_date = ?,
                cash_account_id = ?,
                branch_id = ?
            WHERE id = ?
        ");

        foreach ($contributions as $targetMemberId => $amount) {
            $existingTransaction = $existingTransactionsByMember[$targetMemberId] ?? null;
            $accountStmt = $existingTransaction
                ? $this->db->prepare('SELECT * FROM share_capital_accounts WHERE id = ? LIMIT 1 FOR UPDATE')
                : $this->db->prepare('SELECT * FROM share_capital_accounts WHERE member_id = ? LIMIT 1 FOR UPDATE');
            $accountStmt->execute([
                $existingTransaction['share_account_id'] ?? $targetMemberId,
            ]);
            $account = $accountStmt->fetch(PDO::FETCH_ASSOC);

            $parValue = (float)($account['par_value'] ?? 100);
            if ($parValue <= 0) {
                $parValue = 100.0;
            }
            $addedShares = max(1, (int)floor($amount / $parValue));

            if (!$account) {
                $accountId = 'cbu_' . bin2hex(random_bytes(6));
                $accountNumber = 'CBU-' . date('Y') . '-' . str_pad(
                    (string)mt_rand(1, 99999),
                    5,
                    '0',
                    STR_PAD_LEFT
                );
                $subscribedShares = max(100, $addedShares);
                $insertAccount = $this->db->prepare("
                    INSERT INTO share_capital_accounts (
                        id, account_number, member_id, branch_id,
                        subscribed_shares, subscribed_amount, paid_up_shares,
                        paid_up_amount, status, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Active', NOW())
                ");
                $insertAccount->execute([
                    $accountId,
                    $accountNumber,
                    $targetMemberId,
                    $branchId,
                    $subscribedShares,
                    $subscribedShares * $parValue,
                    $addedShares,
                    $amount,
                ]);
            } else {
                $accountId = (string)$account['id'];
                $paidShares = (int)($account['paid_up_shares'] ?? 0) + $addedShares;
                $paidAmount = round((float)($account['paid_up_amount'] ?? 0) + $amount, 2);
                $subscribedShares = max((int)($account['subscribed_shares'] ?? 0), $paidShares);
                $updateAccount = $this->db->prepare("
                    UPDATE share_capital_accounts
                    SET paid_up_shares = ?,
                        paid_up_amount = ?,
                        subscribed_shares = ?,
                        subscribed_amount = ?
                    WHERE id = ?
                ");
                $updateAccount->execute([
                    $paidShares,
                    $paidAmount,
                    $subscribedShares,
                    $subscribedShares * $parValue,
                    $accountId,
                ]);
            }

            $transactionId = $existingTransaction['id'] ?? ('sct_' . bin2hex(random_bytes(6)));
            $receiptNo = count($contributions) === 1
                ? $voucherNo
                : 'JSC-' . substr(hash('sha256', $voucherNo), 0, 12)
                    . '-' . substr(hash('sha256', $targetMemberId), 0, 12);

            $transactionParams = [
                $receiptNo,
                $accountId,
                $targetMemberId,
                $addedShares,
                $amount,
                $postingDate,
                $existingTransaction['cash_account_id'] ?? null,
                $branchId,
            ];
            if ($existingTransaction) {
                $updateTransaction->execute([...$transactionParams, $transactionId]);
            } else {
                $insertTransaction->execute([
                    $transactionId,
                    ...$transactionParams,
                ]);
            }
        }
    }

    private function isShareCapitalAccount(string $accountId): bool
    {
        if (in_array($accountId, ['acc_3110', '3110', 'acc_3120', '3120', 'acc_3010', '3010', 'acc_3100', '3100'], true)) {
            return true;
        }

        $statement = $this->db->prepare("
            SELECT account_code, name, report_group
            FROM chart_of_accounts
            WHERE id = ? OR account_code = ?
            LIMIT 1
        ");
        $statement->execute([$accountId, $accountId]);
        $account = $statement->fetch(PDO::FETCH_ASSOC);
        if (!$account) {
            return false;
        }

        $code = (string)($account['account_code'] ?? '');
        $name = strtolower((string)($account['name'] ?? ''));
        $group = strtolower((string)($account['report_group'] ?? ''));

        return str_starts_with($code, '311')
            || str_starts_with($code, '312')
            || str_contains($name, 'paid-up')
            || str_contains($name, 'paid up')
            || str_contains($name, 'cbu')
            || str_contains($group, 'paid-up');
    }
}
