import { Component, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ACTIVITY_ACTIONS, ActivityLogService } from '../../core/activity-log.service';
import { ActivityLog as ActivityLogRow } from '../../core/models';
import { errorMessage, fmtDateTime } from '../../core/util';

/** Admin-only audit trail: who did what, on which record, and when. */
@Component({
  selector: 'app-activity-log',
  imports: [FormsModule],
  template: `
    <section class="container-fluid py-3" dir="rtl">
      <div class="mb-3">
        <h3 class="mb-0">سجل النشاط</h3>
        <p class="text-muted mb-0">كل الإجراءات المسجلة في النظام — متاح للمدير فقط</p>
      </div>
      <div class="card border-0 shadow-sm mb-3">
        <div class="card-body">
          <div class="row g-3">
            <div class="col-6 col-md-3">
              <label class="form-label">المستخدم</label>
              <select class="form-select" [(ngModel)]="userFilter">
                <option value="">الكل</option>
                @for (u of users(); track u) {
                  <option [value]="u">{{ u }}</option>
                }
              </select>
            </div>
            <div class="col-6 col-md-3">
              <label class="form-label">الإجراء</label>
              <select class="form-select" [(ngModel)]="actionFilter">
                <option value="">الكل</option>
                @for (a of actions; track a) {
                  <option [value]="a">{{ a }}</option>
                }
              </select>
            </div>
            <div class="col-6 col-md-3">
              <label class="form-label">من تاريخ</label>
              <input class="form-control" type="date" [(ngModel)]="fromFilter" />
            </div>
            <div class="col-6 col-md-3">
              <label class="form-label">إلى تاريخ</label>
              <input class="form-control" type="date" [(ngModel)]="toFilter" />
            </div>
          </div>
          <div class="d-flex flex-wrap gap-2 mt-3">
            <button type="button" class="btn btn-primary" (click)="reload()">عرض</button>
            <button type="button" class="btn btn-outline-secondary" (click)="clearFilters()">مسح الفلاتر</button>
          </div>
          @if (error()) {
            <p class="text-danger mt-2 mb-0">{{ error() }}</p>
          }
        </div>
      </div>
      <div class="card border-0 shadow-sm">
        <div class="card-body">
          <div class="d-flex justify-content-between align-items-center mb-2">
            <h5 class="mb-0">السجل</h5>
            <span class="text-muted">{{ logs().length }} إجراء</span>
          </div>
          @if (loading()) {
            <p class="text-muted text-center my-4">جارٍ تحميل السجل…</p>
          } @else {
            <div class="table-responsive log-table-wrap">
              <table class="table align-middle log-table">
                <thead>
                  <tr>
                    <th>التاريخ</th>
                    <th>المستخدم</th>
                    <th>الإجراء</th>
                    <th>التفاصيل</th>
                  </tr>
                </thead>
                <tbody>
                  @for (x of logs(); track x.id) {
                    <tr>
                      <td class="text-nowrap">{{ fmtDateTime(x.createdAt) }}</td>
                      <td>{{ x.username }}</td>
                      <td><span class="action-badge">{{ x.action }}</span></td>
                      <td class="log-details">{{ x.details }}</td>
                    </tr>
                  } @empty {
                    <tr>
                      <td colspan="4" class="text-center text-muted">لا توجد إجراءات مطابقة</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
            <div class="log-cards">
              @for (x of logs(); track x.id) {
                <article class="log-card">
                  <div class="log-card-head">
                    <span class="action-badge">{{ x.action }}</span>
                    <time>{{ fmtDateTime(x.createdAt) }}</time>
                  </div>
                  <div class="log-card-user">{{ x.username }}</div>
                  <div class="log-card-details">{{ x.details }}</div>
                </article>
              } @empty {
                <p class="text-center text-muted my-3">لا توجد إجراءات مطابقة</p>
              }
            </div>
          }
        </div>
      </div>
    </section>
  `,
  styles: [
    `
      .action-badge {
        display: inline-block;
        white-space: nowrap;
        background: var(--brand-soft);
        color: var(--brand);
        font-weight: 600;
        font-size: 0.85rem;
        padding: 0.2rem 0.6rem;
        border-radius: 999px;
      }
      .log-details {
        overflow-wrap: anywhere;
      }
      /* Narrow screens: stacked cards instead of the table, so nothing
         clips or scrolls sideways on a phone. */
      .log-cards {
        display: none;
      }
      .log-card {
        border: 1px solid var(--border);
        border-radius: 0.9rem;
        padding: 0.75rem 0.9rem;
        margin-bottom: 0.6rem;
        background: var(--surface-2);
      }
      .log-card-head {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 0.5rem;
      }
      .log-card-head time {
        color: var(--muted);
        font-size: 0.82rem;
        white-space: nowrap;
      }
      .log-card-user {
        font-weight: 700;
        margin-top: 0.4rem;
      }
      .log-card-details {
        color: var(--muted);
        overflow-wrap: anywhere;
        margin-top: 0.15rem;
      }
      @media (max-width: 640px) {
        .log-table-wrap {
          display: none;
        }
        .log-cards {
          display: block;
        }
      }
    `,
  ],
})
export class ActivityLog implements OnInit {
  private readonly logService = inject(ActivityLogService);
  readonly actions = ACTIVITY_ACTIONS;
  readonly fmtDateTime = fmtDateTime;

  readonly logs = signal<ActivityLogRow[]>([]);
  readonly users = signal<string[]>([]);
  readonly loading = signal(false);
  readonly error = signal('');

  userFilter = '';
  actionFilter = '';
  fromFilter = '';
  toFilter = '';

  async ngOnInit(): Promise<void> {
    await this.reload();
    try {
      this.users.set(await this.logService.users());
    } catch {
      // The user filter just stays empty — the list still works.
    }
  }

  async reload(): Promise<void> {
    this.loading.set(true);
    this.error.set('');
    try {
      this.logs.set(
        await this.logService.getLogs({
          username: this.userFilter || undefined,
          action: this.actionFilter || undefined,
          from: this.fromFilter || undefined,
          to: this.toFilter || undefined,
        }),
      );
    } catch (e) {
      this.error.set(errorMessage(e));
    } finally {
      this.loading.set(false);
    }
  }

  clearFilters(): void {
    this.userFilter = '';
    this.actionFilter = '';
    this.fromFilter = '';
    this.toFilter = '';
    void this.reload();
  }
}
