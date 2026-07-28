import { API_BASE_URL } from "./config.js";

let allProducts = [];
let activeFilter = "all";
let selectedProduct = null;
let selectedReceiverId = null;
let uploadedImageData = "";
let chatImageData = "";
const THEME_STORAGE_KEY = "themePreference";

function getValue(id) {
  return document.getElementById(id)?.value.trim() || "";
}

function setCurrentUser(user) {
  localStorage.setItem("currentUser", JSON.stringify(user));
}

function getCurrentUser() {
  const rawUser = localStorage.getItem("currentUser");
  return rawUser ? JSON.parse(rawUser) : null;
}

function clearCurrentUser() {
  localStorage.removeItem("currentUser");
}

function getStoredTheme() {
  return localStorage.getItem(THEME_STORAGE_KEY) || "light";
}

function applyTheme(theme) {
  document.documentElement.setAttribute("data-theme", theme);
}

function updateThemeToggleLabel(button, theme) {
  if (!button) {
    return;
  }

  const nextTheme = theme === "dark" ? "Light" : "Dark";
  button.textContent = `${nextTheme} Mode`;
  button.setAttribute("aria-label", `Switch to ${nextTheme.toLowerCase()} mode`);
}

function initializeThemeToggle() {
  applyTheme(getStoredTheme());

  if (document.querySelector(".theme-toggle")) {
    return;
  }

  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "theme-toggle";
  updateThemeToggleLabel(toggle, getStoredTheme());

  toggle.addEventListener("click", () => {
    const currentTheme = document.documentElement.getAttribute("data-theme") || "light";
    const nextTheme = currentTheme === "dark" ? "light" : "dark";
    localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
    applyTheme(nextTheme);
    updateThemeToggleLabel(toggle, nextTheme);
  });

  document.body.appendChild(toggle);
}

