import React, { Suspense, useEffect, useRef, useState, useCallback, lazy } from 'react';
import { motion, useScroll, useTransform } from 'framer-motion';
import { useContentStore } from '../store/contentStore';
import { useTypewriter } from '../hooks/useTypewriter';
import { useTheme } from '../context/ThemeContext';
import { scrollToSectionById } from '../utils/sectionNavigation';
import { TECH_ICON_PATHS } from '../components/hero/techIconPaths';
import { AvailabilityTicker } from '../components/common/AvailabilityTicker';
import { resolveActiveCvUrl, triggerCvDownload, buildHeroDownloadFeedback } from '../utils/cvResolver.js';

// Lazy-load the WebGL canvas so critical text renders in <100ms
const CircuitCanvas = lazy(() => import('../components/hero/CircuitCanvas'));

// ─── Availability pill ─────────────────────────────────────────────────────
function StatusPill({ available = true, isDarkMode = true, badgeText, bookedBadgeText }) {
  const isAvailable = available !== false;
  const statusLabel = isAvailable
    ? (badgeText || 'Available for freelance')
    : (bookedBadgeText || 'Taking Q4 Inquiries');
  return (
    <motion.div
      initial={{ opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
      className="inline-flex items-center gap-2 px-3 py-1.5"
      style={{
        background: isAvailable
          ? (isDarkMode ? 'rgba(16,185,129,0.06)' : 'rgba(16,185,129,0.12)')
          : (isDarkMode ? 'rgba(245,158,11,0.06)' : 'rgba(245,158,11,0.12)'),
        border: isAvailable
          ? (isDarkMode ? '1px solid rgba(16,185,129,0.25)' : '1px solid rgba(16,185,129,0.35)')
          : (isDarkMode ? '1px solid rgba(245,158,11,0.25)' : '1px solid rgba(245,158,11,0.35)'),
        borderRadius: 100,
        transition: 'background 0.3s ease, border-color 0.3s ease',
      }}
    >
      <span className="relative flex" style={{ width: 6, height: 6, flexShrink: 0 }}>
        <span
          className="animate-ping absolute inline-flex rounded-full opacity-75"
          style={{ width: '100%', height: '100%', background: isAvailable ? '#10b981' : '#f59e0b' }}
        />
        <span
          className="relative inline-flex rounded-full"
          style={{ width: 6, height: 6, background: isAvailable ? '#10b981' : '#f59e0b' }}
        />
      </span>
      <span
        className="font-mono"
        style={{
          fontSize: 11,
          letterSpacing: '0.12em',
          color: isAvailable ? (isDarkMode ? '#10b981' : '#047857') : (isDarkMode ? '#f59e0b' : '#b45309'),
          textTransform: 'uppercase',
          fontWeight: 600,
          transition: 'color 0.3s ease',
        }}
      >
        {statusLabel}
      </span>
    </motion.div>
  );
}

// ─── Metric chip ──────────────────────────────────────────────────────────
function MetricChip({ value, label, delay = 0, isDarkMode = true }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay, duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
      className="flex flex-col gap-0.5"
      style={{
        borderLeft: isDarkMode ? '1px solid var(--border-subtle)' : '1px solid rgba(0,0,0,0.1)',
        paddingLeft: 16,
        transition: 'border-color 0.3s ease',
      }}
    >
      <span
        className="font-display"
        style={{
          fontSize: 'clamp(1.4rem,2.5vw,2rem)',
          fontWeight: 700,
          color: isDarkMode ? 'var(--text-primary)' : '#0D1117',
          lineHeight: 1,
          transition: 'color 0.3s ease',
        }}
      >
        {value}
      </span>
      <span
        className="font-mono"
        style={{
          fontSize: 10,
          letterSpacing: '0.12em',
          textTransform: 'uppercase',
          color: isDarkMode ? 'var(--text-muted)' : '#6B7280',
          fontWeight: 500,
          transition: 'color 0.3s ease',
        }}
      >
        {label}
      </span>
    </motion.div>
  );
}

// ─── Tech stack badge row ──────────────────────────────────────────────────
const TECH_BADGES = [
  { name: 'React', slug: 'react', color: '61DAFB' },
  { name: 'Next.js', slug: 'nextdotjs', colorDark: 'white', colorLight: '000000' },
  { name: 'Node.js', slug: 'nodedotjs', color: '5FA04E' },
  { name: 'MongoDB', slug: 'mongodb', color: '47A248' },
  { name: 'PostgreSQL', slug: 'postgresql', color: '4169E1' },
  { name: 'MySQL', slug: 'mysql', color: '4479A1' },
  { name: 'Flutter', slug: 'flutter', color: '02569B' },
  { name: 'Docker', slug: 'docker', color: '2496ED' },
  { name: 'TypeScript', slug: 'typescript', color: '3178C6' },
  { name: 'Express', slug: 'express', colorDark: 'white', colorLight: '000000' },
  { name: 'NestJS', slug: 'nestjs', color: 'E0234E' },
];

function TechBadgeRow({ badges = TECH_BADGES, isDarkMode = true }) {
  const badgeList = Array.isArray(badges) && badges.length > 0 ? badges : TECH_BADGES;

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 1.6, duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
      style={{
        marginTop: '2.25rem',
        display: 'flex',
        alignItems: 'center',
        gap: 'clamp(1rem, 2.5vw, 1.85rem)',
        flexWrap: 'wrap',
      }}
      aria-label="Core Technology Stack"
    >
      {badgeList.map((badge) => {
        const iconColor = isDarkMode
          ? (badge.colorDark || badge.color)
          : (badge.colorLight || badge.color);

        return (
          <span
            key={badge.slug}
            title={badge.name}
            aria-label={badge.name}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              opacity: isDarkMode ? 0.6 : 0.75,
              transition: 'opacity 0.25s ease, transform 0.25s ease',
              cursor: 'pointer',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.opacity = '1';
              e.currentTarget.style.transform = 'translateY(-2px) scale(1.08)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.opacity = isDarkMode ? '0.6' : '0.75';
              e.currentTarget.style.transform = 'translateY(0) scale(1)';
            }}
          >
            {TECH_ICON_PATHS[badge.slug] ? (
              <svg
                viewBox="0 0 24 24"
                width={24}
                height={24}
                aria-hidden="true"
                style={{
                  width: 24,
                  height: 24,
                  display: 'block',
                  fill: iconColor === 'white'
                    ? (isDarkMode ? '#FFFFFF' : '#111827')
                    : iconColor === '000000'
                      ? (isDarkMode ? '#FFFFFF' : '#000000')
                      : (iconColor.startsWith('#') ? iconColor : `#${iconColor}`),
                }}
              >
                <path d={TECH_ICON_PATHS[badge.slug]} />
              </svg>
            ) : (
              <img
                src={`https://cdn.simpleicons.org/${badge.slug}/${iconColor}`}
                alt={badge.name}
                width={24}
                height={24}
                loading="lazy"
                decoding="async"
                style={{
                  width: 24,
                  height: 24,
                  display: 'block',
                }}
              />
            )}
          </span>
        );
      })}
    </motion.div>
  );
}

