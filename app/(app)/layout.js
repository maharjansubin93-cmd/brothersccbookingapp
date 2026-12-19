import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { config } from '@/lib/config';
import { unreadCount } from '@/lib/messaging';
import Heartbeat from '@/components/Heartbeat';
import NavLink from '@/components/NavLink';
import Logo from '@/components/Logo';
import { rememberAppUrl } from '@/lib/appurl';
import { logout } from './actions';

export const dynamic = 'force-dynamic';

export default async function AppLayout({ children }) {
  // These three don't depend on each other, so run them together.
  const [user, unread] = await Promise.all([requireUser(), unreadCount(), rememberAppUrl()]);
  const name = config.appName.replace(/ System$/, '');
  return (
    <div className="app">
      <Heartbeat />
      <header className="topnav">
        <div className="topstrip">
          <span className="strip-title">{config.appName}</span>
          <div className="strip-user">
            <span className="dot on" /> {user.name}{user.role === 'admin' ? ' · Admin' : ''}
            <form action={logout}><button>Sign out</button></form>
          </div>
        </div>
        <div className="navbar">
          <Link href="/" className="navlogo" aria-label={`${config.appName} home`}>
            <Logo
              src={config.logoUrl}
              alt={config.business.name}
              className="navlogo-img"
              fallback={<span className="navlogo-text">{name}<span>System</span></span>}
            />
          </Link>
          <nav className="navlinks">
            <NavLink href="/">Dashboard</NavLink>
            <NavLink href="/leads">Leads</NavLink>
            <NavLink href="/bookings">Bookings</NavLink>
            <NavLink href="/calendar">Calendar</NavLink>
            <NavLink href="/invoices">Invoices</NavLink>
            <NavLink href="/messages">Messages {unread > 0 && <span className="count">{unread}</span>}</NavLink>
            <NavLink href="/staff">Staff</NavLink>
            {user.role === 'admin' && <NavLink href="/settings">Settings</NavLink>}
          </nav>
          <div className="navactions">
            <Link href="/leads/new" className="btn ghost">+ Lead</Link>
            <Link href="/bookings/new" className="btn">+ Booking</Link>
          </div>
        </div>
      </header>
      <main className="main">{children}</main>
    </div>
  );
}
