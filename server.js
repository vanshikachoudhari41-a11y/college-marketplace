const path = require("path");
const crypto = require("crypto");
const express = require("express");
const cors = require("cors");
const mysql = require("mysql2/promise");
require("dotenv").config();

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json({ limit: "10mb" }));
app.use(express.static(__dirname));

const pool = mysql.createPool({
  host: process.env.DB_HOST || "localhost",
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD || "",
  database: process.env.DB_NAME || "college_marketplace",
  waitForConnections: true,
  connectionLimit: 10
});

function hashPassword(password) {
  return crypto.createHash("sha256").update(password).digest("hex");
}

async function ensureColumn(tableName, columnName, definition) {
  const [rows] = await pool.query(`SHOW COLUMNS FROM \`${tableName}\` LIKE ?`, [columnName]);

  if (!rows.length) {
    await pool.query(`ALTER TABLE \`${tableName}\` ADD COLUMN ${definition}`);
  }
}

async function initializeDatabase() {
  const connection = await mysql.createConnection({
    host: process.env.DB_HOST || "localhost",
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD || ""
  });

  await connection.query(
    `CREATE DATABASE IF NOT EXISTS \`${process.env.DB_NAME || "college_marketplace"}\``
  );

  await connection.end();

  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id INT AUTO_INCREMENT PRIMARY KEY,
      email VARCHAR(255) NOT NULL UNIQUE,
      password_hash VARCHAR(255) NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS products (
      id INT AUTO_INCREMENT PRIMARY KEY,
      title VARCHAR(255) NOT NULL,
      price DECIMAL(10, 2) NOT NULL,
      category VARCHAR(100) NOT NULL,
      description TEXT NOT NULL,
      listing_type VARCHAR(20) NOT NULL DEFAULT 'sell',
      image_url LONGTEXT NULL,
      user_id INT NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT fk_products_user
        FOREIGN KEY (user_id) REFERENCES users(id)
        ON DELETE CASCADE
    )
  `);

  await ensureColumn("products", "listing_type", "`listing_type` VARCHAR(20) NOT NULL DEFAULT 'sell'");
  await ensureColumn("products", "image_url", "`image_url` LONGTEXT NULL");

  await pool.query(`
    CREATE TABLE IF NOT EXISTS messages (
      id INT AUTO_INCREMENT PRIMARY KEY,
      product_id INT NOT NULL,
      sender_id INT NOT NULL,
      receiver_id INT NOT NULL,
      message TEXT NOT NULL,
      image_url LONGTEXT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT fk_messages_product
        FOREIGN KEY (product_id) REFERENCES products(id)
        ON DELETE CASCADE,
      CONSTRAINT fk_messages_sender
        FOREIGN KEY (sender_id) REFERENCES users(id)
        ON DELETE CASCADE,
      CONSTRAINT fk_messages_receiver
        FOREIGN KEY (receiver_id) REFERENCES users(id)
        ON DELETE CASCADE
    )
  `);

  await ensureColumn("messages", "image_url", "`image_url` LONGTEXT NULL");
}

app.post("/api/signup", async (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({ message: "Email and password are required." });
  }

  try {
    const passwordHash = hashPassword(password);

    await pool.query(
      "INSERT INTO users (email, password_hash) VALUES (?, ?)",
      [email, passwordHash]
    );

    return res.json({ message: "Signup successful." });
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") {
      return res.status(409).json({ message: "This email is already registered." });
    }

    return res.status(500).json({ message: "Unable to create account." });
  }
});

app.post("/api/login", async (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({ message: "Email and password are required." });
  }

  try {
    const passwordHash = hashPassword(password);
    const [rows] = await pool.query(
      "SELECT id, email FROM users WHERE email = ? AND password_hash = ?",
      [email, passwordHash]
    );

    if (!rows.length) {
      return res.status(401).json({ message: "Invalid email or password." });
    }

    return res.json({
      message: "Login successful.",
      user: rows[0]
    });
  } catch (error) {
    return res.status(500).json({ message: "Unable to log in." });
  }
});

app.get("/api/products", async (_req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT
        products.id,
        products.title,
        products.price,
        products.category,
        products.description,
        products.listing_type AS listingType,
        products.image_url AS imageUrl,
        products.user_id AS userId,
        users.email
      FROM products
      INNER JOIN users ON users.id = products.user_id
      ORDER BY products.created_at DESC
    `);

    return res.json({ products: rows });
  } catch (error) {
    return res.status(500).json({ message: "Unable to load products." });
  }
});

