import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../core/auth.service';
import { SettingsService } from '../../core/settings.service';
import { AppSettings } from '../../core/models';

@Component({
  selector: 'app-settings',
  imports: [FormsModule],
  template: `
    <section class="settings-page container-fluid py-3" dir="rtl">
      <header class="page-header">
        <div><h1 class="page-title">الإعدادات</h1><p class="page-subtitle">إدارة بيانات Mirsad وأمان حساب المدير</p></div>
      </header>

      <section class="card settings-card mb-4">
        <div class="card-header"><i class="bi bi-sliders me-2"></i> إعدادات الماركت</div>
        <div class="card-body">
          <div class="row g-3">
            <div class="col-md-6"><label class="form-label">اسم الماركت</label><input class="form-control" [(ngModel)]="model.pharmacyName"></div>
            <div class="col-md-3"><label class="form-label">تنبيه قبل انتهاء الصلاحية (أيام)</label><input class="form-control" type="number" min="1" [(ngModel)]="model.warningDays"></div>
            <div class="col-md-3"><label class="form-label">الحالة الحرجة قبل الانتهاء (أيام)</label><input class="form-control" type="number" min="0" [(ngModel)]="model.criticalDays"></div>
            <div class="col-md-3"><label class="form-label">العملة</label><input class="form-control" [(ngModel)]="model.currency"></div>
          </div>
          <button class="btn btn-primary mt-3" (click)="saveSettings()"><i class="bi bi-check2 me-1"></i> حفظ الإعدادات</button>
          @if (settingsError()) { <p class="feedback error mt-3">{{settingsError()}}</p> }
          @if (settingsMessage()) { <p class="feedback success mt-3">{{settingsMessage()}}</p> }
        </div>
      </section>

      <section class="card settings-card security-card">
        <div class="card-header"><i class="bi bi-shield-lock me-2"></i> أمان حساب المدير</div>
        <div class="card-body">
          <p class="security-note">تغيير كلمة مرور الحساب الحالي: أدخل كلمة المرور الحالية ثم كلمة مرور جديدة قوية.</p>
          <div class="row g-3">
            <div class="col-md-4"><label class="form-label">كلمة المرور الحالية</label><input class="form-control" type="password" autocomplete="current-password" [(ngModel)]="currentPassword" placeholder="••••••••"></div>
            <div class="col-md-4"><label class="form-label">كلمة المرور الجديدة</label><input class="form-control" type="password" autocomplete="new-password" [(ngModel)]="newPassword" placeholder="8 أحرف على الأقل"></div>
            <div class="col-md-4"><label class="form-label">تأكيد كلمة المرور الجديدة</label><input class="form-control" type="password" autocomplete="new-password" [(ngModel)]="confirmPassword" placeholder="أعد كتابة كلمة المرور"></div>
          </div>
          <button class="btn btn-primary mt-3" [disabled]="passwordBusy()" (click)="changePassword()"><i class="bi bi-key me-1"></i> تغيير كلمة المرور</button>
          @if (passwordError()) { <p class="feedback error mt-3">{{passwordError()}}</p> }
          @if (passwordMessage()) { <p class="feedback success mt-3">{{passwordMessage()}}</p> }
        </div>
      </section>
    </section>
  `,
  styles: `
    .settings-card { background: var(--surface); border: 1px solid var(--border); color: var(--text); }
    .settings-card .card-header { color: var(--text); border-color: var(--border); }
    .settings-card .form-label { color: var(--muted); }
    .security-note { color: var(--muted); margin-bottom: 1.1rem; }
    .feedback { margin-bottom: 0; font-size: .88rem; font-weight: 700; }
    .feedback.error { color: #ff8585; }
    .feedback.success { color: #a8e7bd; }
  `,
})
export class Settings {
  private readonly auth = inject(AuthService);
  readonly service = inject(SettingsService);
  model: AppSettings = { ...this.service.settings() };
  currentPassword = '';
  newPassword = '';
  confirmPassword = '';
  readonly settingsError = signal('');
  readonly settingsMessage = signal('');
  readonly passwordError = signal('');
  readonly passwordMessage = signal('');
  readonly passwordBusy = signal(false);

  async saveSettings(): Promise<void> {
    this.settingsError.set(''); this.settingsMessage.set('');
    try {
      await this.service.save({ ...this.model, warningDays: Number(this.model.warningDays), criticalDays: Number(this.model.criticalDays) });
      this.settingsMessage.set('تم حفظ الإعدادات بنجاح');
    } catch (e) { this.settingsError.set(e instanceof Error ? e.message : 'حدث خطأ أثناء الحفظ'); }
  }

  async changePassword(): Promise<void> {
    this.passwordError.set(''); this.passwordMessage.set('');
    if (this.newPassword !== this.confirmPassword) { this.passwordError.set('تأكيد كلمة المرور غير مطابق'); return; }
    this.passwordBusy.set(true);
    try {
      await this.auth.changeOwnPassword(this.currentPassword, this.newPassword);
      this.currentPassword = ''; this.newPassword = ''; this.confirmPassword = '';
      this.passwordMessage.set('تم تغيير كلمة المرور بنجاح');
    } catch (e) { this.passwordError.set(e instanceof Error ? e.message : 'تعذر تغيير كلمة المرور'); }
    finally { this.passwordBusy.set(false); }
  }
}
