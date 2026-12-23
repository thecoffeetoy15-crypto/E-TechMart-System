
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
   BI CONFIGURATION
========================================== */

const BI_MIN_DATE = "2021-01-01";
const BI_MAX_DATE = "2026-12-31";

let biRequestSequence = 0;
let biRealtimeChannel = null;
let biRealtimeRefreshTimer = null;
let biCurrentSection = "overview";

let biActiveFilters = {
  startDate: BI_MIN_DATE,
  endDate: BI_MAX_DATE,
  branchKey: null,
  dataOrigin: "all",
  granularity: "month",
  description: "All sales data"
};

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
  stopBIRealtime();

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
  stopBIRealtime();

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
   DATABASE MODULES
========================================== */

const MODULE_PAGE_SIZE = 25;

let modulePage = 0;
let moduleCurrentSection = "";
let moduleBranches = [];
let moduleRequestSequence = 0;

const moduleFilters = {
  search: "",
  branch: "",
  status: "",
  category: "",
  stock: ""
};

const moduleSearchFields = {
  branches: ["branch_code", "branch_name"],
  products: ["product_name", "sku", "category"],
  inventory: ["product_name", "sku"],
  customers: ["first_name", "last_name", "email", "phone"],
  orders: ["order_number", "source_order_id"],
  payments: ["reference_number", "source_payment_id"],
  users: ["full_name", "email", "role"],
  sync: ["event_id", "event_type", "error_message"]
};

const moduleColumns = {
  branches: [
    "branch_code",
    "branch_name",
    "status",
    "created_at"
  ],
  products: [
    "product_name",
    "sku",
    "category",
    "unit_price",
    "branch_id",
    "created_at"
  ],
  inventory: [
    "product_id",
    "branch_id",
    "quantity",
    "last_synced_at"
  ],
  customers: [
    "first_name",
    "last_name",
    "email",
    "phone",
    "status",
    "created_at"
  ],
  orders: [
    "order_number",
    "customer_id",
    "branch_id",
    "order_status",
    "subtotal",
    "shipping_fee",
    "discount",
    "total_amount",
    "ordered_at"
  ],
  payments: [
    "reference_number",
    "order_id",
    "branch_id",
    "payment_method",
    "amount",
    "payment_status",
    "paid_at"
  ],
  users: [
    "full_name",
    "email",
    "role",
    "branch_id",
    "status",
    "created_at"
  ],
  sync: [
    "event_id",
    "branch_id",
    "event_type",
    "status",
    "attempts",
    "received_at",
    "processed_at",
    "error_message"
  ]
};

const moduleLabels = {
  branches: "Branches",
  products: "Products",
  inventory: "Inventory",
  customers: "Customers",
  orders: "Orders",
  payments: "Payments",
  users: "Users",
  sync: "Synchronization Events"
};

function moduleEscape(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[char]));
}

function moduleMoney(value) {
  if (value === null || value === undefined) return "—";

  return Number(value).toLocaleString("en-PH", {
    style: "currency",
    currency: "PHP"
  });
}

function moduleDate(value) {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return value;

  return date.toLocaleString("en-PH");
}

function moduleStatus(value) {
  const status = String(value ?? "Unknown");
  const normalized = status.toLowerCase();

  const positive = [
    "active",
    "paid",
    "delivered",
    "completed",
    "processed",
    "success"
  ];

  const className = positive.includes(normalized)
    ? "status-pill"
    : "status-pill inactive";

  return `<span class="${className}">${moduleEscape(status)}</span>`;
}

async function loadModuleBranches() {
  if (moduleBranches.length) return moduleBranches;

  const { data, error } = await supabase
    .from("branches")
    .select("id, branch_code, branch_name, status")
    .order("branch_code");

  if (error) throw error;

  moduleBranches = data || [];

  return moduleBranches;
}

function getModuleBranchName(id) {
  const branch = moduleBranches.find(item => item.id === id);

  return branch
    ? `${branch.branch_code} - ${branch.branch_name}`
    : "Unknown branch";
}

