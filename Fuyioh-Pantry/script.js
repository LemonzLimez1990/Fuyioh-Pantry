/* =========================================
   FUYIOH PANTRY
   HELL'S KITCHEN: INVENTORY INFERNO
   Data Structures and Algorithms Application
========================================= */

const $ = id => document.getElementById(id);

const PAGE_SIZE = 10;
const CSV_PATH = "data/ingredients.csv";
const STORAGE_KEY = "fuyioh_pantry_state";
const SESSION_KEY = "fuyioh_csv_session";

let ingredients = [];
let filteredIngredients = [];
let stockFiltered = [];
let currentPage = 1;
let stockPage = 1;
let historyPage = 1;
let selectedIngredient = null;

let linkedList = null;
let undoStack = [];
let orderQueue = [];
let completedOrders = [];

let sortData = [];
let animationSkip = false;
let activeAnimation = false;

const STORY_INGREDIENTS = [
  { name: "Jasmine Rice", category: "Rice and Grains", unit: "kg" },
  { name: "Eggs", category: "Dairy and Eggs", unit: "pcs" },
  { name: "Chinese Sausage", category: "Meat", unit: "pcs" },
  { name: "Garlic", category: "Vegetables", unit: "kg" },
  { name: "Shallots", category: "Vegetables", unit: "kg" },
  { name: "Pork Lard", category: "Oils and Fats", unit: "kg" },
  { name: "Neutral Oil", category: "Oils and Fats", unit: "L" },
  { name: "White Pepper", category: "Spices and Seasonings", unit: "kg" },
  { name: "Soy Sauce", category: "Sauces and Condiments", unit: "L" },
  { name: "Sesame Oil", category: "Oils and Fats", unit: "L" },
  { name: "Scallions", category: "Vegetables", unit: "kg" },
  { name: "Chilies", category: "Vegetables", unit: "kg" },
  { name: "MSG", category: "Seasonings", unit: "kg" }
];

function ensureStoryIngredients() {
  const existingNames = new Set(
    ingredients.map(item => normalize(ingredientName(item)))
  );

  STORY_INGREDIENTS.forEach((storyItem, index) => {
    if (existingNames.has(normalize(storyItem.name))) return;

    ingredients.push({
      id: `STORY-${String(index + 1).padStart(2, "0")}`,
      name: storyItem.name,
      category: storyItem.category,
      quantity: 0,
      unit: storyItem.unit,
      price: 0,
      source: "Storyboard demo ingredient"
    });

    existingNames.add(normalize(storyItem.name));
  });
}
/* -----------------------------------------
   HELPERS
----------------------------------------- */

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

function normalize(value) {
  return String(value ?? "").trim().toLowerCase().replace(/\s+/g, " ");
}

function number(value, fallback = 0) {
  const parsed = Number(String(value ?? "").replace(/[₱,$\s]/g, ""));
  return Number.isFinite(parsed) ? parsed : fallback;
}

function money(value) {
  const parsed = number(value, NaN);
  return Number.isFinite(parsed) ? `₱${parsed.toFixed(2)}` : escapeHTML(value || "—");
}

function setText(id, value) {
  const element = $(id);
  if (element) element.textContent = value;
}

function setHTML(id, value) {
  const element = $(id);
  if (element) element.innerHTML = value;
}

function showNotice(id, message, error = false) {
  setHTML(id, `<div class="${error ? "error-message" : "success-message"}">${message}</div>`);
}

function setCSVStatus(message, status = "") {
  const element = $("csvStatus");
  if (!element) return;
  element.textContent = message;
  element.className = `csv-status ${status}`;
}

function ingredientName(item) {
  return item.name ?? item.ingredient ?? item.ingredientName ?? item.product ?? "Unnamed ingredient";
}

function ingredientCategory(item) {
  return item.category ?? item.Category ?? item.type ?? "Uncategorized";
}

function ingredientQuantity(item) {
  return number(item.quantity ?? item.stock ?? item.qty, 0);
}

function ingredientUnit(item) {
  return item.unit ?? item.measurement ?? item.unitOfMeasure ?? "pcs";
}

function ingredientPrice(item) {
  return item.price ?? item.cost ?? item.unitPrice ?? "";
}

function setQuantity(item, value) {
  item.quantity = Number(value);
}

function makeId() {
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

/* -----------------------------------------
   CSV PARSER
----------------------------------------- */

function parseCSV(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    const next = text[i + 1];

    if (char === '"' && quoted && next === '"') {
      cell += '"';
      i++;
    } else if (char === '"') {
      quoted = !quoted;
    } else if (char === "," && !quoted) {
      row.push(cell.trim());
      cell = "";
    } else if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && next === "\n") i++;
      row.push(cell.trim());

      if (row.some(value => value !== "")) rows.push(row);

      row = [];
      cell = "";
    } else {
      cell += char;
    }
  }

  row.push(cell.trim());
  if (row.some(value => value !== "")) rows.push(row);

  if (rows.length < 2) return [];

  const headers = rows[0].map(header =>
    header.replace(/^\uFEFF/, "").trim()
  );

  return rows.slice(1).map((values, index) => {
    const item = {};

    headers.forEach((header, column) => {
      item[header] = values[column] ?? "";
    });

    const normalized = {};
    Object.entries(item).forEach(([key, value]) => {
      normalized[normalize(key).replace(/[^a-z0-9]/g, "")] = value;
    });

    const get = (...keys) => {
      for (const key of keys) {
        if (normalized[key] !== undefined) return normalized[key];
      }
      return "";
    };

    return {
      id: get("id", "ingredientid", "productid", "itemid") || String(index + 1),
      name: get("name", "ingredient", "ingredientname", "product", "productname", "itemname"),
      category: get("category", "ingredientcategory", "type"),
      quantity: number(get("quantity", "stock", "qty", "currentstock")),
      unit: get("unit", "measurement", "unitofmeasure"),
      price: get("price", "cost", "unitprice")
    };
  }).filter(item => item.name);
}

/* -----------------------------------------
   DATA STRUCTURES
----------------------------------------- */

class ListNode {
  constructor(change) {
    this.change = change;
    this.next = null;
  }
}

class StockLinkedList {
  constructor() {
    this.head = null;
    this.tail = null;
    this.length = 0;
  }

  append(change) {
    const node = new ListNode(change);

    if (!this.head) {
      this.head = node;
      this.tail = node;
    } else {
      this.tail.next = node;
      this.tail = node;
    }

    this.length++;
  }

