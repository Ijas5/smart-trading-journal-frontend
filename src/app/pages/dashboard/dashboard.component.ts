import {
  AfterViewInit,
  Component,
  DestroyRef,
  ElementRef,
  OnDestroy,
  OnInit,
  ViewChild,
  inject
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';
import Chart from 'chart.js/auto';
import { ApiService } from '../../services/api.service';

interface DashboardStats {
  total_trades: number;
  wins: number;
  losses: number;
  net_profit: number;
}

interface EquityPoint {
  date: string;
  equity: number;
}

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './dashboard.component.html',
  styleUrls: ['./dashboard.component.css']
})
export class DashboardComponent implements OnInit, AfterViewInit, OnDestroy {
  @ViewChild('equityCanvas')
  private equityCanvas?: ElementRef<HTMLCanvasElement>;

  private readonly destroyRef = inject(DestroyRef);
  private viewReady = false;

  userId = '';
  stats: DashboardStats = {
    total_trades: 0,
    wins: 0,
    losses: 0,
    net_profit: 0
  };

  equityChart: Chart<'line', number[], string> | null = null;
  loadingStats = false;
  loadingEquity = false;
  statsLoaded = false;
  statsError = '';
  equityError = '';
  hasEquityData = false;

  constructor(private api: ApiService, private router: Router) {}

  ngOnInit(): void {
    const uid = localStorage.getItem('userId')?.trim();

    if (!uid) {
      void this.router.navigate(['/login']);
      return;
    }

    this.userId = uid;
    this.loadStats();
  }

  ngAfterViewInit(): void {
    this.viewReady = true;
    // Do not request data when the user is being redirected to login.
    if (this.userId) this.loadEquityCurve();
  }

  refresh(): void {
    if (!this.userId || this.loadingStats || this.loadingEquity) return;
    this.loadStats();
    this.loadEquityCurve();
  }

  loadStats(): void {
    if (!this.userId || this.loadingStats) return;

    this.loadingStats = true;
    this.statsError = '';
    this.statsLoaded = false;

    this.api.getDashboardStats(this.userId)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => { this.loadingStats = false; })
      )
      .subscribe({
        next: (response: unknown) => {
          try {
            const raw = this.record(this.record(response)?.['stats']);
            if (!raw) throw new Error('Missing statistics');

            // Aggregate APIs may return null for an empty account.
            const total = this.aggregateNumber(raw['total_trades']);
            const wins = this.aggregateNumber(raw['wins']);
            const losses = this.aggregateNumber(raw['losses']);
            const profit = this.aggregateNumber(raw['net_profit']);

            if (
              !Number.isInteger(total) || total < 0 ||
              !Number.isInteger(wins) || wins < 0 ||
              !Number.isInteger(losses) || losses < 0 ||
              wins + losses > total
            ) throw new Error('Invalid statistics');

            this.stats = {
              total_trades: total,
              wins,
              losses,
              net_profit: profit
            };
            this.statsLoaded = true;
          } catch {
            this.statsError = 'The server returned invalid statistics. Please retry.';
          }
        },
        error: () => {
          this.statsError = 'Unable to load dashboard statistics. Please retry.';
        }
      });
  }

  loadEquityCurve(): void {
    if (!this.userId || !this.viewReady || this.loadingEquity) return;

    this.loadingEquity = true;
    this.equityError = '';
    this.hasEquityData = false;
    this.destroyChart();

    this.api.getEquityCurve(this.userId)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => { this.loadingEquity = false; })
      )
      .subscribe({
        next: (response: unknown) => {
          try {
            const raw = this.record(response)?.['curve'];
            if (!Array.isArray(raw)) throw new Error('Missing equity curve');

            const points: EquityPoint[] = raw.map((value: unknown) => {
              const point = this.record(value);
              const date = point?.['date'];
              if (typeof date !== 'string' || !date.trim()) {
                throw new Error('Invalid equity date');
              }
              return {
                date,
                equity: this.requiredNumber(point?.['equity'])
              };
            });

            if (!points.length) return;
            this.renderChart(points);
            this.hasEquityData = true;
          } catch {
            this.destroyChart();
            this.equityError = 'Unable to display the equity curve. Please retry.';
          }
        },
        error: () => {
          this.equityError = 'Unable to load the equity curve. Please retry.';
        }
      });
  }

  private renderChart(points: EquityPoint[]): void {
    const canvas = this.equityCanvas?.nativeElement;
    if (!canvas) throw new Error('Chart canvas not found');

    this.destroyChart();
    this.equityChart = new Chart<'line', number[], string>(canvas, {
      type: 'line',
      data: {
        // Preserve the API's order and dates; do not invent or reorder results.
        labels: points.map(point => point.date),
        datasets: [{
          label: 'Equity',
          data: points.map(point => point.equity),
          borderColor: '#34d399',
          backgroundColor: 'rgba(52, 211, 153, 0.10)',
          borderWidth: 2,
          tension: 0, // Straight segments avoid suggesting unrecorded fluctuations.
          fill: true,
          pointRadius: points.length === 1 ? 4 : 0,
          pointHoverRadius: 5,
          pointBackgroundColor: '#34d399',
          pointBorderColor: '#111c30'
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: '#17243a',
            titleColor: '#f1f5f9',
            bodyColor: '#cbd5e1',
            borderColor: '#334155',
            borderWidth: 1,
            padding: 12,
            displayColors: false
          }
        },
        scales: {
          x: {
            grid: { display: false },
            border: { display: false },
            ticks: {
              color: '#94a3b8',
              maxTicksLimit: 7,
              maxRotation: 0
            }
          },
          y: {
            grid: { color: 'rgba(148, 163, 184, 0.10)' },
            border: { display: false },
            ticks: { color: '#94a3b8', padding: 10 }
          }
        }
      }
    });
  }

  private record(value: unknown): Record<string, unknown> | null {
    return value !== null && typeof value === 'object' && !Array.isArray(value)
      ? value as Record<string, unknown>
      : null;
  }

  private requiredNumber(value: unknown): number {
    if (
      (typeof value !== 'number' && typeof value !== 'string') ||
      (typeof value === 'string' && !value.trim())
    ) throw new Error('Missing number');

    const parsed = Number(value);
    if (!Number.isFinite(parsed)) throw new Error('Invalid number');
    return parsed;
  }

  private aggregateNumber(value: unknown): number {
    return value === null ? 0 : this.requiredNumber(value);
  }

  private destroyChart(): void {
    this.equityChart?.destroy();
    this.equityChart = null;
  }

  logout(): void {
    // Retained from your existing component. This is not a substitute for
    // server-side authorization or token revocation, where applicable.
    localStorage.clear();
    void this.router.navigate(['/login']);
  }

  ngOnDestroy(): void {
    this.destroyChart();
  }
}