app.post("/api/products", async (req, res) => {
  const { title, price, category, desc, userId, listingType = "sell", imageUrl = null } = req.body;

  if (!title || !price || !category || !desc || !userId) {
    return res.status(400).json({ message: "All product fields are required." });
  }

  if (!["buy", "sell"].includes(listingType)) {
    return res.status(400).json({ message: "Listing type must be buy or sell." });
  }

  try {
    const [users] = await pool.query("SELECT id FROM users WHERE id = ?", [userId]);

    if (!users.length) {
      return res.status(401).json({ message: "Please log in again." });
    }

    await pool.query(
      `INSERT INTO products (title, price, category, description, listing_type, image_url, user_id)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [title, price, category, desc, listingType, imageUrl, userId]
    );

    return res.json({ message: "Product added." });
  } catch (error) {
    return res.status(500).json({ message: "Unable to add product." });
  }
});

app.delete("/api/products/:productId", async (req, res) => {
  const productId = Number(req.params.productId);
  const userId = Number(req.body.userId);

  if (!productId || !userId) {
    return res.status(400).json({ message: "Product and user are required." });
  }

  try {
    const [rows] = await pool.query(
      "SELECT id, user_id AS userId FROM products WHERE id = ?",
      [productId]
    );

    if (!rows.length) {
      return res.status(404).json({ message: "Listing not found." });
    }

    if (rows[0].userId !== userId) {
      return res.status(403).json({ message: "You can only delete your own listings." });
    }

    await pool.query("DELETE FROM products WHERE id = ?", [productId]);

    return res.json({ message: "Product deleted." });
  } catch (error) {
    return res.status(500).json({ message: "Unable to delete product." });
  }
});

app.get("/api/messages/:productId", async (req, res) => {
  const productId = Number(req.params.productId);
  const userId = Number(req.query.userId);

  if (!productId || !userId) {
    return res.status(400).json({ message: "Product and user are required." });
  }

  try {
    const [membership] = await pool.query(
      `SELECT id FROM products WHERE id = ? AND (
        user_id = ? OR EXISTS (
          SELECT 1 FROM messages
          WHERE product_id = ? AND (sender_id = ? OR receiver_id = ?)
        )
      )`,
      [productId, userId, productId, userId, userId]
    );

    if (!membership.length) {
      return res.json({ messages: [] });
    }

    const [rows] = await pool.query(
      `SELECT
        messages.id,
        messages.sender_id AS senderId,
        messages.receiver_id AS receiverId,
        messages.message,
        messages.image_url AS imageUrl,
        messages.created_at AS createdAt,
        sender.email AS senderEmail,
        receiver.email AS receiverEmail
      FROM messages
      INNER JOIN users AS sender ON sender.id = messages.sender_id
      INNER JOIN users AS receiver ON receiver.id = messages.receiver_id
      WHERE messages.product_id = ?
        AND (messages.sender_id = ? OR messages.receiver_id = ? OR EXISTS (
          SELECT 1 FROM products WHERE id = ? AND user_id = ?
        ))
      ORDER BY messages.created_at ASC`,
      [productId, userId, userId, productId, userId]
    );

    return res.json({ messages: rows });
  } catch (error) {
    return res.status(500).json({ message: "Unable to load messages." });
  }
});

app.post("/api/messages", async (req, res) => {
  const { productId, senderId, receiverId, message = "", imageUrl = null } = req.body;

  if (!productId || !senderId || !receiverId) {
    return res.status(400).json({ message: "All chat fields are required." });
  }

  if (!message && !imageUrl) {
    return res.status(400).json({ message: "Send a text message or an image." });
  }

  if (senderId === receiverId) {
    return res.status(400).json({ message: "Choose a real buyer or seller to chat with." });
  }

  try {
    const [[product]] = await pool.query("SELECT id, user_id AS userId FROM products WHERE id = ?", [productId]);

    if (!product) {
      return res.status(404).json({ message: "Listing not found." });
    }

    const [users] = await pool.query(
      "SELECT id FROM users WHERE id IN (?, ?)",
      [senderId, receiverId]
    );

    if (users.length !== 2) {
      return res.status(404).json({ message: "Buyer or seller account was not found." });
    }

    await pool.query(
      "INSERT INTO messages (product_id, sender_id, receiver_id, message, image_url) VALUES (?, ?, ?, ?, ?)",
      [productId, senderId, receiverId, message, imageUrl]
    );

    return res.json({ message: "Message sent." });
  } catch (error) {
    return res.status(500).json({ message: "Unable to send message." });
  }
});

app.get("/", (_req, res) => {
  res.sendFile(path.join(__dirname, "index.html"));
});

initializeDatabase()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`Server running at http://localhost:${PORT}`);
    });
  })
  .catch((error) => {
    console.error("Database setup failed:", error.code || "UNKNOWN_ERROR", error.message || error);
    process.exit(1);
  });
