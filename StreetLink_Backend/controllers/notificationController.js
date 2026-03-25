const { pool } = require("../config/db");

exports.getNotifications = async (req, res) => {
  try {
    const [rows] = await pool.query(
      "SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 20",
      [req.user.id],
    );

    return res.json(rows);
  } catch (error) {
    return res.status(500).json({ message: "Unable to load notifications.", error: error.message });
  }
};

exports.markAsRead = async (req, res) => {
  try {
    await pool.query(
      "UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?",
      [req.params.id, req.user.id],
    );

    return res.json({ message: "Notification marked as read." });
  } catch (error) {
    return res.status(500).json({ message: "Unable to update notification.", error: error.message });
  }
};
