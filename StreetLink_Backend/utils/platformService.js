const { pool } = require("../config/db");

async function notifyUser(userId, title, message, type = "system") {
  await pool.query(
    "INSERT INTO notifications (user_id, title, message, type) VALUES (?, ?, ?, ?)",
    [userId, title, message, type],
  );
}

async function getSupplierReliability(supplierId) {
  const [[stats]] = await pool.query(
    `
      SELECT
        COUNT(*) AS total_orders,
        SUM(CASE WHEN status = 'Delivered' THEN 1 ELSE 0 END) AS delivered_orders,
        AVG(CASE WHEN rating IS NOT NULL THEN rating END) AS avg_rating
      FROM (
        SELECT o.id, o.status, r.rating
        FROM orders o
        LEFT JOIN ratings r ON r.order_id = o.id
        WHERE o.supplier_id = ?
      ) supplier_orders
    `,
    [supplierId],
  );

  const totalOrders = Number(stats.total_orders || 0);
  const deliveredOrders = Number(stats.delivered_orders || 0);
  const avgRating = Number(stats.avg_rating || 4);

  if (!totalOrders) {
    return 82;
  }

  const completionScore = (deliveredOrders / totalOrders) * 70;
  const ratingScore = (avgRating / 5) * 30;
  return Math.round(completionScore + ratingScore);
}

function buildVendorRecommendations(products, recentOrders) {
  if (!products.length) {
    return ["Add suppliers and products to start receiving AI suggestions."];
  }

  const recommendations = [];
  const cheapest = [...products].sort((a, b) => Number(a.price) - Number(b.price))[0];
  recommendations.push(
    `Lowest current price: ${cheapest.name} from ${cheapest.supplier_name} at Rs ${Number(cheapest.price).toFixed(2)} per ${cheapest.unit}.`,
  );

  const reliable = [...products].sort((a, b) => Number(b.reliability_score) - Number(a.reliability_score))[0];
  recommendations.push(
    `Most reliable supplier now: ${reliable.supplier_name} with reliability score ${reliable.reliability_score}/100.`,
  );

  if (recentOrders.length >= 2) {
    recommendations.push(
      "Your order frequency suggests using scheduled micro-deliveries for daily stock to reduce last-minute market trips.",
    );
  } else {
    recommendations.push(
      "Place at least two tracked orders to unlock stronger demand and savings insights.",
    );
  }

  return recommendations;
}

module.exports = {
  notifyUser,
  getSupplierReliability,
  buildVendorRecommendations,
};
