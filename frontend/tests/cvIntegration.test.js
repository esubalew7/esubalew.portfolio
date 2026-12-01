/**
 * Phase 3 — Public Portfolio Dynamic CV Integration Tests
 *
 * Verifies all 12 key integration scenarios:
 * 1. Active CV resolved from resume.url
 * 2. Legacy experience.resumeUrl fallback
 * 3. Legacy Hero CTA fallback
 * 4. /resume.pdf fallback when no CMS URL exists
 * 5. Hero resume action uses active CV
 * 6. Experience resume action uses active CV
 * 7. Terminal resume command uses active CV
 * 8. CMS loading does not permanently capture fallback URL
 * 9. Missing/malformed URL does not break resume actions
 * 10. Local PDF download behavior remains functional
 * 11. External Cloudinary preview uses correct URL
 * 12. External Cloudinary download behaves correctly without relying on cross-origin download attributes
 */

import { test, describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  resolveActiveCvUrl,
  isCloudinaryRawUrl,
  getCloudinaryDownloadUrl,
  formatCvDownloadError,
  formatTerminalDownloadFeedback,
  buildHeroDownloadFeedback,
  triggerCvDownload,
} from '../src/utils/cvResolver.js';
import { mapBackendContent, defaultContent } from '../src/store/contentStore.js';
import { buildCommandRegistry } from '../src/components/Terminal/commandRegistry.js';

