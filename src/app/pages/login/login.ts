import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService } from '../../core/auth.service';

@Component({
  selector: 'app-login',
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './login.html',
  styleUrl: './login.css',
})
export class Login {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  username = '';
  password = '';
  readonly error = signal<string | null>(null);
  readonly busy = signal(false);

  constructor() {
    if (this.auth.currentUser()) void this.router.navigate(['/']);
  }

  async submit(): Promise<void> {
    if (this.busy()) return;
    this.error.set(null);
    if (!this.username.trim() || !this.password) {
      this.error.set('أدخل اسم المستخدم وكلمة المرور');
      return;
    }
    this.busy.set(true);
    const message = await this.auth.login(this.username, this.password);
    this.busy.set(false);
    if (message) {
      this.error.set(message);
      return;
    }
    await this.router.navigate(['/']);
  }
}
