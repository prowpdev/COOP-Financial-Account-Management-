<?php

declare(strict_types=1);

namespace App\Services;

class AmortizationService
{
    /**
     * Generate complete loan amortization schedule
     */
    public static function generateSchedule(
        float $principal,
        float $annualRate,
        int $termMonths,
        string $method = 'Diminishing Balance',
        string $startDate = 'now',
        string $frequency = 'Monthly'
    ): array {
        $schedule = [];
        $balance = round($principal, 2);
        $methodLower = strtolower(trim($method));
        $freqLower = strtolower(trim($frequency));

        $paymentsPerYear = match ($freqLower) {
            'daily' => 365,
            'weekly' => 52,
            'bi-weekly', 'biweekly' => 26,
            'semi-monthly', 'semimonthly' => 24,
            'quarterly' => 4,
            'semi-annually', 'semiannually' => 2,
            'annually', 'annual' => 1,
            default => 12,
        };

        $daysPerPeriod = match ($freqLower) {
            'daily' => 1,
            'weekly' => 7,
            'bi-weekly', 'biweekly' => 14,
            'semi-monthly', 'semimonthly' => 15,
            'quarterly' => 90,
            'semi-annually', 'semiannually' => 180,
            'annually', 'annual' => 365,
            default => 30,
        };

        $totalPeriods = max(1, (int)round(($termMonths / 12) * $paymentsPerYear));
        $periodicRate = ($annualRate / 100) / $paymentsPerYear;

        $startDateObj = new \DateTime($startDate);

        $isPmt = $methodLower === 'pmt'
            || str_starts_with($methodLower, 'pmt')
            || $methodLower === 'equal amortization'
            || $methodLower === 'annuity';

        if ($isPmt) {
            // Equal periodic payment (PMT): P * r / (1 - (1 + r)^-n)
            if ($periodicRate > 0) {
                $rawPmt = ($principal * $periodicRate) / (1 - pow(1 + $periodicRate, -$totalPeriods));
            } else {
                $rawPmt = $principal / $totalPeriods;
            }
            $pmt = round($rawPmt, 2);

            for ($i = 1; $i <= $totalPeriods; $i++) {
                $dueDate = $paymentsPerYear === 12
                    ? (clone $startDateObj)->modify("+$i month")->format('Y-m-d')
                    : (clone $startDateObj)->modify('+' . ($i * $daysPerPeriod) . ' days')->format('Y-m-d');

                $interest = round($balance * $periodicRate, 2);
                $principalPayment = round($pmt - $interest, 2);

                if ($i === $totalPeriods || $principalPayment > $balance) {
                    $principalPayment = round($balance, 2);
                    $totalInstallment = round($principalPayment + $interest, 2);
                    $balance = 0.0;
                } else {
                    $totalInstallment = round($principalPayment + $interest, 2);
                    $balance = max(0.0, round($balance - $principalPayment, 2));
                }

                $schedule[] = [
                    'installment_no'     => $i,
                    'due_date'           => $dueDate,
                    'principal'          => $principalPayment,
                    'interest'           => $interest,
                    'total_installment'  => $totalInstallment,
                    'principal_balance'  => $balance,
                    'status'             => 'Unpaid'
                ];
            }
        } elseif ($methodLower === 'flat rate' || $methodLower === 'flat') {
            // Flat interest calculated upfront
            $totalInterest = round($principal * ($annualRate / 100) * ($termMonths / 12), 2);
            $periodicInterest = round($totalInterest / $totalPeriods, 2);
            $periodicPrincipal = round($principal / $totalPeriods, 2);
            $accumulatedInterest = 0.0;

            for ($i = 1; $i <= $totalPeriods; $i++) {
                $dueDate = $paymentsPerYear === 12
                    ? (clone $startDateObj)->modify("+$i month")->format('Y-m-d')
                    : (clone $startDateObj)->modify('+' . ($i * $daysPerPeriod) . ' days')->format('Y-m-d');

                $p = ($i === $totalPeriods) ? round($balance, 2) : $periodicPrincipal;
                $interest = ($i === $totalPeriods) ? round($totalInterest - $accumulatedInterest, 2) : $periodicInterest;
                $accumulatedInterest = round($accumulatedInterest + $interest, 2);
                $balance = max(0.0, round($balance - $p, 2));

                $schedule[] = [
                    'installment_no'     => $i,
                    'due_date'           => $dueDate,
                    'principal'          => $p,
                    'interest'           => $interest,
                    'total_installment'  => round($p + $interest, 2),
                    'principal_balance'  => $balance,
                    'status'             => 'Unpaid'
                ];
            }
        } else {
            // Standard Diminishing Balance / Simple Interest (Equal Principal Payments)
            $periodicPrincipal = round($principal / $totalPeriods, 2);

            for ($i = 1; $i <= $totalPeriods; $i++) {
                $dueDate = $paymentsPerYear === 12
                    ? (clone $startDateObj)->modify("+$i month")->format('Y-m-d')
                    : (clone $startDateObj)->modify('+' . ($i * $daysPerPeriod) . ' days')->format('Y-m-d');

                $interest = round($balance * $periodicRate, 2);
                $p = ($i === $totalPeriods) ? round($balance, 2) : $periodicPrincipal;
                $balance = max(0.0, round($balance - $p, 2));

                $schedule[] = [
                    'installment_no'     => $i,
                    'due_date'           => $dueDate,
                    'principal'          => $p,
                    'interest'           => $interest,
                    'total_installment'  => round($p + $interest, 2),
                    'principal_balance'  => $balance,
                    'status'             => 'Unpaid'
                ];
            }
        }

        return $schedule;
    }
}