function buildModuleControls(section) {
  const branchOptions = moduleBranches
    .map(branch => `
      <option value="${moduleEscape(branch.id)}">
        ${moduleEscape(branch.branch_code)} - ${moduleEscape(branch.branch_name)}
      </option>
    `)
    .join("");

  const hasBranchFilter = [
    "products",
    "inventory",
    "orders",
    "payments",
    "users",
    "sync"
  ].includes(section);

  const hasStatusFilter = [
    "branches",
    "customers",
    "orders",
    "payments",
    "users",
    "sync"
  ].includes(section);

  const hasCategoryFilter = section === "products";
  const hasStockFilter = section === "inventory";

  const statusOptions = {
    branches: ["active", "inactive"],
    customers: ["active", "inactive", "blocked"],
    orders: [
      "pending",
      "confirmed",
      "processing",
      "shipped",
      "delivered",
      "cancelled",
      "refunded"
    ],
    payments: [
      "pending",
      "paid",
      "failed",
      "refunded",
      "cancelled"
    ],
    users: ["active", "inactive"],
    sync: ["pending", "processing", "completed", "failed"]
  };

  const statuses = statusOptions[section] || [];

  return `
    <div class="panel module-filter-panel">

      <h3>Search and Filter</h3>

      <div class="module-filter-grid">

        <div class="module-filter-field module-search-field">
          <label for="moduleSearch">Search Records</label>
          <input
            type="search"
            id="moduleSearch"
            placeholder="Enter a search term..."
          >
        </div>

        ${hasBranchFilter ? `
          <div class="module-filter-field">
            <label for="moduleBranch">Branch</label>
            <select id="moduleBranch">
              <option value="">All Branches</option>
              ${branchOptions}
            </select>
          </div>
        ` : ""}

        ${hasStatusFilter ? `
          <div class="module-filter-field">
            <label for="moduleStatus">Status</label>
            <select id="moduleStatus">
              <option value="">All Statuses</option>
              ${statuses.map(status => `
                <option value="${moduleEscape(status)}">
                  ${moduleEscape(status)}
                </option>
              `).join("")}
            </select>
          </div>
        ` : ""}

        ${hasCategoryFilter ? `
          <div class="module-filter-field">
            <label for="moduleCategory">Category</label>
            <select id="moduleCategory">
              <option value="">All Categories</option>
            </select>
          </div>
        ` : ""}

        ${hasStockFilter ? `
          <div class="module-filter-field">
            <label for="moduleStock">Stock Level</label>
            <select id="moduleStock">
              <option value="">All Stock Levels</option>
              <option value="out">Out of Stock</option>
              <option value="low">Low Stock (1–5)</option>
              <option value="available">Available (Above 5)</option>
            </select>
          </div>
        ` : ""}

      </div>

      <div class="module-filter-actions">
        <button type="button" id="moduleApply">Apply Filters</button>
        <button type="button" id="moduleReset">Clear Filters</button>
      </div>

    </div>

    <div id="moduleRecordCount" class="muted">
      Loading records...
    </div>

    <div class="panel">
      <div class="table-wrap" id="moduleTable"></div>

      <div class="module-pagination">
        <button type="button" id="modulePrevious">Previous</button>
        <span id="modulePageLabel">Page 1</span>
        <button type="button" id="moduleNext">Next</button>
      </div>
    </div>

    <div id="moduleDetail"></div>

    <style>
      .module-filter-panel {
        margin-bottom: 18px;
      }

      .module-filter-grid {
        display: grid;
        grid-template-columns: repeat(auto-fit,minmax(180px,1fr));
        gap: 14px;
        margin-top: 15px;
      }

      .module-filter-field {
        display: flex;
        flex-direction: column;
        gap: 7px;
      }

      .module-filter-field label {
        font-size: 13px;
        font-weight: 600;
      }

      .module-filter-field input,
      .module-filter-field select {
        width: 100%;
        min-height: 42px;
        border: 1px solid #d0d5dd;
        border-radius: 8px;
        padding: 9px 11px;
        background: white;
        color: #182230;
      }

      .module-filter-actions,
      .module-pagination {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 10px;
        margin-top: 16px;
      }

      .module-filter-actions button,
      .module-pagination button,
      .module-view-button {
        border: 0;
        border-radius: 8px;
        padding: 10px 15px;
        cursor: pointer;
        background: #292d70;
        color: white;
        font-weight: 600;
      }

      .module-filter-actions button:last-child,
      .module-pagination button:disabled {
        background: #eef0f5;
        color: #667085;
      }

      .module-pagination {
        justify-content: center;
        padding-top: 18px;
      }

      .module-pagination button:disabled {
        cursor: not-allowed;
        opacity: .6;
      }

      .module-view-button {
        padding: 7px 11px;
        font-size: 12px;
      }

      .module-detail-grid {
        display: grid;
        grid-template-columns: repeat(auto-fit,minmax(190px,1fr));
        gap: 14px;
      }

      .module-detail-item {
        padding: 12px;
        background: #f8fafc;
        border-radius: 8px;
        overflow-wrap: anywhere;
      }

      .module-detail-item strong {
        display: block;
        margin-bottom: 6px;
        font-size: 12px;
        color: #667085;
        text-transform: capitalize;
      }

      .module-detail-item span {
        font-size: 13px;
      }

      .module-empty {
        padding: 25px;
        text-align: center;
        color: #667085;
      }
    </style>
  `;
}

async function loadModuleCategories() {
  const select = $("moduleCategory");

  if (!select) return;

  const { data, error } = await supabase
    .from("central_products")
    .select("category")
    .not("category", "is", null)
    .order("category");

  if (error) throw error;

  const categories = [
    ...new Set((data || [])
      .map(item => item.category)
      .filter(Boolean))
  ];

  select.innerHTML =
    '<option value="">All Categories</option>';

  categories.forEach(category => {
    const option = document.createElement("option");
    option.value = category;
    option.textContent = category;
    select.appendChild(option);
  });
}

function getModuleSearchCondition(section, search) {
  const fields = moduleSearchFields[section] || [];

  const safeSearch = search
    .replace(/[,%()]/g, " ")
    .trim();

  if (!safeSearch || !fields.length) return null;

  return fields
    .map(field => `${field}.ilike.%${safeSearch}%`)
    .join(",");
}

async function getCustomerIdsForBranch(branchId) {
  const { data, error } = await supabase
    .from("central_orders")
    .select("customer_id")
    .eq("branch_id", branchId)
    .not("customer_id", "is", null);

  if (error) throw error;

  return [
    ...new Set((data || []).map(row => row.customer_id))
  ];
}

