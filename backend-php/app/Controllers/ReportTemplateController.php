<?php

declare(strict_types=1);

namespace App\Controllers;

use App\Models\ReportTemplateModel;
use InvalidArgumentException;
use PDO;

class ReportTemplateController extends BaseController
{
    private ReportTemplateModel $reportTemplates;

    public function __construct(PDO $db)
    {
        parent::__construct($db);
        $this->reportTemplates = new ReportTemplateModel($db);
    }

    /**
     * GET /api/report-templates
     */
    public function index(): never
    {
        $this->success($this->reportTemplates->all());
    }

    /**
     * GET /api/report-templates/:id
     */
    public function show(string $id): never
    {
        $template = $this->reportTemplates->find($id);
        if ($template === null) {
            $this->error('Report template not found.', 404);
        }

        $this->success($template);
    }

    /**
     * POST /api/report-templates
     */
    public function store(): never
    {
        $input = $this->addTransactionContext($this->getRequestBody());

        try {
            $template = $this->reportTemplates->create($input);
        } catch (InvalidArgumentException $exception) {
            $this->error($exception->getMessage(), 422);
        }

        $this->success($template, 'Report template created successfully.', 201);
    }

    /**
     * PUT /api/report-templates/:id
     */
    public function update(string $id): never
    {
        try {
            $template = $this->reportTemplates->update($id, $this->getRequestBody());
        } catch (InvalidArgumentException $exception) {
            $this->error($exception->getMessage(), 422);
        }

        if ($template === null) {
            $this->error('Report template not found.', 404);
        }

        $this->success($template, 'Report template updated successfully.');
    }

    /**
     * DELETE /api/report-templates/:id
     */
    public function destroy(string $id): never
    {
        $id = $id ?: $this->getQuery('id');
        if (!$id) {
            $this->error('Report template ID is required.', 400);
        }
        if (!$this->reportTemplates->delete($id)) {
            $this->error('Report template not found.', 404);
        }

        $this->success(['id' => $id], 'Report template deleted successfully.');
    }
}