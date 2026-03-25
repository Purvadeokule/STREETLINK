function resolveApiBase() {
  if (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1") {
    return "http://localhost:5000/api";
  }

  const manualOverride = window.localStorage.getItem("streetlink_api_base");
  if (manualOverride) {
    return manualOverride.replace(/\/$/, "");
  }

  if (window.location.hostname.includes("frontend")) {
    return `https://${window.location.hostname.replace("frontend", "backend")}/api`;
  }

  return "https://streetlink-backend.vercel.app/api";
}

const API = resolveApiBase();

function getToken() {
  return localStorage.getItem("token");
}

function decodeToken() {
  const token = getToken();
  if (!token) return null;

  try {
    return JSON.parse(atob(token.split(".")[1]));
  } catch (_error) {
    return null;
  }
}

function authHeaders() {
  const headers = { "Content-Type": "application/json" };
  const token = getToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

async function api(path, options = {}) {
  const response = await fetch(`${API}${path}`, {
    ...options,
    headers: {
      ...(options.headers || {}),
      ...authHeaders(),
    },
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.message || "Request failed");
  }

  return data;
}

function formatCurrency(value) {
  return `Rs ${Number(value || 0).toFixed(2)}`;
}

function showMessage(id, message, isError = false) {
  const node = document.getElementById(id);
  if (!node) return;
  node.textContent = message;
  node.style.color = isError ? "#a12d2f" : "#1f6f78";
}

function setRoleVisibility(role) {
  document.querySelectorAll(".vendor-only").forEach((el) => el.classList.toggle("hidden", role !== "vendor"));
  document.querySelectorAll(".supplier-only").forEach((el) => el.classList.toggle("hidden", role !== "supplier"));
  document.querySelectorAll(".admin-only").forEach((el) => el.classList.toggle("hidden", role !== "admin"));
}

function renderSummary(summary = {}) {
  const container = document.getElementById("summaryCards");
  if (!container) return;

  const currencyKeys = ["total_spend", "estimated_savings", "gm_value", "paid_volume", "revenue"];
  container.innerHTML = Object.entries(summary)
    .map(([key, value]) => `
      <article class="card summary-card">
        <span>${key.replaceAll("_", " ")}</span>
        <strong>${currencyKeys.includes(key) ? formatCurrency(value) : value}</strong>
      </article>
    `)
    .join("");
}

function renderProfile(profile) {
  const panel = document.getElementById("profilePanel");
  if (!panel || !profile) return;

  panel.innerHTML = `
    <div class="list-item"><strong>${profile.name}</strong><div>${profile.email}</div></div>
    <div class="list-item">Role: ${profile.role}</div>
    <div class="list-item">Status: ${profile.status}</div>
    <div class="list-item">Business: ${profile.business_name || "Not set"}</div>
    <div class="list-item">Location: ${profile.location || "Not set"}</div>
    <div class="list-item">Language: ${profile.preferred_language}</div>
  `;
}

function renderRecommendations(items = []) {
  const container = document.getElementById("recommendationList");
  if (!container) return;
  container.innerHTML = items.map((item) => `<div class="list-item">${item}</div>`).join("") || "<div class=\"list-item\">No recommendations yet.</div>";
}

function renderNotifications(items = []) {
  const container = document.getElementById("notificationList");
  if (!container) return;

  const unreadItems = items.filter((item) => !item.is_read);
  container.innerHTML = unreadItems.map((item) => `
    <div class="list-item">
      <strong>${item.title}</strong>
      <div>${item.message}</div>
      <div class="item-actions">
        <span>${new Date(item.created_at).toLocaleString()}</span>
        <button class="btn btn-secondary" onclick="markNotificationRead(${item.id})">Mark read</button>
      </div>
    </div>
  `).join("") || "<div class=\"list-item\">No unread notifications.</div>";
}

function renderProducts(products = []) {
  const container = document.getElementById("productList");
  if (!container) return;

  container.innerHTML = products.map((product) => `
    <article class="product-card">
      <div>
        <span class="pill">#${product.id}</span>
        <h3>${product.name}</h3>
      </div>
      <div class="product-meta">
        <span>${product.category}</span>
        <span>${formatCurrency(product.price)} / ${product.unit}</span>
        <span>Stock ${product.stock}</span>
      </div>
      <div>${product.business_name || product.supplier_name}</div>
      <div>Supplier ID ${product.supplier_id}</div>
      <div>Rating ${Number(product.live_rating || product.quality_rating).toFixed(1)} | Reliability ${product.reliability_score}/100</div>
      <div class="item-actions">
        <button class="btn btn-primary" type="button" onclick="prefillOrder(${product.id}, ${product.min_order_qty})">Use in order form</button>
        <button class="btn btn-secondary" type="button" onclick="prefillMessage(${product.supplier_id}, '${(product.business_name || product.supplier_name).replace(/'/g, "\\'")}')">Message supplier</button>
      </div>
    </article>
  `).join("") || "<div class=\"list-item\">No products matched your search.</div>";
}

function renderSupplierProducts(products = []) {
  const container = document.getElementById("supplierProductList");
  if (!container) return;

  container.innerHTML = products.map((product) => `
    <article class="product-card">
      <div>
        <span class="pill">#${product.id}</span>
        <h3>${product.name}</h3>
      </div>
      <div class="product-meta">
        <span>${product.category}</span>
        <span>${formatCurrency(product.price)} / ${product.unit}</span>
        <span>Stock ${product.stock}</span>
      </div>
      <div>${product.description || "No description"}</div>
    </article>
  `).join("") || "<div class=\"list-item\">No supplier products yet.</div>";
}

function orderActions(order, role) {
  const buttons = [];

  if (role === "vendor" && order.payment_status !== "Paid" && order.status !== "Cancelled") {
    buttons.push(`<button class="btn btn-secondary" onclick="payOrder(${order.id})">Pay</button>`);
  }

  if (role === "vendor" && ["Pending", "Confirmed"].includes(order.status)) {
    buttons.push(`<button class="btn btn-danger" onclick="updateOrderStatus(${order.id}, 'Cancelled')">Cancel</button>`);
  }

  if (role === "vendor") {
    buttons.push(`<button class="btn btn-secondary" onclick="prefillMessage(${order.supplier_id}, '${(order.supplier_business || order.supplier_name).replace(/'/g, "\\'")}')">Message supplier</button>`);
  }

  if (role === "supplier" && order.status === "Pending") {
    buttons.push(`<button class="btn btn-secondary" onclick="updateOrderStatus(${order.id}, 'Confirmed')">Confirm</button>`);
  }

  if (role === "supplier" && order.status === "Confirmed") {
    buttons.push(`<button class="btn btn-secondary" onclick="updateOrderStatus(${order.id}, 'Dispatched')">Dispatch</button>`);
  }

  if (role === "supplier" && order.status === "Dispatched") {
    buttons.push(`<button class="btn btn-secondary" onclick="updateOrderStatus(${order.id}, 'Delivered')">Mark Delivered</button>`);
  }

  if (role === "supplier") {
    buttons.push(`<button class="btn btn-secondary" onclick="prefillMessage(${order.vendor_id}, '${(order.vendor_business || order.vendor_name).replace(/'/g, "\\'")}')">Message vendor</button>`);
  }

  return buttons.join("");
}

function renderOrders(orders = [], role) {
  const container = document.getElementById("orderList");
  if (!container) return;

  container.innerHTML = orders.map((order) => `
    <div class="list-item">
      <strong>Order #${order.id} - ${order.product_name}</strong>
      <div class="item-meta">
        <span>Status: ${order.status}</span>
        <span>Payment: ${order.payment_status}</span>
        <span>Qty: ${order.quantity}</span>
        <span>Total: ${formatCurrency(order.total_amount)}</span>
      </div>
      <div>${role === "vendor" ? `Supplier: ${order.supplier_business || order.supplier_name} (ID ${order.supplier_id})` : `Vendor: ${order.vendor_business || order.vendor_name} (ID ${order.vendor_id})`}</div>
      <div>${order.scheduled_for ? `Scheduled: ${new Date(order.scheduled_for).toLocaleString()}` : "On-demand order"}</div>
      <div class="item-actions">${orderActions(order, role)}</div>
    </div>
  `).join("") || "<div class=\"list-item\">No orders yet.</div>";
}

function renderPayments(payments = []) {
  const container = document.getElementById("paymentList");
  if (!container) return;

  container.innerHTML = payments.map((payment) => `
    <div class="list-item">
      <strong>Order #${payment.order_id}</strong>
      <div>${formatCurrency(payment.amount)} via ${payment.method}</div>
      <div>Reference: ${payment.reference}</div>
      <div>${new Date(payment.created_at).toLocaleString()}</div>
    </div>
  `).join("") || "<div class=\"list-item\">No payments yet.</div>";
}

function renderMessages(messages = []) {
  const container = document.getElementById("messageList");
  if (!container) return;

  const items = Array.isArray(messages) ? messages : [messages];
  container.innerHTML = items.map((message) => `
    <div class="list-item">
      <strong>${message.sender_name} -> ${message.receiver_name}</strong>
      <div>${message.message}</div>
      <div>${new Date(message.created_at).toLocaleString()}</div>
    </div>
  `).join("") || "<div class=\"list-item\">No messages yet.</div>";
}

function adminStatusControl(user) {
  return `
    <div class="item-actions">
      <select id="admin-status-${user.id}">
        <option value="pending" ${user.status === "pending" ? "selected" : ""}>Pending</option>
        <option value="approved" ${user.status === "approved" ? "selected" : ""}>Approved</option>
        <option value="blocked" ${user.status === "blocked" ? "selected" : ""}>Blocked</option>
      </select>
      <button class="btn btn-secondary" onclick="applyUserStatus(${user.id})">Update Status</button>
    </div>
  `;
}

function renderAdminUsers(users = []) {
  const container = document.getElementById("adminUserList");
  if (!container) return;

  container.innerHTML = users.map((user) => `
    <div class="list-item">
      <strong>${user.name}</strong>
      <div>${user.email} | ${user.role} | ${user.status}</div>
      <div>${user.business_name || "No business name"}</div>
      ${adminStatusControl(user)}
    </div>
  `).join("") || "<div class=\"list-item\">No users found.</div>";
}

async function loadDashboard() {
  const token = decodeToken();
  if (!token) {
    window.location = "login.html";
    return;
  }

  setRoleVisibility(token.role);
  const roleBadge = document.getElementById("roleBadge");
  if (roleBadge) {
    roleBadge.textContent = `${token.role.toUpperCase()} | ${token.status}`;
  }

  try {
    const [profile, dashboard, notifications, orders, payments, messages] = await Promise.all([
      api("/auth/me"),
      api("/dashboard"),
      api("/notifications"),
      api("/orders"),
      api("/payments"),
      api("/messages"),
    ]);

    renderProfile(profile);
    renderSummary(dashboard.summary);
    renderRecommendations(dashboard.recommendations);
    renderNotifications(notifications);
    renderOrders(Array.isArray(orders) ? orders : [orders], token.role);
    renderPayments(Array.isArray(payments) ? payments : [payments]);
    renderMessages(messages);

    if (token.role === "vendor") {
      const products = await api("/products");
      renderProducts(products);
    }

    if (token.role === "supplier") {
      const products = await api("/products/mine");
      renderSupplierProducts(products);
    }

    if (token.role === "admin") {
      const users = await api("/admin/users");
      renderAdminUsers(users);
    }
  } catch (error) {
    alert(error.message);
  }
}

async function payOrder(orderId) {
  try {
    const receipt = await api("/payments", {
      method: "POST",
      body: JSON.stringify({ order_id: orderId, method: "UPI" }),
    });
    alert(`${receipt.message} Receipt: ${receipt.receipt.reference}`);
    await loadDashboard();
  } catch (error) {
    alert(error.message);
  }
}

async function updateOrderStatus(orderId, status) {
  try {
    await api(`/orders/${orderId}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    });
    await loadDashboard();
  } catch (error) {
    alert(error.message);
  }
}

async function setUserStatus(userId, status) {
  try {
    await api(`/admin/users/${userId}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    });
    await loadDashboard();
  } catch (error) {
    alert(error.message);
  }
}

