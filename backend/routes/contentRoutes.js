import express from "express";
import protect, { adminOnly } from "../middleware/authMiddleware.js";
import { uploadCvDocument } from "../middleware/documentUpload.js";
import {
  getContent,
  getExperience,
  updateContent,
  getSocialLinks,
  updateSocialLinks,
  uploadResumeDocument,
} from "../controllers/contentController.js";

const router = express.Router();

router.get("/experience", getExperience);

router.get("/", getContent);

router.put("/", protect, updateContent);

// Authenticated administrator route for CV document PDF upload and multi-field synchronization
router.post("/resume", protect, adminOnly, uploadCvDocument, uploadResumeDocument);

router.get("/social-links", getSocialLinks);

router.put("/social-links", protect, updateSocialLinks);

export default router;
