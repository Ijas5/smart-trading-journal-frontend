import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';
import { ApiService } from '../../services/api.service';
import { HttpErrorResponse } from '@angular/common/http';

type NumericInput = number | string | null;
type Direction = 'Buy' | 'Sell';

interface TradeForm {
  trade_date: string;
  pair: string;
  trade_type: Direction;
  entry_price: NumericInput;
  exit_price: NumericInput;
  lot_size: NumericInput;
  stop_loss: NumericInput;
  take_profit: NumericInput;
  notes: string;
}

@Component({
  selector: 'app-add-trade',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './add-trade.component.html',
  styleUrls: ['./add-trade.component.css']
})
export class AddTradeComponent implements OnInit {
  private readonly destroyRef = inject(DestroyRef);

  trade: TradeForm = {
    trade_date: this.today(),
    pair: '',
    trade_type: 'Buy',
    entry_price: null,
    exit_price: null,
    lot_size: null,
    stop_loss: null,
    take_profit: null,
    notes: ''
  };

  isEditMode = false;
  tradeId: string | null = null;
  saving = false;
  editDataInvalid = false;
  errorMessage = '';
  advisorMessage = '';
  advisorType: 'good' | 'warn' | 'bad' | '' = '';
  rrRatio: number | null = null;
  readonly MIN_RR = 2;

  constructor(private api: ApiService, private router: Router) {}

  ngOnInit(): void {
    if (!localStorage.getItem('userId')?.trim()) {
      void this.router.navigate(['/login']);
      return;
    }

    const saved = localStorage.getItem('editTrade');
    if (!saved) return;

    try {
      const data: unknown = JSON.parse(saved);
      if (!data || typeof data !== 'object' || Array.isArray(data)) {
        throw new Error('Invalid trade');
      }

      const raw = data as Record<string, unknown>;
      const id = raw['id'];
      if (
        (typeof id !== 'string' && typeof id !== 'number') ||
        !String(id).trim() ||
        (typeof id === 'number' && !Number.isFinite(id))
      ) throw new Error('Missing trade ID');

      const direction = raw['trade_type'];
      if (direction !== 'Buy' && direction !== 'Sell') {
        throw new Error('Invalid direction');
      }

      const date = raw['trade_date'];
      if (typeof date !== 'string') throw new Error('Missing date');
      // Database date strings may include a time suffix. Preserve the date part.
      const dateOnly = date.split('T')[0];
      if (!this.isValidDate(dateOnly)) throw new Error('Invalid date');
      if (typeof raw['pair'] !== 'string') throw new Error('Missing pair');

      this.trade = {
        trade_date: dateOnly,
        pair: raw['pair'],
        trade_type: direction,
        entry_price: this.editNumber(raw['entry_price']),
        exit_price: this.editNumber(raw['exit_price']),
        lot_size: this.editNumber(raw['lot_size']),
        stop_loss: this.editNumber(raw['stop_loss']),
        take_profit: this.editNumber(raw['take_profit']),
        notes: typeof raw['notes'] === 'string' ? raw['notes'] : ''
      };
      this.tradeId = String(id).trim();
      this.isEditMode = true;
      // Retain edit data until a successful save or explicit cancellation.
      this.evaluateTrade();
    } catch {
      this.editDataInvalid = true;
      this.errorMessage = 'The saved edit data is invalid. Return to trade history and select Edit again.';
    }
  }

