# CLAUDE.md — AanganOS-Mobile-Web

npm-workspaces monorepo. React 18 + Vite 5 + TypeScript (strict) + Tailwind 3 + shadcn/ui. Android via Capacitor 6.
`README.md` describes an OLD single-project layout — trust this file and the code instead.

## Packages

| Package | Path | Purpose |
|---|---|---|
| `@aanganos/shared` | `packages/shared/src` | API clients, services, auth, hooks, UI kit, layouts, i18n, shared feature pages. Source-only (no build). |
| `@aanganos/app` | `packages/app/src` | Resident / Security mobile app (Capacitor, `com.aanganos.resident`, PWA). Dev :5173 |
| `@aanganos/admin` | `packages/admin/src` | Admin web portal. Dev :5174 |

Imports: always `@shared/...` (alias to `packages/shared/src`); own package `@app/...` / `@admin/...`. Each app's tsconfig includes `../shared/src`, so typecheck covers shared.

## Commands

```powershell
npm install
npm run dev:app
npm run dev:admin
npm run typecheck          # run after every change — there is no ESLint, Prettier or test runner
npm run build:app          # tsc --noEmit && vite build (type errors fail the build)
npm run build:admin
```

Android dev: `adb reverse tcp:5272 tcp:5272` → `npm run build:app` → `cd packages/app; npx cap sync android; npx cap run android`. Release: `..\build-release-apk.bat` (see `MOBILE_RUN_GUIDE.md`, `../RELEASE.md`).

## Env

`.env*` files live at the **repo root** only (Vite `envDir` = root). Vars: `VITE_API_BASE_URL` (default `http://localhost:5272`; production build throws if missing or `http://`), `VITE_ONESIGNAL_APP_ID`, optional `VITE_DEVICE_REGISTER_PATH`. Don't print their values.

## Shared library map (`packages/shared/src`)

- `api/` — one `XxxClient` class per domain taking `ApiClient`. `client.ts`: fetch-based, Bearer token, `X-Correlation-Id`, 30 s timeout, unwraps `ApiResult<T>` and returns `data`, single-flight refresh on 401. Errors are `ApiRequestError` (`errors.ts`; `toFormError()` for forms). `query.ts`: `buildQuery`, `listQueryParams`. `types.ts`: `PagedData<T>`, `ErrorCode`.
- `services/index.ts` — the singletons (`api`, `auth`, `tickets`, `parcels`, ...). Import these; don't `new` clients in screens.
- `store/AuthContext.tsx` — `useAuth()`; bootstrap load (`/auth/me?include=bootstrap`) and 60 s unread poll.
- `components/ui/` — shadcn primitives; **`dialog.tsx` is custom** (modal on desktop, bottom sheet when compact).
- `components/form/` — `TextField`, `SelectField`, `EntitySelect` (paged async dropdown), `UnitSearchField`, `PhoneField`, `OtpField`, ...
- `components/layout/` — `PageShell`, `FilterBar` (debounced search), `DataList` (table on desktop / cards on compact + pagination), `ResponsiveTabs`, `SidebarNav`.
- `features/` — pages used by both apps (helpdesk, billing, announcements, auth, people, notifications, visitors).
- `lib/` — `format.ts` (`formatDate`, `formatDateTime`, `formatMoney` ₹, `formatAmount`, `EMPTY='—'`), `unitLabel.ts`, `statusTone.ts`, `entityFetchers.ts`, `roles.ts` (`isAdminRole`, `resolvePersona`), `cache.ts`, `withToast.ts` (`withToast`/`tryToast`), `surface.tsx` (`useSurface()` → `'app'|'admin'`), `appTiles.ts`, `validation.ts`.
- `lib/hooks/` — `useAsync(signal => ..., deps)`, `useAsyncAction`, `useListState`, `usePermission`, `useMenu`, `useScope`, `useIsCompact`.
- `i18n/` — `en.ts` is the source type; `hi`, `gu`, `mr` are typed `Translation`, so **every key must be added to all four**.

## Adding a feature (reference: Parcels)

