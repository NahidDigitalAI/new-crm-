# 🎓 Study Abroad Lead CRM (Google Sheets Live Sync)

A fast, mobile-friendly **Study Abroad Lead CRM** powered by **Google Sheets + Google Apps Script** — zero database limits, zero email rate limits, and real-time team collaboration.

## ✨ Key Features
- **Dual Google Sheets Architecture:**
  - **Admin Sheet (Private):** Stores `Users` (hashed passwords, roles, approval status) and `Settings` (WhatsApp templates, tags, weekly off-day).
  - **Leads Sheet (Separate):** Stores only `Leads` — safely shareable without exposing user credentials.
- **3-Role Access Control:**
  - **Admin:** Full control, Approve/Block/Delete users, assign roles (`Admin` / `Moderator` / `Staff`), manage Sheet URLs, WhatsApp templates, and delete leads.
  - **Moderator:** View and edit all team leads, assign leads to staff, export reports.
  - **Staff:** View and manage only their assigned leads.
- **Manual Admin Approval Workflow:** New signups see an approval popup and remain locked out until approved by Admin.
- **30-Second Auto Background Sync:** Automatically syncs team updates, stage changes, notes, and user approvals without manual refresh.
- **Lead Operations:** Quick Paste parser (Facebook/WhatsApp forms), Call Mode with keyboard shortcuts, WhatsApp Queue & templates, Drag-and-Drop Pipeline, Document Checklist, University Applications, Fee Tracker, Duplicate Merger, A4 Counseling Sheet Print/PDF, and Excel/CSV Import & Export.
- **PWA Support:** Installable on Android, iOS, and Desktop with Dark/Light theme.

## 📁 Project Files
- `index.html` — Complete CRM web app (already linked to your Apps Script Web App URL)
- `google-apps-script.js` — Backend script for Google Sheets (`Code.gs`)
- `manifest.json` — PWA manifest
- `sw.js` — Service worker (auto-clears old caches)
- `README.md` — Setup & usage guide

## 🚀 Quick Setup
1. **Deploy Google Apps Script (Admin Sheet):**
   - Open your **Admin Google Sheet** → **Extensions → Apps Script**.
   - Paste `google-apps-script.js` into `Code.gs` and Save.
   - Click **Deploy → New deployment** (or **Manage deployments → Edit → New version**) → Type: **Web app** → Execute as: **Me** → Who has access: **Anyone** → **Deploy**.
2. **Host Frontend (GitHub Pages / Vercel):**
   - Upload `index.html`, `manifest.json`, `sw.js`, and `README.md` to your repository (delete old `supabase-setup.sql` if present).
3. **Connect Separate Leads Sheet:**
   - Sign in as Admin (`nahiddigitalai@gmail.com` / `415680`).
   - Open the **🛡 Admin** tab → paste your separate Leads Google Sheet URL → click **💾 Connect Leads Sheet**.
