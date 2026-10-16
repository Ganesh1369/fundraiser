# Admin Panel Design System

Extracted from ICE Fundraiser `phase-2.1-release` (2026-08-11 tip). Self-contained — drop the tokens + patterns below into any new admin panel to get the same look-and-feel without hunting through the source repo.

**Stack it was built on:** Angular 21 standalone components + Tailwind v4 (CSS-native `@theme`) + `lucide-angular` for icons + `flatpickr` for dates. Nothing in the tokens is Angular-specific — the CSS transposes cleanly to React, Vue, or plain HTML.

---

## 1. Design language in one sentence

**Minimal · Elegant · Mobile-First.** White canvas, midnight-blue sidebar, one saturated green accent, generous whitespace, soft shadows instead of hard borders, quiet greys for chrome so data is the loudest thing on screen.

---

## 2. Design tokens

Paste into your global stylesheet. If Tailwind v4, wrap in `@theme { ... }`; if plain CSS, wrap in `:root { ... }` and drop the `--color-` prefix conventions you don't want.

### 2.1 Color

```css
/* Primary — Green (CTAs, links, active nav, positive states) */
--color-primary-50:  #f0fdf4;
--color-primary-100: #dcfce7;
--color-primary-200: #bbf7d0;
--color-primary-300: #86efac;
--color-primary-400: #4ade80;
--color-primary:     #22c55e;   /* default green */
--color-primary-500: #16a34a;   /* hover */
--color-primary-600: #15803d;
--color-primary-700: #166534;
--color-primary-800: #14532d;
--color-primary-900: #052e16;

/* Accent — Dark Navy (sidebar, headings, dark surfaces) */
--color-accent-50:  #f0f4f8;
--color-accent-100: #d9e2ec;
--color-accent-200: #bcccdc;
--color-accent-300: #9fb3c8;
--color-accent-400: #829ab1;
--color-accent:     #102a43;   /* midnight blue */
--color-accent-500: #627d98;
--color-accent-600: #486581;
--color-accent-700: #334e68;
--color-accent-800: #243b53;
--color-accent-900: #102a43;

/* Neutrals (chrome) */
--surface-page:    #F8F9FA;    /* body bg behind cards */
--surface-card:    #ffffff;    /* card bg */
--surface-hover:   #FAFAFA;    /* table row hover */
--surface-muted:   #F3F4F6;    /* button hover / secondary chip */
--surface-header:  #F9FAFB;    /* table header bg, toolbar bg */

--border-default:  #E5E7EB;    /* card + input + row borders */
--border-subtle:   #F3F4F6;    /* section dividers */

--text-primary:    #171717;    /* body */
--text-heading:    #102a43;    /* headings — same as --color-accent */
--text-secondary:  #374151;
--text-muted:      #6B7280;    /* labels, filter labels, help text */
--text-hint:       #9CA3AF;    /* pagination info, disabled */
--text-placeholder:#D1D5DB;    /* empty-state icons, dot separators */

/* Semantic (badges, notices, action states) */
--success:       #22c55e;   /* also primary */
--warning:       #F59E0B;
--warning-bg:    #FEF3C7;
--warning-text:  #92400E;
--danger:        #EA4335;
--danger-strong: #DC2626;
--danger-darker: #B91C1C;
--info:          #2563EB;
```

**Badge / status color recipe:** `background: rgba(<hex>, 0.10)` + `color: <hex>` — same hex for both. That's why every status pill looks consistent regardless of hue.

### 2.2 Typography

```css
--font-sans: 'DM Sans', system-ui, -apple-system, sans-serif;

/* Body */
body { font-size: 1rem; line-height: 1.6; color: var(--text-primary); }

/* Headings */
h1,h2,h3,h4,h5,h6 {
  font-weight: 700;
  line-height: 1.2;
  letter-spacing: -0.02em;
  color: var(--text-heading);
}

/* Type scale used across pages */
--fs-page-title:   1.5rem;    /* .admin-header h1 */
--fs-card-title:   1.125rem;  /* .card-header h2, .modal-header h2 */
--fs-body:         0.875rem;  /* table cells, buttons, inputs */
--fs-badge:        0.75rem;
--fs-label:        0.75rem;   /* filter/form labels — UPPERCASE + 0.03em tracking */
--fs-stat-value:   1.875rem;  /* dashboard stat cards */
```

**Label convention** (filter labels, form-group labels, `.form-section h3`):

```css
font-size: 0.75rem;
font-weight: 600;
color: var(--text-muted);
text-transform: uppercase;
letter-spacing: 0.03em;
```

### 2.3 Radius