1. API: `shared/src/api/<domain>.ts` — interfaces + `XxxClient` using `this.api.get<PagedData<T>>('/api/v1/...' + buildQuery(...))`.
2. Export a singleton in `shared/src/services/index.ts`.
3. Screen (app) `packages/app/src/screens/<area>/XxxScreen.tsx` or page (admin) `packages/admin/src/pages/<kebab-feature>/XxxPage.tsx` (+ `XxxFormDialog.tsx` beside it). Shared between both? → `shared/src/features/<x>/` and register the route in both `App.tsx`.
4. Load data with `useAsync`; lists with `useListState` + `PageShell` + `FilterBar` + `DataList`; mutations via `tryToast`/`withToast`.
5. Route in `App.tsx` wrapped in `RequireAuth`. App tiles: add to `APP_TILES` — tiles only appear when the backend menu row exists.
6. i18n keys in all four languages: `t('key', 'English fallback')`.
7. `npm run typecheck`.

## Rules (from `docs/CODE-HEALTH.md` §5 and `docs/UI_STANDARDS.md`)

- No local helpers for dates, money, status colours, org/community dropdowns, unit labels or "is admin" — use/extend `shared/src/lib`.
- Permissions come from the route via `usePermission()` (or `usePermission('Resource')`) — never hard-coded role regexes or keys. Admin check = `isAdminRole` only.
- Forms: one state object via `useFormState<FormType>(EMPTY_FORM)` (`shared/src/lib/hooks/useFormState.ts`) — `form.bind('field')` for text inputs, `form.setField/setFields` for selects (both also accept an updater `prev => next`, e.g. toggling a Set/array), `form.reset({...})` when a dialog opens. Never one `useState` per field. Keep `busy`/UI flags separate.
- Form controls: `TextField`, `SelectField`, `Field` (`components/form/`), and `CommonEntitySelector` for society / wing / flat — never fetch organizations/communities/units inside a page or dialog.
- i18n: generic labels and actions (society, wing, flat, title, message, category, status, name, phone, save, cancel, edit, delete, submit, publish, search, all, …) live in `common.*` — use `t('common.x')` and add new generic words there. Page sections hold only page-specific text. No English `defaultValue` for keys that exist.
- Effects that reset form state must depend on primitives / `open`, never on `useScope()` or `useAuth()` objects (new object each render → resets on every keystroke).
- Every async call in an event handler goes through `useAsync`/`tryToast`/`withToast` or has a `catch`.
- No `console.log` (`console.warn/error` only for real problems).
- Styling: Tailwind + `cn()` only, icons from `lucide-react`, no hand-written CSS beyond theme vars in `shared/src/index.css`.
- Named exports, PascalCase component files, kebab-case folders, camelCase lib/hook files. No state library (no Redux/Zustand/React Query) — don't add one.
- Admin UI (dense enterprise style, see `docs/UI_STANDARDS.md` for exact classes): buttons/inputs/selects `rounded-[4px]`, row icon buttons `rounded-[3px]`, only outer containers `rounded-md/lg`; never `rounded-2xl/3xl/full` on cards/inputs/buttons; no floating `shadow-xl` cards; table at `>= md`, stacked cards below; dialogs `max-w-md rounded-lg p-5`; compact sizes like `h-7`, `h-7.5`, `text-[11px]`.
- Half-step spacing classes (`h-7.5`, `h-8.5`, `w-5.5`, ...) work only because of `shared/tailwind-preset.ts` — keep using the preset.
- Mobile app screens use a softer, rounder style than admin — match neighbouring screens.
- Split large page files: dialogs/helpers go into the feature sub-folder.

## Gotchas

- Backend may run RBAC in audit-only mode locally, so the UI's `usePermission` gating is what users actually see — but don't rely on it for security.
- Dev StrictMode + `useAsync` without abort → requests fire twice in dev; that's expected.
- Photos use `<input type="file" capture>` (no Capacitor camera plugin); QR scan `html5-qrcode`, QR generate `qrcode`. Push = OneSignal (`packages/app/src/lib/push.ts`).
- App version lives in `packages/app/package.json`; Gradle derives `versionCode = major*10000 + minor*100 + patch`. The release bat bumps the patch.
- `AppUpdateGate` compares the native build against `app.android.minVersionCode`/`latestVersionCode` config.
- `tsconfig.tsbuildinfo` files are committed; ignore them in diffs.
