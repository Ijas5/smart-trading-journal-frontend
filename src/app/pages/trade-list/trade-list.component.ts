import {
  Component,
  DestroyRef,
  OnInit,
  inject
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterModule } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';

import { ApiService } from '../../services/api.service';

interface Trade {
  id: string;
  trade_date: string;
  pair: string;
  trade_type: string | null;
  profit_loss: number | null;
  notes: string;
}

@Component({
  selector: 'app-trade-list',
  standalone: true,
  imports: [
    CommonModule,
    RouterModule
  ],
  templateUrl: './trade-list.component.html',
  styleUrls: ['./trade-list.component.css']
})
export class TradeListComponent implements OnInit {
  private readonly destroyRef = inject(DestroyRef);

  trades: Trade[] = [];
  userId: string | null = null;

  loading = false;
  loaded = false;

  errorMessage = '';
  actionError = '';
  successMessage = '';

  deletingIds = new Set<string>();

  readonly Math = Math;

  constructor(
    private api: ApiService,
    private router: Router
  ) {}

  ngOnInit(): void {
    this.userId =
      localStorage.getItem('userId')?.trim() || null;

    if (!this.userId) {
      void this.router.navigate(['/login']);
      return;
    }

    this.loadTrades();
  }

  get busy(): boolean {
    return this.loading || this.deletingIds.size > 0;
  }

