import { useRef } from 'react';

const CATEGORY_TINTS = {
  Electronics: '#5b8cff',
  Clothing: '#ff6b9d',
  'Home & Kitchen': '#ffb86b',
  Books: '#9d7bff',
  'Sports & Outdoors': '#2dd4bf',
  'Toys & Games': '#ff8a5b',
  Beauty: '#ff6bd6',
  Automotive: '#6bd6ff',
};

function formatPrice(price) {
  return `$${Number(price).toFixed(2)}`;
}

function formatDate(isoString) {
  return new Date(isoString).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export default function ProductCard({ product }) {
  const cardRef = useRef(null);

  function handleMouseMove(event) {
    const card = cardRef.current;
    if (!card) return;
    const rect = card.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * 100;
    const y = ((event.clientY - rect.top) / rect.height) * 100;
    card.style.setProperty('--mx', `${x}%`);
    card.style.setProperty('--my', `${y}%`);
  }

  const tint = CATEGORY_TINTS[product.category] || '#9d7bff';

  return (
    <div
      ref={cardRef}
      className="product-card glass"
      onMouseMove={handleMouseMove}
      style={{ '--tint': tint }}
    >
      <div className="product-card-sheen" />
      <div className="product-card-body">
        <span className="product-card-category" style={{ color: tint }}>
          {product.category}
        </span>
        <h3 className="product-card-name">{product.name}</h3>
        <div className="product-card-footer">
          <span className="product-card-price">{formatPrice(product.price)}</span>
          <span className="product-card-date">{formatDate(product.updated_at)}</span>
        </div>
      </div>
    </div>
  );
}
