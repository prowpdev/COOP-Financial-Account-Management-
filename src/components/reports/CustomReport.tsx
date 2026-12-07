import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import { ConfirmationModal } from '../Notice';
import {
  ExcelGridAccountOption,
  ExcelGridCellValue,
  ExcelColumn,
  ExcelGridTable
} from '../common/ExcelGridTable';
import { api } from '../../services/api';
import { Account } from '../../types';

interface CustomReportProps {
  accounts: Account[];
  branchId?: string;
}

export interface CustomReportRow {
  id: string;
  cells: Record<string, ExcelGridCellValue | null>;
}

export interface CustomReportColumn {
  key: string;
  header: string;
}

export interface CustomReportDefinition {
  id: string;
  name: string;
  schemaVersion: 1;
  branchId?: string;
  columns: CustomReportColumn[];
  rows: CustomReportRow[];
}

type PendingDelete =
  | { type: 'row'; rowId: string }
  | { type: 'column'; columnKey: string; columnHeader: string };

const createRows = (columns: CustomReportColumn[]): CustomReportRow[] =>
  Array.from({ length: 10 }, (_, index) => ({
    id: `report-row-${index + 1}`,
    cells: Object.fromEntries(columns.map(column => [column.key, null]))
  }));

const createInitialReport = (branchId?: string): CustomReportDefinition => {
  const columns = [{ key: 'content', header: 'Report Content' }];
  return {
    id: 'custom-report-draft',
    name: 'Custom Report',
    schemaVersion: 1,
    branchId,
    columns,
    rows: createRows(columns)
  };
};

