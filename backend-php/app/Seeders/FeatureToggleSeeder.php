<?php

declare(strict_types=1);

namespace App\Seeders;

use PDO;

class FeatureToggleSeeder
{
    public function __construct(private PDO $db)
    {
    }

    public function run(): array
    {
        $features = [
            ['feat_loans', 'feature_loans', 'Loans & Credit Facility', 'Loan origination, schedules, and repayments', 'Financial Services', 0, date('Y-m-d H:i:s')],
            ['feat_savings', 'feature_savings', 'Savings & Deposits', 'Savings account management and deposits', 'Financial Services', 0, date('Y-m-d H:i:s')],
            ['feat_investments', 'feature_investments', 'Investments & Portfolios', 'Investment account management and portfolio tracking', 'Financial Services', 0, date('Y-m-d H:i:s')],
            ['feat_payments', 'feature_payments', 'Payments & Transfers', 'Payment processing and fund transfers', 'Financial Services', 0, date('Y-m-d H:i:s')],
            ['feat_reporting', 'feature_reporting', 'Reporting & Analytics', 'Advanced reporting and analytics tools for financial data', 'Analytics & Reporting', 0, date('Y-m-d H:i:s')],
            ['feat_notifications', 'feature_notifications', 'Notifications & Alerts', 'Real-time notifications and alerts for account activities', 'User Experience Enhancements', 0, date('Y-m-d H:i:s')],
            ['feat_api_access', 'feature_api_access', 'API Access & Integrations', 'Access to API endpoints for third-party integrations and services.', 'Developer Tools & Integrations', 0, date('Y-m-d H:i:s')],
        ];

        $sql = "
            INSERT INTO feature_toggles (
                id,
                feature_key,
                name,
                description,
                category,
                enabled,
                updated_at
            )
            VALUES (
                :id,
                :feature_key,
                :name,
                :description,
                :category,
                :enabled,
                :updated_at
            )
            ON DUPLICATE KEY UPDATE
                feature_key = VALUES(feature_key),
                name = VALUES(name),
                description = VALUES(description),
                category = VALUES(category),
                enabled = VALUES(enabled),
                updated_at = VALUES(updated_at)
        ";

        $stmt = $this->db->prepare($sql);

        foreach ($features as $feature) {
            $stmt->execute([
                ':id'          => $feature[0],
                ':feature_key' => $feature[1],
                ':name'        => $feature[2],
                ':description' => $feature[3],
                ':category'    => $feature[4],
                ':enabled'     => $feature[5],
                ':updated_at'  => $feature[6],
            ]);
        }

        return $this->getAll();
    }

    public function getAll(): array
    {
        $stmt = $this->db->query("
            SELECT *
            FROM feature_toggles
            ORDER BY category ASC, name ASC
        ");

        return $stmt->fetchAll(PDO::FETCH_ASSOC);
    }
}