// ─── CTA buttons ──────────────────────────────────────────────────────────
function CTARow({
  primaryText = 'Selected Work',
  primaryLink = '#projects',
  secondaryText = 'Download CV',
  resumeUrl = '/resume.pdf',
  isDarkMode = true,
}) {
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadFeedback, setDownloadFeedback] = useState(null);
  const feedbackTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current) {
        clearTimeout(feedbackTimerRef.current);
      }
    };
  }, []);

  const handlePrimaryClick = (e) => {
    if (!primaryLink || primaryLink === '#projects' || primaryLink.startsWith('#')) {
      e.preventDefault();
      const targetId = primaryLink ? primaryLink.replace('#', '') : 'projects';
      scrollToSectionById(targetId);
    }
  };

  const handleResumeClick = async (e) => {
    e.preventDefault();
    if (isDownloading) return;

    if (feedbackTimerRef.current) {
      clearTimeout(feedbackTimerRef.current);
      feedbackTimerRef.current = null;
    }

    setDownloadFeedback(null);
    setIsDownloading(true);

    const result = await triggerCvDownload(resumeUrl, 'Esubalew_Molla_Resume.pdf');
    setIsDownloading(false);

    const feedback = buildHeroDownloadFeedback(result);
    setDownloadFeedback(feedback);
    feedbackTimerRef.current = setTimeout(
      () => setDownloadFeedback(null),
      feedback.type === 'success' ? 4000 : 9000
    );
  };

  const feedbackStyles =
    downloadFeedback?.type === 'success'
      ? {
          bg: isDarkMode ? 'rgba(16,185,129,0.08)' : 'rgba(16,185,129,0.1)',
          border: isDarkMode ? 'rgba(16,185,129,0.3)' : 'rgba(16,185,129,0.35)',
          color: isDarkMode ? '#34d399' : '#047857',
        }
      : downloadFeedback?.type === 'warning'
        ? {
            bg: isDarkMode ? 'rgba(245,158,11,0.08)' : 'rgba(245,158,11,0.1)',
            border: isDarkMode ? 'rgba(245,158,11,0.3)' : 'rgba(245,158,11,0.35)',
            color: isDarkMode ? '#fbbf24' : '#b45309',
          }
        : {
            bg: isDarkMode ? 'rgba(239,68,68,0.08)' : 'rgba(239,68,68,0.1)',
            border: isDarkMode ? 'rgba(239,68,68,0.3)' : 'rgba(239,68,68,0.35)',
            color: isDarkMode ? '#f87171' : '#b91c1c',
          };

  return (
    <div>
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.9, duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
        className="flex flex-wrap items-center gap-4"
      >
        {/* Primary — filled orange */}
        <a
          href={primaryLink || '#projects'}
          onClick={handlePrimaryClick}
          data-cursor="hover"
          className="group relative inline-flex items-center gap-2.5 overflow-hidden font-mono"
          style={{
            padding: '12px 28px',
            background: 'var(--orange)',
            color: '#fff',
            borderRadius: 4,
            fontSize: 13,
            letterSpacing: '0.06em',
            textTransform: 'uppercase',
            fontWeight: 500,
            textDecoration: 'none',
            cursor: 'pointer',
            transition: 'box-shadow 0.3s',
          }}
          onMouseEnter={e => { e.currentTarget.style.boxShadow = '0 0 32px var(--orange-glow)'; }}
          onMouseLeave={e => { e.currentTarget.style.boxShadow = 'none'; }}
        >
          {/* Sheen sweep */}
          <span
            className="absolute inset-0 -translate-x-full group-hover:translate-x-full transition-transform duration-700"
            style={{ background: 'linear-gradient(90deg, transparent, rgba(255,255,255,0.2), transparent)' }}
            aria-hidden="true"
          />
          <span className="relative">{primaryText || 'Selected Work'}</span>
          <svg
            width="16"
            height="16"
            style={{ width: 16, height: 16, flexShrink: 0 }}
            className="relative transition-transform duration-300 group-hover:translate-x-1"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2}
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5L21 12m0 0l-7.5 7.5M21 12H3" />
          </svg>
        </a>

        {/* Secondary — ghost */}
        <a
          href={resumeUrl}
          download="Esubalew_Molla_Resume.pdf"
          target="_blank"
          rel="noopener noreferrer"
          onClick={handleResumeClick}
          aria-busy={isDownloading}
          data-cursor="hover"
          className="inline-flex items-center gap-2 font-mono link-underline"
          style={{
            fontSize: 13,
            letterSpacing: '0.06em',
            textTransform: 'uppercase',
            color: isDarkMode ? 'var(--text-secondary)' : '#374151',
            textDecoration: 'none',
            padding: '12px 4px',
            cursor: isDownloading ? 'wait' : 'pointer',
            opacity: isDownloading ? 0.75 : 1,
            transition: 'color 0.2s, opacity 0.2s',
          }}
          onMouseEnter={e => { e.currentTarget.style.color = isDarkMode ? 'var(--text-primary)' : '#0D1117'; }}
          onMouseLeave={e => { e.currentTarget.style.color = isDarkMode ? 'var(--text-secondary)' : '#374151'; }}
        >
          <svg
            width="16"
            height="16"
            style={{ width: 16, height: 16, flexShrink: 0 }}
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={1.5}
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5M16.5 12L12 16.5m0 0L7.5 12m4.5 4.5V3" />
          </svg>
          {isDownloading ? 'Downloading...' : (secondaryText || 'Download CV')}
        </a>
      </motion.div>

      {downloadFeedback && (
        <div
          role={downloadFeedback.type === 'error' ? 'alert' : 'status'}
          aria-live="polite"
          className="mt-3 inline-flex items-center gap-2.5 px-3 py-2 font-mono text-xs rounded"
          style={{
            background: feedbackStyles.bg,
            border: `1px solid ${feedbackStyles.border}`,
            color: feedbackStyles.color,
            maxWidth: 540,
          }}
        >
          <span className="leading-snug">{downloadFeedback.message}</span>
          <button
            type="button"
            onClick={() => setDownloadFeedback(null)}
            aria-label="Dismiss download message"
            className="ml-1 opacity-75 hover:opacity-100 bg-transparent border-0 cursor-pointer font-mono text-sm leading-none"
            style={{ color: feedbackStyles.color }}
          >
            ×
          </button>
        </div>
      )}
    </div>
  );
}

