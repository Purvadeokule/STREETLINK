const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { pool } = require("../config/db");

function createToken(user) {
  return jwt.sign(
    {
      id: user.id,
      role: user.role,
      status: user.status,
    },
    process.env.JWT_SECRET,
    { expiresIn: "1d" },
  );
}

exports.register = async (req, res) => {
  try {
    const {
      name,
      email,
      phone,
      password,
      role = "vendor",
      preferred_language = "English",
      business_name = null,
      location = null,
    } = req.body;

    if (!name || !email || !phone || !password) {
      return res.status(400).json({ message: "Name, email, phone, and password are required." });
    }

    if (!["vendor", "supplier", "admin"].includes(role)) {
      return res.status(400).json({ message: "Invalid role selected." });
    }

    const [existingUsers] = await pool.query("SELECT id FROM users WHERE email = ? LIMIT 1", [email]);
    if (existingUsers.length) {
      return res.status(409).json({ message: "An account with this email already exists." });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const status = role === "supplier" ? "pending" : "approved";

    const [result] = await pool.query(
      `
        INSERT INTO users
          (name, email, phone, password, role, status, preferred_language, business_name, location)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
      [name, email, phone, hashedPassword, role, status, preferred_language, business_name, location],
    );

    return res.status(201).json({
      message: role === "supplier"
        ? "Supplier account created and waiting for admin approval."
        : "Account created successfully.",
      token: createToken({ id: result.insertId, role, status }),
    });
  } catch (error) {
    return res.status(500).json({ message: "Registration failed.", error: error.message });
  }
};

exports.login = async (req, res) => {
  try {
    const { email, password } = req.body;
    const [rows] = await pool.query("SELECT * FROM users WHERE email = ? LIMIT 1", [email]);

    if (!rows.length) {
      return res.status(401).json({ message: "Invalid email or password." });
    }

    const user = rows[0];
    const isValid = await bcrypt.compare(password, user.password);

    if (!isValid) {
      return res.status(401).json({ message: "Invalid email or password." });
    }

    if (user.status === "blocked") {
      return res.status(403).json({ message: "Your account has been blocked by the admin." });
    }

    return res.json({
      message: user.status === "pending"
        ? "Logged in. Supplier access is limited until admin approval."
        : "Login successful.",
      token: createToken(user),
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        status: user.status,
        business_name: user.business_name,
        preferred_language: user.preferred_language,
      },
    });
  } catch (error) {
    return res.status(500).json({ message: "Login failed.", error: error.message });
  }
};

exports.me = async (req, res) => {
  try {
    const [rows] = await pool.query(
      `
        SELECT id, name, email, phone, role, status, preferred_language, business_name, location, created_at
        FROM users
        WHERE id = ?
        LIMIT 1
      `,
      [req.user.id],
    );

    if (!rows.length) {
      return res.status(404).json({ message: "User not found." });
    }

    return res.json(rows[0]);
  } catch (error) {
    return res.status(500).json({ message: "Unable to fetch profile.", error: error.message });
  }
};
