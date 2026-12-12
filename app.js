
import { ensureSupabase, supabase } from "./supabase.js";
import { signIn, verifyCurrentUser, signOut } from "./auth.js";

const $ = (id) => document.getElementById(id);

const loginPage = $("loginPage");
const dashboardPage = $("dashboardPage");
const loginForm = $("loginForm");
const loginButton = $("loginButton");
const loginMessage = $("loginMessage");

const sectionInfo = {
  overview: {
    title: "Overview",
    description: "Central dashboard overview.",
    table: null
  },
  branches: {
    title: "Branch Management",
    description: "View all registered E-TechMart branches.",
    table: "branches"
  },
  products: {
    title: "Product Management",
    description: "Products synchronized from all branches.",
    table: "central_products"
  },
  inventory: {
    title: "Inventory Management",
    description: "Monitor central inventory records.",
    table: "central_inventory"
  },
  customers: {
    title: "Customer Management",
    description: "View registered customers.",
    table: "central_customers"
  },
  orders: {
    title: "Order Management",
    description: "View customer orders from all branches.",
    table: "central_orders"
  },
  payments: {
    title: "Payment Management",
    description: "Review payment records and statuses.",
    table: "central_payments"
  },
  sales: {
    title: "Sales & Reports",
    description: "Business Intelligence Dashboard.",
    table: null
  },
  users: {
    title: "User Management",
    description: "View SuperAdmin and branch administrator accounts.",
    table: "central_users"
  },
  sync: {
    title: "Synchronization Monitor",
    description: "Monitor incoming synchronization events and logs.",
    table: "sync_events"
  }
};

/* ==========================================
   BI DATE CONFIGURATION
========================================== */

const BI_MIN_DATE = "2022-01-01";
const BI_MAX_DATE = "2026-12-31";

let biRequestSequence = 0;

/* ==========================================
   GENERAL HELPERS
========================================== */

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[char]));
}

function formatValue(value) {
  if (value === null || value === undefined) return "—";

  if (typeof value === "object") {
    return escapeHtml(JSON.stringify(value));
  }

  return escapeHtml(value);
}

/* ==========================================
   LOGIN AND AUTHENTICATION
========================================== */

function showLogin(message = "") {
  loginPage.classList.remove("hidden");
  dashboardPage.classList.add("hidden");
  loginMessage.textContent = message;
}

function showDashboard(user) {
  loginPage.classList.add("hidden");
  dashboardPage.classList.remove("hidden");

  $("sidebarUser").textContent = user.email || "Administrator";

  $("todayLabel").textContent =
    new Intl.DateTimeFormat("en-PH", {
      dateStyle: "medium"
    }).format(new Date());

  loadOverview();
}

loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  loginMessage.textContent = "";
  loginButton.disabled = true;
  loginButton.textContent = "Signing in...";

  try {
    ensureSupabase();

    const user = await signIn(
      $("email").value.trim(),
      $("password").value
    );

    showDashboard(user);

  } catch (error) {
    loginMessage.textContent =
      error.message || "Unable to sign in.";

  } finally {
    loginButton.disabled = false;
    loginButton.textContent = "Sign in";
  }
});

/* ==========================================
   LOGOUT
========================================== */

async function handleLogout() {
  try {
    await signOut();

    showLogin("You have successfully signed out.");
    loginForm.reset();

  } catch (error) {
    alert(error.message || "Could not sign out.");
  }
}

$("logoutButton").addEventListener("click", handleLogout);

const topbar = document.querySelector(".topbar");

if (topbar && !$("topbarLogout")) {
  const logout = document.createElement("button");

  logout.id = "topbarLogout";
  logout.type = "button";
  logout.textContent = "↪ Sign out";

  logout.style.cssText =
    "border:0;background:#292d70;color:white;padding:9px 14px;border-radius:8px;cursor:pointer;font-size:12px;margin-left:12px;";

  logout.addEventListener("click", handleLogout);

  topbar.appendChild(logout);
}

/* ==========================================
   DATABASE TABLE RENDERER
========================================== */

