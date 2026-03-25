const { pool } = require("../config/db");
const { notifyUser } = require("../utils/platformService");

exports.pay = async (req, res) => {
  try {
    const { order_id, method = "UPI" } = req.body;
    const [[order]] = await pool.query("SELECT * FROM orders WHERE id = ? LIMIT 1", [order_id]);

    if (!order) {
      return res.status(404).json({ message: "Order not found." });
    }

    const canPay = req.user.role === "admin" || order.vendor_id === req.user.id;
    if (!canPay) {
      return res.status(403).json({ message: "You cannot pay for this order." });
    }

    if (order.payment_status === "Paid") {
      return res.status(400).json({ message: "Payment already completed for this order." });
    }

    const reference = `SL-${Date.now()}`;
    await pool.query(
      `
        INSERT INTO payments (order_id, amount, method, status, reference)
        VALUES (?, ?, ?, 'Success', ?)
      `,
      [order_id, order.total_amount, method, reference],
    );

    await pool.query("UPDATE orders SET payment_status = 'Paid' WHERE id = ?", [order_id]);

    await notifyUser(order.vendor_id, "Payment successful", `Payment received for order #${order_id}.`, "payment");
    await notifyUser(order.supplier_id, "Payment update", `Order #${order_id} has been marked paid.`, "payment");

    return res.json({
      message: "Payment processed successfully.",
      receipt: {
        order_id,
        amount: Number(order.total_amount),
        method,
        reference,
      },
    });
  } catch (error) {
    return res.status(500).json({ message: "Unable to process payment.", error: error.message });
  }
};

exports.getPayments = async (req, res) => {
  try {
    let whereClause = "";
    let params = [];

    if (req.user.role === "vendor") {
      whereClause = "WHERE o.vendor_id = ?";
      params = [req.user.id];
    } else if (req.user.role === "supplier") {
      whereClause = "WHERE o.supplier_id = ?";
      params = [req.user.id];
    }

    const [payments] = await pool.query(
      `
        SELECT p.*, o.status AS order_status, o.payment_status, o.vendor_id, o.supplier_id
        FROM payments p
        JOIN orders o ON o.id = p.order_id
        ${whereClause}
        ORDER BY p.created_at DESC
      `,
      params,
    );

    return res.json(payments);
  } catch (error) {
    return res.status(500).json({ message: "Unable to load payments.", error: error.message });
  }
};
