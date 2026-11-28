export function mergeAnnouncements(...groups) {
  return [...new Map(groups.flat().map((announcement) => [announcement.id, announcement])).values()]
    .sort((first, second) => (second.createdAt?.toMillis?.() || 0) - (first.createdAt?.toMillis?.() || 0))
}
