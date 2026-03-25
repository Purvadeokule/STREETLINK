const { pool } = require("../config/db");

exports.sendMessage = async (req, res) => {
  try {
    const { receiver_id, order_id = null, message } = req.body;

    if (!receiver_id || !message) {
      return res.status(400).json({ message: "Receiver and message are required." });
    }

    await pool.query(
      "INSERT INTO messages (sender_id, receiver_id, order_id, message) VALUES (?, ?, ?, ?)",
      [req.user.id, receiver_id, order_id, message],
    );

    return res.status(201).json({ message: "Message sent." });
  } catch (error) {
    return res.status(500).json({ message: "Unable to send message.", error: error.message });
  }
};

exports.getMessages = async (req, res) => {
  try {
    const [rows] = await pool.query(
      `
        SELECT
          m.*,
          sender.name AS sender_name,
          receiver.name AS receiver_name
        FROM messages m
        JOIN users sender ON sender.id = m.sender_id
        JOIN users receiver ON receiver.id = m.receiver_id
        WHERE m.sender_id = ? OR m.receiver_id = ?
        ORDER BY m.created_at DESC
        LIMIT 30
      `,
      [req.user.id, req.user.id],
    );

    return res.json(rows);
  } catch (error) {
    return res.status(500).json({ message: "Unable to load messages.", error: error.message });
  }
};
