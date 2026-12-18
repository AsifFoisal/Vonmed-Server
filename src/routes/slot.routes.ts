import { Router } from "express";
import { auth } from "../middlewares/auth";
import { requireRole } from "../middlewares/requireRole";
import { sanitizeRouteParams } from "../middlewares/sanitize";
import { validate } from "../middlewares/validate";
import {
  getMySlots,
  patchSlot,
  postSlot,
  removeSlot,
} from "../controllers/slot.controller";
import {
  createSlotSchema,
  slotsMineQuerySchema,
  updateSlotSchema,
} from "../validators/slot.validator";

const router = Router();

// Doctor/operator schedule management — identity always derived from req.user.
router.use(auth, requireRole("operator"), sanitizeRouteParams);

router.post("/", validate(createSlotSchema), postSlot);
router.get("/mine", validate(slotsMineQuerySchema, "query"), getMySlots);
router.patch("/:id", validate(updateSlotSchema), patchSlot);
router.delete("/:id", removeSlot);

export default router;
