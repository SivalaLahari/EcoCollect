# EcoCollect: Plastic Waste Collection Website

EcoCollect connects households with plastic waste collectors. Households book pickups, collectors accept them and record the weight, and an admin watches everything on a dashboard. This is a **college / resume demonstration project**, not a live business.

![Homepage](docs/screenshots/01-homepage.png)

## Technologies
- HTML5, CSS3 and vanilla JavaScript (no framework, no build step)
- Supabase (Auth + PostgreSQL + Row Level Security) for the real-login version
- Browser localStorage for the no-setup demo version

## Folder contents
| Path | What it is |
|---|---|
| `index.html`, `css/style.css`, `js/app.js` | Main site, connected to Supabase |
| `js/config.js` | **Where you paste your own Supabase URL and publishable key** |
| `js/vendor/` | Supabase JavaScript library (bundled so no internet CDN is needed) |
| `setup.sql` | Creates the database tables, roles and security rules |
| `demo/index.html` | Standalone demo that works with **no setup** (data kept in your browser) |
| `docs/screenshots/` | Screenshots |
| `run-site.bat` | Windows helper that starts a local server |

## Run on Windows (simple English)
1. Download and unzip the ZIP (right-click, **Extract All**).
2. **Quickest look (demo, no setup):** open the folder `demo` and double-click `index.html`. Demo logins: collector password `collect123`, admin password `admin123`, sample customer phone `9000000001` password `demo123`. Do not use real passwords there.
3. **Full version with real login:**
   1. Install Python from python.org (tick "Add Python to PATH").
   2. Do the Supabase setup below.
   3. Double-click `run-site.bat`. Your browser opens http://localhost:5500. Close the black window to stop.
   (Without Python, install VS Code and its "Live Server" extension, then right-click `index.html` and choose Open with Live Server.)

## Supabase setup
1. Create a free account at supabase.com, then **New project** (save the database password somewhere safe).
2. **Project Settings > API:** copy the *Project URL* and the *publishable (anon) key*.
3. **SQL Editor > New query:** paste all of `setup.sql` and click **Run**.
4. Open `js/config.js` and replace the two placeholders with your own values. Never paste the secret / `service_role` key anywhere in this project.
5. For testing, turn off **Authentication > Sign In / Providers > Email > Confirm email** (turn it back on for real use).
6. Add `http://localhost:5500` under **Authentication > URL Configuration > Redirect URLs** (needed for password-reset links).
7. Register a customer account on the website, then make it the first admin by running in the SQL Editor:
   `update public.profiles set role = 'admin' where email = 'your-email@example.com';`
8. Register another account and, as admin, change its role to **Collector** in the "Registered users" table. New accounts are always customers; only an admin can promote them.

### About secrets
This is a plain website with no server, so it has no `.env` file. The URL and **publishable** key in `js/config.js` are meant to be visible in the browser; your data is protected by the Row Level Security rules in `setup.sql`. If you publish the project, use only that key. Never commit the secret/`service_role` key.

## Features: what is real and what is demo
| Feature | Status |
|---|---|
| Customer register / login / logout, show-hide password, forgot password, session after refresh | **Real** in the Supabase version (passwords hashed by Supabase Auth) |
| Role-based access (customer, collector, admin) | **Real**: roles come from the database and Row Level Security |
| Booking pickups, customer history, collector accept / collect, admin statistics, role management | **Real**: saved in Supabase |
| Reward amounts | **Demo**: sample rates (PET ₹12/kg, HDPE ₹15, packaging ₹6, mixed ₹5), no real payment |
| Home page impact figures | **Demo**: sample numbers |
| Contact form | **Demo**: validates but sends nothing |
| GPS tracking, payments, recycling-center integration | **Not included** |
| `demo/` folder login | **Demo only**: passwords are visible in the code |

## Screenshots
Homepage, login page (Supabase version), and the collector and admin dashboards (taken from the `demo` version, which has sample data; the Supabase dashboards look the same, plus a "Registered users" table for admins).

![Login](docs/screenshots/02-customer-login.png)
![Collector](docs/screenshots/03-collector-dashboard.png)
![Admin](docs/screenshots/04-admin-dashboard.png)

## Ideas to improve
Enforce Pending → Accepted → Collected order in the database, add email notifications, add image upload, host on GitHub Pages or Netlify.