  removeById(id) {
    let current = this.head;
    let previous = null;

    while (current) {
      if (current.change.id === id) {
        if (previous) previous.next = current.next;
        else this.head = current.next;

        if (current === this.tail) this.tail = previous;

        this.length--;
        return true;
      }

      previous = current;
      current = current.next;
    }

    return false;
  }

  toArray() {
    const result = [];
    let current = this.head;

    while (current) {
      result.push(current.change);
      current = current.next;
    }

    return result;
  }

  rebuild(changes) {
    this.head = null;
    this.tail = null;
    this.length = 0;
    changes.forEach(change => this.append(change));
  }
}

class Stack {
  constructor() {
    this.items = [];
  }

  push(item) {
    this.items.push(item);
  }

  pop() {
    return this.items.pop();
  }

  peek() {
    return this.items[this.items.length - 1];
  }

  isEmpty() {
    return this.items.length === 0;
  }

  size() {
    return this.items.length;
  }
}

class Queue {
  constructor(items = []) {
    this.items = [...items];
  }

  enqueue(item) {
    this.items.push(item);
  }

  dequeue() {
    return this.items.shift();
  }

  front() {
    return this.items[0];
  }

  size() {
    return this.items.length;
  }

  isEmpty() {
    return this.items.length === 0;
  }
}

linkedList = new StockLinkedList();
undoStack = new Stack();

/* -----------------------------------------
   PERSISTENCE
----------------------------------------- */

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      ingredients,
      changes: linkedList.toArray(),
      undo: undoStack.items,
      queue: orderQueue,
      completed: completedOrders
    }));
  } catch (error) {
    console.warn("Could not save pantry state:", error);
  }
}

function restoreState() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
    if (!saved) return false;

    if (Array.isArray(saved.ingredients) && saved.ingredients.length) {
      ingredients = saved.ingredients;
    }

    linkedList.rebuild(Array.isArray(saved.changes) ? saved.changes : []);
    undoStack.items = Array.isArray(saved.undo) ? saved.undo : [];
    orderQueue = Array.isArray(saved.queue) ? saved.queue : [];
    completedOrders = Array.isArray(saved.completed) ? saved.completed : [];

    return ingredients.length > 0;
  } catch (error) {
    console.warn("Saved pantry data could not be restored:", error);
    return false;
  }
}

function restoreSessionCSV() {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return false;

    const sessionData = JSON.parse(raw);
    if (!Array.isArray(sessionData) || !sessionData.length) return false;

    ingredients = sessionData;
    return true;
  } catch {
    return false;
  }
}

/* -----------------------------------------
   INITIAL CSV LOADING
----------------------------------------- */

async function loadDefaultCSV() {
  setCSVStatus("LOADING CSV...", "loading");

  try {
    const response = await fetch(CSV_PATH);

    if (!response.ok) {
      throw new Error("Could not find data/ingredients.csv");
    }

    const text = await response.text();
    const parsed = parseCSV(text);

    if (!parsed.length) throw new Error("The CSV file has no valid ingredient records.");

    ingredients = parsed;
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(parsed));

    const existing = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");

    if (existing && Array.isArray(existing.changes)) {
      linkedList.rebuild(existing.changes);
      undoStack.items = existing.undo || [];
      orderQueue = existing.queue || [];
      completedOrders = existing.completed || [];

      // Retain previously saved quantities for matching ingredients.
      const savedById = new Map(
        (existing.ingredients || []).map(item => [String(item.id), item])
      );

      ingredients.forEach(item => {
        const saved = savedById.get(String(item.id));
        if (saved) item.quantity = saved.quantity;
      });
    }

    saveState();
    finishLoading();
  } catch (error) {
    console.error(error);
    setCSVStatus("CSV NOT LOADED", "error");
    setText("dashboardCsvMessage", "Use Load CSV to select your ingredients file.");
  }
}

function loadFromFile(file) {
  if (!file) return;

  const reader = new FileReader();

  reader.onload = () => {
    try {
      const parsed = parseCSV(reader.result);

      if (!parsed.length) throw new Error("No valid ingredient rows were found.");

      ingredients = parsed;
      sessionStorage.setItem(SESSION_KEY, JSON.stringify(parsed));

      linkedList = new StockLinkedList();
      undoStack = new Stack();
      orderQueue = [];
      completedOrders = [];

      saveState();
      finishLoading();
    } catch (error) {
      setCSVStatus("INVALID CSV", "error");
      alert(error.message);
    }
  };

  reader.onerror = () => {
    setCSVStatus("FILE ERROR", "error");
    alert("The selected CSV file could not be read.");
  };

  reader.readAsText(file);
}

function finishLoading() {
  ensureStoryIngredients();

  // Keep the CSV records and storyboard additions available
  // during this browser session.
  sessionStorage.setItem(SESSION_KEY, JSON.stringify(ingredients));

  setCSVStatus(
    `${ingredients.length.toLocaleString()} RECORDS LOADED`,
    "success"
  );

  setText(
    "dashboardCsvMessage",
    `${ingredients.length.toLocaleString()} ingredient records loaded, including storyboard demo ingredients.`
  );

  setText("dashboardRecordCount", ingredients.length.toLocaleString());

  populateCategorySelects();
  renderAll();
}

/* -----------------------------------------
   NAVIGATION AND SIDEBAR
----------------------------------------- */

function showPage(pageName) {
  document.querySelectorAll(".page").forEach(page => page.classList.add("hidden"));

  const page = $(`${pageName}Page`);
  if (page) page.classList.remove("hidden");

  document.querySelectorAll(".nav-link").forEach(button => {
    button.classList.toggle("active", button.dataset.page === pageName);
  });

  if (window.innerWidth <= 760) {
    document.body.classList.add("sidebar-collapsed");
  }
}

function setupNavigation() {
  document.querySelectorAll("[data-page]").forEach(button => {
    button.addEventListener("click", event => {
      event.preventDefault();
      showPage(button.dataset.page);
    });
  });

  $("sidebarToggle")?.addEventListener("click", () => {
    document.body.classList.toggle("sidebar-collapsed");
  });

  if (window.innerWidth <= 760) {
    document.body.classList.add("sidebar-collapsed");
  }
}

/* -----------------------------------------
   CATEGORY FILTERS AND DASHBOARD
----------------------------------------- */