async function buildModuleQuery(section) {
  const table = sectionInfo[section].table;

  let query = supabase
    .from(table)
    .select("*", { count: "exact" });

  const searchCondition = getModuleSearchCondition(
    section,
    moduleFilters.search
  );

  if (searchCondition) {
    query = query.or(searchCondition);
  }

  if (moduleFilters.branch) {
    if (section === "customers") {
      const customerIds = await getCustomerIdsForBranch(
        moduleFilters.branch
      );

      if (!customerIds.length) {
        return { empty: true };
      }

      query = query.in("id", customerIds);

    } else if ([
      "products",
      "inventory",
      "orders",
      "payments",
      "users",
      "sync"
    ].includes(section)) {
      query = query.eq("branch_id", moduleFilters.branch);
    }
  }

  if (moduleFilters.status) {
    const statusColumn = section === "orders"
      ? "order_status"
      : section === "payments"
        ? "payment_status"
        : "status";

    query = query.eq(statusColumn, moduleFilters.status);
  }

  if (section === "products" && moduleFilters.category) {
    query = query.eq("category", moduleFilters.category);
  }

  if (section === "inventory" && moduleFilters.stock) {
    if (moduleFilters.stock === "out") {
      query = query.eq("quantity", 0);
    }

    if (moduleFilters.stock === "low") {
      query = query.gt("quantity", 0).lte("quantity", 5);
    }

    if (moduleFilters.stock === "available") {
      query = query.gt("quantity", 5);
    }
  }

  const orderColumn = {
    branches: "branch_code",
    products: "product_name",
    inventory: "last_synced_at",
    customers: "created_at",
    orders: "ordered_at",
    payments: "created_at",
    users: "created_at",
    sync: "received_at"
  }[section];

  query = query
    .order(orderColumn, { ascending: false, nullsFirst: false })
    .range(
      modulePage * MODULE_PAGE_SIZE,
      (modulePage + 1) * MODULE_PAGE_SIZE - 1
    );

  return query;
}

function renderModuleRecords(section, records) {
  const container = $("moduleTable");

  if (!records || !records.length) {
    container.innerHTML = `
      <div class="module-empty">
        No matching records were found.
      </div>
    `;
    return;
  }

  const columns = moduleColumns[section];

  const table = document.createElement("table");

  const thead = document.createElement("thead");
  const header = document.createElement("tr");

  columns.forEach(column => {
    const th = document.createElement("th");
    th.textContent = column.replaceAll("_", " ");
    header.appendChild(th);
  });

  const actionHeader = document.createElement("th");
  actionHeader.textContent = "Action";

  header.appendChild(actionHeader);
  thead.appendChild(header);

  const tbody = document.createElement("tbody");

  records.forEach(record => {
    const row = document.createElement("tr");

    columns.forEach(column => {
      const td = document.createElement("td");

      let value = record[column];

      if (column === "branch_id") {
        value = getModuleBranchName(value);

      } else if (
        column.endsWith("_at") ||
        column === "paid_at"
      ) {
        value = moduleDate(value);

      } else if ([
        "unit_price",
        "total_amount",
        "subtotal",
        "shipping_fee",
        "discount",
        "amount"
      ].includes(column)) {
        value = moduleMoney(value);

      } else if (
        column === "status" ||
        column.endsWith("_status")
      ) {
        td.innerHTML = moduleStatus(value);
        row.appendChild(td);
        return;
      }

      td.textContent = value ?? "—";
      row.appendChild(td);
    });

    const actionCell = document.createElement("td");
    const viewButton = document.createElement("button");

    viewButton.type = "button";
    viewButton.className = "module-view-button";
    viewButton.textContent = "View Details";

    viewButton.addEventListener("click", () => {
      showModuleDetails(section, record);
    });

    actionCell.appendChild(viewButton);
    row.appendChild(actionCell);

    tbody.appendChild(row);
  });

  table.append(thead, tbody);
  container.replaceChildren(table);
}

function showModuleDetails(section, record) {
  const detail = $("moduleDetail");

  const fields = Object.entries(record);

  const content = fields.map(([key, value]) => {
    let displayValue = value;

    if (key === "branch_id") {
      displayValue = getModuleBranchName(value);

    } else if (key.endsWith("_at")) {
      displayValue = moduleDate(value);

    } else if (typeof value === "object" && value !== null) {
      displayValue = JSON.stringify(value);
    }

    return `
      <div class="module-detail-item">
        <strong>${moduleEscape(key.replaceAll("_", " "))}</strong>
        <span>${moduleEscape(displayValue ?? "—")}</span>
      </div>
    `;
  }).join("");

  detail.innerHTML = `
    <div class="panel" style="margin-top:18px;">

      <div class="panel-heading">
        <div>
          <h2>Record Details</h2>
          <p class="muted">${moduleEscape(moduleLabels[section])}</p>
        </div>

        <button type="button" id="moduleCloseDetail">Close</button>
      </div>

      <div class="module-detail-grid">
        ${content}
      </div>

    </div>
  `;

  $("moduleCloseDetail").addEventListener("click", () => {
    detail.innerHTML = "";
  });

  detail.scrollIntoView({
    behavior: "smooth",
    block: "start"
  });
}

