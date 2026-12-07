import {
  Component,
  DestroyRef,
  inject
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';

import { ApiService } from '../../services/api.service';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterModule
  ],
  templateUrl: './login.component.html',
  styleUrls: ['./login.component.css']
})
export class LoginComponent {
  private readonly destroyRef = inject(DestroyRef);

  email = '';
  password = '';

  loading = false;
  errorMessage = '';

  constructor(
    private api: ApiService,
    private router: Router
  ) {}

  login(): void {
    if (this.loading) {
      return;
    }

    this.errorMessage = '';

    const email = this.email.trim();

    // Do not trim passwords: spaces may be intentional.
    const password = this.password;

    if (!email || !password) {
      this.errorMessage =
        'Enter your email address and password.';
      return;
    }

    if (!this.isValidEmail(email)) {
      this.errorMessage =
        'Enter a valid email address.';
      return;
    }

    this.email = email;
    this.loading = true;

    this.api.login({
      email,
      password
    })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.loading = false;
        })
      )
      .subscribe({
        next: (response: unknown) => {
          const data = this.asRecord(response);

          const token = data?.['token'];
          const rawUserId = data?.['userId'];

          if (
            typeof token !== 'string' ||
            !token.trim()
          ) {
            this.errorMessage =
              'The server did not return a valid authentication token.';
            return;
          }

          if (
            (typeof rawUserId !== 'string' &&
              typeof rawUserId !== 'number') ||
            !String(rawUserId).trim() ||
            (typeof rawUserId === 'number' &&
              !Number.isFinite(rawUserId))
          ) {
            this.errorMessage =
              'The server did not return a valid user ID.';
            return;
          }

          const userId = String(rawUserId).trim();

          try {
            localStorage.setItem(
              'token',
              token.trim()
            );

            localStorage.setItem(
              'userId',
              userId
            );

            // Prevent an old account's cached edit
            // from opening after a new login.
            localStorage.removeItem('editTrade');
          } catch {
            this.clearPartialSession();

            this.errorMessage =
              'Unable to save your login session. ' +
              'Allow site storage in your browser and try again.';
            return;
          }

          this.password = '';

          void this.router.navigate(['/dashboard'])
            .then(navigated => {
              if (!navigated) {
                this.errorMessage =
                  'You are signed in, but the dashboard could not be opened.';
              }
            })
            .catch(() => {
              this.errorMessage =
                'You are signed in, but navigation failed. ' +
                'Please refresh the page.';
            });
        },

        error: (error: unknown) => {
          this.errorMessage = this.loginError(error);
        }
      });
  }

  private isValidEmail(value: string): boolean {
    // Basic format validation only.
    // The backend remains responsible for validation.
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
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

  private loginError(error: unknown): string {
    if (!(error instanceof HttpErrorResponse)) {
      return 'Unable to sign in. Please try again.';
    }

    switch (error.status) {
      case 0:
        return (
          'Unable to reach the server. ' +
          'Check your connection and try again.'
        );

      case 400:
      case 401:
        return 'Sign-in failed. Check your email and password.';

      case 403:
        return (
          'Sign-in was not permitted. ' +
          'Contact support if this continues.'
        );

      case 429:
        return (
          'Too many sign-in attempts. ' +
          'Please wait before trying again.'
        );

      default:
        return (
          'Unable to sign in right now. ' +
          'Please try again later.'
        );
    }
  }

  private clearPartialSession(): void {
    // Storage itself may be unavailable, so cleanup
    // must not cause another unhandled exception.
    for (const key of ['token', 'userId', 'editTrade']) {
      try {
        localStorage.removeItem(key);
      } catch {
        // No further client-side cleanup is possible.
      }
    }
  }
}