```css
--radius-sm:  6px;   /* badges, small buttons, action-tags */
--radius-md:  8px;   /* buttons, inputs, filter-selects, nav-items */
--radius-lg:  12px;  /* cards, modals, stat cards */
--radius-pill: 9999px; /* status pills */
```

### 2.4 Shadow

```css
--shadow-card:     0 2px 8px  rgba(0,0,0,0.05);   /* every card + stat card */
--shadow-soft:     0 1px 3px  rgba(0,0,0,0.04), 0 1px 2px rgba(0,0,0,0.06);
--shadow-elevated: 0 12px 40px rgba(0,0,0,0.08);  /* dropdowns, popovers */
--shadow-modal:    0 20px 60px rgba(0,0,0,0.25);  /* modal-panel */
```

### 2.5 Spacing

The panel uses a **4/8/12/16/24 rhythm** — no arbitrary values.

| Where                     | Value  |
| ------------------------- | ------ |
| Sidebar padding (header)  | 20px   |
| Sidebar padding (nav)     | 16px   |
| Main content padding      | 24px   |
| Card body padding         | 16–24px|
| Card header padding       | 16px 24px |
| Table cell padding        | 12px 16px |
| Button padding            | 8px 16px |
| Input padding             | 10px 12px |
| Badge padding             | 4px 8px |
| Gap between filter chips  | 12px   |
| Gap between stat cards    | 16px   |
| Gap between dashboard cols| 24px   |

### 2.6 Transitions

```css
--t-fast:   0.15s ease;   /* hovers on chips, checkboxes */
--t-normal: 0.2s ease;    /* buttons, nav-items */
```

### 2.7 Scrollbar (webkit)

```css
::-webkit-scrollbar        { width: 6px; }
::-webkit-scrollbar-track  { background: transparent; }
::-webkit-scrollbar-thumb  { background: #d4d4d4; border-radius: 999px; }
::-webkit-scrollbar-thumb:hover { background: #a3a3a3; }
```

---

## 3. Layout shell

Fixed 260px sidebar on the left, everything else scrolls in `.main-content`. Collapses to no-sidebar under 768px (yes, that's the current behavior — no hamburger; if your project needs mobile nav, that's the first thing to add).

```html
<div class="admin-layout">
  <aside class="sidebar dark">
    <div class="sidebar-header">
      <a href="/" class="logo">
        <img src="/logo.svg" alt="Brand" style="filter: brightness(0) invert(1);">
        <span class="logo-text"><span class="text-gold"> Portal</span></span>
      </a>
      <span class="admin-badge">Admin</span>
    </div>

    <nav class="sidebar-nav">
      <a class="nav-item active" href="/admin/dashboard">
        <lucide-icon name="bar-chart-3" class="w-4 h-4"></lucide-icon>
        Dashboard
      </a>
      <!-- more nav-items -->
    </nav>

    <div class="sidebar-footer">
      <button class="logout-btn">
        <lucide-icon name="log-out" class="w-4 h-4"></lucide-icon>
        Logout
      </button>
    </div>
  </aside>

  <main class="main-content">
    <!-- page content -->
  </main>
</div>
```

```css
.admin-layout { display: flex; min-height: 100vh; background: var(--surface-page); }

.sidebar.dark {
  width: 260px;
  background: linear-gradient(180deg, #102a43 0%, #1e3a8a 100%);
  display: flex; flex-direction: column;
  position: fixed; top: 0; left: 0; bottom: 0; z-index: 100;
}

.sidebar-header {
  padding: 20px;
  border-bottom: 1px solid rgba(255,255,255,0.1);
  display: flex; align-items: flex-start; justify-content: space-between;
}
.sidebar-header .logo img { width: 110px; filter: brightness(0) invert(1); }
.logo-text  { font-size: 0.8125rem; color: rgba(255,255,255,0.7); letter-spacing: 0.02em; }
.text-gold  { color: var(--color-primary); }

.admin-badge {
  padding: 4px 8px;
  background: rgba(34,197,94,0.2); color: var(--color-primary);
  border-radius: 6px; font-size: 0.75rem; font-weight: 600;
}

.sidebar-nav { flex: 1; padding: 16px; display: flex; flex-direction: column; gap: 4px; }

.sidebar.dark .nav-item {
  display: flex; align-items: center; gap: 12px;
  padding: 10px 16px; border-radius: 8px;
  color: rgba(255,255,255,0.7); font-size: 0.875rem; font-weight: 500;
  text-decoration: none; cursor: pointer;
  transition: all 0.2s ease;
}
.sidebar.dark .nav-item:hover  { background: rgba(255,255,255,0.1); color: white; }
.sidebar.dark .nav-item.active { background: rgba(34,197,94,0.2); color: var(--color-primary); }

.sidebar-footer { padding: 16px; border-top: 1px solid rgba(255,255,255,0.1); }
.logout-btn {
  display: flex; align-items: center; gap: 8px; width: 100%;
  padding: 10px;
  background: rgba(255,255,255,0.05);
  border: 1px solid rgba(255,255,255,0.1); border-radius: 8px;
  color: rgba(255,255,255,0.7); font-size: 0.875rem; cursor: pointer;
  transition: all 0.2s ease;
}
.logout-btn:hover {
  background: rgba(234,67,53,0.2);
  border-color: rgba(234,67,53,0.3);
  color: #FF6B6B;
}

.main-content {
  flex: 1;
  min-width: 0;              /* IMPORTANT: lets wide tables stay inside the viewport */
  box-sizing: border-box;
  margin-left: 260px;
  padding: 24px;
}

@media (max-width: 768px) {
  .sidebar.dark { display: none; }
  .main-content { margin-left: 0; }
}
```

