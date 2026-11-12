import { Component, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { HttpClient, HttpClientModule } from '@angular/common/http';
import { finalize } from 'rxjs';
import { environment } from '../../../environments/environment';

@Component({
  selector: 'app-contact',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink, HttpClientModule],
  templateUrl: './contact.html',
  styleUrl: './contact.css',
})
export class ContactComponent {
  activeCategory = signal<'metabolismo' | 'funciones' | 'filosofia' | 'entrenamiento'>('metabolismo');
  
  submitted = signal(false);
  isSubmitting = signal(false);
  submitError = signal<string | null>(null);

  readonly contactForm;

  private readonly apiUrl = `${environment.apiUrl}/api/contact`; 

  constructor(private readonly fb: FormBuilder, private http: HttpClient) {
    this.contactForm = this.fb.nonNullable.group({
      name: ['', [Validators.required, Validators.maxLength(100)]],
      email: ['', [Validators.required, Validators.email]],
      subject: ['Consulta general', Validators.required],
      message: ['', [Validators.required, Validators.maxLength(2000)]],
    });
  }

  onSubmit(): void {
    if (this.contactForm.invalid) {
      this.contactForm.markAllAsTouched();
      return;
    }

    this.isSubmitting.set(true);
    this.submitError.set(null);

    const formData = this.contactForm.getRawValue();

    this.http.post<{success: boolean, message: string}>(this.apiUrl, formData)
      .pipe(
        finalize(() => this.isSubmitting.set(false))
      )
      .subscribe({
        next: (response) => {
          if (response.success) {
            this.submitted.set(true);
            this.contactForm.reset({
              name: '',
              email: '',
              subject: 'Consulta general',
              message: '',
            });
          }
        },
        error: () => {
          this.submitError.set('No pudimos enviar el mensaje. Por favor, revisá tu conexión e intentá de nuevo.');
        }
      });
  }
}