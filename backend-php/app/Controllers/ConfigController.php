<?php
declare(strict_types=1);
namespace App\Controllers;
use App\Services\ConfigService;
use PDO;

/**
 * Keep only aggregate/general configuration endpoints here.
 * Resource CRUD endpoints are handled by dedicated controllers.
 */
class ConfigController extends BaseController
{
    private ConfigService $config;
    public function __construct(PDO $db) { parent::__construct($db); $this->config = new ConfigService($db); }
    
    public function all(): never 
    { 
        $user = $this->getCurrentUser();
       
        $this->success($this->config->getAllConfig($user['cooperative_id']));
    }

    public function featureToggles(): never
    {
        $this->success($this->config->getFeatureToggles());
    }

    public function updateToggle(): never
    {
        $input = $this->getRequestBody();
        $key = $input['key'] ?? $input['feature_key'] ?? null;
        $enabled = $input['enabled'] ?? $input['value'] ?? null;

        if (!is_string($key) || trim($key) === '') {
            $this->error('Feature key is required.', 422);
        }

        if (is_bool($enabled)) {
            $enabledValue = $enabled;
        } elseif (in_array($enabled, [0, 1, '0', '1'], true)) {
            $enabledValue = (bool)$enabled;
        } else {
            $this->error('Enabled status must be a boolean.', 422);
        }

        foreach (['name', 'description', 'changed_by', 'reason'] as $field) {
            if (isset($input[$field]) && !is_string($input[$field])) {
                $this->error(ucfirst(str_replace('_', ' ', $field)) . ' must be a string.', 422);
            }
        }

        $user = $this->getCurrentUser();
        $savedToggle = $this->config->saveFeatureToggle([
            'key' => trim($key),
            'enabled' => $enabledValue,
            'name' => $input['name'] ?? null,
            'description' => $input['description'] ?? null,
            'changed_by' => $input['changed_by'] ?? $user['full_name'] ?? 'Administrator',
            'reason' => $input['reason'] ?? 'Feature toggle updated from configuration settings.',
        ]);

        $this->success($savedToggle, 'Feature toggle updated.');
    }

    public function auditLogs(): array{$this->success($this->config->getAuditTrails());}

    /**
     * Branches Crud
     */
    public function branches(): never
    {
        $this->success($this->config->getBranches());
    }

    public function storeBranch(): never
    {
        $input = $this->getRequestBody();
        if (empty($input['code']) || empty($input['name'])) {
            $this->error('Branch code and name are required.', 422);
        }

        $this->success($this->config->saveBranch($input), 'Branch saved successfully.', 201);
    }

    public function updateBranch(string $id): never
    {
        $input = $this->getRequestBody();
        $input['id'] = $id;

        $this->success($this->config->saveBranch($input), 'Branch updated successfully.');
    }

    public function destroyBranch(string $id): never
    {
        $this->config->deleteBranch($id);
        $this->success(null, 'Branch deleted successfully.');
    }
}
