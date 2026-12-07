import {
  Component,
  DestroyRef,
  OnInit,
  inject
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterModule } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';

import { ApiService } from '../../services/api.service';

interface WeeklySummary {
  total_trades: number;
  wins: number;
  losses: number;
  net_profit: number;
}

@Component({
  selector: 'app-summary',
  standalone: true,
  imports: [
    CommonModule,
    RouterModule
  ],
  templateUrl: './summary.component.html',
  styleUrls: ['./summary.component.css']
})
export class SummaryComponent implements OnInit {
  private readonly destroyRef = inject(DestroyRef);

  summary: WeeklySummary = this.emptySummary();

  userId: string | null = null;

  loading = false;
  loaded = false;
  errorMessage = '';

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

    this.loadSummary();
  }

  loadSummary(): void {
    if (!this.userId || this.loading) {
      return;
    }

    this.loading = true;
    this.errorMessage = '';

    // Keep the last successful summary visible during refresh.
    // Before the first successful request, defaults remain zero.
    this.api.getWeeklySummary(this.userId)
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
            const raw = this.asRecord(data?.['summary']);

            if (!raw) {
              throw new Error('Missing weekly summary');
            }

            const totalTrades = this.readCount(
              raw['total_trades']
            );

            const wins = this.readCount(
              raw['wins']
            );

            const losses = this.readCount(
              raw['losses']
            );

            const netProfit = this.readAggregateNumber(
              raw['net_profit']
            );

            if (wins + losses > totalTrades) {
              throw new Error('Inconsistent trade counts');
            }

            // Update only after every field has been validated.
            this.summary = {
              total_trades: totalTrades,
              wins,
              losses,
              net_profit: netProfit
            };

            this.loaded = true;
          } catch {
            this.errorMessage =
              'The server returned invalid weekly summary data. ' +
              'Please retry.';
          }
        },

        error: () => {
          this.errorMessage =
            'Unable to load your weekly summary. ' +
            'Please check your connection and retry.';
        }
      });
  }

  refresh(): void {
    this.loadSummary();
  }

  getWinRate(): number {
    if (this.summary.total_trades === 0) {
      return 0;
    }

    return Math.round(
      (this.summary.wins / this.summary.total_trades) * 100
    );
  }

  get hasTrades(): boolean {
    return this.loaded && this.summary.total_trades > 0;
  }

  get isEmpty(): boolean {
    return (
      this.loaded &&
      !this.loading &&
      !this.errorMessage &&
      this.summary.total_trades === 0
    );
  }

  private emptySummary(): WeeklySummary {
    return {
      total_trades: 0,
      wins: 0,
      losses: 0,
      net_profit: 0
    };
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

  private readCount(value: unknown): number {
    const parsed = this.readAggregateNumber(value);

    if (
      !Number.isSafeInteger(parsed) ||
      parsed < 0
    ) {
      throw new Error('Invalid trade count');
    }

    return parsed;
  }

  private readAggregateNumber(value: unknown): number {
    // SQL aggregate functions may return null for no results.
    if (value === null) {
      return 0;
    }

    if (
      (typeof value !== 'number' &&
        typeof value !== 'string') ||
      (typeof value === 'string' &&
        !value.trim())
    ) {
      throw new Error('Missing numeric field');
    }

    const parsed = Number(value);

    if (!Number.isFinite(parsed)) {
      throw new Error('Invalid numeric field');
    }

    return parsed;
  }
}