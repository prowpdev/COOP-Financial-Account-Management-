<?php

declare(strict_types=1);

namespace App\Services;

use PDO;
use App\Core\AuditLogger;
use App\Core\BranchScope;

class MemberService
{
    private AuditLogger $audit;

    public function __construct(private PDO $db)
    {
        $this->audit = new AuditLogger($db);
    }
        /**
     * Insert multiple members with custom field values stored as JSON.
     */
    public function insertMembers(array $data): array
    {
        $members = $data['members'] ?? [];

        if (!is_array($members) || empty($members)) {
            throw new \InvalidArgumentException('No members provided.');
        }

        $defaultBranchId = $data['branch_id'] ?? null;
        $defaultMemberTypeId = $data['default_member_type_id'] ?? null;
        $coopId = null;
        if (!empty($defaultBranchId)) {
            $branchStmt = $this->db->prepare(
                'SELECT coop_id FROM branches WHERE id = :branch_id LIMIT 1'
            );
            $branchStmt->execute([':branch_id' => $defaultBranchId]);
            $branch = $branchStmt->fetch(PDO::FETCH_ASSOC);
            $coopId = $branch['coop_id'] ?? null;
        }

        $customFieldKeys = [];
        $customFieldSql = "
            SELECT field_key, label, active
            FROM custom_fields
            WHERE entity_type = 'Member'
              AND branch_id " . ($defaultBranchId === null ? 'IS NULL' : '= :branch_id') . "
              AND coop_id " . ($coopId === null ? 'IS NULL' : '= :coop_id');
        $customFieldStmt = $this->db->prepare($customFieldSql);
        $customFieldParams = [];
        if ($defaultBranchId !== null) {
            $customFieldParams[':branch_id'] = $defaultBranchId;
        }
        if ($coopId !== null) {
            $customFieldParams[':coop_id'] = $coopId;
        }
        $customFieldStmt->execute($customFieldParams);
        $activeCustomFieldKeys = [];
        foreach ($customFieldStmt->fetchAll(PDO::FETCH_ASSOC) as $customField) {
            $fieldKey = trim((string) ($customField['field_key'] ?? ''));
            if ($fieldKey === '') {
                continue;
            }
            // print_r($fieldKey);
            // return [];
            $normalizedFieldKey = $this->normalizeImportFieldName($fieldKey);
            $customFieldKeys[$normalizedFieldKey] = $fieldKey;
            $activeCustomFieldKeys[$normalizedFieldKey] = (bool) ($customField['active'] ?? false);
            $label = trim((string) ($customField['label'] ?? ''));
            if ($label !== '') {
                $normalizedLabel = $this->normalizeImportFieldName($label);
                if (!isset($customFieldKeys[$normalizedLabel])) {
                    $customFieldKeys[$normalizedLabel] = $fieldKey;
                }
            }
        }

        $customFieldInsertSql = "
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
            ) VALUES (
                :id,
                :branch_id,
                :coop_id,
                'Member',
                :field_key,
                :label,
                'Text',
                '[]',
                0,
                1,
                0
            )
        ";
        if ($this->db->getAttribute(PDO::ATTR_DRIVER_NAME) === 'sqlite') {
            $customFieldInsertSql = str_replace(
                'INSERT INTO',
                'INSERT OR IGNORE INTO',
                $customFieldInsertSql
            );
        } else {
            $customFieldInsertSql .= ' ON DUPLICATE KEY UPDATE active = 1';
        }
        $customFieldInsertStmt = $this->db->prepare($customFieldInsertSql);

        $sql = "
            INSERT INTO members (
                id,
                member_no,
                branch_id,
                member_type_id,
                first_name,
                last_name,
                middle_name,
                gender,
                birthdate,
                email,
                phone,
                address,
                status,
                joined_date,
                custom_field_values
            ) VALUES (
                :id,
                :member_no,
                :branch_id,
                :member_type_id,
                :first_name,
                :last_name,
                :middle_name,
                :gender,
                :birthdate,
                :email,
                :phone,
                :address,
                :status,
                :joined_date,
                :custom_field_values
            )
        ";

        $stmt = $this->db->prepare($sql);
        $inserted = 0;

        $this->db->beginTransaction();