function populateCategorySelects() {
  const categories = [...new Set(ingredients.map(ingredientCategory))]
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b));

  ["categoryFilter", "stockCategory", "sortCategory"].forEach(id => {
    const select = $(id);
    if (!select) return;

    const oldValue = select.value;
    const firstLabel = id === "sortCategory" ? "Select a category first" : "All Categories";

    select.innerHTML = `<option value="">${firstLabel}</option>` +
      categories.map(category =>
        `<option value="${escapeHTML(category)}">${escapeHTML(category)}</option>`
      ).join("");

    if (categories.includes(oldValue)) select.value = oldValue;
  });
}

function renderDashboard() {
  const categories = new Set(ingredients.map(ingredientCategory));

  setText("totalIngredients", ingredients.length.toLocaleString());
  setText("totalCategories", categories.size);
  setText("lowStockCount", ingredients.filter(item => ingredientQuantity(item) <= 10).length);
  setText("waitingOrderCount", orderQueue.length);
  setText("dashboardDate", new Date().toLocaleDateString(undefined, {
    weekday: "long", month: "long", day: "numeric", year: "numeric"
  }));

  const counts = {};
  ingredients.forEach(item => {
    const category = ingredientCategory(item);
    counts[category] = (counts[category] || 0) + 1;
  });

  const entries = Object.entries(counts).sort((a, b) => a[0].localeCompare(b[0]));

  setHTML("categoryGrid", entries.map(([category, count]) => `
    <article class="category-card">
      <strong>${escapeHTML(category)}</strong>
      <span>${count.toLocaleString()} ingredients</span>
    </article>
  `).join("") || `<div class="empty-state">Load your CSV to see categories.</div>`);
}

/* -----------------------------------------
   INVENTORY ARRAY AND STRING SEARCH
----------------------------------------- */

function applyInventoryFilters() {
  const query = normalize($("searchInput")?.value);
  const category = $("categoryFilter")?.value || "";
  const sort = $("inventorySort")?.value || "default";

  filteredIngredients = ingredients.filter(item => {
    const nameMatches = normalize(ingredientName(item)).includes(query);
    const categoryMatches = !category || ingredientCategory(item) === category;
    return nameMatches && categoryMatches;
  });

  if (sort === "name") {
    filteredIngredients.sort((a, b) => ingredientName(a).localeCompare(ingredientName(b)));
  } else if (sort === "quantity") {
    filteredIngredients.sort((a, b) => ingredientQuantity(a) - ingredientQuantity(b));
  } else if (sort === "unit") {
    filteredIngredients.sort((a, b) => ingredientUnit(a).localeCompare(ingredientUnit(b)));
  } else if (sort === "price") {
    filteredIngredients.sort((a, b) => number(ingredientPrice(a)) - number(ingredientPrice(b)));
  }

  currentPage = 1;
  renderInventoryTable();
}

function renderInventoryTable() {
  const totalPages = Math.ceil(filteredIngredients.length / PAGE_SIZE);
  const start = (currentPage - 1) * PAGE_SIZE;
  const pageItems = filteredIngredients.slice(start, start + PAGE_SIZE);

  setText("inventoryResultCount", `${filteredIngredients.length.toLocaleString()} ingredients`);

  setHTML("inventoryBody", pageItems.length ? pageItems.map(item => `
    <tr data-ingredient-id="${escapeHTML(item.id)}" class="clickable-row">
      <td>${escapeHTML(item.id)}</td>
      <td><strong>${escapeHTML(ingredientName(item))}</strong></td>
      <td>${escapeHTML(ingredientCategory(item))}</td>
      <td>${ingredientQuantity(item)}</td>
      <td>${escapeHTML(ingredientUnit(item))}</td>
      <td>${money(ingredientPrice(item))}</td>
    </tr>
  `).join("") : `<tr><td colspan="6" class="empty-cell">No matching ingredients found.</td></tr>`);

  setText("pageInfo", `Page ${totalPages ? currentPage : 0} of ${totalPages}`);
  $("prevPage").disabled = currentPage <= 1;
  $("nextPage").disabled = currentPage >= totalPages;

  $("inventoryBody")?.querySelectorAll("[data-ingredient-id]").forEach(row => {
    row.addEventListener("click", () => openIngredientModal(row.dataset.ingredientId));
  });
}

/* -----------------------------------------
   STOCK MANAGEMENT
----------------------------------------- */

function applyStockFilters() {
  const query = normalize($("stockSearch")?.value);
  const category = $("stockCategory")?.value || "";

  stockFiltered = ingredients.filter(item =>
    normalize(ingredientName(item)).includes(query) &&
    (!category || ingredientCategory(item) === category)
  );

  stockPage = 1;
  renderStockTable();
}

function renderStockTable() {
  const pages = Math.ceil(stockFiltered.length / PAGE_SIZE);
  const start = (stockPage - 1) * PAGE_SIZE;
  const visible = stockFiltered.slice(start, start + PAGE_SIZE);

  setText("stockRecordCount", ingredients.length.toLocaleString());
  setText("stockChangeCount", linkedList.length);
  setText("stockLowCount", ingredients.filter(item => ingredientQuantity(item) <= 10).length);

  setHTML("stockBody", visible.length ? visible.map(item => {
    const quantity = ingredientQuantity(item);
    const status = quantity <= 10 ? "LOW STOCK" : "IN STOCK";

    return `
      <tr>
        <td><strong>${escapeHTML(ingredientName(item))}</strong></td>
        <td>${escapeHTML(ingredientCategory(item))}</td>
        <td>${quantity}</td>
        <td>${escapeHTML(ingredientUnit(item))}</td>
        <td class="${quantity <= 10 ? "stock-low" : "stock-good"}">${status}</td>
        <td><button class="stock-action" data-manage-id="${escapeHTML(item.id)}">Manage</button></td>
      </tr>
    `;
  }).join("") : `<tr><td colspan="6" class="empty-cell">No matching ingredients.</td></tr>`);

  setText("stockPageInfo", `Page ${pages ? stockPage : 0} of ${pages}`);
  $("stockPrevPage").disabled = stockPage <= 1;
  $("stockNextPage").disabled = stockPage >= pages;

  document.querySelectorAll("[data-manage-id]").forEach(button => {
    button.addEventListener("click", () => openIngredientModal(button.dataset.manageId));
  });

  renderLinkedList();
}

