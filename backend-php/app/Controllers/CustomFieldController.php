<?php

declare(strict_types=1);

namespace App\Controllers;

use App\Services\ConfigService;
use PDO;

class CustomFieldController extends BaseController
{
    private ConfigService $config;
    public function __construct(PDO $db)
    {
        parent::__construct($db);
        $this->config = new ConfigService($db);
    }
    public function index(): never
    {
        $entity = $this->getQuery('entity') ?? $this->getQuery('entity_type');
        $this->success($this->config->getCustomFields($entity));
    }
    public function store(): never
    {
        $data = $this->getRequestBody();
        $data['branch_id'] = $this->getCurrentUserBranchId();
        try {
            $this->success($this->config->saveCustomField($data), 'Custom field saved successfully.', 201);
        } catch (\InvalidArgumentException $e) {
            $this->error($e->getMessage(), 422);
        }
    }
    public function update(string $id): never
    {
        try {
            $this->success($this->config->updateCustomField($id, $this->getRequestBody()), 'Custom field updated successfully.');
        } catch (\InvalidArgumentException $e) {
            $this->error($e->getMessage(), 422);
        }
    }
    public function destroy(string $id): never
    {
        $this->config->deleteCustomField($id);
        $this->success(null, 'Custom field deleted successfully.');
    }
}
