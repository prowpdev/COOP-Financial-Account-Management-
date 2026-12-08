<?php

declare(strict_types=1);

namespace App\Models;

use InvalidArgumentException;
use RuntimeException;

class JournalLineModel extends TableModel
{
    protected const TABLE = 'journal_lines';

    private const CREATE_FIELDS = [
        'journal_entry_id',
        'account_id',
        'debit',
        'credit',
        'subsidiary_type',
        'subsidiary_id',
        'branch_id',
    ];

    private const UPDATE_FIELDS = [
        'journal_entry_id',
        'account_id',
        'debit',
        'credit',
        'subsidiary_type',
        'subsidiary_id',
    ];

    public function find(string $id): ?array
    {
        return $this->findBy('id', $id);
    }

    public function create(array $data): array
    {
        $data = array_intersect_key($data, array_flip(self::CREATE_FIELDS));

        foreach (['journal_entry_id', 'account_id'] as $field) {
            if (!isset($data[$field]) || !is_string($data[$field]) || trim($data[$field]) === '') {
                throw new InvalidArgumentException(ucfirst(str_replace('_', ' ', $field)) . ' is required.');
            }
        }

        $data['debit'] = $data['debit'] ?? 0;
        $data['credit'] = $data['credit'] ?? 0;
        $this->validateAmounts($data);

        foreach (['branch_id', 'subsidiary_type', 'subsidiary_id'] as $field) {
            if (isset($data[$field]) && !is_string($data[$field])) {
                throw new InvalidArgumentException(ucfirst(str_replace('_', ' ', $field)) . ' must be a string or null.');
            }
        }

        $id = 'jl_' . bin2hex(random_bytes(6));
        if (!$this->insert(['id' => $id, ...$data])) {
            throw new RuntimeException('Failed to create journal line.');
        }

        $line = $this->find($id);
        if ($line === null) {
            throw new RuntimeException('Created journal line could not be retrieved.');
        }

        return $line;
    }

    public function update(string $id, array $data): ?array
    {
        $existing = $this->find($id);
        if ($existing === null) {
            return null;
        }

        $data = array_intersect_key($data, array_flip(self::UPDATE_FIELDS));
        $this->validateAmounts($data);

        foreach (['journal_entry_id', 'account_id'] as $field) {
            if (array_key_exists($field, $data)
                && (!is_string($data[$field]) || trim($data[$field]) === '')
            ) {
                throw new InvalidArgumentException(ucfirst(str_replace('_', ' ', $field)) . ' must not be empty.');
            }
        }

        foreach (['subsidiary_type', 'subsidiary_id'] as $field) {
            if (isset($data[$field]) && !is_string($data[$field])) {
                throw new InvalidArgumentException(ucfirst(str_replace('_', ' ', $field)) . ' must be a string or null.');
            }
        }

        if ($data === []) {
            return $existing;
        }

        if (!$this->updateBy('id', $id, $data)) {
            throw new RuntimeException('Failed to update journal line.');
        }

        return $this->find($id);
    }

    public function delete(string $id): bool
    {
        if ($this->find($id) === null) {
            return false;
        }

        if (!$this->deleteBy('id', $id)) {
            throw new RuntimeException('Failed to delete journal line.');
        }

        return true;
    }

    private function validateAmounts(array $data): void
    {
        foreach (['debit', 'credit'] as $field) {
            if (!array_key_exists($field, $data)) {
                continue;
            }

            if (!is_numeric($data[$field]) || (float)$data[$field] < 0) {
                throw new InvalidArgumentException(ucfirst($field) . ' must be a non-negative number.');
            }
        }
    }
}
