const { pool } = require("../config/db");

exports.submitRating = async (req, res) => {
  try {
    const { order_id, rating, comment = "" } = req.body;

    if (!order_id || !rating) {
      return res.status(400).json({ message: "Order and rating are required." });
    }

    if (Number(rating) < 1 || Number(rating) > 5) {
      return res.status(400).json({ message: "Rating must be between 1 and 5." });
    }

    const [[order]] = await pool.query("SELECT * FROM orders WHERE id = ? LIMIT 1", [order_id]);
    if (!order || order.vendor_id !== req.user.id) {
      return res.status(404).json({ message: "Delivered vendor order not found." });
    }

    if (order.status !== "Delivered") {
      return res.status(400).json({ message: "Ratings can only be added after delivery." });
    }

    await pool.query(
      `
        INSERT INTO ratings (order_id, vendor_id, supplier_id, rating, comment)
        VALUES (?, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE rating = VALUES(rating), comment = VALUES(comment)
      `,
      [order_id, req.user.id, order.supplier_id, rating, comment],
    );

    return res.json({ message: "Rating submitted successfully." });
  } catch (error) {
    return res.status(500).json({ message: "Unable to submit rating.", error: error.message });
  }
};

exports.getSupplierRatings = async (req, res) => {
  try {
    const [rows] = await pool.query(
      `
        SELECT r.*, u.name AS vendor_name
        FROM ratings r
        JOIN users u ON u.id = r.vendor_id
        WHERE r.supplier_id = ?
        ORDER BY r.created_at DESC
      `,
      [req.params.supplierId],
    );

    return res.json(rows);
  } catch (error) {
    return res.status(500).json({ message: "Unable to load ratings.", error: error.message });
  }
};