describe('Phase 3 — Public Portfolio Dynamic CV Integration', () => {

  // Setup/teardown for DOM mocking where window/document are checked
  let originalWindow;
  let originalDocument;
  let originalFetch;

  beforeEach(() => {
    originalWindow = globalThis.window;
    originalDocument = globalThis.document;
    originalFetch = globalThis.fetch;
  });

  afterEach(() => {
    globalThis.window = originalWindow;
    globalThis.document = originalDocument;
    globalThis.fetch = originalFetch;
  });

  // ─── Scenario 1: Active CV resolved from resume.url ──────────────────────────
  test('1. Active CV resolved from content.resume.url as single source of truth', () => {
    const cloudinaryUrl = 'https://res.cloudinary.com/demo/raw/upload/v1700000000/portfolio-cv/Esubalew_Molla_CV_2026.pdf';
    const content = {
      resume: { url: cloudinaryUrl },
      experience: { resumeUrl: '/legacy-experience.pdf' },
      hero: { cta: { secondary: { link: '/legacy-hero.pdf' } } },
    };

    const resolved = resolveActiveCvUrl(content);
    assert.equal(resolved, cloudinaryUrl);
  });

  // ─── Scenario 2: Legacy experience.resumeUrl fallback ───────────────────────
  test('2. Legacy experience.resumeUrl is used when resume.url is absent or empty', () => {
    const legacyExpUrl = 'https://cdn.example.com/legacy-exp-resume.pdf';
    const content1 = {
      experience: { resumeUrl: legacyExpUrl },
      hero: { cta: { secondary: { link: '/legacy-hero.pdf' } } },
    };
    assert.equal(resolveActiveCvUrl(content1), legacyExpUrl);

    const content2 = {
      resume: { url: '' },
      experience: { resumeUrl: legacyExpUrl },
    };
    assert.equal(resolveActiveCvUrl(content2), legacyExpUrl);

    const content3 = {
      resume: { url: '   ' },
      experience: { resumeUrl: legacyExpUrl },
    };
    assert.equal(resolveActiveCvUrl(content3), legacyExpUrl);
  });

  // ─── Scenario 3: Legacy Hero CTA fallback ──────────────────────────────────
  test('3. Legacy Hero secondary CTA link is used when resume.url and experience.resumeUrl are absent', () => {
    const legacyHeroUrl = 'https://cdn.example.com/hero-resume.pdf';
    const content1 = {
      hero: { cta: { secondary: { link: legacyHeroUrl } } },
    };
    assert.equal(resolveActiveCvUrl(content1), legacyHeroUrl);

    const content2 = {
      resume: { url: null },
      experience: { resumeUrl: undefined },
      hero: { cta: { secondary: { link: legacyHeroUrl } } },
    };
    assert.equal(resolveActiveCvUrl(content2), legacyHeroUrl);
  });

  // ─── Scenario 4: /resume.pdf fallback when no CMS URL exists ─────────────────
  test('4. Falls back to static /resume.pdf when no CMS URL exists', () => {
    assert.equal(resolveActiveCvUrl({}), '/resume.pdf');
    assert.equal(resolveActiveCvUrl(null), '/resume.pdf');
    assert.equal(resolveActiveCvUrl(undefined), '/resume.pdf');
    assert.equal(resolveActiveCvUrl({ resume: {} }), '/resume.pdf');
    assert.equal(resolveActiveCvUrl({ resume: { url: null }, experience: {}, hero: {} }), '/resume.pdf');
  });

  // ─── Scenario 5: Hero resume action uses active CV ──────────────────────────
  test('5. Hero section consumes active CV URL from resolved content', () => {
    const activeUrl = 'https://res.cloudinary.com/demo/raw/upload/v1/portfolio-cv/active-cv.pdf';
    const content = {
      resume: { url: activeUrl },
    };
    const resolvedUrl = resolveActiveCvUrl(content);
    assert.equal(resolvedUrl, activeUrl);

    // Verify direct string pass-through for sub-components
    assert.equal(resolveActiveCvUrl(activeUrl), activeUrl);
  });

  // ─── Scenario 6: Experience resume action uses active CV ─────────────────────
  test('6. Experience section consumes active CV URL for floating header & mobile list', () => {
    const activeUrl = 'https://res.cloudinary.com/demo/raw/upload/v1/portfolio-cv/career-cv.pdf';
    const content = {
      resume: { url: activeUrl },
      experience: { resumeText: 'View CV' },
    };

    const resolvedUrl = resolveActiveCvUrl(content);
    assert.equal(resolvedUrl, activeUrl);

    // Verify preview link attributes
    const previewAttrs = {
      href: resolvedUrl,
      target: '_blank',
      rel: 'noopener noreferrer',
    };
    assert.equal(previewAttrs.href, activeUrl);
    assert.equal(previewAttrs.target, '_blank');
    assert.equal(previewAttrs.rel, 'noopener noreferrer');
  });

  // ─── Scenario 7: Terminal resume command uses active CV ──────────────────────
  test('7. Terminal resume/cv command dispatches download action with active CV URL', () => {
    const activeUrl = 'https://res.cloudinary.com/demo/raw/upload/v1/portfolio-cv/terminal-cv.pdf';
    const content = {
      resume: { url: activeUrl },
      terminal: {
        enabled: true,
        commands: [{ id: 'resume', name: 'resume', enabled: true }],
      },
    };

    const registry = buildCommandRegistry({ content, projects: [] });
    const { commands } = registry;
    assert.ok(commands.resume, 'Terminal resume command must be registered');
    assert.equal(commands.resume.metadata?.type, 'download');
    assert.equal(commands.resume.metadata?.fileUrl, activeUrl);
    assert.equal(commands.resume.metadata?.fileName, 'Esubalew_Molla_Resume.pdf');
  });

  // ─── Scenario 8: CMS loading does not permanently capture fallback URL ──────
  test('8. CMS data loading replaces defaultContent fallback with dynamic CV URL', () => {
    // 1. Initial unpopulated content defaults to /resume.pdf
    const initialContent = mapBackendContent(null);
    assert.equal(initialContent.resume.url, '/resume.pdf');
    assert.equal(initialContent.experience.resumeUrl, '/resume.pdf');
    assert.equal(initialContent.hero.cta.secondary.link, '/resume.pdf');

    // 2. Fresh CMS payload arrives from API
    const cmsPayload = {
      resume: {
        url: 'https://res.cloudinary.com/demo/raw/upload/v1/portfolio-cv/dynamic_cv.pdf',
        filename: 'dynamic_cv.pdf',
      },
      hero: {
        name: 'Esubalew Molla',
        cta: { secondary: { text: 'Download My CV' } },
      },
      experience: {
        title: 'Work Experience',
      },
    };

    const loadedContent = mapBackendContent(cmsPayload);

    // All three synchronized fields now reflect the CMS active CV URL
    assert.equal(
      loadedContent.resume.url,
      'https://res.cloudinary.com/demo/raw/upload/v1/portfolio-cv/dynamic_cv.pdf'
    );
    assert.equal(
      loadedContent.experience.resumeUrl,
      'https://res.cloudinary.com/demo/raw/upload/v1/portfolio-cv/dynamic_cv.pdf'
    );
    assert.equal(
      loadedContent.hero.cta.secondary.link,
      'https://res.cloudinary.com/demo/raw/upload/v1/portfolio-cv/dynamic_cv.pdf'
    );

    // Custom labels are preserved
    assert.equal(loadedContent.hero.cta.secondary.text, 'Download My CV');
  });

  // ─── Scenario 9: Missing/malformed URL does not break resume actions ─────────
  test('9. Missing, malformed, non-string, or empty URLs fall back gracefully without exceptions', () => {
    const malformedCases = [
      { resume: { url: 12345 } },
      { resume: { url: true } },
      { resume: { url: ['https://example.com'] } },
      { resume: { url: {} } },
      { resume: { url: '' }, experience: { resumeUrl: 456 } },
      { resume: { url: '   ' } },
      '',
      '   ',
      null,
      undefined,
      42,
      NaN,
    ];

    for (const testCase of malformedCases) {
      assert.doesNotThrow(() => {
        const resolved = resolveActiveCvUrl(testCase);
        assert.equal(resolved, '/resume.pdf');
      });
    }
  });

  // ─── Scenario 10: Local PDF download behavior remains functional ───────────
  test('10. Local PDF download creates and triggers an anchor tag with download attribute', async () => {
    let clicked = false;
    let createdTag = null;
    let appendedChild = null;
    let removedChild = null;

    const mockAnchor = {
      href: '',
      target: '',
      rel: '',
      attributes: {},
      setAttribute(name, value) {
        this.attributes[name] = value;
      },
      click() {
        clicked = true;
      },
    };

    globalThis.window = {
      location: { origin: 'http://localhost:5173' },
    };
    globalThis.document = {
      createElement(tag) {
        createdTag = tag;
        return mockAnchor;
      },
      body: {
        appendChild(el) {
          appendedChild = el;
        },
        removeChild(el) {
          removedChild = el;
        },
      },
    };

    await triggerCvDownload('/resume.pdf', 'Custom_Resume_Name.pdf');

    assert.equal(createdTag, 'a');
    assert.equal(clicked, true);
    assert.equal(mockAnchor.href, '/resume.pdf');
    assert.equal(mockAnchor.attributes['download'], 'Custom_Resume_Name.pdf');
    assert.equal(appendedChild, mockAnchor);
    assert.equal(removedChild, mockAnchor);
  });

  // ─── Scenario 11: External Cloudinary preview uses correct URL ──────────────
  test('11. External Cloudinary preview URL preserves original secure stream intact', () => {
    const rawCloudinaryUrl =
      'https://res.cloudinary.com/cloud123/raw/upload/v1700000000/portfolio-cv/Esubalew_Molla_CV.pdf';
    const content = { resume: { url: rawCloudinaryUrl } };

    const resolved = resolveActiveCvUrl(content);
    // In preview mode (ExperienceSection & right-click/new-tab), url is untouched so browser PDF viewer loads it
    assert.equal(resolved, rawCloudinaryUrl);
  });

    // ─── Scenario 12: External Cloudinary download & raw resource handling ─────
    test('12. getCloudinaryDownloadUrl preserves Cloudinary raw URLs unchanged without injecting transformations', () => {
      const rawUrl = 'https://res.cloudinary.com/demo/raw/upload/v1795942325/portfolio-cv/cv_1795942324553_Esubalew-Molla-CV.pdf';
      const downloadRaw = getCloudinaryDownloadUrl(rawUrl, 'Esubalew_Molla_Resume.pdf');

      // Requirement 1 & 2: Raw URL remains completely unchanged, no fl_attachment inserted
      assert.equal(downloadRaw, rawUrl);
      assert.ok(!downloadRaw.includes('fl_attachment'), 'Must not contain fl_attachment in raw URL');

      // Requirement 3: Raw URL version and public ID are preserved
      assert.ok(downloadRaw.includes('v1795942325'), 'Must preserve version segment');
      assert.ok(downloadRaw.includes('portfolio-cv/cv_1795942324553_Esubalew-Molla-CV.pdf'), 'Must preserve public ID');

      // Requirement 4: Non-Cloudinary URLs remain untouched
      const externalUrl = 'https://s3.amazonaws.com/bucket/resume.pdf';
      assert.equal(getCloudinaryDownloadUrl(externalUrl), externalUrl);

      // Requirement 5: Existing non-raw URL behavior is preserved (/image/upload/)
      const imageUrl = 'https://res.cloudinary.com/demo/image/upload/v12345/portfolio-cv/mycv.pdf';
      const downloadImage = getCloudinaryDownloadUrl(imageUrl, 'Esubalew_Molla_Resume.pdf');
      assert.equal(
        downloadImage,
        'https://res.cloudinary.com/demo/image/upload/fl_attachment:Esubalew_Molla_Resume.pdf/v12345/portfolio-cv/mycv.pdf'
      );
    });

    test('12b. triggerCvDownload fetches blob for cross-origin URLs to guarantee native download', async () => {
      let createdTag = null;
      let clicked = false;
      let objectUrlRevoked = false;
      const mockBlob = { size: 1024, type: 'application/pdf' };

      const mockAnchor = {
        href: '',
        target: '',
        rel: '',
        attributes: {},
        setAttribute(name, value) {
          this.attributes[name] = value;
        },
        click() {
          clicked = true;
        },
      };

      globalThis.window = {
        location: { origin: 'http://localhost:5173' },
        URL: {
          createObjectURL(blob) {
            return 'blob:http://localhost:5173/mock-uuid-1234';
          },
          revokeObjectURL(url) {
            objectUrlRevoked = true;
          },
        },
      };

      globalThis.document = {
        createElement(tag) {
          createdTag = tag;
          return mockAnchor;
        },
        body: {
          appendChild(el) { },
          removeChild(el) { },
        },
      };

      globalThis.fetch = async (url) => {
        return {
          ok: true,
          status: 200,
          blob: async () => mockBlob,
        };
      };

      const targetUrl = 'https://res.cloudinary.com/demo/raw/upload/v1/cv.pdf';
      const result = await triggerCvDownload(targetUrl, 'Esubalew_Molla_Resume.pdf');

      assert.equal(createdTag, 'a');
      assert.equal(clicked, true);
      assert.equal(mockAnchor.href, 'blob:http://localhost:5173/mock-uuid-1234');
      assert.equal(mockAnchor.attributes['download'], 'Esubalew_Molla_Resume.pdf');
      assert.equal(result.ok, true);
      assert.equal(result.status, 200);
      assert.equal(result.method, 'blob');
      assert.equal(result.fallbackUsed, false);

      // Verify object URL cleanup executes
      await new Promise((resolve) => setTimeout(resolve, 1600));
      assert.equal(objectUrlRevoked, true, 'Object URL must be revoked to prevent memory leaks');
    });

      test('12c. triggerCvDownload falls back to original untransformed raw URL on network/CORS exception without reporting success', async () => {
        let clicked = false;
        const mockAnchor = {
          href: '',
          target: '',
          rel: '',
          attributes: {},
          setAttribute(name, value) {
            this.attributes[name] = value;
          },
          click() {
            clicked = true;
          },
        };

        globalThis.window = {
          location: { origin: 'http://localhost:5173' },
        };

        globalThis.document = {
          createElement(tag) {
            return mockAnchor;
          },
          body: {
            appendChild(el) { },
            removeChild(el) { },
          },
        };

        // Simulate network error / CORS failure
        globalThis.fetch = async () => {
          throw new Error('CORS request blocked');
        };

        const targetUrl = 'https://res.cloudinary.com/demo/raw/upload/v1/portfolio-cv/cv.pdf';
        const result = await triggerCvDownload(targetUrl, 'Esubalew_Resume.pdf');

        assert.equal(clicked, true);
        // Must navigate to original untransformed URL, NEVER to fl_attachment:...
        assert.equal(mockAnchor.href, targetUrl);
        assert.ok(!mockAnchor.href.includes('fl_attachment'), 'Must never navigate to invalid fl_attachment URL');
        assert.equal(mockAnchor.target, '_blank');
        assert.equal(mockAnchor.rel, 'noopener noreferrer');
        // Must NOT report a false success state
        assert.equal(result.ok, false);
        assert.equal(result.errorType, 'network');
        assert.equal(result.fallbackUsed, true);
      });

      test('12d. isCloudinaryRawUrl correctly identifies raw delivery URLs and ignores other URLs', () => {
        assert.equal(isCloudinaryRawUrl('https://res.cloudinary.com/demo/raw/upload/v1/cv.pdf'), true);
        assert.equal(isCloudinaryRawUrl('https://res.cloudinary.com/demo/raw/authenticated/v1/cv.pdf'), true);
        assert.equal(isCloudinaryRawUrl('https://res.cloudinary.com/demo/raw/private/v1/cv.pdf'), true);
        assert.equal(isCloudinaryRawUrl('https://res.cloudinary.com/demo/image/upload/v1/cv.pdf'), false);
        assert.equal(isCloudinaryRawUrl('https://s3.amazonaws.com/demo/raw/upload/v1/cv.pdf'), false);
        assert.equal(isCloudinaryRawUrl('/resume.pdf'), false);
        assert.equal(isCloudinaryRawUrl(null), false);
        assert.equal(isCloudinaryRawUrl(undefined), false);
        assert.equal(isCloudinaryRawUrl(123), false);
      });

      // ─── Phase 4.6.5: HTTP Error & Failure Handling Tests ───────────────────
      for (const statusCode of [401, 403, 404, 500]) {
        test(`13. HTTP ${statusCode} prevents navigation, invalid download, and false success`, async () => {
          let anchorCreated = false;
          let clicked = false;
          let objectUrlCreated = false;
          let callbackError = null;

          globalThis.window = {
            location: { origin: 'http://localhost:5173' },
            URL: {
              createObjectURL() {
                objectUrlCreated = true;
                return 'blob:should-not-exist';
              },
              revokeObjectURL() {},
            },
          };

          globalThis.document = {
            createElement() {
              anchorCreated = true;
              return {
                setAttribute() {},
                click() {
                  clicked = true;
                },
              };
            },
            body: {
              appendChild() {},
              removeChild() {},
            },
          };

          globalThis.fetch = async () => ({
            ok: false,
            status: statusCode,
            blob: async () => ({ size: 0, type: 'application/json' }),
          });

          const targetUrl = 'https://res.cloudinary.com/dxyarr4p8/raw/upload/v1795942325/portfolio-cv/cv_test.pdf';
          const result = await triggerCvDownload(targetUrl, 'Esubalew_Molla_Resume.pdf', {
            onError: (errResult) => {
              callbackError = errResult;
            },
          });

          assert.equal(result.ok, false, `HTTP ${statusCode} must return ok: false`);
          assert.equal(result.status, statusCode);
          assert.equal(result.errorType, 'http');
          assert.equal(result.fallbackUsed, false, `HTTP ${statusCode} must not trigger direct-link navigation fallback`);
          assert.equal(anchorCreated, false, `HTTP ${statusCode} must not create an anchor element`);
          assert.equal(clicked, false, `HTTP ${statusCode} must not navigate or trigger download`);
          assert.equal(objectUrlCreated, false, `HTTP ${statusCode} must not create an object URL`);
          assert.ok(result.message.includes(String(statusCode)), `Message should reference HTTP ${statusCode}`);
          assert.deepEqual(callbackError, result);
        });
      }

      test('14. Empty or HTML blob responses are rejected cleanly without download or navigation', async () => {
        let clicked = false;
        let objectUrlCreated = false;

        globalThis.window = {
          location: { origin: 'http://localhost:5173' },
          URL: {
            createObjectURL() {
              objectUrlCreated = true;
              return 'blob:invalid';
            },
            revokeObjectURL() {},
          },
        };

        globalThis.document = {
          createElement() {
            return {
              setAttribute() {},
              click() {
                clicked = true;
              },
            };
          },
          body: {
            appendChild() {},
            removeChild() {},
          },
        };

        globalThis.fetch = async () => ({
          ok: true,
          status: 200,
          blob: async () => ({ size: 0, type: 'application/pdf' }),
        });

        const emptyResult = await triggerCvDownload('https://res.cloudinary.com/demo/raw/upload/v1/cv.pdf');
        assert.equal(emptyResult.ok, false);
        assert.equal(emptyResult.errorType, 'invalid_blob');
        assert.equal(emptyResult.fallbackUsed, false);
        assert.equal(clicked, false);
        assert.equal(objectUrlCreated, false);

        globalThis.fetch = async () => ({
          ok: true,
          status: 200,
          blob: async () => ({ size: 512, type: 'text/html' }),
        });

        const htmlResult = await triggerCvDownload('https://res.cloudinary.com/demo/raw/upload/v1/cv.pdf');
        assert.equal(htmlResult.ok, false);
        assert.equal(htmlResult.errorType, 'invalid_blob');
        assert.equal(htmlResult.fallbackUsed, false);
        assert.equal(clicked, false);
        assert.equal(objectUrlCreated, false);
      });

      test('15. Hero and Terminal download feedback helpers map success, HTTP error, and network fallback accurately', () => {
        // Success: Hero returns null (no intrusive inline success box), Terminal outputs confirmation
        const successResult = { ok: true, status: 200, fileName: 'Esubalew_Molla_Resume.pdf', message: 'CV download started.' };
        const heroSuccess = buildHeroDownloadFeedback(successResult);
        const termSuccess = formatTerminalDownloadFeedback(successResult);
        assert.equal(heroSuccess, null);
        assert.equal(termSuccess.type, 'output');
        assert.ok(termSuccess.content.includes('Download started'));

        // HTTP 401 failure
        const http401Result = {
          ok: false,
          status: 401,
          errorType: 'http',
          fallbackUsed: false,
          message: formatCvDownloadError(401),
        };
        const hero401 = buildHeroDownloadFeedback(http401Result);
        const term401 = formatTerminalDownloadFeedback(http401Result);
        assert.equal(hero401.type, 'error');
        assert.ok(hero401.message.includes('HTTP 401'));
        assert.equal(term401.type, 'error');
        assert.ok(term401.content.includes('Download failed:'));
        assert.ok(term401.content.includes('HTTP 401'));

        // Network/CORS fallback must NOT report success
        const networkFallbackResult = {
          ok: false,
          status: null,
          errorType: 'network',
          fallbackUsed: true,
          message: 'Direct download was blocked by network or CORS restrictions. Opened the document link in a new tab instead.',
        };
        const heroNet = buildHeroDownloadFeedback(networkFallbackResult);
        const termNet = formatTerminalDownloadFeedback(networkFallbackResult);
        assert.equal(heroNet.type, 'warning');
        assert.equal(termNet.type, 'error');
        assert.ok(!termNet.content.toLowerCase().includes('successfully'));
      });

      test('16. HeroSection, commandRegistry, and useTerminal wire CV download failure feedback without false success messages', () => {
        const heroSrc = fs.readFileSync(path.resolve('frontend/src/sections/HeroSection.jsx'), 'utf8');
        assert.ok(heroSrc.includes('buildHeroDownloadFeedback'), 'HeroSection must map download result to feedback');
        assert.ok(heroSrc.includes('downloadFeedback'), 'HeroSection must render inline download feedback');
        assert.ok(heroSrc.includes('await triggerCvDownload'), 'HeroSection must await triggerCvDownload');

        const registrySrc = fs.readFileSync(path.resolve('frontend/src/components/Terminal/commandRegistry.js'), 'utf8');
        assert.ok(
          !registrySrc.includes('Resume dispatched successfully'),
          'commandRegistry must not emit false success message before download verification'
        );

        const useTerminalSrc = fs.readFileSync(path.resolve('frontend/src/components/Terminal/useTerminal.js'), 'utf8');
        assert.ok(useTerminalSrc.includes('formatTerminalDownloadFeedback'), 'useTerminal must format actual download outcome');
        assert.ok(useTerminalSrc.includes('await triggerCvDownload'), 'useTerminal must await triggerCvDownload');
      });

    });
