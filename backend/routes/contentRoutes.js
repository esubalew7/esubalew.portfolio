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
  previewResumeDocument,
  downloadResumeDocument,
} from "../controllers/contentController.js";

const router = express.Router();

router.get("/experience", getExperience);

router.get("/", getContent);

router.put("/", protect, updateContent);

// Authenticated administrator routes for CV document PDF management: upload, inline preview, and download
router.post("/resume", protect, adminOnly, uploadCvDocument, uploadResumeDocument);
router.get("/resume/preview", protect, adminOnly, previewResumeDocument);
router.get("/resume/download", protect, adminOnly, downloadResumeDocument);

router.get("/social-links", getSocialLinks);

router.put("/social-links", protect, updateSocialLinks);

export default router;
