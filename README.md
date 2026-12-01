# Mirsad — مرصاد | Smart Market & Inventory Management

Mirsad is an Arabic (RTL) web application for managing a market's stock and expiry dates — built to keep waste returns out of sellable stock and give supervisors a live view of their inventory.

## ✨ Features

- 📦 **Products & stock management** — products, batches, quantities
- ⏰ **Expiry tracking** — 90-day warning / 30-day critical alerts, in-app expiry notifications
- 🔁 **Returns & waste management** — waste/damage returns recorded separately, never mixed into sellable stock
- 🏪 **Suppliers** — supplier list with returns-acceptance policy
- 👥 **Employees** — admin / employee roles
- 📊 **Reports & branded Excel exports** — returns, products and expiry reports with cost prices
- 🔔 **Live activity feed, auto-refresh, animated dashboard**
- 📷 **Barcode search & camera scanning**
- 🎨 Gold / coffee / vanilla theme, fully responsive (mobile-first)

## 🛠️ Tech Stack

- **Angular 22** (TypeScript)
- **Supabase** (PostgreSQL + PostgREST)
- **Bootstrap**
- **Vercel** (hosting & deployment)

## 🚀 Live Demo

👉 https://mirsad-tracker-gilt.vercel.app

## ⚙️ Getting Started

```bash
npm install
ng serve
```

Then open http://localhost:4200.

### Supabase setup

Create a Supabase project, apply the database schema, and set your Supabase project URL and anon key in `src/environments/environment.ts`.

## 👨‍💻 Author

**Eng || Mohamed Reda** — Front-End Developer (Angular)