// ─── Scroll indicator ─────────────────────────────────────────────────────
function ScrollCue({ isDarkMode = true }) {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ delay: 2, duration: 1 }}
      className="absolute bottom-8 left-1/2 -translate-x-1/2 flex flex-col items-center gap-3 select-none pointer-events-none"
    >
      <span
        className="font-mono"
        style={{
          fontSize: 9,
          letterSpacing: '0.2em',
          textTransform: 'uppercase',
          color: isDarkMode ? 'var(--text-muted)' : '#6B7280',
          transition: 'color 0.3s ease',
        }}
      >
        Scroll
      </span>
      {/* Vertical tick */}
      <motion.div
        initial={{ scaleY: 0 }}
        animate={{ scaleY: 1 }}
        transition={{ delay: 2.2, duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
        style={{ width: 1, height: 48, background: 'linear-gradient(to bottom, var(--orange), transparent)', transformOrigin: 'top' }}
      />
    </motion.div>
  );
}

// ─── HERO SECTION ─────────────────────────────────────────────────────────
const TYPEWRITER_ROLES = [
  'Full-Stack Engineer.',
  'Systems Architect.',
  'MERN Stack Specialist.',
  'Distributed Systems Engineer.',
  'Real-Time Web Architect.',
];

export const HeroSection = () => {
  const { content } = useContentStore();
  const { hero, resume } = content || {};
  const themeContext = useTheme();
  const isDarkMode = themeContext?.isDarkMode ?? true;
  const [canvasReady, setCanvasReady] = useState(false);
  const sectionRef = useRef(null);

  const { scrollY } = useScroll();
  // Subtle parallax on the text block only — canvas stays fixed
  const textY = useTransform(scrollY, [0, 600], [0, 80]);

  const name = hero?.name || 'Esubalew Molla';
  const desc = hero?.description ||
    'Building production-grade distributed systems, MERN platforms, and real-time web architecture — from API design to production deployment.';
  const resumeUrl = resolveActiveCvUrl(content);

  const heroTitles = Array.isArray(hero?.titles) && hero.titles.length > 0 ? hero.titles : TYPEWRITER_ROLES;
  const role = useTypewriter(heroTitles, 70, 35, 2400);

  // Mount canvas after first paint
  useEffect(() => {
    const id = requestAnimationFrame(() => setCanvasReady(true));
    return () => cancelAnimationFrame(id);
  }, []);

  return (
    <section
      id="home"
      ref={sectionRef}
      style={{
        position: 'relative',
        minHeight: '100svh',
        overflow: 'hidden',
        background: isDarkMode ? '#080A0E' : '#F5F5F0',
        transition: 'background-color 0.3s ease',
      }}
    >
      {/* ── Availability Ticker mounted at top of Hero ── */}
      <div style={{ position: 'relative', zIndex: 20, paddingTop: '4.5rem' }}>
        <AvailabilityTicker />
      </div>

      {/* ── Full-bleed WebGL circuit canvas ── */}
      <div style={{ position: 'absolute', inset: 0, zIndex: 0 }}>
        {canvasReady && (
          <Suspense fallback={null}>
            <CircuitCanvas isDarkMode={isDarkMode} />
          </Suspense>
        )}
      </div>

      {/* ── Vignette gradient to keep text readable ── */}
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          inset: 0,
          zIndex: 1,
          pointerEvents: 'none',
          background: isDarkMode
            ? 'radial-gradient(ellipse 120% 80% at 30% 50%, transparent 20%, rgba(8,10,14,0.7) 65%, rgba(8,10,14,0.97) 100%)'
            : 'radial-gradient(ellipse 120% 80% at 30% 50%, transparent 25%, rgba(245,245,240,0.65) 65%, rgba(245,245,240,0.97) 100%)',
          transition: 'background 0.3s ease',
        }}
      />

      {/* ── Left edge accent bar ── */}
      <motion.div
        initial={{ scaleY: 0 }}
        animate={{ scaleY: 1 }}
        transition={{ delay: 0.2, duration: 1.2, ease: [0.16, 1, 0.3, 1] }}
        style={{
          position: 'absolute',
          left: 0,
          top: '10%',
          bottom: '10%',
          width: 3,
          background: 'var(--orange)',
          zIndex: 10,
          transformOrigin: 'top',
        }}
        aria-hidden="true"
      />

      {/* ── Editorial content block ── */}
      <motion.div
        style={{ y: textY }}
        className="container-main"
      >
        <div
          style={{
            position: 'relative',
            zIndex: 10,
            minHeight: 'calc(100svh - 4.5rem)',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            paddingTop: '2.5rem',
            paddingBottom: '5rem',
            maxWidth: 780,
          }}
        >
          {/* ── Name — display-scale ── */}
          <motion.h1
            initial={{ opacity: 0, y: 32 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.3, duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
            className="font-display text-display"
            style={{
              color: isDarkMode ? '#F0F2F5' : '#0D1117',
              marginTop: '0.5rem',
              marginBottom: 0,
              transition: 'color 0.3s ease',
            }}
          >
            {name.split(' ')[0]}
            <br />
            <span
              style={{
                color: isDarkMode ? 'var(--text-secondary)' : '#0D1117',
                WebkitTextStroke: isDarkMode
                  ? '1.5px rgba(240,242,245,0.85)'
                  : '1.5px rgba(13,17,23,0.85)',
                WebkitTextFillColor: isDarkMode
                  ? 'rgba(240,242,245,0.12)'
                  : 'rgba(13,17,23,0.08)',
                transition: 'all 0.3s ease',
              }}
            >
              {name.split(' ').slice(1).join(' ')}
            </span>
          </motion.h1>

          {/* ── Typewriter role ── */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.55, duration: 0.6 }}
            style={{ marginTop: '1.5rem', display: 'flex', alignItems: 'center', gap: 12 }}
          >
            <span
              className="font-mono"
              style={{
                fontSize: 'clamp(1rem,1.8vw,1.3rem)',
                color: 'var(--orange)',
                letterSpacing: '-0.01em',
                fontWeight: isDarkMode ? 400 : 500,
              }}
            >
              {role}
              <span
                style={{
                  display: 'inline-block',
                  width: 2,
                  height: '1em',
                  background: 'var(--orange)',
                  marginLeft: 3,
                  verticalAlign: 'middle',
                }}
                className="animate-pulse"
              />
            </span>
          </motion.div>

          {/* ── Description ── */}
          <motion.p
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.65, duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
            className="text-body-lg"
            style={{
              color: isDarkMode ? 'var(--text-secondary)' : '#374151',
              marginTop: '1.75rem',
              maxWidth: 600,
              lineHeight: 1.75,
              transition: 'color 0.3s ease',
            }}
          >
            {desc}
          </motion.p>

          {/* ── CTAs ── */}
          <div style={{ marginTop: '2.5rem' }}>
            <CTARow
              primaryText={hero?.cta?.primary?.text}
              primaryLink={hero?.cta?.primary?.link || '#projects'}
              secondaryText={hero?.cta?.secondary?.text}
              resumeUrl={resumeUrl}
              isDarkMode={isDarkMode}
            />
          </div>

          {/* ── Metrics strip ── */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 1.1, duration: 0.8 }}
            style={{
              marginTop: '4rem',
              display: 'flex',
              gap: 40,
              flexWrap: 'wrap',
              paddingTop: '2rem',
              borderTop: isDarkMode ? '1px solid var(--border-faint)' : '1px solid rgba(0,0,0,0.08)',
              transition: 'border-color 0.3s ease',
            }}
          >
            {(Array.isArray(hero?.metrics) && hero.metrics.length > 0
              ? hero.metrics.filter((m) => m.visible !== false)
              : [
                  { id: 'm-1', value: '15+', label: 'Systems shipped' },
                  { id: 'm-2', value: '3+', label: 'Years building' },
                  { id: 'm-3', value: '<100ms', label: 'API response focus' },
                  { id: 'm-4', value: '2FA', label: 'Zero-trust auth' },
                ]
            ).map((metric, idx) => (
              <MetricChip
                key={metric.id || metric._id || idx}
                value={metric.value}
                label={metric.label}
                delay={1.2 + idx * 0.1}
                isDarkMode={isDarkMode}
              />
            ))}
          </motion.div>

          {/* ── Official Tech Stack Badges ── */}
          <TechBadgeRow badges={hero?.techBadges} isDarkMode={isDarkMode} />
        </div>
      </motion.div>

      <ScrollCue isDarkMode={isDarkMode} />
    </section>
  );
};

export default HeroSection;
