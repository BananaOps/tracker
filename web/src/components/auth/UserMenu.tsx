import { Link, useLocation, useNavigate } from 'react-router-dom'
import { KeyRound, LogIn, LogOut } from 'lucide-react'
import { Stamp } from '../event/Stamps'
import { Menu, MenuItem } from '../ui/menu'
import { Avatar } from '../ui/panel'
import { useAuth } from '../../contexts/auth'
import { loginPathFor } from '../../lib/authEvents'

/** The account in the header, or the way to sign in. */
export function UserMenu() {
  const { principal, config, logout, showToast } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()

  if (principal.kind !== 'user') {
    // Nothing to sign in with: static demo, or both methods turned off.
    if (!config.localLoginEnabled && !config.oidcEnabled) return null
    return <Link to={loginPathFor(location)} className="btn-secondary"><LogIn aria-hidden="true" className="h-4 w-4" />Sign in</Link>
  }

  const name = principal.displayName || principal.username
  return (
    <Menu align="end" ariaLabel={`Account: ${name}`} className="btn-ghost gap-1.5 px-1.5" label={<Avatar name={name} />}>
      {(close) => (
        <>
          <div className="flex flex-col gap-1.5 border-b border-rule px-2 pb-2.5 pt-1.5">
            <span className="text-body-strong">{name}</span>
            {name !== principal.username && <span className="text-data-sm text-muted">{principal.username}</span>}
            <span className="flex max-w-[260px] flex-wrap gap-1">
              {principal.isAdmin && <Stamp>Admin</Stamp>}
              {principal.teams.map((team) => <Stamp key={team.id} className="border-rule-strong text-ink-2">{team.name}</Stamp>)}
            </span>
          </div>
          {principal.source === 'local' && (
            <MenuItem onClick={() => { close(); navigate(`/account/password?redirect=${encodeURIComponent(location.pathname + location.search)}`) }}><KeyRound aria-hidden="true" className="h-4 w-4 text-ink-2" />Change password</MenuItem>
          )}
          <MenuItem onClick={() => { close(); logout().catch(() => showToast('Sign out failed')) }}><LogOut aria-hidden="true" className="h-4 w-4 text-ink-2" />Sign out</MenuItem>
        </>
      )}
    </Menu>
  )
}
