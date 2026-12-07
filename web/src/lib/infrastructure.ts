import type { InfrastructureType } from '../types/api'

/** The resource types of the API (InfrastructureType), by category. */
export const INFRASTRUCTURE: { category: string; types: { value: InfrastructureType; label: string }[] }[] = [
  {
    category: 'Database',
    types: [
      { value: 'database_rds', label: 'RDS' },
      { value: 'database_dynamodb', label: 'DynamoDB' },
      { value: 'database_mongodb', label: 'MongoDB' },
      { value: 'database_postgresql', label: 'PostgreSQL' },
      { value: 'database_mysql', label: 'MySQL' },
      { value: 'database_redis', label: 'Redis' },
      { value: 'database_elasticsearch', label: 'Elasticsearch' },
    ],
  },
  {
    category: 'Storage',
    types: [
      { value: 'storage_s3', label: 'S3 or object storage' },
      { value: 'storage_efs', label: 'EFS or file storage' },
      { value: 'storage_ebs', label: 'EBS or block storage' },
    ],
  },
  {
    category: 'Network',
    types: [
      { value: 'network_load_balancer', label: 'Load balancer' },
      { value: 'network_api_gateway', label: 'API gateway' },
      { value: 'network_cdn', label: 'CDN' },
      { value: 'network_vpc', label: 'VPC or virtual network' },
      { value: 'network_nat_gateway', label: 'NAT gateway' },
    ],
  },
  {
    category: 'Messaging',
    types: [
      { value: 'messaging_sqs', label: 'SQS or queue' },
      { value: 'messaging_sns', label: 'SNS or notifications' },
      { value: 'messaging_kafka', label: 'Kafka' },
      { value: 'messaging_rabbitmq', label: 'RabbitMQ' },
    ],
  },
  {
    category: 'Cache',
    types: [
      { value: 'cache_redis', label: 'Redis cache' },
      { value: 'cache_memcached', label: 'Memcached' },
      { value: 'cache_cloudfront', label: 'CloudFront' },
    ],
  },
  {
    category: 'Security',
    types: [
      { value: 'security_waf', label: 'WAF' },
      { value: 'security_secrets_manager', label: 'Secrets manager' },
      { value: 'security_kms', label: 'KMS' },
    ],
  },
  {
    category: 'Monitoring',
    types: [
      { value: 'monitoring_cloudwatch', label: 'CloudWatch' },
      { value: 'monitoring_prometheus', label: 'Prometheus' },
      { value: 'monitoring_grafana', label: 'Grafana' },
    ],
  },
  {
    category: 'Other',
    types: [
      { value: 'other_custom', label: 'Custom' },
    ],
  },
]

export const PROVIDERS = ['AWS', 'Azure', 'GCP', 'Scaleway', 'DigitalOcean', 'On-Premise', 'Other']

const AWS_ICONS: Partial<Record<InfrastructureType, string>> = {
  database_rds: '/aws_icons/Arch_Amazon-RDS_32.svg',
  database_dynamodb: '/aws_icons/Arch_Amazon-DynamoDB_32.svg',
  storage_s3: '/aws_icons/Arch_Amazon-Simple-Storage-Service_32.svg',
  storage_efs: '/aws_icons/Arch_Amazon-EFS_32.svg',
  storage_ebs: '/aws_icons/Arch_Amazon-Elastic-Block-Store_32.svg',
  network_load_balancer: '/aws_icons/Arch_Elastic-Load-Balancing_32.svg',
  messaging_sqs: '/aws_icons/Arch_Amazon-Simple-Queue-Service_32.svg',
  security_secrets_manager: '/aws_icons/Arch_AWS-Secrets-Manager_32.svg',
  security_kms: '/aws_icons/Arch_AWS-Key-Management-Service_32.svg',
}

export const infrastructureCategory = (type: string) => type.split('_')[0]

export const infrastructureLabel = (type: string) =>
  INFRASTRUCTURE.flatMap((group) => group.types).find((item) => item.value === type)?.label ?? type.replace(/_/g, ' ')

/** The drawing of the AWS product, when there is one. */
export const providerIcon = (type: InfrastructureType, provider?: string) => (provider?.toLowerCase() === 'aws' ? AWS_ICONS[type] : undefined)
