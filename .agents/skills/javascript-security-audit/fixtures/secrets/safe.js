// Safe: the secrets finder reports nothing here. The token comes from the
// environment with no fallback, and a missing one stops the script.

export function publishToken() {
  const token = process.env.PUBLISH_TOKEN
  if (!token) {
    throw new Error('PUBLISH_TOKEN is not set; export it before publishing.')
  }
  return token
}
