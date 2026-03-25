const mysql = require("mysql2/promise");
const bcrypt = require("bcryptjs");

const dbName = process.env.DB_NAME || "streetlink";

function buildSslConfig() {
  if (process.env.DB_SSL !== "true") {
    return undefined;
  }

  if (process.env.DB_SSL_CA) {
    return {
      rejectUnauthorized: false,
      ca: process.env.DB_SSL_CA.replace(/\\n/g, "\n"),
    };
  }

  return {
    rejectUnauthorized: false,
  };
}

const pool = mysql.createPool({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: dbName,
  waitForConnections: true,
  connectionLimit: 10,
  ssl: buildSslConfig(),
});

async function columnExists(tableName, columnName) {
  const [rows] = await pool.query(
    `
      SELECT COUNT(*) AS count
      FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ?
    `,
    [dbName, tableName, columnName],
  );

  return rows[0].count > 0;
}

async function createSchema() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id INT AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(100) NOT NULL,
      email VARCHAR(100) NOT NULL UNIQUE,
      phone VARCHAR(20) NOT NULL,
      password VARCHAR(255) NOT NULL,
      role ENUM('vendor', 'supplier', 'admin') NOT NULL DEFAULT 'vendor',
      status ENUM('pending', 'approved', 'blocked') NOT NULL DEFAULT 'approved',
      preferred_language VARCHAR(30) NOT NULL DEFAULT 'English',
      business_name VARCHAR(120) DEFAULT NULL,
      location VARCHAR(150) DEFAULT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS products (
      id INT AUTO_INCREMENT PRIMARY KEY,
      supplier_id INT NOT NULL,
      name VARCHAR(120) NOT NULL,
      category VARCHAR(80) NOT NULL,
      unit VARCHAR(30) NOT NULL DEFAULT 'kg',
      price DECIMAL(10, 2) NOT NULL,
      stock INT NOT NULL DEFAULT 0,
      min_order_qty INT NOT NULL DEFAULT 1,
      description TEXT,
      quality_rating DECIMAL(3, 2) NOT NULL DEFAULT 4.00,
      is_active TINYINT(1) NOT NULL DEFAULT 1,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      FOREIGN KEY (supplier_id) REFERENCES users(id)
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS orders (
      id INT AUTO_INCREMENT PRIMARY KEY,
      vendor_id INT NOT NULL,
      supplier_id INT NOT NULL,
      status ENUM('Pending', 'Confirmed', 'Dispatched', 'Delivered', 'Cancelled') NOT NULL DEFAULT 'Pending',
      total_amount DECIMAL(10, 2) NOT NULL DEFAULT 0,
      payment_status ENUM('Pending', 'Paid', 'Failed') NOT NULL DEFAULT 'Pending',
      scheduled_for DATETIME DEFAULT NULL,
      delivery_address VARCHAR(255) DEFAULT NULL,
      notes TEXT,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      FOREIGN KEY (vendor_id) REFERENCES users(id),
      FOREIGN KEY (supplier_id) REFERENCES users(id)
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS order_items (
      id INT AUTO_INCREMENT PRIMARY KEY,
      order_id INT NOT NULL,
      product_id INT NOT NULL,
      quantity INT NOT NULL,
      unit_price DECIMAL(10, 2) NOT NULL,
      subtotal DECIMAL(10, 2) NOT NULL,
      FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
      FOREIGN KEY (product_id) REFERENCES products(id)
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS payments (
      id INT AUTO_INCREMENT PRIMARY KEY,
      order_id INT NOT NULL,
      amount DECIMAL(10, 2) NOT NULL,
      method ENUM('UPI', 'Card', 'Wallet', 'Cash') NOT NULL DEFAULT 'UPI',
      status ENUM('Success', 'Failed') NOT NULL DEFAULT 'Success',
      reference VARCHAR(80) NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (order_id) REFERENCES orders(id)
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS ratings (
      id INT AUTO_INCREMENT PRIMARY KEY,
      order_id INT NOT NULL,
      vendor_id INT NOT NULL,
      supplier_id INT NOT NULL,
      rating INT NOT NULL,
      comment VARCHAR(255) DEFAULT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY unique_rating_per_order (order_id),
      FOREIGN KEY (order_id) REFERENCES orders(id),
      FOREIGN KEY (vendor_id) REFERENCES users(id),
      FOREIGN KEY (supplier_id) REFERENCES users(id)
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS notifications (
      id INT AUTO_INCREMENT PRIMARY KEY,
      user_id INT NOT NULL,
      title VARCHAR(120) NOT NULL,
      message VARCHAR(255) NOT NULL,
      type VARCHAR(40) NOT NULL DEFAULT 'system',
      is_read TINYINT(1) NOT NULL DEFAULT 0,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id)
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS messages (
      id INT AUTO_INCREMENT PRIMARY KEY,
      sender_id INT NOT NULL,
      receiver_id INT NOT NULL,
      order_id INT DEFAULT NULL,
      message VARCHAR(255) NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (sender_id) REFERENCES users(id),
      FOREIGN KEY (receiver_id) REFERENCES users(id),
      FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE SET NULL
    )
  `);
}

async function ensureLegacySchema() {
  const userColumns = [
    ["status", "ALTER TABLE users ADD COLUMN status ENUM('pending', 'approved', 'blocked') NOT NULL DEFAULT 'approved' AFTER role"],
    ["preferred_language", "ALTER TABLE users ADD COLUMN preferred_language VARCHAR(30) NOT NULL DEFAULT 'English' AFTER status"],
    ["business_name", "ALTER TABLE users ADD COLUMN business_name VARCHAR(120) DEFAULT NULL AFTER preferred_language"],
    ["location", "ALTER TABLE users ADD COLUMN location VARCHAR(150) DEFAULT NULL AFTER business_name"],
    ["created_at", "ALTER TABLE users ADD COLUMN created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP"],
  ];

  for (const [column, sql] of userColumns) {
    if (!(await columnExists("users", column))) {
      await pool.query(sql);
    }
  }

  const productColumns = [
    ["unit", "ALTER TABLE products ADD COLUMN unit VARCHAR(30) NOT NULL DEFAULT 'kg' AFTER category"],
    ["min_order_qty", "ALTER TABLE products ADD COLUMN min_order_qty INT NOT NULL DEFAULT 1 AFTER stock"],
    ["description", "ALTER TABLE products ADD COLUMN description TEXT AFTER min_order_qty"],
    ["quality_rating", "ALTER TABLE products ADD COLUMN quality_rating DECIMAL(3, 2) NOT NULL DEFAULT 4.00 AFTER description"],
    ["is_active", "ALTER TABLE products ADD COLUMN is_active TINYINT(1) NOT NULL DEFAULT 1 AFTER quality_rating"],
    ["created_at", "ALTER TABLE products ADD COLUMN created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP"],
    ["updated_at", "ALTER TABLE products ADD COLUMN updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP"],
  ];

  for (const [column, sql] of productColumns) {
    if (!(await columnExists("products", column))) {
      await pool.query(sql);
    }
  }

  const orderColumns = [
    ["payment_status", "ALTER TABLE orders ADD COLUMN payment_status ENUM('Pending', 'Paid', 'Failed') NOT NULL DEFAULT 'Pending' AFTER total_amount"],
    ["scheduled_for", "ALTER TABLE orders ADD COLUMN scheduled_for DATETIME DEFAULT NULL AFTER payment_status"],
    ["delivery_address", "ALTER TABLE orders ADD COLUMN delivery_address VARCHAR(255) DEFAULT NULL AFTER scheduled_for"],
    ["notes", "ALTER TABLE orders ADD COLUMN notes TEXT AFTER delivery_address"],
    ["created_at", "ALTER TABLE orders ADD COLUMN created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP"],
    ["updated_at", "ALTER TABLE orders ADD COLUMN updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP"],
  ];

  for (const [column, sql] of orderColumns) {
    if (!(await columnExists("orders", column))) {
      await pool.query(sql);
    }
  }

  const paymentColumns = [
    ["method", "ALTER TABLE payments ADD COLUMN method ENUM('UPI', 'Card', 'Wallet', 'Cash') NOT NULL DEFAULT 'UPI' AFTER amount"],
    ["reference", "ALTER TABLE payments ADD COLUMN reference VARCHAR(80) NOT NULL DEFAULT 'LEGACY' AFTER status"],
    ["created_at", "ALTER TABLE payments ADD COLUMN created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP"],
  ];

  for (const [column, sql] of paymentColumns) {
    if (!(await columnExists("payments", column))) {
      await pool.query(sql);
    }
  }

  await pool.query("UPDATE users SET status = 'approved' WHERE status IS NULL");
  await pool.query("UPDATE orders SET status = 'Pending' WHERE status IS NULL OR status = ''");
  await pool.query("UPDATE orders SET payment_status = 'Pending' WHERE payment_status IS NULL OR payment_status = ''");
}

async function seedData() {
  const passwordHash = await bcrypt.hash("streetlink123", 10);
  const seeds = [
    ["Platform Admin", "admin@streetlink.com", "9999999999", passwordHash, "admin", "approved", "English", "StreetLink Admin", "Ichalkaranji"],
    ["Ravi Supplier", "freshkart@streetlink.com", "8888888888", passwordHash, "supplier", "approved", "English", "FreshKart Wholesale", "Kolhapur"],
    ["Ganesh Vendor", "vendor@streetlink.com", "7777777777", passwordHash, "vendor", "approved", "English", "Ganesh Chaat Center", "Ichalkaranji"],
  ];

  for (const seed of seeds) {
    await pool.query(
      `
        INSERT INTO users
          (name, email, phone, password, role, status, preferred_language, business_name, location)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE
          name = VALUES(name),
          business_name = VALUES(business_name),
          location = VALUES(location),
          status = VALUES(status)
      `,
      seed,
    );
  }

  const [supplierRows] = await pool.query(
    "SELECT id FROM users WHERE email = ? LIMIT 1",
    ["freshkart@streetlink.com"],
  );

  if (!supplierRows.length) {
    return;
  }

  const supplierId = supplierRows[0].id;
  const [existingProducts] = await pool.query(
    "SELECT COUNT(*) AS count FROM products WHERE supplier_id = ?",
    [supplierId],
  );

  if (existingProducts[0].count > 0) {
    return;
  }

  await pool.query(
    `
      INSERT INTO products
        (supplier_id, name, category, unit, price, stock, min_order_qty, description, quality_rating)
      VALUES
        (?, 'Onion', 'Vegetables', 'kg', 28.00, 200, 2, 'Fresh red onions with daily wholesale pricing.', 4.40),
        (?, 'Potato', 'Vegetables', 'kg', 24.00, 180, 2, 'Medium-size potatoes ideal for frying and snacks.', 4.30),
        (?, 'Cooking Oil', 'Groceries', 'litre', 142.00, 120, 1, 'Filtered cooking oil for daily food preparation.', 4.50),
        (?, 'Gram Flour', 'Groceries', 'kg', 72.00, 100, 1, 'Fine besan for bhaji, pakoda, and batter mixes.', 4.20)
    `,
    [supplierId, supplierId, supplierId, supplierId],
  );
}

async function initDatabase() {
  await createSchema();
  await ensureLegacySchema();
  await seedData();
  console.log("MySQL connected and schema ready");
}

module.exports = {
  pool,
  initDatabase,
};
