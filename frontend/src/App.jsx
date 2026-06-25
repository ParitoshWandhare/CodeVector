import { useState } from 'react';
import { useProducts } from './useProducts.js';
import { useInfiniteScrollSentinel } from './useInfiniteScrollSentinel.js';
import ProductCard from './ProductCard.jsx';
import Spinner from './Spinner.jsx';
import './App.css';

const CATEGORIES = [
  'Electronics',
  'Clothing',
  'Home & Kitchen',
  'Books',
  'Sports & Outdoors',
  'Toys & Games',
  'Beauty',
  'Automotive',
];

export default function App() {
  const [category, setCategory] = useState('');
  const { products, isLoading, error, hasMore, loadMore } = useProducts(category || undefined);

  const sentinelRef = useInfiniteScrollSentinel(loadMore, hasMore && !isLoading);

  return (
    <div className="page">
      <header className="header">
        <div className="header-inner">
          <div className="header-title-group">
            <span className="header-eyebrow">Catalog</span>
            <h1 className="header-title">Browse products</h1>
          </div>

          <div className="category-select-wrap glass">
            <select
              className="category-select"
              value={category}
              onChange={(event) => setCategory(event.target.value)}
              aria-label="Filter by category"
            >
              <option value="">All categories</option>
              {CATEGORIES.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </header>

      <main className="main">
        {error && (
          <div className="state-banner glass state-banner-error">
            Couldn't load products. {error}
          </div>
        )}

        {!error && products.length === 0 && !isLoading && (
          <div className="state-banner glass">No products found in this category.</div>
        )}

        <div className="product-grid">
          {products.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>

        {hasMore && <div ref={sentinelRef} className="sentinel" aria-hidden="true" />}

        {isLoading && <Spinner />}

        {!hasMore && products.length > 0 && (
          <p className="end-message">You've reached the end — {products.length} products.</p>
        )}
      </main>
    </div>
  );
}
