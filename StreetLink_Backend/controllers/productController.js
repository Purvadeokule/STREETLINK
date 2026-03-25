const { pool } = require("../config/db");
const { getSupplierReliability } = require("../utils/platformService");

exports.getProducts = async (req, res) => {
  try {
    const { q = "", category = "", supplier_id } = req.query;
    const params = [];
    const filters = ["p.is_active = 1", "u.role = 'supplier'", "u.status = 'approved'"];

    if (q) {
      filters.push("(p.name LIKE ? OR p.category LIKE ? OR u.business_name LIKE ?)");
      params.push(`%${q}%`, `%${q}%`, `%${q}%`);
    }

    if (category) {
      filters.push("p.category = ?");
      params.push(category);
    }

    if (supplier_id) {
      filters.push("p.supplier_id = ?");
      params.push(supplier_id);
    }

    const [products] = await pool.query(
      `
        SELECT
          p.*,
          u.name AS supplier_name,
          u.business_name,
          u.location AS supplier_location,
          COALESCE(AVG(r.rating), p.quality_rating) AS live_rating
        FROM products p
        JOIN users u ON u.id = p.supplier_id
        LEFT JOIN ratings r ON r.supplier_id = p.supplier_id
        WHERE ${filters.join(" AND ")}
        GROUP BY p.id
        ORDER BY p.price ASC, live_rating DESC
      `,
      params,
    );

    const enriched = [];
    for (const product of products) {
      enriched.push({
        ...product,
        reliability_score: await getSupplierReliability(product.supplier_id),
      });
    }

    return res.json(enriched);
  } catch (error) {
    return res.status(500).json({ message: "Unable to load products.", error: error.message });
  }
};

exports.getSupplierProducts = async (req, res) => {
  try {
    const supplierId = req.user.role === "supplier" ? req.user.id : req.query.supplier_id;
    const [products] = await pool.query(
      "SELECT * FROM products WHERE supplier_id = ? ORDER BY updated_at DESC",
      [supplierId],
    );

    return res.json(products);
  } catch (error) {
    return res.status(500).json({ message: "Unable to load supplier products.", error: error.message });
  }
};

exports.addProduct = async (req, res) => {
  try {
    const {
      name,
      category,
      unit = "kg",
      price,
      stock,
      min_order_qty = 1,
      description = "",
      quality_rating = 4,
    } = req.body;

    if (!name || !category || !price || stock == null) {
      return res.status(400).json({ message: "Name, category, price, and stock are required." });
    }

    const supplierId = req.user.role === "supplier" ? req.user.id : req.body.supplier_id;
    await pool.query(
      `
        INSERT INTO products
          (supplier_id, name, category, unit, price, stock, min_order_qty, description, quality_rating)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
      [supplierId, name, category, unit, price, stock, min_order_qty, description, quality_rating],
    );

    return res.status(201).json({ message: "Product added successfully." });
  } catch (error) {
    return res.status(500).json({ message: "Unable to add product.", error: error.message });
  }
};

exports.updateProduct = async (req, res) => {
  try {
    const { id } = req.params;
    const [rows] = await pool.query("SELECT * FROM products WHERE id = ? LIMIT 1", [id]);

    if (!rows.length) {
      return res.status(404).json({ message: "Product not found." });
    }

    const product = rows[0];
    if (req.user.role === "supplier" && product.supplier_id !== req.user.id) {
      return res.status(403).json({ message: "You can only update your own products." });
    }

    const updates = {
      name: req.body.name ?? product.name,
      category: req.body.category ?? product.category,
      unit: req.body.unit ?? product.unit,
      price: req.body.price ?? product.price,
      stock: req.body.stock ?? product.stock,
      min_order_qty: req.body.min_order_qty ?? product.min_order_qty,
      description: req.body.description ?? product.description,
      quality_rating: req.body.quality_rating ?? product.quality_rating,
      is_active: req.body.is_active ?? product.is_active,
    };

    await pool.query(
      `
        UPDATE products
        SET name = ?, category = ?, unit = ?, price = ?, stock = ?, min_order_qty = ?,
            description = ?, quality_rating = ?, is_active = ?
        WHERE id = ?
      `,
      [
        updates.name,
        updates.category,
        updates.unit,
        updates.price,
        updates.stock,
        updates.min_order_qty,
        updates.description,
        updates.quality_rating,
        updates.is_active,
        id,
      ],
    );

    return res.json({ message: "Product updated successfully." });
  } catch (error) {
    return res.status(500).json({ message: "Unable to update product.", error: error.message });
  }
};
