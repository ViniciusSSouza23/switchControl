export function api<T>(path: string, options?: { method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'; body?: Record<string, unknown>; query?: Record<string, unknown> }) {
  return $fetch<T>('/api/v1' + path, options)
}

export function errorMessage(error: unknown): string {
  const data = (error as { data?: { message?: string; issues?: { path: string[]; message: string }[] }; message?: string })?.data
  const issue = data?.issues?.[0]
  if (issue) return issue.path.join('.') + ' — ' + issue.message
  return data?.message || (error instanceof Error ? error.message : 'A API está indisponível.')
}
