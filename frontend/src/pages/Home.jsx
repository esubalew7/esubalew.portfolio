import React, { Suspense } from 'react';
import { useContentStore } from '../store/contentStore';
import { HeroSection } from '../sections/HeroSection';

// All non-hero sections are lazy-loaded for optimal bundle splitting
const AboutSection = React.lazy(() =>
  import('../sections/AboutSection').then(m => ({ default: m.AboutSection || m.default }))
);
const SkillsSection = React.lazy(() =>
  import('../sections/SkillsSection').then(m => ({ default: m.SkillsSection || m.default }))
);
const ProjectsSection = React.lazy(() =>
  import('../sections/ProjectsSection').then(m => ({ default: m.ProjectsSection || m.default }))
);
const TestimonialsSection = React.lazy(() =>
  import('../sections/TestimonialsSection').then(m => ({ default: m.TestimonialsSection || m.default }))
);
const ExperienceSection = React.lazy(() =>
  import('../sections/ExperienceSection').then(m => ({ default: m.default || m.ExperienceSection }))
);
const ContactSection = React.lazy(() =>
  import('../sections/ContactSection').then(m => ({ default: m.ContactSection || m.default }))
);
const TerminalSection = React.lazy(() =>
  import('../sections/TerminalSection').then(m => ({ default: m.TerminalSection || m.default }))
);

// Minimal inline fallback — matches void background, no CLS
const SectionFallback = () => (
  <div
    style={{
      minHeight: '40vh',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      background: 'var(--void)',
    }}
    aria-hidden="true"
  >
    <div
      style={{
        width: 24, height: 24, borderRadius: '50%',
        border: '2px solid var(--border-subtle)',
        borderTopColor: 'var(--orange)',
        animation: 'spin 0.8s linear infinite',
      }}
    />
    <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
  </div>
);

/**
 * Resilient Section Error Boundary
 * Prevents a runtime error in any individual section from crashing the entire page.
 */
class SectionErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, errorInfo) {
    console.error('[Home:SectionErrorBoundary] Uncaught section error:', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return null;
    }
    return this.props.children;
  }
}

const lazy = (Component) => (
  <SectionErrorBoundary>
    <Suspense fallback={<SectionFallback />}>
      <Component />
    </Suspense>
  </SectionErrorBoundary>
);

export const Home = () => {
  const content = useContentStore((s) => s.content) || {};
  const sections = content.sections || {};
  const terminal = content.terminal || {};

  const showTerminalSection = sections.terminal !== false && terminal.enabled !== false;

  return (
    <div style={{ position: 'relative' }}>
      {/* Hero — always present, full-bleed behind navbar */}
      {sections.hero !== false && (
        <SectionErrorBoundary>
          <HeroSection />
        </SectionErrorBoundary>
      )}

      {/* Content sections — conditional via CMS toggles */}
      {sections.about        !== false && lazy(AboutSection)}
      {showTerminalSection             && lazy(TerminalSection)}
      {sections.skills       !== false && lazy(SkillsSection)}
      {sections.projects     !== false && lazy(ProjectsSection)}
      {sections.testimonials !== false && lazy(TestimonialsSection)}
      {sections.experience   !== false && lazy(ExperienceSection)}
      {sections.contact      !== false && lazy(ContactSection)}
    </div>
  );
};

export default Home;