  loadTrades(): void {
    if (!this.userId || this.busy) {
      return;
    }

    this.loading = true;
    this.loaded = false;

    this.errorMessage = '';
    this.actionError = '';
    this.successMessage = '';
    this.trades = [];

    this.api.getTrades(this.userId)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.loading = false;
        })
      )
      .subscribe({
        next: (response: unknown) => {
          try {
            const data = this.asRecord(response);
            const rows = data?.['trades'];

            if (!Array.isArray(rows)) {
              throw new Error(
                'The response does not contain a trades array.'
              );
            }

            const parsed = rows.map(
              row => this.parseTrade(row)
            );

            const uniqueIds = new Set(
              parsed.map(trade => trade.id)
            );

            if (uniqueIds.size !== parsed.length) {
              throw new Error(
                'The response contains duplicate trade IDs.'
              );
            }

            this.trades = parsed.sort(
              (a, b) =>
                b.trade_date.localeCompare(a.trade_date)
            );

            this.loaded = true;
          } catch (error: unknown) {
            const detail =
              error instanceof Error
                ? error.message
                : 'Unexpected response format.';

            this.errorMessage =
              `Unable to display trades. ${detail}`;
          }
        },

        error: (error: unknown) => {
          this.errorMessage = this.requestError(
            error,
            'Unable to load trades.'
          );
        }
      });
  }

  refresh(): void {
    this.loadTrades();
  }

  resultLabel(trade: Trade): string {
    if (trade.profit_loss === null) {
      return 'Unavailable';
    }

    if (trade.profit_loss > 0) {
      return 'Profit';
    }

    if (trade.profit_loss < 0) {
      return 'Loss';
    }

    return 'Breakeven';
  }

  canEdit(trade: Trade): boolean {
    // The simplified form edits only Quick records.
    // Its Profit/Loss form does not support zero amounts.
    return (
      trade.trade_type === 'Quick' &&
      trade.profit_loss !== null &&
      trade.profit_loss !== 0
    );
  }

  editTrade(trade: Trade): void {
    if (
      this.loading ||
      this.deletingIds.has(trade.id)
    ) {
      return;
    }

    this.actionError = '';
    this.successMessage = '';

    if (!this.canEdit(trade)) {
      this.actionError =
        'This record cannot be edited using the simplified ' +
        'Add Trade form. Its existing data has not been changed.';
      return;
    }

    try {
      localStorage.setItem(
        'editTrade',
        JSON.stringify(trade)
      );
    } catch {
      this.actionError =
        'Unable to prepare this trade for editing. ' +
        'Check browser storage permissions.';
      return;
    }

    void this.router.navigate(
      ['/add-trade'],
      {
        queryParams: {
          edit: 'true'
        }
      }
    );
  }

  deleteTrade(tradeId: string): void {
    if (
      this.loading ||
      this.deletingIds.has(tradeId)
    ) {
      return;
    }

    const trade = this.trades.find(
      item => item.id === tradeId
    );

    if (!trade) {
      return;
    }

    const confirmed = window.confirm(
      `Delete ${trade.pair} on ${trade.trade_date}? ` +
      'This cannot be undone.'
    );

    if (!confirmed) {
      return;
    }

    this.actionError = '';
    this.successMessage = '';
    this.deletingIds.add(tradeId);

    this.api.deleteTrade(tradeId)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.deletingIds.delete(tradeId);
        })
      )
      .subscribe({
        next: () => {
          this.trades = this.trades.filter(
            item => item.id !== tradeId
          );

          this.successMessage =
            `${trade.pair} trade deleted successfully.`;
        },

        error: (error: unknown) => {
          this.actionError = this.requestError(
            error,
            'Unable to confirm deletion. ' +
            'Refresh before trying again.'
          );
        }
      });
  }

  trackByTradeId(
    _index: number,
    trade: Trade
  ): string {
    return trade.id;
  }

  private parseTrade(value: unknown): Trade {
    const raw = this.asRecord(value);

    if (!raw) {
      throw new Error('Invalid trade record.');
    }

    const id = raw['id'];
    const date = raw['trade_date'];
    const pair = raw['pair'];
    const type = raw['trade_type'];

    if (
      (typeof id !== 'string' &&
        typeof id !== 'number') ||
      !String(id).trim() ||
      (typeof id === 'number' &&
        !Number.isFinite(id))
    ) {
      throw new Error('A trade has an invalid ID.');
    }

    if (
      typeof pair !== 'string' ||
      !pair.trim()
    ) {
      throw new Error('A trade has no valid pair.');
    }

    if (typeof date !== 'string') {
      throw new Error('A trade has no valid date.');
    }

    const dateOnly = date.split('T')[0];

    if (!this.isValidDate(dateOnly)) {
      throw new Error('A trade has an invalid date.');
    }

    return {
      id: String(id).trim(),
      trade_date: dateOnly,
      pair: pair.trim(),

      // Accept Quick, older Buy/Sell records,
      // and missing legacy types without inventing one.
      trade_type:
        typeof type === 'string'
          ? type.trim()
          : null,

      profit_loss: this.optionalNumber(
        raw['profit_loss']
      ),

      notes:
        typeof raw['notes'] === 'string'
          ? raw['notes']
          : ''
    };
  }

  private optionalNumber(
    value: unknown
  ): number | null {
    if (
      value === null ||
      value === undefined ||
      (typeof value === 'string' &&
        !value.trim())
    ) {
      return null;
    }

    if (
      typeof value !== 'number' &&
      typeof value !== 'string'
    ) {
      throw new Error('A trade has an invalid P/L.');
    }

    const parsed = Number(value);

    if (!Number.isFinite(parsed)) {
      throw new Error('A trade has an invalid P/L.');
    }

    return parsed;
  }

  private asRecord(
    value: unknown
  ): Record<string, unknown> | null {
    if (
      value === null ||
      typeof value !== 'object' ||
      Array.isArray(value)
    ) {
      return null;
    }

    return value as Record<string, unknown>;
  }

  private isValidDate(value: string): boolean {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      return false;
    }

    const parsed = new Date(
      `${value}T00:00:00.000Z`
    );

    return (
      Number.isFinite(parsed.getTime()) &&
      parsed.toISOString().slice(0, 10) === value
    );
  }

  private requestError(
    error: unknown,
    fallback: string
  ): string {
    if (!(error instanceof HttpErrorResponse)) {
      return fallback;
    }

    if (error.status === 0) {
      return (
        'Cannot reach the API. ' +
        'Check your connection, backend URL, and CORS settings.'
      );
    }

    if (error.status === 401) {
      return 'Your session could not be authenticated. Please sign in again.';
    }

    if (error.status === 403) {
      return 'Access denied. Confirm you are signed into the correct account.';
    }

    const detail = error.error?.error;

    return typeof detail === 'string'
      ? `${fallback} (${error.status}): ${detail}`
      : `${fallback} (${error.status})`;
  }
}