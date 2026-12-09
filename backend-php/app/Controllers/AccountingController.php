<?php

declare(strict_types=1);

namespace App\Controllers;

use App\Services\AccountingService;
use PDO;

class AccountingController extends BaseController
{
    private AccountingService $accounting;

    public function __construct(PDO $db)
    {
        parent::__construct($db);
        $this->accounting = new AccountingService($db);
    }

    /**
     * GET /api/accounting/chart
     */
    public function chart(): never
    {
        $accounts = $this->accounting->getChartOfAccounts();
        $this->json([
            'success' => true,
            'data'    => $accounts,
            'total'   => count($accounts)
        ]);
    }

    /**
     * POST /api/accounting/chart
     */
    public function saveAccount(): never
    {
        $input = $this->getRequestBody();
        $branchId = $this->getCurrentUserBranchId() ?? $this->getQuery('current_branch_id') ?? $this->getQuery('branch_id');
        $input['branch_id'] = $branchId;

        if (empty($input['account_code']) || empty($input['name']) || empty($input['category']) || empty($input['normal_balance'])) {
            $this->error('Account code, name, category, and normal balance are required.', 422);
        }

        try {
            $account = $this->accounting->saveAccount($input);
            $this->success($account, 'Chart of accounts record saved successfully.');
        } catch (\Exception $e) {
            $this->error($e->getMessage(), 500);
        }
    }

    /**
     * POST /api/accounting/chart/import-csv
     * POST /api/config/chart-of-accounts/import-csv
     */
    public function importChart(): never
    {
        try {
            $input = $this->getRequestBody();
            $branchId = $this->getCurrentUserBranchId();
            $input['branch_id'] = $branchId;
            $result = $this->accounting->importChartOfAccounts($input);
            $this->success($result, 'Chart of accounts imported successfully.');
        } catch (\Throwable $e) {
            $this->error($e->getMessage(), 500);
        }
    }

    /**
     * GET /api/accounting/chart/export-csv
     * GET /api/config/chart-of-accounts/export-csv
     */
    public function exportChart(): never
    {
        try {
            $csv = $this->accounting->exportChartOfAccounts();
            header('Content-Type: text/csv; charset=utf-8');
            header('Content-Disposition: attachment; filename="chart_of_accounts_' . time() . '.csv"');
            echo $csv;
            exit;
        } catch (\Throwable $e) {
            $this->error($e->getMessage(), 500);
        }
    }

    /**
     * GET /api/accounting/journals
     */
    public function journals(): never
    {
        $branchId  = $this->getCurrentUserBranchId() ?? $this->getQuery('branchId') ?? $this->getQuery('branch_id');
        $startDate = $this->getQuery('startDate');
        $endDate   = $this->getQuery('endDate');

        $entries = $this->accounting->getJournalEntries($branchId, $startDate, $endDate);
        $this->json([
            'success' => true,
            'data'    => $entries,
            'total'   => count($entries)
        ]);
    }

    /**
     * GET /api/accounting/reconciliation
     */
    public function reconciliation(): never
    {
        $branchId = $this->getCurrentUserBranchId()
            ?? $this->getQuery('current_user_branch_id')
            ?? $this->getQuery('branch_id');

        $reconciliation = $this->accounting->getGLReconciliation(
            is_string($branchId) && $branchId !== 'all' ? $branchId : null
        );
        $this->success($reconciliation);
    }

    /**
     * GET /api/accounting/journals/:id
     */
    public function showJournal(string $id): never
    {
        $entry = $this->accounting->findJournalEntry($id);
        if (!$entry) {
            $this->error('Journal entry not found.', 404);
        }

        $userBranchId = $this->getCurrentUserBranchId();
        if ($userBranchId && $userBranchId !== 'all' && !empty($entry['branch_id']) && $entry['branch_id'] !== $userBranchId) {
            $this->error('Access denied. Journal entry belongs to a different branch.', 403);
        }

        $this->success($entry);
    }