function renderTable(container, records, emptyMessage) {
  if (!records || records.length === 0) {
    container.innerHTML =
      `<div class="empty-cell">${escapeHtml(emptyMessage)}</div>`;
    return;
  }

  const columns = Object.keys(records[0]);

  const table = document.createElement("table");
  const thead = document.createElement("thead");
  const headerRow = document.createElement("tr");

  columns.forEach((column) => {
    const th = document.createElement("th");
    th.textContent = column.replaceAll("_", " ");
    headerRow.appendChild(th);
  });

  thead.appendChild(headerRow);

  const tbody = document.createElement("tbody");

  records.forEach((record) => {
    const row = document.createElement("tr");

    columns.forEach((column) => {
      const td = document.createElement("td");

      td.innerHTML = formatValue(record[column]);

      if (column === "status" || column.endsWith("_status")) {
        const status = String(record[column] ?? "").toLowerCase();

        if (
          status === "active" ||
          status === "paid" ||
          status === "delivered"
        ) {
          td.innerHTML =
            `<span class="status-pill">${escapeHtml(record[column])}</span>`;

        } else if (status) {
          td.innerHTML =
            `<span class="status-pill inactive">${escapeHtml(record[column])}</span>`;
        }
      }

      row.appendChild(td);
    });

    tbody.appendChild(row);
  });

  table.append(thead, tbody);
  container.replaceChildren(table);
}

/* ==========================================
   OVERVIEW DASHBOARD
========================================== */

async function countRows(table) {
  const { count, error } = await supabase
    .from(table)
    .select("*", { count: "exact", head: true });

  if (error) throw error;

  return count ?? 0;
}

async function loadOverview() {
  try {
    const [branches, products, customers, orders] =
      await Promise.all([
        countRows("branches"),
        countRows("central_products"),
        countRows("central_customers"),
        countRows("central_orders")
      ]);

    $("branchCount").textContent = branches;
    $("productCount").textContent = products;
    $("customerCount").textContent = customers;
    $("orderCount").textContent = orders;

    const { data, error } = await supabase
      .from("branches")
      .select("branch_code, branch_name, status")
      .order("branch_code");

    if (error) throw error;

    const tbody = $("branchTable");
    tbody.innerHTML = "";

    if (!data || data.length === 0) {
      tbody.innerHTML =
        '<tr><td colspan="3" class="empty-cell">No branches found.</td></tr>';
      return;
    }

    data.forEach((branch) => {
      const row = document.createElement("tr");

      const code = document.createElement("td");
      const name = document.createElement("td");
      const statusCell = document.createElement("td");
      const status = document.createElement("span");

      code.textContent = branch.branch_code;
      name.textContent = branch.branch_name;

      status.className =
        "status-pill" +
        (branch.status === "active" ? "" : " inactive");

      status.textContent = branch.status || "Unknown";

      statusCell.appendChild(status);
      row.append(code, name, statusCell);
      tbody.appendChild(row);
    });

  } catch (error) {
    console.error("Dashboard error:", error);

    $("branchTable").innerHTML =
      `<tr><td colspan="3" class="empty-cell">${escapeHtml(error.message)}</td></tr>`;
  }
}

/* ==========================================
   MODULE CONTENT
========================================== */

const placeholderSection = $("placeholderSection");

const moduleContent = document.createElement("div");
moduleContent.id = "moduleContent";

const oldPanel =
  placeholderSection.querySelector(".empty-panel");

if (oldPanel) oldPanel.remove();

placeholderSection.appendChild(moduleContent);

/* ==========================================
   LOAD DATABASE MODULES
========================================== */

