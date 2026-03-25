const router = require("express").Router();
const { auth, authorize } = require("../middleware/authMiddleware");
const { getProducts, getSupplierProducts, addProduct, updateProduct } = require("../controllers/productController");

router.get("/", getProducts);
router.get("/mine", auth, authorize("supplier", "admin"), getSupplierProducts);
router.post("/", auth, authorize("supplier", "admin"), addProduct);
router.put("/:id", auth, authorize("supplier", "admin"), updateProduct);

module.exports = router;
