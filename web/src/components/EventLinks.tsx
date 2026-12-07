import type { ReactNode } from 'react'
import { ExternalLink } from 'lucide-react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faGithub, faJira } from '@fortawesome/free-brands-svg-icons'
import type { Event } from '../types/api'
import { SlackIcon } from './icons/SlackIcon'
import { getJiraTicketUrl, getSlackMessageUrl, parseSlackId } from '../config'

function LinkCard({ href, icon, label, detail }: { href: string; icon: ReactNode; label: string; detail: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="flex min-w-0 items-center gap-2.5 border border-rule px-2.5 py-2 hover:bg-raised">
      <span aria-hidden="true" className="flex w-4 shrink-0 justify-center text-ink-2">{icon}</span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-[13px] font-medium">{label}</span>
        <span className="truncate text-data-sm text-muted">{detail}</span>
      </span>
      <ExternalLink aria-hidden="true" className="h-3 w-3 shrink-0 text-muted" />
    </a>
  )
}

/** Pull request, ticket and Slack thread of an event. */
export function EventLinkCards({ event }: { event: Event }) {
  const { links, metadata } = event
  const slack = metadata?.slackId ? parseSlackId(metadata.slackId) : null
  if (!links?.pullRequestLink && !links?.ticket && !slack) {
    return <p className="border border-dashed border-rule-strong px-2.5 py-2 text-small text-muted">No link attached.</p>
  }
  return (
    <div className="grid grid-cols-2 gap-2">
      {links?.pullRequestLink && (
        <LinkCard href={links.pullRequestLink} icon={<FontAwesomeIcon icon={faGithub} />} label="Pull request" detail={`#${extractPRNumber(links.pullRequestLink)}`} />
      )}
      {links?.ticket && (
        <LinkCard href={getJiraTicketUrl(links.ticket)} icon={<FontAwesomeIcon icon={faJira} />} label="Ticket" detail={extractTicketId(links.ticket)} />
      )}
      {slack && (
        <LinkCard href={getSlackMessageUrl(slack.channelId, slack.messageTs)} icon={<SlackIcon className="h-4 w-4" />} label="Slack thread" detail="Open in Slack" />
      )}
    </div>
  )
}

// Helper pour extraire le numéro de PR depuis l'URL GitHub
function extractPRNumber(url: string): string {
  // Extraire le numéro de PR depuis des URLs comme:
  // https://github.com/org/repo/pull/123
  // https://github.com/org/repo/pulls/123
  const match = url.match(/\/pull[s]?\/(\d+)/)
  return match ? match[1] : '?'
}

// Helper pour extraire l'ID du ticket Jira depuis une URL ou un texte
function extractTicketId(ticketOrUrl: string): string {
  // Si c'est déjà au format PROJECT-123, le retourner tel quel
  if (/^[A-Z]+-\d+$/.test(ticketOrUrl)) {
    return ticketOrUrl
  }
  
  // Extraire depuis une URL Jira comme:
  // https://jira.company.com/browse/PROJECT-123
  // https://company.atlassian.net/browse/PROJECT-123
  const urlMatch = ticketOrUrl.match(/\/browse\/([A-Z]+-\d+)/)
  if (urlMatch) {
    return urlMatch[1]
  }
  
  // Chercher un pattern PROJECT-123 n'importe où dans le texte
  const textMatch = ticketOrUrl.match(/([A-Z]+-\d+)/)
  if (textMatch) {
    return textMatch[1]
  }
  
  // Si rien ne correspond, retourner le texte original
  return ticketOrUrl
}