  saveTrade(): void {
    if (this.saving || this.editDataInvalid) return;
    this.errorMessage = '';

    const userId = localStorage.getItem('userId')?.trim();
    if (!userId) {
      void this.router.navigate(['/login']);
      return;
    }

    const pair = this.trade.pair.trim().toUpperCase();
    const entry = this.positiveNumber(this.trade.entry_price);
    const exit = this.positiveNumber(this.trade.exit_price);
    const lot = this.positiveNumber(this.trade.lot_size);
    const hasSL = !this.isBlank(this.trade.stop_loss);
    const hasTP = !this.isBlank(this.trade.take_profit);
    const sl = this.positiveNumber(this.trade.stop_loss);
    const tp = this.positiveNumber(this.trade.take_profit);

    if (!this.isValidDate(this.trade.trade_date)) {
      this.errorMessage = 'Enter a valid trade date.';
      return;
    }
    if (!pair || pair.length > 30) {
      this.errorMessage = 'Enter a trading pair of up to 30 characters.';
      return;
    }
    if (this.trade.trade_type !== 'Buy' && this.trade.trade_type !== 'Sell') {
      this.errorMessage = 'Select Buy or Sell.';
      return;
    }
    if (entry === null || exit === null || lot === null) {
      this.errorMessage = 'Entry price, exit price, and lot size must be positive numbers.';
      return;
    }
    if ((hasSL && sl === null) || (hasTP && tp === null)) {
      this.errorMessage = 'Stop loss and take profit must be positive numbers, or left blank.';
      return;
    }
    if (this.trade.notes.length > 5000) {
      this.errorMessage = 'Keep trade notes within 5,000 characters.';
      return;
    }
    if (this.isEditMode && !this.tradeId) {
      this.errorMessage = 'Missing trade ID. Open this trade from history again.';
      return;
    }

    // Send only the existing API fields, not arbitrary cached edit properties.
    // Preserve the old empty-string representation for optional prices.
    const payload = {
      user_id: userId,
      trade_date: this.trade.trade_date,
      pair,
      trade_type: this.trade.trade_type,
      entry_price: entry,
      exit_price: exit,
      lot_size: lot,
      stop_loss: hasSL ? sl : '',
      take_profit: hasTP ? tp : '',
      notes: this.trade.notes.trim()
    };

    this.saving = true;
    const request = this.isEditMode
      ? this.api.updateTrade(this.tradeId!, payload)
      : this.api.addTrade(payload);

    request.pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => { this.saving = false; })
    ).subscribe({
      next: () => {
        if (this.isEditMode) localStorage.removeItem('editTrade');
        void this.router.navigate([this.isEditMode ? '/trades' : '/dashboard']);
      },
     error: (err: HttpErrorResponse) => {
  const serverMessage =
    typeof err.error?.error === 'string'
      ? err.error.error
      : typeof err.error?.message === 'string'
        ? err.error.message
        : 'No error details returned.';

  this.errorMessage =
    err.status === 0
      ? 'Cannot reach the API. Check the backend, API URL, and CORS.'
      : `Save failed (${err.status}): ${serverMessage}`;
}
    });
  }

  evaluateTrade(): void {
    this.advisorMessage = '';
    this.advisorType = '';
    this.rrRatio = null;

    const entry = this.positiveNumber(this.trade.entry_price);
    const sl = this.positiveNumber(this.trade.stop_loss);
    const tp = this.positiveNumber(this.trade.take_profit);
    if (entry === null || sl === null || tp === null) return;

    const buy = this.trade.trade_type === 'Buy';
    const risk = buy ? entry - sl : sl - entry;
    const reward = buy ? tp - entry : entry - tp;

    if (risk <= 0 || reward <= 0) {
      this.advisorType = 'bad';
      this.advisorMessage = buy
        ? 'For an initial Buy setup, stop loss should be below entry and take profit above entry. No ratio shown.'
        : 'For an initial Sell setup, stop loss should be above entry and take profit below entry. No ratio shown.';
      return;
    }

    const ratio = reward / risk;
    if (!Number.isFinite(ratio)) {
      this.advisorType = 'warn';
      this.advisorMessage = 'Unable to calculate a finite ratio. Check the entered prices.';
      return;
    }

    this.rrRatio = ratio;
    this.advisorType = ratio >= this.MIN_RR ? 'good' : 'warn';
    this.advisorMessage = `Price-based risk/reward: 1:${ratio.toFixed(2)}. ` +
      (ratio >= this.MIN_RR
        ? `Meets your configured 1:${this.MIN_RR} ratio threshold.`
        : `Below your configured 1:${this.MIN_RR} ratio threshold.`);
  }

  cancel(): void {
    if (this.saving) return;
    localStorage.removeItem('editTrade');
    void this.router.navigate(['/trades']);
  }

  private isBlank(value: NumericInput): boolean {
    return value === null || (typeof value === 'string' && !value.trim());
  }

  private positiveNumber(value: NumericInput): number | null {
    if (this.isBlank(value)) return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  }

  private editNumber(value: unknown): NumericInput {
    if (value === null || value === undefined || value === '') return null;
    if (typeof value !== 'number' && typeof value !== 'string') {
      throw new Error('Invalid numeric field');
    }
    if (!Number.isFinite(Number(value))) throw new Error('Invalid numeric field');
    return value;
  }

  private isValidDate(value: string): boolean {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const parsed = new Date(`${value}T00:00:00.000Z`);
    return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
  }

  private today(): string {
    const now = new Date();
    return [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'),
      String(now.getDate()).padStart(2, '0')].join('-');
  }
}