async function refreshModuleRecords() {
  const requestId = ++moduleRequestSequence;

  const table = $("moduleTable");
  const countLabel = $("moduleRecordCount");

  if (!table || !countLabel) return;

  table.innerHTML = `
    <div class="module-empty">Loading records...</div>
  `;

  try {
    const result = await buildModuleQuery(moduleCurrentSection);

    if (requestId !== moduleRequestSequence) return;

    if (result.empty) {
      renderModuleRecords(moduleCurrentSection, []);

      countLabel.textContent = "0 matching records";

      $("modulePageLabel").textContent = "Page 1";
      $("modulePrevious").disabled = true;
      $("moduleNext").disabled = true;

      return;
    }

    const { data, error, count } = await result;

    if (error) throw error;

    if (requestId !== moduleRequestSequence) return;

    renderModuleRecords(moduleCurrentSection, data || []);

    const total = count ?? 0;
    const totalPages = Math.max(
      1,
      Math.ceil(total / MODULE_PAGE_SIZE)
    );

    countLabel.textContent =
      `${total.toLocaleString("en-PH")} matching records`;

    $("modulePageLabel").textContent =
      `Page ${modulePage + 1} of ${totalPages}`;

    $("modulePrevious").disabled = modulePage === 0;
    $("moduleNext").disabled =
      modulePage + 1 >= totalPages;

  } catch (error) {
    console.error("Module loading error:", error);

    if (requestId !== moduleRequestSequence) return;

    table.innerHTML = `
      <div class="module-empty">
        Unable to load records: ${moduleEscape(error.message)}
      </div>
    `;

    countLabel.textContent = "Error loading records";
  }
}

function setupModuleControls() {
  $("moduleApply").addEventListener("click", async () => {
    moduleFilters.search = $("moduleSearch").value.trim();
    moduleFilters.branch = $("moduleBranch")?.value || "";
    moduleFilters.status = $("moduleStatus")?.value || "";
    moduleFilters.category = $("moduleCategory")?.value || "";
    moduleFilters.stock = $("moduleStock")?.value || "";

    modulePage = 0;

    await refreshModuleRecords();
  });

  $("moduleReset").addEventListener("click", async () => {
    Object.keys(moduleFilters).forEach(key => {
      moduleFilters[key] = "";
    });

    $("moduleSearch").value = "";

    if ($("moduleBranch")) $("moduleBranch").value = "";
    if ($("moduleStatus")) $("moduleStatus").value = "";
    if ($("moduleCategory")) $("moduleCategory").value = "";
    if ($("moduleStock")) $("moduleStock").value = "";

    modulePage = 0;

    await refreshModuleRecords();
  });

  $("moduleSearch").addEventListener("keydown", event => {
    if (event.key === "Enter") {
      $("moduleApply").click();
    }
  });

  $("modulePrevious").addEventListener("click", async () => {
    if (modulePage > 0) {
      modulePage--;
      await refreshModuleRecords();
    }
  });

  $("moduleNext").addEventListener("click", async () => {
    modulePage++;
    await refreshModuleRecords();
  });
}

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

  stopBIRealtime();

  $("overviewSection").classList.add("hidden");
  placeholderSection.classList.remove("hidden");

  $("pageTitle").textContent = info.title;
  $("placeholderTitle").textContent = info.title;
  $("placeholderDescription").textContent = info.description;

  moduleCurrentSection = section;
  modulePage = 0;

  Object.keys(moduleFilters).forEach(key => {
    moduleFilters[key] = "";
  });

  moduleContent.innerHTML = `
    <div class="panel">
      <p class="muted">Preparing ${moduleEscape(info.title)}...</p>
    </div>
  `;

  try {
    await loadModuleBranches();

    moduleContent.innerHTML = buildModuleControls(section);

    setupModuleControls();

    if (section === "products") {
      await loadModuleCategories();
    }

    await refreshModuleRecords();

  } catch (error) {
    console.error(`${section} loading error:`, error);

    moduleContent.innerHTML = `
      <div class="panel">
        <h2>Unable to load records</h2>
        <p class="muted">${moduleEscape(error.message)}</p>
      </div>
    `;
  }
}

/* ==========================================
   BUSINESS INTELLIGENCE
   SALES AND REPORTS
========================================== */

