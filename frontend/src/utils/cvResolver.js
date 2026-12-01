/**
 * CV Resolution and Cross-Origin Download Utilities
 *
 * Centralizes CV URL resolution, fallback hierarchies, and cross-origin download behaviors
 * across the public portfolio frontend (Hero, Experience, Terminal, About, Contact).
 */

const DEFAULT_FALLBACK_CV = '/resume.pdf';
const DEFAULT_CV_FILENAME = 'Esubalew_Molla_Resume.pdf';

/**
 * Resolves the active CV URL from content store data with strict priority and fallback:
 * 1. content.resume.url (primary single source of truth)
 * 2. content.experience.resumeUrl (legacy compatibility)
 * 3. content.hero.cta.secondary.link (legacy hero CTA fallback)
 * 4. '/resume.pdf' (static local asset fallback)
 *
 * @param {object|string} [content] - Content state object or direct URL
 * @returns {string} - Active CV URL
 */
export function resolveActiveCvUrl(content) {
  if (typeof content === 'string' && content.trim()) {
    return content.trim();
  }

  if (!content || typeof content !== 'object') {
    return DEFAULT_FALLBACK_CV;
  }

  // 1. Primary CMS resume URL
  const resumeUrl = content.resume?.url;
  if (typeof resumeUrl === 'string' && resumeUrl.trim()) {
    return resumeUrl.trim();
  }

  // 2. Legacy experience resume URL
  const expResumeUrl = content.experience?.resumeUrl;
  if (typeof expResumeUrl === 'string' && expResumeUrl.trim()) {
    return expResumeUrl.trim();
  }

  // 3. Legacy hero secondary CTA link
  const heroCtaLink = content.hero?.cta?.secondary?.link;
  if (typeof heroCtaLink === 'string' && heroCtaLink.trim()) {
    return heroCtaLink.trim();
  }

  // 4. Default static fallback
  return DEFAULT_FALLBACK_CV;
}

/**
 * Detects whether a URL is a Cloudinary raw resource delivery URL.
 * Raw assets in Cloudinary (e.g. /raw/upload/) do not support image/delivery transformations.
 *
 * @param {string} url
 * @returns {boolean}
 */
export function isCloudinaryRawUrl(url) {
  if (!url || typeof url !== 'string') return false;
  return url.includes('res.cloudinary.com') && /\/raw\/(upload|authenticated|private)\//.test(url);
}

/**
 * Transforms a Cloudinary URL to force attachment download with a specified filename.
 * Injects `fl_attachment:<filename>` into `/image/upload/` delivery URLs where transformations are supported.
 * For `/raw/upload/` delivery URLs, transformations are NOT supported by Cloudinary and produce HTTP 400;
 * raw URLs are preserved completely unchanged.
 *
 * @param {string} url - The CV URL
 * @param {string} [fileName] - Desired download filename
 * @returns {string} - Download-optimized URL or original URL
 */
export function getCloudinaryDownloadUrl(url, fileName = DEFAULT_CV_FILENAME) {
  if (!url || typeof url !== 'string') {
    return DEFAULT_FALLBACK_CV;
  }

  const cleanUrl = url.trim();
  if (!cleanUrl.includes('res.cloudinary.com')) {
    return cleanUrl;
  }

  // Cloudinary raw resources (e.g. /raw/upload/) do not support transformations.
  // Injecting fl_attachment or any transformation parameter causes Cloudinary to reject the request
  // with HTTP 400 ("Invalid flag in transformation"). For raw resources, preserve the URL unchanged.
  if (isCloudinaryRawUrl(cleanUrl)) {
    return cleanUrl;
  }

  // Avoid duplicating fl_attachment if already present
  if (cleanUrl.includes('fl_attachment')) {
    return cleanUrl;
  }

  const safeFileName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');

  if (cleanUrl.includes('/image/upload/')) {
    return cleanUrl.replace('/image/upload/', `/image/upload/fl_attachment:${safeFileName}/`);
  }

  return cleanUrl;
}

/**
 * Formats a clear, visitor-friendly error message for failed HTTP CV downloads.
 *
 * @param {number|null} status - HTTP status code
 * @returns {string}
 */
export function formatCvDownloadError(status) {
  if (status === 401 || status === 403) {
    return `CV download is currently unavailable (access denied: HTTP ${status}). Please try again later or reach out via the contact section.`;
  }
  if (status === 404) {
    return 'CV document could not be found (HTTP 404). Please try again later.';
  }
  if (typeof status === 'number' && status >= 500) {
    return `CV storage server error (HTTP ${status}). Please try again later.`;
  }
  if (typeof status === 'number' && status >= 400) {
    return `Unable to download CV (HTTP ${status}). Please try again later.`;
  }
  return 'Unable to download CV at this time. Please try again later.';
}

/**
 * Maps a `triggerCvDownload` result to a terminal line payload.
 * Never reports a fallback or HTTP error as a successful download.
 *
 * @param {object} result - Result object returned by triggerCvDownload
 * @returns {{ type: 'output'|'error', content: string }|null}
 */
export function formatTerminalDownloadFeedback(result) {
  if (!result) return null;

  if (result.ok) {
    const fileLabel = result.fileName || DEFAULT_CV_FILENAME;
    return {
      type: 'output',
      content: `Download started: ${fileLabel}. Please check your browser's Downloads folder.`,
    };
  }

  if (result.fallbackUsed) {
    return {
      type: 'error',
      content: result.message || 'Direct download was blocked by network or CORS restrictions. Opened the document link in a new tab instead.',
    };
  }

  return {
    type: 'error',
    content: `Download failed: ${result.message || 'Unable to retrieve CV document.'}`,
  };
}

