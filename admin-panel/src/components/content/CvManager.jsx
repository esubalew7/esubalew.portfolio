import { useState, useRef, useCallback } from 'react';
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

  const fileInputRef = useRef(null);

  // Active CV metadata resolution
  const activeUrl = resume?.url || '/resume.pdf';
  const isFallback = isDefaultLocalFallback(activeUrl);
  const activeFileName = resolveCvFilename(resume);
  const activeFileSize = formatCvFileSize(resume?.fileSize);
  const activeUploadDate = formatCvUploadDate(resume?.updatedAt);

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

  // Upload handler
  const handleUpload = async () => {
    if (!selectedFile || uploading) return;

    // Double-check validation before dispatch
    const validation = validateCvFile(selectedFile);
    if (!validation.valid) {
      setValidationError(validation.error);
      return;
    }

    try {
      setUploading(true);
      setUploadProgress(10);
      setValidationError('');

      const res = await api.uploadResumeDocument(selectedFile, (percent) => {
        setUploadProgress(percent);
      });

      if (res && res.success) {
        showToast('CV PDF uploaded and synchronized successfully!', 'success');
        setSelectedFile(null);
        setUploadProgress(100);
        if (fileInputRef.current) fileInputRef.current.value = '';

        if (typeof onUploadSuccess === 'function') {
          onUploadSuccess(res.data);
        }
      } else {
        const errorMsg = res?.message || 'Failed to upload CV';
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

  return (
    <div className="space-y-6">
      {/* 1. Active CV Overview Card */}
      <Card className="border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 overflow-hidden shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-gray-100 dark:border-gray-800">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-blue-50 dark:bg-blue-900/30 flex items-center justify-center text-blue-600 dark:text-blue-400">
              <FileText className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h4 className="text-base font-bold text-gray-900 dark:text-white">Active CV Document</h4>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800">
                  <CheckCircle2 className="w-3 h-3" />
                  Live & Active
                </span>
              </div>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                Served to portfolio visitors across Hero, Experience, and Interactive Terminal.
              </p>
            </div>
          </div>

          {/* Action Links: Preview and Download */}
          <div className="flex items-center gap-2">
            <a
              href={activeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-gray-700 dark:text-gray-300 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 rounded-xl transition-colors focus:ring-2 focus:ring-blue-500 focus:outline-none"
              title="Open current PDF in a new browser tab"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Preview CV
            </a>

            <a
              href={activeUrl}
              download={activeFileName}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 dark:text-blue-400 bg-blue-50 dark:bg-blue-900/30 hover:bg-blue-100 dark:hover:bg-blue-900/50 rounded-xl transition-colors focus:ring-2 focus:ring-blue-500 focus:outline-none"
              title="Download current CV file"
            >
              <Download className="w-3.5 h-3.5" />
              Download
            </a>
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

        {/* Storage Origin Badge */}
        <div className="mt-4 pt-3 border-t border-gray-100 dark:border-gray-800/80 flex items-center justify-between text-xs text-gray-500 dark:text-gray-400">
          <div className="flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-emerald-500" />
            <span>
              {isFallback ? (
                <>Storage: <span className="font-semibold text-gray-700 dark:text-gray-300">Local Static Fallback</span> (Vercel CDN)</>
              ) : (
                <>Storage: <span className="font-semibold text-emerald-600 dark:text-emerald-400">Cloudinary Raw Storage</span> (Global CDN)</>
              )}
            </span>
          </div>
          <span className="text-gray-400 dark:text-gray-500 text-[11px] font-mono truncate max-w-[240px] sm:max-w-xs">
            {activeUrl}
          </span>
        </div>
      </Card>

      {/* 2. Drag & Drop Upload Interface */}
      <div className="space-y-3">
        <label className="block text-sm font-bold text-gray-900 dark:text-white">
          Upload New CV Document
        </label>

        {/* Dropzone Container */}
        <div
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
          className={`relative border-2 border-dashed rounded-2xl p-6 sm:p-8 text-center transition-all cursor-pointer outline-none focus:ring-2 focus:ring-blue-500 ${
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
                onClick={handleUpload}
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
    </div>
  );
};

export default CvManager;
