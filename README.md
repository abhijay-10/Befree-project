# Befree CRM Widgets

Three Zoho CRM widgets that give the Befree team one clear view of leads, deals and company performance, built on live CRM data.

---

## Table of contents

1. [Overview](#1-overview)
2. [Screenshots](#2-screenshots)
3. [Widgets in detail](#3-widgets-in-detail)
   - [Admin rules behind the cards](#34-admin-widget-rules-behind-the-cards)
   - [Deals rules behind the actions](#35-deals-widget-rules-behind-the-actions-befree_deals_widgetappjsrulesjs)
   - [Leads rules behind the page](#36-leads-widget-rules-behind-the-page-befree_projectappjsrulesjs)
   - [Roles and permissions](#37-roles-and-permissions)
   - [Zoho SDK calls per widget](#38-zoho-sdk-calls-per-widget)
   - [What each widget reads from CRM](#39-what-each-widget-reads-from-crm)
4. [Architecture](#4-architecture)
5. [Folder structure](#5-folder-structure)
6. [Prerequisites](#6-prerequisites)
7. [Setup and local development](#7-setup-and-local-development)
8. [Environment variables](#8-environment-variables)
9. [Zoho CRM configuration required](#9-zoho-crm-configuration-required)
   - [config.js reference](#91-configjs-reference)
10. [Business logic explained](#10-business-logic-explained)
11. [Send email / invitation flow](#11-send-email--invitation-flow)
12. [Data refresh](#12-data-refresh)
13. [Server API reference](#13-server-api-reference)
14. [Testing](#14-testing)
15. [Build and deploy to Zoho CRM](#15-build-and-deploy-to-zoho-crm)
16. [Git workflow for the team](#16-git-workflow-for-the-team)
17. [Troubleshooting](#17-troubleshooting)
18. [Known limitations / POC notes](#18-known-limitations--poc-notes)
19. [Changelog](#19-changelog)
20. [Contributors / contact](#20-contributors--contact)

---

## 1. Overview

**The problem.** Befree's sales data lives in Zoho CRM across Leads, Deals, Accounts, Contacts, Campaigns and activity modules. Standard CRM views make it hard to see the pipeline, follow Befree's sales rules, and act on a lead or deal from one screen.

**The solution.** Three widgets that run inside Zoho CRM and read live CRM data. There is no sample data: if CRM cannot be read, figures are hidden rather than shown as zero.

| Widget | Folder | Who uses it | What it does |
|---|---|---|---|
| **Admin Overview** | `befree_admin_widget/` | Admins, management, marketing | KPI dashboard: confirmed and unconfirmed revenue, pipeline, forecast, at-risk deals, country, service and channel breakdowns, marketing results |
| **Deals** | `befree_deals_widget/` | Sales (BDM, BDE), admins | One deal at a time: stage path, actions, qualification checklist, stage history, notes, tasks and files, services, contact roles, deal details |
| **Leads** | `befree_project/` | Sales (BDE, BDM), admins, marketing | One lead at a time: status stepper, Book meeting, AI summary, Send email (meeting invitation), Convert to Deal, activity, lead details |

---

## 2. Screenshots

> No screenshots are stored in the repo yet. Capture these and save them under `docs/`:

![Admin Overview](docs/admin.png)
![Admin, Reports & Analytics](docs/admin-reports.png)
![Admin, Marketing](docs/admin-marketing.png)
![Deals widget](docs/deals.png)
![Leads widget](docs/leads.png)

Screens to capture: each Admin tab with "All countries · Last 30 days"; a Deals page showing the stage path, Services and Contact roles; a Leads page showing the stepper and action buttons. Use test data only (e.g. "Acme Pvt Ltd").

---

## 3. Widgets in detail

### 3.1 Admin Overview widget (`befree_admin_widget/`)

**Header filters** (apply to every card):

- **Country**: All countries, US, UK, AU, or "Country not set". A deal has no country of its own in CRM, so its country comes from the account, then the contact, then the lead it was converted from, then its Description.
- **Date range**: Last 7 days, Last 30 days, Last 90 days, Last 12 months, All time, or a custom range.
- **Refresh button** and **"Last updated"** time. See [Data refresh](#12-data-refresh).

**Tab 1: Admin Overview** (`app/js/tab1-overview.js`, `app/js/new-cards.js`, `app/js/deals-funnel.js`)

| Card | What it shows | Data and date logic |
|---|---|---|
| Banner (All countries overview) | Accounts, confirmed and unconfirmed deal counts; warnings (CRM read problems, service-amount mismatches) | Deals, Accounts |
| KPIs | Confirmed amount, Unconfirmed amount, Unconfirmed deals, Win rate, New accounts | Confirmed = Closed-won with a **won date** in the period. Unconfirmed = open deals today. Win rate = won ÷ (won + lost). |
| Revenue forecast | Won per period, plus a forecast for the next period from open deals | Won by won date. Forecast = amount × stage % of open deals by **Closing Date** (overdue open deals included). |
| Recent activity | Latest notes, meetings, calls, tasks, new deals | `Created_Time` (latest 50 per module) |
| Deals won vs lost / Revenue won | Bars per day, week or month; switch between count and revenue | Won and lost date. See [Date buckets](#104-date-buckets). |
| Unconfirmed deals by stage | Open deals grouped by stage % | Stage, Amount |
| Deals Pipeline | Funnel by stage | **Created Time** in the period |
| At-risk deals | Open deals that are overdue, stuck in a stage over 30 days, or with no activity for more than 7, 14 or 30 days | `Closing_Date`, stage date, `Last_Activity_Time` |
| Leads | Leads created, open, moved to deals, lost or junk, moved rate | Leads `Created_Time`, conversion |
| Open leads by status | Open leads per `Lead_Status` | Leads |
| Service contribution | Confirmed amount per service | Service amounts (see [10.3](#103-service-amounts-vs-deal-amount)) |
| Country comparison | Leads and deals per country | Won and lost date |
| Confirmed deals | Table of Closed-won deals in the period | Won date |

**Tab 2: Reports & Analytics** (`app/js/tab2-reports.js`, `app/js/revenue-forecast*.js`)

| Card | What it shows |
|---|---|
| Revenue trend | Line chart of won revenue in ₹ lakh per day, week or month, with a y-axis and tooltips ("24–30 Nov · ₹10.0 L · 1 deal") |
| Deals won vs lost | Won and lost counts per bucket; tooltip with amounts |
| Amount by country | Won only / Won + Open toggle; bars per country |
| Amount by service | Won only / Won + Open toggle; bars per service |
| Sales by owner | Won and open amount per deal owner |
| Marketing attribution | Confirmed amount by source channel |

**Tab 3: Marketing** (`app/js/tab3-marketing.js`)

KPIs: Marketing-sourced revenue, Marketing influenced, Marketing pipeline, Marketing ROI, Marketing win rate, Average won deal, Top channel, Marketing leads, Lead to deal conversion, Website enquiries. Cards: Channel contribution, Leads by channel, Channel trend over time (monthly, by won date), and a Campaigns table when campaigns exist.

### 3.2 Deals widget (`befree_deals_widget/`)

- **Left list**: "Deals" with a count, a search box (deal or account), and filters **All countries**, **All lead sources** and **All services**. Opened from a CRM web tab, it lists deals; opened on a deal record, it shows that deal.
- **Header**: deal name (28px, capitalised for display only; at most 2 lines unless it has a Won/Lost badge), account and contact links, Service and Probability strip.
- **Stage path**: the deal's stages from CRM, the current one highlighted.
- **Actions** (Admin and BDM only, open deals only): **Move to `<next stage>`** (allowed when qualification is complete), **Update next step**, **Change close date**, **Close as lost**.
- **Top cards**: Close date, Approvals, Amount (sum of service amounts when set, otherwise Amount).
- **Left column**: Notes / Tasks / Files tabs, **Qualification** checklist (account in an assigned book, need matched to a service, decision maker or influencer named, timeline or trigger recorded, next step agreed), **Stage history** (from the `Stage_History` related list, ending with "Deal created").
- **Right column**: **Deal details** (services form, Type, Lead source, Campaign, Created by, Created, Updated, Description), **Services** (service rows with ₹ amounts), **Contact roles** (initials, name, role; "No contact roles on this deal." or "Couldn't load contact roles.").

### 3.3 Leads widget (`befree_project/`)

- **Left list**: "Leads" with a count, Refresh, **+ New**, search, and filters for status, country, service and lead source.
- **Header**: company name (or person name), person and title, Country, Service and Lead status facts.
- **Stepper**: Lead created → Not Contacted → Contacted → Pre-Qualified → Qualified (Deal Created). Users who can edit may click a step to set `Lead_Status`.
- **Action buttons** and when they are enabled:

| Button | Enabled when |
|---|---|
| Book meeting | Role can book; the lead has not opted out; no meeting is pending; Meetings could be read |
| AI summary | Role has `ai`; disabled while a summary is loading. Calls CRM function `lead_ai_summary` |
| Send email | Role has `email`; the lead has not opted out (`Email_Opt_Out`). The click also needs an email address (Email or Secondary_Email) and an upcoming meeting. See [section 11](#11-send-email--invitation-flow) |
| Convert to Deal | Role has `raise`; meeting accepted. With `acceptOnInvite: true` (config.js), a sent invitation counts as accepted |
| Open in CRM (icon) | Always, inside CRM |
| Mark as junk | Role can edit and CRM has a Junk lead status |

  Roles come from the CRM profile (`profiles` in `config.js`): Administrator/Admin/RevOps → Admin, BDM, BDE, Marketing. Any other profile is view only.

- **Activity / Notes / Tasks tabs**: timeline of meetings, tasks and CRM events; notes with add form; tasks.
- **Lead details**: services checklist with Save, then Email, Phone, Mobile, Lead source, Industry, Rating, Employees, City, Website; **Edit** opens the editable fields.
- **Email opt out** card at the bottom.

### 3.4 Admin widget: rules behind the cards

**Deal groups** (`dealGroup` in `data.js`):

| Group | Stage | Used by |
|---|---|---|
| Confirmed | `Closed-won` (any spelling that starts "closed won") | Confirmed amount, revenue, won counts, channels, services, countries |
| Lost | any stage containing "lost" | Lost counts, win rate |
| Unconfirmed | every other stage (open) | Unconfirmed amount and deals, pipeline, forecast, at-risk |

**Stage % for open deals** (`STAGE_BUCKET`, compared without spaces or capitals):

| Stage | % |
|---|---|
| Qualified / Qualification | 10 |
| Needs Analysis | 20 |
| Value Proposition | 40 |
| Identify Decision Makers ("Id. Decision Makers" counts the same) | 60 |
| Proposal/Price Quote, Agreement sent | 75 |
| Negotiation/Review, Verbal commitment | 90 |

An open stage that is not in this list is shown as "Not mapped" and named in the banner.

**Country** of a record: matched from these values (case ignored), else "Country not set":

| Code | Accepted values |
|---|---|
| US | US, USA, U.S., U.S.A., United States, United States of America |
| UK | UK, GB, U.K., United Kingdom, Great Britain, England, Scotland, Wales, Northern Ireland |
| AU | AU, AUS, Australia |

For deals the country comes from the account, then the contact, then the converted lead, then a "Country: …" line in the Description.

**Channels** (Marketing tab): Email, Webinars, Events, LinkedIn Organic, LinkedIn Ads, Google Ads, Website, Social Media, and "Other / not set". `Lead_Source` values are matched to a channel, including these aliases:

| Lead Source value | Channel |
|---|---|
| webinar | Webinars |
| event, trade show, conference | Events |
| linkedin | LinkedIn Organic |
| linkedin ad | LinkedIn Ads |
| google adwords, adwords | Google Ads |
| web site, web form, webform, web download, any "Web Form" spelling | Website |
| facebook, twitter | Social Media |

A record whose Description contains "Services requested (n): …" (the website enquiry form) counts as **Website**, whatever its Lead Source.

**At-risk deals** (open deals only; one row per deal, most severe reason first):

| Reason | Rule | Colour |
|---|---|---|
| Overdue | Closing Date passed and the deal is still open | red |
| Stuck in stage | Same stage for more than 30 days (`STUCK_DAYS`) | orange |
| No activity | No logged activity for more than the selected 7, 14 or 30 days (`Last_Activity_Time`, else Modified, else Created) | orange |

The card shows 5 rows, then "View all"; % of unconfirmed amount = at-risk amount ÷ all unconfirmed amount.

**Leads** (Leads card): a lead is **lost or junk** when its status matches `junk`, `lost`, `not qualified`, `unqualified` or `dead`. **Open** = not lost and not converted. **Moved to deals** = converted leads with a deal. Lead temperature (Hot, Warm, Cold, Not enough data) is read from `Lead_Temperature`; an opted-out lead never counts as Hot or Warm.

**Sales targets** (Forecast vs target card): read from the `Sales_Targets` module (`Country`, `Period`, `Target_Amount`). Attainment = confirmed amount with a won date this quarter ÷ target. If the module is missing, the card says the targets could not be loaded.

### 3.5 Deals widget: rules behind the actions (`befree_deals_widget/app/js/rules.js`)

**Qualification checklist** (all five must be done to move to the next stage; `nextStepNeedsQualification: true`):

| Step | Done when |
|---|---|
| Account in an assigned book | The deal has an account and that account has an owner |
| Need matched to a service line | At least one service is chosen |
| Decision maker or influencer named | A contact role contains "decision" or "influenc" |
| Timeline or trigger recorded | A Closing Date is set (`timeline: 'Closing_Date'`) |
| Next step agreed | `Next_Step` is filled |

**Moving a stage** (`checkMove`): only to the next stage, one at a time; qualification complete; BDM acceptance not Pending or Rejected; Sales Manager approval not Pending or Rejected; a stage note is required (saved as a CRM note titled "Stage update: `<stage>`"). Writing the next stage's name as the **Next step** moves the deal there too, under the same checks. Closing as **won** is only possible with the Move button.

**Close as lost**: choose a lost stage from CRM and a reason from `Reason_For_Loss__s`.

**Approvals** (shown when the `approval` / `acceptance` fields are set up in `config.js` → `extra`):

- Sales Manager approval is needed when the timeline is more than **3 months** after the deal was created (`approvalMonths`).
- A deal raised by a BDE waits **1 business day** for BDM acceptance, then shows as overdue.

**Deal health**: an open deal at 25–90% with no Next step raises an alert after **2** business days (owner) and **7** business days (manager) since it was last updated (needs the `nextStepUpdated` field). A deal whose closing date was pushed later **2** or more times (`maxPushes`, read from Stage History) needs review.

**Services**: chosen in Deal details (multi-select when `Services_List` is a multi-select picklist). Services are **locked from 90%** (`lockServicesAt`) and on won deals. The Services card shows each service's amount from its amount field, or "Amount not set".

**Who sees which deals**: a **BDE** sees only deals they created or own. Admin, BDM and Marketing see every deal CRM shares with them.

### 3.6 Leads widget: rules behind the page (`befree_project/app/js/rules.js`)

**Segment (R8)** from `No_of_Employees`:

| Employees | Segment |
|---|---|
| 1,000+ | T1 Enterprise |
| 500–999 | T2 Large |
| 100–499 | T3-A |
| 50–99 | T3-B |
| 1–49 | T4 Small |
| empty or 0 | No segment |

**Temperature (R5)**, worked out in the widget:

- **Hot**: a high-intent touch by this lead in the last **30 days** (Pricing page, Offer request, Meeting request, Self-booked meeting), or a self-booked meeting.
- **Warm**: **2 or more** different contacts at the company engaged in the last **30 days**.
- **Cold**: otherwise; also after "back to Cold" (activity before that day no longer counts).

The AI summary function (`lead_ai_summary.dg`) also saves a temperature in `Lead_Temperature`. That saved value is what the Admin widget counts.

**Follow-up routing**: Hot → a "Hot follow-up" task for the BDM of the lead's country, due the same business day; Warm with a segment → "Warm sequence" for the BDM (T1) or BDE (others), due in 2 business days. Cold is not routed. Users come from `users` in `config.js` (empty by default; TODO: fill in real staff).

**Meetings (R4)**:

| State | Meaning |
|---|---|
| upcoming | starts in the future |
| due | started, no outcome yet, up to 1 business day ago |
| overdue | no outcome for more than 1 business day |
| done | an outcome is recorded (Accepted, Rejected, No-show) |

A Rejected outcome needs a reason (Not a fit, No need, Wrong contact, Other). After **2** reschedules (`maxReschedules`) the lead can be returned to Cold.

**Convert to Deal**: unlocks when a meeting has outcome **Accepted**, or (with `acceptOnInvite: true`) when the latest meeting's invitation was sent and not declined. The form can reuse an existing account or contact found by the duplicate check, and optionally creates a deal (deal name, stage, closing date and amount required). Conversion runs the CRM function `lead_convert_to_deal`, which uses Zoho's own lead conversion.

**Duplicate alert** (`duplicates` in `crm.js`): looks for
- **accounts** with the same name as the lead's Company, or whose Website has the same domain as the lead's Website or email;
- **contacts** and other **leads** with the same email address.

Free mail domains (gmail.com, outlook.com, yahoo.com and others listed in `freeMail`) do not identify a company.

**AI summary**: runs the CRM function `lead_ai_summary`. It reads the lead with its notes, meetings and tasks; OpenAI judges the interest (and researches the company if Website is filled); Email, Phone and Mobile are **not** sent to OpenAI. The result is saved in `AI_Summary_Data` (if the field exists, otherwise in the browser only) and the temperature in `Lead_Temperature`. CRM facts always win over the AI result.

### 3.7 Roles and permissions

Roles come from the signed-in user's CRM profile (`profiles` in each `config.js`): Administrator, Admin, RevOps → **Admin**; BDM → **BDM**; BDE → **BDE**; Marketing → **Marketing**. Any other profile is **view only**.

**Leads widget** (`access` in `befree_project/app/js/rules.js`):

| Action | Admin | BDM | BDE | Marketing |
|---|:-:|:-:|:-:|:-:|
| AI summary, edit lead, notes, new lead, services, tasks, email, call, book meeting, meeting outcome, raise / convert deal | ✓ | ✓ | ✓ | |
| Email opt out | ✓ | ✓ | ✓ | ✓ |
| See all deals | ✓ | ✓ | | ✓ |
| Change owner (`owner`) | ✓ | | | |

**Deals widget** (`access` in `befree_deals_widget/app/js/rules.js`):

| Action | Admin | BDM | BDE | Marketing |
|---|:-:|:-:|:-:|:-:|
| Edit (move stage, next step, close date, close as lost, services, notes, tasks, files) | ✓ | ✓ | | |
| Decide (accept / reject a deal) | ✓ | ✓ | | |
| See all deals | ✓ | ✓ | own only | ✓ |

These rules are the widget's side only; CRM profiles must enforce the same permissions.

### 3.8 Zoho SDK calls per widget

| Call | Admin | Deals | Leads |
|---|:-:|:-:|:-:|
| `ZOHO.embeddedApp.init` / `on("PageLoad")` | ✓ | ✓ | ✓ |
| `ZOHO.CRM.CONFIG.getCurrentUser` | ✓ | ✓ | ✓ |
| `ZOHO.CRM.API.getAllRecords` | ✓ | ✓ | ✓ |
| `ZOHO.CRM.API.getRecord` | | ✓ | ✓ |
| `ZOHO.CRM.API.getRelatedRecords` | ✓ | ✓ | ✓ |
| `ZOHO.CRM.API.coql` | ✓ | ✓ | ✓ |
| `ZOHO.CRM.META.getFields` | ✓ | ✓ | ✓ |
| `ZOHO.CRM.META.getLayouts` | | ✓ | |
| `ZOHO.CRM.API.updateRecord` / `insertRecord` / `addNotes` | | ✓ | ✓ |
| `ZOHO.CRM.API.attachFile` | | ✓ | |
| `ZOHO.CRM.API.getAllUsers` | | | ✓ |
| `ZOHO.CRM.FUNCTIONS.execute` | | | ✓ |
| `ZOHO.CRM.UI.Record.open` / `Record.create` | ✓ | ✓ | ✓ |
| `zrc.post('/crm/v7/Leads/{id}/actions/send_mail')` | | | ✓ |

The Admin widget is **read-only**: it never writes to CRM.

### 3.9 What each widget reads from CRM

| Widget | Modules and lists read |
|---|---|
| Admin | Deals (all pages), Accounts, Contacts, Campaigns, Leads (and converted leads), Notes, Events, Calls, Tasks (latest 50 each for Recent activity), `Sales_Targets` (optional), Calls and Tasks for lead response time, the Deals Stage picklist |
| Deals | The deal, its Account, related lists `Notes`, `Tasks` (or COQL on Tasks), `Attachments`, `Contact_Roles`, `Stage_History`; all Deals, Accounts and Contacts for the list and countries; Deals fields and layouts; Touches (if set up) |
| Leads | The lead, related lists `Tasks`, `Events`, `Events_History`, `Notes`; all Leads for the list; Leads and Deals fields; Contact roles list; Campaigns; active users; colleagues with the same Company (when Touches is set up) |

---

## 4. Architecture

Each widget is a static web page (`app/widget.html` plus JS and CSS) that Zoho CRM loads in an iframe. It talks to CRM through the **Zoho JS SDK 1.5** (`https://live.zwidgets.com/js-sdk/1.5/ZohoEmbededAppSDK.min.js`):

1. `ZOHO.embeddedApp.on("PageLoad", …)` gives the record the widget sits on (if any).
2. `ZOHO.embeddedApp.init()` connects to CRM as the signed-in user.
3. Data is read with `ZOHO.CRM.API.getAllRecords`, `getRecord`, `getRelatedRecords`, `coql`, `ZOHO.CRM.META.getFields`, `ZOHO.CRM.CONFIG.getCurrentUser`; writes use `updateRecord`, `insertRecord`, `addNotes`; CRM functions run with `ZOHO.CRM.FUNCTIONS.execute`.
4. The Leads widget sends meeting invitations with CRM's Send Mail API (`POST /crm/v7/Leads/{id}/actions/send_mail`) through the SDK's `zrc` client, and falls back to its own server (`POST /api/send-invitation`) when CRM refuses.

`server/index.js` is the **ZET local development server** (Express over HTTPS on port 5000). It serves `app/` while you test. `zet pack` does **not** upload it. The Leads server also hosts the backup mail endpoint, so for real use that server must be deployed somewhere the widget can reach.

```mermaid
flowchart LR
  U[User in Zoho CRM] --> W[Widget iframe<br/>app/widget.html]
  W -- Zoho JS SDK 1.5 --> C[(Zoho CRM<br/>Leads, Deals, Accounts,<br/>Contacts, Campaigns, ...)]
  W -- zrc: send_mail --> C
  W -- POST /api/send-invitation<br/>only if CRM refuses --> S[Leads server<br/>server/send-invitation.js]
  S -- nodemailer --> M[SMTP server]
  W -- FUNCTIONS.execute --> F[CRM functions<br/>lead_ai_summary, lead_convert_to_deal]
```

---

## 5. Folder structure

```text
Befree-project/
├── .gitignore                      # node_modules, *.pem, .env, dist/, *.zip, logs, editor files
├── package-lock.json               # root lock file (TODO: confirm purpose; no root package.json)
├── befree_admin_widget/            # Admin Overview widget
│   ├── app/
│   │   ├── widget.html             # page shell; loads SDK, Chart.js 4.4.1, CSS and JS
│   │   ├── css/                    # style.css, admin-ui-v2.css, widget-polish.css, deals-funnel.css, revenue-forecast.css
│   │   └── js/
│   │       ├── app.js              # SDK connection, tabs, header, refresh, formatting, shared chart helpers
│   │       ├── store.js            # filter state (country, date range)
│   │       ├── data.js             # the one data layer: fetch, getDealAmountINR, getWonDate, buckets, all figures
│   │       ├── checks.js           # reconciliation checks (console.warn on mismatch)
│   │       ├── tab1-overview.js    # Admin Overview tab
│   │       ├── tab2-reports.js     # Reports & Analytics tab
│   │       ├── tab3-marketing.js   # Marketing tab
│   │       ├── new-cards.js        # At-risk deals, Forecast vs target, Stage conversion, Lead response, Channel trend
│   │       ├── deals-funnel.js     # Deals Pipeline card
│   │       ├── revenue-forecast*.js# Revenue forecast card and its calculations
│   │       ├── global-search.js    # header search
│   │       ├── admin-ui-v2.js, widget-polish.js  # layout and visual polish
│   │       └── channel-contribution.js  # not loaded by widget.html (unused)
│   ├── server/index.js             # ZET local server (port 5000)
│   ├── test/                       # admin-data, global-search, revenue-forecast tests
│   ├── dist/                       # zet pack output (git-ignored)
│   └── plugin-manifest.json, package.json
├── befree_deals_widget/            # Deals widget
│   ├── app/js/config.js            # field API names, stages, rules, profiles  ← edit here
│   ├── app/js/crm.js               # all CRM reads and writes
│   ├── app/js/rules.js             # Befree sales rules (qualification, roles, amounts)
│   ├── app/js/deal.js              # page rendering and actions
│   ├── app/css/deal.css
│   ├── server/index.js, test/deal-rules.test.js
│   └── plugin-manifest.json, package.json
└── befree_project/                 # Leads widget
    ├── app/js/config.js            # field API names, AI and invite settings  ← edit here
    ├── app/js/crm.js               # CRM reads and writes, Send Mail + backup mail call
    ├── app/js/rules.js             # Befree lead rules (temperature, roles, meetings)
    ├── app/js/lead.js              # page rendering and actions
    ├── app/css/lead.css
    ├── crm_functions/
    │   ├── lead_ai_summary.dg      # Deluge: AI summary + Lead_Temperature (uses CRM variable openai_key)
    │   └── lead_convert_to_deal.dg # Deluge: converts the lead with Zoho's own conversion
    ├── server/
    │   ├── index.js                # ZET local server; loads .env; registers the endpoint
    │   └── send-invitation.js      # POST /api/send-invitation (nodemailer)
    ├── .env.example                # SMTP settings template (no values)
    ├── test/                       # lead rules, invite, AI summary, Deluge, send-invitation tests
    └── plugin-manifest.json, package.json
```

---

## 6. Prerequisites

| Requirement | Notes |
|---|---|
| Node.js | No version pinned in `package.json` (no `engines`). Tests use `node:test` and the server uses `process.loadEnvFile`, which needs Node 20.12 or newer. TODO: confirm the team's Node version. |
| npm | Comes with Node. |
| Zoho Extension Toolkit (ZET) | `npm install -g zoho-extension-toolkit`, then `zet` (used for `zet run`, `zet pack`). TODO: confirm the package name and version the team uses. |
| Zoho CRM | An edition with widgets, CRM functions and the Send Mail API. TODO: confirm edition. |
| Permissions | Developer/Admin access to Setup > Developer Hub to upload widgets, create functions and fields. |
| Data centre | TODO: confirm (e.g. `.in`). Nothing in the code is tied to one data centre. |
| HTTPS certificate for `zet run` | `server/index.js` reads `key.pem` and `cert.pem` from the widget folder. They are git-ignored (`*.pem`) and **not in the repo**. |

---

## 7. Setup and local development

```bash
# 1. Clone and enter the repo
git clone <REPO_URL> Befree-project
cd Befree-project

# 2. Install each widget's packages
cd befree_admin_widget && npm install && cd ..
cd befree_deals_widget && npm install && cd ..
cd befree_project && npm install && cd ..
```

**3. Local HTTPS certificate.** `zet run` and `npm start` need `key.pem` and `cert.pem` in the widget folder you run. Create a self-signed pair (do not commit them; `*.pem` is git-ignored):

```bash
# macOS / Linux / Git Bash (run inside the widget folder)
openssl req -x509 -newkey rsa:2048 -nodes -keyout key.pem -out cert.pem -days 365 -subj "/CN=127.0.0.1"
```

```powershell
# Windows PowerShell: use the openssl that ships with Git for Windows
& "C:\Program Files\Git\usr\bin\openssl.exe" req -x509 -newkey rsa:2048 -nodes -keyout key.pem -out cert.pem -days 365 -subj "/CN=127.0.0.1"
```

**4. Leads backup mail (optional).** Copy `.env.example` to `.env` in `befree_project/` and fill in your SMTP settings (see [section 8](#8-environment-variables)).

```bash
cp befree_project/.env.example befree_project/.env        # macOS / Linux
```
```powershell
Copy-Item befree_project\.env.example befree_project\.env  # Windows
```

**5. Run one widget locally** (only one at a time: they all use port 5000):

```bash
cd befree_project
zet run          # or: npm start
```

The console prints `Zet running at https://127.0.0.1:5000`.

**6. Trust the local server and open the widget in CRM.**

1. Open `https://127.0.0.1:5000` in the same browser, click **Advanced → Proceed to 127.0.0.1 (unsafe)**.
2. In Zoho CRM, point the widget to the local URL for testing (TODO: confirm the team's exact steps in Setup > Developer Hub > Widgets / sandbox).
3. Opened directly in a browser tab (not inside CRM), the widgets show "Open this widget inside Zoho CRM" or "Could not load CRM data". That is expected.

---

## 8. Environment variables

Used only by the Leads backup mail server (`befree_project/server/send-invitation.js`). Read from the environment, or from `befree_project/.env` (loaded by `server/index.js`).

| Name | Required | Example (placeholder) | Description |
|---|---|---|---|
| `SMTP_HOST` | Yes, for the backup mail | `smtp.example.com` | SMTP server host |
| `SMTP_PORT` | Yes | `587` | `465` = SSL; `587` or `25` = STARTTLS |
| `SMTP_USER` | Yes | `invites@example.com` | SMTP login |
| `SMTP_PASS` | Yes | `<YOUR_SMTP_PASSWORD>` | SMTP password. Never commit it. |
| `MAIL_FROM` | Yes | `Befree <invites@example.com>` | Sender shown to the lead |
| `ALLOWED_ORIGINS` | No | `https://crm.example.com` | Comma-separated web pages allowed to call the endpoint. Default: Zoho domains and localhost |

If any required value is missing, the endpoint answers `503` and the widget shows "Invitation could not be sent: … the backup mail server is not set up (missing …)".

`befree_project/.env.example`:

```bash
SMTP_HOST=
SMTP_PORT=
SMTP_USER=
SMTP_PASS=
MAIL_FROM=
ALLOWED_ORIGINS=
```

---

## 9. Zoho CRM configuration required

Field API names live in each widget's `app/js/config.js` (Deals and Leads) and in `app/js/data.js` (Admin). Change them there, not in other files.

**Deals module**

- [ ] Standard fields: `Deal_Name`, `Account_Name`, `Contact_Name`, `Owner`, `Created_By`, `Amount`, `Expected_Revenue`, `Stage`, `Probability`, `Closing_Date`, `Next_Step`, `Reason_For_Loss__s`, `Type`, `Lead_Source`, `Campaign_Source`, `Description`, `Currency`, `Exchange_Rate`
- [ ] Service field `Services_List` (multi-select picklist) with values: Accounting Services, Audit Support Services, Bookkeeping Services, Mortgage Services, Paraplanning Services, Payroll Services, Tax Services, Virtual Admin Services
- [ ] Service amount fields: `Accounting_Services_Amount`, `Audit_Support_Services_Amount`, `Bookkeeping_Services_Amount`, `Mortgage_Services_Amount`, `Paraplanning_Services_Amount`, `Payroll_Services_Amount`, `Tax_Services_Amount`, `Virtual_Admin_Services_Amount`
- [ ] Optional `Won_Date` and `Lost_Date` (date fields) plus a **workflow rule** that fills them when Stage becomes Closed Won / Closed Lost. Without them, the Closing Date is used. TODO: confirm whether these fields exist.
- [ ] Related lists used: `Notes`, `Tasks`, `Attachments`, `Contact_Roles`, `Stage_History`
- [ ] Optional Deals fields listed as `extra` in `befree_deals_widget/app/js/config.js` (`sourcedBy`, `approval`, `acceptance`, `rejectReason`, Touches module). Empty = "Not set up yet".

**Leads module**

- [ ] `First_Name`, `Last_Name`, `Designation`, `Email`, `Secondary_Email`, `Company`, `Country`, `No_of_Employees`, `Owner`, `Lead_Status`, `Email_Opt_Out`, `Converted_Deal`, `Phone`, `Mobile`, `Lead_Source`, `Industry`, `Rating`, `Website`, `City`, `Services_List`
- [ ] `Lead_Status` values used by the stepper: Not Contacted, Contacted, Pre-Qualified, Qualified (and Junk for "Mark as junk")
- [ ] AI fields: `AI_Summary_Data` (multi-line, large) and `Lead_Temperature` (picklist: Hot, Warm, Cold, Not enough data)
- [ ] Unsubscribe fields read by Send email: `Unsubscribed_Mode`, `Unsubscribed_Time` (Zoho system fields)

**Other modules**

- [ ] Accounts, Contacts, Campaigns, Notes, Events (meetings), Calls, Tasks: read by the Admin widget
- [ ] Optional `Sales_Targets` module with `Country`, `Period`, `Target_Amount` (Forecast vs target card)

**CRM functions** (create in Setup > Developer Hub > Functions, as standalone functions, callable from widgets)

- [ ] `lead_ai_summary` from `befree_project/crm_functions/lead_ai_summary.dg`; needs a CRM variable `openai_key` (`<YOUR_OPENAI_KEY>`)
- [ ] `lead_convert_to_deal` from `befree_project/crm_functions/lead_convert_to_deal.dg`

**Profiles** (mapped in `config.js` → `profiles`)

- [ ] Administrator, Admin, RevOps → Admin; BDM; BDE; Marketing. Any other profile is view only.
- [ ] Users need read access to the modules above, and the Send Mail permission for invitations.

### 9.1 `config.js` reference

All business settings for the Deals and Leads widgets are in their `app/js/config.js`. An empty string (`''`) for a field means "not set up yet"; the widget then shows "Not set up yet" for that part instead of failing.

**Deals: `befree_deals_widget/app/js/config.js`**

| Key | Default | Meaning |
|---|---|---|
| `deal.*` | `Deal_Name`, `Account_Name`, … | Deals field API names (see the checklist above) |
| `serviceAmounts` | 8 services → `*_Services_Amount` | Service name → its amount field |
| `timeline` | `'Closing_Date'` | Field used as the deal's timeline |
| `extra.sourcedBy` | `''` | Picklist: BDE, BDM, Marketing, Referral, AI SDR |
| `extra.nextStepUpdated` | `''` | Date the Next Step last changed (deal-health alerts) |
| `extra.approval` | `''` | Picklist: Not needed, Pending, Approved, Rejected |
| `extra.acceptance` | `''` | Picklist: Not needed, Pending, Accepted, Rejected |
| `extra.rejectReason` | `''` | Picklist for rejected deals |
| `extra.touch*` | `''` | Touches module and its fields (lookup to Accounts) |
| `contactRoles` | `{}` | Role ID → name, only if CRM returns IDs |
| `stageIds` | 7 stage IDs | Stage ID → name for Stage History (IDs are specific to one CRM org; TODO: confirm they match yours) |
| `profiles` | Administrator/Admin/RevOps → Admin, BDM, BDE, Marketing | CRM profile → Befree role |
| `users` | `[]` | Staff for follow-up suggestions: `{ id, name, role, country }` |
| `stages` | Qualified 10 … Closed-lost 0 | Befree stage path (R2) |
| `rejectReasons` | Not a fit, No need, Wrong contact, Other | Reasons for rejecting a deal |
| `nextStepNeedsQualification` | `true` | A next step can move the stage only with qualification complete |
| `approvalMonths` | `3` | Timeline beyond this needs Sales Manager approval |
| `ownerAlertDays` / `managerAlertDays` | `2` / `7` | Business days without a next step before alerts |
| `maxPushes` | `2` | Closing-date pushes before review |
| `influencedDays` | `180` | Touches this many days before creation count as marketing-influenced |
| `lockServicesAt` | `90` | Services can't change from this probability |

**Leads: `befree_project/app/js/config.js`**

| Key | Default | Meaning |
|---|---|---|
| `modules` | Contacts, Accounts, Deals, Touches, Tasks, Events | CRM module API names |
| `lead.*` | `First_Name`, `Email`, `Lead_Status`, … | Leads field API names; `lifecycle`, `backToColdOn`, touch and meeting custom fields are `''` (not set up) |
| `ai.functionName` | `lead_ai_summary` | CRM function behind AI summary |
| `ai.savedField` / `ai.temperatureField` | `AI_Summary_Data` / `Lead_Temperature` | Where the summary and temperature are saved |
| `acceptOnInvite` | `true` | A sent invitation counts as an accepted meeting (unlocks Convert to Deal) |
| `inviteNote` | `Meeting invitation sent` | Title of the note that records an invitation |
| `inviteFrom` | `''` | CRM sender ('' = the signed-in user) |
| `mailFallbackUrl` | `''` | Backup mail endpoint ('' = local zet server only) |
| `convert.functionName` | `lead_convert_to_deal` | CRM function behind Convert to Deal |
| `freeMail` | gmail.com, outlook.com, … | Email domains ignored by the duplicate check |
| `closedTaskStatus` | Completed, Done, Cancelled | Task statuses treated as closed |
| `fields.*` | Contacts, Accounts, Touches, Tasks, Events, Deals | Field names for the contact-based view ("suggested, not confirmed") |
| `profiles`, `users` | as in Deals | Roles and staff |
| `stages` | Qualified 10 … Closed-lost 0 | Befree stage %s (R2) |
| `highIntentTypes` | Pricing page, Offer request, Meeting request, Self-booked meeting | Touch types that make a lead Hot |
| `warmDays` / `hotDays` | `30` / `30` | Windows for Warm and Hot |
| `outcomes` | Accepted, Rejected, No-show | Meeting outcomes |
| `maxReschedules` | `2` | Reschedules before "back to Cold" |
| `rejectReasons` | Not a fit, No need, Wrong contact, Other | Reasons for a rejected meeting |

**Admin: constants in `befree_admin_widget/app/js/data.js`** (no separate config file): `CODES` (US, UK, AU), `RANGE_DAYS`, `SERVICES` and `SERVICE_AMOUNT_FIELDS`, `STAGE_BUCKET`, `CHANNELS` and `CHANNEL_ALIASES`, `COUNTRY_VALUES`, `STUCK_DAYS` (30), `TARGETS` (`Sales_Targets` module), `LEAD_RESPONSE` (Calls, Tasks), `WON_DATE_FIELD` / `LOST_DATE_FIELD` (`Won_Date` / `Lost_Date`).

---

## 10. Business logic explained

All Admin rules live in one place, `befree_admin_widget/app/js/data.js`, so every card adds up the same.

### 10.1 Currency → INR (`getDealAmountINR`)

Zoho's `Exchange_Rate` is **foreign units per 1 home unit**, so ₹ = amount ÷ `Exchange_Rate`. A deal in another currency with **no** rate is not added anywhere and is named in the banner warning.

> Example: an AUD deal of A$1,20,000 with `Exchange_Rate` 0.018 → 1,20,000 ÷ 0.018 = **₹66,66,666.67** (shown as ₹66.7 L).

### 10.2 Won date (`getWonDate`)

The day a closed deal counts as won (or lost):

1. `Won_Date` (won) or `Lost_Date` (lost), when the field exists and is filled
2. otherwise `Closing_Date`
3. a date in the future counts as **today** (a deal cannot be won after today)

Stage History is **not** used for this. It is only displayed in the Deals widget.

> Example: a deal won on 28 Nov with Closing Date 15 Dec. With `Won_Date` = 28 Nov, it appears on **28 Nov**. Without `Won_Date`, it counts as **today** until 15 Dec passes, then on 15 Dec.

Open-deal forecasts and "overdue" still use `Closing_Date`.

### 10.3 Service amounts vs deal Amount

- If **any** service amount field is filled, the deal counts as the **sum of its service amounts**, as on the Deals page. An empty one counts as ₹0.
- If none is filled, `Amount` is split equally across the deal's services.
- If the sum differs from `Amount`, the banner shows a yellow warning with links to those deals: "1 deal has service amounts that don't match its deal Amount: *Acme Pvt Ltd*. Totals use the service amounts, as shown on the deal page."

> Example: Amount ₹10,00,000; Accounting ₹5,00,000, Payroll ₹3,00,000, Tax empty. The deal counts as **₹8,00,000** (5 L + 3 L + 0) and is named in the warning.

### 10.4 Date buckets

| Range | One bucket per | Labels for today = 30 Nov 2026 |
|---|---|---|
| Last 7 days | day | 24 Nov, 25 Nov, …, 30 Nov |
| Last 30 days | 7-day week ending today (first one shorter) | 1–2 Nov, 3–9 Nov, 10–16 Nov, 17–23 Nov, 24–30 Nov |
| Last 90 days | calendar month (first starts with the period) | Sep, Oct, Nov |
| Last 12 months | calendar month | e.g. Dec 25 … Nov 26 |
| All time | month (or year if over 24 months) | |

Buckets **sum** revenue and **count** deals; empty buckets are 0. Revenue trend, both "Deals won vs lost" charts and the Leads chart use the same buckets.

### 10.5 Won vs lost, win rate, conversion

- **Win rate** = won ÷ (won + lost) × 100, counted by number of deals, using won and lost dates in the period. Open deals are not counted.
  > 5 won, 2 lost → 5 ÷ 7 = **71.4%**
- **Moved rate** (Leads card) = leads moved to deals ÷ all leads.
  > 13 ÷ 34 = **38.2%**
- **Forecast** = Σ open deal amount × stage % (Qualification 10, Needs Analysis 20, Value Proposition 40, Identify Decision Makers 60, Proposal/Price Quote 75, Negotiation/Review 90). **Best case** = the same deals at full amount.

### 10.6 Number formatting (`app.js`)

| Value | Shown as |
|---|---|
| 7,80,00,000 | ₹7.80 Cr |
| 45,00,000 | ₹45.0 L |
| 1,25,000 | ₹1,25,000 |
| Full amounts (tables) | ₹1,25,00,000 |

---

## 11. Send email / invitation flow

Code: `befree_project/app/js/crm.js` → `invite()`, server `befree_project/server/send-invitation.js`.

1. **Opt-out check first.** If `Email_Opt_Out` is true, or `Unsubscribed_Mode` / `Unsubscribed_Time` is set → nothing is sent: "This lead has opted out of emails. Invitation not sent."
2. **Address.** `Email`, else `Secondary_Email`; none → "This lead has no email address."
3. **Meeting.** The lead is added to the meeting as a participant (no Zoho notification).
4. **Zoho CRM first.** Send Mail from `inviteFrom` (config.js) or the signed-in user's CRM email.
5. **Fallback.** If CRM refuses or fails for any reason other than opt-out (e.g. "all addresses in the recipient list are blocked"), the same subject and body go to `POST /api/send-invitation` (`mailFallbackUrl` in config.js; empty = the local zet server while testing).
6. **Record.** A note titled **"Meeting invitation sent"** is added: "Meeting invitation sent to `<email>` via `<Zoho CRM | SMTP fallback>` on `<date time>`". **This note unlocks Convert to Deal** (with `acceptOnInvite: true`).

```mermaid
sequenceDiagram
  participant U as User
  participant W as Leads widget
  participant C as Zoho CRM
  participant S as Backup mail server
  participant M as SMTP
  U->>W: Send email → Send invitation
  W->>W: Opted out? No email? → stop with message
  W->>C: Add lead to meeting
  W->>C: Send Mail (zrc)
  alt CRM sends
    C-->>W: SUCCESS
  else CRM refuses (e.g. blocked)
    W->>S: POST /api/send-invitation
    S->>M: sendMail (nodemailer)
    M-->>S: queued
    S-->>W: { ok: true }
  end
  W->>C: Add note "Meeting invitation sent"
  W-->>U: "Invitation sent to …" (Convert to Deal unlocks)
```

**Messages a user may see**

| Message | Meaning |
|---|---|
| Invitation sent to `<email>`. | Sent through CRM |
| Invitation sent to `<email>` (via backup mail server). | CRM refused; SMTP fallback sent it |
| This lead has opted out of emails. Invitation not sent. | Opt-out or unsubscribe |
| This lead has no email address. | No Email or Secondary_Email |
| Invitation could not be sent: CRM said "…", and … | Both failed; the lead stays locked |
| The invitation email was sent to …, but the note recording it was not saved… | Add the note by hand; do not resend |

---

## 12. Data refresh

**Admin widget** (`app.js`, `data.js`)

- **On load**: always reads CRM fresh (nothing stored in the browser).
- **Refresh button**: clears the cached rows, re-reads CRM, redraws the open tab, updates "Last updated".
- **Country / date range / tab change**: recalculates from rows read in the last **2 minutes**; older rows are read again.
- **Auto-refresh**: every **5 minutes** while the widget is visible (checked every 30 seconds, and when you come back to the tab).
- **Midnight**: a new local day refreshes data and moves the date window on.

**Deals and Leads widgets** (`deal.js`, `lead.js`)

- Read CRM when a record is opened or selected in the left list, and after every action. The Leads list has its own Refresh button.
- **Auto-refresh**: every **5 minutes** while the widget is visible (checked every 30 seconds, and when you come back to the tab), the open record and the left list are read again.
- It waits while something is being saved, a form is open (Leads: edit, convert, AI summary loading), or text is typed on the page, so nothing you are working on is lost. A failed background read leaves the page as it is.

---

## 13. Server API reference

Only the Leads server (`befree_project/server/`) has an API endpoint. All servers also serve `GET /app/*` (static files) and `GET /plugin-manifest.json`.

| Method | Path | Body (JSON) | Response |
|---|---|---|---|
| `POST` | `/api/send-invitation` | `leadId`, `to`, `subject`, `html`, `replyTo` (optional) | `200 { ok: true, messageId }` · `400` invalid input · `403` page not allowed · `429` over 20 sends in 15 min · `502` SMTP failed · `503` SMTP not set up |
| `OPTIONS` | `/api/send-invitation` | | `204` (CORS preflight) |

```bash
curl -k -X POST https://127.0.0.1:5000/api/send-invitation \
  -H "Content-Type: application/json" \
  -d '{"leadId":"1234567890","to":"test@example.com","subject":"Meeting invitation: Intro call on 1 Dec 2026","html":"<p>Hi, you are invited.</p>","replyTo":"sales@example.com"}'
```

```powershell
curl.exe -k -X POST https://127.0.0.1:5000/api/send-invitation -H "Content-Type: application/json" -d '{\"leadId\":\"1234567890\",\"to\":\"test@example.com\",\"subject\":\"Meeting invitation\",\"html\":\"<p>Hi</p>\"}'
```

Input rules: valid email for `to` and `replyTo`; `subject` up to 200 characters with no line breaks; `html` up to 50,000 characters; `leadId` letters, digits, `_` or `-`.

---

## 14. Testing

Tests use Node's built-in runner (`node:test`); no extra packages.

```bash
cd befree_admin_widget && node --test test/*.js
cd befree_deals_widget && node --test test/*.js
cd befree_project && node --test test/*.js
```

```powershell
cd befree_project; node --test (Get-ChildItem test\*.js).FullName
```

| Widget | Tests | Covers |
|---|---|---|
| Admin | `admin-data.test.js`, `global-search.test.js`, `revenue-forecast.test.js` | stage groups, currency, won date, service amounts, buckets, every card's totals, search, forecast |
| Deals | `deal-rules.test.js` | qualification, roles, amounts, stage rules |
| Leads | `lead-rules.test.js`, `lead-invite.test.js`, `lead-ai-summary.test.js`, `deluge.js`, `send-invitation.test.js` | lead rules, invitation flow (CRM, fallback, opt-out, no SMTP), AI summary, Deluge checks, the mail endpoint (with a local fake SMTP server) |

**Built-in reconciliation checks (Admin).** After every render, `app/js/checks.js` compares figures that must agree and writes `[check] … mismatch` to the browser console if one does not. Open the console (F12) to see them:

| Check | Must be true |
|---|---|
| `sum(services) = confirmed amount` | Service bars add up to the Confirmed KPI |
| `service deal shares = confirmed deals` | Service deal shares add up to the confirmed deal count |
| `sum(channels) = confirmed amount` | Channel amounts add up to the Confirmed KPI |
| `stage counts = Unconfirmed deals KPI` / `stage amounts = Unconfirmed amount KPI` | Stage card matches the KPIs |
| `sum of country confirmed amounts = ALL` | Countries add up to All countries |
| `sum of country targets = ALL target` | Targets add up |
| `Won only = Confirmed amount KPI` / `Open only = Unconfirmed amount KPI` | The switch cards match the KPIs |
| `won + open = Won + Open` | Every switch option adds up |
| `marketing revenue KPI = sourced Won only` / `marketing pipeline KPI = sourced open deals` | Marketing KPIs match their deals |
| `influenced: Tab 1 KPI = Tab 3 KPI` | Influenced figure is the same on both tabs |
| `leads by channel add up to new leads` | Leads card is complete |
| `lead temperature total = open leads` | Temperature counts cover all open leads |
| `at-risk value <= unconfirmed amount` / `at-risk count <= unconfirmed deals` | At-risk is a subset of open deals |
| `confirmed table rows = footer count = Confirmed KPI` | Table matches the KPI |

**Adding a test**: add a `test('…', () => { … })` block to the matching file in `test/`. Data tests load the real `app/js/*.js` file in a `vm` context with a stub for Zoho (see the top of `admin-data.test.js` or `lead-invite.test.js`).

---

## 15. Build and deploy to Zoho CRM

```bash
cd befree_deals_widget     # or befree_admin_widget / befree_project
zet pack                   # creates dist/<widget>.zip (only app/ files)
```

1. In Zoho CRM: **Setup > Developer Hub > Widgets** (TODO: confirm menu path for your edition).
2. Open the widget and upload the new zip from `dist/`.
3. Place it where it belongs: Admin as a **Web tab**; Deals and Leads on their module pages / as Web tabs (TODO: confirm current placements).
4. Hard-refresh the CRM page (**Ctrl+F5** / **Cmd+Shift+R**).
5. **Leads backup mail**: deploy `befree_project` (with `npm install` and the SMTP environment variables) to a public HTTPS host, set `mailFallbackUrl` in `befree_project/app/js/config.js` to `https://<your-host>/api/send-invitation`, then `zet pack` and upload.

**Versioning and rollback.** Script tags carry a cache tag (`?v=…`) in `widget.html` (Admin). Keep the previous zip from `dist/` (git-ignored, so store it elsewhere) to roll back by re-uploading it, or check out the previous commit and run `zet pack` again. TODO: confirm the team's versioning scheme.

---

## 16. Git workflow for the team

```bash
git pull                                  # always, before you start
git checkout -b feature/deals-contact-roles
# … work …
git add -A
git commit -m "Deals: show Contact roles under Services"
git push -u origin feature/deals-contact-roles
```

- **Branch names**: `feature/<area>-<change>`, `fix/<area>-<bug>`, e.g. `fix/admin-revenue-buckets`.
- **Commit messages**: say what changed and where, e.g. "Leads: SMTP fallback when CRM blocks an address", "Admin: weekly buckets ending today".
- **Pull requests**: one change per PR; describe what and why; include screenshots for UI changes; at least one reviewer.
- **Never commit**: `.env`, `*.pem`, `node_modules/`, `dist/`, `*.zip`, logs (all in `.gitignore`).

**Pre-push checklist**

- [ ] `node --test test/*.js` passes in every widget you changed
- [ ] Tested with `zet run` inside CRM, no console errors
- [ ] No secrets or real customer data in code, tests or screenshots
- [ ] `config.js` API names match your CRM

---

## 17. Troubleshooting

| Problem | Cause | Fix |
|---|---|---|
| "Sorry, we are unable to send the email because all addresses in the recipient list are blocked." | Zoho blocked the address (bounce or complaint) | The widget retries through the backup mail server. Set the SMTP variables and `mailFallbackUrl`. Do not send to opted-out leads. |
| "…the backup mail server is not set up (missing …)" | SMTP environment variables missing | Fill `befree_project/.env` and restart the server |
| Charts not updating / stale data | Old widget version in Zoho, or 2-minute cache | Re-upload the latest `zet pack` zip, hard-refresh (Ctrl+F5), click the Refresh button |
| Amounts don't match a CRM report | Currency conversion, won date vs Closing Date, or service amounts used instead of Amount | See [section 10](#10-business-logic-explained); check `Exchange_Rate`, `Won_Date` and the service amount fields on the deal |
| Widget not loading in CRM | Local certificate not trusted, `key.pem`/`cert.pem` missing, wrong upload, or missing permissions | Open `https://127.0.0.1:5000` and proceed; create the certificate ([section 7](#7-setup-and-local-development)); check the uploaded zip and the profile's access |
| `zet run` fails with `ENOENT … key.pem` | Certificate files not in the widget folder | Create `key.pem` and `cert.pem` (section 7) |
| "5000 port is already in use" | Another widget server is running | Stop it, then run the one you need |
| Git: "embedded git repository" warning | A folder you added contains its own `.git` | `git rm --cached <folder>` and remove that folder's `.git`, or add it as a submodule on purpose |
| Git: "LF will be replaced by CRLF" | Windows line endings | Safe to ignore; or set `git config core.autocrlf true` (Windows) / `input` (macOS, Linux) |
| PowerShell: `rm -rf` does not work | PowerShell syntax | `Remove-Item -Recurse -Force <path>` |
| "Open this widget inside Zoho CRM" | Page opened directly in a browser | Open it from CRM |
| "The CRM profile "…" is not matched to a Befree role" | Profile name not in `profiles` (config.js) | Add the profile to `profiles` |

---

## 18. Known limitations / POC notes

- **Backup mail endpoint** accepts any recipient from allowed pages. The origin check, 20-per-15-minutes rate limit and input checks reduce abuse but are not authentication. Add real authentication before production.
- `server/index.js` is not uploaded by `zet pack`; the backup mail needs its own hosting.
- Without `Won_Date` / `Lost_Date` fields and a workflow, revenue is dated by `Closing_Date`.
- Totals use service amounts when set, so they can differ from Zoho reports that use `Amount`.
- Contacts module field names in `befree_project/app/js/config.js` (`fields`) are marked "suggested, not confirmed".
- `befree_admin_widget/app/js/channel-contribution.js` and `css/channel-contribution.css` are not loaded by `widget.html`.
- `config.js` `users: []` (Leads) is empty; follow-up suggestions need real staff entries.
- The At-risk card's "stuck in stage" rule needs a stage date from CRM.
- Lead response time reads Calls and Tasks only (TODO in `data.js`: add emails if logged in a module).

---

## 19. Changelog

### 30 Nov 2026

- **Admin**:
  - Revenue counted by won date (`Won_Date` → `Closing_Date`).
  - One shared amount rule (`getDealAmountINR`, ₹ via `Exchange_Rate`, service amounts).
  - Weekly and monthly buckets.
  - Y-axis and tooltips on Revenue trend and Deals won vs lost.
  - Service-amount warning with deal links.
  - Auto-refresh every 5 minutes and at midnight.
  - "Days idle" removed from At-risk deals.
  - Typography system (Inter, weights 400/500/600).
  - Country bars aligned.
- **Deals**:
  - Services and Contact roles moved to the right column.
  - Deal owner card removed.
  - Wider left list (350px).
  - Larger header name.
  - Deal names capitalised for display.
- **Leads**:
  - Send email always sends unless opted out (Zoho CRM first, then SMTP fallback via `POST /api/send-invitation`).
  - Stepper aligned with the action buttons.
  - Lead details aligned with Activity.
  - Lead owner no longer shown.
  - Larger header name.

### Earlier (from git log)

- `cee7293` ui-ux improved · `ce5d9c8` bar chart fixed · `0c36010` removed idle from admin · `1374fd2` Leads UI changes main · `e56ef9f` done ui fix · `834b231` Changes of POC done · `c96162b` Revenue Forecast: visible load errors, cache refresh, clearer trend note · `b3ad45d` Merge GitHub main, keeping the admin redesign, Revenue Forecast and Leads Send email fix

---

## 20. Contributors / contact

- Project owner: Bikash Gupta
- Developers: Abhijay and Bikash
- Zoho CRM admin: Abhijay
- Support contact: gbikash5750@gmail.com