> **Gotcha:** `min-width: 0` on `.main-content` is load-bearing. Without it, a wide data table pushes the flex item past the viewport and the right-side padding disappears, making the whole layout look asymmetric.

---

## 4. Page header

Every page starts with an `.admin-header` — title on the left, action buttons on the right.

```html
<div class="admin-header">
  <h1>Donations</h1>
  <div class="filter-actions">
    <button class="btn btn-outline">Download Excel</button>
    <button class="btn btn-primary">Custom Download</button>
  </div>
</div>
```

```css
.admin-header {
  margin-bottom: 24px;
  display: flex; justify-content: space-between; align-items: center;
  gap: 16px; flex-wrap: wrap;
}
.admin-header h1 { font-size: 1.5rem; margin: 0; }
```

---

## 5. Cards

**One canonical card.** Same shell for tables, forms, panels, list widgets — anything on-page.

```html
<div class="card">
  <div class="card-header">
    <h2>Recent Donations</h2>
    <button class="btn btn-sm btn-outline">View all</button>
  </div>
  <!-- card body: table, list, form, whatever -->
</div>
```

```css
.card {
  background: var(--surface-card);
  border-radius: 12px;
  box-shadow: var(--shadow-card);
  overflow: hidden;              /* clips inner corners of tables */
}
.card-header {
  display: flex; justify-content: space-between; align-items: center;
  padding: 16px 24px;
  border-bottom: 1px solid var(--border-default);
}
.card-header h2 { font-size: 1.125rem; margin: 0; }
```

---

## 6. Stat cards (dashboard)

```html
<div class="stats-grid">
  <div class="stat-card">
    <div class="stat-header"><span class="stat-label">Total Donations</span></div>
    <div class="stat-value">₹4,52,300</div>
    <div class="stat-breakdown"><span>+12% MoM</span></div>
  </div>

  <!-- Highlighted "hero" stat — dark navy + green accent -->
  <div class="stat-card gold">
    <div class="stat-header"><span class="stat-label">Trees Funded</span></div>
    <div class="stat-value">1,204</div>
    <div class="stat-breakdown"><span>Goal: 5,000</span></div>
  </div>
</div>
```

```css
.stats-grid {
  display: grid; grid-template-columns: repeat(4, 1fr);
  gap: 16px; margin-bottom: 24px;
}
.stat-card {
  background: var(--surface-card);
  padding: 24px;
  border-radius: 12px;
  box-shadow: var(--shadow-card);
}
.stat-card.gold {                              /* highlight variant */
  background: linear-gradient(135deg, #102a43 0%, #1e3a8a 100%);
  color: white;
}
.stat-card.gold .stat-value    { color: var(--color-primary); }
.stat-card.gold .stat-label,
.stat-card.gold .stat-breakdown{ color: rgba(255,255,255,0.7); }

.stat-header    { display: flex; align-items: center; gap: 8px; margin-bottom: 12px; }
.stat-label     { font-size: 0.875rem; color: var(--text-muted); }
.stat-value     { font-size: 1.875rem; font-weight: 700; margin-bottom: 8px; }
.stat-breakdown { display: flex; gap: 12px; font-size: 0.875rem; color: var(--text-muted); }

@media (max-width: 1024px) { .stats-grid { grid-template-columns: repeat(2, 1fr); } }
@media (max-width: 768px)  { .stats-grid { grid-template-columns: 1fr; } }
```

Dashboard split-view: `.dashboard-grid { grid-template-columns: 1.5fr 1fr; gap: 24px; }` — collapses to single column ≤ 1024px.

---

