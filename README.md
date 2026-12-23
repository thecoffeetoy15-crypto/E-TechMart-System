# E-TechMart SuperAdmin (Local Starter)

This is the initial local frontend for the E-TechMart SuperAdmin application.

## Included
- Supabase email/password login
- SuperAdmin role verification through `is_super_admin()`
- Protected dashboard session check
- Overview cards for branches, products, customers, and orders
- Branch list from the `branches` table
- Responsive sidebar navigation with starter placeholders for planned modules
- Sign out

## 1. Configure Supabase

Open `js/config.js` and replace the placeholders:

```js
export const SUPABASE_URL = "https://YOUR-PROJECT-REF.supabase.co";
export const SUPABASE_ANON_KEY = "YOUR-PUBLISHABLE-OR-ANON-KEY";
```

Find these in your Supabase project:
**Project Settings → API** (the exact labels may vary by dashboard version).

Use the Project URL and the publishable key (or legacy anon key).
Never use the `service_role` / secret key in browser code.

## 2. Confirm the test account

The test user must exist in Supabase Authentication and have a matching active row in `public.central_users` with:
- `auth_user_id` equal to the Auth user's UUID
- `role = 'super_admin'`
- `status = 'active'`

The app calls the `public.is_super_admin()` RPC after login. The function and RLS policies must already exist in the database.

## 3. Run locally

Because this uses JavaScript modules, serve the folder with a local web server; do not open `index.html` directly as a file.

In VS Code, install the **Live Server** extension, right-click `index.html`, and choose **Open with Live Server**.

Alternatively, if Python is installed, open a terminal in this folder and run:

```bash
python -m http.server 5500
```

Then open `http://localhost:5500`.

## 4. Deploy later to Vercel

This is a static frontend and can be deployed as a Vercel project. Import the folder/repository in Vercel with no build command and `.` as the output directory. Configure the Supabase URL and publishable key in `js/config.js` before deployment.

For production, use a real verified administrator email, a strong unique password, HTTPS, and review all RLS policies. Keep service-role keys only on a trusted server/backend.

## Important architecture note

This frontend uses the Supabase publishable/anon key. The central tables are protected by RLS. Branch synchronization should be implemented by a trusted backend (for example, the existing Python FastAPI service) using server-side secrets. Do not put branch service-role keys or the main service-role key in this folder.
