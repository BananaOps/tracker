import { Monitor, Moon, Sun } from 'lucide-react'
import { useTheme } from '../contexts/theme'
import { Menu, MenuItem } from './ui/menu'

const themes = [
  { value: 'dark', label: 'Cyanotype (dark)', icon: Moon },
  { value: 'light', label: 'Mission paper (light)', icon: Sun },
  { value: 'system', label: 'System', icon: Monitor },
] as const

export default function ThemeToggle() {
  const { theme, effectiveTheme, setTheme } = useTheme()
  const Icon = effectiveTheme === 'dark' ? Moon : Sun
  return (
    <Menu ariaLabel="Change the theme" align="end" chevron={false} className="btn-secondary w-control-md px-0" label={<Icon aria-hidden="true" className="h-4 w-4" />}>
      {(close) => themes.map(({ value, label, icon: ItemIcon }) => (
        <MenuItem key={value} selected={theme === value} onClick={() => { setTheme(value); close() }}>
          <ItemIcon aria-hidden="true" className="h-4 w-4 text-ink-2" />
          {label}
        </MenuItem>
      ))}
    </Menu>
  )
}