## 7. Data tables

Cards wrap tables. `.table-wrapper` provides horizontal scroll for wide tables without breaking the card corners.

```html
<div class="card">
  <div class="card-header"><h2>Donations</h2></div>
  <div class="table-wrapper">
    <table class="data-table">
      <thead>
        <tr><th>Donor</th><th>Amount</th><th>Status</th><th>Actions</th></tr>
      </thead>
      <tbody>
        <tr>
          <td><a class="user-link" href="…">Priya Ramesh</a></td>
          <td class="amount">₹2,500</td>
          <td><span class="status-badge completed">Completed</span></td>
          <td class="actions-cell">
            <button class="action-btn action-btn-danger">
              <lucide-icon name="rotate-ccw"></lucide-icon> Reverse
            </button>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
  <!-- pagination -->
</div>
```

```css
.table-wrapper { overflow-x: auto; }

.data-table { width: 100%; border-collapse: collapse; }
.data-table th, .data-table td { padding: 12px 16px; text-align: left; font-size: 0.875rem; }
.data-table th {
  background: var(--surface-header);
  font-weight: 600;
  color: var(--text-muted);
  border-bottom: 1px solid var(--border-default);
}
.data-table td       { border-bottom: 1px solid var(--border-default); }
.data-table tr:hover { background: var(--surface-hover); }

.amount    { font-weight: 600; color: var(--color-primary); }
.user-link { color: var(--color-primary); font-weight: 600; text-decoration: none; }
.user-link:hover { text-decoration: underline; color: var(--color-primary-500); }
```

**Actions cell** — inline pill buttons instead of icon-only:

```css
.actions-cell { white-space: nowrap; }

.action-btn {
  display: inline-flex; align-items: center; gap: 5px;
  padding: 5px 10px;
  border-radius: 6px; border: 1px solid transparent;
  background: transparent;
  font-size: 0.8125rem; font-weight: 600; line-height: 1;
  cursor: pointer;
  transition: background 0.15s ease, border-color 0.15s ease, color 0.15s ease;
}
.action-btn-danger {
  color: #DC2626;
  background:   rgba(220,38,38,0.08);
  border-color: rgba(220,38,38,0.2);
}
.action-btn-danger:hover {
  background:   rgba(220,38,38,0.15);
  border-color: rgba(220,38,38,0.4);
  color: #B91C1C;
}
.action-btn-danger:active { background: rgba(220,38,38,0.22); }

/* "already done" state — muted tag instead of another button */
.action-tag {
  display: inline-flex; align-items: center; gap: 5px;
  padding: 4px 10px; border-radius: 6px;
  font-size: 0.8125rem; font-weight: 500; line-height: 1;
}
.action-tag-muted {
  color: var(--text-muted);
  background: var(--surface-muted);
  border: 1px solid var(--border-default);
}
.action-placeholder { color: var(--text-placeholder); font-weight: 600; } /* "—" */
```

**Pagination** — belongs inside the card, under the table:

```html
<div class="pagination">
  <button class="btn-page" disabled>Prev</button>
  <span class="page-info">Page 1 of 12 · 240 rows</span>
  <button class="btn-page">Next</button>
</div>
```

```css
.pagination {
  display: flex; align-items: center; justify-content: space-between;
  padding: 12px 24px;
  border-top: 1px solid var(--border-default);
}
.btn-page {
  padding: 4px 12px; background: white;
  border: 1px solid var(--border-default); border-radius: 6px;
  font-size: 0.875rem; cursor: pointer;
}
.btn-page:hover:not(:disabled) { background: #F0F0F0; }
.btn-page:disabled             { opacity: 0.5; cursor: not-allowed; }
.page-info                     { font-size: 0.875rem; color: var(--text-hint); }
```

---

## 8. Buttons

```css
.btn {
  display: inline-flex; align-items: center; gap: 6px;
  padding: 8px 16px; border-radius: 8px;
  font-size: 0.875rem; font-weight: 600;
  border: none; cursor: pointer; text-decoration: none;
  transition: all 0.2s ease;
}
.btn:disabled { opacity: 0.5; cursor: not-allowed; }

.btn-primary   { background: var(--color-primary); color: white; }
.btn-primary:hover { background: var(--color-primary-500); }

.btn-secondary { background: #E5E7EB; color: var(--text-secondary); }
.btn-secondary:hover { background: #D1D5DB; }

.btn-outline   { background: transparent; border: 1px solid var(--border-default); color: var(--text-muted); }
.btn-outline:hover { background: var(--surface-muted); }

.btn-danger    { background: var(--danger); color: white; }
.btn-danger:hover { background: #C0392B; }

.btn-sm        { padding: 4px 12px; font-size: 0.875rem; }

.btn-icon      { background: none; border: none; padding: 4px; color: var(--text-muted); cursor: pointer; }

.btn-link      { background: none; border: none; padding: 0; font-size: 0.875rem; font-weight: 600; color: var(--color-primary); cursor: pointer; }
.btn-link:hover        { text-decoration: underline; }
.btn-link.btn-danger   { color: var(--danger); background: none; }
```