function openIngredientModal(id) {
  selectedIngredient = ingredients.find(item => String(item.id) === String(id));
  if (!selectedIngredient) return;

  setText("modalIngredientName", ingredientName(selectedIngredient));
  setText("modalIngredientMeta", `${ingredientCategory(selectedIngredient)} · ${ingredientUnit(selectedIngredient)}`);
  setText("modalCurrentStock", `${ingredientQuantity(selectedIngredient)} ${ingredientUnit(selectedIngredient)}`);
  $("stockAmount").value = 1;
  $("ingredientModal").classList.remove("hidden");
}

function closeIngredientModal() {
  $("ingredientModal")?.classList.add("hidden");
  selectedIngredient = null;
}

function changeStock(direction) {
  if (!selectedIngredient) return;

  const amount = number($("stockAmount")?.value, 0);

  if (amount <= 0) {
    alert("Enter a quantity greater than zero.");
    return;
  }

  const oldQuantity = ingredientQuantity(selectedIngredient);
  const newQuantity = oldQuantity + amount * direction;

  if (newQuantity < 0) {
    alert("There is not enough stock to remove that amount.");
    return;
  }

  const change = {
    id: makeId(),
    ingredientId: selectedIngredient.id,
    name: ingredientName(selectedIngredient),
    type: direction > 0 ? "Stock Added" : "Stock Removed",
    amount,
    oldQuantity,
    newQuantity,
    unit: ingredientUnit(selectedIngredient),
    timestamp: new Date().toISOString()
  };

  setQuantity(selectedIngredient, newQuantity);

  linkedList.append(change);
  undoStack.push(change);

  saveState();
  renderAll();
  openIngredientModal(selectedIngredient.id);
}

/* -----------------------------------------
   LINKED LIST VISUALIZATION
----------------------------------------- */

function renderLinkedList() {
  const changes = linkedList.toArray();
  const recent = changes.slice(-8);

  if (!recent.length) {
    setHTML("linkedListView", `<span class="empty-state">No stock changes yet.</span>`);
    return;
  }

  setHTML("linkedListView", recent.map((change, index) => `
    <div class="linked-node">
      <span class="tag">NODE ${index + 1}</span>
      <strong>${escapeHTML(change.name)}</strong>
      <span>${escapeHTML(change.type)}</span>
      <span>${change.oldQuantity} → ${change.newQuantity} ${escapeHTML(change.unit)}</span>
      ${index < recent.length - 1 ? `<span class="node-arrow">→</span>` : `<span class="tag">NULL</span>`}
    </div>
  `).join(""));
}

/* -----------------------------------------
   STACK AND CHANGE HISTORY
----------------------------------------- */

function renderHistory() {
  const changes = linkedList.toArray().slice().reverse();
  const pages = Math.ceil(changes.length / PAGE_SIZE);
  const start = (historyPage - 1) * PAGE_SIZE;
  const visible = changes.slice(start, start + PAGE_SIZE);

  setHTML("historyList", visible.length ? visible.map(change => `
    <article class="history-item">
      <div>
        <strong>${escapeHTML(change.name)} · ${escapeHTML(change.type)}</strong>
        <small>${change.oldQuantity} → ${change.newQuantity} ${escapeHTML(change.unit)} · ${new Date(change.timestamp).toLocaleString()}</small>
      </div>
      <span class="tag">${change.amount} ${escapeHTML(change.unit)}</span>
    </article>
  `).join("") : `<div class="empty-state">No stock changes have been recorded.</div>`);

  setText("historyPageInfo", `Page ${pages ? historyPage : 0} of ${pages}`);
  $("historyPrevPage").disabled = historyPage <= 1;
  $("historyNextPage").disabled = historyPage >= pages;

  const stackItems = undoStack.items.slice().reverse();

  setHTML("stackView", stackItems.length ? stackItems.slice(0, 8).map((change, index) => `
    <div class="stack-node">
      <strong>${index === 0 ? "TOP → " : ""}${escapeHTML(change.name)}</strong>
      <span> · ${escapeHTML(change.type)}</span>
    </div>
  `).join("") : `<span class="empty-state">The stack is empty.</span>`);

  $("undoBtn").disabled = undoStack.isEmpty();
}

function undoLastChange() {
  const change = undoStack.pop();

  if (!change) {
    alert("There are no stock changes to undo.");
    return;
  }

  const item = ingredients.find(entry =>
    String(entry.id) === String(change.ingredientId)
  );

  if (item) setQuantity(item, change.oldQuantity);

  linkedList.removeById(change.id);

  historyPage = 1;
  saveState();
  renderAll();
}

/* -----------------------------------------
   PREDEFINED KITCHEN ORDER QUEUE
----------------------------------------- */

const initialTickets = [
  {
    id: "K-001", table: "Table 04", customer: "Walk-in 01",
    items: [{ name: "Egg Fried Rice", qty: 2 }, { name: "Spring Rolls", qty: 1 }, { name: "Iced Tea", qty: 2 }]
  },
  {
    id: "K-002", table: "Table 02", customer: "Walk-in 02",
    items: [{ name: "Chicken Adobo", qty: 1 }, { name: "Garlic Rice", qty: 2 }, { name: "Calamansi Juice", qty: 1 }]
  },
  {
    id: "K-003", table: "Table 07", customer: "Walk-in 03",
    items: [{ name: "Pork Sisig", qty: 2 }, { name: "Steamed Vegetables", qty: 1 }, { name: "Leche Flan", qty: 2 }]
  },
  {
    id: "K-004", table: "Table 01", customer: "Walk-in 04",
    items: [{ name: "Beef Tapa", qty: 1 }, { name: "Fried Egg", qty: 1 }, { name: "Hot Coffee", qty: 2 }]
  },
  {
    id: "K-005", table: "Table 06", customer: "Walk-in 05",
    items: [{ name: "Sweet and Sour Fish", qty: 2 }, { name: "Plain Rice", qty: 2 }, { name: "Mango Float", qty: 1 }]
  },
  {
    id: "K-006", table: "Table 03", customer: "Walk-in 06",
    items: [{ name: "Pancit Canton", qty: 2 }, { name: "Lumpiang Shanghai", qty: 1 }, { name: "Soda", qty: 2 }]
  },
  {
    id: "K-007", table: "Table 09", customer: "Walk-in 07",
    items: [{ name: "Crispy Chicken", qty: 2 }, { name: "Mashed Potato", qty: 2 }, { name: "Chocolate Cake", qty: 1 }]
  },
  {
    id: "K-008", table: "Table 05", customer: "Walk-in 08",
    items: [{ name: "Beef Kare-Kare", qty: 1 }, { name: "Garlic Rice", qty: 2 }, { name: "Buko Juice", qty: 2 }]
  },
  {
    id: "K-009", table: "Table 08", customer: "Walk-in 09",
    items: [{ name: "Pork BBQ", qty: 3 }, { name: "Atchara", qty: 2 }, { name: "Halo-Halo", qty: 1 }]
  },
  {
    id: "K-010", table: "Table 10", customer: "Walk-in 10",
    items: [{ name: "Fried Chicken", qty: 1 }, { name: "Coleslaw", qty: 1 }, { name: "Iced Tea", qty: 2 }]
  }
];

