const router = require("express").Router();
const { auth, authorize } = require("../middleware/authMiddleware");
const { submitRating, getSupplierRatings } = require("../controllers/ratingController");

router.post("/", auth, authorize("vendor", "admin"), submitRating);
router.get("/:supplierId", getSupplierRatings);

module.exports = router;
