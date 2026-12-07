import {
  Component,
  DestroyRef,
  OnInit,
  inject
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';

import { ApiService } from '../../services/api.service';

interface JournalForm {
  entry_date: string;
  emotion_before: string;
  emotion_after: string;
  lesson_learned: string;
}

type JournalEntry = JournalForm;

@Component({
  selector: 'app-journal',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterModule
  ],
  templateUrl: './journal.component.html',
  styleUrls: ['./journal.component.css']
})
export class JournalComponent implements OnInit {
  private readonly destroyRef = inject(DestroyRef);

  private componentDestroyed = false;
  private reloadAfterLoad = false;

  userId: string | null = null;
  entries: JournalEntry[] = [];

  journal: JournalForm = this.emptyJournal();

  loading = false;
  loaded = false;
  saving = false;

  errorMessage = '';
  successMessage = '';
  loadError = '';

  constructor(
    private api: ApiService,
    private router: Router
  ) {
    // Compatible with Angular versions that do not
    // expose a DestroyRef.destroyed property.
    this.destroyRef.onDestroy(() => {
      this.componentDestroyed = true;
      this.reloadAfterLoad = false;
    });
  }

  ngOnInit(): void {
    this.userId =
      localStorage.getItem('userId')?.trim() || null;

    if (!this.userId) {
      void this.router.navigate(['/login']);
      return;
    }

    this.loadEntries();
  }

  loadEntries(): void {
    if (
      !this.userId ||
      this.loading ||
      this.componentDestroyed
    ) {
      return;
    }

    // Clear a previous list error without clearing
    // an unrelated validation or save error.
    if (this.errorMessage === this.loadError) {
      this.errorMessage = '';
    }

    this.loadError = '';
    this.loading = true;

    this.api.getJournalEntries(this.userId)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.loading = false;

          // Refresh again if a save completed while
          // an older list request was still running.
          if (
            this.reloadAfterLoad &&
            !this.componentDestroyed
          ) {
            this.reloadAfterLoad = false;
            this.loadEntries();
          }
        })
      )
      .subscribe({
        next: (response: unknown) => {
          try {
            const data = this.asRecord(response);
            const rows = data?.['entries'];

            if (!Array.isArray(rows)) {
              throw new Error('Missing journal entries');
            }

            const parsedEntries = rows.map(
              row => this.parseEntry(row)
            );

            this.entries = parsedEntries.sort(
              (a, b) =>
                b.entry_date.localeCompare(a.entry_date)
            );

            this.loaded = true;
          } catch {
            this.reportLoadError(
              'The server returned invalid journal data. ' +
              'Please retry.'
            );
          }
        },

        error: () => {
          this.reportLoadError(
            'Unable to load your journal entries. ' +
            'Please check your connection and retry.'
          );
        }
      });
  }

  saveEntry(): void {
    if (
      this.saving ||
      this.componentDestroyed
    ) {
      return;
    }

    this.errorMessage = '';
    this.successMessage = '';

    const userId =
      localStorage.getItem('userId')?.trim() || null;

    if (!userId || userId !== this.userId) {
      void this.router.navigate(['/login']);
      return;
    }

    // Keep the submitted values separate from any
    // changes the user makes while the request runs.
    const submitted: JournalForm = {
      ...this.journal
    };

    const cleaned: JournalForm = {
      entry_date: submitted.entry_date.trim(),
      emotion_before: submitted.emotion_before.trim(),
      emotion_after: submitted.emotion_after.trim(),
      lesson_learned: submitted.lesson_learned.trim()
    };

    if (!this.isValidDate(cleaned.entry_date)) {
      this.errorMessage =
        'Enter a valid journal date.';
      return;
    }

    if (!cleaned.lesson_learned) {
      this.errorMessage =
        'Enter a lesson or reflection.';
      return;
    }

    if (
      cleaned.emotion_before.length > 200 ||
      cleaned.emotion_after.length > 200
    ) {
      this.errorMessage =
        'Keep each emotion description within 200 characters.';
      return;
    }

    if (cleaned.lesson_learned.length > 5000) {
      this.errorMessage =
        'Keep your lesson within 5,000 characters.';
      return;
    }

    const payload = {
      ...cleaned,
      user_id: userId
    };

    this.saving = true;

    this.api.addJournalEntry(payload)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.saving = false;
        })
      )
      .subscribe({
        next: () => {
          this.errorMessage = '';
          this.successMessage =
            'Journal entry saved successfully.';

          // Do not erase new text entered while saving.
          if (this.formMatches(submitted)) {
            this.journal = this.emptyJournal();
          }

          if (this.loading) {
            this.reloadAfterLoad = true;
          } else {
            this.loadEntries();
          }
        },

        error: () => {
          this.errorMessage =
            'Unable to confirm the save. Your text is still here. ' +
            'Refresh the entries to check whether it was saved ' +
            'before trying again.';
        }
      });
  }

  refresh(): void {
    this.loadEntries();
  }

  get isEmpty(): boolean {
    return (
      this.loaded &&
      !this.loading &&
      !this.loadError &&
      this.entries.length === 0
    );
  }

  private emptyJournal(): JournalForm {
    const now = new Date();

    // Use the local calendar date rather than UTC.
    const date = [
      now.getFullYear(),
      String(now.getMonth() + 1).padStart(2, '0'),
      String(now.getDate()).padStart(2, '0')
    ].join('-');

    return {
      entry_date: date,
      emotion_before: '',
      emotion_after: '',
      lesson_learned: ''
    };
  }

  private formMatches(
    submitted: JournalForm
  ): boolean {
    return (
      this.journal.entry_date ===
        submitted.entry_date &&
      this.journal.emotion_before ===
        submitted.emotion_before &&
      this.journal.emotion_after ===
        submitted.emotion_after &&
      this.journal.lesson_learned ===
        submitted.lesson_learned
    );
  }

  private parseEntry(value: unknown): JournalEntry {
    const raw = this.asRecord(value);

    if (!raw) {
      throw new Error('Invalid journal entry');
    }

    const date = raw['entry_date'];
    const lesson = raw['lesson_learned'];

    if (
      typeof date !== 'string' ||
      typeof lesson !== 'string'
    ) {
      throw new Error('Missing journal fields');
    }

    // Accept an ISO date or a date with a T time suffix.
    const dateOnly = date.split('T')[0];

    if (!this.isValidDate(dateOnly)) {
      throw new Error('Invalid entry date');
    }

    return {
      entry_date: dateOnly,

      emotion_before: this.optionalText(
        raw['emotion_before']
      ),

      emotion_after: this.optionalText(
        raw['emotion_after']
      ),

      lesson_learned: lesson
    };
  }

  private optionalText(value: unknown): string {
    if (
      value === null ||
      value === undefined
    ) {
      return '';
    }

    if (typeof value !== 'string') {
      throw new Error('Invalid text field');
    }

    return value;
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

  private reportLoadError(message: string): void {
    this.loadError = message;

    // Reuse the existing HTML error-message binding.
    if (!this.errorMessage) {
      this.errorMessage = message;
    }
  }
}