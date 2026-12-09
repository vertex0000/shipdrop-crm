# ShipDrop CRM

Lead management, follow-ups, team assignment, earnings and analytics. Static site on GitHub Pages, data in Supabase.

Live: https://vertex0000.github.io/shipdrop-crm/

## How it works
- **Anyone can create an account** (name, business, mobile, email, password). Each new account gets its own workspace and is its Owner.
- **Team invite link** (Team page): people who sign up with it join that workspace as Employees.
- **Roles:** Owner and Manager see and do everything in the workspace. Employees see only leads assigned to them (or added by them) unless the owner turns on "See all leads". Export, import, assign and delete are per-employee switches.
- **Lead assignment:** in a lead, in bulk from the Leads table, or automatically (rules by state / city / source / type, then turn by turn).
- **Admin** (platform owner): sees everyone who joined, every workspace, turns features on/off, sets member and lead limits, suspends accounts, opens any workspace.
- **Earnings:** clients who joined ShipDrop, monthly ShipDrop earning per client, commission %, payouts, statement CSV.
- **Import / export:** Excel, CSV or a Google Sheet link, with template, column matching, duplicate check, preview and 24-hour undo.

Security lives in the database (row-level security). The browser only holds the publishable key.

## Files
- `index.html`: layout and styles
- `js/core.js`: Supabase client, sign-in / sign-up, workspace loading, navigation
- `js/views.js`: overview, leads, follow-ups, analytics, lead drawer, settings
- `js/team.js`, `js/admin.js`, `js/earnings.js`, `js/io.js`
- `setup.sql`, `migrations/002_workspaces_roles.sql`, `migrations/003_hardening.sql`: database schema, policies, triggers and functions (already applied)

## Supabase settings to keep
- Authentication > Sign In / Providers: **Allow new users to sign up = ON**, **Confirm email = ON**
- Authentication > URL Configuration: Site URL `https://vertex0000.github.io/shipdrop-crm/`, redirect URL `https://vertex0000.github.io/shipdrop-crm/**`
- Authentication > Emails > SMTP: use your own email service (Resend / Brevo). The built-in sender allows only a few emails per hour.
