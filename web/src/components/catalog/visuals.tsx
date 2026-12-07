// Labels and icons of the catalog enums.
import { Activity, Cloud, Globe, HardDrive, Mail, Server, Shield, Zap } from 'lucide-react'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faJava, faPython, faPhp, faJs, faDocker, faRust, faGolang, faDiscord, faTelegram, faMicrosoft, faAws, faGoogle } from '@fortawesome/free-brands-svg-icons'
import { faCode, faFileCode, faCube, faComments, faCloud, faDatabase as faDatabaseSolid } from '@fortawesome/free-solid-svg-icons'
import { KubernetesIcon } from '../icons/KubernetesIcon'
import { KotlinIcon } from '../icons/KotlinIcon'
import { TerraformIcon } from '../icons/TerraformIcon'
import { SlackIcon } from '../icons/SlackIcon'
import { GrafanaIcon } from '../icons/GrafanaIcon'
import { CatalogType, Language, SLALevel, Platform, CommunicationType, DashboardType } from '../../types/api'

export const getCatalogTypeLabel = (type: CatalogType | string) => {
  const typeStr = String(type).toLowerCase()
  const labels: Record<string, string> = {
    'module': 'Module',
    'library': 'Library',
    'workflow': 'Workflow',
    'project': 'Project',
    'chart': 'Chart',
    'package': 'Package',
    'container': 'Container',
  }
  return labels[typeStr] || 'Unknown'
}

export const getLanguageLabel = (lang: Language | string) => {
  const langStr = String(lang).toLowerCase()
  const labels: Record<string, string> = {
    'golang': 'Go',
    'kotlin': 'Kotlin',
    'java': 'Java',
    'terraform': 'Terraform',
    'helm': 'Helm',
    'javascript': 'JavaScript',
    'yaml': 'YAML',
    'docker': 'Docker',
    'python': 'Python',
    'php': 'PHP',
    'rust': 'Rust',
    'typescript': 'TypeScript',
    'groovy': 'Groovy',
  }
  return labels[langStr] || 'Unknown'
}

export const getLanguageIcon = (lang: Language | string) => {
  const langStr = String(lang).toLowerCase()
  
  switch (langStr) {
    case 'java':
      return <FontAwesomeIcon icon={faJava} className="w-4 h-4" style={{ color: '#f89820' }} />
    case 'python':
      return <FontAwesomeIcon icon={faPython} className="w-4 h-4" style={{ color: '#3776ab' }} />
    case 'php':
      return <FontAwesomeIcon icon={faPhp} className="w-4 h-4" style={{ color: '#777bb4' }} />
    case 'javascript':
      return <FontAwesomeIcon icon={faJs} className="w-4 h-4" style={{ color: '#f7df1e' }} />
    case 'typescript':
      return <FontAwesomeIcon icon={faJs} className="w-4 h-4" style={{ color: '#3178c6' }} />
    case 'docker':
      return <FontAwesomeIcon icon={faDocker} className="w-4 h-4" style={{ color: '#2496ed' }} />
    case 'rust':
      return <FontAwesomeIcon icon={faRust} className="w-4 h-4" style={{ color: '#ce422b' }} />
    case 'golang':
      return <FontAwesomeIcon icon={faGolang} className="w-4 h-4" style={{ color: '#00add8' }} />
    case 'kotlin':
      return <KotlinIcon className="w-4 h-4" />
    case 'terraform':
      return <TerraformIcon className="w-4 h-4" />
    case 'helm':
      return <FontAwesomeIcon icon={faCube} className="w-4 h-4" />
    case 'yaml':
      return <FontAwesomeIcon icon={faFileCode} className="w-4 h-4" />
    case 'groovy':
      return <FontAwesomeIcon icon={faCode} className="w-4 h-4" />
    default:
      return <FontAwesomeIcon icon={faCode} className="w-4 h-4" />
  }
}

export function getSLALabel(level?: SLALevel): string {
  switch (level) {
    case SLALevel.CRITICAL:
      return 'Critical'
    case SLALevel.HIGH:
      return 'High'
    case SLALevel.MEDIUM:
      return 'Medium'
    case SLALevel.LOW:
      return 'Low'
    default:
      return 'Not Set'
  }
}