        try {
            foreach ($members as $index => $member) {
                if (!is_array($member)) {
                    throw new \InvalidArgumentException(
                        "Invalid member data at index {$index}."
                    );
                }

                $normalizedMember = [];
                foreach ($member as $key => $value) {
                    $normalizedKey = $this->normalizeImportFieldName((string) $key);
                    if ($normalizedKey !== '' && !array_key_exists($normalizedKey, $normalizedMember)) {
                        $normalizedMember[$normalizedKey] = $value;
                    }
                }

                $memberKindRaw = strtolower(trim((string) ($this->findImportValue($normalizedMember, [
                    'member_kind',
                    'member_category',
                    'account_kind',
                ]) ?? '')));
                $entityNameImport = trim((string) ($this->findImportValue($normalizedMember, [
                    'entity_name',
                    'organization_name',
                    'agency_name',
                    'company_name',
                ]) ?? ''));
                $entityTypeImport = trim((string) ($this->findImportValue($normalizedMember, [
                    'entity_type',
                    'organization_type',
                ]) ?? ''));
                $contactPersonImport = trim((string) ($this->findImportValue($normalizedMember, [
                    'contact_person',
                    'authorized_representative',
                    'representative',
                ]) ?? ''));
                $registrationNoImport = trim((string) ($this->findImportValue($normalizedMember, [
                    'registration_no',
                    'sec_no',
                    'cda_no',
                ]) ?? ''));

                $firstName = trim((string) ($this->findImportValue($normalizedMember, [
                    'first_name',
                    'first_name_separate',
                    'first_name_mi',
                ]) ?? ''));
                $lastName = trim((string) ($this->findImportValue($normalizedMember, [
                    'last_name',
                    'last_name_separate',
                    'full_name_last_name',
                    'surname',
                    'family_name',
                ]) ?? ''));
                $middleName = trim((string) ($this->findImportValue($normalizedMember, [
                    'middle_name',
                    'middle_name_separate',
                    'middle_initial',
                ]) ?? ''));

                $isEntityRow = in_array($memberKindRaw, ['entity', 'organization', 'org', 'non_person', 'non-person', 'institution'], true)
                    || $entityNameImport !== '';

                if ($isEntityRow) {
                    $resolvedEntityName = $entityNameImport !== '' ? $entityNameImport : ($firstName !== '' ? $firstName : trim((string) ($this->findImportValue($normalizedMember, ['full_name', 'name', 'member_name']) ?? '')));
                    $firstName = $resolvedEntityName;
                    $lastName = '';
                    $middleName = '';
                    $entityNameImport = $resolvedEntityName;
                }

                $memberNoValue = $this->findImportValue($normalizedMember, [
                    'member_no',
                    'member_number',
                    'member_id_number',
                    'member_id_no',
                ]);
                if ($memberNoValue === null && count($members) === 1) {
                    $memberNoValue = $data['member_no'] ?? null;
                }
                $memberNo = trim((string) ($memberNoValue ?? ''));
                if ($memberNo === '') {
                    $memberNo = 'MEM-' . date('Y') . '-' . str_pad(
                        (string) mt_rand(1, 99999),
                        5,
                        '0',
                        STR_PAD_LEFT
                    );
                }

                if ($isEntityRow) {
                    if ($firstName === '' || $memberNo === '') {
                        throw new \InvalidArgumentException(
                            "Entity name and member number are required at index {$index}."
                        );
                    }
                } elseif ($firstName === '' || $lastName === '' || $memberNo === '') {
                    throw new \InvalidArgumentException(
                        "First name, last name, and member number are required at index {$index}."
                    );
                }

                $branchId = $defaultBranchId;

                $memberTypeId = $this->findImportValue($normalizedMember, [
                    'member_type_id',
                    'member_type',
                ]) ?? $defaultMemberTypeId;

                if (empty($branchId) || empty($memberTypeId)) {
                    throw new \InvalidArgumentException(
                        "Branch ID and member type ID are required at index {$index}."
                    );
                }

                $gender = $this->findImportValue($normalizedMember, ['gender']) ?? 'Other';
                if ($gender === 'M') {
                    $gender = 'Male';
                } elseif ($gender === 'F') {
                    $gender = 'Female';
                }

                if (!in_array($gender, ['Male', 'Female', 'Other'], true)) {
                    $gender = 'Other';
                }

                $birthdate = $this->findImportValue($normalizedMember, [
                    'birthdate',
                    'date_of_birth',
                    'dob',
                ]);
                if (!empty($birthdate)) {
                    $date = date_create($birthdate);

                    $birthdate = $date
                        ? $date->format('Y-m-d')
                        : null;
                }

                if ($isEntityRow && empty($birthdate)) {
                    $birthdate = '1900-01-01';
                } elseif (!$this->isValidDate($birthdate)) {
                    throw new \InvalidArgumentException(
                        "Invalid birthdate at index {$index}."
                    );
                }

                $joinedDate = $this->findImportValue($normalizedMember, [
                    'joined_date',
                    'date_joined',
                ]);

                if (!$this->isValidDate($joinedDate)) {
                    $joinedDate = date('Y-m-d');
                }

                $status = $this->findImportValue($normalizedMember, ['status'])
                    ?? 'Pending Approval';

                $allowedStatuses = [
                    'Active',
                    'Pending Approval',
                    'Inactive',
                    'Terminated',
                    'Deceased',
                ];

                if (!in_array($status, $allowedStatuses, true)) {
                    $status = 'Pending Approval';
                }

                /*
                 * Start with the supplied custom fields.
                 * Preserve nested values such as uploaded file metadata.
                 */
                $customFields = $this->findImportValue($normalizedMember, [
                    'custom_field_values',
                ]) ?? [];

                if (is_string($customFields)) {
                    $decoded = json_decode($customFields, true);

                    if (json_last_error() !== JSON_ERROR_NONE) {
                        throw new \InvalidArgumentException(
                            "Invalid custom field JSON at index {$index}."
                        );
                    }

                    $customFields = $decoded;
                }

                if (!is_array($customFields)) {
                    throw new \InvalidArgumentException(
                        "Custom field values must be an array or JSON object at index {$index}."
                    );
                }

                $standardFields = array_fill_keys(array_map(
                    fn(string $field): string => $this->normalizeImportFieldName($field),
                    [
                        'id',
                        'member_no',
                        'member_number',
                        'member_id_number',
                        'member_id_no',
                        'branch_id',
                        'member_type_id',
                        'member_type',
                        'first_name',
                        'first_name_separate',
                        'first_name_mi',
                        'last_name',
                        'last_name_separate',
                        'full_name_last_name',
                        'surname',
                        'family_name',
                        'middle_name',
                        'middle_name_separate',
                        'middle_initial',
                        'gender',
                        'birthdate',
                        'date_of_birth',
                        'dob',
                        'email',
                        'email_address',
                        'phone',
                        'contact_telephone_mobile',
                        'mobile_number',
                        'mobile_no',
                        'mobile_phone',
                        'contact_number',
                        'telephone',
                        'address',
                        'residential_address',
                        'status',
                        'joined_date',
                        'date_joined',
                        'created_at',
                        'updated_at',
                        'custom_field_values',
                    ]
                ), true);

                foreach ($member as $key => $value) {
                    $normalizedKey = $this->normalizeImportFieldName((string) $key);
                    if ($normalizedKey === '' || isset($standardFields[$normalizedKey])) {
                        continue;
                    }

                    $customKey = $customFieldKeys[$normalizedKey] ?? (string) $key;
                    $customFields[$customKey] = $value;
                }

                $mappedCustomFields = [];
                foreach ($customFields as $key => $value) {
                    $normalizedKey = $this->normalizeImportFieldName((string) $key);
                    $customKey = $customFieldKeys[$normalizedKey]
                        ?? $this->normalizeImportFieldKey((string) $key);
                    if ($customKey === '') {
                        throw new \InvalidArgumentException(
                            "Custom field key is empty at index {$index}."
                        );
                    }

                    $mappedCustomFields[$customKey] = $value;
                }
                $customFields = $mappedCustomFields;
                if ($isEntityRow) {
                    $customFields['member_kind'] = 'entity';
                    $customFields['is_entity'] = true;
                    $customFields['entity_name'] = $entityNameImport;
                    if ($entityTypeImport !== '') {
                        $customFields['entity_type'] = $entityTypeImport;
                    }
                    if ($contactPersonImport !== '') {
                        $customFields['contact_person'] = $contactPersonImport;
                    }
                    if ($registrationNoImport !== '') {
                        $customFields['registration_no'] = $registrationNoImport;
                    }
                }

                foreach ($customFields as $key => $value) {
                    $normalizedKey = $this->normalizeImportFieldName((string) $key);
                    if (!empty($activeCustomFieldKeys[$normalizedKey])) {
                        continue;
                    }

                    $fieldKey = $customFieldKeys[$normalizedKey] ?? (string) $key;
                    $sourceKey = (string) $key;
                    $label = trim($sourceKey);
                    if ($label === '' || $label === $fieldKey) {
                        $label = ucwords(str_replace('_', ' ', $fieldKey));
                    }

                    $customFieldInsertStmt->execute([
                        ':id' => 'cf_' . bin2hex(random_bytes(8)),
                        ':branch_id' => $branchId,
                        ':coop_id' => $coopId,
                        ':field_key' => $fieldKey,
                        ':label' => $label,
                    ]);

                    $customFieldKeys[$normalizedKey] = $fieldKey;
                    $activeCustomFieldKeys[$normalizedKey] = true;
                }

                $customJson = json_encode(
                    (object) $customFields,
                    JSON_UNESCAPED_UNICODE
                    | JSON_UNESCAPED_SLASHES
                    | JSON_INVALID_UTF8_SUBSTITUTE
                    | JSON_THROW_ON_ERROR
                );

                $stmt->execute([
                    ':id' => $this->findImportValue($normalizedMember, ['id'])
                        ?? 'mem_' . bin2hex(random_bytes(8)),
                    ':member_no' => $memberNo,
                    ':branch_id' => $branchId,
                    ':member_type_id' => $memberTypeId,
                    ':first_name' => $firstName,
                    ':last_name' => $lastName,
                    ':middle_name' => $middleName !== ''
                        ? $middleName
                        : null,
                    ':gender' => $gender,
                    ':birthdate' => $birthdate,
                    ':email' => !empty($this->findImportValue($normalizedMember, ['email', 'email_address']))
                        ? trim((string) $this->findImportValue($normalizedMember, ['email', 'email_address']))
                        : null,
                    ':phone' => trim((string) (
                        $this->findImportValue($normalizedMember, [
                            'contact_telephone_mobile',
                            'phone',
                            'mobile_number',
                            'mobile_no',
                            'mobile_phone',
                            'contact_number',
                            'telephone',
                        ])
                        ?? ''
                    )),
                    ':address' => trim((string) (
                        $this->findImportValue($normalizedMember, [
                            'residential_address',
                            'address',
                        ])
                        ?? ''
                    )),
                    ':status' => $status,
                    ':joined_date' => $joinedDate,
                    ':custom_field_values' => $customJson,
                ]);

                $inserted++;
            }

            $this->db->commit();

            return [
                'success' => true,
                'inserted' => $inserted,
                'message' => "{$inserted} member(s) inserted successfully.",
            ];
        } catch (\Throwable $e) {
            if ($this->db->inTransaction()) {
                $this->db->rollBack();
            }

            throw new \RuntimeException(
                'Failed to insert members: ' . $e->getMessage(),
                0,
                $e
            );
        }
    }

    private function normalizeImportFieldName(string $fieldName): string
    {
        $fieldName = preg_replace('/^\xEF\xBB\xBF/', '', trim($fieldName))
            ?? trim($fieldName);
        return strtolower(preg_replace('/[^a-z0-9]+/i', '', $fieldName) ?? '');
    }

    private function normalizeImportFieldKey(string $fieldName): string
    {
        $fieldName = preg_replace('/^\xEF\xBB\xBF/', '', trim($fieldName))
            ?? trim($fieldName);
        $fieldName = preg_replace('/([a-z0-9])([A-Z])/', '$1_$2', $fieldName)
            ?? $fieldName;

        return trim(
            strtolower(preg_replace('/[^a-z0-9]+/i', '_', $fieldName) ?? ''),
            '_'
        );
    }

    private function findImportValue(array $normalizedMember, array $aliases): mixed
    {
        foreach ($aliases as $alias) {
            $normalizedAlias = $this->normalizeImportFieldName($alias);
            if (array_key_exists($normalizedAlias, $normalizedMember)) {
                $value = $normalizedMember[$normalizedAlias];
                if ($value !== null && (!is_string($value) || trim($value) !== '')) {
                    return $value;
                }
            }
        }

        return null;
    }

    private function isValidDate(mixed $value): bool
    {
        if (!is_string($value) || $value === '') {
            return false;
        }

        $date = \DateTimeImmutable::createFromFormat('!Y-m-d', $value);

        return $date !== false
            && $date->format('Y-m-d') === $value;
    }

    /**
     * Get all members with optional filters
     */
    public function all(?string $branchId = null, ?string $status = null, ?string $search = null): array
    {
        $sql = "SELECT m.*, b.name AS branch_name, mt.name AS member_type_name
                FROM members m
                LEFT JOIN branches b ON m.branch_id = b.id
                LEFT JOIN member_types mt ON m.member_type_id = mt.id
                WHERE 1=1";
        $params = [];

        BranchScope::appendCondition($sql, $params, 'm.branch_id', $branchId);

        if ($status && $status !== 'all') {
            $sql .= " AND m.status = :status";
            $params['status'] = $status;
        }

        if ($search) {
            $sql .= " AND (m.first_name LIKE :search OR m.last_name LIKE :search OR m.member_no LIKE :search OR m.phone LIKE :search)";
            $params['search'] = "%$search%";
        }

        $sql .= " ORDER BY m.created_at DESC";

        $stmt = $this->db->prepare($sql);
        $stmt->execute($params);
        $members = $stmt->fetchAll(PDO::FETCH_ASSOC);

        foreach ($members as &$member) {
            if (isset($member['custom_field_values']) && is_string($member['custom_field_values'])) {
                $member['custom_field_values'] = json_decode($member['custom_field_values'], true) ?: [];
            }
            $member = $this->hydrateEntityAttributes($member);
        }

        return $members;
    }

    /**
     * Hydrate non-person entity attributes from custom_field_values onto member rows.
     */
    private function hydrateEntityAttributes(array $member): array
    {
        $cf = is_array($member['custom_field_values'] ?? null) ? $member['custom_field_values'] : [];
        $kind = (string)($member['member_kind'] ?? $cf['member_kind'] ?? '');
        $entityName = trim((string)($member['entity_name'] ?? $cf['entity_name'] ?? ''));
        $isEntity = $kind === 'entity' || !empty($member['is_entity']) || !empty($cf['is_entity']) || ($entityName !== '' && trim((string)($member['last_name'] ?? '')) === '');

        $member['member_kind'] = $isEntity ? 'entity' : ($kind ?: 'individual');
        $member['is_entity'] = $isEntity;
        if ($isEntity) {
            $member['entity_name'] = $entityName !== '' ? $entityName : trim((string)($member['first_name'] ?? ''));
            $member['entity_type'] = (string)($member['entity_type'] ?? $cf['entity_type'] ?? 'Organization');
            $member['contact_person'] = (string)($member['contact_person'] ?? $cf['contact_person'] ?? '');
            $member['registration_no'] = (string)($member['registration_no'] ?? $cf['registration_no'] ?? '');
            if (($member['birthdate'] ?? '') === '1900-01-01') {
                $member['birthdate'] = '';
            }
        }
        return $member;
    }

    /**
     * Find member by ID or Member Number
     */
    public function find(string $id): ?array
    {
        $sql = "
            SELECT m.*, b.name AS branch_name, mt.name AS member_type_name
            FROM members m
            LEFT JOIN branches b ON m.branch_id = b.id
            LEFT JOIN member_types mt ON m.member_type_id = mt.id
            WHERE (m.id = :id OR m.member_no = :member_no)
        ";
        $params = ['id' => $id, 'member_no' => $id];
        BranchScope::appendCondition($sql, $params, 'm.branch_id');
        $stmt = $this->db->prepare($sql . ' LIMIT 1');
        $stmt->execute($params);
        $member = $stmt->fetch(PDO::FETCH_ASSOC);

        if ($member) {
            if (isset($member['custom_field_values']) && is_string($member['custom_field_values'])) {
                $member['custom_field_values'] = json_decode($member['custom_field_values'], true) ?: [];
            }
            return $this->hydrateEntityAttributes($member);
        }

        return null;
    }

    /**
     * Create a new member
     */
    public function create(array $data): array
    {
        $id = $data['id'] ?? ('mem_' . bin2hex(random_bytes(6)));
        $memberNo = $data['member_no'] ?? ('MEM-' . date('Y') . '-' . str_pad((string)mt_rand(1, 99999), 5, '0', STR_PAD_LEFT));
        $isEntity = ($data['member_kind'] ?? '') === 'entity'
            || !empty($data['is_entity'])
            || (!empty($data['entity_name']) && empty($data['last_name']));

        $customValues = is_array($data['custom_field_values'] ?? null) ? $data['custom_field_values'] : [];
        $firstName = $isEntity
            ? trim((string)($data['entity_name'] ?? $data['first_name'] ?? ''))
            : trim((string)($data['first_name'] ?? ''));
        $lastName = $isEntity ? '' : trim((string)($data['last_name'] ?? ''));
        $middleName = $isEntity ? null : ($data['middle_name'] ?? null);
        $rawGender = (string)($data['gender'] ?? 'Male');
        $dbGender = in_array($rawGender, ['Male', 'Female', 'Other'], true) ? $rawGender : 'Other';
        $rawBirthdate = trim((string)($data['birthdate'] ?? ''));
        $dbBirthdate = $rawBirthdate !== '' ? $rawBirthdate : ($isEntity ? '1900-01-01' : date('Y-m-d', strtotime('-25 years')));

        if ($isEntity) {
            $customValues['member_kind'] = 'entity';
            $customValues['is_entity'] = true;
            $customValues['entity_name'] = $firstName;
            $customValues['entity_type'] = (string)($data['entity_type'] ?? $customValues['entity_type'] ?? 'Government Agency');
            if (!empty($data['contact_person'])) {
                $customValues['contact_person'] = trim((string)$data['contact_person']);
            }
            if (!empty($data['registration_no'])) {
                $customValues['registration_no'] = trim((string)$data['registration_no']);
            }
        } else {
            $customValues['member_kind'] = 'individual';
            $customValues['is_entity'] = false;
        }

        $sql = "INSERT INTO members (
            id, member_no, branch_id, member_type_id, first_name, last_name, middle_name,
            gender, birthdate, email, phone, address, status, joined_date, custom_field_values
        ) VALUES (
            :id, :member_no, :branch_id, :member_type_id, :first_name, :last_name, :middle_name,
            :gender, :birthdate, :email, :phone, :address, :status, :joined_date, :custom_field_values
        )";

        $stmt = $this->db->prepare($sql);
        $stmt->execute([
            'id'                  => $id,
            'member_no'           => $memberNo,
            'branch_id'           => $data['branch_id'],
            'member_type_id'      => $data['member_type_id'] ?? 'mt_regular',
            'first_name'          => $firstName,
            'last_name'           => $lastName,
            'middle_name'         => $middleName,
            'gender'              => $dbGender,
            'birthdate'           => $dbBirthdate,
            'email'               => $data['email'] ?? null,
            'phone'               => $data['phone'] ?? '',
            'address'             => $data['address'] ?? '',
            'status'              => $data['status'] ?? 'Active',
            'joined_date'         => $data['joined_date'] ?? date('Y-m-d'),
            'custom_field_values' => json_encode($customValues, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE),
        ]);

        $this->audit->recordAuditTrail(
            'members',
            'None',
            ['id' => $id, 'member_no' => $memberNo, 'branch_id' => $data['branch_id'], 'member_kind' => $isEntity ? 'entity' : 'individual'],
            (string)($data['created_by'] ?? 'System'),
            $isEntity ? 'Entity created' : 'Member created',
            'CREATE'
        );

        return $this->find($id) ?? [];
    }

    /**
     * Update an existing member
     */
    public function update(string $id, array $data): ?array
    {
        $existing = $this->find($id);
        if (!$existing) {
            return null;
        }

        $existingCf = is_array($existing['custom_field_values'] ?? null) ? $existing['custom_field_values'] : [];
        $incomingCf = is_array($data['custom_field_values'] ?? null) ? $data['custom_field_values'] : [];
        $hasEntityUpdate = array_key_exists('member_kind', $data)
            || array_key_exists('is_entity', $data)
            || array_key_exists('entity_name', $data)
            || array_key_exists('entity_type', $data)
            || array_key_exists('contact_person', $data)
            || array_key_exists('registration_no', $data);

        $isEntity = ($data['member_kind'] ?? $existing['member_kind'] ?? 'individual') === 'entity' || !empty($data['is_entity']);
        if ($hasEntityUpdate) {
            if ($isEntity) {
                $entityName = trim((string)($data['entity_name'] ?? $data['first_name'] ?? $existing['entity_name'] ?? $existing['first_name'] ?? ''));
                $data['first_name'] = $entityName;
                $data['last_name'] = '';
                $data['middle_name'] = null;
                if (isset($data['birthdate']) && trim((string)$data['birthdate']) === '') {
                    $data['birthdate'] = '1900-01-01';
                }
                if (isset($data['gender']) && !in_array($data['gender'], ['Male', 'Female', 'Other'], true)) {
                    $data['gender'] = 'Other';
                }
                $incomingCf['member_kind'] = 'entity';
                $incomingCf['is_entity'] = true;
                $incomingCf['entity_name'] = $entityName;
                $incomingCf['entity_type'] = (string)($data['entity_type'] ?? $incomingCf['entity_type'] ?? $existing['entity_type'] ?? 'Organization');
                $incomingCf['contact_person'] = (string)($data['contact_person'] ?? $incomingCf['contact_person'] ?? $existing['contact_person'] ?? '');
                $incomingCf['registration_no'] = (string)($data['registration_no'] ?? $incomingCf['registration_no'] ?? $existing['registration_no'] ?? '');
            } else {
                $incomingCf['member_kind'] = 'individual';
                $incomingCf['is_entity'] = false;
                $incomingCf['entity_name'] = '';
            }
            $data['custom_field_values'] = array_merge($existingCf, $incomingCf);
        } elseif (array_key_exists('custom_field_values', $data)) {
            $data['custom_field_values'] = array_merge($existingCf, $incomingCf);
        }

        if (isset($data['gender']) && !in_array($data['gender'], ['Male', 'Female', 'Other'], true)) {
            $data['gender'] = 'Other';
        }
        if (isset($data['birthdate']) && trim((string)$data['birthdate']) === '') {
            $data['birthdate'] = '1900-01-01';
        }

        $fields = [];
        $params = ['id' => $id];

        $allowed = [
            'first_name',
            'last_name',
            'middle_name',
            'gender',
            'birthdate',
            'email',
            'phone',
            'address',
            'status',
            'branch_id',
            'member_type_id',
            'joined_date',
        ];

        foreach ($allowed as $field) {
            if (array_key_exists($field, $data)) {
                $fields[] = "{$field} = :{$field}";
                $params[$field] = $data[$field];
            }
        }

        if (array_key_exists('custom_field_values', $data)) {
            $fields[] = 'custom_field_values = :custom_field_values';

            $params['custom_field_values'] = json_encode(
                $data['custom_field_values'],
                JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE
            );
        }

        if (empty($fields)) {
            return $this->find($id);
        }

        $sql = "
        UPDATE members
        SET " . implode(', ', $fields) . "
        WHERE id = :id
    ";
        BranchScope::appendCondition($sql, $params, 'branch_id');

        $stmt = $this->db->prepare($sql);
        $stmt->execute($params);

        if ($stmt->rowCount() > 0) {
            $this->audit->recordAuditTrail(
                'members',
                ['id' => $id],
                ['id' => $id, 'updated_fields' => array_values(array_intersect_key($data, array_flip([...$allowed, 'custom_field_values'])))],
                (string)($data['updated_by'] ?? 'System'),
                'Member updated',
                'UPDATE'
            );
        }

        return $this->find($id);
    }

    /**
     * Delete a member
     */
    public function delete(string $id): bool
    {
        $sql = 'DELETE FROM members WHERE id = :id';
        $params = ['id' => $id];
        BranchScope::appendCondition($sql, $params, 'branch_id');
        $stmt = $this->db->prepare($sql);
        $stmt->execute($params);
        $deleted = $stmt->rowCount() > 0;
        if ($deleted) {
            $this->audit->recordAuditTrail(
                'members',
                ['id' => $id],
                'None',
                'System',
                'Member deleted',
                'DELETE'
            );
        }
        return $deleted;
    }

    /**
     * Get member comprehensive statement / portfolio
     */
    /**
     * Get member comprehensive statement / portfolio
     */
    public function getMemberReport(string $id): array
    {
        $member = $this->find($id);

        if (!$member) {
            return [];
        }

        // =========================================================
        // Loans
        // =========================================================

        $loanStmt = $this->db->prepare("
        SELECT l.*, lp.name AS product_name
        FROM loans l
        LEFT JOIN loan_products lp ON l.loan_product_id = lp.id
        WHERE l.member_id = ?
        ORDER BY l.disbursement_date DESC");

        $loanStmt->execute([$id]);

        $loans = $loanStmt->fetchAll(PDO::FETCH_ASSOC);


        // =========================================================
        // Savings
        // =========================================================

        $savingsStmt = $this->db->prepare("
        SELECT sa.*, sp.name AS product_name
        FROM savings_accounts sa
        LEFT JOIN savings_products sp
            ON sa.savings_product_id = sp.id
        WHERE sa.member_id = ?");

        $savingsStmt->execute([$id]);

        $savings = $savingsStmt->fetchAll(PDO::FETCH_ASSOC);


        // =========================================================
        // Share Capital Accounts & Dedicated Transactions
        // =========================================================

        $scStmt = $this->db->prepare("
        SELECT *
        FROM share_capital_accounts
        WHERE member_id = ?");

        $scStmt->execute([$id]);

        $shareCapital = $scStmt->fetchAll(PDO::FETCH_ASSOC);

        $scTxStmt = $this->db->prepare("
        SELECT 
            sct.id,
            sct.share_account_id,
            sct.member_id,
            sct.transaction_date,
            sct.type,
            sct.amount,
            sct.shares,
            sct.receipt_no,
            sct.created_at,
            sca.account_number,
            sca.status AS account_status
        FROM share_capital_transactions sct
        INNER JOIN share_capital_accounts sca
            ON sca.id = sct.share_account_id
        WHERE sct.member_id = ?
        ORDER BY sct.transaction_date DESC, sct.created_at DESC");

        $scTxStmt->execute([$id]);

        $shareCapitalTransactions = $scTxStmt->fetchAll(PDO::FETCH_ASSOC);


        // =========================================================
        // Journal Vouchers
        // Manual and System JVs for this member
        // =========================================================

        $jvStmt = $this->db->prepare("
        SELECT DISTINCT
            je.id,
            je.voucher_number,
            je.posting_date,
            je.description,
            je.reference_type,
            je.total_debit,
            je.total_credit,
            je.status,
            je.created_by
        FROM journal_entries je
        LEFT JOIN journal_lines jl
            ON je.id = jl.journal_entry_id
        WHERE je.reference_id = ?
           OR jl.subsidiary_id = ?
           OR je.description LIKE ?
        ORDER BY je.posting_date DESC");

        $memberName = '%' . ($member['first_name'] ?? '') . '%';

        $jvStmt->execute([
            $id,
            $id,
            $memberName
        ]);

        $journalVouchers = $jvStmt->fetchAll(PDO::FETCH_ASSOC);


        // =========================================================
        // Journal Voucher Lines
        // =========================================================

        /*
     * Get all journal lines belonging to the journal vouchers
     * found above.
     */

        $journalLinesByEntry = [];

        if (!empty($journalVouchers)) {

            $journalEntryIds = array_column(
                $journalVouchers,
                'id'
            );

            // Remove empty IDs and duplicates
            $journalEntryIds = array_values(
                array_unique(
                    array_filter($journalEntryIds)
                )
            );

            if (!empty($journalEntryIds)) {

                $placeholders = implode(
                    ',',
                    array_fill(
                        0,
                        count($journalEntryIds),
                        '?'
                    )
                );

                $journalLinesStmt = $this->db->prepare("
                SELECT
                    jl.id,
                    jl.journal_entry_id,
                    jl.account_id,
                    jl.debit,
                    jl.credit,
                    jl.subsidiary_type,
                    jl.subsidiary_id,
                    coa.account_code,
                    coa.name AS account_name
                FROM journal_lines jl
                LEFT JOIN chart_of_accounts coa
                    ON coa.id = jl.account_id
                WHERE jl.journal_entry_id IN ($placeholders)
                ORDER BY jl.journal_entry_id, jl.id
            ");

                $journalLinesStmt->execute(
                    $journalEntryIds
                );

                $journalLines =
                    $journalLinesStmt->fetchAll(PDO::FETCH_ASSOC);


                // Group lines by journal entry ID
                foreach ($journalLines as $line) {

                    $journalEntryId =
                        $line['journal_entry_id'];

                    if (!isset(
                        $journalLinesByEntry[$journalEntryId]
                    )) {
                        $journalLinesByEntry[$journalEntryId] = [];
                    }

                    $journalLinesByEntry[$journalEntryId][] = $line;
                }
            }
        }


        // =========================================================
        // Attach lines to each Journal Voucher
        // =========================================================

        foreach ($journalVouchers as &$voucher) {

            $voucherId = $voucher['id'];

            $voucher['lines'] =
                $journalLinesByEntry[$voucherId] ?? [];
        }

        unset($voucher);


        // =========================================================
        // Transactions
        // =========================================================

        $transactionStmt = $this->db->prepare("
        SELECT * FROM (

            SELECT
                l.id AS transaction_id,
                'LOAN_RELEASE' AS transaction_type,
                l.disbursement_date AS transaction_date,
                l.principal_amount AS amount,
                l.loan_account_no AS reference_number,
                l.loan_account_no AS account_number,
                l.current_balance AS balance_after,
                CONCAT(
                    'Loan disbursement - ',
                    COALESCE(lp.name, 'Loan')
                ) AS description,
                'loan' AS source,
                l.created_at

            FROM loans l

            LEFT JOIN loan_products lp
                ON lp.id = l.loan_product_id

            WHERE l.member_id = :loan_member_id


            UNION ALL


            SELECT
                p.id AS transaction_id,
                'LOAN_PAYMENT' AS transaction_type,
                p.payment_date AS transaction_date,
                p.total_amount AS amount,
                p.receipt_no AS reference_number,
                l.loan_account_no AS account_number,
                l.current_balance AS balance_after,
                CONCAT(
                    'Loan payment - ',
                    l.loan_account_no
                ) AS description,
                'loan' AS source,
                p.created_at

            FROM loan_payments p

            INNER JOIN loans l
                ON l.id = p.loan_id

            WHERE p.member_id = :payment_member_id


            UNION ALL


            SELECT
                st.id AS transaction_id,
                st.type AS transaction_type,
                st.transaction_date,
                st.amount,
                st.transaction_no AS reference_number,
                sa.account_number,
                st.balance_after,
                COALESCE(
                    st.notes,
                    CONCAT('Savings ', st.type)
                ) AS description,
                'savings' AS source,
                st.created_at

            FROM savings_transactions st

            INNER JOIN savings_accounts sa
                ON sa.id = st.savings_account_id

            WHERE st.member_id = :savings_member_id


            UNION ALL


            SELECT
                sct.id AS transaction_id,
                sct.type AS transaction_type,
                sct.transaction_date,
                sct.amount,
                sct.receipt_no AS reference_number,
                sca.account_number,
                NULL AS balance_after,
                CONCAT(
                    'Share capital ',
                    sct.type
                ) AS description,
                'share_capital' AS source,
                sct.created_at

            FROM share_capital_transactions sct

            INNER JOIN share_capital_accounts sca
                ON sca.id = sct.share_account_id

            WHERE sct.member_id = :share_member_id


            UNION ALL


            SELECT DISTINCT
                je.id AS transaction_id,
                je.reference_type AS transaction_type,
                je.posting_date AS transaction_date,
                je.total_debit AS amount,
                je.voucher_number AS reference_number,
                NULL AS account_number,
                NULL AS balance_after,
                je.description,
                'journal' AS source,
                je.posting_date AS created_at

            FROM journal_entries je

            LEFT JOIN journal_lines jl
                ON jl.journal_entry_id = je.id

            WHERE (je.reference_id = :journal_reference_id
               OR jl.subsidiary_id = :journal_subsidiary_id
               OR je.description LIKE :journal_member_name)
               AND (je.reference_type IS NULL OR je.reference_type NOT IN ('SHARE_CAPITAL', 'LOAN_PAYMENT', 'LOAN_DISBURSEMENT', 'SAVINGS_TRANSACTION'))
               AND NOT EXISTS (
                   SELECT 1 FROM share_capital_transactions sct2 
                   WHERE sct2.member_id = :share_member_id_sub 
                   AND (sct2.id = je.reference_id OR sct2.receipt_no = je.voucher_number)
               )

        ) AS member_transactions

        ORDER BY transaction_date DESC, created_at DESC");

        $transactionStmt->execute([
            'loan_member_id'        => $id,
            'payment_member_id'     => $id,
            'savings_member_id'     => $id,
            'share_member_id'       => $id,
            'share_member_id_sub'   => $id,
            'journal_reference_id'  => $id,
            'journal_subsidiary_id' => $id,
            'journal_member_name'   => $memberName,
        ]);

        $transactions =
            $transactionStmt->fetchAll(PDO::FETCH_ASSOC);


        // =========================================================
        // Generate Summary
        // =========================================================

        $summary = $this->generateMemberSummary(
            $loans,
            $savings,
            $shareCapital,
            $transactions,
            $journalVouchers
        );


        // =========================================================
        // Return Report
        // =========================================================
        return [
            'member'             => $member,
            'summary'            => $summary,
            'loans'              => $loans,
            'savings'            => $savings,
            'share_capital'      => $shareCapital,
            'share_transactions' => $shareCapitalTransactions,
            'journal_vouchers'   => $journalVouchers,
            'transactions'       => $transactions
        ];
    }

    /**
     * Generate a financial summary for a member.
     *
     * @param array $loans
     * @param array $savings
     * @param array $shareCapital
     * @param array $transactions
     * @param array $journalVouchers
     * @return array
     */
    private function generateMemberSummary(
        array $loans,
        array $savings,
        array $shareCapital,
        array $transactions,
        array $journalVouchers
    ): array {
        // Total outstanding loan balance
        $loanBalance = array_reduce(
            $loans,
            fn(float $sum, array $loan): float =>
            $sum + (float) ($loan['current_balance'] ?? 0),
            0.0
        );

        // Total savings balance
        $savingsBalance = array_reduce(
            $savings,
            fn(float $sum, array $account): float =>
            $sum + (float) ($account['balance'] ?? 0),
            0.0
        );

        // Total paid-up share capital
        $shareCapitalTotal = array_reduce(
            $shareCapital,
            fn(float $sum, array $account): float =>
            $sum + (float) ($account['paid_up_amount'] ?? 0),
            0.0
        );

        // Membership fees
        // Replace this with the actual membership fee calculation
        $membershipFees = 0.0;

        return [
            'loan_balance' => round($loanBalance, 2),

            'savings_balance' => round($savingsBalance, 2),

            'share_capital' => round($shareCapitalTotal, 2),

            'membership_fees' => round($membershipFees, 2),

            'total_transactions' => count($transactions),

            'jv_count' => count($journalVouchers),
        ];
    }

    /**
     * Get rich member profile for admin dashboard
     */
    public function getMemberProfile(string $id): ?array
    {
        $member = $this->find($id);
        if (!$member) {
            return null;
        }

        // Fetch custom fields config to resolve labels & document types
        $cfStmt = $this->db->query("SELECT * FROM custom_fields ORDER BY display_order ASC");
        $allCustomFields = $cfStmt ? $cfStmt->fetchAll(PDO::FETCH_ASSOC) : [];

        // Parse custom field values
        $customValues = is_array($member['custom_field_values'])
            ? $member['custom_field_values']
            : (json_decode($member['custom_field_values'] ?? '{}', true) ?: []);

        // Financial accounts
        $savingsStmt = $this->db->prepare("
            SELECT sa.*, sp.name AS product_name
            FROM savings_accounts sa
            LEFT JOIN savings_products sp ON sa.savings_product_id = sp.id
            WHERE sa.member_id = ?
        ");
        $savingsStmt->execute([$member['id']]);
        $savings = $savingsStmt->fetchAll(PDO::FETCH_ASSOC);

        $scStmt = $this->db->prepare("
            SELECT * FROM share_capital_accounts WHERE member_id = ?
        ");
        $scStmt->execute([$member['id']]);
        $shareAccounts = $scStmt->fetchAll(PDO::FETCH_ASSOC);

        $loanStmt = $this->db->prepare("
            SELECT l.*, lp.name AS product_name
            FROM loans l
            LEFT JOIN loan_products lp ON l.loan_product_id = lp.id
            WHERE l.member_id = ?
            ORDER BY l.disbursement_date DESC
        ");
        $loanStmt->execute([$member['id']]);
        $loans = $loanStmt->fetchAll(PDO::FETCH_ASSOC);

        // Document resolution (ID photo, member photo, birth cert, marriage cert, etc.)
        $documents = [];
        $standardDocKeys = ['member_photo', 'id_photo', 'birth_certificate', 'marriage_certificate', 'supporting_docs', 'proof_of_billing'];

        foreach ($allCustomFields as $cf) {
            $key = $cf['field_key'] ?? $cf['field_name'] ?? '';
            $type = strtoupper((string)($cf['field_type'] ?? ''));
            $isDocType = in_array($type, ['FILE', 'IMAGE', 'DOCUMENT', 'PDF']) || in_array($key, $standardDocKeys);

            if ($isDocType) {
                $val = $customValues[$key] ?? null;
                $documents[$key] = [
                    'field_key'   => $key,
                    'label'       => $cf['label'] ?? $cf['field_label'] ?? ucwords(str_replace('_', ' ', $key)),
                    'type'        => $cf['field_type'] ?? 'File',
                    'required'    => (bool)($cf['is_required'] ?? false),
                    'value'       => $val,
                    'has_file'    => !empty($val)
                ];
            }
        }

        // Add standard KYC keys if not already defined in custom_fields
        $knownDocs = [
            'member_photo'        => ['label' => 'Member Photo (2x2 / Portrait)', 'type' => 'Image'],
            'id_photo'            => ['label' => 'Valid Government ID Photo', 'type' => 'Image'],
            'birth_certificate'   => ['label' => 'Birth Certificate (PSA / NSO)', 'type' => 'PDF'],
            'marriage_certificate' => ['label' => 'Marriage Certificate / Contract', 'type' => 'PDF'],
            'supporting_docs'     => ['label' => 'Supporting Documents / Attachments', 'type' => 'File'],
        ];

        foreach ($knownDocs as $k => $info) {
            if (!isset($documents[$k])) {
                $val = $customValues[$k] ?? null;
                $documents[$k] = [
                    'field_key' => $k,
                    'label'     => $info['label'],
                    'type'      => $info['type'],
                    'required'  => false,
                    'value'     => $val,
                    'has_file'  => !empty($val)
                ];
            }
        }

        $totalSavings = array_reduce($savings, fn($s, $a) => $s + (float)($a['balance'] ?? 0), 0.0);
        $totalShareCapital = array_reduce($shareAccounts, fn($s, $a) => $s + (float)($a['paid_up_amount'] ?? 0), 0.0);
        $totalLoanBalance = array_reduce($loans, fn($s, $l) => $s + (float)($l['current_balance'] ?? 0), 0.0);

        return [
            'member'            => $member,
            'documents'         => $documents,
            'savings_accounts'  => $savings,
            'share_capital'     => $shareAccounts[0] ?? null,
            'loans'             => $loans,
            'stats'             => [
                'total_savings'       => round($totalSavings, 2),
                'total_share_capital' => round($totalShareCapital, 2),
                'total_loan_balance'  => round($totalLoanBalance, 2),
                'active_loans_count'  => count(array_filter($loans, fn($l) => in_array($l['status'] ?? '', ['Active', 'Disbursed', 'Current']))),
            ]
        ];
    }

    /**
     * Attach / update document for a member
     */
    public function updateMemberDocument(
        string $memberId,
        string $docKey,
        array $document
    ): ?array {
        $member = $this->find($memberId);

        if (!$member) {
            return null;
        }

        $customFieldValues = [];

        if (!empty($member['custom_field_values'])) {
            if (is_string($member['custom_field_values'])) {
                $customFieldValues = json_decode(
                    $member['custom_field_values'],
                    true
                ) ?: [];
            } elseif (is_array($member['custom_field_values'])) {
                $customFieldValues = $member['custom_field_values'];
            }
        }

        /*
     * Example:
     *
     * custom_field_values:
     * {
     *     "marriage_certificate": {
     *         "name": "Calma, Jordan I. ( Marriage Certificate ).pdf",
     *         "type": "application/pdf",
     *         "path": "/assets/members/mem_000001/...",
     *         "file_name": "...",
     *         "size": 424672,
     *         "uploaded_at": "..."
     *     }
     * }
     */

        $customFieldValues[$docKey] = $document;

        $sql = "
        UPDATE members
        SET custom_field_values = :custom_field_values
        WHERE id = :id
    ";

        $stmt = $this->db->prepare($sql);

        $stmt->execute([
            'id' => $memberId,
            'custom_field_values' => json_encode(
                $customFieldValues,
                JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE
            ),
        ]);

        return $this->find($memberId);
    }

    /**
     * Remove document from member profile
     */
    public function deleteMemberDocument(string $id, string $docKey): ?array
    {
        $member = $this->find($id);
        if (!$member) {
            return null;
        }

        $custom = is_array($member['custom_field_values'])
            ? $member['custom_field_values']
            : (json_decode($member['custom_field_values'] ?? '{}', true) ?: []);

        unset($custom[$docKey]);

        $extraUpdates = [];
        if ($docKey === 'member_photo') {
            $extraUpdates['photo_url'] = null;
        }
        if ($docKey === 'id_photo') {
            $extraUpdates['id_photo_url'] = null;
        }

        return $this->update($id, array_merge(['custom_field_values' => $custom], $extraUpdates));
    }
}