---

## 9. Filters

Filter bar sits above the card containing the table. Each filter is a `filter-group` (label above, control below); filters are left-aligned, action buttons pushed right by `.filter-actions { margin-left: auto; }`.

```html
<div class="filters">
  <div class="filter-group">
    <label class="filter-label">Status</label>
    <select class="filter-select">
      <option>All</option><option>Completed</option><option>Pending</option>
    </select>
  </div>
  <div class="filter-group">
    <label class="filter-label">Project</label>
    <select class="filter-select"><!-- … --></select>
  </div>

  <div class="filter-actions">
    <button class="btn btn-outline btn-align-bottom">Reset</button>
    <button class="btn btn-primary btn-align-bottom">Apply</button>
  </div>
</div>
```

```css
.filters {
  display: flex; gap: 12px; flex-wrap: wrap; align-items: flex-end;
  margin-bottom: 16px;
}
.filter-group { display: flex; flex-direction: column; gap: 4px; }
.filter-label {
  font-size: 0.75rem; font-weight: 600; color: var(--text-muted);
  text-transform: uppercase; letter-spacing: 0.03em;
}
.filter-select {
  padding: 10px 12px; font-size: 0.875rem; min-width: 150px;
  background: white; border: 1px solid var(--border-default); border-radius: 8px;
}
.filter-actions      { margin-left: auto; display: flex; gap: 8px; flex-wrap: wrap; }
.btn-align-bottom    { align-self: flex-end; height: 40px; }
```

---

## 10. Forms (used inside modals + settings pages)

```html
<div class="form-section">
  <h3>Donor</h3>
  <div class="form-row">
    <div class="form-group">
      <label>Name</label>
      <input type="text">
    </div>
    <div class="form-group">
      <label>Email</label>
      <input type="email">
    </div>
  </div>

  <div class="form-group form-checkbox">
    <label><input type="checkbox"> Send receipt email</label>
  </div>
</div>
```

```css
.form-section {
  margin-bottom: 20px; padding-bottom: 16px;
  border-bottom: 1px solid var(--border-subtle);
}
.form-section:last-child { border-bottom: none; padding-bottom: 0; margin-bottom: 0; }
.form-section h3 {
  margin: 0 0 12px; font-size: 0.875rem;
  color: var(--text-muted);
  text-transform: uppercase; letter-spacing: 0.04em;
}

.form-row   { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 12px; }
.form-group { display: flex; flex-direction: column; gap: 4px; }
.form-group label {
  font-size: 0.75rem; font-weight: 600; color: var(--text-muted);
  text-transform: uppercase; letter-spacing: 0.03em;
}
.form-group input,
.form-group select,
.form-group textarea {
  padding: 10px 12px; font-size: 0.875rem;
  background: white; border: 1px solid var(--border-default); border-radius: 8px;
  font-family: inherit;
}
.form-group textarea { resize: vertical; }

.form-checkbox label {
  display: flex; align-items: center; gap: 8px;
  text-transform: none; letter-spacing: 0; font-weight: 500;
  color: var(--text-secondary);
}
```

---

## 11. Badges & status pills

Two flavors: **squared** (`.badge`, corner-radius 6px) for taxonomy tags, **pill** (`.status-badge`, corner-radius 9999px) for status.

```css
.badge, .status-badge {
  display: inline-block;
  padding: 4px 8px;
  font-size: 0.75rem; font-weight: 500;
  text-transform: capitalize;
}
.badge        { border-radius: 6px; }
.status-badge { border-radius: 9999px; }

/* Recipe: rgba(<hex>, 0.10) + color: <hex> */
.status-badge.completed { background: rgba(52,168,83, 0.1); color: #22c55e; }
.status-badge.pending   { background: rgba(251,188,4,0.1); color: #F59E0B; }
.status-badge.failed    { background: rgba(234,67,53, 0.1); color: #EA4335; }
.status-badge.reversed  { background: rgba(120,120,120,0.12); color: #6B7280; text-decoration: line-through; }

.badge.student      { background: rgba(74,144,226,0.1);  color: #4A90E2; }
.badge.individual   { background: rgba(156,39,176,0.1);  color: #9C27B0; }
.badge.organization { background: rgba(255,152,0,0.1);   color: #FF9800; }
```

