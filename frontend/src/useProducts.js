import { useState, useEffect, useCallback, useRef } from 'react';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000';

export function useProducts(category) {
  const [products, setProducts] = useState([]);
  const [cursor, setCursor] = useState(null);
  const [hasMore, setHasMore] = useState(true);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);

  // Tracks the category a request was made for, so a slow response from
  // a stale category (the user switched dropdowns mid-request) doesn't
  // get applied to the now-current view.
  const requestCategoryRef = useRef(category);

  const fetchPage = useCallback(
    async (cursorToUse, isNewCategory) => {
      setIsLoading(true);
      setError(null);
      requestCategoryRef.current = category;

      try {
        const params = new URLSearchParams({ limit: '24' });
        if (category) params.set('category', category);
        if (cursorToUse) params.set('cursor', cursorToUse);

        const response = await fetch(`${API_BASE_URL}/products?${params.toString()}`);
        const body = await response.json();

        if (!response.ok || !body.success) {
          throw new Error(body.error || 'Failed to load products');
        }

        // Ignore this response if the category changed while it was in flight.
        if (requestCategoryRef.current !== category) return;

        setProducts((prev) => (isNewCategory ? body.data : [...prev, ...body.data]));
        setCursor(body.nextCursor);
        setHasMore(body.hasMore);
      } catch (err) {
        setError(err.message);
      } finally {
        setIsLoading(false);
      }
    },
    [category],
  );

  // Refetch from scratch whenever the category filter changes.
  useEffect(() => {
    setProducts([]);
    setCursor(null);
    setHasMore(true);
    fetchPage(null, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [category]);

  const loadMore = useCallback(() => {
    if (isLoading || !hasMore) return;
    fetchPage(cursor, false);
  }, [cursor, hasMore, isLoading, fetchPage]);

  return { products, isLoading, error, hasMore, loadMore };
}
