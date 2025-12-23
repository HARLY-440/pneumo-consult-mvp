# Pneumo Consult MVP

A small **learning MVP** web app to manage **medical consultations** (pulmonology service):
- Dashboard: list + search + filters (diagnosis, date ranges)
- Consultation detail page
- Create / edit / delete consultations
- Stats page
- **JWT authentication**
- Multi-users:
- Backend: **Express + Prisma + SQLite**
- Frontend: **Next.js (App Router) + TypeScript**

> ⚠️ Learning project. Do **not** use in production with real sensitive/medical data.

---

## Repository Structure

- `api/` : Backend (Express, Prisma, SQLite, JWT)
- `web/` : Frontend (Next.js)

---

## Requirements

- Node.js (>= 18 recommended)
- npm

---

## Install

Clone the repository and install dependencies in both folders:

```bash
git clone <REPO_URL>
cd pneumo-consult-mvp

cd api
npm install

cd ../web
npm install