async function loadSection(section) {
  const info = sectionInfo[section];

  if (!info) return;

  if (section === "sales") {
    await loadSalesBI();
    return;
  }

  $("overviewSection").classList.add("hidden");
  placeholderSection.classList.remove("hidden");

  $("pageTitle").textContent = info.title;
  $("placeholderTitle").textContent = info.title;
  $("placeholderDescription").textContent = info.description;

  moduleContent.innerHTML =
    '<div class="panel"><p class="muted">Loading records...</p></div>';

  try {
    const { data, error } = await supabase
      .from(info.table)
      .select("*")
      .limit(100);

    if (error) throw error;

    const panel = document.createElement("div");
    panel.className = "panel";

    const heading = document.createElement("div");
    heading.className = "panel-heading";

    const headingContent = document.createElement("div");

    headingContent.innerHTML = `
      <h2>${escapeHtml(info.title)}</h2>
      <p class="muted">
        ${data.length} records displayed (maximum 100)
      </p>
    `;

    heading.appendChild(headingContent);

    const tableWrap = document.createElement("div");
    tableWrap.className = "table-wrap";

    renderTable(
      tableWrap,
      data,
      "No records found in this table."
    );

    panel.append(heading, tableWrap);
    moduleContent.replaceChildren(panel);

  } catch (error) {
    console.error(`${section} loading error:`, error);

    moduleContent.innerHTML = `
      <div class="panel">
        <h2>Unable to load records</h2>
        <p class="muted">${escapeHtml(error.message)}</p>
      </div>
    `;
  }
}

/* ==========================================
   BUSINESS INTELLIGENCE
   SALES AND REPORTS
========================================== */

