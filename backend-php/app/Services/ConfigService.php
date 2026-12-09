<?php

declare(strict_types=1);

namespace App\Services;

use App\Core\BranchScope;
use App\Core\AuditLogger;
use PDO;

class ConfigService
{
    public string $coopId = '';
    public function __construct(private PDO $db) {}

    /**
     * Fetch complete configuration bundle matching frontend initialization
     */
    public function getAllConfig(?string $coop_id = null): array
    {
        if($coop_id != null){
            $this->coopId = $coop_id;
        }
        return [
            'cooperatives'                  => $this->fetchAll('cooperatives'),
            'branches'                      => $this->fetchAll('branches'),
            'system_settings'               => $this->fetchAll('system_settings'),
            'feature_toggles'               => $this->fetchAll('feature_toggles'),
            'chart_of_accounts'             => $this->fetchAll('chart_of_accounts'),
            'accounting_mappings'           => $this->fetchAll('accounting_mappings'),
            'accounting_periods'            => $this->fetchAll('accounting_periods'),
            'numbering_formats'             => $this->fetchAll('numbering_formats'),
            'approval_workflows'            => $this->fetchAll('approval_workflows'),
            'approval_rules'                => $this->fetchAll('approval_rules'),
            'custom_fields'                 => $this->getCustomFields(null, $coop_id,null),
            'member_types'                  => $this->fetchAll('member_types'),
            'loan_products'                 => $this->fetchAll('loan_products'),
            'loan_product_versions'         => $this->fetchAll('loan_product_versions'),
            'savings_products'              => $this->fetchAll('savings_products'),
            'share_capital_settings'        => $this->fetchAll('share_capital_settings'),
            'cash_accounts'                 => $this->fetchAll('cash_accounts'),
            'fees'                          => $this->fetchAll('fees'),
            'penalty_rules'                 => $this->fetchAll('penalty_rules'),
            'payment_allocation_rules'      => $this->fetchAll('payment_allocation_rules'),
            'payment_frequencies'           => $this->fetchAll('payment_frequencies'),
            'document_requirements'         => $this->fetchAll('document_requirements'),
            'transaction_types'             => $this->fetchAll('transaction_types'),
            'user_roles'                    => $this->fetchAll('user_roles'),
            'users'                         => $this->fetchAll('users'),
            'configuration_audit_trails'    => $this->fetchAll('configuration_audit_trails')
        ];
    }

    

    private function fetchAll(string $table): array
    {
        try {
            $branchId = $this->currentBranchId();
            $sql = "SELECT * FROM `{$table}`";
            $params = [];

            if ($branchId !== null && $this->tableHasBranchId($table)) {
                $sql .= ' WHERE `branch_id` = :branch_id';
                $params[':branch_id'] = $branchId;
            }

            $stmt = $this->db->prepare($sql);
            $stmt->execute($params);
            return $stmt->fetchAll(PDO::FETCH_ASSOC);
        } catch (\PDOException $e) {
            return [];
        }
    }

    private function currentBranchId(): ?string
    {
        return BranchScope::currentBranchId();
    }

    private function tableHasBranchId(string $table): bool
    {
        try {
            $stmt = $this->db->prepare('DESCRIBE `' . $table . '`');
            $stmt->execute();
            $columns = $stmt->fetchAll(PDO::FETCH_COLUMN);
            return in_array('branch_id', $columns, true);
        } catch (\PDOException $e) {
            return false;
        }
    }

    public function getBranches(): array
    {
        return $this->fetchAll('branches');
    }

    public function saveBranch(array $data): array
    {
        $stmt = $this->db->prepare("SELECT 1 FROM branches WHERE code = :code LIMIT 1");
        $stmt->execute(['code' => $data['code']]);
        $result = $stmt->fetch(PDO::FETCH_ASSOC);

        if ($result && !isset($data['id'])) {
            throw new \RuntimeException("Branch code '{$data['code']}' already exists.");
        }

        $id = $data['id'] ?? ('br_' . bin2hex(random_bytes(4)));
        $sql = "
            INSERT INTO branches (id, coop_id, code, name, address, contact_number, manager_name, is_main_branch, active)
            VALUES (:id, :coop_id, :code, :name, :address, :contact_number, :manager_name, :is_main_branch, :active)
            ON DUPLICATE KEY UPDATE
                code = VALUES(code),
                coop_id = VALUES(coop_id),
                name = VALUES(name),
                address = VALUES(address),
                contact_number = VALUES(contact_number),
                manager_name = VALUES(manager_name),
                active = VALUES(active)
        ";

        $stmt = $this->db->prepare($sql);
        $stmt->execute([
            'id'             => $id,
            'coop_id'           => $data['coop_id'],
            'code'           => $data['code'],
            'name'           => $data['name'],
            'address'        => $data['address'] ?? '',
            'contact_number' => $data['contact_number'] ?? null,
            'manager_name'   => $data['manager_name'] ?? null,
            'is_main_branch' => !empty($data['is_main_branch']) ? 1 : 0,
            'active'         => isset($data['active']) ? (int)$data['active'] : 1
        ]);

        $res = $this->db->prepare("SELECT * FROM branches WHERE id = ?");
        $res->execute([$id]);
        return $res->fetch(PDO::FETCH_ASSOC) ?: [];
    }

    public function deleteBranch(string $id): bool
    {
        return $this->db->prepare('DELETE FROM branches WHERE id = ?')->execute([$id]);
    }