---

## 12. Notices (inline alerts)

Full-width strip inside a modal or form section. Same recipe as badges — rgba tint of the semantic color.

```css
.notice          { padding: 10px 12px; border-radius: 8px; font-size: 0.875rem; margin-bottom: 12px; }
.notice-success  { background: rgba(52,168,83, 0.1); color: #22c55e; }
.notice-info     { background: rgba(59,130,246,0.1); color: #2563EB; }
.notice-error    { background: rgba(234,67,53, 0.1); color: #EA4335; }

/* Warning uses solid tint (higher contrast for destructive-action warnings) */
.reverse-warning {
  padding: 10px 12px; border-radius: 8px;
  background: #FEF3C7; color: #92400E;
  font-size: 0.85rem;
}
```

---

## 13. Modals

Backdrop + centered panel. Three width variants (`sm` 480, default 720, `lg` 920). Panel is a flex column: fixed header + scrollable body + fixed footer.

```html
<div class="modal-backdrop">
  <div class="modal-panel">
    <div class="modal-header">
      <h2>Reverse donation</h2>
      <button class="btn-icon"><lucide-icon name="x"></lucide-icon></button>
    </div>
    <div class="modal-body"><!-- form / content --></div>
    <div class="modal-footer">
      <button class="btn btn-secondary">Cancel</button>
      <button class="btn btn-danger">Reverse</button>
    </div>
  </div>
</div>
```

```css
.modal-backdrop {
  position: fixed; inset: 0; z-index: 1000;
  background: rgba(0,0,0,0.5);
  display: flex; align-items: center; justify-content: center;
  padding: 16px; overflow-y: auto;
}
.modal-panel {
  background: white; border-radius: 12px;
  width: 100%; max-width: 720px; max-height: 90vh;
  display: flex; flex-direction: column;
  box-shadow: var(--shadow-modal);
}
.modal-panel-sm { max-width: 480px; }
.modal-panel-lg { max-width: 920px; }

.modal-header {
  display: flex; justify-content: space-between; align-items: center;
  padding: 16px 24px;
  border-bottom: 1px solid var(--border-default);
}
.modal-header h2 { margin: 0; font-size: 1.125rem; }
.modal-body      { padding: 20px 24px; overflow-y: auto; flex: 1; }
.modal-footer    { display: flex; justify-content: flex-end; gap: 8px; padding: 16px 24px; border-top: 1px solid var(--border-default); }
```

### 13.1 Custom-column picker (reusable modal pattern)

The donations page uses this for a 22-column Excel picker with a live 3-row preview. General-purpose pattern for any bulk-export UI.

```css
.modal-hint            { margin: 0 0 14px; font-size: 0.875rem; color: #4B5563; line-height: 1.5; }

.column-picker-toolbar {
  display: flex; justify-content: space-between; align-items: center;
  padding: 8px 12px;
  background: var(--surface-header);
  border: 1px solid var(--border-default); border-radius: 8px;
  margin-bottom: 12px;
}
.column-picker-count            { font-size: 0.8125rem; font-weight: 600; color: var(--text-secondary); }
.column-picker-toolbar-actions  { display: flex; align-items: center; gap: 6px; font-size: 0.8125rem; }
.dot-sep                        { color: var(--text-placeholder); }

.column-picker-grid {
  display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
  gap: 8px 16px; padding: 14px;
  background: white;
  border: 1px solid var(--border-default); border-radius: 8px;
  margin-bottom: 20px;
}
.column-checkbox {
  display: flex; align-items: center; gap: 8px;
  padding: 6px 8px; border-radius: 6px;
  font-size: 0.875rem; color: var(--text-secondary);
  cursor: pointer; transition: background 0.15s ease;
}
.column-checkbox:hover                     { background: var(--surface-muted); }
.column-checkbox input[type="checkbox"]    { width: 16px; height: 16px; accent-color: var(--color-primary); margin: 0; flex-shrink: 0; cursor: pointer; }

.preview-heading { margin: 0 0 8px; font-size: 0.75rem; font-weight: 700; color: var(--text-muted); text-transform: uppercase; letter-spacing: 0.05em; }
.preview-wrapper { border: 1px solid var(--border-default); border-radius: 8px; overflow: auto; max-height: 260px; }
.preview-table   { width: 100%; border-collapse: collapse; font-size: 0.8125rem; }
.preview-table th, .preview-table td { padding: 8px 12px; text-align: left; white-space: nowrap; border-bottom: 1px solid var(--border-subtle); }
.preview-table th { background: var(--surface-header); color: var(--text-muted); text-transform: uppercase; font-size: 0.6875rem; letter-spacing: 0.03em; font-weight: 600; position: sticky; top: 0; z-index: 1; }
.preview-table tbody tr:last-child td { border-bottom: none; }
.preview-table tbody tr:hover         { background: var(--surface-hover); }
```