async function loadSalesBI() {
  biCurrentSection = "sales";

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
        The dashboard includes synchronized branch sales and
        historical synthetic BI sales. Manual records are excluded
        when All Eligible Data is selected.
      </div>

      <div class="bi-filter-panel">

        <h3>OLAP Sales Filters</h3>

        <div class="bi-filter-grid">

          <div class="bi-filter-field">
            <label for="biFilterType">Date Filter</label>
            <select id="biFilterType">
              <option value="all">All Sales Data</option>
              <option value="year">Specific Year</option>
              <option value="month">Specific Month</option>
              <option value="day">Specific Day</option>
              <option value="custom">Custom Date Range</option>
            </select>
          </div>

          <div class="bi-filter-field">
            <label for="biBranch">Branch</label>
            <select id="biBranch">
              <option value="">All Branches</option>
              <option value="1">BR001 - Borge</option>
              <option value="2">BR002 - Jedd</option>
              <option value="3">BR003 - Alan</option>
              <option value="4">BR004 - Leo</option>
            </select>
          </div>

          <div class="bi-filter-field">
            <label for="biOrigin">Data Origin</label>
            <select id="biOrigin">
              <option value="all">All Eligible Data</option>
              <option value="branch_sync">Branch Sync Only</option>
              <option value="synthetic">Synthetic Only</option>
              <option value="manual">Manual Only</option>
            </select>
          </div>

          <div class="bi-filter-field">
            <label for="biGranularity">Time Grouping</label>
            <select id="biGranularity">
              <option value="day">Daily</option>
              <option value="week">Weekly</option>
              <option value="month" selected>Monthly</option>
              <option value="quarter">Quarterly</option>
              <option value="year">Yearly</option>
            </select>
          </div>

          <div class="bi-filter-field bi-filter-option"
               id="biYearField">

            <label for="biYear">Year</label>

            <select id="biYear">
              <option value="2021">2021</option>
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
              ${Array.from({ length: 12 }, (_, index) => `
                <option value="${index + 1}" ${index === 11 ? "selected" : ""}>
                  ${new Date(2026, index, 1).toLocaleString("en-US", {
                    month: "long"
                  })}
                </option>
              `).join("")}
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
            Apply Filters
          </button>

          <button type="button" id="biResetFilter">
            Reset Filters
          </button>
        </div>

        <p id="biFilterDescription" class="bi-filter-description">
          Showing all eligible BI sales.
        </p>

      </div>

      <div id="biLoading" class="bi-loading">
        Loading BI reports...
      </div>

      <div id="biError"></div>

      <div id="biDashboard"></div>

    </div>

    <style>
      .bi-container {
        width: 100%;
        min-width: 0;
      }

      .bi-notice {
        background: #eef4ff;
        border: 1px solid #c7d7fe;
        color: #344054;
        padding: 14px 16px;
        border-radius: 9px;
        margin: 18px 0;
        font-size: 13px;
        line-height: 1.6;
      }

      .bi-filter-panel {
        background: #fff;
        border: 1px solid #e5e7eb;
        border-radius: 12px;
        padding: 20px;
        margin: 22px 0;
      }

      .bi-filter-grid {
        display: grid;
        grid-template-columns: repeat(auto-fit,minmax(180px,1fr));
        gap: 14px;
      }

      .bi-filter-field {
        display: flex;
        flex-direction: column;
        gap: 7px;
        min-width: 0;
      }

      .bi-filter-field label {
        font-size: 13px;
        font-weight: 600;
        color: #475467;
      }

      .bi-filter-field select,
      .bi-filter-field input {
        width: 100%;
        min-height: 42px;
        padding: 9px 11px;
        border: 1px solid #d0d5dd;
        border-radius: 8px;
        background: #fff;
        color: #182230;
        font: inherit;
      }

      .bi-filter-option {
        display: none;
      }

      .bi-filter-option.visible {
        display: flex;
      }

      .bi-filter-actions {
        display: flex;
        flex-wrap: wrap;
        gap: 10px;
        margin-top: 18px;
      }

      .bi-filter-actions button {
        border: 0;
        border-radius: 8px;
        padding: 11px 18px;
        cursor: pointer;
        font-size: 13px;
        font-weight: 600;
      }

      #biApplyFilter {
        background: #292d70;
        color: #fff;
      }

      #biResetFilter {
        background: #eef0f5;
        color: #344054;
      }

      .bi-filter-actions button:disabled {
        opacity: .6;
        cursor: not-allowed;
      }

      .bi-filter-description {
        margin: 14px 0 0;
        color: #667085;
        font-size: 13px;
      }

      .bi-loading {
        padding: 18px 0;
        color: #667085;
      }

      .bi-kpis {
        display: grid;
        grid-template-columns: repeat(auto-fit,minmax(190px,1fr));
        gap: 14px;
        margin: 18px 0 28px;
      }

      .bi-card {
        background: #fff;
        border: 1px solid #e5e7eb;
        border-radius: 12px;
        padding: 18px;
        min-width: 0;
      }

      .bi-card h4 {
        margin: 0 0 10px;
        color: #667085;
        font-size: 13px;
        font-weight: 600;
      }

      .bi-card h2 {
        margin: 0;
        color: #182230;
        font-size: clamp(18px,2vw,24px);
        overflow-wrap: anywhere;
      }

      .bi-section-title {
        margin: 28px 0 12px;
      }

      .bi-table-wrap {
        width: 100%;
        overflow-x: auto;
        margin-bottom: 24px;
      }

      .bi-table-wrap table {
        width: 100%;
        min-width: 650px;
      }

      .bi-chart-panel {
        background: #fff;
        border: 1px solid #e5e7eb;
        border-radius: 12px;
        padding: 18px;
        margin-bottom: 24px;
      }

      .bi-chart-scroll {
        width: 100%;
        overflow-x: auto;
        overflow-y: hidden;
      }

      .bi-chart {
        display: flex;
        align-items: stretch;
        gap: 12px;
        min-height: 250px;
        padding: 15px 5px 5px;
      }

      .bi-chart-column {
        flex: 1 0 48px;
        min-width: 48px;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: flex-end;
        gap: 7px;
        cursor: pointer;
      }

      .bi-chart-column:hover .bi-chart-bar {
        opacity: .78;
      }

      .bi-chart-value {
        font-size: 10px;
        color: #667085;
        white-space: nowrap;
      }

      .bi-chart-bar-area {
        height: 175px;
        width: 100%;
        display: flex;
        align-items: flex-end;
        justify-content: center;
        border-bottom: 1px solid #d0d5dd;
      }

      .bi-chart-bar {
        width: min(65%,42px);
        min-height: 2px;
        background: #4f46e5;
        border-radius: 6px 6px 0 0;
        transition: height .25s ease;
      }

      .bi-chart-label {
        font-size: 10px;
        color: #475467;
        text-align: center;
        white-space: nowrap;
      }

      .bi-chart-column:focus {
        outline: 2px solid #4f46e5;
        outline-offset: 3px;
      }

      .bi-branch-bars {
        display: grid;
        gap: 14px;
      }

      .bi-branch-row {
        display: grid;
        grid-template-columns: minmax(100px,150px) 1fr minmax(100px,160px);
        gap: 12px;
        align-items: center;
        font-size: 13px;
      }

      .bi-branch-track {
        height: 14px;
        border-radius: 20px;
        background: #edf0f5;
        overflow: hidden;
      }

      .bi-branch-bar {
        height: 100%;
        border-radius: 20px;
        background: #4f46e5;
      }

      .bi-small-note {
        color: #667085;
        font-size: 12px;
        margin-top: 8px;
        line-height: 1.6;
      }

      .bi-drill-button {
        border: 1px solid #d0d5dd;
        background: white;
        color: #344054;
        border-radius: 7px;
        padding: 7px 11px;
        cursor: pointer;
        font-size: 12px;
      }

      .bi-drill-button:hover {
        background: #f2f4f7;
      }

      @media(max-width:650px) {
        .bi-filter-panel {
          padding: 14px;
        }

        .bi-branch-row {
          grid-template-columns: 90px 1fr;
        }

        .bi-branch-row strong {
          grid-column: 2;
        }
      }
    </style>
  `;

  setupBIFilters();
  startBIRealtime();

  await applyBIFilter(
    BI_MIN_DATE,
    BI_MAX_DATE,
    "All sales data"
  );
}

/* ==========================================
   BI FILTER CONTROL SETUP
========================================== */

function setupBIFilters() {
  const filterType = $("biFilterType");

  const fields = [
    $("biYearField"),
    $("biMonthField"),
    $("biDayField"),
    $("biStartField"),
    $("biEndField")
  ];

  function updateFilterFields() {
    const type = filterType.value;

    fields.forEach(field => {
      field.classList.remove("visible");
    });

    if (type === "year") {
      $("biYearField").classList.add("visible");
    }

    if (type === "month") {
      $("biYearField").classList.add("visible");
      $("biMonthField").classList.add("visible");
    }

    if (type === "day") {
      $("biDayField").classList.add("visible");
    }

    if (type === "custom") {
      $("biStartField").classList.add("visible");
      $("biEndField").classList.add("visible");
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

    $("biBranch").value = "";
    $("biOrigin").value = "all";
    $("biGranularity").value = "month";

    updateFilterFields();

    await applyBIFilter(
      BI_MIN_DATE,
      BI_MAX_DATE,
      "All sales data",
      null,
      "all",
      "month"
    );
  });

  updateFilterFields();
}

/* ==========================================
   BI DATE FILTER VALIDATION
========================================== */

function handleBIFilterApply() {
  const type = $("biFilterType").value;

  let startDate;
  let endDate;
  let description;

  if (type === "all") {
    startDate = BI_MIN_DATE;
    endDate = BI_MAX_DATE;
    description = "All sales data";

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
      `No sales data is available for this selection. Available dates are ${BI_MIN_DATE} to ${BI_MAX_DATE}.`
    );
    return;
  }

  const branchKey = $("biBranch").value
    ? Number($("biBranch").value)
    : null;

  const dataOrigin = $("biOrigin").value;
  const granularity = $("biGranularity").value;

  applyBIFilter(
    effectiveStart,
    effectiveEnd,
    description,
    branchKey,
    dataOrigin,
    granularity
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
   APPLY BI OLAP FILTER
========================================== */

async function applyBIFilter(
  startDate,
  endDate,
  description,
  branchKey = null,
  dataOrigin = "all",
  granularity = "month"
) {
  const requestId = ++biRequestSequence;

  const loading = $("biLoading");
  const errorBox = $("biError");
  const dashboard = $("biDashboard");
  const applyButton = $("biApplyFilter");
  const resetButton = $("biResetFilter");
  const filterDescription = $("biFilterDescription");

  if (!loading || !dashboard) return;

  biActiveFilters = {
    startDate,
    endDate,
    branchKey,
    dataOrigin,
    granularity,
    description
  };

  if (errorBox) errorBox.innerHTML = "";

  loading.style.display = "block";
  loading.textContent = "Loading OLAP sales reports...";

  dashboard.innerHTML = "";

  if (applyButton) applyButton.disabled = true;
  if (resetButton) resetButton.disabled = true;

  if (filterDescription) {
    filterDescription.textContent =
      `Selected period: ${description}`;
  }

  try {
    const { data, error } = await supabase.rpc(
      "get_bi_sales_olap_filtered",
      {
        p_start_date: startDate,
        p_end_date: endDate,
        p_branch_key: branchKey,
        p_data_origin: dataOrigin,
        p_granularity: granularity
      }
    );

    if (error) throw error;

    if (requestId !== biRequestSequence) return;

    const report = Array.isArray(data) ? data[0] : data;

    if (!report) {
      throw new Error("The BI report returned no data.");
    }

    const dashboardData = {
      filters: report.filters || {},
      kpis: report.kpis ? [report.kpis] : [],
      yearly: report.yearly || [],
      monthly: report.monthly || [],
      branches: report.branches || [],
      products: report.products || [],
      growth: report.growth || [],
      time_series: report.time_series || []
    };

    loading.style.display = "none";

    renderSalesBI(dashboardData);

    if (filterDescription) {
      const branchLabel = branchKey
        ? `Branch ${branchKey}`
        : "All Branches";

      const originLabel = {
        all: "All Eligible Data",
        branch_sync: "Branch Sync",
        synthetic: "Synthetic",
        manual: "Manual"
      }[dataOrigin] || dataOrigin;

      filterDescription.textContent =
        `Showing: ${description} | ${branchLabel} | ${originLabel} | ${granularity.toUpperCase()} | ${startDate} to ${endDate}`;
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
            The dashboard uses get_bi_sales_olap_filtered.
            Check the function permissions and database connection.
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
   BI REALTIME AUTO REFRESH
========================================== */

function stopBIRealtime() {
  if (biRealtimeRefreshTimer) {
    clearTimeout(biRealtimeRefreshTimer);
    biRealtimeRefreshTimer = null;
  }

  if (biRealtimeChannel) {
    supabase.removeChannel(biRealtimeChannel);
    biRealtimeChannel = null;
  }
}

function startBIRealtime() {
  stopBIRealtime();

  if (!supabase || biCurrentSection !== "sales") return;

  biRealtimeChannel = supabase
    .channel("central-bi-sales-live")
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "bi_fact_sales"
      },
      () => {
        if (biCurrentSection !== "sales") return;

        if (biRealtimeRefreshTimer) {
          clearTimeout(biRealtimeRefreshTimer);
        }

        biRealtimeRefreshTimer = setTimeout(() => {
          if (biCurrentSection !== "sales") return;

          const filters = { ...biActiveFilters };

          applyBIFilter(
            filters.startDate,
            filters.endDate,
            filters.description,
            filters.branchKey,
            filters.dataOrigin,
            filters.granularity
          );
        }, 1000);
      }
    )
    .subscribe((status) => {
      console.log("BI realtime status:", status);
    });
}

/* ==========================================
   BI FORMATTING HELPERS
========================================== */

function biMoney(value) {
  if (value === null || value === undefined) return "N/A";

  return Number(value).toLocaleString("en-PH", {
    style: "currency",
    currency: "PHP",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

function biNumber(value) {
  return Number(value ?? 0).toLocaleString("en-PH");
}

function biPercent(value) {
  if (value === null || value === undefined) return "N/A";

  return `${Number(value).toFixed(2)}%`;
}

function biCell(value) {
  return `<td>${escapeHtml(value ?? "N/A")}</td>`;
}

function biMakeTable(headers, rows) {
  return `
    <div class="bi-table-wrap">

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
                   No BI sales available for this period.
                 </td>
               </tr>`
          }
        </tbody>

      </table>

    </div>
  `;
}

