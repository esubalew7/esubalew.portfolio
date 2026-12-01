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
 * Triggers a file download in the browser, handling both same-origin local files
 * and cross-origin Cloudinary URLs where standard <a download> is blocked by browsers.
 *
 * @param {string} url - Target CV URL
 * @param {string} [fileName] - File download name
 * @returns {Promise<void>}
 */
export async function triggerCvDownload(url, fileName = DEFAULT_CV_FILENAME) {
  const targetUrl = url ? url.trim() : DEFAULT_FALLBACK_CV;

  // SSR / Node environment safeguard
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return;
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
    return;
  }

  // 2. Cross-origin remote URL (e.g. Cloudinary)
  // Fetch as blob to generate same-origin object URL so modern browsers honor download attribute
  try {
    const response = await fetch(targetUrl, { mode: 'cors' });
    if (!response.ok) {
      throw new Error(`HTTP error ${response.status}`);
    }
    const blob = await response.blob();
    const blobUrl = window.URL.createObjectURL(blob);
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
  } catch (err) {
    // 3. Fallback: For non-raw Cloudinary image URLs, getCloudinaryDownloadUrl applies fl_attachment.
    // For Cloudinary raw resources, getCloudinaryDownloadUrl preserves targetUrl completely untransformed.
    console.warn('[cvResolver] Cross-origin fetch failed for CV download, using direct link fallback:', err.message);
    const fallbackUrl = getCloudinaryDownloadUrl(targetUrl, fileName);
    const link = document.createElement('a');
    link.href = fallbackUrl;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }
}
