import { Router, type Request, type Response, type NextFunction } from "express";
import multer from "multer";
import { auth } from "../middlewares/auth";
import { sanitizeRouteParams } from "../middlewares/sanitize";
import { uploadImage } from "../controllers/upload.controller";
import { MAX_UPLOAD_BYTES } from "../services/upload.service";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_UPLOAD_BYTES,
    files: 1,
    fields: 5,
  },
});

/** Wrap multer so its errors (size limit, unexpected field) reach errorHandler. */
function singleImage(req: Request, res: Response, next: NextFunction): void {
  upload.single("image")(req, res, (error: unknown) => {
    if (error) {
      next(error);
      return;
    }
    next();
  });
}

const router = Router();

router.use(auth, sanitizeRouteParams);

router.post("/", singleImage, uploadImage);

export default router;
