import { useState, useRef, useCallback, useEffect } from 'react';
import {
  FileText,
  Upload,
  CheckCircle2,
  ExternalLink,
  Download,
  AlertCircle,
  X,
  FileCheck,
  RefreshCw,
  Clock,
  HardDrive,
  ShieldCheck,
  Eye,
} from 'lucide-react';
import Button from '../ui/Button';
import Card from '../ui/Card';
import { useToast } from '../../context/ToastContext';
import api from '../../utils/api';
import {
  validateCvFile,
  formatCvFileSize,
  formatCvUploadDate,
  resolveCvFilename,
  isDefaultLocalFallback,
  validatePdfBlob,
  triggerBlobDownload,
} from '../../utils/cvUtils';

/**
 * Dedicated CV Management Component for Admin Dashboard.
 * Displays active CV status, metadata, preview/download actions,
 * and provides an accessible drag-and-drop upload interface.
 */
const CvManager = ({ resume, onUploadSuccess }) => {
  const { showToast } = useToast();

  const [selectedFile, setSelectedFile] = useState(null);
  const [validationError, setValidationError] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [dragActive, setDragActive] = useState(false);

  // Replacement Confirmation Modal state
  const [showConfirmModal, setShowConfirmModal] = useState(false);

  // In-dashboard PDF Preview & Download state
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState(null);
  const [previewBlobUrl, setPreviewBlobUrl] = useState(null);
  const [previewBlob, setPreviewBlob] = useState(null);
  const [downloading, setDownloading] = useState(false);

  const fileInputRef = useRef(null);
  const dropzoneRef = useRef(null);

  // Active CV metadata resolution (without technical identifiers)
  const activeUrl = resume?.url || '/resume.pdf';
  const isFallback = isDefaultLocalFallback(activeUrl);
  const activeFileName = resolveCvFilename(resume);
  const activeFileSize = resume?.fileSize
    ? formatCvFileSize(resume.fileSize)
    : isFallback
    ? '240 KB (Pre-bundled)'
    : 'Not specified';
  const activeUploadDate = resume?.updatedAt
    ? formatCvUploadDate(resume.updatedAt)
    : isFallback
    ? 'Pre-bundled with portfolio'
    : 'Date not recorded';

  // Revoke object URL on unmount to prevent memory leaks
  useEffect(() => {
    return () => {
      if (previewBlobUrl) {
        URL.revokeObjectURL(previewBlobUrl);
      }
    };
  }, [previewBlobUrl]);

  // Accessibility: close modals when Escape key is pressed
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (showConfirmModal) {
          setShowConfirmModal(false);
        } else if (previewOpen) {
          handleClosePreview();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [previewOpen, showConfirmModal]);

  const handleClosePreview = useCallback(() => {
    if (previewBlobUrl) {
      URL.revokeObjectURL(previewBlobUrl);
    }
    setPreviewBlobUrl(null);
    setPreviewBlob(null);
    setPreviewError(null);
    setPreviewLoading(false);
    setPreviewOpen(false);
  }, [previewBlobUrl]);

  const handleOpenPreview = useCallback(async () => {
    setPreviewOpen(true);
    setPreviewLoading(true);
    setPreviewError(null);

    if (previewBlobUrl) {
      URL.revokeObjectURL(previewBlobUrl);
      setPreviewBlobUrl(null);
      setPreviewBlob(null);
    }

    try {
      let blob = null;

      // Strategy 1: Primary authenticated backend streaming proxy
      try {
        blob = await api.getResumePreviewBlob();
      } catch (proxyErr) {
        console.warn('Backend preview proxy unavailable, attempting direct fetch:', proxyErr.message);
        // Strategy 2: Direct URL fetch
        const res = await fetch(activeUrl);
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}: ${res.statusText || 'Failed to fetch document'}`);
        }
        const contentType = res.headers.get('content-type') || '';
        if (contentType.includes('text/html')) {
          throw new Error('Received an HTML webpage instead of a valid PDF document.');
        }
        blob = await res.blob();
      }

      if (!blob || blob.size === 0) {
        throw new Error('The retrieved document is empty (0 bytes).');
      }

      // Verify binary signature (%PDF-)
      const isValid = await validatePdfBlob(blob);
      if (!isValid) {
        throw new Error('Document content does not match genuine PDF format signature (%PDF-).');
      }

      const objectUrl = URL.createObjectURL(blob);
      setPreviewBlob(blob);
      setPreviewBlobUrl(objectUrl);
    } catch (err) {
      setPreviewError(err.message || 'Failed to load PDF preview.');
    } finally {
      setPreviewLoading(false);
    }
  }, [activeUrl, previewBlobUrl]);

  const handleDownload = useCallback(async () => {
    try {
      setDownloading(true);
      if (previewBlob) {
        triggerBlobDownload(previewBlob, activeFileName);
        return;
      }

      let blob = null;
      try {
        blob = await api.downloadResumeBlob();
      } catch {
        const res = await fetch(activeUrl);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const contentType = res.headers.get('content-type') || '';
        if (contentType.includes('text/html')) {
          throw new Error('Downloaded content is HTML, not a PDF document.');
        }
        blob = await res.blob();
      }

      if (!blob || blob.size === 0) {
        throw new Error('Downloaded document is empty.');
      }

      triggerBlobDownload(blob, activeFileName);
    } catch (err) {
      showToast('Download failed: ' + (err.message || 'Unknown error'), 'error');
    } finally {
      setDownloading(false);
    }
  }, [previewBlob, activeFileName, activeUrl, showToast]);

  // Handle file selection and client-side validation
  const handleSelectFile = (file) => {
    setValidationError('');
    if (!file) return;

    const validation = validateCvFile(file);
    if (!validation.valid) {
      setValidationError(validation.error);
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    setSelectedFile(file);
    setUploadProgress(0);
  };

  const handleInputChange = (e) => {
    const file = e.target.files?.[0];
    handleSelectFile(file);
  };

  // Drag-and-drop event handlers
  const handleDragEnter = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!uploading) setDragActive(true);
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!uploading) setDragActive(true);
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (uploading) return;

    const file = e.dataTransfer?.files?.[0];
    if (file) {
      handleSelectFile(file);
    }
  };

  const handleCancelSelection = () => {
    setSelectedFile(null);
    setValidationError('');
    setUploadProgress(0);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  // Trigger confirmation modal before executing upload
  const handleUploadClick = () => {
    if (!selectedFile || uploading) return;

    const validation = validateCvFile(selectedFile);
    if (!validation.valid) {
      setValidationError(validation.error);
      return;
    }

    setShowConfirmModal(true);
  };

  // Execute upload after confirmation
  const executeUpload = async () => {
    if (!selectedFile || uploading) return;
    setShowConfirmModal(false);

    try {
      setUploading(true);
      setUploadProgress(10);
      setValidationError('');

      const res = await api.uploadResumeDocument(selectedFile, (percent) => {
        setUploadProgress(percent);
      });

      if (res && res.success) {
        showToast('CV document uploaded and synchronized successfully!', 'success');
        setSelectedFile(null);
        setUploadProgress(100);
        if (fileInputRef.current) fileInputRef.current.value = '';

        if (typeof onUploadSuccess === 'function') {
          onUploadSuccess(res.data);
        }
      } else {
        const errorMsg = res?.message || 'Failed to upload CV document';
        setValidationError(errorMsg);
        showToast(errorMsg, 'error');
      }
    } catch (err) {
      const errorMsg = err.response?.data?.message || err.message || 'An error occurred during CV upload';
      setValidationError(errorMsg);
      showToast(errorMsg, 'error');
    } finally {
      setUploading(false);
    }
  };

  // Scroll to upload area when clicking Replace CV
  const handleTriggerReplace = () => {
    if (dropzoneRef.current) {
      dropzoneRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    if (fileInputRef.current) {
      fileInputRef.current.click();
    }
  };

  return (
    <div className="space-y-6">
      {/* 1. Active CV Overview Card */}
      <Card className="border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 overflow-hidden shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-gray-100 dark:border-gray-800">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-blue-50 dark:bg-blue-900/30 flex items-center justify-center text-blue-600 dark:text-blue-400 flex-shrink-0">
              <FileText className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h4 className="text-base font-bold text-gray-900 dark:text-white">Active CV Document</h4>
                {isFallback ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-400 border border-blue-200 dark:border-blue-800">
                    <FileCheck className="w-3 h-3" />
                    Default Active
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800">
                    <CheckCircle2 className="w-3 h-3" />
                    Custom CV Published
                  </span>
                )}
              </div>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                Served to portfolio visitors across Hero, Experience, and Interactive Terminal.
              </p>
            </div>
          </div>

          {/* Action Buttons: In-Dashboard Preview, Reliable Download, and Replace CV */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleOpenPreview}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-gray-700 dark:text-gray-300 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 rounded-xl transition-colors focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:outline-none focus:outline-none"
              title="Preview active CV in dashboard modal"
            >
              <Eye className="w-3.5 h-3.5" />
              Preview CV
            </button>

            <button
              type="button"
              onClick={handleDownload}
              disabled={downloading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 dark:text-blue-400 bg-blue-50 dark:bg-blue-900/30 hover:bg-blue-100 dark:hover:bg-blue-900/50 rounded-xl transition-colors focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:outline-none focus:outline-none disabled:opacity-50"
              title={`Download ${activeFileName}`}
            >
              <Download className="w-3.5 h-3.5" />
              {downloading ? 'Downloading...' : 'Download'}
            </button>

            <button
              type="button"
              onClick={handleTriggerReplace}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-gray-700 dark:text-gray-300 bg-gray-50 dark:bg-gray-800/60 hover:bg-gray-100 dark:hover:bg-gray-700/80 border border-gray-200 dark:border-gray-700 rounded-xl transition-colors focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:outline-none focus:outline-none"
              title="Select a replacement CV file"
            >
              <Upload className="w-3.5 h-3.5" />
              Replace CV
            </button>
          </div>
        </div>

        {/* Metadata Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4">
          <div>
            <span className="text-xs font-semibold text-gray-400 uppercase tracking-wider block">File Name</span>
            <span className="text-sm font-medium text-gray-900 dark:text-gray-200 truncate block mt-0.5" title={activeFileName}>
              {activeFileName}
            </span>
          </div>

          <div>
            <span className="text-xs font-semibold text-gray-400 uppercase tracking-wider block">Format</span>
            <span className="text-sm font-medium text-gray-900 dark:text-gray-200 block mt-0.5">
              PDF Document
            </span>
          </div>

          <div>
            <span className="text-xs font-semibold text-gray-400 uppercase tracking-wider block flex items-center gap-1">
              <HardDrive className="w-3 h-3 text-gray-400" />
              Size
            </span>
            <span className="text-sm font-medium text-gray-900 dark:text-gray-200 block mt-0.5">
              {activeFileSize}
            </span>
          </div>

          <div>
            <span className="text-xs font-semibold text-gray-400 uppercase tracking-wider block flex items-center gap-1">
              <Clock className="w-3 h-3 text-gray-400" />
              Last Updated
            </span>
            <span className="text-sm font-medium text-gray-900 dark:text-gray-200 block mt-0.5 truncate" title={activeUploadDate}>
              {activeUploadDate}
            </span>
          </div>
        </div>

        {/* Distribution Status Footer (clean, no technical storage paths or URLs) */}
        <div className="mt-4 pt-3 border-t border-gray-100 dark:border-gray-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-gray-500 dark:text-gray-400">
          <div className="flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-emerald-500 flex-shrink-0" />
            <span>
              Status: <span className="font-semibold text-gray-700 dark:text-gray-300">
                {isFallback ? 'Default pre-bundled CV active' : 'Custom CV published to visitors'}
              </span>
            </span>
          </div>
          <span className="text-gray-400 dark:text-gray-500 text-xs">
            Synchronized with Hero, Experience & Terminal
          </span>
        </div>
      </Card>

      {/* 2. Drag & Drop Upload Interface */}
      <div className="space-y-3">
        <label className="block text-sm font-bold text-gray-900 dark:text-white">
          Upload Replacement CV Document
        </label>

        {/* Dropzone Container */}
        <div
          ref={dropzoneRef}
          role="button"
          tabIndex={0}
          aria-label="Upload PDF CV dropzone. Click or drag a PDF document here."
          onDragEnter={handleDragEnter}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          onClick={() => !uploading && fileInputRef.current?.click()}
          onKeyDown={(e) => {
            if ((e.key === 'Enter' || e.key === ' ') && !uploading) {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          className={`relative border-2 border-dashed rounded-2xl p-6 sm:p-8 text-center transition-all cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
            dragActive
              ? 'border-blue-500 bg-blue-50/50 dark:bg-blue-950/30'
              : 'border-gray-300 dark:border-gray-700 hover:border-blue-400 dark:hover:border-blue-600 bg-gray-50/50 dark:bg-gray-800/30'
          } ${uploading ? 'opacity-60 cursor-not-allowed pointer-events-none' : ''}`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,application/pdf"
            className="hidden"
            onChange={handleInputChange}
            disabled={uploading}
          />

          <div className="flex flex-col items-center justify-center gap-2">
            <div className="w-12 h-12 rounded-2xl bg-blue-100 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400 flex items-center justify-center transition-transform group-hover:scale-105">
              <Upload className="w-6 h-6" />
            </div>

            <div>
              <p className="text-sm font-semibold text-gray-800 dark:text-gray-200">
                <span className="text-blue-600 dark:text-blue-400 underline decoration-blue-400/50 hover:decoration-blue-500">
                  Click to select PDF
                </span>{' '}
                or drag & drop here
              </p>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                Accepted: <span className="font-semibold text-gray-700 dark:text-gray-300">PDF documents only</span> • Max size: <span className="font-semibold text-gray-700 dark:text-gray-300">10 MB</span>
              </p>
            </div>
          </div>
        </div>

        {/* Validation Error Message Box */}
        {validationError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 p-3.5 rounded-xl bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800/50 text-red-700 dark:text-red-400 text-xs animate-in fade-in"
          >
            <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
            <div className="flex-1 font-medium">{validationError}</div>
            <button
              type="button"
              onClick={() => setValidationError('')}
              className="text-red-400 hover:text-red-600 dark:hover:text-red-300 p-0.5 rounded transition-colors"
              title="Dismiss error"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Selected File Stage & Upload Controls */}
        {selectedFile && (
          <div className="p-4 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50/40 dark:bg-blue-950/20 space-y-3 animate-in fade-in">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 truncate">
                <FileCheck className="w-5 h-5 text-blue-600 dark:text-blue-400 flex-shrink-0" />
                <div className="truncate">
                  <p className="text-sm font-bold text-gray-900 dark:text-white truncate">
                    {selectedFile.name}
                  </p>
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    {formatCvFileSize(selectedFile.size)} • Ready for upload
                  </p>
                </div>
              </div>

              {!uploading && (
                <button
                  type="button"
                  onClick={handleCancelSelection}
                  className="p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg transition-colors"
                  title="Cancel selection"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Upload Progress Bar */}
            {uploading && (
              <div className="space-y-1.5" aria-live="polite">
                <div className="flex items-center justify-between text-xs font-semibold text-blue-700 dark:text-blue-400">
                  <span className="flex items-center gap-1.5">
                    <RefreshCw className="w-3 h-3 animate-spin" />
                    Uploading and validating document...
                  </span>
                  <span>{uploadProgress}%</span>
                </div>
                <div className="w-full bg-blue-200 dark:bg-blue-950 rounded-full h-2 overflow-hidden">
                  <div
                    className="bg-blue-600 h-2 rounded-full transition-all duration-300 ease-out"
                    style={{ width: `${uploadProgress}%` }}
                  />
                </div>
              </div>
            )}

            {/* Action Buttons */}
            <div className="flex items-center justify-end gap-2.5 pt-1">
              <Button
                type="button"
                variant="ghost"
                onClick={handleCancelSelection}
                disabled={uploading}
                className="text-xs px-3 py-1.5"
              >
                Cancel
              </Button>

              <Button
                type="button"
                onClick={handleUploadClick}
                loading={uploading}
                icon={Upload}
                className="text-xs px-4 py-1.5"
              >
                {uploading ? 'Uploading PDF...' : 'Upload & Set as Active CV'}
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* 3. In-Dashboard PDF Preview Modal */}
      {previewOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="cv-preview-modal-title"
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6 animate-in fade-in"
          onClick={(e) => {
            if (e.target === e.currentTarget) handleClosePreview();
          }}
        >
          <div className="bg-white dark:bg-gray-900 rounded-2xl w-full max-w-4xl h-[88vh] flex flex-col shadow-2xl border border-gray-200 dark:border-gray-800 overflow-hidden">
            {/* Modal Header */}
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-gray-200 dark:border-gray-800 bg-gray-50/80 dark:bg-gray-900/80">
              <div className="flex items-center gap-3 truncate">
                <div className="w-9 h-9 rounded-xl bg-blue-100 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400 flex items-center justify-center flex-shrink-0">
                  <FileText className="w-5 h-5" />
                </div>
                <div className="truncate">
                  <h3
                    id="cv-preview-modal-title"
                    className="text-sm font-bold text-gray-900 dark:text-white truncate"
                    title={activeFileName}
                  >
                    Preview: {activeFileName}
                  </h3>
                  <div className="flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                    <span>{activeFileSize}</span>
                    <span>•</span>
                    <span>PDF Document</span>
                    <span>•</span>
                    <span>{isFallback ? 'System Default' : 'Published Document'}</span>
                  </div>
                </div>
              </div>

              {/* Modal Actions */}
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={handleDownload}
                  disabled={downloading}
                  icon={Download}
                  className="text-xs py-1.5 px-3"
                >
                  {downloading ? 'Downloading...' : 'Download'}
                </Button>

                {previewBlobUrl && (
                  <a
                    href={previewBlobUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-gray-700 dark:text-gray-300 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 rounded-xl transition-colors focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:outline-none focus:outline-none"
                    title="Open in external browser tab"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Open in Tab
                  </a>
                )}

                <button
                  type="button"
                  onClick={handleClosePreview}
                  aria-label="Close preview modal"
                  className="p-1.5 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 hover:bg-gray-200 dark:hover:bg-gray-800 rounded-xl transition-colors focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:outline-none focus:outline-none"
                  title="Close preview (Esc)"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Modal Body */}
            <div className="flex-1 bg-gray-100 dark:bg-gray-950 p-2 sm:p-4 relative overflow-hidden flex items-center justify-center">
              {previewLoading && (
                <div className="flex flex-col items-center justify-center gap-3 text-gray-500 dark:text-gray-400" role="status">
                  <RefreshCw className="w-8 h-8 animate-spin text-blue-500" />
                  <p className="text-sm font-medium">Fetching and preparing document preview...</p>
                </div>
              )}

              {!previewLoading && previewError && (
                <div className="max-w-md w-full p-6 rounded-2xl bg-white dark:bg-gray-900 border border-red-200 dark:border-red-900/50 shadow-lg text-center space-y-4">
                  <div className="w-12 h-12 rounded-2xl bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-400 flex items-center justify-center mx-auto">
                    <AlertCircle className="w-6 h-6" />
                  </div>
                  <div>
                    <h4 className="text-base font-bold text-gray-900 dark:text-white">
                      Unable to Load Preview
                    </h4>
                    <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                      {previewError}
                    </p>
                  </div>
                  <div className="flex items-center justify-center gap-3 pt-2">
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={handleOpenPreview}
                      icon={RefreshCw}
                    >
                      Retry
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      onClick={handleDownload}
                      icon={Download}
                    >
                      Direct Download
                    </Button>
                  </div>
                </div>
              )}

              {!previewLoading && !previewError && previewBlobUrl && (
                <iframe
                  src={previewBlobUrl}
                  title={`Preview of ${activeFileName}`}
                  className="w-full h-full rounded-xl border border-gray-200 dark:border-gray-800 bg-white"
                />
              )}
            </div>
          </div>
        </div>
      )}

      {/* 4. Replacement Confirmation Modal */}
      {showConfirmModal && selectedFile && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-modal-title"
          aria-describedby="confirm-modal-desc"
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowConfirmModal(false);
          }}
        >
          <div className="bg-white dark:bg-gray-900 rounded-2xl w-full max-w-md p-6 shadow-2xl border border-gray-200 dark:border-gray-800 space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 flex items-center justify-center">
              <AlertCircle className="w-6 h-6" />
            </div>

            <div>
              <h3 id="confirm-modal-title" className="text-base font-bold text-gray-900 dark:text-white">
                Confirm CV Replacement
              </h3>
              <p id="confirm-modal-desc" className="text-xs text-gray-500 dark:text-gray-400 mt-1 leading-relaxed">
                You are about to replace your currently active CV with a new document. Portfolio visitors will immediately download this updated file.
              </p>
            </div>

            <div className="p-3 rounded-xl bg-gray-50 dark:bg-gray-800/50 border border-gray-200 dark:border-gray-700/60 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-gray-500 dark:text-gray-400">Current Active:</span>
                <span className="font-semibold text-gray-900 dark:text-gray-200 truncate max-w-[200px]" title={activeFileName}>
                  {activeFileName}
                </span>
              </div>
              <div className="flex items-center justify-between border-t border-gray-200 dark:border-gray-700/60 pt-2">
                <span className="text-blue-600 dark:text-blue-400 font-medium">New Document:</span>
                <span className="font-semibold text-blue-600 dark:text-blue-400 truncate max-w-[200px]" title={selectedFile.name}>
                  {selectedFile.name}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setShowConfirmModal(false)}
                className="text-xs px-4"
              >
                Cancel
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={executeUpload}
                icon={Upload}
                className="text-xs px-4 bg-blue-600 hover:bg-blue-700 text-white"
              >
                Confirm & Replace
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default CvManager;
