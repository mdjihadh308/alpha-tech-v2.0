import React, { useState, useEffect } from 'react';

interface TypingTextProps {
  texts: string[];
  typingSpeed?: number;
  deletingSpeed?: number;
  pauseTime?: number;
  startDelay?: number;
  loop?: boolean;
  className?: string;
  cursorClassName?: string;
  reserveSpace?: boolean;
  showCursor?: boolean;
}

export default function TypingText({
  texts,
  typingSpeed = 75,
  deletingSpeed = 40,
  pauseTime = 3000,
  startDelay = 0,
  loop = true,
  className = '',
  cursorClassName = 'bg-[#2563EB]',
  reserveSpace = false,
  showCursor = true,
}: TypingTextProps) {
  const [textIndex, setTextIndex] = useState(0);
  const [displayedText, setDisplayedText] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);
  const [hasStarted, setHasStarted] = useState(startDelay === 0);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.matchMedia) {
      const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
      setPrefersReducedMotion(mediaQuery.matches);
      const handler = (e: MediaQueryListEvent) => setPrefersReducedMotion(e.matches);
      mediaQuery.addEventListener('change', handler);
      return () => mediaQuery.removeEventListener('change', handler);
    }
  }, []);

  useEffect(() => {
    if (startDelay > 0) {
      const timer = setTimeout(() => setHasStarted(true), startDelay);
      return () => clearTimeout(timer);
    }
  }, [startDelay]);

  useEffect(() => {
    setTextIndex(0);
    setDisplayedText('');
    setIsDeleting(false);
  }, [texts.join('|')]);

  useEffect(() => {
    if (prefersReducedMotion) {
      setDisplayedText(texts[0] || '');
      return;
    }

    if (!hasStarted || texts.length === 0) return;

    const currentFullText = texts[textIndex % texts.length];

    if (!isDeleting) {
      if (displayedText.length < currentFullText.length) {
        const timeout = setTimeout(() => {
          setDisplayedText(currentFullText.slice(0, displayedText.length + 1));
        }, typingSpeed);
        return () => clearTimeout(timeout);
      } else {
        if (!loop && textIndex === texts.length - 1) {
          return;
        }
        const timeout = setTimeout(() => {
          setIsDeleting(true);
        }, pauseTime);
        return () => clearTimeout(timeout);
      }
    } else {
      if (displayedText.length > 0) {
        const timeout = setTimeout(() => {
          setDisplayedText(currentFullText.slice(0, displayedText.length - 1));
        }, deletingSpeed);
        return () => clearTimeout(timeout);
      } else {
        setIsDeleting(false);
        setTextIndex((prev) => (prev + 1) % texts.length);
      }
    }
  }, [
    displayedText,
    isDeleting,
    textIndex,
    texts,
    typingSpeed,
    deletingSpeed,
    pauseTime,
    loop,
    hasStarted,
    prefersReducedMotion,
  ]);

  const longestText = texts.reduce((a, b) => (a.length >= b.length ? a : b), '');

  const content = (
    <span className="inline-flex items-center whitespace-normal sm:whitespace-nowrap">
      <span>{displayedText}</span>
      {showCursor && !prefersReducedMotion && (
        <span
          aria-hidden="true"
          className={`inline-block w-[2px] h-[1em] ml-0.5 align-middle animate-pulse shrink-0 ${cursorClassName}`}
        />
      )}
    </span>
  );

  if (reserveSpace) {
    return (
      <span className={`inline-grid align-middle ${className}`}>
        <span
          aria-hidden="true"
          className="col-start-1 row-start-1 invisible select-none pointer-events-none whitespace-normal sm:whitespace-nowrap pr-1"
        >
          {longestText}
        </span>
        <span className="col-start-1 row-start-1">{content}</span>
      </span>
    );
  }

  return <span className={`inline-flex items-center ${className}`}>{content}</span>;
}
