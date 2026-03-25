const { pool } = require("../config/db");
const { notifyUser } = require("../utils/platformService");

exports.getUsers = async (_req, res) => {
  try {
    const [rows] = await pool.query(
      `
        SELECT id, name, email, phone, role, status, preferred_language, business_name, location, created_at
        FROM users
        ORDER BY created_at DESC
      `,
    );

    return res.json(rows);
  } catch (error) {
    return res.status(500).json({ message: "Unable to load users.", error: error.message });
  }
};

exports.updateUserStatus = async (req, res) => {
  try {
    const { status } = req.body;
    if (!["approved", "pending", "blocked"].includes(status)) {
      return res.status(400).json({ message: "Invalid status." });
    }

    const [[user]] = await pool.query("SELECT * FROM users WHERE id = ? LIMIT 1", [req.params.id]);
    if (!user) {
      return res.status(404).json({ message: "User not found." });
    }

    await pool.query("UPDATE users SET status = ? WHERE id = ?", [status, req.params.id]);
    await notifyUser(user.id, "Account status update", `Your StreetLink account is now ${status}.`, "admin");

    return res.json({ message: "User status updated successfully." });
  } catch (error) {
    return res.status(500).json({ message: "Unable to update user status.", error: error.message });
  }
};