function initializeQueue() {
  if (!orderQueue.length && !completedOrders.length) {
    orderQueue = initialTickets.map(ticket => structuredClone(ticket));
  }
}

function renderQueue() {
  const queue = new Queue(orderQueue);

  setText("queueWaiting", queue.size());
  setText("queueCompleted", completedOrders.length);
  setText("queueNext", queue.front()?.id || "—");

  setHTML("queueView", orderQueue.length ? orderQueue.map((ticket, index) => `
    <article class="queue-ticket">
      <div>
        <span class="ticket-number">${escapeHTML(ticket.id)}</span>
        <small>${escapeHTML(ticket.table)}</small>
      </div>
      <div>
        <strong>${escapeHTML(ticket.customer || "Kitchen order")}</strong>
        <ul class="ticket-items">
          ${ticket.items.map(item => `<li>${item.qty} × ${escapeHTML(item.name)}</li>`).join("")}
        </ul>
      </div>
      <span class="tag">${index === 0 ? "NEXT UP" : `QUEUE ${index + 1}`}</span>
    </article>
  `).join("") : `<div class="empty-state">All orders have been served. The queue is empty.</div>`);

  setHTML("completedOrders", completedOrders.length
    ? completedOrders.slice().reverse().map(ticket =>
        `<span class="completed-chip">✓ ${escapeHTML(ticket.id)} · ${escapeHTML(ticket.table)}</span>`
      ).join("")
    : `<span class="muted">No completed orders yet.</span>`);

  $("completeOrderBtn").disabled = queue.isEmpty();
}

function completeFirstOrder() {
  const queue = new Queue(orderQueue);
  const completed = queue.dequeue();

  if (!completed) return;

  orderQueue = queue.items;
  completed.servedAt = new Date().toISOString();
  completedOrders.push(completed);

  saveState();
  renderAll();
}

/* -----------------------------------------
   LINEAR SEARCH AND BINARY SEARCH
----------------------------------------- */

function renderLinearProgress(items, currentIndex, foundIndex = -1) {
  const container = $("linearSearchVisual");
  if (!container) return;

  const total = items.length;
  const shown = new Set();

  for (let i = 0; i < Math.min(3, total); i++) shown.add(i);
  for (let i = Math.max(0, total - 3); i < total; i++) shown.add(i);
  if (currentIndex >= 0) shown.add(currentIndex);
  if (foundIndex >= 0) shown.add(foundIndex);

  const indexes = [...shown].sort((a, b) => a - b);
  let html = "";
  let previous = -1;

  indexes.forEach(index => {
    if (previous !== -1 && index - previous > 1) {
      html += `<div class="search-row"><span>…</span><span>${index - previous - 1} records skipped from view</span></div>`;
    }

    let className = "search-row";
    if (index === currentIndex) className += " active";
    if (index === foundIndex) className += " found";

    html += `
      <div class="${className}">
        <span>${index + 1}. ${escapeHTML(ingredientName(items[index]))}</span>
        <span>${index === foundIndex ? "FOUND ✓" : index === currentIndex ? "CHECKING..." : ""}</span>
      </div>
    `;

    previous = index;
  });

  container.innerHTML = html;
}

async function animatedLinearSearch(items, target) {
  const wanted = normalize(target);
  let comparisons = 0;

  for (let i = 0; i < items.length; i++) {
    if (animationSkip) break;

    comparisons++;
    renderLinearProgress(items, i);

    if (normalize(ingredientName(items[i])) === wanted) {
      renderLinearProgress(items, i, i);
      return { found: true, index: i, comparisons };
    }

    await sleep(1000);
  }

  if (animationSkip) {
    return { found: false, index: -1, comparisons, skipped: true };
  }

  return { found: false, index: -1, comparisons };
}

async function animatedBinarySearch(items, target) {
  const sorted = [...items].sort((a, b) =>
    ingredientName(a).localeCompare(ingredientName(b))
  );

  const wanted = normalize(target);
  let low = 0;
  let high = sorted.length - 1;
  let comparisons = 0;
  const steps = $("binarySteps");

  while (low <= high) {
    if (animationSkip) break;

    const mid = Math.floor((low + high) / 2);
    const current = normalize(ingredientName(sorted[mid]));
    comparisons++;

    if (steps) {
      const remaining = sorted.slice(low, high + 1);

      steps.innerHTML = `
        <div class="step-row active"><strong>LOW:</strong> ${low + 1} · <strong>MID:</strong> ${mid + 1} · <strong>HIGH:</strong> ${high + 1}</div>
        <div class="step-row"><strong>Checking:</strong> ${escapeHTML(ingredientName(sorted[mid]))}</div>
        <div class="step-row"><strong>Remaining range:</strong> ${remaining.length} records</div>
      `;

      await sleep(1000);
    }

    if (current === wanted) {
      if (steps) {
        steps.innerHTML += `<div class="step-row found"><strong>FOUND:</strong> ${escapeHTML(ingredientName(sorted[mid]))}</div>`;
      }

      return { found: true, index: mid, comparisons };
    }

    if (current < wanted) low = mid + 1;
    else high = mid - 1;
  }

  return {
    found: false,
    index: -1,
    comparisons,
    skipped: animationSkip
  };
}

