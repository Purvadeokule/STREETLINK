const { pool } = require("../config/db");
const { notifyUser } = require("../utils/platformService");

async function fetchOrderDetails(orderId) {
  const [orders] = await pool.query(
    `
      SELECT
        o.id,
        o.vendor_id,
        o.supplier_id,
        o.total_amount,
        COALESCE(o.payment_status, 'Pending') AS payment_status,
        o.scheduled_for,
        o.delivery_address,
        o.notes,
        COALESCE(o.status, 'Pending') AS status,
        o.created_at,
        o.updated_at,
        vendor.name AS vendor_name,
        vendor.business_name AS vendor_business,
        supplier.name AS supplier_name,
        supplier.business_name AS supplier_business,
        p.name AS product_name,
        oi.quantity,
        oi.unit_price,
        oi.subtotal
      FROM orders o
      JOIN users vendor ON vendor.id = o.vendor_id
      JOIN users supplier ON supplier.id = o.supplier_id
      JOIN order_items oi ON oi.order_id = o.id
      JOIN products p ON p.id = oi.product_id
      WHERE o.id = ?
      LIMIT 1
    `,
    [orderId],
  );

  return orders[0];
}

exports.placeOrder = async (req, res) => {
  try {
    const { product_id, quantity, scheduled_for = null, delivery_address = "", notes = "" } = req.body;

    if (!product_id || !quantity) {
      return res.status(400).json({ message: "Product and quantity are required." });
    }

    const [[product]] = await pool.query(
      `
        SELECT p.*, u.status AS supplier_status, u.role AS supplier_role
        FROM products p
        JOIN users u ON u.id = p.supplier_id
        WHERE p.id = ?
        LIMIT 1
      `,
      [product_id],
    );

    if (!product || product.supplier_status !== "approved" || product.supplier_role !== "supplier") {
      return res.status(404).json({ message: "Product not available from an approved supplier." });
    }

    if (Number(quantity) < Number(product.min_order_qty)) {
      return res.status(400).json({ message: `Minimum order quantity is ${product.min_order_qty}.` });
    }

    if (Number(product.stock) < Number(quantity)) {
      return res.status(400).json({ message: "Requested quantity is not in stock." });
    }

    const totalAmount = Number(product.price) * Number(quantity);
    const [orderResult] = await pool.query(
      `
        INSERT INTO orders
          (vendor_id, supplier_id, total_amount, scheduled_for, delivery_address, notes)
        VALUES (?, ?, ?, ?, ?, ?)
      `,
      [req.user.id, product.supplier_id, totalAmount, scheduled_for || null, delivery_address, notes],
    );

    await pool.query(
      `
        INSERT INTO order_items (order_id, product_id, quantity, unit_price, subtotal)
        VALUES (?, ?, ?, ?, ?)
      `,
      [orderResult.insertId, product_id, quantity, product.price, totalAmount],
    );

    await pool.query("UPDATE products SET stock = stock - ? WHERE id = ?", [quantity, product_id]);

    await notifyUser(req.user.id, "Order placed", `Order #${orderResult.insertId} was placed successfully.`, "order");
    await notifyUser(product.supplier_id, "New vendor order", `A new order #${orderResult.insertId} is waiting for confirmation.`, "order");

    const order = await fetchOrderDetails(orderResult.insertId);
    return res.status(201).json({ message: "Order placed successfully.", order });
  } catch (error) {
    return res.status(500).json({ message: "Unable to place order.", error: error.message });
  }
};

exports.getOrders = async (req, res) => {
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

    const [orders] = await pool.query(
      `
        SELECT
          o.id,
          o.vendor_id,
          o.supplier_id,
          o.total_amount,
          COALESCE(o.payment_status, 'Pending') AS payment_status,
          o.scheduled_for,
          o.delivery_address,
          o.notes,
          COALESCE(o.status, 'Pending') AS status,
          o.created_at,
          o.updated_at,
          vendor.name AS vendor_name,
          vendor.business_name AS vendor_business,
          supplier.name AS supplier_name,
          supplier.business_name AS supplier_business,
          p.name AS product_name,
          p.category,
          oi.quantity,
          oi.unit_price
        FROM orders o
        JOIN users vendor ON vendor.id = o.vendor_id
        JOIN users supplier ON supplier.id = o.supplier_id
        JOIN order_items oi ON oi.order_id = o.id
        JOIN products p ON p.id = oi.product_id
        ${whereClause}
        ORDER BY o.created_at DESC
      `,
      params,
    );

    return res.json(orders);
  } catch (error) {
    return res.status(500).json({ message: "Unable to load orders.", error: error.message });
  }
};

exports.updateOrderStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;
    const allowedStatuses = ["Confirmed", "Dispatched", "Delivered", "Cancelled"];

    if (!allowedStatuses.includes(status)) {
      return res.status(400).json({ message: "Invalid order status." });
    }

    const [[order]] = await pool.query("SELECT * FROM orders WHERE id = ? LIMIT 1", [id]);
    if (!order) {
      return res.status(404).json({ message: "Order not found." });
    }

    const canManage = req.user.role === "admin"
      || (req.user.role === "supplier" && order.supplier_id === req.user.id)
      || (req.user.role === "vendor" && order.vendor_id === req.user.id && status === "Cancelled");

    if (!canManage) {
      return res.status(403).json({ message: "You are not allowed to update this order." });
    }

    await pool.query("UPDATE orders SET status = ? WHERE id = ?", [status, id]);

    if (status === "Cancelled") {
      const [[item]] = await pool.query("SELECT * FROM order_items WHERE order_id = ? LIMIT 1", [id]);
      if (item) {
        await pool.query("UPDATE products SET stock = stock + ? WHERE id = ?", [item.quantity, item.product_id]);
      }
    }

    await notifyUser(order.vendor_id, "Order update", `Order #${id} is now ${status}.`, "order");
    await notifyUser(order.supplier_id, "Order update", `Order #${id} is now ${status}.`, "order");

    return res.json({ message: "Order status updated successfully." });
  } catch (error) {
    return res.status(500).json({ message: "Unable to update order status.", error: error.message });
  }
};