---

## 14. Empty states

Every list/table has one. Icon + heading + optional line — muted, centered, generous padding.

```html
<div class="empty-state">
  <lucide-icon name="inbox" class="empty-icon" style="width:48px;height:48px;"></lucide-icon>
  <h3>No donations yet</h3>
  <p>They'll appear here once your first campaign goes live.</p>
</div>
```

```css
.empty-state              { text-align: center; padding: 48px; color: var(--text-muted); }
.empty-state .empty-icon  { display: block; margin: 0 auto 12px; color: var(--text-placeholder); }
.empty-state h3           { margin: 0 0 4px; color: var(--text-secondary); font-size: 0.875rem; }
.empty-state p            { margin: 0; }
```

Inside a card, use `padding: 32px` instead of 48 so it fits.

---

## 15. Leaderboard / ranked list

Small pattern that recurs — top-N users, top-N donors, top-N referrers.

```html
<div class="leaderboard-mini">
  <div class="leader-item">
    <span class="rank rank-1">1</span>
    <span class="name">Priya Ramesh</span>
    <span class="score">₹42,500</span>
  </div>
  <!-- rank-2 (silver), rank-3 (bronze), then plain grey rank pills -->
</div>
```

```css
.leaderboard-mini { padding: 16px; }
.leader-item      { display: flex; align-items: center; gap: 12px; padding: 8px 0; }
.leader-item .rank {
  width: 28px; height: 28px;
  display: flex; align-items: center; justify-content: center;
  border-radius: 50%;
  font-size: 0.875rem; font-weight: 600;
  background: #E5E7EB;
}
.leader-item .rank.rank-1 { background: var(--color-primary); color: white; }
.leader-item .rank.rank-2 { background: #C0C0C0; }
.leader-item .rank.rank-3 { background: #CD7F32; color: white; }
.leader-item .name        { flex: 1; font-size: 0.875rem; }
.leader-item .score       { font-weight: 600; font-size: 0.875rem; color: var(--color-primary); }
```

---

## 16. Icons

**Lucide** everywhere (`lucide-angular` on Angular, `lucide-react` / `lucide-vue-next` elsewhere). Sizing convention: `w-4 h-4` inside nav-items and buttons; `48px` inside empty-state icons.

Inventory used in this panel — register these once at app bootstrap:

```
bar-chart-3, folder, calendar, users, share-2, wallet, trophy, bell,
user-plus, file-text, settings, log-out,
rotate-ccw, sliders-horizontal, x, inbox, circle-x
```

---

## 17. Date pickers (flatpickr theme)

If your project uses flatpickr, restyle it to match the palette. Copy this block verbatim:

```css
.flatpickr-calendar {
  font-family: 'DM Sans', system-ui, sans-serif;
  border: 1px solid var(--border-default);
  border-radius: 12px;
  box-shadow: var(--shadow-elevated);
  overflow: hidden;
}
.flatpickr-months .flatpickr-month { background: var(--color-accent); color: #fff; height: 44px; }
.flatpickr-current-month .flatpickr-monthDropdown-months,
.flatpickr-current-month input.cur-year { color: #fff; font-weight: 600; }
.flatpickr-current-month .flatpickr-monthDropdown-months:hover { background: rgba(255,255,255,0.1); }
.flatpickr-current-month .flatpickr-monthDropdown-months option { color: var(--text-primary); background: #fff; }
.flatpickr-months .flatpickr-prev-month,
.flatpickr-months .flatpickr-next-month { color: #fff; fill: #fff; }
.flatpickr-months .flatpickr-prev-month:hover,
.flatpickr-months .flatpickr-next-month:hover { color: var(--color-primary); fill: var(--color-primary); }
span.flatpickr-weekday { color: var(--text-hint); font-weight: 600; font-size: 11px; }
.flatpickr-day { border-radius: 8px; color: var(--text-primary); }
.flatpickr-day:hover { background: var(--color-primary-50); border-color: var(--color-primary-50); }
.flatpickr-day.selected,
.flatpickr-day.selected:hover { background: var(--color-primary); border-color: var(--color-primary); color: #fff; }
.flatpickr-day.today { border-color: var(--color-primary); }
.flatpickr-day.today:hover { background: var(--color-primary); border-color: var(--color-primary); color: #fff; }
```

---

## 18. Animations