async function applyUserStatus(userId) {
  const select = document.getElementById(`admin-status-${userId}`);
  if (!select) return;
  await setUserStatus(userId, select.value);
}

async function markNotificationRead(id) {
  try {
    await api(`/notifications/${id}/read`, { method: "PATCH" });
    await loadDashboard();
  } catch (error) {
    alert(error.message);
  }
}

function prefillOrder(productId, quantity) {
  const idInput = document.getElementById("orderProductId");
  const qtyInput = document.getElementById("orderQuantity");
  if (idInput) idInput.value = productId;
  if (qtyInput) qtyInput.value = quantity;
}

function prefillMessage(receiverId, receiverLabel) {
  const receiverInput = document.getElementById("receiverId");
  const messageInput = document.getElementById("messageText");
  if (receiverInput) {
    receiverInput.value = receiverId;
  }
  if (messageInput && !messageInput.value.trim()) {
    messageInput.value = `Hello ${receiverLabel}, regarding my order.`;
  }
  messageInput?.focus();
}

window.payOrder = payOrder;
window.updateOrderStatus = updateOrderStatus;
window.setUserStatus = setUserStatus;
window.applyUserStatus = applyUserStatus;
window.markNotificationRead = markNotificationRead;
window.prefillOrder = prefillOrder;
window.prefillMessage = prefillMessage;

