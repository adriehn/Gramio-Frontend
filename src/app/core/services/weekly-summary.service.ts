import { inject, Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { map, Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { WeeklyDayDetailResponse, WeeklySummaryResponse } from '../models/weekly-summary.model';

interface WeeklySummaryApiResponse {
  success: boolean;
  data: WeeklySummaryResponse;
}

@Injectable({ providedIn: 'root' })
export class WeeklySummaryService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiUrl}/api/nutrition/weekly-summary`;

  getWeeklySummary(startDate: string, endDate?: string): Observable<WeeklySummaryResponse> {
    let params = new HttpParams().set('startDate', startDate);
    if (endDate) {
      params = params.set('endDate', endDate);
    }

    return this.http
      .get<WeeklySummaryApiResponse>(this.baseUrl, { params })
      .pipe(map((response) => response.data));
  }

  getDayDetail(date: string): Observable<WeeklyDayDetailResponse> {
    return this.http
      .get<{ success: boolean; data: WeeklyDayDetailResponse }>(
        `${this.baseUrl}/${encodeURIComponent(date)}`
      )
      .pipe(map((res) => res.data));
  }
}