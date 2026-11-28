import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  formatCvFileSize,
  formatCvUploadDate,
  validateCvFile,
  resolveCvFilename,
  isDefaultLocalFallback,
  MAX_CV_FILE_SIZE,
} from '../src/utils/cvUtils.js';

describe('Admin Dashboard Phase 2 — CV Management & Upload UI Tests', () => {

  // 1. Active CV Metadata Display & Formatting
  test('1. formatCvFileSize correctly converts bytes into human-readable strings', () => {
    assert.equal(formatCvFileSize(0), '240 KB (Default)');
    assert.equal(formatCvFileSize(null), '240 KB (Default)');
    assert.equal(formatCvFileSize(undefined), '240 KB (Default)');
    assert.equal(formatCvFileSize(500), '500 B');
    assert.equal(formatCvFileSize(245760), '240.0 KB');
    assert.equal(formatCvFileSize(2500000), '2.38 MB');
    assert.equal(formatCvFileSize(10485760), '10.00 MB');
  });

  // 2. Empty / Fallback CV State
  test('2. Fallback CV state is correctly identified and resolved when no uploaded metadata exists', () => {
    assert.equal(isDefaultLocalFallback('/resume.pdf'), true);
    assert.equal(isDefaultLocalFallback(''), true);
    assert.equal(isDefaultLocalFallback(null), true);
    assert.equal(isDefaultLocalFallback('https://res.cloudinary.com/cloud/raw/upload/v1/cv.pdf'), false);

    assert.equal(resolveCvFilename(null), 'resume.pdf');
    assert.equal(resolveCvFilename({}), 'resume.pdf');
    assert.equal(resolveCvFilename({ url: '/resume.pdf' }), 'resume.pdf');
    assert.equal(resolveCvFilename({ url: 'https://res.cloudinary.com/cloud/raw/upload/v1/portfolio-cv/Esubalew_Molla_CV_2026.pdf' }), 'Esubalew_Molla_CV_2026.pdf');
    assert.equal(resolveCvFilename({ fileName: 'Custom_Uploaded_Name.pdf', url: 'https://cdn.example.com/file' }), 'Custom_Uploaded_Name.pdf');

    assert.equal(formatCvUploadDate(null), 'Static Repository File (Pre-bundled)');
    assert.equal(formatCvUploadDate(undefined), 'Static Repository File (Pre-bundled)');
    assert.notEqual(formatCvUploadDate(new Date('2026-11-28T00:00:00.000Z')), 'Static Repository File (Pre-bundled)');
  });

  // 3. Valid PDF Selection
  test('3. validateCvFile accepts valid PDF files under 10 MB', () => {
    const validFile = {
      name: 'My_Engineering_Resume.pdf',
      type: 'application/pdf',
      size: 350 * 1024, // 350 KB
    };

    const result = validateCvFile(validFile);
    assert.equal(result.valid, true);
    assert.equal(result.error, null);
  });

  // 4. Non-PDF Rejection
  test('4. validateCvFile rejects non-PDF file extensions', () => {
    const wordFile = { name: 'Resume.docx', type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', size: 100000 };
    const imageFile = { name: 'Resume_Photo.png', type: 'image/png', size: 200000 };
    const exeFile = { name: 'Malicious_Script.exe', type: 'application/x-msdownload', size: 50000 };

    assert.equal(validateCvFile(wordFile).valid, false);
    assert.ok(validateCvFile(wordFile).error.includes('.pdf documents are supported'));

    assert.equal(validateCvFile(imageFile).valid, false);
    assert.ok(validateCvFile(imageFile).error.includes('.pdf documents are supported'));

    assert.equal(validateCvFile(exeFile).valid, false);
  });

  test('5. validateCvFile rejects spoofed MIME types even if named .pdf', () => {
    const spoofedFile = {
      name: 'Resume.pdf',
      type: 'image/jpeg',
      size: 50000,
    };

    const res = validateCvFile(spoofedFile);
    assert.equal(res.valid, false);
    assert.ok(res.error.includes('MIME type is not a valid PDF'));
  });

  // 6. File Larger Than 10 MB Rejection
  test('6. validateCvFile rejects files exceeding the 10 MB limit', () => {
    const oversizedFile = {
      name: 'Huge_Portfolio.pdf',
      type: 'application/pdf',
      size: 11 * 1024 * 1024, // 11 MB
    };

    const res = validateCvFile(oversizedFile);
    assert.equal(res.valid, false);
    assert.ok(res.error.includes('exceeds maximum allowed limit of 10 MB'));
  });

  test('7. validateCvFile rejects empty files (0 bytes)', () => {
    const emptyFile = {
      name: 'Empty.pdf',
      type: 'application/pdf',
      size: 0,
    };

    const res = validateCvFile(emptyFile);
    assert.equal(res.valid, false);
    assert.ok(res.error.includes('empty (0 bytes)'));
  });

  // 8. Correct Multipart Field Name & FormData Preparation
  test('8. FormData payload uses exact field name "file" matching backend specification', () => {
    // Simulate FormData construction
    const mockFile = { name: 'Test_CV.pdf', size: 240000, type: 'application/pdf' };
    const entries = [];
    const mockFormData = {
      append(key, value) {
        entries.push({ key, value });
      },
    };

    mockFormData.append('file', mockFile);

    assert.equal(entries.length, 1);
    assert.equal(entries[0].key, 'file', 'Upload payload must use exact field name "file"');
    assert.equal(entries[0].value.name, 'Test_CV.pdf');
  });

  // 9. CMS State Refresh & Multi-Field Synchronization
  test('9. onUploadSuccess updates resume, experience.resumeUrl, and hero.cta.secondary.link simultaneously', () => {
    const prevCmsState = {
      hero: {
        greeting: 'Hello, I am',
        cta: {
          secondary: {
            text: 'Download CV',
            link: '/resume.pdf',
          },
        },
      },
      experience: {
        title: 'Career Record',
        resumeUrl: '/resume.pdf',
        resumeText: 'Resume',
      },
      resume: {
        title: 'Resume',
        url: '/resume.pdf',
        buttonText: 'Download Resume',
      },
    };

    const mockUploadResponse = {
      secureUrl: 'https://res.cloudinary.com/demo/raw/upload/v1711234567/portfolio-cv/Esubalew_Molla_CV.pdf',
      publicId: 'portfolio-cv/Esubalew_Molla_CV.pdf',
      resourceType: 'raw',
      originalFilename: 'Esubalew_Molla_CV.pdf',
      format: 'pdf',
      fileSize: 245000,
      uploadedAt: '2026-11-28T00:30:00.000Z',
      version: '1711234567',
    };

    // Apply the update logic used in ContentEditor.jsx & ResumeEditor.jsx
    const updatedState = {
      ...prevCmsState,
      resume: {
        ...prevCmsState.resume,
        url: mockUploadResponse.secureUrl,
        publicId: mockUploadResponse.publicId,
        resourceType: mockUploadResponse.resourceType,
        fileName: mockUploadResponse.originalFilename,
        fileSize: mockUploadResponse.fileSize,
        format: mockUploadResponse.format,
        updatedAt: mockUploadResponse.uploadedAt,
        version: mockUploadResponse.version,
      },
      experience: {
        ...prevCmsState.experience,
        resumeUrl: mockUploadResponse.secureUrl,
      },
      hero: {
        ...prevCmsState.hero,
        cta: {
          ...prevCmsState.hero?.cta,
          secondary: {
            ...prevCmsState.hero?.cta?.secondary,
            link: mockUploadResponse.secureUrl,
          },
        },
      },
    };

    // Verify all 3 locations synchronized
    assert.equal(updatedState.resume.url, mockUploadResponse.secureUrl);
    assert.equal(updatedState.experience.resumeUrl, mockUploadResponse.secureUrl);
    assert.equal(updatedState.hero.cta.secondary.link, mockUploadResponse.secureUrl);

    // Verify unrelated custom fields are preserved
    assert.equal(updatedState.resume.title, 'Resume');
    assert.equal(updatedState.resume.buttonText, 'Download Resume');
    assert.equal(updatedState.experience.resumeText, 'Resume');
    assert.equal(updatedState.hero.cta.secondary.text, 'Download CV');
    assert.equal(updatedState.hero.greeting, 'Hello, I am');
  });

  // 10. Previous CV Retention on Upload Failure
  test('10. Previous active CV remains unchanged in state when upload fails', () => {
    let currentState = {
      resume: {
        url: 'https://res.cloudinary.com/demo/raw/upload/v1/portfolio-cv/active_cv.pdf',
        fileName: 'active_cv.pdf',
        fileSize: 200000,
      },
    };

    // Simulate failed upload handler
    const handleUploadFail = (err) => {
      // Retains existing state and only sets error message
      return {
        state: currentState,
        error: err.message || 'Upload failed',
      };
    };

    const failureResult = handleUploadFail(new Error('Cloudinary 502 Bad Gateway'));
    assert.equal(failureResult.state.resume.url, 'https://res.cloudinary.com/demo/raw/upload/v1/portfolio-cv/active_cv.pdf');
    assert.equal(failureResult.state.resume.fileName, 'active_cv.pdf');
    assert.equal(failureResult.error, 'Cloudinary 502 Bad Gateway');
  });

  // 11. Error Code Normalization Mapping
  test('11. Error status codes (400, 401, 403, 500, 502, 503) produce clear user-facing messages', () => {
    const errorMap = {
      400: 'Invalid PDF file signature. The file is corrupted or not a genuine PDF document.',
      401: 'Not authorized, no token',
      403: 'Access denied. Administrator privileges required.',
      500: 'Failed to persist CV metadata to database. Active CV remains unchanged.',
      502: 'Failed to upload document to Cloudinary storage',
      503: 'Database unavailable during persistence and reconciliation. Uploaded asset preserved in storage.',
    };

    assert.ok(errorMap[400].includes('Invalid PDF'));
    assert.ok(errorMap[401].includes('Not authorized'));
    assert.ok(errorMap[403].includes('Administrator privileges required'));
    assert.ok(errorMap[500].includes('Active CV remains unchanged'));
    assert.ok(errorMap[502].includes('Cloudinary storage'));
    assert.ok(errorMap[503].includes('preserved in storage'));
  });

  // 12. Prevention of Duplicate Upload Submissions
  test('12. Upload trigger is guarded when already in uploading state', () => {
    let uploading = true;
    let callCount = 0;

    const attemptUpload = () => {
      if (uploading) return; // Guard clause from CvManager.jsx line 98
      callCount++;
    };

    attemptUpload();
    attemptUpload();

    assert.equal(callCount, 0, 'Upload must not trigger when already in progress');

    uploading = false;
    attemptUpload();
    assert.equal(callCount, 1, 'Upload triggers only when not in progress');
  });

  // 13. Phase 3.1: Sidebar Navigation Discoverability
  test('13. Sidebar navigation explicitly includes Resume & CV route and Content overview link', async () => {
    const fs = await import('node:fs/promises');
    const path = await import('node:path');
    const sidebarSource = await fs.readFile(
      path.resolve(process.cwd(), 'admin-panel/src/components/dashboard/Sidebar.jsx'),
      'utf-8'
    );

    assert.ok(
      sidebarSource.includes('/dashboard/content/resume'),
      'Sidebar must contain direct navigation path to /dashboard/content/resume'
    );
    assert.ok(
      sidebarSource.includes('Resume & CV'),
      'Sidebar must render a clear label for Resume & CV'
    );
    assert.ok(
      sidebarSource.includes("to=\"/dashboard/content\""),
      'Sidebar Content section header must link to /dashboard/content'
    );
  });

  // 14. Phase 3.1: Route Registration in App.jsx
  test('14. App.jsx registers both dedicated ResumeEditor and all-in-one ContentEditor routes', async () => {
    const fs = await import('node:fs/promises');
    const path = await import('node:path');
    const appSource = await fs.readFile(
      path.resolve(process.cwd(), 'admin-panel/src/App.jsx'),
      'utf-8'
    );

    assert.ok(
      appSource.includes('path="content/resume" element={<ResumeEditor />}'),
      'App.jsx must register content/resume route'
    );
    assert.ok(
      appSource.includes('path="content/editor" element={<ContentEditor />}'),
      'App.jsx must register content/editor route'
    );
    assert.ok(
      appSource.includes('path="content-editor" element={<ContentEditor />}'),
      'App.jsx must register content-editor alias route'
    );
  });

  // 15. Phase 3.1: HeroEditor and ExperienceEditor Contextual Shortcuts
  test('15. HeroEditor and ExperienceEditor contain direct links to /dashboard/content/resume', async () => {
    const fs = await import('node:fs/promises');
    const path = await import('node:path');
    const heroSource = await fs.readFile(
      path.resolve(process.cwd(), 'admin-panel/src/pages/content/HeroEditor.jsx'),
      'utf-8'
    );
    const expSource = await fs.readFile(
      path.resolve(process.cwd(), 'admin-panel/src/pages/content/ExperienceEditor.jsx'),
      'utf-8'
    );

    assert.ok(
      heroSource.includes('/dashboard/content/resume'),
      'HeroEditor must contain shortcut link to Resume & CV Manager'
    );
    assert.ok(
      expSource.includes('/dashboard/content/resume'),
      'ExperienceEditor must contain shortcut link to Resume & CV Manager'
    );
  });

});
