const dateTime = new Intl.DateTimeFormat('en-US', {
  month: 'numeric', day: '2-digit', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true,
})

export function formatDateTime(dateString: string | number | Date): string {
  const date = new Date(dateString)
  if (isNaN(date.getTime())) return 'Invalid Date'
  return dateTime.format(date).replace(',', '')
}

export function formatDate(dateString: string | number | Date): string {
  const date = new Date(dateString)
  if (isNaN(date.getTime())) return 'Invalid Date'
  return date.toLocaleDateString()
}
