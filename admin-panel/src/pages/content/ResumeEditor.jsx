import { Link } from 'react-router-dom';
import { RefreshCw, FileText } from 'lucide-react';
import { useContentSection } from '../../hooks/useContentSection';
import SectionHeader from '../../components/ui/SectionHeader';
import Card from '../../components/ui/Card';
import FormInput from '../../components/ui/FormInput';
import CvManager from '../../components/content/CvManager';

/**
 * Dedicated Resume & CV Management page for Admin Dashboard.
 * Accessible directly from the Content Management index at /dashboard/content/resume.
 */
const ResumeEditor = () => {
  const { data, allContent, loading, saving, error, update, save, refetch } = useContentSection('resume');

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <RefreshCw className="w-8 h-8 text-blue-500 animate-spin" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="text-center py-20 text-gray-400">
        <p className="font-bold text-gray-900 dark:text-white">Failed to load Resume settings.</p>
        <p className="text-sm mt-1">{error}</p>
        <button
          onClick={refetch}
          className="mt-4 px-5 py-2 bg-blue-600 text-white text-sm rounded-xl hover:bg-blue-700 transition-colors"
        >
          Retry
        </button>
      </div>
    );
  }

  const resumeData = data || {
    title: 'Resume',
    url: '/resume.pdf',
    buttonText: 'Download Resume',
    fileName: 'resume.pdf',
    fileSize: 245000,
  };

  const handleFieldChange = (field, value) => {
    update({ ...resumeData, [field]: value });
  };

  const handleUploadSuccess = (uploadedData) => {
    update({
      ...resumeData,
      url: uploadedData.secureUrl,
      publicId: uploadedData.publicId,
      resourceType: uploadedData.resourceType,
      fileName: uploadedData.originalFilename,
      fileSize: uploadedData.fileSize,
      format: uploadedData.format,
      updatedAt: uploadedData.uploadedAt,
      version: uploadedData.version,
    });
    // Trigger background refetch so other sections reflect the new synchronized links
    setTimeout(() => refetch(), 800);
  };

  return (
    <div className="space-y-6 max-w-4xl animate-in fade-in duration-300">
      <div className="flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
        <Link to="/dashboard/content" className="hover:text-blue-600 dark:hover:text-blue-400 transition-colors font-medium">
          Content Management
        </Link>
        <span>/</span>
        <span className="text-gray-900 dark:text-gray-200 font-semibold">Resume & CV Manager</span>
      </div>

      <SectionHeader
        title="Resume & CV Management"
        subtitle="Upload your official PDF CV, view active document metadata, and customize visitor call-to-action buttons."
        onSave={save}
        saving={saving}
      />

      {/* Main CV Manager Card */}
      <CvManager
        resume={resumeData}
        onUploadSuccess={handleUploadSuccess}
      />

      {/* Button & Label Settings Card */}
      <Card className="border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-6 space-y-4 shadow-sm">
        <div className="flex items-center gap-2.5 pb-3 border-b border-gray-100 dark:border-gray-800">
          <FileText className="w-5 h-5 text-blue-600 dark:text-blue-400" />
          <h3 className="text-base font-bold text-gray-900 dark:text-white">
            Call-to-Action & Button Configuration
          </h3>
        </div>

        <p className="text-xs text-gray-500 dark:text-gray-400">
          Customize how the resume button appears to visitors across your portfolio.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <FormInput
            label="Section Heading / Title"
            placeholder="e.g. Resume"
            value={resumeData.title || ''}
            onChange={(e) => handleFieldChange('title', e.target.value)}
          />

          <FormInput
            label="Button Display Text"
            placeholder="e.g. Download Resume"
            value={resumeData.buttonText || ''}
            onChange={(e) => handleFieldChange('buttonText', e.target.value)}
          />
        </div>

        <div className="pt-2">
          <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1.5">
            Active Linked Document
          </label>
          <div className="flex items-center justify-between p-3 rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50/60 dark:bg-gray-800/40 text-xs">
            <div className="flex items-center gap-2 truncate">
              <FileText className="w-4 h-4 text-blue-500 flex-shrink-0" />
              <span className="font-semibold text-gray-900 dark:text-gray-200 truncate">
                {resumeData.fileName || (resumeData.url?.includes('resume.pdf') ? 'resume.pdf (System Default)' : 'Custom PDF Document')}
              </span>
            </div>
            <span className="text-[11px] text-gray-400 dark:text-gray-500 flex-shrink-0 ml-2">
              Managed via Upload interface above
            </span>
          </div>
        </div>
      </Card>
    </div>
  );
};

export default ResumeEditor;
