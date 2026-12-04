export function receivesResidentAlert(announcement, uid, profile) {
  if (profile.role !== 'user' || profile.verified !== true) return false
  switch (announcement.audience) {
    case 'all':
      return true
    case 'evacuees':
      return profile.status === 'Active' &&
        typeof profile.evacuationCenterId === 'string' && Boolean(profile.evacuationCenterId.trim())
    case 'barangay':
      return typeof profile.barangay === 'string' && profile.barangay === announcement.barangay
    case 'selected':
      return Array.isArray(announcement.recipientUids) && announcement.recipientUids.includes(uid)
    default:
      return false
  }
}
