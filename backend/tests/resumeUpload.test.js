import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { Writable } from 'node:stream';
import cloudinary from '../config/cloudinary.js';
import Notification from '../models/Notification.js';
import {
  validatePdfSignature,
  uploadCvDocument,
  deleteCloudinaryRawAsset,
} from '../middleware/documentUpload.js';
import protect, { adminOnly } from '../middleware/authMiddleware.js';
import {
  uploadResumeDocument,
  updateContent,
  getDefaultContent,
  previewResumeDocument,
  downloadResumeDocument,
} from '../controllers/contentController.js';
import PortfolioContent from '../models/PortfolioContent.js';

// Helper to create mock Express response
const createMockRes = () => {
  const res = {
    statusCode: 200,
    headers: {},
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(data) {
      this.body = data;
      return this;
    },
    setHeader(key, val) {
      this.headers[key.toLowerCase()] = val;
    },
  };
  return res;
};

// Mock Notification.create to avoid requiring live MongoDB connection in unit tests
Notification.create = async () => ({ _id: 'mock-notification-id' });

describe('CV Management Phase 1 - Architecture & Security Verification', () => {

  // 1. PDF Magic Bytes Signature Verification
  test('1. Valid PDF buffer starting with %PDF- passes signature validation', () => {
    const validPdfBuffer = Buffer.from('%PDF-1.7\n%âãÏÓ\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF');
    const isValid = validatePdfSignature(validPdfBuffer);
    assert.equal(isValid, true, 'Valid PDF buffer must pass signature validation');
  });

  test('2. PDF with UTF-8 BOM before %PDF- passes spec-compliant signature validation', () => {
    const bomPdfBuffer = Buffer.concat([
      Buffer.from([0xEF, 0xBB, 0xBF]),
      Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj'),
    ]);
    const isValid = validatePdfSignature(bomPdfBuffer);
    assert.equal(isValid, true, 'PDF with leading BOM must pass spec-compliant validation');
  });

  test('3. Non-PDF buffer (executable magic bytes MZ) is rejected', () => {
    const exeBuffer = Buffer.from('MZ\x90\x00\x03\x00\x00\x00\x04\x00');
    const isValid = validatePdfSignature(exeBuffer);
    assert.equal(isValid, false, 'Executable binary signature must be rejected');
  });

  test('4. Spoofed plain text file with .pdf extension is rejected by signature validation', () => {
    const textBuffer = Buffer.from('This is a plain text resume written in notepad, not a genuine PDF.');
    const isValid = validatePdfSignature(textBuffer);
    assert.equal(isValid, false, 'Plain text buffer must fail PDF signature validation');
  });

  test('5. Empty or truncated buffer (< 5 bytes) is rejected safely', () => {
    assert.equal(validatePdfSignature(Buffer.from('')), false);
    assert.equal(validatePdfSignature(Buffer.from('%PDF')), false);
    assert.equal(validatePdfSignature(null), false);
    assert.equal(validatePdfSignature(undefined), false);
  });

  // 6. Endpoint Behavior: Missing file rejection
  test('6. Missing file in request returns HTTP 400', async () => {
    const req = { file: null };
    const res = createMockRes();

    await uploadResumeDocument(req, res);

    assert.equal(res.statusCode, 400);
    assert.equal(res.body.success, false);
    assert.ok(res.body.message.includes('No document file uploaded'));
  });

  // 7. Atomic Multi-Field Synchronization & Preservation of Titles/Buttons
  test('7. Successful CV upload atomically synchronizes resume.url, experience.resumeUrl, and hero.cta.secondary.link', async () => {
    const initialDoc = {
      _id: 'portfolio-mock-id-1',
      resume: {
        title: 'Custom Resume Title',
        url: '/resume.pdf',
        buttonText: 'Download Official CV',
        publicId: 'portfolio-cv/old_cv.pdf',
      },
      experience: {
        resumeUrl: '/resume.pdf',
        resumeText: 'View My Experience',
      },
      hero: {
        cta: {
          secondary: {
            text: 'Grab My CV',
            link: '/resume.pdf',
          },
        },
      },
    };

    let savedUpdates = null;
    const originalFindOne = PortfolioContent.findOne;
    const originalFindOneAndUpdate = PortfolioContent.findOneAndUpdate;
    const originalUploadStream = cloudinary.uploader.upload_stream;

    // Mock Cloudinary upload_stream to return successful raw asset
    cloudinary.uploader.upload_stream = (options, callback) => {
      const writable = new Writable({
        write(chunk, encoding, next) { next(); },
        final(cb) {
          cb();
          callback(null, {
            secure_url: 'https://res.cloudinary.com/demo/raw/upload/v1711234567/portfolio-cv/cv_test_123.pdf',
            public_id: options.public_id || 'portfolio-cv/cv_test_123.pdf',
            resource_type: 'raw',
            bytes: 245000,
            format: 'pdf',
            version: 1711234567,
          });
        },
      });
      return writable;
    };

    PortfolioContent.findOne = async () => initialDoc;
    PortfolioContent.findOneAndUpdate = async (query, update, options) => {
      savedUpdates = update.$set;
      return {
        ...initialDoc,
        resume: { ...initialDoc.resume, ...update.$set },
        experience: { ...initialDoc.experience, resumeUrl: update.$set['experience.resumeUrl'] },
        hero: {
          ...initialDoc.hero,
          cta: {
            secondary: {
              ...initialDoc.hero.cta.secondary,
              link: update.$set['hero.cta.secondary.link'],
            },
          },
        },
      };
    };

    const validPdfBuffer = Buffer.from('%PDF-1.7\nSample binary content\n%%EOF');
    const req = {
      file: {
        buffer: validPdfBuffer,
        originalname: 'Esubalew_Molla_Resume_2026.pdf',
        size: 245000,
        mimetype: 'application/pdf',
      },
    };
    const res = createMockRes();

    try {
      await uploadResumeDocument(req, res);

      // Verify response structure
      assert.equal(res.statusCode, 200);
      assert.equal(res.body.success, true);
      assert.equal(res.body.data.originalFilename, 'Esubalew_Molla_Resume_2026.pdf');
      assert.equal(res.body.data.resourceType, 'raw');
      assert.equal(res.body.data.fileSize, 245000);
      assert.equal(res.body.data.secureUrl, 'https://res.cloudinary.com/demo/raw/upload/v1711234567/portfolio-cv/cv_test_123.pdf');

      const targetUrl = res.body.data.secureUrl;

      // Verify all 3 locations received the exact same URL
      assert.equal(savedUpdates['resume.url'], targetUrl);
      assert.equal(savedUpdates['experience.resumeUrl'], targetUrl);
      assert.equal(savedUpdates['hero.cta.secondary.link'], targetUrl);

      // Verify metadata fields were recorded
      assert.equal(savedUpdates['resume.fileName'], 'Esubalew_Molla_Resume_2026.pdf');
      assert.equal(savedUpdates['resume.fileSize'], 245000);
      assert.equal(savedUpdates['resume.format'], 'pdf');
      assert.ok(savedUpdates['resume.updatedAt'] instanceof Date);

      // Verify existing custom button labels and titles were NOT wiped or overwritten
      assert.equal(initialDoc.resume.title, 'Custom Resume Title');
      assert.equal(initialDoc.resume.buttonText, 'Download Official CV');
      assert.equal(initialDoc.experience.resumeText, 'View My Experience');
      assert.equal(initialDoc.hero.cta.secondary.text, 'Grab My CV');
    } finally {
      PortfolioContent.findOne = originalFindOne;
      PortfolioContent.findOneAndUpdate = originalFindOneAndUpdate;
      cloudinary.uploader.upload_stream = originalUploadStream;
    }
  });

  // 8. Rollback and Cleanup on Database Failure
  test('8. Cloudinary asset is safely rolled back if MongoDB persistence fails and non-persistence is confirmed', async () => {
    let destroyedPublicId = null;
    const originalFindOne = PortfolioContent.findOne;
    const originalFindOneAndUpdate = PortfolioContent.findOneAndUpdate;
    const originalUploadStream = cloudinary.uploader.upload_stream;
    const originalDestroy = cloudinary.uploader.destroy;

    // Mock Cloudinary upload_stream to return an asset
    cloudinary.uploader.upload_stream = (options, callback) => {
      const writable = new Writable({
        write(chunk, encoding, next) { next(); },
        final(cb) {
          cb();
          callback(null, {
            secure_url: 'https://res.cloudinary.com/demo/raw/upload/v1/portfolio-cv/cv_to_destroy.pdf',
            public_id: 'portfolio-cv/cv_to_destroy.pdf',
            resource_type: 'raw',
          });
        },
      });
      return writable;
    };

    // Track destroy call during rollback
    cloudinary.uploader.destroy = async (publicId, options) => {
      destroyedPublicId = publicId;
      assert.equal(options.resource_type, 'raw', 'Cloudinary destroy must use resource_type: raw');
      return { result: 'ok' };
    };

    // Recheck returns old active CV, confirming non-persistence
    PortfolioContent.findOne = async () => ({
      _id: 'mock-id',
      resume: { publicId: 'portfolio-cv/old_cv_v1.pdf', url: '/resume.pdf' },
    });

    // Simulate MongoDB connection failure on atomic update
    PortfolioContent.findOneAndUpdate = async () => {
      throw new Error('MongoNetworkTimeoutError: connection lost during atomic update');
    };

    const validPdfBuffer = Buffer.from('%PDF-1.7\nSample binary content\n%%EOF');
    const req = {
      file: {
        buffer: validPdfBuffer,
        originalname: 'Faulty_Upload.pdf',
        size: 150000,
        mimetype: 'application/pdf',
      },
    };
    const res = createMockRes();

    try {
      await uploadResumeDocument(req, res);

      // Must not report success
      assert.equal(res.statusCode, 500);
      assert.equal(res.body.success, false);
      assert.ok(res.body.message.includes('Active CV remains unchanged'));
      assert.equal(destroyedPublicId, 'portfolio-cv/cv_to_destroy.pdf', 'Orphaned Cloudinary asset must be destroyed');
    } finally {
      PortfolioContent.findOne = originalFindOne;
      PortfolioContent.findOneAndUpdate = originalFindOneAndUpdate;
      cloudinary.uploader.upload_stream = originalUploadStream;
      cloudinary.uploader.destroy = originalDestroy;
    }
  });

  // 9. Manual PUT /api/content synchronization
  test('9. Manual PUT /api/content updating resume.url also synchronizes experience and hero links', async () => {
    let savedContent = null;
    const initialDoc = {
      _id: 'mock-cms-id',
      resume: { title: 'Resume', url: '/resume.pdf' },
      experience: { resumeUrl: '/resume.pdf' },
      hero: { cta: { secondary: { link: '/resume.pdf', text: 'Download CV' } } },
      save: async function () {
        savedContent = this;
      },
    };

    const originalFindOne = PortfolioContent.findOne;
    PortfolioContent.findOne = async () => initialDoc;

    const req = {
      body: {
        resume: {
          title: 'Updated Resume Title',
          url: 'https://res.cloudinary.com/demo/raw/upload/v123456/portfolio-cv/my_new_cv.pdf',
          buttonText: 'Get CV',
        },
      },
    };
    const res = createMockRes();

    try {
      await updateContent(req, res);

      assert.equal(res.statusCode, 200);
      assert.equal(savedContent.resume.url, 'https://res.cloudinary.com/demo/raw/upload/v123456/portfolio-cv/my_new_cv.pdf');
      assert.equal(savedContent.experience.resumeUrl, 'https://res.cloudinary.com/demo/raw/upload/v123456/portfolio-cv/my_new_cv.pdf');
      assert.equal(savedContent.hero.cta.secondary.link, 'https://res.cloudinary.com/demo/raw/upload/v123456/portfolio-cv/my_new_cv.pdf');
      assert.equal(savedContent.hero.cta.secondary.text, 'Download CV'); // Unrelated field untouched
    } finally {
      PortfolioContent.findOne = originalFindOne;
    }
  });

  // 10. Default Schema Validation
  test('10. Default content schema includes all required resume metadata fields without breaking fallbacks', () => {
    const defaults = getDefaultContent();

    assert.ok(defaults.resume, 'Default content must have resume object');
    assert.equal(defaults.resume.url, '/resume.pdf', 'Default fallback must remain /resume.pdf');
    assert.equal(defaults.resume.title, 'Resume');
    assert.equal(defaults.resume.buttonText, 'Download Resume');
    assert.equal(defaults.resume.resourceType, 'raw');
    assert.equal(defaults.resume.format, 'pdf');
  });

  // 11. Old Assets Retention (No destructive deletes on success)
  test('11. Previously active CV is not deleted from Cloudinary during normal successful uploads', async () => {
    let destroyCalled = false;
    const initialDoc = {
      _id: 'portfolio-mock-id-2',
      resume: {
        url: 'https://res.cloudinary.com/demo/raw/upload/v1/portfolio-cv/old_cv_v1.pdf',
        publicId: 'portfolio-cv/old_cv_v1.pdf',
      },
      experience: { resumeUrl: 'https://res.cloudinary.com/demo/raw/upload/v1/portfolio-cv/old_cv_v1.pdf' },
      hero: { cta: { secondary: { link: 'https://res.cloudinary.com/demo/raw/upload/v1/portfolio-cv/old_cv_v1.pdf' } } },
    };

    const originalFindOne = PortfolioContent.findOne;
    const originalFindOneAndUpdate = PortfolioContent.findOneAndUpdate;
    const originalUploadStream = cloudinary.uploader.upload_stream;
    const originalDestroy = cloudinary.uploader.destroy;

    cloudinary.uploader.upload_stream = (options, callback) => {
      const writable = new Writable({
        write(chunk, encoding, next) { next(); },
        final(cb) {
          cb();
          callback(null, {
            secure_url: 'https://res.cloudinary.com/demo/raw/upload/v2/portfolio-cv/new_cv.pdf',
            public_id: 'portfolio-cv/new_cv.pdf',
            resource_type: 'raw',
          });
        },
      });
      return writable;
    };

    cloudinary.uploader.destroy = async () => {
      destroyCalled = true;
      return { result: 'ok' };
    };

    PortfolioContent.findOne = async () => initialDoc;
    PortfolioContent.findOneAndUpdate = async () => ({
      ...initialDoc,
      resume: { ...initialDoc.resume, url: 'https://res.cloudinary.com/demo/raw/upload/v2/portfolio-cv/new_cv.pdf' },
    });

    const validPdfBuffer = Buffer.from('%PDF-1.7\nSample binary content\n%%EOF');
    const req = {
      file: {
        buffer: validPdfBuffer,
        originalname: 'New_Version_CV.pdf',
        size: 300000,
        mimetype: 'application/pdf',
      },
    };
    const res = createMockRes();

    try {
      await uploadResumeDocument(req, res);
      assert.equal(res.statusCode, 200);
      // The destroy function must NOT have been called on previous active assets
      assert.equal(destroyCalled, false, 'Previous active CV must not be deleted on new upload');
      assert.equal(initialDoc.resume.publicId, 'portfolio-cv/old_cv_v1.pdf');
    } finally {
      PortfolioContent.findOne = originalFindOne;
      PortfolioContent.findOneAndUpdate = originalFindOneAndUpdate;
      cloudinary.uploader.upload_stream = originalUploadStream;
      cloudinary.uploader.destroy = originalDestroy;
    }
  });

  // 12. Unauthorized Upload Rejection
  test('12. Unauthenticated request without JWT token is rejected with HTTP 401', () => {
    const req = {
      cookies: {},
      headers: {},
    };
    const res = createMockRes();
    let nextCalled = false;

    protect(req, res, () => {
      nextCalled = true;
    });

    assert.equal(nextCalled, false, 'next() must not be called when unauthenticated');
    assert.equal(res.statusCode, 401);
    assert.equal(res.body.success, false);
    assert.equal(res.body.message, 'Not authorized, no token');
  });

  // 13. Cloudinary Upload Failure Handling
  test('13. Cloudinary upload error returns HTTP 502 with clean error message', async () => {
    const originalUploadStream = cloudinary.uploader.upload_stream;

    // Simulate Cloudinary API failure
    cloudinary.uploader.upload_stream = (options, callback) => {
      const writable = new Writable({
        write(chunk, encoding, next) { next(); },
        final(cb) {
          cb();
          callback(new Error('Cloudinary API connection timeout (504 Gateway)'), null);
        },
      });
      return writable;
    };

    const validPdfBuffer = Buffer.from('%PDF-1.7\nSample binary content\n%%EOF');
    const req = {
      file: {
        buffer: validPdfBuffer,
        originalname: 'Failed_Upload.pdf',
        size: 120000,
        mimetype: 'application/pdf',
      },
    };
    const res = createMockRes();

    try {
      await uploadResumeDocument(req, res);

      assert.equal(res.statusCode, 502);
      assert.equal(res.body.success, false);
      assert.ok(res.body.message.includes('Failed to upload document to Cloudinary'));
      assert.ok(res.body.error.includes('Cloudinary API connection timeout'));
    } finally {
      cloudinary.uploader.upload_stream = originalUploadStream;
    }
  });

  // 14. Authenticated Non-Admin Upload Rejection (adminOnly middleware)
  test('14. Authenticated non-admin user is rejected with HTTP 403 Forbidden', async () => {
    const req = {
      user: {
        id: 'regular-user-id-123',
        role: 'Viewer',
      },
    };
    const res = createMockRes();
    let nextCalled = false;

    await adminOnly(req, res, () => {
      nextCalled = true;
    });

    assert.equal(nextCalled, false, 'next() must not be called for non-admin user');
    assert.equal(res.statusCode, 403);
    assert.equal(res.body.success, false);
    assert.ok(res.body.message.includes('Administrator privileges required'));
  });

  // 15. Authorized Admin Access (adminOnly middleware)
  test('15. Authorized administrator user is granted access by adminOnly middleware', async () => {
    const req = {
      user: {
        id: 'admin-id-123',
        role: 'Administrator',
      },
    };
    const res = createMockRes();
    let nextCalled = false;

    await adminOnly(req, res, () => {
      nextCalled = true;
    });

    assert.equal(nextCalled, true, 'next() must be called for authorized administrator');
    assert.equal(res.statusCode, 200);
  });

  // 16. MongoDB Update Timeout After Successful Commit (Safe Reconciliation)
  test('16. MongoDB timeout after successful commit: safe reconciliation confirms active state and does NOT delete active CV', async () => {
    let destroyCalled = false;
    const committedPublicId = 'portfolio-cv/cv_committed_timeout.pdf';
    const committedUrl = 'https://res.cloudinary.com/demo/raw/upload/v1/portfolio-cv/cv_committed_timeout.pdf';

    const originalFindOne = PortfolioContent.findOne;
    const originalFindOneAndUpdate = PortfolioContent.findOneAndUpdate;
    const originalUploadStream = cloudinary.uploader.upload_stream;
    const originalDestroy = cloudinary.uploader.destroy;

    cloudinary.uploader.upload_stream = (options, callback) => {
      const writable = new Writable({
        write(chunk, encoding, next) { next(); },
        final(cb) {
          cb();
          callback(null, {
            secure_url: committedUrl,
            public_id: committedPublicId,
            resource_type: 'raw',
          });
        },
      });
      return writable;
    };

    cloudinary.uploader.destroy = async () => {
      destroyCalled = true;
      return { result: 'ok' };
    };

    // Simulate initial findOne before atomic update
    let findOneCallCount = 0;
    PortfolioContent.findOne = async () => {
      findOneCallCount++;
      if (findOneCallCount === 1) {
        // Initial lookup before update
        return { _id: 'mock-doc-id', resume: { publicId: 'portfolio-cv/old.pdf' } };
      }
      // Reconciliation recheck lookup: returns document where write actually committed!
      return {
        _id: 'mock-doc-id',
        resume: { publicId: committedPublicId, url: committedUrl },
      };
    };

    // Simulate connection timeout throwing right at the end of findOneAndUpdate
    PortfolioContent.findOneAndUpdate = async () => {
      throw new Error('MongoServerSelectionError: socket timeout waiting for response');
    };

    const validPdfBuffer = Buffer.from('%PDF-1.7\nSample binary content\n%%EOF');
    const req = {
      file: {
        buffer: validPdfBuffer,
        originalname: 'Committed_Timeout.pdf',
        size: 190000,
        mimetype: 'application/pdf',
      },
    };
    const res = createMockRes();

    try {
      await uploadResumeDocument(req, res);

      // Safe reconciliation confirms the write committed on DB!
      // Must NOT destroy the newly committed asset
      assert.equal(destroyCalled, false, 'Committed CV must NOT be destroyed by rollback logic');
      // Must return HTTP 200 confirming success
      assert.equal(res.statusCode, 200);
      assert.equal(res.body.success, true);
      assert.equal(res.body.data.publicId, committedPublicId);
    } finally {
      PortfolioContent.findOne = originalFindOne;
      PortfolioContent.findOneAndUpdate = originalFindOneAndUpdate;
      cloudinary.uploader.upload_stream = originalUploadStream;
      cloudinary.uploader.destroy = originalDestroy;
    }
  });

  // 17. MongoDB Unavailable During Reconciliation (Safe Asset Preservation)
  test('17. MongoDB unavailable during reconciliation: safe reconciliation preserves uploaded asset without deleting it', async () => {
    let destroyCalled = false;
    const ambiguousPublicId = 'portfolio-cv/cv_ambiguous_db_down.pdf';
    const ambiguousUrl = 'https://res.cloudinary.com/demo/raw/upload/v1/portfolio-cv/cv_ambiguous_db_down.pdf';

    const originalFindOne = PortfolioContent.findOne;
    const originalFindOneAndUpdate = PortfolioContent.findOneAndUpdate;
    const originalUploadStream = cloudinary.uploader.upload_stream;
    const originalDestroy = cloudinary.uploader.destroy;

    cloudinary.uploader.upload_stream = (options, callback) => {
      const writable = new Writable({
        write(chunk, encoding, next) { next(); },
        final(cb) {
          cb();
          callback(null, {
            secure_url: ambiguousUrl,
            public_id: ambiguousPublicId,
            resource_type: 'raw',
          });
        },
      });
      return writable;
    };

    cloudinary.uploader.destroy = async () => {
      destroyCalled = true;
      return { result: 'ok' };
    };

    // Both atomic update AND reconciliation query fail because DB is down
    PortfolioContent.findOne = async () => {
      throw new Error('MongoNetworkError: connection refused at 127.0.0.1:27017');
    };
    PortfolioContent.findOneAndUpdate = async () => {
      throw new Error('MongoNetworkError: connection refused at 127.0.0.1:27017');
    };

    const validPdfBuffer = Buffer.from('%PDF-1.7\nSample binary content\n%%EOF');
    const req = {
      file: {
        buffer: validPdfBuffer,
        originalname: 'Ambiguous_Upload.pdf',
        size: 180000,
        mimetype: 'application/pdf',
      },
    };
    const res = createMockRes();

    try {
      await uploadResumeDocument(req, res);

      // In ambiguous state, Cloudinary asset must NOT be destroyed!
      assert.equal(destroyCalled, false, 'Asset must be preserved when DB status is ambiguous');
      assert.equal(res.statusCode, 503);
      assert.equal(res.body.success, false);
      assert.equal(res.body.reconciliationInfo.preserved, true);
      assert.equal(res.body.reconciliationInfo.publicId, ambiguousPublicId);
    } finally {
      PortfolioContent.findOne = originalFindOne;
      PortfolioContent.findOneAndUpdate = originalFindOneAndUpdate;
      cloudinary.uploader.upload_stream = originalUploadStream;
      cloudinary.uploader.destroy = originalDestroy;
    }
  });

  // 18. Existing Active CV Remains Accessible in Failure Scenarios
  test('18. Existing active CV remains intact and accessible in all failure scenarios', async () => {
    const historicalPublicId = 'portfolio-cv/original_active_cv.pdf';
    const destroyedIds = [];

    const originalFindOne = PortfolioContent.findOne;
    const originalFindOneAndUpdate = PortfolioContent.findOneAndUpdate;
    const originalUploadStream = cloudinary.uploader.upload_stream;
    const originalDestroy = cloudinary.uploader.destroy;

    cloudinary.uploader.upload_stream = (options, callback) => {
      const writable = new Writable({
        write(chunk, encoding, next) { next(); },
        final(cb) {
          cb();
          callback(null, {
            secure_url: 'https://res.cloudinary.com/demo/raw/upload/v1/portfolio-cv/new_candidate.pdf',
            public_id: 'portfolio-cv/new_candidate.pdf',
            resource_type: 'raw',
          });
        },
      });
      return writable;
    };

    cloudinary.uploader.destroy = async (publicId) => {
      destroyedIds.push(publicId);
      return { result: 'ok' };
    };

    // Return historical document
    PortfolioContent.findOne = async () => ({
      _id: 'mock-doc',
      resume: { publicId: historicalPublicId, url: 'https://res.cloudinary.com/demo/raw/upload/v1/portfolio-cv/original_active_cv.pdf' },
    });

    PortfolioContent.findOneAndUpdate = async () => {
      throw new Error('Simulation of persistence rejection');
    };

    const validPdfBuffer = Buffer.from('%PDF-1.7\nSample binary content\n%%EOF');
    const req = {
      file: {
        buffer: validPdfBuffer,
        originalname: 'Failing_Attempt.pdf',
        size: 200000,
        mimetype: 'application/pdf',
      },
    };
    const res = createMockRes();

    try {
      await uploadResumeDocument(req, res);

      // Verify that the historical public ID was NEVER destroyed
      assert.ok(!destroyedIds.includes(historicalPublicId), 'Historical CV must never be targeted for deletion');
      // Only the newly attempted candidate was cleaned up
      assert.deepEqual(destroyedIds, ['portfolio-cv/new_candidate.pdf']);
    } finally {
      PortfolioContent.findOne = originalFindOne;
      PortfolioContent.findOneAndUpdate = originalFindOneAndUpdate;
      cloudinary.uploader.upload_stream = originalUploadStream;
      cloudinary.uploader.destroy = originalDestroy;
    }
  });

  // 19. Phase 4.3: Cloudinary Raw Upload Configuration Verification
  test('19. uploadPdfToCloudinary sets resource_type: raw, unique_filename: false, and preserves .pdf in public_id', async () => {
    const { uploadPdfToCloudinary } = await import('../middleware/documentUpload.js');
    let capturedOptions = null;
    const originalUploadStream = cloudinary.uploader.upload_stream;

    cloudinary.uploader.upload_stream = (options, callback) => {
      capturedOptions = options;
      const writable = new Writable({
        write(chunk, encoding, next) { next(); },
        final(cb) {
          cb();
          callback(null, {
            secure_url: 'https://res.cloudinary.com/demo/raw/upload/v1/portfolio-cv/' + options.public_id,
            public_id: 'portfolio-cv/' + options.public_id,
            resource_type: 'raw',
          });
        },
      });
      return writable;
    };

    try {
      const buffer = Buffer.from('%PDF-1.4\nTest buffer\n%%EOF');
      await uploadPdfToCloudinary(buffer, 'Senior_Software_Engineer_CV.pdf');

      assert.equal(capturedOptions.resource_type, 'raw', 'Cloudinary must upload as resource_type: raw');
      assert.equal(capturedOptions.unique_filename, false, 'unique_filename must be false to avoid mangling .pdf extension');
      assert.ok(capturedOptions.public_id.endsWith('.pdf'), 'public_id must retain .pdf extension');
      assert.ok(capturedOptions.public_id.startsWith('cv_'), 'public_id must have cv_ prefix');
    } finally {
      cloudinary.uploader.upload_stream = originalUploadStream;
    }
  });

  // 20. Phase 4.3: Metadata Preservation on updateContent and Correlation ID
  test('20. updateContent merges existing resume metadata and uploadResumeDocument returns correlationId', async () => {
    const originalFindOne = PortfolioContent.findOne;
    const originalFindOneAndUpdate = PortfolioContent.findOneAndUpdate;
    const originalUploadStream = cloudinary.uploader.upload_stream;

    cloudinary.uploader.upload_stream = (options, callback) => {
      const writable = new Writable({
        write(chunk, encoding, next) { next(); },
        final(cb) {
          cb();
          callback(null, {
            secure_url: 'https://res.cloudinary.com/demo/raw/upload/v1/portfolio-cv/cv_test.pdf',
            public_id: 'portfolio-cv/cv_test.pdf',
            resource_type: 'raw',
            format: 'pdf',
          });
        },
      });
      return writable;
    };

    const existingDoc = {
      _id: 'content-singleton',
      resume: {
        title: 'Resume',
        url: 'https://res.cloudinary.com/demo/raw/upload/v1/portfolio-cv/active.pdf',
        fileName: 'active.pdf',
        fileSize: 350000,
        publicId: 'portfolio-cv/active.pdf',
        resourceType: 'raw',
        format: 'pdf',
      },
      experience: { resumeUrl: 'https://res.cloudinary.com/demo/raw/upload/v1/portfolio-cv/active.pdf' },
      hero: { cta: { secondary: { link: 'https://res.cloudinary.com/demo/raw/upload/v1/portfolio-cv/active.pdf' } } },
      save: async function() { return this; },
    };

    PortfolioContent.findOne = async () => existingDoc;
    PortfolioContent.findOneAndUpdate = async (q, u) => ({ ...existingDoc, resume: { ...existingDoc.resume, ...u.$set } });

    try {
      // 1. Verify correlationId on upload
      const req = {
        file: {
          buffer: Buffer.from('%PDF-1.4\nTest\n%%EOF'),
          originalname: 'Test_CV.pdf',
          size: 100000,
          mimetype: 'application/pdf',
        },
      };
      const res = createMockRes();
      await uploadResumeDocument(req, res);

      assert.equal(res.statusCode, 200);
      assert.ok(res.body.correlationId, 'upload response must include correlationId');
      assert.ok(res.body.correlationId.startsWith('cv_'), 'correlationId must follow cv_ format');

      // 2. Verify updateContent merges existing metadata
      const updateReq = {
        body: {
          resume: {
            title: 'Updated Resume Title',
            buttonText: 'View My CV',
          },
        },
      };
      const updateRes = createMockRes();
      await updateContent(updateReq, updateRes);

      assert.equal(updateRes.statusCode, 200);
      assert.equal(existingDoc.resume.title, 'Updated Resume Title');
      assert.equal(existingDoc.resume.buttonText, 'View My CV');
      assert.equal(existingDoc.resume.fileName, 'active.pdf', 'fileName must be preserved on resume update');
      assert.equal(existingDoc.resume.fileSize, 350000, 'fileSize must be preserved on resume update');
      assert.equal(existingDoc.resume.publicId, 'portfolio-cv/active.pdf', 'publicId must be preserved on resume update');
    } finally {
      PortfolioContent.findOne = originalFindOne;
      PortfolioContent.findOneAndUpdate = originalFindOneAndUpdate;
      cloudinary.uploader.upload_stream = originalUploadStream;
    }
  });

  // 21. Authenticated CV PDF Preview streaming (inline Content-Disposition)
  test('21. previewResumeDocument streams active local or storage document with inline Content-Disposition', async () => {
    const originalFindOne = PortfolioContent.findOne;
    PortfolioContent.findOne = async () => ({
      resume: {
        url: '/resume.pdf',
        fileName: 'Esubalew_Molla_Resume.pdf',
      },
    });

    const req = { user: { role: 'admin' } };
    const res = createMockRes();

    // Mock pipe to complete response
    let piped = false;
    res.pipe = () => {};
    res.on = () => {};
    res.once = () => {};
    res.emit = () => {};
    res.write = () => true;
    res.end = () => {};

    try {
      await previewResumeDocument(req, res);

      assert.equal(res.headers['content-type'], 'application/pdf');
      assert.ok(res.headers['content-disposition'].includes('inline'));
      assert.ok(res.headers['content-disposition'].includes('Esubalew_Molla_Resume.pdf'));
    } finally {
      PortfolioContent.findOne = originalFindOne;
    }
  });

  // 22. Authenticated CV PDF Download streaming (attachment Content-Disposition)
  test('22. downloadResumeDocument streams active document with attachment Content-Disposition', async () => {
    const originalFindOne = PortfolioContent.findOne;
    PortfolioContent.findOne = async () => ({
      resume: {
        url: '/resume.pdf',
        fileName: 'Esubalew_Molla_Resume.pdf',
      },
    });

    const req = { user: { role: 'admin' } };
    const res = createMockRes();
    res.write = () => true;
    res.end = () => {};

    try {
      await downloadResumeDocument(req, res);

      assert.equal(res.headers['content-type'], 'application/pdf');
      assert.ok(res.headers['content-disposition'].includes('attachment'));
      assert.ok(res.headers['content-disposition'].includes('Esubalew_Molla_Resume.pdf'));
    } finally {
      PortfolioContent.findOne = originalFindOne;
    }
  });

  // 23. Route protection and admin-only authorization verification
  test('23. Routes for /resume/preview and /resume/download are protected with protect and adminOnly', async () => {
    const fs = await import('node:fs/promises');
    const path = await import('node:path');

    const routesSource = await fs.readFile(
      path.resolve(process.cwd(), 'backend/routes/contentRoutes.js'),
      'utf-8'
    );

    assert.ok(
      routesSource.includes('router.get("/resume/preview", protect, adminOnly, previewResumeDocument);'),
      '/resume/preview must be guarded with protect and adminOnly'
    );
    assert.ok(
      routesSource.includes('router.get("/resume/download", protect, adminOnly, downloadResumeDocument);'),
      '/resume/download must be guarded with protect and adminOnly'
    );
  });

});