/**
 * Maps a `triggerCvDownload` result to a UI feedback state for Hero CTA.
 * Returns null on success so normal downloads remain unobtrusive, and
 * returns an error/warning payload only when the download fails or falls back.
 *
 * @param {object} result - Result object returned by triggerCvDownload
 * @returns {{ type: 'warning'|'error', message: string }|null}
 */
export function buildHeroDownloadFeedback(result) {
  if (!result) {
    return {
      type: 'error',
      message: 'Unable to download CV at this time. Please try again later.',
    };
  }

  if (result.ok) {
    return null;
  }

  return {
    type: result.fallbackUsed ? 'warning' : 'error',
    message: result.message || 'Unable to download CV at this time. Please try again later.',
  };
}

/**
 * Triggers a file download in the browser, handling both same-origin local files
 * and cross-origin Cloudinary URLs where standard <a download> is blocked by browsers.
 *
 * Returns a structured status object so callers can handle successes and failures
 * without false-positive feedback or broken navigation on HTTP errors.
 *
 * @param {string} url - Target CV URL
 * @param {string} [fileName] - File download name
 * @param {object} [options] - Optional callbacks ({ onSuccess, onError })
 * @returns {Promise<{
 *   ok: boolean,
 *   status: number|null,
 *   method?: string,
 *   errorType?: string,
 *   fallbackUsed: boolean,
 *   fallbackUrl?: string,
 *   url: string,
 *   fileName: string,
 *   message: string
 * }>}
 */
export async function triggerCvDownload(url, fileName = DEFAULT_CV_FILENAME, options = {}) {
  const targetUrl = url ? url.trim() : DEFAULT_FALLBACK_CV;

  // SSR / Node environment safeguard
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return {
      ok: false,
      status: null,
      errorType: 'unsupported_environment',
      fallbackUsed: false,
      url: targetUrl,
      fileName,
      message: 'CV download is only supported in a browser environment.',
    };
  }

  const isLocal =
    targetUrl.startsWith('/') ||
    targetUrl.startsWith('./') ||
    targetUrl.startsWith(window.location.origin);

  // 1. Same-origin or local static PDF (e.g. /resume.pdf)
  if (isLocal) {
    const link = document.createElement('a');
    link.href = targetUrl;
    link.setAttribute('download', fileName);
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    const result = {
      ok: true,
      status: 200,
      method: 'local',
      fallbackUsed: false,
      url: targetUrl,
      fileName,
      message: 'CV download started.',
    };
    options?.onSuccess?.(result);
    return result;
  }

  // 2. Cross-origin remote URL (e.g. Cloudinary)
  // Fetch as blob to generate same-origin object URL so modern browsers honor download attribute
  let response;
  try {
    response = await fetch(targetUrl, { mode: 'cors' });
  } catch (networkErr) {
    // Genuine network or CORS exception: fall back to direct untransformed link,
    // but explicitly report ok: false so callers never announce a verified download.
    console.warn('[cvResolver] Cross-origin fetch failed for CV download, using direct link fallback:', networkErr?.message || networkErr);
    const fallbackUrl = getCloudinaryDownloadUrl(targetUrl, fileName);
    const link = document.createElement('a');
    link.href = fallbackUrl;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    const result = {
      ok: false,
      status: null,
      errorType: 'network',
      fallbackUsed: true,
      fallbackUrl,
      url: targetUrl,
      fileName,
      message: 'Direct download was blocked by network or CORS restrictions. Opened the document link in a new tab instead.',
    };
    options?.onError?.(result);
    return result;
  }

  // HTTP errors (e.g. 400, 401, 403, 404, 5xx):
  // Do NOT navigate automatically to the failing URL and do NOT trigger an invalid download.
  if (!response || !response.ok) {
    const status = response?.status ?? null;
    const result = {
      ok: false,
      status,
      errorType: 'http',
      fallbackUsed: false,
      url: targetUrl,
      fileName,
      message: formatCvDownloadError(status),
    };
    options?.onError?.(result);
    return result;
  }

  let blobUrl = null;
  try {
    const blob = await response.blob();
    const isEmptyBlob = !blob || (typeof blob.size === 'number' && blob.size === 0);
    const isHtmlResponse = typeof blob?.type === 'string' && blob.type.toLowerCase().includes('text/html');

    if (isEmptyBlob || isHtmlResponse) {
      const result = {
        ok: false,
        status: response.status,
        errorType: 'invalid_blob',
        fallbackUsed: false,
        url: targetUrl,
        fileName,
        message: 'Received an empty or invalid document response. Unable to download CV.',
      };
      options?.onError?.(result);
      return result;
    }

    blobUrl = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = blobUrl;
    link.setAttribute('download', fileName);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    setTimeout(() => {
      if (typeof window !== 'undefined' && window.URL && typeof window.URL.revokeObjectURL === 'function') {
        window.URL.revokeObjectURL(blobUrl);
      }
    }, 1500);

    const result = {
      ok: true,
      status: response.status,
      method: 'blob',
      fallbackUsed: false,
      url: targetUrl,
      fileName,
      message: 'CV download started.',
    };
    options?.onSuccess?.(result);
    return result;
  } catch (blobErr) {
    if (blobUrl && typeof window !== 'undefined' && window.URL && typeof window.URL.revokeObjectURL === 'function') {
      window.URL.revokeObjectURL(blobUrl);
    }
    const result = {
      ok: false,
      status: response.status,
      errorType: 'blob_error',
      fallbackUsed: false,
      url: targetUrl,
      fileName,
      message: blobErr?.message || 'Failed to process the downloaded CV document.',
    };
    options?.onError?.(result);
    return result;
  }
}
