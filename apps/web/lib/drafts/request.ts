export function draftRequest(guidance: string) {
  return JSON.stringify({
    request:
      "Write one reply covering every outstanding request across all messages marked awaitingReply. Use the entire exchange for context.",
    guidance,
  });
}
