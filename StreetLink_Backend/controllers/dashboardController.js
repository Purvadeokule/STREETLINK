const { pool } = require("../config/db");
const { buildVendorRecommendations, getSupplierReliability } = require("../utils/platformService");

exports.getDashboard = async (req, res) => {
  try {
    if (req.user.role === "vendor") {
      const [[summary]] = await pool.query(
        `
          SELECT
            COUNT(*) AS total_orders,
            SUM(total_amount) AS total_spend,
            SUM(CASE WHEN status IN ('Pending', 'Confirmed', 'Dispatched') THEN 1 ELSE 0 END) AS active_orders,
            SUM(CASE WHEN payment_status = 'Paid' THEN total_amount ELSE 0 END) AS paid_spend
          FROM orders
          WHERE vendor_id = ?
        `,
        [req.user.id],
      );

      const [recentOrders] = await pool.query(
        `
          SELECT o.id, o.status, o.total_amount, o.created_at, p.name AS product_name
          FROM orders o
          JOIN order_items oi ON oi.order_id = o.id
          JOIN products p ON p.id = oi.product_id
          WHERE o.vendor_id = ?
          ORDER BY o.created_at DESC
          LIMIT 5
        `,
        [req.user.id],
      );

      const [products] = await pool.query(
        `
          SELECT p.*, u.business_name AS supplier_name
          FROM products p
          JOIN users u ON u.id = p.supplier_id
          WHERE p.is_active = 1 AND u.status = 'approved'
          ORDER BY p.price ASC
          LIMIT 10
        `,
      );

      const enrichedProducts = [];
      for (const product of products) {
        enrichedProducts.push({
          ...product,
          reliability_score: await getSupplierReliability(product.supplier_id),
        });
      }

      return res.json({
        role: "vendor",
        summary: {
          total_orders: Number(summary.total_orders || 0),
          total_spend: Number(summary.total_spend || 0),
          active_orders: Number(summary.active_orders || 0),
          estimated_savings: Number(summary.total_spend || 0) * 0.18,
        },
        recentOrders,
        recommendations: buildVendorRecommendations(enrichedProducts, recentOrders),
      });
    }

    if (req.user.role === "supplier") {
      const [[summary]] = await pool.query(
        `
          SELECT
            COUNT(*) AS total_orders,
            SUM(total_amount) AS revenue,
            SUM(CASE WHEN status = 'Pending' THEN 1 ELSE 0 END) AS pending_orders,
            SUM(CASE WHEN status = 'Delivered' THEN 1 ELSE 0 END) AS delivered_orders
          FROM orders
          WHERE supplier_id = ?
        `,
        [req.user.id],
      );

      const [[inventory]] = await pool.query(
        `
          SELECT
            COUNT(*) AS product_count,
            SUM(stock) AS total_stock,
            AVG(price) AS average_price
          FROM products
          WHERE supplier_id = ?
        `,
        [req.user.id],
      );

      return res.json({
        role: "supplier",
        summary: {
          total_orders: Number(summary.total_orders || 0),
          revenue: Number(summary.revenue || 0),
          pending_orders: Number(summary.pending_orders || 0),
          delivered_orders: Number(summary.delivered_orders || 0),
          reliability_score: await getSupplierReliability(req.user.id),
          product_count: Number(inventory.product_count || 0),
        },
        recommendations: [
          "Keep high-demand items above minimum stock to support micro-delivery scheduling.",
          "Confirm orders quickly to improve your supplier reliability score and ranking.",
        ],
      });
    }

    const [[userSummary]] = await pool.query(
      `
        SELECT
          SUM(CASE WHEN role = 'vendor' THEN 1 ELSE 0 END) AS vendors,
          SUM(CASE WHEN role = 'supplier' THEN 1 ELSE 0 END) AS suppliers,
          SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending_approvals
        FROM users
      `,
    );

    const [[orderSummary]] = await pool.query(
      `
        SELECT
          COUNT(*) AS total_orders,
          SUM(total_amount) AS gm_value,
          SUM(CASE WHEN payment_status = 'Paid' THEN total_amount ELSE 0 END) AS paid_volume
        FROM orders
      `,
    );

    return res.json({
      role: "admin",
      summary: {
        vendors: Number(userSummary.vendors || 0),
        suppliers: Number(userSummary.suppliers || 0),
        pending_approvals: Number(userSummary.pending_approvals || 0),
        total_orders: Number(orderSummary.total_orders || 0),
        gm_value: Number(orderSummary.gm_value || 0),
        paid_volume: Number(orderSummary.paid_volume || 0),
      },
      recommendations: [
        "Approve verified suppliers quickly to expand price comparison coverage for vendors.",
        "Track blocked or pending accounts regularly to keep procurement records trustworthy.",
      ],
    });
  } catch (error) {
    return res.status(500).json({ message: "Unable to load dashboard data.", error: error.message });
  }
};
