/**
 * Event ids of the Angular profiler, the same ones that Angular DevTools uses
 *
 * @see https://github.com/angular/angular/blob/main/packages/core/primitives/devtools/src/profiler_types.ts
 * @see https://github.com/angular/angular/blob/main/devtools/projects/ng-devtools-backend/src/lib/hooks/capture.ts
 */
export const PROFILER_EVENTS = {
  TemplateCreateStart: 0,
  TemplateUpdateStart: 2,
  OutputStart: 6,
  ChangeDetectionStart: 12,
  ChangeDetectionEnd: 13,
  ChangeDetectionSyncStart: 14,
  ChangeDetectionSyncEnd: 15,
  ComponentStart: 18,
  ComponentEnd: 19,
} as const;