async function runSearchComparison() {
  if (!ingredients.length) {
    alert("Load the CSV first.");
    return;
  }

  const target = $("labSearchInput").value.trim();

  if (!target) {
    alert("Enter an ingredient name first.");
    return;
  }

  if (activeAnimation) return;

  activeAnimation = true;
  animationSkip = false;
  $("runBothSearches").disabled = true;
  $("skipSearchBtn").disabled = false;

  setText("linearComparisons", "...");
  setText("binaryComparisons", "...");
  setText("linearLabResult", "Linear Search is checking the array...");
  setText("binaryLabResult", "Binary Search is preparing an alphabetically sorted copy...");
  setHTML("linearSearchVisual", "");
  setHTML("binarySteps", "");

  const [linear, binary] = await Promise.all([
    animatedLinearSearch(ingredients, target),
    animatedBinarySearch(ingredients, target)
  ]);

  setText("linearComparisons", linear.comparisons);
  setText("binaryComparisons", binary.comparisons);

  setText("linearLabResult",
    linear.found ? `Found "${target}" at array position ${linear.index + 1}.` :
      linear.skipped ? "Animation skipped before the search finished." : `"${target}" was not found.`
  );

  setText("binaryLabResult",
    binary.found ? `Found "${target}" in the sorted array at position ${binary.index + 1}.` :
      binary.skipped ? "Animation skipped before the search finished." : `"${target}" was not found.`
  );

  $("runBothSearches").disabled = false;
  $("skipSearchBtn").disabled = true;
  activeAnimation = false;
}

/* -----------------------------------------
   BUBBLE SORT ANIMATION
----------------------------------------- */

function renderSortBars(
  containerId,
  items,
  activeA = -1,
  activeB = -1,
  sorted = false
) {
  const container = $(containerId);
  if (!container) return;

  container.innerHTML = items.map((item, index) => {
    let className = "sort-bar";

    if (sorted) {
      className += " sorted";
    } else if (index === activeA || index === activeB) {
      className += " active";
    }

    return `
      <div class="${className}"
           title="${escapeHTML(ingredientName(item))}">
        ${escapeHTML(ingredientName(item))}
      </div>
    `;
  }).join("");
}

async function bubbleSortAnimated(input) {
  const array = [...input];
  let comparisons = 0;
  let swaps = 0;

  animationSkip = false;

  for (let i = 0; i < array.length - 1; i++) {
    let swapped = false;

    for (let j = 0; j < array.length - i - 1; j++) {
      if (animationSkip) break;

      comparisons++;
      renderSortBars("bubbleVisual", array, j, j + 1, i);

      if (ingredientName(array[j]).localeCompare(ingredientName(array[j + 1])) > 0) {
        [array[j], array[j + 1]] = [array[j + 1], array[j]];
        swaps++;
        swapped = true;
      }

      if (array.length <= 40) await sleep(65);
      else if (comparisons % 20 === 0) await sleep(15);
    }

    if (animationSkip || !swapped) break;
  }

  renderSortBars("bubbleVisual", array, -1, -1, true);
  setText("bubbleMetrics", `${comparisons.toLocaleString()} comparisons · ${swaps.toLocaleString()} swaps`);
  return array;
}

/* -----------------------------------------
   MERGE SORT ANIMATION
----------------------------------------- */

async function mergeSortAnimated(input) {
  let comparisons = 0;
  let mergeSteps = 0;

  animationSkip = false;
  const originalItems = [...input];
  async function mergeSort(array, depth = 0) {
    if (array.length <= 1) return array;

    const middle = Math.floor(array.length / 2);
    const left = array.slice(0, middle);
    const right = array.slice(middle);

    mergeSteps++;

    setText("sortStatus",
      `Merge Sort: dividing ${array.length} items into ${left.length} and ${right.length}...`
    );

    renderSortBars("mergeVisual", originalItems);


    if (!animationSkip) await sleep(220);

    const sortedLeft = await mergeSort(left, depth + 1);
    const sortedRight = await mergeSort(right, depth + 1);

    const merged = [];
    let i = 0;
    let j = 0;

    while (i < sortedLeft.length && j < sortedRight.length) {
      if (animationSkip) {
        return [...sortedLeft, ...sortedRight].sort((a, b) =>
          ingredientName(a).localeCompare(ingredientName(b))
        );
      }

      comparisons++;

      if (ingredientName(sortedLeft[i]).localeCompare(ingredientName(sortedRight[j])) <= 0) {
        merged.push(sortedLeft[i++]);
      } else {
        merged.push(sortedRight[j++]);
      }
    }

    while (i < sortedLeft.length) merged.push(sortedLeft[i++]);
    while (j < sortedRight.length) merged.push(sortedRight[j++]);

    setText("sortStatus", `Merge Sort: merging ${merged.length} sorted items...`);

    if (!animationSkip) await sleep(140);

    return merged;
  }

  const result = await mergeSort([...input]);

  renderSortBars("mergeVisual", result, -1, -1, true);
  setText("mergeMetrics", `${comparisons.toLocaleString()} comparisons · ${mergeSteps.toLocaleString()} divide steps`);

  return result;
}

function prepareSort() {
  const category = $("sortCategory").value;

  if (!category) {
    alert("Choose a category before sorting.");
    return;
  }

  sortData = ingredients
    .filter(item => ingredientCategory(item) === category)
    .sort(() => Math.random() - 0.5);

  if (!sortData.length) {
    alert("There are no ingredients in that category.");
    return;
  }

  renderSortBars("bubbleVisual", sortData);
  renderSortBars("mergeVisual", sortData);

  setText("sortStatus", `${sortData.length} ${category} records loaded in a randomized order.`);
  setText("sortExplanation", "The list is intentionally shuffled so you can observe the sorting algorithms arranging it alphabetically.");

  $("bubbleSortBtn").disabled = false;
  $("mergeSortBtn").disabled = false;
}

async function runBubbleSort() {
  if (!sortData.length || activeAnimation) return;

  activeAnimation = true;
  $("bubbleSortBtn").disabled = true;
  $("mergeSortBtn").disabled = true;
  $("skipSortBtn").disabled = false;

  const sorted = await bubbleSortAnimated(sortData);

  setText("sortStatus", `Bubble Sort finished. ${sorted.length} records are now alphabetically arranged.`);
  $("bubbleSortBtn").disabled = false;
  $("mergeSortBtn").disabled = false;
  $("skipSortBtn").disabled = true;
  activeAnimation = false;
}

async function runMergeSort() {
  if (!sortData.length || activeAnimation) return;

  activeAnimation = true;
  $("bubbleSortBtn").disabled = true;
  $("mergeSortBtn").disabled = true;
  $("skipSortBtn").disabled = false;

  const sorted = await mergeSortAnimated(sortData);

  setText("sortStatus", `Merge Sort finished. ${sorted.length} records are now alphabetically arranged.`);
  $("bubbleSortBtn").disabled = false;
  $("mergeSortBtn").disabled = false;
  $("skipSortBtn").disabled = true;
  activeAnimation = false;
}

/* -----------------------------------------
   SPEED TEST
----------------------------------------- */