function escapeHtml(value = "") {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function formatPrice(price) {
  return new Intl.NumberFormat("en-IN", {
    maximumFractionDigits: 0
  }).format(Number(price) || 0);
}

function formatListingType(type) {
  return type === "buy" ? "Buy request" : "Sell post";
}

async function apiRequest(path, options = {}) {
  try {
    const response = await fetch(`${API_BASE_URL}${path}`, {
      headers: {
        "Content-Type": "application/json",
        ...(options.headers || {})
      },
      ...options
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.message || "Request failed.");
    }

    return data;
  } catch (error) {
    if (error instanceof TypeError) {
      throw new Error("Cannot reach the server. Start the app with 'npm start' and open http://localhost:3000.");
    }

    throw error;
  }
}

function protectPage() {
  const currentUser = getCurrentUser();
  const isProtectedPage = document.getElementById("products") || document.getElementById("title");

  if (isProtectedPage && !currentUser) {
    window.location.href = "login.html";
  }
}

function setImagePreview(imageDataUrl) {
  const preview = document.getElementById("imagePreview");

  if (!preview) {
    return;
  }

  if (!imageDataUrl) {
    preview.classList.add("empty-state");
    preview.innerHTML = "<p>No image selected yet.</p>";
    return;
  }

  preview.classList.remove("empty-state");
  preview.innerHTML = `<img src="${imageDataUrl}" alt="Selected product preview">`;
}

function initializeImageUpload() {
  const imageInput = document.getElementById("imageUpload");

  if (!imageInput) {
    return;
  }

  setImagePreview("");

  imageInput.addEventListener("change", (event) => {
    const [file] = event.target.files || [];

    if (!file) {
      uploadedImageData = "";
      setImagePreview("");
      return;
    }

    const reader = new FileReader();

    reader.onload = () => {
      uploadedImageData = typeof reader.result === "string" ? reader.result : "";
      setImagePreview(uploadedImageData);
    };

    reader.readAsDataURL(file);
  });
}

function setChatImagePreview(imageDataUrl) {
  const preview = document.getElementById("chatImagePreview");

  if (!preview) {
    return;
  }

  if (!imageDataUrl) {
    preview.classList.add("empty-state");
    preview.innerHTML = "<p>No chat image selected.</p>";
    return;
  }

  preview.classList.remove("empty-state");
  preview.innerHTML = `<img src="${imageDataUrl}" alt="Selected chat attachment">`;
}

function initializeChatImageUpload() {
  const chatImageInput = document.getElementById("chatImageUpload");

  if (!chatImageInput) {
    return;
  }

  setChatImagePreview("");

  chatImageInput.addEventListener("change", (event) => {
    const [file] = event.target.files || [];

    if (!file) {
      chatImageData = "";
      setChatImagePreview("");
      return;
    }

    const reader = new FileReader();

    reader.onload = () => {
      chatImageData = typeof reader.result === "string" ? reader.result : "";
      setChatImagePreview(chatImageData);
    };

    reader.readAsDataURL(file);
  });
}

function updateStats(products) {
  const listingCount = document.getElementById("listingCount");
  const sellCount = document.getElementById("sellCount");
  const buyCount = document.getElementById("buyCount");

  if (!listingCount || !sellCount || !buyCount) {
    return;
  }

  listingCount.textContent = String(products.length);
  sellCount.textContent = String(products.filter((product) => product.listingType === "sell").length);
  buyCount.textContent = String(products.filter((product) => product.listingType === "buy").length);
}

function getVisibleProducts() {
  const searchQuery = getValue("searchInput").toLowerCase();

  return allProducts.filter((product) => {
    const matchesFilter = activeFilter === "all" || product.listingType === activeFilter;
    const haystack = [
      product.title,
      product.category,
      product.description,
      product.email
    ].join(" ").toLowerCase();
    const matchesSearch = !searchQuery || haystack.includes(searchQuery);

    return matchesFilter && matchesSearch;
  });
}

function renderProducts() {
  const productDiv = document.getElementById("products");

  if (!productDiv) {
    return;
  }

  const currentUser = getCurrentUser();
  const products = getVisibleProducts();
  updateStats(products);

  if (!products.length) {
    productDiv.innerHTML = `
      <div class="product-card empty-state">
        <p>No listings match this view yet. Try another filter or create a new post.</p>
      </div>
    `;
    return;
  }

  productDiv.innerHTML = products.map((product) => {
    const contactAction = product.listingType === "buy" ? "Offer Item" : "Message";
    const primaryAction = product.listingType === "buy" ? "Respond to Need" : "Buy Now";
    const ownListing = currentUser && currentUser.id === product.userId;
    const actionLabel = ownListing ? "Open Chat" : contactAction;
    const deleteAction = ownListing
      ? `<button type="button" class="danger-action" data-delete-product-id="${product.id}">Delete</button>`
      : "";

    return `
      <article class="product-card">
        <div class="product-image">
          ${product.imageUrl
            ? `<img src="${product.imageUrl}" alt="${escapeHtml(product.title)}">`
            : `<div class="product-placeholder">${product.listingType === "buy" ? "WANT" : "SALE"}</div>`}
        </div>
        <div class="product-header">
          <div>
            <h3>${escapeHtml(product.title)}</h3>
            <p class="product-meta">${escapeHtml(product.category)} | ${escapeHtml(product.email)}</p>
          </div>
          <span class="listing-pill ${escapeHtml(product.listingType)}">${formatListingType(product.listingType)}</span>
        </div>
        <p class="product-price">Rs. ${formatPrice(product.price)}</p>
        <p class="product-description">${escapeHtml(product.description)}</p>
        <div class="product-actions">
          <button type="button" class="primary-action" data-product-id="${product.id}">${primaryAction}</button>
          <button type="button" class="secondary-action" data-product-id="${product.id}">${actionLabel}</button>
          ${deleteAction}
        </div>
      </article>
    `;
  }).join("");

  productDiv.querySelectorAll("[data-product-id]").forEach((button) => {
    button.addEventListener("click", () => {
      const productId = Number(button.getAttribute("data-product-id"));
      const product = allProducts.find((item) => item.id === productId);

      if (!product) {
        return;
      }

      if (button.classList.contains("primary-action")) {
        alert(product.listingType === "buy"
          ? `You can now message ${product.email} to offer this item.`
          : `You can now message ${product.email} to buy this item.`);
      }

      openChat(product);
    });
  });

  productDiv.querySelectorAll("[data-delete-product-id]").forEach((button) => {
    button.addEventListener("click", async () => {
      const productId = Number(button.getAttribute("data-delete-product-id"));
      await deleteProduct(productId);
    });
  });
}

async function deleteProduct(productId) {
  const currentUser = getCurrentUser();

  if (!currentUser) {
    alert("Please log in first.");
    window.location.href = "login.html";
    return;
  }

  const product = allProducts.find((item) => item.id === productId);

  if (!product) {
    alert("This listing was not found.");
    return;
  }

  if (currentUser.id !== product.userId) {
    alert("You can only delete your own listings.");
    return;
  }

  const confirmed = window.confirm(`Delete "${product.title}"? This will also remove its chat history.`);

  if (!confirmed) {
    return;
  }

  try {
    await apiRequest(`/products/${productId}`, {
      method: "DELETE",
      body: JSON.stringify({ userId: currentUser.id })
    });

    allProducts = allProducts.filter((item) => item.id !== productId);

    if (selectedProduct?.id === productId) {
      selectedProduct = null;
      selectedReceiverId = null;
      const chatTitle = document.getElementById("chatTitle");
      const chatStatus = document.getElementById("chatStatus");
      const chatMessages = document.getElementById("chatMessages");

      if (chatTitle) {
        chatTitle.textContent = "Open a listing chat";
      }

      if (chatStatus) {
        chatStatus.textContent = "Choose a product card";
      }

      if (chatMessages) {
        chatMessages.className = "chat-messages empty-state";
        chatMessages.innerHTML = "<p>Select a listing and start a conversation with the buyer or seller.</p>";
      }
    }

    renderProducts();
    alert("Listing deleted.");
  } catch (error) {
    alert(error.message);
  }
}

function initializeFilters() {
  const filterButtons = document.querySelectorAll("[data-filter]");
  const searchInput = document.getElementById("searchInput");

  filterButtons.forEach((button) => {
    button.addEventListener("click", () => {
      activeFilter = button.getAttribute("data-filter") || "all";
      filterButtons.forEach((pill) => pill.classList.remove("active"));
      button.classList.add("active");
      renderProducts();
    });
  });

  searchInput?.addEventListener("input", () => {
    renderProducts();
  });
}

async function loadProducts() {
  const productDiv = document.getElementById("products");

  if (!productDiv) {
    return;
  }

  try {
    const data = await apiRequest("/products");
    allProducts = data.products;
    renderProducts();
  } catch (error) {
    productDiv.innerHTML = `<div class="product-card empty-state"><p>${escapeHtml(error.message)}</p></div>`;
  }
}

function formatMessageTime(timestamp) {
  try {
    return new Date(timestamp).toLocaleString("en-IN", {
      dateStyle: "medium",
      timeStyle: "short"
    });
  } catch (_error) {
    return "";
  }
}

async function renderChat(product) {
  const currentUser = getCurrentUser();
  const chatMessages = document.getElementById("chatMessages");
  const chatTitle = document.getElementById("chatTitle");
  const chatStatus = document.getElementById("chatStatus");

  if (!currentUser || !chatMessages || !chatTitle || !chatStatus) {
    return;
  }

  chatTitle.textContent = product.title;
  chatStatus.textContent = currentUser.id === product.userId
    ? "You are the listing owner"
    : `Chat with ${product.email}`;

  try {
    const data = await apiRequest(`/messages/${product.id}?userId=${currentUser.id}`);
    const latestOtherMessage = [...data.messages].reverse().find((message) => message.senderId !== currentUser.id);

    if (currentUser.id === product.userId) {
      selectedReceiverId = latestOtherMessage?.senderId || null;
    }

    if (!data.messages.length) {
      chatMessages.className = "chat-messages empty-state";
      chatMessages.innerHTML = currentUser.id === product.userId
        ? "<p>No buyer messages yet. Once someone contacts you, their conversation will appear here.</p>"
        : "<p>No messages yet. Start the conversation from this chatbox.</p>";
      return;
    }

    chatMessages.className = "chat-messages";
    chatMessages.innerHTML = data.messages.map((message) => {
      const isSelf = message.senderId === currentUser.id;
      return `
        <article class="message ${isSelf ? "self" : "other"}">
          <div class="message-content">
            ${message.message ? `<div>${escapeHtml(message.message)}</div>` : ""}
            ${message.imageUrl ? `<img class="message-image" src="${message.imageUrl}" alt="Chat attachment">` : ""}
          </div>
          <small>${isSelf ? "You" : escapeHtml(message.senderEmail)} | ${formatMessageTime(message.createdAt)}</small>
        </article>
      `;
    }).join("");

    chatMessages.scrollTop = chatMessages.scrollHeight;
  } catch (error) {
    chatMessages.className = "chat-messages empty-state";
    chatMessages.innerHTML = `<p>${escapeHtml(error.message)}</p>`;
  }
}

function openChat(product) {
  const currentUser = getCurrentUser();

  if (!currentUser) {
    window.location.href = "login.html";
    return;
  }

  selectedProduct = product;
  selectedReceiverId = currentUser.id === product.userId ? null : product.userId;
  renderChat(product);
}

window.sendMessage = async function () {
  const currentUser = getCurrentUser();
  const message = getValue("chatInput");

  if (!currentUser) {
    alert("Please log in first.");
    return;
  }

  if (!selectedProduct) {
    alert("Please select a listing first.");
    return;
  }

  if (!message && !chatImageData) {
    alert("Please enter a message or add an image.");
    return;
  }

  const receiverId = selectedReceiverId || selectedProduct.userId;

  if (receiverId === currentUser.id) {
    alert("Open a buyer conversation first so your reply goes to the right person.");
    return;
  }

  try {
    await apiRequest("/messages", {
      method: "POST",
      body: JSON.stringify({
        productId: selectedProduct.id,
        senderId: currentUser.id,
        receiverId,
        message,
        imageUrl: chatImageData
      })
    });

    document.getElementById("chatInput").value = "";
    const chatImageInput = document.getElementById("chatImageUpload");
    if (chatImageInput) {
      chatImageInput.value = "";
    }
    chatImageData = "";
    setChatImagePreview("");
    await renderChat(selectedProduct);
  } catch (error) {
    alert(error.message);
  }
};

window.signup = async function () {
  const email = getValue("email");
  const password = getValue("password");

  if (!email || !password) {
    alert("Please enter email and password.");
    return;
  }

  try {
    await apiRequest("/signup", {
      method: "POST",
      body: JSON.stringify({ email, password })
    });

    alert("Signup successful! Please log in.");
    window.location.href = "login.html";
  } catch (error) {
    alert(error.message);
  }
};

window.login = async function () {
  const email = getValue("email");
  const password = getValue("password");

  if (!email || !password) {
    alert("Please enter email and password.");
    return;
  }

  try {
    const data = await apiRequest("/login", {
      method: "POST",
      body: JSON.stringify({ email, password })
    });

    setCurrentUser(data.user);
    alert("Login successful!");
    window.location.href = "dashboard.html";
  } catch (error) {
    alert(error.message);
  }
};

window.logout = function () {
  clearCurrentUser();
  window.location.href = "login.html";
};

window.addProduct = async function () {
  const currentUser = getCurrentUser();
  const title = getValue("title");
  const price = getValue("price");
  const category = getValue("category");
  const desc = getValue("desc");
  const listingType = document.querySelector('input[name="listingType"]:checked')?.value || "sell";

  if (!currentUser) {
    alert("Please log in first.");
    window.location.href = "login.html";
    return;
  }

  if (!title || !price || !category || !desc) {
    alert("Please fill in all product fields.");
    return;
  }

  try {
    await apiRequest("/products", {
      method: "POST",
      body: JSON.stringify({
        title,
        price,
        category,
        desc,
        userId: currentUser.id,
        listingType,
        imageUrl: uploadedImageData
      })
    });

    alert("Listing added!");
    window.location.href = "dashboard.html";
  } catch (error) {
    alert(error.message);
  }
};

window.addEventListener("DOMContentLoaded", () => {
  initializeThemeToggle();
  protectPage();
  initializeImageUpload();
  initializeChatImageUpload();
  initializeFilters();
  loadProducts();
});
