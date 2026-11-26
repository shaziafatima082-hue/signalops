# SignalOps — Production Incident & Monitoring Command Center

> **Monitor. Detect. Investigate. Resolve.**

SignalOps is a browser-based dashboard that imitates how engineering teams monitor services, detect problems, manage incidents and learn from them afterwards. It is built with **only HTML, CSS and vanilla JavaScript** (no framework, no backend). The only library is [Chart.js](https://www.chartjs.org/) for the charts.

> **Important:** all monitoring data is **simulated** in your browser. SignalOps is a frontend prototype. It does **not** monitor real servers.

**🔗 Live demo:** https://shaziafatima082-hue.github.io/signalops/
**💻 Source code:** https://github.com/shaziafatima082-hue/signalops

---

## Screenshots

| Dashboard | Services |
|---|---|
| ![Dashboard](Screenshots/01-dashboard.PNG) | ![Services](Screenshots/02-services.PNG) |

| Dependency map | Incident details |
|---|---|
| ![Dependency map](Screenshots/03-dependency-map.PNG) | ![Incident details](Screenshots/04-incident-details.PNG) |

| Logs explorer | Postmortem report |
|---|---|
| ![Logs explorer](Screenshots/05-logs.PNG) | ![Postmortem](Screenshots/06-postmortem.PNG) |

| Analytics | Alert rules |
|---|---|
| ![Analytics](Screenshots/07-analytics.PNG) | ![Alert rules](Screenshots/08-alert-rules.PNG) |

| Light theme | Mobile layout |
|---|---|
| ![Light theme](Screenshots/09-light-theme.PNG) | ![Mobile](Screenshots/10-mobile.PNG) |

---

## The story

Imagine a company with 12 services (API Gateway, Authentication, Payment, Database ...). If **Payment Service** suddenly slows down, engineers must quickly know:

- Which service has the problem?
- When did it start, and how many requests are affected?
- Which other services depend on it?
- What is the likely cause, and how is it fixed?

SignalOps answers all of this on one screen, and keeps a record (incident history and a postmortem report) after the problem is solved.

---

## Features

### 1. Executive dashboard
- 8 live metric cards (total / healthy / degraded / down services, active incidents, uptime, response time, error rate)
- Time range filter: 1 hour, 6 hours, 24 hours, 7 days
- Response-time and error-rate charts
- Service health list, active incident summary, recent system events
- Customisable widgets (show or hide, saved in the browser)

### 2. Service health monitoring
- 12 services, each with status, uptime, response time, error rate, last checked time
- Statuses: **Healthy, Degraded, Down, Maintenance**
- Filter by status, search by name, sort, grid / list view
- Details panel with a response-time chart, dependencies, recent incidents and latest logs
- Start / end maintenance mode

### 3. Incident management
- Create incidents with validation (title, severity, service, engineer)
- Lifecycle: **Detected → Acknowledged → Investigating → Identified → Resolved → Closed**
- Change status, assign an engineer, write resolution notes
- Full history of every change
- Sortable and filterable table, separate Active and History tabs
- **Critical incident → red banner, toast and notification**
- Monitoring can also open incidents by itself (simulated)

### 4. Real-time logs explorer
- Hand-written search and filter engine (keyword, level, service, date range)
- Levels: INFO, WARN, ERROR, CRITICAL
- Expand a log for details, copy the message, sort by time
- Live tail mode, "load more", CSV export, keyword highlighting

### 5. Alert and notification centre
- Create, edit, delete, enable and disable rules, for example `IF Error Rate > 5% THEN Critical alert`
- Rule engine with a 15-minute cooldown so alerts do not spam
- Notifications with read / unread, alert history
- Optional browser notifications (with permission) and a sound for critical alerts

### 6. Service dependency map
- Drawn with **SVG and JavaScript** (no library)
- Click a node to see details, what it depends on and what uses it
- If a service is Down or Degraded, everything that depends on it is highlighted

### 7. Performance analytics
- 7 interactive charts: response time, requests per minute, error rate, CPU, memory, uptime history, peak traffic hours
- Filter by service, quick ranges or custom dates

### 8. Incident investigation and postmortems
- A report is created automatically when an incident is resolved
- Summary, root cause, impact, timeline, resolution, preventive actions, lessons learned
- Edit the report, export as **CSV** or **PDF** (print to PDF)

### 9. Reports
- One-click CSV export for incidents, services, logs and postmortems
- Report builder with a preview for any date range

### 10. Settings and personalisation
- Dark / light theme, compact spacing, reduced animations
- Profile, default time range, refresh speed, notification and date/time preferences
- Per-service warning limits, export all data (JSON), **reset demo data**
- Settings are saved in the browser

### Interface and quality
- Collapsible sidebar, global search (press **/** to focus it, **Esc** to close panels)
- Skeleton loading, empty states, error states, confirmation dialogs, toast messages
- Responsive (desktop, tablet, phone) with print styles
- Accessibility basics: skip link, labels, ARIA attributes, visible keyboard focus, reduced-motion support

---

## Tech stack

| Technology | Used for |
|---|---|
| **HTML5** | Page structure, semantic tags, forms, accessibility attributes |
| **CSS3** | Dark/light theme with CSS variables, Flexbox, Grid, animations, responsive and print layouts |
| **Vanilla JavaScript (ES modules)** | All application logic, no framework |
| **Chart.js** (CDN) | Interactive charts |
| **SVG** | Icon sprite and the dependency map |
| **LocalStorage** | Small data: settings, chosen time range |
| **IndexedDB** | Larger data: services, incidents, logs, rules, notifications, postmortems |
| **Fetch API + JSON** | Loading the demo data file (`data/seed.json`) |

**JavaScript concepts practised:** ES modules, classes and getters, async/await, Promises, Fetch API, IndexedDB, LocalStorage, JSON, Date and `Intl` formatting, `setInterval`, DOM manipulation, event delegation, custom events (an event bus), array methods (`map`, `filter`, `sort`, `reduce`, `find`), `Set`, destructuring, spread, optional chaining, error handling with `try / catch`, debouncing, regular expressions, Blob downloads, Clipboard API, Notification API, `IntersectionObserver`, `matchMedia`.

---

## How it works

```
data/seed.json ──fetch──▶ store.js ──▶ IndexedDB (saved in your browser)
                             │
        simulation.js (setInterval every few seconds)
          • moves numbers a little      • sometimes a service starts to fail
          • writes new logs             • checks alert rules
                             │
                      event bus ("tick")
                             │
        pages (dashboard, services, logs ...) update only what changed
```

1. On the first visit, `data/seed.json` is fetched and copied into **IndexedDB**.
2. `store.js` is the single source of truth. Pages never touch the database directly.
3. `simulation.js` runs on a timer and changes the numbers, writes logs and may start a problem.
4. `alerts.js` checks every rule against every service.
5. After each update an event is sent and each page refreshes only the parts it shows.

---

## Project structure

```
signalops/
├── index.html              Dashboard
├── services.html           Services + details panel
├── dependency-map.html     SVG dependency map
├── incidents.html          Active / history, create form, details panel
├── postmortems.html        Postmortem reports
├── logs.html               Logs explorer
├── alerts.html             Rules, notifications, history
├── analytics.html          Charts
├── reports.html            CSV exports and report builder
├── settings.html           Settings
├── assets/
│   ├── icons.svg           SVG icon sprite
│   └── favicon.svg
├── css/
│   ├── variables.css      Colours, sizes, dark / light theme
│   ├── base.css           Reset, typography, animations
│   ├── layout.css         Sidebar, top bar, page layout
│   ├── components.css     Buttons, forms, tables, modals, toasts ...
│   ├── pages.css          Styles for each page
│   └── responsive.css     Tablet, mobile, print
├── data/
│   └── seed.json          Demo services, incidents, rules
├── js/
│   ├── core/              Data and logic (no HTML here)
│   │   ├── config.js  events.js  utils.js  settings.js  format.js
│   │   ├── db.js  models.js  api.js  store.js
│   │   ├── simulation.js  alerts.js  history.js  loggen.js  postmortem.js
│   ├── ui/                Shared interface code
│   │   ├── shell.js  components.js  overlays.js  toast.js  charts.js
│   └── pages/             One script per page
│       ├── dashboard.js  services.js  dependency-map.js  incidents.js
│       ├── postmortems.js  logs.js  alerts.js  analytics.js
│       └── reports.js  settings.js
└── screenshots/            Images used in this README
```

---

## Run it on your computer

The project uses ES modules and `fetch`, which browsers block when you double-click a file. Use a small local server.

**Option 1: VS Code (easiest)**
1. Install the **Live Server** extension.
2. Open the `signalops` folder in VS Code.
3. Right-click `index.html` → **Open with Live Server**.

**Option 2: Python**
```bash
cd signalops
python -m http.server 8000
```
Then open <http://localhost:8000>.

An internet connection is needed once per page load for Chart.js (loaded from a CDN).

---

## Try this (2-minute tour)

1. Open **Incidents → New incident**. Choose severity **Critical** and service **Primary Database**, then create it.
   A red alert banner appears and the database turns **Down**.
2. Open **Dependency Map**. Services that depend on the database are highlighted.
3. Go back to Incidents, open your incident, write resolution notes and set the status to **Resolved**.
4. Open **Postmortem Reports**. A report for your incident was created automatically. Try *Export CSV* and *Export PDF*.
5. Open **Alerts → Alert rules → New rule** (for example `CPU > 60`) and wait a few seconds for a notification.
6. Open **Settings**. Switch to light theme, change the time format, or press **Reset demo data**.

---

## Limitations

- Data is simulated and stored only in your browser. There is no real monitoring and no multi-user login.
- Alerts and notifications reach only the open browser tab.
- Real monitoring would need a backend and integrations (for example agents, Prometheus, WebSockets).

## Ideas for the future

- Node.js backend with a real database and user accounts
- WebSockets for live data shared between users
- Import real metrics from a monitoring API
- Email or Slack notifications
- Automated tests for the alert engine and the store

---

## Author

**Shazia Fatima**
GitHub: https://github.com/shaziafatima082-hue · LinkedIn: https://www.linkedin.com/in/shazia-fatima-435785359/

Built as a portfolio project to practise advanced front-end JavaScript.
