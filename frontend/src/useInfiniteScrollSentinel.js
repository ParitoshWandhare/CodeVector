import { useEffect, useRef } from 'react';

export function useInfiniteScrollSentinel(onIntersect, enabled) {
  const sentinelRef = useRef(null);

  useEffect(() => {
    if (!enabled) return;
    const target = sentinelRef.current;
    if (!target) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) onIntersect();
      },
      { rootMargin: '400px' },
    );

    observer.observe(target);
    return () => observer.disconnect();
  }, [onIntersect, enabled]);

  return sentinelRef;
}
