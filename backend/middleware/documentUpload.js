import multer from 'multer';
import path from 'path';
import cloudinary from '../config/cloudinary.js';

/**
 * Validates the actual PDF file signature (magic bytes).
 * Standard PDF files begin with '%PDF-' (0x25 0x50 0x44 0x46 0x2D).
 * Per ISO 32000-1 (section 7.5.2), the header should appear in the first 1024 bytes.
 *
 * @param {Buffer} buffer
 * @returns {boolean}
 */
export const validatePdfSignature = (buffer) => {
  if (!buffer || !Buffer.isBuffer(buffer) || buffer.length < 5) {
    return false;
  }

  // Fast-path: Check exact header at byte 0
  const header = buffer.subarray(0, 5).toString('ascii');
  if (header === '%PDF-') {
    return true;
  }

  // Spec-compliant check: Check if %PDF- appears within the first 1024 bytes (e.g. BOM prefix)
  const prefix = buffer.subarray(0, Math.min(buffer.length, 1024)).toString('ascii');
  return prefix.includes('%PDF-');
};

/**
 * Uploads a validated PDF file buffer to Cloudinary using raw resource storage.
 *
 * @param {Buffer} fileBuffer
 * @param {string} originalName
 * @returns {Promise<object>}
 */
export const uploadPdfToCloudinary = (fileBuffer, originalName) => {
  return new Promise((resolve, reject) => {
    // Sanitize base filename and prevent path traversal
    const ext = path.extname(originalName || '').toLowerCase() || '.pdf';
    const baseName = path.basename(originalName || 'resume', ext)
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .substring(0, 50);

    const timestamp = Date.now();
    // Include .pdf in the public_id so Cloudinary raw delivery URL preserves the extension
    const uniquePublicId = `cv_${timestamp}_${baseName}.pdf`;

    const uploadStream = cloudinary.uploader.upload_stream(
      {
        resource_type: 'raw',
        folder: process.env.CLOUDINARY_CV_FOLDER || 'portfolio-cv',
        public_id: uniquePublicId,
        use_filename: false,
        unique_filename: false,
      },
      (error, result) => {
        if (error) {
          return reject(error);
        }
        resolve(result);
      }
    );

    uploadStream.end(fileBuffer);
  });
};

/**
 * Safely removes a raw asset from Cloudinary (used for rollback on database failure).
 *
 * @param {string} publicId
 * @returns {Promise<object>}
 */
export const deleteCloudinaryRawAsset = async (publicId) => {
  if (!publicId) return null;
  return cloudinary.uploader.destroy(publicId, { resource_type: 'raw' });
};

// Multer memory storage configuration (keeps file in RAM for magic-byte inspection before Cloudinary upload)
const storage = multer.memoryStorage();

const fileFilter = (req, file, cb) => {
  // Validate extension
  const ext = path.extname(file.originalname || '').toLowerCase();
  if (ext !== '.pdf') {
    return cb(new Error('Invalid file extension. Only .pdf files are permitted.'));
  }

  // Validate reported MIME type
  if (file.mimetype !== 'application/pdf') {
    return cb(new Error('Invalid MIME type. Only application/pdf is permitted.'));
  }

  cb(null, true);
};

// 10 MB maximum size limit
const multerInstance = multer({
  storage,
  limits: {
    fileSize: 10 * 1024 * 1024, // 10 MB
    files: 1,
  },
  fileFilter,
});

/**
 * Express middleware that handles multipart form upload, enforces limits,
 * and validates the PDF binary signature before passing control to the controller.
 */
export const uploadCvDocument = (req, res, next) => {
  multerInstance.single('file')(req, res, (err) => {
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({
          success: false,
          message: 'File size exceeds maximum limit of 10 MB',
        });
      }
      return res.status(400).json({
        success: false,
        message: `Upload error: ${err.message}`,
      });
    } else if (err) {
      return res.status(400).json({
        success: false,
        message: err.message,
      });
    }

    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: 'No document file uploaded. Please provide a PDF file with field name "file".',
      });
    }

    // Verify magic bytes (prevent renamed executable or text files from being uploaded)
    if (!validatePdfSignature(req.file.buffer)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid PDF file signature. The file is corrupted or not a genuine PDF document.',
      });
    }

    next();
  });
};

export default uploadCvDocument;