/* ==========================================
   BI TIME SERIES CHART
========================================== */

function renderBITimeChart(rows) {
  if (!rows || !rows.length) {
    return `
      <p class="muted">
        No time-series sales data is available.
      </p>
    `;
  }

  const maximum = Math.max(
    ...rows.map(row => Number(row.total_revenue || 0)),
    1
  );

  const chartWidth = Math.max(rows.length * 62, 620);

  return `
    <div class="bi-chart-scroll">

      <div class="bi-chart" style="width:${chartWidth}px;">

        ${rows.map(row => {
          const revenue = Number(row.total_revenue || 0);
          const height = Math.max(
            revenue > 0 ? 3 : 0,
            revenue / maximum * 100
          );

          return `
            <div
              class="bi-chart-column"
              tabindex="0"
              title="${escapeHtml(row.period_label)}: ${escapeHtml(biMoney(revenue))}"
            >

              <span class="bi-chart-value">
                ${escapeHtml(
                  revenue >= 1000000
                    ? `₱${(revenue / 1000000).toFixed(1)}M`
                    : revenue >= 1000
                      ? `₱${(revenue / 1000).toFixed(0)}K`
                      : `₱${revenue.toFixed(0)}`
                )}
              </span>

              <div class="bi-chart-bar-area">
                <div
                  class="bi-chart-bar"
                  style="height:${height}%;"
                ></div>
              </div>

              <span class="bi-chart-label">
                ${escapeHtml(row.period_label || row.period_start)}
              </span>

            </div>
          `;
        }).join("")}

      </div>

    </div>
  `;
}

