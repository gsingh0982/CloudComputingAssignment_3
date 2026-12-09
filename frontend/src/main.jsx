import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { api } from './api.js';
import './styles.css';

const currency = new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD' });
const price = (amount) => currency.format(amount);
const stockByProduct = (rows) => new Map(rows.map(row => [row.productId, row.available]));

// An order can be cancelled for one minute after checkout (the assignment rule).
const CANCEL_WINDOW_MS = 60 * 1000;
const REFRESH_MS = 3000;
const LOW_STOCK_AT = 10;

// createdAt arrives as UTC ("...Z"), so Date.parse gives the right moment in any timezone.
const msLeftToCancel = (order, now) => Math.max(0, Date.parse(order.createdAt) + CANCEL_WINDOW_MS - now);
const placedAt = (order) => new Date(order.createdAt)
  .toLocaleTimeString('en-CA', { hour: 'numeric', minute: '2-digit' });

function useHash() {
  const [hash, setHash] = useState(window.location.hash);
  useEffect(() => {
    const onChange = () => setHash(window.location.hash);
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return hash;
}

const STATUS_LABELS = {
  CONFIRMED: 'Confirmed',
  CANCELLED: 'Cancelled',
  IN_TRANSIT: 'In transit',
  DELIVERED: 'Delivered',
};
const TRACK_STEPS = ['CONFIRMED', 'IN_TRANSIT', 'DELIVERED'];

function Tracker({ status }) {
  if (status === 'CANCELLED') {
    return <p className="order-note">This order was cancelled and its items went back into stock.</p>;
  }
  const reached = TRACK_STEPS.indexOf(status);
  return (
    <ol className="tracker" aria-label="Order progress">
      {TRACK_STEPS.map((step, index) => (
        <li key={step} className={index < reached ? 'done' : index === reached ? 'current' : ''}
          aria-current={index === reached ? 'step' : undefined}>
          <span className="tracker-dot" aria-hidden="true" />
          <span className="tracker-label">{STATUS_LABELS[step]}</span>
        </li>
      ))}
    </ol>
  );
}

function OrdersPage({ products }) {
  const [orders, setOrders] = useState(null);
  const [stock, setStock] = useState(new Map());
  const [loadFailed, setLoadFailed] = useState(false);
  const [notice, setNotice] = useState('');
  const [cancelling, setCancelling] = useState(null);
  const [now, setNow] = useState(Date.now());
  const catalog = new Map(products.map(product => [product.id, product]));

  async function refresh() {
    try {
      const [orderRows, inventory] = await Promise.all([api.orders(), api.inventory()]);
      setOrders(orderRows.toSorted((first, second) => second.id - first.id));
      setStock(stockByProduct(inventory));
      setLoadFailed(false);
    } catch {
      setLoadFailed(true);
    }
  }

  // Reload the orders and stock every few seconds, so a status change shows up without a page reload.
  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, REFRESH_MS);
    return () => clearInterval(timer);
  }, []);

  // Tick every second so the countdown moves smoothly between refreshes.
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  async function cancel(orderId) {
    setCancelling(orderId);
    setNotice('');
    try {
      await api.cancelOrder(orderId);
    } catch (error) {
      setNotice(`Order #${orderId} could not be cancelled: ${error.message}`);
    } finally {
      setCancelling(null);
      refresh();
    }
  }

  return (
    <section className="orders" aria-labelledby="orders-title">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Account</p>
          <h1 id="orders-title">My orders</h1>
        </div>
        {orders && <span className="count-pill">{orders.length} {orders.length === 1 ? 'order' : 'orders'}</span>}
      </div>
      {notice && <p className="error" role="alert">{notice}</p>}
      {loadFailed && <p className="error" role="alert">Could not load your orders. Retrying…</p>}
      {orders === null && !loadFailed && <p className="muted" role="status">Loading orders…</p>}
      {orders?.length === 0 && (
        <div className="empty-state">
          <strong>No orders yet</strong>
          <p>Place an order from the shop and it will appear here.</p>
          <a className="button-link" href="#catalog">Browse products</a>
        </div>
      )}
      {orders?.length > 0 && (
        <ul className="order-list">
          {orders.map(order => {
            const product = catalog.get(order.productId);
            const msLeft = msLeftToCancel(order, now);
            // Hide Cancel when the countdown ends, even if the status is still CONFIRMED:
            // the server only moves the order along every few seconds.
            const canCancel = order.status === 'CONFIRMED' && msLeft > 0;
            return (
              <li key={order.id} className="order-card">
                <div className="order-top">
                  {product && <img className="order-thumb" src={product.imageUrl} alt="" width="64" height="64" />}
                  <div className="order-info">
                    <strong>{product ? product.name : `Product ${order.productId}`}</strong>
                    <span className="order-meta">
                      Order #{order.id} · placed {placedAt(order)} · {order.quantity} × {product ? price(product.price) : '—'}
                    </span>
                  </div>
                  <div className="order-amount">
                    <strong>{price(order.totalPrice)}</strong>
                    <span className={`status status-${order.status.toLowerCase()}`}>
                      {STATUS_LABELS[order.status] ?? order.status}
                    </span>
                  </div>
                </div>
                <Tracker status={order.status} />
                {canCancel && (
                  <div className="cancel-panel">
                    <div className="cancel-text">
                      <span className="countdown">{Math.ceil(msLeft / 1000)}s left to cancel</span>
                      <div className="countdown-bar" aria-hidden="true">
                        <span style={{ width: `${(msLeft / CANCEL_WINDOW_MS) * 100}%` }} />
                      </div>
                    </div>
                    <button type="button" className="cancel" disabled={cancelling === order.id}
                      onClick={() => cancel(order.id)}>Cancel order</button>
                  </div>
                )}
                <p className="order-foot">
                  {stock.has(order.productId) ? `${stock.get(order.productId)} in stock now` : 'Stock unavailable'}
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function StockBadge({ available }) {
  if (available === undefined) return <span className="badge badge-muted">Stock unavailable</span>;
  if (available <= 0) return <span className="badge badge-out">Out of stock</span>;
  if (available <= LOW_STOCK_AT) return <span className="badge badge-low">Low stock · {available}</span>;
  return <span className="badge badge-in">In stock · {available}</span>;
}

function ProductCard({ product, available, busy, onAdd }) {
  const [quantity, setQuantity] = useState('1');
  const inStock = available > 0;
  const inputId = `quantity-${product.id}`;
  const parsed = Number(quantity);
  const valid = Number.isInteger(parsed) && parsed >= 1 && parsed <= 2147483647;
  const step = (delta) => {
    const next = (valid ? parsed : 1) + delta;
    setQuantity(String(Math.min(Math.max(1, next), Math.max(1, available ?? 1))));
  };

  return (
    <article className={inStock ? 'product-card' : 'product-card sold-out'}>
      <div className="product-photo">
        <img src={product.imageUrl} alt={product.name} width="360" height="360" loading="lazy" />
        <StockBadge available={available} />
      </div>
      <div className="product-details">
        <h2>{product.name}</h2>
        <p className="product-price">{price(product.price)}</p>
        <form className="add-row" onSubmit={event => {
          event.preventDefault();
          if (valid && inStock && !busy) onAdd(product.id, parsed);
        }}>
          <div className="stepper">
            <button type="button" className="step" aria-label={`Decrease quantity for ${product.name}`}
              disabled={!inStock || busy || !valid || parsed <= 1} onClick={() => step(-1)}>−</button>
            <input id={inputId} aria-label={`Quantity for ${product.name}`} type="number"
              min="1" max="2147483647" value={quantity}
              onChange={event => setQuantity(event.target.value)} disabled={!inStock || busy} required />
            <button type="button" className="step" aria-label={`Increase quantity for ${product.name}`}
              disabled={!inStock || busy || (available !== undefined && parsed >= available)} onClick={() => step(1)}>+</button>
          </div>
          <button type="submit" className="add" disabled={!inStock || !valid || busy}
            aria-label={`Add ${product.name} to cart`}>{inStock ? 'Add to cart' : 'Unavailable'}</button>
        </form>
      </div>
    </article>
  );
}

function Cart({ cart, products, busy, notice, orders, onRemove, onCheckout }) {
  const items = cart?.items ?? [];
  const catalog = new Map(products.map(product => [product.id, product]));
  const total = items.reduce((sum, item) => sum + Math.round(catalog.get(item.productId).price * 100) * item.quantity, 0);
  return (
    <aside className="cart" id="cart" aria-labelledby="cart-title">
      <div className="cart-heading">
        <h2 id="cart-title">Your cart</h2>
        <span className="count-pill">{items.reduce((sum, item) => sum + item.quantity, 0)} items</span>
      </div>
      {notice && <p className="error" role="alert">{notice}</p>}
      {orders.length > 0 && (
        <div className="confirmation" role="status">
          <strong>Order confirmed</strong>
          <ul>{orders.map(order => (
            <li key={order.id}>Order #{order.id} · {price(order.totalPrice)}</li>
          ))}</ul>
          <a href="#orders">Track in My Orders →</a>
        </div>
      )}
      {items.length === 0 ? <p className="empty-cart">Your cart is empty. Add a product to get started.</p> : (
        <ul className="cart-items">
          {items.map(item => {
            const product = catalog.get(item.productId);
            return (
              <li key={item.id}>
                <img src={product.imageUrl} alt="" width="52" height="52" />
                <div className="cart-line">
                  <strong>{product.name}</strong>
                  <div className="line-quantity">{item.quantity} × {price(product.price)}</div>
                  <button className="remove" type="button" disabled={busy} onClick={() => onRemove(item.id)}
                    aria-label={`Remove ${product.name} from cart`}>Remove</button>
                </div>
                <span className="line-total">{price(product.price * item.quantity)}</span>
              </li>
            );
          })}
        </ul>
      )}
      <div className="cart-total"><span>Subtotal</span><strong>{price(total / 100)}</strong></div>
      <button className="checkout" type="button" disabled={busy || items.length === 0} onClick={onCheckout}>
        Checkout
      </button>
    </aside>
  );
}

function App() {
  const [products, setProducts] = useState([]);
  const [stock, setStock] = useState(new Map());
  const [catalogStatus, setCatalogStatus] = useState('loading');
  const [cart, setCart] = useState(null);
  const [orders, setOrders] = useState([]);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  async function loadCatalog() {
    setCatalogStatus('loading');
    try {
      const [catalog, inventory] = await Promise.all([api.products(), api.inventory()]);
      setProducts(catalog.toSorted((first, second) => first.id - second.id));
      setStock(stockByProduct(inventory));
      setCatalogStatus('ready');
    } catch {
      setCatalogStatus('error');
    }
  }

  useEffect(() => { loadCatalog(); }, []);

  const view = useHash() === '#orders' ? 'orders' : 'shop';

  // On the shop page, refresh the stock counts every few seconds (for example after a cancel).
  useEffect(() => {
    if (view !== 'shop') return undefined;
    const timer = setInterval(async () => {
      try {
        setStock(stockByProduct(await api.inventory()));
      } catch {
        // keep showing the last known stock; the next tick tries again
      }
    }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [view]);

  async function runCartAction(action, fallback) {
    setBusy(true);
    setNotice('');
    try {
      await action();
    } catch (error) {
      setNotice(error.status === 409
        ? 'There is not enough stock to complete checkout. Remove the affected item or add it again with a smaller quantity.'
        : fallback);
    } finally {
      setBusy(false);
    }
  }

  function addItem(productId, quantity) {
    runCartAction(async () => {
      const currentCart = cart ?? await api.createCart();
      setCart(currentCart);
      setCart(await api.addItem(currentCart.id, productId, quantity));
      setOrders([]);
    }, 'Could not add this item. Check that cart-service is running and try again.');
  }

  function removeItem(itemId) {
    runCartAction(async () => {
      await api.removeItem(cart.id, itemId);
      setCart({ ...cart, items: cart.items.filter(item => item.id !== itemId) });
    }, 'Could not remove this item. Try again.');
  }

  function checkout() {
    runCartAction(async () => {
      setOrders(await api.checkout(cart.id));
      setCart(null);
      try {
        setStock(stockByProduct(await api.inventory()));
      } catch {
        setNotice('The order is confirmed. Reload the page to see updated stock.');
      }
    }, 'Could not confirm checkout. Check the order history before trying again.');
  }

  const cartCount = cart?.items.reduce((sum, item) => sum + item.quantity, 0) ?? 0;

  return (
    <>
      <header className="topbar">
        <div className="topbar-inner">
          <a className="brand" href="#catalog">
            <span className="brand-mark" aria-hidden="true">T</span>
            Tech Supply
          </a>
          <nav className="nav" aria-label="Main">
            <a className="nav-link" href="#catalog" aria-current={view === 'shop' ? 'page' : undefined}>Shop</a>
            <a className="nav-link" href="#orders" aria-current={view === 'orders' ? 'page' : undefined}>My Orders</a>
            <a className="cart-link" href={view === 'shop' ? '#cart' : '#catalog'}>
              Cart <span className="cart-count">{cartCount}</span>
            </a>
          </nav>
        </div>
      </header>
      {view === 'orders' ? (
        <main className="orders-page">
          <OrdersPage products={products} />
        </main>
      ) : (
        <>
          <section className="hero">
            <div className="hero-inner">
              <p className="eyebrow">Tech Supply</p>
              <h1 id="catalog-title">Shop products</h1>
              <p className="hero-sub">Keyboards, monitors, audio and storage for your desk.</p>
            </div>
          </section>
          <main className="store" id="catalog">
            <section className="catalog" aria-labelledby="catalog-title">
              <div className="catalog-heading">
                <h2>All products</h2>
                {catalogStatus === 'ready' && <span className="count-pill">{products.length} products</span>}
              </div>
              {catalogStatus === 'loading' && (
                <div className="product-grid" role="status" aria-label="Loading products">
                  {Array.from({ length: 6 }, (_, index) => <div key={index} className="skeleton-card" />)}
                </div>
              )}
              {catalogStatus === 'error' && <div className="load-error" role="alert">
                <p>Could not load the catalog. Check that product-service and inventory-service are running.</p>
                <button type="button" onClick={loadCatalog}>Try again</button>
              </div>}
              {catalogStatus === 'ready' && (
                <div className="product-grid">
                  {products.map(product => <ProductCard key={product.id} product={product}
                    available={stock.get(product.id)} busy={busy} onAdd={addItem} />)}
                </div>
              )}
            </section>
            <Cart cart={cart} products={products} busy={busy} notice={notice} orders={orders}
              onRemove={removeItem} onCheckout={checkout} />
          </main>
        </>
      )}
    </>
  );
}

createRoot(document.getElementById('root')).render(<App />);
