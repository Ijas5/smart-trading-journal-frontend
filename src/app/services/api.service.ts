import {
  HttpClient,
  HttpHeaders
} from '@angular/common/http';
import { Injectable } from '@angular/core';

@Injectable({
  providedIn: 'root'
})
export class ApiService {
  baseUrl =
    'https://smart-trading-journal-backend.onrender.com';

  constructor(private http: HttpClient) {}

  // Read the current token for each request.
  private authOptions(): { headers: HttpHeaders } {
    const token = localStorage.getItem('token')?.trim();

    return {
      headers: token
        ? new HttpHeaders({
            Authorization: `Bearer ${token}`
          })
        : new HttpHeaders()
    };
  }

  // Public endpoints — no authentication required.

  register(data: unknown) {
    return this.http.post(
      `${this.baseUrl}/api/auth/register`,
      data
    );
  }

  login(data: unknown) {
    return this.http.post(
      `${this.baseUrl}/api/auth/login`,
      data
    );
  }

  // Protected endpoints — include the saved token.

  addTrade(data: unknown) {
    return this.http.post(
      `${this.baseUrl}/api/trades`,
      data,
      this.authOptions()
    );
  }

  getTrades(userId: string) {
    return this.http.get(
      `${this.baseUrl}/api/trades/${encodeURIComponent(userId)}`,
      this.authOptions()
    );
  }

  updateTrade(tradeId: string, data: unknown) {
    return this.http.put(
      `${this.baseUrl}/api/trades/${encodeURIComponent(tradeId)}`,
      data,
      this.authOptions()
    );
  }

  deleteTrade(tradeId: string) {
    return this.http.delete(
      `${this.baseUrl}/api/trades/${encodeURIComponent(tradeId)}`,
      this.authOptions()
    );
  }

  getDashboardStats(userId: string) {
    return this.http.get(
      `${this.baseUrl}/api/dashboard/${encodeURIComponent(userId)}`,
      this.authOptions()
    );
  }

  addJournalEntry(data: unknown) {
    return this.http.post(
      `${this.baseUrl}/api/journal`,
      data,
      this.authOptions()
    );
  }

  getJournalEntries(userId: string) {
    return this.http.get(
      `${this.baseUrl}/api/journal/${encodeURIComponent(userId)}`,
      this.authOptions()
    );
  }

  getWeeklySummary(userId: string) {
    return this.http.get(
      `${this.baseUrl}/api/summary/weekly/${encodeURIComponent(userId)}`,
      this.authOptions()
    );
  }

  getMonthlySummary(userId: string) {
    return this.http.get(
      `${this.baseUrl}/api/summary/monthly/${encodeURIComponent(userId)}`,
      this.authOptions()
    );
  }

  getEquityCurve(userId: string) {
    return this.http.get(
      `${this.baseUrl}/api/equity/${encodeURIComponent(userId)}`,
      this.authOptions()
    );
  }

  getBestWorstTrades(userId: string) {
    return this.http.get(
      `${this.baseUrl}/api/trades/best-worst/${encodeURIComponent(userId)}`,
      this.authOptions()
    );
  }
}