# ShipDrop Leads

Lead management and analytics dashboard for ShipDrop. The website runs on GitHub Pages and keeps its data in Supabase (Postgres). Team members sign in with email and password.

## Files

| File | What it is |
| --- | --- |
| `index.html` | The whole app (Overview, Leads, Follow-ups, Pipeline, Analytics, Settings) |
| `map.js` | India states map (DataMeet, simplified) |
| `config.js` | Supabase Project URL + anon public key |
| `setup.sql` | Creates the tables and security rules. Run once in Supabase SQL Editor |

## Setup

1. Supabase: new project (region Mumbai) > SQL Editor > paste `setup.sql` > Run.
2. Authentication > Users > Add user (email + password) for each team member.
3. Authentication > Sign In / Providers: turn off "Allow new users to sign up".
4. Project Settings > API: copy Project URL and the anon public key into `config.js`.
5. GitHub repo > Settings > Pages > Deploy from a branch > `main` / root.
6. Open the site, sign in, Settings > Import leads > choose `shipdrop-leads.json`.

## Notes

- Never commit the service_role key or any password.
- Leads JSON files are not kept in this repo (business contact data stays in Supabase).
- Backup: Settings > Download backup (.json).