    /**
     * POST /api/accounting/journals
     */
    public function storeJournal(): never
    {
        $input = $this->getRequestBody();
        $input['branch_id'] = $this->getCurrentUserBranchId();

        if (empty($input['lines']) || !is_array($input['lines'])) {
            $this->error('Journal voucher lines are required.', 422);
        }

        try {
            $entry = $this->accounting->createJournalEntry($input);
            $this->success($entry, 'Journal entry posted successfully.', 201);
        } catch (\Exception $e) {
            $this->error($e->getMessage(), 400);
        }
    }

    /**
     * POST /api/accounting/manual-journal
     */
    public function manualJournal(): never
    {
        $this->storeJournal();
    }

    /**
     * POST /api/accounting/journals/import-csv
     * POST /api/accounting/manual-journal/import-csv
     */
    public function importJournals(): never
    {
        $user = $this->getCurrentUser();
        $claims = $this->authClaims ?? [];

        if (!$user || (isset($user['active']) && (int)$user['active'] === 0)) {
            $this->error('Access denied. Valid active staff account required.', 403);
        }

        $roleId = strtolower((string)($user['role_id'] ?? $claims['role_id'] ?? ''));
        $roleName = strtolower((string)($user['role_name'] ?? ''));
        $canImport = !empty($user['is_super_admin'])
            || str_contains($roleId, 'admin')
            || str_contains($roleId, 'accountant')
            || str_contains($roleId, 'bookkeeper')
            || str_contains($roleName, 'admin')
            || str_contains($roleName, 'accountant');

        if (!$canImport && !empty($user['role_id'])) {
            try {
                $stmt = $this->db->prepare('SELECT permissions FROM user_roles WHERE id = ? LIMIT 1');
                $stmt->execute([$user['role_id']]);
                $role = $stmt->fetch(PDO::FETCH_ASSOC);
                if ($role && !empty($role['permissions'])) {
                    $perms = is_string($role['permissions']) ? json_decode($role['permissions'], true) : $role['permissions'];
                    if (is_array($perms) && (
                        in_array('journal.import', $perms, true)
                        || in_array('journal.create', $perms, true)
                        || in_array('all', $perms, true)
                    )) {
                        $canImport = true;
                    }
                }
            } catch (\Throwable) {
                // Keep strict authorization if role lookup fails
            }
        }

        if (!$canImport) {
            $this->error('Access denied. Administrator or Accountant permissions required to import journal entries.', 403);
        }

        $input = $this->getRequestBody();
        if (empty($input['entries']) || !is_array($input['entries'])) {
            $this->error('At least one balanced journal entry is required to import.', 422);
        }

        if (empty($input['branch_id'])) {
            $input['branch_id'] = $this->getCurrentUserBranchId();
        }

        $performedBy = (string)($user['full_name'] ?? $user['username'] ?? $input['performed_by'] ?? 'Accountant');

        try {
            $result = $this->accounting->importJournals($input, $performedBy);
            $this->json([
                'success'  => true,
                'count'    => $result['count'],
                'inserted' => $result['inserted'],
                'skipped'  => $result['skipped'],
                'errors'   => $result['errors'],
                'data'     => $result['data'],
                'message'  => $result['message'],
            ], 201);
        } catch (\InvalidArgumentException $e) {
            $this->error($e->getMessage(), 422);
        } catch (\Throwable $e) {
            $this->error('Failed to import journal entries: ' . $e->getMessage(), 400);
        }
    }