    public function getFee(string $id): ?array
    {
        $stmt = $this->db->prepare("SELECT * FROM fees WHERE id = ?");
        $stmt->execute([$id]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        if (!$row) return null;
        return array_merge($row, [
            'fixed_amount' => (float)($row['amount'] ?? 0),
            'percentage' => (float)($row['percentage'] ?? ($row['calculation_type'] === 'Percentage' ? $row['amount'] : 0)),
            'rate' => (float)($row['percentage'] ?? ($row['calculation_type'] === 'Percentage' ? $row['amount'] : 0)),
            'applicable_module' => $row['applies_to'] ?? 'Loans',
            'accounting_account_id' => $row['gl_account_id'] ?? null,
            'active' => (bool)($row['active'] ?? true)
        ]);
    }

    public function deleteFee(string $id): bool
    {
        $stmt = $this->db->prepare("DELETE FROM fees WHERE id = ?");
        return $stmt->execute([$id]);
    }

    public function getLoanProducts(): array
    {
        return $this->fetchAll('loan_products');
    }

    public function getSavingsProducts(): array
    {
        return $this->fetchAll('savings_products');
    }

    public function getSystemSettings(): array
    {
        return $this->fetchAll('system_settings');
    }

    public function getFeatureToggles(): array
    {
        return $this->fetchAll('feature_toggles');
    }

    public function updateFeatureToggle(string $featureKey, bool $enabled): bool
    {
        $stmt = $this->db->prepare("UPDATE feature_toggles SET enabled = ? WHERE feature_key = ?");
        return $stmt->execute([$enabled ? 1 : 0, $featureKey]);
    }

    public function saveFeatureToggle(array $data): array
    {
        $ownsTransaction = !$this->db->inTransaction();
        if ($ownsTransaction) {
            $this->db->beginTransaction();
        }

        try {
            $stmt = $this->db->prepare(
                'SELECT * FROM feature_toggles WHERE feature_key = :feature_key LIMIT 1'
            );
            $stmt->execute([':feature_key' => $data['key']]);
            $previous = $stmt->fetch(PDO::FETCH_ASSOC) ?: null;

            $enabled = $data['enabled'] ? 1 : 0;
            $name = $data['name'] ?? $previous['name'] ?? $data['key'];
            $description = $data['description'] ?? $previous['description'] ?? null;

            if ($previous === null) {
                $stmt = $this->db->prepare(
                    'INSERT INTO feature_toggles (id, feature_key, name, description, enabled)'
                    . ' VALUES (:id, :feature_key, :name, :description, :enabled)'
                );
                $stmt->execute([
                    ':id' => 'feat_' . bin2hex(random_bytes(6)),
                    ':feature_key' => $data['key'],
                    ':name' => $name,
                    ':description' => $description,
                    ':enabled' => $enabled,
                ]);
            } else {
                $stmt = $this->db->prepare(
                    'UPDATE feature_toggles'
                    . ' SET name = :name, description = :description, enabled = :enabled'
                    . ' WHERE feature_key = :feature_key'
                );
                $stmt->execute([
                    ':name' => $name,
                    ':description' => $description,
                    ':enabled' => $enabled,
                    ':feature_key' => $data['key'],
                ]);
            }

            $saved = [
                'feature_key' => $data['key'],
                'name' => $name,
                'description' => $description,
                'enabled' => $data['enabled'],
            ];
            (new AuditLogger($this->db))->recordAuditTrail(
                'Feature toggle: ' . $data['key'],
                $previous,
                $saved,
                $data['changed_by'],
                $data['reason'],
                $previous === null ? 'CREATE' : 'UPDATE'
            );

            if ($ownsTransaction) {
                $this->db->commit();
            }

            return $saved;
        } catch (\Throwable $exception) {
            if ($ownsTransaction && $this->db->inTransaction()) {
                $this->db->rollBack();
            }
            throw $exception;
        }
    }

    public function getAuditTrails() : array 
    {
        // return $this->fetchAll('configuration_audit_trails'); 
        return $this->fetchAllWithOperator('configuration_audit_trails'); 
    }
    public function fetchAllWithOperator(string $table): array
    {
        try {
            $branchId = $this->currentBranchId();

            $sql = "SELECT cf.*, u.username as changed_by
                    FROM `{$table}` cf
                    LEFT JOIN `users` u ON cf.changed_by = u.id";

            $params = [];

            if ($branchId !== null && $this->tableHasBranchId($table)) {
                $sql .= ' WHERE cf.branch_id = :branch_id';
                $params[':branch_id'] = $branchId;
            }

            $stmt = $this->db->prepare($sql);
            $stmt->execute($params);

            return $stmt->fetchAll(PDO::FETCH_ASSOC);

        } catch (\PDOException $e) {
            return [];
        }
    }



    public function deleteLoanProduct(string $id): bool
    {
        return $this->db->prepare("DELETE FROM loan_products WHERE id = ?")->execute([$id]);
    }

    public function exportLoanProducts(): string
    {
        $products = $this->getLoanProducts();
        $fp = fopen('php://temp', 'r+');

        $headers = [
            'code',
            'name',
            'description',
            'min_amount',
            'max_amount',
            'min_term_months',
            'max_term_months',
            'default_term_months',
            'annual_interest_rate',
            'interest_calculation_method',
            'payment_frequency',
            'grace_period_days',
            'processing_fee_percentage',
            'service_fee_fixed',
            'other_fee',
            'penalty_rate_percentage',
            'collateral_required',
            'guarantor_required',
            'required_documents',
            'gl_receivable_account_id',
            'gl_interest_income_account_id',
            'effective_from',
            'effective_until',
            'active',
            'branch_id'
        ];
        fputcsv($fp, $headers);

        foreach ($products as $p) {
            $docs = $p['required_documents'] ?? '';
            if (is_string($docs) && ($decoded = json_decode($docs, true)) && is_array($decoded)) {
                $docs = implode('; ', $decoded);
            } elseif (is_array($docs)) {
                $docs = implode('; ', $docs);
            }

            fputcsv($fp, [
                $p['code'] ?? '',
                $p['name'] ?? '',
                $p['description'] ?? '',
                $p['min_amount'] ?? 5000,
                $p['max_amount'] ?? 500000,
                $p['min_term_months'] ?? 1,
                $p['max_term_months'] ?? 60,
                $p['default_term_months'] ?? 12,
                $p['annual_interest_rate'] ?? 6.0,
                $p['interest_calculation_method'] ?? 'Diminishing Balance',
                $p['payment_frequency'] ?? 'Monthly',
                $p['grace_period_days'] ?? 0,
                $p['processing_fee_percentage'] ?? 0,
                $p['service_fee_fixed'] ?? 0,
                $p['other_fee'] ?? 0,
                $p['penalty_rate_percentage'] ?? 2.0,
                !empty($p['collateral_required']) ? 1 : 0,
                !empty($p['guarantor_required']) ? 1 : 0,
                $docs,
                $p['gl_receivable_account_id'] ?? $p['debit_account_id'] ?? 'acc_1210',
                $p['gl_interest_income_account_id'] ?? 'acc_4110',
                $p['effective_from'] ?? '',
                $p['effective_until'] ?? '',
                isset($p['active']) ? (int)(bool)$p['active'] : 1,
                $p['branch_id'] ?? ''
            ]);
        }

        rewind($fp);
        $csv = stream_get_contents($fp);
        fclose($fp);
        return $csv ?: '';
    }

    public function importLoanProducts(array $data): array
    {
        $items = $data['loan_products'] ?? [];
        $csvText = $data['csv_text'] ?? null;
        $mode = $data['mode'] ?? 'upsert';

        if (empty($items) && !empty($csvText)) {
            $lines = preg_split('/\r\n|\r|\n/', trim($csvText));
            if (count($lines) >= 2) {
                $headers = str_getcsv(array_shift($lines));
                $normHeaders = array_map(fn($h) => strtolower(trim(preg_replace('/[\s\-_]+/', '_', $h))), $headers);

                foreach ($lines as $line) {
                    if (!trim($line)) continue;
                    $row = str_getcsv($line);
                    $item = [];
                    foreach ($normHeaders as $idx => $header) {
                        $item[$header] = $row[$idx] ?? '';
                    }
                    if (!empty($item['code']) || !empty($item['name'])) {
                        $items[] = $item;
                    }
                }
            }
        }

        if (empty($items)) {
            throw new \InvalidArgumentException('No valid loan products to import.');
        }

        $inserted = 0;
        $updated = 0;
        $skipped = 0;

        $this->db->beginTransaction();
        try {
            foreach ($items as $item) {
                $code = trim((string)($item['code'] ?? ''));
                $name = trim((string)($item['name'] ?? ''));
                if (!$code || !$name) {
                    $skipped++;
                    continue;
                }

                $stmt = $this->db->prepare("SELECT * FROM loan_products WHERE LOWER(code) = LOWER(?) LIMIT 1");
                $stmt->execute([$code]);
                $existing = $stmt->fetch(PDO::FETCH_ASSOC);

                if ($existing && $mode === 'insert') {
                    $skipped++;
                    continue;
                }

                $docs = $item['required_documents'] ?? ['Valid Government ID'];
                if (is_string($docs)) {
                    $docs = array_filter(array_map('trim', preg_split('/[;,]/', $docs)));
                }

                $payload = [
                    'code' => $code,
                    'name' => $name,
                    'description' => $item['description'] ?? '',
                    'min_amount' => (float)($item['min_amount'] ?? 5000),
                    'max_amount' => (float)($item['max_amount'] ?? 500000),
                    'min_term_months' => (int)($item['min_term_months'] ?? 1),
                    'max_term_months' => (int)($item['max_term_months'] ?? 60),
                    'default_term_months' => (int)($item['default_term_months'] ?? 12),
                    'annual_interest_rate' => (float)($item['annual_interest_rate'] ?? 6.0),
                    'interest_calculation_method' => strtolower(trim((string)($item['interest_calculation_method'] ?? ''))) === 'pmt'
                        ? 'PMT'
                        : ($item['interest_calculation_method'] ?? 'Diminishing Balance'),
                    'payment_frequency' => $item['payment_frequency'] ?? 'Monthly',
                    'grace_period_days' => (int)($item['grace_period_days'] ?? 0),
                    'processing_fee_percentage' => (float)($item['processing_fee_percentage'] ?? 0),
                    'service_fee_fixed' => (float)($item['service_fee_fixed'] ?? 0),
                    'other_fee' => (float)($item['other_fee'] ?? 0),
                    'penalty_rate_percentage' => (float)($item['penalty_rate_percentage'] ?? 2.0),
                    'collateral_required' => !empty($item['collateral_required']) ? 1 : 0,
                    'guarantor_required' => !empty($item['guarantor_required']) ? 1 : 0,
                    'required_documents' => $docs,
                    'gl_receivable_account_id' => $item['gl_receivable_account_id'] ?? 'acc_1210',
                    'debit_account_id' => $item['gl_receivable_account_id'] ?? 'acc_1210',
                    'gl_interest_income_account_id' => $item['gl_interest_income_account_id'] ?? 'acc_4110',
                    'effective_from' => $item['effective_from'] ?? date('Y-m-d'),
                    'effective_until' => !empty($item['effective_until']) ? $item['effective_until'] : null,
                    'active' => isset($item['active']) ? (int)(bool)$item['active'] : 1,
                    'branch_id' => $item['branch_id'] ?? ($existing['branch_id'] ?? null)
                ];

                if ($existing) {
                    $payload['id'] = $existing['id'];
                    $payload['version'] = (int)($existing['version'] ?? 1) + 1;
                    $this->saveLoanProduct($payload);
                    $updated++;
                } else {
                    $payload['id'] = 'lp_' . bin2hex(random_bytes(4));
                    $payload['version'] = 1;
                    $this->saveLoanProduct($payload);
                    $inserted++;
                }
            }
            $this->db->commit();
        } catch (\Throwable $e) {
            $this->db->rollBack();
            throw $e;
        }

        return [
            'count' => count($items),
            'inserted' => $inserted,
            'updated' => $updated,
            'skipped' => $skipped
        ];
    }
    //
    public function saveSavingsProduct(array $data): array
    {
        $id = $data['id'] ?? ('sp_' . bin2hex(random_bytes(4)));
        $sql = "
            INSERT INTO savings_products (
                id, code, name, min_balance_to_earn_interest, annual_interest_rate,
                interest_calculation_method, min_opening_deposit, maintaining_balance,
                gl_liability_account_id, gl_interest_expense_account_id, active
            ) VALUES (
                :id, :code, :name, :min_balance_to_earn_interest, :annual_interest_rate,
                :interest_calculation_method, :min_opening_deposit, :maintaining_balance,
                :gl_liability_account_id, :gl_interest_expense_account_id, :active
            )
            ON DUPLICATE KEY UPDATE
                name = VALUES(name),
                min_balance_to_earn_interest = VALUES(min_balance_to_earn_interest),
                annual_interest_rate = VALUES(annual_interest_rate),
                interest_calculation_method = VALUES(interest_calculation_method),
                min_opening_deposit = VALUES(min_opening_deposit),
                maintaining_balance = VALUES(maintaining_balance),
                gl_liability_account_id = VALUES(gl_liability_account_id),
                gl_interest_expense_account_id = VALUES(gl_interest_expense_account_id),
                active = VALUES(active)
        ";
        $stmt = $this->db->prepare($sql);
        $stmt->execute([
            'id'                       => $id,
            'code'                     => $data['code'] ?? ('SP-' . mt_rand(100, 999)),
            'name'                     => $data['name'],
            'min_balance_to_earn_interest' => (float)($data['min_balance_to_earn_interest'] ?? 1000),
            'annual_interest_rate'         => (float)($data['annual_interest_rate'] ?? 2),
            'interest_calculation_method' => $data['interest_calculation_method'] ?? 'Average Daily Balance',
            'min_opening_deposit'          => (float)($data['min_opening_deposit'] ?? 500),
            'maintaining_balance'          => (float)($data['maintaining_balance'] ?? 500),
            'gl_liability_account_id'      => $data['gl_liability_account_id'] ?? '',
            'gl_interest_expense_account_id' => $data['gl_interest_expense_account_id'] ?? '',
            'active'                       => isset($data['active']) ? (int)(bool)$data['active'] : 1
        ]);
        $saved = $this->db->prepare('SELECT * FROM savings_products WHERE id = ?');
        $saved->execute([$id]);
        return $saved->fetch(PDO::FETCH_ASSOC) ?: array_merge(['id' => $id], $data);
    }


    public function deleteSavingsProduct(string $id): bool
    {
        return $this->db->prepare("DELETE FROM savings_products WHERE id = ?")->execute([$id]);
    }

    public function getFees(): array
    {
        return $this->fetchAll('fees');
    }

    public function saveFee(array $data): array
    {
        $id = $data['id'] ?? ('fee_' . bin2hex(random_bytes(4)));

        $code = !empty($data['code'])
            ? $data['code']
            : ('FEE-' . mt_rand(100, 999));

        $sql = "
        INSERT INTO fees (
            id,
            code,
            name,
            calculation_type,
            amount,
            applies_to,
            percentage,
            gl_account_id,
            active,
            branch_id
        )
        VALUES (
            :id,
            :code,
            :name,
            :calculation_type,
            :amount,
            :applies_to,
            :percentage,
            :gl_account_id,
            :active,
            :branch_id
        )
        ON DUPLICATE KEY UPDATE
            code = VALUES(code),
            name = VALUES(name),
            calculation_type = VALUES(calculation_type),
            amount = VALUES(amount),
            applies_to = VALUES(applies_to),
            percentage = VALUES(percentage),
            gl_account_id = VALUES(gl_account_id),
            active = VALUES(active)
    ";

        $stmt = $this->db->prepare($sql);

        $stmt->execute([
            'id' => $id,
            'code' => $code,
            'name' => $data['name'],
            'calculation_type' => $data['calculation_type'] ?? 'Fixed',
            'amount' => (float) (
                $data['amount']
                ?? $data['fixed_amount']
                ?? 0
            ),
            'applies_to' => $data['applicable_module'] ?? 'loan',
            'gl_account_id' => $data['gl_account_id'] ?? null,
            'percentage' => (float) ($data['percentage'] ?? 0),
            'active' => isset($data['active'])
                ? (int) $data['active']
                : 1,
            'branch_id' => $data['branch_id']
        ]);

        return array_merge([
            'id' => $id,
            'code' => $code,
        ], $data);
    }

    public function updateSystemSettings(array $data): bool
    {
        foreach ($data as $key => $val) {
            $stmt = $this->db->prepare("
                INSERT INTO system_settings (id, `key`, `value`)
                VALUES (:id, :key, :value)
                ON DUPLICATE KEY UPDATE `value` = VALUES(`value`)
            ");
            $stmt->execute([
                'id'    => 'set_' . preg_replace('/[^a-zA-Z0-9_]/', '', $key),
                'key'   => $key,
                'value' => is_string($val) ? $val : json_encode($val)
            ]);
        }
        return true;
    }

    public function getApprovalRules(): array
    {
        return $this->fetchAll('approval_rules');
    }

    public function saveApprovalRule(array $data): array
    {
        $id = $data['id'] ?? ('ar_' . bin2hex(random_bytes(4)));
        $sql = "
            INSERT INTO approval_rules (id, workflow_id, level_name, `order`, required_role, minimum_amount, maximum_amount, required_approvals, active)
            VALUES (:id, :workflow_id, :level_name, :rule_order, :required_role, :minimum_amount, :maximum_amount, :required_approvals, :active)
            ON DUPLICATE KEY UPDATE
                workflow_id = VALUES(workflow_id),
                level_name = VALUES(level_name),
                `order` = VALUES(`order`),
                required_role = VALUES(required_role),
                minimum_amount = VALUES(minimum_amount),
                maximum_amount = VALUES(maximum_amount),
                required_approvals = VALUES(required_approvals),
                active = VALUES(active)
        ";
        $stmt = $this->db->prepare($sql);
        $stmt->execute([
            'id'            => $id,
            'workflow_id'   => $data['workflow_id'] ?? 'wf_loan_origination',
            'level_name'    => $data['level_name'] ?? 'Approval Level',
            'rule_order'    => (int)($data['order'] ?? $data['step_order'] ?? 1),
            'required_role' => $data['required_role'] ?? 'Loan Officer',
            'minimum_amount' => (float)($data['minimum_amount'] ?? $data['min_amount'] ?? 0),
            'maximum_amount' => (float)($data['maximum_amount'] ?? $data['max_amount'] ?? 1000000),
            'required_approvals' => (int)($data['required_approvals'] ?? 1),
            'active' => isset($data['active']) ? (int)(bool)$data['active'] : 1
        ]);
        $saved = $this->db->prepare('SELECT * FROM approval_rules WHERE id = ?');
        $saved->execute([$id]);
        return $saved->fetch(PDO::FETCH_ASSOC) ?: array_merge(['id' => $id], $data);
    }

    public function deleteApprovalRule(string $id): bool
    {
        return $this->db->prepare('DELETE FROM approval_rules WHERE id = ?')->execute([$id]);
    }

    public function getApprovalWorkflows(): array
    {
        return $this->fetchAll('approval_workflows');
    }

    private function normalizeCustomFieldRow(array $row): array
    {
       
        $entityRaw = trim((string)($row['entity_type'] ?? $row['entity'] ?? 'Member'));
        if (strcasecmp($entityRaw, 'journalentry') === 0 || strcasecmp($entityRaw, 'journal_entry') === 0) {
            $entity = 'Journals';
        } elseif (strcasecmp($entityRaw, 'loan') === 0) {
            $entity = 'Loan';
        } elseif (strcasecmp($entityRaw, 'user') === 0) {
            $entity = 'User';
        } else {
            $entity = strcasecmp($entityRaw, 'member') === 0 || $entityRaw === '' ? 'Member' : $entityRaw;
        }

        $fieldKey = (string)($row['field_key'] ?? $row['field_name'] ?? '');
        $fieldLabel = (string)($row['label'] ?? $row['field_label'] ?? '');
        $isRequired = !empty($row['is_required'] ?? $row['required']);
        $rawOptions = $row['options'] ?? [];
        if (is_string($rawOptions)) {
            $trimmed = trim($rawOptions);
            if ($trimmed === '') {
                $options = [];
            } else {
                $decoded = json_decode($trimmed, true);
                $options = is_array($decoded)
                    ? array_values(array_map('strval', $decoded))
                    : array_values(array_filter(array_map('trim', explode(',', $trimmed))));
            }
        } elseif (is_array($rawOptions)) {
            $options = array_values(array_map('strval', $rawOptions));
        } else {
            $options = [];
        }

        return array_merge($row, [
            'entity'        => $entity,
            'entity_type'   => $entity,
            'field_key'     => $fieldKey,
            'field_name'    => $fieldKey,
            'label'         => $fieldLabel,
            'field_label'   => $fieldLabel,
            'field_type'    => (string)($row['field_type'] ?? 'Text'),
            'options'       => $options,
            'is_required'   => $isRequired,
            'required'      => $isRequired,
            'active'        => isset($row['active']) ? (bool)$row['active'] : true,
            'display_order' => (int)($row['display_order'] ?? 0),
        ]);
    }

    private function normalizeCustomFieldEntityInput(?string $entity): string
    {
        $raw = trim((string)($entity ?? ''));
        if ($raw === '' || strcasecmp($raw, 'member') === 0) {
            return 'Member';
        }
        if (strcasecmp($raw, 'journalentry') === 0 || strcasecmp($raw, 'journal_entry') === 0 || strcasecmp($raw, 'journal') === 0) {
            return 'Journals';
        }
        if (strcasecmp($raw, 'loan') === 0) {
            return 'Loan';
        }
        if (strcasecmp($raw, 'user') === 0) {
            return 'User';
        }
        return $raw;
    }

    public function getCustomFields(
        ?string $entityFilter = null,
        ?string $coopId = null,
        ?string $branchId = null
    ): array
    {

        $conditions = [];
        $params = [];

        if ($coopId !== null && trim($coopId) !== '') {
            $conditions[] = 'coop_id = :coop_id';
            $params[':coop_id'] = trim($coopId);
        }

        if ($branchId !== null && trim($branchId) !== '') {
            $conditions[] = 'branch_id = :branch_id';
            $params[':branch_id'] = trim($branchId);
        } elseif ($coopId === null || trim($coopId) === '') {
            $currentBranchId = $this->currentBranchId();
            if ($currentBranchId !== null) {
                $conditions[] = 'branch_id = :branch_id';
                $params[':branch_id'] = $currentBranchId;
            }
        }

        $sql = 'SELECT * FROM custom_fields';
        if ($conditions !== []) {
            $sql .= ' WHERE ' . implode(' AND ', $conditions);
        }
        $stmt = $this->db->prepare($sql);
        $stmt->execute($params);
        $rows = array_map(
            fn(array $row): array => $this->normalizeCustomFieldRow($row),
            $stmt->fetchAll(PDO::FETCH_ASSOC)
        );
        usort($rows, static fn(array $a, array $b): int => ((int)($a['display_order'] ?? 0)) <=> ((int)($b['display_order'] ?? 0)));

        if ($entityFilter !== null && trim($entityFilter) !== '') {
            $normalizedFilter = $this->normalizeCustomFieldEntityInput($entityFilter);
            $rows = array_values(array_filter(
                $rows,
                static fn(array $r): bool => strcasecmp((string)($r['entity'] ?? ''), $normalizedFilter) === 0
            ));
        }

        return $rows;
    }

    public function deleteCustomField(string $id): bool
    {
        $stmt = $this->db->prepare("DELETE FROM custom_fields WHERE id = ?");
        return $stmt->execute([$id]);
    }

    public function saveCustomField(array $data): array
    {
       
        $id = $data['id'] ?? ('cf_' . bin2hex(random_bytes(4)));
        $label = trim((string)($data['label'] ?? $data['field_label'] ?? ''));
        if ($label === '') {
            throw new \InvalidArgumentException('Custom field label is required.');
        }

        $entity = $this->normalizeCustomFieldEntityInput($data['entity_type'] ?? $data['entity'] ?? 'Member');
        $rawKey = trim((string)($data['field_key'] ?? $data['field_name'] ?? ''));
        $fieldKey = $rawKey !== ''
            ? $rawKey
            : (trim((string)preg_replace('/[^a-z0-9]+/', '_', strtolower($label)), '_') ?: ('custom_' . mt_rand(100, 999)));

        $optionsArr = $data['options'] ?? [];
        if (is_string($optionsArr)) {
            $decoded = json_decode($optionsArr, true);
            $optionsArr = is_array($decoded)
                ? $decoded
                : array_values(array_filter(array_map('trim', explode(',', $optionsArr))));
        }
        if (!is_array($optionsArr)) {
            $optionsArr = [];
        }
        $optionsJson = json_encode(array_values(array_map('strval', $optionsArr)), JSON_UNESCAPED_UNICODE);
        $isRequired = !empty($data['is_required'] ?? $data['required']) ? 1 : 0;
        $active = isset($data['active']) ? (int)(bool)$data['active'] : 1;
        $displayOrder = isset($data['display_order']) ? (int)$data['display_order'] : 0;

        $sql = "
        INSERT INTO custom_fields (
            id,
            branch_id,
            coop_id,
            entity_type,
            field_key,
            label,
            field_type,
            options,
            is_required,
            active,
            display_order
        )
        VALUES (
            :id,
            :branch_id,
            :coop_id,
            :entity_type,
            :field_key,
            :label,
            :field_type,
            :options,
            :is_required,
            :active,
            :display_order
        )
        ON DUPLICATE KEY UPDATE
            entity_type = VALUES(entity_type),
            label = VALUES(label),
            field_type = VALUES(field_type),
            options = VALUES(options),
            is_required = VALUES(is_required),
            active = VALUES(active),
            display_order = VALUES(display_order)
    ";

        $stmt = $this->db->prepare($sql);
        $stmt->execute([
            'id'            => $id,
            'branch_id'     => $data['branch_id'] ?? null,
            'coop_id'     => $data['coop_id'] ?? null,
            'entity_type'   => $entity,
            'field_key'     => $fieldKey,
            'label'         => $label,
            'field_type'    => $data['field_type'] ?? 'Text',
            'options'       => $optionsJson,
            'is_required'   => $isRequired,
            'active'        => $active,
            'display_order' => $displayOrder
        ]);

        $saved = $this->db->prepare('SELECT * FROM custom_fields WHERE id = ? LIMIT 1');
        $saved->execute([$id]);
        $row = $saved->fetch(PDO::FETCH_ASSOC);
        if ($row) {
            return $this->normalizeCustomFieldRow(array_merge($data, $row));
        }

        return $this->normalizeCustomFieldRow(array_merge($data, [
            'id'            => $id,
            'entity_type'   => $entity,
            'field_key'     => $fieldKey,
            'label'         => $label,
            'field_type'    => $data['field_type'] ?? 'Text',
            'options'       => $optionsArr,
            'is_required'   => $isRequired,
            'active'        => $active,
            'display_order' => $displayOrder
        ]));
    }



    public function updateNumberingFormat(string $id, array $data): array
    {
        $stmt = $this->db->prepare("
            UPDATE numbering_formats
            SET module = :module,
                prefix = :prefix,
                pattern = :pattern,
                next_number = :next_number,
                padding = :padding,
                branch_specific = :branch_specific,
                include_year = :include_year
            WHERE id = :id
        ");
        $stmt->execute([
            'id'            => $id,
            'module'        => $data['module'] ?? '',
            'prefix'        => $data['prefix'] ?? '',
            'pattern'       => $data['pattern'] ?? '',
            'next_number'   => (int)($data['next_number'] ?? 1),
            'padding'       => (int)($data['padding'] ?? 5),
            'branch_specific' => isset($data['branch_specific']) ? (int)(bool)$data['branch_specific'] : 1,
            'include_year'  => isset($data['include_year']) ? (int)(bool)$data['include_year'] : 1
        ]);
        $saved = $this->db->prepare('SELECT * FROM numbering_formats WHERE id = ?');
        $saved->execute([$id]);
        $record = $saved->fetch(PDO::FETCH_ASSOC);
        if (!$record) {
            throw new \RuntimeException("Numbering format '{$id}' not found.");
        }
        return $record;
    }

    public function saveNumberingFormat(array $data): array
    {
        $id = $data['id'] ?? ('num_' . bin2hex(random_bytes(4)));
        $stmt = $this->db->prepare("
            INSERT INTO numbering_formats (id, branch_id, module, prefix, branch_specific, include_year, padding, next_number, pattern)
            VALUES (:id, :branch_id, :module, :prefix, :branch_specific, :include_year, :padding, :next_number, :pattern)
        ");
        $stmt->execute([
            'id' => $id,
            "branch_id" => $data['branch_id'] ?? null,
            'module' => $data['module'] ?? '',
            'prefix' => $data['prefix'] ?? '',
            'branch_specific' => isset($data['branch_specific']) ? (int)(bool)$data['branch_specific'] : 1,
            'include_year' => isset($data['include_year']) ? (int)(bool)$data['include_year'] : 1,
            'padding' => (int)($data['padding'] ?? 5),
            'next_number' => (int)($data['next_number'] ?? 1),
            'pattern' => $data['pattern'] ?? ''
        ]);
        $saved = $this->db->prepare('SELECT * FROM numbering_formats WHERE id = ?');
        $saved->execute([$id]);
        return $saved->fetch(PDO::FETCH_ASSOC) ?: array_merge(['id' => $id], $data);
    }

    public function deleteNumberingFormat(string $id): bool
    {
        return $this->db->prepare('DELETE FROM numbering_formats WHERE id = ?')->execute([$id]);
    }
    /**
     * PUT /api/config/payment-allocation-rules/:id
     */
    public function updatePaymentAllocationRule(string $id, array $data): array
    {
        // The actual priority list is inside "data"
        $priorityOrder = $data['priorities'] ?? [];

        if (!is_array($priorityOrder)) {
            throw new \InvalidArgumentException(
                'priority_order data must be an array.'
            );
        }
        // Normalize / validate the priority items
        $priorityOrder = array_values(
            array_map(
                static function (array $item, int $index): array {
                    return [
                        'label' => (string) ($item['label'] ?? ''),
                        'priority' => (int) ($item['priority'] ?? ($index + 1)),
                        'component' => (string) ($item['component'] ?? ''),
                    ];
                },
                $priorityOrder,
                array_keys($priorityOrder)
            )
        );
        usort(
            $priorityOrder,
            static function (array $a, array $b): int {
                return $a['priority'] <=> $b['priority'];
            }
        );
        $stmt = $this->db->prepare("
            UPDATE payment_allocation_rules
            SET
                priority_order = :priority_order,
                updated_at = NOW()
            WHERE id = :id
        ");

        $stmt->execute([
            ':id' => $id,
            ':priority_order' => json_encode(
                $priorityOrder
            ),
        ]);

        if ($stmt->rowCount() === 0) {
            // Check whether the ID actually exists
            $check = $this->db->prepare("
                SELECT id
                FROM payment_allocation_rules
                WHERE id = :id
                LIMIT 1
            ");

            $check->execute([':id' => $id]);

            if (!$check->fetch(PDO::FETCH_ASSOC)) {
                throw new \RuntimeException(
                    "Payment allocation rule '{$id}' not found."
                );
            }
        }

        return [
            'id' => $id,
            'priority_order' => $priorityOrder,
        ];
    }
    /**
     * Fetch payment allocation rules for a specific allocation type
     */
    public function getAllocationRules(): array
    {
        $stmt = $this->db->prepare("SELECT * FROM payment_allocation_rules ORDER BY priority_order ASC");
        $stmt->execute();
        return $stmt->fetchAll(PDO::FETCH_ASSOC);
    }
    public function saveLoanProduct(array $data): array
    {
        $id = $data['id'] ?? ('lp_' . bin2hex(random_bytes(4)));
        $params = [
            'id' => $id,
            'code' => $data['code'] ?? ('LP-' . mt_rand(100, 999)),
            'name' => $data['name'],
            'description' => $data['description'] ?? '',
            'version' => (int)($data['version'] ?? 1),
            'min_amount' => (float)($data['min_amount'] ?? 5000),
            'max_amount' => (float)($data['max_amount'] ?? 500000),
            'min_term_months' => (int)($data['min_term_months'] ?? 1),
            'max_term_months' => (int)($data['max_term_months'] ?? $data['default_term_months'] ?? 60),
            'default_term_months' => (int)($data['default_term_months'] ?? 12),
            'annual_interest_rate' => (float)($data['annual_interest_rate'] ?? 6),
            'interest_calculation_method' => $data['interest_calculation_method'] ?? 'Diminishing Balance',
            'payment_frequency' => $data['payment_frequency'] ?? 'Monthly',
            'grace_period_days' => (int)($data['grace_period_days'] ?? 0),
            'processing_fee_percentage' => (float)($data['processing_fee_percentage'] ?? 0),
            'service_fee_fixed' => (float)($data['service_fee_fixed'] ?? 0),
            'penalty_rule_id' => $data['penalty_rule_id'] ?? null,
            'collateral_required' => !empty($data['collateral_required']) ? 1 : 0,
            'guarantor_required' => !empty($data['guarantor_required']) ? 1 : 0,
            'debit_account_id' => $data['debit_account_id'] ?? $data['gl_receivable_account_id'] ?? '',
            'required_documents' => is_array($data['required_documents'] ?? null)
                ? json_encode($data['required_documents'], JSON_UNESCAPED_UNICODE)
                : ($data['required_documents'] ?? '[]'),
            'approval_workflow_id' => $data['approval_workflow_id'] ?? null,
            'effective_from' => $data['effective_from'] ?? null,
            'effective_until' => $data['effective_until'] ?? null,
            'penalty_rate_percentage' => (float)($data['penalty_rate_percentage'] ?? 2),
            'gl_receivable_account_id' => $data['gl_receivable_account_id'] ?? $data['debit_account_id'] ?? '',
            'gl_interest_income_account_id' => $data['gl_interest_income_account_id'] ?? '',
            'active' => isset($data['active']) ? (int)(bool)$data['active'] : 1,
            'branch_id' => $data['branch_id']
        ];
        $columns = array_keys($params);
        $columns = array_values(array_filter($columns, static fn(string $column): bool => $column !== 'id'));

        if (isset($data['id'])) {
            $updateColumns = array_values(array_filter($columns, static fn(string $column): bool => $column !== 'version'));
            $set = implode(', ', array_map(static fn(string $column): string => "`{$column}` = :{$column}", $updateColumns));
            $stmt = $this->db->prepare("UPDATE loan_products SET {$set}, version = version + 1 WHERE id = :id");
            unset($params['version']);
            $stmt->execute($params);
        } else {
            $insertColumns = implode(', ', array_map(static fn(string $column): string => "`{$column}`", array_merge(['id'], $columns)));
            $placeholders = implode(', ', array_map(static fn(string $column): string => ":{$column}", array_merge(['id'], $columns)));
            $stmt = $this->db->prepare("INSERT INTO loan_products ({$insertColumns}) VALUES ({$placeholders})");
            $stmt->execute($params);
        }
        return $this->getLoanProduct($id);
    }
    public function getLoanProduct(string $id): array
    {
        $stmt = $this->db->prepare('SELECT * FROM loan_products WHERE id = ?');
        $stmt->execute([$id]);
        return $stmt->fetch(PDO::FETCH_ASSOC) ?: [];
    }
    public function updateCustomField(string $id, array $data): array
    {
        $label = trim((string)($data['label'] ?? $data['field_label'] ?? ''));
        if ($label === '') {
            throw new \InvalidArgumentException('Custom field label is required.');
        }

        $entity = $this->normalizeCustomFieldEntityInput($data['entity_type'] ?? $data['entity'] ?? 'Member');
        $rawKey = trim((string)($data['field_key'] ?? $data['field_name'] ?? ''));
        $fieldKey = $rawKey !== ''
            ? $rawKey
            : (trim((string)preg_replace('/[^a-z0-9]+/', '_', strtolower($label)), '_') ?: $id);

        $optionsArr = $data['options'] ?? [];
        if (is_string($optionsArr)) {
            $decoded = json_decode($optionsArr, true);
            $optionsArr = is_array($decoded)
                ? $decoded
                : array_values(array_filter(array_map('trim', explode(',', $optionsArr))));
        }
        if (!is_array($optionsArr)) {
            $optionsArr = [];
        }
        $optionsJson = json_encode(array_values(array_map('strval', $optionsArr)), JSON_UNESCAPED_UNICODE);

        $stmt = $this->db->prepare("
        UPDATE custom_fields
        SET
            entity_type   = :entity_type,
            field_key     = :field_key,
            label         = :label,
            field_type    = :field_type,
            options       = :options,
            is_required   = :is_required,
            active        = :active,
            display_order = :display_order
        WHERE id = :id
        ");

        $stmt->execute([
            'id'            => $id,
            'entity_type'   => $entity,
            'field_key'     => $fieldKey,
            'label'         => $label,
            'field_type'    => $data['field_type'] ?? 'Text',
            'options'       => $optionsJson,
            'is_required'   => !empty($data['is_required'] ?? $data['required']) ? 1 : 0,
            'active'        => isset($data['active']) ? (int)(bool)$data['active'] : 1,
            'display_order' => (int)($data['display_order'] ?? 0)
        ]);

        $saved = $this->db->prepare('SELECT * FROM custom_fields WHERE id = ? LIMIT 1');
        $saved->execute([$id]);
        $record = $saved->fetch(PDO::FETCH_ASSOC);
        return $this->normalizeCustomFieldRow($record ? array_merge($data, $record) : array_merge(['id' => $id], $data));
    }
}