const loginForm = document.getElementById("loginForm");
if (loginForm) {
  loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    try {
      const data = await api("/auth/login", {
        method: "POST",
        body: JSON.stringify({
          email: document.getElementById("email").value,
          password: document.getElementById("password").value,
        }),
      });
      localStorage.setItem("token", data.token);
      showMessage("authMessage", data.message);
      setTimeout(() => {
        window.location = "dashboard.html";
      }, 500);
    } catch (error) {
      showMessage("authMessage", error.message, true);
    }
  });
}

const registerForm = document.getElementById("registerForm");
if (registerForm) {
  registerForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    try {
      const data = await api("/auth/register", {
        method: "POST",
        body: JSON.stringify({
          name: document.getElementById("name").value,
          email: document.getElementById("registerEmail").value,
          phone: document.getElementById("phone").value,
          password: document.getElementById("registerPassword").value,
          role: document.getElementById("role").value,
          preferred_language: document.getElementById("preferredLanguage").value,
          business_name: document.getElementById("businessName").value,
          location: document.getElementById("location").value,
        }),
      });
      localStorage.setItem("token", data.token);
      showMessage("registerMessage", data.message);
      setTimeout(() => {
        window.location = "dashboard.html";
      }, 700);
    } catch (error) {
      showMessage("registerMessage", error.message, true);
    }
  });
}