    /**
     * PUT /api/accounting/journals/:id
     */
    public function updateJournal(string $id): never
    {
        $user = $this->getCurrentUser();
        $claims = $this->authClaims ?? [];

        if (!$user || (isset($user['active']) && (int)$user['active'] === 0)) {
            $this->error('Access denied. Valid active administrator account required.', 403);
        }

        $roleId = strtolower((string)($user['role_id'] ?? $claims['role_id'] ?? ''));
        $roleName = strtolower((string)($user['role_name'] ?? ''));
        $isAdmin = !empty($user['is_super_admin'])
            || in_array($roleId, ['role_admin', 'role_superadmin', 'admin', 'superadmin'], true)
            || str_contains($roleName, 'admin');

        if (!$isAdmin && !empty($user['role_id'])) {
            try {
                $stmt = $this->db->prepare('SELECT permissions FROM user_roles WHERE id = ? LIMIT 1');
                $stmt->execute([$user['role_id']]);
                $role = $stmt->fetch(PDO::FETCH_ASSOC);
                if ($role && !empty($role['permissions'])) {
                    $perms = is_string($role['permissions']) ? json_decode($role['permissions'], true) : $role['permissions'];
                    if (is_array($perms) && (in_array('journal.edit', $perms, true) || in_array('all', $perms, true))) {
                        $isAdmin = true;
                    }
                }
            } catch (\Throwable) {
                // Keep strict authorization if role lookup fails
            }
        }

        if (!$isAdmin) {
            $this->error('Access denied. Only administrators can edit journal entries.', 403);
        }

        $input = $this->getRequestBody();
        if (empty($input['lines']) || !is_array($input['lines'])) {
            $this->error('Journal voucher lines are required.', 422);
        }

        $performedBy = (string)($user['full_name'] ?? $user['username'] ?? $input['performed_by'] ?? 'Administrator');

        try {
            $entry = $this->accounting->updateJournalEntry($id, $input, $performedBy);
            $this->success($entry, 'Journal entry updated successfully.');
        } catch (\InvalidArgumentException $e) {
            $this->error($e->getMessage(), 422);
        } catch (\RuntimeException $e) {
            $this->error($e->getMessage(), 400);
        } catch (\Throwable $e) {
            $this->error('Failed to update journal entry: ' . $e->getMessage(), 500);
        }
    }

    /**
     * PUT /api/accounting/journals/:id/custom-fields
     */
    public function updateJournalCustomFields(string $id): never
    {
        $user = $this->getCurrentUser();
        if (!$user || (isset($user['active']) && (int)$user['active'] === 0)) {
            $this->error('Access denied. Valid active staff account required.', 403);
        }

        $input = $this->getRequestBody();
        $customFieldValues = $input['custom_field_values'] ?? null;
        if (!is_array($customFieldValues)) {
            $this->error('custom_field_values must be a key-value object.', 422);
        }

        $performedBy = (string)($user['full_name'] ?? $user['username'] ?? $input['performed_by'] ?? 'System User');

        try {
            $entry = $this->accounting->updateJournalCustomFields($id, $customFieldValues, $performedBy);
            $this->success($entry, 'Journal entry custom fields updated successfully.');
        } catch (\RuntimeException $e) {
            $status = $e->getMessage() === 'Journal entry not found.' ? 404 : 400;
            $this->error($e->getMessage(), $status);
        } catch (\Throwable $e) {
            $this->error('Failed to update journal custom fields: ' . $e->getMessage(), 500);
        }
    }

    /**
     * PUT /api/config/chart-of-accounts/:id
     */
    public function updateAccount(string $id): never
    {
        $input = $this->getRequestBody();
        $input['id'] = $id;

        try {
            $account = $this->accounting->saveAccount($input);
            $this->success($account, 'Chart of accounts record updated successfully.');
        } catch (\Exception $e) {
            $this->error($e->getMessage(), 500);
        }
    }

    /**
     * DELETE /api/config/chart-of-accounts/:id
     */
    public function deleteAccount(string $id): never
    {
        try {
            $this->accounting->deleteAccount($id);
            $this->success(null, 'Account deleted from chart of accounts.');
        } catch (\Exception $e) {
            $this->error($e->getMessage(), 400);
        }
    }

    /**
     * GET /api/config/accounting-mappings
     */
    public function mappings(): never
    {
        $mappings = $this->accounting->getAccountingMappings();
        $this->success($mappings);
    }

    /**
     * POST /api/config/accounting-mappings
     */
    public function storeMapping(): never
    {
        $input = $this->getRequestBody();
        if (empty($input['name']) || empty($input['transaction_type']) || empty($input['debit_account_id']) || empty($input['credit_account_id'])) {
            $this->error('Name, transaction type, debit and credit accounts are required.', 422);
        }

        $created = $this->accounting->saveAccountingMapping($input);
        $this->success($created, 'Accounting mapping created successfully.', 201);
    }

