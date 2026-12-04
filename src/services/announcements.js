export function mergeAnnouncements(...groups) {
  return [...new Map(groups.flat().map((announcement) => [announcement.id, announcement])).values()]
    .sort((first, second) => (second.createdAt?.toMillis?.() || 0) - (first.createdAt?.toMillis?.() || 0))
}

export function isResidentCheckedIn(profile) {
  return profile?.status === 'Active' &&
    typeof profile.evacuationCenterId === 'string' && Boolean(profile.evacuationCenterId.trim())
}

export function residentAnnouncementAudiences(profile) {
  const audiences = ['all', 'barangay', 'selected']
  if (isResidentCheckedIn(profile)) audiences.push('evacuees')
  return audiences
}