const logoutBtn = document.getElementById("logoutBtn");
if (logoutBtn) {
  logoutBtn.addEventListener("click", () => {
    localStorage.clear();
    window.location = "login.html";
  });
}

const searchForm = document.getElementById("searchForm");
if (searchForm) {
  searchForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    try {
      const q = document.getElementById("searchQuery").value.trim();
      const products = await api(`/products?q=${encodeURIComponent(q)}`);
      renderProducts(products);
    } catch (error) {
      alert(error.message);
    }
  });
}

const orderForm = document.getElementById("orderForm");
if (orderForm) {
  orderForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    try {
      const data = await api("/orders", {
        method: "POST",
        body: JSON.stringify({
          product_id: Number(document.getElementById("orderProductId").value),
          quantity: Number(document.getElementById("orderQuantity").value),
          scheduled_for: document.getElementById("scheduledFor").value || null,
          delivery_address: document.getElementById("deliveryAddress").value,
          notes: document.getElementById("orderNotes").value,
        }),
      });
      showMessage("orderMessage", data.message);
      orderForm.reset();
      await loadDashboard();
    } catch (error) {
      showMessage("orderMessage", error.message, true);
    }
  });
}

const productForm = document.getElementById("productForm");
if (productForm) {
  productForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    try {
      const data = await api("/products", {
        method: "POST",
        body: JSON.stringify({
          name: document.getElementById("productName").value,
          category: document.getElementById("productCategory").value,
          unit: document.getElementById("productUnit").value,
          price: Number(document.getElementById("productPrice").value),
          stock: Number(document.getElementById("productStock").value),
          min_order_qty: Number(document.getElementById("productMinQty").value),
          description: document.getElementById("productDescription").value,
        }),
      });
      showMessage("productMessage", data.message);
      productForm.reset();
      await loadDashboard();
    } catch (error) {
      showMessage("productMessage", error.message, true);
    }
  });
}

const messageForm = document.getElementById("messageForm");
if (messageForm) {
  messageForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    try {
      await api("/messages", {
        method: "POST",
        body: JSON.stringify({
          receiver_id: Number(document.getElementById("receiverId").value),
          message: document.getElementById("messageText").value,
        }),
      });
      messageForm.reset();
      await loadDashboard();
    } catch (error) {
      alert(error.message);
    }
  });
}

const ratingForm = document.getElementById("ratingForm");
if (ratingForm) {
  ratingForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    try {
      const data = await api("/ratings", {
        method: "POST",
        body: JSON.stringify({
          order_id: Number(document.getElementById("ratingOrderId").value),
          rating: Number(document.getElementById("ratingValue").value),
          comment: document.getElementById("ratingComment").value,
        }),
      });
      showMessage("ratingMessage", data.message);
      ratingForm.reset();
      await loadDashboard();
    } catch (error) {
      showMessage("ratingMessage", error.message, true);
    }
  });
}

if (document.getElementById("dashboardTitle")) {
  loadDashboard();
}
