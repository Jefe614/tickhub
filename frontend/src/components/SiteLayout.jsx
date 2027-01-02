import { CheckCircle2, CircleUserRound, Menu, ShoppingCart, Ticket, X } from 'lucide-react'
import { useState } from 'react'
import { Link, NavLink, Outlet } from 'react-router-dom'
import { useAuth } from '../context/AuthContext.jsx'
import { useCart } from '../context/CartContext.jsx'

export default function SiteLayout() {
  const { isAuthenticated, isStaff, signOut } = useAuth()
  const { cartCount, countError, notification } = useCart()
  const [menuOpen, setMenuOpen] = useState(false)

  function closeMenu() {
    setMenuOpen(false)
  }

  return (
    <>
      <div className="announcement">
        <span className="live-dot" />
        <span className="announcement-highlight">MAKE THE MOMENT</span>
        <span className="announcement-divider">/</span>
        <span>Find your next live experience</span>
      </div>
      <header className="site-header">
        <Link className="brand" to="/" aria-label="TickHub home" onClick={closeMenu}>
          <span className="brand-mark">T<span>H</span></span>
          <span className="brand-copy"><strong>tickhub</strong><small>LIVE IS BETTER</small></span>
        </Link>
        <button
          className="mobile-menu-toggle"
          type="button"
          aria-label={menuOpen ? 'Close menu' : 'Open menu'}
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((open) => !open)}
        >
          {menuOpen ? <X size={21} /> : <Menu size={21} />}
        </button>
        <nav className={`main-nav${menuOpen ? ' is-open' : ''}`} aria-label="Main navigation">
          <NavLink end to="/" onClick={closeMenu}>Discover</NavLink>
          {isAuthenticated ? (
            <>
              <NavLink
                className="nav-cart"
                to="/cart"
                onClick={closeMenu}
                aria-label={countError ? 'Cart count unavailable' : `Cart, ${cartCount} ${cartCount === 1 ? 'ticket' : 'tickets'}`}
                title={countError || `Cart, ${cartCount} ${cartCount === 1 ? 'ticket' : 'tickets'}`}
              >
                <ShoppingCart size={20} aria-hidden="true" />
                {cartCount > 0 && (
                  <span className="cart-count-badge" aria-hidden="true">
                    {cartCount > 99 ? '99+' : cartCount}
                  </span>
                )}
              </NavLink>
              <NavLink to="/tickets" onClick={closeMenu}>My tickets</NavLink>
            </>
          ) : (
            <NavLink to="/login" onClick={closeMenu}>Sign in</NavLink>
          )}
          <Link className="nav-account" to={isStaff ? '/admin' : isAuthenticated ? '/tickets' : '/login'} onClick={closeMenu}>
            <CircleUserRound size={18} />
            <span>{isAuthenticated ? 'Your account' : 'Join / Sign in'}</span>
          </Link>
          {isAuthenticated && (
            <button
              className="nav-account cursor-pointer bg-transparent text-ink"
              type="button"
              onClick={() => {
                signOut()
                closeMenu()
              }}
            >
              Sign out
            </button>
          )}
        </nav>
      </header>
      {notification && (
        <div className="cart-toast" role="status" aria-live="polite">
          <CheckCircle2 size={18} />
          <span>{notification}</span>
          <Link to="/cart" onClick={closeMenu}>View cart</Link>
        </div>
      )}
      <main><Outlet /></main>
      <footer className="site-footer">
        <Link className="footer-brand" to="/"><Ticket size={17} /> tickhub</Link>
        <span>Find it. Feel it. Be there.</span>
        <span className="footer-copy">© {new Date().getFullYear()} TickHub</span>
      </footer>
    </>
  )
}
