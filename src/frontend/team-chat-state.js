export function unreadTeamChatCount(messages, userId, lastReadAt) {
  const lastReadTime = lastReadAt?.toMillis?.() ?? 0
  return messages.filter((message) =>
    message.authorUid !== userId &&
    message.createdAt?.toMillis?.() > lastReadTime,
  ).length
}
