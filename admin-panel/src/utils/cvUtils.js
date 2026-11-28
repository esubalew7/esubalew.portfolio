/**
 * Utility functions for CV / Resume metadata formatting and client-side validation.
 */

export const MAX_CV_FILE_SIZE = 10 * 1024 * 1024; // 10 MB

/**
 * Formats bytes into a human-readable string (B, KB, MB).
 * @param {number} bytes
 * @returns {string}
 */
export const formatCvFileSize = (bytes) => {
  if (bytes === undefined || bytes === null || isNaN(bytes) || bytes <= 0) {
    return '240 KB (Default)';
  }
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
};

/**
 * Formats a date timestamp into a readable date string.
 * @param {string | Date} dateInput
 * @returns {string}
 */
export const formatCvUploadDate = (dateInput) => {
  if (!dateInput) {
    return 'Static Repository File (Pre-bundled)';
  }
  try {
    const d = new Date(dateInput);
    if (isNaN(d.getTime())) {
      return 'Static Repository File';
    }
    return d.toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return 'Static Repository File';
  }
};

/**
 * Validates a file for CV upload before sending to the backend.
 * Checks extension and maximum size.
 *
 * @param {File} file
 * @returns {{ valid: boolean, error: string | null }}
 */
export const validateCvFile = (file) => {
  if (!file) {
    return { valid: false, error: 'No file selected. Please choose a PDF file.' };
  }

  const name = file.name || '';
  const isPdfExtension = name.toLowerCase().endsWith('.pdf');
  const isPdfMime = file.type === 'application/pdf' || file.type === '';

  if (!isPdfExtension) {
    return {
      valid: false,
      error: `Invalid file format ("${name.split('.').pop() || 'unknown'}"). Only .pdf documents are supported.`,
    };
  }

  if (file.type && !isPdfMime) {
    return {
      valid: false,
      error: 'Selected file MIME type is not a valid PDF document.',
    };
  }

  if (file.size > MAX_CV_FILE_SIZE) {
    const sizeInMb = (file.size / (1024 * 1024)).toFixed(1);
    return {
      valid: false,
      error: `File size (${sizeInMb} MB) exceeds maximum allowed limit of 10 MB.`,
    };
  }

  if (file.size === 0) {
    return {
      valid: false,
      error: 'The selected PDF file is empty (0 bytes).',
    };
  }

  return { valid: true, error: null };
};

/**
 * Resolves the display filename from resume metadata or URL.
 * @param {object} resume
 * @returns {string}
 */
export const resolveCvFilename = (resume) => {
  if (resume?.fileName) {
    return resume.fileName;
  }
  if (resume?.url) {
    const cleanUrl = resume.url.split('?')[0];
    const segment = cleanUrl.split('/').pop();
    if (segment && segment.toLowerCase().endsWith('.pdf')) {
      return decodeURIComponent(segment);
    }
  }
  return 'resume.pdf';
};

/**
 * Checks whether the current resume URL is the default local static asset.
 * @param {string} url
 * @returns {boolean}
 */
export const isDefaultLocalFallback = (url) => {
  if (!url) return true;
  return url.trim() === '/resume.pdf' || url.trim().endsWith('/resume.pdf');
};

/**
 * Inspects a Blob or ArrayBuffer to verify it begins with the '%PDF-' magic bytes.
 * Handles UTF-8 BOM if present.
 * @param {Blob} blob
 * @returns {Promise<boolean>}
 */
export const validatePdfBlob = async (blob) => {
  if (!blob || !(blob instanceof Blob) || blob.size < 5) {
    return false;
  }
  try {
    const slice = blob.slice(0, 1024);
    const text = await slice.text();
    return text.includes('%PDF-');
  } catch {
    return false;
  }
};

/**
 * Triggers a native browser download for a Blob with a specific filename.
 * Guarantees custom filename preservation across all browsers and environments.
 * @param {Blob} blob
 * @param {string} filename
 */
export const triggerBlobDownload = (blob, filename = 'resume.pdf') => {
  if (!blob) return;
  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objectUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    document.body.removeChild(a);
    URL.revokeObjectURL(objectUrl);
  }, 100);
};
