const router = require("express").Router();
const { auth, authorize } = require("../middleware/authMiddleware");
const { getUsers, updateUserStatus } = require("../controllers/adminController");

router.get("/users", auth, authorize("admin"), getUsers);
router.patch("/users/:id/status", auth, authorize("admin"), updateUserStatus);

module.exports = router;