    /**
     * PUT /api/config/accounting-mappings/:id
     */
    public function updateMapping(string $id): never
    {
        $input = $this->getRequestBody();
        $updated = $this->accounting->updateAccountingMapping($id, $input);
        $this->success($updated, 'Accounting mapping updated successfully.');
    }

    /**
     * DELETE /api/config/accounting-mappings/:id
     */
    public function deleteMapping(string $id): never
    {
        $res = $this->accounting->deleteAccountingMapping($id);
        if ($res) {
            $this->success(['id' => $id], 'Accounting mapping deleted successfully.');
        } else {
            $this->error('Accounting mapping not found or could not be deleted.', 404);
        }
    }

    /**
     * POST /api/config/accounting-mappings/reset
     */
    public function resetMappings(): never
    {
        $defaults = $this->accounting->resetAccountingMappings();
        $this->success($defaults, 'Accounting mappings reset to CDA standard defaults.');
    }

    /**
     * POST /api/config/accounting-periods/close
     */
    public function closePeriod(): never
    {
        $input = $this->getRequestBody();
        $periodId = $input['period_id'] ?? $input['id'] ?? '';
        $closedBy = $input['closed_by'] ?? 'System Administrator';

        if (!$periodId) {
            $this->error('Accounting period ID is required.', 422);
        }

        $res = $this->accounting->closePeriod($periodId, $closedBy);
        if ($res) {
            $this->success(['period_id' => $periodId], 'Accounting period closed successfully.');
        } else {
            $this->error('Failed to close accounting period.', 400);
        }
    }

    /**
     * POST /api/config/accounting-periods/reopen
     */
    public function reopenPeriod(): never
    {
        $input = $this->getRequestBody();
        $periodId = $input['period_id'] ?? $input['id'] ?? '';

        if (!$periodId) {
            $this->error('Accounting period ID is required.', 422);
        }

        $res = $this->accounting->reopenPeriod($periodId);
        if ($res) {
            $this->success(['period_id' => $periodId], 'Accounting period reopened successfully.');
        } else {
            $this->error('Failed to reopen accounting period.', 400);
        }
    }


    /**
     * Create an accounting period.
     */
    public function createAccountingPeriod(): void
    {
        try {
            $input = $this->getRequestBody();
            $input['branch_id'] = $this->getCurrentUserBranchId();
            $period = $this->accounting->createAccountingPeriod($input);
            $this->success(['period' => $period], 'Accounting period created successfully.');
        } catch (\Throwable $e) {
             $this->error('Failed to create accounting period.' . $e->getMessage(), 400);
        }
    }

      /**
     * Automatically generate accounting periods for an entire year.
     * POST /api/config/accounting-periods/generate-year
     */
    public function generateYearlyPeriods(): void
    {
        try {
            $input = $this->getRequestBody();
            $fiscalYear = isset($input['fiscal_year']) ? (int)$input['fiscal_year'] : 2026;
            $branchId = $this->getCurrentUserBranchId();
            $periods = $this->accounting->generateYearlyAccountingPeriods($fiscalYear, $branchId);
            $this->success(['periods' => $periods], "Accounting periods for fiscal year {$fiscalYear} successfully generated.");
        } catch (\Throwable $e) {
            $this->error('Failed to generate yearly accounting periods: ' . $e->getMessage(), 400);
        }
    }

    /**
     * Delete an accounting period.
     */
    public function deleteAccountingPeriod(): void
    {
        try {
            $input = $this->getRequestBody();
            $id = $input['period_id'] ?? $this->getQuery('period_id');

            if (!$id) {
                throw new \InvalidArgumentException(
                    'Accounting period ID is required.'
                );
            }

            $this->accounting->deleteAccountingPeriod($id);

            echo json_encode([
                'success' => true,
                'message' => 'Accounting period deleted successfully.'
            ]);
        } catch (\Throwable $e) {
            http_response_code(
                $e instanceof \InvalidArgumentException ? 422 : ($e instanceof \RuntimeException ? 409 : 500)
            );

            echo json_encode([
                'success' => false,
                'error' => $e->getMessage()
            ]);
        }
    }