async function loadSalesBI() {
  $("overviewSection").classList.add("hidden");
  placeholderSection.classList.remove("hidden");

  $("pageTitle").textContent = "Sales & Reports";
  $("placeholderTitle").textContent = "Sales & Reports";

  $("placeholderDescription").textContent =
    "Business Intelligence Dashboard";

  moduleContent.innerHTML = `
    <div class="bi-container">

      <h2>Sales & Reports</h2>

      <p>Business Intelligence Dashboard</p>

      <div class="bi-notice">
      
       Reports include actual sales synchronized from connected E-TechMart branches only. Branch sales contributions are updated as qualifying transactions are successfully synchronized. Only completed and paid transactions are included in the Business Intelligence reports.

      <div class="bi-filter-panel">

        <h3>Filter Connected Branch Sales</h3>

        <div class="bi-filter-grid">

          <div class="bi-filter-field">
            <label for="biFilterType">Filter Type</label>

            <select id="biFilterType">
              <option value="all">All Connected Branch Sales</option>
              <option value="year">Specific Year</option>
              <option value="month">Specific Month</option>
              <option value="day">Specific Day</option>
              <option value="custom">Custom Date Range</option>
            </select>
          </div>

          <div class="bi-filter-field bi-filter-option"
               id="biYearField">

            <label for="biYear">Year</label>

            <select id="biYear">
              <option value="2022">2022</option>
              <option value="2023">2023</option>
              <option value="2024">2024</option>
              <option value="2025">2025</option>
              <option value="2026" selected>2026</option>
            </select>

          </div>

          <div class="bi-filter-field bi-filter-option"
               id="biMonthField">

            <label for="biMonth">Month</label>

            <select id="biMonth">
              <option value="1">January</option>
              <option value="2">February</option>
              <option value="3">March</option>
              <option value="4">April</option>
              <option value="5">May</option>
              <option value="6">June</option>
              <option value="7">July</option>
              <option value="8">August</option>
              <option value="9">September</option>
              <option value="10">October</option>
              <option value="11">November</option>
              <option value="12" selected>December</option>
            </select>

          </div>

          <div class="bi-filter-field bi-filter-option"
               id="biDayField">

            <label for="biDay">Select Date</label>

            <input
              type="date"
              id="biDay"
              min="${BI_MIN_DATE}"
              max="${BI_MAX_DATE}"
              value="2026-12-11"
            >

          </div>

          <div class="bi-filter-field bi-filter-option"
               id="biStartField">

            <label for="biStartDate">Start Date</label>

            <input
              type="date"
              id="biStartDate"
              min="${BI_MIN_DATE}"
              max="${BI_MAX_DATE}"
              value="${BI_MIN_DATE}"
            >

          </div>

          <div class="bi-filter-field bi-filter-option"
               id="biEndField">

            <label for="biEndDate">End Date</label>

            <input
              type="date"
              id="biEndDate"
              min="${BI_MIN_DATE}"
              max="${BI_MAX_DATE}"
              value="${BI_MAX_DATE}"
            >

          </div>

        </div>

        <div class="bi-filter-actions">

          <button type="button" id="biApplyFilter">
            Apply Filter
          </button>

          <button type="button" id="biResetFilter">
            Reset
          </button>

        </div>

        <p id="biFilterDescription" class="bi-filter-description">
          Showing all connected branch sales.
        </p>

      </div>

      <div id="biLoading" class="bi-loading">
        Loading BI reports...
      </div>

      <div id="biError"></div>

      <div id="biDashboard"></div>

    </div>

    <style>

      .bi-notice {
        background:#eef4ff;
        border:1px solid #c7d7fe;
        color:#344054;
        padding:14px 16px;
        border-radius:9px;
        margin:18px 0;
        font-size:13px;
        line-height:1.6;
      }

      .bi-filter-panel {
        background:#fff;
        border:1px solid #e5e7eb;
        border-radius:12px;
        padding:20px;
        margin:22px 0;
      }

      .bi-filter-panel h3 {
        margin:0 0 18px;
        color:#182230;
      }

      .bi-filter-grid {
        display:grid;
        grid-template-columns:repeat(auto-fit,minmax(180px,1fr));
        gap:14px;
      }

      .bi-filter-field {
        display:flex;
        flex-direction:column;
        gap:7px;
      }

      .bi-filter-field label {
        font-size:13px;
        font-weight:600;
        color:#475467;
      }

      .bi-filter-field select,
      .bi-filter-field input {
        width:100%;
        min-height:42px;
        padding:9px 11px;
        border:1px solid #d0d5dd;
        border-radius:8px;
        background:#fff;
        color:#182230;
        font:inherit;
      }

      .bi-filter-option {
        display:none;
      }

      .bi-filter-option.visible {
        display:flex;
      }

      .bi-filter-actions {
        display:flex;
        flex-wrap:wrap;
        gap:10px;
        margin-top:18px;
      }

      .bi-filter-actions button {
        border:0;
        border-radius:8px;
        padding:11px 18px;
        cursor:pointer;
        font-size:13px;
        font-weight:600;
      }

      #biApplyFilter {
        background:#292d70;
        color:#fff;
      }

      #biResetFilter {
        background:#eef0f5;
        color:#344054;
      }

      .bi-filter-actions button:disabled {
        opacity:.6;
        cursor:not-allowed;
      }

      .bi-filter-description {
        margin:14px 0 0;
        color:#667085;
        font-size:13px;
      }

      .bi-loading {
        padding:18px 0;
        color:#667085;
      }

      .bi-kpis {
        display:grid;
        grid-template-columns:repeat(auto-fit,minmax(190px,1fr));
        gap:14px;
        margin:18px 0 28px;
      }

      .bi-card {
        background:#fff;
        border:1px solid #e5e7eb;
        border-radius:12px;
        padding:18px;
        min-width:0;
      }

      .bi-card h4 {
        margin:0 0 10px;
        color:#667085;
        font-size:13px;
        font-weight:600;
      }

      .bi-card h2 {
        margin:0;
        color:#182230;
        font-size:clamp(18px,2vw,24px);
        overflow-wrap:anywhere;
      }

      .bi-section-title {
        margin:28px 0 12px;
      }

      .bi-chart-row {
        display:grid;
        grid-template-columns:90px 1fr auto;
        gap:10px;
        align-items:center;
        margin:10px 0;
        font-size:13px;
      }

      .bi-bar-track {
        height:12px;
        background:#edf0f5;
        border-radius:20px;
        overflow:hidden;
      }

      .bi-bar {
        height:100%;
        background:#4f46e5;
        border-radius:20px;
      }

      .bi-small-note {
        color:#667085;
        font-size:12px;
        margin-top:8px;
        line-height:1.6;
      }

      @media(max-width:600px) {
        .bi-filter-panel {
          padding:14px;
        }

        .bi-chart-row {
          grid-template-columns:65px 1fr;
        }

        .bi-chart-row strong {
          grid-column:2;
        }
      }

    </style>
  `;

  setupBIFilters();

  await applyBIFilter(
    BI_MIN_DATE,
    BI_MAX_DATE,
    "All connected branch sales"
  );
}

