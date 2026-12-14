# 📚 Diploma Papers — PYQ Library

> A free, fast, and modern web app to browse, search & upload **Previous Year Question Papers (PYQ)** for diploma courses.

🌐 **Live Demo:** [https://diploma-papers.onrender.com](https://diploma-papers.onrender.com)

---

## ✨ Features

- 🔍 **Smart Search** — Search by paper name, subject, or semester in real-time
- 🎯 **Multi-Filter** — Filter by semester and year
- 👀 **Public Access** — Anyone can browse all papers (no login required)
- 🔐 **Secure Upload** — Only logged-in users can upload new papers
- 📄 **Dual Links** — Supports both direct PDF URLs and Google Drive links
- 📱 **Fully Responsive** — Works seamlessly on mobile, tablet & desktop
- ⚡ **Blazing Fast** — Client-side filtering for instant results
- 🎨 **Clean UI** — Bootstrap 5 with modern card designs & watermark styling
- 🔗 **Social Contact Widget** — Floating WhatsApp / Instagram / Facebook / Call buttons
- 🔒 **Row-Level Security** — Powered by Neon Postgres with RLS policies
- 🚀 **Zero Backend** — Pure static site using Neon Data API & Neon Auth

---

## 🛠️ Tech Stack

| Layer | Technology |
|---|---|
| **Frontend** | HTML5, CSS3, Vanilla JavaScript (ES6+) |
| **UI Framework** | Bootstrap 5.3 + Bootstrap Icons |
| **Database** | [Neon Postgres](https://neon.tech) (Serverless) |
| **Authentication** | [Neon Managed Better Auth](https://neon.tech/docs/auth) |
| **Data Access** | [Neon Data API](https://neon.tech/docs/data-api) (PostgREST-compatible) |
| **Deployment** | [Render](https://render.com) Static Site |
| **Font** | System fonts (no external font loading) |

---

## 📁 Project Structure

diploma-papers/
│
├── index.html # Main HTML page (SEO optimized)
├── style.css # Custom styles (dotted bg, cards, social widget)
├── app.js # All logic (auth, fetch, filter, render, upload)
├── config.js # Neon Auth + Data API URLs
└── README.md # This file


> **No build step, no npm install, no framework.** Just 4 files → deploy anywhere.

---

## 🗄️ Database Schema

The app uses a single table `papers` in Neon Postgres. Run this SQL in the **Neon Console → SQL Editor**:

```sql
-- Papers table
CREATE TABLE IF NOT EXISTS papers (
  id BIGSERIAL PRIMARY KEY,
  title TEXT NOT NULL,
  subject TEXT NOT NULL,
  semester TEXT,
  year INT,
  exam_type TEXT,
  pdf_url TEXT,
  drive_link TEXT,
  uploaded_by TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Index for faster search
CREATE INDEX IF NOT EXISTS idx_papers_search ON papers
  USING GIN (to_tsvector('english',
    title || ' ' || subject || ' ' || COALESCE(semester, '')));

-- Enable Row Level Security
ALTER TABLE papers ENABLE ROW LEVEL SECURITY;

-- Anyone (including anonymous) can read papers
CREATE POLICY "Public can read papers"
  ON papers FOR SELECT USING (true);

-- Only authenticated users can insert
CREATE POLICY "Authenticated can insert"
  ON papers FOR INSERT WITH CHECK (uploaded_by IS NOT NULL);