function buildBenchmarkData(size) {
  if (!ingredients.length) return [];

  if (size <= ingredients.length) {
    return [...ingredients].slice(0, size).sort((a, b) =>
      ingredientName(a).localeCompare(ingredientName(b))
    );
  }

  const result = [];

  for (let i = 0; i < size; i++) {
    const original = ingredients[i % ingredients.length];

    result.push({
      ...original,
      id: `BENCH-${i + 1}`,
      name: `${ingredientName(original)} ${String(i + 1).padStart(6, "0")}`
    });
  }

  return result.sort((a, b) => ingredientName(a).localeCompare(ingredientName(b)));
}

function measureLinear(items, target) {
  const start = performance.now();
  let comparisons = 0;
  let found = false;

  for (const item of items) {
    comparisons++;

    if (normalize(ingredientName(item)) === normalize(target)) {
      found = true;
      break;
    }
  }

  return {
    comparisons,
    found,
    time: performance.now() - start
  };
}

function measureBinary(items, target) {
  const start = performance.now();
  let low = 0;
  let high = items.length - 1;
  let comparisons = 0;
  let found = false;

  while (low <= high) {
    const middle = Math.floor((low + high) / 2);
    const current = normalize(ingredientName(items[middle]));
    comparisons++;

    if (current === normalize(target)) {
      found = true;
      break;
    }

    if (current < normalize(target)) low = middle + 1;
    else high = middle - 1;
  }

  return {
    comparisons,
    found,
    time: performance.now() - start
  };
}

function runSpeedTest() {
  if (!ingredients.length) {
    alert("Load your CSV first.");
    return;
  }

  const size = Number($("speedSize").value);
  const data = buildBenchmarkData(size);

  if (!data.length) return;

  // The final alphabetic record creates a demanding linear-search case.
  const target = ingredientName(data[data.length - 1]);

  const linear = measureLinear(data, target);
  const binary = measureBinary(data, target);

  setText("speedLinearTime", `${linear.time.toFixed(4)} ms`);
  setText("speedBinaryTime", `${binary.time.toFixed(4)} ms`);
  setText("speedLinearChecks", `Comparisons: ${linear.comparisons.toLocaleString()}`);
  setText("speedBinaryChecks", `Comparisons: ${binary.comparisons.toLocaleString()}`);

  const source = size <= ingredients.length
    ? "This test used records from your loaded CSV."
    : `This test used ${size.toLocaleString()} generated benchmark records based on your CSV. These extra records are synthetic and are not additional original CSV entries.`;

  setHTML("speedExplanation", `
    <p><strong>Dataset:</strong> ${data.length.toLocaleString()} records</p>
    <p><strong>Search target:</strong> ${escapeHTML(target)}</p>
    <p><strong>Linear Search:</strong> checked ${linear.comparisons.toLocaleString()} records.</p>
    <p><strong>Binary Search:</strong> checked ${binary.comparisons.toLocaleString()} records after alphabetical sorting.</p>
    <p>${source}</p>
    <p>Linear Search has O(N) time complexity because it may inspect every record. Binary Search has O(log N) time complexity because it removes half of the remaining search range after each comparison. The comparison counts are more stable than tiny timing differences, which can vary depending on your computer.</p>
  `);
}

/* -----------------------------------------
   RECIPE CHECKLIST
----------------------------------------- */


/* -----------------------------------------
   RECIPE CHECKLIST
----------------------------------------- */

const recipeIngredients = [
  { name: "Jasmine Rice", amount: "2 cups", emoji: "🍚", scene: "Scene 1" },
  { name: "Eggs", amount: "2 pieces", emoji: "🥚", scene: "Scene 2" },
  { name: "Chinese Sausage", amount: "1 piece", emoji: "🌭", scene: "Scene 2" },
  { name: "Garlic", amount: "3 cloves", emoji: "🧄", scene: "Scene 3" },
  { name: "Pork Lard", amount: "2 tablespoons", emoji: "🥄", scene: "Scene 4" },
  { name: "Neutral Oil", amount: "1 tablespoon", emoji: "🫗", scene: "Scene 4" },
  { name: "White Pepper", amount: "To taste", emoji: "🧂", scene: "Scene 5" },
  { name: "Soy Sauce", amount: "2 tablespoons", emoji: "🥣", scene: "Scene 6" },
  { name: "Sesame Oil", amount: "1 tablespoon", emoji: "🫗", scene: "Scene 6" },
  { name: "Scallions", amount: "2 stalks", emoji: "🌿", scene: "Scene 7" },
  { name: "Chilies", amount: "1 piece", emoji: "🌶️", scene: "Scene 7" },
  { name: "Shallots", amount: "2 pieces", emoji: "🧅", scene: "Scene 8" },
  { name: "MSG", amount: "1 teaspoon - the magic ingredient!", emoji: "✨", scene: "Scene 9" }
];

// New storage key prevents the old five-item checklist
// from interfering with the updated thirteen-item checklist.
const RECIPE_STORAGE_KEY = "fuyioh_recipe_checklist_v2";

function renderChecklist() {
  const saved = JSON.parse(
    sessionStorage.getItem(RECIPE_STORAGE_KEY) || "[]"
  );

  setHTML("recipeChecklist", recipeIngredients.map((item, index) => {
    const checked = saved.includes(index);

    return `
      <label class="recipe-check-item ${checked ? "checked" : ""}">
        <input
          type="checkbox"
          data-recipe-index="${index}"
          ${checked ? "checked" : ""}
        >

        <span class="recipe-emoji">${item.emoji}</span>

        <span class="recipe-item-info">
          <strong>${item.name}</strong>
          <small>${item.amount}</small>
        </span>

        <span class="recipe-scene">${item.scene}</span>
      </label>
    `;
  }).join(""));

  document.querySelectorAll("[data-recipe-index]").forEach(input => {
    input.addEventListener("change", updateChecklist);
  });

  updateChecklist();
}

function updateChecklist() {
  const checked = [
    ...document.querySelectorAll("[data-recipe-index]:checked")
  ].map(input => Number(input.dataset.recipeIndex));

  sessionStorage.setItem(
    RECIPE_STORAGE_KEY,
    JSON.stringify(checked)
  );

  const count = checked.length;
  const total = recipeIngredients.length;
  const percentage = (count / total) * 100;

  setText("checklistCount", `${count} / ${total}`);

  $("checklistProgress").style.width = `${percentage}%`;

  $("finishRecipeBtn").disabled = count !== total;

  document.querySelectorAll(".recipe-check-item").forEach(label => {
    const checkbox = label.querySelector("input");
    label.classList.toggle("checked", checkbox.checked);
  });

  setHTML("recipeFinishMessage", "");
}

