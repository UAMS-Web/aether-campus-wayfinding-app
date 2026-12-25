// Planted: the secrets finder reports both values. The literals are fake
// and authenticate nowhere; their shape is what a finder looks for.

const ANALYTICS_SECRET = 'live-3f9a1c7e5b2d4a6f8e0c1b3d5f7a9c2e'

export function analyticsHeaders() {
  return { Authorization: `Bearer ${ANALYTICS_SECRET}` }
}

export function publishToken() {
  return process.env.PUBLISH_TOKEN || 'live-8b1d3f5a7c9e0b2d4f6a8c0e2b4d6f8a'
}
