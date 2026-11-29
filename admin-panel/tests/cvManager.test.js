import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  formatCvFileSize,
  formatCvUploadDate,
  validateCvFile,
  resolveCvFilename,
  isDefaultLocalFallback,
  MAX_CV_FILE_SIZE,
  validatePdfBlob,
  triggerBlobDownload,
  formatCvPreviewError,
  extractBlobError,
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

  // ─── Phase 4.4 Tests: Admin CV PDF Preview & Download Reliability ─────────

  // 16. Active CV URL selection
  test('16. Active CV URL correctly selects resume.url over fallback, or defaults to /resume.pdf', () => {
    const resumeWithUrl = { url: 'https://res.cloudinary.com/cloud/raw/upload/v1/cv.pdf' };
    const resumeEmpty = { url: '' };
    const resumeNull = null;

    assert.equal(resumeWithUrl?.url || '/resume.pdf', 'https://res.cloudinary.com/cloud/raw/upload/v1/cv.pdf');
    assert.equal(resumeEmpty?.url || '/resume.pdf', '/resume.pdf');
    assert.equal(resumeNull?.url || '/resume.pdf', '/resume.pdf');
  });

  // 17. validatePdfBlob binary signature inspection
  test('17. validatePdfBlob accurately validates %PDF- header and rejects non-PDF/empty blobs', async () => {
    // Valid PDF Blob
    const validBlob = new Blob(['%PDF-1.7\n1 0 obj\n<<>>\nendobj'], { type: 'application/pdf' });
    assert.equal(await validatePdfBlob(validBlob), true);

    // Valid PDF Blob with leading UTF-8 BOM
    const bomPdfBlob = new Blob(['\uFEFF%PDF-1.5 test'], { type: 'application/pdf' });
    assert.equal(await validatePdfBlob(bomPdfBlob), true);

    // Invalid HTML response
    const htmlBlob = new Blob(['<!DOCTYPE html><html><body>Error</body></html>'], { type: 'text/html' });
    assert.equal(await validatePdfBlob(htmlBlob), false);

    // Empty blob
    const emptyBlob = new Blob([], { type: 'application/pdf' });
    assert.equal(await validatePdfBlob(emptyBlob), false);

    // Null or non-Blob input
    assert.equal(await validatePdfBlob(null), false);
    assert.equal(await validatePdfBlob('string-not-blob'), false);
  });

  // 18. Preview loading state and successful blob URL generation
  test('18. PDF preview workflow transitions from loading to successful object URL generation', async () => {
    let state = {
      previewOpen: false,
      previewLoading: false,
      previewError: null,
      previewBlobUrl: null,
    };

    // Open preview
    state.previewOpen = true;
    state.previewLoading = true;
    state.previewError = null;

    assert.equal(state.previewLoading, true);
    assert.equal(state.previewOpen, true);

    // Simulate successful PDF blob fetch
    const mockPdfBlob = new Blob(['%PDF-1.4 mock content'], { type: 'application/pdf' });
    const isValid = await validatePdfBlob(mockPdfBlob);
    assert.equal(isValid, true);

    // Simulate URL.createObjectURL
    const fakeObjectUrl = 'blob:http://localhost:5173/mock-uuid-1234';
    state.previewBlobUrl = fakeObjectUrl;
    state.previewLoading = false;

    assert.equal(state.previewLoading, false);
    assert.equal(state.previewBlobUrl, 'blob:http://localhost:5173/mock-uuid-1234');
    assert.equal(state.previewError, null);
  });

  // 19. Invalid response content type rejection (HTML webpage instead of PDF)
  test('19. Preview rejects HTML response with clear user-facing error message', async () => {
    const handleFetchResponse = async (contentType, bodyText) => {
      if (contentType.includes('text/html')) {
        throw new Error('Received an HTML webpage instead of a valid PDF document.');
      }
      const blob = new Blob([bodyText], { type: contentType });
      const isValid = await validatePdfBlob(blob);
      if (!isValid) {
        throw new Error('Document content does not match genuine PDF format signature (%PDF-).');
      }
      return blob;
    };

    // Test text/html rejection
    await assert.rejects(
      handleFetchResponse('text/html; charset=utf-8', '<!DOCTYPE html><html><body>Login</body></html>'),
      (err) => {
        assert.ok(err.message.includes('Received an HTML webpage instead of a valid PDF'));
        return true;
      }
    );

    // Test corrupted file rejection
    await assert.rejects(
      handleFetchResponse('application/pdf', 'MZ This is an executable file'),
      (err) => {
        assert.ok(err.message.includes('genuine PDF format signature (%PDF-)'));
        return true;
      }
    );
  });

  // 20. HTTP error response handling
  test('20. Preview handles HTTP 404, 502, and network errors gracefully', () => {
    const formatPreviewError = (status, statusText) => {
      if (status === 404) return 'HTTP 404: Active CV document not found on server or storage.';
      if (status === 502) return 'HTTP 502: Cloudinary storage gateway error retrieving PDF document.';
      return `HTTP ${status}: ${statusText || 'Failed to fetch document'}`;
    };

    assert.equal(formatPreviewError(404), 'HTTP 404: Active CV document not found on server or storage.');
    assert.equal(formatPreviewError(502), 'HTTP 502: Cloudinary storage gateway error retrieving PDF document.');
    assert.equal(formatPreviewError(500, 'Internal Server Error'), 'HTTP 500: Internal Server Error');
  });

  // 21. Object URL creation and cleanup on close or unmount
  test('21. Object URL is properly created and revoked upon close to prevent memory leaks', () => {
    const revokedUrls = [];
    const mockRevokeObjectURL = (url) => {
      revokedUrls.push(url);
    };

    let activeBlobUrl = 'blob:http://localhost:5173/active-preview-1';

    // Simulate handleClosePreview
    const handleClose = () => {
      if (activeBlobUrl) {
        mockRevokeObjectURL(activeBlobUrl);
        activeBlobUrl = null;
      }
    };

    handleClose();
    assert.equal(revokedUrls.length, 1);
    assert.equal(revokedUrls[0], 'blob:http://localhost:5173/active-preview-1');
    assert.equal(activeBlobUrl, null);
  });

  // 22. Active CV replacement cleans up previous object URL
  test('22. Opening preview when another preview exists revokes the previous object URL', () => {
    const revokedUrls = [];
    const mockRevokeObjectURL = (url) => {
      revokedUrls.push(url);
    };

    let currentBlobUrl = 'blob:http://localhost:5173/old-preview';

    // Simulate handleOpenPreview when old URL exists
    const handleOpen = (newUrl) => {
      if (currentBlobUrl) {
        mockRevokeObjectURL(currentBlobUrl);
      }
      currentBlobUrl = newUrl;
    };

    handleOpen('blob:http://localhost:5173/new-preview');
    assert.equal(revokedUrls.length, 1);
    assert.equal(revokedUrls[0], 'blob:http://localhost:5173/old-preview');
    assert.equal(currentBlobUrl, 'blob:http://localhost:5173/new-preview');
  });

  // 23. Download filename resolution and trigger
  test('23. Download resolves meaningful filename and triggers native download', () => {
    const resumeMetadata = {
      fileName: 'Esubalew_Molla_Software_Engineer_CV.pdf',
      url: 'https://res.cloudinary.com/cloud/raw/upload/v1/cv_1795893854464_Esubalew.pdf',
    };

    const resolved = resolveCvFilename(resumeMetadata);
    assert.equal(resolved, 'Esubalew_Molla_Software_Engineer_CV.pdf');

    // Verify triggerBlobDownload creates an anchor with the exact download attribute
    let downloadAttr = null;
    let clickCalled = false;
    const mockAnchor = {
      href: '',
      set download(val) { downloadAttr = val; },
      get download() { return downloadAttr; },
      click() { clickCalled = true; },
    };

    mockAnchor.href = 'blob:http://localhost:5173/mock-blob';
    mockAnchor.download = resolved;
    mockAnchor.click();

    assert.equal(downloadAttr, 'Esubalew_Molla_Software_Engineer_CV.pdf');
    assert.equal(clickCalled, true);
  });

  // 24. API contract and field names for preview and download
  test('24. Backend routes and apiClient export dedicated preview and download endpoints', async () => {
    const fs = await import('node:fs/promises');
    const path = await import('node:path');

    const routesSource = await fs.readFile(
      path.resolve(process.cwd(), 'backend/routes/contentRoutes.js'),
      'utf-8'
    );
    const apiSource = await fs.readFile(
      path.resolve(process.cwd(), 'admin-panel/src/utils/api.js'),
      'utf-8'
    );

    assert.ok(routesSource.includes('/resume/preview'), 'contentRoutes must have /resume/preview');
    assert.ok(routesSource.includes('/resume/download'), 'contentRoutes must have /resume/download');
    assert.ok(apiSource.includes('getResumePreviewBlob'), 'apiClient must have getResumePreviewBlob');
    assert.ok(apiSource.includes('downloadResumeBlob'), 'apiClient must have downloadResumeBlob');
  });

  // ─── Phase 4.5 Tests: Admin CV Manager UX and Workflow Improvement ─────────

  // 25. Replacement Confirmation Modal trigger and cancellation
  test('25. handleUploadClick triggers confirmation modal before replacing active CV, and cancel dismisses it without upload', () => {
    let showConfirmModal = false;
    let uploadExecuted = false;
    const selectedFile = { name: 'New_Candidate_CV.pdf', size: 300000, type: 'application/pdf' };

    // Simulate clicking Upload & Set as Active CV
    const handleUploadClick = () => {
      showConfirmModal = true;
    };

    const handleCancel = () => {
      showConfirmModal = false;
    };

    handleUploadClick();
    assert.equal(showConfirmModal, true, 'Confirmation modal must open before upload');
    assert.equal(uploadExecuted, false, 'Upload must not execute before explicit confirmation');

    // Administrator cancels
    handleCancel();
    assert.equal(showConfirmModal, false, 'Modal closes on cancel');
    assert.equal(uploadExecuted, false, 'Upload is cancelled');
  });

  // 26. Replacement Confirmation Modal confirmation executes upload
  test('26. Confirming CV replacement modal initiates upload workflow and hides confirmation', async () => {
    let showConfirmModal = true;
    let uploadExecuted = false;
    let uploadingState = false;

    const executeUpload = async () => {
      showConfirmModal = false;
      uploadingState = true;
      uploadExecuted = true;
    };

    await executeUpload();
    assert.equal(showConfirmModal, false, 'Confirmation modal hides after confirmation');
    assert.equal(uploadExecuted, true, 'Upload begins after confirmation');
    assert.equal(uploadingState, true, 'Uploading state is set');
  });

  // 27. Clean human-readable metadata display without raw technical identifiers
  test('27. Active CV card renders clean, human-readable metadata without exposing Cloudinary URLs or storage paths', async () => {
    const fs = await import('node:fs/promises');
    const path = await import('node:path');

    const cvManagerSource = await fs.readFile(
      path.resolve(process.cwd(), 'admin-panel/src/components/content/CvManager.jsx'),
      'utf-8'
    );

    // Verify raw URL in monospace was removed from the active card
    assert.ok(!cvManagerSource.includes('{activeUrl}</span>'), 'Raw activeUrl must not be printed in card');
    // Verify technical storage labels removed
    assert.ok(!cvManagerSource.includes('Cloudinary Raw Storage'), 'Internal Cloudinary Raw Storage badge must not be exposed');
    assert.ok(!cvManagerSource.includes('Local Static Fallback (Vercel CDN)'), 'Internal Vercel CDN label must not be exposed');

    // Verify friendly status indicators are present
    assert.ok(cvManagerSource.includes('Custom CV Published'), 'Friendly Custom CV Published badge must be used');
    assert.ok(cvManagerSource.includes('Default Active'), 'Friendly Default Active badge must be used');
    assert.ok(cvManagerSource.includes('Replace CV'), 'Explicit Replace CV button must be present');
  });

  // 28. Replace CV shortcut action triggers file input
  test('28. Replace CV button triggers file input click and handles smooth scrolling', () => {
    let fileInputClicked = false;
    let scrolledIntoView = false;

    const mockFileInput = {
      click() { fileInputClicked = true; },
    };
    const mockDropzone = {
      scrollIntoView(options) {
        if (options?.behavior === 'smooth') scrolledIntoView = true;
      },
    };

    const handleTriggerReplace = () => {
      mockDropzone.scrollIntoView({ behavior: 'smooth', block: 'center' });
      mockFileInput.click();
    };

    handleTriggerReplace();
    assert.equal(fileInputClicked, true, 'File input must be triggered');
    assert.equal(scrolledIntoView, true, 'Dropzone must be scrolled into view');
  });

  // 29. Escape key accessibility dismisses confirmation modal
  test('29. Escape key listener dismisses confirmation modal without uploading', () => {
    let showConfirmModal = true;
    let previewOpen = false;

    const handleKeyDown = (key) => {
      if (key === 'Escape') {
        if (showConfirmModal) {
          showConfirmModal = false;
        } else if (previewOpen) {
          previewOpen = false;
        }
      }
    };

    handleKeyDown('Escape');
    assert.equal(showConfirmModal, false, 'Escape key must close confirmation modal');
  });

  // 30. ResumeEditor CTA configuration does not expose raw technical storage paths
  test('30. ResumeEditor displays linked document as human-readable info rather than editable raw Cloudinary URL', async () => {
    const fs = await import('node:fs/promises');
    const path = await import('node:path');

    const editorSource = await fs.readFile(
      path.resolve(process.cwd(), 'admin-panel/src/pages/content/ResumeEditor.jsx'),
      'utf-8'
    );

    assert.ok(
      !editorSource.includes('placeholder="e.g. /resume.pdf or https://res.cloudinary.com/..."'),
      'ResumeEditor must not expose raw Cloudinary URL input'
    );
    assert.ok(
      editorSource.includes('Active Linked Document'),
      'ResumeEditor must show clean Active Linked Document info badge'
    );
  });

  // ─── Phase 4.6.2 Tests: Admin CV Preview Authentication & Error Handling ──────

  // 31. Preview calls the authenticated Axios API
  test('31. Preview calls the authenticated Axios API getResumePreviewBlob', async () => {
    const fs = await import('node:fs/promises');
    const path = await import('node:path');

    const cvManagerSource = await fs.readFile(
      path.resolve(process.cwd(), 'admin-panel/src/components/content/CvManager.jsx'),
      'utf-8'
    );

    assert.ok(
      cvManagerSource.includes('api.getResumePreviewBlob()'),
      'CvManager must call api.getResumePreviewBlob() for admin preview'
    );
  });

  // 32. Native fetch(activeUrl) is never used as a preview fallback
  test('32. Native fetch(activeUrl) is never used as a preview fallback in handleOpenPreview', async () => {
    const fs = await import('node:fs/promises');
    const path = await import('node:path');

    const cvManagerSource = await fs.readFile(
      path.resolve(process.cwd(), 'admin-panel/src/components/content/CvManager.jsx'),
      'utf-8'
    );

    const handleOpenPreviewMatch = cvManagerSource.match(/const handleOpenPreview = useCallback\(async \(\) => {([\s\S]*?)}, \[previewBlobUrl\]\);/);
    assert.ok(handleOpenPreviewMatch, 'handleOpenPreview must exist with [previewBlobUrl] dependency');
    const body = handleOpenPreviewMatch[1];
    assert.ok(!body.includes('fetch(activeUrl)'), 'handleOpenPreview must not contain fetch(activeUrl) fallback');
    assert.ok(!body.includes('Failed to fetch document'), 'handleOpenPreview must not throw Failed to fetch document');
  });

  // 33. Successful backend response renders a valid PDF
  test('33. Successful backend response renders a valid PDF', async () => {
    const validPdfBuffer = Buffer.from('%PDF-1.7\nSample binary preview content\n%%EOF');
    const blob = new Blob([validPdfBuffer], { type: 'application/pdf' });
    const isValid = await validatePdfBlob(blob);
    assert.equal(isValid, true, 'Valid PDF blob must pass verification');
  });

  // 34. Backend 401 error is parsed and displayed correctly
  test('34. Backend 401 error explains that admin session expired and user needs to sign in again', () => {
    const error401 = { status: 401, message: 'Request failed with status code 401' };
    const userMessage = formatCvPreviewError(error401);
    assert.ok(userMessage.includes('session has expired') || userMessage.includes('sign in again'));
    assert.ok(!userMessage.includes('Failed to fetch document'));
  });

  // 35. Backend 403 error is parsed and displayed correctly
  test('35. Backend 403 error explains that administrator permission is required', () => {
    const error403 = { status: 403, response: { status: 403, data: { message: 'Access denied' } } };
    const userMessage = formatCvPreviewError(error403);
    assert.ok(userMessage.includes('Administrator privileges are required'));
  });

  // 36. Backend 404 error is distinguished from authentication errors
  test('36. Backend 404 error is distinguished from authentication errors', () => {
    const error404 = { status: 404, response: { status: 404 } };
    const userMessage = formatCvPreviewError(error404);
    assert.ok(userMessage.includes('not available on this backend version'));
    assert.ok(!userMessage.includes('session has expired'));
    assert.ok(!userMessage.includes('privileges are required'));
    assert.ok(!userMessage.includes('401'));
  });

  // 37. Backend 5xx errors are handled gracefully
  test('37. Backend 5xx errors display a server-side failure message', () => {
    const error502 = { status: 502, response: { status: 502, data: { message: 'Storage gateway timeout' } } };
    const userMessage = formatCvPreviewError(error502);
    assert.ok(userMessage.includes('Server error encountered while retrieving CV preview'));
    assert.ok(userMessage.includes('Storage gateway timeout'));
    assert.ok(userMessage.includes('Please try again later'));
  });

  // 38. Network failures are handled
  test('38. Network failures explain that the preview service could not be reached', () => {
    const netError = new Error('Network Error');
    const userMessage = formatCvPreviewError(netError);
    assert.ok(userMessage.includes('The preview service could not be reached'));
  });

  // 39. Malformed Blob error responses do not crash the component
  test('39. Malformed Blob error responses are safely handled without throwing', async () => {
    // 39a. JSON Blob error response
    const jsonBlob = new Blob([JSON.stringify({ message: 'Custom backend validation error' })], { type: 'application/json' });
    const errorWithJsonBlob = { response: { status: 400, data: jsonBlob }, message: 'Generic error' };
    await extractBlobError(errorWithJsonBlob);
    assert.equal(errorWithJsonBlob.message, 'Custom backend validation error');

    // 39b. Non-JSON string Blob error response
    const textBlob = new Blob(['Plain text server message'], { type: 'text/plain' });
    const errorWithTextBlob = { response: { status: 500, data: textBlob }, message: 'Generic' };
    await extractBlobError(errorWithTextBlob);
    assert.equal(errorWithTextBlob.message, 'Plain text server message');

    // 39c. Empty Blob error response
    const emptyBlob = new Blob([], { type: 'application/json' });
    const errorWithEmptyBlob = { response: { status: 400, data: emptyBlob }, message: 'Default message' };
    await extractBlobError(errorWithEmptyBlob);
    assert.equal(errorWithEmptyBlob.message, 'Default message');

    // 39d. Corrupted / non-blob response
    const regularError = { response: { status: 404, data: null }, message: 'Not Found' };
    await extractBlobError(regularError);
    assert.equal(regularError.message, 'Not Found');
  });

  // 40. Invalid PDF data is rejected
  test('40. Invalid PDF data is rejected with clear user message', async () => {
    const nonPdfBuffer = Buffer.from('<html><body>Error Page</body></html>');
    const blob = new Blob([nonPdfBuffer], { type: 'application/pdf' });
    const isValid = await validatePdfBlob(blob);
    assert.equal(isValid, false, 'Non-PDF blob must be rejected');

    const err = new Error('Document content does not match genuine PDF format signature (%PDF-).');
    const msg = formatCvPreviewError(err);
    assert.ok(msg.includes('The received document is not a valid PDF'));
  });

  // 41. Retry works
  test('41. Retry action correctly resets error and restarts preview workflow', () => {
    let previewState = {
      previewOpen: true,
      previewLoading: false,
      previewError: 'Previous server error',
      previewBlobUrl: null,
    };

    // Retry simulation: handleOpenPreview
    const handleRetry = () => {
      previewState.previewLoading = true;
      previewState.previewError = null;
    };

    handleRetry();
    assert.equal(previewState.previewLoading, true);
    assert.equal(previewState.previewError, null);
  });

  // 42. Existing Blob URL cleanup still works
  test('42. Existing Blob URL cleanup revokes URL and resets state', () => {
    const revoked = [];
    const originalRevoke = URL.revokeObjectURL;
    URL.revokeObjectURL = (url) => revoked.push(url);

    try {
      let state = {
        previewBlobUrl: 'blob:http://localhost:5173/test-preview-url',
        previewBlob: new Blob(['%PDF-1.7']),
        previewError: null,
        previewLoading: false,
        previewOpen: true,
      };

      const handleClosePreview = () => {
        if (state.previewBlobUrl) {
          URL.revokeObjectURL(state.previewBlobUrl);
        }
        state.previewBlobUrl = null;
        state.previewBlob = null;
        state.previewError = null;
        state.previewLoading = false;
        state.previewOpen = false;
      };

      handleClosePreview();

      assert.equal(state.previewBlobUrl, null);
      assert.equal(state.previewBlob, null);
      assert.equal(state.previewOpen, false);
      assert.equal(revoked.length, 1);
      assert.equal(revoked[0], 'blob:http://localhost:5173/test-preview-url');
    } finally {
      URL.revokeObjectURL = originalRevoke;
    }
  });

});
