const express = require("express");
const protect = require("../middleware/auth.middleware");
const ctrl = require("../controllers/notification.controller");

const router = express.Router();

router.use(protect);

router.get("/", ctrl.listMine);
router.put("/:id/read", ctrl.markRead);

module.exports = router;