export const CustomReport: React.FC<CustomReportProps> = ({ accounts, branchId }) => {
  const [report, setReport] = useState<CustomReportDefinition>(() => createInitialReport(branchId));
  const [accountOptions, setAccountOptions] = useState<ExcelGridAccountOption[]>([]);
  const [isLoadingBalances, setIsLoadingBalances] = useState(true);
  const [isRefreshingBalances, setIsRefreshingBalances] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [pendingDelete, setPendingDelete] = useState<PendingDelete | null>(null);
  const nextRowNumber = useRef(11);
  const nextColumnNumber = useRef(2);
  const { columns: reportColumns, rows } = report;

  useEffect(() => {
    setReport(current =>
      current.branchId === branchId ? current : { ...current, branchId }
    );
  }, [branchId]);

  useEffect(() => {
    let isCurrent = true;
    let hasLoaded = false;
    let requestSequence = 0;
    const loadBalances = async () => {
      const currentRequest = ++requestSequence;
      if (hasLoaded) {
        setIsRefreshingBalances(true);
      } else {
        setIsLoadingBalances(true);
      }

      try {
        const response = await api.getFinancialReport('trial_balance', branchId);
        if (!isCurrent || currentRequest !== requestSequence) return;
        const accountBalances = Array.isArray(response.data?.accounts) ? response.data.accounts : [];
        const balancesById = new Map<string, number>();
        const balancesByCode = new Map<string, number>();
        accountBalances.forEach((balance: any) => {
          const amount = Number(balance.balance ?? balance.amount ?? balance.net_balance ?? 0);
          const id = String(balance.account_id ?? balance.id ?? '');
          const code = String(balance.account_code ?? balance.code ?? '');
          if (id) balancesById.set(id, amount);
          if (code) balancesByCode.set(code, amount);
        });

        setAccountOptions(
          accounts
            .filter(account => account.is_active !== false && account.active !== false)
            .map(account => {
              const code = String(account.code ?? account.account_code ?? '');
              return {
                id: account.id,
                code,
                name: account.name,
                balance: balancesById.get(account.id) ?? balancesByCode.get(code) ?? 0
              };
            })
        );
        setLoadError('');
      } catch (error) {
        if (!isCurrent || currentRequest !== requestSequence) return;
        setLoadError(error instanceof Error ? error.message : String(error));
      } finally {
        if (isCurrent && currentRequest === requestSequence) {
          hasLoaded = true;
          setIsLoadingBalances(false);
          setIsRefreshingBalances(false);
        }
      }
    };

    const handleDataChanged = () => {
      void loadBalances();
    };

    void loadBalances();
    window.addEventListener('coop:data-changed', handleDataChanged);
    return () => {
      isCurrent = false;
      window.removeEventListener('coop:data-changed', handleDataChanged);
    };
  }, [accounts, branchId]);

  const columns = useMemo<ExcelColumn<CustomReportRow>[]>(
    () => reportColumns.map(column => ({
      key: column.key,
      header: column.header,
      accessor: row => row.cells[column.key],
      width: '260px',
      minWidth: '220px',
      type: 'text',
      sortable: false,
      filterable: false
    })),
    [reportColumns]
  );

  const reportColumnAmounts = useMemo(() => {
    const amountsByColumn: Record<string, number[]> = {};
    reportColumns.forEach(column => {
      let totalAbove = 0;
      amountsByColumn[column.key] = rows.map(row => {
        const cell = row.cells[column.key];
        let amount = 0;
        if (cell?.type === 'account') {
          amount = accountOptions.find(account => account.id === cell.accountId)?.balance || 0;
        } else if (cell?.type === 'total') {
          amount = totalAbove;
        }
        totalAbove += amount;
        return amount;
      });
    });
    return amountsByColumn;
  }, [reportColumns, rows, accountOptions]);

  const handleCellChange = (item: CustomReportRow, columnKey: string, value: ExcelGridCellValue) => {
    setReport(current => ({
      ...current,
      rows: current.rows.map(row =>
        row.id === item.id
          ? { ...row, cells: { ...row.cells, [columnKey]: value } }
          : row
      )
    }));
  };

  const handleAddRow = () => {
    const id = `report-row-${nextRowNumber.current++}`;
    setReport(current => ({
      ...current,
      rows: [
        ...current.rows,
        { id, cells: Object.fromEntries(current.columns.map(column => [column.key, null])) }
      ]
    }));
  };

  const handleAddColumn = () => {
    const number = nextColumnNumber.current++;
    const newColumn = { key: `column-${number}`, header: `Column ${number}` };
    setReport(current => ({
      ...current,
      columns: [...current.columns, newColumn],
      rows: current.rows.map(row => ({
        ...row,
        cells: { ...row.cells, [newColumn.key]: null }
      }))
    }));
  };

  const handleMoveRow = (item: CustomReportRow, direction: 'up' | 'down') => {
    setReport(current => {
      const currentIndex = current.rows.findIndex(row => row.id === item.id);
      const targetIndex = currentIndex + (direction === 'up' ? -1 : 1);
      if (currentIndex < 0 || targetIndex < 0 || targetIndex >= current.rows.length) {
        return current;
      }

      const reorderedRows = [...current.rows];
      [reorderedRows[currentIndex], reorderedRows[targetIndex]] = [
        reorderedRows[targetIndex],
        reorderedRows[currentIndex]
      ];
      return { ...current, rows: reorderedRows };
    });
  };

  const handleRequestRowDelete = (item: CustomReportRow) => {
    setPendingDelete({ type: 'row', rowId: item.id });
  };

  const handleRequestColumnDelete = (columnKey: string) => {
    const column = reportColumns.find(item => item.key === columnKey);
    if (!column || reportColumns.length <= 1) return;
    setPendingDelete({ type: 'column', columnKey, columnHeader: column.header });
  };

  const handleConfirmDelete = () => {
    if (!pendingDelete) return;
    if (pendingDelete.type === 'row') {
      setReport(current => ({
        ...current,
        rows: current.rows.filter(row => row.id !== pendingDelete.rowId)
      }));
    } else {
      const { columnKey } = pendingDelete;
      setReport(current => {
        if (current.columns.length <= 1) return current;
        return {
          ...current,
          columns: current.columns.filter(column => column.key !== columnKey),
          rows: current.rows.map(row => {
            const { [columnKey]: removedCell, ...remainingCells } = row.cells;
            return { ...row, cells: remainingCells };
          })
        };
      });
    }
    setPendingDelete(null);
  };

  const getExportValue = (
    value: ExcelGridCellValue | null | undefined,
    item: CustomReportRow,
    column: ExcelColumn<CustomReportRow>
  ): string => {
    if (!value) return '';
    if (value.type === 'text') {
      return [value.title.trim(), value.description.trim()].filter(Boolean).join('\n');
    }
    if (value.type === 'account') {
      const account = accountOptions.find(option => option.id === value.accountId);
      if (!account) return 'GL account unavailable';
      const balance = new Intl.NumberFormat('en-PH', {
        style: 'currency',
        currency: 'PHP'
      }).format(account.balance);
      return `${account.code} ${account.name}: ${balance}`;
    }

    const rowIndex = rows.findIndex(row => row.id === item.id);
    const amount = reportColumnAmounts[column.key]?.[rowIndex] || 0;
    return `Total: ${new Intl.NumberFormat('en-PH', {
      style: 'currency',
      currency: 'PHP'
    }).format(amount)}`;
  };

  const shouldExportRow = (row: CustomReportRow) =>
    Object.values(row.cells).some(cell =>
      cell !== null &&
      cell !== undefined &&
      (cell.type !== 'text' || Boolean(cell.title.trim() || cell.description.trim()))
    );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/70 px-4 py-3">
        <div>
          <p className="text-sm font-semibold text-slate-100">Build your report</p>
          <p className="mt-1 text-xs text-slate-400">
            Click any cell to add text, choose a GL balance, or calculate a total above it. Use the row arrows to change the order.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-300">
            {rows.length} rows
          </span>
          <span className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-300">
            {reportColumns.length} columns
          </span>
          {isRefreshingBalances && (
            <span className="text-xs text-emerald-300" role="status">Refreshing GL balances…</span>
          )}
        </div>
      </div>
      {loadError && (
        <div role="alert" className="rounded-lg border border-rose-500/30 bg-rose-950/30 px-3 py-2 text-xs text-rose-300">
          Could not load GL account balances: {loadError}
        </div>
      )}
      <ConfirmationModal
        isOpen={Boolean(pendingDelete)}
        title={pendingDelete?.type === 'column' ? 'Delete report column?' : 'Delete report row?'}
        message={
          pendingDelete?.type === 'column'
            ? `Delete "${pendingDelete.columnHeader}" and all of its cell content? This cannot be undone.`
            : 'Delete this row and all of its cell content? This cannot be undone.'
        }
        confirmText="Delete"
        onConfirm={handleConfirmDelete}
        onCancel={() => setPendingDelete(null)}
      />
      <ExcelGridTable
        title="Custom Report Builder"
        subtitle="Click a cell to add text, a live GL balance, or a total. GL values refresh when accounting data changes."
        exportFileName="custom_report"
        data={rows}
        columns={columns}
        getRowId={row => row.id}
        onRowMove={handleMoveRow}
        onRowDelete={handleRequestRowDelete}
        onColumnDelete={handleRequestColumnDelete}
        enablePagination={false}
        defaultDensity="normal"
        readOnly={isLoadingBalances}
        isLoading={isLoadingBalances}
        emptyMessage="Your report grid is empty. Add a row or column to get started."
        exportValue={getExportValue}
        exportRowFilter={shouldExportRow}
        toolbarExtra={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleAddRow}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500/20"
            >
              <Plus className="h-3.5 w-3.5" />
              Add row
            </button>
            <button
              type="button"
              onClick={handleAddColumn}
              className="inline-flex items-center gap-1.5 rounded-lg border border-blue-500/40 bg-blue-500/10 px-3 py-1.5 text-xs font-semibold text-blue-300 transition hover:bg-blue-500/20"
            >
              <Plus className="h-3.5 w-3.5" />
              Add column
            </button>
          </div>
        }
        cellTypeOptions={{
          accounts: accountOptions,
          onChange: handleCellChange
        }}
      />
    </div>
  );
};