export function getPlatformIcon(platform?: Platform) {
  switch (platform) {
    case Platform.EC2:
      return <FontAwesomeIcon icon={faAws} className="w-3 h-3" style={{ color: '#FF9900' }} />
    case Platform.LAMBDA:
      return <Zap className="w-3 h-3" />
    case Platform.KUBERNETES:
      return <KubernetesIcon className="w-3 h-3" />
    case Platform.ECS:
      return <FontAwesomeIcon icon={faDocker} className="w-3 h-3" style={{ color: '#2496ED' }} />
    case Platform.FARGATE:
      return <FontAwesomeIcon icon={faAws} className="w-3 h-3" style={{ color: '#FF9900' }} />
    case Platform.CLOUD_RUN:
      return <FontAwesomeIcon icon={faGoogle} className="w-3 h-3" style={{ color: '#4285F4' }} />
    case Platform.APP_SERVICE:
      return <FontAwesomeIcon icon={faMicrosoft} className="w-3 h-3" style={{ color: '#0078D4' }} />
    case Platform.STEP_FUNCTIONS:
      return <Zap className="w-3 h-3" />
    case Platform.EVENT_BRIDGE:
      return <Activity className="w-3 h-3" />
    case Platform.RDS:
      return <FontAwesomeIcon icon={faDatabaseSolid} className="w-3 h-3" style={{ color: '#527FFF' }} />
    case Platform.DYNAMODB:
      return <FontAwesomeIcon icon={faAws} className="w-3 h-3" style={{ color: '#4053D6' }} />
    case Platform.S3:
      return <HardDrive className="w-3 h-3" />
    case Platform.CLOUDFRONT:
      return <Globe className="w-3 h-3" />
    case Platform.API_GATEWAY:
      return <Shield className="w-3 h-3" />
    case Platform.CLOUDWATCH:
      return <Activity className="w-3 h-3" />
    case Platform.ON_PREMISE:
      return <Server className="w-3 h-3" />
    case Platform.HYBRID:
      return <Cloud className="w-3 h-3" />
    case Platform.MULTI_CLOUD:
      return <FontAwesomeIcon icon={faCloud} className="w-3 h-3" style={{ color: '#E91E63' }} />
    default:
      return <Server className="w-3 h-3" />
  }
}

export function getPlatformLabel(platform?: Platform): string {
  switch (platform) {
    case Platform.EC2:
      return 'EC2/VM'
    case Platform.LAMBDA:
      return 'Lambda/Functions'
    case Platform.KUBERNETES:
      return 'Kubernetes'
    case Platform.ECS:
      return 'ECS/Containers'
    case Platform.FARGATE:
      return 'Fargate'
    case Platform.CLOUD_RUN:
      return 'Cloud Run'
    case Platform.APP_SERVICE:
      return 'App Service'
    case Platform.STEP_FUNCTIONS:
      return 'Step Functions'
    case Platform.EVENT_BRIDGE:
      return 'Event Bridge'
    case Platform.RDS:
      return 'RDS/Database'
    case Platform.DYNAMODB:
      return 'DynamoDB/NoSQL'
    case Platform.S3:
      return 'S3/Storage'
    case Platform.CLOUDFRONT:
      return 'CloudFront/CDN'
    case Platform.API_GATEWAY:
      return 'API Gateway'
    case Platform.CLOUDWATCH:
      return 'CloudWatch'
    case Platform.ON_PREMISE:
      return 'On-Premise'
    case Platform.HYBRID:
      return 'Hybrid Cloud'
    case Platform.MULTI_CLOUD:
      return 'Multi-Cloud'
    default:
      return 'Not Set'
  }
}

// Helper functions for Communication Channels
export function getCommunicationChannelIcon(type?: CommunicationType) {
  switch (type) {
    case CommunicationType.SLACK:
      return <SlackIcon className="w-4 h-4" />
    case CommunicationType.TEAMS:
      return <FontAwesomeIcon icon={faMicrosoft} className="w-4 h-4" />
    case CommunicationType.EMAIL:
      return <Mail className="w-4 h-4" />
    case CommunicationType.DISCORD:
      return <FontAwesomeIcon icon={faDiscord} className="w-4 h-4" />
    case CommunicationType.MATTERMOST:
      return <FontAwesomeIcon icon={faComments} className="w-4 h-4" />
    case CommunicationType.TELEGRAM:
      return <FontAwesomeIcon icon={faTelegram} className="w-4 h-4" />
    default:
      return <FontAwesomeIcon icon={faComments} className="w-4 h-4" />
  }
}

export function getCommunicationChannelLabel(type?: CommunicationType): string {
  switch (type) {
    case CommunicationType.SLACK:
      return 'Slack'
    case CommunicationType.TEAMS:
      return 'Microsoft Teams'
    case CommunicationType.EMAIL:
      return 'Email'
    case CommunicationType.DISCORD:
      return 'Discord'
    case CommunicationType.MATTERMOST:
      return 'Mattermost'
    case CommunicationType.TELEGRAM:
      return 'Telegram'
    default:
      return 'Communication'
  }
}

// Dashboard helper functions
export function getDashboardIcon(type?: DashboardType) {
  return type === DashboardType.GRAFANA ? <GrafanaIcon className="w-4 h-4" /> : <Activity className="w-4 h-4" />
}

export function getDashboardLabel(type?: DashboardType): string {
  switch (type) {
    case DashboardType.GRAFANA:
      return 'Grafana'
    case DashboardType.DATADOG:
      return 'Datadog'
    case DashboardType.NEWRELIC:
      return 'New Relic'
    case DashboardType.PROMETHEUS:
      return 'Prometheus'
    case DashboardType.KIBANA:
      return 'Kibana'
    case DashboardType.SPLUNK:
      return 'Splunk'
    case DashboardType.DYNATRACE:
      return 'Dynatrace'
    case DashboardType.APPDYNAMICS:
      return 'AppDynamics'
    case DashboardType.CUSTOM:
      return 'Custom'
    default:
      return 'Dashboard'
  }
}