function finishRecipe() {
  const checked = document.querySelectorAll(
    "[data-recipe-index]:checked"
  );

  if (checked.length !== recipeIngredients.length) return;

  showNotice(
    "recipeFinishMessage",
    `<strong>
      Fuyioh! That's some good egg fried rice,
      you are now a certified Uncle! 🍳
      <br><br>
      All 13 ingredients collected. Inventory Inferno complete!
    </strong>`
  );
}


/* -----------------------------------------
   SOURCE CODE SHOWCASE
----------------------------------------- */

function updateSourceDisplay() {
  const source = `// ARRAY: inventory records loaded from CSV
const ingredients = parseCSV(csvText);

// STRING METHOD: partial name search
const matches = ingredients.filter(item =>
  item.name.toLowerCase().includes(searchTerm.toLowerCase())
);

// LINKED LIST: store stock changes
class StockLinkedList {
  append(change) {
    const node = new ListNode(change);
    if (!this.head) this.head = node;
    else this.tail.next = node;
    this.tail = node;
  }
}

// STACK: undo the latest stock change
undoStack.push(change);
const lastChange = undoStack.pop();

// QUEUE: process the first order received
orderQueue.enqueue(ticket);
const nextOrder = orderQueue.dequeue();

// LINEAR SEARCH: O(N)
for (const item of ingredients) {
  if (item.name === target) break;
}

// BINARY SEARCH: O(log N)
// The array must be sorted alphabetically first.

// BUBBLE SORT: O(N²)
// Compare neighboring items and swap when needed.

// MERGE SORT: O(N log N)
// Divide the list, sort each half, then merge.`;

  setText("sourceCodeDisplay", source);
}

/* -----------------------------------------
   RENDER ALL
----------------------------------------- */

function renderAll() {
  renderDashboard();
  applyInventoryFilters();
  applyStockFilters();
  renderHistory();
  renderQueue();
  renderLinkedList();
}

/* -----------------------------------------
   EVENT LISTENERS
----------------------------------------- */

function setupEvents() {
  setupNavigation();

  $("loadCsvBtn")?.addEventListener("click", () => $("csvFileInput").click());

  $("csvFileInput")?.addEventListener("change", event => {
    loadFromFile(event.target.files[0]);
    event.target.value = "";
  });

  $("searchInput")?.addEventListener("input", applyInventoryFilters);
  $("categoryFilter")?.addEventListener("change", applyInventoryFilters);
  $("inventorySort")?.addEventListener("change", applyInventoryFilters);

  document.querySelectorAll("[data-search]").forEach(button => {
    button.addEventListener("click", () => {
      $("searchInput").value = button.dataset.search;
      showPage("inventory");
      applyInventoryFilters();
    });
  });

  $("prevPage")?.addEventListener("click", () => {
    if (currentPage > 1) {
      currentPage--;
      renderInventoryTable();
    }
  });

  $("nextPage")?.addEventListener("click", () => {
    if (currentPage < Math.ceil(filteredIngredients.length / PAGE_SIZE)) {
      currentPage++;
      renderInventoryTable();
    }
  });

  $("stockSearch")?.addEventListener("input", applyStockFilters);
  $("stockCategory")?.addEventListener("change", applyStockFilters);

  $("stockPrevPage")?.addEventListener("click", () => {
    if (stockPage > 1) {
      stockPage--;
      renderStockTable();
    }
  });

  $("stockNextPage")?.addEventListener("click", () => {
    if (stockPage < Math.ceil(stockFiltered.length / PAGE_SIZE)) {
      stockPage++;
      renderStockTable();
    }
  });

  $("historyPrevPage")?.addEventListener("click", () => {
    if (historyPage > 1) {
      historyPage--;
      renderHistory();
    }
  });

  $("historyNextPage")?.addEventListener("click", () => {
    if (historyPage < Math.ceil(linkedList.length / PAGE_SIZE)) {
      historyPage++;
      renderHistory();
    }
  });

  $("closeIngredientModal")?.addEventListener("click", closeIngredientModal);

  $("ingredientModal")?.addEventListener("click", event => {
    if (event.target.id === "ingredientModal") closeIngredientModal();
  });

  $("increaseStockBtn")?.addEventListener("click", () => changeStock(1));
  $("decreaseStockBtn")?.addEventListener("click", () => changeStock(-1));
  $("undoBtn")?.addEventListener("click", undoLastChange);

  $("completeOrderBtn")?.addEventListener("click", completeFirstOrder);

  $("runBothSearches")?.addEventListener("click", runSearchComparison);
  $("skipSearchBtn")?.addEventListener("click", () => {
    animationSkip = true;
  });

  $("prepareSortBtn")?.addEventListener("click", prepareSort);
  $("bubbleSortBtn")?.addEventListener("click", runBubbleSort);
  $("mergeSortBtn")?.addEventListener("click", runMergeSort);
  $("skipSortBtn")?.addEventListener("click", () => {
    animationSkip = true;
  });

  $("runSpeedTest")?.addEventListener("click", runSpeedTest);
  $("finishRecipeBtn")?.addEventListener("click", finishRecipe);
}

/* -----------------------------------------
   START APPLICATION
----------------------------------------- */

async function initializeApp() {
  setupEvents();
  updateSourceDisplay();
  renderChecklist();

  const restored = restoreState();
  const sessionRestored = restoreSessionCSV();

  if (sessionRestored) {
    // Restore quantities and saved data on top of the session's CSV.
    if (restored) {
      const savedById = new Map(
        ingredients.map(item => [String(item.id), item])
      );

      // Use the saved inventory records, which include current quantities.
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
      if (saved?.ingredients?.length) {
        ingredients = saved.ingredients;
      }
    }

    finishLoading();
  } else if (restored) {
    // Saved stock data is still available after refresh, but the CSV
    // must be loaded again in a new browser session.
    ingredients = [];
    setCSVStatus("LOAD CSV TO BEGIN");
    setText("dashboardCsvMessage", "Your previous session has ended. Load the CSV to begin a new session.");
    setText("dashboardRecordCount", "0");
    renderDashboard();
    renderQueue();
  } else {
    await loadDefaultCSV();
  }

  initializeQueue();
  saveState();
  renderAll();
}

document.addEventListener("DOMContentLoaded", initializeApp);