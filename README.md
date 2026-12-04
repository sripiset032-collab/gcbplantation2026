# GCB Plantation

ระบบบริหารแปลงพืชพลังงาน (หญ้าเนเปียร์ / ซูเปอร์ข้าวฟ่าง) ตั้งแต่เตรียมดินจนถึงส่งมอบลูกค้าและติดตามใบสั่งซื้อ PO

**Stack:** Next.js 15 (App Router, TypeScript) · Tailwind CSS 4 · Supabase (Postgres, Auth, Storage) · Recharts · Lucide

## What is in this build (Steps 1–6)

| Area | Status |
|---|---|
| Supabase schema, RLS, storage bucket `evidences`, DN numbers, progress views (`supabase/schema.sql`) | Done |
| Demo data (`supabase/seed.sql`, optional) | Done |
| Login (email + password), session middleware, role lookup | Done |
| Global header: plant switcher, role badge, user menu, tab navigation | Done |
| Tab 1 — ภาพรวม & ต้นทุน (Executive Dashboard) | Done |
| Plant & sub-plot management (`/plants`, owner/admin) | Done |
| Tab 2 — ความคืบหน้าแปลง & กิจกรรม (`/activities`): sub-plot cards, log/edit activity modal, client-side photo compression, timeline grid, lightbox | Done |
| Forgot password (`/forgot-password` → email → `/auth/callback` → `/reset-password`) | Done — add `https://<your-app>/**` to Supabase Auth → URL Configuration → Redirect URLs |
| Tab 3 — บันทึกค่าใช้จ่าย (`/expenses`): form with sub-plot or ส่วนกลาง Plant, compressed receipt upload (image/PDF), filterable ledger, lightbox, admin ยืนยันบิล, 24-hour staff lock | Done |
| User management (`/users`, owner only): create users with a temporary password, set role and assigned plant, reset password, delete | Done — needs `SUPABASE_SERVICE_ROLE_KEY` (Supabase secret key) as a server-only env var |
| Tab 4 — ส่งมอบลูกค้า & ใบสั่งซื้อ PO (`/deliveries`): delivery form with weighbridge ticket, PO number + PO proof (image/LINE screenshot or PDF), filters and totals, admin PO update, owner delete | Done |
| Delivery note (`/dn/[id]`): A4 printable ใบส่งของ with amount in Thai words; `?print=1` opens the print dialog so users choose *Save as PDF* | Done |
| Tab 5 — ตั้งค่า & ทดสอบอีเมล (`/settings`, owner edits / admin reads): admin + CC recipients, live config checklist, test email | Done — needs `RESEND_API_KEY` (Secret), optional `RESEND_FROM_EMAIL`, `NEXT_PUBLIC_APP_URL` |
| Delivery email (`/api/send-po-email`): sent once per new delivery via the Resend REST API (no SDK), stamps `admin_notified_at`; failure only shows a warning | Done |
| Installable app (PWA): `app/manifest.ts`, icons in `public/icons/`, Apple web-app meta; no service worker, so data is never served stale | Done |
| Products (หญ้าสดสับ / หญ้าแห้ง / หญ้าหมัก) on deliveries, plant `dn_label` + `source` shown on the delivery note, product breakdown on the dashboard — run `supabase/migrations/2026-12-03_product_and_source.sql` on existing databases | Done |
| Delivery note v2 (ใบส่งสินค้า / ใบรับสินค้า): company header + bank account from `document_settings` (Settings tab), page 2 weighbridge ticket + delivery photo, page 3 payment proof; customer master `/customers` (C001…) picked in the delivery form — run `supabase/migrations/2026-12-03_delivery_note_v2.sql` | Done |
| Excel export | Next step |

## Setup

### 1. Supabase

1. Create a project at <https://supabase.com>.
2. Open **SQL Editor**, paste the whole of `supabase/schema.sql` and run it. It is safe to run again later.
3. (Optional) Run `supabase/seed.sql` for two demo plants, five sub-plots, activities, expenses and deliveries.
4. **Authentication → Users → Add user** — create your own account (tick *Auto Confirm User*).
   A `profiles` row with role `staff` is created automatically.
5. Promote yourself to owner in the SQL Editor:

   ```sql
   update public.profiles set role = 'owner'
   where id = (select id from auth.users where email = 'you@example.com');
   ```