    /**
     * POST /api/accounting/journals/:id/reverse
     */
    public function reverseJournal(string $id): never
    {
        $input = $this->getRequestBody();
        $reason = $input['reason'] ?? 'User requested reversal';

        try {
            $reversal = $this->accounting->reverseJournalEntry($id, $reason);
            $this->success($reversal, 'Journal entry successfully reversed.');
        } catch (\Exception $e) {
            $this->error($e->getMessage(), 400);
        }
    }
    /**
     * Batch Deleting Data
     * DELETE /api/accounting/journals/
     */
    public function batchDeleteJournal(): void
    {
    $journalEntryIds = $this->getRequestBody();

    if (!is_array($journalEntryIds) || empty($journalEntryIds)) {
        $this->error('No journal entries selected.', 400);
        return;
    }

    try {
        $this->db->beginTransaction();
        $user = $this->getCurrentUser();
        $performedBy = (string)($user['full_name'] ?? $user['username'] ?? 'Administrator');

        foreach ($journalEntryIds as $id) {
            if (!is_string($id) || trim($id) === '') {
                throw new \InvalidArgumentException('Invalid journal entry ID.');
            }
            $this->accounting->batchDeleteJournalEntry($id, $this->getCurrentUserBranchId(), $performedBy);
        }

        $this->db->commit();

        $this->success($journalEntryIds,'Journal entries deleted successfully.'); 
        

    } catch (\Throwable $th) {

        if ($this->db->inTransaction()) {
            $this->db->rollBack();
        }

        $this->error('Failed to delete journal entries.', 500);
    }
    }
    /**
     * DELETE /api/accounting/journals/:id
     */
    public function deleteJournal(string $id): never
    {
  
        $user = $this->getCurrentUser();
        $claims = $this->authClaims ?? [];

        if (!$user || (isset($user['active']) && (int)$user['active'] === 0)) {
            $this->error('Access denied. Valid active administrator account required.', 403);
        }

        $roleId = strtolower((string)($user['role_id'] ?? $claims['role_id'] ?? ''));
        $roleName = strtolower((string)($user['role_name'] ?? ''));
        $isAdmin = !empty($user['is_super_admin'])
            || in_array($roleId, ['role_admin', 'role_superadmin', 'admin', 'superadmin'], true)
            || str_contains($roleName, 'admin');

        if (!$isAdmin && !empty($user['role_id'])) {
            try {
                $stmt = $this->db->prepare('SELECT permissions FROM user_roles WHERE id = ? LIMIT 1');
                $stmt->execute([$user['role_id']]);
                $role = $stmt->fetch(PDO::FETCH_ASSOC);
                if ($role && !empty($role['permissions'])) {
                    $perms = is_string($role['permissions']) ? json_decode($role['permissions'], true) : $role['permissions'];
                    if (is_array($perms) && (in_array('journal.edit', $perms, true) || in_array('all', $perms, true))) {
                        $isAdmin = true;
                    }
                }
            } catch (\Throwable) {
                // Keep strict authorization if role lookup fails
            }
        }

        if (!$isAdmin) {
            $this->error('Access denied. Only administrators can delete journal entries.', 403);
        }

        try {
            $performedBy = (string)($user['full_name'] ?? $user['username'] ?? 'Administrator');
            $deleted = $this->accounting->deleteJournalEntry($id, $this->getCurrentUserBranchId(), $performedBy);
            $this->success($deleted, 'Journal entry and its lines were permanently deleted.');
        } catch (\RuntimeException $e) {
            $status = $e->getMessage() === 'Journal entry not found.' ? 404 : 409;
            $this->error($e->getMessage(), $status);
        } catch (\Throwable $e) {
            $this->error('Failed to delete journal entry: ' . $e->getMessage(), 500);
        }
    }

}