/* ==========================================
   BI FILTER CONTROL SETUP
========================================== */

function setupBIFilters() {
  const filterType = $("biFilterType");

  const yearField = $("biYearField");
  const monthField = $("biMonthField");
  const dayField = $("biDayField");
  const startField = $("biStartField");
  const endField = $("biEndField");

  function updateFilterFields() {
    const type = filterType.value;

    [yearField, monthField, dayField, startField, endField]
      .forEach(field => field.classList.remove("visible"));

    if (type === "year") {
      yearField.classList.add("visible");
    }

    if (type === "month") {
      yearField.classList.add("visible");
      monthField.classList.add("visible");
    }

    if (type === "day") {
      dayField.classList.add("visible");
    }

    if (type === "custom") {
      startField.classList.add("visible");
      endField.classList.add("visible");
    }
  }

  filterType.addEventListener("change", updateFilterFields);

  $("biApplyFilter").addEventListener("click", handleBIFilterApply);

  $("biResetFilter").addEventListener("click", async () => {
    filterType.value = "all";

    $("biYear").value = "2026";
    $("biMonth").value = "12";
    $("biDay").value = "2026-12-11";

    $("biStartDate").value = BI_MIN_DATE;
    $("biEndDate").value = BI_MAX_DATE;

    updateFilterFields();

    await applyBIFilter(
      BI_MIN_DATE,
      BI_MAX_DATE,
      "All connected branch sales"
    );
  });

  updateFilterFields();
}

/* ==========================================
   BI FILTER DATE VALIDATION
========================================== */