6. Create the other users the same way, then set their role (`staff` or `admin`) and, for field
   staff, the plant they may record data for:

   ```sql
   update public.profiles
   set role = 'staff',
       full_name = 'สมชาย ใจดี',
       assigned_plant_id = (select id from public.plants where code = 'P1')
   where id = (select id from auth.users where email = 'staff@example.com');
   ```

   Staff with `assigned_plant_id = null` can record data for every plant.

### 2. Run locally

```bash
cp .env.example .env.local     # fill in the Supabase URL and anon key
npm install
npm run dev                    # http://localhost:3000
```

The keys are under Supabase **Project Settings → API**. `SUPABASE_SERVICE_ROLE_KEY` and the
`RESEND_*` values are only needed once the email step is added.

### 3. Deploy to Vercel

1. Push this folder to a GitHub repository.
2. In Vercel: **Add New → Project**, import the repository (framework is detected as Next.js).
3. Add the variables from `.env.example` under **Settings → Environment Variables**, with
   `NEXT_PUBLIC_APP_URL` set to the Vercel URL.
4. Deploy. In Supabase **Authentication → URL Configuration**, set *Site URL* to the same URL.

## Roles

| | owner (ผู้บริหาร) | admin (ฝ่ายบัญชี/ธุรการ) | staff (หัวหน้าแปลง) |
|---|---|---|---|
| See net profit, margin, cost/ton | ✅ | – | – |
| Add activities / expenses / deliveries | ✅ | ✅ | ✅ (own plant if assigned) |
| Edit/delete own expense | ✅ | edit | within 24 h, before verification |
| Verify expense receipts | ✅ | ✅ | – |
| Update PO number / PO proof | ✅ | ✅ | – |
| Edit plants | ✅ | sub-plots only | – |
| Email settings | ✅ | read | – |

All rules are enforced in the database with RLS and triggers, not just hidden in the UI.

## Database notes

- **Common overhead:** an expense with `sub_plot_id = NULL` is ส่วนกลาง Plant.
- **Plant/sub-plot consistency:** activities, expenses and deliveries use a composite foreign key,
  so a sub-plot always belongs to the plant on the same row.
- **DN numbers:** `DN-YYYYMM-XXX`, generated by trigger per delivery month from a locked counter
  table (no duplicates under concurrent inserts). DN numbers cannot be edited.
- **PO status:** when both `po_number` and `po_document_url` are filled the status moves from
  `รอหลักฐาน PO` to `แนบ PO เรียบร้อย` automatically. `วางบิลแล้ว` is set by admin/owner.
- **Expense lock:** verifying a receipt sets `verified_by`, `verified_at` and `locked = true`.
  Staff can only edit/delete their own, unverified rows created in the last 24 hours.
- **Storage:** bucket `evidences` with folders `activities/`, `receipts/`, `tickets/`, `po-docs/`,
  max 10 MB, images and PDF. The bucket is public-read so links in emails and Excel exports open
  directly; file names are random UUIDs. Uploads require login.

### Reporting views (respect RLS)

| View | Purpose |
|---|---|
| `v_stage_progress` | Per sub-plot × 5 stages: summed task % capped at 100, plan vs actual |
| `v_sub_plot_summary` | Overall progress, variance %/days + Thai badge text, cost, tons, revenue |
| `v_plant_summary` | Plant roll-up incl. common overhead |
| `v_expense_by_category` | Cost per category (sub-plot vs overhead) |
| `v_activity_variance` | Each activity with variance badge |

`progress_variance_label(percent, days)` returns text like `เร็วกว่าแผน +5% • เร็วกว่าแผน 2 วัน`.

## Project structure

```
app/
  (app)/layout.tsx          header + tabs for signed-in pages
  (app)/dashboard/          Executive Dashboard
  login/                    login page
  auth/signout/route.ts     sign-out
components/
  layout/                   header, plant switcher, user menu, tab nav
  dashboard/                KPI cards, plant cards, charts, sub-plot table
  ui/                       card, progress bars, badges
lib/
  supabase/                 browser, server and middleware clients
  auth.ts                   session + role helpers
  dashboard.ts              dashboard data loader / aggregation
supabase/
  schema.sql                full schema, RLS, storage, views
  seed.sql                  optional demo data
middleware.ts               session refresh + route guard
```

The plant filter lives in the URL (`/dashboard?plant=P1`), so a filtered view can be bookmarked
or shared.
