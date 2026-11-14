
import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';

import {
  BodyMeasurement,
  BodyMeasurementWrite,
  InBodyStudy,
  InBodyStudyWrite,
  AntroStudy,
  AntroStudyWrite
} from '../models/body-measurement.model';
@Injectable({ providedIn: 'root' })
export class BodyMeasurementService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${environment.apiUrl}/api/measurements`;

  getMeasurements(): Observable<BodyMeasurement[]> {
    return this.http.get<BodyMeasurement[]>(this.apiUrl);
  }

  createMeasurement(measurement: BodyMeasurementWrite): Observable<BodyMeasurement> {
    return this.http.post<BodyMeasurement>(this.apiUrl, measurement);
  }

  updateMeasurement(id: string, measurement: BodyMeasurementWrite): Observable<BodyMeasurement> {
    return this.http.put<BodyMeasurement>(`${this.apiUrl}/${id}`, measurement);
  }

  deleteMeasurement(id: string): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/${id}`);
  }
  getInBodyStudies(): Observable<InBodyStudy[]> {
    return this.http.get<InBodyStudy[]>(`${this.apiUrl}/inbody`);
  }

  createInBodyStudy(payload: InBodyStudyWrite): Observable<InBodyStudy> {
    return this.http.post<InBodyStudy>(`${this.apiUrl}/inbody`, payload);
  }

  getAntroStudies(): Observable<AntroStudy[]> {
    return this.http.get<AntroStudy[]>(`${this.apiUrl}/antro`);
  }

  createAntroStudy(payload: AntroStudyWrite): Observable<AntroStudy> {
    return this.http.post<AntroStudy>(`${this.apiUrl}/antro`, payload);
  }
}
