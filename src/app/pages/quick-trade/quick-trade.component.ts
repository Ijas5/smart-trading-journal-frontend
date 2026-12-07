import {
  Component,
  DestroyRef,
  inject
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';

import { ApiService } from '../../services/api.service';

interface QuickTradeForm {
  date: string;
  pair: string;
  result: 'profit' | 'loss';
  amount: number | null;
}

@Component({
  selector: 'app-quick-trade',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule
  ],
  templateUrl: './quick-trade.component.html',
  styleUrls: ['./quick-trade.component.css']
})
export class QuickTradeComponent {
  private readonly destroyRef = inject(DestroyRef);
  private saved = false;

  trade: QuickTradeForm = {
    date: this.today(),
    pair: '',
    result: 'profit',
    amount: null
  };

  error = '';
  saving = false;

  constructor(
    private api: ApiService,
    private router: Router
  ) {}

  save(): void {
    if (this.saving || this.saved) {
      return;
    }

    this.error = '';

    const userId =
      localStorage.getItem('userId')?.trim();

    if (!userId) {
      void this.router.navigate(['/login']);
      return;
    }

    const date = this.trade.date.trim();
    const pair = this.trade.pair.trim().toUpperCase();
    const result = this.trade.result;
    const amount = this.trade.amount;

    if (!this.isValidDate(date)) {
      this.error = 'Enter a valid trade date.';
      return;
    }

    if (!pair || pair.length > 30) {
      this.error =
        'Enter a trading pair of up to 30 characters.';
      return;
    }

    if (result !== 'profit' && result !== 'loss') {
      this.error = 'Select Profit or Loss.';
      return;
    }

    if (
      typeof amount !== 'number' ||
      !Number.isFinite(amount) ||
      amount <= 0
    ) {
      this.error =
        'Enter an amount greater than zero. ' +
        'Choose Loss to record a negative result.';
      return;
    }

    const payload = {
      user_id: userId,
      trade_date: date,
      pair,
      result,
      profit_loss:
        result === 'loss' ? -amount : amount
    };

    this.saving = true;

    this.api.addTrade(payload)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.saving = false;
        })
      )
      .subscribe({
        next: () => {
          this.saved = true;

          void this.router.navigate(['/trades'])
            .then(navigated => {
              if (!navigated) {
                this.showNavigationError();
              }
            })
            .catch(() => {
              this.showNavigationError();
            });
        },

        error: (error: unknown) => {
          this.error = this.saveError(error);
        }
      });
  }

  private showNavigationError(): void {
    this.error =
      'Trade saved, but navigation failed. ' +
      'Open Trade History using the menu. ' +
      'Do not submit this trade again.';
  }

  private saveError(error: unknown): string {
    if (!(error instanceof HttpErrorResponse)) {
      return (
        'Unable to confirm the save. ' +
        'Check Trade History before trying again.'
      );
    }

    switch (error.status) {
      case 0:
        return (
          'Unable to reach the server or confirm the save. ' +
          'Check your connection and Trade History before retrying.'
        );

      case 400:
      case 422:
        return (
          'The server rejected these details. ' +
          'Check your inputs and confirm the backend supports ' +
          'Quick Trade without entry price, exit price, and lot size.'
        );

      case 401:
        return 'Your session could not be authenticated. Please sign in again.';

      case 403:
        return 'You do not have permission to save this trade.';

      case 429:
        return 'Too many requests. Please wait before trying again.';

      default:
        return (
          'Unable to confirm the save. ' +
          'Check Trade History before submitting again.'
        );
    }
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

  private today(): string {
    const now = new Date();

    return [
      now.getFullYear(),
      String(now.getMonth() + 1).padStart(2, '0'),
      String(now.getDate()).padStart(2, '0')
    ].join('-');
  }
}