One reusable keyframe. Anything that should feel "arriving" (modals, toasts, freshly rendered list items) uses this.

```css
@keyframes fadeIn {
  from { opacity: 0; transform: translateY(12px); }
  to   { opacity: 1; transform: translateY(0); }
}

.fade-in { animation: fadeIn 0.3s ease-out; }
```

---

## 19. Responsive breakpoints

Two breakpoints, used consistently:

| Breakpoint  | What changes                                         |
| ----------- | ---------------------------------------------------- |
| `≤ 1024px`  | 4-col stats grid → 2 cols · dashboard grid → 1 col   |
| `≤ 768px`   | Stats grid → 1 col · sidebar hidden · main padding stays |

No hamburger yet — if your new project needs mobile nav, that's the first component to add. Suggested approach: a top bar with a menu button that toggles `.sidebar.mobile-open { transform: translateX(0); }` on an off-canvas sidebar (default `transform: translateX(-100%)`).

---

## 20. Base resets

Global base styles that make the rest of the system work:

```css
html { scroll-behavior: smooth; -webkit-font-smoothing: antialiased; -moz-osx-font-smoothing: grayscale; }
body { font-family: 'DM Sans', system-ui, -apple-system, sans-serif; font-size: 1rem; line-height: 1.6; color: var(--text-primary); background: #fff; overflow-x: hidden; }
h1,h2,h3,h4,h5,h6 { font-weight: 700; line-height: 1.2; letter-spacing: -0.02em; color: var(--text-heading); }
p { margin-bottom: 0; }
a { color: var(--color-primary); text-decoration: none; transition: color 150ms ease; }
a:hover { color: var(--color-primary-500); }
input:focus, select:focus, textarea:focus { outline: none; }
```

> Focus outlines are removed intentionally in the source system — **restore them for accessibility** in the new project (`input:focus, select:focus, textarea:focus { outline: 2px solid var(--color-primary); outline-offset: 1px; }`). This is a known gap in the current panel.

---

## 21. Recipes cheat sheet

Common combinations you'll reach for repeatedly:

- **Page skeleton**: `.admin-header` → `.filters` → `.card > .card-header + .table-wrapper > .data-table + .pagination`
- **Modal skeleton**: `.modal-backdrop > .modal-panel > .modal-header + .modal-body + .modal-footer`
- **Form skeleton**: `.form-section > h3 + .form-row > .form-group[×N]`
- **Muted label everywhere** (filter, form, section heading): `font-size 0.75rem · weight 600 · UPPERCASE · letter-spacing 0.03em · color var(--text-muted)`
- **Semantic tint recipe**: `background: rgba(<hex>, 0.1); color: <hex>` — badges, notices, action buttons
- **Card = white bg + `--shadow-card` + `border-radius: 12px` + `overflow: hidden`** (last one lets tables clip cleanly at the corners)

---

## 22. Things that were NOT solved (fix in the new project)

Honest catalogue of gaps so you don't inherit them:

1. **No mobile sidebar** — under 768px the whole nav vanishes with no way to reach it.
2. **Focus outlines stripped** on all form controls — accessibility regression.
3. **No dark mode.** Tokens are set up as CSS vars, so adding `[data-theme="dark"] { --surface-page: #0f172a; ... }` should be straightforward.
4. **No toast/snackbar component** — the panel uses inline `.notice` strips and full-screen modals only.
5. **No skeleton loaders** — tables show empty state or nothing while loading.
6. **Icon-only buttons** (like `.btn-icon`) have no `aria-label` in the source templates — add them in new work.
7. **`overflow-x: hidden` on `<body>`** hides horizontal-scroll bugs instead of fixing them — audit any page that legitimately needs horizontal scroll.

---

## 23. Bootstrap for a new Angular project (optional)

If the target is also Angular + Tailwind v4:

1. `npm i -D tailwindcss @tailwindcss/vite` (or PostCSS integration)
2. `npm i lucide-angular flatpickr`
3. Drop this file's §2 into `src/styles.css` inside `@theme { ... }`
4. Drop §3 into `admin-layout.component.css`
5. Copy the per-component CSS blocks (§4–§18) into each page's `.component.css` as you build the page. Prefer per-page CSS over a global admin.css — keeps concerns local and makes deleting a page delete all its styles.
6. In `app.config.ts`, register the icon list from §16:

```ts
import { LucideAngularModule, BarChart3, Folder, /* … */ } from 'lucide-angular';

LucideAngularModule.pick({ BarChart3, Folder, /* … */ })
```

For React/Vue: the CSS is 100% portable; drop it in a `admin.css`, import once, and use the class names directly.