/* ==========================================
   BI BRANCH COMPARISON CHART
========================================== */

function renderBIBranchChart(rows) {
  if (!rows || !rows.length) {
    return `
      <p class="muted">
        No branch comparison data is available.
      </p>
    `;
  }

  const maximum = Math.max(
    ...rows.map(row => Number(row.total_revenue || 0)),
    1
  );

  return `
    <div class="bi-branch-bars">

      ${rows.map(row => {
        const revenue = Number(row.total_revenue || 0);
        const width = revenue / maximum * 100;

        return `
          <div class="bi-branch-row">

            <span>
              <strong>${escapeHtml(row.branch_code || "")}</strong>
              <br>
              ${escapeHtml(row.branch_name || "")}
            </span>

            <div class="bi-branch-track">
              <div
                class="bi-branch-bar"
                style="width:${width}%;"
              ></div>
            </div>

            <strong>${escapeHtml(biMoney(revenue))}</strong>

          </div>
        `;
      }).join("")}

    </div>
  `;
}

/* ==========================================
   BI DASHBOARD DISPLAY
========================================== */

function renderSalesBI(data) {
  const dashboard = $("biDashboard");

  if (!dashboard) return;

  const kpi = data.kpis?.[0] || {};

  /* KPI CARDS */

  const kpiCards = [
    ["Total Revenue", biMoney(kpi.total_revenue)],
    ["Gross Profit", biMoney(kpi.gross_profit)],
    ["Total Transactions", biNumber(kpi.total_transactions)],
    ["Profit Margin", biPercent(kpi.profit_margin_pct)],
    ["Total Cost", biMoney(kpi.total_cost)],
    ["Items Sold", biNumber(kpi.total_items_sold)],
    ["Average Transaction", biMoney(kpi.average_transaction_value)],
    [
      "Branches / Products / Customers",
      `${biNumber(kpi.total_branches)} / ${biNumber(kpi.total_products)} / ${biNumber(kpi.total_customers)}`
    ]
  ];

  /* YEARLY SALES */

  const yearlyRows = (data.yearly || []).map(row => `
    <tr>
      ${biCell(row.year)}
      ${biCell(biNumber(row.total_transactions))}
      ${biCell(biNumber(row.total_items_sold))}
      ${biCell(biMoney(row.total_revenue))}
      ${biCell(biMoney(row.total_cost))}
      ${biCell(biMoney(row.gross_profit))}
      ${biCell(biPercent(row.profit_margin_pct))}
    </tr>
  `);

  /* MONTHLY SALES */

  const monthlyRows = (data.monthly || []).map(row => `
    <tr>
      ${biCell(`${row.month_name || ""} ${row.year || ""}`)}
      ${biCell(biNumber(row.total_transactions))}
      ${biCell(biNumber(row.total_items_sold))}
      ${biCell(biMoney(row.total_revenue))}
      ${biCell(biMoney(row.total_cost))}
      ${biCell(biMoney(row.gross_profit))}
      ${biCell(biPercent(row.profit_margin_pct))}
    </tr>
  `);

  /* BRANCH PERFORMANCE */

  const branchRows = (data.branches || []).map(row => `
    <tr>
      ${biCell(row.branch_code)}
      ${biCell(row.branch_name)}
      ${biCell(row.business_category)}
      ${biCell(biNumber(row.total_transactions))}
      ${biCell(biNumber(row.total_items_sold))}
      ${biCell(biMoney(row.total_revenue))}
      ${biCell(biMoney(row.total_cost))}
      ${biCell(biMoney(row.gross_profit))}
      ${biCell(biPercent(row.profit_margin_pct))}
      ${biCell(biMoney(row.average_transaction_value))}
    </tr>
  `);

  /* PRODUCT PERFORMANCE */

  const productRows = (data.products || []).map(row => `
    <tr>
      ${biCell(row.branch_code)}
      ${biCell(row.branch_name)}
      ${biCell(row.product_name)}
      ${biCell(row.category)}
      ${biCell(biNumber(row.transactions))}
      ${biCell(biNumber(row.total_quantity_sold))}
      ${biCell(biMoney(row.average_selling_price))}
      ${biCell(biMoney(row.average_unit_cost))}
      ${biCell(biMoney(row.total_revenue))}
      ${biCell(biMoney(row.total_cost))}
      ${biCell(biMoney(row.gross_profit))}
      ${biCell(biPercent(row.profit_margin_pct))}
    </tr>
  `);

  /* YEAR-OVER-YEAR GROWTH */

  const growthRows = (data.growth || []).map(row => `
    <tr>
      ${biCell(row.year)}
      ${biCell(biMoney(row.total_revenue))}
      ${biCell(biMoney(row.previous_year_revenue))}
      ${biCell(biMoney(row.revenue_change))}
      ${biCell(biPercent(row.revenue_growth_pct))}
      ${biCell(biMoney(row.gross_profit))}
      ${biCell(biMoney(row.previous_year_profit))}
      ${biCell(biMoney(row.profit_change))}
      ${biCell(biPercent(row.profit_growth_pct))}
    </tr>
  `);

  /* TIME SERIES */

  const timeSeriesRows = (data.time_series || []).map(row => `
    <tr>
      ${biCell(row.period_label)}
      ${biCell(row.period_start)}
      ${biCell(biNumber(row.total_transactions))}
      ${biCell(biNumber(row.total_items_sold))}
      ${biCell(biMoney(row.total_revenue))}
    </tr>
  `);

  /* DASHBOARD */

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
      Sales Trend Analysis
    </h3>

    <div class="bi-chart-panel">

      <h4>Revenue by ${escapeHtml(
        biActiveFilters.granularity
      )}</h4>

      ${renderBITimeChart(data.time_series)}

      <p class="bi-small-note">
        This chart uses the selected time grouping and all active
        branch, origin, and date filters.
      </p>

    </div>

    <h3 class="bi-section-title">
      Time-Series Sales Details
    </h3>

    ${biMakeTable(
      [
        "Period",
        "Start Date",
        "Transactions",
        "Items Sold",
        "Revenue"
      ],
      timeSeriesRows
    )}

    <h3 class="bi-section-title">
      Branch Revenue Comparison
    </h3>

    <div class="bi-chart-panel">

      ${renderBIBranchChart(data.branches)}

      <p class="bi-small-note">
        Branch comparison follows the currently selected date
        range and data-origin filter.
      </p>

    </div>

    <h3 class="bi-section-title">
      Yearly Sales Performance
    </h3>

    ${biMakeTable(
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
      Monthly Sales Performance
    </h3>

    ${biMakeTable(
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
      Branch Performance Details
    </h3>

    ${biMakeTable(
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

    ${biMakeTable(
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

    ${biMakeTable(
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
      Data source: central E-TechMart BI database.
      All Eligible Data includes branch_sync and synthetic records.
      Manual records can be selected separately.
      Cost, gross profit, and profit margin remain N/A when
      verified cost information is unavailable.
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
      biCurrentSection = "overview";
      stopBIRealtime();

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
