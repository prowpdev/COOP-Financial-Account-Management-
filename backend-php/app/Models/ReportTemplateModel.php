<?php

declare(strict_types=1);

namespace App\Models;

use InvalidArgumentException;
use RuntimeException;

class ReportTemplateModel extends TableModel
{
    protected const TABLE = 'report_templates';

    private const FIELDS = [
        'field_label',
        'coa_accounts',
        'branch_id',
        'user_id',
    ];

    public function all(): array
    {
        return array_map(
            fn(array $template): array => $this->decodeCoaAccounts($template),
            parent::all()
        );
    }

    public function find(string $id): ?array
    {
        $template = $this->findBy('id', $id);
        return $template === null ? null : $this->decodeCoaAccounts($template);
    }

    public function create(array $data): array
    {
        $data = $this->normalizeData($data, true);
        $id = 'rpt_' . bin2hex(random_bytes(6));

        if (!$this->insert(['id' => $id, ...$data])) {
            throw new RuntimeException('Failed to create report template.');
        }

        $template = $this->find($id);
        if ($template === null) {
            throw new RuntimeException('Created report template could not be retrieved.');
        }

        return $template;
    }

    public function update(string $id, array $data): ?array
    {
        $existing = $this->find($id);
        if ($existing === null) {
            return null;
        }

        $data = $this->normalizeData($data, false);
        if ($data === []) {
            return $existing;
        }

        if (!$this->updateBy('id', $id, $data)) {
            throw new RuntimeException('Failed to update report template.');
        }

        return $this->find($id);
    }

    public function delete(string $id): bool
    {
        if ($this->find($id) === null) {
            return false;
        }

        if (!$this->deleteBy('id', $id)) {
            throw new RuntimeException('Failed to delete report template.');
        }

        return true;
    }

    private function normalizeData(array $data, bool $creating): array
    {
        $allowedFields = $creating
            ? self::FIELDS
            : ['field_label', 'coa_accounts'];
        $data = array_intersect_key($data, array_flip($allowedFields));

        if (array_key_exists('field_label', $data)) {
            if ($data['field_label'] !== null && !is_string($data['field_label'])) {
                throw new InvalidArgumentException('Field label must be a string or null.');
            }

            $label = trim((string) ($data['field_label'] ?? ''));
            if (strlen($label) > 100) {
                throw new InvalidArgumentException('Field label must not exceed 100 characters.');
            }
            $data['field_label'] = $label === '' ? null : $label;
        }

        if (array_key_exists('coa_accounts', $data)) {
            $accounts = $data['coa_accounts'];
            if (is_string($accounts)) {
                try {
                    $accounts = json_decode($accounts, true, 512, JSON_THROW_ON_ERROR);
                } catch (\JsonException $exception) {
                    throw new InvalidArgumentException('COA accounts must contain valid JSON.', 0, $exception);
                }
            }

            if ($accounts !== null && !is_array($accounts)) {
                throw new InvalidArgumentException('COA accounts must be an array or null.');
            }

            try {
                $data['coa_accounts'] = $accounts === null
                    ? null
                    : json_encode($accounts, JSON_THROW_ON_ERROR);
            } catch (\JsonException $exception) {
                throw new InvalidArgumentException('COA accounts must contain valid JSON data.', 0, $exception);
            }
        }

        foreach (['branch_id', 'user_id'] as $field) {
            if (array_key_exists($field, $data) && $data[$field] !== null && !is_string($data[$field])) {
                throw new InvalidArgumentException(ucfirst(str_replace('_', ' ', $field)) . ' must be a string or null.');
            }
        }

        return $data;
    }

    private function decodeCoaAccounts(array $template): array
    {
        if (isset($template['coa_accounts']) && is_string($template['coa_accounts'])) {
            $template['coa_accounts'] = json_decode(
                $template['coa_accounts'],
                true,
                512,
                JSON_THROW_ON_ERROR
            );
        }

        return $template;
    }
}
