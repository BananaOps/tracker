const links = [
  ['Star', 'https://github.com/BananaOps/tracker/stargazers'],
  ['Issues', 'https://github.com/BananaOps/tracker/issues'],
  ['Discuss', 'https://github.com/BananaOps/tracker/discussions'],
]

export default function Footer() {
  return (
    <footer className="flex h-7 shrink-0 items-center justify-between gap-4 border-t border-rule bg-sidebar px-4 text-data-sm text-muted lg:px-space-7">
      <span className="truncate">
        <a href="https://github.com/BananaOps" target="_blank" rel="noopener noreferrer" className="hover:text-ink hover:underline">BananaOps</a>
        {' · '}
        <a href="https://github.com/BananaOps/tracker/blob/main/LICENSE" target="_blank" rel="noopener noreferrer" className="hover:text-ink hover:underline">Apache 2.0</a>
      </span>
      <span className="flex gap-3.5">
        {links.map(([label, href]) => <a key={label} href={href} target="_blank" rel="noopener noreferrer" className="hover:text-ink hover:underline">{label}</a>)}
      </span>
    </footer>
  )
}