function handleBIFilterApply() {
  const type = $("biFilterType").value;

  let startDate;
  let endDate;
  let description;

  if (type === "all") {
    startDate = BI_MIN_DATE;
    endDate = BI_MAX_DATE;
    description = "All connected branch sales";

  } else if (type === "year") {
    const year = $("biYear").value;

    startDate = `${year}-01-01`;
    endDate = `${year}-12-31`;

    description = `Year ${year}`;

  } else if (type === "month") {
    const year = Number($("biYear").value);
    const month = Number($("biMonth").value);

    startDate =
      `${year}-${String(month).padStart(2, "0")}-01`;

    const lastDay = new Date(year, month, 0).getDate();

    endDate =
      `${year}-${String(month).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;

    const monthName = new Date(year, month - 1, 1)
      .toLocaleString("en-US", { month: "long" });

    description = `${monthName} ${year}`;

  } else if (type === "day") {
    startDate = $("biDay").value;
    endDate = startDate;

    description = `Sales for ${startDate}`;

  } else if (type === "custom") {
    startDate = $("biStartDate").value;
    endDate = $("biEndDate").value;

    description = `${startDate} to ${endDate}`;
  }

  if (!startDate || !endDate) {
    showBIFilterError("Please select all required dates.");
    return;
  }

  if (startDate > endDate) {
    showBIFilterError(
      "The start date cannot be later than the end date."
    );
    return;
  }

  const effectiveStart =
    startDate < BI_MIN_DATE ? BI_MIN_DATE : startDate;

  const effectiveEnd =
    endDate > BI_MAX_DATE ? BI_MAX_DATE : endDate;

  if (effectiveStart > effectiveEnd) {
    showBIFilterError(
      `No sales data is available for this selection. Available filter dates are ${BI_MIN_DATE} to ${BI_MAX_DATE}.`
    );
    return;
  }

  applyBIFilter(
    effectiveStart,
    effectiveEnd,
    description
  );
}

function showBIFilterError(message) {
  const errorBox = $("biError");

  if (!errorBox) return;

  errorBox.innerHTML = `
    <div style="
      margin:12px 0;
      padding:13px;
      border-radius:8px;
      background:#fff1f0;
      color:#b42318;
    ">
      ${escapeHtml(message)}
    </div>
  `;
}

/* ==========================================
   APPLY BI DATE FILTER
========================================== */

async function applyBIFilter(startDate, endDate, description) {
  const requestId = ++biRequestSequence;

  const loading = $("biLoading");
  const errorBox = $("biError");
  const dashboard = $("biDashboard");
  const applyButton = $("biApplyFilter");
  const resetButton = $("biResetFilter");
  const filterDescription = $("biFilterDescription");

  if (!loading || !dashboard) return;

  if (errorBox) errorBox.innerHTML = "";

  loading.style.display = "block";
  loading.textContent = "Loading actual branch sales reports...";

  dashboard.innerHTML = "";

  if (applyButton) applyButton.disabled = true;
  if (resetButton) resetButton.disabled = true;

  if (filterDescription) {
    filterDescription.textContent =
      `Selected period: ${description}`;
  }

  try {
    const { data, error } = await supabase.rpc(
      "get_bi_sales_filtered",
      {
        p_start_date: startDate,
        p_end_date: endDate
      }
    );

    if (error) throw error;

    if (requestId !== biRequestSequence) return;

    const report = Array.isArray(data) ? data[0] : data;

    if (!report) {
      throw new Error("The BI report returned no data.");
    }

    const dashboardData = {
      kpis: report.kpis ? [report.kpis] : [],
      yearly: report.yearly || [],
      monthly: report.monthly || [],
      branches: report.branches || [],
      products: report.products || [],
      growth: report.growth || []
    };

    loading.style.display = "none";

    renderSalesBI(dashboardData);

    if (filterDescription) {
      filterDescription.textContent =
        `Showing: ${description} (${startDate} to ${endDate})`;
    }

  } catch (error) {
    if (requestId !== biRequestSequence) return;

    console.error("Filtered BI report error:", error);

    loading.style.display = "none";

    if (errorBox) {
      errorBox.innerHTML = `
        <div style="
          margin:15px 0;
          padding:16px;
          border-radius:8px;
          background:#fff1f0;
          color:#b42318;
        ">

          <h3>Unable to load filtered reports</h3>

          <p>${escapeHtml(error.message)}</p>

          <p>
            Check that the get_bi_sales_filtered function exists,
            includes the branch_sync filter, and that your
            logged-in account has permission to execute it.
          </p>

        </div>
      `;
    }

  } finally {
    if (requestId === biRequestSequence) {
      if (applyButton) applyButton.disabled = false;
      if (resetButton) resetButton.disabled = false;
    }
  }
}

/* ==========================================
   BI DASHBOARD DISPLAY
========================================== */

function renderSalesBI(data) {
  const dashboard = $("biDashboard");

  if (!dashboard) return;

  const kpi = data.kpis?.[0] || {};

  const money = (value) => {
    if (value === null || value === undefined) return "N/A";

    return Number(value).toLocaleString("en-PH", {
      style: "currency",
      currency: "PHP",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  };

  const number = (value) =>
    Number(value ?? 0).toLocaleString("en-PH");

  const percent = (value) => {
    if (value === null || value === undefined) return "N/A";

    return `${Number(value).toFixed(2)}%`;
  };

  const cell = (value) =>
    `<td>${escapeHtml(value ?? "N/A")}</td>`;

  function makeTable(headers, rows) {
    return `
      <div class="bi-table-wrap"
           style="overflow-x:auto;margin-bottom:24px;">

        <table>

          <thead>
            <tr>
              ${headers.map(header =>
                `<th>${escapeHtml(header)}</th>`
              ).join("")}
            </tr>
          </thead>

          <tbody>
            ${rows.length
              ? rows.join("")
              : `<tr>
                   <td colspan="${headers.length}"
                       class="empty-cell">
                     No connected branch sales available
                     for this period.
                   </td>
                 </tr>`
            }
          </tbody>

        </table>

      </div>
    `;
  }

  /* KPI CARDS */

  const kpiCards = [
    ["Total Revenue", money(kpi.total_revenue)],
    ["Gross Profit", money(kpi.gross_profit)],
    ["Total Transactions", number(kpi.total_transactions)],
    ["Profit Margin", percent(kpi.profit_margin_pct)],
    ["Total Cost", money(kpi.total_cost)],
    ["Items Sold", number(kpi.total_items_sold)],
    ["Average Transaction", money(kpi.average_transaction_value)],
    [
      "Active Branches / Products Sold / Customers",
      `${number(kpi.total_branches)} / ${number(kpi.total_products)} / ${number(kpi.total_customers)}`
    ]
  ];

  /* YEARLY SALES */

  const yearlyRows = (data.yearly || []).map(row => `
    <tr>
      ${cell(row.year)}
      ${cell(number(row.total_transactions))}
      ${cell(number(row.total_items_sold))}
      ${cell(money(row.total_revenue))}
      ${cell(money(row.total_cost))}
      ${cell(money(row.gross_profit))}
      ${cell(percent(row.profit_margin_pct))}
    </tr>
  `);

  /* MONTHLY SALES */

  const monthlyRows = (data.monthly || []).map(row => `
    <tr>
      ${cell(`${row.month_name || ""} ${row.year || ""}`)}
      ${cell(number(row.total_transactions))}
      ${cell(number(row.total_items_sold))}
      ${cell(money(row.total_revenue))}
      ${cell(money(row.total_cost))}
      ${cell(money(row.gross_profit))}
      ${cell(percent(row.profit_margin_pct))}
    </tr>
  `);

  /* BRANCH PERFORMANCE */

  const branchRows = (data.branches || []).map(row => `
    <tr>
      ${cell(row.branch_code)}
      ${cell(row.branch_name)}
      ${cell(row.business_category)}
      ${cell(number(row.total_transactions))}
      ${cell(number(row.total_items_sold))}
      ${cell(money(row.total_revenue))}
      ${cell(money(row.total_cost))}
      ${cell(money(row.gross_profit))}
      ${cell(percent(row.profit_margin_pct))}
      ${cell(money(row.average_transaction_value))}
    </tr>
  `);

  /* PRODUCT PERFORMANCE */

  const productRows = (data.products || []).map(row => `
    <tr>
      ${cell(row.branch_code)}
      ${cell(row.branch_name)}
      ${cell(row.product_name)}
      ${cell(row.category)}
      ${cell(number(row.transactions))}
      ${cell(number(row.total_quantity_sold))}
      ${cell(money(row.average_selling_price))}
      ${cell(money(row.average_unit_cost))}
      ${cell(money(row.total_revenue))}
      ${cell(money(row.total_cost))}
      ${cell(money(row.gross_profit))}
      ${cell(percent(row.profit_margin_pct))}
    </tr>
  `);

  /* YEAR-OVER-YEAR GROWTH */

  const growthRows = (data.growth || []).map(row => `
    <tr>
      ${cell(row.year)}
      ${cell(money(row.total_revenue))}
      ${cell(money(row.previous_year_revenue))}
      ${cell(money(row.revenue_change))}
      ${cell(percent(row.revenue_growth_pct))}
      ${cell(money(row.gross_profit))}
      ${cell(money(row.previous_year_profit))}
      ${cell(money(row.profit_change))}
      ${cell(percent(row.profit_growth_pct))}
    </tr>
  `);

  /* DASHBOARD HTML */

  dashboard.innerHTML = `

    <h3 class="bi-section-title">
      Key Performance Indicators
    </h3>

    <div class="bi-kpis">

      ${kpiCards.map(([label, value]) => `
        <div class="bi-card">
          <h4>${escapeHtml(label)}</h4>
          <h2>${escapeHtml(value)}</h2>
        </div>
      `).join("")}

    </div>

    <h3 class="bi-section-title">
      Yearly Sales Performance
    </h3>

    ${makeTable(
      [
        "Year",
        "Transactions",
        "Items Sold",
        "Revenue",
        "Cost",
        "Gross Profit",
        "Profit Margin"
      ],
      yearlyRows
    )}

    <h3 class="bi-section-title">
      Revenue Comparison
    </h3>

    <div style="padding:8px 0 20px;">

      ${(data.yearly || []).length
        ? (() => {
            const maxRevenue = Math.max(
              ...data.yearly.map(row =>
                Number(row.total_revenue || 0)
              ),
              1
            );

            return data.yearly.map(row => `
              <div class="bi-chart-row">

                <span>${escapeHtml(row.year)}</span>

                <div class="bi-bar-track">
                  <div class="bi-bar"
                       style="width:${Math.max(
                         0,
                         Number(row.total_revenue || 0) /
                         maxRevenue * 100
                       )}%">
                  </div>
                </div>

                <strong>
                  ${escapeHtml(money(row.total_revenue))}
                </strong>

              </div>
            `).join("");

          })()
        : `<p class="muted">No yearly sales data is available.</p>`
      }

    </div>

    <h3 class="bi-section-title">
      Monthly Sales Trend
    </h3>

    ${makeTable(
      [
        "Month",
        "Transactions",
        "Items Sold",
        "Revenue",
        "Cost",
        "Gross Profit",
        "Profit Margin"
      ],
      monthlyRows
    )}

    <h3 class="bi-section-title">
      Branch Performance
    </h3>

    ${makeTable(
      [
        "Branch Code",
        "Branch",
        "Category",
        "Transactions",
        "Items Sold",
        "Revenue",
        "Cost",
        "Gross Profit",
        "Margin",
        "Average Transaction"
      ],
      branchRows
    )}

    <h3 class="bi-section-title">
      Product Performance
    </h3>

    ${makeTable(
      [
        "Branch Code",
        "Branch",
        "Product",
        "Category",
        "Transactions",
        "Quantity Sold",
        "Average Price",
        "Average Cost",
        "Revenue",
        "Cost",
        "Gross Profit",
        "Margin"
      ],
      productRows
    )}

    <h3 class="bi-section-title">
      Year-over-Year Growth
    </h3>

    ${makeTable(
      [
        "Year",
        "Revenue",
        "Previous Revenue",
        "Revenue Change",
        "Revenue Growth",
        "Gross Profit",
        "Previous Profit",
        "Profit Change",
        "Profit Growth"
      ],
      growthRows
    )}

    <p class="bi-small-note">
      Data source: actual synchronized branch transactions
      recorded in the central BI database. Only records marked
      as branch_sync are included. Cost and profit figures are
      displayed as N/A when product cost information is missing.
      Additional branches will appear as they are connected
      and synchronized.
    </p>

  `;
}

/* ==========================================
   MAIN NAVIGATION
========================================== */

document.querySelectorAll(".nav-link").forEach((button) => {

  button.addEventListener("click", async () => {

    document.querySelectorAll(".nav-link").forEach((item) => {
      item.classList.remove("active");
    });

    button.classList.add("active");

    const section = button.dataset.section;

    $("sidebar").classList.remove("open");

    if (section === "overview") {

      placeholderSection.classList.add("hidden");

      $("overviewSection").classList.remove("hidden");

      $("pageTitle").textContent = "Overview";

      await loadOverview();

      return;
    }

    await loadSection(section);

  });

});

/* ==========================================
   MOBILE NAVIGATION
========================================== */

$("menuButton").addEventListener("click", () => {
  $("sidebar").classList.toggle("open");
});

/* ==========================================
   INITIAL AUTHENTICATION CHECK
========================================== */

async function initialize() {

  if (!supabase) {

    showLogin(
      "Set your Supabase URL and publishable/anon key in js/config.js first."
    );

    return;
  }

  try {

    const user = await verifyCurrentUser();

    if (user) {
      showDashboard(user);
    } else {
      showLogin();
    }

  } catch (error) {

    showLogin(error.message);

  }
}

initialize();
